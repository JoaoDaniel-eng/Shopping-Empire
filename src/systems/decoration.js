// ─────────────────────────────────────────────────────────────────────────────
// Decoração e personalização (Etapa 11) — lógica pura e testável.
//
// O jogador compra objetos do catálogo (data/decorationConfig.js) com o
// dinheiro principal e posiciona livremente nas áreas desbloqueadas (praça,
// setores e parque norte), em grade fina e com rotação de 45°. A validação
// impede sobreposição com lotes/lojas, caminhos principais, praça/fonte,
// entrada, infraestrutura dos setores (avenidas, estacionamentos,
// pracinhas, placas) e outras decorações — os espaços reservados dos
// setores (Prompt 07) são áreas livres designadas para decorar.
//
// BELEZA 0–100: paisagismo base que o shopping já tem + quantidade com
// retorno decrescente (repetir o mesmo tipo vale cada vez menos),
// variedade de categorias, distribuição pelas áreas, presença de
// jardins/iluminação e equilíbrio comércio × convivência. Efeitos reais e
// com teto, sem duplicar sistemas: bônus de satisfação dos visitantes
// (que alimenta a reputação pelo fator existente), bônus de popularidade
// (fluxo) e atratividade do setor decorado (vendas/satisfação das lojas
// da área, aplicado na economia — projeção e resultado usam o mesmo
// computeEconomy).
// ─────────────────────────────────────────────────────────────────────────────

import { LOTS, lotsOfFloor } from '../data/catalog.js';
import { ATRIUM, FLOOR_HEIGHT, UPPER_DECK, floorLabel } from '../data/floorsConfig.js';
import { isFloorUnlocked } from './floors.js';
import { PARKING_AREAS } from '../data/parkingConfig.js';
import { SECTORS, sectorById } from '../data/expansionConfig.js';
import {
  DECORATION_CATALOG, DECORATION_CATEGORIES, DECORATION_CONFIG,
  decorationCategoryLabel, decorationDefById,
} from '../data/decorationConfig.js';
import { recordFinanceEvent, spendableMoney } from './financeCore.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;

/** Parque norte, entre os setores do fundo (área decorável própria). */
export const NORTH_PARK = Object.freeze({
  id: 'parque-norte', name: 'Parque Norte',
  rect: { x: 0, z: -58, w: 20, d: 20 },
});

/** Espaços reservados de decoração dos setores/parque (Prompt 07). */
export const DECOR_RESERVE_PADS = Object.freeze([
  { sectorId: 'expansao-oeste', x: -46.8, z: 20.8, w: 4.8, d: 4.8 },
  { sectorId: 'expansao-leste', x: 46.8, z: 20.8, w: 4.8, d: 4.8 },
  { sectorId: 'expansao-norte', x: 24.5, z: -29.4, w: 4.8, d: 4.8 },
  { sectorId: 'expansao-noroeste', x: -27.2, z: -66.6, w: 4.8, d: 4.8 },
  { sectorId: 'expansao-nordeste', x: 27.2, z: -66.6, w: 4.8, d: 4.8 },
  { sectorId: 'parque-norte', x: 5.8, z: -57, w: 4.8, d: 4.8 },
]);

/**
 * Altura do chão onde o modelo apoia: piso do setor/parque, espaço
 * reservado ou gramado da praça (espelha as alturas de scene/world.js).
 */
export function decorationBaseY(state, x, z, floor = 0) {
  if (floor > 0) return floor * FLOOR_HEIGHT + 0.16;
  if (DECOR_RESERVE_PADS.some((pad) => pointInRect(x, z, pad))) return 0.24;
  const area = decorationAreaAt(state, x, z);
  if (!area) return 0.02;
  if (area.id === NORTH_PARK.id) return 0.11;
  return area.id === 'praca-inicial' ? 0.02 : 0.12;
}

export const placedDecorations = (state) =>
  (Array.isArray(state?.decorations) ? state.decorations : [])
    .filter((d) => decorationDefById(d.typeId));

