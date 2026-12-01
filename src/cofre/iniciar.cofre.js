// Ao abrir o Dr.Sig Cofre: liga o porteiro da internet, faz os links
// externos (WhatsApp, e-mail, sites) abrirem fora do programa só depois de
// confirmar, e garante que, ao fechar a janela, o que estiver pendente seja
// gravado antes.
import { Alert } from 'react-native';
import { instalarPorteiro } from './porteiro';
import { aoPedirParaFechar, liberarFechamento, abrirNoNavegador } from './armazenamento';
import { gravarAgora, estaAberto } from './cofre';

instalarPorteiro();

function destino(url) {
  if (/^mailto:/i.test(url)) return 'o seu programa de e-mail';
  if (/^(https?:\/\/)?(wa\.me|api\.whatsapp\.com)|^whatsapp:/i.test(url)) return 'o WhatsApp';
  if (/^tel:/i.test(url)) return 'o telefone';
  return 'o navegador';
}

if (typeof window !== 'undefined') {
  const abrirOriginal = window.open ? window.open.bind(window) : null;
  window.open = (url, ...resto) => {
    const u = String(url || '');
    if (/^(https?:|mailto:|tel:|whatsapp:)/i.test(u)) {
      const onde = destino(u);
      Alert.alert(
        `Abrir ${onde}?`,
        `Isto abre ${onde}, fora do Cofre. O que você enviar por lá sai pela internet, como qualquer mensagem sua.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Abrir', onPress: () => { abrirNoNavegador(u).catch(() => {}); } },
        ],
      );
      return null;
    }
    return abrirOriginal ? abrirOriginal(url, ...resto) : null;
  };
}

aoPedirParaFechar(async () => {
  try {
    if (estaAberto()) await gravarAgora();
  } catch (_) {
    // Sem como gravar (HD desconectado): fecha mesmo assim; a última
    // gravação boa continua no arquivo.
  }
  liberarFechamento();
});
