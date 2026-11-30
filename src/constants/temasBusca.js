// ─── Dicionário temático da Busca Dr.Sig ─────────────────────────────────
//
// Cada tema é uma lista de palavras e expressões. Buscar um tema é buscar
// QUALQUER uma delas. A busca já tira acento e reduz cada palavra ao
// radical, então basta uma forma: "chorar" acha chorou, chorando, choro;
// "irmão" acha irmãos. Expressão com mais de uma palavra é procurada como
// expressão ("falta de ar"). Não precisa repetir plural nem feminino
// quando o radical é o mesmo.
//
// Palavras muito comuns na fala ("quero", "acho", "disse") ficam de fora:
// um tema que acha tudo não ajuda a encontrar nada.
//
// A ordem dos grupos e dos temas é a ordem em que aparecem na tela.

export const GRUPOS_TEMAS = [
  { id: 'afetos', titulo: 'Afetos' },
  { id: 'vinculos', titulo: 'Vínculos' },
  { id: 'corpo', titulo: 'Corpo' },
  { id: 'acontecimentos', titulo: 'Acontecimentos' },
  { id: 'clinica', titulo: 'Na clínica' },
  { id: 'atencao', titulo: 'Atenção' },
];

export const TEMAS_BUSCA = [
  // ── Afetos ──
  {
    id: 'angustia', grupo: 'afetos', nome: 'Angústia e ansiedade',
    termos: ['angústia', 'angustiado', 'ansiedade', 'ansioso', 'aflição', 'aflito', 'pânico',
      'aperto no peito', 'falta de ar', 'taquicardia', 'nervoso', 'nervosismo', 'inquietação',
      'agonia', 'sufoco', 'sufocado', 'desespero'],
  },
  {
    id: 'tristeza', grupo: 'afetos', nome: 'Tristeza e depressão',
    termos: ['tristeza', 'triste', 'depressão', 'deprimido', 'chorar', 'choro', 'lágrimas',
      'desânimo', 'desanimado', 'apatia', 'melancolia', 'vazio', 'sem vontade', 'abatido',
      'desesperança', 'cansaço da vida'],
  },
  {
    id: 'medo', grupo: 'afetos', nome: 'Medo e fobias',
    termos: ['medo', 'fobia', 'pavor', 'terror', 'susto', 'assustado', 'apavorado', 'receio',
      'temor', 'amedrontado'],
  },
  {
    id: 'culpa', grupo: 'afetos', nome: 'Culpa e vergonha',
    termos: ['culpa', 'culpado', 'vergonha', 'envergonhado', 'remorso', 'arrependimento',
      'arrependido', 'humilhação', 'humilhado', 'constrangimento', 'constrangido', 'autocrítica',
      'punição', 'castigo', 'merecer'],
  },
  {
    id: 'raiva', grupo: 'afetos', nome: 'Raiva e agressividade',
    termos: ['raiva', 'ódio', 'odiar', 'briga', 'brigar', 'agressividade', 'agressivo',
      'irritação', 'irritado', 'gritar', 'grito', 'fúria', 'furioso', 'explodir', 'xingar',
      'rancor', 'ressentimento', 'vingança', 'hostilidade'],
  },
  {
    id: 'ciume', grupo: 'afetos', nome: 'Ciúme, inveja e rivalidade',
    termos: ['ciúme', 'ciumento', 'inveja', 'invejoso', 'rivalidade', 'rival', 'competição',
      'competir', 'comparação', 'comparar'],
  },
  {
    id: 'solidao', grupo: 'afetos', nome: 'Solidão e desamparo',
    termos: ['solidão', 'sozinho', 'solitário', 'isolamento', 'isolado', 'desamparo',
      'desamparado', 'abandono', 'abandonado', 'rejeição', 'rejeitado', 'excluído'],
  },
  {
    id: 'desejo', grupo: 'afetos', nome: 'Desejo e prazer',
    termos: ['desejo', 'desejar', 'prazer', 'gozo', 'satisfação', 'fantasia', 'excitação',
      'paixão', 'apaixonado', 'atração', 'tesão'],
  },

  // ── Vínculos ──
  {
    id: 'mae', grupo: 'vinculos', nome: 'Mãe',
    termos: ['mãe', 'mamãe', 'materno', 'materna', 'madrasta', 'mãezinha'],
  },
  {
    id: 'pai', grupo: 'vinculos', nome: 'Pai',
    termos: ['pai', 'papai', 'paterno', 'paterna', 'padrasto', 'paizinho'],
  },
  {
    id: 'familia', grupo: 'vinculos', nome: 'Irmãos e família',
    termos: ['irmão', 'irmã', 'família', 'familiar', 'avó', 'avô', 'tio', 'tia', 'primo',
      'prima', 'cunhado', 'cunhada', 'sogra', 'sogro', 'parentes'],
  },
  {
    id: 'filhos', grupo: 'vinculos', nome: 'Filhos e parentalidade',
    termos: ['filho', 'filha', 'filhos', 'bebê', 'criança', 'maternidade', 'paternidade',
      'criar os filhos', 'educação dos filhos', 'enteado', 'enteada'],
  },
  {
    id: 'amor', grupo: 'vinculos', nome: 'Relação amorosa',
    termos: ['namorado', 'namorada', 'namoro', 'marido', 'esposa', 'mulher dele', 'casamento',
      'casado', 'casada', 'noivo', 'noiva', 'companheiro', 'companheira', 'parceiro', 'parceira',
      'relacionamento', 'amante', 'traição', 'trair'],
  },
  {
    id: 'separacao', grupo: 'vinculos', nome: 'Separação e rompimentos',
    termos: ['separação', 'separar', 'divórcio', 'divorciar', 'término', 'terminar o namoro',
      'rompimento', 'romper', 'ex-marido', 'ex-mulher', 'ex-namorado', 'ex-namorada', 'largar',
      'foi embora'],
  },
  {
    id: 'amizade', grupo: 'vinculos', nome: 'Amizades e grupos',
    termos: ['amigo', 'amiga', 'amizade', 'colega', 'turma', 'grupo de amigos', 'festa',
      'vizinho', 'vizinha'],
  },

  // ── Corpo ──
  {
    id: 'sexualidade', grupo: 'corpo', nome: 'Sexualidade',
    termos: ['sexo', 'sexual', 'sexualidade', 'transar', 'relação sexual', 'orgasmo',
      'masturbação', 'libido', 'impotência', 'ereção', 'virgindade', 'virgem', 'homossexual',
      'bissexual', 'gay', 'lésbica', 'pornografia'],
  },
  {
    id: 'sintomas', grupo: 'corpo', nome: 'Corpo, dor e sintomas',
    termos: ['dor', 'sintoma', 'doença', 'doente', 'enxaqueca', 'dor de cabeça', 'gastrite',
      'alergia', 'tontura', 'enjoo', 'febre', 'cirurgia', 'hospital', 'médico', 'exame',
      'diagnóstico', 'psicossomático', 'coceira', 'tremor'],
  },
  {
    id: 'sono', grupo: 'corpo', nome: 'Sono e cansaço',
    termos: ['sono', 'insônia', 'dormir', 'acordar', 'madrugada', 'cansaço', 'cansado',
      'exausto', 'exaustão', 'esgotado', 'esgotamento', 'sonolência'],
  },
  {
    id: 'alimentacao', grupo: 'corpo', nome: 'Alimentação e peso',
    termos: ['comer', 'comida', 'fome', 'compulsão alimentar', 'dieta', 'regime', 'peso',
      'engordar', 'emagrecer', 'vomitar', 'vômito', 'anorexia', 'bulimia', 'magro', 'magra',
      'gordo', 'gorda'],
  },
  {
    id: 'imagem', grupo: 'corpo', nome: 'Imagem e autoestima',
    termos: ['autoestima', 'aparência', 'espelho', 'feio', 'feia', 'bonito', 'bonita', 'beleza',
      'vaidade', 'insegurança', 'inseguro', 'inferioridade', 'inferior', 'fracasso', 'fracassado',
      'incapaz'],
  },

  // ── Acontecimentos ──
  {
    id: 'luto', grupo: 'acontecimentos', nome: 'Luto e perdas',
    termos: ['luto', 'morte', 'morreu', 'morrer', 'falecimento', 'faleceu', 'falecido', 'perda',
      'perdeu', 'enterro', 'velório', 'cemitério', 'viúva', 'viúvo', 'saudade', 'aniversário de morte'],
  },
  {
    id: 'trabalho', grupo: 'acontecimentos', nome: 'Trabalho e carreira',
    termos: ['trabalho', 'trabalhar', 'emprego', 'empregado', 'desemprego', 'desempregado', 'chefe',
      'patrão', 'demissão', 'demitido', 'carreira', 'promoção', 'empresa', 'reunião', 'colegas de trabalho',
      'concurso', 'aposentadoria', 'faculdade', 'estudos'],
  },
  {
    id: 'dinheiro', grupo: 'acontecimentos', nome: 'Dinheiro',
    termos: ['dinheiro', 'salário', 'dívida', 'dívidas', 'conta para pagar', 'pagar as contas',
      'herança', 'gastar', 'gasto', 'economizar', 'falência', 'empréstimo', 'pobreza', 'riqueza'],
  },
  {
    id: 'gravidez', grupo: 'acontecimentos', nome: 'Gravidez e fertilidade',
    termos: ['gravidez', 'grávida', 'gestação', 'gestante', 'parto', 'engravidar', 'aborto',
      'fertilização', 'infertilidade', 'adoção', 'adotar', 'puerpério', 'amamentar'],
  },
  {
    id: 'mudancas', grupo: 'acontecimentos', nome: 'Mudanças e viagens',
    termos: ['mudança', 'mudar de casa', 'mudar de cidade', 'se mudou', 'viagem', 'viajar',
      'intercâmbio', 'morar fora', 'outro país', 'casa nova', 'sair de casa'],
  },
  {
    id: 'infancia', grupo: 'acontecimentos', nome: 'Infância e lembranças',
    termos: ['infância', 'quando era criança', 'quando era pequeno', 'quando era pequena',
      'lembrança', 'lembrar', 'memória', 'escola', 'adolescência', 'adolescente', 'colégio',
      'brincadeira', 'brinquedo'],
  },
  {
    id: 'religiao', grupo: 'acontecimentos', nome: 'Religião e espiritualidade',
    termos: ['deus', 'religião', 'religioso', 'igreja', 'fé', 'rezar', 'oração', 'espiritual',
      'espiritualidade', 'pecado', 'culto', 'terreiro', 'centro espírita', 'templo'],
  },

  // ── Na clínica ──
  {
    id: 'sonhos', grupo: 'clinica', nome: 'Sonhos',
    termos: ['sonho', 'sonhar', 'sonhei', 'sonhou', 'pesadelo', 'devaneio', 'sonhando'],
  },
  {
    id: 'atosfalhos', grupo: 'clinica', nome: 'Atos falhos e lapsos',
    termos: ['ato falho', 'atos falhos', 'lapso', 'lapsos', 'troca de nome', 'trocou o nome',
      'chamou pelo nome', 'sem querer', 'esquecimento', 'esqueceu', 'chiste', 'equívoco'],
  },
  {
    id: 'repeticao', grupo: 'clinica', nome: 'Repetição',
    termos: ['repetição', 'repetir', 'de novo', 'outra vez', 'novamente', 'sempre a mesma',
      'mesma coisa', 'mesmo padrão', 'padrão', 'ciclo', 'volta e meia'],
  },
  {
    id: 'transferencia', grupo: 'clinica', nome: 'Transferência e o tratamento',
    termos: ['transferência', 'contratransferência', 'analista', 'divã', 'faltou à sessão',
      'faltou a sessão', 'atrasou', 'atraso', 'interromper a análise', 'parar a análise',
      'largar a análise', 'honorários', 'férias do analista', 'resistência', 'silêncio na sessão',
      'interpretação', 'associação livre'],
  },
  {
    id: 'defesas', grupo: 'clinica', nome: 'Defesas e mecanismos',
    termos: ['negação', 'recalque', 'recalcado', 'projeção', 'idealização', 'idealizar',
      'racionalização', 'deslocamento', 'formação reativa', 'cisão', 'clivagem', 'identificação',
      'sublimação', 'regressão', 'denegação', 'forclusão'],
  },
  {
    id: 'sintoma_analitico', grupo: 'clinica', nome: 'Inibição, sintoma e angústia',
    termos: ['inibição', 'inibido', 'obsessão', 'obsessivo', 'compulsão', 'compulsivo',
      'ritual', 'histeria', 'histérico', 'fobia', 'conversão', 'paranoia', 'delírio',
      'alucinação', 'perversão', 'fetiche', 'sintoma'],
  },

  // ── Atenção ──
  {
    id: 'risco', grupo: 'atencao', nome: 'Ideação suicida e autolesão',
    termos: ['suicídio', 'suicida', 'se matar', 'me matar', 'tirar a própria vida', 'não quero mais viver',
      'vontade de morrer', 'queria morrer', 'acabar com tudo', 'autolesão', 'se cortar', 'me cortar',
      'cortes no braço', 'overdose', 'tentativa de suicídio', 'automutilação', 'pular da janela'],
  },
  {
    id: 'violencia', grupo: 'atencao', nome: 'Violência e abuso',
    termos: ['violência', 'abuso', 'abusado', 'abusada', 'abusou', 'assédio', 'assediado',
      'estupro', 'estuprada', 'agressão', 'agredido', 'agredida', 'apanhar', 'apanhava', 'bateu',
      'espancar', 'ameaça', 'ameaçou', 'trauma', 'traumático', 'violentado', 'violentada'],
  },
  {
    id: 'substancias', grupo: 'atencao', nome: 'Álcool, drogas e remédios',
    termos: ['álcool', 'alcoolismo', 'bebida', 'beber', 'bêbado', 'embriagado', 'droga', 'maconha',
      'cocaína', 'crack', 'cigarro', 'fumar', 'vício', 'viciado', 'dependência', 'abstinência',
      'ressaca', 'remédio', 'medicação', 'antidepressivo', 'calmante', 'rivotril', 'psiquiatra'],
  },
];

/** Tema pelo id — no dicionário ou entre os temas criados pela pessoa. */
export function acharTema(id, meusTemas = []) {
  return TEMAS_BUSCA.find((t) => t.id === id) || meusTemas.find((t) => t.id === id) || null;
}
