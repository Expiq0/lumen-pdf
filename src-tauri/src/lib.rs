mod error;
mod pdf;
mod translation;

#[tauri::command]
fn initial_file() -> Option<String> {
    std::env::args().skip(1).find(|arg| {
        arg.to_ascii_lowercase().ends_with(".pdf") && std::path::Path::new(arg).is_file()
    })
}

#[tauri::command]
async fn open_pdf(path: String) -> Result<pdf::OpenedPdf, String> {
    tauri::async_runtime::spawn_blocking(move || pdf::open(&path))
        .await
        .map_err(error::message)?
        .map_err(error::message)
}

#[tauri::command]
async fn save_pdf(request: pdf::SaveRequest) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || pdf::save(request))
        .await
        .map_err(error::message)?
        .map_err(error::message)
}

#[tauri::command]
async fn translate_text(
    request: translation::TranslateRequest,
) -> Result<translation::Translation, String> {
    translation::translate(request)
        .await
        .map_err(error::message)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let config = &app.config().app.windows[0];
            let mut window = tauri::WebviewWindowBuilder::from_config(app.handle(), config)?;
            if let Some(directory) = std::env::var_os("LUMEN_WEBVIEW_DATA_DIR") {
                window = window.data_directory(directory.into());
            }
            window.build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            initial_file,
            open_pdf,
            save_pdf,
            translate_text
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lumen PDF");
}
