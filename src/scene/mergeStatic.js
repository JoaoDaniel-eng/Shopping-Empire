// ─────────────────────────────────────────────────────────────────────────────
// Fusão de geometria estática (Prompt 07 — desempenho).
//
// Agrupa as malhas estáticas de um grupo por material (cor/emissivo/textura/
// transparência/sombra) e funde cada grupo numa única malha: centenas de
// peças (árvores, cercas, bancos, fachadas) viram poucos draw calls, sem
// mudar nada visualmente. Ficam de fora: InstancedMesh, linhas e subárvores
// marcadas com userData.noMerge (animadas: fonte, bandeiras, estrela…).
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function materialKey(material, mesh) {
  return [
    material.type,
    material.color?.getHexString() ?? '',
    material.emissive?.getHexString() ?? '',
    material.emissiveIntensity ?? '',
    material.roughness ?? '',
    material.metalness ?? '',
    material.transparent,
    material.opacity,
    material.side,
    material.map?.uuid ?? '',
    mesh.castShadow,
    mesh.receiveShadow,
    mesh.renderOrder,
  ].join('|');
}

/**
 * Funde as malhas estáticas descendentes de `root` por material.
 * `exclude` é um Set de objetos cuja subárvore fica intacta.
 * Devolve quantas malhas foram fundidas.
 */
export function mergeStaticGroup(root, exclude = new Set()) {
  root.updateMatrixWorld(true);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  const removable = [];
  root.traverse((child) => {
    if (!child.isMesh || child.isInstancedMesh) return;
    let node = child;
    while (node && node !== root) {
      if (exclude.has(node) || node.userData?.noMerge) return;
      node = node.parent;
    }
    if (child.material?.visible === false) return;
    const key = materialKey(child.material, child);
    const geometry = child.geometry.index
      ? child.geometry.toNonIndexed()
      : child.geometry.clone();
    geometry.applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(rootInverse, child.matrixWorld),
    );
    if (!groups.has(key)) {
      groups.set(key, { material: child.material, geometries: [], sample: child });
    }
    groups.get(key).geometries.push(geometry);
    removable.push(child);
  });
  for (const child of removable) child.parent?.remove(child);
  for (const { material, geometries, sample } of groups.values()) {
    const merged = geometries.length === 1
      ? geometries[0]
      : mergeGeometries(geometries, false);
    if (!merged) {
      // Geometrias incompatíveis: devolve as peças originais do grupo.
      continue;
    }
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = sample.castShadow;
    mesh.receiveShadow = sample.receiveShadow;
    mesh.renderOrder = sample.renderOrder;
    root.add(mesh);
  }
  return removable.length;
}

const vertexColorMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.82, metalness: 0,
});

/**
 * Funde peças de cores diferentes numa única malha com cores por vértice
 * (personagens: corpo/cabeça/cabelo e cada membro animado viram 1 malha).
 * Só para peças opacas sem textura/emissivo — o caso dos agentes.
 */
export function mergeVertexColored(root, exclude = new Set()) {
  root.updateMatrixWorld(true);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const geometries = [];
  const removable = [];
  let castShadow = false;
  root.traverse((child) => {
    if (!child.isMesh || child.isInstancedMesh) return;
    let node = child;
    while (node && node !== root) {
      if (exclude.has(node) || node.userData?.noMerge) return;
      node = node.parent;
    }
    if (child.material?.transparent || child.material?.map) return;
    const geometry = child.geometry.index
      ? child.geometry.toNonIndexed()
      : child.geometry.clone();
    geometry.applyMatrix4(
      new THREE.Matrix4().multiplyMatrices(rootInverse, child.matrixWorld),
    );
    const color = child.material?.color ?? new THREE.Color(0xffffff);
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometries.push(geometry);
    removable.push(child);
    castShadow = castShadow || child.castShadow;
  });
  if (geometries.length < 2) return 0;
  const merged = mergeGeometries(geometries, false);
  if (!merged) return 0;
  for (const child of removable) child.parent?.remove(child);
  const mesh = new THREE.Mesh(merged, vertexColorMaterial);
  mesh.castShadow = castShadow;
  root.add(mesh);
  return removable.length;
}
