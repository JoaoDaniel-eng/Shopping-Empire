// ─────────────────────────────────────────────────────────────────────────────
// Decoração sazonal 3D (Etapa 26): a praça se transforma de verdade a cada
// data comemorativa organizada — árvore de Natal gigante com Papai Noel,
// abóboras de Halloween, ovos e coelho da Páscoa, bandeirinhas e fogueira
// junina, banners e confete de Carnaval e equivalentes perceptíveis nas
// demais datas. Tudo modelado (não é banner nem imagem) ao redor da fonte,
// no caminho da entrada e no arco de boas-vindas, sem bloquear lotes nem
// rotas de visitantes.
//
// Desempenho (Joao perguntou de FPS): a camada só reconstrói quando o tema/
// nível/cosmético muda (assinatura), funde a geometria estática por
// material (dezenas de peças viram ~15 draw calls), partículas têm teto
// (220 pontos, 1 draw call) e qualidade baixa reduz partículas. O
// cosmético permanente equipado fica na praça o ano todo.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { at, box, cone, cylinder, mat, roundedBox, signMaterial, sphere } from './materials.js';
import { mergeStaticGroup } from './mergeStatic.js';
import { SEASONAL_EVENTS } from '../data/seasonalConfig.js';

const glow = (color) => mat(color, { emissive: color, emissiveIntensity: 0.85, roughness: 0.4 });

function arch(group, colorA, colorB, label, scale = 1) {
  const g = new THREE.Group();
  for (const side of [-1, 1]) {
    g.add(at(cylinder(0.32, 0.4, 6.4, colorA, 10), side * 4.6, 3.2, 0));
    g.add(at(sphere(0.55, colorB), side * 4.6, 6.7, 0));
    g.add(at(cylinder(0.55, 0.7, 0.5, colorB, 10), side * 4.6, 0.25, 0));
  }
  g.add(at(roundedBox(10.4, 1.15, 0.55, colorA, 0.3), 0, 6.35, 0));
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(8.6, 0.95, 0.12),
    signMaterial({ title: label, bg: '#fff3df', fg: '#4a3428' }),
  );
  sign.position.set(0, 6.35, 0.34);
  sign.castShadow = true;
  g.add(sign);
  for (let i = 0; i < 9; i++) {
    g.add(at(sphere(0.17, i % 2 ? colorB : 0xffffff, { material: glow(i % 2 ? colorB : 0xffe9a8) }),
      -4 + i, 5.62, 0.3));
  }
  g.scale.setScalar(scale);
  g.position.set(0, 0.12, 23.5);
  group.add(g);
  return g;
}

/** Cordão de bandeirinhas/luzes entre dois postes (catenária aproximada). */
function bunting(group, x1, z1, x2, z2, colors, flags = true) {
  const g = new THREE.Group();
  const top = 4.6;
  for (const [x, z] of [[x1, z1], [x2, z2]]) {
    g.add(at(cylinder(0.09, 0.12, top, 0x77502f, 8), x, top / 2, z));
    g.add(at(sphere(0.16, colors[0]), x, top + 0.1, z));
  }
  const steps = 11;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const z = z1 + (z2 - z1) * t;
    const y = top - Math.sin(t * Math.PI) * 0.85;
    const color = colors[i % colors.length];
    if (flags) {
      const flag = cone(0.34, 0.62, color, 4);
      flag.rotation.x = Math.PI;
      flag.scale.z = 0.18;
      g.add(at(flag, x, y - 0.3, z));
    } else {
      g.add(at(sphere(0.15, color, { material: glow(color) }), x, y - 0.12, z));
    }
  }
  group.add(g);
}

function stall(group, x, z, ry, awningA, awningB, counter = 0x9a6a44) {
  const g = new THREE.Group();
  g.add(at(roundedBox(3.2, 1.15, 1.5, counter, 0.12), 0, 0.58, 0));
  for (const sx of [-1.45, 1.45]) {
    g.add(at(cylinder(0.08, 0.08, 2.7, 0x77502f, 8), sx, 1.35, -0.6));
    g.add(at(cylinder(0.08, 0.08, 2.7, 0x77502f, 8), sx, 1.35, 0.6));
  }
  for (let i = 0; i < 6; i++) {
    const stripe = box(0.58, 0.12, 2.1, i % 2 ? awningA : awningB);
    stripe.rotation.x = -0.32;
    g.add(at(stripe, -1.45 + i * 0.58, 2.85, 0));
  }
  for (let i = 0; i < 5; i++) {
    g.add(at(sphere(0.24, [awningA, awningB, 0xf2b544][i % 3]), -1.1 + i * 0.55, 1.32, 0.25));
  }
  g.position.set(x, 0.12, z);
  g.rotation.y = ry;
  group.add(g);
}

function pineTree(group, x, z, scale = 1, snow = false, ornaments = null) {
  const g = new THREE.Group();
  g.add(at(cylinder(0.22, 0.3, 0.9, 0x77502f, 8), 0, 0.45, 0));
  const greens = [0x2e7d4f, 0x35945e, 0x2e7d4f];
  for (let i = 0; i < 3; i++) {
    g.add(at(cone(1.65 - i * 0.42, 2.1, snow && i === 2 ? 0xeaf6ff : greens[i], 12),
      0, 1.7 + i * 1.25, 0));
  }
  if (ornaments) {
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4;
      const r = 1.25 - (i % 3) * 0.32;
      g.add(at(sphere(0.15, ornaments[i % ornaments.length],
        { material: glow(ornaments[i % ornaments.length]) }),
      Math.cos(a) * r, 1.5 + (i % 5) * 0.62, Math.sin(a) * r));
    }
    g.add(at(sphere(0.3, 0xf2b544, { material: glow(0xf2b544) }), 0, 4.85, 0));
  }
  g.scale.setScalar(scale);
  g.position.set(x, 0.12, z);
  group.add(g);
}

