-- Busca própria do Dr.Sig, sem IA (30/11/2026, pedido do Paulo).
--
-- Tudo acontece aqui dentro do banco: nenhuma anotação sai do sistema e
-- nenhuma busca custa crédito. É a busca de texto do próprio Postgres,
-- configurada para o português:
--
--   • sem acento: "angustia" acha "angústia", e vice-versa;
--   • pelo radical: "chorou" acha "choro", "chorando", "chorava";
--   • expressão exata ("medo de morrer"), alternativas (mãe OU pai),
--     exclusão (-sonho), começo de palavra (transf*) e proximidade
--     (mãe perto de culpa = até N palavras de distância, em qualquer ordem).
--
-- Quem monta a pergunta é o app (src/services/buscaPropria.js), como uma
-- árvore em JSON: {t:'termo', v:'texto'} | {t:'e'|'ou', n:[...]} |
-- {t:'nao', n:{...}} | {t:'perto', a:{...}, b:{...}, d:N}. Os temas
-- (luto, sonhos, angústia...) são só árvores 'ou' com muitas palavras.
--
-- Segurança: as quatro funções de consulta são SECURITY DEFINER, e TODA
-- consulta dentro delas passa por `join patients p ... where p.user_id =
-- auth.uid()` — só volta o que é de quem está logado. Por que não deixar a
-- RLS fazer isso (SECURITY INVOKER)? Porque com RLS o Postgres se recusa a
-- usar o índice de texto: o operador @@ não é "leakproof", então ele lê a
-- tabela inteira, registro por registro. Testado: com RLS, varredura
-- completa; assim, índice GIN. Quem não está logado (anon) não tem EXECUTE.
--
-- Índice: a tabela records_busca, ao lado de records, mantida por gatilho
-- a cada registro novo ou editado. Se busca_texto_limpo, busca_documento ou
-- busca_palavras mudarem, a migração que mudar tem que recalcular a tabela.

create extension if not exists unaccent with schema extensions;

-- ─── Configurações de texto ─────────────────────────────────────────────
-- pt_busca: tira acento e reduz ao radical (para achar).
-- pt_palavras: tira só as palavras vazias (de, que, para...), mantém a
-- palavra como foi escrita, em minúsculas (para mostrar contagens).
do $$
begin
  if not exists (select 1 from pg_ts_config where cfgname = 'pt_busca' and cfgnamespace = 'public'::regnamespace) then
    create text search configuration public.pt_busca (copy = pg_catalog.portuguese);
  end if;
  if not exists (select 1 from pg_ts_dict where dictname = 'pt_vazias' and dictnamespace = 'public'::regnamespace) then
    create text search dictionary public.pt_vazias (template = pg_catalog.simple, stopwords = portuguese, accept = false);
  end if;
  if not exists (select 1 from pg_ts_config where cfgname = 'pt_palavras' and cfgnamespace = 'public'::regnamespace) then
    create text search configuration public.pt_palavras (copy = pg_catalog.simple);
  end if;
end $$;

alter text search configuration public.pt_busca
  alter mapping for asciiword, asciihword, hword_asciipart, word, hword, hword_part
  with extensions.unaccent, pg_catalog.portuguese_stem;

alter text search configuration public.pt_palavras
  alter mapping for asciiword, asciihword, hword_asciipart, word, hword, hword_part
  with public.pt_vazias, pg_catalog.simple;
alter text search configuration public.pt_palavras
  drop mapping if exists for email, url, url_path, host, file, sfloat, float, int, uint,
    version, numword, numhword, hword_numpart;

