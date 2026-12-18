// ─────────────────────────────────────────────────────────────────────────────
// Modelos 3D dos estabelecimentos (Prompt 02).
//
// Cada loja tem arquitetura própria — telhado, fachada, placa, porta/vitrine,
// elemento-assinatura e decoração diferentes — montada a partir de peças
// compartilhadas (vitrine, toldo, placa, telhados) + peças exclusivas do tipo.
// Nada de duplicar a mesma caixa trocando a cor. O Café Aurora continua sendo
// o modelo detalhado de store.js; aqui ficam os outros 10 tipos do catálogo.
//
// Convenções (iguais ao Café Aurora): frente para +z, base em y=0, prédio de
// ~10,8 × 6,8 dentro do lote de 15 × 12, terraço/assinatura na frente sem
// invadir o caminho. Materiais são cacheados em materials.js para segurar o
// desempenho com o mapa cheio.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import {
  PALETTE, at, box, cone, cylinder, mat, roundedBox, signMaterial, sphere, stripesTexture,
} from './materials.js';
import { createBush, createPlanter } from './props.js';
import { createFirstStore, framedWindow, glassPanel, terraceTable } from './store.js';
import { mergeStaticGroup } from './mergeStatic.js';
import { ATTRACTION_STYLES, createAttractionModel } from './attractionModels.js';
import { brandOf, sizeOf } from '../data/commercialConfig.js';

const W = 10.8; // largura do prédio
const D = 6.8; // profundidade
const BASE = 0.5; // altura do plinto

const noShadow = (obj) => obj.traverse((o) => { o.castShadow = false; });

// ── Peças compartilhadas ─────────────────────────────────────────────────────

/** Placa principal com nome, tipo e ícone da loja. */
function storeSign(def, { width = 6.4, bg = '#fff3df', fg = '#4a3428' } = {}) {
  const group = new THREE.Group();
  const board = roundedBox(width, 1.85, 0.22, PALETTE.woodDark, 0.1);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.25, 1.65),
    signMaterial({
      title: brandOf(def.id).name, subtitle: def.kind.toLowerCase(),
      icon: def.model.icon, accent: def.model.accent, bg, fg,
      // Logotipo da marca fictícia na fachada (Etapa 18).
      logo: {
        monogram: brandOf(def.id).logo, shape: brandOf(def.id).shape,
        primary: brandOf(def.id).primary, secondary: brandOf(def.id).secondary,
      },
    }),
  );
  face.position.z = 0.13;
  group.add(board, face);
  return group;
}

/** Toldo listrado inclinado com borda ondulada (como o do Café Aurora). */
function stripedAwning(colorA, colorB, width = W - 0.4) {
  const group = new THREE.Group();
  const top = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.1, 1.9),
    new THREE.MeshStandardMaterial({ map: stripesTexture(colorA, colorB, 14), roughness: 0.85 }),
  );
  top.castShadow = top.receiveShadow = true;
  top.rotation.x = 0.42;
  top.position.set(0, 0.37, 0.85);
  group.add(top);
  const scallops = Math.round(width / 0.72);
  for (let i = 0; i <= scallops; i++) {
    const scallop = sphere(0.24, i % 2 ? PALETTE.cream : new THREE.Color(colorA).getHex(), { roughness: 0.85 });
    scallop.scale.set(1, 0.55, 0.5);
    scallop.position.set(-width / 2 + 0.4 + i * ((width - 0.8) / scallops), 0, 1.72);
    group.add(scallop);
  }
  return group;
}

/**
 * Fachada de vidro com caixilhos, porta de entrada e interior visível.
 * `interior(group)` monta balcão/prateleiras atrás do vidro.
 */
function storefront({ frame, doorX = 1.4, doorColor = null, glassTint = null, interior = null, backColor = 0xf7d9ae }) {
  const group = new THREE.Group();
  const frontZ = D / 2 + 0.02;

  // Interior quente atrás da vitrine.
  const inside = new THREE.Group();
  const backWall = box(W - 1.2, 3.6, 0.15, backColor);
  backWall.position.set(0, 2.3, D / 2 - 1.7);
  inside.add(backWall);
  interior?.(inside);
  noShadow(inside);
  group.add(inside);

  const glassMat = glassTint
    ? new THREE.MeshStandardMaterial({
      color: glassTint, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.62,
    })
    : null;
  const makeGlass = (w, h) => {
    const panel = glassPanel(w, h);
    if (glassMat) panel.material = glassMat;
    return panel;
  };
  const leftW = doorX + W / 2 - 1.1;
  const rightW = W / 2 - doorX - 1.1;
  const glassLeft = makeGlass(leftW, 2.7);
  glassLeft.position.set(-W / 2 + leftW / 2 + 0.15, 2.25, frontZ);
  const glassRight = makeGlass(rightW, 2.7);
  glassRight.position.set(W / 2 - rightW / 2 - 0.15, 2.25, frontZ);
  group.add(glassLeft, glassRight);
  for (let x = -W / 2 + 0.2; x <= W / 2 - 0.1; x += 1.32) {
    if (Math.abs(x - doorX) < 0.95) continue;
    const mullion = box(0.13, 2.85, 0.1, frame);
    mullion.position.set(x, 2.25, frontZ + 0.03);
    group.add(mullion);
  }
  for (const y of [0.82, 3.68]) {
    const rail = box(W - 0.1, 0.16, 0.12, frame);
    rail.position.set(0, y, frontZ + 0.03);
    group.add(rail);
  }
  // Porta com moldura, vidro, maçaneta dourada, degrau e tapete.
  const doorFrame = roundedBox(1.7, 3.0, 0.16, doorColor ?? frame, 0.06);
  doorFrame.position.set(doorX, 2.3, frontZ + 0.02);
  const doorGlass = makeGlass(1.35, 2.55);
  doorGlass.position.set(doorX, 2.42, frontZ + 0.12);
  const handle = cylinder(0.045, 0.045, 0.85, PALETTE.gold, 10, { roughness: 0.35 });
  handle.position.set(doorX + 0.57, 2.15, frontZ + 0.24);
  const step = roundedBox(2.3, 0.22, 0.9, PALETTE.stone, 0.07);
  step.position.set(doorX, 0.42, frontZ + 0.45);
  const welcomeMat = box(1.6, 0.05, 0.7, doorColor ?? frame);
  welcomeMat.position.set(doorX, 0.56, frontZ + 0.45);
  group.add(doorFrame, doorGlass, handle, step, welcomeMat);
  return group;
}

/** Janelas laterais emolduradas com floreiras. */
function sideWindows(frame, flowerSeed = 90) {
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    for (const z of [-1.7, 1.5]) {
      const win = framedWindow(1.5, 1.7, frame);
      win.position.set(side * (W / 2 + 0.04), 2.9, z);
      win.rotation.y = side * Math.PI / 2;
      group.add(win);
      const flowerBox = roundedBox(1.6, 0.32, 0.4, PALETTE.terracotta, 0.08);
      flowerBox.position.set(side * (W / 2 + 0.24), 1.82, z);
      group.add(flowerBox);
      group.add(at(createBush(flowerSeed + z * 3 + side, 0.75), side * (W / 2 + 0.24), 1.95, z));
    }
  }
  return group;
}

/** Deck de madeira na frente da loja (terraço). */
function frontDeck(color = 0xc79a68) {
  const group = new THREE.Group();
  const deck = roundedBox(W - 0.6, 0.22, 3.1, color, 0.08);
  deck.position.set(0, 0.32, D / 2 + 1.85);
  group.add(deck);
  for (let i = 0; i < 7; i++) {
    const line = box(W - 0.7, 0.03, 0.06, PALETTE.woodDark);
    line.position.set(0, 0.45, D / 2 + 0.55 + i * 0.45);
    line.castShadow = false;
    group.add(line);
  }
  return group;
}

/** Prateleiras com caixas/produtos coloridos para o interior da vitrine. */
function shelves({ x = -2.6, width = 4.6, colors, rows = 3, item = 'box' }) {
  const group = new THREE.Group();
  for (let row = 0; row < rows; row++) {
    const y = 1.15 + row * 0.95;
    const shelf = box(width, 0.09, 0.55, PALETTE.wood);
    shelf.position.set(x, y, D / 2 - 1.25);
    group.add(shelf);
    const count = Math.floor(width / 0.72);
    for (let i = 0; i < count; i++) {
      const color = colors[(i + row * 3) % colors.length];
      let product;
      if (item === 'bottle') {
        product = cylinder(0.13, 0.15, 0.52, color, 10, { roughness: 0.3 });
        product.position.set(x - width / 2 + 0.45 + i * 0.72, y + 0.31, D / 2 - 1.25);
        const cap = cylinder(0.07, 0.07, 0.16, PALETTE.gold, 8);
        cap.position.set(product.position.x, y + 0.65, D / 2 - 1.25);
        group.add(cap);
      } else if (item === 'phone') {
        product = roundedBox(0.34, 0.62, 0.07, color, 0.05, { roughness: 0.25 });
        product.position.set(x - width / 2 + 0.45 + i * 0.72, y + 0.38, D / 2 - 1.2);
        product.rotation.x = -0.18;
      } else {
        product = roundedBox(0.52, 0.42, 0.42, color, 0.05);
        product.position.set(x - width / 2 + 0.45 + i * 0.72, y + 0.26, D / 2 - 1.25);
      }
      group.add(product);
    }
  }
  return group;
}

/** Balcão de atendimento do interior. */
function counter(x, color = PALETTE.wood, width = 4.4) {
  const group = new THREE.Group();
  const body = roundedBox(width, 1.15, 0.8, color, 0.08);
  body.position.set(x, 1.1, D / 2 - 1.05);
  const top = roundedBox(width + 0.25, 0.12, 0.95, PALETTE.cream, 0.05);
  top.position.set(x, 1.72, D / 2 - 1.05);
  group.add(body, top);
  return group;
}

// ── Telhados (silhuetas diferentes por loja) ─────────────────────────────────

function gableRoof(color, trim) {
  const group = new THREE.Group();
  const h = 2.1;
  const shape = new THREE.Shape();
  shape.moveTo(-(D / 2 + 0.55), 0);
  shape.lineTo(D / 2 + 0.55, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: W + 0.9, bevelEnabled: false });
  geo.translate(0, 0, -(W + 0.9) / 2);
  const roof = new THREE.Mesh(geo, mat(color, { roughness: 0.9 }));
  roof.rotation.y = Math.PI / 2;
  roof.castShadow = roof.receiveShadow = true;
  group.add(roof);
  const ridge = cylinder(0.17, 0.17, W + 1.0, trim, 10);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.y = h + 0.05;
  group.add(ridge);
  // Fileiras de telha na água frontal.
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    const row = box(W + 0.92, 0.09, 0.16, trim);
    row.position.set(0, h * t + 0.06, (D / 2 + 0.55) * (1 - t));
    row.rotation.x = Math.atan2(h, D / 2 + 0.55);
    group.add(row);
  }
  group.userData.topY = h;
  return group;
}

function flatRoof(color, trim) {
  const group = new THREE.Group();
  const slab = roundedBox(W + 0.9, 0.42, D + 0.9, color, 0.14);
  slab.position.y = 0.21;
  const top = roundedBox(W - 0.6, 0.3, D - 0.6, trim, 0.12);
  top.position.y = 0.55;
  group.add(slab, top);
  const ac = roundedBox(1.5, 0.8, 1.1, 0xd8dee2, 0.1);
  ac.position.set(-3.6, 1.05, -1.6);
  const fan = cylinder(0.38, 0.38, 0.1, 0x9fb2ba, 18);
  fan.position.set(-3.6, 1.48, -1.6);
  group.add(ac, fan, at(createBush(17, 1.25), 3.9, 0.62, -2.1));
  group.userData.topY = 0.7;
  return group;
}

function mansardRoof(color, trim) {
  const group = new THREE.Group();
  const eave = roundedBox(W + 1.0, 0.34, D + 1.0, trim, 0.12);
  eave.position.y = 0.17;
  group.add(eave);
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 1.0, 1.9, 4, 1),
    mat(color, { roughness: 0.9, flat: true }),
  );
  roof.rotation.y = Math.PI / 4;
  roof.scale.set((W + 0.7) / Math.SQRT2, 1, (D + 0.7) / Math.SQRT2);
  roof.position.y = 0.34 + 0.95;
  roof.castShadow = roof.receiveShadow = true;
  group.add(roof);
  const cap = roundedBox(W * 0.52, 0.24, D * 0.52, trim, 0.1);
  cap.position.y = 2.34;
  const finial = sphere(0.24, PALETTE.gold, { roughness: 0.35 });
  finial.position.y = 2.68;
  group.add(cap, finial);
  group.userData.topY = 2.45;
  return group;
}

function domeRoof(color, trim) {
  const group = new THREE.Group();
  const eave = roundedBox(W + 0.9, 0.36, D + 0.9, trim, 0.14);
  eave.position.y = 0.18;
  group.add(eave);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(color, { roughness: 0.75 }),
  );
  dome.scale.set(W / 2 + 0.25, 2.0, D / 2 + 0.25);
  dome.position.y = 0.36;
  dome.castShadow = dome.receiveShadow = true;
  group.add(dome);
  const finial = sphere(0.3, PALETTE.gold, { roughness: 0.35 });
  finial.position.y = 2.55;
  group.add(finial);
  group.userData.topY = 2.4;
  return group;
}

// ── Elementos-assinatura ─────────────────────────────────────────────────────

