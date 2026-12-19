// Edge Function: op-agente
//
// A porta única pela qual os agentes de operação leem e escrevem o estado
// do app. Existe porque os agentes rodam fora daqui — numa rotina na
// nuvem, ou numa sessão no computador do dono — e não têm o CLI do
// Supabase linkado nem a service role. O que eles têm é um segredo de
// operação (`x-op-secret`, OP_SECRET), o mesmo espírito do x-cron-secret.
//
// Leituras devolvem RESUMOS, não dumps: o agente raciocina sobre o que já
// foi contado e agrupado, o que mantém o custo de IA baixo e a resposta
// auditável.
//
//   acao: 'resumo'               { horas?: 24 }         → o estado das últimas N horas
//   acao: 'eventos'              { horas?, origem? }    → os eventos em si (limitados)
//   acao: 'abrir_incidente'      { titulo, severidade, origem?, resumo?, evento_ids?, aberto_por }
//   acao: 'atualizar_incidente'  { id, status?, resumo?, pr_url? }
//   acao: 'adicionar_backlog'    { titulo, descricao?, origem, autora_email? }
//   acao: 'classificar_feedback' { id, classificacao, resposta_rascunho?, incidente_id?, backlog_id? }
//   acao: 'registrar_feedback'   { canal, de_email?, de_nome?, assunto?, corpo }   (o dono cola um feedback)
//   acao: 'marcar_eventos'       { ids: number[] }      → tratados
//   acao: 'rodada'               { agente, resultado?, relatorio_path?, resumo?, id? } → abre/fecha uma rodada
//   acao: 'funil_hoje'           { }                    → conta cadastros e assinaturas do dia, por origem, e grava em op_funil
//   acao: 'instalacoes'          { }                    → lê as instalações do Google Play (mês corrente e anterior) e grava em op_funil, origem 'loja'
//   acao: 'funil'                { dias?: 28 }          → coleta as instalações e devolve a série de op_funil, contas por status e origens
//   acao: 'publicar'             { canal: 'instagram'|'facebook', imagens: [url], texto, peca? } → publica e devolve id e link
//   acao: 'verificar_meta'       { }                    → o token da Meta vale? que Página e que Instagram ele vê?
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { servir } from '../_shared/registrarEvento.ts';
import { envelope, enviarEmail, escaparHtml } from '../_shared/emailDrSig.ts';
import { lerInstalacoes, mesesRecentes } from '../_shared/playInstalacoes.ts';
import { TAXA_REFERENCIA_USD_BRL } from '../_shared/creditoDoPlano.ts';
import {
  apagarFacebook, listarFacebook, listarInstagram, publicarFacebook, publicarInstagram,
  validarImagens, validarTexto, verificarMeta,
} from '../_shared/publicarMeta.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const OP_SECRET = Deno.env.get('OP_SECRET')!;
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')!;
const EMAIL_DO_DONO = 'paulovsp@gmail.com';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

type Admin = ReturnType<typeof createClient>;

