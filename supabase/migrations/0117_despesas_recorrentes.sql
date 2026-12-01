-- Despesas recorrentes que de fato se repetem (01/12/2026, pedido do Paulo).
--
-- Até aqui, marcar "Despesa recorrente (todo mês)" na tela Saídas só
-- gravava `recorrente = true` e nada mais: no mês seguinte a lista vinha
-- vazia. Agora o app (src/services/despesas.js, garantirRecorrencias) lança
-- sozinho, a cada mês que chega, uma cópia da última despesa da série.
--
--   • serie_id: nas cópias, o id da despesa que começou a série (na
--     original fica vazio; a série dela é o próprio id).
--   • repetida_ate: primeiro dia do último mês em que a série já foi
--     repetida. Gravado em todas as linhas da série, para que apagar a
--     cópia de um mês ("só neste mês") não a faça voltar.
--   • mes: o mês da data (calculado pelo banco). Com o índice único
--     (serie_id, mes), o celular e o computador abertos ao mesmo tempo
--     nunca lançam a mesma cópia duas vezes.
alter table public.despesas_consultorio
  add column if not exists serie_id uuid,
  add column if not exists repetida_ate date,
  add column if not exists mes date
    generated always as (date_trunc('month', data::timestamp)::date) stored;

create unique index if not exists despesas_consultorio_serie_mes_uidx
  on public.despesas_consultorio (serie_id, mes);
