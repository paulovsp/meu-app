// ─── Tela "Cofre" ───────────────────────────────────────────────────────
//
// Tudo o que é próprio do Dr.Sig Cofre num lugar só: onde está o arquivo,
// se está tudo gravado, cópias de segurança, troca de senha, o que pode
// usar a internet, e trancar.
import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { papel, tinta, salvia, semantica } from '../theme';
import { estilosSemEscala } from '../web/larguraMaxima';
import { Topo, Painel, Botao, estilosUi as u } from '../web/ui';
import { useAuth } from '../contexts/AuthContext';
import {
  situacao as lerSituacao, aoMudar, fazerCopia, trocarSenha, mudarDeLugar, precisaDeCopia,
  gravarAgora, DIAS_PARA_LEMBRAR_COPIA,
} from '../cofre/cofre';
import { escolherParaSalvar, abrirNoNavegador, versaoDoPrograma } from '../cofre/armazenamento';
import { autorizacoesPermanentes, revogarAutorizacao, DESTINOS, autorizarUmaVez } from '../cofre/porteiro';
import { minutosParaTrancar, definirMinutosParaTrancar } from '../cofre/trancaAutomatica';

const PAGINA_ATUALIZACOES = 'https://github.com/paulovsp/meu-app/releases/tag/cofre-teste';

function quando(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

function diasDesde(iso) {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / (24 * 3600 * 1000));
}

function Linha({ icone, titulo, texto, cor = tinta.t700, children }) {
  return (
    <View style={s.linha}>
      <Ionicons name={icone} size={18} color={cor} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.linhaTitulo}>{titulo}</Text>
        {texto ? <Text style={s.linhaTexto} selectable>{texto}</Text> : null}
        {children}
      </View>
    </View>
  );
}

function TrocarSenha() {
  const [aberto, setAberto] = useState(false);
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [nova2, setNova2] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function trocar() {
    if (nova.length < 8) { Alert.alert('Senha curta', 'A senha nova precisa ter pelo menos 8 caracteres.'); return; }
    if (nova !== nova2) { Alert.alert('Senhas diferentes', 'As duas senhas novas não são iguais.'); return; }
    setOcupado(true);
    try {
      await trocarSenha(atual, nova);
      setAtual(''); setNova(''); setNova2(''); setAberto(false);
      Alert.alert(
        'Senha trocada',
        'O cofre agora abre com a senha nova. Atenção: as cópias de segurança feitas antes continuam abrindo com a senha antiga. Faça uma cópia nova.',
      );
    } catch (e) {
      Alert.alert('Não foi possível trocar', e?.message || 'Tente de novo.');
    } finally {
      setOcupado(false);
    }
  }

  if (!aberto) return <Botao icone="key-outline" texto="Trocar a senha do cofre" onPress={() => setAberto(true)} />;
  return (
    <View style={{ gap: 10, maxWidth: 380 }}>
      <TextInput style={s.entrada} secureTextEntry placeholder="Senha atual" value={atual} onChangeText={setAtual} placeholderTextColor={tinta.t400} />
      <TextInput style={s.entrada} secureTextEntry placeholder="Senha nova (8 ou mais caracteres)" value={nova} onChangeText={setNova} placeholderTextColor={tinta.t400} />
      <TextInput style={s.entrada} secureTextEntry placeholder="Repita a senha nova" value={nova2} onChangeText={setNova2} placeholderTextColor={tinta.t400} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Botao principal texto="Trocar senha" onPress={trocar} carregando={ocupado} />
        <Botao texto="Cancelar" onPress={() => setAberto(false)} />
      </View>
    </View>
  );
}

