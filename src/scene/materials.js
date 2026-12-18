// ─────────────────────────────────────────────────────────────────────────────
// Materiais, paleta e texturas procedurais (canvas) do Shopping Empire.
//
// Nenhum asset externo: placas com texto, toldo listrado, piso da praça e
// grama são desenhados em canvas na hora. Isso mantém o arquivo único leve,
// funciona offline e dá identidade própria ao jogo.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/** Paleta acolhedora do shopping: creme, terracota, verde-folha e céu. */
export const PALETTE = Object.freeze({
  grass: 0x7cc464,
  grassDark: 0x5da84e,
  grassDeep: 0x4c9440,
  plazaStone: 0xe9dcc3,
  pathStone: 0xe2cda6,
  terracotta: 0xd96c4f,
  terracottaDark: 0xb9502f,
  cream: 0xfff3df,
  peach: 0xf6c390,
  wood: 0x9a6a44,
  woodDark: 0x77502f,
  teal: 0x2e7d7b,
  tealDark: 0x1f5c5a,
  glass: 0x9fd8e8,
  gold: 0xf2b544,
  coral: 0xf2785c,
  ink: 0x4a3428,
  stone: 0xcbb99b,
  white: 0xffffff,
});

const materialCache = new Map();

/** Material padrão fosco, com cache para não multiplicar shaders. */
export function mat(color, { roughness = 0.85, flat = false, emissive = 0, emissiveIntensity = 0 } = {}) {
  const key = `${color}|${roughness}|${flat}|${emissive}|${emissiveIntensity}`;
  if (!materialCache.has(key)) {
    materialCache.set(
      key,
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness: 0,
        flatShading: flat,
        emissive,
        emissiveIntensity,
      }),
    );
  }
  return materialCache.get(key);
}

function shadowed(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/** Caixa com cantos arredondados — a base do visual “macio” do jogo. */
export function roundedBox(w, h, d, color, radius = 0.12, opts = {}) {
  const geo = new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, Math.min(w, h, d) / 2.01));
  return shadowed(new THREE.Mesh(geo, opts.material ?? mat(color, opts)));
}

export function box(w, h, d, color, opts = {}) {
  return shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), opts.material ?? mat(color, opts)));
}

export function cylinder(rTop, rBottom, h, color, segments = 20, opts = {}) {
  return shadowed(
    new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), opts.material ?? mat(color, opts)),
  );
}

export function sphere(r, color, opts = {}) {
  return shadowed(
    new THREE.Mesh(new THREE.SphereGeometry(r, opts.widthSeg ?? 14, opts.heightSeg ?? 10), opts.material ?? mat(color, opts)),
  );
}

export function cone(r, h, color, segments = 18, opts = {}) {
  return shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, segments), opts.material ?? mat(color, opts)));
}

/** Posiciona um objeto e devolve ele mesmo (para montar grupos em cadeia). */
export function at(object, x, y, z, ry = 0) {
  object.position.set(x, y, z);
  if (ry) object.rotation.y = ry;
  return object;
}