async function resumo(admin: Admin, horas: number) {
  const desde = new Date(Date.now() - horas * 3600_000).toISOString();

  const { data: eventos } = await admin
    .from('op_eventos')
    .select('id, origem, severidade, mensagem, criado_em, tratado_em')
    .gte('criado_em', desde)
    .order('criado_em', { ascending: false })
    .limit(500);

  // Agrupa por origem+mensagem: cem repetições do mesmo erro são um item.
  const grupos = new Map<string, { origem: string; severidade: string; mensagem: string; vezes: number; ultimo: string; ids: number[] }>();
  for (const e of eventos || []) {
    const chave = `${e.origem}|${e.severidade}|${String(e.mensagem).slice(0, 120)}`;
    const g = grupos.get(chave) || { origem: e.origem, severidade: e.severidade, mensagem: String(e.mensagem).slice(0, 200), vezes: 0, ultimo: e.criado_em, ids: [] };
    g.vezes++;
    if (g.ids.length < 50) g.ids.push(e.id);
    grupos.set(chave, g);
  }

  const { data: cron } = await admin.rpc('op_cron_falhas', { desde });

  const [
    { count: naoIdentificados },
    { data: incidentes },
    { count: feedbacksPendentes },
    { data: saldosNegativos },
    { count: inadimplentes },
    { count: cadastros },
    { count: assinaturasNovas },
    { data: errosApp },
    { data: acessosVencendo },
    { data: contaDono },
  ] = await Promise.all([
    admin.from('pagamentos_nao_identificados').select('*', { count: 'exact', head: true }).gte('criado_em', desde),
    admin.from('op_incidentes').select('id, titulo, severidade, status, origem, criado_em, atualizado_em').neq('status', 'fechado').order('criado_em', { ascending: false }),
    admin.from('op_feedbacks').select('*', { count: 'exact', head: true }).is('tratado_em', null),
    admin.from('profiles').select('id, creditos_ia, assinatura_status').lt('creditos_ia', 0).limit(50),
    admin.from('profiles').select('*', { count: 'exact', head: true }).eq('assinatura_status', 'inadimplente'),
    admin.from('profiles').select('*', { count: 'exact', head: true }).gte('created_at', desde),
    admin.from('profiles').select('*', { count: 'exact', head: true }).eq('assinatura_status', 'ativa').gte('assinatura_ciclo_inicio', desde),
    // Erros que o próprio app grava (LimiteDeErro, migration 0081). Nenhum
    // agente lia esta tabela: uma tela quebrando no celular não aparecia
    // na ronda. Só mensagem e tela — nada de usuária.
    admin.from('erros_app').select('mensagem, tela, versao, criado_em').gte('criado_em', desde).order('criado_em', { ascending: false }).limit(50),
    // Acesso que termina em 7 dias ou terminou nos últimos 30, sem
    // recorrência para renovar sozinho. Foi assim que a conta do dono
    // venceu em 08/10/2026 e ninguém viu até ele não conseguir abrir a
    // agenda (29/10). Só contagem por situação e dias; o e-mail, nunca.
    admin.from('profiles').select('assinatura_status, assinatura_expira_em, mp_preapproval_id, email')
      .in('assinatura_status', ['ativa', 'cortesia', 'cancelada'])
      .is('mp_preapproval_id', null)
      .gte('assinatura_expira_em', new Date(Date.now() - 30 * 86400_000).toISOString())
      .lte('assinatura_expira_em', new Date(Date.now() + 7 * 86400_000).toISOString())
      .limit(100),
    // A conta do próprio dono: se ela não pode escrever, o app "trava" para
    // quem mais usa, e isso é vermelho na hora.
    (async () => {
      try {
        const { data: p } = await admin.from('profiles').select('id, assinatura_status, assinatura_expira_em').eq('email', EMAIL_DO_DONO).maybeSingle();
        if (!p) return { data: null };
        const { data: ativa } = await admin.rpc('assinatura_ativa', { uid: p.id });
        return { data: { ativa: ativa === true, status: p.assinatura_status, expiraEm: p.assinatura_expira_em } };
      } catch (_) {
        return { data: null };
      }
    })(),
  ]);
  const agoraMs = Date.now();
  const vencendo = (acessosVencendo || []).filter((p) => p.email !== EMAIL_DO_DONO);
  const acessos = {
    vencidosUltimos30Dias: vencendo.filter((p) => new Date(p.assinatura_expira_em).getTime() < agoraMs).length,
    vencemEm7Dias: vencendo.filter((p) => new Date(p.assinatura_expira_em).getTime() >= agoraMs).length,
  };

  return {
    janela: { horas, desde, ate: new Date().toISOString() },
    eventos: {
      total: (eventos || []).length,
      grupos: Array.from(grupos.values()).sort((a, b) => b.vezes - a.vezes),
    },
    cron: cron || [],
    dinheiro: { pagamentosNaoIdentificados: naoIdentificados || 0, inadimplentes: inadimplentes || 0 },
    ia: { saldosNegativos: saldosNegativos || [] },
    usuarias: { feedbacksPendentes: feedbacksPendentes || 0, errosApp: errosApp || [], acessos },
    contaDoDono: contaDono || null,
    funil: { cadastros: cadastros || 0, assinaturasNovas: assinaturasNovas || 0 },
    incidentesAbertos: incidentes || [],
  };
}

