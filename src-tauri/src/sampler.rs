use crate::category;
use crate::idle;
use crate::nudge::LiveSession;
use crate::AppState;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::AppHandle;

fn flush(
  state: &Arc<AppState>,
  app_key: &str,
  title: Option<&str>,
  started: DateTime<Utc>,
  ended: DateTime<Utc>,
) {
  let duration_ms = (ended - started).num_milliseconds().max(0);
  if duration_ms < 1000 {
    return;
  }
  let category_id = category::map_app_with_title(app_key, title);
  let display = category::display_name(app_key);
  if let Err(err) = state.db.lock().record_segment(
    app_key,
    &display,
    &category_id,
    title,
    started,
    ended,
    duration_ms,
  ) {
    eprintln!("nova-desktop: failed to record segment: {err}");
  }
}

fn publish_live(
  state: &Arc<AppState>,
  app_key: Option<&str>,
  title: Option<&str>,
  session_started: DateTime<Utc>,
  segment_started: DateTime<Utc>,
) {
  let mut live = state.live_session.lock();
  if let Some(key) = app_key {
    *live = LiveSession {
      process_name: Some(key.to_string()),
      display_name: Some(category::display_name(key)),
      category_id: Some(category::map_app_with_title(key, title)),
      session_started_at: session_started,
      segment_started_at: segment_started,
    };
  } else {
    *live = LiveSession::default();
  }
}

pub fn start(app: AppHandle, state: Arc<AppState>) {
  thread::spawn(move || {
    let mut last_app: Option<String> = None;
    let mut last_title: Option<String> = None;
    let mut segment_started = Utc::now();
    let mut session_started = Utc::now();
    let mut was_idle = false;
    let _ = app;

    loop {
      thread::sleep(Duration::from_secs(2));
      let capture = *state.capture_titles.lock();
      let idle_ms = idle::last_input_idle_ms();
      let idle_now = idle::is_idle();

      if idle_now {
        if !was_idle {
          if let Some(prev) = last_app.take() {
            let last_active = Utc::now() - ChronoDuration::milliseconds(idle_ms as i64);
            let end = if last_active > segment_started {
              last_active
            } else {
              segment_started
            };
            flush(&state, &prev, last_title.as_deref(), segment_started, end);
          }
          last_title = None;
          was_idle = true;
          publish_live(&state, None, None, Utc::now(), Utc::now());
        }
        continue;
      }

      let current = match crate::foreground::get_foreground_app(capture) {
        Ok(app) => app,
        Err(_) => continue,
      };

      let now = Utc::now();
      let app_key = current.process_name.to_lowercase();
      let title = current.window_title.clone();

      if was_idle {
        last_app = Some(app_key.clone());
        last_title = title.clone();
        segment_started = now;
        session_started = now;
        was_idle = false;
        publish_live(&state, Some(&app_key), title.as_deref(), session_started, segment_started);
        continue;
      }

      if last_app.as_ref() != Some(&app_key) {
        if let Some(prev) = last_app.take() {
          flush(&state, &prev, last_title.as_deref(), segment_started, now);
        }
        last_app = Some(app_key.clone());
        last_title = title.clone();
        segment_started = now;
        session_started = now;
        publish_live(&state, Some(&app_key), title.as_deref(), session_started, segment_started);
        continue;
      }

      if title.is_some() {
        let old_cat = category::map_app_with_title(&app_key, last_title.as_deref());
        let new_cat = category::map_app_with_title(&app_key, title.as_deref());
        if last_title.is_some() && old_cat != new_cat {
          flush(&state, &app_key, last_title.as_deref(), segment_started, now);
          last_title = title.clone();
          segment_started = now;
          publish_live(&state, Some(&app_key), title.as_deref(), session_started, segment_started);
          continue;
        }
        last_title = title.clone();
      }

      let duration_ms = (now - segment_started).num_milliseconds().max(0);
      if duration_ms >= 60_000 {
        flush(&state, &app_key, last_title.as_deref(), segment_started, now);
        segment_started = now;
      }

      publish_live(
        &state,
        Some(&app_key),
        last_title.as_deref(),
        session_started,
        segment_started,
      );
    }
  });
}
