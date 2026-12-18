// ─────────────────────────────────────────────────────────────────────────────
// Evolução visual das lojas (Prompt 06).
//
// Kit reutilizável de marcos visuais aplicado sobre qualquer loja do
// catálogo, parametrizado pela cor de identidade dela — sem reconstruir cada
// modelo e sem ser só troca de cor: elementos 3D novos aparecem conforme o
// nível sobe (luzinhas e floreiras no 2, placa iluminada e marquise no 4,
// pergolado no 6, acabamento premium dourado no 8 e estrela luminosa no 10).
// As melhorias especiais também ganham uma peça visual correspondente
// (mesas novas, expositores, cabines, telão, lounge…).
//
// Convenções iguais às lojas: frente para +z, base em y=0, prédio de
// ~10,8 × 6,8 com placa por volta de y≈6. O kit é um grupo filho do modelo
// da loja; world.js troca o kit quando nível/especiais mudam.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { mergeStaticGroup } from './mergeStatic.js';
import {
  PALETTE, at, box, cone, cylinder, mat, roundedBox, sphere,
} from './materials.js';
import { createBench, createBush, createPlanter } from './props.js';
import { terraceTable } from './store.js';
import { specialUpgradeById } from '../data/upgradesConfig.js';

const accentHex = (def) => new THREE.Color(def.model.accent).getHex();
const GOLD = PALETTE.gold;

/** Cordão de luzinhas em catenária (instanciado: 1 draw call por cordão). */
function stringLights(accent, { y = 4.9, z = 4.05, width = 11.4, sag = 0.75, count = 15 } = {}) {
  const group = new THREE.Group();
  const points = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    points.push(new THREE.Vector3(
      -width / 2 + width * t,
      y - Math.sin(t * Math.PI) * sag,
      z,
    ));
  }
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: 0x77502f }),
  );
  group.add(line);
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.14, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xffc766, emissiveIntensity: 0.85, roughness: 0.35,
    }),
    count,
  );
  const colors = [new THREE.Color(accent), new THREE.Color(GOLD), new THREE.Color(0xfff3df)];
  const matrix = new THREE.Matrix4();
  points.forEach((point, i) => {
    matrix.makeTranslation(point.x, point.y - 0.16, point.z);
    bulbs.setMatrixAt(i, matrix);
    bulbs.setColorAt(i, colors[i % colors.length]);
  });
  bulbs.instanceMatrix.needsUpdate = true;
  if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
  group.add(bulbs);
  return group;
}

/** Bandeirinhas triangulares da cor da loja entre dois pontos. */
function accentBunting(accent, from, to, sag = 0.6) {
  const group = new THREE.Group();
  const segments = 12;
  const points = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = from.clone().lerp(to, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    points.push(p);
  }
  group.add(new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color: 0x77502f }),
  ));
  const shape = new THREE.Shape();
  shape.moveTo(-0.24, 0);
  shape.lineTo(0.24, 0);
  shape.lineTo(0, -0.55);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  const mats = [accent, 0xfff3df, GOLD].map((color) => new THREE.MeshStandardMaterial({
    color, side: THREE.DoubleSide, roughness: 0.8,
  }));
  for (let i = 1; i < segments; i++) {
    const flag = new THREE.Mesh(geo, mats[i % mats.length]);
    flag.position.copy(points[i]);
    flag.castShadow = true;
    group.add(flag);
  }
  return group;
}

// ── Marcos visuais por nível ─────────────────────────────────────────────────

/** Nível 2: luzinhas, floreiras e bandeirinhas. */
function milestone2(def, accent) {
  const group = new THREE.Group();
  group.add(stringLights(accent, { y: 5.0, z: 4.1 }));
  group.add(stringLights(accent, { y: 5.75, z: 3.75, width: 10.2, sag: 0.6, count: 13 }));
  group.add(accentBunting(
    accent,
    new THREE.Vector3(-5.7, 4.35, 4.35),
    new THREE.Vector3(5.7, 4.35, 4.35),
  ));
  for (const side of [-1, 1]) {
    group.add(at(createPlanter(910 + side, 1.15), side * 6.15, 0.1, 4.55));
    const banner = roundedBox(0.85, 2.3, 0.1, accent, 0.05);
    banner.position.set(side * 5.55, 2.9, 3.62);
    const bannerTip = cone(0.42, 0.7, accent, 4);
    bannerTip.rotation.x = Math.PI;
    bannerTip.rotation.y = Math.PI / 4;
    bannerTip.position.set(side * 5.55, 1.42, 3.62);
    group.add(banner, bannerTip);
  }
  return group;
}

