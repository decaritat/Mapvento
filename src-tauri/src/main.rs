// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
  #[cfg(windows)]
  attach_parent_console();
  mapvento_lib::run();
}

#[cfg(windows)]
fn attach_parent_console() {
  use windows_sys::Win32::System::Console::{ATTACH_PARENT_PROCESS, AttachConsole};
  unsafe {
    AttachConsole(ATTACH_PARENT_PROCESS);
  }
}
