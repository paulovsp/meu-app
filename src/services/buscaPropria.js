// ─── Busca Dr.Sig (própria, sem IA) ──────────────────────────────────────
//
// A pesquisa acontece dentro do banco do Dr.Sig (migração 0116): nenhuma
// anotação sai do sistema, nenhuma busca custa crédito, e a resposta vem
// na hora. Este arquivo:
//   • transforma o que a pessoa digitou numa "árvore" de busca;
//   • chama as funções do servidor (resultados, panorama, palavras, temas);
//   • guarda as buscas recentes e os temas criados pela pessoa.
//
// O que a pessoa pode digitar (tudo opcional, tudo em português):
//   mãe culpa                → registros com as duas palavras
//   "medo de morrer"         → a expressão exata
//   mãe ou pai               → qualquer uma (também: mãe | pai)
//   sonho -pesadelo          → com "sonho" e sem "pesadelo" (também: sem pesadelo)
//   transf*                  → palavras que começam com "transf"
//   mãe perto de culpa       → as duas a até 8 palavras de distância
// Acento e plural não importam: "angustia" acha "angústias".

import AsyncStorage from '@react-native-async-storage/async-storage';
import { TEMAS_BUSCA } from '../constants/temasBusca';

export const DISTANCIA_PERTO = 8;
const PALAVRAS_OU = new Set(['ou', 'OU', 'Ou', '|']);
const PALAVRAS_SEM = new Set(['sem', 'SEM', 'Sem']);

// ─── Leitura do que foi digitado ────────────────────────────────────────

/** Quebra o texto em peças: expressões entre aspas, palavras e "-palavra". */
export function separarPecas(texto) {
  const pecas = [];
  const re = /(-?)"([^"]*)"?|(\S+)/g;
  let m;
  const limpo = (texto || '').replace(/[“”«»]/g, '"');
  while ((m = re.exec(limpo)) !== null) {
    if (m[2] !== undefined) {
      const v = m[2].trim();
      if (v) pecas.push({ tipo: 'expressao', v, negar: m[1] === '-' });
    } else if (m[3]) {
      pecas.push({ tipo: 'palavra', v: m[3] });
    }
  }
  return pecas;
}

function limparPalavra(v) {
  // Tira pontuação das pontas, mas deixa o * do fim (começo de palavra).
  return v.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}*]+$/u, '');
}

/**
 * Texto digitado → árvore que o servidor entende, ou null se não sobrou
 * nada para buscar. Ordem de força: "perto de" junta primeiro, depois "ou",
 * e o resto é "e".
 */
export function interpretarConsulta(texto) {
  const pecas = separarPecas(texto);
  // 1) unidades com marca de negação
  const unidades = [];
  for (let i = 0; i < pecas.length; i++) {
    const p = pecas[i];
    if (p.tipo === 'expressao') {
      unidades.push({ no: { t: 'termo', v: p.v }, negar: p.negar });
      continue;
    }
    const bruto = p.v;
    if (PALAVRAS_OU.has(bruto)) { unidades.push({ op: 'ou' }); continue; }
    if (PALAVRAS_SEM.has(bruto) && i + 1 < pecas.length) {
      const prox = pecas[i + 1];
      const v = prox.tipo === 'expressao' ? prox.v : limparPalavra(prox.v);
      if (v) unidades.push({ no: { t: 'termo', v }, negar: true });
      i += 1;
      continue;
    }
    if (bruto.toLowerCase() === 'perto' && pecas[i + 1]?.v?.toLowerCase() === 'de') {
      unidades.push({ op: 'perto' });
      i += 1;
      continue;
    }
    const negar = bruto.startsWith('-') && bruto.length > 1;
    const v = limparPalavra(negar ? bruto.slice(1) : bruto);
    if (!v || v === '*') continue;
    unidades.push({ no: { t: 'termo', v }, negar });
  }

  // 2) "perto de" junta a unidade de antes com a de depois
  const passo2 = [];
  for (let i = 0; i < unidades.length; i++) {
    const u = unidades[i];
    if (u.op === 'perto') {
      const antes = passo2[passo2.length - 1];
      const depois = unidades[i + 1];
      if (antes?.no && !antes.negar && depois?.no && !depois.negar) {
        passo2[passo2.length - 1] = { no: { t: 'perto', a: antes.no, b: depois.no, d: DISTANCIA_PERTO } };
        i += 1;
      }
      continue;
    }
    passo2.push(u);
  }

  // 3) "ou" junta vizinhos
  const passo3 = [];
  for (let i = 0; i < passo2.length; i++) {
    const u = passo2[i];
    if (u.op === 'ou') {
      const antes = passo3[passo3.length - 1];
      const depois = passo2[i + 1];
      if (antes?.no && !antes.negar && depois?.no && !depois.negar) {
        const filhos = antes.no.t === 'ou' && antes.agrupado ? antes.no.n : [antes.no];
        passo3[passo3.length - 1] = { no: { t: 'ou', n: [...filhos, depois.no] }, agrupado: true };
        i += 1;
      }
      continue;
    }
    passo3.push(u);
  }

  const positivos = passo3.filter((u) => u.no && !u.negar).map((u) => u.no);
  const negativos = passo3.filter((u) => u.no && u.negar).map((u) => ({ t: 'nao', n: u.no }));
  // Só exclusão, sem nada para incluir, não é uma busca.
  if (positivos.length === 0) return null;
  const todos = [...positivos, ...negativos];
  return todos.length === 1 ? todos[0] : { t: 'e', n: todos };
}

