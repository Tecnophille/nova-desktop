//! Pause (suspend) blocked apps on Windows. Hard / Pro only.
//! Re-launch is caught on the next tick. We never touch Nova or shell processes.

use crate::category;
use crate::nudge::{AppLimit, NudgeSnapshot};
use crate::AppState;
use chrono::Local;
use parking_lot::Mutex;
use std::collections::HashSet;
use std::sync::{Arc, LazyLock};
use std::thread;
use std::time::Duration;

static SUSPENDED: LazyLock<Mutex<HashSet<u32>>> = LazyLock::new(|| Mutex::new(HashSet::new()));

const SKIP: &[&str] = &[
  "nova-desktop",
  "nova_desktop",
  "explorer",
  "dwm",
  "csrss",
  "winlogon",
  "services",
  "lsass",
  "smss",
  "system",
  "svchost",
  "searchhost",
  "runtimebroker",
  "sihost",
  "taskmgr",
  "shellexperiencehost",
  "applicationframehost",
  "textinputhost",
  "startmenuexperiencehost",
  "conhost",
  "dllhost",
  "fontdrvhost",
  "wininit",
  "lsm",
  "securityhealthservice",
  "msmpeng",
];

pub fn start(state: Arc<AppState>) {
  enable_debug_privilege();
  thread::spawn(move || loop {
    thread::sleep(Duration::from_millis(700));
    apply(&state);
  });
}

pub fn resume_all() {
  let pids: Vec<u32> = SUSPENDED.lock().iter().copied().collect();
  for pid in pids {
    resume_pid(pid);
  }
  SUSPENDED.lock().clear();
}

fn apply(state: &Arc<AppState>) {
  let snap = state.nudge_snapshot.lock().clone();
  let capture = *state.capture_titles.lock();
  let current = crate::foreground::get_foreground_app(capture)
    .ok()
    .map(|a| a.process_name);
  let summary = match state.db.lock().today_summary(current) {
    Ok(s) => s,
    Err(_) => return,
  };
  let now = Local::now();
  let date_key = now.format("%Y-%m-%d").to_string();
  let procs = list_processes();
  let mut should_hold: HashSet<u32> = HashSet::new();

  for (pid, name) in &procs {
    if should_block_process(&snap, &summary, &date_key, name) {
      should_hold.insert(*pid);
    }
  }

  let held: HashSet<u32> = SUSPENDED.lock().clone();
  for pid in held.difference(&should_hold) {
    resume_pid(*pid);
  }
  for pid in should_hold.difference(&held) {
    if suspend_pid(*pid) {
      SUSPENDED.lock().insert(*pid);
    }
  }
  SUSPENDED.lock().retain(|p| should_hold.contains(p));
}

fn should_block_process(
  snap: &NudgeSnapshot,
  summary: &crate::TodaySummary,
  date_key: &str,
  process: &str,
) -> bool {
  if is_skip(process) {
    return false;
  }
  if snap.focus_active {
    if let Some(lock) = snap.focus_lock_app.as_deref() {
      let lock = lock.trim().to_lowercase();
      if !lock.is_empty() && !process_matches(&lock, process) && is_pull_process(process) {
        return true;
      }
    }
  }

  for limit in &snap.limits {
    if !limit.enabled || limit.mode != "hard" {
      continue;
    }
    if !crate::nudge::schedule_allows(limit, &snap.prefs, Local::now()) {
      continue;
    }
    if still_unlocked(&snap.runtime.hard_unlock_until, &limit.id) {
      continue;
    }
    if !limit_matches_process(limit, process) {
      continue;
    }
    if lock_active(limit, date_key) {
      return true;
    }
    if minutes_crossed(limit, summary, process) {
      return true;
    }
  }
  false
}

fn lock_active(limit: &AppLimit, today: &str) -> bool {
  match limit.lock_scope.as_str() {
    "today" => true,
    "until" => limit
      .until_date
      .as_deref()
      .map(|d| today <= d)
      .unwrap_or(false),
    _ => false,
  }
}

