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
import { box, cylinder } from './materials.js';
import { FLOOR_HEIGHT } from '../data/floorsConfig.js';
import {
  createStaffVariant, poseAttend, poseIdle, poseWalk, poseWork, withFarLod,
} from './lowpolyModels.js';

/**
 * Funcionário low-poly (Etapa 22): uniforme identificável por cargo, rosto,
 * roupa em camadas, crachá e elementos da carreira (especialista prata,
 * supervisor/gerente ouro); gerente com a cor/acento do candidato nomeado.
 */
function createStaffFigure(employee) {
  const role = staffRoleById(employee.role);
  const manager = employee.role === 'gerente' ? managerDefById(employee.managerId) : null;
  const seed = hashText(employee.id);
  const model = createStaffVariant(employee.role, seed, {
    uniform: manager ? manager.appearance.color : role?.uniform,
    accent: manager?.appearance.accent,
    careerTier: employee.careerTier ?? 0,
  });
  const lod = withFarLod(model);
  return {
    figure: lod.group, model, lod, role: employee.role,
    phase: (seed % 628) / 100,
  };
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
  const role = kind === 'limpeza-manutencao' ? 'limpeza' : kind;
  const model = createStaffVariant(role, seed, { uniform: spec.uniform });
  const lod = withFarLod(model);
  const figure = lod.group;
  if (kind === 'limpeza-manutencao' || kind === 'limpeza') {
    // Carrinho de limpeza com balde ao lado (prop simples, poucos meshes).
    const cart = new THREE.Group();
    const cartBody = box(0.72, 0.62, 0.5, 0xf2b544);
    cartBody.position.y = 0.48;
    const bucket = cylinder(0.24, 0.19, 0.34, 0x3a9ad9, 10);
    bucket.position.y = 0.96;
    cart.add(cartBody, bucket);
    for (const side of [-1, 1]) {
      const wheel = cylinder(0.13, 0.13, 0.08, 0x333333, 10);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 0.3, 0.13, 0);
      cart.add(wheel);
    }
    cart.position.set(0.78, 0, 0.3);
    cart.traverse((obj) => { if (obj.isMesh) obj.castShadow = false; });
    figure.add(cart);
  }
  const route = options.route?.length ? options.route : spec.route;
  const curve = new THREE.CatmullRomCurve3(
    route.map(([x, z]) => new THREE.Vector3(x, options.baseY ?? 0.16, z)),
    true, 'catmullrom', 0.08,
  );
  return {
    figure, model, lod, kind, curve, areaId: options.areaId ?? null,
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
  let farLod = false;
  const perfVisible = (index, total) => index < Math.max(1, Math.ceil(total * performanceFraction));
  function applyFarLod() {
    for (const item of [...figures, ...departmentFigures]) item.lod?.setFar(farLod);
  }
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
      .map((inst) => `${inst.id}:${(inst.staff ?? []).map((e) => `${e.id}/${e.role}/${e.level}/${e.careerTier ?? 0}`).join(',')}`)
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
    applyFarLod();
    applyPerformanceVisibility();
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
    applyFarLod();
    applyPerformanceVisibility();
  }

  return {
    group,
    setStores,
    setDepartments,
    setPerformanceProfile(fraction = 1, far = false) {
      performanceFraction = Math.min(1, Math.max(0.2, fraction));
      if (far !== farLod) {
        farLod = Boolean(far);
        applyFarLod();
      }
      applyPerformanceVisibility();
    },
    get farLod() { return farLod; },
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
        item.figure.position.set(point.x, point.y, point.z);
        item.figure.rotation.y = Math.atan2(tangent.x, tangent.z);
        // Patrulhando a área; limpeza/técnico param para trabalhar no ciclo.
        const working = ['limpeza', 'limpeza-manutencao', 'manutencao'].includes(item.kind)
          && Math.sin(t * 0.35 + item.phase) > 0.55;
        if (working) {
          poseWork(item.model, t + item.phase,
            item.kind === 'manutencao' ? 'manutencao' : 'limpeza');
        } else {
          poseWalk(item.model, t * 5.6 + item.phase, 0.85);
          if (item.kind === 'supervisao') {
            const { arms } = item.model.userData.rig;
            arms[1].shoulder.rotation.x = -0.6;
            arms[1].elbow.rotation.x = -0.9;
          }
        }
      }
      for (const item of figures) {
        if (!item.figure.visible) continue;
        item.figure.position.y = item.baseY;
        if (item.role === 'atendente' || item.role === 'vendedor') {
          poseAttend(item.model, t + item.phase);
        } else if (item.role === 'caixa') {
          poseWork(item.model, t + item.phase, 'caixa');
        } else {
          poseIdle(item.model, t + item.phase);
        }
      }
    },
  };
}
