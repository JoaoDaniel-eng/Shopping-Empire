// ─────────────────────────────────────────────────────────────────────────────
// Modelos 3D das decorações compráveis (Etapa 11).
//
// Cada objeto do catálogo (data/decorationConfig.js) tem modelo próprio,
// montado com as peças do cenário (props.js/materials.js) — nada de caixa ou
// cilindro genérico como decoração definitiva. Partes animadas (água,
// estrela girando, bandeirolas) são marcadas com userData.noMerge +
// userData.animated para o mundo animar sem custo de simulação; o resto é
// fundido por material ao posicionar (desempenho).
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { decorationDefById } from '../data/decorationConfig.js';
import {
  PALETTE, at, box, cone, cylinder, mat, roundedBox, signMaterial, sphere,
} from './materials.js';
import {
  createBench, createBunting, createBush, createFlowerBed, createGrassTuft,
  createLamp, createPlanter, createRock, createSignPost, createTree, seeded,
} from './props.js';

const WATER = () => new THREE.MeshStandardMaterial({
  color: 0x4db8d9, roughness: 0.15, transparent: true, opacity: 0.88,
  emissive: 0x1a5f7a, emissiveIntensity: 0.25,
});
const GOLD = { roughness: 0.3, metalness: 0.45 };

function animated(group, kind) {
  group.userData.noMerge = true;
  group.userData.animated = kind;
  return group;
}

function starMesh(radius, depth, material) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? radius * 0.44 : radius;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const star = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), material,
  );
  star.castShadow = true;
  return star;
}

function mulchRing(radius, color = 0x8a6a48) {
  const ring = cylinder(radius, radius + 0.12, 0.14, color, 20, { roughness: 1 });
  ring.position.y = 0.07;
  ring.castShadow = false;
  return ring;
}

function flowersAround(group, radius, count, seedValue, y = 0.22) {
  const rand = seeded(seedValue);
  const tones = [0xf2785c, 0xf2b544, 0xf2a7bb, 0xffffff];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rand() * 0.4;
    const flower = sphere(0.11, tones[i % tones.length], { roughness: 0.55 });
    flower.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    flower.castShadow = false;
    group.add(flower);
  }
}

// ── Árvores e plantas ────────────────────────────────────────────────────────

function arvoreSombra(seed) {
  const g = new THREE.Group();
  g.add(mulchRing(0.95));
  g.add(at(createTree(seed, 1.18), 0, 0.1, 0));
  g.add(at(createRock(seed + 3, 0.55), 0.85, 0.05, 0.55));
  g.add(at(createGrassTuft(seed + 5), -0.8, 0.1, -0.6));
  return g;
}

function arvoreFlorida(seed) {
  const g = new THREE.Group();
  const stones = new THREE.Mesh(
    new THREE.TorusGeometry(0.92, 0.13, 8, 22), mat(PALETTE.stone),
  );
  stones.rotation.x = Math.PI / 2;
  stones.position.y = 0.12;
  stones.castShadow = stones.receiveShadow = true;
  g.add(stones, mulchRing(0.85, 0x9a7a55));
  g.add(at(createTree(seed, 1.05, true), 0, 0.1, 0));
  flowersAround(g, 0.78, 9, seed + 7);
  return g;
}

function palmeiraImperial(seed) {
  const g = new THREE.Group();
  const sand = cylinder(0.95, 1.05, 0.16, 0xe8d9ae, 20, { roughness: 1 });
  sand.position.y = 0.08;
  sand.castShadow = false;
  g.add(sand);
  // Tronco levemente curvado em segmentos com anéis.
  let x = 0;
  let y = 0;
  for (let i = 0; i < 6; i++) {
    const seg = cylinder(0.17 - i * 0.012, 0.2 - i * 0.012, 0.85, 0x9a7a55, 10);
    x += i * 0.045;
    seg.position.set(x, y + 0.42, 0);
    seg.rotation.z = -0.09;
    g.add(seg);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19 - i * 0.012, 0.035, 6, 14), mat(PALETTE.woodDark));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y + 0.82, 0);
    g.add(ring);
    y += 0.8;
  }
  const topX = x + 0.25;
  const rand = seeded(seed);
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + rand() * 0.3;
    const frond = cone(0.34, 2.5, i % 2 ? 0x4e9e45 : 0x5cab4e, 7, { flat: true, roughness: 0.95 });
    frond.scale.z = 0.32;
    frond.position.set(
      topX + Math.cos(angle) * 1.05, y + 0.42, Math.sin(angle) * 1.05,
    );
    frond.rotation.set(Math.sin(angle) * 1.15, 0, -Math.cos(angle) * 1.15);
    g.add(frond);
  }
  for (let i = 0; i < 4; i++) {
    const coconut = sphere(0.17, 0x8a6a3a, { roughness: 0.8 });
    coconut.position.set(topX + (i % 2 ? 0.24 : -0.24), y - 0.05, i < 2 ? 0.22 : -0.22);
    g.add(coconut);
  }
  g.add(at(createRock(seed + 2, 0.6), -0.75, 0.05, 0.6));
  g.add(at(createBush(seed + 4, 0.8), 0.8, 0.1, -0.65));
  return g;
}

