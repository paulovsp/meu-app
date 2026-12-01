// Busca na lista de Clientes (analisantes e supervisionandos).
//
// Feita no próprio aparelho, sobre a lista que já está carregada: filtra a
// cada letra digitada. Ignora acentos e maiúsculas ("joao" acha "João") e
// aceita as palavras em qualquer ordem e pela metade ("silva ana" e
// "an sil" acham "Ana Maria Silva"). Também acha pelo e-mail e, quando se
// digitam números, pelo telefone ou CPF. O documento de quem não tem CPF
// (passaporte, RNE/CRNM, documento estrangeiro) pode ter letras: acha pelo
// número inteiro ou por um pedaço dele, com 3 ou mais caracteres.

const ACENTOS = {
  á: 'a', à: 'a', â: 'a', ã: 'a', ä: 'a', é: 'e', è: 'e', ê: 'e', ë: 'e',
  í: 'i', ì: 'i', î: 'i', ï: 'i', ó: 'o', ò: 'o', ô: 'o', õ: 'o', ö: 'o',
  ú: 'u', ù: 'u', û: 'u', ü: 'u', ç: 'c', ñ: 'n',
};

export function normalizarBusca(texto) {
  let s = String(texto || '').toLowerCase();
  try {
    s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  } catch (_) {
    // Aparelho sem suporte a normalize: troca as letras acentuadas à mão.
  }
  return s.replace(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/g, (c) => ACENTOS[c] || c)
    .replace(/\s+/g, ' ')
    .trim();
}

function soDigitos(texto) {
  return String(texto || '').replace(/\D/g, '');
}

/** Diz se o cliente combina com o que foi digitado. Busca vazia: todos. */
export function clienteCombina(cliente, busca) {
  const termo = normalizarBusca(busca);
  if (!termo) return true;
  const nome = normalizarBusca(cliente?.nome);
  const palavras = termo.split(' ');
  if (palavras.every((p) => nome.includes(p))) return true;

  const email = normalizarBusca(cliente?.email);
  if (email && email.includes(termo.replace(/ /g, ''))) return true;

  // Números: só quando a busca é feita de números (telefone, CPF).
  const digitos = soDigitos(busca);
  if (digitos.length >= 3 && /^[\d\s().+\-/]+$/.test(String(busca).trim())) {
    if (soDigitos(cliente?.telefone).includes(digitos)) return true;
    if (soDigitos(cliente?.cpf).includes(digitos)) return true;
  }

  const semEspaco = termo.replace(/[\s.\-/]/g, '');
  if (semEspaco.length >= 3 && cliente?.documento_numero) {
    const doc = normalizarBusca(cliente.documento_numero).replace(/[\s.\-/]/g, '');
    if (doc.includes(semEspaco)) return true;
  }
  return false;
}

export function filtrarClientes(lista, busca) {
  if (!normalizarBusca(busca)) return lista || [];
  return (lista || []).filter((c) => clienteCombina(c, busca));
}
