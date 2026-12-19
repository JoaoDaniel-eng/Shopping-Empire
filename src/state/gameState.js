// ─────────────────────────────────────────────────────────────────────────────
// Estado do jogo: criação, saneamento/migração e autosave (localStorage).
//
// O estado é versionado desde o primeiro dia (`version`) para que saves
// antigos sejam migrados sem perder o progresso do jogador:
// - v1 (Prompt 01): HUD, câmera, configurações, seleção.
// - v2 (Prompt 02): + `stores` (lojas construídas: tipo, lote, nível, data).
// - v3 (Prompt 03): + `economy` (livro-caixa: vendas, aluguel, despesas,
//   construção, marcos de tempo) e `employees` em cada loja. Saves v1/v2
//   migram sem perder lojas/dinheiro/configurações; o gasto histórico de
//   construção é reconstruído a partir das lojas já construídas.
//   Ao carregar, lastAccrualAt é marcado para o agora: o tempo com o jogo
//   fechado nunca é creditado pelo tick online (desde o Prompt 10, quem
//   trata a ausência é o sistema de ganhos offline).
// - v4 (Prompt 05): + `staff` (quadro individual por loja), `nextStaffSeq`,
//   `managerLevels` e `economy.totalStaffing`. A contagem `employees` dos
//   saves antigos vira funcionários reais com composição base por categoria.
// - v5 (Prompt 06): + `specialUpgrades` por loja, `economy.totalUpgrades` e
//   `expansionsUnlocked`. Nível/reputação do shopping passam a ser
//   calculados (progression.js); o nível guardado nunca regride.
// - v6 (Prompt 07): expansões viram setores compráveis de verdade (5 setores,
//   20 lotes), `economy.totalExpansion` no livro-caixa e `floor` em cada
//   instância (preparação para pavimentos). Saves v1–v5 migram sem perder
//   lojas/equipe/níveis/dinheiro; loja em lote de setor implica setor
//   desbloqueado (progresso nunca é roubado).
// - v7 (Prompt 08): + `missions` (estatísticas de vida, XP bônus, resgates,
//   missões diárias do dia, decorações) e `economy.totalRewards`. Save
//   antigo inicializa os contadores a partir do estado atual (lojas, receita
//   acumulada, expansões, equipe…): missão/conquista já cumprida aparece
//   pronta para resgatar, sem pagar nada duas vezes.
// - v8 (Prompt 09): + `reputation` (pontuação suavizada 0–100, categoria
//   máxima alcançada, decorações liberadas e marcos já avisados) e
//   `stats.reputation` passa a ser essa pontuação (antes 0–5). Save antigo
//   deriva a pontuação do estado real do shopping — sem salto artificial,
//   sem perder nível nem desbloqueio.
// - v9 (Prompt 10): + `offline` (trilhas de teto/eficiência, último acesso,
//   recompensa pendente única, totais coletados) e
//   `economy.totalOfflineEarnings/totalOfflineUpgrades`. Save anterior
//   migra SEM ganho retroativo pelo tempo anterior a esta versão: o marco
//   de último acesso nasce no carregamento.
// - v10 (Etapa 11): + `decorations` (objetos comprados e posicionados pelo
//   jogador: tipo, posição, rotação), `nextDecorationSeq` e
//   `economy.totalDecorations/totalDecorationSales`. Save anterior migra
//   sem decorações e sem perder nada; posição inválida/sobreposta de save
//   adulterado é descartada no saneamento.
// - v11 (Etapa 12): + `parking` (trilhas de infraestrutura e preço do
//   estacionamento pago) e `economy.totalParkingRevenue/
//   totalInfrastructure`. Save anterior migra com trilhas zeradas e preço
//   padrão (R$ 5), sem receita retroativa; a ocupação dos veículos é
//   reconstruída ao abrir, sem salvar posição de cada carro.
// - v12 (Etapa 13): + `architecture` (andares superiores desbloqueados e
//   melhorias arquitetônicas), `economy.totalArchitecture`, lojas/filiais
//   com `floor` do lote e decorações com `floor`. Save anterior migra com
//   tudo no térreo e nenhum andar comprado; loja/decoração em andar
//   bloqueado ou inexistente é descartada no saneamento.
// - v13 (Etapa 14): + `entertainment` (evento especial ativo com objetivo/
//   linha de base, resfriamento e estatísticas de atrações/eventos) e
//   `economy.totalAttractionRevenue/totalEventCosts`. Cinema Luz e
//   Fliperama Neon existentes viram atrações mantendo lote/nível/equipe/
//   especiais; evento inválido ou expirado é descartado no saneamento.
// - v14 (Etapa 15): + `administration` (oito departamentos do shopping,
//   gestores especializados, equipes, melhorias, automação, problemas
//   operacionais e estatísticas) e
//   `economy.totalDepartmentSalaries/totalDepartmentOperations/
//   totalAdministration`. Save anterior ativa os departamentos já merecidos
//   pelo tamanho do shopping com equipe mínima proporcional, sem custo
//   retroativo e sem tocar nas equipes/gerentes de loja do Prompt 05.
// - v15 (Etapa 16): + `marketing` (campanhas/promoções/evento promocional/
//   inauguração ativos com resultado atribuído, resfriamentos, espaços
//   publicitários, histórico de retorno e estatísticas) e
//   `economy.totalMarketingCosts/totalMarketingRevenue`. Save anterior
//   migra sem campanha ativa e sem custo retroativo; ação expirada durante
//   a ausência encerra com relatório, sem efeito retroativo nem punição.
// - v16 (Etapa 17): + `operations` (qualidade operacional por área:
//   limpeza/cobertura por praça/setor/estacionamento/andar, conservação
//   das estruturas, funcionários nomeados distribuídos, infraestrutura de
//   segurança, ocorrências, automação operacional e estatísticas) e
//   `economy.totalOperationalQualityCosts/
//   totalOperationalQualityOperations`. Save anterior migra com níveis
//   honestos conforme a eficiência dos departamentos, sem sujeira,
//   ocorrência ou custo retroativo.
// - v18 (Etapa 18): + `commercial` (marcas desbloqueadas e estatísticas de
//   contratos/âncoras), `contract` por loja (opção, condições e prazo) e
//   `economy.totalContractFees`. Save anterior migra ganhando marca/porte/
//   prestígio das lojas existentes, SEM contrato retroativo obrigatório.
// - v20 (Etapa 20): + `inventory` (produtos/estoque/preços por loja,
//   fornecedores, pedidos pendentes/entregues, reposição automática,
//   promoções, melhorias de armazenamento/exposição e histórico) e
//   `economy.totalSupplyCosts`. Save anterior migra com estoque inicial
//   incluso em cada loja e reposição automática ligada — sem custo
//   retroativo, sem perder lojas/dinheiro/progresso.
// - v19 (Etapa 19): + `finance` (histórico de movimentações com baldes de
//   operação e arquivamento, empréstimos/parcelas, reservas com objetivo,
//   investimentos registrados e estatísticas financeiras) e
//   `economy.totalLoanReceived/totalLoanPayments/totalLoanInterest`.
//   Save anterior migra sem dívida/reserva e com o histórico começando na
//   migração — nenhum passado inventado; reserva nunca passa do saldo.
// - v21 (Etapa 21): + `career` (estatísticas de treinamento/promoção) e
//   campos de carreira por funcionário/pessoa operacional (XP, cargo de
//   carreira, habilidades, moral, turno, treinamento, histórico). Partida
//   NOVA nasce com a praça vazia (sem Café Aurora pré-construído) e tutorial
//   guiado até a primeira loja; save existente é preservado como está
//   (inclusive o Café Aurora de quem já jogava).
// - v22 (Etapa 23): + `mobility` (pontos/linhas de ônibus, táxi/aplicativo,
//   bicicletários/motos/calçadas, melhorias viárias e estatísticas por meio)
//   e `economy.totalMobilityRevenue/totalMobilityCosts/
//   totalMobilityInvestment`. Save anterior migra sem mobilidade construída
//   e sem custo retroativo; linha sem os pontos do trajeto não opera.
// - v23 (Etapa 24): + `competition` (seis concorrentes regionais, mercado,
//   campanhas competitivas, eventos/ranking/histórico de participação) e
//   `economy.totalCompetitionCosts`. Save anterior migra com os rivais
//   ajustados ao estágio do jogador — sem penalidade nem bônus retroativo.
// - v24 (Etapa 25): + `specialVisitors` (pessoas nomeadas VIP/fieis/
//   influenciadores/empresários/celebridades/turistas, fidelidade,
//   programa de relacionamento, avaliações, oportunidades e eventos) e
//   `economy.totalRelationshipCosts`. Save anterior migra sem histórico
//   inventado: ninguém visitou ainda, nenhum custo retroativo.
// - v17 (polimento): + `guidance` (tutorial inicial, descobertas já vistas)
//   e qualidade gráfica automática/baixa nas configurações. Save anterior
//   nasce com tutorial concluído e descobertas marcadas: quem já joga não
//   vê tutorial nem enxurrada de avisos. A escolha manual alta/média de
//   quem já tinha save é preservada; partida nova usa qualidade automática.