/** Áreas onde decorar é permitido hoje (praça + setores + parque). */
export function decorableAreas(state, floor = 0) {
  if (floor > 0) {
    return isFloorUnlocked(state, floor)
      ? [{ id: `pavimento-${floor}`, name: floorLabel(floor), rect: UPPER_DECK, floor }]
      : [];
  }
  const unlocked = new Set(state?.expansionsUnlocked ?? []);
  const areas = SECTORS
    .filter((s) => s.id === 'praca-inicial' || unlocked.has(s.id))
    .map((s) => ({ id: s.id, name: s.name, rect: s.rect }));
  if (unlocked.has('expansao-noroeste') || unlocked.has('expansao-nordeste')) {
    areas.push({ id: NORTH_PARK.id, name: NORTH_PARK.name, rect: NORTH_PARK.rect });
  }
  return areas;
}

const pointInRect = (x, z, rect, margin = 0) =>
  Math.abs(x - rect.x) <= rect.w / 2 - margin
  && Math.abs(z - rect.z) <= rect.d / 2 - margin;

/** Área (praça/setor/parque) de um ponto, ou null fora das desbloqueadas. */
export function decorationAreaAt(state, x, z, floor = 0) {
  const areas = decorableAreas(state, floor);
  // Parque primeiro: ele encosta nos setores do fundo.
  const park = areas.find((a) => a.id === NORTH_PARK.id);
  if (park && pointInRect(x, z, park.rect)) return park;
  return areas.find((a) => a.id !== NORTH_PARK.id && pointInRect(x, z, a.rect)) ?? null;
}

// ── Geometria de posicionamento (pegada orientada, rotação de 45°) ──────────

export function snapToGrid(value, config = DECORATION_CONFIG) {
  return Math.round(value / config.gridStep) * config.gridStep;
}

/** Gira um ponto local pela rotação da decoração (graus, sentido do mapa). */
export function rotatePoint(x, z, rotationDeg) {
  const rad = ((rotationDeg ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: x * cos + z * sin, z: -x * sin + z * cos };
}

/** Encaixa uma posição do mapa na grade fina de posicionamento. */
export function snapDecorationPosition(x, z, config = DECORATION_CONFIG) {
  return { x: snapToGrid(x, config), z: snapToGrid(z, config) };
}

export function normalizeRotation(rotation, config = DECORATION_CONFIG) {
  const step = config.rotationStepDeg;
  const value = Number.isFinite(rotation) ? rotation : 0;
  return ((Math.round(value / step) * step) % 360 + 360) % 360;
}

/** Cantos da pegada orientada de um objeto centrado em (x, z). */
export function footprintCorners(def, x, z, rotationDeg) {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = def.footprint.w / 2;
  const hd = def.footprint.d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => ({
    x: x + lx * cos - lz * sin,
    z: z + lx * sin + lz * cos,
  }));
}

