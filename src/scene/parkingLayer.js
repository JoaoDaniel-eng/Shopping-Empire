// ─────────────────────────────────────────────────────────────────────────────
// Camada visual do estacionamento e da infraestrutura urbana (Etapa 12).
//
// Desenha as áreas funcionais sobre as faixas que já existiam no mapa:
// asfalto com vagas individuais demarcadas, via de circulação com setas e
// lombadas, placas de estacionamento/entrada/saída, calçadas e faixas de
// pedestres ligando ao caminho comercial, área de embarque/desembarque,
// lixeiras, jardins junto às vias e iluminação. As trilhas de melhoria
// evoluem o visual (pavimentação, postes/placas, cancelas, totem de
// cobrança) e a próxima expansão de vagas aparece como contorno tracejado
// de "futura expansão" — sem ocupar lote de loja nem decoração do jogador.
// Elementos fixos de infraestrutura não são decoração e não contam na
// beleza (Etapa 11 intacta).
//
// Geometria estática fundida por material a cada mudança de cenário; os
// veículos (parkingVehicles.js) são a parte dinâmica.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { PARKING_AREAS } from '../data/parkingConfig.js';
import {
  PALETTE, at, box, cylinder, roundedBox, sphere,
} from './materials.js';
import {
  createBush, createFlowerBed, createLamp, createPlanter, createSignPost,
} from './props.js';
import { mergeStaticGroup } from './mergeStatic.js';
import { createParkingVehicles } from './parkingVehicles.js';

const ASPHALT_BY_PAVING = [0x5a6068, 0x4e565e, 0x454e57, 0x3b434d];
const LINE_BY_PAVING = [0xf7e8b0, 0xffffff, 0xffffff, 0x9be7ff];

function flatBox(w, d, color, x, z, y = 0.16, h = 0.045) {
  const mesh = box(w, h, d, color, { roughness: 0.95 });
  mesh.position.set(x, y, z);
  mesh.castShadow = false;
  return mesh;
}

/** Seta de circulação pintada na via (aponta para +x antes da rotação). */
function laneArrow(x, z, ry, color = 0xffffff) {
  const group = new THREE.Group();
  group.add(flatBox(1.7, 0.42, color, -0.35, 0));
  const head = new THREE.Mesh(
    new THREE.ConeGeometry(0.72, 1.15, 4),
    new THREE.MeshStandardMaterial({ color, roughness: 0.95 }),
  );
  head.rotation.set(Math.PI / 2, 0, -Math.PI / 2);
  head.scale.set(1, 1, 0.08);
  head.position.set(0.95, 0.16, 0);
  head.castShadow = false;
  group.add(head);
  group.position.set(x, 0, z);
  group.rotation.y = ry;
  return group;
}

/** Lombada listrada atravessando a via. */
function speedBump(x, z, ry) {
  const group = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const stripe = roundedBox(0.62, 0.2, 2.1, i % 2 ? 0x2f353b : 0xf2b544, 0.08);
    stripe.position.set(0, 0.2, -1.05 + i * 0.525);
    stripe.scale.z = 0.24;
    group.add(stripe);
  }
  group.position.set(x, 0, z);
  group.rotation.y = ry;
  return group;
}

/** Faixa de pedestres (listras) centrada em (x, z), atravessando o eixo. */
function crosswalk(x, z, ry, length = 3.4) {
  const group = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    group.add(flatBox(0.55, length, 0xffffff, -1.35 + i * 0.9, 0, 0.17));
  }
  group.position.set(x, 0, z);
  group.rotation.y = ry;
  return group;
}

/** Lixeira urbana fixa (infraestrutura, não decoração do jogador). */
function streetBin(x, z) {
  const group = new THREE.Group();
  const body = cylinder(0.34, 0.28, 0.85, 0x2e7d7b, 14);
  body.position.y = 0.45;
  const rim = cylinder(0.38, 0.38, 0.12, 0x245f5d, 14);
  rim.position.y = 0.92;
  group.add(body, rim);
  group.position.set(x, 0.1, z);
  return group;
}

