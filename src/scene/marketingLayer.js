// ─────────────────────────────────────────────────────────────────────────────
// Materiais publicitários no mapa (Etapa 16): totem, banners, painel
// digital, outdoor, placas e telão — poucos, bem posicionados e sem
// bloquear lojas/circulação. Quando há campanha/promoção/evento ativo, os
// materiais exibem a arte/tema da ação (cor + nome); ao terminar, voltam
// à arte institucional do shopping. Inauguração ativa ganha balões e
// bandeirolas na entrada. Reconstrução só quando a assinatura muda.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { mergeStaticGroup } from './mergeStatic.js';
import { AD_SPACES } from '../data/marketingConfig.js';
import {
  PALETTE, at, box, cylinder, roundedBox, signMaterial, sphere,
} from './materials.js';

const INSTITUTIONAL = { name: 'Shopping Empire', color: '#2e7d7b' };

function adFace(width, height, theme, subtitle) {
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    signMaterial({
      title: theme.name, subtitle, bg: theme.color, fg: '#fff8ec', accent: '#f2b544',
    }),
  );
  face.castShadow = false;
  return face;
}

function buildTotem(level, theme) {
  const group = new THREE.Group();
  const h = 3.4 + level * 0.5;
  group.add(at(roundedBox(1.5, 0.4, 1.5, PALETTE.stone, 0.12), 0, 0.2, 0));
  group.add(at(roundedBox(1.15, h, 0.42, PALETTE.tealDark, 0.14), 0, h / 2 + 0.35, 0));
  group.add(at(adFace(0.98, h - 0.7, theme, 'bem-vindo'), 0, h / 2 + 0.35, 0.23));
  group.add(at(sphere(0.3, PALETTE.gold, { emissive: 0xf2b544, emissiveIntensity: 0.35 }),
    0, h + 0.75, 0));
  if (level >= 2) {
    for (const side of [-1, 1]) {
      group.add(at(cylinder(0.07, 0.07, h - 0.4, PALETTE.gold, 8),
        side * 0.72, h / 2 + 0.35, 0));
    }
  }
  return group;
}

function buildBanners(level, theme) {
  const group = new THREE.Group();
  const animated = [];
  for (const side of [-1, 1]) {
    const pole = at(cylinder(0.09, 0.11, 6.4, PALETTE.tealDark, 10), side * 5.6, 3.2, 0);
    group.add(pole);
    const banner = new THREE.Group();
    const cloth = roundedBox(1.25, 3.1 + level * 0.35, 0.1,
      new THREE.Color(theme.color).getHex(), 0.06);
    banner.add(cloth);
    banner.add(at(adFace(1.08, 2.5 + level * 0.3, theme, ''), 0, 0.1, 0.07));
    banner.position.set(side * 5.6, 4.1, 0.35);
    group.add(banner);
    animated.push(banner);
    group.add(at(sphere(0.2, PALETTE.gold), side * 5.6, 6.55, 0));
  }
  group.userData.animated = animated;
  return group;
}

function buildDigital(level, theme) {
  const group = new THREE.Group();
  const w = 4.4 + level * 0.5;
  const h = 2.7 + level * 0.3;
  group.add(at(roundedBox(0.5, 2.2, 0.5, PALETTE.tealDark, 0.1), -w / 3, 1.1, 0));
  group.add(at(roundedBox(0.5, 2.2, 0.5, PALETTE.tealDark, 0.1), w / 3, 1.1, 0));
  group.add(at(roundedBox(w + 0.35, h + 0.35, 0.32, 0x2b2b33, 0.12), 0, 2.2 + h / 2, 0));
  group.add(at(adFace(w, h, theme, 'programação e ofertas'), 0, 2.2 + h / 2, 0.18));
  if (level >= 3) {
    for (let i = 0; i < 7; i++) {
      group.add(at(sphere(0.11, PALETTE.gold, { emissive: 0xf2b544, emissiveIntensity: 0.5 }),
        -w / 2 + (i * w) / 6, 2.2 + h + 0.32, 0.1));
    }
  }
  return group;
}

function buildOutdoor(level, theme) {
  const group = new THREE.Group();
  const w = 8.5 + level * 0.9;
  const h = 3.4 + level * 0.35;
  for (const side of [-1, 1]) {
    group.add(at(cylinder(0.22, 0.28, 4.6, 0x6b6f76, 12), side * w * 0.32, 2.3, 0));
  }
  group.add(at(roundedBox(w + 0.4, h + 0.4, 0.3, PALETTE.cream, 0.1), 0, 4.4 + h / 2, 0));
  group.add(at(adFace(w, h, theme, 'a poucos minutos daqui'), 0, 4.4 + h / 2, 0.17));
  group.add(at(roundedBox(w + 0.5, 0.28, 0.7, PALETTE.teal, 0.08), 0, 4.4 + h + 0.32, 0.1));
  return group;
}

