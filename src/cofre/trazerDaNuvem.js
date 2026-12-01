// ─── Trazer os dados da nuvem do Dr.Sig para o Cofre ────────────────────
//
// Para quem já usa o Dr.Sig e quer passar a guardar tudo no computador.
// É o único momento em que o Cofre fala com o servidor do Dr.Sig, e só
// depois de a pessoa autorizar: entra na conta dela, lê as tabelas dela
// (o servidor só entrega o que é dela) e sai.
//
// Nada é apagado da nuvem. Se a pessoa quiser, depois apaga a conta pelo
// app do celular (Meu perfil › Excluir conta).
import { createClient } from '@supabase/supabase-js';
import { liberarDurante } from './porteiro';

const URL_NUVEM = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const CHAVE_NUVEM = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

// Tabelas com dados do consultório (as de operação e pagamento do Dr.Sig
// não interessam ao Cofre).
const TABELAS = [
  'profiles', 'patients', 'availability_slots', 'slot_participantes', 'appointments',
  'appointment_participantes', 'horarios_liberados', 'patient_paralizacoes', 'records',
  'pagamentos', 'despesas_consultorio', 'cursos', 'ferias', 'ferias_pacientes', 'afazeres',
  'busca_temas', 'busca_palavras_ignoradas', 'relatorios', 'sessions', 'transcript_segments',
  'transcript_turns', 'whatsapp_comprovantes', 'cotacoes_cache', 'nucleos_evidencias',
  'nucleos_perguntas', 'nucleos_snapshots', 'nucleos_transicoes', 'objetivo_evidencias',
  'rubricas_config', 'autorizacoes_transcricao', 'uso_ia',
];

const PAGINA = 1000;

export function nuvemDisponivel() {
  return !!(URL_NUVEM && CHAVE_NUVEM);
}

export function enderecoDaNuvem() {
  try { return new URL(URL_NUVEM).hostname; } catch (_) { return ''; }
}

async function lerTabela(nuvem, tabela) {
  const linhas = [];
  let ordenar = true;
  for (let de = 0; ; de += PAGINA) {
    let consulta = nuvem.from(tabela).select('*');
    if (ordenar) consulta = consulta.order('id');
    const { data, error } = await consulta.range(de, de + PAGINA - 1);
    if (error) {
      if (ordenar && de === 0) { ordenar = false; de -= PAGINA; continue; }
      return { linhas, erro: error.message };
    }
    linhas.push(...(data || []));
    if (!data || data.length < PAGINA) break;
  }
  return { linhas, erro: null };
}

/**
 * Entra na conta, copia as tabelas e sai. `aoProgresso(texto)` recebe o
 * andamento para mostrar na tela.
 */
export async function baixarDaNuvem(email, senha, aoProgresso = () => {}) {
  if (!nuvemDisponivel()) throw new Error('Este programa não sabe o endereço da nuvem do Dr.Sig.');
  const soltar = liberarDurante(enderecoDaNuvem());
  const nuvem = createClient(URL_NUVEM, CHAVE_NUVEM, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  try {
    aoProgresso('Entrando na sua conta…');
    const { data, error } = await nuvem.auth.signInWithPassword({ email: email.trim(), password: senha });
    if (error) {
      const m = String(error.message || '');
      if (/invalid login/i.test(m)) throw new Error('E-mail ou senha do Dr.Sig incorretos.');
      throw new Error(`Não foi possível entrar na sua conta do Dr.Sig: ${m}`);
    }
    const usuario = { id: data.user.id, email: data.user.email };
    const tabelas = {};
    const avisos = [];
    for (let i = 0; i < TABELAS.length; i += 1) {
      const t = TABELAS[i];
      aoProgresso(`Copiando seus dados (${i + 1} de ${TABELAS.length})…`);
      const { linhas, erro } = await lerTabela(nuvem, t);
      if (linhas.length) tabelas[t] = linhas;
      if (erro && !/permission|does not exist|schema cache/i.test(erro)) avisos.push(`${t}: ${erro}`);
    }
    // "local": sai só desta cópia; o celular continua conectado.
    await nuvem.auth.signOut({ scope: 'local' }).catch(() => {});
    const contagem = {
      clientes: (tabelas.patients || []).length,
      registros: (tabelas.records || []).length,
      sessoes: (tabelas.appointments || []).length,
    };
    return { usuario, tabelas, avisos, contagem };
  } finally {
    soltar();
  }
}
