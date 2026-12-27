//! System-level integration: global shortcut, tray, cursor-aware window
//! positioning, clipboard watcher, file search, and multi-window management.
//!
//! Stage B — wires the launcher-style behavior:
//!   • `Alt+Space` (Win/Linux) / `Super+Space` (macOS) toggles the main
//!     window near the cursor (uTools/Raycast-style global summon).
//!   • A tray icon lets the user show/hide/quit; closing the main window
//!     hides it to tray instead of exiting the process.
//!   • `clipboard_watcher_start` polls the system clipboard every 500ms and
//!     emits `clipboard://changed` events (text only for now; images are
//!     expensive to poll).
//!   • `search_files` uses the `ignore` crate (ripgrep/fd kernel) for a
//!     fast, .gitignore-respecting directory walk.
//!   • `open_quick_search` / `hide_quick_search` manage a borderless
//!     always-on-top mini window for the future floating launcher.

use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{
    image::Image,
    include_image,
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, Runtime, State, WebviewUrl,
    WebviewWindow, WebviewWindowBuilder,
};

use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{Builder as ShortcutBuilder, ShortcutState};

// ---------------------------------------------------------------------------
// Global shortcut: Alt+Space (Win/Linux) / Super+Space (macOS)
// ---------------------------------------------------------------------------

/// Register the global summon shortcut. The shortcut toggles the main window
/// near the cursor — if visible, hide; if hidden, show + focus + reposition.
///
/// `Alt+Space` is the uTools/Flow Launcher default on Win/Linux. macOS uses
/// `Super+Space` (= Cmd+Space); note this conflicts with Spotlight, so users
/// must disable Spotlight's shortcut in System Settings first. We document
/// this in the settings panel rather than silently failing.
#[cfg(desktop)]
pub fn setup_global_shortcut<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    // Pick the platform-appropriate summon shortcut. We register both the
    // primary and a fallback so the user can choose in settings later.
    #[cfg(target_os = "macos")]
    let shortcuts = ["super+space"];
    #[cfg(not(target_os = "macos"))]
    let shortcuts = ["alt+space"];

    app.plugin(
        ShortcutBuilder::new()
            .with_shortcuts(shortcuts)
            .map_err(|e| {
                tauri::Error::Anyhow(anyhow::anyhow!(
                    "global shortcut registration failed: {e}"
                ))
            })?
            .with_handler(|app, shortcut, event| {
                if event.state != ShortcutState::Pressed {
                    return;
                }
                // Match any of the registered summon shortcuts.
                let is_summon = shortcut.mods.bits()
                    & (tauri_plugin_global_shortcut::Modifiers::ALT
                        | tauri_plugin_global_shortcut::Modifiers::SUPER)
                        .bits()
                    != 0
                    && shortcut.key == tauri_plugin_global_shortcut::Code::Space;
                if !is_summon {
                    return;
                }
                let _ = toggle_main_window_near_cursor(app);
            })
            .build(),
    )?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Cursor-aware window positioning
// ---------------------------------------------------------------------------

/// Show/hide the main window near the cursor with screen-edge clamping.
///
/// Logic:
///   1. Read `cursor_position()` (Tauri 2 core).
///   2. Find the monitor containing the cursor (fallback: primary monitor).
///   3. Offset the window 12px right/down from the cursor.
///   4. If the offset would push the window off the work area, flip it to
///      the opposite side of the cursor.
///   5. Clamp to the work area (excludes taskbar/dock).
///   6. `set_position` + `show` + `set_focus`.
fn toggle_main_window_near_cursor<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };

    // If visible, just hide — toggle behavior.
    if window.is_visible().unwrap_or(false) && window.is_focused().unwrap_or(false) {
        let _ = window.hide();
        return Ok(());
    }

    position_window_near_cursor(app, &window)?;
    window.show()?;
    window.set_focus()?;

    // Tell the frontend this was a global summon (Alt+Space / Super+Space)
    // so it can auto-open the command palette — matches the uTools/Raycast
    // "appear + cursor already in search box" UX.
    let _ = app.emit("paperkit://summon", ());
    Ok(())
}