// Este módulo é lógica pura (o storage é injetável), então roda nos testes
// automatizados sem navegador. O saneamento é a barreira contra save
// corrompido/adulterado: tipo inexistente, lote duplicado ou saldo negativo
// nunca chegam ao jogo.
// ─────────────────────────────────────────────────────────────────────────────

import { INITIAL_STATS, lotById, storeDefById } from '../data/catalog.js';
import { FULL_MAP_BOUNDS } from '../data/expansionConfig.js';
import { sanitizeExpansions } from '../systems/expansion.js';
import { clampDistance, clampTarget } from '../camera/cameraMath.js';
import { initialStores } from '../systems/construction.js';
import { computeEconomy, createLedger, formatMoney } from '../systems/economy.js';
import { sanitizeReputationState } from '../systems/reputation.js';
import { managerDefById } from '../data/staffConfig.js';
import { rosterForCount, sanitizeRoster } from '../systems/staff.js';
import { sanitizeSpecialUpgrades } from '../systems/upgrades.js';
import { effectiveMallLevel } from '../systems/progression.js';
import { sanitizeMissionState } from '../systems/missions.js';
import { createOfflineState, sanitizeOfflineState } from '../systems/offline.js';
import { sanitizeDecorations } from '../systems/decoration.js';
import { createParkingState, sanitizeParkingState } from '../systems/parking.js';
import { createArchitectureState, sanitizeArchitectureState } from '../systems/floors.js';
import {
  createEntertainmentState, sanitizeEntertainmentState,
} from '../systems/entertainment.js';
import {
  createAdministrationState, sanitizeAdministrationState,
  syncAdministrationUnlocks,
} from '../systems/administration.js';
import {
  createMarketingState, sanitizeMarketingState,
} from '../systems/marketing.js';
import {
  createOperationsState, sanitizeOperationsState,
} from '../systems/operations.js';
import {
  createGuidanceState, sanitizeGuidanceState,
} from '../systems/guidance.js';
import {
  createCommercialState, sanitizeCommercialState, sanitizeContract,
} from '../systems/commercial.js';
import {
  createFinanceState, sanitizeFinanceState,
} from '../systems/financeCore.js';
import {
  createInventoryState, ensureAllStoreInventory, sanitizeInventoryState,
} from '../systems/inventory.js';
import { createCareerState, sanitizeCareerState } from '../systems/career.js';
import { createMobilityState, sanitizeMobilityState } from '../systems/mobility.js';
import {
  createCompetitionState, sanitizeCompetitionState,
} from '../systems/competition.js';
import {
  createSpecialVisitorsState, sanitizeSpecialVisitorsState,
} from '../systems/specialVisitors.js';
import {
  createSeasonalState, sanitizeSeasonal,
} from '../systems/seasonal.js';

