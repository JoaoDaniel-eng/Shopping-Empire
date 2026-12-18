// ─────────────────────────────────────────────────────────────────────────────
// Arquitetura do shopping fechado (Etapa 13) — camada 3D própria.
//
// Evolução progressiva sobre os estágios/setores existentes, em recorte
// "casa de boneca": cobertura de vidro e fachada transparente na frente
// (sul), paredes externas nos fundos/laterais, portas automáticas,
// vitrines, átrio com escadas rolantes/elevador panorâmico/escada
// convencional e lajes superiores com corredores, guarda-corpos e áreas
// de convivência. Nada aqui esconde as lojas: pavimento inativo some (ou
// vira só estrutura transparente) e a cobertura nunca cobre o pavimento
// ativo. Geometria estática fundida por material (mergeStatic.js); só a
// cabine do elevador e os degraus/luzes animam.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { ATRIUM, FLOOR_HEIGHT, UPPER_DECK } from '../data/floorsConfig.js';
import {
  PALETTE, at, box, cylinder, mat, pavementTexture, roundedBox, signMaterial, sphere,
} from './materials.js';
import {
  createBench, createBush, createFlowerBed, createLamp, createPlanter, createTree,
} from './props.js';
import { mergeStaticGroup } from './mergeStatic.js';

const FH = FLOOR_HEIGHT;
const DECK = UPPER_DECK; // x 0, z -2.5, 56 × 45 → x ±28, z -25..20
// Material de vidro compartilhado: a fusão por material junta todos os
// panos num draw call só (desempenho com 3 andares).
const sharedGlass = new THREE.MeshStandardMaterial({
  color: 0xa8dcec, roughness: 0.12, metalness: 0.05,
  transparent: true, opacity: 0.34, depthWrite: false,
});
const glassMat = () => sharedGlass;
const warmLight = (intensity = 0.55) => mat(0xffe2a8, {
  emissive: 0xffc46b, emissiveIntensity: intensity, roughness: 0.4,
});

function slabPiece(w, d, x, z, y, colorBase, colorJoint, h = 0.55) {
  const tex = pavementTexture(colorBase, colorJoint, 6);
  tex.repeat.set(Math.max(1, w / 5), Math.max(1, d / 5));
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }),
  );
  mesh.position.set(x, y - h / 2 + 0.14, z);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

