// ─────────────────────────────────────────────────────────────────────────────
// Primeira loja do Shopping Empire: o Café Aurora.
//
// Construída peça a peça (paredes, vitrine de vidro com interior iluminado,
// toldo listrado, placa com nome, terraço com mesas e guarda-sóis, luzinhas)
// para servir de padrão de qualidade das próximas lojas — nada de caixa nua.
// A frente da loja aponta para +z (sul, em direção à câmera/praça).
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import {
  PALETTE, at, box, cone, cylinder, mat, roundedBox, signMaterial, sphere, stripesTexture,
} from './materials.js';
import { createBush, createPlanter } from './props.js';
import { brandOf } from '../data/commercialConfig.js';

const W = 11; // largura da loja
const D = 7; // profundidade
const H = 4.4; // altura das paredes

export function glassPanel(w, h) {
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({
      color: PALETTE.glass, roughness: 0.08, metalness: 0.25,
      transparent: true, opacity: 0.45,
    }),
  );
  glass.castShadow = false;
  glass.receiveShadow = true;
  return glass;
}

/** Janela emoldurada com caixilhos, para as laterais. */
export function framedWindow(w, h, frameColor = PALETTE.tealDark) {
  const group = new THREE.Group();
  const frame = roundedBox(w + 0.22, h + 0.22, 0.14, frameColor, 0.06);
  const glass = glassPanel(w, h);
  glass.position.z = 0.09;
  const mullionV = box(0.09, h, 0.05, frameColor);
  mullionV.position.z = 0.11;
  const mullionH = box(w, 0.09, 0.05, frameColor);
  mullionH.position.z = 0.11;
  const sill = roundedBox(w + 0.4, 0.14, 0.3, PALETTE.cream, 0.05);
  sill.position.set(0, -h / 2 - 0.16, 0.08);
  group.add(frame, glass, mullionV, mullionH, sill);
  return group;
}

/** Mesinha de terraço com guarda-sol listrado e duas cadeiras. */
export function terraceTable(seedValue) {
  const group = new THREE.Group();
  const pole = cylinder(0.045, 0.045, 2.1, PALETTE.woodDark, 8);
  pole.position.y = 1.05;
  const top = cylinder(0.62, 0.62, 0.08, PALETTE.cream, 20);
  top.position.y = 0.78;
  const leg = cylinder(0.06, 0.3, 0.75, PALETTE.tealDark, 10);
  leg.position.y = 0.38;
  const umbrella = new THREE.Mesh(
    new THREE.ConeGeometry(1.35, 0.55, 12, 1, true),
    new THREE.MeshStandardMaterial({
      map: stripesTexture('#2e7d7b', '#fff3df', 12), roughness: 0.85, side: THREE.DoubleSide,
    }),
  );
  umbrella.position.y = 2.25;
  umbrella.castShadow = true;
  const tip = sphere(0.09, PALETTE.gold);
  tip.position.y = 2.58;
  group.add(pole, top, leg, umbrella, tip);
  // Xícara sobre a mesa.
  const cup = cylinder(0.09, 0.07, 0.11, PALETTE.coral, 10);
  cup.position.set(0.28, 0.88, 0.15);
  group.add(cup);
  for (const angle of [seedValue, seedValue + Math.PI]) {
    const chair = new THREE.Group();
    const seat = roundedBox(0.48, 0.08, 0.46, PALETTE.wood, 0.04);
    seat.position.y = 0.46;
    const back = roundedBox(0.48, 0.55, 0.07, PALETTE.wood, 0.04);
    back.position.set(0, 0.78, -0.22);
    chair.add(seat, back);
    for (const [lx, lz] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) {
      const chairLeg = cylinder(0.03, 0.03, 0.46, PALETTE.woodDark, 7);
      chairLeg.position.set(lx, 0.23, lz);
      chair.add(chairLeg);
    }
    chair.position.set(Math.sin(angle) * 0.95, 0, Math.cos(angle) * 0.95);
    chair.rotation.y = angle + Math.PI;
    group.add(chair);
  }
  return group;
}

/**
 * Cria a loja completa. Devolve { group, selectionRing, sign } — o anel de
 * seleção começa invisível e é animado pelo loop quando a loja é tocada.
 */
