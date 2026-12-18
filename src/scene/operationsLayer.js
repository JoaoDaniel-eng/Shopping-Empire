// ─────────────────────────────────────────────────────────────────────────────
// Camada visual da qualidade operacional (Etapa 17).
//
// Sujeira CONTROLADA por área (papéis, sacos/resíduos perto de lixeiras e
// mancha de piso sujo) proporcional ao nível de limpeza real, com teto
// pequeno por área — nunca sujeira por visitante e nunca poluição visual.
// Infraestrutura de segurança comprada aparece no mapa com modelo próprio:
// câmeras em postes/fachadas, postos de segurança e central de
// monitoramento. Manutenção pendente e ocorrência ganham sinalização
// discreta (cones + placa) na área afetada.
//
// Reconstrói só quando a assinatura muda (níveis arredondados, infra,
// pendências) e funde a geometria estática; marcadores de ocorrência
// pulsam de leve para serem encontrados sem gritar no mapa.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import {
  at, box, cone, cylinder, mat, roundedBox, signMaterial, sphere,
} from './materials.js';
import { mergeStaticGroup } from './mergeStatic.js';

const FLOOR_HEIGHT = 7.6;
const MAX_DIRT_PER_AREA = 6;

// Atalhos sobre os helpers de materials.js aceitando material pronto.
const B = (w, h, d, material) => box(w, h, d, 0, { material });
const RB = (w, h, d, radius, material) => roundedBox(w, h, d, 0, radius, { material });
const CY = (rTop, rBottom, h, material, segments = 20) => (
  cylinder(rTop, rBottom, h, 0, segments, { material })
);
const SP = (r, material) => sphere(r, 0, { material });
const CO = (r, h, material) => cone(r, h, 0, 18, { material });
const translucent = (color, opacity) => new THREE.MeshStandardMaterial({
  color, transparent: true, opacity, roughness: 0.35, depthWrite: false,
});