/** Fachada principal (sul): vidro, vitrines, portas automáticas, marquise. */
function createFacade(stage, upgrades) {
  const g = new THREE.Group();
  const facadeLevel = upgrades.fachada ?? 0;
  const height = stage >= 4 ? FH * 1.02 : FH * 0.92;
  const z = DECK.z + DECK.d / 2; // 20
  // Pilares estruturais com capitel e base.
  for (const x of [-28, -21, -14, -7, 7, 14, 21, 28]) {
    const pillar = roundedBox(1.1, height, 1.1, PALETTE.cream, 0.18);
    pillar.position.set(x, height / 2, z);
    const base = roundedBox(1.5, 0.7, 1.5, PALETTE.terracotta, 0.16);
    base.position.set(x, 0.35, z);
    const cap = roundedBox(1.5, 0.55, 1.5, facadeLevel >= 2 ? PALETTE.gold : PALETTE.terracotta, 0.14);
    cap.position.set(x, height - 0.28, z);
    g.add(pillar, base, cap);
  }
  // Panos de vidro entre pilares (transparentes: loja nunca some atrás).
  for (const x of [-24.5, -17.5, -10.5, 10.5, 17.5, 24.5]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(5.6, height - 2.2, 0.16), glassMat());
    pane.position.set(x, (height - 2.2) / 2 + 1.1, z);
    pane.castShadow = false;
    g.add(pane);
    // Vitrine: moldura + prateleira interna com produtos coloridos.
    const frame = box(5.9, 0.28, 0.3, PALETTE.tealDark);
    frame.position.set(x, 1.05, z);
    const shelf = box(5.2, 0.16, 0.9, PALETTE.wood);
    shelf.position.set(x, 1.55, z - 0.75);
    g.add(frame, shelf);
    const tones = [0xe2603f, 0xf2b544, 0x2e7d7b, 0xf2a7bb, 0x7ec8e3];
    for (let i = 0; i < 5; i++) {
      const item = roundedBox(0.62, 0.85 + (i % 3) * 0.22, 0.55, tones[(i + Math.round(x)) % 5], 0.1);
      item.position.set(x - 2 + i, 2.05 + (i % 3) * 0.1, z - 0.75);
      g.add(item);
    }
  }
  // Portas automáticas centrais (duas folhas de vidro + sensor + tapete).
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(3.1, 4.6, 0.18), glassMat());
    door.position.set(side * 1.62, 2.3, z);
    door.castShadow = false;
    const handle = cylinder(0.07, 0.07, 1.7, PALETTE.gold, 8);
    handle.position.set(side * 0.35, 2.2, z + 0.22);
    g.add(door, handle);
  }
  const sensor = roundedBox(2.2, 0.32, 0.4, PALETTE.ink, 0.1);
  sensor.position.set(0, 4.95, z + 0.1);
  const sensorEye = sphere(0.11, 0xff5a4e, { emissive: 0xff2a1e, emissiveIntensity: 0.9 });
  sensorEye.position.set(0, 4.95, z + 0.34);
  const rug = box(7.6, 0.1, 2.6, PALETTE.tealDark);
  rug.position.set(0, 0.16, z + 0.6);
  rug.castShadow = false;
  g.add(sensor, sensorEye, rug);
  // Marquise + placa do shopping (cresce com a melhoria de fachada).
  const marqueeDepth = 2.5 + facadeLevel * 0.55;
  const marquee = roundedBox(34 + facadeLevel * 6, 0.55, marqueeDepth,
    facadeLevel >= 1 ? PALETTE.teal : PALETTE.terracotta, 0.2);
  marquee.position.set(0, height + 0.28, z + marqueeDepth / 2 - 0.4);
  g.add(marquee);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(17 + facadeLevel * 2, 2.1, 0.35),
    signMaterial({
      title: 'SHOPPING EMPIRE', subtitle: 'lojas · lazer · sabores',
      bg: facadeLevel >= 2 ? '#1f5c5a' : '#d96c4f',
      fg: '#fff3df', accent: '#f2b544',
    }),
  );
  sign.position.set(0, height + 1.85, z + 0.35);
  sign.castShadow = true;
  g.add(sign);
  if (facadeLevel >= 1) {
    // Fita luminosa sob a marquise + luminárias da fachada.
    const strip = box(32 + facadeLevel * 6, 0.14, 0.14, 0xffe2a8, {
      material: warmLight(0.9),
    });
    strip.position.set(0, height - 0.05, z + marqueeDepth - 0.55);
    strip.castShadow = false;
    g.add(strip);
  }
  if (facadeLevel >= 3) {
    for (const side of [-1, 1]) {
      const star = sphere(0.85, PALETTE.gold, { emissive: 0xf2b544, emissiveIntensity: 0.45, roughness: 0.35 });
      star.scale.set(1, 1.25, 0.45);
      star.position.set(side * (11 + facadeLevel), height + 1.65, z + 0.55);
      g.add(star);
    }
  }
  return g;
}

/** Paredes externas fundos/laterais com janelas (recorte: frente aberta). */
function createOuterWalls(stage, upgrades, floorsUnlocked) {
  const g = new THREE.Group();
  const wallH = FH * (1 + Math.max(0, floorsUnlocked)) * 0.98;
  const tone = (upgrades.fachada ?? 0) >= 2 ? 0xf7e8cf : 0xf3dfc2;
  const mkWall = (w, x, z, ry) => {
    const wall = new THREE.Group();
    const body = roundedBox(w, wallH, 0.7, tone, 0.22);
    body.position.y = wallH / 2;
    wall.add(body);
    // Faixas horizontais por pavimento + janelas em arco simplificado.
    const levels = Math.max(1, floorsUnlocked + 1);
    for (let level = 0; level < levels; level++) {
      const band = box(w, 0.42, 0.86, PALETTE.terracotta);
      band.position.y = FH * (level + 1) - 0.5;
      wall.add(band);
      const count = Math.floor(w / 7);
      for (let i = 0; i < count; i++) {
        const wx = -w / 2 + 3.5 + i * 7;
        const win = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.6, 0.2), glassMat());
        win.position.set(wx, FH * level + 3.6, 0.42);
        win.castShadow = false;
        const sill = box(3.8, 0.3, 0.5, PALETTE.cream);
        sill.position.set(wx, FH * level + 1.7, 0.45);
        wall.add(win, sill);
      }
    }
    wall.position.set(x, 0, z);
    wall.rotation.y = ry;
    return wall;
  };
  // Torres de canto com telhado cônico: quebram o retângulo e dão
  // identidade de shopping (não é uma caixa empilhada).
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tower = cylinder(2.15, 2.45, wallH + 1.1, 0xf7e8cf, 18);
      tower.position.set(sx * DECK.w / 2, (wallH + 1.1) / 2, DECK.z + sz * DECK.d / 2);
      const roofCone = new THREE.Mesh(
        new THREE.ConeGeometry(2.95, 2.5, 18),
        mat((upgrades.cobertura ?? 0) >= 2 ? PALETTE.teal : PALETTE.terracottaDark),
      );
      roofCone.position.set(sx * DECK.w / 2, wallH + 2.35, DECK.z + sz * DECK.d / 2);
      roofCone.castShadow = true;
      const finial = sphere(0.34, PALETTE.gold, { roughness: 0.35 });
      finial.position.set(sx * DECK.w / 2, wallH + 3.85, DECK.z + sz * DECK.d / 2);
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.6, 0.18), glassMat());
      win.position.set(
        sx * DECK.w / 2 + sx * 1.55, wallH * 0.62,
        DECK.z + sz * DECK.d / 2 + sz * 1.55,
      );
      win.rotation.y = sx * sz * Math.PI / 4;
      win.castShadow = false;
      g.add(tower, roofCone, finial, win);
    }
  }
  g.add(mkWall(DECK.w, 0, DECK.z - DECK.d / 2, 0)); // fundos (norte)
  g.add(mkWall(DECK.d, -DECK.w / 2, DECK.z, Math.PI / 2)); // oeste
  g.add(mkWall(DECK.d, DECK.w / 2, DECK.z, -Math.PI / 2)); // leste
  return g;
}

