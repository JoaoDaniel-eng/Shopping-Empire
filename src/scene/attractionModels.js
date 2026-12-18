// ─────────────────────────────────────────────────────────────────────────────
// Modelos 3D das atrações (Etapa 14).
//
// Cada atração tem arquitetura e elemento-assinatura próprios — marquise de
// cinema, tapete vermelho VIP, pergolado de praça de alimentação, pista de
// boliche no deck, escorregador, anel VR, halter gigante, palco, colunata de
// museu, cúpula com anéis orbitais — montados das peças compartilhadas do
// jogo (materials.js, props.js, store.js), no mesmo espírito de stores.js.
//
// Convenções (iguais às lojas): frente para +z, base em y=0, prédio de
// ~10,8 × 6,8 sobre plinto de 0,5, deck frontal com topo em y≈0,43 até
// z≈+5,5 e altura total entre ~5 e ~8. Sem animações próprias: quem anima
// são os visitantes na cena. No fim, mergeStaticGroup funde as peças
// estáticas por material, como em createStoreModel.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import {
  PALETTE, at, box, cone, cylinder, mat, roundedBox, signMaterial, sphere, stripesTexture,
} from './materials.js';
import { createBench, createBush, createBunting, createPlanter } from './props.js';
import { framedWindow, glassPanel, terraceTable } from './store.js';
import { mergeStaticGroup } from './mergeStatic.js';
import { brandOf } from '../data/commercialConfig.js';

const W = 10.8; // largura do prédio
const D = 6.8; // profundidade
const BASE = 0.5; // altura do plinto
const FRONT = D / 2; // z da fachada (3,4)
const DECK_Y = 0.43; // topo do deck frontal
const DECK_Z = FRONT + 1.05; // centro do deck (frente em z≈5,5)

const noShadow = (obj) => obj.traverse((o) => { o.castShadow = false; });

/** Cor de destaque da atração como hex numérico (def.model.accent é CSS). */
function accentHex(def) {
  try {
    return new THREE.Color(def.model?.accent ?? '#d96c4f').getHex();
  } catch {
    return PALETTE.terracotta;
  }
}

// ── Peças compartilhadas ─────────────────────────────────────────────────────

/** Grupo base: sombra de contato suave + plinto de pedra. */
function startModel(def, plinthColor = PALETTE.stone) {
  const group = new THREE.Group();
  group.name = `attraction:${def.id}`;
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(1, 28),
    new THREE.MeshBasicMaterial({ color: 0x2e4a22, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.scale.set(W / 2 + 1.1, D / 2 + 1.6, 1);
  contact.position.set(0, 0.04, 0.7);
  const plinth = roundedBox(W + 0.7, BASE, D + 0.7, plinthColor, 0.12);
  plinth.position.y = BASE / 2;
  group.add(contact, plinth);
  return group;
}

/** Deck frontal (topo em DECK_Y, frente em z≈5,5) com linhas de tábua. */
function frontDeck(color = 0xc79a68, lineColor = PALETTE.woodDark) {
  const group = new THREE.Group();
  const deck = roundedBox(W - 0.6, 0.22, 2.15, color, 0.08);
  deck.position.set(0, 0.32, DECK_Z);
  group.add(deck);
  for (let i = 0; i < 5; i++) {
    const line = box(W - 0.7, 0.03, 0.06, lineColor);
    line.position.set(0, DECK_Y + 0.01, FRONT + 0.28 + i * 0.42);
    line.castShadow = false;
    group.add(line);
  }
  return group;
}

/** Placa principal com nome, tipo e ícone da atração. */
function attractionSign(def, { width = 6.4, bg = '#fff3df', fg = '#4a3428' } = {}) {
  const group = new THREE.Group();
  const board = roundedBox(width, 1.85, 0.22, PALETTE.woodDark, 0.1);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.25, 1.65),
    signMaterial({
      title: brandOf(def.id).name,
      subtitle: (def.kind ?? '').toLowerCase(),
      icon: def.model?.icon ?? null,
      accent: def.model?.accent ?? '#d96c4f',
      bg,
      fg,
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

/** Placa montada em (x, y, z) com suportes descendo até `supportTo`. */
function mountSign(group, def, { x = 0, y, z = FRONT - 0.35, width = 6.4, bg, fg, supportTo }) {
  const sign = attractionSign(def, { width, bg, fg });
  sign.position.set(x, y, z);
  group.add(sign);
  const bottom = y - 0.92;
  const height = bottom - supportTo;
  if (height > 0.12) {
    const dx = Math.min(2.4, width / 2 - 0.8);
    for (const side of [-dx, dx]) {
      const support = box(0.14, height, 0.14, PALETTE.woodDark);
      support.position.set(x + side, supportTo + height / 2, z);
      group.add(support);
    }
  }
  return sign;
}

/**
 * Corpo do prédio com cavidade real atrás da fachada: bloco de fundo,
 * paredes laterais, verga sobre a vitrine e rodapé colorido. Assim o
 * interior montado por glassFront aparece de verdade atrás do vidro.
 * Devolve o y do topo das paredes.
 */
function bodyShell(group, { wall, skirt, height, frame }) {
  const topY = BASE + height;
  const back = roundedBox(W, height, D - 1.9, wall, 0.18);
  back.position.set(0, BASE + height / 2, -0.95); // face frontal em z=1,5
  group.add(back);
  for (const side of [-1, 1]) {
    const sideWall = roundedBox(0.62, height, D, wall, 0.14);
    sideWall.position.set(side * (W / 2 - 0.31), BASE + height / 2, 0);
    group.add(sideWall);
    const sideSkirt = roundedBox(0.74, 0.9, D + 0.12, skirt, 0.1);
    sideSkirt.position.set(side * (W / 2 - 0.31), 0.95, 0);
    group.add(sideSkirt);
    const pilaster = roundedBox(0.55, height, 0.3, frame, 0.09);
    pilaster.position.set(side * (W / 2 - 0.28), BASE + height / 2, FRONT + 0.06);
    group.add(pilaster);
  }
  // Verga frontal acima da vitrine (a vitrine vai até y≈3,7).
  const lintelH = topY - 3.7;
  if (lintelH > 0.1) {
    const lintel = roundedBox(W, lintelH, 0.4, wall, 0.1);
    lintel.position.set(0, 3.7 + lintelH / 2, FRONT - 0.2);
    group.add(lintel);
  }
  const frontSkirt = roundedBox(W + 0.12, 0.9, 0.3, skirt, 0.1);
  frontSkirt.position.set(0, 0.95, FRONT - 0.05);
  const backSkirt = roundedBox(W + 0.12, 0.9, 0.3, skirt, 0.1);
  backSkirt.position.set(0, 0.95, -FRONT + 0.05);
  const band = box(W + 0.24, 0.34, 0.2, frame);
  band.position.set(0, topY - 0.2, FRONT + 0.08);
  group.add(frontSkirt, backSkirt, band);
  return topY;
}

/** Telhado plano em duas lajes. Devolve o y da superfície superior. */
function flatTop(group, topY, color, trim, { ac = false, bushSeed = null } = {}) {
  const slab = roundedBox(W + 0.9, 0.42, D + 0.9, color, 0.14);
  slab.position.y = topY + 0.21;
  const top = roundedBox(W - 0.6, 0.3, D - 0.6, trim, 0.12);
  top.position.y = topY + 0.55;
  group.add(slab, top);
  if (ac) {
    const unit = roundedBox(1.5, 0.8, 1.1, 0xd8dee2, 0.1);
    unit.position.set(-3.9, topY + 1.05, -2.0);
    const fan = cylinder(0.38, 0.38, 0.1, 0x9fb2ba, 18);
    fan.position.set(-3.9, topY + 1.48, -2.0);
    group.add(unit, fan);
  }
  if (bushSeed !== null) group.add(at(createBush(bushSeed, 1.25), 4.0, topY + 0.62, -2.2));
  return topY + 0.7;
}

/**
 * Fachada de vidro com caixilhos, porta e interior visível na cavidade.
 * `interior(group)` monta balcões/equipamentos entre z=1,5 e a fachada.
 */
function glassFront(group, { frame, doorX = 0, tint = null, backColor = 0xf7d9ae, interior = null }) {
  const frontZ = FRONT + 0.02;
  const inside = new THREE.Group();
  const backWall = box(W - 1.2, 3.6, 0.15, backColor);
  backWall.position.set(0, 2.3, 1.58);
  const floor = box(W - 1.2, 0.1, 1.85, 0xe8d8c0);
  floor.position.set(0, 0.55, 2.45);
  inside.add(backWall, floor);
  interior?.(inside);
  noShadow(inside);
  group.add(inside);

  const glassMat = tint
    ? new THREE.MeshStandardMaterial({
      color: tint, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.58,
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
  const doorFrame = roundedBox(1.7, 3.0, 0.16, frame, 0.06);
  doorFrame.position.set(doorX, 2.3, frontZ + 0.02);
  const doorGlass = makeGlass(1.35, 2.55);
  doorGlass.position.set(doorX, 2.42, frontZ + 0.12);
  const handle = cylinder(0.045, 0.045, 0.85, PALETTE.gold, 10, { roughness: 0.35 });
  handle.position.set(doorX + 0.57, 2.15, frontZ + 0.24);
  const step = roundedBox(2.3, 0.22, 0.9, PALETTE.stone, 0.07);
  step.position.set(doorX, 0.42, frontZ + 0.45);
  group.add(doorFrame, doorGlass, handle, step);
}

/** Balcão do interior (atrás da vitrine). */
function innerCounter(x, color, width = 3.4, z = 2.35) {
  const group = new THREE.Group();
  const body = roundedBox(width, 1.15, 0.8, color, 0.08);
  body.position.set(x, 1.15, z);
  const top = roundedBox(width + 0.25, 0.12, 0.95, PALETTE.cream, 0.05);
  top.position.set(x, 1.77, z);
  group.add(body, top);
  return group;
}

/** Janelas laterais emolduradas com floreiras. */
function sideWindows(group, frame, seed = 300) {
  for (const side of [-1, 1]) {
    for (const z of [-1.7, 1.5]) {
      const win = framedWindow(1.5, 1.7, frame);
      win.position.set(side * (W / 2 + 0.04), 2.9, z);
      win.rotation.y = side * Math.PI / 2;
      group.add(win);
      const flowerBox = roundedBox(1.6, 0.32, 0.4, PALETTE.terracotta, 0.08);
      flowerBox.position.set(side * (W / 2 + 0.24), 1.82, z);
      group.add(flowerBox);
      group.add(at(createBush(seed + z * 3 + side, 0.75), side * (W / 2 + 0.24), 1.95, z));
    }
  }
}

/** Toldo listrado inclinado com borda ondulada (origem na linha da fachada). */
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

/** Fileira de lâmpadas acesas entre x0 e x1. */
function bulbRow(group, x0, x1, y, z, count, color = 0xffe3a3) {
  for (let i = 0; i < count; i++) {
    const bulb = sphere(0.11, 0xfff2cf, { emissive: color, emissiveIntensity: 1.25, roughness: 0.3 });
    bulb.position.set(x0 + (i / (count - 1)) * (x1 - x0), y, z);
    bulb.castShadow = false;
    group.add(bulb);
  }
}

/** Faixa luminosa (neon) fina. */
function neonStrip(w, h, d, color, intensity = 1.2) {
  const strip = roundedBox(w, h, d, color, 0.04, { emissive: color, emissiveIntensity: intensity, roughness: 0.3 });
  strip.castShadow = false;
  return strip;
}

/** Cartaz/quadro emoldurado com arte abstrata simples (sol + montanha). */
function posterPanel(w, h, color, frameColor = PALETTE.gold) {
  const group = new THREE.Group();
  const frame = roundedBox(w, h, 0.12, frameColor, 0.05);
  const canvas = roundedBox(w - 0.22, h - 0.22, 0.06, color, 0.03, { roughness: 0.5 });
  canvas.position.z = 0.05;
  const sun = sphere(Math.min(w, h) * 0.2, PALETTE.cream, { roughness: 0.6 });
  sun.scale.z = 0.3;
  sun.position.set(-w * 0.18, h * 0.22, 0.1);
  const hill = cone(Math.min(w, h) * 0.34, h * 0.42, 0x2e4a44, 4, { flat: true });
  hill.scale.z = 0.22;
  hill.rotation.y = Math.PI / 4;
  hill.position.set(w * 0.14, -h * 0.24, 0.09);
  group.add(frame, canvas, sun, hill);
  return group;
}

/** Estrela extrudada (marquise/premiação), origem no centro. */
function starSculpture(scale = 1, color = PALETTE.gold) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const radius = i % 2 ? 0.44 : 1.0;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const star = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.24, bevelEnabled: false }),
    mat(color, { roughness: 0.3, emissive: 0xcc8800, emissiveIntensity: 0.4 }),
  );
  star.castShadow = true;
  star.scale.setScalar(scale);
  return star;
}

/** Rolo de filme gigante, origem no centro, frente para +z. */
function filmReel(scale = 1) {
  const group = new THREE.Group();
  const reel = cylinder(1.15, 1.15, 0.28, 0x33265c, 28);
  reel.rotation.x = Math.PI / 2;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.09, 10, 36),
    mat(PALETTE.gold, { roughness: 0.3, emissive: 0x8a5a00, emissiveIntensity: 0.3 }),
  );
  rim.position.z = 0.15;
  rim.castShadow = true;
  group.add(reel, rim);
  for (const [dx, dy] of [[0, 0.55], [0.52, -0.32], [-0.52, -0.32]]) {
    const hole = cylinder(0.3, 0.3, 0.34, PALETTE.cream, 18);
    hole.rotation.x = Math.PI / 2;
    hole.position.set(dx, dy, 0.02);
    group.add(hole);
  }
  const hub = cylinder(0.2, 0.2, 0.42, PALETTE.gold, 14);
  hub.rotation.x = Math.PI / 2;
  group.add(hub);
  group.scale.setScalar(scale);
  return group;
}

