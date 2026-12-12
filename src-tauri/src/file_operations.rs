use std::path::{Path, PathBuf};
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;

#[derive(serde::Serialize)]
pub struct OpenedProject {
    path: String,
    content: String,
    directory: String,
}

#[derive(serde::Serialize)]
pub struct SavedFile {
    path: String,
    directory: String,
}

fn file_directory(path: &Path) -> Result<String, String> {
    path.parent()
        .and_then(Path::to_str)
        .filter(|directory| !directory.is_empty())
        .map(str::to_owned)
        .ok_or_else(|| "Selected file has no valid parent directory".to_string())
}

fn start_directory(
    app: &tauri::AppHandle,
    preferred: Option<String>,
    project_path: Option<String>,
) -> Result<PathBuf, String> {
    let home = app
        .path()
        .home_dir()
        .map_err(|error| format!("Could not find home directory: {error}"))?;
    Ok(choose_start_directory(
        preferred.as_deref(),
        project_path.as_deref(),
        &home,
    ))
}

fn choose_start_directory(
    preferred: Option<&str>,
    project_path: Option<&str>,
    home: &Path,
) -> PathBuf {
    fn accessible(path: &Path) -> bool {
        path.is_dir() && std::fs::read_dir(path).is_ok()
    }

    preferred
        .map(Path::new)
        .filter(|path| {
            let available = accessible(path);
            if !available {
                log::warn!("Remembered file-dialog directory is unavailable");
            }
            available
        })
        .or_else(|| {
            project_path
                .as_deref()
                .and_then(|path| Path::new(path).parent())
                .filter(|path| {
                    let available = accessible(path);
                    if !available {
                        log::warn!("Project file-dialog directory is unavailable");
                    }
                    available
                })
        })
        .map(Path::to_path_buf)
        .unwrap_or_else(|| home.to_path_buf())
}

#[derive(Default)]
pub struct ProjectPaths(std::sync::Mutex<std::collections::HashSet<std::path::PathBuf>>);

#[tauri::command]
pub async fn open_project_file(
    app: tauri::AppHandle,
    paths: tauri::State<'_, ProjectPaths>,
    directory: Option<String>,
) -> Result<Option<OpenedProject>, String> {
    let directory = start_directory(&app, directory, None)?;
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_directory(directory)
        .add_filter("JSON", &["json"])
        .pick_file(move |path| {
            let _ = sender.send(path);
        });
    let selected = tauri::async_runtime::spawn_blocking(move || receiver.recv())
        .await
        .map_err(|error| format!("Dialog failed: {error}"))?
        .map_err(|error| format!("Dialog failed: {error}"))?;
    let Some(path) = selected else {
        return Ok(None);
    };
    let path = path
        .into_path()
        .map_err(|error| format!("Invalid path: {error}"))?;
    let content =
        std::fs::read_to_string(&path).map_err(|error| format!("Could not read file: {error}"))?;
    paths
        .0
        .lock()
        .map_err(|error| format!("Project paths unavailable: {error}"))?
        .insert(path.clone());
    Ok(Some(OpenedProject {
        path: path.to_string_lossy().into_owned(),
        content,
        directory: file_directory(&path)?,
    }))
}

#[tauri::command]
pub async fn open_gpx_file(
    app: tauri::AppHandle,
    directory: Option<String>,
) -> Result<Option<OpenedProject>, String> {
    let directory = start_directory(&app, directory, None)?;
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_directory(directory)
        .add_filter("GPX", &["gpx"])
        .pick_file(move |path| {
            let _ = sender.send(path);
        });
    let selected = tauri::async_runtime::spawn_blocking(move || receiver.recv())
        .await
        .map_err(|error| format!("Dialog failed: {error}"))?
        .map_err(|error| format!("Dialog failed: {error}"))?;
    let Some(path) = selected else {
        return Ok(None);
    };
    let path = path
        .into_path()
        .map_err(|error| format!("Invalid path: {error}"))?;
    let content = std::fs::read_to_string(&path)
        .map_err(|error| format!("Could not read GPX file: {error}"))?;
    Ok(Some(OpenedProject {
        path: path.to_string_lossy().into_owned(),
        content,
        directory: file_directory(&path)?,
    }))
}

