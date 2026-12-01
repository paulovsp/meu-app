// Despesas recorrentes (01/12/2026): o Paulo marcou tudo de novembro como
// recorrente e dezembro abriu zerado — a marca era gravada e nunca usada.
jest.mock('../supabase', () => ({ supabase: { auth: { getSession: jest.fn() }, from: jest.fn() } }));
jest.mock('../creditosIA', () => ({ usdParaBRL: (v) => v * 5 }));

const { supabase } = require('../supabase');
const {
  planejarRecorrencias, preverRecorrencias, garantirRecorrencias, ehRecorrente, editarDespesa,
} = require('../despesas');

const aluguel = {
  id: 'a1', user_id: 'u1', categoria: 'aluguel', descricao: 'Aluguel da sala', valor: 1500,
  data: '2026-11-05', recorrente: true, serie_id: null, repetida_ate: null, curso_id: null,
};

describe('planejarRecorrencias', () => {
  it('lança em dezembro a despesa recorrente de novembro, mesmo dia e valor', () => {
    const { novas, marcar } = planejarRecorrencias([aluguel], [], '2026-12');
    expect(novas).toEqual([{
      user_id: 'u1', categoria: 'aluguel', descricao: 'Aluguel da sala', valor: 1500,
      data: '2026-12-05', recorrente: true, serie_id: 'a1',
    }]);
    expect(marcar).toEqual([{ serieId: 'a1', repetidaAte: '2026-12-01' }]);
  });

  it('preenche os meses que faltam até o mês de hoje (app fechado por meses)', () => {
    const { novas } = planejarRecorrencias([{ ...aluguel, data: '2027-01-05' }], [], '2027-04');
    expect(novas.map((n) => n.data)).toEqual(['2027-02-05', '2027-03-05', '2027-04-05']);
  });

  it('nunca preenche meses anteriores a dezembro/2026', () => {
    const { novas } = planejarRecorrencias([{ ...aluguel, data: '2026-11-05' }], [], '2027-01');
    expect(novas.map((n) => n.data)).toEqual(['2026-12-05', '2027-01-05']);
  });

  it('recorrente esquecida lá atrás (setembro) não volta: o caso do Paulo', () => {
    const setembro = { ...aluguel, id: 's1', data: '2026-09-28', descricao: 'Aluguel', valor: 4000 };
    const outubro = { ...aluguel, id: 's2', data: '2026-10-24', descricao: 'Escola da Ana', valor: 3400 };
    const { novas, marcar } = planejarRecorrencias([setembro, outubro], [], '2026-12');
    expect(novas).toEqual([]);
    expect(marcar).toEqual([]);
  });

  it('não duplica mesmo com categoria diferente (mesma descrição)', () => {
    const lancada = { categoria: 'contas', descricao: 'Aluguel da sala', data: '2026-12-01' };
    expect(planejarRecorrencias([aluguel], [lancada], '2026-12').novas).toEqual([]);
  });

  it('atravessa a virada do ano', () => {
    const { novas } = planejarRecorrencias([{ ...aluguel, data: '2026-12-05' }], [], '2027-01');
    expect(novas.map((n) => n.data)).toEqual(['2027-01-05']);
  });

  it('dia 31 vira o último dia de meses mais curtos', () => {
    const { novas } = planejarRecorrencias([{ ...aluguel, data: '2027-01-31' }], [], '2027-02');
    expect(novas[0].data).toBe('2027-02-28');
  });

  it('não faz nada se a despesa já é do mês de hoje', () => {
    const { novas, marcar } = planejarRecorrencias([{ ...aluguel, data: '2026-12-05' }], [], '2026-12');
    expect(novas).toEqual([]);
    expect(marcar).toEqual([]);
  });

  it('não repete o que não é recorrente nem despesa de curso', () => {
    const r = planejarRecorrencias([
      { ...aluguel, recorrente: false },
      { ...aluguel, id: 'c1', categoria: 'cursos', curso_id: 'x' },
    ], [], '2026-12');
    expect(r.novas).toEqual([]);
  });

  it('copia a ÚLTIMA da série: valor novo de dezembro vale para janeiro', () => {
    const copiaDez = { ...aluguel, id: 'a2', serie_id: 'a1', data: '2026-12-05', valor: 1700, repetida_ate: '2026-12-01' };
    const { novas } = planejarRecorrencias([{ ...aluguel, repetida_ate: '2026-12-01' }, copiaDez], [], '2027-01');
    expect(novas).toHaveLength(1);
    expect(novas[0]).toMatchObject({ data: '2027-01-05', valor: 1700, serie_id: 'a1' });
  });

  it('desmarcar "recorrente" na última para de repetir', () => {
    const copiaDez = { ...aluguel, id: 'a2', serie_id: 'a1', data: '2026-12-05', recorrente: false };
    const { novas } = planejarRecorrencias([aluguel, copiaDez], [], '2027-02');
    expect(novas).toEqual([]);
  });

  it('apagar só a de dezembro não a faz voltar, e janeiro vem normal', () => {
    const nov = { ...aluguel, repetida_ate: '2026-12-01' }; // dezembro já foi feito e apagado
    expect(planejarRecorrencias([nov], [], '2026-12').novas).toEqual([]);
    expect(planejarRecorrencias([nov], [], '2027-01').novas.map((n) => n.data)).toEqual(['2027-01-05']);
  });

  it('não duplica o que já foi lançado à mão no mês', () => {
    const lancadaAMao = { categoria: 'aluguel', descricao: '  aluguel da SALA ', data: '2026-12-10' };
    const { novas, marcar } = planejarRecorrencias([aluguel], [lancadaAMao], '2026-12');
    expect(novas).toEqual([]);
    expect(marcar).toEqual([{ serieId: 'a1', repetidaAte: '2026-12-01' }]);
  });

  it('cada série segue por conta própria', () => {
    const luz = { ...aluguel, id: 'l1', categoria: 'contas', descricao: 'Luz', valor: 200, data: '2026-11-20' };
    const { novas } = planejarRecorrencias([aluguel, luz], [], '2026-12');
    expect(novas.map((n) => `${n.serie_id}:${n.data}`).sort()).toEqual(['a1:2026-12-05', 'l1:2026-12-20']);
  });
});

