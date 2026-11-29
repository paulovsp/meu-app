// ─── Início, na versão de computador ────────────────────────────────────
//
// No celular a Início é o cabeçalho com o Freud, as três abas (Início,
// Clínica, Financeiro) e uma grade de botões grandes. No computador o menu
// lateral já leva a todas as telas, então a Início vira um painel:
//
//  • os números do dia e do mês, num relance;
//  • "Sessões a confirmar" em LISTA, resolvida ali mesmo com dois botões,
//    no lugar da fila de janelas "A sessão aconteceu?" uma atrás da outra;
//  • agenda de hoje, afazeres e recebimentos em atraso ao lado.
//
// Tudo que a Início do celular faz por trás continua aqui: o envio fiscal
// automático, o alerta de atraso por e-mail, o guia de primeira entrada e
// o aviso de férias do analista. As perguntas que vêm DEPOIS de responder
// (pagamento da sessão, cancelada ou falta, escrever o relato) são as
// mesmas do celular (services/checkinCompromisso.js).
import { useState, useCallback, useRef, useEffect } from 'react';
import { View, Text, Pressable, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Guia from '../components/Guia';
import {
  PASSOS_DEMONSTRACAO, PASSOS_PRIMEIRO_USO,
  GUIA_DEMONSTRACAO, GUIA_PRIMEIRO_USO, guiaJaVisto,
} from '../services/guia';
import { ehSessaoDeDemonstracao } from '../services/demonstracao';
import { getResumoAgendaHoje } from '../services/agendaResumo';
import {
  listarCompromissosAguardandoCheckin, getRecebimentosDoMes, totalEntradasDoMes,
  getFeriasDoAnalistaHoje, updateAppointmentStatus, formatarMoeda,
} from '../services/database';
import { getTotalSaidasDoMes } from '../services/despesas';
import { processarEnviosFiscaisAutomaticos } from '../services/fiscalAutomatico';
import { obterRecebimentosAtrasados, verificarEEnviarAlertaAtraso } from '../services/alertaAtraso';
import { horarioJaPassou } from '../services/compromissoStatus';
import {
  perguntarPagamentoSessao, perguntarTipoNaoRealizada, nomeExibicaoCompromisso,
} from '../services/checkinCompromisso';
import { mensagemDeErro } from '../services/erros';
import AvisoFerias from '../components/AvisoFerias';
import MiniAfazeresBox from '../components/MiniAfazeresBox';
import MiniAgendaBox from '../components/MiniAgendaBox';
import { supabase } from '../services/supabase';
import { useAuth } from '../contexts/AuthContext';
import { temArquivo, VERSAO_COMPLETA, MENSAGEM_SO_NA_VERSAO_COMPLETA } from '../services/versao';
import { assinaturaEstaAtiva, MENSAGEM_ASSINATURA_INATIVA } from '../services/assinatura';
import { papel, tinta, salvia, semantica } from '../theme';
import { estilosSemEscala } from '../web/larguraMaxima';

const MOSTRAR_DE_INICIO = 8;
const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function saudacao(agora = new Date()) {
  const h = agora.getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

function quandoFoi(c) {
  const [a, m, d] = (c.date || '').split('-').map(Number);
  if (!a) return c.start_time?.slice(0, 5) || '';
  const data = new Date(a, m - 1, d);
  const hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  const mesmoDia = (x, y) => x.toDateString() === y.toDateString();
  const hora = c.start_time ? c.start_time.slice(0, 5) : '';
  let dia;
  if (mesmoDia(data, hoje)) dia = 'Hoje';
  else if (mesmoDia(data, ontem)) dia = 'Ontem';
  else dia = `${DIAS_SEMANA[data.getDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  return hora ? `${dia} · ${hora}` : dia;
}

function Botao({ texto, onPress, principal, icone, desabilitado, rotulo }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={desabilitado}
      accessibilityRole="button"
      accessibilityLabel={rotulo || texto}
      style={({ hovered }) => [
        s.btn, principal && s.btnPri, hovered && (principal ? s.btnPriHover : s.btnHover),
        desabilitado && { opacity: 0.5 },
      ]}
    >
      {icone ? <Ionicons name={icone} size={15} color={principal ? '#FFFFFF' : tinta.t700} /> : null}
      <Text style={[s.btnTxt, principal && s.btnPriTxt]}>{texto}</Text>
    </Pressable>
  );
}

function Numero({ rotulo, valor, detalhe, cor, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ hovered }) => [s.numero, hovered && s.numeroHover]}
    >
      <Text style={s.rotulo}>{rotulo}</Text>
      <Text style={[s.numeroValor, cor && { color: cor }]} numberOfLines={1}>{valor}</Text>
      {detalhe ? <Text style={s.numeroDetalhe} numberOfLines={1}>{detalhe}</Text> : null}
    </Pressable>
  );
}

export default function InicioScreen({ navigation }) {
  const { session } = useAuth();
  const [user, setUser] = useState(null);
  const [versao, setVersao] = useState(VERSAO_COMPLETA);
  const versaoRef = useRef(VERSAO_COMPLETA);
  versaoRef.current = versao;

  const [guia, setGuia] = useState(null);
  const [resumoAgenda, setResumoAgenda] = useState({ total: 0, concluidas: 0 });
  const [resumoFin, setResumoFin] = useState({ entradas: 0, saidas: 0, carregando: true });
  const [pendentes, setPendentes] = useState(null);
  const [verTodas, setVerTodas] = useState(false);
  const [respondendo, setRespondendo] = useState(null);
  const [atrasados, setAtrasados] = useState([]);
  const [feriasHoje, setFeriasHoje] = useState(null);
  const [avisoFerias, setAvisoFerias] = useState(null);
  const avisoFeriasMostradoRef = useRef(false);
  const prefsRef = useRef({ registro: true, atraso: true });

  // ─── Perfil, guia de primeira entrada ────────────────────────────────
  useFocusEffect(
    useCallback(() => {
      let cancelado = false;
      supabase.from('profiles').select('*').eq('id', session.user.id).single()
        .then(({ data, error }) => {
          if (cancelado) return;
          if (error) console.error('Erro ao carregar profile (Home):', error.message);
          setUser(data || null);
          setVersao(data?.assinatura_versao === 'agenda' ? 'agenda' : VERSAO_COMPLETA);
          const registroApp = data?.notif_registro_app;
          prefsRef.current = {
            registro: registroApp === null || registroApp === undefined
              ? data?.notif_registro_push !== false
              : registroApp !== false,
            atraso: data?.notif_atraso_app !== false,
          };
        });
      return () => { cancelado = true; };
    }, [session.user.id])
  );

  useEffect(() => {
    if (!user) return undefined;
    let cancelado = false;
    const qual = ehSessaoDeDemonstracao(user) ? GUIA_DEMONSTRACAO : GUIA_PRIMEIRO_USO;
    guiaJaVisto(qual).then((visto) => { if (!cancelado && !visto) setGuia(qual); });
    return () => { cancelado = true; };
  }, [user?.id]);

  // ─── Dados do painel ────────────────────────────────────────────────
  const carregarPendentes = useCallback(async () => {
    try {
      const candidatos = await listarCompromissosAguardandoCheckin();
      setPendentes(candidatos.filter((c) => horarioJaPassou(c.date, c.end_time)).reverse());
    } catch (e) {
      console.error('Falha ao listar sessões a confirmar:', e?.message || e);
      setPendentes([]);
    }
  }, []);

  const carregarTudo = useCallback(async () => {
    const hoje = new Date();
    getResumoAgendaHoje().then(setResumoAgenda).catch(() => {});
    Promise.all([
      getRecebimentosDoMes(hoje.getFullYear(), hoje.getMonth()),
      getTotalSaidasDoMes(hoje.getFullYear(), hoje.getMonth() + 1),
    ])
      .then(([recebimentos, saidas]) => setResumoFin({
        entradas: totalEntradasDoMes(recebimentos), saidas, carregando: false,
      }))
      .catch(() => setResumoFin((r) => ({ ...r, carregando: false })));

    const ferias = await getFeriasDoAnalistaHoje().catch(() => null);
    setFeriasHoje(ferias);
    if (ferias) {
      // Férias do analista: silêncio. Nada de sessões a confirmar nem de
      // atraso; no lugar, o aviso das férias, uma vez por abertura.
      setPendentes([]);
      setAtrasados([]);
      if (!avisoFeriasMostradoRef.current) {
        avisoFeriasMostradoRef.current = true;
        setAvisoFerias(ferias);
      }
      return;
    }
    carregarPendentes();
    obterRecebimentosAtrasados().then(setAtrasados).catch(() => setAtrasados([]));
  }, [carregarPendentes]);

  useFocusEffect(
    useCallback(() => {
      carregarTudo();
      processarEnviosFiscaisAutomaticos().catch((e) => console.error('Falha no catch-up fiscal automático:', e?.message || e));
      verificarEEnviarAlertaAtraso().catch((e) => console.error('Falha no alerta de atraso:', e?.message || e));
    }, [carregarTudo])
  );

  // ─── Responder uma sessão ───────────────────────────────────────────
  function tirarDaLista(c) {
    setPendentes((lista) => (lista || []).filter((x) => x.id !== c.id));
  }

  async function marcarRealizada(c) {
    setRespondendo(c.id);
    try {
      await updateAppointmentStatus(c.id, 'realizado');
      tirarDaLista(c);
      await perguntarPagamentoSessao(c);
      const tipo = c.tipo || 'sessao_individual';
      const individual = tipo === 'sessao_individual' || tipo === 'supervisao_individual';
      if (individual && prefsRef.current.registro && temArquivo(versaoRef.current)) {
        Alert.alert(
          'Adicionar relato?',
          `Quer adicionar o relato de ${c.patient_nome} agora?`,
          [
            { text: 'Depois' },
            {
              text: 'Escrever registro',
              onPress: () => navigation.navigate('AddRecord', {
                patientId: c.patient_id, appointmentId: c.id, dataSessao: c.date,
              }),
            },
          ],
        );
      }
      getResumoAgendaHoje().then(setResumoAgenda).catch(() => {});
    } catch (e) {
      Alert.alert('Erro ao atualizar', mensagemDeErro(e));
    } finally {
      setRespondendo(null);
    }
  }

  function marcarNaoRealizada(c) {
    perguntarTipoNaoRealizada(c, (info) => {
      if (!info?.fechado) tirarDaLista(c);
      carregarPendentes();
    });
  }

  async function abrirTela(screen, { exigeArquivo, bloqueiaSemAssinatura } = {}) {
    if (exigeArquivo && !temArquivo(versao)) {
      Alert.alert('Só na versão completa', MENSAGEM_SO_NA_VERSAO_COMPLETA);
      return;
    }
    if (bloqueiaSemAssinatura && !(await assinaturaEstaAtiva())) {
      Alert.alert('Assinatura inativa', MENSAGEM_ASSINATURA_INATIVA);
      return;
    }
    navigation.navigate(screen);
  }

  // ─── Desenho ────────────────────────────────────────────────────────
  const primeiroNome = (user?.nome || '').trim().split(' ')[0];
  const hojeTexto = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const mesTexto = new Date().toLocaleDateString('pt-BR', { month: 'long' });
  const resultado = resumoFin.entradas - resumoFin.saidas;
  const lista = pendentes || [];
  const visiveis = verTodas ? lista : lista.slice(0, MOSTRAR_DE_INICIO);

  return (
    <View style={s.tela}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.rolagem}>
        <View style={s.topo}>
          <View style={{ flex: 1, minWidth: 260 }}>
            <Text style={s.titulo}>{primeiroNome ? `${saudacao()}, ${primeiroNome}` : saudacao()}</Text>
            <Text style={s.subtitulo}>{hojeTexto.charAt(0).toUpperCase() + hojeTexto.slice(1)}</Text>
          </View>
          <View style={s.topoAcoes}>
            <Botao texto="Agenda" icone="calendar-outline" onPress={() => navigation.navigate('Agenda')} />
            <Botao
              texto="Novo registro"
              icone="create-outline"
              principal
              onPress={() => abrirTela('AddRecord', { exigeArquivo: true, bloqueiaSemAssinatura: true })}
            />
          </View>
        </View>

        <View style={s.numeros}>
          <Numero
            rotulo="SESSÕES HOJE"
            valor={resumoAgenda.total === 0 ? 'Nenhuma' : `${resumoAgenda.concluidas} de ${resumoAgenda.total}`}
            detalhe={resumoAgenda.total === 0 ? 'Agenda livre' : 'concluídas'}
            onPress={() => navigation.navigate('Agenda')}
          />
          <Numero
            rotulo={`ENTRADAS · ${mesTexto.toUpperCase()}`}
            valor={resumoFin.carregando ? '…' : formatarMoeda(resumoFin.entradas)}
            onPress={() => navigation.navigate('Financeiro')}
          />
          <Numero
            rotulo={`SAÍDAS · ${mesTexto.toUpperCase()}`}
            valor={resumoFin.carregando ? '…' : formatarMoeda(resumoFin.saidas)}
            onPress={() => navigation.navigate('Pagamentos')}
          />
          <Numero
            rotulo="RESULTADO DO MÊS"
            valor={resumoFin.carregando ? '…' : formatarMoeda(resultado)}
            cor={resultado < 0 ? semantica.erro.tinta : salvia.funda}
            onPress={() => navigation.navigate('Financeiro')}
          />
        </View>

        <View style={s.colunas}>
          <View style={s.colunaPrincipal}>
            <View style={s.painel}>
              <View style={s.painelTopo}>
                <View style={{ flex: 1 }}>
                  <Text style={s.painelTitulo}>Sessões a confirmar</Text>
                  <Text style={s.painelSub}>
                    {feriasHoje
                      ? 'Você está de férias: nada a confirmar por enquanto.'
                      : 'Sessões cujo horário já passou. Diga se aconteceram.'}
                  </Text>
                </View>
                {lista.length > 0 ? <Text style={s.contador}>{lista.length}</Text> : null}
              </View>

              {pendentes === null ? (
                <View style={s.vazio}><ActivityIndicator color={salvia.tinta} /></View>
              ) : lista.length === 0 ? (
                <View style={s.vazio}>
                  <Ionicons name="checkmark-circle-outline" size={22} color={salvia.tinta} />
                  <Text style={s.vazioTxt}>Tudo confirmado.</Text>
                </View>
              ) : (
                <View>
                  {visiveis.map((c) => (
                    <View key={c.id} style={s.linha}>
                      <Pressable
                        style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
                        onPress={() => navigation.navigate('DetalheCompromisso', { appointmentId: c.id })}
                        accessibilityRole="link"
                      >
                        <Text style={s.linhaNome} numberOfLines={1}>{nomeExibicaoCompromisso(c)}</Text>
                        <Text style={s.linhaQuando}>{quandoFoi(c)}</Text>
                      </Pressable>
                      {respondendo === c.id ? (
                        <ActivityIndicator color={salvia.tinta} />
                      ) : (
                        <View style={s.linhaAcoes}>
                          <Botao texto="Não foi realizada" onPress={() => marcarNaoRealizada(c)} />
                          <Botao texto="Realizada" principal icone="checkmark" onPress={() => marcarRealizada(c)} />
                        </View>
                      )}
                    </View>
                  ))}
                  {lista.length > MOSTRAR_DE_INICIO ? (
                    <Pressable onPress={() => setVerTodas((v) => !v)} style={s.verMais} accessibilityRole="button">
                      <Text style={s.verMaisTxt}>
                        {verTodas ? 'Mostrar menos' : `Ver todas as ${lista.length}`}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </View>

            {atrasados.length > 0 && prefsRef.current.atraso ? (
              <View style={s.painel}>
                <View style={s.painelTopo}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.painelTitulo}>Recebimentos em atraso</Text>
                    <Text style={s.painelSub}>Mensalidades deste mês ainda não recebidas.</Text>
                  </View>
                  <Botao texto="Ver cobrança" onPress={() => navigation.navigate('Cobranca')} />
                </View>
                {atrasados.map((a, i) => (
                  <View key={a.patient_id || a.id || i} style={s.linha}>
                    <Text style={[s.linhaNome, { flex: 1 }]} numberOfLines={1}>{a.nome}</Text>
                    <Text style={s.atraso}>
                      {a.diasAtraso} dia{a.diasAtraso === 1 ? '' : 's'} de atraso
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          <View style={s.colunaLado}>
            <MiniAgendaBox navigation={navigation} altura={300} />
            <MiniAfazeresBox navigation={navigation} altura={260} />
          </View>
        </View>
      </ScrollView>

      {!!guia && (
        <Guia
          qual={guia}
          passos={guia === GUIA_DEMONSTRACAO ? PASSOS_DEMONSTRACAO : PASSOS_PRIMEIRO_USO}
          aoTerminar={() => setGuia(null)}
        />
      )}
      <AvisoFerias visivel={!!avisoFerias} ferias={avisoFerias} onFechar={() => setAvisoFerias(null)} />
    </View>
  );
}

const s = estilosSemEscala({
  tela: { flex: 1, backgroundColor: papel.base },
  rolagem: { paddingHorizontal: 36, paddingTop: 28, paddingBottom: 48, maxWidth: 1240, width: '100%', alignSelf: 'center', gap: 20 },
  topo: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16 },
  titulo: { fontSize: 26, fontWeight: '600', letterSpacing: -0.5, color: tinta.t900 },
  subtitulo: { fontSize: 14, color: tinta.t500, marginTop: 2 },
  topoAcoes: { flexDirection: 'row', gap: 8 },
  rotulo: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, color: tinta.t500 },
  numeros: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  numero: {
    flexGrow: 1, flexBasis: 150, backgroundColor: papel.alto, borderWidth: 1, borderColor: papel.linha,
    borderRadius: 12, paddingHorizontal: 18, paddingVertical: 14, gap: 4, cursor: 'pointer',
  },
  numeroHover: { borderColor: papel.linhaForte },
  numeroValor: { fontSize: 22, fontWeight: '600', color: tinta.t900, letterSpacing: -0.3 },
  numeroDetalhe: { fontSize: 12, color: tinta.t500 },
  colunas: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' },
  colunaPrincipal: { flexGrow: 3, flexBasis: 480, minWidth: 0, gap: 20 },
  colunaLado: { flexGrow: 2, flexBasis: 300, minWidth: 0, gap: 20 },
  painel: {
    backgroundColor: papel.alto, borderWidth: 1, borderColor: papel.linha, borderRadius: 12, overflow: 'hidden',
  },
  painelTopo: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: papel.linha,
  },
  painelTitulo: { fontSize: 16, fontWeight: '600', color: tinta.t900 },
  painelSub: { fontSize: 13, color: tinta.t500, marginTop: 2 },
  contador: {
    minWidth: 28, height: 24, borderRadius: 12, paddingHorizontal: 8, backgroundColor: semantica.atencao.veu,
    color: semantica.atencao.tinta, fontSize: 12, fontWeight: '600', textAlign: 'center', lineHeight: 24,
  },
  linha: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: papel.linha, minHeight: 56,
  },
  linhaNome: { fontSize: 14, fontWeight: '600', color: tinta.t900 },
  linhaQuando: { fontSize: 12, color: tinta.t500, marginTop: 2 },
  linhaAcoes: { flexDirection: 'row', gap: 8 },
  atraso: { fontSize: 13, color: semantica.erro.tinta },
  verMais: { paddingVertical: 12, alignItems: 'center', cursor: 'pointer' },
  verMaisTxt: { fontSize: 13, fontWeight: '600', color: salvia.funda },
  vazio: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 28 },
  vazioTxt: { fontSize: 14, color: tinta.t700 },
  btn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12,
    borderRadius: 8, borderWidth: 1, borderColor: papel.linhaForte, backgroundColor: papel.alto, cursor: 'pointer',
  },
  btnHover: { backgroundColor: papel.veu },
  btnPri: { backgroundColor: salvia.tinta, borderColor: salvia.tinta },
  btnPriHover: { backgroundColor: salvia.funda, borderColor: salvia.funda },
  btnTxt: { fontSize: 13, fontWeight: '500', color: tinta.t900 },
  btnPriTxt: { color: '#FFFFFF' },
});
