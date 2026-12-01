// SQL que o Cofre roda antes do esquema do Dr.Sig: o mínimo do "mundo
// Supabase" que as tabelas e funções do app esperam encontrar.
//
// Na nuvem, auth.uid() vem do login. No Cofre só existe uma pessoa, e o id
// dela fica gravado em cofre_meta; auth.uid() devolve esse id. É o que faz
// as funções da Busca e os valores padrão `default auth.uid()` funcionarem
// sem mudar uma linha do SQL das migrations.
export const PREPARO_SQL = `
create schema if not exists auth;
create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create table if not exists auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
create table if not exists public.cofre_meta (
  chave text primary key,
  valor jsonb
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select (valor #>> '{}')::uuid from public.cofre_meta where chave = 'usuario_id'
$$;
create or replace function auth.role() returns text language sql stable as $$ select 'authenticated'::text $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create or replace function auth.email() returns text language sql stable as $$
  select email from auth.users where id = auth.uid()
$$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
set check_function_bodies = false;
`;

// Depois do esquema: o que muda no Cofre em relação à nuvem.
// - assinatura_ativa: no Cofre não há cobrança pela internet; o programa
//   instalado é a licença. A função continua existindo (as telas a chamam)
//   e responde sempre "sim".
export const AJUSTES_SQL = `
create or replace function public.assinatura_ativa(uid uuid) returns boolean
language sql stable as $$ select true $$;
`;