export { formatMoney };

export const SAVE_KEY = 'shopping-empire-save';
export const SAVE_VERSION = 25;

export function createInitialState(now = Date.now()) {
  const state = {
    version: SAVE_VERSION,
    stats: { ...INITIAL_STATS },
    stores: [], // Etapa 21: começa do zero, praça vazia
    economy: createLedger(now),
    camera: { targetX: 0, targetZ: 2, distance: 54 },
    settings: { quality: 'automatica' }, // 'automatica' | 'alta' | 'media' | 'baixa'
    selectedStoreId: null,
    nextStaffSeq: 1, // sequência de ids/nomes de candidatos (Prompt 05)
    managerLevels: {}, // nível preservado de gerentes demitidos
    expansionsUnlocked: [], // setores de expansão liberados (Prompt 07)
    decorations: [], // decorações colocadas pelo jogador (Etapa 11)
    nextDecorationSeq: 1,
    parking: createParkingState(), // estacionamento/infraestrutura (Etapa 12)
    architecture: createArchitectureState(), // andares/arquitetura (Etapa 13)
    entertainment: createEntertainmentState(), // atrações/eventos (Etapa 14)
    administration: createAdministrationState(now), // departamentos (Etapa 15)
    marketing: createMarketingState(), // campanhas/promoções (Etapa 16)
    operations: createOperationsState(now), // qualidade operacional (Etapa 17)
    guidance: createGuidanceState(), // tutorial/descobertas (polimento)
    commercial: createCommercialState(), // marcas/contratos/âncoras (Etapa 18)
    finance: createFinanceState(now), // finanças avançadas (Etapa 19)
    inventory: createInventoryState(), // produtos/estoque (Etapa 20)
    career: createCareerState(), // evolução profissional (Etapa 21)
    mobility: createMobilityState(), // mobilidade urbana (Etapa 23)
    competition: createCompetitionState(), // concorrência regional (Etapa 24)
    specialVisitors: createSpecialVisitorsState(now), // VIP/fidelidade (Etapa 25)
    seasonal: createSeasonalState(now), // calendário sazonal (Etapa 26)
    offline: createOfflineState(now), // ganhos offline (Prompt 10)
    createdAt: now,
    updatedAt: now,
  };
  // Missões/conquistas (Prompt 08): contadores zerados numa partida nova;
  // as diárias do dia nascem na abertura, escaladas pela economia real.
  ensureAllStoreInventory(state, now);
  sanitizeMissionState(state, null);
  // Reputação (Prompt 09): shopping novo nasce com a pontuação derivada
  // do estado inicial (praça vazia, sem loja).
  sanitizeReputationState(state, null, computeEconomy(state), now);
  return state;
}

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Saneia a lista de lojas construídas:
 * - descarta entradas sem tipo/lote válidos do catálogo;
 * - um tipo por shopping e uma loja por lote (primeira válida vence);
 * - nível limitado a 1–10; builtAt inválido vira null;
 * - garante a loja inicial (Café Aurora) se o lote dela estiver livre.
 */
