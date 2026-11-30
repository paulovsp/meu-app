// ─── Busca Dr.Sig, na versão de computador ──────────────────────────────
//
// No celular, a escolha de quem consultar é uma nuvem de botões que some e
// aparece em cima da conversa. No computador ela fica fixa à esquerda, como
// uma lista com caixinhas (analisantes e supervisionandos separados), e a
// conversa ocupa o meio numa largura boa de ler. Enter envia; Shift+Enter
// pula linha. "Nova conversa" faz o que o "limpar" do celular faz.
//
// A pergunta, a estimativa de custo, a confirmação, a pseudonimização e a
// memória da conversa são as mesmas do celular (BuscaScreen.js,
// services/buscaChat.js).
import { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { listarPacientes } from '../services/database';
import {
  montarContextoSelecionados, estimarCustoResposta, chamarBuscaChat, criarSessaoRedacao,
  CreditosInsuficientesError, AssinaturaInativaError,
} from '../services/buscaChat';
import { formatarSaldoBRL } from '../services/creditosIA';
import { mensagemDeErro } from '../services/erros';
import { MENSAGEM_ASSINATURA_INATIVA } from '../services/assinatura';
import { useBloqueioIA } from '../hooks/useBloqueioIA';
import { useBloqueioArquivo } from '../hooks/useBloqueioArquivo';
import { MENSAGEM_SEM_CREDITOS } from '../services/usoDeIA';
import { papel, tinta, salvia } from '../theme';
import { Botao, Carregando, estilosUi as u } from '../web/ui';
import { estilosSemEscala } from '../web/larguraMaxima';

// A conversa sobrevive a sair e voltar da tela, até "Nova conversa".
const estado = {
  selecionadosIds: [],
  pergunta: '',
  trocas: [],
  sessaoRedacao: criarSessaoRedacao(),
};

function Caixa({ marcado }) {
  return <Ionicons name={marcado ? 'checkbox' : 'square-outline'} size={18} color={marcado ? salvia.tinta : tinta.t400} />;
}

export default function BuscaScreen() {
  const navigation = useNavigation();
  useBloqueioIA(navigation);
  useBloqueioArquivo(navigation);
  const [pessoas, setPessoas] = useState(null);
  const [ids, setIds] = useState(estado.selecionadosIds);
  const [pergunta, setPergunta] = useState(estado.pergunta);
  const [trocas, setTrocas] = useState(estado.trocas);
  const [enviando, setEnviando] = useState(false);
  const rolagem = useRef(null);

  useFocusEffect(useCallback(() => {
    listarPacientes().then(setPessoas).catch(() => setPessoas([]));
  }, []));

  useEffect(() => { estado.selecionadosIds = ids; }, [ids]);
  useEffect(() => { estado.pergunta = pergunta; }, [pergunta]);
  useEffect(() => { estado.trocas = trocas; }, [trocas]);

  function novaConversa() {
    const recomecar = () => {
      setIds([]); setPergunta(''); setTrocas([]);
      estado.selecionadosIds = []; estado.trocas = []; estado.sessaoRedacao = criarSessaoRedacao();
    };
    if (!trocas.length) { recomecar(); return; }
    Alert.alert('Nova conversa', 'A conversa atual será apagada da tela e a IA esquece o que foi perguntado. Continuar?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Começar de novo', onPress: recomecar },
    ]);
  }

  const lista = pessoas || [];
  const todos = lista.length > 0 && ids.length === lista.length;
  const alternar = (id) => setIds((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  const alternarGrupo = (grupo) => {
    const idsGrupo = grupo.map((p) => p.id);
    const tudo = idsGrupo.every((id) => ids.includes(id));
    setIds((a) => (tudo ? a.filter((id) => !idsGrupo.includes(id)) : [...new Set([...a, ...idsGrupo])]));
  };

  async function enviar() {
    const texto = pergunta.trim();
    if (!texto || enviando) return;
    if (!ids.length) {
      Alert.alert('Escolha ao menos uma pessoa', 'Marque na lista à esquerda quem a IA deve consultar.');
      return;
    }
    const selecionados = lista.filter((p) => ids.includes(p.id));
    const { contexto } = await montarContextoSelecionados(selecionados, estado.sessaoRedacao);
    const anterior = trocas.flatMap((t) => ([{ role: 'user', content: t.pergunta }, { role: 'assistant', content: t.resposta }]));
    const historico = [...anterior, { role: 'user', content: texto }];
    const custo = estimarCustoResposta({ contexto, historico });
    const nomes = selecionados.map((p) => p.nome).join(', ');
    Alert.alert(
      'Confirmar pergunta',
      `Sobre: ${nomes}.\n\nCusto estimado (no pior caso): até ${formatarSaldoBRL(custo)}.\n\nEnviar mesmo assim?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Enviar',
          onPress: async () => {
            setPergunta('');
            setEnviando(true);
            try {
              const { texto: resposta, custo: gasto } = await chamarBuscaChat(historico, contexto, estado.sessaoRedacao);
              setTrocas((p) => [...p, { id: `t-${Date.now()}`, pergunta: texto, resposta, custo: gasto, nomes }]);
            } catch (e) {
              if (e instanceof AssinaturaInativaError) Alert.alert('Assinatura inativa', MENSAGEM_ASSINATURA_INATIVA);
              else if (e instanceof CreditosInsuficientesError) Alert.alert('Créditos de IA esgotados', MENSAGEM_SEM_CREDITOS);
              else Alert.alert('Erro ao responder', mensagemDeErro(e, 'Tente novamente.'));
            } finally {
              setEnviando(false);
            }
          },
        },
      ],
    );
  }

  const analisantes = lista.filter((p) => p.eh_analisante !== false);
  const supervisionandos = lista.filter((p) => p.eh_supervisionando);

  function grupo({ titulo, itens }) {
    if (!itens.length) return null;
    const tudo = itens.every((p) => ids.includes(p.id));
    return (
      <View style={{ gap: 2 }}>
        <Pressable key={titulo} onPress={() => alternarGrupo(itens)} style={s.grupo} accessibilityRole="checkbox" accessibilityState={{ checked: tudo }}>
          <Text style={s.grupoTxt}>{titulo}</Text>
          <Text style={s.grupoAcao}>{tudo ? 'desmarcar' : 'marcar todos'}</Text>
        </Pressable>
        {itens.map((p) => {
          const marcado = ids.includes(p.id);
          return (
            <Pressable
              key={`${titulo}-${p.id}`}
              onPress={() => alternar(p.id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: marcado }}
              style={({ hovered }) => [s.pessoa, marcado && { backgroundColor: salvia.veu }, hovered && !marcado && { backgroundColor: papel.veu }]}
            >
              <Caixa marcado={marcado} />
              <Text style={[s.pessoaNome, marcado && { color: salvia.funda, fontWeight: '600' }]} numberOfLines={1}>{p.nome}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <View style={s.tela}>
      <View style={s.coluna}>
        <Text style={s.colunaTitulo}>Consultar os registros de</Text>
        <Text style={u.detalhe}>{ids.length ? `${ids.length} ${ids.length === 1 ? 'pessoa marcada' : 'pessoas marcadas'}` : 'Ninguém marcado ainda'}</Text>
        <Pressable onPress={() => setIds(todos ? [] : lista.map((p) => p.id))} style={s.pessoa} accessibilityRole="checkbox" accessibilityState={{ checked: todos }}>
          <Caixa marcado={todos} />
          <Text style={[s.pessoaNome, { fontWeight: '600' }]}>Todos</Text>
        </Pressable>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 14, paddingBottom: 16 }}>
          {pessoas === null ? <Carregando /> : (
            <>
              {grupo({ titulo: 'ANALISANTES', itens: analisantes })}
              {grupo({ titulo: 'SUPERVISIONANDOS', itens: supervisionandos })}
            </>
          )}
        </ScrollView>
      </View>

      <View style={{ flex: 1 }}>
        <View style={s.topo}>
          <View style={{ flex: 1 }}>
            <Text style={s.titulo}>Busca Dr.Sig</Text>
            <Text style={u.detalhe}>Pergunte à IA sobre os registros das pessoas marcadas. Ela lembra da conversa até você começar uma nova.</Text>
          </View>
          <Botao icone="refresh-outline" texto="Nova conversa" onPress={novaConversa} />
        </View>
        <ScrollView ref={rolagem} style={{ flex: 1 }} contentContainerStyle={s.conversa} onContentSizeChange={() => rolagem.current?.scrollToEnd({ animated: true })}>
          {trocas.length === 0 ? (
            <View style={s.vazio}>
              <Ionicons name="sparkles-outline" size={26} color="#675A9A" />
              <Text style={s.vazioTitulo}>Como usar</Text>
              <Text style={s.vazioTxt}>1. Marque à esquerda quem a IA deve consultar.</Text>
              <Text style={s.vazioTxt}>2. Escreva a pergunta embaixo, por exemplo: "Que temas se repetem nas últimas sessões?"</Text>
              <Text style={s.vazioTxt}>3. Antes de enviar, o Dr.Sig mostra quanto pode custar.</Text>
            </View>
          ) : trocas.map((t) => (
            <View key={t.id} style={{ gap: 10 }}>
              <View style={[s.bolha, s.bolhaVoce]}>
                <Text style={s.bolhaSobre}>Sobre: {t.nomes}</Text>
                <Text style={[s.bolhaTxt, { color: '#FFFFFF' }]} selectable>{t.pergunta}</Text>
              </View>
              <View style={[s.bolha, s.bolhaIA]}>
                <Text style={s.bolhaTxt} selectable>{t.resposta}</Text>
                <Text style={s.custo}>Custo: {formatarSaldoBRL(t.custo)}</Text>
              </View>
            </View>
          ))}
          {enviando ? (
            <View style={[s.bolha, s.bolhaIA, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
              <ActivityIndicator size="small" color={salvia.tinta} />
              <Text style={u.detalhe}>Consultando os registros…</Text>
            </View>
          ) : null}
        </ScrollView>
        <View style={s.entrada}>
          <TextInput
            value={pergunta}
            onChangeText={setPergunta}
            placeholder={ids.length ? 'Escreva sua pergunta… (Enter envia, Shift+Enter pula linha)' : 'Marque alguém à esquerda e escreva sua pergunta…'}
            placeholderTextColor={tinta.t400}
            multiline
            style={s.campo}
            onKeyPress={(e) => {
              if (e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
                e.preventDefault();
                enviar();
              }
            }}
            accessibilityLabel="Pergunta para a Busca Dr.Sig"
          />
          <Botao principal icone="send" texto="Enviar" desabilitado={!pergunta.trim() || enviando} onPress={enviar} />
        </View>
      </View>
    </View>
  );
}

const s = estilosSemEscala({
  tela: { flex: 1, flexDirection: 'row', backgroundColor: papel.base },
  coluna: {
    width: 270, borderRightWidth: 1, borderRightColor: papel.linha, backgroundColor: papel.alto,
    paddingHorizontal: 12, paddingTop: 20, gap: 8,
  },
  colunaTitulo: { fontSize: 14, fontWeight: '700', color: tinta.t900, paddingHorizontal: 4 },
  grupo: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 8, paddingVertical: 4, cursor: 'pointer' },
  grupoTxt: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, color: tinta.t500 },
  grupoAcao: { fontSize: 11, fontWeight: '600', color: salvia.funda },
  pessoa: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, height: 36, borderRadius: 8, cursor: 'pointer' },
  pessoaNome: { flex: 1, fontSize: 14, color: tinta.t900 },
  topo: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 28, paddingVertical: 16,
    borderBottomWidth: 1, borderBottomColor: papel.linha,
  },
  titulo: { fontSize: 22, fontWeight: '600', color: tinta.t900, letterSpacing: -0.3 },
  conversa: { padding: 28, gap: 22, maxWidth: 820, width: '100%', alignSelf: 'center' },
  vazio: {
    marginTop: 40, padding: 24, borderRadius: 14, backgroundColor: papel.alto, borderWidth: 1,
    borderColor: papel.linha, gap: 8, alignItems: 'flex-start',
  },
  vazioTitulo: { fontSize: 16, fontWeight: '600', color: tinta.t900 },
  vazioTxt: { fontSize: 14, color: tinta.t700, lineHeight: 21 },
  bolha: { borderRadius: 14, padding: 14, paddingHorizontal: 16, maxWidth: '88%', gap: 6 },
  bolhaVoce: { alignSelf: 'flex-end', backgroundColor: salvia.tinta },
  bolhaIA: { alignSelf: 'flex-start', backgroundColor: papel.puro, borderWidth: 1, borderColor: papel.linha },
  bolhaSobre: { fontSize: 11, color: '#E4EFE9' },
  bolhaTxt: { fontSize: 15, lineHeight: 23, color: tinta.t900 },
  custo: { fontSize: 11, color: tinta.t500 },
  entrada: {
    flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 16, paddingHorizontal: 28,
    borderTopWidth: 1, borderTopColor: papel.linha, backgroundColor: papel.alto,
  },
  campo: {
    flex: 1, minHeight: 44, maxHeight: 180, borderWidth: 1, borderColor: papel.linhaForte, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: tinta.t900, backgroundColor: papel.puro,
  },
});