#[tauri::command]
pub async fn save_project_file(
    app: tauri::AppHandle,
    paths: tauri::State<'_, ProjectPaths>,
    filename: String,
    content: String,
    path: Option<String>,
    current_project_path: Option<String>,
) -> Result<Option<SavedFile>, String> {
    let path = if let Some(path) = path {
        let path = std::path::PathBuf::from(path);
        if !paths
            .0
            .lock()
            .map_err(|error| format!("Project paths unavailable: {error}"))?
            .contains(&path)
        {
            return Err("Project path was not selected in a file dialog".to_string());
        }
        path
    } else {
        let directory = start_directory(&app, None, current_project_path.clone())?;
        let suggested_name = current_project_path
            .as_deref()
            .and_then(|path| Path::new(path).file_name())
            .and_then(|name| name.to_str())
            .unwrap_or(&filename);
        let (sender, receiver) = std::sync::mpsc::channel();
        app.dialog()
            .file()
            .set_directory(directory)
            .set_file_name(suggested_name)
            .add_filter("JSON", &["json"])
            .save_file(move |path| {
                let _ = sender.send(path);
            });
        let selected = tauri::async_runtime::spawn_blocking(move || receiver.recv())
            .await
            .map_err(|error| format!("Dialog failed: {error}"))?
            .map_err(|error| format!("Dialog failed: {error}"))?;
        let Some(path) = selected else {
            return Ok(None);
        };
        path.into_path()
            .map_err(|error| format!("Invalid path: {error}"))?
    };
    std::fs::write(&path, content).map_err(|error| format!("Could not write file: {error}"))?;
    paths
        .0
        .lock()
        .map_err(|error| format!("Project paths unavailable: {error}"))?
        .insert(path.clone());
    Ok(Some(SavedFile {
        path: path.to_string_lossy().into_owned(),
        directory: file_directory(&path)?,
    }))
}

#[derive(serde::Deserialize)]
pub struct ImageExportFile {
    filename: String,
    data: String,
}

fn unique_image_path(
    folder: &std::path::Path,
    filename: &str,
) -> Result<std::path::PathBuf, String> {
    let file_name = std::path::Path::new(filename)
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "Invalid image filename".to_string())?;
    if file_name != filename {
        return Err("Image filename must not contain a path".to_string());
    }
    let path = std::path::Path::new(file_name);
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "Invalid image filename".to_string())?;
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("");
    for suffix in 1..=10_000 {
        let candidate = if suffix == 1 {
            file_name.to_string()
        } else if extension.is_empty() {
            format!("{stem}_{suffix}")
        } else {
            format!("{stem}_{suffix}.{extension}")
        };
        let target = folder.join(candidate);
        if !target.exists() {
            return Ok(target);
        }
    }
    Err(format!("Could not find an unused filename for {filename}"))
}

#[tauri::command]
pub async fn save_image_exports(
    app: tauri::AppHandle,
    files: Vec<ImageExportFile>,
    directory: Option<String>,
    project_path: Option<String>,
) -> Result<Option<String>, String> {
    if files.is_empty() {
        return Err("No images to export".to_string());
    }
    let directory = start_directory(&app, directory, project_path)?;
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_directory(directory)
        .pick_folder(move |path| {
            let _ = sender.send(path);
        });
    let folder = tauri::async_runtime::spawn_blocking(move || receiver.recv())
        .await
        .map_err(|error| format!("Dialog failed: {error}"))?
        .map_err(|error| format!("Dialog failed: {error}"))?;
    let Some(folder) = folder else {
        return Ok(None);
    };
    let folder = folder.into_path().map_err(|error| error.to_string())?;

    use base64::Engine;
    for file in files {
        let target = unique_image_path(&folder, &file.filename)?;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(file.data)
            .map_err(|error| format!("Invalid image data: {error}"))?;
        std::fs::write(target, bytes).map_err(|error| format!("Could not write image: {error}"))?;
    }
    Ok(Some(folder.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn save_text_file(
    app: tauri::AppHandle,
    filename: String,
    content: String,
    directory: Option<String>,
    project_path: Option<String>,
) -> Result<Option<SavedFile>, String> {
    let directory = start_directory(&app, directory, project_path)?;
    let extension = std::path::Path::new(&filename)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("txt")
        .to_string();
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_directory(directory)
        .set_file_name(&filename)
        .add_filter(extension.to_uppercase(), &[extension.as_str()])
        .save_file(move |path| {
            let _ = sender.send(path);
        });
    let selected = tauri::async_runtime::spawn_blocking(move || receiver.recv())
        .await
        .map_err(|error| format!("Dialog failed: {error}"))?
        .map_err(|error| format!("Dialog failed: {error}"))?;
    let Some(path) = selected else {
        return Ok(None);
    };
    let path = path
        .into_path()
        .map_err(|error| format!("Invalid path: {error}"))?;
    std::fs::write(&path, content).map_err(|error| format!("Could not write file: {error}"))?;
    Ok(Some(SavedFile {
        path: path.to_string_lossy().into_owned(),
        directory: file_directory(&path)?,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn selects_existing_export_directory_then_project_directory_then_home() {
        let project = std::env::current_dir().unwrap().join("project.json");
        let project_dir = project.parent().unwrap();
        let existing = std::env::temp_dir();
        let missing = existing.join("mapvento-missing-dialog-directory-test");
        assert!(!missing.exists());
        let project_path = project.to_str().unwrap();
        assert_eq!(
            choose_start_directory(
                existing.to_str(),
                Some(project_path),
                Path::new("/fallback")
            ),
            existing
        );
        assert_eq!(
            choose_start_directory(missing.to_str(), Some(project_path), Path::new("/fallback")),
            project_dir
        );
        assert_eq!(
            choose_start_directory(missing.to_str(), None, Path::new("/fallback")),
            Path::new("/fallback")
        );
    }
}