/** Cobertura parcial de vidro/pergolado (estágios 1–2) e claraboia (3+). */
function createRoof(stage, upgrades, floorsUnlocked, activeFloor) {
  const viewingUpper = activeFloor > 0;
  const g = new THREE.Group();
  const roofLevel = upgrades.cobertura ?? 0;
  const topY = FH * (floorsUnlocked + 1) + 0.4;
  if (stage === 1) {
    // Pergolados sobre os corredores centrais (madeira + trepadeira).
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const beam = box(0.32, 0.32, 17, PALETTE.woodDark);
        beam.position.set(side * (6 + i * 2.6), FH * 0.82, -2);
        g.add(beam);
      }
      for (const z of [-10, 6]) {
        const cross = box(17, 0.36, 0.36, PALETTE.wood);
        cross.position.set(side * 13.5, FH * 0.82 + 0.3, z);
        g.add(cross);
      }
      for (const [x, z] of [[6, -10], [21, -10], [6, 6], [21, 6]]) {
        const post = cylinder(0.22, 0.26, FH * 0.82, PALETTE.woodDark, 10);
        post.position.set(side * x, FH * 0.41, z);
        g.add(post);
        g.add(at(createBush(700 + x + z, 0.9), side * x, FH * 0.82 + 0.35, z));
      }
    }
    return g;
  }
  if (stage < 2) return g;
  // Estrutura de vidro sobre o átrio (claraboia), sempre transparente e
  // acima do pavimento ativo — nunca tampa a vista das lojas.
  const skyW = ATRIUM.w + 6 + roofLevel * 2;
  const skyD = ATRIUM.d + 6 + roofLevel * 2;
  if (!viewingUpper) {
    const glass = new THREE.Mesh(new THREE.BoxGeometry(skyW, 0.18, skyD), glassMat());
    glass.position.set(0, topY + 1.1 + roofLevel * 0.5, ATRIUM.z);
    glass.castShadow = false;
    g.add(glass);
  }
  const beams = viewingUpper ? 0 : 5 + roofLevel * 2;
  for (let i = 0; i < beams; i++) {
    const x = -skyW / 2 + (skyW / (beams - 1)) * i;
    const beam = box(0.22, 0.3, skyD, roofLevel >= 2 ? PALETTE.gold : PALETTE.tealDark);
    beam.position.set(x, topY + 1.32 + roofLevel * 0.5, ATRIUM.z);
    g.add(beam);
  }
  for (const side of [-1, 1]) {
    const rim = roundedBox(skyW + 0.8, 0.6, 0.7, PALETTE.terracotta, 0.2);
    rim.position.set(0, topY + 0.85 + roofLevel * 0.5, ATRIUM.z + side * skyD / 2);
    g.add(rim);
    const rimSide = roundedBox(0.7, 0.6, skyD + 0.8, PALETTE.terracotta, 0.2);
    rimSide.position.set(side * skyW / 2, topY + 0.85 + roofLevel * 0.5, ATRIUM.z);
    g.add(rimSide);
  }
  if (roofLevel >= 1) {
    // Anel luminoso da claraboia.
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.6 + roofLevel, 0.16, 8, 40),
      warmLight(0.8),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, topY + 0.4, ATRIUM.z);
    ring.castShadow = false;
    g.add(ring);
  }
  // Beiral perimetral no topo das paredes (acabamento do telhado).
  if (stage >= 3) {
    for (const [w, d, x, z] of [
      [DECK.w + 1.6, 1.4, 0, DECK.z - DECK.d / 2],
      [1.4, DECK.d + 1.6, -DECK.w / 2, DECK.z],
      [1.4, DECK.d + 1.6, DECK.w / 2, DECK.z],
    ]) {
      const eave = roundedBox(w, 0.65, d, roofLevel >= 3 ? PALETTE.teal : PALETTE.terracottaDark, 0.2);
      eave.position.set(x, topY - 0.2, z);
      g.add(eave);
    }
  }
  g.userData.activeFloor = activeFloor;
  return g;
}

