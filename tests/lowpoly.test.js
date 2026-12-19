// Etapa 22 Fase 2: biblioteca low-poly de personagens e veículos.
// Modelos originais variados, poses articuladas, LOD distante fundido e
// veículos detalhados com rodas que giram — sem tocar economia/save.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SPECIAL_MODELS, STAFF_KINDS, VEHICLE_KINDS, VISITOR_ARCHETYPES,
  buildFarVersion, createSpecialVisitorVariant,
  createStaffVariant, createVehicleVariant, createVisitorVariant,
  modelStats, poseIdle, poseQueue, poseReset, poseRun, poseSit, poseTalk,
  poseWalk, poseWork, rollWheels, withFarLod,
} from '../src/scene/lowpolyModels.js';
import { createVehicleModel } from '../src/scene/parkingVehicles.js';

function seededRand(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a * 16807) % 2147483647;
    return (a % 10000) / 10000;
  };
}

test('visitantes: arquétipos variados com rosto/rig e custo contido', () => {
  const kinds = new Set();
  for (const archetype of VISITOR_ARCHETYPES) {
    const model = createVisitorVariant(seededRand(1234), archetype);
    kinds.add(model.userData.kind);
    const stats = modelStats(model);
    assert.ok(stats.meshes >= 9 && stats.meshes <= 13, `${archetype}: ${stats.meshes} malhas`);
    assert.ok(stats.triangles > 500 && stats.triangles < 2200, `${archetype}: ${stats.triangles} tri`);
    assert.ok(model.userData.rig?.head, `${archetype} sem cabeça articulada`);
    assert.equal(model.userData.rig.arms.length, 2);
    assert.equal(model.userData.rig.legs.length, 2);
  }
  assert.equal(kinds.size, VISITOR_ARCHETYPES.length);
  // Proporções próprias: criança bem menor que adulto, idoso curvado.
  const child = createVisitorVariant(seededRand(7), 'crianca');
  const adult = createVisitorVariant(seededRand(7), 'casual');
  assert.ok(child.scale.x < adult.scale.x * 0.75);
  const elder = createVisitorVariant(seededRand(7), 'idoso');
  assert.ok(elder.userData.rig.hips.rotation.x > 0.1);
  // Variedade real: sementes diferentes mudam o arquétipo/aparência.
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    seen.add(createVisitorVariant(seededRand(9000 + i * 131)).userData.kind);
  }
  assert.ok(seen.size >= 5, `só ${seen.size} arquétipos em 40 visitantes`);
});

test('funcionários: uniforme por função, carreira e entregador', () => {
  for (const role of STAFF_KINDS) {
    const model = createStaffVariant(role, 4242);
    assert.equal(model.userData.kind, role);
    const stats = modelStats(model);
    assert.ok(stats.meshes <= 13, `${role}: ${stats.meshes} malhas`);
    assert.ok(model.userData.rig, `${role} sem rig`);
  }
  // Determinístico por semente (mesmo funcionário, mesma aparência).
  const a = createStaffVariant('atendente', 777);
  const b = createStaffVariant('atendente', 777);
  assert.equal(modelStats(a).triangles, modelStats(b).triangles);
  // Gerente com cor do candidato nomeado não quebra.
  const manager = createStaffVariant('gerente', 5, {
    uniform: '#7a2e4d', accent: '#f2a7bb', careerTier: 5,
  });
  assert.equal(manager.userData.kind, 'gerente');
});

test('poses: caminhar/correr/sentar/conversar/fila/trabalhar movem o rig', () => {
  const model = createVisitorVariant(seededRand(31), 'casual');
  const rig = model.userData.rig;
  poseWalk(model, 1.2);
  assert.notEqual(rig.legs[0].hip.rotation.x, rig.legs[1].hip.rotation.x);
  assert.ok(rig.legs[0].knee.rotation.x >= 0);
  poseRun(model, 1.2);
  assert.ok(rig.hips.rotation.x > 0.15, 'corrida inclina o tronco');
  poseReset(model);
  assert.equal(rig.hips.rotation.x, 0);
  poseSit(model, 2);
  assert.ok(rig.legs[0].hip.rotation.x < -1.2, 'sentado dobra a coxa');
  assert.ok(rig.hips.position.y < 0.8, 'sentado abaixa o quadril');
  poseTalk(model, 2);
  assert.ok(Math.abs(rig.head.rotation.y) > 0.1);
  poseQueue(model, 2);
  assert.ok(rig.head.rotation.x > 0.25, 'fila olha o celular');
  poseIdle(model, 2);
  assert.ok(Math.abs(rig.legs[0].hip.rotation.x) < 0.2);
  const cleaner = createStaffVariant('limpeza', 9);
  poseWork(cleaner, 2, 'limpeza');
  assert.ok(cleaner.userData.rig.hips.rotation.x > 0.15, 'varrer inclina');
  const courier = createStaffVariant('entregador', 9);
  poseWork(courier, 2, 'entregador');
  assert.ok(courier.userData.rig.arms[0].shoulder.rotation.x < -0.5, 'segura a caixa');
});