/** Coroa dourada com joias, origem na base. */
function crownSculpture(scale = 1) {
  const group = new THREE.Group();
  const band = cylinder(0.78, 0.86, 0.42, PALETTE.gold, 20, { roughness: 0.28 });
  band.position.y = 0.21;
  group.add(band);
  const jewelColors = [0xe94f64, 0x54e0f0, 0xb388eb, 0xe94f64, 0x54e0f0, 0xb388eb];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const spike = cone(0.2, 0.72, PALETTE.gold, 10, { roughness: 0.28 });
    spike.position.set(Math.cos(angle) * 0.72, 0.72, Math.sin(angle) * 0.72);
    const orb = sphere(0.13, jewelColors[i], { roughness: 0.25, emissive: jewelColors[i], emissiveIntensity: 0.35 });
    orb.position.set(Math.cos(angle) * 0.72, 1.16, Math.sin(angle) * 0.72);
    const jewel = sphere(0.11, jewelColors[(i + 2) % 6], { roughness: 0.25 });
    jewel.position.set(Math.cos(angle) * 0.84, 0.22, Math.sin(angle) * 0.84);
    group.add(spike, orb, jewel);
  }
  group.scale.setScalar(scale);
  return group;
}

/** Taça dourada de champanhe, origem na base. */
function gobletSculpture(scale = 1) {
  const group = new THREE.Group();
  const foot = cylinder(0.34, 0.4, 0.1, PALETTE.gold, 16, { roughness: 0.3 });
  foot.position.y = 0.05;
  const stem = cylinder(0.06, 0.08, 0.62, PALETTE.gold, 10, { roughness: 0.3 });
  stem.position.y = 0.4;
  const cup = cone(0.46, 0.78, 0xf7d774, 18, { roughness: 0.25 });
  cup.rotation.x = Math.PI;
  cup.position.y = 1.08;
  const wine = sphere(0.34, 0xfff0b8, { roughness: 0.2, emissive: 0xcc9900, emissiveIntensity: 0.25 });
  wine.scale.y = 0.45;
  wine.position.y = 1.42;
  const bubble = sphere(0.1, PALETTE.cream, { roughness: 0.3 });
  bubble.position.set(0.14, 1.66, 0.05);
  group.add(foot, stem, cup, wine, bubble);
  group.scale.setScalar(scale);
  return group;
}

/** Pino de boliche (origem na base, ~2,3 de altura na escala 1). */
function bowlingPin(scale = 1) {
  const group = new THREE.Group();
  const bulb = sphere(0.52, PALETTE.white, { roughness: 0.35 });
  bulb.scale.y = 1.28;
  bulb.position.y = 0.62;
  const shoulder = sphere(0.37, PALETTE.white, { roughness: 0.35 });
  shoulder.position.y = 1.28;
  const neck = cylinder(0.2, 0.26, 0.55, PALETTE.white, 16, { roughness: 0.35 });
  neck.position.y = 1.62;
  const head = sphere(0.3, PALETTE.white, { roughness: 0.35 });
  head.scale.y = 1.15;
  head.position.y = 2.02;
  group.add(bulb, shoulder, neck, head);
  for (const y of [1.72, 1.88]) {
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.05, 8, 20), mat(0xe94f64, { roughness: 0.4 }));
    stripe.rotation.x = Math.PI / 2;
    stripe.position.y = y;
    stripe.castShadow = true;
    group.add(stripe);
  }
  group.scale.setScalar(scale);
  return group;
}

/** Bola de boliche com furos, origem no centro. */
function bowlingBall(r, color) {
  const group = new THREE.Group();
  const ball = sphere(r, color, { roughness: 0.22 });
  group.add(ball);
  for (const [dx, dy] of [[-0.28, 0.42], [0.05, 0.58], [0.34, 0.34]]) {
    const hole = sphere(r * 0.16, 0x1c1428, { roughness: 0.6 });
    hole.scale.z = 0.45;
    hole.position.set(dx * r * 1.6, dy * r * 1.6, r * 0.86);
    group.add(hole);
  }
  return group;
}

/** Halter gigante (barra ao longo de x), origem no centro da barra. */
function dumbbellSculpture(length = 3.6, plateColor = 0x2b3440, accent = 0xf2785c) {
  const group = new THREE.Group();
  const bar = cylinder(0.13, 0.13, length, 0x9fb2ba, 12, { roughness: 0.3 });
  bar.rotation.z = Math.PI / 2;
  group.add(bar);
  for (const side of [-1, 1]) {
    const big = cylinder(0.82, 0.82, 0.34, plateColor, 24, { roughness: 0.45 });
    big.rotation.z = Math.PI / 2;
    big.position.x = side * (length / 2 - 0.42);
    const small = cylinder(0.6, 0.6, 0.3, accent, 22, { roughness: 0.45 });
    small.rotation.z = Math.PI / 2;
    small.position.x = side * (length / 2 - 0.08);
    const cap = sphere(0.17, PALETTE.gold, { roughness: 0.3 });
    cap.position.x = side * (length / 2 + 0.12);
    group.add(big, small, cap);
  }
  return group;
}

/** Headset de realidade virtual gigante, origem no centro, frente +z. */
function headsetSculpture(scale = 1) {
  const group = new THREE.Group();
  const visor = roundedBox(2.3, 1.05, 0.78, 0x1c2432, 0.3, { roughness: 0.3 });
  const lensBand = neonStrip(1.9, 0.34, 0.1, 0x54e0f0, 1.5);
  lensBand.position.set(0, 0.08, 0.42);
  const noseBridge = roundedBox(0.5, 0.3, 0.1, 0x1c2432, 0.08);
  noseBridge.position.set(0, -0.42, 0.4);
  group.add(visor, lensBand, noseBridge);
  const strap = new THREE.Mesh(
    new THREE.TorusGeometry(1.12, 0.1, 10, 28, Math.PI),
    mat(0x2b3a52, { roughness: 0.5 }),
  );
  strap.rotation.y = Math.PI / 2;
  strap.scale.set(0.75, 1, 1);
  strap.position.z = -0.35;
  strap.castShadow = true;
  group.add(strap);
  for (const side of [-1, 1]) {
    const earCup = cylinder(0.34, 0.34, 0.24, 0xff5d8f, 18, { roughness: 0.4 });
    earCup.rotation.z = Math.PI / 2;
    earCup.position.set(side * 1.28, -0.05, -0.1);
    const arm = box(0.3, 0.14, 0.14, 0x2b3a52);
    arm.position.set(side * 1.12, 0.32, -0.1);
    group.add(earCup, arm);
  }
  group.scale.setScalar(scale);
  return group;
}

/** Cadeira simples (origem no piso, encosto em -z: senta olhando +z). */
function simpleChair(color) {
  const group = new THREE.Group();
  const seat = roundedBox(0.56, 0.09, 0.52, color, 0.04);
  seat.position.y = 0.48;
  const back = roundedBox(0.56, 0.62, 0.09, color, 0.04);
  back.position.set(0, 0.86, -0.24);
  group.add(seat, back);
  for (const [lx, lz] of [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.2], [0.22, 0.2]]) {
    const leg = cylinder(0.035, 0.035, 0.48, PALETTE.ink, 7);
    leg.position.set(lx, 0.24, lz);
    group.add(leg);
  }
  return group;
}

/** Totem interativo com tela inclinada acesa, origem na base. */
function interactiveTotem(screenColor) {
  const group = new THREE.Group();
  const foot = roundedBox(0.72, 0.16, 0.6, 0x2b3440, 0.06);
  foot.position.y = 0.08;
  const post = roundedBox(0.34, 1.05, 0.22, 0x3a4656, 0.06);
  post.position.y = 0.66;
  const screenFrame = roundedBox(0.92, 1.15, 0.1, 0x1c2432, 0.06);
  screenFrame.position.set(0, 1.62, 0.06);
  screenFrame.rotation.x = -0.28;
  const screen = neonStrip(0.76, 0.98, 0.05, screenColor, 0.85);
  screen.position.set(0, 1.64, 0.13);
  screen.rotation.x = -0.28;
  group.add(foot, post, screenFrame, screen);
  return group;
}

// ── Cinema Complexo: marquise clássica com lâmpadas, cartazes, bilheteria ───