function burgerSculpture(scale = 1) {
  const group = new THREE.Group();
  const bunBottom = sphere(1.05, 0xe8a558, { roughness: 0.7 });
  bunBottom.scale.y = 0.42;
  bunBottom.position.y = 0.42;
  const patty = cylinder(1.08, 1.08, 0.34, 0x7a4a2b, 22);
  patty.position.y = 0.78;
  const cheese = box(1.85, 0.1, 1.85, 0xf7b733);
  cheese.rotation.y = 0.6;
  cheese.position.y = 1.0;
  const lettuce = cylinder(1.18, 1.18, 0.14, 0x6fba57, 22);
  lettuce.position.y = 1.14;
  const tomato = cylinder(0.92, 0.92, 0.16, 0xe94f64, 22);
  tomato.position.y = 1.28;
  const bunTop = sphere(1.05, 0xf0b269, { roughness: 0.7 });
  bunTop.scale.y = 0.68;
  bunTop.position.y = 1.62;
  group.add(bunBottom, patty, cheese, lettuce, tomato, bunTop);
  for (const [x, z] of [[-0.45, 0.3], [0.1, 0.62], [0.5, 0.1], [-0.15, -0.35], [0.42, -0.45]]) {
    const seed = sphere(0.09, PALETTE.cream, { widthSeg: 8, heightSeg: 6 });
    seed.scale.set(1, 0.45, 0.6);
    seed.position.set(x, 2.28 - Math.abs(x) * 0.28, z);
    seed.castShadow = false;
    group.add(seed);
  }
  group.scale.setScalar(scale);
  return group;
}

function iceCreamSculpture() {
  const group = new THREE.Group();
  const coneMesh = cone(0.85, 2.4, 0xd99a55, 18);
  coneMesh.rotation.x = Math.PI;
  coneMesh.position.y = 1.2;
  group.add(coneMesh);
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78 - i * 0.22, 0.06, 8, 20), mat(0xb97a3e));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.75 + i * 0.62;
    group.add(ring);
  }
  const scoops = [[0, 2.85, 0, 0.95, 0xf6bcc9], [-0.55, 2.45, 0.25, 0.62, 0xfff3df], [0.58, 2.5, -0.15, 0.58, 0x9fd8c9]];
  for (const [x, y, z, r, color] of scoops) {
    const scoop = sphere(r, color, { roughness: 0.55 });
    scoop.position.set(x, y, z);
    group.add(scoop);
  }
  const cherry = sphere(0.24, 0xd63a4e, { roughness: 0.3 });
  cherry.position.set(0.12, 3.82, 0.1);
  const stem = cylinder(0.03, 0.03, 0.42, 0x4c9440, 6);
  stem.rotation.z = 0.5;
  stem.position.set(0.3, 4.05, 0.1);
  group.add(cherry, stem);
  return group;
}

function mannequin(dressColor) {
  const group = new THREE.Group();
  const stand = cylinder(0.3, 0.36, 0.1, PALETTE.ink, 14);
  stand.position.y = 0.05;
  const pole = cylinder(0.04, 0.04, 0.7, PALETTE.ink, 8);
  pole.position.y = 0.42;
  const dress = cone(0.52, 1.25, dressColor, 16);
  dress.position.y = 1.32;
  const torso = sphere(0.34, dressColor, { roughness: 0.7 });
  torso.scale.set(1, 1.25, 0.72);
  torso.position.y = 2.05;
  const neck = cylinder(0.09, 0.11, 0.3, 0xf2d5b8, 10);
  neck.position.y = 2.52;
  const head = sphere(0.24, 0xf2d5b8, { roughness: 0.6 });
  head.position.y = 2.85;
  group.add(stand, pole, dress, torso, neck, head);
  return group;
}

function sneakerSculpture() {
  const group = new THREE.Group();
  const sole = roundedBox(3.4, 0.42, 1.25, PALETTE.white, 0.18, { roughness: 0.5 });
  sole.position.y = 0.24;
  const stripe = roundedBox(3.42, 0.16, 1.27, 0xe07b39, 0.07);
  stripe.position.y = 0.5;
  const upper = roundedBox(2.5, 0.95, 1.12, 0x3a9ad9, 0.32, { roughness: 0.65 });
  upper.position.set(-0.32, 1.0, 0);
  const toe = sphere(0.62, 0x3a9ad9, { roughness: 0.65 });
  toe.scale.set(1.15, 0.72, 0.92);
  toe.position.set(1.25, 0.82, 0);
  const heel = roundedBox(0.75, 1.35, 1.12, 0x2e7db8, 0.28);
  heel.position.set(-1.35, 1.18, 0);
  const tongue = roundedBox(1.15, 0.24, 0.72, PALETTE.white, 0.1);
  tongue.rotation.z = 0.42;
  tongue.position.set(-0.15, 1.58, 0);
  group.add(sole, stripe, upper, toe, heel, tongue);
  for (let i = 0; i < 4; i++) {
    const lace = roundedBox(0.16, 0.09, 0.8, PALETTE.white, 0.04);
    lace.rotation.z = 0.42;
    lace.position.set(-0.52 + i * 0.34, 1.5 + i * 0.1, 0);
    group.add(lace);
  }
  return group;
}

function gemSculpture() {
  const group = new THREE.Group();
  const pedestal = cylinder(0.55, 0.75, 0.7, PALETTE.tealDark, 8);
  pedestal.position.y = 0.35;
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.05),
    new THREE.MeshStandardMaterial({
      color: 0x54d8c9, roughness: 0.12, metalness: 0.25,
      emissive: 0x1a7a6e, emissiveIntensity: 0.55, flatShading: true,
    }),
  );
  gem.scale.y = 1.35;
  gem.position.y = 2.05;
  gem.castShadow = true;
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(1.05, 0.07, 8, 32),
    mat(PALETTE.gold, { roughness: 0.3, emissive: 0x8a5a00, emissiveIntensity: 0.4 }),
  );
  halo.rotation.x = Math.PI / 2.4;
  halo.position.y = 2.05;
  group.add(pedestal, gem, halo);
  return group;
}

function phoneSculpture() {
  const group = new THREE.Group();
  const body = roundedBox(1.35, 2.7, 0.22, 0x2b3440, 0.18, { roughness: 0.3 });
  body.position.y = 1.35;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.12, 2.42),
    new THREE.MeshStandardMaterial({
      color: 0x7ec8e3, roughness: 0.15, emissive: 0x2e7db8, emissiveIntensity: 0.65,
    }),
  );
  screen.position.set(0, 1.35, 0.13);
  const notch = roundedBox(0.42, 0.13, 0.05, 0x2b3440, 0.05);
  notch.position.set(0, 2.5, 0.15);
  group.add(body, screen, notch);
  const appColors = [0xe94f64, 0xf2b544, 0x6fba57, 0xb388eb, 0xffffff, 0xf2785c];
  appColors.forEach((color, i) => {
    const app = roundedBox(0.26, 0.26, 0.04, color, 0.07);
    app.position.set(-0.3 + (i % 3) * 0.3, 2.05 - Math.floor(i / 3) * 0.42, 0.16);
    app.castShadow = false;
    group.add(app);
  });
  return group;
}

function perfumeSculpture() {
  const group = new THREE.Group();
  const bottle = roundedBox(1.5, 1.9, 0.85, 0xf6d9e4, 0.22, { roughness: 0.18 });
  bottle.material = new THREE.MeshStandardMaterial({
    color: 0xf6d9e4, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.82,
  });
  bottle.position.y = 0.95;
  const liquid = roundedBox(1.3, 1.35, 0.68, 0xe98aa8, 0.18, { roughness: 0.3 });
  liquid.position.y = 0.72;
  const label = sphere(0.42, PALETTE.cream, { roughness: 0.5 });
  label.scale.set(1, 1, 0.22);
  label.position.set(0, 1.0, 0.46);
  const neck = cylinder(0.2, 0.24, 0.42, PALETTE.gold, 14, { roughness: 0.3 });
  neck.position.y = 2.08;
  const cap = sphere(0.52, PALETTE.gold, { roughness: 0.28 });
  cap.position.y = 2.62;
  group.add(bottle, liquid, label, neck, cap);
  return group;
}

function lipstickSculpture() {
  const group = new THREE.Group();
  const base = cylinder(0.62, 0.68, 1.5, 0x3a2e35, 20, { roughness: 0.35 });
  base.position.y = 0.75;
  const band = cylinder(0.64, 0.64, 0.34, PALETTE.gold, 20, { roughness: 0.3 });
  band.position.y = 1.66;
  const tube = cylinder(0.5, 0.54, 0.85, PALETTE.gold, 20, { roughness: 0.3 });
  tube.position.y = 2.24;
  const tip = cylinder(0.02, 0.44, 1.05, 0xd63a6e, 20, { roughness: 0.45 });
  tip.position.set(0.13, 3.12, 0);
  tip.rotation.z = -0.16;
  group.add(base, band, tube, tip);
  return group;
}

/** Tela luminosa da fachada de eletrônicos (textura desenhada em canvas). */
function screenPanel(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 512, 320);
  gradient.addColorStop(0, '#123a5c');
  gradient.addColorStop(1, '#2fb7c9');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 320);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '800 64px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OFERTAS', 256, 118);
  ctx.font = '700 40px "Trebuchet MS", system-ui, sans-serif';
  ctx.fillStyle = '#ffe3a3';
  ctx.fillText('games • TVs • gadgets', 256, 182);
  const colors = ['#e94f64', '#f2b544', '#6fba57', '#b388eb'];
  colors.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(66 + i * 102, 222, 76, 56, 14);
    ctx.fill();
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({
      map: texture, roughness: 0.2, emissive: 0xffffff,
      emissiveMap: texture, emissiveIntensity: 0.55,
    }),
  );
  panel.castShadow = false;
  return panel;
}

/** Arco decorativo de fachada (perfumaria/acessórios). */
function facadeArch(radius, color) {
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 0.13, 10, 28, Math.PI),
    mat(color, { roughness: 0.6 }),
  );
  arch.castShadow = true;
  return arch;
}

// ── Configuração de cada loja: arquitetura + assinatura ─────────────────────


/** Rolo de filme gigante (assinatura do cinema). */
function filmReelSculpture() {
  const group = new THREE.Group();
  const reel = cylinder(1.15, 1.15, 0.28, 0x33265c, 28);
  reel.rotation.x = Math.PI / 2;
  group.add(reel);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.09, 10, 36),
    mat(PALETTE.gold, { roughness: 0.3, emissive: 0x8a5a00, emissiveIntensity: 0.3 }),
  );
  rim.position.z = 0.15;
  group.add(rim);
  for (const [dx, dy] of [[0, 0.55], [0.52, -0.32], [-0.52, -0.32]]) {
    const hole = cylinder(0.3, 0.3, 0.34, PALETTE.cream, 18);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(dx, dy, 0.02);
    group.add(hole);
  }
  const hub = cylinder(0.2, 0.2, 0.4, PALETTE.gold, 14);
  hub.rotation.x = Math.PI / 2;
  group.add(hub);
  return group;
}

/** Estrela dourada de marquise (cinema). */
function starSculpture(scale = 1) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const radius = i % 2 ? 0.42 : 0.95;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const star = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false }),
    mat(PALETTE.gold, { roughness: 0.3, emissive: 0xcc8800, emissiveIntensity: 0.45 }),
  );
  star.castShadow = true;
  star.scale.setScalar(scale);
  return star;
}

/** Fliperama clássico colorido (assinatura do fliperama). */
function arcadeCabinet(color) {
  const group = new THREE.Group();
  const body = roundedBox(0.95, 2.0, 0.8, color, 0.09);
  body.position.y = 1.0;
  group.add(body);
  const screen = roundedBox(0.7, 0.62, 0.08, 0x54e0f0, 0.04, { emissive: 0x2fb7c9, emissiveIntensity: 0.8 });
  screen.position.set(0, 1.42, 0.42);
  screen.rotation.x = -0.12;
  group.add(screen);
  const panel = roundedBox(0.85, 0.12, 0.4, PALETTE.ink, 0.04);
  panel.position.set(0, 0.98, 0.48);
  panel.rotation.x = 0.25;
  group.add(panel);
  const stick = cylinder(0.035, 0.035, 0.3, PALETTE.ink, 8);
  stick.position.set(-0.2, 1.16, 0.52);
  const ball = sphere(0.1, 0xe94f64, { roughness: 0.35 });
  ball.position.set(-0.2, 1.34, 0.52);
  group.add(stick, ball);
  for (const [dx, c] of [[0.08, 0xf7c948], [0.3, 0x6fba57]]) {
    const button = cylinder(0.07, 0.07, 0.06, c, 12);
    button.position.set(dx, 1.08, 0.55);
    group.add(button);
  }
  const marquee = roundedBox(0.95, 0.3, 0.1, PALETTE.cream, 0.04, { emissive: 0xffe9a8, emissiveIntensity: 0.5 });
  marquee.position.set(0, 1.92, 0.42);
  group.add(marquee);
  return group;
}

/** Moeda gigante dourada (assinatura do banco). */
function coinSculpture() {
  const group = new THREE.Group();
  const coin = cylinder(1.05, 1.05, 0.24, PALETTE.gold, 32, { roughness: 0.28 });
  coin.rotation.x = Math.PI / 2;
  group.add(coin);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.86, 0.07, 10, 36),
    mat(0xd99a26, { roughness: 0.3 }),
  );
  rim.position.z = 0.13;
  group.add(rim);
  // Símbolo de cifrão simplificado: barra + duas curvas.
  const bar = roundedBox(0.16, 1.25, 0.1, 0x8a5a00, 0.05);
  bar.position.z = 0.16;
  group.add(bar);
  for (const [y, flip] of [[0.3, 1], [-0.3, -1]]) {
    const curve = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.09, 8, 20, Math.PI),
      mat(0x8a5a00, { roughness: 0.4 }),
    );
    curve.position.set(0, y, 0.16);
    curve.rotation.z = flip > 0 ? 0 : Math.PI;
    group.add(curve);
  }
  return group;
}

