import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Calendar } from 'react-native-calendars';
import { Ionicons } from '@expo/vector-icons';
import ComprovantesWhatsapp from '../components/ComprovantesWhatsapp';
import { cruzarComprovantesComRecebimentos } from '../services/comprovantes';
import {
  listarComprovantesWhatsappPendentes,
  confirmarComprovanteWhatsapp,
  ignorarComprovanteWhatsapp,
  getRecebimentosDoMes,
  diasDesdeSessaoEmAberto,
  marcarPagamentoRecebido,
  desmarcarPagamentoRecebido,
  formatarMoeda,
} from '../services/database';
import { mensagemDeErro } from '../services/erros';
import { montarMensagemCobranca } from '../services/mensagens';
import { abrirLinkExterno } from '../services/links';
import { supabase } from '../services/supabase';
import { useAuth } from '../contexts/AuthContext';
import MenuLateral from '../components/MenuLateral';
import CabecalhoTela from '../components/CabecalhoTela';
import { CLINICA_BUTTONS, ADMIN_BUTTONS } from '../constants/menuBotoes';

const MESES_LABEL = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

function diasNoMes(ano, mesIndex) {
  return new Date(ano, mesIndex + 1, 0).getDate();
}

function toISODia(ano, mesIndex, dia) {
  const diaClamped = Math.min(dia, diasNoMes(ano, mesIndex));
  const mm = String(mesIndex + 1).padStart(2, '0');
  const dd = String(diaClamped).padStart(2, '0');
  return `${ano}-${mm}-${dd}`;
}

// Quantos dias se passaram desde o dia de pagamento (negativo = ainda não
// chegou, 0 = é hoje, positivo = em atraso).
function diasDesdeVencimento(ano, mesIndex, diaPagamento) {
  const vencimento = new Date(ano, mesIndex, Math.min(diaPagamento, diasNoMes(ano, mesIndex)));
  const hoje = new Date();
  const hojeSemHora = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((hojeSemHora - vencimento) / 86400000);
}

// Status visual da caixa de recebimento: verde (em dia) → amarelo (vence
// hoje) → vermelho (atrasado) → vermelho forte + borda (atrasado há mais
// de 7 dias). "Recebido" sempre vence os outros estados.
function statusRecebimento(item, ano, mesIndex) {
  if (item.recebido) return 'recebido';
  // Cobrança por sessão não tem dia fixo: o vencimento é a data da sessão
  // mais antiga ainda não paga. Sem sessão em aberto, nada a cobrar.
  if (item.tipo_cobranca === 'por_sessao') {
    if (!item.sessoesEmAberto) return 'recebido';
    const dias = diasDesdeSessaoEmAberto(item);
    if (dias == null || dias < 0) return 'em_dia';
    if (dias === 0) return 'no_dia';
    if (dias <= 7) return 'atrasado';
    return 'atrasado_grave';
  }
  const diasAtraso = diasDesdeVencimento(ano, mesIndex, item.dia_pagamento);
  if (diasAtraso < 0) return 'em_dia';
  if (diasAtraso === 0) return 'no_dia';
  if (diasAtraso <= 7) return 'atrasado';
  return 'atrasado_grave';
}

const CORES_STATUS = {
  recebido:       { backgroundColor: 'rgba(30, 158, 99, 0.22)' },
  em_dia:         { backgroundColor: 'rgba(30, 158, 99, 0.08)' },
  no_dia:         { backgroundColor: 'rgba(224, 160, 48, 0.18)' },
  atrasado:       { backgroundColor: 'rgba(198, 57, 43, 0.10)' },
  atrasado_grave: { backgroundColor: 'rgba(198, 57, 43, 0.38)', borderWidth: 1, borderColor: '#7D6540' },
};

function limparTelefoneParaWhatsapp(telefone) {
  const digitos = (telefone || '').replace(/\D/g, '');
  if (!digitos) return null;
  return digitos.length <= 11 ? `55${digitos}` : digitos;
}

// Dia 31 configurado num mês sem dia 31 (abril, junho, setembro, novembro,
// fevereiro) precisa virar o último dia REAL do mês sendo cobrado — tanto
// no texto do lembrete quanto na tela — senão a mensagem cita uma data que
// não existe naquele mês.
function mensagemLembrete(item, profissional, ano, mesIndex) {
  return montarMensagemCobranca(profissional, {
    nome: item.nome,
    valor: formatarMoeda(item.valorPrevisto),
    diaPagamento: Math.min(item.dia_pagamento, diasNoMes(ano, mesIndex)),
  });
}

