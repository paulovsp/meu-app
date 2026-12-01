// ─── Topo da ficha do cliente, na versão de computador ──────────────────
//
// No celular a ficha é um cartão com o nome (que leva à edição sem dizer),
// dois botões largos (Férias, Paralisação) e os dados em lista, com um
// cartão vazio quando falta CPF/endereço. No computador:
//
//   • cabeçalho com avatar, nome, contato e a situação escrita
//     ("Em análise" / "Análise parada desde…") e a idade;
//   • ações com nome: Editar ficha, Novo registro, Férias, Paralisação;
//   • dados em dois quadros lado a lado (Acompanhamento e Cadastro),
//     só com o que está preenchido, e "Informações importantes" inteiro;
//   • histórico de paralisações à mão, com Editar em cada período.
import { View, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { papel, tinta, salvia, semantica } from '../theme';
import { Botao, Pilula } from '../web/ui';
import { estilosSemEscala } from '../web/larguraMaxima';
import { dataISOParaBR } from '../services/validacao';
import { descricaoDiaPagamento } from '../services/competencia';
import { documentoDoCliente, rotuloDocumento } from '../services/documento';

function Dado({ icone, rotulo, valor }) {
  if (!valor) return null;
  return (
    <View style={s.dado}>
      <Ionicons name={icone} size={16} color={tinta.t400} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.dadoRotulo}>{rotulo}</Text>
        <Text style={s.dadoValor}>{valor}</Text>
      </View>
    </View>
  );
}

function Quadro({ titulo, children, vazio }) {
  const algum = (Array.isArray(children) ? children : [children]).some(Boolean);
  return (
    <View style={s.quadro}>
      <Text style={s.quadroTitulo}>{titulo}</Text>
      {algum ? children : <Text style={s.quadroVazio}>{vazio}</Text>}
    </View>
  );
}

