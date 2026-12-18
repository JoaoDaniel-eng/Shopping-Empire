// ─────────────────────────────────────────────────────────────────────────────
// Mapa de sistemas do Shopping Empire: o que já existe e onde cada sistema
// futuro entra, para as próximas fases plugarem sem reescrever a base.
// Veja docs/ARQUITETURA.md.
// ─────────────────────────────────────────────────────────────────────────────

export const FUTURE_SYSTEMS = Object.freeze([
  { id: 'construcao', name: 'Construção e estabelecimentos', status: 'implementado (Prompt 02)', entersAt: 'src/systems/construction.js + catálogo em src/data/catalog.js + modelos em src/scene/stores.js', dependsOn: [] },
  { id: 'economia', name: 'Sistema econômico e faturamento', status: 'implementado (Prompt 03)', entersAt: 'src/systems/economy.js + valores em src/data/economyConfig.js; painel financeiro na HUD', dependsOn: ['construcao'] },
  { id: 'clientes', name: 'Clientes entrando nas lojas, filas e compras', status: 'parcial (fluxo de clientes/min já alimenta o faturamento)', entersAt: 'src/systems/customers.js evoluindo src/scene/visitors.js; destino = lote/porta da instância', dependsOn: ['construcao', 'economia'] },
  { id: 'funcionarios', name: 'Funcionários, gerentes e automação', status: 'implementado (Prompt 05)', entersAt: 'src/systems/staff.js + src/data/staffConfig.js; quadro individual em instance.staff, efeitos em economy.js, figuras em src/scene/staffFigures.js', dependsOn: ['economia'] },
  { id: 'melhorias', name: 'Melhorias e progressão (nível da loja, especiais, nível do shopping)', status: 'implementado (Prompt 06)', entersAt: 'src/systems/upgrades.js + progression.js + src/data/upgradesConfig.js; efeitos em economy.js, kit visual em src/scene/evolution.js', dependsOn: ['economia'] },
  { id: 'desbloqueios', name: 'Desbloqueio de estabelecimentos e categorias', status: 'implementado (nº de lojas, nível da loja e nível do shopping por XP)', entersAt: 'unlock no catálogo + isUnlocked() em construction.js; novas categorias em CATEGORIES', dependsOn: ['construcao'] },
  { id: 'expansao', name: 'Expansão do mapa (5 setores, 20 lotes, bônus de setor, estágios)', status: 'implementado (Prompt 07)', entersAt: 'src/systems/expansion.js + src/data/expansionConfig.js; setores em world.js, painel Expansão na HUD', dependsOn: ['economia', 'desbloqueios'] },
  { id: 'decoracoes', name: 'Decorações do shopping', status: 'implementado (Etapa 11): catálogo com 23 objetos/10 categorias, posicionamento livre, beleza 0–100 com efeitos limitados', entersAt: 'src/systems/decoration.js + data/decorationConfig.js + scene/decorationModels.js; beleza entra em satisfação/popularidade (reputation.js) e bônus de setor (economy.js)', dependsOn: ['melhorias', 'expansao'] },
  { id: 'infraestrutura', name: 'Estacionamento, acessos e infraestrutura', status: 'implementado (Etapa 12): vagas funcionais por área, veículos circulando/estacionando, adequação no fluxo, estacionamento pago e 5 trilhas de melhoria', entersAt: 'src/systems/parking.js + data/parkingConfig.js + scene/parkingLayer.js/parkingVehicles.js; receita/fluxo em economy.js, conveniência em reputation.js', dependsOn: ['economia', 'expansao'] },
  { id: 'andares', name: 'Pavimentos superiores', status: 'futuro (preparado: floor em setor/lote/instância, câmera sem premissa de térreo)', entersAt: 'novos setores com floor > 0 em expansionConfig + escadas/elevadores na cena ligando os pavimentos; economia/construção já trabalham por lote/setor', dependsOn: ['expansao'] },
  { id: 'missoes', name: 'Missões e conquistas', status: 'implementado', entersAt: 'Prompt 08: src/systems/missions.js + src/data/missionsConfig.js (principais/diárias/conquistas, XP bônus, recompensa por nível)', dependsOn: ['economia'] },
  { id: 'offline', name: 'Ganhos offline', status: 'implementado (Prompt 10)', entersAt: 'src/systems/offline.js + valores em economyConfig.offline; painel de retorno e melhorias na HUD (financeiro), recompensa pendente única no save', dependsOn: ['economia'] },
  { id: 'autosave', name: 'Salvamento automático', status: 'implementado (versão 11, com migração da v1–v10)', entersAt: 'src/state/gameState.js', dependsOn: [] },
]);