function buildCinemaComplexo(def) {
  const g = startModel(def);
  const topY = bodyShell(g, { wall: 0x4a3b78, skirt: 0x33265c, height: 4.8, frame: PALETTE.gold });
  const roofY = flatTop(g, topY, PALETTE.gold, 0x33265c);
  glassFront(g, {
    frame: PALETTE.gold, doorX: 0, tint: 0x3a2f5e, backColor: 0x2c2148,
    interior: (inside) => {
      inside.add(innerCounter(-3.3, 0x33265c, 3.4)); // bomboniere esquerda
      inside.add(innerCounter(3.3, 0xe94f64, 3.4)); // bomboniere direita
      for (let i = 0; i < 6; i++) {
        const x = -4.3 + i * 0.52 + (i > 2 ? 2.6 : 0);
        const bucket = cylinder(0.2, 0.15, 0.38, i % 2 ? 0xfff3df : 0xe94f64, 12);
        bucket.position.set(x, 2.0, 2.35);
        const popcorn = sphere(0.19, 0xfff6d8, { roughness: 0.9 });
        popcorn.scale.y = 0.6;
        popcorn.position.set(x, 2.22, 2.35);
        inside.add(bucket, popcorn);
      }
      // Tela acesa ao fundo, entre os balcões.
      const screen = neonStrip(2.6, 1.7, 0.08, 0xbfeaff, 0.7);
      screen.position.set(0, 2.7, 1.72);
      inside.add(screen);
    },
  });
  sideWindows(g, PALETTE.gold, 310);
  g.add(frontDeck(0x5a4a8a, 0x33265c));

  // Marquise grande sobre o deck, sustentada por colunas douradas.
  const marquee = roundedBox(W - 0.2, 0.32, 2.2, 0xe94f64, 0.1);
  marquee.position.set(0, 4.32, FRONT + 0.95);
  const marqueeBand = roundedBox(W - 0.2, 0.9, 0.18, PALETTE.cream, 0.06, {
    emissive: 0xffe9a8, emissiveIntensity: 0.4,
  });
  marqueeBand.position.set(0, 3.88, FRONT + 2.0);
  g.add(marquee, marqueeBand);
  bulbRow(g, -4.9, 4.9, 4.22, FRONT + 2.12, 15);
  bulbRow(g, -4.9, 4.9, 3.54, FRONT + 2.12, 15);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const bulb = sphere(0.11, 0xfff2cf, { emissive: 0xffe3a3, emissiveIntensity: 1.25 });
      bulb.position.set(side * (W / 2 - 0.05), 3.54 + i * 0.34, FRONT + 2.12);
      bulb.castShadow = false;
      g.add(bulb);
    }
    const column = cylinder(0.13, 0.17, 3.75, PALETTE.gold, 12, { roughness: 0.35 });
    column.position.set(side * 4.95, DECK_Y + 1.87, FRONT + 1.85);
    const capital = sphere(0.2, 0xe94f64, { roughness: 0.4 });
    capital.position.set(side * 4.95, 4.18, FRONT + 1.85);
    g.add(column, capital);
  }

  // Cartazes laterais sobre a vitrine.
  const posterColors = [0x3a9ad9, 0xf2785c, 0x6fba57, 0xb388eb];
  posterColors.forEach((color, i) => {
    const x = i < 2 ? -4.45 + i * 1.5 : 2.95 + (i - 2) * 1.5;
    const poster = posterPanel(1.25, 1.85, color);
    poster.position.set(x, 2.35, FRONT + 0.22);
    g.add(poster);
  });

  // Bilheteria no deck, à direita da entrada.
  const booth = new THREE.Group();
  const boothBody = roundedBox(1.9, 2.3, 1.05, 0x33265c, 0.1);
  boothBody.position.y = 1.15;
  const boothGlass = glassPanel(1.45, 1.05);
  boothGlass.position.set(0, 1.55, 0.55);
  const boothCounter = roundedBox(1.7, 0.12, 0.4, PALETTE.gold, 0.05);
  boothCounter.position.set(0, 0.98, 0.62);
  const boothRoof = cone(1.35, 0.7, 0xe94f64, 4, { flat: true });
  boothRoof.rotation.y = Math.PI / 4;
  boothRoof.position.y = 2.65;
  const boothSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.5),
    signMaterial({ title: 'Bilheteria', accent: '#e94f64', bg: '#fff3df', fg: '#33265c' }),
  );
  boothSign.position.set(0, 2.28, 0.56);
  booth.add(boothBody, boothGlass, boothCounter, boothRoof, boothSign);
  booth.position.set(3.85, DECK_Y, FRONT + 1.15);
  g.add(booth);

  // Cordão de fila à esquerda + vaso.
  for (const x of [-4.3, -2.9, -1.5]) {
    const post = cylinder(0.05, 0.16, 0.95, PALETTE.gold, 10, { roughness: 0.35 });
    post.position.set(x, DECK_Y + 0.47, FRONT + 1.75);
    const knob = sphere(0.09, PALETTE.gold, { roughness: 0.3 });
    knob.position.set(x, DECK_Y + 0.98, FRONT + 1.75);
    g.add(post, knob);
  }
  for (const x of [-3.6, -2.2]) {
    const rope = cylinder(0.045, 0.045, 1.42, 0xe94f64, 8);
    rope.rotation.z = Math.PI / 2;
    rope.position.set(x, DECK_Y + 0.86, FRONT + 1.75);
    g.add(rope);
  }
  g.add(at(createPlanter(311, 1.05), -5.0, DECK_Y, FRONT + 0.75));

  // Assinatura no telhado: rolo de filme + estrela, placa entre eles.
  const reel = filmReel(0.85);
  reel.position.set(-4.15, roofY + 0.95, 0.9);
  const star = starSculpture(0.95);
  star.position.set(4.15, roofY + 1.0, 0.9);
  g.add(reel, star);
  for (const x of [-4.15, 4.15]) {
    const pole = cylinder(0.08, 0.1, 0.75, PALETTE.woodDark, 9);
    pole.position.set(x, roofY + 0.32, 0.9);
    g.add(pole);
  }
  mountSign(g, def, { y: roofY + 1.05, z: FRONT - 0.35, bg: '#33265c', fg: '#fff3df', supportTo: roofY });
  return g;
}

// ── Cinema VIP: fachada escura premium, tapete vermelho, cordões dourados ───

function buildCinemaVip(def) {
  const g = startModel(def, 0x8a7a5c);
  const topY = bodyShell(g, { wall: 0x2a2233, skirt: 0x17121f, height: 4.8, frame: PALETTE.gold });
  // Telhado escalonado escuro com filete dourado.
  const eave = roundedBox(W + 0.9, 0.36, D + 0.9, PALETTE.gold, 0.12);
  eave.position.y = topY + 0.18;
  const upper = roundedBox(W - 1.6, 0.85, D - 1.6, 0x17121f, 0.16);
  upper.position.y = topY + 0.78;
  const upperTrim = box(W - 1.4, 0.14, D - 1.4, PALETTE.gold);
  upperTrim.position.y = topY + 1.24;
  g.add(eave, upper, upperTrim);
  const roofY = topY + 1.3;

  glassFront(g, {
    frame: PALETTE.gold, doorX: 0, tint: 0x241a33, backColor: 0x1d1626,
    interior: (inside) => {
      inside.add(innerCounter(-3.6, 0x17121f, 2.8)); // bar premium
      for (let i = 0; i < 4; i++) {
        const bottle = cylinder(0.11, 0.13, 0.5, [0xf2b544, 0xe94f64, 0x6fba57, 0xb388eb][i], 10, { roughness: 0.25 });
        bottle.position.set(-4.5 + i * 0.55, 2.08, 2.35);
        inside.add(bottle);
      }
      // Poltronas reclináveis visíveis à direita.
      for (const x of [2.3, 3.7]) {
        const seat = roundedBox(1.05, 0.55, 0.95, 0x6e1423, 0.16);
        seat.position.set(x, 0.95, 2.45);
        const backrest = roundedBox(1.05, 1.15, 0.3, 0x8a1c2e, 0.14);
        backrest.position.set(x, 1.55, 2.05);
        backrest.rotation.x = -0.22;
        inside.add(seat, backrest);
      }
      const glow = neonStrip(3.2, 0.12, 0.06, 0xf2b544, 1.0);
      glow.position.set(0, 3.35, 1.7);
      inside.add(glow);
    },
  });
  sideWindows(g, PALETTE.gold, 320);
  g.add(frontDeck(0x3a3049, 0x17121f));

  // Colunas douradas e arco sobre a porta.
  for (const x of [-4.7, -2.35, 2.35, 4.7]) {
    const column = cylinder(0.17, 0.22, 3.55, PALETTE.gold, 14, { roughness: 0.3 });
    column.position.set(x, DECK_Y + 1.78, FRONT + 0.55);
    const capital = roundedBox(0.52, 0.22, 0.52, PALETTE.gold, 0.06, { roughness: 0.3 });
    capital.position.set(x, DECK_Y + 3.66, FRONT + 0.55);
    const base = roundedBox(0.52, 0.26, 0.52, 0x17121f, 0.06);
    base.position.set(x, DECK_Y + 0.13, FRONT + 0.55);
    g.add(column, capital, base);
  }
  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(1.35, 0.13, 10, 28, Math.PI),
    mat(PALETTE.gold, { roughness: 0.3, emissive: 0x8a5a00, emissiveIntensity: 0.35 }),
  );
  arch.position.set(0, 3.62, FRONT + 0.3);
  arch.castShadow = true;
  g.add(arch);
  const canopy = roundedBox(3.6, 0.18, 1.7, 0x17121f, 0.08);
  canopy.position.set(0, 4.05, FRONT + 0.8);
  const canopyTrim = box(3.6, 0.1, 0.12, PALETTE.gold);
  canopyTrim.position.set(0, 3.98, FRONT + 1.62);
  g.add(canopy, canopyTrim);
  bulbRow(g, -1.55, 1.55, 3.92, FRONT + 1.7, 7);

  // Tapete vermelho da porta até a frente do deck, com bordas douradas.
  const carpet = box(2.7, 0.07, 2.15, 0xa31621, { roughness: 0.95 });
  carpet.position.set(0, DECK_Y + 0.04, DECK_Z);
  g.add(carpet);
  for (const side of [-1, 1]) {
    const border = box(0.14, 0.08, 2.15, PALETTE.gold);
    border.position.set(side * 1.42, DECK_Y + 0.04, DECK_Z);
    g.add(border);
  }
  // Cordões de fila dourados dos dois lados do tapete.
  for (const side of [-1, 1]) {
    for (const z of [FRONT + 0.55, FRONT + 1.35, FRONT + 2.0]) {
      const post = cylinder(0.05, 0.17, 1.0, PALETTE.gold, 10, { roughness: 0.3 });
      post.position.set(side * 1.85, DECK_Y + 0.5, z);
      const knob = sphere(0.1, PALETTE.gold, { roughness: 0.25 });
      knob.position.set(side * 1.85, DECK_Y + 1.04, z);
      g.add(post, knob);
    }
    for (const z of [FRONT + 0.95, FRONT + 1.68]) {
      const rope = cylinder(0.05, 0.05, 0.82, 0xa31621, 8, { roughness: 0.9 });
      rope.rotation.x = Math.PI / 2;
      rope.position.set(side * 1.85, DECK_Y + 0.9, z);
      g.add(rope);
    }
  }

  // Assinatura: coroa sobre a cobertura da porta + taças flanqueando o deck.
  const crown = crownSculpture(0.95);
  crown.position.set(0, 4.14, FRONT + 0.8);
  g.add(crown);
  for (const side of [-1, 1]) {
    const pedestal = cylinder(0.42, 0.52, 0.85, 0x17121f, 14);
    pedestal.position.set(side * 4.45, DECK_Y + 0.42, FRONT + 1.55);
    const goblet = gobletSculpture(1.25);
    goblet.position.set(side * 4.45, DECK_Y + 0.85, FRONT + 1.55);
    g.add(pedestal, goblet);
    g.add(at(createPlanter(321 + side, 1.0), side * 5.0, DECK_Y, FRONT + 0.45));
  }
  const star = starSculpture(0.72);
  star.position.set(0, roofY + 0.55, -0.6);
  const starPole = cylinder(0.07, 0.09, 0.6, PALETTE.woodDark, 9);
  starPole.position.set(0, roofY + 0.2, -0.6);
  g.add(star, starPole);
  mountSign(g, def, { y: roofY + 0.55, z: FRONT - 0.35, bg: '#17121f', fg: '#f7d774', supportTo: topY + 0.36 });
  return g;
}

// ── Praça de Alimentação: pergolado aberto, mesas com guarda-sóis, balcões ──