/** Palavras positivas da árvore (para destacar no registro aberto). */
export function termosDaArvore(arvore) {
  const termos = [];
  (function andar(no, negado) {
    if (!no) return;
    if (no.t === 'termo') { if (!negado) termos.push(no.v); return; }
    if (no.t === 'nao') { andar(no.n, true); return; }
    if (no.t === 'perto') { andar(no.a, negado); andar(no.b, negado); return; }
    (no.n || []).forEach((f) => andar(f, negado));
  }(arvore, false));
  return termos;
}

/** Tema (do dicionário ou da pessoa) → árvore "qualquer uma destas". */
export function arvoreDoTema(tema) {
  const termos = (tema?.termos || []).map((v) => (v || '').trim()).filter(Boolean);
  if (termos.length === 0) return null;
  if (termos.length === 1) return { t: 'termo', v: termos[0] };
  return { t: 'ou', n: termos.map((v) => ({ t: 'termo', v })) };
}

/** Junta o texto digitado com os temas escolhidos (tudo em "e"). */
export function montarArvore(texto, temas = []) {
  const partes = [interpretarConsulta(texto), ...temas.map(arvoreDoTema)].filter(Boolean);
  if (partes.length === 0) return null;
  return partes.length === 1 ? partes[0] : { t: 'e', n: partes };
}

// ─── Trechos ────────────────────────────────────────────────────────────

/** "a ⟦mãe⟧ dela" → [{texto:'a '}, {texto:'mãe', marcado:true}, {texto:' dela'}] */
export function separarTrecho(trecho) {
  const partes = [];
  const re = /⟦([^⟧]*)⟧/g;
  let ultimo = 0;
  let m;
  const t = trecho || '';
  while ((m = re.exec(t)) !== null) {
    if (m.index > ultimo) partes.push({ texto: t.slice(ultimo, m.index) });
    partes.push({ texto: m[1], marcado: true });
    ultimo = m.index + m[0].length;
  }
  if (ultimo < t.length) partes.push({ texto: t.slice(ultimo) });
  return partes;
}

/** Palavras que vieram marcadas nos trechos (como estavam escritas). */
export function palavrasMarcadas(...trechos) {
  const set = new Set();
  trechos.forEach((t) => separarTrecho(t).forEach((p) => { if (p.marcado && p.texto.trim()) set.add(p.texto.trim()); }));
  return [...set];
}

// ─── Palavras comuns demais para dizer alguma coisa ─────────────────────
// O servidor já tira as "palavras vazias" do português (de, que, para...).
// Estas são as que sobram e enchem qualquer anotação clínica.
const PALAVRAS_COMUNS = new Set(`
  sessão sessões analisante analista paciente cliente registro registros anotação anotações
  disse diz dizer dizendo falou fala falar falando falei fale conta contou contar contando
  acha acho achou achar pensa penso pensou pensar sente sinto sentiu sentir sentindo
  quer quero queria quis querer pode pode podia poder posso consegue consigo conseguiu
  fica ficou ficar ficava está estava estão estavam esta este isso isto aquilo aquele aquela
  então assim ainda agora hoje ontem amanhã depois antes sempre nunca também tudo nada
  coisa coisas coisinha tipo vezes outra outro outras outros mesmo mesma muito muita muitos
  pouco pouca bem mal sobre porque pois quando onde como qual quais quem cada todo toda todos
  todas algum alguma alguns algumas nenhum nenhuma vai vou foi fui ser sendo sido teve tinha
  tenho tem têm ter tendo fazer fez faz feito fazendo vez dia dias semana semanas mês meses ano
  anos hora horas momento parte lado jeito forma gente pessoa pessoas aqui além apenas
  porém entanto embora enquanto durante desde então pela pelo pelas pelos para pra pro
  você vocês dele dela deles delas nele nela seu sua seus suas minha meu meus minhas
  sobre desta deste dessa desse nesta neste nessa nesse naquela naquele
  chegou chega veio vem vinha voltou volta saiu sair entrou entrar
  documento contém referente criado tipo clínica clínico observações atendimento
  sim não talvez acaba acabou começa começou continua continuou
`.split(/\s+/).filter(Boolean));

