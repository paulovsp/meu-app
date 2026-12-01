// A qual mês uma cobrança se refere, e em que dia ela vence.
//
// Cobrança mensal VARIÁVEL cobre as sessões já feitas. Quem recebe no
// começo do mês está cobrando o mês anterior, que fechou. Até 05/09/2026 o
// app somava sempre as sessões do MESMO mês da cobrança, então para a
// maioria dos analisantes o valor exibido era o do mês errado.
//
// Quem paga no último dia do mês — ou no dia da última sessão — paga as
// sessões daquele mesmo mês, no fim dele. Mas, por decisão do Paulo
// (01/12/2026), esse pagamento é CONTABILIZADO em Cobranças e Entradas no
// mês seguinte, junto com quem paga no começo do mês: as sessões de
// novembro, pagas em 30/11, entram nas Cobranças e Entradas de dezembro.
// Por isso esses modos também têm `mesAnterior: true` — o que muda é só o
// dia em que aparecem (dia 1 do mês em que contam, ver diaNaCobranca).
//
// Cobrança por sessão não tem esse deslocamento: paga-se no ato ou poucos
// dias depois, sessão a sessão.

/** Modos de dia de pagamento oferecidos na ficha. `mesAnterior` diz se a
 *  cobrança de um mês se refere às sessões do mês anterior (hoje, todos os
 *  modos). `pagoNoFimDoMes` marca quem paga no fim do próprio mês das
 *  sessões, mas é contabilizado no mês seguinte. */
export const MODOS_DIA_PAGAMENTO = [
  { id: 'dia_fixo', label: 'Dia fixo do mês', mesAnterior: true, pagoNoFimDoMes: false },
  { id: 'quinto_dia_util', label: 'Quinto dia útil do mês', mesAnterior: true, pagoNoFimDoMes: false },
  { id: 'ultima_sessao', label: 'Dia da última sessão do mês', mesAnterior: true, pagoNoFimDoMes: true },
  { id: 'ultimo_dia', label: 'Último dia do mês', mesAnterior: true, pagoNoFimDoMes: true },
];

/** Atalhos oferecidos no formulário para o modo de dia fixo. */
export const DIAS_FIXOS_SUGERIDOS = [1, 5, 10];

/**
 * Dia digitado que, na prática, significa "último dia do mês".
 *
 * 30 e 31 não são um dia fixo qualquer: quem cobra aí está fechando o mês,
 * não abrindo o seguinte — e mês nenhum tem 31 dias sempre (fevereiro não
 * tem nem 30). Tratar como dia fixo faria a cobrança sumir ou cair no mês
 * errado. Digitar 30 ou 31 passa a selecionar o modo "último dia do mês",
 * que paga as sessões do próprio mês (contabilizadas no mês seguinte).
 */
export function modoParaDiaDigitado(dia) {
  return Number(dia) >= 30 ? 'ultimo_dia' : 'dia_fixo';
}

function modo(id) {
  return MODOS_DIA_PAGAMENTO.find((m) => m.id === id) || MODOS_DIA_PAGAMENTO[0];
}

/**
 * Mês cujas sessões aquela cobrança cobre.
 *
 * Recebe o mês em que o pagamento ACONTECE e devolve `{ ano, mes }` do mês
 * de competência — o mês das sessões que estão sendo pagas.
 *
 * Só vale para cobrança mensal (fixa ou variável). Por sessão não desloca:
 * cada sessão é cobrada por si.
 */
export function mesDeCompetencia(ano, mesIndex, diaPagamentoModo) {
  if (!modo(diaPagamentoModo).mesAnterior) return { ano, mes: mesIndex };
  return mesIndex === 0 ? { ano: ano - 1, mes: 11 } : { ano, mes: mesIndex - 1 };
}

/** O inverso: dado um mês de sessões, em que mês ele será cobrado. Usado
 *  para responder "quanto entra neste mês" a partir do que foi atendido. */
export function mesDeCobranca(ano, mesIndex, diaPagamentoModo) {
  if (!modo(diaPagamentoModo).mesAnterior) return { ano, mes: mesIndex };
  return mesIndex === 11 ? { ano: ano + 1, mes: 0 } : { ano, mes: mesIndex + 1 };
}

function ultimoDiaDoMes(ano, mesIndex) {
  return new Date(ano, mesIndex + 1, 0).getDate();
}

/** Quinto dia ÚTIL: conta de segunda a sexta, ignorando fins de semana.
 *  Feriado não entra — o app não tem calendário de feriados, e chutar um
 *  seria pior que assumir dia útil. */