/** Nível 4: moldura luminosa da placa, marquise ampliada e lanternas. */
function milestone4(def, accent) {
  const group = new THREE.Group();
  // Moldura luminosa ao redor da área da placa (placa fica em y≈6, z≈3,05).
  const glow = { emissive: accent, emissiveIntensity: 0.55, roughness: 0.4 };
  const frameW = 8.8;
  const frameH = 2.5;
  const frameY = 6.05;
  const frameZ = 3.42;
  for (const side of [-1, 1]) {
    const horizontal = roundedBox(frameW, 0.22, 0.22, accent, 0.09, glow);
    horizontal.position.set(0, frameY + side * (frameH / 2), frameZ);
    const vertical = roundedBox(0.22, frameH, 0.22, accent, 0.09, glow);
    vertical.position.set(side * (frameW / 2), frameY, frameZ);
    const bulb = sphere(0.2, 0xfff2cf, { emissive: 0xffdf9e, emissiveIntensity: 1.1 });
    bulb.position.set(side * (frameW / 2), frameY + frameH / 2, frameZ);
    group.add(horizontal, vertical, bulb);
  }
  // Marquise ampliada sobre a entrada, com borda de bolinhas da cor da loja.
  const marquee = roundedBox(11.6, 0.28, 2.1, accent, 0.1);
  marquee.position.set(0, 4.28, 4.35);
  const marqueeTrim = roundedBox(11.6, 0.16, 0.16, GOLD, 0.06, {
    emissive: GOLD, emissiveIntensity: 0.25,
  });
  marqueeTrim.position.set(0, 4.08, 5.38);
  group.add(marquee, marqueeTrim);
  const scallops = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.21, 10, 8),
    mat(0xfff3df, { roughness: 0.8 }),
    17,
  );
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < 17; i++) {
    matrix.makeTranslation(-5.6 + i * 0.7, 3.98, 5.38);
    scallops.setMatrixAt(i, matrix);
  }
  scallops.instanceMatrix.needsUpdate = true;
  group.add(scallops);
  for (const side of [-1, 1]) {
    const rod = cylinder(0.045, 0.045, 2.0, PALETTE.woodDark, 7);
    rod.position.set(side * 5.4, 4.95, 4.9);
    rod.rotation.x = 0.7;
    group.add(rod);
    // Lanterna de entrada.
    const post = cylinder(0.07, 0.1, 2.9, PALETTE.tealDark, 9);
    post.position.set(side * 6.35, 1.45, 5.15);
    const lantern = roundedBox(0.52, 0.68, 0.52, 0xfff2cf, 0.1, {
      emissive: 0xffdf9e, emissiveIntensity: 0.9, roughness: 0.35,
    });
    lantern.position.set(side * 6.35, 3.2, 5.15);
    const cap = cone(0.48, 0.4, accent, 4);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(side * 6.35, 3.72, 5.15);
    group.add(post, lantern, cap);
  }
  return group;
}

