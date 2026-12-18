// ─────────────────────────────────────────────────────────────────────────────
// Administração, departamentos e gestão automatizada (Etapa 15).
//
// Parâmetros centralizados dos oito departamentos do shopping inteiro.
// Eles NÃO substituem as equipes e os gerentes nomeados de cada loja
// (Prompt 05): aqui ficam segurança, limpeza/manutenção, atendimento,
// marketing, financeiro, RH, operações e a administração geral.
//
// Calibração inicial: os três departamentos básicos nascem com uma pessoa
// cada e custam, somados, cerca de R$ 8–9/min (salários + operação), perto
// de 12% da receita bruta do Café Aurora sozinho e uma fração cada vez
// menor conforme o shopping cresce. Departamentos posteriores só nascem
// quando nível/reputação/tamanho sustentam a estrutura; ao desbloquear,
// recebem uma equipe mínima proporcional à demanda daquele momento (a
// estrutura que já operava implicitamente), sem custo retroativo.
// ─────────────────────────────────────────────────────────────────────────────

export const ADMINISTRATION_CONFIG = Object.freeze({
  maxManagerLevel: 5,
  maxUpgradeLevel: 3,
  maxProblems: 3,
  problemEfficiencyThreshold: 58,
  problemGraceMs: 90 * 1000,
  problemCooldownMs: 10 * 60 * 1000,
  problemEfficiencyPenalty: 6,
  automationCycleMs: 60 * 1000,
  automationUnlockMallLevel: 3,
  automationMaxBudget: 50000,
  automationMaxHiresPerCycle: 5,
  // Efeitos normalizados por (eficiência − 62) / 38, limitados a −1..1.
  // Os tetos abaixo impedem combinações exageradas entre departamentos.
  effects: Object.freeze({
    neutralEfficiency: 62,
    cleaningSatisfactionCap: 5,
    securitySatisfactionCap: 2,
    customerSatisfactionCap: 4,
    generalSatisfactionCap: 1,
    totalSatisfactionCap: 8,
    securityReputationCap: 2.5,
    marketingPopularityCap: 6,
    operationsSalesCap: 0.05,
    maintenanceExpenseCap: 0.10,
    financeExpenseCap: 0.08,
    combinedExpenseFactorMin: 0.84,
    combinedExpenseFactorMax: 1.14,
    hrCapacityCap: 0.06,
    hrHireDiscountCap: 0.18,
    coordinationEfficiencyCap: 4,
    offlineEfficiencyCap: 0.03,
  }),
});

const role = (id, label, plural, description, hireCost, salaryPerMin, capacity, qualification) => Object.freeze({
  id, label, plural, description, hireCost, salaryPerMin, capacity, qualification,
});

const upgrade = (
  id, name, description, baseCost, capacityBonusPerLevel,
  vacancyPerLevel = 1, problemReductionPerLevel = 0.06, operatingPerLevel = 0.18,
) => Object.freeze({
  id, name, description, baseCost, costGrowth: 1.85,
  capacityBonusPerLevel, vacancyPerLevel, problemReductionPerLevel,
  operatingPerLevel,
});

