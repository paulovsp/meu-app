import { montarEnderecoCompleto } from '../cep';

describe('montarEnderecoCompleto', () => {
  it('Brasil continua igual', () => {
    expect(montarEnderecoCompleto({ logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'Porto Alegre', uf: 'RS', cep: '90000-000' }))
      .toBe('Rua A, 10 · Centro, Porto Alegre/RS · 90000-000');
  });
  it('fora do Brasil: rua, cidade, código postal e país', () => {
    expect(montarEnderecoCompleto({ logradouro: '10 Downing Street', cidade: 'Londres', cep: 'SW1A 2AA', endereco_pais: 'Reino Unido' }))
      .toBe('10 Downing Street · Londres · SW1A 2AA · Reino Unido');
  });
  it('país em branco = Brasil', () => {
    expect(montarEnderecoCompleto({ logradouro: 'Rua A', cidade: 'X', uf: 'SP', endereco_pais: '  ' })).toBe('Rua A · X/SP');
  });
});