function buildPracaAlimentacao(def) {
  const g = startModel(def);
  // Fundo baixo com os balcões; a frente é aberta (pergolado), sem vitrine.
  const backWall = roundedBox(W, 3.9, 1.5, 0xfff0d6, 0.16);
  backWall.position.set(0, BASE + 1.95, -FRONT + 0.75);
  const backSkirt = roundedBox(W + 0.12, 0.9, 1.62, PALETTE.coral, 0.1);
  backSkirt.position.set(0, 0.95, -FRONT + 0.75);
  const backRoof = roundedBox(W + 0.9, 0.4, 2.6, PALETTE.terracotta, 0.14);
  backRoof.position.set(0, BASE + 4.1, -FRONT + 1.0);
  g.add(backWall, backSkirt, backRoof);
  for (const side of [-1, 1]) {
    const sideWall = roundedBox(0.55, 2.2, 4.6, 0xf6c390, 0.12);
    sideWall.position.set(side * (W / 2 - 0.28), BASE + 1.1, -0.6);
    g.add(sideWall);
  }
  // Piso interno da praça (sobre o plinto, até o deck).
  const floor = roundedBox(W - 0.6, 0.18, 5.4, 0xe9dcc3, 0.06);
  floor.position.set(0, 0.52, 0.75);
  g.add(floor);
  g.add(frontDeck(0xd8b083));

  // Quatro balcões de comida coloridos ao fundo, cada um com toldinho.
  const stalls = [
    { x: -4.05, color: 0xe94f64, awning: '#e94f64', food: 0xf7c948 },
    { x: -1.35, color: 0x2e7d7b, awning: '#2e7d7b', food: 0x6fba57 },
    { x: 1.35, color: 0xf2b544, awning: '#f2b544', food: 0xe94f64 },
    { x: 4.05, color: 0x7a5fb0, awning: '#7a5fb0', food: 0xf6bcc9 },
  ];
  for (const stall of stalls) {
    const counterBody = roundedBox(2.35, 1.2, 0.85, stall.color, 0.09);
    counterBody.position.set(stall.x, 1.2, -1.15);
    const counterTop = roundedBox(2.55, 0.12, 1.0, PALETTE.cream, 0.05);
    counterTop.position.set(stall.x, 1.86, -1.15);
    g.add(counterBody, counterTop);
    for (let i = 0; i < 3; i++) {
      const dish = cylinder(0.24, 0.18, 0.14, PALETTE.cream, 14);
      dish.position.set(stall.x - 0.65 + i * 0.65, 1.99, -1.15);
      const food = sphere(0.19, stall.food, { roughness: 0.7 });
      food.scale.y = 0.55;
      food.position.set(stall.x - 0.65 + i * 0.65, 2.1, -1.15);
      g.add(dish, food);
    }
    const menu = roundedBox(1.7, 0.85, 0.09, 0x2e4a44, 0.05);
    menu.position.set(stall.x, 3.15, -1.78);
    g.add(menu);
    for (let i = 0; i < 3; i++) {
      const line = box(1.3 - i * 0.25, 0.09, 0.04, PALETTE.cream);
      line.position.set(stall.x - 0.1 + i * 0.12, 3.38 - i * 0.24, -1.72);
      line.castShadow = false;
      g.add(line);
    }
    const awning = stripedAwning(stall.awning, '#fff3df', 2.5);
    awning.scale.set(1, 0.85, 0.8);
    awning.position.set(stall.x, 3.72, -1.85);
    g.add(awning);
  }

  // Pergolado aberto sobre a área das mesas e o deck.
  const pergolaY = 3.55;
  for (const x of [-5.0, -1.7, 1.7, 5.0]) {
    for (const z of [FRONT + 1.95, 0.9]) {
      const post = cylinder(0.1, 0.13, pergolaY - DECK_Y, PALETTE.woodDark, 9);
      post.position.set(x, DECK_Y + (pergolaY - DECK_Y) / 2, z);
      g.add(post);
    }
    g.add(at(createBush(330 + x * 3, 0.8), x, pergolaY + 0.12, FRONT + 1.95));
  }
  for (let i = 0; i < 7; i++) {
    const beam = box(0.16, 0.15, 5.6, PALETTE.wood);
    beam.position.set(-5.0 + i * (10 / 6), pergolaY + 0.08, 1.55);
    g.add(beam);
  }
  for (const z of [FRONT + 1.95, 0.9]) {
    const cross = box(W - 0.2, 0.2, 0.18, PALETTE.woodDark);
    cross.position.set(0, pergolaY - 0.05, z);
    g.add(cross);
  }
  bulbRow(g, -4.8, 4.8, pergolaY - 0.32, FRONT + 1.95, 13);

  // Mesas com guarda-sóis no deck e na área interna.
  g.add(at(terraceTable(0.7), -3.85, DECK_Y, FRONT + 1.25));
  g.add(at(terraceTable(2.2), -0.15, DECK_Y, FRONT + 1.45));
  g.add(at(terraceTable(3.9), 3.75, DECK_Y, FRONT + 1.25));
  g.add(at(terraceTable(5.1), -2.6, 0.61, 1.9));
  g.add(at(terraceTable(1.4), 2.7, 0.61, 1.9));
  g.add(at(createPlanter(335, 1.1), -5.0, DECK_Y, FRONT + 0.55));
  g.add(at(createPlanter(337, 1.1), 5.0, DECK_Y, FRONT + 0.55));

  // Placa na viga frontal do pergolado + cloche gigante no telhado do fundo.
  mountSign(g, def, { y: pergolaY + 1.05, z: FRONT + 1.95, width: 7.0, supportTo: pergolaY + 0.1 });
  const clocheBase = cylinder(0.85, 0.95, 0.16, PALETTE.cream, 22);
  clocheBase.position.set(4.3, BASE + 4.38, -FRONT + 1.0);
  const cloche = sphere(0.78, 0xd8dee2, { roughness: 0.22 });
  cloche.scale.y = 0.72;
  cloche.position.set(4.3, BASE + 4.5, -FRONT + 1.0);
  const clocheKnob = sphere(0.15, PALETTE.gold, { roughness: 0.3 });
  clocheKnob.position.set(4.3, BASE + 5.12, -FRONT + 1.0);
  g.add(clocheBase, cloche, clocheKnob);
  return g;
}

// ── Restaurante Especial: fachada elegante, toldo, velas, chef e talheres ───

function buildRestauranteEspecial(def) {
  const g = startModel(def);
  const topY = bodyShell(g, { wall: 0xf7e3c2, skirt: 0x6e1423, height: 4.5, frame: PALETTE.woodDark });
  // Telhado de duas águas (lajes inclinadas) em terracota escura.
  for (const side of [-1, 1]) {
    const slope = roundedBox(W + 0.9, 0.22, 4.3, 0x8f3d22, 0.08);
    slope.rotation.x = side * 0.52;
    slope.position.set(0, topY + 0.95, side * 1.72);
    g.add(slope);
  }
  const ridge = cylinder(0.17, 0.17, W + 1.0, 0x6e2c16, 10);
  ridge.rotation.z = Math.PI / 2;
  ridge.position.y = topY + 1.98;
  g.add(ridge);
  for (const side of [-1, 1]) {
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-(D / 2), 0); gableShape.lineTo(D / 2, 0); gableShape.lineTo(0, 1.95);
    gableShape.closePath();
    const gable = new THREE.Mesh(
      new THREE.ExtrudeGeometry(gableShape, { depth: 0.3, bevelEnabled: false }),
      mat(0xf7e3c2, { roughness: 0.85 }),
    );
    gable.rotation.y = Math.PI / 2;
    gable.position.set(side * (W / 2) - 0.15, topY, 0);
    gable.castShadow = gable.receiveShadow = true;
    g.add(gable);
  }

  glassFront(g, {
    frame: PALETTE.woodDark, doorX: 2.7, backColor: 0x4a2c20,
    interior: (inside) => {
      inside.add(innerCounter(-2.9, PALETTE.woodDark, 4.4));
      // Garrafas na prateleira ao fundo.
      const shelf = box(3.6, 0.09, 0.4, PALETTE.wood);
      shelf.position.set(2.9, 2.85, 1.85);
      inside.add(shelf);
      for (let i = 0; i < 6; i++) {
        const bottle = cylinder(0.12, 0.14, 0.62, [0x2e6b30, 0x6e1423, 0xf2b544][i % 3], 10, { roughness: 0.25 });
        bottle.position.set(1.5 + i * 0.56, 3.2, 1.85);
        inside.add(bottle);
      }
      for (let i = 0; i < 3; i++) {
        const cord = cylinder(0.02, 0.02, 0.6, PALETTE.ink, 6);
        cord.position.set(-3.6 + i * 2.6, 3.45, 2.5);
        const bulb = sphere(0.16, 0xffe3a3, { emissive: 0xffc766, emissiveIntensity: 1.3, roughness: 0.3 });
        bulb.position.set(-3.6 + i * 2.6, 3.05, 2.5);
        bulb.castShadow = false;
        inside.add(cord, bulb);
      }
    },
  });
  sideWindows(g, PALETTE.woodDark, 340);
  g.add(frontDeck(0xc79a68));

  const awning = stripedAwning('#6e1423', '#fff3df');
  awning.position.set(0, 3.85, FRONT);
  g.add(awning);

  // Mesas do terraço com velas acesas.
  for (const [x, seed] of [[-3.9, 1.1], [-0.5, 2.8], [3.9, 4.4]]) {
    g.add(at(terraceTable(seed), x, DECK_Y, FRONT + 1.35));
    const candle = cylinder(0.07, 0.08, 0.22, PALETTE.cream, 10);
    candle.position.set(x - 0.25, DECK_Y + 0.93, FRONT + 1.2);
    const flame = sphere(0.07, 0xffc766, { emissive: 0xff9a3c, emissiveIntensity: 1.6, roughness: 0.3 });
    flame.scale.y = 1.5;
    flame.position.set(x - 0.25, DECK_Y + 1.12, FRONT + 1.2);
    flame.castShadow = false;
    g.add(candle, flame);
  }
  g.add(at(createPlanter(341, 1.1), -5.0, DECK_Y, FRONT + 0.6));
  g.add(at(createPlanter(343, 1.1), 5.0, DECK_Y, FRONT + 0.6));

  // Cavalete de cardápio ao lado da porta.
  const menuBoard = new THREE.Group();
  for (const tilt of [-0.28, 0.28]) {
    const board = roundedBox(0.95, 1.35, 0.08, PALETTE.woodDark, 0.05);
    board.rotation.x = tilt;
    board.position.set(0, 0.68, tilt * 0.9);
    menuBoard.add(board);
  }
  const menuFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 1.15),
    signMaterial({ title: 'Menu', subtitle: 'chef • degustação', bg: '#2e1a12', fg: '#fff3df', accent: '#f2b544' }),
  );
  menuFace.position.set(0, 0.72, 0.31);
  menuFace.rotation.x = -0.28;
  menuBoard.add(menuFace);
  menuBoard.position.set(1.35, DECK_Y, FRONT + 1.85);
  menuBoard.rotation.y = -0.3;
  g.add(menuBoard);

  // Assinatura: chapéu de chef gigante na cumeeira + talheres cruzados.
  const chefHat = new THREE.Group();
  const hatBand = cylinder(0.72, 0.78, 0.55, PALETTE.white, 20, { roughness: 0.7 });
  hatBand.position.y = 0.28;
  chefHat.add(hatBand);
  for (const [dx, dy, dz, r] of [[0, 0.95, 0, 0.78], [-0.55, 0.72, 0.15, 0.52], [0.55, 0.72, -0.1, 0.52], [0, 0.78, 0.5, 0.5]]) {
    const puff = sphere(r, PALETTE.white, { roughness: 0.75 });
    puff.position.set(dx, dy, dz);
    chefHat.add(puff);
  }
  chefHat.scale.setScalar(0.75);
  chefHat.position.set(3.7, topY + 1.72, 0);
  g.add(chefHat);

  const cutlery = new THREE.Group();
  const fork = new THREE.Group();
  const forkHandle = roundedBox(0.13, 1.5, 0.09, PALETTE.gold, 0.05, { roughness: 0.3 });
  forkHandle.position.y = -0.35;
  fork.add(forkHandle);
  for (const dx of [-0.16, 0, 0.16]) {
    const tine = roundedBox(0.09, 0.55, 0.08, PALETTE.gold, 0.04, { roughness: 0.3 });
    tine.position.set(dx, 0.68, 0);
    fork.add(tine);
  }
  fork.rotation.z = 0.5;
  fork.position.x = -0.35;
  const knife = new THREE.Group();
  const knifeHandle = roundedBox(0.15, 1.1, 0.1, 0x6e1423, 0.05);
  knifeHandle.position.y = -0.55;
  const blade = roundedBox(0.24, 1.15, 0.06, 0xd8dee2, 0.09, { roughness: 0.2 });
  blade.position.set(0.05, 0.55, 0);
  knife.add(knifeHandle, blade);
  knife.rotation.z = -0.5;
  knife.position.x = 0.35;
  cutlery.add(fork, knife);
  cutlery.position.set(-3.9, topY + 1.15, FRONT - 0.9);
  g.add(cutlery);
  const cutleryPole = cylinder(0.07, 0.09, 1.0, PALETTE.woodDark, 9);
  cutleryPole.position.set(-3.9, topY + 0.45, FRONT - 0.9);
  g.add(cutleryPole);

  mountSign(g, def, { y: topY + 1.55, z: FRONT - 0.35, bg: '#fff8ec', fg: '#4a2c20', supportTo: topY + 0.1 });
  return g;
}

