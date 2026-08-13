/// Desktop app → category map (privacy: categories sync; process names stay local by default).

const ENTERTAINMENT_TITLE: &[&str] = &[
  "youtube",
  "netflix",
  "twitch",
  "reddit",
  "tiktok",
  "instagram",
  "facebook",
  "twitter",
  "x.com",
  "hulu",
  "disney+",
];

const DEEP_TITLE: &[&str] = &[
  "google docs",
  "google sheets",
  "google slides",
  "notion",
  "figma",
  "linear",
  "github",
];

/// When titles are on, tell YouTube from Docs inside the same browser process.
pub fn map_app_with_title(process_name: &str, title: Option<&str>) -> String {
  let t = title.unwrap_or("").to_lowercase();
  if !t.is_empty() {
    if ENTERTAINMENT_TITLE.iter().any(|w| t.contains(w)) {
      return "entertainment".into();
    }
    if DEEP_TITLE.iter().any(|w| t.contains(w)) {
      return "deep_work".into();
    }
  }
  map_app(process_name)
}

pub fn map_app(process_name: &str) -> String {
  let key = process_name.to_lowercase();
  let key = key.trim_end_matches(".exe");

  match key {
    "code" | "cursor" | "devenv" | "idea64" | "webstorm64" | "pycharm64" | "windows terminal"
    | "windowsterminal" | "powershell" | "pwsh" | "cmd" | "git" | "githubdesktop" => {
      "deep_work".into()
    }
    "chrome" | "msedge" | "firefox" | "brave" | "opera" | "arc" => "browser".into(),
    "slack" | "teams" | "ms-teams" | "discord" | "zoom" | "outlook" | "mail" | "whatsapp" => {
      "communication".into()
    }
    "spotify" | "vlc" | "netflix" | "steam" | "epicgameslauncher" => "entertainment".into(),
    "explorer" | "searchhost" | "shellexperiencehost" | "applicationframehost"
    | "systemsettings" | "taskmgr" => "system".into(),
    "nova-desktop" | "nova_desktop" => "nova".into(),
    _ => "other".into(),
  }
}

pub fn display_name(process_name: &str) -> String {
  let key = process_name.to_lowercase();
  let key = key.trim_end_matches(".exe");
  match key {
    "code" => "VS Code".into(),
    "cursor" => "Cursor".into(),
    "chrome" => "Chrome".into(),
    "msedge" => "Edge".into(),
    "firefox" => "Firefox".into(),
    "slack" => "Slack".into(),
    "teams" | "ms-teams" => "Teams".into(),
    "explorer" => "File Explorer".into(),
    "windowsterminal" | "windows terminal" => "Terminal".into(),
    "spotify" => "Spotify".into(),
    other => {
      let mut chars = other.chars();
      match chars.next() {
        Some(c) => format!("{}{}", c.to_uppercase(), chars.as_str()),
        None => other.to_string(),
      }
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn youtube_title_is_entertainment() {
    assert_eq!(
      map_app_with_title("chrome", Some("YouTube - Google Chrome")),
      "entertainment"
    );
  }

  #[test]
  fn docs_title_is_deep_work() {
    assert_eq!(
      map_app_with_title("msedge", Some("Untitled document - Google Docs")),
      "deep_work"
    );
  }

  #[test]
  fn chrome_without_title_is_browser() {
    assert_eq!(map_app_with_title("chrome", None), "browser");
  }
}
