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
import { PALETTE, box, cylinder, roundedBox, sphere } from './materials.js';
import { mergeStaticGroup } from './mergeStatic.js';
import { parkingAreaById } from '../data/parkingConfig.js';

const VEHICLE_TYPES = [
  { id: 'popular', label: 'Popular', length: 3.3, width: 1.62, bodyH: 0.78, cabinL: 1.7, cabinH: 0.72, cabinX: -0.22, wheelR: 0.33 },
  { id: 'seda', label: 'Sedã', length: 3.85, width: 1.72, bodyH: 0.72, cabinL: 1.95, cabinH: 0.66, cabinX: -0.1, wheelR: 0.34 },
  { id: 'suv', label: 'SUV', length: 3.7, width: 1.82, bodyH: 1.02, cabinL: 2.25, cabinH: 0.82, cabinX: -0.28, wheelR: 0.42 },
  { id: 'moderno', label: 'Moderno', length: 3.65, width: 1.78, bodyH: 0.66, cabinL: 2.1, cabinH: 0.58, cabinX: -0.18, wheelR: 0.36 },
];

const VEHICLE_COLORS = [
  0xe94f64, 0x3f7fbf, 0xf2b544, 0x4caf7d, 0xf4f1ea, 0x37474f,
  0x8e6cc8, 0xf2785c, 0x2e7d7b, 0xd8dee2, 0x7a4a2b, 0x2456a6,
];

/** Modelo 3D de um veículo (aponta para +x), fundido por material. */
export function createVehicleModel(typeId = 'popular', color = 0xe94f64) {
  const def = VEHICLE_TYPES.find((t) => t.id === typeId) ?? VEHICLE_TYPES[0];
  const car = new THREE.Group();
  const bodyY = def.wheelR + def.bodyH / 2 - 0.08;
  const body = roundedBox(def.length, def.bodyH, def.width, color, 0.26,
    { roughness: 0.32 });
  body.position.y = bodyY;
  car.add(body);
  // Capô/focinho levemente inclinado e para-choques.
  const nose = roundedBox(def.length * 0.24, def.bodyH * 0.62, def.width * 0.94,
    color, 0.2, { roughness: 0.32 });
  nose.position.set(def.length * 0.42, bodyY - def.bodyH * 0.14, 0);
  car.add(nose);
  const bumperF = box(0.18, 0.3, def.width * 0.92, 0x2f353b);
  bumperF.position.set(def.length / 2 + 0.02, def.wheelR + 0.12, 0);
  const bumperR = box(0.18, 0.3, def.width * 0.92, 0x2f353b);
  bumperR.position.set(-def.length / 2 - 0.02, def.wheelR + 0.12, 0);
  car.add(bumperF, bumperR);
  // Cabine de vidro com teto na cor do carro e colunas.
  const cabinY = bodyY + def.bodyH / 2 + def.cabinH / 2 - 0.1;
  const cabin = roundedBox(def.cabinL, def.cabinH, def.width * 0.88,
    PALETTE.glass, 0.24, { roughness: 0.12 });
  cabin.position.set(def.cabinX, cabinY, 0);
  const roof = roundedBox(def.cabinL * 0.92, 0.13, def.width * 0.84,
    color, 0.06, { roughness: 0.32 });
  roof.position.set(def.cabinX, cabinY + def.cabinH / 2 + 0.02, 0);
  car.add(cabin, roof);
  if (def.id === 'suv') {
    const rack = box(def.cabinL * 0.7, 0.08, def.width * 0.6, 0x2f353b);
    rack.position.set(def.cabinX, cabinY + def.cabinH / 2 + 0.13, 0);
    car.add(rack);
  }
  if (def.id === 'moderno') {
    const stripe = box(def.length * 0.92, 0.09, def.width + 0.03, 0x9be7ff,
      { emissive: 0x53c7e8, emissiveIntensity: 0.55 });
    stripe.position.y = bodyY + def.bodyH * 0.18;
    car.add(stripe);
  }
  // Rodas com calotas.
  const wheelX = def.length * 0.34;
  for (const sx of [-wheelX, wheelX]) {
    for (const sz of [-def.width / 2, def.width / 2]) {
      const wheel = cylinder(def.wheelR, def.wheelR, 0.24, 0x2b2b2b, 16);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(sx, def.wheelR, sz);
      const hub = cylinder(def.wheelR * 0.45, def.wheelR * 0.45, 0.26,
        0xd8dee2, 12);
      hub.rotation.x = Math.PI / 2;
      hub.position.copy(wheel.position);
      car.add(wheel, hub);
    }
  }
  // Faróis, lanternas e grade.
  for (const sz of [-def.width * 0.32, def.width * 0.32]) {
    const light = sphere(0.13, 0xfff2cf,
      { emissive: 0xffdf9e, emissiveIntensity: 0.6 });
    light.position.set(def.length / 2 + 0.06, bodyY + 0.08, sz);
    const tail = box(0.08, 0.16, 0.3, 0xc0392b,
      { emissive: 0x922b21, emissiveIntensity: 0.4 });
    tail.position.set(-def.length / 2 - 0.08, bodyY + 0.1, sz);
    car.add(light, tail);
  }
  const grille = box(0.08, 0.24, def.width * 0.44, 0x2f353b);
  grille.position.set(def.length / 2 + 0.08, bodyY - 0.12, 0);
  car.add(grille);
  car.scale.setScalar(0.88);
  // Só carroceria/cabine projetam sombra: com dezenas de veículos, o passe
  // de sombra fica barato sem mudar o visual.
  const shadowParts = new Set([body, nose, cabin, roof]);
  car.traverse((child) => {
    if (child.isMesh && !shadowParts.has(child)) child.castShadow = false;
  });
  mergeStaticGroup(car);
  car.userData.vehicleType = def.id;
  car.userData.vehicleColor = color;
  return car;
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
  }

  // Carros ambientes da rua principal (tráfego de passagem, distinto do
  // estacionamento): circulam nas pistas livres e somem nas pontas.
  const ambient = [
    { model: createVehicleModel('seda', 0x3f7fbf), x: -34, z: 34.8, dir: 1, speed: 7.5 },
    { model: createVehicleModel('popular', 0xe94f64), x: 28, z: 36.5, dir: -1, speed: 6.8 },
  ];
  for (const car of ambient) {
    car.model.position.set(car.x, 0.12, car.z);
    car.model.rotation.y = car.dir > 0 ? 0 : Math.PI;
    group.add(car.model);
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
    const type = VEHICLE_TYPES[Math.floor(rng() * VEHICLE_TYPES.length)].id;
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
      if (car.x > 60) car.x = -60;
      if (car.x < -60) car.x = 60;
      car.model.position.x = car.x;
    }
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
      vehicle.model.position.copy(point);
      if (tangent.lengthSq() > 0.0001) {
        vehicle.model.rotation.y = Math.atan2(-tangent.z, tangent.x);
      }
      if (p >= 1) {
        if (vehicle.phase === 'entering') {
          vehicle.phase = 'parked';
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
