// ─── Um "PostgREST" dentro do programa ──────────────────────────────────
//
// O app inteiro conversa com o banco pelo supabase-js, que monta pedidos
// HTTP no formato do PostgREST (o servidor que o Supabase põe na frente do
// Postgres). No Cofre não existe servidor: o banco é um Postgres de verdade
// rodando dentro do programa (PGlite), e este arquivo recebe esses mesmos
// pedidos e os transforma em SQL.
//
// Por que assim, e não reescrevendo as telas: são dezenas de telas e
// centenas de consultas. Trocando só o "fetch" do supabase-js, cada tela,
// cada regra de agenda e cada conta do financeiro continua sendo o mesmo
// código do app do celular — o que for corrigido lá vale aqui também.
//
// Cobre o que o app usa (conferido em src/): select com colunas, relações
// embutidas (`patients(nome)`, `appointments!inner(...)`, um-para-muitos),
// filtros eq/neq/gt/gte/lt/lte/in/is/like/ilike/not/or, order, limit,
// offset, count, single/maybeSingle, insert/update/upsert/delete com
// retorno, e rpc das funções SQL.

const ESQUEMA = 'public';

// ─── Catálogo: colunas, chaves e funções, lidos do próprio banco ─────────

export async function lerCatalogo(db) {
  const colunas = await db.query(`
    select c.relname as tabela, a.attname as coluna, format_type(a.atttypid, a.atttypmod) as tipo
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = $1 and c.relkind in ('r', 'v') and a.attnum > 0 and not a.attisdropped
  `, [ESQUEMA]);
  const fks = await db.query(`
    select con.conname as nome, c.relname as tabela, rc.relname as referencia,
           (select array_agg(a.attname order by k.n) from unnest(con.conkey) with ordinality k(attnum, n)
              join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum) as colunas,
           (select array_agg(a.attname order by k.n) from unnest(con.confkey) with ordinality k(attnum, n)
              join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k.attnum) as colunas_ref
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_class rc on rc.oid = con.confrelid
    join pg_namespace n on n.oid = c.relnamespace
    where con.contype = 'f' and n.nspname = $1
  `, [ESQUEMA]);
  const pks = await db.query(`
    select c.relname as tabela,
           (select array_agg(a.attname order by k.n) from unnest(con.conkey) with ordinality k(attnum, n)
              join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k.attnum) as colunas
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where con.contype = 'p' and n.nspname = $1
  `, [ESQUEMA]);
  const funcoes = await db.query(`
    select p.proname as nome, p.proretset as conjunto,
           coalesce(p.proargnames, '{}') as nomes,
           coalesce(p.proargmodes::text[], '{}') as modos,
           (select array_agg(format_type(t, null) order by i) from unnest(p.proargtypes) with ordinality u(t, i)) as tipos,
           format_type(p.prorettype, null) as retorno,
           (rt.typtype = 'c' or rt.oid = 'record'::regtype) as composto,
           p.pronargs as nargs
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_type rt on rt.oid = p.prorettype
    where n.nspname = $1
  `, [ESQUEMA]);

  const cat = { tabelas: {}, fks: fks.rows, pks: {}, funcoes: {} };
  for (const r of colunas.rows) {
    (cat.tabelas[r.tabela] ||= {})[r.coluna] = r.tipo;
  }
  for (const r of pks.rows) cat.pks[r.tabela] = r.colunas;
  for (const r of funcoes.rows) {
    // Só os argumentos de entrada (modo i/b/v ou sem modo), na ordem.
    const entrada = [];
    const modos = r.modos || [];
    let iTipo = 0;
    (r.nomes.length ? r.nomes : new Array(r.nargs).fill('')).forEach((nome, i) => {
      const modo = modos[i] || 'i';
      if (modo === 'i' || modo === 'b' || modo === 'v') {
        entrada.push({ nome, tipo: (r.tipos || [])[iTipo] });
        iTipo += 1;
      }
    });
    (cat.funcoes[r.nome] ||= []).push({
      conjunto: r.conjunto,
      composto: r.composto || modos.includes('t'),
      retorno: r.retorno,
      args: entrada,
    });
  }
  return cat;
}

// ─── Utilidades de SQL ──────────────────────────────────────────────────

function ident(nome) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(nome)) throw erroPgrst('PGRST100', `Nome inválido: ${nome}`, 400);
  return `"${nome}"`;
}

