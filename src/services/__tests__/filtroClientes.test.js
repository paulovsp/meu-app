import { normalizarBusca, clienteCombina, filtrarClientes } from '../filtroClientes';

const ana = { nome: 'Ana Maria Silva', email: 'ana.silva@exemplo.com', telefone: '(11) 98765-4321', cpf: '123.456.789-00' };
const joao = { nome: 'João Conceição', email: null, telefone: null, cpf: null };

describe('busca na lista de clientes', () => {
  test('ignora acentos e maiúsculas', () => {
    expect(normalizarBusca('  JOÃO   Conceição ')).toBe('joao conceicao');
    expect(clienteCombina(joao, 'joao')).toBe(true);
    expect(clienteCombina(joao, 'CONCEI')).toBe(true);
    expect(clienteCombina(ana, 'ána')).toBe(true);
  });

  test('palavras em qualquer ordem e pela metade', () => {
    expect(clienteCombina(ana, 'silva ana')).toBe(true);
    expect(clienteCombina(ana, 'an sil')).toBe(true);
    expect(clienteCombina(ana, 'ria')).toBe(true);
    expect(clienteCombina(ana, 'ana souza')).toBe(false);
  });

  test('acha por e-mail, telefone e CPF', () => {
    expect(clienteCombina(ana, 'ana.silva@')).toBe(true);
    expect(clienteCombina(ana, '98765')).toBe(true);
    expect(clienteCombina(ana, '456.789')).toBe(true);
    expect(clienteCombina(joao, '987')).toBe(false);
  });

  test('busca vazia mostra todos', () => {
    expect(filtrarClientes([ana, joao], '   ')).toHaveLength(2);
    expect(filtrarClientes([ana, joao], 'jo')).toEqual([joao]);
  });
});

describe('documento de quem não tem CPF', () => {
  const vedant = { nome: 'Vedant Roychowdhury', documento_tipo: 'passaporte', documento_numero: 'AB123456C' };
  it('acha pelo número do documento, com letras', () => {
    expect(clienteCombina(vedant, 'ab1234')).toBe(true);
    expect(clienteCombina(vedant, 'AB 123')).toBe(true);
    expect(clienteCombina(vedant, 'zz9')).toBe(false);
  });
});
