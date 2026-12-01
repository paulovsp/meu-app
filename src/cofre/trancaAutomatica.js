// Tranca o cofre sozinho depois de um tempo sem uso (mouse/teclado).
// O tempo escolhido fica no próprio computador (não é dado clínico).
const CHAVE = 'drsig-cofre-minutos-para-trancar';
const PADRAO = 15;

let ultimaAtividade = Date.now();
let instalado = false;

export function minutosParaTrancar() {
  try {
    const v = window.localStorage.getItem(CHAVE);
    return v == null ? PADRAO : Number(v);
  } catch (_) {
    return PADRAO;
  }
}

export function definirMinutosParaTrancar(m) {
  try { window.localStorage.setItem(CHAVE, String(m)); } catch (_) {}
  ultimaAtividade = Date.now();
}

/** Liga a vigilância; `trancar` é chamado quando o tempo passa. */
export function vigiarInatividade(trancar) {
  if (!instalado && typeof window !== 'undefined') {
    instalado = true;
    const marcar = () => { ultimaAtividade = Date.now(); };
    ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'].forEach((ev) => window.addEventListener(ev, marcar, { passive: true }));
  }
  ultimaAtividade = Date.now();
  const t = setInterval(() => {
    const m = minutosParaTrancar();
    if (m > 0 && Date.now() - ultimaAtividade > m * 60 * 1000) trancar();
  }, 20 * 1000);
  return () => clearInterval(t);
}
