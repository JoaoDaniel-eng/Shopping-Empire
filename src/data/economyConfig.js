// ─────────────────────────────────────────────────────────────────────────────
// Configuração econômica centralizada (Prompt 03).
//
// TODOS os valores ajustáveis da economia moram aqui — nada de número
// econômico solto na UI ou nos sistemas. Para rebalancear o jogo, mexa
// neste arquivo (e nos campos por loja em src/data/catalog.js: ticket médio,
// atratividade, equipe base e capacidade).
//
// Modelo em linguagem simples (detalhes em src/systems/economy.js):
// - Um fluxo de clientes/min entra no shopping e é dividido entre as lojas
//   pela atratividade de cada uma; cada loja atende até o menor limite entre
//   clientes que chegaram, capacidade física e capacidade da equipe.
// - Vendas = clientes atendidos × ticket médio × produtividade × melhorias.
// - Aluguel = fração do valor comercial da loja por minuto (receita do
//   shopping, complementar às vendas).
// - Despesas = salários da equipe + manutenção (% do valor da loja) +
//   custos operacionais do shopping divididos entre as lojas.
// - Lucro líquido/min = vendas + aluguel − despesas. Calibrado para ser
//   positivo desde o Café Aurora sozinho e crescer sem inflação exagerada.
// ─────────────────────────────────────────────────────────────────────────────