/** Escada rolante detalhada ligando dois pavimentos (rampa sul→norte). */
function createEscalator(x, baseFloor, upgrades, direction) {
  const g = new THREE.Group();
  const y0 = baseFloor * FH;
  const zBottom = 5.5;
  const zTop = -6.5;
  const run = zBottom - zTop;
  const angle = Math.atan2(FH, run);
  const steps = 16;
  const stepTone = (upgrades.escadasRolantes ?? 0) >= 2 ? 0x8fa3b8 : 0x6b7c8c;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const step = box(2.1, 0.22, run / steps + 0.12, i % 2 ? stepTone : 0x7d8fa3, { roughness: 0.55 });
    step.position.set(x, y0 + 0.25 + t * (FH - 0.1), zBottom - t * run);
    g.add(step);
    const edge = box(2.1, 0.07, 0.16, PALETTE.gold);
    edge.position.set(x, y0 + 0.39 + t * (FH - 0.1), zBottom - t * run + 0.3);
    edge.castShadow = false;
    g.add(edge);
  }
  // Laterais de vidro + corrimão inclinado + saias metálicas.
  for (const side of [-1, 1]) {
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, Math.hypot(run, FH)), glassMat());
    glass.position.set(x + side * 1.18, y0 + FH / 2 + 0.85, (zBottom + zTop) / 2);
    glass.rotation.x = angle;
    glass.castShadow = false;
    const rail = box(0.24, 0.18, Math.hypot(run, FH), PALETTE.ink, { roughness: 0.45 });
    rail.position.set(x + side * 1.18, y0 + FH / 2 + 1.48, (zBottom + zTop) / 2);
    rail.rotation.x = angle;
    const skirt = box(0.3, 0.85, Math.hypot(run, FH), PALETTE.tealDark, { roughness: 0.5 });
    skirt.position.set(x + side * 1.22, y0 + FH / 2 - 0.15, (zBottom + zTop) / 2);
    skirt.rotation.x = angle;
    g.add(glass, rail, skirt);
    if ((upgrades.escadasRolantes ?? 0) >= 1) {
      const lightStrip = box(0.1, 0.1, Math.hypot(run, FH), 0xffe2a8, { material: warmLight(0.85) });
      lightStrip.position.set(x + side * 1.34, y0 + FH / 2 + 1.28, (zBottom + zTop) / 2);
      lightStrip.rotation.x = angle;
      lightStrip.castShadow = false;
      g.add(lightStrip);
    }
  }
  // Plataformas de embarque com pente e sinalização de sentido.
  for (const [z, y] of [[zBottom + 1.1, y0], [zTop - 1.1, y0 + FH]]) {
    const plate = roundedBox(3, 0.24, 2.2, 0x9fb2c4, 0.08, { roughness: 0.45 });
    plate.position.set(x, y + 0.18, z);
    g.add(plate);
  }
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.85, 0.18),
    signMaterial({
      title: direction === 'sobe' ? 'SOBE' : 'DESCE',
      bg: '#1f5c5a', fg: '#fff3df', accent: '#f2b544',
    }),
  );
  sign.position.set(x, y0 + 3.1, direction === 'sobe' ? zBottom + 1.4 : zTop - 1.4);
  g.add(sign);
  for (const side of [-1, 1]) {
    const post = cylinder(0.09, 0.09, 3.1, PALETTE.ink, 8);
    post.position.set(x + side * 1.25, y0 + 1.55, direction === 'sobe' ? zBottom + 1.4 : zTop - 1.4);
    g.add(post);
  }
  return g;
}

