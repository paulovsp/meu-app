// ─── Tranca do arquivo do Cofre ─────────────────────────────────────────
//
// O arquivo do Cofre é um "envelope": um cabeçalho legível (só o que é
// preciso para abrir: formato, sal e parâmetros) e os dados cifrados com
// AES-256-GCM. A chave sai da senha por PBKDF2-SHA256 com 600 mil
// rodadas — o número recomendado hoje pela OWASP —, o que torna tentar
// senhas no arquivo roubado lento de propósito.
//
// GCM também confere a integridade: senha errada ou arquivo corrompido
// dão erro na abertura, nunca dados trocados em silêncio.
//
// Sem a senha não há como abrir. Não existe "esqueci a senha" — é isso que
// faz o Cofre ser um cofre. A tela de criação diz isso com todas as letras.

const ITERACOES = 600000;
const FORMATO = 'drsig-cofre';

function paraBase64(bytes) {
  let s = '';
  const passo = 0x8000;
  for (let i = 0; i < bytes.length; i += passo) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + passo));
  }
  return btoa(s);
}

function deBase64(texto) {
  const s = atob(texto);
  const bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) bytes[i] = s.charCodeAt(i);
  return bytes;
}

export { paraBase64, deBase64 };

async function comprimir(texto) {
  const fluxo = new Blob([new TextEncoder().encode(texto)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}

async function descomprimir(bytes) {
  const fluxo = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new TextDecoder().decode(await new Response(fluxo).arrayBuffer());
}

export async function derivarChave(senha, sal, iteracoes = ITERACOES) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Cria a chave de um cofre novo (sal novo). */
export async function novaChave(senha) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const chave = await derivarChave(senha, sal);
  return { chave, sal, iteracoes: ITERACOES };
}

/** Dados (objeto) → texto do arquivo do Cofre. */
export async function trancar(dados, { chave, sal, iteracoes }) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const claro = await comprimir(JSON.stringify(dados));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, chave, claro));
  return JSON.stringify({
    formato: FORMATO,
    versao: 1,
    aviso: 'Arquivo do Dr.Sig Cofre. Só abre no programa Dr.Sig Cofre, com a senha. Sem a senha não há como recuperar o conteúdo.',
    kdf: { nome: 'PBKDF2-SHA256', iteracoes, sal: paraBase64(sal) },
    cifra: 'AES-256-GCM',
    iv: paraBase64(iv),
    dados: paraBase64(cifrado),
  });
}

/** Lê só o cabeçalho, sem a senha (para saber se é um arquivo do Cofre). */
export function lerCabecalho(texto) {
  let env;
  try { env = JSON.parse(texto); } catch (_) { return null; }
  if (!env || env.formato !== FORMATO) return null;
  return env;
}

/**
 * Texto do arquivo + senha → { dados, chave }. Senha errada lança erro
 * com código 'SENHA'.
 */
export async function destrancar(texto, senha) {
  const env = lerCabecalho(texto);
  if (!env) {
    const e = new Error('Este arquivo não é um cofre do Dr.Sig.');
    e.codigo = 'FORMATO';
    throw e;
  }
  const sal = deBase64(env.kdf.sal);
  const chave = await derivarChave(senha, sal, env.kdf.iteracoes);
  let claro;
  try {
    claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deBase64(env.iv) }, chave, deBase64(env.dados));
  } catch (_) {
    const e = new Error('Senha incorreta (ou o arquivo está danificado).');
    e.codigo = 'SENHA';
    throw e;
  }
  const dados = JSON.parse(await descomprimir(new Uint8Array(claro)));
  return { dados, chave: { chave, sal, iteracoes: env.kdf.iteracoes } };
}
