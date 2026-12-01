// ─── O banco do Cofre ───────────────────────────────────────────────────
//
// Um Postgres de verdade (PGlite: o mesmo Postgres, compilado para rodar
// dentro do programa), com o MESMO esquema do Dr.Sig na nuvem — as mesmas
// tabelas, as mesmas funções da Busca. Ele vive na memória enquanto o cofre
// está aberto; no disco fica só o arquivo trancado (ver cripto.js).
//
// O arquivo guarda as LINHAS das tabelas (não o formato interno do
// Postgres). Assim, um cofre criado hoje abre numa versão futura do
// programa mesmo que o esquema ganhe colunas novas: as tabelas são criadas
// do zero com o esquema novo e as linhas entram por cima.

import { PREPARO_SQL, AJUSTES_SQL } from './preparo';
import { ESQUEMA_SQL, MIGRATION_MAIS_RECENTE } from './esquema';

const FORMATO_DADOS = 1;

// Tabelas que existem no esquema mas só servem à operação da nuvem
// (pagamentos do Mercado Pago, painel de operação, IA). Não são criadas
// nem gravadas de forma diferente — só não entram no arquivo, porque no
// Cofre estão sempre vazias.
const SO_NA_NUVEM = new Set([
  'mercadopago_eventos_processados', 'op_backlog', 'op_eventos', 'op_feedbacks',
  'op_funil', 'op_incidentes', 'op_rodadas', 'isencoes_autocadastro', 'convites_cortesia',
  'recargas_creditos', 'pagamentos_nao_identificados',
]);

// O motor é carregado por cofre/web/carregar-banco.js, ao lado do app.
async function obterPglite() {
  const g = typeof globalThis !== 'undefined' ? globalThis : window;
  if (g.__PGLITE__) return g.__PGLITE__;
  if (typeof window === 'undefined') throw new Error('O motor do banco não foi carregado.');
  return new Promise((resolver, rejeitar) => {
    const t = setTimeout(() => rejeitar(new Error('O motor do banco não carregou. Feche e abra o programa de novo.')), 30000);
    window.addEventListener('pglite-pronto', () => { clearTimeout(t); resolver(window.__PGLITE__); }, { once: true });
  });
}

/** Cria um banco vazio, na memória, já com o esquema do Dr.Sig. */
export async function criarBancoVazio() {
  const { PGlite, unaccent, pgcrypto } = await obterPglite();
  const db = await PGlite.create({ extensions: { unaccent, pgcrypto } });
  await db.exec(`set timezone = 'UTC';`);
  await db.exec(PREPARO_SQL);
  await db.exec(ESQUEMA_SQL);
  await db.exec(AJUSTES_SQL);
  // O esquema do pg_dump zera o search_path da sessão; volta ao normal.
  await db.exec(`set search_path = public, extensions; set timezone = 'UTC'; set check_function_bodies = true;`);
  return db;
}

async function tabelasDoUsuario(db) {
  const r = await db.query(`
    select n.nspname as esquema, c.relname as tabela
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and (n.nspname = 'public' or (n.nspname = 'auth' and c.relname = 'users'))
    order by 1, 2
  `);
  return r.rows.filter((t) => !SO_NA_NUVEM.has(t.tabela));
}

/** Banco → objeto com todas as linhas (é isso que vai, trancado, para o disco). */
export async function exportarLinhas(db) {
  const tabelas = await tabelasDoUsuario(db);
  const saida = {};
  for (const { esquema, tabela } of tabelas) {
    const r = await db.query(
      `select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) as linhas from "${esquema}"."${tabela}" t`,
    );
    const linhas = r.rows[0].linhas;
    if (linhas.length) saida[`${esquema}.${tabela}`] = linhas;
  }
  return {
    formato: FORMATO_DADOS,
    esquema: MIGRATION_MAIS_RECENTE,
    gravado_em: new Date().toISOString(),
    tabelas: saida,
  };
}

async function colunasDe(db, esquema, tabela) {
  const r = await db.query(`
    select a.attname as coluna
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = $1 and c.relname = $2 and a.attnum > 0 and not a.attisdropped
      and a.attgenerated = ''
  `, [esquema, tabela]);
  return new Set(r.rows.map((x) => x.coluna));
}

