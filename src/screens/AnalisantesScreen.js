import React, { useState, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  FlatList, Alert, ActivityIndicator, Platform, TextInput, Pressable,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  listarPacientes, deletarPaciente, contarDadosDoPaciente, getParalizacoesPorPaciente,
} from '../services/database';
import { mensagemDeErro } from '../services/erros';
import { filtrarClientes, normalizarBusca } from '../services/filtroClientes';
import { formatarIdade, calcularDuracaoAnalise, formatarAnosEMeses } from '../services/validacao';
import MenuLateral from '../components/MenuLateral';
import CabecalhoTela from '../components/CabecalhoTela';
import { CLINICA_BUTTONS, ADMIN_BUTTONS } from '../constants/menuBotoes';
import DetalheAnalisanteScreen from './DetalheAnalisanteScreen';

// No computador a lista fica à esquerda e a ficha de quem se escolhe, ao
// lado (a mesma ficha que no celular abre numa tela à parte).
const COMPUTADOR = Platform.OS === 'web';

// Selo da situação: em andamento em verde, interrompida em amarelo.
function Situacao({ r, pequena }) {
  return (
    <View style={[styles.situacao, r.interrompida ? styles.situacaoParada : styles.situacaoAtiva, pequena && styles.situacaoPequena]}>
      <Text style={[styles.situacaoTxt, r.interrompida ? styles.situacaoTxtParada : styles.situacaoTxtAtiva, pequena && styles.situacaoTxtPequena]}>
        {r.situacao}
      </Text>
    </View>
  );
}

