// ─── Entradas, na versão de computador ──────────────────────────────────
//
// No celular, Entradas são dois cartões (previsto e recebido) e uma lista.
// No computador cabe a conta inteira do mês num relance:
//
//  • quatro números: previsto, recebido (com a porcentagem), o que falta
//    receber e o resultado do mês (entradas menos saídas);
//  • uma tabela por cliente, com a forma de cobrança, as sessões, o
//    previsto, o recebido e a situação escrita (não só a cor);
//  • ao lado, os últimos seis meses lado a lado e de onde vem o dinheiro
//    (mensal, mensal fixo, por sessão).
//
// As contas são exatamente as da tela do celular (FinanceiroScreen.js):
// mesma fonte (getRecebimentosDoMes), mesma regra de competência e o mesmo
// "recebido" (por sessão soma o que já foi pago, mensal só quando quitado).
import { useState, useCallback, useRef, useEffect } from 'react';
import { View, Text, ScrollView, Pressable, Alert } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  getPlanoFinanceiro, getRecebimentosDoMes, calcularStatusItemRecebimento,
  getSessoesPagasNoIntervalo, formatarMoeda, valorEntradaDoMes, sessoesEntradaDoMes,
  totalEntradasDoMes,
} from '../services/database';
import { getTotalSaidasDoMes } from '../services/despesas';
import { mensagemDeErro } from '../services/erros';
import { papel, tinta, salvia, semantica } from '../theme';
import {
  Topo, Painel, Numero, Etiqueta, Segmentos, SeletorMes, Vazio, Carregando, CabecaTabela,
  Barra, Botao, estilosUi as u, MESES, MESES_CURTO, DIAS_CURTO,
} from '../web/ui';
import { estilosSemEscala } from '../web/larguraMaxima';

const PERIODOS = [
  { valor: 'diario', label: 'Hoje' },
  { valor: 'semanal', label: 'Esta semana' },
  { valor: 'mensal', label: 'Mês' },
];

const FORMA = { mensal: 'Mensal', mensal_fixo: 'Mensal fixo', por_sessao: 'Por sessão' };

function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function inicioSemana(d) {
  const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - x.getDay()); return x;
}
function modalidade(m) {
  if (m === 'online') return 'Online';
  if (m === 'presencial') return 'Presencial';
  return 'Presencial e online';
}

// "Recebido" do mês: a mesma soma da tela do celular.
function somaRecebido(recebimentos) {
  return (recebimentos || []).reduce((acc, r) => {
    if (r.tipo_cobranca === 'por_sessao') return acc + (r.valorRecebido || 0);
    return r.recebido ? acc + (r.valorPrevisto || 0) : acc;
  }, 0);
}
function recebidoDoCliente(r) {
  if (r.tipo_cobranca === 'por_sessao') return r.valorRecebido || 0;
  return r.recebido ? r.valorPrevisto || 0 : 0;
}

// Situação escrita de cada cliente no mês mostrado.
function situacao(r, relacao) {
  if (r.recebido) return 'recebido';
  if (relacao === 'passado') return 'atrasado';
  if (relacao === 'futuro') return 'futuro';
  const cor = calcularStatusItemRecebimento(r);
  if (cor === 'verde') return r.tipo_cobranca === 'por_sessao' && !r.sessoesEmAberto ? 'em_dia' : 'recebido';
  if (cor === 'vermelho') return 'atrasado';
  return 'em_dia';
}

function detalheCliente(r) {
  const n = sessoesEntradaDoMes(r);
  const sessoes = `${n} ${n === 1 ? 'sessão' : 'sessões'}`;
  if (r.tipo_cobranca === 'por_sessao') {
    const partes = [sessoes];
    if (r.sessoesPagas) partes.push(`${r.sessoesPagas} paga${r.sessoesPagas === 1 ? '' : 's'}`);
    if (r.sessoesFuturas) partes.push(`${r.sessoesFuturas} por fazer`);
    return partes.join(' · ');
  }
  const comp = r.competenciaMes != null ? ` de ${MESES_CURTO[r.competenciaMes]}` : '';
  const dia = r.pagoNoFimDoMes && r.competenciaMes != null
    ? ` · pago no fim de ${MESES_CURTO[r.competenciaMes]}`
    : (r.dia_pagamento ? ` · vence dia ${r.dia_pagamento}` : '');
  return `${sessoes}${comp}${dia}`;
}

