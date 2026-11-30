// ─── Busca Dr.Sig ────────────────────────────────────────────────────────
//
// A busca própria do Dr.Sig, sem IA (30/11/2026). Tudo o que a analista
// escreveu, achado na hora, dentro do próprio sistema (nada sai, nada
// custa). Três abas:
//   • Buscar: palavras, expressões, temas; trechos marcados, linha do tempo
//     por mês, em que clientes aparece, e o que aparece junto;
//   • Temas: o dicionário temático (luto, sonhos, mãe, angústia...) contado
//     nos registros escolhidos, mês a mês — e os temas da própria analista;
//   • Palavras: as palavras mais frequentes e as que marcam um cliente.
// Os filtros (clientes, período, tipo) valem para as três.
//
// A antiga Busca Dr.Sig (conversa paga com IA) saiu do app em 30/11/2026, a
// pedido do Paulo: a IA fica só nos relatórios, nunca aberta ao usuário.
//
// Tudo é editável pela analista: os temas do dicionário (outras palavras,
// outro nome, esconder, voltar ao original), os temas dela, e as palavras
// que não quer ver nas listas de palavras.
//
// No computador (largura grande), os filtros ficam numa coluna à esquerda.
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView, FlatList,
  ActivityIndicator, Alert, Modal, Platform, useWindowDimensions, Pressable,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import CabecalhoTela from '../components/CabecalhoTela';
import { listarPacientes, getRecordById } from '../services/database';
import { useBloqueioArquivo } from '../hooks/useBloqueioArquivo';
import { mensagemDeErro } from '../services/erros';
import { GRUPOS_TEMAS, TEMAS_BUSCA } from '../constants/temasBusca';
import {
  montarArvore, interpretarConsulta, termosDaArvore, separarTrecho, filtrarPalavras,
  buscarRegistros, panoramaDaBusca, palavrasDosRegistros, mapaDeTemas,
  listarMeusTemas, salvarMeuTema, apagarMeuTema, esconderTema, combinarTemas, termosDoTexto,
  listarIgnoradas, ignorarPalavra, voltarPalavra,
  lerRecentes, guardarRecente, limparRecentes,
  PERIODOS, TIPOS, EXEMPLOS, intervaloDoPeriodo, rotuloMes, mesesContinuos, formatarDia,
} from '../services/buscaPropria';
import { papel, tinta, salvia, acento, semantica } from '../theme';

const COR = acento.busca; // { veu, tinta } — lilás da Busca
const MARCA = '#E9D9A6'; // fundo da palavra achada no trecho (âmbar lavado)
const POR_PAGINA = 30;

// Estado que sobrevive à tela ser desmontada (abrir um registro e voltar,
// ou trocar de tela pelo menu do computador): a busca continua onde estava.
const memoria = {
  texto: '',
  temasSel: [],
  pacientes: [],
  periodo: 'tudo',
  mes: null,
  tipos: [],
  ordem: 'relevancia',
  aba: 'buscar',
};

const TIPO_ROTULO = { sessao: 'Sessão', estudo: 'Estudo', outro: 'Outro' };

// ─── Pedaços pequenos ───────────────────────────────────────────────────

function TextoMarcado({ texto, style, numberOfLines }) {
  const partes = separarTrecho(texto);
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {partes.map((p, i) => (p.marcado
        ? <Text key={i} style={s.marcado}>{p.texto}</Text>
        : <Text key={i}>{p.texto}</Text>))}
    </Text>
  );
}

function Chip({ rotulo, ativo, onPress, icone, contagem, fechar, cor = COR, estilo }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[s.chip, ativo && { backgroundColor: cor.tinta, borderColor: cor.tinta }, estilo]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!ativo }}
    >
      {icone ? <Ionicons name={icone} size={13} color={ativo ? '#fff' : cor.tinta} /> : null}
      <Text style={[s.chipTexto, ativo && s.chipTextoAtivo]} numberOfLines={1}>{rotulo}</Text>
      {contagem != null ? (
        <Text style={[s.chipContagem, ativo && s.chipTextoAtivo]}>{contagem}</Text>
      ) : null}
      {fechar ? <Ionicons name="close" size={13} color={ativo ? '#fff' : tinta.t500} /> : null}
    </TouchableOpacity>
  );
}

