// ─────────────────────────────────────────────────────────────────────────────
// Construção do cenário do Shopping Empire:
// praça comercial aberta com fonte, caminhos de circulação, lotes, entrada
// principal com pórtico, áreas de expansão bloqueadas e vegetação (Prompt 01),
// mais a camada dinâmica de estabelecimentos do Prompt 02: lojas construídas
// entram/saem dos lotes, lotes livres destacam no modo de construção, a
// prévia fantasma mostra onde a loja vai ficar e a construção tem animação.
// Prompt 08: troféu dourado na praça central como recompensa decorativa real
// da conquista "Complexo completo" (aparece ao resgatar e persiste no save).
// Prompt 09: decorações de reputação por categoria (bandeiras da praça,
// iluminação festiva, fonte dourada, arco festivo da entrada e monumento
// estrela) — aparecem ao alcançar a categoria e nunca são retiradas.
// Etapa 11: decorações compradas e posicionadas pelo jogador (catálogo em
// data/decorationConfig.js, modelos em scene/decorationModels.js), com
// prévia fantasma de posicionamento e geometria fundida por material.
// Etapa 12: estacionamento funcional e infraestrutura urbana
// (scene/parkingLayer.js + scene/parkingVehicles.js) sobre as faixas que
// já existiam — vagas demarcadas, veículos circulando/estacionando,
// acessos sinalizados e melhorias visíveis.
// Prompt 07: 5 setores compráveis ao redor da praça (bloqueado = mata +
// cerca + placa com custo/requisito; desbloqueado = caminhos, pracinha,
// estacionamento, lotes e placa do setor), prévia pulsante da área,
// animação de liberação e entrada principal que evolui com o estágio do
// shopping. Desempenho: geometria estática fundida por material
// (mergeStatic.js) — setores bloqueados e infraestrutura custam poucos
// draw calls mesmo com o mapa completo cheio de lojas.
//
// Recebe os dados de src/data/catalog.js e devolve o grupo do mundo mais a
// API dinâmica (setStores, setPreview, setBuildMode, animateBuild, update).
// Não conhece HUD nem estado — quem manda é o main.js a partir do estado.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { ALL_LOTS, lotsOfSector, storeDefById } from '../data/catalog.js';
import { FLOOR_HEIGHT } from '../data/floorsConfig.js';
import { createArchitectureLayer } from './architectureLayer.js';
import { EXPANSIONS, SECTORS, expansionById, sectorById } from '../data/expansionConfig.js';
import {
  PALETTE, at, box, cone, cylinder, grassTexture, mat, pavementTexture,
  roundedBox, signMaterial, sphere,
} from './materials.js';
import {
  createBench, createBunting, createBush, createFence, createFlowerBed,
  createFountain, createGrassTuft, createLamp, createPine, createPlanter,
  createRock, createSignPost, createTree, seeded,
} from './props.js';
import { createLotFrame, createStoreModel, ghostify, setGhostValid } from './stores.js';
import { createEvolutionKit, evolutionSignature } from './evolution.js';
import { createDecorationModel } from './decorationModels.js';
import { mergeStaticGroup } from './mergeStatic.js';
import { createParkingLayer } from './parkingLayer.js';
import { createMobilityLayer } from './mobilityLayer.js';
import { createInventoryDisplay, displayFillBucket } from './inventoryDisplay.js';
import { brandOf, sizeOf } from '../data/commercialConfig.js';

function pavedSlab(w, d, { base = '#e9dcc3', joint = '#d3bf9c', repeat = null, h = 0.14 } = {}) {
  const tex = pavementTexture(base, joint);
  tex.repeat.set(repeat?.[0] ?? Math.max(1, w / 4), repeat?.[1] ?? Math.max(1, d / 4));
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }),
  );
  slab.receiveShadow = true;
  slab.castShadow = false;
  slab.position.y = h / 2;
  return slab;
}

/** Borda terracota ao redor de um retângulo (caminhos e lotes). */
function borderFrame(w, d, color = PALETTE.terracotta, thickness = 0.28, h = 0.2) {
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const long = box(w + thickness, h, thickness, color);
    long.position.set(0, h / 2, side * (d / 2));
    const short = box(thickness, h, d + thickness, color);
    short.position.set(side * (w / 2), h / 2, 0);
    group.add(long, short);
  }
  return group;
}

/** Base de qualquer lote: piso claro + borda (fica mesmo com loja construída). */
function createLotBase(lot, occupied) {
  const group = new THREE.Group();
  group.add(pavedSlab(lot.w, lot.d, { base: '#efe3c8', joint: '#dcc9a4' }));
  group.add(borderFrame(
    lot.w, lot.d,
    occupied ? PALETTE.terracotta : 0xc9b083,
    occupied ? 0.3 : 0.24,
    occupied ? 0.22 : 0.16,
  ));
  return group;
}

/** Decoração de lote livre: tracejado, cantos marcados, verde e plaquinha.
 *  Some quando uma loja é construída no lote. */
function createEmptyLotDecor(lot, seedValue) {
  const group = new THREE.Group();
  // Tracejado interno indicando "área construível".
  const dashMat = mat(PALETTE.teal, { roughness: 0.7 });
  const inset = 0.85;
  const dashW = lot.w - inset * 2;
  const dashD = lot.d - inset * 2;
  const addDashes = (length, horizontal, offset) => {
    const count = Math.floor(length / 1.5);
    for (let i = 0; i < count; i++) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? 0.85 : 0.16, 0.05, horizontal ? 0.16 : 0.85), dashMat);
      const along = -length / 2 + 0.75 + i * 1.5;
      dash.position.set(horizontal ? along : offset, 0.18, horizontal ? offset : along);
      dash.receiveShadow = true;
      group.add(dash);
    }
  };
  addDashes(dashW, true, -dashD / 2);
  addDashes(dashW, true, dashD / 2);
  addDashes(dashD, false, -dashW / 2);
  addDashes(dashD, false, dashW / 2);
  // Marcos de canto com bolinha dourada.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = cylinder(0.09, 0.11, 0.75, PALETTE.woodDark, 9);
      post.position.set(sx * (lot.w / 2 - 0.45), 0.38, sz * (lot.d / 2 - 0.45));
      const ball = sphere(0.16, PALETTE.gold, { roughness: 0.4 });
      ball.position.set(post.position.x, 0.85, post.position.z);
      group.add(post, ball);
    }
  }
  if ((lot.floor ?? 0) === 0) {
    // Um toque de vida: arbustos e tufos esperando a construção.
    group.add(at(createTree(seedValue + 9, 0.55), -lot.w / 2 + 2.2, 0.14, lot.d / 2 - 2.1));
    group.add(at(createBush(seedValue, 1.15), -lot.w / 2 + 1.7, 0.14, -lot.d / 2 + 1.6));
    group.add(at(createGrassTuft(seedValue + 2), lot.w / 2 - 2, 0.14, lot.d / 2 - 1.8));
    group.add(at(createGrassTuft(seedValue + 5), 1.5, 0.14, -lot.d / 2 + 2));
  } else {
    // Lote interno: jardineiras esperando a loja (sem árvore no corredor).
    group.add(at(createPlanter(seedValue, 0.95), -lot.w / 2 + 1.8, 0.14, lot.d / 2 - 1.6));
    group.add(at(createPlanter(seedValue + 3, 0.95), lot.w / 2 - 1.8, 0.14, lot.d / 2 - 1.6));
  }
  // Plaquinha "Lote livre" virada para o caminho mais próximo (sul).
  const sign = createSignPost({ title: 'Lote livre', subtitle: 'nova loja em breve', width: 2.9, accent: '#2e7d7b' });
  sign.position.set(lot.w / 2 - 2.1, 0.14, lot.d / 2 - 0.7);
  group.add(sign);
  return group;
}

const moneyShort = (value) => (value >= 1000
  ? `R$ ${Math.round(value / 1000)} mil`
  : `R$ ${value}`);

/**
 * Setor bloqueado: mata densa, cerca no perímetro e placa com nome, custo e
 * nível exigido voltada para a área jogável. Fundido por material (leve).
 */
function createLockedSector(sector, seedValue) {
  const rand = seeded(seedValue * 131 + 17);
  const { rect } = sector;
  const group = new THREE.Group();
  const ground = box(rect.w, 0.16, rect.d, PALETTE.grassDark, { roughness: 1 });
  ground.position.y = 0.08;
  ground.castShadow = false;
  group.add(ground);
  const trees = Math.round(rect.w * rect.d * 0.024);
  for (let i = 0; i < trees; i++) {
    const x = (rand() - 0.5) * (rect.w - 3.5);
    const z = (rand() - 0.5) * (rect.d - 3.5);
    const tree = rand() > 0.62
      ? createPine(seedValue * 100 + i, 1.3 + rand() * 0.8)
      : createTree(seedValue * 100 + i, 1.25 + rand() * 0.75, rand() > 0.84);
    tree.position.set(x, 0.16, z);
    group.add(tree);
    if (i % 3 === 0) group.add(at(createBush(seedValue * 50 + i, 1.1), x + 1.2, 0.16, z + 0.8));
    if (i % 5 === 0) group.add(at(createRock(seedValue * 70 + i, 0.9 + rand()), x - 1.1, 0.16, z - 0.7));
  }
  // Cerca no perímetro do setor.
  const fenceN = createFence(rect.w);
  fenceN.position.set(0, 0, -rect.d / 2);
  const fenceS = createFence(rect.w);
  fenceS.position.set(0, 0, rect.d / 2);
  const fenceW = createFence(rect.d);
  fenceW.rotation.y = Math.PI / 2;
  fenceW.position.set(-rect.w / 2, 0, 0);
  const fenceE = createFence(rect.d);
  fenceE.rotation.y = Math.PI / 2;
  fenceE.position.set(rect.w / 2, 0, 0);
  group.add(fenceN, fenceS, fenceW, fenceE);
  group.traverse((obj) => { obj.castShadow = false; });
  // Placa com nome/custo/requisito na borda voltada para a praça.
  const expansion = expansionById(sector.id);
  const sign = createSignPost({
    title: sector.name,
    subtitle: `${sector.identity} · ${moneyShort(expansion.cost)} · nível ${expansion.mallLevel}`,
    icon: 'lock',
    width: 6.4,
    accent: sector.accent,
  });
  const signSpots = {
    'expansao-oeste': { x: rect.w / 2 - 1.2, z: 0, ry: Math.PI / 2 },
    'expansao-leste': { x: -rect.w / 2 + 1.2, z: 0, ry: -Math.PI / 2 },
    'expansao-norte': { x: 13.5, z: rect.d / 2 - 1.2, ry: 0 },
    'expansao-noroeste': { x: 0, z: rect.d / 2 - 1.2, ry: 0 },
    'expansao-nordeste': { x: 0, z: rect.d / 2 - 1.2, ry: 0 },
  };
  const spot = signSpots[sector.id] ?? { x: 0, z: rect.d / 2 - 1.2, ry: 0 };
  sign.position.set(spot.x, 0, spot.z);
  sign.rotation.y = spot.ry;
  group.add(sign);
  group.position.set(rect.x, 0, rect.z);
  mergeStaticGroup(group);
  return group;
}


