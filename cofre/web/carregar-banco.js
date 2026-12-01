// Carrega o motor do banco (PGlite) antes do app e avisa quando está pronto.
// Fica fora do pacote do app porque o motor tem arquivos próprios
// (pglite.wasm, pglite.data e as extensões), servidos ao lado.
import { PGlite } from './pglite/index.js';
import { unaccent } from './pglite/contrib/unaccent.js';
import { pgcrypto } from './pglite/contrib/pgcrypto.js';

window.__PGLITE__ = { PGlite, unaccent, pgcrypto };
window.dispatchEvent(new Event('pglite-pronto'));
