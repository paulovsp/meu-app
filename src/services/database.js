import {
  mesDeCompetencia, diaNaCobranca, pagaNoFimDoMes, modoSemDiaFixo, STATUS_PREVISTOS,
} from './competencia';
import { dataParaISO, hojeISO, diaSemanaDeISO } from './validacao';
import { ehTipoGrupo } from './tiposEvento';
import {
  STATUS_FERIAS, horarioFicaEmFerias, feriasDoAnalistaNaData, sessaoCobravelComFerias, sessaoPrevistaComFerias,
  ocorrenciaContaComFerias, valorMensalFixoComFerias, datasDoPeriodo,
} from './ferias';

// ── PACIENTES (Supabase — tabela `patients`) ───────────

async function getUserId() {
  const { supabase } = require('./supabase');
  const { data: { session } } = await supabase.auth.getSession();
  return session.user.id;
}

export async function listarPacientes() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.from('patients').select('*').order('nome', { ascending: true });
  if (error) throw error;
  return data;
}

export async function inserirPaciente({
  nome, nascimento, data_inicio, data_paralizacao, telefone, email, cpf,
  documento_tipo, documento_numero, documento_pais,
  horario, preco_sessao, preco_moeda, modalidade, endereco,
  contato_emergencia, como_chegou, info_relevantes, dia_pagamento, dia_pagamento_modo, tipo_cobranca,
  valor_mensal_fixo, eh_analisante, eh_supervisionando,
  cep, logradouro, numero, complemento, bairro, cidade, uf, endereco_pais,
}) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { data, error } = await supabase
    .from('patients')
    .insert({
      user_id: userId, nome, nascimento: nascimento || null, data_inicio: data_inicio || null,
      data_paralizacao: data_paralizacao || null,
      telefone: telefone || null, email: email || null, cpf: cpf || null,
      // Documento de quem não tem CPF (migration 0119): passaporte, RNE/CRNM
      // ou documento de outro país. Ver services/documento.js.
      documento_tipo: documento_tipo || 'cpf',
      documento_numero: documento_numero || null,
      documento_pais: documento_pais || null,
      horario: horario || null, preco_sessao: preco_sessao || null, preco_moeda: preco_moeda || 'BRL',
      modalidade: modalidade || null, endereco: endereco || null,
      // As partes do endereço (migration 0082) andam junto com a linha
      // montada: `endereco` continua sendo o que a ficha mostra, e as
      // partes é que permitem reabrir o formulário já preenchido.
      cep: cep || null, logradouro: logradouro || null, numero: numero || null,
      complemento: complemento || null, bairro: bairro || null,
      cidade: cidade || null, uf: uf || null,
      // Endereço fora do Brasil (migration 0119): o país; vazio = Brasil.
      endereco_pais: (endereco_pais || '').trim() || null,
      contato_emergencia: contato_emergencia || null, como_chegou: como_chegou || null,
      info_relevantes: info_relevantes || null, dia_pagamento: dia_pagamento || null,
      // Até 01/12/2026 este campo não era enviado: a ficha mostrava a
      // escolha (último dia, última sessão, quinto dia útil), mas o banco
      // ficava sempre em 'dia_fixo' e a opção "sumia" ao reabrir.
      dia_pagamento_modo: dia_pagamento_modo || 'dia_fixo',
      tipo_cobranca: tipo_cobranca || 'mensal',
      valor_mensal_fixo: tipo_cobranca === 'mensal_fixo' ? (valor_mensal_fixo || null) : null,
      eh_analisante: eh_analisante !== false,
      eh_supervisionando: eh_supervisionando === true,
    })
    .select()
    .single();
  if (error) throw error;
  return data.id;
}

// `data_paralizacao` não é parâmetro aqui de propósito: uma vez que o
// paciente já existe, esse campo só pode mudar via marcarParalizacao/
// marcarRetorno/editarPeriodoParalizacao/excluirPeriodoParalizacao (ver
// seção "Paralisação / retorno da análise" abaixo), nunca por um "salvar"
// genérico da ficha — foi exatamente isso que desincronizava o histórico.
export async function editarPaciente({
  id, nome, nascimento, data_inicio, telefone, email, cpf,
  documento_tipo, documento_numero, documento_pais,
  horario, preco_sessao, preco_moeda, modalidade, endereco,
  contato_emergencia, como_chegou, info_relevantes, dia_pagamento, dia_pagamento_modo, tipo_cobranca,
  valor_mensal_fixo, eh_analisante, eh_supervisionando,
  cep, logradouro, numero, complemento, bairro, cidade, uf, endereco_pais,
}) {
  const { supabase } = require('./supabase');
  const { error } = await supabase
    .from('patients')
    .update({
      nome, nascimento: nascimento || null, data_inicio: data_inicio || null,
      telefone: telefone || null, email: email || null, cpf: cpf || null,
      // Documento de quem não tem CPF (migration 0119): passaporte, RNE/CRNM
      // ou documento de outro país. Ver services/documento.js.
      documento_tipo: documento_tipo || 'cpf',
      documento_numero: documento_numero || null,
      documento_pais: documento_pais || null,
      horario: horario || null, preco_sessao: preco_sessao || null, preco_moeda: preco_moeda || 'BRL',
      modalidade: modalidade || null, endereco: endereco || null,
      // As partes do endereço (migration 0082) andam junto com a linha
      // montada: `endereco` continua sendo o que a ficha mostra, e as
      // partes é que permitem reabrir o formulário já preenchido.
      cep: cep || null, logradouro: logradouro || null, numero: numero || null,
      complemento: complemento || null, bairro: bairro || null,
      cidade: cidade || null, uf: uf || null,
      // Endereço fora do Brasil (migration 0119): o país; vazio = Brasil.
      endereco_pais: (endereco_pais || '').trim() || null,
      contato_emergencia: contato_emergencia || null, como_chegou: como_chegou || null,
      info_relevantes: info_relevantes || null, dia_pagamento: dia_pagamento || null,
      // Até 01/12/2026 este campo não era enviado: a ficha mostrava a
      // escolha (último dia, última sessão, quinto dia útil), mas o banco
      // ficava sempre em 'dia_fixo' e a opção "sumia" ao reabrir.
      dia_pagamento_modo: dia_pagamento_modo || 'dia_fixo',
      tipo_cobranca: tipo_cobranca || 'mensal',
      valor_mensal_fixo: tipo_cobranca === 'mensal_fixo' ? (valor_mensal_fixo || null) : null,
      eh_analisante: eh_analisante !== false,
      eh_supervisionando: eh_supervisionando === true,
    })
    .eq('id', id);
  if (error) throw error;
}

/**
 * Quanto dado existe pendurado num analisante.
 *
 * Existe para que a confirmação de exclusão possa DIZER o tamanho do que
 * vai embora, em vez de perguntar "deseja remover?" como se fosse tirar
 * uma linha de uma lista. Apagar um analisante derruba, em cascata,
 * sessions, records, transcript_turns, appointments, pagamentos,
 * relatorios, autorizações, paralisações e toda a elaboração dos núcleos —
 * anos de trabalho, sem volta.
 *
 * `head: true` + `count: 'exact'` conta no servidor e não traz linha
 * nenhuma; roda só no instante em que alguém pede pra excluir.
 */
export async function contarDadosDoPaciente(patientId) {
  const { supabase } = require('./supabase');
  const conta = (tabela) => supabase
    .from(tabela)
    .select('id', { count: 'exact', head: true })
    .eq('patient_id', patientId);

  // `sessions` fica fora: as transcrições antigas viraram registros
  // (migration 0111) e contá-las de novo dobraria o número.
  const [registros, compromissos, relatorios, pagamentos] = await Promise.all([
    conta('records'), conta('appointments'),
    conta('relatorios'), conta('pagamentos'),
  ]);

  return {
    registros: registros.count ?? 0,
    compromissos: compromissos.count ?? 0,
    relatorios: relatorios.count ?? 0,
    pagamentos: pagamentos.count ?? 0,
  };
}

// Apaga o paciente e tudo que depende dele (sessions, records,
// transcript_turns, agenda, financeiro, núcleos/objetivo, relatórios) via
// `on delete cascade` nas FKs definidas nas migrations do Supabase.
export async function deletarPaciente(id) {
  const { supabase } = require('./supabase');
  // As imagens guardadas como registro ficam no Storage, fora do cascade:
  // apaga antes, senão sobrariam arquivos de um cliente que não existe mais.
  await require('./imagensRegistro').apagarImagensDoPaciente(id);
  const { error } = await supabase.from('patients').delete().eq('id', id);
  if (error) throw error;
}

// ── SESSÕES (só leitura) ───────────────────────────────
// A gravação e a transcrição de sessões saíram do app na remodelagem
// Agenda/Arquivo (código guardado no ramo arquivo/gravacao-transcricao-
// 2026-11-19). As transcrições antigas viraram registros (migration 0111);
// a tabela `sessions` continua no banco intocada, e só a exportação de
// dados (LGPD) ainda a lê — o que é da pessoa sai inteiro.

export async function getSessions(patientId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('sessions')
    .select('*')
    .eq('patient_id', patientId)
    .order('date', { ascending: false });
  if (error) throw error;
  return data;
}

// O resumo de hoje (contador "x/y sessões hoje") mora em agendaResumo.js
// (getResumoAgendaHoje), junto com a regra do dia que a Agenda usa.

// ── REGISTROS ──────────────────────────────────────────

export async function getRecords(patientId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('records')
    .select('*')
    .eq('patient_id', patientId)
    .order('date', { ascending: false });
  if (error) throw error;
  return data;
}

/** `appointmentId`/`dataRegistro` (opcionais): registro do tipo "sessão"
 * (Novo Registro) vinculado a um compromisso específico — fecha o mesmo
 * critério de "tem relato" usado por `listarStatusSessoes`/
 * `getContagemSessoesSemRelato`. `dataRegistro` (ISO) é a data que a
 * própria usuária escolheu pra sessão — sem ela, cai no comportamento de
 * sempre (data de agora). */
export async function addRecord(patientId, type, title, content, fileUri, sessionId, category, author, appointmentId = null, dataRegistro = null) {
  const { supabase } = require('./supabase');
  const authorNorm = normalizarAuthor(author);
  const { data, error } = await supabase
    .from('records')
    .insert({
      patient_id: patientId, session_id: sessionId || null, type: type || null,
      title: title || '', content: content || '', file_uri: fileUri || null,
      date: dataRegistro || new Date().toISOString(), category: category || null, author: authorNorm,
      appointment_id: appointmentId || null,
    })
    .select()
    .single();
  if (error) throw error;
  return data.id;
}

/** Um registro pelo id — para a tela de detalhe reler depois de editar. */
export async function getRecordById(id) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.from('records').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function deleteRecord(id) {
  const { supabase } = require('./supabase');
  const { data: apagados, error } = await supabase
    .from('records').delete().eq('id', id).select('type, file_uri');
  if (error) throw error;
  // Registro que era uma imagem guardada: o arquivo vai junto.
  const { ehRegistroDeImagem, apagarImagemRegistro } = require('./imagensRegistro');
  for (const r of apagados || []) {
    if (ehRegistroDeImagem(r)) await apagarImagemRegistro(r.file_uri);
  }
}

export async function editRecord(id, { type, title, content, category, appointmentId, dataRegistro, fileUri }) {
  const { supabase } = require('./supabase');
  const payload = { type: type || null, title: title || '', content: content || '', category: category || null };
  if (fileUri !== undefined) payload.file_uri = fileUri || null;
  if (appointmentId !== undefined) payload.appointment_id = appointmentId || null;
  if (dataRegistro !== undefined) payload.date = dataRegistro;
  const { error } = await supabase
    .from('records')
    .update(payload)
    .eq('id', id);
  if (error) throw error;
}

/** Compromisso do paciente numa data específica (qualquer status) — usado
 * pra vincular um registro escrito (Novo Registro, tipo "Sessão") ao
 * compromisso da mesma data, quando existir. `limit(1)` em vez de
 * `maybeSingle()`: paciente com dois horários no mesmo dia (raro, mas
 * possível) não deve derrubar o salvamento do registro. */
export async function getAppointmentByPatientAndDate(patientId, dataISO) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('appointments')
    .select('id, status')
    .eq('patient_id', patientId)
    .eq('date', dataISO)
    .order('start_time', { ascending: true })
    .limit(1);
  if (error) throw error;
  return data?.[0] || null;
}

// ── NORMALIZAÇÃO DE AUTOR ──────────────────────────────

export function normalizarAuthor(autor) {
  if (!autor) return 'analyst';
  const v = autor.toLowerCase().trim();
  if (v === 'analyst' || v === 'analista') return 'analyst';
  if (v === 'analysand' || v === 'analisante') return 'analysand';
  if (v === 'alternado') return 'alternado';
  return 'analyst';
}

// ===================== AGENDA: DISPONIBILIDADE =====================
// `availability_slots`/`appointments` vivem no Supabase (ver
// supabase/migrations/0004_child_tables.sql).

// ---------- ANALISANTES (para o seletor da tela de disponibilidade) ----------

export async function getPatients() {
  const rows = await listarPacientes();
  return rows.map((row) => ({
    id: row.id, name: row.nome,
    eh_analisante: row.eh_analisante !== false,
    eh_supervisionando: row.eh_supervisionando === true,
  }));
}

export async function addPatient(nome, { ehAnalisante = true, ehSupervisionando = false } = {}) {
  if (!nome || !nome.trim()) return null;

  const id = await inserirPaciente({
    nome: nome.trim(), eh_analisante: ehAnalisante, eh_supervisionando: ehSupervisionando,
  });
  return { id, name: nome.trim() };
}

// ---------- DISPONIBILIDADE (Supabase — tabela `availability_slots`) -----

function achatarSlotComPaciente(row) {
  const { patients, ...resto } = row;
  return {
    ...resto,
    patient_name: patients?.nome ?? null,
    patient_telefone: patients?.telefone ?? null,
    patient_preco: patients?.preco_sessao ?? null,
    patient_preco_moeda: patients?.preco_moeda ?? null,
  };
}

/** Preenche `participantes` (lista {id, nome}) em cada slot de tipo "em
 * grupo" — uma única consulta em lote pra todos os slots, em vez de uma
 * por slot. */
async function anexarParticipantesAosSlots(slots) {
  const { supabase } = require('./supabase');
  const idsGrupo = slots.filter((s) => s.tipo?.endsWith('_grupo')).map((s) => s.id);
  if (idsGrupo.length === 0) return slots.map((s) => ({ ...s, participantes: [] }));

  const { data, error } = await supabase
    .from('slot_participantes')
    .select('slot_id, patient_id, valor_sessao, tipo_cobranca, patients(nome, preco_sessao, preco_moeda, tipo_cobranca)')
    .in('slot_id', idsGrupo);
  if (error) throw error;

  const porSlot = {};
  (data || []).forEach((p) => {
    if (!porSlot[p.slot_id]) porSlot[p.slot_id] = [];
    porSlot[p.slot_id].push({
      id: p.patient_id,
      nome: p.patients?.nome ?? null,
      // Valor/cobrança combinados PRA ESTE GRUPO (migration 0051). Nulos
      // = herda a ficha da pessoa — o formulário mostra essa herança como
      // placeholder, e quem calcula usa `valorEfetivoParticipante`.
      valorSessao: p.valor_sessao,
      tipoCobranca: p.tipo_cobranca,
      precoFicha: p.patients?.preco_sessao ?? null,
      precoMoedaFicha: p.patients?.preco_moeda ?? 'BRL',
      tipoCobrancaFicha: p.patients?.tipo_cobranca || 'mensal',
    });
  });

  return slots.map((s) => ({ ...s, participantes: porSlot[s.id] || [] }));
}

/** Diferença em semanas completas entre duas datas ISO (`YYYY-MM-DD`) —
 * base de `slotAtivoNaData` pra saber em que semana do ciclo de 4 uma data
 * cai, a partir da data de referência (1ª sessão) de um horário
 * quinzenal/personalizado. */
function semanasEntre(dataInicioISO, dataFimISO) {
  const [a1, m1, d1] = dataInicioISO.split('-').map(Number);
  const [a2, m2, d2] = dataFimISO.split('-').map(Number);
  const inicio = Date.UTC(a1, m1 - 1, d1);
  const fim = Date.UTC(a2, m2 - 1, d2);
  return Math.floor(Math.round((fim - inicio) / 86400000) / 7);
}

/** Um horário está "ativo" numa data específica? Além do `day_of_week`
 * (já filtrado por quem chama), horários quinzenais/personalizados só
 * valem nas semanas do ciclo de 4 marcadas em `recorrencia_semanas_ativas`,
 * e horários avulsos só valem na própria `data_avulsa`. `semanal` (e
 * qualquer horário antigo, sem `recorrencia_tipo` ainda) continua ativo
 * toda semana, como sempre. */
export function slotAtivoNaData(slot, dataISO) {
  const tipo = slot.recorrencia_tipo || 'semanal';
  if (tipo === 'avulso') return slot.data_avulsa === dataISO;
  if (tipo === 'semanal') return true;
  if (!slot.recorrencia_data_referencia || !slot.recorrencia_semanas_ativas?.length) return true;
  const semanas = semanasEntre(slot.recorrencia_data_referencia, dataISO);
  if (semanas < 0) return false;
  const semanaCiclo = (semanas % 4) + 1;
  return slot.recorrencia_semanas_ativas.includes(semanaCiclo);
}

/** Horários "temporariamente livres" de uma data: o analisante tem horário
 * quinzenal/personalizado (1, 2 ou 3 vezes no ciclo de 4 semanas) nesse dia
 * da semana, mas esta semana não é dele. Sem isto o horário simplesmente
 * sumia da Agenda nas semanas de folga, e a psicanalista não via que o
 * espaço estava vago. Só entra quando:
 *  - o horário tem alguém (analisante, grupo ou "outros") — um horário
 *    livre não precisa de aviso de folga;
 *  - a 1ª sessão já aconteceu (antes dela não há ciclo);
 *  - nenhum outro horário ativo nessa data começa na mesma hora (ex: dois
 *    quinzenais que se revezam), e não há compromisso marcado nessa hora.
 * Devolve um item por hora de início, na ordem do relógio. */
