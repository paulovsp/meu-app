import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  KeyboardAvoidingView, ScrollView, Alert,
  StatusBar, Platform,
} from 'react-native';
import PainelEntrada from '../components/PainelEntrada';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Defs, LinearGradient, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../services/supabase';
import { mensagemDeErro } from '../services/erros';
import {
  validarCPF, dataBRParaISO, parseTelefone, mascararDataBR, interpretarDataDigitada,
} from '../services/validacao';
import SeletorCidadeEstado from '../components/SeletorCidadeEstado';
import TelefoneInput from '../components/TelefoneInput';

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

// Os valores vão para `profiles.origem_cadastro` (migration 0105) e são o
// que o funil de divulgação mede. Se um canal novo entrar, entra aqui e
// na leitura do op-agente.
const ORIGENS_DE_CADASTRO = [
  { valor: 'indicacao', rotulo: 'Indicação de colega' },
  { valor: 'instagram', rotulo: 'Instagram' },
  { valor: 'facebook', rotulo: 'Facebook' },
  { valor: 'google', rotulo: 'Google' },
  { valor: 'instituto', rotulo: 'Instituto ou evento' },
  { valor: 'outro', rotulo: 'Outro' },
];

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

// Manda de novo o e-mail de boas-vindas com o botão de confirmar. Passa
// pelo mesmo gancho de e-mail do cadastro (auth-send-email), então chega
// igual ao primeiro. Existe porque "não chegou" é a dúvida mais comum, e a
// resposta certa é um botão, não "veja o spam".
async function reenviarConfirmacao(emailConta) {
  try {
    const { error } = await supabase.auth.resend({ type: 'signup', email: emailConta });
    if (error) throw error;
    Alert.alert(
      'E-mail reenviado',
      `Mandamos de novo o e-mail de confirmação para ${emailConta}. Toque em Confirmar minha conta e volte para entrar.`,
    );
  } catch (e) {
    Alert.alert('Não foi possível reenviar', mensagemDeErro(e));
  }
}