/// Move a window to the cursor's vicinity, clamped to the active monitor's
/// work area. Exposed as a Tauri command so the frontend can request it
/// (e.g. when opening the quick-search window).
pub fn position_window_near_cursor<R: Runtime>(
    app: &AppHandle<R>,
    window: &WebviewWindow<R>,
) -> tauri::Result<()> {
    let cursor: PhysicalPosition<f64> = app.cursor_position()?;
    let (mut x, mut y) = (cursor.x as i32, cursor.y as i32);

    let win_size = window.inner_size()?;
    let w = win_size.width as i32;
    let h = win_size.height as i32;

    // Offset 12px right/down so the cursor isn't covered.
    x += 12;
    y += 12;

    // Find the monitor containing the cursor.
    let monitor = app
        .available_monitors()?
        .into_iter()
        .find(|m| {
            let p = m.position();
            let s = m.size();
            cursor.x >= p.x as f64
                && cursor.x < (p.x + s.width as i32) as f64
                && cursor.y >= p.y as f64
                && cursor.y < (p.y + s.height as i32) as f64
        })
        .or_else(|| app.primary_monitor().ok().flatten());

    let Some(monitor) = monitor else {
        // No monitor info — just set the raw position.
        return window.set_position(PhysicalPosition::new(x, y));
    };

    let wa = monitor.work_area();
    let wa_x = wa.position.x;
    let wa_y = wa.position.y;
    let wa_w = wa.size.width as i32;
    let wa_h = wa.size.height as i32;

    // Right edge overflow → flip to the left of the cursor.
    if x + w > wa_x + wa_w {
        x = (cursor.x as i32) - 12 - w;
    }
    // Bottom edge overflow → flip above the cursor.
    if y + h > wa_y + wa_h {
        y = (cursor.y as i32) - 12 - h;
    }
    // Final clamp into the work area.
    x = x.clamp(wa_x, wa_x + wa_w - w);
    y = y.clamp(wa_y, wa_y + wa_h - h);

    window.set_position(PhysicalPosition::new(x, y))
}

/// Tauri command wrapper — toggles the main window near the cursor.
/// Called from the frontend when a custom in-app hotkey fires.
#[tauri::command]
pub async fn toggle_main_window(app: AppHandle) -> Result<(), String> {
    toggle_main_window_near_cursor(&app).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------------------
// System tray
// ---------------------------------------------------------------------------

/// Build the system tray icon with a context menu (Toggle / Quit) and
/// double-click-to-show behavior.
///
/// The tray is what keeps the app alive after the main window is hidden
/// (see `run_event_handler` in lib.rs which prevents close/exit).
#[cfg(desktop)]
pub fn create_tray<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let toggle_i = MenuItem::with_id(app, "toggle", "Toggle Window", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "Quit Paperkit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle_i, &quit_i])?;

    // Use the bundled icon. `include_image!` embeds it at compile time.
    let icon: Image<'_> = include_image!("icons/32x32.png");

    TrayIconBuilder::with_id("main-tray")
        .tooltip("Paperkit")
        .icon(icon)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "quit" => app.exit(0),
            "toggle" => {
                if let Some(w) = app.get_webview_window("main") {
                    if w.is_visible().unwrap_or(false) {
                        let _ = w.hide();
                    } else {
                        let _ = w.show();
                        let _ = w.set_focus();
                    }
                }
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            // Double-click → show + focus the main window.
            if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.unminimize();
                    let _ = w.show();
                    let _ = w.set_focus();
                }
            }
            // Single left-click → toggle visibility.
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(w) = app.get_webview_window("main") {
                    if w.is_visible().unwrap_or(false) {
                        let _ = w.hide();
                    } else {
                        let _ = w.show();
                        let _ = w.set_focus();
                    }
                }
            }
        })
        .build(app)?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Clipboard watcher (polling-based, 500ms)
// ---------------------------------------------------------------------------

/// In-memory clipboard history. Capped at 100 entries; oldest dropped first.
/// Frontend reads via `clipboard_history_list`; new entries arrive via the
/// `clipboard://changed` event.
#[derive(Debug, Default, Serialize, Clone)]
pub struct ClipboardEntry {
    pub id: u64,
    pub text: String,
    pub timestamp_ms: u64,
    pub kind: &'static str, // "text" (images TBD)
}

#[derive(Default)]
pub struct ClipboardHistory {
    pub entries: Mutex<Vec<ClipboardEntry>>,
}

impl ClipboardHistory {
    fn push(&self, text: String) {
        let mut guard = self.entries.lock().expect("clipboard history mutex poisoned");
        let ts = chrono::Utc::now().timestamp_millis() as u64;
        let mut hasher = DefaultHasher::new();
        text.hash(&mut hasher);
        let id = hasher.finish();
        // Dedup: if the same id is already the most recent entry, skip.
        if guard.last().map(|e| e.id == id).unwrap_or(false) {
            return;
        }
        guard.push(ClipboardEntry {
            id,
            text,
            timestamp_ms: ts,
            kind: "text",
        });
        if guard.len() > 100 {
            guard.remove(0);
        }
    }
}

/// Start a background thread that polls the clipboard every 500ms. When the
/// text content changes, pushes to `ClipboardHistory` and emits
/// `clipboard://changed` with the new entry.
///
/// Runs on a dedicated OS thread (not tokio) because `read_text` on Linux
/// must not be on the main thread.
pub fn start_clipboard_watcher<R: Runtime>(app: AppHandle<R>) {
    std::thread::spawn(move || {
        let mut last_hash: u64 = 0;
        loop {
            std::thread::sleep(Duration::from_millis(500));
            let Ok(text) = app.clipboard().read_text() else {
                continue;
            };
            if text.is_empty() {
                continue;
            }
            let mut hasher = DefaultHasher::new();
            text.hash(&mut hasher);
            let h = hasher.finish();
            if h == last_hash {
                continue;
            }
            last_hash = h;

            // Push to history state.
            if let Some(state) = app.try_state::<ClipboardHistory>() {
                state.push(text.clone());
            }
            // Emit to frontend.
            let mut hasher2 = DefaultHasher::new();
            text.hash(&mut hasher2);
            let _ = app.emit(
                "clipboard://changed",
                serde_json::json!({
                    "id": hasher2.finish(),
                    "text": text,
                    "timestamp_ms": chrono::Utc::now().timestamp_millis(),
                    "kind": "text",
                }),
            );
        }
    });
}

