use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForegroundApp {
  pub process_name: String,
  pub window_title: Option<String>,
}

#[cfg(windows)]
pub fn get_foreground_app(capture_title: bool) -> Result<ForegroundApp, String> {
  use windows::Win32::Foundation::{CloseHandle, HWND, MAX_PATH};
  use windows::Win32::System::ProcessStatus::GetModuleBaseNameW;
  use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ};
  use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
  };

  unsafe {
    let hwnd: HWND = GetForegroundWindow();
    if hwnd.0.is_null() {
      return Err("no foreground window".into());
    }

    let mut pid: u32 = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == 0 {
      return Err("no process id".into());
    }

    let process = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, false, pid)
      .map_err(|e| e.to_string())?;

    let mut buf = [0u16; MAX_PATH as usize];
    let len = GetModuleBaseNameW(process, None, &mut buf);
    let _ = CloseHandle(process);
    if len == 0 {
      return Err("failed to read process name".into());
    }

    let raw = String::from_utf16_lossy(&buf[..len as usize]);
    let process_name = raw
      .trim_end_matches(".exe")
      .trim_end_matches(".EXE")
      .to_string();

    let window_title = if capture_title {
      let title_len = GetWindowTextLengthW(hwnd);
      if title_len > 0 {
        let mut title_buf = vec![0u16; (title_len + 1) as usize];
        let written = GetWindowTextW(hwnd, &mut title_buf);
        if written > 0 {
          Some(String::from_utf16_lossy(&title_buf[..written as usize]))
        } else {
          None
        }
      } else {
        None
      }
    } else {
      None
    };

    Ok(ForegroundApp {
      process_name,
      window_title,
    })
  }
}

#[cfg(not(windows))]
pub fn get_foreground_app(_capture_title: bool) -> Result<ForegroundApp, String> {
  Err("foreground capture is Windows-only in this build".into())
}

/// Process names still alive on this PC (lowercase, no .exe). Used to mark
/// time-sinks that are running even when they are not in front.
pub fn running_process_names() -> Vec<String> {
  #[cfg(windows)]
  {
    use windows::Win32::Foundation::{CloseHandle, MAX_PATH};
    use windows::Win32::System::ProcessStatus::{EnumProcesses, GetModuleBaseNameW};
    use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_INFORMATION, PROCESS_VM_READ};

    let mut pids = vec![0u32; 1024];
    let mut needed = 0u32;
    unsafe {
      if EnumProcesses(pids.as_mut_ptr(), (pids.len() * 4) as u32, &mut needed).is_err() {
        return Vec::new();
      }
      let count = (needed as usize) / 4;
      pids.truncate(count.min(pids.len()));
      let mut names = Vec::new();
      for pid in pids {
        if pid == 0 {
          continue;
        }
        let Ok(handle) = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, false, pid) else {
          continue;
        };
        let mut buf = [0u16; MAX_PATH as usize];
        let len = GetModuleBaseNameW(handle, None, &mut buf);
        let _ = CloseHandle(handle);
        if len == 0 {
          continue;
        }
        let raw = String::from_utf16_lossy(&buf[..len as usize]);
        let name = raw
          .trim_end_matches(".exe")
          .trim_end_matches(".EXE")
          .to_lowercase();
        if name.is_empty() || name == "nova-desktop" || name == "nova_desktop" {
          continue;
        }
        names.push(name);
      }
      names.sort();
      names.dedup();
      names
    }
  }
  #[cfg(not(windows))]
  {
    Vec::new()
  }
}
