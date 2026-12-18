import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_LIMITS, cameraPosition, clampDistance, clampTarget, damp, panDelta,
} from '../src/camera/cameraMath.js';

test('zoom respeita os limites mínimo e máximo', () => {
  assert.equal(clampDistance(1), CAMERA_LIMITS.minDistance);
  assert.equal(clampDistance(500), CAMERA_LIMITS.maxDistance);
  assert.equal(clampDistance(54), 54);
});

test('alvo da câmera nunca sai da área jogável', () => {
  const t = clampTarget({ x: 999, z: -999 });
  assert.equal(t.x, CAMERA_LIMITS.maxX);
  assert.equal(t.z, CAMERA_LIMITS.minZ);
  assert.deepEqual(clampTarget({ x: 0, z: 2 }), { x: 0, z: 2 });
});

test('arrastar para a direita move o alvo para a esquerda da tela', () => {
  const d = panDelta(120, 0, 54, 800);
  // Componente dominante deve ser contra a direção "direita da tela".
  assert.ok(d.x < 0, `esperava x negativo, veio ${d.x}`);
});

test('arrastar para baixo revela o fundo do mapa (alvo anda para o norte)', () => {
  const d = panDelta(0, 120, 54, 800);
  assert.ok(d.z < 0, `esperava z negativo (norte), veio ${d.z}`);
});

test('pan é proporcional ao zoom: mais perto, arrasto anda menos no mundo', () => {
  const near = panDelta(100, 0, 30, 800);
  const far = panDelta(100, 0, 70, 800);
  assert.ok(Math.abs(near.x) < Math.abs(far.x));
});

test('posição da câmera fica ao sudeste e acima do alvo', () => {
  const pos = cameraPosition({ x: 0, z: 0 }, 54);
  assert.ok(pos.x > 0 && pos.z > 0 && pos.y > 30);
});

test('suavização converge sem passar do objetivo', () => {
  let v = 0;
  for (let i = 0; i < 240; i++) v = damp(v, 10, 7, 1 / 60);
  assert.ok(Math.abs(v - 10) < 0.01);
  assert.ok(damp(0, 10, 7, 1 / 60) < 10);
});