function normalizar(s) {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}
const COMUNS_NORMALIZADAS = new Set([...PALAVRAS_COMUNS].map(normalizar));

// Mesma família de palavra, grosso modo: plural, ou um começo comum que
// cobre quase toda a palavra menor ("sonho"/"sonhei", "chorar"/"chorou").
function parecidas(a, b) {
  if (a === b || a + 's' === b || b + 's' === a || a + 'es' === b || b + 'es' === a) return true;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return i >= 4 && i >= Math.min(a.length, b.length) - 2;
}

/** Tira palavras comuns, nomes de clientes e as palavras já buscadas. */
export { normalizar };

export function filtrarPalavras(lista, { excluir = [], ignoradas = [], limite = 24 } = {}) {
  const ignoradasN = new Set(ignoradas.map(normalizar));
  const fora = new Set();
  excluir.forEach((x) => normalizar(x).split(/[^a-z0-9]+/).filter(Boolean).forEach((p) => fora.add(p)));
  const saida = [];
  const vistas = new Set();
  for (const item of lista || []) {
    const n = normalizar(item.palavra);
    if (n.length < 4 || COMUNS_NORMALIZADAS.has(n) || ignoradasN.has(n) || fora.has(n) || vistas.has(n)) continue;
    // "mãe" buscada também tira "mães"; "chorar" tira "chorou"
    if ([...fora].some((f) => parecidas(f, n))) continue;
    vistas.add(n);
    saida.push(item);
    if (saida.length >= limite) break;
  }
  return saida;
}

// ─── Períodos ───────────────────────────────────────────────────────────

export const PERIODOS = [
  { id: 'tudo', rotulo: 'Todo o período' },
  { id: '30d', rotulo: 'Últimos 30 dias' },
  { id: '6m', rotulo: 'Últimos 6 meses' },
  { id: '1a', rotulo: 'Último ano' },
  { id: 'mes', rotulo: 'Um mês' },
];

