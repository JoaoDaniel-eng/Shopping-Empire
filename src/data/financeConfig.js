// ─────────────────────────────────────────────────────────────────────────────
// Configuração financeira avançada (Etapa 19): central financeira,
// histórico, relatórios, empréstimos, investimentos, reservas e saúde.
//
// Todos os números ajustáveis do sistema financeiro moram aqui. O tempo é
// tempo de jogo em minutos (1 minuto de jogo = 1 minuto real com o jogo
// aberto, o mesmo relógio da economia). Empréstimo nunca é dinheiro
// grátis: o custo total (principal + juros) é sempre maior que o valor
// recebido, e o limite nasce do desempenho real (receita/lucro por
// minuto), do nível do shopping e da reputação — nunca de um valor solto.
// ─────────────────────────────────────────────────────────────────────────────

/** Categorias do histórico de movimentações (filtro da central). */
export const FINANCE_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'receitas', label: 'Receitas das lojas' }),
  Object.freeze({ id: 'atracoes', label: 'Atrações e entretenimento' }),
  Object.freeze({ id: 'estacionamento', label: 'Estacionamento' }),
  Object.freeze({ id: 'mobilidade', label: 'Mobilidade e transporte' }),
  Object.freeze({ id: 'salarios', label: 'Salários' }),
  Object.freeze({ id: 'manutencao', label: 'Manutenção' }),
  Object.freeze({ id: 'operacional', label: 'Custos operacionais' }),
  Object.freeze({ id: 'construcao', label: 'Construções e expansão' }),
  Object.freeze({ id: 'melhorias', label: 'Melhorias' }),
  Object.freeze({ id: 'contratacoes', label: 'Contratações e treinamentos' }),
  Object.freeze({ id: 'marketing', label: 'Marketing' }),
  Object.freeze({ id: 'concorrencia', label: 'Concorrência e mercado regional' }),
  Object.freeze({ id: 'relacionamento', label: 'Clientes VIP e relacionamento' }),
  Object.freeze({ id: 'sazonal', label: 'Calendário sazonal e eventos' }),
  Object.freeze({ id: 'estoque', label: 'Estoque e abastecimento' }),
  Object.freeze({ id: 'infraestrutura', label: 'Infraestrutura e arquitetura' }),
  Object.freeze({ id: 'emprestimos', label: 'Empréstimos' }),
  Object.freeze({ id: 'parcelas', label: 'Parcelas e juros' }),
  Object.freeze({ id: 'investimentos', label: 'Investimentos' }),
  Object.freeze({ id: 'reservas', label: 'Reservas' }),
  Object.freeze({ id: 'recompensas', label: 'Recompensas e offline' }),
  Object.freeze({ id: 'outros', label: 'Outras movimentações' }),
]);

export const FINANCE_CATEGORY_IDS = new Set(FINANCE_CATEGORIES.map((c) => c.id));

export const financeCategoryLabel = (id) =>
  FINANCE_CATEGORIES.find((c) => c.id === id)?.label ?? 'Outras movimentações';

