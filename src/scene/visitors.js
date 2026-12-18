// ─────────────────────────────────────────────────────────────────────────────
// Visitantes ambientes: personagens simples e simpáticos passeando pelos
// caminhos para o shopping parecer vivo já na fundação. Com os setores
// desbloqueados (Prompt 07), rotas novas entram e mais visitantes passeiam
// pelas alas; a popularidade (Prompt 09) enche mais a praça. Na Etapa 11,
// visitantes também sentam nos bancos colocados pelo jogador e descansam
// junto a jardins/fontes/pergolados — ciclo barato (sentar → passear ao
// redor → sentar), sem simulação pesada e sem impacto econômico. Na
// Etapa 12, parte dos visitantes surge no estacionamento e caminha pela
// calçada/faixa até a entrada e a praça, e volta — rotas pré-definidas.
//
// Isto NÃO é o sistema de clientes (que chega em fase futura, com compras,
// filas e satisfação) — é só vida no cenário, sem impacto econômico.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { AMBIENT_VISITORS } from '../data/catalog.js';
import { cylinder, mat, sphere } from './materials.js';
import { seeded } from './props.js';
import { mergeVertexColored } from './mergeStatic.js';
import { FLOOR_HEIGHT } from '../data/floorsConfig.js';

const SHIRTS = [0xe94f64, 0x3a9ad9, 0xf2b544, 0x2e7d7b, 0xb388eb, 0xf2785c, 0x7cc464, 0xffffff];
const PANTS = [0x3d4a6b, 0x77502f, 0x4a4a52, 0x8a5a7a, 0x2e5c5a];
const SKINS = [0xf2c79b, 0xd99e6a, 0xa96b42, 0x7a4a2b, 0xffd9b3];
const HAIRS = [0x3a2a1c, 0x14100c, 0x8a5a2b, 0xd9b26a, 0xb0b0b0, 0xe94f64];

/** Rotas fechadas pelos caminhos do mapa (pontos em unidades de mundo). */
const ROUTES = [
  // Volta ao redor da fonte.
  Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * 7.6, 0.22, Math.sin(a) * 7.6);
  }),
  // Entrada → praça → lote norte, ida e volta pelos lados do caminho.
  [
    new THREE.Vector3(-1.9, 0.14, 27), new THREE.Vector3(-1.9, 0.14, 12),
    new THREE.Vector3(-2.4, 0.22, 3), new THREE.Vector3(-1.9, 0.14, -11),
    new THREE.Vector3(1.9, 0.14, -11), new THREE.Vector3(2.4, 0.22, 3),
    new THREE.Vector3(1.9, 0.14, 12), new THREE.Vector3(1.9, 0.14, 27),
  ],
  // Caminho transversal oeste ↔ leste.
  [
    new THREE.Vector3(-23, 0.12, -1.8), new THREE.Vector3(-8, 0.22, -2.2),
    new THREE.Vector3(8, 0.22, -2.2), new THREE.Vector3(23, 0.12, -1.8),
    new THREE.Vector3(23, 0.12, 1.8), new THREE.Vector3(8, 0.22, 2.2),
    new THREE.Vector3(-8, 0.22, 2.2), new THREE.Vector3(-23, 0.12, 1.8),
  ],
  // Estacionamento principal → calçada → entrada → praça → volta pelo
  // outro lado do estacionamento (Etapa 12).
  [
    new THREE.Vector3(-21, 0.14, 30.4), new THREE.Vector3(-14, 0.14, 29.6),
    new THREE.Vector3(-4, 0.14, 29.4), new THREE.Vector3(-1.9, 0.14, 24),
    new THREE.Vector3(-2.4, 0.22, 8), new THREE.Vector3(-5.5, 0.22, 1.8),
    new THREE.Vector3(5.5, 0.22, 1.8), new THREE.Vector3(2.4, 0.22, 8),
    new THREE.Vector3(1.9, 0.14, 24), new THREE.Vector3(6, 0.14, 29.4),
    new THREE.Vector3(16, 0.14, 29.6), new THREE.Vector3(22, 0.14, 30.4),
    new THREE.Vector3(10, 0.14, 30.6), new THREE.Vector3(-8, 0.14, 30.6),
  ],
  // Passeio até o terraço do Café Aurora.
  [
    new THREE.Vector3(0, 0.14, 20), new THREE.Vector3(-1.9, 0.14, 6),
    new THREE.Vector3(-7, 0.14, 1.8), new THREE.Vector3(-13, 0.14, 1.8),
    new THREE.Vector3(-16.5, 0.28, -2.6), new THREE.Vector3(-18.5, 0.28, -2.6),
    new THREE.Vector3(-13, 0.14, -1.8), new THREE.Vector3(-7, 0.14, -1.8),
    new THREE.Vector3(1.9, 0.14, 6), new THREE.Vector3(1.9, 0.14, 20),
  ],
];

/** Rotas pelos setores desbloqueados (avenidas e pracinhas de cada ala). */
const SECTOR_ROUTES = {
  'expansao-oeste': [
    new THREE.Vector3(-46.4, 0.14, 7.6), new THREE.Vector3(-36, 0.14, 7.6),
    new THREE.Vector3(-29.8, 0.14, 2), new THREE.Vector3(-29.8, 0.14, -16),
    new THREE.Vector3(-36, 0.14, -8.4), new THREE.Vector3(-46.4, 0.14, -8.4),
    new THREE.Vector3(-46.4, 0.14, 0),
  ],
  'expansao-leste': [
    new THREE.Vector3(46.4, 0.14, 7.6), new THREE.Vector3(36, 0.14, 7.6),
    new THREE.Vector3(29.8, 0.14, 2), new THREE.Vector3(29.8, 0.14, -16),
    new THREE.Vector3(36, 0.14, -8.4), new THREE.Vector3(46.4, 0.14, -8.4),
    new THREE.Vector3(46.4, 0.14, 0),
  ],
  'expansao-norte': [
    new THREE.Vector3(-18, 0.14, -42.6), new THREE.Vector3(-18, 0.14, -34),
    new THREE.Vector3(-8, 0.14, -28.2), new THREE.Vector3(14, 0.14, -28.2),
    new THREE.Vector3(18, 0.14, -34), new THREE.Vector3(6, 0.14, -42.6),
    new THREE.Vector3(-8, 0.14, -42.6),
  ],
  'expansao-noroeste': [
    new THREE.Vector3(-38, 0.14, -30), new THREE.Vector3(-38, 0.14, -47.5),
    new THREE.Vector3(-45, 0.14, -50), new THREE.Vector3(-31, 0.14, -50),
    new THREE.Vector3(-38, 0.14, -58),
  ],
  'expansao-nordeste': [
    new THREE.Vector3(38, 0.14, -30), new THREE.Vector3(38, 0.14, -47.5),
    new THREE.Vector3(31, 0.14, -50), new THREE.Vector3(45, 0.14, -50),
    new THREE.Vector3(38, 0.14, -58),
  ],
};