function erroPgrst(code, message, status = 400, details = null, hint = null) {
  const e = new Error(message);
  e.pgrst = { code, message, details, hint };
  e.status = status;
  return e;
}

class Parametros {
  constructor() { this.valores = []; }
  add(valor, tipo) {
    this.valores.push(valor);
    const p = `$${this.valores.length}`;
    return tipo ? `${p}::${tipo}` : p;
  }
}

// ─── Leitura do "select" ────────────────────────────────────────────────

/** Divide por vírgula respeitando parênteses e aspas. */
function dividir(texto, separador = ',') {
  const partes = [];
  let nivel = 0;
  let aspas = false;
  let atual = '';
  for (let i = 0; i < texto.length; i += 1) {
    const ch = texto[i];
    if (ch === '"' && texto[i - 1] !== '\\') aspas = !aspas;
    if (!aspas) {
      if (ch === '(') nivel += 1;
      if (ch === ')') nivel -= 1;
      if (ch === separador && nivel === 0) {
        partes.push(atual);
        atual = '';
        continue;
      }
    }
    atual += ch;
  }
  if (atual !== '' || partes.length) partes.push(atual);
  return partes;
}

export function lerSelect(texto) {
  const limpo = (texto || '*').replace(/\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/g, '');
  return dividir(limpo).filter(Boolean).map((item) => {
    const abre = item.indexOf('(');
    if (abre > -1 && item.endsWith(')')) {
      let cabeca = item.slice(0, abre);
      const dentro = item.slice(abre + 1, -1);
      let alias = null;
      if (cabeca.includes(':')) [alias, cabeca] = cabeca.split(':');
      if (cabeca.startsWith('...')) cabeca = cabeca.slice(3);
      const [nome, ...dicas] = cabeca.split('!');
      const inner = dicas.includes('inner');
      const left = dicas.includes('left');
      const dica = dicas.find((d) => d !== 'inner' && d !== 'left') || null;
      return { tipo: 'rel', nome, alias: alias || nome, dica, inner, left, filhos: lerSelect(dentro) };
    }
    if (item === '*') return { tipo: 'tudo' };
    let alias = null;
    let resto = item;
    if (resto.includes(':') && !resto.includes('::')) [alias, resto] = resto.split(':');
    else if (/^[^:]+:[^:]/.test(resto)) {
      const i = resto.indexOf(':');
      alias = resto.slice(0, i);
      resto = resto.slice(i + 1);
    }
    let cast = null;
    if (resto.includes('::')) [resto, cast] = resto.split('::');
    // Colunas json com seta (->, ->>) não são usadas pelo app.
    return { tipo: 'col', nome: resto, alias: alias || resto, cast };
  });
}

// ─── Filtros ────────────────────────────────────────────────────────────

function tirarAspas(v) {
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    return v.slice(1, -1).replace(/\\(.)/g, '$1');
  }
  return v;
}

function lista(valor) {
  const dentro = valor.replace(/^\(/, '').replace(/\)$/, '');
  if (dentro === '') return [];
  return dividir(dentro).map(tirarAspas);
}

