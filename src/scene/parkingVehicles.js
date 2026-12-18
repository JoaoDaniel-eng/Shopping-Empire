// ─────────────────────────────────────────────────────────────────────────────
// Veículos do estacionamento (Etapa 12) — cena 3D.
//
// Carros variados (popular, sedã, SUV e moderno, cores diversas) entram
// pelo acesso de cada área, circulam pela via ao lado das fileiras,
// estacionam alinhados na vaga reservada, ficam um período e saem pela
// via até a saída sinalizada. Rotas pré-definidas por área (sem
// pathfinding pesado): cada viagem é uma curva suave entrada → via →
// vaga e vaga → via → saída. A vaga é reservada ao veículo do momento
// em que ele nasce até sair — dois carros nunca disputam a mesma vaga e
// nenhum estaciona fora dela.
//
// A ocupação-alvo vem do sistema puro (systems/parking.js): a cena só
// anima entradas/saídas até esse número. Ao abrir o jogo, parte da
// ocupação é reconstruída já estacionada e o resto entra circulando —
// posição de veículo não é salva. Quantidade simultânea limitada e
// modelos fundidos por material (poucas malhas por carro).
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { mergeStaticGroup } from './mergeStatic.js';
import { parkingAreaById } from '../data/parkingConfig.js';
import {
  createVehicleVariant, createVisitorVariant, poseWalk, rollWheels, withFarLod,
} from './lowpolyModels.js';

// Tipos que estacionam nas vagas (ônibus circula na rua e para no embarque).
const VEHICLE_TYPES = [
  { id: 'popular', label: 'Popular', weight: 30 },
  { id: 'seda', label: 'Sedã', weight: 24 },
  { id: 'suv', label: 'SUV', weight: 18 },
  { id: 'esportivo', label: 'Esportivo', weight: 7 },
  { id: 'taxi', label: 'Táxi', weight: 8 },
  { id: 'van', label: 'Van', weight: 7 },
  { id: 'entrega', label: 'Entrega', weight: 6 },
];

const VEHICLE_COLORS = [
  0xe94f64, 0x3f7fbf, 0xf2b544, 0x4caf7d, 0xf4f1ea, 0x37474f,
  0x8e6cc8, 0xf2785c, 0x2e7d7b, 0xd8dee2, 0x7a4a2b, 0x2456a6,
];

/**
 * Modelo 3D low-poly detalhado (Etapa 22): carroceria facetada, vidros,
 * faróis/lanternas, retrovisores, para-choques e rodas com pneu/calota que
 * giram com a distância. Aponta para +x; ~5 malhas por veículo.
 */
export function createVehicleModel(typeId = 'popular', color = 0xe94f64) {
  const car = createVehicleVariant(typeId, color);
  car.userData.vehicleType = typeId;
  car.userData.vehicleColor = color;
  // Só a carroceria projeta sombra (rodas fora do passe de sombra).
  car.traverse((child) => {
    if (child.isMesh && car.userData.wheels.some((w) => w.children.includes(child.parent) || w === child.parent)) {
      child.castShadow = false;
    }
  });
  return car;
}