/** Nível 6: pergolado de madeira com plantas sobre a área dos clientes. */
function milestone6(def, accent) {
  const group = new THREE.Group();
  const postXs = [-5.7, 5.7];
  const postZs = [3.95, 5.65];
  for (const x of postXs) {
    for (const z of postZs) {
      const post = roundedBox(0.3, 4.7, 0.3, PALETTE.woodDark, 0.07);
      post.position.set(x, 2.35, z);
      group.add(post);
      // Trepadeira subindo no poste da frente.
      if (z > 5) {
        for (let i = 0; i < 3; i++) {
          const vine = sphere(0.34 - i * 0.05, i % 2 ? 0x5da84e : 0x7cc464, { flat: true });
          vine.position.set(x + (i % 2 ? 0.22 : -0.22), 1.1 + i * 1.15, z + 0.12);
          group.add(vine);
        }
      }
    }
    const sideBeam = roundedBox(0.26, 0.3, 2.3, PALETTE.wood, 0.06);
    sideBeam.position.set(x, 4.82, 4.8);
    group.add(sideBeam);
  }
  for (let i = 0; i < 7; i++) {
    const beam = roundedBox(12.1, 0.24, 0.3, i % 2 ? PALETTE.wood : PALETTE.woodDark, 0.06);
    beam.position.set(0, 5.02, 3.85 + i * 0.32);
    group.add(beam);
  }
  // Plantas penduradas e luzinhas sob o pergolado.
  for (const x of [-4.2, -1.4, 1.4, 4.2]) {
    const pot = cylinder(0.3, 0.22, 0.42, accent, 12);
    pot.position.set(x, 4.35, 5.55);
    const plant = sphere(0.42, 0x5da84e, { flat: true });
    plant.position.set(x, 4.72, 5.55);
    plant.scale.y = 0.75;
    group.add(pot, plant);
  }
  group.add(stringLights(accent, { y: 4.65, z: 5.7, width: 11.2, sag: 0.55, count: 15 }));
  return group;
}

/** Nível 8: acabamento premium dourado, tapete e topiárias. */
function milestone8(def, accent) {
  const group = new THREE.Group();
  const goldGlow = { emissive: GOLD, emissiveIntensity: 0.3, roughness: 0.35 };
  const cornice = roundedBox(11.5, 0.34, 0.34, GOLD, 0.1, goldGlow);
  cornice.position.set(0, 5.28, 3.62);
  group.add(cornice);
  for (const side of [-1, 1]) {
    const strip = roundedBox(0.3, 4.6, 0.3, GOLD, 0.09, goldGlow);
    strip.position.set(side * 5.42, 2.8, 3.62);
    const finial = sphere(0.34, GOLD, goldGlow);
    finial.position.set(side * 5.42, 5.62, 3.62);
    group.add(strip, finial);
    // Topiária em vaso dourado ladeando a entrada.
    const pot = cylinder(0.55, 0.42, 0.8, GOLD, 14, { roughness: 0.45 });
    pot.position.set(side * 4.35, 0.5, 5.35);
    const trunk = cylinder(0.07, 0.09, 0.7, PALETTE.woodDark, 8);
    trunk.position.set(side * 4.35, 1.2, 5.35);
    const ballA = sphere(0.62, 0x4c9440, { flat: true });
    ballA.position.set(side * 4.35, 1.95, 5.35);
    const ballB = sphere(0.42, 0x5da84e, { flat: true });
    ballB.position.set(side * 4.35, 2.75, 5.35);
    group.add(pot, trunk, ballA, ballB);
  }
  // Tapete de entrada na cor da loja com borda dourada.
  const carpet = box(3.1, 0.09, 3.0, accent, { roughness: 0.95 });
  carpet.position.set(0, 0.2, 5.15);
  carpet.castShadow = false;
  group.add(carpet);
  for (const side of [-1, 1]) {
    const edge = box(0.16, 0.1, 3.0, GOLD, { roughness: 0.5 });
    edge.position.set(side * 1.62, 0.2, 5.15);
    edge.castShadow = false;
    group.add(edge);
  }
  return group;
}