/** Patinha gigante (assinatura do pet shop). */
function pawSculpture() {
  const group = new THREE.Group();
  const color = 0xe8873a;
  const pad = sphere(0.62, color, { roughness: 0.55 });
  pad.scale.set(1.25, 0.95, 0.45);
  pad.position.y = -0.25;
  group.add(pad);
  for (const [dx, dy] of [[-0.78, 0.32], [-0.28, 0.62], [0.28, 0.62], [0.78, 0.32]]) {
    const toe = sphere(0.3, color, { roughness: 0.55 });
    toe.scale.set(0.85, 1.15, 0.45);
    toe.position.set(dx, dy, 0);
    toe.rotation.z = -dx * 0.35;
    group.add(toe);
  }
  return group;
}

/** Casinha de cachorro com osso no telhado (pet shop). */
function dogHouse() {
  const group = new THREE.Group();
  const walls = roundedBox(1.5, 1.15, 1.3, 0xf2c79b, 0.08);
  walls.position.y = 0.58;
  group.add(walls);
  const roofL = roundedBox(1.05, 0.14, 1.55, 0xb9502f, 0.05);
  roofL.position.set(-0.42, 1.42, 0);
  roofL.rotation.z = 0.62;
  const roofR = roundedBox(1.05, 0.14, 1.55, 0xb9502f, 0.05);
  roofR.position.set(0.42, 1.42, 0);
  roofR.rotation.z = -0.62;
  group.add(roofL, roofR);
  const door = roundedBox(0.72, 0.85, 0.1, 0x4a3428, 0.3);
  door.position.set(0, 0.45, 0.66);
  group.add(door);
  // Osso decorativo.
  const bone = new THREE.Group();
  const shaft = cylinder(0.09, 0.09, 0.72, PALETTE.cream, 10);
  shaft.rotation.z = Math.PI / 2;
  bone.add(shaft);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const knob = sphere(0.15, PALETTE.cream);
      knob.position.set(sx * 0.36, sy * 0.12, 0);
      bone.add(knob);
    }
  }
  bone.position.set(0, 1.78, 0.4);
  bone.rotation.z = 0.3;
  group.add(bone);
  return group;
}

// ── Elementos-assinatura da expansão comercial (Etapa 18) ────────────────────

function pizzaSculpture() {
  const group = new THREE.Group();
  const crust = cylinder(1.25, 1.25, 0.22, 0xe8a558, 28);
  crust.rotation.x = Math.PI / 2;
  const cheese = cylinder(1.08, 1.08, 0.26, 0xf7c948, 28);
  cheese.rotation.x = Math.PI / 2;
  cheese.position.z = 0.03;
  group.add(crust, cheese);
  for (const [x, y] of [[-0.45, 0.35], [0.4, 0.5], [0.55, -0.35], [-0.35, -0.5], [0, 0]]) {
    const pepperoni = cylinder(0.2, 0.2, 0.3, 0xb9502f, 16);
    pepperoni.rotation.x = Math.PI / 2;
    pepperoni.position.set(x, y, 0.06);
    group.add(pepperoni);
  }
  return group;
}

function ringSculpture() {
  const group = new THREE.Group();
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(0.95, 0.16, 12, 36),
    mat(PALETTE.gold, { roughness: 0.25, emissive: 0x8a5a00, emissiveIntensity: 0.35 }),
  );
  band.castShadow = true;
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.55),
    new THREE.MeshStandardMaterial({
      color: 0x54d8c9, roughness: 0.12, emissive: 0x1a7a6e, emissiveIntensity: 0.6, flatShading: true,
    }),
  );
  gem.scale.y = 1.3;
  gem.position.y = 1.25;
  gem.castShadow = true;
  group.add(band, gem);
  return group;
}

function bagSculpture(color = 0x8a5a2b) {
  const group = new THREE.Group();
  const body = roundedBox(1.7, 1.5, 0.7, color, 0.22);
  body.position.y = 0.75;
  const flap = roundedBox(1.74, 0.5, 0.74, 0xd9a05b, 0.16);
  flap.position.y = 1.35;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.09, 10, 28, Math.PI), mat(0x6b4423));
  handle.position.y = 1.55;
  handle.castShadow = true;
  const clasp = sphere(0.16, PALETTE.gold, { roughness: 0.3 });
  clasp.position.set(0, 1.15, 0.4);
  group.add(body, flap, handle, clasp);
  return group;
}

function ballSculpture() {
  const group = new THREE.Group();
  const ball = sphere(1.0, 0xffffff, { roughness: 0.5 });
  ball.position.y = 1.0;
  group.add(ball);
  for (const rot of [0, Math.PI / 2]) {
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.09, 8, 36), mat(0x2e7d4f));
    stripe.position.y = 1.0;
    stripe.rotation.y = rot;
    group.add(stripe);
  }
  const patch = sphere(0.34, 0x2e7d4f);
  patch.scale.set(1, 1, 0.35);
  patch.position.set(0.45, 1.45, 0.82);
  group.add(patch);
  return group;
}

function monitorSculpture() {
  const group = new THREE.Group();
  const frame = roundedBox(2.5, 1.6, 0.16, 0x232e3a, 0.08);
  frame.position.y = 1.55;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(2.25, 1.35),
    new THREE.MeshStandardMaterial({
      color: 0x54e0f0, emissive: 0x2e6fd8, emissiveIntensity: 0.8, roughness: 0.2,
    }),
  );
  screen.position.set(0, 1.55, 0.1);
  const neck = box(0.22, 0.7, 0.16, 0x232e3a);
  neck.position.y = 0.45;
  const foot = roundedBox(1.3, 0.14, 0.6, 0x232e3a, 0.05);
  foot.position.y = 0.08;
  group.add(frame, screen, neck, foot);
  const colors = [0xe94f64, 0xf7c948, 0x6fba57];
  colors.forEach((color, i) => {
    const bar = box(0.34, 0.5 + i * 0.28, 0.05, color);
    bar.position.set(-0.7 + i * 0.7, 1.2 + i * 0.14, 0.14);
    group.add(bar);
  });
  return group;
}

function controllerSculpture() {
  const group = new THREE.Group();
  const body = roundedBox(2.6, 1.15, 0.55, 0x3a2e5c, 0.42);
  body.position.y = 0.75;
  group.add(body);
  const cross1 = box(0.72, 0.22, 0.1, 0xffffff);
  cross1.position.set(-0.72, 0.82, 0.3);
  const cross2 = box(0.22, 0.72, 0.1, 0xffffff);
  cross2.position.set(-0.72, 0.82, 0.3);
  group.add(cross1, cross2);
  [0xe94f64, 0xf7c948, 0x6fba57, 0x54e0f0].forEach((color, i) => {
    const button = cylinder(0.14, 0.14, 0.1, color, 14);
    button.rotation.x = Math.PI / 2;
    button.position.set(0.72 + (i % 2) * 0.42 - 0.21, 1.02 - Math.floor(i / 2) * 0.42, 0.3);
    group.add(button);
  });
  return group;
}

function wrenchSculpture() {
  const group = new THREE.Group();
  const handle = roundedBox(0.34, 2.3, 0.22, 0x9fb2ba, 0.12, { roughness: 0.35 });
  handle.rotation.z = 0.6;
  const head = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.2, 10, 24, Math.PI * 1.45),
    mat(0x9fb2ba, { roughness: 0.35 }),
  );
  head.position.set(0.72, 1.05, 0);
  head.rotation.z = 2.2;
  head.castShadow = true;
  group.add(handle, head);
  return group;
}

function barberPole() {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 2.2, 20),
    new THREE.MeshStandardMaterial({ map: stripesTexture('#d94f30', '#fff3df', 6), roughness: 0.5 }),
  );
  pole.castShadow = true;
  pole.position.y = 1.35;
  const capTop = sphere(0.4, PALETTE.gold, { roughness: 0.3 });
  capTop.position.y = 2.6;
  const base = cylinder(0.48, 0.55, 0.3, 0x3a2e35, 16);
  base.position.y = 0.15;
  group.add(pole, capTop, base);
  return group;
}

function combSculpture() {
  const group = new THREE.Group();
  const spine = roundedBox(2.2, 0.42, 0.18, 0xb76a8a, 0.1);
  spine.position.y = 1.5;
  group.add(spine);
  for (let i = 0; i < 8; i++) {
    const tooth = roundedBox(0.14, 1.25, 0.14, 0xd98aa5, 0.05);
    tooth.position.set(-0.95 + i * 0.27, 0.72, 0);
    group.add(tooth);
  }
  return group;
}

function leafSculpture() {
  const group = new THREE.Group();
  const leaf = sphere(1.0, 0x2e9e6b, { roughness: 0.55 });
  leaf.scale.set(0.75, 1.35, 0.28);
  leaf.rotation.z = -0.5;
  leaf.position.y = 1.25;
  const stem = cylinder(0.06, 0.08, 1.1, 0x2e7d4f, 8);
  stem.rotation.z = 0.5;
  stem.position.set(-0.45, 0.45, 0);
  group.add(leaf, stem);
  return group;
}

function globeSculpture() {
  const group = new THREE.Group();
  const globe = sphere(1.05, 0x3a9ad9, { roughness: 0.45 });
  globe.position.y = 1.65;
  group.add(globe);
  for (const [x, y, z, s] of [[-0.5, 1.95, 0.82, 0.42], [0.55, 1.45, 0.85, 0.36], [0.1, 2.25, 0.72, 0.3]]) {
    const land = sphere(s, 0x6fba57);
    land.scale.z = 0.35;
    land.position.set(x, y, z);
    group.add(land);
  }
  const arc = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.06, 8, 36, Math.PI), mat(PALETTE.gold));
  arc.position.y = 1.65;
  arc.rotation.z = 0.35;
  const stand = cylinder(0.12, 0.5, 0.65, PALETTE.woodDark, 12);
  stand.position.y = 0.32;
  group.add(arc, stand);
  return group;
}

function washerUnit(color = 0xf4f8fb) {
  const group = new THREE.Group();
  const body = roundedBox(1.15, 1.5, 0.95, color, 0.1);
  body.position.y = 0.75;
  const door = cylinder(0.42, 0.42, 0.12, 0x2e6fd8, 24, { roughness: 0.25 });
  door.rotation.x = Math.PI / 2;
  door.position.set(0, 0.72, 0.5);
  const panel = box(0.95, 0.22, 0.06, 0x3a9ad9);
  panel.position.set(0, 1.32, 0.49);
  group.add(body, door, panel);
  return group;
}

function crossSculpture() {
  const group = new THREE.Group();
  const matCross = new THREE.MeshStandardMaterial({
    color: 0x2e9e6b, emissive: 0x1a7a4a, emissiveIntensity: 0.65, roughness: 0.4,
  });
  const vertical = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.9, 0.3), matCross);
  const horizontal = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.3), matCross);
  vertical.castShadow = horizontal.castShadow = true;
  group.add(vertical, horizontal);
  return group;
}

function lampSculpture() {
  const group = new THREE.Group();
  const shade = cone(0.85, 1.0, 0xf2b544, 20);
  shade.position.y = 2.0;
  const stem = cylinder(0.07, 0.07, 1.35, PALETTE.woodDark, 8);
  stem.position.y = 1.05;
  const base = cylinder(0.5, 0.6, 0.18, PALETTE.woodDark, 16);
  base.position.y = 0.1;
  const glow = sphere(0.3, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 1.2 });
  glow.position.y = 1.62;
  group.add(shade, stem, base, glow);
  return group;
}

function cartSculpture() {
  const group = new THREE.Group();
  const basket = roundedBox(2.2, 1.0, 1.3, 0x9fb2ba, 0.08, { roughness: 0.4 });
  basket.position.y = 1.15;
  group.add(basket);
  for (let i = 0; i < 5; i++) {
    const bar = box(0.07, 0.95, 0.07, 0x6b7c86);
    bar.position.set(-0.9 + i * 0.45, 1.15, 0.68);
    group.add(bar);
  }
  const groceries = [0xe94f64, 0xf7c948, 0x6fba57, 0xe8873a];
  groceries.forEach((color, i) => {
    const item = roundedBox(0.42, 0.55, 0.42, color, 0.06);
    item.position.set(-0.72 + i * 0.48, 1.85, 0);
    item.rotation.y = i * 0.3;
    group.add(item);
  });
  for (const [x, z] of [[-0.85, 0.5], [0.85, 0.5], [-0.85, -0.5], [0.85, -0.5]]) {
    const leg = cylinder(0.05, 0.05, 0.65, 0x6b7c86, 8);
    leg.position.set(x, 0.45, z);
    const wheel = cylinder(0.17, 0.17, 0.1, 0x2b3440, 14);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, 0.17, z);
    group.add(leg, wheel);
  }
  const handle = cylinder(0.05, 0.05, 1.5, 0x2e7d4f, 8);
  handle.rotation.x = Math.PI / 2;
  handle.position.set(-1.25, 1.55, 0);
  group.add(handle);
  return group;
}

function hangerSculpture() {
  const group = new THREE.Group();
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.09, 10, 24, Math.PI), mat(PALETTE.gold));
  hook.position.y = 2.15;
  hook.castShadow = true;
  group.add(hook);
  for (const side of [-1, 1]) {
    const arm = cylinder(0.08, 0.08, 2.5, PALETTE.gold, 8);
    arm.rotation.z = side * 1.12;
    arm.position.set(side * 1.05, 1.25, 0);
    group.add(arm);
  }
  const bar = cylinder(0.08, 0.08, 4.1, PALETTE.gold, 8);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 0.62;
  group.add(bar);
  const dress = cone(0.85, 1.7, 0xc94f7c, 18);
  dress.position.y = 0.95;
  group.add(dress);
  return group;
}

