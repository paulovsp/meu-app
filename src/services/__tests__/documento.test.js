import {
  documentoDoCliente, rotuloDocumento, documentoNoRecibo, documentoEntreParenteses,
  camposDocumentoParaSalvar, tipoDocumentoValido,
} from '../documento';

describe('documentoDoCliente', () => {
  it('ficha antiga (sem tipo) com CPF é CPF', () => {
    expect(documentoDoCliente({ cpf: '529.982.247-25' })).toEqual({ tipo: 'cpf', rotulo: 'CPF', numero: '529.982.247-25', pais: null });
  });
  it('sem documento: null', () => {
    expect(documentoDoCliente({})).toBeNull();
    expect(documentoDoCliente({ documento_tipo: 'passaporte', documento_numero: '  ' })).toBeNull();
    expect(documentoDoCliente(null)).toBeNull();
  });
  it('passaporte com país', () => {
    const d = documentoDoCliente({ documento_tipo: 'passaporte', documento_numero: '123456789', documento_pais: 'Reino Unido', cpf: '111' });
    expect(d).toEqual({ tipo: 'passaporte', rotulo: 'Passaporte', numero: '123456789', pais: 'Reino Unido' });
    expect(rotuloDocumento(d)).toBe('Passaporte (Reino Unido)');
  });
  it('RNE/CRNM não mostra país', () => {
    const d = documentoDoCliente({ documento_tipo: 'crnm', documento_numero: 'V123456-7', documento_pais: 'Itália' });
    expect(d.pais).toBeNull();
    expect(rotuloDocumento(d)).toBe('RNE/CRNM');
  });
  it('tipo desconhecido vira CPF', () => {
    expect(tipoDocumentoValido('xyz')).toBe('cpf');
  });
});

describe('textos do recibo e da nota', () => {
  it('CPF continua igual ao de antes', () => {
    expect(documentoNoRecibo({ cpf: '529.982.247-25' })).toBe(', CPF nº 529.982.247-25');
    expect(documentoEntreParenteses({ cpf: '529.982.247-25' })).toBe(' (CPF 529.982.247-25)');
  });
  it('estrangeiro nunca aparece como CPF', () => {
    const f = { documento_tipo: 'estrangeiro', documento_numero: 'AB 12 34 56 C', documento_pais: 'Reino Unido' };
    expect(documentoNoRecibo(f)).toBe(', documento estrangeiro nº AB 12 34 56 C (Reino Unido)');
    expect(documentoEntreParenteses(f)).toBe(' (documento estrangeiro AB 12 34 56 C, Reino Unido; sem CPF)');
    expect(rotuloDocumento(documentoDoCliente(f))).toBe('Documento (Reino Unido)');
  });
  it('passaporte', () => {
    expect(documentoNoRecibo({ documento_tipo: 'passaporte', documento_numero: 'X1' })).toBe(', passaporte nº X1');
  });
  it('sem documento: nada', () => {
    expect(documentoNoRecibo({})).toBe('');
    expect(documentoEntreParenteses({})).toBe('');
  });
});

describe('camposDocumentoParaSalvar', () => {
  it('CPF limpa os campos do outro documento', () => {
    expect(camposDocumentoParaSalvar({ tipo: 'cpf', cpf: ' 529.982.247-25 ', numero: 'X', pais: 'Y' }))
      .toEqual({ documento_tipo: 'cpf', cpf: '529.982.247-25', documento_numero: null, documento_pais: null });
  });
  it('passaporte limpa o CPF', () => {
    expect(camposDocumentoParaSalvar({ tipo: 'passaporte', cpf: '529.982.247-25', numero: ' 123 ', pais: ' Reino Unido ' }))
      .toEqual({ documento_tipo: 'passaporte', cpf: null, documento_numero: '123', documento_pais: 'Reino Unido' });
  });
  it('RNE/CRNM não guarda país', () => {
    expect(camposDocumentoParaSalvar({ tipo: 'crnm', numero: 'V1', pais: 'Itália' }).documento_pais).toBeNull();
  });
});