/** Pracinha de convivência do setor: piso redondo, bancos, verde e luz. */
function createSectorPlaza(sector, seedValue) {
  const group = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.6, 0.2, 28),
    new THREE.MeshStandardMaterial({ map: pavementTexture('#ecdfc6', '#d6c29e', 6), roughness: 0.95 }),
  );
  disc.position.y = 0.1;
  disc.receiveShadow = true;
  group.add(disc);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.16, 8, 36),
    mat(new THREE.Color(sector.accent).getHex()),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.2;
  group.add(ring);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.5;
    const bench = createBench();
    bench.position.set(Math.cos(angle) * 2.2, 0.2, Math.sin(angle) * 2.2);
    bench.rotation.y = -angle - Math.PI / 2;
    group.add(bench);
  }
  group.add(at(createTree(seedValue, 0.95, true), 0, 0.2, 0));
  group.add(at(createLamp(), 2.9, 0.2, 1.4));
  group.add(at(createPlanter(seedValue + 3, 1.0), -2.8, 0.2, -1.2));
  return group;
}

/** Estacionamento do setor: faixa asfaltada, vagas marcadas e carros. */
/** Espaço reservado de decoração (Etapa 11): área livre designada para o
 *  jogador posicionar objetos do catálogo Decorar. */
function createDecorReserve() {
  const group = new THREE.Group();
  const pad = pavedSlab(4.8, 4.8, { base: '#dcebe4', joint: '#b9d4c6' });
  group.add(pad);
  group.add(borderFrame(4.8, 4.8, PALETTE.teal, 0.22, 0.18));
  const sign = createSignPost({
    title: 'Decoração', subtitle: 'toque em Decorar', width: 3.4, accent: '#2e7d7b',
  });
  // Placa na borda sul do espaço: o centro fica livre para o objeto do jogador.
  sign.position.set(0, 0.1, 3.1);
  group.add(sign);
  group.add(at(createGrassTuft(991), -2.05, 0.14, -2.05));
  group.add(at(createGrassTuft(992), 2.05, 0.14, -2.05));
  return group;
}

/**
 * Setor desbloqueado: piso do setor, avenida de circulação conectada à
 * praça, pracinha, estacionamento, área verde, espaço de decoração
 * reservado e placa do setor. Os lotes em si são a camada dinâmica.
 * Tudo fundido por material.
 */
function createUnlockedSector(sector, seedValue) {
  const { rect } = sector;
  const group = new THREE.Group();
  const accent = new THREE.Color(sector.accent).getHex();
  // Piso do setor + borda na cor da identidade.
  const slab = pavedSlab(rect.w, rect.d, { base: '#e9dcc3', joint: '#d3bf9c' });
  slab.position.y = 0.05;
  group.add(slab);
  const border = borderFrame(rect.w, rect.d, accent, 0.34, 0.2);
  group.add(border);
  const avenue = (w, d, x, z) => {
    const path = pavedSlab(w, d, { base: '#e0c9a0', joint: '#c9ae7e' });
    path.position.set(x, 0.09, z);
    group.add(path);
  };
  const plazaAt = (x, z) => {
    const plaza = createSectorPlaza(sector, seedValue + 7);
    plaza.position.set(x, 0.12, z);
    group.add(plaza);
  };
  const signAt = (x, z, ry = 0) => {
    const sign = createSignPost({
      title: sector.name, subtitle: sector.identity, width: 5.2, accent: sector.accent,
    });
    sign.position.set(x, 0.1, z);
    sign.rotation.y = ry;
    group.add(sign);
  };
  const decorAt = (x, z) => {
    const decor = createDecorReserve();
    decor.position.set(x, 0.1, z);
    group.add(decor);
  };
  const greenAt = (x, z, scale = 1.05) => {
    group.add(at(createTree(seedValue + x * 3 + z, scale, false), x, 0.1, z));
    group.add(at(createBush(seedValue + x + z * 2, 0.95), x + 1.4, 0.1, z + 0.8));
  };

  if (sector.id === 'expansao-oeste' || sector.id === 'expansao-leste') {
    const side = sector.id === 'expansao-oeste' ? -1 : 1;
    // Avenida vertical na borda interna + conectores à frente de cada lote.
    avenue(3.6, rect.d, -side * (rect.w / 2 - 1.8), 0);
    for (const z of [-16, 0, 16]) avenue(rect.w - 3.6, 3.2, side * 1.8, z + 7.6);
    plazaAt(-side * (rect.w / 2 - 1.8), 0);
    signAt(-side * (rect.w / 2 - 1.8), 21.5);
    decorAt(side * (rect.w / 2 - 3.2), 20.8);
    greenAt(side * (rect.w / 2 - 3.0), -21);
    for (const z of [-20, -8, 8, 20]) {
      group.add(at(createLamp(), -side * (rect.w / 2 - 3.4), 0.1, z));
    }
  } else if (sector.id === 'expansao-norte') {
    avenue(rect.w, 3.6, 0, rect.d / 2 - 1.8);
    avenue(rect.w - 8, 3.0, 0, -rect.d / 2 + 1.5);
    for (const x of [-18, 0, 18]) avenue(3.2, rect.d - 3.6, x, 1.8);
    plazaAt(0, rect.d / 2 - 1.8);
    signAt(13.5, rect.d / 2 - 1.8);
    decorAt(24.5, rect.d / 2 - 3.4);
    greenAt(-25, rect.d / 2 - 3.2);
    for (const x of [-24, -9, 9, 24]) group.add(at(createLamp(), x, 0.1, rect.d / 2 - 3.4));
  } else {
    // Setores do fundo (noroeste/nordeste): avenida sul + conector que desce
    // até a ala leste/oeste, pracinha e estacionamento ao norte.
    const side = sector.id === 'expansao-noroeste' ? -1 : 1;
    avenue(rect.w, 3.6, 0, rect.d / 2 - 1.8);
    avenue(3.6, 24, 0, rect.d / 2 + 10); // conector sul até a ala lateral
    for (const x of [-7, 7]) avenue(3.2, 8, x, rect.d / 2 - 6);
    plazaAt(0, rect.d / 2 - 1.8);
    signAt(-side * (rect.w / 2 - 3.4), rect.d / 2 - 1.8);
    decorAt(-side * (rect.w / 2 - 3.2), -rect.d / 2 + 3.4);
    greenAt(side * (rect.w / 2 - 2.6), 2);
    for (const x of [-11, 11]) group.add(at(createLamp(), x, 0.1, rect.d / 2 - 3.6));
    if (sector.id === 'expansao-nordeste') {
      // Entrada adicional ao norte do complexo (setor avançado).
      const arch = new THREE.Group();
      for (const sx of [-1, 1]) {
        const pillar = roundedBox(0.9, 4.4, 0.9, PALETTE.cream, 0.12);
        pillar.position.set(sx * 3.4, 2.2, 0);
        const cap = roundedBox(1.2, 0.36, 1.2, accent, 0.09);
        cap.position.set(sx * 3.4, 4.55, 0);
        const ball = sphere(0.34, PALETTE.gold, { roughness: 0.35 });
        ball.position.set(sx * 3.4, 5.05, 0);
        arch.add(pillar, cap, ball);
        arch.add(at(createPlanter(970 + sx, 1.15), sx * 4.8, 0, 0.3));
        arch.add(at(createLamp(), sx * 5.2, 0, -1.4));
      }
      const beam = roundedBox(8.6, 0.85, 0.8, accent, 0.18);
      beam.position.y = 4.85;
      arch.add(beam);
      const signMat = signMaterial({
        title: 'Shopping Empire', subtitle: 'entrada norte', accent: sector.accent,
      });
      for (const sz of [-1, 1]) {
        const board = roundedBox(6.2, 1.7, 0.18, PALETTE.woodDark, 0.09);
        board.position.set(0, 4.85, sz * 0.48);
        const face = new THREE.Mesh(new THREE.PlaneGeometry(5.95, 1.52), signMat);
        face.position.set(0, 4.85, sz * 0.58);
        if (sz < 0) face.rotation.y = Math.PI;
        arch.add(board, face);
      }
      arch.position.set(0, 0.1, -rect.d / 2 - 1.6);
      group.add(arch);
      const northRoad = box(30, 0.12, 5.6, 0x5a6068, { roughness: 1 });
      northRoad.position.set(0, 0.05, -rect.d / 2 - 5.4);
      northRoad.castShadow = false;
      group.add(northRoad);
      const northSidewalk = pavedSlab(30, 2.4, { base: '#ddd2ba', joint: '#c4b28d' });
      northSidewalk.position.set(0, 0.06, -rect.d / 2 - 2.9);
      group.add(northSidewalk);
    }
  }
  group.position.set(rect.x, 0, rect.z);
  mergeStaticGroup(group);
  return group;
}

/** Carro simpático estacionado na rua em frente ao shopping. */
/** Pórtico de entrada com placa "Shopping Empire", bandeirinhas e vasos. */
function createEntrance() {
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const pillar = roundedBox(1.15, 5.6, 1.15, PALETTE.cream, 0.14);
    pillar.position.set(side * 4.6, 2.8, 0);
    const pillarBase = roundedBox(1.55, 0.8, 1.55, PALETTE.terracotta, 0.12);
    pillarBase.position.set(side * 4.6, 0.4, 0);
    const pillarCap = roundedBox(1.5, 0.42, 1.5, PALETTE.terracotta, 0.1);
    pillarCap.position.set(side * 4.6, 5.8, 0);
    const ball = sphere(0.42, PALETTE.gold, { roughness: 0.35 });
    ball.position.set(side * 4.6, 6.42, 0);
    const stripe = box(1.2, 0.5, 1.2, PALETTE.teal);
    stripe.position.set(side * 4.6, 4.55, 0);
    group.add(pillar, pillarBase, pillarCap, ball, stripe);
    group.add(at(createPlanter(side > 0 ? 41 : 43, 1.35), side * 6.1, 0, 0.4));
    group.add(at(createLamp(), side * 6.3, 0, -1.6));
  }
  // Viga superior levemente arqueada (três segmentos) + placa dos dois lados.
  const beam = roundedBox(11.4, 1.05, 0.95, PALETTE.teal, 0.22);
  beam.position.y = 6.15;
  const beamTrim = roundedBox(11.55, 0.24, 1.05, PALETTE.gold, 0.08);
  beamTrim.position.y = 5.58;
  group.add(beam, beamTrim);
  const signMat = signMaterial({
    title: 'Shopping Empire', subtitle: 'bem-vindo!', accent: '#2e7d7b',
  });
  for (const side of [-1, 1]) {
    const board = roundedBox(7.6, 2.15, 0.2, PALETTE.woodDark, 0.1);
    board.position.set(0, 6.15, side * 0.55);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(7.3, 1.95), signMat);
    face.position.set(0, 6.15, side * 0.67);
    if (side < 0) face.rotation.y = Math.PI;
    group.add(board, face);
  }
  // Bandeirinhas de festa entre os pilares e mastros com flâmulas.
  group.add(createBunting(new THREE.Vector3(-4.6, 5.35, 0.75), new THREE.Vector3(4.6, 5.35, 0.75), 1.0, 3));
  const flags = [];
  for (const side of [-1, 1]) {
    const pole = cylinder(0.05, 0.07, 4.6, PALETTE.woodDark, 8);
    pole.position.set(side * 8.2, 2.3, 0.6);
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0);
    flagShape.lineTo(side * 1.7, -0.42);
    flagShape.lineTo(0, -0.95);
    flagShape.closePath();
    const flag = new THREE.Mesh(
      new THREE.ShapeGeometry(flagShape),
      new THREE.MeshStandardMaterial({ color: side > 0 ? PALETTE.coral : PALETTE.teal, side: THREE.DoubleSide, roughness: 0.8 }),
    );
    flag.position.set(side * 8.2, 4.55, 0.6);
    flag.castShadow = true;
    flags.push(flag);
    group.add(pole, flag);
  }
  group.position.set(0, 0, 25);
  return { group, flags };
}