fn minutes_crossed(limit: &AppLimit, summary: &crate::TodaySummary, process: &str) -> bool {
  let used = used_ms(limit, summary, process);
  let soft = limit.soft_daily_mins.max(1);
  let hard = limit
    .hard_daily_mins
    .unwrap_or(((soft as f64) * 1.5).round() as i64)
    .max(soft);
  (used / 60_000) >= hard
}

fn used_ms(limit: &AppLimit, summary: &crate::TodaySummary, process: &str) -> i64 {
  if limit.kind == "category" {
    return summary
      .by_category
      .iter()
      .find(|c| c.category_id.eq_ignore_ascii_case(&limit.target))
      .map(|c| c.duration_ms)
      .unwrap_or(0);
  }
  summary
    .by_app
    .iter()
    .find(|a| {
      a.app_key.eq_ignore_ascii_case(&limit.target)
        || a.display_name.eq_ignore_ascii_case(&limit.label)
        || process_matches(&limit.target, &a.app_key)
        || process_matches(process, &a.app_key)
    })
    .map(|a| a.duration_ms)
    .unwrap_or(0)
}

fn limit_matches_process(limit: &AppLimit, process: &str) -> bool {
  if limit.kind == "category" {
    return category::map_app(process).eq_ignore_ascii_case(&limit.target);
  }
  process_matches(&limit.target, process) || process_matches(&limit.label, process)
}

fn process_matches(needle: &str, process: &str) -> bool {
  let n = needle.to_lowercase().replace(' ', "");
  let p = process.to_lowercase().replace(' ', "");
  !n.is_empty() && (p == n || p.contains(&n) || n.contains(&p))
}

fn is_pull_process(process: &str) -> bool {
  matches!(
    category::map_app(process).as_str(),
    "browser" | "entertainment" | "communication"
  )
}

fn is_skip(process: &str) -> bool {
  let p = process.to_lowercase();
  SKIP.iter().any(|s| p == *s || p.starts_with(s))
}

fn still_unlocked(map: &std::collections::HashMap<String, String>, id: &str) -> bool {
  map
    .get(id)
    .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
    .map(|d| d.with_timezone(&chrono::Utc) > chrono::Utc::now())
    .unwrap_or(false)
}

#[cfg(windows)]
fn list_processes() -> Vec<(u32, String)> {
  use windows::Win32::Foundation::{CloseHandle, MAX_PATH};
  use windows::Win32::System::ProcessStatus::EnumProcesses;
  use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
  };

  let mut pids = vec![0u32; 2048];
  let mut needed = 0u32;
  unsafe {
    if EnumProcesses(pids.as_mut_ptr(), (pids.len() * 4) as u32, &mut needed).is_err() {
      return Vec::new();
    }
    let count = ((needed as usize) / 4).min(pids.len());
    let mut out = Vec::new();
    for pid in pids.into_iter().take(count) {
      if pid == 0 {
        continue;
      }
      let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
        continue;
      };
      let mut buf = [0u16; MAX_PATH as usize];
      let mut size = buf.len() as u32;
      let ok = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut size);
      let _ = CloseHandle(handle);
      if ok.is_err() || size == 0 {
        continue;
      }
      let raw = String::from_utf16_lossy(&buf[..size as usize]);
      let file = raw.rsplit(['\\', '/']).next().unwrap_or(&raw);
      let name = file
        .trim_end_matches(".exe")
        .trim_end_matches(".EXE")
        .to_lowercase();
      if !name.is_empty() {
        out.push((pid, name));
      }
    }
    out
  }
}

#[cfg(not(windows))]
fn list_processes() -> Vec<(u32, String)> {
  Vec::new()
}

#[cfg(windows)]
fn suspend_pid(pid: u32) -> bool {
  let frozen = nt_process(pid, true) || freeze_threads(pid, true);
  if frozen {
    minimize_pid(pid);
  }
  frozen
}

#[cfg(windows)]
fn resume_pid(pid: u32) {
  let _ = nt_process(pid, false);
  let _ = freeze_threads(pid, false);
}

#[cfg(not(windows))]
fn suspend_pid(_pid: u32) -> bool {
  false
}

