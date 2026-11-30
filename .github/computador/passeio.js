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

// Itens do menu lateral (versão de computador), na ordem em que aparecem.
const MENU = [
  'Agenda', 'Afazeres', 'Clientes', 'Novo registro', 'Relatórios', 'Busca Dr.Sig',
  'Entradas', 'Saídas', 'Cobrança', 'Fiscal', 'Meu perfil',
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

  const menu = pagina.locator('[aria-label="Menu principal"]');
  for (const item of MENU) {
    telaAtual = item;
    await limpar();
    let alvo = menu.getByLabel(item, { exact: false }).first();
    if (!(await alvo.count())) alvo = menu.getByText(item, { exact: true }).first();
    if (!(await alvo.count())) { erros.push(`[${item}] item do menu não encontrado`); continue; }
    await alvo.click().catch((e) => erros.push(`[${item}] clique: ${e.message.split('\n')[0]}`));
    await espera(item === 'Entradas' ? 12000 : 4000);
    await foto(item.replace(/[^\w]+/g, '_'));
    await limpar();
    if (item === 'Clientes') {
      // Escolhe o terceiro nome da lista: a ficha tem que trocar ao lado.
      const nomes = pagina.locator('[aria-label="Buscar cliente"]');
      if (!(await nomes.count())) erros.push('[Clientes] campo de busca não apareceu');
      const terceiro = pagina.getByText('Carl Jung', { exact: true }).first();
      if (await terceiro.count()) {
        await terceiro.click().catch(() => {});
        await espera(3000);
        await foto('Clientes_outro');
      }
    }
    if (item === 'Agenda') {
      const diario = pagina.getByText('Diário', { exact: true }).first();
      if (await diario.count()) { await diario.click().catch(() => {}); await espera(2500); await foto('Agenda_dia'); }
      const semanal = pagina.getByText('Semanal', { exact: true }).first();
      if (await semanal.count()) { await semanal.click().catch(() => {}); await espera(1500); }
    }
  }

  // Telas internas: abre pelo menu, clica no botão e fotografa; depois usa
  // o "Voltar" da barra de cima (que também é conferido).
  const INTERNAS = [
    ['Agenda', '+ Novo Horário', 'Agenda_novo_horario'],
    ['Agenda', 'Férias', 'Agenda_ferias'],
    ['Clientes', 'Editar ficha', 'Clientes_editar'],
    ['Clientes', 'Férias', 'Clientes_ferias'],
    ['Cobrança', 'Texto do lembrete', 'Cobranca_lembrete'],
    ['Fiscal', /^Ligado · /, 'Fiscal_automatico'],
    ['Meu perfil', 'Sessões sem relatos', 'Perfil_sessoes'],
    ['Meu perfil', /^(Editar|Desenhar) rubrica$/, 'Perfil_rubrica'],
    ['Meu perfil', 'Meu currículo de cursos', 'Perfil_cursos'],
    ['Meu perfil', 'Apps conectados', 'Perfil_apps'],
    ['Saídas', 'Nova despesa', 'Saidas_nova'],
    ['Novo registro', 'Anna O.', 'Registro_escolhido'],
    ['Relatórios', 'Anna O.', 'Relatorios_escolhido'],
  ];
  for (const [item, botao, nome] of INTERNAS) {
    telaAtual = nome;
    await limpar();
    let alvo = menu.getByLabel(item, { exact: false }).first();
    if (!(await alvo.count())) alvo = menu.getByText(item, { exact: true }).first();
    await alvo.click().catch((e) => erros.push(`[${nome}] menu: ${e.message.split('\n')[0]}`));
    await espera(3500);
    await limpar();
    const b = (typeof botao === 'string' ? pagina.getByText(botao, { exact: true }) : pagina.getByText(botao)).last();
    if (!(await b.count())) { erros.push(`[${nome}] botão "${botao}" não encontrado`); continue; }
    await b.click().catch((e) => erros.push(`[${nome}] clique: ${e.message.split('\n')[0]}`));
    await espera(3500);
    await foto(nome);
    await limpar();
  }
  // Busca: digita uma palavra e procura; depois a aba de temas.
  telaAtual = 'Busca_resultado';
  await limpar();
  await menu.getByText('Busca Dr.Sig', { exact: true }).first().click().catch(() => {});
  await espera(3500);
  const campoBusca = pagina.getByPlaceholder('Palavra, "expressão", tema...').first();
  if (await campoBusca.count()) {
    await campoBusca.fill('sonho');
    await campoBusca.press('Enter');
    await espera(4000);
    await foto('Busca_resultado');
    const temas = pagina.getByText('Temas', { exact: true }).first();
    if (await temas.count()) { await temas.click().catch(() => {}); await espera(3000); await foto('Busca_temas'); }
  } else erros.push('[Busca] campo de busca não encontrado');

  // O Voltar da barra de cima leva de volta à tela anterior.
  telaAtual = 'Voltar';
  const voltar = pagina.getByText('Voltar', { exact: true }).first();
  if (await voltar.count()) { await voltar.click().catch(() => {}); await espera(2500); await foto('depois_do_voltar'); }
  else erros.push('[Voltar] botão Voltar não encontrado');

  // De volta à Início: a lista de sessões a confirmar responde ali mesmo.
  telaAtual = 'Início';
  await menu.getByLabel('Início').first().click().catch(() => {});
  await espera(3000);
  await foto('inicio-de-novo');
  const naoFoi = pagina.getByText('Não foi realizada', { exact: true }).first();
  if (await naoFoi.count()) {
    await naoFoi.click().catch(() => {});
    await espera(1000);
    await foto('inicio-nao-foi-realizada');
    await limpar();
  } else {
    erros.push('[Início] nenhuma sessão a confirmar na lista');
  }

  // Uma janela mais estreita (notebook pequeno).
  await pagina.setViewportSize({ width: 1024, height: 700 });
  await espera(1500);
  await foto('inicio-1024');

  // As telas antes de entrar (sem conta): entrada e cadastro.
  telaAtual = 'Entrada';
  const fora = await navegador.newPage({ viewport: { width: 1366, height: 820 } });
  fora.on('pageerror', (e) => erros.push(`[Entrada] ERRO: ${e.message}`));
  await fora.goto(ENDERECO, { waitUntil: 'networkidle' });
  await fora.waitForTimeout(2500);
  const concordo2 = fora.getByText('Li e concordo');
  if (await concordo2.count()) { await concordo2.click(); await fora.waitForTimeout(1000); }
  n += 1; await fora.screenshot({ path: path.join(SAIDA, `${String(n).padStart(2, '0')}-entrada.png`) });
  const criar = fora.getByText(/Criar (uma )?conta|Cadastre-se|Cadastrar/).first();
  if (await criar.count()) {
    await criar.click().catch(() => {});
    await fora.waitForTimeout(2500);
    n += 1; await fora.screenshot({ path: path.join(SAIDA, `${String(n).padStart(2, '0')}-cadastro.png`) });
  } else erros.push('[Entrada] botão de criar conta não encontrado');

  console.log('\n=== ERROS ===');
  fs.writeFileSync(path.join(SAIDA, 'erros.txt'), erros.join('\n') || 'nenhum erro');
  console.log(erros.join('\n') || 'nenhum erro');
  await navegador.close();
})();