export function horariosTemporariamenteLivres(slots, dataISO, compromissos = []) {
  const diaSemana = diaSemanaDeISO(dataISO);
  const doDia = (slots || []).filter((s) => s.day_of_week === diaSemana);
  const ocupadasPorAtivos = new Set(
    doDia.filter((s) => slotAtivoNaData(s, dataISO)).map((s) => s.start_time)
  );
  const ocupadasPorCompromisso = new Set(
    (compromissos || []).filter((a) => a.date === dataISO).map((a) => a.start_time)
  );
  const porHora = new Map();
  for (const s of doDia) {
    const tipo = s.recorrencia_tipo || 'semanal';
    if (tipo !== 'quinzenal' && tipo !== 'personalizada') continue;
    const temAlguem = !!s.patient_id || s.tipo === 'outros' || ehTipoGrupo(s.tipo);
    if (!temAlguem) continue;
    if (!s.recorrencia_data_referencia || s.recorrencia_data_referencia > dataISO) continue;
    if (slotAtivoNaData(s, dataISO)) continue;
    if (ocupadasPorAtivos.has(s.start_time) || ocupadasPorCompromisso.has(s.start_time)) continue;
    if (!porHora.has(s.start_time)) porHora.set(s.start_time, s);
  }
  return [...porHora.values()].sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));
}

/**
 * Duas faixas no MESMO dia da semana só conflitam de verdade se existir
 * alguma data em que as duas valem. Um horário avulso vale numa data só:
 * se ela já passou, ele não pode colidir com nada que se crie agora; se não
 * passou, só colide com quem estiver ativo naquela data.
 *
 * Sem isto, `verificarConflitoSlot` olhava apenas `day_of_week`, e um
 * horário avulso de duas semanas atrás bloqueava aquele dia da semana pra
 * sempre. Apagar o compromisso na Agenda também não resolvia: "apagar só
 * este horário" grava em `horarios_liberados` e não toca em
 * `availability_slots` (ver `marcarHorarioLiberado` logo abaixo).
 */
export function recorrenciasPodemColidir(a, b, hojeISO = dataParaISO(new Date())) {
  const avulsoA = (a.recorrencia_tipo || 'semanal') === 'avulso';
  const avulsoB = (b.recorrencia_tipo || 'semanal') === 'avulso';
  if (!avulsoA && !avulsoB) return true;

  if (avulsoA && avulsoB) {
    // Avulso sem data gravada: não dá pra descartar nada, conflita.
    if (!a.data_avulsa || !b.data_avulsa) return true;
    return a.data_avulsa === b.data_avulsa && a.data_avulsa >= hojeISO;
  }

  const avulso = avulsoA ? a : b;
  const outro = avulsoA ? b : a;
  if (!avulso.data_avulsa) return true;
  if (avulso.data_avulsa < hojeISO) return false;
  return slotAtivoNaData(outro, avulso.data_avulsa);
}

/** "Apagar só este horário" (item 1, v16) marca a data+horário como
 * liberado — impede `inserirAppointmentSeNaoExiste` de recriar o mesmo
 * compromisso a partir do horário recorrente, e faz a Agenda mostrar esse
 * horário como livre. Não mexe no horário recorrente em si (continua
 * valendo pras outras semanas). */
export async function marcarHorarioLiberado(dataISO, startTime) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { error } = await supabase
    .from('horarios_liberados')
    .upsert({ user_id: userId, date: dataISO, start_time: startTime }, { onConflict: 'user_id,date,start_time' });
  if (error) throw error;
}

/** Desfaz a liberação — chamado ao criar de fato um novo compromisso
 * avulso naquela data+horário (ver `criarAppointmentAvulso`), pra não
 * bloquear indefinidamente aquele horário. */
export async function desmarcarHorarioLiberado(dataISO, startTime) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { error } = await supabase
    .from('horarios_liberados')
    .delete()
    .eq('user_id', userId).eq('date', dataISO).eq('start_time', startTime);
  if (error) throw error;
}

/** Horários liberados num intervalo de datas (visão semanal da Agenda
 * busca de uma vez; a diária passa a mesma data como início e fim). */
export async function getHorariosLiberadosNoIntervalo(dataInicioISO, dataFimISO) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { data, error } = await supabase
    .from('horarios_liberados')
    .select('date, start_time')
    .eq('user_id', userId)
    .gte('date', dataInicioISO)
    .lte('date', dataFimISO);
  if (error) throw error;
  return data || [];
}

/** Cria um compromisso avulso pra uma data+horário específico — usado
 * quando a psicanalista escolhe marcar algo novo num horário que foi
 * liberado (ver `marcarHorarioLiberado`). Não mexe em `availability_slots`
 * (não é recorrente, só vale nessa data), e desfaz a liberação daquele
 * horário, já que agora há um compromisso de fato ali. */
export async function criarAppointmentAvulso({ patientId, dataISO, startTime, endTime, modality, tipo = 'sessao_individual', titulo = null }) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { data, error } = await supabase
    .from('appointments')
    .upsert(
      {
        user_id: userId, patient_id: patientId, date: dataISO,
        start_time: startTime, end_time: endTime, modality, status: 'agendado',
        tipo, titulo,
      },
      { onConflict: 'user_id,date,start_time' }
    )
    .select(APPOINTMENT_SELECT_COM_PACIENTE)
    .single();
  if (error) throw error;
  await desmarcarHorarioLiberado(dataISO, startTime);
  const [comParticipantes] = await anexarParticipantesAosAppointments([achatarAppointmentComPaciente(data)]);
  return comParticipantes;
}

export async function getAvailabilitySlots() {
  const { supabase } = require('./supabase');
  // `dataParaISO` e não `toISOString().slice(0,10)`: em UTC-3, depois das
  // 21h o segundo já devolve amanhã, e o horário avulso marcado pra HOJE
  // sumia desta lista no fim da tarde.
  const hojeISO = dataParaISO(new Date());
  const { data, error } = await supabase
    .from('availability_slots')
    .select('*, patients(nome, telefone, preco_sessao, preco_moeda)')
    // Horário avulso já passado não serve mais de nada na lista/template —
    // o compromisso em si (já materializado em `appointments`) continua no
    // histórico normalmente, só o "molde" some daqui pra não acumular lixo.
    .or(`recorrencia_tipo.neq.avulso,data_avulsa.gte.${hojeISO}`)
    .order('day_of_week', { ascending: true })
    .order('start_time', { ascending: true });
  if (error) throw error;
  return anexarParticipantesAosSlots(data.map(achatarSlotComPaciente));
}

/** Aceita tanto a forma antiga (lista de ids) quanto a nova (lista de
 * `{ patientId, valorSessao, tipoCobranca }`, migration 0051) — assim
 * qualquer chamador que ainda mande só ids continua funcionando, com os
 * dois campos novos nulos (= "usa o que está na ficha da pessoa"). */
function normalizarParticipante(item) {
  if (item && typeof item === 'object') {
    return {
      patient_id: item.patientId ?? item.id,
      valor_sessao: item.valorSessao != null && item.valorSessao !== '' ? Number(item.valorSessao) : null,
      tipo_cobranca: item.tipoCobranca || null,
    };
  }
  return { patient_id: item, valor_sessao: null, tipo_cobranca: null };
}

async function salvarParticipantesSlot(slotId, participantes) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { error: errDelete } = await supabase.from('slot_participantes').delete().eq('slot_id', slotId);
  if (errDelete) throw errDelete;
  if (!participantes || participantes.length === 0) return;
  const { error: errInsert } = await supabase
    .from('slot_participantes')
    .insert(participantes.map((p) => ({ ...normalizarParticipante(p), slot_id: slotId, user_id: userId })));
  if (errInsert) throw errInsert;
}

/** Campos de recorrência aceitos em `addAvailabilitySlot`/`updateAvailabilitySlot`
 * — objeto opcional, default 'semanal' (comportamento de sempre, sem
 * repetição especial). */
function normalizarRecorrencia({ tipo = 'semanal', data_referencia = null, semanas_ativas = null, data_avulsa = null } = {}) {
  return {
    recorrencia_tipo: tipo,
    recorrencia_data_referencia: tipo === 'quinzenal' || tipo === 'personalizada' ? data_referencia : null,
    recorrencia_semanas_ativas: tipo === 'quinzenal' ? [1, 3] : (tipo === 'personalizada' ? semanas_ativas : null),
    data_avulsa: tipo === 'avulso' ? data_avulsa : null,
  };
}

export async function addAvailabilitySlot(day_of_week, start_time, end_time, modality, patient_id, tipo = 'sessao_individual', titulo = null, participantes = [], recorrencia = {}) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { data, error } = await supabase
    .from('availability_slots')
    .insert({
      user_id: userId, day_of_week, start_time, end_time, modality,
      patient_id: patient_id || null, tipo, titulo: titulo || null,
      ...normalizarRecorrencia(recorrencia),
    })
    .select()
    .single();
  if (error) throw error;
  if (participantes.length > 0) await salvarParticipantesSlot(data.id, participantes);
  return data.id;
}

export async function updateAvailabilitySlot(id, day_of_week, start_time, end_time, modality, patient_id, tipo = 'sessao_individual', titulo = null, participantes = [], recorrencia = {}) {
  const { supabase } = require('./supabase');
  const { error } = await supabase
    .from('availability_slots')
    .update({
      day_of_week, start_time, end_time, modality,
      patient_id: patient_id || null, tipo, titulo: titulo || null,
      // Qualquer edição encerra a reserva por prazo (migration 0066). A
      // reserva pertence ao analisante que parou a análise; se a profissional
      // usou o horário pra outra pessoa, ou pra supervisão, deixar a marca
      // faria o cron tirar o NOVO ocupante na data do vencimento.
      reservado_ate: null,
      ...normalizarRecorrencia(recorrencia),
    })
    .eq('id', id);
  if (error) throw error;
  await salvarParticipantesSlot(id, participantes);
}

export async function deleteAvailabilitySlot(id) {
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('availability_slots').delete().eq('id', id);
  if (error) throw error;
}

// ─── A grade é da profissional ──────────────────────────────────────
//
// Um horário só sai da grade quando ela exclui, de propósito, um horário
// LIVRE. Tudo o que mexe numa sessão — cancelar, apagar, remarcar, tirar
// o horário da ficha do analisante — deixa no lugar um horário livre
// (verde), com a mesma duração, modalidade e recorrência. Antes, cancelar
// "este e todos os futuros" ou mudar a hora de um analisante apagava o
// horário, e o buraco na grade não tinha marca nenhuma.

export function slotEstaOcupado(slot) {
  return !!slot?.patient_id || slot?.tipo === 'outros' || ehTipoGrupo(slot?.tipo);
}

function recorrenciaDoSlot(slot) {
  return {
    tipo: slot.recorrencia_tipo || 'semanal',
    data_referencia: slot.recorrencia_data_referencia || null,
    semanas_ativas: slot.recorrencia_semanas_ativas || null,
    data_avulsa: slot.data_avulsa || null,
  };
}

/** Desocupa um horário sem tirá-lo da grade: sai o analisante (ou o
 * grupo, ou o título de "outros"), ficam dia, hora, modalidade e
 * recorrência. */
export async function liberarHorario(slotId) {
  const { supabase } = require('./supabase');
  const { error } = await supabase
    .from('availability_slots')
    .update({ patient_id: null, reservado_ate: null, tipo: 'sessao_individual', titulo: null })
    .eq('id', slotId);
  if (error) throw error;
  await salvarParticipantesSlot(slotId, []);
}

/** Põe de volta, como livre, um horário ocupado que saiu do lugar — a não
 * ser que já haja outro horário cobrindo aquele intervalo no mesmo dia
 * (o próprio horário remarcado meia hora depois, por exemplo). */
async function deixarLivreNoLugar(anterior) {
  const { supabase } = require('./supabase');
  const { data: doDia, error } = await supabase
    .from('availability_slots')
    .select('start_time, end_time')
    .eq('day_of_week', anterior.day_of_week);
  if (error) throw error;
  const fimAnterior = anterior.end_time || anterior.start_time;
  const coberto = (doDia || []).some((s) => (
    s.start_time === anterior.start_time
    || (s.start_time < fimAnterior && anterior.start_time < (s.end_time || s.start_time))
  ));
  if (coberto) return;
  await addAvailabilitySlot(
    anterior.day_of_week, anterior.start_time, anterior.end_time, anterior.modality,
    null, 'sessao_individual', null, [], recorrenciaDoSlot(anterior),
  );
}

/** Depois de regravar os horários de um analisante pela ficha: o que ele
 * tinha e deixou de ter volta para a grade como livre, e as sessões já
 * abertas naquele horário antigo saem (senão a Agenda seguia mostrando o
 * analisante no lugar velho, ao lado do novo). */
export async function manterNaGradeHorariosRemovidos(patientId, anteriores) {
  const atuais = await getAvailabilitySlotsByPatient(patientId);
  for (const anterior of anteriores || []) {
    const continua = atuais.some((s) => (
      s.day_of_week === anterior.day_of_week && s.start_time === anterior.start_time
    ));
    if (continua) continue;
    const futuros = await listarCompromissosFuturosDoHorario({
      patientId, dayOfWeek: anterior.day_of_week, startTime: anterior.start_time,
    });
    if (futuros.length > 0) await deleteAppointments(futuros.map((a) => a.id));
    await deixarLivreNoLugar(anterior);
  }
}

export async function getAvailabilitySlotsByPatient(patientId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('availability_slots')
    .select('*')
    .eq('patient_id', patientId)
    .order('day_of_week', { ascending: true })
    .order('start_time', { ascending: true });
  if (error) throw error;
  return data;
}

export async function deleteAvailabilitySlotsByPatient(patientId) {
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('availability_slots').delete().eq('patient_id', patientId);
  if (error) throw error;
}

/** Desocupa os horários de um analisante (fica "livre"/verde na Agenda, sem
 * apagar o horário em si) — usado quando a análise é paralisada (item 3).
 * `modalidade` é opcional: se vier 'online'/'presencial', reescreve a
 * modalidade de todos os horários liberados; se vier null/undefined, cada
 * horário mantém a modalidade que já tinha (mesma modalidade de antes).
 *
 * Zerar `patient_id` aqui não bastava sozinho: a Agenda considera um
 * horário ocupado se existir QUALQUER compromisso já materializado
 * naquela data+hora (`buscarCompromissoDoSlot`, sem filtrar por status) —
 * então uma data que já tinha sido aberta na Agenda antes (ex: hoje)
 * continuava mostrando o paciente antigo ali, mesmo com o horário
 * recorrente já livre. Diferente de "apagar horário pontual"
 * (marcarHorarioLiberado): ali o horário recorrente segue ocupado pras
 * outras semanas, por isso precisa de um marcador por data; aqui o
 * horário recorrente inteiro está sendo liberado, então datas futuras não
 * recriam o compromisso sozinhas (`ensureAppointmentsForDate` só
 * materializa slot com `patient_id` preenchido) — só falta apagar o que já
 * tinha sido materializado antes de zerar o vínculo. */
/**
 * Mantém os horários do analisante reservados por um prazo, em vez de para
 * sempre. Vencido o prazo, o cron da migration 0066 solta o horário sozinho,
 * preservando a modalidade que ele já tinha.
 *
 * `semanas = null` volta a reserva pra indefinida (o comportamento antigo),
 * usado quando a pessoa escolhe explicitamente segurar sem prazo.
 */
export async function reservarHorariosDoPaciente(patientId, semanas) {
  const { supabase } = require('./supabase');
  let ate = null;
  if (Number.isFinite(semanas) && semanas > 0) {
    const d = new Date();
    d.setDate(d.getDate() + semanas * 7);
    ate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const { error } = await supabase
    .from('availability_slots')
    .update({ reservado_ate: ate })
    .eq('patient_id', patientId);
  if (error) throw error;
  return ate;
}

export async function liberarHorariosDoPaciente(patientId, modalidade = null) {
  const { supabase } = require('./supabase');

  const { data: slots, error: errSlots } = await supabase
    .from('availability_slots')
    .select('day_of_week, start_time')
    .eq('patient_id', patientId);
  if (errSlots) throw errSlots;

  for (const slot of slots || []) {
    const futuros = await listarCompromissosFuturosDoHorario({
      patientId, dayOfWeek: slot.day_of_week, startTime: slot.start_time,
    });
    if (futuros.length > 0) await deleteAppointments(futuros.map((a) => a.id));
  }

  const payload = { patient_id: null, reservado_ate: null };
  if (modalidade === 'online' || modalidade === 'presencial') payload.modality = modalidade;
  const { error } = await supabase.from('availability_slots').update(payload).eq('patient_id', patientId);
  if (error) throw error;
}

function agregarModalidades(modalidades) {
  if (modalidades.size === 0) return null;
  return modalidades.size > 1 ? 'hibrido' : [...modalidades][0];
}

/** Modalidade (online/presencial/híbrido) derivada da modalidade de cada
 * horário recorrente do paciente — não é mais um campo que se escolhe na
 * ficha, e sim o reflexo de como os horários já estão configurados. Usada
 * na ficha completa (DetalheAnalisanteScreen). */
export async function getModalidadeDerivada(patientId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('availability_slots')
    .select('modality')
    .eq('patient_id', patientId);
  if (error) throw error;
  const modalidades = new Set((data || []).map((s) => (s.modality === 'online' ? 'online' : 'presencial')));
  return agregarModalidades(modalidades);
}

/** Mesma derivação de getModalidadeDerivada, mas em lote pra todos os
 * pacientes do usuário de uma vez — usada na lista (AnalisantesScreen),
 * pra não fazer uma consulta por paciente. */
export async function getModalidadesPorPaciente() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('availability_slots')
    .select('patient_id, modality')
    .not('patient_id', 'is', null);
  if (error) throw error;

  const porPaciente = {};
  (data || []).forEach((s) => {
    if (!porPaciente[s.patient_id]) porPaciente[s.patient_id] = new Set();
    porPaciente[s.patient_id].add(s.modality === 'online' ? 'online' : 'presencial');
  });

  const resultado = {};
  Object.entries(porPaciente).forEach(([patientId, modalidades]) => {
    resultado[patientId] = agregarModalidades(modalidades);
  });
  return resultado;
}

