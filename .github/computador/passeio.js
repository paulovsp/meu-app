// Passeio automático pela versão de computador com a conta de demonstração.
// Roda no GitHub (que alcança o servidor do Dr.Sig), tira uma foto de cada
// tela e anota erros. Só lê: a conta de demonstração não grava nada.
//
//   node .github/computador/passeio.js http://localhost:8080 saida/
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const [, , ENDERECO = 'http://localhost:8080', SAIDA = 'passeio'] = process.argv;
fs.mkdirSync(SAIDA, { recursive: true });

const TELAS = [
  { modo: 'Início', itens: ['Agenda', 'Afazeres', 'Cursos'] },
  { modo: 'Clínica', itens: ['Clientes', 'Relatórios', 'Busca Dr.Sig', 'Novo registro'] },
  { modo: 'Financeiro', itens: ['Entradas', 'Saídas', 'Cobrança', 'Fiscal'] },
];

(async () => {
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage({ viewport: { width: 1366, height: 820 } });
  const erros = [];
  let telaAtual = 'inicio';
  pagina.on('crash', () => erros.push(`[${telaAtual}] A ABA TRAVOU (crash)`));
  pagina.on('framenavigated', (f) => { if (f === pagina.mainFrame()) console.log(`  (navegou para ${f.url()})`); });
  pagina.on('pageerror', (e) => erros.push(`[${telaAtual}] ERRO: ${e.message}`));
  pagina.on('console', (m) => { if (m.type() === 'error') erros.push(`[${telaAtual}] console: ${m.text().slice(0, 300)}`); });
  let n = 0;
  const foto = async (nome) => {
    n += 1;
    await pagina.screenshot({ path: path.join(SAIDA, `${String(n).padStart(2, '0')}-${nome}.png`) });
    const texto = (await pagina.innerText('body').catch(() => '')).replace(/\s+/g, ' ').slice(0, 500);
    console.log(`\n=== ${n} ${nome} (${pagina.url()}) ===\n${texto}`);
  };
  pagina.setDefaultTimeout(8000);
  const espera = (ms) => pagina.waitForTimeout(ms);
  // Fecha janelas de confirmação abertas (Esc = Cancelar/Fechar).
  const limpar = async () => {
    const camada = pagina.locator('[data-testid="alerta-web"]');
    for (let i = 0; i < 150 && (await camada.count()); i++) {
      const texto = (await camada.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
      if (i % 20 === 0) console.log(`  (fechando ${i}: ${texto})`);
      await pagina.keyboard.press('Escape');
      await espera(150);
      if (await camada.count()) {
        const fechar = camada.getByText(/^(Fechar|Cancelar|OK|Agora não|Depois|Não)$/).first();
        if (!(await fechar.count())) { erros.push(`[${telaAtual}] janela sem botão de fechar: ${texto}`); break; }
        await fechar.click().catch(() => {});
        await espera(400);
      }
    }
  };

  const entrar = async () => {
    await pagina.goto(ENDERECO, { waitUntil: 'networkidle' });
    await espera(1500);
    const concordo = pagina.getByText('Li e concordo');
    if (await concordo.count()) { await concordo.click(); await espera(1000); }
    await pagina.getByText('Conhecer o app sem criar conta').click().catch((e) => erros.push(`demo: ${e.message}`));
    await espera(7000);
    const nao = pagina.getByText('Agora não', { exact: true });
    if (await nao.count()) { await nao.first().click().catch(() => {}); await espera(800); }
  };
  await entrar();
  await foto('inicio');
  // Fecha avisos que aparecem ao entrar (janela de confirmação do app).
  for (let i = 0; i < 3; i++) {
    const ok = pagina.getByText('OK', { exact: true });
    if (await ok.count()) {
      await foto(`aviso-${i}`);
      await ok.last().click().catch((e) => erros.push(`[aviso] OK não clicável: ${e.message.split('\n')[0]}`));
      await espera(800);
    }
  }

  // O guia da demonstração (folha embaixo) — "Agora não".
  const agoraNao = pagina.getByText('Agora não', { exact: true });
  if (await agoraNao.count()) { await agoraNao.first().click().catch((e) => erros.push(`[guia] ${e.message.split('\n')[0]}`)); await espera(1000); }
  await limpar();
  await foto('inicio-livre');

  for (const grupo of TELAS) {
    telaAtual = grupo.modo;
    await limpar();
    await pagina.getByText(grupo.modo, { exact: true }).first().click().catch(() => {});
    await espera(1500);
    await foto(`modo-${grupo.modo}`);
    for (const item of grupo.itens) {
      telaAtual = item;
      if (pagina.url() === 'about:blank') {
        erros.push(`[${item}] a página ficou em branco (about:blank); entrando de novo`);
        await entrar();
        await limpar();
        await pagina.getByText(grupo.modo, { exact: true }).first().click().catch(() => {});
        await espera(1200);
      }
      await limpar();
      let alvo = pagina.getByLabel(item, { exact: false }).first();
      if (!(await alvo.count())) alvo = pagina.getByText(item, { exact: true }).first();
      if (!(await alvo.count())) { erros.push(`[${item}] botão não encontrado`); continue; }
      await alvo.click().catch((e) => erros.push(`[${item}] clique: ${e.message}`));
      await espera(4000);
      await foto(item.replace(/[^\w]+/g, '_'));
      await limpar();
      const voltar = pagina.getByLabel('Voltar').first();
      // Sem pagina.goBack(): o app não usa o histórico do navegador, e voltar
      // levava a página para about:blank.
      if (await voltar.count()) await voltar.click().catch(() => {});
      await espera(1500);
    }
  }

  // Perfil (cartão do usuário na Início) e o menu lateral.
  telaAtual = 'Perfil';
  await pagina.getByText('Início', { exact: true }).first().click().catch(() => {});
  await espera(1000);
  const usuario = pagina.getByText('Usuário', { exact: true }).first();
  if (await usuario.count()) { await usuario.click().catch(() => {}); await espera(4000); await foto('perfil'); }

  console.log('\n=== ERROS ===');
  fs.writeFileSync(path.join(SAIDA, 'erros.txt'), erros.join('\n') || 'nenhum erro');
  console.log(erros.join('\n') || 'nenhum erro');
  await navegador.close();
})();