function projectOnAxis(corners, ax, az) {
  let min = Infinity;
  let max = -Infinity;
  for (const c of corners) {
    const p = c.x * ax + c.z * az;
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return [min, max];
}

/** Sobreposição entre duas pegadas orientadas (SAT, com tolerância). */
export function footprintsOverlap(a, b) {
  const axes = [];
  for (const corners of [a, b]) {
    for (const i of [0, 1]) {
      const p = corners[i];
      const q = corners[(i + 1) % corners.length];
      const ex = q.x - p.x;
      const ez = q.z - p.z;
      const len = Math.hypot(ex, ez) || 1;
      axes.push([-ez / len, ex / len]);
    }
  }
  const EPS = 0.03; // encostar lado a lado é permitido
  for (const [ax, az] of axes) {
    const [aMin, aMax] = projectOnAxis(a, ax, az);
    const [bMin, bMax] = projectOnAxis(b, ax, az);
    if (aMax <= bMin + EPS || bMax <= aMin + EPS) return false;
  }
  return true;
}

const rectCorners = (rect) => footprintCorners(
  { footprint: { w: rect.w, d: rect.d } }, rect.x, rect.z, 0,
);

function circleOverlapsFootprint(circle, def, x, z, rotationDeg) {
  const rad = (-rotationDeg * Math.PI) / 180;
  const dx = circle.x - x;
  const dz = circle.z - z;
  const lx = dx * Math.cos(rad) - dz * Math.sin(rad);
  const lz = dx * Math.sin(rad) + dz * Math.cos(rad);
  const cx = clamp(lx, -def.footprint.w / 2, def.footprint.w / 2);
  const cz = clamp(lz, -def.footprint.d / 2, def.footprint.d / 2);
  return Math.hypot(lx - cx, lz - cz) < circle.r - 0.03;
}

// ── Áreas bloqueadas (infraestrutura existente do mapa) ─────────────────────
// Coordenadas espelham src/scene/world.js: caminhos, praça, lotes, avenidas,
// estacionamentos, pracinhas e placas de cada setor.

const rect = (x, z, w, d, label) => ({ kind: 'rect', x, z, w, d, label });
const circle = (x, z, r, label) => ({ kind: 'circle', x, z, r, label });

function sectorBlockedShapes(sector) {
  const { rect: r } = sector;
  const local = (shape) => (shape.kind === 'rect'
    ? rect(r.x + shape.x, r.z + shape.z, shape.w, shape.d, shape.label)
    : circle(r.x + shape.x, r.z + shape.z, shape.r, shape.label));
  if (sector.id === 'expansao-oeste' || sector.id === 'expansao-leste') {
    const side = sector.id === 'expansao-oeste' ? -1 : 1;
    return [
      rect(-side * 9.2, 0, 3.8, 48, 'avenida do setor'),
      ...[-8.4, 7.6, 23.6].map((z) => rect(side * 1.8, z, 18.6, 3.6, 'caminho do setor')),
      rect(side * 9.6, 0, 3.2, 30.4, 'estacionamento do setor'),
      circle(-side * 9.2, 0, 3.7, 'pracinha do setor'),
      circle(-side * 9.2, 21.5, 1.7, 'placa do setor'),
      circle(side * 8, -21, 1.7, 'árvore do setor'),
    ].map(local);
  }
  if (sector.id === 'expansao-norte') {
    return [
      rect(0, 8.2, 56, 4, 'avenida do setor'),
      rect(0, -8.5, 48, 3.4, 'caminho do fundo do setor'),
      ...[-18, 0, 18].map((x) => rect(x, 1.8, 3.6, 16.8, 'caminho do setor')),
      rect(-6, -8.6, 34.4, 3.2, 'estacionamento do setor'),
      circle(0, 8.2, 3.7, 'pracinha do setor'),
      circle(13.5, 8.2, 1.9, 'placa do setor'),
      circle(-25, 6.8, 1.7, 'árvore do setor'),
    ].map(local);
  }
  if (sector.id === 'expansao-noroeste' || sector.id === 'expansao-nordeste') {
    const side = sector.id === 'expansao-noroeste' ? -1 : 1;
    return [
      rect(0, 10.2, 28, 4, 'avenida do setor'),
      ...[-7, 7].map((x) => rect(x, 6, 3.6, 8.4, 'caminho do setor')),
      rect(side * 2, -10.6, 20.4, 3.2, 'estacionamento do setor'),
      circle(0, 10.2, 3.7, 'pracinha do setor'),
      circle(-side * 10.6, 10.2, 1.9, 'placa do setor'),
      circle(side * 11.4, 2, 1.7, 'árvore do setor'),
    ].map(local).concat([
      // Conector que desce do setor do fundo até a ala lateral.
      rect(r.x, -36, 4, 24, 'caminho de ligação entre setores'),
    ]);
  }
  return [];
}

const PLAZA_TREES = [
  [-8.6, -8.6], [8.6, -8.6], [-8.6, 8.6], [8.6, 8.6], [-5.6, 14.5], [5.6, 14.5],
  [-5.6, 20.5], [5.6, 20.5], [-12.5, 0], [12.5, 0], [-24.5, 0], [24.5, 0],
  [-5.8, -13], [5.8, -13], [-25.2, -22.5], [25.2, -22.5],
  [-25.2, 22.5], [25.2, 22.5],
];

function blockedShapes(state) {
  const shapes = [
    circle(0, 0, 11.0, 'praça central e fonte'),
    rect(0, 7.5, 7.8, 42.4, 'caminho principal'),
    rect(0, 0, 62.4, 7, 'caminho transversal'),
    circle(8.4, 3.4, 2.3, 'Troféu do Complexo'),
    circle(-8.4, 3.4, 2.3, 'Monumento Estrela'),
    ...PLAZA_TREES.map(([x, z]) => circle(x, z, 1.5, 'árvore da praça')),
    // Parque norte: caminho, lago, árvores, bancos e luminária.
    rect(0, -58, 3.6, 20, 'caminho do parque'),
    circle(-5.5, -57, 2.9, 'lago do parque'),
    circle(-6, -63, 1.7, 'árvore do parque'),
    circle(6.5, -62, 1.6, 'árvore do parque'),
    circle(-7, -52, 1.5, 'árvore do parque'),
    circle(7, -53, 1.6, 'árvore do parque'),
    circle(-3.4, -58, 1.2, 'banco do parque'),
    circle(3.4, -58, 1.2, 'banco do parque'),
    circle(0, -64, 0.8, 'luminária do parque'),
  ];
  for (const lot of LOTS) {
    shapes.push(rect(lot.x, lot.z, lot.w + 0.4, lot.d + 0.4, `lote ${lot.label}`));
  }
  const unlocked = new Set(state?.expansionsUnlocked ?? []);
  for (const sector of SECTORS) {
    if (sector.id !== 'praca-inicial' && unlocked.has(sector.id)) {
      shapes.push(...sectorBlockedShapes(sector));
    }
  }
  // Etapa 12: vagas já expandidas são infraestrutura ocupada — decoração
  // não entra sobre fileira comprada (nem no espaço reservado). Fileira
  // futura continua decorável; aí é a expansão que fica bloqueada até o
  // jogador mover/vender a decoração (systems/parking.js).
  const vagasLevel = Math.min(5, Math.max(0,
    Math.round(Number(state?.parking?.tracks?.vagas) || 0)));
  for (const area of PARKING_AREAS) {
    if (area.sectorId !== 'praca-inicial' && !unlocked.has(area.sectorId)) continue;
    for (const segment of area.segments) {
      if (segment.level > vagasLevel) continue;
      shapes.push({
        ...rect(segment.x, segment.z, segment.w + 0.2, segment.d + 0.2,
          'estacionamento (vagas em uso)'),
        parking: true,
      });
    }
  }
  return shapes;
}

const insideReservePad = (corners) => DECOR_RESERVE_PADS.some((pad) =>
  corners.every((c) => pointInRect(c.x, c.z, pad)));

/** Decorações colocadas cuja pegada encosta num lote (bloqueia construir). */
export function decorationsOverlappingLot(state, lot) {
  if (!lot) return [];
  const lotCorners = rectCorners(rect(lot.x, lot.z, lot.w, lot.d));
  return placedDecorations(state).filter((placed) => {
    if ((placed.floor ?? 0) !== (lot.floor ?? 0)) return false;
    const def = decorationDefById(placed.typeId);
    if (!def) return false;
    return footprintsOverlap(
      footprintCorners(def, placed.x, placed.z, normalizeRotation(placed.rotation)),
      lotCorners,
    );
  });
}

/**
 * Valida posicionar um objeto em (x, z) com rotação. Devolve
 * { ok, reason, message, area } — a mensagem explica o bloqueio ao jogador.
 */
export function validateDecorationPlacement(state, typeId, x, z, rotation = 0, {
  ignoreId = null, floor = 0,
} = {}) {
  const def = decorationDefById(typeId);
  if (!def) return { ok: false, reason: 'tipo-invalido', message: 'Decoração desconhecida.' };
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return { ok: false, reason: 'posicao-invalida', message: 'Posição inválida.' };
  }
  const rot = normalizeRotation(rotation);
  const corners = footprintCorners(def, x, z, rot);
  const area = decorationAreaAt(state, x, z, floor);
  const containing = decorableAreas(state, floor).find((a) =>
    corners.every((c) => pointInRect(c.x, c.z, a.rect)));
  if (!area || !containing) {
    return {
      ok: false, reason: 'fora-da-area',
      message: floor > 0
        ? `Fora da laje do ${floorLabel(floor)} — decore corredores e áreas de convivência do pavimento.`
        : 'Fora das áreas desbloqueadas — decore a praça e os setores liberados.',
      area, floor,
    };
  }
  if (floor > 0) {
    // Pavimento superior: lotes, átrio e circulação vertical são
    // infraestrutura; corredores/convivência ao redor aceitam decoração.
    const upperBlocked = [
      rect(ATRIUM.x, ATRIUM.z, ATRIUM.w + 0.4, ATRIUM.d + 0.4, 'átrio e circulação vertical'),
      ...lotsOfFloor(floor).map((lot) => rect(lot.x, lot.z, lot.w + 0.4, lot.d + 0.4, `lote ${lot.label}`)),
    ];
    for (const shape of upperBlocked) {
      if (footprintsOverlap(corners, rectCorners(shape))) {
        return {
          ok: false, reason: 'sobreposicao',
          message: `Aqui não cabe: sobrepõe ${shape.label}.`,
          area, floor,
        };
      }
    }
  }
  // Espaço reservado: livre de infraestrutura (é para decorar mesmo).
  const inReserve = floor === 0 && insideReservePad(corners);
  if (floor === 0) {
    for (const shape of blockedShapes(state)) {
      if (inReserve && !shape.parking) continue;
      const hit = shape.kind === 'rect'
        ? footprintsOverlap(corners, rectCorners(shape))
        : circleOverlapsFootprint(shape, def, x, z, rot);
      if (hit) {
        return {
          ok: false, reason: 'sobreposicao',
          message: `Aqui não cabe: sobrepõe ${shape.label}.`,
          area,
        };
      }
    }
  }
  // O espaço reservado encosta na borda de um lote em alguns setores: o
  // objeto pode ficar ali (é a área designada), e a construção da loja
  // naquele lote fica bloqueada até mover/vender a decoração — nada some
  // sem o jogador mandar (ver validatePlacement em construction.js).
  for (const placed of placedDecorations(state)) {
    if ((placed.floor ?? 0) !== floor) continue;
    if (ignoreId && placed.id === ignoreId) continue;
    const otherDef = decorationDefById(placed.typeId);
    const otherCorners = footprintCorners(
      otherDef, placed.x, placed.z, normalizeRotation(placed.rotation),
    );
    if (footprintsOverlap(corners, otherCorners)) {
      return {
        ok: false, reason: 'sobreposicao',
        message: `Aqui não cabe: sobrepõe ${otherDef.name}.`,
        area,
      };
    }
  }
  return { ok: true, reason: null, message: '', area, floor, rotation: rot };
}