function hash(text) {
  let h = 2166136261;
  for (const ch of String(text)) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Quantidade de elementos de sujeira de uma área (teto pequeno). */
export function dirtCountFor(cleanliness) {
  if (cleanliness >= 75) return 0;
  return Math.min(MAX_DIRT_PER_AREA, Math.ceil((75 - cleanliness) / 9));
}

function buildPaper(seed) {
  const g = new THREE.Group();
  const paper = B(0.42, 0.03, 0.32, mat(0xf4f1e8, { roughness: 0.95 }));
  paper.rotation.y = (seed % 628) / 100;
  g.add(at(paper, 0, 0.03, 0));
  const scrap = B(0.26, 0.025, 0.2, mat(0xe8e2d2, { roughness: 0.95 }));
  scrap.rotation.y = ((seed >> 3) % 628) / 100;
  g.add(at(scrap, 0.3, 0.025, 0.18));
  return g;
}

function buildTrashBag() {
  const g = new THREE.Group();
  const bag = SP(0.34, mat(0x3d4652, { roughness: 0.85 }));
  bag.scale.y = 0.82;
  g.add(at(bag, 0, 0.26, 0));
  g.add(at(CY(0.09, 0.13, 0.18, mat(0x2f3742)), 0, 0.58, 0));
  const can = CY(0.11, 0.09, 0.24, mat(0xc8ccd2, { metalness: 0.5, roughness: 0.4 }));
  can.rotation.z = Math.PI / 2.3;
  g.add(at(can, 0.42, 0.1, 0.12));
  return g;
}

function buildDirtyPatch(radius) {
  const patch = CY(radius, radius, 0.02, translucent(0x8a7a5c, 0.32), 20);
  patch.receiveShadow = true;
  return patch;
}

function buildCameraPost() {
  const g = new THREE.Group();
  g.add(at(CY(0.09, 0.12, 3.4, mat(0x4a5568, { metalness: 0.4 })), 0, 1.7, 0));
  g.add(at(CY(0.3, 0.36, 0.18, mat(0x5b6470)), 0, 0.09, 0));
  const arm = B(0.08, 0.08, 0.7, mat(0x4a5568));
  g.add(at(arm, 0, 3.35, 0.3));
  const housing = RB(0.34, 0.26, 0.72, 0.06, mat(0xf2f4f6, { roughness: 0.5 }));
  housing.rotation.x = 0.5;
  g.add(at(housing, 0, 3.28, 0.62));
  const lens = CY(0.1, 0.12, 0.1, mat(0x1d2733, {
    emissive: 0x2b6cb0, emissiveIntensity: 0.55, roughness: 0.3,
  }));
  lens.rotation.x = Math.PI / 2 - 0.5;
  g.add(at(lens, 0, 3.16, 0.94));
  const led = SP(0.045, mat(0xe5484d, { emissive: 0xe5484d, emissiveIntensity: 1.4 }));
  led.userData.noMerge = true;
  g.add(at(led, 0.14, 3.42, 0.8));
  g.userData.led = led;
  return g;
}

function buildSecurityPost(level) {
  const g = new THREE.Group();
  const navy = mat(0x22365c, { roughness: 0.6 });
  const glass = translucent(0x9fd4e8, 0.55);
  g.add(at(RB(2.2, 0.22, 2.2, 0.06, mat(0xd8dde3)), 0, 0.11, 0));
  g.add(at(RB(1.9, 1.05, 1.9, 0.08, navy), 0, 0.74, 0));
  g.add(at(B(1.7, 0.95, 1.7, glass), 0, 1.74, 0));
  // pilares de canto + cobertura com faixa
  for (const [x, z] of [[-0.88, -0.88], [0.88, -0.88], [-0.88, 0.88], [0.88, 0.88]]) {
    g.add(at(B(0.14, 1.0, 0.14, navy), x, 1.74, z));
  }
  g.add(at(RB(2.5, 0.24, 2.5, 0.08, navy), 0, 2.34, 0));
  g.add(at(B(2.52, 0.16, 2.52, mat(0xf2b544)), 0, 2.16, 0));
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.44),
    signMaterial('SEGURANÇA', { bg: '#22365c', fg: '#ffffff', accent: '#f2b544' }),
  );
  sign.position.set(0, 1.02, 0.97);
  g.add(sign);
  if (level >= 2) {
    const beacon = SP(0.13, mat(0xf2b544, {
      emissive: 0xf2b544, emissiveIntensity: 1.2,
    }));
    beacon.userData.noMerge = true;
    g.add(at(beacon, 0, 2.62, 0));
    g.userData.beacon = beacon;
  }
  if (level >= 3) {
    const cam = buildCameraPost();
    cam.scale.setScalar(0.8);
    cam.position.set(1.5, 0, 1.2);
    cam.rotation.y = 0.7;
    g.add(cam);
  }
  return g;
}

function buildMonitoringCenter(level) {
  const g = new THREE.Group();
  const width = 4.6 + level * 1.1;
  const navy = mat(0x1d2c4a, { roughness: 0.55 });
  g.add(at(RB(width, 0.3, 3.4, 0.08, mat(0xd8dde3)), 0, 0.15, 0));
  g.add(at(RB(width, 2.7, 3.0, 0.14, navy), 0, 1.65, 0));
  // parede de telas acesas
  const screens = 3 + level;
  for (let i = 0; i < screens; i += 1) {
    const x = -width / 2 + 0.85 + i * ((width - 1.7) / Math.max(1, screens - 1));
    const screen = B(0.92, 1.15, 0.08, mat(0x123a52, {
      emissive: [0x2b6cb0, 0x1f9d8a, 0x2f80ed][i % 3], emissiveIntensity: 0.85,
    }));
    g.add(at(screen, x, 1.95, 1.53));
    g.add(at(B(0.92, 0.1, 0.09, mat(0xdff3ff, { emissive: 0xdff3ff, emissiveIntensity: 0.5 })), x, 1.32, 1.53));
  }
  g.add(at(RB(width + 0.7, 0.3, 3.7, 0.1, mat(0xf2b544)), 0, 3.15, 0));
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.min(5.4, width), 0.6),
    signMaterial('MONITORAMENTO', { bg: '#1d2c4a', fg: '#ffffff', accent: '#f2b544' }),
  );
  sign.position.set(0, 3.62, 0.4);
  sign.rotation.x = -0.18;
  g.add(sign);
  // antena de comunicação
  g.add(at(CY(0.05, 0.07, 2.2, mat(0x4a5568)), width / 2 - 0.5, 4.3, -0.8));
  const dish = SP(0.42, mat(0xe8edf2, { roughness: 0.4 }));
  dish.scale.set(1, 1, 0.35);
  dish.rotation.x = -0.7;
  g.add(at(dish, width / 2 - 0.5, 5.2, -0.55));
  const led = SP(0.09, mat(0xe5484d, { emissive: 0xe5484d, emissiveIntensity: 1.5 }));
  led.userData.noMerge = true;
  g.add(at(led, width / 2 - 0.5, 5.45, -0.8));
  g.userData.led = led;
  return g;
}