// ── Boliche: pista no deck com pinos e bola gigante, telhado curvo ──────────

function buildBoliche(def) {
  const g = startModel(def);
  const topY = bodyShell(g, { wall: 0x274b8f, skirt: 0xe94f64, height: 4.6, frame: 0xf7c948 });
  // Telhado curvo: cúpula alongada sobre o corpo, com faixas de pista.
  const eave = roundedBox(W + 0.9, 0.34, D + 0.9, 0x1b3468, 0.12);
  eave.position.y = topY + 0.17;
  g.add(eave);
  const vault = new THREE.Mesh(
    new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    mat(0x3a6bc9, { roughness: 0.6 }),
  );
  vault.scale.set(W / 2 + 0.3, 1.75, D / 2 + 0.3);
  vault.position.y = topY + 0.34;
  vault.castShadow = vault.receiveShadow = true;
  g.add(vault);
  for (const dx of [-2.6, 0, 2.6]) {
    const stripe = new THREE.Mesh(
      new THREE.TorusGeometry(D / 2 + 0.32, 0.09, 8, 28, Math.PI),
      mat(0xf7c948, { roughness: 0.45 }),
    );
    stripe.rotation.y = Math.PI / 2;
    stripe.scale.y = 0.48;
    stripe.position.set(dx, topY + 0.36, 0);
    stripe.castShadow = true;
    g.add(stripe);
  }

  glassFront(g, {
    frame: 0xf7c948, doorX: -3.6, tint: 0x2a4a7a, backColor: 0x1b3468,
    interior: (inside) => {
      // Pistas internas com pinos ao fundo, visíveis pelo vidro.
      for (const x of [0.4, 2.9]) {
        const lane = box(1.9, 0.08, 1.8, 0xe8c890);
        lane.position.set(x, 0.64, 2.45);
        inside.add(lane);
        for (const [dx, dz] of [[0, -0.55], [-0.35, -0.2], [0.35, -0.2]]) {
          const pin = bowlingPin(0.34);
          pin.position.set(x + dx, 0.68, 2.45 + dz);
          inside.add(pin);
        }
      }
      inside.add(innerCounter(-3.7, 0xe94f64, 2.6));
      const score = neonStrip(2.4, 0.85, 0.07, 0x54e0f0, 0.8);
      score.position.set(1.65, 3.15, 1.72);
      inside.add(score);
    },
  });
  sideWindows(g, 0xf7c948, 350);
  g.add(frontDeck(0xd8b083));

  // Pista de demonstração no deck: faixa polida, canaletas e setas.
  const lane = roundedBox(2.3, 0.09, 2.15, 0xf0d8a8, 0.04, { roughness: 0.35 });
  lane.position.set(0.3, DECK_Y + 0.05, DECK_Z);
  g.add(lane);
  for (const side of [-1, 1]) {
    const gutter = roundedBox(0.24, 0.13, 2.15, 0x8a97a3, 0.06, { roughness: 0.4 });
    gutter.position.set(0.3 + side * 1.28, DECK_Y + 0.06, DECK_Z);
    g.add(gutter);
  }
  for (let i = 0; i < 3; i++) {
    const arrow = cone(0.13, 0.42, 0xe94f64, 4, { flat: true });
    arrow.rotation.x = -Math.PI / 2;
    arrow.rotation.y = Math.PI / 4;
    arrow.scale.y = 1;
    arrow.position.set(-0.25 + i * 0.55, DECK_Y + 0.11, FRONT + 0.75);
    arrow.castShadow = false;
    g.add(arrow);
  }
  // Pinos no fim da pista do deck.
  const pinSpots = [[0.3, 1.78], [-0.12, 1.45], [0.72, 1.45], [-0.5, 1.12], [0.3, 1.12], [1.1, 1.12]];
  for (const [x, dz] of pinSpots) {
    const pin = bowlingPin(0.42);
    pin.position.set(x, DECK_Y + 0.1, FRONT + dz);
    g.add(pin);
  }

  // Assinatura: bola gigante à esquerda, pino gigante à direita do deck.
  const ball = bowlingBall(0.88, 0x6a2fb8);
  ball.position.set(-3.9, DECK_Y + 0.88, FRONT + 1.35);
  ball.rotation.y = 0.5;
  const ballStand = cylinder(0.62, 0.78, 0.22, 0x1b3468, 18);
  ballStand.position.set(-3.9, DECK_Y + 0.11, FRONT + 1.35);
  g.add(ball, ballStand);
  const bigPin = bowlingPin(1.05);
  bigPin.position.set(4.15, DECK_Y, FRONT + 1.3);
  g.add(bigPin);
  g.add(at(createPlanter(351, 1.0), -5.0, DECK_Y, FRONT + 0.55));
  g.add(at(createPlanter(353, 1.0), 5.0, DECK_Y, FRONT + 0.45));

  // Placa com pino desenhado + pino pequeno sobre ela.
  mountSign(g, def, { y: topY + 1.75, z: FRONT - 0.2, bg: '#1b3468', fg: '#fff3df', supportTo: topY + 0.34 });
  for (const side of [-1, 1]) {
    const signPin = bowlingPin(0.5);
    signPin.position.set(side * 3.95, topY + 0.34, FRONT - 0.2);
    g.add(signPin);
  }
  return g;
}

// ── Parque Infantil: escorregador, balanço, piscina de bolinhas, arco ───────

function buildParqueInfantil(def) {
  const g = startModel(def);
  const rainbow = [0xe94f64, 0xf2785c, 0xf7c948, 0x6fba57, 0x3a9ad9, 0xb388eb];
  // Pavilhão baixo ao fundo, com janelas redondas e faixa arco-íris.
  const pavilion = roundedBox(W, 3.3, 2.4, 0xfff3df, 0.18);
  pavilion.position.set(0, BASE + 1.65, -FRONT + 1.2);
  const pavilionSkirt = roundedBox(W + 0.12, 0.8, 2.52, 0x3a9ad9, 0.1);
  pavilionSkirt.position.set(0, 0.9, -FRONT + 1.2);
  const pavilionRoof = roundedBox(W + 0.9, 0.38, 3.3, 0xe94f64, 0.14);
  pavilionRoof.position.set(0, BASE + 3.49, -FRONT + 1.2);
  g.add(pavilion, pavilionSkirt, pavilionRoof);
  rainbow.forEach((color, i) => {
    const stripe = box(W + 0.14, 0.22, 0.14, color);
    stripe.position.set(0, 3.62 - i * 0.24, -FRONT + 2.44);
    stripe.castShadow = false;
    g.add(stripe);
  });
  for (const x of [-3.9, 3.9]) {
    const frame = cylinder(0.62, 0.62, 0.16, 0xf7c948, 24);
    frame.rotation.x = Math.PI / 2;
    frame.position.set(x, 2.55, -FRONT + 2.42);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), mat(PALETTE.glass, { roughness: 0.15 }));
    glass.position.set(x, 2.55, -FRONT + 2.52);
    g.add(frame, glass);
  }
  const doorFrame = roundedBox(1.6, 2.5, 0.16, 0x6fba57, 0.08);
  doorFrame.position.set(0, 1.75, -FRONT + 2.42);
  const doorGlass = glassPanel(1.25, 2.1);
  doorGlass.position.set(0, 1.85, -FRONT + 2.52);
  g.add(doorFrame, doorGlass);

  // Piso emborrachado colorido na área de brincar + deck.
  const playFloor = roundedBox(W - 0.6, 0.16, 4.6, 0x9fd8c9, 0.06);
  playFloor.position.set(0, 0.55, 1.15);
  g.add(playFloor);
  rainbow.forEach((color, i) => {
    const tile = box(1.55, 0.05, 1.05, color, { roughness: 0.9 });
    tile.position.set(-4.15 + i * 1.66, 0.65, 2.85);
    tile.castShadow = false;
    g.add(tile);
  });
  g.add(frontDeck(0xf2d8a8));

  // Arco colorido sobre a entrada da área de brincar.
  rainbow.forEach((color, i) => {
    const seg = new THREE.Mesh(
      new THREE.TorusGeometry(1.85, 0.19, 10, 12, Math.PI / rainbow.length + 0.05),
      mat(color, { roughness: 0.55 }),
    );
    seg.position.set(0, 2.05, FRONT - 0.15);
    seg.rotation.z = (i / rainbow.length) * Math.PI;
    seg.castShadow = true;
    g.add(seg);
  });
  for (const side of [-1, 1]) {
    const post = cylinder(0.14, 0.18, 2.05, rainbow[side < 0 ? 0 : 5], 12);
    post.position.set(side * 1.85, 1.02, FRONT - 0.15);
    g.add(post);
  }

  // Escorregador com torre e telhadinho, à esquerda do deck.
  const slide = new THREE.Group();
  for (const [lx, lz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) {
    const leg = cylinder(0.07, 0.09, 1.9, 0x3a9ad9, 9);
    leg.position.set(lx, 0.95, lz);
    slide.add(leg);
  }
  const platform = roundedBox(1.5, 0.16, 1.5, 0xf7c948, 0.06);
  platform.position.y = 1.95;
  const towerRoof = cone(1.35, 0.85, 0xe94f64, 4, { flat: true });
  towerRoof.rotation.y = Math.PI / 4;
  towerRoof.position.y = 3.35;
  slide.add(platform, towerRoof);
  for (const [lx, lz] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) {
    const roofPost = cylinder(0.05, 0.05, 1.0, PALETTE.woodDark, 8);
    roofPost.position.set(lx, 2.5, lz);
    slide.add(roofPost);
  }
  const chute = roundedBox(0.95, 0.12, 2.3, 0xf2785c, 0.05, { roughness: 0.4 });
  chute.rotation.x = 0.62;
  chute.position.set(0, 1.15, 1.45);
  slide.add(chute);
  for (const side of [-1, 1]) {
    const rail = roundedBox(0.1, 0.3, 2.3, 0xe94f64, 0.04);
    rail.rotation.x = 0.62;
    rail.position.set(side * 0.52, 1.27, 1.45);
    slide.add(rail);
  }
  for (let i = 0; i < 4; i++) {
    const step = roundedBox(0.9, 0.1, 0.34, 0x6fba57, 0.04);
    step.position.set(0, 0.45 + i * 0.48, -0.95 - (3 - i) * 0.18);
    slide.add(step);
  }
  slide.position.set(-3.95, DECK_Y, FRONT - 0.55);
  slide.rotation.y = 0.55;
  g.add(slide);

  // Balanço duplo à direita do deck.
  const swing = new THREE.Group();
  for (const side of [-1, 1]) {
    for (const tilt of [-0.32, 0.32]) {
      const leg = cylinder(0.06, 0.08, 2.5, 0x6fba57, 9);
      leg.rotation.x = tilt;
      leg.position.set(side * 1.45, 1.18, tilt * 1.55);
      swing.add(leg);
    }
  }
  const topBar = cylinder(0.07, 0.07, 3.3, 0x2e6b30, 10);
  topBar.rotation.z = Math.PI / 2;
  topBar.position.y = 2.42;
  swing.add(topBar);
  [-0.75, 0.75].forEach((x, i) => {
    for (const dx of [-0.26, 0.26]) {
      const chain = cylinder(0.025, 0.025, 1.35, 0x8a97a3, 6);
      chain.position.set(x + dx, 1.72, 0);
      swing.add(chain);
    }
    const seat = roundedBox(0.68, 0.09, 0.42, rainbow[i * 3], 0.04);
    seat.position.set(x, 1.02, 0);
    swing.add(seat);
  });
  swing.position.set(3.7, DECK_Y, FRONT + 1.15);
  g.add(swing);

  // Piscina de bolinhas no centro da área interna.
  const pool = cylinder(1.35, 1.45, 0.62, 0xf7c948, 22);
  pool.position.set(0, 0.94, 1.35);
  const poolRim = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.11, 10, 30), mat(0xe94f64, { roughness: 0.5 }));
  poolRim.rotation.x = Math.PI / 2;
  poolRim.position.set(0, 1.26, 1.35);
  poolRim.castShadow = true;
  g.add(pool, poolRim);
  for (let i = 0; i < 14; i++) {
    const angle = i * 2.4;
    const radius = (i % 3) * 0.38;
    const ball = sphere(0.24, rainbow[i % rainbow.length], { roughness: 0.45 });
    ball.position.set(Math.cos(angle) * radius, 1.32 + (i % 2) * 0.16, 1.35 + Math.sin(angle) * radius);
    g.add(ball);
  }

  // Cerca baixa colorida ao redor do deck, com abertura no centro.
  const fenceRuns = [[-5.05, -1.15], [1.15, 5.05]];
  for (const [x0, x1] of fenceRuns) {
    const count = Math.round((x1 - x0) / 0.78);
    for (let i = 0; i <= count; i++) {
      const picket = roundedBox(0.16, 0.78, 0.09, rainbow[i % rainbow.length], 0.05);
      picket.position.set(x0 + (i / count) * (x1 - x0), DECK_Y + 0.39, FRONT + 2.02);
      g.add(picket);
    }
    const rail = box(x1 - x0, 0.1, 0.07, PALETTE.cream);
    rail.position.set((x0 + x1) / 2, DECK_Y + 0.52, FRONT + 1.96);
    g.add(rail);
  }
  g.add(createBunting(
    new THREE.Vector3(-5.0, 3.1, FRONT + 1.9),
    new THREE.Vector3(5.0, 3.1, FRONT + 1.9),
    0.7, 36,
  ));
  for (const side of [-1, 1]) {
    const buntingPost = cylinder(0.06, 0.08, 2.7, PALETTE.woodDark, 9);
    buntingPost.position.set(side * 5.0, DECK_Y + 1.35, FRONT + 1.9);
    g.add(buntingPost);
  }
  g.add(at(createPlanter(361, 1.0), -2.2, 0.63, 2.6));
  g.add(at(createPlanter(363, 1.0), 2.2, 0.63, 2.6));

  mountSign(g, def, { y: BASE + 4.55, z: -FRONT + 1.2, supportTo: BASE + 3.68 });
  return g;
}

