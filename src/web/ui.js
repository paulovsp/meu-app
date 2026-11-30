// ─── Peças comuns das telas da versão de computador ─────────────────────
//
// Botões, painéis, números de destaque, etiquetas de situação, seletor de
// mês e o cabeçalho das telas largas. Tudo na medida do mouse (sem a
// redução de escala das telas antigas) e com as cores do tema, para que as
// telas novas do computador conversem entre si. Só as telas .web.js usam.
import React from 'react';
import { View, Text, Pressable, ActivityIndicator, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { papel, tinta, salvia, semantica } from '../theme';
import { estilosSemEscala } from './larguraMaxima';

export const MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
export const MESES_CURTO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const DIAS_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// Situações com nome e cor: o texto diz o que é, a cor só reforça.
export const SITUACAO = {
  recebido: { texto: 'Recebido', ...semantica.sucesso, icone: 'checkmark-circle' },
  em_dia: { texto: 'A receber', tinta: tinta.t700, veu: papel.veu, borda: papel.linhaForte, icone: 'time-outline' },
  no_dia: { texto: 'Vence hoje', ...semantica.atencao, icone: 'alarm-outline' },
  atrasado: { texto: 'Em atraso', ...semantica.erro, icone: 'alert-circle-outline' },
  atrasado_grave: { texto: 'Atraso longo', tinta: '#FFFFFF', veu: semantica.erro.tinta, borda: semantica.erro.tinta, icone: 'alert-circle' },
  futuro: { texto: 'Mês que vem', ...semantica.info, icone: 'calendar-outline' },
  nada: { texto: 'Nada a cobrar', tinta: tinta.t500, veu: papel.veu, borda: papel.linha, icone: 'remove-circle-outline' },
};

export function Botao({ texto, onPress, principal, perigo, icone, desabilitado, rotulo, pequeno, carregando }) {
  const corTexto = principal ? '#FFFFFF' : perigo ? semantica.erro.tinta : tinta.t900;
  return (
    <Pressable
      onPress={onPress}
      disabled={desabilitado || carregando}
      accessibilityRole="button"
      accessibilityLabel={rotulo || texto}
      style={({ hovered }) => [
        s.btn, pequeno && s.btnPequeno, principal && s.btnPri,
        hovered && !desabilitado && (principal ? s.btnPriHover : s.btnHover),
        (desabilitado || carregando) && { opacity: 0.55, cursor: 'default' },
      ]}
    >
      {carregando ? <ActivityIndicator size="small" color={corTexto} /> : null}
      {!carregando && icone ? <Ionicons name={icone} size={pequeno ? 14 : 15} color={corTexto} /> : null}
      {texto ? <Text style={[s.btnTxt, pequeno && s.btnTxtPequeno, { color: corTexto }]} numberOfLines={1}>{texto}</Text> : null}
    </Pressable>
  );
}

/** Botão só com ícone (com dica ao passar o mouse, pelo rótulo). */
export function BotaoIcone({ icone, onPress, rotulo, cor, desabilitado }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={desabilitado}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      style={({ hovered }) => [s.btnIcone, hovered && s.btnHover, desabilitado && { opacity: 0.4 }]}
    >
      <Ionicons name={icone} size={16} color={cor || tinta.t700} />
    </Pressable>
  );
}

/** Cabeçalho das telas largas: título, uma linha de explicação e ações. */
export function Topo({ titulo, subtitulo, children }) {
  return (
    <View style={s.topo}>
      <View style={{ flex: 1, minWidth: 240 }}>
        <Text style={s.titulo} accessibilityRole="header">{titulo}</Text>
        {subtitulo ? <Text style={s.subtitulo}>{subtitulo}</Text> : null}
      </View>
      {children ? <View style={s.topoAcoes}>{children}</View> : null}
    </View>
  );
}

