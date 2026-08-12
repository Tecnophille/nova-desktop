use crate::category;
use crate::AppState;
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::AppHandle;

pub fn start(app: AppHandle, state: Arc<AppState>) {
  thread::spawn(move || {
    let mut last_app: Option<String> = None;
    let mut last_title: Option<String> = None;
    let mut segment_started = chrono::Utc::now();

    loop {
      thread::sleep(Duration::from_secs(2));
      let capture = *state.capture_titles.lock();
      let current = match crate::foreground::get_foreground_app(capture) {
        Ok(app) => app,
        Err(_) => continue,
      };

      let now = chrono::Utc::now();
      let app_key = current.process_name.to_lowercase();
      let title = current.window_title.clone();

      if last_app.as_ref() != Some(&app_key) {
        if let Some(prev) = last_app.take() {
          let duration_ms = (now - segment_started).num_milliseconds().max(0);
          if duration_ms >= 1000 {
            let category_id = category::map_app(&prev);
            let display = category::display_name(&prev);
            let title_ref = last_title.as_deref();
            if let Err(err) = state.db.lock().record_segment(
              &prev,
              &display,
              &category_id,
              title_ref,
              segment_started,
              now,
              duration_ms,
            ) {
              eprintln!("nova-desktop: failed to record segment: {err}");
            }
          }
        }
        last_app = Some(app_key);
        last_title = title;
        segment_started = now;
      } else {
        if title.is_some() {
          last_title = title;
        }
        let duration_ms = (now - segment_started).num_milliseconds().max(0);
        if duration_ms >= 60_000 {
          let category_id = category::map_app(&app_key);
          let display = category::display_name(&app_key);
          let title_ref = last_title.as_deref();
          if let Err(err) = state.db.lock().record_segment(
            &app_key,
            &display,
            &category_id,
            title_ref,
            segment_started,
            now,
            duration_ms,
          ) {
            eprintln!("nova-desktop: failed to flush segment: {err}");
          }
          segment_started = now;
        }
      }

      let _ = app;
    }
  });
}
