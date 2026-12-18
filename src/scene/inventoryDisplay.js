// ─────────────────────────────────────────────────────────────────────────────
// Exposição visual do estoque (Etapa 20): prateleira/vitrine/arara/balcão/
// geladeira/freezer/display/manequim na frente da loja, com a quantidade de
// produtos expostos acompanhando o estoque real — prateleira vazia é
// visível de longe. Cada exposição é fundida por material (mergeStatic),
// reconstruída só quando o nível de enchimento muda de faixa, e some no
// LOD distante (visão geral não paga draw calls por produto).
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { PALETTE, box, cylinder, mat, sphere } from './materials.js';
import { mergeStaticGroup } from './mergeStatic.js';

const CATEGORY_COLORS = {
  alimentacao: [0xe2603f, 0xf2b544, 0x7cc464, 0xfff3df],
  moda: [0x7a5fb0, 0xc94f7c, 0x3a9ad9, 0xf6c390],
  tecnologia: [0x2fb7c9, 0x123a5c, 0xf2f2f2, 0x7a3fd1],
  beleza: [0xd96c9e, 0xb76a8a, 0xfff3df, 0x2e7d7b],
  lazer: [0xff5d8f, 0xf2b544, 0x3a9ad9, 0x7cc464],
  servicos: [0xc9a227, 0x2e7d7b, 0xfff3df, 0x3a9ad9],
  casa: [0x2e7d4f, 0xe2603f, 0xf2b544, 0xc47a3a],
  saude: [0x2e9e6b, 0xffffff, 0x9fd8e8, 0xd96c9e],
};

const at = (obj, x, y, z) => { obj.position.set(x, y, z); return obj; };

/**
 * Grupo de exposição de uma loja. `fillRatio` 0–1 decide quantos produtos
 * aparecem (0 = prateleira vazia visível). Posição local: frente da loja,
 * à esquerda da porta, sobre o terraço.
 */
