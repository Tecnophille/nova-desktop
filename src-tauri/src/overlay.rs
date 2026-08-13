use parking_lot::Mutex;
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::Duration;
use tauri::{
  AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewUrl,
  WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

static RAISE: AtomicBool = AtomicBool::new(false);
static RAISE_STARTED: AtomicBool = AtomicBool::new(false);
static LAST_NUDGE: Mutex<Option<Value>> = Mutex::new(None);

pub fn last_nudge() -> Option<Value> {
  LAST_NUDGE.lock().clone()
}

pub fn show(app: &AppHandle, nudge: Value) -> Result<(), String> {
  *LAST_NUDGE.lock() = Some(nudge.clone());
  RAISE.store(true, Ordering::SeqCst);
  ensure_raise_loop(app.clone());

  if let Some(window) = app.get_webview_window("hard-overlay") {
    place_over_desktop(&window);
    let _ = window.show();
    let _ = window.set_always_on_top(true);
    let _ = window.set_focus();
    let _ = app.emit("nova://hard-nudge", &nudge);
    return Ok(());
  }

  let window = WebviewWindowBuilder::new(
    app,
    "hard-overlay",
    WebviewUrl::App("index.html?overlay=hard".into()),
  )
  .title("Nova limit")
  .decorations(false)
  .always_on_top(true)
  .skip_taskbar(true)
  .visible(true)
  .focused(true)
  .resizable(false)
  .build()
  .map_err(|e| e.to_string())?;

  place_over_desktop(&window);
  let _ = window.set_always_on_top(true);

  let window_clone = window.clone();
  window.on_window_event(move |event| {
    if let WindowEvent::CloseRequested { api, .. } = event {
      api.prevent_close();
      if RAISE.load(Ordering::SeqCst) {
        let _ = window_clone.show();
        let _ = window_clone.set_always_on_top(true);
        let _ = window_clone.set_focus();
      }
    }
  });

  let _ = app.emit("nova://hard-nudge", &nudge);
  Ok(())
}

pub fn hide(app: &AppHandle) -> Result<(), String> {
  RAISE.store(false, Ordering::SeqCst);
  *LAST_NUDGE.lock() = None;
  if let Some(window) = app.get_webview_window("hard-overlay") {
    let _ = window.hide();
  }
  Ok(())
}

fn place_over_desktop(window: &WebviewWindow) {
  #[cfg(windows)]
  {
    if let Some((x, y, w, h)) = virtual_screen() {
      let _ = window.set_position(Position::Physical(PhysicalPosition::new(x, y)));
      let _ = window.set_size(Size::Physical(PhysicalSize::new(w, h)));
      return;
    }
  }
  let _ = window.set_fullscreen(true);
}

#[cfg(windows)]
fn virtual_screen() -> Option<(i32, i32, u32, u32)> {
  use windows::Win32::UI::WindowsAndMessaging::{
    GetSystemMetrics, SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN,
    SM_YVIRTUALSCREEN,
  };
  unsafe {
    let x = GetSystemMetrics(SM_XVIRTUALSCREEN);
    let y = GetSystemMetrics(SM_YVIRTUALSCREEN);
    let w = GetSystemMetrics(SM_CXVIRTUALSCREEN);
    let h = GetSystemMetrics(SM_CYVIRTUALSCREEN);
    if w <= 0 || h <= 0 {
      return None;
    }
    Some((x, y, w as u32, h as u32))
  }
}

fn ensure_raise_loop(app: AppHandle) {
  if RAISE_STARTED.swap(true, Ordering::SeqCst) {
    return;
  }
  thread::spawn(move || loop {
    thread::sleep(Duration::from_millis(1600));
    if !RAISE.load(Ordering::SeqCst) {
      continue;
    }
    let Some(w) = app.get_webview_window("hard-overlay") else {
      continue;
    };
    let _ = w.set_always_on_top(true);
    if w.is_minimized().unwrap_or(false) {
      let _ = w.unminimize();
    }
    if !w.is_visible().unwrap_or(true) {
      let _ = w.show();
    }
    if !w.is_focused().unwrap_or(true) {
      let _ = w.set_focus();
    }
  });
}
