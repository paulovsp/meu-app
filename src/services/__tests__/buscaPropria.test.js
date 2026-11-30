jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
import {
  interpretarConsulta, montarArvore, separarTrecho, palavrasMarcadas, filtrarPalavras,
  termosDoTexto, intervaloDoPeriodo, mesesContinuos, termosDaArvore, arvoreDoTema,
} from '../buscaPropria';
import { TEMAS_BUSCA, GRUPOS_TEMAS } from '../../constants/temasBusca';

const T = (v) => ({ t: 'termo', v });

describe('interpretarConsulta', () => {
  test('uma palavra', () => expect(interpretarConsulta('mãe')).toEqual(T('mãe')));
  test('várias palavras = todas', () => expect(interpretarConsulta('mãe culpa')).toEqual({ t: 'e', n: [T('mãe'), T('culpa')] }));
  test('expressão entre aspas', () => expect(interpretarConsulta('"medo de morrer"')).toEqual(T('medo de morrer')));
  test('aspas curvas do celular', () => expect(interpretarConsulta('“medo de morrer”')).toEqual(T('medo de morrer')));
  test('aspas sem fechar', () => expect(interpretarConsulta('"medo de')).toEqual(T('medo de')));
  test('ou', () => expect(interpretarConsulta('mãe ou pai')).toEqual({ t: 'ou', n: [T('mãe'), T('pai')] }));
  test('ou em sequência', () => expect(interpretarConsulta('mãe OU pai | avó')).toEqual({ t: 'ou', n: [T('mãe'), T('pai'), T('avó')] }));
  test('ou junta antes do e', () => expect(interpretarConsulta('culpa mãe ou pai')).toEqual({ t: 'e', n: [T('culpa'), { t: 'ou', n: [T('mãe'), T('pai')] }] }));
  test('exclusão com hífen', () => expect(interpretarConsulta('sonho -pesadelo')).toEqual({ t: 'e', n: [T('sonho'), { t: 'nao', n: T('pesadelo') }] }));
  test('exclusão com "sem"', () => expect(interpretarConsulta('trabalho sem chefe')).toEqual({ t: 'e', n: [T('trabalho'), { t: 'nao', n: T('chefe') }] }));
  test('exclusão de expressão', () => expect(interpretarConsulta('mãe -"de novo"')).toEqual({ t: 'e', n: [T('mãe'), { t: 'nao', n: T('de novo') }] }));
  test('só exclusão não busca', () => expect(interpretarConsulta('-mãe')).toBeNull());
  test('começo de palavra', () => expect(interpretarConsulta('transf*')).toEqual(T('transf*')));
  test('perto de', () => expect(interpretarConsulta('mãe perto de culpa')).toEqual({ t: 'perto', a: T('mãe'), b: T('culpa'), d: 8 }));
  test('pontuação some', () => expect(interpretarConsulta('mãe, culpa.')).toEqual({ t: 'e', n: [T('mãe'), T('culpa')] }));
  test('vazio', () => { expect(interpretarConsulta('')).toBeNull(); expect(interpretarConsulta('   ')).toBeNull(); });
  test('palavra de, sozinha, ainda é termo (o servidor ignora)', () => expect(interpretarConsulta('de')).toEqual(T('de')));
});

describe('temas', () => {
  test('montar com tema', () => {
    const tema = { termos: ['luto', 'perda'] };
    expect(montarArvore('mãe', [tema])).toEqual({ t: 'e', n: [T('mãe'), { t: 'ou', n: [T('luto'), T('perda')] }] });
    expect(montarArvore('', [tema])).toEqual({ t: 'ou', n: [T('luto'), T('perda')] });
    expect(montarArvore('', [])).toBeNull();
  });
  test('dicionário bem formado', () => {
    const ids = new Set();
    const grupos = new Set(GRUPOS_TEMAS.map((g) => g.id));
    TEMAS_BUSCA.forEach((t) => {
      expect(ids.has(t.id)).toBe(false); ids.add(t.id);
      expect(grupos.has(t.grupo)).toBe(true);
      expect(t.termos.length).toBeGreaterThan(3);
      expect(arvoreDoTema(t).n.length).toBe(t.termos.length);
    });
  });
  test('termos do texto', () => expect(termosDoTexto('luto, perda; Luto\n "saudade" ,,')).toEqual(['luto', 'perda', 'saudade']));
  test('termos da árvore ignora exclusões', () => expect(termosDaArvore(interpretarConsulta('mãe perto de culpa -sonho'))).toEqual(['mãe', 'culpa']));
});

