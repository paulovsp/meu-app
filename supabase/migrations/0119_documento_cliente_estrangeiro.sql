-- Documento do cliente: CPF ou documento de quem não tem CPF.
--
-- Até aqui a ficha só tinha `cpf`, validado pelo dígito verificador. Um
-- cliente de outro país (passaporte, documento do país de origem) ou um
-- estrangeiro morando no Brasil (RNE/CRNM) não tinha onde registrar o
-- documento: o número era recusado como "CPF inválido".
--
-- `cpf` continua sendo SÓ CPF — é ele que sustenta o bloqueio de alguém se
-- cadastrar como analisante de si mesmo (0076/0078) e o que vai no recibo
-- de dedução do IR. Os outros documentos ficam em colunas próprias:
--   documento_tipo   'cpf' (padrão, todas as fichas antigas) | 'passaporte'
--                    | 'crnm' (RNE/CRNM, estrangeiro residente no Brasil)
--                    | 'estrangeiro' (documento de identidade de outro país)
--   documento_numero o número, como a pessoa digitou (texto livre)
--   documento_pais   país que emitiu (passaporte / documento estrangeiro)
--
-- E o endereço de quem mora fora do Brasil: `endereco_pais` preenchido diz
-- que o endereço é do exterior (sem CEP dos Correios; o código postal do
-- país vai em `cep`, como texto). Vazio = endereço no Brasil, como sempre.

alter table public.patients
  add column if not exists documento_tipo text not null default 'cpf',
  add column if not exists documento_numero text,
  add column if not exists documento_pais text,
  add column if not exists endereco_pais text;

alter table public.patients
  drop constraint if exists patients_documento_tipo_valido;
alter table public.patients
  add constraint patients_documento_tipo_valido
  check (documento_tipo in ('cpf', 'passaporte', 'crnm', 'estrangeiro'));
