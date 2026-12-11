use chrono::Utc;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;
const MAX_FILES: usize = 4;
const MAX_LINE_CHARS: usize = 10_000;

#[derive(Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupMetadata {
    operating_system: String,
    runtime: String,
    build_type: String,
    app_version: String,
}

struct ApplicationLogger {
    enabled: AtomicBool,
    directory: Mutex<Option<PathBuf>>,
    startup: Mutex<Option<StartupMetadata>>,
    last_error: Mutex<Option<String>>,
    generation: AtomicU64,
}

static LOGGER: ApplicationLogger = ApplicationLogger {
    enabled: AtomicBool::new(false),
    directory: Mutex::new(None),
    startup: Mutex::new(None),
    last_error: Mutex::new(None),
    generation: AtomicU64::new(0),
};
static LOGGER_INIT: OnceLock<Result<(), String>> = OnceLock::new();

impl log::Log for ApplicationLogger {
    fn enabled(&self, metadata: &log::Metadata<'_>) -> bool {
        metadata.level() <= log::Level::Warn
    }

    fn log(&self, record: &log::Record<'_>) {
        if !self.enabled(record.metadata()) || !self.enabled.load(Ordering::Relaxed) {
            return;
        }
        let line = format_log_line(
            record.level().as_str(),
            Some(record.target()),
            &record.args().to_string(),
        );
        if let Err(error) = append_line(self, &line) {
            report_write_error(self, error);
        }
        let _ = writeln!(std::io::stderr(), "{line}");
    }

    fn flush(&self) {}
}

fn initialize_logger() -> Result<(), String> {
    LOGGER_INIT
        .get_or_init(|| {
            log::set_logger(&LOGGER).map_err(|error| error.to_string())?;
            log::set_max_level(log::LevelFilter::Warn);
            let previous_hook = std::panic::take_hook();
            std::panic::set_hook(Box::new(move |information| {
                if LOGGER.enabled.load(Ordering::SeqCst) {
                    let message = information
                        .payload()
                        .downcast_ref::<&str>()
                        .copied()
                        .or_else(|| {
                            information
                                .payload()
                                .downcast_ref::<String>()
                                .map(String::as_str)
                        })
                        .unwrap_or("Unbekannter Panic");
                    let module = information
                        .location()
                        .map(|location| format!("{}:{}", location.file(), location.line()));
                    let line = format_log_line("PANIC", module.as_deref(), message);
                    if let Err(error) = append_line(&LOGGER, &line) {
                        report_write_error(&LOGGER, error);
                    }
                    let _ = writeln!(std::io::stderr(), "{line}");
                } else {
                    previous_hook(information);
                }
            }));
            Ok(())
        })
        .clone()
}

fn format_log_line(category: &str, module: Option<&str>, message: &str) -> String {
    let module = module
        .filter(|value| !value.is_empty())
        .map(|value| format!(" [{}]", sanitize(value)))
        .unwrap_or_default();
    format!(
        "{} [{}]{} {}",
        Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
        sanitize(category),
        module,
        sanitize(message)
    )
}

fn sanitize(input: &str) -> String {
    let mut value = input.replace(['\r', '\n', '\t'], " ");
    for variable in ["USERPROFILE", "HOME"] {
        if let Ok(path) = std::env::var(variable) {
            if !path.is_empty() {
                value = value.replace(&path, "[local-path]");
            }
        }
    }
    for key in [
        "password",
        "passwd",
        "token",
        "authorization",
        "api_key",
        "apikey",
    ] {
        value = redact_key_value(&value, key);
    }
    if value.contains("://") {
        if let Some(query_start) = value.find('?') {
            let end = value[query_start..]
                .find(|character: char| character.is_whitespace())
                .map(|offset| query_start + offset)
                .unwrap_or(value.len());
            value.replace_range(query_start..end, "?[redacted]");
        }
    }
    value = redact_coordinate_pairs(&value);
    truncate(&value, MAX_LINE_CHARS)
}

