// Guardar um arquivo no computador, onde a pessoa escolher (janela
// "Salvar como" do Windows). É como o Cofre entrega recibos e exportações:
// nada vai por e-mail; a pessoa envia por conta própria, se quiser.
import { escolherParaSalvarArquivo, gravarBase64 } from './armazenamento';

function paraBase64(texto) {
  return btoa(unescape(encodeURIComponent(texto)));
}

/**
 * @param nome     nome sugerido (ex.: "Recibo Ana Souza - novembro 2026.pdf")
 * @param conteudo base64 (binário) ou texto
 * @param opcoes   { base64: bool, filtro: 'PDF', extensoes: ['pdf'] }
 * @returns o caminho gravado, ou null se a pessoa cancelou
 */
export async function salvarNoComputador(nome, conteudo, { base64 = false, filtro, extensoes } = {}) {
  const ext = extensoes || [String(nome).split('.').pop()];
  const caminho = await escolherParaSalvarArquivo(nome, filtro || ext[0].toUpperCase(), ext);
  if (!caminho) return null;
  await gravarBase64(caminho, base64 ? conteudo : paraBase64(conteudo));
  return caminho;
}