export function createInventoryDisplay({ display, category, fillRatio, displayLevel = 0 }) {
  const group = new THREE.Group();
  const colors = CATEGORY_COLORS[category] ?? CATEGORY_COLORS.casa;
  const count = Math.round(Math.min(1, Math.max(0, fillRatio)) * 12);
  const wood = PALETTE.woodDark;
  const frame = display === 'geladeira' || display === 'freezer' ? 0xdfe9ec
    : display === 'vitrine' || display === 'display' ? PALETTE.tealDark
      : wood;

  const productBox = (i, x, y, z, w = 0.42, h = 0.52) => {
    const item = box(w, h, 0.34, colors[i % colors.length]);
    item.position.set(x, y, z);
    group.add(item);
    const label = box(w * 0.62, h * 0.34, 0.02, PALETTE.cream);
    label.position.set(x, y + 0.04, z + 0.18);
    group.add(label);
  };

  if (display === 'arara' || display === 'manequim') {
    // Arara: barra horizontal com peças penduradas coloridas.
    group.add(at(cylinder(0.05, 0.05, 2.1, frame, 8), -1.35, 1.05, 0));
    group.add(at(cylinder(0.05, 0.05, 2.1, frame, 8), 1.35, 1.05, 0));
    const bar = cylinder(0.045, 0.045, 2.8, PALETTE.gold, 8);
    bar.rotation.z = Math.PI / 2;
    group.add(at(bar, 0, 2.08, 0));
    group.add(at(box(3, 0.12, 0.7, wood), 0, 0.08, 0));
    for (let i = 0; i < count; i += 1) {
      const x = -1.2 + (i % 6) * 0.48;
      const row = Math.floor(i / 6);
      const garment = box(0.4, 0.95 - row * 0.18, 0.1, colors[i % colors.length]);
      garment.position.set(x, 1.55 - row * 0.55, row * 0.16 - 0.08);
      group.add(garment);
    }
    if (display === 'manequim') {
      for (const side of [-1, 1]) {
        const x = side * 1.85;
        group.add(at(cylinder(0.16, 0.2, 0.1, frame, 10), x, 0.05, 0.25));
        group.add(at(cylinder(0.045, 0.045, 0.85, frame, 8), x, 0.5, 0.25));
        const torso = sphere(0.34, count > 0 ? colors[side > 0 ? 1 : 0] : 0xd8cfc0);
        torso.scale.set(1, 1.45, 0.72);
        group.add(at(torso, x, 1.35, 0.25));
        group.add(at(sphere(0.17, 0xe8c39a), x, 2.02, 0.25));
      }
    }
  } else if (display === 'balcao') {
    // Balcão de atendimento com vitrine de produtos em cima.
    group.add(at(box(3.1, 1.05, 0.95, wood), 0, 0.53, 0));
    group.add(at(box(3.3, 0.12, 1.1, PALETTE.cream), 0, 1.12, 0));
    group.add(at(box(3.1, 0.55, 0.06, PALETTE.glass), 0, 1.48, 0.42));
    for (let i = 0; i < count; i += 1) {
      productBox(i, -1.25 + (i % 6) * 0.5, 1.42 + Math.floor(i / 6) * 0.34, 0.12, 0.38, 0.34);
    }
  } else if (display === 'freezer') {
    // Freezer horizontal com tampa de vidro e potes coloridos dentro.
    group.add(at(box(3.1, 0.95, 1.15, frame), 0, 0.48, 0));
    group.add(at(box(3.2, 0.1, 1.25, PALETTE.teal), 0, 1.0, 0));
    for (let i = 0; i < count; i += 1) {
      const tub = cylinder(0.19, 0.16, 0.3, colors[i % colors.length], 10);
      tub.position.set(-1.25 + (i % 6) * 0.5, 1.2, Math.floor(i / 6) * 0.42 - 0.21);
      group.add(tub);
    }
  } else if (display === 'geladeira') {
    // Geladeira expositora alta com prateleiras atrás do vidro.
    group.add(at(box(2.2, 2.5, 0.85, frame), 0, 1.25, -0.1));
    group.add(at(box(1.9, 2.1, 0.06, PALETTE.glass), 0, 1.3, 0.36));
    group.add(at(box(2.3, 0.34, 0.9, PALETTE.teal), 0, 2.66, -0.1));
    for (let shelf = 0; shelf < 3; shelf += 1) {
      group.add(at(box(1.85, 0.06, 0.55, PALETTE.white), 0, 0.55 + shelf * 0.68, 0.05));
    }
    for (let i = 0; i < count; i += 1) {
      productBox(i, -0.72 + (i % 4) * 0.48, 0.86 + Math.floor(i / 4) * 0.68, 0.08, 0.36, 0.5);
    }
  } else {
    // Prateleira / vitrine / expositor / display: estante de 3 níveis.
    for (const side of [-1, 1]) {
      group.add(at(box(0.12, 2.3, 0.72, frame), side * 1.5, 1.15, 0));
    }
    group.add(at(box(3.15, 0.14, 0.8, frame), 0, 2.36, 0));
    group.add(at(box(3.15, 0.5, 0.06, frame), 0, 2.05, -0.34));
    for (let shelf = 0; shelf < 3; shelf += 1) {
      group.add(at(box(3, 0.09, 0.7, display === 'display' ? PALETTE.tealDark : wood),
        0, 0.32 + shelf * 0.66, 0));
    }
    if (display === 'vitrine' || display === 'display') {
      group.add(at(box(3.05, 1.95, 0.05, PALETTE.glass), 0, 1.32, 0.38));
    }
    for (let i = 0; i < count; i += 1) {
      productBox(i, -1.22 + (i % 4) * 0.82, 0.66 + Math.floor(i / 4) * 0.66, 0.02, 0.58, 0.56);
    }
  }

  // Placa de esgotado: faixa vermelha quando a prateleira está vazia.
  if (count === 0) {
    const sign = box(1.7, 0.42, 0.06, 0xc93b22);
    sign.position.set(0, 1.55, 0.52);
    sign.rotation.z = -0.06;
    group.add(sign);
    const stripe = box(1.5, 0.12, 0.02, PALETTE.cream);
    stripe.position.set(0, 1.55, 0.56);
    stripe.rotation.z = -0.06;
    group.add(stripe);
  }
  // Exposição melhorada: marquise dourada sobre o expositor.
  if (displayLevel > 0) {
    group.add(at(box(3.4, 0.12, 1.05, PALETTE.gold), 0, 2.62, 0.08));
    for (const side of [-1, 1]) {
      group.add(at(cylinder(0.04, 0.04, 0.3, PALETTE.gold, 8), side * 1.55, 2.45, 0.08));
    }
  }

  group.traverse((obj) => { obj.castShadow = false; });
  mergeStaticGroup(group);
  group.position.set(-2.35, 0.14, 7.35);
  group.scale.setScalar(1.28);
  group.name = `inventory-display:${display}`;
  return group;
}

/** Faixa de enchimento (0–12) para reconstruir só quando muda de verdade. */
export const displayFillBucket = (fillRatio) =>
  Math.round(Math.min(1, Math.max(0, fillRatio)) * 12);
