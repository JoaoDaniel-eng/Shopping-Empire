// ─────────────────────────────────────────────────────────────────────────────
// Etapa 22 — Fase 1: biblioteca de modelos low-poly originais (referência).
//
// Identidade visual nova para personagens e veículos, inspirada na linguagem
// das referências enviadas por Joao (geometria angular facetada, proporção
// adulta, rosto modelado, roupa em camadas, textura pintada compacta), sem
// copiar nenhum modelo das imagens. Tudo é procedural e original: nenhuma
// textura ou malha externa.
//
// Estado: FASE 2 — aprovada por Joao em 2026-12-18 ("replica o low-poly
// para todo o jogo"). Visitantes, funcionários, equipes operacionais,
// entregadores e veículos do jogo usam esta biblioteca, com LOD distante
// fundido (buildFarVersion) para respeitar o orçamento de draw calls.
//
// Técnica de desempenho (pensada para a Fase 2):
// - Cada segmento articulado (tronco+cabeça, braço, antebraço, coxa, canela)
//   é UMA malha fundida com cores por vértice e flat shading: um personagem
//   inteiro custa ~11 draw calls animado, e ~3 no LOD distante (pose fixa
//   fundida). Peças com textura (xadrez, listras, bolinhas) são poucas
//   malhas extras com material em cache compartilhado.
// - Geometrias são de baixa contagem (prismas facetados de 4–9 lados),
//   reutilizáveis via cache por dimensões arredondadas.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ── Materiais ────────────────────────────────────────────────────────────────

let vertexMaterial = null;
function flatVertexMaterial() {
  if (!vertexMaterial) {
    vertexMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.82, metalness: 0,
    });
  }
  return vertexMaterial;
}

const patternCache = new Map();

/**
 * Textura pintada compacta gerada em canvas (atlas procedural próprio):
 * 'plaid' (xadrez de boina/camisa), 'stripes' (avental), 'dots' (vestido),
 * 'check' (lenço/gola). 128×128, repetível, sem asset externo.
 */