// ── Realidade Virtual: fachada tech, anel luminoso, headset gigante, cápsulas

function buildRealidadeVirtual(def) {
  const g = startModel(def, 0x3a4656);
  const topY = bodyShell(g, { wall: 0x141c2c, skirt: 0x0c1220, height: 4.8, frame: 0x54e0f0 });
  const roofY = flatTop(g, topY, 0x0c1220, 0x54e0f0);
  glassFront(g, {
    frame: 0x54e0f0, doorX: 0, tint: 0x16283f, backColor: 0x0c1626,
    interior: (inside) => {
      // Cápsulas VR internas com telas acesas ao fundo.
      for (const x of [-3.4, 3.4]) {
        const pod = sphere(0.95, 0x2b3a52, { roughness: 0.35 });
        pod.scale.set(1, 1.12, 0.92);
        pod.position.set(x, 1.65, 2.4);
        const podSeat = roundedBox(0.85, 0.4, 0.8, 0xff5d8f, 0.12);
        podSeat.position.set(x, 0.95, 2.75);
        const podBase = cylinder(0.55, 0.68, 0.35, 0x141c2c, 16);
        podBase.position.set(x, 0.72, 2.45);
        inside.add(pod, podSeat, podBase);
      }
      for (let i = 0; i < 3; i++) {
        const screen = neonStrip(1.15, 1.5, 0.07, [0x54e0f0, 0xff5d8f, 0xb388eb][i], 0.9);
        screen.position.set(-1.5 + i * 1.5, 2.75, 1.72);
        inside.add(screen);
      }
    },
  });
  sideWindows(g, 0x54e0f0, 370);
  g.add(frontDeck(0x1c2432, 0x0c1220));

  // Grade luminosa no deck.
  for (let i = 0; i < 5; i++) {
    const strip = neonStrip(0.09, 0.04, 2.0, i % 2 ? 0xff5d8f : 0x54e0f0, 1.1);
    strip.position.set(-4.4 + i * 2.2, DECK_Y + 0.03, DECK_Z);
    g.add(strip);
  }
  for (const side of [-1, 1]) {
    const strip = neonStrip(0.12, 3.6, 0.1, side < 0 ? 0x54e0f0 : 0xff5d8f, 1.3);
    strip.position.set(side * (W / 2 - 0.05), 2.45, FRONT + 0.12);
    g.add(strip);
  }

  // Assinatura: anel luminoso duplo na fachada com o headset gigante dentro.
  const ringOuter = new THREE.Mesh(
    new THREE.TorusGeometry(1.62, 0.11, 12, 44),
    mat(0x54e0f0, { roughness: 0.25, emissive: 0x54e0f0, emissiveIntensity: 1.4 }),
  );
  ringOuter.position.set(0, 4.35, FRONT + 0.55);
  const ringInner = new THREE.Mesh(
    new THREE.TorusGeometry(1.34, 0.06, 10, 40),
    mat(0xff5d8f, { roughness: 0.25, emissive: 0xff5d8f, emissiveIntensity: 1.2 }),
  );
  ringInner.position.set(0, 4.35, FRONT + 0.62);
  g.add(ringOuter, ringInner);
  const headset = headsetSculpture(1.0);
  headset.position.set(0, 4.3, FRONT + 0.75);
  g.add(headset);
  for (const side of [-1, 1]) {
    const strut = box(0.12, 0.12, 0.6, 0x2b3a52);
    strut.position.set(side * 1.62, 4.35, FRONT + 0.28);
    g.add(strut);
  }

  // Cápsulas VR no deck, flanqueando a entrada.
  for (const side of [-1, 1]) {
    const pod = new THREE.Group();
    const shell = sphere(1.0, side < 0 ? 0x2b3a52 : 0x3a2b52, { roughness: 0.3 });
    shell.scale.set(1, 1.15, 0.95);
    shell.position.y = 1.35;
    const opening = sphere(0.78, 0x0c1220, { roughness: 0.6 });
    opening.scale.set(0.92, 1.05, 0.5);
    opening.position.set(0, 1.32, 0.62);
    const seat = roundedBox(0.9, 0.38, 0.85, side < 0 ? 0x54e0f0 : 0xff5d8f, 0.12);
    seat.position.set(0, 0.72, 0.55);
    const base = cylinder(0.6, 0.75, 0.4, 0x141c2c, 18);
    base.position.y = 0.2;
    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.05, 8, 28),
      mat(side < 0 ? 0x54e0f0 : 0xff5d8f, { emissive: side < 0 ? 0x54e0f0 : 0xff5d8f, emissiveIntensity: 1.2, roughness: 0.3 }),
    );
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.42;
    pod.add(shell, opening, seat, base, glowRing);
    pod.position.set(side * 4.0, DECK_Y, FRONT + 1.2);
    pod.rotation.y = -side * 0.35;
    g.add(pod);
  }
  const totemL = interactiveTotem(0x54e0f0);
  totemL.position.set(-1.9, DECK_Y, FRONT + 1.7);
  totemL.rotation.y = 0.3;
  const totemR = interactiveTotem(0xff5d8f);
  totemR.position.set(1.9, DECK_Y, FRONT + 1.7);
  totemR.rotation.y = -0.3;
  g.add(totemL, totemR);

  mountSign(g, def, { y: roofY + 1.0, z: FRONT - 0.35, bg: '#0c1220', fg: '#bfeaff', supportTo: roofY });
  return g;
}

// ── Academia: vidro amplo com esteiras e halteres, halter gigante no telhado

function buildAcademia(def) {
  const g = startModel(def);
  const accent = accentHex(def);
  const topY = bodyShell(g, { wall: 0xf4f6f2, skirt: 0x2b3440, height: 4.6, frame: 0x2b3440 });
  const roofY = flatTop(g, topY, 0x2b3440, accent, { ac: true });
  glassFront(g, {
    frame: 0x2b3440, doorX: 3.9, backColor: 0xdfe8dc,
    interior: (inside) => {
      // Esteiras enfileiradas atrás do vidro.
      for (const x of [-4.1, -2.55, -1.0]) {
        const belt = roundedBox(0.95, 0.22, 1.7, 0x2b3440, 0.08);
        belt.position.set(x, 0.78, 2.5);
        const beltStripe = box(0.7, 0.05, 1.5, accent);
        beltStripe.position.set(x, 0.91, 2.5);
        inside.add(belt, beltStripe);
        for (const dx of [-0.42, 0.42]) {
          const post = cylinder(0.045, 0.045, 1.05, 0x8a97a3, 8);
          post.position.set(x + dx, 1.35, 1.85);
          post.rotation.x = 0.18;
          inside.add(post);
        }
        const console_ = roundedBox(0.95, 0.5, 0.14, 0x1c2432, 0.06);
        console_.position.set(x, 1.95, 1.78);
        console_.rotation.x = -0.25;
        const consoleScreen = neonStrip(0.7, 0.3, 0.05, 0x54e0f0, 0.8);
        consoleScreen.position.set(x, 1.98, 1.87);
        consoleScreen.rotation.x = -0.25;
        inside.add(console_, consoleScreen);
      }
      // Rack de halteres à direita.
      for (const y of [1.0, 1.65]) {
        const shelf = box(2.2, 0.1, 0.5, 0x2b3440);
        shelf.position.set(2.2, y, 2.2);
        inside.add(shelf);
        for (let i = 0; i < 3; i++) {
          const mini = dumbbellSculpture(0.72, 0x2b3440, accent);
          mini.position.set(1.55 + i * 0.68, y + 0.22, 2.2);
          mini.scale.setScalar(0.42);
          inside.add(mini);
        }
      }
      for (const x of [1.25, 3.15]) {
        const leg = box(0.12, 1.85, 0.45, 0x2b3440);
        leg.position.set(x, 1.45, 2.2);
        inside.add(leg);
      }
    },
  });
  sideWindows(g, 0x2b3440, 380);
  g.add(frontDeck(0xcfd8d2, 0x8a97a3));

  // Faixa esportiva diagonal na verga da fachada.
  for (let i = 0; i < 4; i++) {
    const stripe = box(1.7, 0.34, 0.1, i % 2 ? accent : 0x8fd14f);
    stripe.rotation.z = -0.42;
    stripe.position.set(-4.2 + i * 2.1, 4.45, FRONT + 0.12);
    stripe.castShadow = false;
    g.add(stripe);
  }
  const bandGlow = neonStrip(W - 0.4, 0.12, 0.08, accent, 0.7);
  bandGlow.position.set(0, 3.88, FRONT + 0.14);
  g.add(bandGlow);

  // Área de treino no deck: banco de supino, tapetes e kettlebells.
  const bench = roundedBox(0.62, 0.18, 1.9, 0xe94f64, 0.07);
  bench.position.set(-3.9, DECK_Y + 0.62, FRONT + 1.15);
  g.add(bench);
  for (const dz of [-0.7, 0.7]) {
    const leg = box(0.5, 0.55, 0.14, 0x2b3440);
    leg.position.set(-3.9, DECK_Y + 0.28, FRONT + 1.15 + dz);
    g.add(leg);
  }
  for (const side of [-1, 1]) {
    const rackPost = cylinder(0.05, 0.05, 1.25, 0x2b3440, 8);
    rackPost.position.set(-3.9 + side * 0.85, DECK_Y + 0.62, FRONT + 0.72);
    g.add(rackPost);
  }
  const barbell = dumbbellSculpture(2.5, 0x2b3440, accent);
  barbell.scale.setScalar(0.72);
  barbell.position.set(-3.9, DECK_Y + 1.32, FRONT + 0.72);
  g.add(barbell);
  const matColors = [0x54b8d9, 0xf2785c, 0x8fd14f];
  matColors.forEach((color, i) => {
    const yogaMat = roundedBox(0.85, 0.07, 1.85, color, 0.03, { roughness: 0.95 });
    yogaMat.position.set(-0.9 + i * 1.35, DECK_Y + 0.04, FRONT + 1.2);
    yogaMat.rotation.y = (i - 1) * 0.12;
    g.add(yogaMat);
  });
  for (const [x, color] of [[3.3, 0xf7c948], [4.15, 0xe94f64]]) {
    const bell = sphere(0.34, color, { roughness: 0.45 });
    bell.scale.y = 0.92;
    bell.position.set(x, DECK_Y + 0.31, FRONT + 1.55);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.055, 8, 20, Math.PI), mat(0x2b3440, { roughness: 0.4 }));
    handle.position.set(x, DECK_Y + 0.56, FRONT + 1.55);
    handle.castShadow = true;
    g.add(bell, handle);
  }
  g.add(at(createPlanter(381, 1.0), 5.0, DECK_Y, FRONT + 0.55));

  // Assinatura: halter gigante no telhado, placa na fachada sob ele.
  const bigDumbbell = dumbbellSculpture(4.4, 0x2b3440, accent);
  bigDumbbell.position.set(-1.6, roofY + 0.85, 0.6);
  bigDumbbell.rotation.y = -0.28;
  g.add(bigDumbbell);
  for (const dx of [-1.5, 1.5]) {
    const support = box(0.22, 0.85, 0.5, 0x2b3440);
    support.position.set(-1.6 + dx * Math.cos(0.28), roofY + 0.42, 0.6 + dx * Math.sin(0.28));
    g.add(support);
  }
  mountSign(g, def, { x: 1.7, y: roofY + 1.0, z: FRONT - 0.35, width: 5.6, supportTo: roofY });
  return g;
}

