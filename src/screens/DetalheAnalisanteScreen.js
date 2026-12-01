import React, { useState, useCallback } from 'react';
import { descricaoDiaPagamento } from '../services/competencia';
import { documentoDoCliente, rotuloDocumento } from '../services/documento';
import {
  View, Text, TouchableOpacity, StyleSheet,
  SectionList, Alert, ActivityIndicator, Modal, TextInput, KeyboardAvoidingView,
  Platform,
} from 'react-native';
import CabecalhoTela from '../components/CabecalhoTela';
import FichaTopo from '../components/FichaTopo';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  getRecords, deleteRecord, parsePreco, getPatientById, getModalidadeDerivada,
  getHistoricoParalizacoes, marcarParalizacao, marcarRetorno,
  editarPeriodoParalizacao, excluirPeriodoParalizacao,
  getAvailabilitySlotsByPatient, liberarHorariosDoPaciente, reservarHorariosDoPaciente,
} from '../services/database';
import { formatarValorMoeda, getCotacaoCacheada } from '../services/currency';
import { resumoDosHorarios } from '../services/horarios';
import { getVersaoDaConta, temArquivo, VERSAO_COMPLETA } from '../services/versao';
import { mensagemDeErro } from '../services/erros';
import {
  dataISOParaBR, dataBRParaISO, formatarIdade, calcularDuracaoAnalise, formatarAnosEMeses, mascararDataBR, interpretarDataDigitada,
} from '../services/validacao';

// ─── Helper: máscara DD/MM/AAAA enquanto digita (mesmo padrão usado no
// Formulário do Analisante) ─────────────────────────────