describe('preverRecorrencias', () => {
  it('janeiro (ainda não chegou) mostra as recorrentes de dezembro como previstas', () => {
    const dez = { ...aluguel, id: 'a2', serie_id: 'a1', data: '2026-12-05', valor: 1600 };
    const previstas = preverRecorrencias([aluguel, dez], [], '2027-02');
    expect(previstas).toEqual([expect.objectContaining({
      id: 'previsto-a1', previsto: true, data: '2027-02-05', valor: 1600, descricao: 'Aluguel da sala',
    })]);
  });

  it('não prevê o que já foi lançado no mês, nem série parada', () => {
    const lancada = { categoria: 'aluguel', descricao: 'Aluguel da sala', data: '2027-01-02' };
    expect(preverRecorrencias([aluguel], [lancada], '2027-01')).toEqual([]);
    expect(preverRecorrencias([{ ...aluguel, recorrente: false }], [], '2027-01')).toEqual([]);
  });
});

describe('ehRecorrente', () => {
  it('reconhece despesa marcada ou cópia de série, nunca a de curso', () => {
    expect(ehRecorrente(aluguel)).toBe(true);
    expect(ehRecorrente({ ...aluguel, recorrente: false, serie_id: 'a1' })).toBe(true);
    expect(ehRecorrente({ ...aluguel, recorrente: false })).toBe(false);
    expect(ehRecorrente({ ...aluguel, curso_id: 'c' })).toBe(false);
  });
});

describe('garantirRecorrencias', () => {
  function builder(resultado, registro) {
    const b = {};
    for (const m of ['select', 'or', 'lte', 'gte', 'eq']) b[m] = (...args) => { registro.push([m, ...args]); return b; };
    b.upsert = (...args) => { registro.push(['upsert', ...args]); return b; };
    b.update = (...args) => { registro.push(['update', ...args]); return b; };
    b.then = (resolve) => resolve(resultado);
    return b;
  }

  it('lança a cópia de dezembro sem duplicar e marca a série', async () => {
    const registro = [];
    const respostas = [
      { data: [aluguel], error: null }, // séries
      { data: [], error: null }, // existentes em dezembro
      { data: null, error: null }, // upsert
      { data: null, error: null }, // marca
    ];
    supabase.from.mockImplementation(() => builder(respostas.shift(), registro));
    await garantirRecorrencias(new Date(2026, 11, 1));

    const upsert = registro.find((r) => r[0] === 'upsert');
    expect(upsert[1]).toEqual([expect.objectContaining({ data: '2026-12-05', serie_id: 'a1' })]);
    expect(upsert[2]).toEqual({ onConflict: 'serie_id,mes', ignoreDuplicates: true });
    expect(registro).toContainEqual(['update', { repetida_ate: '2026-12-01' }]);

    // No mesmo mês, não confere de novo.
    supabase.from.mockClear();
    await garantirRecorrencias(new Date(2026, 11, 15));
    expect(supabase.from).not.toHaveBeenCalled();
  });

  it('se o banco recusar (conta só de leitura, sem a migration), não quebra a tela', async () => {
    const registro = [];
    supabase.from.mockImplementation(() => builder({ data: null, error: { message: 'column serie_id does not exist' } }, registro));
    const aviso = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(garantirRecorrencias(new Date(2027, 0, 1))).resolves.toBeUndefined();
    aviso.mockRestore();
  });
});

describe('editarDespesa', () => {
  function builder(resultado, registro) {
    const b = {};
    for (const m of ['select', 'or', 'gte', 'eq', 'update']) b[m] = (...args) => { registro.push([m, ...args]); return b; };
    b.maybeSingle = () => Promise.resolve(resultado);
    b.then = (resolve) => resolve(resultado);
    return b;
  }

  it('desmarcar "recorrente" numa cópia para a série dali em diante', async () => {
    const registro = [];
    const copiaDez = { ...aluguel, id: 'a2', serie_id: 'a1', data: '2026-12-05' };
    const respostas = [{ data: copiaDez, error: null }, { data: null, error: null }, { data: null, error: null }];
    supabase.from.mockImplementation(() => builder(respostas.shift(), registro));
    await editarDespesa('a2', { categoria: 'aluguel', descricao: 'Aluguel da sala', valor: 1500, data: '2026-12-05', recorrente: false });
    expect(registro).toContainEqual(['or', 'id.eq.a1,serie_id.eq.a1']);
    expect(registro).toContainEqual(['update', { recorrente: false }]);
  });

  it('despesa comum: edita só ela', async () => {
    const registro = [];
    const comum = { ...aluguel, recorrente: false };
    const respostas = [{ data: comum, error: null }, { data: null, error: null }];
    supabase.from.mockImplementation(() => builder(respostas.shift(), registro));
    await editarDespesa('a1', { categoria: 'aluguel', descricao: 'x', valor: 1, data: '2026-12-05', recorrente: false });
    expect(registro.filter((r) => r[0] === 'update')).toHaveLength(1);
  });
});
