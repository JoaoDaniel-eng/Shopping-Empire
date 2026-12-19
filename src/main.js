// ─────────────────────────────────────────────────────────────────────────────
// Shopping Empire — ponto de entrada.
//
// Liga as camadas: estado (autosave) → sistemas (construção + economia) →
// cena 3D (mundo + visitantes) → câmera isométrica → HUD. Cada camada vive
// no seu módulo; aqui fica a fiação e o fluxo do jogador (selecionar loja,
// abrir o menu, posicionar a prévia, confirmar/cancelar a construção), o
// relógio econômico (tick por tempo real + recompensas flutuantes) e os
// eventos reais que alimentam missões/conquistas (Prompt 08).
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import './styles.css';
import {
  PANEL_CONTENT, categoryLabel, lotById, storeDefById,
} from './data/catalog.js';
import { formatMoney, loadState, saveState } from './state/gameState.js';
import {
  buildStore, catalogWithStatus, freeLots, isLotFree, isUnlocked,
  placementSectorBonus, storeDisplayName, validatePlacement,
} from './systems/construction.js';
import {
  brandOf, brandTierOf, commercialReport as buildCommercialReport,
  contractEffects, contractImprovement, contractOptionsFor,
  contractRequiredFor, filterCatalogEntries, isAnchorType, pendingContract,
  signContract, sizeOf, syncCommercialUnlocks,
} from './systems/commercial.js';
import {
  architectureReport as buildArchitectureReport, architectureStage,
  buyArchitectureUpgrade, buyFloor, isFloorUnlocked, unlockedFloor,
} from './systems/floors.js';
import { FLOOR_HEIGHT, floorLabel } from './data/floorsConfig.js';
import {
  buyExpansion, cameraBoundsFor, expansionReport as expansionStates,
  mallStage, overviewFor, sectorBonusFor,
} from './systems/expansion.js';
import { sectorById } from './data/expansionConfig.js';
import {
  accrueEconomy, computeEconomy, estimateCandidate,
  ledgerTotals, projectStaffChange, projectStoreChange,
} from './systems/economy.js';
import {
  buyOfflineUpgrade, collectOfflineEarnings, formatOfflineDuration,
  markOfflineDeparture, offlineReport, prepareOfflineAbsence,
  prepareOfflineReturn, touchOfflinePresence,
} from './systems/offline.js';
import {
  buySpecialUpgrade, levelUpgradeCost, specialUpgradeStates,
  upgradeStoreLevel, visualMilestonesFor, MAX_STORE_LEVEL,
} from './systems/upgrades.js';
import {
  mallProgress, syncMallProgression,
} from './systems/progression.js';
import {
  categoryForScore, popularityFor, reputationReport as buildReputationReport,
  storeRating, syncReputation, visitorSatisfaction,
} from './systems/reputation.js';
import { UPGRADES_CONFIG } from './data/upgradesConfig.js';
import {
  candidatePool, effectScale, employeeSalary, fireEmployee, hireCandidate,
  isRoleUnlocked, maxStaffFor, roleRequirementLabel, rosterForInstance,
  storeStaffSummary, upgradeCostFor, upgradeEmployee, validateHire,
} from './systems/staff.js';
import { STAFF_CONFIG, STAFF_ROLES, managerDefById, staffRoleById } from './data/staffConfig.js';
import { ECONOMY_CONFIG } from './data/economyConfig.js';
import {
  claimMissionReward, collectMissionNotifications, ensureDailyMissions,
  missionReport, recordMissionEvent, syncMissionStats,
} from './systems/missions.js';
import {
  buyDecoration, decorationAreaAt, decorationBaseY, decorationEffects,
  decorationReport as buildDecorationReport, decorationSectorBonus,
  moveDecoration, placedDecorations, rotatePoint, sellDecoration,
  snapDecorationPosition, validateDecorationPlacement,
} from './systems/decoration.js';
import { DECORATION_CONFIG, decorationDefById } from './data/decorationConfig.js';
import {
  buyParkingUpgrade, parkingSlots, parkingTrackStates, setParkingPrice,
} from './systems/parking.js';
import { PARKING_AREAS, PARKING_PRICES, parkingAreaById } from './data/parkingConfig.js';
import { buyMobility } from './systems/mobility.js';
import {
  claimCompetitiveEvent, competitionReport as buildCompetitionReport,
  startCompetitiveCampaign,
} from './systems/competition.js';
import {
  claimOpportunity, specialVisitorsReport as buildSpecialReport,
  startSpecialEvent, toggleRelationshipBenefit,
} from './systems/specialVisitors.js';
import { VISITOR_KINDS } from './data/specialVisitorsConfig.js';
import {
  claimSeasonalReward, organizeSeasonalEvent, seasonalReport as buildSeasonalReport,
  seasonalSceneState, startSeasonalActivity, startSeasonalCampaign,
  toggleSeasonalCosmetic,
} from './systems/seasonal.js';
import { busStopById } from './data/mobilityConfig.js';
import {
  attractionMetaOf, entertainmentDiversity, eventCatalogReport,
  startEntertainmentEvent, syncEntertainmentEvent,
} from './systems/entertainment.js';
import { entertainmentGroupLabel } from './data/entertainmentConfig.js';
import {
  administrationReport as buildAdministrationReport,
  administrationReturnSummary, buyDepartmentUpgrade, fireDepartmentManager,
  fireDepartmentStaff, hireDepartmentManager, hireDepartmentStaff,
  resolveAdministrationProblem, runAdministrationAutomation,
  setDepartmentAutomation, syncAdministration, upgradeDepartmentManager,
} from './systems/administration.js';
import {
  buyAdSpace, marketingEffects, marketingReport as buildMarketingReport,
  registerOpening, startCampaign, startOpening, startPromoEvent,
  startPromotion, syncMarketing,
} from './systems/marketing.js';
import { createMarketingLayer } from './scene/marketingLayer.js';
import {
  applyOfflineOperations, assignOperationStaff, assignPersonArea,
  buySecurityInfra, operationsReport as buildOperationsReport,
  performMaintenance, resolveOccurrence, setOperationsAutomation,
  syncOperations,
} from './systems/operations.js';
import { createOperationsLayer } from './scene/operationsLayer.js';
import {
  collectDiscoveryNotices, nextObjective, recordTutorialAction,
  restartTutorial, skipTutorial, tutorialReport, unlockCandidates,
} from './systems/guidance.js';
import {
  compareSaves, fetchCloudSave, formatSaveDate, getCloudCode, normalizeCode,
  pushCloudSave, registerCloudCode, setCloudCode, CLOUD_SYNC_KEY,
} from './systems/cloudSave.js';
import {
  closeReserve, createReserve, depositReserve, financeCenterReport,
  payNextInstallmentEarly, settleLoan, syncFinance, takeLoan,
  withdrawReserve,
} from './systems/finance.js';
import { spendableMoney } from './systems/financeCore.js';
import {
  bestSupplierFor, buyDisplayUpgrade, buyStorageUpgrade, inventoryReport,
  placeOrder, productTargetQty, setAutoRestock, setProductPrice,
  startStorePromo, storeInventoryEntry,
} from './systems/inventory.js';
import { productsForType } from './data/productsConfig.js';
import {
  careerReport, careerTierOf, promotionAvailability, promoteEmployee,
  setShift, skillCountOf, startTraining, trackForEmployee,
  trainingAvailability, xpProgress,
} from './systems/career.js';
import { SKILL_TRACKS, TRAININGS, skillDefOf } from './data/careerConfig.js';
import { createWorld } from './scene/world.js';
import { createVisitors } from './scene/visitors.js';
import { createSeasonalLayer } from './scene/seasonalLayer.js';
import { createStaffFigures } from './scene/staffFigures.js';
import { IsometricCamera } from './camera/isometricCamera.js';
import { createHud } from './ui/hud.js';
import {
  generateDecorationThumbnails, generateStoreThumbnails,
} from './ui/storeThumbnails.js';
import { THUMBNAIL_DATA } from './ui/thumbnailData.js';
import { DECORATION_THUMBNAIL_DATA } from './ui/decorationThumbnailData.js';

const canvas = document.getElementById('game-canvas');
const savedText = window.localStorage.getItem('shopping-empire-save');
const state = loadState(window.localStorage);
const hadSave = Boolean(savedText);
// Save anterior ao Prompt 09: a reputação foi derivada do estado real na
// migração — o jogador recebe um resumo único ao abrir (sem enxurrada).
let migratedReputation = false;
let migratedOffline = false;
let migratedDecoration = false;
let migratedParking = false;
let migratedArchitecture = false;
let migratedEntertainment = false;
let migratedAdministration = false;
let migratedMarketing = false;
let migratedOperations = false;
try {
  const savedVersion = JSON.parse(savedText)?.version ?? 1;
  migratedReputation = hadSave && savedVersion < 8;
  migratedOffline = hadSave && savedVersion < 9;
  migratedDecoration = hadSave && savedVersion < 10;
  migratedParking = hadSave && savedVersion < 11;
  migratedArchitecture = hadSave && savedVersion < 12;
  migratedEntertainment = hadSave && savedVersion < 13;
  migratedAdministration = hadSave && savedVersion < 14;
  migratedMarketing = hadSave && savedVersion < 15;
  migratedOperations = hadSave && savedVersion < 16;
} catch {
  migratedReputation = false; migratedOffline = false; migratedDecoration = false;
  migratedParking = false; migratedArchitecture = false; migratedEntertainment = false;
  migratedAdministration = false; migratedMarketing = false;
  migratedOperations = false;
}
// Retorno (Prompt 10): a ausência desde o último acesso vira UMA recompensa
// pendente registrada no save (painel após a HUD montar), é creditada em
// silêncio se for curta, ou nada acontece. Save migrado não ganha nada
// retroativo. Os relógios partem do agora — recarregar nunca duplica.
const offlineReturn = prepareOfflineReturn(state);
// Automação administrativa não age com o jogo fechado: ao voltar, só resume
// o que revisaria agora dentro dos limites (sem contratação retroativa).
// Qualidade operacional offline (Etapa 17): evolução limitada e
// proporcional, sem ocorrência nova nem penalidade desproporcional.
const operationsOffline = hadSave && !migratedOperations
  ? applyOfflineOperations(
    state,
    offlineReturn.calculation?.absenceMs ?? offlineReturn.pending?.absenceMs ?? 0,
  )
  : null;
const administrationReturn = hadSave
  && (offlineReturn.calculation?.absenceMs ?? offlineReturn.pending?.absenceMs ?? 0) >= 30000
  ? administrationReturnSummary(state)
  : null;

// ── Renderizador ─────────────────────────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcdeeda, 215, 380);

const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 560);

// ── Luz natural: céu + sol quente com sombras suaves ────────────────────────
const hemisphere = new THREE.HemisphereLight(0xbfe6ff, 0x8fbf6f, 0.95);
scene.add(hemisphere);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.5);
sun.position.set(38, 52, 24);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
// Área de sombra controlada (Prompt 07): acompanha o alvo da câmera e o
// zoom, em vez de cobrir o mapa inteiro — sombra nítida perto, sem custo
// de renderizar sombra do complexo todo. Qualidade Média desliga sombras.
sun.shadow.camera.left = -55;
sun.shadow.camera.right = 55;
sun.shadow.camera.top = 55;
sun.shadow.camera.bottom = -55;
sun.shadow.camera.near = 5;
sun.shadow.camera.far = 220;
scene.add(sun.target);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.6;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xd6ecff, 0.35);
fill.position.set(-30, 26, -20);
scene.add(fill);

// ── Mundo (com as lojas do save) e visitantes ───────────────────────────────
const world = createWorld();
scene.add(world.group);
world.setExpansions(state.expansionsUnlocked);
world.setMallStage(mallStage(state).index);
world.setMissionDecorations(state.missions?.decorations ?? []);
world.setReputationDecorations(state.reputation?.decorations ?? []);
world.setStores(state.stores);
const marketingLayer = createMarketingLayer();
scene.add(marketingLayer.group);
const operationsLayer = createOperationsLayer();
scene.add(operationsLayer.group);
const visitors = createVisitors();
const seasonalLayer = createSeasonalLayer();
scene.add(seasonalLayer.group);
visitors.setUnlockedSectors(state.expansionsUnlocked);
visitors.setPopularity(popularityFor(state).score);
scene.add(visitors.group);
// Funcionários de uniforme em frente às lojas (Prompt 05).
const staffFigures = createStaffFigures();
scene.add(staffFigures.group);
staffFigures.setStores(state.stores);

// ── Shopping fechado, andares e circulação vertical (Etapa 13) ─────────────
let activeFloor = 0;
let hudRef = null;
function architectureScenario() {
  const stage = architectureStage(state);
  return {
    stage: stage.index,
    floorsUnlocked: unlockedFloor(state),
    upgrades: { ...state.architecture.upgrades },
    activeFloor,
  };
}
function syncFloorVisitors(report = computeEconomy(state)) {
  visitors.setFloorScenario({
    stores: state.stores.map((instance) => {
      const lot = lotById(instance.lotId);
      return {
        id: instance.id, floor: instance.floor ?? 0,
        x: lot?.x ?? 0, z: lot?.z ?? 0, rotationY: lot?.rotationY ?? 0,
      };
    }),
    floorsUnlocked: unlockedFloor(state),
    activeFloor,
    queueLevel: report.circulation?.queueLevel ?? 0,
    escalatorSpeed: 1 + (state.architecture.upgrades.escadasRolantes ?? 0) * 0.22,
    elevatorSpeed: 1 + (state.architecture.upgrades.elevadores ?? 0) * 0.18,
  }, {
    getY: () => world.elevatorY,
    setFloor: (floor) => world.setElevatorFloor(floor),
  });
}
function syncArchitectureScene() {
  world.setArchitecture(architectureScenario());
  staffFigures.setStores(state.stores, activeFloor);
  staffFigures.setDepartments(
    buildAdministrationReport(state), activeFloor, buildOperationsReport(state),
  );
  operationsLayer.setOperations(buildOperationsReport(state), activeFloor);
  syncFloorVisitors();
  if (hudRef) hudRef.updateFloorSelector(architectureReport());
}
function architectureReport() {
  const report = computeEconomy(state);
  return {
    ...buildArchitectureReport(state, state.stats.mallLevel, report.footTrafficPerMin),
    activeFloor,
  };
}
function selectFloor(floor, { focus = true } = {}) {
  if (!isFloorUnlocked(state, floor)) {
    hudRef?.openArchitecturePanel();
    hudRef?.showToast(
      `O ${floorLabel(floor)} ainda não foi construído — veja custo e requisitos no painel de arquitetura.`,
      { error: true, ms: 5200 },
    );
    return { ok: false, reason: 'andar-bloqueado' };
  }
  if (placement) cancelPlacement({ silent: true });
  if (decorationPlacement) cancelDecorationPlacement({ silent: true });
  activeFloor = floor;
  cameraControl.setFloorHeight(floor, floor * FLOOR_HEIGHT);
  if (focus) cameraControl.focusOn(0, floor === 0 ? 2 : -2, floor === 0 ? null : 58);
  deselectStore();
  deselectDecoration();
  syncArchitectureScene();
  syncDecorationScene();
  hudRef?.refreshBuildMenu();
  hudRef?.refreshDecorMenu();
  hudRef?.updateArchitecturePanel();
  return { ok: true, floor };
}
function buyFloorAction(floor) {
  accrueEconomy(state);
  syncProgression({ announce: false });
  const result = buyFloor(state, floor, state.stats.mallLevel);
  if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 6000 });
    hud.updateArchitecturePanel();
    return result;
  }
  recordMissionEvent(state, 'floor');
  registerOpening(state, {
    key: `andar:${floor}`, label: result.label, kind: 'andar',
  });
  const mallSync = syncProgression({ announce: false });
  refreshEconomyHud();
  saveNow();
  hud.showToast(
    `${result.label} construído! 6 lotes novos, átrio, escada rolante, elevador panorâmico e escada convencional (+${result.xp} XP)${mallLevelUpText(mallSync)}`,
    { ms: 7000, priority: true },
  );
  syncMissions({ announce: true });
  selectFloor(floor);
  hud.openArchitecturePanel();
  return result;
}
function floorAction(floor) {
  if (isFloorUnlocked(state, floor)) return selectFloor(floor);
  return buyFloorAction(floor);
}
function buyArchitectureAction(trackId) {
  accrueEconomy(state);
  const result = buyArchitectureUpgrade(state, trackId);
  if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 5600 });
    hud.updateArchitecturePanel();
    return result;
  }
  recordMissionEvent(state, 'architecture');
  const mallSync = syncProgression({ announce: false });
  syncArchitectureScene();
  refreshEconomyHud();
  hud.updateArchitecturePanel();
  saveNow();
  hud.showToast(
    `${result.track.label} nível ${result.level}/${result.track.maxLevel}! Satisfação da arquitetura +${result.effects.satisfactionBonus} · popularidade +${result.effects.popularityBonus}${mallLevelUpText(mallSync)}`,
    { ms: 6200, priority: true },
  );
  syncMissions({ announce: true });
  return result;
}

// ── Autosave (com respiro para não gravar a cada pixel de arrasto) ──────────
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    // Heartbeat de presença: enquanto a aba está visível, o marco de
    // último acesso acompanha o agora (fechamento inesperado perde só
    // segundos). Escondida, o marco fica congelado no início da ausência.
    if (!document.hidden) touchOfflinePresence(state);
    state.camera = cameraControl.snapshot();
    saveState(window.localStorage, state);
    scheduleCloudPush();
  }, 450);
}
function saveNow({ touchPresence = true } = {}) {
  clearTimeout(saveTimer);
  if (touchPresence && !document.hidden) touchOfflinePresence(state);
  state.camera = cameraControl.snapshot();
  saveState(window.localStorage, state);
  scheduleCloudPush();
}

// ── Save na nuvem (código de jogador; local continua fonte offline) ───────
let cloudPushTimer = null;
let cloudLastSync = Number(window.localStorage.getItem(CLOUD_SYNC_KEY)) || 0;
function scheduleCloudPush() {
  if (!getCloudCode(window.localStorage)) return;
  clearTimeout(cloudPushTimer);
  cloudPushTimer = setTimeout(() => { pushToCloud({ quiet: true }); }, 60000);
}
async function pushToCloud({ quiet = false } = {}) {
  const code = getCloudCode(window.localStorage);
  if (!code) {
    if (!quiet) hud.showToast('Ative o save na nuvem primeiro para gerar seu código.', { ms: 4500 });
    return false;
  }
  try {
    saveState(window.localStorage, state);
    const result = await pushCloudSave(code, state);
    cloudLastSync = result.updatedAt;
    window.localStorage.setItem(CLOUD_SYNC_KEY, String(cloudLastSync));
    if (!quiet) hud.showToast('Save enviado para a nuvem. ☁️', { ms: 4000 });
    return true;
  } catch (error) {
    if (!quiet) hud.showToast(`Não deu para enviar à nuvem: ${error.message} Seu save local está seguro.`, { ms: 6000 });
    return false;
  }
}
async function pullFromCloud() {
  const code = getCloudCode(window.localStorage);
  if (!code) {
    hud.showToast('Ative o save na nuvem ou informe um código de outro aparelho.', { ms: 5000 });
    return;
  }
  try {
    const record = await fetchCloudSave(code);
    if (!record) {
      hud.showToast('Ainda não há save na nuvem para este código. Use "Enviar agora".', { ms: 5500 });
      return;
    }
    const cloudAt = record.clientUpdatedAt || record.updatedAt;
    const comparison = compareSaves(state.updatedAt, record);
    const label = comparison === 'nuvem-mais-nova' ? 'A nuvem está MAIS NOVA'
      : comparison === 'local-mais-novo' ? 'Este aparelho está MAIS NOVO que a nuvem'
        : 'Os dois saves têm praticamente a mesma data';
    const ok = window.confirm(
      `${label}.\n\nNuvem: ${formatSaveDate(cloudAt)}\nEste aparelho: ${formatSaveDate(state.updatedAt)}\n\nBaixar o save da nuvem e substituir o deste aparelho?`,
    );
    if (!ok) return;
    window.localStorage.setItem('shopping-empire-save', JSON.stringify(record.save));
    window.localStorage.setItem(CLOUD_SYNC_KEY, String(record.updatedAt));
    hud.showToast('Save da nuvem baixado. Recarregando o shopping…', { ms: 3000 });
    setTimeout(() => window.location.reload(), 900);
  } catch (error) {
    hud.showToast(`Não deu para baixar da nuvem: ${error.message}`, { ms: 6000 });
  }
}
function cloudStatusText() {
  const code = getCloudCode(window.localStorage);
  if (!code) return 'Desativado neste aparelho';
  return `Código ${code}${cloudLastSync ? ` · último envio ${formatSaveDate(cloudLastSync)}` : ''}`;
}

// ── Ganhos offline: saída, segundo plano e retorno (Prompt 10) ─────────────
// Ao esconder/fechar: credita o online até o instante da saída, congela o
// marco de último acesso e salva na hora (pagehide cobre o celular). Sem
// depender de temporizador em segundo plano: o tick não credita escondido.
let hiddenSince = null;
let departureSavedAt = null;
function handleDeparture() {
  const now = Date.now();
  if (departureSavedAt && now - departureSavedAt < 1000) return;
  departureSavedAt = now;
  if (!document.hidden) accrueEconomy(state, now);
  markOfflineDeparture(state, hiddenSince ?? now);
  saveNow({ touchPresence: false });
}
window.addEventListener('pagehide', handleDeparture);
window.addEventListener('beforeunload', handleDeparture);
document.addEventListener('visibilitychange', () => {
  const now = Date.now();
  if (document.hidden) {
    accrueEconomy(state, now); // online até o instante de esconder
    hiddenSince = now;
    markOfflineDeparture(state, now);
    refreshEconomyHud();
    saveNow({ touchPresence: false });
    return;
  }
  if (hiddenSince === null) return;
  const from = hiddenSince;
  hiddenSince = null;
  departureSavedAt = null;
  if (now - from <= ECONOMY_CONFIG.offline.backgroundGraceMs) {
    // Troca rápida de aba: conta como jogo aberto, sem punição.
    accrueEconomy(state, now);
    touchOfflinePresence(state, now);
    refreshEconomyHud();
    saveNow();
    return;
  }
  // Segundo plano por muito tempo: mesma regra offline do retorno.
  afterOfflineReturn(prepareOfflineAbsence(state, from, now, 'segundo-plano'));
});

/** Depois de preparar um retorno: salva a pendente e mostra painel/aviso. */
function afterOfflineReturn(result) {
  refreshEconomyHud();
  hud.updateFinancePanel();
  syncMissions({ announce: true });
  saveNow(); // pendente gravada ANTES de o painel aparecer
  if (result.showPanel && result.pending) {
    hud.showOfflineReturn(result.pending);
  } else if (result.status === 'collected-silent' && result.collected) {
    hud.showToast(
      `Enquanto você esteve fora (${formatOfflineDuration(result.collected.absenceMs)}), o shopping faturou +${formatMoney(result.collected.net)}.`,
      { ms: 5200, priority: true },
    );
  }
  return result;
}

