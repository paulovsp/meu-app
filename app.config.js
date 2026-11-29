// A versão de computador (web) usa o mesmo código do app de celular.
//
// Instalar react-native-web faz o Expo incluir "web" na lista de plataformas,
// e essa lista entra no fingerprint do Android (fonte `expoConfig`). Sem este
// arquivo, só ter a versão web no repositório já mudaria o runtime e o
// `eas update` deixaria de chegar aos aparelhos instalados (ver AGENTS.md).
//
// Por isso "web" só entra quando a variável DRSIG_WEB=1 está ligada, que é
// o caso apenas ao rodar ou exportar a versão de computador:
//
//     DRSIG_WEB=1 npx expo export --platform web
//     DRSIG_WEB=1 npx expo start --web
//
// O endereço definitivo da versão de computador é app.drsig.com.br/computador
// (a pasta docs/computador, publicada pelo workflow publicar-computador.yml).
// Para os arquivos funcionarem dentro dessa pasta, o export usa
// DRSIG_WEB_BASE=/computador. Também só vale com DRSIG_WEB=1, pelo mesmo
// motivo do fingerprint.
const web = process.env.DRSIG_WEB === '1';
const base = web ? process.env.DRSIG_WEB_BASE : undefined;

module.exports = ({ config }) => ({
  ...config,
  platforms: web ? ['ios', 'android', 'web'] : ['ios', 'android'],
  ...(base ? { experiments: { ...(config.experiments || {}), baseUrl: base } } : {}),
});
