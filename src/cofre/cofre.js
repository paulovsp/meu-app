// ─── O cofre aberto ─────────────────────────────────────────────────────
//
// Guarda o estado do cofre enquanto o programa está aberto: o banco na
// memória, a chave (derivada da senha; a senha em si não fica guardada) e
// o caminho do arquivo. Toda alteração feita pelas telas agenda uma
// gravação no disco logo em seguida — quem fecha o programa no meio do
// trabalho não perde o que acabou de escrever.

import { criarBancoVazio, exportarLinhas, importarLinhas, criarDona, ajustarPerfilParaCofre, lerMeta, gravarMeta } from './banco';
import { novaChave, trancar as cifrar, destrancar, derivarChave, deBase64, lerCabecalho } from './cripto';
import { lerArquivo, gravarArquivo, infoArquivo } from './armazenamento';

let atual = null;
let temporizador = null;
let gravando = Promise.resolve();
let sujo = false;
const ouvintes = new Set();

const ESPERA_GRAVACAO_MS = 700;
const CHAVE_RECENTES = 'drsig-cofre-recentes';

export const DIAS_PARA_LEMBRAR_COPIA = 7;

function avisar() {
  ouvintes.forEach((f) => { try { f(situacao()); } catch (_) {} });
}

export function aoMudar(funcao) {
  ouvintes.add(funcao);
  return () => ouvintes.delete(funcao);
}

/** O que o "servidor" precisa: o banco e quem é a dona do cofre. */
export function estado() {
  return atual ? { db: atual.db, usuario: atual.usuario } : null;
}

export function situacao() {
  if (!atual) return { aberto: false };
  return {
    aberto: true,
    caminho: atual.caminho,
    ultimaGravacao: atual.ultimaGravacao,
    ultimaCopia: atual.ultimaCopia,
    erroGravacao: atual.erroGravacao,
    pendente: sujo,
  };
}

// ─── Lista de cofres usados (só o caminho, nunca a senha) ───────────────

export function cofresRecentes() {
  try {
    const v = JSON.parse(window.localStorage.getItem(CHAVE_RECENTES) || '[]');
    return Array.isArray(v) ? v : [];
  } catch (_) {
    return [];
  }
}

function lembrarCaminho(caminho) {
  try {
    const lista = [caminho, ...cofresRecentes().filter((c) => c !== caminho)].slice(0, 5);
    window.localStorage.setItem(CHAVE_RECENTES, JSON.stringify(lista));
  } catch (_) {}
}

export function esquecerCaminho(caminho) {
  try {
    window.localStorage.setItem(CHAVE_RECENTES, JSON.stringify(cofresRecentes().filter((c) => c !== caminho)));
  } catch (_) {}
}

// ─── Gravação ───────────────────────────────────────────────────────────

async function conteudoTrancado() {
  const dados = await exportarLinhas(atual.db);
  return cifrar(dados, atual.chave);
}

async function gravar() {
  if (!atual) return;
  const alvo = atual;
  sujo = false;
  try {
    const texto = await conteudoTrancado();
    await gravarArquivo(alvo.caminho, texto);
    alvo.ultimaGravacao = new Date().toISOString();
    alvo.erroGravacao = null;
  } catch (e) {
    sujo = true;
    alvo.erroGravacao = e?.message || String(e);
  }
  avisar();
}

/** Chamado depois de toda escrita das telas. */
export function marcarAlterado() {
  if (!atual) return;
  sujo = true;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => {
    gravando = gravando.then(gravar);
  }, ESPERA_GRAVACAO_MS);
}

/** Grava agora (antes de trancar, fechar o programa ou fazer cópia). */
export async function gravarAgora() {
  clearTimeout(temporizador);
  gravando = gravando.then(gravar);
  await gravando;
  if (atual?.erroGravacao) throw new Error(atual.erroGravacao);
}

// ─── Abrir, criar, trancar ──────────────────────────────────────────────

async function prepararAberto({ db, chave, caminho }) {
  const usuarioId = await lerMeta(db, 'usuario_id');
  const r = await db.query(`select p.nome, p.email, u.created_at from public.profiles p
    left join auth.users u on u.id = p.id where p.id = $1`, [usuarioId]);
  const perfil = r.rows[0] || {};
  atual = {
    db,
    chave,
    caminho,
    usuario: {
      id: usuarioId,
      email: perfil.email || 'cofre@drsig.local',
      nome: perfil.nome || '',
      criado_em: (perfil.created_at ? new Date(perfil.created_at) : new Date()).toISOString(),
    },
    ultimaGravacao: null,
    ultimaCopia: await lerMeta(db, 'ultima_copia'),
    erroGravacao: null,
  };
  sujo = false;
  lembrarCaminho(caminho);
  avisar();
}

/** Abre um cofre existente. Senha errada: erro com codigo 'SENHA'. */
export async function abrirCofre(caminho, senha) {
  if (atual) await trancarCofre();
  const texto = await lerArquivo(caminho);
  const { dados, chave } = await destrancar(texto, senha);
  const db = await criarBancoVazio();
  await importarLinhas(db, dados);
  await prepararAberto({ db, chave, caminho });
}