function fruitCrate(color) {
  const group = new THREE.Group();
  const crate = roundedBox(1.5, 0.55, 1.0, PALETTE.wood, 0.06);
  crate.position.y = 0.28;
  group.add(crate);
  for (let i = 0; i < 6; i++) {
    const fruit = sphere(0.24, color, { roughness: 0.5 });
    fruit.position.set(-0.5 + (i % 3) * 0.5, 0.68, i < 3 ? -0.22 : 0.24);
    group.add(fruit);
  }
  return group;
}

function sofaProp(color = 0x7a5fb0) {
  const group = new THREE.Group();
  const seat = roundedBox(2.6, 0.65, 1.15, color, 0.18);
  seat.position.y = 0.55;
  const back = roundedBox(2.6, 1.0, 0.35, color, 0.16);
  back.position.set(0, 1.15, -0.45);
  group.add(seat, back);
  for (const side of [-1, 1]) {
    const arm = roundedBox(0.42, 0.85, 1.15, color, 0.16);
    arm.position.set(side * 1.35, 0.85, 0);
    group.add(arm);
  }
  return group;
}


const STYLES = {
  restaurante: {
    wall: 0xf7e3c2, skirt: 0xb9502f, height: 4.5, frame: PALETTE.woodDark, doorX: 2.6,
    roof: () => gableRoof(0xb9502f, 0x8f3d22),
    interior: (g) => { g.add(counter(-2.4, PALETTE.woodDark, 4.8)); g.add(shelves({ x: 3.1, width: 2.6, colors: [0xe94f64, 0xf2b544, 0x6fba57, 0xfff3df], item: 'bottle' })); },
    decorate(g) {
      g.add(frontDeck());
      // Pergolado do terraço: postes, vigas e trepadeira.
      for (const x of [-4.9, -1.7, 1.7, 4.9]) {
        const post = cylinder(0.09, 0.11, 3.0, PALETTE.woodDark, 9);
        post.position.set(x, 1.93, D / 2 + 3.15);
        g.add(post);
        g.add(at(createBush(120 + x * 7, 0.85), x, 3.35, D / 2 + 3.15));
      }
      for (let i = 0; i < 6; i++) {
        const beam = box(0.16, 0.14, 3.4, PALETTE.wood);
        beam.position.set(-4.9 + i * 1.96, 3.5, D / 2 + 1.7);
        g.add(beam);
      }
      const frontBeam = box(W - 0.4, 0.2, 0.18, PALETTE.woodDark);
      frontBeam.position.set(0, 3.42, D / 2 + 3.15);
      g.add(frontBeam);
      g.add(at(terraceTable(1.2), -3.4, 0.43, D / 2 + 1.95));
      g.add(at(terraceTable(3.6), 0.2, 0.43, D / 2 + 2.15));
      g.add(at(createPlanter(131, 1.1), 5.0, 0.43, D / 2 + 2.9));
      // Chaminé com fumacinha.
      const chimney = roundedBox(0.8, 1.7, 0.8, 0xc47a5a, 0.08);
      chimney.position.set(3.6, BASE + 4.5 + 1.7, -1.4);
      g.add(chimney);
      for (let i = 0; i < 3; i++) {
        const puff = sphere(0.34 + i * 0.14, 0xffffff, { roughness: 1 });
        puff.material = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 - i * 0.12, roughness: 1 });
        puff.position.set(3.6 + i * 0.3, BASE + 4.5 + 2.85 + i * 0.55, -1.4);
        puff.castShadow = false;
        g.add(puff);
      }
    },
  },
  hamburgueria: {
    wall: 0xfff0d6, skirt: 0xe2603f, height: 4.3, frame: 0xb9502f, doorX: -3.4,
    roof: () => flatRoof(0xe2603f, 0xc24e30),
    interior: (g) => { g.add(counter(1.6, 0xe2603f, 5.6)); g.add(shelves({ x: -3.4, width: 2.4, colors: [0xf2b544, 0xe94f64, 0xfff3df, 0x6fba57] })); },
    decorate(g) {
      const awning = stripedAwning('#e2603f', '#fff3df');
      awning.position.set(0, 3.78, D / 2);
      g.add(awning);
      g.add(frontDeck(0xd8b083));
      // Hambúrguer gigante sobre o telhado.
      const burger = burgerSculpture(1.15);
      burger.position.set(3.1, BASE + 4.3 + 0.72, -0.6);
      g.add(burger);
      const pole = cylinder(0.09, 0.11, 0.75, PALETTE.woodDark, 9);
      pole.position.set(3.1, BASE + 4.3 + 0.36, -0.6);
      g.add(pole);
      // Balcão externo com banquetas.
      const bar = roundedBox(4.6, 1.05, 0.7, PALETTE.wood, 0.08);
      bar.position.set(2.2, 0.95, D / 2 + 2.2);
      const barTop = roundedBox(4.85, 0.12, 0.9, PALETTE.cream, 0.05);
      barTop.position.set(2.2, 1.53, D / 2 + 2.2);
      g.add(bar, barTop);
      for (let i = 0; i < 4; i++) {
        const seat = cylinder(0.34, 0.34, 0.12, 0xe2603f, 16);
        seat.position.set(0.7 + i * 1.05, 1.05, D / 2 + 3.05);
        const leg = cylinder(0.05, 0.16, 1.0, PALETTE.ink, 9);
        leg.position.set(seat.position.x, 0.55, D / 2 + 3.05);
        g.add(seat, leg);
      }
      // Caixinha de fritas ao lado da porta.
      const fries = new THREE.Group();
      const boxMesh = roundedBox(0.85, 1.0, 0.55, 0xe94f64, 0.1);
      boxMesh.position.y = 0.5;
      fries.add(boxMesh);
      for (let i = 0; i < 6; i++) {
        const fry = roundedBox(0.13, 0.85, 0.13, 0xf7c948, 0.04);
        fry.position.set(-0.3 + i * 0.12, 1.25, (i % 2 ? 0.1 : -0.08));
        fry.rotation.z = (i - 2.5) * 0.09;
        fries.add(fry);
      }
      fries.position.set(-5.6, 0.43, D / 2 + 2.4);
      g.add(fries);
      g.add(at(createPlanter(141, 1.05), 5.1, 0.43, D / 2 + 2.9));
    },
  },
  sorveteria: {
    signZ: 4.15,
    wall: 0xfdeef2, skirt: 0x9fd8c9, height: 4.3, frame: 0xd96c9e, doorX: 2.8,
    roof: () => domeRoof(0xf2a7bb, 0x9fd8c9),
    interior: (g) => {
      g.add(counter(-2.2, 0x9fd8c9, 5.0));
      // Vitrine de sabores coloridos sobre o balcão.
      const caseMesh = roundedBox(3.4, 0.6, 0.7, PALETTE.glass, 0.08, { roughness: 0.15 });
      caseMesh.material = new THREE.MeshStandardMaterial({ color: PALETTE.glass, transparent: true, opacity: 0.35, roughness: 0.1 });
      caseMesh.position.set(-2.2, 2.1, D / 2 - 1.05);
      g.add(caseMesh);
      const flavors = [0xf6bcc9, 0x9fd8c9, 0xf7c948, 0x8a5a3b, 0xb388eb, 0xfff3df];
      flavors.forEach((color, i) => {
        const scoop = sphere(0.24, color, { roughness: 0.5 });
        scoop.scale.y = 0.65;
        scoop.position.set(-3.55 + i * 0.55, 1.95, D / 2 - 1.05);
        g.add(scoop);
      });
    },
    decorate(g) {
      const awning = stripedAwning('#f2a7bb', '#ffffff');
      awning.position.set(0, 3.78, D / 2);
      g.add(awning);
      g.add(frontDeck(0xe8d8c8));
      const coneSign = iceCreamSculpture();
      coneSign.position.set(-5.9, 0.2, D / 2 + 2.2);
      g.add(coneSign);
      g.add(at(terraceTable(0.9), 0.4, 0.43, D / 2 + 2.1));
      g.add(at(terraceTable(3.1), 3.9, 0.43, D / 2 + 1.95));
      g.add(at(createPlanter(151, 1.05), 5.1, 0.43, D / 2 + 2.9));
    },
  },
  roupas: {
    signZ: 4.15,
    wall: 0xf3ecfa, skirt: 0x7a5fb0, height: 4.6, frame: 0x5b4390, doorX: 3.2,
    roof: () => mansardRoof(0x7a5fb0, 0x5b4390),
    interior: (g) => {
      // Arara de roupas coloridas.
      const rail = cylinder(0.04, 0.04, 3.6, PALETTE.ink, 8);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(2.9, 2.9, D / 2 - 1.35);
      g.add(rail);
      const colors = [0xe94f64, 0xf2b544, 0x6fba57, 0x3a9ad9, 0xf2785c, 0xb388eb];
      colors.forEach((color, i) => {
        const garment = roundedBox(0.46, 1.15, 0.16, color, 0.07);
        garment.position.set(1.45 + i * 0.58, 2.28, D / 2 - 1.35);
        g.add(garment);
      });
      g.add(counter(3.4, 0x7a5fb0, 2.4));
    },
    decorate(g) {
      const awning = stripedAwning('#7a5fb0', '#fff3df');
      awning.position.set(0, 3.9, D / 2);
      g.add(awning);
      g.add(frontDeck(0xdccfe8));
      // Manequins na vitrine (atrás do vidro, sobre o deck interno).
      const dresses = [0xe94f64, 0x3a9ad9, 0xf2b544];
      dresses.forEach((color, i) => {
        const m = mannequin(color);
        m.position.set(-3.9 + i * 1.7, 0.82, D / 2 - 0.75);
        m.scale.setScalar(0.92);
        g.add(m);
      });
      g.add(at(createPlanter(161, 1.1), -5.0, 0.43, D / 2 + 2.9));
      g.add(at(createPlanter(163, 1.1), 5.0, 0.43, D / 2 + 2.9));
    },
  },
  calcados: {
    wall: 0xfff3df, skirt: 0xe07b39, height: 4.3, frame: 0xb95f22, doorX: -3.2,
    roof: () => flatRoof(0xe07b39, 0xc4682a),
    interior: (g) => {
      g.add(shelves({ x: 2.2, width: 5.6, colors: [0xe94f64, 0x3a9ad9, 0xf2b544, 0x6fba57, 0xb388eb, 0xf2785c] }));
      g.add(counter(-3.6, 0xe07b39, 2.2));
    },
    decorate(g) {
      const awning = stripedAwning('#e07b39', '#fff3df');
      awning.position.set(0, 3.78, D / 2);
      g.add(awning);
      g.add(frontDeck(0xe0c39a));
      const sneaker = sneakerSculpture();
      sneaker.position.set(2.9, BASE + 4.3 + 0.72, -0.7);
      sneaker.rotation.y = -0.35;
      g.add(sneaker);
      // Banco de prova + caixas empilhadas na entrada.
      const bench = roundedBox(2.6, 0.35, 0.8, PALETTE.wood, 0.1);
      bench.position.set(2.6, 0.75, D / 2 + 2.3);
      g.add(bench);
      for (const x of [1.6, 3.6]) {
        const leg = box(0.14, 0.55, 0.6, PALETTE.woodDark);
        leg.position.set(x, 0.45, D / 2 + 2.3);
        g.add(leg);
      }
      const stackColors = [0xe94f64, 0x3a9ad9, 0xf2b544];
      stackColors.forEach((color, i) => {
        const shoeBox = roundedBox(0.95, 0.38, 0.62, color, 0.06);
        shoeBox.position.set(-5.5, 0.62 + i * 0.4, D / 2 + 2.5);
        shoeBox.rotation.y = (i - 1) * 0.14;
        g.add(shoeBox);
      });
      g.add(at(createPlanter(171, 1.05), 5.1, 0.43, D / 2 + 2.9));
    },
  },
  acessorios: {
    wall: 0x2e6b68, skirt: 0x1f5c5a, height: 4.6, frame: PALETTE.gold, doorX: 0,
    signBg: '#1f5c5a', signFg: '#fff3df',
    roof: () => flatRoof(0x1f5c5a, PALETTE.gold),
    interior: (g) => {
      g.add(counter(0, 0x1f5c5a, 3.6));
      // Pedestais com colares dourados nas vitrines laterais.
      for (const x of [-3.8, -2.4, 2.4, 3.8]) {
        const pedestal = cylinder(0.3, 0.38, 1.15, PALETTE.cream, 12);
        pedestal.position.set(x, 1.35, D / 2 - 1.0);
        const necklace = new THREE.Mesh(
          new THREE.TorusGeometry(0.3, 0.045, 8, 24),
          mat(PALETTE.gold, { roughness: 0.25, emissive: 0x8a5a00, emissiveIntensity: 0.35 }),
        );
        necklace.position.set(x, 2.25, D / 2 - 0.95);
        necklace.rotation.x = 0.25;
        g.add(pedestal, necklace);
      }
    },
    decorate(g) {
      g.add(frontDeck(0xcfd8d2));
      for (const x of [-3.1, 3.1]) {
        const arch = facadeArch(1.65, PALETTE.gold);
        arch.position.set(x, 3.55, D / 2 + 0.18);
        g.add(arch);
      }
      const gem = gemSculpture();
      gem.position.set(3.4, BASE + 4.6 + 0.72, -0.8);
      g.add(gem);
      g.add(at(createPlanter(181, 1.15), -5.0, 0.43, D / 2 + 2.9));
      g.add(at(createPlanter(183, 1.15), 5.0, 0.43, D / 2 + 2.9));
    },
  },
  celulares: {
    wall: 0xf4f8fb, skirt: 0x3a9ad9, height: 4.4, frame: 0x2e7db8, doorX: -3.0,
    roof: () => flatRoof(0xd8e6ef, 0x3a9ad9),
    interior: (g) => {
      g.add(counter(2.0, 0xf4f8fb, 5.2));
      g.add(shelves({ x: 2.0, width: 5.2, colors: [0x2b3440, 0xe94f64, 0x3a9ad9, 0xf2b544, 0x6fba57], item: 'phone', rows: 2 }));
    },
    decorate(g) {
      // Marquise minimalista azul em vez de toldo listrado.
      const marquee = roundedBox(W - 0.2, 0.22, 2.0, 0x3a9ad9, 0.09);
      marquee.position.set(0, 3.95, D / 2 + 0.95);
      g.add(marquee);
      for (let i = 0; i < 9; i++) {
        const bulb = sphere(0.1, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 1.0 });
        bulb.position.set(-4.6 + i * 1.15, 3.8, D / 2 + 1.88);
        bulb.castShadow = false;
        g.add(bulb);
      }
      g.add(frontDeck(0xd8e2ea));
      const phone = phoneSculpture();
      phone.position.set(5.85, 0.25, D / 2 + 1.7);
      phone.rotation.y = -0.28;
      g.add(phone);
      g.add(at(createPlanter(191, 1.05), -5.1, 0.43, D / 2 + 2.9));
    },
  },
  eletronicos: {
    wall: 0x33404f, skirt: 0x232e3a, height: 4.7, frame: 0x2fb7c9, doorX: 3.4,
    signBg: '#232e3a', signFg: '#eafcff', glassTint: 0x2a4a63,
    roof: () => flatRoof(0x232e3a, 0x2fb7c9),
    interior: (g) => {
      g.add(shelves({ x: -2.4, width: 5.4, colors: [0x2fb7c9, 0xe94f64, 0xf2b544, 0xb388eb, 0x6fba57] }));
      g.add(counter(3.2, 0x33404f, 2.6));
    },
    decorate(g) {
      // Faixas luminosas na fachada.
      const stripMat = new THREE.MeshStandardMaterial({
        color: 0x54e0f0, emissive: 0x2fb7c9, emissiveIntensity: 1.5, roughness: 0.3,
      });
      for (const y of [3.95, 0.68]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(W + 0.15, 0.14, 0.1), stripMat);
        strip.position.set(0, y, D / 2 + 0.1);
        g.add(strip);
      }
      for (const x of [-W / 2 - 0.02, W / 2 + 0.02]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.0, 0.12), stripMat);
        strip.position.set(x, 2.5, D / 2 + 0.05);
        g.add(strip);
      }
      // Telão de ofertas sobre a vitrine.
      const screenFrame = roundedBox(4.5, 2.0, 0.18, 0x232e3a, 0.08);
      screenFrame.position.set(-2.7, BASE + 4.7 + 1.15, D / 2 - 0.5);
      const screen = screenPanel(4.25, 1.8);
      screen.position.set(-2.7, BASE + 4.7 + 1.15, D / 2 - 0.39);
      g.add(screenFrame, screen);
      // Antena e parabólica no telhado.
      const mast = cylinder(0.05, 0.07, 2.6, 0x9fb2ba, 8);
      mast.position.set(4.3, BASE + 4.7 + 1.9, -2.0);
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.6),
        mat(0xd8dee2, { roughness: 0.4 }),
      );
      dish.rotation.x = Math.PI * 0.72;
      dish.position.set(3.2, BASE + 4.7 + 1.35, -1.2);
      dish.castShadow = true;
      g.add(mast, dish);
      g.add(frontDeck(0xb9c6cf));
      g.add(at(createPlanter(201, 1.0), -5.1, 0.43, D / 2 + 2.9));
      g.add(at(createPlanter(203, 1.0), 5.1, 0.43, D / 2 + 2.9));
    },
  },
  cosmeticos: {
    signZ: 4.15,
    wall: 0xfdeef4, skirt: 0xd96c9e, height: 4.4, frame: 0xb84a7d, doorX: 2.9,
    roof: () => mansardRoof(0x9fd8c9, 0xd96c9e),
    interior: (g) => {
      g.add(shelves({ x: -2.5, width: 5.0, colors: [0xf6bcc9, 0xd96c9e, 0xf2b544, 0x9fd8c9, 0xb388eb], item: 'bottle' }));
      g.add(counter(3.3, 0xd96c9e, 2.4));
    },
    decorate(g) {
      const awning = stripedAwning('#d96c9e', '#fff3df');
      awning.position.set(0, 3.85, D / 2);
      g.add(awning);
      g.add(frontDeck(0xeed9e2));
      const lipstick = lipstickSculpture();
      lipstick.position.set(-5.85, 0.2, D / 2 + 2.1);
      g.add(lipstick);
      // Espelhos redondos na fachada.
      for (const x of [-4.2, 0.4]) {
        const mirrorFrame = cylinder(0.55, 0.55, 0.12, PALETTE.gold, 24);
        mirrorFrame.rotation.x = Math.PI / 2;
        mirrorFrame.position.set(x, 4.15, D / 2 + 0.08);
        const mirror = new THREE.Mesh(
          new THREE.CircleGeometry(0.44, 24),
          new THREE.MeshStandardMaterial({ color: 0xcfeef7, roughness: 0.08, metalness: 0.5 }),
        );
        mirror.position.set(x, 4.15, D / 2 + 0.16);
        g.add(mirrorFrame, mirror);
      }
      g.add(at(createPlanter(211, 1.1), 5.0, 0.43, D / 2 + 2.9));
    },
  },
  perfumaria: {
    signZ: 4.15,
    wall: 0xfdf3e7, skirt: 0xb76a8a, height: 4.6, frame: 0x96607c, doorX: 0,
    roof: () => mansardRoof(0xc98aa5, 0x96607c),
    interior: (g) => {
      g.add(shelves({ x: -3.3, width: 3.4, colors: [0xf6d9e4, 0xf2b544, 0xb388eb, 0x9fd8c9], item: 'bottle' }));
      g.add(shelves({ x: 3.3, width: 3.4, colors: [0xf2b544, 0xf6d9e4, 0xe98aa8, 0xfff3df], item: 'bottle' }));
      g.add(counter(0, 0xb76a8a, 2.8));
    },
    decorate(g) {
      g.add(frontDeck(0xe9d5dd));
      // Colunata com arcos sobre a vitrine.
      for (const x of [-4.7, -1.6, 1.6, 4.7]) {
        const column = cylinder(0.17, 0.21, 3.5, PALETTE.cream, 12);
        column.position.set(x, 2.2, D / 2 + 0.85);
        const capital = roundedBox(0.52, 0.22, 0.52, PALETTE.gold, 0.06);
        capital.position.set(x, 4.05, D / 2 + 0.85);
        g.add(column, capital);
      }
      for (const x of [-3.15, 0, 3.15]) {
        const arch = facadeArch(1.55, 0xb76a8a);
        arch.position.set(x, 4.05, D / 2 + 0.85);
        g.add(arch);
      }
      const bottle = perfumeSculpture();
      bottle.position.set(5.9, 0.2, D / 2 + 2.0);
      bottle.rotation.y = -0.3;
      g.add(bottle);
      g.add(at(createPlanter(221, 1.15), -5.0, 0.43, D / 2 + 2.9));
    },
  },
  cinema: {
    wall: 0x4a3b78, skirt: 0x33265c, height: 5.0, frame: PALETTE.gold, doorX: 0,
    signBg: '#33265c', signFg: '#fff3df', glassTint: 0x3a2f5e,
    roof: () => flatRoof(PALETTE.gold, 0x33265c),
    interior: (g) => {
      g.add(counter(-3.2, 0x33265c, 3.2)); // bilheteria
      g.add(counter(3.2, 0xe94f64, 3.2)); // bomboniere
      for (let i = 0; i < 5; i++) {
        const bucket = cylinder(0.22, 0.16, 0.4, i % 2 ? 0xfff3df : 0xe94f64, 12);
        bucket.position.set(2.2 + i * 0.5, 1.95, D / 2 - 1.05);
        const popcorn = sphere(0.2, 0xfff6d8, { roughness: 0.9 });
        popcorn.scale.y = 0.6;
        popcorn.position.set(2.2 + i * 0.5, 2.18, D / 2 - 1.05);
        g.add(bucket, popcorn);
      }
    },
    decorate(g) {
      g.add(frontDeck(0x5a4a8a));
      // Marquise clássica de cinema com fileiras de lâmpadas.
      const marquee = roundedBox(W - 0.2, 0.3, 2.6, 0xe94f64, 0.1);
      marquee.position.set(0, 4.15, D / 2 + 1.25);
      const marqueeBand = roundedBox(W - 0.2, 0.85, 0.18, PALETTE.cream, 0.06, {
        emissive: 0xffe9a8, emissiveIntensity: 0.35,
      });
      marqueeBand.position.set(0, 3.72, D / 2 + 2.52);
      g.add(marquee, marqueeBand);
      for (let i = 0; i < 13; i++) {
        const bulb = sphere(0.11, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 1.2 });
        bulb.position.set(-4.8 + i * 0.8, 4.02, D / 2 + 2.62);
        bulb.castShadow = false;
        g.add(bulb);
        const bulb2 = sphere(0.11, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 1.2 });
        bulb2.position.set(-4.8 + i * 0.8, 3.42, D / 2 + 2.62);
        bulb2.castShadow = false;
        g.add(bulb2);
      }
      // Cartazes dos filmes nas laterais da entrada.
      const posterColors = [0x3a9ad9, 0xf2785c, 0x6fba57, 0xb388eb];
      posterColors.forEach((color, i) => {
        const x = i < 2 ? -4.55 + i * 1.35 : 3.2 + (i - 2) * 1.35;
        const frame = roundedBox(1.15, 1.7, 0.12, PALETTE.gold, 0.05);
        frame.position.set(x, 2.3, D / 2 + 0.16);
        const poster = roundedBox(0.95, 1.5, 0.06, color, 0.03, { roughness: 0.5 });
        poster.position.set(x, 2.3, D / 2 + 0.24);
        const sun = sphere(0.26, PALETTE.cream, { roughness: 0.6 });
        sun.scale.z = 0.3;
        sun.position.set(x, 2.72, D / 2 + 0.3);
        g.add(frame, poster, sun);
      });
      // Rolo de filme + estrela sobre o telhado.
      const reel = filmReelSculpture();
      reel.position.set(-3.6, BASE + 5.0 + 1.35, -0.8);
      g.add(reel);
      const star = starSculpture(1.15);
      star.position.set(3.4, BASE + 5.0 + 1.5, -0.8);
      g.add(star);
      for (const x of [-3.6, 3.4]) {
        const pole = cylinder(0.08, 0.1, 1.3, PALETTE.woodDark, 9);
        pole.position.set(x, BASE + 5.0 + 0.65, -0.8);
        g.add(pole);
      }
      g.add(at(createPlanter(231, 1.05), -5.1, 0.43, D / 2 + 2.9));
      g.add(at(createPlanter(233, 1.05), 5.1, 0.43, D / 2 + 2.9));
    },
  },
  fliperama: {
    wall: 0x274b8f, skirt: 0x1b3468, height: 4.5, frame: 0xff5d8f, doorX: -3.2,
    signBg: '#1b3468', signFg: '#eafcff', glassTint: 0x2a4a7a,
    roof: () => flatRoof(0xff5d8f, 0x1b3468),
    interior: (g) => {
      const colors = [0xe94f64, 0xf7c948, 0x6fba57, 0xb388eb];
      colors.forEach((color, i) => {
        const cabinet = arcadeCabinet(color);
        cabinet.position.set(0.6 + i * 1.35, 0.45, D / 2 - 1.15);
        cabinet.scale.setScalar(0.92);
        g.add(cabinet);
      });
      g.add(counter(-3.6, 0x1b3468, 2.4));
    },
    decorate(g) {
      g.add(frontDeck(0x3a5a9a));
      // Faixa neon rosa/ciano na fachada.
      for (const [y, color] of [[4.05, 0xff5d8f], [0.68, 0x54e0f0]]) {
        const strip = roundedBox(W + 0.15, 0.16, 0.1, color, 0.05, {
          emissive: color, emissiveIntensity: 0.9,
        });
        strip.position.set(0, y, D / 2 + 0.1);
        g.add(strip);
      }
      // Arco colorido de parque kids na entrada.
      const archColors = [0xe94f64, 0xf7c948, 0x6fba57, 0x3a9ad9, 0xb388eb];
      archColors.forEach((color, i) => {
        const seg = new THREE.Mesh(
          new THREE.TorusGeometry(1.55, 0.17, 10, 12, Math.PI / archColors.length + 0.06),
          mat(color, { roughness: 0.55 }),
        );
        seg.position.set(-3.2, 3.55, D / 2 + 0.55);
        seg.rotation.z = (i / archColors.length) * Math.PI;
        seg.castShadow = true;
        g.add(seg);
      });
      // Fliperamas de demonstração + piscina de bolinhas no deck.
      const demo1 = arcadeCabinet(0xe94f64);
      demo1.position.set(3.4, 0.43, D / 2 + 2.3);
      demo1.rotation.y = -0.3;
      const demo2 = arcadeCabinet(0x3a9ad9);
      demo2.position.set(4.9, 0.43, D / 2 + 2.5);
      demo2.rotation.y = -0.55;
      g.add(demo1, demo2);
      const pool = cylinder(1.25, 1.35, 0.55, 0xf7c948, 20);
      pool.position.set(0.4, 0.7, D / 2 + 2.6);
      g.add(pool);
      const ballColors = [0xe94f64, 0x3a9ad9, 0x6fba57, 0xff5d8f, 0xfff3df, 0xb388eb];
      ballColors.forEach((color, i) => {
        const ball = sphere(0.24, color, { roughness: 0.45 });
        ball.position.set(0.4 + Math.cos(i * 1.7) * 0.65, 1.05, D / 2 + 2.6 + Math.sin(i * 1.7) * 0.65);
        g.add(ball);
      });
      const joystick = arcadeCabinet(0x6fba57);
      joystick.position.set(-5.85, 0.2, D / 2 + 2.2);
      joystick.rotation.y = 0.35;
      g.add(joystick);
      g.add(at(createPlanter(241, 1.0), 5.1, 0.43, D / 2 + 3.0));
    },
  },
  banco: {
    wall: 0xe8e2d2, skirt: 0x2e7d7b, height: 4.9, frame: 0x1f5c5a, doorX: 0,
    signBg: '#1f5c5a', signFg: '#fff3df',
    roof: () => flatRoof(PALETTE.gold, 0x2e7d7b),
    interior: (g) => {
      g.add(counter(-2.8, 0x1f5c5a, 4.2)); // guichês
      for (let i = 0; i < 3; i++) {
        const divider = roundedBox(0.1, 1.5, 0.7, PALETTE.glass, 0.04, { roughness: 0.15 });
        divider.position.set(-4.2 + i * 1.4, 2.6, D / 2 - 1.05);
        g.add(divider);
      }
      // Cofre redondo ao fundo.
      const vault = cylinder(0.95, 0.95, 0.35, 0x8a97a3, 24, { roughness: 0.35 });
      vault.rotation.x = Math.PI / 2;
      vault.position.set(3.6, 2.3, D / 2 - 1.45);
      const wheel = new THREE.Mesh(
        new THREE.TorusGeometry(0.34, 0.06, 8, 20),
        mat(PALETTE.gold, { roughness: 0.3 }),
      );
      wheel.position.set(3.6, 2.3, D / 2 - 1.22);
      g.add(vault, wheel);
    },
    decorate(g) {
      g.add(frontDeck(0xd8d2c0));
      // Colunata clássica com frontão triangular.
      for (const x of [-4.6, -2.3, 2.3, 4.6]) {
        const column = cylinder(0.24, 0.3, 3.9, PALETTE.cream, 14);
        column.position.set(x, 2.4, D / 2 + 1.15);
        const capital = roundedBox(0.68, 0.26, 0.68, PALETTE.gold, 0.06);
        capital.position.set(x, 4.45, D / 2 + 1.15);
        const base = roundedBox(0.68, 0.3, 0.68, PALETTE.stone, 0.06);
        base.position.set(x, 0.58, D / 2 + 1.15);
        g.add(column, capital, base);
      }
      const pedimentShape = new THREE.Shape();
      pedimentShape.moveTo(-5.6, 0); pedimentShape.lineTo(5.6, 0); pedimentShape.lineTo(0, 1.35);
      pedimentShape.closePath();
      const pediment = new THREE.Mesh(
        new THREE.ExtrudeGeometry(pedimentShape, { depth: 0.5, bevelEnabled: false }),
        mat(0xe8e2d2, { roughness: 0.8 }),
      );
      pediment.position.set(0, 4.62, D / 2 + 0.9);
      pediment.castShadow = true;
      g.add(pediment);
      const coin = coinSculpture();
      coin.position.set(0, 5.35, D / 2 + 1.45);
      coin.scale.setScalar(0.72);
      g.add(coin);
      // Caixas eletrônicos na lateral da entrada.
      for (const x of [-5.7, 5.7]) {
        const atm = roundedBox(0.85, 1.7, 0.6, 0x2e7d7b, 0.09);
        atm.position.set(x, 1.28, D / 2 + 1.6);
        const screen = roundedBox(0.55, 0.5, 0.07, 0x54e0f0, 0.03, {
          emissive: 0x2fb7c9, emissiveIntensity: 0.7,
        });
        screen.position.set(x, 1.62, D / 2 + 1.92);
        g.add(atm, screen);
      }
      g.add(at(createPlanter(251, 1.1), -5.0, 0.43, D / 2 + 3.0));
      g.add(at(createPlanter(253, 1.1), 5.0, 0.43, D / 2 + 3.0));
    },
  },
  petshop: {
    wall: 0xd8f0e2, skirt: 0x3f9142, height: 4.4, frame: 0x2e6b30, doorX: 2.9,
    roof: () => gableRoof(0x3f9142, 0x2e6b30),
    interior: (g) => {
      g.add(shelves({ x: -2.6, width: 5.0, colors: [0xe8873a, 0x6fba57, 0xf7c948, 0x3a9ad9, 0xe94f64] }));
      g.add(counter(3.4, 0x3f9142, 2.4));
      // Aquário com peixinhos.
      const tank = roundedBox(1.7, 1.0, 0.7, PALETTE.glass, 0.06, { roughness: 0.12 });
      tank.material = new THREE.MeshStandardMaterial({
        color: 0x9fd8ef, transparent: true, opacity: 0.45, roughness: 0.1,
      });
      tank.position.set(0.9, 1.6, D / 2 - 1.0);
      g.add(tank);
      for (let i = 0; i < 4; i++) {
        const fish = sphere(0.13, i % 2 ? 0xf2785c : 0xf7c948, { roughness: 0.5 });
        fish.scale.set(1.5, 0.8, 0.5);
        fish.position.set(0.4 + i * 0.35, 1.5 + (i % 2) * 0.3, D / 2 - 1.0);
        g.add(fish);
      }
    },
    decorate(g) {
      const awning = stripedAwning('#3f9142', '#fff3df');
      awning.position.set(0, 3.85, D / 2);
      g.add(awning);
      g.add(frontDeck(0xcfe8d4));
      const paw = pawSculpture();
      paw.position.set(-3.4, BASE + 4.4 + 1.55, -0.6);
      g.add(paw);
      const pole = cylinder(0.08, 0.1, 1.2, PALETTE.woodDark, 9);
      pole.position.set(-3.4, BASE + 4.4 + 0.6, -0.6);
      g.add(pole);
      const house = dogHouse();
      house.position.set(-4.6, 0.43, D / 2 + 2.5);
      house.rotation.y = 0.25;
      g.add(house);
      // Potes de ração e brinquedos no deck.
      for (const [x, color] of [[0.2, 0xe94f64], [1.1, 0x3a9ad9]]) {
        const bowl = cylinder(0.42, 0.28, 0.3, color, 16);
        bowl.position.set(x, 0.58, D / 2 + 2.7);
        const food = sphere(0.3, 0x8a5a3b, { roughness: 0.95 });
        food.scale.y = 0.45;
        food.position.set(x, 0.72, D / 2 + 2.7);
        g.add(bowl, food);
      }
      const ball = sphere(0.34, 0xf7c948, { roughness: 0.45 });
      ball.position.set(4.9, 0.77, D / 2 + 2.9);
      g.add(ball);
      g.add(at(createPlanter(261, 1.05), 5.1, 0.43, D / 2 + 2.0));
    },
  },
  // ── Expansão comercial (Etapa 18): arquitetura própria por loja nova ──────
  pizzaria: {
    wall: 0xf7e3c2, skirt: 0xd94f30, height: 4.4, frame: 0x8f3d22, doorX: 2.8,
    roof: () => gableRoof(0x2e7d4f, 0x1f5c38),
    interior: (g) => { g.add(counter(-2.2, 0x8f3d22, 4.6)); g.add(shelves({ x: 3.2, width: 2.4, colors: [0xd94f30, 0xf7c948, 0x6fba57], item: 'bottle' })); },
    decorate(g) {
      const awning = stripedAwning('#d94f30', '#fff3df');
      awning.position.set(0, 3.8, D / 2);
      g.add(awning);
      g.add(frontDeck());
      const pizza = pizzaSculpture();
      pizza.position.set(-4.2, BASE + 4.4 + 1.15, D / 2 - 0.6);
      g.add(pizza);
      const chimney = roundedBox(0.85, 1.9, 0.85, 0xc47a5a, 0.08);
      chimney.position.set(3.7, BASE + 4.4 + 1.6, -1.5);
      g.add(chimney);
      g.add(at(terraceTable(2.2), -3.2, 0.43, D / 2 + 2.0));
      g.add(at(terraceTable(4.4), 0.6, 0.43, D / 2 + 2.2));
      g.add(at(createPlanter(301, 1.1), 5.0, 0.43, D / 2 + 2.9));
    },
  },
  joalheria: {
    wall: 0x232e4a, skirt: 0x1a2338, height: 4.6, frame: PALETTE.gold, doorX: 0,
    signBg: '#1a2338', signFg: '#fff3df', glassTint: 0x3a4a6b,
    roof: () => flatRoof(0x1a2338, PALETTE.gold),
    interior: (g) => {
      g.add(counter(0, 0x232e4a, 3.4));
      for (const x of [-3.9, -2.5, 2.5, 3.9]) {
        const pedestal = cylinder(0.3, 0.4, 1.25, 0x2e3a5c, 10);
        pedestal.position.set(x, 1.4, D / 2 - 1.0);
        const jewel = sphere(0.24, 0x54d8c9, { emissive: 0x1a7a6e, emissiveIntensity: 0.7 });
        jewel.position.set(x, 2.3, D / 2 - 1.0);
        g.add(pedestal, jewel);
      }
    },
    decorate(g) {
      g.add(frontDeck(0xb9c6cf));
      for (const x of [-3.2, 3.2]) {
        const arch = facadeArch(1.6, PALETTE.gold);
        arch.position.set(x, 3.55, D / 2 + 0.18);
        g.add(arch);
      }
      const ring = ringSculpture();
      ring.position.set(4.6, 1.85, D / 2 + 2.2);
      g.add(ring);
      const pedestal = cylinder(0.55, 0.75, 0.9, 0x232e4a, 10);
      pedestal.position.set(4.6, 0.85, D / 2 + 2.2);
      g.add(pedestal);
      g.add(at(createPlanter(311, 1.05), -5.0, 0.43, D / 2 + 2.9));
    },
  },
  bolsas: {
    wall: 0xf3e2cc, skirt: 0x8a5a2b, height: 4.4, frame: 0x6b4423, doorX: -2.8,
    roof: () => mansardRoof(0xa5713d, 0x6b4423),
    interior: (g) => {
      g.add(shelves({ x: 1.8, width: 5.4, colors: [0x8a5a2b, 0xd9a05b, 0xb9502f, 0x3a2e35, 0x7a5fb0] }));
      g.add(counter(-3.8, 0x8a5a2b, 2.2));
    },
    decorate(g) {
      const awning = stripedAwning('#d9a05b', '#fff3df');
      awning.position.set(0, 3.8, D / 2);
      g.add(awning);
      g.add(frontDeck(0xe0c39a));
      const bag = bagSculpture();
      bag.position.set(4.7, 0.43, D / 2 + 2.3);
      bag.rotation.y = -0.3;
      g.add(bag);
      const small = bagSculpture(0xb9502f);
      small.scale.setScalar(0.62);
      small.position.set(-4.9, 0.43, D / 2 + 2.5);
      g.add(small);
      g.add(at(createPlanter(321, 1.05), 0.2, 0.43, D / 2 + 3.0));
    },
  },
  esportivos: {
    wall: 0xeef7ee, skirt: 0x2e7d4f, height: 4.8, frame: 0x1f5c38, doorX: 0,
    roof: () => flatRoof(0x2e7d4f, 0xf7c948),
    interior: (g) => {
      g.add(shelves({ x: -2.8, width: 4.6, colors: [0x2e7d4f, 0xf7c948, 0xe94f64, 0x3a9ad9] }));
      g.add(shelves({ x: 2.8, width: 4.6, colors: [0x3a9ad9, 0xffffff, 0xe8873a, 0x2e7d4f] }));
    },
    decorate(g) {
      const deck = frontDeck(0x9fd8a8);
      g.add(deck);
      // Pista de teste: faixas brancas no deck.
      for (let i = 0; i < 4; i++) {
        const lane = box(W - 1.2, 0.04, 0.14, PALETTE.white);
        lane.position.set(0, 0.46, D / 2 + 0.9 + i * 0.72);
        lane.castShadow = false;
        g.add(lane);
      }
      const ball = ballSculpture();
      ball.position.set(-4.6, 0.43, D / 2 + 2.4);
      g.add(ball);
      // Tabela de basquete.
      const post = cylinder(0.09, 0.11, 3.4, 0x6b7c86, 10);
      post.position.set(4.8, 2.1, D / 2 + 2.2);
      const board = roundedBox(1.7, 1.1, 0.12, PALETTE.white, 0.06);
      board.position.set(4.8, 3.9, D / 2 + 2.2);
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 24), mat(0xe2603f));
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(4.8, 3.45, D / 2 + 2.85);
      g.add(post, board, hoop);
      const sneaker = sneakerSculpture();
      sneaker.scale.setScalar(0.8);
      sneaker.position.set(2.6, BASE + 4.8 + 0.72, -0.8);
      g.add(sneaker);
    },
  },
  computadores: {
    wall: 0x2b3a52, skirt: 0x1d2a3d, height: 4.6, frame: 0x54e0f0, doorX: 3.2,
    signBg: '#16233a', signFg: '#eafcff', glassTint: 0x2a4a63,
    roof: () => flatRoof(0x16233a, 0x2e6fd8),
    interior: (g) => {
      g.add(shelves({ x: -2.6, width: 5.2, colors: [0x54e0f0, 0xe94f64, 0xf7c948, 0xb388eb], item: 'phone', rows: 2 }));
      g.add(counter(3.2, 0x2b3a52, 2.6));
    },
    decorate(g) {
      g.add(frontDeck(0xb9c6cf));
      const monitor = monitorSculpture();
      monitor.position.set(-3.4, BASE + 4.6 + 0.72, D / 2 - 1.1);
      g.add(monitor);
      const stripMat = new THREE.MeshStandardMaterial({
        color: 0x54e0f0, emissive: 0x2e6fd8, emissiveIntensity: 1.4, roughness: 0.3,
      });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(W + 0.15, 0.14, 0.1), stripMat);
      strip.position.set(0, 3.95, D / 2 + 0.1);
      g.add(strip);
      g.add(at(createPlanter(331, 1.0), -5.1, 0.43, D / 2 + 2.9));
      g.add(at(createPlanter(333, 1.0), 5.1, 0.43, D / 2 + 2.9));
    },
  },
  videogames: {
    wall: 0x3a2e5c, skirt: 0x2a2145, height: 4.5, frame: 0xff5d8f, doorX: -3.0,
    signBg: '#2a2145', signFg: '#ffe9f4', glassTint: 0x4a3a6b,
    roof: () => mansardRoof(0x4a3a7a, 0xff5d8f),
    interior: (g) => {
      g.add(shelves({ x: 2.0, width: 5.2, colors: [0xff5d8f, 0x54e0f0, 0xf7c948, 0x6fba57, 0xb388eb] }));
      g.add(counter(-3.8, 0x3a2e5c, 2.2));
    },
    decorate(g) {
      g.add(frontDeck(0xcfc4e8));
      const controller = controllerSculpture();
      controller.position.set(3.6, BASE + 4.5 + 0.85, D / 2 - 0.9);
      controller.rotation.x = -0.18;
      g.add(controller);
      const cabinet = arcadeCabinet(0x7a3fd1);
      cabinet.position.set(5.0, 0.43, D / 2 + 2.2);
      cabinet.rotation.y = -0.35;
      g.add(cabinet);
      const cabinet2 = arcadeCabinet(0xff5d8f);
      cabinet2.position.set(-5.0, 0.43, D / 2 + 2.2);
      cabinet2.rotation.y = 0.35;
      g.add(cabinet2);
    },
  },
  assistencia: {
    wall: 0xeef6f5, skirt: 0x2e7d7b, height: 4.3, frame: 0x1f5c5a, doorX: 2.8,
    roof: () => flatRoof(0x2e7d7b, 0xf2b544),
    interior: (g) => {
      g.add(counter(-2.4, 0x2e7d7b, 4.8));
      g.add(shelves({ x: 3.2, width: 2.6, colors: [0x2b3440, 0xf2b544, 0x54e0f0, 0xe94f64], item: 'phone', rows: 2 }));
    },
    decorate(g) {
      const awning = stripedAwning('#2e7d7b', '#fff3df');
      awning.position.set(0, 3.75, D / 2);
      g.add(awning);
      g.add(frontDeck(0xd8e2ea));
      const wrench = wrenchSculpture();
      wrench.position.set(-4.8, 1.7, D / 2 + 2.3);
      g.add(wrench);
      // Engrenagem decorativa na fachada.
      const gear = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.2, 8, 12), mat(0xf2b544, { roughness: 0.4 }));
      gear.position.set(3.9, 4.15, D / 2 + 0.15);
      gear.castShadow = true;
      g.add(gear);
      g.add(at(createPlanter(341, 1.0), 5.1, 0.43, D / 2 + 2.9));
    },
  },
  barbearia: {
    wall: 0xf3e8d8, skirt: 0x3a2e35, height: 4.4, frame: 0x3a2e35, doorX: 0,
    roof: () => gableRoof(0x3a2e35, 0xd9a05b),
    interior: (g) => {
      g.add(counter(3.4, 0x3a2e35, 2.4));
      g.add(shelves({ x: -3.2, width: 3.2, colors: [0xd9a05b, 0x3a2e35, 0xfff3df], item: 'bottle', rows: 2 }));
    },
    decorate(g) {
      const awning = stripedAwning('#3a2e35', '#fff3df');
      awning.position.set(0, 3.8, D / 2);
      g.add(awning);
      g.add(frontDeck(0xe0c39a));
      const pole = barberPole();
      pole.position.set(-4.9, 0.43, D / 2 + 2.3);
      g.add(pole);
      const pole2 = barberPole();
      pole2.position.set(4.9, 0.43, D / 2 + 2.3);
      g.add(pole2);
      // Cadeira de barbeiro na entrada.
      const seat = roundedBox(1.0, 0.3, 1.0, 0x8a3b2e, 0.1);
      seat.position.set(2.9, 1.0, D / 2 + 2.2);
      const backrest = roundedBox(1.0, 1.1, 0.25, 0x8a3b2e, 0.1);
      backrest.position.set(2.9, 1.7, D / 2 + 1.78);
      const chairBase = cylinder(0.16, 0.45, 0.75, 0x9fb2ba, 12);
      chairBase.position.set(2.9, 0.6, D / 2 + 2.2);
      g.add(seat, backrest, chairBase);
    },
  },
  salao: {
    wall: 0xfdeef4, skirt: 0xb76a8a, height: 4.5, frame: 0x96607c, doorX: 2.9,
    roof: () => domeRoof(0xe98aa8, 0xb76a8a),
    interior: (g) => {
      g.add(shelves({ x: -2.8, width: 4.4, colors: [0xf6bcc9, 0xb76a8a, 0xf2b544, 0x9fd8c9], item: 'bottle' }));
      g.add(counter(3.4, 0xb76a8a, 2.2));
    },
    decorate(g) {
      g.add(frontDeck(0xeed9e2));
      for (const x of [-3.4, 0.2]) {
        const arch = facadeArch(1.45, PALETTE.gold);
        arch.position.set(x, 3.5, D / 2 + 0.2);
        g.add(arch);
        const mirror = new THREE.Mesh(
          new THREE.CircleGeometry(0.62, 24),
          new THREE.MeshStandardMaterial({ color: 0xcfeef7, roughness: 0.08, metalness: 0.5 }),
        );
        mirror.position.set(x, 3.1, D / 2 + 0.14);
        g.add(mirror);
      }
      const comb = combSculpture();
      comb.position.set(4.8, 0.43, D / 2 + 2.4);
      comb.rotation.y = -0.3;
      g.add(comb);
      g.add(at(createPlanter(351, 1.1), -5.0, 0.43, D / 2 + 2.9));
    },
  },
  'clinica-estetica': {
    wall: 0xf4faf7, skirt: 0x2e7d7b, height: 4.6, frame: 0x2e7d7b, doorX: 0,
    roof: () => domeRoof(0xbfe6d8, 0x2e7d7b),
    interior: (g) => {
      g.add(counter(0, 0xffffff, 3.2));
      g.add(shelves({ x: -3.6, width: 2.8, colors: [0xbfe6d8, 0xffffff, 0x9fd8c9], item: 'bottle', rows: 2 }));
      g.add(shelves({ x: 3.6, width: 2.8, colors: [0xffffff, 0xbfe6d8, 0xf6d9e4], item: 'bottle', rows: 2 }));
    },
    decorate(g) {
      g.add(frontDeck(0xdceee4));
      for (const x of [-3.2, 3.2]) {
        const arch = facadeArch(1.55, 0x2e7d7b);
        arch.position.set(x, 3.55, D / 2 + 0.18);
        g.add(arch);
      }
      const leaf = leafSculpture();
      leaf.position.set(4.8, 0.43, D / 2 + 2.3);
      g.add(leaf);
      g.add(at(createPlanter(361, 1.2), -4.9, 0.43, D / 2 + 2.9));
      g.add(at(createPlanter(363, 1.0), -2.8, 0.43, D / 2 + 3.0));
    },
  },
  viagens: {
    wall: 0xeef5fc, skirt: 0x2e6fd8, height: 4.4, frame: 0x1d4e96, doorX: -2.8,
    roof: () => gableRoof(0x2e6fd8, 0xf2a03d),
    interior: (g) => {
      g.add(counter(2.2, 0x2e6fd8, 4.6));
      g.add(shelves({ x: -3.4, width: 2.8, colors: [0xf2a03d, 0x54e0f0, 0xe94f64, 0x6fba57] }));
    },
    decorate(g) {
      const awning = stripedAwning('#2e6fd8', '#fff3df');
      awning.position.set(0, 3.8, D / 2);
      g.add(awning);
      g.add(frontDeck(0xd8e2ea));
      const globe = globeSculpture();
      globe.position.set(4.7, 0.43, D / 2 + 2.3);
      g.add(globe);
      // Aviãozinho sobre o telhado.
      const plane = new THREE.Group();
      const fuselage = cylinder(0.22, 0.3, 2.4, PALETTE.white, 12);
      fuselage.rotation.z = Math.PI / 2;
      const wing = box(0.7, 0.08, 2.0, 0x2e6fd8);
      const tail = box(0.5, 0.65, 0.08, 0xf2a03d);
      tail.position.set(-1.05, 0.32, 0);
      plane.add(fuselage, wing, tail);
      plane.position.set(-2.8, BASE + 4.4 + 2.5, -0.6);
      plane.rotation.y = 0.5;
      g.add(plane);
      g.add(at(createPlanter(371, 1.0), -5.0, 0.43, D / 2 + 2.9));
    },
  },
  lavanderia: {
    wall: 0xeaf5fc, skirt: 0x3a9ad9, height: 4.3, frame: 0x2e7db8, doorX: 3.0,
    roof: () => flatRoof(0xbfe6f5, 0x3a9ad9),
    interior: (g) => {
      g.add(counter(3.4, 0x3a9ad9, 2.2));
      for (const x of [-4.0, -2.5, -1.0]) {
        const washer = washerUnit();
        washer.position.set(x, 0.55, D / 2 - 1.15);
        g.add(washer);
      }
    },
    decorate(g) {
      const awning = stripedAwning('#3a9ad9', '#ffffff');
      awning.position.set(0, 3.75, D / 2);
      g.add(awning);
      g.add(frontDeck(0xd8e2ea));
      for (const x of [-4.4, -2.9]) {
        const washer = washerUnit(0xffffff);
        washer.position.set(x, 0.43, D / 2 + 2.3);
        g.add(washer);
      }
      // Bolhas de sabão subindo da fachada.
      for (const [x, y, r] of [[-3.6, 4.6, 0.34], [-2.9, 5.3, 0.26], [-4.3, 5.6, 0.2], [2.2, 4.9, 0.28]]) {
        const bubble = sphere(r, 0xbfe6f5, { roughness: 0.1 });
        bubble.material = new THREE.MeshStandardMaterial({
          color: 0xbfe6f5, transparent: true, opacity: 0.55, roughness: 0.1,
        });
        bubble.position.set(x, y, D / 2 + 1.4);
        bubble.castShadow = false;
        g.add(bubble);
      }
      g.add(at(createPlanter(381, 1.0), 5.0, 0.43, D / 2 + 2.9));
    },
  },
  farmacia: {
    wall: 0xf7fbf7, skirt: 0x2e9e6b, height: 4.4, frame: 0x1f7a4d, doorX: 0,
    roof: () => flatRoof(0xdceee4, 0x2e9e6b),
    interior: (g) => {
      g.add(shelves({ x: -3.0, width: 4.2, colors: [0xffffff, 0xbfe6d8, 0x54e0f0, 0xf7c948], item: 'bottle' }));
      g.add(shelves({ x: 3.0, width: 4.2, colors: [0xbfe6d8, 0xffffff, 0xe98aa8, 0x9fd8c9], item: 'bottle' }));
      g.add(counter(0, 0x2e9e6b, 2.6));
    },
    decorate(g) {
      const awning = stripedAwning('#2e9e6b', '#ffffff');
      awning.position.set(0, 3.8, D / 2);
      g.add(awning);
      g.add(frontDeck(0xdceee4));
      const cross = crossSculpture();
      cross.position.set(4.3, BASE + 4.4 + 1.55, D / 2 - 0.7);
      g.add(cross);
      const crossPost = cylinder(0.09, 0.11, 1.1, 0x1f7a4d, 8);
      crossPost.position.set(4.3, BASE + 4.4 + 0.55, D / 2 - 0.7);
      g.add(crossPost);
      g.add(at(createPlanter(391, 1.05), -5.0, 0.43, D / 2 + 2.9));
      g.add(at(createPlanter(393, 1.05), 5.0, 0.43, D / 2 + 2.9));
    },
  },
  'casa-decor': {
    wall: 0xfdf3e7, skirt: 0xc47a3a, height: 4.5, frame: 0x96602c, doorX: 2.9,
    roof: () => gableRoof(0xc47a3a, 0x96602c),
    interior: (g) => {
      g.add(shelves({ x: -2.8, width: 4.6, colors: [0xf2b544, 0xc47a3a, 0x9fd8c9, 0xe98aa8] }));
      g.add(counter(3.4, 0xc47a3a, 2.2));
    },
    decorate(g) {
      const awning = stripedAwning('#c47a3a', '#fff3df');
      awning.position.set(0, 3.82, D / 2);
      g.add(awning);
      g.add(frontDeck(0xe9dcc3));
      const sofa = sofaProp(0x7a5fb0);
      sofa.position.set(-3.4, 0.43, D / 2 + 2.2);
      sofa.rotation.y = 0.18;
      g.add(sofa);
      const lamp = lampSculpture();
      lamp.position.set(4.9, 0.43, D / 2 + 2.4);
      g.add(lamp);
      g.add(at(createPlanter(401, 1.1), 0.4, 0.43, D / 2 + 3.0));
    },
  },
  supermercado: {
    wall: 0xf4faf0, skirt: 0x2e7d4f, height: 5.0, frame: 0x1f5c38, doorX: 0,
    roof: () => flatRoof(0x2e7d4f, 0xf7c948),
    interior: (g) => {
      g.add(shelves({ x: -3.2, width: 4.4, colors: [0xe94f64, 0xf7c948, 0x6fba57, 0xe8873a, 0x54e0f0] }));
      g.add(shelves({ x: 3.2, width: 4.4, colors: [0x6fba57, 0xf2b544, 0xe94f64, 0xffffff, 0x3a9ad9] }));
      g.add(counter(0, 0x2e7d4f, 3.0));
    },
    decorate(g) {
      // Marquise larga de mercado com faixa amarela.
      const canopy = roundedBox(W - 0.2, 0.28, 2.6, 0x2e7d4f, 0.1);
      canopy.position.set(0, 4.05, D / 2 + 1.2);
      const stripe = box(W - 0.2, 0.3, 0.18, 0xf7c948);
      stripe.position.set(0, 3.88, D / 2 + 2.48);
      g.add(canopy, stripe);
      g.add(frontDeck(0xdceee4));
      const cart = cartSculpture();
      cart.position.set(-4.5, 0.43, D / 2 + 2.5);
      cart.rotation.y = 0.4;
      g.add(cart);
      const cart2 = cartSculpture();
      cart2.position.set(4.6, 0.43, D / 2 + 2.6);
      cart2.rotation.y = -0.5;
      g.add(cart2);
      g.add(at(fruitCrate(0xe94f64), -1.9, 0.43, D / 2 + 2.7));
      g.add(at(fruitCrate(0xf2a03d), 0.1, 0.43, D / 2 + 2.7));
      g.add(at(fruitCrate(0x6fba57), 2.1, 0.43, D / 2 + 2.7));
    },
  },
  departamentos: {
    wall: 0xf3e9f7, skirt: 0x7a3f8c, height: 5.4, frame: PALETTE.gold, doorX: 0,
    roof: () => mansardRoof(0x7a3f8c, PALETTE.gold),
    interior: (g) => {
      g.add(shelves({ x: -3.4, width: 3.6, colors: [0x7a3f8c, 0xe98aa8, 0xf2b544, 0x54e0f0] }));
      g.add(shelves({ x: 3.4, width: 3.6, colors: [0xe94f64, 0x7a5fb0, 0xffffff, 0xf2b544] }));
      g.add(counter(0, 0x7a3f8c, 2.8));
    },
    decorate(g) {
      g.add(frontDeck(0xe9d5dd));
      // Segundo piso de vitrines: faixa de janelas douradas.
      for (let i = 0; i < 6; i++) {
        const win = roundedBox(1.35, 1.15, 0.12, 0xffe9a8, 0.06, {
          emissive: 0xf2b544, emissiveIntensity: 0.45,
        });
        win.position.set(-4.4 + i * 1.76, 4.75, D / 2 + 0.08);
        g.add(win);
      }
      for (const x of [-3.2, 3.2]) {
        const arch = facadeArch(1.6, PALETTE.gold);
        arch.position.set(x, 3.55, D / 2 + 0.18);
        g.add(arch);
      }
      // Escada rolante interna visível na lateral da entrada.
      const escalator = roundedBox(1.1, 0.28, 4.6, 0x9fb2ba, 0.08);
      escalator.position.set(4.9, 1.9, D / 2 + 1.4);
      escalator.rotation.x = -0.52;
      const rail = roundedBox(0.12, 0.12, 4.6, PALETTE.gold, 0.05);
      rail.position.set(4.35, 2.45, D / 2 + 1.4);
      rail.rotation.x = -0.52;
      g.add(escalator, rail);
      const mannequinA = mannequin(0x7a3f8c);
      mannequinA.position.set(-4.8, 0.43, D / 2 + 2.4);
      g.add(mannequinA);
      const mannequinB = mannequin(0xe94f64);
      mannequinB.position.set(-3.5, 0.43, D / 2 + 2.6);
      g.add(mannequinB);
    },
  },
  'grande-tecnologia': {
    wall: 0x1d2a3d, skirt: 0x123a5c, height: 5.2, frame: 0x54e0f0, doorX: 0,
    signBg: '#0d1c30', signFg: '#eafcff', glassTint: 0x1d3a52,
    roof: () => flatRoof(0x0d1c30, 0x54e0f0),
    interior: (g) => {
      g.add(shelves({ x: -3.2, width: 4.4, colors: [0x54e0f0, 0xe94f64, 0xf7c948, 0xb388eb], item: 'phone' }));
      g.add(shelves({ x: 3.2, width: 4.4, colors: [0xf7c948, 0x54e0f0, 0x6fba57, 0xe94f64], item: 'phone' }));
      g.add(counter(0, 0x1d2a3d, 3.0));
    },
    decorate(g) {
      g.add(frontDeck(0xb9c6cf));
      const screenFrame = roundedBox(6.4, 2.4, 0.2, 0x0d1c30, 0.1);
      screenFrame.position.set(0, BASE + 5.2 + 1.35, D / 2 - 0.7);
      const screen = screenPanel(6.1, 2.15);
      screen.position.set(0, BASE + 5.2 + 1.35, D / 2 - 0.58);
      g.add(screenFrame, screen);
      const stripMat = new THREE.MeshStandardMaterial({
        color: 0x54e0f0, emissive: 0x2fb7c9, emissiveIntensity: 1.6, roughness: 0.3,
      });
      for (const y of [4.35, 0.68]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(W + 0.15, 0.15, 0.1), stripMat);
        strip.position.set(0, y, D / 2 + 0.1);
        g.add(strip);
      }
      const phone = phoneSculpture();
      phone.scale.setScalar(1.25);
      phone.position.set(5.6, 0.25, D / 2 + 1.9);
      phone.rotation.y = -0.3;
      g.add(phone);
      const monitor = monitorSculpture();
      monitor.position.set(-4.9, 0.43, D / 2 + 2.4);
      monitor.rotation.y = 0.35;
      g.add(monitor);
    },
  },
  'centro-moda': {
    wall: 0xfdeef4, skirt: 0xc94f7c, height: 5.2, frame: PALETTE.gold, doorX: 0,
    roof: () => domeRoof(0xe98aa8, 0xc94f7c),
    interior: (g) => {
      g.add(shelves({ x: -3.4, width: 3.6, colors: [0xc94f7c, 0xf6bcc9, 0xf2b544, 0x7a5fb0] }));
      g.add(shelves({ x: 3.4, width: 3.6, colors: [0xe94f64, 0xffffff, 0xc94f7c, 0x54e0f0] }));
      g.add(counter(0, 0xc94f7c, 2.8));
    },
    decorate(g) {
      g.add(frontDeck(0xeed9e2));
      // Passarela de tapete vermelho com luzinhas laterais.
      const carpet = box(2.2, 0.06, 3.4, 0xc22e4a);
      carpet.position.set(0, 0.48, D / 2 + 1.9);
      g.add(carpet);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const bulb = sphere(0.11, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 1.1 });
          bulb.position.set(side * 1.25, 0.62, D / 2 + 0.6 + i * 0.85);
          bulb.castShadow = false;
          g.add(bulb);
        }
        const arch = facadeArch(1.6, PALETTE.gold);
        arch.position.set(side * 3.2, 3.6, D / 2 + 0.18);
        g.add(arch);
      }
      const hanger = hangerSculpture();
      hanger.position.set(-4.7, 0.43, D / 2 + 2.4);
      g.add(hanger);
      const mannequinA = mannequin(0xc94f7c);
      mannequinA.position.set(4.8, 0.43, D / 2 + 2.4);
      g.add(mannequinA);
      const mannequinB = mannequin(0x7a5fb0);
      mannequinB.position.set(3.6, 0.43, D / 2 + 2.7);
      g.add(mannequinB);
    },
  },
};

