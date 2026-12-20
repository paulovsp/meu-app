// Edge Function: ia-busca
// Motor de geração dos Relatórios por analisante (RelatoriosScreen.js) via
// DeepSeek — antes alimentava o chat livre "Assistente Clínico", removido
// em favor de relatórios pré-definidos, sem pergunta aberta gastando
// crédito à toa. Recebe o array de mensagens já pronto (system prompt +
// prompt de usuário, sempre uma única rodada — não é mais um histórico de
// chat de verdade).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { precosAtuais } from '../_shared/precificacaoDeepSeek.ts';
import { MULTIPLICADOR_COBRANCA_USUARIO } from '../_shared/margemCobranca.ts';
import { ajustarCreditoIA } from '../_shared/creditoIA.ts';
import { ehContaDemonstracao, respostaDemonstracao } from '../_shared/contaDemonstracao.ts';
import { servir, registrarEvento } from '../_shared/registrarEvento.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const DEEPSEEK_API_KEY = Deno.env.get('DEEPSEEK_API_KEY')!;

const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
// `deepseek-v4-flash` virou nome antigo: a DeepSeek aposentou o modelo e
// passou a atender esse nome com o DeepSeek-V4.1-Flash (dez/2026). O nome
// atual é `deepseek-flash` (api-docs.deepseek.com/quick_start/pricing).
const DEEPSEEK_MODEL = 'deepseek-flash';

// Tipos de chamador válidos — usados só pra rotular `uso_ia.tipo` corretamente
// (antes hardcoded como 'relatorio' pra qualquer chamador, inclusive a Busca
// Dr.Sig, impossibilitando distinguir a origem real do gasto no log).
const TIPOS_VALIDOS = new Set(['relatorio', 'busca']);