// ── Espaço de Eventos: palco com cortina, refletores, som e cadeiras ────────

function buildEspacoEventos(def) {
  const g = startModel(def, 0x6a5a7a);
  const topY = bodyShell(g, { wall: 0x3d2b52, skirt: 0x2a1c3d, height: 5.0, frame: PALETTE.gold });
  const roofY = flatTop(g, topY, 0x2a1c3d, PALETTE.gold, { bushSeed: 391 });

  // Boca de cena: fundo escuro estrelado atrás da cortina entreaberta.
  const backdrop = box(W - 1.4, 3.9, 0.14, 0x1c1229);
  backdrop.position.set(0, 2.45, 1.62);
  g.add(backdrop);
  for (let i = 0; i < 18; i++) {
    const dot = sphere(0.06, 0xffe3a3, { emissive: 0xffc766, emissiveIntensity: 1.2 });
    dot.position.set(-4.2 + (i % 6) * 1.68, 1.5 + Math.floor(i / 6) * 1.05, 1.72);
    dot.castShadow = false;
    g.add(dot);
  }
  const stageFloor = roundedBox(W - 1.2, 0.24, 2.0, 0x8a5a3b, 0.06);
  stageFloor.position.set(0, 0.62, 2.45);
  g.add(stageFloor);
  // Microfone no centro do palco.
  const micStand = cylinder(0.035, 0.16, 1.5, 0x1c2432, 8);
  micStand.position.set(0, 1.49, 2.7);
  const mic = sphere(0.14, 0x2b3440, { roughness: 0.4 });
  mic.position.set(0, 2.32, 2.7);
  g.add(micStand, mic);

  // Cortina vermelha com pregas, entreaberta no meio + bandô no topo.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const fold = cylinder(0.3, 0.36, 3.55, i % 2 ? 0xa31621 : 0xc1272d, 12, { roughness: 0.9 });
      fold.scale.z = 0.55;
      fold.position.set(side * (1.55 + i * 0.56), 2.5, FRONT - 0.28);
      g.add(fold);
    }
    const tieback = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.07, 8, 20),
      mat(PALETTE.gold, { roughness: 0.3 }),
    );
    tieback.position.set(side * 2.1, 1.65, FRONT - 0.1);
    tieback.castShadow = true;
    g.add(tieback);
  }
  const valance = roundedBox(W - 0.8, 0.85, 0.4, 0xa31621, 0.14, { roughness: 0.9 });
  valance.position.set(0, 4.15, FRONT - 0.15);
  g.add(valance);
  for (let i = 0; i < 13; i++) {
    const scallop = sphere(0.3, i % 2 ? 0xc1272d : 0xa31621, { roughness: 0.9 });
    scallop.scale.set(1, 0.6, 0.55);
    scallop.position.set(-4.6 + i * (9.2 / 12), 3.74, FRONT - 0.12);
    g.add(scallop);
  }
  // Moldura dourada da boca de cena com lâmpadas.
  for (const side of [-1, 1]) {
    const jamb = roundedBox(0.42, 4.3, 0.42, PALETTE.gold, 0.1, { roughness: 0.35 });
    jamb.position.set(side * (W / 2 - 0.45), 2.65, FRONT + 0.05);
    g.add(jamb);
  }
  const header = roundedBox(W - 0.4, 0.42, 0.42, PALETTE.gold, 0.1, { roughness: 0.35 });
  header.position.set(0, 4.72, FRONT + 0.05);
  g.add(header);
  bulbRow(g, -4.7, 4.7, 4.72, FRONT + 0.32, 13);
  sideWindows(g, PALETTE.gold, 390);
  g.add(frontDeck(0x5a4a6e, 0x2a1c3d));

  // Treliça de iluminação sobre o deck, com refletores e feixes de luz.
  const trussY = 4.35;
  for (const side of [-1, 1]) {
    const post = cylinder(0.09, 0.12, trussY - DECK_Y, 0x2b3440, 10);
    post.position.set(side * 4.95, DECK_Y + (trussY - DECK_Y) / 2, FRONT + 1.95);
    g.add(post);
  }
  for (const dy of [-0.16, 0.16]) {
    const bar = cylinder(0.06, 0.06, 10.1, 0x2b3440, 9);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, trussY + dy, FRONT + 1.95);
    g.add(bar);
  }
  for (let i = 0; i < 9; i++) {
    const brace = box(0.07, 0.4, 0.07, 0x3a4656);
    brace.rotation.z = i % 2 ? 0.6 : -0.6;
    brace.position.set(-4.6 + i * 1.15, trussY, FRONT + 1.95);
    g.add(brace);
  }
  const beamColors = [0xffe3a3, 0xff9ecf, 0x9ee8ff, 0xffe3a3];
  [-3.6, -1.2, 1.2, 3.6].forEach((x, i) => {
    const housing = cylinder(0.24, 0.32, 0.55, 0x1c2432, 14);
    housing.rotation.x = Math.PI / 2 - 0.5;
    housing.position.set(x, trussY - 0.38, FRONT + 1.9);
    const lens = sphere(0.2, beamColors[i], { emissive: beamColors[i], emissiveIntensity: 1.6, roughness: 0.25 });
    lens.scale.z = 0.45;
    lens.position.set(x, trussY - 0.52, FRONT + 1.68);
    lens.castShadow = false;
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 3.1, 16, 1, true),
      new THREE.MeshStandardMaterial({
        color: beamColors[i], transparent: true, opacity: 0.16,
        roughness: 0.2, depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    beam.rotation.x = -0.42;
    beam.position.set(x, trussY - 2.0, FRONT + 1.05);
    beam.castShadow = beam.receiveShadow = false;
    g.add(housing, lens, beam);
  });

  // Caixas de som empilhadas dos dois lados.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const cabinet = roundedBox(0.95, 0.85, 0.8, 0x1c2432, 0.08);
      cabinet.position.set(side * 4.55, DECK_Y + 0.43 + i * 0.87, FRONT + 0.85);
      cabinet.rotation.y = -side * 0.22;
      g.add(cabinet);
      const woofer = cylinder(0.3, 0.3, 0.1, 0x3a4656, 18);
      woofer.rotation.x = Math.PI / 2;
      woofer.rotation.y = -side * 0.22;
      woofer.position.set(side * 4.55 - side * 0.09, DECK_Y + 0.43 + i * 0.87, FRONT + 1.26);
      const tweeter = cylinder(0.13, 0.13, 0.1, PALETTE.gold, 14);
      tweeter.rotation.x = Math.PI / 2;
      tweeter.position.set(side * 4.55 - side * 0.09, DECK_Y + 0.72 + i * 0.87, FRONT + 1.26);
      g.add(woofer, tweeter);
    }
  }

  // Fileiras de cadeiras da plateia no deck, viradas para o palco.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5; i++) {
      const chair = simpleChair(row % 2 ? 0x6e1423 : 0x8a1c2e);
      chair.position.set(-2.5 + i * 1.25, DECK_Y, FRONT + 0.75 + row * 0.55);
      chair.rotation.y = Math.PI;
      g.add(chair);
    }
  }
  g.add(createBunting(
    new THREE.Vector3(-4.95, trussY - 0.1, FRONT + 1.95),
    new THREE.Vector3(4.95, trussY - 0.1, FRONT + 1.95),
    0.55, 39,
  ));

  mountSign(g, def, { y: roofY + 0.85, z: FRONT - 0.35, bg: '#2a1c3d', fg: '#ffe3a3', supportTo: roofY });
  return g;
}

// ── Galeria de Exposições: colunata de museu, quadros grandes, escultura ────

