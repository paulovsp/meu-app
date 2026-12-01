// ─── Entrada do Dr.Sig Cofre ────────────────────────────────────────────
//
// No lugar do "e-mail e senha" da nuvem: abrir um cofre (um arquivo neste
// computador ou num HD externo) com a senha dele, criar um cofre novo, ou
// criar um cofre trazendo os dados da conta do Dr.Sig na nuvem.
//
// Depois de destrancar, a tela "entra" no supabase-js do Cofre (que só
// conversa com o banco local): é isso que faz o resto do app abrir
// exatamente como abre depois de um login.
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../services/supabase';
import { papel, tinta, salvia, semantica } from '../theme';
import { estilosSemEscala } from '../web/larguraMaxima';
import {
  abrirCofre, criarCofre, cofresRecentes, esquecerCaminho, estaAberto, trancarCofre, ehArquivoDeCofre,
} from '../cofre/cofre';
import { escolherParaAbrir, escolherParaSalvar, dentroDoPrograma, arquivoInicial } from '../cofre/armazenamento';
import { baixarDaNuvem, nuvemDisponivel, enderecoDaNuvem } from '../cofre/trazerDaNuvem';
import { autorizarUmaVez } from '../cofre/porteiro';

const PONTOS = [
  { icone: 'lock-closed-outline', texto: 'Tudo fica num arquivo trancado com a sua senha, no computador ou num HD externo.' },
  { icone: 'cloud-offline-outline', texto: 'Nada vai para a internet sem você autorizar antes. Sem servidor, sem nuvem, sem IA.' },
  { icone: 'copy-outline', texto: 'As cópias de segurança ficam com você. Sem a senha ninguém abre o arquivo, nem o Dr.Sig.' },
];

const SENHA_MINIMA = 8;

function nomeDoArquivo(caminho) {
  if (!caminho) return '';
  const partes = caminho.split(/[\\/]/);
  return partes[partes.length - 1];
}

function pastaDoArquivo(caminho) {
  if (!caminho) return '';
  const partes = caminho.split(/[\\/]/);
  partes.pop();
  return partes.join(caminho.includes('\\') ? '\\' : '/');
}

async function entrarNoApp() {
  const { error } = await supabase.auth.signInWithPassword({ email: 'cofre@drsig.local', password: 'cofre' });
  if (error) throw error;
}

function Campo({ rotulo, dica, ...props }) {
  return (
    <View style={s.campo}>
      <Text style={s.rotulo}>{rotulo}</Text>
      <TextInput placeholderTextColor={tinta.t400} style={s.entrada} {...props} />
      {dica ? <Text style={s.dica}>{dica}</Text> : null}
    </View>
  );
}

function Botao({ texto, onPress, principal, icone, carregando, desabilitado }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={carregando || desabilitado}
      accessibilityRole="button"
      style={({ hovered }) => [
        s.btn, principal && s.btnPri, hovered && (principal ? s.btnPriHover : s.btnHover),
        (carregando || desabilitado) && { opacity: 0.6 },
      ]}
    >
      {carregando
        ? <ActivityIndicator size="small" color={principal ? '#FFFFFF' : tinta.t900} />
        : (icone ? <Ionicons name={icone} size={16} color={principal ? '#FFFFFF' : tinta.t900} /> : null)}
      <Text style={[s.btnTxt, principal && { color: '#FFFFFF' }]}>{texto}</Text>
    </Pressable>
  );
}

function Erro({ texto }) {
  if (!texto) return null;
  return (
    <View style={s.erro} accessibilityRole="alert">
      <Ionicons name="alert-circle-outline" size={16} color={semantica.erro.tinta} />
      <Text style={s.erroTxt}>{texto}</Text>
    </View>
  );
}

function Abas({ modo, setModo }) {
  const abas = [
    { id: 'abrir', texto: 'Abrir meu cofre' },
    { id: 'criar', texto: 'Criar cofre novo' },
    { id: 'trazer', texto: 'Trazer do Dr.Sig' },
  ];
  return (
    <View style={s.abas} accessibilityRole="tablist">
      {abas.map((a) => (
        <Pressable
          key={a.id}
          onPress={() => setModo(a.id)}
          accessibilityRole="tab"
          accessibilityState={{ selected: modo === a.id }}
          style={({ hovered }) => [s.aba, modo === a.id && s.abaAtiva, hovered && modo !== a.id && s.abaHover]}
        >
          <Text style={[s.abaTxt, modo === a.id && s.abaTxtAtiva]}>{a.texto}</Text>
        </Pressable>
      ))}
    </View>
  );
}