#[cfg(not(windows))]
fn resume_pid(_pid: u32) {}

#[cfg(windows)]
fn enable_debug_privilege() {
  use windows::Win32::Foundation::{CloseHandle, HANDLE, LUID};
  use windows::Win32::Security::{
    AdjustTokenPrivileges, LookupPrivilegeValueW, SE_PRIVILEGE_ENABLED, TOKEN_ADJUST_PRIVILEGES,
    TOKEN_PRIVILEGES, TOKEN_QUERY,
  };
  use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
  use windows::core::w;

  unsafe {
    let mut token = HANDLE::default();
    if OpenProcessToken(
      GetCurrentProcess(),
      TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY,
      &mut token,
    )
    .is_err()
    {
      return;
    }
    let mut luid = LUID::default();
    if LookupPrivilegeValueW(None, w!("SeDebugPrivilege"), &mut luid).is_ok() {
      let tp = TOKEN_PRIVILEGES {
        PrivilegeCount: 1,
        Privileges: [windows::Win32::Security::LUID_AND_ATTRIBUTES {
          Luid: luid,
          Attributes: SE_PRIVILEGE_ENABLED,
        }],
      };
      let _ = AdjustTokenPrivileges(token, false, Some(&tp), 0, None, None);
    }
    let _ = CloseHandle(token);
  }
}

#[cfg(not(windows))]
fn enable_debug_privilege() {}

#[cfg(windows)]
fn nt_process(pid: u32, suspend: bool) -> bool {
  use windows::Win32::Foundation::{CloseHandle, HANDLE};
  use windows::Win32::System::Threading::{OpenProcess, PROCESS_SUSPEND_RESUME};

  #[link(name = "ntdll")]
  extern "system" {
    fn NtSuspendProcess(process: HANDLE) -> i32;
    fn NtResumeProcess(process: HANDLE) -> i32;
  }

  unsafe {
    let Ok(handle) = OpenProcess(PROCESS_SUSPEND_RESUME, false, pid) else {
      return false;
    };
    let status = if suspend {
      NtSuspendProcess(handle)
    } else {
      NtResumeProcess(handle)
    };
    let _ = CloseHandle(handle);
    status >= 0
  }
}

#[cfg(windows)]
fn freeze_threads(pid: u32, suspend: bool) -> bool {
  use windows::Win32::Foundation::CloseHandle;
  use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Thread32First, Thread32Next, TH32CS_SNAPTHREAD, THREADENTRY32,
  };
  use windows::Win32::System::Threading::{OpenThread, ResumeThread, SuspendThread, THREAD_SUSPEND_RESUME};

  unsafe {
    let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0) else {
      return false;
    };
    let mut te = THREADENTRY32 {
      dwSize: std::mem::size_of::<THREADENTRY32>() as u32,
      ..Default::default()
    };
    let mut any = false;
    if Thread32First(snap, &mut te).is_ok() {
      loop {
        if te.th32OwnerProcessID == pid {
          if let Ok(th) = OpenThread(THREAD_SUSPEND_RESUME, false, te.th32ThreadID) {
            if suspend {
              let _ = SuspendThread(th);
            } else {
              let _ = ResumeThread(th);
            }
            let _ = CloseHandle(th);
            any = true;
          }
        }
        if Thread32Next(snap, &mut te).is_err() {
          break;
        }
      }
    }
    let _ = CloseHandle(snap);
    any
  }
}

#[cfg(windows)]
fn minimize_pid(pid: u32) {
  use windows::Win32::Foundation::{BOOL, HWND, LPARAM};
  use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowThreadProcessId, IsWindowVisible, ShowWindow, SW_MINIMIZE,
  };

  unsafe extern "system" fn each(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let target = lparam.0 as u32;
    let mut found = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut found));
    if found == target && IsWindowVisible(hwnd).as_bool() {
      let _ = ShowWindow(hwnd, SW_MINIMIZE);
    }
    true.into()
  }

  unsafe {
    let _ = EnumWindows(Some(each), LPARAM(pid as isize));
  }
}