export default function CofreScreen() {
  const { sairLocalmente } = useAuth();
  const [sit, setSit] = useState(lerSituacao());
  const [copiando, setCopiando] = useState(false);
  const [movendo, setMovendo] = useState(false);
  const [autorizacoes, setAutorizacoes] = useState(autorizacoesPermanentes());
  const [minutos, setMinutos] = useState(minutosParaTrancar());
  const [versao, setVersao] = useState(null);

  useEffect(() => aoMudar(setSit), []);
  useEffect(() => { versaoDoPrograma().then(setVersao); }, []);

  async function copiar() {
    const destino = await escolherParaSalvar(`Cópia do cofre ${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}.drsig-cofre`);
    if (!destino) return;
    if (destino === sit.caminho) {
      Alert.alert('Mesmo arquivo', 'A cópia precisa ficar em outro lugar, de preferência num pen drive ou HD externo.');
      return;
    }
    setCopiando(true);
    try {
      await fazerCopia(destino);
      Alert.alert('Cópia feita', `A cópia foi gravada em:\n${destino}\n\nEla abre com a mesma senha do cofre. Guarde-a longe deste computador.`);
    } catch (e) {
      Alert.alert('Não foi possível copiar', e?.message || 'Confira se o pen drive ou HD está conectado.');
    } finally {
      setCopiando(false);
    }
  }

  async function mover() {
    const destino = await escolherParaSalvar('Meu consultório.drsig-cofre');
    if (!destino || destino === sit.caminho) return;
    setMovendo(true);
    try {
      const antigo = await mudarDeLugar(destino);
      Alert.alert(
        'Cofre no lugar novo',
        `Daqui em diante o cofre é gravado em:\n${destino}\n\nO arquivo antigo continua em:\n${antigo}\nDepois de conferir que está tudo certo, você pode apagá-lo.`,
      );
    } catch (e) {
      Alert.alert('Não foi possível mudar', e?.message || 'Tente de novo.');
    } finally {
      setMovendo(false);
    }
  }

  async function procurarAtualizacao() {
    const ok = await autorizarUmaVez(
      'Abrir a página de atualizações?',
      'O Dr.Sig Cofre nunca se atualiza sozinho. Se você autorizar, a página com a versão mais nova do instalador abre no seu navegador. Nenhum dado do cofre é enviado.',
    );
    if (ok) abrirNoNavegador(PAGINA_ATUALIZACOES);
  }

  async function trancar() {
    try { await gravarAgora(); } catch (e) {
      Alert.alert('Atenção', `A última gravação falhou: ${e.message}\n\nConfira se o disco do cofre está conectado antes de trancar.`);
      return;
    }
    sairLocalmente();
  }

  const dias = diasDesde(sit.ultimaCopia?.quando);
  const alertaCopia = precisaDeCopia();
  const hosts = Object.keys(autorizacoes);

  return (
    <View style={u.tela}>
      <ScrollView contentContainerStyle={[u.rolagem, { maxWidth: 880 }]}>
        <Topo titulo="Cofre" subtitulo="Seus dados ficam só neste arquivo, trancados com a sua senha.">
          <Botao icone="lock-closed-outline" texto="Trancar agora" onPress={trancar} />
        </Topo>

        <View style={{ gap: 16 }}>
          <Painel titulo="Onde estão os seus dados">
            <Linha icone="document-lock-outline" titulo="Arquivo do cofre" texto={sit.caminho} cor={salvia.tinta} />
            <Linha
              icone={sit.erroGravacao ? 'alert-circle-outline' : 'checkmark-circle-outline'}
              cor={sit.erroGravacao ? semantica.erro.tinta : semantica.sucesso.tinta}
              titulo={sit.erroGravacao ? 'A última gravação falhou' : 'Tudo gravado'}
              texto={sit.erroGravacao
                ? `${sit.erroGravacao}. Se o cofre está num HD externo ou pen drive, confira se está conectado. O programa tenta de novo na próxima alteração.`
                : (sit.ultimaGravacao ? `Última gravação: ${quando(sit.ultimaGravacao)}. Cada alteração é gravada na hora.` : 'Cada alteração é gravada na hora.')}
            />
            <View style={s.acoes}>
              <Botao icone="swap-horizontal-outline" texto="Mudar o cofre de lugar" onPress={mover} carregando={movendo} />
            </View>
            <Text style={s.nota}>Para guardar o cofre num HD externo, conecte o HD e use “Mudar o cofre de lugar”. Com o HD desconectado, o cofre não abre.</Text>
          </Painel>

          <Painel
            titulo="Cópia de segurança"
            subtitulo="É responsabilidade sua. Se este computador quebrar ou for roubado, só a cópia salva os seus registros."
            style={alertaCopia ? { borderColor: semantica.atencao.borda, backgroundColor: semantica.atencao.veu } : null}
          >
            <Linha
              icone={alertaCopia ? 'warning-outline' : 'shield-checkmark-outline'}
              cor={alertaCopia ? semantica.atencao.tinta : semantica.sucesso.tinta}
              titulo={sit.ultimaCopia
                ? `Última cópia: ${quando(sit.ultimaCopia.quando)}${dias != null ? ` (há ${dias} ${dias === 1 ? 'dia' : 'dias'})` : ''}`
                : 'Nenhuma cópia de segurança feita ainda'}
              texto={sit.ultimaCopia ? `Gravada em: ${sit.ultimaCopia.onde}` : `Recomendamos uma cópia por semana, num pen drive ou HD externo. O Cofre lembra você depois de ${DIAS_PARA_LEMBRAR_COPIA} dias.`}
            />
            <View style={s.acoes}>
              <Botao principal icone="copy-outline" texto="Fazer cópia agora" onPress={copiar} carregando={copiando} />
            </View>
            <Text style={s.nota}>A cópia é o próprio cofre, trancado com a mesma senha. Para usar uma cópia, abra-a na tela de entrada (“Abrir meu cofre” › Trocar).</Text>
          </Painel>

          <Painel titulo="Senha">
            <Text style={s.texto}>Não existe “esqueci a senha”. Se você trocar, anote a nova num lugar seguro.</Text>
            <TrocarSenha />
          </Painel>

          <Painel titulo="Trancar sozinho">
            <Text style={s.texto}>Se o computador ficar parado, o cofre se tranca e pede a senha de novo.</Text>
            <View style={s.opcoes}>
              {[5, 15, 30, 60, 0].map((m) => (
                <Pressable
                  key={m}
                  onPress={() => { definirMinutosParaTrancar(m); setMinutos(m); }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: minutos === m }}
                  style={({ hovered }) => [s.opcao, minutos === m && s.opcaoAtiva, hovered && minutos !== m && s.opcaoHover]}
                >
                  <Text style={[s.opcaoTxt, minutos === m && s.opcaoTxtAtiva]}>{m === 0 ? 'Nunca' : m === 60 ? '1 hora' : `${m} min`}</Text>
                </Pressable>
              ))}
            </View>
          </Painel>

          <Painel titulo="Internet" subtitulo="O Cofre não usa a internet por conta própria.">
            <Text style={s.texto}>
              Só dois serviços públicos podem ser usados, e sempre depois de perguntar: a consulta de CEP
              (ViaCEP) e a lista de cidades (IBGE). Nenhum dado de cliente ou registro sai daqui.
              Recibos, cobranças e mensagens não são enviados pela internet: você baixa o PDF ou copia o
              texto e envia pelo seu e-mail ou WhatsApp.
            </Text>
            {hosts.length ? hosts.map((h) => (
              <View key={h} style={s.permissao}>
                <Ionicons name="globe-outline" size={16} color={tinta.t500} />
                <Text style={s.permissaoTxt}>{DESTINOS[h]?.nome || h}: permitido sempre (desde {quando(autorizacoes[h])})</Text>
                <Botao pequeno texto="Voltar a perguntar" onPress={() => { revogarAutorizacao(h); setAutorizacoes(autorizacoesPermanentes()); }} />
              </View>
            )) : <Text style={s.nota}>Nenhum serviço está permitido “sempre”. O Cofre pergunta antes de cada uso.</Text>}
          </Painel>

          <Painel titulo="Programa">
            <Linha icone="information-circle-outline" titulo={`Dr.Sig Cofre ${versao && versao !== 'navegador' ? versao : ''}`.trim()} texto="Versão de teste. O programa nunca se atualiza sozinho: versões novas chegam como um instalador novo, que você instala por cima, sem perder o cofre." />
            <View style={s.acoes}>
              <Botao icone="refresh-outline" texto="Procurar versão nova" onPress={procurarAtualizacao} />
            </View>
          </Painel>
        </View>
      </ScrollView>
    </View>
  );
}