export function sanitizeStores(rawStores, mallLevel = 1, floorsUnlocked = 0, { legacyInitial = false } = {}) {
  const stores = [];
  const usedTypes = new Set();
  const usedLots = new Set();
  if (Array.isArray(rawStores)) {
    for (const raw of rawStores) {
      if (!raw || typeof raw !== 'object') continue;
      const def = storeDefById(raw.typeId);
      const lot = lotById(raw.lotId);
      if (!def || !lot) continue;
      // Loja em andar bloqueado/inexistente não entra (save adulterado).
      if ((lot.floor ?? 0) > floorsUnlocked) continue;
      // Uma unidade do tipo por pavimento (filial em outro andar vale).
      const typeOnFloor = `${def.id}@${lot.floor ?? 0}`;
      if (usedTypes.has(typeOnFloor) || usedLots.has(lot.id)) continue;
      usedTypes.add(typeOnFloor);
      usedLots.add(lot.id);
      const level = isFiniteNumber(raw.level)
        ? Math.min(10, Math.max(1, Math.round(raw.level)))
        : 1;
      const storeId = typeof raw.id === 'string' && raw.id ? raw.id : `${def.id}-${lot.id}`;
      // Quadro individual (Prompt 05): save v4 traz `staff` saneado; save
      // antigo traz só a contagem `employees`, que vira funcionários reais.
      let staff = sanitizeRoster(raw.staff, def, level, storeId, mallLevel);
      if (staff === null) {
        const count = isFiniteNumber(raw.employees)
          ? Math.min(50, Math.max(0, Math.round(raw.employees)))
          : def.staffBase;
        staff = sanitizeRoster(
          rosterForCount(def, count, storeId), def, level, storeId, mallLevel,
        ) ?? [];
      }
      stores.push({
        id: storeId,
        typeId: def.id,
        lotId: lot.id,
        level,
        employees: staff.length,
        staff,
        // Melhorias especiais (Prompt 06): só ids válidos da categoria.
        specialUpgrades: sanitizeSpecialUpgrades(raw.specialUpgrades, def),
        floor: lot.floor ?? 0, // pavimento do lote (Prompt 07)
        builtAt: isFiniteNumber(raw.builtAt) && raw.builtAt > 0 ? raw.builtAt : null,
        // Contrato comercial (Etapa 18): opção/prazo saneados; save antigo
        // não tem contrato e não ganha obrigação retroativa.
        contract: sanitizeContract(raw.contract, def),
      });
    }
  }
  // Save legado (anterior à Etapa 21): o Café Aurora pré-construído era
  // do jogador — se sumiu do save e o lote está livre, ele volta. Save
  // v21+ com praça vazia é partida nova legítima e fica vazia.
  if (legacyInitial && !usedTypes.has('cafeteria@0') && !usedLots.has('lote-cafe')) {
    stores.unshift(...initialStores());
  }
  // Ids duplicados (save adulterado) ganham sufixo único.
  const seenIds = new Set();
  for (const store of stores) {
    if (seenIds.has(store.id)) store.id = `${store.typeId}-${store.lotId}`;
    seenIds.add(store.id);
  }
  // Um gerente nomeado por shopping e ids de funcionário únicos no geral:
  // duplicados de save adulterado são removidos/renomeados.
  const seenManagers = new Set();
  const seenEmployeeIds = new Set();
  for (const store of stores) {
    store.staff = (store.staff ?? []).filter((employee) => {
      if (employee.role === 'gerente' && employee.managerId) {
        if (seenManagers.has(employee.managerId)) return false;
        seenManagers.add(employee.managerId);
      }
      if (seenEmployeeIds.has(employee.id)) employee.id = `${store.id}-${employee.id}`;
      seenEmployeeIds.add(employee.id);
      return true;
    });
    store.employees = store.staff.length;
  }
  return stores;
}