/** Cancela de acesso (trilha de fluxo): poste + braço listrado levantado. */
function barrierGate(x, z, ry) {
  const group = new THREE.Group();
  const post = roundedBox(0.55, 1.15, 0.55, PALETTE.cream, 0.1);
  post.position.y = 0.58;
  const light = sphere(0.14, 0x7cc464, { emissive: 0x4caf7d, emissiveIntensity: 0.7 });
  light.position.y = 1.28;
  group.add(post, light);
  const arm = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const seg = box(0.85, 0.16, 0.16, i % 2 ? 0xffffff : 0xe94f64);
    seg.position.x = 0.45 + i * 0.85;
    arm.add(seg);
  }
  arm.position.y = 1.05;
  arm.rotation.z = 0.62; // levantada: fluxo liberado
  group.add(arm);
  group.position.set(x, 0.1, z);
  group.rotation.y = ry;
  return group;
}

/** Totem de cobrança (trilha de cobrança eficiente). */
function paymentTotem(x, z, ry) {
  const group = new THREE.Group();
  const body = roundedBox(0.7, 1.7, 0.45, 0x2456a6, 0.1, { roughness: 0.4 });
  body.position.y = 0.85;
  const screen = box(0.5, 0.55, 0.06, 0x9be7ff,
    { emissive: 0x53c7e8, emissiveIntensity: 0.5 });
  screen.position.set(0, 1.18, 0.26);
  const slot = box(0.36, 0.08, 0.06, 0x2f353b);
  slot.position.set(0, 0.78, 0.26);
  group.add(body, screen, slot);
  group.position.set(x, 0.1, z);
  group.rotation.y = ry;
  return group;
}