/**
 * Evolução da entrada principal por estágio do shopping (Prompt 07):
 * 1 totens laterais · 2 segundo pórtico + luzinhas · 3 torre-placa ·
 * 4 acabamento dourado + refletores · 5 segunda torre + estrela coroando.
 * Só aparece o que o estágio conquistou — nada fingido.
 */
function createEntranceStage(stageIndex) {
  const group = new THREE.Group();
  if (stageIndex >= 1) {
    for (const side of [-1, 1]) {
      const totem = roundedBox(0.85, 3.6, 0.85, PALETTE.teal, 0.12);
      totem.position.set(side * 7.4, 1.8, 1.6);
      const totemCap = roundedBox(1.05, 0.3, 1.05, PALETTE.gold, 0.08);
      totemCap.position.set(side * 7.4, 3.75, 1.6);
      const lampBall = sphere(0.34, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 0.9 });
      lampBall.position.set(side * 7.4, 4.25, 1.6);
      group.add(totem, totemCap, lampBall);
    }
  }
  if (stageIndex >= 2) {
    // Segundo pórtico atrás do primeiro, mais alto, com fileira de luzes.
    for (const side of [-1, 1]) {
      const pillar = roundedBox(0.95, 7.4, 0.95, PALETTE.cream, 0.13);
      pillar.position.set(side * 6.2, 3.7, -2.6);
      const cap = roundedBox(1.3, 0.4, 1.3, PALETTE.coral, 0.1);
      cap.position.set(side * 6.2, 7.6, -2.6);
      group.add(pillar, cap);
    }
    const beam = roundedBox(13.6, 0.8, 0.85, PALETTE.coral, 0.2);
    beam.position.set(0, 7.85, -2.6);
    group.add(beam);
    for (let i = 0; i < 15; i++) {
      const bulb = sphere(0.13, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 1.1 });
      bulb.position.set(-6.3 + i * 0.9, 7.32, -2.6);
      bulb.castShadow = false;
      group.add(bulb);
    }
  }
  const tower = (x) => {
    const towerGroup = new THREE.Group();
    const body = roundedBox(1.7, 10.5, 1.7, PALETTE.teal, 0.16);
    body.position.y = 5.25;
    const trim = roundedBox(2.0, 0.45, 2.0, PALETTE.gold, 0.1);
    trim.position.y = 10.7;
    towerGroup.add(body, trim);
    const signMat = signMaterial({
      title: 'Shopping', subtitle: 'Empire', accent: '#2e7d7b',
    });
    for (const sz of [-1, 1]) {
      const board = roundedBox(2.5, 3.4, 0.18, PALETTE.woodDark, 0.1);
      board.position.set(0, 8.6, sz * 0.95);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 3.2), signMat);
      face.position.set(0, 8.6, sz * 1.05);
      if (sz < 0) face.rotation.y = Math.PI;
      towerGroup.add(board, face);
    }
    for (let i = 0; i < 4; i++) {
      const windowPane = roundedBox(0.9, 0.9, 0.1, 0xfff2cf, 0.06, {
        emissive: 0xffdf9e, emissiveIntensity: 0.55,
      });
      windowPane.position.set(0, 2.2 + i * 1.5, 0.88);
      towerGroup.add(windowPane);
    }
    towerGroup.position.set(x, 0, 0.8);
    return towerGroup;
  };
  if (stageIndex >= 3) group.add(tower(10.6));
  if (stageIndex >= 4) {
    // Acabamento dourado nos pilares + refletores de fachada.
    for (const side of [-1, 1]) {
      const collar = roundedBox(1.45, 0.5, 1.45, PALETTE.gold, 0.1, { roughness: 0.3 });
      collar.position.set(side * 4.6, 5.05, 0);
      group.add(collar);
      const spotBase = cylinder(0.22, 0.3, 0.5, PALETTE.ink, 12);
      spotBase.position.set(side * 3.2, 0.25, 3.4);
      const spotHead = cone(0.34, 0.55, PALETTE.gold, 14);
      spotHead.position.set(side * 3.2, 0.72, 3.4);
      spotHead.rotation.x = -0.7;
      group.add(spotBase, spotHead);
    }
  }
  if (stageIndex >= 5) {
    group.add(tower(-10.6));
    // Estrela dourada coroando a entrada.
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const radius = i % 2 ? 0.55 : 1.25;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    const star = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false }),
      mat(PALETTE.gold, { roughness: 0.28, emissive: 0xcc8800, emissiveIntensity: 0.5 }),
    );
    star.position.set(0, 9.6, -2.75);
    star.castShadow = true;
    const mast = cylinder(0.07, 0.09, 1.6, PALETTE.woodDark, 9);
    mast.position.set(0, 8.7, -2.6);
    group.add(star, mast);
  }
  mergeStaticGroup(group);
  return group;
}

/** Nuvem fofa de esferas achatadas. */
function createCloud(seedValue) {
  const rand = seeded(seedValue * 37 + 2);
  const cloud = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.92 });
  const puffs = 4 + Math.floor(rand() * 3);
  for (let i = 0; i < puffs; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1.6 + rand() * 1.6, 12, 9), cloudMat);
    puff.position.set((i - puffs / 2) * 1.9 + rand(), rand() * 0.7, (rand() - 0.5) * 1.6);
    puff.scale.y = 0.55;
    cloud.add(puff);
  }
  return cloud;
}


/** Troféu do Complexo (Prompt 08): recompensa decorativa da conquista de
 *  liberar todos os setores. Fica escondido até ser resgatado. */
function createMissionTrophy() {
  const group = new THREE.Group();
  const gold = { roughness: 0.32, metalness: 0.55 };
  const pedestal = cylinder(1.15, 1.35, 1.5, PALETTE.terracotta, 18);
  pedestal.position.y = 0.75;
  const pedestalTop = cylinder(1.3, 1.3, 0.22, PALETTE.cream, 18);
  pedestalTop.position.y = 1.6;
  group.add(pedestal, pedestalTop);
  const cup = new THREE.Group();
  cup.position.y = 1.71;
  const stem = cylinder(0.16, 0.3, 0.55, PALETTE.gold, 12);
  stem.position.y = 0.28;
  const bowl = cylinder(0.95, 0.42, 1.15, PALETTE.gold, 20);
  bowl.position.y = 1.1;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.09, 8, 28), mat(PALETTE.gold, gold));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.68;
  cup.add(stem, bowl, rim);
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.09, 8, 20, Math.PI), mat(PALETTE.gold, gold),
    );
    handle.position.set(side * 0.95, 1.18, 0);
    handle.rotation.z = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    cup.add(handle);
  }
  const star = sphere(0.34, 0xffe9a8, { roughness: 0.25, metalness: 0.4 });
  star.position.y = 2.25;
  cup.add(star);
  group.add(cup);
  const sign = createSignPost({
    title: 'Troféu do Complexo', subtitle: 'todos os setores liberados',
    width: 3.6, accent: '#d99a26',
  });
  sign.position.set(0, 0, 1.9);
  group.add(sign);
  group.traverse((child) => {
    if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; }
  });
  return { group, cup };
}


/** Estrela extrudada (entrada evoluída, arco festivo, monumento). */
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
    new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }),
    material,
  );
  star.castShadow = true;
  return star;
}

/**
 * Decorações de reputação (Prompt 09), uma por categoria alcançada:
 * bandeiras da praça (Local), iluminação festiva (Popular), fonte dourada
 * (Reconhecido), arco festivo da entrada (Prestigiado) e monumento
 * estrela (Referência comercial). Nascem escondidas; o main liga conforme
 * os desbloqueios persistidos no save. Geometria fundida por material
 * (poucos draw calls); só bandeiras e a estrela do monumento animam.
 */
