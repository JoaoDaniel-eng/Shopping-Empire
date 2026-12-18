// ─────────────────────────────────────────────────────────────────────────────
// Elementos decorativos reutilizáveis do cenário: árvores variadas, arbustos,
// canteiros, bancos, luminárias, fonte, cercas, placas e bandeirinhas.
//
// Cada função devolve um THREE.Group pronto para posicionar. A variação usa
// uma semente simples (determinística) para o mapa ser sempre o mesmo.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { PALETTE, at, box, cone, cylinder, mat, roundedBox, signMaterial, sphere } from './materials.js';

/** Aleatório determinístico por semente (mapa igual a cada abertura). */
export function seeded(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const LEAF_TONES = [0x4e9e45, 0x5cab4e, 0x6fba57, 0x3f8f3c, 0x7cc464];
const BLOSSOM_TONES = [0xf2a7bb, 0xf6bcc9, 0xe98aa8];

/** Árvore arredondada de copa cheia, com variação de tom e formato. */
export function createTree(seedValue = 1, scale = 1, blossom = false) {
  const rand = seeded(seedValue * 7919 + 13);
  const tree = new THREE.Group();
  const trunkH = 1.5 + rand() * 0.7;
  const trunk = cylinder(0.16, 0.26, trunkH, PALETTE.woodDark, 10);
  trunk.position.y = trunkH / 2;
  tree.add(trunk);
  const tones = blossom ? BLOSSOM_TONES : LEAF_TONES;
  const puffs = 4 + Math.floor(rand() * 3);
  for (let i = 0; i < puffs; i++) {
    const r = 0.85 + rand() * 0.65;
    const puff = sphere(r, tones[Math.floor(rand() * tones.length)], { flat: true, roughness: 0.95, widthSeg: 11, heightSeg: 8 });
    const angle = rand() * Math.PI * 2;
    const dist = i === 0 ? 0 : 0.55 + rand() * 0.6;
    puff.position.set(
      Math.cos(angle) * dist,
      trunkH + 0.9 + (i === 0 ? 0.55 : rand() * 0.7),
      Math.sin(angle) * dist,
    );
    puff.scale.y = 0.82;
    tree.add(puff);
  }
  // Frutinhas/flores pontilhando a copa.
  if (!blossom && rand() > 0.45) {
    for (let i = 0; i < 7; i++) {
      const fruit = sphere(0.09, rand() > 0.5 ? PALETTE.coral : PALETTE.gold, { roughness: 0.5, widthSeg: 8, heightSeg: 6 });
      const angle = rand() * Math.PI * 2;
      fruit.position.set(Math.cos(angle) * 1.15, trunkH + 0.8 + rand() * 1.1, Math.sin(angle) * 1.15);
      fruit.castShadow = false;
      tree.add(fruit);
    }
  }
  tree.scale.setScalar(scale);
  tree.rotation.y = rand() * Math.PI * 2;
  return tree;
}

/** Pinheiro cônico em camadas (contraste de silhueta nas expansões). */
export function createPine(seedValue = 1, scale = 1) {
  const rand = seeded(seedValue * 104729 + 7);
  const pine = new THREE.Group();
  const trunk = cylinder(0.13, 0.2, 0.9, PALETTE.woodDark, 9);
  trunk.position.y = 0.45;
  pine.add(trunk);
  const tones = [0x2f7d4f, 0x35895a, 0x2a7247];
  let y = 0.8;
  let r = 1.25;
  for (let i = 0; i < 3; i++) {
    const layer = cone(r, 1.5, tones[i % tones.length], 12, { flat: true, roughness: 0.95 });
    layer.position.y = y + 0.75;
    pine.add(layer);
    y += 0.95;
    r *= 0.72;
  }
  pine.scale.setScalar(scale * (0.9 + rand() * 0.35));
  return pine;
}

/** Arbusto arredondado, às vezes florido. */
export function createBush(seedValue = 1, scale = 1, flowers = true) {
  const rand = seeded(seedValue * 31 + 5);
  const bush = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const puff = sphere(0.42 + rand() * 0.22, LEAF_TONES[Math.floor(rand() * LEAF_TONES.length)], { flat: true, widthSeg: 11, heightSeg: 8 });
    puff.position.set((i - 1) * 0.45, 0.38 + rand() * 0.15, (rand() - 0.5) * 0.4);
    puff.scale.y = 0.75;
    bush.add(puff);
  }
  if (flowers) {
    const flowerTones = [0xf2785c, 0xf2b544, 0xffffff, 0xf2a7bb];
    for (let i = 0; i < 9; i++) {
      const flower = sphere(0.075, flowerTones[i % flowerTones.length], { roughness: 0.6, widthSeg: 8, heightSeg: 6 });
      flower.position.set((rand() - 0.5) * 1.3, 0.55 + rand() * 0.3, (rand() - 0.5) * 0.8);
      flower.castShadow = false;
      bush.add(flower);
    }
  }
  bush.scale.setScalar(scale);
  return bush;
}

