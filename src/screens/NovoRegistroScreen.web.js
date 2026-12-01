// ─── Novo registro (e editar registro), na versão de computador ─────────
//
// No celular eram dois passos: uma lista enorme para escolher o cliente e
// depois o formulário. No computador é uma mesa de escrita:
//
//  • à esquerda, a lista de clientes com busca: escolher um nome já abre
//    o registro dele, e dá para trocar sem voltar;
//  • no meio, o texto em uma folha larga, que cresce com o que se escreve,
//    com tipo, data da sessão e título em cima, e "Salvar" sempre à mão
//    (também com Ctrl+S);
//  • à direita, os últimos registros daquele cliente, para consulta
//    enquanto escreve.
//
// O que é gravado é exatamente o que o celular grava (NovoRegistroScreen.js):
// a mesma introdução automática, o mesmo HTML seguro, a mesma ligação com o
// compromisso pela data da sessão. O leitor de texto de foto é só do
// celular, por isso não aparece aqui. Guardar uma imagem como registro
// (tipo "Outros") funciona aqui também, com o mesmo armazenamento privado.
import { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, Alert, ActivityIndicator, Image } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  listarPacientes, addRecord, editRecord, getAppointmentByPatientAndDate, getRecords,
} from '../services/database';
import { mensagemDeErro } from '../services/erros';
import {
  dataBRParaISO, dataISOParaBR, dataParaISO, mascararDataBR, interpretarDataDigitada, hojeISO,
} from '../services/validacao';
import { useBloqueioAssinatura } from '../hooks/useBloqueioAssinatura';
import { useBloqueioArquivo } from '../hooks/useBloqueioArquivo';
import { papel, tinta, salvia, semantica } from '../theme';
import { Botao, Segmentos, Carregando, estilosUi as u } from '../web/ui';
import { estilosSemEscala } from '../web/larguraMaxima';
import {
  enviarImagemRegistro, linkDaImagem, apagarImagemRegistro, ehRegistroDeImagem,
} from '../services/imagensRegistro';

const TIPOS_REGISTRO = [
  { valor: 'sessao', label: 'Sessão' },
  { valor: 'estudo', label: 'Estudo' },
  { valor: 'outro', label: 'Outros' },
];

// Igual ao celular: a introdução dá contexto à Busca Dr.Sig.
const TIPO_CONTEXTO = {
  sessao: {
    rotulo: 'sessão clínica',
    descricao: 'anotações e observações clínicas referentes a um atendimento/sessão terapêutica realizada',
  },
  estudo: {
    rotulo: 'estudo ou material teórico',
    descricao: 'anotações de estudo, referências teóricas ou reflexões que embasam a compreensão do caso, sem relatar diretamente uma sessão',
  },
  outro: {
    rotulo: 'registro complementar',
    descricao: 'informações diversas — administrativas, anexos ou observações gerais — que não se enquadram como sessão ou estudo',
  },
  imagem: {
    rotulo: 'imagem guardada',
    descricao: 'uma imagem (foto, desenho ou documento digitalizado) guardada como registro, com as observações escritas pelo analista',
  },
};

function dataDigitadaValida(dataBR) {
  const iso = dataBRParaISO(dataBR);
  if (!iso) return false;
  const [a, m, d] = iso.split('-').map(Number);
  const x = new Date(a, m - 1, d);
  return x.getFullYear() === a && x.getMonth() === m - 1 && x.getDate() === d;
}

