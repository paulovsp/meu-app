// ─── A casca da versão de computador ────────────────────────────────────
//
// No computador o menu fica sempre à mostra, à esquerda, como em qualquer
// programa: Início, Agenda, Afazeres, as telas da Clínica e do Financeiro,
// e o perfil no pé. A tela escolhida aparece ao lado.
//
// Clicar num item do menu volta à Início (por baixo) e abre a tela: o
// "voltar" de qualquer tela do menu leva à Início, e nunca se empilham
// dezenas de telas por ter clicado no menu várias vezes.
//
// As telas que já foram redesenhadas para o computador (Início, Clientes,
// Agenda) usam a largura toda. As outras continuam numa coluna central,
// do tamanho que elas foram pensadas.
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, Image, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StackActions } from '@react-navigation/native';
import { navigationRef } from '../navigation/navigationRef';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../services/supabase';
import { CLINICA_BUTTONS, ADMIN_BUTTONS } from '../constants/menuBotoes';
import { temArquivo, VERSAO_COMPLETA, MENSAGEM_SO_NA_VERSAO_COMPLETA } from '../services/versao';
import { assinaturaEstaAtiva, MENSAGEM_ASSINATURA_INATIVA } from '../services/assinatura';
import { papel, tinta, salvia } from '../theme';
import { LARGURA_MAXIMA_WEB, LARGURA_MENU_WEB, estilosSemEscala } from './larguraMaxima';
import { podeInstalar, aoMudarConvite, instalar } from './instalarNoComputador';
import { voltarRegistrado, tituloRegistrado, aoMudarRegistro } from './voltarDaTela';
// Dr.Sig Cofre (fora dele, EH_COFRE é false e useCofre devolve null).
import { EH_COFRE } from '../cofre/ehCofre';
import useCofre from '../cofre/useCofre';

const TOPO = [
  { id: 'inicio', icon: 'home-outline', label: 'Início', screen: 'Home' },
  { id: 'agenda', icon: 'calendar-outline', label: 'Agenda', screen: 'Agenda' },
  { id: 'afazeres', icon: 'checkbox-outline', label: 'Afazeres', screen: 'Afazeres' },
];

// Telas que pertencem a um item do menu (para ele ficar marcado).
const SECAO_DA_TELA = {
  Home: 'Home',
  Agenda: 'Agenda', EditarHorario: 'Agenda', MarcarHorarioAvulso: 'Agenda',
  DetalheCompromisso: 'Agenda', Ferias: 'Agenda', FormularioFerias: 'Agenda',
  Afazeres: 'Afazeres',
  Patients: 'Patients', PatientDetail: 'Patients', PatientForm: 'Patients',
  AddRecord: 'AddRecord', RecordDetail: 'Patients',
  Relatorios: 'Relatorios', DetalheRelatorio: 'Relatorios', RelatoriosGerais: 'Relatorios',
  Busca: 'Busca',
  Financeiro: 'Financeiro', Pagamentos: 'Pagamentos',
  Cobranca: 'Cobranca', DetalheCobrancaSessao: 'Cobranca',
  Fiscal: 'Fiscal', ConfiguracaoFiscalAutomatica: 'Fiscal',
  UserProfile: 'UserProfile', Assinatura: 'UserProfile', MensagensPersonalizadas: 'UserProfile',
  Cursos: 'UserProfile', FormularioCurso: 'UserProfile', AppsConectados: 'UserProfile',
  IntegracaoWhatsapp: 'UserProfile', SessoesStatus: 'Home', Cofre: 'Cofre',
};

// Nome de cada tela na trilha de cima (quando a tela não diz o próprio).
const NOME_DA_TELA = {
  Home: 'Início', Agenda: 'Agenda', EditarHorario: 'Horário', MarcarHorarioAvulso: 'Horário avulso',
  DetalheCompromisso: 'Compromisso', Ferias: 'Férias', FormularioFerias: 'Marcar férias',
  Afazeres: 'Afazeres', Patients: 'Clientes', PatientDetail: 'Cliente', PatientForm: 'Ficha do cliente',
  AddRecord: 'Novo registro', RecordDetail: 'Registro', Relatorios: 'Relatórios',
  DetalheRelatorio: 'Relatório', RelatoriosGerais: 'Relatório da clínica', Busca: 'Busca Dr.Sig',
  Financeiro: 'Entradas', Pagamentos: 'Saídas', Cobranca: 'Cobrança',
  DetalheCobrancaSessao: 'Sessões a cobrar', Fiscal: 'Fiscal',
  ConfiguracaoFiscalAutomatica: 'Envio automático', UserProfile: 'Meu perfil',
  Assinatura: 'Assinatura', MensagensPersonalizadas: 'Mensagens personalizadas',
  Cursos: 'Meus cursos', FormularioCurso: 'Curso', AppsConectados: 'Apps conectados',
  IntegracaoWhatsapp: 'WhatsApp', SessoesStatus: 'Sessões sem relato', Cofre: 'Cofre',
};

