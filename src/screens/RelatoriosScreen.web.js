// ─── Relatórios, na versão de computador ────────────────────────────────
//
// No celular: lista de nomes → tela do cliente → tela do relatório. No
// computador tudo fica numa tela só, em três partes:
//
//  • à esquerda, os clientes (com busca) e, em cima, o atalho para o
//    relatório geral da clínica;
//  • no meio, os tipos de relatório explicados em uma linha cada (quais
//    usam IA e quais são calculados no app, sem custo), e a lista dos já
//    gerados daquele cliente;
//  • à direita, o relatório aberto para ler, copiar ou apagar.
//
// Gerar, estimar custo, bloquear sem crédito: igual ao celular
// (RelatoriosScreen.js, services/relatorios.js).
import { useState, useCallback, useEffect } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { listarPacientes } from '../services/database';
import {
  TIPOS_RELATORIO, TIPOS_ADMINISTRATIVOS, OPCOES_ULTIMAS_SESSOES, gerarRelatorio, listarRelatorios,
  estimarCustoRelatorio, deletarRelatorio,
} from '../services/relatorios';
import { mensagemDeErro } from '../services/erros';
import { formatarSaldoBRL } from '../services/creditosIA';
import { getSituacaoIA, avisoDeSaldoNegativo, avisoDeBloqueioIA } from '../services/usoDeIA';
import { getVersaoDaConta, temArquivo, VERSAO_COMPLETA } from '../services/versao';
import { papel, tinta, salvia, semantica } from '../theme';
import { Botao, Pilula, Carregando, Vazio, estilosUi as u } from '../web/ui';
import { estilosSemEscala } from '../web/larguraMaxima';

const EXPLICACAO = {
  ultimas_sessoes: 'A IA lê os registros das últimas sessões e faz um resumo.',
  resumo_geral: 'A IA lê todos os registros e resume o caso desde o início.',
  frequencia: 'Presenças, faltas e cancelamentos, a partir da agenda.',
  pagamento: 'O que foi pago e o que está em aberto, mês a mês.',
};
const ICONE = {
  ultimas_sessoes: 'sparkles-outline', resumo_geral: 'sparkles-outline',
  frequencia: 'calendar-outline', pagamento: 'cash-outline',
};