// ── Jardins ──────────────────────────────────────────────────────────────────

function canteiroFlores(seed) {
  const g = new THREE.Group();
  g.add(createFlowerBed(2.8, 1.8, seed));
  g.add(at(createGrassTuft(seed + 1), -1.25, 0, 0.75));
  g.add(at(createGrassTuft(seed + 2), 1.25, 0, -0.75));
  return g;
}

function jardimBorboletas(seed) {
  const g = new THREE.Group();
  g.add(createFlowerBed(3.8, 2.6, seed));
  g.add(at(createBush(seed + 3, 1.25), -1.55, 0.25, -0.85));
  g.add(at(createBush(seed + 4, 1.1), 1.55, 0.25, 0.85));
  g.add(at(createRock(seed + 5, 0.8), 1.5, 0.1, -0.95));
  g.add(at(createRock(seed + 6, 0.6), -1.5, 0.1, 0.95));
  // Borboletas decorativas em hastes finas, balançando de leve.
  const butterflies = new THREE.Group();
  const tones = [0xf2785c, 0x7ec8e3, 0xf2b544];
  [[-0.9, 0.3], [0.4, -0.5], [1.1, 0.55]].forEach(([x, z], i) => {
    const stem = cylinder(0.025, 0.025, 1.15, PALETTE.tealDark, 6);
    stem.position.set(x, 0.85, z);
    butterflies.add(stem);
    const body = sphere(0.07, PALETTE.ink);
    body.scale.set(0.7, 0.7, 1.8);
    body.position.set(x, 1.48, z);
    butterflies.add(body);
    for (const side of [-1, 1]) {
      const wing = sphere(0.22, tones[i], { roughness: 0.6 });
      wing.scale.set(1.25, 0.14, 0.85);
      wing.position.set(x + side * 0.24, 1.55, z);
      wing.rotation.z = side * 0.45;
      butterflies.add(wing);
    }
  });
  g.add(animated(butterflies, 'sway'));
  return g;
}

// ── Bancos e descanso ────────────────────────────────────────────────────────

function bancoMadeira() {
  const g = new THREE.Group();
  const pad = roundedBox(2.3, 0.12, 1.25, 0xe3d3b2, 0.05);
  pad.position.y = 0.06;
  pad.castShadow = false;
  g.add(pad, at(createBench(), 0, 0.1, 0));
  return g;
}

function bancoCurvo(seed) {
  const g = new THREE.Group();
  const pad = cylinder(1.7, 1.8, 0.14, 0xe3d3b2, 26, { roughness: 0.95 });
  pad.position.y = 0.07;
  pad.castShadow = false;
  g.add(pad);
  g.add(at(createPlanter(seed, 1.25), 0, 0.12, -0.25));
  // Assento curvo em segmentos ao redor do vaso, com encosto.
  for (let i = 0; i < 7; i++) {
    const angle = Math.PI * (0.12 + (i / 6) * 0.76);
    const x = Math.cos(angle) * 1.32;
    const z = Math.sin(angle) * 1.32 - 0.25;
    const seat = roundedBox(0.62, 0.1, 0.5, PALETTE.wood, 0.04);
    seat.position.set(x, 0.52, z);
    seat.rotation.y = -angle + Math.PI / 2;
    const back = roundedBox(0.62, 0.42, 0.08, PALETTE.wood, 0.04);
    back.position.set(Math.cos(angle) * 1.58, 0.85, Math.sin(angle) * 1.58 - 0.25);
    back.rotation.y = -angle + Math.PI / 2;
    back.rotation.x = 0.12;
    const leg = box(0.09, 0.5, 0.4, PALETTE.tealDark);
    leg.position.set(x, 0.27, z);
    leg.rotation.y = -angle + Math.PI / 2;
    g.add(seat, back, leg);
  }
  return g;
}