function buildMaintenanceSign(label) {
  const g = new THREE.Group();
  for (const [x, z] of [[-0.9, 0.3], [0.9, 0.3], [0, -0.7]]) {
    const trafficCone = CO(0.3, 0.72, mat(0xe86a2a, { roughness: 0.7 }));
    g.add(at(trafficCone, x, 0.36, z));
    g.add(at(CY(0.2, 0.24, 0.14, mat(0xffffff)), x, 0.42, z));
    g.add(at(B(0.55, 0.07, 0.55, mat(0xc7531d)), x, 0.035, z));
  }
  g.add(at(CY(0.05, 0.05, 1.5, mat(0x4a5568)), 0, 0.75, 0.55));
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 0.5),
    signMaterial(label, { bg: '#e86a2a', fg: '#ffffff', accent: '#ffffff' }),
  );
  sign.position.set(0, 1.45, 0.58);
  g.add(sign);
  const back = B(1.74, 0.54, 0.05, mat(0xc7531d));
  g.add(at(back, 0, 1.45, 0.54));
  return g;
}

/**
 * Cria a camada. `setOperations(report, activeFloor)` reconstrói quando a
 * assinatura muda; `update(dt)` anima LEDs/marcadores; `state()` resume
 * para verificação (sujeira por área, câmeras, postos, placas).
 */