/**
 * Depois de resincronizar os horários recorrentes de um paciente (ex: nova
 * modalidade por horário na ficha), atualiza a modalidade dos compromissos
 * ainda 'agendado' (não realizado/cancelado) que combinam com o dia da
 * semana + horário de início de cada horário atual — sem isso, a Agenda
 * continuaria mostrando a modalidade "congelada" de quando o compromisso
 * daquela data específica foi criado (appointments não é reescrito
 * automaticamente quando o horário recorrente muda). Compromissos já
 * concluídos/cancelados nunca são tocados, pra preservar o histórico real
 * de como a sessão de fato aconteceu.
 */
export async function sincronizarModalidadeCompromissosAgendados(patientId, horarios) {
  const { supabase } = require('./supabase');
  const { data: compromissos, error } = await supabase
    .from('appointments')
    .select('id, date, start_time, modality')
    .eq('patient_id', patientId)
    .eq('status', 'agendado');
  if (error) throw error;

  for (const c of compromissos || []) {
    const [ano, mes, dia] = c.date.split('-').map(Number);
    const dayOfWeek = new Date(ano, mes - 1, dia).getDay();
    const horarioCorrespondente = horarios.find(
      (h) => h.day_of_week === dayOfWeek && h.start_time === c.start_time
    );
    if (horarioCorrespondente && horarioCorrespondente.modality !== c.modality) {
      const { error: errUpdate } = await supabase
        .from('appointments')
        .update({ modality: horarioCorrespondente.modality })
        .eq('id', c.id);
      if (errUpdate) throw errUpdate;
    }
  }
}

// ---------- CONFLITOS DE HORÁRIO (item 6) ----------

// Duas modalidades são compatíveis (competem pelo mesmo horário) quando são
// iguais ou quando uma delas é "ambos" (atende os dois formatos). Modalidades
// exclusivas e diferentes (presencial x online) NÃO conflitam entre si —
// podem coexistir no mesmo horário, pois representam tipos de atendimento
// distintos que o analista não confundiria.
export function modalidadesCompativeis(a, b) {
  const A = a === 'hibrido' ? 'ambos' : (a || 'ambos');
  const B = b === 'hibrido' ? 'ambos' : (b || 'ambos');
  if (A === 'ambos' || B === 'ambos') return true;
  return A === B;
}

function horariosSeSobrepoem(inicioA, fimA, inicioB, fimB) {
  const toMin = (h) => {
    const [hh, mm] = String(h).split(':').map(Number);
    return (hh || 0) * 60 + (mm || 0);
  };
  return toMin(inicioA) < toMin(fimB) && toMin(fimA) > toMin(inicioB);
}

/**
 * Apenas CONFERE conflitos/sobreposições para o horário informado, sem
 * alterar nada no banco. Use isso para decidir se é preciso pedir
 * confirmação ao usuário antes de aplicar (ver `aplicarSlot`).
 *
 * Retorna:
 * - ocupado: o slot ocupado (com patient_id) que sobrepõe e é compatível
 *   (conflito real — não deve ser permitido salvar), ou null.
 * - livres: lista de slots livres que sobrepõem e são compatíveis (serão
 *   substituídos se o usuário confirmar).
 * - modalidadeNormalizada: 'hibrido' convertido para 'ambos'.
 */
export async function verificarConflitoSlot({ id, day_of_week, start_time, end_time, modality, recorrencia = {} }) {
  const { supabase } = require('./supabase');
  const modalidadeNormalizada = modality === 'hibrido' ? 'ambos' : (modality || 'ambos');
  // Mesma forma que vai pro banco, pra comparar com os slots já gravados.
  // Sem `recorrencia`, cai em 'semanal' — o comportamento de antes.
  const novo = normalizarRecorrencia(recorrencia);

  const { data, error } = await supabase
    .from('availability_slots')
    .select('*')
    .eq('day_of_week', day_of_week);
  if (error) throw error;
  const doDia = data.filter((slot) => !id || slot.id !== id);

  const sobrepostosCompativeis = doDia.filter((slot) =>
    horariosSeSobrepoem(start_time, end_time, slot.start_time, slot.end_time) &&
    modalidadesCompativeis(modalidadeNormalizada, slot.modality) &&
    recorrenciasPodemColidir(novo, slot)
  );

  const ocupado = sobrepostosCompativeis.find((slot) => !!slot.patient_id) || null;
  const livres = sobrepostosCompativeis.filter((slot) => !slot.patient_id);

  return { ocupado, livres, modalidadeNormalizada };
}

/**
 * Aplica de fato a criação/edição do slot, removendo antes os `livres`
 * informados (tipicamente o resultado de `verificarConflitoSlot`, já
 * confirmado pelo usuário).
 */
export async function aplicarSlot({
  id, day_of_week, start_time, end_time, modality, patient_id, livresParaRemover = [],
  tipo = 'sessao_individual', titulo = null, participantes = [], recorrencia = {},
}) {
  for (const slot of livresParaRemover) {
    await deleteAvailabilitySlot(slot.id);
  }

  // Editar um horário que MUDOU de dia ou de hora deixava para trás os
  // compromissos já materializados no lugar antigo — e a Agenda seguia
  // mostrando o horário velho como ocupado, ao lado do novo. Um horário
  // virava dois. A liberação por paralisação já fazia essa limpeza; a
  // edição não fazia.
  let anterior = null;
  let mudouDeLugar = false;
  if (id) {
    const { supabase } = require('./supabase');
    ({ data: anterior } = await supabase
      .from('availability_slots')
      .select('*')
      .eq('id', id)
      .maybeSingle());

    mudouDeLugar = !!anterior
      && (anterior.day_of_week !== day_of_week || anterior.start_time !== start_time);

    if (mudouDeLugar && anterior.patient_id) {
      const futuros = await listarCompromissosFuturosDoHorario({
        patientId: anterior.patient_id,
        dayOfWeek: anterior.day_of_week,
        startTime: anterior.start_time,
      });
      if (futuros.length > 0) await deleteAppointments(futuros.map((a) => a.id));
    }
  }

  let novoId = id;
  if (id) {
    await updateAvailabilitySlot(id, day_of_week, start_time, end_time, modality, patient_id, tipo, titulo, participantes, recorrencia);
    // A sessão foi para outro lugar; o horário de onde ela saiu continua
    // na grade, livre. Mover um horário que já era livre é mexer na
    // própria grade — esse não deixa nada para trás.
    if (mudouDeLugar && slotEstaOcupado(anterior)) await deixarLivreNoLugar(anterior);
  } else {
    novoId = await addAvailabilitySlot(day_of_week, start_time, end_time, modality, patient_id, tipo, titulo, participantes, recorrencia);
  }

  return novoId;
}

/**
 * Versão "tudo em um" (confere e já aplica, sem passo de confirmação) —
 * usada em fluxos de lote, como ao salvar os vários horários de um
 * analisante de uma vez no formulário de cadastro.
 */
export async function resolverConflitoEAdicionarSlot({
  id, day_of_week, start_time, end_time, modality, patient_id, recorrencia = {},
  tipo = 'sessao_individual',
}) {
  const { ocupado, livres, modalidadeNormalizada } = await verificarConflitoSlot({
    id, day_of_week, start_time, end_time, modality, recorrencia
  });

  if (ocupado) {
    return { success: false, conflito: ocupado };
  }

  const novoId = await aplicarSlot({
    id, day_of_week, start_time, end_time,
    modality: modalidadeNormalizada, patient_id,
    livresParaRemover: livres, recorrencia, tipo,
  });

  return { success: true, id: novoId, removidos: livres.length };
}

// ---------- COMPROMISSOS (Supabase — tabela `appointments`) --------------

function achatarAppointmentComPaciente(row) {
  const { patients, ...resto } = row;
  return {
    ...resto,
    patient_nome: patients?.nome ?? null,
    patient_telefone: patients?.telefone ?? null,
    patient_nascimento: patients?.nascimento ?? null,
    patient_data_inicio: patients?.data_inicio ?? null,
    patient_preco: patients?.preco_sessao ?? null,
    patient_preco_moeda: patients?.preco_moeda ?? null,
    patient_tipo_cobranca: patients?.tipo_cobranca ?? null,
  };
}

const APPOINTMENT_SELECT_COM_PACIENTE =
  '*, patients(nome, telefone, nascimento, data_inicio, preco_sessao, preco_moeda, tipo_cobranca)';

/** Mesma ideia de `anexarParticipantesAosSlots`, pro lado materializado
 * (appointments) — em lote, só pros de tipo "em grupo". */
/** `participantes` de um compromisso em grupo agora traz também o que cada
 * integrante precisa pra presença/pagamento individuais (item de correção
 * pós-v13): preço/moeda/tipo de cobrança da própria ficha dele, se já
 * esteve presente nesta ocorrência (`presente`, null = ainda não
 * confirmado) e se o pagamento desta ocorrência já foi recebido
 * (`pagamentoRecebido`, cruzando com `pagamentos.appointment_id
 * + patient_id` — ver migration 0048, que passou a permitir um pagamento
 * por integrante no mesmo compromisso). */
async function anexarParticipantesAosAppointments(appointments) {
  const { supabase } = require('./supabase');
  const idsGrupo = appointments.filter((a) => a.tipo?.endsWith('_grupo')).map((a) => a.id);
  if (idsGrupo.length === 0) return appointments.map((a) => ({ ...a, participantes: [] }));

  const [{ data, error }, { data: pagos, error: errPagos }] = await Promise.all([
    supabase
      .from('appointment_participantes')
      .select('appointment_id, patient_id, presente, valor_sessao, tipo_cobranca, patients(nome, preco_sessao, preco_moeda, tipo_cobranca, valor_mensal_fixo)')
      .in('appointment_id', idsGrupo),
    supabase
      .from('pagamentos')
      .select('appointment_id, patient_id')
      .in('appointment_id', idsGrupo)
      .eq('recebido', true),
  ]);
  if (error) throw error;
  if (errPagos) throw errPagos;

  const pagosSet = new Set((pagos || []).map((p) => `${p.appointment_id}_${p.patient_id}`));

  const porAppointment = {};
  (data || []).forEach((p) => {
    if (!porAppointment[p.appointment_id]) porAppointment[p.appointment_id] = [];
    // `precoSessao`/`tipoCobranca` já saem RESOLVIDOS: o valor combinado
    // pro grupo (migration 0051) quando existe, senão o da ficha da
    // pessoa — quem consome (check-in, detalhe do compromisso, financeiro)
    // não precisa saber de onde veio. O valor do grupo é sempre em reais,
    // por isso a moeda vira BRL quando ele está definido.
    const temValorDoGrupo = p.valor_sessao != null;
    porAppointment[p.appointment_id].push({
      id: p.patient_id,
      nome: p.patients?.nome ?? null,
      precoSessao: temValorDoGrupo ? p.valor_sessao : (p.patients?.preco_sessao ?? null),
      precoMoeda: temValorDoGrupo ? 'BRL' : (p.patients?.preco_moeda ?? 'BRL'),
      tipoCobranca: p.tipo_cobranca || p.patients?.tipo_cobranca || 'mensal',
      valorDoGrupo: p.valor_sessao ?? null,
      valorMensalFixo: p.patients?.valor_mensal_fixo ?? null,
      presente: p.presente,
      pagamentoRecebido: pagosSet.has(`${p.appointment_id}_${p.patient_id}`),
    });
  });

  return appointments.map((a) => ({ ...a, participantes: porAppointment[a.id] || [] }));
}

export async function getAppointmentsByDateRange(startDate, endDate) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT_COM_PACIENTE)
    .gte('date', startDate)
    .lte('date', endDate)
    .order('date', { ascending: true })
    .order('start_time', { ascending: true });
  if (error) throw error;
  return anexarParticipantesAosAppointments(data.map(achatarAppointmentComPaciente));
}

/** Compromissos passados (últimos 90 dias, status já resolvido — não
 * "agendado") cruzados com o registro escrito vinculado (se houver, via
 * `records.appointment_id` — migration 0046), pra tela "Sessões sem
 * relato". As sessões transcritas de antes da remodelagem viraram
 * registros (migration 0111) com o mesmo vínculo, então contam igual. */
export async function listarStatusSessoes() {
  const { supabase } = require('./supabase');
  const desde = new Date();
  desde.setDate(desde.getDate() - 90);
  const desdeISO = dataParaISO(desde);

  const { data, error } = await supabase
    .from('appointments')
    .select('id, date, start_time, status, patient_id, patients(nome)')
    .neq('status', 'agendado')
    .gte('date', desdeISO)
    .order('date', { ascending: false })
    .order('start_time', { ascending: false });
  if (error) throw error;

  const linhas = data || [];
  const ids = linhas.map((a) => a.id);

  // "Tem conteúdo?" resolvido no servidor, por filtro: só o vínculo volta,
  // nunca o texto clínico.
  let comRegistro = new Set();
  if (ids.length > 0) {
    const { data: achados } = await supabase
      .from('records')
      .select('appointment_id')
      .in('appointment_id', ids)
      .not('content', 'is', null)
      .neq('content', '');
    comRegistro = new Set((achados || []).map((r) => r.appointment_id));
  }

  return linhas.map((a) => ({
    appointmentId: a.id,
    date: a.date,
    startTime: a.start_time,
    status: a.status,
    patientId: a.patient_id,
    patientNome: a.patients?.nome ?? null,
    temRelato: comRegistro.has(a.id),
  }));
}

/** Verdadeiro critério de "sem relato" — usado tanto pelo contador do
 * Perfil (`getContagemSessoesSemRelato`) quanto pelo filtro padrão de
 * `SessoesStatusScreen.js`, garantindo que os dois sempre concordem: só
 * conta compromisso já REALIZADO (cancelado/falta não geram relato) sem
 * registro escrito vinculado. */
export function estaSemRelato(item) {
  return item.status === 'realizado' && !item.temRelato;
}

/** Compromissos com horário já passado mas ainda 'agendado' (ninguém
 * confirmou se aconteceu) — nada no app muda esse status sozinho quando o
 * horário passa, então essa é a lista que alimenta o popup de check-in
 * (item 7, v13) na Início. Mesmo filtro de janela (90 dias) que
 * listarStatusSessoes, pra não trazer compromissos muito antigos que
 * ficaram esquecidos. A checagem fina de "já passou" (que precisa do
 * horário, não só da data) usa horarioJaPassou — mesma função da Agenda/
 * DetalheCompromissoScreen — então quem chama filtra o resultado com ela. */
export async function listarCompromissosAguardandoCheckin() {
  const { supabase } = require('./supabase');
  const desde = new Date();
  desde.setDate(desde.getDate() - 90);
  const desdeISO = dataParaISO(desde);
  const hojeISO = dataParaISO(new Date());
  const { data, error } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT_COM_PACIENTE)
    .eq('status', 'agendado')
    .gte('date', desdeISO)
    .lte('date', hojeISO)
    .order('date', { ascending: true })
    .order('start_time', { ascending: true });
  if (error) throw error;
  return anexarParticipantesAosAppointments(data.map(achatarAppointmentComPaciente));
}

export async function getAppointmentsByDate(date) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT_COM_PACIENTE)
    .eq('date', date)
    .order('start_time', { ascending: true });
  if (error) throw error;
  return anexarParticipantesAosAppointments(data.map(achatarAppointmentComPaciente));
}

/** Todos os compromissos (qualquer data) de um paciente específico — usado
 * no relatório de presença (sessões marcadas/canceladas/faltas). */
export async function getAppointmentsByPatient(patientId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('appointments')
    .select('*')
    .eq('patient_id', patientId)
    .order('date', { ascending: false })
    .order('start_time', { ascending: false });
  if (error) throw error;
  return data;
}

export async function getAppointmentById(appointmentId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT_COM_PACIENTE)
    .eq('id', appointmentId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [comParticipantes] = await anexarParticipantesAosAppointments([achatarAppointmentComPaciente(data)]);
  return comParticipantes;
}

const STATUS_APPOINTMENT_VALIDOS = ['agendado', 'realizado', 'cancelado', 'nao_realizado'];

export async function updateAppointmentStatus(appointmentId, novoStatus) {
  if (!STATUS_APPOINTMENT_VALIDOS.includes(novoStatus)) {
    throw new Error(`Status de compromisso inválido: ${novoStatus}`);
  }
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('appointments').update({ status: novoStatus }).eq('id', appointmentId);
  if (error) throw error;
}

/** Copia os participantes do slot (template) pra ocorrência materializada
 * — chamado sempre que um appointment "em grupo" é criado/reconfirmado,
 * pra manter os dois em sincronia (mesmo padrão do `modality`, ver
 * `sincronizarModalidadeCompromissosAgendados`). */