const s = estilosSemEscala({
  linha: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 8 },
  linhaTitulo: { fontSize: 15, fontWeight: '600', color: tinta.t900 },
  linhaTexto: { fontSize: 13, color: tinta.t500, marginTop: 3, lineHeight: 19 },
  acoes: { flexDirection: 'row', gap: 10, marginTop: 10, flexWrap: 'wrap' },
  nota: { fontSize: 12, color: tinta.t500, lineHeight: 18, marginTop: 10 },
  texto: { fontSize: 14, color: tinta.t700, lineHeight: 21, marginBottom: 12 },
  entrada: {
    height: 40, borderWidth: 1, borderColor: papel.linhaForte, borderRadius: 8, paddingHorizontal: 12,
    fontSize: 14, color: tinta.t900, backgroundColor: papel.puro,
  },
  opcoes: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  opcao: {
    paddingHorizontal: 14, height: 34, borderRadius: 8, borderWidth: 1, borderColor: papel.linhaForte,
    alignItems: 'center', justifyContent: 'center', backgroundColor: papel.puro, cursor: 'pointer',
  },
  opcaoHover: { backgroundColor: papel.veu },
  opcaoAtiva: { backgroundColor: salvia.veu, borderColor: salvia.suave },
  opcaoTxt: { fontSize: 13, color: tinta.t700 },
  opcaoTxtAtiva: { color: salvia.funda, fontWeight: '600' },
  permissao: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  permissaoTxt: { flex: 1, fontSize: 13, color: tinta.t700 },
});