function isoDia(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** { de, ate } em 'AAAA-MM-DD' (ou null) para o período escolhido. */
export function intervaloDoPeriodo(periodo, mes, hoje = new Date()) {
  if (periodo === 'mes' && mes) {
    const [a, m] = mes.split('-').map(Number);
    return { de: isoDia(new Date(a, m - 1, 1)), ate: isoDia(new Date(a, m, 0)) };
  }
  const d = new Date(hoje);
  if (periodo === '30d') d.setDate(d.getDate() - 30);
  else if (periodo === '6m') d.setMonth(d.getMonth() - 6);
  else if (periodo === '1a') d.setFullYear(d.getFullYear() - 1);
  else return { de: null, ate: null };
  return { de: isoDia(d), ate: null };
}

export const TIPOS = [
  { id: 'sessao', rotulo: 'Sessões' },
  { id: 'estudo', rotulo: 'Estudos' },
  { id: 'outro', rotulo: 'Outros' },
];

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function rotuloMes(mes, { comAno = true } = {}) {
  const [a, m] = (mes || '').split('-');
  if (!a || !m) return mes || '';
  return comAno ? `${MESES[Number(m) - 1]}/${a.slice(2)}` : MESES[Number(m) - 1];
}

/** Todos os meses entre o primeiro e o último (para o gráfico não pular). */
export function mesesContinuos(porMes) {
  if (!porMes?.length) return [];
  const mapa = new Map(porMes.map((x) => [x.mes, x.qtd]));
  const ordenados = [...mapa.keys()].sort();
  const [a0, m0] = ordenados[0].split('-').map(Number);
  const [a1, m1] = ordenados[ordenados.length - 1].split('-').map(Number);
  const saida = [];
  let a = a0; let m = m0;
  while (a < a1 || (a === a1 && m <= m1)) {
    const chave = `${a}-${String(m).padStart(2, '0')}`;
    saida.push({ mes: chave, qtd: mapa.get(chave) || 0 });
    m += 1; if (m > 12) { m = 1; a += 1; }
    if (saida.length > 240) break;
  }
  return saida;
}

/** 'AAAA-MM-DD' → '12/03/2026' */
export function formatarDia(dia) {
  if (!dia) return '';
  const [a, m, d] = String(dia).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

// ─── Servidor ───────────────────────────────────────────────────────────

function filtrosParaServidor({ pacientes, de, ate, tipos }) {
  return {
    p_pacientes: pacientes?.length ? pacientes : null,
    p_de: de || null,
    p_ate: ate || null,
    p_tipos: tipos?.length ? tipos : null,
  };
}

export async function buscarRegistros(arvore, filtros = {}, { ordem = 'relevancia', limite = 30, deslocamento = 0 } = {}) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.rpc('buscar_registros', {
    p_arvore: arvore,
    ...filtrosParaServidor(filtros),
    p_ordem: ordem,
    p_limite: limite,
    p_deslocamento: deslocamento,
  });
  if (error) throw error;
  return { itens: data || [], total: data?.[0]?.total ? Number(data[0].total) : 0 };
}

export async function panoramaDaBusca(arvore, filtros = {}) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.rpc('busca_panorama', { p_arvore: arvore, ...filtrosParaServidor(filtros) });
  if (error) throw error;
  return data;
}

export async function palavrasDosRegistros(filtros = {}) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.rpc('busca_palavras_cliente', filtrosParaServidor(filtros));
  if (error) throw error;
  return data;
}

/** `base` (opcional): a busca digitada — aí cada tema é contado só dentro
 * dos registros que a busca achou. */
export async function mapaDeTemas(temas, filtros = {}, base = null) {
  const { supabase } = require('./supabase');
  const p_temas = temas
    .map((t) => {
      const arvore = arvoreDoTema(t);
      return { id: t.id, arvore: arvore && base ? { t: 'e', n: [base, arvore] } : arvore };
    })
    .filter((t) => t.arvore);
  const { data, error } = await supabase.rpc('busca_mapa_temas', { p_temas, ...filtrosParaServidor(filtros) });
  if (error) throw error;
  return data;
}

// ─── Meus temas ─────────────────────────────────────────────────────────