/** Nível 10: estrela dourada luminosa girando sobre o telhado. */
function milestone10(def, accent) {
  const group = new THREE.Group();
  const pole = cylinder(0.09, 0.13, 2.6, PALETTE.woodDark, 9);
  pole.position.set(0, 6.9, -0.4);
  group.add(pole);
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 ? 0.62 : 1.45;
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) starShape.moveTo(x, y);
    else starShape.lineTo(x, y);
  }
  starShape.closePath();
  const star = new THREE.Mesh(
    new THREE.ExtrudeGeometry(starShape, { depth: 0.34, bevelEnabled: false }),
    new THREE.MeshStandardMaterial({
      color: GOLD, emissive: 0xffb52e, emissiveIntensity: 0.75, roughness: 0.3,
    }),
  );
  star.position.set(0, 8.85, -0.57);
  star.castShadow = true;
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(1.95, 0.09, 10, 40),
    new THREE.MeshStandardMaterial({
      color: accent, emissive: accent, emissiveIntensity: 0.5, roughness: 0.4,
    }),
  );
  halo.position.set(0, 8.85, -0.4);
  const spinner = new THREE.Group();
  spinner.add(star, halo);
  spinner.position.set(0, 0, 0);
  group.add(spinner);
  group.userData.spin = spinner;
  // Feixe de luz discreto sob a estrela.
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(1.7, 2.6, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffe9a8, transparent: true, opacity: 0.16,
      depthWrite: false, side: THREE.DoubleSide,
    }),
  );
  beam.position.set(0, 7.1, -0.4);
  group.add(beam);
  return group;
}

const MILESTONE_BUILDERS = {
  2: milestone2, 4: milestone4, 6: milestone6, 8: milestone8, 10: milestone10,
};

// ── Peças visuais das melhorias especiais ────────────────────────────────────

function displayStand(accent, x, z, colors) {
  const group = new THREE.Group();
  const base = roundedBox(1.7, 0.95, 0.7, PALETTE.cream, 0.08);
  base.position.y = 0.58;
  const top = roundedBox(1.85, 0.12, 0.85, accent, 0.05);
  top.position.y = 1.12;
  group.add(base, top);
  colors.forEach((color, i) => {
    const item = roundedBox(0.34, 0.5 + (i % 2) * 0.22, 0.34, color, 0.06);
    item.position.set(-0.55 + i * 0.55, 1.45 + (i % 2) * 0.11, 0);
    group.add(item);
  });
  group.position.set(x, 0.1, z);
  return group;
}

function annex(accent, label) {
  const group = new THREE.Group();
  const body = roundedBox(2.1, 3.1, 4.2, 0xfff3df, 0.14);
  body.position.set(6.35, 1.65, 0.4);
  const roof = roundedBox(2.45, 0.3, 4.55, accent, 0.1);
  roof.position.set(6.35, 3.35, 0.4);
  const door = roundedBox(0.12, 2.1, 1.0, accent, 0.05);
  door.position.set(7.42, 1.25, 0.4);
  const windowPane = roundedBox(0.12, 1.1, 1.6, PALETTE.glass, 0.05, { roughness: 0.2 });
  windowPane.position.set(7.42, 2.2, 1.9);
  group.add(body, roof, door, windowPane);
  group.userData.label = label;
  return group;
}

function screenTotem(accent, x, z, big = false) {
  const group = new THREE.Group();
  const pole = cylinder(0.07, 0.1, 1.6, PALETTE.tealDark, 9);
  pole.position.y = 0.8;
  const frame = roundedBox(big ? 2.0 : 1.35, big ? 2.5 : 1.8, 0.16, 0x232e3a, 0.07);
  frame.position.y = big ? 2.7 : 2.35;
  const screen = roundedBox(big ? 1.75 : 1.12, big ? 2.25 : 1.55, 0.08, accent, 0.05, {
    emissive: accent, emissiveIntensity: 0.65, roughness: 0.3,
  });
  screen.position.set(0, frame.position.y, 0.1);
  group.add(pole, frame, screen);
  group.position.set(x, 0.1, z);
  group.rotation.y = x > 0 ? -0.35 : 0.35;
  return group;
}

