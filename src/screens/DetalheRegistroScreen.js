import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Image,
  TouchableOpacity,
  Alert,
  Platform,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { WebView } from 'react-native-webview';
import { deleteRecord, getRecordById } from '../services/database';
import { mensagemDeErro } from '../services/erros';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import CabecalhoTela from '../components/CabecalhoTela';
import HtmlNoNavegador from '../web/HtmlNoNavegador';
import { marcarRegistro } from '../services/buscaPropria';
import {
  ehRegistroDeImagem, linkDaImagem, baixarImagemParaCompartilhar,
} from '../services/imagensRegistro';

// Visualizador em tela cheia da imagem guardada (celular): uma página
// simples dentro do WebView, que já sabe ampliar com dois dedos.
function paginaDaImagem(url) {
  const seguro = String(url).replace(/"/g, '&quot;');
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=8, user-scalable=yes">
<style>html,body{margin:0;height:100%;background:#1E1C1A}body{display:flex;align-items:center;justify-content:center}
img{max-width:100%;max-height:100%;object-fit:contain}</style></head>
<body><img src="${seguro}" alt=""></body></html>`;
}

// ⚠️ NOVO: Labels de autor
const AUTHOR_LABELS = {
  analyst:   { icon: 'medkit-outline',        label: 'Analista',       color: '#4D6B88', bg: '#E3EAF1' },
  analysand: { icon: 'chatbubble-outline',    label: 'Analisante',     color: '#7D6540', bg: '#F2E9DC' },
  alternado: { icon: 'swap-horizontal-outline', label: 'Alternado (A:/P:)', color: '#675A9A', bg: '#E2DFEF' },
};

export default function DetalheRegistroScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute();
  // O registro chega pela navegação, mas é relido do banco toda vez que a
  // tela volta ao foco: depois de "Editar" e salvar, a tela mostrava o
  // texto antigo até sair e entrar de novo.
  const [record, setRecord] = useState(route.params.record);
  // Aberto a partir da Busca Dr.Sig: `busca` é a pergunta feita, e o texto
  // aparece com as palavras achadas marcadas (o servidor marca; ver
  // migração 0116). A marcação some com "tirar destaque".
  const busca = route.params.busca || null;
  const [conteudoMarcado, setConteudoMarcado] = useState(null);
  const [destacar, setDestacar] = useState(true);
  useFocusEffect(
    useCallback(() => {
      let cancelado = false;
      getRecordById(route.params.record.id)
        .then((atual) => { if (!cancelado && atual) setRecord(atual); })
        .catch(() => {});
      if (busca) {
        marcarRegistro(route.params.record.id, busca)
          .then((html) => { if (!cancelado) setConteudoMarcado(html); })
          .catch(() => {});
      }
      return () => { cancelado = true; };
    }, [route.params.record.id, busca])
  );
  const { width } = useWindowDimensions();
  const [loading, setLoading] = useState(false);
  const [webViewHeight, setWebViewHeight] = useState(300);

  // Imagem guardada como registro: o link (temporário, 1 hora) é pedido
  // ao abrir a tela; o arquivo em si fica no armazenamento privado.
  const imagemGuardada = ehRegistroDeImagem(record) ? record.file_uri : null;
  const [linkImagem, setLinkImagem] = useState(null);
  const [erroImagem, setErroImagem] = useState(false);
  const [telaCheia, setTelaCheia] = useState(false);
  const [compartilhando, setCompartilhando] = useState(false);
  useEffect(() => {
    if (!imagemGuardada) { setLinkImagem(null); return undefined; }
    let cancelado = false;
    setErroImagem(false);
    linkDaImagem(imagemGuardada)
      .then((url) => { if (!cancelado) setLinkImagem(url); })
      .catch(() => { if (!cancelado) setErroImagem(true); });
    return () => { cancelado = true; };
  }, [imagemGuardada]);

  const ampliarImagem = () => {
    if (!linkImagem) return;
    // Computador: abre numa aba nova, no tamanho original (o navegador amplia).
    if (Platform.OS === 'web') { window.open(linkImagem, '_blank', 'noopener'); return; }
    setTelaCheia(true);
  };

  const compartilharImagem = async () => {
    if (!imagemGuardada) return;
    setCompartilhando(true);
    try {
      const disponivel = await Sharing.isAvailableAsync();
      if (!disponivel) {
        Alert.alert('Indisponível', 'Não é possível compartilhar arquivos neste aparelho.');
        return;
      }
      const local = await baixarImagemParaCompartilhar(imagemGuardada, record.title);
      await Sharing.shareAsync(local, { mimeType: 'image/jpeg', dialogTitle: record.title || 'Imagem' });
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível compartilhar a imagem.\n' + (e?.message || ''));
    } finally {
      setCompartilhando(false);
    }
  };

  const authorInfo = AUTHOR_LABELS[record.author] || AUTHOR_LABELS.analyst;

  const handleDelete = () => {
    Alert.alert('Excluir Registro', 'Tem certeza que deseja excluir este registro?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir', style: 'destructive',
        onPress: async () => {
          setLoading(true);
          try {
            await deleteRecord(record.id);
            navigation.goBack();
          } catch (e) {
            Alert.alert('Erro', mensagemDeErro(e, 'Não foi possível excluir o registro.'));
          } finally { setLoading(false); }
        },
      },
    ]);
  };

  const abrirArquivo = async (uri, mime, nome) => {
    // Versão de computador: o anexo abre numa aba nova do navegador.
    if (Platform.OS === 'web') {
      window.open(uri, '_blank', 'noopener');
      return;
    }
    try {
      const disponivel = await Sharing.isAvailableAsync();
      if (!disponivel) {
        Alert.alert('Indisponível', 'Não é possível abrir arquivos neste dispositivo.');
        return;
      }
      await Sharing.shareAsync(uri, { mimeType: mime || '*/*', dialogTitle: nome || 'Arquivo' });
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível abrir o arquivo.\n' + e.message);
    }
  };

  // Registros criados antes da correção do editor (NovoRegistroScreen.js)
  // ainda têm marcação markdown solta (**negrito**, _itálico_, __sublinhado__,
  // ~~tachado~~) salva como texto literal — sem essa conversão apareceriam os
  // asteriscos/underscores crus na tela. Registros novos já vêm com tags HTML
  // reais e passam por aqui sem sofrer nenhuma mudança.
  const conteudoHtml = ((busca && destacar && conteudoMarcado) || record.content || '')
    .replace(/~~([\s\S]+?)~~/g, '<s>$1</s>')
    .replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>')
    .replace(/__([\s\S]+?)__/g, '<u>$1</u>')
    .replace(/_([\s\S]+?)_/g, '<i>$1</i>');

  const documentoHtml = `
                  <!DOCTYPE html>
                  <html>
                  <head>
                    <meta charset="utf-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
                    <style>
                      * { margin: 0; padding: 0; box-sizing: border-box; }
                      body {
                        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
                        font-size: 16px;
                        color: #302C28;
                        line-height: 1.65;
                        padding: 0;
                        word-wrap: break-word;
                        overflow-wrap: break-word;
                        white-space: pre-wrap;
                        -webkit-text-size-adjust: 100%;
                      }
                      p { margin-bottom: 10px; }
                      b, strong { font-weight: 700; }
                      i, em { font-style: italic; }
                      u { text-decoration: underline; }
                      s, strike { text-decoration: line-through; }
                      ul, ol { padding-left: 24px; margin-bottom: 10px; }
                      li { margin-bottom: 4px; line-height: 1.5; }
                      br { line-height: 0.8; }
                      span { font-size: 16px; color: #302C28; line-height: 1.65; }
                      mark { background: #E9D9A6; color: #302C28; font-weight: 700; border-radius: 3px; padding: 0 2px; }
                    </style>
                  </head>
                  <body>
                    ${conteudoHtml}
                  </body>
                  </html>
                `;

  const injectedJS = `
    setTimeout(() => {
      window.ReactNativeWebView.postMessage(
        JSON.stringify({ height: document.body.scrollHeight })
      );
    }, 100);
  `;

  const renderTypeBadge = () => {
    const tipos = {
      text:  { label: 'Texto',   icon: 'document-text-outline', color: '#497363' },
      file:  { label: 'Arquivo', icon: 'attach-outline',        color: '#497363' },
      image: { label: 'Imagem',  icon: 'image-outline',         color: '#44745B' },
    };
    const tipo = tipos[record.type] || tipos.text;
    return (
      <View style={[styles.badge, { backgroundColor: tipo.color + '20' }]}>
        <Ionicons name={tipo.icon} size={14} color={tipo.color} />
        <Text style={[styles.badgeText, { color: tipo.color }]}>{tipo.label}</Text>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#497363" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <CabecalhoTela
        titulo={record.title || 'Registro'}
        onVoltar={() => navigation.goBack()}
        acoes={(
          <>
            <TouchableOpacity
              style={styles.headerAcaoBtn}
              onPress={() => navigation.navigate('AddRecord', { record, patientId: record.patient_id })}
            >
              <Ionicons name="pencil-outline" size={20} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerAcaoBtn} onPress={handleDelete}>
              <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </>
        )}
      />
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <Text style={styles.title}>{record.title || 'Sem título'}</Text>
        <View style={styles.metaRow}>
          {renderTypeBadge()}
          {/* ⚠️ NOVO: Badge de autor */}
          <View style={[styles.badge, { backgroundColor: authorInfo.bg }]}>
            <Text style={[styles.badgeText, { color: authorInfo.color }]}>
              <Ionicons name={authorInfo.icon} size={11} color={authorInfo.color} />{' '}{authorInfo.label}
            </Text>
          </View>
          <Text style={styles.date}>
            {record.date
              ? new Date(record.date).toLocaleDateString('pt-BR', {
                  day: '2-digit', month: 'long', year: 'numeric',
                })
              : '—'}
          </Text>
        </View>
      </View>

      <View style={styles.divider} />

      {/* Imagem guardada como registro (armazenamento privado) — vem
          antes do texto, que nesse caso são as observações sobre ela. */}
      {imagemGuardada ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Imagem</Text>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={ampliarImagem}
            disabled={!linkImagem}
            accessibilityRole="imagebutton"
            accessibilityLabel="Ampliar a imagem"
          >
            {linkImagem ? (
              <Image source={{ uri: linkImagem }} style={styles.imagemGuardada} resizeMode="contain" />
            ) : (
              <View style={[styles.imagemGuardada, styles.imagemCarregando]}>
                {erroImagem
                  ? <Text style={styles.emptyText}>Não consegui abrir a imagem. Confira a internet e tente de novo.</Text>
                  : <ActivityIndicator color="#497363" />}
              </View>
            )}
          </TouchableOpacity>
          <View style={styles.imagemAcoes}>
            <TouchableOpacity style={[styles.btnAbrir, styles.flex1]} onPress={ampliarImagem} disabled={!linkImagem}>
              <Ionicons name="expand-outline" size={18} color="#fff" />
              <Text style={styles.btnAbrirTxt}>{Platform.OS === 'web' ? 'Abrir em tamanho original' : 'Ampliar'}</Text>
            </TouchableOpacity>
            {Platform.OS !== 'web' ? (
              <TouchableOpacity style={[styles.btnSecundario, styles.flex1]} onPress={compartilharImagem} disabled={compartilhando}>
                {compartilhando
                  ? <ActivityIndicator size="small" color="#497363" />
                  : <Ionicons name="share-outline" size={18} color="#497363" />}
                <Text style={styles.btnSecundarioTxt}>Compartilhar</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {Platform.OS !== 'web' ? (
            <Modal visible={telaCheia} animationType="fade" onRequestClose={() => setTelaCheia(false)} statusBarTranslucent>
              <View style={styles.telaCheia}>
                {linkImagem ? (
                  <WebView
                    originWhitelist={['*']}
                    source={{ html: paginaDaImagem(linkImagem) }}
                    style={styles.telaCheiaWeb}
                    setBuiltInZoomControls
                    setDisplayZoomControls={false}
                  />
                ) : null}
                <TouchableOpacity
                  style={[styles.telaCheiaFechar, { top: insets.top + 12 }]}
                  onPress={() => setTelaCheia(false)}
                  accessibilityLabel="Fechar"
                >
                  <Ionicons name="close" size={26} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </Modal>
          ) : null}
        </View>
      ) : null}

      {/* Conteúdo HTML */}
      {record.content ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{imagemGuardada ? 'Observações' : 'Conteúdo'}</Text>
          {busca && conteudoMarcado ? (
            <TouchableOpacity
              style={styles.destaqueBusca}
              onPress={() => setDestacar((v) => !v)}
              accessibilityRole="button"
            >
              <Ionicons name={destacar ? 'search' : 'search-outline'} size={14} color="#675A9A" />
              <Text style={styles.destaqueBuscaTexto}>
                {destacar ? 'Palavras da busca destacadas · tirar destaque' : 'Mostrar as palavras da busca'}
              </Text>
            </TouchableOpacity>
          ) : null}
          {/* ⚠️ NOVO: indicador visual quando conteúdo é alternado */}
          {record.author === 'alternado' && (
            <View style={styles.alternadoHint}>
              <Text style={styles.alternadoHintText}>
Este registro contém falas alternadas entre analista (A:) e analisante (P:).
</Text>
            </View>
          )}
          <View style={styles.webviewContainer}>
            {Platform.OS === 'web' ? (
              <HtmlNoNavegador html={documentoHtml} />
            ) : (
            <WebView
              originWhitelist={['*']}
              source={{ html: documentoHtml }}
              style={{ height: webViewHeight }}
              scrollEnabled={false}
              javaScriptEnabled={true}
              injectedJavaScript={injectedJS}
              onMessage={(event) => {
                try {
                  const data = JSON.parse(event.nativeEvent.data);
                  if (data.height && data.height > 0) setWebViewHeight(data.height);
                } catch (_) {}
              }}
              showsVerticalScrollIndicator={false}
            />
            )}
          </View>
        </View>
      ) : null}

      {/* Imagem (registros antigos, com endereço direto) */}
      {record.file_uri && record.type === 'image' && !imagemGuardada ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Imagem</Text>
          <Image source={{ uri: record.file_uri }} style={styles.image} resizeMode="contain" />
          <TouchableOpacity
            style={styles.btnAbrir}
            onPress={() => abrirArquivo(record.file_uri, 'image/jpeg', record.title)}
          >
            <Ionicons name="share-outline" size={18} color="#fff" />
            <Text style={styles.btnAbrirTxt}>Compartilhar imagem</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Arquivo */}
      {record.file_uri && record.type === 'file' ? (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Arquivo vinculado</Text>
          <View style={styles.fileBox}>
            <Ionicons name="document-attach-outline" size={24} color="#497363" />
            <Text style={styles.fileUri} numberOfLines={2}>{record.file_uri}</Text>
          </View>
          <TouchableOpacity
            style={styles.btnAbrir}
            onPress={() => abrirArquivo(record.file_uri, '*/*', record.title)}
          >
            <Ionicons name="open-outline" size={18} color="#fff" />
            <Text style={styles.btnAbrirTxt}>Abrir / Compartilhar arquivo</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Sem conteúdo */}
      {!record.content && !record.file_uri ? (
        <View style={styles.emptyBox}>
          <Ionicons name="archive-outline" size={48} color="#DDD6CA" />
          <Text style={styles.emptyText}>Nenhum conteúdo neste registro.</Text>
        </View>
      ) : null}
    </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  destaqueBusca: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start',
    backgroundColor: '#E2DFEF', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 10,
  },
  destaqueBuscaTexto: { fontSize: 12, color: '#675A9A', fontWeight: '600', lineHeight: 16 },
  container:    { flex: 1, backgroundColor: '#F7F5F0' },
  content:      { padding: 20, paddingBottom: 40 },
  centered:     { flex: 1, justifyContent: 'center', alignItems: 'center' },
  headerAcaoBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  header:       { marginBottom: 12 },
  title:        { fontSize: 22, fontWeight: '500', color: '#302C28', marginBottom: 8 },
  metaRow:      { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  badge:        { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  badgeText: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  date: { fontSize: 13, color: '#756E66', lineHeight: 19 },
  divider:      { height: 1, backgroundColor: '#EAE5DC', marginVertical: 16 },
  section:      { marginBottom: 24 },
  sectionLabel: { fontSize: 12, fontWeight: '500', color: '#8C857B', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, lineHeight: 17 },

  // ⚠️ NOVO
  alternadoHint: {
    backgroundColor: '#E2DFEF', borderRadius: 8, padding: 10,
    borderLeftWidth: 3, borderLeftColor: '#675A9A', marginBottom: 12,
  },
  alternadoHintText: { fontSize: 12, color: '#675A9A', fontStyle: 'italic', lineHeight: 17 },

  webviewContainer: {
    borderRadius: 12, overflow: 'hidden', backgroundColor: '#FDFCFA',
    borderWidth: 1, borderColor: '#EAE5DC',
  },
  image:        { width: '100%', height: 300, borderRadius: 12, backgroundColor: '#EAE5DC', marginBottom: 12 },
  imagemGuardada: { width: '100%', height: 380, borderRadius: 12, backgroundColor: '#EAE5DC', marginBottom: 12 },
  imagemCarregando: { alignItems: 'center', justifyContent: 'center', padding: 20 },
  imagemAcoes: { flexDirection: 'row', gap: 10 },
  flex1: { flex: 1 },
  btnSecundario: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: '#E3EAF1', borderRadius: 10, padding: 14, borderWidth: 1, borderColor: '#C4D3E0',
  },
  btnSecundarioTxt: { color: '#497363', fontWeight: '500', fontSize: 15, lineHeight: 22 },
  telaCheia: { flex: 1, backgroundColor: '#1E1C1A' },
  telaCheiaWeb: { flex: 1, backgroundColor: '#1E1C1A' },
  telaCheiaFechar: {
    position: 'absolute', right: 14, width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center',
  },
  fileBox:      { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#E3EAF1', borderRadius: 10, padding: 14, marginBottom: 12 },
  fileUri: { flex: 1, fontSize: 13, color: '#497363', lineHeight: 19 },
  btnAbrir:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#497363', borderRadius: 10, padding: 14 },
  btnAbrirTxt: { color: '#fff', fontWeight: '500', fontSize: 15, lineHeight: 22 },
  emptyBox:     { alignItems: 'center', marginTop: 60, gap: 12 },
  emptyText: { fontSize: 15, color: '#8C857B', lineHeight: 22 },
});