/** Coleta a recompensa offline pendente (uma única vez). */
function collectOfflineAction() {
  const result = collectOfflineEarnings(state);
  // Parcelas que venceram na ausência debitam do ganho coletado (Etapa 19).
  if (result.ok) syncFinance(state);
  if (!result.ok) {
    hud.hideOfflineReturn();
    hud.showToast('Nenhuma recompensa offline esperando — nada foi creditado de novo.', { error: true });
    hud.updateFinancePanel();
    return result;
  }
  hud.hideOfflineReturn();
  const mallSync = syncProgression({ announce: false });
  refreshEconomyHud();
  hud.updateFinancePanel();
  hud.updateMallPanel();
  saveNow();
  hud.showToast(
    `Ganhos offline coletados: +${formatMoney(result.collected.net)} de ${formatOfflineDuration(result.collected.countedMs)} contabilizados${mallLevelUpText(mallSync)}`,
    { ms: 5600, priority: true },
  );
  syncMissions({ announce: true });
  return result;
}

/** Compra uma melhoria offline (teto de acumulação ou eficiência). */
function buyOfflineUpgradeAction(track) {
  accrueEconomy(state);
  const result = buyOfflineUpgrade(state, track);
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    hud.updateFinancePanel();
    return result;
  }
  refreshEconomyHud();
  hud.updateFinancePanel();
  saveNow();
  hud.showToast(
    track === 'cap'
      ? `Tempo máximo de ausência ampliado para ${result.capHours}h!`
      : `Eficiência offline melhorada: +${Math.round(result.efficiencyBonus * 100)} pontos percentuais das melhorias.`,
    { ms: 5200, priority: true },
  );
  return result;
}

// ── Seleção de loja ──────────────────────────────────────────────────────────
let selectedStoreId = null;

function automationText(summary) {
  if (summary.automationComplete) {
    return `Equipe completa — loja automatizada: +${Math.round(STAFF_CONFIG.automation.salesBonus * 100)}% de vendas e +${Math.round(STAFF_CONFIG.automation.capacityBonus * 100)}% de capacidade, aplicados automaticamente.`;
  }
  const missing = STAFF_ROLES
    .filter((role) => (summary.roleCounts[role.id] ?? 0) === 0)
    .map((role) => role.label.toLowerCase());
  return `Automatização: faltam ${missing.join(', ')} para a equipe completa (+${Math.round(STAFF_CONFIG.automation.salesBonus * 100)}% de vendas).`;
}

function storeDetails(instance) {
  const def = storeDefById(instance.typeId);
  const lot = lotById(instance.lotId);
  const econ = computeEconomy(state).stores.find((s) => s.storeId === instance.id);
  const summary = storeStaffSummary(state, instance);
  // Avaliação da loja 0–100 (Prompt 09) com os fatores que mais pesam.
  const rating = econ ? storeRating(econ, instance) : null;
  const ratingTopFactors = rating
    ? [...rating.factors]
      .filter((f) => f.id !== 'base')
      .sort((a, b) => (b.points / b.max) - (a.points / a.max))
      .slice(0, 2)
      .map((f) => `${f.label.toLowerCase()} (${f.detail})`)
      .join(' · ')
    : '';
  return {
    storeId: instance.id,
    name: storeDisplayName(instance),
    floor: instance.floor ?? 0,
    floorLabel: floorLabel(instance.floor ?? 0),
    kind: def.kind,
    categoryLabel: categoryLabel(def.category),
    description: def.description,
    level: instance.level,
    cost: def.cost,
    capacity: def.capacity,
    staffBase: def.staffBase,
    employees: econ?.employees ?? summary.headcount,
    employeesLabel: `${summary.headcount}/${summary.maxStaff}`,
    automationComplete: summary.automationComplete,
    automationText: automationText(summary),
    customersPerMin: econ?.customersPerMin ?? 0,
    salesPerMin: econ?.salesPerMin ?? 0,
    rentPerMin: econ?.rentPerMin ?? 0,
    expensesPerMin: econ?.expensesPerMin ?? 0,
    netPerMin: econ?.netPerMin ?? 0,
    potentialSalesPerMin: econ?.potentialSalesPerMin ?? 0,
    satisfaction: econ?.satisfaction ?? 0,
    rating: rating ? { ...rating, topFactors: ratingTopFactors } : null,
    productivity: econ?.productivity ?? 1,
    vacanciesLabel: `${summary.vacancies} livre(s)`, 
    lotLabel: lot?.label ?? instance.lotId,
    sectorBonusActive: Boolean(econ?.sectorBonusActive),
    sectorText: econ?.sectorName
      ? (econ.sectorBonusActive
        ? `Bônus do ${econ.sectorName} ativo: +${econ.sectorSalesBonusPercent}% de vendas e +${econ.sectorSatisfactionBonus} de satisfação (categoria combinando com o setor).`
        : `No ${econ.sectorName} (${econ.sectorIdentity}) sem bônus de setor — o bônus vale para lojas de ${econ.sectorIdentity}.`)
      : null,
    floorText: (instance.floor ?? 0) > 0
      ? `${floorLabel(instance.floor)} · atratividade do pavimento ${Math.round((econ?.floorAttractivenessFactor ?? 0) * 100)}% do térreo (circulação e arquitetura melhoram). Filial com equipe, nível e receita próprios.`
      : null,
    decorText: (econ?.decorCountInSector ?? 0) > 0
      ? `Decoração do setor: ${econ.decorCountInSector} objeto(s) · +${econ.decorSalesBonusPercent.toLocaleString('pt-BR')}% de vendas e +${econ.decorSatisfactionBonus.toLocaleString('pt-BR')} de satisfação nesta loja.`
      : null,
    attraction: econ?.attraction ?? null,
    attractionText: econ?.attraction
      ? `Atração de ${entertainmentGroupLabel(econ.attraction.group).toLowerCase()}: ${Math.round(econ.attraction.occupancy)}/${Math.round(econ.attraction.sessionCapacity)} visitantes na sessão, fila de ${Math.round(econ.attraction.queueVisitors)} (espera ${econ.attraction.waitMinutes < 1 ? 'sem espera' : `~${econ.attraction.waitMinutes.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} min`}). Equipe, nível e melhorias especiais próprias aumentam a capacidade e fazem a fila andar.`
      : null,
    status: 'Aberta',
    commercial: commercialDetails(instance),
  };
}

/** Marca/porte/prestígio/contrato da loja para o painel (Etapa 18). */
function commercialDetails(instance) {
  const def = storeDefById(instance.typeId);
  const brand = brandOf(instance.typeId);
  const fx = contractEffects(instance);
  const improvement = contractImprovement(state, instance);
  return {
    brand,
    tier: brandTierOf(instance.typeId),
    size: sizeOf(brand.size),
    anchor: isAnchorType(instance.typeId),
    contractRequired: contractRequiredFor(instance.typeId),
    contract: instance.contract ? {
      active: fx.active,
      expired: fx.expired,
      optionName: fx.option?.name ?? instance.contract.optionId,
      remainingMinutes: fx.remainingMinutes,
      improvement,
    } : null,
    contractOptions: contractOptionsFor(state, def, instance).map((option) => {
      const pending = pendingContract(state, def, option.id);
      const projection = projectStoreChange(state, instance.id, (cloned) => {
        const target = cloned.stores.find((store) => store.id === instance.id);
        if (target && pending) target.contract = pending.contract;
      });
      const delta = projection.mallNetDeltaPerMin;
      return {
        ...option,
        discountPercent: improvement.discountPercent,
        improvementReasons: improvement.reasons,
        canAfford: spendableMoney(state) >= option.fee,
        actionLabel: fx.active || fx.expired
          ? 'Renovar com esta opção' : 'Assinar contrato',
        projection: {
          netPerMin: projection.afterNetPerMin,
          deltaNetPerMin: delta,
          paybackMinutes: delta > 0.01 ? option.fee / delta : null,
        },
      };
    }),
  };
}

/** Assina/renova contrato pelo painel da loja (projeção já exibida). */
function signContractAction(storeId, optionId) {
  accrueEconomy(state);
  const result = signContract(state, storeId, optionId);
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    return result;
  }
  recordMissionEvent(state, 'contract');
  const instance = state.stores.find((store) => store.id === storeId);
  refreshEconomyHud();
  hud.updateFinancePanel();
  if (instance) hud.openStorePanel(storeDetails(instance));
  saveNow();
  hud.showToast(
    `Contrato ${result.renewing ? 'renovado' : 'assinado'} com ${brandOf(result.def.id).name}: ${result.option.name} por ${result.contract ? Math.round((result.contract.expiresAt - result.contract.signedAt) / 60000) : 240} min de jogo (instalação ${formatMoney(result.fee)}).`,
    { ms: 5600, priority: true },
  );
  syncMissions({ announce: true });
  return result;
}

/** Relatório completo da central financeira (economy.js + finance.js). */
function financeReport(options = {}) {
  const report = computeEconomy(state);
  const popularity = popularityFor(state);
  const trafficWithoutPopularity = popularity.trafficFactor > 0
    ? report.footTrafficPerMin / popularity.trafficFactor
    : report.footTrafficPerMin;
  return {
    money: state.stats.money,
    footTrafficPerMin: report.footTrafficPerMin,
    stores: report.stores,
    totals: report.totals,
    ledger: ledgerTotals(state.economy),
    // Prompt 09: popularidade e satisfação consistentes com o fluxo real.
    popularity: {
      ...popularity,
      extraVisitorsPerMin: report.footTrafficPerMin - trafficWithoutPopularity,
    },
    visitorSatisfaction: visitorSatisfaction(state, report).score,
    offline: offlineReport(state, report),
    parking: report.parking,
    beauty: decorationEffects(state),
    entertainment: report.entertainment,
    administration: administrationReportForHud({ projections: false }),
    attractionRevenuePerMin: report.totals.attractionRevenuePerMin,
    attractionSharePercent: report.totals.attractionSharePercent,
    reputationScore: state.stats.reputation,
    reputationCategory: categoryForScore(state.stats.reputation).label,
    // Etapa 19: central financeira completa (saúde, crédito, relatórios,
    // histórico, investimentos e reservas) dos mesmos números reais.
    center: financeCenterReport(state, {
      report,
      periodId: options.periodId ?? '60min',
      historyCategory: options.historyCategory ?? 'todas',
      historyPeriodId: options.historyPeriodId ?? 'tudo',
      includeOpportunities: !options.tab || options.tab === 'investimentos',
    }),
  };
}

/** Exposição 3D do estoque: prateleira cheia/vazia acompanha o estoque real. */
function syncInventoryScene() {
  const report = inventoryReport(state);
  world.setInventoryDisplay?.(report.stores.map((store) => ({
    storeId: store.storeId,
    typeId: store.typeId,
    category: store.category,
    display: store.products[0]?.display ?? 'prateleira',
    fillRatio: store.fillRatio,
    outCount: store.outCount,
    displayLevel: store.displayLevel,
  })));
  // Entregadores (Etapa 22): um por pedido pendente, até a loja do pedido.
  const pending = (state.inventory?.orders ?? [])
    .filter((order) => order.status === 'pendente')
    .slice(0, 4)
    .map((order) => {
      const instance = state.stores.find((s) => s.id === order.storeId);
      const lot = instance ? lotById(instance.lotId) : null;
      return lot ? {
        storeId: order.storeId, x: lot.x, z: lot.z,
        rotationY: lot.rotationY ?? 0, floor: instance.floor ?? 0,
      } : null;
    })
    .filter(Boolean);
  visitors.setDeliveryScenario(pending);
}

/** Ações do painel de estoque (Etapa 20): pedido/preço/promo/automação. */
function inventoryAction(action) {
  accrueEconomy(state);
  const now = Date.now();
  const instance = state.stores.find((s) => s.id === action.storeId);
  const def = instance ? storeDefById(instance.typeId) : null;
  let result = null;
  let successText = '';
  if (action.kind === 'order' && def) {
    const supplier = action.supplierId
      ?? bestSupplierFor(state, def.category)?.id;
    result = placeOrder(state, {
      storeId: action.storeId, supplierId: supplier,
      items: { [action.productId]: Math.max(1, Math.round(action.qty || 0)) },
    }, now);
    if (result.ok) {
      successText = `Pedido feito para ${def.name}: ${result.units} un por ${formatMoney(result.cost)} — chega em ~${result.order.leadMinutes} min de jogo.`;
    }
  } else if (action.kind === 'restock' && def && instance) {
    const entry = storeInventoryEntry(state, instance.id);
    const items = {};
    for (const product of productsForType(def)) {
      const target = productTargetQty(def, instance, entry, product, entry?.auto?.targetRatio ?? 0.75);
      const current = Math.floor(entry?.products?.[product.id]?.qty ?? 0);
      if (target > current) items[product.id] = target - current;
    }
    const supplier = action.supplierId ?? bestSupplierFor(state, def.category)?.id;
    result = placeOrder(state, {
      storeId: action.storeId, supplierId: supplier, items,
    }, now);
    if (result.ok) {
      successText = `Reposição de ${def.name} a caminho: ${result.units} un por ${formatMoney(result.cost)} (~${result.order.leadMinutes} min).`;
    }
  } else if ((action.kind === 'price-up' || action.kind === 'price-down') && def) {
    const entry = storeInventoryEntry(state, action.storeId);
    const current = entry?.products?.[action.productId]?.price ?? 0;
    const next = current * (action.kind === 'price-up' ? 1.1 : 0.9);
    result = setProductPrice(state, action.storeId, action.productId, next, now);
    if (result.ok) successText = `Preço ajustado para R$ ${result.price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} — a demanda responde na hora.`;
  } else if (action.kind === 'promo') {
    result = startStorePromo(state, action.storeId, action.discount, now);
    if (result.ok) successText = `Promoção de −${Math.round(action.discount * 100)}% ativa por 30 min de jogo em ${def?.name ?? 'loja'}: preço menor, demanda maior.`;
  } else if (action.kind === 'auto') {
    result = setAutoRestock(state, action.storeId, { enabled: action.enabled }, now);
    if (result.ok) successText = action.enabled
      ? `Reposição automática ligada em ${def?.name}: pede sozinha abaixo do mínimo, respeitando saldo e capacidade.`
      : `Reposição automática desligada em ${def?.name}: você repõe manualmente.`;
  } else if (action.kind === 'auto-config') {
    result = setAutoRestock(state, action.storeId, action.settings ?? {}, now);
    if (result.ok) successText = 'Limites da reposição automática atualizados.';
  } else if (action.kind === 'storage') {
    result = buyStorageUpgrade(state, action.storeId, now);
    if (result.ok) successText = `Armazenamento de ${def?.name} nível ${result.level}: +35% de capacidade de estoque.`;
  } else if (action.kind === 'display') {
    result = buyDisplayUpgrade(state, action.storeId, now);
    if (result.ok) successText = `Exposição de ${def?.name} nível ${result.level}: vitrine mais bonita, demanda +2%.`;
  }
  if (result && !result.ok) {
    hud.showToast(result.message ?? 'Não deu para fazer isso agora.', { error: true, ms: 5600 });
  } else if (successText) {
    hud.showToast(successText, { ms: 5200 });
  }
  refreshEconomyHud();
  syncInventoryScene();
  hud.setInventoryBadge(inventoryReport(state).totals.outCount);
  syncMissions({ announce: true });
  saveNow();
  return result;
}

/** Ações da central financeira (Etapa 19): empréstimo/reserva com toast. */
function financeAction(action, payload = {}) {
  accrueEconomy(state);
  let result = null;
  let successText = '';
  if (action === 'take-loan') {
    result = takeLoan(state, payload.tierId);
    if (result.ok) {
      successText = `Empréstimo contratado: +${formatMoney(result.loan.principal)} no caixa. `
        + `${result.loan.installments} parcelas de ${formatMoney(result.loan.installmentAmount)} a cada 15 min de jogo `
        + `(custo total ${formatMoney(result.loan.totalDue)}).`;
    }
  } else if (action === 'pay-next') {
    result = payNextInstallmentEarly(state, payload.loanId);
    if (result.ok) {
      successText = result.settled
        ? 'Última parcela paga: empréstimo quitado!'
        : `Parcela paga: −${formatMoney(result.paid)}. Restam ${formatMoney(result.remaining)} de dívida.`;
    }
  } else if (action === 'settle-loan') {
    result = settleLoan(state, payload.loanId);
    if (result.ok) successText = `Empréstimo quitado por ${formatMoney(result.paid)}. Shopping sem essa dívida!`;
  } else if (action === 'create-reserve') {
    result = createReserve(state, {
      name: payload.name, goal: payload.goal, deposit: payload.deposit,
    });
    if (result.ok) {
      successText = `Reserva "${result.reserve.name}" criada com objetivo de ${formatMoney(result.reserve.goal)}`
        + (result.reserve.amount > 0 ? ` e ${formatMoney(result.reserve.amount)} já guardados.` : '.');
    }
  } else if (action === 'deposit-reserve') {
    result = depositReserve(state, payload.reserveId, payload.amount);
    if (result.ok) {
      successText = result.goalReached
        ? `Objetivo da reserva "${result.reserve.name}" alcançado!`
        : `Guardado ${formatMoney(result.deposited)} na reserva "${result.reserve.name}".`;
    }
  } else if (action === 'withdraw-reserve') {
    result = withdrawReserve(state, payload.reserveId, payload.amount);
    if (result.ok) successText = `Retirado ${formatMoney(result.withdrawn)} da reserva para o saldo livre.`;
  } else if (action === 'close-reserve') {
    result = closeReserve(state, payload.reserveId);
    if (result.ok) {
      successText = result.returned > 0
        ? `Reserva encerrada: ${formatMoney(result.returned)} voltaram ao saldo livre.`
        : 'Reserva encerrada.';
    }
  }
  if (!result) return null;
  refreshEconomyHud();
  hud.updateFinancePanel();
  // Re-render imediato mesmo com confirmação pendente limpa na HUD.
  if (hud.isFinanceOpen()) hud.openFinancePanel(hud.financeTab());
  saveNow();
  hud.showToast(result.ok ? successText : result.message, {
    error: !result.ok, ms: 5600, priority: true,
  });
  syncMissions({ announce: true });
  syncGuidance();
  return result;
}

/** Atalhos da central financeira para as telas existentes. */
function financeRoute(route) {
  const financeTabs = ['visao', 'receitas', 'despesas', 'relatorios', 'historico',
    'emprestimos', 'investimentos', 'reservas'];
  if (financeTabs.includes(route)) {
    hud.openFinancePanel(route);
    return;
  }
  if (route === 'infraestrutura') {
    hud.openInfrastructurePanel();
    return;
  }
  if (route === 'mobilidade') {
    hud.openMobilityPanel();
    return;
  }
  if (route === 'mercado') {
    hud.openCompetitionPanel();
    return;
  }
  if (route === 'clientes') {
    hud.openSpecialPanel();
    return;
  }
  if (route === 'eventos') {
    hud.openSeasonalPanel();
    return;
  }
  guidanceRoute(route);
}

/** Relatório completo do painel de reputação (Prompt 09). */
function reputationReport() {
  const report = computeEconomy(state);
  return { ...buildReputationReport(state, report), customerFlow: report.customerFlow };
}


// ── Entretenimento, atrações e eventos (Etapa 14) ───────────────────────────
// Atrações são estabelecimentos com sessão/fila/ingresso próprios na
// economia; aqui ficam o relatório do painel, a ação de iniciar evento e a
// sincronização (objetivo/recompensa/expiração, banner e visitantes 3D).

function entertainmentMetrics() {
  return {
    customers: state.missions?.stats?.customersServed ?? 0,
    attractionVisitors: state.entertainment?.stats?.attractionVisitors ?? 0,
    revenue: (state.economy?.totalSales ?? 0) + (state.economy?.totalRent ?? 0),
  };
}

function entertainmentReport() {
  const report = computeEconomy(state);
  const built = report.stores
    .filter((store) => store.isAttraction)
    .map((store) => ({
      storeId: store.storeId,
      name: store.name,
      kind: store.kind,
      icon: storeDefById(store.typeId)?.model.icon ?? 'film',
      groupLabel: entertainmentGroupLabel(store.attraction.group),
      level: store.level,
      floorLabel: (store.floor ?? 0) > 0 ? store.floorLabel : null,
      salesPerMin: store.salesPerMin,
      visitorsPerMin: store.customersPerMin,
      satisfaction: store.satisfaction,
      occupancy: store.attraction.occupancy,
      sessionCapacity: store.attraction.sessionCapacity,
      occupancyPercent: store.attraction.occupancyPercent,
      queueVisitors: store.attraction.queueVisitors,
      waitMinutes: store.attraction.waitMinutes,
      ticketPrice: store.attraction.ticketPrice,
      sessionMinutes: store.attraction.sessionMinutes,
    }));
  const available = catalogWithStatus(state, activeFloor)
    .filter((entry) => attractionMetaOf(entry.def.id))
    .map((entry) => {
      const meta = attractionMetaOf(entry.def.id);
      return {
        def: entry.def,
        status: entry.status,
        requirement: entry.requirement,
        icon: entry.def.model.icon,
        groupLabel: entertainmentGroupLabel(meta.group),
        sessionCapacity: meta.sessionCapacity,
        sessionMinutes: meta.sessionMinutes,
        ticketPrice: meta.ticketPrice,
      };
    });
  return {
    diversity: entertainmentDiversity(state),
    built,
    available,
    events: eventCatalogReport(state, entertainmentMetrics()),
    attractionRevenuePerMin: report.totals.attractionRevenuePerMin,
    attractionSharePercent: report.totals.attractionSharePercent,
    salesPerMin: report.totals.salesPerMin,
    money: state.stats.money,
  };
}

/** Banner do evento ativo + visitantes interagindo nas atrações (cena). */
function syncEntertainmentScene(report = computeEconomy(state)) {
  const events = eventCatalogReport(state, entertainmentMetrics());
  hudRef?.updateEventBanner(events.active ? {
    name: events.active.def.name,
    icon: events.active.def.icon,
    remainingMs: events.active.remainingMs,
    percent: events.active.percent,
    rewardClaimed: events.active.rewardClaimed,
  } : null);
  visitors.setAttractionScenario(report.stores
    .filter((store) => store.isAttraction)
    .map((store) => {
      const lot = lotById(store.lotId);
      return {
        storeId: store.storeId,
        interaction: store.attraction.interaction,
        x: lot?.x ?? 0,
        z: lot?.z ?? 0,
        rotationY: lot?.rotationY ?? 0,
        floor: store.floor ?? 0,
        queueVisitors: store.attraction.queueVisitors,
        waitMinutes: store.attraction.waitMinutes,
        occupancyPercent: store.attraction.occupancyPercent,
        visitorsPerMin: store.customersPerMin,
      };
    }));
}

/** Objetivo/recompensa/expiração do evento + cena (tick econômico). */
function syncEntertainment({ announce = false } = {}) {
  const notices = syncEntertainmentEvent(state, entertainmentMetrics());
  if (announce) {
    for (const notice of notices) {
      hudRef?.showToast(notice.message, { ms: 6400, priority: true });
    }
    if (notices.length) {
      scheduleSave();
      syncMissions({ announce: true });
    }
  }
  syncEntertainmentScene();
  if (hudRef?.isEntertainmentOpen()) hudRef.updateEntertainmentPanel();
  return notices;
}

function startEventAction(eventId) {
  accrueEconomy(state);
  syncEntertainmentEvent(state, entertainmentMetrics());
  const result = startEntertainmentEvent(state, eventId, entertainmentMetrics());
  if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 6000 });
    hud.updateEntertainmentPanel(true);
    return result;
  }
  hud.showToast(
    `${result.def.name} começou! Dura ${result.def.durationMinutes} min: fluxo +${Math.round(result.def.trafficBonus * 100)}%. Objetivo: ${result.active.target.toLocaleString('pt-BR')} ${result.def.objective.label} para ganhar ${formatMoney(result.def.reward.money)} e +${result.def.reward.xp} XP.`,
    { ms: 7600, priority: true },
  );
  syncEntertainmentScene();
  hud.updateEntertainmentPanel(true);
  refreshEconomyHud();
  scheduleSave();
  return result;
}


