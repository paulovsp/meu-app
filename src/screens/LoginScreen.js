import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Keyboard, ScrollView, Alert, Platform,
  StatusBar, Modal, ActivityIndicator,
} from 'react-native';
import PainelEntrada from '../components/PainelEntrada';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Defs, LinearGradient, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../services/supabase';
import { loginBiometricoEstaAtivo, obterEmailBiometrico, entrarComBiometria } from '../services/biometria';
import { solicitarRedefinicaoSenha } from '../services/conta';
import { mensagemDeErro } from '../services/erros';
import { CONTA_DEMONSTRACAO, AVISO_DEMONSTRACAO } from '../services/demonstracao';

const COLORS = {
  bg: '#F7F5F0',
  accent: '#6B9E8A',
  accentMid: '#A8CBBA',
  btnBlue: '#497363',
  btnLight: '#4E7767',
  textDark: '#302C28',
  textMid: '#756E66',
};

const HEADER_H = 220;

function HeaderWave() {
  return (
    <Svg width="100%" height={Platform.OS === 'web' ? '100%' : HEADER_H} style={StyleSheet.absoluteFill} viewBox="0 0 390 220" preserveAspectRatio={Platform.OS === 'web' ? 'none' : undefined}>
      <Defs>
        <LinearGradient id="g1" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={COLORS.accent} stopOpacity="1" />
          <Stop offset="1" stopColor={COLORS.accentMid} stopOpacity="1" />
        </LinearGradient>
      </Defs>
      <Path
        d="M0,220 L390,220 L390,120 C320,105 250,145 180,115 C110,85 50,130 0,110 Z"
        fill="url(#g1)"
      />
    </Svg>
  );
}

