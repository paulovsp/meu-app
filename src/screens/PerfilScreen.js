import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  TextInput, Alert, ActivityIndicator, Image, Switch, Modal,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import CabecalhoTela from '../components/CabecalhoTela';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  getRecebimentosDoMes, getPrecoMedioSessao,
  getContagemAnalisantesESupervisionandos, getContagemSessoesSemRelato, getResumoHorariosSemanais,
  filtrarRecebimentosMensais, calcularStatusGeralRecebimentos, getGanhosMensaisEstimados,
} from '../services/database';
import { getResumoAgendaHoje } from '../services/agendaResumo';
import { compartilharTexto } from '../services/compartilhar';
import { supabase } from '../services/supabase';
import { useAuth } from '../contexts/AuthContext';
import {
  validarCPF, dataBRParaISO, dataISOParaBR, mascararDataBR, interpretarDataDigitada,
} from '../services/validacao';
import TelefoneInput from '../components/TelefoneInput';
import { getResumoIndicacoes, convite, MAXIMO_INDICADOS } from '../services/indicacoes';
import Guia from '../components/Guia';
import {
  PASSOS_DEMONSTRACAO, PASSOS_PRIMEIRO_USO,
  GUIA_DEMONSTRACAO, GUIA_PRIMEIRO_USO,
} from '../services/guia';
import { ehSessaoDeDemonstracao } from '../services/demonstracao';
import { mensagemDeErro } from '../services/erros';
import { getStatusAssinatura, reenviarInstrucoesDePlano, cancelarAssinatura } from '../services/assinatura';
import { temArquivo } from '../services/versao';
import Constants from 'expo-constants';
import { enviarFotoPerfil, enviarFotoCapa } from '../services/avatar';
import { exportarDadosUsuario } from '../services/exportacaoDados';
import { EH_COFRE } from '../cofre/ehCofre';
import {
  formatarSaldoBRL, chamarRenovarCreditos, PLANOS_CREDITO_MENSAL_BRL, PLANO_LABEL,
} from '../services/creditosIA';
import { excluirConta, alterarEmailLogin, alterarSenha } from '../services/conta';
import SeletorCidadeEstado from '../components/SeletorCidadeEstado';
import EnderecoPorCep from '../components/EnderecoPorCep';
import {
  diagnosticoDeNotificacoes, pedirPermissaoDeNotificacao,
  abrirConfiguracoesDeNotificacao,
} from '../services/notificacoes';
import { registrarPushToken } from '../services/pushToken';
import {
  biometriaDisponivelNoAparelho, loginBiometricoEstaAtivo,
  ativarLoginBiometrico, desativarLoginBiometrico,
} from '../services/biometria';

// "Ganhos do mês" só faz sentido em números inteiros aqui (sem casas
// decimais) — e usa Math.round em vez de truncar as casas via toLocaleString
// direto, senão R$ 10,99 viraria R$ 10 (errado) em vez de R$ 11.
function formatarMoedaInteira(valor) {
  return Math.round(valor || 0).toLocaleString('pt-BR', {
    style: 'currency', currency: 'BRL', maximumFractionDigits: 0,
  });
}

/**
 * O estado da assinatura, dito em português.
 *
 * Deliberadamente sem preço, sem link de pagamento e sem instrução de
 * compra: a política do Google Play proíbe isso nas telas do app. Dizer em
 * que situação a conta está NÃO é instrução de pagamento — é informação de
 * conta, e é justamente o que faltava. O caminho para pagar continua sendo
 * o e-mail, e o botão aqui só faz esse e-mail chegar de novo.
 */