function Vazio({ texto }) {
  return (
    <View style={s.vazio}>
      <Ionicons name="wallet-outline" size={36} color="#A9A299" />
      <Text style={s.vazioTexto}>{texto}</Text>
    </View>
  );
}


// Uma linha só para as duas modalidades — o que muda é o que ela conta.
function descricaoLinha(item, diaEfetivo) {
  if (item.tipo_cobranca !== 'por_sessao') {
    // Dizer QUAL mês está sendo cobrado: quem recebe no começo do mês está
    // cobrando o mês anterior, e sem isso o valor parece do mês errado.
    const competencia = item.competenciaMes != null
      ? ` · sessões de ${MESES_LABEL[item.competenciaMes]}`
      : '';
    // Quem paga no fim do mês das sessões já pagou (ou devia ter pagado)
    // lá; aqui é só onde o valor é contabilizado.
    const quando = item.pagoNoFimDoMes && item.competenciaMes != null
      ? `Pago no fim de ${MESES_LABEL[item.competenciaMes].toLowerCase()}`
      : `Previsto dia ${diaEfetivo}`;
    const base = item.recebido ? 'Recebido' : quando;
    return `${base} · ${formatarMoeda(item.valorPrevisto)}${competencia}`;
  }
  if (!item.sessoesCobraveis) return 'Nenhuma sessão cobrável neste mês';
  if (!item.sessoesEmAberto) {
    const n = item.sessoesPagas;
    return `${n} ${n === 1 ? 'sessão paga' : 'sessões pagas'} · ${formatarMoeda(item.valorRecebido)}`;
  }
  const n = item.sessoesEmAberto;
  return `${n} ${n === 1 ? 'sessão em aberto' : 'sessões em aberto'} · ${formatarMoeda(item.valorEmAberto)}`;
}