export default function LoginScreen({ navigation }) {
  const [entrandoDemo, setEntrandoDemo] = useState(false);

  async function entrarComoDemonstracao() {
    setEntrandoDemo(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: CONTA_DEMONSTRACAO.email,
        password: CONTA_DEMONSTRACAO.senha,
      });
      if (error) throw error;
      // O aviso vem DEPOIS de entrar, e nao antes: quem toca no botao quer
      // ver o app, nao ler um termo. O que importa saber — que e ficticio e
      // que nada pode ser alterado — cabe numa tela so, ja la dentro.
      Alert.alert('Consultório de demonstração', AVISO_DEMONSTRACAO);
    } catch (e) {
      Alert.alert(
        'Não foi possível abrir a demonstração',
        (e && e.message) || 'Tente de novo em instantes.'
      );
    } finally {
      setEntrandoDemo(false);
    }
  }

  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [entrando, setEntrando] = useState(false);
  const [entrandoComDigital, setEntrandoComDigital] = useState(false);
  const [modalEsqueciVisivel, setModalEsqueciVisivel] = useState(false);
  const [emailEsqueci, setEmailEsqueci] = useState('');
  const [enviandoEsqueci, setEnviandoEsqueci] = useState(false);

  // Teclado na tela de entrada.
  //
  // Antes era um KeyboardAvoidingView. No Android (SDK 54, edge-to-edge) ele
  // às vezes não devolvia o espaço quando o teclado era fechado pelo botão
  // de voltar, e a rolagem ficava onde o teclado tinha deixado: a tela
  // continuava "subida". Aqui o espaço do teclado é controlado à mão — entra
  // quando o teclado abre, sai quando fecha — e, ao fechar, a tela volta
  // sozinha para o topo, como estava antes de tocar no campo.
  const [alturaTeclado, setAlturaTeclado] = useState(0);
  const rolagemRef = useRef(null);
  useEffect(() => {
    const abriu = Keyboard.addListener('keyboardDidShow', (e) => {
      setAlturaTeclado(e?.endCoordinates?.height || 0);
    });
    const fechou = Keyboard.addListener('keyboardDidHide', () => {
      setAlturaTeclado(0);
      rolagemRef.current?.scrollTo({ y: 0, animated: true });
    });
    return () => { abriu.remove(); fechou.remove(); };
  }, []);

  useEffect(() => {
    (async () => {
      if (await loginBiometricoEstaAtivo()) {
        const emailSalvo = await obterEmailBiometrico();
        if (emailSalvo) setEmail(emailSalvo);
      }
    })();
  }, []);

  async function handleEntrarComDigital() {
    setEntrandoComDigital(true);
    try {
      const { error } = await entrarComBiometria();
      if (error?.naoConfigurado) {
        Alert.alert(
          'Nenhuma conta com digital neste aparelho',
          'Você ainda não ativou o login por digital aqui. Crie uma conta, ou entre com e-mail e senha e ative em Perfil → Segurança.',
          [
            { text: 'Entrar com e-mail', style: 'cancel' },
            { text: 'Criar conta', onPress: () => navigation.navigate('Cadastro') },
          ]
        );
      } else if (error) {
        Alert.alert('Não foi possível entrar', mensagemDeErro(error));
      }
    } finally {
      setEntrandoComDigital(false);
    }
  }

  // Não navega manualmente daqui — o AuthContext detecta a sessão nova
  // (onAuthStateChange) e o AppNavigator troca sozinho pra stack principal.
  async function handleEntrar() {
    const emailTrim = email.trim();
    if (!emailTrim || !senha) {
      Alert.alert('Campos obrigatórios', 'Informe e-mail e senha.');
      return;
    }

    setEntrando(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: emailTrim,
        password: senha,
      });
      if (error) {
        // O Supabase responde em inglês, e a tela repassava. "Email not
        // confirmed" foi lido por uma testadora como "não reconhece meu
        // e-mail" (21/09/2026): a conta existia, faltava o clique no
        // e-mail de boas-vindas. Cada caso ganha a frase certa e, quando
        // falta confirmar, o botão que resolve.
        const bruta = String(error.message || '');
        if (/not confirmed/i.test(bruta)) {
          Alert.alert(
            'Falta confirmar o e-mail',
            `Sua conta existe, mas o e-mail ${emailTrim} ainda não foi confirmado. `
              + 'Abra o e-mail "Bem-vindo(a) ao Dr.Sig — confirme seu cadastro" e toque em '
              + 'Confirmar minha conta. Não achou? Veja a caixa de spam, ou peça um novo.',
            [
              { text: 'Fechar', style: 'cancel' },
              { text: 'Reenviar e-mail', onPress: () => reenviarConfirmacao(emailTrim) },
            ],
          );
        } else if (/invalid login credentials/i.test(bruta)) {
          Alert.alert(
            'Não foi possível entrar',
            'E-mail ou senha não conferem. Se você ainda não criou a conta, toque em '
              + 'Criar conta; se esqueceu a senha, use "Esqueceu a senha?".',
          );
        } else {
          Alert.alert('Não foi possível entrar', mensagemDeErro(error, bruta));
        }
      }
    } catch (err) {
      Alert.alert('Erro', 'Não foi possível conectar. Tente novamente.');
    } finally {
      setEntrando(false);
    }
  }

  // Manda de novo o e-mail de boas-vindas com o botão de confirmar. Passa
  // pelo mesmo gancho de e-mail do cadastro (auth-send-email), então chega
  // igual ao primeiro.
  async function reenviarConfirmacao(emailConta) {
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email: emailConta });
      if (error) throw error;
      Alert.alert(
        'E-mail reenviado',
        `Mandamos de novo o e-mail de confirmação para ${emailConta}. Toque em Confirmar minha conta e volte aqui para entrar.`,
      );
    } catch (e) {
      Alert.alert('Não foi possível reenviar', mensagemDeErro(e));
    }
  }

  function abrirModalEsqueci() {
    setEmailEsqueci(email.trim());
    setModalEsqueciVisivel(true);
  }

  async function handleEnviarRedefinicao() {
    const emailTrim = emailEsqueci.trim();
    if (!emailTrim || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      Alert.alert('E-mail inválido', 'Informe o e-mail da sua conta.');
      return;
    }
    setEnviandoEsqueci(true);
    try {
      await solicitarRedefinicaoSenha(emailTrim);
      setModalEsqueciVisivel(false);
      Alert.alert(
        'Verifique seu e-mail',
        'Se esse e-mail tiver uma conta no Dr.Sig, você vai receber um link pra escolher uma nova senha.'
      );
    } catch (err) {
      Alert.alert('Não foi possível enviar', mensagemDeErro(err));
    } finally {
      setEnviandoEsqueci(false);
    }
  }

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.accent} />

      {Platform.OS === 'web' ? null : (
      <View style={s.headerWrap}>
        <HeaderWave />
        <View style={s.headerContent}>
          <Text style={s.appName}>Dr.Sig</Text>
          <Text style={s.appSub}>O seu Assistente Clínico</Text>
        </View>
      </View>
      )}

      <PainelEntrada>
      <View style={{ flex: 1, paddingBottom: alturaTeclado }}>
        <ScrollView
          ref={rolagemRef}
          style={s.scroll}
          contentContainerStyle={s.scrollInner}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={s.title}>Boas vindas!</Text>
          <Text style={s.subtitle}>Entre com seu e-mail e senha.</Text>

          {Platform.OS !== 'web' && (<>
          <TouchableOpacity
            style={[s.btnDigital, entrandoComDigital && { opacity: 0.7 }]}
            onPress={handleEntrarComDigital}
            disabled={entrandoComDigital}
          >
            <Ionicons name="finger-print" size={22} color="#FFFFFF" />
            <Text style={s.btnDigitalText}>
              {entrandoComDigital ? 'Confirmando...' : 'Entrar com digital'}
            </Text>
          </TouchableOpacity>
          <Text style={s.ouTexto}>ou entre com e-mail e senha</Text>
          </>)}

          <Text style={s.label}>E-mail</Text>
          <TextInput
            style={s.input}
            value={email}
            onChangeText={setEmail}
            placeholder="Ex: sigmund.freud@email.com"
            placeholderTextColor="#756E66"
            keyboardType="email-address"
            autoCapitalize="none"
            autoFocus
          />

          <Text style={s.label}>Senha</Text>
          <View style={s.senhaRow}>
            <TextInput
              style={[s.input, { flex: 1 }]}
              value={senha}
              onChangeText={setSenha}
              placeholder="Sua senha"
              placeholderTextColor="#756E66"
              secureTextEntry={!mostrarSenha}
              // Computador: Enter na senha entra.
              onSubmitEditing={Platform.OS === 'web' ? handleEntrar : undefined}
            />
            <TouchableOpacity style={s.olhoBtn} onPress={() => setMostrarSenha((v) => !v)}>
              <Ionicons name={mostrarSenha ? 'eye-off-outline' : 'eye-outline'} size={22} color={COLORS.textMid} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={s.linkEsqueci} onPress={abrirModalEsqueci}>
            <Text style={s.linkEsqueciTexto}>Esqueceu a senha?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.btn, entrando && { opacity: 0.7 }]}
            onPress={handleEntrar}
            disabled={entrando}
          >
            <Text style={s.btnText}>{entrando ? 'Entrando...' : 'Entrar'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={s.linkCadastro} onPress={() => navigation.navigate('Cadastro')}>
            <Text style={s.linkCadastroTexto}>Ainda não tem conta? Criar conta</Text>
          </TouchableOpacity>

          {/* Conhecer antes de decidir.

              Quem avalia um app de prontuario nao quer ler sobre ele, quer
              ver. Este botao entra no consultorio ficticio do Freud —
              analisantes, supervisionandos, agenda cheia, registros de
              sessao — sem pedir nada em troca.

              A conta e somente leitura no banco (migration 0097), entao
              nao ha o que uma visita possa estragar. */}
          <View style={s.demoCaixa}>
            <Text style={s.demoTitulo}>Quer ver o app funcionando primeiro?</Text>
            <Text style={s.demoTexto}>
              Entre no consultório de demonstração: um consultório fictício completo, com
              analisantes, supervisionandos, agenda e registros de sessão.
              Sem cadastro, sem cartão.
            </Text>
            <TouchableOpacity
              style={[s.demoBtn, entrandoDemo && { opacity: 0.7 }]}
              onPress={entrarComoDemonstracao}
              disabled={entrandoDemo || entrando}
            >
              <Text style={s.demoBtnTexto}>
                {entrandoDemo ? 'Abrindo...' : 'Conhecer o app sem criar conta'}
              </Text>
            </TouchableOpacity>
            <Text style={s.demoCredenciais}>
              Se preferir entrar na mão: {CONTA_DEMONSTRACAO.email} · senha {CONTA_DEMONSTRACAO.senha}
            </Text>
          </View>
        </ScrollView>
      </View>
      </PainelEntrada>

      <Modal
        visible={modalEsqueciVisivel}
        transparent
        animationType="fade"
        onRequestClose={() => setModalEsqueciVisivel(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitulo}>Redefinir senha</Text>
            <Text style={s.modalSubtitulo}>
              Informe o e-mail da sua conta. Vamos mandar um link pra você escolher uma nova senha.
            </Text>
            <TextInput
              style={s.modalInput}
              value={emailEsqueci}
              onChangeText={setEmailEsqueci}
              placeholder="Ex: sigmund.freud@email.com"
              placeholderTextColor="#756E66"
              keyboardType="email-address"
              autoCapitalize="none"
              autoFocus
            />
            <View style={s.modalBtnRow}>
              <TouchableOpacity
                style={s.modalBtnCancelar}
                onPress={() => setModalEsqueciVisivel(false)}
                disabled={enviandoEsqueci}
              >
                <Text style={s.modalBtnCancelarText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.modalBtnConfirmar, enviandoEsqueci && { opacity: 0.7 }]}
                onPress={handleEnviarRedefinicao}
                disabled={enviandoEsqueci}
              >
                {enviandoEsqueci ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={s.modalBtnConfirmarText}>Enviar link</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  headerWrap: { height: HEADER_H },
  headerContent: {
    position: 'absolute', top: 0, left: 0, right: 0,
    height: HEADER_H, justifyContent: 'center', alignItems: 'center',
    paddingTop: 30,
  },
  appName: {
    fontSize: 44, fontWeight: '500', fontStyle: 'italic',
    color: COLORS.btnBlue, letterSpacing: 2,
  },
  appSub: {
    fontSize: 12, fontWeight: '500', color: COLORS.btnLight,
    letterSpacing: 2.5, textTransform: 'uppercase', marginTop: 4,
  },
  scroll: { flex: 1 },
  scrollInner: { paddingHorizontal: 28, paddingTop: 24, paddingBottom: 50 },
  title: {
    fontSize: 26, fontWeight: '500', color: COLORS.textDark, marginBottom: 6,
  },
  subtitle: {
    fontSize: 14, color: COLORS.textMid, lineHeight: 20, marginBottom: 28,
  },
  label: {
    fontSize: 13, fontWeight: '600', color: COLORS.textDark,
    marginBottom: 6, marginTop: 16,
  },
  input: {
    backgroundColor: '#FDFCFA',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: COLORS.textDark,
    borderWidth: 1,
    borderColor: '#EAE5DC',
  },
  btn: {
    backgroundColor: COLORS.btnBlue,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 32,
    shadowColor: '#4E4941',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 5,
  },
  btnText: {
    color: '#FFFFFF', fontSize: 16, fontWeight: '500',
  },
  linkCadastro: { alignItems: 'center', marginTop: 20 },
  linkCadastroTexto: { color: COLORS.btnLight, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  // A caixa era branca sobre branco (feita para fundo escuro) e não se lia.
  demoCaixa: {
    marginTop: 28, padding: 18, borderRadius: 14,
    borderWidth: 1, borderColor: '#CBE0D3',
    backgroundColor: '#E4EFE9',
  },
  demoTitulo: { color: COLORS.textDark, fontSize: 15, fontWeight: '700', lineHeight: 21 },
  demoTexto: { color: '#4E4941', fontSize: 13, lineHeight: 19, marginTop: 6 },
  demoBtn: {
    marginTop: 14, borderRadius: 10, paddingVertical: 12, alignItems: 'center',
    borderWidth: 1.5, borderColor: COLORS.btnBlue, backgroundColor: '#FDFCFA',
  },
  demoBtnTexto: { color: COLORS.btnBlue, fontSize: 14.5, fontWeight: '700', lineHeight: 20 },
  demoCredenciais: {
    color: COLORS.textMid, fontSize: 11.5, lineHeight: 17,
    marginTop: 10, textAlign: 'center',
  },
  linkEsqueci: { alignItems: 'flex-end', marginTop: 10 },
  linkEsqueciTexto: { color: COLORS.btnLight, fontSize: 13, fontWeight: '600', lineHeight: 19 },
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center', alignItems: 'center', padding: 24,
  },
  modalCard: {
    width: '100%', maxWidth: 420, backgroundColor: '#FDFCFA',
    borderRadius: 18, padding: 24,
  },
  modalTitulo: { fontSize: 18, fontWeight: '500', color: COLORS.textDark, marginBottom: 8 },
  modalSubtitulo: { fontSize: 13, color: COLORS.textMid, lineHeight: 19, marginBottom: 16 },
  modalInput: {
    backgroundColor: '#F7F5F0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, color: COLORS.textDark, borderWidth: 1, borderColor: '#EAE5DC',
  },
  modalBtnRow: { flexDirection: 'row', gap: 12, marginTop: 20 },
  modalBtnCancelar: {
    flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
    backgroundColor: '#F1EDE5',
  },
  modalBtnCancelarText: { fontSize: 15, fontWeight: '500', color: COLORS.textMid, lineHeight: 22 },
  modalBtnConfirmar: {
    flex: 1, paddingVertical: 14, borderRadius: 12, alignItems: 'center',
    backgroundColor: COLORS.btnBlue,
  },
  modalBtnConfirmarText: { fontSize: 15, fontWeight: '500', color: '#FFFFFF', lineHeight: 22 },
  senhaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  olhoBtn: { padding: 4 },
  btnDigital: {
    flexDirection: 'row',
    backgroundColor: COLORS.accent,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#4E4941',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
  btnDigitalText: { color: '#FFFFFF', fontSize: 16, fontWeight: '500', lineHeight: 23 },
  ouTexto: {
    textAlign: 'center', color: COLORS.textMid, fontSize: 13,
    marginTop: 14, marginBottom: 4,
  },
});
