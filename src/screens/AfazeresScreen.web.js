// ─── Afazeres, na versão de computador ──────────────────────────────────
//
// No celular: lista com alça de arrastar e uma janela para editar. No
// computador:
//
//  • o campo de novo afazer fica no topo (Enter adiciona);
//  • clicar no texto edita ali mesmo, com tamanho, negrito e cor na
//    própria linha (Enter salva, Esc cancela);
//  • subir e descer com as setas da linha, no lugar do arraste de dedo;
//  • "Esconder os feitos" para ver só o que falta.
//
// A ordem continua a montada pela pessoa: marcar como feito não muda o
// item de lugar (mesma regra do celular, services/afazeres.js).
import { useState, useCallback } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  listarAfazeres, adicionarAfazer, alternarAfazer, removerAfazer, reordenarAfazeres,
  editarAfazer, estiloDoAfazer, CORES_AFAZER,
} from '../services/afazeres';
import { mensagemDeErro } from '../services/erros';
import { papel, tinta, salvia } from '../theme';
import { Topo, Botao, BotaoIcone, Carregando, Vazio, Segmentos, estilosUi as u } from '../web/ui';
import { estilosSemEscala } from '../web/larguraMaxima';

const TAMANHOS = [{ valor: 'p', label: 'P' }, { valor: 'm', label: 'M' }, { valor: 'g', label: 'G' }];

function Edicao({ item, onSalvar, onCancelar }) {
  const [texto, setTexto] = useState(item.texto || '');
  const [tamanho, setTamanho] = useState(item.tamanho || 'm');
  const [negrito, setNegrito] = useState(!!item.negrito);
  const [cor, setCor] = useState(item.cor || null);
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!texto.trim()) { Alert.alert('Texto vazio', 'Escreva o afazer ou remova-o.'); return; }
    setSalvando(true);
    await onSalvar({ texto, tamanho, negrito, cor });
    setSalvando(false);
  }

  return (
    <View style={s.edicao}>
      <TextInput
        value={texto}
        onChangeText={setTexto}
        autoFocus
        style={[s.campo, estiloDoAfazer({ tamanho, negrito, cor })]}
        onSubmitEditing={salvar}
        onKeyPress={(e) => { if (e.nativeEvent.key === 'Escape') onCancelar(); }}
        accessibilityLabel="Texto do afazer"
      />
      <View style={s.edicaoBarra}>
        <Text style={u.detalhe}>Tamanho</Text>
        <Segmentos opcoes={TAMANHOS} valor={tamanho} onChange={setTamanho} />
        <Pressable
          onPress={() => setNegrito((v) => !v)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: negrito }}
          style={[s.negrito, negrito && s.negritoOn]}
        >
          <Text style={[s.negritoTxt, negrito && { color: '#FFFFFF' }]}>N</Text>
        </Pressable>
        <Text style={[u.detalhe, { marginLeft: 8 }]}>Cor</Text>
        <Pressable onPress={() => setCor(null)} accessibilityRole="radio" accessibilityLabel="Cor padrão" accessibilityState={{ checked: !cor }} style={[s.cor, { backgroundColor: tinta.t700 }, !cor && s.corSel]} />
        {Object.entries(CORES_AFAZER).map(([nome, c]) => (
          <Pressable
            key={nome}
            onPress={() => setCor(nome)}
            accessibilityRole="radio"
            accessibilityLabel={c.label}
            accessibilityState={{ checked: cor === nome }}
            style={[s.cor, { backgroundColor: c.valor }, cor === nome && s.corSel]}
          />
        ))}
        <View style={{ flex: 1 }} />
        <Botao pequeno texto="Cancelar" onPress={onCancelar} />
        <Botao pequeno principal icone="checkmark" texto="Salvar" carregando={salvando} onPress={salvar} />
      </View>
    </View>
  );
}

