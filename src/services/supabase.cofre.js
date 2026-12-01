// ─── Client do Supabase — versão Dr.Sig Cofre ───────────────────────────
//
// Mesmo supabase-js, mesmo jeito de usar em todas as telas. A diferença é
// o "fetch": em vez de ir à internet, cada pedido é atendido pelo banco que
// roda dentro do programa (src/cofre/servidor.js). Nada sai do computador.
//
// Este arquivo só entra na montagem do Cofre (DRSIG_COFRE=1, ver
// metro.config.js). O app do celular e a versão de computador continuam
// usando src/services/supabase.js.
import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { COFRE_URL, COFRE_CHAVE, criarFetchDoCofre } from '../cofre/servidor';
import { estado, marcarAlterado } from '../cofre/cofre';

export const SUPABASE_URL = COFRE_URL;
export const SUPABASE_ANON_KEY = COFRE_CHAVE;

const fetchDoCofre = criarFetchDoCofre({ estado, aoAlterar: marcarAlterado });

export const supabase = createClient(COFRE_URL, COFRE_CHAVE, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
  global: { fetch: fetchDoCofre },
});

// No Cofre não existe conta de demonstração: as funções continuam aqui só
// porque outras partes do app as importam.
export function definirModoSomenteLeitura() {}
export function estaEmModoSomenteLeitura() { return false; }
export const MENSAGEM_SOMENTE_LEITURA = '';