function bancoBalanco(seed) {
  const g = new THREE.Group();
  for (const side of [-1, 1]) {
    for (const sz of [-0.55, 0.55]) {
      const post = roundedBox(0.16, 2.6, 0.16, PALETTE.woodDark, 0.05);
      post.position.set(side * 1.35, 1.3, sz);
      post.rotation.x = sz > 0 ? 0.16 : -0.16;
      g.add(post);
    }
    const brace = roundedBox(0.12, 0.12, 1.35, PALETTE.woodDark, 0.04);
    brace.position.set(side * 1.35, 0.35, 0);
    g.add(brace);
  }
  const beam = roundedBox(3.1, 0.18, 0.2, PALETTE.woodDark, 0.06);
  beam.position.y = 2.62;
  g.add(beam);
  // Trepadeira sobre a viga.
  const rand = seeded(seed);
  for (let i = 0; i < 9; i++) {
    const leaf = sphere(0.24 + rand() * 0.14, i % 3 ? 0x5cab4e : 0xf2a7bb, { flat: true });
    leaf.position.set(-1.35 + i * 0.34, 2.78 + rand() * 0.12, (rand() - 0.5) * 0.4);
    leaf.scale.y = 0.7;
    g.add(leaf);
  }
  // Assento pendurado por correntes (balança de leve).
  const swing = new THREE.Group();
  swing.position.y = 2.55;
  for (const side of [-0.85, 0.85]) {
    for (const sz of [-0.3, 0.3]) {
      const chain = cylinder(0.03, 0.03, 1.85, PALETTE.ink, 6);
      chain.position.set(side, -0.92, sz);
      swing.add(chain);
    }
  }
  for (let i = 0; i < 3; i++) {
    const slat = roundedBox(1.95, 0.09, 0.17, PALETTE.wood, 0.04);
    slat.position.set(0, -1.88, -0.2 + i * 0.2);
    swing.add(slat);
  }
  for (let i = 0; i < 2; i++) {
    const back = roundedBox(1.95, 0.17, 0.08, PALETTE.wood, 0.04);
    back.position.set(0, -1.55 + i * 0.3, -0.36 - i * 0.05);
    back.rotation.x = -0.16;
    swing.add(back);
  }
  g.add(animated(swing, 'swing'));
  return g;
}

// ── Iluminação ───────────────────────────────────────────────────────────────

function posteLuminaria(seed) {
  const g = new THREE.Group();
  g.add(mulchRing(0.55, 0xd8c8a8));
  g.add(createLamp());
  flowersAround(g, 0.48, 6, seed, 0.18);
  return g;
}

function luminariaDupla(seed) {
  const g = new THREE.Group();
  g.add(at(createPlanter(seed, 0.95), 0, 0, 0));
  const pole = cylinder(0.07, 0.1, 3.4, PALETTE.tealDark, 10);
  pole.position.y = 1.7 + 0.55;
  g.add(pole);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.055, 8, 16, Math.PI / 2), mat(PALETTE.tealDark),
    );
    arm.position.set(side * 0.55, 3.95, 0);
    arm.rotation.z = side > 0 ? 0 : Math.PI / 2;
    arm.castShadow = true;
    g.add(arm);
    const globe = sphere(0.3, 0xfff2cf, {
      emissive: 0xffdf9e, emissiveIntensity: 0.85, roughness: 0.35,
    });
    globe.position.set(side * 1.1, 3.82, 0);
    globe.castShadow = false;
    const cap = cone(0.42, 0.3, PALETTE.teal, 12);
    cap.position.set(side * 1.1, 4.18, 0);
    g.add(globe, cap);
  }
  const finial = sphere(0.16, PALETTE.gold, GOLD);
  finial.position.y = 4.32;
  g.add(finial);
  return g;
}