function LinhaRecebimento({ item, diaEfetivo, status, onToggle, onAbrirSessoes, onWhatsapp, onEmail, atualizando }) {
  // Por sessão não tem um "recebido" único pra alternar: cada sessão é
  // quitada uma a uma, na tela de detalhe. Mesma aparência e mesmas cores
  // dos demais, ação diferente — que é o que a modalidade pede.
  const porSessao = item.tipo_cobranca === 'por_sessao';
  // Cobrar (WhatsApp/e-mail) só faz sentido enquanto a sessão/mês ainda não
  // foi marcado como recebido — depois disso, insistir seria um lembrete
  // sem propósito.
  const podeCobrar = !item.recebido;

  return (
    <View style={[s.linhaRecebimento, CORES_STATUS[status]]}>
      <TouchableOpacity
        onPress={() => (porSessao ? onAbrirSessoes(item) : onToggle(item))}
        style={s.checkBtn}
        disabled={atualizando}
      >
        {atualizando ? (
          <ActivityIndicator size="small" color="#497363" />
        ) : (
          <Ionicons
            name={porSessao ? 'receipt-outline' : item.recebido ? 'checkmark-circle' : 'ellipse-outline'}
            size={26}
            color={item.recebido ? '#44745B' : '#756E66'}
          />
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={s.linhaInfo}
        onPress={() => porSessao && onAbrirSessoes(item)}
        disabled={!porSessao}
      >
        <Text style={s.linhaNome} numberOfLines={1}>{item.nome}</Text>
        <Text style={s.linhaSub}>{descricaoLinha(item, diaEfetivo)}</Text>
      </TouchableOpacity>

      <View style={s.linhaAcoes}>
        {porSessao && (
          <Ionicons name="chevron-forward" size={16} color="#A9A299" style={{ marginRight: 2 }} />
        )}
        <TouchableOpacity
          style={[s.acaoBtn, !podeCobrar && s.acaoBtnDesabilitado]}
          onPress={() => onWhatsapp(item)}
          disabled={!podeCobrar}
        >
          <Ionicons name="logo-whatsapp" size={20} color={podeCobrar ? '#25D366' : '#A9A299'} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.acaoBtn, !podeCobrar && s.acaoBtnDesabilitado]}
          onPress={() => onEmail(item)}
          disabled={!podeCobrar}
        >
          <Ionicons name="mail-outline" size={20} color={podeCobrar ? '#497363' : '#A9A299'} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function CobrancaScreen() {
  const navigation = useNavigation();
  const { session } = useAuth();
  const hoje = new Date();
  const [refDate, setRefDate] = useState(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const [recebimentos, setRecebimentos] = useState([]);
  const [diaSelecionado, setDiaSelecionado] = useState(null);
  const [atualizandoId, setAtualizandoId] = useState(null);
  const [profissional, setProfissional] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [menuAberto, setMenuAberto] = useState(false);
  // Comprovantes lidos por OCR do WhatsApp, aguardando conferência.
  const [comprovantes, setComprovantes] = useState([]);
  const [comprovanteProcessandoId, setComprovanteProcessandoId] = useState(null);

  const ano = refDate.getFullYear();
  const mesIndex = refDate.getMonth();

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [lista, pendentes] = await Promise.all([
        getRecebimentosDoMes(ano, mesIndex),
        // Falhar aqui não pode derrubar o Recebíveis: quem não configurou
        // o WhatsApp simplesmente não tem fila nenhuma.
        listarComprovantesWhatsappPendentes().catch(() => []),
      ]);
      setRecebimentos(lista);
      setComprovantes(pendentes);
    } catch (e) {
      Alert.alert('Erro ao carregar', mensagemDeErro(e));
    } finally {
      setCarregando(false);
    }
  }, [ano, mesIndex]);

  // Chave Pix e modelo da mensagem de cobrança: relidos a cada foco. Antes
  // era só na abertura, e quem trocava a chave Pix no Perfil (ou o texto em
  // Mensagens personalizadas) e voltava para cá cobrava com a antiga.
  useFocusEffect(
    useCallback(() => {
      let cancelado = false;
      supabase
        .from('profiles')
        .select('nome, pix_key, template_cobranca')
        .eq('id', session.user.id)
        .single()
        .then(({ data }) => { if (!cancelado) setProfissional(data || null); });
      return () => { cancelado = true; };
    }, [session.user.id])
  );

  // useFocusEffect já cobre tanto a montagem inicial quanto voltar o foco
  // pra esta tela (ex: após editar um analisante) — um useEffect adicional
  // aqui rodava carregar() em dobro logo na abertura da tela, dobrando as
  // consultas ao Supabase à toa.
  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  function onMonthChange(m) {
    setRefDate(new Date(m.year, m.month - 1, 1));
    setDiaSelecionado(null);
  }

  async function alternarRecebido(item) {
    setAtualizandoId(item.patient_id);
    try {
      if (item.recebido) {
        await desmarcarPagamentoRecebido(item.patient_id, ano, mesIndex);
      } else {
        await marcarPagamentoRecebido(item.patient_id, ano, mesIndex, item.valorPrevisto);
      }
      await carregar();
    } catch (e) {
      Alert.alert('Erro ao atualizar', mensagemDeErro(e));
    } finally {
      setAtualizandoId(null);
    }
  }

  // Confirmar aqui — e não na tela do WhatsApp — é o que garante que o mês
  // marcado é o mês que está na tela. Antes usava sempre o mês corrente, e
  // comprovante de pagamento atrasado quitava o mês errado, sem avisar.
  async function confirmarComprovante(item) {
    setComprovanteProcessandoId(item.id);
    try {
      await confirmarComprovanteWhatsapp(item.id, {
        patientId: item.patient_id,
        ano,
        mes: mesIndex,
        // O valor que vale é o previsto do mês, não o que o OCR leu: o
        // comprovante serve de indício, a cobrança é a do cadastro.
        valor: item.valorPrevisto,
      });
      await carregar();
    } catch (e) {
      Alert.alert('Erro ao confirmar', mensagemDeErro(e));
    } finally {
      setComprovanteProcessandoId(null);
    }
  }

  async function ignorarComprovante(item) {
    setComprovanteProcessandoId(item.id);
    try {
      await ignorarComprovanteWhatsapp(item.id);
      setComprovantes((atual) => atual.filter((c) => c.id !== item.id));
    } catch (e) {
      Alert.alert('Erro', mensagemDeErro(e));
    } finally {
      setComprovanteProcessandoId(null);
    }
  }

  function enviarWhatsapp(item) {
    const numero = limparTelefoneParaWhatsapp(item.telefone);
    if (!numero) {
      Alert.alert('Sem telefone', `${item.nome} não tem telefone cadastrado na ficha.`);
      return;
    }
    // Sem o tratamento de falha, um aparelho sem WhatsApp respondia a este
    // botão com nada: nem abria, nem avisava.
    abrirLinkExterno(
      `https://wa.me/${numero}?text=${encodeURIComponent(mensagemLembrete(item, profissional, ano, mesIndex))}`,
      {
        titulo: 'WhatsApp não abriu',
        texto: 'Não foi possível abrir o WhatsApp neste aparelho. Confira se ele está instalado.',
      }
    );
  }

  function enviarEmail(item) {
    if (!item.email) {
      Alert.alert('Sem e-mail', `${item.nome} não tem e-mail cadastrado na ficha.`);
      return;
    }
    const assunto = encodeURIComponent('Lembrete de contribuição financeira');
    const corpo = encodeURIComponent(mensagemLembrete(item, profissional, ano, mesIndex));
    abrirLinkExterno(`mailto:${item.email}?subject=${assunto}&body=${corpo}`, {
      titulo: 'E-mail não abriu',
      texto: 'Nenhum aplicativo de e-mail está configurado neste aparelho.',
    });
  }

  // Cobrança "por sessão" não tem dia_pagamento — confirmada sessão a
  // sessão no Detalhe do Compromisso — então entra num resumo à parte,
  // sem toggle manual nem marcação no calendário.
  const recebimentosMensal = recebimentos.filter((r) => r.tipo_cobranca !== 'por_sessao');

  // ── Marcações do calendário: um ponto por dia com recebimento previsto ──
  const markedDates = {};
  recebimentosMensal.forEach((r) => {
    const iso = toISODia(ano, mesIndex, r.dia_pagamento);
    const jaPendente = markedDates[iso]?.dotColor === '#7D6540';
    markedDates[iso] = {
      marked: true,
      dotColor: (jaPendente || !r.recebido) ? '#7D6540' : '#44745B',
    };
  });
  if (diaSelecionado) {
    markedDates[diaSelecionado] = {
      ...(markedDates[diaSelecionado] || {}),
      selected: true,
      selectedColor: '#497363',
    };
  }

  // ── Alerta de hoje ──
  const ehMesAtual = ano === hoje.getFullYear() && mesIndex === hoje.getMonth();
  const recebimentosHoje = ehMesAtual
    ? recebimentosMensal.filter((r) => Math.min(r.dia_pagamento, diasNoMes(ano, mesIndex)) === hoje.getDate())
    : [];
  const pendentesHoje = recebimentosHoje.filter((r) => !r.recebido);

  // Cruza cada comprovante com a linha do mês que está sendo visto: quem
  // é, quanto foi lido, quanto era previsto, e se aquele mês já foi quitado.
  const comprovantesCruzados = cruzarComprovantesComRecebimentos(comprovantes, recebimentos);

  // Uma lista só. O filtro por dia continua valendo apenas pra cobrança
  // mensal (é ela que tem dia no calendário); ver o mês inteiro mostra as
  // duas modalidades juntas, ordenadas por nome.
  const listaDoDia = diaSelecionado
    ? recebimentosMensal.filter((r) => toISODia(ano, mesIndex, r.dia_pagamento) === diaSelecionado)
    : recebimentos;

  const tituloLista = diaSelecionado
    ? `Recebimentos em ${diaSelecionado.split('-').reverse().join('/')}`
    : `Recebimentos previstos em ${MESES_LABEL[mesIndex]}`;

  return (
    <SafeAreaView style={s.container} edges={['bottom']}>
      <CabecalhoTela
        titulo="Cobrança"
        onVoltar={() => navigation.goBack()}
        acoes={(
          <TouchableOpacity onPress={() => setMenuAberto(true)} style={{ padding: 6 }}>
            <Ionicons name="menu-outline" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        )}
      />
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        {pendentesHoje.length > 0 && (
          <View style={s.alerta}>
            <Ionicons name="alert-circle" size={20} color="#7D6540" />
            <Text style={s.alertaTexto}>
              Hoje (dia {hoje.getDate()}) há {pendentesHoje.length === 1 ? 'recebimento previsto' : `${pendentesHoje.length} recebimentos previstos`} de{' '}
              {pendentesHoje.map((r) => r.nome).join(', ')}.
            </Text>
          </View>
        )}

        <ComprovantesWhatsapp
          itens={comprovantesCruzados}
          nomeDoMes={MESES_LABEL[mesIndex]}
          processandoId={comprovanteProcessandoId}
          onConfirmar={confirmarComprovante}
          onIgnorar={ignorarComprovante}
        />

        <View style={s.calendarioCard}>
          <Calendar
            current={toISODia(ano, mesIndex, 1)}
            onMonthChange={onMonthChange}
            enableSwipeMonths
            onDayPress={(day) => setDiaSelecionado(
              day.dateString === diaSelecionado ? null : day.dateString
            )}
            markedDates={markedDates}
            theme={{
              todayTextColor: '#497363',
              arrowColor: '#497363',
              selectedDayBackgroundColor: '#497363',
              dotColor: '#7D6540',
            }}
          />
        </View>

        <View style={s.secao}>
          <View style={s.secaoTituloRow}>
            <Text style={s.secaoTitulo}>{tituloLista}</Text>
            {diaSelecionado && (
              <TouchableOpacity onPress={() => setDiaSelecionado(null)}>
                <Text style={s.limparFiltro}>Ver mês inteiro</Text>
              </TouchableOpacity>
            )}
          </View>

          {carregando ? (
            <View style={s.carregandoWrap}>
              <ActivityIndicator size="large" color="#497363" />
            </View>
          ) : listaDoDia.length === 0 ? (
            <Vazio
              texto={
                diaSelecionado
                  ? 'Nenhum recebimento previsto neste dia.'
                  : 'Nenhum analisante com dia de pagamento definido.\nAdicione o "Dia de pagamento" na ficha de cada analisante.'
              }
            />
          ) : (
            listaDoDia.map((item) => (
              <LinhaRecebimento
                key={item.patient_id}
                item={item}
                diaEfetivo={Math.min(item.dia_pagamento, diasNoMes(ano, mesIndex))}
                status={statusRecebimento(item, ano, mesIndex)}
                onToggle={alternarRecebido}
                onAbrirSessoes={(i) => navigation.navigate('DetalheCobrancaSessao', {
                  patientId: i.patient_id, patientNome: i.nome, ano, mesIndex,
                })}
                onWhatsapp={enviarWhatsapp}
                onEmail={enviarEmail}
                atualizando={atualizandoId === item.patient_id}
              />
            ))
          )}
        </View>

      </ScrollView>

      <MenuLateral
        visible={menuAberto}
        onClose={() => setMenuAberto(false)}
        navigation={navigation}
        clinicaButtons={CLINICA_BUTTONS}
        adminButtons={ADMIN_BUTTONS}
        contextual={{
          titulo: 'Recebíveis',
          itens: [
            { icon: 'today-outline', label: 'Ir para o mês atual', onPress: () => setRefDate(new Date(hoje.getFullYear(), hoje.getMonth(), 1)) },
          ],
        }}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7F5F0' },
  scroll: { padding: 16, paddingBottom: 32, gap: 16 },

  alerta: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#F2E9DC',
    borderRadius: 14,
    padding: 14,
    borderLeftWidth: 3,
    borderLeftColor: '#7D6540',
  },
  alertaTexto: { flex: 1, fontSize: 13, color: '#6B5A3A', lineHeight: 18 },

  calendarioCard: {
    backgroundColor: '#FDFCFA',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EAE5DC',
    overflow: 'hidden',
  },

  secao: {
    backgroundColor: '#FDFCFA',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EAE5DC',
  },
  secaoTituloRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  secaoTitulo: {
    fontSize: 12,
    fontWeight: '500',
    color: '#8C857B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  limparFiltro: { fontSize: 12, fontWeight: '500', color: '#497363', lineHeight: 17 },

  linha: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#EAE5DC',
    gap: 10,
  },
  linhaRecebimento: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    marginBottom: 8,
    gap: 10,
  },
  checkBtn: { padding: 2 },
  linhaInfo: { flex: 1 },
  linhaNome: { fontSize: 14, fontWeight: '500', color: '#302C28', lineHeight: 20 },
  linhaSub: { fontSize: 12, color: '#8C857B', marginTop: 2, lineHeight: 17 },
  linhaAcoes: { flexDirection: 'row', gap: 4 },
  acaoBtn: {
    width: 34, height: 34, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#F7F5F0',
  },
  acaoBtnDesabilitado: { opacity: 0.4 },

  vazio: { alignItems: 'center', paddingVertical: 24, gap: 10 },
  vazioTexto: { fontSize: 13, color: '#8C857B', textAlign: 'center', lineHeight: 19 },
  carregandoWrap: { alignItems: 'center', paddingVertical: 24 },
});