/** "eq.5", "not.is.null", "in.(a,b)" → condição SQL sobre `colunaSql`. */
function condicao(colunaSql, tipo, expressao, params) {
  let negar = false;
  let resto = expressao;
  if (resto.startsWith('not.')) {
    negar = true;
    resto = resto.slice(4);
  }
  const ponto = resto.indexOf('.');
  const op = ponto === -1 ? resto : resto.slice(0, ponto);
  const valor = ponto === -1 ? '' : resto.slice(ponto + 1);
  const tipoParam = tipo || 'text';
  let sql;
  switch (op) {
    case 'eq': sql = `${colunaSql} = ${params.add(tirarAspas(valor), tipoParam)}`; break;
    case 'neq': sql = `${colunaSql} <> ${params.add(tirarAspas(valor), tipoParam)}`; break;
    case 'gt': sql = `${colunaSql} > ${params.add(tirarAspas(valor), tipoParam)}`; break;
    case 'gte': sql = `${colunaSql} >= ${params.add(tirarAspas(valor), tipoParam)}`; break;
    case 'lt': sql = `${colunaSql} < ${params.add(tirarAspas(valor), tipoParam)}`; break;
    case 'lte': sql = `${colunaSql} <= ${params.add(tirarAspas(valor), tipoParam)}`; break;
    case 'like': sql = `${colunaSql}::text like ${params.add(tirarAspas(valor).replace(/\*/g, '%'), 'text')}`; break;
    case 'ilike': sql = `${colunaSql}::text ilike ${params.add(tirarAspas(valor).replace(/\*/g, '%'), 'text')}`; break;
    case 'is': {
      const v = valor.toLowerCase();
      if (v === 'null') sql = `${colunaSql} is null`;
      else if (v === 'true') sql = `${colunaSql} is true`;
      else if (v === 'false') sql = `${colunaSql} is false`;
      else if (v === 'unknown') sql = `${colunaSql} is unknown`;
      else throw erroPgrst('PGRST100', `Valor inválido para "is": ${valor}`);
      break;
    }
    case 'in': {
      const itens = lista(valor);
      sql = itens.length
        ? `${colunaSql} in (${itens.map((v) => params.add(v, tipoParam)).join(', ')})`
        : 'false';
      break;
    }
    case 'cs': sql = `${colunaSql} @> ${params.add(tirarAspas(valor), tipoParam)}`; break;
    case 'cd': sql = `${colunaSql} <@ ${params.add(tirarAspas(valor), tipoParam)}`; break;
    case 'ov': sql = `${colunaSql} && ${params.add(tirarAspas(valor), tipoParam)}`; break;
    default:
      throw erroPgrst('PGRST100', `Operador não suportado no Cofre: ${op}`);
  }
  return negar ? `not (${sql})` : sql;
}

/** Conteúdo de `or=(...)`/`and=(...)` → SQL. */
function logica(alias, colunas, conector, conteudo, params) {
  const itens = dividir(conteudo.replace(/^\(/, '').replace(/\)$/, ''));
  const partes = itens.map((item) => {
    let negar = false;
    let it = item;
    if (it.startsWith('not.')) {
      negar = true;
      it = it.slice(4);
    }
    let sql;
    if (it.startsWith('or(') || it.startsWith('and(')) {
      const c = it.startsWith('or(') ? 'or' : 'and';
      sql = logica(alias, colunas, c, it.slice(c.length), params);
    } else {
      const ponto = it.indexOf('.');
      const col = it.slice(0, ponto);
      sql = condicao(`${alias}.${ident(col)}`, colunas[col], it.slice(ponto + 1), params);
    }
    return negar ? `not (${sql})` : sql;
  });
  return `(${partes.join(` ${conector} `)})`;
}

const RESERVADOS = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

/**
 * Separa os parâmetros da URL por "caminho" de relação: '' é a tabela
 * principal, 'appointments' é a relação embutida com esse nome/alias.
 */
function agruparParametros(busca) {
  const porCaminho = {};
  for (const [chave, valor] of busca.entries()) {
    let caminho = '';
    let nome = chave;
    const ultimoPonto = chave.lastIndexOf('.');
    if (ultimoPonto > -1) {
      caminho = chave.slice(0, ultimoPonto);
      nome = chave.slice(ultimoPonto + 1);
    }
    const g = (porCaminho[caminho] ||= { filtros: [], order: null, limit: null, offset: null });
    if (nome === 'order') g.order = valor;
    else if (nome === 'limit') g.limit = valor;
    else if (nome === 'offset') g.offset = valor;
    else if (caminho === '' && RESERVADOS.has(nome)) continue;
    else g.filtros.push([nome, valor]);
  }
  return porCaminho;
}

function filtrosSql(alias, tabela, grupo, cat, params) {
  const colunas = cat.tabelas[tabela] || {};
  return (grupo?.filtros || []).map(([nome, valor]) => {
    if (nome === 'or' || nome === 'and') return logica(alias, colunas, nome, valor, params);
    if (nome === 'not.or' || nome === 'not.and') return `not ${logica(alias, colunas, nome.slice(4), valor, params)}`;
    if (!(nome in colunas)) throw erroPgrst('42703', `column ${tabela}.${nome} does not exist`);
    return condicao(`${alias}.${ident(nome)}`, colunas[nome], valor, params);
  });
}

function ordemSql(alias, tabela, texto, cat) {
  if (!texto) return '';
  const colunas = cat.tabelas[tabela] || {};
  const partes = dividir(texto).map((item) => {
    const [col, ...mods] = item.split('.');
    if (!(col in colunas)) throw erroPgrst('42703', `column ${tabela}.${col} does not exist`);
    let s = `${alias}.${ident(col)}`;
    if (mods.includes('desc')) s += ' desc';
    else s += ' asc';
    if (mods.includes('nullsfirst')) s += ' nulls first';
    else if (mods.includes('nullslast')) s += ' nulls last';
    return s;
  });
  return partes.join(', ');
}

