const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// @supabase/supabase-js (via @supabase/auth-js) quebra a resolução de
// "package exports" mais nova do Metro no Windows — o resolvedor tenta
// caminhos absurdos (ex: "index.js.ts") em vez de achar o dist/main/index.js
// que existe de verdade. Desativar esse modo faz o Metro voltar a resolver
// pelos campos main/browser tradicionais, que funcionam certinho aqui.
config.resolver.unstable_enablePackageExports = false;

// Dr.Sig Cofre (programa para Windows com tudo guardado no computador).
// Com DRSIG_COFRE=1, um arquivo "nome.cofre.js" toma o lugar de "nome.js"
// (e de "nome.web.js") — é assim que o Cofre troca só as poucas peças que
// falam com a nuvem, sem mexer no código do app do celular nem no da versão
// de computador. Sem a variável, nada muda. Ver cofre/README.md.
if (process.env.DRSIG_COFRE === '1') {
  config.resolver.sourceExts = [
    ...config.resolver.sourceExts.map((ext) => `cofre.${ext}`),
    ...config.resolver.sourceExts,
  ];
}

module.exports = config;