describe('trechos e palavras', () => {
  test('separa marcas', () => {
    expect(separarTrecho('a ⟦mãe⟧ dela')).toEqual([{ texto: 'a ' }, { texto: 'mãe', marcado: true }, { texto: ' dela' }]);
    expect(palavrasMarcadas('⟦Mãe⟧ e ⟦mãe⟧', 'x ⟦culpa⟧')).toEqual(['Mãe', 'mãe', 'culpa']);
  });
  test('filtra comuns, buscadas e nomes', () => {
    const lista = ['sessão', 'culpa', 'mães', 'disse', 'girafa', 'Souza', 'raiva'].map((palavra) => ({ palavra }));
    expect(filtrarPalavras(lista, { excluir: ['mãe', 'Ana Souza'] }).map((x) => x.palavra)).toEqual(['culpa', 'girafa', 'raiva']);
  });
});

describe('datas', () => {
  test('período', () => {
    const hoje = new Date(2026, 10, 30);
    expect(intervaloDoPeriodo('tudo', null, hoje)).toEqual({ de: null, ate: null });
    expect(intervaloDoPeriodo('30d', null, hoje)).toEqual({ de: '2026-10-31', ate: null });
    expect(intervaloDoPeriodo('mes', '2026-02', hoje)).toEqual({ de: '2026-02-01', ate: '2026-02-28' });
  });
  test('meses contínuos', () => {
    expect(mesesContinuos([{ mes: '2025-11', qtd: 2 }, { mes: '2026-02', qtd: 1 }])).toEqual([
      { mes: '2025-11', qtd: 2 }, { mes: '2025-12', qtd: 0 }, { mes: '2026-01', qtd: 0 }, { mes: '2026-02', qtd: 1 },
    ]);
  });
});

describe('família de palavras', () => {
  test('tira formas da palavra buscada, não palavras parecidas por acaso', () => {
    const lista = ['sonhei', 'sonhou', 'sonhos', 'paixão', 'medida', 'chorou', 'escola'].map((palavra) => ({ palavra }));
    expect(filtrarPalavras(lista, { excluir: ['sonho', 'pai', 'medo', 'chorar'] }).map((x) => x.palavra)).toEqual(['paixão', 'medida', 'escola']);
  });
});

describe('temas editados pela pessoa', () => {
  const { combinarTemas } = require('../buscaPropria');
  const dic = [{ id: 'luto', nome: 'Luto', termos: ['luto'] }, { id: 'pai', nome: 'Pai', termos: ['pai'] }, { id: 'mae', nome: 'Mãe', termos: ['mãe'] }];
  test('versão dela, escondido e criado por ela', () => {
    const r = combinarTemas(dic, [
      { id: 'L1', base_id: 'luto', oculto: false, nome: 'Luto e saudade', termos: ['luto', 'saudade'] },
      { id: 'L2', base_id: 'pai', oculto: true, nome: 'Pai', termos: [] },
      { id: 'L3', base_id: null, oculto: false, nome: 'Dinheiro', termos: ['dívida'] },
    ]);
    expect(r.dicionario.map((t) => [t.id, t.nome, !!t.editado])).toEqual([['luto', 'Luto e saudade', true], ['mae', 'Mãe', false]]);
    expect(r.escondidos.map((t) => t.id)).toEqual(['pai']);
    expect(r.meus.map((t) => [t.id, t.nome, t.meu])).toEqual([['L3', 'Dinheiro', true]]);
  });
  test('palavras ignoradas saem da lista', () => {
    const lista = ['culpa', 'Fulano', 'raiva'].map((palavra) => ({ palavra }));
    expect(filtrarPalavras(lista, { ignoradas: ['fulano'] }).map((x) => x.palavra)).toEqual(['culpa', 'raiva']);
  });
});