async function sincronizarParticipantesAppointment(appointmentId, slotId) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { data: slotParts, error: errSlot } = await supabase
    .from('slot_participantes')
    .select('patient_id, valor_sessao, tipo_cobranca')
    .eq('slot_id', slotId);
  if (errSlot) throw errSlot;
  const { error: errDelete } = await supabase
    .from('appointment_participantes')
    .delete()
    .eq('appointment_id', appointmentId);
  if (errDelete) throw errDelete;
  if (!slotParts || slotParts.length === 0) return;
  // Valor/cobrança são COPIADOS do template pra ocorrência (migration
  // 0051): reajustar o grupo depois não pode reescrever o valor das
  // sessões que já aconteceram.
  const { error: errInsert } = await supabase
    .from('appointment_participantes')
    .insert(slotParts.map((p) => ({
      appointment_id: appointmentId,
      patient_id: p.patient_id,
      user_id: userId,
      valor_sessao: p.valor_sessao ?? null,
      tipo_cobranca: p.tipo_cobranca ?? null,
    })));
  if (errInsert) throw errInsert;
}

async function inserirAppointmentSeNaoExiste(userId, slot, dataISO, status = 'agendado') {
  const { supabase } = require('./supabase');
  const { error } = await supabase
    .from('appointments')
    .upsert(
      {
        user_id: userId, patient_id: slot.patient_id, date: dataISO,
        start_time: slot.start_time, end_time: slot.end_time,
        modality: slot.modality, status,
        tipo: slot.tipo || 'sessao_individual', titulo: slot.titulo || null,
      },
      { onConflict: 'user_id,date,start_time', ignoreDuplicates: true }
    );
  if (error) throw error;

  if (slot.tipo?.endsWith('_grupo')) {
    const { data: appt, error: errBusca } = await supabase
      .from('appointments')
      .select('id')
      .eq('user_id', userId).eq('date', dataISO).eq('start_time', slot.start_time)
      .maybeSingle();
    if (errBusca) throw errBusca;
    if (appt) await sincronizarParticipantesAppointment(appt.id, slot.id);
  }
}

/**
 * Garante que exista uma linha em `appointments` (ocorrência específica
 * numa data) para cada horário ocupado do template semanal
 * `availability_slots` naquele dia da semana — sem isso não há como
 * rastrear status de comparecimento por data específica, só o template
 * recorrente. Idempotente: seguro chamar toda vez que a Agenda (visão
 * diária) carrega os dados do dia.
 *
 * "Ocupado" agora não é só `patient_id` preenchido (sessão/supervisão
 * individual) — os tipos "em grupo" e "outros" ocupam o horário mesmo sem
 * um paciente único vinculado (item J.23).
 */
export async function ensureAppointmentsForDate(dataISO, dayOfWeek) {
  const { supabase, estaEmModoSomenteLeitura } = require('./supabase');
  // Consultório de demonstração: não grava nada, então não há o que
  // pré-criar. Sem isto, abrir um dia ainda sem compromissos mostrava
  // "Erro ao carregar agenda".
  if (estaEmModoSomenteLeitura?.()) return;
  const userId = await getUserId();
  const [{ data: slots, error }, { data: liberadosData, error: erroLiberados }, ferias] = await Promise.all([
    supabase
      .from('availability_slots')
      .select('*')
      .eq('day_of_week', dayOfWeek)
      .or('patient_id.not.is.null,tipo.in.(sessao_grupo,supervisao_grupo,outros)'),
    supabase.from('horarios_liberados').select('start_time').eq('user_id', userId).eq('date', dataISO),
    getFeriasSemFalhar(),
  ]);
  if (error) throw error;
  if (erroLiberados) throw erroLiberados;
  const liberados = new Set((liberadosData || []).map((l) => l.start_time));
  for (const slot of slots) {
    if (!slotAtivoNaData(slot, dataISO)) continue;
    if (liberados.has(slot.start_time)) continue;
    // Dentro das férias o compromisso já nasce em férias: não vira
    // "a sessão aconteceu?" no check-in nem conta como falta.
    const status = horarioFicaEmFerias(slot, dataISO, ferias) ? STATUS_FERIAS : 'agendado';
    await inserirAppointmentSeNaoExiste(userId, slot, dataISO, status);
  }
}

/**
 * Mesma ideia do `ensureAppointmentsForDate`, mas pra um único slot — usado
 * na visão SEMANAL da Agenda, que (diferente da diária) não pré-cria todos
 * os compromissos do dia ao carregar; cria só o que foi de fato clicado,
 * na hora do clique, e já devolve a linha (com os dados do paciente).
 */
export async function getOrCreateAppointmentForSlot(slot, dataISO) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { data: liberado } = await supabase
    .from('horarios_liberados')
    .select('id')
    .eq('user_id', userId).eq('date', dataISO).eq('start_time', slot.start_time)
    .maybeSingle();
  // Horário liberado (apagado pontualmente) — não recria o compromisso a
  // partir do molde recorrente; retorna null pra quem chamou saber que
  // esse horário está de fato livre nessa data.
  if (liberado) return null;

  const ferias = await getFeriasSemFalhar();
  const status = horarioFicaEmFerias(slot, dataISO, ferias) ? STATUS_FERIAS : 'agendado';
  await inserirAppointmentSeNaoExiste(userId, slot, dataISO, status);
  const { data, error } = await supabase
    .from('appointments')
    .select(APPOINTMENT_SELECT_COM_PACIENTE)
    .eq('date', dataISO)
    .eq('start_time', slot.start_time)
    .single();
  if (error) throw error;
  const [comParticipantes] = await anexarParticipantesAosAppointments([achatarAppointmentComPaciente(data)]);
  return comParticipantes;
}

/** Compromissos futuros (a partir de hoje, ainda 'agendado') que vieram do
 * mesmo horário recorrente — mesmo paciente, mesmo dia da semana, mesmo
 * horário de início. Usado antes de cancelar/editar "este e todos os
 * futuros" (item 4, v13), pra saber quantos serão afetados e poder avisar
 * antes de confirmar. Só cobre sessão/supervisão individual (que têm
 * patient_id) — evento em grupo/outros não participa da cascata. */
export async function listarCompromissosFuturosDoHorario({ patientId, dayOfWeek, startTime }) {
  if (!patientId) return [];
  const { supabase } = require('./supabase');
  // Em UTC, depois das 21h "hoje" vira amanhã — e os compromissos de hoje
  // saíam da varredura de futuros, ficando pra trás na limpeza da edição.
  const hojeISO = dataParaISO(new Date());
  const { data, error } = await supabase
    .from('appointments')
    .select('id, date, start_time')
    .eq('patient_id', patientId)
    .eq('start_time', startTime)
    .eq('status', 'agendado')
    .gte('date', hojeISO);
  if (error) throw error;
  return (data || []).filter((a) => {
    const [ano, mes, dia] = a.date.split('-').map(Number);
    return new Date(ano, mes - 1, dia).getDay() === dayOfWeek;
  });
}

/** Cancela em cascata os compromissos futuros do mesmo horário recorrente
 * — chamado junto de deleteAvailabilitySlot ao excluir "este e todos os
 * futuros" (item 4, v13). Retorna quantos foram cancelados. */
export async function cancelarCompromissosFuturosDoHorario({ patientId, dayOfWeek, startTime }) {
  const futuros = await listarCompromissosFuturosDoHorario({ patientId, dayOfWeek, startTime });
  if (futuros.length === 0) return 0;
  const { supabase } = require('./supabase');
  const { error } = await supabase
    .from('appointments')
    .update({ status: 'cancelado' })
    .in('id', futuros.map((a) => a.id));
  if (error) throw error;
  return futuros.length;
}

/** Apaga de vez um compromisso (não só muda status). `pagamentos.appointment_id`
 * tem ON DELETE CASCADE — por isso quem chama deve antes decidir, via
 * `getPagamentoPorAppointment`/`deletarPagamentoDeAppointment`/
 * `desvincularPagamentoDeAppointment`, o que fazer com um pagamento
 * eventualmente vinculado, pra não perder o registro financeiro sem querer. */
export async function deleteAppointment(appointmentId) {
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('appointments').delete().eq('id', appointmentId);
  if (error) throw error;
}

/** Mesmo cuidado de `deleteAppointment`, em lote — usado ao apagar "este e
 * todos os recorrentes". */
export async function deleteAppointments(appointmentIds) {
  if (!appointmentIds || appointmentIds.length === 0) return;
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('appointments').delete().in('id', appointmentIds);
  if (error) throw error;
}

/** Pagamento(s) "por sessão" vinculado(s) a este compromisso, se houver
 * (cobrança mensal não usa appointment_id, então volta vazio).
 *
 * Um compromisso EM GRUPO tem um pagamento por integrante (migration
 * 0048), então isto pode devolver várias linhas — por isso não usa
 * `.maybeSingle()`, que estourava erro justamente no caso de grupo. */
export async function getPagamentosPorAppointment(appointmentId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('pagamentos')
    .select('*')
    .eq('appointment_id', appointmentId);
  if (error) throw error;
  return data || [];
}

/** Um pagamento só, pra fluxos que tratam o compromisso como individual
 * (ex: o aviso "esse horário tem um pagamento registrado" ao apagar). Num
 * grupo, devolve o primeiro — quem quer todos usa a função acima. */
export async function getPagamentoPorAppointment(appointmentId) {
  const pagamentos = await getPagamentosPorAppointment(appointmentId);
  return pagamentos[0] || null;
}

/** Apaga o pagamento vinculado ao apagar o compromisso junto (usuária
 * escolheu "apagar pagamento também"). Com `patientId`, apaga só o
 * daquele integrante — essencial num grupo, onde apagar pelo compromisso
 * inteiro derrubaria o pagamento de todo mundo junto. */
export async function deletarPagamentoDeAppointment(appointmentId, patientId = null) {
  const { supabase } = require('./supabase');
  let consulta = supabase.from('pagamentos').delete().eq('appointment_id', appointmentId);
  if (patientId) consulta = consulta.eq('patient_id', patientId);
  const { error } = await consulta;
  if (error) throw error;
}

/** Preserva o registro financeiro ao apagar o compromisso (usuária escolheu
 * "manter pagamento") — desvincula antes de apagar, pra não cair no cascade. */
export async function desvincularPagamentoDeAppointment(appointmentId) {
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('pagamentos').update({ appointment_id: null }).eq('appointment_id', appointmentId);
  if (error) throw error;
}

/** Atualiza start_time/end_time só desse compromisso específico, sem tocar
 * no horário recorrente em availability_slots — "só este horário" ao
 * editar (item 4, v13). */
export async function atualizarHorarioAppointment(appointmentId, { date, startTime, endTime }) {
  const { supabase } = require('./supabase');
  const campos = { start_time: startTime, end_time: endTime };
  // Remarcar uma sessão quase sempre é mudar de DIA, não só de hora — sem
  // isto, "remarcar" só conseguia empurrar a sessão dentro do mesmo dia.
  if (date) campos.date = date;
  const { error } = await supabase
    .from('appointments')
    .update(campos)
    .eq('id', appointmentId);
  if (error) throw error;
}

/** Acha o slot do template semanal que originou um compromisso específico
 * (mesmo dia da semana + mesmo horário de início), pra permitir editar o
 * horário recorrente a partir da tela de detalhe do compromisso. */
export async function getAvailabilitySlotByDayAndTime(dayOfWeek, startTime) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('availability_slots')
    .select('*')
    .eq('day_of_week', dayOfWeek)
    .eq('start_time', startTime)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Verifica se existe registro (relato não vazio) do paciente numa data
 * específica. `records.date` é gravado em UTC (`toISOString()`), então a
 * comparação reconstrói a data local em vez de comparar strings.
 */
// Mesmo critério de `estaSemRelato`: um registro escrito em Novo Registro
// nessa data conta como relato. (As sessões transcritas de antes da
// remodelagem viraram registros na migration 0111.)
export async function temTranscricaoParaData(patientId, dataISO) {
  const mapa = await temRelatoNaDataEmLote([patientId], dataISO);
  return !!mapa[patientId];
}

/**
 * Quais analisantes, entre os informados, já têm relato numa data.
 *
 * Existe porque a versão anterior fazia isto por analisante, e cada
 * chamada baixava o histórico clínico INTEIRO da pessoa — `select('*')` em
 * `sessions` e `records`, transcrições e registros completos — para
 * calcular um booleano. Na visão diária da Agenda, com seis analisantes no
 * dia, eram doze consultas trazendo megabytes de texto para acender seis
 * indicadores. E piorava a cada mês de uso: o app rápido no primeiro mês
 * ficaria arrastado no décimo, sem causa aparente.
 *
 * Agora são duas consultas para o dia inteiro, e nenhuma delas transporta
 * o texto: o "tem conteúdo?" é resolvido no servidor por filtro, e só
 * `patient_id` e `date` voltam.
 *
 * A data continua sendo comparada aqui, e não no filtro: `records.date` é
 * timestamptz gravados em UTC, e o dia que interessa é
 * o local de quem usa. A janela de ±1 dia no servidor é folgada de
 * propósito — corta o histórico todo sem depender de fuso.
 */
export async function temRelatoNaDataEmLote(patientIds, dataISO) {
  const ids = [...new Set((patientIds || []).filter(Boolean))];
  if (ids.length === 0 || !dataISO) return {};

  const { supabase } = require('./supabase');
  const [ano, mes, dia] = dataISO.split('-').map(Number);
  const inicio = new Date(ano, mes - 1, dia - 1).toISOString();
  const fim = new Date(ano, mes - 1, dia + 2).toISOString();

  const semTexto = (consulta, coluna) => consulta
    .in('patient_id', ids)
    .gte('date', inicio)
    .lt('date', fim)
    .not(coluna, 'is', null)
    .neq(coluna, '');

  const { data: registros } = await semTexto(supabase.from('records').select('patient_id, date'), 'content');

  const mapa = {};
  for (const linha of registros || []) {
    if (dataParaISO(new Date(linha.date)) === dataISO) mapa[linha.patient_id] = true;
  }
  return mapa;
}

export async function getPatientById(patientId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.from('patients').select('*').eq('id', patientId).maybeSingle();
  if (error) throw error;
  return data;
}

// ── Férias (migration 0115) ────────────────────────────
//
// Regras e contas em services/ferias.js. Aqui só o que lê e grava: as
// férias em si e o reflexo delas nos compromissos da agenda.

/** Todas as férias da conta (do analista e dos clientes), com a escolha
 * de quem paga nas férias do analista em `pacientes`. Poucas linhas por
 * conta, então vem tudo de uma vez — quem calcula filtra por data. */
export async function getFerias() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('ferias')
    // `ferias` chega a `patients` por dois caminhos (patient_id direto e
    // pela tabela ferias_pacientes): sem dizer qual chave usar, o Supabase
    // recusa a consulta ("more than one relationship was found").
    .select('id, tipo, patient_id, data_inicio, data_fim, paga, observacao, created_at, patients!patient_id(nome), ferias_pacientes(patient_id, paga)')
    .order('data_inicio', { ascending: false });
  if (error) {
    // Banco ainda sem a tabela (app atualizado antes da migration): a
    // agenda e o financeiro seguem funcionando, só sem férias.
    if (error.code === '42P01' || error.code === 'PGRST205') return [];
    throw error;
  }
  return (data || []).map(({ patients, ferias_pacientes, ...f }) => ({
    ...f,
    patient_nome: patients?.nome ?? null,
    pacientes: ferias_pacientes || [],
  }));
}

/** Mesmas férias, mas sem derrubar quem chamou se a leitura falhar: a
 * Agenda e o Financeiro seguem abrindo (sem as férias) em vez de dar erro.
 * A tela de Férias usa `getFerias`, que mostra o erro. */
async function getFeriasSemFalhar() {
  try {
    return await getFerias();
  } catch (e) {
    console.warn('[ferias] leitura falhou', e?.message);
    return [];
  }
}

/** As férias do analista que valem hoje, ou null. É o interruptor do
 * silêncio: com elas, a Início não pergunta por sessões nem avisa de
 * atraso, e o app não manda push. */
export async function getFeriasDoAnalistaHoje() {
  const ferias = await getFeriasSemFalhar();
  return feriasDoAnalistaNaData(ferias, hojeISO());
}

/**
 * Cria ou altera uma férias. `pacientes` ([{ patient_id, paga }]) só vale
 * para as férias do analista. Depois de gravar, acerta a agenda no período
 * antigo e no novo (ver `sincronizarCompromissosDeFerias`).
 */
export async function salvarFerias({ id = null, tipo, patientId = null, dataInicio, dataFim, paga, observacao = null, pacientes = [] }) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const registro = {
    user_id: userId,
    tipo,
    patient_id: tipo === 'cliente' ? patientId : null,
    data_inicio: dataInicio,
    data_fim: dataFim,
    paga: !!paga,
    observacao: observacao?.trim() || null,
  };

  let anterior = null;
  let feriasId = id;
  if (id) {
    const { data: antes } = await supabase.from('ferias').select('data_inicio, data_fim').eq('id', id).maybeSingle();
    anterior = antes;
    const { error } = await supabase.from('ferias').update(registro).eq('id', id);
    if (error) throw error;
  } else {
    const { data, error } = await supabase.from('ferias').insert(registro).select('id').single();
    if (error) throw error;
    feriasId = data.id;
  }

  if (tipo === 'analista') {
    const { error: errDel } = await supabase.from('ferias_pacientes').delete().eq('ferias_id', feriasId);
    if (errDel) throw errDel;
    if (pacientes.length > 0) {
      const { error: errIns } = await supabase.from('ferias_pacientes').insert(
        pacientes.map((p) => ({ ferias_id: feriasId, patient_id: p.patient_id, paga: !!p.paga, user_id: userId }))
      );
      if (errIns) throw errIns;
    }
  }

  const inicio = anterior && anterior.data_inicio < dataInicio ? anterior.data_inicio : dataInicio;
  const fim = anterior && anterior.data_fim > dataFim ? anterior.data_fim : dataFim;
  await sincronizarCompromissosDeFerias(inicio, fim);
  return feriasId;
}

/** Apaga uma férias e devolve à agenda os compromissos do período (voltam
 * a "agendado"; os pagamentos já registrados ficam como estavam). */