function quintoDiaUtil(ano, mesIndex) {
  let uteis = 0;
  const ultimo = ultimoDiaDoMes(ano, mesIndex);
  for (let dia = 1; dia <= ultimo; dia += 1) {
    const semana = new Date(ano, mesIndex, dia).getDay();
    if (semana !== 0 && semana !== 6) uteis += 1;
    if (uteis === 5) return dia;
  }
  return ultimo;
}

/**
 * Em que dia daquele mês a cobrança vence.
 *
 * `dataUltimaSessao` (ISO) só é usada no modo 'ultima_sessao'; sem ela —
 * mês sem sessão nenhuma —, cai no último dia do mês, que é o mais próximo
 * do que aquele modo significa.
 *
 * Dia fixo maior que o tamanho do mês cai no último dia real: dia 31 em
 * abril vence dia 30, nunca desaparece.
 */
export function diaDeVencimento(ano, mesIndex, { diaPagamento, diaPagamentoModo, dataUltimaSessao } = {}) {
  const ultimo = ultimoDiaDoMes(ano, mesIndex);
  switch (modo(diaPagamentoModo).id) {
    case 'ultimo_dia':
      return ultimo;
    case 'quinto_dia_util':
      return quintoDiaUtil(ano, mesIndex);
    case 'ultima_sessao': {
      if (!dataUltimaSessao) return ultimo;
      const dia = Number(String(dataUltimaSessao).split('-')[2]);
      return Number.isFinite(dia) ? Math.min(dia, ultimo) : ultimo;
    }
    default:
      return diaPagamento ? Math.min(Number(diaPagamento), ultimo) : ultimo;
  }
}

/** Quem paga no fim do próprio mês das sessões (último dia ou dia da
 *  última sessão) e é contabilizado no mês seguinte. */
export function pagaNoFimDoMes(diaPagamentoModo) {
  return modo(diaPagamentoModo).pagoNoFimDoMes;
}

/** Modo que não depende de um número digitado: o dia sai do calendário ou
 *  da agenda. Esses analisantes têm `dia_pagamento` vazio e mesmo assim
 *  precisam aparecer em Cobranças e Entradas. */
export function modoSemDiaFixo(diaPagamentoModo) {
  return modo(diaPagamentoModo).id !== 'dia_fixo';
}

/**
 * Dia em que a cobrança aparece na lista do mês em que é CONTABILIZADA.
 *
 * Para quem paga no fim do mês das sessões, o pagamento já aconteceu (ou
 * devia ter acontecido) antes de o mês contabilizado começar: aparece no
 * dia 1. Para os demais, é o próprio dia de vencimento naquele mês.
 */
export function diaNaCobranca(ano, mesIndex, opcoes = {}) {
  if (pagaNoFimDoMes(opcoes.diaPagamentoModo)) return 1;
  return diaDeVencimento(ano, mesIndex, opcoes);
}

/** Rótulo curto pra tela dizer a que mês a cobrança se refere. */
export function rotuloCompetencia(diaPagamentoModo) {
  return modo(diaPagamentoModo).mesAnterior ? 'mês anterior' : 'mês corrente';
}

/** Frase da ficha explicando o que o modo escolhido faz. */
export function resumoDiaPagamento(diaPagamentoModo) {
  if (pagaNoFimDoMes(diaPagamentoModo)) {
    return 'Paga as sessões no fim do próprio mês; o valor entra em Cobranças e Entradas no mês seguinte.';
  }
  return 'Cobra as sessões do mês anterior.';
}

/** Como a ficha mostra o dia de pagamento ("Todo dia 10", "Último dia do
 *  mês"...). Devolve null quando não há nada definido. */
export function descricaoDiaPagamento(paciente) {
  if (!paciente) return null;
  const m = modo(paciente.dia_pagamento_modo);
  if (m.id !== 'dia_fixo') return m.label;
  return paciente.dia_pagamento ? `Todo dia ${paciente.dia_pagamento}` : null;
}

// ── Sessões que entram na conta ──────────────────────────────────────────
// Cobrança mensal variável soma o que foi ATENDIDO, não o que estava na
// grade. As regras, que valem igual para os dois lados (previsão e valor
// cobrado):
//   realizado     -> cobra
//   nao_realizado -> cobra (falta do analisante não desobriga)
//   cancelado     -> NÃO cobra
//   agendado      -> ainda conta como previsto: a sessão está de pé até
//                    alguém dizer o contrário. Vira cobrança ou some
//                    conforme for confirmada.
export const STATUS_COBRAVEIS = ['realizado', 'nao_realizado'];
export const STATUS_PREVISTOS = ['realizado', 'nao_realizado', 'agendado'];

export function sessaoEhCobravel(status) {
  return STATUS_COBRAVEIS.includes(status);
}

export function sessaoContaComoPrevista(status) {
  return STATUS_PREVISTOS.includes(status);
}
