// ─── Cobrança, na versão de computador ──────────────────────────────────
//
// No celular: um calendário grande e uma lista de faixas coloridas, em que
// a cor era o único jeito de saber a situação de cada um. No computador:
//
//  • quatro números do mês: a receber, já recebido, em atraso e vencendo;
//  • a lista separada por situação (em atraso, vence hoje, a vencer,
//    recebidos), cada linha com a situação ESCRITA e botões com nome
//    ("Marcar recebido", "WhatsApp", "E-mail") em vez de ícones soltos;
//  • ao lado, um calendário pequeno, em português, com os dias de
//    vencimento: clicar num dia mostra só quem vence nele.
//
// As ações e as contas são as mesmas do celular (CobrancaScreen.js):
// marcarPagamentoRecebido/desmarcar, comprovantes do WhatsApp, lembrete
// pelo modelo de Mensagens personalizadas, sessões a cobrar de quem paga
// por sessão.
import { useState, useCallback } from 'react';
import { View, Text, ScrollView, Pressable, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import ComprovantesWhatsapp from '../components/ComprovantesWhatsapp';
import { cruzarComprovantesComRecebimentos } from '../services/comprovantes';
import {
  listarComprovantesWhatsappPendentes, confirmarComprovanteWhatsapp, ignorarComprovanteWhatsapp,
  getRecebimentosDoMes, diasDesdeSessaoEmAberto, marcarPagamentoRecebido,
  desmarcarPagamentoRecebido, formatarMoeda,
} from '../services/database';
import { mensagemDeErro } from '../services/erros';
import { montarMensagemCobranca } from '../services/mensagens';
import { abrirLinkExterno } from '../services/links';
import { supabase } from '../services/supabase';
import { useAuth } from '../contexts/AuthContext';
import { papel, tinta, salvia, semantica } from '../theme';
import {
  Topo, Painel, Numero, Etiqueta, SeletorMes, Vazio, Carregando, Botao, estilosUi as u, MESES,
} from '../web/ui';
import { estilosSemEscala } from '../web/larguraMaxima';

function diasNoMes(ano, mes) { return new Date(ano, mes + 1, 0).getDate(); }
function isoDia(ano, mes, dia) {
  return `${ano}-${String(mes + 1).padStart(2, '0')}-${String(Math.min(dia, diasNoMes(ano, mes))).padStart(2, '0')}`;
}
function telefoneWhatsapp(t) {
  const d = (t || '').replace(/\D/g, '');
  if (!d) return null;
  return d.length <= 11 ? `55${d}` : d;
}
function diasDesdeVencimento(ano, mes, dia) {
  const venc = new Date(ano, mes, Math.min(dia, diasNoMes(ano, mes)));
  const h = new Date();
  return Math.round((new Date(h.getFullYear(), h.getMonth(), h.getDate()) - venc) / 86400000);
}

// Mesma regra do celular: recebido → em dia → vence hoje → atraso → atraso longo.
function situacao(item, ano, mes) {
  if (item.recebido) return 'recebido';
  if (item.tipo_cobranca === 'por_sessao') {
    if (!item.sessoesEmAberto) return item.sessoesCobraveis ? 'recebido' : 'nada';
    const dias = diasDesdeSessaoEmAberto(item);
    if (dias == null || dias < 0) return 'em_dia';
    if (dias === 0) return 'no_dia';
    return dias <= 7 ? 'atrasado' : 'atrasado_grave';
  }
  // Mensal que cobra as sessões do mês anterior e não teve nenhuma: R$ 0,00
  // não é atraso, é nada a cobrar.
  if (!(item.valorPrevisto > 0)) return 'nada';
  if (!item.dia_pagamento) return 'em_dia';
  const dias = diasDesdeVencimento(ano, mes, item.dia_pagamento);
  if (dias < 0) return 'em_dia';
  if (dias === 0) return 'no_dia';
  return dias <= 7 ? 'atrasado' : 'atrasado_grave';
}

function valorEmJogo(item) {
  if (item.tipo_cobranca === 'por_sessao') return item.sessoesEmAberto ? item.valorEmAberto : item.valorRecebido;
  return item.valorPrevisto;
}

function vencimento(item, ano, mes) {
  if (item.tipo_cobranca === 'por_sessao') {
    if (!item.sessoesCobraveis) return 'Sem sessão no mês';
    if (!item.primeiraSessaoEmAberto) return 'Sessões quitadas';
    const [, m, d] = item.primeiraSessaoEmAberto.split('-');
    return `Desde a sessão de ${d}/${m}`;
  }
  if (!item.recebido && !(item.valorPrevisto > 0)) {
    return item.competenciaMes != null ? `Sem sessão em ${MESES[item.competenciaMes].toLowerCase()}` : 'Sem valor no mês';
  }
  if (!item.dia_pagamento) return 'Sem dia definido';
  // Paga no fim do mês das sessões e é contabilizado neste mês.
  if (item.pagoNoFimDoMes && item.competenciaMes != null) {
    return `Fim de ${MESES[item.competenciaMes].toLowerCase()}`;
  }
  const dia = Math.min(item.dia_pagamento, diasNoMes(ano, mes));
  const dias = diasDesdeVencimento(ano, mes, item.dia_pagamento);
  if (item.recebido) return `Dia ${dia}`;
  if (dias > 0) return `Dia ${dia} · há ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
  if (dias === 0) return `Hoje, dia ${dia}`;
  return `Dia ${dia} · em ${-dias} ${dias === -1 ? 'dia' : 'dias'}`;
}

function referente(item) {
  if (item.tipo_cobranca === 'por_sessao') {
    if (item.sessoesEmAberto) return `${item.sessoesEmAberto} ${item.sessoesEmAberto === 1 ? 'sessão em aberto' : 'sessões em aberto'} · por sessão`;
    if (item.sessoesPagas) return `${item.sessoesPagas} ${item.sessoesPagas === 1 ? 'sessão paga' : 'sessões pagas'} · por sessão`;
    return 'Paga por sessão';
  }
  const fixo = item.tipo_cobranca === 'mensal_fixo' ? 'Mensal fixo' : 'Mensal';
  const comp = item.competenciaMes != null ? ` · sessões de ${MESES[item.competenciaMes].toLowerCase()}` : '';
  return `${fixo}${comp}`;
}

const GRUPOS = [
  { id: 'atraso', titulo: 'Em atraso', sub: 'Venceram e ainda não foram marcados como recebidos.', inclui: ['atrasado_grave', 'atrasado'] },
  { id: 'hoje', titulo: 'Vence hoje', inclui: ['no_dia'] },
  { id: 'avencer', titulo: 'A vencer', inclui: ['em_dia'] },
  { id: 'recebidos', titulo: 'Recebidos', inclui: ['recebido'] },
  { id: 'nada', titulo: 'Sem nada a cobrar neste mês', inclui: ['nada'] },
];

const SEMANA = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function MiniCalendario({ ano, mes, marcas, selecionado, onEscolher }) {
  const primeiro = new Date(ano, mes, 1).getDay();
  const total = diasNoMes(ano, mes);
  const hoje = new Date();
  const celulas = [];
  for (let i = 0; i < primeiro; i += 1) celulas.push(null);
  for (let d = 1; d <= total; d += 1) celulas.push(d);
  return (
    <View>
      <View style={s.calLinha}>
        {SEMANA.map((l, i) => <Text key={i} style={s.calSemana}>{l}</Text>)}
      </View>
      <View style={s.calGrade}>
        {celulas.map((d, i) => {
          if (!d) return <View key={`v${i}`} style={s.calCelula} />;
          const iso = isoDia(ano, mes, d);
          const marca = marcas[iso];
          const ehHoje = d === hoje.getDate() && mes === hoje.getMonth() && ano === hoje.getFullYear();
          const sel = selecionado === iso;
          return (
            <Pressable
              key={iso}
              onPress={() => marca && onEscolher(sel ? null : iso)}
              disabled={!marca}
              accessibilityRole="button"
              accessibilityLabel={marca ? `Dia ${d}: ${marca.qtd} ${marca.qtd === 1 ? 'vencimento' : 'vencimentos'}` : `Dia ${d}`}
              style={({ hovered }) => [s.calCelula, marca && { cursor: 'pointer' }, hovered && marca && !sel && { backgroundColor: papel.veu }, sel && { backgroundColor: salvia.tinta }]}
            >
              <Text style={[s.calDia, ehHoje && { fontWeight: '700', color: salvia.funda }, sel && { color: '#FFFFFF' }]}>{d}</Text>
              {marca ? <View style={[s.calPonto, { backgroundColor: sel ? '#FFFFFF' : marca.cor }]} /> : <View style={s.calPontoVazio} />}
            </Pressable>
          );
        })}
      </View>
      <View style={s.calLegenda}>
        <View style={s.calLegendaItem}><View style={[s.calPonto, { backgroundColor: semantica.erro.tinta }]} /><Text style={s.calLegendaTxt}>com pendência</Text></View>
        <View style={s.calLegendaItem}><View style={[s.calPonto, { backgroundColor: semantica.sucesso.tinta }]} /><Text style={s.calLegendaTxt}>tudo recebido</Text></View>
      </View>
    </View>
  );
}

function Linha({ item, ano, mes, sit, atualizando, onAlternar, onSessoes, onWhatsapp, onEmail, onFicha }) {
  const porSessao = item.tipo_cobranca === 'por_sessao';
  const podeCobrar = !item.recebido && sit !== 'nada';
  return (
    <View style={[u.linha, { flexWrap: 'wrap' }]}>
      <Pressable onPress={onFicha} accessibilityRole="link" style={{ flex: 3, minWidth: 180, cursor: 'pointer' }}>
        <Text style={u.nome} numberOfLines={1}>{item.nome}</Text>
        <Text style={u.detalhe} numberOfLines={1}>{referente(item)}</Text>
      </Pressable>
      <Text style={[s.celula, { width: 190 }]} numberOfLines={1}>{vencimento(item, ano, mes)}</Text>
      <Text style={[u.valor, { width: 110 }]}>{formatarMoeda(valorEmJogo(item))}</Text>
      <View style={{ width: 118 }}><Etiqueta situacao={sit} /></View>
      <View style={s.acoes}>
        {porSessao ? (
          <Botao pequeno icone="list-outline" texto="Ver sessões" onPress={() => onSessoes(item)} />
        ) : sit === 'nada' ? null : item.recebido ? (
          <Botao pequeno icone="arrow-undo-outline" texto="Desfazer" carregando={atualizando} onPress={() => onAlternar(item)} rotulo={`Desmarcar recebido de ${item.nome}`} />
        ) : (
          <Botao pequeno principal icone="checkmark" texto="Recebido" carregando={atualizando} onPress={() => onAlternar(item)} rotulo={`Marcar recebido de ${item.nome}`} />
        )}
        {sit === 'nada' ? null : (
          <>
            <Botao pequeno icone="logo-whatsapp" texto="WhatsApp" desabilitado={!podeCobrar} onPress={() => onWhatsapp(item)} rotulo={`Lembrete por WhatsApp para ${item.nome}`} />
            <Botao pequeno icone="mail-outline" texto="E-mail" desabilitado={!podeCobrar} onPress={() => onEmail(item)} rotulo={`Lembrete por e-mail para ${item.nome}`} />
          </>
        )}
      </View>
    </View>
  );
}

export default function CobrancaScreen() {
  const navigation = useNavigation();
  const { session } = useAuth();
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth());
  const [recebimentos, setRecebimentos] = useState(null);
  const [dia, setDia] = useState(null);
  const [atualizandoId, setAtualizandoId] = useState(null);
  const [profissional, setProfissional] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [comprovantes, setComprovantes] = useState([]);
  const [comprovanteId, setComprovanteId] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [lista, pendentes] = await Promise.all([
        getRecebimentosDoMes(ano, mes),
        listarComprovantesWhatsappPendentes().catch(() => []),
      ]);
      setRecebimentos(lista);
      setComprovantes(pendentes);
    } catch (e) {
      Alert.alert('Erro ao carregar', mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }, [ano, mes]);

  useFocusEffect(useCallback(() => {
    let cancelado = false;
    supabase.from('profiles').select('nome, pix_key, template_cobranca').eq('id', session.user.id).single()
      .then(({ data }) => { if (!cancelado) setProfissional(data || null); });
    return () => { cancelado = true; };
  }, [session.user.id]));

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  async function alternar(item) {
    setAtualizandoId(item.patient_id);
    try {
      if (item.recebido) await desmarcarPagamentoRecebido(item.patient_id, ano, mes);
      else await marcarPagamentoRecebido(item.patient_id, ano, mes, item.valorPrevisto);
      await carregar();
    } catch (e) {
      Alert.alert('Erro ao atualizar', mensagemDeErro(e));
    } finally {
      setAtualizandoId(null);
    }
  }

  async function confirmarComprovante(item) {
    setComprovanteId(item.id);
    try {
      await confirmarComprovanteWhatsapp(item.id, { patientId: item.patient_id, ano, mes, valor: item.valorPrevisto });
      await carregar();
    } catch (e) {
      Alert.alert('Erro ao confirmar', mensagemDeErro(e));
    } finally {
      setComprovanteId(null);
    }
  }

  async function ignorarComprovante(item) {
    setComprovanteId(item.id);
    try {
      await ignorarComprovanteWhatsapp(item.id);
      setComprovantes((a) => a.filter((c) => c.id !== item.id));
    } catch (e) {
      Alert.alert('Erro', mensagemDeErro(e));
    } finally {
      setComprovanteId(null);
    }
  }

  function mensagem(item) {
    return montarMensagemCobranca(profissional, {
      nome: item.nome,
      valor: formatarMoeda(valorEmJogo(item)),
      diaPagamento: item.dia_pagamento ? Math.min(item.dia_pagamento, diasNoMes(ano, mes)) : '',
    });
  }

  function whatsapp(item) {
    const numero = telefoneWhatsapp(item.telefone);
    if (!numero) { Alert.alert('Sem telefone', `${item.nome} não tem telefone cadastrado na ficha.`); return; }
    abrirLinkExterno(`https://wa.me/${numero}?text=${encodeURIComponent(mensagem(item))}`, {
      titulo: 'WhatsApp não abriu', texto: 'Não foi possível abrir o WhatsApp.',
    });
  }

  function email(item) {
    if (!item.email) { Alert.alert('Sem e-mail', `${item.nome} não tem e-mail cadastrado na ficha.`); return; }
    abrirLinkExterno(`mailto:${item.email}?subject=${encodeURIComponent('Lembrete de contribuição financeira')}&body=${encodeURIComponent(mensagem(item))}`, {
      titulo: 'E-mail não abriu', texto: 'Nenhum programa de e-mail está configurado neste computador.',
    });
  }

  const lista = recebimentos || [];
  const comSituacao = lista.map((r) => ({ r, sit: situacao(r, ano, mes) }));
  const mensais = lista.filter((r) => r.tipo_cobranca !== 'por_sessao' && r.dia_pagamento && (r.recebido || r.valorPrevisto > 0));

  const marcas = {};
  mensais.forEach((r) => {
    const iso = isoDia(ano, mes, r.dia_pagamento);
    const m = marcas[iso] || { qtd: 0, pendente: false };
    m.qtd += 1;
    if (!r.recebido) m.pendente = true;
    m.cor = m.pendente ? semantica.erro.tinta : semantica.sucesso.tinta;
    marcas[iso] = m;
  });

  const filtrada = dia
    ? comSituacao.filter(({ r }) => r.tipo_cobranca !== 'por_sessao' && r.dia_pagamento && isoDia(ano, mes, r.dia_pagamento) === dia)
    : comSituacao;

  const soma = (arr) => arr.reduce((a, { r }) => a + (valorEmJogo(r) || 0), 0);
  const atrasados = comSituacao.filter(({ sit }) => sit === 'atrasado' || sit === 'atrasado_grave');
  const recebidos = comSituacao.filter(({ sit }) => sit === 'recebido');
  const proximos = comSituacao.filter(({ sit }) => sit === 'no_dia' || sit === 'em_dia');
  const aReceber = soma(atrasados) + soma(proximos);
  const comprovantesCruzados = cruzarComprovantesComRecebimentos(comprovantes, lista);

  function abrirSessoes(item) {
    navigation.navigate('DetalheCobrancaSessao', { patientId: item.patient_id, patientNome: item.nome, ano, mesIndex: mes });
  }

  return (
    <View style={u.tela}>
      <ScrollView contentContainerStyle={u.rolagem}>
        <Topo titulo="Cobrança" subtitulo="Quem já pagou, quem está para pagar e quem está em atraso. Marque o recebimento ou mande um lembrete daqui mesmo.">
          <Botao icone="create-outline" texto="Texto do lembrete" onPress={() => navigation.navigate('MensagensPersonalizadas')} />
        </Topo>
        <SeletorMes ano={ano} mes={mes} carregando={carregando && recebimentos !== null} onMudar={(a, m) => { setAno(a); setMes(m); setDia(null); }} />

        <View style={u.numeros}>
          <Numero icone="hourglass-outline" rotulo="A receber" valor={recebimentos ? formatarMoeda(aReceber) : '…'} detalhe={`${atrasados.length + proximos.length} ${atrasados.length + proximos.length === 1 ? 'cliente' : 'clientes'}`} />
          <Numero icone="checkmark-circle-outline" rotulo="Já recebido" valor={recebimentos ? formatarMoeda(soma(recebidos)) : '…'} detalhe={`${recebidos.length} ${recebidos.length === 1 ? 'cliente' : 'clientes'}`} cor={semantica.sucesso.tinta} />
          <Numero icone="alert-circle-outline" rotulo="Em atraso" valor={recebimentos ? formatarMoeda(soma(atrasados)) : '…'} detalhe={atrasados.length ? `${atrasados.length} ${atrasados.length === 1 ? 'cliente' : 'clientes'}` : 'Ninguém em atraso'} cor={atrasados.length ? semantica.erro.tinta : null} fundo={atrasados.length ? semantica.erro : null} />
        </View>

        <ComprovantesWhatsapp
          itens={comprovantesCruzados}
          nomeDoMes={MESES[mes]}
          processandoId={comprovanteId}
          onConfirmar={confirmarComprovante}
          onIgnorar={ignorarComprovante}
        />

        <View style={u.colunas}>
          <View style={u.colunaPrincipal}>
            {dia ? (
              <View style={s.filtro}>
                <Ionicons name="funnel-outline" size={14} color={salvia.funda} />
                <Text style={s.filtroTxt}>Mostrando só quem vence em {dia.split('-').reverse().slice(0, 2).join('/')}</Text>
                <Botao pequeno texto="Ver o mês inteiro" onPress={() => setDia(null)} />
              </View>
            ) : null}
            {recebimentos === null ? (
              <Painel><Carregando texto="Juntando as cobranças do mês…" /></Painel>
            ) : filtrada.length === 0 ? (
              <Painel>
                <Vazio icone="wallet-outline" texto={'Nenhuma cobrança neste mês. Para aparecer aqui, o cliente precisa ter preço e "Dia de pagamento" (ou cobrança por sessão) na ficha.'} />
              </Painel>
            ) : GRUPOS.map((g) => {
              const doGrupo = filtrada.filter(({ sit }) => g.inclui.includes(sit));
              if (!doGrupo.length) return null;
              return (
                <Painel
                  key={g.id}
                  titulo={`${g.titulo} (${doGrupo.length})`}
                  subtitulo={g.sub}
                  direita={g.id !== 'nada' ? <Text style={u.valor}>{formatarMoeda(soma(doGrupo))}</Text> : null}
                  semPadding
                >
                  {doGrupo.map(({ r, sit }) => (
                    <Linha
                      key={r.patient_id}
                      item={r}
                      ano={ano}
                      mes={mes}
                      sit={sit}
                      atualizando={atualizandoId === r.patient_id}
                      onAlternar={alternar}
                      onSessoes={abrirSessoes}
                      onWhatsapp={whatsapp}
                      onEmail={email}
                      onFicha={() => navigation.navigate('Patients', { selecionarId: r.patient_id })}
                    />
                  ))}
                </Painel>
              );
            })}
          </View>

          <View style={[u.colunaLado, { flexGrow: 0, flexBasis: 300 }]}>
            <Painel titulo={`Vencimentos de ${MESES[mes].toLowerCase()}`} subtitulo="Clique num dia marcado para ver quem vence nele.">
              <MiniCalendario ano={ano} mes={mes} marcas={marcas} selecionado={dia} onEscolher={setDia} />
            </Painel>
            <Painel titulo="Como funciona">
              <Text style={u.texto}>Quem paga por mês aparece no dia de pagamento da ficha. Quem paga por sessão é marcado sessão a sessão, em "Ver sessões".</Text>
              <Text style={u.texto}>O lembrete usa o texto de "Mensagens personalizadas", com a sua chave Pix.</Text>
              {carregando && recebimentos !== null ? <ActivityIndicator color={salvia.tinta} /> : null}
            </Painel>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const s = estilosSemEscala({
  celula: { fontSize: 13, color: tinta.t700 },
  acoes: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' },
  filtro: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, paddingHorizontal: 14,
    backgroundColor: salvia.veu, borderRadius: 10,
  },
  filtroTxt: { flex: 1, fontSize: 13, color: salvia.funda, fontWeight: '600' },
  calLinha: { flexDirection: 'row' },
  calSemana: { width: `${100 / 7}%`, textAlign: 'center', fontSize: 11, fontWeight: '600', color: tinta.t500, paddingBottom: 6 },
  calGrade: { flexDirection: 'row', flexWrap: 'wrap' },
  calCelula: { width: `${100 / 7}%`, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8, gap: 2 },
  calDia: { fontSize: 13, color: tinta.t700 },
  calPonto: { width: 6, height: 6, borderRadius: 3 },
  calPontoVazio: { width: 6, height: 6 },
  calLegenda: { flexDirection: 'row', gap: 14, marginTop: 10, flexWrap: 'wrap' },
  calLegendaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  calLegendaTxt: { fontSize: 12, color: tinta.t500 },
});