function Secao({ titulo, children, acao, style }) {
  return (
    <View style={[s.secao, style]}>
      {titulo || acao ? (
        <View style={s.secaoTopo}>
          {titulo ? <Text style={s.secaoTitulo}>{titulo}</Text> : <View />}
          {acao}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Barrinhas por mês. `meses`: [{mes, qtd}]. Toque num mês filtra. */
function LinhaDoTempo({ meses, mesAtivo, onMes, altura = 56 }) {
  const rolagem = useRef(null);
  if (!meses?.length) return null;
  const max = Math.max(1, ...meses.map((m) => m.qtd));
  const mostrarRotulo = (i) => meses.length <= 12 || i === 0 || i === meses.length - 1 || meses[i].mes.endsWith('-01');
  return (
    <View>
      <ScrollView
        ref={rolagem}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.tempoLinha}
        onContentSizeChange={() => { if (!mesAtivo) rolagem.current?.scrollToEnd({ animated: false }); }}
      >
        {meses.map((m, i) => {
          const ativo = mesAtivo === m.mes;
          return (
            <Pressable
              key={m.mes}
              onPress={() => onMes?.(ativo ? null : m.mes)}
              style={s.tempoColuna}
              accessibilityRole="button"
              accessibilityLabel={`${rotuloMes(m.mes)}: ${m.qtd} registro${m.qtd === 1 ? '' : 's'}`}
            >
              <Text style={s.tempoQtd}>{m.qtd > 0 ? m.qtd : ''}</Text>
              <View style={[s.tempoTrilho, { height: altura }]}>
                <View
                  style={[
                    s.tempoBarra,
                    { height: m.qtd ? Math.max(3, (m.qtd / max) * altura) : 0 },
                    ativo && { backgroundColor: COR.tinta },
                    mesAtivo && !ativo && { opacity: 0.45 },
                  ]}
                />
              </View>
              <Text style={[s.tempoRotulo, ativo && { color: COR.tinta, fontWeight: '700' }]}>
                {mostrarRotulo(i) ? rotuloMes(m.mes) : ''}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Seletor que abre numa folha por cima (celular) — lista de opções. */
function Folha({ visivel, titulo, onFechar, children, rodape }) {
  return (
    <Modal visible={visivel} transparent animationType="fade" onRequestClose={onFechar}>
      <Pressable style={s.folhaFundo} onPress={onFechar}>
        <Pressable style={s.folha} onPress={() => {}}>
          <View style={s.folhaTopo}>
            <Text style={s.folhaTitulo}>{titulo}</Text>
            <TouchableOpacity onPress={onFechar} accessibilityLabel="Fechar" style={{ padding: 4 }}>
              <Ionicons name="close" size={22} color={tinta.t700} />
            </TouchableOpacity>
          </View>
          {children}
          {rodape}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ListaClientes({ pessoas, selecionados, onAlternar, onTodos, altura }) {
  const [filtro, setFiltro] = useState('');
  const visiveis = useMemo(() => {
    const f = filtro.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (!f) return pessoas;
    return pessoas.filter((p) => (p.nome || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(f));
  }, [pessoas, filtro]);
  return (
    <View>
      <View style={s.filtroNomeCaixa}>
        <Ionicons name="person-outline" size={15} color={tinta.t500} />
        <TextInput
          style={s.filtroNome}
          placeholder="Procurar cliente"
          placeholderTextColor={tinta.t400}
          value={filtro}
          onChangeText={setFiltro}
        />
      </View>
      <TouchableOpacity style={s.clienteLinha} onPress={onTodos}>
        <Ionicons
          name={selecionados.length === 0 ? 'radio-button-on' : 'radio-button-off'}
          size={18}
          color={selecionados.length === 0 ? COR.tinta : tinta.t400}
        />
        <Text style={[s.clienteNome, { fontWeight: '700' }]}>Todos os clientes</Text>
      </TouchableOpacity>
      <ScrollView style={altura ? { maxHeight: altura } : null} keyboardShouldPersistTaps="handled">
        {visiveis.map((p) => {
          const marcado = selecionados.includes(p.id);
          return (
            <TouchableOpacity key={p.id} style={s.clienteLinha} onPress={() => onAlternar(p.id)}>
              <Ionicons name={marcado ? 'checkbox' : 'square-outline'} size={18} color={marcado ? COR.tinta : tinta.t400} />
              <Text style={s.clienteNome} numberOfLines={1}>
                {p.nome}{p.eh_supervisionando && !p.eh_analisante ? '  · supervisão' : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
        {visiveis.length === 0 ? <Text style={s.vazioPequeno}>Ninguém com esse nome.</Text> : null}
      </ScrollView>
    </View>
  );
}

function OpcoesPeriodo({ periodo, mes, onEscolher }) {
  return (
    <View style={s.opcoes}>
      {PERIODOS.filter((p) => p.id !== 'mes' || mes).map((p) => (
        <Chip
          key={p.id}
          rotulo={p.id === 'mes' ? rotuloMes(mes) : p.rotulo}
          ativo={periodo === p.id}
          onPress={() => onEscolher(p.id)}
        />
      ))}
    </View>
  );
}

function OpcoesTipo({ tipos, onAlternar }) {
  return (
    <View style={s.opcoes}>
      <Chip rotulo="Todos" ativo={tipos.length === 0} onPress={() => onAlternar(null)} />
      {TIPOS.map((t) => (
        <Chip key={t.id} rotulo={t.rotulo} ativo={tipos.includes(t.id)} onPress={() => onAlternar(t.id)} />
      ))}
    </View>
  );
}

// ─── Resultado ──────────────────────────────────────────────────────────

function CartaoResultado({ item, onAbrir, onCliente, mostrarCliente }) {
  return (
    <TouchableOpacity style={s.cartao} onPress={() => onAbrir(item)} activeOpacity={0.8}>
      <View style={s.cartaoTopo}>
        {mostrarCliente ? (
          <TouchableOpacity onPress={() => onCliente(item)} hitSlop={{ top: 6, bottom: 6 }}>
            <Text style={s.cartaoCliente} numberOfLines={1}>{item.paciente}</Text>
          </TouchableOpacity>
        ) : null}
        <Text style={s.cartaoData}>{formatarDia(item.dia)}</Text>
        <View style={s.cartaoTipo}>
          <Text style={s.cartaoTipoTexto}>{TIPO_ROTULO[item.tipo] || 'Registro'}</Text>
        </View>
      </View>
      {item.titulo ? (
        <TextoMarcado texto={item.titulo_marcado || item.titulo} style={s.cartaoTitulo} numberOfLines={2} />
      ) : null}
      {item.trechos ? (
        <TextoMarcado texto={item.trechos} style={s.cartaoTrecho} />
      ) : null}
    </TouchableOpacity>
  );
}

// ─── Editor de tema ─────────────────────────────────────────────────────

function EditorTema({ tema, onFechar, onMudou }) {
  const doDicionario = !!tema?.grupo && !tema?.meu; // tema que vem com o app
  const [nome, setNome] = useState(tema?.nome || '');
  const [termos, setTermos] = useState((tema?.termos || []).join(', '));
  const [salvando, setSalvando] = useState(false);
  const lista = termosDoTexto(termos);

  async function executar(acao) {
    setSalvando(true);
    try {
      await acao();
      onMudou();
    } catch (e) {
      Alert.alert('Não foi possível salvar', mensagemDeErro(e, 'Tente de novo.'));
    } finally {
      setSalvando(false);
    }
  }

  function salvar() {
    if (!nome.trim()) { Alert.alert('Dê um nome ao tema', 'Por exemplo: "Relação com o dinheiro".'); return; }
    if (lista.length === 0) { Alert.alert('Faltam as palavras', 'Escreva as palavras ou expressões do tema, separadas por vírgula.'); return; }
    executar(() => salvarMeuTema({
      linhaId: tema?.linhaId, baseId: doDicionario ? tema.id : null, nome, termos: lista,
    }));
  }

  function apagar() {
    Alert.alert('Apagar tema?', `"${tema.nome}" sai da sua lista. Os registros não mudam.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Apagar', style: 'destructive', onPress: () => executar(() => apagarMeuTema(tema.linhaId)) },
    ]);
  }

  function voltarAoOriginal() {
    setNome(tema.original.nome);
    setTermos(tema.original.termos.join(', '));
    executar(() => apagarMeuTema(tema.linhaId));
  }

  function esconder() {
    Alert.alert('Esconder tema?', `"${tema.nome}" sai das listas. Você pode trazê-lo de volta em "Temas escondidos".`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Esconder', onPress: () => executar(() => esconderTema(tema)) },
    ]);
  }

  return (
    <Folha
      visivel
      titulo={tema?.id ? (doDicionario ? 'Editar tema do dicionário' : 'Editar tema') : 'Novo tema'}
      onFechar={onFechar}
      rodape={(
        <View style={s.folhaRodape}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', flex: 1 }}>
            {tema?.meu ? (
              <TouchableOpacity onPress={apagar} style={s.botaoTexto}>
                <Text style={[s.botaoTextoRotulo, { color: semantica.erro.tinta }]}>Apagar</Text>
              </TouchableOpacity>
            ) : null}
            {doDicionario ? (
              <TouchableOpacity onPress={esconder} style={s.botaoTexto}>
                <Text style={[s.botaoTextoRotulo, { color: tinta.t500 }]}>Esconder</Text>
              </TouchableOpacity>
            ) : null}
            {doDicionario && tema.editado ? (
              <TouchableOpacity onPress={voltarAoOriginal} style={s.botaoTexto}>
                <Text style={[s.botaoTextoRotulo, { color: COR.tinta }]}>Voltar ao original</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity onPress={salvar} style={s.botao} disabled={salvando}>
            {salvando ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.botaoRotulo}>Salvar</Text>}
          </TouchableOpacity>
        </View>
      )}
    >
      {doDicionario ? (
        <Text style={s.ajuda}>
          Este tema vem com o Dr.Sig. Suas mudanças valem só para você, e você pode voltar ao original quando quiser.
        </Text>
      ) : null}
      <Text style={s.rotuloCampo}>Nome</Text>
      <TextInput
        style={s.campo}
        value={nome}
        onChangeText={setNome}
        placeholder="Ex.: Relação com o dinheiro"
        placeholderTextColor={tinta.t400}
        maxLength={60}
      />
      <Text style={s.rotuloCampo}>Palavras e expressões</Text>
      <TextInput
        style={[s.campo, { minHeight: 120, textAlignVertical: 'top' }]}
        value={termos}
        onChangeText={setTermos}
        placeholder="Separe por vírgula. Ex.: dinheiro, dívida, herança, pagar as contas"
        placeholderTextColor={tinta.t400}
        multiline
      />
      <Text style={s.ajuda}>
        {lista.length} {lista.length === 1 ? 'item' : 'itens'}. Não precisa de plural nem de acento:
        "dívida" já acha "dividas". Expressões com mais de uma palavra são procuradas inteiras.
      </Text>
    </Folha>
  );
}

// ─── Tela ───────────────────────────────────────────────────────────────

export default function BuscaScreen() {
  const navigation = useNavigation();
  useBloqueioArquivo(navigation);
  const { width } = useWindowDimensions();
  const largo = Platform.OS === 'web' && width >= 900;

  const [texto, setTexto] = useState(memoria.texto);
  const [temasSel, setTemasSel] = useState(memoria.temasSel);
  const [pacientes, setPacientes] = useState(memoria.pacientes);
  const [periodo, setPeriodo] = useState(memoria.periodo);
  const [mes, setMes] = useState(memoria.mes);
  const [tipos, setTipos] = useState(memoria.tipos);
  const [ordem, setOrdem] = useState(memoria.ordem);
  const [aba, setAba] = useState(memoria.aba);

  const [pessoas, setPessoas] = useState([]);
  const [linhasTemas, setLinhasTemas] = useState([]);
  const [ignoradas, setIgnoradas] = useState([]);
  const [editandoPalavras, setEditandoPalavras] = useState(false);
  const [recentes, setRecentes] = useState([]);

  const [res, setRes] = useState({ itens: [], total: 0, carregando: false, erro: null, mais: false });
  const [panorama, setPanorama] = useState(null);
  const [mapa, setMapa] = useState(null);
  const [palavras, setPalavras] = useState(null);
  const [carregandoAba, setCarregandoAba] = useState(false);

  const [folha, setFolha] = useState(null); // 'clientes' | 'periodo' | 'tipo' | 'dicas'
  const [editor, setEditor] = useState(null); // tema em edição ({} = novo)
  const [temasPorGrupo, setTemasPorGrupo] = useState(false);
  const pedido = useRef(0);

  useEffect(() => {
    Object.assign(memoria, { texto, temasSel, pacientes, periodo, mes, tipos, ordem, aba });
  }, [texto, temasSel, pacientes, periodo, mes, tipos, ordem, aba]);

  useFocusEffect(useCallback(() => {
    listarPacientes().then(setPessoas).catch(() => {});
    listarMeusTemas().then(setLinhasTemas).catch(() => {});
    listarIgnoradas().then(setIgnoradas).catch(() => {});
    lerRecentes().then(setRecentes);
  }, []));

  const { dicionario, escondidos, meus: meusTemas } = useMemo(
    () => combinarTemas(TEMAS_BUSCA, linhasTemas),
    [linhasTemas],
  );
  const todosTemas = useMemo(() => [...dicionario, ...meusTemas], [dicionario, meusTemas]);

  function recarregarTemas() {
    listarMeusTemas().then(setLinhasTemas).catch(() => {});
    setEditor(null);
  }

  function tirarPalavra(palavra) {
    setIgnoradas((atual) => [...atual, palavra]);
    ignorarPalavra(palavra).catch((e) => {
      setIgnoradas((atual) => atual.filter((x) => x !== palavra));
      Alert.alert('Não foi possível tirar a palavra', mensagemDeErro(e, 'Tente de novo.'));
    });
  }

  function devolverPalavra(palavra) {
    setIgnoradas((atual) => atual.filter((x) => x !== palavra));
    voltarPalavra(palavra).catch(() => listarIgnoradas().then(setIgnoradas).catch(() => {}));
  }
  const temasEscolhidos = useMemo(
    () => temasSel.map((id) => todosTemas.find((t) => t.id === id)).filter(Boolean),
    [temasSel, todosTemas],
  );

  const arvore = useMemo(() => montarArvore(texto, temasEscolhidos), [texto, temasEscolhidos]);
  const arvoreTexto = useMemo(() => interpretarConsulta(texto), [texto]);
  const chaveArvoreTexto = JSON.stringify(arvoreTexto);
  const chaveArvore = JSON.stringify(arvore);

  const intervalo = useMemo(() => intervaloDoPeriodo(periodo, mes), [periodo, mes]);
  const filtros = useMemo(
    () => ({ pacientes, de: intervalo.de, ate: intervalo.ate, tipos }),
    [pacientes, intervalo, tipos],
  );
  const chaveFiltros = JSON.stringify(filtros);

  const nomesSelecionados = useMemo(
    () => pessoas.filter((p) => pacientes.includes(p.id)).map((p) => p.nome),
    [pessoas, pacientes],
  );

  // ── Buscar (com espera curta enquanto a pessoa digita) ──
  useEffect(() => {
    if (!arvore) {
      setRes({ itens: [], total: 0, carregando: false, erro: null, mais: false });
      setPanorama(null);
      return undefined;
    }
    const meu = ++pedido.current;
    setRes((r) => ({ ...r, carregando: true, erro: null }));
    const t = setTimeout(async () => {
      try {
        const [r, p] = await Promise.all([
          buscarRegistros(arvore, filtros, { ordem, limite: POR_PAGINA }),
          panoramaDaBusca(arvore, filtros),
        ]);
        if (meu !== pedido.current) return;
        setRes({ itens: r.itens, total: r.total, carregando: false, erro: null, mais: false });
        setPanorama(p);
      } catch (e) {
        if (meu !== pedido.current) return;
        setRes({ itens: [], total: 0, carregando: false, erro: mensagemDeErro(e, 'Não foi possível buscar agora.'), mais: false });
        setPanorama(null);
      }
    }, 320);
    return () => clearTimeout(t);
  }, [chaveArvore, chaveFiltros, ordem]);

  async function carregarMais() {
    if (res.mais || res.itens.length >= res.total) return;
    const meu = pedido.current;
    setRes((r) => ({ ...r, mais: true }));
    try {
      const r = await buscarRegistros(arvore, filtros, { ordem, limite: POR_PAGINA, deslocamento: res.itens.length });
      if (meu !== pedido.current) return;
      setRes((atual) => ({ ...atual, itens: [...atual.itens, ...r.itens], mais: false }));
    } catch {
      setRes((atual) => ({ ...atual, mais: false }));
    }
  }

  // ── Temas e Palavras: carregam quando a aba está aberta ──
  const chaveTemas = JSON.stringify(todosTemas.map((t) => [t.id, t.termos]));
  useEffect(() => {
    if (aba !== 'temas') return undefined;
    let cancelado = false;
    setCarregandoAba(true);
    mapaDeTemas(todosTemas, filtros, arvoreTexto)
      .then((m) => { if (!cancelado) setMapa(m); })
      .catch(() => { if (!cancelado) setMapa(null); })
      .finally(() => { if (!cancelado) setCarregandoAba(false); });
    return () => { cancelado = true; };
  }, [aba, chaveFiltros, chaveTemas, chaveArvoreTexto]);

  useEffect(() => {
    if (aba !== 'palavras') return undefined;
    let cancelado = false;
    setCarregandoAba(true);
    palavrasDosRegistros(filtros)
      .then((p) => { if (!cancelado) setPalavras(p); })
      .catch(() => { if (!cancelado) setPalavras(null); })
      .finally(() => { if (!cancelado) setCarregandoAba(false); });
    return () => { cancelado = true; };
  }, [aba, chaveFiltros]);

  // ── Ações ──
  function lembrar() {
    guardarRecente({ texto, temas: temasSel }).then(setRecentes);
  }

  async function abrirRegistro(item) {
    lembrar();
    try {
      const record = await getRecordById(item.id);
      if (!record) { Alert.alert('Registro não encontrado', 'Ele pode ter sido apagado.'); return; }
      navigation.navigate('RecordDetail', { record, busca: arvore });
    } catch (e) {
      Alert.alert('Não foi possível abrir', mensagemDeErro(e, 'Tente de novo.'));
    }
  }

  function filtrarCliente(id) {
    setPacientes([id]);
  }

  function alternarCliente(id) {
    setPacientes((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id]));
  }

  function escolherPeriodo(id) {
    setPeriodo(id);
    if (id !== 'mes') setMes(null);
    if (!largo) setFolha(null);
  }

  function escolherMes(m) {
    if (m) { setMes(m); setPeriodo('mes'); } else { setMes(null); setPeriodo('tudo'); }
  }

  function alternarTipo(id) {
    if (!id) { setTipos([]); return; }
    setTipos((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id]));
  }

  function alternarTema(id, irParaBusca = false) {
    setTemasSel((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id]));
    if (irParaBusca) setAba('buscar');
  }

  function buscarPalavra(palavra, juntar = false) {
    setTexto((atual) => (juntar && atual.trim() ? `${atual.trim()} ${palavra}` : palavra));
    setAba('buscar');
  }

  function usarRecente(r) {
    setTexto(r.texto || '');
    setTemasSel((r.temas || []).filter((id) => todosTemas.some((t) => t.id === id)));
    setAba('buscar');
  }

  function limparTudo() {
    setTexto('');
    setTemasSel([]);
    setPacientes([]);
    setPeriodo('tudo');
    setMes(null);
    setTipos([]);
  }

  function salvarComoTema() {
    const termos = termosDaArvore(arvoreTexto);
    setEditor({ nome: '', termos });
  }

  // ── Rótulos dos filtros ──
  const rotuloClientes = pacientes.length === 0
    ? 'Todos os clientes'
    : pacientes.length === 1 ? (nomesSelecionados[0] || '1 cliente') : `${pacientes.length} clientes`;
  const rotuloPeriodo = periodo === 'mes' && mes ? rotuloMes(mes) : (PERIODOS.find((p) => p.id === periodo)?.rotulo || 'Todo o período');
  const rotuloTipo = tipos.length === 0 ? 'Todos os tipos' : tipos.map((t) => TIPOS.find((x) => x.id === t)?.rotulo).join(', ');
  const temFiltro = pacientes.length > 0 || periodo !== 'tudo' || tipos.length > 0;

  // ─── Partes da tela ─────────────────────────────────────────────────

  const caixaBusca = (
    <View style={s.buscaCaixa}>
      <Ionicons name="search" size={18} color={COR.tinta} />
      <TextInput
        style={s.buscaCampo}
        placeholder='Palavra, "expressão", tema...'
        placeholderTextColor={tinta.t400}
        value={texto}
        onChangeText={(v) => { setTexto(v); if (aba !== 'buscar' && v) setAba('buscar'); }}
        onSubmitEditing={lembrar}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel="Buscar nas anotações"
      />
      {texto ? (
        <TouchableOpacity onPress={() => setTexto('')} accessibilityLabel="Apagar o texto" style={{ padding: 4 }}>
          <Ionicons name="close-circle" size={18} color={tinta.t400} />
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity onPress={() => setFolha('dicas')} accessibilityLabel="Como buscar" style={{ padding: 4 }}>
        <Ionicons name="help-circle-outline" size={20} color={tinta.t500} />
      </TouchableOpacity>
    </View>
  );

  const temasAtivos = temasEscolhidos.length ? (
    <View style={s.linhaChips}>
      {temasEscolhidos.map((t) => (
        <Chip key={t.id} rotulo={t.nome} icone="pricetag-outline" ativo fechar onPress={() => alternarTema(t.id)} />
      ))}
    </View>
  ) : null;

  const filtrosLinha = !largo ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filtrosLinha} keyboardShouldPersistTaps="handled">
      <Chip rotulo={rotuloClientes} icone="people-outline" ativo={pacientes.length > 0} onPress={() => setFolha('clientes')} />
      <Chip rotulo={rotuloPeriodo} icone="calendar-outline" ativo={periodo !== 'tudo'} onPress={() => setFolha('periodo')} />
      <Chip rotulo={rotuloTipo} icone="document-text-outline" ativo={tipos.length > 0} onPress={() => setFolha('tipo')} />
      {temFiltro ? (
        <TouchableOpacity onPress={() => { setPacientes([]); setPeriodo('tudo'); setMes(null); setTipos([]); }} style={s.limparFiltros}>
          <Text style={s.limparFiltrosTexto}>Limpar filtros</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  ) : null;

  const abas = (
    <View style={s.abas}>
      {[
        { id: 'buscar', rotulo: 'Buscar', icone: 'search-outline' },
        { id: 'temas', rotulo: 'Temas', icone: 'pricetags-outline' },
        { id: 'palavras', rotulo: 'Palavras', icone: 'text-outline' },
      ].map((a) => (
        <TouchableOpacity
          key={a.id}
          style={[s.aba, aba === a.id && s.abaAtiva]}
          onPress={() => setAba(a.id)}
          accessibilityRole="tab"
          accessibilityState={{ selected: aba === a.id }}
        >
          <Ionicons name={a.icone} size={15} color={aba === a.id ? COR.tinta : tinta.t500} />
          <Text style={[s.abaTexto, aba === a.id && s.abaTextoAtiva]}>{a.rotulo}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );

  // ── Aba Buscar, sem busca: por onde começar ──
  const inicio = (
    <View>
      {recentes.length ? (
        <Secao
          titulo="Buscas recentes"
          acao={(
            <TouchableOpacity onPress={() => { limparRecentes(); setRecentes([]); }}>
              <Text style={s.acaoTexto}>Limpar</Text>
            </TouchableOpacity>
          )}
        >
          <View style={s.linhaChips}>
            {recentes.map((r, i) => {
              const nomesTemas = (r.temas || []).map((id) => todosTemas.find((t) => t.id === id)?.nome).filter(Boolean);
              const rotulo = [r.texto, ...nomesTemas.map((n) => `#${n}`)].filter(Boolean).join(' ');
              return <Chip key={i} rotulo={rotulo} icone="time-outline" onPress={() => usarRecente(r)} />;
            })}
          </View>
        </Secao>
      ) : null}

      <Secao titulo="Busque por tema">
        <Text style={s.ajuda}>Cada tema procura dezenas de palavras ao mesmo tempo.</Text>
        <View style={s.linhaChips}>
          {dicionario.slice(0, 14).map((t) => (
            <Chip key={t.id} rotulo={t.nome} icone="pricetag-outline" onPress={() => alternarTema(t.id)} />
          ))}
          <Chip rotulo="Todos os temas" icone="apps-outline" onPress={() => setAba('temas')} />
        </View>
      </Secao>

      <Secao titulo="Experimente">
        {EXEMPLOS.map((e) => (
          <TouchableOpacity key={e.texto} style={s.exemplo} onPress={() => setTexto(e.texto)}>
            <Text style={s.exemploTexto}>{e.texto}</Text>
            <Text style={s.exemploExplica}>{e.explica}</Text>
          </TouchableOpacity>
        ))}
      </Secao>

      <Secao>
        <Text style={s.rodapeTexto}>
          A busca acontece dentro do Dr.Sig: nenhuma anotação sai do sistema, e nada é cobrado.
          Acento, plural e tempo do verbo não importam.
        </Text>
      </Secao>
    </View>
  );

  // ── Aba Buscar, com busca: panorama ──
  const junto = useMemo(() => {
    if (!panorama?.junto) return [];
    return filtrarPalavras(panorama.junto, {
      excluir: [
        ...termosDaArvore(arvore),
        ...nomesSelecionados,
        ...(panorama.por_cliente || []).map((c) => c.nome),
      ],
      ignoradas,
      limite: 16,
    });
  }, [panorama, chaveArvore, nomesSelecionados, ignoradas]);

  const meses = useMemo(() => mesesContinuos(panorama?.por_mes || []), [panorama]);

  const blocoPanorama = arvore && panorama && !panorama.vazia && panorama.total > 0 ? (
    <View>
      {meses.length > 1 || mes ? (
        <Secao titulo="Quando aparece" acao={mes ? (
          <TouchableOpacity onPress={() => escolherMes(null)}><Text style={s.acaoTexto}>Ver todos os meses</Text></TouchableOpacity>
        ) : null}>
          <LinhaDoTempo meses={meses} mesAtivo={mes} onMes={escolherMes} />
          <Text style={s.ajuda}>Toque num mês para ver só os registros dele.</Text>
        </Secao>
      ) : null}

      {(panorama.por_cliente || []).length > 1 ? (
        <Secao titulo="Em quais clientes">
          {(panorama.por_cliente || []).slice(0, 12).map((c) => {
            const max = panorama.por_cliente[0].qtd || 1;
            return (
              <TouchableOpacity key={c.id} style={s.barraLinha} onPress={() => filtrarCliente(c.id)}>
                <Text style={s.barraNome} numberOfLines={1}>{c.nome}</Text>
                <View style={s.barraTrilho}>
                  <View style={[s.barraCheia, { width: `${Math.max(4, (c.qtd / max) * 100)}%` }]} />
                </View>
                <Text style={s.barraQtd}>{c.qtd}</Text>
              </TouchableOpacity>
            );
          })}
          {(panorama.por_cliente || []).length > 12 ? (
            <Text style={s.ajuda}>E mais {panorama.por_cliente.length - 12} clientes.</Text>
          ) : null}
        </Secao>
      ) : null}

      {junto.length ? (
        <Secao titulo="Aparece junto">
          <Text style={s.ajuda}>Palavras frequentes nesses registros. Toque para refinar a busca.</Text>
          <View style={s.linhaChips}>
            {junto.map((p) => (
              <Chip key={p.palavra} rotulo={p.palavra} contagem={p.registros} icone="add" onPress={() => buscarPalavra(p.palavra, true)} />
            ))}
          </View>
        </Secao>
      ) : null}
    </View>
  ) : null;

  const resumo = arvore ? (
    <View style={s.resumo}>
      <Text style={s.resumoTexto}>
        {res.carregando && !res.total ? 'Buscando...' : res.erro ? '' : (
          <>
            <Text style={s.resumoNumero}>{res.total}</Text>
            {` registro${res.total === 1 ? '' : 's'}`}
            {panorama?.clientes > 1 ? ` em ${panorama.clientes} clientes` : ''}
          </>
        )}
      </Text>
      {res.carregando ? <ActivityIndicator size="small" color={COR.tinta} /> : null}
      <View style={{ flex: 1 }} />
      {arvoreTexto && termosDaArvore(arvoreTexto).length ? (
        <TouchableOpacity onPress={salvarComoTema} style={s.resumoAcao}>
          <Ionicons name="bookmark-outline" size={14} color={COR.tinta} />
          <Text style={s.acaoTexto}>Salvar como tema</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  ) : null;

  const ordemLinha = arvore && res.total > 1 ? (
    <View style={s.ordemLinha}>
      <Text style={s.ordemRotulo}>Ordem:</Text>
      {[
        { id: 'relevancia', rotulo: 'Mais relevantes' },
        { id: 'recentes', rotulo: 'Mais recentes' },
        { id: 'antigos', rotulo: 'Mais antigos' },
      ].map((o) => (
        <TouchableOpacity key={o.id} onPress={() => setOrdem(o.id)} style={[s.ordemOpcao, ordem === o.id && s.ordemOpcaoAtiva]}>
          <Text style={[s.ordemTexto, ordem === o.id && s.ordemTextoAtivo]}>{o.rotulo}</Text>
        </TouchableOpacity>
      ))}
    </View>
  ) : null;

  const semResultado = arvore && !res.carregando && !res.erro && res.total === 0 ? (
    <View style={s.nada}>
      <Ionicons name="search-outline" size={28} color={tinta.t400} />
      <Text style={s.nadaTitulo}>Nada encontrado</Text>
      <Text style={s.nadaTexto}>
        {temFiltro
          ? 'Os filtros podem estar escondendo resultados. '
          : ''}
        Tente menos palavras, "ou" entre alternativas (mãe ou pai) ou o começo da palavra (transf*).
      </Text>
      {temFiltro ? (
        <TouchableOpacity style={s.botaoSecundario} onPress={() => { setPacientes([]); setPeriodo('tudo'); setMes(null); setTipos([]); }}>
          <Text style={s.botaoSecundarioTexto}>Limpar filtros</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  ) : null;

  const erroBusca = res.erro ? (
    <View style={s.nada}>
      <Ionicons name="cloud-offline-outline" size={28} color={semantica.erro.tinta} />
      <Text style={s.nadaTexto}>{res.erro}</Text>
    </View>
  ) : null;

  const listaResultados = (
    <View>
      {res.itens.map((item) => (
        <CartaoResultado
          key={item.id}
          item={item}
          onAbrir={abrirRegistro}
          onCliente={(i) => filtrarCliente(i.patient_id)}
          mostrarCliente={pacientes.length !== 1}
        />
      ))}
      {res.itens.length < res.total ? (
        <TouchableOpacity style={s.botaoSecundario} onPress={carregarMais} disabled={res.mais}>
          {res.mais
            ? <ActivityIndicator size="small" color={COR.tinta} />
            : <Text style={s.botaoSecundarioTexto}>Mostrar mais ({res.total - res.itens.length})</Text>}
        </TouchableOpacity>
      ) : null}
    </View>
  );

  // ── Aba Temas ──
  const meses12 = useMemo(() => {
    // Eixo do mapa: os meses do período escolhido, ou os últimos 12.
    const fim = intervalo.ate ? new Date(`${intervalo.ate}T12:00:00`) : new Date();
    let ini = intervalo.de ? new Date(`${intervalo.de}T12:00:00`) : new Date(fim.getFullYear(), fim.getMonth() - 11, 1);
    if ((fim.getFullYear() - ini.getFullYear()) * 12 + fim.getMonth() - ini.getMonth() > 23) {
      ini = new Date(fim.getFullYear(), fim.getMonth() - 23, 1);
    }
    const lista = [];
    const d = new Date(ini.getFullYear(), ini.getMonth(), 1);
    while (d <= fim && lista.length < 24) {
      lista.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      d.setMonth(d.getMonth() + 1);
    }
    return lista;
  }, [intervalo]);

  function linhaTema(tema, dado, max) {
    const qtd = dado?.registros || 0;
    const ativo = temasSel.includes(tema.id);
    const porMes = dado?.por_mes || {};
    const maxMes = Math.max(1, ...meses12.map((m) => porMes[m] || 0));
    return (
      <View key={tema.id} style={s.temaLinha}>
        <TouchableOpacity style={s.temaCabeca} onPress={() => alternarTema(tema.id, true)}>
          <View style={{ flex: 1 }}>
            <Text style={[s.temaNome, ativo && { color: COR.tinta }]} numberOfLines={1}>
              {ativo ? '● ' : ''}{tema.nome}
              {tema.editado ? <Text style={s.temaEditado}>  · editado por você</Text> : null}
            </Text>
            <Text style={s.temaInfo}>
              {qtd === 0 ? 'Não aparece' : `${qtd} registro${qtd === 1 ? '' : 's'}${dado.clientes > 1 ? ` · ${dado.clientes} clientes` : ''}`}
            </Text>
          </View>
          <View style={s.temaBarraTrilho}>
            <View style={[s.temaBarra, { width: `${max ? (qtd / max) * 100 : 0}%` }]} />
          </View>
          <TouchableOpacity onPress={() => setEditor(tema)} style={{ padding: 6 }} accessibilityLabel={`Editar ${tema.nome}`}>
            <Ionicons name="create-outline" size={16} color={tinta.t500} />
          </TouchableOpacity>
        </TouchableOpacity>
        {qtd > 0 ? (
          <View style={s.temaMeses}>
            {meses12.map((m) => {
              const v = porMes[m] || 0;
              return (
                <View
                  key={m}
                  style={[s.temaMes, { backgroundColor: v ? COR.tinta : papel.veu, opacity: v ? 0.25 + 0.75 * (v / maxMes) : 1 }]}
                />
              );
            })}
          </View>
        ) : null}
      </View>
    );
  }

  const dadosTema = useMemo(() => {
    const m = new Map();
    (mapa?.temas || []).forEach((t) => m.set(t.id, t));
    return m;
  }, [mapa]);
  const maxTema = Math.max(0, ...(mapa?.temas || []).map((t) => t.registros));

  const conteudoTemas = (
    <View>
      <Secao>
        <Text style={s.ajuda}>
          {arvoreTexto
            ? `Temas dentro dos registros que têm "${texto.trim()}". `
            : 'Quanto cada tema aparece nos registros escolhidos. '}
          {pacientes.length === 1 ? `Cliente: ${nomesSelecionados[0] || ''}. ` : ''}
          Toque num tema para ver os registros. Os quadradinhos são os meses ({rotuloMes(meses12[0])} a {rotuloMes(meses12[meses12.length - 1])}); quanto mais escuro, mais aparece.
        </Text>
        <View style={s.ordemLinha}>
          <TouchableOpacity onPress={() => setTemasPorGrupo(false)} style={[s.ordemOpcao, !temasPorGrupo && s.ordemOpcaoAtiva]}>
            <Text style={[s.ordemTexto, !temasPorGrupo && s.ordemTextoAtivo]}>Mais presentes</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setTemasPorGrupo(true)} style={[s.ordemOpcao, temasPorGrupo && s.ordemOpcaoAtiva]}>
            <Text style={[s.ordemTexto, temasPorGrupo && s.ordemTextoAtivo]}>Por grupo</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          {carregandoAba ? <ActivityIndicator size="small" color={COR.tinta} /> : null}
        </View>
      </Secao>

      <Secao
        titulo="Meus temas"
        acao={(
          <TouchableOpacity onPress={() => setEditor({})} style={s.resumoAcao}>
            <Ionicons name="add-circle-outline" size={16} color={COR.tinta} />
            <Text style={s.acaoTexto}>Criar tema</Text>
          </TouchableOpacity>
        )}
      >
        {meusTemas.length === 0 ? (
          <Text style={s.ajuda}>
            Crie temas com as palavras que importam para você ("dinheiro, dívida, herança") e eles
            passam a ser contados aqui, como os do dicionário.
          </Text>
        ) : meusTemas.map((t) => linhaTema(t, dadosTema.get(t.id), maxTema))}
      </Secao>

      {temasPorGrupo ? GRUPOS_TEMAS.map((g) => (
        <Secao key={g.id} titulo={g.titulo}>
          {dicionario.filter((t) => t.grupo === g.id).map((t) => (
            linhaTema(t, dadosTema.get(t.id), maxTema)
          ))}
        </Secao>
      )) : (
        <Secao titulo="Dicionário do Dr.Sig">
          <Text style={s.ajuda}>Toque no lápis para acrescentar ou tirar palavras de um tema, mudar o nome ou escondê-lo.</Text>
          {[...dicionario]
            .sort((a, b) => (dadosTema.get(b.id)?.registros || 0) - (dadosTema.get(a.id)?.registros || 0))
            .map((t) => linhaTema(t, dadosTema.get(t.id), maxTema))}
        </Secao>
      )}

      {escondidos.length ? (
        <Secao titulo="Temas escondidos">
          <Text style={s.ajuda}>Toque para mostrar de novo.</Text>
          <View style={s.linhaChips}>
            {escondidos.map((t) => (
              <Chip
                key={t.id}
                rotulo={t.nome}
                icone="eye-outline"
                onPress={() => apagarMeuTema(t.linhaId).then(recarregarTemas).catch(() => {})}
              />
            ))}
          </View>
        </Secao>
      ) : null}
    </View>
  );

  // ── Aba Palavras ──
  const listaFreq = useMemo(
    () => filtrarPalavras(palavras?.frequentes, { excluir: nomesSelecionados, ignoradas, limite: 40 }),
    [palavras, nomesSelecionados, ignoradas],
  );
  const listaMarc = useMemo(
    () => filtrarPalavras(palavras?.marcantes, { excluir: nomesSelecionados, ignoradas, limite: 30 }),
    [palavras, nomesSelecionados, ignoradas],
  );

  function nuvemPalavras(lista, campo) {
    if (!lista.length) return <Text style={s.ajuda}>Ainda não há palavras suficientes.</Text>;
    const max = Math.max(...lista.map((p) => Number(p[campo]) || 0)) || 1;
    return (
      <View style={s.nuvem}>
        {lista.map((p) => {
          const peso = (Number(p[campo]) || 0) / max;
          return (
            <TouchableOpacity
              key={p.palavra}
              onPress={() => (editandoPalavras ? tirarPalavra(p.palavra) : buscarPalavra(p.palavra))}
              style={[s.nuvemItem, editandoPalavras && s.nuvemItemEditando]}
              accessibilityLabel={editandoPalavras ? `Tirar ${p.palavra} da lista` : `Buscar ${p.palavra}`}
            >
              <Text style={[s.nuvemPalavra, { fontSize: 13 + Math.round(peso * 9), opacity: 0.6 + 0.4 * peso }]}>
                {p.palavra}
              </Text>
              {editandoPalavras
                ? <Ionicons name="close-circle" size={14} color={semantica.erro.tinta} />
                : <Text style={s.nuvemQtd}>{campo === 'forca' ? `${p.forca}×` : p.vezes}</Text>}
            </TouchableOpacity>
          );
        })}
      </View>
    );
  }

  const conteudoPalavras = (
    <View>
      <Secao>
        <Text style={s.ajuda}>
          {pacientes.length === 0
            ? 'Palavras de todos os registros. Escolha um cliente para ver as palavras que marcam aquela análise.'
            : `Palavras dos registros de ${rotuloClientes}${periodo !== 'tudo' ? ` (${rotuloPeriodo.toLowerCase()})` : ''}.`}
          {' '}{editandoPalavras
            ? 'Toque numa palavra para tirá-la das listas.'
            : 'Toque numa palavra para buscá-la.'}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filtrosLinha}>
          <Chip rotulo="Consultório inteiro" icone="business-outline" ativo={pacientes.length === 0} onPress={() => setPacientes([])} />
          {pessoas.map((p) => (
            <Chip key={p.id} rotulo={p.nome} ativo={pacientes.length === 1 && pacientes[0] === p.id} onPress={() => setPacientes([p.id])} />
          ))}
        </ScrollView>
        <View style={s.ordemLinha}>
          <TouchableOpacity
            onPress={() => setEditandoPalavras((v) => !v)}
            style={[s.ordemOpcao, editandoPalavras && s.ordemOpcaoAtiva, s.resumoAcao]}
          >
            <Ionicons name={editandoPalavras ? 'checkmark' : 'create-outline'} size={14} color={COR.tinta} />
            <Text style={[s.ordemTexto, s.ordemTextoAtivo]}>{editandoPalavras ? 'Pronto' : 'Editar listas'}</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          {carregandoAba ? <ActivityIndicator size="small" color={COR.tinta} /> : null}
        </View>
      </Secao>
      {palavras && pacientes.length > 0 ? (
        <Secao titulo="O que marca este material">
          <Text style={s.ajuda}>
            Palavras que aparecem aqui muito mais do que no resto do consultório (o número diz
            quantas vezes mais).
          </Text>
          {nuvemPalavras(listaMarc, 'forca')}
        </Secao>
      ) : null}
      {palavras ? (
        <Secao titulo="Mais frequentes">
          <Text style={s.ajuda}>
            Em {palavras.registros} registro{palavras.registros === 1 ? '' : 's'}, sem as palavras comuns da fala. O número é quantas vezes aparece.
          </Text>
          {nuvemPalavras(listaFreq, 'vezes')}
        </Secao>
      ) : null}
      {ignoradas.length && (editandoPalavras || aba === 'palavras') ? (
        <Secao titulo="Palavras tiradas das listas">
          <Text style={s.ajuda}>
            Não aparecem nas listas de palavras nem em "Aparece junto", mas continuam sendo achadas
            pela busca. Toque para devolver.
          </Text>
          <View style={s.linhaChips}>
            {ignoradas.map((w) => <Chip key={w} rotulo={w} icone="arrow-undo-outline" onPress={() => devolverPalavra(w)} />)}
          </View>
        </Secao>
      ) : null}
    </View>
  );

  // ── Corpo de cada aba ──
  let corpo;
  if (aba === 'temas') corpo = <View style={largo && s.colunaLeitura}>{conteudoTemas}</View>;
  else if (aba === 'palavras') corpo = <View style={largo && s.colunaLeitura}>{conteudoPalavras}</View>;
  else if (!arvore) corpo = inicio;
  else if (largo) {
    corpo = (
      <View style={s.duasColunas}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {ordemLinha}
          {erroBusca}
          {semResultado}
          {listaResultados}
        </View>
        <View style={s.colunaPanorama}>{blocoPanorama}</View>
      </View>
    );
  } else {
    corpo = (
      <View>
        {blocoPanorama}
        {ordemLinha}
        {erroBusca}
        {semResultado}
        {listaResultados}
      </View>
    );
  }

  const painelFiltros = largo ? (
    <ScrollView style={s.painel} contentContainerStyle={{ padding: 16, gap: 18 }} keyboardShouldPersistTaps="handled">
      <View>
        <Text style={s.painelTitulo}>Clientes</Text>
        <ListaClientes
          pessoas={pessoas}
          selecionados={pacientes}
          onAlternar={alternarCliente}
          onTodos={() => setPacientes([])}
          altura={360}
        />
      </View>
      <View>
        <Text style={s.painelTitulo}>Período</Text>
        <OpcoesPeriodo periodo={periodo} mes={mes} onEscolher={escolherPeriodo} />
      </View>
      <View>
        <Text style={s.painelTitulo}>Tipo de registro</Text>
        <OpcoesTipo tipos={tipos} onAlternar={alternarTipo} />
      </View>
      {temFiltro || texto || temasSel.length ? (
        <TouchableOpacity onPress={limparTudo} style={s.botaoSecundario}>
          <Text style={s.botaoSecundarioTexto}>Começar de novo</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  ) : null;

  const cabecalhoConteudo = (
    <View style={s.topo}>
      {caixaBusca}
      {filtrosLinha}
      {temasAtivos}
      {abas}
      {aba === 'buscar' ? resumo : null}
    </View>
  );

  return (
    <SafeAreaView style={s.container} edges={['bottom']}>
      <CabecalhoTela
        titulo="Busca Dr.Sig"
        onVoltar={() => navigation.goBack()}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
        <View style={largo ? s.largoLinha : { flex: 1 }}>
          {painelFiltros}
          <FlatList
            style={{ flex: 1 }}
            data={[0]}
            keyExtractor={() => 'corpo'}
            renderItem={() => <View style={s.corpo}>{corpo}</View>}
            ListHeaderComponent={cabecalhoConteudo}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[s.rolagem, largo && s.rolagemLarga]}
            onEndReached={aba === 'buscar' && arvore ? carregarMais : undefined}
            onEndReachedThreshold={0.4}
          />
        </View>
      </KeyboardAvoidingView>

      {/* ── Folhas (celular) ── */}
      <Folha
        visivel={folha === 'clientes'}
        titulo="Clientes"
        onFechar={() => setFolha(null)}
        rodape={(
          <View style={s.folhaRodape}>
            <View />
            <TouchableOpacity onPress={() => setFolha(null)} style={s.botao}>
              <Text style={s.botaoRotulo}>Pronto</Text>
            </TouchableOpacity>
          </View>
        )}
      >
        <ListaClientes
          pessoas={pessoas}
          selecionados={pacientes}
          onAlternar={alternarCliente}
          onTodos={() => setPacientes([])}
          altura={340}
        />
      </Folha>
      <Folha visivel={folha === 'periodo'} titulo="Período" onFechar={() => setFolha(null)}>
        <OpcoesPeriodo periodo={periodo} mes={mes} onEscolher={escolherPeriodo} />
        <Text style={s.ajuda}>Para um mês só, toque nele na linha do tempo dos resultados.</Text>
      </Folha>
      <Folha visivel={folha === 'tipo'} titulo="Tipo de registro" onFechar={() => setFolha(null)}>
        <OpcoesTipo tipos={tipos} onAlternar={alternarTipo} />
      </Folha>
      <Folha visivel={folha === 'dicas'} titulo="Como buscar" onFechar={() => setFolha(null)}>
        <ScrollView style={{ maxHeight: 420 }}>
          {[
            ['mãe culpa', 'registros com as duas palavras'],
            ['"medo de morrer"', 'a expressão exata, entre aspas'],
            ['mãe ou pai', 'qualquer uma das duas'],
            ['sonho -pesadelo', 'com sonho e sem pesadelo (também: sonho sem pesadelo)'],
            ['transf*', 'palavras que começam assim: transferência, transformar...'],
            ['mãe perto de culpa', 'as duas a até 8 palavras de distância, em qualquer ordem'],
          ].map(([ex, ex2]) => (
            <TouchableOpacity key={ex} style={s.exemplo} onPress={() => { setTexto(ex); setFolha(null); setAba('buscar'); }}>
              <Text style={s.exemploTexto}>{ex}</Text>
              <Text style={s.exemploExplica}>{ex2}</Text>
            </TouchableOpacity>
          ))}
          <Text style={[s.ajuda, { marginTop: 10 }]}>
            Acento, maiúscula, plural, feminino e tempo do verbo não importam: "chorar" acha chorou,
            chorando, choro. Temas e filtros somam com o que você digitou.
          </Text>
        </ScrollView>
      </Folha>

      {editor ? (
        <EditorTema
          tema={editor}
          onFechar={() => setEditor(null)}
          onMudou={recarregarTemas}
        />
      ) : null}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: papel.base },
  largoLinha: { flex: 1, flexDirection: 'row' },
  rolagem: { paddingBottom: 32 },
  rolagemLarga: { paddingHorizontal: 8 },
  topo: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  corpo: { paddingHorizontal: 16, paddingTop: 4 },
  duasColunas: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  colunaPanorama: { width: 320 },
  colunaLeitura: { maxWidth: 860 },

  painel: { width: 280, flexGrow: 0, borderRightWidth: 1, borderRightColor: papel.linha, backgroundColor: papel.alto },
  painelTitulo: { fontSize: 12, fontWeight: '700', color: tinta.t500, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 8 },

  buscaCaixa: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: papel.alto, borderRadius: 14, borderWidth: 1, borderColor: COR.veu,
    paddingHorizontal: 12, paddingVertical: Platform.OS === 'web' ? 10 : 4,
  },
  buscaCampo: { flex: 1, fontSize: 16, color: tinta.t900, paddingVertical: 8, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null) },

  filtrosLinha: { gap: 8, paddingRight: 8 },
  limparFiltros: { justifyContent: 'center', paddingHorizontal: 6 },
  limparFiltrosTexto: { fontSize: 13, color: COR.tinta, fontWeight: '600', lineHeight: 18 },
  linhaChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 260,
    paddingHorizontal: 11, paddingVertical: 7, borderRadius: 18,
    backgroundColor: papel.alto, borderWidth: 1, borderColor: papel.linha,
  },
  chipTexto: { fontSize: 13, fontWeight: '600', color: tinta.t700, lineHeight: 18, flexShrink: 1 },
  chipTextoAtivo: { color: '#fff' },
  chipContagem: { fontSize: 11, color: tinta.t500, fontWeight: '700', lineHeight: 16 },

  abas: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: papel.linha },
  aba: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1,
  },
  abaAtiva: { borderBottomColor: COR.tinta },
  abaTexto: { fontSize: 14, color: tinta.t500, fontWeight: '600', lineHeight: 20 },
  abaTextoAtiva: { color: COR.tinta },

  resumo: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 },
  resumoTexto: { fontSize: 14, color: tinta.t700, lineHeight: 20 },
  resumoNumero: { fontWeight: '800', color: tinta.t900 },
  resumoAcao: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4 },
  acaoTexto: { fontSize: 13, color: COR.tinta, fontWeight: '600', lineHeight: 18 },

  secao: { marginTop: 16, gap: 8 },
  secaoTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  secaoTitulo: { fontSize: 13, fontWeight: '700', color: tinta.t700, letterSpacing: 0.4, textTransform: 'uppercase' },
  ajuda: { fontSize: 13, color: tinta.t500, lineHeight: 19 },
  vazioPequeno: { fontSize: 13, color: tinta.t500, padding: 10 },

  exemplo: { paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: papel.linha },
  exemploTexto: { fontSize: 15, color: COR.tinta, fontWeight: '700', lineHeight: 21 },
  exemploExplica: { fontSize: 13, color: tinta.t500, lineHeight: 18 },
  rodapeTexto: { fontSize: 13, color: tinta.t500, lineHeight: 19 },

  cartao: {
    backgroundColor: papel.alto, borderRadius: 14, padding: 14, marginTop: 10,
    borderWidth: 1, borderColor: papel.linha, gap: 6,
  },
  cartaoTopo: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  cartaoCliente: { fontSize: 14, fontWeight: '800', color: salvia.funda, lineHeight: 19, maxWidth: 220 },
  cartaoData: { fontSize: 13, color: tinta.t500, lineHeight: 18 },
  cartaoTipo: { backgroundColor: papel.veu, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  cartaoTipoTexto: { fontSize: 11, color: tinta.t500, fontWeight: '700', lineHeight: 15 },
  cartaoTitulo: { fontSize: 15, fontWeight: '700', color: tinta.t900, lineHeight: 21 },
  cartaoTrecho: { fontSize: 14, color: tinta.t700, lineHeight: 21 },
  marcado: { backgroundColor: MARCA, color: tinta.t900, fontWeight: '700' },

  ordemLinha: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 },
  ordemRotulo: { fontSize: 13, color: tinta.t500, lineHeight: 18 },
  ordemOpcao: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  ordemOpcaoAtiva: { backgroundColor: COR.veu },
  ordemTexto: { fontSize: 13, color: tinta.t500, fontWeight: '600', lineHeight: 18 },
  ordemTextoAtivo: { color: COR.tinta },

  tempoLinha: { alignItems: 'flex-end', gap: 4, paddingVertical: 4 },
  tempoColuna: { alignItems: 'center', width: 30 },
  tempoQtd: { fontSize: 10, color: tinta.t500, lineHeight: 14, height: 14 },
  tempoTrilho: { width: 16, justifyContent: 'flex-end' },
  tempoBarra: { width: 16, borderRadius: 4, backgroundColor: '#A99FD0' },
  tempoRotulo: { fontSize: 10, color: tinta.t500, lineHeight: 14, marginTop: 3, height: 14 },

  barraLinha: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  barraNome: { width: 120, fontSize: 13, color: tinta.t700, fontWeight: '600', lineHeight: 18 },
  barraTrilho: { flex: 1, height: 8, borderRadius: 4, backgroundColor: papel.veu, overflow: 'hidden' },
  barraCheia: { height: 8, borderRadius: 4, backgroundColor: '#A99FD0' },
  barraQtd: { width: 32, textAlign: 'right', fontSize: 12, color: tinta.t500, fontWeight: '700', lineHeight: 16 },

  nada: { alignItems: 'center', gap: 8, paddingVertical: 28, paddingHorizontal: 12 },
  nadaTitulo: { fontSize: 16, fontWeight: '700', color: tinta.t900, lineHeight: 22 },
  nadaTexto: { fontSize: 13, color: tinta.t500, textAlign: 'center', lineHeight: 19 },

  botao: {
    backgroundColor: COR.tinta, borderRadius: 12, paddingHorizontal: 22, paddingVertical: 11,
    alignItems: 'center', justifyContent: 'center', minWidth: 110,
  },
  botaoRotulo: { color: '#fff', fontSize: 15, fontWeight: '700', lineHeight: 20 },
  botaoTexto: { paddingVertical: 10, paddingHorizontal: 6 },
  botaoTextoRotulo: { fontSize: 15, fontWeight: '700', lineHeight: 20 },
  botaoSecundario: {
    alignSelf: 'center', marginTop: 14, paddingHorizontal: 18, paddingVertical: 10,
    borderRadius: 12, borderWidth: 1, borderColor: COR.veu, backgroundColor: papel.alto,
  },
  botaoSecundarioTexto: { color: COR.tinta, fontSize: 14, fontWeight: '700', lineHeight: 19 },

  temaLinha: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: papel.linha, gap: 6 },
  temaCabeca: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  temaNome: { fontSize: 14, fontWeight: '700', color: tinta.t900, lineHeight: 19 },
  temaEditado: { fontSize: 11, color: COR.tinta, fontWeight: '600' },
  temaInfo: { fontSize: 12, color: tinta.t500, lineHeight: 16 },
  temaBarraTrilho: { width: 90, height: 8, borderRadius: 4, backgroundColor: papel.veu, overflow: 'hidden' },
  temaBarra: { height: 8, borderRadius: 4, backgroundColor: '#A99FD0' },
  temaMeses: { flexDirection: 'row', gap: 3, flexWrap: 'wrap' },
  temaMes: { width: 14, height: 10, borderRadius: 2 },

  nuvem: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 14, rowGap: 6 },
  nuvemItem: { flexDirection: 'row', alignItems: 'baseline', gap: 3, paddingVertical: 2 },
  nuvemPalavra: { color: COR.tinta, fontWeight: '700' },
  nuvemItemEditando: { backgroundColor: semantica.erro.veu, borderRadius: 8, paddingHorizontal: 6 },
  nuvemQtd: { fontSize: 10, color: tinta.t400, fontWeight: '700' },

  folhaFundo: { flex: 1, backgroundColor: 'rgba(48,44,40,0.35)', justifyContent: 'flex-end', alignItems: 'center' },
  folha: {
    width: '100%', maxWidth: 560, backgroundColor: papel.puro, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 18, paddingBottom: 28, gap: 10, maxHeight: '88%',
    ...(Platform.OS === 'web' ? { borderRadius: 20, marginBottom: 'auto', marginTop: 'auto' } : null),
  },
  folhaTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  folhaTitulo: { fontSize: 18, fontWeight: '800', color: tinta.t900, lineHeight: 24 },
  folhaRodape: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  opcoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  filtroNomeCaixa: {
    flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: papel.linha,
    borderRadius: 10, paddingHorizontal: 10, marginBottom: 4, backgroundColor: papel.alto,
  },
  filtroNome: { flex: 1, fontSize: 14, color: tinta.t900, paddingVertical: 8, ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null) },
  clienteLinha: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  clienteNome: { flex: 1, fontSize: 14, color: tinta.t700, lineHeight: 19 },

  rotuloCampo: { fontSize: 13, fontWeight: '700', color: tinta.t700, lineHeight: 18 },
  campo: {
    borderWidth: 1, borderColor: papel.linha, borderRadius: 10, backgroundColor: papel.alto,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: tinta.t900,
  },
});