export function Painel({ titulo, subtitulo, direita, children, style, semPadding }) {
  return (
    <View style={[s.painel, style]}>
      {titulo ? (
        <View style={s.painelTopo}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.painelTitulo}>{titulo}</Text>
            {subtitulo ? <Text style={s.painelSub}>{subtitulo}</Text> : null}
          </View>
          {direita}
        </View>
      ) : null}
      <View style={semPadding ? null : s.painelCorpo}>{children}</View>
    </View>
  );
}

/** Número de destaque (quadradinho do topo das telas). */
export function Numero({ rotulo, valor, detalhe, cor, fundo, onPress, icone }) {
  const conteudo = (
    <>
      <View style={s.numeroTopo}>
        {icone ? <Ionicons name={icone} size={14} color={cor || tinta.t500} /> : null}
        <Text style={[s.rotulo, cor && { color: cor }]} numberOfLines={1}>{rotulo}</Text>
      </View>
      <Text style={[s.numeroValor, cor && { color: cor }]} numberOfLines={1}>{valor}</Text>
      {detalhe ? <Text style={[s.numeroDetalhe, cor && { color: cor, opacity: 0.85 }]} numberOfLines={2}>{detalhe}</Text> : null}
    </>
  );
  if (!onPress) return <View style={[s.numero, fundo && { backgroundColor: fundo.veu, borderColor: fundo.borda }]}>{conteudo}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ hovered }) => [s.numero, fundo && { backgroundColor: fundo.veu, borderColor: fundo.borda }, hovered && s.numeroHover]}
    >
      {conteudo}
    </Pressable>
  );
}

/** Etiqueta de situação: sempre com o nome escrito. */
export function Etiqueta({ situacao, texto }) {
  const info = SITUACAO[situacao] || SITUACAO.em_dia;
  return (
    <View style={[s.etiqueta, { backgroundColor: info.veu, borderColor: info.borda }]}>
      <Ionicons name={info.icone} size={12} color={info.tinta} />
      <Text style={[s.etiquetaTxt, { color: info.tinta }]} numberOfLines={1}>{texto || info.texto}</Text>
    </View>
  );
}

/** Pílula simples (categoria, tipo). */
export function Pilula({ texto, cor = tinta.t700, fundo = papel.veu }) {
  return (
    <View style={[s.pilula, { backgroundColor: fundo }]}>
      <Text style={[s.pilulaTxt, { color: cor }]} numberOfLines={1}>{texto}</Text>
    </View>
  );
}

