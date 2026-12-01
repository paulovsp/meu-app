// ─── O "servidor" do Cofre, dentro do programa ──────────────────────────
//
// O supabase-js acha que fala com https://<projeto>.supabase.co. No Cofre,
// o endereço é falso (COFRE_URL) e todo pedido para ele cai aqui, sem sair
// do computador:
//
//   /rest/v1/...       → banco local (postgrest.js)
//   /auth/v1/...       → "login" de quem destrancou o cofre
//   /functions/v1/...  → recursos que dependem da internet: respondem que,
//                        no Cofre, aquilo não existe ou é manual
//   /storage/v1/...    → fotos guardadas dentro do próprio cofre
//
// Qualquer outro endereço passa pelo porteiro (porteiro.js), que só deixa
// sair com autorização da pessoa.

import { atenderRest, lerCatalogo } from './postgrest';

export const COFRE_URL = 'http://cofre.drsig.invalid';
export const COFRE_CHAVE = 'cofre-local';

const AVISOS_DE_FUNCAO = {
  'enviar-recibo': 'No Dr.Sig Cofre nada sai pela internet, então o recibo não é enviado por e-mail. Use "Baixar PDF" e envie você mesmo, pelo seu e-mail ou WhatsApp.',
  'enviar-alerta-atraso': 'No Dr.Sig Cofre não há avisos enviados pela internet.',
  'ia-busca': 'O Dr.Sig Cofre não usa inteligência artificial: nada do que você escreve sai do seu computador. Use a Busca Dr.Sig, que funciona toda aqui dentro.',
  'cotacao-atualizar': 'No Dr.Sig Cofre a cotação não é buscada na internet. Digite o valor em reais diretamente.',
  'renovar-creditos': 'No Dr.Sig Cofre não há créditos de IA.',
  'assinatura-cancelar': 'O Dr.Sig Cofre não tem assinatura pela internet.',
  'reenviar-instrucoes-plano': 'O Dr.Sig Cofre não tem assinatura pela internet.',
  'excluir-conta': 'No Dr.Sig Cofre não existe conta na nuvem. Para apagar tudo, apague o arquivo do cofre (e as cópias de segurança).',
};

function json(status, corpo) {
  return new Response(corpo === null ? null : JSON.stringify(corpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function base64url(obj) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(obj))))
    .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * Cria o "fetch" do Cofre. `estado()` devolve { db, usuario } do cofre
 * aberto (ou null se trancado); `aoAlterar()` avisa que houve escrita.
 */
export function criarFetchDoCofre({ estado, aoAlterar, armazenarArquivo, lerArquivoGuardado }) {
  let catalogo = null;
  let catalogoDe = null;

  async function cat(db) {
    if (catalogoDe !== db) {
      catalogo = await lerCatalogo(db);
      catalogoDe = db;
    }
    return catalogo;
  }

  function sessao(usuario) {
    const agora = Math.floor(Date.now() / 1000);
    const expira = agora + 60 * 60 * 24 * 365;
    const claims = { sub: usuario.id, email: usuario.email, role: 'authenticated', aud: 'authenticated', exp: expira, iat: agora };
    const token = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url(claims)}.cofre`;
    return {
      access_token: token,
      token_type: 'bearer',
      expires_in: expira - agora,
      expires_at: expira,
      refresh_token: 'cofre-local',
      user: usuarioJson(usuario),
    };
  }

  function usuarioJson(usuario) {
    return {
      id: usuario.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: usuario.email,
      email_confirmed_at: usuario.criado_em,
      confirmed_at: usuario.criado_em,
      app_metadata: { provider: 'cofre', providers: ['cofre'] },
      user_metadata: { nome: usuario.nome },
      identities: [],
      created_at: usuario.criado_em,
      updated_at: usuario.criado_em,
      is_anonymous: false,
    };
  }

  async function atenderAuth(url, init) {
    const atual = estado();
    const caminho = url.pathname.replace(/^\/auth\/v1/, '');
    if (caminho === '/logout') return json(204, null);
    if (!atual) {
      return json(400, { code: 'cofre_trancado', error: 'cofre_trancado', error_description: 'O cofre está trancado.', msg: 'O cofre está trancado.' });
    }
    if (caminho === '/token') return json(200, sessao(atual.usuario));
    if (caminho === '/user') {
      if ((init.method || 'GET').toUpperCase() === 'PUT') {
        // Troca de e-mail/senha da "conta": no Cofre a senha é a do arquivo,
        // trocada na tela do Cofre. Aqui só confirma o usuário.
        return json(200, usuarioJson(atual.usuario));
      }
      return json(200, usuarioJson(atual.usuario));
    }
    return json(400, { error: 'nao_disponivel', msg: 'Não disponível no Dr.Sig Cofre.' });
  }

  async function atenderFuncao(url) {
    const nome = url.pathname.replace(/^\/functions\/v1\//, '');
    const aviso = AVISOS_DE_FUNCAO[nome] || 'Este recurso usa a internet e não existe no Dr.Sig Cofre.';
    return json(400, { error: aviso, cofre: true });
  }

  async function atenderStorage(url, init) {
    // /storage/v1/object/<bucket>/<caminho> (upload) e /object/public/... (leitura)
    const metodo = (init.method || 'GET').toUpperCase();
    const partes = url.pathname.replace(/^\/storage\/v1\/object\//, '').split('/');
    if (partes[0] === 'public' || partes[0] === 'authenticated' || partes[0] === 'sign') partes.shift();
    const caminho = partes.map(decodeURIComponent).join('/');
    if (metodo === 'GET') {
      const arq = lerArquivoGuardado ? await lerArquivoGuardado(caminho) : null;
      if (!arq) return json(404, { error: 'not_found', message: 'Object not found' });
      return new Response(arq.bytes, { status: 200, headers: { 'content-type': arq.tipo } });
    }
    if (armazenarArquivo) {
      const corpo = init.body;
      let bytes;
      if (corpo instanceof ArrayBuffer) bytes = new Uint8Array(corpo);
      else if (corpo && typeof corpo.arrayBuffer === 'function') bytes = new Uint8Array(await corpo.arrayBuffer());
      else if (corpo instanceof Uint8Array) bytes = corpo;
      else bytes = new TextEncoder().encode(String(corpo || ''));
      const headers = new Headers(init.headers || {});
      await armazenarArquivo(caminho, bytes, headers.get('content-type') || 'application/octet-stream');
      return json(200, { Key: caminho, Id: caminho });
    }
    return json(400, { error: 'nao_disponivel', message: 'Não disponível no Dr.Sig Cofre.' });
  }

  return async function fetchDoCofre(entrada, init = {}) {
    const endereco = typeof entrada === 'string' ? entrada : entrada.url;
    const url = new URL(endereco);
    if (url.origin !== new URL(COFRE_URL).origin) {
      throw new Error(`Endereço fora do Cofre: ${url.origin}`);
    }
    if (url.pathname.startsWith('/auth/v1')) return atenderAuth(url, init);
    if (url.pathname.startsWith('/functions/v1')) return atenderFuncao(url);
    if (url.pathname.startsWith('/storage/v1')) return atenderStorage(url, init);
    if (url.pathname.startsWith('/rest/v1')) {
      const atual = estado();
      if (!atual) return json(401, { code: 'cofre_trancado', message: 'O cofre está trancado.' });
      return atenderRest(atual.db, await cat(atual.db), url, init, aoAlterar);
    }
    return json(404, { message: 'Não encontrado' });
  };
}