/** Escada convencional com degraus, corrimão e patamar. */
function createStairs(x, baseFloor, upgrades) {
  const g = new THREE.Group();
  const y0 = baseFloor * FH;
  const zBottom = 5.5;
  const zTop = -6.5;
  const run = zBottom - zTop;
  const steps = 18;
  const tone = (upgrades.pisos ?? 0) >= 2 ? 0xe8dcc4 : 0xd9c8a8;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const step = roundedBox(1.9, 0.3, run / steps + 0.18, i % 2 ? tone : 0xcbb794, 0.06);
    step.position.set(x, y0 + 0.3 + t * (FH - 0.2), zBottom - t * run);
    g.add(step);
  }
  const angle = Math.atan2(FH, run);
  for (const side of [-1, 1]) {
    const rail = cylinder(0.09, 0.09, Math.hypot(run, FH), PALETTE.woodDark, 8);
    rail.position.set(x + side * 1.02, y0 + FH / 2 + 1.15, (zBottom + zTop) / 2);
    rail.rotation.x = Math.PI / 2 - angle;
    g.add(rail);
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const baluster = cylinder(0.06, 0.06, 1.05, PALETTE.tealDark, 7);
      baluster.position.set(x + side * 1.02, y0 + 0.8 + t * (FH - 0.4), zBottom - t * run);
      g.add(baluster);
    }
  }
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.8, 0.18),
    signMaterial({ title: 'ESCADA', bg: '#77502f', fg: '#fff3df', accent: '#f2b544' }),
  );
  sign.position.set(x, y0 + 3.2, zBottom + 1.5);
  g.add(sign);
  return g;
}

/** Poço do elevador panorâmico (vidro) — cabine animada fica fora da fusão. */
function createElevatorShaft(floorsUnlocked, upgrades) {
  const g = new THREE.Group();
  const x = 6.8;
  const z = -8.6;
  const top = FH * (floorsUnlocked + 1);
  const big = (upgrades.elevadores ?? 0) >= 2;
  const w = big ? 3.5 : 3.1;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = roundedBox(0.34, top, 0.34, PALETTE.tealDark, 0.1);
      post.position.set(x + sx * w / 2, top / 2, z + sz * w / 2);
      g.add(post);
    }
  }
  for (const [pw, pd, px, pz] of [
    [w, 0.14, x, z - w / 2], [w, 0.14, x, z + w / 2],
    [0.14, w, x - w / 2, z], [0.14, w, x + w / 2, z],
  ]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(pw, top - 0.6, pd), glassMat());
    pane.position.set(px, top / 2, pz);
    pane.castShadow = false;
    g.add(pane);
  }
  for (let floor = 0; floor <= floorsUnlocked; floor++) {
    const collar = roundedBox(w + 0.7, 0.5, w + 0.7, PALETTE.terracotta, 0.14);
    collar.position.set(x, floor * FH + FH - 0.25, z);
    g.add(collar);
    const panel = roundedBox(0.55, 1.15, 0.2, PALETTE.ink, 0.08);
    panel.position.set(x - w / 2 - 0.55, floor * FH + 1.55, z + w / 2 + 0.2);
    const button = sphere(0.13, 0x7ec8e3, { emissive: 0x3fa7d6, emissiveIntensity: 0.8 });
    button.position.set(x - w / 2 - 0.55, floor * FH + 1.75, z + w / 2 + 0.34);
    g.add(panel, button);
  }
  const cap = roundedBox(w + 1, 0.8, w + 1, PALETTE.teal, 0.22);
  cap.position.set(x, top + 0.4, z);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 0.95, 0.2),
    signMaterial({ title: 'ELEVADOR', bg: '#1f5c5a', fg: '#fff3df', accent: '#f2b544' }),
  );
  sign.position.set(x, FH + 0.9, z + w / 2 + 0.35);
  g.add(cap, sign);
  return g;
}

