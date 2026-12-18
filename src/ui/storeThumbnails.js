// ─────────────────────────────────────────────────────────────────────────────
// Miniaturas dos cards do menu de construção (Prompt 02).
//
// Cada imagem é o render do MODELO 3D REAL da loja (o mesmo que entra no
// mapa), gerado em runtime — nada de ícone genérico nem asset externo.
// Usa o renderizador principal do jogo (shaders já compilados) desenhando
// numa render target pequena. Em runtime o menu usa as imagens já embutidas
// em thumbnailData.js (geradas deste mesmo código por
// scripts/generate-thumbnails.mjs) para abrir instantâneo em qualquer
// aparelho; regenere quando os modelos mudarem.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import { STORE_CATALOG } from '../data/catalog.js';
import { createStoreModel } from '../scene/stores.js';

const WIDTH = 288;
const HEIGHT = 200;
const cache = new Map();
let generating = null;

/** Miniaturas já geradas (Map<typeId, dataURL>). */
export function thumbnailCache() {
  return cache;
}

/**
 * Gera as miniaturas que faltam usando o renderizador do jogo, chamando
 * onEach(typeId, dataURL) a cada uma. Chamadas repetidas reaproveitam a
 * mesma geração/cache.
 */
export function generateStoreThumbnails(renderer, onEach = () => {}) {
  if (generating) return generating;
  if (cache.size >= STORE_CATALOG.length) return Promise.resolve(cache);

  generating = (async () => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xbfe6f5);
    scene.add(new THREE.HemisphereLight(0xbfe6ff, 0x8fbf6f, 1.15));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    sun.position.set(14, 20, 10);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xd6ecff, 0.5);
    fill.position.set(-12, 10, -8);
    scene.add(fill);

    // Chãozinho de praça sob a loja, como no mapa.
    const ground = new THREE.Mesh(
      new THREE.CylinderGeometry(9.2, 9.6, 0.5, 36),
      new THREE.MeshStandardMaterial({ color: 0xe9dcc3, roughness: 0.95 }),
    );
    ground.position.set(0, -0.25, 1.2);
    scene.add(ground);
    const grass = new THREE.Mesh(
      new THREE.CylinderGeometry(10.4, 10.8, 0.34, 36),
      new THREE.MeshStandardMaterial({ color: 0x7cc464, roughness: 1 }),
    );
    grass.position.set(0, -0.42, 1.2);
    scene.add(grass);

    const camera = new THREE.PerspectiveCamera(36, WIDTH / HEIGHT, 0.5, 120);
    camera.position.set(13.5, 12.5, 22);
    camera.lookAt(0, 2.6, 0.8);

    const target = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, {
      colorSpace: THREE.SRGBColorSpace,
    });
    const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d');

    for (const def of STORE_CATALOG) {
      if (cache.has(def.id)) continue;
      // Respiro para a interface respirar entre uma miniatura e outra.
      await new Promise((resolve) => { setTimeout(resolve, 0); });
      const model = createStoreModel(def);
      model.position.set(0, 0, -1.1);
      model.traverse((obj) => { obj.castShadow = false; obj.receiveShadow = false; });
      scene.add(model);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, WIDTH, HEIGHT, pixels);
      renderer.setRenderTarget(null);
      // WebGL entrega as linhas de baixo para cima; vira para o canvas 2D.
      const image = ctx.createImageData(WIDTH, HEIGHT);
      const rowBytes = WIDTH * 4;
      for (let y = 0; y < HEIGHT; y++) {
        image.data.set(
          pixels.subarray((HEIGHT - 1 - y) * rowBytes, (HEIGHT - y) * rowBytes),
          y * rowBytes,
        );
      }
      ctx.putImageData(image, 0, 0);
      const url = canvas.toDataURL('image/jpeg', 0.85);
      cache.set(def.id, url);
      onEach(def.id, url);
      scene.remove(model);
      model.traverse((obj) => obj.geometry?.dispose?.());
    }
    target.dispose();
    generating = null;
    return cache;
  })();
  return generating;
}

// ── Miniaturas das decorações (Etapa 11) ────────────────────────────────────
// Mesmo princípio: render do modelo 3D real de cada objeto do catálogo
// Decorar, embutido em decorationThumbnailData.js para o catálogo abrir
// instantâneo. Regenere com scripts/generate-thumbnails.mjs.

import { DECORATION_CATALOG } from '../data/decorationConfig.js';
import { createDecorationModel } from '../scene/decorationModels.js';

const decorCache = new Map();
let generatingDecor = null;

export function generateDecorationThumbnails(renderer, onEach = () => {}) {
  if (generatingDecor) return generatingDecor;
  if (decorCache.size >= DECORATION_CATALOG.length) {
    return Promise.resolve(decorCache);
  }
  generatingDecor = (async () => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xcdeeda);
    scene.add(new THREE.HemisphereLight(0xbfe6ff, 0x8fbf6f, 1.15));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    sun.position.set(10, 16, 8);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xd6ecff, 0.5);
    fill.position.set(-9, 8, -6);
    scene.add(fill);
    const grass = new THREE.Mesh(
      new THREE.CylinderGeometry(3.3, 3.55, 0.36, 32),
      new THREE.MeshStandardMaterial({ color: 0x7cc464, roughness: 1 }),
    );
    grass.position.y = -0.18;
    scene.add(grass);
    const camera = new THREE.PerspectiveCamera(36, WIDTH / HEIGHT, 0.5, 120);
    const target = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, {
      colorSpace: THREE.SRGBColorSpace,
    });
    const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d');

    for (const def of DECORATION_CATALOG) {
      if (decorCache.has(def.id)) continue;
      await new Promise((resolve) => { setTimeout(resolve, 0); });
      const model = createDecorationModel(def, 7);
      model.traverse((obj) => { obj.castShadow = false; obj.receiveShadow = false; });
      scene.add(model);
      // Enquadra pelo tamanho real do modelo (árvore alta, canteiro baixo…).
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const radius = Math.max(size.x, size.y, size.z, 1.3);
      const dist = radius * 2.05;
      camera.position.set(center.x + dist * 0.72, center.y + dist * 0.62, center.z + dist * 0.95);
      camera.lookAt(center.x, center.y * 0.92, center.z);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, WIDTH, HEIGHT, pixels);
      renderer.setRenderTarget(null);
      const image = ctx.createImageData(WIDTH, HEIGHT);
      const rowBytes = WIDTH * 4;
      for (let y = 0; y < HEIGHT; y++) {
        image.data.set(
          pixels.subarray((HEIGHT - 1 - y) * rowBytes, (HEIGHT - y) * rowBytes),
          y * rowBytes,
        );
      }
      ctx.putImageData(image, 0, 0);
      const url = canvas.toDataURL('image/jpeg', 0.85);
      decorCache.set(def.id, url);
      onEach(def.id, url);
      scene.remove(model);
      model.traverse((obj) => obj.geometry?.dispose?.());
    }
    target.dispose();
    generatingDecor = null;
    return decorCache;
  })();
  return generatingDecor;
}