export default function AnalisantesScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const insets = useSafeAreaInsets();
  const [pacientes, setPacientes] = useState([]);
  const [paralisacoes, setParalisacoes] = useState({});
  const [removendoId, setRemovendoId] = useState(null);
  const [carregando, setCarregando] = useState(true);
  // Permite abrir direto na aba certa (ex: vindo do card "Supervisionandos" do Perfil).
  const [aba, setAba] = useState(route.params?.aba === 'supervisionandos' ? 'supervisionandos' : 'analisantes');
  const [menuAberto, setMenuAberto] = useState(false);
  const [busca, setBusca] = useState('');
  const [selecionadoId, setSelecionadoId] = useState(route.params?.selecionarId || null);
  // Computador: outras telas (Entradas, Cobrança, Agenda) abrem a lista já
  // com a ficha de um cliente escolhida.
  const pedidoSelecao = route.params?.selecionarId;
  React.useEffect(() => {
    if (!pedidoSelecao) return;
    setSelecionadoId(pedidoSelecao);
    setBusca('');
    const p = pacientes.find((x) => x.id === pedidoSelecao);
    if (p) setAba(p.eh_analisante === false && p.eh_supervisionando ? 'supervisionandos' : 'analisantes');
  }, [pedidoSelecao, pacientes]);

  // A busca vale para as duas abas: o que se digita continua ao trocar de
  // aba, e cada aba mostra quantos nomes combinam.
  const buscando = normalizarBusca(busca) !== '';
  const encontrados = filtrarClientes(pacientes, busca);
  const daAba = (lista, qual) => lista.filter((p) =>
    (qual === 'analisantes' ? p.eh_analisante !== false : p.eh_supervisionando === true));
  const listaFiltrada = daAba(encontrados, aba);
  const outraAba = aba === 'analisantes' ? 'supervisionandos' : 'analisantes';
  const naOutraAba = buscando ? daAba(encontrados, outraAba).length : 0;
  const rotuloAba = (qual, titulo) => {
    if (buscando) return `${titulo} (${daAba(encontrados, qual).length})`;
    return COMPUTADOR ? `${titulo} (${daAba(pacientes, qual).length})` : titulo;
  };
  const selecionado = COMPUTADOR
    ? (listaFiltrada.find((p) => p.id === selecionadoId) || listaFiltrada[0] || null)
    : null;

  async function carregar() {
    try {
      const [lista, paralisacoesLista] = await Promise.all([
        listarPacientes(),
        // Sem o histórico a duração ainda sai (até a paralisação ou hoje);
        // só não desconta as paralisações que tiveram retorno.
        getParalizacoesPorPaciente().catch(() => ({})),
      ]);
      setPacientes(lista);
      setParalisacoes(paralisacoesLista);
    } catch (e) {
      Alert.alert('Erro ao carregar', mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [])
  );

  function irParaFormulario(paciente = null) {
    navigation.navigate('PatientForm', paciente ? { paciente } : {});
  }

  /** Lista só o que existe de verdade, na ordem em que dói mais. */
  function descreverPerda(c) {
    const partes = [];
    const plural = (n, um, muitos) => `${n} ${n === 1 ? um : muitos}`;
    if (c.registros) partes.push(plural(c.registros, 'registro escrito', 'registros escritos'));
    if (c.compromissos) partes.push(plural(c.compromissos, 'compromisso', 'compromissos'));
    if (c.relatorios) partes.push(plural(c.relatorios, 'relatório', 'relatórios'));
    if (c.pagamentos) partes.push(plural(c.pagamentos, 'registro de pagamento', 'registros de pagamento'));
    return partes;
  }

  /**
   * Apagar um analisante derruba, em cascata, tudo que existe sobre ele:
   * registros, compromissos, relatórios,
   * pagamentos e a elaboração dos núcleos. Até aqui a tela perguntava
   * apenas `Deseja remover "Fulana"?` — a frase de tirar uma linha de uma
   * lista, para a ação mais destrutiva do app inteiro.
   *
   * Agora são dois passos: o primeiro DIZ o tamanho, com os números
   * contados no banco; o segundo existe para que ninguém chegue no fim
   * por reflexo.
   */
  function confirmarDelecao(id, nome) {
    (async () => {
      let contagem = null;
      setRemovendoId(id);
      try {
        contagem = await contarDadosDoPaciente(id);
      } catch (_) {
        // Não deu pra contar: seguir sem número é aceitável, seguir sem
        // aviso não. O texto abaixo cobre os dois casos.
      } finally {
        setRemovendoId(null);
      }

      const perdas = contagem ? descreverPerda(contagem) : [];
      const detalhe = perdas.length > 0
        ? `Isto apaga em definitivo:\n\n${perdas.map((t) => `• ${t}`).join('\n')}\n\nMais a elaboração clínica ligada a esses itens.`
        : 'Isto apaga em definitivo tudo que existe sobre esta pessoa: registros, compromissos, relatórios e histórico financeiro.';

      const seguir = await new Promise((resolve) => {
        Alert.alert(
          `Apagar ${nome} e todo o histórico?`,
          `${detalhe}\n\nNão há como desfazer.`,
          [
            { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Continuar', style: 'destructive', onPress: () => resolve(true) },
          ],
          { cancelable: false },
        );
      });
      if (!seguir) return;

      const confirmado = await new Promise((resolve) => {
        Alert.alert(
          'Tem certeza?',
          `O prontuário de ${nome} será apagado do servidor e não poderá ser recuperado — nem por nós.\n\nSe a intenção for apenas parar de atender, use "Paralisação da análise" na ficha: o histórico fica preservado.`,
          [
            { text: 'Não apagar', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Apagar tudo', style: 'destructive', onPress: () => resolve(true) },
          ],
          { cancelable: false },
        );
      });
      if (!confirmado) return;

      setRemovendoId(id);
      try {
        await deletarPaciente(id);
        await carregar();
      } catch (e) {
        Alert.alert('Erro ao remover', mensagemDeErro(e));
      } finally {
        setRemovendoId(null);
      }
    })();
  }

  // ⚠️ CORRIGIDO: não existe mais campo "codinome" — usa sempre o nome real
  function getInicial(item) {
    const ref = item.nome || 'A';
    return ref.charAt(0).toUpperCase();
  }

  function getNomeExibido(item) {
    return item.nome || '—';
  }

  // O que o cartão de cada cliente mostra: idade, duração da análise (ou da
  // supervisão, na aba Supervisionandos) e a situação — em andamento em
  // verde, interrompida em amarelo.
  function resumoDoCliente(item) {
    const duracao = calcularDuracaoAnalise({
      dataInicio: item.data_inicio,
      dataParalizacao: item.data_paralizacao,
      historico: paralisacoes[item.id] || [],
    });
    const supervisao = aba === 'supervisionandos';
    return {
      idade: formatarIdade(item.nascimento),
      duracao: formatarAnosEMeses(duracao),
      rotuloDuracao: supervisao ? 'Supervisão' : 'Análise',
      interrompida: !!item.data_paralizacao,
      situacao: item.data_paralizacao ? 'Interrompida' : (supervisao ? 'Em supervisão' : 'Em análise'),
    };
  }

  // Computador: uma linha por cliente (avatar, nome, um resumo), com a
  // escolhida marcada; editar e apagar aparecem ao passar o mouse.
  function renderItemComputador({ item }) {
    const r = resumoDoCliente(item);
    const resumo = [
      r.idade ? `Idade: ${r.idade}` : null,
      r.duracao ? `${r.rotuloDuracao}: ${r.duracao}` : null,
    ].filter(Boolean).join(' · ');
    const escolhido = selecionado?.id === item.id;
    return (
      <Pressable
        onPress={() => setSelecionadoId(item.id)}
        accessibilityRole="button"
        accessibilityState={{ selected: escolhido }}
        style={({ hovered }) => [styles.linhaPc, hovered && styles.linhaPcHover, escolhido && styles.cardEscolhido]}
      >
        {({ hovered }) => (
          <>
            <View style={[styles.avatarPc, item.data_paralizacao && styles.avatarPcParado]}>
              <Text style={styles.avatarPcTxt}>{getInicial(item)}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={styles.nomeLinhaPc}>
                <Text style={[styles.nomePc, escolhido && { color: '#3A5C4F' }]} numberOfLines={1}>{getNomeExibido(item)}</Text>
                <Situacao r={r} pequena />
              </View>
              {resumo ? <Text style={styles.resumoPc} numberOfLines={1}>{resumo}</Text> : null}
            </View>
            {hovered || escolhido || removendoId === item.id ? (
              <View style={styles.acoesPc}>
                <TouchableOpacity style={styles.actionBtn} onPress={() => irParaFormulario(item)} accessibilityLabel={`Editar ficha de ${getNomeExibido(item)}`}>
                  <Ionicons name="create-outline" size={17} color="#497363" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => confirmarDelecao(item.id, getNomeExibido(item))}
                  disabled={removendoId === item.id}
                  accessibilityLabel={`Apagar ${getNomeExibido(item)}`}
                >
                  {removendoId === item.id
                    ? <ActivityIndicator size="small" color="#975451" />
                    : <Ionicons name="trash-outline" size={17} color="#975451" />}
                </TouchableOpacity>
              </View>
            ) : null}
          </>
        )}
      </Pressable>
    );
  }

  function renderItem({ item }) {
    const r = resumoDoCliente(item);

    return (
      <View style={[styles.card, COMPUTADOR && styles.cardComputador, selecionado?.id === item.id && styles.cardEscolhido]}>
        <TouchableOpacity
          style={styles.cardMain}
          onPress={() => (COMPUTADOR
            ? setSelecionadoId(item.id)
            : navigation.navigate('PatientDetail', { paciente: item }))}
        >
          <Text style={styles.cardName} numberOfLines={1} ellipsizeMode="tail">
            {getNomeExibido(item)}
          </Text>

          <View style={styles.cardBody}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{getInicial(item)}</Text>
            </View>
            <View style={styles.cardInfo}>
              {r.idade ? <Text style={styles.cardInfoLinha}>Idade: {r.idade}</Text> : null}
              {r.duracao ? <Text style={styles.cardInfoLinha}>{r.rotuloDuracao}: {r.duracao}</Text> : null}
              <Situacao r={r} />
            </View>
          </View>
        </TouchableOpacity>

        <View style={styles.cardActions}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => irParaFormulario(item)}
            disabled={removendoId === item.id}
          >
            <Ionicons name="pencil-outline" size={18} color="#497363" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => confirmarDelecao(item.id, getNomeExibido(item))}
            disabled={removendoId === item.id}
          >
            {removendoId === item.id
              ? <ActivityIndicator size="small" color="#975451" />
              : <Ionicons name="trash-outline" size={18} color="#A9A299" />}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <CabecalhoTela
        titulo="Clientes"
        onVoltar={() => navigation.goBack()}
        acoes={(
          <>
            <TouchableOpacity style={styles.headerAcaoBtn} onPress={() => irParaFormulario()}>
              <Ionicons name="person-add-outline" size={22} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerAcaoBtn} onPress={() => setMenuAberto(true)}>
              <Ionicons name="menu-outline" size={24} color="#FFFFFF" />
            </TouchableOpacity>
          </>
        )}
      />

      <View style={COMPUTADOR ? styles.divisao : { flex: 1 }}>
      <View style={COMPUTADOR ? styles.colunaLista : { flex: 1 }}>
      <View style={styles.buscaWrap}>
        <View style={styles.buscaCaixa}>
          <Ionicons name="search-outline" size={18} color="#8C857B" />
          <TextInput
            value={busca}
            onChangeText={setBusca}
            placeholder="Buscar por nome, e-mail ou telefone"
            placeholderTextColor="#8C857B"
            style={styles.busca}
            accessibilityLabel="Buscar cliente"
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            clearButtonMode="never"
          />
          {busca ? (
            <TouchableOpacity
              onPress={() => setBusca('')}
              style={styles.buscaLimpar}
              accessibilityLabel="Limpar busca"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={18} color="#A9A299" />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      <View style={styles.abas}>
        <TouchableOpacity
          style={[styles.abaBtn, aba === 'analisantes' && styles.abaBtnAtiva]}
          onPress={() => setAba('analisantes')}
        >
          <Text style={[styles.abaBtnText, aba === 'analisantes' && styles.abaBtnTextAtiva]}>{rotuloAba('analisantes', 'Analisantes')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.abaBtn, aba === 'supervisionandos' && styles.abaBtnAtiva]}
          onPress={() => setAba('supervisionandos')}
        >
          <Text style={[styles.abaBtnText, aba === 'supervisionandos' && styles.abaBtnTextAtiva]}>{rotuloAba('supervisionandos', 'Supervisionandos')}</Text>
        </TouchableOpacity>
      </View>

      {carregando ? (
        <View style={styles.empty}>
          <ActivityIndicator size="large" color="#497363" />
        </View>
      ) : listaFiltrada.length === 0 && buscando ? (
        <View style={styles.empty}>
          <Ionicons name="search-outline" size={32} color="#A8CBBA" style={styles.emptyIcon} />
          <Text style={[styles.emptyText, { textAlign: 'center' }]}>
            {`Nenhum ${aba === 'analisantes' ? 'analisante' : 'supervisionando'} encontrado para “${busca.trim()}”`}
          </Text>
          {naOutraAba > 0 ? (
            <TouchableOpacity style={styles.emptyBtn} onPress={() => setAba(outraAba)}>
              <Text style={styles.emptyBtnText}>
                {`Ver ${naOutraAba} em ${outraAba === 'analisantes' ? 'Analisantes' : 'Supervisionandos'}`}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={() => setBusca('')}>
              <Text style={styles.limparLink}>Limpar a busca</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : listaFiltrada.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="leaf-outline" size={34} color="#A8CBBA" style={styles.emptyIcon} />
          <Text style={styles.emptyText}>
            {aba === 'analisantes' ? 'Nenhum analisante cadastrado' : 'Nenhum supervisionando cadastrado'}
          </Text>
          <TouchableOpacity style={styles.emptyBtn} onPress={() => irParaFormulario()}>
            <Text style={styles.emptyBtnText}>
              {aba === 'analisantes' ? 'Cadastrar primeiro analisante' : 'Cadastrar primeiro supervisionando'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={listaFiltrada}
          keyExtractor={(item) => item.id.toString()}
          renderItem={COMPUTADOR ? renderItemComputador : renderItem}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[styles.list, COMPUTADOR && styles.listComputador, { paddingBottom: insets.bottom + 16 }]}
        />
      )}
      </View>
      {COMPUTADOR ? (
        <View style={styles.colunaFicha}>
          {selecionado ? (
            <DetalheAnalisanteScreen key={selecionado.id} pacienteEmbutido={selecionado} />
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>Escolha um nome na lista para ver a ficha.</Text>
            </View>
          )}
        </View>
      ) : null}
      </View>

      <MenuLateral
        visible={menuAberto}
        onClose={() => setMenuAberto(false)}
        navigation={navigation}
        clinicaButtons={CLINICA_BUTTONS}
        adminButtons={ADMIN_BUTTONS}
        contextual={{
          titulo: aba === 'analisantes' ? 'Analisantes' : 'Supervisionandos',
          itens: [
            { icon: 'person-add-outline', label: 'Novo cadastro', onPress: () => irParaFormulario() },
          ],
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F5F0' },
  // Só no computador (lista + ficha lado a lado).
  divisao: { flex: 1, flexDirection: 'row' },
  colunaLista: { width: 340, borderRightWidth: 1, borderRightColor: '#EAE5DC', backgroundColor: '#FDFCFA' },
  colunaFicha: { flex: 1, minWidth: 0 },
  buscaWrap: { paddingHorizontal: 16, paddingTop: 12, backgroundColor: '#FDFCFA' },
  buscaCaixa: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    height: COMPUTADOR ? 38 : 44, borderWidth: 1, borderColor: '#DDD6CA', borderRadius: COMPUTADOR ? 8 : 22,
    paddingHorizontal: 12, backgroundColor: '#FFFFFF',
  },
  busca: {
    flex: 1, height: '100%', fontSize: COMPUTADOR ? 14 : 15, color: '#302C28', paddingVertical: 0,
    ...(COMPUTADOR ? { outlineStyle: 'none' } : null),
  },
  buscaLimpar: { padding: 2 },
  limparLink: { fontSize: 15, color: '#497363', fontWeight: '500', textDecorationLine: 'underline' },
  listComputador: { padding: 8, gap: 2 },
  cardComputador: {
    shadowOpacity: 0, elevation: 0, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10,
    backgroundColor: 'transparent',
  },
  cardEscolhido: { backgroundColor: '#E4EFE9' },
  linhaPc: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 10,
    borderRadius: 8, cursor: 'pointer', minHeight: 56,
  },
  linhaPcHover: { backgroundColor: '#F1EDE5' },
  avatarPc: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#497363', alignItems: 'center', justifyContent: 'center' },
  avatarPcParado: { backgroundColor: '#A9A299' },
  avatarPcTxt: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  nomeLinhaPc: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nomePc: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: '#302C28' },
  resumoPc: { fontSize: 12.5, color: '#756E66', marginTop: 1 },
  acoesPc: { flexDirection: 'row', gap: 2 },
  headerAcaoBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  abas: {
    flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12,
    backgroundColor: '#FDFCFA', borderBottomWidth: 1, borderBottomColor: '#EAE5DC', paddingBottom: 12,
  },
  abaBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 20, alignItems: 'center',
    backgroundColor: '#F7F5F0', borderWidth: 1, borderColor: '#EAE5DC',
  },
  abaBtnAtiva:  { backgroundColor: '#497363', borderColor: '#497363' },
  abaBtnText: { fontSize: 13, fontWeight: '500', color: '#756E66', lineHeight: 19 },
  abaBtnTextAtiva: { color: '#fff' },
  list:         { padding: 16, gap: 12 },
  card: {
    backgroundColor: '#FDFCFA', borderRadius: 14, padding: 14,
    flexDirection: 'row', alignItems: 'center',
    shadowColor: '#4E4941', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08, shadowRadius: 4, elevation: 2,
  },
  cardMain:     { flex: 1 },
  cardName: { fontSize: 16, fontWeight: '500', color: '#302C28', marginBottom: 8, lineHeight: 23 },
  cardBody:     { flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#497363',
    justifyContent: 'center', alignItems: 'center', marginRight: 14,
  },
  avatarText:   { color: '#fff', fontSize: 18, fontWeight: '500' },
  cardInfo:     { flex: 1, gap: 2 },
  cardInfoLinha: { fontSize: 13, color: '#756E66', lineHeight: 19 },
  // Situação: em andamento em verde, interrompida em amarelo.
  situacao: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 2, marginTop: 4 },
  situacaoPequena: { marginTop: 0, paddingHorizontal: 7, paddingVertical: 1 },
  situacaoAtiva: { backgroundColor: '#E4EFE9' },
  situacaoParada: { backgroundColor: '#FBF0CC' },
  situacaoTxt: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  situacaoTxtPequena: { fontSize: 11, lineHeight: 15 },
  situacaoTxtAtiva: { color: '#3A6B52' },
  situacaoTxtParada: { color: '#8A6A12' },
  cardActions:  { flexDirection: 'column', gap: 2, marginLeft: 6 },
  actionBtn:    { padding: 4 },
  actionBtnText: { fontSize: 15, lineHeight: 22 },
  empty:        { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyIcon:    { marginBottom: 16 },
  emptyText: { fontSize: 16, color: '#A9A299', marginBottom: 24, lineHeight: 23 },
  emptyBtn:     { backgroundColor: '#497363', borderRadius: 14, paddingHorizontal: 24, paddingVertical: 14 },
  emptyBtnText: { color: '#fff', fontWeight: '500', fontSize: 15, lineHeight: 22 },
});