export function createParkingLayer() {
  const group = new THREE.Group();
  const staticGroup = new THREE.Group();
  group.add(staticGroup);
  const vehicles = createParkingVehicles();
  group.add(vehicles.group);

  // Indicador de lotação junto à placa principal (verde/amarelo/vermelho).
  const indicator = new THREE.Group();
  const indicatorPole = cylinder(0.09, 0.11, 2.6, 0x37474f, 10);
  indicatorPole.position.y = 1.3;
  const indicatorLamp = sphere(0.34, 0x7cc464,
    { emissive: 0x4caf7d, emissiveIntensity: 0.8 });
  indicatorLamp.position.y = 2.85;
  indicator.add(indicatorPole, indicatorLamp);
  indicator.position.set(-33.2, 0.1, 29.2);
  group.add(indicator);

  let hitMeshes = [];
  let scenario = null;
  let signature = '';
  let occupancyStatus = 'folgado';

  function buildLayer({ unlockedIds, tracks, priceLabel }) {
    while (staticGroup.children.length) {
      const child = staticGroup.children.pop();
      staticGroup.remove(child);
      child.traverse((obj) => { obj.geometry?.dispose?.(); });
    }
    hitMeshes = [];
    const unlocked = new Set(unlockedIds);
    const vagas = tracks.vagas ?? 0;
    const paving = tracks.pavimentacao ?? 0;
    const lighting = tracks.iluminacao ?? 0;
    const flow = tracks.fluxo ?? 0;
    const charging = tracks.cobranca ?? 0;
    const asphalt = ASPHALT_BY_PAVING[Math.min(3, paving)];
    const lineColor = LINE_BY_PAVING[Math.min(3, paving)];

    for (const area of PARKING_AREAS) {
      const isUnlocked = area.sectorId === 'praca-inicial'
        || unlocked.has(area.sectorId);
      if (!isUnlocked) continue;
      const activeSlots = area.slots.filter((s) => s.level <= vagas);
      if (!activeSlots.length && area.id !== 'principal-sul') continue;

      // Asfalto dos trechos liberados + meio-fio na pavimentação avançada.
      for (const segment of area.segments) {
        if (segment.level > vagas) continue;
        const slab = box(segment.w, 0.13, segment.d, asphalt, { roughness: 1 });
        slab.position.set(segment.x, 0.1, segment.z);
        slab.castShadow = false;
        staticGroup.add(slab);
        if (paving >= 2) {
          const curbColor = paving >= 3 ? PALETTE.teal : 0xd8cfb8;
          const hw = segment.w / 2;
          const hd = segment.d / 2;
          staticGroup.add(flatBox(segment.w, 0.22, curbColor, segment.x, segment.z - hd, 0.19, 0.1));
          staticGroup.add(flatBox(segment.w, 0.22, curbColor, segment.x, segment.z + hd, 0.19, 0.1));
          staticGroup.add(flatBox(0.22, segment.d, curbColor, segment.x - hw, segment.z, 0.19, 0.1));
          staticGroup.add(flatBox(0.22, segment.d, curbColor, segment.x + hw, segment.z, 0.19, 0.1));
        }
      }

      // Demarcação individual de cada vaga.
      for (const slot of activeSlots) {
        if (area.axis === 'x') {
          staticGroup.add(flatBox(0.22, 2.5, lineColor, slot.x - 1.7, slot.z));
          staticGroup.add(flatBox(0.22, 2.5, lineColor, slot.x + 1.7, slot.z));
          const backZ = area.perpendicular ? slot.z + 1.3 : slot.z - 1.3;
          staticGroup.add(flatBox(3.4, 0.22, lineColor, slot.x, backZ));
          if (paving >= 3) {
            staticGroup.add(flatBox(0.5, 0.5, PALETTE.teal, slot.x, slot.z, 0.165));
          }
        } else {
          staticGroup.add(flatBox(2.5, 0.22, lineColor, slot.x, slot.z - 1.7));
          staticGroup.add(flatBox(2.5, 0.22, lineColor, slot.x, slot.z + 1.7));
          const backX = slot.x + (slot.x < 0 ? -1.3 : 1.3);
          staticGroup.add(flatBox(0.22, 3.4, lineColor, backX, slot.z));
          if (paving >= 3) {
            staticGroup.add(flatBox(0.5, 0.5, PALETTE.teal, slot.x, slot.z, 0.165));
          }
        }
      }

      // Contorno da próxima expansão (futura fileira) nas áreas abertas.
      for (const segment of area.segments) {
        if (segment.level !== vagas + 1) continue;
        const frameColor = 0x2e7d7b;
        const hw = segment.w / 2;
        const hd = segment.d / 2;
        const dash = 1.1;
        for (let x = -hw; x < hw; x += dash * 2) {
          staticGroup.add(flatBox(dash, 0.18, frameColor, segment.x + x + dash / 2, segment.z - hd, 0.13));
          staticGroup.add(flatBox(dash, 0.18, frameColor, segment.x + x + dash / 2, segment.z + hd, 0.13));
        }
        for (let z = -hd; z < hd; z += dash * 2) {
          staticGroup.add(flatBox(0.18, dash, frameColor, segment.x - hw, segment.z + z + dash / 2, 0.13));
          staticGroup.add(flatBox(0.18, dash, frameColor, segment.x + hw, segment.z + z + dash / 2, 0.13));
        }
      }

      if (!activeSlots.length) continue;

      // Acesso/saída asfaltados ligando a via da área ao entorno (o carro
      // nunca circula sobre a grama): trecho da via entre a ponta de
      // entrada/saída e a primeira/última vaga. Na principal, a rua já é
      // a via; no bolsão sul, o acesso cruza a rua.
      if (area.group !== 'principal') {
        const spanLo = Math.min(...activeSlots.map((slot) => slot.along));
        const spanHi = Math.max(...activeSlots.map((slot) => slot.along));
        const stretches = [
          [Math.min(area.entryAlong, spanLo), Math.max(area.entryAlong, spanLo)],
          [Math.min(area.exitAlong, spanHi), Math.max(area.exitAlong, spanHi)],
        ];
        for (const [from, to] of stretches) {
          if (to - from < 0.5) continue;
          const length = to - from;
          const center = (from + to) / 2;
          const stub = area.axis === 'x'
            ? box(length, 0.12, 2.7, asphalt, { roughness: 1 })
            : box(2.7, 0.12, length, asphalt, { roughness: 1 });
          stub.position.set(
            area.axis === 'x' ? center : area.laneCoord, 0.09,
            area.axis === 'x' ? area.laneCoord : center,
          );
          stub.castShadow = false;
          staticGroup.add(stub);
        }
      }

      // Placa da área com preço atual + placas de entrada/saída.
      const sign = createSignPost({
        title: 'Estacionamento',
        subtitle: priceLabel === 'Grátis' ? 'grátis' : `${priceLabel} por permanência`,
        width: 4.4, accent: '#2456a6',
      });
      sign.position.set(area.signAt.x, 0.1, area.signAt.z);
      sign.rotation.y = area.signAt.ry;
      staticGroup.add(sign);

      const dir = Math.sign(area.exitAlong - area.entryAlong) || 1;
      const alongPoint = (along, coord) => (area.axis === 'x'
        ? [along, coord] : [coord, along]);
      const headingRy = area.axis === 'x'
        ? (dir > 0 ? 0 : Math.PI)
        : (dir > 0 ? -Math.PI / 2 : Math.PI / 2);

      // Setas de circulação na via (mais com sinalização/fluxo melhores).
      const arrowCount = 2 + lighting + flow;
      const spanStart = Math.min(...activeSlots.map((s) => s.along));
      const spanEnd = Math.max(...activeSlots.map((s) => s.along));
      for (let i = 0; i < arrowCount; i++) {
        const along = spanStart + (spanEnd - spanStart)
          * ((i + 0.5) / arrowCount);
        const [ax, az] = alongPoint(along, area.laneCoord);
        staticGroup.add(laneArrow(ax, az, headingRy,
          lighting >= 2 ? 0xf7e8b0 : 0xffffff));
      }
      // Lombada perto da entrada da área.
      const [bx, bz] = alongPoint(
        area.entryAlong + dir * (area.group === 'principal' ? 14 : 5),
        area.laneCoord,
      );
      if (area.id !== 'principal-leste') {
        staticGroup.add(speedBump(bx, bz, area.axis === 'x' ? 0 : Math.PI / 2));
      }
      // Faixa de pedestres ligando estacionamento → caminho comercial,
      // fora das vagas: na principal, no vão entre as duas fileiras;
      // nos setores, antes da primeira vaga da fileira.
      if (area.id === 'principal-oeste' || area.id === 'principal-leste') {
        staticGroup.add(crosswalk(
          area.id === 'principal-oeste' ? -9.6 : 9.6, 31.9, 0, 3.4,
        ));
      } else if (area.id !== 'principal-sul') {
        const [cx, cz] = alongPoint(
          spanStart - dir * 3.2, (area.bayCoord + area.laneCoord) / 2,
        );
        staticGroup.add(crosswalk(cx, cz, area.axis === 'x' ? 0 : Math.PI / 2, 3.2));
      }

      // Iluminação das vias (trilha): postes ao longo da fileira.
      if (lighting > 0) {
        const lampCount = lighting === 1 ? 2 : lighting === 2 ? 4 : 6;
        const lampCoord = area.axis === 'x'
          ? area.bayCoord - 2.1
          : area.bayCoord + (area.bayCoord < 0 ? 2.1 : -2.1);
        for (let i = 0; i < lampCount; i++) {
          const along = spanStart + (spanEnd - spanStart)
            * ((i + 0.5) / lampCount);
          const [lx, lz] = area.axis === 'x'
            ? [along, area.perpendicular ? area.bayCoord + 2.2 : lampCoord]
            : [lampCoord, along];
          staticGroup.add(at(createLamp(), lx, 0.1, lz));
        }
      }
      // Cancela na entrada (fluxo ≥ 2) e totem de cobrança (cobrança ≥ 1).
      if (flow >= 2 && area.id !== 'principal-leste') {
        const [gx, gz] = alongPoint(
          area.entryAlong + dir * (area.group === 'principal' ? 10 : 3),
          area.laneCoord + (area.axis === 'x' ? 1.6 : 0),
        );
        staticGroup.add(barrierGate(
          area.axis === 'x' ? gx : area.laneCoord + (area.bayCoord < 0 ? 1.6 : -1.6),
          gz, headingRy,
        ));
      }
      if (charging >= 1 && (area.group === 'principal' || charging >= 2)) {
        staticGroup.add(paymentTotem(
          area.signAt.x + 2.6, area.signAt.z, area.signAt.ry,
        ));
      }

      // Área tocável da área (abre o painel de infraestrutura).
      const xs = area.segments.filter((s) => s.level <= vagas)
        .flatMap((s) => [s.x - s.w / 2, s.x + s.w / 2]);
      const zs = area.segments.filter((s) => s.level <= vagas)
        .flatMap((s) => [s.z - s.d / 2, s.z + s.d / 2]);
      const hit = new THREE.Mesh(
        new THREE.BoxGeometry(
          Math.max(...xs) - Math.min(...xs), 2.4,
          Math.max(...zs) - Math.min(...zs),
        ),
        new THREE.MeshBasicMaterial({
          transparent: true, opacity: 0, depthWrite: false, colorWrite: false,
        }),
      );
      hit.position.set(
        (Math.max(...xs) + Math.min(...xs)) / 2, 1.2,
        (Math.max(...zs) + Math.min(...zs)) / 2,
      );
      hit.userData.parkingAreaId = area.id;
      hitMeshes.push(hit);
      group.add(hit);
    }

    // Infraestrutura urbana fixa junto à entrada principal: embarque/
    // desembarque, lixeiras, jardins junto à via e placas de acesso.
    const dropoff = flatBox(15, 2.6, 0x2e7d7b, 0, 32.6, 0.145, 0.05);
    staticGroup.add(dropoff);
    for (let x = -6.5; x <= 6.5; x += 2.6) {
      staticGroup.add(flatBox(1.4, 0.22, 0xffffff, x, 32.6, 0.18));
    }
    const dropoffSign = createSignPost({
      title: 'Embarque', subtitle: 'e desembarque', width: 3.6, accent: '#2e7d7b',
    });
    dropoffSign.position.set(9.2, 0.1, 29.3);
    staticGroup.add(dropoffSign);
    const entrySign = createSignPost({
      title: 'Entrada', subtitle: 'estacionamento', width: 3.8, accent: '#2456a6',
    });
    entrySign.position.set(-41.5, 0.1, 29.3);
    staticGroup.add(entrySign);
    const exitSign = createSignPost({
      title: 'Saída', subtitle: 'estacionamento', width: 3.8, accent: '#2456a6',
    });
    exitSign.position.set(41.5, 0.1, 29.3);
    staticGroup.add(exitSign);
    for (const x of [-16, -5.5, 5.5, 16]) staticGroup.add(streetBin(x, 29.4));
    for (const x of [-26, 26]) {
      staticGroup.add(at(createFlowerBed(3.2, 1.3, 2100 + x), x, 0.05, 29.2));
      staticGroup.add(at(createPlanter(2200 + x, 1.05), x + (x < 0 ? -3.4 : 3.4), 0.05, 29.3));
      staticGroup.add(at(createBush(2300 + x, 0.95), x + (x < 0 ? 3.2 : -3.2), 0.05, 29.2));
    }
    // Calçada de ligação do bolsão sul até a faixa da entrada.
    if (vagas >= 4) {
      const walk = flatBox(3.2, 6.4, 0xddd2ba, -24.5, 36.4, 0.13, 0.08);
      staticGroup.add(walk);
      staticGroup.add(crosswalk(-24.5, 34.6, 0, 5.4));
    }

    mergeStaticGroup(staticGroup);
  }

  /**
   * Sincroniza o cenário de infraestrutura. A camada estática só reconstrói
   * quando áreas/trilhas/preço mudam; a ocupação-alvo dos veículos é
   * atualizada a cada chamada (barato).
   */
  function setParking({
    unlockedIds = [], tracks = {}, priceLabel = 'R$ 5',
    slots = [], target = 0, speedFactor = 1,
  } = {}) {
    scenario = { unlockedIds, tracks, priceLabel };
    const nextSignature = JSON.stringify([
      [...unlockedIds].sort(), tracks, priceLabel,
    ]);
    if (nextSignature !== signature) {
      signature = nextSignature;
      for (const hit of hitMeshes) group.remove(hit);
      buildLayer(scenario);
    }
    vehicles.setScenario({ slots, target, speedFactor });
  }

  /** Indicador de lotação no mapa (verde folgado → vermelho lotado). */
  function setOccupancy(status) {
    occupancyStatus = status;
    const colors = {
      folgado: [0x7cc464, 0x4caf7d], adequado: [0x7cc464, 0x4caf7d],
      apertado: [0xf2b544, 0xd99a26], lotado: [0xe94f64, 0xc0392b],
    };
    const [color, emissive] = colors[status] ?? colors.folgado;
    indicatorLamp.material = indicatorLamp.material.clone();
    indicatorLamp.material.color.setHex(color);
    indicatorLamp.material.emissive.setHex(emissive);
  }

  function state() {
    let meshes = 0;
    staticGroup.traverse((child) => { if (child.isMesh) meshes += 1; });
    return {
      scenario,
      occupancyStatus,
      staticMeshes: meshes,
      hitAreas: hitMeshes.map((h) => h.userData.parkingAreaId),
      vehicles: vehicles.state(),
    };
  }

  return {
    group,
    vehicles,
    setParking,
    setOccupancy,
    state,
    hitMeshes: () => hitMeshes,
    update: (t, dt) => vehicles.update(t, dt),
  };
}