function pickVehicleType(rng) {
  const total = VEHICLE_TYPES.reduce((sum, t) => sum + t.weight, 0);
  let roll = rng() * total;
  for (const type of VEHICLE_TYPES) {
    roll -= type.weight;
    if (roll <= 0) return type.id;
  }
  return 'popular';
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pontos da rota de entrada (acesso → via → vaga) ou saída (inverso). */
function routePoints(area, slot, leaving) {
  const dir = Math.sign(area.exitAlong - area.entryAlong) || 1;
  const mid = (area.laneCoord + area.bayCoord) / 2;
  let pts;
  if (area.axis === 'x') {
    pts = leaving
      ? [
        [slot.x, slot.z],
        [slot.x + dir * 1.9, mid],
        [slot.x + dir * 4.6, area.laneCoord],
        [area.exitAlong, area.laneCoord],
      ]
      : [
        [area.entryAlong, area.laneCoord],
        [slot.x - dir * 4.6, area.laneCoord],
        [slot.x - dir * 1.9, mid],
        [slot.x, slot.z],
      ];
    if (area.perpendicular && !leaving) {
      pts = [
        [area.entryAlong, area.laneCoord - 3.8],
        [area.entryAlong + dir * 2.5, area.laneCoord - 1.2],
        [slot.x - dir * 3.2, area.laneCoord],
        [slot.x, area.laneCoord + 0.7],
        [slot.x, slot.z],
      ];
    }
    if (area.perpendicular && leaving) {
      pts = [
        [slot.x, slot.z],
        [slot.x, area.laneCoord + 0.7],
        [slot.x + dir * 3.2, area.laneCoord],
        [area.exitAlong - dir * 2.5, area.laneCoord - 1.2],
        [area.exitAlong, area.laneCoord - 3.8],
      ];
    }
  } else {
    pts = leaving
      ? [
        [slot.x, slot.z],
        [mid, slot.z + dir * 1.9],
        [area.laneCoord, slot.z + dir * 4.6],
        [area.laneCoord, area.exitAlong],
      ]
      : [
        [area.laneCoord, area.entryAlong],
        [area.laneCoord, slot.z - dir * 4.6],
        [mid, slot.z - dir * 1.9],
        [slot.x, slot.z],
      ];
  }
  return pts.map(([x, z]) => new THREE.Vector3(x, 0.14, z));
}

export function createParkingVehicles({ maxVehicles = 88 } = {}) {
  const group = new THREE.Group();
  const rng = mulberry(20261216);
  const vehicles = []; // { model, type, color, phase, slot, curve, length, progress, stayLeft, parkedFor }
  const reserved = new Set();
  let slots = [];
  let target = 0;
  let speedFactor = 1;
  let spawnTimer = 0;
  let leaveTimer = 0;
  let prefilled = false;
  let seq = 0;
  // LOD (polimento): de longe, os carros estacionados viram uma única
  // geometria fundida por material; os que entram/saem continuam
  // individuais e animados. A ocupação visual não muda.
  let farLod = false;
  let mergedParked = null;
  let mergedSignature = '';
  function rebuildMergedParked() {
    const parked = vehicles.filter((v) => v.phase === 'parked');
    const signature = parked.map((v) => v.id).join(',');
    if (signature === mergedSignature && mergedParked) return;
    mergedSignature = signature;
    if (mergedParked) {
      group.remove(mergedParked);
      mergedParked.traverse((obj) => obj.geometry?.dispose?.());
      mergedParked = null;
    }
    if (!parked.length) return;
    const holder = new THREE.Group();
    for (const vehicle of parked) holder.add(vehicle.model.clone(true));
    mergeStaticGroup(holder);
    mergedParked = holder;
    mergedParked.visible = farLod;
    group.add(mergedParked);
  }
  function applyVehicleLod() {
    rebuildMergedParked();
    if (mergedParked) mergedParked.visible = farLod;
    for (const vehicle of vehicles) {
      vehicle.model.visible = !(farLod && vehicle.phase === 'parked');
    }
    for (const car of ambient) car.model.visible = !farLod;
    for (const ped of pedestrians) {
      ped.lod.setFar(farLod);
      if (ped.mode !== 'hidden') ped.figure.visible = !farLod;
    }
  }

  // Carros ambientes da rua principal (tráfego de passagem, distinto do
  // estacionamento): circulam nas pistas livres e somem nas pontas.
  const ambient = [
    { model: createVehicleModel('seda', 0x3f7fbf), x: -34, z: 34.8, dir: 1, speed: 7.5 },
    { model: createVehicleModel('popular', 0xe94f64), x: 28, z: 36.5, dir: -1, speed: 6.8 },
    { model: createVehicleModel('taxi'), x: 6, z: 34.8, dir: 1, speed: 8.2 },
    { model: createVehicleModel('onibus', 0x2e7d7b), x: -52, z: 36.6, dir: -1, speed: 5.6 },
    { model: createVehicleModel('entrega', 0xf4f1ea), x: 48, z: 34.8, dir: 1, speed: 6.4 },
    { model: createVehicleModel('esportivo', 0xc0392b), x: -8, z: 36.5, dir: -1, speed: 9.5 },
  ];
  for (const car of ambient) {
    car.model.position.set(car.x, 0.12, car.z);
    car.model.rotation.y = car.dir > 0 ? 0 : Math.PI;
    group.add(car.model);
  }


  // ── Pessoas entrando/saindo dos veículos (Etapa 22) ────────────────────
  // Ao estacionar, um visitante desce do carro e caminha até a calçada;
  // antes de sair, outro volta da calçada, entra no carro e some. Pool
  // pequeno, sem impacto na ocupação/economia.
  const pedestrians = [];
  for (let i = 0; i < 6; i++) {
    let seed = 555111 + i * 977;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed % 10000) / 10000;
    };
    const model = createVisitorVariant(rand);
    const lod = withFarLod(model);
    lod.group.visible = false;
    group.add(lod.group);
    pedestrians.push({
      figure: lod.group, model, lod, mode: 'hidden', t: 0,
      from: null, to: null, phase: i * 2.1,
    });
  }
  let pedestrianClock = 0;
  function spawnPedestrian(vehicle, leaving) {
    const ped = pedestrians.find((p) => p.mode === 'hidden');
    if (!ped) return;
    const heading = vehicle.area.heading;
    const sideX = Math.cos(heading) * 1.5;
    const sideZ = -Math.sin(heading) * 1.5;
    const carSide = {
      x: vehicle.slot.x + sideX, z: vehicle.slot.z + sideZ,
    };
    const sidewalk = {
      x: vehicle.slot.x + sideX * 2.6,
      z: vehicle.slot.z + sideZ * 2.6 + (vehicle.slot.z > 20 ? -3.4 : 0),
    };
    ped.from = leaving ? sidewalk : carSide;
    ped.to = leaving ? carSide : sidewalk;
    ped.mode = leaving ? 'entering' : 'leaving';
    ped.t = 0;
    ped.figure.visible = !farLod;
    ped.figure.position.set(ped.from.x, 0.14, ped.from.z);
  }
  function updatePedestrians(step) {
    pedestrianClock += step;
    for (const ped of pedestrians) {
      if (ped.mode === 'hidden') continue;
      ped.t += step / 2.6;
      const k = Math.min(1, ped.t);
      const x = ped.from.x + (ped.to.x - ped.from.x) * k;
      const z = ped.from.z + (ped.to.z - ped.from.z) * k;
      ped.figure.position.set(x, 0.14, z);
      ped.figure.rotation.y = Math.atan2(ped.to.x - ped.from.x, ped.to.z - ped.from.z);
      poseWalk(ped.model, pedestrianClock * 6.4 + ped.phase, 0.9);
      if (k >= 1) {
        ped.mode = 'hidden';
        ped.figure.visible = false;
      }
    }
  }

  function freeSlotsByArea() {
    const byArea = new Map();
    for (const slot of slots) {
      if (reserved.has(slot.id)) continue;
      if (!byArea.has(slot.areaId)) byArea.set(slot.areaId, []);
      byArea.get(slot.areaId).push(slot);
    }
    return byArea;
  }

  function pickSlot() {
    const byArea = freeSlotsByArea();
    if (!byArea.size) return null;
    // Distribui entre as áreas: prefere a menos ocupada (com variação),
    // para o estacionamento encher de forma legível no mapa inteiro.
    const totalByArea = new Map();
    for (const slot of slots) {
      totalByArea.set(slot.areaId, (totalByArea.get(slot.areaId) ?? 0) + 1);
    }
    let best = null;
    let bestScore = Infinity;
    for (const [areaId, free] of byArea) {
      const total = totalByArea.get(areaId) ?? free.length;
      const ratio = 1 - free.length / Math.max(1, total);
      const score = ratio + rng() * 0.22;
      if (score < bestScore) { bestScore = score; best = free; }
    }
    return best[Math.floor(rng() * best.length)];
  }

  function spawn({ parkedAlready = false } = {}) {
    if (vehicles.length >= maxVehicles) return null;
    const slot = pickSlot();
    if (!slot) return null;
    const area = parkingAreaById(slot.areaId);
    if (!area) return null;
    reserved.add(slot.id);
    const type = pickVehicleType(rng);
    const color = VEHICLE_COLORS[Math.floor(rng() * VEHICLE_COLORS.length)];
    const model = createVehicleModel(type, color);
    const vehicle = {
      id: ++seq, model, type, color, slot, area,
      phase: parkedAlready ? 'parked' : 'entering',
      curve: null, length: 0, progress: 0,
      stayLeft: 40 + rng() * 45, parkedFor: 0,
    };
    if (parkedAlready) {
      model.position.set(slot.x, 0.14, slot.z);
      model.rotation.y = area.heading;
    } else {
      vehicle.curve = new THREE.CatmullRomCurve3(
        routePoints(area, slot, false), false, 'catmullrom', 0.08,
      );
      vehicle.length = vehicle.curve.getLength();
      const start = vehicle.curve.getPointAt(0);
      model.position.copy(start);
    }
    vehicles.push(vehicle);
    group.add(model);
    return vehicle;
  }

  function startLeaving(vehicle) {
    spawnPedestrian(vehicle, true);
    vehicle.phase = 'exiting';
    vehicle.curve = new THREE.CatmullRomCurve3(
      routePoints(vehicle.area, vehicle.slot, true), false, 'catmullrom', 0.08,
    );
    vehicle.length = vehicle.curve.getLength();
    vehicle.progress = 0;
  }

  function removeVehicle(vehicle) {
    reserved.delete(vehicle.slot.id);
    group.remove(vehicle.model);
    vehicles.splice(vehicles.indexOf(vehicle), 1);
  }

  /**
   * Atualiza o cenário: vagas existentes hoje, ocupação-alvo e velocidade
   * (trilha de fluxo). Na primeira chamada reconstrói parte da ocupação
   * já estacionada; depois veículos entram/saem gradualmente.
   */
  function setScenario({ slots: nextSlots = [], target: nextTarget = 0, speedFactor: nextSpeed = 1 } = {}) {
    slots = nextSlots;
    target = Math.max(0, Math.min(maxVehicles, Math.round(nextTarget)));
    speedFactor = nextSpeed;
    // Vaga que deixou de existir (save saneado/área fechada): veículo sai.
    const valid = new Set(slots.map((s) => s.id));
    for (const vehicle of [...vehicles]) {
      if (!valid.has(vehicle.slot.id) && vehicle.phase === 'parked') {
        startLeaving(vehicle);
      }
    }
    if (!prefilled) {
      prefilled = true;
      const initial = Math.round(target * 0.85);
      for (let i = 0; i < initial; i++) spawn({ parkedAlready: true });
    }
  }

  let lastNow = null;
  function update(_t, dt) {
    // Tempo real de relógio (não o dt limitado do loop): em aparelho lento
    // o veículo continua chegando à vaga no mesmo tempo real.
    const now = performance.now() / 1000;
    let step = lastNow === null ? dt : now - lastNow;
    lastNow = now;
    if (!Number.isFinite(step) || step <= 0) return;
    step = Math.min(step, 0.5);
    for (const car of ambient) {
      car.x += car.dir * car.speed * step;
      if (car.x > 64) car.x = -64;
      if (car.x < -64) car.x = 64;
      car.model.position.x = car.x;
      rollWheels(car.model, car.speed * step);
    }
    updatePedestrians(step);
    spawnTimer -= step;
    leaveTimer -= step;
    if (vehicles.length < target && spawnTimer <= 0) {
      if (spawn()) spawnTimer = 0.85 / speedFactor;
      else spawnTimer = 1.5;
    }
    if (vehicles.length > target && leaveTimer <= 0) {
      const parked = vehicles
        .filter((v) => v.phase === 'parked')
        .sort((a, b) => b.parkedFor - a.parkedFor)[0];
      if (parked) { startLeaving(parked); leaveTimer = 0.8; }
    }
    applyVehicleLod();
    for (const vehicle of [...vehicles]) {
      if (vehicle.phase === 'parked') {
        vehicle.parkedFor += step;
        vehicle.stayLeft -= step;
        // Rodízio natural: quem ficou o período sai e outro entra, sem
        // mudar a ocupação-alvo (a vaga libera e é reservada de novo).
        if (vehicle.stayLeft <= 0 && vehicles.length >= target) {
          startLeaving(vehicle);
        }
        continue;
      }
      const speed = 6.6 * speedFactor;
      vehicle.progress += (speed * step) / Math.max(1, vehicle.length);
      const p = Math.min(1, vehicle.progress);
      // Desacelera perto da vaga/saída para a manobra ler bem.
      const eased = p < 0.85 ? p : 0.85 + (1 - (1 - (p - 0.85) / 0.15) ** 2) * 0.15;
      const point = vehicle.curve.getPointAt(eased);
      const tangent = vehicle.curve.getTangentAt(Math.min(0.999, eased));
      rollWheels(vehicle.model, vehicle.model.position.distanceTo(point));
      vehicle.model.position.copy(point);
      if (tangent.lengthSq() > 0.0001) {
        vehicle.model.rotation.y = Math.atan2(-tangent.z, tangent.x);
      }
      if (p >= 1) {
        if (vehicle.phase === 'entering') {
          vehicle.phase = 'parked';
          spawnPedestrian(vehicle, false);
          vehicle.parkedFor = 0;
          vehicle.model.position.set(vehicle.slot.x, 0.14, vehicle.slot.z);
          vehicle.model.rotation.y = vehicle.area.heading;
        } else {
          removeVehicle(vehicle);
        }
      }
    }
  }

  function state() {
    const count = (phase) => vehicles.filter((v) => v.phase === phase).length;
    return {
      present: vehicles.length,
      entering: count('entering'),
      parked: count('parked'),
      exiting: count('exiting'),
      target,
      capacity: slots.length,
      reservedSlots: [...reserved],
      ambientCars: ambient.length,
      ambientTypes: ambient.map((c) => c.model.userData.vehicleType),
      pedestrians: pedestrians.filter((p) => p.mode !== 'hidden').length,
      typeCounts: Object.fromEntries(
        [...new Set(vehicles.map((v) => v.type))]
          .map((type) => [type, vehicles.filter((v) => v.type === type).length]),
      ),
      vehicles: vehicles.map((v) => ({
        id: v.id, type: v.type, color: v.color, phase: v.phase,
        slotId: v.slot.id, areaId: v.slot.areaId,
        x: Math.round(v.model.position.x * 100) / 100,
        z: Math.round(v.model.position.z * 100) / 100,
        heading: Math.round(v.model.rotation.y * 1000) / 1000,
        slotX: v.slot.x, slotZ: v.slot.z,
      })),
    };
  }

  return {
    group,
    setScenario,
    update,
    state,
    setPerformanceProfile(far = false) {
      farLod = Boolean(far);
      applyVehicleLod();
    },
    get farLod() { return farLod; },
    // Ganchos de verificação (sem botão na interface).
    spawnOne: () => Boolean(spawn()),
    exitOne: () => {
      const parked = vehicles.find((v) => v.phase === 'parked');
      if (!parked) return false;
      startLeaving(parked);
      return true;
    },
  };
}
