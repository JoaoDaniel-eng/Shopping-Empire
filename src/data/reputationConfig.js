// ─────────────────────────────────────────────────────────────────────────────
// Reputação, satisfação e popularidade (Prompt 09) — parâmetros centralizados.
//
// A reputação do shopping é uma pontuação 0–100 calculada de fatores reais
// do empreendimento (ver src/systems/reputation.js). Cada fator tem um teto
// de pontos e a soma dos tetos é 100: nenhum indicador sozinho domina a
// pontuação. A pontuação exibida persegue a pontuação-alvo gradualmente
// (suavização), então construir/melhorar faz a reputação subir ao longo de
// minutos de jogo — sem salto instantâneo, sem oscilação a cada ação e sem
// exigir ficar conectado para "recuperar" reputação.
//
// Categorias (limiar = pontuação mínima): shopping novo nasce "Local"
// (alvo ≈ 23 com só o Café Aurora), praça cheia vira "Popular" (≈ 40),
// meio de jogo fica perto de "Reconhecido" (≈ 52) e só um complexo
// desenvolvido se aproxima de "Referência comercial" (90+).
// ─────────────────────────────────────────────────────────────────────────────

export const REPUTATION_CONFIG = Object.freeze({
  // Suavização: constante de tempo (segundos de jogo aberto) para a
  // pontuação exibida perseguir o alvo. Subir é mais rápido que cair —
  // queda de reputação é lenta e nunca punitiva.
  smoothing: Object.freeze({
    riseTauSeconds: 240,
    fallTauSeconds: 900,
    // Teto de tempo contado por sincronização: aba em segundo plano por
    // horas não faz a reputação "teleportar" ao voltar.
    maxStepSeconds: 1800,
  }),

  // Fatores da pontuação-alvo (tetos somam 100).
  factors: Object.freeze({
    // Presença: shopping aberto e funcionando já é conhecido no bairro.
    presence: Object.freeze({ max: 8 }),
    // Quantidade de lojas (raiz quadrada: as primeiras pesam mais) +
    // variedade de categorias.
    variety: Object.freeze({ max: 18, storesMax: 10, categoriesMax: 8, maxStores: 15, maxCategories: 6 }),
    // Nível médio dos estabelecimentos (1–10).
    storeLevel: Object.freeze({ max: 14 }),
    // Qualidade do atendimento: equipe completa, gerente, supervisor e
    // nível médio da equipe (com piso para a equipe base).
    // Pesos pensados para a realidade do jogo: só há 4 gerentes nomeados,
    // então supervisão presente e equipe treinada pesam mais que o gerente
    // (equipe completa/automatizada exige as 5 funções, com gerente).
    service: Object.freeze({
      max: 14, floor: 0.3,
      completeWeight: 0.25, managerWeight: 0.2, supervisorWeight: 0.35, staffLevelWeight: 0.2,
    }),
    // Capacidade de atendimento vs. demanda: fração dos visitantes que
    // chega a ser atendida (o resto é fila/espera).
    capacity: Object.freeze({ max: 12, ratioFloor: 0.35 }),
    // Infraestrutura: setores desbloqueados (pracinhas, estacionamentos,
    // entradas) + nível geral do shopping.
    infrastructure: Object.freeze({ max: 12, sectorsMax: 6, mallLevelMax: 3, parkingMax: 3, maxSectors: 5, maxMallLevel: 10 }), // Etapa 12: 3 dos 12 pontos são do estacionamento/infraestrutura
    // Organização: lojas no setor certo (bônus de setor) + supervisão
    // presente nas equipes. Praça mista sem setores vale um meio-termo.
    organization: Object.freeze({
      max: 8, sectorMax: 5, supervisionMax: 3, neutralSectorScore: 0.4,
    }),
    // Satisfação dos visitantes (indicador próprio, abaixo).
    satisfaction: Object.freeze({ max: 14, floor: 35, span: 60 }),
  }),

  // Satisfação dos visitantes 0–100: média ponderada de componentes reais.
  visitorSatisfaction: Object.freeze({
    weights: Object.freeze({
      wait: 0.25, // tempo de espera (fila vs. capacidade)
      quality: 0.35, // qualidade percebida nas lojas (satisfação por loja)
      variety: 0.12, // variedade de categorias
      availability: 0.08, // lojas com capacidade ociosa (sem lotação)
      organization: 0.1, // organização dos setores/caminhos
      infrastructure: 0.1, // infraestrutura do complexo
    }),
  }),

  // Avaliação individual de cada loja 0–100 (estrelas = avaliação / 20).
  storeRating: Object.freeze({
    base: 38,
    levelMax: 18,
    serviceMax: 16,
    serviceFloor: 0.3, // equipe base presente já conta
    queueMax: 14,
    queueRatioFloor: 0.3,
    productivityMax: 6,
    specialsMax: 4,
    sectorBonus: 4,
    // Marcos de avaliação que geram aviso (primeira vez por loja).
    milestones: Object.freeze([80, 90]),
  }),

  // Popularidade 0–100 e seu efeito no fluxo potencial de visitantes:
  // fator = 1 + (popularidade − referência) × peso. A referência deixa o
  // início aproximadamente neutro; um complexo desenvolvido atrai ~+35%.
  popularity: Object.freeze({
    reputationWeight: 0.55,
    storesMax: 18,
    categoriesMax: 12,
    expansionsMax: 10,
    mallLevelMax: 5,
    trafficReference: 18,
    trafficWeight: 0.0045,
    milestones: Object.freeze([25, 50, 75, 90]),
  }),

  // Marcos de satisfação dos visitantes que geram aviso discreto.
  satisfactionMilestones: Object.freeze([70, 80, 90]),
});

