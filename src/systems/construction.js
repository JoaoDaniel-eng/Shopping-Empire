// ─────────────────────────────────────────────────────────────────────────────
// Sistema de construção e estabelecimentos (Prompt 02) — lógica pura.
//
// Regras de desbloqueio, validação de posicionamento (lote livre, sem
// sobreposição, dentro dos limites), saldo e a construção em si. Não conhece
// Three.js nem DOM: a cena mostra a prévia, a HUD mostra o menu, e este
// módulo decide o que pode ou não acontecer. Testável sem navegador.
//
// Preparado para as próximas fases:
// - melhorias: `level` + `specialUpgrades` na instância (Prompt 06,
//   src/systems/upgrades.js); nível do shopping em progression.js.
// - funcionários: instância tem `staff` (quadro individual, Prompt 05) e
//   `employees` como contagem sincronizada; staff.js contrata/demite/evolui.
// - receita: src/systems/economy.js (Prompt 03) lê as instâncias daqui.
// - clientes entrando: cada instância conhece seu lote (porta na fachada +z).
// - novas categorias: basta adicionar em CATEGORIES + STORE_CATALOG.
// ─────────────────────────────────────────────────────────────────────────────

import { ALL_LOTS, STORE_CATALOG, lotById, storeDefById } from '../data/catalog.js';
import { floorLabel } from '../data/floorsConfig.js';
import { isFloorUnlocked } from './floors.js';
import { baseRoster } from './staff.js';
import { effectiveMallLevel } from './progression.js';
import { isLotUnlocked, sectorBonusFor } from './expansion.js';
import { sectorById } from '../data/expansionConfig.js';
import { decorationsOverlappingLot } from './decoration.js';
import {
  anchorCount, brandOf, brandTierOf, contractRequiredFor, ensureCommercialState,
  isAnchorType, lotFitsSize, pendingContract, sizeOf,
} from './commercial.js';
import { COMMERCIAL_EFFECTS } from '../data/commercialConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';
import { ensureStoreInventory } from './inventory.js';

/** Instância legada do Café Aurora (saves antigos; partida nova nasce vazia — Etapa 21). */
export function initialStores() {
  const def = storeDefById('cafeteria');
  return [{
    id: 'cafe-aurora',
    typeId: 'cafeteria',
    lotId: 'lote-cafe',
    level: 1,
    employees: def.staffBase,
    staff: baseRoster(def, 'cafe-aurora'), // equipe individual (Prompt 05)
    specialUpgrades: [], // melhorias especiais compradas (Prompt 06)
    floor: 0, // pavimento (Prompt 07: preparação para andares futuros)
    builtAt: null, // já existia quando o shopping abriu
    contract: null, // contrato comercial (Etapa 18; café é marca local, sem exigência)
  }];
}

export const builtTypeIds = (state) => new Set(state.stores.map((s) => s.typeId));

export const storeAtLot = (state, lotId) =>
  state.stores.find((s) => s.lotId === lotId) ?? null;

export const isLotFree = (state, lotId) => Boolean(lotById(lotId)) && !storeAtLot(state, lotId);

/** Lotes livres E desbloqueados; com `floor`, só daquele pavimento. */
export const freeLots = (state, floor = null) =>
  ALL_LOTS.filter((lot) => (floor === null || (lot.floor ?? 0) === floor)
    && isLotUnlocked(state, lot) && isLotFree(state, lot.id));

export const builtTypeIdsOnFloor = (state, floor = 0) =>
  new Set(state.stores.filter((s) => (s.floor ?? 0) === floor).map((s) => s.typeId));

/** Nome exibível da unidade: filial de andar superior é identificada. */
export function storeDisplayName(instance) {
  const def = storeDefById(instance?.typeId);
  const name = def?.name ?? 'Loja';
  const floor = instance?.floor ?? 0;
  return floor > 0 ? `${name} · ${floorLabel(floor)}` : name;
}