function LinhaCliente({ r, sit, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={({ hovered }) => [u.linha, hovered && u.linhaHover, { cursor: 'pointer' }]}>
      <View style={{ flex: 3, minWidth: 0 }}>
        <Text style={u.nome} numberOfLines={1}>{r.nome}</Text>
        <Text style={u.detalhe} numberOfLines={1}>{detalheCliente(r)}</Text>
      </View>
      <Text style={[s.celula, { width: 110 }]} numberOfLines={1}>{FORMA[r.tipo_cobranca] || 'Mensal'}</Text>
      <Text style={[u.valor, { width: 120 }]}>{formatarMoeda(valorEntradaDoMes(r))}</Text>
      <Text style={[u.valor, { width: 120, color: recebidoDoCliente(r) ? semantica.sucesso.tinta : tinta.t400 }]}>
        {formatarMoeda(recebidoDoCliente(r))}
      </Text>
      <View style={{ width: 120, alignItems: 'flex-end' }}><Etiqueta situacao={sit} /></View>
    </Pressable>
  );
}

// Seis colunas (meses) com duas barras: previsto (clara) e recebido (cheia).
function GraficoMeses({ meses }) {
  const maximo = Math.max(1, ...meses.map((m) => Math.max(m.previsto || 0, m.recebido || 0)));
  return (
    <View>
      <View style={s.grafico}>
        {meses.map((m) => (
          <View key={m.chave} style={s.graficoColuna} accessibilityLabel={`${MESES[m.mes]}: previsto ${formatarMoeda(m.previsto)}, recebido ${formatarMoeda(m.recebido)}`}>
            <View style={s.graficoBarras}>
              {m.carregando ? (
                <View style={[s.graficoBarra, { height: 6, backgroundColor: papel.linha }]} />
              ) : (
                <>
                  <View style={[s.graficoBarra, { height: `${(m.previsto / maximo) * 100}%`, backgroundColor: salvia.suave }]} />
                  <View style={[s.graficoBarra, { height: `${(m.recebido / maximo) * 100}%`, backgroundColor: salvia.tinta }]} />
                </>
              )}
            </View>
            <Text style={[s.graficoMes, m.atual && { color: tinta.t900, fontWeight: '700' }]}>{MESES_CURTO[m.mes]}</Text>
          </View>
        ))}
      </View>
      <View style={s.legenda}>
        <View style={s.legendaItem}><View style={[s.legendaCor, { backgroundColor: salvia.suave }]} /><Text style={s.legendaTxt}>Previsto</Text></View>
        <View style={s.legendaItem}><View style={[s.legendaCor, { backgroundColor: salvia.tinta }]} /><Text style={s.legendaTxt}>Recebido</Text></View>
      </View>
    </View>
  );
}