function gift(group, x, z, scale, color, ribbon) {
  const g = new THREE.Group();
  g.add(at(roundedBox(1, 0.85, 1, color, 0.1), 0, 0.43, 0));
  g.add(at(box(1.04, 0.2, 0.24, ribbon), 0, 0.9, 0));
  g.add(at(box(0.24, 0.2, 1.04, ribbon), 0, 0.9, 0));
  g.add(at(sphere(0.17, ribbon), 0, 1.05, 0));
  g.scale.setScalar(scale);
  g.position.set(x, 0.12, z);
  g.rotation.y = x * 0.7;
  group.add(g);
}

function pumpkin(group, x, z, scale = 1) {
  const g = new THREE.Group();
  const body = sphere(0.85, 0xe67e22, { widthSeg: 12, heightSeg: 9 });
  body.scale.y = 0.82;
  g.add(at(body, 0, 0.68, 0));
  g.add(at(cylinder(0.1, 0.16, 0.45, 0x4c9440, 7), 0, 1.42, 0));
  for (const side of [-1, 1]) {
    const eye = box(0.2, 0.24, 0.08, 0x2b1a12, { material: glow(0xffb347) });
    eye.rotation.z = side * 0.5;
    g.add(at(eye, side * 0.3, 0.85, 0.78));
  }
  g.add(at(box(0.62, 0.14, 0.08, 0x2b1a12, { material: glow(0xffb347) }), 0, 0.45, 0.8));
  g.scale.setScalar(scale);
  g.position.set(x, 0.12, z);
  group.add(g);
}

function egg(group, x, z, scale, color, stripe) {
  const g = new THREE.Group();
  const body = sphere(0.72, color, { widthSeg: 12, heightSeg: 10 });
  body.scale.y = 1.28;
  g.add(at(body, 0, 0.92, 0));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.1, 8, 20), mat(stripe));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.92;
  band.castShadow = true;
  g.add(band);
  g.add(at(cylinder(0.55, 0.7, 0.28, 0x7cc464, 12), 0, 0.14, 0));
  g.scale.setScalar(scale);
  g.position.set(x, 0.12, z);
  group.add(g);
}

function flowerBed(group, x, z, colors, scale = 1) {
  const g = new THREE.Group();
  g.add(at(cylinder(1.25, 1.4, 0.42, 0x5da84e, 14), 0, 0.21, 0));
  for (let i = 0; i < 12; i++) {
    const a = i * 2.2;
    const r = 0.45 + (i % 3) * 0.32;
    g.add(at(sphere(0.2, colors[i % colors.length]),
      Math.cos(a) * r, 0.55, Math.sin(a) * r));
    g.add(at(sphere(0.09, 0xfff3df), Math.cos(a) * r, 0.72, Math.sin(a) * r));
  }
  g.scale.setScalar(scale);
  g.position.set(x, 0.12, z);
  group.add(g);
}

function balloons(group, x, z, colors, count = 5) {
  const g = new THREE.Group();
  g.add(at(cylinder(0.28, 0.36, 0.5, 0x9a6a44, 10), 0, 0.25, 0));
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const bx = Math.cos(a) * 0.55;
    const bz = Math.sin(a) * 0.55;
    const by = 2.7 + (i % 3) * 0.45;
    const balloon = sphere(0.42, colors[i % colors.length], { widthSeg: 11, heightSeg: 9 });
    balloon.scale.y = 1.18;
    g.add(at(balloon, bx, by, bz));
    const string = cylinder(0.02, 0.02, by - 0.6, 0x8a7a66, 5);
    string.rotation.z = bx * 0.22;
    string.rotation.x = -bz * 0.22;
    g.add(at(string, bx / 2, (by + 0.5) / 2, bz / 2));
  }
  g.position.set(x, 0.12, z);
  group.add(g);
}

/** Personagem cenográfico low-poly (Papai Noel, coelho, boneco de neve…). */
function character(group, x, z, ry, kind) {
  const g = new THREE.Group();
  if (kind === 'santa') {
    g.add(at(cylinder(0.52, 0.72, 1.25, 0xb91c1c, 12), 0, 0.85, 0));
    g.add(at(box(0.95, 0.22, 0.95, 0x2b1a12), 0, 0.72, 0));
    g.add(at(sphere(0.42, 0xf6c390), 0, 1.85, 0));
    const beard = cone(0.42, 0.95, 0xffffff, 12);
    beard.rotation.x = Math.PI;
    g.add(at(beard, 0, 1.42, 0.18));
    g.add(at(cone(0.46, 0.85, 0xb91c1c, 12), 0, 2.42, 0));
    g.add(at(sphere(0.16, 0xffffff), 0, 2.88, 0));
    for (const side of [-1, 1]) {
      const arm = cylinder(0.14, 0.16, 0.85, 0xb91c1c, 8);
      arm.rotation.z = side * 0.9;
      g.add(at(arm, side * 0.72, 1.25, 0));
    }
  } else if (kind === 'rabbit') {
    g.add(at(sphere(0.62, 0xffffff), 0, 0.72, 0));
    g.add(at(sphere(0.44, 0xffffff), 0, 1.62, 0));
    for (const side of [-1, 1]) {
      const ear = cylinder(0.11, 0.16, 0.95, 0xffffff, 8);
      ear.rotation.z = side * 0.16;
      g.add(at(ear, side * 0.22, 2.35, 0));
      const inner = cylinder(0.05, 0.08, 0.7, 0xf2a7c3, 6);
      inner.rotation.z = side * 0.16;
      g.add(at(inner, side * 0.22, 2.35, 0.1));
      g.add(at(sphere(0.07, 0x2b1a12), side * 0.16, 1.72, 0.4));
    }
    g.add(at(sphere(0.09, 0xe2608a), 0, 1.56, 0.44));
    g.add(at(roundedBox(0.5, 0.4, 0.34, 0xc94f7c, 0.08), 0, 0.95, 0.5));
  } else if (kind === 'snowman') {
    g.add(at(sphere(0.72, 0xffffff), 0, 0.66, 0));
    g.add(at(sphere(0.48, 0xffffff), 0, 1.62, 0));
    const nose = cone(0.11, 0.5, 0xe67e22, 8);
    nose.rotation.x = Math.PI / 2;
    g.add(at(nose, 0, 1.62, 0.62));
    g.add(at(cylinder(0.34, 0.34, 0.5, 0x2b2b3a, 12), 0, 2.2, 0));
    g.add(at(cylinder(0.52, 0.52, 0.09, 0x2b2b3a, 12), 0, 1.98, 0));
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.13, 8, 16), mat(0xb91c1c));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.28;
    scarf.castShadow = true;
    g.add(scarf);
  } else if (kind === 'robot') {
    g.add(at(roundedBox(0.95, 1.15, 0.7, 0x8fb8c9, 0.16), 0, 0.95, 0));
    g.add(at(roundedBox(0.72, 0.62, 0.62, 0xd9e6ec, 0.14), 0, 1.92, 0));
    for (const side of [-1, 1]) {
      g.add(at(sphere(0.11, 0x1f7a6d, { material: glow(0x2ee6c8) }), side * 0.18, 1.98, 0.33));
      const arm = cylinder(0.11, 0.11, 0.8, 0x8fb8c9, 8);
      arm.rotation.z = side * 0.5;
      g.add(at(arm, side * 0.66, 1.05, 0));
    }
    g.add(at(cylinder(0.04, 0.04, 0.5, 0x8fb8c9, 6), 0, 2.45, 0));
    g.add(at(sphere(0.13, 0xf2b544, { material: glow(0xf2b544) }), 0, 2.74, 0));
    g.add(at(box(0.5, 0.34, 0.06, 0x1f7a6d, { material: glow(0x2ee6c8) }), 0, 1.05, 0.38));
  } else { // mascote genérico colorido
    g.add(at(cylinder(0.48, 0.66, 1.2, 0xf2785c, 12), 0, 0.82, 0));
    g.add(at(sphere(0.44, 0xf6c390), 0, 1.8, 0));
    g.add(at(cone(0.4, 0.8, 0xf2b544, 10), 0, 2.42, 0));
    for (const side of [-1, 1]) {
      const arm = cylinder(0.13, 0.15, 0.8, 0xf2785c, 8);
      arm.rotation.z = side * 0.95;
      g.add(at(arm, side * 0.68, 1.2, 0));
    }
  }
  g.position.set(x, 0.12, z);
  g.rotation.y = ry;
  group.add(g);
}

