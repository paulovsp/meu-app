import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { papel, salvia } from '../theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../contexts/AuthContext';

// Autenticação
import LoginScreen from '../screens/LoginScreen';
import CadastroScreen from '../screens/CadastroScreen';
import AvisoPrivacidadeScreen from '../screens/AvisoPrivacidadeScreen';

const CHAVE_POLITICA_ACEITA = '@drsig_politica_privacidade_aceita_v1';

// Principal
import InicioScreen from '../screens/InicioScreen';

// Analisantes
import AnalisantesScreen from '../screens/AnalisantesScreen';
import BuscaScreen from '../screens/BuscaScreen';
import FormularioAnalisanteScreen from '../screens/FormularioAnalisanteScreen';
import DetalheAnalisanteScreen from '../screens/DetalheAnalisanteScreen';

// Registros
import NovoRegistroScreen from '../screens/NovoRegistroScreen';
import DetalheRegistroScreen from '../screens/DetalheRegistroScreen';

// Imagens

// Perfil
import PerfilScreen from '../screens/PerfilScreen';
import AssinaturaScreen from '../screens/AssinaturaScreen';
import MensagensPersonalizadasScreen from '../screens/MensagensPersonalizadasScreen';
import CursosScreen from '../screens/CursosScreen';
import FormularioCursoScreen from '../screens/FormularioCursoScreen';

// Financeiro (Entradas, Saídas, Cobrança, Fiscal)
import AgendaScreen from '../screens/AgendaScreen';
import FinanceiroScreen from '../screens/FinanceiroScreen';
import CobrancaScreen from '../screens/CobrancaScreen';
import DetalheCobrancaSessaoScreen from '../screens/DetalheCobrancaSessaoScreen';
import FiscalScreen from '../screens/FiscalScreen';
import PagamentosScreen from '../screens/PagamentosScreen';
import ConfiguracaoFiscalAutomaticaScreen from '../screens/ConfiguracaoFiscalAutomaticaScreen';
import EditarHorarioScreen from '../screens/DisponibilidadeScreen';
import MarcarHorarioAvulsoScreen from '../screens/MarcarHorarioAvulsoScreen';
import DetalheCompromissoScreen from '../screens/DetalheCompromissoScreen';
import FeriasScreen from '../screens/FeriasScreen';
import FormularioFeriasScreen from '../screens/FormularioFeriasScreen';

// Início — afazeres e relatórios
import AfazeresScreen from '../screens/AfazeresScreen';
import RelatoriosScreen from '../screens/RelatoriosScreen';
import DetalheRelatorioScreen from '../screens/DetalheRelatorioScreen';
import RelatoriosGeraisScreen from '../screens/RelatoriosGeraisScreen';
import IntegracaoWhatsappScreen from '../screens/IntegracaoWhatsappScreen';
import AppsConectadosScreen from '../screens/AppsConectadosScreen';
import SessoesStatusScreen from '../screens/SessoesStatusScreen';

// Dr.Sig Cofre (só existe nessa montagem; ver src/cofre/ehCofre.js)
import CofreScreen from '../screens/CofreScreen';
import { EH_COFRE } from '../cofre/ehCofre';

const Stack = createNativeStackNavigator();

// Header nativo desligado pra tudo — sob o edge-to-edge do Android no
// Expo SDK 54, o header do @react-navigation/native-stack não reserva o
// espaço real que ocupa (desenha por cima do conteúdo em vez de empurrar
// pra baixo), cortando o topo de várias telas. Cada tela agora desenha o
// próprio cabeçalho com <CabecalhoTela/> (src/components/CabecalhoTela.js),
// que calcula sua altura sozinho — determinístico, sem depender de como o
// Android decide posicionar o header nativo.
const screenOptions = {
  headerShown: false,
  contentStyle: { backgroundColor: papel.base },
  animation: 'slide_from_right',
};

function AuthStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Cadastro" component={CadastroScreen} />
    </Stack.Navigator>
  );
}

