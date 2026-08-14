//! Background limit watcher. Runs in the tray process so soft/hard nudges
//! still fire when the main window is closed or hidden.

use crate::idle;
use crate::overlay;
use crate::{AppState, TodaySummary};
use chrono::{DateTime, Datelike, Local, Timelike, Utc};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;
use uuid::Uuid;

const MAX_SOFT_PER_DAY: i64 = 3;
const COOLDOWN_MS: i64 = 45 * 60 * 1000;
const WEEKDAY: [&str; 7] = [
  "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday",
];

#[derive(Debug, Clone)]
pub struct LiveSession {
  pub process_name: Option<String>,
  pub display_name: Option<String>,
  pub category_id: Option<String>,
  pub session_started_at: DateTime<Utc>,
  pub segment_started_at: DateTime<Utc>,
}

impl Default for LiveSession {
  fn default() -> Self {
    let now = Utc::now();
    Self {
      process_name: None,
      display_name: None,
      category_id: None,
      session_started_at: now,
      segment_started_at: now,
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppLimit {
  pub id: String,
  pub kind: String,
  pub target: String,
  pub label: String,
  #[serde(default)]
  pub soft_daily_mins: i64,
  pub hard_daily_mins: Option<i64>,
  pub session_mins: Option<i64>,
  #[serde(default = "default_mode")]
  pub mode: String,
  #[serde(default = "default_true")]
  pub enabled: bool,
  #[serde(default = "default_always")]
  pub schedule: String,
  #[serde(default = "default_minutes")]
  pub lock_scope: String,
  pub until_date: Option<String>,
}

fn default_minutes() -> String {
  "minutes".into()
}

fn default_mode() -> String {
  "soft".into()
}
fn default_true() -> bool {
  true
}
fn default_always() -> String {
  "always".into()
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct NudgeRuntime {
  pub soft_count_by_day: HashMap<String, i64>,
  pub last_shown: HashMap<String, String>,
  pub soft_extend_until: HashMap<String, String>,
  pub hard_unlock_until: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SchedulePrefs {
  #[serde(default = "default_work_start")]
  pub work_start_time: String,
  #[serde(default = "default_work_end")]
  pub work_end_time: String,
  #[serde(default = "default_sleep_start")]
  pub sleep_start_time: String,
  #[serde(default = "default_sleep_end")]
  pub sleep_end_time: String,
}

fn default_work_start() -> String {
  "09:00".into()
}
fn default_work_end() -> String {
  "17:00".into()
}
fn default_sleep_start() -> String {
  "22:00".into()
}
fn default_sleep_end() -> String {
  "07:00".into()
}

impl Default for SchedulePrefs {
  fn default() -> Self {
    Self {
      work_start_time: default_work_start(),
      work_end_time: default_work_end(),
      sleep_start_time: default_sleep_start(),
      sleep_end_time: default_sleep_end(),
    }
  }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct NudgeSnapshot {
  pub limits: Vec<AppLimit>,
  pub prefs: SchedulePrefs,
  pub focus_active: bool,
  pub focus_lock_app: Option<String>,
  pub runtime: NudgeRuntime,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveNudge {
  pub id: String,
  pub limit_id: String,
  pub target: String,
  pub label: String,
  pub kind: String,
  pub level: u8,
  pub title: String,
  pub body: String,
  pub trigger: String,
  pub created_at: String,
  pub used_mins: i64,
  pub soft_mins: i64,
  pub hard_mins: Option<i64>,
}

#[derive(Debug, Clone)]
struct EvaluationHit {
  limit: AppLimit,
  kind: &'static str,
  level: u8,
  trigger: &'static str,
  used_mins: i64,
  soft_mins: i64,
  hard_mins: i64,
  title: String,
  body: String,
}

pub fn snapshot_path() -> PathBuf {
  let base = dirs::data_dir().unwrap_or_else(|| PathBuf::from("."));
  base.join("NovaDesktop").join("nudge_snapshot.json")
}

pub fn load_snapshot() -> NudgeSnapshot {
  let path = snapshot_path();
  let Ok(raw) = std::fs::read_to_string(&path) else {
    return NudgeSnapshot::default();
  };
  serde_json::from_str(&raw).unwrap_or_default()
}

pub fn save_snapshot(snap: &NudgeSnapshot) {
  let path = snapshot_path();
  if let Some(parent) = path.parent() {
    let _ = std::fs::create_dir_all(parent);
  }
  if let Ok(raw) = serde_json::to_string_pretty(snap) {
    let _ = std::fs::write(path, raw);
  }
}

pub fn replace_snapshot(store: &Mutex<NudgeSnapshot>, next: NudgeSnapshot) {
  save_snapshot(&next);
  *store.lock() = next;
}

pub fn start(app: AppHandle, state: Arc<AppState>) {
  thread::spawn(move || loop {
    thread::sleep(Duration::from_secs(4));
    if idle::is_idle() {
      continue;
    }
    if let Err(err) = tick(&app, &state) {
      eprintln!("nova-desktop: nudge tick failed: {err}");
    }
  });
}

fn tick(app: &AppHandle, state: &Arc<AppState>) -> Result<(), String> {
  let snap = state.nudge_snapshot.lock().clone();
  if snap.limits.iter().all(|l| !l.enabled || l.mode == "off") {
    return Ok(());
  }

  let capture = *state.capture_titles.lock();
  let current = crate::foreground::get_foreground_app(capture).ok();
  let current_name = current.as_ref().map(|a| a.process_name.clone());
  let summary = state
    .db
    .lock()
    .today_summary(current_name)
    .map_err(|e| e.to_string())?;
  let live = state.live_session.lock().clone();
  let session_mins = if live.process_name.is_some() {
    (Utc::now() - live.session_started_at).num_minutes().max(0)
  } else {
    0
  };

  let Some(hit) = evaluate(&snap, &summary, &live, session_mins, Local::now()) else {
    return Ok(());
  };

  let mut next_snap = snap;
  mark_shown(&mut next_snap.runtime, &hit, Local::now());
  save_snapshot(&next_snap);
  *state.nudge_snapshot.lock() = next_snap.clone();

  let nudge = ActiveNudge {
    id: format!("nudge-{}", Uuid::new_v4()),
    limit_id: hit.limit.id.clone(),
    target: hit.limit.target.clone(),
    label: hit.limit.label.clone(),
    kind: hit.kind.to_string(),
    level: hit.level,
    title: hit.title.clone(),
    body: hit.body.clone(),
    trigger: hit.trigger.to_string(),
    created_at: Utc::now().to_rfc3339(),
    used_mins: hit.used_mins,
    soft_mins: hit.soft_mins,
    hard_mins: Some(hit.hard_mins),
  };

  fire_toast(app, &nudge);
  update_tray_tooltip(app, &nudge);

  if hit.kind == "hard" {
    if let Ok(value) = serde_json::to_value(&nudge) {
      let _ = overlay::show(app, value);
    }
  }

  let payload = serde_json::json!({
    "nudge": nudge,
    "runtime": next_snap.runtime,
  });
  let _ = app.emit("nova://nudge-hit", payload);
  Ok(())
}

fn fire_toast(app: &AppHandle, nudge: &ActiveNudge) {
  let title = if nudge.kind == "hard" {
    format!("Nova · Hard limit · {}", nudge.label)
  } else {
    format!("Nova · Soft limit · {}", nudge.label)
  };
  let _ = app
    .notification()
    .builder()
    .title(title)
    .body(&nudge.body)
    .auto_cancel()
    .show();
}

fn update_tray_tooltip(app: &AppHandle, nudge: &ActiveNudge) {
  let text = if nudge.kind == "hard" {
    format!("Nova — hard limit on {}", nudge.label)
  } else {
    format!("Nova — {} {}/{} min", nudge.label, nudge.used_mins, nudge.soft_mins)
  };
  if let Some(tray) = app.tray_by_id("nova") {
    let _ = tray.set_tooltip(Some(text));
  }
}

pub fn unlock_hard(store: &Mutex<NudgeSnapshot>, limit_id: &str, minutes: i64) -> NudgeRuntime {
  let mut snap = store.lock();
  let until = Utc::now() + chrono::Duration::minutes(minutes);
  snap
    .runtime
    .hard_unlock_until
    .insert(limit_id.to_string(), until.to_rfc3339());
  save_snapshot(&snap);
  snap.runtime.clone()
}

pub fn extend_soft(store: &Mutex<NudgeSnapshot>, limit_id: &str, minutes: i64) -> NudgeRuntime {
  let mut snap = store.lock();
  let until = Utc::now() + chrono::Duration::minutes(minutes);
  snap
    .runtime
    .soft_extend_until
    .insert(limit_id.to_string(), until.to_rfc3339());
  save_snapshot(&snap);
  snap.runtime.clone()
}

pub fn current_runtime(store: &Mutex<NudgeSnapshot>) -> NudgeRuntime {
  store.lock().runtime.clone()
}

fn evaluate(
  snap: &NudgeSnapshot,
  summary: &TodaySummary,
  live: &LiveSession,
  session_mins: i64,
  now: DateTime<Local>,
) -> Option<EvaluationHit> {
  if is_sleep_silent(&snap.prefs, now) {
    return None;
  }
  let date_key = now.format("%Y-%m-%d").to_string();
  let soft_today = *snap.runtime.soft_count_by_day.get(&date_key).unwrap_or(&0);
  let now_utc = now.with_timezone(&Utc);

  let mut best_soft: Option<EvaluationHit> = None;
  let mut hard_hit: Option<EvaluationHit> = None;

  for limit in &snap.limits {
    if !limit.enabled || limit.mode == "off" {
      continue;
    }
    if !is_limit_active_now(&limit.schedule, &snap.prefs, now) {
      continue;
    }
    if still_until(&snap.runtime.soft_extend_until, &limit.id, now_utc) {
      continue;
    }
    let hard_unlocked = still_until(&snap.runtime.hard_unlock_until, &limit.id, now_utc);

    let used_ms = used_ms_for_limit(limit, summary, live);
    let used_mins = ((used_ms as f64) / 60_000.0).round() as i64;
    let soft_mins = limit.soft_daily_mins.max(1);
    let hard_mins = limit
      .hard_daily_mins
      .unwrap_or_else(|| default_hard_mins(soft_mins))
      .max(soft_mins);
    let progress = used_ms as f64 / ((soft_mins * 60_000) as f64);
    let mut level = escalation_for_progress(progress);
    let mut trigger: &'static str = "daily";
    let on_target = matches_foreground(limit, summary, live);

    if snap.focus_active && on_target && level < 2 {
      level = 2;
      trigger = "focus_gate";
    }

    let session_limit = limit.session_mins.unwrap_or(0);
    if session_limit > 0 && session_mins >= session_limit && on_target {
      level = level.max(2);
      trigger = "session";
    }

    let soft_key = format!("{}:soft:{}:{}", limit.id, level, trigger);
    let soft_cooled = cooled(&snap.runtime.last_shown, &soft_key, now_utc);

    if level >= 1 && soft_cooled && soft_today < MAX_SOFT_PER_DAY {
      let (title, body) = if trigger == "session" {
        (
          "Long stretch".into(),
          format!(
            "You've been on {} for {} min straight (session limit {} min). Still want to keep going?",
            limit.label, session_mins, session_limit
          ),
        )
      } else {
        soft_copy(level, &limit.label, used_mins, soft_mins, now)
      };
      let hit = EvaluationHit {
        limit: limit.clone(),
        kind: "soft",
        level,
        trigger,
        used_mins: if trigger == "session" {
          session_mins
        } else {
          used_mins
        },
        soft_mins: if trigger == "session" {
          session_limit
        } else {
          soft_mins
        },
        hard_mins,
        title,
        body,
      };
      if best_soft
        .as_ref()
        .map(|b| hit.level > b.level)
        .unwrap_or(true)
      {
        best_soft = Some(hit);
      }
    }

    if limit.mode == "hard" && !hard_unlocked {
      let hard_key = format!("{}:hard", limit.id);
      let hard_cooled = cooled(&snap.runtime.last_shown, &hard_key, now_utc);
      let crossed_hard = used_mins >= hard_mins || (hard_mins == 0 && on_target);
      let focus_hard = snap.focus_active && on_target;
      let session_hard = session_limit > 0 && session_mins >= session_limit && on_target;
      let date_key = now.format("%Y-%m-%d").to_string();
      let calendar_lock = match limit.lock_scope.as_str() {
        "today" => true,
        "until" => limit
          .until_date
          .as_deref()
          .map(|d| date_key.as_str() <= d)
          .unwrap_or(false),
        _ => false,
      };
      if (crossed_hard || focus_hard || session_hard || calendar_lock) && hard_cooled && on_target {
        hard_hit = Some(EvaluationHit {
          limit: limit.clone(),
          kind: "hard",
          level: 3,
          trigger: if focus_hard {
            "focus_gate"
          } else if session_hard {
            "session"
          } else {
            "daily"
          },
          used_mins,
          soft_mins,
          hard_mins,
          title: "Hard limit".into(),
          body: if focus_hard {
            format!(
              "{} is paused while you focus elsewhere. Unlock 15 minutes with a reason, or stay off it.",
              limit.label
            )
          } else if calendar_lock && limit.lock_scope == "until" {
            format!(
              "{} is paused until {}. Opening it again pauses it. Unlock 15 minutes with a reason.",
              limit.label,
              limit.until_date.as_deref().unwrap_or("your date")
            )
          } else if calendar_lock && limit.lock_scope == "today" {
            format!(
              "{} is paused for the rest of today. Opening it again pauses it. Unlock 15 minutes with a reason.",
              limit.label
            )
          } else {
            format!(
              "You've used {} min on {}. The app is paused. Unlock 15 minutes with a reason, or start focus.",
              used_mins, limit.label
            )
          },
        });
      }
    }
  }

  hard_hit.or(best_soft)
}

fn mark_shown(runtime: &mut NudgeRuntime, hit: &EvaluationHit, now: DateTime<Local>) {
  let date_key = now.format("%Y-%m-%d").to_string();
  let key = if hit.kind == "hard" {
    format!("{}:hard", hit.limit.id)
  } else {
    format!("{}:soft:{}:{}", hit.limit.id, hit.level, hit.trigger)
  };
  runtime.last_shown.insert(key, Utc::now().to_rfc3339());
  if hit.kind == "soft" {
    let count = runtime.soft_count_by_day.entry(date_key).or_insert(0);
    *count += 1;
  }
}

fn used_ms_for_limit(limit: &AppLimit, summary: &TodaySummary, live: &LiveSession) -> i64 {
  let mut ms = if limit.kind == "category" {
    summary
      .by_category
      .iter()
      .find(|c| c.category_id == limit.target)
      .map(|c| c.duration_ms)
      .unwrap_or(0)
  } else {
    summary
      .by_app
      .iter()
      .find(|a| {
        a.app_key.eq_ignore_ascii_case(&limit.target)
          || a.display_name.eq_ignore_ascii_case(&limit.label)
      })
      .map(|a| a.duration_ms)
      .unwrap_or(0)
  };

  if live_matches_limit(limit, live) {
    ms += (Utc::now() - live.segment_started_at)
      .num_milliseconds()
      .max(0);
  }
  ms
}

fn live_matches_limit(limit: &AppLimit, live: &LiveSession) -> bool {
  let Some(proc) = live.process_name.as_deref() else {
    return false;
  };
  let proc_l = proc.to_lowercase();
  let display = live.display_name.as_deref().unwrap_or("").to_lowercase();
  if limit.kind == "app" {
    return proc_l.contains(&limit.target.to_lowercase())
      || proc_l.contains(&limit.label.to_lowercase())
      || display.contains(&limit.label.to_lowercase())
      || display.contains(&limit.target.to_lowercase());
  }
  live
    .category_id
    .as_deref()
    .is_some_and(|c| c.eq_ignore_ascii_case(&limit.target))
}

fn matches_foreground(limit: &AppLimit, summary: &TodaySummary, live: &LiveSession) -> bool {
  if live_matches_limit(limit, live) {
    return true;
  }
  let Some(cur) = summary.current_app.as_deref() else {
    return false;
  };
  let cur_l = cur.to_lowercase();
  if limit.kind == "app" {
    return cur_l.contains(&limit.label.to_lowercase())
      || cur_l.contains(&limit.target.to_lowercase())
      || summary.by_app.iter().any(|a| {
        a.display_name.eq_ignore_ascii_case(cur)
          && a.app_key.eq_ignore_ascii_case(&limit.target)
      });
  }
  summary
    .by_app
    .iter()
    .find(|a| a.display_name.eq_ignore_ascii_case(cur) || a.app_key.eq_ignore_ascii_case(cur))
    .is_some_and(|a| a.category_id.eq_ignore_ascii_case(&limit.target))
}

fn soft_copy(level: u8, label: &str, used_mins: i64, soft_mins: i64, now: DateTime<Local>) -> (String, String) {
  let weekday = WEEKDAY[now.weekday().num_days_from_sunday() as usize];
  if level == 1 {
    (
      "Getting close".into(),
      format!(
        "You've spent {used_mins} min on {label} — near your {soft_mins} min soft limit for a {weekday}. Still want to keep going?"
      ),
    )
  } else if level == 2 {
    (
      "Soft limit crossed".into(),
      format!(
        "You've spent {used_mins} min on {label}, past your {soft_mins} min soft limit. Still want to keep going?"
      ),
    )
  } else {
    (
      "Still here".into(),
      format!(
        "{label} has {used_mins} min today — well past your {soft_mins} min soft limit. Close for now, or take five more minutes?"
      ),
    )
  }
}

fn hhmm_to_minutes(hhmm: &str, fallback: i64) -> i64 {
  let mut parts = hhmm.split(':');
  let h = parts
    .next()
    .and_then(|s| s.parse::<i64>().ok())
    .unwrap_or(fallback / 60);
  let m = parts.next().and_then(|s| s.parse::<i64>().ok()).unwrap_or(0);
  h * 60 + m
}

fn now_minutes(now: DateTime<Local>) -> i64 {
  now.hour() as i64 * 60 + now.minute() as i64
}

fn is_sleep_silent(prefs: &SchedulePrefs, now: DateTime<Local>) -> bool {
  let mins = now_minutes(now);
  let start = hhmm_to_minutes(&prefs.sleep_start_time, 22 * 60);
  let end = hhmm_to_minutes(&prefs.sleep_end_time, 7 * 60);
  if start == end {
    return false;
  }
  if start < end {
    mins >= start && mins < end
  } else {
    mins >= start || mins < end
  }
}

pub fn schedule_allows(limit: &AppLimit, prefs: &SchedulePrefs, now: DateTime<Local>) -> bool {
  is_limit_active_now(&limit.schedule, prefs, now)
}

fn is_limit_active_now(schedule: &str, prefs: &SchedulePrefs, now: DateTime<Local>) -> bool {
  match schedule {
    "weekdays" => {
      let d = now.weekday().num_days_from_sunday();
      d >= 1 && d <= 5
    }
    "evenings" => {
      let mins = now_minutes(now);
      let start = hhmm_to_minutes(&prefs.work_end_time, 17 * 60);
      let end = hhmm_to_minutes(&prefs.sleep_start_time, 22 * 60);
      if start <= end {
        mins >= start && mins < end
      } else {
        mins >= start || mins < end
      }
    }
    _ => true,
  }
}

fn escalation_for_progress(progress: f64) -> u8 {
  if progress < 0.8 {
    0
  } else if progress < 1.0 {
    1
  } else if progress < 1.25 {
    2
  } else {
    3
  }
}

fn default_hard_mins(soft_mins: i64) -> i64 {
  ((soft_mins as f64) * 1.5).round() as i64
}

fn still_until(map: &HashMap<String, String>, id: &str, now: DateTime<Utc>) -> bool {
  map
    .get(id)
    .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
    .map(|d| d.with_timezone(&Utc) > now)
    .unwrap_or(false)
}

fn cooled(last_shown: &HashMap<String, String>, key: &str, now: DateTime<Utc>) -> bool {
  match last_shown.get(key) {
    None => true,
    Some(s) => DateTime::parse_from_rfc3339(s)
      .ok()
      .map(|d| (now - d.with_timezone(&Utc)).num_milliseconds() >= COOLDOWN_MS)
      .unwrap_or(true),
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use chrono::TimeZone;

  #[test]
  fn sleep_wraps_midnight() {
    let prefs = SchedulePrefs {
      sleep_start_time: "22:00".into(),
      sleep_end_time: "07:00".into(),
      ..Default::default()
    };
    let late = Local.with_ymd_and_hms(2026, 1, 1, 23, 0, 0).unwrap();
    let noon = Local.with_ymd_and_hms(2026, 1, 1, 12, 0, 0).unwrap();
    assert!(is_sleep_silent(&prefs, late));
    assert!(!is_sleep_silent(&prefs, noon));
  }

  #[test]
  fn escalation_bands() {
    assert_eq!(escalation_for_progress(0.5), 0);
    assert_eq!(escalation_for_progress(0.9), 1);
    assert_eq!(escalation_for_progress(1.1), 2);
    assert_eq!(escalation_for_progress(1.4), 3);
  }
}