// Grupo do menu a que a tela pertence, escrito antes dela na trilha.
const GRUPO_DA_SECAO = {
  Patients: 'Clínica', AddRecord: 'Clínica', Relatorios: 'Clínica', Busca: 'Clínica',
  Financeiro: 'Financeiro', Pagamentos: 'Financeiro', Cobranca: 'Financeiro', Fiscal: 'Financeiro',
};

function nomeDaRota(r) {
  const registrado = tituloRegistrado(r.key);
  if (registrado) return registrado;
  if (r.name === 'PatientDetail' && r.params?.paciente?.nome) return r.params.paciente.nome;
  return NOME_DA_TELA[r.name] || r.name;
}

// A barra de cima: voltar sempre no mesmo lugar, e a trilha de onde se
// está. Cada pedaço da trilha leva de volta àquela tela.
function BarraDeCima() {
  const [, setVersao] = useState(0);
  useEffect(() => {
    const mexeu = () => setVersao((v) => v + 1);
    const tirarA = aoMudarRegistro(mexeu);
    const tirarB = navigationRef.addListener('state', mexeu);
    return () => { tirarA(); tirarB && tirarB(); };
  }, []);

  if (!navigationRef.isReady()) return null;
  const estado = navigationRef.getRootState();
  // A pilha das telas do app (dentro do navegador de telas principal).
  let pilha = estado;
  while (pilha?.routes?.[pilha.index]?.state) pilha = pilha.routes[pilha.index].state;
  const rotas = pilha?.routes || [];
  if (!rotas.length) return null;
  const atual = rotas[rotas.length - 1];
  const naInicio = rotas.length === 1 && atual.name === 'Home';

  function voltar() {
    const proprio = voltarRegistrado(atual.key);
    if (proprio) { proprio(); return; }
    if (navigationRef.canGoBack()) navigationRef.goBack();
    else navigationRef.navigate('Home');
  }

  function irPara(i) {
    const quantas = rotas.length - 1 - i;
    if (quantas > 0) navigationRef.dispatch(StackActions.pop(quantas));
  }

  const grupo = GRUPO_DA_SECAO[SECAO_DA_TELA[rotas[1]?.name]] || null;

  return (
    <View style={s.barra}>
      {naInicio ? null : (
        <Pressable
          onPress={voltar}
          accessibilityRole="button"
          accessibilityLabel="Voltar para a tela anterior"
          style={({ hovered }) => [s.voltar, hovered && s.voltarHover]}
        >
          <Ionicons name="arrow-back" size={16} color={tinta.t900} />
          <Text style={s.voltarTxt}>Voltar</Text>
        </Pressable>
      )}
      <View style={s.trilha} accessibilityRole="navigation" accessibilityLabel="Onde você está">
        {rotas.map((r, i) => {
          const ultima = i === rotas.length - 1;
          return (
            <View key={r.key} style={s.trilhaPedaco}>
              {i === 1 && grupo ? (
                <>
                  <Text style={s.trilhaGrupo}>{grupo}</Text>
                  <Ionicons name="chevron-forward" size={12} color={tinta.t400} />
                </>
              ) : null}
              {ultima ? (
                <Text style={s.trilhaAtual} numberOfLines={1}>{nomeDaRota(r)}</Text>
              ) : (
                <>
                  <Pressable onPress={() => irPara(i)} accessibilityRole="link" style={({ hovered }) => [s.trilhaLink, hovered && s.trilhaLinkHover]}>
                    <Text style={s.trilhaLinkTxt} numberOfLines={1}>{nomeDaRota(r)}</Text>
                  </Pressable>
                  <Ionicons name="chevron-forward" size={12} color={tinta.t400} />
                </>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

// Telas que já têm desenho próprio para o computador e usam a largura toda.
const TELAS_LARGAS = new Set([
  'Home', 'Patients', 'Agenda', 'Financeiro', 'Cobranca', 'Pagamentos', 'Fiscal',
  'AddRecord', 'Relatorios', 'RelatoriosGerais', 'Busca', 'Afazeres', 'UserProfile', 'Cofre',
]);

function rotaAtual() {
  if (!navigationRef.isReady()) return null;
  return navigationRef.getCurrentRoute()?.name || null;
}

// O item do menu aceso é o da seção de onde se veio: a primeira tela da
// pilha depois da Início (Meu perfil › Sessões sem relato acende Meu
// perfil; Início › Sessões sem relato acende Início).
function secaoDaPilha() {
  if (!navigationRef.isReady()) return null;
  let pilha = navigationRef.getRootState();
  while (pilha?.routes?.[pilha.index]?.state) pilha = pilha.routes[pilha.index].state;
  const rotas = (pilha?.routes || []).slice(0, (pilha?.index ?? 0) + 1);
  for (const r of rotas) {
    const sec = SECAO_DA_TELA[r.name];
    if (sec && sec !== 'Home') return sec;
  }
  return rotas.length ? 'Home' : null;
}

function iniciais(nome) {
  return (nome || '?').split(' ').filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

function ItemMenu({ item, ativo, travado, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={travado ? `${item.label} (só na versão completa)` : item.label}
      style={({ hovered }) => [s.item, hovered && s.itemHover, ativo && s.itemAtivo]}
    >
      <Ionicons name={item.icon} size={18} color={ativo ? salvia.funda : tinta.t700} />
      <Text style={[s.itemTexto, ativo && s.itemTextoAtivo]} numberOfLines={1}>{item.label}</Text>
      {travado ? <Ionicons name="lock-closed" size={12} color={tinta.t400} /> : null}
    </Pressable>
  );
}

export default function CascaComputador({ children }) {
  const { session, sairLocalmente } = useAuth();
  const [rota, setRota] = useState(null);
  const [secaoPilha, setSecaoPilha] = useState(null);
  const [perfil, setPerfil] = useState(null);
  const [instalavel, setInstalavel] = useState(podeInstalar() && !EH_COFRE);
  const cofre = useCofre(sairLocalmente);

  useEffect(() => aoMudarConvite(() => setInstalavel(podeInstalar() && !EH_COFRE)), []);

  useEffect(() => {
    const atualizar = () => { setRota(rotaAtual()); setSecaoPilha(secaoDaPilha()); };
    atualizar();
    const tirar = navigationRef.addListener('state', atualizar);
    const t = setInterval(() => { if (navigationRef.isReady()) { atualizar(); clearInterval(t); } }, 200);
    return () => { tirar && tirar(); clearInterval(t); };
  }, []);

  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) { setPerfil(null); return undefined; }
    let cancelado = false;
    supabase.from('profiles').select('nome, avatar_url, assinatura_versao').eq('id', userId).maybeSingle()
      .then(({ data }) => { if (!cancelado) setPerfil(data || null); })
      .catch(() => {});
    return () => { cancelado = true; };
  }, [userId, rota === 'UserProfile']);

  // Fora da conta (entrar, cadastro, aviso de privacidade): sem menu, e a
  // tela fica na coluna central.
  if (!session) {
    // Entrada e cadastro ocupam a tela inteira (PainelEntrada divide em duas).
    const inteira = rota === 'Login' || rota === 'Cadastro';
    return <View style={inteira ? s.telaInteira : s.colunaSemMenu}>{children}</View>;
  }

  const versao = perfil?.assinatura_versao === 'agenda' ? 'agenda' : VERSAO_COMPLETA;
  const secao = secaoPilha || SECAO_DA_TELA[rota] || null;
  const larga = TELAS_LARGAS.has(rota);

  async function abrir(item) {
    if (!navigationRef.isReady()) return;
    if (item.exigeArquivo && !temArquivo(versao)) {
      Alert.alert('Só na versão completa', MENSAGEM_SO_NA_VERSAO_COMPLETA);
      return;
    }
    if (item.bloqueiaSemAssinatura && !(await assinaturaEstaAtiva())) {
      Alert.alert('Assinatura inativa', MENSAGEM_ASSINATURA_INATIVA);
      return;
    }
    if (rotaAtual() === item.screen) return;
    if (navigationRef.canGoBack()) navigationRef.dispatch(StackActions.popToTop());
    if (item.screen !== 'Home') navigationRef.navigate(item.screen);
  }

  function sair() {
    if (EH_COFRE) {
      Alert.alert('Trancar o cofre', 'Tudo já está gravado. Para abrir de novo, será pedida a senha do cofre.', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Trancar', onPress: () => sairLocalmente() },
      ]);
      return;
    }
    Alert.alert('Sair', 'Tem certeza que deseja sair da sua conta?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: () => sairLocalmente() },
    ]);
  }

  return (
    <View style={s.raiz}>
      <View style={s.menu} accessibilityRole="navigation" accessibilityLabel="Menu principal">
        <ScrollView contentContainerStyle={s.menuRolagem} showsVerticalScrollIndicator={false}>
          <View style={s.marcaLinha}>
            <Text style={s.marca}>Dr.Sig</Text>
            {EH_COFRE ? (
              <View style={s.seloCofre}>
                <Ionicons name="lock-closed" size={11} color="#FFFFFF" />
                <Text style={s.seloCofreTxt}>Cofre</Text>
              </View>
            ) : null}
          </View>
          {TOPO.map((item) => (
            <ItemMenu key={item.id} item={item} ativo={secao === item.screen} onPress={() => abrir(item)} />
          ))}
          <Text style={s.grupo}>CLÍNICA</Text>
          {CLINICA_BUTTONS.map((item) => (
            <ItemMenu
              key={item.id}
              item={item}
              ativo={secao === item.screen}
              travado={item.exigeArquivo && !temArquivo(versao)}
              onPress={() => abrir(item)}
            />
          ))}
          <Text style={s.grupo}>FINANCEIRO</Text>
          {ADMIN_BUTTONS.map((item) => (
            <ItemMenu key={item.id} item={item} ativo={secao === item.screen} onPress={() => abrir(item)} />
          ))}
        </ScrollView>

        <View style={s.pe}>
          {instalavel ? (
            <Pressable
              onPress={instalar}
              accessibilityRole="button"
              style={({ hovered }) => [s.instalar, hovered && s.instalarHover]}
            >
              <Ionicons name="download-outline" size={16} color={salvia.funda} />
              <Text style={s.instalarTxt}>Instalar no computador</Text>
            </Pressable>
          ) : null}
          {cofre ? (
            <Pressable
              onPress={() => abrir({ screen: 'Cofre' })}
              accessibilityRole="link"
              accessibilityLabel={cofre.precisaDeCopia ? 'Cofre: fazer cópia de segurança' : 'Cofre'}
              style={({ hovered }) => [s.item, hovered && s.itemHover, secao === 'Cofre' && s.itemAtivo]}
            >
              <Ionicons
                name={cofre.erroGravacao ? 'alert-circle' : 'lock-closed-outline'}
                size={18}
                color={cofre.erroGravacao ? '#975451' : (secao === 'Cofre' ? salvia.funda : tinta.t700)}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[s.itemTexto, secao === 'Cofre' && s.itemTextoAtivo]} numberOfLines={1}>Cofre</Text>
                {cofre.erroGravacao ? <Text style={s.avisoCofre} numberOfLines={1}>Gravação falhou</Text>
                  : cofre.precisaDeCopia ? <Text style={s.avisoCofre} numberOfLines={1}>Fazer cópia de segurança</Text> : null}
              </View>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => abrir({ screen: 'UserProfile' })}
            accessibilityRole="link"
            accessibilityLabel="Meu perfil"
            style={({ hovered }) => [s.perfil, hovered && s.itemHover, secao === 'UserProfile' && s.itemAtivo]}
          >
            <View style={s.avatar}>
              {perfil?.avatar_url
                ? <Image source={{ uri: perfil.avatar_url }} style={s.avatarImg} />
                : <Text style={s.avatarTxt}>{iniciais(perfil?.nome)}</Text>}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.perfilNome} numberOfLines={1}>{perfil?.nome || 'Meu perfil'}</Text>
              <Text style={s.perfilSub}>Meu perfil</Text>
            </View>
          </Pressable>
          <Pressable
            onPress={sair}
            accessibilityRole="button"
            style={({ hovered }) => [s.sair, hovered && s.itemHover]}
          >
            <Ionicons name={EH_COFRE ? 'lock-closed-outline' : 'log-out-outline'} size={16} color={tinta.t500} />
            <Text style={s.sairTxt}>{EH_COFRE ? 'Trancar' : 'Sair'}</Text>
          </Pressable>
        </View>
      </View>

      <View style={s.conteudo}>
        <BarraDeCima />
        <View style={[s.colunaConteudo, !larga && s.colunaEstreita]}>
          {children}
        </View>
      </View>
    </View>
  );
}

const s = estilosSemEscala({
  raiz: { flex: 1, flexDirection: 'row', backgroundColor: papel.base, height: '100%' },
  menu: {
    width: LARGURA_MENU_WEB, flexShrink: 0, backgroundColor: papel.alto,
    borderRightWidth: 1, borderRightColor: papel.linha,
  },
  menuRolagem: { paddingHorizontal: 14, paddingTop: 22, paddingBottom: 12 },
  marca: {
    fontSize: 26, fontWeight: '600', fontStyle: 'italic', color: salvia.funda,
    letterSpacing: -0.5, paddingHorizontal: 12, paddingBottom: 18,
  },
  marcaLinha: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  seloCofre: {
    flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: salvia.funda,
    borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 18,
  },
  seloCofreTxt: { fontSize: 11, fontWeight: '700', color: '#FFFFFF', letterSpacing: 0.5 },
  avisoCofre: { fontSize: 11, color: '#7D6540', marginTop: 1 },
  grupo: {
    fontSize: 11, fontWeight: '600', letterSpacing: 1.5, color: tinta.t500,
    paddingHorizontal: 12, paddingTop: 18, paddingBottom: 6,
  },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: 12, height: 38,
    paddingHorizontal: 12, borderRadius: 8, cursor: 'pointer',
  },
  itemHover: { backgroundColor: papel.veu },
  itemAtivo: { backgroundColor: salvia.veu },
  itemTexto: { flex: 1, fontSize: 14, color: tinta.t700 },
  itemTextoAtivo: { color: salvia.funda, fontWeight: '600' },
  pe: { borderTopWidth: 1, borderTopColor: papel.linha, padding: 10, gap: 2 },
  perfil: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 8, cursor: 'pointer',
  },
  avatar: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: salvia.tinta,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  avatarImg: { width: 32, height: 32 },
  avatarTxt: { color: '#FFFFFF', fontWeight: '600', fontSize: 12 },
  perfilNome: { fontSize: 14, fontWeight: '600', color: tinta.t900 },
  perfilSub: { fontSize: 12, color: tinta.t500 },
  instalar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 34, paddingHorizontal: 12,
    borderRadius: 8, backgroundColor: salvia.veu, marginBottom: 6, cursor: 'pointer',
  },
  instalarHover: { backgroundColor: '#D6E9DF' },
  instalarTxt: { fontSize: 13, fontWeight: '600', color: salvia.funda },
  sair: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 32,
    paddingHorizontal: 12, borderRadius: 8, cursor: 'pointer',
  },
  sairTxt: { fontSize: 13, color: tinta.t500 },
  conteudo: { flex: 1, minWidth: 0, backgroundColor: papel.base },
  barra: {
    flexDirection: 'row', alignItems: 'center', gap: 14, height: 48, paddingHorizontal: 20,
    backgroundColor: papel.alto, borderBottomWidth: 1, borderBottomColor: papel.linha,
  },
  voltar: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12,
    borderRadius: 8, borderWidth: 1, borderColor: papel.linhaForte, backgroundColor: papel.puro, cursor: 'pointer',
  },
  voltarHover: { backgroundColor: papel.veu },
  voltarTxt: { fontSize: 13, fontWeight: '600', color: tinta.t900 },
  trilha: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  trilhaPedaco: { flexDirection: 'row', alignItems: 'center', gap: 6, marginRight: 6, flexShrink: 1, minWidth: 0 },
  trilhaGrupo: { fontSize: 13, color: tinta.t500 },
  trilhaLink: { borderRadius: 6, paddingHorizontal: 4, paddingVertical: 2, cursor: 'pointer' },
  trilhaLinkHover: { backgroundColor: papel.veu },
  trilhaLinkTxt: { fontSize: 13, color: salvia.funda, fontWeight: '500' },
  trilhaAtual: { fontSize: 13, color: tinta.t900, fontWeight: '600' },
  colunaConteudo: { flex: 1, width: '100%', alignSelf: 'center', overflow: 'hidden' },
  colunaEstreita: {
    maxWidth: LARGURA_MAXIMA_WEB, borderLeftWidth: 1, borderRightWidth: 1, borderColor: papel.linha,
  },
  telaInteira: { flex: 1, width: '100%', backgroundColor: papel.base, overflow: 'hidden' },
  colunaSemMenu: {
    flex: 1, width: '100%', maxWidth: LARGURA_MAXIMA_WEB, alignSelf: 'center',
    backgroundColor: papel.base, overflow: 'hidden',
  },
});