fn redact_coordinate_pairs(input: &str) -> String {
    let mut output = String::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index].is_ascii_digit() || matches!(bytes[index], b'-' | b'+') {
            let start = index;
            while index < bytes.len()
                && (bytes[index].is_ascii_digit()
                    || matches!(bytes[index], b'-' | b'+' | b'.' | b',' | b' '))
            {
                index += 1;
            }
            let candidate = &input[start..index];
            let parts = candidate
                .split_once(',')
                .or_else(|| candidate.split_once(' '));
            if let Some((latitude, longitude)) = parts {
                let parsed = latitude
                    .trim()
                    .parse::<f64>()
                    .ok()
                    .zip(longitude.trim().parse::<f64>().ok());
                if let Some((latitude, longitude)) = parsed {
                    if (-90.0..=90.0).contains(&latitude)
                        && (-180.0..=180.0).contains(&longitude)
                        && latitude.fract() != 0.0
                        && longitude.fract() != 0.0
                    {
                        output.push_str("[coordinates]");
                        continue;
                    }
                }
            }
            output.push_str(candidate);
        } else {
            let character = input[index..]
                .chars()
                .next()
                .expect("index is within string");
            output.push(character);
            index += character.len_utf8();
        }
    }
    output
}

fn redact_key_value(input: &str, key: &str) -> String {
    let lower = input.to_ascii_lowercase();
    let Some(key_start) = lower.find(key) else {
        return input.to_string();
    };
    let value_start = input[key_start..]
        .find(['=', ':'])
        .map(|offset| key_start + offset + 1);
    let Some(value_start) = value_start else {
        return input.to_string();
    };
    let value_end = input[value_start..]
        .find(char::is_whitespace)
        .map(|offset| value_start + offset)
        .unwrap_or(input.len());
    format!("{}[redacted]{}", &input[..value_start], &input[value_end..])
}

fn truncate(input: &str, max_chars: usize) -> String {
    if input.chars().count() <= max_chars {
        return input.to_string();
    }
    format!(
        "{}… [gekürzt]",
        input.chars().take(max_chars).collect::<String>()
    )
}

fn write_header(directory: &Path, metadata: &StartupMetadata) -> Result<(), String> {
    let line = format_log_line(
        "STARTUP",
        None,
        &format!(
            "Betriebssystem: {}; Laufzeit: {}; Build: {}; Mapvento: {}",
            metadata.operating_system, metadata.runtime, metadata.build_type, metadata.app_version
        ),
    );
    append_line_to(directory, &line, Some(metadata), Some(&LOGGER.generation))
}

fn append_line(logger: &ApplicationLogger, line: &str) -> Result<(), String> {
    let directory = logger
        .directory
        .lock()
        .map_err(|error| error.to_string())?
        .clone()
        .ok_or_else(|| "Logverzeichnis ist nicht verfügbar.".to_string())?;
    let startup = logger
        .startup
        .lock()
        .map_err(|error| error.to_string())?
        .clone();
    append_line_to(&directory, line, startup.as_ref(), Some(&logger.generation))
}

fn append_line_to(
    directory: &Path,
    line: &str,
    startup: Option<&StartupMetadata>,
    observed_generation: Option<&AtomicU64>,
) -> Result<(), String> {
    std::fs::create_dir_all(directory).map_err(|error| error.to_string())?;
    let lock_path = directory.join("application.lock");
    let lock_file = std::fs::OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .open(lock_path)
        .map_err(|error| error.to_string())?;
    lock_file.lock().map_err(|error| error.to_string())?;

    let generation_path = directory.join("application.generation");
    let generation = match std::fs::read_to_string(&generation_path) {
        Ok(value) => value
            .trim()
            .parse::<u64>()
            .map_err(|error| format!("Ungültiger Log-Generationszähler: {error}"))?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => 0,
        Err(error) => return Err(error.to_string()),
    };
    let generation_changed = observed_generation
        .map(|value| value.load(Ordering::SeqCst) != generation)
        .unwrap_or(false);
    let current = directory.join("application.log");
    let incoming_size = line.len() as u64 + 1;
    let current_size = match std::fs::metadata(&current) {
        Ok(metadata) => metadata.len(),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => 0,
        Err(error) => return Err(error.to_string()),
    };
    let header = startup.map(|metadata| {
        format_log_line(
            "STARTUP",
            None,
            &format!(
                "Betriebssystem: {}; Laufzeit: {}; Build: {}; Mapvento: {}",
                metadata.operating_system,
                metadata.runtime,
                metadata.build_type,
                metadata.app_version
            ),
        )
    });
    let needs_header = current_size == 0 || generation_changed;
    let header_size = if needs_header {
        header.as_ref().map_or(0, |value| value.len() as u64 + 1)
    } else {
        0
    };
    let rotated = current_size > 0 && current_size + incoming_size + header_size > MAX_FILE_BYTES;
    if rotated {
        rotate_logs(directory)?;
    }
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&current)
        .map_err(|error| error.to_string())?;
    let should_write_header = rotated || needs_header;
    if should_write_header && let Some(header_line) = header.as_deref() {
        writeln!(file, "{header_line}").map_err(|error| error.to_string())?;
    }
    if !should_write_header || header.as_deref() != Some(line) {
        writeln!(file, "{}", truncate(line, MAX_LINE_CHARS)).map_err(|error| error.to_string())?;
    }
    file.sync_data().map_err(|error| error.to_string())?;
    drop(file);
    if let Some(observed_generation) = observed_generation {
        observed_generation.store(generation, Ordering::SeqCst);
    }
    lock_file.unlock().map_err(|error| error.to_string())
}

