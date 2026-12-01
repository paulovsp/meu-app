// ─── Documento do cliente ──────────────────────────────────────────────
// A ficha aceita CPF (validado pelo dígito verificador) ou, para quem não
// tem CPF, passaporte, RNE/CRNM ou documento de outro país (texto livre).
// O CPF fica na coluna `cpf`; os outros em `documento_numero`, com o tipo
// em `documento_tipo` e o país em `documento_pais` (migration 0119).
//
// Tudo o que MOSTRA o documento (ficha, recibo, nota, busca) passa por
// `documentoDoCliente`, para que um estrangeiro apareça com o nome certo do
// documento — e nunca como "CPF".

export const TIPOS_DOCUMENTO = [
  { codigo: 'cpf', rotulo: 'CPF', curto: 'CPF' },
  { codigo: 'passaporte', rotulo: 'Passaporte', curto: 'Passaporte' },
  { codigo: 'crnm', rotulo: 'RNE / CRNM', curto: 'RNE/CRNM' },
  { codigo: 'estrangeiro', rotulo: 'Documento de outro país', curto: 'Doc. estrangeiro' },
];

/** Os tipos em que faz sentido perguntar o país que emitiu. */
export function tipoPedePais(tipo) {
  return tipo === 'passaporte' || tipo === 'estrangeiro';
}

export function tipoDocumentoValido(tipo) {
  return TIPOS_DOCUMENTO.some((t) => t.codigo === tipo) ? tipo : 'cpf';
}

/** Lê o documento de uma ficha (ou de uma linha com os mesmos campos).
 * Devolve null quando não há documento; senão { tipo, rotulo, numero, pais }.
 * Ficha antiga sem `documento_tipo` = CPF. */
export function documentoDoCliente(ficha) {
  if (!ficha) return null;
  const tipo = tipoDocumentoValido(ficha.documento_tipo || 'cpf');
  if (tipo === 'cpf') {
    const numero = String(ficha.cpf || '').trim();
    return numero ? { tipo, rotulo: 'CPF', numero, pais: null } : null;
  }
  const numero = String(ficha.documento_numero || '').trim();
  if (!numero) return null;
  const pais = tipoPedePais(tipo) ? String(ficha.documento_pais || '').trim() || null : null;
  const rotulo = tipo === 'passaporte' ? 'Passaporte'
    : tipo === 'crnm' ? 'RNE/CRNM'
      : 'Documento';
  return { tipo, rotulo, numero, pais };
}

/** "CPF", "Passaporte (Reino Unido)", "RNE/CRNM", "Documento (Reino Unido)"
 * — o rótulo que acompanha o número na ficha. */
export function rotuloDocumento(doc) {
  if (!doc) return 'Documento';
  if (doc.tipo === 'estrangeiro') return doc.pais ? `Documento (${doc.pais})` : 'Documento estrangeiro';
  return doc.pais ? `${doc.rotulo} (${doc.pais})` : doc.rotulo;
}

/** Trecho do recibo depois do nome: ", CPF nº 123…", ", passaporte nº X
 * (Reino Unido)". Vazio quando não há documento. */
export function documentoNoRecibo(ficha) {
  const doc = documentoDoCliente(ficha);
  if (!doc) return '';
  const pais = doc.pais ? ` (${doc.pais})` : '';
  if (doc.tipo === 'cpf') return `, CPF nº ${doc.numero}`;
  if (doc.tipo === 'passaporte') return `, passaporte nº ${doc.numero}${pais}`;
  if (doc.tipo === 'crnm') return `, RNE/CRNM nº ${doc.numero}`;
  return `, documento estrangeiro nº ${doc.numero}${pais}`;
}

/** Trecho da mensagem ao contador: " (CPF 123…)", " (passaporte X, Reino
 * Unido)". Vazio quando não há documento. */
export function documentoEntreParenteses(ficha) {
  const doc = documentoDoCliente(ficha);
  if (!doc) return '';
  const pais = doc.pais ? `, ${doc.pais}` : '';
  if (doc.tipo === 'cpf') return ` (CPF ${doc.numero})`;
  if (doc.tipo === 'passaporte') return ` (passaporte ${doc.numero}${pais}; sem CPF)`;
  if (doc.tipo === 'crnm') return ` (RNE/CRNM ${doc.numero}; sem CPF)`;
  return ` (documento estrangeiro ${doc.numero}${pais}; sem CPF)`;
}

/** Os campos que vão para o banco a partir do que está no formulário.
 * Trocar de tipo limpa o outro lado: um cliente que passa de CPF para
 * passaporte não fica com o CPF antigo escondido, e vice-versa. */
export function camposDocumentoParaSalvar({ tipo, cpf, numero, pais }) {
  const t = tipoDocumentoValido(tipo);
  if (t === 'cpf') {
    return { documento_tipo: 'cpf', cpf: (cpf || '').trim() || null, documento_numero: null, documento_pais: null };
  }
  return {
    documento_tipo: t,
    cpf: null,
    documento_numero: (numero || '').trim() || null,
    documento_pais: tipoPedePais(t) ? ((pais || '').trim() || null) : null,
  };
}
