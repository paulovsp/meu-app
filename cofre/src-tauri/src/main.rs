// Dr.Sig Cofre — a parte "programa" (Rust).
//
// As telas são as do Dr.Sig (pasta ../dist, montada por cofre/montar.sh) e
// rodam dentro desta janela, sem servidor. Aqui ficam só as coisas que uma
// página não pode fazer sozinha:
//
// - ler e gravar o arquivo do cofre no disco (gravação segura: escreve num
//   temporário e só troca no fim, guardando a versão anterior ao lado);
// - as janelas "Abrir" e "Salvar como" do Windows;
// - abrir um link no navegador padrão (só quando a tela pede, depois de a
//   pessoa confirmar);
// - segurar o fechamento da janela até a tela gravar o que falta.
//
// Nenhum comando daqui acessa a internet.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};
use tauri_plugin_dialog::DialogExt;

static PODE_FECHAR: AtomicBool = AtomicBool::new(false);
const EXTENSAO: &str = "drsig-cofre";

fn traduzir(e: std::io::Error) -> String {
    use std::io::ErrorKind::*;
    match e.kind() {
        NotFound => "Arquivo não encontrado".into(),
        PermissionDenied => "Sem permissão para usar essa pasta".into(),
        AlreadyExists => "Já existe um arquivo com esse nome".into(),
        _ => {
            let t = e.to_string();
            if t.contains("os error 21") || t.contains("os error 3") {
                "A pasta não existe (o HD ou pen drive pode estar desconectado)".into()
            } else {
                format!("Erro no disco: {}", t)
            }
        }
    }
}

fn com_sufixo(caminho: &Path, sufixo: &str) -> PathBuf {
    let mut s = caminho.as_os_str().to_owned();
    s.push(sufixo);
    PathBuf::from(s)
}

/// Grava de forma segura: arquivo.gravando → (arquivo → arquivo.anterior) → arquivo.
fn gravar_seguro(caminho: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(pasta) = caminho.parent() {
        if !pasta.as_os_str().is_empty() && !pasta.exists() {
            return Err("A pasta não existe (o HD ou pen drive pode estar desconectado)".into());
        }
    }
    let tmp = com_sufixo(caminho, ".gravando");
    {
        let mut f = fs::File::create(&tmp).map_err(traduzir)?;
        f.write_all(bytes).map_err(traduzir)?;
        f.sync_all().map_err(traduzir)?;
    }
    if caminho.exists() {
        let anterior = com_sufixo(caminho, ".anterior");
        fs::rename(caminho, &anterior).map_err(traduzir)?;
    }
    fs::rename(&tmp, caminho).map_err(traduzir)?;
    Ok(())
}

#[tauri::command]
fn cofre_ler(caminho: String) -> Result<String, String> {
    fs::read_to_string(&caminho).map_err(traduzir)
}

#[tauri::command]
fn cofre_gravar(caminho: String, conteudo: String) -> Result<(), String> {
    gravar_seguro(Path::new(&caminho), conteudo.as_bytes())
}

#[tauri::command]
fn gravar_base64(caminho: String, base64: String) -> Result<(), String> {
    let bytes = STANDARD
        .decode(base64.as_bytes())
        .map_err(|_| "Conteúdo inválido".to_string())?;
    gravar_seguro(Path::new(&caminho), &bytes)?;
    // Para PDFs e planilhas não faz sentido guardar a versão anterior.
    let _ = fs::remove_file(com_sufixo(Path::new(&caminho), ".anterior"));
    Ok(())
}

#[derive(Serialize)]
struct Info {
    existe: bool,
    tamanho: u64,
    modificado: Option<u64>,
}

#[tauri::command]
fn cofre_info(caminho: String) -> Info {
    match fs::metadata(&caminho) {
        Ok(m) => Info {
            existe: m.is_file(),
            tamanho: m.len(),
            modificado: m
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64),
        },
        Err(_) => Info { existe: false, tamanho: 0, modificado: None },
    }
}