export async function excluirFerias(id) {
  const { supabase } = require('./supabase');
  const { data: antes } = await supabase.from('ferias').select('data_inicio, data_fim').eq('id', id).maybeSingle();
  const { error } = await supabase.from('ferias').delete().eq('id', id);
  if (error) throw error;
  if (antes) await sincronizarCompromissosDeFerias(antes.data_inicio, antes.data_fim);
}

/**
 * Deixa os compromissos de um período coerentes com as férias gravadas:
 *  1. cria, já em férias, os compromissos que a grade fixa teria no período
 *     e que ainda não existem (a agenda só cria compromisso quando o dia é
 *     aberto; sem isso a sessão de férias paga não apareceria na cobrança);
 *  2. passa para 'ferias' o que estava 'agendado' e caiu nas férias;
 *  3. devolve a 'agendado' o que estava em férias e deixou de estar
 *     (férias encurtadas ou apagadas).
 * Sessões já realizadas, faltas e cancelamentos nunca são tocados.
 */
export async function sincronizarCompromissosDeFerias(inicioISO, fimISO) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const [ferias, { data: slots, error: errS }, { data: livres, error: errL }] = await Promise.all([
    getFerias(),
    supabase
      .from('availability_slots')
      .select('*')
      .or('patient_id.not.is.null,tipo.in.(sessao_grupo,supervisao_grupo,outros)'),
    supabase.from('horarios_liberados').select('date, start_time').eq('user_id', userId).gte('date', inicioISO).lte('date', fimISO),
  ]);
  if (errS) throw errS;
  if (errL) throw errL;
  const liberadas = new Set((livres || []).map((l) => `${l.date}|${l.start_time}`));

  // 1. Compromissos que faltam, já nascendo em férias.
  const novos = [];
  const gruposNovos = [];
  for (const iso of datasDoPeriodo(inicioISO, fimISO)) {
    const diaSemana = diaSemanaDeISO(iso);
    for (const slot of slots || []) {
      if (slot.day_of_week !== diaSemana || !slotAtivoNaData(slot, iso)) continue;
      // Antes da 1ª sessão de um horário quinzenal/personalizado não há ciclo.
      if (slot.recorrencia_data_referencia && slot.recorrencia_data_referencia > iso) continue;
      if (liberadas.has(`${iso}|${slot.start_time}`)) continue;
      if (!horarioFicaEmFerias(slot, iso, ferias)) continue;
      novos.push({
        user_id: userId, patient_id: slot.patient_id, date: iso,
        start_time: slot.start_time, end_time: slot.end_time,
        modality: slot.modality, status: STATUS_FERIAS,
        tipo: slot.tipo || 'sessao_individual', titulo: slot.titulo || null,
      });
      if (ehTipoGrupo(slot.tipo)) gruposNovos.push({ iso, slot });
    }
  }
  for (let i = 0; i < novos.length; i += 200) {
    const { error } = await supabase
      .from('appointments')
      .upsert(novos.slice(i, i + 200), { onConflict: 'user_id,date,start_time', ignoreDuplicates: true });
    if (error) throw error;
  }

  // 2 e 3. Acerta o status do que já existe no período.
  const { data: existentes, error: errA } = await supabase
    .from('appointments')
    .select('id, patient_id, date, start_time, tipo, status')
    .eq('user_id', userId)
    .in('status', ['agendado', STATUS_FERIAS])
    .gte('date', inicioISO)
    .lte('date', fimISO);
  if (errA) throw errA;
  const paraFerias = [];
  const paraAgendado = [];
  (existentes || []).forEach((a) => {
    const emFerias = horarioFicaEmFerias(a, a.date, ferias);
    if (emFerias && a.status === 'agendado') paraFerias.push(a.id);
    if (!emFerias && a.status === STATUS_FERIAS) paraAgendado.push(a.id);
  });
  const atualizar = async (ids, status) => {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from('appointments').update({ status }).in('id', ids.slice(i, i + 200));
      if (error) throw error;
    }
  };
  await atualizar(paraFerias, STATUS_FERIAS);
  await atualizar(paraAgendado, 'agendado');

  // Grupo recém-criado precisa da lista de participantes copiada do molde.
  const porChave = new Map((existentes || []).map((a) => [`${a.date}|${a.start_time}`, a.id]));
  for (const { iso, slot } of gruposNovos) {
    const appointmentId = porChave.get(`${iso}|${slot.start_time}`);
    if (appointmentId) await sincronizarParticipantesAppointment(appointmentId, slot.id);
  }
}

// ── Paralisação / retorno da análise (item G.20) ───────
// Alterna a análise entre ativa e parada, guardando cada período (início +
// fim) em vez de só sobrescrever uma data — permite ver o histórico
// completo de paralisações, não só a mais recente.

const hojeISODate = hojeISO;

export async function getHistoricoParalizacoes(patientId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('patient_paralizacoes')
    .select('*')
    .eq('patient_id', patientId)
    .order('data_inicio', { ascending: false });
  if (error) throw error;
  return data;
}

/** Todos os períodos de paralisação da conta, agrupados por cliente —
 * usado na lista de Clientes para a duração da análise de cada um. */
export async function getParalizacoesPorPaciente() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('patient_paralizacoes')
    .select('patient_id, data_inicio, data_fim');
  if (error) throw error;
  const porPaciente = {};
  for (const p of data || []) {
    (porPaciente[p.patient_id] = porPaciente[p.patient_id] || []).push(p);
  }
  return porPaciente;
}

/** Marca a análise como parada hoje — cria o período em aberto e reflete
 * em `patients.data_paralizacao` (já usado em vários lugares do app como
 * "está parado desde"). */
export async function marcarParalizacao(patientId) {
  const { supabase } = require('./supabase');
  const hoje = hojeISODate();
  const { error: errInsert } = await supabase
    .from('patient_paralizacoes')
    .insert({ patient_id: patientId, data_inicio: hoje });
  if (errInsert) throw errInsert;
  const { error: errUpdate } = await supabase
    .from('patients')
    .update({ data_paralizacao: hoje })
    .eq('id', patientId);
  if (errUpdate) throw errUpdate;
}

/** Fecha o período de paralisação em aberto (data_fim = hoje) e limpa
 * `patients.data_paralizacao`, voltando a análise a ativa. */
export async function marcarRetorno(patientId) {
  const { supabase } = require('./supabase');
  const hoje = hojeISODate();
  const { data: aberto, error: errBusca } = await supabase
    .from('patient_paralizacoes')
    .select('id')
    .eq('patient_id', patientId)
    .is('data_fim', null)
    .order('data_inicio', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (errBusca) throw errBusca;
  if (aberto) {
    const { error: errUpdatePeriodo } = await supabase
      .from('patient_paralizacoes')
      .update({ data_fim: hoje })
      .eq('id', aberto.id);
    if (errUpdatePeriodo) throw errUpdatePeriodo;
  }
  const { error: errUpdatePaciente } = await supabase
    .from('patients')
    .update({ data_paralizacao: null })
    .eq('id', patientId);
  if (errUpdatePaciente) throw errUpdatePaciente;
}

/** Cria o período de paralisação inicial de um paciente recém-cadastrado
 * que já entra no app parado (ex: importação de um caso antigo) — só faz
 * sentido logo após inserirPaciente, quando ainda não existe nenhum botão
 * de paralisação pra ter gerado esse registro. */
export async function registrarParalizacaoInicial(patientId, dataInicio) {
  const { supabase } = require('./supabase');
  const { error } = await supabase
    .from('patient_paralizacoes')
    .insert({ patient_id: patientId, data_inicio: dataInicio });
  if (error) throw error;
}

/** Recalcula `patients.data_paralizacao` a partir do período em aberto mais
 * recente (ou null, se não houver nenhum) — chamado sempre que um período
 * é editado ou apagado, pra nunca deixar as duas fontes desalinhadas. */
async function resincronizarDataParalizacao(patientId) {
  const { supabase } = require('./supabase');
  const { data: aberto, error: errBusca } = await supabase
    .from('patient_paralizacoes')
    .select('data_inicio')
    .eq('patient_id', patientId)
    .is('data_fim', null)
    .order('data_inicio', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (errBusca) throw errBusca;
  const { error: errUpdatePaciente } = await supabase
    .from('patients')
    .update({ data_paralizacao: aberto ? aberto.data_inicio : null })
    .eq('id', patientId);
  if (errUpdatePaciente) throw errUpdatePaciente;
}

/** Corrige a data de início e/ou fim de um período já registrado (ex: a
 * pessoa apertou o botão no dia errado). Nunca sobrescreve outros períodos —
 * só resincroniza `patients.data_paralizacao` com o que ficar em aberto
 * depois da correção. */
export async function editarPeriodoParalizacao(periodoId, patientId, { dataInicio, dataFim }) {
  const { supabase } = require('./supabase');
  const { error: errUpdate } = await supabase
    .from('patient_paralizacoes')
    .update({ data_inicio: dataInicio, data_fim: dataFim || null })
    .eq('id', periodoId);
  if (errUpdate) throw errUpdate;
  await resincronizarDataParalizacao(patientId);
}

/** Apaga um período lançado por engano (ex: clique duplo no botão) e
 * resincroniza `patients.data_paralizacao`. */
export async function excluirPeriodoParalizacao(periodoId, patientId) {
  const { supabase } = require('./supabase');
  const { error: errDelete } = await supabase
    .from('patient_paralizacoes')
    .delete()
    .eq('id', periodoId);
  if (errDelete) throw errDelete;
  await resincronizarDataParalizacao(patientId);
}

// ===================== FINANCEIRO =====================
//
// A agenda "real" e recorrente do app vive em `availability_slots`
// (template semanal com patient_id vinculado) — é o que a tela Agenda
// de fato usa para exibir quem ocupa cada horário. A tabela `appointments`
// existe no schema mas nenhum fluxo atual grava nela, então o plano
// financeiro é calculado a partir dos slots semanais ocupados + o preço
// de sessão de cada analisante.

export function parsePreco(precoStr) {
  if (!precoStr) return 0;
  const limpo = String(precoStr)
    .replace(/[^\d,.-]/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '') // remove separador de milhar
    .replace(',', '.');
  const valor = parseFloat(limpo);
  return Number.isFinite(valor) ? valor : 0;
}

export function formatarMoeda(valor) {
  return (valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ── COTAÇÃO DE MOEDAS (PTAX/BCB) ────────────────────────
// Cache compartilhado (tabela `cotacoes_cache` no Supabase) da cotação
// oficial mais recente de cada moeda estrangeira, atualizado sob demanda
// (ver src/services/currency.js) e consultado aqui pra converter preços de
// sessão em moeda estrangeira para Reais nos cálculos financeiros.


export async function getCotacaoCache(moeda) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.from('cotacoes_cache').select('*').eq('moeda', moeda).maybeSingle();
  if (error) throw error;
  return data;
}

/** Converte um valor em moeda estrangeira para Reais usando a última cotação
 * conhecida em cache (1:1 se a moeda for BRL ou se ainda não há cotação
 * salva — nesse caso a tela deve chamar atualizarCotacao() antes). */
export async function converterParaBRL(valor, moeda) {
  if (!moeda || moeda === 'BRL') return valor;
  const cache = await getCotacaoCache(moeda);
  const taxa = cache?.valor_brl || 1;
  return valor * taxa;
}

// ── Estatísticas de "Sua atividade" (Meu Perfil) ────────

/** Média do preço de sessão de todos os analisantes que têm preço
 * cadastrado, já convertido pra Reais quando a moeda for estrangeira. */
export async function getPrecoMedioSessao() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.from('patients').select('preco_sessao, preco_moeda');
  if (error) throw error;

  const comPreco = (data || [])
    .map((p) => ({ valor: parsePreco(p.preco_sessao), moeda: p.preco_moeda }))
    .filter((p) => p.valor > 0);
  if (comPreco.length === 0) return 0;

  // Busca a cotação de cada moeda estrangeira envolvida UMA vez só (não uma
  // vez por analisante) — antes disparava um round-trip ao Supabase por
  // analisante com preço em moeda estrangeira, em sequência (await dentro
  // de um for), o que sozinho já deixava o Perfil lento pra abrir com uma
  // agenda cheia.
  const moedasEstrangeiras = [...new Set(comPreco.map((p) => p.moeda).filter((m) => m && m !== 'BRL'))];
  const taxas = Object.fromEntries(
    await Promise.all(moedasEstrangeiras.map(async (moeda) => [moeda, await converterParaBRL(1, moeda)]))
  );

  const precosBRL = comPreco.map((p) => (p.moeda && p.moeda !== 'BRL' ? p.valor * (taxas[p.moeda] ?? 1) : p.valor));
  return precosBRL.reduce((soma, v) => soma + v, 0) / precosBRL.length;
}

/** Contagens separadas — um paciente pode contar nas duas ao mesmo tempo
 * (ver migration 0041, `eh_analisante`/`eh_supervisionando` não são exclusivos). */
export async function getContagemAnalisantesESupervisionandos() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('patients')
    .select('eh_analisante, eh_supervisionando, data_paralizacao');
  if (error) throw error;
  const linhas = data || [];
  const conta = (campo) => {
    const todos = linhas.filter((p) => p[campo]);
    // Ativo = sem paralisação registrada, a mesma régua da ficha
    // (DetalheAnalisante) e do que conta como ganho previsto.
    return { total: todos.length, ativos: todos.filter((p) => !p.data_paralizacao).length };
  };
  const a = conta('eh_analisante');
  const sv = conta('eh_supervisionando');
  return {
    analisantes: a.total,
    analisantesAtivos: a.ativos,
    supervisionandos: sv.total,
    supervisionandosAtivos: sv.ativos,
  };
}

/** Contador do card "Sessões sem relato" (Perfil). ⚠️ CORRIGIDO: antes
 * contava linhas de `sessions` com transcript vazio, sem nenhuma relação
 * com o que a tela `SessoesStatusScreen` (aberta ao tocar o card) de fato
 * mostra — dois critérios diferentes, então o número quase nunca batia com
 * a lista (compromissos cancelados/sem sessão vinculada inflavam ou
 * ficavam de fora ao acaso). Agora deriva de `listarStatusSessoes` +
 * `estaSemRelato`, a MESMA fonte e o MESMO filtro usados pela tela — os
 * dois nunca mais podem divergir, por construção. */
export async function getContagemSessoesSemRelato() {
  const lista = await listarStatusSessoes();
  return lista.filter(estaSemRelato).length;
}

/** Horários recorrentes cadastrados na agenda: quantos estão ocupados
 * (com analisante vinculado) do total configurado. */
export async function getResumoHorariosSemanais() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase.from('availability_slots').select('patient_id');
  if (error) throw error;
  const total = (data || []).length;
  const ocupados = (data || []).filter((s) => s.patient_id).length;
  return { ocupados, total };
}

export async function getSlotsOcupados() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('availability_slots')
    .select('*, patients!inner(nome, preco_sessao, preco_moeda, dia_pagamento, dia_pagamento_modo, data_paralizacao, tipo_cobranca)')
    .not('patient_id', 'is', null)
    .order('day_of_week', { ascending: true })
    .order('start_time', { ascending: true });
  if (error) throw error;
  // Analisante com análise paralisada não deve contar como ganho previsto em
  // Financeiro/Recebíveis/Fiscal (item 3) — o horário continua existindo,
  // só some do que é "esperado receber" enquanto a paralisação durar.
  const individuais = data.filter((row) => !row.patients?.data_paralizacao).map((row) => {
    const { patients, ...resto } = row;
    return {
      ...resto,
      patient_nome: patients?.nome ?? null,
      patient_preco: patients?.preco_sessao ?? null,
      patient_preco_moeda: patients?.preco_moeda ?? null,
      patient_dia_pagamento: patients?.dia_pagamento ?? null,
      patient_dia_pagamento_modo: patients?.dia_pagamento_modo || 'dia_fixo',
      patient_tipo_cobranca: patients?.tipo_cobranca || 'mensal',
    };
  });

  // Sessão/supervisão em grupo (item de correção pós-v13): cada integrante
  // entra aqui como se fosse um horário individual DELE MESMO — mesmo dia/
  // recorrência do horário do grupo, preço/cobrança da própria ficha.
  // Assim o Financeiro soma a contribuição de cada integrante automatica-
  // mente (reaproveita 100% da lógica de agregação por paciente que já
  // existe pra individual), sem precisar de um "tipo de cobrança do grupo"
  // único — cada um pode ter por sessão, mensal ou mensal fixo, igual
  // combinado.
  const { data: gruposRaw, error: errGrupos } = await supabase
    .from('availability_slots')
    .select('*, slot_participantes(patient_id, valor_sessao, tipo_cobranca, patients(nome, preco_sessao, preco_moeda, dia_pagamento, dia_pagamento_modo, data_paralizacao, tipo_cobranca))')
    .in('tipo', ['sessao_grupo', 'supervisao_grupo']);
  if (errGrupos) throw errGrupos;

  const doGrupo = [];
  (gruposRaw || []).forEach((slot) => {
    const { slot_participantes, ...resto } = slot;
    (slot_participantes || []).forEach((sp) => {
      const p = sp.patients;
      if (!p || p.data_paralizacao) return;
      // Valor combinado PRO GRUPO tem prioridade sobre o preço da sessão
      // individual da pessoa (migration 0051) — antes o Financeiro somava
      // sempre o preço individual, que quase nunca é o do grupo. O valor do
      // grupo é sempre em reais, então a moeda estrangeira da ficha não se
      // aplica quando ele existe.
      const temValorDoGrupo = sp.valor_sessao != null;
      doGrupo.push({
        ...resto,
        patient_id: sp.patient_id,
        patient_nome: p.nome ?? null,
        patient_preco: temValorDoGrupo ? sp.valor_sessao : (p.preco_sessao ?? null),
        patient_preco_moeda: temValorDoGrupo ? 'BRL' : (p.preco_moeda ?? null),
        patient_dia_pagamento: p.dia_pagamento ?? null,
        patient_dia_pagamento_modo: p.dia_pagamento_modo || 'dia_fixo',
        patient_tipo_cobranca: sp.tipo_cobranca || p.tipo_cobranca || 'mensal',
      });
    });
  });

  return [...individuais, ...doGrupo];
}