export default function FinanceiroScreen() {
  const navigation = useNavigation();
  const hoje = new Date();
  const [periodo, setPeriodo] = useState('mensal');
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth());
  const [recebimentos, setRecebimentos] = useState(null);
  const [saidas, setSaidas] = useState(0);
  const [plano, setPlano] = useState(null);
  const [pagasSemana, setPagasSemana] = useState(new Set());
  const [carregando, setCarregando] = useState(false);
  const [historico, setHistorico] = useState([]);
  const cacheRef = useRef(new Map());

  const relacao = (() => {
    if (ano === hoje.getFullYear() && mes === hoje.getMonth()) return 'atual';
    if (ano < hoje.getFullYear() || (ano === hoje.getFullYear() && mes < hoje.getMonth())) return 'passado';
    return 'futuro';
  })();

  useFocusEffect(
    useCallback(() => {
      let cancelado = false;
      (async () => {
        setCarregando(true);
        try {
          const agora = new Date();
          const ini = inicioSemana(agora);
          const fim = new Date(ini); fim.setDate(fim.getDate() + 6);
          const [lista, totalSaidas, planoHoje, pagas] = await Promise.all([
            getRecebimentosDoMes(ano, mes),
            getTotalSaidasDoMes(ano, mes + 1).catch(() => 0),
            getPlanoFinanceiro(agora, { ajustarPelaAgenda: true }),
            getSessoesPagasNoIntervalo(toISO(ini), toISO(fim)),
          ]);
          if (cancelado) return;
          cacheRef.current.set(`${ano}-${mes}`, lista);
          setRecebimentos(lista.filter((r) => valorEntradaDoMes(r) > 0));
          setSaidas(totalSaidas || 0);
          setPlano(planoHoje);
          setPagasSemana(pagas);
        } catch (e) {
          if (!cancelado) Alert.alert('Erro ao carregar', mensagemDeErro(e));
        } finally {
          if (!cancelado) setCarregando(false);
        }
      })();
      return () => { cancelado = true; };
    }, [ano, mes])
  );

  // Os seis meses até o mostrado, um de cada vez (por trás, sem travar a tela).
  useEffect(() => {
    let cancelado = false;
    const meses = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(ano, mes - i, 1);
      meses.push({ chave: `${d.getFullYear()}-${d.getMonth()}`, ano: d.getFullYear(), mes: d.getMonth(), carregando: true, atual: i === 0 });
    }
    const preencher = (m, lista) => ({ ...m, carregando: false, previsto: totalEntradasDoMes(lista), recebido: somaRecebido(lista) });
    setHistorico(meses.map((m) => (cacheRef.current.has(m.chave) ? preencher(m, cacheRef.current.get(m.chave)) : m)));
    (async () => {
      for (const m of meses) {
        if (cancelado) return;
        if (cacheRef.current.has(m.chave)) continue;
        try {
          const lista = await getRecebimentosDoMes(m.ano, m.mes);
          cacheRef.current.set(m.chave, lista);
          if (!cancelado) setHistorico((h) => h.map((x) => (x.chave === m.chave ? preencher(x, lista) : x)));
        } catch (_) {
          if (!cancelado) setHistorico((h) => h.map((x) => (x.chave === m.chave ? { ...x, carregando: false, previsto: 0, recebido: 0 } : x)));
        }
      }
    })();
    return () => { cancelado = true; };
  }, [ano, mes]);

  function abrirCliente(r) {
    navigation.navigate('Patients', { selecionarId: r.patient_id });
  }

  const lista = recebimentos || [];
  const previsto = totalEntradasDoMes(lista);
  const recebido = somaRecebido(lista);
  const falta = Math.max(0, previsto - recebido);
  const resultado = previsto - saidas;
  const pct = previsto > 0 ? Math.round((recebido / previsto) * 100) : 0;
  const atrasados = lista.filter((r) => situacao(r, relacao) === 'atrasado');

  const porForma = ['mensal', 'mensal_fixo', 'por_sessao'].map((f) => {
    const doTipo = lista.filter((r) => (r.tipo_cobranca || 'mensal') === f);
    return { forma: f, qtd: doTipo.length, total: totalEntradasDoMes(doTipo) };
  }).filter((x) => x.qtd > 0);

  // ─── Hoje / esta semana: sessões de quem paga por sessão ───────────
  function sessoesDoPeriodo() {
    if (!plano) return [];
    const hojeISO = toISO(new Date());
    if (periodo === 'diario') {
      return plano.itensDiario
        .filter((i) => i.tipo_cobranca === 'por_sessao')
        .map((i) => ({ ...i, dataISO: hojeISO, paga: pagasSemana.has(`${i.patient_id}_${hojeISO}_${i.start_time}`) }));
    }
    const ini = inicioSemana(new Date());
    return plano.itensSemanal
      .filter((i) => i.tipo_cobranca === 'por_sessao')
      .map((i) => {
        const d = new Date(ini); d.setDate(d.getDate() + i.day_of_week);
        const dataISO = toISO(d);
        return { ...i, dataISO, paga: pagasSemana.has(`${i.patient_id}_${dataISO}_${i.start_time}`) };
      })
      .sort((a, b) => (a.dataISO + a.start_time).localeCompare(b.dataISO + b.start_time));
  }

  const ehMes = periodo === 'mensal';
  const sessoes = ehMes ? [] : sessoesDoPeriodo();
  const hojeISO = toISO(new Date());
  const prevSessoes = sessoes.reduce((a, i) => a + (i.preco || 0), 0);
  const recSessoes = sessoes.filter((i) => i.paga).reduce((a, i) => a + (i.preco || 0), 0);

  return (
    <View style={u.tela}>
      <ScrollView contentContainerStyle={u.rolagem}>
        <Topo
          titulo="Entradas"
          subtitulo={ehMes
            ? 'O que entra no consultório no mês: o previsto, o que já foi recebido e o que ainda falta.'
            : 'Sessões de quem paga por sessão, e quais já foram pagas.'}
        >
          <Segmentos opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} />
        </Topo>

        {ehMes ? (
          <>
            <SeletorMes ano={ano} mes={mes} carregando={carregando} onMudar={(a, m) => { setAno(a); setMes(m); }} />

            <View style={u.numeros}>
              <Numero icone="trending-up-outline" rotulo={`Previsto em ${MESES[mes].toLowerCase()}`} valor={recebimentos ? formatarMoeda(previsto) : '…'} detalhe={`${lista.length} ${lista.length === 1 ? 'cliente' : 'clientes'}`} />
              <Numero
                icone="checkmark-circle-outline"
                rotulo="Recebido"
                valor={recebimentos ? formatarMoeda(recebido) : '…'}
                detalhe={previsto > 0 ? `${pct}% do previsto` : null}
                // Mesmo destaque do celular: verde vivo com texto quase preto.
                cor="#06301A"
                fundo={{ veu: '#2FD07A', borda: '#25B868' }}
              />
              <Numero
                icone="hourglass-outline"
                rotulo="Falta receber"
                valor={recebimentos ? formatarMoeda(falta) : '…'}
                detalhe={atrasados.length ? `${atrasados.length} em atraso · ver cobrança` : 'Nada em atraso'}
                cor={atrasados.length ? semantica.erro.tinta : null}
                fundo={atrasados.length ? semantica.erro : null}
                onPress={() => navigation.navigate('Cobranca')}
              />
              <Numero
                icone="wallet-outline"
                rotulo="Resultado do mês"
                valor={recebimentos ? formatarMoeda(resultado) : '…'}
                detalhe={`Previsto menos saídas (${formatarMoeda(saidas)})`}
                cor={resultado < 0 ? semantica.erro.tinta : salvia.funda}
                onPress={() => navigation.navigate('Pagamentos')}
              />
            </View>

            {previsto > 0 ? (
              <View style={{ gap: 6 }}>
                <Barra fracao={recebido / previsto} altura={10} />
                <Text style={u.detalhe}>{formatarMoeda(recebido)} de {formatarMoeda(previsto)} recebidos</Text>
              </View>
            ) : null}

            <View style={u.colunas}>
              <View style={u.colunaPrincipal}>
                <Painel titulo="Por cliente" subtitulo="Clique num nome para abrir a ficha." semPadding>
                  {recebimentos === null ? (
                    <Carregando texto="Juntando a agenda e as cobranças do mês…" />
                  ) : lista.length === 0 ? (
                    <Vazio icone="cash-outline" texto="Nenhuma entrada prevista para este mês. Para aparecer aqui, o cliente precisa de horário e preço da sessão na ficha." />
                  ) : (
                    <>
                      <CabecaTabela colunas={[
                        { texto: 'Cliente', flex: 3 }, { texto: 'Forma', largura: 110 },
                        { texto: 'Previsto', largura: 120, direita: true }, { texto: 'Recebido', largura: 120, direita: true },
                        { texto: 'Situação', largura: 120, direita: true },
                      ]} />
                      {lista.map((r) => (
                        <LinhaCliente key={r.patient_id} r={r} sit={situacao(r, relacao)} onPress={() => abrirCliente(r)} />
                      ))}
                      <View style={[u.linha, { borderBottomWidth: 0, backgroundColor: papel.base }]}>
                        <Text style={[u.nome, { flex: 3 }]}>Total</Text>
                        <View style={{ width: 110 }} />
                        <Text style={[u.valor, { width: 120 }]}>{formatarMoeda(previsto)}</Text>
                        <Text style={[u.valor, { width: 120, color: semantica.sucesso.tinta }]}>{formatarMoeda(recebido)}</Text>
                        <View style={{ width: 120 }} />
                      </View>
                    </>
                  )}
                </Painel>
              </View>

              <View style={u.colunaLado}>
                <Painel titulo="Últimos seis meses" subtitulo="Previsto e recebido, mês a mês.">
                  <GraficoMeses meses={historico} />
                </Painel>
                {porForma.length > 0 ? (
                  <Painel titulo="De onde vem" subtitulo="Previsto do mês por forma de cobrança.">
                    {porForma.map((x) => (
                      <View key={x.forma} style={{ gap: 6 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={u.texto}>{FORMA[x.forma]} · {x.qtd} {x.qtd === 1 ? 'cliente' : 'clientes'}</Text>
                          <Text style={u.valor}>{formatarMoeda(x.total)}</Text>
                        </View>
                        <Barra fracao={previsto ? x.total / previsto : 0} />
                      </View>
                    ))}
                  </Painel>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Botao icone="cash-outline" texto="Abrir cobrança" onPress={() => navigation.navigate('Cobranca')} />
                  <Botao icone="bar-chart-outline" texto="Relatório da clínica" onPress={() => navigation.navigate('RelatoriosGerais')} />
                </View>
              </View>
            </View>
          </>
        ) : (
          <>
            <View style={u.numeros}>
              <Numero rotulo={periodo === 'diario' ? `Previsto hoje (${DIAS_CURTO[new Date().getDay()]})` : 'Previsto esta semana'} valor={formatarMoeda(prevSessoes)} detalhe={`${sessoes.length} ${sessoes.length === 1 ? 'sessão' : 'sessões'} por sessão`} />
              <Numero rotulo={periodo === 'diario' ? 'Recebido hoje' : 'Recebido esta semana'} valor={formatarMoeda(recSessoes)} cor={semantica.sucesso.tinta} />
              <Numero rotulo="Falta receber" valor={formatarMoeda(prevSessoes - recSessoes)} />
            </View>
            <Painel titulo={periodo === 'diario' ? 'Sessões de hoje' : 'Sessões desta semana'} subtitulo="Só de quem paga por sessão. Mensalidades aparecem na visão do mês." semPadding>
              {!plano ? <Carregando /> : sessoes.length === 0 ? (
                <Vazio icone="calendar-outline" texto={periodo === 'diario' ? 'Nenhuma sessão com pagamento por sessão hoje.' : 'Nenhuma sessão com pagamento por sessão nesta semana.'} />
              ) : (
                <>
                  <CabecaTabela colunas={[
                    { texto: 'Quando', largura: 130 }, { texto: 'Cliente', flex: 3 }, { texto: 'Modalidade', largura: 150 },
                    { texto: 'Valor', largura: 110, direita: true }, { texto: 'Situação', largura: 120, direita: true },
                  ]} />
                  {sessoes.map((i, k) => {
                    const sit = i.paga ? 'recebido' : i.dataISO < hojeISO ? 'atrasado' : 'em_dia';
                    const [, mm, dd] = i.dataISO.split('-');
                    return (
                      <View key={`${i.patient_id}-${k}`} style={u.linha}>
                        <Text style={[s.celula, { width: 130 }]}>{DIAS_CURTO[i.day_of_week ?? new Date().getDay()]} {dd}/{mm} · {i.start_time}</Text>
                        <Text style={[u.nome, { flex: 3 }]} numberOfLines={1}>{i.nome}</Text>
                        <Text style={[s.celula, { width: 150 }]}>{modalidade(i.modality)}</Text>
                        <Text style={[u.valor, { width: 110 }]}>{formatarMoeda(i.preco)}</Text>
                        <View style={{ width: 120, alignItems: 'flex-end' }}><Etiqueta situacao={sit} texto={sit === 'em_dia' ? 'A receber' : undefined} /></View>
                      </View>
                    );
                  })}
                </>
              )}
            </Painel>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = estilosSemEscala({
  celula: { fontSize: 13, color: tinta.t700 },
  grafico: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 150 },
  graficoColuna: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  graficoBarras: { flex: 1, width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 3 },
  graficoBarra: { width: 12, borderTopLeftRadius: 3, borderTopRightRadius: 3, minHeight: 2 },
  graficoMes: { fontSize: 11, color: tinta.t500 },
  legenda: { flexDirection: 'row', gap: 16, marginTop: 10 },
  legendaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendaCor: { width: 10, height: 10, borderRadius: 2 },
  legendaTxt: { fontSize: 12, color: tinta.t500 },
});
