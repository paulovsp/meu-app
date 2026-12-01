// ─── Saídas, na versão de computador ────────────────────────────────────
//
// No celular: um total, a lista e um botão redondo que abre uma janela
// para lançar a despesa. No computador:
//
//  • o formulário de lançar fica na própria tela, em cima da tabela (sem
//    janela por cima), e o mesmo formulário serve para editar;
//  • a tabela mostra data, descrição, categoria e valor, com "Editar" e
//    "Remover" escritos em cada linha;
//  • ao lado, quanto foi para cada categoria e a comparação com o mês
//    anterior, além do que o próprio Dr.Sig cobrou (assinatura e créditos).
//
// As regras são as do celular (PagamentosScreen.js): despesa de curso é
// editada no curso; data em DD/MM/AAAA; recorrente repete todo mês.
import { useState, useCallback, useRef } from 'react';
import { View, Text, ScrollView, Pressable, Alert } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  listarDespesas, adicionarDespesa, editarDespesa, removerDespesa,
  getResumoAssinaturaECreditosDoMes, CATEGORIAS_DESPESA, labelCategoria, somarSaidas,
  getTotalSaidasDoMes, ehRecorrente, encerrarRecorrencia,
} from '../services/despesas';
import { formatarMoeda } from '../services/database';
import { mensagemDeErro } from '../services/erros';
import {
  hojeISO, dataISOParaBR, dataBRParaISO, mascararDataBR, interpretarDataDigitada,
} from '../services/validacao';
import { papel, tinta, salvia, semantica } from '../theme';
import {
  Topo, Painel, Numero, SeletorMes, Vazio, Carregando, Botao, Campo, Pilula, Barra,
  CabecaTabela, estilosUi as u, MESES,
} from '../web/ui';
import { estilosSemEscala } from '../web/larguraMaxima';

const COR_CATEGORIA = {
  aluguel: '#4B6B80', contas: '#776746', assinaturas: '#675A9A', analise_pessoal: '#8F5456',
  supervisao: '#447362', cursos: '#875B50', outros: '#756E66',
};

