// ─── Fiscal, na versão de computador ────────────────────────────────────
//
// No celular cada cliente ocupava um bloco com quatro botões, e "Recebido"
// e "Aguardando" se distinguiam só por uma linha cinza. No computador é
// uma tabela de uma linha por cliente:
//
//   Cliente · Situação do mês · Emitir como (Recibo | Nota) · Envio
//   automático (diz se está ligado e com que frequência) · Emitir
//
// com uma explicação curta de cada coisa e um aviso quando falta o e-mail
// do contador. As ações são as do celular (FiscalScreen.js).
import { useState, useCallback } from 'react';
import { View, Text, ScrollView, Pressable, Alert } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getRecebimentosDoMes, salvarConfiguracaoFiscal, formatarMoeda, valorEntradaDoMes } from '../services/database';
import { EH_COFRE } from '../cofre/ehCofre';
import { emitirParaPaciente, composePeriodoMensal, MESES_LABEL } from '../services/fiscalEmissao';
import { supabase } from '../services/supabase';
import { useAuth } from '../contexts/AuthContext';
import { mensagemDeErro } from '../services/erros';
import { assinaturaEstaAtiva, MENSAGEM_ASSINATURA_INATIVA } from '../services/assinatura';
import { papel, tinta, salvia, semantica } from '../theme';
import {
  Topo, Painel, Numero, Etiqueta, SeletorMes, Vazio, Carregando, Botao, Segmentos, CabecaTabela,
  estilosUi as u,
} from '../web/ui';
import { estilosSemEscala } from '../web/larguraMaxima';

const FREQUENCIA = { sessao: 'cada sessão', semanal: '1x por semana', mensal: '1x por mês' };
const TIPOS = [{ valor: 'recibo', label: 'Recibo' }, { valor: 'nota', label: 'Nota' }];