async function funilHoje(admin: Admin) {
  const hoje = new Date().toISOString().slice(0, 10);
  const { data: linhas, error } = await admin.rpc('op_funil_do_dia', { dia: hoje });
  if (error) return { error: error.message };
  for (const l of linhas || []) {
    await admin.from('op_funil').upsert({
      dia: hoje,
      origem: l.origem || 'desconhecida',
      cadastros: l.cadastros,
      assinaturas: l.assinaturas,
      cancelamentos: l.cancelamentos,
    }, { onConflict: 'dia,origem' });
  }
  return { dia: hoje, linhas: linhas || [] };
}

// As instalações não têm origem (a loja não diz de onde veio quem instalou):
// ficam na linha origem 'loja' de cada dia, com os contadores de conta a zero.
// Erro aqui não derruba o funil — volta como texto para o agente dizer ao dono.
async function coletarInstalacoes(admin: Admin): Promise<{ dias: number; erro: string | null }> {
  try {
    const dias = await lerInstalacoes(mesesRecentes());
    for (const d of dias) {
      const { error } = await admin.from('op_funil').upsert(
        { dia: d.dia, origem: 'loja', instalacoes: d.instalacoes },
        { onConflict: 'dia,origem' },
      );
      if (error) throw new Error(error.message);
    }
    return { dias: dias.length, erro: null };
  } catch (e) {
    return { dias: 0, erro: e instanceof Error ? e.message : String(e) };
  }
}

const MP_ACCESS_TOKEN = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN') || '';

/** Receita e custo de um mês ('AAAA-MM'; vazio = mês corrente). */
async function financeiro(admin: Admin, mes: string) {
  const agora = new Date();
  const [ano, m] = /^\d{4}-\d{2}$/.test(mes)
    ? mes.split('-').map(Number)
    : [agora.getUTCFullYear(), agora.getUTCMonth() + 1];
  const inicio = new Date(Date.UTC(ano, m - 1, 1));
  const fim = new Date(Date.UTC(ano, m, 1));
  const iso = (d: Date) => d.toISOString();

  // Mercado Pago: pagamentos aprovados no mês. A busca é paginada; um mês
  // do Dr.Sig cabe em poucas páginas.
  const receita = { assinaturas: 0, recargas: 0, outros: 0, pagamentos: 0, erro: null as string | null };
  if (MP_ACCESS_TOKEN) {
    let offset = 0;
    for (let pagina = 0; pagina < 20; pagina++) {
      const url = `https://api.mercadopago.com/v1/payments/search?sort=date_approved&criteria=desc&range=date_approved&begin_date=${iso(inicio)}&end_date=${iso(fim)}&status=approved&limit=50&offset=${offset}`;
      const resp = await fetch(url, { headers: { Authorization: `Bearer ${MP_ACCESS_TOKEN}` } });
      if (!resp.ok) { receita.erro = `Mercado Pago respondeu ${resp.status}`; break; }
      const corpo = await resp.json();
      const resultados: Array<{ transaction_amount?: number; external_reference?: string }> = corpo?.results || [];
      for (const p of resultados) {
        const valor = Number(p.transaction_amount) || 0;
        const ref = String(p.external_reference || '');
        if (ref.startsWith('assinatura:')) receita.assinaturas += valor;
        else if (ref.startsWith('creditos:')) receita.recargas += valor;
        else receita.outros += valor;
        receita.pagamentos++;
      }
      if (resultados.length < 50) break;
      offset += 50;
    }
  } else {
    receita.erro = 'MERCADOPAGO_ACCESS_TOKEN ausente';
  }

  const { data: uso } = await admin
    .from('uso_ia')
    .select('tipo, provedor, custo_estimado')
    .gte('criado_em', iso(inicio))
    .lt('criado_em', iso(fim));
  const porProvedor: Record<string, { cobradoUsd: number; linhas: number }> = {};
  let creditosConcedidosUsd = 0;
  for (const u of uso || []) {
    const custo = Number(u.custo_estimado) || 0;
    if (custo < 0) { creditosConcedidosUsd += -custo; continue; }
    const chave = String(u.provedor || 'desconhecido');
    porProvedor[chave] = porProvedor[chave] || { cobradoUsd: 0, linhas: 0 };
    porProvedor[chave].cobradoUsd += custo;
    porProvedor[chave].linhas++;
  }

  const { data: statusRows } = await admin.rpc('op_status_assinaturas');

  // Câmbio real (PTAX de venda, BCB) para confrontar com a taxa de
  // referência fixa do código.
  let ptax: number | null = null;
  try {
    const d = new Date(Date.now() - 86400000 * 3);
    const dataIni = `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}-${d.getUTCFullYear()}`;
    const hoje = `${String(agora.getUTCMonth() + 1).padStart(2, '0')}-${String(agora.getUTCDate()).padStart(2, '0')}-${agora.getUTCFullYear()}`;
    const r = await fetch(`https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@dataInicial='${dataIni}'&@dataFinalCotacao='${hoje}'&$top=1&$orderby=dataHoraCotacao%20desc&$format=json`);
    const j = await r.json();
    ptax = Number(j?.value?.[0]?.cotacaoVenda) || null;
  } catch (_) { /* sem câmbio, o Tesoureiro diz isso */ }

  return {
    mes: `${ano}-${String(m).padStart(2, '0')}`,
    receitaBrl: receita,
    ia: { cobradoPorProvedorUsd: porProvedor, creditosConcedidosUsd },
    assinaturas: statusRows || [],
    cambio: { ptaxVenda: ptax, taxaReferenciaDoCodigo: TAXA_REFERENCIA_USD_BRL },
  };
}