// ── Fontes e água ────────────────────────────────────────────────────────────

function fontePequena(seed) {
  const g = new THREE.Group();
  const basin = cylinder(1.55, 1.72, 0.72, PALETTE.stone, 24);
  basin.position.y = 0.36;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.17, 10, 32), mat(0xe3d3b2));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.74;
  rim.castShadow = rim.receiveShadow = true;
  g.add(basin, rim);
  const waterGroup = new THREE.Group();
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.42, 28), WATER());
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.66;
  waterGroup.add(water);
  const rand = seeded(seed);
  for (let i = 0; i < 9; i++) {
    const coin = cylinder(0.09, 0.09, 0.03, PALETTE.gold, 10, GOLD);
    const angle = rand() * Math.PI * 2;
    coin.position.set(Math.cos(angle) * rand() * 1.1, 0.68, Math.sin(angle) * rand() * 1.1);
    waterGroup.add(coin);
  }
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const jet = new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 1.15, 7, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0xbfeaff, transparent: true, opacity: 0.55, depthWrite: false,
      }),
    );
    jet.position.set(Math.cos(angle) * 0.82, 1.25, Math.sin(angle) * 0.82);
    jet.rotation.z = Math.cos(angle) * 0.45;
    jet.rotation.x = -Math.sin(angle) * 0.45;
    waterGroup.add(jet);
  }
  g.add(animated(waterGroup, 'water'));
  const pillar = cylinder(0.2, 0.34, 1.25, PALETTE.stone, 14);
  pillar.position.y = 1.2;
  const bowl = cylinder(0.78, 0.34, 0.32, 0xe3d3b2, 20);
  bowl.position.y = 1.92;
  const finial = sphere(0.2, PALETTE.gold, GOLD);
  finial.position.y = 2.32;
  g.add(pillar, bowl, finial);
  flowersAround(g, 1.85, 8, seed + 3, 0.16);
  return g;
}

function espelhoDagua(seed) {
  const g = new THREE.Group();
  const borderMat = PALETTE.stone;
  for (const side of [-1, 1]) {
    const long = roundedBox(4.4, 0.42, 0.4, borderMat, 0.1);
    long.position.set(0, 0.21, side * 1.4);
    const short = roundedBox(0.4, 0.42, 2.4, borderMat, 0.1);
    short.position.set(side * 2.0, 0.21, 0);
    g.add(long, short);
  }
  const waterGroup = new THREE.Group();
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 2.5), WATER());
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.34;
  waterGroup.add(water);
  const rand = seeded(seed);
  for (let i = 0; i < 6; i++) {
    const pad = cylinder(0.3 + rand() * 0.18, 0.3, 0.05, 0x3f8f3c, 12, { roughness: 0.9 });
    pad.position.set((rand() - 0.5) * 3.2, 0.38, (rand() - 0.5) * 1.8);
    waterGroup.add(pad);
    if (i % 2 === 0) {
      const lotus = cone(0.14, 0.22, 0xf2a7bb, 8);
      lotus.position.set(pad.position.x, 0.5, pad.position.z);
      waterGroup.add(lotus);
    }
  }
  g.add(animated(waterGroup, 'water'));
  // Queda suave entre pedras no fundo.
  g.add(at(createRock(seed + 2, 1.15), -1.7, 0.25, -1.05));
  g.add(at(createRock(seed + 3, 0.85), -1.15, 0.55, -1.15));
  g.add(at(createRock(seed + 4, 0.7), 1.8, 0.15, 1.05));
  g.add(at(createBush(seed + 5, 0.95), 1.95, 0.3, -1.1));
  g.add(at(createGrassTuft(seed + 6), -1.95, 0.35, 1.1));
  return g;
}

// ── Lixeiras ─────────────────────────────────────────────────────────────────

