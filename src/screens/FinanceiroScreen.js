import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Animated, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  getPlanoFinanceiro, getRecebimentosDoMes, calcularStatusGeralRecebimentos,
  calcularStatusItemRecebimento, filtrarRecebimentosMensais, getSessoesPagasNoIntervalo,
  formatarMoeda, valorEntradaDoMes, sessoesEntradaDoMes, totalEntradasDoMes,
} from '../services/database';
import { mensagemDeErro } from '../services/erros';
import { useSwipeHorizontal } from '../hooks/useSwipeHorizontal';
import MenuLateral from '../components/MenuLateral';
import CabecalhoTela from '../components/CabecalhoTela';
import { CLINICA_BUTTONS, ADMIN_BUTTONS } from '../constants/menuBotoes';

const DIAS_LABEL = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const PERIODOS = [
  { valor: 'diario',  label: 'Diário'  },
  { valor: 'semanal', label: 'Semanal' },
  { valor: 'mensal',  label: 'Mensal'  },
];

function labelModalidade(modality) {
  if (modality === 'online') return 'Online';
  if (modality === 'presencial') return 'Presencial';
  return 'Ambos';
}

function toISO(date) {
  const ano = date.getFullYear();
  const mes = String(date.getMonth() + 1).padStart(2, '0');
  const dia = String(date.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function getInicioSemana(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function getFimSemana(inicioSemana) {
  const fim = new Date(inicioSemana);
  fim.setDate(fim.getDate() + 6);
  return fim;
}

function addDias(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

// Pior status entre uma lista (vermelho > amarelo > verde) — mesmo critério
// de calcularStatusGeralRecebimentos, aplicado à previsão de sessões por
// sessão (diário/semanal), que não passa pela tabela `pagamentos` do mesmo
// jeito que a cobrança mensal.
function piorStatus(statuses) {
  if (statuses.includes('vermelho')) return 'vermelho';
  if (statuses.includes('amarelo')) return 'amarelo';
  return 'verde';
}

// Status por ocorrência de sessão avulsa (cobrança "por sessão"): verde se
// já paga; senão, vermelho só se a data já passou (antes de hoje) — o
// próprio dia da sessão ainda conta como "não vencido", mesmo padrão usado
// pra cobrança mensal (calcularStatusItemRecebimento).
function statusSessaoPorData(dataISO, hojeISO, paga) {
  if (paga) return 'verde';
  return dataISO < hojeISO ? 'vermelho' : 'amarelo';
}

function CardTotal({ label, valor, cor, flex }) {
  // O cartão do "Recebido" (Diário, Semanal e Mensal) é o número que o
  // analista quer ler de relance: fundo de cor viva (verde, amarelo ou
  // laranja, conforme a situação) e texto quase preto, sempre com contraste
  // de 7:1 ou mais. O cartão do "Previsto" (sem cor) continua sálvia com
  // texto branco.
  const destaque = cor ? DESTAQUE[cor] || DESTAQUE.verde : null;
  return (
    <View
      style={[
        s.cardTotal,
        flex && { flex: 1 },
        destaque && { backgroundColor: destaque.fundo },
      ]}
    >
      <Text style={[s.cardTotalLabel, destaque && { color: destaque.texto, opacity: 0.85 }]}>{label}</Text>
      <Text
        style={[s.cardTotalValor, destaque && [s.cardTotalValorDestaque, { color: destaque.texto }]]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {formatarMoeda(valor)}
      </Text>
    </View>
  );
}

// Cores vivas do cartão "Recebido": tudo recebido (verde), falta receber
// mas nada vencido (amarelo), algo em atraso (laranja).
const DESTAQUE = {
  verde: { fundo: '#2FD07A', texto: '#06301A' },
  amarelo: { fundo: '#FFC21A', texto: '#2E1F00' },
  vermelho: { fundo: '#FF7A3D', texto: '#2B0B00' },
};

const COR_VALOR = {
  verde: '#44745B',
  amarelo: '#7D6540',
  vermelho: '#975451',
};

function LinhaItem({ icon, titulo, subtitulo, valor, cor }) {
  return (
    <View style={s.linha}>
      <View style={s.linhaIconBadge}>
        <Ionicons name={icon} size={18} color="#497363" />
      </View>
      <View style={s.linhaInfo}>
        <Text style={s.linhaTitulo} numberOfLines={1}>{titulo}</Text>
        {subtitulo ? <Text style={s.linhaSubtitulo}>{subtitulo}</Text> : null}
      </View>
      <Text style={[s.linhaValor, { color: COR_VALOR[cor] || COR_VALOR.verde }]}>{formatarMoeda(valor)}</Text>
    </View>
  );
}

function subtituloEntrada(item) {
  const n = sessoesEntradaDoMes(item);
  const palavra = n === 1 ? 'sessão' : 'sessões';
  if (item.tipo_cobranca === 'por_sessao') {
    const aFazer = item.sessoesFuturas ? ' (' + item.sessoesFuturas + ' a fazer)' : '';
    return n + ' ' + palavra + ' · por sessão' + aFazer;
  }
  const competencia = item.competenciaMes != null ? ' de ' + MESES_CURTO[item.competenciaMes] : '';
  const dia = item.pagoNoFimDoMes && item.competenciaMes != null
    ? ' · pago no fim de ' + MESES_CURTO[item.competenciaMes]
    : (item.dia_pagamento ? ' · recebe dia ' + item.dia_pagamento : '');
  return n + ' ' + palavra + competencia + dia;
}

function Vazio({ texto }) {
  return (
    <View style={s.vazio}>
      <Ionicons name="cash-outline" size={36} color="#A9A299" />
      <Text style={s.vazioTexto}>{texto}</Text>
    </View>
  );
}

const MESES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LABEL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

// Cor de um analisante num mês que não é o atual. As regras de
// calcularStatusItemRecebimento pressupõem "hoje"; para um mês navegado,
// passado é verde (pago) ou vermelho (não pago), futuro é amarelo.
function statusForaDoMesAtual(r, relacao) {
  if (r.recebido) return 'verde';
  return relacao === 'passado' ? 'vermelho' : 'amarelo';
}

export default function FinanceiroScreen() {
  const navigation = useNavigation();
  const [periodo, setPeriodo] = useState('mensal');
  // Recebimentos do mês, já com a regra de competência aplicada (quem paga
  // no começo do mês está pagando o mês anterior). É a MESMA fonte da tela
  // de Cobrança — antes esta tela somava a grade do mês exibido por conta
  // própria e dava um número diferente.
  const [recebimentosMes, setRecebimentosMes] = useState([]);
  const [plano, setPlano] = useState(null);
  // "Recebido" (item 8) — só faz sentido no período mensal, cruzado com a
  // tabela `pagamentos` (o previsto sozinho já vem do plano financeiro).
  const [totalRecebido, setTotalRecebido] = useState(0);
  const [corRecebimento, setCorRecebimento] = useState('verde');
  // Status (verde/amarelo/vermelho) de cada analisante de cobrança mensal,
  // pra colorir o valor na lista "Por analisante" com a mesma lógica dos
  // cards de cima — chave patient_id.
  const [statusPorPaciente, setStatusPorPaciente] = useState({});
  // Ocorrências (patient_id_data_horaInicio) de cobrança "por sessão" já
  // pagas nesta semana — cobre tanto a visão diária quanto a semanal.
  const [sessoesPagas, setSessoesPagas] = useState(new Set());
  const [menuAberto, setMenuAberto] = useState(false);
  // Mês exibido na visão mensal (0-11). Diário e semanal são sempre "hoje".
  const hojeInicial = new Date();
  const [anoSel, setAnoSel] = useState(hojeInicial.getFullYear());
  const [mesSel, setMesSel] = useState(hojeInicial.getMonth());
  const [carregandoMes, setCarregandoMes] = useState(false);

  function mudarMes(delta) {
    let novoMes = mesSel + delta;
    let novoAno = anoSel;
    if (novoMes > 11) { novoMes = 0; novoAno += 1; }
    if (novoMes < 0) { novoMes = 11; novoAno -= 1; }
    setMesSel(novoMes);
    setAnoSel(novoAno);
  }

  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          const hoje = new Date();
          const inicioSemana = getInicioSemana(hoje);
          const fimSemana = getFimSemana(inicioSemana);
          setCarregandoMes(true);
          const [planoResultado, recebimentos, pagas] = await Promise.all([
            getPlanoFinanceiro(hoje, { ajustarPelaAgenda: true }),
            getRecebimentosDoMes(anoSel, mesSel),
            getSessoesPagasNoIntervalo(toISO(inicioSemana), toISO(fimSemana)),
          ]);
          const ehMesAtual = anoSel === hoje.getFullYear() && mesSel === hoje.getMonth();
          const ehPassado = anoSel < hoje.getFullYear() || (anoSel === hoje.getFullYear() && mesSel < hoje.getMonth());
          const relacao = ehMesAtual ? 'atual' : (ehPassado ? 'passado' : 'futuro');
          setPlano(planoResultado);
          setSessoesPagas(pagas);

          // "Recebido" mensal só considera cobrança mensal/mensal-fixo — por
          // sessão tem sua própria dinâmica (diário/semanal), separada aqui.
          const recebimentosMensais = filtrarRecebimentosMensais(recebimentos);
          // Entradas do mês: TODOS os analisantes, inclusive quem paga por
          // sessão (antes ficavam de fora do total). Por sessão entra quem
          // tem sessão feita OU por fazer no mês.
          setRecebimentosMes(recebimentos.filter((r) => valorEntradaDoMes(r) > 0));
          // "Recebido" soma o que de fato entrou. Na cobrança por sessão isso
          // é o valor das sessões já pagas — contar só quem está 100% quitado
          // (r.recebido) escondia todo pagamento parcial, que é o caso comum
          // de quem paga sessão a sessão.
          setTotalRecebido(recebimentosMensais.reduce((acc, r) => {
            if (r.tipo_cobranca === 'por_sessao') return acc + (r.valorRecebido || 0);
            return r.recebido ? acc + (r.valorPrevisto || 0) : acc;
          }, 0));
          const mapa = {};
          if (relacao === 'atual') {
            setCorRecebimento(calcularStatusGeralRecebimentos(recebimentosMensais));
            recebimentosMensais.forEach((r) => { mapa[r.patient_id] = calcularStatusItemRecebimento(r); });
          } else {
            setCorRecebimento(piorStatus(recebimentos.map((r) => statusForaDoMesAtual(r, relacao))));
            recebimentos.forEach((r) => { mapa[r.patient_id] = statusForaDoMesAtual(r, relacao); });
          }
          setStatusPorPaciente(mapa);
        } catch (e) {
          Alert.alert('Erro ao carregar', mensagemDeErro(e));
        } finally {
          setCarregandoMes(false);
        }
      })();
    }, [anoSel, mesSel])
  );

  // Deslize horizontal troca de período (diário ⇄ semanal ⇄ mensal),
  // seguindo a ordem de PERIODOS — mesma sensação de arraste ao vivo
  // usada na Início e na Agenda.
  const indicePeriodo = PERIODOS.findIndex((p) => p.valor === periodo);
  const { panHandlers, animatedStyle } = useSwipeHorizontal({
    onSwipeLeft: () => {
      if (indicePeriodo < PERIODOS.length - 1) setPeriodo(PERIODOS[indicePeriodo + 1].valor);
    },
    onSwipeRight: () => {
      if (indicePeriodo > 0) setPeriodo(PERIODOS[indicePeriodo - 1].valor);
    },
  });

  const acoesHeader = (
    <TouchableOpacity onPress={() => setMenuAberto(true)} style={{ padding: 6 }}>
      <Ionicons name="menu-outline" size={24} color="#FFFFFF" />
    </TouchableOpacity>
  );

  if (!plano) {
    return (
      <SafeAreaView style={s.container} edges={['bottom']}>
        <CabecalhoTela titulo="Entradas" onVoltar={() => navigation.goBack()} acoes={acoesHeader} />
        <View style={s.carregandoWrap}>
          <ActivityIndicator size="large" color="#497363" />
        </View>
      </SafeAreaView>
    );
  }

  const semAgenda = !plano.temAlgumHorario;

  return (
    <SafeAreaView style={s.container} edges={['bottom']}>
      <CabecalhoTela titulo="Entradas" onVoltar={() => navigation.goBack()} acoes={acoesHeader} />
      <View style={s.toggleWrap}>
        {PERIODOS.map((p) => (
          <TouchableOpacity
            key={p.valor}
            style={[s.toggleBtn, periodo === p.valor && s.toggleBtnAtivo]}
            onPress={() => setPeriodo(p.valor)}
          >
            <Text style={[s.toggleTxt, periodo === p.valor && s.toggleTxtAtivo]}>
              {p.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {periodo === 'mensal' && (
        <View style={s.mesRow}>
          <TouchableOpacity onPress={() => mudarMes(-1)} style={s.mesBtn} accessibilityLabel="Mês anterior">
            <Ionicons name="chevron-back" size={20} color="#497363" />
          </TouchableOpacity>
          <Text style={s.mesLabel}>{MESES_LABEL[mesSel]} {anoSel}</Text>
          <TouchableOpacity onPress={() => mudarMes(1)} style={s.mesBtn} accessibilityLabel="Próximo mês">
            <Ionicons name="chevron-forward" size={20} color="#497363" />
          </TouchableOpacity>
          {carregandoMes ? <ActivityIndicator size="small" color="#497363" style={{ marginLeft: 6 }} /> : null}
        </View>
      )}

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false} {...panHandlers}>
        <Animated.View style={animatedStyle}>
        {semAgenda ? (
          <Vazio texto={'Nenhum horário fixo com analisante vinculado ainda.\nCadastre a agenda e o preço da sessão na ficha do analisante para ver o plano financeiro aqui.'} />
        ) : (
          <>
            {periodo === 'diario' && (() => {
              const hojeISO = toISO(new Date());
              const itensPorSessao = plano.itensDiario
                .filter((item) => item.tipo_cobranca === 'por_sessao')
                .map((item) => {
                  const paga = sessoesPagas.has(`${item.patient_id}_${hojeISO}_${item.start_time}`);
                  return { ...item, cor: statusSessaoPorData(hojeISO, hojeISO, paga), paga };
                });
              const totalPrevisto = itensPorSessao.reduce((acc, item) => acc + item.preco, 0);
              const totalRecebidoHoje = itensPorSessao.filter((item) => item.paga).reduce((acc, item) => acc + item.preco, 0);
              const corGeral = piorStatus(itensPorSessao.map((item) => item.cor));

              return (
                <>
                  <View style={s.cardTotalRow}>
                    <CardTotal label={`Previsto hoje (${DIAS_LABEL[plano.diaSemanaHoje]})`} valor={totalPrevisto} flex />
                    <CardTotal label="Recebido hoje" valor={totalRecebidoHoje} cor={corGeral} flex />
                  </View>
                  <View style={s.secao}>
                    <Text style={s.secaoTitulo}>Sessões de hoje (pagamento por sessão)</Text>
                    {itensPorSessao.length === 0 ? (
                      <Vazio texto="Nenhuma sessão com pagamento por sessão prevista para hoje." />
                    ) : (
                      itensPorSessao.map((item, i) => (
                        <LinhaItem
                          key={`${item.patient_id}-${i}`}
                          icon="mic-outline"
                          titulo={item.nome}
                          subtitulo={`${item.start_time}${item.end_time ? `–${item.end_time}` : ''} · ${labelModalidade(item.modality)}`}
                          valor={item.preco}
                          cor={item.cor}
                        />
                      ))
                    )}
                  </View>
                </>
              );
            })()}

            {periodo === 'semanal' && (() => {
              const hojeISO = toISO(new Date());
              const inicioSemana = getInicioSemana(new Date());
              const itensPorSessao = plano.itensSemanal
                .filter((item) => item.tipo_cobranca === 'por_sessao')
                .map((item) => {
                  const dataItemISO = toISO(addDias(inicioSemana, item.day_of_week));
                  const paga = sessoesPagas.has(`${item.patient_id}_${dataItemISO}_${item.start_time}`);
                  return { ...item, cor: statusSessaoPorData(dataItemISO, hojeISO, paga), paga };
                });
              const totalPrevisto = itensPorSessao.reduce((acc, item) => acc + item.preco, 0);
              const totalRecebidoSemana = itensPorSessao.filter((item) => item.paga).reduce((acc, item) => acc + item.preco, 0);
              const corGeral = piorStatus(itensPorSessao.map((item) => item.cor));

              return (
                <>
                  <View style={s.cardTotalRow}>
                    <CardTotal label="Previsto esta semana" valor={totalPrevisto} flex />
                    <CardTotal label="Recebido esta semana" valor={totalRecebidoSemana} cor={corGeral} flex />
                  </View>
                  <View style={s.secao}>
                    <Text style={s.secaoTitulo}>Sessões da semana (pagamento por sessão)</Text>
                    {itensPorSessao.length === 0 ? (
                      <Vazio texto="Nenhuma sessão com pagamento por sessão prevista para esta semana." />
                    ) : (
                      itensPorSessao.map((item, i) => (
                        <LinhaItem
                          key={`${item.patient_id}-${i}`}
                          icon="calendar-outline"
                          titulo={item.nome}
                          subtitulo={`${DIAS_LABEL[item.day_of_week]} ${item.start_time}${item.end_time ? `–${item.end_time}` : ''} · ${labelModalidade(item.modality)}`}
                          valor={item.preco}
                          cor={item.cor}
                        />
                      ))
                    )}
                  </View>
                </>
              );
            })()}

            {periodo === 'mensal' && (() => {
              // "Neste mês" = o que ENTRA neste mês, não o que foi atendido
              // nele. Para quem paga no começo do mês, são as sessões do mês
              // anterior — por isso a fonte é a mesma da Cobrança, e não a
              // grade do mês exibido.
              const totalMensalFiltrado = totalEntradasDoMes(recebimentosMes);

              return (
                <>
                  <View style={s.cardTotalRow}>
                    <CardTotal label={'Previsto em ' + MESES_LABEL[mesSel].toLowerCase()} valor={totalMensalFiltrado} flex />
                    <CardTotal label="Recebido" valor={totalRecebido} cor={corRecebimento} flex />
                  </View>
                  <View style={s.secao}>
                    <Text style={s.secaoTitulo}>Por analisante</Text>
                    {recebimentosMes.length === 0 ? (
                      <Vazio texto="Nenhuma entrada prevista para este mês." />
                    ) : (
                      recebimentosMes.map((item) => (
                        <LinhaItem
                          key={item.patient_id}
                          icon="person-outline"
                          titulo={item.nome}
                          subtitulo={subtituloEntrada(item)}
                          valor={valorEntradaDoMes(item)}
                          cor={statusPorPaciente[item.patient_id]}
                        />
                      ))
                    )}
                  </View>
                </>
              );
            })()}
          </>
        )}
        </Animated.View>
      </ScrollView>

      <MenuLateral
        visible={menuAberto}
        onClose={() => setMenuAberto(false)}
        navigation={navigation}
        clinicaButtons={CLINICA_BUTTONS}
        adminButtons={ADMIN_BUTTONS}
        contextual={{
          titulo: 'Financeiro',
          itens: PERIODOS.map((p) => ({
            icon: periodo === p.valor ? 'radio-button-on-outline' : 'radio-button-off-outline',
            label: `Ver ${p.label.toLowerCase()}`,
            onPress: () => setPeriodo(p.valor),
          })),
        }}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F5F0' },
  carregandoWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  toggleWrap: {
    flexDirection: 'row',
    margin: 16,
    marginBottom: 8,
    backgroundColor: '#FDFCFA',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#EAE5DC',
  },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: 'center' },
  toggleBtnAtivo: { backgroundColor: '#497363' },
  toggleTxt: { fontSize: 13, fontWeight: '600', color: '#756E66', lineHeight: 19 },
  toggleTxtAtivo: { color: '#fff' },

  scroll: { paddingHorizontal: 16, paddingBottom: 32, gap: 16 },
  mesRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingBottom: 8 },
  mesBtn: { padding: 6 },
  mesLabel: { fontSize: 16, fontWeight: '500', color: '#302C28', minWidth: 140, textAlign: 'center', lineHeight: 23 },

  cardTotalRow: { flexDirection: 'column', gap: 12 },
  cardTotal: {
    backgroundColor: '#497363',
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTotalLabel: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.75)',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flexShrink: 1,
    marginRight: 12,
  },
  cardTotalValor: { fontSize: 26, color: '#fff', fontWeight: '600' },
  cardTotalValorDestaque: { fontSize: 28, fontWeight: '800', flexShrink: 1 },

  secao: {
    backgroundColor: '#FDFCFA',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EAE5DC',
  },
  secaoTitulo: {
    fontSize: 12,
    fontWeight: '500',
    color: '#8C857B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },

  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#EAE5DC',
  },
  linhaIconBadge: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: '#E3EAF1',
    alignItems: 'center', justifyContent: 'center',
    marginRight: 10,
  },
  linhaInfo: { flex: 1 },
  linhaTitulo: { fontSize: 14, fontWeight: '500', color: '#302C28', lineHeight: 20 },
  linhaSubtitulo: { fontSize: 12, color: '#8C857B', marginTop: 2, lineHeight: 17 },
  linhaValor: { fontSize: 14, fontWeight: '500', color: '#44745B', marginLeft: 8, lineHeight: 20 },

  vazio: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  vazioTexto: { fontSize: 13, color: '#8C857B', textAlign: 'center', lineHeight: 19 },
});