// ── Texturas de canvas ───────────────────────────────────────────────────────

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Piso de pedra da praça/caminhos: lajotas quentes com junta suave. */
export function pavementTexture(base = '#e9dcc3', joint = '#d3bf9c', tiles = 6) {
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const step = w / tiles;
    for (let i = 0; i < tiles; i++) {
      for (let j = 0; j < tiles; j++) {
        // Variação leve por lajota para o piso não parecer chapado.
        const shade = ((i * 7 + j * 13) % 5) - 2;
        ctx.fillStyle = `rgba(${shade > 0 ? '255,250,235' : '120,95,60'},${Math.abs(shade) * 0.045})`;
        ctx.fillRect(i * step, j * step, step, step);
      }
    }
    ctx.strokeStyle = joint;
    ctx.lineWidth = 3;
    for (let i = 0; i <= tiles; i++) {
      ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * step); ctx.lineTo(w, i * step); ctx.stroke();
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Grama com manchas suaves de tons diferentes. */
export function grassTexture() {
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#7cc464';
    ctx.fillRect(0, 0, w, h);
    let seed = 42;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 260; i++) {
      const tones = ['#86cf6e', '#6fb657', '#8fd67a', '#65a94e'];
      ctx.fillStyle = tones[i % tones.length];
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.ellipse(rand() * w, rand() * h, 6 + rand() * 20, 4 + rand() * 12, rand() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 11);
  return tex;
}

/** Listras de toldo/guarda-sol. */
export function stripesTexture(colorA = '#f2785c', colorB = '#fff3df', stripes = 8) {
  const tex = canvasTexture(256, 128, (ctx, w, h) => {
    const step = w / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 ? colorB : colorA;
      ctx.fillRect(i * step, 0, step + 1, h);
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function roundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Ícone branco desenhado dentro do círculo da placa, um por tipo de loja
 * (Prompt 02) + 'cup' (Café Aurora) e 'lock' (expansão). Traços simples e
 * legíveis de longe, no mesmo espírito das placas do Prompt 01.
 */
function drawSignIcon(ctx, icon, cx, cy, accent) {
  ctx.fillStyle = '#fff8ec';
  ctx.strokeStyle = '#fff8ec';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const line = (pts, width = 11) => {
    ctx.lineWidth = width;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(cx + x, cy + y) : ctx.lineTo(cx + x, cy + y)));
    ctx.stroke();
  };
  switch (icon) {
    case 'cup': { // Xícara com vapor.
      ctx.beginPath();
      ctx.moveTo(cx - 42, cy - 18); ctx.lineTo(cx + 42, cy - 18);
      ctx.lineTo(cx + 32, cy + 44); ctx.lineTo(cx - 32, cy + 44);
      ctx.closePath(); ctx.fill();
      ctx.lineWidth = 11;
      ctx.beginPath(); ctx.arc(cx + 52, cy + 10, 20, -1.2, 1.2); ctx.stroke();
      for (const dx of [-20, 6]) {
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(cx + dx, cy - 38);
        ctx.quadraticCurveTo(cx + dx - 10, cy - 58, cx + dx, cy - 76);
        ctx.stroke();
      }
      break;
    }
    case 'lock': {
      ctx.lineWidth = 13;
      ctx.beginPath(); ctx.arc(cx, cy - 16, 34, Math.PI, 0); ctx.stroke();
      roundedRectPath(ctx, cx - 44, cy - 18, 88, 72, 14); ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(cx, cy + 12, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(cx - 5, cy + 12, 10, 24);
      break;
    }
    case 'fork': { // Garfo e faca.
      line([[-34, -52], [-34, -18]], 9);
      line([[-18, -52], [-18, -18]], 9);
      line([[-26, -52], [-26, 54]], 11);
      ctx.beginPath();
      ctx.moveTo(cx + 26, cy - 54);
      ctx.quadraticCurveTo(cx + 48, cy - 20, cx + 26, cy + 6);
      ctx.lineTo(cx + 26, cy + 54);
      ctx.lineWidth = 11; ctx.stroke();
      break;
    }
    case 'burger': {
      ctx.beginPath(); ctx.arc(cx, cy - 8, 46, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = accent;
      for (const [dx, dy] of [[-22, -34], [2, -44], [24, -32]]) {
        ctx.beginPath(); ctx.ellipse(cx + dx, cy + dy, 7, 4, 0.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#fff8ec';
      roundedRectPath(ctx, cx - 50, cy + 2, 100, 15, 7); ctx.fill();
      roundedRectPath(ctx, cx - 44, cy + 26, 88, 20, 10); ctx.fill();
      break;
    }
    case 'icecream': {
      ctx.beginPath(); ctx.arc(cx - 16, cy - 34, 27, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 20, cy - 26, 23, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 34, cy - 8); ctx.lineTo(cx + 38, cy - 8); ctx.lineTo(cx + 2, cy + 58);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = accent; ctx.lineWidth = 6;
      line([[-20, 8], [16, 8]], 6);
      line([[-10, 26], [10, 26]], 6);
      break;
    }
    case 'shirt': {
      ctx.beginPath();
      ctx.moveTo(cx - 18, cy - 48);
      ctx.lineTo(cx - 52, cy - 28); ctx.lineTo(cx - 36, cy + 2); ctx.lineTo(cx - 24, cy - 6);
      ctx.lineTo(cx - 24, cy + 50); ctx.lineTo(cx + 24, cy + 50); ctx.lineTo(cx + 24, cy - 6);
      ctx.lineTo(cx + 36, cy + 2); ctx.lineTo(cx + 52, cy - 28); ctx.lineTo(cx + 18, cy - 48);
      ctx.quadraticCurveTo(cx, cy - 30, cx - 18, cy - 48);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'shoe': { // Tênis de perfil.
      ctx.beginPath();
      ctx.moveTo(cx - 52, cy + 34);
      ctx.lineTo(cx - 52, cy - 26);
      ctx.quadraticCurveTo(cx - 52, cy - 40, cx - 36, cy - 38);
      ctx.lineTo(cx - 8, cy - 6);
      ctx.quadraticCurveTo(cx + 30, cy + 12, cx + 52, cy + 18);
      ctx.lineTo(cx + 52, cy + 34);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = accent;
      line([[-38, -22], [-24, -12]], 7);
      line([[-28, -12], [-14, -2]], 7);
      ctx.fillStyle = accent;
      ctx.fillRect(cx - 52, cy + 38, 104, 9);
      break;
    }
    case 'gem': {
      ctx.beginPath();
      ctx.moveTo(cx - 44, cy - 30); ctx.lineTo(cx + 44, cy - 30);
      ctx.lineTo(cx + 26, cy + 48); ctx.lineTo(cx - 26, cy + 48);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = accent; ctx.lineWidth = 6;
      line([[-44, -30], [0, 48]], 6);
      line([[44, -30], [0, 48]], 6);
      line([[-26, 48], [26, 48]], 6);
      break;
    }
    case 'phone': {
      roundedRectPath(ctx, cx - 27, cy - 54, 54, 108, 13); ctx.fill();
      ctx.fillStyle = accent;
      roundedRectPath(ctx, cx - 18, cy - 40, 36, 68, 6); ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy + 41, 6, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'chip': {
      roundedRectPath(ctx, cx - 34, cy - 34, 68, 68, 10); ctx.fill();
      ctx.lineWidth = 9;
      for (const d of [-20, 0, 20]) {
        line([[d, -34], [d, -52]], 9);
        line([[d, 34], [d, 52]], 9);
        line([[-34, d], [-52, d]], 9);
        line([[34, d], [52, d]], 9);
      }
      ctx.fillStyle = accent;
      roundedRectPath(ctx, cx - 16, cy - 16, 32, 32, 6); ctx.fill();
      break;
    }
    case 'perfume': {
      roundedRectPath(ctx, cx - 34, cy - 6, 68, 60, 12); ctx.fill();
      ctx.fillRect(cx - 9, cy - 24, 18, 18);
      roundedRectPath(ctx, cx - 20, cy - 52, 40, 30, 8); ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(cx, cy + 24, 15, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'lipstick': {
      ctx.beginPath();
      ctx.moveTo(cx - 15, cy - 6); ctx.lineTo(cx - 15, cy - 44);
      ctx.lineTo(cx + 15, cy - 58); ctx.lineTo(cx + 15, cy - 6);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(cx - 19, cy - 2, 38, 16);
      roundedRectPath(ctx, cx - 23, cy + 18, 46, 36, 7); ctx.fill();
      break;
    }
    case 'film': { // Rolo de filme (cinema).
      ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = accent;
      for (const [dx, dy] of [[0, -26], [25, 14], [-25, 14], [0, 0]]) {
        ctx.beginPath(); ctx.arc(cx + dx, cy + dy, dx === 0 && dy === 0 ? 9 : 13, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'gamepad': { // Controle de videogame (fliperama).
      roundedRectPath(ctx, cx - 56, cy - 26, 112, 56, 26); ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(cx - 40, cy - 6, 30, 10);
      ctx.fillRect(cx - 30, cy - 16, 10, 30);
      for (const [dx, dy] of [[26, -12], [42, 2], [26, 16], [10, 2]]) {
        ctx.beginPath(); ctx.arc(cx + dx, cy + dy, 7, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'bank': { // Prédio com colunas (banco).
      ctx.beginPath();
      ctx.moveTo(cx - 56, cy - 26); ctx.lineTo(cx, cy - 56); ctx.lineTo(cx + 56, cy - 26);
      ctx.closePath(); ctx.fill();
      for (const dx of [-40, -14, 14, 40]) ctx.fillRect(cx + dx - 7, cy - 16, 14, 52);
      ctx.fillRect(cx - 56, cy + 40, 112, 12);
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(cx, cy - 34, 10, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'paw': { // Patinha (pet shop).
      ctx.beginPath(); ctx.ellipse(cx, cy + 22, 34, 26, 0, 0, Math.PI * 2); ctx.fill();
      for (const [dx, dy, r] of [[-42, -8, 13], [-15, -26, 15], [15, -26, 15], [42, -8, 13]]) {
        ctx.beginPath(); ctx.ellipse(cx + dx, cy + dy, r, r * 1.25, dx * 0.01, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'kids': { // Balão de festa (parque infantil).
      ctx.beginPath(); ctx.arc(cx, cy - 22, 38, 0, Math.PI * 2); ctx.fill();
      line([[0, 16], [-8, 34], [8, 50], [0, 68]], 8);
      break;
    }
    case 'foodcourt': { // Cloche (praça de alimentação).
      ctx.beginPath(); ctx.arc(cx, cy + 18, 52, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy - 40, 10, 0, Math.PI * 2); ctx.fill();
      line([[-62, 34], [62, 34]], 12);
      break;
    }
    case 'chef': { // Chapéu de chef (restaurante especial).
      for (const dx of [-32, 0, 32]) {
        ctx.beginPath(); ctx.arc(cx + dx, cy - 26, 27, 0, Math.PI * 2); ctx.fill();
      }
      roundedRectPath(ctx, cx - 44, cy - 12, 88, 58, 10); ctx.fill();
      break;
    }
    case 'bowling': { // Bola e pino de boliche.
      ctx.beginPath(); ctx.arc(cx - 24, cy + 22, 36, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = accent;
      for (const [dx, dy] of [[-36, 10], [-16, 6], [-26, 26]]) {
        ctx.beginPath(); ctx.arc(cx + dx, cy + dy, 7, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#fff8ec';
      roundedRectPath(ctx, cx + 26, cy - 58, 26, 78, 12); ctx.fill();
      roundedRectPath(ctx, cx + 18, cy + 8, 42, 52, 14); ctx.fill();
      break;
    }
    case 'vr': { // Headset de realidade virtual.
      roundedRectPath(ctx, cx - 58, cy - 30, 116, 62, 24); ctx.fill();
      ctx.fillStyle = accent;
      roundedRectPath(ctx, cx - 40, cy - 14, 32, 30, 10); ctx.fill();
      roundedRectPath(ctx, cx + 8, cy - 14, 32, 30, 10); ctx.fill();
      break;
    }
    case 'gym': { // Halter (academia).
      line([[-58, 0], [58, 0]], 13);
      for (const dx of [-52, -36, 36, 52]) {
        roundedRectPath(ctx, cx + dx - 8, cy - (Math.abs(dx) > 44 ? 44 : 32), 16, Math.abs(dx) > 44 ? 88 : 64, 7);
        ctx.fill();
      }
      break;
    }
    case 'stage': { // Microfone (espaço de eventos).
      ctx.beginPath(); ctx.arc(cx, cy - 34, 26, 0, Math.PI * 2); ctx.fill();
      line([[0, -10], [0, 34]], 13);
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.arc(cx, cy - 6, 42, 0.25, Math.PI - 0.25); ctx.stroke();
      line([[0, 34], [0, 58]], 11);
      line([[-30, 62], [30, 62]], 11);
      break;
    }
    case 'gallery': { // Quadro emoldurado (galeria).
      ctx.lineWidth = 13;
      roundedRectPath(ctx, cx - 56, cy - 46, 112, 92, 8); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx - 24, cy - 16, 13, 0, Math.PI * 2); ctx.fill();
      line([[-44, 32], [-8, -2], [16, 18], [34, 2], [46, 32]], 10);
      break;
    }
    case 'crown': { // Coroa (cinema VIP).
      line([[-56, 38], [-62, -30], [-24, 6], [0, -46], [24, 6], [62, -30], [56, 38]], 13);
      line([[-52, 58], [52, 58]], 12);
      break;
    }
    case 'prism': { // Prisma com raio (centro de experiências).
      line([[0, -56], [52, 44], [-52, 44], [0, -56]], 12);
      line([[-70, -6], [-20, 8]], 9);
      line([[20, 8], [70, -16]], 9);
      line([[20, 20], [66, 30]], 9);
      break;
    }
    case 'pizza': {
      ctx.beginPath(); ctx.arc(cx, cy, 54, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = accent;
      for (const [dx, dy] of [[-24, -18], [18, -28], [26, 16], [-14, 24], [0, 0]]) {
        ctx.beginPath(); ctx.arc(cx + dx, cy + dy, 10, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'ring': {
      ctx.lineWidth = 13;
      ctx.beginPath(); ctx.arc(cx, cy + 20, 34, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 24, cy - 28); ctx.lineTo(cx + 24, cy - 28);
      ctx.lineTo(cx + 12, cy - 58); ctx.lineTo(cx - 12, cy - 58);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'bag': {
      ctx.beginPath();
      ctx.moveTo(cx - 40, cy - 12); ctx.lineTo(cx + 40, cy - 12);
      ctx.lineTo(cx + 48, cy + 52); ctx.lineTo(cx - 48, cy + 52);
      ctx.closePath(); ctx.fill();
      ctx.lineWidth = 11;
      ctx.beginPath(); ctx.arc(cx, cy - 14, 26, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(cx - 40, cy + 14, 80, 10);
      break;
    }
    case 'ball': {
      ctx.beginPath(); ctx.arc(cx, cy, 54, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = accent;
      line([[-54, 0], [54, 0]], 8);
      ctx.beginPath(); ctx.arc(cx - 62, cy, 44, -0.9, 0.9); ctx.lineWidth = 8; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 62, cy, 44, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
      break;
    }
    case 'monitor': {
      roundedRectPath(ctx, cx - 56, cy - 44, 112, 76, 10); ctx.fill();
      ctx.fillStyle = accent;
      roundedRectPath(ctx, cx - 44, cy - 32, 88, 52, 6); ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.fillRect(cx - 8, cy + 32, 16, 18);
      ctx.fillRect(cx - 32, cy + 50, 64, 10);
      break;
    }
    case 'controller': {
      roundedRectPath(ctx, cx - 58, cy - 28, 116, 58, 28); ctx.fill();
      ctx.fillStyle = accent;
      ctx.fillRect(cx - 42, cy - 6, 32, 11);
      ctx.fillRect(cx - 31, cy - 17, 11, 33);
      for (const [dx, dy] of [[28, -12], [44, 2], [28, 16], [12, 2]]) {
        ctx.beginPath(); ctx.arc(cx + dx, cy + dy, 7, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'wrench': {
      line([[28, -48], [-34, 38]], 20);
      ctx.beginPath(); ctx.arc(cx + 34, cy - 40, 26, 0.6, Math.PI * 1.75); ctx.lineWidth = 18; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx - 40, cy + 44, 14, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'scissors': {
      line([[-36, -52], [30, 34]], 10);
      line([[36, -52], [-30, 34]], 10);
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.arc(cx - 36, cy + 46, 15, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx + 36, cy + 46, 15, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'comb': {
      ctx.fillRect(cx - 48, cy - 54, 96, 20);
      for (let i = 0; i < 7; i++) ctx.fillRect(cx - 44 + i * 15, cy - 34, 8, 78);
      break;
    }
    case 'leaf': {
      ctx.beginPath();
      ctx.moveTo(cx - 42, cy + 48);
      ctx.quadraticCurveTo(cx - 48, cy - 42, cx + 48, cy - 52);
      ctx.quadraticCurveTo(cx + 44, cy + 42, cx - 42, cy + 48);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = accent;
      line([[-36, 42], [36, -40]], 8);
      break;
    }
    case 'plane': {
      ctx.beginPath();
      ctx.moveTo(cx - 58, cy + 30); ctx.lineTo(cx + 58, cy - 34);
      ctx.lineTo(cx + 22, cy + 44); ctx.lineTo(cx + 4, cy + 14);
      ctx.lineTo(cx - 34, cy + 44); ctx.lineTo(cx - 22, cy + 12);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'washer': {
      roundedRectPath(ctx, cx - 44, cy - 56, 88, 112, 12); ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(cx, cy + 12, 30, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff8ec';
      ctx.beginPath(); ctx.arc(cx - 10, cy + 2, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(cx - 32, cy - 44, 30, 9);
      ctx.beginPath(); ctx.arc(cx + 28, cy - 40, 7, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'cross': {
      ctx.fillRect(cx - 16, cy - 56, 32, 112);
      ctx.fillRect(cx - 56, cy - 16, 112, 32);
      break;
    }
    case 'lamp': {
      ctx.beginPath();
      ctx.moveTo(cx - 38, cy + 6); ctx.lineTo(cx - 18, cy - 50);
      ctx.lineTo(cx + 18, cy - 50); ctx.lineTo(cx + 38, cy + 6);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(cx - 6, cy + 6, 12, 34);
      ctx.fillRect(cx - 30, cy + 44, 60, 10);
      break;
    }
    case 'cart': {
      line([[-58, -42], [-42, -42], [-32, 28], [44, 28], [56, -24], [-38, -24]], 11);
      ctx.beginPath(); ctx.arc(cx - 22, cy + 48, 11, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 36, cy + 48, 11, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'building': {
      ctx.fillRect(cx - 46, cy - 56, 92, 112);
      ctx.fillStyle = accent;
      for (const dx of [-28, 0, 28]) for (const dy of [-36, -8, 20]) {
        ctx.fillRect(cx + dx - 8, cy + dy - 8, 16, 16);
      }
      break;
    }
    case 'circuit': {
      roundedRectPath(ctx, cx - 24, cy - 24, 48, 48, 8); ctx.fill();
      ctx.lineWidth = 9;
      for (const d of [-14, 14]) {
        line([[d, -24], [d, -50]], 9);
        line([[d, 24], [d, 50]], 9);
        line([[-24, d], [-50, d]], 9);
        line([[24, d], [50, d]], 9);
      }
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'hanger': {
      ctx.lineWidth = 11;
      ctx.beginPath(); ctx.arc(cx, cy - 38, 16, Math.PI * 0.9, Math.PI * 2.1); ctx.stroke();
      line([[0, -24], [-56, 34], [56, 34], [0, -24]], 11);
      break;
    }
    default:
      ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.fill();
  }
}

/**
 * Placa com texto desenhado (nome da loja, entrada, expansão…).
 * `icon`: chave de drawSignIcon (cup, lock, fork, burger, icecream, shirt,
 * shoe, gem, phone, chip, perfume, lipstick, film, gamepad, bank, paw).
 */
export function signTexture({
  title, subtitle = '', bg = '#fff3df', fg = '#4a3428', accent = '#d96c4f',
  icon = null, logo = null,
}) {
  return canvasTexture(1024, 320, (ctx, w, h) => {
    ctx.fillStyle = bg;
    roundedRectPath(ctx, 6, 6, w - 12, h - 12, 44);
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = accent;
    roundedRectPath(ctx, 20, 20, w - 40, h - 40, 34);
    ctx.stroke();

    let textX = w / 2;
    if (icon || logo) {
      const cx = 150;
      const cy = h / 2;
      // Logotipo da marca (Etapa 18): forma própria nas cores da marca com
      // o ícone do estabelecimento e o monograma embaixo — identidade
      // desenhada na fachada, igual à do card do catálogo.
      const primary = logo?.primary ?? accent;
      const secondary = logo?.secondary ?? accent;
      ctx.fillStyle = primary;
      ctx.beginPath();
      const r = 94;
      switch (logo?.shape) {
        case 'losango':
          ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.82, cy);
          ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r * 0.82, cy);
          ctx.closePath(); break;
        case 'escudo':
          ctx.moveTo(cx - r * 0.78, cy - r * 0.82);
          ctx.lineTo(cx + r * 0.78, cy - r * 0.82);
          ctx.lineTo(cx + r * 0.78, cy + r * 0.1);
          ctx.quadraticCurveTo(cx + r * 0.78, cy + r * 0.75, cx, cy + r);
          ctx.quadraticCurveTo(cx - r * 0.78, cy + r * 0.75, cx - r * 0.78, cy + r * 0.1);
          ctx.closePath(); break;
        case 'hexagono':
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
            const x = cx + Math.cos(a) * r; const y = cy + Math.sin(a) * r;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); break;
        case 'arco':
          ctx.arc(cx, cy + r * 0.35, r * 0.82, Math.PI, 0);
          ctx.lineTo(cx + r * 0.82, cy + r * 0.85);
          ctx.lineTo(cx - r * 0.82, cy + r * 0.85);
          ctx.closePath(); break;
        case 'estrela':
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
            const rad = i % 2 ? r * 0.55 : r;
            const x = cx + Math.cos(a) * rad; const y = cy + Math.sin(a) * rad;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); break;
        case 'folha':
          ctx.moveTo(cx - r * 0.7, cy + r * 0.8);
          ctx.quadraticCurveTo(cx - r * 0.85, cy - r * 0.7, cx + r * 0.8, cy - r * 0.85);
          ctx.quadraticCurveTo(cx + r * 0.75, cy + r * 0.7, cx - r * 0.7, cy + r * 0.8);
          ctx.closePath(); break;
        case 'chama':
          ctx.moveTo(cx, cy - r);
          ctx.quadraticCurveTo(cx + r * 0.85, cy - r * 0.1, cx + r * 0.6, cy + r * 0.55);
          ctx.quadraticCurveTo(cx + r * 0.35, cy + r, cx, cy + r);
          ctx.quadraticCurveTo(cx - r * 0.7, cy + r * 0.85, cx - r * 0.62, cy + r * 0.2);
          ctx.quadraticCurveTo(cx - r * 0.5, cy - r * 0.35, cx, cy - r);
          ctx.closePath(); break;
        case 'sol':
          for (let i = 0; i < 16; i++) {
            const a = (i / 16) * Math.PI * 2;
            const rad = i % 2 ? r * 0.78 : r;
            const x = cx + Math.cos(a) * rad; const y = cy + Math.sin(a) * rad;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); break;
        default:
          ctx.arc(cx, cy, 92, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = secondary;
      ctx.stroke();
      if (icon) {
        ctx.save();
        ctx.translate(cx, cy - (logo ? 14 : 0));
        ctx.scale(0.82, 0.82);
        ctx.translate(-cx, -cy);
        drawSignIcon(ctx, icon, cx, cy, primary);
        ctx.restore();
      }
      if (logo?.monogram) {
        ctx.fillStyle = '#fff8ec';
        ctx.font = '800 44px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(logo.monogram, cx, cy + 58);
      }
      textX = (w + 250) / 2;
    }

    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxWidth = (icon || logo) ? w - 330 : w - 110;
    let size = subtitle ? 118 : 132;
    ctx.font = `800 ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
    while (ctx.measureText(title).width > maxWidth && size > 40) {
      size -= 6;
      ctx.font = `800 ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
    }
    ctx.fillText(title, textX, subtitle ? h / 2 - 52 : h / 2 + 4);
    if (subtitle) {
      ctx.font = '600 54px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = accent;
      ctx.fillText(subtitle, textX, h / 2 + 66);
    }
  });
}

/** Material de placa a partir de signTexture(). */
export function signMaterial(options) {
  return new THREE.MeshStandardMaterial({ map: signTexture(options), roughness: 0.7 });
}