export function createOperationsLayer() {
  const group = new THREE.Group();
  group.name = 'operations-layer';
  let signature = '';
  let elapsed = 0;
  let leds = [];
  let markers = [];
  let summary = {
    dirtByArea: {}, cameras: 0, posts: 0, monitoring: 0,
    maintenanceSigns: 0, occurrenceMarkers: 0, meshes: 0,
  };

  function setOperations(report, activeFloor = 0) {
    const areas = (report?.areas ?? []).filter((a) => a.floor === activeFloor);
    const infra = Object.fromEntries(
      (report?.securityInfra ?? []).map((row) => [row.id, row.level]),
    );
    const pending = (report?.pendingMaintenances ?? [])
      .filter((s) => areas.some((a) => a.id === s.areaId));
    const occurrences = (report?.occurrences ?? [])
      .filter((o) => areas.some((a) => a.id === o.areaId));
    const nextSignature = JSON.stringify([
      activeFloor,
      areas.map((a) => [a.id, dirtCountFor(a.cleanliness), Math.round(a.cleanliness / 10)]),
      infra,
      pending.map((s) => s.id),
      occurrences.map((o) => o.id),
    ]);
    if (nextSignature === signature) return false;
    signature = nextSignature;

    while (group.children.length) group.remove(group.children[0]);
    leds = [];
    markers = [];
    const dirtByArea = {};
    let cameras = 0;
    let posts = 0;
    let monitoring = 0;

    for (const area of areas) {
      const y = area.floor * FLOOR_HEIGHT + 0.14;
      const count = dirtCountFor(area.cleanliness);
      dirtByArea[area.id] = count;
      for (let i = 0; i < count; i += 1) {
        const seed = hash(`${area.id}-dirt-${i}`);
        const angle = ((seed % 628) / 100) + i * 1.7;
        const dist = area.radius * (0.32 + ((seed >> 4) % 45) / 100);
        const x = area.center.x + Math.cos(angle) * dist;
        const frontShift = area.kind === 'praca' ? 8.5 : 0;
        const z = area.center.z + frontShift + Math.sin(angle) * dist * 0.5;
        let piece;
        if (i % 3 === 2) piece = buildTrashBag();
        else if (i % 3 === 1) piece = buildDirtyPatch(1.1 + ((seed >> 6) % 60) / 100);
        else piece = buildPaper(seed);
        piece.position.set(x, y + (i % 3 === 1 ? 0.02 : 0), z);
        group.add(piece);
      }
      // Câmeras: nível comprado distribui câmeras pelas áreas visíveis.
      const cameraLevel = infra.cameras ?? 0;
      const areaCameras = Math.min(cameraLevel, area.kind === 'praca' ? cameraLevel : 2);
      for (let i = 0; i < areaCameras; i += 1) {
        const angle = (i / Math.max(1, areaCameras)) * Math.PI * 2 + 0.6;
        const cam = buildCameraPost();
        cam.position.set(
          area.center.x + Math.cos(angle) * area.radius * 0.78,
          y,
          area.center.z + (area.kind === 'praca' ? 9 : 0)
            + Math.sin(angle) * area.radius * 0.42,
        );
        cam.rotation.y = -angle + Math.PI;
        group.add(cam);
        if (cam.userData.led) leds.push(cam.userData.led);
        cameras += 1;
      }
    }

    if (activeFloor === 0) {
      const postLevel = infra.postos ?? 0;
      const postSpots = [
        { x: 11, z: 23, ry: -0.5 },
        { x: -13, z: 27, ry: 0.7 },
        { x: 14, z: -16, ry: -2.2 },
      ];
      for (let i = 0; i < Math.min(postLevel, postSpots.length); i += 1) {
        const post = buildSecurityPost(postLevel);
        post.position.set(postSpots[i].x, 0.14, postSpots[i].z);
        post.rotation.y = postSpots[i].ry;
        group.add(post);
        if (post.userData.beacon) leds.push(post.userData.beacon);
        posts += 1;
      }
      const centerLevel = infra['central-monitoramento'] ?? 0;
      if (centerLevel > 0) {
        const center = buildMonitoringCenter(centerLevel);
        center.position.set(-13, 0.14, 23);
        center.rotation.y = 0.55;
        group.add(center);
        if (center.userData.led) leds.push(center.userData.led);
        monitoring = centerLevel;
      }
    }

    for (const structure of pending.slice(0, 6)) {
      const area = areas.find((a) => a.id === structure.areaId);
      if (!area) continue;
      const seed = hash(structure.id);
      const sign = buildMaintenanceSign('MANUTENÇÃO');
      sign.position.set(
        area.center.x + ((seed % 9) - 4),
        area.floor * FLOOR_HEIGHT + 0.14,
        area.center.z + (area.kind === 'praca' ? 8 : 0)
          + (((seed >> 4) % 7) - 3),
      );
      sign.rotation.y = ((seed >> 7) % 628) / 100;
      group.add(sign);
    }

    for (const occurrence of occurrences) {
      const area = areas.find((a) => a.id === occurrence.areaId);
      if (!area) continue;
      const seed = hash(occurrence.id);
      const marker = buildMaintenanceSign(
        occurrence.typeId === 'area-interditada' ? 'INTERDITADO' : 'ATENÇÃO',
      );
      marker.position.set(
        area.center.x + ((seed % 11) - 5),
        area.floor * FLOOR_HEIGHT + 0.14,
        area.center.z + (area.kind === 'praca' ? 8 : 0)
          + (((seed >> 5) % 9) - 4),
      );
      marker.rotation.y = ((seed >> 8) % 628) / 100;
      marker.userData.noMerge = true;
      group.add(marker);
      markers.push(marker);
    }

    mergeStaticGroup(group);
    let meshes = 0;
    group.traverse((child) => { if (child.isMesh) meshes += 1; });
    summary = {
      dirtByArea,
      cameras,
      posts,
      monitoring,
      maintenanceSigns: pending.length,
      occurrenceMarkers: occurrences.length,
      meshes,
    };
    return true;
  }

  function update(dt) {
    elapsed += dt;
    leds.forEach((led, i) => {
      const on = Math.sin(elapsed * 2.4 + i * 1.9) > 0.25;
      led.material.emissiveIntensity = on ? 1.6 : 0.25;
    });
    markers.forEach((marker, i) => {
      const s = 1 + Math.sin(elapsed * 2.2 + i * 1.3) * 0.035;
      marker.scale.setScalar(s);
    });
  }

  function state() {
    return { ...summary, signature };
  }

  return { group, setOperations, update, state };
}