test('LOD distante: 1 malha fundida, alterna sem reconstruir', () => {
  const model = createVisitorVariant(seededRand(55), 'adulta-vestido');
  const far = buildFarVersion(model);
  assert.equal(modelStats(far).meshes, 1);
  assert.ok(Math.abs(far.scale.x - model.scale.x) < 0.001);
  const lod = withFarLod(model);
  assert.equal(lod.isFar, false);
  assert.equal(model.visible, true);
  lod.setFar(true);
  assert.equal(lod.isFar, true);
  assert.equal(model.visible, false);
  assert.equal(lod.far.visible, true);
  lod.setFar(false);
  assert.equal(model.visible, true);
});

test('veículos: 8 tipos detalhados, rodas giram com a distância', () => {
  assert.deepEqual([...VEHICLE_KINDS].sort(), [
    'entrega', 'esportivo', 'onibus', 'popular', 'seda', 'suv', 'taxi', 'van',
  ]);
  const signatures = new Set();
  for (const kind of VEHICLE_KINDS) {
    const vehicle = createVehicleVariant(kind, 0x3a9ad9);
    assert.equal(vehicle.userData.kind, kind);
    assert.equal(vehicle.userData.wheels.length, 4);
    const stats = modelStats(vehicle);
    assert.ok(stats.meshes <= 8, `${kind}: ${stats.meshes} malhas`);
    assert.ok(stats.triangles > 1500, `${kind} simples demais: ${stats.triangles} tri`);
    signatures.add(stats.triangles);
    const before = vehicle.userData.wheels[0].rotation.z;
    rollWheels(vehicle, vehicle.userData.wheelRadius * Math.PI);
    const turned = Math.abs(vehicle.userData.wheels[0].rotation.z - before);
    assert.ok(Math.abs(turned - Math.PI) < 0.01, `${kind} roda não girou meia volta`);
  }
  assert.ok(signatures.size >= 6, 'tipos precisam de silhuetas próprias');
  // Ônibus é bem mais longo que o popular.
  const bus = createVehicleModel('onibus', 0x2e7d7b);
  const popular = createVehicleModel('popular', 0xe94f64);
  const lengthOf = (v) => {
    let max = 0;
    v.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.geometry.computeBoundingBox();
      max = Math.max(max, obj.geometry.boundingBox.max.x - obj.geometry.boundingBox.min.x);
    });
    return max * v.scale.x;
  };
  assert.ok(lengthOf(bus) > lengthOf(popular) * 1.5);
  assert.equal(bus.userData.vehicleType, 'onibus');
});

test('especiais (Etapa 25): silhuetas próprias com custo de visitante comum', () => {
  assert.ok(SPECIAL_MODELS.length >= 12);
  const signatures = new Set();
  for (const model of SPECIAL_MODELS) {
    const figure = createSpecialVisitorVariant({
      model, skin: 0xe8b48c, hair: 0x3a2a1e, hairStyle: 'long',
      primary: 0x8a5aa8, accent: 0xf2b544,
    });
    assert.equal(figure.userData.kind, `especial:${model}`);
    const stats = modelStats(figure);
    assert.ok(stats.meshes >= 9 && stats.meshes <= 14, `${model}: ${stats.meshes} malhas`);
    assert.ok(stats.triangles > 500 && stats.triangles < 2400, `${model}: ${stats.triangles} tri`);
    signatures.add(stats.triangles);
    assert.equal(modelStats(buildFarVersion(figure)).meshes, 1,
      `${model} LOD distante precisa ser 1 malha`);
  }
  assert.ok(signatures.size >= 8, 'categorias precisam de silhuetas próprias');
});