export default function FichaTopo({
  paciente, modalidade, horario, preco, idade, duracao, descontouParalisacoes,
  comArquivo, qtdRegistros, alternandoParalisacao, historicoParalisacoes = [],
  onEditar, onNovoRegistro, onFerias, onParalisacao, onEditarPeriodo,
}) {
  const parado = !!paciente.data_paralizacao;
  const br = (d) => (d ? dataISOParaBR(d) || d : null);
  const contato = [paciente.telefone, paciente.email].filter(Boolean).join('  ·  ');
  const documento = documentoDoCliente(paciente);

  return (
    <View style={s.tudo}>
      <View style={s.cabeca}>
        <View style={s.avatar}>
          <Text style={s.avatarTxt}>{(paciente.nome || 'A').charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text style={s.nome}>{paciente.nome || 'Cliente'}</Text>
          {contato ? <Text style={s.contato} selectable>{contato}</Text> : null}
          <View style={s.pilulas}>
            {idade ? <Pilula texto={idade} /> : null}
            {parado ? (
              <Pilula texto={`Análise parada desde ${br(paciente.data_paralizacao)}`} cor={semantica.erro.tinta} fundo={semantica.erro.veu} />
            ) : paciente.data_inicio ? (
              <Pilula texto="Em análise" cor={salvia.funda} fundo={salvia.veu} />
            ) : null}
            {modalidade ? <Pilula texto={modalidade} /> : null}
            {comArquivo ? <Pilula texto={`${qtdRegistros} ${qtdRegistros === 1 ? 'registro' : 'registros'}`} /> : null}
          </View>
        </View>
      </View>

      <View style={s.acoes}>
        <Botao icone="create-outline" texto="Editar ficha" onPress={onEditar} />
        {comArquivo ? <Botao principal icone="add" texto="Novo registro" onPress={onNovoRegistro} /> : null}
        <Botao icone="sunny-outline" texto="Férias" onPress={onFerias} rotulo={`Férias de ${paciente.nome}`} />
        <Botao
          icone={parado ? 'play-outline' : 'pause-outline'}
          texto={parado ? 'Retorno à análise' : 'Paralisação da análise'}
          perigo={!parado}
          carregando={alternandoParalisacao}
          onPress={onParalisacao}
        />
      </View>

      <View style={s.quadros}>
        <Quadro titulo="Acompanhamento" vazio="Nada preenchido ainda. Use Editar ficha.">
          <Dado icone="time-outline" rotulo="Horário" valor={horario} />
          <Dado icone="desktop-outline" rotulo="Modalidade" valor={modalidade} />
          <Dado icone="cash-outline" rotulo="Preço da sessão" valor={preco} />
          <Dado icone="card-outline" rotulo="Dia de pagamento" valor={descricaoDiaPagamento(paciente)} />
          <Dado icone="calendar-outline" rotulo="Início da análise" valor={br(paciente.data_inicio)} />
          <Dado icone="pause-circle-outline" rotulo="Paralisação" valor={parado ? br(paciente.data_paralizacao) : null} />
          <Dado
            icone="hourglass-outline"
            rotulo={descontouParalisacoes ? 'Duração da análise (sem contar as paralisações)' : 'Duração da análise'}
            valor={duracao}
          />
          <Dado icone="hand-left-outline" rotulo="Indicação" valor={paciente.como_chegou} />
        </Quadro>
        <Quadro titulo="Cadastro" vazio="Sem dados de cadastro. Use Editar ficha.">
          <Dado icone="gift-outline" rotulo="Nascimento" valor={paciente.nascimento ? `${br(paciente.nascimento)}${idade ? ` · ${idade}` : ''}` : null} />
          <Dado icone="id-card-outline" rotulo={rotuloDocumento(documento)} valor={documento?.numero} />
          <Dado icone="location-outline" rotulo="Endereço" valor={paciente.endereco} />
          <Dado icone="alert-circle-outline" rotulo="Telefone de emergência" valor={paciente.contato_emergencia} />
        </Quadro>
      </View>

      {paciente.info_relevantes ? (
        <View style={[s.quadro, s.quadroInteiro]}>
          <Text style={s.quadroTitulo}>Informações importantes</Text>
          <Text style={s.info} selectable>{paciente.info_relevantes}</Text>
        </View>
      ) : null}

      {historicoParalisacoes.length > 0 ? (
        <View style={[s.quadro, s.quadroInteiro]}>
          <Text style={s.quadroTitulo}>Paralisações ({historicoParalisacoes.length})</Text>
          {historicoParalisacoes.map((p) => (
            <View key={p.id} style={s.periodo}>
              <Ionicons name="pause-circle-outline" size={16} color={tinta.t500} />
              <Text style={s.periodoTxt}>
                De {br(p.data_inicio)} {p.data_fim ? `a ${br(p.data_fim)}` : 'até agora (em aberto)'}
              </Text>
              <Botao pequeno icone="create-outline" texto="Editar" onPress={() => onEditarPeriodo(p)} />
            </View>
          ))}
        </View>
      ) : null}

      {comArquivo ? (
        <View style={s.registrosTopo}>
          <Text style={s.registrosTitulo}>Registros</Text>
          {qtdRegistros ? <Text style={s.registrosSub}>Clique num registro para ler. O lápis edita, a lixeira apaga.</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const s = estilosSemEscala({
  tudo: { gap: 16, marginBottom: 8 },
  cabeca: { flexDirection: 'row', alignItems: 'center', gap: 18, flexWrap: 'wrap' },
  avatar: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: salvia.tinta,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarTxt: { color: '#FFFFFF', fontSize: 26, fontWeight: '600' },
  nome: { fontSize: 26, fontWeight: '700', color: tinta.t900, letterSpacing: -0.3 },
  contato: { fontSize: 14, color: tinta.t500, marginTop: 2 },
  pilulas: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  acoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quadros: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  quadro: {
    flexGrow: 1, flexBasis: 300, backgroundColor: papel.alto, borderRadius: 12,
    borderWidth: 1, borderColor: papel.linha, padding: 18, gap: 12,
  },
  quadroInteiro: { flexBasis: 'auto', flexGrow: 0 },
  quadroTitulo: { fontSize: 13, fontWeight: '700', color: tinta.t500, textTransform: 'uppercase', letterSpacing: 0.6 },
  quadroVazio: { fontSize: 13, color: tinta.t500 },
  dado: { flexDirection: 'row', gap: 10 },
  dadoRotulo: { fontSize: 12, color: tinta.t500 },
  dadoValor: { fontSize: 14, color: tinta.t900, lineHeight: 20 },
  info: { fontSize: 14, color: tinta.t700, lineHeight: 22 },
  periodo: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  periodoTxt: { flex: 1, fontSize: 14, color: tinta.t700 },
  registrosTopo: { marginTop: 8, paddingTop: 16, borderTopWidth: 1, borderTopColor: papel.linhaForte },
  registrosTitulo: { fontSize: 18, fontWeight: '700', color: tinta.t900 },
  registrosSub: { fontSize: 13, color: tinta.t500, marginTop: 2 },
});