// `dataParaISO`/`hojeISODate` vinham daqui, copiados; agora são um só,
// em services/validacao.js (com teste). Ver o import no topo do arquivo.

function adicionarDias(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function inicioDaSemana(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

/** Conta só as ocorrências de fato ATIVAS de um horário num mês — mesmo dia
 * da semana já não bastava desde que horários passaram a poder ser
 * quinzenais/personalizados/avulsos (`slotAtivoNaData`): um horário
 * quinzenal só ocorre em metade das semanas do mês, um avulso só numa data
 * específica (se ela cair dentro do mês). */
/** Quantas vezes este horário acontece no mês — é o multiplicador que
 * transforma o preço da sessão no total mensal de Entradas. Exportada pra
 * ser testável: é aqui que semanal, quinzenal, personalizada e avulso
 * precisam se comportar de forma diferente. */
export function contarOcorrenciasAtivasNoMes(slot, ano, mesIndex, ferias = null) {
  return datasDasOcorrenciasNoMes(slot, ano, mesIndex)
    // Férias não pagas tiram a sessão do previsto; pagas continuam contando.
    .filter((iso) => !ferias || ocorrenciaContaComFerias(slot.patient_id, iso, ferias))
    .length;
}

/** Datas ISO em que o horário acontece no mês (pela grade fixa). */
export function datasDasOcorrenciasNoMes(slot, ano, mesIndex) {
  const diasNoMes = new Date(ano, mesIndex + 1, 0).getDate();
  const datas = [];
  for (let d = 1; d <= diasNoMes; d++) {
    const data = new Date(ano, mesIndex, d);
    if (data.getDay() !== slot.day_of_week) continue;
    const iso = dataParaISO(data);
    if (slotAtivoNaData(slot, iso)) datas.push(iso);
  }
  return datas;
}

/**
 * Monta o plano financeiro (diário, semanal e mensal) a partir da agenda
 * recorrente de cada analisante e do preço de sessão cadastrado na ficha.
 * `dataRef` define o "hoje"/mês de referência (padrão: data atual).
 */
/**
 * A ocorrência de um horário fixo numa data ainda vale, olhando a Agenda?
 * Pura, para ser testável.
 *
 * O "Previsto hoje"/"Previsto esta semana" do Financeiro lia só a grade
 * fixa: sessão cancelada, horário apagado só naquele dia ou sessão
 * remarcada para outro horário continuavam lá como se nada tivesse mudado.
 *  - há compromisso nesse dia e hora: cancelado não vale; de outra pessoa
 *    (o horário foi liberado e usado por outro) também não;
 *  - não há compromisso e o horário foi apagado só nesse dia: não vale.
 * Férias continuam com a régua de sempre (ocorrenciaContaComFerias).
 */
export function ocorrenciaValePelaAgenda(slot, dataISO, { compromissos = [], liberados = [] } = {}) {
  const mesmos = (compromissos || []).filter((c) => c.date === dataISO && c.start_time === slot.start_time);
  if (mesmos.length > 0) {
    const ativo = mesmos.find((c) => c.status !== 'cancelado');
    if (!ativo) return false;
    if (ehTipoGrupo(ativo.tipo)) {
      // Grupo: vale para quem segue no grupo nessa data.
      const ids = (ativo.participantes || []).map((p) => p.id);
      return ids.length === 0 || ids.includes(slot.patient_id);
    }
    return !ativo.patient_id || ativo.patient_id === slot.patient_id;
  }
  return !(liberados || []).some((l) => l.date === dataISO && l.start_time === slot.start_time);
}

/**
 * Sessões marcadas na Agenda fora da grade fixa da pessoa (remarcadas para
 * outro horário ou dia, avulsas) entre duas datas — uma linha por pessoa,
 * no formato dos itens do plano. Pura, para ser testável.
 */
export function sessoesForaDaGrade({ slots, compromissos, inicioISO, fimISO, ferias = [] }) {
  const ativoNaData = (patientId, dataISO, hora) => (slots || []).some((s) => (
    s.patient_id === patientId && s.start_time === hora
    && s.day_of_week === diaSemanaDeISO(dataISO) && slotAtivoNaData(s, dataISO)
  ));
  const itens = [];
  for (const c of compromissos || []) {
    if (c.date < inicioISO || c.date > fimISO) continue;
    if (c.status === 'cancelado' || c.tipo === 'outros') continue;
    const pessoas = ehTipoGrupo(c.tipo)
      ? (c.participantes || []).map((p) => ({
        id: p.id, nome: p.nome, preco: p.precoSessao, moeda: p.precoMoeda, tipoCobranca: p.tipoCobranca,
      }))
      : (c.patient_id ? [{
        id: c.patient_id, nome: c.patient_nome, preco: c.patient_preco,
        moeda: c.patient_preco_moeda, tipoCobranca: c.patient_tipo_cobranca || 'mensal',
      }] : []);
    for (const p of pessoas) {
      if (ativoNaData(p.id, c.date, c.start_time)) continue; // já vem pela grade
      if (c.status === STATUS_FERIAS && !ocorrenciaContaComFerias(p.id, c.date, ferias)) continue;
      itens.push({
        patient_id: p.id,
        nome: p.nome,
        date: c.date,
        day_of_week: diaSemanaDeISO(c.date),
        start_time: c.start_time,
        end_time: c.end_time,
        modality: c.modality,
        preco_bruto: p.preco,
        preco_moeda: p.moeda,
        tipo_cobranca: p.tipoCobranca,
      });
    }
  }
  return itens;
}

export async function getPlanoFinanceiro(dataRef = new Date(), opcoes = {}) {
  const diaSemanaHoje = dataRef.getDay();
  const ano = dataRef.getFullYear();
  const mesIndex = dataRef.getMonth();
  const hojeISO = dataParaISO(dataRef);
  const inicioSemana = inicioDaSemana(dataRef);
  const inicioSemanaISO = dataParaISO(inicioSemana);
  const fimSemanaISO = dataParaISO(adicionarDias(inicioSemana, 6));

  // O dia e a semana como a Agenda mostra (cancelamentos, remarcações,
  // horários apagados só num dia). Só quem mostra "hoje"/"esta semana" pede
  // — as contas do mês já partem dos compromissos. Falhar aqui não derruba
  // o plano: ele cai na grade fixa, como antes.
  const lerAgenda = opcoes.ajustarPelaAgenda
    ? Promise.all([
      getAppointmentsByDateRange(inicioSemanaISO, fimSemanaISO),
      getHorariosLiberadosNoIntervalo(inicioSemanaISO, fimSemanaISO),
    ]).then(([compromissos, liberados]) => ({ compromissos, liberados }))
      .catch((e) => { console.warn('[plano] agenda da semana não carregou', e?.message); return null; })
    : Promise.resolve(null);

  const [slots, ferias, agendaSemana] = await Promise.all([
    opcoes.slots ? opcoes.slots : getSlotsOcupados(),
    opcoes.ferias ? opcoes.ferias : getFeriasSemFalhar(),
    lerAgenda,
  ]);
  const valePelaAgenda = (slot, dataISO) => !agendaSemana || ocorrenciaValePelaAgenda(slot, dataISO, agendaSemana);
  const foraDaGrade = agendaSemana
    ? sessoesForaDaGrade({
      slots, compromissos: agendaSemana.compromissos, inicioISO: inicioSemanaISO, fimISO: fimSemanaISO, ferias,
    })
    : [];

  // Busca a cotação de cada moeda estrangeira envolvida UMA vez só (não
  // uma vez por horário) — antes rodava um round-trip ao Supabase por slot
  // com preço em moeda estrangeira, em sequência (await dentro do for),
  // somando o tempo de todos. Isso sozinho já deixava Financeiro, Fiscal e
  // Recebíveis lentos pra abrir (os três chamam esta função).
  const moedasEstrangeiras = [...new Set(
    [...slots.map((s) => s.patient_preco_moeda), ...foraDaGrade.map((i) => i.preco_moeda)]
      .filter((m) => m && m !== 'BRL')
  )];
  const taxas = Object.fromEntries(
    await Promise.all(moedasEstrangeiras.map(async (moeda) => [moeda, await converterParaBRL(1, moeda)]))
  );
  const precoEmBRL = (valor, moeda) => (moeda && moeda !== 'BRL' ? valor * (taxas[moeda] ?? 1) : valor);

  let totalDiario = 0;
  let totalSemanal = 0;
  let totalMensal = 0;
  const itensDiario = [];
  const itensSemanal = [];
  const porPaciente = {};

  for (const slot of slots) {
    const preco = precoEmBRL(parsePreco(slot.patient_preco), slot.patient_preco_moeda);

    // Ocorrência desse horário DENTRO DA SEMANA ATUAL — um horário
    // quinzenal/personalizado só entra na semanal se essa semana específica
    // estiver marcada como ativa; um avulso só se sua data cair nesta
    // semana (`slotAtivoNaData` já cobre os dois casos, e o semanal comum
    // continua sempre ativo).
    const dataOcorrenciaSemana = dataParaISO(adicionarDias(inicioSemana, slot.day_of_week));
    if (slotAtivoNaData(slot, dataOcorrenciaSemana)
      && ocorrenciaContaComFerias(slot.patient_id, dataOcorrenciaSemana, ferias)
      && valePelaAgenda(slot, dataOcorrenciaSemana)) {
      totalSemanal += preco;
      itensSemanal.push({
        patient_id: slot.patient_id,
        nome: slot.patient_nome,
        day_of_week: slot.day_of_week,
        start_time: slot.start_time,
        end_time: slot.end_time,
        modality: slot.modality,
        preco,
        tipo_cobranca: slot.patient_tipo_cobranca,
      });
    }

    if (slot.day_of_week === diaSemanaHoje && slotAtivoNaData(slot, hojeISO)
      && ocorrenciaContaComFerias(slot.patient_id, hojeISO, ferias)
      && valePelaAgenda(slot, hojeISO)) {
      totalDiario += preco;
      itensDiario.push({
        patient_id: slot.patient_id,
        nome: slot.patient_nome,
        start_time: slot.start_time,
        end_time: slot.end_time,
        modality: slot.modality,
        preco,
        tipo_cobranca: slot.patient_tipo_cobranca,
      });
    }

    const ocorrencias = contarOcorrenciasAtivasNoMes(slot, ano, mesIndex, ferias);
    const subtotalMes = preco * ocorrencias;
    totalMensal += subtotalMes;

    const pid = slot.patient_id;
    if (!porPaciente[pid]) {
      porPaciente[pid] = {
        patient_id: pid,
        nome: slot.patient_nome,
        dia_pagamento: slot.patient_dia_pagamento || null,
        dia_pagamento_modo: slot.patient_dia_pagamento_modo || 'dia_fixo',
        tipo_cobranca: slot.patient_tipo_cobranca,
        sessoesMes: 0,
        subtotal: 0,
      };
    }
    porPaciente[pid].sessoesMes += ocorrencias;
    porPaciente[pid].subtotal += subtotalMes;
  }

  // Remarcadas para fora da grade e avulsas: entram no dia/semana em que de
  // fato acontecem (o mês já as conta pelos compromissos).
  for (const extra of foraDaGrade) {
    const preco = precoEmBRL(parsePreco(extra.preco_bruto), extra.preco_moeda);
    const item = {
      patient_id: extra.patient_id,
      nome: extra.nome,
      day_of_week: extra.day_of_week,
      start_time: extra.start_time,
      end_time: extra.end_time,
      modality: extra.modality,
      preco,
      tipo_cobranca: extra.tipo_cobranca,
    };
    totalSemanal += preco;
    itensSemanal.push(item);
    if (extra.date === hojeISO) {
      totalDiario += preco;
      itensDiario.push(item);
    }
  }

  const itensMensal = Object.values(porPaciente).sort((a, b) => a.nome.localeCompare(b.nome));

  // Último dia, dia da última sessão e quinto dia útil não guardam número
  // em `dia_pagamento` — o dia sai do calendário/agenda —, mas entram na
  // cobrança do mesmo jeito.
  const cronogramaRecebimentos = itensMensal
    .filter((p) => !!p.dia_pagamento || modoSemDiaFixo(p.dia_pagamento_modo))
    .sort((a, b) => (a.dia_pagamento || 0) - (b.dia_pagamento || 0));

  itensDiario.sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''));
  itensSemanal.sort((a, b) => {
    if (a.day_of_week !== b.day_of_week) return a.day_of_week - b.day_of_week;
    return (a.start_time || '').localeCompare(b.start_time || '');
  });

  return {
    diaSemanaHoje,
    totalDiario, itensDiario,
    totalSemanal, itensSemanal,
    totalMensal, itensMensal,
    cronogramaRecebimentos,
    // Distinto de itensSemanal.length === 0: esse pode dar zero numa semana
    // "de folga" de um horário quinzenal/personalizado mesmo com agenda
    // cadastrada — `temAlgumHorario` reflete se existe algum horário
    // ocupado cadastrado, período nenhum.
    temAlgumHorario: slots.length > 0,
  };
}

// ===================== RECEBIMENTOS (Supabase — tabela `pagamentos`) =====
//
// Controla, mês a mês, se o pagamento previsto (dia_pagamento + valor do
// cronograma financeiro) de cada analisante já foi de fato recebido.

async function getStatusPagamentos(ano, mes) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('pagamentos')
    .select('*')
    .eq('ano', ano)
    .eq('mes', mes);
  if (error) throw error;
  const mapa = {};
  data.forEach((r) => { mapa[r.patient_id] = r; });
  return mapa;
}

// `pagamentos` não tem mais uma constraint única incondicional em
// (patient_id, ano, mes) desde a migration 0017 — agora é um índice único
// PARCIAL (só quando appointment_id is null, pra não colidir com as linhas
// de pagamento por sessão). `.upsert(..., {onConflict: '...'})` do
// supabase-js gera um ON CONFLICT sem cláusula WHERE, que não bate com
// índice parcial nenhum — por isso resolvemos manualmente aqui: busca a
// linha mensal existente (appointment_id is null) e decide update/insert.
async function upsertPagamentoMensal(patientId, ano, mes, campos) {
  const { supabase } = require('./supabase');
  const { data: existente, error: errBusca } = await supabase
    .from('pagamentos')
    .select('id')
    .eq('patient_id', patientId).eq('ano', ano).eq('mes', mes)
    .is('appointment_id', null)
    .maybeSingle();
  if (errBusca) throw errBusca;

  const { error } = existente
    ? await supabase.from('pagamentos').update(campos).eq('id', existente.id)
    : await supabase.from('pagamentos').insert({ patient_id: patientId, ano, mes, ...campos });
  if (error) throw error;
}

export async function marcarPagamentoRecebido(patientId, ano, mes, valor) {
  await upsertPagamentoMensal(patientId, ano, mes, {
    recebido: true, data_recebimento: new Date().toISOString(), valor: valor || null,
  });
}

export async function desmarcarPagamentoRecebido(patientId, ano, mes) {
  await upsertPagamentoMensal(patientId, ano, mes, {
    recebido: false, data_recebimento: null,
  });
}

/** Histórico completo de pagamentos de um único paciente — usado no
 * relatório financeiro por analisante. */
export async function getPagamentosPorPaciente(patientId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('pagamentos')
    .select('*')
    .eq('patient_id', patientId)
    .order('ano', { ascending: false })
    .order('mes', { ascending: false });
  if (error) throw error;
  return data;
}

/** Lista, uma a uma, as sessões cobráveis (realizada ou falta — cancelada
 * nunca cobra) de um paciente "por sessão" num mês, cada uma já dizendo se
 * o pagamento daquela sessão específica foi ou não confirmado. Usado pelo
 * drill-down da Cobrança (tela que abre ao tocar num analisante de
 * cobrança por sessão), pra permitir marcar/desmarcar pagamento sessão a
 * sessão, não só ver o total já recebido.
 *
 * Cobre os DOIS caminhos: sessão individual (`appointments.patient_id` é a
 * própria pessoa) e sessão/supervisão em grupo (o compromisso não tem
 * patient_id — o vínculo está em `appointment_participantes`). Sem o
 * segundo, integrante de grupo cobrado por sessão simplesmente não
 * aparecia na cobrança.
 *
 * `valorSugerido` é o que deve ser cobrado por aquela sessão: no grupo, o
 * valor combinado pro grupo (migration 0051); fora dele, o preço da ficha
 * — quem chama não precisa decidir de onde tirar. */