function lixeiraParque() {
  const g = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    const slat = roundedBox(0.16, 0.95, 0.07, PALETTE.wood, 0.03);
    slat.position.set(Math.cos(angle) * 0.36, 0.55, Math.sin(angle) * 0.36);
    slat.rotation.y = -angle + Math.PI / 2;
    g.add(slat);
  }
  for (const y of [0.22, 0.92]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.045, 8, 22), mat(PALETTE.tealDark));
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    band.castShadow = true;
    g.add(band);
  }
  const bag = cylinder(0.34, 0.3, 0.22, 0x3a3f44, 14, { roughness: 0.95 });
  bag.position.y = 1.08;
  const lid = cone(0.48, 0.3, PALETTE.teal, 16);
  lid.position.y = 1.38;
  const knob = sphere(0.09, PALETTE.gold, GOLD);
  knob.position.y = 1.58;
  g.add(bag, lid, knob);
  return g;
}

function lixeiraReciclagem() {
  const g = new THREE.Group();
  const pad = roundedBox(2.1, 0.12, 1.05, 0xe3d3b2, 0.05);
  pad.position.y = 0.06;
  pad.castShadow = false;
  g.add(pad);
  const colors = [0x3a9ad9, 0x7cc464, 0xf2b544];
  colors.forEach((color, i) => {
    const x = (i - 1) * 0.64;
    const bin = roundedBox(0.56, 1.0, 0.56, color, 0.09, { roughness: 0.6 });
    bin.position.set(x, 0.62, 0);
    const lid = roundedBox(0.62, 0.13, 0.62, PALETTE.ink, 0.05);
    lid.position.set(x, 1.18, 0);
    const slot = box(0.34, 0.09, 0.05, 0x22262b);
    slot.position.set(x, 0.92, 0.3);
    g.add(bin, lid, slot);
  });
  const sign = createSignPost({
    title: 'Recicle', subtitle: 'praça limpa', width: 1.7, accent: '#2e7d7b',
  });
  sign.scale.setScalar(0.72);
  sign.position.set(0, 0.1, -0.42);
  g.add(sign);
  return g;
}

// ── Placas ───────────────────────────────────────────────────────────────────

function placaBoasVindas(seed) {
  const g = new THREE.Group();
  const sign = createSignPost({
    title: 'Bem-vindo!', subtitle: 'Shopping Empire', width: 2.7, accent: '#2e7d7b',
  });
  sign.position.y = 0.05;
  g.add(sign);
  g.add(at(createPlanter(seed, 0.95), -1.25, 0, 0.25));
  g.add(at(createPlanter(seed + 1, 0.95), 1.25, 0, 0.25));
  g.add(at(createFlowerBed(2.4, 0.8, seed + 2), 0, 0, 0.45));
  return g;
}

function totemDirecional() {
  const g = new THREE.Group();
  const base = cylinder(0.55, 0.7, 0.4, PALETTE.stone, 16);
  base.position.y = 0.2;
  const pole = cylinder(0.09, 0.12, 3.1, PALETTE.tealDark, 10);
  pole.position.y = 1.95;
  g.add(base, pole);
  const arrows = [
    { label: 'Lojas', color: 0xe2603f, ry: 0.4, y: 3.25 },
    { label: 'Praça', color: 0x2e7d7b, ry: -2.2, y: 2.75 },
    { label: 'Lazer', color: 0xf2a03d, ry: 2.5, y: 2.25 },
  ];
  for (const arrow of arrows) {
    const board = new THREE.Group();
    const plank = roundedBox(1.55, 0.34, 0.09, arrow.color, 0.05);
    plank.position.x = 0.72;
    const tip = cone(0.24, 0.42, arrow.color, 4);
    tip.rotation.z = -Math.PI / 2;
    tip.rotation.y = Math.PI / 4;
    tip.scale.z = 0.35;
    tip.position.x = 1.68;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.3),
      signMaterial({ title: arrow.label, accent: '#2e7d7b' }),
    );
    face.position.set(0.72, 0, 0.055);
    board.add(plank, tip, face);
    board.position.y = arrow.y;
    board.rotation.y = arrow.ry;
    g.add(board);
  }
  const ball = sphere(0.2, PALETTE.gold, GOLD);
  ball.position.y = 3.68;
  g.add(ball);
  flowersAround(g, 0.62, 7, 991, 0.42);
  return g;
}

// ── Esculturas e monumentos ──────────────────────────────────────────────────