// ─── Helper: remove tags HTML ──────────────────────────
function stripHtml(html) {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ─── Preço da sessão (com conversão para Reais, se moeda estrangeira) ──
function getPrecoLabel(paciente, cotacaoCache) {
  const valor = parsePreco(paciente.preco_sessao);
  if (!valor) return null;
  const moeda = paciente.preco_moeda || 'BRL';
  const formatado = formatarValorMoeda(valor, moeda);
  if (moeda === 'BRL') return formatado;

  if (!cotacaoCache?.valor_brl) return formatado;
  return `${formatado}  (≈ ${formatarValorMoeda(valor * cotacaoCache.valor_brl, 'BRL')})`;
}

// ─── Labels ────────────────────────────────────────────
function getModalidadeLabel(modalidade) {
  switch (modalidade) {
    case 'online':     return 'Online';
    case 'presencial': return 'Presencial';
    case 'hibrido':    return 'Híbrido';
    default:           return null;
  }
}

// ⚠️ NOVO: Badge de autor para registros
function getAuthorBadge(author) {
  switch (author) {
    case 'analyst':   return { icon: 'medkit-outline',        label: 'A.',   color: '#4D6B88', bg: '#E3EAF1' };
    case 'analysand': return { icon: 'chatbubble-outline',    label: 'P.',   color: '#7D6540', bg: '#F2E9DC' };
    case 'alternado': return { icon: 'swap-horizontal-outline', label: 'A/P',  color: '#675A9A', bg: '#E2DFEF' };
    default:          return null;
  }
}

function getItemTipoLabel(item) {
  // Sessão gravada e transcrita antes da remodelagem, convertida em
  // registro pela migration 0111 — mantém o rótulo de sempre.
  if (item.type === 'transcricao') {
    return { icon: 'mic-outline', label: 'Sessão Transcrita', color: '#4D6B88', bg: '#E3EAF1' };
  }
  // Registros salvos antes da correção do Novo Registro gravavam o tipo
  // (sessão/estudo/outro) na coluna `type` por engano, em vez de `category`
  // — sem esse fallback, todo registro antigo caía no rótulo genérico "Nota".
  // Imagem guardada como registro (fica na pasta Outros): rótulo próprio.
  if (item.type === 'image') return { icon: 'image-outline', label: 'Imagem', color: '#975451', bg: '#F1E4E3' };
  const cat = item.category || (['sessao', 'estudo', 'outro'].includes(item.type) ? item.type : null);
  if (cat === 'sessao') return { icon: 'document-text-outline', label: 'Sessão Anotada', color: '#7D6540', bg: '#F2E9DC' };
  if (cat === 'estudo') return { icon: 'library-outline', label: 'Estudo', color: '#675A9A', bg: '#E2DFEF' };
  if (cat === 'outro')  return { icon: 'bookmark-outline', label: 'Outro',  color: '#8C857B',   bg: '#F1EDE5' };
  if (item.type === 'image') return { icon: 'image-outline', label: 'Imagem', color: '#975451', bg: '#F1E4E3' };
  if (item.type === 'file')  return { icon: 'attach-outline', label: 'Arquivo', color: '#8C857B',   bg: '#F1EDE5' };
  return { icon: 'document-text-outline', label: 'Nota', color: '#675A9A', bg: '#E2DFEF' };
}

// Item 10 (v13): agrupa o histórico em 3 pastas — sessões (transcritas ou
// anotadas) ficam juntas, já que a distinção entre elas é só uma badge
// (🎙️ vs 📝), não uma pasta separada. Registro sem
// categoria nenhuma (imagem/arquivo/nota salva antes da correção do item 6)
// cai em "Outros", o catch-all — não faz sentido junto de sessão nem estudo.
const PASTAS = [
  { key: 'sessoes', titulo: 'Sessões' },
  { key: 'estudos', titulo: 'Estudos' },
  { key: 'outros', titulo: 'Outros' },
];

function getPastaItem(item) {
  const cat = item.category || (['sessao', 'estudo', 'outro'].includes(item.type) ? item.type : null);
  if (cat === 'sessao') return 'sessoes';
  if (cat === 'estudo') return 'estudos';
  return 'outros';
}

// ─── InfoRow (dados do paciente) ───────────────────────
function InfoRow({ label, value, icon }) {
  if (!value) return null;
  return (
    <View style={styles.infoRow}>
      <Ionicons name={icon} size={17} color="#8C857B" style={styles.infoRowIcon} />
      <View style={styles.infoRowContent}>
        <Text style={styles.infoRowLabel}>{label}</Text>
        <Text style={styles.infoRowValue}>{value}</Text>
      </View>
    </View>
  );
}

// ─── COMPONENTE PRINCIPAL ──────────────────────────────
// `pacienteEmbutido`: só a versão de computador passa. Lá a ficha aparece
// AO LADO da lista de clientes (AnalisantesScreen), e não numa tela à
// parte — então não há "voltar". No celular ninguém passa, e tudo segue
// como sempre, pelo route.params.
export default function DetalheAnalisanteScreen({ pacienteEmbutido } = {}) {
  const navigation = useNavigation();
  const route = useRoute();
  const embutido = !!pacienteEmbutido;
  const pacienteInicial = pacienteEmbutido || route.params.paciente;

  // `route.params.paciente` é só a foto de quando se navegou pra cá — se a
  // psicanalista editar o cadastro (CPF/nascimento/e-mail) e voltar, esse
  // valor NÃO se atualiza sozinho. Por isso `paciente` vira estado local,
  // recarregado do Supabase toda vez que a tela ganha foco.
  const [paciente, setPaciente] = useState(pacienteInicial);
  const [registros, setRegistros] = useState([]);
  // Na versão Agenda (src/services/versao.js) a ficha mostra só os dados
  // administrativos: os registros não são buscados nem aparecem — e não
  // são apagados, voltam se a conta voltar para a versão completa.
  const [versao, setVersao] = useState(VERSAO_COMPLETA);
  const comArquivo = temArquivo(versao);
  const [cotacaoCache, setCotacaoCache] = useState(null);
  const [modalidadeDerivada, setModalidadeDerivada] = useState(null);
  const [removendoItemId, setRemovendoItemId] = useState(null);
  const [historicoParalizacoes, setHistoricoParalizacoes] = useState([]);
  const [mostrarHistorico, setMostrarHistorico] = useState(false);
  const [alternandoParalizacao, setAlternandoParalizacao] = useState(false);
  const [periodoEmEdicao, setPeriodoEmEdicao] = useState(null);
  const [dataInicioEdicao, setDataInicioEdicao] = useState('');
  const [dataFimEdicao, setDataFimEdicao] = useState('');
  const [salvandoPeriodo, setSalvandoPeriodo] = useState(false);

  // undefined = ainda não leu a grade (mostra o texto da ficha); '' = sem
  // horário fixo.
  const [horarioAtual, setHorarioAtual] = useState(undefined);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        try {
          const atualizado = await getPatientById(pacienteInicial.id);
          const pacienteAtual = atualizado || pacienteInicial;
          setPaciente(pacienteAtual);
          const versaoAtual = await getVersaoDaConta();
          setVersao(versaoAtual);
          setRegistros(temArquivo(versaoAtual) ? await getRecords(pacienteInicial.id) : []);
          if (pacienteAtual.preco_moeda && pacienteAtual.preco_moeda !== 'BRL') {
            getCotacaoCacheada(pacienteAtual.preco_moeda).then(setCotacaoCache).catch(() => {});
          }
        } catch (e) {
          Alert.alert('Erro ao carregar', mensagemDeErro(e));
        }
      })();
      getModalidadeDerivada(pacienteInicial.id).then(setModalidadeDerivada).catch(() => {});
      // "Horário" da ficha vem da grade de verdade, não do texto gravado no
      // formulário — ver resumoDosHorarios. Se a leitura falhar, fica o texto.
      getAvailabilitySlotsByPatient(pacienteInicial.id)
        .then((slots) => setHorarioAtual(resumoDosHorarios(slots) || ''))
        .catch(() => setHorarioAtual(undefined));
      getHistoricoParalizacoes(pacienteInicial.id).then(setHistoricoParalizacoes).catch(() => {});
    }, [pacienteInicial.id])
  );

  // ─── Paralisação/retorno cascateiam pra Agenda (item 3) ───────────────
  // Ao paralisar: pergunta se os horários reservados devem ficar disponíveis
  // (e em qual modalidade). Ao voltar: oferece reagendar na hora. O ganho
  // previsto já sai de Financeiro/Recebíveis/Fiscal sozinho assim que
  // data_paralizacao é gravada (getSlotsOcupados em database.js ignora
  // horários de paciente paralisado) — não depende de nenhuma escolha feita
  // nesses popups, então cancelar/fechar não deixa a conta desincronizada.
  async function confirmarLiberacao(patientId) {
    try {
      // Sem escolher modalidade: o horário volta a ficar livre do jeito que
      // já era usado, online ou presencial. Perguntar isso era pedir uma
      // decisão que a própria agenda já tinha tomado.
      await liberarHorariosDoPaciente(patientId);
    } catch (e) {
      Alert.alert('Erro ao liberar horários', mensagemDeErro(e));
    }
  }

  async function reservarPorSemanas(patientId, semanas) {
    try {
      const ate = await reservarHorariosDoPaciente(patientId, semanas);
      if (ate) {
        const [a, m, d] = ate.split('-');
        Alert.alert(
          'Horários reservados',
          `Ficam guardados até ${d}/${m}/${a}. Depois disso viram horários livres sozinhos, na mesma modalidade.`
        );
      }
    } catch (e) {
      Alert.alert('Erro ao reservar horários', mensagemDeErro(e));
    }
  }

  function perguntarPrazoDaReserva(patientId) {
    Alert.alert(
      'Guardar por quanto tempo?',
      'Passado o prazo, o horário vira livre sozinho — sem você precisar lembrar de voltar aqui.',
      [
        { text: '4 semanas', onPress: () => reservarPorSemanas(patientId, 4) },
        { text: '8 semanas', onPress: () => reservarPorSemanas(patientId, 8) },
        { text: '12 semanas', onPress: () => reservarPorSemanas(patientId, 12) },
      ]
    );
  }

  async function perguntarLiberacaoHorarios(patientId, nome) {
    try {
      const slots = await getAvailabilitySlotsByPatient(patientId);
      if (!slots || slots.length === 0) return;
      const n = slots.length;
      const plural = n === 1 ? '' : 's';
      Alert.alert(
        'E os horários na Agenda?',
        `${nome || 'Este analisante'} tem ${n} horário${plural} reservado${plural}. Enquanto a análise estiver parada, eles continuam aparecendo como ocupados.`,
        [
          { text: 'Guardar por um tempo', onPress: () => perguntarPrazoDaReserva(patientId) },
          { text: 'Guardar sem prazo', onPress: () => reservarPorSemanas(patientId, null) },
          { text: 'Liberar agora', onPress: () => confirmarLiberacao(patientId) },
        ]
      );
    } catch (e) {
      // Não bloqueia o fluxo de paralisação — a paralisação já foi salva.
      console.error('Falha ao checar horários pra liberar:', e?.message || e);
    }
  }

  function perguntarReagendamento(pacienteAlvo) {
    Alert.alert(
      'Retorno à análise',
      'Quer reagendar os horários deste analisante agora?',
      [
        { text: 'Depois', style: 'cancel' },
        { text: 'Reagendar agora', onPress: () => navigation.navigate('PatientForm', { paciente: pacienteAlvo }) },
      ]
    );
  }

  async function alternarParalizacao() {
    const estavaAtiva = !paciente.data_paralizacao;
    setAlternandoParalizacao(true);
    try {
      if (paciente.data_paralizacao) {
        await marcarRetorno(paciente.id);
      } else {
        await marcarParalizacao(paciente.id);
      }
      const [atualizado, historico] = await Promise.all([
        getPatientById(paciente.id),
        getHistoricoParalizacoes(paciente.id),
      ]);
      setPaciente(atualizado);
      setHistoricoParalizacoes(historico);

      if (estavaAtiva) {
        await perguntarLiberacaoHorarios(atualizado.id, atualizado.nome);
      } else {
        perguntarReagendamento(atualizado);
      }
    } catch (e) {
      Alert.alert('Erro', mensagemDeErro(e));
    } finally {
      setAlternandoParalizacao(false);
    }
  }

  // ─── Edição/exclusão de um período já registrado ──────
  // Corrige a causa raiz do item G.20b: cada paralisação/retorno já fica
  // registrado como um período (data_inicio + data_fim) na tabela
  // patient_paralizacoes; o que faltava era poder corrigir uma data errada
  // ou apagar um lançamento feito por engano, sem nunca sobrescrever outros
  // períodos — cada edição resincroniza patients.data_paralizacao a partir
  // do que ficar em aberto (ver editarPeriodoParalizacao em database.js).
  function abrirEdicaoPeriodo(periodo) {
    setPeriodoEmEdicao(periodo);
    setDataInicioEdicao(dataISOParaBR(periodo.data_inicio) || '');
    setDataFimEdicao(periodo.data_fim ? dataISOParaBR(periodo.data_fim) || '' : '');
  }

  function fecharEdicaoPeriodo() {
    setPeriodoEmEdicao(null);
    setDataInicioEdicao('');
    setDataFimEdicao('');
  }

  async function recarregarParalizacoes() {
    const [atualizado, historico] = await Promise.all([
      getPatientById(paciente.id),
      getHistoricoParalizacoes(paciente.id),
    ]);
    setPaciente(atualizado);
    setHistoricoParalizacoes(historico);
  }

  async function salvarEdicaoPeriodo() {
    const inicioISO = dataBRParaISO(dataInicioEdicao);
    if (!inicioISO) {
      Alert.alert('Data inválida', 'Informe a data de início no formato DD/MM/AAAA.');
      return;
    }
    const fimISO = dataFimEdicao ? dataBRParaISO(dataFimEdicao) : null;
    if (dataFimEdicao && !fimISO) {
      Alert.alert('Data inválida', 'Informe a data de fim no formato DD/MM/AAAA, ou deixe em branco se ainda está em aberto.');
      return;
    }
    if (fimISO && fimISO < inicioISO) {
      Alert.alert('Datas inválidas', 'A data de fim não pode ser anterior à data de início.');
      return;
    }
    setSalvandoPeriodo(true);
    try {
      await editarPeriodoParalizacao(periodoEmEdicao.id, paciente.id, { dataInicio: inicioISO, dataFim: fimISO });
      await recarregarParalizacoes();
      fecharEdicaoPeriodo();
    } catch (e) {
      Alert.alert('Erro ao salvar', mensagemDeErro(e));
    } finally {
      setSalvandoPeriodo(false);
    }
  }

  function confirmarExclusaoPeriodo() {
    Alert.alert(
      'Excluir este período?',
      'Isso remove o lançamento do histórico de paralisações. Não dá pra desfazer.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            setSalvandoPeriodo(true);
            try {
              await excluirPeriodoParalizacao(periodoEmEdicao.id, paciente.id);
              await recarregarParalizacoes();
              fecharEdicaoPeriodo();
            } catch (e) {
              Alert.alert('Erro ao excluir', mensagemDeErro(e));
            } finally {
              setSalvandoPeriodo(false);
            }
          },
        },
      ]
    );
  }

  // ─── Datas formatadas ──────────────────────────────────
  // Idade sempre contada até hoje; a duração da análise vai do início até a
  // paralisação em aberto (ou até hoje), sem contar as paralisações que já
  // tiveram retorno (ver calcularDuracaoAnalise).
  const idadeText = formatarIdade(paciente.nascimento);
  const duracao = calcularDuracaoAnalise({
    dataInicio: paciente.data_inicio,
    dataParalizacao: paciente.data_paralizacao,
    historico: historicoParalizacoes,
  });
  const duracaoText = formatarAnosEMeses(duracao);

  // ─── Lista unificada ─────────────────────────────────
  const todosItens = [
    ...registros.map(r => ({ ...r, _itemType: 'record' })),
  ].sort((a, b) => new Date(b.date) - new Date(a.date));

  // ─── Item 10 (v13): agrupamento em pastas ─────────────
  const secoes = PASTAS
    .map((pasta) => ({
      key: pasta.key,
      title: pasta.titulo,
      data: todosItens.filter((item) => getPastaItem(item) === pasta.key),
    }))
    .filter((secao) => secao.data.length > 0);

  // ─── Formatação de data ──────────────────────────────
  function formatarData(dataStr) {
    if (!dataStr) return '';
    try {
      const d = new Date(dataStr);
      return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    } catch { return dataStr; }
  }

  // ─── Excluir ─────────────────────────────────────────
  function confirmarExclusao(item) {
    const titulo = item.title || 'Registro sem título';

    Alert.alert('Remover item?', `Deseja remover "${titulo}"?\n\nEsta ação não pode ser desfeita.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover', style: 'destructive',
        onPress: async () => {
          setRemovendoItemId(item.id);
          try {
            await deleteRecord(item.id);
            setRegistros(await getRecords(paciente.id));
          } catch (e) {
            Alert.alert('Erro ao remover', mensagemDeErro(e));
          } finally {
            setRemovendoItemId(null);
          }
        }
      }
    ]);
  }

  // ─── ✅ ABRIR (visualizar) ───────────────────────────
  function abrirItem(item) {
    navigation.navigate('RecordDetail', { record: item });
  }

  // ─── ✅ EDITAR (✏️) ──────────────────────────────────
  function editarItem(item) {
    navigation.navigate('AddRecord', { record: item, patientId: paciente.id });
  }

  // ─── Render item ─────────────────────────────────────
  function renderItem({ item }) {
    const tipo = getItemTipoLabel(item);
    const preview = item.content;

    // ⚠️ NOVO: badge de autor para registros
    const authorBadge = item._itemType === 'record' && item.author
      ? getAuthorBadge(item.author)
      : null;

    return (
      <View style={styles.itemCard}>
        {/* ✅ Toque no card → VISUALIZAR */}
        <TouchableOpacity
          style={styles.itemLeft}
          onPress={() => abrirItem(item)}
          activeOpacity={0.7}
        >
          <View style={[styles.itemIcone, { backgroundColor: tipo.bg }]}>
            <Ionicons name={tipo.icon} size={18} color={tipo.color} />
          </View>
          <View style={styles.itemInfo}>
            <View style={styles.itemTopRow}>
              <Text style={styles.itemData}>{formatarData(item.date)}</Text>
              {/* ⚠️ MODIFICADO: tags em linha com wrap */}
              <View style={styles.itemTagsRow}>
                <View style={[styles.itemTag, { backgroundColor: tipo.bg }]}>
                  <Text style={[styles.itemTagText, { color: tipo.color }]}>{tipo.label}</Text>
                </View>
                {authorBadge && (
                  <View style={[styles.itemTag, { backgroundColor: authorBadge.bg }]}>
                    <Ionicons name={authorBadge.icon} size={11} color={authorBadge.color} />
                    <Text style={[styles.itemTagText, { color: authorBadge.color }]}>
                      {authorBadge.label}
                    </Text>
                  </View>
                )}
              </View>
            </View>
            {item._itemType === 'record' && item.title ? (
              <Text style={styles.itemTitulo} numberOfLines={1}>{item.title}</Text>
            ) : null}
            {preview ? (
              <Text style={styles.itemPreview} numberOfLines={3}>{stripHtml(preview)}</Text>
            ) : (
              <Text style={styles.itemSemConteudo}>
                Sem conteúdo
              </Text>
            )}
          </View>
        </TouchableOpacity>

        <View style={styles.itemActions}>
          {/* ✅ ✏️ → EDITAR */}
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => editarItem(item)}
            disabled={removendoItemId === item.id}
          >
            <Ionicons name="pencil-outline" size={18} color="#497363" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => confirmarExclusao(item)}
            disabled={removendoItemId === item.id}
          >
            {removendoItemId === item.id
              ? <ActivityIndicator size="small" color="#975451" />
              : <Ionicons name="trash-outline" size={18} color="#A9A299" />}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ─── Header do FlatList (info do paciente) ───────────
  function ListHeader() {
    if (Platform.OS === 'web') {
      return (
        <FichaTopo
          paciente={paciente}
          modalidade={getModalidadeLabel(modalidadeDerivada)}
          horario={horarioAtual === undefined ? paciente.horario : horarioAtual}
          preco={getPrecoLabel(paciente, cotacaoCache)}
          idade={idadeText}
          duracao={duracaoText}
          descontouParalisacoes={!!duracao?.descontouParalisacoes}
          comArquivo={comArquivo}
          qtdRegistros={todosItens.length}
          alternandoParalisacao={alternandoParalizacao}
          historicoParalisacoes={historicoParalizacoes}
          onEditar={() => navigation.navigate('PatientForm', { paciente })}
          onNovoRegistro={() => navigation.navigate('AddRecord', { patientId: paciente.id })}
          onFerias={() => navigation.navigate('Ferias', { patientId: paciente.id, patientNome: paciente.nome })}
          onParalisacao={alternarParalizacao}
          onEditarPeriodo={abrirEdicaoPeriodo}
        />
      );
    }
    return (
      <View>
        {/* Card principal — toque para editar os dados do analisante */}
        <TouchableOpacity
          style={styles.infoCard}
          activeOpacity={0.7}
          onPress={() => navigation.navigate('PatientForm', { paciente })}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(paciente.nome || 'A').charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.infoTextos}>
            <Text style={styles.infoNome}>{paciente.nome || 'Analisante'}</Text>
            {paciente.telefone ? (
              <Text style={styles.infoSub}>{paciente.telefone}</Text>
            ) : null}
            {paciente.email ? (
              <Text style={styles.infoSub}>{paciente.email}</Text>
            ) : null}
            {paciente.nascimento ? (
              <Text style={styles.infoSub}>
                Nascimento: {dataISOParaBR(paciente.nascimento) || paciente.nascimento}
                {idadeText ? ` • ${idadeText}` : ''}
              </Text>
            ) : null}
            {paciente.data_inicio ? (
              <Text style={styles.infoSub}>
                Início: {dataISOParaBR(paciente.data_inicio) || paciente.data_inicio}
              </Text>
            ) : null}
            {paciente.data_paralizacao ? (
              <Text style={styles.infoSub}>
                ⏸ Paralisação: {dataISOParaBR(paciente.data_paralizacao) || paciente.data_paralizacao}
              </Text>
            ) : null}
            {duracaoText ? (
              <Text style={styles.infoDuracao}>
                Duração da análise: {duracaoText}
                {duracao?.descontouParalisacoes ? '\n(sem contar as paralisações)' : ''}
              </Text>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={18} color="#A9A299" style={styles.infoCardEditHint} />
        </TouchableOpacity>

        {/* Férias do cliente: período, paga ou não paga (ver FeriasScreen) */}
        <TouchableOpacity
          style={styles.btnFerias}
          onPress={() => navigation.navigate('Ferias', { patientId: paciente.id, patientNome: paciente.nome })}
        >
          <Text style={styles.btnFeriasTexto}>☀ Férias</Text>
        </TouchableOpacity>

        {/* Paralisação ⇄ Retorno da análise (item G.20) */}
        <TouchableOpacity
          style={[styles.btnParalizacao, paciente.data_paralizacao && styles.btnRetorno]}
          onPress={alternarParalizacao}
          disabled={alternandoParalizacao}
        >
          {alternandoParalizacao ? (
            <ActivityIndicator color={paciente.data_paralizacao ? '#44745B' : '#975451'} />
          ) : (
            <Text style={[styles.btnParalizacaoTexto, paciente.data_paralizacao && styles.btnRetornoTexto]}>
              {paciente.data_paralizacao ? '▶ Retorno à análise' : '⏸ Paralisação da análise'}
            </Text>
          )}
        </TouchableOpacity>

        {historicoParalizacoes.length > 0 && (
          <TouchableOpacity onPress={() => setMostrarHistorico((v) => !v)}>
            <Text style={styles.historicoLink}>
              {mostrarHistorico ? '▲ Esconder histórico de paralisações' : `▼ Ver histórico de paralisações (${historicoParalizacoes.length})`}
            </Text>
          </TouchableOpacity>
        )}
        {mostrarHistorico && historicoParalizacoes.map((p) => (
          <TouchableOpacity key={p.id} style={styles.historicoItem} onPress={() => abrirEdicaoPeriodo(p)}>
            <Text style={styles.historicoItemTexto}>
              ⏸ {dataISOParaBR(p.data_inicio) || p.data_inicio}
              {' → '}
              {p.data_fim ? `▶ ${dataISOParaBR(p.data_fim) || p.data_fim}` : 'em aberto'}
            </Text>
            <Ionicons name="pencil-outline" size={17} color="#497363" style={styles.historicoItemEditar} />
          </TouchableOpacity>
        ))}

        <View style={styles.divisoria} />

        {/* Acompanhamento */}
        <View style={styles.dadosCard}>
          <InfoRow label="Modalidade" value={getModalidadeLabel(modalidadeDerivada)} icon="desktop-outline" />
          <InfoRow label="Horário" value={horarioAtual === undefined ? paciente.horario : horarioAtual} icon="time-outline" />
          <InfoRow label="Preço da sessão" value={getPrecoLabel(paciente, cotacaoCache)} icon="cash-outline" />
          <InfoRow
            label="Dia de pagamento"
            value={descricaoDiaPagamento(paciente)}
            icon="card-outline"
          />
          <InfoRow label="Indicação" value={paciente.como_chegou} icon="hand-left-outline" />
          <InfoRow label="Informações importantes" value={paciente.info_relevantes} icon="bookmark-outline" />
        </View>

        {/* Dados administrativos */}
        <View style={styles.dadosCard}>
          <InfoRow label={rotuloDocumento(documentoDoCliente(paciente))} value={documentoDoCliente(paciente)?.numero} icon="id-card-outline" />
          <InfoRow label="Endereço" value={paciente.endereco} icon="location-outline" />
          <InfoRow label="Telefone de emergência" value={paciente.contato_emergencia} icon="alert-circle-outline" />
        </View>

        {todosItens.length > 0 && (
          <View style={styles.listaHeader}>
            <Text style={styles.listaHeaderText}>
              Histórico ({todosItens.length})
            </Text>
          </View>
        )}
      </View>
    );
  }

  // ─── Cabeçalho de cada pasta (Sessões/Estudos/Outros) ─
  function renderSectionHeader({ section }) {
    return (
      <View style={styles.pastaHeader}>
        <Text style={styles.pastaHeaderText}>{section.title} ({section.data.length})</Text>
      </View>
    );
  }

  // ─── RETORNO PRINCIPAL ───────────────────────────────
  return (
    <SafeAreaView style={styles.container} edges={embutido ? [] : ['top', 'bottom']}>
      {/* Header fixo */}
      {embutido ? null : Platform.OS === 'web' ? (
        // Computador: o voltar fica na barra de cima, como em toda tela.
        <CabecalhoTela titulo={paciente.nome || 'Cliente'} onVoltar={() => navigation.goBack()} />
      ) : (
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Text style={styles.backBtnText}>← Voltar</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {paciente.nome || 'Analisante'}
        </Text>
        <View style={{ width: 70 }} />
      </View>
      )}

      {/* Lista em pastas — Sessões / Estudos / Outros (item 10, v13) */}
      <SectionList
        sections={secoes}
        keyExtractor={(item) => `${item._itemType}_${item.id}`}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[
          styles.lista,
          Platform.OS === 'web' && styles.listaComputador,
          { paddingBottom: 20 }
        ]}
        ListHeaderComponent={ListHeader}
        ListEmptyComponent={
          <View style={styles.vazio}>
            <Ionicons name="leaf-outline" size={34} color="#A8CBBA" style={styles.vazioIcone} />
            <Text style={styles.vazioTexto}>
              {comArquivo
                ? 'Nenhum registro ainda'
                : 'Na versão Agenda, a ficha guarda só os dados administrativos.'}
            </Text>
          </View>
        }
        showsVerticalScrollIndicator={false}
      />

      {/* Editar/excluir um período de paralisação já registrado */}
      <Modal
        visible={!!periodoEmEdicao}
        transparent
        animationType="fade"
        onRequestClose={fecharEdicaoPeriodo}
      >
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="padding">
          <View style={styles.modalCard}>
            <Text style={styles.modalTitulo}>Editar período de paralisação</Text>

            <Text style={styles.modalLabel}>Início</Text>
            <TextInput
              style={styles.modalInput}
              value={dataInicioEdicao}
              onChangeText={(t) => setDataInicioEdicao(mascararDataBR(t))}
              onBlur={() => setDataInicioEdicao((v) => interpretarDataDigitada(v) || v)}
              placeholder="DD/MM/AAAA"
              keyboardType="numeric"
              maxLength={10}
            />

            <Text style={styles.modalLabel}>Fim</Text>
            <TextInput
              style={styles.modalInput}
              value={dataFimEdicao}
              onChangeText={(t) => setDataFimEdicao(mascararDataBR(t))}
              onBlur={() => setDataFimEdicao((v) => interpretarDataDigitada(v) || v)}
              placeholder="DD/MM/AAAA (vazio = em aberto)"
              keyboardType="numeric"
              maxLength={10}
            />

            <TouchableOpacity
              style={[styles.modalBtnSalvar, salvandoPeriodo && { opacity: 0.6 }]}
              onPress={salvarEdicaoPeriodo}
              disabled={salvandoPeriodo}
            >
              {salvandoPeriodo ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.modalBtnSalvarTexto}>Salvar</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modalBtnExcluir, salvandoPeriodo && { opacity: 0.6 }]}
              onPress={confirmarExclusaoPeriodo}
              disabled={salvandoPeriodo}
            >
              <Text style={styles.modalBtnExcluirTexto}>Excluir período</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.modalBtnCancelar} onPress={fecharEdicaoPeriodo} disabled={salvandoPeriodo}>
              <Text style={styles.modalBtnCancelarTexto}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

// ─── ESTILOS ───────────────────────────────────────────
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F5F0' },

  // Header fixo
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#FDFCFA', paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: '#EAE5DC',
  },
  backBtn: { width: 70 },
  backBtnText: { color: '#4D6B88', fontSize: 15, fontWeight: '600', lineHeight: 22 },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: '500', color: '#302C28', textAlign: 'center' },

  // Info do paciente
  infoCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: '#FDFCFA',
    marginHorizontal: 16, marginTop: 16, borderRadius: 16, padding: 16, elevation: 2,
  },
  avatar: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: '#4D6B88',
    justifyContent: 'center', alignItems: 'center', marginRight: 16,
  },
  avatarText: { color: '#fff', fontSize: 24, fontWeight: '500' },
  infoTextos: { flex: 1 },
  infoNome: { fontSize: 18, fontWeight: '500', color: '#302C28', marginBottom: 4 },
  infoSub: { fontSize: 13, color: '#8C857B', marginTop: 2, lineHeight: 19 },
  infoDuracao: { fontSize: 13, color: '#44745B', fontWeight: '600', marginTop: 6, lineHeight: 19 },
  infoCardEditHint: { opacity: 0.5, marginLeft: 8, lineHeight: 23 },

  divisoria: {
    height: 1, backgroundColor: '#EAE5DC', marginHorizontal: 16, marginTop: 16,
  },

  // Paralisação ⇄ Retorno
  btnParalizacao: {
    marginHorizontal: 16, marginTop: 12,
    backgroundColor: '#F1E4E3', borderRadius: 12, paddingVertical: 12,
    alignItems: 'center', borderWidth: 1, borderColor: '#E3C9C7',
  },
  btnParalizacaoTexto: { color: '#975451', fontWeight: '500', fontSize: 14, lineHeight: 20 },
  btnRetorno: { backgroundColor: '#E2EFE8', borderColor: '#C3DFCF' },
  btnFerias: {
    marginHorizontal: 16, marginTop: 12,
    backgroundColor: '#EEE8F5', borderRadius: 12, paddingVertical: 12,
    alignItems: 'center', borderWidth: 1, borderColor: '#D8CDE8',
  },
  btnFeriasTexto: { color: '#6E5A8A', fontWeight: '500', fontSize: 14, lineHeight: 20 },
  btnRetornoTexto: { color: '#44745B' },
  historicoLink: {
    fontSize: 12.5, color: '#497363', fontWeight: '600',
    marginHorizontal: 16, marginTop: 8,
  },
  historicoItem: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginHorizontal: 16, marginTop: 4, paddingVertical: 4,
  },
  historicoItemTexto: { fontSize: 12.5, color: '#756E66', lineHeight: 18 },
  historicoItemEditar: { opacity: 0.5, marginLeft: 8, lineHeight: 17 },

  // Modal de edição de período de paralisação
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center', alignItems: 'center', padding: 24,
  },
  modalCard: {
    width: '100%', backgroundColor: '#FDFCFA', borderRadius: 16, padding: 20, gap: 8,
  },
  modalTitulo: { fontSize: 16, fontWeight: '500', color: '#302C28', marginBottom: 8, lineHeight: 23 },
  modalLabel: { fontSize: 12, fontWeight: '600', color: '#8C857B', textTransform: 'uppercase', lineHeight: 17 },
  modalInput: {
    backgroundColor: '#F7F5F0', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, color: '#302C28', borderWidth: 1, borderColor: '#EAE5DC', marginBottom: 4,
  },
  modalBtnSalvar: {
    backgroundColor: '#497363', borderRadius: 10, paddingVertical: 12,
    alignItems: 'center', marginTop: 8,
  },
  modalBtnSalvarTexto: { color: '#fff', fontWeight: '500', fontSize: 14, lineHeight: 20 },
  modalBtnExcluir: {
    borderRadius: 10, paddingVertical: 12, alignItems: 'center',
    borderWidth: 1, borderColor: '#E3C9C7', marginTop: 4,
  },
  modalBtnExcluirTexto: { color: '#975451', fontWeight: '500', fontSize: 14, lineHeight: 20 },
  modalBtnCancelar: { alignItems: 'center', paddingVertical: 10, marginTop: 2 },
  modalBtnCancelarTexto: { color: '#8C857B', fontSize: 14, lineHeight: 20 },

  // Dados do acompanhamento
  dadosCard: {
    backgroundColor: '#FDFCFA',
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 16,
    padding: 16,
    elevation: 1,
  },
  infoRow: {
    flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12,
  },
  infoRowIcon: { width: 28, marginTop: 2 },
  infoRowContent: { flex: 1 },
  infoRowLabel: {
    fontSize: 12, color: '#8C857B', fontWeight: '600', marginBottom: 2,
    textTransform: 'uppercase', letterSpacing: 0.5,
  },
  infoRowValue: { fontSize: 15, color: '#302C28', lineHeight: 20 },

  // Cabeçalho da lista
  listaHeader: {
    marginHorizontal: 16, marginTop: 20, marginBottom: 8,
    paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: '#EAE5DC',
  },
  listaHeaderText: {
    fontSize: 15, fontWeight: '500', color: '#302C28',
  },

  // Cabeçalho de pasta (item 10, v13)
  pastaHeader: {
    marginHorizontal: 16, marginTop: 16, marginBottom: 6,
  },
  pastaHeaderText: {
    fontSize: 13, fontWeight: '500', color: '#756E66',
    textTransform: 'uppercase', letterSpacing: 0.5,
  },

  // Lista
  lista: { paddingHorizontal: 16 },
  listaComputador: { paddingHorizontal: 32, paddingTop: 28, maxWidth: 1100 },

  // Cards de item
  itemCard: {
    backgroundColor: '#FDFCFA', borderRadius: 14, padding: 14,
    flexDirection: 'row', alignItems: 'flex-start', elevation: 1,
    marginBottom: 10,
  },
  itemLeft: { flex: 1, flexDirection: 'row', alignItems: 'flex-start' },
  itemIcone: {
    width: 36, height: 36, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    marginRight: 12, marginTop: 2,
  },
  itemInfo: { flex: 1 },
  itemTopRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 4,
  },
  itemData: { fontSize: 12, color: '#A9A299', fontWeight: '500', lineHeight: 17 },
  // ⚠️ NOVO estilo: container das tags lado a lado com wrap
  itemTagsRow: {
    flexDirection: 'row', gap: 4, flexWrap: 'wrap', maxWidth: '55%',
  },
  itemTag: {
    borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3,
    flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  itemTagText: { fontSize: 11, fontWeight: '500', lineHeight: 16 },
  itemTitulo: { fontSize: 15, fontWeight: '500', color: '#302C28', marginBottom: 4, lineHeight: 22 },
  itemPreview: { fontSize: 13, color: '#756E66', lineHeight: 18 },
  itemSemConteudo: { fontSize: 12, color: '#A9A299', marginTop: 4, fontStyle: 'italic', lineHeight: 17 },

  // Ações
  itemActions: {
    flexDirection: 'column', gap: 4, marginLeft: 8, alignItems: 'center',
  },
  actionBtn: { padding: 6 },
  actionBtnText: { fontSize: 18 },

  // Vazio
  vazio: { alignItems: 'center', paddingTop: 48 },
  vazioIcone: { marginBottom: 12 },
  vazioTexto: { fontSize: 15, color: '#A9A299', lineHeight: 22 },
});