// ─── Relações ───────────────────────────────────────────────────────────

function acharRelacao(cat, origem, no) {
  const destino = no.nome;
  if (!cat.tabelas[destino]) throw erroPgrst('PGRST200', `Could not find a relationship between '${origem}' and '${destino}'`);
  const casa = (fk) => !no.dica || fk.nome === no.dica || (fk.colunas.length === 1 && fk.colunas[0] === no.dica);
  // Muitos-para-um: a origem tem a chave estrangeira (ex.: records.patient_id → patients).
  const paraUm = cat.fks.filter((fk) => fk.tabela === origem && fk.referencia === destino && casa(fk));
  if (paraUm.length) return { tipo: 'um', fk: paraUm[0] };
  // Um-para-muitos: o destino aponta para a origem (ex.: ferias_pacientes.ferias_id → ferias).
  const paraMuitos = cat.fks.filter((fk) => fk.tabela === destino && fk.referencia === origem && casa(fk));
  if (paraMuitos.length) return { tipo: 'muitos', fk: paraMuitos[0] };
  throw erroPgrst('PGRST200', `Could not find a relationship between '${origem}' and '${destino}'`);
}

function juncao(rel, aliasOrigem, aliasDestino) {
  const { fk } = rel;
  return fk.colunas.map((c, i) => (rel.tipo === 'um'
    ? `${aliasDestino}.${ident(fk.colunas_ref[i])} = ${aliasOrigem}.${ident(c)}`
    : `${aliasDestino}.${ident(c)} = ${aliasOrigem}.${ident(fk.colunas_ref[i])}`)).join(' and ');
}

/**
 * Monta a expressão jsonb de uma linha (`alias`), com as relações dentro.
 * Devolve também as condições "inner" que a linha precisa cumprir.
 */
function montarLinha(ctx, tabela, alias, nos, caminho) {
  const { cat, params, grupos } = ctx;
  const colunas = cat.tabelas[tabela];
  if (!colunas) throw erroPgrst('42P01', `relation "public.${tabela}" does not exist`, 404);
  const pedacos = [];
  const pares = [];
  const exigencias = [];
  let temTudo = false;

  for (const no of nos) {
    if (no.tipo === 'tudo') { temTudo = true; continue; }
    if (no.tipo === 'col') {
      if (!(no.nome in colunas)) throw erroPgrst('42703', `column ${tabela}.${no.nome} does not exist`);
      let expr = `${alias}.${ident(no.nome)}`;
      if (no.cast) expr = `(${expr})::${no.cast.replace(/[^a-z0-9_ []/gi, '')}`;
      pares.push(`'${no.alias.replace(/'/g, "''")}', ${expr}`);
      continue;
    }
    // Relação embutida
    const rel = acharRelacao(cat, tabela, no);
    ctx.n += 1;
    const a2 = `r${ctx.n}`;
    const subCaminho = caminho ? `${caminho}.${no.alias}` : no.alias;
    const grupo = grupos[subCaminho] || grupos[caminho ? `${caminho}.${no.nome}` : no.nome];
    const filho = montarLinha(ctx, no.nome, a2, no.filhos, subCaminho);
    const conds = [juncao(rel, alias, a2), ...filtrosSql(a2, no.nome, grupo, cat, params), ...filho.exigencias];
    const where = conds.join(' and ');
    let expr;
    if (rel.tipo === 'um') {
      expr = `(select ${filho.expr} from public.${ident(no.nome)} ${a2} where ${where} limit 1)`;
    } else {
      const ordem = ordemSql(a2, no.nome, grupo?.order, cat);
      const lim = grupo?.limit ? ` limit ${parseInt(grupo.limit, 10)}` : '';
      const off = grupo?.offset ? ` offset ${parseInt(grupo.offset, 10)}` : '';
      expr = `coalesce((select jsonb_agg(x.j${ordem ? '' : ''}) from (select ${filho.expr} as j from public.${ident(no.nome)} ${a2} where ${where}${ordem ? ` order by ${ordem}` : ''}${lim}${off}) x), '[]'::jsonb)`;
    }
    pares.push(`'${no.alias.replace(/'/g, "''")}', ${expr}`);
    if (no.inner) {
      exigencias.push(`exists (select 1 from public.${ident(no.nome)} ${a2}e where ${where.split(`${a2}.`).join(`${a2}e.`)})`);
    }
  }

  if (temTudo) pedacos.push(`to_jsonb(${alias})`);
  // jsonb_build_object aceita até 100 argumentos: divide em blocos.
  for (let i = 0; i < pares.length; i += 40) {
    pedacos.push(`jsonb_build_object(${pares.slice(i, i + 40).join(', ')})`);
  }
  const expr = pedacos.length ? pedacos.join(' || ') : `'{}'::jsonb`;
  return { expr, exigencias };
}