/** Botões lado a lado em que só um fica marcado (Dia / Semana / Mês). */
export function Segmentos({ opcoes, valor, onChange }) {
  return (
    <View style={s.segmentos} accessibilityRole="tablist">
      {opcoes.map((o) => {
        const ativo = o.valor === valor;
        return (
          <Pressable
            key={o.valor}
            onPress={() => onChange(o.valor)}
            accessibilityRole="tab"
            accessibilityState={{ selected: ativo }}
            style={({ hovered }) => [s.segmento, ativo && s.segmentoAtivo, hovered && !ativo && s.segmentoHover]}
          >
            <Text style={[s.segmentoTxt, ativo && s.segmentoTxtAtivo]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** ‹ Novembro 2026 › com "Hoje" para voltar ao mês atual. */
export function SeletorMes({ ano, mes, onMudar, carregando, rotuloHoje = 'Mês atual' }) {
  const hoje = new Date();
  const ehAtual = ano === hoje.getFullYear() && mes === hoje.getMonth();
  function mudar(delta) {
    let m = mes + delta;
    let a = ano;
    if (m > 11) { m = 0; a += 1; }
    if (m < 0) { m = 11; a -= 1; }
    onMudar(a, m);
  }
  return (
    <View style={s.seletor}>
      <BotaoIcone icone="chevron-back" rotulo="Mês anterior" onPress={() => mudar(-1)} />
      <Text style={s.seletorTxt}>{MESES[mes]} {ano}</Text>
      <BotaoIcone icone="chevron-forward" rotulo="Próximo mês" onPress={() => mudar(1)} />
      {!ehAtual ? (
        <Botao pequeno texto={rotuloHoje} onPress={() => onMudar(hoje.getFullYear(), hoje.getMonth())} />
      ) : null}
      {carregando ? <ActivityIndicator size="small" color={salvia.tinta} /> : null}
    </View>
  );
}

export function Vazio({ icone = 'leaf-outline', texto, children }) {
  return (
    <View style={s.vazio}>
      <Ionicons name={icone} size={26} color={salvia.suave} />
      <Text style={s.vazioTxt}>{texto}</Text>
      {children}
    </View>
  );
}

export function Carregando({ texto }) {
  return (
    <View style={s.vazio}>
      <ActivityIndicator color={salvia.tinta} />
      {texto ? <Text style={s.vazioTxt}>{texto}</Text> : null}
    </View>
  );
}

/** Campo de texto com rótulo em cima. */
export function Campo({ rotulo, style, ...props }) {
  return (
    <View style={[{ gap: 6 }, style]}>
      {rotulo ? <Text style={s.campoRotulo}>{rotulo}</Text> : null}
      <TextInput placeholderTextColor={tinta.t400} style={s.campo} {...props} />
    </View>
  );
}

/** Barra horizontal de proporção (gráfico simples). */
export function Barra({ fracao, cor = salvia.tinta, altura = 8, fundo = papel.veu }) {
  const f = Math.max(0, Math.min(1, fracao || 0));
  return (
    <View style={{ height: altura, borderRadius: altura / 2, backgroundColor: fundo, overflow: 'hidden' }}>
      <View style={{ width: `${f * 100}%`, height: '100%', backgroundColor: cor, borderRadius: altura / 2 }} />
    </View>
  );
}

/** Cabeçalho de tabela: colunas com larguras (flex ou px). */
export function CabecaTabela({ colunas }) {
  return (
    <View style={s.cabeca}>
      {colunas.map((c, i) => (
        <Text
          key={i}
          style={[s.cabecaTxt, c.largura ? { width: c.largura } : { flex: c.flex || 1 }, c.direita && { textAlign: 'right' }]}
          numberOfLines={1}
        >
          {c.texto}
        </Text>
      ))}
    </View>
  );
}

export const estilosUi = estilosSemEscala({
  tela: { flex: 1, backgroundColor: papel.base },
  rolagem: {
    paddingHorizontal: 32, paddingTop: 24, paddingBottom: 56, maxWidth: 1280,
    width: '100%', alignSelf: 'center', gap: 20,
  },
  numeros: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  colunas: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' },
  colunaPrincipal: { flexGrow: 3, flexBasis: 520, minWidth: 0, gap: 20 },
  colunaLado: { flexGrow: 1, flexBasis: 300, minWidth: 0, gap: 20 },
  linha: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 11,
    borderBottomWidth: 1, borderBottomColor: papel.linha, minHeight: 52,
  },
  linhaHover: { backgroundColor: papel.veu },
  nome: { fontSize: 14, fontWeight: '600', color: tinta.t900 },
  detalhe: { fontSize: 12, color: tinta.t500, marginTop: 2 },
  valor: { fontSize: 14, fontWeight: '600', color: tinta.t900, textAlign: 'right' },
  texto: { fontSize: 14, color: tinta.t700, lineHeight: 21 },
  rotulo: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, color: tinta.t500 },
  link: { fontSize: 13, fontWeight: '600', color: salvia.funda },
});

const s = estilosSemEscala({
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 36,
    paddingHorizontal: 14, borderRadius: 8, borderWidth: 1, borderColor: papel.linhaForte,
    backgroundColor: papel.alto, cursor: 'pointer',
  },
  btnPequeno: { height: 30, paddingHorizontal: 10 },
  btnHover: { backgroundColor: papel.veu },
  btnPri: { backgroundColor: salvia.tinta, borderColor: salvia.tinta },
  btnPriHover: { backgroundColor: salvia.funda, borderColor: salvia.funda },
  btnTxt: { fontSize: 13, fontWeight: '600' },
  btnTxtPequeno: { fontSize: 12 },
  btnIcone: {
    width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: papel.linhaForte, backgroundColor: papel.alto, cursor: 'pointer',
  },
  topo: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 16 },
  titulo: { fontSize: 26, fontWeight: '600', letterSpacing: -0.5, color: tinta.t900 },
  subtitulo: { fontSize: 14, color: tinta.t500, marginTop: 4, lineHeight: 20 },
  topoAcoes: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  painel: {
    backgroundColor: papel.alto, borderWidth: 1, borderColor: papel.linha, borderRadius: 12, overflow: 'hidden',
  },
  painelTopo: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: papel.linha,
  },
  painelTitulo: { fontSize: 16, fontWeight: '600', color: tinta.t900 },
  painelSub: { fontSize: 13, color: tinta.t500, marginTop: 2 },
  painelCorpo: { padding: 20, gap: 12 },
  numero: {
    flexGrow: 1, flexBasis: 170, backgroundColor: papel.alto, borderWidth: 1, borderColor: papel.linha,
    borderRadius: 12, paddingHorizontal: 18, paddingVertical: 14, gap: 4,
  },
  numeroHover: { borderColor: salvia.suave },
  numeroTopo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rotulo: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, color: tinta.t500, textTransform: 'uppercase' },
  numeroValor: { fontSize: 24, fontWeight: '600', color: tinta.t900, letterSpacing: -0.4 },
  numeroDetalhe: { fontSize: 12, color: tinta.t500 },
  etiqueta: {
    flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
    paddingHorizontal: 8, height: 22, borderRadius: 11, borderWidth: 1,
  },
  etiquetaTxt: { fontSize: 11, fontWeight: '600' },
  pilula: { alignSelf: 'flex-start', paddingHorizontal: 8, height: 22, borderRadius: 11, justifyContent: 'center' },
  pilulaTxt: { fontSize: 11, fontWeight: '600' },
  segmentos: {
    flexDirection: 'row', padding: 3, gap: 2, borderRadius: 10, backgroundColor: papel.veu,
    borderWidth: 1, borderColor: papel.linha, alignSelf: 'flex-start',
  },
  segmento: { height: 30, paddingHorizontal: 14, borderRadius: 7, justifyContent: 'center', cursor: 'pointer' },
  segmentoHover: { backgroundColor: papel.alto },
  segmentoAtivo: { backgroundColor: papel.puro, shadowColor: '#4E4941', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  segmentoTxt: { fontSize: 13, fontWeight: '500', color: tinta.t500 },
  segmentoTxtAtivo: { color: tinta.t900, fontWeight: '600' },
  seletor: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  seletorTxt: { fontSize: 15, fontWeight: '600', color: tinta.t900, minWidth: 140, textAlign: 'center' },
  vazio: { alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 36, paddingHorizontal: 20 },
  vazioTxt: { fontSize: 14, color: tinta.t500, textAlign: 'center', maxWidth: 420, lineHeight: 20 },
  campoRotulo: { fontSize: 12, fontWeight: '600', color: tinta.t700 },
  campo: {
    height: 38, borderWidth: 1, borderColor: papel.linhaForte, borderRadius: 8, backgroundColor: papel.puro,
    paddingHorizontal: 12, fontSize: 14, color: tinta.t900, outlineColor: salvia.suave,
  },
  cabeca: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 10,
    backgroundColor: papel.base, borderBottomWidth: 1, borderBottomColor: papel.linha,
  },
  cabecaTxt: { fontSize: 11, fontWeight: '600', letterSpacing: 1, color: tinta.t500, textTransform: 'uppercase' },
});