-- ─── Texto limpo de um registro ─────────────────────────────────────────
-- Tira: a introdução automática que o Novo registro põe na primeira linha
-- ("Registro do tipo sessão clínica, referente ao analisante FULANO...") —
-- senão toda busca por "sessão", "analisante" ou pelo nome acharia tudo —,
-- as marcas de HTML do editor antigo, as entidades (&nbsp;...) e as marcas
-- de markdown que registros antigos guardaram como texto (**, __, ~~).
create or replace function public.busca_texto_limpo(p_conteudo text)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select regexp_replace(
    replace(replace(replace(replace(replace(replace(replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(coalesce(p_conteudo, ''), '^\s*Registro do tipo [^\n]*', ''),
            '<\s*(br|/p|/div|/li|/h[1-6])[^>]*>', E'\n', 'gi'),
          '<[^>]*>', ' ', 'g'),
        '(\*\*|__|~~)', '', 'g'),
      '&nbsp;', ' '), '&amp;', '&'), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&apos;', ''''),
    '[ \t]+', ' ', 'g')
$$;

-- O "documento" de busca: título pesa mais (A) que o texto (B).
create or replace function public.busca_documento(p_titulo text, p_conteudo text)
returns tsvector
language sql immutable parallel safe
set search_path = ''
as $$
  select setweight(to_tsvector('public.pt_busca'::regconfig, coalesce(p_titulo, '')), 'A')
      || setweight(to_tsvector('public.pt_busca'::regconfig, public.busca_texto_limpo(p_conteudo)), 'B')
$$;

-- Palavras como foram escritas (para "mais frequentes" e "aparece junto").
create or replace function public.busca_palavras(p_titulo text, p_conteudo text)
returns tsvector
language sql immutable parallel safe
set search_path = ''
as $$
  select to_tsvector('public.pt_palavras'::regconfig,
    coalesce(p_titulo, '') || E'\n' || public.busca_texto_limpo(p_conteudo))
$$;

-- Tipo do registro como o app mostra: sessao (inclui transcritas), estudo, outro.
create or replace function public.busca_tipo(p_type text, p_category text)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case
    when p_type = 'transcricao' then 'sessao'
    when p_category in ('sessao', 'estudo', 'outro') then p_category
    when p_type in ('sessao', 'estudo', 'outro') then p_type
    else 'outro'
  end
$$;

-- O dia de um registro. Registro de sessão grava só a data escolhida
-- ("2026-03-01"), que o banco guarda como meia-noite em UTC — convertida
-- para Brasília, cairia no dia anterior. Meia-noite UTC em ponto = data
-- pura; qualquer outra hora = momento real, lido no horário de Brasília.
create or replace function public.busca_dia(p_data timestamptz)
returns date
language sql immutable parallel safe
set search_path = ''
as $$
  select case
    when p_data is null then null
    when (p_data at time zone 'UTC')::time = time '00:00' then (p_data at time zone 'UTC')::date
    else (p_data at time zone 'America/Sao_Paulo')::date
  end
$$;

-- ─── O índice: uma tabela ao lado de records ───────────────────────────
-- Guarda, para cada registro, o "documento" de busca (radicais) e as
-- palavras (para contagens). Fica numa tabela à parte, e não numa coluna de
-- records, para o select('*') do app não trazer isso junto. Ninguém lê
-- esta tabela diretamente (sem política de RLS = ninguém): só as funções
-- de busca abaixo, que filtram pelo dono.
create table if not exists public.records_busca (
  record_id uuid primary key references public.records(id) on delete cascade,
  doc tsvector not null,
  palavras tsvector not null
);
create index if not exists records_busca_doc_idx on public.records_busca using gin (doc);

alter table public.records_busca enable row level security;
revoke all on public.records_busca from public, anon, authenticated;
grant all on public.records_busca to service_role;

create or replace function public.records_busca_atualizar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.records_busca (record_id, doc, palavras)
  values (new.id, public.busca_documento(new.title, new.content), public.busca_palavras(new.title, new.content))
  on conflict (record_id) do update
    set doc = excluded.doc, palavras = excluded.palavras;
  return null;
end;
$$;
revoke execute on function public.records_busca_atualizar() from public, anon, authenticated;

drop trigger if exists records_busca_atualizar on public.records;
create trigger records_busca_atualizar
  after insert or update of title, content on public.records
  for each row execute function public.records_busca_atualizar();

-- Todos os registros que já existem.
insert into public.records_busca (record_id, doc, palavras)
select r.id, public.busca_documento(r.title, r.content), public.busca_palavras(r.title, r.content)
from public.records r
on conflict (record_id) do update set doc = excluded.doc, palavras = excluded.palavras;

-- ─── A pergunta: árvore JSON → tsquery ──────────────────────────────────
create or replace function public.busca_consulta(p_arvore jsonb, p_nivel int default 0)
returns tsquery
language plpgsql stable parallel safe
set search_path = ''
as $$
declare
  v_tipo text := p_arvore->>'t';
  v_texto text;
  v_acc tsquery;
  v_sub tsquery;
  v_a tsquery;
  v_b tsquery;
  v_dist int;
  v_filho jsonb;
  k int;
begin
  if p_arvore is null or jsonb_typeof(p_arvore) <> 'object' then
    return null;
  end if;
  if p_nivel > 8 then
    raise exception 'Busca complexa demais.';
  end if;

  if v_tipo = 'termo' then
    v_texto := left(trim(coalesce(p_arvore->>'v', '')), 200);
    if v_texto = '' then return null; end if;
    -- "transf*": começo de palavra. Só letras e números entram no prefixo.
    if right(v_texto, 1) = '*' and position(' ' in v_texto) = 0 then
      v_texto := regexp_replace(v_texto, '[^[:alnum:]]', '', 'g');
      if char_length(v_texto) < 2 then return null; end if;
      return to_tsquery('public.pt_busca'::regconfig, quote_literal(v_texto) || ':*');
    end if;
    return phraseto_tsquery('public.pt_busca'::regconfig, v_texto);

  elsif v_tipo in ('e', 'ou') then
    if jsonb_typeof(p_arvore->'n') <> 'array' or jsonb_array_length(p_arvore->'n') > 300 then
      return null;
    end if;
    for v_filho in select value from jsonb_array_elements(p_arvore->'n') loop
      v_sub := public.busca_consulta(v_filho, p_nivel + 1);
      continue when v_sub is null or numnode(v_sub) = 0;
      if v_acc is null then
        v_acc := v_sub;
      elsif v_tipo = 'e' then
        v_acc := v_acc && v_sub;
      else
        v_acc := v_acc || v_sub;
      end if;
    end loop;
    return v_acc;

  elsif v_tipo = 'nao' then
    v_sub := public.busca_consulta(p_arvore->'n', p_nivel + 1);
    if v_sub is null or numnode(v_sub) = 0 then return null; end if;
    return !! v_sub;

  elsif v_tipo = 'perto' then
    v_a := public.busca_consulta(p_arvore->'a', p_nivel + 1);
    v_b := public.busca_consulta(p_arvore->'b', p_nivel + 1);
    if v_a is null or numnode(v_a) = 0 then return v_b; end if;
    if v_b is null or numnode(v_b) = 0 then return v_a; end if;
    v_dist := greatest(1, least(coalesce((p_arvore->>'d')::int, 8), 20));
    for k in 1..v_dist loop
      v_sub := tsquery_phrase(v_a, v_b, k) || tsquery_phrase(v_b, v_a, k);
      v_acc := case when v_acc is null then v_sub else v_acc || v_sub end;
    end loop;
    return v_acc;
  end if;

  return null;
end;
$$;

-- ─── Resultados ─────────────────────────────────────────────────────────
-- Trechos marcados com ⟦ ⟧ em volta de cada palavra achada; o app troca
-- pelas cores. p_ordem: 'relevancia' | 'recentes' | 'antigos'.
create or replace function public.buscar_registros(
  p_arvore jsonb,
  p_pacientes uuid[] default null,
  p_de date default null,
  p_ate date default null,
  p_tipos text[] default null,
  p_ordem text default 'relevancia',
  p_limite int default 30,
  p_deslocamento int default 0
)
returns table (
  id uuid,
  patient_id uuid,
  paciente text,
  data timestamptz,
  dia date,
  titulo text,
  titulo_marcado text,
  tipo text,
  autor text,
  trechos text,
  relevancia real,
  total bigint
)
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_q tsquery := public.busca_consulta(p_arvore);
begin
  if v_q is null or numnode(v_q) = 0 then
    return;
  end if;

  return query
  with achados as (
    select r.id, r.patient_id, p.nome as paciente, r.date, r.title, r.content, r.author,
           public.busca_tipo(r.type, r.category) as tipo,
           ts_rank(b.doc, v_q, 1) as relevancia
    from public.records r
    join public.records_busca b on b.record_id = r.id
    join public.patients p on p.id = r.patient_id
    where p.user_id = auth.uid()
      and b.doc @@ v_q
      and (p_pacientes is null or cardinality(p_pacientes) = 0 or r.patient_id = any(p_pacientes))
      and (p_de is null or public.busca_dia(r.date) >= p_de)
      and (p_ate is null or public.busca_dia(r.date) <= p_ate)
      and (p_tipos is null or cardinality(p_tipos) = 0 or public.busca_tipo(r.type, r.category) = any(p_tipos))
  ),
  pagina as (
    select a.*, count(*) over () as total
    from achados a
    order by
      case when p_ordem = 'antigos' then a.date end asc nulls last,
      case when p_ordem = 'recentes' then a.date end desc nulls last,
      case when p_ordem not in ('antigos', 'recentes') then a.relevancia end desc,
      a.date desc nulls last
    limit greatest(1, least(coalesce(p_limite, 30), 100))
    offset greatest(0, coalesce(p_deslocamento, 0))
  )
  select pg.id, pg.patient_id, pg.paciente, pg.date, public.busca_dia(pg.date), pg.title,
         ts_headline('public.pt_busca'::regconfig, coalesce(pg.title, ''), v_q,
           'HighlightAll=true, StartSel="⟦", StopSel="⟧"'),
         pg.tipo, pg.author,
         ts_headline('public.pt_busca'::regconfig, public.busca_texto_limpo(pg.content), v_q,
           'MaxFragments=3, MaxWords=32, MinWords=14, ShortWord=2, StartSel="⟦", StopSel="⟧", FragmentDelimiter=" … "'),
         pg.relevancia, pg.total
  from pagina pg
  order by
    case when p_ordem = 'antigos' then pg.date end asc nulls last,
    case when p_ordem = 'recentes' then pg.date end desc nulls last,
    case when p_ordem not in ('antigos', 'recentes') then pg.relevancia end desc,
    pg.date desc nulls last;
end;
$$;

-- ─── Um registro inteiro, com as palavras da busca marcadas ────────────
-- Para abrir o registro a partir de um resultado e ver, no texto todo, onde
-- a busca achou. Marca com <mark> no próprio conteúdo (as marcas do editor
-- passam intactas: o leitor de texto do Postgres as trata como "tag").
create or replace function public.busca_marcar_registro(p_record_id uuid, p_arvore jsonb)
returns text
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_q tsquery := public.busca_consulta(p_arvore);
  v_conteudo text;
begin
  select r.content into v_conteudo
  from public.records r
  join public.patients p on p.id = r.patient_id
  where r.id = p_record_id and p.user_id = auth.uid();

  if v_conteudo is null then
    return null;
  end if;
  if v_q is null or numnode(v_q) = 0 then
    return v_conteudo;
  end if;
  return ts_headline('public.pt_busca'::regconfig, v_conteudo, v_q,
    'HighlightAll=true, StartSel="<mark>", StopSel="</mark>"');
end;
$$;

-- ─── Panorama de uma busca ──────────────────────────────────────────────
-- Quantos registros, em quantos clientes, por cliente, por mês, e as
-- palavras que mais aparecem JUNTO nos registros achados (dos 600 mais
-- recentes, para responder rápido mesmo em consultório grande).
create or replace function public.busca_panorama(
  p_arvore jsonb,
  p_pacientes uuid[] default null,
  p_de date default null,
  p_ate date default null,
  p_tipos text[] default null
)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_q tsquery := public.busca_consulta(p_arvore);
  v_ids uuid[];
  v_res jsonb;
  v_junto jsonb;
begin
  if v_q is null or numnode(v_q) = 0 then
    return jsonb_build_object('total', 0, 'clientes', 0, 'por_cliente', '[]'::jsonb,
      'por_mes', '[]'::jsonb, 'junto', '[]'::jsonb, 'vazia', true);
  end if;

  with achados as materialized (
    select r.id, r.patient_id, p.nome as paciente, r.date
    from public.records r
    join public.records_busca b on b.record_id = r.id
    join public.patients p on p.id = r.patient_id
    where p.user_id = auth.uid()
      and b.doc @@ v_q
      and (p_pacientes is null or cardinality(p_pacientes) = 0 or r.patient_id = any(p_pacientes))
      and (p_de is null or public.busca_dia(r.date) >= p_de)
      and (p_ate is null or public.busca_dia(r.date) <= p_ate)
      and (p_tipos is null or cardinality(p_tipos) = 0 or public.busca_tipo(r.type, r.category) = any(p_tipos))
  )
  select jsonb_build_object(
    'total', (select count(*) from achados),
    'clientes', (select count(distinct a.patient_id) from achados a),
    'por_cliente', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.patient_id, 'nome', x.paciente, 'qtd', x.qtd,
                                          'primeira', x.primeira, 'ultima', x.ultima)
                       order by x.qtd desc, x.paciente)
      from (select a.patient_id, a.paciente, count(*) as qtd, min(a.date) as primeira, max(a.date) as ultima
            from achados a group by a.patient_id, a.paciente) x), '[]'::jsonb),
    'por_mes', coalesce((
      select jsonb_agg(jsonb_build_object('mes', x.mes, 'qtd', x.qtd) order by x.mes)
      from (select to_char(public.busca_dia(a.date), 'YYYY-MM') as mes, count(*) as qtd
            from achados a where a.date is not null group by 1) x), '[]'::jsonb),
    'ids', (select array_agg(y.id) from (select a.id from achados a order by a.date desc nulls last limit 600) y)
  ) into v_res;

  select array_agg(x::uuid) into v_ids from jsonb_array_elements_text(coalesce(v_res->'ids', '[]'::jsonb)) x;

  if v_ids is not null then
    select coalesce(jsonb_agg(jsonb_build_object('palavra', s.word, 'registros', s.ndoc, 'vezes', s.nentry)
                              order by s.ndoc desc, s.nentry desc), '[]'::jsonb)
    into v_junto
    from (
      select word, ndoc, nentry
      from ts_stat(format(
        'select b.palavras from public.records_busca b where b.record_id = any(%L::uuid[])',
        v_ids))
      where char_length(word) > 3 and word !~ '^[0-9]'
      order by ndoc desc, nentry desc
      limit 120
    ) s;
  end if;

  return (v_res - 'ids') || jsonb_build_object('junto', coalesce(v_junto, '[]'::jsonb), 'vazia', false);
end;
$$;

-- ─── Palavras de um cliente (ou do consultório) ────────────────────────
-- frequentes: as que mais aparecem nos registros escolhidos.
-- marcantes: as que aparecem bem mais ali do que no resto do consultório
-- (proporção de registros com a palavra, aqui ÷ no consultório inteiro).
create or replace function public.busca_palavras_cliente(
  p_pacientes uuid[] default null,
  p_de date default null,
  p_ate date default null,
  p_tipos text[] default null
)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_todos uuid[];
  v_n int;
  v_n_todos int;
  v_freq jsonb;
  v_marc jsonb;
begin
  select array_agg(x.id), count(*) into v_ids, v_n
  from (
    select r.id
    from public.records r
    join public.patients p on p.id = r.patient_id
    where p.user_id = auth.uid()
      and (p_pacientes is null or cardinality(p_pacientes) = 0 or r.patient_id = any(p_pacientes))
      and (p_de is null or public.busca_dia(r.date) >= p_de)
      and (p_ate is null or public.busca_dia(r.date) <= p_ate)
      and (p_tipos is null or cardinality(p_tipos) = 0 or public.busca_tipo(r.type, r.category) = any(p_tipos))
    order by r.date desc nulls last
    limit 1500
  ) x;

  if v_ids is null then
    return jsonb_build_object('registros', 0, 'frequentes', '[]'::jsonb, 'marcantes', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('palavra', f.word, 'registros', f.ndoc, 'vezes', f.nentry)
                            order by f.nentry desc, f.ndoc desc), '[]'::jsonb)
  into v_freq
  from (
    select word, ndoc, nentry
    from ts_stat(format('select b.palavras from public.records_busca b where b.record_id = any(%L::uuid[])', v_ids))
    where char_length(word) > 3 and word !~ '^[0-9]'
    order by nentry desc, ndoc desc
    limit 400
  ) f;

  -- Comparação com o consultório: só faz sentido se a escolha for um
  -- pedaço dele (alguns clientes), não ele todo.
  if p_pacientes is not null and cardinality(p_pacientes) > 0 then
    select array_agg(x.id), count(*) into v_todos, v_n_todos
    from (
      select r.id from public.records r
      join public.patients p on p.id = r.patient_id
      where p.user_id = auth.uid() and not (r.patient_id = any(p_pacientes))
      order by r.date desc nulls last
      limit 4000
    ) x;

    if v_todos is not null and v_n_todos >= 10 then
      select coalesce(jsonb_agg(jsonb_build_object('palavra', m.word, 'registros', m.ndoc, 'vezes', m.nentry,
                                                   'forca', round(m.forca::numeric, 1))
                                order by m.forca desc, m.ndoc desc), '[]'::jsonb)
      into v_marc
      from (
        select f.word, f.ndoc, f.nentry,
               ((f.ndoc::float / v_n) / ((coalesce(o.ndoc, 0) + 1)::float / (v_n_todos + 1))) as forca
        from (select (e->>'palavra') as word, (e->>'registros')::int as ndoc, (e->>'vezes')::int as nentry
              from jsonb_array_elements(v_freq) e) f
        left join ts_stat(format('select b.palavras from public.records_busca b where b.record_id = any(%L::uuid[])', v_todos)) o
          on o.word = f.word
        where f.ndoc >= greatest(2, ceil(v_n * 0.03))
        order by forca desc, f.ndoc desc
        limit 80
      ) m
      where m.forca >= 2;
    end if;
  end if;

  return jsonb_build_object('registros', v_n,
    'frequentes', coalesce((select jsonb_agg(t.e order by t.i)
                            from jsonb_array_elements(v_freq) with ordinality t(e, i) where t.i <= 150), '[]'::jsonb),
    'marcantes', coalesce(v_marc, '[]'::jsonb));
end;
$$;

-- ─── Mapa de temas ──────────────────────────────────────────────────────
-- Para cada tema (árvore), quantos registros, em quantos clientes e em que
-- meses aparece. p_temas: [{id, arvore}], até 60 temas.
create or replace function public.busca_mapa_temas(
  p_temas jsonb,
  p_pacientes uuid[] default null,
  p_de date default null,
  p_ate date default null,
  p_tipos text[] default null
)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_tema jsonb;
  v_q tsquery;
  v_item jsonb;
  v_res jsonb := '[]'::jsonb;
  v_total int;
begin
  if jsonb_typeof(p_temas) <> 'array' or jsonb_array_length(p_temas) > 60 then
    raise exception 'Temas inválidos.';
  end if;

  select count(*) into v_total
  from public.records r
  join public.patients p on p.id = r.patient_id
  where p.user_id = auth.uid()
    and (p_pacientes is null or cardinality(p_pacientes) = 0 or r.patient_id = any(p_pacientes))
    and (p_de is null or public.busca_dia(r.date) >= p_de)
    and (p_ate is null or public.busca_dia(r.date) <= p_ate)
    and (p_tipos is null or cardinality(p_tipos) = 0 or public.busca_tipo(r.type, r.category) = any(p_tipos));

  for v_tema in select value from jsonb_array_elements(p_temas) loop
    v_q := public.busca_consulta(v_tema->'arvore');
    continue when v_q is null or numnode(v_q) = 0;

    with achados as materialized (
      select r.patient_id, to_char(public.busca_dia(r.date), 'YYYY-MM') as mes
      from public.records r
      join public.records_busca b on b.record_id = r.id
      join public.patients p on p.id = r.patient_id
      where p.user_id = auth.uid()
        and b.doc @@ v_q
        and (p_pacientes is null or cardinality(p_pacientes) = 0 or r.patient_id = any(p_pacientes))
        and (p_de is null or public.busca_dia(r.date) >= p_de)
        and (p_ate is null or public.busca_dia(r.date) <= p_ate)
        and (p_tipos is null or cardinality(p_tipos) = 0 or public.busca_tipo(r.type, r.category) = any(p_tipos))
    )
    select jsonb_build_object(
      'id', v_tema->>'id',
      'registros', (select count(*) from achados),
      'clientes', (select count(distinct a.patient_id) from achados a),
      'por_mes', coalesce((select jsonb_object_agg(x.mes, x.qtd)
                           from (select a.mes, count(*) as qtd from achados a
                                 where a.mes is not null group by a.mes) x), '{}'::jsonb)
    ) into v_item;

    v_res := v_res || jsonb_build_array(v_item);
  end loop;

  return jsonb_build_object('registros', v_total, 'temas', v_res);
end;
$$;

-- ─── Meus temas ─────────────────────────────────────────────────────────
-- Temas que a própria analista cria (nome + palavras e expressões), e as
-- mudanças dela nos temas do dicionário que vem com o app
-- (src/constants/temasBusca.js):
--   • base_id nulo  → tema criado por ela;
--   • base_id = id de um tema do dicionário → a versão dela daquele tema
--     (outro nome, outras palavras), ou o tema escondido (oculto = true).
--     Apagar a linha devolve o tema original.
create table if not exists public.busca_temas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  base_id text check (base_id is null or char_length(base_id) between 1 and 40),
  oculto boolean not null default false,
  nome text not null check (char_length(trim(nome)) between 1 and 60),
  termos text[] not null check (cardinality(termos) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint busca_temas_tem_termos check (oculto or cardinality(termos) >= 1),
  constraint busca_temas_so_dicionario_esconde check (not oculto or base_id is not null)
);
create unique index if not exists busca_temas_base_unica
  on public.busca_temas(user_id, base_id) where base_id is not null;
create index if not exists busca_temas_user_id_idx on public.busca_temas(user_id);

alter table public.busca_temas enable row level security;

drop policy if exists "busca_temas_select_own" on public.busca_temas;
create policy "busca_temas_select_own" on public.busca_temas
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "busca_temas_insert_own" on public.busca_temas;
create policy "busca_temas_insert_own" on public.busca_temas
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "busca_temas_update_own" on public.busca_temas;
create policy "busca_temas_update_own" on public.busca_temas
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "busca_temas_delete_own" on public.busca_temas;
create policy "busca_temas_delete_own" on public.busca_temas
  for delete to authenticated using (user_id = auth.uid());

-- Conta de demonstração: lê, não escreve (mesmo padrão da 0097).
drop policy if exists "demo_sem_insert" on public.busca_temas;
create policy "demo_sem_insert" on public.busca_temas as restrictive
  for insert to authenticated with check (not public.eh_conta_demonstracao());
drop policy if exists "demo_sem_update" on public.busca_temas;
create policy "demo_sem_update" on public.busca_temas as restrictive
  for update to authenticated using (not public.eh_conta_demonstracao());
drop policy if exists "demo_sem_delete" on public.busca_temas;
create policy "demo_sem_delete" on public.busca_temas as restrictive
  for delete to authenticated using (not public.eh_conta_demonstracao());

revoke all on public.busca_temas from anon;
grant select, insert, update, delete on public.busca_temas to authenticated;

-- ─── Palavras ignoradas ─────────────────────────────────────────────────
-- Palavras que a analista tirou das listas de "mais frequentes", "o que
-- marca" e "aparece junto" (ex.: um nome próprio, um cacoete de escrita).
-- Só esconde da lista: a busca por elas continua funcionando.
create table if not exists public.busca_palavras_ignoradas (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  palavra text not null check (char_length(palavra) between 1 and 60),
  created_at timestamptz not null default now(),
  primary key (user_id, palavra)
);

alter table public.busca_palavras_ignoradas enable row level security;

drop policy if exists "busca_ignoradas_select_own" on public.busca_palavras_ignoradas;
create policy "busca_ignoradas_select_own" on public.busca_palavras_ignoradas
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "busca_ignoradas_insert_own" on public.busca_palavras_ignoradas;
create policy "busca_ignoradas_insert_own" on public.busca_palavras_ignoradas
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "busca_ignoradas_delete_own" on public.busca_palavras_ignoradas;
create policy "busca_ignoradas_delete_own" on public.busca_palavras_ignoradas
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "demo_sem_insert" on public.busca_palavras_ignoradas;
create policy "demo_sem_insert" on public.busca_palavras_ignoradas as restrictive
  for insert to authenticated with check (not public.eh_conta_demonstracao());
drop policy if exists "demo_sem_delete" on public.busca_palavras_ignoradas;
create policy "demo_sem_delete" on public.busca_palavras_ignoradas as restrictive
  for delete to authenticated using (not public.eh_conta_demonstracao());

revoke all on public.busca_palavras_ignoradas from anon;
grant select, insert, delete on public.busca_palavras_ignoradas to authenticated;

-- ─── Quem pode chamar ───────────────────────────────────────────────────
-- Só quem está logado (padrão da 0102: revoga de PUBLIC e devolve).
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.busca_texto_limpo(text)',
    'public.busca_documento(text, text)',
    'public.busca_palavras(text, text)',
    'public.busca_tipo(text, text)',
    'public.busca_dia(timestamptz)',
    'public.busca_consulta(jsonb, int)',
    'public.buscar_registros(jsonb, uuid[], date, date, text[], text, int, int)',
    'public.busca_marcar_registro(uuid, jsonb)',
    'public.busca_panorama(jsonb, uuid[], date, date, text[])',
    'public.busca_palavras_cliente(uuid[], date, date, text[])',
    'public.busca_mapa_temas(jsonb, uuid[], date, date, text[])'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
