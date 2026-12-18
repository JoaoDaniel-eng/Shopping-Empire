// ─────────────────────────────────────────────────────────────────────────────
// Funcionários no ambiente 3D (Prompt 05): cada funcionário do quadro aparece
// em frente à sua loja, de uniforme da função (gerente de terno com gravata,
// supervisor de boné), diferente dos clientes que passeiam. Animação leve:
// balanço do corpo e aceno de atendimento. Figuras simplificadas e materiais
// em cache para não explodir os draw calls; a cena só reconstrói quando o
// quadro muda (contratar/demitir/evoluir), sem recarregar a página.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { lotById } from '../data/catalog.js';
import { managerDefById, staffRoleById } from '../data/staffConfig.js';
import { hashText } from '../systems/staff.js';
import { box, cylinder, mat, sphere } from './materials.js';
import { mergeVertexColored } from './mergeStatic.js';
import { FLOOR_HEIGHT } from '../data/floorsConfig.js';

const SKINS = [0xf2c79b, 0xd99e6a, 0xa96b42, 0x7a4a2b, 0xffd9b3];
const HAIRS = [0x3a2a1c, 0x14100c, 0x8a5a2b, 0xd9b26a, 0xb0b0b0];
const PANTS = 0x3d4a6b;

function createStaffFigure(employee) {
  const role = staffRoleById(employee.role);
  const manager = employee.role === 'gerente' ? managerDefById(employee.managerId) : null;
  const uniform = manager ? manager.appearance.color : (role?.uniform ?? '#2e7d7b');
  const seed = hashText(employee.id);
  const skin = SKINS[seed % SKINS.length];
  const hair = HAIRS[Math.floor(seed / 7) % HAIRS.length];
  const figure = new THREE.Group();

  // Pernas (calça social; gerente usa a cor do terno).
  const pantsColor = manager ? uniform : PANTS;
  const legs = [];
  for (const side of [-1, 1]) {
    const leg = cylinder(0.11, 0.13, 0.78, pantsColor, 9);
    leg.position.set(side * 0.15, 0.39, 0);
    leg.castShadow = false;
    legs.push(leg);
    figure.add(leg);
  }
  // Corpo com a cor do uniforme da função.
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.34, 0.5, 4, 10),
    mat(uniform, { roughness: 0.75 }),
  );
  body.position.y = 1.22;
  body.castShadow = true;
  figure.add(body);
  // Camisa branca + gravata do gerente; crachá dourado do supervisor/gerente.
  if (manager) {
    const shirt = box(0.3, 0.52, 0.08, 0xffffff);
    shirt.position.set(0, 1.32, 0.31);
    shirt.castShadow = false;
    const tie = box(0.11, 0.44, 0.05, manager.appearance.accent);
    tie.position.set(0, 1.28, 0.37);
    tie.castShadow = false;
    figure.add(shirt, tie);
  }
  const tier = employee.careerTier ?? 0;
  if (employee.role === 'supervisor' || employee.role === 'gerente' || tier >= 3) {
    // Crachá cresce/brilha com a carreira: especialista prata, supervisor+ ouro.
    const badge = sphere(tier >= 4 ? 0.12 : 0.09, tier >= 3 && tier < 4 ? 0xd9dee6 : 0xf2b544, { roughness: 0.35 });
    badge.position.set(0.2, 1.42, 0.3);
    badge.castShadow = false;
    figure.add(badge);
  }
  // Braços articulados para acenar/atender.
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    const limb = cylinder(0.09, 0.1, 0.62, uniform, 9);
    limb.position.y = -0.3;
    limb.castShadow = false;
    const hand = sphere(0.1, skin);
    hand.position.y = -0.64;
    hand.castShadow = false;
    arm.add(limb, hand);
    arm.position.set(side * 0.42, 1.48, 0);
    arm.rotation.z = side * 0.16;
    arms.push(arm);
    figure.add(arm);
  }
  // Cabeça + cabelo; supervisor usa boné da cor do uniforme.
  const head = sphere(0.3, skin, { roughness: 0.65 });
  head.position.y = 1.92;
  figure.add(head);
  if (employee.role === 'supervisor') {
    const capTop = sphere(0.32, uniform, { roughness: 0.8 });
    capTop.scale.set(1, 0.55, 1);
    capTop.position.y = 2.08;
    capTop.castShadow = false;
    const brim = cylinder(0.3, 0.34, 0.06, uniform, 14);
    brim.scale.z = 1.25;
    brim.position.set(0, 2.02, 0.22);
    brim.castShadow = false;
    figure.add(capTop, brim);
  } else {
    const hairCap = sphere(0.315, hair, { roughness: 0.9 });
    hairCap.scale.set(1, 0.82, 1);
    hairCap.position.set(0, 2.02, -0.04);
    hairCap.castShadow = false;
    figure.add(hairCap);
  }
  figure.scale.setScalar(employee.role === 'gerente' ? 1.04 : 0.98);
  // Corpo/cabeça/uniforme numa malha só (cores por vértice); braços idem.
  mergeVertexColored(figure, new Set(arms));
  for (const arm of arms) mergeVertexColored(arm);
  return { figure, arms, role: employee.role, phase: (seed % 628) / 100 };
}

