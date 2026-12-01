-- Imagem guardada como registro (Novo registro > Outros > Guardar imagem).
--
-- A foto vai para um bucket PRIVADO, `registros`: nada de endereço público.
-- O app pede, na hora de mostrar, um link assinado que vale por pouco tempo
-- (createSignedUrl), e só consegue esse link quem passa pelas políticas
-- abaixo. São dados clínicos — a mesma regra das tabelas: cada analista só
-- alcança o que é seu.
--
-- Caminho de cada arquivo: "<user_id>/<patient_id>/<nome>.jpg".
--  • ler e apagar: a primeira pasta tem que ser o próprio usuário (apagar
--    precisa funcionar mesmo depois de o cliente ter sido excluído, para
--    limpar o que sobrou);
--  • enviar e substituir: além disso, a segunda pasta tem que ser um cliente
--    dele (owns_patient), e a conta de demonstração não escreve nada.
--
-- O registro em si continua em public.records (type = 'image',
-- file_uri = o caminho acima), com as políticas de sempre.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('registros', 'registros', false, 15728640, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Confere se o caminho é "<eu>/<um cliente meu>/...". Um caminho torto (a
-- segunda pasta que não é um id) responde "não" em vez de dar erro.
create or replace function public.imagem_de_registro_permitida(p_nome text)
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  partes text[] := storage.foldername(p_nome);
begin
  if auth.uid() is null or partes[1] is distinct from auth.uid()::text then
    return false;
  end if;
  if public.eh_conta_demonstracao() then
    return false;
  end if;
  begin
    return public.owns_patient(partes[2]::uuid);
  exception when invalid_text_representation then
    return false;
  end;
end;
$$;
revoke execute on function public.imagem_de_registro_permitida(text) from public, anon;
grant execute on function public.imagem_de_registro_permitida(text) to authenticated;

drop policy if exists "registros_select_own" on storage.objects;
create policy "registros_select_own" on storage.objects
  for select to authenticated using (
    bucket_id = 'registros' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "registros_insert_own" on storage.objects;
create policy "registros_insert_own" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'registros' and public.imagem_de_registro_permitida(name)
  );

drop policy if exists "registros_update_own" on storage.objects;
create policy "registros_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'registros' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'registros' and public.imagem_de_registro_permitida(name));

drop policy if exists "registros_delete_own" on storage.objects;
create policy "registros_delete_own" on storage.objects
  for delete to authenticated using (
    bucket_id = 'registros'
    and (storage.foldername(name))[1] = auth.uid()::text
    and not public.eh_conta_demonstracao()
  );