export const DEPARTMENTS = Object.freeze([
  Object.freeze({
    id: 'administracao', name: 'Administração geral', shortName: 'Administração',
    icon: 'admin', color: '#2e7d7b', accent: '#bfe8d8',
    blurb: 'Coordena os departamentos, organiza rotinas e libera a automação administrativa.',
    functionLabel: 'Coordenação dos demais departamentos e automação',
    unlock: Object.freeze({ mallLevel: 1, reputation: 0, stores: 1, sectors: 0 }),
    demand: Object.freeze({ base: 1.05, perStore: 0.26, perSector: 0.55, perFloor: 1.15, perAttraction: 0.12, perCategory: 0.08, perStoreEmployee: 0.012 }),
    operating: Object.freeze({ base: 0.18, perEmployee: 0.05 }),
    vacancyBase: 4,
    roles: Object.freeze([
      role('assistente-administrativo', 'Assistente administrativo', 'Assistentes administrativos', 'Organiza escalas, documentos e rotinas do shopping.', 320, 1.8, 1, 0.55),
      role('analista-administrativo', 'Analista administrativo', 'Analistas administrativos', 'Acompanha indicadores e resolve gargalos entre áreas.', 650, 3.6, 1.65, 0.78),
      role('coordenador-administrativo', 'Coordenador administrativo', 'Coordenadores administrativos', 'Coordena turnos e prioridades dos departamentos.', 1150, 5.4, 2.55, 0.95),
    ]),
    upgrades: Object.freeze([
      upgrade('central-integrada', 'Central integrada', 'Painéis e comunicação única entre departamentos.', 1800, 0.07, 1, 0.08, 0.22),
      upgrade('treinamento-gestao', 'Treinamento de gestão', 'Capacitação contínua para coordenadores e analistas.', 2400, 0.06, 1, 0.05, 0.14),
      upgrade('automacao-administrativa', 'Automação administrativa', 'Rotinas automáticas de contratação, reposição e recomendações.', 3600, 0.05, 2, 0.07, 0.28),
    ]),
    problem: Object.freeze({
      id: 'sobrecarga-administrativa', title: 'Equipe administrativa sobrecarregada',
      cause: 'A demanda de coordenação cresceu mais rápido que a capacidade da administração.',
      solution: 'Contrate apoio, evolua o gestor ou compre uma melhoria de gestão.',
    }),
    indicators: Object.freeze(['Coordenação', 'Automação', 'Problemas evitados']),
  }),
  Object.freeze({
    id: 'seguranca', name: 'Segurança', shortName: 'Segurança',
    icon: 'shield', color: '#2f3a56', accent: '#b9c7ea',
    blurb: 'Patrulha o complexo, orienta visitantes e reduz ocorrências.',
    functionLabel: 'Reputação, sensação de segurança e menos ocorrências',
    unlock: Object.freeze({ mallLevel: 1, reputation: 0, stores: 1, sectors: 0 }),
    demand: Object.freeze({ base: 1.15, perStore: 0.32, perSector: 0.72, perFloor: 1.35, perAttraction: 0.24, perCategory: 0.04, perStoreEmployee: 0.006 }),
    operating: Object.freeze({ base: 0.16, perEmployee: 0.06 }),
    vacancyBase: 5,
    roles: Object.freeze([
      role('seguranca', 'Segurança', 'Seguranças', 'Patrulha entradas, praça, setores e estacionamento.', 380, 2.1, 1, 0.58),
      role('supervisor-seguranca', 'Supervisor de segurança', 'Supervisores de segurança', 'Distribui rondas e responde às ocorrências.', 760, 4.1, 1.7, 0.8),
      role('coordenador-seguranca', 'Coordenador de segurança', 'Coordenadores de segurança', 'Planeja cobertura, câmeras e resposta rápida.', 1300, 6.0, 2.65, 0.96),
    ]),
    upgrades: Object.freeze([
      upgrade('radios-patrulha', 'Rádios e patrulha móvel', 'Comunicação rápida e rondas mais frequentes.', 2000, 0.07, 1, 0.09, 0.2),
      upgrade('cameras-inteligentes', 'Câmeras e monitoramento', 'Monitoramento dos acessos e áreas de maior fluxo.', 3200, 0.08, 1, 0.1, 0.3),
      upgrade('treinamento-seguranca', 'Treinamento de prevenção', 'Equipe preparada para orientar e prevenir ocorrências.', 2600, 0.06, 2, 0.07, 0.16),
    ]),
    problem: Object.freeze({
      id: 'reforco-seguranca', title: 'Área pedindo reforço de segurança',
      cause: 'O fluxo cresceu e a cobertura atual está apertada em parte do shopping.',
      solution: 'Reforce a patrulha, evolua o gestor ou melhore o monitoramento.',
    }),
    indicators: Object.freeze(['Cobertura', 'Ocorrências evitadas', 'Sensação de segurança']),
  }),
  Object.freeze({
    id: 'limpeza-manutencao', name: 'Limpeza e manutenção', shortName: 'Limpeza e manutenção',
    icon: 'clean', color: '#3f9142', accent: '#cdeec9',
    blurb: 'Mantém praças, corredores e equipamentos limpos, seguros e funcionando.',
    functionLabel: 'Satisfação, manutenção preventiva e custos estruturais',
    unlock: Object.freeze({ mallLevel: 1, reputation: 0, stores: 1, sectors: 0 }),
    demand: Object.freeze({ base: 1.2, perStore: 0.36, perSector: 0.82, perFloor: 1.55, perAttraction: 0.3, perCategory: 0.05, perStoreEmployee: 0.008 }),
    operating: Object.freeze({ base: 0.2, perEmployee: 0.06 }),
    vacancyBase: 5,
    roles: Object.freeze([
      role('auxiliar-limpeza', 'Auxiliar de limpeza', 'Auxiliares de limpeza', 'Cuida da praça, corredores, banheiros e áreas comuns.', 280, 1.7, 1, 0.55),
      role('tecnico-manutencao', 'Técnico de manutenção', 'Técnicos de manutenção', 'Previne falhas em iluminação, elevadores e equipamentos.', 720, 4.0, 1.72, 0.82),
      role('supervisor-manutencao', 'Supervisor de manutenção', 'Supervisores de manutenção', 'Planeja limpeza profunda e manutenção preventiva.', 1200, 5.7, 2.6, 0.95),
    ]),
    upgrades: Object.freeze([
      upgrade('equipamentos-limpeza', 'Equipamentos de limpeza', 'Carrinhos, aspiradores e máquinas para áreas maiores.', 1700, 0.07, 1, 0.07, 0.2),
      upgrade('manutencao-preventiva', 'Manutenção preventiva avançada', 'Inspeções programadas antes que o equipamento falhe.', 3000, 0.08, 1, 0.12, 0.28),
      upgrade('central-tecnica', 'Central técnica', 'Chamados organizados e peças de reposição no local.', 3800, 0.06, 2, 0.09, 0.3),
    ]),
    problem: Object.freeze({
      id: 'area-limpeza-manutencao', title: 'Área precisando de limpeza ou manutenção',
      cause: 'A área comum cresceu e a equipe não está dando conta no ritmo atual.',
      solution: 'Contrate apoio, compre equipamento ou resolva o chamado agora.',
    }),
    indicators: Object.freeze(['Limpeza percebida', 'Preventivas em dia', 'Custo estrutural']),
  }),
  Object.freeze({
    id: 'atendimento', name: 'Atendimento ao cliente', shortName: 'Atendimento',
    icon: 'headset', color: '#e2603f', accent: '#ffd9cf',
    blurb: 'Recebe visitantes, resolve dúvidas e reduz reclamações e filas de informação.',
    functionLabel: 'Menos reclamações e visitantes mais bem atendidos',
    unlock: Object.freeze({ mallLevel: 2, reputation: 30, stores: 3, sectors: 0 }),
    demand: Object.freeze({ base: 0.95, perStore: 0.3, perSector: 0.55, perFloor: 1.0, perAttraction: 0.28, perCategory: 0.12, perStoreEmployee: 0.006 }),
    operating: Object.freeze({ base: 0.45, perEmployee: 0.08 }),
    vacancyBase: 4,
    roles: Object.freeze([
      role('atendente-cliente', 'Atendente ao cliente', 'Atendentes ao cliente', 'Orienta visitantes e resolve dúvidas no balcão e nos corredores.', 340, 2.4, 1, 0.6),
      role('supervisor-atendimento', 'Supervisor de atendimento', 'Supervisores de atendimento', 'Cuida de casos difíceis e da qualidade do atendimento.', 700, 3.9, 1.68, 0.82),
      role('coordenador-atendimento', 'Coordenador de atendimento', 'Coordenadores de atendimento', 'Organiza canais, filas e pesquisas de satisfação.', 1180, 5.6, 2.6, 0.96),
    ]),
    upgrades: Object.freeze([
      upgrade('balcao-informacoes', 'Balcão de informações', 'Ponto visível para dúvidas, achados e orientações.', 1900, 0.07, 1, 0.08, 0.18),
      upgrade('treinamento-atendimento', 'Treinamento de atendimento', 'Equipe mais rápida e acolhedora com o visitante.', 2300, 0.06, 1, 0.06, 0.14),
      upgrade('canais-digitais', 'Canais digitais de atendimento', 'Dúvidas e reclamações organizadas antes de virarem fila.', 3400, 0.08, 2, 0.09, 0.26),
    ]),
    problem: Object.freeze({
      id: 'reclamacoes-fila', title: 'Reclamações e fila no atendimento',
      cause: 'Mais visitantes procuraram ajuda do que a equipe consegue atender bem.',
      solution: 'Reforce o atendimento, treine a equipe ou resolva a fila agora.',
    }),
    indicators: Object.freeze(['Reclamações', 'Tempo de resposta', 'Satisfação do atendimento']),
  }),
  Object.freeze({
    id: 'marketing', name: 'Marketing', shortName: 'Marketing',
    icon: 'megaphone', color: '#7a3b8f', accent: '#ead2f5',
    blurb: 'Cuida da imagem do shopping e prepara o terreno para campanhas futuras.',
    functionLabel: 'Potencial de visitantes e força da marca',
    unlock: Object.freeze({ mallLevel: 3, reputation: 38, stores: 5, sectors: 0 }),
    demand: Object.freeze({ base: 0.95, perStore: 0.22, perSector: 0.42, perFloor: 0.75, perAttraction: 0.22, perCategory: 0.28, perStoreEmployee: 0.004 }),
    operating: Object.freeze({ base: 0.55, perEmployee: 0.1 }),
    vacancyBase: 4,
    roles: Object.freeze([
      role('assistente-marketing', 'Assistente de marketing', 'Assistentes de marketing', 'Organiza materiais, redes e divulgação do dia a dia.', 420, 2.8, 1, 0.62),
      role('analista-marketing', 'Analista de marketing', 'Analistas de marketing', 'Estuda público, campanhas e resultados de divulgação.', 820, 4.4, 1.72, 0.85),
      role('gerente-marketing-equipe', 'Gerente de campanhas', 'Gerentes de campanhas', 'Planeja ações promocionais e parcerias locais.', 1450, 6.4, 2.7, 0.97),
    ]),
    upgrades: Object.freeze([
      upgrade('identidade-visual', 'Identidade visual do shopping', 'Sinalização e materiais com a cara do complexo.', 2600, 0.07, 1, 0.05, 0.2),
      upgrade('pesquisa-publico', 'Pesquisa de público', 'Entende quem visita e o que procura no shopping.', 3400, 0.08, 1, 0.06, 0.24),
      upgrade('estudio-conteudo', 'Estúdio de conteúdo', 'Fotos, vídeos e peças prontas para divulgar lojas e eventos.', 5200, 0.08, 2, 0.06, 0.34),
    ]),
    problem: Object.freeze({
      id: 'divulgacao-atrasada', title: 'Divulgação atrasada',
      cause: 'Lojas e atrações novas cresceram mais rápido que a capacidade de divulgação.',
      solution: 'Reforce a equipe de marketing ou melhore os materiais de divulgação.',
    }),
    indicators: Object.freeze(['Potencial de visitantes', 'Força da marca', 'Preparo para campanhas']),
  }),
  Object.freeze({
    id: 'financeiro', name: 'Gestão financeira', shortName: 'Financeiro',
    icon: 'finance', color: '#256b2a', accent: '#cdeec9',
    blurb: 'Controla despesas, contratos e o caixa para o crescimento não virar desperdício.',
    functionLabel: 'Controle de despesas e previsibilidade do caixa',
    unlock: Object.freeze({ mallLevel: 5, reputation: 55, stores: 9, sectors: 2 }),
    demand: Object.freeze({ base: 0.95, perStore: 0.25, perSector: 0.5, perFloor: 0.85, perAttraction: 0.16, perCategory: 0.08, perStoreEmployee: 0.01 }),
    operating: Object.freeze({ base: 0.55, perEmployee: 0.09 }),
    vacancyBase: 4,
    roles: Object.freeze([
      role('assistente-financeiro', 'Assistente financeiro', 'Assistentes financeiros', 'Organiza contas, contratos e pagamentos.', 460, 3.0, 1, 0.64),
      role('analista-financeiro', 'Analista financeiro', 'Analistas financeiros', 'Encontra desperdícios e renegocia custos.', 900, 4.7, 1.74, 0.87),
      role('coordenador-financeiro', 'Coordenador financeiro', 'Coordenadores financeiros', 'Planeja caixa, investimentos e metas de despesa.', 1550, 6.8, 2.72, 0.98),
    ]),
    upgrades: Object.freeze([
      upgrade('sistema-financeiro', 'Sistema financeiro integrado', 'Despesas e contratos acompanhados em tempo real.', 4200, 0.08, 1, 0.07, 0.3),
      upgrade('auditoria-contratos', 'Auditoria de contratos', 'Revisão periódica de fornecedores e serviços.', 5200, 0.07, 1, 0.08, 0.26),
      upgrade('planejamento-caixa', 'Planejamento de caixa', 'Previsão de receitas e despesas para crescer sem susto.', 6800, 0.08, 2, 0.07, 0.32),
    ]),
    problem: Object.freeze({
      id: 'despesas-fora-controle', title: 'Despesas pedindo revisão',
      cause: 'O shopping cresceu e alguns contratos ficaram caros para o tamanho atual.',
      solution: 'Reforce o financeiro, audite contratos ou resolva a revisão agora.',
    }),
    indicators: Object.freeze(['Controle de despesas', 'Contratos revisados', 'Previsibilidade']),
  }),
  Object.freeze({
    id: 'recursos-humanos', name: 'Recursos humanos', shortName: 'RH',
    icon: 'people', color: '#c24e30', accent: '#ffd9cf',
    blurb: 'Contrata melhor, treina equipes e ajuda todos os departamentos a render.',
    functionLabel: 'Contratação mais barata e equipes mais qualificadas',
    unlock: Object.freeze({ mallLevel: 6, reputation: 62, stores: 11, sectors: 3 }),
    demand: Object.freeze({ base: 0.9, perStore: 0.2, perSector: 0.42, perFloor: 0.7, perAttraction: 0.12, perCategory: 0.06, perStoreEmployee: 0.028 }),
    operating: Object.freeze({ base: 0.5, perEmployee: 0.09 }),
    vacancyBase: 4,
    roles: Object.freeze([
      role('assistente-rh', 'Assistente de RH', 'Assistentes de RH', 'Organiza vagas, entrevistas e admissões.', 430, 2.9, 1, 0.63),
      role('analista-rh', 'Analista de RH', 'Analistas de RH', 'Seleciona candidatos e acompanha treinamento.', 860, 4.5, 1.72, 0.86),
      role('coordenador-rh', 'Coordenador de RH', 'Coordenadores de RH', 'Planeja quadro, carreiras e clima das equipes.', 1480, 6.5, 2.7, 0.97),
    ]),
    upgrades: Object.freeze([
      upgrade('banco-talentos', 'Banco de talentos', 'Candidatos qualificados prontos quando surge uma vaga.', 4000, 0.08, 1, 0.07, 0.26),
      upgrade('programa-treinamento', 'Programa de treinamento', 'Capacitação contínua para departamentos e lojas.', 5600, 0.08, 2, 0.08, 0.3),
      upgrade('clima-equipes', 'Clima e retenção', 'Equipes mais estáveis e menos rotatividade.', 6200, 0.07, 1, 0.09, 0.28),
    ]),
    problem: Object.freeze({
      id: 'vagas-dificeis', title: 'Vagas difíceis de preencher',
      cause: 'O quadro cresceu e contratar bem ficou mais demorado.',
      solution: 'Reforce o RH, melhore o banco de talentos ou resolva a seleção agora.',
    }),
    indicators: Object.freeze(['Custo de contratação', 'Qualificação', 'Retenção']),
  }),
  Object.freeze({
    id: 'operacoes', name: 'Operações comerciais', shortName: 'Operações',
    icon: 'operations', color: '#8a5a1f', accent: '#ffe3a1',
    blurb: 'Apoia lojas e atrações com fluxo, vitrines, horários e produtividade.',
    functionLabel: 'Produtividade de lojas e atrações',
    unlock: Object.freeze({ mallLevel: 6, reputation: 58, stores: 10, sectors: 2 }),
    demand: Object.freeze({ base: 1.0, perStore: 0.32, perSector: 0.58, perFloor: 1.15, perAttraction: 0.42, perCategory: 0.12, perStoreEmployee: 0.008 }),
    operating: Object.freeze({ base: 0.6, perEmployee: 0.1 }),
    vacancyBase: 4,
    roles: Object.freeze([
      role('assistente-operacoes', 'Assistente de operações', 'Assistentes de operações', 'Acompanha fluxo, horários e necessidades das lojas.', 470, 3.1, 1, 0.65),
      role('analista-operacoes', 'Analista de operações', 'Analistas de operações', 'Identifica gargalos e melhora a operação das lojas.', 930, 4.9, 1.76, 0.88),
      role('coordenador-operacoes', 'Coordenador de operações', 'Coordenadores de operações', 'Coordena lojistas, atrações e grandes dias de movimento.', 1600, 7.0, 2.78, 0.98),
    ]),
    upgrades: Object.freeze([
      upgrade('central-operacoes', 'Central de operações', 'Fluxo e ocorrências acompanhados em tempo real.', 4800, 0.08, 1, 0.08, 0.32),
      upgrade('apoio-lojistas', 'Programa de apoio ao lojista', 'Vitrines, estoque e atendimento mais produtivos.', 6200, 0.08, 2, 0.07, 0.3),
      upgrade('gestao-fluxo', 'Gestão inteligente de fluxo', 'Distribui visitantes entre setores, andares e atrações.', 8000, 0.09, 1, 0.1, 0.38),
    ]),
    problem: Object.freeze({
      id: 'gargalo-operacional', title: 'Gargalo operacional',
      cause: 'Lojas e atrações cresceram e parte do fluxo está mal distribuída.',
      solution: 'Reforce operações, melhore a gestão de fluxo ou resolva o gargalo agora.',
    }),
    indicators: Object.freeze(['Produtividade', 'Fluxo distribuído', 'Apoio ao lojista']),
  }),
]);