function buildPlacas(level, theme) {
  const group = new THREE.Group();
  for (let i = 0; i < 2 + level; i++) {
    const x = (i - (1 + level) / 2) * 3.4;
    group.add(at(cylinder(0.08, 0.1, 2.5, PALETTE.tealDark, 8), x, 1.25, 0));
    group.add(at(roundedBox(2.3, 1.5, 0.16, PALETTE.cream, 0.08), x, 2.9, 0));
    group.add(at(adFace(2.1, 1.32, theme, ''), x, 2.9, 0.1));
  }
  return group;
}

function buildTelao(level, theme) {
  const group = new THREE.Group();
  const w = 11 + level * 1.2;
  const h = 3.6 + level * 0.4;
  group.add(at(roundedBox(w + 0.5, h + 0.5, 0.4, 0x2b2b33, 0.14), 0, 7.6, 0));
  group.add(at(adFace(w, h, theme, 'Shopping Empire'), 0, 7.6, 0.22));
  for (const side of [-1, 1]) {
    group.add(at(roundedBox(0.45, 5.6, 0.45, PALETTE.tealDark, 0.1),
      side * (w / 2 - 0.6), 2.8, -0.2));
  }
  return group;
}

const BUILDERS = {
  totem: buildTotem,
  banners: buildBanners,
  digital: buildDigital,
  outdoor: buildOutdoor,
  placas: buildPlacas,
  telao: buildTelao,
};

function buildCelebration(theme) {
  const group = new THREE.Group();
  const colors = [0xe94f64, 0xf2b544, 0x54e0f0, 0x7cc464, 0xc94f7c, 0xfff3df];
  const balloons = [];
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const balloon = new THREE.Group();
    balloon.add(sphere(0.58, colors[i % colors.length], { roughness: 0.45 }));
    balloon.add(at(cylinder(0.015, 0.015, 1.6, 0x8a7a66, 5), 0, -1.05, 0));
    balloon.position.set(
      side * (3.6 + (i % 4) * 1.3), 5.8 + (i % 3) * 0.9, 24.8 + ((i * 7) % 3) - 1,
    );
    balloon.userData.phase = i * 0.7;
    group.add(balloon);
    balloons.push(balloon);
  }
  // Faixa de inauguração sobre a entrada.
  const faixa = new THREE.Group();
  faixa.add(roundedBox(8.6, 1.15, 0.14, new THREE.Color(theme.color).getHex(), 0.08));
  faixa.add(at(adFace(8.3, 1.0, theme, 'inauguração'), 0, 0, 0.09));
  faixa.position.set(0, 8.0, 24.6);
  group.add(faixa);
  group.userData.balloons = balloons;
  return group;
}

/**
 * Camada de marketing da cena. `setMarketing(scenario)` recebe
 * { adSpaces: {id: nível}, theme: {name,color}|null, opening: bool,
 *   eventTheme: {name,color}|null } e reconstrói só se algo mudou.
 */
export function createMarketingLayer() {
  const group = new THREE.Group();
  let signature = '';
  let animated = [];
  let balloons = [];
  let elapsed = 0;

  function setMarketing(scenario = {}) {
    const levels = scenario.adSpaces ?? {};
    const theme = scenario.theme ?? INSTITUTIONAL;
    const nextSignature = JSON.stringify([
      AD_SPACES.map((s) => levels[s.id] ?? 0),
      theme.name, theme.color, Boolean(scenario.opening),
    ]);
    if (nextSignature === signature) return;
    signature = nextSignature;
    while (group.children.length) group.remove(group.children[0]);
    animated = [];
    balloons = [];
    for (const space of AD_SPACES) {
      const level = Math.max(0, Math.min(space.costs.length, Math.round(levels[space.id] ?? 0)));
      if (!level) continue;
      const model = BUILDERS[space.model](level, theme);
      model.position.set(space.x, 0.12, space.z);
      model.rotation.y = space.ry ?? 0;
      model.traverse((child) => {
        if (child.isMesh) child.userData.adSpaceId = space.id;
      });
      group.add(model);
      if (model.userData.animated) animated.push(...model.userData.animated);
    }
    if (scenario.opening) {
      const celebration = buildCelebration(theme);
      group.add(celebration);
      balloons = celebration.userData.balloons ?? [];
    }
    // Polimento: peças estáticas dos espaços publicitários fundidas por
    // material; bandeiras animadas e balões ficam fora da fusão.
    for (const item of [...animated, ...balloons]) item.userData.noMerge = true;
    mergeStaticGroup(group);
  }

  function update(dt) {
    elapsed += dt;
    animated.forEach((banner, i) => {
      banner.rotation.z = Math.sin(elapsed * 1.6 + i * 1.7) * 0.045;
    });
    balloons.forEach((balloon) => {
      balloon.position.y += Math.sin(elapsed * 2 + balloon.userData.phase) * dt * 0.35;
      balloon.rotation.z = Math.sin(elapsed * 1.4 + balloon.userData.phase) * 0.08;
    });
  }

  function state() {
    let meshes = 0;
    group.traverse((child) => { if (child.isMesh) meshes += 1; });
    return { meshes, balloons: balloons.length, signature };
  }

  return { group, setMarketing, update, state };
}