// ── Desbloqueios e catálogo ──────────────────────────────────────────────────

export function isDecorationUnlocked(def, state) {
  const unlock = def.unlock ?? { type: 'start' };
  switch (unlock.type) {
    case 'start': return true;
    case 'mallLevel': return (state?.stats?.mallLevel ?? 1) >= unlock.level;
    case 'reputation':
      return (state?.reputation?.peakCategoryIndex ?? 0) >= unlock.categoryIndex;
    case 'achievement':
      return (state?.missions?.claimedAchievements ?? []).includes(unlock.id);
    default: return false;
  }
}

export function decorationRequirementLabel(def) {
  const unlock = def.unlock ?? { type: 'start' };
  switch (unlock.type) {
    case 'mallLevel': return `Shopping nível ${unlock.level}`;
    case 'reputation': return `Reputação ${unlock.label}`;
    case 'achievement': return unlock.label;
    default: return 'Disponível desde o início';
  }
}

/** Catálogo com estado de cada item para a interface. */
export function decorationCatalogWithStatus(state) {
  const placed = placedDecorations(state);
  const atLimit = placed.length >= DECORATION_CONFIG.maxPlaced;
  return DECORATION_CATALOG.map((def) => {
    const unlocked = isDecorationUnlocked(def, state);
    const count = placed.filter((d) => d.typeId === def.id).length;
    let status = 'disponivel';
    if (!unlocked) status = 'bloqueada';
    else if (atLimit) status = 'limite';
    else if (spendableMoney(state) < def.price) status = 'sem-saldo';
    return {
      def, status, unlocked, count,
      requirement: decorationRequirementLabel(def),
      categoryLabel: decorationCategoryLabel(def.category),
    };
  });
}