export default function CadastroScreen({ navigation }) {
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const [dataNascimento, setDataNascimento] = useState('');

  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [seletorCidadeAberto, setSeletorCidadeAberto] = useState(false);

  const [crp, setCrp] = useState('');
  const [codigoIndicacao, setCodigoIndicacao] = useState('');
  const [origemCadastro, setOrigemCadastro] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [criando, setCriando] = useState(false);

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


  async function handleCriarConta() {
    const nomeTrim = nome.trim();
    const emailTrim = email.trim();

    // Quatro campos obrigatórios, e só esses quatro: nome, CPF, telefone e
    // e-mail. Data de nascimento, cidade/UF e CRP eram exigidos aqui sem
    // que nada no app dependesse deles pra funcionar — só faziam a conta
    // demorar mais pra existir. Ficam pro Perfil, quando a pessoa quiser.
    if (!nomeTrim) {
      Alert.alert('Campo obrigatório', 'Informe seu nome.');
      return;
    }
    // Nome e CPF não mudam depois — é o que sustenta o bloqueio de
    // cadastrar a si mesmo como analisante.
    if (!validarCPF(cpf)) {
      Alert.alert('CPF inválido', 'Confira o CPF digitado.');
      return;
    }
    const { ddi, ddd, numero } = parseTelefone(telefone);
    const telefoneOk = ddi === '55'
      ? (ddd && numero.length >= 8)
      : numero.replace(/\D/g, '').length >= 6;
    if (!telefoneOk) {
      Alert.alert('Campo obrigatório', 'Informe seu telefone com DDD.');
      return;
    }
    if (!emailTrim) {
      Alert.alert('Campo obrigatório', 'Informe seu e-mail.');
      return;
    }
    // Opcionais daqui pra baixo: só valida o que a pessoa escolheu
    // preencher, e nunca barra por estar em branco.
    const dataNascimentoISO = dataNascimento.trim() ? dataBRParaISO(dataNascimento) : null;
    if (dataNascimento.trim() && !dataNascimentoISO) {
      Alert.alert('Data inválida', 'Confira a data de nascimento (DD/MM/AAAA), ou deixe em branco.');
      return;
    }
    if (senha.length < 6) {
      Alert.alert('Senha muito curta', 'A senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    if (senha !== confirmarSenha) {
      Alert.alert('Senhas diferentes', 'A confirmação não bate com a senha digitada.');
      return;
    }

    // Última chance de corrigir: depois de criada a conta, nome e CPF não
    // mudam mais nem pelo Perfil.
    const confirmado = await new Promise((resolve) => {
      Alert.alert(
        'Confirme antes de criar',
        `Nome: ${nomeTrim}\nCPF: ${cpf.trim()}\n\nEsses dois dados não poderão ser alterados depois. Está tudo certo?`,
        [
          { text: 'Corrigir', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Está certo', onPress: () => resolve(true) },
        ],
        { cancelable: false },
      );
    });
    if (!confirmado) return;

    setCriando(true);
    try {
      const cpfLimpo = cpf.trim();

      const { data, error } = await supabase.auth.signUp({
        email: emailTrim,
        password: senha,
        options: {
          data: {
            nome: nomeTrim,
            crp: crp.trim() || null,
            cpf: cpfLimpo,
            // A coluna existia desde a 0001 e o trigger nunca a preenchia,
            // porque o campo não existia nesta tela. Agora é obrigatório.
            telefone: telefone.trim(),
            data_nascimento: dataNascimentoISO,
            cidade: cidade.trim() || null,
            uf: uf.trim() || null,
            // Resolvido no banco, pelo trigger de criacao de conta: e la
            // que o codigo vira o id de quem indicou. O app nao consulta
            // isso — um campo que responde "esse codigo existe" seria um
            // verificador de quem usa o Dr.Sig.
            codigo_indicacao: codigoIndicacao || null,
            // Quem digitou um código de indicação e não marcou outra origem
            // veio por indicação — sem isto toda conta indicada aparecia
            // como "desconhecida" no funil da divulgação.
            origem_cadastro: origemCadastro || (codigoIndicacao.trim() ? 'indicacao' : null),
          },
        },
      });
      if (error) {
        // Esta tela perguntava ao banco, antes de criar a conta, se o CPF
        // já existia — e a função respondia a qualquer um, sem login. Num
        // app de psicanálise, "este CPF é cliente" é informação sobre a
        // pessoa, e estava aberta a quem tivesse a chave do app. A
        // pergunta sumiu; quem garante o CPF único é o índice do banco,
        // que falha dentro da criação da conta. O Supabase esconde o
        // motivo ("Database error saving new user"), e é assim que tem que
        // ser: a mensagem abaixo não confirma nem nega nada sobre o CPF.
        // Em português, com o que fazer (ver AUTH em services/erros.js); o
        // "Database error" continua sem confirmar nem negar nada sobre o CPF.
        Alert.alert('Não foi possível criar a conta', mensagemDeErro(error));
        return;
      }
      // Sem sessão de volta = confirmação de e-mail está ativa no projeto;
      // o AuthContext só troca de tela quando a sessão de fato existir.
      // Texto sem link/preço/instrução de pagamento (política do Google
      // Play) — o e-mail de confirmação (auth-send-email) já leva o link
      // pra escolher o plano, e o e-mail está fora do alcance dessa regra.
      //
      // "Enviamos um e-mail com os próximos passos" não dizia qual e-mail,
      // nem que sem ele a entrada é recusada: a primeira testadora criou a
      // conta, não abriu o e-mail e leu o erro de entrada como "não
      // reconhece meu e-mail". Agora a tela diz o assunto, o botão, e
      // oferece reenviar.
      if (!data.session) {
        Alert.alert(
          'Falta um passo: confirme seu e-mail',
          `Mandamos um e-mail para ${emailTrim} com o assunto "Bem-vindo(a) ao Dr.Sig — confirme seu cadastro". `
            + 'Abra e toque em Confirmar minha conta; depois volte aqui e entre com seu e-mail e senha. '
            + 'Não chegou? Veja a caixa de spam ou peça um novo.',
          [
            { text: 'Reenviar e-mail', onPress: () => reenviarConfirmacao(emailTrim) },
            { text: 'Entendi', onPress: () => navigation.goBack() },
          ],
          { cancelable: false },
        );
      }
    } catch (err) {
      Alert.alert('Erro', 'Não foi possível conectar. Tente novamente.');
    } finally {
      setCriando(false);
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
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
      >
        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.scrollInner}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={s.title}>Criar conta</Text>
          <Text style={s.subtitle}>
            Configure seu perfil de usuário.{'\n'}
            Os dados opcionais você pode preencher depois.
          </Text>

          <Text style={s.label}>Nome completo *</Text>
          <TextInput
            style={s.input}
            value={nome}
            onChangeText={setNome}
            placeholder="Ex: Sigmund Freud"
            placeholderTextColor="#756E66"
            autoFocus
          />

          <Text style={s.label}>CPF *</Text>
          <TextInput
            style={s.input}
            value={cpf}
            onChangeText={formatarCpf}
            keyboardType="numeric"
            placeholder="000.000.000-00"
            placeholderTextColor="#756E66"
            maxLength={14}
          />
          <Text style={s.ajudaCampo}>
            Nome e CPF identificam o titular da conta e não podem ser
            alterados depois. Confira antes de criar.
          </Text>

          <Text style={s.label}>Telefone *</Text>
          <TelefoneInput value={telefone} onChangeText={setTelefone} />

          <Text style={s.label}>E-mail *</Text>
          <TextInput
            style={s.input}
            value={email}
            onChangeText={setEmail}
            placeholder="Ex: sigmund.freud@email.com"
            placeholderTextColor="#756E66"
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <Text style={s.secaoOpcional}>Opcionais — dá pra preencher depois, no Perfil</Text>

          <Text style={s.label}>Data de nascimento</Text>
          <TextInput
            style={s.input}
            value={dataNascimento}
            onChangeText={(t) => setDataNascimento(mascararDataBR(t))}
            onBlur={() => setDataNascimento((v) => interpretarDataDigitada(v) || v)}
            keyboardType="numeric"
            placeholder="00/00/0000"
            placeholderTextColor="#756E66"
            maxLength={10}
          />

          <Text style={s.label}>Cidade e estado</Text>
          <TouchableOpacity style={s.input} onPress={() => setSeletorCidadeAberto(true)}>
            <Text style={cidade ? s.inputSelecionadoTexto : s.inputPlaceholderTexto}>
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

          <Text style={s.label}>CRP / Registro profissional</Text>
          <TextInput
            style={s.input}
            value={crp}
            onChangeText={setCrp}
            placeholder="Ex: CRP 06/123456"
            placeholderTextColor="#756E66"
          />

          {/* Cupom de indicacao. Opcional, e de proposito o ultimo campo
              antes da senha: quem nao foi indicado nao pode sentir que
              esta faltando alguma coisa pra criar a conta.

              Codigo errado NAO impede o cadastro — o vinculo simplesmente
              nao acontece. Perder uma conta por causa de um digito trocado
              seria muito pior do que perder a indicacao. */}
          <Text style={s.label}>Código de indicação</Text>
          <TextInput
            style={s.input}
            value={codigoIndicacao}
            onChangeText={(t) => setCodigoIndicacao(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
            placeholder="Se alguém te indicou, o código dela"
            placeholderTextColor="#756E66"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={6}
          />
          <Text style={s.ajudaCampo}>
            Opcional. Quem te indicou ganha desconto na assinatura — e você encontra o seu
            código depois, em Meu Perfil.
          </Text>

          {/* De onde a pessoa veio. Opcional, um toque só. É a única forma de
              a divulgação saber o que funcionou: sem isso, todo cadastro
              é "desconhecido" e nenhum canal pode ser avaliado. */}
          <Text style={s.label}>Como você conheceu o Dr.Sig?</Text>
          <View style={s.origens}>
            {ORIGENS_DE_CADASTRO.map((o) => (
              <TouchableOpacity
                key={o.valor}
                style={[s.origem, origemCadastro === o.valor && s.origemAtiva]}
                onPress={() => setOrigemCadastro(origemCadastro === o.valor ? '' : o.valor)}
              >
                <Text style={[s.origemTexto, origemCadastro === o.valor && s.origemTextoAtivo]}>{o.rotulo}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={s.label}>Senha *</Text>
          <View style={s.senhaRow}>
            <TextInput
              style={[s.input, { flex: 1 }]}
              value={senha}
              onChangeText={setSenha}
              placeholder="Pelo menos 6 caracteres"
              placeholderTextColor="#756E66"
              secureTextEntry={!mostrarSenha}
            />
            <TouchableOpacity style={s.olhoBtn} onPress={() => setMostrarSenha((v) => !v)}>
              <Ionicons name={mostrarSenha ? 'eye-off-outline' : 'eye-outline'} size={22} color={COLORS.textMid} />
            </TouchableOpacity>
          </View>

          <Text style={s.label}>Confirmar senha *</Text>
          <View style={s.senhaRow}>
            <TextInput
              style={[s.input, { flex: 1 }]}
              value={confirmarSenha}
              onChangeText={setConfirmarSenha}
              placeholder="Repita a senha"
              placeholderTextColor="#756E66"
              secureTextEntry={!mostrarSenha}
            />
            <TouchableOpacity style={s.olhoBtn} onPress={() => setMostrarSenha((v) => !v)}>
              <Ionicons name={mostrarSenha ? 'eye-off-outline' : 'eye-outline'} size={22} color={COLORS.textMid} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[s.btn, criando && { opacity: 0.7 }]}
            onPress={handleCriarConta}
            disabled={criando}
          >
            <Text style={s.btnText}>{criando ? 'Criando...' : 'Criar conta'}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={s.linkCadastro} onPress={() => navigation.goBack()}>
            <Text style={s.linkCadastroTexto}>Já tem conta? Entrar</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
      </PainelEntrada>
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
  origens: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  origem: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20,
    borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bg,
  },
  origemAtiva: { borderColor: COLORS.accent, backgroundColor: '#E4EFE9' },
  origemTexto: { fontSize: 13, color: COLORS.textMid },
  origemTextoAtivo: { color: COLORS.accent, fontWeight: '600' },
  ajudaCampo: {
    fontSize: 12.5, color: COLORS.textMid, lineHeight: 18, marginTop: 7,
  },
  secaoOpcional: {
    fontSize: 12.5, fontWeight: '600', color: COLORS.textMid, lineHeight: 18,
    marginTop: 28, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#E3DED4',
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
  inputSelecionadoTexto: { fontSize: 15, color: COLORS.textDark, lineHeight: 22 },
  inputPlaceholderTexto: { fontSize: 15, color: '#756E66', lineHeight: 22 },
  senhaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  olhoBtn: { padding: 4 },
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
});
