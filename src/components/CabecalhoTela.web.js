// ─── Cabeçalho das telas, na versão de computador ───────────────────────
//
// No celular o cabeçalho é a faixa verde com a onda (CabecalhoTela.js).
// No computador o menu lateral já diz onde se está, e uma faixa verde em
// cima de cada tela pesava: aqui o título fica escrito sobre o papel,
// como num programa.
//
// O "voltar" não fica aqui: fica sempre no mesmo lugar, na barra de cima
// da casca, junto da trilha (Início › Financeiro › Cobrança). O que a tela
// pede para fazer ao voltar (`onVoltar`) é registrado para aquela barra
// usar (src/web/voltarDaTela.js), junto com o título, que vira o último
// pedaço da trilha.
//
// As ações do cabeçalho chegam das telas como ícones brancos (feitos para
// a faixa verde). Aqui cada uma vira um botão de verdade, com ícone escuro
// e o nome escrito do lado. O botão do menu (três barras) some: o menu já
// está sempre aberto à esquerda.
import React, { useContext, useEffect, useRef } from 'react';
import { NavigationRouteContext } from '@react-navigation/native';
import { registrarVoltar, registrarTitulo } from '../web/voltarDaTela';
import { View, Text, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { papel, tinta, salvia } from '../theme';
import { estilosSemEscala } from '../web/larguraMaxima';

const NOME_DA_ACAO = {
  'person-add-outline': 'Novo cliente',
  'pencil-outline': 'Editar',
  'trash-outline': 'Excluir',
  'share-social-outline': 'Compartilhar',
  'add': 'Novo',
  'add-outline': 'Novo',
  'add-circle-outline': 'Novo',
  'download-outline': 'Baixar',
  'print-outline': 'Imprimir',
  'settings-outline': 'Ajustes',
  'help-circle-outline': 'Ajuda',
};

function achatar(filhos, lista = []) {
  React.Children.forEach(filhos, (f) => {
    if (!React.isValidElement(f)) return;
    if (f.type === React.Fragment) achatar(f.props.children, lista);
    else lista.push(f);
  });
  return lista;
}

function iconeDe(elemento) {
  let achado = null;
  React.Children.forEach(elemento?.props?.children, (f) => {
    if (achado || !React.isValidElement(f)) return;
    if (typeof f.props?.name === 'string' && f.props?.size) achado = f.props.name;
  });
  return achado;
}

function Acao({ elemento, titulo }) {
  const icone = iconeDe(elemento);
  const onPress = elemento.props?.onPress;
  if (icone === 'menu-outline') return null;
  if (!icone || !onPress) {
    // Ação que não é um simples botão de ícone: mostra como veio, sobre
    // uma pastilha verde para o ícone branco continuar visível.
    return <View style={s.pastilha}>{elemento}</View>;
  }
  const nome = icone === 'trash-outline' && /^Busca/.test(titulo || '') ? 'Limpar' : NOME_DA_ACAO[icone];
  const perigo = icone === 'trash-outline';
  return (
    <Pressable
      onPress={onPress}
      disabled={elemento.props?.disabled}
      accessibilityRole="button"
      accessibilityLabel={nome || icone}
      style={({ hovered }) => [s.botao, hovered && s.botaoHover]}
    >
      <Ionicons name={icone} size={16} color={perigo ? '#975451' : tinta.t700} />
      {nome ? <Text style={[s.botaoTxt, perigo && { color: '#975451' }]}>{nome}</Text> : null}
    </Pressable>
  );
}

export default function CabecalhoTela({ titulo, onVoltar, acoes, subtitulo }) {
  const lista = achatar(acoes);
  const rota = useContext(NavigationRouteContext);
  const chave = rota?.key;
  const voltarRef = useRef(onVoltar);
  voltarRef.current = onVoltar;
  const temVoltar = !!onVoltar;

  useEffect(() => {
    if (!chave || !temVoltar) return undefined;
    return registrarVoltar(chave, () => voltarRef.current && voltarRef.current());
  }, [chave, temVoltar]);

  useEffect(() => {
    if (!chave || typeof titulo !== 'string') return undefined;
    return registrarTitulo(chave, titulo);
  }, [chave, titulo]);

  return (
    <View style={s.fundo}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.titulo} numberOfLines={1}>{titulo}</Text>
        {subtitulo ? <Text style={s.subtitulo} numberOfLines={1}>{subtitulo}</Text> : null}
      </View>
      <View style={s.acoes}>
        {lista.map((el, i) => <Acao key={i} elemento={el} titulo={titulo} />)}
      </View>
    </View>
  );
}

const s = estilosSemEscala({
  fundo: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    minHeight: 60, paddingHorizontal: 24, paddingTop: 14, paddingBottom: 12,
    backgroundColor: papel.base, borderBottomWidth: 1, borderBottomColor: papel.linha,
  },
  titulo: { fontSize: 22, fontWeight: '600', letterSpacing: -0.3, color: tinta.t900 },
  subtitulo: { fontSize: 13, color: tinta.t500, marginTop: 2 },
  acoes: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  botao: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12,
    borderRadius: 8, borderWidth: 1, borderColor: papel.linhaForte, backgroundColor: papel.alto,
    cursor: 'pointer',
  },
  botaoHover: { backgroundColor: papel.veu },
  botaoTxt: { fontSize: 13, fontWeight: '500', color: tinta.t900 },
  pastilha: {
    backgroundColor: salvia.tinta, borderRadius: 8, minHeight: 34, paddingHorizontal: 2,
    alignItems: 'center', justifyContent: 'center',
  },
});