// ── Administração, departamentos e automação (Etapa 15) ─────────────────────
// Departamentos do shopping inteiro, separados das equipes de loja. O
// relatório da HUD junta administration.js com projeções econômicas reais
// (mesma conta de computeEconomy); ações cobram uma vez, sincronizam cena
// (patrulhas), selo de problemas, missões e save.

function cloneAdministrationState() {
  return JSON.parse(JSON.stringify(state.administration));
}

function projectAdministrationNet(departmentId, mutate) {
  const currentNet = computeEconomy(state).totals.netPerMin;
  const cloned = {
    ...state,
    stats: { ...state.stats },
    administration: cloneAdministrationState(),
  };
  mutate(cloned.administration);
  const after = buildAdministrationReport(cloned);
  return {
    efficiencyAfter: after.byId[departmentId]?.efficiency ?? 0,
    netDeltaPerMin: Math.round(
      (computeEconomy(cloned).totals.netPerMin - currentNet) * 100,
    ) / 100,
  };
}

function administrationReportForHud(options = {}) {
  const economy = computeEconomy(state);
  const report = buildAdministrationReport(state, {
    grossPerMin: economy.totals.grossPerMin,
  });
  const projections = { staff: {}, managers: {}, upgrades: {} };
  if (options.projections) {
    const hireFactor = 1 - report.effects.hrHireDiscount
      + report.effects.hrHireSurcharge;
    const discounted = (cost) => Math.max(10, Math.round(cost * hireFactor / 10) * 10);
    const selected = options.departmentId
      ? report.byId[options.departmentId]
      : null;
    if (selected?.activated) {
      for (const row of selected.staff) {
        projections.staff[`${selected.id}:${row.id}`] = {
          hireCost: discounted(row.hireCost),
          ...projectAdministrationNet(selected.id, (admin) => {
            const dept = admin.departments[selected.id];
            dept.staff[row.id] = (dept.staff[row.id] ?? 0) + 1;
          }),
        };
      }
      for (const upgrade of selected.upgrades) {
        if (upgrade.nextCost === null) continue;
        projections.upgrades[`${selected.id}:${upgrade.id}`] = {
          ...projectAdministrationNet(selected.id, (admin) => {
            const dept = admin.departments[selected.id];
            dept.upgrades[upgrade.id] = (dept.upgrades[upgrade.id] ?? 0) + 1;
          }),
        };
      }
    }
    const managerCandidates = options.tab === 'gestores'
      ? report.managerMarket
      : selected
        ? report.managerMarket.filter((c) => c.departmentId === selected.id)
        : [];
    for (const candidate of managerCandidates) {
      if (candidate.employedHere || !candidate.departmentUnlocked) continue;
      projections.managers[candidate.id] = {
        ...projectAdministrationNet(candidate.departmentId, (admin) => {
          const dept = admin.departments[candidate.departmentId];
          dept.managerId = candidate.id;
          dept.managerLevel = candidate.level;
          admin.managerLevels[candidate.id] = candidate.level;
        }),
      };
    }
  }
  return {
    ...report,
    projections,
    marketing: marketingReportForHud(),
    quality: buildOperationsReport(state, {
      trafficPerMin: economy.footTrafficPerMin,
    }),
    economy: {
      grossPerMin: economy.totals.grossPerMin,
      netPerMin: economy.totals.netPerMin,
      administrationPerMin: economy.totals.administrationPerMin,
    },
  };
}

function syncAdministrationScene(report = buildAdministrationReport(state)) {
  const quality = buildOperationsReport(state);
  staffFigures.setDepartments(report, activeFloor, quality);
  operationsLayer.setOperations(quality, activeFloor);
  hudRef?.setAdministrationBadge(
    report.totals.problems + quality.totals.occurrences
      + quality.totals.pendingMaintenances,
  );
  return report;
}

// ── Qualidade operacional (Etapa 17) ────────────────────────────────────────
// Áreas de cobertura com limpeza/segurança/conservação reais, equipes
// nomeadas distribuídas (contratação continua nos departamentos),
// ocorrências leves, manutenção preventiva/corretiva e infraestrutura de
// segurança visível. Atualização em ciclos no tick econômico, nunca por
// frame; ações cobram uma vez no livro-caixa e sincronizam cena/painel.

function qualityReportForHud() {
  return buildOperationsReport(state, {
    trafficPerMin: computeEconomy(state).footTrafficPerMin,
  });
}

function afterOperationsAction(result) {
  syncAdministrationScene();
  refreshEconomyHud();
  hud.updateAdministrationPanel(true);
  hud.updateFinancePanel();
  if (hud.isReputationOpen()) hud.updateReputationPanel();
  saveNow();
  if (result?.message) {
    hud.showToast(result.message, {
      error: !result.ok, ms: result.ok ? 5200 : 6000,
    });
  }
  syncMissions({ announce: true });
  return result;
}

function operationsAction(action) {
  accrueEconomy(state);
  syncOperations(state, Date.now(), {
    trafficPerMin: computeEconomy(state).footTrafficPerMin,
  });
  return afterOperationsAction(action());
}

const assignOperationStaffAction = (functionId, areaId, delta) =>
  operationsAction(() => assignOperationStaff(state, functionId, areaId, delta));
const assignOperationPersonAction = (personId, areaId) =>
  operationsAction(() => assignPersonArea(state, personId, areaId));
const buySecurityInfraAction = (infraId) =>
  operationsAction(() => buySecurityInfra(state, infraId));
const resolveOccurrenceAction = (occurrenceId) =>
  operationsAction(() => resolveOccurrence(state, occurrenceId));
const performMaintenanceAction = (structureId) =>
  operationsAction(() => performMaintenance(state, structureId));
const setOperationsAutomationAction = (settings) =>
  operationsAction(() => setOperationsAutomation(state, settings));

/** Evolução por área + ocorrências/automação no ciclo (jogo aberto). */
function syncOperationsTick({ announce = true } = {}) {
  const result = syncOperations(state, Date.now(), {
    trafficPerMin: computeEconomy(state).footTrafficPerMin,
  });
  syncAdministrationScene();
  if (result.notices.length) {
    if (announce) {
      for (const notice of result.notices) {
        hudRef?.showToast(notice.message, {
          ms: notice.type === 'occurrence' ? 6800 : 5600,
          priority: notice.type === 'occurrence',
        });
      }
    }
    refreshEconomyHud();
    scheduleSave();
    syncMissions({ announce });
  }
  if (hudRef?.isAdministrationOpen()) hudRef.updateAdministrationPanel();
  return result;
}

function afterAdministrationAction(result, { toast = true } = {}) {
  const report = syncAdministrationScene();
  refreshEconomyHud();
  hud.updateAdministrationPanel(true);
  hud.refreshStaffViews();
  hud.updateFinancePanel();
  hud.updateMallPanel();
  if (hud.isReputationOpen()) hud.updateReputationPanel();
  saveNow();
  if (toast && result?.message) {
    hud.showToast(result.message, {
      error: !result.ok, ms: result.ok ? 4800 : 6000,
    });
  }
  syncMissions({ announce: true });
  return { ...result, report };
}

function administrationAction(action) {
  accrueEconomy(state);
  syncAdministration(state);
  const result = action();
  return afterAdministrationAction(result);
}

const hireDepartmentStaffAction = (departmentId, roleId) =>
  administrationAction(() => hireDepartmentStaff(state, departmentId, roleId));
const fireDepartmentStaffAction = (departmentId, roleId) =>
  administrationAction(() => fireDepartmentStaff(state, departmentId, roleId));
const hireDepartmentManagerAction = (managerId) =>
  administrationAction(() => hireDepartmentManager(state, managerId));
const upgradeDepartmentManagerAction = (departmentId) =>
  administrationAction(() => upgradeDepartmentManager(state, departmentId));
const fireDepartmentManagerAction = (departmentId) =>
  administrationAction(() => fireDepartmentManager(state, departmentId));
const buyDepartmentUpgradeAction = (departmentId, upgradeId) =>
  administrationAction(() => buyDepartmentUpgrade(state, departmentId, upgradeId));
const resolveAdministrationProblemAction = (problemId) =>
  administrationAction(() => resolveAdministrationProblem(state, problemId));
const setDepartmentAutomationAction = (departmentId, settings) =>
  administrationAction(() => setDepartmentAutomation(state, departmentId, settings));

function runAdministrationAutomationAction() {
  accrueEconomy(state);
  const result = runAdministrationAutomation(state, Date.now(), { force: true });
  if (!result.hires?.length && !result.resolvedProblems?.length) {
    result.message = result.reason === 'bloqueada'
      ? 'Automação ainda bloqueada: libera no shopping nível 3, com a administração eficiente.'
      : 'Automação revisou os departamentos e não precisou contratar dentro dos limites.';
    result.ok = result.reason !== 'bloqueada';
  }
  return afterAdministrationAction(result);
}

/** Desbloqueios, problemas leves e automação no tick (jogo aberto). */
function syncAdministrationTick({ announce = true } = {}) {
  const result = syncAdministration(state);
  syncAdministrationScene(result.report);
  if (result.notices.length) {
    if (announce) {
      for (const notice of result.notices) {
        hudRef?.showToast(notice.message, {
          ms: notice.type === 'problem' ? 6800 : 5600,
          priority: notice.type !== 'automation',
        });
      }
    }
    refreshEconomyHud();
    scheduleSave();
    syncMissions({ announce });
  }
  if (hudRef?.isAdministrationOpen()) hudRef.updateAdministrationPanel();
  return result;
}


// ── Marketing, publicidade e campanhas (Etapa 16) ───────────────────────────
// Central dentro do painel administrativo; ações cobram uma vez no
// livro-caixa, sincronizam materiais no mapa, missões e save. A linha de
// base da estimativa vem da economia real sem a nova ação.

function marketingBaseline(report = computeEconomy(state)) {
  const categorySalesPerMin = {};
  const groupSalesPerMin = {};
  for (const store of report.stores) {
    categorySalesPerMin[store.category] = (categorySalesPerMin[store.category] ?? 0)
      + store.salesPerMin - store.cogsPerMin;
    const group = attractionMetaOf(store.typeId)?.group;
    if (group) groupSalesPerMin[group] = (groupSalesPerMin[group] ?? 0) + store.salesPerMin;
  }
  return {
    trafficPerMin: report.footTrafficPerMin,
    customersPerMin: report.totals.customersPerMin,
    // Contribuição após mercadoria (Etapa 20): estimativa honesta.
    grossPerMin: report.totals.grossPerMin - report.totals.cogsPerMin,
    salesPerMin: report.totals.salesPerMin - report.totals.cogsPerMin,
    categorySalesPerMin,
    groupSalesPerMin,
    potentialCustomersPerMin: report.stores.reduce(
      (sum, store) => sum + Math.min(
        store.capacityThroughputPerMin, store.staffThroughputPerMin,
      ), 0,
    ),
  };
}

function marketingReportForHud() {
  const economy = computeEconomy(state);
  return buildMarketingReport(state, {
    baseline: marketingBaseline(economy),
    metrics: entertainmentMetrics(),
    popularity: popularityFor(state),
  });
}

/** Materiais no mapa exibem a arte da ação ativa (ou a institucional). */
function syncMarketingScene() {
  const effects = marketingEffects(state);
  const featured = effects.entries.find((e) => e.kind === 'evento')
    ?? effects.entries.find((e) => e.kind === 'campanha')
    ?? effects.entries[0];
  marketingLayer.setMarketing({
    adSpaces: state.marketing?.adSpaces ?? {},
    theme: featured
      ? { name: featured.def.name, color: featured.def.color ?? '#2e7d7b' }
      : null,
    opening: effects.entries.some((e) => e.kind === 'abertura'),
  });
  return effects;
}

function afterMarketingAction(result, successMessage) {
  syncMarketingScene();
  refreshEconomyHud();
  hud.updateAdministrationPanel(true);
  hud.updateFinancePanel();
  if (hud.isReputationOpen()) hud.updateReputationPanel();
  saveNow();
  if (result.ok && successMessage) {
    hud.showToast(successMessage, { ms: 6800, priority: true });
  } else if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 6000 });
  }
  syncMissions({ announce: true });
  return result;
}

function marketingAction(action, successMessageOf) {
  accrueEconomy(state);
  syncMarketing(state, entertainmentMetrics());
  const result = action(marketingBaseline());
  return afterMarketingAction(
    result, result.ok ? successMessageOf(result) : null,
  );
}

const startCampaignAction = (campaignId, segmentId) => marketingAction(
  (baseline) => startCampaign(state, campaignId, segmentId, baseline),
  (result) => `${result.def.name} no ar por ${result.def.durationMinutes} min para ${result.entry.segmentId === 'geral' ? 'o público geral' : 'o público-alvo escolhido'}: fluxo potencial +${Math.round(result.def.trafficBonus * 100)}%. Estimativa de receita adicional ${formatMoney(result.estimate.extraRevenueLow)}–${formatMoney(result.estimate.extraRevenueHigh)}; o retorno real aparece nos Relatórios.`,
);
const startPromotionAction = (promotionId) => marketingAction(
  (baseline) => startPromotion(state, promotionId, baseline),
  (result) => `${result.def.name} ativa por ${result.def.durationMinutes} min: vendas da frente +${Math.round((result.def.salesBonus.factor - 1) * 100)}% e fluxo +${Math.round(result.def.trafficBonus * 100)}%.`,
);
const startPromoEventAction = (eventId) => marketingAction(
  (baseline) => startPromoEvent(state, eventId, entertainmentMetrics(), baseline),
  (result) => `${result.def.name} começou! Dura ${result.def.durationMinutes} min. Objetivo: ${result.entry.target.toLocaleString('pt-BR')} ${result.def.objective.label} para ganhar ${formatMoney(result.def.reward.money)} e +${result.def.reward.xp} XP.`,
);
const startOpeningAction = (key) => marketingAction(
  (baseline) => startOpening(state, key, baseline),
  (result) => `Inauguração de ${result.entry.label} acontecendo na entrada: balões, visitantes extras e +${result.xp} XP!`,
);
const buyAdSpaceAction = (spaceId) => marketingAction(
  () => buyAdSpace(state, spaceId),
  (result) => `${result.def.name} nível ${result.level} no mapa! Alcance das campanhas ampliado.`,
);

/** Expiração/objetivo/recompensa das ações de marketing (tick). */
function syncMarketingTick({ announce = true } = {}) {
  const notices = syncMarketing(state, entertainmentMetrics());
  syncMarketingScene();
  if (notices.length) {
    if (announce) {
      for (const notice of notices) {
        hudRef?.showToast(notice.message, { ms: 6800, priority: true });
      }
    }
    refreshEconomyHud();
    scheduleSave();
    syncMissions({ announce });
  }
  if (hudRef?.isAdministrationOpen()) hudRef.updateAdministrationPanel();
  return notices;
}

// ── Estacionamento, acessos e infraestrutura (Etapa 12) ─────────────────────
// Capacidade/ocupação/receita vêm de systems/parking.js via computeEconomy;
// a cena (world.setParking) desenha áreas/vagas e anima os veículos até a
// ocupação-alvo. Comprar melhoria e trocar preço são ações reais com
// livro-caixa, toast honesto e save imediato.

/** Sincroniza a camada 3D do estacionamento com o estado/economia atuais. */
function syncParkingScene() {
  const report = computeEconomy(state);
  world.setParking({
    unlockedIds: state.expansionsUnlocked,
    tracks: report.parking.tracks,
    priceLabel: report.parking.priceLabel,
    slots: parkingSlots(state),
    target: report.parking.occupiedTarget,
    speedFactor: report.parking.vehicleSpeedFactor,
  });
  world.setParkingOccupancy(report.parking.status);
  world.setMobility(report.mobility);
  return report.parking;
}

/** Relatório completo do painel de infraestrutura para a HUD. */
function infrastructureReport() {
  const report = computeEconomy(state);
  return {
    money: state.stats.money,
    parking: report.parking,
    tracks: parkingTrackStates(state),
    prices: PARKING_PRICES.map((option) => ({ ...option })),
    vehiclesPresent: world.parkingState().vehicles.present,
    parkingRevenueTotal: state.economy.totalParkingRevenue ?? 0,
  };
}

/** Relatório completo do painel de mobilidade para a HUD (Etapa 23). */
function mobilityPanelReport() {
  const report = computeEconomy(state);
  return {
    money: state.stats.money,
    mobility: report.mobility,
    flowPerMin: report.customerFlow.totalPerMin,
    parking: report.parking,
  };
}

/** Compra de mobilidade: ponto/linha/ônibus/táxi/bike/vias (Etapa 23). */
function buyMobilityAction(action, id) {
  accrueEconomy(state);
  const result = buyMobility(state, action, id);
  if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 5600 });
    hud.updateMobilityPanel(true);
    return result;
  }
  syncParkingScene();
  refreshEconomyHud();
  hud.updateMobilityPanel(true);
  hud.updateFinancePanel();
  saveNow();
  hud.showToast(result.message, { ms: 5600 });
  syncMissions({ announce: true });
  syncGuidance();
  return result;
}

function focusMobility(stopId) {
  const stop = busStopById(stopId);
  if (stop) cameraControl.focusOn(stop.x, stop.z + 4, 42);
}

/** Relatório completo da Central de Mercado para a HUD (Etapa 24). */
function competitionPanelReport() {
  const report = computeEconomy(state);
  return {
    money: state.stats.money,
    ...buildCompetitionReport(state, report.customerFlow.totalPerMin),
  };
}

/** Campanha competitiva ou resgate de prêmio regional (Etapa 24). */
function competitionAction(action, id) {
  accrueEconomy(state);
  const result = action === 'claim'
    ? claimCompetitiveEvent(state, id)
    : startCompetitiveCampaign(state, id);
  if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 5600 });
    hud.updateCompetitionPanel(true);
    return result;
  }
  refreshEconomyHud();
  hud.updateCompetitionPanel(true);
  hud.updateFinancePanel();
  saveNow();
  hud.showToast(result.message, { ms: 5600 });
  syncMissions({ announce: true });
  syncGuidance();
  return result;
}

// ── Clientes VIP e relacionamento (Etapa 25) ─────────────────────────────
function specialPanelReport() {
  return buildSpecialReport(state);
}

/** Benefício do programa, evento especial ou resgate de oportunidade. */
function specialAction(action, id) {
  accrueEconomy(state);
  const result = action === 'claim'
    ? claimOpportunity(state, id)
    : action === 'event'
      ? startSpecialEvent(state, id)
      : toggleRelationshipBenefit(state, id);
  if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 5600 });
    hud.updateSpecialPanel(true);
    return result;
  }
  refreshEconomyHud();
  hud.updateSpecialPanel(true);
  hud.updateFinancePanel();
  syncSpecialVisitorsScene();
  saveNow();
  hud.showToast(result.message, { ms: 5600 });
  syncMissions({ announce: true });
  syncGuidance();
  return result;
}

// ── Calendário sazonal e grandes eventos (Etapa 26) ──────────────────────
function seasonalPanelReport() {
  return {
    money: state.stats.money,
    spendable: spendableMoney(state),
    ...buildSeasonalReport(state),
  };
}

/** Decoração temática 3D + acessórios dos visitantes (só reconstrói ao mudar). */
function syncSeasonalScene() {
  const sceneState = seasonalSceneState(state);
  seasonalLayer.sync(sceneState, effectiveQuality);
  visitors.setSeasonalTheme(sceneState.theme);
}

/** Organizar data, atividade, campanha sazonal, recompensa ou cosmético. */
function seasonalAction(action, payload = {}) {
  accrueEconomy(state);
  let result;
  let message;
  if (action === 'organize') {
    const flow = computeEconomy(state).customerFlow.totalPerMin;
    result = organizeSeasonalEvent(state, payload.eventId, payload.tierId, Date.now(), { flowPerMin: flow });
    message = result.ok
      ? `${result.def.name} organizado (${result.tier.label}): decoração na praça, kit temático nas lojas e objetivo de ${result.objectiveTarget.toLocaleString('pt-BR')} visitantes.`
      : result.reason;
  } else if (action === 'activity') {
    result = startSeasonalActivity(state);
    message = result.ok
      ? `${result.activity.name} começou na praça (capacidade ${result.capacity.toLocaleString('pt-BR')} visitantes).`
      : result.reason;
  } else if (action === 'campaign') {
    result = startSeasonalCampaign(state, Date.now(), computeEconomy(state));
    message = result.ok
      ? `Campanha sazonal de ${result.eventName} no ar pelo centro de marketing.`
      : (result.message ?? result.reason);
  } else if (action === 'claim') {
    result = claimSeasonalReward(state, payload.key);
    message = result.ok
      ? `Recompensa resgatada: ${formatMoney(result.reward.money)} + ${result.reward.xp} XP${result.cosmeticUnlocked ? ` + cosmético permanente “${result.cosmeticUnlocked.label}”` : ''}.`
      : result.reason;
  } else {
    result = toggleSeasonalCosmetic(state, payload.cosmeticId);
    message = result.ok
      ? (result.equipped ? 'Cosmético equipado na praça — fica o ano todo.' : 'Cosmético retirado da praça.')
      : result.reason;
  }
  hud.showToast(message, { error: !result.ok, ms: 5600 });
  if (result.ok) {
    refreshEconomyHud();
    syncSeasonalScene();
    saveNow();
    syncMissions({ announce: true });
    syncGuidance();
  }
  hud.updateSeasonalPanel(true);
  hud.updateFinancePanel();
  return result;
}

/** Espelha os especiais presentes no mapa (pool com teto, troca 1:1). */
function syncSpecialVisitorsScene() {
  const report = buildSpecialReport(state);
  visitors.setSpecialVisitors(report.present.map((person) => {
    const instance = state.stores.find((store) => store.id === person.currentStoreId);
    const lot = instance ? lotById(instance.lotId) : null;
    return {
      id: person.def.id,
      kind: person.def.kind,
      look: person.def.look,
      color: VISITOR_KINDS[person.def.kind]?.color ?? 0xf2b544,
      x: lot?.x ?? 0,
      z: (lot?.z ?? 8) + 6.5,
      y: 0.22,
    };
  }));
}

function focusParkingArea(areaId) {
  const area = parkingAreaById(areaId);
  if (!area) return;
  cameraControl.focusOn(area.focus.x, area.focus.z, area.focus.distance);
}

/** Compra uma melhoria de infraestrutura (vagas/pavimento/luz/fluxo/cobrança). */
function buyParkingUpgradeAction(trackId) {
  accrueEconomy(state);
  const result = buyParkingUpgrade(state, trackId);
  if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 5600 });
    hud.updateInfrastructurePanel();
    return result;
  }
  recordMissionEvent(state, 'infrastructure');
  const parking = syncParkingScene();
  refreshEconomyHud();
  hud.updateInfrastructurePanel(true);
  hud.updateFinancePanel();
  hud.updateExpansionPanel();
  saveNow();
  hud.showToast(
    trackId === 'vagas'
      ? `Estacionamento expandido! Agora são ${parking.capacity} vagas (${parking.status}).`
      : `${result.label} nível ${result.level} instalada! Infraestrutura nível ${result.infraLevel}.`,
    { ms: 5600 },
  );
  syncMissions({ announce: true });
  return result;
}