function esculturaEsfera() {
  const g = new THREE.Group();
  const pedestal = cylinder(0.85, 1.05, 0.85, PALETTE.stone, 18);
  pedestal.position.y = 0.42;
  const top = cylinder(0.95, 0.95, 0.16, PALETTE.cream, 18);
  top.position.y = 0.92;
  g.add(pedestal, top);
  const rings = new THREE.Group();
  rings.position.y = 2.05;
  const ringDefs = [
    { r: 0.95, mat: mat(PALETTE.gold, GOLD), rot: [0, 0, 0] },
    { r: 0.82, mat: mat(PALETTE.teal, { roughness: 0.4, metalness: 0.3 }), rot: [Math.PI / 2.4, 0.5, 0] },
    { r: 0.68, mat: mat(PALETTE.coral, { roughness: 0.4, metalness: 0.3 }), rot: [0.6, Math.PI / 2.2, 0.4] },
  ];
  for (const def of ringDefs) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(def.r, 0.09, 10, 36), def.mat);
    ring.rotation.set(...def.rot);
    ring.castShadow = true;
    rings.add(ring);
  }
  const core = sphere(0.34, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 0.7 });
  rings.add(core);
  g.add(animated(rings, 'spin-slow'));
  flowersAround(g, 1.15, 8, 733, 0.16);
  return g;
}

function esculturaEstrela() {
  const g = new THREE.Group();
  const pedestal = cylinder(1.0, 1.25, 1.25, PALETTE.tealDark, 18);
  pedestal.position.y = 0.62;
  const top = cylinder(1.14, 1.14, 0.2, PALETTE.gold, 18, GOLD);
  top.position.y = 1.34;
  const mast = cylinder(0.08, 0.12, 1.3, PALETTE.woodDark, 9);
  mast.position.y = 2.05;
  g.add(pedestal, top, mast);
  const star = starMesh(1.15, 0.3, mat(PALETTE.gold, {
    ...GOLD, emissive: 0xcc8800, emissiveIntensity: 0.5,
  }));
  star.position.set(0, 3.55, -0.15);
  g.add(animated(star, 'spin'));
  const sign = createSignPost({
    title: 'Estrela do shopping', subtitle: 'reputação prestigiada',
    width: 2.5, accent: '#d99a26',
  });
  sign.scale.setScalar(0.8);
  sign.position.set(0, 0, 1.25);
  g.add(sign);
  return g;
}

function monumentoImperial(seed) {
  const g = new THREE.Group();
  const step1 = roundedBox(3.9, 0.35, 3.9, PALETTE.stone, 0.08);
  step1.position.y = 0.17;
  const step2 = roundedBox(3.1, 0.35, 3.1, 0xe3d3b2, 0.08);
  step2.position.y = 0.52;
  g.add(step1, step2);
  const obelisk = cylinder(0.42, 0.78, 4.6, PALETTE.cream, 4, { roughness: 0.7 });
  obelisk.rotation.y = Math.PI / 4;
  obelisk.position.y = 2.95;
  const collar = roundedBox(1.35, 0.4, 1.35, PALETTE.teal, 0.08);
  collar.position.y = 0.9;
  const cap = cone(0.62, 0.85, PALETTE.gold, 4, GOLD);
  cap.rotation.y = Math.PI / 4;
  cap.position.y = 5.65;
  g.add(obelisk, collar, cap);
  const star = starMesh(0.72, 0.22, mat(PALETTE.gold, {
    ...GOLD, emissive: 0xcc8800, emissiveIntensity: 0.55,
  }));
  star.position.set(0, 6.55, -0.11);
  g.add(animated(star, 'spin'));
  // Mini fonte ao redor da base + vasos nos cantos.
  const waterRing = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.3, 8, 36), WATER());
  waterRing.rotation.x = Math.PI / 2;
  waterRing.position.y = 0.78;
  g.add(animated(waterRing, 'water'));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      g.add(at(createPlanter(seed + sx * 3 + sz, 0.9), sx * 1.75, 0.3, sz * 1.75));
    }
  }
  return g;
}

// ── Temáticas ────────────────────────────────────────────────────────────────