/** O requisito de desbloqueio da definição já foi cumprido? */
export function isUnlocked(def, state) {
  const unlock = def.unlock ?? { type: 'start' };
  switch (unlock.type) {
    case 'start':
    case 'built':
      return true;
    case 'stores':
      return state.stores.length >= unlock.count;
    case 'mallLevel':
      return effectiveMallLevel(state) >= unlock.level;
    case 'commercial': {
      // Expansão comercial (Etapa 18): o shopping atrai marcas maiores
      // conforme nível, reputação, estabelecimentos, setores e receita.
      if (unlock.mallLevel && effectiveMallLevel(state) < unlock.mallLevel) return false;
      if (unlock.stores && state.stores.length < unlock.stores) return false;
      if (unlock.sectors && (state.expansionsUnlocked ?? []).length < unlock.sectors) return false;
      if (unlock.reputation) {
        const raw = Number(state.reputation?.score ?? state.stats?.reputation);
        const reputation = Number.isFinite(raw) && raw > 5 ? Math.min(100, raw) : 0;
        if (reputation < unlock.reputation) return false;
      }
      if (unlock.revenue) {
        const revenue = (state.economy?.totalSales ?? 0) + (state.economy?.totalRent ?? 0);
        if (revenue < unlock.revenue) return false;
      }
      return true;
    }
    case 'entertainment': {
      // Atrações (Etapa 14): requisitos combinados — nível do shopping,
      // reputação e/ou nº de estabelecimentos. minFloor é do lote e é
      // validado em validatePlacement/storeStatus.
      if (unlock.mallLevel && effectiveMallLevel(state) < unlock.mallLevel) return false;
      if (unlock.stores && state.stores.length < unlock.stores) return false;
      if (unlock.reputation) {
        const raw = Number(state.reputation?.score ?? state.stats?.reputation);
        const reputation = Number.isFinite(raw) && raw > 5 ? Math.min(100, raw) : 0;
        if (reputation < unlock.reputation) return false;
      }
      return true;
    }
    default:
      return false;
  }
}

/** Texto do requisito, como aparece no card da loja bloqueada. */
export function requirementLabel(def) {
  const unlock = def.unlock ?? { type: 'start' };
  switch (unlock.type) {
    case 'stores':
      return `Tenha ${unlock.count} lojas no shopping`;
    case 'mallLevel':
      return `Shopping nível ${unlock.level}`;
    case 'commercial': {
      const parts = [];
      if (unlock.mallLevel) parts.push(`Shopping nível ${unlock.mallLevel}`);
      if (unlock.reputation) parts.push(`reputação ${unlock.reputation}`);
      if (unlock.stores) parts.push(`${unlock.stores} estabelecimentos`);
      if (unlock.sectors) parts.push(`${unlock.sectors} setor(es) desbloqueado(s)`);
      if (unlock.revenue) parts.push(`R$ ${unlock.revenue.toLocaleString('pt-BR')} de receita acumulada`);
      return parts.join(' · ') || 'Disponível desde o início';
    }
    case 'entertainment': {
      const parts = [];
      if (unlock.mallLevel) parts.push(`Shopping nível ${unlock.mallLevel}`);
      if (unlock.reputation) parts.push(`reputação ${unlock.reputation}`);
      if (unlock.stores) parts.push(`${unlock.stores} estabelecimentos`);
      if (unlock.minFloor) parts.push(`a partir do ${floorLabel(unlock.minFloor)}`);
      return parts.join(' · ') || 'Disponível desde o início';
    }
    case 'built':
      return 'Loja inicial do shopping';
    default:
      return 'Disponível desde o início';
  }
}

/**
 * Estado de um tipo de loja no menu de construção:
 * 'construida' | 'bloqueada' | 'sem-saldo' | 'disponivel'
 */
export function storeStatus(def, state, floor = 0) {
  // Uma unidade do tipo por pavimento; andar superior aceita filial de
  // tipo já existente no térreo/outro andar (Etapa 13). Âncora é única no
  // complexo inteiro e respeita o limite de âncoras (Etapa 18).
  if (builtTypeIdsOnFloor(state, floor).has(def.id)) return 'construida';
  if (isAnchorType(def.id) && builtTypeIds(state).has(def.id)) return 'construida';
  if (!isUnlocked(def, state)) return 'bloqueada';
  if (isAnchorType(def.id) && anchorCount(state) >= COMMERCIAL_EFFECTS.anchorLimit) {
    return 'limite-ancoras';
  }
  if ((def.unlock?.minFloor ?? 0) > floor) return 'andar-bloqueado';
  if (!isFloorUnlocked(state, floor)) return 'andar-bloqueado';
  const suitable = freeLots(state, floor).filter((lot) => lotFitsSize(def, lot).ok);
  if (suitable.length === 0) {
    return freeLots(state, floor).length === 0 ? 'sem-lote' : 'sem-espaco';
  }
  if (spendableMoney(state) < def.cost) return 'sem-saldo';
  return 'disponivel';
}