export const ECONOMY_CONFIG = Object.freeze({
  // Fluxo de clientes que entra no shopping por minuto.
  footTraffic: Object.freeze({
    basePerMin: 9, // movimento base da praça
    perStorePerMin: 4.2, // cada loja aberta atrai mais gente
    perExtraCategoryPerMin: 2.5, // variedade de categorias atrai mais
    perMallLevelPerMin: 3, // por nível do shopping acima do 1
  }),

  // Por categoria: ritmo de atendimento, salário e aluguel.
  // - turnoverPerMin: fração da capacidade (clientes simultâneos) que a loja
  //   consegue atender por minuto (capacidade física de atendimento).
  // - customersPerEmployeePerMin: clientes que um funcionário atende/min.
  // - salaryPerEmployeePerMin: salário de um funcionário, em R$/min.
  // - rentRatePerMin: aluguel como fração do custo da loja, por minuto.
  categories: Object.freeze({
    alimentacao: Object.freeze({
      turnoverPerMin: 0.25, customersPerEmployeePerMin: 2.6,
      salaryPerEmployeePerMin: 4.5, rentRatePerMin: 0.0017,
    }),
    moda: Object.freeze({
      turnoverPerMin: 0.22, customersPerEmployeePerMin: 1.7,
      salaryPerEmployeePerMin: 5.2, rentRatePerMin: 0.002,
    }),
    tecnologia: Object.freeze({
      turnoverPerMin: 0.18, customersPerEmployeePerMin: 1.3,
      salaryPerEmployeePerMin: 6.4, rentRatePerMin: 0.0023,
    }),
    beleza: Object.freeze({
      turnoverPerMin: 0.25, customersPerEmployeePerMin: 1.9,
      salaryPerEmployeePerMin: 5.2, rentRatePerMin: 0.0021,
    }),
    lazer: Object.freeze({
      turnoverPerMin: 0.16, customersPerEmployeePerMin: 1.5,
      salaryPerEmployeePerMin: 5.8, rentRatePerMin: 0.0022,
    }),
    servicos: Object.freeze({
      turnoverPerMin: 0.2, customersPerEmployeePerMin: 1.6,
      salaryPerEmployeePerMin: 6.0, rentRatePerMin: 0.0024,
    }),
    // Etapa 18: identidade econômica das novas categorias — Casa & Mercado
    // gira volume com ticket médio; Saúde & Bem-estar atende devagar, com
    // equipe cara e aluguel valorizado (confiança/clínica).
    casa: Object.freeze({
      turnoverPerMin: 0.21, customersPerEmployeePerMin: 1.5,
      salaryPerEmployeePerMin: 5.4, rentRatePerMin: 0.0021,
    }),
    saude: Object.freeze({
      turnoverPerMin: 0.22, customersPerEmployeePerMin: 1.6,
      salaryPerEmployeePerMin: 6.2, rentRatePerMin: 0.0023,
    }),
  }),

  // Produtividade conforme a equipe em relação à equipe base da loja:
  // equipe completa = 1,0; metade da equipe ≈ 0,83; equipe dobrada = teto.
  productivity: Object.freeze({
    floor: 0.65, // produtividade mínima (loja quase sem equipe)
    slope: 0.35, // ganho por unidade de (funcionários / equipe base)
    cap: 1.2, // teto mesmo com equipe sobrando
  }),

  // O efeito do nível da loja e das melhorias especiais (Prompt 06) mora em
  // src/data/upgradesConfig.js (perfil por categoria) e é aplicado por
  // storeUpgradeEffects() em src/systems/upgrades.js.

  // Despesas do shopping (além dos salários, que são por loja).
  expenses: Object.freeze({
    maintenanceRatePerMin: 0.00055, // manutenção: fração do custo da loja/min
    operationalBasePerMin: 5, // administração/limpeza/energia do shopping
    operationalPerStorePerMin: 1.5, // custo operacional extra por loja aberta
  }),

  // Feedback visual de recompensa: a cada ciclo, cada loja mostra o lucro
  // líquido que ela realmente gerou no período (escalonado entre lojas).
  rewards: Object.freeze({
    payoutIntervalMs: 8000, // ciclo de pagamento visual por loja
    payoutStaggerMs: 1700, // defasagem entre lojas para não poluir a tela
    minPayoutToShow: 1, // só mostra "+R$ X" a partir de R$ 1 acumulado
  }),

  // Ganhos offline (Prompt 10): o shopping continua faturando com o jogador
  // ausente, a partir do retrato econômico real (vendas + aluguel −
  // despesas), mas com eficiência menor que administrar presente e teto de
  // acumulação. Duas trilhas compráveis com dinheiro do jogo: tempo máximo
  // (2h → 4h → 6h → 8h → 12h → 24h) e eficiência operacional (+4 pontos
  // percentuais por nível). Equipe completa/automatizada e gerente rendem
  // mais na ausência; loja sem funcionário continua funcionando, pior.
  offline: Object.freeze({
    enabled: true,
    // Ausência menor que isto é creditada em silêncio (sem painel);
    // menor que silentMinMs nem credita (recarregamento rápido).
    panelMinMs: 5 * 60 * 1000,
    silentMinMs: 30 * 1000,
    // Aba em segundo plano por até este tempo conta como jogo aberto
    // (troca rápida de aba não é punida); acima disso, vale a regra offline.
    backgroundGraceMs: 2 * 60 * 1000,
    // Ausência absurda (relógio adulterado) é limitada a um ano para
    // exibição; o ganho em si já é limitado pelo teto de acumulação.
    maxAbsenceMs: 365 * 24 * 3600000,
    baseEfficiency: 0.5, // eficiência base na ausência (presente = 100%)
    efficiencyFloor: 0.25, // nunca abaixo disto, mesmo sem equipe
    efficiencyCap: 0.85, // teto absoluto: ausência nunca rende como presença
    unstaffedPenalty: 0.2, // loja sem nenhum funcionário: −20 pontos
    staffedBonus: 0.05, // equipe na base da loja: +5 pontos (proporcional)
    automationBonus: 0.1, // equipe completa/automatizada: +10 pontos
    managerBonus: 0.05, // gerente na loja: +5 pontos…
    managerLevelBonus: 0.01, // …+1 ponto por nível do gerente acima do 1…
    managerLevelBonusCap: 0.03, // …até +3 pontos extras
    // Trilha do teto de acumulação: nível 0 = 2h; cada compra sobe um nível.
    capHoursByLevel: Object.freeze([2, 4, 6, 8, 12, 24]),
    capUpgradeCosts: Object.freeze([5000, 12000, 25000, 55000, 120000]),
    // Trilha da eficiência operacional: +4 pontos percentuais por nível.
    efficiencyBonusPerLevel: 0.04,
    efficiencyUpgradeCosts: Object.freeze([4000, 10000, 22000, 45000, 90000]),
  }),

  // Formatação de valores grandes na HUD: 1.000 = "1 mil" etc.
  formatting: Object.freeze({
    units: Object.freeze([
      Object.freeze({ limit: 1e12, suffix: 'tri' }),
      Object.freeze({ limit: 1e9, suffix: 'bi' }),
      Object.freeze({ limit: 1e6, suffix: 'mi' }),
      Object.freeze({ limit: 1e3, suffix: 'mil' }),
    ]),
  }),
});