/** Troca o preço do estacionamento pago (resposta imediata em receita). */
function setParkingPriceAction(price) {
  accrueEconomy(state);
  const result = setParkingPrice(state, price);
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    return result;
  }
  const parking = syncParkingScene();
  refreshEconomyHud();
  hud.updateInfrastructurePanel(true);
  hud.updateFinancePanel();
  saveNow();
  hud.showToast(
    price === 0
      ? 'Estacionamento grátis: visitantes mais felizes, sem receita de vagas.'
      : `Preço do estacionamento: ${result.label} por permanência · receita ${formatMoney(parking.revenuePerMin)}/min.`,
    { ms: 4800 },
  );
  return result;
}

// ── Funcionários, gerentes e automação (Prompt 05) ─────────────────────────
const initialsOf = (name) => name.split(' ').filter(Boolean)
  .slice(0, 2).map((part) => part[0]).join('').toUpperCase();

/** Descrição legível do efeito real de um funcionário/candidato na loja. */
function staffEffectText(person, def) {
  const role = staffRoleById(person.role);
  const scale = effectScale(person.level)
    * (person.role === 'gerente'
      ? (person.manager?.strength ?? managerDefById(person.managerId)?.strength ?? 1)
      : 1);
  const pct = (v) => `+${Math.round(v * scale * 100)}%`;
  switch (person.role) {
    case 'atendente': {
      const rate = ECONOMY_CONFIG.categories[def.category].customersPerEmployeePerMin;
      return `Velocidade: atende +${(role.serviceWeight * scale * rate).toFixed(1)} clientes/min`;
    }
    case 'vendedor':
      return `Eficiência comercial: ${pct(role.ticketBonus)} de ticket médio`;
    case 'caixa':
      return `Capacidade: ${pct(role.capacityBonus)} de clientes/min na loja`;
    case 'supervisor':
      return `Produtividade da equipe ${pct(role.teamBonus)}`;
    case 'gerente': {
      const specialty = STAFF_CONFIG.managerSpecialties[person.specialty];
      const specialtyText = specialty
        ? ` · ${specialty.label}: ${specialty.description.split(': ')[1] ?? specialty.description}`
        : '';
      return `Geral: ${pct(role.salesBonus)} vendas, ${pct(role.capacityBonus)} capacidade${specialtyText}`;
    }
    default:
      return role?.description ?? '';
  }
}

/** Relatório completo de equipe para a HUD (quadro, candidatos, projeções). */
function careerViewOf(employee, def) {
  const progress = xpProgress(employee);
  const tier = careerTierOf(employee);
  const promotion = promotionAvailability(employee);
  const trackId = trackForEmployee(employee, def);
  return {
    xp: progress.xp, professionalLevel: progress.level,
    xpPercent: Math.round(progress.percent),
    nextThreshold: progress.nextThreshold,
    tierLabel: tier.label, tierIndex: employee.careerTier ?? 0,
    morale: Math.round(employee.morale ?? 68),
    shift: employee.shift ?? 'tarde',
    trackLabel: SKILL_TRACKS[trackId]?.label ?? trackId,
    skills: Object.entries(employee.skills ?? {})
      .filter(([, level]) => level > 0)
      .map(([skillId, level]) => ({ label: skillDefOf(skillId)?.label ?? skillId, level })),
    skillCount: skillCountOf(employee),
    training: employee.training
      ? {
        label: TRAININGS.find((t) => t.id === employee.training.trainingId)?.label,
        remainingMinutes: Math.max(0, Math.ceil((employee.training.endsAt - Date.now()) / 60000)),
      } : null,
    trainings: TRAININGS.map((training) => {
      const availability = trainingAvailability(state, employee, training);
      return {
        id: training.id, label: training.label, cost: training.cost,
        durationMinutes: training.durationMinutes,
        description: training.description,
        ok: availability.ok, message: availability.message ?? null,
      };
    }),
    promotion: {
      ok: promotion.ok,
      nextLabel: promotion.nextTier?.label ?? null,
      message: promotion.message ?? null,
    },
    history: (employee.careerHistory ?? []).slice(-4).reverse(),
  };
}

function careerAction(action, storeId, employeeId, value) {
  accrueEconomy(state);
  const ref = { storeId, employeeId };
  let result;
  if (action === 'training') result = startTraining(state, ref, value);
  else if (action === 'promote') result = promoteEmployee(state, ref);
  else if (action === 'shift') result = setShift(state, ref, value);
  else return null;
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    hud.refreshStaffViews();
    return result;
  }
  const name = result.person.name;
  afterStaffAction(action === 'training'
    ? `${name} começou ${result.training.label} (${result.training.durationMinutes} min de jogo).`
    : action === 'promote'
      ? `${name} foi promovido(a) a ${result.tier.label}! Salário e moral subiram.`
      : `${name} agora trabalha no turno ${value}.`);
  return result;
}

function staffReport(storeId = null) {
  const report = computeEconomy(state);
  const summaries = state.stores.map((instance) => storeStaffSummary(state, instance));
  const selectedInstance = state.stores.find((s) => s.id === storeId)
    ?? state.stores.find((s) => s.id === selectedStoreId)
    ?? state.stores[0];
  if (!selectedInstance) {
    return {
      money: state.stats.money,
      totals: {
        stores: 0, employees: 0, salariesPerMin: 0, departmentEmployees: 0,
        departmentSalariesPerMin: 0, netPerMin: 0, automatedStores: 0,
        moraleAvg: 68, promotionReady: 0, inTraining: 0,
      },
      administration: administrationReportForHud({ projections: false }),
      stores: [], selectedStoreId: null, selected: null, candidates: [],
    };
  }
  const def = storeDefById(selectedInstance.typeId);
  const summary = summaries.find((s) => s.storeId === selectedInstance.id);
  const econ = report.stores.find((s) => s.storeId === selectedInstance.id);
  const roster = rosterForInstance(selectedInstance, def).map((employee) => {
    const role = staffRoleById(employee.role);
    const upgradeCost = upgradeCostFor(employee);
    const upgradeProjection = upgradeCost === null ? null : projectStaffChange(
      state, selectedInstance.id,
      (cloned) => {
        const target = cloned.stores.find((s) => s.id === selectedInstance.id);
        target.staff.find((e) => e.id === employee.id).level += 1;
      },
    );
    const fireProjection = projectStaffChange(
      state, selectedInstance.id,
      (cloned) => {
        const target = cloned.stores.find((s) => s.id === selectedInstance.id);
        target.staff = target.staff.filter((e) => e.id !== employee.id);
      },
    );
    return {
      ...employee,
      roleLabel: role.label,
      specialtyLabel: employee.specialty
        ? STAFF_CONFIG.managerSpecialties[employee.specialty].label : null,
      salaryPerMin: employeeSalary(employee, def),
      effectText: staffEffectText(employee, def),
      uniform: employee.role === 'gerente'
        ? (managerDefById(employee.managerId)?.appearance.color ?? role.uniform)
        : role.uniform,
      initials: initialsOf(employee.name),
      upgradeCost,
      career: careerViewOf(employee, def),
      canUpgrade: upgradeCost !== null && spendableMoney(state) >= upgradeCost,
      upgradeDeltaPerMin: upgradeProjection?.storeNetDeltaPerMin ?? 0,
      fireDeltaPerMin: fireProjection.storeNetDeltaPerMin,
    };
  });
  const blockLabels = {
    'sem-vaga': 'Sem vaga livre', 'limite-funcao': 'Limite da função',
    'sem-saldo': 'Sem saldo', bloqueado: 'Bloqueado',
  };
  const candidates = candidatePool(state).map((candidate) => {
    const role = staffRoleById(candidate.role);
    const locked = !isRoleUnlocked(role, state);
    const validation = validateHire(state, selectedInstance.id, candidate.candidateId);
    const projection = projectStaffChange(
      state, selectedInstance.id,
      (cloned) => {
        cloned.stores.find((s) => s.id === selectedInstance.id).staff.push({
          id: 'projecao', name: candidate.name, role: candidate.role,
          level: candidate.level, managerId: candidate.managerId,
          specialty: candidate.specialty, hiredAt: null,
        });
      },
    );
    const delta = projection.storeNetDeltaPerMin;
    return {
      ...candidate,
      roleLabel: role.label,
      rolePlural: role.plural,
      specialtyLabel: candidate.specialty
        ? STAFF_CONFIG.managerSpecialties[candidate.specialty].label : null,
      trait: candidate.manager?.trait ?? null,
      salaryPerMin: employeeSalary(candidate, def),
      effectText: staffEffectText(candidate, def),
      uniform: candidate.manager?.appearance.color ?? role.uniform,
      initials: candidate.manager?.appearance.initials ?? initialsOf(candidate.name),
      locked,
      requirement: roleRequirementLabel(role),
      canHire: validation.ok,
      blockReason: validation.ok ? null : (blockLabels[validation.reason] ?? 'Indisponível'),
      deltaPerMin: delta,
      paybackMin: delta > 0.05 ? Math.round(candidate.hireCost / delta) : null,
      isManager: candidate.role === 'gerente',
    };
  });
  return {
    money: state.stats.money,
    totals: {
      stores: report.totals.stores,
      employees: report.totals.storeEmployees,
      salariesPerMin: report.totals.storeSalariesPerMin,
      departmentEmployees: report.totals.departmentEmployees,
      departmentSalariesPerMin: report.totals.departmentSalariesPerMin,
      netPerMin: report.totals.netPerMin,
      automatedStores: summaries.filter((s) => s.automationComplete).length,
      moraleAvg: careerReport(state).moraleAvg,
      promotionReady: careerReport(state).promotionReady,
      inTraining: careerReport(state).inTraining,
    },
    administration: administrationReportForHud({ projections: false }),
    stores: summaries.map((s) => ({
      storeId: s.storeId, name: s.name, kind: s.kind,
      headcount: s.headcount, maxStaff: s.maxStaff,
      automationComplete: s.automationComplete,
    })),
    selectedStoreId: selectedInstance.id,
    selected: {
      ...summary,
      roster,
      netPerMin: econ?.netPerMin ?? 0,
      productivityPercent: Math.round((econ?.productivity ?? 1) * 100),
      automationText: automationText(summary),
      synergy: summary.effects.synergy,
      shiftCoverage: summary.effects.shiftCoverage,
    },
    candidates,
  };
}


// ── Missões, objetivos e conquistas (Prompt 08) ────────────────────────────
// Os contadores de vida são alimentados pelos eventos reais abaixo
// (construir/contratar/melhorar/expandir) e pelo tick econômico (clientes
// atendidos). syncMissions atualiza selo/painel e enfileira avisos discretos
// de recompensa pronta — sem popup modal e sem repetir aviso já dado.
let missionDateOverride = null; // só para teste (virada de dia simulada)
const missionNow = () => (missionDateOverride ? new Date(missionDateOverride) : new Date());

function missionsReport() {
  return missionReport(state, computeEconomy(state), missionNow());
}

function syncMissions({ announce = false, summarize = false } = {}) {
  const report = computeEconomy(state);
  const daily = ensureDailyMissions(state, missionNow(), report);
  syncMissionStats(state, report);
  const readyCount = missionReport(state, report, missionNow()).readyCount;
  hud.setMissionBadge(readyCount);
  hud.updateMissionsPanel();
  if (announce) {
    if (daily.changed && !summarize) {
      hud.showToast('Novas missões diárias disponíveis em Missões', { ms: 4200 });
    }
    for (const message of collectMissionNotifications(
      state, report, missionNow(), { summarize },
    )) {
      hud.showToast(`${message} — resgate em Missões`, { ms: 4600 });
    }
  }
  if (hudRef) syncGuidance({ announce });
  return readyCount;
}

/** Resgata recompensa de missão/diária/conquista/nível (uma única vez). */
function claimMissionAction(kind, id) {
  accrueEconomy(state);
  const result = claimMissionReward(
    state, kind, id, computeEconomy(state), missionNow(),
  );
  if (!result.ok) {
    hud.showToast(
      result.reason === 'ja-resgatada'
        ? 'Recompensa já resgatada — nada foi creditado de novo.'
        : 'Essa recompensa ainda não está pronta.',
      { error: true },
    );
    syncMissions();
    return result;
  }
  const mallSync = syncProgression({ announce: false });
  world.setMissionDecorations(state.missions.decorations);
  refreshEconomyHud();
  hud.updateFinancePanel();
  hud.updateMallPanel();
  hud.refreshBuildMenu();
  saveNow();
  const gains = [
    result.money > 0 ? `+${formatMoney(result.money)}` : null,
    result.xp > 0 ? `+${result.xp} XP` : null,
    result.decor ? 'Troféu do Complexo na praça central' : null,
  ].filter(Boolean).join(' · ');
  hud.showToast(
    `Recompensa resgatada: ${result.title}${gains ? ` · ${gains}` : ''}${mallLevelUpText(mallSync)}`,
    { ms: 5600, priority: true },
  );
  syncMissions({ announce: true });
  return result;
}

/** Depois de contratar/evoluir/demitir: cena, HUD e save acompanham. */
function afterStaffAction(message) {
  staffFigures.setStores(state.stores);
  message += mallLevelUpText(syncProgression({ announce: false }));
  refreshEconomyHud();
  hud.refreshStaffViews();
  hud.updateFinancePanel();
  hud.updateMallPanel();
  if (selectedStoreId) {
    const instance = state.stores.find((s) => s.id === selectedStoreId);
    if (instance) hud.updateStorePanel(storeDetails(instance));
  }
  saveNow();
  if (message) hud.showToast(message, { ms: 4200 });
  syncMissions({ announce: true });
}

function hireStaffAction(storeId, candidateId) {
  accrueEconomy(state);
  const beforeNet = computeEconomy(state).stores.find((s) => s.storeId === storeId)?.netPerMin ?? 0;
  const result = hireCandidate(state, storeId, candidateId);
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    hud.refreshStaffViews();
    return result;
  }
  recordMissionEvent(state, 'hire', { role: result.employee.role });
  recordTutorialAction(state, 'staff-hired');
  const afterNet = computeEconomy(state).stores.find((s) => s.storeId === storeId)?.netPerMin ?? 0;
  const delta = afterNet - beforeNet;
  const storeName = storeDefById(result.store.typeId).name;
  const roleLabel = staffRoleById(result.employee.role).label.toLowerCase();
  afterStaffAction(
    `${result.employee.name} contratado(a) como ${roleLabel} do ${storeName} · lucro ${delta >= 0 ? '+' : '−'}R$ ${Math.abs(delta).toFixed(2)}/min`,
  );
  return result;
}

function fireStaffAction(storeId, employeeId) {
  accrueEconomy(state);
  const result = fireEmployee(state, storeId, employeeId);
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    hud.refreshStaffViews();
    return result;
  }
  afterStaffAction(`${result.employee.name} foi demitido(a) — vaga liberada e salário cortado.`);
  return result;
}

function upgradeStaffAction(storeId, employeeId) {
  accrueEconomy(state);
  const result = upgradeEmployee(state, storeId, employeeId);
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    hud.refreshStaffViews();
    return result;
  }
  recordMissionEvent(state, 'staffUpgrade');
  afterStaffAction(`${result.employee.name} subiu para o nível ${result.employee.level}!`);
  return result;
}


// ── Melhorias e progressão (Prompt 06) ─────────────────────────────────────
/**
 * Sincroniza reputação (suavizada, Prompt 09) e nível do shopping com a
 * economia atual. Subir de nível celebra com aviso do que desbloqueou
 * (exceto na abertura do jogo); marcos de reputação/satisfação/
 * popularidade/avaliação avisam uma única vez, na fila discreta de toasts.
 */
function mallLevelUpText(result) {
  if (!result?.leveledUp) return '';
  const unlockText = result.unlocks.length
    ? ` Desbloqueado: ${result.unlocks.join(' · ')}.`
    : '';
  return `. Shopping nível ${result.level}! Mais clientes a caminho.${unlockText}`;
}

function announceReputationEvents(events) {
  for (const event of events) {
    if (event.type === 'category') {
      world.setReputationDecorations(state.reputation.decorations);
      if (event.decor) world.animateReputationDecoration(event.decor.id);
      hud.showToast(
        `Reputação ${Math.round(event.score)}/100: o shopping agora é ${event.category.label}!${event.decor ? ` Nova decoração na praça: ${event.decor.label}.` : ''} Mais visitantes a caminho.`,
        { ms: 6400, priority: true },
      );
    } else if (event.type === 'satisfaction') {
      hud.showToast(
        `Satisfação dos visitantes em ${Math.round(event.value)}/100 — marco de ${event.milestone} alcançado!`,
        { ms: 4600 },
      );
    } else if (event.type === 'popularity') {
      hud.showToast(
        `Popularidade em ${Math.round(event.value)}/100: o shopping está chamando mais gente.`,
        { ms: 4600 },
      );
    } else if (event.type === 'storeRating') {
      hud.showToast(
        `${event.name} alcançou avaliação ${Math.round(event.rating)}/100 (${event.stars.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}★)!`,
        { ms: 4600 },
      );
    }
  }
}

function syncProgression({ announce = true } = {}) {
  const report = computeEconomy(state);
  const reputation = syncReputation(state, report);
  if (reputation.decorationsChanged) {
    world.setReputationDecorations(reputation.decorations);
  }
  visitors.setPopularity(reputation.popularity.score);
  visitors.setCustomerFlow(report.customerFlow?.totalPerMin ?? report.footTrafficPerMin);
  announceReputationEvents(reputation.events);
  const result = syncMallProgression(state);
  if (result.leveledUp && announce) {
    hud.showToast(mallLevelUpText(result).replace(/^\. /, ''), { ms: 5600 });
    hud.refreshBuildMenu();
  }
  return { ...result, reputation };
}

const pctText = (v) => `+${Math.round(v * 100)}%`;

/** Benefícios legíveis do próximo nível (perfil da categoria). */
function nextLevelBenefits(def, nextLevel) {
  const profile = UPGRADES_CONFIG.categoryProfiles[def.category];
  const benefits = [
    `Ticket médio ${pctText(profile.ticket)} · capacidade ${pctText(profile.capacity)}`,
    `Velocidade de atendimento ${pctText(profile.serviceSpeed)} · eficiência da equipe ${pctText(profile.staffEfficiency)}`,
    `Atratividade ${pctText(profile.attractiveness)} · satisfação +${profile.satisfaction.toLocaleString('pt-BR')} pontos`,
    `Aluguel ${pctText(UPGRADES_CONFIG.rentBonusPerLevel)} e manutenção ${pctText(UPGRADES_CONFIG.maintenanceBonusPerLevel)} (loja mais valiosa)`,
  ];
  const unlocking = specialUpgradeStates(state, { ...state.stores.find((s) => s.typeId === def.id) })
    .filter((entry) => entry.special.unlockLevel === nextLevel)
    .map((entry) => entry.special.name);
  if (unlocking.length) {
    benefits.push(`Desbloqueia melhoria especial: ${unlocking.join(', ')}`);
  }
  return benefits;
}

/** Descrição legível do efeito real de uma melhoria especial. */
function specialEffectText(special) {
  const labels = {
    ticket: 'ticket médio', capacity: 'capacidade de clientes/min',
    serviceSpeed: 'velocidade de atendimento',
    staffEfficiency: 'eficiência da equipe', attractiveness: 'atratividade',
  };
  return Object.entries(special.effects).map(([key, value]) => (key === 'satisfaction'
    ? `+${value} de satisfação`
    : `${pctText(value)} de ${labels[key]}`)).join(' · ');
}

/** Relatório de melhorias de uma loja para a HUD (custos e projeções reais). */
function storeUpgradesReport(storeId = selectedStoreId) {
  const instance = state.stores.find((s) => s.id === storeId) ?? state.stores[0];
  if (!instance) return null;
  const def = storeDefById(instance.typeId);
  const econ = computeEconomy(state).stores.find((s) => s.storeId === instance.id);
  const summary = storeStaffSummary(state, instance);
  const cost = levelUpgradeCost(def, instance.level);
  let nextLevel = null;
  if (cost !== null) {
    const projection = projectStoreChange(state, instance.id, (cloned) => {
      cloned.stores.find((s) => s.id === instance.id).level += 1;
    });
    const milestones = visualMilestonesFor(instance.level);
    nextLevel = {
      level: instance.level + 1,
      cost,
      canAfford: spendableMoney(state) >= cost,
      missing: Math.max(0, cost - spendableMoney(state)),
      affordPercent: Math.min(1, spendableMoney(state) / cost),
      benefits: nextLevelBenefits(def, instance.level + 1),
      projectedNetPerMin: projection.afterNetPerMin,
      projectedSalesPerMin: projection.afterStore?.salesPerMin ?? 0,
      deltaPerMin: projection.storeNetDeltaPerMin,
      paybackMin: projection.storeNetDeltaPerMin > 0.05
        ? Math.round(cost / projection.storeNetDeltaPerMin) : null,
      visualMilestone: milestones.next?.level === instance.level + 1
        ? milestones.next : null,
      maxStaff: maxStaffFor(
        def, instance.level + 1, STAFF_CONFIG, state.stats.mallLevel,
      ),
    };
  }
  const specials = specialUpgradeStates(state, instance).map((entry) => {
    let delta = 0;
    let paybackMin = null;
    if (entry.status === 'disponivel' || entry.status === 'sem-saldo') {
      const projection = projectStoreChange(state, instance.id, (cloned) => {
        const target = cloned.stores.find((s) => s.id === instance.id);
        target.specialUpgrades = [...(target.specialUpgrades ?? []), entry.special.id];
      });
      delta = projection.storeNetDeltaPerMin;
      paybackMin = delta > 0.05 ? Math.round(entry.cost / delta) : null;
    }
    return {
      id: entry.special.id,
      name: entry.special.name,
      description: entry.special.description,
      unlockLevel: entry.special.unlockLevel,
      cost: entry.cost,
      status: entry.status,
      effectText: specialEffectText(entry.special),
      deltaPerMin: delta,
      paybackMin,
    };
  });
  return {
    storeId: instance.id,
    name: storeDisplayName(instance),
    floor: instance.floor ?? 0,
    floorLabel: floorLabel(instance.floor ?? 0),
    kind: def.kind,
    categoryLabel: categoryLabel(def.category),
    level: instance.level,
    maxLevel: MAX_STORE_LEVEL,
    profileLabel: UPGRADES_CONFIG.categoryProfiles[def.category].label,
    money: state.stats.money,
    netPerMin: econ?.netPerMin ?? 0,
    salesPerMin: econ?.salesPerMin ?? 0,
    satisfaction: econ?.satisfaction ?? 0,
    productivity: econ?.productivity ?? 1,
    headcount: summary.headcount,
    maxStaff: summary.maxStaff,
    nextLevel,
    nextVisualMilestone: visualMilestonesFor(instance.level).next,
    specials,
  };
}

/** Visão geral de melhorias de todas as lojas (botão Melhorias). */
function upgradesOverview() {
  const report = computeEconomy(state);
  return {
    mallLevel: state.stats.mallLevel,
    stores: state.stores.map((instance) => {
      const def = storeDefById(instance.typeId);
      const econ = report.stores.find((s) => s.storeId === instance.id);
      const cost = levelUpgradeCost(def, instance.level);
      let delta = 0;
      if (cost !== null) {
        delta = projectStoreChange(state, instance.id, (cloned) => {
          cloned.stores.find((s) => s.id === instance.id).level += 1;
        }).storeNetDeltaPerMin;
      }
      return {
        storeId: instance.id,
        name: def.name,
        kind: def.kind,
        level: instance.level,
        maxLevel: MAX_STORE_LEVEL,
        netPerMin: econ?.netPerMin ?? 0,
        satisfaction: econ?.satisfaction ?? 0,
        nextCost: cost,
        nextDeltaPerMin: delta,
      };
    }),
  };
}