const DEPARTMENT_PATROLS = {
  seguranca: {
    uniform: '#24365e', accent: 0xf2b544, max: 4,
    route: [[-20, 1.8], [0, 2.2], [20, 1.8], [22, -1.8], [0, -2.2], [-22, -1.8]],
  },
  'limpeza-manutencao': {
    uniform: '#2e8b6e', accent: 0xbfe8d8, max: 4,
    route: [[-7.6, 0], [-5.4, 5.4], [0, 7.6], [5.4, 5.4], [7.6, 0], [5.4, -5.4], [0, -7.6], [-5.4, -5.4]],
  },
  atendimento: {
    uniform: '#e94f64', accent: 0xffe3d3, max: 3,
    route: [[-1.9, 24], [-1.9, 8], [-4.5, 1.8], [4.5, 1.8], [1.9, 8], [1.9, 24]],
  },
  // Etapa 17: funções operacionais alocadas por área (rota = área do mapa).
  limpeza: { uniform: '#2e8b6e', accent: 0xbfe8d8, max: 5, route: [] },
  manutencao: { uniform: '#e07b2a', accent: 0xffe3c2, max: 4, route: [] },
  supervisao: { uniform: '#1f7a6d', accent: 0xf2b544, max: 3, route: [] },
};

function createDepartmentFigure(kind, index, options = {}) {
  const spec = DEPARTMENT_PATROLS[kind];
  const seed = hashText(options.seedKey ?? `${kind}-${index}`);
  const skin = SKINS[seed % SKINS.length];
  const hair = HAIRS[Math.floor(seed / 7) % HAIRS.length];
  const figure = new THREE.Group();
  for (const side of [-1, 1]) {
    const leg = cylinder(0.11, 0.13, 0.78, PANTS, 9);
    leg.position.set(side * 0.15, 0.39, 0);
    leg.castShadow = false;
    figure.add(leg);
  }
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.34, 0.5, 4, 10),
    mat(spec.uniform, { roughness: 0.75 }),
  );
  body.position.y = 1.22;
  body.castShadow = true;
  figure.add(body);
  const badge = sphere(0.09, spec.accent, { roughness: 0.35 });
  badge.position.set(0.2, 1.42, 0.3);
  badge.castShadow = false;
  figure.add(badge);
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    const limb = cylinder(0.09, 0.1, 0.62, spec.uniform, 9);
    limb.position.y = -0.3;
    limb.castShadow = false;
    const hand = sphere(0.1, skin);
    hand.position.y = -0.64;
    hand.castShadow = false;
    arm.add(limb, hand);
    arm.position.set(side * 0.42, 1.48, 0);
    arm.rotation.z = side * 0.16;
    arms.push(arm);
    figure.add(arm);
  }
  const head = sphere(0.3, skin, { roughness: 0.65 });
  head.position.y = 1.92;
  figure.add(head);
  if (['seguranca', 'limpeza-manutencao', 'limpeza', 'manutencao', 'supervisao'].includes(kind)) {
    const capTop = sphere(0.32, spec.uniform, { roughness: 0.8 });
    capTop.scale.set(1, 0.55, 1);
    capTop.position.y = 2.08;
    capTop.castShadow = false;
    const brim = cylinder(0.3, 0.34, 0.06, spec.uniform, 14);
    brim.scale.z = 1.25;
    brim.position.set(0, 2.02, 0.22);
    brim.castShadow = false;
    figure.add(capTop, brim);
  } else {
    const hairCap = sphere(0.315, hair, { roughness: 0.9 });
    hairCap.scale.set(1, 0.82, 1);
    hairCap.position.set(0, 2.02, -0.04);
    hairCap.castShadow = false;
    figure.add(hairCap);
  }
  if (kind === 'seguranca') {
    const radio = box(0.16, 0.3, 0.1, 0x1d2430);
    radio.position.set(-0.38, 1.35, 0.28);
    radio.castShadow = false;
    figure.add(radio);
  } else if (kind === 'limpeza-manutencao' || kind === 'limpeza') {
    const cart = box(0.72, 0.62, 0.5, 0xf2b544);
    cart.position.set(0.62, 0.48, 0.42);
    cart.castShadow = false;
    const bucket = cylinder(0.24, 0.19, 0.34, 0x3a9ad9, 12);
    bucket.position.set(0.62, 0.96, 0.42);
    bucket.castShadow = false;
    figure.add(cart, bucket);
    if (kind === 'limpeza') {
      const broomStick = cylinder(0.035, 0.035, 1.25, 0x9a6a44, 7);
      broomStick.rotation.z = 0.55;
      broomStick.position.set(-0.55, 0.85, 0.35);
      broomStick.castShadow = false;
      const broomHead = box(0.42, 0.22, 0.14, 0xf2d06b);
      broomHead.position.set(-0.88, 0.3, 0.35);
      broomHead.castShadow = false;
      figure.add(broomStick, broomHead);
    }
    for (const side of [-1, 1]) {
      const wheel = cylinder(0.13, 0.13, 0.08, 0x333333, 10);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(0.62 + side * 0.3, 0.13, 0.42);
      wheel.castShadow = false;
      figure.add(wheel);
    }
  } else if (kind === 'manutencao') {
    // Maleta de ferramentas do técnico.
    const toolbox = box(0.62, 0.34, 0.3, 0xc0392b);
    toolbox.position.set(0.58, 0.42, 0.3);
    toolbox.castShadow = false;
    const handle = box(0.34, 0.07, 0.08, 0x7b241c);
    handle.position.set(0.58, 0.64, 0.3);
    handle.castShadow = false;
    const wrench = box(0.08, 0.4, 0.06, 0xb8c0c8);
    wrench.rotation.z = 0.5;
    wrench.position.set(-0.4, 0.95, 0.3);
    wrench.castShadow = false;
    figure.add(toolbox, handle, wrench);
  } else if (kind === 'supervisao') {
    // Prancheta do supervisor acompanhando a equipe.
    const clipboard = box(0.42, 0.56, 0.06, 0x8a5a2b);
    clipboard.rotation.x = -0.35;
    clipboard.position.set(0.42, 1.05, 0.42);
    clipboard.castShadow = false;
    const sheet = box(0.34, 0.46, 0.07, 0xffffff);
    sheet.rotation.x = -0.35;
    sheet.position.set(0.42, 1.06, 0.43);
    sheet.castShadow = false;
    figure.add(clipboard, sheet);
  } else if (kind === 'atendimento') {
    for (const side of [-1, 1]) {
      const earPad = sphere(0.12, 0x24365e);
      earPad.scale.set(0.55, 1, 1);
      earPad.position.set(side * 0.3, 1.94, 0);
      earPad.castShadow = false;
      figure.add(earPad);
    }
    const mic = cylinder(0.025, 0.025, 0.34, 0x24365e, 6);
    mic.rotation.z = 1.15;
    mic.position.set(0.22, 1.78, 0.24);
    mic.castShadow = false;
    figure.add(mic);
  }
  mergeVertexColored(figure, new Set(arms));
  for (const arm of arms) mergeVertexColored(arm);
  const route = options.route?.length ? options.route : spec.route;
  const curve = new THREE.CatmullRomCurve3(
    route.map(([x, z]) => new THREE.Vector3(x, options.baseY ?? 0.16, z)),
    true, 'catmullrom', 0.08,
  );
  return {
    figure, arms, kind, curve, areaId: options.areaId ?? null,
    personId: options.personId ?? null,
    offset: (index * 0.23 + (seed % 20) / 100) % 1,
    speed: 0.008 + (seed % 5) * 0.0007,
    phase: (seed % 628) / 100,
  };
}