export const departmentById = (id) => DEPARTMENTS.find((d) => d.id === id) ?? null;
export const departmentRoleById = (departmentId, roleId) =>
  departmentById(departmentId)?.roles.find((r) => r.id === roleId) ?? null;
export const departmentUpgradeById = (departmentId, upgradeId) =>
  departmentById(departmentId)?.upgrades.find((u) => u.id === upgradeId) ?? null;

const manager = (
  id, departmentId, name, title, specialty, level, hireCost, salaryPerMin,
  leadership, expertise, organization, color, accent, skin, hair, trait,
) => Object.freeze({
  id, departmentId, name, title, specialty, level, hireCost, salaryPerMin,
  attributes: Object.freeze({ leadership, expertise, organization }),
  appearance: Object.freeze({
    color, accent, skin, hair,
    initials: name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join(''),
  }),
  trait,
});

// Três candidatos por departamento: perfis diferentes (liderança, técnica,
// organização, salário e custo) para a escolha ser estratégica. São gestores
// do shopping inteiro, distintos dos gerentes nomeados de loja do Prompt 05.
export const DEPARTMENT_MANAGERS = Object.freeze([
  manager('helena-vasques', 'administracao', 'Helena Vasques', 'Gerente geral', 'Coordenação estratégica', 2, 3200, 7.2, 88, 76, 84, '#1f5c5a', '#bfe8d8', '#d99e6a', '#2b1d16', 'Enxerga o shopping inteiro e destrava decisões entre áreas.'),
  manager('ricardo-menezes', 'administracao', 'Ricardo Menezes', 'Gerente administrativo', 'Processos e rotina', 1, 2100, 5.8, 72, 82, 90, '#31556f', '#b9d7ea', '#f2c79b', '#14100c', 'Processo com ele vira rotina simples, sem burocracia inútil.'),
  manager('sofia-brandao', 'administracao', 'Sofia Brandão', 'Diretora de operações administrativas', 'Automação e indicadores', 3, 5200, 9.4, 84, 92, 88, '#5b3a8a', '#d9c8ff', '#a96b42', '#1c130e', 'Automatiza o repetitivo e cobra resultado pelo indicador certo.'),
  manager('marcos-tavares', 'seguranca', 'Marcos Tavares', 'Gerente de segurança', 'Prevenção e patrulha', 2, 3400, 7.4, 86, 84, 76, '#232c45', '#8fb7ff', '#7a4a2b', '#100c0a', 'Ronda bem distribuída: ocorrência com ele raramente vira problema.'),
  manager('aline-ferraz', 'seguranca', 'Aline Ferraz', 'Gerente de monitoramento', 'Câmeras e resposta rápida', 2, 3000, 6.9, 76, 90, 82, '#35415f', '#b9c7ea', '#ffd9b3', '#5a341d', 'Lê o mapa de câmeras como quem lê o movimento da praça.'),
  manager('otavio-reis-admin', 'seguranca', 'Otávio Reis', 'Coordenador-geral de segurança', 'Grandes fluxos', 3, 5600, 9.8, 92, 86, 84, '#1d273d', '#f2b544', '#d99e6a', '#2b1d16', 'Especialista em dias lotados, eventos e filas sem confusão.'),
  manager('clara-nogueira', 'limpeza-manutencao', 'Clara Nogueira', 'Gerente de facilities', 'Limpeza de áreas comuns', 2, 2900, 6.6, 82, 80, 88, '#256b2a', '#cdeec9', '#f2c79b', '#3a2a1c', 'Praça limpa em horário de pico é a assinatura dela.'),
  manager('paulo-sergio-lima', 'limpeza-manutencao', 'Paulo Sérgio Lima', 'Gerente de manutenção', 'Manutenção preventiva', 2, 3300, 7.1, 74, 92, 80, '#31556f', '#ffe3a1', '#a96b42', '#14100c', 'Troca a peça antes de ela quebrar no sábado à tarde.'),
  manager('renata-couto', 'limpeza-manutencao', 'Renata Couto', 'Diretora de facilities', 'Eficiência estrutural', 3, 5400, 9.5, 88, 90, 92, '#1f5c5a', '#bfe8d8', '#7a4a2b', '#100c0a', 'Reduz custo estrutural sem deixar o shopping com cara de abandono.'),
  manager('beatriz-moura', 'atendimento', 'Beatriz Moura', 'Gerente de atendimento', 'Experiência do visitante', 2, 3100, 6.8, 90, 78, 82, '#a83e24', '#ffd9cf', '#ffd9b3', '#8a5a2b', 'Transforma reclamação em visitante que volta no fim de semana.'),
  manager('felipe-arruda', 'atendimento', 'Felipe Arruda', 'Gerente de relacionamento', 'Canais e reclamações', 1, 2200, 5.9, 76, 84, 86, '#7a3b8f', '#ead2f5', '#d99e6a', '#2b1d16', 'Organiza canais e responde antes de a fila virar avaliação ruim.'),
  manager('larissa-pinto', 'atendimento', 'Larissa Pinto', 'Diretora de experiência', 'Satisfação e fidelização', 3, 5500, 9.6, 94, 88, 86, '#8a2e4d', '#f2a7bb', '#a96b42', '#1c130e', 'Mede satisfação de verdade e corrige a causa, não só o sintoma.'),
  manager('gustavo-leal', 'marketing', 'Gustavo Leal', 'Gerente de marketing', 'Campanhas locais', 2, 3600, 7.6, 84, 82, 76, '#5b2a72', '#ead2f5', '#f2c79b', '#3a2a1c', 'Conhece o bairro pelo nome e sabe onde o shopping aparece.'),
  manager('mariana-sales', 'marketing', 'Mariana Sales', 'Gerente de marca', 'Conteúdo e redes sociais', 2, 3300, 7.2, 88, 86, 74, '#8a2e6b', '#f5c2e0', '#7a4a2b', '#100c0a', 'Faz a loja nova parecer inauguração de shopping grande.'),
  manager('thiago-brandao', 'marketing', 'Thiago Brandão', 'Diretor de marketing', 'Estratégia e grandes campanhas', 3, 6200, 10.4, 90, 94, 84, '#3d2a6b', '#b388eb', '#d99e6a', '#14100c', 'Planeja campanha pelo retorno, não pelo barulho que ela faz.'),
  manager('fernanda-rocha-admin', 'financeiro', 'Fernanda Rocha', 'Gerente financeira', 'Controle de despesas', 2, 3900, 8.0, 80, 90, 88, '#1f4d2e', '#cdeec9', '#ffd9b3', '#5a341d', 'Encontra contrato caro escondido em qualquer planilha.'),
  manager('andre-vilela', 'financeiro', 'André Vilela', 'Gerente de planejamento', 'Caixa e investimentos', 2, 3600, 7.7, 76, 88, 92, '#24425f', '#b9d7ea', '#a96b42', '#2b1d16', 'Sabe quanto o shopping pode investir sem apertar o caixa.'),
  manager('camila-dutra', 'financeiro', 'Camila Dutra', 'Diretora financeira', 'Eficiência e crescimento', 3, 6800, 11.0, 90, 95, 90, '#173d2a', '#f2b544', '#f2c79b', '#8a5a2b', 'Corta desperdício sem cortar o que faz o visitante voltar.'),
  manager('juliana-freitas', 'recursos-humanos', 'Juliana Freitas', 'Gerente de RH', 'Seleção e treinamento', 2, 3700, 7.8, 92, 84, 82, '#a83e24', '#ffd9cf', '#7a4a2b', '#100c0a', 'Contrata gente boa e treina até a equipe render sozinha.'),
  manager('roberto-campos', 'recursos-humanos', 'Roberto Campos', 'Gerente de pessoas', 'Clima e retenção', 2, 3400, 7.4, 88, 80, 86, '#31556f', '#b9d7ea', '#d99e6a', '#b0b0b0', 'Equipe estável, menos rotatividade e menos vaga aberta.'),
  manager('patricia-melo', 'recursos-humanos', 'Patrícia Melo', 'Diretora de pessoas', 'Estratégia de equipes', 3, 6500, 10.6, 95, 90, 88, '#6b2a3a', '#f2a7bb', '#a96b42', '#1c130e', 'Monta quadro para o shopping que vem, não só para o de hoje.'),
  manager('daniel-prado', 'operacoes', 'Daniel Prado', 'Gerente de operações', 'Fluxo e lojistas', 2, 4000, 8.2, 86, 86, 80, '#6b4a1f', '#ffe3a1', '#f2c79b', '#2b1d16', 'Distribui o fluxo e ajuda lojista a vender no horário certo.'),
  manager('vanessa-lopes', 'operacoes', 'Vanessa Lopes', 'Gerente comercial', 'Produtividade das lojas', 2, 3800, 7.9, 90, 84, 78, '#7a3b2e', '#ffd9cf', '#ffd9b3', '#d9b26a', 'Vitrine, fila e equipe: ela enxerga onde a venda escapa.'),
  manager('eduardo-salles', 'operacoes', 'Eduardo Salles', 'Diretor de operações', 'Complexos e grandes atrações', 3, 7000, 11.4, 92, 94, 88, '#3a2a1c', '#f2b544', '#7a4a2b', '#100c0a', 'Opera shopping grande sem perder o cuidado com cada loja.'),
]);

export const departmentManagerById = (id) =>
  DEPARTMENT_MANAGERS.find((m) => m.id === id) ?? null;
export const managersForDepartment = (departmentId) =>
  DEPARTMENT_MANAGERS.filter((m) => m.departmentId === departmentId);
