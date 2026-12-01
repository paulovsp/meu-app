# Dr.Sig Cofre

Programa para Windows com o consultório inteiro guardado **no próprio
computador**, num arquivo trancado com senha (`.drsig-cofre`). Pode ficar
em Documentos, num HD externo ou num pen drive.

É um produto **à parte**: não muda o app do celular, nem a versão de
computador (app.drsig.com.br/computador), nem o programa da Microsoft
Store. Sem `DRSIG_COFRE=1`, nada desta pasta entra em outra montagem, e o
fingerprint do Android continua o mesmo.

## Como funciona

- **Mesmas telas.** É o código do app (versão de computador), montado com
  `DRSIG_COFRE=1`. Com essa variável, `metro.config.js` faz cada arquivo
  `nome.cofre.js` tomar o lugar de `nome.js`. São poucas peças:
  `services/supabase.cofre.js`, `screens/LoginScreen.cofre.js`,
  `screens/CofreScreen.cofre.js`, `services/avatar.cofre.js`,
  `services/compartilhar.cofre.js` e as de `src/cofre/`.
- **Mesmo banco.** Um Postgres de verdade dentro do programa (PGlite), com
  o esquema gerado das migrations (`src/cofre/esquema.js`). O supabase-js
  continua sendo usado pelas telas; só o `fetch` dele é trocado por
  `src/cofre/servidor.js` + `postgrest.js`, que traduzem os pedidos para SQL
  no banco local. As funções da Busca rodam como na nuvem.
- **Arquivo trancado.** `src/cofre/cripto.js`: AES-256-GCM, chave por
  PBKDF2-SHA256 (600 mil rodadas). O arquivo guarda as linhas das tabelas
  (não o formato interno do Postgres), então abre em versões futuras.
  Cada alteração é gravada em seguida; a gravação é segura (temporário +
  troca) e deixa a versão anterior ao lado (`.drsig-cofre.anterior`).
- **Internet.** A janela só pode falar com ViaCEP, IBGE e o servidor do
  Dr.Sig (CSP em `src-tauri/tauri.conf.json`), e mesmo esses só depois de a
  pessoa autorizar (`src/cofre/porteiro.js`). O servidor só é usado em
  "Trazer do Dr.Sig". Recibos viram PDF salvo onde a pessoa escolher; nada
  é enviado por e-mail. IA, lembretes automáticos e WhatsApp Business não
  existem no Cofre.
- **Sem senha, sem cofre.** Não há recuperação. Cópias de segurança são
  responsabilidade da pessoa (tela Cofre lembra depois de 7 dias).

## Montar

    bash cofre/montar.sh                 # telas em cofre/dist
    cd cofre && npm install && npx tauri icon ../assets/icon.png && npx tauri build

No GitHub: `.github/workflows/cofre-windows.yml` monta tudo e publica
`Instalar-Dr.Sig-Cofre.exe` na Release `cofre-teste`.

## Depois de uma migration nova

O esquema do Cofre é gerado das migrations com um Postgres local:

    bash cofre/esquema/gerar.sh

## Testar no navegador (desenvolvimento)

`cofre/dist` também abre num navegador comum (os "arquivos" ficam no
armazenamento do navegador). Serve só para testes automáticos; a pessoa
sempre usa o programa.