/** Relatório do nível geral do shopping para a HUD. */
function mallReport() {
  const progress = mallProgress(state);
  const report = computeEconomy(state);
  const c = progress.breakdown.counts;
  const parts = progress.breakdown.parts;
  const stage = architectureStage(state);
  return {
    ...progress,
    stage: {
      ...stage,
      next: stage.next
        ? { name: stage.next.name, sectorName: stage.next.sector?.name ?? '' }
        : null,
    },
    satisfaction: report.totals.satisfaction,
    visitorSatisfaction: visitorSatisfaction(state, report).score,
    reputationCategory: categoryForScore(state.stats.reputation).label,
    trafficBonusPerLevel: ECONOMY_CONFIG.footTraffic.perMallLevelPerMin,
    factors: [
      { label: 'Lojas abertas', detail: `${c.stores} loja(s) no shopping`, xp: parts.stores },
      { label: 'Níveis das lojas', detail: `${c.storeLevelsAbove} nível(is) acima do 1`, xp: parts.storeLevels },
      { label: 'Melhorias especiais', detail: `${c.specials} comprada(s)`, xp: parts.specials },
      { label: 'Lojas automatizadas', detail: `${c.automated} com equipe completa`, xp: parts.automated },
      { label: 'Receita acumulada', detail: `${formatMoney(c.revenue)} faturados`, xp: parts.revenue },
      { label: 'Expansões realizadas', detail: c.expansions ? `${c.expansions} setor(es) liberado(s)` : 'nenhum ainda', xp: parts.expansions },
      { label: 'Reputação', detail: `${Math.round(c.reputation)}/100 · ${categoryForScore(c.reputation).label}`, xp: parts.reputation },
      { label: 'Missões e conquistas', detail: 'XP bônus permanente de recompensas resgatadas', xp: parts.missionBonus ?? 0 },
      { label: 'Andares construídos', detail: `${c.floors ?? 0} pavimento(s) superior(es)`, xp: parts.floors ?? 0 },
      { label: 'Arquitetura', detail: `melhorias arquitetônicas nível ${c.architectureLevels ?? 0}`, xp: parts.architecture ?? 0 },
    ],
    levelRewards: missionReport(state, report, missionNow()).levelRewards,
  };
}

/** Depois de melhorar/comprar especial: cena, HUD, progressão e save. */
function afterUpgradeAction(instance, message, badgeLabel) {
  world.setStores(state.stores);
  world.animateUpgrade(instance.id);
  const lot = lotById(instance.lotId);
  if (lot && badgeLabel) {
    hud.spawnReward({
      worldX: lot.x, worldZ: lot.z - 1, label: badgeLabel,
      sparkle: effectiveQuality !== 'baixa',
    });
  }
  message = (message ?? '') + mallLevelUpText(syncProgression({ announce: false }));
  hud.refreshBuildMenu();
  refreshEconomyHud();
  hud.refreshUpgradeViews();
  hud.refreshStaffViews();
  hud.updateFinancePanel();
  if (selectedStoreId) {
    const selected = state.stores.find((s) => s.id === selectedStoreId);
    if (selected) hud.updateStorePanel(storeDetails(selected));
  }
  saveNow();
  if (message) hud.showToast(message, { ms: 5200 });
  syncMissions({ announce: true });
}

function upgradeStoreLevelAction() {
  if (!selectedStoreId) return null;
  accrueEconomy(state);
  const beforeNet = computeEconomy(state).stores
    .find((s) => s.storeId === selectedStoreId)?.netPerMin ?? 0;
  const result = upgradeStoreLevel(state, selectedStoreId);
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    hud.refreshUpgradeViews();
    return result;
  }
  recordMissionEvent(state, 'storeUpgrade');
  recordTutorialAction(state, 'store-upgraded');
  const afterNet = computeEconomy(state).stores
    .find((s) => s.storeId === selectedStoreId)?.netPerMin ?? 0;
  const delta = afterNet - beforeNet;
  const extras = [
    result.visualMilestone ? `Marco visual: ${result.visualMilestone.label}` : null,
    result.unlockedSpecials.length
      ? `Nova melhoria especial: ${result.unlockedSpecials.map((s) => s.name).join(', ')}`
      : null,
  ].filter(Boolean).join(' · ');
  afterUpgradeAction(
    result.store,
    `${result.def.name} subiu para o nível ${result.toLevel}! Lucro ${delta >= 0 ? '+' : '−'}R$ ${Math.abs(delta).toFixed(2)}/min${extras ? ` · ${extras}` : ''}`,
    `Nv. ${result.toLevel}!`,
  );
  return result;
}

function buySpecialAction(specialId) {
  if (!selectedStoreId) return null;
  accrueEconomy(state);
  const beforeNet = computeEconomy(state).stores
    .find((s) => s.storeId === selectedStoreId)?.netPerMin ?? 0;
  const result = buySpecialUpgrade(state, selectedStoreId, specialId);
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    hud.refreshUpgradeViews();
    return result;
  }
  recordMissionEvent(state, 'special');
  const afterNet = computeEconomy(state).stores
    .find((s) => s.storeId === selectedStoreId)?.netPerMin ?? 0;
  const delta = afterNet - beforeNet;
  afterUpgradeAction(
    result.store,
    `${result.special.name} instalada no ${result.def.name}! Lucro ${delta >= 0 ? '+' : '−'}R$ ${Math.abs(delta).toFixed(2)}/min`,
    result.special.name,
  );
  return result;
}


// ── Expansão do mapa e estágios (Prompt 07) ────────────────────────────────
function expansionReport() {
  const stage = mallStage(state);
  const occupied = new Set(state.stores.map((s) => s.lotId));
  return {
    stage,
    money: state.stats.money,
    mallLevel: state.stats.mallLevel,
    unlockedCount: state.expansionsUnlocked.length,
    sectors: expansionStates(state, state.stats.mallLevel).map((info) => ({
      id: info.sector.id,
      name: info.sector.name,
      identity: info.sector.identity,
      accent: info.sector.accent,
      blurb: info.expansion.blurb,
      status: info.status,
      cost: info.expansion.cost,
      mallLevel: info.expansion.mallLevel,
      lotCount: info.lotCount,
      freeLots: info.lots.filter((lot) => !occupied.has(lot.id)).length,
      missingMoney: info.missingMoney,
      missingLevels: info.missingLevels,
      bonusText: `+12% vendas e +4 satisfação para ${info.sector.identity}`,
      parkingCapacity: PARKING_AREAS
        .filter((area) => area.sectorId === info.sector.id)
        .reduce((sum, area) => sum
          + area.slots.filter((slot) => slot.level === 0).length, 0),
    })),
  };
}

function focusSector(sectorId) {
  const sector = sectorById(sectorId);
  if (!sector) return;
  cameraControl.focusOn(sector.camera.x, sector.camera.z, sector.camera.distance);
}

function previewExpansion(sectorId) {
  const sector = sectorById(sectorId);
  if (!sector) return;
  if (state.expansionsUnlocked.includes(sectorId)) {
    world.setExpansionPreview(null);
  } else {
    world.setExpansionPreview(sectorId);
  }
  focusSector(sectorId);
}

/** Compra um setor: deduz, anima a liberação, XP/estágio/câmera acompanham. */
function buyExpansionAction(sectorId) {
  accrueEconomy(state);
  syncProgression({ announce: false });
  if (state.expansionsUnlocked.includes(sectorId)) {
    previewExpansion(sectorId);
    return { ok: true, alreadyUnlocked: true };
  }
  const result = buyExpansion(state, sectorId, state.stats.mallLevel);
  if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 4600 });
    hud.updateExpansionPanel();
    return result;
  }
  recordMissionEvent(state, 'expansion');
  registerOpening(state, {
    key: `setor:${sectorId}`, label: result.sector.name, kind: 'setor',
  });
  world.setExpansionPreview(null);
  world.setExpansions(state.expansionsUnlocked, { animateId: sectorId });
  world.setMallStage(result.stage.index);
  syncArchitectureScene();
  visitors.setUnlockedSectors(state.expansionsUnlocked);
  syncParkingScene();
  syncDecorationScene();
  cameraControl.setBounds(cameraBoundsFor(state));
  focusSector(sectorId);
  const mallSync = syncProgression({ announce: false });
  refreshEconomyHud();
  hud.refreshBuildMenu();
  hud.refreshDecorMenu();
  hud.updateExpansionPanel();
  hud.updateMallPanel();
  saveNow();
  hud.showToast(
    `${result.sector.name} desbloqueado! ${result.lots.length} lotes novos de ${result.sector.identity} (+${result.xp} XP) · estágio: ${result.stage.name}${mallLevelUpText(mallSync)}`,
    { ms: 6400 },
  );
  syncMissions({ announce: true });
  return result;
}

function selectStore(instanceId, { focus = true, openDetail = null } = {}) {
  const instance = state.stores.find((s) => s.id === instanceId);
  if (!instance) return;
  if ((instance.floor ?? 0) !== activeFloor) {
    activeFloor = instance.floor ?? 0;
    cameraControl.setFloorHeight(activeFloor, activeFloor * FLOOR_HEIGHT);
    syncArchitectureScene();
    syncDecorationScene();
  }
  selectedStoreId = instanceId;
  state.selectedStoreId = instanceId;
  world.setSelectedStore(instanceId);
  hud.openStorePanel(storeDetails(instance), { openDetail });
  const lot = lotById(instance.lotId);
  if (focus && lot) {
    cameraControl.focusOn(lot.x + 1, lot.z + 1, Math.min(cameraControl.goalDistance, 44));
  }
  scheduleSave();
}

function deselectStore() {
  selectedStoreId = null;
  state.selectedStoreId = null;
  world.setSelectedStore(null);
  scheduleSave();
}

// ── Decoração e personalização (Etapa 11) ───────────────────────────────────
// Catálogo comprável com o dinheiro do jogo, posicionamento livre nas áreas
// desbloqueadas (prévia fantasma verde/vermelha seguindo o toque, girar,
// confirmar/cancelar sem cobrar no cancelamento), mover sem custo e vender
// com reembolso de 50%. Beleza/efeitos vêm de systems/decoration.js.

let selectedDecorationId = null;
let decorationPlacement = null; // { mode, typeId, decorationId, x, z, rotation, valid, message, areaName }

/** Decorações colocadas enriquecidas com a altura do chão para a cena. */
function sceneDecorations() {
  return placedDecorations(state)
    .filter((placed) => (placed.floor ?? 0) === activeFloor)
    .map((placed) => ({
      ...placed,
      baseY: decorationBaseY(state, placed.x, placed.z, placed.floor ?? 0),
    }));
}

/** Assentos e pontos de descanso dos visitantes a partir do que foi colocado. */
function decorationVisitorSpots() {
  const seats = [];
  const rests = [];
  for (const placed of placedDecorations(state)) {
    if ((placed.floor ?? 0) !== activeFloor) continue;
    const def = decorationDefById(placed.typeId);
    if (!def) continue;
    const baseY = decorationBaseY(state, placed.x, placed.z, placed.floor ?? 0);
    const rotation = ((placed.rotation ?? 0) * Math.PI) / 180;
    if (def.seats > 0) {
      const offsets = def.seats === 2 ? [-0.55, 0.55]
        : def.seats === 3 ? [-0.95, 0, 0.95]
          : [-1.15, -0.4, 0.4, 1.15];
      for (const offset of offsets.slice(0, def.seats)) {
        const local = def.id === 'pergolado-videira'
          ? { x: offset, z: 0.95 }
          : { x: offset, z: 0 };
        const world = rotatePoint(local.x, local.z, placed.rotation ?? 0);
        seats.push({
          decorationId: placed.id,
          x: placed.x + world.x, z: placed.z + world.z,
          y: baseY, rotation,
        });
      }
    } else if (['jardins', 'fontes', 'esculturas', 'paisagismo'].includes(def.category)) {
      const world = rotatePoint(0, def.footprint.d / 2 + 1.1, placed.rotation ?? 0);
      rests.push({
        decorationId: placed.id,
        x: placed.x + world.x, z: placed.z + world.z,
        y: baseY, rotation: rotation + Math.PI,
      });
    }
  }
  return { seats, rests };
}

function syncDecorationScene() {
  world.setDecorations(sceneDecorations());
  visitors.setDecorationSpots(decorationVisitorSpots());
  if (selectedDecorationId) {
    const placed = placedDecorations(state).find((d) => d.id === selectedDecorationId);
    world.setDecorationSelection(
      placed ? { ...placed, baseY: decorationBaseY(state, placed.x, placed.z, placed.floor ?? 0) } : null,
      placed ? decorationDefById(placed.typeId) : null,
    );
  }
}

function decorationReport() {
  const report = buildDecorationReport(state);
  return {
    ...report,
    catalog: report.catalog.map((entry) => ({
      ...entry,
      thumbnail: DECORATION_THUMBNAIL_DATA[entry.def.id],
    })),
  };
}

function decorationPanelEntry(id) {
  const report = buildDecorationReport(state);
  const entry = report.placed.find((p) => p.id === id);
  return entry ? { ...entry, beautyScore: report.beauty.score } : null;
}

function selectDecoration(id) {
  const entry = decorationPanelEntry(id);
  if (!entry) return;
  selectedDecorationId = id;
  deselectStore();
  syncDecorationScene();
  hud.openDecorationPanel(entry);
  cameraControl.focusOn(entry.x, entry.z + 1, Math.min(cameraControl.goalDistance, 46));
}

function deselectDecoration() {
  selectedDecorationId = null;
  world.setDecorationSelection(null, null);
}

/** Primeiro ponto válido perto do alvo da câmera (ou da praça) para a prévia. */
function findDecorationSpot(typeId, ignoreId = null) {
  if (activeFloor > 0) {
    for (const [x, z] of [[-9.5, 9], [9.5, 9], [-10, -12.5], [10, -12.5], [0, 18.5], [-25, -2], [25, -2], [-16, 18.5], [16, 18.5]]) {
      const validation = validateDecorationPlacement(
        state, typeId, x, z, 0, { ignoreId, floor: activeFloor },
      );
      if (validation.ok) return { x, z };
    }
    return null;
  }
  const target = cameraControl.snapshot();
  const candidates = [];
  for (let radius = 0; radius <= 30; radius += 2) {
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
      candidates.push({
        x: target.targetX + Math.cos(angle) * radius,
        z: target.targetZ + Math.sin(angle) * radius,
      });
    }
    for (const candidate of candidates.splice(0)) {
      const snapped = snapDecorationPosition(candidate.x, candidate.z);
      const validation = validateDecorationPlacement(
        state, typeId, snapped.x, snapped.z, 0, { ignoreId, floor: activeFloor },
      );
      if (validation.ok) return snapped;
    }
  }
  for (const [x, z] of [[-12, 18], [12, 18], [-12, -19], [12, -19], [0, 23], [-20, 0], [20, 0]]) {
    const validation = validateDecorationPlacement(state, typeId, x, z, 0, { ignoreId, floor: activeFloor });
    if (validation.ok) return { x, z };
  }
  return null;
}

function refreshDecorationPlacement() {
  if (!decorationPlacement) return;
  const def = decorationDefById(decorationPlacement.typeId);
  const validation = validateDecorationPlacement(
    state, decorationPlacement.typeId,
    decorationPlacement.x, decorationPlacement.z, decorationPlacement.rotation,
    { ignoreId: decorationPlacement.decorationId, floor: decorationPlacement.floor ?? activeFloor },
  );
  decorationPlacement.valid = validation.ok;
  decorationPlacement.message = validation.message ?? '';
  decorationPlacement.areaName = validation.area?.name ?? null;
  decorationPlacement.areaId = validation.area?.id ?? null;
  world.setDecorationPreview(
    def, decorationPlacement.x, decorationPlacement.z,
    decorationPlacement.rotation, validation.ok,
    decorationBaseY(state, decorationPlacement.x, decorationPlacement.z, decorationPlacement.floor ?? activeFloor),
  );
  const moving = decorationPlacement.mode === 'move';
  const sectorBonus = validation.area
    ? decorationSectorBonus(state, validation.area.id, undefined, decorationPlacement.floor ?? activeFloor)
    : null;
  hud.showPlacement({
    title: moving
      ? `Mover ${def.name} · sem custo`
      : `${def.name} · ${formatMoney(def.price)} · beleza +${def.beauty}`,
    message: validation.ok
      ? `${validation.area.name}${sectorBonus && sectorBonus.count > 0 ? ` · setor já vende +${sectorBonus.salesPercent.toLocaleString('pt-BR')}% pela decoração` : ''} · toque no mapa para posicionar, Girar (R) roda o objeto`
      : validation.message,
    canConfirm: validation.ok,
    canRotate: true,
  });
}

function startDecorationPlacement(typeId) {
  if (placement) cancelPlacement({ silent: true });
  const def = decorationDefById(typeId);
  if (!def) return;
  accrueEconomy(state);
  const spot = findDecorationSpot(typeId);
  if (!spot) {
    hud.showToast('Nenhum espaço livre para este objeto nas áreas desbloqueadas — expanda o mapa ou venda alguma decoração.', { error: true, ms: 5200 });
    return;
  }
  decorationPlacement = {
    mode: 'buy', typeId, decorationId: null, floor: activeFloor,
    x: spot.x, z: spot.z, rotation: 0, valid: true, message: '',
  };
  hud.closeDecorMenu();
  hud.closeBuildMenu({ notify: false });
  hud.closePanel();
  deselectStore();
  deselectDecoration();
  refreshDecorationPlacement();
  cameraControl.focusOn(spot.x, spot.z + 1, Math.min(cameraControl.goalDistance, 52));
}

function startMoveDecoration(id) {
  const placed = placedDecorations(state).find((d) => d.id === id);
  if (!placed) return;
  decorationPlacement = {
    mode: 'move', typeId: placed.typeId, decorationId: id, floor: placed.floor ?? 0,
    x: placed.x, z: placed.z, rotation: placed.rotation ?? 0,
    valid: true, message: '',
  };
  hud.closePanel();
  refreshDecorationPlacement();
}

function moveDecorationPreview(x, z) {
  if (!decorationPlacement) return;
  const snapped = snapDecorationPosition(x, z);
  decorationPlacement.x = snapped.x;
  decorationPlacement.z = snapped.z;
  refreshDecorationPlacement();
}

function rotateDecorationPlacement() {
  if (!decorationPlacement) return;
  decorationPlacement.rotation = (
    decorationPlacement.rotation + DECORATION_CONFIG.rotationStepDeg
  ) % 360;
  refreshDecorationPlacement();
}

function cancelDecorationPlacement({ silent = false } = {}) {
  if (!decorationPlacement) return;
  decorationPlacement = null;
  world.clearDecorationPreview();
  hud.hidePlacement();
  if (!silent) hud.showToast('Posicionamento cancelado — nada foi cobrado.');
}

function afterDecorationChange(message) {
  syncDecorationScene();
  const mallSync = syncProgression({ announce: false });
  refreshEconomyHud();
  hud.refreshDecorMenu();
  hud.refreshBuildMenu();
  saveNow();
  hud.showToast(`${message}${mallLevelUpText(mallSync)}`, { ms: 5600 });
  syncMissions({ announce: true });
}

function confirmDecorationPlacement() {
  if (!decorationPlacement) return;
  const { mode, typeId, decorationId, x, z, rotation } = decorationPlacement;
  const placementFloor = decorationPlacement.floor ?? activeFloor;
  const beautyBefore = decorationEffects(state).beauty.score;
  accrueEconomy(state);
  if (mode === 'move') {
    const result = moveDecoration(state, decorationId, x, z, rotation, placementFloor);
    if (!result.ok) {
      hud.showToast(result.message, { error: true });
      refreshDecorationPlacement();
      return;
    }
    decorationPlacement = null;
    world.clearDecorationPreview();
    hud.hidePlacement();
    afterDecorationChange(`${result.def.name} movido(a) para ${decorationAreaAt(state, x, z, placementFloor)?.name ?? 'novo lugar'}.`);
    selectDecoration(decorationId);
    return;
  }
  const result = buyDecoration(state, typeId, x, z, rotation, Date.now(), placementFloor);
  if (!result.ok) {
    hud.showToast(result.message, { error: true, ms: 4600 });
    refreshDecorationPlacement();
    hud.refreshDecorMenu();
    return;
  }
  recordMissionEvent(state, 'decoration');
  syncDecorationScene();
  world.animateDecoration({
    ...result.placed, baseY: decorationBaseY(state, result.placed.x, result.placed.z, result.placed.floor ?? 0),
  });
  const beautyAfter = decorationEffects(state).beauty.score;
  const effects = decorationEffects(state);
  // Continua no modo de posicionar o mesmo objeto (se ainda der), como nos
  // jogos de construção: o ponto atual fica ocupado e a prévia pede outro.
  const stillAffordable = spendableMoney(state) >= result.def.price
    && placedDecorations(state).length < DECORATION_CONFIG.maxPlaced;
  if (!stillAffordable) {
    decorationPlacement = null;
    world.clearDecorationPreview();
    hud.hidePlacement();
  }
  afterDecorationChange(
    `${result.def.name} colocado(a) em ${result.area.name}! Beleza ${Math.round(beautyBefore)} → ${Math.round(beautyAfter)}/100 · satisfação +${effects.satisfactionBonus.toLocaleString('pt-BR')} · popularidade +${effects.popularityBonus.toLocaleString('pt-BR')}.`,
  );
  if (decorationPlacement) refreshDecorationPlacement();
}

function sellDecorationAction(id) {
  accrueEconomy(state);
  const result = sellDecoration(state, id);
  if (!result.ok) {
    hud.showToast(result.message, { error: true });
    return result;
  }
  if (selectedDecorationId === id) deselectDecoration();
  hud.closePanel();
  afterDecorationChange(
    `${result.def.name} vendido(a): reembolso de ${formatMoney(result.refund)} creditado. Beleza agora ${Math.round(decorationEffects(state).beauty.score)}/100.`,
  );
  return result;
}

/** Ponto do chão (plano y=0) sob o toque/clique, para posicionar decoração. */
function groundPointAt(clientX, clientY) {
  pointerNdc.set(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1,
  );
  raycaster.setFromCamera(pointerNdc, camera);
  const point = new THREE.Vector3();
  const hit = raycaster.ray.intersectPlane(
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -activeFloor * FLOOR_HEIGHT), point,
  );
  return hit ? { x: point.x, z: point.z } : null;
}

/** Decoração colocada sob um ponto do chão (pegada com pequena margem). */
function decorationAtPoint(x, z) {
  let best = null;
  for (const placed of placedDecorations(state)) {
    if ((placed.floor ?? 0) !== activeFloor) continue;
    const def = decorationDefById(placed.typeId);
    if (!def) continue;
    const local = rotatePoint(x - placed.x, z - placed.z, -(placed.rotation ?? 0));
    if (Math.abs(local.x) <= def.footprint.w / 2 + 0.5
      && Math.abs(local.z) <= def.footprint.d / 2 + 0.5) {
      best = placed;
    }
  }
  return best;
}

// ── Modo de construção: prévia, lotes destacados, confirmar/cancelar ───────
let placement = null; // { typeId, lotId, valid, message, contractOptionId }
let pendingContractTypeId = null; // marca de prestígio aguardando escolha de contrato
let targetLotId = null; // lote mirado ao abrir o menu tocando num lote livre

function placementTitle() {
  const def = storeDefById(placement.typeId);
  const lot = lotById(placement.lotId);
  const brand = brandOf(placement.typeId);
  const fee = placement.contractOptionId
    ? (pendingContract(state, def, placement.contractOptionId)?.fee ?? 0) : 0;
  const total = def.cost + fee;
  return `${brand.name} (${def.kind}) · ${formatMoney(total)}${fee ? ` (loja ${formatMoney(def.cost)} + contrato ${formatMoney(fee)})` : ''} · ${lot.label}`;
}