/** Motivo legível do bloqueio no catálogo (null quando disponível). */
export function blockReasonFor(def, state, floor = 0) {
  const status = storeStatus(def, state, floor);
  switch (status) {
    case 'disponivel': return null;
    case 'construida':
      return isAnchorType(def.id)
        ? 'Âncora já aberta no complexo (uma unidade por âncora)'
        : 'Já construída neste pavimento';
    case 'bloqueada': return requirementLabel(def);
    case 'limite-ancoras':
      return `Limite de ${COMMERCIAL_EFFECTS.anchorLimit} âncoras atingido — escolha estratégica do complexo`;
    case 'andar-bloqueado':
      return (def.unlock?.minFloor ?? 0) > floor
        ? `A partir do ${floorLabel(def.unlock.minFloor)}`
        : `${floorLabel(floor)} ainda não construído`;
    case 'sem-lote': return 'Nenhum lote livre — desbloqueie um setor ou andar';
    case 'sem-espaco':
      return 'Precisa de lote de setor desbloqueado ou andar superior (porte grande/âncora)';
    case 'sem-saldo': return 'Saldo insuficiente';
    default: return status;
  }
}

/** Catálogo inteiro com o estado de cada loja (para o menu). */
export function catalogWithStatus(state, floor = 0) {
  return STORE_CATALOG.map((def) => {
    const brand = brandOf(def.id);
    return {
      def,
      floor,
      branch: floor > 0 && builtTypeIds(state).has(def.id),
      status: storeStatus(def, state, floor),
      requirement: requirementLabel(def),
      blockReason: blockReasonFor(def, state, floor),
      // Expansão comercial (Etapa 18): marca/porte/prestígio/contrato no card.
      brand,
      size: sizeOf(brand.size),
      tier: brandTierOf(def.id),
      anchor: isAnchorType(def.id),
      contractRequired: contractRequiredFor(def.id),
    };
  });
}

/**
 * Valida posicionar `typeId` em `lotId`. Devolve { ok: true } ou
 * { ok: false, reason, message } — a mensagem é exibível ao jogador.
 * É a barreira contra sobreposição e saída dos limites do terreno:
 * só lotes do catálogo, livres, com loja desbloqueada e saldo suficiente.
 */
export function validatePlacement(state, typeId, lotId) {
  const def = storeDefById(typeId);
  if (!def) return { ok: false, reason: 'tipo-invalido', message: 'Loja desconhecida.' };
  const lot = lotById(lotId);
  if (!lot) return { ok: false, reason: 'lote-invalido', message: 'Escolha um lote livre do mapa.' };
  if (builtTypeIdsOnFloor(state, lot.floor ?? 0).has(typeId)) {
    return {
      ok: false, reason: 'ja-construida',
      message: (lot.floor ?? 0) > 0
        ? `${def.name} já tem uma unidade no ${floorLabel(lot.floor)}.`
        : `${def.name} já foi construída.`,
    };
  }
  if ((lot.floor ?? 0) > 0 && !isFloorUnlocked(state, lot.floor)) {
    return {
      ok: false, reason: 'andar-bloqueado',
      message: `O ${floorLabel(lot.floor)} ainda não foi construído. Desbloqueie o pavimento no painel do shopping.`,
    };
  }
  if (!isUnlocked(def, state)) {
    return { ok: false, reason: 'bloqueada', message: `${def.name} ainda está bloqueada: ${requirementLabel(def).toLowerCase()}.` };
  }
  if ((def.unlock?.minFloor ?? 0) > (lot.floor ?? 0)) {
    return {
      ok: false, reason: 'andar-bloqueado',
      message: `${def.name} é uma atração de pavimento superior: construa a partir do ${floorLabel(def.unlock.minFloor)}.`,
    };
  }
  if (!isLotUnlocked(state, lot)) {
    const sector = sectorById(lot.sectorId);
    return {
      ok: false, reason: 'setor-bloqueado',
      message: `Este lote fica no ${sector?.name ?? 'setor bloqueado'}, ainda cercado. Desbloqueie a expansão para construir aqui.`,
    };
  }
  if (isAnchorType(typeId) && builtTypeIds(state).has(typeId)) {
    return {
      ok: false, reason: 'ancora-duplicada',
      message: `${def.name} já é a âncora aberta no complexo — uma unidade por âncora.`,
    };
  }
  if (isAnchorType(typeId) && anchorCount(state) >= COMMERCIAL_EFFECTS.anchorLimit) {
    return {
      ok: false, reason: 'limite-ancoras',
      message: `Limite de ${COMMERCIAL_EFFECTS.anchorLimit} âncoras atingido neste complexo.`,
    };
  }
  const fits = lotFitsSize(def, lot);
  if (!fits.ok) return { ok: false, reason: 'sem-espaco', message: fits.message };
  const decorationsOnLot = decorationsOverlappingLot(state, lot);
  if (decorationsOnLot.length > 0) {
    return {
      ok: false, reason: 'decoracao-no-lote',
      message: 'Há uma decoração encostando neste lote (espaço reservado). Mova ou venda a decoração para construir aqui.',
    };
  }
  const occupant = storeAtLot(state, lotId);
  if (occupant) {
    const occupantName = storeDefById(occupant.typeId)?.name ?? 'Outra loja';
    return { ok: false, reason: 'lote-ocupado', message: `${occupantName} já ocupa este lote. Escolha um lote livre.` };
  }
  if (spendableMoney(state) < def.cost) {
    return { ok: false, reason: 'sem-saldo', message: `Saldo insuficiente para construir ${def.name}.` };
  }
  return { ok: true };
}