Deno.serve(servir('op-agente', async (req) => {
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);
  if (!OP_SECRET || req.headers.get('x-op-secret') !== OP_SECRET) return json({ error: 'Não autorizado.' }, 401);

  const body = await req.json().catch(() => ({}));
  const acao = String(body?.acao || '');
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const agora = new Date().toISOString();

  switch (acao) {
    case 'resumo':
      return json(await resumo(admin, Math.min(Math.max(Number(body?.horas) || 24, 1), 24 * 14)));

    case 'eventos': {
      const horas = Math.min(Math.max(Number(body?.horas) || 24, 1), 24 * 14);
      let q = admin.from('op_eventos').select('*').gte('criado_em', new Date(Date.now() - horas * 3600_000).toISOString()).order('criado_em', { ascending: false }).limit(200);
      if (body?.origem) q = q.eq('origem', String(body.origem));
      const { data, error } = await q;
      return error ? json({ error: error.message }, 500) : json({ eventos: data });
    }

    case 'abrir_incidente': {
      const { data, error } = await admin.from('op_incidentes').insert({
        titulo: String(body?.titulo || '').slice(0, 200),
        severidade: body?.severidade,
        origem: body?.origem ?? null,
        resumo: body?.resumo ?? null,
        evento_ids: Array.isArray(body?.evento_ids) ? body.evento_ids : [],
        aberto_por: String(body?.aberto_por || 'agente'),
      }).select('id').single();
      if (error) return json({ error: error.message }, 400);
      if (Array.isArray(body?.evento_ids) && body.evento_ids.length) {
        await admin.from('op_eventos').update({ tratado_em: agora }).in('id', body.evento_ids);
      }
      return json({ ok: true, id: data.id });
    }

    case 'atualizar_incidente': {
      const patch: Record<string, unknown> = { atualizado_em: agora };
      if (body?.status) patch.status = body.status;
      if (body?.resumo != null) patch.resumo = body.resumo;
      if (body?.pr_url != null) patch.pr_url = body.pr_url;
      if (body?.status === 'fechado') patch.fechado_em = agora;
      const { error } = await admin.from('op_incidentes').update(patch).eq('id', Number(body?.id));
      return error ? json({ error: error.message }, 400) : json({ ok: true });
    }

    case 'adicionar_backlog': {
      const { data, error } = await admin.from('op_backlog').insert({
        titulo: String(body?.titulo || '').slice(0, 200),
        descricao: body?.descricao ?? null,
        origem: String(body?.origem || 'agente'),
        autora_email: body?.autora_email ?? null,
      }).select('id').single();
      return error ? json({ error: error.message }, 400) : json({ ok: true, id: data.id });
    }

    case 'registrar_feedback': {
      const { data, error } = await admin.from('op_feedbacks').insert({
        canal: body?.canal || 'manual',
        de_email: body?.de_email ?? null,
        de_nome: body?.de_nome ?? null,
        assunto: body?.assunto ?? null,
        corpo: String(body?.corpo || ''),
      }).select('id').single();
      return error ? json({ error: error.message }, 400) : json({ ok: true, id: data.id });
    }

    case 'feedbacks_pendentes': {
      const { data, error } = await admin.from('op_feedbacks').select('*').is('tratado_em', null).order('recebido_em', { ascending: true }).limit(100);
      return error ? json({ error: error.message }, 500) : json({ feedbacks: data });
    }

    case 'classificar_feedback': {
      const { error } = await admin.from('op_feedbacks').update({
        classificacao: body?.classificacao,
        resposta_rascunho: body?.resposta_rascunho ?? null,
        incidente_id: body?.incidente_id ?? null,
        backlog_id: body?.backlog_id ?? null,
        tratado_em: agora,
      }).eq('id', Number(body?.id));
      return error ? json({ error: error.message }, 400) : json({ ok: true });
    }

    case 'marcar_eventos': {
      const ids = Array.isArray(body?.ids) ? body.ids : [];
      const { error } = await admin.from('op_eventos').update({ tratado_em: agora }).in('id', ids);
      return error ? json({ error: error.message }, 400) : json({ ok: true, marcados: ids.length });
    }

    case 'rodada': {
      if (body?.id) {
        const { error } = await admin.from('op_rodadas').update({
          concluida_em: agora,
          resultado: body?.resultado ?? null,
          relatorio_path: body?.relatorio_path ?? null,
          resumo: body?.resumo ?? null,
        }).eq('id', Number(body.id));
        return error ? json({ error: error.message }, 400) : json({ ok: true });
      }
      const { data, error } = await admin.from('op_rodadas').insert({ agente: String(body?.agente || 'agente') }).select('id').single();
      return error ? json({ error: error.message }, 400) : json({ ok: true, id: data.id });
    }

    case 'funil_hoje':
      return json(await funilHoje(admin));

    case 'instalacoes':
      return json(await coletarInstalacoes(admin));

    // ── Auditor ──────────────────────────────────────────────────────
    case 'politicas': {
      const { data, error } = await admin.rpc('op_politicas');
      return error ? json({ error: error.message }, 500) : json({ politicas: data });
    }

    case 'auditoria': {
      const { data, error } = await admin.rpc('op_auditoria');
      return error ? json({ error: error.message }, 500) : json({ auditoria: data });
    }

    // ── Analista de funil ────────────────────────────────────────────
    // A série diária de op_funil por origem (instalações na linha 'loja'),
    // mais a foto atual das contas. Coleta as instalações antes de ler.
    case 'funil': {
      const dias = Math.min(Math.max(Number(body?.dias) || 28, 1), 365);
      const desde = new Date(Date.now() - dias * 86400000).toISOString().slice(0, 10);
      const instalacoes = await coletarInstalacoes(admin);
      const [{ data: serie, error }, { data: status }, { data: origens }] = await Promise.all([
        admin.from('op_funil').select('*').gte('dia', desde).order('dia', { ascending: true }),
        admin.rpc('op_status_assinaturas'),
        admin.rpc('op_origens_de_cadastro'),
      ]);
      return error
        ? json({ error: error.message }, 500)
        : json({ desde, serie: serie || [], status: status || [], origens: origens || [], instalacoes });
    }

    // ── Tesoureiro ───────────────────────────────────────────────────
    // O mês em números: o que entrou (Mercado Pago), o que a IA custou
    // (uso_ia) e o câmbio de verdade contra a taxa de referência do código.
    case 'financeiro':
      return json(await financeiro(admin, String(body?.mes || '')));

    // O único jeito de um agente falar com o dono: um e-mail, no envelope
    // da marca, só quando há amarelo ou vermelho.
    // ── Publicador ───────────────────────────────────────────────────
    // Publica uma peça aprovada. Só o que o dono aprovou chega aqui: o
    // agente lê `publicar_em` no peca.md e chama por canal. Cada
    // publicação, com sucesso ou não, deixa um evento — é o registro.
    case 'publicar': {
      const canal = String(body?.canal || '');
      const imagens = Array.isArray(body?.imagens) ? body.imagens.map(String) : [];
      const texto = String(body?.texto || '');
      const peca = String(body?.peca || '');
      if (!['instagram', 'facebook'].includes(canal)) return json({ error: 'canal deve ser instagram ou facebook.' }, 400);
      if (!imagens.length || !texto) return json({ error: 'imagens e texto são obrigatórios.' }, 400);
      if (imagens.some((u: string) => !u.startsWith('https://drsig.com.br/'))) return json({ error: 'imagens só de https://drsig.com.br/.' }, 400);
      // Antes de tocar na Meta: imagens alcançáveis e texto dentro dos
      // limites. Um erro aqui é 400 (é da peça, não da rede) e não cria
      // container nenhum.
      try {
        validarTexto(canal as 'instagram' | 'facebook', texto);
        await validarImagens(imagens);
      } catch (err) {
        const mensagem = String((err as Error).message || err);
        await admin.from('op_eventos').insert({ origem: 'publicador', severidade: 'erro', mensagem: `Peça recusada antes de publicar no ${canal}: ${mensagem}`, contexto: { canal, peca } });
        return json({ error: mensagem }, 400);
      }
      try {
        const pub = canal === 'instagram' ? await publicarInstagram(imagens, texto) : await publicarFacebook(imagens, texto);
        await admin.from('op_eventos').insert({ origem: 'publicador', severidade: 'info', mensagem: `Publicado no ${canal}: ${peca || '(peça sem nome)'}`, contexto: { canal, peca, ...pub, imagens: imagens.length } });
        // Publicou, mas o que ficou no ar não é o que foi pedido: fica no
        // ar (apagar seria pior) e vira aviso na ronda e na resposta.
        if (pub.alerta) {
          await admin.from('op_eventos').insert({ origem: 'publicador', severidade: 'aviso', mensagem: `Conferência divergente no ${canal}: ${peca || pub.id} — ${pub.alerta}`, contexto: { canal, peca, id: pub.id, permalink: pub.permalink } });
        }
        return json({ ok: true, canal, ...pub });
      } catch (err) {
        const mensagem = String((err as Error).message || err);
        await admin.from('op_eventos').insert({ origem: 'publicador', severidade: 'erro', mensagem: `Falha ao publicar no ${canal}: ${mensagem}`, contexto: { canal, peca } });
        // A Meta respondeu recusando (mensagem começa com 'Meta ') é 422: a peça foi
        // rejeitada, o servidor não caiu. 502 só quando a rede falhou de verdade —
        // senão cada recusa virava incidente da porta (foi o #4).
        return json({ error: mensagem }, mensagem.startsWith('Meta ') ? 422 : 502);
      }
    }

    // ── Arquivista ───────────────────────────────────────────────────
    // Importa, para a conta do dono, uma analisante e seus registros vindos
    // do Google Drive. Idempotente: a analisante é achada pelo nome (sem
    // sobrescrever campo já preenchido) e cada registro pelo arquivo de
    // origem (`file_uri = drive:<id>`), então rodar de novo não duplica.
    // `modo: 'ensaio'` só conta o que faria.
    case 'importar_analisante': {
      const donoEmail = String(body?.dono_email || '').trim().toLowerCase();
      const ficha = body?.ficha || {};
      const registros = Array.isArray(body?.registros) ? body.registros : [];
      // Histórico de paralisações da ficha cadastral (interrupção → retorno).
      // Só entra em analisante sem histórico nenhum; o período em aberto, se
      // houver, vira o status (data_paralizacao), como faz o app.
      const paralizacoes = (Array.isArray(body?.paralizacoes) ? body.paralizacoes : [])
        .filter((p: Record<string, unknown>) => /^\d{4}-\d{2}-\d{2}$/.test(String(p?.data_inicio || '')))
        .map((p: Record<string, unknown>) => ({
          data_inicio: String(p.data_inicio),
          data_fim: /^\d{4}-\d{2}-\d{2}$/.test(String(p?.data_fim || '')) ? String(p.data_fim) : null,
        }));
      const supervisionando = ficha?.eh_supervisionando === true;
      const ensaio = body?.modo !== 'gravar';
      const nome = String(ficha?.nome || '').trim();
      if (!donoEmail || !nome) return json({ error: 'dono_email e ficha.nome são obrigatórios.' }, 400);

      const { data: usuarios, error: errU } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (errU) return json({ error: errU.message }, 500);
      const dono = (usuarios?.users || []).find((u) => (u.email || '').toLowerCase() === donoEmail);
      if (!dono) return json({ error: 'Conta do dono não encontrada.' }, 404);

      const { data: existentes } = await admin.from('patients').select('*').eq('user_id', dono.id).ilike('nome', nome);
      const existente = (existentes || [])[0] || null;
      const CAMPOS = ['nascimento', 'data_inicio', 'telefone', 'email', 'horario', 'preco_sessao', 'modalidade', 'endereco', 'contato_emergencia', 'como_chegou', 'info_relevantes', 'dia_pagamento', 'cpf', 'data_paralizacao'];
      const novos: Record<string, unknown> = {};
      for (const c of CAMPOS) {
        const v = ficha[c];
        if (v === undefined || v === null || v === '') continue;
        if (existente && existente[c] !== null && existente[c] !== undefined && existente[c] !== '') continue;
        novos[c] = v;
      }

      let patientId = existente?.id || null;
      if (!ensaio) {
        if (existente) {
          if (Object.keys(novos).length) {
            const { error } = await admin.from('patients').update(novos).eq('id', existente.id);
            if (error) return json({ error: error.message }, 500);
          }
        } else {
          const { data, error } = await admin.from('patients').insert({ user_id: dono.id, nome, eh_analisante: !supervisionando, eh_supervisionando: supervisionando, ...novos }).select('id').single();
          if (error) return json({ error: error.message }, 500);
          patientId = data.id;
        }
      }

      const { count: periodosExistentes } = patientId
        ? await admin.from('patient_paralizacoes').select('id', { count: 'exact', head: true }).eq('patient_id', patientId)
        : { count: 0 };
      const periodosNovos = (periodosExistentes || 0) === 0 ? paralizacoes : [];
      if (!ensaio && patientId && periodosNovos.length) {
        const { error } = await admin.from('patient_paralizacoes')
          .insert(periodosNovos.map((p) => ({ patient_id: patientId, ...p })));
        if (error) return json({ error: error.message }, 500);
        const aberto = periodosNovos.filter((p) => !p.data_fim).sort((a, b) => b.data_inicio.localeCompare(a.data_inicio))[0];
        if (aberto) {
          const { error: errStatus } = await admin.from('patients').update({ data_paralizacao: aberto.data_inicio }).eq('id', patientId);
          if (errStatus) return json({ error: errStatus.message }, 500);
        }
      }

      const uris = registros.map((r: Record<string, unknown>) => `drive:${String(r.fonte || '')}`);
      const { data: jaImportados } = patientId
        ? await admin.from('records').select('file_uri').eq('patient_id', patientId).in('file_uri', uris)
        : { data: [] };
      const jaTem = new Set((jaImportados || []).map((r) => r.file_uri));
      const pendentes = registros.filter((r: Record<string, unknown>) => r.fonte && !jaTem.has(`drive:${String(r.fonte)}`));
      let gravados = 0;
      if (!ensaio && patientId) {
        for (const r of pendentes) {
          const categoria = r.categoria === 'estudo' ? 'estudo' : 'sessao';
          const { error } = await admin.from('records').insert({
            patient_id: patientId,
            type: 'text',
            category: categoria,
            title: String(r.titulo || '').slice(0, 200),
            content: String(r.conteudo || ''),
            date: r.data ? new Date(`${String(r.data)}T12:00:00-03:00`).toISOString() : null,
            author: 'analyst',
            file_uri: `drive:${String(r.fonte)}`,
          });
          if (error) return json({ error: error.message, gravados }, 500);
          gravados++;
        }
      }
      await admin.from('op_eventos').insert({ origem: 'arquivista', severidade: 'info', mensagem: `${ensaio ? 'Ensaio' : 'Importação'}: ${registros.length} registros (${pendentes.length} novos)`, contexto: { ensaio, analisanteNova: !existente, camposNovos: Object.keys(novos), registros: registros.length, novos: pendentes.length, gravados } });
      return json({ ok: true, ensaio, analisante: existente ? 'existente' : 'nova', camposNovos: Object.keys(novos), periodosNovos: periodosNovos.length, registrosRecebidos: registros.length, registrosNovos: pendentes.length, gravados });
    }

    // Só para peça substituída (cabeçalho `substituida_por`): apaga o post
    // antigo da Página depois que o novo saiu. O Instagram só apaga no app.
    case 'apagar_facebook': {
      const postId = String(body?.post_id || '');
      const peca = String(body?.peca || '');
      if (!/^\d+_\d+$/.test(postId)) return json({ error: 'post_id deve ter o formato pagina_post.' }, 400);
      try {
        await apagarFacebook(postId);
        await admin.from('op_eventos').insert({ origem: 'publicador', severidade: 'info', mensagem: `Apagado no facebook: ${peca || postId}`, contexto: { postId, peca } });
        return json({ ok: true });
      } catch (err) {
        const mensagem = String((err as Error).message || err);
        await admin.from('op_eventos').insert({ origem: 'publicador', severidade: 'aviso', mensagem: `Não apagou no facebook: ${peca || postId} — ${mensagem}`, contexto: { postId, peca } });
        return json({ error: mensagem }, mensagem.startsWith('Meta ') ? 422 : 502);
      }
    }

    // O que está no ar, lido da própria rede. É com isto que o Publicador
    // confere o dia e que a curadoria mostra ao dono o estado do perfil —
    // o registro em git diz o que foi pedido; a rede diz o que existe.
    case 'midias_meta': {
      const canal = String(body?.canal || 'ambos');
      const limite = Math.min(Math.max(Number(body?.limite) || 50, 1), 100);
      try {
        const instagram = canal !== 'facebook' ? await listarInstagram(limite) : undefined;
        const facebook = canal !== 'instagram' ? await listarFacebook(limite) : undefined;
        return json({ instagram, facebook });
      } catch (err) {
        return json({ error: String((err as Error).message || err) }, 502);
      }
    }

    // Sem os segredos, não é falha: é "ainda não ligado" (200, configurado:false),
    // para não virar evento de 502 na ronda. Token inválido, aí sim, é 502.
    case 'verificar_meta': {
      try {
        return json({ configurado: true, ...(await verificarMeta()) });
      } catch (err) {
        const mensagem = String((err as Error).message || err);
        if (mensagem.includes('não configurad')) return json({ configurado: false, erro: mensagem });
        return json({ error: mensagem }, 502);
      }
    }

    case 'avisar_dono': {
      const assunto = String(body?.assunto || 'Operação Dr.Sig');
      const corpoHtml = String(body?.corpo_html || '');
      if (!corpoHtml) return json({ error: 'corpo_html vazio.' }, 400);
      try {
        await enviarEmail(RESEND_API_KEY, EMAIL_DO_DONO, assunto, envelope({
          titulo: escaparHtml(assunto),
          corpo: corpoHtml,
          rodape: `Enviado pelo agente ${escaparHtml(String(body?.agente || 'de operação'))}. Detalhes no relatório em operacao/ no repositório.`,
        }));
        return json({ ok: true });
      } catch (err) {
        return json({ error: String((err as Error).message || err) }, 502);
      }
    }

    default:
      return json({ error: 'Ação desconhecida.' }, 400);
  }
}));