function Formulario({ editando, inicial, salvando, onSalvar, onCancelar }) {
  const [categoria, setCategoria] = useState(inicial.categoria);
  const [descricao, setDescricao] = useState(inicial.descricao);
  const [valor, setValor] = useState(inicial.valor);
  const [dataBR, setDataBR] = useState(inicial.dataBR);
  const [recorrente, setRecorrente] = useState(inicial.recorrente);

  function salvar() {
    onSalvar({ categoria, descricao, valor, dataBR, recorrente });
  }

  return (
    <Painel
      titulo={editando ? 'Editar despesa' : 'Nova despesa'}
      subtitulo={editando ? null : 'Lance o que saiu do consultório. Uma despesa recorrente aparece de novo todo mês.'}
      style={{ borderColor: salvia.suave }}
    >
      <View style={s.formLinha}>
        <Campo
          rotulo="Descrição"
          value={descricao}
          onChangeText={setDescricao}
          placeholder="Ex.: aluguel da sala"
          style={{ flex: 3, minWidth: 220 }}
          autoFocus
          onSubmitEditing={salvar}
        />
        <Campo
          rotulo="Valor (R$)"
          value={valor}
          onChangeText={(t) => setValor(t.replace(/[^\d,.]/g, ''))}
          placeholder="0,00"
          keyboardType="decimal-pad"
          style={{ width: 140 }}
          onSubmitEditing={salvar}
        />
        <Campo
          rotulo="Data"
          value={dataBR}
          onChangeText={(t) => setDataBR(mascararDataBR(t))}
          onBlur={() => setDataBR((v) => interpretarDataDigitada(v) || v)}
          placeholder="DD/MM/AAAA"
          style={{ width: 140 }}
          onSubmitEditing={salvar}
        />
      </View>
      <Text style={s.rotuloCampo}>Categoria</Text>
      <View style={s.categorias}>
        {CATEGORIAS_DESPESA.map((c) => {
          const ativo = c.valor === categoria;
          return (
            <Pressable
              key={c.valor}
              onPress={() => setCategoria(c.valor)}
              accessibilityRole="radio"
              accessibilityState={{ checked: ativo }}
              style={({ hovered }) => [s.chip, ativo && s.chipAtivo, hovered && !ativo && { backgroundColor: papel.veu }]}
            >
              <Text style={[s.chipTxt, ativo && s.chipTxtAtivo]}>{c.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={s.formRodape}>
        <Pressable
          onPress={() => setRecorrente((v) => !v)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: recorrente }}
          style={s.marcar}
        >
          <Ionicons name={recorrente ? 'checkbox' : 'square-outline'} size={18} color={recorrente ? salvia.tinta : tinta.t500} />
          <Text style={u.texto}>Despesa recorrente (todo mês)</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Botao texto="Cancelar" onPress={onCancelar} />
        <Botao principal icone="checkmark" texto={editando ? 'Salvar alterações' : 'Lançar despesa'} carregando={salvando} onPress={salvar} />
      </View>
    </Painel>
  );
}

export default function PagamentosScreen() {
  const navigation = useNavigation();
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth()); // 0-11 aqui; o serviço usa 1-12
  const [despesas, setDespesas] = useState(null);
  const [resumoSistema, setResumoSistema] = useState(null);
  const [anterior, setAnterior] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [form, setForm] = useState(null); // null = fechado; { id?, inicial }
  const [salvando, setSalvando] = useState(false);
  const chaveForm = useRef(0);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const antes = new Date(ano, mes - 1, 1);
      const [lista, resumo, totalAntes] = await Promise.all([
        listarDespesas(ano, mes + 1),
        getResumoAssinaturaECreditosDoMes(ano, mes + 1),
        getTotalSaidasDoMes(antes.getFullYear(), antes.getMonth() + 1).catch(() => null),
      ]);
      setDespesas(lista);
      setResumoSistema(resumo);
      setAnterior(totalAntes);
    } catch (e) {
      Alert.alert('Erro', mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }, [ano, mes]);

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  function novaDespesa() {
    chaveForm.current += 1;
    // Lançada no mês que está na tela: hoje, se for o mês atual; senão, dia 1.
    const ehAtual = ano === hoje.getFullYear() && mes === hoje.getMonth();
    const data = ehAtual ? hojeISO() : `${ano}-${String(mes + 1).padStart(2, '0')}-01`;
    setForm({ id: null, inicial: { categoria: 'outros', descricao: '', valor: '', dataBR: dataISOParaBR(data), recorrente: false } });
  }

  // Despesa prevista (mês que ainda não chegou): não existe ainda no
  // banco, então não há o que editar nem apagar aqui.
  function avisarPrevista(d) {
    Alert.alert(
      'Despesa prevista',
      `"${d.descricao}" se repete todo mês e será lançada sozinha quando este mês chegar. `
      + 'Para mudar o valor ou parar de repetir, edite a do mês atual.',
    );
  }

  function editar(d) {
    if (d.previsto) { avisarPrevista(d); return; }
    if (d.curso_id) {
      Alert.alert(
        'Despesa de curso',
        `"${d.descricao}" vem do cadastro do curso. Para mudar o valor ou a data, edite o curso.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Abrir curso', onPress: () => navigation.navigate('FormularioCurso', { cursoId: d.curso_id }) },
        ],
      );
      return;
    }
    chaveForm.current += 1;
    setForm({
      id: d.id,
      inicial: {
        categoria: d.categoria || 'outros', descricao: d.descricao || '',
        valor: String(Number(d.valor || 0)).replace('.', ','), dataBR: dataISOParaBR(d.data), recorrente: !!d.recorrente,
      },
    });
  }

  async function salvar({ categoria, descricao, valor, dataBR, recorrente }) {
    const texto = String(valor || '');
    const valorNum = parseFloat(texto.includes(',') ? texto.replace(/\./g, '').replace(',', '.') : texto);
    if (!descricao.trim()) { Alert.alert('Falta a descrição', 'Descreva a despesa.'); return; }
    if (!valorNum || valorNum <= 0) { Alert.alert('Valor inválido', 'Informe um valor maior que zero.'); return; }
    const dataISO = dataBRParaISO(interpretarDataDigitada(dataBR) || dataBR);
    if (!dataISO) { Alert.alert('Data inválida', 'Confira a data da despesa (DD/MM/AAAA).'); return; }
    setSalvando(true);
    try {
      const campos = { categoria, descricao, valor: valorNum, data: dataISO, recorrente };
      if (form?.id) await editarDespesa(form.id, campos);
      else await adicionarDespesa(campos);
      setForm(null);
      carregar();
    } catch (e) {
      Alert.alert('Erro ao salvar', mensagemDeErro(e));
    } finally {
      setSalvando(false);
    }
  }

  function remover(d) {
    if (d.previsto) { avisarPrevista(d); return; }
    const apagar = async (acao) => {
      try { await acao(); carregar(); } catch (e) { Alert.alert('Erro', mensagemDeErro(e)); }
    };
    // Despesa que se repete todo mês: apagar só a deste mês (os próximos
    // continuam vindo) ou parar de vez, apagando esta e as seguintes.
    if (ehRecorrente(d)) {
      Alert.alert(
        'Remover despesa recorrente',
        `"${d.descricao}" se repete todo mês. Remover só a deste mês, ou parar de repetir a partir deste mês?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Só deste mês', onPress: () => apagar(() => removerDespesa(d.id)) },
          { text: 'Parar de repetir', style: 'destructive', onPress: () => apagar(() => encerrarRecorrencia(d)) },
        ],
      );
      return;
    }
    Alert.alert('Remover despesa', `Remover "${d.descricao}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Remover', style: 'destructive', onPress: () => apagar(() => removerDespesa(d.id)) },
    ]);
  }

  const lista = despesas || [];
  const total = somarSaidas(lista, resumoSistema);
  const doDrSig = (resumoSistema?.assinaturaValorBRL || 0) + (resumoSistema?.creditosCompradosBRL || 0);
  const diferenca = anterior == null ? null : total - anterior;

  const porCategoria = CATEGORIAS_DESPESA.map((c) => ({
    ...c,
    total: lista.filter((d) => (d.categoria || 'outros') === c.valor).reduce((a, d) => a + Number(d.valor || 0), 0),
  })).filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
  const maiorCategoria = Math.max(1, ...porCategoria.map((c) => c.total));

  return (
    <View style={u.tela}>
      <ScrollView contentContainerStyle={u.rolagem} keyboardShouldPersistTaps="handled">
        <Topo titulo="Saídas" subtitulo="O que saiu do consultório no mês: despesas lançadas por você e o que o Dr.Sig cobrou.">
          <Botao principal icone="add" texto="Nova despesa" onPress={novaDespesa} />
        </Topo>
        <SeletorMes ano={ano} mes={mes} carregando={carregando && despesas !== null} onMudar={(a, m) => { setAno(a); setMes(m); setForm(null); }} />

        <View style={u.numeros}>
          <Numero icone="wallet-outline" rotulo={`Total de ${MESES[mes].toLowerCase()}`} valor={despesas ? formatarMoeda(total) : '…'} detalhe={lista.some((d) => d.previsto) ? 'Previsto: as recorrentes entram quando o mês chegar' : `${lista.length} ${lista.length === 1 ? 'despesa lançada' : 'despesas lançadas'}`} />
          <Numero
            icone="swap-vertical-outline"
            rotulo="Comparado ao mês anterior"
            valor={diferenca == null ? '—' : `${diferenca > 0 ? '+' : ''}${formatarMoeda(diferenca)}`}
            detalhe={anterior == null ? null : `${MESES[new Date(ano, mes - 1, 1).getMonth()]}: ${formatarMoeda(anterior)}`}
            cor={diferenca > 0 ? semantica.erro.tinta : diferenca < 0 ? semantica.sucesso.tinta : null}
          />
          <Numero icone="leaf-outline" rotulo="Dr.Sig (automático)" valor={resumoSistema ? formatarMoeda(doDrSig) : '…'} detalhe="Assinatura e créditos de IA" />
          <Numero
            icone="pie-chart-outline"
            rotulo="Maior gasto"
            valor={porCategoria[0] ? porCategoria[0].label : '—'}
            detalhe={porCategoria[0] ? formatarMoeda(porCategoria[0].total) : 'Nada lançado'}
          />
        </View>

        {form ? (
          <Formulario
            key={chaveForm.current}
            editando={!!form.id}
            inicial={form.inicial}
            salvando={salvando}
            onSalvar={salvar}
            onCancelar={() => setForm(null)}
          />
        ) : null}

        <View style={u.colunas}>
          <View style={u.colunaPrincipal}>
            <Painel titulo="Despesas lançadas" subtitulo="Clique numa despesa para editar." semPadding>
              {despesas === null ? <Carregando /> : lista.length === 0 ? (
                <Vazio icone="receipt-outline" texto="Nenhuma despesa lançada neste mês.">
                  <Botao icone="add" texto="Lançar a primeira" onPress={novaDespesa} />
                </Vazio>
              ) : (
                <>
                  <CabecaTabela colunas={[
                    { texto: 'Data', largura: 70 }, { texto: 'Descrição', flex: 3 }, { texto: 'Categoria', largura: 140 },
                    { texto: 'Valor', largura: 110, direita: true }, { texto: '', largura: 170 },
                  ]} />
                  {lista.map((d) => {
                    const [, m, dia] = (d.data || '').split('-');
                    return (
                      <Pressable key={d.id} onPress={() => editar(d)} style={({ hovered }) => [u.linha, hovered && u.linhaHover, { cursor: 'pointer' }]}>
                        <Text style={[s.celula, { width: 70 }]}>{dia}/{m}</Text>
                        <View style={{ flex: 3, minWidth: 0 }}>
                          <Text style={u.nome} numberOfLines={1}>{d.descricao}</Text>
                          {d.recorrente || d.previsto || d.curso_id ? (
                            <Text style={u.detalhe}>{[d.previsto ? 'Prevista: entra quando o mês chegar' : d.recorrente && 'Recorrente, todo mês', d.curso_id && 'Vem de um curso'].filter(Boolean).join(' · ')}</Text>
                          ) : null}
                        </View>
                        <View style={{ width: 140 }}>
                          <Pilula texto={labelCategoria(d.categoria)} cor={COR_CATEGORIA[d.categoria] || tinta.t700} />
                        </View>
                        <Text style={[u.valor, { width: 110 }]}>{formatarMoeda(d.valor)}</Text>
                        <View style={s.acoes}>
                          <Botao pequeno icone="create-outline" texto="Editar" onPress={() => editar(d)} />
                          <Botao pequeno perigo icone="trash-outline" texto="Remover" onPress={() => remover(d)} />
                        </View>
                      </Pressable>
                    );
                  })}
                </>
              )}
            </Painel>
          </View>

          <View style={u.colunaLado}>
            <Painel titulo="Por categoria">
              {porCategoria.length === 0 ? (
                <Text style={u.detalhe}>Sem despesas lançadas neste mês.</Text>
              ) : porCategoria.map((c) => (
                <View key={c.valor} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={u.texto}>{c.label}</Text>
                    <Text style={u.valor}>{formatarMoeda(c.total)}</Text>
                  </View>
                  <Barra fracao={c.total / maiorCategoria} cor={COR_CATEGORIA[c.valor]} />
                </View>
              ))}
            </Painel>
            <Painel titulo="Dr.Sig (automático)" subtitulo="Lançado sozinho, a partir da sua assinatura.">
              <View style={s.linhaLado}>
                <Text style={u.texto}>Assinatura{resumoSistema?.plano ? ` (${resumoSistema.plano})` : ''}</Text>
                <Text style={u.valor}>{formatarMoeda(resumoSistema?.assinaturaValorBRL)}</Text>
              </View>
              <View style={s.linhaLado}>
                <Text style={u.texto}>Créditos de IA comprados</Text>
                <Text style={u.valor}>{formatarMoeda(resumoSistema?.creditosCompradosBRL)}</Text>
              </View>
            </Painel>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const s = estilosSemEscala({
  celula: { fontSize: 13, color: tinta.t700 },
  acoes: { width: 170, flexDirection: 'row', gap: 6, justifyContent: 'flex-end' },
  formLinha: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  rotuloCampo: { fontSize: 12, fontWeight: '600', color: tinta.t700, marginTop: 4 },
  categorias: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: papel.linhaForte,
    justifyContent: 'center', backgroundColor: papel.puro, cursor: 'pointer',
  },
  chipAtivo: { backgroundColor: salvia.veu, borderColor: salvia.tinta },
  chipTxt: { fontSize: 13, color: tinta.t700 },
  chipTxtAtivo: { color: salvia.funda, fontWeight: '600' },
  formRodape: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 },
  marcar: { flexDirection: 'row', alignItems: 'center', gap: 8, cursor: 'pointer' },
  linhaLado: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
});