// ─── Abrir ──────────────────────────────────────────────────────────────

function Abrir({ irPara }) {
  const [recentes, setRecentes] = useState(cofresRecentes());
  const [caminho, setCaminho] = useState(recentes[0] || null);
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [abrindo, setAbrindo] = useState(false);

  // Aberto com duplo clique num arquivo .drsig-cofre: já vem escolhido.
  useEffect(() => {
    arquivoInicial().then((c) => { if (c) setCaminho(c); });
  }, []);

  async function escolher() {
    setErro('');
    const c = await escolherParaAbrir();
    if (!c) return;
    if (!(await ehArquivoDeCofre(c))) {
      setErro('Este arquivo não é um cofre do Dr.Sig. Os cofres terminam em .drsig-cofre.');
      return;
    }
    setCaminho(c);
  }

  async function abrir() {
    if (!caminho) { setErro('Escolha o arquivo do seu cofre.'); return; }
    if (!senha) { setErro('Digite a senha do cofre.'); return; }
    setErro('');
    setAbrindo(true);
    try {
      await abrirCofre(caminho, senha);
      setSenha('');
      await entrarNoApp();
    } catch (e) {
      setAbrindo(false);
      if (e?.codigo === 'SENHA') setErro('Senha incorreta. Confira as letras maiúsculas e minúsculas.');
      else if (/não encontrado|not found|os error 2|cannot find/i.test(String(e?.message))) {
        setErro('O arquivo não foi encontrado nesse lugar. Se ele está num HD externo ou pen drive, confira se está conectado.');
      } else setErro(e?.message || 'Não foi possível abrir o cofre.');
    }
  }

  if (!recentes.length && !caminho) {
    return (
      <View>
        <Text style={s.titulo}>Bem-vindo ao Dr.Sig Cofre</Text>
        <Text style={s.texto}>
          Ainda não há nenhum cofre aberto neste computador. Se você já tem um arquivo de cofre
          (por exemplo, num HD externo), escolha-o abaixo. Se é a primeira vez, crie um cofre novo.
        </Text>
        <Erro texto={erro} />
        <View style={s.acoes}>
          <Botao texto="Criar cofre novo" principal icone="add-circle-outline" onPress={() => irPara('criar')} />
          <Botao texto="Já tenho um cofre" icone="folder-open-outline" onPress={escolher} />
        </View>
      </View>
    );
  }

  return (
    <View>
      <Text style={s.titulo}>Abrir meu cofre</Text>
      <Pressable onPress={escolher} accessibilityRole="button" accessibilityLabel="Escolher outro arquivo de cofre" style={({ hovered }) => [s.arquivo, hovered && s.btnHover]}>
        <View style={s.arquivoIcone}><Ionicons name="lock-closed" size={18} color={salvia.funda} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.arquivoNome} numberOfLines={1}>{nomeDoArquivo(caminho)}</Text>
          <Text style={s.arquivoPasta} numberOfLines={1}>{pastaDoArquivo(caminho)}</Text>
        </View>
        <Text style={s.link}>Trocar</Text>
      </Pressable>
      {recentes.length > 1 ? (
        <View style={s.recentes}>
          {recentes.filter((r) => r !== caminho).map((r) => (
            <View key={r} style={s.recente}>
              <Pressable onPress={() => { setCaminho(r); setErro(''); }} style={{ flex: 1 }} accessibilityRole="button">
                <Text style={s.recenteTxt} numberOfLines={1}>{nomeDoArquivo(r)} <Text style={s.recentePasta}>· {pastaDoArquivo(r)}</Text></Text>
              </Pressable>
              <Pressable onPress={() => { esquecerCaminho(r); setRecentes(cofresRecentes()); }} accessibilityRole="button" accessibilityLabel="Tirar da lista">
                <Ionicons name="close" size={14} color={tinta.t400} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <Campo
        rotulo="Senha do cofre"
        value={senha}
        onChangeText={setSenha}
        secureTextEntry
        autoFocus
        onSubmitEditing={abrir}
        placeholder="Digite a senha"
        accessibilityLabel="Senha do cofre"
      />
      <Erro texto={erro} />
      <View style={s.acoes}>
        <Botao texto={abrindo ? 'Abrindo…' : 'Abrir cofre'} principal icone="lock-open-outline" onPress={abrir} carregando={abrindo} />
      </View>
      <Text style={s.notaPe}>Esqueceu a senha? Não há como recuperar: é isso que mantém o cofre fechado para qualquer outra pessoa. Use uma cópia de segurança com a senha que você lembra.</Text>
    </View>
  );
}

// ─── Criar (do zero ou trazendo da nuvem) ───────────────────────────────

function Criar({ trazer }) {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senhaNuvem, setSenhaNuvem] = useState('');
  const [senha, setSenha] = useState('');
  const [senha2, setSenha2] = useState('');
  const [entendi, setEntendi] = useState(false);
  const [erro, setErro] = useState('');
  const [andamento, setAndamento] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function criar() {
    setErro('');
    if (!trazer && !nome.trim()) { setErro('Escreva o seu nome (é o que aparece nos recibos).'); return; }
    if (trazer && (!email.trim() || !senhaNuvem)) { setErro('Digite o e-mail e a senha da sua conta do Dr.Sig.'); return; }
    if (senha.length < SENHA_MINIMA) { setErro(`A senha do cofre precisa ter pelo menos ${SENHA_MINIMA} caracteres.`); return; }
    if (senha !== senha2) { setErro('As duas senhas do cofre não são iguais.'); return; }
    if (!entendi) { setErro('Confirme que entendeu: sem a senha, ninguém consegue abrir o cofre.'); return; }

    let pacote = null;
    if (trazer) {
      const ok = await autorizarUmaVez(
        'Usar a internet uma vez?',
        `Para trazer seus dados, o Cofre vai se conectar ao servidor do Dr.Sig (${enderecoDaNuvem()}), `
        + 'entrar na sua conta, copiar os seus dados e sair. Isso acontece só agora. '
        + 'Nada é apagado da nuvem.',
      );
      if (!ok) return;
    }

    const caminho = await escolherParaSalvar(trazer ? 'Meu consultório.drsig-cofre' : `${nome.trim() || 'Meu consultório'}.drsig-cofre`);
    if (!caminho) return;

    setOcupado(true);
    try {
      if (trazer) {
        pacote = await baixarDaNuvem(email, senhaNuvem, setAndamento);
        setAndamento(`Trancando ${pacote.contagem.clientes} clientes, ${pacote.contagem.registros} registros e ${pacote.contagem.sessoes} sessões no cofre…`);
      } else {
        setAndamento('Criando o cofre…');
      }
      await criarCofre({
        caminho,
        senha,
        nome: nome.trim(),
        email: email.trim() || null,
        trazer: pacote,
      });
      setSenha(''); setSenha2(''); setSenhaNuvem('');
      await entrarNoApp();
    } catch (e) {
      setOcupado(false);
      setAndamento('');
      setErro(e?.message || 'Não foi possível criar o cofre.');
    }
  }

  return (
    <View>
      <Text style={s.titulo}>{trazer ? 'Trazer meus dados do Dr.Sig' : 'Criar cofre novo'}</Text>
      <Text style={s.texto}>
        {trazer
          ? 'Copia tudo o que está na sua conta do Dr.Sig (clientes, agenda, registros, financeiro) para um cofre novo neste computador. A nuvem continua como está.'
          : 'O cofre é um arquivo. Você escolhe onde ele fica: na pasta Documentos, num HD externo ou num pen drive.'}
      </Text>
      {trazer ? (
        !nuvemDisponivel() ? (
          <Erro texto="Este programa foi montado sem o endereço da nuvem do Dr.Sig. Use “Criar cofre novo”." />
        ) : (
          <>
            <Campo rotulo="E-mail da sua conta do Dr.Sig" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="voce@exemplo.com" />
            <Campo rotulo="Senha da sua conta do Dr.Sig" value={senhaNuvem} onChangeText={setSenhaNuvem} secureTextEntry placeholder="A senha que você usa no app" />
            <View style={s.divisor} />
          </>
        )
      ) : (
        <Campo rotulo="Seu nome" value={nome} onChangeText={setNome} placeholder="Como aparece nos recibos" />
      )}
      <Campo
        rotulo="Senha do cofre"
        value={senha}
        onChangeText={setSenha}
        secureTextEntry
        placeholder={`Pelo menos ${SENHA_MINIMA} caracteres`}
        dica="Pode ser uma frase: fica mais fácil de lembrar e mais difícil de adivinhar."
      />
      <Campo rotulo="Repita a senha do cofre" value={senha2} onChangeText={setSenha2} secureTextEntry placeholder="A mesma senha" />

      <Pressable
        onPress={() => setEntendi(!entendi)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: entendi }}
        style={s.confirma}
      >
        <Ionicons name={entendi ? 'checkbox' : 'square-outline'} size={20} color={entendi ? salvia.tinta : tinta.t500} />
        <Text style={s.confirmaTxt}>
          Entendi que, sem esta senha, ninguém consegue abrir o cofre, nem o Dr.Sig. E que as cópias
          de segurança são responsabilidade minha.
        </Text>
      </Pressable>

      <Erro texto={erro} />
      {andamento ? (
        <View style={s.andamento}>
          <ActivityIndicator size="small" color={salvia.tinta} />
          <Text style={s.andamentoTxt}>{andamento}</Text>
        </View>
      ) : null}
      <View style={s.acoes}>
        <Botao
          texto={trazer ? 'Escolher onde guardar e trazer' : 'Escolher onde guardar e criar'}
          principal
          icone="save-outline"
          onPress={criar}
          carregando={ocupado}
          desabilitado={trazer && !nuvemDisponivel()}
        />
      </View>
    </View>
  );
}

export default function LoginScreen() {
  const { width } = useWindowDimensions();
  const estreita = width < 900;
  const [modo, setModo] = useState('abrir');
  const [pronto, setPronto] = useState(!estaAberto());

  // Voltar a esta tela (botão "Trancar") tranca o cofre de verdade:
  // grava, fecha o banco e esquece a chave.
  useEffect(() => {
    if (estaAberto()) trancarCofre().finally(() => setPronto(true));
  }, []);

  return (
    <View style={s.tudo}>
      {estreita ? null : (
        <View style={s.marca}>
          <View style={s.logoLinha}>
            <Text style={s.logo}>Dr.Sig</Text>
            <View style={s.selo}><Ionicons name="lock-closed" size={14} color={salvia.funda} /><Text style={s.seloTxt}>Cofre</Text></View>
          </View>
          <Text style={s.frase}>O consultório inteiro no seu computador.</Text>
          <Text style={s.sub}>Feito para psicanalistas.</Text>
          <View style={s.pontos}>
            {PONTOS.map((p) => (
              <View key={p.icone} style={s.ponto}>
                <View style={s.pontoIcone}><Ionicons name={p.icone} size={18} color="#FFFFFF" /></View>
                <Text style={s.pontoTxt}>{p.texto}</Text>
              </View>
            ))}
          </View>
          {!dentroDoPrograma() ? <Text style={s.rodape}>Modo de teste no navegador.</Text> : null}
        </View>
      )}
      <ScrollView style={s.lado} contentContainerStyle={s.ladoConteudo}>
        <View style={s.coluna}>
          {!pronto ? <ActivityIndicator color={salvia.tinta} /> : (
            <>
              <Abas modo={modo} setModo={setModo} />
              {modo === 'abrir' ? <Abrir irPara={setModo} /> : null}
              {modo === 'criar' ? <Criar trazer={false} /> : null}
              {modo === 'trazer' ? <Criar trazer /> : null}
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const s = estilosSemEscala({
  tudo: { flex: 1, flexDirection: 'row', backgroundColor: papel.base, height: '100%' },
  marca: {
    width: '42%', maxWidth: 560, minWidth: 380, backgroundColor: salvia.funda,
    paddingHorizontal: 56, paddingVertical: 64, justifyContent: 'center',
  },
  logoLinha: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  logo: { fontSize: 44, fontWeight: '700', fontStyle: 'italic', color: '#FFFFFF', letterSpacing: -0.5 },
  selo: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF',
    borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, marginTop: 6,
  },
  seloTxt: { fontSize: 14, fontWeight: '700', color: salvia.funda, letterSpacing: 0.5 },
  frase: { fontSize: 26, fontWeight: '600', color: '#FFFFFF', marginTop: 28, lineHeight: 34 },
  sub: { fontSize: 16, color: salvia.veuForte, marginTop: 6 },
  pontos: { marginTop: 40, gap: 20 },
  ponto: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  pontoIcone: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center', justifyContent: 'center',
  },
  pontoTxt: { flex: 1, fontSize: 15, color: '#F2F7F4', lineHeight: 22, paddingTop: 7 },
  rodape: { fontSize: 13, color: salvia.suave, marginTop: 48 },
  lado: { flex: 1 },
  ladoConteudo: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  coluna: { width: '100%', maxWidth: 480 },
  abas: {
    flexDirection: 'row', backgroundColor: papel.veu, borderRadius: 10, padding: 4, marginBottom: 28, gap: 4,
  },
  aba: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 8, cursor: 'pointer' },
  abaHover: { backgroundColor: papel.linha },
  abaAtiva: { backgroundColor: papel.puro, boxShadow: '0 1px 3px rgba(48,44,40,0.12)' },
  abaTxt: { fontSize: 13, color: tinta.t500, fontWeight: '500' },
  abaTxtAtiva: { color: tinta.t900, fontWeight: '600' },
  titulo: { fontSize: 24, fontWeight: '700', color: tinta.t900, marginBottom: 10 },
  texto: { fontSize: 15, color: tinta.t700, lineHeight: 22, marginBottom: 20 },
  campo: { marginBottom: 16 },
  rotulo: { fontSize: 13, fontWeight: '600', color: tinta.t700, marginBottom: 6 },
  entrada: {
    height: 44, borderWidth: 1, borderColor: papel.linhaForte, borderRadius: 8, paddingHorizontal: 12,
    fontSize: 15, color: tinta.t900, backgroundColor: papel.puro, outlineColor: salvia.tinta,
  },
  dica: { fontSize: 12, color: tinta.t500, marginTop: 5, lineHeight: 17 },
  divisor: { height: 1, backgroundColor: papel.linha, marginVertical: 10 },
  acoes: { flexDirection: 'row', gap: 10, marginTop: 8, flexWrap: 'wrap' },
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44,
    paddingHorizontal: 18, borderRadius: 8, borderWidth: 1, borderColor: papel.linhaForte,
    backgroundColor: papel.puro, cursor: 'pointer',
  },
  btnHover: { backgroundColor: papel.veu },
  btnPri: { backgroundColor: salvia.tinta, borderColor: salvia.tinta },
  btnPriHover: { backgroundColor: salvia.funda },
  btnTxt: { fontSize: 15, fontWeight: '600', color: tinta.t900 },
  erro: {
    flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: semantica.erro.veu,
    borderRadius: 8, padding: 12, marginBottom: 12,
  },
  erroTxt: { flex: 1, fontSize: 14, color: semantica.erro.tinta, lineHeight: 20 },
  arquivo: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 10,
    borderWidth: 1, borderColor: papel.linhaForte, backgroundColor: papel.alto, marginBottom: 12, cursor: 'pointer',
  },
  arquivoIcone: {
    width: 36, height: 36, borderRadius: 8, backgroundColor: salvia.veu, alignItems: 'center', justifyContent: 'center',
  },
  arquivoNome: { fontSize: 15, fontWeight: '600', color: tinta.t900 },
  arquivoPasta: { fontSize: 12, color: tinta.t500, marginTop: 2 },
  link: { fontSize: 13, color: salvia.tinta, fontWeight: '600' },
  recentes: { marginBottom: 16, gap: 4 },
  recente: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6, paddingVertical: 4 },
  recenteTxt: { fontSize: 13, color: salvia.tinta },
  recentePasta: { color: tinta.t500 },
  notaPe: { fontSize: 12, color: tinta.t500, lineHeight: 18, marginTop: 20 },
  confirma: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginVertical: 8, cursor: 'pointer' },
  confirmaTxt: { flex: 1, fontSize: 14, color: tinta.t700, lineHeight: 20 },
  andamento: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  andamentoTxt: { fontSize: 14, color: tinta.t700 },
});