// ── Beleza e efeitos ─────────────────────────────────────────────────────────

/** Pontos efetivos de uma lista, com retorno decrescente por tipo repetido. */
export function effectiveBeautyPoints(list, config = DECORATION_CONFIG) {
  const byType = new Map();
  for (const placed of list) {
    const def = decorationDefById(placed.typeId);
    if (!def) continue;
    byType.set(def.id, (byType.get(def.id) ?? 0) + 1);
  }
  let points = 0;
  for (const [typeId, count] of byType) {
    const def = decorationDefById(typeId);
    // Série geométrica: beauty × (1 + decay + decay² + …)
    points += def.beauty
      * (1 - config.beauty.repeatDecay ** count)
      / (1 - config.beauty.repeatDecay);
  }
  return points;
}

/**
 * Beleza do shopping 0–100 com a composição fator a fator.
 * Sem nenhuma decoração do jogador, vale o paisagismo base.
 */
export function decorationBeauty(state, config = DECORATION_CONFIG) {
  const b = config.beauty;
  const placed = placedDecorations(state);
  const categories = new Set(placed.map((d) => decorationDefById(d.typeId).category));
  const areas = new Set(
    placed.map((d) => decorationAreaAt(state, d.x, d.z, d.floor ?? 0)?.id).filter(Boolean),
  );
  const gardenPoints = effectiveBeautyPoints(
    placed.filter((d) => ['plantas', 'jardins', 'paisagismo']
      .includes(decorationDefById(d.typeId).category)), config,
  );
  const lightPoints = effectiveBeautyPoints(
    placed.filter((d) => decorationDefById(d.typeId).category === 'iluminacao'),
    config,
  );
  const stores = Math.max(1, (state?.stores ?? []).length);
  const byCategory = new Map();
  for (const d of placed) {
    const cat = decorationDefById(d.typeId).category;
    byCategory.set(cat, (byCategory.get(cat) ?? 0) + 1);
  }
  const maxShare = placed.length
    ? Math.max(...byCategory.values()) / placed.length
    : 0;
  const effPoints = effectiveBeautyPoints(placed, config);
  const components = [
    {
      id: 'base', label: 'Paisagismo existente',
      points: b.baseLandscaping, max: b.baseLandscaping,
      detail: 'praça, fonte, árvores e pracinhas dos setores',
    },
    {
      id: 'quantity', label: 'Quantidade de decorações',
      points: b.quantityMax * (1 - Math.exp(-effPoints / b.quantityScale)),
      max: b.quantityMax,
      detail: `${placed.length} objeto(s) colocado(s) — repetir o mesmo rende cada vez menos`,
    },
    {
      id: 'variety', label: 'Variedade',
      points: b.varietyMax * (categories.size / DECORATION_CATEGORIES.length) ** b.varietyExponent,
      max: b.varietyMax,
      detail: `${categories.size} de ${DECORATION_CATEGORIES.length} categorias presentes`,
    },
    {
      id: 'distribution', label: 'Distribuição pelo mapa',
      points: b.distributionMax
        * Math.sqrt(clamp(areas.size / b.distributionAreasForMax, 0, 1)),
      max: b.distributionMax,
      detail: areas.size
        ? `decoração em ${areas.size} área(s) do shopping`
        : 'nenhuma área decorada ainda',
    },
    {
      id: 'gardenLight', label: 'Jardins e iluminação',
      points: b.gardenMax * clamp(gardenPoints / b.gardenPointsForMax, 0, 1)
        + b.lightMax * clamp(lightPoints / b.lightPointsForMax, 0, 1),
      max: b.gardenLightMax,
      detail: 'verde e luz deixam o passeio agradável',
    },
    {
      id: 'balance', label: 'Equilíbrio e organização',
      points: placed.length
        ? b.balanceMax
          * clamp(placed.length / (stores * b.balanceDecorPerStore + 8), 0, 1)
          * (1 - b.balanceConcentrationPenalty * maxShare)
        : 0,
      max: b.balanceMax,
      detail: placed.length
        ? `${placed.length} decoração(ões) para ${stores} loja(s), sem concentrar numa categoria só`
        : 'equilibre comércio e áreas de convivência',
    },
  ];
  const score = clamp(components.reduce((sum, c) => sum + c.points, 0), 0, 100);
  return {
    score: round1(score),
    components: components.map((c) => ({ ...c, points: round1(c.points) })),
    placedCount: placed.length,
    categoryCount: categories.size,
    areaCount: areas.size,
    effectivePoints: round1(effPoints),
  };
}

