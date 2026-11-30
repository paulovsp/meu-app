// ─── O "voltar" de cada tela, na versão de computador ───────────────────
//
// No computador o botão de voltar fica sempre no mesmo lugar: na barra de
// cima da casca (CascaComputador.web.js), ao lado da trilha "Início ›
// Clientes › Anna O.". Algumas telas fazem algo antes de voltar (perguntar
// se quer descartar o que foi escrito, por exemplo) e entregam isso ao
// cabeçalho como `onVoltar`. O cabeçalho registra aqui essa função, pela
// chave da tela, e a barra usa a da tela que está à mostra. Sem registro,
// a barra simplesmente volta uma tela.
const registro = new Map();
const ouvintes = new Set();

function avisar() {
  ouvintes.forEach((fn) => { try { fn(); } catch (_) { /* nada */ } });
}

export function registrarVoltar(chave, fn) {
  if (!chave) return () => {};
  registro.set(chave, fn);
  avisar();
  return () => {
    if (registro.get(chave) === fn) registro.delete(chave);
    avisar();
  };
}

export function voltarRegistrado(chave) {
  return chave ? registro.get(chave) || null : null;
}

export function aoMudarRegistro(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

// O título que cada tela mostra vira o último pedaço da trilha.
const titulos = new Map();

export function registrarTitulo(chave, titulo) {
  if (!chave) return () => {};
  titulos.set(chave, titulo);
  avisar();
  return () => {
    if (titulos.get(chave) === titulo) titulos.delete(chave);
    avisar();
  };
}

export function tituloRegistrado(chave) {
  return chave ? titulos.get(chave) || null : null;
}