/** Dados da tela de escolha de contrato antes de posicionar (Etapa 18). */
function contractChoiceFor(typeId) {
  const def = storeDefById(typeId);
  const free = freeLots(state, activeFloor);
  const lotId = targetLotId && free.some((lot) => lot.id === targetLotId)
    ? targetLotId : free[0]?.id ?? null;
  const base = estimateCandidate(state, typeId, lotId, undefined, activeFloor);
  return {
    def,
    brand: brandOf(typeId),
    tier: brandTierOf(typeId),
    size: sizeOf(brandOf(typeId).size),
    anchor: isAnchorType(typeId),
    options: contractOptionsFor(state, def).map((option) => {
      const estimate = estimateCandidate(
        state, typeId, lotId, undefined, activeFloor,
        { contractOptionId: option.id },
      );
      const delta = (estimate?.netPerMin ?? 0) - (base?.netPerMin ?? 0);
      return {
        ...option,
        discountPercent: 0,
        improvementReasons: [],
        canAfford: spendableMoney(state) >= def.cost + option.fee,
        actionLabel: 'Assinar e posicionar',
        projection: {
          netPerMin: estimate?.netPerMin ?? 0,
          deltaNetPerMin: delta,
          paybackMinutes: delta > 0.01 ? option.fee / delta : null,
        },
      };
    }),
  };
}

function refreshPlacementBar() {
  const bonus = placementSectorBonus(placement.typeId, placement.lotId);
  const estimate = estimateCandidate(
    state, placement.typeId, placement.lotId, undefined, lotById(placement.lotId)?.floor ?? 0,
    { contractOptionId: placement.contractOptionId ?? undefined },
  );
  const lot = lotById(placement.lotId);
  const bonusText = (lot?.floor ?? 0) > 0
    ? `${floorLabel(lot.floor)} · atratividade ${Math.round((estimate?.floorAttractivenessFactor ?? 0) * 100)}% do térreo, melhorável com circulação/arquitetura`
    : bonus.active
      ? `Bônus do ${bonus.sector.name}: +${bonus.salesPercent}% vendas e +${bonus.satisfactionPoints} satisfação`
      : bonus.sector && bonus.sector.categories.length
        ? `Fora do setor ideal (${bonus.sector.identity}) — sem bônus, liberdade mantida`
        : 'Praça mista — sem bônus de setor';
  hud.showPlacement({
    title: placementTitle(),
    message: placement.valid
      ? `${bonusText} · lucro estimado ${formatMoney(estimate?.netPerMin ?? 0)}/min · toque em outro lote para mover`
      : placement.message,
    canConfirm: placement.valid,
  });
}

function movePreview(lotId, { user = false } = {}) {
  const def = storeDefById(placement.typeId);
  const lot = lotById(lotId);
  const validation = validatePlacement(state, placement.typeId, lotId);
  placement.lotId = lotId;
  placement.valid = validation.ok;
  placement.message = validation.message ?? '';
  world.setPreview(def, lot, validation.ok);
  world.setBuildMode(true, freeLots(state, activeFloor).map((l) => l.id));
  refreshPlacementBar();
  if (user) {
    recordTutorialAction(state, 'choose-lot');
    syncGuidance();
    scheduleSave();
  }
}

function startPlacement(typeId, { contractOptionId = null } = {}) {
  if (decorationPlacement) cancelDecorationPlacement({ silent: true });
  const def = storeDefById(typeId);
  if (!def) return;
  // Marca de prestígio/âncora: contrato escolhido ANTES de posicionar,
  // com projeção honesta; cancelar não cobra nada (Etapa 18).
  if (contractRequiredFor(typeId) && !contractOptionId) {
    pendingContractTypeId = typeId;
    hud.openContractChoice(contractChoiceFor(typeId));
    return;
  }
  const free = freeLots(state, activeFloor);
  if (free.length === 0) {
    hud.showToast(
      activeFloor > 0
        ? `Nenhum lote livre no ${floorLabel(activeFloor)} — construa o próximo andar no painel de arquitetura.`
        : 'Nenhum lote livre — desbloqueie um setor no painel Expansão.',
      { error: true },
    );
    return;
  }
  const preferred = targetLotId && free.some((lot) => lot.id === targetLotId)
    ? lotById(targetLotId)
    : free.find((lot) => validatePlacement(state, typeId, lot.id).ok
        && sectorBonusFor(def, lot).active)
      ?? free.find((lot) => validatePlacement(state, typeId, lot.id).ok)
      ?? free[0];
  const validation = validatePlacement(state, typeId, preferred.id);
  if (!validation.ok && validation.reason !== 'lote-ocupado') {
    hud.showToast(validation.message, { error: true });
    hud.refreshBuildMenu();
    return;
  }
  placement = { typeId, lotId: preferred.id, valid: true, message: '', contractOptionId };
  recordTutorialAction(state, 'choose-store');
  hud.closeBuildMenu({ notify: false });
  hud.closePanel();
  deselectStore();
  movePreview(preferred.id);
  cameraControl.focusOn(preferred.x, preferred.z + 1, Math.min(cameraControl.goalDistance, 50));
  syncGuidance();
  scheduleSave();
}

function cancelPlacement({ silent = false } = {}) {
  if (decorationPlacement) {
    cancelDecorationPlacement({ silent });
    return;
  }
  if (!placement) return;
  placement = null;
  world.clearPreview();
  world.setBuildMode(false);
  hud.hidePlacement();
  if (!silent) hud.showToast('Construção cancelada — nada foi cobrado.');
}

function confirmPlacement() {
  if (decorationPlacement) {
    confirmDecorationPlacement();
    return;
  }
  if (!placement) return;
  const { typeId, lotId, contractOptionId } = placement;
  accrueEconomy(state); // fatura até este instante com as lojas atuais
  const result = buildStore(state, typeId, lotId, Date.now(), { contractOptionId });
  if (!result.ok) {
    placement.valid = false;
    placement.message = result.message;
    const lot = lotById(lotId);
    if (lot) world.setPreview(storeDefById(typeId), lot, false);
    refreshPlacementBar();
    hud.showToast(result.message, { error: true });
    return;
  }
  recordMissionEvent(state, 'build');
  if (result.contractFee) recordMissionEvent(state, 'contract');
  syncCommercialUnlocks(state, isUnlocked);
  // Confirmar aceita o lote indicado (ou o escolhido no mapa).
  recordTutorialAction(state, 'choose-lot');
  recordTutorialAction(state, 'store-built');
  // Inauguração especial (Etapa 16): loja importante ou atração nova pode
  // ganhar festa de inauguração na Central de Marketing, sem obrigação.
  const builtDef = storeDefById(typeId);
  if (builtDef && (builtDef.cost >= 12000 || attractionMetaOf(typeId))) {
    registerOpening(state, {
      key: `loja:${result.store.id}`,
      label: storeDisplayName(result.store),
      kind: attractionMetaOf(typeId) ? 'atracao' : 'loja',
    });
  }
  if ((result.store.floor ?? 0) > 0) recordMissionEvent(state, 'upperStore');
  if (placementSectorBonus(typeId, lotId).active) {
    recordMissionEvent(state, 'sectorBonusBuild');
  }
  placement = null;
  world.clearPreview();
  world.setBuildMode(false);
  hud.hidePlacement();
  world.setStores(state.stores);
  staffFigures.setStores(state.stores, activeFloor);
  staffFigures.setDepartments(buildAdministrationReport(state), activeFloor, buildOperationsReport(state));
  syncFloorVisitors();
  world.animateBuild(result.store.id);
  const mallSync = syncProgression({ announce: false });
  refreshEconomyHud();
  hud.refreshBuildMenu();
  saveNow();
  selectStore(result.store.id);
  const unlockText = result.unlockedNow.length
    ? ` Nova loja desbloqueada: ${result.unlockedNow.map((d) => d.name).join(', ')}!`
    : '';
  hud.showToast(
    `${storeDisplayName(result.store)} construída!${isAnchorType(typeId) ? ' Nova loja âncora do complexo!' : ''}${result.contractFee ? ` Contrato ativo (instalação ${formatMoney(result.contractFee)}).` : ''}${unlockText}${mallLevelUpText(mallSync)}`,
    { ms: 5600 },
  );
  syncMissions({ announce: true });
}

// ── Toque/clique no mapa (raycast em lojas e lotes) ─────────────────────────
const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();

function pickAt(clientX, clientY) {
  pointerNdc.set(
    (clientX / window.innerWidth) * 2 - 1,
    -(clientY / window.innerHeight) * 2 + 1,
  );
  raycaster.setFromCamera(pointerNdc, camera);
  const hits = raycaster.intersectObjects(world.pickables(), true);
  let firstLot = null;
  let firstExpansion = null;
  for (const hit of hits) {
    let obj = hit.object;
    while (obj && !obj.userData.storeId && !obj.userData.lotId && !obj.userData.expansionId && !obj.userData.parkingAreaId && !obj.userData.mobilityId) obj = obj.parent;
    if (!obj) continue;
    if (obj.userData.mobilityId) {
      return { storeId: null, lotId: null, expansionId: null, mobilityId: obj.userData.mobilityId };
    }
    if (obj.userData.parkingAreaId) {
      return { storeId: null, lotId: null, expansionId: null, parkingAreaId: obj.userData.parkingAreaId };
    }
    if (obj.userData.expansionId) {
      if (!firstExpansion) {
        firstExpansion = { expansionId: obj.userData.expansionId, distance: hit.distance };
      }
      continue;
    }
    if (obj.userData.storeId) {
      // A caixa de toque do lote pode estar um pouco à frente do prédio;
      // se a loja está logo atrás dela, o clique é na loja.
      if (!firstLot || hit.distance <= firstLot.distance + 5) {
        return { storeId: obj.userData.storeId, lotId: obj.userData.lotId ?? null };
      }
      break;
    }
    if (obj.userData.lotId && !firstLot) {
      firstLot = { lotId: obj.userData.lotId, distance: hit.distance };
    }
  }
  if (firstExpansion && (!firstLot || firstExpansion.distance <= firstLot.distance + 2)) {
    return { storeId: null, lotId: null, expansionId: firstExpansion.expansionId };
  }
  return { storeId: null, lotId: firstLot?.lotId ?? null, expansionId: null };
}

function handleTap(clientX, clientY) {
  hud.dismissHint();
  const pick = pickAt(clientX, clientY);

  if (decorationPlacement) {
    const point = groundPointAt(clientX, clientY);
    if (point) moveDecorationPreview(point.x, point.z);
    return;
  }

  if (placement) {
    if (pick.lotId) {
      movePreview(pick.lotId, { user: true });
      const lot = lotById(pick.lotId);
      cameraControl.focusOn(lot.x, lot.z + 1, Math.min(cameraControl.goalDistance, 50));
    } else {
      placement.valid = false;
      placement.message = 'Toque num lote livre destacado para posicionar a loja.';
      const lot = lotById(placement.lotId);
      if (lot) world.setPreview(storeDefById(placement.typeId), lot, false);
      refreshPlacementBar();
    }
    return;
  }

  if (pick.expansionId) {
    // Tocar numa área cercada: prévia pulsante + painel do setor.
    previewExpansion(pick.expansionId);
    hud.openExpansionPanel(pick.expansionId);
    return;
  }
  if (pick.mobilityId) {
    // Tocar num ponto/área de transporte: painel de mobilidade (Etapa 23).
    deselectDecoration();
    hud.openMobilityPanel();
    return;
  }
  if (pick.parkingAreaId) {
    // Tocar no estacionamento: painel de infraestrutura (Etapa 12).
    deselectDecoration();
    hud.openInfrastructurePanel();
    return;
  }
  if (pick.storeId) {
    deselectDecoration();
    selectStore(pick.storeId);
    return;
  }
  const point = groundPointAt(clientX, clientY);
  const placedDecoration = point ? decorationAtPoint(point.x, point.z) : null;
  if (placedDecoration) {
    selectDecoration(placedDecoration.id);
    return;
  }
  if (pick.lotId && isLotFree(state, pick.lotId)) {
    // Atalho: tocar num lote livre abre o menu já mirando aquele lote.
    targetLotId = pick.lotId;
    const lot = lotById(pick.lotId);
    hud.openBuildMenu({ subtitle: `Escolha uma loja para o ${lot.label}` });
    if (!hud.isBuildMenuOpen()) targetLotId = null;
    return;
  }
  if (selectedStoreId || selectedDecorationId) {
    deselectStore();
    deselectDecoration();
    hud.closePanel();
  }
}

// ── Câmera e HUD ─────────────────────────────────────────────────────────────
const cameraControl = new IsometricCamera(camera, canvas, state.camera, {
  onTap: handleTap,
  onChange: scheduleSave,
  bounds: cameraBoundsFor(state),
});

// Qualidade gráfica (polimento): manual alta/média/baixa ou automática
// por FPS medido, com degraus e histerese para não oscilar. A automática
// começa média em tela estreita e alta no desktop; se o aparelho não
// sustentar, desce sozinha (pixel ratio, sombras e LOD de agentes/lojas).
const QUALITY_PROFILES = {
  alta: { pixelRatioCap: 2, shadows: true, shadowMap: 2048, agentFraction: 1 },
  media: { pixelRatioCap: 1.25, shadows: true, shadowMap: 1024, agentFraction: 0.75 },
  baixa: { pixelRatioCap: 1, shadows: false, shadowMap: 512, agentFraction: 0.45 },
};
let effectiveQuality = window.innerWidth <= 760 ? 'media' : 'alta';
let autoQualityCooldownUntil = 0;
let fpsEma = 60;
let fpsSamples = 0;
let lastQualityCheckAt = performance.now();
let goodFpsChecks = 0;

function qualityStatusText() {
  const setting = state.settings.quality;
  const fps = Math.round(fpsEma);
  if (setting === 'automatica') {
    return `Automática ativa: agora em ${effectiveQuality} (~${fps} FPS medidos). Ela sobe e desce sozinha conforme o aparelho.`;
  }
  return `Qualidade manual em ${setting} (~${fps} FPS medidos). A opção Automática ajusta sozinha se o aparelho engasgar.`;
}

function applyEffectiveQuality(next) {
  if (!QUALITY_PROFILES[next]) return;
  const changed = next !== effectiveQuality;
  effectiveQuality = next;
  const profile = QUALITY_PROFILES[next];
  const dpr = window.devicePixelRatio || 1;
  renderer.setPixelRatio(Math.min(dpr, profile.pixelRatioCap));
  const shadowsChanged = renderer.shadowMap.enabled !== profile.shadows;
  renderer.shadowMap.enabled = profile.shadows;
  sun.castShadow = profile.shadows;
  if (sun.shadow.mapSize.x !== profile.shadowMap) {
    sun.shadow.mapSize.set(profile.shadowMap, profile.shadowMap);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  }
  if (shadowsChanged) {
    scene.traverse((obj) => {
      if (obj.material) obj.material.needsUpdate = true;
    });
  }
  resize();
  updatePerformanceLod(true);
  return changed;
}

function applyQuality(quality) {
  state.settings.quality = ['automatica', 'alta', 'media', 'baixa'].includes(quality)
    ? quality
    : 'automatica';
  if (state.settings.quality !== 'automatica') {
    applyEffectiveQuality(state.settings.quality);
  } else {
    applyEffectiveQuality(window.innerWidth <= 760 ? 'media' : 'alta');
  }
  autoQualityCooldownUntil = performance.now() + 4000;
  goodFpsChecks = 0;
  scheduleSave();
}

/** LOD por distância + qualidade: visão geral usa lojas/carros fundidos. */
let lastLodKey = '';
function updatePerformanceLod(force = false) {
  // Ao afastar, o LOD entra já pelo destino (ajuda na transição); ao
  // aproximar, vale a distância atual até a câmera chegar perto.
  const distance = Math.max(
    cameraControl?.currentDistance ?? 54,
    cameraControl?.goalDistance ?? 54,
  );
  const far = distance >= 64 || effectiveQuality === 'baixa';
  const profile = QUALITY_PROFILES[effectiveQuality];
  const distanceFraction = distance >= 90 ? 0.4 : distance >= 64 ? 0.55 : 1;
  const agentFraction = Math.min(profile.agentFraction, distanceFraction);
  const key = `${far}|${agentFraction}`;
  if (!force && key === lastLodKey) return;
  lastLodKey = key;
  world.setPerformanceProfile(far);
  visitors.setPerformanceProfile(agentFraction, far);
  staffFigures.setPerformanceProfile(Math.max(0.25, agentFraction * 0.8), far);
}

/** Um degrau de qualidade conforme o FPS medido (testável sem esperar). */
function evaluateAutoQuality(fps, now = performance.now()) {
  if (state.settings.quality !== 'automatica') return effectiveQuality;
  if (now < autoQualityCooldownUntil) return effectiveQuality;
  const order = ['baixa', 'media', 'alta'];
  const index = order.indexOf(effectiveQuality);
  if (fps < 28 && index > 0) {
    applyEffectiveQuality(order[index - 1]);
    autoQualityCooldownUntil = now + 6000;
    goodFpsChecks = 0;
  } else if (fps > 55 && index < order.length - 1) {
    goodFpsChecks += 1;
    if (goodFpsChecks >= 2) {
      applyEffectiveQuality(order[index + 1]);
      autoQualityCooldownUntil = now + 8000;
      goodFpsChecks = 0;
    }
  } else {
    goodFpsChecks = 0;
  }
  return effectiveQuality;
}

// ── Tutorial, guia de objetivo e descoberta (polimento) ───────────────────
function guidanceRoute(route, departmentId = null, storeId = null) {
  if (!hudRef) return;
  if (route === 'construir') {
    recordTutorialAction(state, 'open-build');
    hud.openBuildMenu({
      subtitle: 'Escolha um estabelecimento para um lote livre',
      tutorialStoreId: tutorialReport(state).step?.suggestedStoreId ?? null,
    });
  } else if (route === 'atracoes') {
    hud.openBuildMenu({ subtitle: 'Atrações com sessão, fila e ingresso' });
    document.querySelector('[data-category="atracoes"]')?.click();
  } else if (route === 'funcionarios') {
    recordTutorialAction(state, 'open-staff');
    hud.openStaffPanel();
  } else if (route === 'melhorias') {
    recordTutorialAction(state, 'open-upgrades');
    if (selectedStoreId) {
      const instance = state.stores.find((store) => store.id === selectedStoreId);
      if (instance) hud.openStorePanel(storeDetails(instance), { openDetail: 'upgrade' });
      else hud.openUpgradesPanel();
    } else hud.openUpgradesPanel();
  } else if (route === 'missoes') {
    recordTutorialAction(state, 'open-missions');
    hud.openMissionsPanel();
  } else if (route === 'expansao') {
    recordTutorialAction(state, 'open-expansion');
    hud.openExpansionPanel();
  } else if (route === 'arquitetura') {
    hud.openArchitecturePanel();
  } else if (route === 'administracao') {
    hud.openAdministrationPanel({ tab: 'departamentos', departmentId });
  } else if (route === 'marketing') {
    hud.openAdministrationPanel({ tab: 'marketing', departmentId: null });
  } else if (route === 'qualidade') {
    hud.openAdministrationPanel({ tab: 'qualidade', departmentId: null });
  } else if (route === 'financas') {
    hud.openFinancePanel();
  } else if (route === 'mobilidade') {
    hud.openMobilityPanel();
  } else if (route === 'mercado') {
    hud.openCompetitionPanel();
  } else if (route === 'clientes') {
    hud.openSpecialPanel();
  } else if (route === 'eventos') {
    hud.openSeasonalPanel();
  } else if (route === 'entretenimento') {
    hud.openEntertainmentPanel();
  } else if (route === 'estoque') {
    hud.openInventoryPanel({ storeId });
  } else if (route === 'shopping') {
    hud.openMallPanel();
  } else if (route === 'reputacao') {
    hud.openReputationPanel();
  } else if (route === 'comercial') {
    hud.openBuildMenu({
      subtitle: 'Marcas de prestígio e lojas âncora — compare potencial e contrato',
      category: 'todas', size: 'ancora', sort: 'potencial',
    });
  }
  syncGuidance();
  scheduleSave();
}

function syncGuidance({ announce = false } = {}) {
  if (!hudRef) return null;
  syncCommercialUnlocks(state, isUnlocked);
  const report = missionsReport();
  const objective = nextObjective(state, report);
  const tutorial = tutorialReport(state);
  hud.updateGuidance({ tutorial, objective });
  const candidates = unlockCandidates(state);
  const builtTypes = new Set(state.stores.map((store) => store.typeId));
  hud.setAttentionBadges({
    construir: candidates.filter((candidate) => candidate.kind === 'atracao'
      && candidate.unlocked
      && !builtTypes.has(candidate.id.replace('atracao:', ''))
      && spendableMoney(state) >= (storeDefById(candidate.id.replace('atracao:', ''))?.cost ?? Infinity)).length,
    expansao: candidates.filter((candidate) => candidate.available && !candidate.unlocked).length,
  });
  if (announce) {
    for (const notice of collectDiscoveryNotices(state)) {
      hud.showDiscovery(notice);
    }
  }
  return { tutorial, objective };
}

function panelContent(id) {
  const base = PANEL_CONTENT[id];
  if (!base) return null;
  const report = computeEconomy(state);
  const facts = {
    melhorias: [
      `Lojas construídas: ${state.stores.length}`,
      `Nível do shopping: ${state.stats.mallLevel} · reputação ${Math.round(state.stats.reputation)}/100 (${categoryForScore(state.stats.reputation).label})`,
      `Lucro líquido atual: ${formatMoney(report.totals.netPerMin)}/min`,
      'Toque numa loja para evoluir o nível e comprar melhorias especiais',
    ],
    funcionarios: [
      `Funcionários das lojas: ${report.totals.storeEmployees} · departamentos: ${report.totals.departmentEmployees}`,
      `Salários das lojas: ${formatMoney(report.totals.storeSalariesPerMin)}/min · departamentos: ${formatMoney(report.totals.departmentSalariesPerMin)}/min`,
      ...report.stores.map((s) => `${s.name}: ${s.employees} funcionários`),
    ],
    expansao: [
      `Setores desbloqueados: ${state.expansionsUnlocked.length}/5`,
      `Lotes livres hoje: ${freeLots(state).length}`,
      `Estágio: ${mallStage(state).name}`,
    ],
  }[id];
  const badge = { melhorias: 'gestão ativa', funcionarios: 'gestão ativa', expansao: 'setores' }[id];
  return { ...base, facts, badge };
}


