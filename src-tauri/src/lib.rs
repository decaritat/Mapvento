mod application_logging;
mod file_operations;
mod geocoding;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let mut context = tauri::generate_context!();
  for window in &mut context.config_mut().app.windows {
    window.user_agent = Some(format!(
      "Mapvento/{} (+https://github.com/decaritat/Mapvento)",
      env!("CARGO_PKG_VERSION")
    ));
  }
  tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_dialog::init())
    .manage(file_operations::ProjectPaths::default())
    .invoke_handler(tauri::generate_handler![
      geocoding::search_places,
      file_operations::save_image_exports,
      file_operations::save_text_file,
      file_operations::open_project_file,
      file_operations::open_gpx_file,
      file_operations::save_project_file,
      application_logging::configure_application_logging,
      application_logging::write_application_log,
      application_logging::get_application_log_info,
      application_logging::export_application_logs,
      application_logging::delete_application_logs,
      application_logging::take_application_log_error,
      exit_app
    ])
    .run(context)
    .expect("error while building tauri application");
}

#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
  app.exit(0);
}