function AppStackNavigator() {
  return (
    <Stack.Navigator initialRouteName="Home" screenOptions={screenOptions}>
      {/* Home */}
      <Stack.Screen name="Home" component={InicioScreen} />

      {/* Pacientes */}
      <Stack.Screen
        name="Patients"
        component={AnalisantesScreen}
        options={{ title: 'Clientes' }}
      />

      <Stack.Screen
        name="Busca"
        component={BuscaScreen}
        options={{ title: 'Busca Dr.Sig' }}
      />

      <Stack.Screen name="PatientForm" component={FormularioAnalisanteScreen} />

      <Stack.Screen name="PatientDetail" component={DetalheAnalisanteScreen} />

      {/* Registros */}
      <Stack.Screen
        name="AddRecord"
        component={NovoRegistroScreen}
        options={{ title: 'Adicionar Registro' }}
      />

      <Stack.Screen
        name="RecordDetail"
        component={DetalheRegistroScreen}
        options={{ title: 'Registro' }}
      />

      {/* Perfil */}
      <Stack.Screen
        name="UserProfile"
        component={PerfilScreen}
        options={{ title: 'Meu Perfil' }}
      />

      <Stack.Screen
        name="Assinatura"
        component={AssinaturaScreen}
        options={{ title: 'Assinatura' }}
      />

      <Stack.Screen
        name="MensagensPersonalizadas"
        component={MensagensPersonalizadasScreen}
        options={{ title: 'Mensagens personalizadas' }}
      />

      <Stack.Screen
        name="Cursos"
        component={CursosScreen}
        options={{ title: 'Meus cursos' }}
      />

      <Stack.Screen
        name="FormularioCurso"
        component={FormularioCursoScreen}
        options={{ title: 'Curso' }}
      />

      {/* Início */}
      <Stack.Screen
        name="Afazeres"
        component={AfazeresScreen}
        options={{ title: 'Afazeres' }}
      />

      <Stack.Screen
        name="Relatorios"
        component={RelatoriosScreen}
        options={{ title: 'Relatórios' }}
      />

      <Stack.Screen
        name="DetalheRelatorio"
        component={DetalheRelatorioScreen}
        options={{ title: 'Relatório' }}
      />

      <Stack.Screen
        name="RelatoriosGerais"
        component={RelatoriosGeraisScreen}
        options={{ title: 'Relatórios gerais' }}
      />

      {/* Financeiro */}
      <Stack.Screen
        name="Agenda"
        component={AgendaScreen}
        options={{ title: 'Agenda' }}
      />

      <Stack.Screen
        name="Financeiro"
        component={FinanceiroScreen}
        options={{ title: 'Financeiro' }}
      />

      <Stack.Screen
        name="Cobranca"
        component={CobrancaScreen}
        options={{ title: 'Recebíveis' }}
      />

      <Stack.Screen
        name="DetalheCobrancaSessao"
        component={DetalheCobrancaSessaoScreen}
        options={{ title: 'Cobrança por sessão' }}
      />

      <Stack.Screen
        name="Fiscal"
        component={FiscalScreen}
        options={{ title: 'Fiscal' }}
      />

      <Stack.Screen
        name="Pagamentos"
        component={PagamentosScreen}
        options={{ title: 'Pagamentos' }}
      />

      <Stack.Screen
        name="ConfiguracaoFiscalAutomatica"
        component={ConfiguracaoFiscalAutomaticaScreen}
        options={{ title: 'Envio automático' }}
      />

      <Stack.Screen
        name="EditarHorario"
        component={EditarHorarioScreen}
        options={{ title: 'Editar Horário' }}
      />

      <Stack.Screen
        name="MarcarHorarioAvulso"
        component={MarcarHorarioAvulsoScreen}
        options={{ title: 'Marcar horário' }}
      />

      <Stack.Screen
        name="DetalheCompromisso"
        component={DetalheCompromissoScreen}
        options={{ title: 'Compromisso' }}
      />

      <Stack.Screen name="Ferias" component={FeriasScreen} />
      <Stack.Screen name="FormularioFerias" component={FormularioFeriasScreen} />

      <Stack.Screen name="SessoesStatus" component={SessoesStatusScreen} />
      <Stack.Screen name="AppsConectados" component={AppsConectadosScreen} />
      <Stack.Screen name="IntegracaoWhatsapp" component={IntegracaoWhatsappScreen} />
      {EH_COFRE ? <Stack.Screen name="Cofre" component={CofreScreen} /> : null}
    </Stack.Navigator>
  );
}

export default function AppNavigator() {
  const { session, loading } = useAuth();
  const [politicaAceita, setPoliticaAceita] = useState(null);

  useEffect(() => {
    // Mesmo cuidado do AuthContext: `politicaAceita === null` é o estado de
    // "ainda carregando" e trava a tela num spinner. Sem `.catch`, uma falha
    // de leitura do AsyncStorage deixava o app parado ali pra sempre.
    // Falhar aqui significa "não sei se aceitou" — e a saída segura é
    // mostrar o aviso de privacidade de novo, nunca pular.
    AsyncStorage.getItem(CHAVE_POLITICA_ACEITA)
      .then((valor) => setPoliticaAceita(valor === 'true'))
      .catch(() => setPoliticaAceita(false));
  }, []);

  function aceitarPolitica() {
    AsyncStorage.setItem(CHAVE_POLITICA_ACEITA, 'true');
    setPoliticaAceita(true);
  }

  if (loading || politicaAceita === null) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={salvia.tinta} />
      </View>
    );
  }

  if (!session && !politicaAceita) {
    return <AvisoPrivacidadeScreen onAceitar={aceitarPolitica} />;
  }

  return session ? <AppStackNavigator /> : <AuthStackNavigator />;
}