/**
 * Efeitos reais da beleza, com teto, sobre a beleza acima do paisagismo
 * base: satisfação dos visitantes e popularidade. A reputação sobe pela
 * satisfação (fator existente) — sem contar a beleza duas vezes.
 */
export function decorationEffects(state, config = DECORATION_CONFIG) {
  const beauty = decorationBeauty(state, config);
  const aboveBase = clamp(
    (beauty.score - config.beauty.baseLandscaping)
      / (100 - config.beauty.baseLandscaping),
    0, 1,
  );
  return {
    beauty,
    aboveBase: round2(aboveBase),
    satisfactionBonus: round1(config.effects.satisfactionBonusMax * aboveBase),
    popularityBonus: round1(config.effects.popularityBonusMax * aboveBase),
  };
}

/**
 * Atratividade de uma área decorada: bônus de vendas e satisfação das
 * lojas dela, proporcional aos pontos efetivos colocados ali, com teto.
 * Decoração do parque norte valoriza os dois setores do fundo.
 */
export function decorationSectorBonus(state, sectorId, config = DECORATION_CONFIG, floor = 0) {
  const inArea = placedDecorations(state).filter((d) => {
    if ((d.floor ?? 0) !== floor) return false;
    const areaId = decorationAreaAt(state, d.x, d.z, floor)?.id;
    if (areaId === sectorId) return true;
    return areaId === NORTH_PARK.id
      && (sectorId === 'expansao-noroeste' || sectorId === 'expansao-nordeste');
  });
  const points = effectiveBeautyPoints(inArea, config);
  const salesBonus = Math.min(
    config.effects.sectorSalesBonusMax,
    points * config.effects.sectorSalesBonusPerPoint,
  );
  return {
    points: round1(points),
    count: inArea.length,
    salesBonus,
    salesFactor: 1 + salesBonus,
    salesPercent: round1(salesBonus * 100),
    satisfactionPoints: round1(Math.min(
      config.effects.sectorSatisfactionMax,
      points * config.effects.sectorSatisfactionPerPoint,
    )),
  };
}

