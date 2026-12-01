// Despesas do consultório (aluguel, contas, assinaturas, análise pessoal,
// supervisão, cursos, outros) — tela Saídas (aba Financeiro). Não
// confundir com a tabela `pagamentos` (recebimento de analisante, base do
// Recebíveis) — conceito totalmente diferente, daqui pra frente sempre
// "despesa" no código pra não colidir os dois nomes.
import { supabase } from './supabase';
import { usdParaBRL } from './creditosIA';

export const CATEGORIAS_DESPESA = [
  { valor: 'aluguel', label: 'Aluguel' },
  { valor: 'contas', label: 'Contas' },
  { valor: 'assinaturas', label: 'Assinaturas' },
  { valor: 'analise_pessoal', label: 'Análise pessoal' },
  { valor: 'supervisao', label: 'Supervisão' },
  { valor: 'cursos', label: 'Cursos' },
  { valor: 'outros', label: 'Outros' },
];

export function labelCategoria(valor) {
  return CATEGORIAS_DESPESA.find((c) => c.valor === valor)?.label || valor;
}

/** Despesas de um mês específico (1-12), mais recentes primeiro. Antes
 *  de ler, lança as cópias das despesas recorrentes que faltam (ver
 *  garantirRecorrencias) — assim Saídas, Início e Financeiro já contam o
 *  aluguel de dezembro sem ninguém precisar lançar de novo. */
export async function listarDespesas(ano, mes, hoje = new Date()) {
  await garantirRecorrencias(hoje);
  const inicio = `${ano}-${String(mes).padStart(2, '0')}-01`;
  const fimData = new Date(ano, mes, 0).getDate();
  const fim = `${ano}-${String(mes).padStart(2, '0')}-${String(fimData).padStart(2, '0')}`;
  const { data, error } = await supabase
    .from('despesas_consultorio')
    .select('*')
    .gte('data', inicio)
    .lte('data', fim)
    .order('data', { ascending: false });
  if (error) throw error;

  // Mês que ainda não chegou: as recorrentes aparecem como "previstas"
  // (não gravadas). Viram despesa de verdade quando o mês chegar.
  const chave = `${ano}-${String(mes).padStart(2, '0')}`;
  if (chave > chaveDoMes(hoje)) {
    try {
      const series = await lerSeries(fimDoMesDe(chaveDoMes(hoje)));
      const previstas = preverRecorrencias(series, data || [], chave);
      return [...(data || []), ...previstas].sort((a, b) => String(b.data).localeCompare(String(a.data)));
    } catch (err) {
      console.warn('[despesas] previsão não montada:', err?.message || err);
    }
  }
  return data;
}

// ─── Recorrência ────────────────────────────────────────────────────────
//
// Uma despesa marcada como recorrente começa uma "série". A cada mês que
// chega (até o mês de hoje — meses futuros só ganham a cópia quando
// chegarem), a ÚLTIMA despesa da série é copiada para o mês seguinte, com
// o mesmo valor, categoria, descrição e dia. Por ser a última:
//   • mudou o valor do aluguel em dezembro? Janeiro já vem com o novo;
//   • desmarcou "recorrente" na de dezembro? Para de repetir depois dela;
//   • apagou só a de dezembro? Janeiro volta normalmente (`repetida_ate`
//     lembra que dezembro já foi feito, então ela não reaparece).
// Se o mês já tem uma despesa com a mesma descrição (alguém lançou à mão
// enquanto a recorrência não funcionava), não duplica.
//
// Meses passados NUNCA são preenchidos: a primeira cópia possível é de
// dezembro/2026 (quando a recorrência passou a funcionar), e só seguem
// as séries vivas em novembro/2026 ou depois. Sem isso, despesas marcadas
// como recorrentes lá em setembro — esquecidas, porque a marca não fazia
// nada — voltaram em outubro, novembro e dezembro (01/12/2026, conta do
// Paulo).
export const PRIMEIRO_MES_DE_COPIA = '2026-12';
const SERIE_VIVA_DESDE = '2026-11';

function chaveDoMes(data) {
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
}

function fimDoMesDe(chave) {
  return dataNoMes(chave, 31);
}

function chaveMes(dataISO) {
  return String(dataISO || '').slice(0, 7); // 'AAAA-MM'
}