/**
 * Categorias de reputação do Joao, com limiar, benefício de atração
 * (via popularidade — o efeito real está no fluxo) e a decoração especial
 * que aparece de verdade no mapa ao alcançar a categoria. Nenhuma
 * categoria trava lojas/expansões que já têm requisito próprio:
 * reputação soma atração, decoração e conquistas.
 */
export const REPUTATION_CATEGORIES = Object.freeze([
  Object.freeze({
    id: 'desconhecido', label: 'Desconhecido', min: 0, decor: null,
    blurb: 'Quase ninguém conhece o shopping ainda.',
  }),
  Object.freeze({
    id: 'local', label: 'Local', min: 15,
    decor: Object.freeze({
      id: 'bandeiras-da-praca', label: 'Bandeiras da Praça',
      description: 'Mastros com bandeiras coloridas nos cantos da praça central.',
    }),
    blurb: 'O bairro já conhece e frequenta o shopping.',
  }),
  Object.freeze({
    id: 'popular', label: 'Popular', min: 35,
    decor: Object.freeze({
      id: 'iluminacao-festiva', label: 'Iluminação Festiva',
      description: 'Cordões de luzinhas sobre o caminho principal, da entrada à praça.',
    }),
    blurb: 'Gente de fora do bairro começa a aparecer.',
  }),
  Object.freeze({
    id: 'reconhecido', label: 'Reconhecido', min: 55,
    decor: Object.freeze({
      id: 'fonte-dourada', label: 'Fonte Dourada',
      description: 'Anel e esferas douradas ao redor da fonte da praça central.',
    }),
    blurb: 'O shopping virou referência na região.',
  }),
  Object.freeze({
    id: 'prestigiado', label: 'Prestigiado', min: 72,
    decor: Object.freeze({
      id: 'arco-festivo', label: 'Arco Festivo da Entrada',
      description: 'Arco decorado com bandeirolas sobre a entrada principal.',
    }),
    blurb: 'Nome forte: visitantes vêm de longe para conhecer.',
  }),
  Object.freeze({
    id: 'referencia', label: 'Referência comercial', min: 88,
    decor: Object.freeze({
      id: 'monumento-estrela', label: 'Monumento Estrela',
      description: 'Estrela dourada sobre pedestal na praça, marco do complexo.',
    }),
    blurb: 'O shopping é a referência comercial da cidade.',
  }),
]);

export const REPUTATION_DECOR_IDS = Object.freeze(
  REPUTATION_CATEGORIES.filter((c) => c.decor).map((c) => c.decor.id),
);

export const reputationCategoryById = (id) =>
  REPUTATION_CATEGORIES.find((c) => c.id === id) ?? null;