export const FINANCE_CONFIG = Object.freeze({
  // Histórico: eventos discretos guardados (os mais antigos viram totais
  // arquivados por categoria) e baldes de operação contínua por minuto de
  // jogo (os antigos viram baldes por hora; os de hora, totais arquivados).
  // Nada cresce sem limite no save.
  history: Object.freeze({
    maxEvents: 400,
    maxMinuteBuckets: 720, // 12h de jogo minuto a minuto
    maxHourBuckets: 336, // 14 dias de jogo hora a hora
    maxInvestments: 100,
    maxSettledLoans: 12, // empréstimos quitados lembrados (resumo)
  }),

  // Empréstimos: portes como fração do limite de crédito atual.
  // `interestRate` é o juros TOTAL do contrato (sobre o principal), já
  // embutido nas parcelas — mostrado antes de contratar, sem surpresa.
  // Parcela a cada `installmentEveryMinutes` minutos de jogo.
  loanTiers: Object.freeze([
    Object.freeze({
      id: 'pequeno', label: 'Empréstimo pequeno',
      limitFraction: 0.25, installments: 8, interestRate: 0.06,
      description: 'Um empurrão curto: completa o caixa para uma melhoria ou contratação.',
    }),
    Object.freeze({
      id: 'medio', label: 'Empréstimo médio',
      limitFraction: 0.55, installments: 12, interestRate: 0.10,
      description: 'Acelera uma loja nova ou uma rodada de melhorias.',
    }),
    Object.freeze({
      id: 'grande', label: 'Empréstimo grande',
      limitFraction: 0.90, installments: 16, interestRate: 0.15,
      description: 'Expansão séria: setor, andar ou várias lojas — com parcelas que pesam.',
    }),
  ]),
  installmentEveryMinutes: 15,
  // Limite de crédito: o menor entre capacidade de pagamento (lucro
  // líquido/min × minutos) e receita (bruto/min × minutos), ajustado por
  // nível e reputação. Shopping saudável (saúde alta) paga juros menores;
  // shopping em atenção/crítico paga mais e tem o limite reduzido.
  credit: Object.freeze({
    netMinutes: 180,
    grossMinutes: 120,
    baseFactor: 0.8,
    reputationDivisor: 250, // reputação 100 → +0,40
    perMallLevel: 0.03,
    mallLevelCap: 10,
    minLoanAmount: 500, // abaixo disto não vale contratar
    maxActiveLoans: 3,
    // Comprometimento: a soma das parcelas/min não pode passar desta
    // fração do lucro líquido/min (ou do bruto, se o líquido estiver
    // negativo) — é o que impede empilhar dívida impagável.
    maxInstallmentShareOfNet: 0.85,
    // Atraso: multa única + juros de mora por período, ambos com teto.
    // Sem falência: loja nenhuma fecha, saldo nunca fica negativo.
    lateFeeRate: 0.02, // 2% da parcela, uma vez por parcela atrasada
    lateInterestRatePerPeriod: 0.005, // 0,5% da parcela a cada 10 min de atraso
    lateInterestPeriodMinutes: 10,
    lateInterestCapRate: 0.10, // mora máxima: 10% da parcela
    // Depois de regularizar um atraso, novo crédito espera este tempo.
    creditCooldownAfterLateMinutes: 30,
    // Histórico bom (parcelas em dia) reduz os juros; atraso aumenta.
    onTimeDiscountPerInstallment: 0.002,
    onTimeDiscountCap: 0.03,
    latePenaltyPerInstallment: 0.01,
    latePenaltyCap: 0.05,
  }),

  // Reservas: separar dinheiro do saldo gastável, com objetivo.
  reserves: Object.freeze({
    maxReserves: 5,
    minGoal: 100,
    maxGoal: 1e12,
    suggestedGoals: Object.freeze([
      Object.freeze({ id: 'expansao', name: 'Próxima expansão', goal: 30000 }),
      Object.freeze({ id: 'emergencia', name: 'Reserva de emergência', goal: 10000 }),
      Object.freeze({ id: 'melhorias', name: 'Rodada de melhorias', goal: 15000 }),
    ]),
  }),

  // Saúde financeira: nota 0–100 a partir de margem, comprometimento com
  // parcelas, dívida × limite, cobertura de caixa e de reserva e atrasos.
  health: Object.freeze({
    excellentMin: 80,
    stableMin: 60,
    attentionMin: 40,
    // Cobertura ideal: saldo livre para X minutos de despesas; reserva
    // para Y minutos de despesas.
    cashCoverageTargetMinutes: 240,
    reserveCoverageTargetMinutes: 120,
  }),
});

export const loanTierById = (id) =>
  FINANCE_CONFIG.loanTiers.find((t) => t.id === id) ?? null;