/** Relatório completo para o catálogo/painéis. */
export function decorationReport(state) {
  const effects = decorationEffects(state);
  const areas = decorableAreas(state).map((area) => {
    const bonus = decorationSectorBonus(state, area.id);
    return { ...area, bonus, count: bonus.count, salesPercent: bonus.salesPercent };
  });
  return {
    beauty: effects.beauty,
    satisfactionBonus: effects.satisfactionBonus,
    popularityBonus: effects.popularityBonus,
    placedCount: effects.beauty.placedCount,
    maxPlaced: DECORATION_CONFIG.maxPlaced,
    money: state?.stats?.money ?? 0,
    areas,
    catalog: decorationCatalogWithStatus(state),
    placed: placedDecorations(state).map((d) => ({
      ...d,
      def: decorationDefById(d.typeId),
      categoryLabel: decorationCategoryLabel(decorationDefById(d.typeId).category),
      areaName: decorationAreaAt(state, d.x, d.z, d.floor ?? 0)?.name ?? '',
      floor: d.floor ?? 0,
      sellValue: Math.floor(decorationDefById(d.typeId).price
        * DECORATION_CONFIG.sellRefundRatio),
    })),
  };
}

// ── Comprar, mover e vender ──────────────────────────────────────────────────

function ensureDecorationState(state) {
  if (!Array.isArray(state.decorations)) state.decorations = [];
  if (!Number.isFinite(state.nextDecorationSeq) || state.nextDecorationSeq < 1) {
    state.nextDecorationSeq = state.decorations.length + 1;
  }
}

/** Compra e posiciona uma decoração (cobra só se tudo validar). */
export function buyDecoration(state, typeId, x, z, rotation = 0, now = Date.now(), floor = 0) {
  ensureDecorationState(state);
  const def = decorationDefById(typeId);
  if (!def) return { ok: false, reason: 'tipo-invalido', message: 'Decoração desconhecida.' };
  if (!isDecorationUnlocked(def, state)) {
    return {
      ok: false, reason: 'bloqueada',
      message: `${def.name} está bloqueada: requer ${decorationRequirementLabel(def)}.`,
    };
  }
  if (state.decorations.length >= DECORATION_CONFIG.maxPlaced) {
    return {
      ok: false, reason: 'limite',
      message: `Limite de ${DECORATION_CONFIG.maxPlaced} decorações atingido — venda ou mova alguma para abrir espaço.`,
    };
  }
  const snappedX = snapToGrid(x);
  const snappedZ = snapToGrid(z);
  const validation = validateDecorationPlacement(state, typeId, snappedX, snappedZ, rotation, { floor });
  if (!validation.ok) return validation;
  if (spendableMoney(state) < def.price) {
    return {
      ok: false, reason: 'sem-saldo',
      message: `Saldo insuficiente: ${def.name} custa ${def.price.toLocaleString('pt-BR')} reais.`,
    };
  }
  state.stats.money = round2(state.stats.money - def.price);
  if (state.economy) {
    state.economy.totalDecorations = round2(
      (state.economy.totalDecorations ?? 0) + def.price,
    );
  }
  recordFinanceEvent(state, {
    category: 'melhorias', label: `Decoração: ${def.name}`,
    amount: -def.price, now, investment: true,
  });
  const placed = {
    id: `decor-${state.nextDecorationSeq}`,
    typeId: def.id,
    x: snappedX,
    z: snappedZ,
    rotation: validation.rotation,
    floor,
    placedAt: now,
  };
  state.nextDecorationSeq += 1;
  state.decorations.push(placed);
  return { ok: true, placed, def, area: validation.area, beauty: decorationBeauty(state) };
}