function quando(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

export default function RelatoriosScreen() {
  const navigation = useNavigation();
  const [pacientes, setPacientes] = useState(null);
  const [filtro, setFiltro] = useState('');
  const [paciente, setPaciente] = useState(null);
  const [historico, setHistorico] = useState(null);
  const [aberto, setAberto] = useState(null);
  const [quantidade, setQuantidade] = useState(3);
  const [gerando, setGerando] = useState(null);
  const [apagando, setApagando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [versao, setVersao] = useState(VERSAO_COMPLETA);

  useEffect(() => { getVersaoDaConta().then(setVersao).catch(() => {}); }, []);
  const tipos = temArquivo(versao) ? TIPOS_RELATORIO : TIPOS_RELATORIO.filter((t) => TIPOS_ADMINISTRATIVOS.includes(t.valor));

  useFocusEffect(useCallback(() => {
    listarPacientes().then(setPacientes).catch((e) => { setPacientes([]); Alert.alert('Erro', mensagemDeErro(e)); });
  }, []));

  const carregarHistorico = useCallback((p) => {
    if (!p) return;
    setHistorico(null);
    listarRelatorios(p.id).then(setHistorico).catch(() => setHistorico([]));
  }, []);

  useEffect(() => { carregarHistorico(paciente); setAberto(null); }, [paciente?.id]);

  async function gerar(tipo) {
    const info = TIPOS_RELATORIO.find((t) => t.valor === tipo);
    const parametros = tipo === 'ultimas_sessoes' ? { quantidade } : {};
    setGerando(tipo);
    let custo;
    let situacao;
    try {
      [custo, situacao] = await Promise.all([estimarCustoRelatorio(paciente, tipo, parametros), getSituacaoIA()]);
    } catch (e) {
      setGerando(null);
      Alert.alert('Não foi possível gerar', mensagemDeErro(e));
      return;
    }
    setGerando(null);
    if (custo > 0 && !situacao.pode) {
      const { titulo, texto } = avisoDeBloqueioIA(situacao.motivo);
      Alert.alert(titulo, texto);
      return;
    }
    const aviso = custo > 0 ? avisoDeSaldoNegativo(custo, situacao.saldoUsd) : null;
    const msg = custo > 0
      ? `${info?.label || tipo}\n\nCusto estimado (no pior caso): até ${formatarSaldoBRL(custo)}.${aviso ? `\n\n${aviso}` : ''}\n\nGerar mesmo assim?`
      : `${info?.label || tipo}\n\nEste relatório é calculado no próprio app, sem IA e sem custo. Gerar?`;
    Alert.alert('Confirmar geração', msg, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Gerar',
        onPress: async () => {
          setGerando(tipo);
          try {
            const r = await gerarRelatorio(paciente, tipo, parametros);
            setHistorico((h) => [r, ...(h || [])]);
            setAberto(r);
          } catch (e) {
            Alert.alert(e.assinaturaInativa || e.creditosInsuficientes ? 'Não foi possível gerar' : 'Erro ao gerar relatório', mensagemDeErro(e));
          } finally {
            setGerando(null);
          }
        },
      },
    ]);
  }

  function apagar(r) {
    Alert.alert('Apagar relatório', 'Este relatório será removido definitivamente. O crédito de IA já gasto não volta.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: async () => {
          setApagando(true);
          try {
            await deletarRelatorio(r.id);
            setHistorico((h) => (h || []).filter((x) => x.id !== r.id));
            setAberto(null);
          } catch (e) {
            Alert.alert('Erro ao apagar', mensagemDeErro(e));
          } finally {
            setApagando(false);
          }
        },
      },
    ]);
  }

  async function copiar(r) {
    try {
      await navigator.clipboard.writeText(r.conteudo || '');
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch (_) {
      Alert.alert('Não deu para copiar', 'Selecione o texto com o mouse e use Ctrl+C.');
    }
  }

  const lista = (pacientes || []).filter((p) => (p.nome || '').toLowerCase().includes(filtro.toLowerCase()));
  const nomeTipo = (v) => TIPOS_RELATORIO.find((t) => t.valor === v)?.label || v;

  return (
    <View style={s.tela}>
      <View style={s.colunaClientes}>
        <Pressable
          onPress={() => navigation.navigate('RelatoriosGerais')}
          accessibilityRole="link"
          style={({ hovered }) => [s.geral, hovered && { borderColor: salvia.tinta }]}
        >
          <View style={s.geralIcone}><Ionicons name="stats-chart-outline" size={16} color="#FFFFFF" /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.geralTitulo}>Relatório da clínica</Text>
            <Text style={u.detalhe}>Todos os clientes, por período</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={tinta.t400} />
        </Pressable>
        <Text style={s.colunaTitulo}>Relatórios por cliente</Text>
        <TextInput
          value={filtro}
          onChangeText={setFiltro}
          placeholder="Buscar cliente"
          placeholderTextColor={tinta.t400}
          style={s.busca}
          accessibilityLabel="Buscar cliente"
        />
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 2, paddingBottom: 16 }}>
          {pacientes === null ? <Carregando /> : lista.map((p) => {
            const sel = paciente?.id === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => setPaciente(p)}
                style={({ hovered }) => [s.cliente, sel && s.clienteSel, hovered && !sel && { backgroundColor: papel.veu }]}
              >
                <Text style={[s.clienteNome, sel && { color: salvia.funda, fontWeight: '600' }]} numberOfLines={1}>{p.nome}</Text>
                {sel ? <Ionicons name="chevron-forward" size={14} color={salvia.funda} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.meio}>
        {!paciente ? (
          <Vazio icone="document-text-outline" texto="Escolha um cliente à esquerda para gerar ou ler os relatórios dele. Para a clínica inteira, use o Relatório da clínica." />
        ) : (
          <>
            <View>
              <Text style={s.rotulo}>RELATÓRIOS DE</Text>
              <Text style={s.nome}>{paciente.nome}</Text>
            </View>
            <Text style={s.secao}>Gerar um relatório</Text>
            <View style={s.grade}>
              {tipos.map((t) => {
                const local = TIPOS_ADMINISTRATIVOS.includes(t.valor);
                return (
                  <View key={t.valor} style={s.cartao}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Ionicons name={ICONE[t.valor] || 'document-outline'} size={16} color={salvia.tinta} />
                      <Text style={s.cartaoTitulo}>{t.label}</Text>
                    </View>
                    <Text style={u.texto}>{EXPLICACAO[t.valor]}</Text>
                    <Pilula
                      texto={local ? 'Sem custo · calculado no app' : 'Usa IA · gasta crédito'}
                      cor={local ? semantica.sucesso.tinta : '#675A9A'}
                      fundo={local ? semantica.sucesso.veu : '#E2DFEF'}
                    />
                    {t.valor === 'ultimas_sessoes' ? (
                      <View style={s.chips}>
                        <Text style={u.detalhe}>Quantas sessões:</Text>
                        {OPCOES_ULTIMAS_SESSOES.map((n) => (
                          <Pressable
                            key={n}
                            onPress={() => setQuantidade(n)}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: quantidade === n }}
                            style={[s.chip, quantidade === n && s.chipAtivo]}
                          >
                            <Text style={[s.chipTxt, quantidade === n && { color: '#FFFFFF' }]}>{n}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                    <View style={{ flex: 1 }} />
                    <Botao principal texto="Gerar" icone="play-outline" carregando={gerando === t.valor} desabilitado={!!gerando && gerando !== t.valor} onPress={() => gerar(t.valor)} />
                  </View>
                );
              })}
            </View>

            <Text style={s.secao}>Já gerados</Text>
            <View style={s.painel}>
              {historico === null ? <Carregando /> : historico.length === 0 ? (
                <Text style={[u.detalhe, { padding: 16 }]}>Nenhum relatório gerado ainda para {paciente.nome}.</Text>
              ) : historico.map((r) => {
                const sel = aberto?.id === r.id;
                return (
                  <Pressable
                    key={r.id}
                    onPress={() => setAberto(r)}
                    style={({ hovered }) => [u.linha, sel && { backgroundColor: salvia.veu }, hovered && !sel && u.linhaHover, { cursor: 'pointer' }]}
                  >
                    <Ionicons name={ICONE[r.tipo] || 'document-outline'} size={16} color={salvia.tinta} />
                    <Text style={[u.nome, { flex: 1 }]}>{nomeTipo(r.tipo)}</Text>
                    <Text style={u.detalhe}>{quando(r.criado_em)}</Text>
                    <Ionicons name="chevron-forward" size={14} color={tinta.t400} />
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>

      {aberto ? (
        <View style={s.leitor}>
          <View style={s.leitorTopo}>
            <View style={{ flex: 1 }}>
              <Text style={s.leitorTitulo}>{nomeTipo(aberto.tipo)}</Text>
              <Text style={u.detalhe}>Gerado em {quando(aberto.criado_em)}</Text>
            </View>
            <Pressable onPress={() => setAberto(null)} accessibilityRole="button" accessibilityLabel="Fechar relatório" style={s.fechar}>
              <Ionicons name="close" size={18} color={tinta.t700} />
            </Pressable>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20 }}>
            {String(aberto.conteudo || '').trim() ? (
              <Text style={s.leitorTexto} selectable>{aberto.conteudo}</Text>
            ) : (
              <Text style={[s.leitorTexto, { fontStyle: 'italic', color: tinta.t500 }]}>
                Este relatório veio em branco por uma falha da IA. Pode apagá-lo e gerar de novo.
              </Text>
            )}
          </ScrollView>
          <View style={s.leitorRodape}>
            <Botao icone={copiado ? 'checkmark' : 'copy-outline'} texto={copiado ? 'Copiado' : 'Copiar texto'} onPress={() => copiar(aberto)} />
            <View style={{ flex: 1 }} />
            <Botao perigo icone="trash-outline" texto="Apagar" carregando={apagando} onPress={() => apagar(aberto)} />
          </View>
        </View>
      ) : null}
      {gerando && !aberto ? <ActivityIndicator style={{ position: 'absolute', right: 24, top: 24 }} color={salvia.tinta} /> : null}
    </View>
  );
}

const s = estilosSemEscala({
  tela: { flex: 1, flexDirection: 'row', backgroundColor: papel.base },
  colunaClientes: {
    width: 260, borderRightWidth: 1, borderRightColor: papel.linha, backgroundColor: papel.alto,
    paddingHorizontal: 12, paddingTop: 16, gap: 10,
  },
  geral: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10,
    borderWidth: 1, borderColor: salvia.suave, backgroundColor: papel.puro, cursor: 'pointer',
  },
  geralIcone: { width: 30, height: 30, borderRadius: 15, backgroundColor: salvia.tinta, alignItems: 'center', justifyContent: 'center' },
  geralTitulo: { fontSize: 14, fontWeight: '600', color: tinta.t900 },
  colunaTitulo: { fontSize: 13, fontWeight: '700', color: tinta.t700, paddingHorizontal: 4, marginTop: 6 },
  busca: {
    height: 36, borderWidth: 1, borderColor: papel.linhaForte, borderRadius: 8, backgroundColor: papel.puro,
    paddingHorizontal: 10, fontSize: 13, color: tinta.t900,
  },
  cliente: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, height: 36, borderRadius: 8, cursor: 'pointer' },
  clienteSel: { backgroundColor: salvia.veu },
  clienteNome: { flex: 1, fontSize: 14, color: tinta.t900 },
  meio: { padding: 28, gap: 14, maxWidth: 900, width: '100%' },
  rotulo: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, color: tinta.t500 },
  nome: { fontSize: 24, fontWeight: '600', color: tinta.t900, letterSpacing: -0.4, marginTop: 2 },
  secao: { fontSize: 15, fontWeight: '600', color: tinta.t900, marginTop: 8 },
  grade: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  cartao: {
    flexGrow: 1, flexBasis: 260, minHeight: 190, backgroundColor: papel.alto, borderWidth: 1, borderColor: papel.linha,
    borderRadius: 12, padding: 16, gap: 10,
  },
  cartaoTitulo: { fontSize: 15, fontWeight: '600', color: tinta.t900 },
  chips: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  chip: {
    minWidth: 30, height: 28, borderRadius: 14, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: papel.linhaForte, cursor: 'pointer',
  },
  chipAtivo: { backgroundColor: salvia.tinta, borderColor: salvia.tinta },
  chipTxt: { fontSize: 13, color: tinta.t700, fontWeight: '600' },
  painel: { backgroundColor: papel.alto, borderWidth: 1, borderColor: papel.linha, borderRadius: 12, overflow: 'hidden' },
  leitor: { width: 440, borderLeftWidth: 1, borderLeftColor: papel.linha, backgroundColor: papel.puro },
  leitorTopo: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, paddingHorizontal: 20,
    borderBottomWidth: 1, borderBottomColor: papel.linha,
  },
  leitorTitulo: { fontSize: 16, fontWeight: '600', color: tinta.t900 },
  fechar: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
  leitorTexto: { fontSize: 15, lineHeight: 24, color: tinta.t900 },
  leitorRodape: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14, paddingHorizontal: 20,
    borderTopWidth: 1, borderTopColor: papel.linha,
  },
});