fn rotate_logs(directory: &Path) -> Result<(), String> {
    let oldest = directory.join(format!("application.log.{}", MAX_FILES - 1));
    if oldest.exists() {
        std::fs::remove_file(oldest).map_err(|error| error.to_string())?;
    }
    for index in (1..MAX_FILES - 1).rev() {
        let source = directory.join(format!("application.log.{index}"));
        if source.exists() {
            std::fs::rename(
                source,
                directory.join(format!("application.log.{}", index + 1)),
            )
            .map_err(|error| error.to_string())?;
        }
    }
    let current = directory.join("application.log");
    if current.exists() {
        std::fs::rename(current, directory.join("application.log.1"))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn report_write_error(logger: &ApplicationLogger, error: String) {
    let line = format_log_line("ERROR", Some("application-logging"), &error);
    let _ = writeln!(std::io::stderr(), "{line}");
    if let Ok(mut last_error) = logger.last_error.lock() {
        *last_error = Some(error);
    }
}

#[tauri::command]
pub fn configure_application_logging(
    app: tauri::AppHandle,
    enabled: bool,
    startup: StartupMetadata,
) -> Result<Option<String>, String> {
    initialize_logger().map_err(|error| {
        let line = format_log_line("ERROR", Some("application-logging"), &error);
        let _ = writeln!(std::io::stderr(), "{line}");
        error
    })?;
    let directory = app.path().app_log_dir().map_err(|error| {
        let message = format!("Logverzeichnis konnte nicht ermittelt werden: {error}");
        let line = format_log_line("ERROR", Some("application-logging"), &message);
        let _ = writeln!(std::io::stderr(), "{line}");
        message
    })?;
    std::fs::create_dir_all(&directory).map_err(|error| {
        let message = format!("Logverzeichnis konnte nicht erstellt werden: {error}");
        let line = format_log_line("ERROR", Some("application-logging"), &message);
        let _ = writeln!(std::io::stderr(), "{line}");
        message
    })?;
    *LOGGER.directory.lock().map_err(|error| error.to_string())? = Some(directory.clone());
    *LOGGER.startup.lock().map_err(|error| error.to_string())? = Some(startup.clone());
    let was_enabled = LOGGER.enabled.swap(enabled, Ordering::SeqCst);
    if enabled && !was_enabled {
        if let Err(error) = write_header(&directory, &startup) {
            LOGGER.enabled.store(false, Ordering::SeqCst);
            report_write_error(&LOGGER, error.clone());
            return Err(error);
        }
    }
    Ok(Some(directory.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn write_application_log(
    category: String,
    module: Option<String>,
    message: String,
) -> Result<(), String> {
    if !LOGGER.enabled.load(Ordering::SeqCst) {
        return Ok(());
    }
    let line = format_log_line(&category, module.as_deref(), &message);
    append_line(&LOGGER, &line).map_err(|error| {
        report_write_error(&LOGGER, error.clone());
        error
    })?;
    let _ = writeln!(std::io::stderr(), "{line}");
    Ok(())
}

#[tauri::command]
pub fn get_application_log_info(app: tauri::AppHandle) -> Result<(String, Option<String>), String> {
    let directory = app
        .path()
        .app_log_dir()
        .map_err(|error| format!("Logverzeichnis konnte nicht ermittelt werden: {error}"))?;
    let error = LOGGER
        .last_error
        .lock()
        .map_err(|error| error.to_string())?
        .take();
    Ok((directory.to_string_lossy().into_owned(), error))
}

#[tauri::command]
pub async fn export_application_logs(app: tauri::AppHandle) -> Result<bool, String> {
    let directory = app
        .path()
        .app_log_dir()
        .map_err(|error| format!("Logverzeichnis konnte nicht ermittelt werden: {error}"))?;
    let content = read_log_snapshot(&directory)?;
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_file_name("mapvento-log.txt")
        .add_filter("Textdatei", &["txt"])
        .save_file(move |path| {
            let _ = sender.send(path);
        });
    let selected = tauri::async_runtime::spawn_blocking(move || receiver.recv())
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())?;
    let Some(path) = selected else {
        return Ok(false);
    };
    let path = path.into_path().map_err(|error| error.to_string())?;
    std::fs::write(path, content).map_err(|error| error.to_string())?;
    Ok(true)
}

fn read_log_snapshot(directory: &Path) -> Result<String, String> {
    let lock_file = std::fs::OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .open(directory.join("application.lock"))
        .map_err(|error| error.to_string())?;
    lock_file.lock().map_err(|error| error.to_string())?;
    let mut content = String::new();
    for index in (1..MAX_FILES).rev() {
        let path = directory.join(format!("application.log.{index}"));
        match std::fs::read_to_string(path) {
            Ok(file) => content.push_str(&file),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => return Err(error.to_string()),
        }
    }
    match std::fs::read_to_string(directory.join("application.log")) {
        Ok(file) => content.push_str(&file),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(error.to_string()),
    }
    lock_file.unlock().map_err(|error| error.to_string())?;
    Ok(content)
}

#[tauri::command]
pub fn delete_application_logs(app: tauri::AppHandle) -> Result<(), String> {
    let directory = app
        .path()
        .app_log_dir()
        .map_err(|error| format!("Logverzeichnis konnte nicht ermittelt werden: {error}"))?;
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let lock_file = std::fs::OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .open(directory.join("application.lock"))
        .map_err(|error| error.to_string())?;
    lock_file.lock().map_err(|error| error.to_string())?;
    for index in 0..MAX_FILES {
        let path = if index == 0 {
            directory.join("application.log")
        } else {
            directory.join(format!("application.log.{index}"))
        };
        if path.exists() {
            std::fs::remove_file(path).map_err(|error| error.to_string())?;
        }
    }
    let generation_path = directory.join("application.generation");
    let current = match std::fs::read_to_string(&generation_path) {
        Ok(value) => value
            .trim()
            .parse::<u64>()
            .map_err(|error| format!("Ungültiger Log-Generationszähler: {error}"))?,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => 0,
        Err(error) => return Err(error.to_string()),
    };
    let next = current
        .checked_add(1)
        .ok_or_else(|| "Log-Generationszähler ist übergelaufen.".to_string())?;
    std::fs::write(generation_path, next.to_string()).map_err(|error| error.to_string())?;
    LOGGER.generation.store(current, Ordering::SeqCst);
    lock_file.unlock().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn take_application_log_error() -> Result<Option<String>, String> {
    Ok(LOGGER
        .last_error
        .lock()
        .map_err(|error| error.to_string())?
        .take())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_removes_newlines_credentials_and_url_queries() {
        let cleaned = sanitize("failed\npassword=secret https://example.test/route?token=private");
        assert!(!cleaned.contains('\n'));
        assert!(!cleaned.contains("secret"));
        assert!(!cleaned.contains("private"));
        assert!(cleaned.contains("[redacted]"));
    }

    #[test]
    fn sanitize_removes_decimal_coordinate_pairs() {
        assert_eq!(
            sanitize("route at 51.1234, 10.9876"),
            "route at [coordinates]"
        );
    }

    #[test]
    fn a_new_log_generation_starts_with_environment_metadata() {
        let directory = std::env::temp_dir().join(format!(
            "mapvento-log-test-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let metadata = StartupMetadata {
            operating_system: "Windows".to_string(),
            runtime: "Tauri Desktop".to_string(),
            build_type: "Test".to_string(),
            app_version: "0.1.0".to_string(),
        };
        let generation = AtomicU64::new(0);
        append_line_to(
            &directory,
            "first entry",
            Some(&metadata),
            Some(&generation),
        )
        .unwrap();
        std::fs::write(directory.join("application.generation"), "1").unwrap();
        append_line_to(
            &directory,
            "next instance entry",
            Some(&metadata),
            Some(&generation),
        )
        .unwrap();
        let log = std::fs::read_to_string(directory.join("application.log")).unwrap();
        let lines = log.lines().collect::<Vec<_>>();
        assert_eq!(lines.len(), 4);
        assert!(lines[0].contains("[STARTUP]"));
        assert_eq!(lines[1], "first entry");
        assert!(lines[2].contains("[STARTUP]"));
        assert_eq!(lines[3], "next instance entry");
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn sanitize_marks_truncated_lines() {
        let cleaned = sanitize(&"x".repeat(MAX_LINE_CHARS + 4));
        assert!(cleaned.ends_with("[gekürzt]"));
        assert!(cleaned.chars().count() < MAX_LINE_CHARS + 20);
    }
}