function createReputationDecorations() {
  const groups = new Map();
  const flags = [];
  const goldMat = () => mat(PALETTE.gold, { roughness: 0.3, metalness: 0.45 });
  const shadowed = (group) => group.traverse((child) => {
    if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; }
  });

  // Local — mastros com bandeiras coloridas flanqueando a praça.
  {
    const group = new THREE.Group();
    const colors = [PALETTE.coral, PALETTE.teal, PALETTE.gold, 0xf2a7bb];
    [[-7.4, -5.2], [7.4, -5.2], [-7.4, 5.2], [7.4, 5.2]].forEach(([x, z], i) => {
      const base = cylinder(0.42, 0.55, 0.5, PALETTE.stone, 14);
      base.position.set(x, 0.25, z);
      const pole = cylinder(0.07, 0.1, 6.8, PALETTE.woodDark, 9);
      pole.position.set(x, 3.4, z);
      const ball = sphere(0.2, PALETTE.gold, { roughness: 0.35 });
      ball.position.set(x, 6.95, z);
      group.add(base, pole, ball);
      const dir = x > 0 ? 1 : -1;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(dir * 2.3, -0.55);
      shape.lineTo(0, -1.25);
      shape.closePath();
      const flag = new THREE.Mesh(
        new THREE.ShapeGeometry(shape),
        new THREE.MeshStandardMaterial({
          color: colors[i], side: THREE.DoubleSide, roughness: 0.8,
        }),
      );
      flag.position.set(x, 6.7, z);
      flag.castShadow = true;
      flag.userData.noMerge = true;
      flags.push(flag);
      group.add(flag);
    });
    shadowed(group);
    mergeStaticGroup(group);
    groups.set('bandeiras-da-praca', group);
  }

  // Popular — cordões de bandeirolas e luzinhas sobre a praça/fonte.
  {
    const group = new THREE.Group();
    const posts = [[-6.9, -4.6], [6.9, -4.6], [6.9, 4.6], [-6.9, 4.6]];
    for (const [x, z] of posts) {
      const base = cylinder(0.34, 0.46, 0.45, PALETTE.tealDark, 12);
      base.position.set(x, 0.22, z);
      const pole = cylinder(0.06, 0.09, 5.4, PALETTE.tealDark, 9);
      pole.position.set(x, 2.7, z);
      const lampBall = sphere(0.26, 0xfff2cf, {
        emissive: 0xffdf9e, emissiveIntensity: 1.1,
      });
      lampBall.position.set(x, 5.55, z);
      group.add(base, pole, lampBall);
    }
    const top = ([x, z]) => new THREE.Vector3(x, 5.4, z);
    const spans = [
      [posts[0], posts[1]], [posts[1], posts[2]],
      [posts[2], posts[3]], [posts[3], posts[0]],
      [posts[0], posts[2]], [posts[1], posts[3]],
    ];
    spans.forEach(([a, b], i) => {
      group.add(createBunting(top(a), top(b), i < 4 ? 0.85 : 1.15, 40 + i));
      // Luzinhas ao longo do cordão (esferas emissivas fundidas).
      for (let j = 1; j < 10; j++) {
        const t = j / 10;
        const p = top(a).lerp(top(b), t);
        p.y -= Math.sin(t * Math.PI) * (i < 4 ? 0.85 : 1.15) + 0.12;
        const bulb = sphere(0.11, 0xffe9a8, {
          emissive: 0xffc65c, emissiveIntensity: 1.4,
        });
        bulb.position.copy(p);
        group.add(bulb);
      }
    });
    shadowed(group);
    mergeStaticGroup(group);
    groups.set('iluminacao-festiva', group);
  }

  // Reconhecido — anel e esferas douradas ao redor da fonte central.
  {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.17, 10, 48), goldMat());
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.32;
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.3, 0.1, 8, 48), goldMat());
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.18;
    group.add(ring, ring2);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const x = Math.cos(angle) * 4.85;
      const z = Math.sin(angle) * 4.85;
      const pedestal = cylinder(0.2, 0.28, 0.85, PALETTE.cream, 12);
      pedestal.position.set(x, 0.42, z);
      const orb = sphere(0.34, PALETTE.gold, { roughness: 0.25, metalness: 0.5 });
      orb.position.set(x, 1.18, z);
      group.add(pedestal, orb);
    }
    shadowed(group);
    mergeStaticGroup(group);
    groups.set('fonte-dourada', group);
  }

  // Prestigiado — arco festivo sobre a entrada principal (z ≈ 24,5).
  {
    const group = new THREE.Group();
    for (const side of [-1, 1]) {
      const pillarBase = roundedBox(1.5, 0.8, 1.5, PALETTE.terracotta, 0.12);
      pillarBase.position.set(side * 5.2, 0.4, 24.5);
      const pillar = roundedBox(1.05, 5.8, 1.05, PALETTE.cream, 0.14);
      pillar.position.set(side * 5.2, 3.3, 24.5);
      const cap = roundedBox(1.4, 0.42, 1.4, PALETTE.teal, 0.1);
      cap.position.set(side * 5.2, 6.35, 24.5);
      const ball = sphere(0.4, PALETTE.gold, { roughness: 0.3 });
      ball.position.set(side * 5.2, 6.95, 24.5);
      group.add(pillarBase, pillar, cap, ball);
    }
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(5.2, 0.34, 10, 40, Math.PI), mat(PALETTE.teal, { roughness: 0.6 }),
    );
    arch.position.set(0, 6.2, 24.5);
    const archTrim = new THREE.Mesh(
      new THREE.TorusGeometry(5.2, 0.13, 8, 40, Math.PI), goldMat(),
    );
    archTrim.position.set(0, 6.2, 24.85);
    group.add(arch, archTrim);
    group.add(createBunting(
      new THREE.Vector3(-5.2, 6.1, 24.5), new THREE.Vector3(5.2, 6.1, 24.5), 1.0, 77,
    ));
    const board = roundedBox(4.8, 1.15, 0.22, PALETTE.woodDark, 0.1);
    board.position.set(0, 9.6, 24.5);
    const star = starMesh(0.85, 0.28, mat(PALETTE.gold, {
      roughness: 0.28, emissive: 0xcc8800, emissiveIntensity: 0.45,
    }));
    star.position.set(0, 10.9, 24.36);
    group.add(board, star);
    shadowed(group);
    mergeStaticGroup(group);
    groups.set('arco-festivo', group);
  }

  // Referência comercial — monumento estrela espelhando o troféu.
  let monumentStar = null;
  {
    const group = new THREE.Group();
    group.position.set(-8.4, 0.22, 3.4);
    const pedestal = cylinder(1.25, 1.5, 1.6, PALETTE.tealDark, 18);
    pedestal.position.y = 0.8;
    const pedestalTop = cylinder(1.42, 1.42, 0.24, PALETTE.gold, 18);
    pedestalTop.position.y = 1.72;
    const mast = cylinder(0.09, 0.13, 1.5, PALETTE.woodDark, 9);
    mast.position.y = 2.55;
    group.add(pedestal, pedestalTop, mast);
    monumentStar = starMesh(1.35, 0.34, mat(PALETTE.gold, {
      roughness: 0.25, metalness: 0.4, emissive: 0xcc8800, emissiveIntensity: 0.5,
    }));
    monumentStar.position.set(0, 4.35, -0.17);
    monumentStar.userData.noMerge = true;
    group.add(monumentStar);
    const sign = createSignPost({
      title: 'Referência comercial', subtitle: 'reputação do complexo',
      width: 3.8, accent: '#d99a26',
    });
    sign.position.set(0, 0, 2.1);
    group.add(sign);
    shadowed(group);
    mergeStaticGroup(group);
    groups.set('monumento-estrela', group);
  }

  for (const group of groups.values()) group.visible = false;
  return { groups, flags, monumentStar };
}

/**
 * Monta o mundo inteiro e devolve a API dinâmica de lotes/lojas + update().
 */