/**
 * Constrói a loja: valida, deduz o custo e registra a instância no estado.
 * Em caso de erro, NÃO altera o estado (nem cobra nada).
 * Devolve { ok, store?, unlockedNow: [defs que acabaram de desbloquear] }.
 */
export function buildStore(state, typeId, lotId, now = Date.now(), options = {}) {
  const validation = validatePlacement(state, typeId, lotId);
  if (!validation.ok) return { ...validation, unlockedNow: [] };

  const lockedBefore = new Set(
    STORE_CATALOG.filter((def) => !isUnlocked(def, state)).map((def) => def.id),
  );
  const def = storeDefById(typeId);
  // Contrato comercial (Etapa 18): marca de prestígio alto/âncora abre com
  // a opção escolhida pelo jogador (taxa de instalação junto da obra).
  // Sem opção escolhida (API/testes), a loja abre na condição base e o
  // contrato pode ser assinado no painel da loja — nunca fecha nem pune.
  const pending = options.contractOptionId
    ? pendingContract(state, def, options.contractOptionId, now) : null;
  if (options.contractOptionId && !pending) {
    return { ok: false, reason: 'contrato-invalido', message: 'Opção de contrato desconhecida.', unlockedNow: [] };
  }
  const contractFee = pending?.fee ?? 0;
  if (spendableMoney(state) < def.cost + contractFee) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente para construir ${def.name} com a instalação do contrato.`,
      unlockedNow: [],
    };
  }
  state.stats.money = Math.round((state.stats.money - def.cost - contractFee) * 100) / 100;
  // Mesmo livro-caixa da economia: gasto de construção fica registrado.
  if (state.economy) {
    state.economy.totalConstruction = Math.round(
      (state.economy.totalConstruction + def.cost) * 100,
    ) / 100;
    if (contractFee > 0) {
      state.economy.totalContractFees = Math.round(
        ((state.economy.totalContractFees ?? 0) + contractFee) * 100,
      ) / 100;
    }
  }
  const store = {
    id: `${typeId}-${lotId}`,
    typeId,
    lotId,
    level: 1,
    employees: def.staffBase, // loja abre já com a equipe base trabalhando
    staff: baseRoster(def, `${typeId}-${lotId}`),
    specialUpgrades: [],
    floor: lotById(lotId)?.floor ?? 0,
    builtAt: now,
    contract: pending?.contract ?? null,
  };
  if (pending) {
    const commercial = ensureCommercialState(state);
    commercial.stats.contractsSigned += 1;
    commercial.stats.contractFeesPaid = Math.round(
      (commercial.stats.contractFeesPaid + contractFee) * 100,
    ) / 100;
  }
  if (isAnchorType(typeId)) {
    ensureCommercialState(state).stats.anchorsBuilt += 1;
  }
  recordFinanceEvent(state, {
    category: 'construcao',
    label: `Construção de ${def.name}${contractFee > 0 ? ' (com instalação do contrato)' : ''}`,
    amount: -(def.cost + contractFee),
    now,
    investment: true,
  });
  state.stores.push(store);
  // Etapa 20: loja abre com estoque inicial incluso e reposição ligada.
  ensureStoreInventory(state, store, now);
  const unlockedNow = STORE_CATALOG.filter(
    (d) => lockedBefore.has(d.id) && isUnlocked(d, state) && !builtTypeIds(state).has(d.id),
  );
  return { ok: true, store, def, unlockedNow, contractFee };
}

/** Bônus de setor da loja se construída neste lote (prévia/menu/painel). */
export function placementSectorBonus(typeId, lotId) {
  return sectorBonusFor(storeDefById(typeId), lotById(lotId));
}