// Catálogo do Construir (Etapa 18): filtra/busca/ordena ANTES de estimar
// (só os cards visíveis pagam a simulação) e reaproveita estimativas
// enquanto a composição do shopping não muda — digitar na busca e trocar
// filtro/ordenação fica instantâneo mesmo com 44 estabelecimentos.
let buildEstimateCache = { signature: '', estimates: new Map() };
function buildCatalogForHud(filter = {}) {
  const entries = catalogWithStatus(state, activeFloor).map((entry) => ({
    ...entry,
    attraction: attractionMetaOf(entry.def.id) ? {
      ...attractionMetaOf(entry.def.id),
      icon: entry.def.model.icon,
      groupLabel: entertainmentGroupLabel(attractionMetaOf(entry.def.id).group),
    } : null,
    thumbnail: THUMBNAIL_DATA[entry.def.id],
    estimate: null,
  }));
  const signature = JSON.stringify([
    activeFloor, targetLotId,
    state.stores.map((store) => [
      store.id, store.level, store.staff?.length ?? 0,
      store.staff?.map((e) => `${e.role}${e.level}`).join(','),
      store.specialUpgrades?.join(','), store.contract?.optionId ?? '',
      store.contract?.expiresAt ?? 0,
    ]),
    state.expansionsUnlocked, state.architecture,
    state.stats.mallLevel, Math.round(state.stats.reputation),
    state.marketing?.activeCampaigns?.map((c) => c.id),
    state.marketing?.activePromotions?.map((c) => c.id),
    Math.floor(Date.now() / 60000),
  ]);
  if (buildEstimateCache.signature !== signature) {
    buildEstimateCache = { signature, estimates: new Map() };
  }
  const estimateFor = (entry) => {
    if (!buildEstimateCache.estimates.has(entry.def.id)) {
      buildEstimateCache.estimates.set(entry.def.id, estimateCandidate(
        state, entry.def.id, targetLotId, undefined, activeFloor,
      ));
    }
    return buildEstimateCache.estimates.get(entry.def.id);
  };
  // Ordenar por lucro precisa da estimativa de todos; nos outros casos,
  // filtra primeiro e estima só o visível.
  if (filter.sort === 'lucro') {
    for (const entry of entries) entry.estimate = estimateFor(entry);
    return filterCatalogEntries(entries, filter);
  }
  const visible = filterCatalogEntries(entries, filter);
  for (const entry of visible) entry.estimate = estimateFor(entry);
  return visible;
}

const hud = createHud(document.getElementById('hud'), {
  getQuality: () => state.settings.quality,
  getQualityStatus: () => qualityStatusText(),
  onQualityChange: applyQuality,
  getCloudStatus: () => cloudStatusText(),
  onCloudEnable: async () => {
    if (getCloudCode(window.localStorage)) {
      hud.showToast(`Seu código já é ${getCloudCode(window.localStorage)}. Guarde ele!`, { ms: 6000 });
      return;
    }
    try {
      const code = await registerCloudCode();
      setCloudCode(window.localStorage, code);
      hud.showToast(`Save na nuvem ativado! Seu código: ${code} — guarde ele para usar em outro aparelho.`, { ms: 9000 });
      await pushToCloud({ quiet: true });
    } catch (error) {
      hud.showToast(`Não deu para ativar a nuvem: ${error.message}`, { ms: 6000 });
    }
  },
  onCloudPush: () => pushToCloud(),
  onCloudPull: () => pullFromCloud(),
  onCloudUseCode: async (text) => {
    const code = normalizeCode(text);
    if (!code) {
      hud.showToast('Código incompleto: são 12 letras/números, ex. ABCD-EFGH-JKLM.', { ms: 5500 });
      return;
    }
    setCloudCode(window.localStorage, code);
    hud.showToast(`Código ${code} guardado neste aparelho.`, { ms: 4500 });
    await pullFromCloud();
  },
  onReplayTutorial: () => {
    restartTutorial(state);
    hud.closeBuildMenu();
    hud.closeDecorMenu();
    syncGuidance();
    saveNow();
    hud.showToast('Tutorial reiniciado — siga o cartão no canto da tela.', { ms: 4200 });
  },
  onTutorialSkip: () => {
    skipTutorial(state);
    syncGuidance();
    saveNow();
    hud.showToast('Tutorial pulado. Você pode rever em Configurações.', { ms: 4200 });
  },
  onTutorialGo: (step) => guidanceRoute(step.target),
  onObjectiveRoute: (objective) => guidanceRoute(objective.route, objective.departmentId, objective.storeId),
  onDiscoveryRoute: (notice) => guidanceRoute(notice.route, notice.departmentId),
  onActionOpened: (id) => {
    const actionById = {
      construir: 'open-build',
      funcionarios: 'open-staff',
      melhorias: 'open-upgrades',
      missoes: 'open-missions',
      expansao: 'open-expansion',
    };
    if (actionById[id]) {
      recordTutorialAction(state, actionById[id]);
      setTimeout(() => syncGuidance(), 0);
      scheduleSave();
    }
  },
  onRecenter: () => cameraControl.recenter(),
  onOverview: () => cameraControl.overview(overviewFor(state)),
  getExpansionReport: expansionReport,
  onPreviewExpansion: previewExpansion,
  onBuyExpansion: buyExpansionAction,
  getPanelContent: panelContent,
  onOpenBuildMenu: () => {
    if (placement) return;
    targetLotId = null;
    hud.openBuildMenu({
      subtitle: activeFloor > 0
        ? `Escolha uma loja para o ${floorLabel(activeFloor)} (filiais permitidas)`
        : 'Escolha um estabelecimento para um lote livre do térreo',
      tutorialStoreId: tutorialReport(state).step?.suggestedStoreId ?? null,
    });
  },
  getBuildCatalog: (filter = {}) => buildCatalogForHud(filter),
  getArchitectureReport: architectureReport,
  onSelectFloor: selectFloor,
  onFloorAction: floorAction,
  onBuyArchitecture: buyArchitectureAction,
  getFinanceReport: financeReport,
  getInventoryReport: () => inventoryReport(state, computeEconomy(state)),
  onInventoryAction: inventoryAction,
  onFinanceAction: financeAction,
  onFinanceRoute: financeRoute,
  getInfrastructureReport: infrastructureReport,
  onBuyParkingUpgrade: buyParkingUpgradeAction,
  onSetParkingPrice: setParkingPriceAction,
  onFocusParkingArea: focusParkingArea,
  getMobilityReport: mobilityPanelReport,
  onBuyMobility: buyMobilityAction,
  onFocusMobility: focusMobility,
  getCompetitionReport: competitionPanelReport,
  onCompetitionAction: competitionAction,
  onCompetitionRoute: (route) => guidanceRoute(route),
  getSpecialReport: specialPanelReport,
  onSpecialAction: specialAction,
  getSeasonalReport: seasonalPanelReport,
  onSeasonalAction: seasonalAction,
  onSpecialRoute: (route) => guidanceRoute(route),
  getStaffReport: staffReport,
  getAdministrationReport: administrationReportForHud,
  onHireDepartmentStaff: hireDepartmentStaffAction,
  onFireDepartmentStaff: fireDepartmentStaffAction,
  onHireDepartmentManager: hireDepartmentManagerAction,
  onUpgradeDepartmentManager: upgradeDepartmentManagerAction,
  onFireDepartmentManager: fireDepartmentManagerAction,
  onBuyDepartmentUpgrade: buyDepartmentUpgradeAction,
  onResolveAdministrationProblem: resolveAdministrationProblemAction,
  onSetDepartmentAutomation: setDepartmentAutomationAction,
  onRunAdministrationAutomation: runAdministrationAutomationAction,
  onStartCampaign: startCampaignAction,
  onStartPromotion: startPromotionAction,
  onStartPromoEvent: startPromoEventAction,
  onStartOpening: startOpeningAction,
  onBuyAdSpace: buyAdSpaceAction,
  onAssignOperationStaff: assignOperationStaffAction,
  onAssignOperationPerson: assignOperationPersonAction,
  onBuySecurityInfra: buySecurityInfraAction,
  onResolveOccurrence: resolveOccurrenceAction,
  onPerformMaintenance: performMaintenanceAction,
  onSetOperationsAutomation: setOperationsAutomationAction,
  getStoreUpgrades: storeUpgradesReport,
  getUpgradesOverview: upgradesOverview,
  getMallReport: mallReport,
  getReputationReport: reputationReport,
  getMissionsReport: missionsReport,
  getEntertainmentReport: entertainmentReport,
  onStartEvent: startEventAction,
  onOpenAttraction: (storeId) => selectStore(storeId),
  onBuildAttraction: (typeId) => startPlacement(typeId),
  onClaimMission: claimMissionAction,
  onBuyOfflineUpgrade: buyOfflineUpgradeAction,
  onCollectOffline: collectOfflineAction,
  onUpgradeStoreLevel: upgradeStoreLevelAction,
  onBuySpecial: buySpecialAction,
  onOpenUpgrades: () => {
    if (selectedStoreId) {
      const instance = state.stores.find((s) => s.id === selectedStoreId);
      if (instance) {
        hud.openStorePanel(storeDetails(instance), { openDetail: 'upgrade' });
        return;
      }
    }
    hud.openUpgradesPanel();
  },
  onOpenStoreUpgrades: (storeId) => selectStore(storeId, { openDetail: 'upgrade' }),
  onHireStaff: hireStaffAction,
  onFireStaff: fireStaffAction,
  onUpgradeStaff: upgradeStaffAction,
  onCareerAction: careerAction,
  onChooseStore: startPlacement,
  getCommercialReport: () => buildCommercialReport(state, computeEconomy(state)),
  onOpenStore: (storeId) => selectStore(storeId),
  onSignContract: signContractAction,
  onContractChoice: (optionId) => {
    const typeId = pendingContractTypeId;
    pendingContractTypeId = null;
    if (typeId) startPlacement(typeId, { contractOptionId: optionId });
  },
  onContractCancel: () => {
    pendingContractTypeId = null;
    hud.closePanel();
    hud.openBuildMenu({
      subtitle: 'Nada foi cobrado — escolha outro estabelecimento ou assine quando quiser',
    });
  },
  getDecorationReport: decorationReport,
  onOpenDecorMenu: () => {
    if (decorationPlacement) return;
    hud.openDecorMenu();
  },
  onChooseDecoration: startDecorationPlacement,
  onRotatePlacement: rotateDecorationPlacement,
  onMoveDecoration: startMoveDecoration,
  onSellDecoration: sellDecorationAction,
  onCloseDecoration: () => {
    if (selectedDecorationId && !decorationPlacement) deselectDecoration();
  },
  onCloseBuildMenu: () => { targetLotId = null; },
  onConfirmPlacement: confirmPlacement,
  onCancelPlacement: () => cancelPlacement(),
  onCloseStore: () => {
    if (selectedStoreId) deselectStore();
  },
});
function hudStats() {
  return {
    ...state.stats,
    stageName: architectureStage(state).name,
    reputationCategory: categoryForScore(state.stats.reputation).label,
  };
}

hudRef = hud;
syncArchitectureScene();
syncDecorationScene();
syncParkingScene();
syncInventoryScene();
syncProgression({ announce: false });
hud.updateStats(hudStats(), visitors.count, {
  netPerMin: computeEconomy(state).totals.netPerMin, immediate: true,
});
syncMissions({ announce: true, summarize: true });
syncGuidance({ announce: true });
syncEntertainment({ announce: false });
syncAdministrationTick({ announce: false });
syncMarketingTick({ announce: false });
syncOperationsTick({ announce: false });
// A recompensa pendente é gravada antes de o painel aparecer: fechar sem
// coletar mantém exatamente a mesma recompensa esperando na próxima visita.
saveNow();
if (offlineReturn.showPanel && offlineReturn.pending) {
  hud.showOfflineReturn(offlineReturn.pending);
} else if (offlineReturn.status === 'collected-silent' && offlineReturn.collected) {
  hud.showToast(
    `Enquanto você esteve fora (${formatOfflineDuration(offlineReturn.collected.absenceMs)}), o shopping faturou +${formatMoney(offlineReturn.collected.net)}.`,
    { ms: 5600, priority: true },
  );
} else if (migratedOffline) {
  hud.showToast(
    'Novo: ganhos offline! Agora o shopping continua faturando com o jogo fechado (eficiência reduzida, teto inicial de 2h). Toque no saldo para ver e melhorar.',
    { ms: 7000, priority: true },
  );
}
if (migratedDecoration) {
  hud.showToast(
    `Novo: decoração! Toque em Decorar para comprar árvores, bancos, fontes e monumentos e posicionar pelo mapa — beleza atual ${Math.round(decorationEffects(state).beauty.score)}/100, com efeitos reais em satisfação, popularidade e vendas do setor.`,
    { ms: 7000, priority: true },
  );
}
if (migratedParking) {
  const parking = computeEconomy(state).parking;
  hud.showToast(
    `Novo: estacionamento funcional! ${parking.capacity} vaga(s) com veículos entrando e saindo, preço ${parking.priceLabel} por permanência rendendo ${formatMoney(parking.revenuePerMin)}/min. Toque no indicador de visitantes para ver vagas, preço e melhorias de infraestrutura.`,
    { ms: 7600, priority: true },
  );
}
if (migratedArchitecture) {
  hud.showToast(
    'Novo: shopping fechado com andares! A fachada e a cobertura evoluem com os setores; desbloqueie o 1º, 2º e 3º andar no seletor lateral (botão de arquitetura) e construa filiais com escada rolante, elevador e escada.',
    { ms: 8000, priority: true },
  );
}
if (migratedEntertainment) {
  hud.showToast(
    'Novo: entretenimento e atrações! Cinema e fliperama agora têm sessão, fila e ingresso de verdade, e chegaram parque infantil, praça de alimentação, boliche, realidade virtual e mais — com eventos especiais. Veja na aba Atrações do Construir.',
    { ms: 8600, priority: true },
  );
}
if (migratedAdministration) {
  const admin = buildAdministrationReport(state);
  hud.showToast(
    `Novo: administração do shopping! ${admin.totals.departmentsUnlocked} departamento(s) ativo(s) com equipe mínima honesta, sem custo retroativo. Veja em Funcionários → Administração do shopping.`,
    { ms: 8600, priority: true },
  );
}
if (migratedMarketing) {
  hud.showToast(
    'Novo: Central de Marketing! Campanhas, promoções, eventos promocionais, público-alvo, inaugurações e espaços publicitários no mapa, com retorno medido na economia real. Veja em Funcionários → Administração → Marketing.',
    { ms: 8600, priority: true },
  );
}
if (migratedOperations) {
  const quality = qualityReportForHud();
  hud.showToast(
    `Novo: qualidade operacional por área! Limpeza ${Math.round(quality.totals.cleanliness)}/100, segurança ${Math.round(quality.totals.coverage)}/100 e conservação ${Math.round(quality.totals.conservation)}/100, sem sujeira retroativa. Distribua as equipes em Funcionários → Administração → Qualidade.`,
    { ms: 8600, priority: true },
  );
}
if (operationsOffline?.applied && operationsOffline.minutes >= 30) {
  hud.showToast(operationsOffline.message, { ms: 6200, priority: true });
}
if (administrationReturn?.enabledDepartments > 0) {
  hud.showToast(administrationReturn.message, { ms: 6800, priority: true });
}
if (migratedReputation) {
  const category = categoryForScore(state.stats.reputation);
  hud.showToast(
    `Novo: reputação ${Math.round(state.stats.reputation)}/100 (${category.label}), calculada do seu shopping. Toque no indicador de reputação para ver satisfação, popularidade e o que melhorar.`,
    { ms: 7000, priority: true },
  );
}

// Esc cancela o posicionamento (ou fecha menu/painel).
window.addEventListener('keydown', (event) => {
  if ((event.key === 'r' || event.key === 'R') && decorationPlacement) {
    rotateDecorationPlacement();
    return;
  }
  if (event.key !== 'Escape') return;
  if (hud.isOfflineReturnOpen()) hud.hideOfflineReturn(); // coletar depois
  else if (decorationPlacement) cancelDecorationPlacement();
  else if (placement) cancelPlacement();
  else if (hud.isDecorMenuOpen()) hud.closeDecorMenu();
  else if (hud.isBuildMenuOpen()) hud.closeBuildMenu();
  else if (hud.isPanelOpen()) hud.closePanel();
});

// Desktop: a prévia fantasma de decoração acompanha o mouse (sem arrastar).
canvas.addEventListener('pointermove', (event) => {
  if (!decorationPlacement || event.pointerType !== 'mouse' || event.buttons !== 0) return;
  const point = groundPointAt(event.clientX, event.clientY);
  if (point) moveDecorationPreview(point.x, point.z);
});

// ── Responsivo ───────────────────────────────────────────────────────────────
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 0.8 ? 46 : camera.aspect < 1.2 ? 42 : 38;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
applyQuality(state.settings.quality);
resize();

// Primeira visita em tela estreita: afasta um pouco para caber a praça.
if (!hadSave && window.innerWidth < 640) {
  cameraControl.goalDistance = 66;
  cameraControl.currentDistance = 66;
}

// ── Relógio econômico: tick por tempo real + recompensas ───────────────────
// O crédito é contínuo (a cada 500 ms pelo tempo decorrido), mas o feedback
// visual é em ciclos escalonados por loja: cada "+R$ X" é o lucro líquido
// que aquela loja realmente gerou desde o último ciclo dela.
const rewardAccumulators = new Map(); // storeId -> lucro líquido acumulado
const nextPayoutAt = new Map(); // storeId -> instante do próximo ciclo
let economySaveCounter = 0;

function refreshEconomyHud() {
  hud.updateStats(hudStats(), visitors.count, {
    netPerMin: computeEconomy(state).totals.netPerMin,
  });
}

function economyTick() {
  // Aba escondida: nada de creditar 100% pelo tick — o período vira ganho
  // offline ao voltar (troca rápida tem carência, ver visibilitychange).
  if (document.hidden) return null;
  touchOfflinePresence(state);
  const result = accrueEconomy(state);
  // Etapa 19: parcelas vencidas debitam automaticamente (ou atrasam com
  // mora limitada); avisos só quando algo real acontece.
  const financeSync = syncFinance(state);
  for (const notice of financeSync.notices) {
    hud.showToast(notice.text, {
      error: notice.kind === 'parcela-atrasada', ms: 6200, priority: true,
    });
  }
  if (financeSync.changed) {
    saveNow();
    syncGuidance();
  }
  syncProgression();
  for (const perStore of result.perStore) {
    rewardAccumulators.set(
      perStore.storeId,
      (rewardAccumulators.get(perStore.storeId) ?? 0) + perStore.net,
    );
  }
  refreshEconomyHud();
  // Missões: progresso ao vivo, selo e virada de dia das diárias.
  if (economySaveCounter % 4 === 0) syncMissions({ announce: true });
  if (economySaveCounter % 4 === 2) syncGuidance({ announce: true });
  // Painéis abertos acompanham ao vivo. O financeiro re-renderiza a cada
  // ~15 s (ações como comprar/coletar atualizam na hora) para os botões de
  // melhoria offline não serem desanexados do DOM no meio do clique.
  if (economySaveCounter % 30 === 0) hud.updateFinancePanel();
  if (economySaveCounter % 4 === 0) {
    hud.updateInventoryPanel();
    hud.setInventoryBadge(inventoryReport(state).totals.outCount);
    syncInventoryScene();
  }
  if (result.deliveries > 0) {
    hud.showToast(`Entrega recebida: ${result.deliveries} pedido(s) de estoque chegaram às lojas.`, { ms: 4200 });
  }
  if (hud.isReputationOpen() && economySaveCounter % 4 === 0) hud.updateReputationPanel();
  if (hud.isExpansionOpen() && economySaveCounter % 6 === 0) hud.updateExpansionPanel();
  syncParkingScene();
  if (hud.isInfrastructureOpen() && economySaveCounter % 4 === 0) hud.updateInfrastructurePanel();
  if (hud.isMobilityOpen() && economySaveCounter % 4 === 0) hud.updateMobilityPanel();
  if (hud.isCompetitionOpen() && economySaveCounter % 4 === 0) hud.updateCompetitionPanel();
  if (economySaveCounter % 4 === 0) syncSpecialVisitorsScene();
  if (hud.isSpecialOpen() && economySaveCounter % 4 === 0) hud.updateSpecialPanel();
  if (economySaveCounter % 4 === 0) syncSeasonalScene();
  if (hud.isSeasonalOpen() && economySaveCounter % 4 === 0) hud.updateSeasonalPanel();
  if (economySaveCounter % 4 === 0) {
    syncFloorVisitors();
    hud.updateFloorSelector(architectureReport());
  }
  if (hud.isArchitectureOpen() && economySaveCounter % 4 === 0) hud.updateArchitecturePanel();
  if (hud.isCommercialOpen() && economySaveCounter % 6 === 0) hud.updateCommercialPanel();
  if (economySaveCounter % 2 === 0) syncEntertainment({ announce: true });
  if (economySaveCounter % 4 === 0) syncAdministrationTick({ announce: true });
  if (economySaveCounter % 2 === 0) syncMarketingTick({ announce: true });
  if (economySaveCounter % 4 === 0) syncOperationsTick({ announce: true });
  if (hud.isDecorMenuOpen() && economySaveCounter % 10 === 0) hud.refreshDecorMenu();
  if (selectedStoreId) {
    const instance = state.stores.find((s) => s.id === selectedStoreId);
    if (instance) hud.updateStorePanel(storeDetails(instance));
  }
  // Ciclos de pagamento visual escalonados.
  const now = performance.now();
  const { payoutIntervalMs, payoutStaggerMs, minPayoutToShow } = ECONOMY_CONFIG.rewards;
  state.stores.forEach((instance, index) => {
    if (!nextPayoutAt.has(instance.id)) {
      nextPayoutAt.set(instance.id, now + payoutIntervalMs * 0.55 + index * payoutStaggerMs);
    }
    if (now < nextPayoutAt.get(instance.id)) return;
    nextPayoutAt.set(instance.id, now + payoutIntervalMs);
    const amount = rewardAccumulators.get(instance.id) ?? 0;
    rewardAccumulators.set(instance.id, 0);
    const lot = lotById(instance.lotId);
    if (lot && (instance.floor ?? 0) === activeFloor
      && amount >= minPayoutToShow && !document.hidden) {
      hud.spawnReward({
        worldX: lot.x, worldZ: lot.z - 1,
        worldY: (instance.floor ?? 0) * FLOOR_HEIGHT + 7.6,
        amount: Math.round(amount),
        sparkle: effectiveQuality !== 'baixa',
      });
    }
  });
  // Autosave econômico periódico (saldo/livro-caixa), sem gravar a cada tick.
  economySaveCounter += 1;
  if (economySaveCounter >= 20) { // ~10 s
    economySaveCounter = 0;
    scheduleSave();
  }
  return result;
}
setInterval(economyTick, 500);


// ── Loop principal ───────────────────────────────────────────────────────────
const clock = new THREE.Clock();
let elapsed = 0;
let firstFrame = true;

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.1);
  elapsed += dt;
  if (rawDt > 0 && rawDt < 1) {
    fpsEma = fpsEma * 0.95 + (1 / rawDt) * 0.05;
    fpsSamples += 1;
  }
  const nowMs = performance.now();
  if (nowMs - lastQualityCheckAt > 3000) {
    lastQualityCheckAt = nowMs;
    if (fpsSamples > 30) evaluateAutoQuality(fpsEma, nowMs);
  }
  cameraControl.update(dt);
  updatePerformanceLod();
  // Sombra acompanha a vista: sol posicionado em relação ao alvo da câmera,
  // área de sombra proporcional ao zoom (controlada, não o mapa inteiro).
  const shadowSpan = Math.min(effectiveQuality === 'alta' ? 82 : 64, Math.max(42, cameraControl.currentDistance * 0.8));
  if (Math.abs(sun.shadow.camera.right - shadowSpan) > 4) {
    sun.shadow.camera.left = -shadowSpan;
    sun.shadow.camera.right = shadowSpan;
    sun.shadow.camera.top = shadowSpan;
    sun.shadow.camera.bottom = -shadowSpan;
    sun.shadow.camera.updateProjectionMatrix();
  }
  sun.position.set(
    cameraControl.current.x + 55, 78, cameraControl.current.z + 34,
  );
  sun.target.position.set(cameraControl.current.x, cameraControl.currentHeight, cameraControl.current.z);
  world.update(elapsed, dt, 1 + (state.architecture.upgrades.elevadores ?? 0) * 0.35);
  visitors.update(elapsed);
  staffFigures.update(elapsed);
  marketingLayer.update(dt);
  seasonalLayer.update(elapsed);
  operationsLayer.update(dt);
  hud.update(dt); // contador de saldo suave
  hud.updateRewards((x, y, z) => screenPosition(x, y, z));
  renderer.render(scene, camera);
  if (firstFrame) {
    firstFrame = false;
    document.getElementById('loading').classList.add('done');
  }
}
animate();

