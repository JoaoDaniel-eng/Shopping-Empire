// ─────────────────────────────────────────────────────────────────────────────
// Camada visual da mobilidade urbana (Etapa 23).
//
// O entorno vira uma pequena região urbana: pontos de ônibus com abrigo/
// banco/placa e gente aguardando, ônibus low-poly circulando pela rua e
// parando nos pontos para embarcar/desembarcar os mesmos visitantes do
// jogo, área exclusiva de táxi/aplicativo junto ao embarque, bicicletários
// com bicicletas, bolsão de motos, calçadas/rampas/faixas e melhorias
// viárias (faixa de ônibus, rotatória, nova entrada, sinalização).
//
// Pooling com teto de veículos simultâneos, LOD distante (some detalhe,
// fica o movimento) e geometria estática fundida por material. A cena só
// anima: quem decide repartição/capacidade/custo é systems/mobility.js.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { BUS_STOPS, busStopById } from '../data/mobilityConfig.js';
import { PALETTE, at, box, cylinder, roundedBox, sphere } from './materials.js';
import { createLamp, createSignPost } from './props.js';
import { mergeStaticGroup } from './mergeStatic.js';
import {
  createVehicleVariant, createVisitorVariant, poseIdle, poseQueue,
  poseSit, poseWalk, rollWheels, withFarLod,
} from './lowpolyModels.js';

const flat = (w, d, color, x, z, y = 0.16, h = 0.05) => {
  const mesh = box(w, h, d, color, { roughness: 0.95 });
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  return mesh;
};

function crosswalk(x, z, ry = 0, length = 5.6) {
  const group = new THREE.Group();
  for (let i = 0; i < 5; i++) group.add(flat(0.8, length, 0xffffff, -2.6 + i * 1.3, 0, 0.17));
  group.position.set(x, 0, z);
  group.rotation.y = ry;
  return group;
}

/** Abrigo de ponto de ônibus: postes, teto curvo, vidro, banco e placa. */
function busStopModel(stop, level) {
  const group = new THREE.Group();
  const accent = 0x2e7d7b;
  const width = 4.6 + level * 0.9;
  // Piso tátil e plataforma.
  group.add(flat(width + 0.8, 2.2, 0xddd2ba, 0, 0, 0.14, 0.09));
  group.add(flat(width, 0.5, 0xf2b544, 0, 0.82, 0.2, 0.04));
  for (const side of [-1, 1]) {
    const post = cylinder(0.09, 0.09, 2.5, 0x37474f, 8);
    post.position.set(side * (width / 2 - 0.25), 1.25, -0.72);
    group.add(post);
    const postFront = cylinder(0.07, 0.07, 2.35, 0x37474f, 8);
    postFront.position.set(side * (width / 2 - 0.25), 1.18, 0.78);
    group.add(postFront);
  }
  const roof = roundedBox(width + 0.5, 0.18, 2.1, accent, 0.08);
  roof.position.set(0, 2.58, 0);
  roof.rotation.x = 0.07;
  group.add(roof);
  const roofBand = box(width + 0.5, 0.3, 0.1, 0xf2b544);
  roofBand.position.set(0, 2.42, 1.02);
  group.add(roofBand);
  // Vidro traseiro e lateral.
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.5, 1.5, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0x9fd4e8, transparent: true, opacity: 0.42, roughness: 0.15,
    }),
  );
  glass.position.set(0, 1.35, -0.72);
  group.add(glass);
  // Banco corrido.
  const bench = roundedBox(width - 1.1, 0.16, 0.55, 0x8a5a2b, 0.05);
  bench.position.set(0, 0.62, -0.42);
  group.add(bench);
  for (const side of [-1, 0, 1]) {
    const leg = box(0.14, 0.55, 0.45, 0x37474f);
    leg.position.set(side * (width / 2 - 0.9), 0.3, -0.42);
    group.add(leg);
  }
  // Placa do ponto com o nome curto.
  const sign = createSignPost({
    title: 'Ônibus', subtitle: stop.name.replace('Ponto ', ''), width: 2.9,
    accent: '#2e7d7b',
  });
  sign.position.set(width / 2 + 0.75, 0.1, 0.55);
  group.add(sign);
  if (level >= 2) {
    // Totem de horários + iluminação do abrigo.
    const totem = roundedBox(0.55, 1.6, 0.35, 0x2456a6, 0.08);
    totem.position.set(-width / 2 - 0.55, 0.8, 0.45);
    const screen = box(0.4, 0.6, 0.05, 0x9be7ff,
      { emissive: 0x53c7e8, emissiveIntensity: 0.55 });
    screen.position.set(-width / 2 - 0.55, 1.15, 0.65);
    group.add(totem, screen);
    group.add(at(createLamp(), width / 2 + 0.4, 0.1, -0.9));
  }
  if (level >= 3) {
    const planter = roundedBox(1.5, 0.55, 0.7, PALETTE.terracotta, 0.1);
    planter.position.set(-width / 2 - 0.6, 0.3, -0.7);
    const bush = sphere(0.55, 0x4caf7d, { flat: true });
    bush.position.set(-width / 2 - 0.6, 0.85, -0.7);
    group.add(planter, bush);
  }
  group.position.set(stop.x, 0.1, stop.z);
  group.rotation.y = stop.rotationY;
  return group;
}

