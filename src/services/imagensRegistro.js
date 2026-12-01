// Imagem guardada como registro (Novo registro > Outros > Guardar imagem).
//
// O arquivo fica no bucket PRIVADO `registros` do Supabase, no caminho
// "<user_id>/<patient_id>/<nome>.jpg" (políticas na migração 0118: cada
// analista só lê e escreve o que é seu). O registro em public.records
// guarda só esse caminho em `file_uri`, com type = 'image'.
//
// Para mostrar, o app pede um link assinado que vale por uma hora — nunca
// há um endereço público para a foto.
import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { supabase } from './supabase';

const BUCKET = 'registros';
const LADO_MAXIMO = 2400; // nítido para ler um papel fotografado, sem pesar
const VALIDADE_LINK = 60 * 60; // 1 hora

/** O `file_uri` é um arquivo guardado no bucket (e não um endereço antigo
 * do aparelho, http, etc.)? Registros antigos podem ter outras coisas ali. */
export function ehImagemGuardada(fileUri) {
  return !!fileUri && !/^[a-z][a-z0-9+.-]*:/i.test(fileUri);
}

/** Registro que é uma imagem guardada. */
export function ehRegistroDeImagem(record) {
  return record?.type === 'image' && ehImagemGuardada(record?.file_uri);
}

// Diminui fotos muito grandes (as câmeras de hoje tiram 4000+ px) e grava
// tudo em JPEG — fica leve para enviar e abrir, sem perder a leitura.
async function prepararImagem({ uri, width, height }) {
  const maior = Math.max(width || 0, height || 0);
  const acoes = [];
  if (maior > LADO_MAXIMO) {
    acoes.push({ resize: (width || 0) >= (height || 0) ? { width: LADO_MAXIMO } : { height: LADO_MAXIMO } });
  }
  const r = await ImageManipulator.manipulateAsync(uri, acoes, {
    compress: 0.82,
    format: ImageManipulator.SaveFormat.JPEG,
  });
  return r.uri;
}

async function lerBytes(uri) {
  if (Platform.OS === 'web') {
    const resposta = await fetch(uri);
    return resposta.arrayBuffer();
  }
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
  return decode(base64);
}

function nomeNovo() {
  const aleatorio = Math.random().toString(36).slice(2, 10);
  return `${Date.now()}-${aleatorio}.jpg`;
}

/** Envia a imagem escolhida (asset do expo-image-picker: { uri, width,
 * height }) e devolve o caminho guardado, para ir em records.file_uri. */
export async function enviarImagemRegistro(patientId, asset) {
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session?.user?.id;
  if (!userId) throw new Error('Sessão expirada. Entre de novo para guardar a imagem.');

  const uriPronta = await prepararImagem(asset);
  const bytes = await lerBytes(uriPronta);
  const caminho = `${userId}/${patientId}/${nomeNovo()}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(caminho, bytes, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return caminho;
}

/** Link temporário (1 hora) para mostrar a imagem. */
export async function linkDaImagem(caminho) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, VALIDADE_LINK);
  if (error) throw error;
  return data.signedUrl;
}

/** Apaga a imagem guardada. Falha aqui não deve travar quem chamou (o
 * registro já foi apagado ou trocado); o erro só vai para o console. */
export async function apagarImagemRegistro(caminho) {
  if (!ehImagemGuardada(caminho)) return;
  try {
    const { error } = await supabase.storage.from(BUCKET).remove([caminho]);
    if (error) throw error;
  } catch (e) {
    console.warn('[apagarImagemRegistro]', e?.message || e);
  }
}

/** Apaga todas as imagens de um cliente (antes de excluir o cliente). */
export async function apagarImagensDoPaciente(patientId) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId || !patientId) return;
    const pasta = `${userId}/${patientId}`;
    // Teto de voltas: se a remoção for recusada sem erro, não roda para sempre.
    for (let volta = 0; volta < 50; volta += 1) {
      const { data, error } = await supabase.storage.from(BUCKET).list(pasta, { limit: 100 });
      if (error) throw error;
      const caminhos = (data || []).filter((a) => a.id).map((a) => `${pasta}/${a.name}`);
      if (!caminhos.length) return;
      const { error: erroRemover } = await supabase.storage.from(BUCKET).remove(caminhos);
      if (erroRemover) throw erroRemover;
      if (caminhos.length < 100) return;
    }
  } catch (e) {
    console.warn('[apagarImagensDoPaciente]', e?.message || e);
  }
}

/** Celular: baixa a imagem para um arquivo temporário, para compartilhar
 * ou salvar no aparelho (Sharing precisa de um arquivo local). */
export async function baixarImagemParaCompartilhar(caminho, titulo) {
  const url = await linkDaImagem(caminho);
  const base = (titulo || 'imagem').replace(/[\\/:*?"<>|#%]/g, '').trim().slice(0, 60) || 'imagem';
  const destino = `${FileSystem.cacheDirectory}${base}.jpg`;
  const r = await FileSystem.downloadAsync(url, destino);
  return r.uri;
}