function bandeirolasFesta(seed) {
  const g = new THREE.Group();
  const posts = [[-1.7, -1.7], [1.7, -1.7], [1.7, 1.7], [-1.7, 1.7]];
  for (const [x, z] of posts) {
    const base = cylinder(0.3, 0.42, 0.4, PALETTE.terracotta, 12);
    base.position.set(x, 0.2, z);
    const pole = cylinder(0.06, 0.09, 4.3, PALETTE.woodDark, 9);
    pole.position.set(x, 2.15, z);
    const ball = sphere(0.17, PALETTE.gold, GOLD);
    ball.position.set(x, 4.45, z);
    g.add(base, pole, ball);
  }
  const strings = new THREE.Group();
  const top = ([x, z]) => new THREE.Vector3(x, 4.3, z);
  const spans = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  spans.forEach(([a, b], i) => {
    strings.add(createBunting(top(posts[a]), top(posts[b]), i < 4 ? 0.6 : 0.85, seed + i));
    for (let j = 1; j < 8; j++) {
      const t = j / 8;
      const p = top(posts[a]).lerp(top(posts[b]), t);
      p.y -= Math.sin(t * Math.PI) * (i < 4 ? 0.6 : 0.85) + 0.1;
      const bulb = sphere(0.1, 0xffe9a8, { emissive: 0xffc65c, emissiveIntensity: 1.2 });
      bulb.position.copy(p);
      bulb.castShadow = false;
      strings.add(bulb);
    }
  });
  g.add(animated(strings, 'sway'));
  g.add(at(createFlowerBed(2.2, 1.1, seed + 9), 0, 0, 0));
  return g;
}

function arcoFloral(seed) {
  const g = new THREE.Group();
  for (const side of [-1, 1]) {
    const pillarBase = roundedBox(0.95, 0.55, 0.95, PALETTE.terracotta, 0.1);
    pillarBase.position.set(side * 1.85, 0.27, 0);
    const pillar = roundedBox(0.62, 3.3, 0.62, PALETTE.cream, 0.1);
    pillar.position.set(side * 1.85, 2.15, 0);
    g.add(pillarBase, pillar);
    g.add(at(createPlanter(seed + side, 1.05), side * 1.85, 0, 0.75));
    // Trepadeira subindo o pilar.
    const rand = seeded(seed + side * 17);
    for (let i = 0; i < 8; i++) {
      const leaf = sphere(0.24 + rand() * 0.12, i % 3 ? 0x5cab4e : 0xf2a7bb, { flat: true });
      const angle = rand() * Math.PI * 2;
      leaf.position.set(
        side * 1.85 + Math.cos(angle) * 0.38, 0.8 + i * 0.38, Math.sin(angle) * 0.38,
      );
      leaf.scale.y = 0.75;
      g.add(leaf);
    }
  }
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(1.85, 0.17, 10, 32, Math.PI), mat(PALETTE.woodDark),
  );
  arch.position.y = 3.8;
  arch.castShadow = true;
  g.add(arch);
  const rand = seeded(seed + 31);
  for (let i = 0; i <= 14; i++) {
    const angle = (i / 14) * Math.PI;
    const leaf = sphere(0.3 + rand() * 0.13, i % 3 ? 0x4e9e45 : 0xf2a7bb, { flat: true });
    leaf.position.set(
      Math.cos(angle) * 1.85, 3.8 + Math.sin(angle) * 1.85, (rand() - 0.5) * 0.4,
    );
    leaf.scale.y = 0.78;
    g.add(leaf);
    if (i % 3 === 1) {
      const lantern = sphere(0.15, 0xfff2cf, {
        emissive: 0xffdf9e, emissiveIntensity: 1.1,
      });
      lantern.position.set(Math.cos(angle) * 1.85, 3.35 + Math.sin(angle) * 1.85, 0);
      lantern.castShadow = false;
      g.add(lantern);
    }
  }
  return g;
}

// ── Paisagismo ───────────────────────────────────────────────────────────────

function pedraJardim(seed) {
  const g = new THREE.Group();
  g.add(mulchRing(1.05, 0xa8c686));
  g.add(at(createRock(seed, 1.25), -0.45, 0.12, -0.25));
  g.add(at(createRock(seed + 1, 0.9), 0.55, 0.1, 0.35));
  g.add(at(createRock(seed + 2, 0.65), 0.25, 0.08, -0.6));
  g.add(at(createBush(seed + 3, 0.95), -0.85, 0.1, 0.55));
  g.add(at(createGrassTuft(seed + 4), 0.9, 0.1, -0.45));
  flowersAround(g, 0.95, 7, seed + 5, 0.2);
  return g;
}

