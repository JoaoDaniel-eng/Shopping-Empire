// ─────────────────────────────────────────────────────────────────────────────
// Controlador da câmera isométrica: arrastar (mouse/toque), zoom por roda e
// pinça, limites de pan/zoom e suavização. A matemática pura vive em
// cameraMath.js (testável); aqui fica só a ligação com eventos do navegador.
// ─────────────────────────────────────────────────────────────────────────────

import * as THREE from 'three';
import {
  cameraPosition, clampDistance, clampTarget, damp, panDelta,
} from './cameraMath.js';

const TAP_MAX_MS = 800; // tolerante a quadros longos; arrasto é barrado pela distância
const TAP_MAX_PX = 8;

export class IsometricCamera {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {HTMLElement} element elemento que recebe os gestos (canvas)
   * @param {{targetX:number,targetZ:number,distance:number}} initial
   * @param {{onTap?:(x:number,y:number)=>void, onChange?:()=>void}} hooks
   */
  constructor(camera, element, initial, hooks = {}) {
    this.camera = camera;
    this.element = element;
    this.hooks = hooks;
    // Limites dinâmicos (Prompt 07): acompanham os setores desbloqueados.
    // Etapa 13: `floor`/`goalHeight` sobem o alvo para o pavimento ativo
    // com a mesma suavização do pan/zoom (ângulo isométrico preservado).
    this.bounds = hooks.bounds ?? null;
    this.floor = 0;
    this.goalHeight = 0;
    this.currentHeight = 0;
    this.goal = clampTarget({ x: initial.targetX, z: initial.targetZ }, this.bounds ?? undefined);
    this.goalDistance = clampDistance(initial.distance, this.bounds?.maxDistance);
    this.current = { ...this.goal };
    this.currentDistance = this.goalDistance;
    this.pointers = new Map();
    this.pinchDistance = 0;
    this.dragMoved = 0;
    this.downAt = 0;
    this.downPos = { x: 0, y: 0 };
    this.bindEvents();
    this.apply();
  }

  bindEvents() {
    const el = this.element;
    el.addEventListener('pointerdown', (e) => {
      try { el.setPointerCapture(e.pointerId); } catch { /* sem captura: arrasto segue sem ela */ }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragMoved = 0;
        this.downAt = performance.now();
        this.downPos = { x: e.clientX, y: e.clientY };
      }
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });

    el.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1) {
        this.dragMoved += Math.abs(dx) + Math.abs(dy);
        const delta = panDelta(dx, dy, this.goalDistance, el.clientHeight);
        this.goal = clampTarget({ x: this.goal.x + delta.x, z: this.goal.z + delta.z }, this.bounds ?? undefined);
        this.hooks.onChange?.();
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchDistance > 0 && dist > 0) {
          this.goalDistance = clampDistance(this.goalDistance * (this.pinchDistance / dist), this.bounds?.maxDistance);
          this.hooks.onChange?.();
        }
        this.pinchDistance = dist;
        this.dragMoved = TAP_MAX_PX + 1; // pinça nunca vira toque
      }
    });

    const endPointer = (e) => {
      const wasSingle = this.pointers.size === 1 && this.pointers.has(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchDistance = 0;
      if (
        wasSingle
        && e.type === 'pointerup'
        && performance.now() - this.downAt < TAP_MAX_MS
        && Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y) < TAP_MAX_PX
      ) {
        this.hooks.onTap?.(e.clientX, e.clientY);
      }
    };
    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);

    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = Math.exp(e.deltaY * 0.0012);
      this.goalDistance = clampDistance(this.goalDistance * factor, this.bounds?.maxDistance);
      this.hooks.onChange?.();
    }, { passive: false });

    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Atualiza os limites conforme os setores desbloqueados. */
  setBounds(bounds) {
    this.bounds = bounds;
    this.goal = clampTarget(this.goal, bounds ?? undefined);
    this.goalDistance = clampDistance(this.goalDistance, bounds?.maxDistance);
  }

  /** Volta para a vista inicial da praça (botão nas configurações). */
  recenter() {
    this.goal = clampTarget({ x: 0, z: 2 }, this.bounds ?? undefined);
    this.goalDistance = clampDistance(54, this.bounds?.maxDistance);
    this.hooks.onChange?.();
  }

  /** Visão geral do complexo desbloqueado (botão visível no HUD). */
  overview(view) {
    if (!view) return this.recenter();
    this.goal = clampTarget({ x: view.x, z: view.z }, this.bounds ?? undefined);
    this.goalDistance = clampDistance(view.distance, this.bounds?.maxDistance);
    this.hooks.onChange?.();
  }

  /** Foca um ponto do mapa (ex.: ao selecionar a loja ou um setor). */
  focusOn(x, z, distance = null) {
    this.goal = clampTarget({ x, z }, this.bounds ?? undefined);
    if (distance) this.goalDistance = clampDistance(distance, this.bounds?.maxDistance);
    this.hooks.onChange?.();
  }

  /** Ajusta a altura do alvo para o pavimento ativo (suave, no update). */
  setFloorHeight(floor, height) {
    this.floor = floor;
    this.goalHeight = height;
    this.hooks.onChange?.();
  }

  snapshot() {
    return {
      targetX: this.goal.x,
      targetZ: this.goal.z,
      distance: this.goalDistance,
    };
  }

  /** Avança a suavização e posiciona a câmera. Chamar a cada frame. */
  update(dt) {
    const lambda = 7;
    this.current.x = damp(this.current.x, this.goal.x, lambda, dt);
    this.current.z = damp(this.current.z, this.goal.z, lambda, dt);
    this.currentDistance = damp(this.currentDistance, this.goalDistance, lambda, dt);
    this.currentHeight = damp(this.currentHeight, this.goalHeight, lambda, dt);
    this.apply();
  }

  apply() {
    const pos = cameraPosition(this.current, this.currentDistance);
    this.camera.position.set(pos.x, pos.y + this.currentHeight, pos.z);
    this.camera.lookAt(this.current.x, this.currentHeight, this.current.z);
  }
}
