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
import { seeded } from './props.js';
import { FLOOR_HEIGHT } from '../data/floorsConfig.js';
import {
  createSpecialVisitorVariant, createStaffVariant, createVisitorVariant,
  poseIdle, poseQueue, poseRun,
  poseSit, poseTalk, poseWalk, poseWork, withFarLod,
} from './lowpolyModels.js';
import { box, cone, cylinder, sphere } from './materials.js';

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

/**
 * Personagem low-poly variado (Etapa 22): arquétipos com silhueta própria
 * (vestido, paletó/barba, casual, adolescente, criança, idosos), rosto,
 * roupa em camadas e membros articulados; LOD distante fundido em 1 malha.
 */
function createVisitorFigure(rand, archetype = null) {
  const model = createVisitorVariant(rand, archetype);
  const lod = withFarLod(model);
  return {
    figure: lod.group, model, lod,
    kind: model.userData.kind, baseScale: model.userData.baseScale ?? 1,
  };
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
    const { figure, model, lod, kind } = createVisitorFigure(rand);
    // Famílias: parte dos adultos passeia com uma criança ao lado, de mão
    // dada no ritmo do adulto (mesma rota, fase própria).
    let companion = null;
    if (i % 6 === 2 && ['adulta-vestido', 'adulto-paleto', 'casual'].includes(kind)) {
      const childRand = seeded(31337 * (i + 11));
      childRand(); childRand();
      companion = createVisitorFigure(childRand, 'crianca');
      companion.figure.position.set(0.92, 0, 0.18);
      figure.add(companion.figure);
    }
    group.add(figure);
    walkers.push({
      figure, model, lod, kind, companion, curve: null,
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
  // Etapa 25: especiais visíveis ocupam o lugar de visitantes comuns
  // (troca 1:1) — o total de personagens/draw calls não cresce.
  let specialVisibleCount = 0;
  const perfVisible = (index, total) => index < Math.max(1, Math.ceil(total * performanceFraction));
  function refreshActiveCount() {
    activeCount = Math.min(
      maxVisitors, Math.max(3, count + unlockedCount * 3 + popularityBonus + flowBonus),
    );
    const commonVisible = Math.max(0, activeCount - specialVisibleCount);
    walkers.forEach((walker, i) => {
      walker.figure.visible = i < commonVisible && perfVisible(i, activeCount);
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
    const { figure, model, lod, kind } = createVisitorFigure(rand);
    figure.visible = false;
    group.add(figure);
    resters.push({
      figure, model, lod, kind, spot: null, mode: 'hidden',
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
        // Sentado no banco: quadril no assento, coxas/canelas articuladas,
        // conversando/gesticulando de leve.
        rester.figure.position.set(
          spot.x, (spot.y ?? 0) + 0.52 - 0.58 * rester.model.scale.x, spot.z,
        );
        rester.figure.rotation.y = spot.rotation ?? 0;
        poseSit(rester.model, t + rester.phase);
      } else if (rester.mode === 'resting') {
        rester.figure.position.set(spot.x, spot.y ?? 0, spot.z);
        rester.figure.rotation.y = (spot.rotation ?? 0) + Math.sin(t * 0.4 + rester.phase) * 0.5;
        // Descansando: conversa com gestos ou espera olhando o celular.
        if (Math.floor(rester.phase * 10) % 2 === 0) poseTalk(rester.model, t + rester.phase);
        else poseQueue(rester.model, t + rester.phase);
      } else {
        // Passeio curto ao redor da decoração, voltando para sentar.
        rester.angle += dt * 0.55;
        const radius = 2.1;
        const cx = spot.x + Math.cos(rester.angle) * radius;
        const cz = spot.z + Math.sin(rester.angle) * radius;
        rester.figure.position.set(cx, spot.y ?? 0, cz);
        rester.figure.rotation.y = Math.atan2(
          -Math.sin(rester.angle), Math.cos(rester.angle),
        );
        poseWalk(rester.model, t * 6.4 + rester.phase, 0.8);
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
    const { figure, model, lod, kind } = createVisitorFigure(rand);
    figure.visible = false;
    group.add(figure);
    floorAgents.push({
      figure, model, lod, kind, phase: rand() * Math.PI * 2,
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
        // Fila: esperando no celular; na loja: conversando/olhando a vitrine.
        if (agent.mode === 'queue') poseQueue(agent.model, t + agent.phase);
        else poseTalk(agent.model, t + agent.phase);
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
      agent.figure.position.y = pos.y;
      if (riding) {
        // Escada rolante/escada: parado segurando o corrimão.
        poseIdle(agent.model, t + agent.phase);
        const { arms } = agent.model.userData.rig;
        arms[0].shoulder.rotation.x = -0.55;
        arms[1].shoulder.rotation.x = -0.55;
      } else if (agent.kind === 'crianca' || agent.kind === 'adolescente') {
        poseRun(agent.model, t * 8.6 + agent.phase);
      } else {
        poseWalk(agent.model, t * 6.4 + agent.phase);
      }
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
    const { figure, model, lod, kind, baseScale } = createVisitorFigure(
      rand, i % 5 === 3 ? 'crianca' : null,
    );
    figure.visible = false;
    group.add(figure);
    attractionAgents.push({
      figure, model, lod, kind, baseScale,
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
          ? 0.62 / agent.baseScale
          : 1,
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
      const { figure, model } = agent;
      const rig = model.userData.rig;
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
        figure.position.set(agent.x, slot.y, agent.z);
        if (agent.kind === 'crianca') poseRun(model, t * 8.6 + phase);
        else poseWalk(model, t * 6.4 + phase);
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
            poseWalk(model, t * 6.4 + phase, 0.85);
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
            poseWalk(model, t * 6.4 + phase, 0.85);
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
      let y = slot.y;
      let x = slot.x;
      let z = slot.z;
      if (slot.kind === 'queue') {
        poseQueue(model, t + phase);
        x += Math.sin(t * 0.5 + phase) * 0.08;
      } else if (slot.interaction === 'arcade' || slot.interaction === 'vr') {
        poseWork(model, t + phase, 'caixa');
        rig.arms[0].shoulder.rotation.x = -1.05 + Math.sin(t * 9 + phase) * 0.22;
        rig.arms[1].shoulder.rotation.x = -1.05 + Math.cos(t * 9 + phase) * 0.22;
        y += Math.abs(Math.sin(t * 4.5 + phase)) * 0.05;
      } else if (slot.interaction === 'bowling') {
        poseIdle(model, t + phase);
        const throwCycle = (t * 0.45 + phase) % 1;
        rig.arms[1].shoulder.rotation.x = throwCycle < 0.25
          ? -2.4 * (throwCycle / 0.25)
          : -2.4 + 2.9 * Math.min(1, (throwCycle - 0.25) / 0.2);
        y += throwCycle > 0.45 && throwCycle < 0.6 ? 0.12 : 0;
      } else if (slot.interaction === 'kids') {
        poseIdle(model, t + phase);
        y += Math.abs(Math.sin(t * 5.2 + phase)) * 0.22;
        figure.rotation.y = slot.rotationY + Math.sin(t * 1.4 + phase) * 0.9;
        rig.arms[0].shoulder.rotation.z = -2.4 + Math.sin(t * 5.2 + phase) * 0.4;
        rig.arms[1].shoulder.rotation.z = 2.4 - Math.cos(t * 5.2 + phase) * 0.4;
        x += Math.sin(t * 0.9 + phase) * 0.7;
        z += Math.cos(t * 0.9 + phase) * 0.5;
      } else if (['foodcourt', 'restaurant', 'stage'].includes(slot.interaction)) {
        poseSit(model, t + phase);
        y = slot.y + 0.52 - 0.58 * model.scale.x * figure.scale.x;
      } else if (slot.interaction === 'gym') {
        poseIdle(model, t + phase);
        const jump = Math.abs(Math.sin(t * 3.4 + phase));
        y += jump * 0.16;
        rig.arms[0].shoulder.rotation.z = -0.3 - jump * 2.2;
        rig.arms[1].shoulder.rotation.z = 0.3 + jump * 2.2;
        rig.legs[0].hip.rotation.x = jump * 0.3;
        rig.legs[1].hip.rotation.x = -jump * 0.3;
      } else {
        // Galeria/experiências: circulação lenta, parando para olhar.
        const stroll = Math.sin(t * 0.45 + phase);
        x += stroll * 1.5;
        figure.rotation.y = slot.rotationY
          + (Math.cos(t * 0.45 + phase) > 0 ? Math.PI / 2 : -Math.PI / 2)
          * Math.min(1, Math.abs(Math.cos(t * 0.45 + phase)) * 2);
        if (Math.abs(Math.cos(t * 0.45 + phase)) > 0.35) {
          poseWalk(model, t * 5.4 + phase, 0.7);
        } else {
          poseTalk(model, t + phase);
        }
      }
      figure.position.set(x, y, z);
    });
  }


  // ── Entregadores do abastecimento (Etapas 20+22) ───────────────────────
  // Quando há pedido de fornecedor pendente, entregadores de uniforme com
  // caixa nos braços saem da área de carga (rua/estacionamento), caminham
  // até a frente da loja do pedido, entregam e voltam. Sem pedido, somem.
  const deliveryAgents = [];
  for (let i = 0; i < 4; i++) {
    const model = createStaffVariant('entregador', 90210 + i * 733);
    const lod = withFarLod(model);
    lod.group.visible = false;
    group.add(lod.group);
    deliveryAgents.push({
      figure: lod.group, model, lod, target: null, mode: 'hidden',
      timer: 0, x: 0, z: 0, y: 0.14, phase: i * 1.7,
    });
  }
  let deliveryOrders = [];
  function setDeliveryScenario(orders = []) {
    deliveryOrders = orders.slice(0, deliveryAgents.length);
    deliveryAgents.forEach((agent, i) => {
      const order = deliveryOrders[i] ?? null;
      if (!order) {
        agent.target = null;
        agent.mode = 'hidden';
        agent.figure.visible = false;
        return;
      }
      const same = agent.target && agent.target.storeId === order.storeId;
      agent.target = order;
      agent.figure.visible = true;
      if (!same) {
        agent.mode = 'toStore';
        agent.x = -16 + i * 3.2;
        agent.z = 31.5;
        agent.y = 0.14;
        agent.timer = 0;
      }
    });
  }
  function deliveryState() {
    return {
      pending: deliveryOrders.length,
      active: deliveryAgents.filter((a) => a.mode !== 'hidden').length,
      modes: deliveryAgents.map((a) => a.mode),
      targets: deliveryAgents.filter((a) => a.target).map((a) => a.target.storeId),
    };
  }
  let lastDeliveryT = 0;
  function updateDeliveryAgents(t) {
    const dt = Math.min(0.1, Math.max(0, t - lastDeliveryT));
    lastDeliveryT = t;
    if (dt <= 0) return;
    for (const agent of deliveryAgents) {
      if (!agent.target || agent.mode === 'hidden') continue;
      const order = agent.target;
      const dirX = Math.sin(order.rotationY ?? 0);
      const dirZ = Math.cos(order.rotationY ?? 0);
      const storeFront = {
        x: order.x + dirX * 6.4, z: order.z + dirZ * 6.4,
        y: (order.floor ?? 0) * FH + 0.14,
      };
      const dock = { x: -16, z: 31.5, y: 0.14 };
      if (agent.mode === 'delivering' || agent.mode === 'waiting') {
        agent.timer -= dt;
        agent.figure.rotation.y = Math.atan2(dirX, dirZ) + Math.PI;
        poseWork(agent.model, t + agent.phase, 'entregador');
        if (agent.timer <= 0) {
          agent.mode = agent.mode === 'delivering' ? 'toDock' : 'toStore';
        }
        continue;
      }
      const dest = agent.mode === 'toStore' ? storeFront : dock;
      const dx = dest.x - agent.x;
      const dz = dest.z - agent.z;
      const dist = Math.hypot(dx, dz);
      const step = 3.4 * dt;
      if (dist <= Math.max(step, 0.1)) {
        agent.x = dest.x;
        agent.z = dest.z;
        agent.y = dest.y;
        agent.mode = agent.mode === 'toStore' ? 'delivering' : 'waiting';
        agent.timer = 3.5;
      } else {
        agent.x += (dx / dist) * step;
        agent.z += (dz / dist) * step;
        agent.y += (dest.y - agent.y) * Math.min(1, dt * 0.8);
        agent.figure.rotation.y = Math.atan2(dx, dz);
      }
      agent.figure.position.set(agent.x, agent.y, agent.z);
      // Caminhando com a caixa: pernas andam, braços seguram a encomenda.
      poseWalk(agent.model, t * 6.8 + agent.phase, 0.9);
      const { arms } = agent.model.userData.rig;
      arms[0].shoulder.rotation.x = -0.75;
      arms[1].shoulder.rotation.x = -0.75;
      arms[0].elbow.rotation.x = -0.85;
      arms[1].elbow.rotation.x = -0.85;
    }
  }

  // ── Visitantes especiais nomeados (Etapa 25) ───────────────────────────
  // Pool com teto de 6, modelos reutilizáveis com LOD distante e anel
  // discreto da cor da categoria nos pés. Cada especial visível esconde um
  // visitante comum (refreshActiveCount), então draw calls não sobem.
  // Atualização por distância: longe (farLod) a pose congela — só a
  // posição anda, e o modelo é a versão fundida de 1 malha.
  const MAX_SPECIALS = 6;
  const specialAgents = [];
  for (let i = 0; i < MAX_SPECIALS; i++) {
    const figure = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6, 0.86, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf2b544, transparent: true, opacity: 0.95,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    figure.add(ring);
    figure.visible = false;
    group.add(figure);
    specialAgents.push({
      figure, ring, model: null, lod: null, companion: null,
      personId: null, kind: null, anchor: { x: 0, z: 8, y: 0.22 },
      phase: i * 1.7, speed: 0.045 + i * 0.004,
    });
  }

  function setSpecialVisitors(list = []) {
    const entries = (Array.isArray(list) ? list : []).slice(0, MAX_SPECIALS);
    specialAgents.forEach((agent, i) => {
      const entry = entries[i] ?? null;
      if (!entry) {
        agent.figure.visible = false;
        agent.personId = null;
        agent.kind = null;
        return;
      }
      if (agent.personId !== entry.id) {
        // Reconstrói só quando a pessoa muda (modelo fixo por pessoa).
        if (agent.lod) agent.figure.remove(agent.lod.group);
        if (agent.companion) agent.figure.remove(agent.companion.figure);
        agent.companion = null;
        const model = createSpecialVisitorVariant(entry.look ?? {});
        agent.model = model;
        agent.lod = withFarLod(model);
        agent.lod.setFar(farLod);
        agent.figure.add(agent.lod.group);
        if ((entry.look?.model ?? '') === 'familia') {
          const childRand = seeded(90210 + i * 131);
          childRand(); childRand();
          agent.companion = createVisitorFigure(childRand, 'crianca');
          agent.companion.figure.position.set(0.92, 0, 0.18);
          agent.companion.lod.setFar(farLod);
          agent.figure.add(agent.companion.figure);
        }
        agent.personId = entry.id;
      }
      agent.kind = entry.kind ?? null;
      agent.ring.material.color.setHex(entry.color ?? 0xf2b544);
      agent.anchor = {
        x: Number.isFinite(entry.x) ? entry.x : 0,
        z: Number.isFinite(entry.z) ? entry.z : 8,
        y: Number.isFinite(entry.y) ? entry.y : 0.22,
      };
      agent.figure.visible = true;
    });
    const visible = entries.length;
    if (visible !== specialVisibleCount) {
      specialVisibleCount = visible;
      refreshActiveCount();
    }
  }

  function specialVisitorState() {
    const visible = specialAgents.filter((a) => a.figure.visible);
    return {
      visible: visible.length,
      ids: visible.map((a) => a.personId),
      kinds: visible.map((a) => a.kind),
      maxConcurrent: MAX_SPECIALS,
    };
  }

  function updateSpecialAgents(t) {
    for (const agent of specialAgents) {
      if (!agent.figure.visible || !agent.model) continue;
      const { anchor } = agent;
      const cycle = (t * agent.speed + agent.phase) % 1;
      // Anda ao redor da loja visitada e pausa para interagir (foto,
      // conversa, fila do caixa) conforme a categoria.
      const angle = cycle * Math.PI * 2;
      const radius = 3.4;
      const x = anchor.x + Math.cos(angle) * radius;
      const z = anchor.z + Math.sin(angle) * radius * 0.72;
      const pausing = cycle > 0.62 && cycle < 0.86;
      agent.figure.position.set(x, anchor.y, z);
      agent.figure.rotation.y = pausing
        ? Math.atan2(anchor.x - x, anchor.z - z)
        : Math.atan2(-Math.sin(angle), Math.cos(angle) * 0.72);
      if (farLod) continue; // longe: sem custo de pose
      if (pausing) {
        if (agent.kind === 'influenciador' || agent.kind === 'celebridade') {
          poseTalk(agent.model, t * 2.2 + agent.phase);
        } else if (agent.kind === 'vip' || agent.kind === 'frequente') {
          poseQueue(agent.model, t * 1.6 + agent.phase);
        } else {
          poseIdle(agent.model, t * 1.4 + agent.phase);
        }
      } else {
        poseWalk(agent.model, t * 6.2 + agent.phase, 0.85);
      }
      if (agent.companion) poseRun(agent.companion.model, t * 9 + agent.phase);
    }
  }

  // LOD distante (Etapa 22): longe/qualidade baixa, personagens viram a
  // versão fundida de 1 malha; perto, o modelo articulado completo.
  let farLod = false;
  function applyFarLod() {
    for (const pool of [walkers, resters, floorAgents, attractionAgents, deliveryAgents, specialAgents]) {
      for (const agent of pool) {
        agent.lod?.setFar(farLod);
        if (agent.companion) agent.companion.lod.setFar(farLod);
      }
    }
  }
  function lowpolyState() {
    const kinds = {};
    let visible = 0;
    let families = 0;
    for (const w of walkers.slice(0, activeCount)) {
      kinds[w.kind] = (kinds[w.kind] ?? 0) + 1;
      if (w.figure.visible) visible += 1;
      if (w.companion) families += 1;
    }
    return {
      farLod, walkerKinds: kinds, visibleWalkers: visible, families,
      delivery: deliveryState(),
    };
  }

  // Acessórios sazonais (Etapa 26): parte dos visitantes (e as crianças
  // das famílias) ganha chapéu/orelha/cachecol da data organizada, sobre o
  // modelo low-poly existente — sem duplicar personagem nem agente novo.
  let seasonalTheme = null;
  function seasonalAccessory(theme, index) {
    const g = new THREE.Group();
    const palette = [0xe94f64, 0xf2b544, 0x2e9e6b, 0x3a9ad9];
    const color = palette[index % palette.length];
    if (theme === 'natal') {
      g.add(cone(0.34, 0.62, 0xb91c1c, 10)).children;
      g.children[0].position.y = 0.3;
      const brim = cylinder(0.36, 0.36, 0.13, 0xffffff, 12); brim.position.y = 0.02; g.add(brim);
      const pompom = sphere(0.12, 0xffffff); pompom.position.y = 0.66; g.add(pompom);
    } else if (theme === 'halloween') {
      const brim = cylinder(0.52, 0.52, 0.07, 0x2b2b3a, 14); g.add(brim);
      const hat = cone(0.34, 0.85, 0x5b2a86, 10); hat.position.y = 0.45; hat.rotation.z = 0.14; g.add(hat);
    } else if (theme === 'pascoa') {
      for (const side of [-1, 1]) {
        const ear = cylinder(0.08, 0.12, 0.62, 0xffffff, 8);
        ear.position.set(side * 0.17, 0.34, 0); ear.rotation.z = side * 0.14; g.add(ear);
        const inner = cylinder(0.04, 0.06, 0.44, 0xf2a7c3, 6);
        inner.position.set(side * 0.17, 0.34, 0.08); inner.rotation.z = side * 0.14; g.add(inner);
      }
    } else if (theme === 'inverno') {
      const beanie = sphere(0.36, 0xb91c1c); beanie.scale.y = 0.62; beanie.position.y = 0.08; g.add(beanie);
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.11, 8, 14),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.85 }));
      scarf.rotation.x = Math.PI / 2; scarf.position.y = -0.42; g.add(scarf);
    } else if (theme === 'verao') {
      const brim = cylinder(0.58, 0.58, 0.06, 0xf2d544, 14); g.add(brim);
      const top = cylinder(0.3, 0.34, 0.24, 0xf2d544, 12); top.position.y = 0.14; g.add(top);
    } else if (theme === 'gastronomico') {
      const base = cylinder(0.34, 0.36, 0.3, 0xffffff, 12); base.position.y = 0.14; g.add(base);
      const puff = sphere(0.42, 0xffffff); puff.position.y = 0.48; g.add(puff);
    } else if (theme === 'tecnologia') {
      const antenna = cylinder(0.03, 0.03, 0.5, 0x8fb8c9, 6); antenna.position.y = 0.28; g.add(antenna);
      const tip = sphere(0.11, 0x2ee6c8); tip.position.y = 0.58; g.add(tip);
    } else if (['maes', 'primavera', 'moda'].includes(theme)) {
      for (let i = 0; i < 5; i++) {
        const petal = sphere(0.13, i % 2 ? 0xe2608a : 0xf2a7c3);
        petal.position.set(Math.cos(i * 1.26) * 0.24, 0.1, Math.sin(i * 1.26) * 0.24);
        g.add(petal);
      }
    } else if (['blackfriday', 'descontos', 'consumidor', 'volta'].includes(theme)) {
      const bag = box(0.42, 0.52, 0.24, color);
      bag.position.set(0.62, -0.95, 0.1); g.add(bag);
    } else {
      const hat = cone(0.3, 0.66, color, 10); hat.position.y = 0.32; g.add(hat);
      const pompom = sphere(0.1, 0xfff3df); pompom.position.y = 0.68; g.add(pompom);
    }
    return g;
  }
  function setSeasonalTheme(theme) {
    if (theme === seasonalTheme) return;
    seasonalTheme = theme ?? null;
    walkers.forEach((w, i) => {
      if (w.seasonalAccessory) { w.figure.remove(w.seasonalAccessory); w.seasonalAccessory = null; }
      if (w.companion?.seasonalAccessory) {
        w.companion.figure.remove(w.companion.seasonalAccessory);
        w.companion.seasonalAccessory = null;
      }
      if (!seasonalTheme) return;
      if (i % 3 === 0) {
        w.seasonalAccessory = seasonalAccessory(seasonalTheme, i);
        w.seasonalAccessory.position.y = 2.08 * (w.baseScale ?? 1);
        w.figure.add(w.seasonalAccessory);
      }
      if (w.companion) {
        w.companion.seasonalAccessory = seasonalAccessory(seasonalTheme, i + 1);
        w.companion.seasonalAccessory.position.y = 2.08 * (w.companion.baseScale ?? 0.62);
        w.companion.figure.add(w.companion.seasonalAccessory);
      }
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
    setPerformanceProfile(fraction = 1, far = false) {
      performanceFraction = Math.min(1, Math.max(0.2, fraction));
      if (far !== farLod) {
        farLod = Boolean(far);
        applyFarLod();
      }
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
    setDeliveryScenario,
    deliveryState,
    setSpecialVisitors,
    specialVisitorState,
    setSeasonalTheme,
    get seasonalTheme() { return seasonalTheme; },
    lowpolyState,
    get farLod() { return farLod; },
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
      updateDeliveryAgents(t);
      updateSpecialAgents(t);
      for (let i = 0; i < activeCount; i++) {
        const w = walkers[i];
        const u = (w.offset + t * w.speed) % 1;
        w.curve.getPointAt(u, pos);
        w.curve.getPointAt((u + 0.004) % 1, ahead);
        w.figure.position.set(pos.x, pos.y, pos.z);
        w.figure.rotation.y = Math.atan2(ahead.x - pos.x, ahead.z - pos.z);
        if (!w.figure.visible) continue;
        // Crianças/adolescentes correm; adultos caminham (idosos devagar).
        if (w.kind === 'crianca' || w.kind === 'adolescente') {
          poseRun(w.model, t * 8.6 + w.phase);
        } else {
          const intensity = w.kind?.startsWith('idos') ? 0.55 : 0.9;
          poseWalk(w.model, t * 6.4 + w.phase, intensity);
        }
        if (w.companion) poseRun(w.companion.model, t * 9.4 + w.phase + 1.2);
      }
    },
  };
}
