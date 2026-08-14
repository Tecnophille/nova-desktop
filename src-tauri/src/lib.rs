mod category;
mod db;
mod enforce;
mod foreground;
mod idle;
mod nudge;
mod overlay;
mod sampler;

use nudge::{LiveSession, NudgeRuntime, NudgeSnapshot};
use parking_lot::Mutex;
use serde::Serialize;
use std::sync::Arc;
use tauri::{
  menu::{Menu, MenuItem},
  tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
  AppHandle, Emitter, Manager, State, WindowEvent,
};
use tauri_plugin_autostart::MacosLauncher;

pub struct AppState {
  pub db: Mutex<db::Database>,
  pub capture_titles: Mutex<bool>,
  pub live_session: Mutex<LiveSession>,
  pub nudge_snapshot: Mutex<NudgeSnapshot>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TodaySummary {
  pub date_key: String,
  pub total_ms: i64,
  pub by_app: Vec<AppUsageRow>,
  pub by_category: Vec<CategoryUsageRow>,
  pub current_app: Option<String>,
  #[serde(default)]
  pub running_apps: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUsageRow {
  pub app_key: String,
  pub display_name: String,
  pub category_id: String,
  pub duration_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryUsageRow {
  pub category_id: String,
  pub duration_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrivacySettings {
  pub capture_titles: bool,
  pub category_sync: bool,
  pub start_on_login: bool,
}

#[tauri::command]
fn get_today_summary(state: State<'_, Arc<AppState>>) -> Result<TodaySummary, String> {
  let db = state.db.lock();
  let capture = *state.capture_titles.lock();
  let current = foreground::get_foreground_app(capture)
    .ok()
    .map(|a| a.process_name);
  let mut summary = db.today_summary(current).map_err(|e| e.to_string())?;
  summary.running_apps = foreground::running_process_names();
  Ok(summary)
}

#[tauri::command]
fn get_privacy_settings(state: State<'_, Arc<AppState>>) -> Result<PrivacySettings, String> {
  let db = state.db.lock();
  let settings = db.get_settings().map_err(|e| e.to_string())?;
  Ok(PrivacySettings {
    capture_titles: settings.capture_titles,
    category_sync: settings.category_sync,
    start_on_login: settings.start_on_login,
  })
}

#[tauri::command]
fn set_privacy_setting(
  state: State<'_, Arc<AppState>>,
  key: String,
  value: bool,
) -> Result<PrivacySettings, String> {
  {
    let db = state.db.lock();
    db.set_setting(&key, value).map_err(|e| e.to_string())?;
  }
  if key == "capture_titles" {
    *state.capture_titles.lock() = value;
  }
  get_privacy_settings(state)
}

#[tauri::command]
fn get_device_id(state: State<'_, Arc<AppState>>) -> Result<String, String> {
  let db = state.db.lock();
  db.get_or_create_device_id().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_category_breakdown_for_sync(
  state: State<'_, Arc<AppState>>,
) -> Result<serde_json::Value, String> {
  let db = state.db.lock();
  db.category_breakdown_json().map_err(|e| e.to_string())
}

#[tauri::command]
fn get_week_trend(state: State<'_, Arc<AppState>>) -> Result<Vec<db::DayTrendRow>, String> {
  let db = state.db.lock();
  db.week_trend().map_err(|e| e.to_string())
}

#[tauri::command]
fn show_hard_overlay(app: AppHandle, nudge: serde_json::Value) -> Result<(), String> {
  overlay::show(&app, nudge)
}

#[tauri::command]
fn hide_hard_overlay(app: AppHandle) -> Result<(), String> {
  overlay::hide(&app)
}

#[tauri::command]
fn get_hard_nudge() -> Option<serde_json::Value> {
  overlay::last_nudge()
}

#[tauri::command]
fn set_nudge_snapshot(state: State<'_, Arc<AppState>>, snapshot: NudgeSnapshot) -> Result<(), String> {
  nudge::replace_snapshot(&state.nudge_snapshot, snapshot);
  Ok(())
}

#[tauri::command]
fn get_nudge_runtime(state: State<'_, Arc<AppState>>) -> NudgeRuntime {
  nudge::current_runtime(&state.nudge_snapshot)
}

#[tauri::command]
fn nudge_unlock_hard(
  app: AppHandle,
  state: State<'_, Arc<AppState>>,
  limit_id: String,
) -> Result<NudgeRuntime, String> {
  let runtime = nudge::unlock_hard(&state.nudge_snapshot, &limit_id, 15);
  let _ = overlay::hide(&app);
  let _ = app.emit("nova://nudge-runtime", &runtime);
  Ok(runtime)
}

#[tauri::command]
fn nudge_extend_soft(
  app: AppHandle,
  state: State<'_, Arc<AppState>>,
  limit_id: String,
) -> Result<NudgeRuntime, String> {
  let runtime = nudge::extend_soft(&state.nudge_snapshot, &limit_id, 5);
  let _ = app.emit("nova://nudge-runtime", &runtime);
  Ok(runtime)
}

fn show_main_window(app: &AppHandle) {
  if let Some(window) = app.get_webview_window("main") {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let database = db::Database::open().expect("failed to open local SQLite database");
  let capture_titles = database
    .get_settings()
    .map(|s| s.capture_titles)
    .unwrap_or(false);
  let snapshot = nudge::load_snapshot();

  let state = Arc::new(AppState {
    db: Mutex::new(database),
    capture_titles: Mutex::new(capture_titles),
    live_session: Mutex::new(LiveSession::default()),
    nudge_snapshot: Mutex::new(snapshot),
  });

  tauri::Builder::default()
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_notification::init())
    .plugin(tauri_plugin_autostart::init(
      MacosLauncher::LaunchAgent,
      Some(vec!["--hidden"]),
    ))
    .manage(state.clone())
    .setup(move |app| {
      let handle = app.handle().clone();
      sampler::start(handle.clone(), state.clone());
      nudge::start(handle.clone(), state.clone());
      enforce::start(state.clone());

      let open_i = MenuItem::with_id(app, "open", "Open Nova", true, None::<&str>)?;
      let focus_i = MenuItem::with_id(app, "focus", "Start 25m focus", true, None::<&str>)?;
      let now_i = MenuItem::with_id(app, "now", "Go to Watch", true, None::<&str>)?;
      let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
      let menu = Menu::with_items(app, &[&open_i, &focus_i, &now_i, &quit_i])?;

      let _tray = TrayIconBuilder::with_id("nova")
        .menu(&menu)
        .tooltip("Nova — Watch · Protect · Coach")
        .icon(app.default_window_icon().unwrap().clone())
        .on_menu_event(|app, event| match event.id.as_ref() {
          "open" | "now" => {
            show_main_window(app);
            let _ = app.emit("nova://tray", "now");
          }
          "focus" => {
            show_main_window(app);
            let _ = app.emit("nova://tray", "focus");
          }
          "quit" => {
            enforce::resume_all();
            app.exit(0);
          }
          _ => {}
        })
        .on_tray_icon_event(|tray, event| {
          if let TrayIconEvent::Click {
            button: MouseButton::Left,
            button_state: MouseButtonState::Up,
            ..
          } = event
          {
            show_main_window(tray.app_handle());
          }
        })
        .build(app)?;

      if let Some(window) = app.get_webview_window("main") {
        let window_clone = window.clone();
        window.on_window_event(move |event| {
          if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = window_clone.hide();
          }
        });
        let hidden = std::env::args().any(|a| a == "--hidden");
        if hidden {
          let _ = window.hide();
        }
      }

      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      get_today_summary,
      get_privacy_settings,
      set_privacy_setting,
      get_device_id,
      get_category_breakdown_for_sync,
      get_week_trend,
      show_hard_overlay,
      hide_hard_overlay,
      get_hard_nudge,
      set_nudge_snapshot,
      get_nudge_runtime,
      nudge_unlock_hard,
      nudge_extend_soft
    ])
    .run(tauri::generate_context!())
    .expect("error while running Nova Desktop");
}