/** Canteiro retangular com borda de pedra, terra e flores coloridas. */
export function createFlowerBed(w, d, seedValue = 1) {
  const rand = seeded(seedValue * 17 + 3);
  const bed = new THREE.Group();
  const border = roundedBox(w, 0.34, d, PALETTE.stone, 0.1);
  border.position.y = 0.17;
  const soil = box(w - 0.35, 0.3, d - 0.35, 0x6b4a30, { roughness: 1 });
  soil.position.y = 0.2;
  bed.add(border, soil);
  const tones = [0xf2785c, 0xf2b544, 0xf2a7bb, 0xffffff, 0xb388eb, 0xe94f64];
  const count = Math.round(w * d * 1.15);
  for (let i = 0; i < count; i++) {
    const x = (rand() - 0.5) * (w - 0.7);
    const z = (rand() - 0.5) * (d - 0.7);
    const leaf = sphere(0.19 + rand() * 0.09, LEAF_TONES[Math.floor(rand() * LEAF_TONES.length)], { flat: true, widthSeg: 9, heightSeg: 7 });
    leaf.position.set(x, 0.42, z);
    leaf.scale.y = 0.7;
    leaf.castShadow = false;
    const bloom = sphere(0.12 + rand() * 0.06, tones[Math.floor(rand() * tones.length)], { roughness: 0.55, widthSeg: 9, heightSeg: 7 });
    bloom.position.set(x, 0.58 + rand() * 0.12, z);
    bloom.castShadow = false;
    bed.add(leaf, bloom);
  }
  return bed;
}

/** Banco de praça com ripas de madeira e pés de ferro. */
export function createBench() {
  const bench = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const slat = roundedBox(1.9, 0.09, 0.16, PALETTE.wood, 0.04);
    slat.position.set(0, 0.52, -0.2 + i * 0.2);
    bench.add(slat);
  }
  for (let i = 0; i < 2; i++) {
    const back = roundedBox(1.9, 0.16, 0.08, PALETTE.wood, 0.04);
    back.position.set(0, 0.85 + i * 0.28, -0.34 - i * 0.05);
    back.rotation.x = -0.18;
    bench.add(back);
  }
  for (const side of [-0.8, 0.8]) {
    const legF = box(0.09, 0.52, 0.09, PALETTE.tealDark);
    legF.position.set(side, 0.26, 0.22);
    const legB = box(0.09, 1.15, 0.09, PALETTE.tealDark);
    legB.position.set(side, 0.57, -0.38);
    legB.rotation.x = -0.18;
    const arm = roundedBox(0.09, 0.07, 0.62, PALETTE.woodDark, 0.03);
    arm.position.set(side, 0.78, -0.05);
    bench.add(legF, legB, arm);
  }
  return bench;
}

/** Luminária de praça com globo aceso (brilho suave também de dia). */
export function createLamp() {
  const lamp = new THREE.Group();
  const base = cylinder(0.22, 0.3, 0.35, PALETTE.tealDark, 12);
  base.position.y = 0.17;
  const pole = cylinder(0.06, 0.08, 2.7, PALETTE.tealDark, 10);
  pole.position.y = 1.65;
  const collar = cylinder(0.13, 0.13, 0.12, PALETTE.gold, 12);
  collar.position.y = 2.95;
  const globe = sphere(0.3, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 0.55, roughness: 0.35 });
  globe.position.y = 3.32;
  globe.castShadow = false;
  const cap = cone(0.42, 0.3, PALETTE.teal, 12);
  cap.position.y = 3.68;
  lamp.add(base, pole, collar, globe, cap);
  return lamp;
}