/** Bicicleta detalhada (rodas, quadro, guidão, selim, cesta). */
export function createBicycle(color = 0xe94f64) {
  const group = new THREE.Group();
  const wheelGeo = new THREE.TorusGeometry(0.34, 0.045, 8, 20);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x2f353b, roughness: 0.9 });
  const wheels = [];
  for (const x of [-0.52, 0.52]) {
    const wheel = new THREE.Group();
    wheel.position.set(x, 0.36, 0);
    const tire = new THREE.Mesh(wheelGeo, wheelMat);
    tire.castShadow = true;
    wheel.add(tire);
    for (let i = 0; i < 3; i++) {
      const spoke = box(0.62, 0.035, 0.035, 0xd8dee2);
      spoke.rotation.z = (i / 3) * Math.PI;
      wheel.add(spoke);
    }
    mergeStaticGroup(wheel);
    group.add(wheel);
    wheels.push(wheel);
  }
  const tube = (x1, y1, x2, y2) => {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const mesh = cylinder(0.04, 0.04, len, color, 8);
    mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
    mesh.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;
    return mesh;
  };
  group.add(
    tube(-0.52, 0.36, -0.08, 0.92), tube(-0.08, 0.92, 0.42, 0.98),
    tube(0.42, 0.98, 0.52, 0.36), tube(-0.52, 0.36, 0.02, 0.42),
    tube(0.02, 0.42, 0.42, 0.98), tube(0.02, 0.42, -0.08, 0.92),
  );
  const seat = roundedBox(0.34, 0.09, 0.24, 0x5c3a22, 0.04);
  seat.position.set(-0.12, 0.98, 0);
  const handle = cylinder(0.035, 0.035, 0.52, 0x37474f, 8);
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0.46, 1.08, 0);
  const basket = roundedBox(0.36, 0.3, 0.42, 0xc9a06a, 0.04);
  basket.position.set(0.66, 0.82, 0);
  group.add(seat, handle, basket);
  mergeStaticGroup(group, new Set(wheels));
  group.userData.wheels = wheels;
  return group;
}

/** Motocicleta detalhada (rodas, tanque, banco, guidão, farol, escapamento). */
export function createMotorcycle(color = 0x3f7fbf) {
  const group = new THREE.Group();
  const wheelGeo = new THREE.TorusGeometry(0.36, 0.11, 9, 20);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x22282e, roughness: 0.95 });
  const wheels = [];
  for (const x of [-0.72, 0.72]) {
    const wheel = new THREE.Group();
    wheel.position.set(x, 0.4, 0);
    const tire = new THREE.Mesh(wheelGeo, wheelMat);
    tire.castShadow = true;
    const hub = cylinder(0.16, 0.16, 0.14, 0xd8dee2, 12);
    hub.rotation.x = Math.PI / 2;
    wheel.add(tire, hub);
    mergeStaticGroup(wheel);
    group.add(wheel);
    wheels.push(wheel);
  }
  const body = roundedBox(1.15, 0.42, 0.42, color, 0.16);
  body.position.set(-0.05, 0.72, 0);
  body.rotation.z = 0.06;
  const tank = sphere(0.34, color, { flat: true });
  tank.scale.set(1.5, 0.72, 0.78);
  tank.position.set(0.28, 0.92, 0);
  const seat = roundedBox(0.78, 0.16, 0.4, 0x2f353b, 0.07);
  seat.position.set(-0.42, 0.95, 0);
  const fork = cylinder(0.05, 0.05, 0.95, 0xd8dee2, 8);
  fork.position.set(0.66, 0.78, 0);
  fork.rotation.z = 0.42;
  const handle = cylinder(0.04, 0.04, 0.62, 0x37474f, 8);
  handle.rotation.x = Math.PI / 2;
  handle.position.set(0.48, 1.22, 0);
  const headlight = sphere(0.16, 0xfff3c4, { emissive: 0xf2b544, emissiveIntensity: 0.5 });
  headlight.position.set(0.82, 1.02, 0);
  const exhaust = cylinder(0.09, 0.11, 0.85, 0xb8c2cc, 10);
  exhaust.rotation.z = Math.PI / 2 - 0.08;
  exhaust.position.set(-0.55, 0.42, 0.24);
  const tail = box(0.1, 0.14, 0.3, 0xe94f64);
  tail.position.set(-0.92, 0.88, 0);
  group.add(body, tank, seat, fork, handle, headlight, exhaust, tail);
  mergeStaticGroup(group, new Set(wheels));
  group.userData.wheels = wheels;
  return group;
}