/** "luto, perda; saudade\nvelório" → ['luto', 'perda', 'saudade', 'velório'] */
export function termosDoTexto(texto) {
  const vistos = new Set();
  return (texto || '')
    .split(/[,;\n]+/)
    .map((t) => t.replace(/["“”]/g, '').trim())
    .filter((t) => {
      const n = normalizar(t);
      if (!n || vistos.has(n)) return false;
      vistos.add(n);
      return true;
    })
    .slice(0, 80);
}

/** Todas as linhas de busca_temas da pessoa: temas dela e mudanças nos do dicionário. */
export async function listarMeusTemas() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('busca_temas')
    .select('id, base_id, oculto, nome, termos')
    .order('nome', { ascending: true });
  if (error) throw error;
  return data || [];
}

/**
 * Junta o dicionário do app com as linhas da pessoa.
 * → dicionario: temas do app como ela os vê (editado: tem versão dela);
 *   escondidos: temas do app que ela escondeu;
 *   meus: temas criados por ela.
 * Todo tema traz `linhaId` quando há linha dela no banco.
 */
export function combinarTemas(dicionario, linhas = []) {
  const porBase = new Map(linhas.filter((l) => l.base_id).map((l) => [l.base_id, l]));
  const visiveis = [];
  const escondidos = [];
  for (const t of dicionario) {
    const l = porBase.get(t.id);
    if (!l) { visiveis.push(t); continue; }
    if (l.oculto) { escondidos.push({ ...t, linhaId: l.id }); continue; }
    visiveis.push({ ...t, nome: l.nome, termos: l.termos, editado: true, linhaId: l.id, original: t });
  }
  const meus = linhas
    .filter((l) => !l.base_id)
    .map((l) => ({ id: l.id, linhaId: l.id, nome: l.nome, termos: l.termos, grupo: 'meus', meu: true }));
  return { dicionario: visiveis, escondidos, meus };
}

/** Salva um tema dela (sem baseId) ou a versão dela de um tema do dicionário (com baseId). */
export async function salvarMeuTema({ linhaId, baseId = null, nome, termos }) {
  const { supabase } = require('./supabase');
  const linha = { nome: nome.trim().slice(0, 60), termos, oculto: false, updated_at: new Date().toISOString() };
  const consulta = linhaId
    ? supabase.from('busca_temas').update(linha).eq('id', linhaId)
    : supabase.from('busca_temas').insert({ ...linha, base_id: baseId });
  const { data, error } = await consulta.select('id, base_id, oculto, nome, termos').single();
  if (error) throw error;
  return data;
}

/** Esconde um tema do dicionário (fica na lista "escondidos", para voltar). */
export async function esconderTema(tema) {
  const { supabase } = require('./supabase');
  const linha = { nome: tema.nome.slice(0, 60), termos: [], oculto: true, updated_at: new Date().toISOString() };
  const consulta = tema.linhaId
    ? supabase.from('busca_temas').update(linha).eq('id', tema.linhaId)
    : supabase.from('busca_temas').insert({ ...linha, base_id: tema.id });
  const { data, error } = await consulta.select('id, base_id, oculto, nome, termos').single();
  if (error) throw error;
  return data;
}

/** Apaga a linha: tema dela some; tema do dicionário volta ao original. */
export async function apagarMeuTema(linhaId) {
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('busca_temas').delete().eq('id', linhaId);
  if (error) throw error;
}

// ─── Palavras ignoradas ─────────────────────────────────────────────────

export async function listarIgnoradas() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.from('busca_palavras_ignoradas').select('palavra').order('palavra');
  if (error) throw error;
  return (data || []).map((x) => x.palavra);
}

export async function ignorarPalavra(palavra) {
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('busca_palavras_ignoradas').insert({ palavra: palavra.trim().toLowerCase() });
  if (error && error.code !== '23505') throw error;
}

export async function voltarPalavra(palavra) {
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('busca_palavras_ignoradas').delete().eq('palavra', palavra);
  if (error) throw error;
}

// ─── Buscas recentes (só neste aparelho) ────────────────────────────────

const CHAVE_RECENTES = 'drsig.busca.recentes';
const MAX_RECENTES = 12;

export async function lerRecentes() {
  try {
    const bruto = await AsyncStorage.getItem(CHAVE_RECENTES);
    const lista = JSON.parse(bruto || '[]');
    return Array.isArray(lista) ? lista.filter((x) => typeof x?.texto === 'string') : [];
  } catch {
    return [];
  }
}

/** Guarda a busca (texto + temas) no topo, sem repetir. */
export async function guardarRecente({ texto, temas = [] }) {
  const t = (texto || '').trim();
  if (!t && temas.length === 0) return lerRecentes();
  const chave = `${normalizar(t)}|${[...temas].sort().join(',')}`;
  const atual = await lerRecentes();
  const nova = [{ texto: t, temas }, ...atual.filter((x) => `${normalizar(x.texto)}|${[...(x.temas || [])].sort().join(',')}` !== chave)]
    .slice(0, MAX_RECENTES);
  try { await AsyncStorage.setItem(CHAVE_RECENTES, JSON.stringify(nova)); } catch { /* sem espaço: segue */ }
  return nova;
}

export async function limparRecentes() {
  try { await AsyncStorage.removeItem(CHAVE_RECENTES); } catch { /* nada */ }
}

// ─── Sugestões para começar ─────────────────────────────────────────────
// Exemplos que mostram, na prática, o que a busca sabe fazer.
export const EXEMPLOS = [
  { texto: 'sonho', explica: 'acha sonhou, sonhei, sonhos' },
  { texto: '"medo de morrer"', explica: 'a expressão exata' },
  { texto: 'mãe perto de culpa', explica: 'as duas, próximas uma da outra' },
  { texto: 'pai ou padrasto', explica: 'qualquer uma das duas' },
  { texto: 'trabalho -chefe', explica: 'trabalho, mas sem chefe' },
  { texto: 'transf*', explica: 'transferência, transformação...' },
];

export { TEMAS_BUSCA };

/** Conteúdo do registro com as palavras da busca marcadas com <mark>. */
export async function marcarRegistro(recordId, arvore) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.rpc('busca_marcar_registro', { p_record_id: recordId, p_arvore: arvore });
  if (error) throw error;
  return data;
}