function proximoMes(chave) {
  const [a, m] = chave.split('-').map(Number);
  const d = new Date(a, m, 1); // m já é o próximo (0-11)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function normalizar(texto) {
  return String(texto || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
}

function dataNoMes(chave, dia) {
  const [a, m] = chave.split('-').map(Number);
  const ultimoDia = new Date(a, m, 0).getDate();
  return `${chave}-${String(Math.min(Math.max(1, dia || 1), ultimoDia)).padStart(2, '0')}`;
}

/**
 * Função pura: dado o que já existe, o que precisa ser lançado.
 *  - `series`: despesas recorrentes e todas as que pertencem a uma série;
 *  - `existentes`: todas as despesas dos meses que podem receber cópia
 *    (para não duplicar o que já foi lançado à mão);
 *  - `ateChave`: 'AAAA-MM' do último mês a preencher (o mês de hoje).
 * Devolve `novas` (linhas a inserir) e `marcar` ({ serieId, repetidaAte }).
 */
export function planejarRecorrencias(series, existentes, ateChave) {
  const grupos = new Map();
  for (const d of series || []) {
    if (d.curso_id) continue; // despesa de curso é do curso, não repete
    const id = d.serie_id || d.id;
    if (!grupos.has(id)) grupos.set(id, []);
    grupos.get(id).push(d);
  }
  const jaLancadas = new Set(
    (existentes || []).map((d) => `${chaveMes(d.data)}|${normalizar(d.descricao)}`),
  );

  const novas = [];
  const marcar = [];
  for (const [serieId, linhas] of grupos) {
    linhas.sort((a, b) => String(a.data).localeCompare(String(b.data)));
    const ultima = linhas[linhas.length - 1];
    if (!ultima.recorrente) continue;
    if (chaveMes(ultima.data) < SERIE_VIVA_DESDE) continue; // esquecida lá atrás
    let feitoAte = chaveMes(ultima.data);
    for (const l of linhas) {
      const r = chaveMes(l.repetida_ate);
      if (r && r > feitoAte) feitoAte = r;
    }
    if (feitoAte >= ateChave) continue;
    const dia = Number(String(ultima.data).slice(8, 10));
    let inicio = proximoMes(feitoAte);
    if (inicio < PRIMEIRO_MES_DE_COPIA) inicio = PRIMEIRO_MES_DE_COPIA;
    for (let chave = inicio; chave <= ateChave; chave = proximoMes(chave)) {
      const assinatura = `${chave}|${normalizar(ultima.descricao)}`;
      if (jaLancadas.has(assinatura)) continue;
      jaLancadas.add(assinatura);
      novas.push({
        user_id: ultima.user_id,
        categoria: ultima.categoria,
        descricao: ultima.descricao,
        valor: ultima.valor,
        data: dataNoMes(chave, dia),
        recorrente: true,
        serie_id: serieId,
      });
    }
    marcar.push({ serieId, repetidaAte: `${ateChave}-01` });
  }
  return { novas, marcar };
}

/**
 * Função pura: as despesas previstas de um mês que ainda não chegou —
 * uma por série viva, a partir da última despesa dela. Não são gravadas;
 * vêm marcadas com `previsto: true` (a tela não deixa editar nem apagar).
 * `doMes` são as despesas já lançadas naquele mês (não repete descrição).
 */
export function preverRecorrencias(series, doMes, chave) {
  const { novas } = planejarRecorrencias(series, doMes, chave);
  return novas
    .filter((n) => chaveMes(n.data) === chave)
    .map((n) => ({ ...n, id: `previsto-${n.serie_id}`, previsto: true }));
}

// Uma rodada por vez (Início, Financeiro e Saídas pedem juntos ao abrir),
// e no máximo uma por mês enquanto o app está aberto — a não ser que uma
// despesa seja lançada, editada ou apagada, o que pede uma nova conferida.
let rodadaEmCurso = null;
let conferidoAte = null;

function esquecerConferencia() {
  conferidoAte = null;
}

export async function garantirRecorrencias(hoje = new Date()) {
  const ateChave = chaveDoMes(hoje);
  if (conferidoAte === ateChave) return;
  if (rodadaEmCurso) return rodadaEmCurso;
  rodadaEmCurso = (async () => {
    try {
      await lancarRecorrencias(ateChave);
      conferidoAte = ateChave;
    } catch (err) {
      // Nunca impede a lista de abrir: conta só de leitura, assinatura
      // vencida ou banco ainda sem a migration 0117 — mostra o que já há.
      console.warn('[despesas] recorrência não lançada:', err?.message || err);
    } finally {
      rodadaEmCurso = null;
    }
  })();
  return rodadaEmCurso;
}

async function lerSeries(ateData) {
  const { data, error } = await supabase
    .from('despesas_consultorio')
    .select('id, user_id, categoria, descricao, valor, data, recorrente, serie_id, repetida_ate, curso_id')
    .or('recorrente.eq.true,serie_id.not.is.null')
    .lte('data', ateData);
  if (error) throw error;
  return data || [];
}

async function lancarRecorrencias(ateChave) {
  const fimDoMes = fimDoMesDe(ateChave);
  const series = await lerSeries(fimDoMes);
  if (!series.length) return;

  // Primeiro passo sem olhar o que já existe, só para saber a partir de
  // que mês conferir duplicatas.
  const rascunho = planejarRecorrencias(series, [], ateChave);
  if (!rascunho.novas.length && !rascunho.marcar.length) return;
  let existentes = [];
  if (rascunho.novas.length) {
    const desde = rascunho.novas.reduce((min, n) => (n.data < min ? n.data : min), rascunho.novas[0].data);
    const { data, error: erroExistentes } = await supabase
      .from('despesas_consultorio')
      .select('categoria, descricao, data')
      .gte('data', `${chaveMes(desde)}-01`)
      .lte('data', fimDoMes);
    if (erroExistentes) throw erroExistentes;
    existentes = data || [];
  }
  const { novas, marcar } = planejarRecorrencias(series, existentes, ateChave);

  if (novas.length) {
    const { error: erroInsert } = await supabase
      .from('despesas_consultorio')
      .upsert(novas, { onConflict: 'serie_id,mes', ignoreDuplicates: true });
    if (erroInsert) throw erroInsert;
  }
  for (const { serieId, repetidaAte } of marcar) {
    const { error: erroMarca } = await supabase
      .from('despesas_consultorio')
      .update({ repetida_ate: repetidaAte })
      .or(`id.eq.${serieId},serie_id.eq.${serieId}`);
    if (erroMarca) throw erroMarca;
  }
}

export async function adicionarDespesa({ categoria, descricao, valor, data, recorrente, cursoId }) {
  const { data: { session } } = await supabase.auth.getSession();
  const { data: linha, error } = await supabase
    .from('despesas_consultorio')
    .insert({
      user_id: session.user.id,
      categoria,
      descricao: descricao.trim(),
      valor,
      data,
      recorrente: !!recorrente,
      curso_id: cursoId || null,
    })
    .select()
    .single();
  if (error) throw error;
  esquecerConferencia();
  return linha;
}

export async function editarDespesa(id, { categoria, descricao, valor, data, recorrente }) {
  // Desmarcar "recorrente" numa despesa de série vale daqui para a frente
  // (ver abaixo); para saber se ela é de série, olha antes de gravar.
  const serieId = recorrente ? null : await serieDaDespesa(id);
  const { error } = await supabase
    .from('despesas_consultorio')
    .update({ categoria, descricao: descricao.trim(), valor, data, recorrente: !!recorrente })
    .eq('id', id);
  if (error) {
    // Índice único (serie_id, mes): a data foi levada para um mês em que
    // a mesma despesa recorrente já está lançada.
    if (error.code === '23505') {
      throw new Error('Esta despesa recorrente já está lançada nesse mês. Escolha outra data ou edite a daquele mês.');
    }
    throw error;
  }
  if (serieId) {
    // Os meses seguintes que já tinham sido lançados ficam (são gastos
    // reais), mas deixam de puxar novas cópias.
    const { error: erroSerie } = await supabase
      .from('despesas_consultorio')
      .update({ recorrente: false })
      .or(`id.eq.${serieId},serie_id.eq.${serieId}`)
      .gte('data', data);
    if (erroSerie) throw erroSerie;
  }
  esquecerConferencia();
}

/** Id da série a que a despesa pertence, ou null se ela não se repete. */
async function serieDaDespesa(id) {
  const { data, error } = await supabase
    .from('despesas_consultorio')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data || !ehRecorrente(data) || !('serie_id' in data)) return null;
  return data.serie_id || data.id;
}