function createElevatorCabin(upgrades) {
  const big = (upgrades.elevadores ?? 0) >= 2;
  const w = big ? 3.0 : 2.65;
  const g = new THREE.Group();
  const floorPlate = roundedBox(w, 0.28, w, PALETTE.wood, 0.1);
  floorPlate.position.y = 0.14;
  const roofPlate = roundedBox(w, 0.3, w, PALETTE.tealDark, 0.1);
  roofPlate.position.y = 3.35;
  g.add(floorPlate, roofPlate);
  for (const [pw, pd, px, pz] of [
    [w, 0.12, 0, -w / 2], [0.12, w, -w / 2, 0], [0.12, w, w / 2, 0],
  ]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(pw, 2.9, pd), glassMat());
    pane.position.set(px, 1.8, pz);
    pane.castShadow = false;
    g.add(pane);
  }
  // Portas frontais (sul) entreabertas + luz interna.
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(w / 2 - 0.25, 2.9, 0.12), glassMat());
    door.position.set(side * (w / 4 + 0.18), 1.8, w / 2);
    door.castShadow = false;
    const frame = box(0.16, 2.9, 0.16, PALETTE.gold);
    frame.position.set(side * 0.28, 1.8, w / 2);
    g.add(door, frame);
  }
  const light = box(1.6, 0.12, 1.6, 0xffe2a8, { material: warmLight(1) });
  light.position.y = 3.16;
  light.castShadow = false;
  g.add(light);
  g.position.set(6.8, 0.14, -8.6);
  return g;
}