/**
 * Cria um cofre novo. `trazer` (opcional) é o pacote de linhas trazido da
 * nuvem do Dr.Sig; nesse caso a dona do cofre é a mesma conta de lá, para
 * que tudo continue ligado a ela.
 */
export async function criarCofre({ caminho, senha, nome, email, trazer = null }) {
  if (atual) await trancarCofre();
  const chave = await novaChave(senha);
  const db = await criarBancoVazio();
  if (trazer) {
    await importarDaNuvem(db, trazer);
  } else {
    const id = crypto.randomUUID();
    await criarDona(db, { id, nome, email: email || 'cofre@drsig.local' });
  }
  await gravarMeta(db, 'criado_em', new Date().toISOString());
  const texto = await cifrar(await exportarLinhas(db), chave);
  await gravarArquivo(caminho, texto);
  await prepararAberto({ db, chave, caminho });
  atual.ultimaGravacao = new Date().toISOString();
  avisar();
}

/** Grava o que falta, fecha o banco e esquece a chave. */
export async function trancarCofre() {
  if (!atual) return;
  try { await gravarAgora(); } catch (_) { /* a tela avisa antes */ }
  const { db } = atual;
  atual = null;
  sujo = false;
  try { await db.close(); } catch (_) {}
  avisar();
}

export function estaAberto() {
  return !!atual;
}

// ─── Senha e cópias ─────────────────────────────────────────────────────

export async function conferirSenha(senha) {
  if (!atual) return false;
  const texto = await lerArquivo(atual.caminho);
  try {
    await destrancar(texto, senha);
    return true;
  } catch (_) {
    return false;
  }
}

export async function trocarSenha(senhaAtual, novaSenha) {
  if (!(await conferirSenha(senhaAtual))) {
    const e = new Error('A senha atual não confere.');
    e.codigo = 'SENHA';
    throw e;
  }
  atual.chave = await novaChave(novaSenha);
  await gravarAgora();
}

/**
 * Cópia de segurança: o mesmo arquivo trancado, gravado onde a pessoa
 * escolher (um pen drive, um HD externo). Abre com a mesma senha.
 */
export async function fazerCopia(destino) {
  if (!atual) throw new Error('O cofre está trancado.');
  const quando = new Date().toISOString();
  await gravarMeta(atual.db, 'ultima_copia', { quando, onde: destino });
  atual.ultimaCopia = { quando, onde: destino };
  await gravarAgora();
  const texto = await lerArquivo(atual.caminho);
  await gravarArquivo(destino, texto);
  avisar();
}

/** Passa a usar outro lugar para o cofre (ex.: mover para o HD externo). */
export async function mudarDeLugar(novoCaminho) {
  if (!atual) throw new Error('O cofre está trancado.');
  await gravarAgora();
  const texto = await lerArquivo(atual.caminho);
  await gravarArquivo(novoCaminho, texto);
  const antigo = atual.caminho;
  atual.caminho = novoCaminho;
  esquecerCaminho(antigo);
  lembrarCaminho(novoCaminho);
  avisar();
  return antigo;
}

export function precisaDeCopia() {
  if (!atual) return false;
  const q = atual.ultimaCopia?.quando;
  if (!q) return true;
  return Date.now() - new Date(q).getTime() > DIAS_PARA_LEMBRAR_COPIA * 24 * 3600 * 1000;
}

export async function ehArquivoDeCofre(caminho) {
  try {
    const info = await infoArquivo(caminho);
    if (!info?.existe) return false;
    return !!lerCabecalho(await lerArquivo(caminho));
  } catch (_) {
    return false;
  }
}

// ─── Dados trazidos da nuvem do Dr.Sig ──────────────────────────────────

async function importarDaNuvem(db, trazer) {
  const { usuario, tabelas } = trazer;
  await gravarMeta(db, 'usuario_id', usuario.id);
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, '{}'::jsonb)
    on conflict (id) do nothing`, [usuario.id, usuario.email]);
  const pacote = { tabelas: {} };
  for (const [tabela, linhas] of Object.entries(tabelas)) pacote.tabelas[`public.${tabela}`] = linhas;
  await importarLinhas(db, pacote);
  await ajustarPerfilParaCofre(db, usuario.id);
  // O índice da Busca é montado aqui (na nuvem ele não pode ser lido).
  await db.exec(`update public.records set title = title;`);
  await gravarMeta(db, 'trazido_da_nuvem_em', new Date().toISOString());
}

// Usado só nos testes.
export const _interno = { deBase64, derivarChave };

// Modo de teste no navegador (nunca dentro do programa): deixa os testes
// automáticos prepararem dados direto no banco.
if (typeof window !== 'undefined' && !window.__TAURI__) {
  window.__cofreTeste = { estado, marcarAlterado, gravarAgora };
}