// ── Montagem ─────────────────────────────────────────────────────────────────

function buildStyledStore(def) {
  const cfg = STYLES[def.model.style];
  if (!cfg) throw new Error(`Modelo de loja desconhecido: ${def.model.style}`);
  const store = new THREE.Group();
  store.name = `store:${def.id}`;
  const H = cfg.height;

  // Sombra de contato suave sob o prédio.
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(1, 28),
    new THREE.MeshBasicMaterial({ color: 0x2e4a22, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.scale.set(W / 2 + 1.1, D / 2 + 1.6, 1);
  contact.position.set(0, 0.04, 0.7);
  store.add(contact);

  const plinth = roundedBox(W + 0.7, BASE, D + 0.7, PALETTE.stone, 0.12);
  plinth.position.y = BASE / 2;
  const walls = roundedBox(W, H, D, cfg.wall, 0.18);
  walls.position.y = BASE + H / 2;
  const skirt = roundedBox(W + 0.12, 0.9, D + 0.12, cfg.skirt, 0.1);
  skirt.position.y = 0.95;
  store.add(plinth, walls, skirt);

  // Pilastras nos cantos da fachada + faixa sob o telhado.
  for (const side of [-1, 1]) {
    const pilaster = roundedBox(0.55, H, 0.3, cfg.frame, 0.09);
    pilaster.position.set(side * (W / 2 - 0.28), BASE + H / 2, D / 2 + 0.06);
    store.add(pilaster);
  }
  const band = box(W + 0.24, 0.34, 0.2, cfg.frame);
  band.position.set(0, BASE + H - 0.2, D / 2 + 0.08);
  store.add(band);

  const roof = cfg.roof();
  roof.position.y = BASE + H;
  store.add(roof);

  // Placa principal sobre a fachada, com suportes.
  const sign = storeSign(def, { bg: cfg.signBg, fg: cfg.signFg });
  const signY = BASE + H + 1.02;
  sign.position.set(def.id === 'eletronicos' ? 2.4 : 0, signY, cfg.signZ ?? D / 2 - 0.35);
  store.add(sign);
  for (const dx of [-2.4, 2.4]) {
    const support = box(0.14, 1.05, 0.14, PALETTE.woodDark);
    support.position.set(sign.position.x + dx, BASE + H + 0.42, sign.position.z);
    store.add(support);
  }

  store.add(storefront({
    frame: cfg.frame,
    doorX: cfg.doorX,
    glassTint: cfg.glassTint ?? null,
    interior: cfg.interior,
  }));
  store.add(sideWindows(cfg.frame, 90 + def.id.length * 7));
  cfg.decorate?.(store);
  return store;
}

/**
 * Modelo 3D completo de um tipo de loja do catálogo.
 * Cafeteria reaproveita o Café Aurora detalhado do Prompt 01 (sem o anel
 * de seleção interno — a moldura agora é genérica, por lote, em world.js).
 */
export function createStoreModel(def) {
  let model;
  if (ATTRACTION_STYLES.includes(def.model.style)) {
    // Atrações da Etapa 14: modelo próprio em attractionModels.js
    // (já fundido lá dentro; merge abaixo é idempotente).
    model = createAttractionModel(def);
  } else if (def.model.style === 'cafe') {
    const cafe = createFirstStore({ id: def.id, name: def.name });
    cafe.selectionRing.visible = false;
    model = cafe.group;
  } else {
    model = buildStyledStore(def);
  }
  // Desempenho (Prompt 07): funde as peças estáticas por material — o modelo
  // inteiro custa poucos draw calls mesmo com o mapa completo.
  mergeStaticGroup(model);
  // Porte (Etapa 18): escala visual no lote via grupo interno — a animação
  // de construção e o LOD fundido preservam o tamanho do porte.
  const scale = sizeOf(brandOf(def.id).size).visualScale;
  if (scale.x !== 1 || scale.y !== 1 || scale.z !== 1) {
    const wrapper = new THREE.Group();
    wrapper.name = `store-size:${def.id}`;
    model.scale.set(scale.x, scale.y, scale.z);
    wrapper.add(model);
    wrapper.userData.sizeScale = scale;
    return wrapper;
  }
  return model;
}

/**
 * Transforma um modelo em prévia fantasma do modo de construção:
 * semitransparente, sem sombras e sem bloquear a leitura do lote.
 * `setGhostValid(group, valid)` alterna o tom (normal × vermelho).
 */
export function ghostify(model) {
  model.traverse((obj) => {
    obj.castShadow = false;
    obj.receiveShadow = false;
    if (obj.isMesh && obj.material) {
      obj.material = obj.material.clone();
      obj.material.transparent = true;
      obj.material.opacity = Math.min(obj.material.opacity ?? 1, 0.5);
      obj.material.depthWrite = false;
      if (obj.material.color) obj.userData.ghostBaseColor = obj.material.color.getHex();
      if (obj.material.emissive) {
        obj.userData.ghostBaseEmissive = obj.material.emissive.getHex();
        obj.userData.ghostBaseEmissiveIntensity = obj.material.emissiveIntensity ?? 0;
      }
    }
    if (obj.isLine) obj.visible = false;
  });
  return model;
}

export function setGhostValid(model, valid) {
  model.traverse((obj) => {
    if (!obj.isMesh || !obj.material?.color) return;
    if (valid) {
      if (obj.userData.ghostBaseColor !== undefined) obj.material.color.setHex(obj.userData.ghostBaseColor);
      if (obj.material.emissive && obj.userData.ghostBaseEmissive !== undefined) {
        obj.material.emissive.setHex(obj.userData.ghostBaseEmissive);
        obj.material.emissiveIntensity = obj.userData.ghostBaseEmissiveIntensity;
      }
      obj.material.opacity = 0.5;
    } else {
      obj.material.color.setHex(0xe2603f);
      if (obj.material.emissive) {
        obj.material.emissive.setHex(0xa8321c);
        obj.material.emissiveIntensity = 0.85;
      }
      obj.material.opacity = 0.68;
    }
  });
}

/**
 * Moldura pulsante de seleção/highlight ao redor de um lote.
 * `color` coral = loja selecionada; verde = lote livre no modo construção.
 */
export function createLotFrame(lot, color = 0xe2603f) {
  const frame = new THREE.Group();
  const frameMat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.95, depthWrite: false,
  });
  const frameW = lot.w - 1.1;
  const frameD = lot.d - 1.1;
  for (const side of [-1, 1]) {
    const longBar = new THREE.Mesh(new THREE.BoxGeometry(frameW, 0.16, 0.34), frameMat);
    longBar.position.set(0, 0.52, side * (frameD / 2));
    const shortBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, frameD), frameMat);
    shortBar.position.set(side * (frameW / 2), 0.52, 0);
    frame.add(longBar, shortBar);
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 9), frameMat);
      corner.position.set(side * (frameW / 2), 0.52, sz * (frameD / 2));
      frame.add(corner);
    }
  }
  frame.position.set(lot.x, 0, lot.z);
  frame.userData.material = frameMat;
  frame.visible = false;
  return frame;
}