function createVisitorFigure(rand) {
  const figure = new THREE.Group();
  const shirt = SHIRTS[Math.floor(rand() * SHIRTS.length)];
  const pants = PANTS[Math.floor(rand() * PANTS.length)];
  const skin = SKINS[Math.floor(rand() * SKINS.length)];
  const hair = HAIRS[Math.floor(rand() * HAIRS.length)];
  const child = rand() > 0.82;
  const scale = child ? 0.68 : 0.92 + rand() * 0.16;

  // Pernas (balançam ao andar).
  const legs = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    const limb = cylinder(0.11, 0.13, 0.72, pants, 9);
    limb.position.y = -0.36;
    const shoe = sphere(0.14, 0xffffff, { roughness: 0.6 });
    shoe.scale.set(0.9, 0.55, 1.35);
    shoe.position.set(0, -0.72, 0.06);
    leg.add(limb, shoe);
    leg.position.set(side * 0.15, 0.78, 0);
    legs.push(leg);
    figure.add(leg);
  }
  // Corpo arredondado.
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.5, 4, 10), mat(shirt, { roughness: 0.8 }));
  body.position.y = 1.22;
  body.castShadow = true;
  figure.add(body);
  // Braços (balançam em oposição às pernas).
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    const limb = cylinder(0.09, 0.1, 0.62, shirt, 9);
    limb.position.y = -0.3;
    const hand = sphere(0.1, skin);
    hand.position.y = -0.64;
    arm.add(limb, hand);
    arm.position.set(side * 0.42, 1.48, 0);
    arm.rotation.z = side * 0.16;
    arms.push(arm);
    figure.add(arm);
  }
  // Cabeça, cabelo e (às vezes) boné ou sacola de compras.
  const head = sphere(0.3, skin, { roughness: 0.65 });
  head.position.y = 1.92;
  figure.add(head);
  if (rand() > 0.35) {
    const hairCap = sphere(0.315, hair, { roughness: 0.9 });
    hairCap.scale.set(1, 0.82, 1);
    hairCap.position.set(0, 2.02, -0.04);
    figure.add(hairCap);
  } else {
    const capTop = sphere(0.32, shirt, { roughness: 0.8 });
    capTop.scale.set(1, 0.55, 1);
    capTop.position.y = 2.08;
    const brim = cylinder(0.3, 0.34, 0.06, shirt, 14);
    brim.scale.z = 1.25;
    brim.position.set(0, 2.02, 0.22);
    figure.add(capTop, brim);
  }
  if (rand() > 0.55) {
    const bag = new THREE.Group();
    const bagBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.44, 0.18),
      mat(SHIRTS[Math.floor(rand() * SHIRTS.length)], { roughness: 0.7 }),
    );
    bagBody.castShadow = true;
    bag.add(bagBody);
    bag.position.set(0.52, 0.62, 0.05);
    figure.add(bag);
  }
  figure.scale.setScalar(scale);
  // Corpo/cabeça/cabelo/sacola numa malha só (cores por vértice) e cada
  // perna/braço animado também: ~5 malhas por visitante em vez de ~10.
  mergeVertexColored(figure, new Set([...legs, ...arms]));
  for (const limb of [...legs, ...arms]) mergeVertexColored(limb);
  return { figure, legs, arms };
}

/**
 * Cria os visitantes ambientes. Devolve { group, count, setUnlockedSectors,
 * setPopularity, update(t, dt) }. Cada um segue uma rota fechada com
 * velocidade e fase próprias; setores desbloqueados ganham rotas e
 * visitantes extras, e a popularidade (Prompt 09) enche mais a praça.
 */
