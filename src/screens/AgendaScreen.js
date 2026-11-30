import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Dimensions,
  Animated,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import MenuLateral from '../components/MenuLateral';
import CabecalhoTela from '../components/CabecalhoTela';
import { CLINICA_BUTTONS, ADMIN_BUTTONS } from '../constants/menuBotoes';

import {
  getAvailabilitySlots,
  getAppointmentsByDateRange,
  getAppointmentsByDate,
  getPatientById,
  parsePreco,
  ensureAppointmentsForDate,
  getOrCreateAppointmentForSlot,
  getHorariosLiberadosNoIntervalo,
  temRelatoNaDataEmLote,
  slotAtivoNaData,
  horariosTemporariamenteLivres,
  getFerias,
} from '../services/database';
import {
  feriasDoAnalistaNaData, feriasNaData, horarioFicaEmFerias, formatarPeriodoFerias, STATUS_FERIAS,
} from '../services/ferias';
import ArteFerias from '../components/ArteFerias';
import { formatarValorMoeda } from '../services/currency';
import { horarioJaPassou, getEstadoCompromisso, ESTADO_LABEL } from '../services/compromissoStatus';
import { mensagemDeErro } from '../services/erros';
import { useSwipeHorizontal } from '../hooks/useSwipeHorizontal';
import { usePinchZoom } from '../hooks/usePinchZoom';
import { corTipoEvento, infoTipoEvento, ehTipoGrupo, TIPOS_EVENTO } from '../services/tiposEvento';
import { diaSemanaDeISO } from '../services/validacao';
import { getVersaoDaConta, temArquivo, VERSAO_COMPLETA } from '../services/versao';

const DIAS_LABEL = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const SCREEN_WIDTH = Dimensions.get('window').width;
// No computador os controles de cima (Diário/Semanal, semana, Novo
// horário, Férias) ficam numa barra só, e a semana ganha a altura toda.
const COMPUTADOR = Platform.OS === 'web';
const BarraDeCima = COMPUTADOR ? View : React.Fragment;
const LARGURA_MENU_WEB = 248; // o mesmo de src/web/larguraMaxima.js
const SLOT_HEIGHT_BASE = 34;

const COR_PRESENCIAL = '#C3DFCF'; // verde claro
const COR_ONLINE = '#44745B'; // verde escuro
// Horário temporariamente livre: o analisante não vem toda semana e esta
// semana não é dele (ver horariosTemporariamenteLivres).
const COR_TEMP_LIVRE = '#F2C94C'; // amarelo
const COR_TEMP_LIVRE_TEXTO = '#5C4A0E';
const COR_TEMP_LIVRE_FUNDO = '#FBF1CF';
// Férias (de um cliente, ou do analista quando ele escolhe ver os horários
// por baixo da arte): lavanda, longe do amarelo e do verde.
const COR_FERIAS = '#8E7BAA';
const COR_FERIAS_TEXTO = '#6E5A8A';
const COR_FERIAS_FUNDO = '#EEE8F5';

function dataCurtaBR(iso) {
  const [, m, d] = String(iso || '').split('-');
  return d && m ? `${d}/${m}` : '';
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
  const diaSemana = d.getDay();
  d.setDate(d.getDate() - diaSemana);
  return d;
}

function getFimSemana(date) {
  const fim = new Date(date);
  fim.setDate(fim.getDate() + 6);
  return fim;
}

function compararHorarios(a, b) {
  return (a.start_time || '').localeCompare(b.start_time || '');
}

/** Nome a exibir no card/slot — paciente único (individual), lista de
 * participantes (em grupo) ou o título livre ("Outros"), item J.23. */
function nomeExibicaoEvento({ tipo, patientNome, participantes, titulo }) {
  if (tipo === 'outros') return titulo || 'Outros';
  if (ehTipoGrupo(tipo)) {
    const nomes = (participantes || []).map((p) => p.nome).filter(Boolean);
    return nomes.length > 0 ? nomes.join(', ') : 'Grupo';
  }
  return patientNome || 'Paciente';
}

function labelModalidadeTexto(modality) {
  if (modality === 'online') return 'Online';
  if (modality === 'presencial') return 'Presencial';
  return 'Ambos';
}

/**
 * Renderiza a barra inferior do slot (usado na visão semanal, compacta).
 */
function BarraModalidade({ modality, fonte = 7 }) {
  // No computador a faixa diz a palavra inteira (no celular não cabe).
  if (COMPUTADOR && modality) {
    const online = modality === 'online';
    const ambos = modality === 'ambos' || modality === 'hibrido';
    if (!online && !ambos && modality !== 'presencial') return null;
    return (
      <View style={[styles.badge, { backgroundColor: online ? COR_ONLINE : COR_PRESENCIAL }]}>
        <Text style={[styles.badgeTxt, { fontSize: Math.max(fonte, 9), color: online ? '#FFFFFF' : '#2F4F3F' }]} numberOfLines={1}>
          {online ? 'Online' : ambos ? 'Presencial ou online' : 'Presencial'}
        </Text>
      </View>
    );
  }
  if (modality === 'online') {
    return (
      <View style={[styles.badge, { backgroundColor: COR_ONLINE }]}>
        <Text style={[styles.badgeTxt, { fontSize: fonte }]}>ON</Text>
      </View>
    );
  }

  if (modality === 'presencial') {
    return (
      <View style={[styles.badge, { backgroundColor: COR_PRESENCIAL }]}>
        <Text style={[styles.badgeTxt, { fontSize: fonte }]}>OFF</Text>
      </View>
    );
  }

  if (modality === 'ambos' || modality === 'hibrido') {
    return (
      <View style={[styles.badgeSplitContainer, { height: Math.max(6, Math.round(fonte * 0.7)) }]}>
        <View style={[styles.badgeSplitMeio, { backgroundColor: COR_PRESENCIAL }]} />
        <View style={[styles.badgeSplitMeio, { backgroundColor: COR_ONLINE }]} />
      </View>
    );
  }

  return null;
}

// Legenda das cores (só no computador, onde há espaço): o que cada cor
// de horário quer dizer e o que diz a faixa de baixo.
const LEGENDA_ESTADOS = [
  { cor: '#43A047', texto: 'Livre' },
  { cor: COR_TEMP_LIVRE, texto: 'Livre só nesta data' },
  { cor: COR_FERIAS, texto: 'Em férias' },
];
function LegendaAgenda() {
  return (
    <View style={styles.legenda} accessibilityRole="summary">
      {TIPOS_EVENTO.map((t) => (
        <View key={t.valor} style={styles.legendaItem}>
          <View style={[styles.legendaCor, { backgroundColor: t.cor }]} />
          <Text style={styles.legendaTxt}>{t.labelCurto}</Text>
        </View>
      ))}
      {LEGENDA_ESTADOS.map((e) => (
        <View key={e.texto} style={styles.legendaItem}>
          <View style={[styles.legendaCor, { backgroundColor: e.cor }]} />
          <Text style={styles.legendaTxt}>{e.texto}</Text>
        </View>
      ))}
      <View style={styles.legendaSeparador} />
      <View style={styles.legendaItem}>
        <View style={[styles.legendaFaixa, { backgroundColor: COR_PRESENCIAL }]} />
        <Text style={styles.legendaTxt}>Presencial</Text>
      </View>
      <View style={styles.legendaItem}>
        <View style={[styles.legendaFaixa, { backgroundColor: COR_ONLINE }]} />
        <Text style={styles.legendaTxt}>Online</Text>
      </View>
    </View>
  );
}