// ─── Execução ───────────────────────────────────────────────────────────

function lerPrefer(headers) {
  const valor = headers.get('prefer') || '';
  const p = {};
  valor.split(',').map((s) => s.trim()).filter(Boolean).forEach((item) => {
    const [k, v] = item.split('=');
    p[k] = v;
  });
  return p;
}

function resposta(status, corpo, extras = {}) {
  const headers = { 'content-type': 'application/json; charset=utf-8', ...extras };
  const texto = corpo === undefined ? '' : JSON.stringify(corpo);
  return new Response(status === 204 || status === 304 ? null : texto, { status, headers });
}

function respostaDeErro(e) {
  if (e.pgrst) return resposta(e.status || 400, e.pgrst);
  // Erro do Postgres (PGlite): devolve como o PostgREST devolveria.
  const code = e.code || 'XX000';
  let status = 400;
  if (code === '23505') status = 409;
  else if (code === '23503') status = 409;
  else if (code === '42501') status = 403;
  else if (code === 'P0001') status = 400;
  return resposta(status, {
    code,
    message: e.message,
    details: e.detail || null,
    hint: e.hint || null,
  });
}

function tabelaDaUrl(caminho) {
  return decodeURIComponent(caminho.replace(/^\/rest\/v1\//, '').split('/')[0]);
}

function resultadoFinal({ linhas, total, accept, prefer, metodo, objeto }) {
  const extras = {};
  const n = linhas.length;
  if (prefer.count) {
    extras['content-range'] = n ? `0-${n - 1}/${total ?? n}` : `*/${total ?? 0}`;
  }
  if (objeto) {
    if (n !== 1) {
      return resposta(406, {
        code: 'PGRST116',
        details: `The result contains ${n} rows`,
        hint: null,
        message: 'JSON object requested, multiple (or no) rows returned',
      });
    }
    return resposta(200, linhas[0], extras);
  }
  if (metodo === 'HEAD') return new Response(null, { status: 200, headers: extras });
  return resposta(200, linhas, extras);
}

async function executarLeitura(db, cat, tabela, url, headers, metodo) {
  const params = new Parametros();
  const grupos = agruparParametros(url.searchParams);
  const nos = lerSelect(url.searchParams.get('select'));
  const ctx = { cat, params, grupos, n: 0 };
  const linha = montarLinha(ctx, tabela, 't0', nos, '');
  const where = [...filtrosSql('t0', tabela, grupos[''], cat, params), ...linha.exigencias];
  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';
  const ordem = ordemSql('t0', tabela, grupos['']?.order, cat);
  const lim = grupos['']?.limit != null ? ` limit ${parseInt(grupos[''].limit, 10)}` : '';
  const off = grupos['']?.offset != null ? ` offset ${parseInt(grupos[''].offset, 10)}` : '';
  const prefer = lerPrefer(headers);
  const contar = !!prefer.count;
  const sql = `select coalesce((select jsonb_agg(s.j order by s.n) from (
      select ${linha.expr} as j, row_number() over (${ordem ? `order by ${ordem}` : ''}) as n
      from public.${ident(tabela)} t0${whereSql}${ordem ? ` order by ${ordem}` : ''}${lim}${off}
    ) s), '[]'::jsonb) as linhas${contar ? `, (select count(*) from public.${ident(tabela)} t0${whereSql})::int as total` : ''}`;
  const r = await db.query(sql, params.valores);
  const accept = headers.get('accept') || '';
  return resultadoFinal({
    linhas: r.rows[0].linhas,
    total: r.rows[0].total,
    accept,
    prefer,
    metodo,
    objeto: accept.includes('vnd.pgrst.object'),
  });
}

/** Cláusula RETURNING + seleção final para insert/update/delete. */
async function devolverAlteradas(db, cat, tabela, url, headers, sqlAlteracao, params) {
  const prefer = lerPrefer(headers);
  const accept = headers.get('accept') || '';
  const querLinhas = prefer.return === 'representation';
  const grupos = agruparParametros(url.searchParams);
  if (!querLinhas) {
    const sql = `with mod as (${sqlAlteracao} returning 1) select count(*)::int as total from mod`;
    const r = await db.query(sql, params.valores);
    const extras = {};
    if (prefer.count) extras['content-range'] = `*/${r.rows[0].total}`;
    return new Response(null, { status: 204, headers: extras });
  }
  const nos = lerSelect(url.searchParams.get('select'));
  const ctx = { cat, params, grupos, n: 0 };
  const linha = montarLinha(ctx, tabela, 't0', nos, '');
  const ordem = ordemSql('t0', tabela, grupos['']?.order, cat);
  const sql = `with mod as (${sqlAlteracao} returning *)
    select coalesce((select jsonb_agg(${linha.expr}${ordem ? ` order by ${ordem}` : ''}) from mod t0), '[]'::jsonb) as linhas,
           (select count(*)::int from mod) as total`;
  const r = await db.query(sql, params.valores);
  return resultadoFinal({
    linhas: r.rows[0].linhas,
    total: r.rows[0].total,
    accept,
    prefer,
    metodo: 'POST',
    objeto: accept.includes('vnd.pgrst.object'),
  });
}

async function executarInsercao(db, cat, tabela, url, headers, corpo) {
  const colunasTabela = cat.tabelas[tabela];
  if (!colunasTabela) throw erroPgrst('42P01', `relation "public.${tabela}" does not exist`, 404);
  const linhas = Array.isArray(corpo) ? corpo : [corpo];
  const prefer = lerPrefer(headers);
  const params = new Parametros();

  // Colunas: as do parâmetro `columns` ou a união das chaves enviadas.
  let colunas = url.searchParams.get('columns');
  colunas = colunas
    ? colunas.split(',').map((c) => c.replace(/"/g, '').trim())
    : [...new Set(linhas.flatMap((l) => Object.keys(l || {})))];
  colunas = colunas.filter((c) => c in colunasTabela);

  let sql;
  if (!linhas.length || !colunas.length) {
    sql = `insert into public.${ident(tabela)} default values`;
  } else {
    // Linha a linha: chave ausente vira DEFAULT (o valor padrão da coluna),
    // não NULL — é o que evita perder `user_id default auth.uid()`.
    const valores = linhas.map((l) => {
      const json = params.add(JSON.stringify(l), 'jsonb');
      return `(${colunas.map((c) => (Object.prototype.hasOwnProperty.call(l, c)
        ? `(jsonb_populate_record(null::public.${ident(tabela)}, ${json})).${ident(c)}`
        : 'default')).join(', ')})`;
    });
    sql = `insert into public.${ident(tabela)} (${colunas.map(ident).join(', ')}) values ${valores.join(', ')}`;
  }

  if (prefer.resolution) {
    const conflito = (url.searchParams.get('on_conflict') || (cat.pks[tabela] || []).join(','))
      .split(',').map((c) => c.trim()).filter(Boolean);
    if (prefer.resolution === 'ignore-duplicates') {
      sql += ` on conflict (${conflito.map(ident).join(', ')}) do nothing`;
    } else {
      const atualizar = colunas.filter((c) => !conflito.includes(c));
      sql += atualizar.length
        ? ` on conflict (${conflito.map(ident).join(', ')}) do update set ${atualizar.map((c) => `${ident(c)} = excluded.${ident(c)}`).join(', ')}`
        : ` on conflict (${conflito.map(ident).join(', ')}) do nothing`;
    }
  }
  const r = await devolverAlteradas(db, cat, tabela, url, headers, sql, params);
  return r.status === 200 && !lerPrefer(headers).return ? new Response(null, { status: 201 }) : r;
}

async function executarAtualizacao(db, cat, tabela, url, headers, corpo) {
  const colunasTabela = cat.tabelas[tabela];
  if (!colunasTabela) throw erroPgrst('42P01', `relation "public.${tabela}" does not exist`, 404);
  const params = new Parametros();
  const grupos = agruparParametros(url.searchParams);
  const colunas = Object.keys(corpo || {}).filter((c) => c in colunasTabela);
  if (!colunas.length) return executarLeitura(db, cat, tabela, url, headers, 'GET');
  const json = params.add(JSON.stringify(corpo), 'jsonb');
  const sets = colunas.map((c) => `${ident(c)} = (jsonb_populate_record(null::public.${ident(tabela)}, ${json})).${ident(c)}`);
  const where = filtrosSql('t0', tabela, grupos[''], cat, params);
  const sql = `update public.${ident(tabela)} t0 set ${sets.join(', ')}${where.length ? ` where ${where.join(' and ')}` : ''}`;
  return devolverAlteradas(db, cat, tabela, url, headers, sql, params);
}

async function executarRemocao(db, cat, tabela, url, headers) {
  if (!cat.tabelas[tabela]) throw erroPgrst('42P01', `relation "public.${tabela}" does not exist`, 404);
  const params = new Parametros();
  const grupos = agruparParametros(url.searchParams);
  const where = filtrosSql('t0', tabela, grupos[''], cat, params);
  const sql = `delete from public.${ident(tabela)} t0${where.length ? ` where ${where.join(' and ')}` : ''}`;
  return devolverAlteradas(db, cat, tabela, url, headers, sql, params);
}

async function executarRpc(db, cat, nome, url, corpo) {
  const versoes = cat.funcoes[nome];
  if (!versoes) {
    throw erroPgrst('PGRST202', `Could not find the function public.${nome} in the schema cache`, 404);
  }
  const args = corpo && typeof corpo === 'object' ? corpo : Object.fromEntries(url.searchParams.entries());
  const chaves = Object.keys(args);
  const f = versoes.find((v) => chaves.every((k) => v.args.some((a) => a.nome === k)))
    || versoes[0];
  const params = new Parametros();
  const lista = chaves.map((k) => {
    const a = f.args.find((x) => x.nome === k);
    let valor = args[k];
    if (valor !== null && typeof valor === 'object') valor = JSON.stringify(valor);
    if (Array.isArray(args[k])) valor = `{${args[k].map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(',')}}`;
    return `${ident(k)} => ${params.add(valor, a?.tipo || null)}`;
  });
  const chamada = `public.${ident(nome)}(${lista.join(', ')})`;
  let sql;
  if (f.retorno === 'void') {
    sql = `select ${chamada}, null::jsonb as v`;
  } else if (f.conjunto && f.composto) {
    sql = `select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) as v from ${chamada} r`;
  } else if (f.conjunto) {
    sql = `select coalesce(jsonb_agg(r.v), '[]'::jsonb) as v from ${chamada} as r(v)`;
  } else if (f.composto) {
    sql = `select to_jsonb(r) as v from ${chamada} r`;
  } else {
    sql = `select to_jsonb(${chamada}) as v`;
  }
  const r = await db.query(sql, params.valores);
  const v = r.rows.length ? r.rows[r.rows.length - 1].v : null;
  return resposta(200, v === undefined ? null : v);
}

/**
 * Atende um pedido do supabase-js para /rest/v1/...
 * `aoAlterar` é chamado depois de toda escrita que deu certo (é o gancho
 * para gravar o cofre no disco).
 */
export async function atenderRest(db, cat, url, init, aoAlterar) {
  const metodo = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});
  const caminho = url.pathname;
  let corpo = null;
  if (init.body) {
    try { corpo = JSON.parse(init.body); } catch (_) { corpo = null; }
  }
  try {
    if (caminho.startsWith('/rest/v1/rpc/')) {
      const nome = decodeURIComponent(caminho.slice('/rest/v1/rpc/'.length));
      const r = await executarRpc(db, cat, nome, url, corpo);
      if (aoAlterar) aoAlterar();
      return r;
    }
    const tabela = tabelaDaUrl(caminho);
    if (metodo === 'GET' || metodo === 'HEAD') return await executarLeitura(db, cat, tabela, url, headers, metodo);
    let r;
    if (metodo === 'POST') r = await executarInsercao(db, cat, tabela, url, headers, corpo);
    else if (metodo === 'PATCH') r = await executarAtualizacao(db, cat, tabela, url, headers, corpo);
    else if (metodo === 'DELETE') r = await executarRemocao(db, cat, tabela, url, headers);
    else throw erroPgrst('PGRST117', `Método não suportado: ${metodo}`, 405);
    if (aoAlterar) aoAlterar();
    return r;
  } catch (e) {
    if (typeof console !== 'undefined') console.warn('[Cofre] consulta recusada:', metodo, caminho, e?.message);
    return respostaDeErro(e);
  }
}