export function createVisitors(count = AMBIENT_VISITORS) {
  const group = new THREE.Group();
  const maxVisitors = count + 15 + 8 + 14; // setores + popularidade + fluxo de clientes (Etapa 21)
  const walkers = [];
  for (let i = 0; i < maxVisitors; i++) {
    const rand = seeded(7919 * (i + 3) + 104729);
    rand(); rand();
    const { figure, legs, arms } = createVisitorFigure(rand);
    group.add(figure);
    walkers.push({
      figure, legs, arms, curve: null,
      offset: rand(),
      speedFactor: 0.55 + rand() * 0.5,
      phase: rand() * Math.PI * 2,
    });
  }
  let activeCount = count;
  let unlockedCount = 0;
  let popularityBonus = 0;
  let flowBonus = -10; // praça vazia: só passantes (Etapa 21)
  // LOD (polimento): de longe ou em qualidade baixa, só uma fração dos
  // agentes ambientes renderiza. A simulação/economia não muda; os agentes
  // de atração mais movimentados (primeiros da lista) ficam visíveis.
  let performanceFraction = 1;
  const perfVisible = (index, total) => index < Math.max(1, Math.ceil(total * performanceFraction));
  function refreshActiveCount() {
    activeCount = Math.min(
      maxVisitors, Math.max(3, count + unlockedCount * 3 + popularityBonus + flowBonus),
    );
    walkers.forEach((walker, i) => {
      walker.figure.visible = i < activeCount && perfVisible(i, activeCount);
    });
  }
  function setUnlockedSectors(unlockedIds = []) {
    const routes = [...ROUTES];
    for (const id of unlockedIds) {
      if (SECTOR_ROUTES[id]) routes.push(SECTOR_ROUTES[id]);
    }
    unlockedCount = unlockedIds.length;
    walkers.forEach((walker, i) => {
      const route = routes[i % routes.length];
      walker.curve = new THREE.CatmullRomCurve3(route, true, 'catmullrom', 0.12);
      walker.speed = walker.speedFactor / walker.curve.getLength();
    });
    refreshActiveCount();
  }
  /** Popularidade 0–100 (Prompt 09): praça mais cheia conforme a fama. */
  function setPopularity(popularity = 0) {
    const bonus = Math.round(Math.min(100, Math.max(0, popularity)) / 100 * 8);
    if (bonus === popularityBonus) return;
    popularityBonus = bonus;
    refreshActiveCount();
  }
  /** Fluxo real de clientes/min (Etapa 21): mapa acompanha a economia. */
  function setCustomerFlow(perMin = 0) {
    const bonus = Math.max(-10, Math.min(14, Math.round((perMin - 15) / 6)));
    if (bonus === flowBonus) return;
    flowBonus = bonus;
    refreshActiveCount();
  }
  // ── Descanso nas decorações do jogador (Etapa 11) ──────────────────────
  // Um pequeno grupo de visitantes usa os bancos/áreas de descanso que o
  // jogador colocou: senta por um tempo, levanta, passeia ao redor e volta.
  // Se o banco for movido/vendido, o visitante vai para o novo lugar ou
  // some de volta ao passeio — nada fica flutuando.
  const maxResters = 10;
  const resters = [];
  for (let i = 0; i < maxResters; i++) {
    const rand = seeded(424243 * (i + 5) + 97);
    rand(); rand();
    const { figure, legs, arms } = createVisitorFigure(rand);
    figure.visible = false;
    group.add(figure);
    resters.push({
      figure, legs, arms, spot: null, mode: 'hidden',
      timer: 0, phase: rand() * Math.PI * 2, angle: rand() * Math.PI * 2,
      x: 0, z: 0, y: 0,
    });
  }
  let decorationSpots = { seats: [], rests: [] };
  function setDecorationSpots(spots = {}) {
    decorationSpots = {
      seats: Array.isArray(spots.seats) ? spots.seats : [],
      rests: Array.isArray(spots.rests) ? spots.rests : [],
    };
    const targets = [
      ...decorationSpots.seats.map((spot) => ({ ...spot, kind: 'seat' })),
      ...decorationSpots.rests.map((spot) => ({ ...spot, kind: 'rest' })),
    ].slice(0, maxResters);
    resters.forEach((rester, i) => {
      const target = targets[i] ?? null;
      if (!target) {
        rester.spot = null;
        rester.mode = 'hidden';
        rester.figure.visible = false;
        return;
      }
      const sameSpot = rester.spot
        && rester.spot.decorationId === target.decorationId
        && Math.abs(rester.spot.x - target.x) < 0.01
        && Math.abs(rester.spot.z - target.z) < 0.01;
      rester.spot = target;
      rester.figure.visible = perfVisible(i, maxResters);
      if (!sameSpot) {
        // Novo lugar (banco colocado/movido): aparece ao lado e senta.
        rester.mode = target.kind === 'seat' ? 'sitting' : 'resting';
        rester.timer = 6 + (i % 5) * 2.2;
        rester.x = target.x;
        rester.z = target.z;
        rester.y = target.y ?? 0;
      }
    });
  }
  function decorationState() {
    return {
      seated: resters.filter((r) => r.mode === 'sitting').length,
      resting: resters.filter((r) => r.mode === 'resting').length,
      strolling: resters.filter((r) => r.mode === 'strolling').length,
      seats: decorationSpots.seats.length,
      rests: decorationSpots.rests.length,
    };
  }
  let lastT = 0;
  function updateResters(t) {
    const dt = Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    for (const rester of resters) {
      if (!rester.spot || rester.mode === 'hidden') continue;
      const spot = rester.spot;
      rester.timer -= dt;
      if (rester.timer <= 0) {
        if (rester.mode === 'sitting' || rester.mode === 'resting') {
          rester.mode = 'strolling';
          rester.timer = 5 + (rester.phase % 3);
        } else {
          rester.mode = spot.kind === 'seat' ? 'sitting' : 'resting';
          rester.timer = 7 + (rester.phase % 5);
        }
      }
      if (rester.mode === 'sitting') {
        // Pose de sentado: quadril no assento, pernas dobradas para frente.
        rester.figure.position.set(spot.x, (spot.y ?? 0) + 0.52 - 0.74, spot.z);
        rester.figure.rotation.y = spot.rotation ?? 0;
        rester.legs[0].rotation.x = -1.35;
        rester.legs[1].rotation.x = -1.35;
        rester.arms[0].rotation.x = Math.sin(t * 1.6 + rester.phase) * 0.12 - 0.25;
        rester.arms[1].rotation.x = -Math.sin(t * 1.6 + rester.phase) * 0.12 - 0.25;
      } else if (rester.mode === 'resting') {
        const sway = Math.sin(t * 1.3 + rester.phase) * 0.04;
        rester.figure.position.set(spot.x, (spot.y ?? 0) + Math.abs(sway), spot.z);
        rester.figure.rotation.y = (spot.rotation ?? 0) + Math.sin(t * 0.4 + rester.phase) * 0.5;
        rester.legs[0].rotation.x = sway;
        rester.legs[1].rotation.x = -sway;
        rester.arms[0].rotation.x = -sway * 0.7;
        rester.arms[1].rotation.x = sway * 0.7;
      } else {
        // Passeio curto ao redor da decoração, voltando para sentar.
        rester.angle += dt * 0.55;
        const radius = 2.1;
        const cx = spot.x + Math.cos(rester.angle) * radius;
        const cz = spot.z + Math.sin(rester.angle) * radius;
        const bob = Math.abs(Math.sin(t * 6.4 + rester.phase)) * 0.07;
        rester.figure.position.set(cx, (spot.y ?? 0) + bob, cz);
        rester.figure.rotation.y = Math.atan2(
          -Math.sin(rester.angle), Math.cos(rester.angle),
        );
        const swing = Math.sin(t * 6.4 + rester.phase) * 0.55;
        rester.legs[0].rotation.x = swing;
        rester.legs[1].rotation.x = -swing;
        rester.arms[0].rotation.x = -swing * 0.7;
        rester.arms[1].rotation.x = swing * 0.7;
      }
    }
  }


  // ── Visitantes com destino entre pavimentos (Etapa 13) ─────────────────
  // Agentes próprios com máquina de estados: entram, circulam pelo térreo,
  // escolhem escada rolante/elevador/escada, sobem de verdade (rampa ou
  // cabine), andam pelos corredores até a frente da loja destino, ficam um
  // tempo, voltam e saem. Destino sorteado entre as lojas abertas (peso
  // por loja, andar superior um pouco menor) — distribuição natural entre
  // pavimentos. Circulação insuficiente gera fila visível no átrio.
  const FH = FLOOR_HEIGHT;
  const floorAgents = [];
  let floorScenario = {
    stores: [], floorsUnlocked: 0, activeFloor: 0, queueLevel: 0,
    escalatorSpeed: 1, elevatorSpeed: 1,
  };
  let elevatorApi = null;
  let completedTrips = 0;
  let agentSeq = 0;
  const rand01 = () => {
    agentSeq = (agentSeq * 16807 + 12345) % 2147483647;
    return (agentSeq % 10000) / 10000;
  };
  for (let i = 0; i < 14; i++) {
    const rand = seeded(987654 * (i + 7) + 31);
    rand(); rand();
    const { figure, legs, arms } = createVisitorFigure(rand);
    figure.visible = false;
    group.add(figure);
    floorAgents.push({
      figure, legs, arms, phase: rand() * Math.PI * 2,
      path: [], index: 0, mode: 'idle', timer: i * 0.7, floor: 0,
      destination: null, transport: null, queueing: false,
    });
  }
  const pt = (x, y, z, mode = 'walk', extra = {}) => ({ x, y, z, mode, ...extra });
  function corridorRoute(from, store) {
    // Anel de corredores ao redor do átrio até a frente da loja.
    const dirX = Math.sin(store.rotationY ?? 0);
    const dirZ = Math.cos(store.rotationY ?? 0);
    const approach = pt(store.x + dirX * 8.4, store.floor * FH + 0.14, store.z + dirZ * 8.4);
    const front = pt(store.x + dirX * 6.3, store.floor * FH + 0.14, store.z + dirZ * 6.3, 'dwell');
    const y = store.floor * FH + 0.14;
    const side = store.x < 0 ? -10.2 : 10.2;
    const points = [];
    if (store.z < -12) points.push(pt(from.x, y, -11.6), pt(approach.x, y, -11.6));
    else if (store.z > 8) points.push(pt(side, y, -8.5), pt(side, y, 7.6), pt(approach.x, y, 7.6));
    else points.push(pt(side, y, -2));
    points.push(approach, front);
    return points;
  }
  function verticalLegs(fromFloor, toFloor, transport, queueSpot) {
    const legs = [];
    if (fromFloor === toFloor) return legs;
    const up = toFloor > fromFloor;
    if (transport === 'elevator') {
      legs.push(pt(9.5, fromFloor * FH + 0.14, 8));
      legs.push(pt(9.5, fromFloor * FH + 0.14, -6.1));
      if (queueSpot) legs.push(pt(queueSpot.x, fromFloor * FH + 0.14, queueSpot.z, 'queue'));
      legs.push(pt(6.8, fromFloor * FH + 0.14, -6.1));
      legs.push(pt(6.8, toFloor * FH + 0.14, -8.6, 'elevator', { fromFloor, toFloor }));
      legs.push(pt(6.8, toFloor * FH + 0.14, -6.1));
      legs.push(pt(0, toFloor * FH + 0.14, -8.5));
      return legs;
    }
    const x = transport === 'stairs' ? -6.8 : (up ? -3.2 : 3.2);
    let floor = fromFloor;
    while (floor !== toFloor) {
      const next = floor + (up ? 1 : -1);
      const base = Math.min(floor, next);
      if (up) {
        // Chega ao embarque sul, sobe a rampa até o patamar norte.
        legs.push(pt(x, floor * FH + 0.14, 7.8));
        if (queueSpot && floor === fromFloor) {
          legs.push(pt(queueSpot.x, floor * FH + 0.14, queueSpot.z, 'queue'));
        }
        legs.push(pt(x, floor * FH + 0.2, 5.5, transport === 'stairs' ? 'stairs' : 'escalator'));
        legs.push(pt(x, next * FH + 0.2, -6.5, transport === 'stairs' ? 'stairs' : 'escalator'));
        legs.push(pt(x, next * FH + 0.14, -8.5));
        if (next !== toFloor) {
          // Contorna o átrio pelo corredor até o próximo embarque.
          legs.push(pt(-10.2, next * FH + 0.14, -8.5), pt(-10.2, next * FH + 0.14, 7.8));
        }
      } else {
        legs.push(pt(x, floor * FH + 0.14, -8.5));
        if (queueSpot && floor === fromFloor) {
          legs.push(pt(queueSpot.x, floor * FH + 0.14, queueSpot.z, 'queue'));
        }
        legs.push(pt(x, floor * FH + 0.2, -6.5, transport === 'stairs' ? 'stairs' : 'escalator'));
        legs.push(pt(x, next * FH + 0.2, 5.5, transport === 'stairs' ? 'stairs' : 'escalator'));
        legs.push(pt(x, next * FH + 0.14, 7.8));
        if (next !== toFloor) {
          legs.push(pt(10.2, next * FH + 0.14, 7.8), pt(10.2, next * FH + 0.14, -8.5));
        }
      }
      void base;
      floor = next;
    }
    return legs;
  }
  function planTrip(agent) {
    const stores = floorScenario.stores;
    if (!stores.length) { agent.mode = 'idle'; agent.timer = 2; return; }
    const weights = stores.map((s) => (s.floor > 0 ? 1.15 : 1));
    const total = weights.reduce((a, b) => a + b, 0);
    let pick = rand01() * total;
    let store = stores[0];
    for (let i = 0; i < stores.length; i++) {
      pick -= weights[i];
      if (pick <= 0) { store = stores[i]; break; }
    }
    agent.destination = store;
    const transports = ['escalator', 'escalator', 'elevator', 'stairs'];
    agent.transport = transports[Math.floor(rand01() * transports.length)];
    const queueLevel = floorScenario.queueLevel ?? 0;
    const queueSpot = queueLevel > 0.08 && store.floor > 0
      ? {
        x: agent.transport === 'elevator' ? 8.6 : (agent.transport === 'stairs' ? -6.8 : -3.2),
        z: agent.transport === 'elevator' ? -4.6 : 9.6,
      }
      : null;
    agent.queueWait = queueLevel * (5 + rand01() * 5);
    const path = [pt((rand01() - 0.5) * 3, 0.14, 25.5), pt(0, 0.14, 12)];
    if (store.floor === 0) {
      path.push(pt(store.x * 0.55, 0.14, 4));
      const dirX = Math.sin(store.rotationY ?? 0);
      const dirZ = Math.cos(store.rotationY ?? 0);
      path.push(pt(store.x + dirX * 6.6, 0.14, store.z + dirZ * 6.6, 'dwell'));
    } else {
      path.push(...verticalLegs(0, store.floor, agent.transport, queueSpot));
      path.push(...corridorRoute({ x: 0 }, store));
      // Volta: corredor até o patamar, desce e sai pela entrada.
      path.push(pt(0, store.floor * FH + 0.14, -8.5));
      path.push(...verticalLegs(store.floor, 0, agent.transport, null));
    }
    path.push(pt(0, 0.14, 12), pt((rand01() - 0.5) * 3, 0.14, 26.5, 'exit'));
    agent.path = path;
    agent.index = 0;
    agent.mode = 'moving';
    agent.floor = 0;
    agent.figure.visible = true;
    const first = path[0];
    agent.figure.position.set(first.x, first.y, first.z);
  }
  function setFloorScenario(scenario, elevator = null) {
    floorScenario = { ...floorScenario, ...scenario };
    if (elevator) elevatorApi = elevator;
    if (!floorScenario.stores.length) {
      for (const agent of floorAgents) agent.figure.visible = false;
    }
  }
  function floorVisitorState() {
    const byFloor = { 0: 0, 1: 0, 2: 0, 3: 0 };
    let onEscalator = 0;
    let onElevator = 0;
    let onStairs = 0;
    let queue = 0;
    for (const agent of floorAgents) {
      if (agent.mode === 'idle' || !agent.destination) continue;
      const floor = Math.max(0, Math.min(3, Math.round(agent.figure.position.y / FH)));
      byFloor[floor] = (byFloor[floor] ?? 0) + 1;
      if (agent.mode === 'escalator') onEscalator += 1;
      if (agent.mode === 'elevator' || agent.mode === 'waitElevator') onElevator += 1;
      if (agent.mode === 'stairs') onStairs += 1;
      if (agent.mode === 'queue') queue += 1;
    }
    return {
      byFloor, onEscalator, onElevator, onStairs, queue, completedTrips,
      active: floorAgents.filter((a) => a.mode !== 'idle' && a.destination).length,
      destinations: floorAgents
        .filter((a) => a.destination)
        .map((a) => ({ floor: a.destination.floor, transport: a.transport, mode: a.mode })),
    };
  }
  let lastAgentT = 0;
  function updateFloorAgents(t) {
    const dt = Math.min(0.25, Math.max(0, t - lastAgentT));
    lastAgentT = t;
    if (dt <= 0) return;
    for (const agent of floorAgents) {
      if (agent.mode === 'idle') {
        agent.timer -= dt;
        if (agent.timer <= 0 && floorScenario.stores.length) planTrip(agent);
        continue;
      }
      const target = agent.path[agent.index];
      if (!target) {
        completedTrips += 1;
        agent.mode = 'idle';
        agent.timer = 0.5 + rand01() * 2;
        agent.destination = null;
        continue;
      }
      const pos = agent.figure.position;
      agent.floor = Math.max(0, Math.min(3, Math.round(pos.y / FH)));
      // Visibilidade por pavimento ativo (circulação aparece nos dois).
      const active = floorScenario.activeFloor ?? 0;
      agent.figure.visible = perfVisible(floorAgents.indexOf(agent), floorAgents.length) && (active === 0
        || agent.floor === active
        || agent.floor === 0
        || ['escalator', 'elevator', 'stairs', 'waitElevator'].includes(agent.mode));
      if (agent.mode === 'queue' || agent.mode === 'dwell') {
        agent.timer -= dt;
        const sway = Math.sin(t * 1.7 + agent.phase) * 0.05;
        agent.legs[0].rotation.x = sway;
        agent.legs[1].rotation.x = -sway;
        if (agent.timer <= 0) {
          agent.index += 1;
          agent.mode = 'moving';
        }
        continue;
      }
      if (target.mode === 'elevator') {
        // Espera a cabine chegar, entra, sobe com ela e sai no destino.
        if (agent.mode !== 'elevator' && agent.mode !== 'waitElevator') {
          agent.mode = 'waitElevator';
          elevatorApi?.setFloor(target.fromFloor);
        }
        const cabinY = elevatorApi?.getY() ?? target.fromFloor * FH + 0.14;
        if (agent.mode === 'waitElevator') {
          if (Math.abs(cabinY - (target.fromFloor * FH + 0.14)) < 0.25) {
            agent.mode = 'elevator';
            elevatorApi?.setFloor(target.toFloor);
          }
        } else {
          pos.set(6.8, cabinY + 0.16, -8.6);
          if (Math.abs(cabinY - (target.toFloor * FH + 0.14)) < 0.2) {
            agent.index += 1;
            agent.mode = 'moving';
          }
        }
        continue;
      }
      const dx = target.x - pos.x;
      const dy = target.y - pos.y;
      const dz = target.z - pos.z;
      const dist = Math.hypot(dx, dy, dz);
      const riding = target.mode === 'escalator' || target.mode === 'stairs';
      agent.mode = riding ? target.mode : 'moving';
      const speed = target.mode === 'escalator'
        ? 2.5 * (floorScenario.escalatorSpeed ?? 1)
        : target.mode === 'stairs' ? 1.9 : 3.1;
      const step = speed * dt;
      if (dist <= Math.max(step, 0.08)) {
        pos.set(target.x, target.y, target.z);
        if (target.mode === 'queue') {
          agent.mode = 'queue';
          agent.timer = Math.max(1.2, agent.queueWait ?? 2);
        } else if (target.mode === 'dwell') {
          agent.mode = 'dwell';
          agent.timer = 4 + rand01() * 5;
          agent.figure.rotation.y = Math.atan2(
            -(Math.sin(agent.destination?.rotationY ?? 0)),
            -(Math.cos(agent.destination?.rotationY ?? 0)),
          );
        } else {
          agent.index += 1;
          if (target.mode === 'exit') agent.index = agent.path.length;
        }
      } else {
        pos.x += (dx / dist) * step;
        pos.y += (dy / dist) * step;
        pos.z += (dz / dist) * step;
        agent.figure.rotation.y = Math.atan2(dx, dz);
      }
      const bob = riding ? 0.015 : Math.abs(Math.sin(t * 6.4 + agent.phase)) * 0.07;
      agent.figure.position.y = pos.y + bob;
      const swing = riding
        ? Math.sin(t * 2 + agent.phase) * 0.08
        : Math.sin(t * 6.4 + agent.phase) * 0.55;
      agent.legs[0].rotation.x = swing;
      agent.legs[1].rotation.x = -swing;
      agent.arms[0].rotation.x = riding ? -0.55 : -swing * 0.7;
      agent.arms[1].rotation.x = riding ? -0.55 : swing * 0.7;
    }
  }

  // ── Interações nas atrações (Etapa 14) ───────────────────────────────────
  // Pool pequeno (28) de agentes que usam as atrações de verdade na cena:
  // entram no cinema e saem ao fim da "sessão", jogam nas máquinas, grupo
  // no boliche, crianças menores no parque, sentados nas mesas da praça,
  // circulando na galeria e aguardando na fila. A quantidade visível vem
  // da economia real (ocupação e espera calculadas) com teto — o número
  // exato da fila fica no painel, sem centenas de personagens.
  const attractionAgents = [];
  for (let i = 0; i < 28; i++) {
    const rand = seeded(555001 * (i + 3) + 77);
    rand(); rand();
    const { figure, legs, arms } = createVisitorFigure(rand);
    figure.visible = false;
    group.add(figure);
    attractionAgents.push({
      figure, legs, arms, baseScale: figure.scale.x,
      phase: rand() * Math.PI * 2, slot: null, mode: 'hidden',
      timer: 0, x: 0, z: 0, y: 0, strollDir: 1,
    });
  }
  let attractionScenario = [];
  let attractionSignature = '';
  const USE_SLOTS = {
    cinema: 2, arcade: 3, bowling: 4, kids: 4, foodcourt: 4,
    restaurant: 2, gym: 2, stage: 3, gallery: 2, vr: 2, experience: 2,
  };
  function attractionSlots(attraction) {
    const slots = [];
    const queueVisible = attraction.queueVisitors > 1
      ? Math.min(4, Math.max(1, Math.round(attraction.waitMinutes / 2.5)))
      : 0;
    for (let i = 0; i < queueVisible; i++) {
      slots.push({
        kind: 'queue', interaction: attraction.interaction,
        localX: 3.4, localZ: 5.6 + i * 0.95, faceLocal: Math.PI,
      });
    }
    const useCount = Math.round(
      (USE_SLOTS[attraction.interaction] ?? 2)
      * Math.min(1, Math.max(0.25, attraction.occupancyPercent / 100)),
    );
    const layouts = {
      cinema: [[-1.2, 5.2], [1.4, 5.4]],
      arcade: [[-3.2, 4.6], [0, 4.7], [3.2, 4.6]],
      bowling: [[-2.4, 5.0], [-0.8, 5.5], [0.9, 5.0], [2.5, 5.5]],
      kids: [[-3.4, 4.8], [-1.1, 5.5], [1.2, 4.8], [3.4, 5.5]],
      foodcourt: [[-3.6, 4.9], [-1.2, 5.4], [1.3, 4.9], [3.7, 5.4]],
      restaurant: [[-2.2, 5.0], [2.2, 5.0]],
      gym: [[-2.6, 5.0], [2.6, 5.0]],
      stage: [[-2.8, 5.2], [0, 5.7], [2.8, 5.2]],
      gallery: [[-3.0, 5.0], [3.0, 5.0]],
      vr: [[-2.4, 4.8], [2.4, 4.8]],
      experience: [[-2.8, 5.1], [2.8, 5.1]],
    };
    const layout = layouts[attraction.interaction] ?? layouts.gallery;
    for (let i = 0; i < Math.min(useCount, layout.length); i++) {
      slots.push({
        kind: 'use', interaction: attraction.interaction,
        localX: layout[i][0], localZ: layout[i][1],
        faceLocal: ['foodcourt', 'restaurant', 'stage'].includes(attraction.interaction)
          ? Math.PI : Math.PI,
      });
    }
    return slots.map((slot) => {
      const rot = attraction.rotationY ?? 0;
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      return {
        ...slot,
        storeId: attraction.storeId,
        floor: attraction.floor ?? 0,
        x: attraction.x + slot.localX * cos + slot.localZ * sin,
        z: attraction.z - slot.localX * sin + slot.localZ * cos,
        y: (attraction.floor ?? 0) * FH + 0.14,
        rotationY: rot + slot.faceLocal,
        approachX: attraction.x + slot.localX * cos + (slot.localZ + 3.2) * sin,
        approachZ: attraction.z - slot.localX * sin + (slot.localZ + 3.2) * cos,
      };
    });
  }
  function setAttractionScenario(list = []) {
    const signature = list.map((a) => [
      a.storeId, Math.round(a.waitMinutes), Math.round(a.occupancyPercent / 25),
      a.floor,
    ].join(':')).join('|');
    attractionScenario = list;
    if (signature === attractionSignature) return;
    attractionSignature = signature;
    // Distribui os agentes pelas atrações mais movimentadas primeiro.
    const sorted = [...list].sort(
      (a, b) => (b.visitorsPerMin ?? 0) - (a.visitorsPerMin ?? 0),
    );
    const slots = [];
    const perAttraction = sorted.map((a) => attractionSlots(a));
    let round = 0;
    while (slots.length < attractionAgents.length) {
      let added = false;
      for (const list2 of perAttraction) {
        if (list2[round] && slots.length < attractionAgents.length) {
          slots.push(list2[round]);
          added = true;
        }
      }
      if (!added) break;
      round += 1;
    }
    attractionAgents.forEach((agent, i) => {
      const slot = slots[i] ?? null;
      const same = agent.slot && slot
        && agent.slot.storeId === slot.storeId
        && agent.slot.kind === slot.kind
        && Math.abs(agent.slot.x - slot.x) < 0.01
        && Math.abs(agent.slot.z - slot.z) < 0.01;
      agent.slot = slot;
      if (!slot) {
        agent.mode = 'hidden';
        agent.figure.visible = false;
        return;
      }
      agent.figure.scale.setScalar(
        slot.interaction === 'kids' && slot.kind === 'use'
          ? 0.62
          : agent.baseScale,
      );
      if (!same) {
        agent.mode = 'walk';
        agent.x = slot.approachX;
        agent.z = slot.approachZ;
        agent.y = slot.y;
        agent.timer = 0;
        agent.figure.visible = true;
      }
    });
  }
  function attractionVisitorState() {
    const byInteraction = {};
    let queue = 0;
    let using = 0;
    for (const agent of attractionAgents) {
      if (!agent.slot || agent.mode === 'hidden') continue;
      byInteraction[agent.slot.interaction] =
        (byInteraction[agent.slot.interaction] ?? 0) + 1;
      if (agent.slot.kind === 'queue') queue += 1;
      else using += 1;
    }
    return {
      total: queue + using, queue, using, byInteraction,
      attractions: attractionScenario.length,
    };
  }
  let lastAttractionT = 0;
  function updateAttractionAgents(t) {
    const dt = Math.min(0.1, Math.max(0, t - lastAttractionT));
    lastAttractionT = t;
    if (dt <= 0) return;
    const active = floorScenario.activeFloor ?? 0;
    attractionAgents.forEach((agent, agentIndex) => {
      const slot = agent.slot;
      if (!slot || agent.mode === 'hidden') return;
      agent.figure.visible = perfVisible(agentIndex, attractionAgents.length)
        && (active === 0 || slot.floor === active || slot.floor === 0);
      if (!agent.figure.visible) return;
      const { figure, legs, arms } = agent;
      const phase = agent.phase;
      if (agent.mode === 'walk' || agent.mode === 'leave') {
        const tx = agent.mode === 'walk' ? slot.x : slot.approachX;
        const tz = agent.mode === 'walk' ? slot.z : slot.approachZ;
        const dx = tx - agent.x;
        const dz = tz - agent.z;
        const dist = Math.hypot(dx, dz);
        const step = 2.6 * dt;
        if (dist <= Math.max(step, 0.06)) {
          agent.x = tx;
          agent.z = tz;
          if (agent.mode === 'walk') {
            agent.mode = slot.interaction === 'cinema' && slot.kind === 'use'
              ? 'enterCinema'
              : 'interact';
            agent.timer = slot.kind === 'queue'
              ? 5 + (phase % 4)
              : 6 + (phase % 5);
          } else {
            agent.mode = 'walk';
            agent.timer = 0;
          }
        } else {
          agent.x += (dx / dist) * step;
          agent.z += (dz / dist) * step;
          figure.rotation.y = Math.atan2(dx, dz);
        }
        const bob = Math.abs(Math.sin(t * 6.4 + phase)) * 0.07;
        figure.position.set(agent.x, slot.y + bob, agent.z);
        const swing = Math.sin(t * 6.4 + phase) * 0.55;
        legs[0].rotation.x = swing;
        legs[1].rotation.x = -swing;
        arms[0].rotation.x = -swing * 0.7;
        arms[1].rotation.x = swing * 0.7;
        arms[0].rotation.z = -0.16;
        arms[1].rotation.z = 0.16;
        return;
      }
      // Cinema: entra pela porta, some durante a sessão e sai depois.
      if (agent.mode === 'enterCinema' || agent.mode === 'inCinema'
        || agent.mode === 'exitCinema') {
        agent.timer -= dt;
        const rot = slot.rotationY - Math.PI;
        const doorX = slot.x - Math.sin(rot) * 1.6;
        const doorZ = slot.z - Math.cos(rot) * 1.6;
        if (agent.mode === 'enterCinema') {
          const dx = doorX - agent.x;
          const dz = doorZ - agent.z;
          const dist = Math.hypot(dx, dz);
          const step = 2.2 * dt;
          if (dist <= Math.max(step, 0.06)) {
            agent.mode = 'inCinema';
            agent.timer = 7 + (phase % 5);
            figure.visible = false;
          } else {
            agent.x += (dx / dist) * step;
            agent.z += (dz / dist) * step;
            figure.rotation.y = Math.atan2(dx, dz);
            figure.position.set(agent.x, slot.y, agent.z);
          }
        } else if (agent.mode === 'inCinema') {
          figure.visible = false;
          if (agent.timer <= 0) {
            agent.mode = 'exitCinema';
            agent.timer = 3;
            figure.visible = true;
          }
        } else {
          const dx = slot.approachX - agent.x;
          const dz = slot.approachZ - agent.z;
          const dist = Math.hypot(dx, dz);
          const step = 2.4 * dt;
          if (dist <= Math.max(step, 0.06) || agent.timer <= 0) {
            agent.mode = 'walk';
            agent.x = slot.approachX;
            agent.z = slot.approachZ;
          } else {
            agent.x += (dx / dist) * step;
            agent.z += (dz / dist) * step;
            figure.rotation.y = Math.atan2(dx, dz);
            figure.position.set(agent.x, slot.y, agent.z);
          }
        }
        return;
      }
      // Interagindo no lugar da atração (pose própria por tipo).
      agent.timer -= dt;
      if (agent.timer <= 0) {
        agent.mode = 'leave';
        return;
      }
      figure.rotation.y = slot.rotationY;
      const sway = Math.sin(t * 1.7 + phase) * 0.05;
      legs[0].rotation.x = sway;
      legs[1].rotation.x = -sway;
      arms[0].rotation.z = -0.16;
      arms[1].rotation.z = 0.16;
      let y = slot.y;
      let x = slot.x;
      let z = slot.z;
      if (slot.kind === 'queue') {
        arms[0].rotation.x = sway * 0.6 - 0.1;
        arms[1].rotation.x = -sway * 0.6 - 0.1;
        x += Math.sin(t * 0.5 + phase) * 0.08;
      } else if (slot.interaction === 'arcade' || slot.interaction === 'vr') {
        arms[0].rotation.x = -1.05 + Math.sin(t * 9 + phase) * 0.22;
        arms[1].rotation.x = -1.05 + Math.cos(t * 9 + phase) * 0.22;
        y += Math.abs(Math.sin(t * 4.5 + phase)) * 0.05;
      } else if (slot.interaction === 'bowling') {
        const throwCycle = (t * 0.45 + phase) % 1;
        arms[1].rotation.x = throwCycle < 0.25
          ? -2.4 * (throwCycle / 0.25)
          : -2.4 + 2.9 * Math.min(1, (throwCycle - 0.25) / 0.2);
        arms[0].rotation.x = sway;
        y += throwCycle > 0.45 && throwCycle < 0.6 ? 0.12 : 0;
      } else if (slot.interaction === 'kids') {
        y += Math.abs(Math.sin(t * 5.2 + phase)) * 0.22;
        figure.rotation.y = slot.rotationY + Math.sin(t * 1.4 + phase) * 0.9;
        arms[0].rotation.z = -2.4 + Math.sin(t * 5.2 + phase) * 0.4;
        arms[1].rotation.z = 2.4 - Math.cos(t * 5.2 + phase) * 0.4;
        x += Math.sin(t * 0.9 + phase) * 0.7;
        z += Math.cos(t * 0.9 + phase) * 0.5;
      } else if (['foodcourt', 'restaurant', 'stage'].includes(slot.interaction)) {
        legs[0].rotation.x = -1.35;
        legs[1].rotation.x = -1.35;
        y = slot.y + 0.52 - 0.74;
        arms[0].rotation.x = -0.7 + Math.sin(t * 2.2 + phase) * 0.18;
        arms[1].rotation.x = -0.7 + Math.cos(t * 2.2 + phase) * 0.18;
      } else if (slot.interaction === 'gym') {
        const jump = Math.abs(Math.sin(t * 3.4 + phase));
        y += jump * 0.16;
        arms[0].rotation.z = -0.3 - jump * 2.2;
        arms[1].rotation.z = 0.3 + jump * 2.2;
        legs[0].rotation.x = jump * 0.3;
        legs[1].rotation.x = -jump * 0.3;
      } else {
        // Galeria/experiências: circulação lenta na convivência, parando
        // para olhar a obra/instalação.
        const stroll = Math.sin(t * 0.45 + phase);
        x += stroll * 1.5;
        figure.rotation.y = slot.rotationY
          + (Math.cos(t * 0.45 + phase) > 0 ? Math.PI / 2 : -Math.PI / 2)
          * Math.min(1, Math.abs(Math.cos(t * 0.45 + phase)) * 2);
        const swing = Math.sin(t * 5.4 + phase) * 0.4
          * Math.abs(Math.cos(t * 0.45 + phase));
        legs[0].rotation.x = swing;
        legs[1].rotation.x = -swing;
        arms[0].rotation.x = -swing * 0.6;
        arms[1].rotation.x = swing * 0.6;
      }
      figure.position.set(x, y, z);
    });
  }


  setUnlockedSectors([]);
  const pos = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  return {
    group,
    get count() { return activeCount; },
    setUnlockedSectors,
    setPopularity,
    setCustomerFlow,
    setPerformanceProfile(fraction = 1) {
      performanceFraction = Math.min(1, Math.max(0.2, fraction));
      refreshActiveCount();
      resters.forEach((rester, i) => {
        if (rester.spot) rester.figure.visible = perfVisible(i, maxResters);
      });
    },
    get performanceFraction() { return performanceFraction; },
    setDecorationSpots,
    decorationState,
    setFloorScenario,
    floorVisitorState,
    setAttractionScenario,
    attractionVisitorState,
    /** Posições dos visitantes ativos (verificação automatizada). */
    walkerPositions() {
      return walkers.slice(0, activeCount).map((w) => ({
        x: Math.round(w.figure.position.x * 100) / 100,
        z: Math.round(w.figure.position.z * 100) / 100,
      }));
    },
    update(t) {
      updateResters(t);
      updateFloorAgents(t);
      updateAttractionAgents(t);
      for (let i = 0; i < activeCount; i++) {
        const w = walkers[i];
        const u = (w.offset + t * w.speed) % 1;
        w.curve.getPointAt(u, pos);
        w.curve.getPointAt((u + 0.004) % 1, ahead);
        const bob = Math.abs(Math.sin(t * 6.4 + w.phase)) * 0.07;
        w.figure.position.set(pos.x, pos.y + bob, pos.z);
        w.figure.rotation.y = Math.atan2(ahead.x - pos.x, ahead.z - pos.z);
        const swing = Math.sin(t * 6.4 + w.phase) * 0.55;
        w.legs[0].rotation.x = swing;
        w.legs[1].rotation.x = -swing;
        w.arms[0].rotation.x = -swing * 0.7;
        w.arms[1].rotation.x = swing * 0.7;
      }
    },
  };
}