/** Vaso grande com arbusto florido (entrada, frente de loja). */
export function createPlanter(seedValue = 1, scale = 1) {
  const planter = new THREE.Group();
  const pot = cylinder(0.52, 0.4, 0.7, PALETTE.terracotta, 14);
  pot.position.y = 0.35;
  const rim = cylinder(0.58, 0.58, 0.14, PALETTE.terracottaDark, 14);
  rim.position.y = 0.72;
  planter.add(pot, rim, at(createBush(seedValue, 1.05), 0, 0.72, 0));
  planter.scale.setScalar(scale);
  return planter;
}

/**
 * Fonte central da praça. Devolve { group, update(t) } — a água e os jatos
 * são animados pelo loop principal.
 */
export function createFountain() {
  const group = new THREE.Group();
  const basin = cylinder(3.3, 3.55, 0.85, PALETTE.stone, 28);
  basin.position.y = 0.42;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(3.3, 0.22, 12, 40),
    mat(0xe3d3b2),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.88;
  rim.castShadow = rim.receiveShadow = true;
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x4db8d9, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.88,
    emissive: 0x1a5f7a, emissiveIntensity: 0.25,
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(3.05, 36), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.78;
  water.receiveShadow = true;
  water.userData.noMerge = true;

  const pillar = cylinder(0.32, 0.5, 1.7, PALETTE.stone, 16);
  pillar.position.y = 1.55;
  const upperBowl = cylinder(1.25, 0.55, 0.42, 0xe3d3b2, 24);
  upperBowl.position.y = 2.5;
  const upperWater = new THREE.Mesh(new THREE.CircleGeometry(1.08, 28), waterMat);
  upperWater.rotation.x = -Math.PI / 2;
  upperWater.position.y = 2.72;
  const finial = sphere(0.3, PALETTE.gold, { roughness: 0.35 });
  finial.position.y = 3.15;
  const spout = cylinder(0.09, 0.13, 0.5, PALETTE.stone, 10);
  spout.position.y = 2.85;
  group.add(basin, rim, water, pillar, upperBowl, upperWater, spout, finial);

  // Jatos: cones translúcidos caindo da tigela superior para a bacia.
  const jetMat = new THREE.MeshStandardMaterial({
    color: 0xbfeaff, transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false,
  });
  const jets = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const jet = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.9, 8, 1, true), jetMat);
    jet.position.set(Math.cos(angle) * 1.7, 1.75, Math.sin(angle) * 1.7);
    jet.rotation.z = Math.cos(angle) * 0.5;
    jet.rotation.x = -Math.sin(angle) * 0.5;
    jet.userData.noMerge = true;
    jets.push(jet);
    group.add(jet);
  }
  // Espuma onde os jatos caem.
  const foam = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const puff = sphere(0.3, 0xffffff, { roughness: 0.4 });
    puff.position.set(Math.cos(angle) * 2.25, 0.82, Math.sin(angle) * 2.25);
    puff.scale.y = 0.4;
    puff.castShadow = false;
    puff.userData.noMerge = true;
    foam.push(puff);
    group.add(puff);
  }

  return {
    group,
    update(t) {
      water.position.y = 0.78 + Math.sin(t * 1.6) * 0.02;
      jets.forEach((jet, i) => {
        const pulse = 1 + Math.sin(t * 5 + i * 1.3) * 0.08;
        jet.scale.set(pulse, 1, pulse);
      });
      foam.forEach((puff, i) => {
        const s = 1 + Math.sin(t * 3.2 + i * 0.9) * 0.18;
        puff.scale.set(s, 0.4, s);
      });
    },
  };
}