/** Laje de um pavimento superior: corredores, átrio, convivência, base. */
function createFloorSlab(floor, upgrades, active) {
  const g = new THREE.Group();
  const y = floor * FH;
  const flooring = upgrades.pisos ?? 0;
  const corridors = upgrades.corredores ?? 0;
  const base = flooring >= 2 ? '#f2e7d2' : flooring >= 1 ? '#ecdfc6' : '#e4d3b2';
  const joint = flooring >= 1 ? '#c9ae7e' : '#cdb28a';
  // Peças ao redor do átrio (norte/sul/leste/oeste + patamar norte).
  g.add(slabPiece(DECK.w, 14.5, 0, -17.75, y, base, joint)); // norte z -25..-10.5
  g.add(slabPiece(ATRIUM.w, 4, 0, -8.5, y, base, joint)); // patamar circulação
  g.add(slabPiece(DECK.w, 13.5, 0, 13.25, y, base, joint)); // sul z 6.5..20
  g.add(slabPiece(19.5, ATRIUM.d, -18.25, ATRIUM.z, y, base, joint)); // oeste
  g.add(slabPiece(19.5, ATRIUM.d, 18.25, ATRIUM.z, y, base, joint)); // leste
  // Borda da laje (viga aparente) em terracota/ouro conforme acabamento.
  const edgeTone = corridors >= 2 ? PALETTE.gold : PALETTE.terracotta;
  for (const [w, d, x, z] of [
    [DECK.w + 0.5, 0.65, 0, DECK.z + DECK.d / 2],
    [DECK.w + 0.5, 0.65, 0, DECK.z - DECK.d / 2],
    [0.65, DECK.d + 0.5, -DECK.w / 2, DECK.z],
    [0.65, DECK.d + 0.5, DECK.w / 2, DECK.z],
  ]) {
    const edge = roundedBox(w, 0.72, d, edgeTone, 0.16);
    edge.position.set(x, y - 0.18, z);
    g.add(edge);
  }
  // Faixas de orientação dos corredores (pisos melhorados).
  if (flooring >= 1) {
    for (const [w, d, x, z] of [
      [44, 0.7, 0, -11.6], [44, 0.7, 0, 7.6],
      [0.7, 17, -10.2, -2], [0.7, 17, 10.2, -2],
    ]) {
      const strip = box(w, 0.07, d, flooring >= 3 ? PALETTE.gold : PALETTE.teal);
      strip.position.set(x, y + 0.18, z);
      strip.castShadow = false;
      g.add(strip);
    }
  }
  // Guarda-corpo de vidro ao redor do átrio (aberturas na circulação).
  const railH = 1.15;
  const rail = (w, d, x, z) => {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, railH, d), glassMat());
    pane.position.set(x, y + railH / 2 + 0.14, z);
    pane.castShadow = false;
    const top = box(w === 0.16 ? 0.3 : w, 0.14, d === 0.16 ? 0.3 : d,
      corridors >= 1 ? PALETTE.gold : PALETTE.woodDark);
    top.position.set(x, y + railH + 0.2, z);
    g.add(pane, top);
  };
  rail(ATRIUM.w, 0.16, 0, 6.5); // sul do átrio
  rail(0.16, ATRIUM.d, -ATRIUM.w / 2, ATRIUM.z); // oeste
  rail(0.16, ATRIUM.d, ATRIUM.w / 2, ATRIUM.z); // leste
  // Norte: dois trechos com abertura central para o patamar das escadas.
  rail(4.2, 0.16, -6.4, -6.5);
  rail(4.2, 0.16, 6.4, -6.5);
  // Colunas do pavimento com luminárias (iluminação interna).
  const lighting = upgrades.iluminacao ?? 0;
  for (const x of [-24, -12, 12, 24]) {
    for (const z of [-21, 16]) {
      const column = cylinder(0.42, 0.5, FH - 0.6, PALETTE.cream, 14);
      column.position.set(x, y + (FH - 0.6) / 2 + 0.14, z);
      const capital = cylinder(0.68, 0.5, 0.45, PALETTE.terracotta, 14);
      capital.position.set(x, y + FH - 0.75, z);
      g.add(column, capital);
    }
  }
  const lampCount = 4 + lighting * 3;
  for (let i = 0; i < lampCount; i++) {
    const angle = (i / lampCount) * Math.PI * 2;
    const x = Math.cos(angle) * 13.5;
    const z = ATRIUM.z + Math.sin(angle) * 12.5;
    const stem = cylinder(0.05, 0.05, 1.5, PALETTE.ink, 6);
    stem.position.set(x, y + FH - 0.9, z);
    const shade = sphere(0.42 + lighting * 0.06, 0xffe2a8, {
      material: warmLight(0.55 + lighting * 0.2),
    });
    shade.position.set(x, y + FH - 1.75, z);
    shade.castShadow = false;
    g.add(stem, shade);
  }
  // Convivência base: bancos, jardineiras, árvores internas, fonte seca.
  const decorLevel = upgrades.decoracaoInterna ?? 0;
  for (const [x, z, ry] of [[-10.5, 8.6, 0], [10.5, 8.6, 0], [-10.5, -12.8, Math.PI], [10.5, -12.8, Math.PI]]) {
    g.add(at(createBench(), x, y + 0.14, z, ry));
    g.add(at(createPlanter(900 + floor * 31 + x, 1.05), x + (x < 0 ? -2.6 : 2.6), y + 0.14, z));
  }
  for (const [x, z] of [[-25.5, 17.5], [25.5, 17.5], [-25.5, -22.5], [25.5, -22.5]]) {
    g.add(at(createTree(950 + floor * 17 + x, 0.78, decorLevel >= 1), x, y + 0.14, z));
  }
  if (corridors >= 1 || decorLevel >= 1) {
    for (const x of [-16, 0, 16]) {
      g.add(at(createFlowerBed(4.2, 1.3, 980 + floor * 13 + x), x, y + 0.14, 18.6));
    }
  }
  if (decorLevel >= 2) {
    // Escultura central da convivência sul + fonte interna.
    const pedestal = cylinder(0.85, 1.05, 1.1, PALETTE.stone, 18);
    pedestal.position.set(0, y + 0.7, 13.5);
    const orb = sphere(0.95, PALETTE.gold, { emissive: 0xf2b544, emissiveIntensity: 0.35, roughness: 0.3 });
    orb.position.set(0, y + 2.25, 13.5);
    const basin = cylinder(2.2, 2.45, 0.65, PALETTE.teal, 24);
    basin.position.set(0, y + 0.45, -16.5);
    const water = cylinder(1.9, 1.9, 0.14, 0x4db8d9, 24, { roughness: 0.15 });
    water.position.set(0, y + 0.82, -16.5);
    g.add(pedestal, orb, basin, water);
  }
  // Placa do pavimento no patamar.
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 1.25, 0.22),
    signMaterial({
      title: `${floor}º ANDAR`, bg: '#1f5c5a', fg: '#fff3df', accent: '#f2b544',
    }),
  );
  sign.position.set(0, y + 3.4, -10.2);
  g.add(sign);
  g.visible = active;
  return g;
}