// A versão de computador (navegador) chama esta função de outro endereço;
// sem estes cabeçalhos o navegador recusa a resposta. A proteção continua
// sendo o token da sessão (Authorization), conferido abaixo.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(servir('ia-busca', async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') {
    return json({ error: 'Método não permitido.' }, 405);
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Não autenticado.' }, 401);

    const supabaseUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await supabaseUser.auth.getUser();
    if (userError || !userData?.user) return json({ error: 'Sessão inválida.' }, 401);
    const userId = userData.user.id;

    const body = await req.json();
    const { mensagens, maxTokens, tipo } = body || {};
    if (!Array.isArray(mensagens) || mensagens.length === 0) {
      return json({ error: 'Mensagens ausentes.' }, 400);
    }
    const tipoUso = TIPOS_VALIDOS.has(tipo) ? tipo : 'relatorio';
    // Chamador escolhe o teto de saída (chat = resposta curta, relatório
    // elaborado = precisa de bem mais espaço pra não cortar no meio). O
    // limite de segurança aqui só existe pra impedir um valor absurdo por
    // engano/bug do lado do app — não é mais pensado como "teto normal":
    // investigação direta no uso_ia mostrou que tetos baixos (3000, depois
    // 8000/16000) eram consumidos por inteiro até em respostas que
    // voltavam vazias (o modelo "pensa" antes de escrever, e se o teto
    // acaba antes, a resposta visível sai em branco).
    const MAX_TOKENS_TETO = 32000;
    const maxTokensReq = Math.min(Number(maxTokens) || 3000, MAX_TOKENS_TETO);

    const supabaseAdmin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    const { data: perfil, error: perfilError } = await supabaseAdmin
      .from('profiles')
      .select('creditos_ia, assinatura_versao')
      .eq('id', userId)
      .single();
    if (perfilError || !perfil) return json({ error: 'Perfil não encontrado.' }, 404);

    // A Busca Dr.Sig e os relatórios com IA são da versão completa. O app
    // já esconde os dois na Agenda; isto é a trava de verdade.
    if (perfil.assinatura_versao === 'agenda') {
      return json({ error: 'Disponível só na versão Agenda + Arquivo de Registros.', soNaVersaoCompleta: true }, 403);
    }

    if (await ehContaDemonstracao(supabaseAdmin, userId)) return respostaDemonstracao();

    const { data: assinaturaAtiva } = await supabaseAdmin.rpc('assinatura_ativa', { uid: userId });
    if (!assinaturaAtiva) {
      return json({ error: 'Assinatura inativa.', assinaturaInativa: true }, 403);
    }

    if (Number(perfil.creditos_ia) <= 0) {
      return json({ error: 'Créditos de IA insuficientes.', creditosInsuficientes: true }, 402);
    }

    const resp = await fetch(DEEPSEEK_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL,
        messages: mensagens,
        // O modo "pensando" vem LIGADO por padrão nos modelos atuais da
        // DeepSeek. Ligado, o modelo gasta o teto de saída raciocinando
        // escondido antes de escrever — num caso inteiro, o teto acabava
        // antes da resposta e o relatório voltava em branco (dez/2026,
        // "Resumo geral do caso" saindo vazio). Desligado, todo o teto vai
        // para o texto que a pessoa lê.
        thinking: { type: 'disabled' },
        temperature: 0.4,
        max_tokens: maxTokensReq,
      }),
    });

    if (!resp.ok) {
      const raw = await resp.text().catch(() => '');
      return json({ error: `Erro da IA (${resp.status}): ${raw}` }, 502);
    }

    const data = await resp.json();
    const escolha = data?.choices?.[0];
    const resposta = String(escolha?.message?.content || '').trim();

    // Resposta vazia nunca vira relatório nem é cobrada: antes, o app
    // arquivava um relatório em branco e descontava o crédito do mesmo jeito.
    if (!resposta) {
      await registrarEvento('ia-busca', 'aviso', 'IA devolveu resposta vazia', {
        tipo: tipoUso,
        modelo: DEEPSEEK_MODEL,
        finish_reason: escolha?.finish_reason ?? null,
        uso: data?.usage ?? null,
      });
      return json({
        error: 'A IA não devolveu texto desta vez. Nada foi cobrado. Tente gerar de novo em instantes.',
        respostaVazia: true,
      }, 502);
    }

    const usage = data?.usage || {};
    const cacheHit = Number(usage.prompt_cache_hit_tokens) || 0;
    const cacheMiss = usage.prompt_cache_miss_tokens != null
      ? Number(usage.prompt_cache_miss_tokens)
      : Math.max((Number(usage.prompt_tokens) || 0) - cacheHit, 0);
    const completionTokens = Number(usage.completion_tokens) || 0;

    // Preço calculado no momento exato desta resposta (não do início da
    // chamada) — a chamada à DeepSeek pode levar segundos, mas a variação
    // entre pico/fora de pico só importa nos poucos segundos de borda do
    // horário, então o efeito prático é desprezível.
    const precos = precosAtuais();
    const custoReal =
      (cacheMiss / 1_000_000) * precos.inputMiss +
      (cacheHit / 1_000_000) * precos.inputHit +
      (completionTokens / 1_000_000) * precos.output;
    // Cobrado do usuário: sempre o dobro do custo real pago à DeepSeek
    // (ver margemCobranca.ts).
    const custo = custoReal * MULTIPLICADOR_COBRANCA_USUARIO;

    const saldoRestante = await ajustarCreditoIA(supabaseAdmin, userId, -custo);

    await supabaseAdmin.from('uso_ia').insert({
      user_id: userId,
      tipo: tipoUso,
      provedor: 'deepseek',
      modelo: DEEPSEEK_MODEL,
      unidades: cacheHit + cacheMiss + completionTokens,
      custo_estimado: custo,
    });

    return json({ resposta, custo, saldoRestante });
  } catch (err) {
    return json({ error: String((err as Error)?.message || err) }, 500);
  }
}));