/**
 * Saneia o livro-caixa: totais nunca negativos nem absurdos, marcos de
 * tempo válidos. lastAccrualAt sempre vira o agora (sessão nova: a
 * ausência é do sistema offline, recarregar não duplica pelo tick);
 * lastSeenAt preserva o último instante com o jogador presente.
 */
export function sanitizeLedger(rawLedger, stores, rawState, now = Date.now()) {
  const ledger = createLedger(now);
  const total = (v) => (isFiniteNumber(v) ? Math.min(1e15, Math.max(0, Math.round(v * 100) / 100)) : null);
  if (rawLedger && typeof rawLedger === 'object') {
    for (const key of [
      'totalSales', 'totalRent', 'totalSalaries', 'totalMaintenance',
      'totalOperational', 'totalConstruction', 'totalStaffing', 'totalUpgrades',
      'totalExpansion', 'totalRewards', 'totalOfflineEarnings',
      'totalOfflineUpgrades', 'totalDecorations', 'totalDecorationSales',
      'totalParkingRevenue', 'totalInfrastructure', 'totalArchitecture',
      'totalAttractionRevenue', 'totalEventCosts',
      'totalDepartmentSalaries', 'totalDepartmentOperations',
      'totalAdministration', 'totalMarketingCosts', 'totalMarketingRevenue',
      'totalOperationalQualityCosts', 'totalOperationalQualityOperations', 'totalContractFees',
      'totalLoanReceived', 'totalLoanPayments', 'totalLoanInterest', 'totalSupplyCosts',
      'totalMobilityRevenue', 'totalMobilityCosts', 'totalMobilityInvestment',
      'totalCompetitionCosts', 'totalRelationshipCosts',
    ]) {
      const value = total(rawLedger[key]);
      if (value !== null) ledger[key] = value;
    }
    if (isFiniteNumber(rawLedger.lastSeenAt) && rawLedger.lastSeenAt > 0) {
      ledger.lastSeenAt = Math.min(rawLedger.lastSeenAt, now);
    }
  } else {
    ledger.totalConstruction = stores
      .filter((s) => s.typeId !== 'cafeteria')
      .reduce((sum, s) => sum + (storeDefById(s.typeId)?.cost ?? 0), 0);
    if (isFiniteNumber(rawState?.updatedAt) && rawState.updatedAt > 0) {
      ledger.lastSeenAt = Math.min(rawState.updatedAt, now);
    }
  }
  ledger.lastAccrualAt = now;
  return ledger;
}