export function createWorld() {
  const world = new THREE.Group();

  // ── Céu, colinas distantes e nuvens ──────────────────────────────────────
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(340, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(0x6fc3e7) },
        horizon: { value: new THREE.Color(0xd9f2e4) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vP; uniform vec3 top; uniform vec3 horizon; void main(){ float h = clamp(normalize(vP).y * 1.6 + 0.18, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, h), 1.0); }',
    }),
  );
  world.add(sky);
  for (const [x, z, r, tone] of [[-95, -120, 52, 0x6fba57], [10, -140, 66, 0x5da84e], [105, -115, 48, 0x7cc464], [-130, -40, 44, 0x65a94e], [132, -35, 46, 0x6fba57], [-120, 45, 40, 0x7cc464], [125, 50, 42, 0x65a94e]]) {
    const hill = sphere(r, tone, { roughness: 1 });
    hill.scale.y = 0.15;
    hill.position.set(x, -r * 0.1, z);
    hill.castShadow = false;
    world.add(hill);
  }
  const clouds = [];
  const cloudSeeds = [[-55, 38, -75], [35, 42, -95], [80, 35, -50], [-90, 40, -30], [5, 46, -125], [95, 40, 10]];
  cloudSeeds.forEach(([x, y, z], i) => {
    const cloud = createCloud(i + 1);
    cloud.position.set(x, y, z);
    cloud.userData.speed = 0.35 + i * 0.09;
    clouds.push(cloud);
    world.add(cloud);
  });

  // ── Chão base ────────────────────────────────────────────────────────────
  const ground = new THREE.Mesh(
    new THREE.BoxGeometry(230, 1, 210),
    new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }),
  );
  ground.position.set(0, -0.5, -20);
  ground.receiveShadow = true;
  world.add(ground);

  // Cenário estático da praça/entrada/rua: fundido por material no fim
  // (desempenho, Prompt 07). Fonte e bandeiras ficam de fora da fusão.
  const staticGroup = new THREE.Group();
  world.add(staticGroup);

  // Estacionamento funcional + infraestrutura urbana (Etapa 12): camada
  // própria reconstruída quando áreas/trilhas/preço mudam, com os veículos
  // circulando/estacionando nas vagas demarcadas.
  const parkingLayer = createParkingLayer();
  world.add(parkingLayer.group);
  // Mobilidade urbana (Etapa 23): pontos/linhas/táxi/bike/moto/vias.
  const mobilityLayer = createMobilityLayer();
  world.add(mobilityLayer.group);
  // Shopping fechado/andares/circulação vertical (Etapa 13).
  const architectureLayer = createArchitectureLayer();
  world.add(architectureLayer.group);
  let activeFloor = 0;
  let floorsUnlocked = 0;
  let unlockedSectorIds = new Set();

  // ── Praça central e caminhos ─────────────────────────────────────────────
  const plazaTex = pavementTexture('#ecdfc6', '#d6c29e', 8);
  plazaTex.repeat.set(5, 5);
  const plaza = new THREE.Mesh(
    new THREE.CylinderGeometry(10.6, 10.9, 0.22, 44),
    new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.95 }),
  );
  plaza.position.y = 0.11;
  plaza.receiveShadow = true;
  staticGroup.add(plaza);
  const plazaRing = new THREE.Mesh(new THREE.TorusGeometry(10.6, 0.24, 10, 56), mat(PALETTE.terracotta));
  plazaRing.rotation.x = Math.PI / 2;
  plazaRing.position.y = 0.2;
  plazaRing.receiveShadow = true;
  staticGroup.add(plazaRing);
  // Anel decorativo ao redor da fonte.
  const fountainRing = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.14, 8, 44), mat(PALETTE.teal));
  fountainRing.rotation.x = Math.PI / 2;
  fountainRing.position.y = 0.24;
  staticGroup.add(fountainRing);

  const mainPath = pavedSlab(7.4, 42, { base: '#e6d2ac' });
  mainPath.position.set(0, 0.07, 7.5); // da entrada (z=28) até o lote norte
  const crossPath = pavedSlab(62, 6.6, { base: '#e6d2ac' });
  crossPath.position.set(0, 0.06, 0);
  staticGroup.add(mainPath, crossPath);
  for (const side of [-1, 1]) {
    const edge = box(0.3, 0.2, 42, PALETTE.terracotta);
    edge.position.set(side * 3.85, 0.1, 7.5);
    staticGroup.add(edge);
    const crossEdgeN = box(62, 0.18, 0.3, PALETTE.terracotta);
    crossEdgeN.position.set(0, 0.09, side * 3.45);
    staticGroup.add(crossEdgeN);
  }

  // Fonte, bancos, canteiros e luminárias da praça.
  const fountain = createFountain();
  fountain.group.position.y = 0.22;
  world.add(fountain.group);
  // Troféu de conquista (Prompt 08): nasce escondido; o main liga conforme
  // as decorações resgatadas e salvas.
  const missionTrophy = createMissionTrophy();
  missionTrophy.group.position.set(8.4, 0.22, 3.4);
  missionTrophy.group.scale.setScalar(1.3);
  missionTrophy.group.visible = false;
  world.add(missionTrophy.group);
  // Decorações de reputação por categoria (Prompt 09): escondidas até o
  // main ligar conforme os desbloqueios do save.
  const reputationDecor = createReputationDecorations();
  for (const group of reputationDecor.groups.values()) world.add(group);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.26;
    const bench = createBench();
    bench.position.set(Math.cos(angle) * 6.4, 0.22, Math.sin(angle) * 6.4);
    bench.rotation.y = -angle - Math.PI / 2;
    staticGroup.add(bench);
  }
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const bed = createFlowerBed(3.6, 1.5, 60 + i);
    bed.position.set(Math.cos(angle) * 8.7, 0.22, Math.sin(angle) * 8.7);
    bed.rotation.y = -angle + Math.PI / 2;
    staticGroup.add(bed);
    staticGroup.add(at(createLamp(), Math.cos(angle + 0.4) * 9.6, 0.22, Math.sin(angle + 0.4) * 9.6));
  }
  // Árvores de sombra nos cantos da praça e ao longo dos caminhos.
  const plazaTrees = [
    [-8.6, -8.6, 1.25, false], [8.6, -8.6, 1.15, true], [-8.6, 8.6, 1.2, false], [8.6, 8.6, 1.3, false],
    [-5.6, 14.5, 1.05, false], [5.6, 14.5, 1.1, true], [-5.6, 20.5, 1.15, false], [5.6, 20.5, 1.0, false],
    [-12.5, 0, 1.1, false], [12.5, 0, 1.15, false], [-24.5, 0, 1.2, true], [24.5, 0, 1.1, false],
    [-5.8, -13, 1.0, false], [5.8, -13, 1.05, false],
  ];
  plazaTrees.forEach(([x, z, s, blossom], i) => {
    staticGroup.add(at(createTree(200 + i, s, blossom), x, 0, z));
    staticGroup.add(at(createBush(300 + i, 1.0), x + 1.3, 0, z + 0.9));
  });
  // Canteiros ladeando o caminho principal.
  for (const side of [-1, 1]) {
    for (const z of [11.5, 17.5, 22.5]) {
      staticGroup.add(at(createFlowerBed(1.4, 3.4, 80 + z + side), side * 4.9, 0, z));
    }
    staticGroup.add(at(createLamp(), side * 4.6, 0, 16));
    staticGroup.add(at(createBench(), side * 5.4, 0, 12.8, side > 0 ? -Math.PI / 2 : Math.PI / 2));
  }

  // ── Lotes e estabelecimentos (camada dinâmica do Prompt 02) ─────────────
  // Cada lote tem base fixa, decoração de "lote livre" (some ao construir),
  // grupo da loja, molduras de destaque/seleção e uma caixa invisível de
  // toque. As lojas em si entram via setStores(), a partir do estado.
  const lotEntries = new Map();
  ALL_LOTS.forEach((lot, i) => {
    const group = new THREE.Group();
    group.position.set(lot.x, (lot.floor ?? 0) * FLOOR_HEIGHT, lot.z);
    const baseFree = createLotBase(lot, false);
    mergeStaticGroup(baseFree);
    const baseOccupied = createLotBase(lot, true);
    mergeStaticGroup(baseOccupied);
    baseOccupied.visible = false;
    const emptyDecor = createEmptyLotDecor(lot, 500 + i * 7);
    mergeStaticGroup(emptyDecor);
    const storeGroup = new THREE.Group();
    // Loja recuada no lote, fachada para o caminho/corredor. Nos andares,
    // rotationY vira a fachada para o átrio (norte/laterais/sul).
    storeGroup.position.set(0, 0.14, -1.1);
    storeGroup.rotation.y = lot.rotationY ?? 0;
    if (lot.rotationY) {
      const back = -1.1;
      storeGroup.position.set(
        Math.sin(lot.rotationY) * back, 0.14, Math.cos(lot.rotationY) * back,
      );
    }
    const highlight = createLotFrame({ ...lot, x: 0, z: 0 }, 0x3f9142);
    const selectionFrame = createLotFrame({ ...lot, x: 0, z: 0 }, 0xe2603f);
    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(lot.w, 2, lot.d),
      new THREE.MeshBasicMaterial({
        transparent: true, opacity: 0, depthWrite: false, colorWrite: false,
      }),
    );
    hitMesh.position.y = 1;
    hitMesh.userData.lotId = lot.id;
    group.add(baseFree, baseOccupied, emptyDecor, storeGroup, highlight, selectionFrame, hitMesh);
    if (lot.id === 'lote-cafe') {
      // Verde ao redor do Café Aurora (Prompt 01).
      const cafeGreen = new THREE.Group();
      cafeGreen.add(at(createTree(401, 1.2, true), -lot.w / 2 + 1.2, 0.14, -lot.d / 2 + 1.4));
      cafeGreen.add(at(createBush(402, 1.2), lot.w / 2 - 1.3, 0.14, lot.d / 2 - 1.1));
      cafeGreen.add(at(createFlowerBed(3.2, 1.3, 403), 4.6, 0.14, lot.d / 2 - 0.9));
      mergeStaticGroup(cafeGreen);
      group.add(cafeGreen);
    }
    // Lotes de setor bloqueado só aparecem quando o setor é desbloqueado.
    group.visible = (lot.floor ?? 0) === 0 && lot.sectorId === 'praca-inicial';
    world.add(group);
    lotEntries.set(lot.id, {
      lot, group, baseFree, baseOccupied, emptyDecor, storeGroup,
      highlight, selectionFrame, hitMesh, instanceId: null,
    });
  });

  const storeModels = new Map(); // instanceId -> { group, lotId, typeId }
  // LOD de lojas (polimento): de longe, todas as lojas viram uma geometria
  // fundida por material (mesma aparência, poucos draw calls); de perto,
  // os modelos individuais voltam (animação de construção/evolução).
  let mergedStores = null;
  let mergedStoresSignature = '';
  let farLod = false;
  function rebuildMergedStores(instances) {
    const signature = instances.map((inst) => [
      inst.id, inst.typeId, inst.lotId, inst.level ?? 1,
      (inst.specialUpgrades ?? []).join('+'),
    ].join(':')).join('|');
    if (signature === mergedStoresSignature && mergedStores) return;
    mergedStoresSignature = signature;
    if (mergedStores) {
      world.remove(mergedStores);
      mergedStores.traverse((obj) => obj.geometry?.dispose?.());
      mergedStores = null;
    }
    const holder = new THREE.Group();
    // Bases dos lotes e decoração de lote livre também entram na camada
    // fundida de longe (perto, cada lote volta a ser individual).
    for (const entry of lotEntries.values()) {
      if (!entry.group.visible && (entry.lot.floor ?? 0) !== activeFloor) continue;
      for (const part of [entry.baseFree, entry.baseOccupied, entry.emptyDecor]) {
        if (!part.visible) continue;
        const clone = part.clone(true);
        clone.position.copy(entry.group.position).add(part.position);
        clone.rotation.y = part.rotation.y;
        holder.add(clone);
      }
    }
    for (const inst of instances) {
      const model = storeModels.get(inst.id);
      const entry = lotEntries.get(inst.lotId);
      if (!model || !entry) continue;
      const clone = model.group.clone(true);
      clone.scale.setScalar(1); // animação de construção não entra no LOD; porte é grupo interno
      const wrapper = new THREE.Group();
      wrapper.position.copy(entry.group.position).add(entry.storeGroup.position);
      wrapper.rotation.y = entry.storeGroup.rotation.y;
      wrapper.add(clone);
      holder.add(wrapper);
    }
    mergeStaticGroup(holder);
    mergedStores = holder;
    mergedStores.visible = farLod;
    world.add(mergedStores);
  }
  function applyStoreLod() {
    if (mergedStores) mergedStores.visible = farLod;
    for (const entry of inventoryDisplays.values()) entry.group.visible = !farLod;
    for (const entry of lotEntries.values()) {
      entry.storeGroup.visible = !farLod;
      entry.baseFree.visible = !farLod && !entry.instanceId;
      entry.baseOccupied.visible = !farLod && Boolean(entry.instanceId);
      entry.emptyDecor.visible = !farLod && !entry.instanceId && !preview;
    }
  }
  // Exposição de estoque (Etapa 20): um expositor por loja, reconstruído
  // só quando a faixa de enchimento muda; some no LOD distante.
  const inventoryDisplays = new Map(); // storeId -> { group, signature, lotId }
  function setInventoryDisplay(list = []) {
    const wanted = new Set(list.map((item) => item.storeId));
    for (const [storeId, entry] of [...inventoryDisplays]) {
      if (!wanted.has(storeId)) {
        entry.group.parent?.remove(entry.group);
        entry.group.traverse((obj) => obj.geometry?.dispose?.());
        inventoryDisplays.delete(storeId);
      }
    }
    for (const item of list) {
      const model = storeModels.get(item.storeId);
      if (!model) continue;
      const lotEntry = lotEntries.get(model.lotId);
      if (!lotEntry) continue;
      const signature = [
        item.display, displayFillBucket(item.fillRatio), item.displayLevel ?? 0,
      ].join(':');
      const existing = inventoryDisplays.get(item.storeId);
      if (existing?.signature === signature) {
        existing.group.visible = !farLod;
        continue;
      }
      if (existing) {
        existing.group.parent?.remove(existing.group);
        existing.group.traverse((obj) => obj.geometry?.dispose?.());
      }
      const group = createInventoryDisplay(item);
      group.visible = !farLod;
      lotEntry.storeGroup.add(group);
      inventoryDisplays.set(item.storeId, { group, signature, lotId: model.lotId });
    }
  }
  let selectedInstanceId = null;
  let preview = null; // { group, typeId, lotId, valid }
  const buildAnimations = []; // { group, t, confetti, velocities }
  const expansionAnimations = []; // { locked, unlocked, t, confetti, velocities }
  let expansionPreview = null; // { sectorId, frame, slab }

  /** Sincroniza os modelos 3D com as lojas construídas do estado. */
  function setStores(instances) {
    const wanted = new Map(instances.map((inst) => [inst.id, inst]));
    for (const [instanceId, model] of [...storeModels]) {
      if (!wanted.has(instanceId)) {
        lotEntries.get(model.lotId)?.storeGroup.remove(model.group);
        storeModels.delete(instanceId);
      }
    }
    for (const inst of instances) {
      const def = storeDefById(inst.typeId);
      const entry = lotEntries.get(inst.lotId);
      if (!def || !entry) continue;
      let model = storeModels.get(inst.id);
      if (!model) {
        const group = createStoreModel(def);
        entry.storeGroup.add(group);
        model = {
          group, lotId: inst.lotId, typeId: inst.typeId,
          evolutionKit: null, evolutionSignature: null,
        };
        storeModels.set(inst.id, model);
      }
      // Kit de evolução visual (Prompt 06): marcos por nível + peças das
      // melhorias especiais. Troca na hora quando nível/especiais mudam.
      const signature = evolutionSignature(inst);
      if (model.evolutionSignature !== signature) {
        if (model.evolutionKit) model.group.remove(model.evolutionKit);
        model.evolutionKit = createEvolutionKit(def, inst.level ?? 1, inst.specialUpgrades ?? []);
        // Kit acompanha a escala visual do porte (Etapa 18).
        const kitScale = sizeOf(brandOf(def.id).size).visualScale;
        model.evolutionKit.scale.set(kitScale.x, kitScale.y, kitScale.z);
        model.group.add(model.evolutionKit);
        model.evolutionSignature = signature;
      }
      model.group.traverse((child) => {
        child.userData.storeId = inst.id;
        child.userData.lotId = inst.lotId;
      });
    }
    for (const entry of lotEntries.values()) {
      const occupant = instances.find((inst) => inst.lotId === entry.lot.id);
      entry.instanceId = occupant?.id ?? null;
      entry.emptyDecor.visible = !occupant;
      entry.baseFree.visible = !occupant;
      entry.baseOccupied.visible = Boolean(occupant);
      entry.selectionFrame.visible = Boolean(occupant) && occupant.id === selectedInstanceId;
    }
    rebuildMergedStores(instances);
    applyStoreLod();
  }

  // (reconstrói o LOD fundido ao fim de setStores via wrapper abaixo)

  function setSelectedStore(instanceId) {
    selectedInstanceId = instanceId;
    for (const entry of lotEntries.values()) {
      entry.selectionFrame.visible = entry.instanceId !== null && entry.instanceId === instanceId;
    }
  }

  /** Destaca os lotes livres enquanto o jogador posiciona uma loja. */
  function setBuildMode(active, freeLotIds = []) {
    const free = new Set(freeLotIds);
    for (const entry of lotEntries.values()) {
      entry.highlight.visible = active && free.has(entry.lot.id);
    }
  }

  /** Prévia fantasma da loja sobre um lote (verde = válido, vermelho = não). */
  function setPreview(def, lot, valid) {
    if (!preview || preview.typeId !== def.id) {
      clearPreview();
      const group = ghostify(createStoreModel(def));
      group.traverse((child) => { child.userData.preview = true; });
      world.add(group);
      preview = { group, typeId: def.id, lotId: null, valid: true };
    }
    preview.lotId = lot.id;
    preview.valid = valid;
    const floorY = (lot.floor ?? 0) * FLOOR_HEIGHT;
    preview.baseY = floorY + (valid ? 0.3 : 0.85);
    const back = -1.1;
    preview.group.position.set(
      lot.x + Math.sin(lot.rotationY ?? 0) * back,
      preview.baseY,
      lot.z + Math.cos(lot.rotationY ?? 0) * back,
    );
    preview.group.rotation.y = lot.rotationY ?? 0;
    setGhostValid(preview.group, valid);
    // Esconde a decoração de lote livre sob a prévia para ela ler limpa.
    for (const entry of lotEntries.values()) {
      entry.emptyDecor.visible = !entry.instanceId && entry.lot.id !== lot.id;
    }
  }

  function clearPreview() {
    if (!preview) return;
    for (const entry of lotEntries.values()) {
      entry.emptyDecor.visible = !entry.instanceId;
    }
    world.remove(preview.group);
    preview.group.traverse((obj) => {
      obj.geometry?.dispose?.();
      if (obj.isMesh) obj.material?.dispose?.();
    });
    preview = null;
  }

  /** Animação de melhoria: pop menor + confete (mesmo sistema da construção). */
  function animateUpgrade(instanceId) {
    animateBuild(instanceId, { fromScale: 0.88, confettiCount: 70 });
  }

  /** Confete discreto sobre uma área (construção, melhoria, expansão). */
  function spawnConfetti(cx, cz, { count = 90, spreadX = 7, spreadZ = 5, height = 5.5 } = {}) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const velocities = [];
    const palette = [0xe2603f, 0xf2b544, 0x2e7d7b, 0xf2a7bb, 0x7ec8e3].map((c) => new THREE.Color(c));
    for (let i = 0; i < count; i++) {
      positions.set([
        cx + (Math.random() - 0.5) * spreadX,
        height + Math.random() * 2,
        cz + (Math.random() - 0.5) * spreadZ,
      ], i * 3);
      const color = palette[i % palette.length];
      colors.set([color.r, color.g, color.b], i * 3);
      velocities.push({
        x: (Math.random() - 0.5) * 2.4,
        y: 1.5 + Math.random() * 2.5,
        z: (Math.random() - 0.5) * 2.4,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const confetti = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.34, vertexColors: true, transparent: true, opacity: 1, depthWrite: false,
    }));
    world.add(confetti);
    return { confetti, velocities };
  }

  /** Animação curta de surgimento + confete discreto ao construir/melhorar. */
  function animateBuild(instanceId, { fromScale = 0.55, confettiCount = 90 } = {}) {
    const model = storeModels.get(instanceId);
    if (!model) return;
    const entry = lotEntries.get(model.lotId);
    const { confetti, velocities } = spawnConfetti(entry.lot.x, entry.lot.z, { count: confettiCount, height: (entry.lot.floor ?? 0) * FLOOR_HEIGHT + 5.5 });
    model.group.scale.setScalar(fromScale);
    buildAnimations.push({ group: model.group, t: 0, confetti, velocities, fromScale });
  }

  /** Objetos tocáveis: lotes desbloqueados, lojas e setores bloqueados. */
  function pickables() {
    const objects = [...lotEntries.values()]
      .filter((e) => e.group.visible)
      .map((e) => e.hitMesh);
    for (const model of storeModels.values()) {
      if (lotEntries.get(model.lotId)?.group.visible) objects.push(model.group);
    }
    for (const entry of sectorEntries.values()) {
      if (!entry.unlocked) objects.push(entry.hitMesh);
    }
    // Áreas de estacionamento: tocar abre o painel de infraestrutura.
    objects.push(...parkingLayer.hitMeshes());
    objects.push(...mobilityLayer.hitMeshes());
    return objects;
  }

  // ── Setores de expansão (Prompt 07) ──────────────────────────────────────
  // Cada setor tem a versão bloqueada (mata + cerca + placa de custo) e a
  // desbloqueada (infraestrutura + lotes). setExpansions() alterna; a
  // compra anima a troca (mata/cerca afundam, setor surge com confete).
  const sectorEntries = new Map();
  EXPANSIONS.forEach((expansion, i) => {
    const sector = sectorById(expansion.id);
    const lockedGroup = createLockedSector(sector, 600 + i * 13);
    const unlockedGroup = createUnlockedSector(sector, 900 + i * 17);
    unlockedGroup.visible = false;
    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(sector.rect.w, 3, sector.rect.d),
      new THREE.MeshBasicMaterial({
        transparent: true, opacity: 0, depthWrite: false, colorWrite: false,
      }),
    );
    hitMesh.position.set(sector.rect.x, 1.5, sector.rect.z);
    hitMesh.userData.expansionId = sector.id;
    world.add(lockedGroup, unlockedGroup, hitMesh);
    sectorEntries.set(sector.id, {
      sector, lockedGroup, unlockedGroup, hitMesh, unlocked: false,
    });
  });

  // Parque central do fundo (entre os setores noroeste/nordeste): verde e
  // espaço de decoração reservado para sistemas futuros.
  const northPark = new THREE.Group();
  const parkSlab = pavedSlab(20, 20, { base: '#b9dc9e', joint: '#9ccb7e' });
  parkSlab.position.set(0, 0.04, -58);
  northPark.add(parkSlab);
  northPark.add(at(createTree(1201, 1.3, true), -6, 0, -63));
  northPark.add(at(createTree(1202, 1.15), 6.5, 0, -62));
  northPark.add(at(createTree(1203, 1.05), -7, 0, -52));
  northPark.add(at(createTree(1204, 1.2, true), 7, 0, -53));
  northPark.add(at(createBench(), -3.4, 0.1, -58, Math.PI / 2));
  northPark.add(at(createBench(), 3.4, 0.1, -58, -Math.PI / 2));
  northPark.add(at(createLamp(), 0, 0.1, -64));
  const pond = new THREE.Mesh(
    new THREE.CircleGeometry(2.6, 26),
    new THREE.MeshStandardMaterial({ color: 0x4db8d9, roughness: 0.15, transparent: true, opacity: 0.9 }),
  );
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(-5.5, 0.16, -57);
  northPark.add(pond);
  const parkPath = pavedSlab(3.2, 20, { base: '#e6d2ac' });
  parkPath.position.set(0, 0.08, -58);
  northPark.add(parkPath);
  const parkDecor = createDecorReserve();
  parkDecor.position.set(5.8, 0.1, -57);
  northPark.add(parkDecor);
  mergeStaticGroup(northPark);
  world.add(northPark);

  /** Sincroniza setores desbloqueados (e visibilidade dos lotes deles). */
  function setExpansions(unlockedIds = [], { animateId = null } = {}) {
    const unlocked = new Set(unlockedIds);
    unlockedSectorIds = unlocked;
    for (const entry of sectorEntries.values()) {
      const isUnlocked = unlocked.has(entry.sector.id);
      entry.unlocked = isUnlocked;
      if (animateId === entry.sector.id && isUnlocked) {
        // Animação de liberação: mata/cerca afundam com pop, o setor surge.
        entry.lockedGroup.visible = true;
        entry.unlockedGroup.visible = true;
        entry.unlockedGroup.scale.setScalar(0.96);
        const { confetti, velocities } = spawnConfetti(
          entry.sector.rect.x, entry.sector.rect.z,
          { count: 170, spreadX: entry.sector.rect.w * 0.8, spreadZ: entry.sector.rect.d * 0.8, height: 7 },
        );
        expansionAnimations.push({
          locked: entry.lockedGroup, unlocked: entry.unlockedGroup,
          t: 0, confetti, velocities,
        });
      } else {
        entry.lockedGroup.visible = !isUnlocked;
        entry.lockedGroup.scale.setScalar(1);
        entry.lockedGroup.position.y = 0;
        entry.unlockedGroup.visible = isUnlocked;
        entry.unlockedGroup.scale.setScalar(1);
      }
    }
    refreshLotVisibility();
    if (expansionPreview && unlocked.has(expansionPreview.sectorId)) {
      setExpansionPreview(null);
    }
  }

  /** Visibilidade dos lotes: térreo por setor; andar só o ativo desbloqueado. */
  function refreshLotVisibility() {
    for (const entry of lotEntries.values()) {
      const floor = entry.lot.floor ?? 0;
      entry.group.visible = floor === 0
        ? (entry.lot.sectorId === 'praca-inicial' || unlockedSectorIds.has(entry.lot.sectorId))
          // Sob a laje do andar ativo, lote do térreo central não renderiza.
          && !(activeFloor > 0 && Math.abs(entry.lot.x) <= 28
            && entry.lot.z >= -25 && entry.lot.z <= 20)
        : floor === activeFloor && floor <= floorsUnlocked;
    }
  }

  /** Arquitetura fechada/andares (Etapa 13): estágio, andares, melhorias. */
  function setArchitecture(scenario) {
    activeFloor = scenario.activeFloor ?? 0;
    floorsUnlocked = scenario.floorsUnlocked ?? 0;
    architectureLayer.setArchitecture(scenario);
    refreshLotVisibility();
  }

  /** Prévia pulsante da área de um setor bloqueado (null limpa). */
  function setExpansionPreview(sectorId) {
    if (expansionPreview) {
      world.remove(expansionPreview.frame, expansionPreview.slab);
      expansionPreview = null;
    }
    if (!sectorId) return;
    const sector = sectorById(sectorId);
    if (!sector || sectorEntries.get(sectorId)?.unlocked) return;
    const accent = new THREE.Color(sector.accent).getHex();
    const frame = createLotFrame(
      { x: sector.rect.x, z: sector.rect.z, w: sector.rect.w + 1.2, d: sector.rect.d + 1.2 },
      accent,
    );
    frame.visible = true;
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(sector.rect.w, 0.12, sector.rect.d),
      new THREE.MeshBasicMaterial({
        color: accent, transparent: true, opacity: 0.16, depthWrite: false,
      }),
    );
    slab.position.set(sector.rect.x, 0.32, sector.rect.z);
    world.add(frame, slab);
    expansionPreview = { sectorId, frame, slab };
  }

  // ── Entrada, calçada, rua e carros ───────────────────────────────────────
  const entrance = createEntrance();
  entrance.flags.forEach((flag) => { flag.userData.noMerge = true; });
  staticGroup.add(entrance.group);
  // Camada de evolução da entrada por estágio do shopping (Prompt 07).
  let entranceStageGroup = null;
  let entranceStageIndex = -1;
  function setMallStage(stageIndex) {
    if (stageIndex === entranceStageIndex) return;
    entranceStageIndex = stageIndex;
    if (entranceStageGroup) {
      entrance.group.remove(entranceStageGroup);
      entranceStageGroup = null;
    }
    if (stageIndex > 0) {
      entranceStageGroup = createEntranceStage(stageIndex);
      entrance.group.add(entranceStageGroup);
    }
  }
  const sidewalk = pavedSlab(64, 3.2, { base: '#ddd2ba', joint: '#c4b28d' });
  sidewalk.position.set(0, 0.07, 29.6);
  staticGroup.add(sidewalk);
  const road = box(118, 0.12, 6.4, 0x5a6068, { roughness: 1 }); // Etapa 12: rua longa p/ acesso/saída do estacionamento
  road.position.set(0, 0.06, 34.4);
  road.castShadow = false;
  staticGroup.add(road);
  for (let x = -56; x <= 56; x += 4) {
    if (Math.abs(x) < 4) continue; // faixa de pedestres no meio
    const dash = box(2, 0.04, 0.28, 0xf7e8b0);
    dash.position.set(x, 0.14, 34.4);
    dash.castShadow = false;
    staticGroup.add(dash);
  }
  for (let i = 0; i < 5; i++) {
    const stripe = box(0.9, 0.04, 5.6, 0xffffff);
    stripe.position.set(-2.6 + i * 1.3, 0.14, 34.4);
    stripe.castShadow = false;
    staticGroup.add(stripe);
  }
  // Carros ambientes da rua circulam na camada de veículos (Etapa 12),
  // separados dos veículos do estacionamento.
  // Árvores da calçada.
  for (const x of [-22, -9, 9, 22]) {
    staticGroup.add(at(createTree(700 + x, 1.05, x === 9), x, 0, 28.6));
  }

  // Tufos e pedras espalhados pelo gramado jogável (evitando caminhos/lotes
  // de forma aproximada pela lista de posições manuais).
  const scatter = [
    [-11, 18], [11, 19], [-13, -19], [13, -18], [-24, 19], [24, 18], [-24, -20],
    [24, -20], [-11, -22], [11, -22], [-7, 23], [7.5, 23.5],
  ];
  scatter.forEach(([x, z], i) => {
    staticGroup.add(at(createGrassTuft(800 + i), x, 0, z));
    if (i % 3 === 0) staticGroup.add(at(createRock(850 + i, 0.8), x + 1, 0, z + 0.6));
    if (i % 4 === 0) staticGroup.add(at(createBush(870 + i, 0.95), x - 1.1, 0, z - 0.5));
  });



  // Paisagismo base reforçado (Etapa 11): manchas de gramado com tons
  // variados, pinheiros de silhueta diferente nos cantos e canteiros junto
  // à entrada — sem refazer o mapa e fundido com o cenário estático.
  const grassPatches = [
    [-13, 18.5, 3.4, 0x86cf6e], [13, 18.5, 3.1, 0x6fb657], [-13, -19.5, 3.2, 0x8fd67a],
    [13, -19.5, 3.4, 0x86cf6e], [-21, 21, 2.6, 0x6fb657], [21, 21, 2.6, 0x8fd67a],
    [-21, -22, 2.8, 0x86cf6e], [21, -22, 2.8, 0x6fb657], [0, -22.5, 3.6, 0x86cf6e],
  ];
  for (const [x, z, r, tone] of grassPatches) {
    const patch = new THREE.Mesh(
      new THREE.CircleGeometry(r, 22),
      new THREE.MeshStandardMaterial({ color: tone, roughness: 1 }),
    );
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(x, 0.025, z);
    patch.receiveShadow = true;
    staticGroup.add(patch);
  }
  for (const [x, z, seedValue] of [[-25.2, -22.5, 1501], [25.2, -22.5, 1502], [-25.2, 22.5, 1503], [25.2, 22.5, 1504]]) {
    staticGroup.add(at(createPine(seedValue, 1.15), x, 0, z));
  }
  for (const side of [-1, 1]) {
    staticGroup.add(at(createFlowerBed(3.4, 1.4, 1510 + side), side * 9.5, 0, 26.2));
    staticGroup.add(at(createBush(1520 + side, 1.05), side * 12.2, 0, 25.8));
  }

  // Fusão do cenário estático inicial + fonte (exceto partes animadas).
  mergeStaticGroup(staticGroup);
  mergeStaticGroup(fountain.group);

  // ── Decorações do jogador (Etapa 11) ────────────────────────────────────
  // Camada própria: modelos posicionados pelo jogador, fundidos por
  // material a cada mudança (poucos draw calls mesmo com o limite de 80).
  // Partes animadas (água, estrela, balanço, bandeirolas) ficam fora da
  // fusão e são animadas no update().
  const decorationsGroup = new THREE.Group();
  world.add(decorationsGroup);
  let animatedDecorParts = [];
  let placedDecorationIds = [];
  let decorationPreview = null; // { group, frame, typeId, x, z, rotation, valid }
  let decorationSelectionFrame = null;

  function footprintFrame(def, color) {
    const frame = createLotFrame(
      { x: 0, z: 0, w: def.footprint.w + 1.1, d: def.footprint.d + 1.1 }, color,
    );
    frame.visible = true;
    return frame;
  }

  function setDecorations(list = []) {
    while (decorationsGroup.children.length) {
      const child = decorationsGroup.children.pop();
      decorationsGroup.remove(child);
      child.traverse((obj) => { obj.geometry?.dispose?.(); });
    }
    animatedDecorParts = [];
    placedDecorationIds = list.map((d) => d.id);
    for (const placed of list) {
      const seed = Number(String(placed.id).replace('decor-', '')) || 1;
      const model = createDecorationModel(placed.typeId, seed);
      model.position.set(placed.x, placed.baseY ?? 0.02, placed.z);
      model.rotation.y = ((placed.rotation ?? 0) * Math.PI) / 180;
      model.traverse((child) => {
        if (child.userData.animated) {
          animatedDecorParts.push({
            obj: child, kind: child.userData.animated,
            baseRotationZ: child.rotation.z, baseRotationX: child.rotation.x,
            phase: seed * 1.37,
          });
        }
      });
      decorationsGroup.add(model);
    }
    if (list.length) mergeStaticGroup(decorationsGroup);
  }

  /** Prévia fantasma de decoração (verde = válido, vermelho = inválido). */
  function setDecorationPreview(def, x, z, rotation, valid, baseY = 0.02) {
    if (!decorationPreview || decorationPreview.typeId !== def.id) {
      clearDecorationPreview();
      const group = ghostify(createDecorationModel(def, 7));
      const frame = footprintFrame(def, 0x3f9142);
      const holder = new THREE.Group();
      holder.add(group, frame);
      world.add(holder);
      decorationPreview = {
        holder, group, frame, typeId: def.id, x, z, rotation, valid,
      };
    }
    decorationPreview.x = x;
    decorationPreview.z = z;
    decorationPreview.rotation = rotation;
    decorationPreview.valid = valid;
    decorationPreview.baseY = baseY;
    decorationPreview.holder.position.set(x, baseY + 0.06, z);
    decorationPreview.holder.rotation.y = (rotation * Math.PI) / 180;
    decorationPreview.frame.userData.material.color.setHex(valid ? 0x3f9142 : 0xd63c2a);
    setGhostValid(decorationPreview.group, valid);
  }

  function clearDecorationPreview() {
    if (!decorationPreview) return;
    world.remove(decorationPreview.holder);
    decorationPreview.holder.traverse((obj) => {
      obj.geometry?.dispose?.();
      if (obj.isMesh) obj.material?.dispose?.();
    });
    decorationPreview = null;
  }

  /** Moldura de seleção sobre uma decoração colocada (null limpa). */
  function setDecorationSelection(placed, def) {
    if (decorationSelectionFrame) {
      world.remove(decorationSelectionFrame);
      decorationSelectionFrame = null;
    }
    if (!placed || !def) return;
    decorationSelectionFrame = footprintFrame(def, 0xe2603f);
    decorationSelectionFrame.position.set(placed.x, (placed.baseY ?? 0.02) + 0.1, placed.z);
    decorationSelectionFrame.rotation.y = ((placed.rotation ?? 0) * Math.PI) / 180;
    world.add(decorationSelectionFrame);
  }

  /** Confete discreto ao colocar uma decoração. */
  function animateDecoration(placed) {
    if (!placed) return;
    const { confetti, velocities } = spawnConfetti(placed.x, placed.z, {
      count: 55, spreadX: 3.4, spreadZ: 3.4, height: (placed.baseY ?? 0) + 3.2,
    });
    buildAnimations.push({
      group: new THREE.Group(), t: 0, confetti, velocities, fromScale: 1,
    });
  }

  return {
    group: world,
    setStores,
    setInventoryDisplay,
    inventoryDisplayState: () => ({
      displays: inventoryDisplays.size,
      visible: [...inventoryDisplays.values()].filter((e) => e.group.visible).length,
    }),
    setPerformanceProfile(far = false) {
      farLod = Boolean(far);
      applyStoreLod();
      parkingLayer.vehicles.setPerformanceProfile(farLod);
      mobilityLayer.setPerformanceProfile(farLod);
    },
    get farLod() { return farLod; },
    performanceState() {
      let mergedMeshes = 0;
      mergedStores?.traverse((child) => { if (child.isMesh) mergedMeshes += 1; });
      return { farLod, mergedStoreMeshes: mergedMeshes };
    },
    setSelectedStore,
    setBuildMode,
    setPreview,
    clearPreview,
    animateBuild,
    animateUpgrade,
    pickables,
    setExpansions,
    setExpansionPreview,
    setDecorations,
    setDecorationPreview,
    clearDecorationPreview,
    setDecorationSelection,
    animateDecoration,
    get decorationPreviewState() {
      return decorationPreview ? {
        typeId: decorationPreview.typeId, x: decorationPreview.x,
        z: decorationPreview.z, rotation: decorationPreview.rotation,
        valid: decorationPreview.valid,
      } : null;
    },
    decorationState() {
      let meshes = 0;
      decorationsGroup.traverse((child) => { if (child.isMesh) meshes += 1; });
      return {
        count: placedDecorationIds.length,
        ids: [...placedDecorationIds],
        meshes,
        animatedParts: animatedDecorParts.length,
        preview: this.decorationPreviewState,
      };
    },
    setMallStage,
    /** Decorações de conquista resgatadas (Prompt 08): mostra/esconde no mapa. */
    setMissionDecorations(ids = []) {
      missionTrophy.group.visible = ids.includes('trofeu-complexo');
    },
    missionDecorationsState() {
      return { 'trofeu-complexo': missionTrophy.group.visible };
    },
    /** Decorações de reputação desbloqueadas (Prompt 09): mostra no mapa. */
    setReputationDecorations(ids = []) {
      for (const [id, group] of reputationDecor.groups) {
        group.visible = ids.includes(id);
      }
    },
    reputationDecorationsState() {
      const out = {};
      for (const [id, group] of reputationDecor.groups) out[id] = group.visible;
      return out;
    },
    /** Celebração discreta ao desbloquear uma decoração de reputação. */
    animateReputationDecoration(id) {
      const group = reputationDecor.groups.get(id);
      if (!group) return;
      const centers = {
        'bandeiras-da-praca': [0, 0], 'iluminacao-festiva': [0, 0],
        'fonte-dourada': [0, 0], 'arco-festivo': [0, 24.5],
        'monumento-estrela': [-8.4, 3.4],
      };
      const [cx, cz] = centers[id] ?? [0, 0];
      const { confetti, velocities } = spawnConfetti(cx, cz, { count: 110 });
      group.scale.setScalar(0.72);
      buildAnimations.push({ group, t: 0, confetti, velocities, fromScale: 0.72 });
    },
    /** Estado visual dos setores (verificação automatizada). */
    sectorState() {
      const out = {};
      for (const entry of sectorEntries.values()) {
        out[entry.sector.id] = {
          unlocked: entry.unlocked,
          lockedVisible: entry.lockedGroup.visible,
          unlockedVisible: entry.unlockedGroup.visible,
          lotsVisible: lotsOfSector(entry.sector.id)
            .filter((lot) => lotEntries.get(lot.id)?.group.visible).length,
        };
      }
      return out;
    },
    get expansionPreviewId() { return expansionPreview?.sectorId ?? null; },
    get mallStageIndex() { return entranceStageIndex; },
    /** Estado visual de evolução por loja (verificação automatizada). */
    evolutionState() {
      const out = {};
      for (const [instanceId, model] of storeModels) {
        let meshes = 0;
        model.evolutionKit?.traverse((child) => { if (child.isMesh) meshes += 1; });
        out[instanceId] = { signature: model.evolutionSignature, kitMeshes: meshes };
      }
      return out;
    },
    get previewState() {
      return preview ? { typeId: preview.typeId, lotId: preview.lotId, valid: preview.valid } : null;
    },
    setArchitecture,
    architectureState: () => architectureLayer.state(),
    setElevatorFloor: (floor) => architectureLayer.setElevatorFloor(floor),
    get elevatorY() { return architectureLayer.elevatorY; },
    get activeFloor() { return activeFloor; },
    setParking: (scenario) => parkingLayer.setParking(scenario),
    setParkingOccupancy: (status) => parkingLayer.setOccupancy(status),
    parkingState: () => parkingLayer.state(),
    parkingVehicles: parkingLayer.vehicles,
    setMobility: (scenario) => mobilityLayer.setScenario(scenario),
    mobilityState: () => mobilityLayer.state(),
    update(t, dt, elevatorSpeed = 1) {
      parkingLayer.update(t, dt);
      mobilityLayer.update(t, dt);
      architectureLayer.update(t, dt, elevatorSpeed);
      fountain.update(t);
      if (missionTrophy.group.visible) {
        missionTrophy.cup.rotation.y = t * 0.7;
        missionTrophy.cup.position.y = 1.71 + Math.sin(t * 2) * 0.05;
      }
      for (const cloud of clouds) {
        cloud.position.x += cloud.userData.speed * dt;
        if (cloud.position.x > 135) cloud.position.x = -135;
      }
      entrance.flags.forEach((flag, i) => {
        flag.rotation.y = Math.sin(t * 2.2 + i * 1.7) * 0.22;
      });
      // Bandeiras da praça (reputação Local) tremulando.
      if (reputationDecor.groups.get('bandeiras-da-praca').visible) {
        reputationDecor.flags.forEach((flag, i) => {
          flag.rotation.y = Math.sin(t * 2.6 + i * 1.3) * 0.28;
        });
      }
      // Estrela do monumento (Referência comercial) girando devagar.
      if (reputationDecor.groups.get('monumento-estrela').visible) {
        reputationDecor.monumentStar.rotation.y = t * 0.6;
        reputationDecor.monumentStar.position.y = 4.35 + Math.sin(t * 1.8) * 0.08;
      }
      // Moldura da loja selecionada pulsando.
      for (const entry of lotEntries.values()) {
        if (entry.selectionFrame.visible) {
          const pulse = 1 + Math.sin(t * 4) * 0.012;
          entry.selectionFrame.scale.set(pulse, 1, pulse);
          entry.selectionFrame.userData.material.opacity = 0.78 + Math.sin(t * 4) * 0.2;
        }
        if (entry.highlight.visible) {
          const isPreviewLot = preview?.lotId === entry.lot.id;
          entry.highlight.userData.material.opacity = isPreviewLot
            ? 0.95
            : 0.55 + Math.sin(t * 3.2) * 0.3;
          const pulse = 1 + Math.sin(t * 3.2) * 0.008;
          entry.highlight.scale.set(pulse, 1, pulse);
        }
      }
      // Estrela luminosa das lojas nível 10 girando devagar.
      for (const model of storeModels.values()) {
        const spinner = model.evolutionKit?.userData.spin;
        if (spinner) spinner.rotation.y = t * 0.9;
      }
      // Decorações do jogador: água pulsando, estrela girando, balanço e
      // bandeirolas balançando (barato, sem simulação).
      for (const part of animatedDecorParts) {
        if (part.kind === 'water') {
          const pulse = 1 + Math.sin(t * 2.4 + part.phase) * 0.03;
          part.obj.scale.set(pulse, 1, pulse);
        } else if (part.kind === 'spin') {
          part.obj.rotation.y = t * 0.7 + part.phase;
        } else if (part.kind === 'spin-slow') {
          part.obj.rotation.y = t * 0.35 + part.phase;
          part.obj.rotation.x = Math.sin(t * 0.5 + part.phase) * 0.18;
        } else if (part.kind === 'sway') {
          part.obj.rotation.z = part.baseRotationZ + Math.sin(t * 1.7 + part.phase) * 0.03;
        } else if (part.kind === 'swing') {
          part.obj.rotation.x = part.baseRotationX + Math.sin(t * 1.5 + part.phase) * 0.09;
        }
      }
      if (decorationPreview) {
        decorationPreview.holder.position.y = (decorationPreview.baseY ?? 0.02)
          + 0.06 + Math.sin(t * 2.6) * 0.05;
        decorationPreview.frame.userData.material.opacity = 0.8 + Math.sin(t * 4) * 0.2;
      }
      if (decorationSelectionFrame) {
        decorationSelectionFrame.userData.material.opacity = 0.78 + Math.sin(t * 4) * 0.2;
      }
      // Prévia fantasma flutuando de leve sobre o lote.
      if (preview) {
        preview.group.position.y = (preview.baseY ?? 0.3) + Math.sin(t * 2.6) * 0.07;
      }
      // Prévia de expansão pulsando sobre a área bloqueada.
      if (expansionPreview) {
        const pulse = 1 + Math.sin(t * 3.6) * 0.01;
        expansionPreview.frame.scale.set(pulse, 1, pulse);
        expansionPreview.frame.userData.material.opacity = 0.75 + Math.sin(t * 3.6) * 0.25;
        expansionPreview.slab.material.opacity = 0.12 + (Math.sin(t * 3.6) + 1) * 0.06;
      }
      // Animação de liberação de setor: mata afunda, setor surge, confete.
      for (let i = expansionAnimations.length - 1; i >= 0; i--) {
        const anim = expansionAnimations[i];
        anim.t += dt;
        const p = Math.min(1, anim.t / 1.15);
        const eased = 1 - (1 - p) ** 3;
        anim.locked.scale.set(1, Math.max(0.001, 1 - eased), 1);
        anim.locked.position.y = -eased * 0.4;
        const pop = 0.96 + eased * 0.04 + Math.sin(p * Math.PI) * 0.012;
        anim.unlocked.scale.setScalar(pop);
        const pos = anim.confetti.geometry.attributes.position;
        for (let j = 0; j < anim.velocities.length; j++) {
          const v = anim.velocities[j];
          v.y -= 6.5 * dt;
          pos.setXYZ(j, pos.getX(j) + v.x * dt, Math.max(0.25, pos.getY(j) + v.y * dt), pos.getZ(j) + v.z * dt);
        }
        pos.needsUpdate = true;
        anim.confetti.material.opacity = Math.max(0, 1 - anim.t / 1.9);
        if (anim.t > 1.95) {
          anim.locked.visible = false;
          anim.locked.scale.setScalar(1);
          anim.locked.position.y = 0;
          anim.unlocked.scale.setScalar(1);
          world.remove(anim.confetti);
          anim.confetti.geometry.dispose();
          anim.confetti.material.dispose();
          expansionAnimations.splice(i, 1);
        }
      }
      // Animação de construção: pop elástico + confete caindo.
      for (let i = buildAnimations.length - 1; i >= 0; i--) {
        const anim = buildAnimations[i];
        anim.t += dt;
        const p = Math.min(1, anim.t / 0.65);
        const elastic = 1 + Math.sin(p * Math.PI * 1.6) * (1 - p) * 0.16;
        anim.group.scale.setScalar(((anim.fromScale ?? 0.55) + (1 - (anim.fromScale ?? 0.55)) * p) * elastic);
        const pos = anim.confetti.geometry.attributes.position;
        for (let j = 0; j < anim.velocities.length; j++) {
          const v = anim.velocities[j];
          v.y -= 6.5 * dt;
          pos.setXYZ(j, pos.getX(j) + v.x * dt, Math.max(0.25, pos.getY(j) + v.y * dt), pos.getZ(j) + v.z * dt);
        }
        pos.needsUpdate = true;
        anim.confetti.material.opacity = Math.max(0, 1 - anim.t / 1.5);
        if (anim.t > 1.55) {
          anim.group.scale.setScalar(1);
          world.remove(anim.confetti);
          anim.confetti.geometry.dispose();
          anim.confetti.material.dispose();
          buildAnimations.splice(i, 1);
        }
      }
    },
  };
}