function heart(group, x, z, scale, color) {
  const g = new THREE.Group();
  for (const side of [-1, 1]) g.add(at(sphere(0.42, color), side * 0.36, 1.45, 0));
  const tip = cone(0.62, 1.05, color, 4);
  tip.rotation.x = Math.PI;
  tip.rotation.y = Math.PI / 4;
  tip.scale.z = 0.55;
  g.add(at(tip, 0, 0.82, 0));
  g.add(at(cylinder(0.09, 0.12, 0.6, 0x77502f, 8), 0, 0.3, 0));
  g.scale.setScalar(scale);
  g.position.set(x, 0.12, z);
  group.add(g);
}

function trophy(group, x, z, scale = 1) {
  const g = new THREE.Group();
  g.add(at(cylinder(0.62, 0.78, 0.4, 0x4a3428, 12), 0, 0.2, 0));
  g.add(at(cylinder(0.2, 0.3, 0.8, 0xf2b544, 10), 0, 0.8, 0));
  g.add(at(cylinder(0.78, 0.42, 1.05, 0xf2b544, 14), 0, 1.72, 0));
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.1, 8, 16), mat(0xf2b544));
    handle.position.set(side * 0.82, 1.78, 0);
    handle.castShadow = true;
    g.add(handle);
  }
  g.add(at(sphere(0.24, 0xffe9a8, { material: glow(0xffe9a8) }), 0, 2.42, 0));
  g.scale.setScalar(scale);
  g.position.set(x, 0.12, z);
  group.add(g);
}

function shoppingBag(group, x, z, scale, color, label) {
  const g = new THREE.Group();
  g.add(at(roundedBox(1.25, 1.5, 0.7, color, 0.1), 0, 0.75, 0));
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 8, 18), mat(0xfff3df));
  handle.position.y = 1.62;
  handle.castShadow = true;
  g.add(handle);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.55, 0.06),
    signMaterial({ title: label, bg: '#fff3df', fg: '#b91c1c' }),
  );
  sign.position.set(0, 0.85, 0.38);
  g.add(sign);
  g.scale.setScalar(scale);
  g.position.set(x, 0.12, z);
  g.rotation.y = x * 0.4;
  group.add(g);
}

function bonfire(group, x, z, animated) {
  const g = new THREE.Group();
  g.add(at(cylinder(1.15, 1.3, 0.3, 0x8a7a66, 14), 0, 0.15, 0));
  for (let i = 0; i < 5; i++) {
    const log = cylinder(0.13, 0.13, 1.5, 0x77502f, 7);
    log.rotation.z = Math.PI / 2.4;
    log.rotation.y = (i / 5) * Math.PI * 2;
    g.add(at(log, Math.cos(i * 1.26) * 0.3, 0.42, Math.sin(i * 1.26) * 0.3));
  }
  const flame = new THREE.Group();
  flame.add(at(cone(0.62, 1.7, 0xe67e22, 10, { material: glow(0xe67e22) }), 0, 1.15, 0));
  flame.add(at(cone(0.38, 1.25, 0xf2b544, 10, { material: glow(0xf2b544) }), 0.12, 1.05, 0.08));
  flame.add(at(cone(0.2, 0.8, 0xffe9a8, 8, { material: glow(0xffe9a8) }), -0.08, 0.95, -0.05));
  flame.userData.noMerge = true;
  g.add(flame);
  animated.push(flame);
  g.position.set(x, 0.12, z);
  group.add(g);
}

