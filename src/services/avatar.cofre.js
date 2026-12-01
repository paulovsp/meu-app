// ─── Fotos do perfil — versão Dr.Sig Cofre ──────────────────────────────
// Na nuvem a foto vai para o Storage. No Cofre ela fica dentro do próprio
// arquivo trancado: é gravada no perfil como imagem embutida (data:),
// reduzida para não pesar.
import { supabase } from './supabase';

async function reduzir(uri, lado) {
  const img = await new Promise((resolver, rejeitar) => {
    const i = new window.Image();
    i.onload = () => resolver(i);
    i.onerror = () => rejeitar(new Error('Não foi possível ler a imagem.'));
    i.src = uri;
  });
  const escala = Math.min(1, lado / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * escala);
  c.height = Math.round(img.height * escala);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

async function gravar(coluna, uri, lado) {
  const { data: { session } } = await supabase.auth.getSession();
  const dataUrl = await reduzir(uri, lado);
  const { error } = await supabase.from('profiles').update({ [coluna]: dataUrl }).eq('id', session.user.id);
  if (error) throw error;
  return dataUrl;
}

export function enviarFotoPerfil(uri) {
  return gravar('avatar_url', uri, 320);
}

export function enviarFotoCapa(uri) {
  return gravar('capa_url', uri, 1200);
}