export default function AfazeresScreen() {
  const [itens, setItens] = useState(null);
  const [texto, setTexto] = useState('');
  const [adicionando, setAdicionando] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [esconderFeitos, setEsconderFeitos] = useState(false);
  const [mexendo, setMexendo] = useState(null);

  const carregar = useCallback(async () => {
    try { setItens(await listarAfazeres()); } catch (e) { setItens((x) => x || []); Alert.alert('Erro', mensagemDeErro(e)); }
  }, []);
  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  async function adicionar() {
    const t = texto.trim();
    if (!t || adicionando) return;
    setAdicionando(true);
    try {
      const novo = await adicionarAfazer(t);
      setItens((a) => [novo, ...(a || [])]);
      setTexto('');
    } catch (e) {
      Alert.alert('Erro', mensagemDeErro(e));
    } finally {
      setAdicionando(false);
    }
  }

  async function alternar(item) {
    const concluido = !item.concluido;
    setItens((a) => a.map((x) => (x.id === item.id ? { ...x, concluido } : x)));
    try { await alternarAfazer(item.id, concluido); } catch (e) { Alert.alert('Erro', mensagemDeErro(e)); carregar(); }
  }

  function remover(item) {
    Alert.alert('Remover afazer', `Remover "${item.texto}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: async () => {
          setItens((a) => a.filter((x) => x.id !== item.id));
          try { await removerAfazer(item.id); } catch (e) { Alert.alert('Erro', mensagemDeErro(e)); carregar(); }
        },
      },
    ]);
  }

  async function salvarEdicao(item, campos) {
    try {
      await editarAfazer(item.id, campos);
      setItens((a) => a.map((x) => (x.id === item.id ? { ...x, ...campos, texto: campos.texto.trim() } : x)));
      setEditandoId(null);
    } catch (e) {
      Alert.alert('Erro ao salvar', mensagemDeErro(e));
    }
  }

  async function mover(item, delta) {
    const lista = [...itens];
    const i = lista.findIndex((x) => x.id === item.id);
    const j = i + delta;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    setItens(lista);
    setMexendo(item.id);
    try { await reordenarAfazeres(lista.map((x) => x.id)); } catch (e) { Alert.alert('Erro', mensagemDeErro(e)); carregar(); } finally { setMexendo(null); }
  }

  const todos = itens || [];
  const visiveis = esconderFeitos ? todos.filter((x) => !x.concluido) : todos;
  const feitos = todos.filter((x) => x.concluido).length;

  return (
    <View style={u.tela}>
      <ScrollView contentContainerStyle={[u.rolagem, { maxWidth: 880 }]} keyboardShouldPersistTaps="handled">
        <Topo
          titulo="Afazeres"
          subtitulo={itens ? `${todos.length - feitos} a fazer · ${feitos} ${feitos === 1 ? 'feito' : 'feitos'}` : 'Suas anotações do que fazer.'}
        >
          {feitos > 0 ? (
            <Botao
              icone={esconderFeitos ? 'eye-outline' : 'eye-off-outline'}
              texto={esconderFeitos ? 'Mostrar os feitos' : 'Esconder os feitos'}
              onPress={() => setEsconderFeitos((v) => !v)}
            />
          ) : null}
        </Topo>

        <View style={s.novo}>
          <Ionicons name="add" size={20} color={salvia.tinta} />
          <TextInput
            value={texto}
            onChangeText={setTexto}
            placeholder="Novo afazer… (Enter adiciona)"
            placeholderTextColor={tinta.t400}
            style={s.novoCampo}
            onSubmitEditing={adicionar}
            accessibilityLabel="Novo afazer"
          />
          {adicionando ? <ActivityIndicator color={salvia.tinta} /> : (
            <Botao pequeno principal texto="Adicionar" desabilitado={!texto.trim()} onPress={adicionar} />
          )}
        </View>

        <View style={s.lista}>
          {itens === null ? <Carregando /> : visiveis.length === 0 ? (
            <Vazio icone="checkbox-outline" texto={todos.length ? 'Tudo feito.' : 'Nenhum afazer ainda. Escreva o primeiro no campo acima.'} />
          ) : visiveis.map((item, i) => (
            editandoId === item.id ? (
              <Edicao key={item.id} item={item} onSalvar={(c) => salvarEdicao(item, c)} onCancelar={() => setEditandoId(null)} />
            ) : (
              <View key={item.id} style={[s.linha, i === visiveis.length - 1 && { borderBottomWidth: 0 }]}>
                <Pressable onPress={() => alternar(item)} accessibilityRole="checkbox" accessibilityState={{ checked: !!item.concluido }} accessibilityLabel={item.texto} style={s.check}>
                  <Ionicons name={item.concluido ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={item.concluido ? salvia.tinta : tinta.t400} />
                </Pressable>
                <Pressable onPress={() => setEditandoId(item.id)} style={{ flex: 1, cursor: 'text' }} accessibilityRole="button" accessibilityHint="Clique para editar">
                  <Text style={[estiloDoAfazer(item), item.concluido && s.feito]}>{item.texto}</Text>
                </Pressable>
                <View style={s.acoes}>
                  {mexendo === item.id ? <ActivityIndicator size="small" color={salvia.tinta} /> : null}
                  <BotaoIcone icone="arrow-up" rotulo="Subir" desabilitado={esconderFeitos || i === 0} onPress={() => mover(item, -1)} />
                  <BotaoIcone icone="arrow-down" rotulo="Descer" desabilitado={esconderFeitos || i === visiveis.length - 1} onPress={() => mover(item, 1)} />
                  <BotaoIcone icone="create-outline" rotulo="Editar" onPress={() => setEditandoId(item.id)} />
                  <BotaoIcone icone="trash-outline" rotulo="Remover" cor="#975451" onPress={() => remover(item)} />
                </View>
              </View>
            )
          ))}
        </View>
        <Text style={u.detalhe}>Clique no texto para editar. As setas mudam a ordem. Marcar como feito não muda o item de lugar.</Text>
      </ScrollView>
    </View>
  );
}

const s = estilosSemEscala({
  novo: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 52,
    backgroundColor: papel.puro, borderRadius: 12, borderWidth: 1, borderColor: salvia.suave,
  },
  novoCampo: { flex: 1, height: 50, fontSize: 15, color: tinta.t900, outlineStyle: 'none' },
  lista: { backgroundColor: papel.alto, borderRadius: 12, borderWidth: 1, borderColor: papel.linha, overflow: 'hidden' },
  linha: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: papel.linha, minHeight: 52,
  },
  check: { cursor: 'pointer' },
  feito: { textDecorationLine: 'line-through', color: tinta.t400 },
  acoes: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  edicao: { padding: 14, gap: 10, backgroundColor: salvia.veu, borderBottomWidth: 1, borderBottomColor: papel.linha },
  campo: {
    height: 40, borderWidth: 1, borderColor: salvia.suave, borderRadius: 8, paddingHorizontal: 12, backgroundColor: papel.puro,
  },
  edicaoBarra: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  negrito: {
    width: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: papel.linhaForte, alignItems: 'center',
    justifyContent: 'center', backgroundColor: papel.puro, cursor: 'pointer', marginLeft: 6,
  },
  negritoOn: { backgroundColor: tinta.t900, borderColor: tinta.t900 },
  negritoTxt: { fontWeight: '800', fontSize: 14, color: tinta.t900 },
  cor: { width: 22, height: 22, borderRadius: 11, cursor: 'pointer', borderWidth: 2, borderColor: 'transparent' },
  corSel: { borderColor: papel.puro, outlineWidth: 2, outlineStyle: 'solid', outlineColor: tinta.t900 },
});
