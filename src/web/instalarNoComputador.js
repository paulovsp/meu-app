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

/** Abre a janela do navegador "Instalar Dr.Sig?". */
export async function instalar() {
  if (!convite) return false;
  const atual = convite;
  convite = null;
  atual.prompt();
  const { outcome } = await atual.userChoice.catch(() => ({ outcome: 'dismissed' }));
  if (outcome !== 'accepted') convite = atual;
  avisar();
  return outcome === 'accepted';
}