const SPECIAL_VISUALS = {
  cozinha(def, accent) {
    const group = new THREE.Group();
    const vent = cylinder(0.42, 0.52, 1.5, 0xd8dee2, 14);
    vent.position.set(-3.9, 6.1, -1.7);
    const cap = cone(0.72, 0.5, accent, 14);
    cap.position.set(-3.9, 7.05, -1.7);
    group.add(vent, cap);
    for (let i = 0; i < 3; i++) {
      const steam = sphere(0.34 + i * 0.13, 0xffffff, { roughness: 1 });
      steam.material = steam.material.clone();
      steam.material.transparent = true;
      steam.material.opacity = 0.55 - i * 0.13;
      steam.castShadow = false;
      steam.position.set(-3.9 + i * 0.22, 7.55 + i * 0.55, -1.7);
      group.add(steam);
    }
    return group;
  },
  express(def, accent) {
    return screenTotem(accent, 6.05, 4.35);
  },
  mesas(def, accent) {
    const group = new THREE.Group();
    group.add(at(terraceTable(1.2), -3.9, 0.14, 5.45));
    group.add(at(terraceTable(2.6), 3.9, 0.14, 5.45));
    return group;
  },
  expositores(def, accent) {
    const group = new THREE.Group();
    group.add(displayStand(accent, -4.6, 4.5, [0xe2603f, 0x7ec8e3, 0xf2b544]));
    group.add(displayStand(accent, 4.6, 4.5, [0xf2a7bb, 0x2e7d7b, 0x7a5fb0]));
    return group;
  },
  variedade(def, accent) {
    const group = new THREE.Group();
    const rack = new THREE.Group();
    for (const side of [-1, 1]) {
      const post = cylinder(0.05, 0.05, 1.9, PALETTE.woodDark, 8);
      post.position.set(side * 1.05, 0.95, 0);
      rack.add(post);
    }
    const bar = cylinder(0.045, 0.045, 2.2, GOLD, 8);
    bar.rotation.z = Math.PI / 2;
    bar.position.y = 1.88;
    rack.add(bar);
    [0xe2603f, 0x7ec8e3, 0xf2b544, 0xf2a7bb, 0x2e7d7b].forEach((color, i) => {
      const garment = roundedBox(0.36, 0.95, 0.12, color, 0.05);
      garment.position.set(-0.85 + i * 0.43, 1.32, 0);
      rack.add(garment);
    });
    rack.position.set(-6.0, 0.12, 3.4);
    rack.rotation.y = 0.5;
    group.add(rack);
    return group;
  },
  provadores(def, accent) {
    return annex(accent, 'provadores');
  },
  tela(def, accent) {
    return screenTotem(accent, -6.05, 4.35);
  },
  bancada(def, accent) {
    const group = new THREE.Group();
    const bench = roundedBox(2.4, 0.95, 0.85, 0x33404f, 0.08);
    bench.position.set(4.7, 0.58, 4.55);
    const benchTop = roundedBox(2.55, 0.12, 0.98, accent, 0.05, {
      emissive: accent, emissiveIntensity: 0.3,
    });
    benchTop.position.set(4.7, 1.12, 4.55);
    group.add(bench, benchTop);
    [0x7ec8e3, 0xf2b544, 0xe2603f].forEach((color, i) => {
      const gadget = roundedBox(0.42, 0.62, 0.14, color, 0.05);
      gadget.position.set(4.05 + i * 0.65, 1.5, 4.55);
      gadget.rotation.x = -0.18;
      group.add(gadget);
    });
    return group;
  },
  imersiva(def, accent) {
    const group = new THREE.Group();
    group.add(screenTotem(accent, 6.0, 4.2, true));
    const arch = new THREE.Mesh(
      new THREE.TorusGeometry(2.5, 0.16, 10, 32, Math.PI),
      mat(accent, { emissive: accent, emissiveIntensity: 0.45, roughness: 0.4 }),
    );
    arch.position.set(0, 0.25, 5.85);
    arch.castShadow = true;
    group.add(arch);
    return group;
  },
  cabines(def, accent) {
    return annex(accent, 'cabines');
  },
  equipamentos(def, accent) {
    const group = new THREE.Group();
    group.add(displayStand(accent, -4.6, 4.5, [0xf2a7bb, 0xd96c9e, 0xf2b544]));
    for (let i = 0; i < 3; i++) {
      const bottle = cylinder(0.13, 0.16, 0.62, [0xd96c9e, 0xb76a8a, 0xf2b544][i], 10);
      bottle.position.set(4.15 + i * 0.5, 0.45, 4.6);
      const capTop = sphere(0.13, GOLD);
      capTop.position.set(4.15 + i * 0.5, 0.85, 4.6);
      group.add(bottle, capTop);
    }
    return group;
  },
  lounge(def, accent) {
    const group = new THREE.Group();
    const bench = createBench();
    bench.position.set(-4.7, 0.12, 5.5);
    bench.rotation.y = 0.25;
    group.add(bench);
    group.add(at(createPlanter(920, 1.05), -6.25, 0.1, 5.35));
    group.add(at(createBush(921, 1.0), 6.2, 0.1, 5.4));
    const rug = box(3.4, 0.07, 1.9, accent, { roughness: 0.95 });
    rug.position.set(-4.7, 0.17, 5.5);
    rug.castShadow = false;
    group.add(rug);
    return group;
  },
  // ── Lazer (Prompt 07) ────────────────────────────────────────────────────
  'salas-premium'(def, accent) {
    const group = new THREE.Group();
    // Tapete vermelho de estreia + postes dourados com cordão.
    const carpet = box(3.2, 0.07, 3.4, 0xb23a48, { roughness: 0.95 });
    carpet.position.set(0, 0.16, 5.3);
    carpet.castShadow = false;
    group.add(carpet);
    for (const side of [-1, 1]) {
      for (const z of [3.9, 6.7]) {
        const post = cylinder(0.06, 0.09, 1.05, GOLD, 10);
        post.position.set(side * 1.85, 0.62, z);
        const knob = sphere(0.12, GOLD);
        knob.position.set(side * 1.85, 1.2, z);
        group.add(post, knob);
      }
      const rope = cylinder(0.045, 0.045, 2.8, 0xb23a48, 8);
      rope.rotation.x = Math.PI / 2;
      rope.position.set(side * 1.85, 1.05, 5.3);
      group.add(rope);
    }
    return group;
  },
  programacao(def, accent) {
    const group = new THREE.Group();
    group.add(screenTotem(accent, -6.05, 4.35, true));
    group.add(screenTotem(accent, 6.05, 4.35));
    return group;
  },
  familia(def, accent) {
    const group = new THREE.Group();
    group.add(annex(accent, 'área da família'));
    const bench = createBench();
    bench.position.set(-4.7, 0.12, 5.5);
    bench.rotation.y = 0.25;
    group.add(bench);
    group.add(at(createPlanter(930, 1.05), -6.25, 0.1, 5.35));
    return group;
  },
  // ── Serviços (Prompt 07) ─────────────────────────────────────────────────
  prioritario(def, accent) {
    return screenTotem(accent, 6.05, 4.35);
  },
  'premium-servicos'(def, accent) {
    const group = new THREE.Group();
    group.add(displayStand(accent, -4.6, 4.5, [GOLD, accent, 0xfff3df]));
    for (const side of [-1, 1]) {
      const lantern = roundedBox(0.5, 0.66, 0.5, 0xfff2cf, 0.1, {
        emissive: 0xffdf9e, emissiveIntensity: 0.9, roughness: 0.35,
      });
      lantern.position.set(side * 6.3, 3.1, 5.1);
      const post = cylinder(0.07, 0.1, 2.8, PALETTE.tealDark, 9);
      post.position.set(side * 6.3, 1.4, 5.1);
      group.add(post, lantern);
    }
    return group;
  },
  estrutura(def, accent) {
    return annex(accent, 'estrutura ampliada');
  },
  // ── Atrações (Etapa 14): peças dos especiais próprios ────────────────────
  imersiva(def, accent) {
    const group = new THREE.Group();
    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.05, 0.09, 10, 28),
        mat(accent, { emissive: accent, emissiveIntensity: 0.85, roughness: 0.3 }),
      );
      ring.position.set(side * 5.9, 2.0, 4.9);
      const post = cylinder(0.07, 0.1, 1.0, PALETTE.tealDark, 9);
      post.position.set(side * 5.9, 0.55, 4.9);
      group.add(ring, post);
    }
    return group;
  },
  mesas(def, accent) {
    const group = new THREE.Group();
    for (const side of [-1, 1]) {
      const table = cylinder(0.62, 0.62, 0.09, PALETTE.cream, 14);
      table.position.set(side * 5.6, 0.95, 5.2);
      const leg = cylinder(0.07, 0.09, 0.85, PALETTE.tealDark, 9);
      leg.position.set(side * 5.6, 0.5, 5.2);
      const umbrella = cone(1.15, 0.55, accent, 10);
      umbrella.position.set(side * 5.6, 2.35, 5.2);
      const pole = cylinder(0.05, 0.05, 1.5, PALETTE.tealDark, 8);
      pole.position.set(side * 5.6, 1.65, 5.2);
      group.add(table, leg, umbrella, pole);
    }
    return group;
  },
  cozinha(def, accent) {
    const group = new THREE.Group();
    group.add(displayStand(accent, -5.9, 4.6, [GOLD, accent, 0xfff3df]));
    const cloche = sphere(0.55, GOLD, { roughness: 0.25, metalness: 0.55 });
    cloche.scale.y = 0.62;
    cloche.position.set(5.9, 1.55, 4.6);
    const counter = roundedBox(1.5, 1.0, 0.8, PALETTE.cream, 0.08);
    counter.position.set(5.9, 0.6, 4.6);
    group.add(cloche, counter);
    return group;
  },
  express(def, accent) {
    const group = new THREE.Group();
    group.add(screenTotem(accent, -6.05, 4.35, true));
    const stripe = roundedBox(3.4, 0.14, 0.5, accent, 0.05, {
      emissive: accent, emissiveIntensity: 0.5,
    });
    stripe.position.set(4.4, 0.18, 5.15);
    group.add(stripe);
    return group;
  },
  lounge(def, accent) {
    const group = new THREE.Group();
    for (const side of [-1, 1]) {
      const sofa = roundedBox(1.9, 0.65, 0.85, accent, 0.16);
      sofa.position.set(side * 5.5, 0.55, 5.1);
      const back = roundedBox(1.9, 0.8, 0.28, accent, 0.14);
      back.position.set(side * 5.5, 1.05, 4.78);
      const lamp = sphere(0.3, 0xfff2cf, {
        emissive: 0xffdf9e, emissiveIntensity: 0.9, roughness: 0.35,
      });
      lamp.position.set(side * 6.6, 2.2, 5.1);
      const post = cylinder(0.06, 0.08, 2.0, PALETTE.tealDark, 9);
      post.position.set(side * 6.6, 1.1, 5.1);
      group.add(sofa, back, lamp, post);
    }
    return group;
  },
};