function cake(group, x, z, scale = 1) {
  const g = new THREE.Group();
  g.add(at(cylinder(1.5, 1.6, 0.35, 0xfff3df, 18), 0, 0.18, 0));
  g.add(at(cylinder(1.3, 1.3, 0.85, 0xe2608a, 18), 0, 0.78, 0));
  g.add(at(cylinder(0.95, 0.95, 0.75, 0xfff3df, 18), 0, 1.58, 0));
  g.add(at(cylinder(0.6, 0.6, 0.65, 0xf2b544, 16), 0, 2.28, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(at(cylinder(0.06, 0.06, 0.55, 0xffffff, 6), Math.cos(a) * 0.42, 2.85, Math.sin(a) * 0.42));
    g.add(at(sphere(0.11, 0xffb347, { material: glow(0xffb347) }),
      Math.cos(a) * 0.42, 3.2, Math.sin(a) * 0.42));
  }
  g.scale.setScalar(scale);
  g.position.set(x, 0.12, z);
  group.add(g);
}

const RING = [
  [9.6, 0], [-9.6, 0], [6.8, 6.8], [-6.8, 6.8], [6.8, -6.8], [-6.8, -6.8],
  [0, 9.6], [0, -9.6],
];

const THEMES = {
  natal: {
    label: 'Natal', colors: [0xb91c1c, 0x2e7d4f, 0xf2b544], particles: 0xffffff,
    build(g, n, animated) {
      pineTree(g, 0, -8.6, 1.55, false, [0xb91c1c, 0xf2b544, 0xfff3df]);
      character(g, 3.4, -7.6, 0.5, 'santa');
      gift(g, -3.2, -7.8, 1.15, 0xb91c1c, 0xf2b544);
      gift(g, -4.4, -6.9, 0.85, 0x2e7d4f, 0xfff3df);
      gift(g, 4.6, -6.6, 0.9, 0x2e6fd8, 0xf2b544);
      for (let i = 0; i < Math.min(n, 6); i++) {
        pineTree(g, RING[i][0], RING[i][1], 0.85, false, [0xb91c1c, 0xf2b544]);
      }
      bunting(g, -4.4, 14, 4.4, 14, [0xb91c1c, 0xf2b544, 0x2e7d4f], false);
      bunting(g, -4.4, 19, 4.4, 19, [0xf2b544, 0xfff3df, 0xb91c1c], false);
      // Cenário de fotos: moldura com guirlanda.
      const frame = new THREE.Group();
      frame.add(at(roundedBox(3.4, 0.35, 0.3, 0x2e7d4f, 0.12), 0, 3.1, 0));
      for (const side of [-1, 1]) frame.add(at(roundedBox(0.35, 3.2, 0.3, 0x2e7d4f, 0.12), side * 1.55, 1.6, 0));
      for (let i = 0; i < 7; i++) {
        frame.add(at(sphere(0.16, i % 2 ? 0xb91c1c : 0xf2b544,
          { material: glow(i % 2 ? 0xb91c1c : 0xf2b544) }), -1.5 + i * 0.5, 3.35, 0.18));
      }
      frame.position.set(-8.6, 0.12, 5.4);
      frame.rotation.y = 0.7;
      g.add(frame);
    },
  },
  halloween: {
    label: 'Halloween', colors: [0xe67e22, 0x5b2a86, 0x2b2b3a], particles: 0xffb347,
    build(g, n) {
      pumpkin(g, 0, -8.6, 1.9);
      pumpkin(g, 3.2, -7.4, 1.1);
      pumpkin(g, -3.2, -7.6, 1.25);
      for (let i = 0; i < Math.min(n, 7); i++) pumpkin(g, RING[i][0], RING[i][1], 0.8 + (i % 3) * 0.18);
      // Árvores secas estilizadas.
      for (const [x, z] of [[-8.8, -5], [8.8, -5]]) {
        const tree = new THREE.Group();
        tree.add(at(cylinder(0.24, 0.42, 3.4, 0x3a2a3f, 8), 0, 1.7, 0));
        for (let i = 0; i < 4; i++) {
          const branch = cylinder(0.07, 0.13, 1.7, 0x3a2a3f, 6);
          branch.rotation.z = (i % 2 ? 1 : -1) * (0.7 + i * 0.14);
          tree.add(at(branch, (i % 2 ? 0.65 : -0.65), 3 + i * 0.32, 0));
        }
        tree.add(at(sphere(0.34, 0xffe9a8, { material: glow(0xffe9a8) }), 0, 4.35, 0));
        tree.position.set(x, 0.12, z);
        g.add(tree);
      }
      bunting(g, -4.4, 14, 4.4, 14, [0xe67e22, 0x5b2a86], false);
      bunting(g, -4.4, 19, 4.4, 19, [0x5b2a86, 0xffb347], false);
      stall(g, 8.6, 5.6, -0.7, 0x5b2a86, 0xe67e22, 0x3a2a3f);
    },
  },
  pascoa: {
    label: 'Páscoa', colors: [0xc94f7c, 0xf2a7c3, 0x7cc464], particles: 0xf2a7c3,
    build(g, n) {
      egg(g, 0, -8.6, 1.9, 0xc94f7c, 0xfff3df);
      character(g, 3.4, -7.6, 0.5, 'rabbit');
      egg(g, -3.4, -7.6, 1.1, 0x9fd8e8, 0xf2b544);
      const palette = [0xf2a7c3, 0x9fd8e8, 0xf2d544, 0xb8e0a8];
      for (let i = 0; i < Math.min(n, 7); i++) {
        egg(g, RING[i][0], RING[i][1], 0.85, palette[i % 4], palette[(i + 1) % 4]);
      }
      flowerBed(g, -8.4, 5.2, [0xc94f7c, 0xf2a7c3, 0xfff3df], 1.2);
      flowerBed(g, 8.4, 5.2, [0xf2b544, 0xc94f7c, 0xffffff], 1.2);
      bunting(g, -4.4, 15, 4.4, 15, palette, true);
    },
  },
  carnaval: {
    label: 'Carnaval', colors: [0xe94f64, 0xf2b544, 0x2e9e6b], particles: 0xe94f64,
    build(g, n) {
      character(g, 0, -8.4, 0, 'mascot');
      balloons(g, 3.6, -7.4, [0xe94f64, 0xf2b544, 0x2e9e6b, 0x2e6fd8], 6);
      balloons(g, -3.6, -7.4, [0x9b5de5, 0xe94f64, 0xf2785c], 5);
      const palette = [0xe94f64, 0xf2b544, 0x2e9e6b, 0x2e6fd8, 0x9b5de5];
      for (let i = 0; i < Math.min(n, 6); i++) {
        balloons(g, RING[i][0], RING[i][1], palette, 4);
      }
      bunting(g, -4.4, 12, 4.4, 12, palette, true);
      bunting(g, -4.4, 16.5, 4.4, 16.5, palette, true);
      bunting(g, -4.4, 21, 4.4, 21, palette, false);
      stall(g, 8.6, 5.6, -0.7, 0xe94f64, 0xf2b544);
    },
  },
  junina: {
    label: 'Festa Junina', colors: [0xe2603f, 0xf2b544, 0x2e9e6b], particles: 0xffb347,
    build(g, n, animated) {
      bonfire(g, 0, -8.4, animated);
      stall(g, -7.6, -6.4, 0.8, 0xe2603f, 0xfff3df);
      stall(g, 7.6, -6.4, -0.8, 0x2e9e6b, 0xf2b544);
      const palette = [0xe2603f, 0xf2b544, 0x2e9e6b, 0xe94f64, 0x2e6fd8];
      bunting(g, -4.4, 12, 4.4, 12, palette, true);
      bunting(g, -4.4, 16.5, 4.4, 16.5, palette, true);
      bunting(g, -4.4, 21, 4.4, 21, palette, true);
      bunting(g, -9.6, 0, -6.8, 6.8, palette, true);
      bunting(g, 9.6, 0, 6.8, 6.8, palette, true);
      for (let i = 0; i < Math.min(n, 5); i++) {
        const bale = cylinder(0.62, 0.62, 0.9, 0xe8c96a, 12);
        bale.rotation.x = Math.PI / 2;
        g.add(at(bale, RING[i][0], 0.72, RING[i][1]));
      }
    },
  },
  verao: {
    label: 'Verão', colors: [0xf2a541, 0xf2785c, 0x2e9e9b], particles: 0xffe9a8,
    build(g, n) {
      for (const [x, z, c] of [[0, -8.4, 0xf2785c], [-4.2, -7, 0x2e9e9b], [4.2, -7, 0xf2b544]]) {
        const umb = new THREE.Group();
        umb.add(at(cylinder(0.07, 0.07, 2.9, 0xfff3df, 8), 0, 1.45, 0));
        umb.add(at(cone(1.9, 0.85, c, 12), 0, 3.05, 0));
        g.add(at(umb, x, 0.12, z));
        g.add(at(sphere(0.55, c), x + 1.3, 0.66, z + 0.7));
      }
      for (let i = 0; i < Math.min(n, 6); i++) {
        g.add(at(sphere(0.5, [0xf2785c, 0x2e9e9b, 0xf2b544][i % 3]), RING[i][0], 0.62, RING[i][1]));
      }
      stall(g, 8.6, 5.6, -0.7, 0xf2785c, 0xfff3df);
      bunting(g, -4.4, 15, 4.4, 15, [0xf2a541, 0x2e9e9b], true);
    },
  },
  volta: {
    label: 'Volta às aulas', colors: [0x3a9ad9, 0xf2b544, 0xe94f64], particles: 0x9fd8e8,
    build(g, n) {
      const pencil = new THREE.Group();
      pencil.add(at(cylinder(0.5, 0.5, 4.6, 0xf2b544, 10), 0, 2.3, 0));
      pencil.add(at(cone(0.5, 1.1, 0xf6c390, 10), 0, 5.15, 0));
      pencil.add(at(cone(0.18, 0.45, 0x2b2b3a, 8), 0, 5.85, 0));
      pencil.add(at(cylinder(0.52, 0.52, 0.5, 0xe94f64, 10), 0, 0.25, 0));
      pencil.rotation.z = 0.16;
      g.add(at(pencil, 0, 0.12, -8.4));
      for (let i = 0; i < Math.min(n, 6); i++) {
        const book = roundedBox(1.15, 1.5, 0.4, [0x3a9ad9, 0xe94f64, 0x2e9e6b][i % 3], 0.08);
        book.rotation.y = i * 0.8;
        g.add(at(book, RING[i][0], 0.87, RING[i][1]));
      }
      bunting(g, -4.4, 15, 4.4, 15, [0x3a9ad9, 0xf2b544, 0xe94f64], true);
    },
  },
  consumidor: {
    label: 'Semana do Consumidor', colors: [0x2e9e6b, 0xf2b544, 0xfff3df], particles: 0x7cc464,
    build(g, n) {
      shoppingBag(g, 0, -8.4, 1.7, 0x2e9e6b, '-50%');
      shoppingBag(g, -3.8, -7.2, 1.15, 0xf2b544, 'OFERTA');
      shoppingBag(g, 3.8, -7.2, 1.15, 0xe94f64, '-30%');
      for (let i = 0; i < Math.min(n, 6); i++) {
        shoppingBag(g, RING[i][0], RING[i][1], 0.8, [0x2e9e6b, 0xf2b544, 0x3a9ad9][i % 3], '%');
      }
      bunting(g, -4.4, 15, 4.4, 15, [0x2e9e6b, 0xf2b544], true);
    },
  },
  gastronomico: {
    label: 'Festival Gastronômico', colors: [0xd97b2f, 0xb91c1c, 0xfff3df], particles: 0xffb347,
    build(g, n) {
      stall(g, 0, -8.6, 0, 0xb91c1c, 0xfff3df);
      stall(g, -6.8, -6.2, 0.8, 0xd97b2f, 0xfff3df);
      stall(g, 6.8, -6.2, -0.8, 0x2e7d4f, 0xfff3df);
      const hat = new THREE.Group();
      hat.add(at(cylinder(0.85, 0.95, 0.9, 0xffffff, 14), 0, 0.45, 0));
      hat.add(at(sphere(1.05, 0xffffff), 0, 1.25, 0));
      g.add(at(hat, 3.8, 0.12, -8.2));
      for (let i = 0; i < Math.min(n, 5); i++) {
        g.add(at(cylinder(0.85, 1, 0.55, 0xd9e6ec, 14), RING[i][0], 0.4, RING[i][1]));
        g.add(at(sphere(0.16, 0xf2b544), RING[i][0], 0.82, RING[i][1]));
      }
      bunting(g, -4.4, 15, 4.4, 15, [0xd97b2f, 0xb91c1c, 0xfff3df], false);
    },
  },
  maes: {
    label: 'Dia das Mães', colors: [0xe2608a, 0xf2a7c3, 0xfff3df], particles: 0xf2a7c3,
    build(g, n) {
      heart(g, 0, -8.4, 1.9, 0xe2608a);
      flowerBed(g, -4, -7.2, [0xe2608a, 0xffffff, 0xf2a7c3], 1.35);
      flowerBed(g, 4, -7.2, [0xf2a7c3, 0xe2608a, 0xfff3df], 1.35);
      for (let i = 0; i < Math.min(n, 6); i++) {
        if (i % 2) heart(g, RING[i][0], RING[i][1], 0.95, 0xe2608a);
        else flowerBed(g, RING[i][0], RING[i][1], [0xe2608a, 0xffffff], 1);
      }
      bunting(g, -4.4, 15, 4.4, 15, [0xe2608a, 0xf2a7c3], false);
    },
  },
  moda: {
    label: 'Festival de Moda', colors: [0x7a3fa0, 0xe2608a, 0xf2b544], particles: 0xe8c8ff,
    build(g, n) {
      const runway = roundedBox(3.2, 0.32, 9, 0x7a3fa0, 0.1);
      g.add(at(runway, 0, 0.28, -6.4));
      for (let i = 0; i < 4; i++) {
        g.add(at(sphere(0.17, 0xffe9a8, { material: glow(0xffe9a8) }), -1.75, 0.5, -9.6 + i * 2.1));
        g.add(at(sphere(0.17, 0xffe9a8, { material: glow(0xffe9a8) }), 1.75, 0.5, -9.6 + i * 2.1));
      }
      character(g, 0, -9.6, 0, 'mascot');
      for (let i = 0; i < Math.min(n, 6); i++) {
        const mannequin = new THREE.Group();
        mannequin.add(at(cylinder(0.09, 0.09, 1.1, 0x8a7a66, 7), 0, 0.55, 0));
        mannequin.add(at(cylinder(0.34, 0.52, 1.25, [0xe2608a, 0x7a3fa0, 0xf2b544][i % 3], 12), 0, 1.65, 0));
        mannequin.add(at(sphere(0.27, 0xf6c390), 0, 2.55, 0));
        g.add(at(mannequin, RING[i][0], 0.12, RING[i][1]));
      }
      bunting(g, -4.4, 15, 4.4, 15, [0x7a3fa0, 0xe2608a], false);
    },
  },
  inverno: {
    label: 'Festival de Inverno', colors: [0x5a7a8a, 0xeaf6ff, 0xb91c1c], particles: 0xffffff,
    build(g, n) {
      character(g, 0, -8.4, 0, 'snowman');
      pineTree(g, -4, -7.4, 1.15, true);
      pineTree(g, 4, -7.4, 1.15, true);
      for (let i = 0; i < Math.min(n, 6); i++) pineTree(g, RING[i][0], RING[i][1], 0.85, true);
      stall(g, 8.6, 5.6, -0.7, 0x5a7a8a, 0xfff3df);
      bunting(g, -4.4, 15, 4.4, 15, [0xeaf6ff, 0x9fd8e8], false);
    },
  },
  ferias: {
    label: 'Férias Escolares', colors: [0xf2b544, 0xf2785c, 0x3a9ad9], particles: 0xf2d544,
    build(g, n) {
      balloons(g, 0, -8.4, [0xf2b544, 0xf2785c, 0x3a9ad9, 0x2e9e6b], 7);
      character(g, 3.6, -7.4, 0.5, 'mascot');
      const palette = [0xf2b544, 0xf2785c, 0x3a9ad9, 0x2e9e6b];
      for (let i = 0; i < Math.min(n, 7); i++) {
        const block = roundedBox(1.05, 1.05, 1.05, palette[i % 4], 0.14);
        block.rotation.y = i * 0.6;
        g.add(at(block, RING[i][0], 0.65, RING[i][1]));
      }
      bunting(g, -4.4, 15, 4.4, 15, palette, true);
    },
  },
  entretenimento: {
    label: 'Festival de Entretenimento', colors: [0x9b5de5, 0xf2b544, 0x2b2b3a], particles: 0xe8c8ff,
    build(g, n) {
      trophy(g, 0, -8.4, 1.35);
      balloons(g, -4, -7.2, [0x9b5de5, 0xf2b544], 5);
      balloons(g, 4, -7.2, [0xf2b544, 0x9b5de5], 5);
      for (let i = 0; i < Math.min(n, 6); i++) {
        g.add(at(sphere(0.42, 0xf2b544, { material: glow(0xf2b544) }), RING[i][0], 1.5, RING[i][1]));
        g.add(at(cylinder(0.07, 0.1, 1.5, 0x2b2b3a, 7), RING[i][0], 0.75, RING[i][1]));
      }
      bunting(g, -4.4, 15, 4.4, 15, [0x9b5de5, 0xf2b544], false);
    },
  },
  pais: {
    label: 'Dia dos Pais', colors: [0x2e6fd8, 0xf2b544, 0xfff3df], particles: 0x9fd8e8,
    build(g, n) {
      trophy(g, 0, -8.4, 1.5);
      gift(g, -3.8, -7.4, 1.1, 0x2e6fd8, 0xf2b544);
      gift(g, 3.8, -7.4, 1.1, 0x1f4a8a, 0xfff3df);
      for (let i = 0; i < Math.min(n, 6); i++) {
        gift(g, RING[i][0], RING[i][1], 0.8, [0x2e6fd8, 0xf2b544][i % 2], 0xfff3df);
      }
      bunting(g, -4.4, 15, 4.4, 15, [0x2e6fd8, 0xf2b544], true);
    },
  },
  tecnologia: {
    label: 'Feira de Tecnologia', colors: [0x1f7a6d, 0x2ee6c8, 0x2b2b3a], particles: 0x2ee6c8,
    build(g, n) {
      character(g, 0, -8.4, 0, 'robot');
      for (const [x, z] of [[-4.2, -7.2], [4.2, -7.2]]) {
        const totem = new THREE.Group();
        totem.add(at(roundedBox(1.1, 2.9, 0.4, 0x2b2b3a, 0.12), 0, 1.45, 0));
        totem.add(at(box(0.88, 1.7, 0.06, 0x1f7a6d, { material: glow(0x2ee6c8) }), 0, 1.85, 0.23));
        g.add(at(totem, x, 0.12, z));
      }
      for (let i = 0; i < Math.min(n, 6); i++) {
        g.add(at(sphere(0.34, 0x2ee6c8, { material: glow(0x2ee6c8) }), RING[i][0], 1.35, RING[i][1]));
        g.add(at(cylinder(0.06, 0.09, 1.35, 0x2b2b3a, 7), RING[i][0], 0.68, RING[i][1]));
      }
      stall(g, 8.6, 5.6, -0.7, 0x1f7a6d, 0x2b2b3a);
      bunting(g, -4.4, 15, 4.4, 15, [0x2ee6c8, 0x1f7a6d], false);
    },
  },
  primavera: {
    label: 'Primavera', colors: [0x7cc464, 0xc94f7c, 0xf2a7c3], particles: 0xf2a7c3,
    build(g, n) {
      flowerBed(g, 0, -8.4, [0xc94f7c, 0xf2b544, 0xffffff], 1.8);
      flowerBed(g, -4.2, -7, [0xf2a7c3, 0xc94f7c], 1.25);
      flowerBed(g, 4.2, -7, [0xffffff, 0xf2b544], 1.25);
      for (let i = 0; i < Math.min(n, 7); i++) {
        flowerBed(g, RING[i][0], RING[i][1], [0xc94f7c, 0xf2a7c3, 0xffffff], 0.95);
      }
      bunting(g, -4.4, 15, 4.4, 15, [0x7cc464, 0xf2a7c3], true);
    },
  },
  criancas: {
    label: 'Dia das Crianças', colors: [0xf2785c, 0xf2b544, 0x3a9ad9], particles: 0xf2d544,
    build(g, n) {
      character(g, 0, -8.4, 0, 'mascot');
      balloons(g, -3.8, -7.2, [0xf2785c, 0xf2b544, 0x3a9ad9], 6);
      balloons(g, 3.8, -7.2, [0x2e9e6b, 0xe94f64, 0xf2b544], 6);
      const palette = [0xf2785c, 0xf2b544, 0x3a9ad9, 0x2e9e6b];
      for (let i = 0; i < Math.min(n, 7); i++) {
        const block = roundedBox(1.05, 1.05, 1.05, palette[i % 4], 0.14);
        block.rotation.y = i * 0.7;
        g.add(at(block, RING[i][0], 0.65, RING[i][1]));
      }
      bunting(g, -4.4, 12, 4.4, 12, palette, true);
      bunting(g, -4.4, 17, 4.4, 17, palette, true);
    },
  },
  blackfriday: {
    label: 'Black Friday', colors: [0x22223b, 0xf2b544, 0xb91c1c], particles: 0xf2b544,
    build(g, n) {
      shoppingBag(g, 0, -8.4, 1.9, 0x22223b, 'BLACK');
      shoppingBag(g, -4, -7.2, 1.25, 0xb91c1c, '-70%');
      shoppingBag(g, 4, -7.2, 1.25, 0x22223b, 'FRIDAY');
      for (let i = 0; i < Math.min(n, 7); i++) {
        shoppingBag(g, RING[i][0], RING[i][1], 0.85, i % 2 ? 0x22223b : 0xb91c1c, '%');
      }
      bunting(g, -4.4, 13, 4.4, 13, [0x22223b, 0xf2b544], true);
      bunting(g, -4.4, 18, 4.4, 18, [0xf2b544, 0xb91c1c], false);
    },
  },
  descontos: {
    label: 'Grandes Descontos', colors: [0x2e9e6b, 0xe94f64, 0xf2b544], particles: 0x7cc464,
    build(g, n) {
      shoppingBag(g, 0, -8.4, 1.7, 0xe94f64, '-60%');
      shoppingBag(g, -3.8, -7.2, 1.1, 0x2e9e6b, 'OFERTA');
      shoppingBag(g, 3.8, -7.2, 1.1, 0xf2b544, '-40%');
      for (let i = 0; i < Math.min(n, 6); i++) {
        shoppingBag(g, RING[i][0], RING[i][1], 0.8, [0x2e9e6b, 0xe94f64][i % 2], '%');
      }
      bunting(g, -4.4, 15, 4.4, 15, [0x2e9e6b, 0xe94f64], true);
    },
  },
  aniversario: {
    label: 'Aniversário do Shopping', colors: [0xb8860b, 0xf2b544, 0xe2608a], particles: 0xffe9a8,
    build(g, n) {
      cake(g, 0, -8.4, 1.35);
      trophy(g, -4.2, -7.2, 1.1);
      balloons(g, 4.2, -7.2, [0xf2b544, 0xe2608a, 0xfff3df], 6);
      for (let i = 0; i < Math.min(n, 6); i++) {
        if (i % 2) balloons(g, RING[i][0], RING[i][1], [0xf2b544, 0xe2608a], 4);
        else gift(g, RING[i][0], RING[i][1], 0.85, 0xb8860b, 0xfff3df);
      }
      bunting(g, -4.4, 13, 4.4, 13, [0xf2b544, 0xe2608a], true);
      bunting(g, -4.4, 18, 4.4, 18, [0xe2608a, 0xf2b544], false);
    },
  },
  reveillon: {
    label: 'Réveillon', colors: [0xf2b544, 0xfff3df, 0x2b2b3a], particles: 0xffe9a8,
    build(g, n) {
      const clock = new THREE.Group();
      clock.add(at(cylinder(0.24, 0.34, 3.4, 0x2b2b3a, 10), 0, 1.7, 0));
      const face = cylinder(1.55, 1.55, 0.32, 0xfff3df, 24);
      face.rotation.x = Math.PI / 2;
      clock.add(at(face, 0, 4.35, 0));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.16, 10, 28), mat(0xf2b544));
      rim.position.set(0, 4.35, 0.16);
      rim.castShadow = true;
      clock.add(rim);
      const hour = box(0.14, 0.95, 0.08, 0x2b2b3a);
      hour.rotation.z = -0.5;
      clock.add(at(hour, 0.2, 4.68, 0.22));
      const minute = box(0.11, 1.3, 0.08, 0xb91c1c);
      minute.rotation.z = 0.18;
      clock.add(at(minute, -0.1, 4.9, 0.24));
      g.add(at(clock, 0, 0.12, -8.4));
      balloons(g, -4.2, -7.2, [0xf2b544, 0xffffff], 6);
      balloons(g, 4.2, -7.2, [0xffffff, 0xf2b544], 6);
      for (let i = 0; i < Math.min(n, 6); i++) {
        g.add(at(sphere(0.36, 0xffe9a8, { material: glow(0xffe9a8) }), RING[i][0], 1.6, RING[i][1]));
        g.add(at(cylinder(0.06, 0.09, 1.6, 0x2b2b3a, 7), RING[i][0], 0.8, RING[i][1]));
      }
      bunting(g, -4.4, 15, 4.4, 15, [0xf2b544, 0xffffff], false);
    },
  },
};

