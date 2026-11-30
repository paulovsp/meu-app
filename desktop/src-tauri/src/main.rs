// Dr.Sig para computador: uma janela que abre app.drsig.com.br/computador.
// Sem console preto atrás da janela no Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("não foi possível abrir o Dr.Sig");
}