export async function getSessoesCobrancaDoMes(patientId, ano, mesIndex, feriasDadas = null) {
  const { supabase } = require('./supabase');
  const inicio = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-01`;
  const ultimoDia = new Date(ano, mesIndex + 1, 0).getDate();
  const fim = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`;
  // Férias entram na busca; quais cobram (as pagas) é decidido abaixo.
  const COBRAVEIS = ['realizado', 'nao_realizado', STATUS_FERIAS];
  const ferias = feriasDadas || await getFeriasSemFalhar();

  const [
    { data: individuais, error: errA },
    { data: emGrupo, error: errG },
    { data: pagamentos, error: errP },
  ] = await Promise.all([
    supabase
      .from('appointments')
      .select('id, date, start_time, end_time, status, modality, tipo')
      .eq('patient_id', patientId)
      .in('status', COBRAVEIS)
      .gte('date', inicio)
      .lte('date', fim),
    supabase
      .from('appointment_participantes')
      .select('patient_id, presente, valor_sessao, appointments!inner(id, date, start_time, end_time, status, modality, tipo)')
      .eq('patient_id', patientId)
      .in('appointments.status', COBRAVEIS)
      .gte('appointments.date', inicio)
      .lte('appointments.date', fim),
    supabase
      .from('pagamentos')
      .select('appointment_id, valor')
      .eq('patient_id', patientId)
      .eq('ano', ano)
      .eq('mes', mesIndex)
      .not('appointment_id', 'is', null),
  ]);
  if (errA) throw errA;
  if (errG) throw errG;
  if (errP) throw errP;

  const mapaPagamentos = {};
  (pagamentos || []).forEach((p) => { mapaPagamentos[p.appointment_id] = p; });

  const linhas = [
    ...(individuais || []).map((a) => ({
      appointmentId: a.id,
      date: a.date,
      startTime: a.start_time,
      endTime: a.end_time,
      status: a.status,
      modality: a.modality,
      tipo: a.tipo,
      emGrupo: false,
      presente: null,
      valorSugerido: null,
    })),
    ...(emGrupo || []).map((ap) => {
      const a = ap.appointments;
      return {
        appointmentId: a.id,
        date: a.date,
        startTime: a.start_time,
        endTime: a.end_time,
        status: a.status,
        modality: a.modality,
        tipo: a.tipo,
        emGrupo: true,
        presente: ap.presente,
        valorSugerido: ap.valor_sessao ?? null,
      };
    }),
  ];

  // Sessão de férias paga só vira cobrança quando a data chega — antes
  // disso é previsão (ver contarAgendadosDoMesPorPaciente), não dívida.
  const hoje = hojeISO();
  return linhas
    .filter((linha) => !(linha.status === STATUS_FERIAS && linha.date > hoje))
    .filter((linha) => sessaoCobravelComFerias({
      status: linha.status, patientId, date: linha.date, emGrupo: linha.emGrupo,
    }, ferias))
    .map((linha) => ({
      ...linha,
      pago: !!mapaPagamentos[linha.appointmentId],
      valorPago: mapaPagamentos[linha.appointmentId]?.valor ?? null,
    }))
    .sort((a, b) => (a.date === b.date
      ? (a.startTime || '').localeCompare(b.startTime || '')
      : a.date.localeCompare(b.date)));
}

/** Soma dos pagamentos por sessão de um paciente num intervalo de datas
 * (inclusive), pela data do compromisso vinculado — usado no catch-up de
 * envio fiscal semanal, que agrega só a semana, não o mês inteiro. */
export async function getPagamentosSessaoPorPeriodo(patientId, inicioISO, fimISO) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('pagamentos')
    .select('valor, appointments!inner(date)')
    .eq('patient_id', patientId)
    .not('appointment_id', 'is', null)
    .gte('appointments.date', inicioISO)
    .lte('appointments.date', fimISO);
  if (error) throw error;
  return data.reduce((soma, r) => soma + (r.valor || 0), 0);
}

/**
 * Junta o cronograma financeiro (dia de pagamento + valor previsto no mês)
 * com o status de recebimento e os contatos do analisante (telefone/email),
 * pronto para a tela de Recebimento (calendário + envio de lembrete).
 * `mesIndex` é 0-11. Analisantes de cobrança "mensal" seguem o cronograma
 * de sempre; analisantes "por sessão" (sem dia_pagamento) entram à parte,
 * com o total já confirmado no mês via pagamentos por sessão.
 */
/**
 * Quantas sessões cada analisante teve num mês, separando o que já é
 * cobrança do que ainda é previsão, e quando foi a última.
 *
 * Cobrança mensal VARIÁVEL soma o que foi atendido, não o que estava na
 * grade — antes o app multiplicava preço pelas ocorrências AGENDADAS do
 * horário recorrente, então cancelamento não descontava e falta não
 * aparecia. As regras estão em services/competencia.js:
 *   realizado e nao_realizado -> cobra (falta não desobriga)
 *   cancelado                 -> não cobra
 *   agendado                  -> ainda previsto (de pé até alguém decidir)
 *
 * Cobre os dois caminhos, igual ao drill-down por sessão: compromisso
 * individual (appointments.patient_id) e em grupo (appointment_participantes).
 */
export async function contarSessoesDoMesPorPaciente(patientIds, ano, mesIndex, feriasDadas = null) {
  const { supabase } = require('./supabase');
  const contagem = {};
  (patientIds || []).forEach((id) => {
    contagem[id] = { cobraveis: 0, previstas: 0, ultimaSessao: null };
  });
  if (!patientIds || patientIds.length === 0) return contagem;

  const inicio = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-01`;
  const ultimoDia = new Date(ano, mesIndex + 1, 0).getDate();
  const fim = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`;

  const comFerias = [...STATUS_PREVISTOS, STATUS_FERIAS];
  const [{ data: individuais, error: errI }, { data: grupos, error: errG }, ferias] = await Promise.all([
    supabase
      .from('appointments')
      .select('patient_id, date, status')
      .in('patient_id', patientIds)
      .in('status', comFerias)
      .gte('date', inicio).lte('date', fim),
    supabase
      .from('appointment_participantes')
      .select('patient_id, appointments!inner(date, status)')
      .in('patient_id', patientIds)
      .in('appointments.status', comFerias)
      .gte('appointments.date', inicio).lte('appointments.date', fim),
    feriasDadas ? Promise.resolve(feriasDadas) : getFeriasSemFalhar(),
  ]);
  if (errI) throw errI;
  if (errG) throw errG;

  const registrar = (patientId, date, status, emGrupo) => {
    const alvo = contagem[patientId];
    if (!alvo) return;
    const sessao = { status, patientId, date, emGrupo };
    // Férias não pagas saem da conta; pagas contam como sessão feita.
    if (!sessaoPrevistaComFerias(sessao, ferias)) return;
    alvo.previstas += 1;
    if (sessaoCobravelComFerias(sessao, ferias)) {
      alvo.cobraveis += 1;
      if (!alvo.ultimaSessao || date > alvo.ultimaSessao) alvo.ultimaSessao = date;
    }
  };

  (individuais || []).forEach((a) => registrar(a.patient_id, a.date, a.status, false));
  (grupos || []).forEach((ap) => registrar(ap.patient_id, ap.appointments.date, ap.appointments.status, true));

  return contagem;
}

/**
 * Sessões que AINDA VÃO acontecer no mês e que ainda não existem como
 * compromisso — pura, para ser testável.
 *
 * Um horário fixo só vira linha em `appointments` quando alguém abre aquele
 * dia na agenda (ou quando o check-in pergunta por ele). Até lá, as sessões
 * futuras do mês não existiam para o Financeiro: quem paga por sessão, ou
 * no último dia do mês, aparecia com só o que já tinha acontecido.
 *
 * Conta cada ocorrência ativa do horário com data a partir de hoje que não
 * tenha compromisso na mesma data e hora (`ocupadas`, chave
 * "AAAA-MM-DD|HH:MM") nem tenha sido liberada pontualmente (`liberadas`).
 * Datas passadas nunca entram: o que já passou e não virou compromisso não
 * é sessão para cobrar. Devolve { [patient_id]: quantidade }.
 */
export function projetarOcorrenciasFuturas({ slots, ocupadas, liberadas, ano, mesIndex, hoje, ferias = [] }) {
  const contagem = {};
  const diasNoMes = new Date(ano, mesIndex + 1, 0).getDate();
  for (const slot of slots || []) {
    if (!slot.patient_id) continue;
    for (let d = 1; d <= diasNoMes; d += 1) {
      const data = new Date(ano, mesIndex, d);
      if (data.getDay() !== slot.day_of_week) continue;
      const iso = dataParaISO(data);
      if (iso < hoje) continue;
      if (!slotAtivoNaData(slot, iso)) continue;
      const chave = `${iso}|${slot.start_time}`;
      if (ocupadas.has(chave) || liberadas.has(chave)) continue;
      // Férias não pagas: a sessão não vai acontecer nem ser cobrada.
      if (!ocorrenciaContaComFerias(slot.patient_id, iso, ferias)) continue;
      contagem[slot.patient_id] = (contagem[slot.patient_id] || 0) + 1;
    }
  }
  return contagem;
}

/** Sessões futuras do mês por analisante (ver projetarOcorrenciasFuturas),
 *  lendo os horários fixos, os compromissos e as liberações do mês. Não
 *  conta analisante com a análise paralisada (getSlotsOcupados já tira). */
export async function contarSessoesFuturasDoMes(ano, mesIndex, opcoes = {}) {
  const { supabase } = require('./supabase');
  const hoje = hojeISO();
  const ultimoDia = new Date(ano, mesIndex + 1, 0).getDate();
  const fim = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`;
  if (fim < hoje) return {};
  const inicio = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-01`;
  const desde = inicio > hoje ? inicio : hoje;

  const userId = await getUserId();
  const [slots, { data: compromissos, error: errA }, { data: livres, error: errL }, ferias] = await Promise.all([
    opcoes.slots ? Promise.resolve(opcoes.slots) : getSlotsOcupados(),
    supabase.from('appointments').select('date, start_time').eq('user_id', userId).gte('date', desde).lte('date', fim),
    supabase.from('horarios_liberados').select('date, start_time').eq('user_id', userId).gte('date', desde).lte('date', fim),
    opcoes.ferias ? Promise.resolve(opcoes.ferias) : getFeriasSemFalhar(),
  ]);
  if (errA) throw errA;
  if (errL) throw errL;
  const ocupadas = new Set((compromissos || []).map((a) => `${a.date}|${a.start_time}`));
  const liberadas = new Set((livres || []).map((l) => `${l.date}|${l.start_time}`));
  return projetarOcorrenciasFuturas({ slots, ocupadas, liberadas, ano, mesIndex, hoje, ferias });
}

/** Compromissos ainda 'agendado' no mês, por analisante (individual e em
 *  grupo). Para quem paga por sessão, são sessões previstas que já existem
 *  como compromisso mas ainda não foram confirmadas. */