function CartaoDoPlano({ assinatura, reenviando, onPedirInstrucoes, cancelando, onCancelar }) {
  if (!assinatura) {
    return (
      <View style={st.planoBox}>
        <ActivityIndicator color="#497363" />
      </View>
    );
  }

  const { situacao, planoLabel, expiraEm, diasRestantes, cortesia, email, renovaSozinho } = assinatura;

  const ATIVO = { fundo: '#E2EFE8', borda: '#CBE0D3', tinta: '#44745B' };
  const AVISO = { fundo: '#F2E9DC', borda: '#E3D5BC', tinta: '#7D6540' };
  const PARADO = { fundo: '#F1E4E3', borda: '#E3C9C7', tinta: '#975451' };
  const NEUTRO = { fundo: '#F1EDE5', borda: '#EAE5DC', tinta: '#756E66' };

  const emDias = (n) => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`);

  const mapa = {
    ativa: {
      cor: ATIVO,
      titulo: cortesia ? 'Acesso liberado' : `Plano ${planoLabel || 'ativo'}`,
      // "Renova" e "termina" não são a mesma frase com palavras
      // diferentes: uma diz que não há nada a fazer, a outra diz que há.
      texto: !expiraEm
        ? 'Tudo liberado.'
        : renovaSozinho
          ? `Tudo liberado. Renova ${emDias(diasRestantes)}, em ${dataISOParaBR(expiraEm.slice(0, 10))}.`
          : `Tudo liberado até ${dataISOParaBR(expiraEm.slice(0, 10))} — ${emDias(diasRestantes)}. `
            + 'Não há cobrança automática: para seguir depois dessa data, escolha um plano.',
    },
    // A data que se aproxima quer dizer coisas opostas dependendo de haver
    // ou não cobrança recorrente:
    //
    //   • com cartão recorrente, não é motivo de ação nenhuma — dizer
    //     "vence" assusta quem não precisa fazer nada;
    //   • sem cartão (cortesia, ou acesso concedido à mão), é o dia em que
    //     o app fecha. Dizer "renova" aqui é a pior das duas mentiras: a
    //     pessoa descobre que perdeu o acesso ao tentar usar.
    //
    // Por isso quem decide não é o status, é `renovaSozinho` — ter ou não
    // uma assinatura viva no Mercado Pago.
    vencendo: renovaSozinho ? {
      cor: ATIVO,
      titulo: `Renova ${emDias(diasRestantes)}`,
      texto: expiraEm
        ? `Seu plano ${(planoLabel || '').toLowerCase()} renova sozinho em ${dataISOParaBR(expiraEm.slice(0, 10))}, no cartão cadastrado. Se preferir não continuar, cancele antes disso — o acesso vale até o fim do período já pago.`
        : 'Seu plano renova sozinho, no cartão cadastrado.',
    } : {
      cor: AVISO,
      titulo: `Seu acesso termina ${emDias(diasRestantes)}`,
      texto: (expiraEm
        ? `Em ${dataISOParaBR(expiraEm.slice(0, 10))} o app deixa de permitir novos registros, sessões e cadastros. `
        : 'Depois disso o app deixa de permitir novos registros, sessões e cadastros. ')
        + 'O que já está salvo continua seu, e a exportação dos dados continua liberada. '
        + 'Para continuar usando, escolha um plano — o botão abaixo manda o link por e-mail.',
    },
    inadimplente: {
      cor: AVISO,
      titulo: 'Pagamento não confirmado',
      texto: 'Ainda não recebemos a confirmação da última cobrança. O acesso segue por alguns dias enquanto isso se resolve.',
    },
    cancelada: {
      cor: AVISO,
      titulo: 'Plano cancelado',
      texto: expiraEm
        ? `Sem renovação automática. O acesso vale até ${dataISOParaBR(expiraEm.slice(0, 10))}.`
        : 'Sem renovação automática.',
    },
    expirada: {
      cor: PARADO,
      titulo: 'Seu plano venceu',
      texto: 'Criar sessões, registros e cadastros está bloqueado. Nada foi apagado: tudo que você já registrou continua aqui, e você pode exportar seus dados quando quiser.',
    },
    nenhuma: {
      cor: PARADO,
      titulo: 'Nenhum plano ativo',
      texto: 'Você pode navegar e ver o que já existe, mas criar sessões, registros e cadastros está bloqueado até escolher um plano.',
    },
    indefinida: {
      cor: NEUTRO,
      titulo: 'Não deu para conferir agora',
      texto: 'Sem conexão com o servidor. Isso não afeta seu acesso — é só esta consulta.',
    },
  };

  const info = mapa[situacao] || mapa.indefinida;
  // 'vencendo' saiu daqui: plano pago renova sozinho, não há link a
  // pedir. Só a cortesia, que acaba de verdade, ainda precisa.
  // Quem esta prestes a perder o acesso e NAO tem cobranca recorrente
  // precisa do link: e a unica saida dentro do app. Quem renova sozinho
  // nao tem o que pedir.
  const precisaDoLink = situacao === 'nenhuma' || situacao === 'expirada'
    || (situacao === 'vencendo' && !renovaSozinho);

  // Onde se cancela. Até agora não existia: a única coisa parecida no
  // perfil era "Excluir conta", que apaga tudo — quem só queria parar de
  // pagar tinha que escolher entre continuar pagando e destruir o próprio
  // arquivo clínico. E a tela de pagamento promete, com essas palavras,
  // "cancele quando quiser, pelo app".
  //
  // Cortesia fica de fora porque não há o que cancelar, e 'cancelada'
  // também: já está feito, e o acesso corre até a data que o cartão do
  // topo mostra.
  // So aparece se houver o que cancelar de verdade: sem assinatura viva no
  // Mercado Pago, o botao levaria a um erro ("nao ha assinatura ativa nesta
  // conta") — pior do que nao existir.
  const podeCancelar = renovaSozinho
    && (situacao === 'ativa' || situacao === 'vencendo' || situacao === 'inadimplente');

  return (
    <View style={[st.planoBox, { backgroundColor: info.cor.fundo, borderColor: info.cor.borda }]}>
      <Text style={[st.planoTitulo, { color: info.cor.tinta }]}>{info.titulo}</Text>
      {assinatura.versaoLabel && situacao !== 'nenhuma' ? (
        <Text style={st.planoTexto}>Versão: {assinatura.versaoLabel}</Text>
      ) : null}
      <Text style={st.planoTexto}>{info.texto}</Text>

      {precisaDoLink && (
        <>
          <TouchableOpacity
            style={[st.planoBtn, reenviando && { opacity: 0.7 }]}
            onPress={onPedirInstrucoes}
            disabled={reenviando}
          >
            {reenviando
              ? <ActivityIndicator size="small" color="#FFFFFF" />
              : <Text style={st.planoBtnTexto}>Receber o link por e-mail</Text>}
          </TouchableOpacity>
          {!!email && (
            <Text style={st.planoRodape}>Vai para {email}.</Text>
          )}
        </>
      )}

      {podeCancelar && (
        <TouchableOpacity
          style={[st.planoBtnSecundario, cancelando && { opacity: 0.7 }]}
          onPress={onCancelar}
          disabled={cancelando}
        >
          {cancelando
            ? <ActivityIndicator size="small" color="#8C5A52" />
            : <Text style={st.planoBtnSecundarioTexto}>Cancelar assinatura</Text>}
        </TouchableOpacity>
      )}
    </View>
  );
}

export default function PerfilScreen({ navigation }) {
  const { session, sairLocalmente } = useAuth();
  const [user, setUser] = useState(null);
  const [carregando, setCarregando] = useState(true);
  // Situação da assinatura — o app nunca mostrou isso em lugar nenhum.
  const [assinatura, setAssinatura] = useState(null);
  const [reenviando, setReenviando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [indicacoes, setIndicacoes] = useState(null);
  const [guiaAberto, setGuiaAberto] = useState(false);
  // Estado real das notificações no sistema. Sem isto, os interruptores
  // abaixo prometiam avisos que o Android podia estar descartando.
  const [notifSistema, setNotifSistema] = useState(null);
  const [estatisticas, setEstatisticas] = useState({
    precoMedio: 0, totalAnalisantes: 0, totalSupervisionandos: 0, sessoesSemRelato: 0,
    analisantesAtivos: 0, supervisionandosAtivos: 0, ganhosMes: 0,
    pagamentosRecebidos: 0, pagamentosTotal: 0, pagamentosStatusCor: 'verde',
    horariosOcupados: 0, horariosTotal: 0, sessoesHoje: 0,
  });
  const [editando, setEditando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [bioSuportada, setBioSuportada] = useState(false);
  const [bioAtiva, setBioAtiva] = useState(false);
  const [bioProcessando, setBioProcessando] = useState(false);
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [enviandoCapa, setEnviandoCapa] = useState(false);
  // Um objeto em vez de um useState por interruptor: com três canais são
  // dez preferências, e a matriz passou a ser desenhada a partir de
  // LINHAS_NOTIF em vez de doze blocos de JSX quase iguais.
  const [notif, setNotif] = useState(PADRAO_NOTIF);
  const [notifSalvando, setNotifSalvando] = useState(null);
  const [exportando, setExportando] = useState(false);
  const [excluindoConta, setExcluindoConta] = useState(false);
  const [pedindoRecarga, setPedindoRecarga] = useState(false);
  const [modalSenhaVisivel, setModalSenhaVisivel] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarNovaSenha, setConfirmarNovaSenha] = useState('');
  const [trocandoSenha, setTrocandoSenha] = useState(false);

  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  // Guarda o que veio do banco: é o que decide se o campo de CPF aparece.
  const [cpfSalvo, setCpfSalvo] = useState('');
  // Contas criadas antes de o CPF ser obrigatório ficaram sem ele; essas
  // podem preenchê-lo uma vez. Preenchido, o campo some pra sempre.
  const cpfEditavel = !cpfSalvo.replace(/\D/g, '');
  const [dataNascimento, setDataNascimento] = useState('');
  const [cidade, setCidade] = useState('');
  // Endereço em partes. As colunas existem desde a migration 0008 e o app
  // nunca as coletou — só cidade/UF, usadas no recibo fiscal. Agora o CEP
  // preenche o resto, e o recibo pode passar a trazer o endereço completo.
  const [endereco, setEndereco] = useState({
    cep: '', logradouro: '', numero: '', complemento: '', bairro: '',
  });
  const [uf, setUf] = useState('');
  const [seletorCidadeAberto, setSeletorCidadeAberto] = useState(false);
  const [crp, setCrp] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [contadorNome, setContadorNome] = useState('');
  const [contadorEmail, setContadorEmail] = useState('');
  const [contadorTelefone, setContadorTelefone] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    const hoje = new Date();

    // As buscas abaixo são independentes entre si — antes rodavam uma
    // depois da outra (perfil, DEPOIS plano, DEPOIS estatísticas), somando
    // o tempo das três. Disparadas juntas com Promise.all, o tempo total
    // vira o da mais lenta, não a soma — é isso que fazia o Perfil demorar
    // tanto pra abrir.
    const [perfilResultado, statsResultado] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', session.user.id).single(),
      // Promise.allSettled (não Promise.all) — uma consulta falhando não pode
      // zerar as OUTRAS estatísticas que carregaram normalmente. Cada card
      // mostra o que conseguiu buscar; erros individuais só vão pro console.
      Promise.allSettled([
        getPrecoMedioSessao(),
        getContagemAnalisantesESupervisionandos(),
        getContagemSessoesSemRelato(),
        getResumoHorariosSemanais(),
        getRecebimentosDoMes(hoje.getFullYear(), hoje.getMonth()),
        getGanhosMensaisEstimados(),
        getResumoAgendaHoje(),
      ]),
    ]);

    const { data: u, error } = perfilResultado;
    if (error) {
      console.error('Erro ao carregar profile (Perfil):', error.message, error);
      Alert.alert('Erro', `Não foi possível carregar seu perfil.\n\n${error.message}`);
    } else {
      setUser(u);
      setNome(u.nome || '');
      setCpf(u.cpf || '');
      setCpfSalvo(u.cpf || '');
      setDataNascimento(dataISOParaBR(u.data_nascimento));
      setCidade(u.cidade || '');
      setEndereco({
        cep: u.cep || '', logradouro: u.logradouro || '', numero: u.numero || '',
        complemento: u.complemento || '', bairro: u.bairro || '',
      });
      setUf(u.uf || '');
      setCrp(u.crp || '');
      setEmail(u.email || '');
      setTelefone(u.telefone || '');
      setPixKey(u.pix_key || '');
      setContadorNome(u.contador_nome || '');
      setContadorEmail(u.contador_email || '');
      setContadorTelefone(u.contador_telefone || '');
      setNotif(lerPreferencias(u));

      // Checagem silenciosa de renovação mensal de créditos — se houver
      // renovação pendente, já reflete o saldo/data novos sem recarregar tudo.
      getStatusAssinatura().then(setAssinatura).catch(() => {});
      getResumoIndicacoes().then(setIndicacoes).catch(() => {});
      diagnosticoDeNotificacoes().then(setNotifSistema).catch(() => {});

      if (!EH_COFRE) chamarRenovarCreditos()
        .then((resultado) => {
          if (resultado?.renovado) {
            setUser((atual) => (atual ? {
              ...atual,
              creditos_ia: resultado.saldoAtual,
              proxima_renovacao_credito: resultado.proximaRenovacao,
            } : atual));
          }
        })
        // Checagem silenciosa: falhar aqui não pode virar rejeição não
        // tratada nem atrapalhar o resto do Perfil, que já carregou.
        .catch(() => {});
    }


    const [precoMedio, contagemAnalisantes, sessoesSemRelato, horarios, recebimentos, ganhos, resumoHoje] = statsResultado;
    [
      ['getPrecoMedioSessao', precoMedio],
      ['getContagemAnalisantesESupervisionandos', contagemAnalisantes],
      ['getContagemSessoesSemRelato', sessoesSemRelato],
      ['getResumoHorariosSemanais', horarios],
      ['getRecebimentosDoMes', recebimentos],
      ['getGanhosMensaisEstimados', ganhos],
      ['getResumoAgendaHoje', resumoHoje],
    ].forEach(([nome, resultado]) => {
      if (resultado.status === 'rejected') {
        console.error(`Erro ao carregar estatística (${nome}):`, resultado.reason?.message || resultado.reason);
      }
    });
    setEstatisticas((atual) => ({
      precoMedio: precoMedio.status === 'fulfilled' ? precoMedio.value : atual.precoMedio,
      totalAnalisantes: contagemAnalisantes.status === 'fulfilled' ? contagemAnalisantes.value.analisantes : atual.totalAnalisantes,
      totalSupervisionandos: contagemAnalisantes.status === 'fulfilled' ? contagemAnalisantes.value.supervisionandos : atual.totalSupervisionandos,
      analisantesAtivos: contagemAnalisantes.status === 'fulfilled' ? contagemAnalisantes.value.analisantesAtivos : atual.analisantesAtivos,
      supervisionandosAtivos: contagemAnalisantes.status === 'fulfilled' ? contagemAnalisantes.value.supervisionandosAtivos : atual.supervisionandosAtivos,
      ganhosMes: ganhos.status === 'fulfilled' ? ganhos.value : atual.ganhosMes,
      sessoesSemRelato: sessoesSemRelato.status === 'fulfilled' ? sessoesSemRelato.value : atual.sessoesSemRelato,
      // Cobrança "por sessão" não entra nessa contagem (item 9) — não tem
      // dia de vencimento fixo pra comparar com "em aberto"/"em atraso".
      ...(() => {
        if (recebimentos.status !== 'fulfilled') return {};
        const mensais = filtrarRecebimentosMensais(recebimentos.value);
        return {
          pagamentosRecebidos: mensais.filter((r) => r.recebido).length,
          pagamentosTotal: mensais.length,
          pagamentosStatusCor: calcularStatusGeralRecebimentos(mensais),
        };
      })(),
      // Mesmo número da Início ("x/y sessões hoje"): o dia como a Agenda o
      // mostra, não só a grade fixa.
      sessoesHoje: resumoHoje.status === 'fulfilled' ? resumoHoje.value.total : atual.sessoesHoje,
      horariosOcupados: horarios.status === 'fulfilled' ? horarios.value.ocupados : atual.horariosOcupados,
      horariosTotal: horarios.status === 'fulfilled' ? horarios.value.total : atual.horariosTotal,
    }));
    setCarregando(false);
  }, [session.user.id]);

  // Item 1 (leva pós-v13): era useEffect simples (só no mount) — voltar
  // pra essa tela depois de confirmar um pagamento, mudar créditos etc.
  // nunca atualizava os números até fechar e reabrir o app inteiro.
  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar])
  );

  async function liberarNotificacoes() {
    const estado = await pedirPermissaoDeNotificacao();
    if (estado === 'liberadas') {
      // Permissão nova: o token de push só existe depois dela.
      await registrarPushToken();
      setNotifSistema(await diagnosticoDeNotificacoes());
      return;
    }
    // Já negada antes: o Android não pergunta de novo, só as configurações
    // resolvem. Levar direto lá é o que evita a caça ao ajuste.
    await abrirConfiguracoesDeNotificacao();
  }

  async function abrirAjusteDoCanal(canalId) {
    await abrirConfiguracoesDeNotificacao(canalId);
  }

  async function pedirInstrucoesDePlano() {
    setReenviando(true);
    try {
      const r = await reenviarInstrucoesDePlano();
      Alert.alert(
        'E-mail enviado',
        `Mandamos o link para escolher seu plano em ${r?.email || 'seu e-mail'}.`
        + '\n\nEle vale por 1 hora. Confira também a caixa de spam.'
      );
    } catch (e) {
      Alert.alert('Não foi possível enviar', mensagemDeErro(e));
    } finally {
      setReenviando(false);
    }
  }

  function confirmarCancelamento() {
    const ate = assinatura?.expiraEm
      ? dataISOParaBR(assinatura.expiraEm.slice(0, 10))
      : null;
    Alert.alert(
      'Cancelar assinatura',
      'A cobrança para de se repetir e nada mais é debitado do seu cartão.'
      + (ate ? `\n\nO acesso continua até ${ate} — o período que você já pagou é seu.` : '')
      + '\n\nNada é apagado: analisantes, sessões e registros continuam aqui, e a exportação '
      + 'dos seus dados segue liberada. Depois disso, criar coisas novas fica bloqueado até '
      + 'você assinar de novo.',
      [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Cancelar assinatura', style: 'destructive', onPress: cancelarAgora },
      ],
      // Android fecha alerta pelo botão de voltar sem disparar onPress
      // nenhum — sem isto, a pessoa acha que cancelou e não cancelou.
      { cancelable: false },
    );
  }

  async function cancelarAgora() {
    setCancelando(true);
    try {
      const r = await cancelarAssinatura();
      const ate = r?.validaAte ? dataISOParaBR(String(r.validaAte).slice(0, 10)) : null;
      Alert.alert(
        r?.jaEstavaCancelada ? 'Já estava cancelada' : 'Assinatura cancelada',
        (ate
          ? `Nenhuma cobrança nova vai acontecer. Seu acesso vale até ${ate}.`
          : 'Nenhuma cobrança nova vai acontecer.')
        + '\n\nSe mudar de ideia, é só assinar de novo em Meu Perfil › Seu plano.',
      );
      await carregar();
    } catch (e) {
      Alert.alert('Não foi possível cancelar', mensagemDeErro(e));
    } finally {
      setCancelando(false);
    }
  }

  // Mesmo caminho do plano: o app não mostra preço nem abre pagamento
  // (política do Google Play para bens digitais); manda o link por e-mail
  // e a página faz o resto, em cartão de crédito.
  async function pedirLinkDeRecarga() {
    setPedindoRecarga(true);
    try {
      const r = await reenviarInstrucoesDePlano('creditos');
      Alert.alert(
        'E-mail enviado',
        `Mandamos o link para recarregar seus créditos em ${r?.email || 'seu e-mail'}.`
        + '\n\nEle vale por 1 hora. O crédito entra na sua conta assim que o cartão é '
        + 'aprovado. Confira também a caixa de spam.'
      );
    } catch (e) {
      Alert.alert('Não foi possível enviar', mensagemDeErro(e));
    } finally {
      setPedindoRecarga(false);
    }
  }

  // useFocusEffect (e não useEffect de montagem): a biometria pode ser
  // desativada fora desta tela — o login por digital se desativa sozinho se
  // o token guardado não servir mais. Relendo a cada foco, o botão sempre
  // mostra o estado real, em vez de um valor congelado da primeira abertura.
  useFocusEffect(
    useCallback(() => {
      let ativo = true;
      (async () => {
        const suportada = await biometriaDisponivelNoAparelho();
        const ligada = await loginBiometricoEstaAtivo();
        if (!ativo) return;
        setBioSuportada(suportada);
        setBioAtiva(ligada);
      })();
      return () => { ativo = false; };
    }, [])
  );

  async function alternarBiometria(valor) {
    setBioProcessando(true);
    try {
      if (valor) {
        await ativarLoginBiometrico(user.email);
        setBioAtiva(true);
      } else {
        await desativarLoginBiometrico();
        setBioAtiva(false);
      }
    } catch (err) {
      Alert.alert('Não foi possível ativar', mensagemDeErro(err));
    } finally {
      setBioProcessando(false);
    }
  }

  function fecharModalSenha() {
    setModalSenhaVisivel(false);
    setSenhaAtual('');
    setNovaSenha('');
    setConfirmarNovaSenha('');
  }

  async function confirmarTrocaSenha() {
    if (!senhaAtual || !novaSenha || !confirmarNovaSenha) {
      Alert.alert('Campos obrigatórios', 'Preencha a senha atual e a nova senha (duas vezes).');
      return;
    }
    if (novaSenha.length < 6) {
      Alert.alert('Senha muito curta', 'A nova senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    if (novaSenha !== confirmarNovaSenha) {
      Alert.alert('Senhas diferentes', 'A confirmação não bate com a nova senha.');
      return;
    }
    setTrocandoSenha(true);
    try {
      await alterarSenha(user.email, senhaAtual, novaSenha);
      fecharModalSenha();
      Alert.alert('Senha alterada', 'Sua senha foi atualizada com sucesso.');
    } catch (err) {
      Alert.alert('Não foi possível trocar a senha', mensagemDeErro(err));
    } finally {
      setTrocandoSenha(false);
    }
  }



  async function alternarNotif(campo, valor) {
    setNotifSalvando(campo);
    setNotif((atual) => ({ ...atual, [campo]: valor }));
    const { error } = await supabase
      .from('profiles')
      .update({ [campo]: valor })
      .eq('id', session.user.id);
    setNotifSalvando(null);
    if (error) {
      setNotif((atual) => ({ ...atual, [campo]: !valor }));
      Alert.alert('Erro', 'Não foi possível salvar a preferência.');
    }
  }

  async function escolherFoto(deCamera, alvo) {
    const perm = deCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert('Permissão negada', deCamera ? 'Precisamos de acesso à câmera.' : 'Precisamos de acesso à galeria.');
      return;
    }
    // Perfil é quadrado (avatar circular); capa é retangular, na proporção
    // do cabeçalho, pra a foto preencher a caixa inteira sem cortar errado.
    const opcoes = {
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: alvo === 'capa' ? [16, 9] : [1, 1],
      quality: 0.6,
    };
    const result = deCamera
      ? await ImagePicker.launchCameraAsync(opcoes)
      : await ImagePicker.launchImageLibraryAsync(opcoes);
    if (result.canceled) return;
    const uri = result.assets?.[0]?.uri;
    if (!uri) return;

    if (alvo === 'capa') {
      setEnviandoCapa(true);
      try {
        const novaUrl = await enviarFotoCapa(uri);
        setUser((atual) => (atual ? { ...atual, capa_url: novaUrl } : atual));
      } catch (err) {
        Alert.alert('Erro ao enviar foto', mensagemDeErro(err));
      } finally {
        setEnviandoCapa(false);
      }
      return;
    }

    setEnviandoFoto(true);
    try {
      const novaUrl = await enviarFotoPerfil(uri);
      setUser((atual) => (atual ? { ...atual, avatar_url: novaUrl } : atual));
    } catch (err) {
      Alert.alert('Erro ao enviar foto', mensagemDeErro(err));
    } finally {
      setEnviandoFoto(false);
    }
  }

  function trocarFoto() {
    Alert.alert('Foto de perfil', 'Escolha de onde pegar a foto.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Galeria', onPress: () => escolherFoto(false, 'perfil') },
      { text: 'Câmera', onPress: () => escolherFoto(true, 'perfil') },
    ]);
  }

  function trocarCapa() {
    Alert.alert('Foto de fundo', 'Escolha de onde pegar a foto.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Galeria', onPress: () => escolherFoto(false, 'capa') },
      { text: 'Câmera', onPress: () => escolherFoto(true, 'capa') },
    ]);
  }

  function formatarCpf(texto) {
    const numeros = texto.replace(/\D/g, '').slice(0, 11);
    let formatado = numeros;
    if (numeros.length > 9) {
      formatado = `${numeros.slice(0, 3)}.${numeros.slice(3, 6)}.${numeros.slice(6, 9)}-${numeros.slice(9)}`;
    } else if (numeros.length > 6) {
      formatado = `${numeros.slice(0, 3)}.${numeros.slice(3, 6)}.${numeros.slice(6)}`;
    } else if (numeros.length > 3) {
      formatado = `${numeros.slice(0, 3)}.${numeros.slice(3)}`;
    }
    setCpf(formatado);
  }


  async function salvar() {
    // Nome e CPF não aparecem mais como campo editável — o banco recusa a
    // alteração (trigger `profiles_nome_cpf_imutaveis`, migration 0076), e
    // é isso que impede driblar o bloqueio de autocadastro de analisante
    // trocando o próprio nome depois. Contas antigas que ficaram sem CPF
    // ainda podem preenchê-lo UMA vez, e é o único caso em que o campo
    // aparece — por isso a validação abaixo é condicional.
    if (cpfEditavel && !validarCPF(cpf)) {
      Alert.alert('CPF inválido', 'Confira o CPF digitado.');
      return;
    }
    // Nascimento e cidade/UF são opcionais: nenhum fluxo do app depende
    // deles. Só valida o que foi preenchido.
    const dataNascimentoISO = dataNascimento.trim() ? dataBRParaISO(dataNascimento) : null;
    if (dataNascimento.trim() && !dataNascimentoISO) {
      Alert.alert('Data inválida', 'Confira a data de nascimento (DD/MM/AAAA), ou deixe em branco.');
      return;
    }
    const telefoneTrim = telefone.trim();
    if (!telefoneTrim) {
      Alert.alert('Campo obrigatório', 'Informe seu telefone.');
      return;
    }

    // E-mail de LOGIN (não é o mesmo que profiles.email) só muda depois de
    // confirmação por link — nunca sai daqui direto no update em lote, pra
    // não dessincronizar os dois enquanto a confirmação está pendente
    // (ver alterarEmailLogin e a migration 0033). Item A.1/A.3.
    const novoEmail = email.trim();
    const emailMudou = novoEmail && novoEmail !== (user.email || '');
    if (emailMudou && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(novoEmail)) {
      Alert.alert('E-mail inválido', 'Confira o e-mail digitado.');
      return;
    }

    setSalvando(true);
    const { error } = await supabase
      .from('profiles')
      .update({
        // `nome` fora do update de propósito: mandá-lo, mesmo igual, faria
        // o trigger comparar e recusar por engano numa diferença de espaço.
        ...(cpfEditavel ? { cpf: cpf.trim() } : {}),
        data_nascimento: dataNascimentoISO,
        cidade: cidade.trim() || null,
        uf: uf.trim() || null,
        cep: endereco.cep?.trim() || null,
        logradouro: endereco.logradouro?.trim() || null,
        numero: endereco.numero?.trim() || null,
        complemento: endereco.complemento?.trim() || null,
        bairro: endereco.bairro?.trim() || null,
        crp: crp.trim(),
        telefone: telefoneTrim,
        pix_key: pixKey.trim() || null,
        contador_nome: contadorNome.trim(),
        contador_email: contadorEmail.trim(),
        contador_telefone: contadorTelefone.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', session.user.id);
    if (error) {
      setSalvando(false);
      Alert.alert('Erro', 'Não foi possível salvar seu perfil.');
      return;
    }

    if (emailMudou) {
      try {
        await alterarEmailLogin(novoEmail);
      } catch (e) {
        setSalvando(false);
        Alert.alert('Erro ao trocar e-mail', mensagemDeErro(e));
        return;
      }
    }

    setSalvando(false);
    setEditando(false);
    carregar();

    if (emailMudou) {
      Alert.alert(
        'Confirme a troca de e-mail',
        `Enviamos um link de confirmação pra ${novoEmail}. Seu e-mail de login só muda depois que você confirmar — até lá, continue entrando com o e-mail atual.`
      );
    }
  }

  function sair() {
    Alert.alert('Sair', 'Tem certeza que deseja sair da sua conta?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: sairLocalmente },
    ]);
  }

  async function exportarDados() {
    setExportando(true);
    try {
      await exportarDadosUsuario();
    } catch (e) {
      Alert.alert('Erro ao exportar', mensagemDeErro(e));
    } finally {
      setExportando(false);
    }
  }

  function excluirContaHandler() {
    Alert.alert(
      'Excluir conta permanentemente',
      'Isso apaga sua conta e TODOS os dados ligados a ela — analisantes, sessões, registros, agenda, financeiro, perfil psicossomático e relatórios. Não tem como desfazer. Confirma?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir permanentemente',
          style: 'destructive',
          onPress: async () => {
            // Ação irreversível e sem trava nenhuma antes — um segundo
            // toque durante a exclusão (que apaga em cascata todos os
            // dados) podia disparar excluirConta() duas vezes em paralelo.
            setExcluindoConta(true);
            try {
              await excluirConta();
              await desativarLoginBiometrico();
              await supabase.auth.signOut();
            } catch (e) {
              Alert.alert('Erro ao excluir conta', mensagemDeErro(e));
            } finally {
              setExcluindoConta(false);
            }
          },
        },
      ]
    );
  }

  if (carregando) {
    return (
      <SafeAreaView style={st.safe}>
        <View style={st.loadingWrap}>
          <ActivityIndicator size="large" color="#497363" />
        </View>
      </SafeAreaView>
    );
  }

  // Perfil não carregou (conta removida, sessão velha, problema de rede,
  // etc.) — antes disso deixava a tela presa num spinner pra sempre, sem
  // nenhum jeito de sair. Agora sempre sobra pelo menos a opção de sair.
  if (!user) {
    return (
      <SafeAreaView style={st.safe}>
        <View style={st.loadingWrap}>
          <Text style={st.erroTitulo}>Não foi possível carregar seu perfil</Text>
          <Text style={st.erroTexto}>
            Isso pode acontecer se a conta foi removida ou a sessão expirou.
          </Text>
          <TouchableOpacity style={st.sairBtn} onPress={sair}>
            <Text style={st.sairBtnText}>Sair da conta</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={st.safe} edges={['bottom']}>
      <CabecalhoTela titulo="Meu Perfil" onVoltar={() => navigation.goBack()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={[st.scrollInner, COMPUTADOR && st.scrollWeb]} keyboardShouldPersistTaps="handled">
        <BlocoComputador estilo={st.colunasWeb}>
        <BlocoComputador estilo={st.colunaEsqWeb}>
        {/* ── Cabeçalho ── */}
        <View style={st.headerMolduraExterna}>
          <View style={st.headerMolduraCentral}>
            <View style={st.headerMolduraInterna}>
            <TouchableOpacity
              style={st.headerCard}
              onPress={trocarCapa}
              disabled={enviandoCapa}
              activeOpacity={0.9}
            >
              {user.capa_url ? (
                <Image source={{ uri: user.capa_url }} style={st.headerCapaImg} resizeMode="cover" />
              ) : (
                <View style={st.headerCapaVazia} />
              )}
              <View style={st.headerOverlay} />

              {enviandoCapa && (
                <View style={st.headerCapaLoadingOverlay}>
                  <ActivityIndicator color="#FFFFFF" />
                </View>
              )}
              <View style={st.headerCapaHint}>
                <Text style={st.headerCapaHintText}>Toque pra trocar o fundo</Text>
              </View>

              <View style={st.headerConteudo} pointerEvents="box-none">
                <TouchableOpacity
                  style={st.avatarMolduraGrossa}
                  onPress={trocarFoto}
                  disabled={enviandoFoto}
                  activeOpacity={0.8}
                >
                  <View style={st.avatarMolduraFina}>
                    <View style={st.avatar}>
                      {user.avatar_url ? (
                        <Image source={{ uri: user.avatar_url }} style={st.avatarImg} />
                      ) : (
                        <Text style={st.avatarText}>
                          {(user.nome || '?')
                            .split(' ')
                            .map(p => p[0])
                            .join('')
                            .slice(0, 2)
                            .toUpperCase()}
                        </Text>
                      )}
                      {enviandoFoto && (
                        <View style={st.avatarLoadingOverlay}>
                          <ActivityIndicator color="#FFFFFF" size="small" />
                        </View>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
                <Text style={st.avatarHint}>Toque na foto pra trocar</Text>
                <Text style={st.nomeHeader}>{user.nome || 'Sem nome'}</Text>
                {user.crp ? <Text style={st.crpHeader}>{user.crp}</Text> : null}
              </View>
            </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* ── Sua atividade ── */}
        <Text style={st.sectionTitle}>Sua atividade</Text>
        <View style={st.statsRow}>
          <View style={st.statCard}>
            <Text style={st.statNumber}>{estatisticas.sessoesHoje ?? 0}</Text>
            <Text style={st.statLabel}>Sessões hoje</Text>
          </View>
          <View style={st.statCard}>
            <Text style={st.statNumber} numberOfLines={1} adjustsFontSizeToFit>
              {estatisticas.horariosOcupados}/{estatisticas.horariosTotal}
            </Text>
            <Text style={st.statLabel}>Horários semanais</Text>
          </View>
        </View>
        <View style={st.statsRow}>
          <View style={st.statCard}>
            <Text style={st.statNumber} numberOfLines={1} adjustsFontSizeToFit>
              {formatarMoedaInteira(estatisticas.ganhosMes)}
            </Text>
            <Text style={st.statLabel}>Ganhos do mês</Text>
          </View>
          {EH_COFRE ? (
            <TouchableOpacity style={st.statCard} onPress={() => navigation.navigate('Cofre')}>
              <Text style={st.statNumber}>Cofre</Text>
              <Text style={st.statLabel}>Cópias de segurança e senha</Text>
            </TouchableOpacity>
          ) : (
          <TouchableOpacity
            style={[st.statCard, Number(user.creditos_ia) <= 0 && st.statCardAlerta]}
            onPress={pedirLinkDeRecarga}
            disabled={pedindoRecarga}
          >
            <Text style={[st.statNumber, Number(user.creditos_ia) <= 0 && st.statNumberAlerta]}>
              {formatarSaldoBRL(Number(user.creditos_ia ?? 0))}
            </Text>
            <Text style={st.statLabel}>Créditos de IA</Text>
          </TouchableOpacity>
          )}
        </View>
        <View style={st.statsRow}>
          <View style={st.statCard}>
            <Text style={st.statNumber} numberOfLines={1} adjustsFontSizeToFit>
              {formatarMoedaInteira(estatisticas.precoMedio)}
            </Text>
            <Text style={st.statLabel}>Preço médio da sessão</Text>
          </View>
          <TouchableOpacity
            style={st.statCard}
            onPress={() => navigation.navigate('Patients', { aba: 'analisantes' })}
          >
            <Text style={st.statNumber} numberOfLines={1} adjustsFontSizeToFit>
              {estatisticas.analisantesAtivos}/{estatisticas.totalAnalisantes}
            </Text>
            <Text style={st.statLabel}>Analisantes ativos</Text>
          </TouchableOpacity>
        </View>
        <View style={st.statsRow}>
          <TouchableOpacity
            style={st.statCard}
            onPress={() => navigation.navigate('Patients', { aba: 'supervisionandos' })}
          >
            <Text style={st.statNumber} numberOfLines={1} adjustsFontSizeToFit>
              {estatisticas.supervisionandosAtivos}/{estatisticas.totalSupervisionandos}
            </Text>
            <Text style={st.statLabel}>Supervisionandos ativos</Text>
          </TouchableOpacity>
          {/* Na versão Agenda não há relato clínico pra contar. */}
          {temArquivo(user?.assinatura_versao) ? (
            <TouchableOpacity style={st.statCard} onPress={() => navigation.navigate('SessoesStatus')}>
              <Text style={st.statNumber}>{estatisticas.sessoesSemRelato}</Text>
              <Text style={st.statLabel}>Sessões sem relatos</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <View style={st.statsRow}>
          <TouchableOpacity
            style={[
              st.statCard,
              estatisticas.pagamentosStatusCor === 'vermelho' && st.statCardAlerta,
              estatisticas.pagamentosStatusCor === 'amarelo' && st.statCardAtencao,
              estatisticas.pagamentosStatusCor === 'verde' && st.statCardOk,
            ]}
            onPress={() => navigation.navigate('Cobranca')}
          >
            <Text
              style={[
                st.statNumber,
                estatisticas.pagamentosStatusCor === 'vermelho' && st.statNumberAlerta,
                estatisticas.pagamentosStatusCor === 'amarelo' && st.statNumberAtencao,
                estatisticas.pagamentosStatusCor === 'verde' && st.statNumberOk,
              ]}
            >
              {estatisticas.pagamentosRecebidos}/{estatisticas.pagamentosTotal}
            </Text>
            <Text style={st.statLabel}>Pagamentos recebidos</Text>
          </TouchableOpacity>
        </View>

        </BlocoComputador>
        <BlocoComputador estilo={st.colunaDirWeb}>
        {/* ── Dados cadastrais ── */}
        <View style={st.sectionTitleRow}>
          <Text style={st.sectionTitle}>Dados cadastrais</Text>
          {!editando && (
            <TouchableOpacity style={st.editBtn} onPress={() => setEditando(true)}>
              <Text style={st.editBtnText}>Editar</Text>
            </TouchableOpacity>
          )}
        </View>

        {editando ? (
          <>
            <Text style={st.label}>Nome completo</Text>
            <View style={st.inputTravado}>
              <Text style={st.inputTravadoTexto}>{nome || '—'}</Text>
              <Ionicons name="lock-closed-outline" size={15} color="#8C857B" />
            </View>

            {cpfEditavel ? (
              <>
                <Text style={st.label}>CPF *</Text>
                <TextInput
                  style={st.input}
                  value={cpf}
                  onChangeText={formatarCpf}
                  keyboardType="numeric"
                  placeholder="000.000.000-00"
                  maxLength={14}
                />
              </>
            ) : (
              <>
                <Text style={st.label}>CPF</Text>
                <View style={st.inputTravado}>
                  <Text style={st.inputTravadoTexto}>{cpf || '—'}</Text>
                  <Ionicons name="lock-closed-outline" size={15} color="#8C857B" />
                </View>
              </>
            )}
            <Text style={st.ajudaCampo}>
              Nome e CPF identificam o titular da conta e não mudam depois de
              gravados. É o que garante que ninguém apareça como o próprio
              analisante. Se algum estiver errado, fale com o suporte.
            </Text>

            <Text style={st.label}>Data de nascimento</Text>
            <TextInput
              style={st.input}
              value={dataNascimento}
              onChangeText={(t) => setDataNascimento(mascararDataBR(t))}
              onBlur={() => setDataNascimento((v) => interpretarDataDigitada(v) || v)}
              keyboardType="numeric"
              placeholder="00/00/0000"
              maxLength={10}
            />

            <Text style={st.label}>Cidade e estado</Text>
            <TouchableOpacity style={st.input} onPress={() => setSeletorCidadeAberto(true)}>
              <Text style={cidade ? st.inputSelecionadoTexto : st.inputPlaceholderTexto}>
                {cidade ? `${cidade} - ${uf}` : 'Toque para selecionar'}
              </Text>
            </TouchableOpacity>
            <SeletorCidadeEstado
              visible={seletorCidadeAberto}
              onClose={() => setSeletorCidadeAberto(false)}
              onConfirmar={({ cidade: c, uf: u }) => {
                setCidade(c);
                setUf(u);
                setSeletorCidadeAberto(false);
              }}
            />

            {/* O CEP preenche rua e bairro, e também a cidade — que
                continua no seletor acima, pra não haver dois lugares
                dizendo a mesma coisa. Sobra número e complemento. */}
            <EnderecoPorCep
              valor={endereco}
              aoMudar={(v) => {
                setEndereco(v);
                if (v.cidade) setCidade(v.cidade);
                if (v.uf) setUf(v.uf);
              }}
              mostrarCidadeUf={false}
              estilos={{ rotulo: st.label, campo: st.input }}
            />

            <Text style={st.label}>CRP</Text>
            <TextInput style={st.input} value={crp} onChangeText={setCrp} />

            <Text style={st.label}>E-mail</Text>
            <TextInput
              style={st.input}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <Text style={st.label}>Telefone *</Text>
            <TelefoneInput value={telefone} onChangeText={setTelefone} />

            <Text style={st.label}>Chave Pix</Text>
            <TextInput
              style={st.input}
              value={pixKey}
              onChangeText={setPixKey}
              autoCapitalize="none"
              placeholder="CPF, e-mail, telefone ou chave aleatória"
            />

            {/* ── Contador (para envio do resumo mensal de recebimentos) ── */}
            <Text style={st.sectionTitle}>Contador</Text>

            <Text style={st.label}>Nome do contador</Text>
            <TextInput style={st.input} value={contadorNome} onChangeText={setContadorNome} />

            <Text style={st.label}>E-mail do contador</Text>
            <TextInput
              style={st.input}
              value={contadorEmail}
              onChangeText={setContadorEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <Text style={st.label}>WhatsApp do contador</Text>
            <TelefoneInput value={contadorTelefone} onChangeText={setContadorTelefone} />

            <View style={st.btnRow}>
              <TouchableOpacity
                style={[st.btn, st.btnCancel]}
                onPress={() => {
                  setEditando(false);
                  setNome(user.nome || '');
                  setCpf(user.cpf || '');
                  setDataNascimento(dataISOParaBR(user.data_nascimento));
                  setCidade(user.cidade || '');
                  setUf(user.uf || '');
                  setCrp(user.crp || '');
                  setEmail(user.email || '');
                  setTelefone(user.telefone || '');
                  setPixKey(user.pix_key || '');
                  setContadorNome(user.contador_nome || '');
                  setContadorEmail(user.contador_email || '');
                  setContadorTelefone(user.contador_telefone || '');
                }}
              >
                <Text style={st.btnCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[st.btn, st.btnSave, salvando && { opacity: 0.7 }]}
                onPress={salvar}
                disabled={salvando}
              >
                <Text style={st.btnSaveText}>{salvando ? 'Salvando...' : 'Salvar'}</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>Nome</Text>
              <Text style={st.infoValue}>{user.nome || '—'}</Text>
            </View>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>CPF</Text>
              <Text style={st.infoValue}>{user.cpf || '—'}</Text>
            </View>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>Data de nascimento</Text>
              <Text style={st.infoValue}>{dataISOParaBR(user.data_nascimento) || '—'}</Text>
            </View>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>Cidade/Estado</Text>
              <Text style={st.infoValue}>{user.cidade ? `${user.cidade} - ${user.uf}` : '—'}</Text>
            </View>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>CRP</Text>
              <Text style={st.infoValue}>{user.crp || '—'}</Text>
            </View>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>E-mail</Text>
              <Text style={st.infoValue}>{user.email || '—'}</Text>
            </View>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>Telefone</Text>
              <Text style={st.infoValue}>{user.telefone || '—'}</Text>
            </View>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>Chave Pix</Text>
              <Text style={st.infoValue}>{user.pix_key || '—'}</Text>
            </View>

            <TouchableOpacity
              style={st.mensagensLink}
              onPress={() => navigation.navigate('MensagensPersonalizadas')}
            >
              <Text style={st.mensagensLinkText}>Mensagens personalizadas</Text>
            </TouchableOpacity>

            {/* "Assinatura" nesta tela significava duas coisas diferentes:
                a rubrica desenhada e o plano pago. Cada uma tem nome
                próprio agora. */}
            {/* Rever o guia.

                O ultimo passo do guia de primeiro uso diz, com essas
                palavras, que ele fica em Meu Perfil. Prometer isso e nao
                por o botao e a maneira mais barata de perder a confianca
                de quem acabou de chegar. */}
            <Text style={st.sectionTitle}>Guia do app</Text>
            <TouchableOpacity style={st.guiaBtn} onPress={() => setGuiaAberto(true)}>
              <Ionicons name="compass-outline" size={19} color="#497363" />
              <Text style={st.guiaBtnTexto}>
                {ehSessaoDeDemonstracao(user)
                  ? 'Rever o passeio pelo consultório'
                  : 'Rever o guia de primeiros passos'}
              </Text>
            </TouchableOpacity>

            <Text style={st.sectionTitle}>Sua rubrica</Text>
            <Text style={st.sectionAjuda}>
              Usada nos recibos e documentos que o app gera.
            </Text>
            <View style={st.assinaturaBox}>
              {user.assinatura ? (
                <Image source={{ uri: user.assinatura }} style={st.assinaturaImg} resizeMode="contain" />
              ) : (
                <Text style={st.assinaturaVazia}>Nenhuma rubrica salva</Text>
              )}
              <TouchableOpacity
                style={st.assinaturaBtn}
                onPress={() => navigation.navigate('Assinatura')}
              >
                <Text style={st.assinaturaBtnTexto}>
                  {user.assinatura ? 'Editar rubrica' : 'Desenhar rubrica'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Dr.Sig Cofre: sem plano, indicações nem créditos de IA. */}
            {!EH_COFRE && (<>
            {/* O PLANO vem antes dos créditos de propósito: é ele que
                libera o app. Até aqui não aparecia em lugar nenhum — quem
                estava sem plano só descobria ao ser barrado, e quem estava
                prestes a vencer não descobria nunca. */}
            <Text style={st.sectionTitle}>Seu plano</Text>
            <CartaoDoPlano
              assinatura={assinatura}
              reenviando={reenviando}
              onPedirInstrucoes={pedirInstrucoesDePlano}
              cancelando={cancelando}
              onCancelar={confirmarCancelamento}
            />

            {!!indicacoes?.elegivel && !!indicacoes?.codigo && (
              <>
                <Text style={st.sectionTitle}>Indique e ganhe desconto</Text>
                <View style={st.indicaBox}>
                  <Text style={st.indicaTexto}>
                    {indicacoes.gratuita
                      ? 'Você tem 10 indicações ativas: sua assinatura está gratuita enquanto elas continuarem.'
                      : `Cada pessoa que assinar com o seu código tira ${10}% da sua mensalidade. Com ${MAXIMO_INDICADOS}, ela fica gratuita.`}
                  </Text>

                  <View style={st.indicaNumeros}>
                    <View style={st.indicaNumero}>
                      <Text style={st.indicaValor}>{indicacoes.indicadosAtivos}</Text>
                      <Text style={st.indicaRotulo}>
                        {indicacoes.indicadosAtivos === 1 ? 'indicação ativa' : 'indicações ativas'}
                      </Text>
                    </View>
                    <View style={st.indicaNumero}>
                      <Text style={st.indicaValor}>{indicacoes.descontoVigente}%</Text>
                      <Text style={st.indicaRotulo}>de desconto agora</Text>
                    </View>
                  </View>

                  <Text style={st.indicaCodigoRotulo}>Seu código</Text>
                  <TouchableOpacity
                    style={st.indicaCodigoCaixa}
                    onPress={() => compartilharTexto(convite(indicacoes.codigo))}
                  >
                    <Text style={st.indicaCodigo}>{indicacoes.codigo}</Text>
                    <Ionicons name="share-outline" size={20} color="#497363" />
                  </TouchableOpacity>

                  {!indicacoes.gratuita && indicacoes.indicadosAtivos > 0 && (
                    <Text style={st.indicaRodape}>
                      {indicacoes.faltamParaGratis === 1
                        ? 'Falta 1 indicação para a assinatura ficar gratuita.'
                        : `Faltam ${indicacoes.faltamParaGratis} indicações para a assinatura ficar gratuita.`}
                    </Text>
                  )}
                  <Text style={st.indicaRodape}>
                    O desconto acompanha quem está com a assinatura ativa: se alguém cancelar,
                    aqueles 10% saem no ajuste seguinte.
                  </Text>
                </View>
              </>
            )}

            {/* Créditos de IA só existem na versão completa: a IA do app
                (relatórios, Busca Dr.Sig) trabalha sobre os registros. */}
            {temArquivo(user.assinatura_versao) && (<>
            <Text style={st.sectionTitle}>Créditos de IA</Text>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>Saldo disponível</Text>
              <Text style={[st.infoValue, Number(user.creditos_ia) <= 0 && st.infoValueAlerta]}>
                {formatarSaldoBRL(Number(user.creditos_ia ?? 0))}
              </Text>
            </View>
            {Number(user.creditos_ia) <= 0 && (
              <Text style={st.creditosAviso}>
                Sem créditos — os relatórios por IA ficam bloqueados até recarregar. A Busca Dr.Sig continua funcionando.
              </Text>
            )}

            <View style={st.creditosDetalheBox}>
              <View style={st.infoRow}>
                {/* Lia `plano_ia`, coluna que nada preenche — mostrava
                    "Nenhum plano definido" até pra quem assinava. Quem sabe
                    o plano é `assinatura_plano`, escrito pelo webhook. */}
                <Text style={st.infoLabel}>Plano de créditos</Text>
                <Text style={st.infoValue}>
                  {PLANO_LABEL[user.assinatura_plano] || 'Nenhum plano definido'}
                </Text>
              </View>
              <View style={st.infoRow}>
                <Text style={st.infoLabel}>Próxima renovação</Text>
                <Text style={st.infoValue}>
                  {user.proxima_renovacao_credito ? dataISOParaBR(user.proxima_renovacao_credito) : '—'}
                </Text>
              </View>
              <View style={st.infoRow}>
                <Text style={st.infoLabel}>Créditos na próxima renovação</Text>
                <Text style={st.infoValue}>
                  {user.assinatura_plano
                    ? (PLANOS_CREDITO_MENSAL_BRL[user.assinatura_plano] || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                    : '—'}
                </Text>
              </View>

              {/* Sem isto, ninguém sabia se o saldo renovava ou era entrega
                  única — e a diferença muda a decisão de comprar mais. */}
              <Text style={st.creditosExplicacao}>
                {user.assinatura_plano
                  ? `Seu plano ${(PLANO_LABEL[user.assinatura_plano] || '').toLowerCase()} dá `
                    + `${(PLANOS_CREDITO_MENSAL_BRL[user.assinatura_plano] || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} `
                    + 'de crédito por mês, de brinde, enquanto a assinatura estiver ativa. '
                    + 'Se acabar antes do mês virar, dá para recarregar — o link chega por e-mail, '
                    + 'e a recarga não mexe na assinatura.'
                  : 'Os créditos de IA entram todo mês junto com a assinatura. '
                    + 'Quanto mais longo o plano, maior o crédito mensal.'}
              </Text>

              <TouchableOpacity
                style={st.assinaturaBtn}
                onPress={pedirLinkDeRecarga}
                disabled={pedindoRecarga}
              >
                {pedindoRecarga ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={st.assinaturaBtnTexto}>Receber o link de recarga por e-mail</Text>
                )}
              </TouchableOpacity>
            </View>
            </>)}
            </>)}

            <Text style={st.sectionTitle}>Contador</Text>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>Nome</Text>
              <Text style={st.infoValue}>{user.contador_nome || '—'}</Text>
            </View>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>E-mail</Text>
              <Text style={st.infoValue}>{user.contador_email || '—'}</Text>
            </View>
            <View style={st.infoRow}>
              <Text style={st.infoLabel}>WhatsApp</Text>
              <Text style={st.infoValue}>{user.contador_telefone || '—'}</Text>
            </View>

            <Text style={st.sectionTitle}>Cursos</Text>
            <TouchableOpacity style={st.trocarSenhaBtn} onPress={() => navigation.navigate('Cursos')}>
              <Text style={st.trocarSenhaBtnText}>Meu currículo de cursos</Text>
            </TouchableOpacity>

            {/* Dr.Sig Cofre: sem apps conectados, senha de conta nem
                notificações (a senha é a do cofre, na tela Cofre). */}
            {!EH_COFRE && (<>
            <Text style={st.sectionTitle}>Apps conectados</Text>
            <Text style={st.bioSub}>
              WhatsApp Business, para receber no app os comprovantes de
              pagamento enviados pelos analisantes. Opcional.
            </Text>
            <TouchableOpacity
              style={st.trocarSenhaBtn}
              onPress={() => navigation.navigate('AppsConectados')}
            >
              <Text style={st.trocarSenhaBtnText}>Gerenciar apps conectados</Text>
            </TouchableOpacity>

            <Text style={st.sectionTitle}>Segurança</Text>
            {Platform.OS !== 'web' && (
            <View style={st.bioRow}>
              <View style={{ flex: 1 }}>
                <Text style={st.bioLabel}>Entrar com digital</Text>
                <Text style={st.bioSub}>
                  {bioSuportada
                    ? 'Use sua digital ou Face ID pra entrar sem digitar e-mail e senha.'
                    : 'Este aparelho não tem digital/Face ID configurados.'}
                </Text>
              </View>
              {bioProcessando ? (
                <ActivityIndicator color="#497363" />
              ) : (
                <Switch
                  value={bioAtiva}
                  onValueChange={alternarBiometria}
                  disabled={!bioSuportada}
                />
              )}
            </View>
            )}

            <TouchableOpacity style={st.trocarSenhaBtn} onPress={() => setModalSenhaVisivel(true)}>
              <Text style={st.trocarSenhaBtnText}>Alterar senha</Text>
            </TouchableOpacity>

            <Text style={st.sectionTitle}>Notificações</Text>

            {/* Interruptor ligado não serve de nada se o Android está
                descartando o aviso. Antes isso era invisível: a permissão
                era pedida uma vez, negada em silêncio, e a tela seguia
                prometendo. */}
            {notifSistema?.estado === 'bloqueadas' && (
              <View style={st.notifAviso}>
                <Text style={st.notifAvisoTitulo}>O celular está bloqueando os avisos</Text>
                <Text style={st.notifAvisoTexto}>
                  As opções da coluna "Celular" não funcionam enquanto o
                  Android não liberar as notificações do Dr.Sig.
                </Text>
                <TouchableOpacity style={st.notifAvisoBtn} onPress={liberarNotificacoes}>
                  <Text style={st.notifAvisoBtnTexto}>Abrir a configuração do Android</Text>
                </TouchableOpacity>
              </View>
            )}

            {notifSistema?.estado === 'nao_pedidas' && (
              <View style={st.notifAviso}>
                <Text style={st.notifAvisoTitulo}>Falta liberar no celular</Text>
                <Text style={st.notifAvisoTexto}>
                  O Android ainda não autorizou o Dr.Sig a mostrar avisos.
                </Text>
                <TouchableOpacity style={st.notifAvisoBtn} onPress={liberarNotificacoes}>
                  <Text style={st.notifAvisoBtnTexto}>Liberar notificações</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Caso que engana: permissão concedida, e mesmo assim um tipo
                de aviso não aparece porque aquela categoria foi silenciada
                — em geral ao deslizar uma notificação pro lado e escolher
                "não mostrar mais deste tipo". */}
            {notifSistema?.canaisSilenciados?.length > 0 && (
              <View style={st.notifAviso}>
                <Text style={st.notifAvisoTitulo}>
                  {notifSistema.canaisSilenciados.length === 1
                    ? 'Um tipo de aviso está silenciado'
                    : 'Alguns tipos de aviso estão silenciados'}
                </Text>
                <Text style={st.notifAvisoTexto}>
                  {notifSistema.canaisSilenciados.map((c) => c.nome).join(', ')}
                  {' — silenciado(s) nas configurações do Android.'}
                </Text>
                {notifSistema.canaisSilenciados.map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    style={st.notifAvisoBtn}
                    onPress={() => abrirAjusteDoCanal(c.id)}
                  >
                    <Text style={st.notifAvisoBtnTexto}>Reativar “{c.nome}”</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={st.notifMatrizCard}>
              <View style={st.notifMatrizHeader}>
                <Text style={st.notifMatrizHeaderTipo} />
                <Text style={st.notifMatrizHeaderCanal}>App</Text>
                <Text style={st.notifMatrizHeaderCanal}>Celular</Text>
                <Text style={st.notifMatrizHeaderCanal}>E-mail</Text>
              </View>

              {LINHAS_NOTIF.map((linha, i) => (
                <View
                  key={linha.titulo}
                  style={[
                    st.notifMatrizLinha,
                    i === LINHAS_NOTIF.length - 1 && st.notifMatrizLinhaUltima,
                  ]}
                >
                  <View style={st.notifMatrizTipo}>
                    <Text style={st.bioLabel}>{linha.titulo}</Text>
                    <Text style={st.bioSub}>{linha.sub}</Text>
                  </View>
                  {['app', 'push', 'email'].map((canal) => (
                    <CelulaDeNotificacao
                      key={canal}
                      campo={linha[canal]}
                      ligado={notif[linha[canal]]}
                      salvando={notifSalvando === linha[canal]}
                      aoMudar={alternarNotif}
                    />
                  ))}
                </View>
              ))}
            </View>

            </>)}

            <TouchableOpacity style={st.exportarBtn} onPress={exportarDados} disabled={exportando}>
              {exportando ? (
                <ActivityIndicator color="#497363" />
              ) : (
                <Text style={st.exportarBtnText}>Exportar meus dados</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={st.sairBtn} onPress={sair}>
              <Text style={st.sairBtnText}>{EH_COFRE ? 'Trancar o cofre' : 'Sair da conta'}</Text>
            </TouchableOpacity>

            {!EH_COFRE && (
            <TouchableOpacity style={st.excluirContaBtn} onPress={excluirContaHandler} disabled={excluindoConta}>
              {excluindoConta ? (
                <ActivityIndicator color="#8C857B" />
              ) : (
                <Text style={st.excluirContaBtnText}>Excluir minha conta</Text>
              )}
            </TouchableOpacity>
            )}

            {/* A versão, no rodapé, onde todo app a coloca. Não é enfeite:
                é a primeira pergunta de qualquer suporte, e desde que o app
                recebe correções por atualização automática, a versão da loja
                deixou de contar a história inteira — daí o número do pacote
                junto. */}
            <Text style={st.versaoTexto}>
              Dr.Sig {Constants.expoConfig?.version || ''}
              {Constants.expoConfig?.android?.versionCode
                ? ` (${Constants.expoConfig.android.versionCode})`
                : ''}
            </Text>
          </>
        )}
        </BlocoComputador>
        </BlocoComputador>
      </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={modalSenhaVisivel} transparent animationType="fade" onRequestClose={fecharModalSenha}>
        <KeyboardAvoidingView
          style={st.modalOverlay}
          behavior="padding"
        >
          <View style={st.modalCard}>
            <Text style={st.modalTitulo}>Alterar senha</Text>

            <Text style={st.modalLabel}>Senha atual</Text>
            <TextInput
              style={st.modalInput}
              value={senhaAtual}
              onChangeText={setSenhaAtual}
              placeholder="Sua senha atual"
              placeholderTextColor="#756E66"
              secureTextEntry
            />

            <Text style={st.modalLabel}>Nova senha</Text>
            <TextInput
              style={st.modalInput}
              value={novaSenha}
              onChangeText={setNovaSenha}
              placeholder="Mínimo 6 caracteres"
              placeholderTextColor="#756E66"
              secureTextEntry
            />

            <Text style={st.modalLabel}>Confirmar nova senha</Text>
            <TextInput
              style={st.modalInput}
              value={confirmarNovaSenha}
              onChangeText={setConfirmarNovaSenha}
              placeholder="Repita a nova senha"
              placeholderTextColor="#756E66"
              secureTextEntry
            />

            <View style={st.modalBtnRow}>
              <TouchableOpacity style={st.modalBtnCancelar} onPress={fecharModalSenha} disabled={trocandoSenha}>
                <Text style={st.modalBtnCancelarText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[st.modalBtnConfirmar, trocandoSenha && { opacity: 0.7 }]}
                onPress={confirmarTrocaSenha}
                disabled={trocandoSenha}
              >
                {trocandoSenha ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={st.modalBtnConfirmarText}>Salvar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {guiaAberto && (
        <Guia
          qual={ehSessaoDeDemonstracao(user) ? GUIA_DEMONSTRACAO : GUIA_PRIMEIRO_USO}
          passos={ehSessaoDeDemonstracao(user) ? PASSOS_DEMONSTRACAO : PASSOS_PRIMEIRO_USO}
          aoTerminar={() => setGuiaAberto(false)}
        />
      )}
    </SafeAreaView>
  );
}

// ─── Matriz de notificações ───────────────────────────────────────────
// Três canais, e cada um é uma coisa mesmo: 'app' é o aviso ao abrir o
// aplicativo, 'push' é a notificação do Android (que depende da permissão
// do sistema), 'email' é o e-mail. Antes eram duas colunas e a primeira
// fazia coisa diferente em cada linha — em "Incluir registro" ela nem push
// era, só ligava o popup interno.
//
// 'sempre' = canal obrigatório, sem interruptor. null = não se aplica.

// No computador a tela se divide em duas colunas: à esquerda a capa e os
// números da atividade; à direita os dados, o plano e as configurações.
// No celular estes blocos não existem (só repassam o conteúdo).
const COMPUTADOR = Platform.OS === 'web';
function BlocoComputador({ estilo, children }) {
  if (!COMPUTADOR) return <>{children}</>;
  return <View style={estilo}>{children}</View>;
}

const LINHAS_NOTIF = [
  {
    titulo: 'Recebimento em atraso',
    sub: 'Quando um pagamento mensal passar do vencimento.',
    app: 'notif_atraso_app',
    push: 'notif_atraso_push',
    email: 'notif_atraso_email',
  },
  {
    titulo: 'Sessão feita / paga',
    sub: 'Pergunta, ao abrir o app, se as sessões que já passaram aconteceram '
      + '— e se foram pagas, na cobrança por sessão.',
    // Sem interruptor de propósito: é o único ponto do app onde um
    // compromisso passado deixa de ser "agendado". Desligar pararia
    // cobrança, financeiro, fiscal e a contagem de sessões sem relato.
    app: 'sempre',
    push: 'notif_sessao_push',
    email: 'notif_sessao_email',
  },
  {
    titulo: 'Incluir registro',
    sub: 'Oferece adicionar o relato logo depois de confirmar a sessão. '
      + 'Desligado, o app só deixa de perguntar — as sessões sem relato '
      + 'continuam sendo contadas na Início.',
    app: 'notif_registro_app',
    // Não se aplica: é uma pergunta que só faz sentido dentro do fluxo, na
    // hora de confirmar a sessão. Notificação do celular chegaria fora dele.
    push: null,
    email: 'notif_registro_email',
  },
];

// Ligado por padrão, salvo os que incomodam sem ser pedidos.
const DESLIGADO_POR_PADRAO = [
  'notif_atraso_push',
  'notif_sessao_push',
  'notif_sessao_email',
];

const PADRAO_NOTIF = Object.fromEntries(
  LINHAS_NOTIF.flatMap((l) => [l.app, l.push, l.email])
    .filter((c) => c && c !== 'sempre')
    .map((c) => [c, !DESLIGADO_POR_PADRAO.includes(c)])
);

function lerPreferencias(perfil) {
  const lidas = {};
  for (const campo of Object.keys(PADRAO_NOTIF)) {
    lidas[campo] = perfil[campo] === undefined || perfil[campo] === null
      ? PADRAO_NOTIF[campo]
      : perfil[campo] === true;
  }
  // `notif_registro_push` nunca foi push — sempre controlou o popup interno
  // (migration 0083 renomeou pra _app). Quem trocou a preferência antes da
  // migration tem o valor só na coluna antiga; sem isto, ela voltaria
  // ligada sozinha na primeira vez que abrisse o Perfil.
  if (perfil.notif_registro_app === null && perfil.notif_registro_push === false) {
    lidas.notif_registro_app = false;
  }
  return lidas;
}

function CelulaDeNotificacao({ campo, ligado, salvando, aoMudar }) {
  if (!campo) {
    return (
      <View style={st.notifMatrizCanalCol}>
        <Text style={st.notifNaoSeAplica}>—</Text>
      </View>
    );
  }
  if (campo === 'sempre') {
    return (
      <View style={st.notifMatrizCanalCol}>
        <Switch value disabled onValueChange={() => {}} />
        <Text style={st.notifFixo}>sempre</Text>
      </View>
    );
  }
  return (
    <View style={st.notifMatrizCanalCol}>
      {salvando
        ? <ActivityIndicator color="#497363" />
        : <Switch value={!!ligado} onValueChange={(v) => aoMudar(campo, v)} />}
    </View>
  );
}

const st = StyleSheet.create({
  bioRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#FDFCFA', borderRadius: 14, padding: 16, marginBottom: 20,
  },
  bioLabel: { fontSize: 15, fontWeight: '500', color: '#302C28', lineHeight: 22 },
  bioSub: { fontSize: 12, color: '#756E66', marginTop: 4, lineHeight: 17 },
  trocarSenhaBtn: {
    backgroundColor: '#FDFCFA', borderRadius: 14, padding: 16, marginBottom: 20,
    borderWidth: 1, borderColor: '#EAE5DC',
  },
  trocarSenhaBtnText: { fontSize: 15, fontWeight: '500', color: '#497363', lineHeight: 22 },
  creditosExplicacao: {
    fontSize: 12.5, color: '#756E66', lineHeight: 19, marginTop: 12,
  },
  notifAviso: {
    backgroundColor: '#F2E9DC', borderColor: '#E3D5BC', borderWidth: 1,
    borderRadius: 12, padding: 15, marginBottom: 12,
  },
  notifAvisoTitulo: { fontSize: 14.5, fontWeight: '600', color: '#7D6540', lineHeight: 21, marginBottom: 5 },
  notifAvisoTexto: { fontSize: 13, color: '#4E4941', lineHeight: 19 },
  notifAvisoBtn: {
    marginTop: 12, backgroundColor: '#7D6540', borderRadius: 9,
    paddingVertical: 11, alignItems: 'center',
  },
  notifAvisoBtnTexto: { color: '#FFFFFF', fontWeight: '500', fontSize: 14, lineHeight: 20 },
  notifMatrizCard: {
    backgroundColor: '#FDFCFA', borderRadius: 14, marginBottom: 20,
    borderWidth: 1, borderColor: '#EAE5DC', overflow: 'hidden',
  },
  notifMatrizHeader: {
    flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingHorizontal: 16,
  },
  notifMatrizHeaderTipo: { flex: 1 },
  notifMatrizHeaderCanal: {
    width: 58, textAlign: 'center', fontSize: 10.5, fontWeight: '500', color: '#8C857B',
  },
  notifMatrizLinha: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 14, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: '#F1EDE5',
  },
  notifMatrizLinhaUltima: { borderBottomWidth: 0 },
  notifMatrizTipo: { flex: 1, paddingRight: 8 },
  notifMatrizCanalCol: { width: 58, alignItems: 'center' },
  notifFixo: { fontSize: 10.5, color: '#8C857B', marginTop: 3, lineHeight: 14 },
  notifNaoSeAplica: { fontSize: 15, color: '#C6C0B6', lineHeight: 22 },
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center', alignItems: 'center', padding: 24,
  },
  modalCard: {
    width: '100%', maxWidth: 420, backgroundColor: '#FDFCFA',
    borderRadius: 18, padding: 24,
  },
  modalTitulo: { fontSize: 18, fontWeight: '500', color: '#302C28', marginBottom: 16 },
  modalLabel: { fontSize: 13, fontWeight: '600', color: '#302C28', marginBottom: 6, marginTop: 12, lineHeight: 19 },
  modalInput: {
    backgroundColor: '#F7F5F0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, color: '#302C28', borderWidth: 1, borderColor: '#EAE5DC',
  },
  modalBtnRow: { flexDirection: 'row', gap: 12, marginTop: 24 },
  modalBtnCancelar: {
    flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
    backgroundColor: '#F1EDE5',
  },
  modalBtnCancelarText: { fontSize: 15, fontWeight: '500', color: '#756E66', lineHeight: 22 },
  modalBtnConfirmar: {
    flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
    backgroundColor: '#497363',
  },
  modalBtnConfirmarText: { fontSize: 15, fontWeight: '500', color: '#FFFFFF', lineHeight: 22 },
  safe: { flex: 1, backgroundColor: '#F7F5F0' },
  scrollInner: { padding: 20, paddingBottom: 50 },
  // Só no computador.
  scrollWeb: { maxWidth: 1220, width: '100%', alignSelf: 'center', paddingHorizontal: 28 },
  colunasWeb: { flexDirection: 'row', flexWrap: 'wrap', gap: 28, alignItems: 'flex-start' },
  // No computador a coluna da esquerda (foto e atividade) acompanha a rolagem,
  // em vez de deixar um vazio enquanto a da direita desce.
  colunaEsqWeb: { flexGrow: 1, flexBasis: 380, maxWidth: 480, minWidth: 0, position: 'sticky', top: 0, alignSelf: 'flex-start' },
  colunaDirWeb: { flexGrow: 2, flexBasis: 480, minWidth: 0 },
  loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 12 },
  erroTitulo: { fontSize: 17, fontWeight: '500', color: '#302C28', textAlign: 'center' },
  erroTexto: { fontSize: 14, color: '#756E66', textAlign: 'center', lineHeight: 20 },

  // Header — moldura em 3 linhas (grossa + fina + fina) ao redor de todo o
  // cabeçalho (foto de fundo) e, dentro dele, ao redor do avatar também,
  // pra criar contraste/limite nítido entre as duas imagens (item 9).
  // Moldura tripla: fina · grossa (3 dp ≈ 0,5 mm) · fina — a mesma dos
  // botões da Início e das barrinhas de horário.
  headerMolduraExterna: {
    borderRadius: 23,
    borderWidth: 1, borderColor: '#A8CBBA',
    padding: 2,
    marginBottom: 24,
    backgroundColor: '#FDFCFA',
    shadowColor: '#4E4941',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 3,
  },
  headerMolduraCentral: {
    borderRadius: 20,
    borderWidth: 3, borderColor: '#497363',
    padding: 2,
  },
  headerMolduraInterna: {
    borderRadius: 15,
    borderWidth: 1, borderColor: '#A8CBBA',
    overflow: 'hidden',
  },
  headerCard: {
    borderRadius: 14,
    overflow: 'hidden',
    minHeight: 200,
  },
  headerCapaImg: { ...StyleSheet.absoluteFillObject },
  headerCapaVazia: { ...StyleSheet.absoluteFillObject, backgroundColor: '#6B9E8A' },
  headerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(48,44,40,0.30)',
  },
  headerCapaLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center', alignItems: 'center',
  },
  headerCapaHint: {
    position: 'absolute', top: 10, right: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4,
  },
  headerCapaHintText: { fontSize: 10, color: '#FFFFFF', fontWeight: '600' },
  headerConteudo: {
    padding: 28,
    alignItems: 'center',
  },
  // Avatar: anel de papel por fora, filete verde por dentro — o mesmo par
  // do cabeçalho, em escala menor.
  avatarMolduraGrossa: {
    borderRadius: 44,
    borderWidth: 1, borderColor: '#FDFCFA',
    backgroundColor: '#FDFCFA',
    padding: 4,
    marginBottom: 6,
    shadowColor: '#4E4941',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 4,
  },
  avatarMolduraFina: {
    borderRadius: 39,
    borderWidth: 1, borderColor: '#A8CBBA',
    padding: 1,
  },
  avatar: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center', alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center', alignItems: 'center',
  },
  avatarText: {
    fontSize: 24, fontWeight: '500', color: '#FFFFFF',
  },
  avatarHint: {
    fontSize: 11, color: 'rgba(255,255,255,0.85)', marginBottom: 8,
  },
  nomeHeader: {
    fontSize: 22, fontWeight: '500', color: '#FFFFFF',
  },
  crpHeader: { fontSize: 13, color: 'rgba(255,255,255,0.9)', marginTop: 4, lineHeight: 19 },

  // Seção
  sectionTitle: {
    fontSize: 17, fontWeight: '500', color: '#302C28',
    marginBottom: 14, marginTop: 8,
  },
  sectionTitleRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },

  // Stats
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  statCard: {
    flex: 1, backgroundColor: '#FDFCFA', borderRadius: 14,
    padding: 18, alignItems: 'center',
    borderWidth: 1, borderColor: '#EAE5DC',
  },
  statCardAlerta: { backgroundColor: '#F1E4E3', borderColor: '#E3C9C7' },
  statCardAtencao: { backgroundColor: '#F2E9DC', borderColor: '#E3D5BC' },
  statCardOk: { backgroundColor: '#E2EFE8', borderColor: '#C3DFCF' },
  statNumber: { fontSize: 20, fontWeight: '500', color: '#497363' },
  statNumberAlerta: { color: '#975451' },
  statNumberAtencao: { color: '#7D6540' },
  statNumberOk: { color: '#44745B' },
  statLabel: { fontSize: 12, color: '#756E66', marginTop: 4, lineHeight: 17 },

  // Info rows
  infoRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#EAE5DC',
  },
  infoLabel: { fontSize: 14, color: '#756E66', lineHeight: 20 },
  infoValue: { fontSize: 14, fontWeight: '600', color: '#302C28', lineHeight: 20 },
  infoValueAlerta: { color: '#975451' },
  creditosAviso: {
    fontSize: 12, color: '#975451', lineHeight: 17, marginTop: -6, marginBottom: 12,
  },
  creditosDetalheBox: {
    backgroundColor: '#FDFCFA', borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: '#EAE5DC', marginBottom: 8, gap: 4,
  },

  // Assinatura
  sectionAjuda: { fontSize: 12.5, color: '#8C857B', lineHeight: 18, marginTop: -6, marginBottom: 10 },
  planoBox: {
    borderRadius: 12, borderWidth: 1, padding: 15, marginBottom: 6,
    minHeight: 70, justifyContent: 'center',
  },
  planoTitulo: { fontSize: 15.5, fontWeight: '600', lineHeight: 22, marginBottom: 6 },
  planoTexto: { fontSize: 13.5, color: '#4E4941', lineHeight: 20 },
  planoBtn: {
    marginTop: 14, backgroundColor: '#497363', borderRadius: 10,
    paddingVertical: 12, alignItems: 'center',
  },
  planoBtnTexto: { color: '#FFFFFF', fontWeight: '500', fontSize: 14.5, lineHeight: 21 },
  planoRodape: { fontSize: 12, color: '#756E66', lineHeight: 17, marginTop: 8, textAlign: 'center' },
  // Cancelar é uma saída legítima, não um botão de perigo: fica visível e
  // fácil de achar, mas discreto — contorno, não preenchimento, pra não
  // competir com a ação principal do cartão.
  guiaBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: '#F2F6F3', borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16,
    borderWidth: 1, borderColor: '#DCE8E0',
  },
  guiaBtnTexto: { fontSize: 14.5, fontWeight: '600', color: '#3A5C4F', lineHeight: 20 },
  planoBtnSecundario: {
    marginTop: 14, borderRadius: 10, paddingVertical: 11, alignItems: 'center',
    borderWidth: 1, borderColor: '#D9C4BF', backgroundColor: 'transparent',
  },
  planoBtnSecundarioTexto: { color: '#8C5A52', fontWeight: '500', fontSize: 14, lineHeight: 20 },
  indicaBox: {
    backgroundColor: '#F2F6F3', borderRadius: 14, padding: 16,
    borderWidth: 1, borderColor: '#DCE8E0',
  },
  indicaTexto: { fontSize: 13.5, color: '#4E4941', lineHeight: 20 },
  indicaNumeros: { flexDirection: 'row', gap: 12, marginTop: 14 },
  indicaNumero: {
    flex: 1, backgroundColor: '#FFFFFF', borderRadius: 12, paddingVertical: 12,
    alignItems: 'center', borderWidth: 1, borderColor: '#E4EDE7',
  },
  indicaValor: { fontSize: 24, fontWeight: '700', color: '#497363', lineHeight: 30 },
  indicaRotulo: { fontSize: 11.5, color: '#756E66', marginTop: 2, textAlign: 'center' },
  indicaCodigoRotulo: { fontSize: 12, color: '#756E66', marginTop: 16, marginBottom: 6 },
  indicaCodigoCaixa: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#FFFFFF', borderRadius: 12, paddingVertical: 13, paddingHorizontal: 16,
    borderWidth: 1, borderColor: '#CBDCD2',
  },
  // Espacamento entre letras porque o codigo vai ser ditado por telefone e
  // copiado a mao: caractere colado no outro e digito trocado.
  indicaCodigo: { fontSize: 21, fontWeight: '700', color: '#302C28', letterSpacing: 3 },
  indicaRodape: { fontSize: 11.5, color: '#756E66', lineHeight: 17, marginTop: 10 },
  assinaturaBox: {
    backgroundColor: '#FDFCFA', borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: '#EAE5DC', alignItems: 'center', gap: 10,
    marginBottom: 8,
  },
  assinaturaImg: { width: '100%', height: 80 },
  assinaturaVazia: { fontSize: 13, color: '#8C857B', fontStyle: 'italic', lineHeight: 19 },
  assinaturaBtn: {
    borderWidth: 1, borderColor: '#497363', borderRadius: 10,
    paddingVertical: 10, paddingHorizontal: 16,
  },
  assinaturaBtnTexto: { color: '#497363', fontWeight: '500', fontSize: 13, lineHeight: 19 },

  // Edit
  editBtn: { paddingVertical: 4, paddingLeft: 12 },
  mensagensLink: {
    backgroundColor: '#FDFCFA', borderRadius: 14, padding: 16, marginBottom: 20,
  },
  mensagensLinkText: { fontSize: 15, fontWeight: '500', color: '#497363', lineHeight: 22 },
  editBtnText: { fontSize: 14, color: '#497363', fontWeight: '600', lineHeight: 20 },

  sairBtn: { alignItems: 'center', marginTop: 24 },
  sairBtnText: { fontSize: 14, color: '#975451', fontWeight: '600', lineHeight: 20 },

  exportarBtn: {
    backgroundColor: '#FDFCFA', borderRadius: 14, padding: 16,
    alignItems: 'center', marginTop: 12, borderWidth: 1, borderColor: '#EAE5DC',
  },
  exportarBtnText: { fontSize: 14, color: '#497363', fontWeight: '500', lineHeight: 20 },
  excluirContaBtn: { alignItems: 'center', marginTop: 16, paddingBottom: 8 },
  versaoTexto: { fontSize: 11.5, color: '#A9A299', textAlign: 'center', marginTop: 18, lineHeight: 16 },
  excluirContaBtnText: { fontSize: 12, color: '#8C857B', fontWeight: '600', textDecorationLine: 'underline', lineHeight: 17 },

  // Edit mode
  label: { fontSize: 13, fontWeight: '600', color: '#302C28', marginBottom: 6, marginTop: 14, lineHeight: 19 },
  input: {
    backgroundColor: '#FDFCFA', borderRadius: 12, paddingHorizontal: 16,
    paddingVertical: 12, fontSize: 15, color: '#302C28',
    borderWidth: 1, borderColor: '#EAE5DC',
  },
  inputTravado: {
    backgroundColor: '#F2EFE9', borderRadius: 12, paddingHorizontal: 16,
    paddingVertical: 12, borderWidth: 1, borderColor: '#E3DED4',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
  },
  inputTravadoTexto: { flex: 1, fontSize: 15, color: '#756E66', lineHeight: 22 },
  ajudaCampo: { fontSize: 12.5, color: '#8C857B', lineHeight: 18, marginTop: 8 },
  inputSelecionadoTexto: { fontSize: 15, color: '#302C28', lineHeight: 22 },
  inputPlaceholderTexto: { fontSize: 15, color: '#756E66', lineHeight: 22 },
  btnRow: { flexDirection: 'row', gap: 12, marginTop: 20 },
  btn: { flex: 1, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  btnCancel: { backgroundColor: '#F1EDE5' },
  btnCancelText: { fontSize: 15, fontWeight: '600', color: '#756E66', lineHeight: 22 },
  btnSave: { backgroundColor: '#497363' },
  btnSaveText: { fontSize: 15, fontWeight: '500', color: '#FFFFFF', lineHeight: 22 },
});