/** Cerca de madeira ao longo de um segmento (áreas bloqueadas). */
export function createFence(length) {
  const fence = new THREE.Group();
  const posts = Math.max(2, Math.round(length / 2.9));
  for (let i = 0; i <= posts; i++) {
    const post = roundedBox(0.18, 1.25, 0.18, PALETTE.woodDark, 0.05);
    post.position.set(-length / 2 + (i / posts) * length, 0.62, 0);
    const cap = sphere(0.13, PALETTE.wood, {});
    cap.position.set(post.position.x, 1.3, 0);
    fence.add(post, cap);
  }
  for (const y of [0.45, 0.95]) {
    const rail = roundedBox(length, 0.13, 0.07, PALETTE.wood, 0.04);
    rail.position.y = y;
    fence.add(rail);
  }
  return fence;
}

/** Placa em poste duplo com texto (expansão, lote livre…). */
export function createSignPost({ title, subtitle = '', icon = null, width = 3.6, accent = '#d96c4f' }) {
  const group = new THREE.Group();
  const boardH = width * 0.3125;
  for (const side of [-width / 3, width / 3]) {
    const post = cylinder(0.07, 0.09, 1.7, PALETTE.woodDark, 9);
    post.position.set(side, 0.85, -0.06);
    group.add(post);
  }
  const frame = roundedBox(width + 0.18, boardH + 0.18, 0.12, PALETTE.woodDark, 0.06);
  frame.position.y = 1.7 + boardH / 2;
  const faceMat = signMaterial({ title, subtitle, icon, accent });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, boardH), faceMat);
  face.position.set(0, frame.position.y, 0.075);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(width, boardH), faceMat);
  back.position.set(0, frame.position.y, -0.075);
  back.rotation.y = Math.PI;
  group.add(frame, face, back);
  return group;
}

/** Bandeirinhas triangulares penduradas entre dois pontos (festa de abertura). */
export function createBunting(from, to, sag = 0.9, seedValue = 1) {
  const rand = seeded(seedValue * 53 + 11);
  const group = new THREE.Group();
  const colors = [PALETTE.coral, PALETTE.gold, PALETTE.teal, 0xf2a7bb, 0x7ec8e3];
  const segments = 16;
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = from.clone().lerp(to, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    points.push(p);
  }
  const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
  group.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x77502f })));
  const flagShape = new THREE.Shape();
  flagShape.moveTo(-0.22, 0);
  flagShape.lineTo(0.22, 0);
  flagShape.lineTo(0, -0.5);
  flagShape.closePath();
  const flagGeo = new THREE.ShapeGeometry(flagShape);
  const dir = to.clone().sub(from);
  const yaw = Math.atan2(dir.x, dir.z) + Math.PI / 2;
  for (let i = 1; i < segments; i++) {
    const flag = new THREE.Mesh(
      flagGeo,
      new THREE.MeshStandardMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide, roughness: 0.8 }),
    );
    flag.position.copy(points[i]);
    flag.rotation.y = yaw + (rand() - 0.5) * 0.25;
    flag.castShadow = true;
    group.add(flag);
  }
  return group;
}

/** Pedra decorativa arredondada. */
export function createRock(seedValue = 1, scale = 1) {
  const rand = seeded(seedValue * 97 + 1);
  const rock = sphere(0.5, 0xb8ab93, { flat: true, roughness: 1, widthSeg: 10, heightSeg: 7 });
  rock.scale.set(1 + rand() * 0.5, 0.55 + rand() * 0.3, 0.8 + rand() * 0.4);
  rock.rotation.y = rand() * Math.PI;
  rock.scale.multiplyScalar(scale);
  rock.position.y = 0.18 * scale;
  return rock;
}

/** Tufo de grama (cones fininhos) para quebrar o gramado chapado. */
export function createGrassTuft(seedValue = 1) {
  const rand = seeded(seedValue * 61 + 9);
  const tuft = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const blade = cone(0.09, 0.42 + rand() * 0.25, LEAF_TONES[Math.floor(rand() * LEAF_TONES.length)], 6, { flat: true });
    blade.position.set((rand() - 0.5) * 0.4, 0.22, (rand() - 0.5) * 0.4);
    blade.rotation.set((rand() - 0.5) * 0.5, 0, (rand() - 0.5) * 0.5);
    blade.castShadow = false;
    tuft.add(blade);
  }
  return tuft;
}
