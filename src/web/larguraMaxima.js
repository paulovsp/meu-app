// ─── Largura e escala da versão de computador ───────────────────────────
//
// As telas do Dr.Sig foram desenhadas para o celular, e várias calculam o
// tamanho das coisas a partir da largura da tela (Dimensions), na hora em
// que o arquivo é carregado. Numa tela de computador de 1.900 px isso
// esticaria tudo. Na versão web as telas antigas ficam numa coluna
// central, e a largura que elas "enxergam" é a dessa coluna.
//
// Segundo ajuste: no celular, botão e letra são do tamanho do dedo. No
// computador, com mouse, ficam grandes demais ("tamanho dos botões", nas
// palavras do Paulo). Aqui toda medida declarada em StyleSheet.create
// (letra, espaço, altura, canto) é reduzida pela mesma proporção, ESCALA_WEB.
// As telas novas do computador (Início, menu lateral) usam
// `estilosSemEscala`, porque já foram desenhadas na medida do mouse.
//
// Este arquivo precisa ser importado antes de qualquer tela (index.js).
// No celular não faz nada.
import { Dimensions, Platform, StyleSheet } from 'react-native';

export const LARGURA_MAXIMA_WEB = 960;
export const LARGURA_MENU_WEB = 248;
export const ESCALA_WEB = 0.9;

const criarOriginal = StyleSheet.create;

/** StyleSheet.create sem a redução de escala (telas novas do computador). */
export function estilosSemEscala(estilos) {
  return criarOriginal(estilos);
}

const CHAVES_ESCALADAS = new Set([
  'fontSize', 'lineHeight',
  'padding', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight',
  'paddingHorizontal', 'paddingVertical', 'paddingStart', 'paddingEnd',
  'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight',
  'marginHorizontal', 'marginVertical', 'marginStart', 'marginEnd',
  'gap', 'rowGap', 'columnGap',
  'height', 'minHeight', 'maxHeight', 'width', 'minWidth', 'maxWidth',
  'borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius',
  'borderBottomLeftRadius', 'borderBottomRightRadius',
  'top', 'bottom', 'left', 'right',
]);

function escalarEstilo(estilo) {
  if (!estilo || typeof estilo !== 'object' || Array.isArray(estilo)) return estilo;
  const novo = {};
  Object.keys(estilo).forEach((chave) => {
    const valor = estilo[chave];
    novo[chave] = CHAVES_ESCALADAS.has(chave) && typeof valor === 'number'
      ? Math.round(valor * ESCALA_WEB * 2) / 2
      : valor;
  });
  return novo;
}

if (Platform.OS === 'web') {
  const original = Dimensions.get.bind(Dimensions);
  Dimensions.get = (qual) => {
    const medidas = original(qual);
    if (!medidas || medidas.width <= LARGURA_MAXIMA_WEB) return medidas;
    return { ...medidas, width: LARGURA_MAXIMA_WEB };
  };

  StyleSheet.create = (estilos) => {
    const escalados = {};
    Object.keys(estilos || {}).forEach((nome) => {
      escalados[nome] = escalarEstilo(estilos[nome]);
    });
    return criarOriginal(escalados);
  };
}