/** Põe as linhas de volta num banco recém-criado. */
export async function importarLinhas(db, pacote) {
  const tabelas = pacote?.tabelas || {};
  await db.exec(`set session_replication_role = replica;`); // sem gatilhos nem checagem de FK durante a carga
  try {
    for (const [nomeCompleto, linhas] of Object.entries(tabelas)) {
      if (!Array.isArray(linhas) || !linhas.length) continue;
      const [esquema, tabela] = nomeCompleto.split('.');
      const existentes = await colunasDe(db, esquema, tabela);
      if (!existentes.size) continue; // tabela que deixou de existir
      const chaves = [...new Set(linhas.flatMap((l) => Object.keys(l)))].filter((c) => existentes.has(c));
      if (!chaves.length) continue;
      const lista = chaves.map((c) => `"${c}"`).join(', ');
      // Em blocos, para não montar um texto gigante de uma vez.
      for (let i = 0; i < linhas.length; i += 500) {
        const bloco = linhas.slice(i, i + 500);
        await db.query(
          `insert into "${esquema}"."${tabela}" (${lista})
           select ${lista} from jsonb_populate_recordset(null::"${esquema}"."${tabela}", $1::jsonb)
           on conflict do nothing`,
          [JSON.stringify(bloco)],
        );
      }
    }
  } finally {
    await db.exec(`set session_replication_role = origin;`);
  }
  // Contadores automáticos (colunas serial) voltam a partir do maior id.
  const seqs = await db.query(`
    select s.relname as seq, t.relname as tabela, a.attname as coluna
    from pg_class s
    join pg_depend d on d.objid = s.oid and d.deptype in ('a', 'i')
    join pg_class t on t.oid = d.refobjid
    join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
    join pg_namespace n on n.oid = s.relnamespace
    where s.relkind = 'S' and n.nspname = 'public'
  `);
  for (const { seq, tabela, coluna } of seqs.rows) {
    await db.query(`select setval('public."${seq}"', greatest(coalesce((select max("${coluna}") from public."${tabela}"), 0), 1))`);
  }
}

export async function lerMeta(db, chave) {
  const r = await db.query(`select valor from public.cofre_meta where chave = $1`, [chave]);
  return r.rows.length ? r.rows[0].valor : null;
}

export async function gravarMeta(db, chave, valor) {
  await db.query(
    `insert into public.cofre_meta (chave, valor) values ($1, $2::jsonb)
     on conflict (chave) do update set valor = excluded.valor`,
    [chave, JSON.stringify(valor)],
  );
}

/**
 * Prepara a pessoa dona de um cofre novo: o "usuário" (só existe para as
 * funções que perguntam auth.uid()) e o perfil, já com a versão completa
 * liberada — no Cofre não há cobrança pela internet.
 */
export async function criarDona(db, { id, nome, email }) {
  // O e-mail do perfil é o que aparece nos recibos: fica vazio se a pessoa
  // não informou (o "usuário" interno precisa de um, mas não aparece).
  const perfilEmail = email && email !== 'cofre@drsig.local' ? email : null;
  await gravarMeta(db, 'usuario_id', id);
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)`,
    [id, email, JSON.stringify({ nome })]);
  await db.query(`
    insert into public.profiles (id, nome, email, assinatura_status, assinatura_versao)
    values ($1, $2, $3, 'ativa', 'completa')
    on conflict (id) do nothing`, [id, nome || '', perfilEmail]);
}

/** Ajusta o perfil para o uso no Cofre (vale também para dados importados). */
export async function ajustarPerfilParaCofre(db, id) {
  await db.query(`
    update public.profiles
       set assinatura_status = 'ativa',
           assinatura_versao = 'completa',
           assinatura_expira_em = null,
           conta_demonstracao = false,
           expo_push_token = null,
           avatar_url = case when avatar_url like 'data:%' then avatar_url else null end,
           capa_url = case when capa_url like 'data:%' then capa_url else null end
     where id = $1`, [id]);
}