// Nuvem mais nova que este aparelho? Avisa, nunca substitui sozinho.
(async () => {
  const code = getCloudCode(window.localStorage);
  if (!code) return;
  try {
    const record = await fetchCloudSave(code);
    if (record && compareSaves(state.updatedAt, record) === 'nuvem-mais-nova') {
      hud.showToast(
        `Há um save mais novo na nuvem (${formatSaveDate(record.clientUpdatedAt || record.updatedAt)}). Abra Configurações → Save na nuvem → Baixar da nuvem se quiser continuar dele.`,
        { ms: 10000 },
      );
    }
  } catch { /* sem rede/servidor: segue local em silêncio */ }
})();

// ── Superfície de depuração/teste (usada pela verificação automatizada) ─────
function screenPosition(x, y, z) {
  const v = new THREE.Vector3(x, y, z);
  v.project(camera);
  return {
    x: ((v.x + 1) / 2) * window.innerWidth,
    y: ((1 - v.y) / 2) * window.innerHeight,
  };
}

window.__SHOPPING_EMPIRE__ = {
  version: '0.26.0-etapa26',
  guidanceReport: () => syncGuidance(),
  restartTutorial: () => { restartTutorial(state); syncGuidance(); saveNow(); return tutorialReport(state); },
  skipTutorial: () => { skipTutorial(state); syncGuidance(); saveNow(); return tutorialReport(state); },
  qualityState: () => ({
    setting: state.settings.quality,
    effective: effectiveQuality,
    fps: Math.round(fpsEma * 10) / 10,
    pixelRatio: renderer.getPixelRatio(),
    shadows: renderer.shadowMap.enabled,
    shadowMap: sun.shadow.mapSize.x,
    lod: world.performanceState(),
    visitorFraction: visitors.performanceFraction,
    staffFraction: staffFigures.performanceFraction,
  }),
  lowpolyState: () => ({
    visitors: visitors.lowpolyState(),
    staffFarLod: staffFigures.farLod,
    staffCount: staffFigures.count,
    patrols: staffFigures.departmentState(),
    parking: world.parkingState?.() ?? null,
  }),
  setQuality: applyQuality,
  evaluateAutoQuality: (fps) => {
    autoQualityCooldownUntil = 0;
    return evaluateAutoQuality(fps, performance.now() + 10000);
  },
  sceneProfile: () => {
    const byLayer = {};
    let meshes = 0;
    let casters = 0;
    let triangles = 0;
    scene.traverse((obj) => {
      if (!obj.isMesh) return;
      let node = obj;
      let visible = true;
      while (node) {
        if (!node.visible) { visible = false; break; }
        node = node.parent;
      }
      if (!visible) return;
      let layer = 'outros';
      node = obj;
      while (node) {
        if (node === world.group) layer = 'mundo';
        else if (node === visitors.group) layer = 'visitantes';
        else if (node === staffFigures.group) layer = 'funcionarios';
        else if (node === marketingLayer.group) layer = 'marketing';
        else if (node === operationsLayer.group) layer = 'qualidade';
        node = node.parent;
      }
      const indexCount = obj.geometry?.index?.count
        ?? obj.geometry?.attributes?.position?.count ?? 0;
      const tris = Math.round(indexCount / 3)
        * (obj.isInstancedMesh ? obj.count : 1);
      meshes += 1;
      triangles += tris;
      if (obj.castShadow && renderer.shadowMap.enabled) casters += 1;
      byLayer[layer] ??= { meshes: 0, casters: 0, triangles: 0 };
      byLayer[layer].meshes += 1;
      byLayer[layer].triangles += tris;
      if (obj.castShadow && renderer.shadowMap.enabled) byLayer[layer].casters += 1;
    });
    return {
      meshes, casters, triangles, byLayer,
      drawCalls: renderer.info.render.calls,
      renderedTriangles: renderer.info.render.triangles,
      cameraDistance: cameraControl.currentDistance,
    };
  },
  offlineReturn,
  offlineReport: () => offlineReport(state, computeEconomy(state)),
  collectOffline: collectOfflineAction,
  buyOfflineUpgrade: buyOfflineUpgradeAction,
  // Gancho só de teste: simula uma ausência e prepara o retorno (painel,
  // coleta silenciosa ou nada), sem botão na interface.
  simulateOfflineAbsence: (ms) => {
    const now = Date.now();
    return afterOfflineReturn(prepareOfflineAbsence(state, now - ms, now, 'teste'));
  },
  economyReport: financeReport,
  openFinance: (tab = null) => hud.openFinancePanel(tab),
  openInventory: (options = {}) => hud.openInventoryPanel(options),
  inventoryReport: () => inventoryReport(state, computeEconomy(state)),
  inventoryAction,
  financeAction,
  financeReport: (options) => financeReport(options),
  openStaff: (storeId = null) => hud.openStaffPanel(storeId),
  openUpgrades: () => hud.openUpgradesPanel(),
  openMall: () => hud.openMallPanel(),
  openReputation: () => hud.openReputationPanel(),
  reputationReport,
  openExpansion: (sectorId = null) => hud.openExpansionPanel(sectorId),
  openMissions: (tab = null) => hud.openMissionsPanel(tab),
  missionsReport,
  claimMission: claimMissionAction,
  // Gancho só de teste: simula a data local (virada de dia das diárias).
  // Não é botão na interface; sem argumento, volta para a data real.
  setMissionDate: (dateKey = null) => {
    if (!dateKey) {
      missionDateOverride = null;
    } else {
      const [year, month, day] = dateKey.split('-').map(Number);
      missionDateOverride = new Date(year, month - 1, day, 12).getTime();
    }
    syncMissions({ announce: true });
    saveNow();
    return missionsReport();
  },
  expansionReport,
  buyExpansion: buyExpansionAction,
  architectureReport,
  openArchitecture: () => hud.openArchitecturePanel(),
  selectFloor,
  buyFloor: buyFloorAction,
  buyArchitecture: buyArchitectureAction,
  floorVisitorState: () => visitors.floorVisitorState(),
  entertainmentReport,
  administrationReport: administrationReportForHud,
  openAdministration: (options = {}) => hud.openAdministrationPanel(options),
  hireDepartmentStaff: hireDepartmentStaffAction,
  fireDepartmentStaff: fireDepartmentStaffAction,
  hireDepartmentManager: hireDepartmentManagerAction,
  upgradeDepartmentManager: upgradeDepartmentManagerAction,
  fireDepartmentManager: fireDepartmentManagerAction,
  buyDepartmentUpgrade: buyDepartmentUpgradeAction,
  resolveAdministrationProblem: resolveAdministrationProblemAction,
  setDepartmentAutomation: setDepartmentAutomationAction,
  runAdministrationAutomation: runAdministrationAutomationAction,
  syncAdministration: (now = Date.now(), options = {}) => {
    const result = syncAdministration(state, now, options);
    syncAdministrationScene(result.report);
    hud.updateAdministrationPanel(true);
    saveNow();
    return result;
  },
  marketingReport: marketingReportForHud,
  openMarketing: (section = null) => {
    hud.openAdministrationPanel({ tab: 'marketing', departmentId: null });
    if (section) {
      document.querySelector(`[data-mkt-section="${section}"]`)?.click();
    }
  },
  startCampaign: startCampaignAction,
  startPromotion: startPromotionAction,
  startPromoEvent: startPromoEventAction,
  startOpening: startOpeningAction,
  buyAdSpace: buyAdSpaceAction,
  syncMarketing: (now = Date.now()) => {
    const notices = syncMarketing(state, entertainmentMetrics(), now);
    syncMarketingScene();
    hud.updateAdministrationPanel(true);
    saveNow();
    return notices;
  },
  marketingSceneState: () => marketingLayer.state(),
  qualityReport: qualityReportForHud,
  openQuality: () => hud.openAdministrationPanel({ tab: 'qualidade', departmentId: null }),
  assignOperationStaff: assignOperationStaffAction,
  assignOperationPerson: assignOperationPersonAction,
  buySecurityInfra: buySecurityInfraAction,
  resolveOccurrence: resolveOccurrenceAction,
  performMaintenance: performMaintenanceAction,
  setOperationsAutomation: setOperationsAutomationAction,
  syncOperations: (now = Date.now(), options = {}) => {
    const result = syncOperations(state, now, {
      trafficPerMin: computeEconomy(state).footTrafficPerMin, ...options,
    });
    syncAdministrationScene();
    hud.updateAdministrationPanel(true);
    saveNow();
    return result;
  },
  operationsSceneState: () => operationsLayer.state(),
  openEntertainment: (tab = null) => hud.openEntertainmentPanel(tab),
  startEvent: startEventAction,
  attractionVisitorState: () => visitors.attractionVisitorState(),
  // Avança a cena (visitantes/elevador) em passos — verificação headless
  // em renderização por software roda abaixo de 20fps e o relógio do
  // jogo anda em câmera lenta; isto simula o tempo real de um aparelho.
  advanceScene: (seconds = 10) => {
    syncFloorVisitors();
    syncEntertainmentScene();
    const steps = Math.max(1, Math.round(seconds / 0.1));
    for (let i = 0; i < steps; i += 1) {
      elapsed += 0.1;
      world.update(elapsed, 0.1, 1 + (state.architecture.upgrades.elevadores ?? 0) * 0.35);
      visitors.update(elapsed);
    }
    return visitors.floorVisitorState();
  },
  architectureSceneState: () => world.architectureState(),
  infrastructureReport,
  openInfrastructure: () => hud.openInfrastructurePanel(),
  buyParkingUpgrade: buyParkingUpgradeAction,
  openMobility: () => hud.openMobilityPanel(),
  mobilityReport: mobilityPanelReport,
  buyMobility: buyMobilityAction,
  mobilitySceneState: () => world.mobilityState(),
  openCompetition: (tab) => hud.openCompetitionPanel(tab),
  competitionReport: competitionPanelReport,
  competitionAction,
  openSpecial: (tab) => hud.openSpecialPanel(tab),
  specialReport: specialPanelReport,
  specialAction,
  specialSceneState: () => visitors.specialVisitorState(),
  openSeasonal: (tab) => hud.openSeasonalPanel(tab),
  seasonalReport: seasonalPanelReport,
  seasonalAction,
  seasonalSceneState: () => ({
    ...seasonalSceneState(state),
    layer: seasonalLayer.stats(),
    visitorTheme: visitors.seasonalTheme,
  }),
  setParkingPrice: setParkingPriceAction,
  focusParkingArea,
  spawnParkingVehicle: () => world.parkingVehicles.spawnOne(),
  parkingSceneState: () => world.parkingState(),
  exitParkingVehicle: () => world.parkingVehicles.exitOne(),
  previewExpansion,
  focusSector,
  overview: () => cameraControl.overview(overviewFor(state)),
  mallReport,
  storeUpgradesReport,
  upgradeStoreLevel: upgradeStoreLevelAction,
  buySpecial: buySpecialAction,
  staffReport,
  hireStaff: hireStaffAction,
  fireStaff: fireStaffAction,
  upgradeStaff: upgradeStaffAction,
  freezeRewards: (value) => hud.freezeRewards(value),
  // Gancho só de teste: avança o relógio econômico sem esperar tempo real.
  // Não é botão na interface; o próximo tick real reajusta o marco sem
  // duplicar ganho (ver accrueEconomy).
  advanceEconomy: (ms) => {
    const result = accrueEconomy(state, state.economy.lastAccrualAt + ms);
    for (const perStore of result.perStore) {
      rewardAccumulators.set(
        perStore.storeId,
        (rewardAccumulators.get(perStore.storeId) ?? 0) + perStore.net,
      );
    }
    // Força os ciclos visuais a vencerem já, para a verificação enxergar
    // as recompensas flutuantes sem esperar o intervalo inteiro.
    for (const id of nextPayoutAt.keys()) nextPayoutAt.set(id, 0);
    economyTick();
    return result;
  },
  state,
  camera: cameraControl,
  selectStore: (instanceId = 'cafe-aurora') => selectStore(instanceId),
  openBuildMenu: () => hud.openBuildMenu({}),
  renderThumbnails: () => generateStoreThumbnails(renderer)
    .then((map) => Object.fromEntries(map)),
  renderDecorationThumbnails: () => generateDecorationThumbnails(renderer)
    .then((map) => Object.fromEntries(map)),
  openDecorMenu: () => hud.openDecorMenu(),
  decorationReport,
  startDecorationPlacement,
  moveDecorationPreview,
  rotateDecorationPlacement,
  confirmDecorationPlacement,
  cancelDecorationPlacement: () => cancelDecorationPlacement({ silent: true }),
  selectDecoration,
  startMoveDecoration,
  sellDecoration: sellDecorationAction,
  // Gancho só de teste: compra e posiciona direto (sem prévia), para a
  // verificação encher o mapa e medir draw calls. Não é botão na interface.
  placeDecorationDirect: (typeId, x, z, rotation = 0, sync = true) => {
    const result = buyDecoration(state, typeId, x, z, rotation, Date.now(), placementFloor);
    if (result.ok) {
      recordMissionEvent(state, 'decoration');
      if (sync) syncDecorationScene();
      saveNow();
    }
    return result.ok
      ? { ok: true, id: result.placed.id }
      : { ok: false, reason: result.reason, message: result.message };
  },
  syncDecorationScene,
  groundScreenPosition: (x, z) => screenPosition(x, activeFloor * FLOOR_HEIGHT + 0.6, z),
  decorationScreenPosition(id) {
    const placed = placedDecorations(state).find((d) => d.id === id);
    return placed ? screenPosition(placed.x, 1, placed.z) : null;
  },
  startPlacement,
  pickAt,
  confirmPlacement,
  cancelPlacement: () => cancelPlacement({ silent: true }),
  storeScreenPosition(instanceId = 'cafe-aurora') {
    const instance = state.stores.find((s) => s.id === instanceId);
    const lot = lotById(instance?.lotId ?? 'lote-cafe');
    return screenPosition(lot.x, (lot.floor ?? 0) * FLOOR_HEIGHT + 3.2, lot.z - 1);
  },
  lotScreenPosition(lotId) {
    const lot = lotById(lotId);
    return screenPosition(lot.x, (lot.floor ?? 0) * FLOOR_HEIGHT + 1.2, lot.z);
  },
  snapshot: () => ({
    camera: cameraControl.snapshot(),
    money: state.stats.money,
    finance: {
      spendable: spendableMoney(state),
      loans: (state.finance?.loans ?? []).map((loan) => ({
        id: loan.id, tierId: loan.tierId, principal: loan.principal,
        totalDue: loan.totalDue, paidInstallments: loan.paidInstallments,
        installments: loan.installments, overdue: Boolean(loan.overdueSince),
      })),
      reserves: (state.finance?.reserves ?? []).map((reserve) => ({
        id: reserve.id, name: reserve.name, goal: reserve.goal,
        amount: reserve.amount,
      })),
      events: state.finance?.events?.length ?? 0,
      buckets: state.finance?.buckets?.length ?? 0,
      stats: state.finance?.stats ?? null,
      tab: hud.financeTab(),
      panelOpen: hud.isFinanceOpen(),
    },
    stores: state.stores.map((s) => ({ ...s })),
    inventory: (() => {
      const report = inventoryReport(state, computeEconomy(state));
      return {
        totals: report.totals, stats: report.stats,
        stores: report.stores.map((store) => ({
          storeId: store.storeId, name: store.name, fillRatio: store.fillRatio,
          lowCount: store.lowCount, outCount: store.outCount,
          auto: store.auto, products: store.products,
        })),
        orders: report.orders,
        suppliers: report.suppliers.map((s) => ({ id: s.id, unlocked: s.unlocked })),
        panelOpen: hud.isInventoryOpen(),
        scene: world.inventoryDisplayState(),
      };
    })(),
    freeLots: freeLots(state, activeFloor).map((l) => l.id),
    activeFloor,
    architecture: architectureReport(),
    floorVisitors: visitors.floorVisitorState(),
    entertainment: entertainmentReport(),
    administrationOpen: hud.isAdministrationOpen(),
    administration: (() => {
      const report = administrationReportForHud({ projections: false });
      return {
        totals: report.totals,
        effects: report.effects,
        departments: report.departments.map((d) => ({
          id: d.id, activated: d.activated, efficiency: d.efficiency,
          demand: d.demand, capacity: d.capacity, headcount: d.headcount,
          vacancy: d.vacancy, managerId: d.manager?.id ?? null,
          managerLevel: d.manager?.level ?? 0,
          totalCostPerMin: d.totalCostPerMin,
          automation: d.automation,
          problem: d.problem?.id ?? null,
        })),
        problems: report.problems,
        automation: report.automation,
        stats: report.stats,
        patrols: staffFigures.departmentState(),
      };
    })(),
    marketing: (() => {
      const report = marketingReportForHud();
      return {
        departmentActive: report.departmentActive,
        teamFactor: report.team.factor,
        effects: report.effects,
        active: report.active.map((a) => ({
          kind: a.kind, id: a.def.id, name: a.def.name,
          remainingMs: a.remainingMs, accrued: a.accrued,
        })),
        pendingOpenings: report.pendingOpenings,
        history: report.history,
        historyTotals: report.historyTotals,
        adSpaces: report.adSpaces.map((a) => ({ id: a.def.id, level: a.level })),
        stats: report.stats,
        scene: marketingLayer.state(),
      };
    })(),
    quality: (() => {
      const report = qualityReportForHud();
      return {
        totals: report.totals,
        effects: report.effects,
        areas: report.areas.map((a) => ({
          id: a.id, name: a.name, floor: a.floor,
          cleanliness: a.cleanliness, coverage: a.coverage,
          conservation: a.conservation, quality: a.quality,
          allocated: a.allocated, allocatedPeople: a.allocatedPeople,
        })),
        people: report.people,
        occurrences: report.occurrences,
        pendingMaintenances: report.pendingMaintenances,
        structures: report.structures.map((s) => ({
          id: s.id, conservation: s.conservation, pending: s.pending,
        })),
        securityInfra: report.securityInfra.map((s) => ({ id: s.id, level: s.level })),
        automation: report.automation,
        stats: report.stats,
        scene: operationsLayer.state(),
        patrols: staffFigures.departmentState(),
      };
    })(),
    attractionVisitors: visitors.attractionVisitorState(),
    architectureScene: world.architectureState(),
    selectedStoreId,
    selectionRingVisible: selectedStoreId !== null,
    placement: placement ? { ...placement } : null,
    preview: world.previewState,
    buildMenuOpen: hud.isBuildMenuOpen(),
    decorMenuOpen: hud.isDecorMenuOpen(),
    decorationPanelOpen: hud.isDecorationPanelOpen(),
    selectedDecorationId,
    decorationPlacement: decorationPlacement ? { ...decorationPlacement } : null,
    decorations: (() => {
      const effects = decorationEffects(state);
      return {
        placed: placedDecorations(state).map((d) => ({ ...d })),
        count: placedDecorations(state).length,
        beauty: effects.beauty.score,
        beautyComponents: effects.beauty.components,
        satisfactionBonus: effects.satisfactionBonus,
        popularityBonus: effects.popularityBonus,
        scene: world.decorationState(),
        visitors: visitors.decorationState(),
      };
    })(),
    financeOpen: hud.isFinanceOpen(),
    staffOpen: hud.isStaffOpen(),
    upgradesOpen: hud.isUpgradesOpen(),
    mallOpen: hud.isMallOpen(),
    expansionOpen: hud.isExpansionOpen(),
    missionsOpen: hud.isMissionsOpen(),
    reputationOpen: hud.isReputationOpen(),
    offlineReturnOpen: hud.isOfflineReturnOpen(),
    offline: (() => {
      const report = offlineReport(state, computeEconomy(state));
      return {
        capLevel: report.capLevel, capHours: report.capHours,
        efficiencyLevel: report.efficiencyLevel,
        efficiency: report.efficiency,
        pending: report.pending ? { ...report.pending } : null,
        totalCollected: report.totalCollected,
        collections: report.collections,
      };
    })(),
    missions: (() => {
      const report = missionsReport();
      return {
        readyCount: report.readyCount,
        bonusXp: report.bonusXp,
        dailyDateKey: report.dailyDateKey,
        mainClaimed: report.mainClaimed,
        achievementsClaimed: report.achievementsClaimed,
        decorations: report.decorations,
        stats: report.stats,
      };
    })(),
    missionDecorations: world.missionDecorationsState(),
    reputationDecorations: world.reputationDecorationsState(),
    reputation: (() => {
      const report = reputationReport();
      return {
        score: report.score, target: report.target,
        category: report.category.label, categoryId: report.category.id,
        satisfaction: report.satisfaction.score,
        popularity: report.popularity.score,
        trafficPercent: report.popularity.trafficPercent,
        decorations: report.decorations,
        averageRating: report.averageRating,
        ratings: report.ratings.map((r) => ({ name: r.name, score: r.score })),
      };
    })(),
    expansionsUnlocked: [...state.expansionsUnlocked],
    stage: architectureStage(state),
    sectors: world.sectorState(),
    expansionPreviewId: world.expansionPreviewId,
    cameraBounds: cameraBoundsFor(state),
    mall: mallReport(),
    evolution: world.evolutionState(),
    staffFigures: staffFigures.count,
    staffTotals: {
      employees: computeEconomy(state).totals.employees,
      storeEmployees: computeEconomy(state).totals.storeEmployees,
      departmentEmployees: computeEconomy(state).totals.departmentEmployees,
      salariesPerMin: computeEconomy(state).totals.salariesPerMin,
      storeSalariesPerMin: computeEconomy(state).totals.storeSalariesPerMin,
      departmentSalariesPerMin: computeEconomy(state).totals.departmentSalariesPerMin,
      automatedStores: state.stores.filter(
        (inst) => storeStaffSummary(state, inst).automationComplete,
      ).length,
    },
    activeRewards: hud.activeRewardCount(),
    economy: {
      netPerMin: computeEconomy(state).totals.netPerMin,
      grossPerMin: computeEconomy(state).totals.grossPerMin,
      satisfaction: computeEconomy(state).totals.satisfaction,
      visitorSatisfaction: visitorSatisfaction(state, computeEconomy(state)).score,
      ledger: ledgerTotals(state.economy),
    },
    visitors: visitors.count,
    visitorPositions: visitors.walkerPositions(),
    infrastructureOpen: hud.isInfrastructureOpen(),
    parking: (() => {
      const report = computeEconomy(state);
      return {
        ...report.parking,
        revenueTotal: state.economy.totalParkingRevenue ?? 0,
        infrastructureSpent: state.economy.totalInfrastructure ?? 0,
        scene: world.parkingState(),
      };
    })(),
    guidance: {
      tutorial: tutorialReport(state),
      objective: nextObjective(state, missionsReport()),
      seenUnlocks: [...(state.guidance?.seenUnlocks ?? [])],
    },
    quality: {
      setting: state.settings.quality,
      effective: effectiveQuality,
      fps: Math.round(fpsEma * 10) / 10,
      lod: world.performanceState(),
    },
    commercial: buildCommercialReport(state, computeEconomy(state)),
    commercial: buildCommercialReport(state, computeEconomy(state)),
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
  }),
};