/**
 * Recebe qualquer coisa (save antigo, JSON adulterado, null) e devolve um
 * estado válido e completo, preservando o que estiver íntegro.
 */
export function sanitizeState(raw, now = Date.now()) {
  const base = createInitialState(now);
  if (!raw || typeof raw !== 'object') return base;

  const stats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  if (isFiniteNumber(stats.money)) {
    // Saldo pode ter centavos (crédito contínuo da economia); piso zero.
    base.stats.money = Math.min(1e15, Math.max(0, Math.round(stats.money * 100) / 100));
  }
  if (isFiniteNumber(stats.mallLevel)) {
    base.stats.mallLevel = Math.min(99, Math.max(1, Math.round(stats.mallLevel)));
  }
  // stats.reputation é espelho da pontuação suavizada 0–100 (Prompt 09),
  // saneado junto com state.reputation mais abaixo; o valor legado 0–5
  // dos saves antigos é ignorado em favor da pontuação derivada do estado.

  // Migração v1 → v2: save antigo não tem `stores`; sanitizeStores devolve
  // só a loja inicial, sem tocar em dinheiro/câmera/configurações.
  base.architecture = sanitizeArchitectureState(raw.architecture);
  base.stores = sanitizeStores(
    raw.stores, base.stats.mallLevel, base.architecture.floorsUnlocked,
    { legacyInitial: !(isFiniteNumber(raw.version) && raw.version >= 21) },
  );

  // Migração → v3: livro-caixa saneado. Save antigo (sem `economy`) começa
  // os totais do zero, mas o gasto de construção é reconstruído das lojas
  // já construídas (todas menos a inicial, que não foi paga pelo jogador).
  base.economy = sanitizeLedger(raw.economy, base.stores, raw, now);

  const camera = raw.camera && typeof raw.camera === 'object' ? raw.camera : {};
  if (isFiniteNumber(camera.targetX) && isFiniteNumber(camera.targetZ)) {
    // Saneia contra o mapa completo; o controlador aplica os limites
    // dinâmicos das áreas desbloqueadas ao abrir (sem puxar a câmera de
    // quem salvou num setor distante de volta para a praça).
    const t = clampTarget({ x: camera.targetX, z: camera.targetZ }, FULL_MAP_BOUNDS);
    base.camera.targetX = t.x;
    base.camera.targetZ = t.z;
  }
  if (isFiniteNumber(camera.distance)) base.camera.distance = clampDistance(camera.distance);

  if (raw.settings && ['automatica', 'alta', 'media', 'baixa'].includes(raw.settings.quality)) {
    base.settings.quality = raw.settings.quality;
  } else if (raw.settings) {
    // Save anterior sem a opção automática: preserva o comportamento
    // manual que o jogador já conhecia em vez de trocar sem avisar.
    base.settings.quality = 'alta';
  }
  if (
    typeof raw.selectedStoreId === 'string'
    && base.stores.some((s) => s.id === raw.selectedStoreId)
  ) {
    base.selectedStoreId = raw.selectedStoreId;
  }
  if (isFiniteNumber(raw.nextStaffSeq)) {
    base.nextStaffSeq = Math.min(1e9, Math.max(1, Math.round(raw.nextStaffSeq)));
  }
  if (raw.managerLevels && typeof raw.managerLevels === 'object') {
    for (const [managerId, level] of Object.entries(raw.managerLevels)) {
      if (managerDefById(managerId) && isFiniteNumber(level)) {
        base.managerLevels[managerId] = Math.min(5, Math.max(1, Math.round(level)));
      }
    }
  }
  base.expansionsUnlocked = sanitizeExpansions(raw.expansionsUnlocked);
  // Loja construída em lote de setor implica setor desbloqueado: migração e
  // saneamento nunca roubam progresso já conquistado.
  for (const store of base.stores) {
    const sectorId = lotById(store.lotId)?.sectorId;
    if (sectorId && sectorId !== 'praca-inicial' && !sectorId.startsWith('pavimento-')
      && !base.expansionsUnlocked.includes(sectorId)) {
      base.expansionsUnlocked.push(sectorId);
    }
  }
  // Expansão comercial (Etapa 18): marcas desbloqueadas/estatísticas
  // saneadas; save anterior deriva das lojas construídas, sem contrato
  // retroativo. Antes de missões/reputação/economia lerem o estado.
  sanitizeCommercialState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 18 ? raw.commercial : null,
  );
  // Estacionamento/infraestrutura (Etapa 12): trilhas e preço saneados
  // ANTES das decorações, para vaga já expandida bloquear decoração
  // adulterada sobre ela. Save anterior migra zerado, sem receita retroativa.
  sanitizeParkingState(base, raw.parking);
  // Entretenimento (Etapa 14): evento ativo válido sobrevive ao recarregar
  // (objetivo/linha de base intactos, recompensa não duplica); inválido ou
  // expirado sai. Antes de missões/reputação/economia lerem o estado.
  sanitizeEntertainmentState(base, raw.entertainment, now);
  // Decorações do jogador (Etapa 11): saneadas contra as áreas já
  // desbloqueadas (setores acima) antes de missões/reputação lerem a
  // beleza — posição inválida ou sobreposta de save adulterado sai.
  sanitizeDecorations(base, raw.decorations);
  // Administração/departamentos (Etapa 15): saneia gestores/equipes/
  // automação/problemas e migra save anterior com equipe mínima nos
  // departamentos já merecidos, antes de missões/reputação/economia.
  sanitizeAdministrationState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 14 ? raw.administration : null,
    now,
  );
  // Marketing (Etapa 16): saneia campanhas/promoções/evento/inauguração,
  // espaços e histórico; ação expirada na ausência encerra com relatório
  // antes de missões/reputação/economia/offline lerem o estado.
  sanitizeMarketingState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 15 ? raw.marketing : null,
    now,
  );
  // Qualidade operacional (Etapa 17): saneia áreas/estruturas/pessoas/
  // ocorrências/infraestrutura; save anterior nasce com níveis honestos
  // conforme os departamentos, sem penalidade retroativa.
  sanitizeOperationsState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 16 ? raw.operations : null,
    now,
  );
  // Missões/conquistas (Prompt 08): saneia resgates/contadores e inicializa
  // o progresso retroativo do save antigo antes de calcular o nível (o XP
  // bônus de recompensas já resgatadas entra no nível, sem regredir).
  sanitizeMissionState(base, raw.missions);
  // Reputação (Prompt 09): save v8 saneia a pontuação persistida; save
  // antigo deriva do estado real (categoria/decorações correspondentes,
  // marcos já alcançados sem enxurrada de avisos). Antes do nível, porque
  // o XP lê a pontuação — e o nível guardado nunca regride.
  sanitizeReputationState(base, raw.reputation, computeEconomy(base), now);
  // Nível do shopping calculado pelo XP (Prompt 06), sem regredir o nível
  // guardado: save antigo com progresso suficiente já nasce desbloqueado.
  base.stats.mallLevel = effectiveMallLevel(base);
  // Ganhos offline (Prompt 10): só save v9 traz o bloco; save anterior
  // migra sem ganho retroativo (marco nasce agora). Pendente adulterada é
  // limitada ao que o shopping produziria no teto (ver offline.js).
  sanitizeOfflineState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 9 ? raw.offline : null,
    now,
    computeEconomy(base),
  );
  // Com reputação e nível efetivo já derivados, departamentos que só agora
  // cumprem os requisitos também abrem com equipe mínima (migração).
  syncAdministrationUnlocks(base, now);
  // Orientação (polimento): save anterior ao v17 é veterano — tutorial
  // concluído e descobertas já marcadas, sem perder nenhum progresso.
  sanitizeGuidanceState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 17 ? raw.guidance : null,
    { veteran: !(isFiniteNumber(raw.version) && raw.version >= 17) },
  );
  // Finanças avançadas (Etapa 19): só save v19 traz o bloco; save anterior
  // migra sem dívida/reserva e histórico começando agora. Saneamento por
  // último, com o saldo final conhecido (reserva nunca passa do saldo).
  sanitizeFinanceState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 19 ? raw.finance : null,
    now,
  );
  // Produtos/estoque (Etapa 20): só save v20 traz o bloco; save anterior
  // migra com estoque inicial incluso e reposição ligada, sem custo
  // retroativo. Depois das lojas/finanças (capacidade e saldo conhecidos).
  sanitizeInventoryState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 20 ? raw.inventory : null,
    now,
  );
  // Evolução profissional (Etapa 21): campos de carreira saneados em
  // funcionários/pessoas; save anterior deriva XP do nível/expMinutes.
  sanitizeCareerState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 21 ? raw.career : null,
  );
  // Mobilidade urbana (Etapa 23): só save v22 traz o bloco; save anterior
  // migra sem pontos/linhas/vias e sem custo retroativo.
  sanitizeMobilityState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 22 ? raw.mobility : null,
  );
  // Concorrência regional (Etapa 24): só save v23 traz o bloco; save
  // anterior migra com rivais na faixa do estágio atual, sem custo nem
  // penalidade retroativa. Por último: lê lojas/reputação já saneadas.
  sanitizeCompetitionState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 23 ? raw.competition : null,
    now,
  );
  // Visitantes especiais (Etapa 25): só save v24 traz o bloco; save
  // anterior migra sem visitas/fidelidade inventadas e sem custo.
  sanitizeSpecialVisitorsState(
    base,
    isFiniteNumber(raw.version) && raw.version >= 24 ? raw.specialVisitors : null,
    now,
  );
  // Calendário sazonal (Etapa 26): só save v25 traz o bloco; save anterior
  // nasce em 15 de novembro do ano 1, sem custo nem recompensa retroativa.
  sanitizeSeasonal(
    base,
    isFiniteNumber(raw.version) && raw.version >= 25 ? raw.seasonal : null,
    now,
  );
  if (isFiniteNumber(raw.createdAt)) base.createdAt = raw.createdAt;
  base.updatedAt = now;
  return base;
}

/** Carrega o save do storage injetado (localStorage no navegador). */
export function loadState(storage) {
  try {
    const text = storage?.getItem(SAVE_KEY);
    if (!text) return createInitialState();
    return sanitizeState(JSON.parse(text));
  } catch {
    // Save corrompido nunca pode impedir o jogo de abrir.
    return createInitialState();
  }
}

/** Persiste o estado; falhas de quota/modo privado são ignoradas. */
export function saveState(storage, state) {
  try {
    state.version = SAVE_VERSION;
    state.updatedAt = Date.now();
    // lastSeenAt espelha o último instante com o jogador presente
    // (state.offline.lastAccessAt, controlado pelo main): salvar com a aba
    // escondida/fechando NÃO pode empurrar o marco e apagar a ausência.
    if (state.economy) {
      state.economy.lastSeenAt = state.offline?.lastAccessAt ?? state.updatedAt;
    }
    storage?.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