function cosmeticProp(group, cosmeticId) {
  const event = SEASONAL_EVENTS.find((e) => e.cosmetic.id === cosmeticId);
  if (!event) return;
  const g = new THREE.Group();
  g.add(at(cylinder(1.05, 1.25, 0.42, 0xcbb99b, 14), 0, 0.21, 0));
  const theme = event.theme;
  const inner = new THREE.Group();
  if (theme === 'natal') pineTree(inner, 0, 0, 0.62, false, [0xb91c1c, 0xf2b544]);
  else if (theme === 'halloween') pumpkin(inner, 0, 0, 0.95);
  else if (theme === 'pascoa') egg(inner, 0, 0, 1, 0xc94f7c, 0xfff3df);
  else if (theme === 'junina') { const a = []; bonfire(inner, 0, 0, a); }
  else if (event.cosmetic.kind === 'trofeu') trophy(inner, 0, 0, 0.95);
  else if (event.cosmetic.kind === 'veiculo') {
    inner.add(at(roundedBox(2.3, 0.75, 1.15, 0xc94f7c, 0.22), 0, 0.62, 0));
    inner.add(at(roundedBox(1.25, 0.62, 1.05, 0x9fd8e8, 0.18), -0.1, 1.22, 0));
    for (const [wx, wz] of [[-0.78, 0.58], [0.78, 0.58], [-0.78, -0.58], [0.78, -0.58]]) {
      const wheel = cylinder(0.3, 0.3, 0.2, 0x2b2b3a, 12);
      wheel.rotation.x = Math.PI / 2;
      inner.add(at(wheel, wx, 0.3, wz));
    }
    flowerBed(inner, 0.75, 0, [0xc94f7c, 0xffffff], 0.55);
  } else if (event.cosmetic.kind === 'fachada' || event.cosmetic.kind === 'arquitetura') {
    inner.add(at(roundedBox(2.2, 2.6, 0.35, 0x22223b, 0.14), 0, 1.3, 0));
    inner.add(at(sphere(0.34, 0xf2b544, { material: glow(0xf2b544) }), 0, 2.95, 0));
  } else if (event.cosmetic.kind === 'acessorio' || event.cosmetic.kind === 'roupa') {
    character(inner, 0, 0, 0.4, 'mascot');
  } else {
    flowerBed(inner, 0, 0, [0xc94f7c, 0xf2b544, 0xffffff], 0.9);
  }
  inner.position.y = 0.42;
  g.add(inner);
  g.position.set(8.9, 0.12, -8.9);
  group.add(g);
}