/**
 * Camada de funcionários do mapa. `setStores(instances)` sincroniza com os
 * quadros do estado (só reconstrói se algo mudou); `update(t)` anima.
 * `setDepartments(report)` adiciona patrulhas leves dos departamentos
 * (segurança, limpeza/manutenção e atendimento), no máximo 12 agentes.
 */
export function createStaffFigures() {
  const group = new THREE.Group();
  let figures = [];
  let signature = '';
  let departmentFigures = [];
  let departmentSignature = '';
  let departmentActiveFloor = 0;
  // LOD (polimento): de longe, só parte das figuras renderiza (a equipe
  // real e os salários não mudam; perto, todos voltam).
  let performanceFraction = 1;
  const perfVisible = (index, total) => index < Math.max(1, Math.ceil(total * performanceFraction));
  function applyPerformanceVisibility() {
    figures.forEach((item, i) => {
      item.figure.visible = item.floorVisible !== false && perfVisible(i, figures.length);
    });
    departmentFigures.forEach((item, i) => {
      item.figure.visible = perfVisible(i, departmentFigures.length);
    });
  }

  function setStores(instances, activeFloor = 0) {
    const nextSignature = `${activeFloor}|` + instances
      .map((inst) => `${inst.id}:${(inst.staff ?? []).map((e) => `${e.id}/${e.role}/${e.level}`).join(',')}`)
      .join('|');
    if (nextSignature === signature) return;
    signature = nextSignature;
    for (const item of figures) group.remove(item.figure);
    figures = [];
    for (const instance of instances) {
      const lot = lotById(instance.lotId);
      const roster = instance.staff ?? [];
      if (!lot || !roster.length) continue;
      // Fileira em frente à fachada (sul do lote); segunda fileira se lotar.
      const perRow = Math.min(roster.length, 6);
      const spacing = Math.min(1.55, 9.5 / Math.max(1, perRow));
      roster.forEach((employee, index) => {
        const row = Math.floor(index / 6);
        const col = index % 6;
        const inRow = Math.min(6, roster.length - row * 6);
        const item = createStaffFigure(employee);
        // Fileira em frente à fachada, virada conforme o lote/pavimento.
        const rot = lot.rotationY ?? 0;
        const localX = (col - (inRow - 1) / 2) * spacing;
        const localZ = 4.9 - row * 1.5;
        const baseY = (lot.floor ?? 0) * FLOOR_HEIGHT + 0.16;
        item.figure.position.set(
          lot.x + localX * Math.cos(rot) + localZ * Math.sin(rot),
          baseY,
          lot.z - localX * Math.sin(rot) + localZ * Math.cos(rot),
        );
        item.figure.rotation.y = rot + ((hashText(employee.id) % 40) - 20) / 100;
        item.floorVisible = (lot.floor ?? 0) === activeFloor || activeFloor === 0 && (lot.floor ?? 0) === 0;
        item.figure.visible = item.floorVisible;
        item.baseY = baseY;
        group.add(item.figure);
        figures.push(item);
      });
    }
  }

  function setDepartments(report, activeFloor = 0, operations = null) {
    applyPerformanceVisibility();
    departmentActiveFloor = activeFloor;
    // Etapa 17: agentes operacionais são as pessoas nomeadas alocadas por
    // área (limpeza/manutenção/segurança/supervisão), pool limitado;
    // atendimento continua como patrulha do departamento.
    const agents = [];
    if (operations?.people && operations?.areas) {
      const areaById = new Map(operations.areas.map((a) => [a.id, a]));
      const visible = operations.people.filter(
        (person) => (areaById.get(person.areaId)?.floor ?? 0) === activeFloor,
      );
      for (const person of visible.slice(0, 9)) {
        const area = areaById.get(person.areaId);
        const route = [];
        for (let i = 0; i < 8; i += 1) {
          const angle = (i / 8) * Math.PI * 2;
          route.push([
            area.center.x + Math.cos(angle) * area.radius * 0.42,
            area.center.z + Math.sin(angle) * area.radius * 0.3,
          ]);
        }
        agents.push({
          kind: person.functionId,
          seedKey: person.id,
          route,
          areaId: person.areaId,
          personId: person.id,
          baseY: area.floor * FLOOR_HEIGHT + 0.16,
        });
      }
    } else {
      for (const kind of ['seguranca', 'limpeza-manutencao']) {
        const spec = DEPARTMENT_PATROLS[kind];
        const dept = report?.byId?.[kind];
        const count = dept?.activated
          ? Math.min(spec.max, Math.max(1, Math.ceil(dept.headcount / 2)))
          : 0;
        for (let i = 0; i < count; i += 1) agents.push({ kind, seedKey: `${kind}-${i}` });
      }
    }
    if (activeFloor === 0) {
      const spec = DEPARTMENT_PATROLS.atendimento;
      const dept = report?.byId?.atendimento;
      const count = dept?.activated
        ? Math.min(spec.max, Math.max(1, Math.ceil(dept.headcount / 2)))
        : 0;
      for (let i = 0; i < count; i += 1) {
        agents.push({ kind: 'atendimento', seedKey: `atendimento-${i}` });
      }
    }
    const nextSignature = `${activeFloor}|` + agents
      .map((a) => `${a.kind}:${a.seedKey}:${a.areaId ?? ''}`).join('|');
    if (nextSignature !== departmentSignature) {
      departmentSignature = nextSignature;
      for (const item of departmentFigures) group.remove(item.figure);
      departmentFigures = agents.slice(0, 12).map((agent, i) => {
        const item = createDepartmentFigure(agent.kind, i, agent);
        group.add(item.figure);
        return item;
      });
    }
    applyPerformanceVisibility();
  }

  return {
    group,
    setStores,
    setDepartments,
    setPerformanceProfile(fraction = 1) {
      performanceFraction = Math.min(1, Math.max(0.2, fraction));
      applyPerformanceVisibility();
    },
    get performanceFraction() { return performanceFraction; },
    get count() { return figures.length; },
    get patrolCount() { return departmentFigures.length; },
    departmentState() {
      return {
        patrolCount: departmentFigures.length,
        visiblePatrols: departmentFigures.filter((item) => item.figure.visible).length,
        byKind: Object.fromEntries(Object.keys(DEPARTMENT_PATROLS).map((kind) => [
          kind, departmentFigures.filter((item) => item.kind === kind).length,
        ])),
        positions: departmentFigures.map((item) => ({
          kind: item.kind, areaId: item.areaId, personId: item.personId,
          x: Math.round(item.figure.position.x * 10) / 10,
          z: Math.round(item.figure.position.z * 10) / 10,
        })),
      };
    },
    update(t) {
      for (const item of departmentFigures) {
        if (!item.figure.visible) continue;
        const u = (t * item.speed + item.offset) % 1;
        const point = item.curve.getPointAt(u);
        const tangent = item.curve.getTangentAt(u);
        item.figure.position.set(
          point.x,
          point.y + Math.abs(Math.sin(t * 5 + item.phase)) * 0.05,
          point.z,
        );
        item.figure.rotation.y = Math.atan2(tangent.x, tangent.z);
        item.arms[0].rotation.x = Math.sin(t * 5 + item.phase) * 0.42;
        item.arms[1].rotation.x = ['limpeza-manutencao', 'limpeza', 'manutencao', 'supervisao'].includes(item.kind)
          ? -0.72
          : -Math.sin(t * 5 + item.phase) * 0.42;
      }
      for (const item of figures) {
        if (!item.figure.visible) continue;
        const bob = Math.abs(Math.sin(t * 2.4 + item.phase)) * 0.045;
        item.figure.position.y = item.baseY + bob;
        if (item.role === 'atendente' || item.role === 'vendedor') {
          // Aceno de atendimento com o braço direito.
          item.arms[1].rotation.z = -2.35 + Math.sin(t * 5.2 + item.phase) * 0.38;
          item.arms[1].rotation.x = 0;
          item.arms[0].rotation.x = Math.sin(t * 2.4 + item.phase) * 0.18;
        } else if (item.role === 'caixa') {
          // Braços trabalhando no balcão imaginário.
          item.arms[0].rotation.x = -0.85 + Math.sin(t * 4.4 + item.phase) * 0.22;
          item.arms[1].rotation.x = -0.85 + Math.cos(t * 4.4 + item.phase) * 0.22;
        } else {
          // Supervisor/gerente: postura firme, balanço discreto.
          item.arms[0].rotation.x = Math.sin(t * 1.8 + item.phase) * 0.1;
          item.arms[1].rotation.x = -Math.sin(t * 1.8 + item.phase) * 0.1;
          item.arms[0].rotation.z = 0.3;
          item.arms[1].rotation.z = -0.3;
        }
      }
    },
  };
}
