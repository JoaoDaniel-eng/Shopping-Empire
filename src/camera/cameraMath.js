// ─────────────────────────────────────────────────────────────────────────────
// Matemática pura da câmera isométrica (sem Three.js, sem DOM — testável).
//
// A câmera olha sempre do mesmo ângulo (sudeste, inclinada), como nos jogos
// idle de referência; o jogador só desloca o alvo (pan) e aproxima/afasta
// (zoom). Manter o ângulo fixo deixa o mapa legível e o código simples.
// ─────────────────────────────────────────────────────────────────────────────

/** Direção do alvo até a câmera, normalizada no plano do chão. */
export const CAMERA_GROUND_DIR = Object.freeze({ x: 0.52, z: 0.855 });

/** Altura da câmera por unidade de distância (inclinação isométrica). */
export const CAMERA_HEIGHT_RATIO = 0.92;

export const CAMERA_LIMITS = Object.freeze({
  minDistance: 24,
  // Zoom out do mapa completo (Prompt 07); o limite efetivo acompanha as
  // áreas desbloqueadas via bounds dinâmicos (expansion.cameraBoundsFor).
  maxDistance: 165,
  // Retângulo padrão (praça inicial + margem para ver a próxima expansão).
  // Com setores desbloqueados, quem manda é o bounds dinâmico.
  minX: -40,
  maxX: 40,
  minZ: -39,
  maxZ: 34,
});

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function clampDistance(distance, maxDistance = CAMERA_LIMITS.maxDistance) {
  return clamp(distance, CAMERA_LIMITS.minDistance, Math.max(CAMERA_LIMITS.minDistance, maxDistance));
}

export function clampTarget(target, bounds = CAMERA_LIMITS) {
  return {
    x: clamp(target.x, bounds.minX, bounds.maxX),
    z: clamp(target.z, bounds.minZ, bounds.maxZ),
  };
}

/**
 * Converte um arrastar em pixels para deslocamento do alvo no mundo.
 * Arrastar para a direita move o mapa para a direita (alvo anda para a
 * esquerda na tela), como segurar o chão com o dedo.
 */
export function panDelta(dxPixels, dyPixels, distance, viewportHeight) {
  const scale = (distance * 1.35) / Math.max(320, viewportHeight);
  // Vetores da tela projetados no chão:
  //  - "direita da tela" e "fundo da tela" (para onde a câmera olha).
  const right = { x: CAMERA_GROUND_DIR.z, z: -CAMERA_GROUND_DIR.x };
  const forward = { x: -CAMERA_GROUND_DIR.x, z: -CAMERA_GROUND_DIR.z };
  return {
    x: (-right.x * dxPixels + forward.x * dyPixels) * scale,
    z: (-right.z * dxPixels + forward.z * dyPixels) * scale,
  };
}

/** Posição 3D da câmera para um alvo e uma distância. */
export function cameraPosition(target, distance) {
  return {
    x: target.x + CAMERA_GROUND_DIR.x * distance,
    y: CAMERA_HEIGHT_RATIO * distance,
    z: target.z + CAMERA_GROUND_DIR.z * distance,
  };
}

/** Suavização exponencial independente de FPS (para pan/zoom macios). */
export function damp(current, goal, lambda, deltaSeconds) {
  return current + (goal - current) * (1 - Math.exp(-lambda * deltaSeconds));
}