export function createSeasonalLayer() {
  const group = new THREE.Group();
  let signature = null;
  let animated = [];
  let particles = null;
  let particleData = null;
  let meshCount = 0;

  function buildParticles(color, quality) {
    const count = quality === 'baixa' ? 70 : quality === 'media' ? 140 : 220;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 3 + ((i * 37) % 90) / 10;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 1 + ((i * 53) % 70) / 10;
      positions[i * 3 + 2] = Math.sin(a) * r + 4;
      seeds[i] = (i % 17) / 17;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({
      color, size: 0.22, transparent: true, opacity: 0.9, depthWrite: false,
    }));
    points.userData.noMerge = true;
    particleData = { positions, seeds, count };
    return points;
  }

  function sync(sceneState, quality = 'alta') {
    const nextSignature = `${sceneState?.signature ?? ''}|${quality === 'baixa' ? 'baixa' : 'normal'}`;
    if (nextSignature === signature) return false;
    signature = nextSignature;
    while (group.children.length) group.remove(group.children[0]);
    animated = [];
    particles = null;
    particleData = null;
    const theme = sceneState?.theme ? THEMES[sceneState.theme] : null;
    if (theme) {
      const tierIndex = ['basico', 'local', 'festival', 'regional', 'prestigio']
        .indexOf(sceneState.tierId ?? 'basico');
      const n = 3 + Math.max(0, tierIndex) * 1.6;
      theme.build(group, Math.round(n), animated);
      arch(group, theme.colors[0], theme.colors[1], theme.label, 0.92 + Math.max(0, tierIndex) * 0.07);
      particles = buildParticles(theme.particles, quality);
      group.add(particles);
    }
    if (sceneState?.equippedCosmetic) cosmeticProp(group, sceneState.equippedCosmetic);
    mergeStaticGroup(group);
    meshCount = 0;
    group.traverse((child) => { if (child.isMesh || child.isPoints) meshCount += 1; });
    group.visible = Boolean(theme || sceneState?.equippedCosmetic);
    return true;
  }

  function update(t) {
    for (const flame of animated) {
      const s = 1 + Math.sin(t * 7.3) * 0.09;
      flame.scale.set(s, 1 + Math.sin(t * 9.1) * 0.13, s);
    }
    if (particles && particleData) {
      const { positions, seeds, count } = particleData;
      for (let i = 0; i < count; i++) {
        positions[i * 3 + 1] -= 0.008 + seeds[i] * 0.012;
        positions[i * 3] += Math.sin(t * 1.7 + seeds[i] * 9) * 0.006;
        if (positions[i * 3 + 1] < 0.3) positions[i * 3 + 1] = 8;
      }
      particles.geometry.attributes.position.needsUpdate = true;
    }
  }

  return {
    group, sync, update,
    stats: () => ({ meshes: meshCount, particles: particleData?.count ?? 0 }),
  };
}
