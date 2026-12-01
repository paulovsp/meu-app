// Compartilhar texto e baixar arquivos — versão Dr.Sig Cofre.
// Texto: vai para a área de transferência (como na versão de computador).
// Arquivos: a pessoa escolhe onde salvar, na janela do Windows.
import { Alert } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { salvarNoComputador } from '../cofre/arquivos';

export async function compartilharTexto(mensagem) {
  await Clipboard.setStringAsync(mensagem);
  Alert.alert('Texto copiado', 'Agora é só colar (Ctrl+V) onde quiser enviar.');
  return { action: 'sharedAction' };
}

export async function baixarNoNavegador(nomeArquivo, conteudo) {
  let texto = conteudo;
  if (conteudo instanceof Blob) texto = await conteudo.text();
  const caminho = await salvarNoComputador(nomeArquivo, texto);
  if (caminho) Alert.alert('Arquivo salvo', caminho);
}