export function patternMaterial(kind, base, accent) {
  const key = `${kind}|${base}|${accent}`;
  if (patternCache.has(key)) return patternCache.get(key);
  if (typeof document === 'undefined') {
    // Testes em Node: sem canvas, usa a cor base (visual só no navegador).
    const material = new THREE.MeshStandardMaterial({
      color: base, flatShading: true, roughness: 0.85, metalness: 0,
    });
    patternCache.set(key, material);
    return material;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = accent;
  if (kind === 'plaid') {
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 128; i += 32) { ctx.fillRect(i, 0, 13, 128); ctx.fillRect(0, i, 128, 13); }
    ctx.globalAlpha = 0.8;
    for (let i = 16; i < 128; i += 32) { ctx.fillRect(i, 0, 3, 128); ctx.fillRect(0, i, 128, 3); }
  } else if (kind === 'stripes') {
    for (let i = 0; i < 128; i += 24) ctx.fillRect(i, 0, 9, 128);
  } else if (kind === 'dots') {
    for (let y = 12; y < 128; y += 30) {
      for (let x = (y % 60 === 12 ? 12 : 27); x < 128; x += 30) {
        ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (kind === 'check') {
    for (let y = 0; y < 128; y += 32) {
      for (let x = 0; x < 128; x += 32) {
        if ((x + y) % 64 === 0) ctx.fillRect(x, y, 32, 32);
      }
    }
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  const material = new THREE.MeshStandardMaterial({
    map: texture, flatShading: true, roughness: 0.85, metalness: 0,
  });
  patternCache.set(key, material);
  return material;
}

// ── Geometria facetada ───────────────────────────────────────────────────────

/** Prisma trapezoidal facetado: largura/profundidade diferentes embaixo e em cima. */
function prismGeometry(wBottom, wTop, height, dBottom, dTop) {
  const wb = wBottom / 2; const wt = wTop / 2;
  const db = dBottom / 2; const dt = dTop / 2;
  const h = height / 2;
  const v = [
    [-wb, -h, -db], [wb, -h, -db], [wb, -h, db], [-wb, -h, db], // base
    [-wt, h, -dt], [wt, h, -dt], [wt, h, dt], [-wt, h, dt], // topo
  ];
  const faces = [
    [0, 1, 2, 3], [7, 6, 5, 4], // baixo, cima
    [3, 2, 6, 7], [1, 0, 4, 5], // frente (+z), trás
    [2, 1, 5, 6], [0, 3, 7, 4], // direita, esquerda
  ];
  const positions = [];
  const uvs = [];
  for (const [a, b, c, d] of faces) {
    for (const i of [a, b, c, a, c, d]) {
      positions.push(...v[i]);
      uvs.push((v[i][0] + wb) / Math.max(wBottom, 0.001), (v[i][1] + h) / height);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

const geometryCache = new Map();
function cachedGeometry(key, make) {
  if (!geometryCache.has(key)) geometryCache.set(key, make());
  return geometryCache.get(key).clone();
}

function paint(geometry, color) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = geo.attributes.position.count;
  const c = new THREE.Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!geo.attributes.uv) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return geo;
}

/** Acumulador de peças de um segmento; funde tudo numa malha só. */
class Segment {
  constructor() { this.parts = []; this.textured = []; }

  add(geometry, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
    const geo = paint(geometry, color);
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
    geo.applyMatrix4(matrix);
    this.parts.push(geo);
    return this;
  }

  addTextured(geometry, material, opts = {}) {
    const { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = opts;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.textured.push(mesh);
    return this;
  }

  // Atalhos de peça.
  prism(wb, wt, h, db, dt, color, opts) {
    return this.add(prismGeometry(wb, wt, h, db, dt), color, opts);
  }

  box(w, h, d, color, opts) {
    return this.add(cachedGeometry(`box${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), color, opts);
  }

  cyl(rTop, rBottom, h, color, segments = 7, opts) {
    return this.add(
      cachedGeometry(`cyl${rTop},${rBottom},${h},${segments}`,
        () => new THREE.CylinderGeometry(rTop, rBottom, h, segments)),
      color, opts,
    );
  }

  cone(r, h, color, segments = 8, opts) {
    return this.add(
      cachedGeometry(`cone${r},${h},${segments}`, () => new THREE.ConeGeometry(r, h, segments)),
      color, opts,
    );
  }

  ball(r, color, opts) {
    return this.add(
      cachedGeometry(`ball${r}`, () => new THREE.SphereGeometry(r, 7, 5)),
      color, opts,
    );
  }

  build() {
    const group = new THREE.Group();
    if (this.parts.length) {
      const merged = mergeGeometries(this.parts, false);
      const mesh = new THREE.Mesh(merged, flatVertexMaterial());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    for (const mesh of this.textured) group.add(mesh);
    return group;
  }
}

// ── Rosto ────────────────────────────────────────────────────────────────────

/**
 * Cabeça facetada com rosto modelado: crânio trapezoidal, queixo, nariz em
 * cunha, olhos, sobrancelhas, boca e orelhas. Origem no pescoço; o rosto
 * olha para +z. Altura da cabeça ≈ 0,52 (proporção adulta ≈ 1/4,2 do corpo
 * estilizado — legível no zoom do jogo sem virar boneco cabeçudo).
 */
function buildHead({ skin, hair, style, beard = null, hat = null, sunglasses = false, blush = false }) {
  const s = new Segment();
  // Crânio e queixo.
  s.prism(0.32, 0.39, 0.34, 0.34, 0.38, skin, { y: 0.36 });
  s.prism(0.2, 0.34, 0.2, 0.26, 0.36, skin, { y: 0.1, z: 0.02 });
  s.cyl(0.09, 0.11, 0.14, skin, 6, { y: -0.04 }); // pescoço
  // Orelhas.
  for (const side of [-1, 1]) s.box(0.05, 0.12, 0.09, skin, { x: side * 0.21, y: 0.3 });
  // Nariz em cunha.
  s.cone(0.055, 0.16, skin, 4, { y: 0.28, z: 0.23, rx: Math.PI / 2.25, ry: Math.PI / 4 });
  if (sunglasses) {
    s.box(0.4, 0.11, 0.05, 0x1c222b, { y: 0.4, z: 0.2 });
    s.box(0.42, 0.03, 0.03, 0x1c222b, { y: 0.46, z: 0.19 });
  } else {
    // Olhos com brilho e sobrancelhas inclinadas.
    for (const side of [-1, 1]) {
      s.box(0.055, 0.075, 0.03, 0x2a1d16, { x: side * 0.1, y: 0.4, z: 0.2 });
      s.box(0.02, 0.02, 0.012, 0xffffff, { x: side * 0.1 + 0.014, y: 0.425, z: 0.218 });
      s.box(0.11, 0.028, 0.03, hair, { x: side * 0.105, y: 0.485, z: 0.2, rz: side * -0.14 });
    }
  }
  // Boca (some sob a barba quando há).
  if (!beard) s.box(0.11, 0.028, 0.025, 0xa34a3c, { y: 0.14, z: 0.185 });
  if (blush) {
    for (const side of [-1, 1]) {
      s.box(0.09, 0.05, 0.015, 0xe8907c, { x: side * 0.15, y: 0.27, z: 0.185, ry: side * 0.35 });
    }
  }
  // Barba modelada + bigode (identidade da referência masculina).
  if (beard) {
    s.prism(0.3, 0.4, 0.34, 0.3, 0.38, beard, { y: 0.08, z: 0.05 });
    s.prism(0.16, 0.3, 0.16, 0.2, 0.3, beard, { y: -0.12, z: 0.04 });
    for (const side of [-1, 1]) {
      s.box(0.16, 0.06, 0.07, beard, { x: side * 0.09, y: 0.2, z: 0.22, rz: side * -0.35 });
      s.box(0.07, 0.3, 0.3, beard, { x: side * 0.2, y: 0.24, z: 0.02 }); // costeletas
    }
  }
  // Cabelos por estilo.
  if (style === 'bun') {
    s.ball(0.24, hair, { y: 0.55, z: -0.04, sx: 0.92, sy: 0.62, sz: 0.95 });
    s.ball(0.14, hair, { y: 0.66, z: -0.2, sy: 0.9 }); // coque
    for (const side of [-1, 1]) {
      s.prism(0.09, 0.12, 0.42, 0.3, 0.36, hair, { x: side * 0.22, y: 0.34, z: -0.06 });
    }
    s.box(0.42, 0.1, 0.08, hair, { y: 0.56, z: 0.17, rx: 0.25 }); // franja lateral
  } else if (style === 'ponytail') {
    s.ball(0.24, hair, { y: 0.55, z: -0.04, sx: 0.92, sy: 0.62, sz: 0.95 });
    s.cyl(0.07, 0.13, 0.52, hair, 6, { y: 0.32, z: -0.3, rx: 0.35 }); // rabo de cavalo
    s.ball(0.075, 0xe94f64, { y: 0.56, z: -0.24 }); // presilha
    for (const side of [-1, 1]) {
      s.prism(0.08, 0.11, 0.3, 0.28, 0.34, hair, { x: side * 0.22, y: 0.4, z: -0.05 });
    }
  } else if (style === 'short') {
    s.prism(0.4, 0.45, 0.2, 0.42, 0.45, hair, { y: 0.56, z: -0.03 });
    s.box(0.44, 0.16, 0.1, hair, { y: 0.42, z: -0.2 });
    for (const side of [-1, 1]) s.box(0.07, 0.2, 0.34, hair, { x: side * 0.22, y: 0.44, z: -0.04 });
  } else if (style === 'long') {
    s.ball(0.25, hair, { y: 0.55, z: -0.05, sx: 0.95, sy: 0.66, sz: 0.98 });
    s.prism(0.42, 0.34, 0.72, 0.12, 0.3, hair, { y: 0.14, z: -0.24 }); // cortina nas costas
    for (const side of [-1, 1]) {
      s.prism(0.1, 0.13, 0.58, 0.3, 0.36, hair, { x: side * 0.23, y: 0.24, z: -0.04 });
    }
    s.box(0.42, 0.09, 0.08, hair, { y: 0.57, z: 0.16, rx: 0.3 });
  } else if (style === 'curly') {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      s.ball(0.13, hair, {
        x: Math.cos(a) * 0.17, y: 0.58 + Math.sin(i * 2.3) * 0.05, z: Math.sin(a) * 0.17 - 0.03,
      });
    }
    s.ball(0.2, hair, { y: 0.66, z: -0.03, sy: 0.75 });
  } else if (style === 'mohawk') {
    s.prism(0.09, 0.05, 0.26, 0.44, 0.36, hair, { y: 0.68, z: -0.02 });
    s.prism(0.4, 0.44, 0.1, 0.42, 0.44, hair, { y: 0.53, z: -0.03 });
  } else if (style === 'bald') {
    for (const side of [-1, 1]) s.box(0.06, 0.14, 0.3, hair, { x: side * 0.21, y: 0.4, z: -0.05 });
  }
  // Chapéus.
  if (hat === 'flatcap') {
    const plaid = patternMaterial('plaid', '#6b4a35', '#3d2a1e');
    s.addTextured(new THREE.CylinderGeometry(0.27, 0.3, 0.14, 8), plaid, { y: 0.62, z: -0.02, sz: 1.12 });
    s.addTextured(prismGeometry(0.34, 0.26, 0.045, 0.3, 0.2), plaid, { y: 0.56, z: 0.3, rx: 0.12 });
    s.ball(0.045, 0x3d2a1e, { y: 0.7, z: -0.02 });
  } else if (hat === 'securitycap') {
    s.cyl(0.24, 0.28, 0.16, 0x24365e, 8, { y: 0.6, sz: 1.1 });
    s.prism(0.36, 0.28, 0.04, 0.32, 0.22, 0x182740, { y: 0.53, z: 0.3, rx: 0.1 });
    s.box(0.34, 0.07, 0.36, 0xf2b544, { y: 0.52, z: -0.01 }); // faixa dourada
    s.ball(0.055, 0xf2b544, { y: 0.62, z: 0.26, sz: 0.45 }); // brasão
  } else if (hat && hat.startsWith('cap:')) {
    const capColor = Number.parseInt(hat.slice(4), 16);
    s.cyl(0.23, 0.27, 0.15, capColor, 8, { y: 0.6, sz: 1.08 });
    s.prism(0.34, 0.24, 0.04, 0.34, 0.2, capColor, { y: 0.54, z: 0.32, rx: 0.1 }); // aba
    s.ball(0.04, 0xffffff, { y: 0.62, z: 0.24, sz: 0.4 }); // logo
  } else if (hat === 'helmet') {
    s.ball(0.28, 0xf2b544, { y: 0.56, sy: 0.72, sz: 1.05 });
    s.cyl(0.31, 0.32, 0.05, 0xd99a26, 10, { y: 0.5, sz: 1.08 }); // aba do capacete
    s.box(0.08, 0.07, 0.4, 0xd99a26, { y: 0.72 }); // crista
  } else if (hat === 'sunhat') {
    s.cyl(0.42, 0.44, 0.04, 0xf2d492, 10, { y: 0.54, sz: 1.05 });
    s.cyl(0.2, 0.26, 0.16, 0xf2d492, 9, { y: 0.62 });
    s.cyl(0.27, 0.27, 0.06, 0xe94f64, 9, { y: 0.56 }); // fita
  } else if (hat === 'visor') {
    s.cyl(0.27, 0.28, 0.07, 0x37474f, 9, { y: 0.56 });
    s.prism(0.36, 0.26, 0.035, 0.36, 0.2, 0x37474f, { y: 0.54, z: 0.34, rx: 0.12 });
  }
  return s.build();
}

// ── Corpo articulado ─────────────────────────────────────────────────────────

/**
 * Esqueleto articulado comum: tronco, cabeça, braços (ombro+cotovelo) e
 * pernas (quadril+joelho). Cada modelo veste o esqueleto com suas peças.
 * Altura total ≈ 2,2 unidades (mesma escala dos personagens atuais).
 */
function buildBody({ skin, torso, armL, armR, legL, legR, head }) {
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 1.02;
  root.add(hips);
  const torsoGroup = torso.build();
  hips.add(torsoGroup);
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.62;
  headGroup.add(head);
  hips.add(headGroup);

  const makeArm = (segment, side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.34, 0.5, 0);
    shoulder.rotation.z = side * 0.1;
    const upper = segment.upper.build();
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.36;
    elbow.add(segment.fore.build());
    shoulder.add(elbow);
    hips.add(shoulder);
    return { shoulder, elbow };
  };
  const makeLeg = (segment, side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.15, 0, 0);
    hip.add(segment.thigh.build());
    const knee = new THREE.Group();
    knee.position.y = -0.46;
    knee.add(segment.shin.build());
    hip.add(knee);
    root.add(hip);
    hip.position.y = 1.02;
    return { hip, knee };
  };
  const arms = [makeArm(armL, -1), makeArm(armR, 1)];
  const legs = [makeLeg(legL, -1), makeLeg(legR, 1)];
  root.userData.rig = { hips, head: headGroup, arms, legs };
  root.userData.skin = skin;
  return root;
}

function armSegments({ sleeve, skin, cuff = null, accessory = null }) {
  const upper = new Segment();
  upper.cyl(0.085, 0.105, 0.38, sleeve, 7, { y: -0.18 });
  upper.ball(0.115, sleeve, { y: -0.01, sy: 0.85 }); // ombro
  const fore = new Segment();
  fore.cyl(0.065, 0.085, 0.34, skin, 7, { y: -0.16 });
  if (cuff) fore.cyl(0.09, 0.095, 0.09, cuff, 7, { y: -0.03 });
  fore.prism(0.09, 0.11, 0.16, 0.05, 0.07, skin, { y: -0.4 }); // mão
  if (accessory) accessory(fore);
  return { upper, fore };
}

function legSegments({ pants, skin = null, shoe, sock = null, skirt = false }) {
  const thigh = new Segment();
  if (skirt) thigh.cyl(0.1, 0.12, 0.3, skin, 7, { y: -0.32 });
  else thigh.cyl(0.1, 0.135, 0.48, pants, 7, { y: -0.23 });
  const shin = new Segment();
  if (skirt) {
    shin.cyl(0.075, 0.1, 0.42, skin, 7, { y: -0.2 });
  } else {
    shin.cyl(0.08, 0.105, 0.44, pants, 7, { y: -0.21 });
    if (sock) shin.cyl(0.085, 0.09, 0.08, sock, 7, { y: -0.42 });
  }
  // Sapato com bico e sola.
  shin.prism(0.13, 0.15, 0.09, 0.34, 0.28, shoe, { y: -0.5, z: 0.05 });
  shin.box(0.15, 0.035, 0.36, 0x3a2e26, { y: -0.555, z: 0.05 });
  return { thigh, shin };
}

// ── Modelos de referência ────────────────────────────────────────────────────

/** Visitante feminina: vestido de bolinhas, cardigã, cinto, sacola de compras. */
export function createVisitorFemale(palette = {}) {
  const skin = palette.skin ?? 0xf2c79b;
  const hair = palette.hair ?? 0x4a2e1c;
  const dress = palette.dress ?? '#d95f4b';
  const cardigan = palette.cardigan ?? 0x2e7d7b;
  const torso = new Segment();
  // Saia facetada com textura de bolinhas + corpete + cinto.
  torso.addTextured(
    new THREE.CylinderGeometry(0.24, 0.46, 0.62, 9, 1, true),
    patternMaterial('dots', dress, '#fff3df'),
    { y: -0.18 },
  );
  torso.prism(0.44, 0.52, 0.34, 0.34, 0.38, new THREE.Color(dress).getHex(), { y: 0.3 });
  torso.cyl(0.26, 0.25, 0.09, 0x5a3a26, 9, { y: 0.14 }); // cinto
  torso.box(0.11, 0.07, 0.04, 0xf2b544, { y: 0.14, z: 0.26 }); // fivela
  // Cardigã aberto: laterais e gola.
  for (const side of [-1, 1]) {
    torso.prism(0.14, 0.17, 0.42, 0.4, 0.42, cardigan, { x: side * 0.24, y: 0.32, z: -0.01 });
  }
  torso.box(0.56, 0.44, 0.07, cardigan, { y: 0.32, z: -0.19 });
  torso.cyl(0.17, 0.2, 0.09, 0xfff3df, 8, { y: 0.52 }); // gola
  torso.ball(0.045, 0xf2b544, { y: 0.42, z: 0.21 }); // colar
  const bag = (fore) => {
    fore.box(0.3, 0.36, 0.14, 0xf2b544, { y: -0.62, z: 0.02 });
    fore.box(0.32, 0.07, 0.16, 0xd96c4f, { y: -0.46, z: 0.02 });
    fore.box(0.04, 0.16, 0.03, 0x8a5a2b, { x: -0.08, y: -0.4 });
    fore.box(0.04, 0.16, 0.03, 0x8a5a2b, { x: 0.08, y: -0.4 });
    fore.box(0.16, 0.12, 0.03, 0x2e7d7b, { y: -0.62, z: 0.1 }); // logo da sacola
  };
  const model = buildBody({
    skin,
    torso,
    head: buildHead({ skin, hair, style: 'bun', blush: true }),
    armL: armSegments({ sleeve: cardigan, skin }),
    armR: armSegments({ sleeve: cardigan, skin, accessory: bag }),
    legL: legSegments({ skin, shoe: 0x8a3b2e, skirt: true }),
    legR: legSegments({ skin, shoe: 0x8a3b2e, skirt: true }),
  });
  model.userData.kind = 'visitante-feminina';
  return model;
}

/** Visitante masculino: barba modelada, boina xadrez, paletó e pasta. */
export function createVisitorMale(palette = {}) {
  const skin = palette.skin ?? 0xd99e6a;
  const hair = palette.hair ?? 0x3a2418;
  const jacket = palette.jacket ?? 0x4a3b52;
  const trousers = palette.trousers ?? 0x3d4a6b;
  const torso = new Segment();
  torso.prism(0.5, 0.6, 0.62, 0.38, 0.42, jacket, { y: 0.28 });
  torso.prism(0.3, 0.42, 0.56, 0.05, 0.05, 0xfff3df, { y: 0.3, z: 0.2 }); // camisa
  for (const side of [-1, 1]) {
    torso.prism(0.13, 0.2, 0.4, 0.05, 0.05, jacket, { x: side * 0.17, y: 0.38, z: 0.21, rz: side * 0.22 }); // lapela
    torso.box(0.13, 0.05, 0.03, jacket, { x: side * 0.2, y: 0.08, z: 0.2 }); // bolso
  }
  torso.box(0.09, 0.34, 0.04, 0xb9502f, { y: 0.36, z: 0.235 }); // gravata
  torso.cyl(0.27, 0.28, 0.08, 0x2e2119, 8, { y: -0.02, sz: 0.78 }); // cinto
  const briefcase = (fore) => {
    fore.box(0.44, 0.34, 0.13, 0x7a4a2b, { y: -0.66, z: 0.02 });
    fore.box(0.46, 0.08, 0.15, 0x5a341e, { y: -0.52, z: 0.02 });
    fore.box(0.05, 0.14, 0.04, 0x3a2418, { x: -0.1, y: -0.42 });
    fore.box(0.05, 0.14, 0.04, 0x3a2418, { x: 0.1, y: -0.42 });
    fore.box(0.09, 0.07, 0.03, 0xf2b544, { y: -0.56, z: 0.1 }); // fecho
  };
  const model = buildBody({
    skin,
    torso,
    head: buildHead({ skin, hair, style: 'short', beard: hair, hat: 'flatcap' }),
    armL: armSegments({ sleeve: jacket, skin, cuff: 0xfff3df }),
    armR: armSegments({ sleeve: jacket, skin, cuff: 0xfff3df, accessory: briefcase }),
    legL: legSegments({ pants: trousers, shoe: 0x2e2119 }),
    legR: legSegments({ pants: trousers, shoe: 0x2e2119 }),
  });
  model.userData.kind = 'visitante-masculino';
  return model;
}

/** Funcionária de loja: uniforme identificável, avental listrado, crachá. */
export function createEmployeeFemale(palette = {}) {
  const skin = palette.skin ?? 0xa96b42;
  const hair = palette.hair ?? 0x1c130d;
  const uniform = palette.uniform ?? 0x2e7d7b;
  const torso = new Segment();
  torso.prism(0.48, 0.56, 0.6, 0.36, 0.4, uniform, { y: 0.28 });
  torso.cyl(0.16, 0.19, 0.09, 0x1f5c5a, 8, { y: 0.56 }); // gola polo
  torso.box(0.07, 0.3, 0.03, 0x1f5c5a, { y: 0.42, z: 0.21 }); // abotoamento
  // Avental listrado com bolso e alças.
  torso.addTextured(prismGeometry(0.46, 0.4, 0.66, 0.05, 0.05),
    patternMaterial('stripes', '#fff3df', '#2e7d7b'), { y: 0.12, z: 0.2 });
  torso.box(0.2, 0.16, 0.03, 0xf2b544, { y: -0.08, z: 0.24 }); // bolso do avental
  for (const side of [-1, 1]) {
    torso.box(0.06, 0.3, 0.03, 0x1f5c5a, { x: side * 0.15, y: 0.48, z: 0.19, rz: side * 0.3 });
  }
  // Crachá com foto e nome (identificação da função).
  torso.box(0.13, 0.18, 0.025, 0xffffff, { x: 0.17, y: 0.42, z: 0.23, rz: -0.08 });
  torso.box(0.09, 0.07, 0.012, 0xe94f64, { x: 0.17, y: 0.46, z: 0.245, rz: -0.08 });
  torso.box(0.09, 0.025, 0.012, 0x4a4a52, { x: 0.17, y: 0.38, z: 0.245, rz: -0.08 });
  const model = buildBody({
    skin,
    torso,
    head: buildHead({ skin, hair, style: 'ponytail', blush: true }),
    armL: armSegments({ sleeve: uniform, skin, cuff: 0xfff3df }),
    armR: armSegments({ sleeve: uniform, skin, cuff: 0xfff3df }),
    legL: legSegments({ pants: 0x37474f, shoe: 0xffffff, sock: 0xe94f64 }),
    legR: legSegments({ pants: 0x37474f, shoe: 0xffffff, sock: 0xe94f64 }),
  });
  model.userData.kind = 'funcionaria';
  return model;
}

/** Segurança: uniforme azul-marinho, quepe com brasão, óculos, rádio e cinto. */
export function createSecurityGuard(palette = {}) {
  const skin = palette.skin ?? 0x7a4a2b;
  const hair = palette.hair ?? 0x14100c;
  const navy = 0x24365e;
  const torso = new Segment();
  torso.prism(0.54, 0.64, 0.62, 0.4, 0.44, navy, { y: 0.28 });
  torso.prism(0.26, 0.38, 0.5, 0.05, 0.05, 0xdfe9f5, { y: 0.34, z: 0.21 }); // camisa
  torso.box(0.09, 0.42, 0.04, 0x182740, { y: 0.34, z: 0.245 }); // gravata
  for (const side of [-1, 1]) {
    torso.box(0.2, 0.07, 0.16, 0xf2b544, { x: side * 0.24, y: 0.58 }); // dragonas
    torso.box(0.14, 0.12, 0.03, navy, { x: side * 0.2, y: 0.18, z: 0.21 }); // bolsos
  }
  torso.ball(0.06, 0xf2b544, { x: -0.19, y: 0.44, z: 0.22, sz: 0.4 }); // distintivo
  torso.box(0.12, 0.05, 0.02, 0xffffff, { x: 0.19, y: 0.44, z: 0.22 }); // plaqueta
  // Cinto de utilidades: fivela, pochete, lanterna.
  torso.cyl(0.29, 0.3, 0.1, 0x1c222b, 8, { y: -0.03, sz: 0.8 });
  torso.box(0.13, 0.08, 0.04, 0xf2b544, { y: -0.03, z: 0.24 });
  torso.box(0.16, 0.2, 0.1, 0x2f353b, { x: 0.3, y: -0.1, z: 0.05 });
  torso.cyl(0.04, 0.05, 0.18, 0xf2b544, 6, { x: -0.3, y: -0.12, z: 0.08 });
  // Rádio no ombro com antena.
  torso.box(0.09, 0.16, 0.06, 0x1c222b, { x: -0.3, y: 0.52, z: 0.14 });
  torso.cyl(0.012, 0.012, 0.22, 0x1c222b, 4, { x: -0.32, y: 0.68, z: 0.14, rz: 0.15 });
  const model = buildBody({
    skin,
    torso,
    head: buildHead({ skin, hair, style: 'short', hat: 'securitycap', sunglasses: true }),
    armL: armSegments({ sleeve: navy, skin, cuff: 0xf2b544 }),
    armR: armSegments({ sleeve: navy, skin, cuff: 0xf2b544 }),
    legL: legSegments({ pants: 0x1e2c4a, shoe: 0x14181f }),
    legR: legSegments({ pants: 0x1e2c4a, shoe: 0x14181f }),
  });
  model.scale.setScalar(1.04);
  model.userData.kind = 'seguranca';
  return model;
}

// ── Sedã ─────────────────────────────────────────────────────────────────────

function profileGeometry(points, depth, bevel = 0.03) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) shape.lineTo(x, y);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 1, steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function buildWheel(radius) {
  const group = new THREE.Group();
  const s = new Segment();
  s.cyl(radius, radius, 0.26, 0x1e2126, 14, { rx: Math.PI / 2 }); // pneu
  s.cyl(radius * 0.72, radius * 0.72, 0.27, 0xf4f1ea, 14, { rx: Math.PI / 2 }); // faixa branca
  s.cyl(radius * 0.52, radius * 0.52, 0.29, 0xc8d2dc, 10, { rx: Math.PI / 2 }); // calota
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    s.box(radius * 0.16, radius * 0.62, 0.3, 0x8fa3b5, {
      x: Math.cos(a) * radius * 0.3, y: Math.sin(a) * radius * 0.3, rz: a + Math.PI / 2,
    });
  }
  s.ball(radius * 0.2, 0xf2b544, { sz: 1.6 }); // centro dourado
  group.add(s.build());
  return group;
}

/**
 * Sedã clássico original: carroceria por perfil extrudado facetado (capô
 * longo, porta-malas definido), cabine de vidro com colunas, grade com
 * filetes, faróis duplos, lanternas, para-choques cromados, retrovisores,
 * maçanetas, friso lateral e rodas com pneu/faixa/calota/raios.
 * Aponta para +x, mesma convenção dos veículos atuais.
 */
export function createSedan(color = 0x2f6db3) {
  const car = new THREE.Group();
  const s = new Segment();
  const chrome = 0xd7e0e8;
  const darkChrome = 0x8fa3b5;
  // Carroceria: perfil lateral com capô, cintura e porta-malas.
  s.add(profileGeometry([
    [-2.05, 0.42], [-2.08, 0.92], [-1.95, 1.0], [-1.15, 1.04],
    [0.95, 1.02], [1.85, 0.94], [2.08, 0.78], [2.1, 0.45],
    [1.72, 0.34], [1.05, 0.34], [0.92, 0.52], [0.55, 0.52], [0.42, 0.34],
    [-0.95, 0.34], [-1.08, 0.52], [-1.45, 0.52], [-1.58, 0.34],
  ], 1.72, 0.035), color);
  // Cabine de vidro facetada + teto + colunas.
  s.add(profileGeometry([
    [-1.34, 1.0], [-1.02, 1.42], [-0.78, 1.48], [0.36, 1.48],
    [0.72, 1.4], [1.18, 1.02],
  ], 1.44, 0.03), 0x22384a);
  s.prism(1.24, 1.34, 0.08, 1.5, 1.44, color, { x: -0.2, y: 1.5 });
  for (const side of [-1, 1]) {
    s.box(0.09, 0.5, 0.06, color, { x: 0.66, y: 1.24, z: side * 0.73, rz: -0.62 }); // coluna A
    s.box(0.08, 0.5, 0.06, color, { x: -0.28, y: 1.24, z: side * 0.73 }); // coluna B
    s.box(0.12, 0.5, 0.06, color, { x: -1.08, y: 1.24, z: side * 0.73, rz: 0.5 }); // coluna C
    // Friso lateral cromado, maçanetas e retrovisor.
    s.box(3.7, 0.055, 0.03, chrome, { x: 0, y: 0.72, z: side * 0.9 });
    s.box(0.3, 0.045, 0.04, chrome, { x: 0.28, y: 0.94, z: side * 0.9 });
    s.box(0.3, 0.045, 0.04, chrome, { x: -0.62, y: 0.94, z: side * 0.9 });
    s.box(0.05, 0.05, 0.16, color, { x: 0.78, y: 1.18, z: side * 0.92 });
    s.prism(0.2, 0.16, 0.13, 0.07, 0.06, color, { x: 0.8, y: 1.24, z: side * 1.0 });
    s.box(0.03, 0.1, 0.12, 0xbfe0ee, { x: 0.71, y: 1.24, z: side * 1.0 });
    // Caixa de roda escura atrás da roda.
    s.cyl(0.47, 0.47, 0.06, 0x14181f, 12, { x: 1.28, y: 0.4, z: side * 0.86, rx: Math.PI / 2 });
    s.cyl(0.47, 0.47, 0.06, 0x14181f, 12, { x: -1.28, y: 0.4, z: side * 0.86, rx: Math.PI / 2 });
  }
  // Frente: grade com filetes, faróis duplos, para-choque cromado.
  s.box(0.08, 0.34, 0.92, 0x2b3540, { x: 2.1, y: 0.72 });
  for (let i = 0; i < 7; i++) {
    s.box(0.04, 0.3, 0.055, chrome, { x: 2.15, y: 0.72, z: -0.36 + i * 0.12 });
  }
  for (const side of [-1, 1]) {
    for (const dz of [0.58, 0.8]) {
      s.cyl(0.09, 0.1, 0.07, 0xfff2cf, 10, { x: 2.12, y: 0.78, z: side * dz, rx: 0, rz: Math.PI / 2 });
      s.cyl(0.115, 0.115, 0.04, chrome, 10, { x: 2.1, y: 0.78, z: side * dz, rz: Math.PI / 2 });
    }
    s.box(0.05, 0.09, 0.2, 0xf29b38, { x: 2.13, y: 0.56, z: side * 0.72 }); // seta
  }
  s.prism(0.22, 0.18, 0.2, 1.86, 1.8, chrome, { x: 2.14, y: 0.4 });
  s.box(0.06, 0.16, 0.5, 0xf4f1ea, { x: 2.26, y: 0.42 }); // placa
  // Traseira: faixa de lanternas, para-choque, escapamento.
  s.box(0.07, 0.17, 1.5, 0x8e2f26, { x: -2.1, y: 0.82 });
  for (const side of [-1, 1]) {
    s.box(0.05, 0.13, 0.42, 0xd64538, { x: -2.14, y: 0.82, z: side * 0.52 });
    s.box(0.05, 0.13, 0.16, 0xf4f1ea, { x: -2.14, y: 0.82, z: side * 0.18 });
  }
  s.prism(0.22, 0.18, 0.2, 1.86, 1.8, chrome, { x: -2.14, y: 0.42 });
  s.box(0.06, 0.16, 0.5, 0xf4f1ea, { x: -2.26, y: 0.44 });
  s.cyl(0.05, 0.055, 0.22, darkChrome, 8, { x: -2.2, y: 0.26, z: 0.55, rz: Math.PI / 2 });
  car.add(s.build());
  // Rodas articuladas (giram com a velocidade na Fase 2).
  const wheels = [];
  for (const sx of [-1.28, 1.28]) {
    for (const sz of [-0.86, 0.86]) {
      const wheel = buildWheel(0.4);
      wheel.position.set(sx, 0.4, sz);
      car.add(wheel);
      wheels.push(wheel);
    }
  }
  car.scale.setScalar(0.92);
  car.userData.kind = 'seda';
  car.userData.wheels = wheels;
  car.userData.wheelRadius = 0.4 * 0.92;
  return car;
}

// ── Animação ─────────────────────────────────────────────────────────────────

/** Pose de caminhada: pernas/braços em oposição, joelho/cotovelo e balanço. */
export function poseWalk(model, phase, intensity = 1) {
  const { hips, head, arms, legs } = model.userData.rig;
  const swing = Math.sin(phase) * 0.62 * intensity;
  legs[0].hip.rotation.x = swing;
  legs[1].hip.rotation.x = -swing;
  legs[0].knee.rotation.x = Math.max(0, -Math.cos(phase)) * 0.75 * intensity;
  legs[1].knee.rotation.x = Math.max(0, Math.cos(phase)) * 0.75 * intensity;
  arms[0].shoulder.rotation.x = -swing * 0.75;
  arms[1].shoulder.rotation.x = swing * 0.75;
  arms[0].elbow.rotation.x = -0.25 - Math.max(0, Math.sin(phase)) * 0.35 * intensity;
  arms[1].elbow.rotation.x = -0.25 - Math.max(0, -Math.sin(phase)) * 0.35 * intensity;
  hips.position.y = 1.02 + Math.abs(Math.cos(phase)) * 0.045 * intensity;
  hips.rotation.z = Math.sin(phase) * 0.045 * intensity;
  head.rotation.y = Math.sin(phase * 0.5) * 0.08;
}

/** Pose parada/respirando, com leve movimento de cabeça. */
export function poseIdle(model, time) {
  const { hips, head, arms, legs } = model.userData.rig;
  legs[0].hip.rotation.x = 0.04; legs[1].hip.rotation.x = -0.04;
  legs[0].knee.rotation.x = 0.03; legs[1].knee.rotation.x = 0.03;
  arms[0].shoulder.rotation.x = Math.sin(time * 1.4) * 0.05;
  arms[1].shoulder.rotation.x = -Math.sin(time * 1.4) * 0.05;
  arms[0].elbow.rotation.x = -0.18; arms[1].elbow.rotation.x = -0.18;
  hips.position.y = 1.02 + Math.sin(time * 2) * 0.008;
  hips.rotation.z = 0;
  head.rotation.y = Math.sin(time * 0.6) * 0.16;
}

/** Pose de atendimento: um braço acena/aponta, outro apoiado. */
export function poseAttend(model, time) {
  poseIdle(model, time);
  const { arms } = model.userData.rig;
  arms[1].shoulder.rotation.x = -0.9 + Math.sin(time * 3.2) * 0.18;
  arms[1].elbow.rotation.x = -0.5 + Math.cos(time * 3.2) * 0.3;
  arms[0].elbow.rotation.x = -0.7;
}

/** Gira as rodas do veículo conforme a distância percorrida. */
export function rollWheels(vehicle, distance) {
  const angle = distance / vehicle.userData.wheelRadius;
  for (const wheel of vehicle.userData.wheels) wheel.rotation.z -= angle;
}

// ── Métricas ─────────────────────────────────────────────────────────────────

/** Malhas (draw calls) e triângulos de um modelo, para o orçamento da Fase 2. */
export function modelStats(root) {
  let meshes = 0;
  let triangles = 0;
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    meshes += 1;
    const count = obj.geometry.index?.count ?? obj.geometry.attributes.position.count;
    triangles += Math.round(count / 3);
  });
  return { meshes, triangles };
}

// ── Fase 2: personagens variados ─────────────────────────────────────────────

export const SKIN_TONES = [0xf2c79b, 0xd99e6a, 0xa96b42, 0x7a4a2b, 0xffd9b3, 0x5c3a22];
export const HAIR_COLORS = [0x3a2a1c, 0x14100c, 0x8a5a2b, 0xd9b26a, 0xb0b0b0, 0xe94f64, 0x6b4a8a];
const TOP_COLORS = [0xe94f64, 0x3a9ad9, 0xf2b544, 0x2e7d7b, 0xb388eb, 0xf2785c, 0x7cc464, 0xffffff, 0x4a3b52, 0xd95f4b];
const BOTTOM_COLORS = [0x3d4a6b, 0x77502f, 0x4a4a52, 0x8a5a7a, 0x2e5c5a, 0x24365e, 0x9a6a44];
const hexCss = (hex) => `#${hex.toString(16).padStart(6, '0')}`;
const pick = (rand, list) => list[Math.floor(rand() * list.length) % list.length];

/** Sacola de compras reutilizável (acessório de antebraço). */
function shoppingBag(color, logo) {
  return (fore) => {
    fore.box(0.3, 0.36, 0.14, color, { y: -0.62, z: 0.02 });
    fore.box(0.32, 0.07, 0.16, logo, { y: -0.46, z: 0.02 });
    fore.box(0.04, 0.16, 0.03, 0x8a5a2b, { x: -0.08, y: -0.4 });
    fore.box(0.04, 0.16, 0.03, 0x8a5a2b, { x: 0.08, y: -0.4 });
    fore.box(0.16, 0.12, 0.03, logo, { y: -0.62, z: 0.1 });
  };
}

/**
 * Personagem genérico vestível: tronco/roupa em camadas conforme o
 * arquétipo, sem virar cópia com cor trocada — cada tipo tem silhueta,
 * cabelo, acessório e proporção próprios.
 */
function dressCharacter({ skin, hair, hairStyle, hat = null, beard = null, blush = false,
  sunglasses = false, torso, sleeve, pants = null, skirt = false, shoe = 0x3a2e26,
  sock = null, accessory = null, scale = 1, stoop = 0, kind }) {
  const model = buildBody({
    skin,
    torso,
    head: buildHead({ skin, hair, style: hairStyle, hat, beard, blush, sunglasses }),
    armL: armSegments({ sleeve, skin }),
    armR: armSegments({ sleeve, skin, accessory }),
    legL: legSegments({ pants, skin, shoe, sock, skirt }),
    legR: legSegments({ pants, skin, shoe, sock, skirt }),
  });
  model.scale.setScalar(scale);
  if (stoop) model.userData.rig.hips.rotation.x = stoop;
  model.userData.stoop = stoop;
  // Sombra só de tronco/cabeça: membros fora do passe de sombra (draw calls).
  for (const limb of [...model.userData.rig.arms.flatMap((a) => [a.shoulder]),
    ...model.userData.rig.legs.map((l) => l.hip)]) {
    limb.traverse((obj) => { if (obj.isMesh) obj.castShadow = false; });
  }
  model.userData.kind = kind;
  model.userData.baseScale = scale;
  return model;
}

function casualTorso(top, accent) {
  const torso = new Segment();
  torso.prism(0.48, 0.58, 0.6, 0.36, 0.4, top, { y: 0.28 });
  torso.box(0.5, 0.1, 0.38, accent, { y: 0.02 }); // barra da camiseta
  torso.cyl(0.15, 0.18, 0.08, accent, 8, { y: 0.58 }); // gola
  torso.box(0.2, 0.2, 0.03, accent, { y: 0.36, z: 0.21 }); // estampa
  return torso;
}

function hoodieTorso(top, accent) {
  const torso = new Segment();
  torso.prism(0.52, 0.6, 0.62, 0.4, 0.44, top, { y: 0.28 });
  torso.ball(0.24, top, { y: 0.56, z: -0.16, sy: 0.8 }); // capuz caído
  torso.box(0.34, 0.2, 0.05, accent, { y: 0.06, z: 0.21 }); // bolso canguru
  for (const side of [-1, 1]) {
    torso.cyl(0.018, 0.018, 0.22, 0xffffff, 4, { x: side * 0.09, y: 0.46, z: 0.23 }); // cordões
  }
  // Mochila nas costas com alças.
  torso.prism(0.44, 0.38, 0.56, 0.2, 0.16, accent, { y: 0.3, z: -0.32 });
  torso.box(0.3, 0.24, 0.06, top, { y: 0.16, z: -0.44 });
  for (const side of [-1, 1]) {
    torso.box(0.07, 0.44, 0.03, accent, { x: side * 0.2, y: 0.36, z: 0.21, rz: side * 0.18 });
  }
  return torso;
}

function dressTorso(dressHex, cardigan, pattern) {
  const torso = new Segment();
  torso.addTextured(
    new THREE.CylinderGeometry(0.24, 0.46, 0.62, 9, 1, true),
    patternMaterial(pattern, hexCss(dressHex), '#fff3df'),
    { y: -0.18 },
  );
  torso.prism(0.44, 0.52, 0.34, 0.34, 0.38, dressHex, { y: 0.3 });
  torso.cyl(0.26, 0.25, 0.09, 0x5a3a26, 9, { y: 0.14 });
  torso.box(0.11, 0.07, 0.04, 0xf2b544, { y: 0.14, z: 0.26 });
  for (const side of [-1, 1]) {
    torso.prism(0.14, 0.17, 0.42, 0.4, 0.42, cardigan, { x: side * 0.24, y: 0.32, z: -0.01 });
  }
  torso.box(0.56, 0.44, 0.07, cardigan, { y: 0.32, z: -0.19 });
  torso.cyl(0.17, 0.2, 0.09, 0xfff3df, 8, { y: 0.52 });
  return torso;
}

function suitTorso(suit, shirt, tie) {
  const torso = new Segment();
  torso.prism(0.5, 0.6, 0.62, 0.38, 0.42, suit, { y: 0.28 });
  torso.prism(0.3, 0.42, 0.56, 0.05, 0.05, shirt, { y: 0.3, z: 0.2 });
  for (const side of [-1, 1]) {
    torso.prism(0.13, 0.2, 0.4, 0.05, 0.05, suit, { x: side * 0.17, y: 0.38, z: 0.21, rz: side * 0.22 });
    torso.box(0.13, 0.05, 0.03, suit, { x: side * 0.2, y: 0.08, z: 0.2 });
  }
  if (tie) torso.box(0.09, 0.34, 0.04, tie, { y: 0.36, z: 0.235 });
  torso.cyl(0.27, 0.28, 0.08, 0x2e2119, 8, { y: -0.02, sz: 0.78 });
  return torso;
}

/**
 * Visitante variado a partir de um gerador determinístico: adulta de
 * vestido, adulto de paletó/barba, casual de camiseta/boné, adolescente de
 * moletom/mochila, criança, idosa de coque cinza/chapéu e idoso de bengala.
 * `archetype` força o tipo (famílias/atrações infantis).
 */
export function createVisitorVariant(rand, archetype = null) {
  const skin = pick(rand, SKIN_TONES);
  const hair = pick(rand, HAIR_COLORS);
  const top = pick(rand, TOP_COLORS);
  const accent = pick(rand, TOP_COLORS);
  const bottom = pick(rand, BOTTOM_COLORS);
  const roll = rand();
  const type = archetype ?? (roll < 0.22 ? 'adulta-vestido'
    : roll < 0.4 ? 'adulto-paleto'
      : roll < 0.62 ? 'casual'
        : roll < 0.74 ? 'adolescente'
          : roll < 0.84 ? 'crianca'
            : roll < 0.92 ? 'idosa' : 'idoso');
  const bag = rand() > 0.45 ? shoppingBag(pick(rand, TOP_COLORS), pick(rand, TOP_COLORS)) : null;
  if (type === 'adulta-vestido') {
    return dressCharacter({
      skin, hair, hairStyle: pick(rand, ['bun', 'long', 'ponytail', 'curly']), blush: true,
      torso: dressTorso(top, accent, pick(rand, ['dots', 'check', 'stripes'])),
      sleeve: accent, skirt: true, shoe: pick(rand, BOTTOM_COLORS),
      accessory: bag, scale: 0.95 + rand() * 0.08, kind: type,
    });
  }
  if (type === 'adulto-paleto') {
    const bearded = rand() > 0.4;
    return dressCharacter({
      skin, hair, hairStyle: pick(rand, ['short', 'bald', 'curly']),
      beard: bearded ? hair : null, hat: rand() > 0.55 ? 'flatcap' : null,
      torso: suitTorso(pick(rand, [0x4a3b52, 0x37474f, 0x5a3a26, 0x2e4a5a]), 0xfff3df, pick(rand, TOP_COLORS)),
      sleeve: 0x4a3b52, pants: bottom, shoe: 0x2e2119,
      accessory: bag, scale: 0.98 + rand() * 0.1, kind: type,
    });
  }
  if (type === 'adolescente') {
    return dressCharacter({
      skin, hair: pick(rand, [...HAIR_COLORS, 0x3a9ad9, 0x7cc464]),
      hairStyle: pick(rand, ['short', 'curly', 'mohawk', 'ponytail']),
      hat: rand() > 0.6 ? `cap:${hexCss(accent).slice(1)}` : null,
      torso: hoodieTorso(top, accent), sleeve: top, pants: bottom,
      shoe: 0xffffff, sock: accent, scale: 0.84 + rand() * 0.06, kind: type,
    });
  }
  if (type === 'crianca') {
    const girl = rand() > 0.5;
    return dressCharacter({
      skin, hair, hairStyle: girl ? pick(rand, ['ponytail', 'curly', 'bun']) : pick(rand, ['short', 'curly']),
      blush: true, hat: rand() > 0.7 ? `cap:${hexCss(accent).slice(1)}` : null,
      torso: casualTorso(top, accent), sleeve: top, pants: bottom,
      shoe: accent, sock: 0xffffff, scale: 0.6 + rand() * 0.08, kind: type,
    });
  }
  if (type === 'idosa') {
    return dressCharacter({
      skin, hair: 0xd8d8d8, hairStyle: 'bun', blush: true,
      hat: rand() > 0.5 ? 'sunhat' : null,
      torso: dressTorso(pick(rand, [0x8a5a7a, 0x5a7a8a, 0x7a8a5a]), 0xfff3df, 'check'),
      sleeve: 0xfff3df, skirt: true, shoe: 0x4a3a2e,
      accessory: bag, scale: 0.9, stoop: 0.1, kind: type,
    });
  }
  if (type === 'idoso') {
    const cane = (fore) => {
      fore.cyl(0.025, 0.025, 0.95, 0x7a4a2b, 5, { y: -0.85, z: 0.1, rx: 0.12 });
      fore.ball(0.05, 0xf2b544, { y: -0.4, z: 0.04 });
    };
    return dressCharacter({
      skin, hair: 0xd8d8d8, hairStyle: 'bald', beard: rand() > 0.5 ? 0xd8d8d8 : null,
      hat: 'flatcap',
      torso: suitTorso(0x6b5a4a, 0xfff3df, null), sleeve: 0x6b5a4a,
      pants: 0x4a4a52, shoe: 0x2e2119, accessory: cane, scale: 0.93, stoop: 0.14, kind: type,
    });
  }
  // casual
  const female = rand() > 0.5;
  return dressCharacter({
    skin, hair, hairStyle: female ? pick(rand, ['long', 'ponytail', 'curly']) : pick(rand, ['short', 'curly', 'mohawk']),
    blush: female, hat: rand() > 0.55 ? `cap:${hexCss(accent).slice(1)}` : null,
    sunglasses: rand() > 0.8,
    torso: casualTorso(top, accent), sleeve: top, pants: bottom,
    shoe: 0xffffff, sock: accent, accessory: bag,
    scale: 0.94 + rand() * 0.12, kind: 'casual',
  });
}

export const VISITOR_ARCHETYPES = Object.freeze([
  'adulta-vestido', 'adulto-paleto', 'casual', 'adolescente', 'crianca', 'idosa', 'idoso',
]);

// ── Etapa 25: visitantes especiais reconhecíveis ─────────────────────────
// Cada categoria tem silhueta e acessório próprios (não é o mesmo modelo
// recolorido): VIP sofisticado de bolsa dourada, frequente confortável com
// sacola, influenciador moderno de celular com ring light, empresário social
// de maleta, celebridade marcante de óculos escuros e microfone, turista de
// mochila/câmera/chapéu e família (adulto + criança ao lado, no pool).
// Mesma identidade low-poly da Etapa 22 e mesmo orçamento de malhas de um
// visitante comum (segmentos fundidos + LOD distante de 1 malha).

export const SPECIAL_MODELS = Object.freeze([
  'vip-f', 'vip-m', 'frequente-f', 'frequente-m',
  'influenciador-f', 'influenciador-m', 'empresario-f', 'empresario-m',
  'celebridade-f', 'celebridade-m', 'turista-f', 'turista-m', 'familia',
]);

const goldBag = (fore) => {
  fore.box(0.3, 0.26, 0.13, 0xf2b544, { y: -0.6, z: 0.03 });
  fore.box(0.32, 0.06, 0.15, 0x8a5a2b, { y: -0.46, z: 0.03 });
  fore.box(0.05, 0.18, 0.03, 0x8a5a2b, { x: -0.09, y: -0.38 });
  fore.box(0.05, 0.18, 0.03, 0x8a5a2b, { x: 0.09, y: -0.38 });
  fore.ball(0.045, 0xfff3df, { y: -0.58, z: 0.11 });
};

const phoneRing = (fore) => {
  // Celular com ring light: o acessório que denuncia o influenciador.
  fore.box(0.13, 0.24, 0.03, 0x22242e, { y: -0.52, z: 0.1, rx: -0.3 });
  fore.box(0.1, 0.2, 0.012, 0xbfe3ff, { y: -0.52, z: 0.125, rx: -0.3 });
  fore.cyl(0.11, 0.11, 0.025, 0xffffff, 12, { y: -0.4, z: 0.12, rx: Math.PI / 2 - 0.3 });
  fore.cyl(0.085, 0.085, 0.03, 0x22242e, 12, { y: -0.4, z: 0.12, rx: Math.PI / 2 - 0.3 });
};

const briefcase = (fore) => {
  fore.box(0.42, 0.34, 0.13, 0x3a2a1e, { y: -0.72, z: 0.02 });
  fore.box(0.44, 0.05, 0.15, 0xf2b544, { y: -0.58, z: 0.02 });
  fore.box(0.18, 0.05, 0.04, 0x22242e, { y: -0.5, z: 0.02 });
  fore.box(0.1, 0.08, 0.03, 0xf2b544, { y: -0.72, z: 0.1 });
};

const starMic = (fore) => {
  fore.cyl(0.03, 0.035, 0.3, 0x22242e, 6, { y: -0.55, z: 0.08, rx: 0.5 });
  fore.ball(0.09, 0xf2b544, { y: -0.4, z: 0.15 });
  fore.box(0.16, 0.16, 0.03, 0xffffff, { y: -0.52, z: 0.12, rx: 0.5, rz: Math.PI / 4 });
};

const cameraKit = (fore) => {
  fore.box(0.24, 0.17, 0.14, 0x22242e, { y: -0.58, z: 0.1 });
  fore.cyl(0.07, 0.08, 0.12, 0x3a3f4a, 9, { y: -0.58, z: 0.2, rx: Math.PI / 2 });
  fore.cyl(0.045, 0.045, 0.02, 0xbfe3ff, 9, { y: -0.58, z: 0.27, rx: Math.PI / 2 });
  fore.box(0.07, 0.05, 0.05, 0xf2b544, { x: 0.07, y: -0.47, z: 0.1 });
};

function galaTorso(primary, accent) {
  // Vestido de gala longo e brilhante com faixa dourada (celebridade/VIP).
  const torso = new Segment();
  torso.addTextured(
    new THREE.CylinderGeometry(0.23, 0.52, 0.78, 9, 1, true),
    patternMaterial('stripes', hexCss(primary), '#fff3df'),
    { y: -0.26 },
  );
  torso.prism(0.42, 0.5, 0.34, 0.33, 0.37, primary, { y: 0.3 });
  torso.cyl(0.25, 0.24, 0.1, accent, 9, { y: 0.15 });
  torso.ball(0.06, accent, { y: 0.48, z: 0.2 });
  torso.cyl(0.16, 0.19, 0.08, accent, 8, { y: 0.53 });
  return torso;
}

function blazerTorso(primary, accent) {
  // Blazer aberto com blusa e colar (empresária/VIP moderna).
  const torso = new Segment();
  torso.prism(0.48, 0.56, 0.62, 0.37, 0.41, primary, { y: 0.28 });
  torso.prism(0.26, 0.38, 0.54, 0.05, 0.05, 0xfff3df, { y: 0.3, z: 0.2 });
  for (const side of [-1, 1]) {
    torso.prism(0.12, 0.18, 0.42, 0.05, 0.05, primary, { x: side * 0.16, y: 0.38, z: 0.21, rz: side * 0.2 });
  }
  torso.ball(0.05, accent, { y: 0.44, z: 0.24 });
  torso.cyl(0.26, 0.27, 0.08, accent, 8, { y: -0.02, sz: 0.78 });
  return torso;
}

function streetTorso(primary, accent) {
  // Jaqueta street com zíper e faixa lateral (influenciador/celebridade).
  const torso = new Segment();
  torso.prism(0.5, 0.58, 0.62, 0.39, 0.43, primary, { y: 0.28 });
  torso.box(0.06, 0.56, 0.03, accent, { y: 0.28, z: 0.22 });
  torso.box(0.52, 0.1, 0.41, accent, { y: 0.04 });
  for (const side of [-1, 1]) {
    torso.box(0.05, 0.4, 0.03, accent, { x: side * 0.22, y: 0.34, z: 0.21 });
  }
  torso.cyl(0.17, 0.2, 0.1, accent, 8, { y: 0.57 });
  return torso;
}

/**
 * Modelo de um visitante especial nomeado a partir do `look` salvo na
 * definição da pessoa (pele/cabelo/roupa fixos = a mesma pessoa sempre).
 */
export function createSpecialVisitorVariant(look = {}) {
  const {
    model = 'frequente-f', skin = 0xe8b48c, hair = 0x3a2a1e,
    hairStyle = 'long', primary = 0x8a5aa8, accent = 0xf2b544,
  } = look;
  const female = model.endsWith('-f') || model === 'familia';
  const base = {
    skin, hair, hairStyle, blush: female, kind: `especial:${model}`,
  };
  switch (model) {
    case 'vip-f':
      return dressCharacter({
        ...base, torso: galaTorso(primary, accent), sleeve: primary,
        skirt: true, shoe: accent, accessory: goldBag, scale: 1.0,
      });
    case 'vip-m':
      return dressCharacter({
        ...base, beard: hair, torso: suitTorso(primary, 0xfff3df, accent),
        sleeve: primary, pants: 0x2e2a33, shoe: 0x1e1a16,
        accessory: goldBag, scale: 1.04,
      });
    case 'empresario-f':
      return dressCharacter({
        ...base, torso: blazerTorso(primary, accent), sleeve: primary,
        pants: 0x33303a, shoe: 0x1e1a16, accessory: briefcase, scale: 1.0,
      });
    case 'empresario-m':
      return dressCharacter({
        ...base, beard: hair, torso: suitTorso(primary, 0xfff3df, accent),
        sleeve: primary, pants: 0x2e3440, shoe: 0x1e1a16,
        accessory: briefcase, scale: 1.03,
      });
    case 'influenciador-f':
    case 'influenciador-m':
      return dressCharacter({
        ...base, hat: model === 'influenciador-m' ? `cap:${hexCss(accent).slice(1)}` : null,
        torso: streetTorso(primary, accent), sleeve: primary,
        pants: 0x3a4252, shoe: 0xffffff, sock: accent,
        accessory: phoneRing, scale: 0.97,
      });
    case 'celebridade-f':
      return dressCharacter({
        ...base, sunglasses: true, torso: galaTorso(primary, accent),
        sleeve: primary, skirt: true, shoe: accent, accessory: starMic, scale: 1.02,
      });
    case 'celebridade-m':
      return dressCharacter({
        ...base, sunglasses: true, beard: hair,
        torso: streetTorso(primary, accent), sleeve: primary,
        pants: 0x22242e, shoe: accent, accessory: starMic, scale: 1.05,
      });
    case 'turista-f':
    case 'turista-m':
      return dressCharacter({
        ...base, hat: 'sunhat', sunglasses: true,
        torso: hoodieTorso(primary, accent), sleeve: primary,
        pants: 0x8a7a5a, shoe: 0x5a4632, sock: 0xffffff,
        accessory: cameraKit, scale: 0.99,
      });
    case 'familia':
      return dressCharacter({
        ...base, torso: casualTorso(primary, accent), sleeve: primary,
        pants: 0x4a5a6b, shoe: 0xffffff, sock: accent,
        accessory: shoppingBag(accent, primary), scale: 0.98,
      });
    case 'frequente-m':
      return dressCharacter({
        ...base, beard: hairStyle === 'bald' ? hair : null,
        hat: hairStyle === 'bald' ? 'flatcap' : null,
        torso: casualTorso(primary, accent), sleeve: primary,
        pants: 0x5a5148, shoe: 0x3a2e26,
        accessory: shoppingBag(primary, accent), scale: 0.98,
      });
    case 'frequente-f':
    default:
      return dressCharacter({
        ...base,
        torso: dressTorso(primary, 0xfff3df, 'dots'), sleeve: 0xfff3df,
        skirt: true, shoe: 0x4a3a2e,
        accessory: shoppingBag(accent, primary), scale: 0.95,
      });
  }
}

// ── Fase 2: funcionários por função ──────────────────────────────────────────

function uniformTorso(uniform, accent, { apron = false, vest = false, badgeTier = 0 } = {}) {
  const torso = new Segment();
  torso.prism(0.5, 0.58, 0.6, 0.38, 0.42, uniform, { y: 0.28 });
  torso.cyl(0.16, 0.19, 0.09, accent, 8, { y: 0.56 }); // gola
  torso.box(0.07, 0.3, 0.03, accent, { y: 0.42, z: 0.21 });
  if (apron) {
    torso.addTextured(prismGeometry(0.46, 0.4, 0.66, 0.05, 0.05),
      patternMaterial('stripes', '#fff3df', hexCss(uniform)), { y: 0.12, z: 0.2 });
    torso.box(0.2, 0.16, 0.03, accent, { y: -0.08, z: 0.24 });
    for (const side of [-1, 1]) {
      torso.box(0.06, 0.3, 0.03, accent, { x: side * 0.15, y: 0.48, z: 0.19, rz: side * 0.3 });
    }
  }
  if (vest) {
    for (const side of [-1, 1]) {
      torso.prism(0.2, 0.24, 0.58, 0.42, 0.44, accent, { x: side * 0.19, y: 0.28 });
    }
    torso.box(0.56, 0.08, 0.44, 0xd8dee2, { y: 0.18 }); // faixa refletiva
  }
  // Crachá com foto; carreira (Etapa 21): especialista prata, supervisor+ ouro.
  torso.box(0.13, 0.18, 0.025, 0xffffff, { x: 0.17, y: 0.42, z: 0.23, rz: -0.08 });
  torso.box(0.09, 0.07, 0.012, uniform, { x: 0.17, y: 0.46, z: 0.245, rz: -0.08 });
  if (badgeTier >= 3) {
    torso.ball(badgeTier >= 4 ? 0.075 : 0.06, badgeTier >= 4 ? 0xf2b544 : 0xd9dee6,
      { x: -0.19, y: 0.44, z: 0.22, sz: 0.45 });
  }
  return torso;
}

/**
 * Funcionário low-poly por função, com uniforme identificável e elementos
 * da carreira. `role`: atendente, vendedor, caixa, supervisor, gerente,
 * seguranca, limpeza, manutencao, supervisao, atendimento, entregador.
 */
export function createStaffVariant(role, seed = 1, options = {}) {
  const rand = (() => {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a * 16807) % 2147483647;
      return (a % 10000) / 10000;
    };
  })();
  const skin = options.skin ?? pick(rand, SKIN_TONES);
  const hair = options.hair ?? pick(rand, HAIR_COLORS.slice(0, 5));
  const female = options.female ?? rand() > 0.5;
  const hairStyle = female ? pick(rand, ['ponytail', 'bun', 'long', 'curly']) : pick(rand, ['short', 'curly', 'bald']);
  const badgeTier = options.careerTier ?? 0;
  const uniformHex = options.uniform
    ? Number.parseInt(String(options.uniform).replace('#', ''), 16)
    : null;
  const base = { skin, hair, hairStyle, blush: female, scale: 0.97 + rand() * 0.06 };
  if (role === 'seguranca') {
    const model = createSecurityGuard({ skin, hair });
    model.userData.kind = 'seguranca';
    model.userData.baseScale = model.scale.x;
    return model;
  }
  if (role === 'gerente') {
    const suit = uniformHex ?? 0x2f3a56;
    const accent = options.accent
      ? Number.parseInt(String(options.accent).replace('#', ''), 16) : 0xb9502f;
    const model = dressCharacter({
      ...base, scale: 1.03,
      torso: suitTorso(suit, 0xffffff, accent), sleeve: suit,
      pants: suit, shoe: 0x1c222b, kind: 'gerente',
    });
    // Crachá dourado de gerente.
    const badge = new Segment();
    badge.ball(0.07, 0xf2b544, { x: -0.19, y: 0.44, z: 0.22, sz: 0.45 });
    model.userData.rig.hips.add(badge.build());
    return model;
  }
  if (role === 'supervisor' || role === 'supervisao') {
    const uniform = uniformHex ?? 0x7a5fb0;
    const clipboard = (fore) => {
      fore.box(0.4, 0.54, 0.05, 0x8a5a2b, { y: -0.62, z: 0.08, rx: -0.3 });
      fore.box(0.32, 0.44, 0.02, 0xffffff, { y: -0.62, z: 0.12, rx: -0.3 });
      fore.box(0.14, 0.05, 0.03, 0xd8dee2, { y: -0.38, z: 0.05, rx: -0.3 });
    };
    return dressCharacter({
      ...base, hat: `cap:${hexCss(uniform).slice(1)}`,
      torso: uniformTorso(uniform, 0x4a3a6b, { badgeTier: Math.max(4, badgeTier) }),
      sleeve: uniform, pants: 0x37474f, shoe: 0xffffff, accessory: clipboard, kind: role,
    });
  }
  if (role === 'limpeza' || role === 'limpeza-manutencao') {
    const uniform = uniformHex ?? 0x2e8b6e;
    const broom = (fore) => {
      fore.cyl(0.028, 0.028, 1.3, 0x9a6a44, 5, { y: -0.95, z: 0.16, rx: 0.28 });
      fore.box(0.44, 0.2, 0.13, 0xf2d06b, { y: -1.52, z: 0.34 });
      fore.box(0.44, 0.07, 0.15, 0x2e8b6e, { y: -1.42, z: 0.32 });
    };
    return dressCharacter({
      ...base, hat: `cap:${hexCss(uniform).slice(1)}`,
      torso: uniformTorso(uniform, 0x1f6b52, { vest: true, badgeTier }),
      sleeve: uniform, pants: 0x2e4a42, shoe: 0xffffff, accessory: broom, kind: 'limpeza',
    });
  }
  if (role === 'manutencao') {
    const uniform = uniformHex ?? 0xe07b2a;
    const toolbox = (fore) => {
      fore.box(0.56, 0.32, 0.28, 0xc0392b, { y: -0.72, z: 0.02 });
      fore.box(0.58, 0.07, 0.3, 0x7b241c, { y: -0.58, z: 0.02 });
      fore.box(0.3, 0.05, 0.06, 0x7b241c, { y: -0.5, z: 0.02 });
      fore.box(0.08, 0.07, 0.03, 0xf2b544, { y: -0.64, z: 0.17 });
    };
    return dressCharacter({
      ...base, hat: 'helmet',
      torso: uniformTorso(uniform, 0xb85c1a, { vest: true, badgeTier }),
      sleeve: uniform, pants: 0x4a4a52, shoe: 0x2e2119, accessory: toolbox, kind: 'manutencao',
    });
  }
  if (role === 'entregador') {
    const uniform = uniformHex ?? 0x3a6ad9;
    const parcel = (fore) => {
      fore.box(0.52, 0.42, 0.4, 0xc9a06a, { y: -0.66, z: 0.16 });
      fore.box(0.54, 0.08, 0.42, 0xa87f4a, { y: -0.48, z: 0.16 });
      fore.box(0.1, 0.44, 0.42, 0xe94f64, { y: -0.66, z: 0.16 }); // fita
      fore.box(0.2, 0.14, 0.02, 0xffffff, { x: 0.12, y: -0.62, z: 0.37 }); // etiqueta
    };
    return dressCharacter({
      ...base, hat: `cap:${hexCss(uniform).slice(1)}`,
      torso: uniformTorso(uniform, 0xf2b544, { vest: true }),
      sleeve: uniform, pants: 0x37474f, shoe: 0xffffff, accessory: parcel, kind: 'entregador',
    });
  }
  if (role === 'atendimento') {
    const uniform = uniformHex ?? 0xe94f64;
    const model = dressCharacter({
      ...base,
      torso: uniformTorso(uniform, 0xb93a4d, { badgeTier }),
      sleeve: uniform, pants: 0x37474f, shoe: 0xffffff, kind: 'atendimento',
    });
    // Headset de atendimento.
    const headset = new Segment();
    for (const side of [-1, 1]) {
      headset.ball(0.09, 0x24365e, { x: side * 0.22, y: 0.34, sx: 0.55 });
    }
    headset.cyl(0.02, 0.02, 0.3, 0x24365e, 4, { x: 0.14, y: 0.18, z: 0.16, rz: 1.0 });
    headset.ball(0.035, 0xe94f64, { x: 0.02, y: 0.12, z: 0.2 });
    model.userData.rig.head.add(headset.build());
    return model;
  }
  if (role === 'vendedor') {
    const uniform = uniformHex ?? 0xe2603f;
    return dressCharacter({
      ...base,
      torso: suitTorso(uniform, 0xfff3df, 0x37474f), sleeve: uniform,
      pants: 0x37474f, shoe: 0x2e2119, kind: 'vendedor',
    });
  }
  if (role === 'caixa') {
    const uniform = uniformHex ?? 0xd99a26;
    return dressCharacter({
      ...base, hat: 'visor',
      torso: uniformTorso(uniform, 0xa8741a, { vest: true, badgeTier }),
      sleeve: uniform, pants: 0x37474f, shoe: 0xffffff, kind: 'caixa',
    });
  }
  // atendente (padrão): uniforme + avental listrado + crachá.
  const uniform = uniformHex ?? 0x2e7d7b;
  return dressCharacter({
    ...base,
    torso: uniformTorso(uniform, 0x1f5c5a, { apron: true, badgeTier }),
    sleeve: uniform, pants: 0x37474f, shoe: 0xffffff, kind: 'atendente',
  });
}

export const STAFF_KINDS = Object.freeze([
  'atendente', 'vendedor', 'caixa', 'supervisor', 'gerente', 'seguranca',
  'limpeza', 'manutencao', 'supervisao', 'atendimento', 'entregador',
]);

// ── Fase 2: poses adicionais ─────────────────────────────────────────────────

/** Corrida: passada ampla, tronco inclinado, braços bombeando. */
export function poseRun(model, phase) {
  poseWalk(model, phase, 1.45);
  const { hips, arms } = model.userData.rig;
  hips.rotation.x = 0.22;
  arms[0].elbow.rotation.x = -1.15;
  arms[1].elbow.rotation.x = -1.15;
}

/** Sentado: quadril baixo, coxas para frente, canelas para baixo. */
export function poseSit(model, time) {
  const { hips, head, arms, legs } = model.userData.rig;
  hips.position.y = 0.58;
  hips.rotation.z = 0;
  for (const leg of legs) {
    leg.hip.rotation.x = -1.45;
    leg.knee.rotation.x = 1.4;
  }
  arms[0].shoulder.rotation.x = -0.55 + Math.sin(time * 2.1) * 0.14;
  arms[1].shoulder.rotation.x = -0.55 + Math.cos(time * 2.1) * 0.14;
  arms[0].elbow.rotation.x = -0.6;
  arms[1].elbow.rotation.x = -0.6;
  head.rotation.y = Math.sin(time * 0.7) * 0.2;
}

/** Conversando: gestos alternados e cabeça virando para o interlocutor. */
export function poseTalk(model, time) {
  poseIdle(model, time);
  const { head, arms } = model.userData.rig;
  arms[1].shoulder.rotation.x = -0.65 + Math.sin(time * 3.4) * 0.3;
  arms[1].elbow.rotation.x = -0.9 + Math.cos(time * 3.4) * 0.35;
  arms[0].shoulder.rotation.x = -0.3 + Math.cos(time * 2.6) * 0.18;
  head.rotation.y = 0.35 + Math.sin(time * 1.1) * 0.12;
  head.rotation.x = Math.sin(time * 2.2) * 0.05;
}

/** Esperando na fila: peso trocando de perna, olhando o celular. */
export function poseQueue(model, time) {
  poseIdle(model, time * 0.6);
  const { hips, head, arms, legs } = model.userData.rig;
  hips.position.x = Math.sin(time * 0.9) * 0.03;
  legs[0].hip.rotation.x = 0.1;
  legs[1].hip.rotation.x = -0.08;
  arms[0].shoulder.rotation.x = -0.55;
  arms[0].elbow.rotation.x = -1.15;
  arms[1].shoulder.rotation.x = -0.5;
  arms[1].elbow.rotation.x = -1.25;
  head.rotation.x = 0.38; // olhando para baixo (celular)
  head.rotation.y = Math.sin(time * 0.5) * 0.1;
}

/** Trabalhando: varrer/consertar/digitar conforme o tipo. */
export function poseWork(model, time, kind = 'atendente') {
  poseIdle(model, time);
  const { hips, head, arms } = model.userData.rig;
  if (kind === 'limpeza') {
    hips.rotation.x = 0.28;
    hips.rotation.y = Math.sin(time * 2.6) * 0.3;
    arms[0].shoulder.rotation.x = -0.7 + Math.sin(time * 2.6) * 0.35;
    arms[1].shoulder.rotation.x = -0.45 + Math.sin(time * 2.6) * 0.35;
    arms[0].elbow.rotation.x = -0.4;
    arms[1].elbow.rotation.x = -0.7;
    head.rotation.x = 0.3;
  } else if (kind === 'manutencao') {
    hips.rotation.x = 0.35;
    arms[1].shoulder.rotation.x = -0.9 + Math.sin(time * 5) * 0.3;
    arms[1].elbow.rotation.x = -0.6 + Math.cos(time * 5) * 0.3;
    arms[0].shoulder.rotation.x = -0.5;
    head.rotation.x = 0.4;
  } else if (kind === 'caixa') {
    arms[0].shoulder.rotation.x = -0.8 + Math.sin(time * 4.4) * 0.2;
    arms[1].shoulder.rotation.x = -0.8 + Math.cos(time * 4.4) * 0.2;
    arms[0].elbow.rotation.x = -0.5;
    arms[1].elbow.rotation.x = -0.5;
    head.rotation.y = Math.sin(time * 1.8) * 0.25;
  } else if (kind === 'entregador') {
    arms[0].shoulder.rotation.x = -0.75;
    arms[1].shoulder.rotation.x = -0.75;
    arms[0].elbow.rotation.x = -0.85;
    arms[1].elbow.rotation.x = -0.85;
    hips.rotation.x = 0.08;
  } else {
    poseAttend(model, time);
  }
}

/** Volta o rig à pose neutra (antes de trocar de animação). */
export function poseReset(model) {
  const { hips, head, arms, legs } = model.userData.rig;
  hips.position.set(0, 1.02, 0);
  hips.rotation.set(model.userData.stoop ?? 0, 0, 0);
  head.rotation.set(0, 0, 0);
  for (const arm of arms) {
    arm.shoulder.rotation.x = 0;
    arm.elbow.rotation.x = -0.18;
  }
  for (const leg of legs) {
    leg.hip.rotation.x = 0;
    leg.knee.rotation.x = 0;
  }
}

// ── Fase 2: LOD distante fundido ─────────────────────────────────────────────

/**
 * Versão distante do personagem: pose fixa fundida em 1 malha com cores por
 * vértice (texturas viram a cor base). Perto usa o modelo articulado;
 * longe/qualidade baixa, esta — mesmo tamanho/silhueta, ~1 draw call.
 */
export function buildFarVersion(model) {
  const clone = model.clone(true);
  clone.scale.setScalar(1);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  // Pose neutra de caminhada leve para a silhueta não parecer estátua.
  const rig = clone.userData.rig;
  if (rig) {
    // O clone compartilha userData.rig com o original: religa pelos filhos.
    const hips = clone.children[0];
    clone.userData.rig = null;
    void hips;
  }
  clone.updateMatrixWorld(true);
  const geometries = [];
  clone.traverse((obj) => {
    if (!obj.isMesh) return;
    const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    geo.applyMatrix4(obj.matrixWorld);
    if (!geo.attributes.color) {
      const color = obj.material?.color ?? new THREE.Color(0xffffff);
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    if (!geo.attributes.uv) {
      geo.setAttribute('uv', new THREE.BufferAttribute(
        new Float32Array(geo.attributes.position.count * 2), 2));
    }
    // Mantém só position/normal/color/uv para a fusão não falhar.
    for (const name of Object.keys(geo.attributes)) {
      if (!['position', 'normal', 'color', 'uv'].includes(name)) geo.deleteAttribute(name);
    }
    geometries.push(geo);
  });
  const merged = mergeGeometries(geometries, false);
  const group = new THREE.Group();
  if (merged) {
    const mesh = new THREE.Mesh(merged, flatVertexMaterial());
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.scale.setScalar(model.userData.baseScale ?? model.scale.x);
  group.userData.kind = model.userData.kind;
  group.userData.farLod = true;
  return group;
}

/**
 * Alterna entre modelo articulado (perto) e fundido (longe) sem reconstruir:
 * devolve { group, setFar(far), model } com os dois filhos prontos.
 */
export function withFarLod(model) {
  const group = new THREE.Group();
  const far = buildFarVersion(model);
  far.visible = false;
  group.add(model, far);
  group.userData.kind = model.userData.kind;
  return {
    group,
    model,
    far,
    get isFar() { return far.visible; },
    setFar(isFar) {
      far.visible = Boolean(isFar);
      model.visible = !isFar;
    },
  };
}

// ── Fase 2: veículos (8 tipos) ───────────────────────────────────────────────

export const VEHICLE_KINDS = Object.freeze([
  'popular', 'seda', 'suv', 'esportivo', 'entrega', 'van', 'taxi', 'onibus',
]);

function vehicleBody(s, color, { profile, depth, cabinProfile, cabinDepth, roofY, roofLen, roofX }) {
  const chrome = 0xd7e0e8;
  s.add(profileGeometry(profile, depth, 0.035), color);
  if (cabinProfile) {
    s.add(profileGeometry(cabinProfile, cabinDepth, 0.03), 0x22384a);
    s.prism(roofLen, roofLen + 0.1, 0.08, cabinDepth + 0.06, cabinDepth, color,
      { x: roofX, y: roofY });
  }
  return chrome;
}

function vehicleDetails(s, { length, width, lightY, grille = true, tailY = null }) {
  const chrome = 0xd7e0e8;
  const frontX = length / 2;
  if (grille) {
    s.box(0.08, 0.3, width * 0.52, 0x2b3540, { x: frontX + 0.02, y: lightY - 0.06 });
    for (let i = 0; i < 5; i++) {
      s.box(0.04, 0.26, 0.05, chrome,
        { x: frontX + 0.07, y: lightY - 0.06, z: -width * 0.2 + i * width * 0.1 });
    }
  }
  for (const side of [-1, 1]) {
    s.cyl(0.1, 0.11, 0.07, 0xfff2cf, 10,
      { x: frontX + 0.04, y: lightY, z: side * width * 0.36, rz: Math.PI / 2 });
    s.cyl(0.13, 0.13, 0.04, chrome, 10,
      { x: frontX + 0.02, y: lightY, z: side * width * 0.36, rz: Math.PI / 2 });
    s.box(0.05, 0.09, 0.18, 0xf29b38, { x: frontX + 0.05, y: lightY - 0.2, z: side * width * 0.4 });
    s.box(0.06, 0.15, 0.34, 0xd64538,
      { x: -frontX - 0.03, y: tailY ?? lightY, z: side * width * 0.34 });
    // Retrovisor e maçanetas.
    s.box(0.05, 0.05, 0.14, 0x2b3540, { x: frontX * 0.42, y: lightY + 0.42, z: side * (width / 2 + 0.06) });
    s.prism(0.18, 0.14, 0.12, 0.06, 0.05, 0x2b3540,
      { x: frontX * 0.42, y: lightY + 0.48, z: side * (width / 2 + 0.14) });
    s.box(0.26, 0.04, 0.04, chrome, { x: 0.15, y: lightY + 0.14, z: side * (width / 2 + 0.02) });
    s.box(0.26, 0.04, 0.04, chrome, { x: -0.75, y: lightY + 0.14, z: side * (width / 2 + 0.02) });
  }
  s.prism(0.2, 0.16, 0.18, width + 0.08, width, chrome, { x: frontX + 0.06, y: 0.38 });
  s.prism(0.2, 0.16, 0.18, width + 0.08, width, chrome, { x: -frontX - 0.06, y: 0.4 });
  s.box(0.05, 0.15, 0.46, 0xf4f1ea, { x: frontX + 0.17, y: 0.4 });
  s.box(0.05, 0.15, 0.46, 0xf4f1ea, { x: -frontX - 0.17, y: 0.42 });
}

function finishVehicle(car, s, { wheelX, wheelZ, wheelR, scale = 0.92, kind }) {
  for (const side of [-1, 1]) {
    for (const sx of [-wheelX, wheelX]) {
      s.cyl(wheelR + 0.07, wheelR + 0.07, 0.06, 0x14181f, 12,
        { x: sx, y: wheelR, z: side * (wheelZ - 0.02), rx: Math.PI / 2 });
    }
  }
  car.add(s.build());
  const wheels = [];
  for (const sx of [-wheelX, wheelX]) {
    for (const sz of [-wheelZ, wheelZ]) {
      const wheel = buildWheel(wheelR);
      wheel.position.set(sx, wheelR, sz);
      car.add(wheel);
      wheels.push(wheel);
    }
  }
  car.scale.setScalar(scale);
  car.userData.kind = kind;
  car.userData.wheels = wheels;
  car.userData.wheelRadius = wheelR * scale;
  return car;
}

/**
 * Veículo low-poly detalhado por tipo, identidade e proporções próprias.
 * Aponta para +x. Rodas giram com rollWheels(veículo, distância).
 */
export function createVehicleVariant(kind = 'popular', color = 0xe94f64) {
  if (kind === 'seda') return createSedan(color);
  const car = new THREE.Group();
  const s = new Segment();
  if (kind === 'popular') {
    vehicleBody(s, color, {
      profile: [[-1.7, 0.4], [-1.72, 0.9], [-1.5, 0.98], [0.8, 0.96], [1.55, 0.86],
        [1.72, 0.66], [1.7, 0.42], [1.35, 0.34], [0.95, 0.34], [0.85, 0.5], [0.5, 0.5],
        [0.4, 0.34], [-0.75, 0.34], [-0.85, 0.5], [-1.2, 0.5], [-1.3, 0.34]],
      depth: 1.56,
      cabinProfile: [[-1.15, 0.95], [-0.85, 1.34], [-0.6, 1.4], [0.3, 1.4], [0.62, 1.32], [0.95, 0.97]],
      cabinDepth: 1.34, roofY: 1.42, roofLen: 1.0, roofX: -0.15,
    });
    vehicleDetails(s, { length: 3.44, width: 1.62, lightY: 0.72 });
    return finishVehicle(car, s, { wheelX: 1.05, wheelZ: 0.8, wheelR: 0.34, kind });
  }
  if (kind === 'suv') {
    vehicleBody(s, color, {
      profile: [[-1.85, 0.48], [-1.88, 1.12], [-1.7, 1.2], [1.0, 1.18], [1.7, 1.05],
        [1.88, 0.85], [1.86, 0.5], [1.5, 0.42], [1.05, 0.42], [0.92, 0.62], [0.5, 0.62],
        [0.38, 0.42], [-0.85, 0.42], [-0.98, 0.62], [-1.4, 0.62], [-1.52, 0.42]],
      depth: 1.78,
      cabinProfile: [[-1.55, 1.16], [-1.3, 1.62], [-1.05, 1.68], [0.45, 1.68], [0.8, 1.58], [1.15, 1.18]],
      cabinDepth: 1.58, roofY: 1.7, roofLen: 1.6, roofX: -0.3,
    });
    // Rack de teto, estribo e quebra-mato.
    for (const side of [-1, 1]) {
      s.box(1.5, 0.06, 0.08, 0x2b3540, { x: -0.3, y: 1.8, z: side * 0.55 });
      s.box(2.2, 0.09, 0.16, 0x2b3540, { x: 0, y: 0.42, z: side * 0.95 });
      s.box(0.08, 0.5, 0.08, 0xd7e0e8, { x: 1.95, y: 0.62, z: side * 0.55 });
    }
    s.box(0.08, 0.08, 1.18, 0xd7e0e8, { x: 1.95, y: 0.85 });
    vehicleDetails(s, { length: 3.76, width: 1.84, lightY: 0.92 });
    return finishVehicle(car, s, { wheelX: 1.2, wheelZ: 0.9, wheelR: 0.43, kind });
  }
  if (kind === 'esportivo') {
    vehicleBody(s, color, {
      profile: [[-1.95, 0.36], [-1.98, 0.72], [-1.7, 0.8], [0.6, 0.78], [1.7, 0.66],
        [2.0, 0.5], [1.95, 0.36], [1.55, 0.3], [1.1, 0.3], [1.0, 0.46], [0.6, 0.46],
        [0.5, 0.3], [-0.9, 0.3], [-1.0, 0.46], [-1.4, 0.46], [-1.5, 0.3]],
      depth: 1.8,
      cabinProfile: [[-1.0, 0.78], [-0.7, 1.08], [-0.45, 1.12], [0.25, 1.12], [0.6, 1.02], [0.95, 0.79]],
      cabinDepth: 1.44, roofY: 1.14, roofLen: 0.8, roofX: -0.1,
    });
    // Aerofólio, faixa esportiva e escapamentos duplos.
    for (const side of [-1, 1]) {
      s.box(0.08, 0.34, 0.08, 0x1c222b, { x: -1.82, y: 0.92, z: side * 0.62 });
      s.cyl(0.055, 0.06, 0.24, 0x8fa3b5, 8, { x: -2.02, y: 0.3, z: side * 0.5, rz: Math.PI / 2 });
    }
    s.prism(0.42, 0.34, 0.06, 1.7, 1.6, 0x1c222b, { x: -1.86, y: 1.12, rz: 0.1 });
    s.box(3.7, 0.03, 0.34, 0xffffff, { x: 0, y: 0.82 });
    vehicleDetails(s, { length: 4.0, width: 1.86, lightY: 0.6, grille: false });
    return finishVehicle(car, s, { wheelX: 1.3, wheelZ: 0.92, wheelR: 0.37, kind });
  }
  if (kind === 'entrega') {
    // Furgão de entrega: cabine + baú alto com logo e porta traseira.
    vehicleBody(s, color, {
      profile: [[-2.0, 0.42], [-2.02, 1.95], [-1.9, 2.02], [0.55, 2.02], [0.72, 1.6],
        [1.35, 1.05], [1.85, 0.9], [2.0, 0.7], [1.98, 0.42], [1.6, 0.36], [1.15, 0.36],
        [1.05, 0.54], [0.65, 0.54], [0.55, 0.36], [-0.95, 0.36], [-1.05, 0.54],
        [-1.45, 0.54], [-1.55, 0.36]],
      depth: 1.8, cabinProfile: null, cabinDepth: 0, roofY: 0, roofLen: 0, roofX: 0,
    });
    s.prism(0.85, 0.7, 0.62, 1.6, 1.5, 0x22384a, { x: 1.05, y: 1.32, rz: -0.32 }); // para-brisa
    for (const side of [-1, 1]) {
      s.box(0.7, 0.5, 0.04, 0x22384a, { x: 0.85, y: 1.55, z: side * 0.92 }); // janela lateral
      s.box(1.5, 0.85, 0.04, 0xffffff, { x: -0.85, y: 1.35, z: side * 0.92 }); // painel do baú
      s.ball(0.3, 0xf2b544, { x: -0.85, y: 1.4, z: side * 0.95, sz: 0.18 }); // logo
      s.box(0.9, 0.12, 0.04, color, { x: -0.85, y: 0.98, z: side * 0.94 });
    }
    s.box(0.05, 1.3, 0.06, 0x8fa3b5, { x: -2.04, y: 1.2 }); // divisão das portas
    vehicleDetails(s, { length: 4.04, width: 1.86, lightY: 0.78, tailY: 0.7 });
    return finishVehicle(car, s, { wheelX: 1.35, wheelZ: 0.92, wheelR: 0.38, kind });
  }
  if (kind === 'van') {
    vehicleBody(s, color, {
      profile: [[-2.0, 0.42], [-2.02, 1.7], [-1.85, 1.8], [0.7, 1.8], [1.05, 1.5],
        [1.65, 1.0], [1.95, 0.85], [2.0, 0.62], [1.95, 0.42], [1.55, 0.36], [1.1, 0.36],
        [1.0, 0.54], [0.6, 0.54], [0.5, 0.36], [-0.9, 0.36], [-1.0, 0.54],
        [-1.4, 0.54], [-1.5, 0.36]],
      depth: 1.82, cabinProfile: null, cabinDepth: 0, roofY: 0, roofLen: 0, roofX: 0,
    });
    s.prism(0.8, 0.62, 0.66, 1.62, 1.52, 0x22384a, { x: 1.28, y: 1.32, rz: -0.45 });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        s.box(0.72, 0.52, 0.04, 0x22384a, { x: -1.35 + i * 0.95, y: 1.38, z: side * 0.93 });
      }
      s.box(3.6, 0.09, 0.04, 0xd7e0e8, { x: -0.1, y: 0.78, z: side * 0.93 }); // friso
    }
    vehicleDetails(s, { length: 4.04, width: 1.88, lightY: 0.76, tailY: 0.72 });
    return finishVehicle(car, s, { wheelX: 1.35, wheelZ: 0.93, wheelR: 0.38, kind });
  }
  if (kind === 'taxi') {
    const taxi = createSedan(0xf2b544);
    const sign = new Segment();
    sign.box(0.72, 0.3, 0.34, 0xffffff, { x: -0.2, y: 1.72 });
    sign.box(0.74, 0.1, 0.36, 0x1c222b, { x: -0.2, y: 1.72 });
    sign.box(0.3, 0.08, 0.2, 0x1c222b, { x: -0.2, y: 1.53 });
    // Faixa xadrez nas laterais.
    for (const side of [-1, 1]) {
      sign.addTextured(new THREE.BoxGeometry(3.4, 0.22, 0.03),
        patternMaterial('check', '#f2b544', '#1c222b'), { x: 0, y: 0.58, z: side * 0.92 });
    }
    taxi.add(sign.build());
    taxi.userData.kind = 'taxi';
    return taxi;
  }
  if (kind === 'onibus') {
    vehicleBody(s, color, {
      profile: [[-3.1, 0.5], [-3.14, 2.35], [-2.95, 2.48], [2.55, 2.48], [2.95, 2.3],
        [3.12, 1.6], [3.14, 0.62], [3.0, 0.48], [2.35, 0.42], [1.85, 0.42],
        [1.72, 0.66], [1.25, 0.66], [1.12, 0.42], [-1.5, 0.42], [-1.63, 0.66],
        [-2.1, 0.66], [-2.23, 0.42]],
      depth: 2.0, cabinProfile: null, cabinDepth: 0, roofY: 0, roofLen: 0, roofX: 0,
    });
    s.prism(0.5, 0.4, 1.05, 1.8, 1.7, 0x22384a, { x: 2.92, y: 1.78, rz: -0.12 }); // para-brisa
    s.box(0.06, 0.34, 1.5, 0x1c222b, { x: 3.16, y: 2.32 }); // letreiro de destino
    s.box(0.03, 0.18, 1.1, 0xf2b544, { x: 3.2, y: 2.32 });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        s.box(0.88, 0.72, 0.04, 0x22384a, { x: -2.35 + i * 1.08, y: 1.78, z: side * 1.02 });
      }
      s.box(5.9, 0.16, 0.04, 0xffffff, { x: 0, y: 1.18, z: side * 1.02 }); // faixa
      s.box(0.85, 1.55, 0.04, 0x22384a, { x: 2.35, y: 1.25, z: side * 1.02 }); // porta
    }
    s.box(3.4, 0.22, 1.5, 0xd8dee2, { x: -0.3, y: 2.58 }); // ar-condicionado do teto
    vehicleDetails(s, { length: 6.28, width: 2.06, lightY: 0.95, tailY: 0.9 });
    return finishVehicle(car, s, { wheelX: 2.05, wheelZ: 1.02, wheelR: 0.46, scale: 0.86, kind });
  }
  return createVehicleVariant('popular', color);
}