export default function FiscalScreen() {
  const { session } = useAuth();
  const navigation = useNavigation();
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth());
  const [recebimentos, setRecebimentos] = useState(null);
  const [user, setUser] = useState(null);
  const [emitindo, setEmitindo] = useState(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    const [r, p] = await Promise.allSettled([
      getRecebimentosDoMes(ano, mes),
      supabase.from('profiles').select('*').eq('id', session.user.id).single(),
    ]);
    if (r.status === 'fulfilled') setRecebimentos(r.value);
    else { setRecebimentos((x) => x || []); Alert.alert('Erro ao carregar', mensagemDeErro(r.reason)); }
    if (p.status === 'fulfilled') setUser(p.value.data || null);
    setCarregando(false);
  }, [ano, mes, session.user.id]);

  useFocusEffect(useCallback(() => { carregar(); }, [carregar]));

  async function mudarTipo(item, tipo) {
    if (tipo === item.tipo_emissao_fiscal) return;
    setRecebimentos((prev) => prev.map((r) => (r.patient_id === item.patient_id ? { ...r, tipo_emissao_fiscal: tipo } : r)));
    try {
      await salvarConfiguracaoFiscal(item.patient_id, { tipo_emissao_fiscal: tipo });
    } catch (e) {
      Alert.alert('Erro ao salvar', mensagemDeErro(e));
      carregar();
    }
  }

  async function emitir(item) {
    if (!user) return;
    if (!(await assinaturaEstaAtiva())) { Alert.alert('Assinatura inativa', MENSAGEM_ASSINATURA_INATIVA); return; }
    setEmitindo(item.patient_id);
    try {
      const periodo = composePeriodoMensal(MESES_LABEL[mes], ano);
      const data = await emitirParaPaciente(item.tipo_emissao_fiscal, {
        profissional: user, paciente: item, valor: item.valorPrevisto, periodo,
      });
      if (data?.cofre) {
        // Dr.Sig Cofre: o recibo foi salvo em PDF / o texto da nota copiado.
        if (data.tipo === 'nota') Alert.alert('Texto copiado', 'O resumo para o contador emitir a nota foi copiado. Cole (Ctrl+V) no seu e-mail ou WhatsApp e envie ao contador.');
        else if (data.salvoEm) Alert.alert('Recibo salvo', `O recibo em PDF foi salvo em:\n${data.salvoEm}\n\nEnvie a ${item.nome} pelo seu e-mail ou WhatsApp.`);
      } else if (item.tipo_emissao_fiscal === 'nota') {
        Alert.alert('Nota solicitada', `Resumo enviado para ${user.contador_email}, que vai emitir a nota fiscal e enviá-la a ${item.nome}.`);
      } else {
        const destinos = [data?.destinos?.paciente, data?.destinos?.contador].filter(Boolean);
        if (destinos.length === 0) Alert.alert('Nada enviado', 'Nenhum e-mail foi enviado. Confira os e-mails do cliente e do contador.');
        else Alert.alert('Recibo enviado', `Enviado para: ${destinos.join(' e ')}.`);
      }
    } catch (e) {
      Alert.alert('Erro ao enviar', e?.message || 'Tente novamente.');
    } finally {
      setEmitindo(null);
    }
  }

  const lista = recebimentos || [];
  const recibos = lista.filter((r) => (r.tipo_emissao_fiscal || 'recibo') === 'recibo').length;
  const notas = lista.length - recibos;
  const automaticos = lista.filter((r) => r.fiscal_frequencia_automatica).length;
  const prontos = lista.filter((r) => r.recebido).length;
  const semContador = user && !user.contador_email && notas > 0;

  return (
    <View style={u.tela}>
      <ScrollView contentContainerStyle={u.rolagem}>
        <Topo titulo="Fiscal" subtitulo="Recibos e notas fiscais do mês, cliente a cliente.">
          <Botao icone="person-outline" texto="Dados do contador" onPress={() => navigation.navigate('UserProfile')} />
        </Topo>
        <SeletorMes ano={ano} mes={mes} carregando={carregando && recebimentos !== null} onMudar={(a, m) => { setAno(a); setMes(m); }} />

        <View style={u.numeros}>
          <Numero icone="checkmark-done-outline" rotulo="Prontos para emitir" valor={recebimentos ? String(prontos) : '…'} detalhe="Pagamento do mês já recebido" cor={salvia.funda} />
          <Numero icone="document-outline" rotulo="Recibo" valor={recebimentos ? String(recibos) : '…'} detalhe={EH_COFRE ? 'PDF salvo no computador' : 'Vai direto ao cliente'} />
          <Numero icone="business-outline" rotulo="Nota fiscal" valor={recebimentos ? String(notas) : '…'} detalhe="O contador emite" />
          {EH_COFRE ? null : <Numero icone="repeat-outline" rotulo="Envio automático" valor={recebimentos ? String(automaticos) : '…'} detalhe="Clientes com envio ligado" />}
        </View>

        {semContador && !EH_COFRE ? (
          <View style={s.aviso}>
            <Ionicons name="alert-circle-outline" size={18} color={semantica.atencao.tinta} />
            <Text style={s.avisoTxt}>Há clientes com nota fiscal, mas o e-mail do contador não está cadastrado. Sem ele a nota não tem para onde ir.</Text>
            <Botao pequeno texto="Cadastrar em Meu perfil" onPress={() => navigation.navigate('UserProfile')} />
          </View>
        ) : null}

        <Painel titulo="Recibos e notas por cliente" subtitulo={'"Emitir" fica liberado quando o pagamento do mês é marcado como recebido (em Cobrança).'} semPadding>
          {recebimentos === null ? <Carregando /> : lista.length === 0 ? (
            <Vazio icone="document-text-outline" texto="Nenhum cliente com cobrança definida para este mês." />
          ) : (
            <>
              <CabecaTabela colunas={[
                { texto: 'Cliente', flex: 3 }, { texto: 'Situação do mês', largura: 150 },
                { texto: 'Emitir como', largura: 160 }, ...(EH_COFRE ? [] : [{ texto: 'Envio automático', largura: 214 }]), { texto: '', largura: 110 },
              ]} />
              {lista.map((r) => {
                const freq = r.fiscal_frequencia_automatica;
                const valorMes = valorEntradaDoMes(r);
                const forma = r.tipo_cobranca === 'por_sessao' ? 'por sessão' : 'mensal';
                return (
                  <View key={r.patient_id} style={u.linha}>
                    <View style={{ flex: 3, minWidth: 0 }}>
                      <Text style={u.nome} numberOfLines={1}>{r.nome}</Text>
                      <Text style={u.detalhe}>{valorMes > 0 ? `${formatarMoeda(valorMes)} no mês` : 'Nada a cobrar neste mês'} · {forma}</Text>
                    </View>
                    <View style={{ width: 150 }}>
                      {r.recebido ? <Etiqueta situacao="recebido" texto="Recebido" />
                        : valorMes > 0 ? <Etiqueta situacao="em_dia" texto="Aguardando" />
                          : <Etiqueta situacao="nada" texto="Sem valor" />}
                    </View>
                    <View style={{ width: 160 }}>
                      <Segmentos opcoes={TIPOS} valor={r.tipo_emissao_fiscal || 'recibo'} onChange={(t) => mudarTipo(r, t)} />
                    </View>
                    {EH_COFRE ? null : (
                    <Pressable
                      onPress={() => navigation.navigate('ConfiguracaoFiscalAutomatica', { patientId: r.patient_id, patientNome: r.nome })}
                      accessibilityRole="button"
                      accessibilityLabel={`Envio automático de ${r.nome}`}
                      style={({ hovered }) => [s.auto, freq && s.autoLigado, hovered && { borderColor: salvia.tinta }]}
                    >
                      <Ionicons name={freq ? 'checkmark-circle' : 'ellipse-outline'} size={15} color={freq ? salvia.tinta : tinta.t400} />
                      <Text style={[s.autoTxt, freq && { color: salvia.funda }]} numberOfLines={1}>
                        {freq ? `Ligado · ${FREQUENCIA[freq] || freq}` : 'Desligado'}
                      </Text>
                      <Ionicons name="chevron-forward" size={13} color={tinta.t400} />
                    </Pressable>
                    )}
                    <View style={{ width: 110, alignItems: 'flex-end' }}>
                      <Botao
                        pequeno
                        principal={r.recebido}
                        icone={EH_COFRE ? 'download-outline' : 'send-outline'}
                        texto={EH_COFRE ? (r.tipo_emissao_fiscal === 'nota' ? 'Copiar' : 'Salvar PDF') : 'Emitir'}
                        desabilitado={!r.recebido}
                        carregando={emitindo === r.patient_id}
                        onPress={() => emitir(r)}
                        rotulo={r.recebido ? `Emitir ${r.tipo_emissao_fiscal === 'nota' ? 'nota' : 'recibo'} de ${r.nome}` : 'Aguardando o pagamento ser marcado como recebido'}
                      />
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </Painel>

        <View style={u.colunas}>
          <Painel titulo="Recibo" style={{ flex: 1, minWidth: 280 }}>
            <Text style={u.texto}>{EH_COFRE
              ? 'O Dr.Sig gera o recibo em PDF e você escolhe onde salvar. Depois é só enviar ao cliente pelo seu e-mail ou WhatsApp: nada sai daqui sozinho.'
              : 'O Dr.Sig gera o recibo e manda por e-mail direto ao cliente, com cópia ao contador.'}</Text>
          </Painel>
          <Painel titulo="Nota fiscal" style={{ flex: 1, minWidth: 280 }}>
            <Text style={u.texto}>
              {EH_COFRE
                ? 'O resumo para o contador é copiado. Cole no seu e-mail ou WhatsApp e envie a ele, que emite a nota e a envia ao cliente.'
                : `Vai só um resumo ao contador${user?.contador_email ? ` (${user.contador_email})` : ''}, que emite a nota e a envia ao cliente.`}
            </Text>
          </Painel>
          {EH_COFRE ? null : (
          <Painel titulo="Envio automático" style={{ flex: 1, minWidth: 280 }}>
            <Text style={u.texto}>Com ele ligado, o recibo ou a nota sai sozinho na frequência escolhida (a cada sessão, por semana ou por mês), sem precisar vir aqui.</Text>
          </Painel>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const s = estilosSemEscala({
  aviso: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 10,
    backgroundColor: semantica.atencao.veu, borderWidth: 1, borderColor: semantica.atencao.borda, flexWrap: 'wrap',
  },
  avisoTxt: { flex: 1, minWidth: 240, fontSize: 13, color: semantica.atencao.tinta, lineHeight: 19 },
  auto: {
    width: 214, flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 10,
    borderRadius: 8, borderWidth: 1, borderColor: papel.linhaForte, backgroundColor: papel.puro, cursor: 'pointer',
  },
  autoLigado: { backgroundColor: salvia.veu, borderColor: salvia.suave },
  autoTxt: { flex: 1, fontSize: 12, fontWeight: '600', color: tinta.t700 },
});
