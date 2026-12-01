// ─── O porteiro da internet ─────────────────────────────────────────────
//
// O Cofre não fala com a internet por conta própria. Dois cadeados:
//
// 1. O próprio programa (cofre/src-tauri/tauri.conf.json) só permite que a
//    janela fale com uma lista curta de endereços: consulta de CEP, lista
//    de cidades do IBGE e o endereço do Dr.Sig na nuvem (este último só é
//    usado para trazer os dados, uma vez, quando a pessoa pede). Qualquer
//    outro endereço é recusado pelo próprio Windows/WebView.
//
// 2. Mesmo esses poucos só são usados depois de a pessoa autorizar, numa
//    pergunta clara. A resposta pode valer "só desta vez" ou "sempre" (que
//    fica guardada e pode ser desfeita na tela do Cofre).
//
// Este arquivo é o segundo cadeado: troca o `fetch` da janela por um que
// pergunta antes.
import { Alert } from 'react-native';

const CHAVE = 'drsig-cofre-autorizacoes';

export const DESTINOS = {
  'viacep.com.br': {
    nome: 'Consulta de CEP (ViaCEP)',
    para: 'preencher o endereço a partir do CEP digitado',
    vai: 'só o CEP digitado',
  },
  'servicodados.ibge.gov.br': {
    nome: 'Lista de cidades (IBGE)',
    para: 'mostrar a lista de cidades do estado escolhido',
    vai: 'só a sigla do estado',
  },
};

export function autorizacoesPermanentes() {
  try {
    const v = JSON.parse(window.localStorage.getItem(CHAVE) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch (_) {
    return {};
  }
}

export function revogarAutorizacao(host) {
  const v = autorizacoesPermanentes();
  delete v[host];
  try { window.localStorage.setItem(CHAVE, JSON.stringify(v)); } catch (_) {}
}

function guardarPermanente(host) {
  const v = autorizacoesPermanentes();
  v[host] = new Date().toISOString();
  try { window.localStorage.setItem(CHAVE, JSON.stringify(v)); } catch (_) {}
}

function perguntar(host, extra) {
  const d = DESTINOS[host] || extra;
  return new Promise((resolver) => {
    Alert.alert(
      'Usar a internet?',
      `O Dr.Sig Cofre quer acessar ${d ? d.nome : host} para ${d ? d.para : 'concluir esta ação'}.\n\n`
      + `O que sai do seu computador: ${d ? d.vai : 'o pedido desta ação'}. Nenhum dado dos seus clientes ou registros é enviado.`,
      [
        { text: 'Não permitir', style: 'cancel', onPress: () => resolver(false) },
        { text: 'Só desta vez', onPress: () => resolver(true) },
        { text: 'Sempre permitir', onPress: () => { guardarPermanente(host); resolver(true); } },
      ],
      { cancelable: false },
    );
  });
}

/**
 * Pede autorização para um destino que não está na lista fixa (ex.: o
 * endereço do Dr.Sig na nuvem, para trazer os dados). Sem "sempre".
 */
export function autorizarUmaVez(titulo, texto) {
  return new Promise((resolver) => {
    Alert.alert(titulo, texto, [
      { text: 'Cancelar', style: 'cancel', onPress: () => resolver(false) },
      { text: 'Autorizar', onPress: () => resolver(true) },
    ], { cancelable: false });
  });
}

let liberados = new Set();

/** Libera um host durante uma operação já autorizada (ex.: trazer da nuvem). */
export function liberarDurante(host) {
  liberados.add(host);
  return () => liberados.delete(host);
}

export function instalarPorteiro() {
  if (typeof window === 'undefined' || window.__porteiroInstalado) return;
  window.__porteiroInstalado = true;
  const original = window.fetch.bind(window);
  window.fetch = async (entrada, init) => {
    const endereco = typeof entrada === 'string' ? entrada : (entrada && entrada.url) || String(entrada);
    let url;
    try { url = new URL(endereco, window.location.href); } catch (_) { return original(entrada, init); }
    // Arquivos do próprio programa, fotos já na memória: não é internet.
    if (url.origin === window.location.origin || url.protocol === 'data:' || url.protocol === 'blob:') {
      return original(entrada, init);
    }
    const host = url.hostname;
    if (liberados.has(host) || autorizacoesPermanentes()[host]) return original(entrada, init);
    if (!DESTINOS[host]) {
      throw new TypeError(`O Dr.Sig Cofre não acessa ${host}.`);
    }
    const ok = await perguntar(host);
    if (!ok) throw new TypeError('Acesso à internet não autorizado.');
    return original(entrada, init);
  };
}
