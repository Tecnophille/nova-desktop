/// Desktop app → category map (privacy: categories sync; process names stay local by default).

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