function buildGaleriaExposicoes(def) {
  const g = startModel(def, 0xd8cdb4);
  const topY = bodyShell(g, { wall: 0xefe6d4, skirt: 0xb8a888, height: 4.9, frame: 0x8a7a5c });
  const roofY = flatTop(g, topY, 0xd8cdb4, 0xb8a888);
  glassFront(g, {
    frame: 0x8a7a5c, doorX: 0, backColor: 0xf7f0e0,
    interior: (inside) => {
      // Quadros e pedestais visíveis atrás do vidro.
      const artColors = [0xe94f64, 0x3a9ad9, 0xf2b544];
      artColors.forEach((color, i) => {
        const art = posterPanel(1.15, 1.5, color, PALETTE.woodDark);
        art.position.set(-3.4 + i * 3.4, 2.75, 1.78);
        inside.add(art);
      });
      for (const x of [-2.2, 2.2]) {
        const pedestal = cylinder(0.34, 0.44, 1.1, PALETTE.cream, 14);
        pedestal.position.set(x, 1.15, 2.5);
        const bust = sphere(0.34, 0xcbb99b, { roughness: 0.55 });
        bust.scale.y = 1.25;
        bust.position.set(x, 2.1, 2.5);
        inside.add(pedestal, bust);
      }
    },
  });
  sideWindows(g, 0x8a7a5c, 400);
  g.add(frontDeck(0xe3d8c0, 0xb8a888));

  // Colunata clássica com entablamento e frontão triangular.
  for (const x of [-4.7, -2.85, -1.0, 1.0, 2.85, 4.7]) {
    const column = cylinder(0.23, 0.29, 3.95, PALETTE.cream, 16);
    column.position.set(x, DECK_Y + 2.12, FRONT + 1.25);
    const capital = roundedBox(0.66, 0.26, 0.66, 0xb8a888, 0.06);
    capital.position.set(x, DECK_Y + 4.22, FRONT + 1.25);
    const base = roundedBox(0.66, 0.3, 0.66, 0xb8a888, 0.06);
    base.position.set(x, DECK_Y + 0.15, FRONT + 1.25);
    g.add(column, capital, base);
  }
  const entablature = roundedBox(W - 0.1, 0.42, 0.85, 0xefe6d4, 0.08);
  entablature.position.set(0, DECK_Y + 4.56, FRONT + 1.25);
  const frieze = box(W - 0.1, 0.16, 0.9, PALETTE.gold);
  frieze.position.set(0, DECK_Y + 4.3, FRONT + 1.25);
  g.add(entablature, frieze);
  const pedimentShape = new THREE.Shape();
  pedimentShape.moveTo(-5.35, 0); pedimentShape.lineTo(5.35, 0); pedimentShape.lineTo(0, 1.3);
  pedimentShape.closePath();
  const pediment = new THREE.Mesh(
    new THREE.ExtrudeGeometry(pedimentShape, { depth: 0.55, bevelEnabled: false }),
    mat(0xefe6d4, { roughness: 0.8 }),
  );
  pediment.position.set(0, DECK_Y + 4.77, FRONT + 0.98);
  pediment.castShadow = pediment.receiveShadow = true;
  g.add(pediment);
  const medallion = cylinder(0.42, 0.42, 0.14, PALETTE.gold, 24, { roughness: 0.3 });
  medallion.rotation.x = Math.PI / 2;
  medallion.position.set(0, DECK_Y + 5.35, FRONT + 1.6);
  g.add(medallion);

  // Quadros grandes entre as colunas, sobre a vitrine.
  const facadeArt = [[-3.78, 0x7a5fb0], [3.78, 0x2e7d7b]];
  for (const [x, color] of facadeArt) {
    const art = posterPanel(1.45, 2.1, color, PALETTE.gold);
    art.position.set(x, 2.45, FRONT + 0.2);
    g.add(art);
  }

  // Escultura abstrata no deck, à direita; bancos e vasos simétricos.
  const sculpture = new THREE.Group();
  const ped = cylinder(0.45, 0.58, 0.9, 0xb8a888, 8);
  ped.position.y = 0.45;
  sculpture.add(ped);
  const twist1 = roundedBox(0.55, 1.5, 0.55, 0xe94f64, 0.12);
  twist1.position.y = 1.6;
  twist1.rotation.y = 0.5;
  const twist2 = roundedBox(0.48, 1.25, 0.48, 0x3a9ad9, 0.12);
  twist2.position.y = 2.55;
  twist2.rotation.set(0.25, 1.0, 0.3);
  const orb = sphere(0.42, PALETTE.gold, { roughness: 0.25, emissive: 0x8a5a00, emissiveIntensity: 0.3 });
  orb.position.y = 3.45;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 8, 28), mat(0x2e7d7b, { roughness: 0.4 }));
  halo.rotation.x = Math.PI / 2.6;
  halo.position.y = 3.45;
  halo.castShadow = true;
  sculpture.add(twist1, twist2, orb, halo);
  sculpture.position.set(3.78, DECK_Y, FRONT + 1.5);
  g.add(sculpture);
  const benchL = createBench();
  benchL.scale.setScalar(0.85);
  benchL.position.set(-3.78, DECK_Y, FRONT + 1.55);
  benchL.rotation.y = Math.PI;
  g.add(benchL);
  g.add(at(createPlanter(401, 1.15), -5.0, DECK_Y, FRONT + 0.6));
  g.add(at(createPlanter(403, 1.15), 5.0, DECK_Y, FRONT + 0.6));

  // Claraboia piramidal de vidro no telhado.
  const skylight = cone(1.9, 1.15, PALETTE.glass, 4, { flat: true, roughness: 0.15 });
  skylight.material = new THREE.MeshStandardMaterial({
    color: PALETTE.glass, transparent: true, opacity: 0.55, roughness: 0.12, flatShading: true,
  });
  skylight.rotation.y = Math.PI / 4;
  skylight.position.set(-2.6, roofY + 0.55, -1.2);
  g.add(skylight);

  // Placa sobre o entablamento, sob o frontão.
  mountSign(g, def, {
    y: DECK_Y + 5.62, z: FRONT + 1.78, width: 5.8, bg: '#f7f0e0', fg: '#4a3b28',
    supportTo: DECK_Y + 4.77,
  });
  return g;
}

// ── Centro de Experiências: cúpula de vidro, anéis orbitais, globo luminoso ─

function buildCentroExperiencias(def) {
  const g = startModel(def, 0xb9c6cf);
  const topY = bodyShell(g, { wall: 0xeaf4f6, skirt: 0x2e7d7b, height: 3.9, frame: 0x2e7d7b });
  const roofY = flatTop(g, topY, 0x2e7d7b, 0xd8eef2);
  glassFront(g, {
    frame: 0x2e7d7b, doorX: 0, tint: 0x9fd8e8, backColor: 0x123a44,
    interior: (inside) => {
      for (const [x, color] of [[-3.5, 0x54e0f0], [-1.8, 0xf2b544], [1.8, 0xff5d8f], [3.5, 0x8fd14f]]) {
        const totem = interactiveTotem(color);
        totem.position.set(x, 0.6, 2.45);
        totem.scale.setScalar(0.92);
        inside.add(totem);
      }
      const holo = sphere(0.55, 0x54e0f0, { emissive: 0x2fb7c9, emissiveIntensity: 1.1, roughness: 0.2 });
      holo.position.set(0, 2.6, 2.3);
      holo.castShadow = false;
      inside.add(holo);
    },
  });
  sideWindows(g, 0x2e7d7b, 410);
  g.add(frontDeck(0xd8e2ea, 0x8fb8c4));

  // Portal circular luminoso na entrada.
  const portal = new THREE.Mesh(
    new THREE.TorusGeometry(1.55, 0.1, 12, 40),
    mat(0x54e0f0, { roughness: 0.25, emissive: 0x54e0f0, emissiveIntensity: 1.3 }),
  );
  portal.position.set(0, 2.15, FRONT + 0.45);
  portal.castShadow = true;
  g.add(portal);
  for (const side of [-1, 1]) {
    const foot = roundedBox(0.4, 0.75, 0.4, 0x2e7d7b, 0.08);
    foot.position.set(side * 1.5, DECK_Y + 0.37, FRONT + 0.45);
    g.add(foot);
  }

  // Cúpula de vidro no telhado com o globo luminoso dentro.
  const domeBase = cylinder(3.1, 3.35, 0.5, 0x2e7d7b, 28);
  domeBase.scale.z = 0.78;
  domeBase.position.set(0, roofY + 0.2, -0.7);
  g.add(domeBase);
  const globe = sphere(1.35, 0x2fb7c9, { emissive: 0x1a7a9e, emissiveIntensity: 0.85, roughness: 0.3 });
  globe.position.set(0, roofY + 1.75, -0.7);
  globe.castShadow = false;
  g.add(globe);
  const continentSpots = [[-0.7, 0.45, 1.05], [0.55, 0.75, 0.95], [0.15, -0.5, 1.2], [-0.95, -0.25, 0.8], [0.9, -0.35, 0.85]];
  for (const [dx, dy, dz] of continentSpots) {
    const continent = sphere(0.42, 0x6fba57, { roughness: 0.7, emissive: 0x2e6b30, emissiveIntensity: 0.35 });
    continent.scale.z = 0.4;
    continent.position.set(dx, roofY + 1.75 + dy, -0.7 + dz);
    continent.castShadow = false;
    g.add(continent);
  }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 30, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: 0xbfeaff, transparent: true, opacity: 0.34, roughness: 0.1,
      metalness: 0.1, side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  dome.scale.set(3.15, 2.1, 2.5);
  dome.position.set(0, roofY + 0.42, -0.7);
  dome.castShadow = false;
  dome.receiveShadow = true;
  g.add(dome);
  // Nervuras da cúpula.
  for (let i = 0; i < 4; i++) {
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(3.15, 0.055, 8, 36, Math.PI),
      mat(0x2e7d7b, { roughness: 0.4 }),
    );
    rib.scale.set([1, 0.883, 0.794, 0.883][i], 0.67, 1);
    rib.rotation.y = (i / 4) * Math.PI;
    rib.position.set(0, roofY + 0.42, -0.7);
    rib.castShadow = true;
    g.add(rib);
  }
  const finial = sphere(0.22, PALETTE.gold, { roughness: 0.3, emissive: 0x8a5a00, emissiveIntensity: 0.4 });
  finial.position.set(0, roofY + 2.62, -0.7);
  g.add(finial);

  // Anéis orbitais inclinados ao redor da cúpula, com planetinhas.
  const orbits = [
    { r: 3.6, color: PALETTE.gold, rx: 1.25, rz: 0.35, planet: 0xe94f64, angle: 0.7 },
    { r: 3.95, color: 0x54e0f0, rx: 1.55, rz: -0.5, planet: 0xf2b544, angle: 2.6 },
    { r: 3.3, color: 0xff5d8f, rx: 0.95, rz: 0.9, planet: 0xb388eb, angle: 4.4 },
  ];
  for (const orbit of orbits) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(orbit.r, 0.06, 8, 56),
      mat(orbit.color, { roughness: 0.3, emissive: orbit.color, emissiveIntensity: 0.55 }),
    );
    ring.rotation.set(orbit.rx, 0, orbit.rz);
    ring.position.set(0, roofY + 1.35, -0.7);
    ring.castShadow = true;
    g.add(ring);
    const planet = sphere(0.3, orbit.planet, { roughness: 0.4, emissive: orbit.planet, emissiveIntensity: 0.3 });
    const local = new THREE.Vector3(Math.cos(orbit.angle) * orbit.r, Math.sin(orbit.angle) * orbit.r, 0);
    local.applyEuler(new THREE.Euler(orbit.rx, 0, orbit.rz));
    planet.position.set(local.x, roofY + 1.35 + local.y, -0.7 + local.z);
    g.add(planet);
  }

  // Totens interativos e mini-globo no deck.
  const totemColors = [0x54e0f0, 0xf2b544, 0xff5d8f];
  totemColors.forEach((color, i) => {
    const totem = interactiveTotem(color);
    totem.position.set(-3.9 + i * 1.55, DECK_Y, FRONT + 1.55);
    totem.rotation.y = 0.25 - i * 0.2;
    g.add(totem);
  });
  const miniPedestal = cylinder(0.42, 0.55, 0.8, 0x2e7d7b, 16);
  miniPedestal.position.set(4.15, DECK_Y + 0.4, FRONT + 1.35);
  const miniGlobe = sphere(0.62, 0x2fb7c9, { emissive: 0x1a7a9e, emissiveIntensity: 0.7, roughness: 0.3 });
  miniGlobe.position.set(4.15, DECK_Y + 1.5, FRONT + 1.35);
  const miniRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.85, 0.045, 8, 32),
    mat(PALETTE.gold, { roughness: 0.3, emissive: 0x8a5a00, emissiveIntensity: 0.4 }),
  );
  miniRing.rotation.set(1.2, 0, 0.4);
  miniRing.position.copy(miniGlobe.position);
  miniRing.castShadow = true;
  g.add(miniPedestal, miniGlobe, miniRing);
  g.add(at(createPlanter(411, 1.05), -5.0, DECK_Y, FRONT + 0.55));
  g.add(at(createPlanter(413, 1.05), 2.6, DECK_Y, FRONT + 1.7));

  mountSign(g, def, { y: roofY + 0.95, z: FRONT - 0.35, width: 7.0, bg: '#123a44', fg: '#d8f6ff', supportTo: roofY });
  return g;
}

// ── Registro e montagem ──────────────────────────────────────────────────────

const BUILDERS = {
  'cinema-complexo': buildCinemaComplexo,
  'cinema-vip': buildCinemaVip,
  'praca-alimentacao': buildPracaAlimentacao,
  'restaurante-especial': buildRestauranteEspecial,
  boliche: buildBoliche,
  'parque-infantil': buildParqueInfantil,
  'realidade-virtual': buildRealidadeVirtual,
  academia: buildAcademia,
  'espaco-eventos': buildEspacoEventos,
  'galeria-exposicoes': buildGaleriaExposicoes,
  'centro-experiencias': buildCentroExperiencias,
};

/** Chaves de estilo de atração disponíveis (def.model.style). */
export const ATTRACTION_STYLES = Object.keys(BUILDERS);

/**
 * Modelo 3D completo de uma atração do catálogo.
 * `def`: { id, name, kind, category, model: { style, icon, accent } }.
 */
export function createAttractionModel(def) {
  const builder = BUILDERS[def.model?.style];
  if (!builder) throw new Error(`Modelo de atração desconhecido: ${def.model?.style}`);
  const model = builder(def);
  // Desempenho: funde as peças estáticas por material, como nas lojas.
  mergeStaticGroup(model);
  return model;
}