/** Faz parte de uma série que se repete (para a tela perguntar, ao
 *  apagar, se é só deste mês ou deste em diante). */
export function ehRecorrente(despesa) {
  return !!(despesa && !despesa.curso_id && (despesa.recorrente || despesa.serie_id));
}

/** Apaga só esta despesa. Se for de uma série recorrente, os próximos
 *  meses continuam vindo normalmente. */
export async function removerDespesa(id) {
  const { error } = await supabase.from('despesas_consultorio').delete().eq('id', id);
  if (error) throw error;
  esquecerConferencia();
}

/** "Apagar deste mês em diante": apaga esta despesa e as dos meses
 *  seguintes da mesma série, e a série para de repetir. Os meses
 *  anteriores continuam lançados (já foram pagos). */
export async function encerrarRecorrencia(despesa) {
  const serieId = despesa.serie_id || despesa.id;
  const daSerie = `id.eq.${serieId},serie_id.eq.${serieId}`;
  const { error } = await supabase
    .from('despesas_consultorio')
    .delete()
    .or(daSerie)
    .gte('data', despesa.data);
  if (error) throw error;
  const { error: erroParar } = await supabase
    .from('despesas_consultorio')
    .update({ recorrente: false })
    .or(daSerie);
  if (erroParar) throw erroParar;
  esquecerConferencia();
}