// ---------------------------------------------------------------------------
// Tauri commands: clipboard history + file search + quick search window
// ---------------------------------------------------------------------------

/// Return the current clipboard history (newest last).
#[tauri::command]
pub fn clipboard_history_list(state: State<'_, ClipboardHistory>) -> Vec<ClipboardEntry> {
    let guard = state.entries.lock().expect("clipboard history mutex poisoned");
    guard.clone()
}

/// Clear the clipboard history.
#[tauri::command]
pub fn clipboard_history_clear(state: State<'_, ClipboardHistory>) {
    let mut guard = state.entries.lock().expect("clipboard history mutex poisoned");
    guard.clear();
}

#[derive(Debug, Serialize)]
pub struct FileHit {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
}

/// Fast file search using the `ignore` crate (ripgrep/fd kernel).
///
/// Walks `root` multithreaded, respecting `.gitignore` / `.ignore`. Returns
/// up to `limit` (default 200) hits whose filename contains `query`
/// (case-insensitive).
#[tauri::command]
pub fn search_files(query: String, root: String, limit: Option<usize>) -> Vec<FileHit> {
    let q = query.to_lowercase();
    let max = limit.unwrap_or(200);
    let mut hits = Vec::new();

    // Walk::new respects .gitignore by default and uses multiple threads.
    for entry in ignore::Walk::new(&root).filter_map(|e| e.ok()) {
        if hits.len() >= max {
            break;
        }
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !name.to_lowercase().contains(&q) {
            continue;
        }
        hits.push(FileHit {
            path: path.display().to_string(),
            name: name.to_string(),
            is_dir: entry
                .file_type()
                .map(|t| t.is_dir())
                .unwrap_or(false),
        });
    }
    hits
}

/// Open (or show) the floating quick-search window. Creates it on first call;
/// subsequent calls just show + reposition near the cursor.
#[tauri::command]
pub async fn open_quick_search(app: AppHandle) -> Result<(), String> {
    // Already exists → show + reposition.
    if let Some(w) = app.get_webview_window("quick-search") {
        position_window_near_cursor(&app, &w).map_err(|e| e.to_string())?;
        w.show().map_err(|e| e.to_string())?;
        w.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }

    // Create the floating window. `transparent` needs the
    // `macos-private-api` feature on macOS, so keep the panel opaque there —
    // the default build stays App Store friendly on every platform.
    #[allow(unused_mut)]
    let mut builder = WebviewWindowBuilder::new(
        &app,
        "quick-search",
        WebviewUrl::App("index.html".into()),
    )
    .title("Paperkit Quick Search")
    .inner_size(640.0, 72.0)
    .resizable(false)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .visible(false);

    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.transparent(true);
    }

    let win = builder.build().map_err(|e| e.to_string())?;

    position_window_near_cursor(&app, &win).map_err(|e| e.to_string())?;
    win.show().map_err(|e| e.to_string())?;
    win.set_focus().map_err(|e| e.to_string())?;
    Ok(())
}

/// Hide the floating quick-search window (does not destroy it — cheap to
/// re-show).
#[tauri::command]
pub fn hide_quick_search(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("quick-search") {
        w.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Resolve a path to a Tauri-compatible URL for the frontend.
/// Kept here as a convenience for the file-search results consumer.
#[tauri::command]
pub fn path_to_url(path: String) -> String {
    // convertFileSrc on the frontend handles this; this is a fallback.
    PathBuf::from(path).display().to_string()
}

// ---------------------------------------------------------------------------
// Autostart (launch-at-login)
// ---------------------------------------------------------------------------

use tauri_plugin_autostart::ManagerExt;

/// Enable or disable launch-at-login. `enabled=true` registers the app,
/// `enabled=false` unregisters it. Returns the resulting enabled state.
///
/// On macOS this uses LaunchAgent; on Windows the Run registry key; on Linux
/// XDG autostart. The plugin is initialized in `lib.rs::run()` with
/// `MacosLauncher::LaunchAgent` and no extra args.
#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable().map_err(|e| e.to_string())?;
    } else {
        manager.disable().map_err(|e| e.to_string())?;
    }
    manager.is_enabled().map_err(|e| e.to_string())
}

/// Query whether launch-at-login is currently active. Used by Settings to
/// display the toggle state without flipping it.
#[tauri::command]
pub fn is_autostart_enabled(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}