function formatarDataExtenso(data) {
  const dataFmt = data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const horaFmt = data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${dataFmt} às ${horaFmt}`;
}

function gerarIntroducao(tipoValor, pacienteNome, data, comImagem = false) {
  const info = (comImagem && TIPO_CONTEXTO.imagem) || TIPO_CONTEXTO[tipoValor] || TIPO_CONTEXTO.outro;
  const nome = pacienteNome || 'analisante não identificado';
  return `Registro do tipo ${info.rotulo}, referente ao analisante ${nome}, `
    + `criado em ${formatarDataExtenso(data)}. Este documento contém ${info.descricao}.`;
}

function removerIntroducaoAutomatica(conteudoCompleto) {
  const texto = conteudoCompleto || '';
  if (!texto.startsWith('Registro do tipo ')) return texto;
  const idx = texto.indexOf('\n\n');
  // Só a introdução, sem texto depois (imagem salva sem observações).
  return idx !== -1 ? texto.slice(idx + 2) : '';
}

function escaparHtml(t) {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function textoParaHtmlSeguro(t) {
  return escaparHtml(t || '').split('\n').join('<br>');
}
function htmlParaTextoPlano(html) {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<\/li>/gi, '\n')
    .replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

function trecho(record) {
  const t = htmlParaTextoPlano(removerIntroducaoAutomatica(record?.content || '')).replace(/\s+/g, ' ');
  return t.length > 160 ? `${t.slice(0, 160)}…` : t;
}

function dataCurta(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

const NOME_TIPO = { sessao: 'Sessão', estudo: 'Estudo', outro: 'Outros' };

export default function NovoRegistroScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  useBloqueioAssinatura(navigation);
  useBloqueioArquivo(navigation);

  const registroExistente = route.params?.record ?? null;
  const patientIdParam = route.params?.patientId ?? null;
  const dataSessaoParam = route.params?.dataSessao ?? null;
  const editando = registroExistente !== null;

  const [pacientes, setPacientes] = useState(null);
  const [paciente, setPaciente] = useState(null);
  const [busca, setBusca] = useState('');
  const [titulo, setTitulo] = useState(registroExistente?.title || '');
  const [tipo, setTipo] = useState(registroExistente?.category || registroExistente?.type || 'sessao');
  const [dataSessao, setDataSessao] = useState(
    editando && registroExistente?.date
      ? dataISOParaBR(dataParaISO(new Date(registroExistente.date)))
      : dataISOParaBR(dataSessaoParam || hojeISO())
  );
  const [conteudo, setConteudo] = useState(() => htmlParaTextoPlano(removerIntroducaoAutomatica(registroExistente?.content)));
  const [salvando, setSalvando] = useState(false);
  const [anteriores, setAnteriores] = useState(null);
  const [abertoId, setAbertoId] = useState(null);
  const [alturaTexto, setAlturaTexto] = useState(420);
  const mexeu = useRef(false);

  // Imagem guardada como registro (tipo "Outros"): a nova só sobe ao salvar.
  const [imagemGuardada, setImagemGuardada] = useState(
    ehRegistroDeImagem(registroExistente) ? registroExistente.file_uri : null
  );
  const [imagemNova, setImagemNova] = useState(null);
  const [linkGuardada, setLinkGuardada] = useState(null);
  const temImagem = !!(imagemNova || imagemGuardada);
  const previaImagem = imagemNova?.uri || linkGuardada;

  useEffect(() => {
    if (!imagemGuardada) { setLinkGuardada(null); return undefined; }
    let cancelado = false;
    linkDaImagem(imagemGuardada).then((url) => { if (!cancelado) setLinkGuardada(url); }).catch(() => {});
    return () => { cancelado = true; };
  }, [imagemGuardada]);

  async function escolherImagem() {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsEditing: false });
      if (r.canceled) return;
      const asset = r.assets?.[0];
      if (!asset?.uri) return;
      mexeu.current = true;
      setImagemNova(asset);
      setTipo('outro');
    } catch (e) {
      Alert.alert('Erro ao escolher imagem', e?.message || 'Tente de novo.');
    }
  }

  function tirarImagem() {
    mexeu.current = true;
    setImagemNova(null);
    setImagemGuardada(null);
  }

  function mudarTipo(v) {
    if (temImagem && v !== 'outro') {
      Alert.alert('Registro com imagem', 'A imagem fica guardada em registros do tipo "Outros". Para mudar o tipo, tire a imagem primeiro.');
      return;
    }
    mexeu.current = true;
    setTipo(v);
  }

  useEffect(() => {
    listarPacientes()
      .then((todos) => {
        setPacientes(todos);
        if (patientIdParam) setPaciente(todos.find((p) => p.id === patientIdParam) || null);
      })
      .catch((e) => { setPacientes([]); Alert.alert('Erro ao carregar clientes', mensagemDeErro(e)); });
  }, []);

  useEffect(() => {
    if (!paciente) { setAnteriores(null); return undefined; }
    let cancelado = false;
    setAnteriores(null);
    getRecords(paciente.id)
      .then((lista) => { if (!cancelado) setAnteriores((lista || []).filter((r) => r.id !== registroExistente?.id).slice(0, 8)); })
      .catch(() => { if (!cancelado) setAnteriores([]); });
    return () => { cancelado = true; };
  }, [paciente?.id]);

  function escolher(p) {
    if (editando || p.id === paciente?.id) return;
    setPaciente(p);
  }

  const salvar = useCallback(async () => {
    if (salvando) return;
    if (!paciente) { Alert.alert('Escolha o cliente', 'Escolha na lista à esquerda de quem é este registro.'); return; }
    if (!titulo.trim()) { Alert.alert('Falta o título', 'Dê um título ao registro.'); return; }
    if (tipo === 'sessao' && !dataDigitadaValida(dataSessao)) {
      Alert.alert('Data da sessão', 'Informe a data da sessão no formato DD/MM/AAAA.');
      return;
    }
    const texto = conteudo.trim();
    const imagemNoRegistro = tipo === 'outro' && temImagem;
    if (!texto && !imagemNoRegistro) { Alert.alert('Registro vazio', 'Escreva algo antes de salvar.'); return; }

    setSalvando(true);
    const caminhoAntigo = ehRegistroDeImagem(registroExistente) ? registroExistente.file_uri : null;
    let caminhoImagem = imagemNoRegistro ? imagemGuardada : null;
    let enviouNova = false;
    try {
      if (imagemNoRegistro && imagemNova) {
        caminhoImagem = await enviarImagemRegistro(paciente.id, imagemNova);
        enviouNova = true;
      }
      let appointmentId = null;
      let dataISO = null;
      if (tipo === 'sessao') {
        dataISO = dataBRParaISO(dataSessao);
        try {
          const c = await getAppointmentByPatientAndDate(paciente.id, dataISO);
          appointmentId = c?.id || null;
        } catch (_) { /* salva sem o vínculo */ }
      }
      const dataIntro = tipo === 'sessao'
        ? new Date(`${dataISO}T12:00:00`)
        : (editando && registroExistente.date ? new Date(registroExistente.date) : new Date());
      const intro = gerarIntroducao(tipo, paciente.nome, dataIntro, !!caminhoImagem);
      const final = texto ? `${intro}\n\n${textoParaHtmlSeguro(texto)}` : intro;
      const tipoArquivo = caminhoImagem ? 'image' : 'text';
      if (editando) {
        await editRecord(registroExistente.id, {
          type: tipoArquivo, title: titulo.trim(), content: final, category: tipo,
          ...(caminhoImagem || caminhoAntigo ? { fileUri: caminhoImagem } : {}),
          ...(tipo === 'sessao' ? { appointmentId, dataRegistro: dataISO } : {}),
        });
      } else {
        await addRecord(paciente.id, tipoArquivo, titulo.trim(), final, caminhoImagem, null, tipo, 'livre', appointmentId, dataISO);
      }
      if (caminhoAntigo && caminhoAntigo !== caminhoImagem) await apagarImagemRegistro(caminhoAntigo);
      mexeu.current = false;
      Alert.alert(editando ? 'Alterações salvas' : 'Registro salvo', '', [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (e) {
      if (enviouNova && caminhoImagem) await apagarImagemRegistro(caminhoImagem);
      Alert.alert('Erro', mensagemDeErro(e, 'Falha ao salvar.'));
    } finally {
      setSalvando(false);
    }
  }, [salvando, paciente, titulo, tipo, dataSessao, conteudo, editando, registroExistente, navigation, temImagem, imagemNova, imagemGuardada]);

  // Ctrl+S (ou Cmd+S) salva.
  const salvarRef = useRef(salvar);
  salvarRef.current = salvar;
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const tecla = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        salvarRef.current();
      }
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  // Fechar a aba com texto não salvo: o navegador pergunta antes.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const antes = (e) => { if (mexeu.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', antes);
    return () => window.removeEventListener('beforeunload', antes);
  }, []);

  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const lista = (pacientes || []).filter((p) => !termo || (p.nome || '').toLocaleLowerCase('pt-BR').includes(termo));
  const palavras = conteudo.trim() ? conteudo.trim().split(/\s+/).length : 0;

  return (
    <View style={s.tela}>
      {/* Coluna de clientes */}
      <View style={s.colunaClientes}>
        <Text style={s.colunaTitulo}>{editando ? 'Cliente' : 'De quem é o registro?'}</Text>
        {!editando ? (
          <TextInput
            value={busca}
            onChangeText={setBusca}
            placeholder="Buscar por nome"
            placeholderTextColor={tinta.t400}
            style={s.busca}
            accessibilityLabel="Buscar cliente"
          />
        ) : null}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 2, paddingBottom: 16 }}>
          {pacientes === null ? <Carregando /> : lista.length === 0 ? (
            <Text style={[u.detalhe, { padding: 12 }]}>Nenhum cliente encontrado.</Text>
          ) : lista.map((p) => {
            const sel = paciente?.id === p.id;
            const bloqueado = editando && !sel;
            return (
              <Pressable
                key={p.id}
                onPress={() => escolher(p)}
                disabled={bloqueado}
                accessibilityRole="radio"
                accessibilityState={{ checked: sel }}
                style={({ hovered }) => [s.cliente, sel && s.clienteSel, hovered && !sel && !bloqueado && { backgroundColor: papel.veu }, bloqueado && { opacity: 0.4 }]}
              >
                <View style={[s.avatar, sel && { backgroundColor: salvia.funda }]}>
                  <Text style={s.avatarTxt}>{(p.nome || '?').charAt(0).toUpperCase()}</Text>
                </View>
                <Text style={[s.clienteNome, sel && { color: salvia.funda, fontWeight: '600' }]} numberOfLines={1}>{p.nome}</Text>
                {p.eh_supervisionando && p.eh_analisante === false ? <Text style={s.marcaSup}>superv.</Text> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Folha de escrita */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={s.centro} keyboardShouldPersistTaps="handled">
        {!paciente ? (
          <View style={s.semCliente}>
            <Ionicons name="arrow-back-outline" size={22} color={salvia.suave} />
            <Text style={s.semClienteTxt}>Escolha um cliente na lista para começar a escrever.</Text>
          </View>
        ) : (
          <View style={s.folha}>
            <View style={s.folhaTopo}>
              <View style={{ flex: 1, minWidth: 220 }}>
                <Text style={s.rotulo}>{editando ? 'EDITANDO REGISTRO DE' : 'NOVO REGISTRO PARA'}</Text>
                <Text style={s.nomeCliente}>{paciente.nome}</Text>
              </View>
              <Segmentos opcoes={TIPOS_REGISTRO} valor={tipo} onChange={mudarTipo} />
            </View>

            <View style={s.camposLinha}>
              {tipo === 'sessao' ? (
                <View style={{ width: 160, gap: 6 }}>
                  <Text style={s.campoRotulo}>Data da sessão</Text>
                  <TextInput
                    value={dataSessao}
                    onChangeText={(t) => { mexeu.current = true; setDataSessao(mascararDataBR(t)); }}
                    onBlur={() => setDataSessao((v) => interpretarDataDigitada(v) || v)}
                    placeholder="DD/MM/AAAA"
                    placeholderTextColor={tinta.t400}
                    maxLength={10}
                    style={s.campo}
                  />
                </View>
              ) : null}
              <View style={{ flex: 1, minWidth: 260, gap: 6 }}>
                <Text style={s.campoRotulo}>Título</Text>
                <TextInput
                  value={titulo}
                  onChangeText={(t) => { mexeu.current = true; setTitulo(t); }}
                  placeholder="Ex.: Sessão 12 — transferência"
                  placeholderTextColor={tinta.t400}
                  style={s.campo}
                  autoFocus={!editando}
                />
              </View>
            </View>
            {tipo === 'sessao' ? (
              <Text style={u.detalhe}>A data liga este registro à sessão da agenda nesse dia, se houver.</Text>
            ) : null}

            {tipo === 'outro' ? (
              temImagem ? (
                <View style={s.imagemBox}>
                  {previaImagem ? (
                    <Image source={{ uri: previaImagem }} style={s.imagemPrevia} resizeMode="contain" accessibilityLabel="Imagem do registro" />
                  ) : (
                    <View style={[s.imagemPrevia, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={salvia.tinta} /></View>
                  )}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    <Botao pequeno icone="swap-horizontal-outline" texto="Trocar imagem" onPress={escolherImagem} desabilitado={salvando} />
                    <Botao pequeno perigo icone="trash-outline" texto="Tirar imagem" onPress={tirarImagem} desabilitado={salvando} />
                  </View>
                </View>
              ) : (
                <Pressable
                  onPress={escolherImagem}
                  accessibilityRole="button"
                  style={({ hovered }) => [s.imagemEscolher, hovered && { borderColor: salvia.suave, backgroundColor: salvia.veu }]}
                >
                  <Ionicons name="image-outline" size={22} color={salvia.funda} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={s.imagemEscolherTitulo}>Guardar uma imagem como registro</Text>
                    <Text style={u.detalhe}>
                      Escolha uma foto, desenho ou documento digitalizado do computador. Ela fica guardada,
                      protegida, na pasta do cliente, em Outros. Só você tem acesso. O texto abaixo é opcional.
                    </Text>
                  </View>
                </Pressable>
              )
            ) : null}

            <TextInput
              value={conteudo}
              onChangeText={(t) => { mexeu.current = true; setConteudo(t); }}
              multiline
              placeholder={tipo === 'outro' && temImagem ? 'Observações sobre a imagem (opcional)…' : 'Escreva aqui…'}
              placeholderTextColor={tinta.t400}
              style={[s.texto, { height: alturaTexto }]}
              // No navegador a altura medida é a da própria caixa enquanto o texto
              // cabe: só cresce quando o texto passa do fim (senão crescia sem
              // parar e a tela travava).
              onContentSizeChange={(e) => {
                const h = e.nativeEvent.contentSize.height;
                setAlturaTexto((a) => (h > a + 2 ? Math.ceil(h) + 40 : a));
              }}
              accessibilityLabel="Texto do registro"
            />

            <View style={s.rodape}>
              <Text style={u.detalhe}>{palavras} {palavras === 1 ? 'palavra' : 'palavras'} · Ctrl+S salva</Text>
              <View style={{ flex: 1 }} />
              <Botao texto="Cancelar" onPress={() => navigation.goBack()} />
              <Botao principal icone="checkmark" texto={editando ? 'Salvar alterações' : 'Salvar registro'} carregando={salvando} onPress={salvar} />
            </View>
          </View>
        )}
      </ScrollView>

      {/* Registros anteriores */}
      {paciente ? (
        <View style={s.colunaLado}>
          <Text style={s.colunaTitulo}>Registros anteriores</Text>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
            {anteriores === null ? <ActivityIndicator color={salvia.tinta} /> : anteriores.length === 0 ? (
              <Text style={u.detalhe}>Nenhum registro anterior de {paciente.nome}.</Text>
            ) : anteriores.map((r) => {
              const aberto = abertoId === r.id;
              return (
                <Pressable
                  key={r.id}
                  onPress={() => setAbertoId(aberto ? null : r.id)}
                  accessibilityRole="button"
                  style={({ hovered }) => [s.anterior, hovered && { borderColor: salvia.suave }]}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={s.anteriorTitulo} numberOfLines={1}>{r.title || NOME_TIPO[r.category] || 'Registro'}</Text>
                    <Text style={u.detalhe}>{dataCurta(r.date)}</Text>
                  </View>
                  <Text style={s.anteriorTxt} numberOfLines={aberto ? undefined : 3}>
                    {aberto ? htmlParaTextoPlano(removerIntroducaoAutomatica(r.content || '')) : trecho(r)}
                  </Text>
                  <Text style={s.anteriorMais}>{aberto ? 'Recolher' : 'Ler inteiro'}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const s = estilosSemEscala({
  tela: { flex: 1, flexDirection: 'row', backgroundColor: papel.base },
  colunaClientes: {
    width: 260, borderRightWidth: 1, borderRightColor: papel.linha, backgroundColor: papel.alto,
    paddingHorizontal: 12, paddingTop: 20, gap: 10,
  },
  colunaLado: {
    width: 300, borderLeftWidth: 1, borderLeftColor: papel.linha, backgroundColor: papel.alto,
    paddingHorizontal: 16, paddingTop: 20, gap: 10,
  },
  colunaTitulo: { fontSize: 13, fontWeight: '700', color: tinta.t700, paddingHorizontal: 4 },
  busca: {
    height: 36, borderWidth: 1, borderColor: papel.linhaForte, borderRadius: 8, backgroundColor: papel.puro,
    paddingHorizontal: 10, fontSize: 13, color: tinta.t900,
  },
  cliente: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, height: 40, borderRadius: 8, cursor: 'pointer' },
  clienteSel: { backgroundColor: salvia.veu },
  avatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: salvia.tinta, alignItems: 'center', justifyContent: 'center' },
  avatarTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  clienteNome: { flex: 1, fontSize: 14, color: tinta.t900 },
  marcaSup: { fontSize: 10, color: tinta.t500 },
  centro: { padding: 28, paddingBottom: 60, alignItems: 'center' },
  semCliente: { marginTop: 80, alignItems: 'center', gap: 10 },
  semClienteTxt: { fontSize: 15, color: tinta.t500 },
  folha: {
    width: '100%', maxWidth: 820, backgroundColor: papel.puro, borderRadius: 14, borderWidth: 1,
    borderColor: papel.linha, padding: 28, gap: 14,
    shadowColor: '#4E4941', shadowOpacity: 0.06, shadowRadius: 18, shadowOffset: { width: 0, height: 6 },
  },
  folhaTopo: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  rotulo: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, color: tinta.t500 },
  nomeCliente: { fontSize: 22, fontWeight: '600', color: tinta.t900, letterSpacing: -0.3, marginTop: 2 },
  camposLinha: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  campoRotulo: { fontSize: 12, fontWeight: '600', color: tinta.t700 },
  campo: {
    height: 38, borderWidth: 1, borderColor: papel.linhaForte, borderRadius: 8, paddingHorizontal: 12,
    fontSize: 14, color: tinta.t900, backgroundColor: papel.puro,
  },
  texto: {
    borderTopWidth: 1, borderTopColor: papel.linha, paddingTop: 18, fontSize: 16, lineHeight: 27,
    color: tinta.t900, textAlignVertical: 'top', outlineStyle: 'none',
  },
  rodape: {
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderTopWidth: 1,
    borderTopColor: papel.linha, paddingTop: 14,
  },
  anterior: {
    borderWidth: 1, borderColor: papel.linha, borderRadius: 10, padding: 12, gap: 6, backgroundColor: papel.puro, cursor: 'pointer',
  },
  anteriorTitulo: { flex: 1, fontSize: 13, fontWeight: '600', color: tinta.t900 },
  anteriorTxt: { fontSize: 13, color: tinta.t700, lineHeight: 19 },
  anteriorMais: { fontSize: 12, fontWeight: '600', color: salvia.funda },
  imagemBox: { gap: 10 },
  imagemPrevia: {
    width: '100%', height: 360, borderRadius: 10, backgroundColor: papel.alto,
    borderWidth: 1, borderColor: papel.linha,
  },
  imagemEscolher: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 10,
    borderWidth: 1, borderStyle: 'dashed', borderColor: papel.linhaForte, cursor: 'pointer',
  },
  imagemEscolherTitulo: { fontSize: 14, fontWeight: '600', color: salvia.funda },
  aviso: { color: semantica.erro.tinta },
});
