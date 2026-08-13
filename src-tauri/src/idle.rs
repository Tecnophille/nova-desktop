/// User idle time since last keyboard/mouse input. 0 if unknown.

const IDLE_THRESHOLD_MS: u32 = 120_000;

#[cfg(windows)]
pub fn last_input_idle_ms() -> u32 {
  use windows::Win32::System::SystemInformation::GetTickCount;
  use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

  unsafe {
    let mut info = LASTINPUTINFO {
      cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
      dwTime: 0,
    };
    if GetLastInputInfo(&mut info).as_bool() {
      GetTickCount().wrapping_sub(info.dwTime)
    } else {
      0
    }
  }
}

#[cfg(not(windows))]
pub fn last_input_idle_ms() -> u32 {
  0
}

pub fn is_idle() -> bool {
  last_input_idle_ms() >= IDLE_THRESHOLD_MS
}
