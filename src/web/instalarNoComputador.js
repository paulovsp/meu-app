// ─── "Instalar no computador" ───────────────────────────────────────────
//
// Chrome e Edge oferecem instalar um site como programa (ícone na área de
// trabalho, janela própria). O convite chega uma vez, logo que a página
// abre (evento `beforeinstallprompt`); aqui ele é guardado para o botão do
// menu usar quando a pessoa quiser. Quem já abriu pelo programa instalado
// (modo "standalone") não vê o botão.
//
// Firefox e Safari não têm esse convite: o botão não aparece, e a página de
// instruções explica o caminho.
//
// No Windows o Dr.Sig está na Microsoft Store (ID 9NH884TFGRW6): ali o botão
// leva à página da loja em vez de instalar o site. O programa da loja abre
// esta mesma página numa janela WebView2, que não recebe o convite, então
// o botão não aparece dentro dele.
export const LINK_MICROSOFT_STORE = 'https://apps.microsoft.com/detail/9NH884TFGRW6?hl=pt-BR&gl=BR';

export function ehWindows() {
  if (typeof navigator === 'undefined') return false;
  const plataforma = navigator.userAgentData?.platform || navigator.platform || '';
  return /win/i.test(plataforma) || /Windows/.test(navigator.userAgent || '');
}

export function rotuloInstalar() {
  return ehWindows() ? 'Baixar na Microsoft Store' : 'Instalar no computador';
}
let convite = null;
const ouvintes = new Set();

function avisar() {
  ouvintes.forEach((f) => f());
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    convite = e;
    avisar();
  });
  window.addEventListener('appinstalled', () => {
    convite = null;
    avisar();
  });
}

export function jaEstaInstalado() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: window-controls-overlay)').matches;
}

export function podeInstalar() {
  return !!convite && !jaEstaInstalado();
}

export function aoMudarConvite(funcao) {
  ouvintes.add(funcao);
  return () => ouvintes.delete(funcao);
}

/** No Windows abre a Microsoft Store; nos outros, a janela "Instalar Dr.Sig?". */
export async function instalar() {
  if (ehWindows()) {
    window.open(LINK_MICROSOFT_STORE, '_blank', 'noopener');
    return true;
  }
  if (!convite) return false;
  const atual = convite;
  convite = null;
  atual.prompt();
  const { outcome } = await atual.userChoice.catch(() => ({ outcome: 'dismissed' }));
  if (outcome !== 'accepted') convite = atual;
  avisar();
  return outcome === 'accepted';
}