export default function AgendaScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  // ⚠️ CORRIGIDO (item 7): agenda mensal removida — só 'semanal' e 'diario'
  const [modoView, setModoView] = useState('semanal');
  const [dataRef, setDataRef] = useState(new Date());
  const [availability, setAvailability] = useState([]);
  const [appointments, setAppointments] = useState([]);
  // Horários apagados pontualmente ("só este horário") — chave
  // `${date}|${start_time}` — impede que o horário recorrente continue
  // aparecendo ocupado numa data específica que foi liberada de propósito.
  const [liberados, setLiberados] = useState(new Set());
  const [temTranscricaoMap, setTemTranscricaoMap] = useState({});
  const [ferias, setFerias] = useState([]);
  // Nas férias do analista a arte cobre a agenda; tocar em "ver horários"
  // mostra o que está por baixo (cada sessão marcada como férias).
  const [verHorariosNasFerias, setVerHorariosNasFerias] = useState(false);
  // Na versão Agenda não há relato clínico: sessão realizada é só
  // realizada, sem o aviso "sem relato".
  const [versao, setVersao] = useState(VERSAO_COMPLETA);
  useEffect(() => { getVersaoDaConta().then(setVersao).catch(() => {}); }, []);
  const [carregando, setCarregando] = useState(true);
  const [menuAberto, setMenuAberto] = useState(false);
  // Esconde da visão semanal os dias sem nenhum horário configurado nem
  // compromisso avulso — pensado pra quem não atende todo dia (ex: sem
  // sábado/domingo) e não quer ver colunas vazias ocupando espaço.
  // Dias sem nenhum horário (livre ou ocupado) saem da semana por padrão:
  // cada dia a menos é uma coluna mais larga e letras maiores. O olho no
  // topo mostra a semana inteira de volta.
  const [ocultarDiasVazios, setOcultarDiasVazios] = useState(true);
  // Área real da grade semanal (onLayout) — é dela que saem a largura das
  // colunas, a altura dos horários e o tamanho das letras.
  const [areaSemana, setAreaSemana] = useState(null);
  // Computador: refaz a conta da semana quando a janela muda de tamanho.
  const [, setTamanhoJanela] = useState(0);
  useEffect(() => {
    if (!COMPUTADOR || typeof window === 'undefined') return undefined;
    const aoMudar = () => setTamanhoJanela((n) => n + 1);
    window.addEventListener('resize', aoMudar);
    return () => window.removeEventListener('resize', aoMudar);
  }, []);

  const inicioSemana = useMemo(() => getInicioSemana(dataRef), [dataRef]);

  useFocusEffect(
    useCallback(() => {
      carregarDadosAgenda();
    }, [modoView, dataRef, inicioSemana])
  );

  async function carregarDadosAgenda() {
    setCarregando(true);
    try {
      const [disponibilidades, listaFerias] = await Promise.all([
        getAvailabilitySlots(),
        getFerias().catch(() => []),
      ]);
      setAvailability(disponibilidades || []);
      setFerias(listaFerias || []);

      if (modoView === 'diario') {
        const dataISO = toISO(dataRef);
        await ensureAppointmentsForDate(dataISO, dataRef.getDay());
        const [agendamentosDia, liberadosData] = await Promise.all([
          getAppointmentsByDate(dataISO),
          getHorariosLiberadosNoIntervalo(dataISO, dataISO),
        ]);
        setAppointments(agendamentosDia || []);
        setLiberados(new Set((liberadosData || []).map((l) => `${l.date}|${l.start_time}`)));

        // Uma consulta para o dia inteiro, não uma por analisante: a versão
        // anterior baixava o histórico clínico completo de cada um só pra
        // acender o indicador de "tem relato".
        const patientIdsUnicos = [...new Set(agendamentosDia.map((a) => a.patient_id).filter(Boolean))];
        setTemTranscricaoMap(await temRelatoNaDataEmLote(patientIdsUnicos, dataISO));
        return;
      }

      const fimSemana = getFimSemana(inicioSemana);
      const [agendamentosSemana, liberadosData] = await Promise.all([
        getAppointmentsByDateRange(toISO(inicioSemana), toISO(fimSemana)),
        getHorariosLiberadosNoIntervalo(toISO(inicioSemana), toISO(fimSemana)),
      ]);
      setAppointments(agendamentosSemana || []);
      setLiberados(new Set((liberadosData || []).map((l) => `${l.date}|${l.start_time}`)));
    } catch (e) {
      Alert.alert('Erro ao carregar agenda', mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }

  function mudarSemana(delta) {
    const novaData = new Date(dataRef);
    novaData.setDate(novaData.getDate() + delta * 7);
    setDataRef(novaData);
  }

  function mudarDia(delta) {
    const novaData = new Date(dataRef);
    novaData.setDate(novaData.getDate() + delta);
    setDataRef(novaData);
  }

  // ⚠️ NOVO (item 7): clicar no cabeçalho de um dia na semanal abre a
  // agenda diária automaticamente naquele dia.
  function abrirDiaEspecifico(data) {
    setDataRef(data);
    setModoView('diario');
  }

  // Deslize horizontal troca de dia (modo diário) ou de semana (modo
  // semanal) — mesma sensação de arraste ao vivo usada na Início.
  const { panHandlers, animatedStyle } = useSwipeHorizontal({
    onSwipeLeft: () => (modoView === 'diario' ? mudarDia(1) : mudarSemana(1)),
    onSwipeRight: () => (modoView === 'diario' ? mudarDia(-1) : mudarSemana(-1)),
  });

  // Zoom por pinça (2 dedos) na visão semanal: aumenta/diminui o tamanho
  // dos botões de horário pra facilitar a leitura. Só faz sentido na
  // semanal (a diária já usa cards grandes de largura total).
  const { escala: escalaSemanal, panHandlers: pinchPanHandlers, scaleAnim: pinchScaleAnim } = usePinchZoom({
    min: 0.6,
    max: 2.2,
  });
  // ─── Medidas da semana: o maior tamanho que cabe ─────────────────────
  //
  // Antes, coluna (1/7 da tela) e altura do horário (34) eram fixas, e a
  // fonte da hora tinha teto de 11 para caber nessa coluna estreita: com
  // três dias na semana sobrava espaço vazio e a letra continuava miúda.
  // Agora a largura é dividida só entre os dias mostrados, a altura entre
  // os horários do dia mais cheio, e as letras crescem até o limite do
  // que cabe (a hora "18:30" mede ~3 vezes a fonte em largura). O zoom de
  // pinça continua valendo por cima: multiplica a altura, e a coluna rola.
  function medirSemana(dias) {
    // No computador a medição da área (onLayout) não chega a tempo; a
    // conta usa a janela do navegador menos o menu e a barra de cima.
    const janela = COMPUTADOR && !areaSemana && typeof window !== 'undefined'
      ? { width: window.innerWidth - LARGURA_MENU_WEB - 2, height: window.innerHeight - 132 }
      : null;
    const largura = areaSemana?.width || janela?.width || SCREEN_WIDTH;
    const altura = areaSemana?.height || janela?.height || 0;
    const n = Math.max(1, dias.length);
    const colW = (largura - 16) / n - 2;
    const maxItens = Math.max(1, ...dias.map((d) => {
      const iso = toISO(d);
      return itensDoDia(iso, slotsDoDiaDaSemana(d.getDay(), iso)).length;
    }));
    const fCab = Math.max(10, Math.min(18, colW * 0.2));
    const cabH = 12 + fCab * 1.3 + (fCab - 1) * 1.3 + 1;
    const util = altura - 8 - 2 - cabH - 6;
    const porItem = altura > 0 ? util / maxItens - 3 : SLOT_HEIGHT_BASE;
    const slotH = Math.round(Math.min(170, Math.max(SLOT_HEIGHT_BASE, porItem)) * escalaSemanal);
    const fBadge = Math.max(7, Math.min(12, slotH * 0.11));
    const corpo = slotH - (fBadge + 4);
    const fH = Math.max(8, Math.min(28, (colW - 6) / 3.1, corpo * 0.42));
    const fN = Math.max(7, Math.min(fH * 0.8, corpo * 0.3));
    const linhasNome = corpo - fH * 1.25 >= fN * 1.25 * 2 ? 2 : 1;
    return { colW, slotH, fH, fN, fBadge, fCab, linhasNome };
  }

  // `dataISO` é obrigatório pra decidir corretamente horários avulsos
  // (só valem na própria data) e quinzenais/personalizados (só valem nas
  // semanas do ciclo de 4 marcadas em `recorrencia_semanas_ativas`) — sem
  // isso, um horário quinzenal apareceria toda semana igual a um semanal.
  function slotsDoDiaDaSemana(diaSemana, dataISO) {
    return availability
      .filter((slot) => slot.day_of_week === diaSemana && slotAtivoNaData(slot, dataISO))
      .sort(compararHorarios);
  }

  function buscarCompromissoDoSlot(dataISO, slot) {
    return appointments.find((appointment) => {
      return (
        appointment.date === dataISO &&
        appointment.start_time === slot.start_time
      );
    });
  }

  // "Apagar só este horário" (item 1, v16) marca essa data+horário como
  // liberada — o horário recorrente segue valendo pras outras semanas, mas
  // nessa data específica mostra livre e permite marcar outra coisa (ver
  // MarcarHorarioAvulsoScreen), em vez de reabrir o horário recorrente.
  function estaLiberado(dataISO, startTime) {
    return liberados.has(`${dataISO}|${startTime}`);
  }

  function feriasDoAnalista(dataISO) {
    return feriasDoAnalistaNaData(ferias, dataISO);
  }

  // A arte cobre o dia? Só nas férias do analista e enquanto ele não pediu
  // para ver os horários por baixo.
  function arteCobreODia(dataISO) {
    return !verHorariosNasFerias && !!feriasDoAnalista(dataISO);
  }

  function slotEmFerias(slot, dataISO, compromisso) {
    if (compromisso) return compromisso.status === STATUS_FERIAS;
    return horarioFicaEmFerias(slot, dataISO, ferias);
  }

  // "Férias até 31/01 · paga" — para o card do dia.
  function textoDasFerias(slot, dataISO) {
    const doAnalista = feriasDoAnalista(dataISO);
    const registro = doAnalista
      || ferias.find((f) => f.tipo === 'cliente' && f.patient_id === slot.patient_id
        && f.data_inicio <= dataISO && dataISO <= f.data_fim);
    if (!registro) return 'Férias';
    const quem = doAnalista ? 'Suas férias' : 'Férias';
    const situacao = slot.patient_id ? feriasNaData(ferias, slot.patient_id, dataISO) : null;
    const pagamento = situacao ? (situacao.paga ? ' · paga' : ' · não paga') : '';
    return `${quem} até ${dataCurtaBR(registro.data_fim)}${pagamento}`;
  }

  function abrirEdicaoHorario({ slot, dataISO, appointment }) {
    navigation.navigate('EditarHorario', {
      slotId: slot?.id || null,
      appointmentId: appointment?.id || null,
      date: dataISO || (slot ? null : toISO(dataRef)),
      startTime: appointment?.start_time || slot?.start_time || null,
      endTime: appointment?.end_time || slot?.end_time || null,
      dayOfWeek: slot?.day_of_week ?? diaSemanaDeISO(dataISO),
    });
  }

  // Usado nas duas visões (semanal e diária): horário ocupado sempre abre o
  // detalhe do compromisso primeiro (nunca direto a edição do horário
  // recorrente); livre continua abrindo a tela de disponibilidade. Na
  // semanal, o compromisso daquela data específica pode ainda não existir
  // (só a diária pré-cria todos ao carregar) — nesse caso é criado na hora.
  async function abrirCompromissoOuEdicao({ slot, dataISO }) {
    const compromisso = buscarCompromissoDoSlot(dataISO, slot);
    if (compromisso?.status === 'cancelado') {
      const nome = compromisso.patient_nome || compromisso.titulo;
      Alert.alert(
        'Horário livre',
        nome ? `A sessão de ${nome} neste horário foi cancelada.` : 'O compromisso deste horário foi cancelado.',
        [
          { text: 'Voltar', style: 'cancel' },
          { text: 'Ver a cancelada', onPress: () => navigation.navigate('DetalheCompromisso', { appointmentId: compromisso.id }) },
          {
            text: 'Marcar outro',
            onPress: () => navigation.navigate('MarcarHorarioAvulso', {
              dataISO,
              startTime: slot.start_time,
              endTime: slot.end_time,
              modality: slot.modality,
            }),
          },
        ]
      );
      return;
    }
    if (compromisso) {
      navigation.navigate('DetalheCompromisso', { appointmentId: compromisso.id });
      return;
    }
    if (estaLiberado(dataISO, slot.start_time)) {
      navigation.navigate('MarcarHorarioAvulso', {
        dataISO,
        startTime: slot.start_time,
        endTime: slot.end_time,
        modality: slot.modality,
      });
      return;
    }
    if (slot.patient_id || slot.tipo === 'outros' || ehTipoGrupo(slot.tipo)) {
      try {
        const criado = await getOrCreateAppointmentForSlot(slot, dataISO);
        if (criado) {
          navigation.navigate('DetalheCompromisso', { appointmentId: criado.id });
          return;
        }
      } catch (e) {
        Alert.alert('Erro ao abrir compromisso', mensagemDeErro(e));
        return;
      }
    }
    abrirEdicaoHorario({ slot, dataISO, appointment: compromisso });
  }

  async function abrirPaciente(appointment) {
    const patientId = appointment.patient_id;

    if (!patientId) {
      Alert.alert(
        'Paciente não encontrado',
        'Este agendamento não possui o campo patient_id vinculado.'
      );
      return;
    }

    let paciente;
    try {
      paciente = await getPatientById(patientId);
    } catch (e) {
      Alert.alert('Erro ao carregar paciente', mensagemDeErro(e));
      return;
    }

    if (!paciente) {
      Alert.alert(
        'Paciente não encontrado',
        'Não foi possível localizar a ficha deste paciente.'
      );
      return;
    }

    navigation.navigate('PatientDetail', {
      paciente,
      appointmentId: appointment.id,
    });
  }

  /**
   * Verde = livre | Vermelho = ocupado (com analisante vinculado).
   * A barra inferior indica a modalidade (presencial/online/ambos).
   * Usado na visão SEMANAL (compacta).
   */
  function renderSlotBotao({ slot, dataISO, key, m }) {
    const compromisso = buscarCompromissoDoSlot(dataISO, slot);
    const tipo = compromisso?.tipo || slot.tipo || 'sessao_individual';
    // Liberado (apagado pontualmente) e sem compromisso novo ainda criado
    // nessa data: mostra livre mesmo com o horário recorrente ocupado.
    // Sessão cancelada também libera o horário naquela data: aparece verde,
    // como quando é apagada — o lugar continua na grade, pronto pra outro
    // compromisso (ver abrirCompromissoOuEdicao).
    const cancelado = compromisso?.status === 'cancelado';
    const liberado = cancelado || (!compromisso && estaLiberado(dataISO, slot.start_time));
    const ocupado = !liberado && (!!compromisso || !!slot.patient_id || tipo === 'outros' || ehTipoGrupo(tipo));
    const modality = compromisso?.modality || slot.modality;
    const horario = slot.start_time;
    const emFerias = !liberado && slotEmFerias(slot, dataISO, compromisso);

    const nomePaciente = nomeExibicaoEvento({
      tipo,
      patientNome: compromisso?.patient_nome || compromisso?.patient_name || slot.patient_name,
      participantes: compromisso?.participantes || slot.participantes,
      titulo: compromisso?.titulo || slot.titulo,
    });

    return (
      <TouchableOpacity
        key={key}
        style={[
          styles.slotBtn,
          { height: m.slotH, backgroundColor: emFerias ? COR_FERIAS : (ocupado ? corTipoEvento(tipo) : '#43A047') },
        ]}
        onPress={() => abrirCompromissoOuEdicao({ slot, dataISO })}
        onLongPress={() => {
          if (compromisso) abrirPaciente(compromisso);
        }}
        activeOpacity={0.75}
      >
        <Text style={[styles.slotHorarioTxt, { fontSize: m.fH, lineHeight: Math.round(m.fH * 1.2) }]} numberOfLines={1}>
          {horario}
        </Text>

        {ocupado && (
          <Text
            style={[styles.slotPacienteTxt, { fontSize: m.fN, lineHeight: Math.round(m.fN * 1.2), marginBottom: m.fBadge + 2 }]}
            numberOfLines={m.linhasNome}
          >
            {emFerias ? `${nomePaciente} · férias` : nomePaciente}
          </Text>
        )}

        <BarraModalidade modality={modality} fonte={m.fBadge} />
      </TouchableOpacity>
    );
  }

  /**
   * ⚠️ NOVO (item 8): card limpo e maior para a visão DIÁRIA, aproveitando
   * o espaço disponível para mostrar mais informações do analisante
   * (telefone, modalidade, preço) quando o horário estiver ocupado.
   */
  function renderSlotDiarioCard({ slot, dataISO, key }) {
    const compromisso = buscarCompromissoDoSlot(dataISO, slot);
    const tipo = compromisso?.tipo || slot.tipo || 'sessao_individual';
    // Sessão cancelada também libera o horário naquela data: aparece verde,
    // como quando é apagada — o lugar continua na grade, pronto pra outro
    // compromisso (ver abrirCompromissoOuEdicao).
    const cancelado = compromisso?.status === 'cancelado';
    const liberado = cancelado || (!compromisso && estaLiberado(dataISO, slot.start_time));
    const ocupado = !liberado && (!!compromisso || !!slot.patient_id || tipo === 'outros' || ehTipoGrupo(tipo));
    const modality = compromisso?.modality || slot.modality;
    const eventoIndividual = tipo === 'sessao_individual' || tipo === 'supervisao_individual';
    const emFerias = !liberado && slotEmFerias(slot, dataISO, compromisso);

    const nomePaciente = nomeExibicaoEvento({
      tipo,
      patientNome: compromisso?.patient_nome || compromisso?.patient_name || slot.patient_name,
      participantes: compromisso?.participantes || slot.participantes,
      titulo: compromisso?.titulo || slot.titulo,
    });

    const telefone = eventoIndividual ? (compromisso?.patient_telefone || slot.patient_telefone || null) : null;
    const precoRaw = eventoIndividual ? (compromisso?.patient_preco || slot.patient_preco || null) : null;
    const precoMoeda = compromisso?.patient_preco_moeda || slot.patient_preco_moeda || 'BRL';
    const preco = precoRaw ? formatarValorMoeda(parsePreco(precoRaw), precoMoeda) : null;

    // Reserva com prazo (paralisação): sem isso, um horário que vai vencer
    // sozinho na semana que vem é indistinguível de um ocupado normal — e a
    // pessoa não tem como saber que aquilo vai se resolver.
    const reservadoAte = !compromisso && slot.patient_id && slot.reservado_ate
      ? slot.reservado_ate.split('-').reverse().slice(0, 2).join('/')
      : null;

    let estadoInfo = null;
    if (compromisso) {
      const temTranscricao = eventoIndividual && temArquivo(versao) ? !!temTranscricaoMap[compromisso.patient_id] : true;
      const horarioPassou = horarioJaPassou(dataISO, slot.end_time);
      const estado = getEstadoCompromisso({
        status: compromisso.status,
        temTranscricao,
        horarioPassou,
      });
      estadoInfo = ESTADO_LABEL[estado];
    }

    return (
      <TouchableOpacity
        key={key}
        style={[
          styles.diaCard,
          { borderLeftColor: emFerias ? COR_FERIAS : (ocupado ? corTipoEvento(tipo) : '#43A047') },
        ]}
        onPress={() => abrirCompromissoOuEdicao({ slot, dataISO })}
        onLongPress={() => {
          if (compromisso) abrirPaciente(compromisso);
        }}
        activeOpacity={0.75}
      >
        <View style={styles.diaCardTopo}>
          <Text style={styles.diaCardHorario}>
            {slot.start_time}
            {slot.end_time ? ` – ${slot.end_time}` : ''}
          </Text>
          <View
            style={[
              styles.diaCardStatus,
              { backgroundColor: emFerias ? COR_FERIAS_FUNDO : (ocupado ? '#F1E4E3' : '#E2EFE8') },
            ]}
          >
            <Text
              style={[
                styles.diaCardStatusTxt,
                { color: emFerias ? COR_FERIAS_TEXTO : (ocupado ? '#975451' : '#44745B') },
              ]}
            >
              {emFerias ? 'Férias' : (ocupado ? 'Ocupado' : 'Livre')}
            </Text>
          </View>
        </View>

        {ocupado ? (
          <View style={styles.diaCardCorpo}>
            <Text style={[styles.diaCardTipo, { color: corTipoEvento(tipo) }]}>
              {infoTipoEvento(tipo).labelCurto}
            </Text>
            <Text style={styles.diaCardNome} numberOfLines={1}>
              {nomePaciente || 'Analisante'}
            </Text>
            {emFerias && (
              <Text style={[styles.diaCardReservado, { color: COR_FERIAS_TEXTO }]}>
                {textoDasFerias(slot, dataISO)}
              </Text>
            )}
            {reservadoAte && (
              <Text style={styles.diaCardReservado}>
                Reservado até {reservadoAte} — depois fica livre
              </Text>
            )}
            <View style={styles.diaCardInfoRow}>
              {telefone ? (
                <Text style={styles.diaCardInfoItem}>{telefone}</Text>
              ) : null}
              {modality ? (
                <Text style={styles.diaCardInfoItem}>
                  {labelModalidadeTexto(modality)}
                </Text>
              ) : null}
              {preco ? (
                <Text style={styles.diaCardInfoItem}>{preco}</Text>
              ) : null}
            </View>
            {estadoInfo && !emFerias && (
              <Text style={[styles.diaCardEstado, { color: estadoInfo.cor }]}>
                ● {estadoInfo.texto}
              </Text>
            )}
          </View>
        ) : (
          <View>
            <Text style={styles.diaCardLivreTxt}>
              Horário disponível
              {modality ? ` · ${labelModalidadeTexto(modality)}` : ''}
            </Text>
            {cancelado && (
              <Text style={styles.diaCardReservado}>
                {nomePaciente ? `${nomePaciente}: sessão cancelada` : 'Sessão cancelada'}
              </Text>
            )}
          </View>
        )}
      </TouchableOpacity>
    );
  }

  // Horário de quem não vem toda semana, numa semana que não é dele: fica
  // amarelo e livre pra marcar outra coisa só nessa data (o horário dele
  // continua valendo nas semanas dele).
  function marcarNaFolga({ slot, dataISO }) {
    navigation.navigate('MarcarHorarioAvulso', {
      dataISO,
      startTime: slot.start_time,
      endTime: slot.end_time,
      modality: slot.modality,
    });
  }

  function nomeDoDonoDaFolga(slot) {
    return nomeExibicaoEvento({
      tipo: slot.tipo || 'sessao_individual',
      patientNome: slot.patient_name,
      participantes: slot.participantes,
      titulo: slot.titulo,
    });
  }

  // Próxima data em que o horário volta a valer (no máximo 4 semanas à
  // frente, o tamanho do ciclo).
  function proximaDataDoSlot(slot, dataISO) {
    const [a, mes, d] = dataISO.split('-').map(Number);
    for (let semana = 1; semana <= 4; semana++) {
      const data = new Date(a, mes - 1, d + semana * 7);
      if (slotAtivoNaData(slot, toISO(data))) {
        return `${String(data.getDate()).padStart(2, '0')}/${String(data.getMonth() + 1).padStart(2, '0')}`;
      }
    }
    return null;
  }

  function renderFolgaBotao({ slot, dataISO, key, m }) {
    return (
      <TouchableOpacity
        key={key}
        style={[styles.slotBtn, { height: m.slotH, backgroundColor: COR_TEMP_LIVRE }]}
        onPress={() => marcarNaFolga({ slot, dataISO })}
        activeOpacity={0.75}
      >
        <Text
          style={[styles.slotHorarioTxt, { color: COR_TEMP_LIVRE_TEXTO, fontSize: m.fH, lineHeight: Math.round(m.fH * 1.2) }]}
          numberOfLines={1}
        >
          {slot.start_time}
        </Text>
        <Text
          style={[styles.slotPacienteTxt, { color: COR_TEMP_LIVRE_TEXTO, fontSize: m.fN, lineHeight: Math.round(m.fN * 1.2), marginBottom: m.fBadge + 2 }]}
          numberOfLines={m.linhasNome}
        >
          Livre
        </Text>
        <BarraModalidade modality={slot.modality} fonte={m.fBadge} />
      </TouchableOpacity>
    );
  }

  function renderFolgaDiarioCard({ slot, dataISO, key }) {
    const nome = nomeDoDonoDaFolga(slot);
    const volta = proximaDataDoSlot(slot, dataISO);
    return (
      <TouchableOpacity
        key={key}
        style={[styles.diaCard, { borderLeftColor: COR_TEMP_LIVRE }]}
        onPress={() => marcarNaFolga({ slot, dataISO })}
        activeOpacity={0.75}
      >
        <View style={styles.diaCardTopo}>
          <Text style={styles.diaCardHorario}>
            {slot.start_time}
            {slot.end_time ? ` – ${slot.end_time}` : ''}
          </Text>
          <View style={[styles.diaCardStatus, { backgroundColor: COR_TEMP_LIVRE_FUNDO }]}>
            <Text style={[styles.diaCardStatusTxt, { color: COR_TEMP_LIVRE_TEXTO }]}>
              Temporariamente livre
            </Text>
          </View>
        </View>
        <Text style={styles.diaCardLivreTxt}>
          {nome ? `${nome} não tem sessão nesta semana` : 'Sem sessão nesta semana'}
          {volta ? ` · volta em ${volta}` : ''}
        </Text>
      </TouchableOpacity>
    );
  }

  // Tudo o que aparece num dia, na ordem do relógio: os horários recorrentes
  // do dia da semana e, entre eles, os compromissos que não batem com
  // nenhum horário recorrente (avulsos, ou um recorrente remarcado "só
  // este"). Um compromisso desses vira um slot virtual e entra na posição do
  // seu horário — não no fim da coluna, como acontecia quando os dois grupos
  // eram desenhados um depois do outro.
  function itensDoDia(dataISO, slots) {
    const semSlot = appointments
      .filter((a) => a.date === dataISO)
      .filter((appointment) => !slots.some((slot) => slot.start_time === appointment.start_time))
      .map((appointment) => ({
        slot: {
          id: `virtual-${appointment.id}`,
          start_time: appointment.start_time,
          end_time: appointment.end_time,
          modality: appointment.modality,
          tipo: appointment.tipo,
          titulo: appointment.titulo,
          participantes: appointment.participantes,
          day_of_week: diaSemanaDeISO(dataISO),
        },
        key: `virtual-${dataISO}-${appointment.id}`,
      }));
    const recorrentes = slots.map((slot) => ({ slot, key: `availability-${dataISO}-${slot.id}` }));
    const folgas = horariosTemporariamenteLivres(availability, dataISO, appointments)
      .filter((slot) => !estaLiberado(dataISO, slot.start_time))
      .map((slot) => ({ slot, folga: true, key: `folga-${dataISO}-${slot.id}` }));
    return [...recorrentes, ...semSlot, ...folgas].sort((a, b) => compararHorarios(a.slot, b.slot));
  }

  function renderColunaDia(data, m) {
    const dataISO = toISO(data);
    const diaSemana = data.getDay();
    const itens = itensDoDia(dataISO, slotsDoDiaDaSemana(diaSemana, dataISO));

    return (
      <View key={`day-${dataISO}`} style={[styles.colunaDia, { width: m.colW }]}>
        {/* ⚠️ NOVO (item 7): tocar no cabeçalho do dia abre a agenda diária */}
        <TouchableOpacity
          style={styles.diaHeader}
          onPress={() => abrirDiaEspecifico(data)}
          activeOpacity={0.6}
        >
          <Text style={[styles.diaHeaderSemana, { fontSize: m.fCab }]}>{DIAS_LABEL[diaSemana]}</Text>
          <Text style={[styles.diaHeaderData, { fontSize: m.fCab - 1 }]}>
            {String(data.getDate()).padStart(2, '0')}/
            {String(data.getMonth() + 1).padStart(2, '0')}
          </Text>
        </TouchableOpacity>

        <ScrollView
          style={styles.listaSlots}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
        >
          {itens.length === 0 && <Text style={styles.semHorarios}>—</Text>}

          {itens.map(({ slot, key, folga }) => (folga
            ? renderFolgaBotao({ slot, dataISO, key, m })
            : renderSlotBotao({ slot, dataISO, key, m })))}
        </ScrollView>
      </View>
    );
  }

  function diaTemAlgumHorario(data) {
    const dataISO = toISO(data);
    const temSlot = slotsDoDiaDaSemana(data.getDay(), dataISO).length > 0;
    const temCompromissoAvulso = appointments.some((a) => a.date === dataISO);
    const temFolga = horariosTemporariamenteLivres(availability, dataISO, appointments).length > 0;
    return temSlot || temCompromissoAvulso || temFolga;
  }

  function renderSemanal() {
    const todosOsDias = Array.from({ length: 7 }, (_, index) => {
      const data = new Date(inicioSemana);
      data.setDate(data.getDate() + index);
      return data;
    });

    const dias = ocultarDiasVazios ? todosOsDias.filter(diaTemAlgumHorario) : todosOsDias;

    if (dias.length === 0) {
      return (
        <View style={styles.semanaVaziaBox}>
          <Ionicons name="calendar-outline" size={32} color="#8C857B" />
          <Text style={styles.semanaVaziaTxt}>Nenhum horário nessa semana.</Text>
        </View>
      );
    }

    const m = medirSemana(dias);

    // Dias seguidos de férias do analista viram um bloco só: os cabeçalhos
    // dos dias continuam em cima, e a arte ocupa a largura de todos eles.
    const blocos = [];
    dias.forEach((d) => {
      const iso = toISO(d);
      const registro = arteCobreODia(iso) ? feriasDoAnalista(iso) : null;
      const ultimo = blocos[blocos.length - 1];
      if (registro && ultimo?.ferias?.id === registro.id) ultimo.dias.push(d);
      else blocos.push({ ferias: registro, dias: [d] });
    });

    return (
      <View style={styles.semanaContainer}>
        {blocos.map((bloco) => (bloco.ferias
          ? renderBlocoFerias(bloco, m)
          : bloco.dias.map((d) => renderColunaDia(d, m))))}
      </View>
    );
  }

  function abrirFerias() {
    navigation.navigate('Ferias');
  }

  function renderBlocoFerias({ ferias: registro, dias }, m) {
    const largura = dias.length * (m.colW + 2) - 2;
    return (
      <View key={`ferias-${toISO(dias[0])}`} style={[styles.colunaDia, styles.blocoFerias, { width: largura }]}>
        <View style={{ flexDirection: 'row' }}>
          {dias.map((data) => (
            <TouchableOpacity
              key={`cab-${toISO(data)}`}
              style={[styles.diaHeader, { flex: 1 }]}
              onPress={() => abrirDiaEspecifico(data)}
              activeOpacity={0.6}
            >
              <Text style={[styles.diaHeaderSemana, { fontSize: m.fCab }]}>{DIAS_LABEL[data.getDay()]}</Text>
              <Text style={[styles.diaHeaderData, { fontSize: m.fCab - 1 }]}>
                {String(data.getDate()).padStart(2, '0')}/
                {String(data.getMonth() + 1).padStart(2, '0')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ flex: 1, padding: 3 }}>
          <ArteFerias
            compacta={dias.length < 3}
            periodo={formatarPeriodoFerias(registro.data_inicio, registro.data_fim)}
            mensagem={dias.length >= 4 ? 'Bom descanso.' : null}
            onPress={abrirFerias}
            style={{ borderRadius: 6 }}
          />
        </View>
      </View>
    );
  }

  function renderDiario() {
    const dataISO = toISO(dataRef);
    const diaSemana = dataRef.getDay();
    const slots = slotsDoDiaDaSemana(diaSemana, dataISO);
    const semNadaHoje = itensDoDia(dataISO, slots).length === 0;
    const feriasHoje = feriasDoAnalista(dataISO);

    return (
      <View style={styles.diarioContainer}>
        <View style={styles.navDia}>
          <TouchableOpacity onPress={() => mudarDia(-1)} style={styles.navSetaBtn}>
            <Text style={styles.navSeta}>‹</Text>
          </TouchableOpacity>

          <Text style={styles.navTexto}>
            {dataRef.toLocaleDateString('pt-BR', {
              weekday: 'long',
              day: '2-digit',
              month: 'long',
            })}
          </Text>

          <TouchableOpacity onPress={() => mudarDia(1)} style={styles.navSetaBtn}>
            <Text style={styles.navSeta}>›</Text>
          </TouchableOpacity>
        </View>

        {feriasHoje && !verHorariosNasFerias ? (
          <View style={[styles.diarioArte, { paddingBottom: insets.bottom + 12 }]}>
            <ArteFerias
              periodo={formatarPeriodoFerias(feriasHoje.data_inicio, feriasHoje.data_fim)}
              onPress={abrirFerias}
            />
            <TouchableOpacity onPress={() => setVerHorariosNasFerias(true)} style={styles.linkFerias}>
              <Text style={styles.linkFeriasTxt}>Ver os horários deste dia</Text>
            </TouchableOpacity>
          </View>
        ) : (
        <ScrollView
          contentContainerStyle={[styles.diarioLista, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
        >
          {feriasHoje && (
            <TouchableOpacity onPress={() => setVerHorariosNasFerias(false)} style={styles.avisoFerias}>
              <Text style={styles.avisoFeriasTxt}>
                Suas férias: {formatarPeriodoFerias(feriasHoje.data_inicio, feriasHoje.data_fim)} · mostrar a arte
              </Text>
            </TouchableOpacity>
          )}
          {semNadaHoje && (
            <Text style={styles.semHorariosDia}>
              Não há disponibilidades cadastradas para este dia.
            </Text>
          )}

          {itensDoDia(dataISO, slots).map(({ slot, key, folga }) => (folga
            ? renderFolgaDiarioCard({ slot, dataISO, key })
            : renderSlotDiarioCard({ slot, dataISO, key })))}
        </ScrollView>
        )}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <CabecalhoTela
        titulo="Agenda"
        onVoltar={() => navigation.goBack()}
        acoes={(
          <TouchableOpacity onPress={() => setMenuAberto(true)} style={{ padding: 6 }}>
            <Ionicons name="menu-outline" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        )}
      />
      <BarraDeCima {...(COMPUTADOR ? { style: styles.barraComputador } : {})}>
      <View style={[styles.header, COMPUTADOR && styles.headerComputador]}>
        <TouchableOpacity
          style={[styles.viewBtn, modoView === 'diario' && styles.viewBtnAtivo]}
          onPress={() => setModoView('diario')}
        >
          <Text style={modoView === 'diario' ? styles.viewBtnTxtAtivo : styles.viewBtnTxt}>
            Diário
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.viewBtn, modoView === 'semanal' && styles.viewBtnAtivo]}
          onPress={() => setModoView('semanal')}
        >
          <Text style={modoView === 'semanal' ? styles.viewBtnTxtAtivo : styles.viewBtnTxt}>
            Semanal
          </Text>
        </TouchableOpacity>
      </View>

      {modoView === 'semanal' && (
        <View style={[styles.navSemana, COMPUTADOR && styles.navSemanaComputador]}>
          <TouchableOpacity onPress={() => mudarSemana(-1)}>
            <Text style={styles.navSeta}>‹</Text>
          </TouchableOpacity>

          <Text style={[styles.navTexto, COMPUTADOR && styles.navTextoComputador]}>
            Semana de{' '}
            {inicioSemana.toLocaleDateString('pt-BR', {
              day: '2-digit',
              month: '2-digit',
            })}
            {COMPUTADOR ? ` a ${new Date(inicioSemana.getFullYear(), inicioSemana.getMonth(), inicioSemana.getDate() + 6).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : ''}
            {Math.abs(escalaSemanal - 1) > 0.02 ? `  ·  zoom ${Math.round(escalaSemanal * 100)}%` : ''}
          </Text>

          <View style={styles.navSemanaDireita}>
            <TouchableOpacity onPress={() => mudarSemana(1)}>
              <Text style={styles.navSeta}>›</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setOcultarDiasVazios((v) => !v)}
              style={styles.ocultarVaziosBtn}
            >
              <Ionicons
                name={ocultarDiasVazios ? 'eye-off' : 'eye-off-outline'}
                size={16}
                color={ocultarDiasVazios ? '#497363' : '#8C857B'}
              />
              {COMPUTADOR ? (
                <Text style={styles.ocultarVaziosTxt}>
                  {ocultarDiasVazios ? 'Mostrar dias sem horário' : 'Esconder dias sem horário'}
                </Text>
              ) : null}
            </TouchableOpacity>
          </View>
        </View>
      )}

      {COMPUTADOR && modoView !== 'semanal' ? <View style={{ flex: 1 }} /> : null}
      <View style={[styles.linhaBotoes, COMPUTADOR && styles.linhaBotoesComputador]}>
        <TouchableOpacity
          style={[styles.btnNovoHorario, COMPUTADOR ? styles.btnNovoHorarioComputador : { flex: 1 }]}
          onPress={() =>
            navigation.navigate('EditarHorario', {
              date: toISO(dataRef),
              dayOfWeek: dataRef.getDay(),
            })
          }
        >
          <Text style={styles.btnNovoHorarioTxt}>+ Novo Horário</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btnFerias} onPress={abrirFerias}>
          <Ionicons name="sunny-outline" size={17} color="#497363" />
          <Text style={styles.btnFeriasTxt}>Férias</Text>
        </TouchableOpacity>
      </View>
      </BarraDeCima>
      {COMPUTADOR ? <LegendaAgenda /> : null}

      <Animated.View style={[{ flex: 1 }, animatedStyle]} {...panHandlers}>
        {carregando ? (
          <View style={styles.carregandoWrap}>
            <ActivityIndicator size="large" color="#497363" />
          </View>
        ) : (
          <>
            {modoView === 'semanal' && (
              <View
                style={{ flex: 1 }}
                {...pinchPanHandlers}
                onLayout={(e) => {
                  const { width, height } = e.nativeEvent.layout;
                  if (!areaSemana || Math.abs(areaSemana.width - width) > 1 || Math.abs(areaSemana.height - height) > 1) {
                    setAreaSemana({ width, height });
                  }
                }}
              >
                <Animated.View style={{ flex: 1, transform: [{ scaleY: pinchScaleAnim }] }}>
                  {renderSemanal()}
                </Animated.View>
              </View>
            )}
            {modoView === 'diario' && renderDiario()}
          </>
        )}
      </Animated.View>

      <MenuLateral
        visible={menuAberto}
        onClose={() => setMenuAberto(false)}
        navigation={navigation}
        clinicaButtons={CLINICA_BUTTONS}
        adminButtons={ADMIN_BUTTONS}
        contextual={{
          titulo: 'Agenda',
          itens: [
            { icon: modoView === 'semanal' ? 'today-outline' : 'calendar-outline', label: modoView === 'semanal' ? 'Ver dia' : 'Ver semana', onPress: () => setModoView(modoView === 'semanal' ? 'diario' : 'semanal') },
            { icon: 'time-outline', label: 'Disponibilidade', onPress: () => navigation.navigate('EditarHorario', {}) },
            { icon: 'sunny-outline', label: 'Férias', onPress: abrirFerias },
          ],
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Só no computador: uma barra única em cima da semana.
  barraComputador: {
    flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12,
    paddingHorizontal: 16, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: '#EAE5DC', backgroundColor: '#F7F5F0',
  },
  headerComputador: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, marginTop: 0, justifyContent: 'flex-start' },
  navSemanaComputador: { flex: 1, minWidth: 280, paddingHorizontal: 0, paddingVertical: 0, marginTop: 0, justifyContent: 'center' },
  linhaBotoesComputador: { marginTop: 0, marginBottom: 0, marginHorizontal: 0 },
  navTextoComputador: { textTransform: 'none', fontSize: 15 },
  ocultarVaziosTxt: { fontSize: 12, color: '#6B655C', marginLeft: 6 },
  legenda: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 6,
    paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#E8E2D6', backgroundColor: '#FBF9F5',
  },
  legendaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendaCor: { width: 12, height: 12, borderRadius: 3 },
  legendaFaixa: { width: 18, height: 6, borderRadius: 2, borderWidth: 1, borderColor: '#B9CFC2' },
  legendaTxt: { fontSize: 12, color: '#4E4941' },
  legendaSeparador: { width: 1, height: 14, backgroundColor: '#D9D2C5' },
  btnNovoHorarioComputador: { paddingVertical: 9, paddingHorizontal: 16 },
  container: { flex: 1, backgroundColor: '#FDFCFA' },
  header: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  viewBtn: { paddingVertical: 8, paddingHorizontal: 20, borderRadius: 8, backgroundColor: '#EAE5DC' },
  viewBtnAtivo: { backgroundColor: '#497363' },
  viewBtnTxt: { color: '#4E4941', fontSize: 13, lineHeight: 19 },
  viewBtnTxtAtivo: { color: '#FFFFFF', fontSize: 13, fontWeight: '500', lineHeight: 19 },
  btnNovoHorario: {
    padding: 12,
    backgroundColor: '#497363',
    borderRadius: 10,
    alignItems: 'center',
  },
  btnNovoHorarioTxt: { color: '#FFFFFF', fontWeight: '500' },
  linhaBotoes: { flexDirection: 'row', alignItems: 'center', marginTop: 12, marginBottom: 10, marginHorizontal: 12, gap: 8 },
  btnFerias: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 11, paddingHorizontal: 14,
    borderRadius: 10, borderWidth: 1, borderColor: '#A8CBBA', backgroundColor: '#E4EFE9',
  },
  btnFeriasTxt: { color: '#497363', fontWeight: '500' },
  blocoFerias: { backgroundColor: '#FBF6EE' },
  diarioArte: { flex: 1, paddingHorizontal: 16, paddingTop: 4 },
  linkFerias: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 12 },
  linkFeriasTxt: { color: '#497363', fontSize: 13, textDecorationLine: 'underline', lineHeight: 19 },
  avisoFerias: { backgroundColor: COR_FERIAS_FUNDO, borderRadius: 10, padding: 10, marginBottom: 12 },
  avisoFeriasTxt: { color: COR_FERIAS_TEXTO, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  navSemana: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginTop: 6,
  },
  navDia: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  navSetaBtn: { padding: 8 },
  navSeta: { fontSize: 30, color: '#497363', paddingHorizontal: 12 },
  navTexto: { fontWeight: '600', color: '#4E4941', textTransform: 'capitalize' },
  navSemanaDireita: { flexDirection: 'row', alignItems: 'center' },
  ocultarVaziosBtn: { padding: 8, marginLeft: 2, flexDirection: 'row', alignItems: 'center' },
  semanaContainer: { flex: 1, flexDirection: 'row', paddingHorizontal: 8, paddingBottom: 8 },
  semanaVaziaBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 40 },
  semanaVaziaTxt: { fontSize: 14, color: '#8C857B', lineHeight: 20 },
  colunaDia: {
    backgroundColor: '#FDFCFA',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#EAE5DC',
    marginHorizontal: 1,
  },
  diaHeader: {
    alignItems: 'center',
    paddingVertical: 6,
    backgroundColor: '#E3EAF1',
    borderBottomWidth: 1,
    borderBottomColor: '#C4D3E0',
  },
  diaHeaderSemana: { fontSize: 10, fontWeight: '500', color: '#302C28' },
  diaHeaderData: { fontSize: 9, color: '#756E66' },
  listaSlots: { padding: 3 },
  slotBtn: {
    height: SLOT_HEIGHT_BASE,
    borderRadius: 5,
    marginBottom: 3,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 2,
    position: 'relative',
    overflow: 'hidden',
  },
  slotHorarioTxt: { fontSize: 9, fontWeight: '500', color: '#FFFFFF' },
  slotPacienteTxt: { fontSize: 8, color: '#FFFFFF', maxWidth: '95%', textAlign: 'center' },
  badge: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingVertical: 1,
    alignItems: 'center',
  },
  badgeTxt: { fontSize: 7, fontWeight: '500', color: '#FFFFFF' },
  badgeSplitContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 6,
    flexDirection: 'row',
  },
  badgeSplitMeio: { flex: 1 },
  semHorarios: { fontSize: 10, color: '#A9A299', textAlign: 'center', marginTop: 10 },
  carregandoWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  // ── Diário (item 8: visual clean, mais espaço para informação) ──
  diarioContainer: { flex: 1 },
  diarioLista: { padding: 16, paddingTop: 4, gap: 12 },
  semHorariosDia: { textAlign: 'center', color: '#8C857B', marginTop: 35 },

  diaCard: {
    backgroundColor: '#FDFCFA',
    borderRadius: 16,
    padding: 16,
    borderLeftWidth: 5,
    marginBottom: 12,
    shadowColor: '#4E4941',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  diaCardTopo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  diaCardHorario: { fontSize: 18, fontWeight: '500', color: '#302C28' },
  diaCardStatus: {
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  diaCardStatusTxt: { fontSize: 12, fontWeight: '500', lineHeight: 17 },
  diaCardCorpo: { gap: 6 },
  diaCardTipo: { fontSize: 11, fontWeight: '500', textTransform: 'uppercase', letterSpacing: 0.3, lineHeight: 16 },
  diaCardNome: { fontSize: 16, fontWeight: '500', color: '#302C28', lineHeight: 23 },
  diaCardReservado: { fontSize: 11.5, color: '#B36B00', marginTop: 2, lineHeight: 16 },
  diaCardInfoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  diaCardInfoItem: { fontSize: 13, color: '#756E66', lineHeight: 19 },
  diaCardEstado: { fontSize: 12, fontWeight: '500', marginTop: 2, lineHeight: 17 },
  diaCardLivreTxt: { fontSize: 13, color: '#8C857B', fontStyle: 'italic', lineHeight: 19 },
});