/**
 * Funde as peças estáticas do kit por material (mergeStatic.js), para o kit
 * inteiro custar poucos draw calls mesmo no nível 10 com as 3 especiais.
 * Ficam de fora: a estrela que gira, os cordões instanciados e as linhas.
 */
function mergeStaticKit(kit, spinner) {
  mergeStaticGroup(kit, spinner ? new Set([spinner]) : new Set());
}

/**
 * Kit de evolução completo da loja: marcos até o nível atual + peças das
 * melhorias especiais compradas. `userData.spin` gira no loop (nível 10).
 */
export function createEvolutionKit(def, level, specialIds = []) {
  const accent = accentHex(def);
  const kit = new THREE.Group();
  kit.name = `evolution:${def.id}:lv${level}`;
  for (const [milestoneLevel, builder] of Object.entries(MILESTONE_BUILDERS)) {
    if (level >= Number(milestoneLevel)) kit.add(builder(def, accent));
  }
  for (const id of specialIds) {
    const special = specialUpgradeById(id);
    const builder = special ? SPECIAL_VISUALS[special.visual] : null;
    if (builder) kit.add(builder(def, accent));
  }
  const spinner = kit.children.find((child) => child.userData.spin)?.userData.spin;
  if (spinner) kit.userData.spin = spinner;
  mergeStaticKit(kit, spinner);
  kit.traverse((child) => {
    if (child.isMesh) child.userData.evolutionKit = true;
  });
  return kit;
}

/** Assinatura visual da instância (world.js troca o kit quando muda). */
export function evolutionSignature(instance) {
  const specials = [...(instance.specialUpgrades ?? [])].sort().join(',');
  return `${instance.level ?? 1}|${specials}`;
}