const seededRand = (seed) => {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

function makePerson(seed) {
  const rand = seededRand(seed);
  rand(); rand();
  const model = createVisitorVariant(rand);
  const lod = withFarLod(model);
  lod.group.visible = false;
  return { figure: lod.group, model, lod };
}

export function createMobilityLayer() {
  const group = new THREE.Group();
  const staticGroup = new THREE.Group();
  const dynamicGroup = new THREE.Group();
  group.add(staticGroup, dynamicGroup);
  let signature = '';
  let scenario = null;
  let farLod = false;
  let clock = 0;

  // ── Pool de passageiros (os mesmos visitantes low-poly do jogo) ────────
  const passengers = [];
  for (let i = 0; i < 20; i++) {
    const person = makePerson(91000 + i * 1317);
    dynamicGroup.add(person.figure);
    passengers.push({
      ...person, mode: 'hidden', t: 0, dur: 3, from: null, via: null, to: null,
      phase: i * 1.7,
    });
  }
  function spawnPassenger(from, to, via = null) {
    const p = passengers.find((entry) => entry.mode === 'hidden');
    if (!p) return false;
    p.mode = 'walking';
    p.t = 0;
    p.from = from; p.to = to; p.via = via;
    const dist = Math.hypot(to.x - from.x, to.z - from.z)
      + (via ? Math.hypot(via.x - from.x, via.z - from.z) : 0);
    p.dur = Math.max(1.6, dist / 2.6);
    p.figure.visible = !farLod;
    p.figure.position.set(from.x, 0.14, from.z);
    return true;
  }
  function updatePassengers(step) {
    for (const p of passengers) {
      if (p.mode === 'hidden') continue;
      p.t += step / p.dur;
      const k = Math.min(1, p.t);
      let x; let z;
      if (p.via && k < 0.45) {
        const u = k / 0.45;
        x = p.from.x + (p.via.x - p.from.x) * u;
        z = p.from.z + (p.via.z - p.from.z) * u;
      } else if (p.via) {
        const u = (k - 0.45) / 0.55;
        x = p.via.x + (p.to.x - p.via.x) * u;
        z = p.via.z + (p.to.z - p.via.z) * u;
      } else {
        x = p.from.x + (p.to.x - p.from.x) * k;
        z = p.from.z + (p.to.z - p.from.z) * k;
      }
      const dx = x - p.figure.position.x;
      const dz = z - p.figure.position.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.001) {
        p.figure.rotation.y = Math.atan2(dx, dz);
      }
      p.figure.position.set(x, 0.14, z);
      poseWalk(p.model, clock * 6.2 + p.phase, 0.95);
      if (k >= 1) {
        p.mode = 'hidden';
        p.figure.visible = false;
      }
    }
  }

  // ── Gente aguardando nos pontos ────────────────────────────────────────
  const waiting = [];
  for (let i = 0; i < 24; i++) {
    const person = makePerson(120000 + i * 977);
    dynamicGroup.add(person.figure);
    waiting.push({ ...person, stopId: null, slot: i, phase: i * 2.3 });
  }
  function syncWaiting() {
    let index = 0;
    for (const stop of scenario?.stops ?? []) {
      if (!stop.built) continue;
      const count = Math.min(5, Math.round(stop.waiting));
      for (let i = 0; i < count && index < waiting.length; i++, index++) {
        const person = waiting[index];
        const def = busStopById(stop.def.id);
        const spread = (i - (count - 1) / 2) * 0.95;
        const dirX = Math.cos(def.rotationY);
        const dirZ = -Math.sin(def.rotationY);
        const frontX = Math.sin(def.rotationY);
        const frontZ = Math.cos(def.rotationY);
        person.stopId = def.id;
        person.figure.visible = !farLod;
        person.figure.position.set(
          def.x + dirX * spread + frontX * (i % 2 ? 0.15 : 0.55),
          0.14,
          def.z + dirZ * spread + frontZ * (i % 2 ? 0.15 : 0.55),
        );
        person.figure.rotation.y = def.rotationY;
        if (i === 0 && count > 2) poseSit(person.model, clock + person.phase);
        else poseQueue(person.model, clock + person.phase);
      }
    }
    for (; index < waiting.length; index++) {
      waiting[index].stopId = null;
      waiting[index].figure.visible = false;
    }
  }

  // ── Ônibus das linhas (pool reutilizável) ──────────────────────────────
  const buses = [];
  function ensureBus(index, color, scale) {
    if (!buses[index]) {
      const model = createVehicleVariant('onibus', color);
      dynamicGroup.add(model);
      buses[index] = {
        model, color, scale, route: [], seg: 0, segT: 0, dwell: 0,
        lineId: null, stopsServed: 0, passengersExchanged: 0,
      };
    }
    const bus = buses[index];
    if (bus.color !== color) {
      dynamicGroup.remove(bus.model);
      bus.model = createVehicleVariant('onibus', color);
      dynamicGroup.add(bus.model);
      bus.color = color;
    }
    bus.model.scale.setScalar(scale);
    return bus;
  }
  const roadPointForStop = (stop) => {
    if (stop.z > 20) return { x: stop.x, z: 33.1, stopId: stop.id };
    if (stop.z > -60) return { x: stop.x, z: -43.8, stopId: stop.id };
    return { x: stop.x, z: -67.8, stopId: stop.id };
  };
  function routeForLine(line) {
    const stops = line.def.stops.map((id) => busStopById(id)).filter(Boolean);
    const points = stops.map(roadPointForStop);
    // Circuito: pontos da linha e volta pelo outro lado da rua principal.
    const route = [...points];
    const main = points.filter((p) => p.z > 20);
    if (main.length) {
      route.push({ x: 56, z: 33.1 }, { x: 58, z: 36.4 });
      for (const p of [...main].reverse()) route.push({ x: p.x, z: 36.4, stopId: p.stopId });
      route.push({ x: -58, z: 36.4 }, { x: -58, z: 33.1 });
    }
    return route;
  }
  function syncBuses() {
    let index = 0;
    for (const line of scenario?.lines ?? []) {
      if (!line.active) continue;
      const color = parseInt(line.def.color.replace('#', ''), 16);
      for (let i = 0; i < line.buses && index < 12; i++, index++) {
        const bus = ensureBus(index, color, line.size.scale);
        if (bus.lineId !== line.def.id) {
          bus.lineId = line.def.id;
          bus.route = routeForLine(line);
          bus.seg = (i * 2) % Math.max(1, bus.route.length);
          bus.segT = (i * 0.37) % 1;
          bus.dwell = 0;
        }
        bus.model.visible = true;
      }
    }
    for (; index < buses.length; index++) {
      buses[index].lineId = null;
      buses[index].model.visible = false;
    }
  }
  function updateBuses(step) {
    for (const bus of buses) {
      if (!bus.lineId || !bus.route.length) continue;
      if (bus.dwell > 0) {
        bus.dwell -= step;
        continue;
      }
      const from = bus.route[bus.seg % bus.route.length];
      const to = bus.route[(bus.seg + 1) % bus.route.length];
      const length = Math.max(1, Math.hypot(to.x - from.x, to.z - from.z));
      const speed = 8.5;
      bus.segT += (speed * step) / length;
      const k = Math.min(1, bus.segT);
      const x = from.x + (to.x - from.x) * k;
      const z = from.z + (to.z - from.z) * k;
      rollWheels(bus.model, bus.model.position.distanceTo(
        new THREE.Vector3(x, 0.14, z),
      ));
      bus.model.position.set(x, 0.14, z);
      bus.model.rotation.y = Math.atan2(-(to.z - from.z), to.x - from.x);
      if (k >= 1) {
        bus.seg = (bus.seg + 1) % bus.route.length;
        bus.segT = 0;
        if (to.stopId) {
          bus.dwell = 3.2;
          bus.stopsServed += 1;
          const stop = busStopById(to.stopId);
          if (stop && !farLod) {
            // Desembarque: passageiros descem e caminham à entrada.
            const door = { x: to.x + 1.6, z: to.z - 1.4 };
            const sidewalk = { x: stop.x, z: stop.z + (stop.z > 20 ? 0.6 : -0.6) };
            spawnPassenger(door, { x: 0, z: 26.5 },
              stop.z > 20 ? { x: stop.x * 0.4, z: 29.6 } : sidewalk);
            spawnPassenger(
              { x: door.x - 0.8, z: door.z }, sidewalk,
            );
            // Embarque: quem aguardava caminha até a porta e some no ônibus.
            spawnPassenger(sidewalk, door);
            bus.passengersExchanged += 3;
          }
        }
      }
    }
  }

  // ── Táxis e aplicativo (pool) ──────────────────────────────────────────
  const taxis = [];
  for (let i = 0; i < 6; i++) {
    const model = createVehicleVariant(i % 2 ? 'seda' : 'taxi',
      i % 2 ? [0xf4f1ea, 0x37474f, 0x8e6cc8][i % 3] : 0xf2b544);
    model.visible = false;
    dynamicGroup.add(model);
    taxis.push({
      model, phase: 'hidden', t: i * 0.23, wait: 0, trips: 0, app: i % 2 === 1,
    });
  }
  function updateTaxis(step) {
    const taxiLevel = scenario?.tracks?.find((t) => t.def.id === 'taxi')?.level ?? 0;
    const appLevel = scenario?.tracks?.find((t) => t.def.id === 'aplicativo')?.level ?? 0;
    const activeCount = Math.min(6,
      (taxiLevel > 0 ? 2 + taxiLevel : 0) + (appLevel > 0 ? 1 + appLevel : 0));
    taxis.forEach((taxi, i) => {
      if (i >= activeCount) {
        taxi.phase = 'hidden';
        taxi.model.visible = false;
        return;
      }
      taxi.model.visible = true;
      // Ciclo: chega pela rua → para na área de embarque → sai para leste.
      taxi.t += step / 26;
      const cycle = taxi.t % 1;
      let x; let z = 33.6;
      if (cycle < 0.42) {
        const u = cycle / 0.42;
        x = -52 + u * 58; // até x=6 (área de embarque)
        z = 33.6 + Math.sin(u * Math.PI) * -0.7;
      } else if (cycle < 0.58) {
        x = 6 + (i % 3) * 4.4;
        z = 32.7;
        if (taxi.phase !== 'boarding') {
          taxi.phase = 'boarding';
          taxi.trips += 1;
          if (!farLod) {
            spawnPassenger({ x: x + 1.2, z: 31.4 }, { x: 0.8, z: 26.5 },
              { x: 3.4, z: 29.6 });
            spawnPassenger({ x: 2.2, z: 28.6 }, { x: x - 1.1, z: 31.4 });
          }
        }
      } else {
        taxi.phase = 'leaving';
        const u = (cycle - 0.58) / 0.42;
        x = 6 + (i % 3) * 4.4 + u * 48;
        z = 32.7 + u * 2.4;
      }
      rollWheels(taxi.model, Math.abs(x - taxi.model.position.x));
      taxi.model.position.set(x, 0.14, z);
      taxi.model.rotation.y = 0;
    });
  }

  // ── Bicicletas e motos circulando ──────────────────────────────────────
  const riders = [];
  for (let i = 0; i < 5; i++) {
    const bike = createBicycle([0xe94f64, 0x3f7fbf, 0x4caf7d, 0xf2b544, 0x8e6cc8][i]);
    const person = makePerson(150000 + i * 733);
    person.figure.visible = true;
    person.figure.position.set(-0.05, 0.62, 0);
    person.figure.scale.setScalar(0.92);
    bike.add(person.figure);
    bike.visible = false;
    dynamicGroup.add(bike);
    riders.push({ bike, person, x: -44 + i * 19, dir: i % 2 ? -1 : 1, speed: 4.6 + i * 0.4 });
  }
  const motoRiders = [];
  for (let i = 0; i < 4; i++) {
    const moto = createMotorcycle([0xe94f64, 0x37474f, 0x3f7fbf, 0xf2785c][i]);
    const person = makePerson(170000 + i * 911);
    person.figure.visible = true;
    person.figure.position.set(-0.25, 0.78, 0);
    moto.add(person.figure);
    moto.visible = false;
    dynamicGroup.add(moto);
    motoRiders.push({ moto, person, x: -38 + i * 24, dir: i % 2 ? -1 : 1, speed: 9 + i });
  }
  function updateRiders(step) {
    const bikeLevel = scenario?.tracks?.find((t) => t.def.id === 'bicicletario')?.level ?? 0;
    const motoLevel = scenario?.tracks?.find((t) => t.def.id === 'motos')?.level ?? 0;
    const bikePerMin = scenario?.modePerMin?.bicicleta ?? 0;
    const motoPerMin = scenario?.modePerMin?.moto ?? 0;
    riders.forEach((rider, i) => {
      const active = i < Math.min(5, 1 + bikeLevel + Math.floor(bikePerMin / 2));
      rider.bike.visible = active && !farLod;
      if (!active) return;
      rider.x += rider.dir * rider.speed * step;
      if (rider.x > 54) rider.x = -54;
      if (rider.x < -54) rider.x = 54;
      rider.bike.position.set(rider.x, 0.14, rider.dir > 0 ? 30.9 : 29.9);
      rider.bike.rotation.y = rider.dir > 0 ? 0 : Math.PI;
      poseSit(rider.person.model, clock * 3 + i);
      for (const wheel of rider.bike.userData.wheels) {
        wheel.rotation.z -= rider.dir * rider.speed * step / 0.34;
      }
    });
    motoRiders.forEach((rider, i) => {
      const active = i < Math.min(4, 1 + motoLevel + Math.floor(motoPerMin / 3));
      rider.moto.visible = active;
      if (!active) return;
      rider.x += rider.dir * rider.speed * step;
      if (rider.x > 58) rider.x = -58;
      if (rider.x < -58) rider.x = 58;
      rider.moto.position.set(rider.x, 0.14, rider.dir > 0 ? 33.9 : 35.6);
      rider.moto.rotation.y = rider.dir > 0 ? 0 : Math.PI;
      poseSit(rider.person.model, clock * 2 + i);
      for (const wheel of rider.moto.userData.wheels) {
        wheel.rotation.z -= rider.dir * rider.speed * step / 0.36;
      }
    });
  }

  // ── Infraestrutura estática ────────────────────────────────────────────
  function rebuildStatic() {
    while (staticGroup.children.length) {
      const child = staticGroup.children.pop();
      child.traverse((obj) => obj.geometry?.dispose?.());
    }
    if (!scenario) return;
    const track = (id) => scenario.tracks.find((t) => t.def.id === id)?.level ?? 0;
    // Pontos de ônibus construídos + baia pintada na rua.
    for (const stop of scenario.stops) {
      if (!stop.built) continue;
      staticGroup.add(busStopModel(stop.def, stop.level));
      if (stop.def.z > 20) {
        staticGroup.add(flat(11, 2.3, 0x2e7d7b, stop.def.x, 33.1, 0.145, 0.04));
        for (let i = 0; i < 4; i++) {
          staticGroup.add(flat(1.5, 0.24, 0xffffff, stop.def.x - 4 + i * 2.7, 33.1, 0.175));
        }
      }
    }
    // Área exclusiva de táxi/aplicativo junto ao embarque.
    if (track('taxi') > 0 || track('aplicativo') > 0) {
      staticGroup.add(flat(15, 2.7, 0xf2b544, 9.5, 32.7, 0.15, 0.045));
      for (let i = 0; i < 3; i++) {
        staticGroup.add(flat(4.2, 0.22, 0x2f353b, 5.4 + i * 4.4, 31.55, 0.18));
      }
      const sign = createSignPost({
        title: track('aplicativo') > 0 ? 'Táxi e app' : 'Táxi',
        subtitle: 'embarque exclusivo', width: 3.8, accent: '#b97e10',
      });
      sign.position.set(15.5, 0.1, 29.3);
      staticGroup.add(sign);
      if (track('taxi') >= 2) {
        const shelter = busStopModel(
          { id: 'taxi', name: 'Ponto Táxi', x: 12.5, z: 29.4, rotationY: 0 }, 1,
        );
        staticGroup.add(shelter);
      }
    }
    // Bicicletários com bicicletas estacionadas.
    if (track('bicicletario') > 0) {
      const spots = [[-6.5, 28.7], [7.5, 28.7], [-24, 29.5], [24, 29.5]]
        .slice(0, 1 + track('bicicletario'));
      for (const [x, z] of spots) {
        staticGroup.add(flat(4.6, 1.7, 0x9fd4b8, x, z, 0.15, 0.05));
        for (let i = 0; i < 4; i++) {
          const rack = cylinder(0.045, 0.045, 0.85, 0x37474f, 8);
          rack.position.set(x - 1.6 + i * 1.05, 0.55, z);
          rack.rotation.z = 0.0;
          staticGroup.add(rack);
          if (i < 3) {
            const bike = createBicycle([0xe94f64, 0x3f7fbf, 0x4caf7d][i]);
            bike.position.set(x - 1.6 + i * 1.05, 0.16, z + 0.28);
            bike.rotation.y = Math.PI / 2;
            staticGroup.add(bike);
          }
        }
        const sign = createSignPost({
          title: 'Bicicletário', subtitle: 'estacione aqui', width: 3,
          accent: '#2e7d4f',
        });
        sign.position.set(x + 2.9, 0.1, z - 0.4);
        staticGroup.add(sign);
      }
    }
    // Bolsão de motos demarcado.
    if (track('motos') > 0) {
      staticGroup.add(flat(9, 3, 0x4a5560, -19, 32.4, 0.15, 0.05));
      for (let i = 0; i < 5; i++) {
        staticGroup.add(flat(0.2, 2.6, 0xffffff, -22.6 + i * 1.8, 32.4, 0.18));
        if (i < 2 + track('motos')) {
          const moto = createMotorcycle([0xe94f64, 0x37474f, 0x3f7fbf, 0xf2785c, 0x4caf7d][i]);
          moto.position.set(-21.7 + i * 1.8, 0.16, 32.4);
          moto.rotation.y = Math.PI / 2;
          staticGroup.add(moto);
        }
      }
      const sign = createSignPost({
        title: 'Motos', subtitle: 'área exclusiva', width: 3, accent: '#c0392b',
      });
      sign.position.set(-24.8, 0.1, 29.3);
      staticGroup.add(sign);
    }
    // Calçadas largas, rampas, piso tátil e faixas de pedestres.
    if (track('calcadas') > 0) {
      staticGroup.add(flat(72, 1.1, 0xe8dcc0, 0, 28.35, 0.15, 0.07));
      staticGroup.add(flat(72, 0.4, 0xf2b544, 0, 30.95, 0.17, 0.04));
      for (const x of [-13, 0, 16]) {
        staticGroup.add(crosswalk(x, 34.4));
        const ramp = box(2.6, 0.16, 1.2, 0xcfd8dc);
        ramp.position.set(x, 0.14, 31.15);
        ramp.rotation.x = 0.16;
        staticGroup.add(ramp);
      }
      if (track('calcadas') >= 2) {
        for (const x of [-30, -20, 20, 30]) staticGroup.add(at(createLamp(), x, 0.1, 28.6));
      }
    }
    // Vias: faixa adicional, faixa exclusiva de ônibus, sinalização.
    if (track('vias') > 0) {
      staticGroup.add(flat(118, 1.9, 0x4e565e, 0, 38.3, 0.13, 0.1));
      for (let x = -56; x <= 56; x += 4) {
        staticGroup.add(flat(2, 0.26, 0xffffff, x, 37.45, 0.19));
      }
    }
    if (track('faixa-onibus') > 0) {
      staticGroup.add(flat(118, 2.1, 0x245f5d, 0, 33.1, 0.145, 0.04));
      for (let x = -54; x <= 54; x += 9) {
        staticGroup.add(flat(3.2, 0.5, 0xffffff, x, 33.1, 0.175));
      }
      const sign = createSignPost({
        title: 'Faixa de ônibus', subtitle: 'prioridade ao transporte',
        width: 4.2, accent: '#245f5d',
      });
      sign.position.set(-30, 0.1, 29.3);
      staticGroup.add(sign);
    }
    if (track('sinalizacao') > 0) {
      for (const x of [-26, 26]) {
        const pole = cylinder(0.09, 0.09, 3.4, 0x37474f, 8);
        pole.position.set(x, 1.7, 31.3);
        const headBox = roundedBox(0.5, 1.25, 0.5, 0x2f353b, 0.1);
        headBox.position.set(x, 3.35, 31.3);
        staticGroup.add(pole, headBox);
        [0xe94f64, 0xf2b544, 0x4caf7d].forEach((color, i) => {
          const light = sphere(0.16, color, {
            emissive: color, emissiveIntensity: i === 2 ? 0.9 : 0.25,
          });
          light.position.set(x, 3.72 - i * 0.38, 31.02);
          staticGroup.add(light);
        });
      }
    }
    // Nova entrada leste com saída independente + placas.
    if (track('nova-entrada') > 0) {
      staticGroup.add(flat(16, 5.4, 0x4e565e, 48, 30.2, 0.13, 0.1));
      for (let i = 0; i < 4; i++) {
        staticGroup.add(flat(0.26, 1.8, 0xffffff, 48, 28.4 + i * 1.3, 0.18));
      }
      const signIn = createSignPost({
        title: 'Nova entrada', subtitle: 'veículos', width: 4, accent: '#2456a6',
      });
      signIn.position.set(42, 0.1, 27.6);
      const signOut = createSignPost({
        title: 'Saída', subtitle: 'independente', width: 4, accent: '#2456a6',
      });
      signOut.position.set(54, 0.1, 27.6);
      staticGroup.add(signIn, signOut);
    }
    // Rotatória da entrada.
    if (track('rotatoria') > 0) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(4.6, 1.5, 8, 36),
        new THREE.MeshStandardMaterial({ color: 0x4e565e, roughness: 0.95 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.scale.z = 0.08;
      ring.position.set(0, 0.16, 39.5);
      ring.castShadow = false;
      const island = cylinder(3.2, 3.4, 0.35, 0x6fba57, 28);
      island.position.set(0, 0.24, 39.5);
      const monument = sphere(0.85, 0xf2b544, { flat: true });
      monument.position.set(0, 1.25, 39.5);
      const trunk = cylinder(0.14, 0.2, 0.9, 0x7a4a2b, 8);
      trunk.position.set(0, 0.7, 39.5);
      staticGroup.add(ring, island, monument, trunk);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        staticGroup.add(flat(1.1, 0.3, 0xffffff,
          Math.cos(a) * 4.6, 39.5 + Math.sin(a) * 4.6, 0.2));
      }
    }
    mergeStaticGroup(staticGroup);
  }

  function setScenario(next) {
    scenario = next;
    const nextSignature = JSON.stringify({
      stops: next?.stops?.map((s) => [s.def.id, s.level]),
      tracks: next?.tracks?.map((t) => [t.def.id, t.level]),
      lines: next?.lines?.map((l) => [l.def.id, l.active, l.buses, l.size.id]),
    });
    if (nextSignature !== signature) {
      signature = nextSignature;
      rebuildStatic();
      syncBuses();
    }
    syncWaiting();
  }

  let lastNow = null;
  function update(_t, dt) {
    const now = performance.now() / 1000;
    let step = lastNow === null ? dt : now - lastNow;
    lastNow = now;
    if (!Number.isFinite(step) || step <= 0) return;
    step = Math.min(step, 0.5);
    clock += step;
    updateBuses(step);
    updateTaxis(step);
    updateRiders(step);
    updatePassengers(step);
    // Aguardando respira/olha o ônibus (pose barata, sem remontar).
    if (!farLod) {
      for (const person of waiting) {
        if (!person.stopId) continue;
        poseQueue(person.model, clock + person.phase);
      }
    }
  }

  function state() {
    return {
      stopsBuilt: scenario?.stops?.filter((s) => s.built).length ?? 0,
      busesCirculating: buses.filter((b) => b.lineId).length,
      busStopsServed: buses.reduce((sum, b) => sum + b.stopsServed, 0),
      passengersExchanged: buses.reduce((sum, b) => sum + b.passengersExchanged, 0),
      waitingVisible: waiting.filter((p) => p.stopId).length,
      passengersWalking: passengers.filter((p) => p.mode !== 'hidden').length,
      taxisActive: taxis.filter((t) => t.phase !== 'hidden').length,
      taxiTrips: taxis.reduce((sum, t) => sum + t.trips, 0),
      bikesVisible: riders.filter((r) => r.bike.visible).length,
      motosVisible: motoRiders.filter((r) => r.moto.visible).length,
      busPositions: buses.filter((b) => b.lineId).map((b) => ({
        lineId: b.lineId,
        x: Math.round(b.model.position.x * 10) / 10,
        z: Math.round(b.model.position.z * 10) / 10,
        dwell: b.dwell > 0,
      })),
    };
  }

  /** Áreas tocáveis: pontos construídos e áreas de embarque/alternativos. */
  function hitMeshes() {
    if (!scenario) return [];
    const hits = [];
    const addHit = (x, z, w, d, id) => {
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(w, 3, d),
        new THREE.MeshBasicMaterial({
          transparent: true, opacity: 0, depthWrite: false, colorWrite: false,
        }),
      );
      hit.position.set(x, 1.5, z);
      hit.userData.mobilityId = id;
      hits.push(hit);
    };
    for (const stop of scenario.stops) {
      if (stop.built) addHit(stop.def.x, stop.def.z, 7, 4, stop.def.id);
    }
    const track = (id) => scenario.tracks.find((t) => t.def.id === id)?.level ?? 0;
    if (track('taxi') > 0 || track('aplicativo') > 0) addHit(9.5, 31.5, 16, 5, 'taxi');
    if (track('bicicletario') > 0) addHit(-6.5, 28.7, 7, 3.5, 'bicicletario');
    if (track('motos') > 0) addHit(-19, 32.4, 10, 4, 'motos');
    return hits;
  }

  return {
    group,
    hitMeshes,
    setScenario,
    update,
    state,
    setPerformanceProfile(far = false) {
      farLod = Boolean(far);
      for (const person of [...waiting, ...passengers]) {
        person.lod.setFar(farLod);
        if (farLod) person.figure.visible = false;
      }
      syncWaiting();
    },
    get farLod() { return farLod; },
  };
}
