"""Transforma o pg_dump do esquema do Dr.Sig no esquema do Cofre.

Entra: saída de `pg_dump --schema=public --schema-only` do banco montado
com todas as migrations (ver gerar.sh). Sai: src/cofre/esquema.js, um
módulo que exporta o SQL que o Cofre roda ao criar um cofre novo.

O que sai do dump e por quê:
- POLICY / ROW SECURITY: no Cofre só existe uma pessoa, dona do arquivo.
- os gatilhos que protegem a conta na nuvem (autocadastro, nome/CPF
  imutáveis, e-mail que força novo login): não fazem sentido num arquivo
  que é todo da pessoa.
"""
import json, re, sys

GATILHOS_FORA = {
    'impedir_autocadastro_analisante',
    'on_profile_email_forcar_login',
    'profiles_nome_cpf_imutaveis',
}

texto = open(sys.argv[1], encoding='utf-8').read()
blocos = re.split(r'\n--\n-- Name: ', texto)
saida = []
for i, bloco in enumerate(blocos):
    if i == 0:
        continue  # cabeçalho do pg_dump (SET ..., \restrict)
    cabeca, _, corpo = bloco.partition('\n--\n')
    tipo = re.search(r'; Type: ([A-Z ]+);', cabeca).group(1)
    nome = cabeca.split(';')[0]
    if tipo in ('POLICY', 'ROW SECURITY', 'SCHEMA'):
        continue
    if tipo == 'TRIGGER' and nome.split(' ')[0] in GATILHOS_FORA:
        continue
    corpo = re.sub(r'\n\\unrestrict .*', '', corpo)
    corpo = re.sub(r'\n-- PostgreSQL database dump complete\n.*', '', corpo, flags=re.S)
    saida.append(corpo.strip())

sql = '\n\n'.join(s for s in saida if s)
with open(sys.argv[2], 'w', encoding='utf-8') as f:
    f.write('// Gerado por cofre/esquema/gerar.sh a partir de supabase/migrations.\n')
    f.write('// Não edite à mão: rode o script de novo depois de uma migration nova.\n')
    f.write('/* eslint-disable */\n')
    f.write('export const ESQUEMA_SQL = ' + json.dumps(sql, ensure_ascii=False) + ';\n')
    f.write('export const MIGRATION_MAIS_RECENTE = ' + json.dumps(sys.argv[3]) + ';\n')
print(len(saida), 'blocos')
