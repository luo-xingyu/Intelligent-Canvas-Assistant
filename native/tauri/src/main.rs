use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

fn main() {
    let smoke = std::env::args().any(|arg| arg == "--smoke");
    let port = if smoke { 5181 } else { 5178 };
    let url = format!("http://127.0.0.1:{port}/").parse().unwrap();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .setup(move |app| {
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("知课")
                .inner_size(1280., 820.)
                .min_inner_size(880., 620.)
                .on_navigation(move |target| {
                    target.scheme() == "http" && target.host_str() == Some("127.0.0.1")
                        && target.port() == Some(port)
                });
            if smoke {
                builder = builder.initialization_script(r#"
                    const poll = setInterval(() => {
                      if (document.querySelector('#nav7:not([disabled])')) {
                        clearInterval(poll);
                        document.querySelector('#nav7').click();
                        const ready = setInterval(() => {
                          if (document.querySelector('[data-testid="course-0"]')) {
                            clearInterval(ready);
                            fetch('/__e2e__/rendered');
                          }
                        }, 50);
                      }
                    }, 50);
                "#);
            }
            builder.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("无法启动知课验证窗口");
}