async function contarAgendadosDoMesPorPaciente(patientIds, ano, mesIndex, ferias = []) {
  const { supabase } = require('./supabase');
  const contagem = {};
  if (!patientIds || patientIds.length === 0) return contagem;
  const inicio = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-01`;
  const ultimoDia = new Date(ano, mesIndex + 1, 0).getDate();
  const fim = `${ano}-${String(mesIndex + 1).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`;
  const [{ data: individuais, error: errI }, { data: grupos, error: errG }] = await Promise.all([
    supabase.from('appointments').select('patient_id, date, status').in('patient_id', patientIds)
      .in('status', ['agendado', STATUS_FERIAS]).gte('date', inicio).lte('date', fim),
    supabase.from('appointment_participantes').select('patient_id, appointments!inner(date, status)')
      .in('patient_id', patientIds).eq('appointments.status', 'agendado')
      .gte('appointments.date', inicio).lte('appointments.date', fim),
  ]);
  if (errI) throw errI;
  if (errG) throw errG;
  const hoje = hojeISO();
  (individuais || []).forEach((a) => {
    // Férias: só as pagas e ainda por vir (as passadas já são cobrança).
    if (a.status === STATUS_FERIAS
      && (a.date <= hoje || !sessaoCobravelComFerias({ status: a.status, patientId: a.patient_id, date: a.date }, ferias))) return;
    contagem[a.patient_id] = (contagem[a.patient_id] || 0) + 1;
  });
  // No grupo, quem está de férias não pagas não entra no previsto.
  (grupos || []).forEach((ap) => {
    if (!ocorrenciaContaComFerias(ap.patient_id, ap.appointments?.date, ferias)) return;
    contagem[ap.patient_id] = (contagem[ap.patient_id] || 0) + 1;
  });
  return contagem;
}

export async function getRecebimentosDoMes(ano, mesIndex) {
  const { supabase } = require('./supabase');
  // Independentes entre si — rodar em sequência somava o tempo das duas.
  // Horários e férias lidos uma vez só e repassados a todas as contas
  // abaixo (antes cada uma buscava os horários de novo).
  const [slotsOcupados, ferias] = await Promise.all([getSlotsOcupados(), getFeriasSemFalhar()]);
  const opcoesBase = { slots: slotsOcupados, ferias };
  const [plano, statusMap] = await Promise.all([
    getPlanoFinanceiro(new Date(ano, mesIndex, 1), opcoesBase),
    getStatusPagamentos(ano, mesIndex),
  ]);

  const patientIds = plano.cronogramaRecebimentos.map((r) => r.patient_id);
  const contatos = {};
  if (patientIds.length > 0) {
    const { data: rows, error } = await supabase
      .from('patients')
      .select('id, telefone, email, cpf, documento_tipo, documento_numero, documento_pais, tipo_emissao_fiscal, fiscal_frequencia_automatica, tipo_cobranca, valor_mensal_fixo, dia_pagamento_modo, preco_sessao, preco_moeda')
      .in('id', patientIds);
    if (error) throw error;
    rows.forEach((r) => { contatos[r.id] = r; });
  }

  // Cada analisante poderia cobrir um mês de competência diferente
  // (conforme o modo do dia de pagamento), então as contagens são buscadas
  // por mês, não uma vez só.
  // Quem paga por sessão entra só na lista de baixo, mesmo que a ficha
  // ainda guarde um "dia de pagamento" de quando pagava por mês. Antes
  // aparecia duas vezes (na Cobrança e no Fiscal), uma delas com R$ 0,00.
  const mensais = plano.cronogramaRecebimentos.filter((i) => (
    contatos[i.patient_id] && contatos[i.patient_id].tipo_cobranca !== 'por_sessao'
  ));
  const mesesNecessarios = new Map();
  mensais.forEach((item) => {
    const modo = contatos[item.patient_id]?.dia_pagamento_modo || 'dia_fixo';
    const { ano: a, mes: m } = mesDeCompetencia(ano, mesIndex, modo);
    const chave = `${a}-${m}`;
    if (!mesesNecessarios.has(chave)) mesesNecessarios.set(chave, { ano: a, mes: m, ids: [] });
    mesesNecessarios.get(chave).ids.push(item.patient_id);
  });

  // Uma conversão por analisante (não por sessão), em paralelo.
  const precosUnitarios = Object.fromEntries(await Promise.all(
    mensais.map(async (item) => {
      const c = contatos[item.patient_id] || {};
      return [item.patient_id, await converterParaBRL(parsePreco(c.preco_sessao), c.preco_moeda)];
    })
  ));

  const contagensPorMes = {};
  // Sessões futuras de horário fixo que ainda não viraram compromisso, por
  // mês de competência — só existem quando o mês cobrado ainda não acabou
  // (ao olhar um mês futuro, cuja competência é o mês corrente).
  const futurasPorMes = {};
  await Promise.all([...mesesNecessarios.values()].map(async ({ ano: a, mes: m, ids }) => {
    const [contagem, futuras] = await Promise.all([
      contarSessoesDoMesPorPaciente(ids, a, m, ferias),
      contarSessoesFuturasDoMes(a, m, opcoesBase),
    ]);
    contagensPorMes[`${a}-${m}`] = contagem;
    futurasPorMes[`${a}-${m}`] = futuras;
  }));

  const recebimentosMensal = mensais.map((item) => {
    const status = statusMap[item.patient_id];
    const contato = contatos[item.patient_id] || {};
    const ehMensalFixo = contato.tipo_cobranca === 'mensal_fixo';
    const modo = contato.dia_pagamento_modo || 'dia_fixo';
    const competencia = mesDeCompetencia(ano, mesIndex, modo);
    const contagem = contagensPorMes[`${competencia.ano}-${competencia.mes}`]?.[item.patient_id]
      || { cobraveis: 0, previstas: 0, ultimaSessao: null };
    const futuras = futurasPorMes[`${competencia.ano}-${competencia.mes}`]?.[item.patient_id] || 0;

    // Preço unitário sai da FICHA, não do cronograma do mês exibido.
    // Derivar de `subtotal / sessoesMes` parecia equivalente, mas zerava a
    // cobrança inteira quando o horário não tinha ocorrência no mês exibido
    // (divisor 0) — justamente o caso de quem cobra o mês anterior.
    const precoUnitario = precosUnitarios[item.patient_id] || 0;

    return {
      patient_id: item.patient_id,
      nome: item.nome,
      tipo_cobranca: ehMensalFixo ? 'mensal_fixo' : 'mensal',
      tipo_emissao_fiscal: contato.tipo_emissao_fiscal || 'recibo',
      fiscal_frequencia_automatica: contato.fiscal_frequencia_automatica || null,
      dia_pagamento_modo: modo,
      // Quem paga no fim do mês das sessões aparece no dia 1 do mês em
      // que é contabilizado (ver diaNaCobranca); `pagoNoFimDoMes` deixa a
      // tela dizer isso.
      dia_pagamento: diaNaCobranca(ano, mesIndex, {
        diaPagamento: item.dia_pagamento,
        diaPagamentoModo: modo,
        dataUltimaSessao: contagem.ultimaSessao,
      }),
      pagoNoFimDoMes: pagaNoFimDoMes(modo),
      // Mês cujas sessões estão sendo cobradas — a tela mostra isso, pra
      // ninguém precisar deduzir de cabeça.
      competenciaAno: competencia.ano,
      competenciaMes: competencia.mes,
      // Variável: o que já aconteceu ou está marcado (`previstas`) mais as
      // sessões futuras do horário fixo que ainda não viraram compromisso.
      sessoesMes: ehMensalFixo ? contagem.cobraveis : contagem.previstas + futuras,
      // Mensal fixo com férias não pagas no mês: desconto proporcional às
      // sessões perdidas (decisão do Paulo, 26/11/2026).
      valorPrevisto: ehMensalFixo
        ? valorMensalFixoComFerias(
          contato.valor_mensal_fixo,
          slotsOcupados
            .filter((s) => s.patient_id === item.patient_id)
            .flatMap((s) => datasDasOcorrenciasNoMes(s, competencia.ano, competencia.mes)),
          item.patient_id,
          ferias,
        )
        : precoUnitario * (contagem.previstas + futuras),
      telefone: contato.telefone || null,
      email: contato.email || null,
      cpf: contato.cpf || null,
      documento_tipo: contato.documento_tipo || 'cpf',
      documento_numero: contato.documento_numero || null,
      documento_pais: contato.documento_pais || null,
      recebido: !!(status && status.recebido),
      data_recebimento: status?.data_recebimento || null,
    };
  });

  const { data: porSessaoPacientes, error: errPS } = await supabase
    .from('patients')
    .select('id, nome, telefone, email, cpf, documento_tipo, documento_numero, documento_pais, tipo_emissao_fiscal, fiscal_frequencia_automatica, preco_sessao, preco_moeda')
    .eq('tipo_cobranca', 'por_sessao');
  if (errPS) throw errPS;

  // Previsão de quem paga por sessão: o que já é cobrável (abaixo) mais o
  // que está marcado e ainda não aconteceu ou não foi confirmado, mais as
  // sessões futuras do horário fixo. Entra em campos próprios
  // (`sessoesFuturas`, `valorFuturo`) para não virar "em aberto" na
  // Cobrança: sessão que ainda vai acontecer não é dívida.
  const idsPorSessao = (porSessaoPacientes || []).map((p) => p.id);
  const [futurasPorSessao, agendadasPorSessao] = await Promise.all([
    idsPorSessao.length ? contarSessoesFuturasDoMes(ano, mesIndex, opcoesBase) : {},
    contarAgendadosDoMesPorPaciente(idsPorSessao, ano, mesIndex, ferias),
  ]);

  // Uma consulta por analisante de cobrança "por sessão" — antes rodava em
  // sequência (um await por vez dentro de um for), somando o tempo de
  // todas; em paralelo o tempo total vira o da mais lenta, não a soma. Era
  // a principal causa da demora pra abrir Recebíveis com vários
  // analisantes nessa modalidade.
  const recebimentosSessao = await Promise.all(
    (porSessaoPacientes || []).map(async (p) => {
      const sessoes = await getSessoesCobrancaDoMes(p.id, ano, mesIndex, ferias);
      // Preço da ficha convertido UMA vez por analisante (não por sessão):
      // é o mesmo valor pra todas as sessões individuais dele.
      const precoFicha = await converterParaBRL(parsePreco(p.preco_sessao), p.preco_moeda);

      const valorDaSessao = (linha) => (
        linha.valorSugerido != null ? Number(linha.valorSugerido) : (precoFicha || 0)
      );

      const pagas = sessoes.filter((x) => x.pago);
      const emAberto = sessoes.filter((x) => !x.pago);
      const valorRecebido = pagas.reduce((soma, x) => soma + (x.valorPago || 0), 0);
      const valorEmAberto = emAberto.reduce((soma, x) => soma + valorDaSessao(x), 0);

      // A data da sessão mais antiga ainda não paga é o "vencimento" desta
      // modalidade: quem paga por sessão não tem dia fixo, mas uma sessão
      // feita há duas semanas e não paga está tão atrasada quanto uma
      // mensalidade vencida.
      const primeiraEmAberto = emAberto
        .map((x) => x.date)
        .sort()[0] || null;

      return {
        patient_id: p.id,
        nome: p.nome,
        tipo_cobranca: 'por_sessao',
        tipo_emissao_fiscal: p.tipo_emissao_fiscal || 'recibo',
        fiscal_frequencia_automatica: p.fiscal_frequencia_automatica || null,
        dia_pagamento: null,
        // Previsto do mês é TUDO que era cobrável, não só o que já entrou —
        // era esse o erro que impedia esta modalidade de mostrar pendência.
        valorPrevisto: valorRecebido + valorEmAberto,
        valorRecebido,
        valorEmAberto,
        sessoesFuturas: (futurasPorSessao[p.id] || 0) + (agendadasPorSessao[p.id] || 0),
        valorFuturo: (precoFicha || 0) * ((futurasPorSessao[p.id] || 0) + (agendadasPorSessao[p.id] || 0)),
        sessoesCobraveis: sessoes.length,
        sessoesPagas: pagas.length,
        sessoesEmAberto: emAberto.length,
        primeiraSessaoEmAberto: primeiraEmAberto,
        telefone: p.telefone || null,
        email: p.email || null,
        cpf: p.cpf || null,
        documento_tipo: p.documento_tipo || 'cpf',
        documento_numero: p.documento_numero || null,
        documento_pais: p.documento_pais || null,
        // Antes era `valor > 0`, ou seja: "recebi ALGUMA coisa" — um
        // analisante com 4 sessões e 1 paga aparecia como quitado. Agora só
        // é recebido quando não sobra nada em aberto.
        recebido: sessoes.length > 0 && emAberto.length === 0,
        data_recebimento: null,
      };
    })
  );

  return [...recebimentosMensal, ...recebimentosSessao].sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Quanto aquele analisante deve entrar no mês, contando o que ainda vai
 *  acontecer. Mensal: o previsto da cobrança (já inclui as sessões futuras
 *  da competência). Por sessão: o cobrável mais o marcado/futuro. */
export function valorEntradaDoMes(r) {
  if (!r) return 0;
  if (r.tipo_cobranca === 'por_sessao') return (r.valorPrevisto || 0) + (r.valorFuturo || 0);
  return r.valorPrevisto || 0;
}

/** Sessões do mês daquele analisante, já feitas e por fazer. */
export function sessoesEntradaDoMes(r) {
  if (!r) return 0;
  if (r.tipo_cobranca === 'por_sessao') return (r.sessoesCobraveis || 0) + (r.sessoesFuturas || 0);
  return r.sessoesMes || 0;
}

/** Total que entra no mês: todos os analisantes, todas as modalidades. É o
 *  número de "Entradas" — na tela de Entradas e no botão da aba Financeiro. */
export function totalEntradasDoMes(recebimentos) {
  return (recebimentos || []).reduce((soma, r) => soma + valorEntradaDoMes(r), 0);
}

/**
 * "Ganhos do mês" do Perfil: um mês cheio de quem está em atividade.
 *
 * Quatro sessões de cada analisante e supervisionando sem paralisação, ao
 * preço da ficha (ou o valor fixo, para quem paga mensal fixo). É uma
 * régua do potencial do consultório, não a previsão de caixa do mês — essa
 * fica em Entradas, que respeita competência, faltas e cancelamentos.
 */
export async function getGanhosMensaisEstimados() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('patients')
    .select('preco_sessao, preco_moeda, tipo_cobranca, valor_mensal_fixo, eh_analisante, eh_supervisionando, data_paralizacao');
  if (error) throw error;
  const ativos = (data || []).filter((p) => !p.data_paralizacao && (p.eh_analisante || p.eh_supervisionando));
  const moedas = [...new Set(ativos.map((p) => p.preco_moeda).filter((m) => m && m !== 'BRL'))];
  const taxas = Object.fromEntries(await Promise.all(moedas.map(async (m) => [m, await converterParaBRL(1, m)])));
  return ativos.reduce((soma, p) => {
    if (p.tipo_cobranca === 'mensal_fixo') return soma + (Number(p.valor_mensal_fixo) || 0);
    const preco = parsePreco(p.preco_sessao);
    const emBRL = p.preco_moeda && p.preco_moeda !== 'BRL' ? preco * (taxas[p.preco_moeda] ?? 1) : preco;
    return soma + emBRL * 4;
  }, 0);
}

/** Recebimentos que contam como pendência em aberto.
 *
 * Antes isto excluía a cobrança "por sessão", com a justificativa de que
 * ela não tem dia de vencimento fixo. A consequência era pior que o
 * problema: quem paga por sessão nunca aparecia como devendo, em nenhum
 * card ou resumo, por mais sessões acumuladas que houvesse. Agora entra
 * junto — o "vencimento" dela é a data da sessão não paga (ver
 * diasDesdeSessaoEmAberto). Analisante por sessão sem sessão cobrável no
 * mês simplesmente não gera pendência. */
export function filtrarRecebimentosMensais(recebimentos) {
  return (recebimentos || []).filter((r) => (
    r.tipo_cobranca !== 'por_sessao' || r.sessoesCobraveis > 0
  ));
}

// Dia 31 configurado num mês de 30 (ou 28/29) dias precisa "cair" pro
// último dia real do mês, nunca desaparecer da comparação — sem isso, um
// analisante com dia_pagamento=31 nunca era considerado atrasado em abril/
// junho/setembro/novembro/fevereiro (31 nunca é "< hojeDia", já que hojeDia
// nunca passa do último dia real daquele mês). Mesmas duas funções abaixo
// pressupõem o mês ATUAL (ver seus comentários), por isso calculam o
// tamanho do mês a partir de "hoje", não de um ano/mês recebido por fora.
function diaPagamentoEfetivoNoMesAtual(diaPagamento) {
  const hoje = new Date();
  const ultimoDiaDoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
  return Math.min(diaPagamento, ultimoDiaDoMes);
}

/** Cor-resumo (vermelho/amarelo/verde) pra um card que mostra o total de
 * recebimentos de UM mês contra o que já foi de fato recebido (itens 8 e 9)
 * — pressupõe que `recebimentos` é do mês atual (o card não faz sentido pra
 * meses passados/futuros). Vermelho: algum item já passou do dia de
 * pagamento sem ser recebido. Amarelo: falta receber algo, mas nenhum
 * atrasado ainda. Verde: tudo que era esperado já foi recebido (ou não
 * havia nada previsto). */
export function calcularStatusGeralRecebimentos(recebimentos) {
  const lista = recebimentos || [];
  if (lista.length === 0) return 'verde';
  const hojeDia = new Date().getDate();
  let temPendente = false;
  let temAtraso = false;
  for (const item of lista) {
    if (item.recebido) continue;
    if (item.tipo_cobranca === 'por_sessao') {
      // Sem sessão cobrável no mês não há pendência nenhuma — não é o mesmo
      // que "deve e ainda não pagou".
      if (!item.sessoesEmAberto) continue;
      temPendente = true;
      const dias = diasDesdeSessaoEmAberto(item);
      if (dias != null && dias > 0) temAtraso = true;
      continue;
    }
    temPendente = true;
    if (item.dia_pagamento && diaPagamentoEfetivoNoMesAtual(item.dia_pagamento) < hojeDia) temAtraso = true;
  }
  if (temAtraso) return 'vermelho';
  if (temPendente) return 'amarelo';
  return 'verde';
}

/** Mesma lógica de `calcularStatusGeralRecebimentos`, por item — verde
 * (já recebido), amarelo (ainda não recebido, mas não vencido) ou vermelho
 * (não recebido e já vencido) — usada pra colorir o valor de cada
 * analisante na lista do Financeiro (item mensal), não só o card-resumo. */
/** Dias corridos desde a sessão mais antiga ainda não paga. Quem paga por
 *  sessão não tem dia fixo de vencimento — o "vencimento" de fato é a data
 *  da sessão: uma feita há duas semanas e não paga está tão atrasada quanto
 *  uma mensalidade vencida. Devolve null quando não há nada em aberto. */
export function diasDesdeSessaoEmAberto(item) {
  if (!item?.primeiraSessaoEmAberto) return null;
  const [a, m, d] = item.primeiraSessaoEmAberto.split('-').map(Number);
  const data = new Date(a, m - 1, d);
  const hoje = new Date();
  const zerar = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  return Math.round((zerar(hoje) - zerar(data)) / 86400000);
}

export function calcularStatusItemRecebimento(item) {
  if (item.recebido) return 'verde';
  // Cobrança por sessão entra aqui desde que ela passou a conhecer o que
  // está em aberto: antes ficava sempre fora da conta de pendências.
  if (item.tipo_cobranca === 'por_sessao') {
    if (!item.sessoesEmAberto) return 'verde';
    const dias = diasDesdeSessaoEmAberto(item);
    return dias != null && dias > 0 ? 'vermelho' : 'amarelo';
  }
  const hojeDia = new Date().getDate();
  return item.dia_pagamento && diaPagamentoEfetivoNoMesAtual(item.dia_pagamento) < hojeDia ? 'vermelho' : 'amarelo';
}

/** Quais ocorrências (patient_id + data + horário) de cobrança "por sessão"
 * já têm pagamento confirmado dentro de um intervalo de datas — usado pra
 * colorir a previsão de sessões do Financeiro (diário/semanal) sem
 * depender da Agenda já ter materializado o compromisso daquele dia (o
 * pagamento só existe se a sessão foi confirmada como recebida em algum
 * momento, o que já implica o compromisso existir). Retorna um Set de
 * chaves `patientId_data_horaInicio`. */
export async function getSessoesPagasNoIntervalo(inicioISO, fimISO) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('pagamentos')
    .select('patient_id, appointments!inner(date, start_time)')
    .not('appointment_id', 'is', null)
    .gte('appointments.date', inicioISO)
    .lte('appointments.date', fimISO);
  if (error) throw error;
  const chaves = new Set();
  (data || []).forEach((r) => {
    chaves.add(`${r.patient_id}_${r.appointments.date}_${r.appointments.start_time}`);
  });
  return chaves;
}

// ===================== WHATSAPP BUSINESS (item 13, v13 — opcional) =======
//
// Comprovantes que a Edge Function whatsapp-webhook detectou por OCR e
// deixou 'pendente' — nunca marca pagamento como recebido sozinha, só
// sinaliza aqui pra profissional revisar. patients(nome) já vem junto pra
// não precisar de uma consulta extra por item da lista.
export async function listarComprovantesWhatsappPendentes() {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('whatsapp_comprovantes')
    .select('*, patients(nome)')
    .eq('status', 'pendente')
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return (data || []).map((c) => ({ ...c, patient_nome: c.patients?.nome ?? null }));
}

/** Confirma um comprovante: marca o pagamento mensal do paciente como
 * recebido (mesma função usada em Recebíveis) e fecha o item da fila. */
export async function confirmarComprovanteWhatsapp(comprovanteId, { patientId, ano, mes, valor }) {
  const { supabase } = require('./supabase');
  await marcarPagamentoRecebido(patientId, ano, mes, valor);
  const { error } = await supabase
    .from('whatsapp_comprovantes')
    .update({ status: 'confirmado', revisado_em: new Date().toISOString() })
    .eq('id', comprovanteId);
  if (error) throw error;
}

export async function ignorarComprovanteWhatsapp(comprovanteId) {
  const { supabase } = require('./supabase');
  const { error } = await supabase
    .from('whatsapp_comprovantes')
    .update({ status: 'ignorado', revisado_em: new Date().toISOString() })
    .eq('id', comprovanteId);
  if (error) throw error;
}

// ===================== FISCAL (config por analisante + pagamento por sessão) ====

/** Config de emissão fiscal de um paciente — usada por FiscalScreen,
 * ConfiguracaoFiscalAutomaticaScreen e pelo catch-up automático. */
export async function getConfiguracaoFiscal(patientId) {
  const { supabase } = require('./supabase');
  const { data, error } = await supabase
    .from('patients')
    .select('id, nome, email, cpf, documento_tipo, documento_numero, documento_pais, tipo_cobranca, tipo_emissao_fiscal, fiscal_frequencia_automatica, fiscal_dia_semana, fiscal_dia_mes, dia_pagamento, fiscal_ultimo_envio_semanal, fiscal_ultimo_envio_mensal')
    .eq('id', patientId)
    .single();
  if (error) throw error;
  return data;
}

/** Update parcial — só grava os campos passados em `campos`, pra não
 * arriscar apagar uma config (ex: cadência) ao mexer só no tipo de
 * emissão, ou vice-versa. */
export async function salvarConfiguracaoFiscal(patientId, campos) {
  const { supabase } = require('./supabase');
  const { error } = await supabase.from('patients').update(campos).eq('id', patientId);
  if (error) throw error;
}

export async function marcarEnvioFiscalAutomatico(patientId, cadencia, dataISO) {
  const { supabase } = require('./supabase');
  const coluna = cadencia === 'semanal' ? 'fiscal_ultimo_envio_semanal' : 'fiscal_ultimo_envio_mensal';
  const { error } = await supabase.from('patients').update({ [coluna]: dataISO }).eq('id', patientId);
  if (error) throw error;
}

/** Confirma o pagamento de uma sessão específica (cobrança "por sessão"),
 * gravando uma linha em `pagamentos` vinculada ao compromisso. */
export async function confirmarPagamentoSessao(appointmentId, patientId, dataISO, valor) {
  const { supabase } = require('./supabase');
  const [ano, mes] = dataISO.split('-').map(Number);
  const { error } = await supabase
    .from('pagamentos')
    .insert({
      appointment_id: appointmentId, patient_id: patientId,
      ano, mes: mes - 1, recebido: true,
      data_recebimento: new Date().toISOString(), valor: valor || null,
    });
  // 23505 = violação de unicidade. O índice `pagamentos_sessao_unique` já
  // impede cobrar a mesma sessão duas vezes; aqui isso deixa de virar erro
  // bruto na cara da pessoa. Um toque repetido (ou dois aparelhos abertos)
  // significa "já está pago" — que é justamente o resultado desejado.
  if (error && error.code !== '23505') throw error;
}

/** Presença de UM integrante numa ocorrência de sessão/supervisão em
 * grupo — independente do status geral do compromisso, que continua
 * sendo um só (realizado/cancelado/etc pro evento como um todo). */
export async function marcarPresencaParticipante(appointmentId, patientId, presente) {
  const { supabase } = require('./supabase');
  const { error } = await supabase
    .from('appointment_participantes')
    .update({ presente })
    .eq('appointment_id', appointmentId)
    .eq('patient_id', patientId);
  if (error) throw error;
}

// ── PUSH NOTIFICATIONS (Supabase — coluna `profiles.expo_push_token`) ──

export async function salvarPushToken(token) {
  const { supabase } = require('./supabase');
  const userId = await getUserId();
  const { error } = await supabase.from('profiles').update({ expo_push_token: token }).eq('id', userId);
  if (error) throw error;
}