/** Reposiciona uma decoração existente, sem custo. */
export function moveDecoration(state, decorationId, x, z, rotation = 0, floor = null) {
  ensureDecorationState(state);
  const placed = state.decorations.find((d) => d.id === decorationId);
  if (!placed) return { ok: false, reason: 'nao-encontrada', message: 'Decoração não encontrada.' };
  const snappedX = snapToGrid(x);
  const snappedZ = snapToGrid(z);
  const targetFloor = floor ?? placed.floor ?? 0;
  const validation = validateDecorationPlacement(
    state, placed.typeId, snappedX, snappedZ, rotation,
    { ignoreId: decorationId, floor: targetFloor },
  );
  if (!validation.ok) return validation;
  placed.x = snappedX;
  placed.z = snappedZ;
  placed.rotation = validation.rotation;
  placed.floor = targetFloor;
  return {
    ok: true, placed, def: decorationDefById(placed.typeId),
    area: validation.area, beauty: decorationBeauty(state),
  };
}

/** Vende/remove uma decoração com reembolso parcial pelo livro-caixa. */
export function sellDecoration(state, decorationId) {
  ensureDecorationState(state);
  const index = state.decorations.findIndex((d) => d.id === decorationId);
  if (index < 0) return { ok: false, reason: 'nao-encontrada', message: 'Decoração não encontrada.' };
  const [placed] = state.decorations.splice(index, 1);
  const def = decorationDefById(placed.typeId);
  const refund = Math.floor((def?.price ?? 0) * DECORATION_CONFIG.sellRefundRatio);
  state.stats.money = round2((state.stats.money ?? 0) + refund);
  if (state.economy) {
    state.economy.totalDecorationSales = round2(
      (state.economy.totalDecorationSales ?? 0) + refund,
    );
  }
  if (refund > 0) {
    recordFinanceEvent(state, {
      category: 'outros', label: `Venda de decoração: ${def?.name ?? 'item'}`,
      amount: refund,
    });
  }
  return { ok: true, placed, def, refund, beauty: decorationBeauty(state) };
}

// ── Saneamento/migração ──────────────────────────────────────────────────────

/**
 * Saneia state.decorations a partir do save: tipo válido, posição na grade,
 * rotação normalizada, ids únicos, dentro de área desbloqueada, sem
 * sobreposição e dentro do limite. O que não valida é descartado (save
 * adulterado nunca quebra o mapa); progresso legítimo é preservado.
 */
export function sanitizeDecorations(state, raw) {
  const clean = [];
  const usedIds = new Set();
  let maxSeq = 0;
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (clean.length >= DECORATION_CONFIG.maxPlaced) break;
      if (!entry || typeof entry !== 'object') continue;
      const def = decorationDefById(entry.typeId);
      if (!def) continue;
      const x = Number(entry.x);
      const z = Number(entry.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const placed = {
        id: typeof entry.id === 'string' && entry.id ? entry.id : `decor-${clean.length + 1}`,
        typeId: def.id,
        x: snapToGrid(clamp(x, -80, 80)),
        z: snapToGrid(clamp(z, -90, 60)),
        rotation: normalizeRotation(Number(entry.rotation)),
        floor: Number.isInteger(entry.floor) ? entry.floor : 0,
        placedAt: Number.isFinite(entry.placedAt) && entry.placedAt > 0
          ? entry.placedAt : null,
      };
      if (usedIds.has(placed.id)) placed.id = `decor-${clean.length + 1}`;
      if (usedIds.has(placed.id)) continue;
      const probe = { ...state, decorations: clean };
      if (!validateDecorationPlacement(probe, placed.typeId, placed.x, placed.z, placed.rotation, { floor: placed.floor }).ok) {
        continue;
      }
      usedIds.add(placed.id);
      const seq = Number(placed.id.replace('decor-', ''));
      if (Number.isFinite(seq)) maxSeq = Math.max(maxSeq, seq);
      clean.push(placed);
    }
  }
  state.decorations = clean;
  state.nextDecorationSeq = maxSeq + 1;
  return clean;
}

export { DECORATION_CATALOG, DECORATION_CONFIG, decorationDefById };