export function createFirstStore(storeDef) {
  const store = new THREE.Group();
  store.name = `store:${storeDef.id}`;

  // Base e paredes.
  const plinth = roundedBox(W + 0.7, 0.5, D + 0.7, PALETTE.stone, 0.12);
  plinth.position.y = 0.25;
  const walls = roundedBox(W, H, D, PALETTE.cream, 0.18);
  walls.position.y = 0.5 + H / 2;
  // Faixa pêssego na parte inferior das paredes (rodapé colorido).
  const skirt = roundedBox(W + 0.12, 0.9, D + 0.12, PALETTE.peach, 0.1);
  skirt.position.y = 0.95;
  store.add(plinth, walls, skirt);

  // Telhado: laje terracota com parapeito, beiral e detalhes no topo.
  const roofSlab = roundedBox(W + 0.9, 0.42, D + 0.9, PALETTE.terracotta, 0.14);
  roofSlab.position.y = 0.5 + H + 0.21;
  const roofTop = roundedBox(W - 0.6, 0.3, D - 0.6, PALETTE.terracottaDark, 0.12);
  roofTop.position.y = 0.5 + H + 0.55;
  store.add(roofSlab, roofTop);
  // Telhas aparentes na borda frontal.
  for (let i = 0; i < 12; i++) {
    const tile = cylinder(0.17, 0.17, 0.5, i % 2 ? PALETTE.terracotta : PALETTE.terracottaDark, 10);
    tile.rotation.x = Math.PI / 2;
    tile.position.set(-W / 2 + 0.5 + i * ((W - 1) / 11), 0.5 + H + 0.32, D / 2 + 0.42);
    store.add(tile);
  }
  const acUnit = roundedBox(1.5, 0.8, 1.1, 0xd8dee2, 0.1);
  acUnit.position.set(-3.4, 0.5 + H + 1.05, -1.6);
  const acFan = cylinder(0.38, 0.38, 0.1, 0x9fb2ba, 18);
  acFan.position.set(-3.4, 0.5 + H + 1.48, -1.6);
  const chimney = roundedBox(0.7, 1.3, 0.7, 0xc47a5a, 0.08);
  chimney.position.set(3.8, 0.5 + H + 1.2, -1.8);
  const chimneyCap = roundedBox(0.95, 0.18, 0.95, PALETTE.terracottaDark, 0.06);
  chimneyCap.position.set(3.8, 0.5 + H + 1.92, -1.8);
  store.add(acUnit, acFan, chimney, chimneyCap);
  // Jardineira no telhado.
  store.add(at(createBush(7, 1.3), 1.2, 0.5 + H + 0.62, -2.2));

  // Placa principal sobre a fachada, com nome e xícara desenhados.
  const sign = new THREE.Group();
  const signBoard = roundedBox(6.4, 1.85, 0.22, PALETTE.woodDark, 0.1);
  const signFace = new THREE.Mesh(
    new THREE.PlaneGeometry(6.15, 1.65),
    signMaterial({
      title: brandOf(storeDef.id).name, subtitle: 'cafeteria • praça principal', icon: 'cup',
      logo: {
        monogram: brandOf(storeDef.id).logo, shape: brandOf(storeDef.id).shape,
        primary: brandOf(storeDef.id).primary, secondary: brandOf(storeDef.id).secondary,
      },
    }),
  );
  signFace.position.z = 0.13;
  sign.add(signBoard, signFace);
  sign.position.set(0, 0.5 + H + 1.15, D / 2 - 0.4);
  store.add(sign);
  for (const side of [-2.4, 2.4]) {
    const support = box(0.14, 1.1, 0.14, PALETTE.woodDark);
    support.position.set(side, 0.5 + H + 0.45, D / 2 - 0.4);
    store.add(support);
  }

  // Interior quente visível através da vitrine: parede de fundo, balcão e
  // luminárias pendentes acesas.
  const interior = new THREE.Group();
  const backWall = box(W - 1.2, H - 0.8, 0.15, 0xf7d9ae);
  backWall.position.set(0, 0.5 + (H - 0.8) / 2, D / 2 - 1.7);
  const counter = roundedBox(4.6, 1.15, 0.8, PALETTE.wood, 0.08);
  counter.position.set(-1.6, 1.1, D / 2 - 1.05);
  const counterTop = roundedBox(4.85, 0.12, 0.95, PALETTE.cream, 0.05);
  counterTop.position.set(-1.6, 1.72, D / 2 - 1.05);
  interior.add(backWall, counter, counterTop);
  for (let i = 0; i < 4; i++) {
    const cord = cylinder(0.02, 0.02, 0.7, PALETTE.ink, 6);
    cord.position.set(-3.6 + i * 2.4, H - 0.15, D / 2 - 0.95);
    const bulb = sphere(0.17, 0xffe3a3, { emissive: 0xffc766, emissiveIntensity: 1.4, roughness: 0.3 });
    bulb.position.set(-3.6 + i * 2.4, H - 0.62, D / 2 - 0.95);
    bulb.castShadow = false;
    interior.add(cord, bulb);
  }
  // Vitrine de bolos sobre o balcão.
  const cakeCase = roundedBox(1.7, 0.55, 0.6, PALETTE.glass, 0.08, { roughness: 0.15 });
  cakeCase.material = new THREE.MeshStandardMaterial({
    color: PALETTE.glass, transparent: true, opacity: 0.4, roughness: 0.1,
  });
  cakeCase.position.set(-2.9, 2.05, D / 2 - 1.05);
  interior.add(cakeCase);
  for (let i = 0; i < 3; i++) {
    const cake = cylinder(0.2, 0.2, 0.22, [0xf2a7bb, 0x8a5a3b, 0xfff3df][i], 14);
    cake.position.set(-3.45 + i * 0.55, 1.92, D / 2 - 1.05);
    interior.add(cake);
  }
  store.add(interior);

  // Vitrine frontal: vidro com caixilhos verde-escuros e porta de entrada.
  const frontZ = D / 2 + 0.02;
  const storefront = new THREE.Group();
  const glassLeft = glassPanel(4.9, 2.7);
  glassLeft.position.set(-2.55, 2.25, frontZ);
  const glassRight = glassPanel(2.2, 2.7);
  glassRight.position.set(3.9, 2.25, frontZ);
  storefront.add(glassLeft, glassRight);
  for (const x of [-5.05, -3.8, -2.55, -1.3, -0.05, 2.75, 3.9, 5.05]) {
    const mullion = box(0.13, 2.85, 0.1, PALETTE.tealDark);
    mullion.position.set(x, 2.25, frontZ + 0.03);
    storefront.add(mullion);
  }
  for (const y of [0.82, 3.68]) {
    const rail = box(W - 0.1, 0.16, 0.12, PALETTE.tealDark);
    rail.position.set(0, y, frontZ + 0.03);
    storefront.add(rail);
  }
  // Porta de vidro com moldura, maçaneta dourada e degrau.
  const doorFrame = roundedBox(1.7, 3.0, 0.16, PALETTE.teal, 0.06);
  doorFrame.position.set(1.35, 2.3, frontZ + 0.02);
  const doorGlass = glassPanel(1.35, 2.55);
  doorGlass.position.set(1.35, 2.42, frontZ + 0.12);
  const handle = cylinder(0.045, 0.045, 0.85, PALETTE.gold, 10, { roughness: 0.35 });
  handle.position.set(1.92, 2.15, frontZ + 0.24);
  const step = roundedBox(2.3, 0.22, 0.9, PALETTE.stone, 0.07);
  step.position.set(1.35, 0.42, frontZ + 0.45);
  const welcomeMat = box(1.6, 0.05, 0.7, PALETTE.teal);
  welcomeMat.position.set(1.35, 0.56, frontZ + 0.45);
  storefront.add(doorFrame, doorGlass, handle, step, welcomeMat);
  store.add(storefront);

  // Toldo listrado inclinado sobre a vitrine, com borda ondulada.
  const awning = new THREE.Group();
  const awningTop = new THREE.Mesh(
    new THREE.BoxGeometry(W - 0.4, 0.1, 1.9),
    new THREE.MeshStandardMaterial({ map: stripesTexture('#f2785c', '#fff3df', 14), roughness: 0.85 }),
  );
  awningTop.castShadow = awningTop.receiveShadow = true;
  awningTop.rotation.x = 0.42;
  awningTop.position.set(0, 4.15, frontZ + 0.85);
  awning.add(awningTop);
  for (let i = 0; i < 15; i++) {
    const scallop = sphere(0.24, i % 2 ? PALETTE.cream : PALETTE.coral, { roughness: 0.85 });
    scallop.scale.set(1, 0.55, 0.5);
    scallop.position.set(-W / 2 + 0.55 + i * ((W - 1.1) / 14), 3.78, frontZ + 1.72);
    awning.add(scallop);
  }
  for (const side of [-W / 2 + 0.4, W / 2 - 0.4]) {
    const arm = cylinder(0.04, 0.04, 1.7, PALETTE.tealDark, 8);
    arm.rotation.x = 1.05;
    arm.position.set(side, 3.75, frontZ + 0.8);
    awning.add(arm);
  }
  store.add(awning);

  // Janelas laterais (leste é a lateral visível da câmera) + floreiras.
  for (const side of [-1, 1]) {
    for (const z of [-1.7, 1.5]) {
      const win = framedWindow(1.5, 1.7);
      win.position.set(side * (W / 2 + 0.04), 2.9, z);
      win.rotation.y = side * Math.PI / 2;
      store.add(win);
      const flowerBox = roundedBox(1.6, 0.32, 0.4, PALETTE.terracotta, 0.08);
      flowerBox.position.set(side * (W / 2 + 0.24), 1.82, z);
      store.add(flowerBox);
      store.add(at(createBush(20 + z * 3 + side, 0.75), side * (W / 2 + 0.24), 1.95, z));
    }
  }
  // Janela redonda no alto da fachada.
  const roundFrame = cylinder(0.62, 0.62, 0.16, PALETTE.tealDark, 24);
  roundFrame.rotation.x = Math.PI / 2;
  roundFrame.position.set(-3.9, 4.35, frontZ + 0.02);
  const roundGlass = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), mat(PALETTE.glass, { roughness: 0.15 }));
  roundGlass.position.set(-3.9, 4.35, frontZ + 0.12);
  store.add(roundFrame, roundGlass);

  // Terraço: deck de madeira, mesas, vasos e cavalete de cardápio.
  const deck = roundedBox(W - 0.6, 0.22, 3.1, 0xc79a68, 0.08);
  deck.position.set(0, 0.32, frontZ + 1.85);
  store.add(deck);
  for (let i = 0; i < 7; i++) {
    const plankLine = box(W - 0.7, 0.03, 0.06, PALETTE.woodDark);
    plankLine.position.set(0, 0.45, frontZ + 0.55 + i * 0.45);
    plankLine.castShadow = false;
    store.add(plankLine);
  }
  store.add(at(terraceTable(0.6), -3.7, 0.43, frontZ + 1.9));
  store.add(at(terraceTable(2.4), -0.6, 0.43, frontZ + 2.1));
  store.add(at(terraceTable(4.1), 3.9, 0.43, frontZ + 1.9));
  store.add(at(createPlanter(31, 1.1), -5.0, 0.43, frontZ + 2.9));
  store.add(at(createPlanter(37, 1.1), 5.0, 0.43, frontZ + 2.9));

  const menuBoard = new THREE.Group();
  for (const tilt of [-0.28, 0.28]) {
    const board = roundedBox(0.95, 1.35, 0.08, PALETTE.woodDark, 0.05);
    board.rotation.x = tilt;
    board.position.set(0, 0.68, tilt * 0.9);
    menuBoard.add(board);
  }
  const menuFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 1.15),
    signMaterial({ title: 'Cardápio', subtitle: 'café • bolos • sucos', bg: '#2e4a44', fg: '#fff3df', accent: '#f2b544' }),
  );
  menuFace.position.set(0, 0.72, 0.31);
  menuFace.rotation.x = -0.28;
  menuBoard.add(menuFace);
  menuBoard.position.set(2.6, 0.43, frontZ + 3.1);
  menuBoard.rotation.y = -0.35;
  store.add(menuBoard);

  // Luzinhas do terraço entre dois postes.
  const lightPosts = [];
  for (const side of [-5.1, 5.1]) {
    const post = cylinder(0.06, 0.08, 3.1, PALETTE.tealDark, 9);
    post.position.set(side, 1.98, frontZ + 3.15);
    store.add(post);
    lightPosts.push(new THREE.Vector3(side, 3.5, frontZ + 3.15));
  }
  const wirePoints = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const p = lightPosts[0].clone().lerp(lightPosts[1], t);
    p.y -= Math.sin(t * Math.PI) * 0.55;
    wirePoints.push(p);
    if (i > 0 && i < 24 && i % 2 === 0) {
      const bulb = sphere(0.11, 0xffe3a3, { emissive: 0xffc766, emissiveIntensity: 1.1, roughness: 0.3 });
      bulb.position.copy(p).y -= 0.16;
      bulb.castShadow = false;
      store.add(bulb);
    }
  }
  store.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(wirePoints),
    new THREE.LineBasicMaterial({ color: PALETTE.ink }),
  ));

  // Moldura de seleção ao redor do lote (pulsante, ligada ao tocar na loja).
  // Retangular e rente ao lote para ler bem da câmera isométrica.
  const ring = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xe2603f, transparent: true, opacity: 0.95, depthWrite: false,
  });
  const frameW = 13.9; // largura interna do lote (15) com respiro
  const frameD = 10.9; // profundidade interna do lote (12) com respiro
  const frameCenterZ = 1.1; // loja é recuada 1,1 no lote
  for (const side of [-1, 1]) {
    const longBar = new THREE.Mesh(new THREE.BoxGeometry(frameW, 0.16, 0.34), ringMat);
    longBar.position.set(0, 0.52, frameCenterZ + side * (frameD / 2));
    const shortBar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, frameD), ringMat);
    shortBar.position.set(side * (frameW / 2), 0.52, frameCenterZ);
    ring.add(longBar, shortBar);
    for (const sz of [-1, 1]) {
      const corner = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 9), ringMat);
      corner.position.set(side * (frameW / 2), 0.52, frameCenterZ + sz * (frameD / 2));
      ring.add(corner);
    }
  }
  ring.visible = false;
  store.add(ring);

  // Marca todas as peças como parte da loja (raycast de seleção).
  store.traverse((child) => {
    child.userData.storeId = storeDef.id;
  });

  return { group: store, selectionRing: ring, sign };
}