/** Iluminação interna do térreo coberto (pendentes sobre corredores). */
function createGroundInterior(stage, upgrades) {
  const g = new THREE.Group();
  if (stage < 2) return g;
  const lighting = upgrades.iluminacao ?? 0;
  const count = 6 + lighting * 4;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const x = Math.cos(angle) * 14.5;
    const z = -2 + Math.sin(angle) * 13;
    const stem = cylinder(0.05, 0.05, 1.6, PALETTE.ink, 6);
    stem.position.set(x, FH - 0.8, z);
    const shade = sphere(0.46 + lighting * 0.07, 0xffe2a8, {
      material: warmLight(0.5 + lighting * 0.22),
    });
    shade.position.set(x, FH - 1.7, z);
    shade.castShadow = false;
    g.add(stem, shade);
  }
  // Totens direcionais internos + bancos de convivência do átrio térreo.
  for (const [x, z, label] of [[-9.5, 8.5, 'LOJAS ↑'], [9.5, 8.5, 'CINEMA →']]) {
    const totem = roundedBox(1.1, 3.4, 0.5, PALETTE.tealDark, 0.14);
    totem.position.set(x, 1.7, z);
    const face = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 1.5, 0.1),
      signMaterial({ title: label, bg: '#fff3df', fg: '#1f5c5a', accent: '#d96c4f' }),
    );
    face.position.set(x, 2.45, z + 0.3);
    g.add(totem, face);
  }
  return g;
}

/**
 * Camada completa. `setArchitecture(scenario)` reconstrói só quando o
 * cenário muda (estágio/andares/melhorias/andar ativo); `update` anima a
 * cabine do elevador (posição comandada pelos visitantes via main).
 */
export function createArchitectureLayer() {
  const group = new THREE.Group();
  let signature = '';
  let cabin = null;
  let cabinY = 0.14;
  let cabinTargetY = 0.14;
  let scenario = { stage: 0, floorsUnlocked: 0, upgrades: {}, activeFloor: 0 };

  function setArchitecture(next) {
    const sig = JSON.stringify(next);
    if (sig === signature) return;
    signature = sig;
    scenario = next;
    while (group.children.length) {
      const child = group.children.pop();
      group.remove(child);
      child.traverse((obj) => { obj.geometry?.dispose?.(); });
    }
    const { stage, floorsUnlocked, upgrades, activeFloor } = next;
    const staticParts = new THREE.Group();
    if (stage >= 1) staticParts.add(createRoof(stage, upgrades, floorsUnlocked, activeFloor));
    if (stage >= 3) {
      staticParts.add(createFacade(stage, upgrades));
      staticParts.add(createOuterWalls(stage, upgrades, floorsUnlocked));
      staticParts.add(createGroundInterior(stage, upgrades));
    } else if (stage === 2) {
      // Parcialmente coberto: fachada leve de vidro só na entrada central.
      const partial = createFacade(stage, upgrades);
      partial.scale.set(0.62, 0.9, 1);
      partial.position.z = 2.5;
      staticParts.add(partial);
    }
    // Lajes e circulação dos andares desbloqueados. Pavimento inativo não
    // renderiza laje/lojas (desempenho + visão livre); a estrutura da
    // circulação e a fachada continuam contando a história do prédio.
    for (let floor = 1; floor <= floorsUnlocked; floor++) {
      staticParts.add(createFloorSlab(floor, upgrades, floor === activeFloor));
    }
    if (floorsUnlocked >= 1) {
      for (let base = 0; base < floorsUnlocked; base++) {
        staticParts.add(createEscalator(-3.2, base, upgrades, 'sobe'));
        staticParts.add(createEscalator(3.2, base, upgrades, 'desce'));
        staticParts.add(createStairs(-6.8, base, upgrades));
      }
      staticParts.add(createElevatorShaft(floorsUnlocked, upgrades));
    }
    mergeStaticGroup(staticParts);
    group.add(staticParts);
    cabin = null;
    if (floorsUnlocked >= 1) {
      cabin = createElevatorCabin(upgrades);
      cabin.position.y = cabinY;
      group.add(cabin);
    }
  }

  return {
    group,
    setArchitecture,
    /** Comanda a cabine para a altura de um pavimento (suave no update). */
    setElevatorFloor(floor) {
      cabinTargetY = floor * FH + 0.14;
    },
    get elevatorY() { return cabinY; },
    get elevatorTargetY() { return cabinTargetY; },
    state() {
      let meshes = 0;
      group.traverse((child) => { if (child.isMesh && child.visible) meshes += 1; });
      return { ...scenario, meshes, elevatorY: cabinY, elevatorTargetY: cabinTargetY };
    },
    update(t, dt, elevatorSpeed = 1) {
      if (!cabin) return;
      const speed = (2.6 + elevatorSpeed * 0.7) * dt;
      const delta = cabinTargetY - cabinY;
      cabinY += Math.abs(delta) <= speed ? delta : Math.sign(delta) * speed;
      cabin.position.y = cabinY + Math.sin(t * 2.2) * 0.012;
    },
  };
}