function pergoladoVideira(seed) {
  const g = new THREE.Group();
  const deck = roundedBox(4.4, 0.16, 3.4, 0xd9b98c, 0.06);
  deck.position.y = 0.08;
  deck.castShadow = false;
  g.add(deck);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = roundedBox(0.2, 2.9, 0.2, PALETTE.woodDark, 0.05);
      post.position.set(sx * 1.95, 1.45, sz * 1.4);
      g.add(post);
      g.add(at(createPlanter(seed + sx * 2 + sz, 0.85), sx * 1.95, 0.12, sz * 1.4));
    }
  }
  for (const sz of [-1, 1]) {
    const beam = roundedBox(4.5, 0.18, 0.22, PALETTE.woodDark, 0.05);
    beam.position.set(0, 2.95, sz * 1.4);
    g.add(beam);
  }
  for (let i = 0; i < 7; i++) {
    const slat = roundedBox(0.16, 0.12, 3.3, PALETTE.wood, 0.04);
    slat.position.set(-1.95 + i * 0.65, 3.12, 0);
    g.add(slat);
  }
  // Videira cobrindo parte do teto, com flores e luzinhas penduradas.
  const rand = seeded(seed + 41);
  for (let i = 0; i < 22; i++) {
    const leaf = sphere(0.3 + rand() * 0.16, i % 4 ? 0x5cab4e : 0xf2a7bb, { flat: true });
    leaf.position.set((rand() - 0.5) * 4.1, 3.28 + rand() * 0.18, (rand() - 0.5) * 2.9);
    leaf.scale.y = 0.62;
    g.add(leaf);
  }
  for (let i = 0; i < 6; i++) {
    const bulb = sphere(0.11, 0xffe9a8, { emissive: 0xffc65c, emissiveIntensity: 1.1 });
    bulb.position.set(-1.7 + i * 0.68, 2.68, (i % 2 ? 1.05 : -1.05));
    bulb.castShadow = false;
    g.add(bulb);
  }
  const benchA = createBench();
  benchA.position.set(0, 0.16, 0.95);
  benchA.rotation.y = Math.PI;
  const benchB = createBench();
  benchB.position.set(0, 0.16, -0.95);
  g.add(benchA, benchB);
  return g;
}

const BUILDERS = {
  'arvore-sombra': arvoreSombra,
  'arvore-florida': arvoreFlorida,
  'palmeira-imperial': palmeiraImperial,
  'canteiro-flores': canteiroFlores,
  'jardim-borboletas': jardimBorboletas,
  'banco-madeira': bancoMadeira,
  'banco-curvo': bancoCurvo,
  'banco-balanco': bancoBalanco,
  'poste-luminaria': posteLuminaria,
  'luminaria-dupla': luminariaDupla,
  'fonte-pequena': fontePequena,
  'espelho-dagua': espelhoDagua,
  'lixeira-parque': lixeiraParque,
  'lixeira-reciclagem': lixeiraReciclagem,
  'placa-boas-vindas': placaBoasVindas,
  'totem-direcional': totemDirecional,
  'escultura-esfera': esculturaEsfera,
  'escultura-estrela': esculturaEstrela,
  'monumento-imperial': monumentoImperial,
  'bandeirolas-festa': bandeirolasFesta,
  'arco-floral': arcoFloral,
  'pedra-jardim': pedraJardim,
  'pergolado-videira': pergoladoVideira,
};

/**
 * Modelo 3D de uma decoração do catálogo. `seed` varia o modelo entre
 * exemplares do mesmo tipo (árvores/canteiros não são clones perfeitos).
 */
export function createDecorationModel(defOrId, seed = 1) {
  const def = typeof defOrId === 'string' ? decorationDefById(defOrId) : defOrId;
  const builder = BUILDERS[def?.id];
  if (!builder) return new THREE.Group();
  const group = builder(seed * 131 + def.id.length * 17);
  group.userData.decorationTypeId = def.id;
  group.traverse((child) => {
    if (child.isMesh && child.castShadow === undefined) child.castShadow = true;
  });
  return group;
}
