use crate::{AppUsageRow, CategoryUsageRow, TodaySummary};
use chrono::{DateTime, Local, Utc};
use rusqlite::{params, Connection};
use serde_json::{json, Value};
use std::path::PathBuf;
use uuid::Uuid;

pub struct Database {
  conn: Connection,
}

#[derive(Debug, Clone)]
pub struct Settings {
  pub capture_titles: bool,
  pub category_sync: bool,
  pub start_on_login: bool,
}

impl Database {
  pub fn open() -> Result<Self, String> {
    let path = db_path()?;
    if let Some(parent) = path.parent() {
      std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let conn = Connection::open(&path).map_err(|e| e.to_string())?;
    let db = Self { conn };
    db.migrate()?;
    Ok(db)
  }

  fn migrate(&self) -> Result<(), String> {
    self
      .conn
      .execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          date_key TEXT NOT NULL,
          app_key TEXT NOT NULL,
          display_name TEXT NOT NULL,
          category_id TEXT NOT NULL,
          window_title TEXT,
          started_at TEXT NOT NULL,
          ended_at TEXT NOT NULL,
          duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0)
        );
        CREATE INDEX IF NOT EXISTS sessions_date_idx ON sessions(date_key);
        CREATE INDEX IF NOT EXISTS sessions_app_idx ON sessions(date_key, app_key);
        "#,
      )
      .map_err(|e| e.to_string())?;

    // Defaults: title capture OFF, category sync OFF
    self.ensure_setting("capture_titles", "0")?;
    self.ensure_setting("category_sync", "0")?;
    self.ensure_setting("start_on_login", "0")?;
    Ok(())
  }

  fn ensure_setting(&self, key: &str, default: &str) -> Result<(), String> {
    self
      .conn
      .execute(
        "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
        params![key, default],
      )
      .map_err(|e| e.to_string())?;
    Ok(())
  }

  pub fn get_or_create_device_id(&self) -> Result<String, String> {
    let existing: Result<String, _> = self.conn.query_row(
      "SELECT value FROM meta WHERE key = 'device_id'",
      [],
      |row| row.get(0),
    );
    if let Ok(id) = existing {
      return Ok(id);
    }
    let id = format!("win-{}", Uuid::new_v4());
    self
      .conn
      .execute(
        "INSERT INTO meta (key, value) VALUES ('device_id', ?1)",
        params![id],
      )
      .map_err(|e| e.to_string())?;
    Ok(id)
  }

  pub fn get_settings(&self) -> Result<Settings, String> {
    Ok(Settings {
      capture_titles: self.get_bool("capture_titles")?,
      category_sync: self.get_bool("category_sync")?,
      start_on_login: self.get_bool("start_on_login")?,
    })
  }

  fn get_bool(&self, key: &str) -> Result<bool, String> {
    let value: String = self
      .conn
      .query_row(
        "SELECT value FROM settings WHERE key = ?1",
        params![key],
        |row| row.get(0),
      )
      .unwrap_or_else(|_| "0".into());
    Ok(value == "1" || value.eq_ignore_ascii_case("true"))
  }

  pub fn set_setting(&self, key: &str, value: bool) -> Result<(), String> {
    let allowed = ["capture_titles", "category_sync", "start_on_login"];
    if !allowed.contains(&key) {
      return Err(format!("unknown setting: {key}"));
    }
    self
      .conn
      .execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, if value { "1" } else { "0" }],
      )
      .map_err(|e| e.to_string())?;
    Ok(())
  }

  pub fn record_segment(
    &self,
    app_key: &str,
    display_name: &str,
    category_id: &str,
    window_title: Option<&str>,
    started_at: DateTime<Utc>,
    ended_at: DateTime<Utc>,
    duration_ms: i64,
  ) -> Result<(), String> {
    let date_key = Local::now().format("%Y-%m-%d").to_string();
    let id = Uuid::new_v4().to_string();
    self
      .conn
      .execute(
        r#"
        INSERT INTO sessions (
          id, date_key, app_key, display_name, category_id, window_title,
          started_at, ended_at, duration_ms
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
        "#,
        params![
          id,
          date_key,
          app_key,
          display_name,
          category_id,
          window_title,
          started_at.to_rfc3339(),
          ended_at.to_rfc3339(),
          duration_ms
        ],
      )
      .map_err(|e| e.to_string())?;
    Ok(())
  }

  pub fn today_summary(&self, current_app: Option<String>) -> Result<TodaySummary, String> {
    let date_key = Local::now().format("%Y-%m-%d").to_string();

    let total_ms: i64 = self
      .conn
      .query_row(
        "SELECT COALESCE(SUM(duration_ms), 0) FROM sessions WHERE date_key = ?1",
        params![date_key],
        |row| row.get(0),
      )
      .map_err(|e| e.to_string())?;

    let mut stmt = self
      .conn
      .prepare(
        r#"
        SELECT app_key, display_name, category_id, SUM(duration_ms) as duration_ms
        FROM sessions
        WHERE date_key = ?1
        GROUP BY app_key, display_name, category_id
        ORDER BY duration_ms DESC
        LIMIT 16
        "#,
      )
      .map_err(|e| e.to_string())?;

    let by_app = stmt
      .query_map(params![date_key], |row| {
        Ok(AppUsageRow {
          app_key: row.get(0)?,
          display_name: row.get(1)?,
          category_id: row.get(2)?,
          duration_ms: row.get(3)?,
        })
      })
      .map_err(|e| e.to_string())?
      .collect::<Result<Vec<_>, _>>()
      .map_err(|e| e.to_string())?;

    let mut cat_stmt = self
      .conn
      .prepare(
        r#"
        SELECT category_id, SUM(duration_ms) as duration_ms
        FROM sessions
        WHERE date_key = ?1
        GROUP BY category_id
        ORDER BY duration_ms DESC
        "#,
      )
      .map_err(|e| e.to_string())?;

    let by_category = cat_stmt
      .query_map(params![date_key], |row| {
        Ok(CategoryUsageRow {
          category_id: row.get(0)?,
          duration_ms: row.get(1)?,
        })
      })
      .map_err(|e| e.to_string())?
      .collect::<Result<Vec<_>, _>>()
      .map_err(|e| e.to_string())?;

    Ok(TodaySummary {
      date_key,
      total_ms,
      by_app,
      by_category,
      current_app,
      running_apps: Vec::new(),
    })
  }

  pub fn category_breakdown_json(&self) -> Result<Value, String> {
    let date_key = Local::now().format("%Y-%m-%d").to_string();
    let mut stmt = self
      .conn
      .prepare(
        r#"
        SELECT category_id, SUM(duration_ms)
        FROM sessions WHERE date_key = ?1
        GROUP BY category_id
        "#,
      )
      .map_err(|e| e.to_string())?;

    let mut map = serde_json::Map::new();
    let rows = stmt
      .query_map(params![date_key], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
      })
      .map_err(|e| e.to_string())?;

    let mut total_ms = 0i64;
    let mut focus_ms = 0i64;
    let mut distractor_ms = 0i64;

    for row in rows {
      let (cat, ms) = row.map_err(|e| e.to_string())?;
      total_ms += ms;
      match cat.as_str() {
        "deep_work" => focus_ms += ms,
        "entertainment" | "browser" => distractor_ms += ms,
        _ => {}
      }
      map.insert(cat, json!(ms));
    }

    Ok(json!({
      "dateKey": date_key,
      "totalMs": total_ms,
      "focusMs": focus_ms,
      "distractorMs": distractor_ms,
      "afterHoursMs": 0,
      "categoryBreakdown": map,
      "source": "windows"
    }))
  }

  /// Last 7 local calendar days of totals (oldest → newest).
  pub fn week_trend(&self) -> Result<Vec<DayTrendRow>, String> {
    let today = Local::now().date_naive();
    let mut out = Vec::with_capacity(7);
    for i in (0..7).rev() {
      let day = today - chrono::Duration::days(i);
      let date_key = day.format("%Y-%m-%d").to_string();
      let total_ms: i64 = self
        .conn
        .query_row(
          "SELECT COALESCE(SUM(duration_ms), 0) FROM sessions WHERE date_key = ?1",
          params![date_key],
          |row| row.get(0),
        )
        .unwrap_or(0);
      let deep_ms: i64 = self
        .conn
        .query_row(
          "SELECT COALESCE(SUM(duration_ms), 0) FROM sessions WHERE date_key = ?1 AND category_id = 'deep_work'",
          params![date_key],
          |row| row.get(0),
        )
        .unwrap_or(0);
      out.push(DayTrendRow {
        date_key,
        weekday: day.format("%a").to_string(),
        total_ms,
        deep_ms,
      });
    }
    Ok(out)
  }
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DayTrendRow {
  pub date_key: String,
  pub weekday: String,
  pub total_ms: i64,
  pub deep_ms: i64,
}

fn db_path() -> Result<PathBuf, String> {
  let base = dirs::data_dir().ok_or_else(|| "no data dir".to_string())?;
  Ok(base.join("NovaDesktop").join("nova-desktop.sqlite3"))
}
