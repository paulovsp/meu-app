// ─── Onde o arquivo do Cofre mora ───────────────────────────────────────
//
// No programa para Windows, quem lê e grava no disco é o próprio programa
// (a parte em Rust, cofre/src-tauri), chamado por `invoke`. O disco pode
// ser o do computador ou um HD externo/pen drive — é só um caminho.
//
// Fora do programa (no navegador, só para testes do desenvolvimento), os
// "arquivos" ficam no armazenamento do navegador. Isso nunca vai para a
// pessoa: o instalador sempre roda dentro do programa.

const PREFIXO = 'drsig-cofre-arquivo:';

function tauri() {
  return typeof window !== 'undefined' && window.__TAURI__ && window.__TAURI__.core
    ? window.__TAURI__.core
    : null;
}

export function dentroDoPrograma() {
  return !!tauri();
}

async function invoke(comando, args) {
  return tauri().invoke(comando, args);
}

export async function lerArquivo(caminho) {
  if (tauri()) return invoke('cofre_ler', { caminho });
  const v = window.localStorage.getItem(PREFIXO + caminho);
  if (v == null) throw new Error('Arquivo não encontrado.');
  return v;
}

/** Grava com segurança: escreve num temporário e só depois troca. */
export async function gravarArquivo(caminho, conteudo) {
  if (tauri()) return invoke('cofre_gravar', { caminho, conteudo });
  window.localStorage.setItem(PREFIXO + caminho, conteudo);
  return null;
}

export async function infoArquivo(caminho) {
  if (tauri()) return invoke('cofre_info', { caminho });
  const v = window.localStorage.getItem(PREFIXO + caminho);
  return { existe: v != null, tamanho: v ? v.length : 0, modificado: null };
}

/** Janela do Windows "Abrir arquivo". Devolve o caminho ou null. */
export async function escolherParaAbrir() {
  if (tauri()) return invoke('escolher_abrir');
  const nomes = Object.keys(window.localStorage).filter((k) => k.startsWith(PREFIXO)).map((k) => k.slice(PREFIXO.length));
  return nomes[0] || null;
}

/** Janela do Windows "Salvar como". Devolve o caminho ou null. */
export async function escolherParaSalvar(nomeSugerido) {
  if (tauri()) return invoke('escolher_salvar', { nomeSugerido });
  return `navegador:/Documentos/${nomeSugerido}`;
}

/** "Salvar como" para outros arquivos (PDF, planilha). */
export async function escolherParaSalvarArquivo(nomeSugerido, filtro, extensoes) {
  if (tauri()) return invoke('escolher_salvar_arquivo', { nomeSugerido, filtro, extensoes });
  return `navegador:/Downloads/${nomeSugerido}`;
}

/** Grava bytes (em base64) num arquivo. */
export async function gravarBase64(caminho, base64) {
  if (tauri()) return invoke('gravar_base64', { caminho, base64 });
  window.localStorage.setItem(PREFIXO + caminho, base64.slice(0, 100));
  return null;
}

export async function escolherArquivoJson() {
  if (tauri()) return invoke('escolher_json');
  return null;
}

/** Abre um endereço no navegador padrão (só depois de a pessoa autorizar). */
export async function abrirNoNavegador(url) {
  if (tauri()) return invoke('abrir_no_navegador', { url });
  window.open(url, '_blank', 'noopener');
  return null;
}

/** Avisa o programa que já pode fechar a janela (depois de gravar). */
export async function liberarFechamento() {
  if (tauri()) return invoke('liberar_fechamento');
  return null;
}

/** Escuta o pedido de fechar a janela, para gravar antes. */
export function aoPedirParaFechar(funcao) {
  const ev = typeof window !== 'undefined' && window.__TAURI__ && window.__TAURI__.event;
  if (ev) {
    ev.listen('cofre-fechar', () => funcao());
    return;
  }
  if (typeof window !== 'undefined') window.addEventListener('beforeunload', () => { funcao(); });
}

/** Cofre aberto com duplo clique no Windows (caminho), ou null. */
export async function arquivoInicial() {
  if (tauri()) {
    try { return await invoke('arquivo_inicial'); } catch (_) { return null; }
  }
  return null;
}

export async function versaoDoPrograma() {
  if (tauri()) {
    try { return await invoke('versao_programa'); } catch (_) { return null; }
  }
  return 'navegador';
}