/**
 * Assinatura do app + créditos de IA COMPRADOS avulsamente no mês (via
 * recarga no Mercado Pago), pra aparecer como um resumo automático no topo
 * da tela Pagamentos — não vira linha manual na tabela `despesas_consultorio`
 * (evitaria duplicar/dessincronizar com o que o mercadopago-webhook e as
 * Edge Functions de IA já gravam sozinhas).
 *
 * Deliberadamente NÃO soma o consumo de crédito (`tipo` 'relatorio'/'busca'/
 * 'transcricao') — isso é só uso do saldo já pago, não é uma despesa nova
 * naquele mês. E também não soma a renovação mensal da assinatura (`tipo`
 * 'renovacao') — esse crédito já está embutido no valor de "Assinatura"
 * logo acima, contá-lo de novo aqui duplicaria a despesa. Só a recarga
 * avulsa (`tipo` 'recarga_avulsa') é dinheiro novo saindo do bolso naquele
 * mês especificamente.
 */
/** Total de Saídas de um mês (1-12): despesas lançadas mais assinatura e
 *  créditos comprados. A mesma conta da tela de Saídas e do botão da aba
 *  Financeiro — num lugar só, para os dois nunca divergirem. */
export function somarSaidas(despesas, resumoSistema) {
  const manual = (despesas || []).reduce((soma, d) => soma + Number(d.valor || 0), 0);
  const sistema = (resumoSistema?.assinaturaValorBRL || 0) + (resumoSistema?.creditosCompradosBRL || 0);
  return manual + sistema;
}

export async function getTotalSaidasDoMes(ano, mes) {
  const [lista, resumo] = await Promise.all([
    listarDespesas(ano, mes),
    getResumoAssinaturaECreditosDoMes(ano, mes),
  ]);
  return somarSaidas(lista, resumo);
}

export async function getResumoAssinaturaECreditosDoMes(ano, mes) {
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session.user.id;

  const { data: perfil, error: erroPerfil } = await supabase
    .from('profiles')
    .select('assinatura_plano, assinatura_valor_mensal_equivalente, assinatura_ciclo_inicio, assinatura_expira_em')
    .eq('id', userId)
    .single();
  if (erroPerfil) throw erroPerfil;

  const inicio = new Date(ano, mes - 1, 1);
  const fim = new Date(ano, mes, 1);
  const { data: recargas, error: erroRecargas } = await supabase
    .from('uso_ia')
    .select('custo_estimado')
    .eq('user_id', userId)
    .eq('tipo', 'recarga_avulsa')
    .gte('criado_em', inicio.toISOString())
    .lt('criado_em', fim.toISOString());
  if (erroRecargas) throw erroRecargas;

  // Recarga é gravada com custo_estimado negativo (crédito somado ao saldo,
  // não gasto) — Math.abs traz de volta o valor positivo comprado.
  const creditosCompradosUsd = (recargas || []).reduce((soma, u) => soma + Math.abs(Number(u.custo_estimado || 0)), 0);

  // `assinatura_valor_mensal_equivalente` é um snapshot do plano ATUAL do
  // profile, não um histórico por mês — sem esta checagem, a linha
  // "Assinatura" aparecia igual em qualquer mês navegado (inclusive
  // passado/futuro fora do ciclo pago), mesmo quando não havia assinatura
  // ativa naquele período. Só mostra o valor se o mês consultado tiver
  // sobreposição com o ciclo pago [ciclo_inicio, expira_em).
  const cicloInicio = perfil?.assinatura_ciclo_inicio ? new Date(perfil.assinatura_ciclo_inicio) : null;
  const expiraEm = perfil?.assinatura_expira_em ? new Date(perfil.assinatura_expira_em) : null;
  const assinaturaAtivaNoMes = !!(cicloInicio && expiraEm && cicloInicio < fim && expiraEm > inicio);

  return {
    plano: perfil?.assinatura_plano || null,
    assinaturaValorBRL: assinaturaAtivaNoMes ? Number(perfil?.assinatura_valor_mensal_equivalente || 0) : 0,
    creditosCompradosBRL: usdParaBRL(creditosCompradosUsd),
  };
}