fn pasta_documentos(app: &AppHandle) -> Option<PathBuf> {
    app.path().document_dir().ok()
}

#[tauri::command]
async fn escolher_abrir(app: AppHandle) -> Option<String> {
    let mut d = app
        .dialog()
        .file()
        .set_title("Abrir cofre do Dr.Sig")
        .add_filter("Cofre do Dr.Sig", &[EXTENSAO]);
    if let Some(p) = pasta_documentos(&app) {
        d = d.set_directory(p);
    }
    d.blocking_pick_file()
        .and_then(|f| f.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
async fn escolher_salvar(app: AppHandle, nome_sugerido: String) -> Option<String> {
    let mut d = app
        .dialog()
        .file()
        .set_title("Onde guardar o cofre")
        .set_file_name(&nome_sugerido)
        .add_filter("Cofre do Dr.Sig", &[EXTENSAO]);
    if let Some(p) = pasta_documentos(&app) {
        d = d.set_directory(p);
    }
    d.blocking_save_file()
        .and_then(|f| f.into_path().ok())
        .map(|p| {
            let s = p.to_string_lossy().to_string();
            if s.to_lowercase().ends_with(&format!(".{}", EXTENSAO)) {
                s
            } else {
                format!("{}.{}", s, EXTENSAO)
            }
        })
}

#[tauri::command]
async fn escolher_salvar_arquivo(
    app: AppHandle,
    nome_sugerido: String,
    filtro: String,
    extensoes: Vec<String>,
) -> Option<String> {
    let ext: Vec<&str> = extensoes.iter().map(|s| s.as_str()).collect();
    let mut d = app
        .dialog()
        .file()
        .set_title("Salvar arquivo")
        .set_file_name(&nome_sugerido)
        .add_filter(&filtro, &ext);
    if let Ok(p) = app.path().download_dir() {
        d = d.set_directory(p);
    }
    d.blocking_save_file()
        .and_then(|f| f.into_path().ok())
        .map(|p| {
            let s = p.to_string_lossy().to_string();
            match ext.first() {
                Some(e) if !s.to_lowercase().ends_with(&format!(".{}", e)) => format!("{}.{}", s, e),
                _ => s,
            }
        })
}

#[tauri::command]
fn abrir_no_navegador(url: String) -> Result<(), String> {
    let permitido = url.starts_with("https://")
        || url.starts_with("http://")
        || url.starts_with("mailto:")
        || url.starts_with("tel:")
        || url.starts_with("whatsapp:");
    if !permitido {
        return Err("Endereço não permitido".into());
    }
    tauri_plugin_opener::open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Caminho de um cofre aberto com duplo clique (passado pelo Windows).
#[tauri::command]
fn arquivo_inicial() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|a| a.to_lowercase().ends_with(&format!(".{}", EXTENSAO)))
}

#[tauri::command]
fn versao_programa(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn liberar_fechamento(app: AppHandle) {
    PODE_FECHAR.store(true, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.destroy();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            cofre_ler,
            cofre_gravar,
            gravar_base64,
            cofre_info,
            escolher_abrir,
            escolher_salvar,
            escolher_salvar_arquivo,
            abrir_no_navegador,
            arquivo_inicial,
            versao_programa,
            liberar_fechamento
        ])
        .on_window_event(|janela, evento| {
            if let WindowEvent::CloseRequested { api, .. } = evento {
                if PODE_FECHAR.load(Ordering::SeqCst) {
                    return;
                }
                // Pede à tela que grave o que falta; ela chama
                // liberar_fechamento quando terminar. Se a tela não
                // responder em 10 segundos, fecha assim mesmo.
                api.prevent_close();
                let _ = janela.emit("cofre-fechar", ());
                let app = janela.app_handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(10));
                    if !PODE_FECHAR.load(Ordering::SeqCst) {
                        PODE_FECHAR.store(true, Ordering::SeqCst);
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.destroy();
                        }
                    }
                });
            }
        })
        .run(tauri::generate_context!())
        .expect("não foi possível abrir o Dr.Sig Cofre");
}
