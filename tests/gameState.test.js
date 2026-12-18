import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SAVE_VERSION, createInitialState, formatMoney, loadState, sanitizeState, saveState,
} from '../src/state/gameState.js';

function fakeStorage() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    data,
  };
}

test('estado inicial é versionado e tem os valores da fundação', () => {
  const s = createInitialState();
  assert.equal(s.version, SAVE_VERSION);
  assert.equal(s.stats.money, 25000);
  assert.equal(s.stats.mallLevel, 1);
  assert.equal(s.settings.quality, 'automatica');
});

test('autosave grava e recarrega câmera, qualidade e seleção', () => {
  const storage = fakeStorage();
  const s = createInitialState();
  s.camera = { targetX: -12, targetZ: 8, distance: 40 };
  s.settings.quality = 'media';
  s.selectedStoreId = null; // praça vazia: nenhuma loja selecionada
  assert.equal(saveState(storage, s), true);
  const loaded = loadState(storage);
  assert.deepEqual(loaded.camera, s.camera);
  assert.equal(loaded.settings.quality, 'media');
  assert.equal(loaded.selectedStoreId, null);
});

test('save corrompido ou ausente não impede o jogo de abrir', () => {
  const storage = fakeStorage();
  assert.equal(loadState(storage).stats.money, 25000);
  storage.setItem('shopping-empire-save', '{quebrado');
  assert.equal(loadState(storage).stats.money, 25000);
  assert.equal(sanitizeState(null).version, SAVE_VERSION);
  assert.equal(sanitizeState('lixo').stats.mallLevel, 1);
});

test('saneamento limita valores absurdos vindos do save', () => {
  const s = sanitizeState({
    stats: { money: -50, mallLevel: 500, reputation: 9 },
    camera: { targetX: 9999, targetZ: -9999, distance: 9999 },
    settings: { quality: 'ultra' },
  });
  assert.equal(s.stats.money, 0);
  assert.equal(s.stats.mallLevel, 99);
  // Reputação legada 0–5 é ignorada: a pontuação 0–100 deriva do estado.
  assert.ok(s.stats.reputation >= 15 && s.stats.reputation <= 30,
    `reputação derivada ${s.stats.reputation}`);
  assert.ok(s.camera.targetX <= 56 && s.camera.targetZ >= -76, 'câmera saneada contra o mapa completo');
  assert.ok(s.camera.distance <= 165);
  assert.equal(s.settings.quality, 'alta');
});

test('formatação de dinheiro em reais', () => {
  assert.equal(formatMoney(25000), 'R$ 25.000');
  assert.equal(formatMoney(0), 'R$ 0');
  assert.equal(formatMoney(1234567), 'R$ 1.234.567');
});

test('estado inicial v21 nasce do zero: praça vazia e livro-caixa zerado', () => {
  const s = createInitialState(1000);
  assert.equal(SAVE_VERSION, 22);
  assert.equal(s.stores.length, 0);
  assert.equal(s.stats.money, 25000);
  assert.equal(s.economy.totalStaffing, 0);
  assert.equal(s.economy.totalSales, 0);
  assert.equal(s.economy.totalConstruction, 0);
  assert.equal(s.economy.lastAccrualAt, 1000);
  assert.equal(s.economy.lastSeenAt, 1000);
});

test('migração do save v1 (Prompt 01) preserva dinheiro, câmera e config', () => {
  const v1 = {
    version: 1,
    stats: { money: 18750, mallLevel: 1, reputation: 4.8 },
    camera: { targetX: -10, targetZ: 6, distance: 44 },
    settings: { quality: 'media' },
    selectedStoreId: 'cafe-aurora',
    createdAt: 111,
    updatedAt: 222,
  };
  const s = sanitizeState(v1, 5000);
  assert.equal(s.version, 22);
  assert.equal(s.stats.money, 18750);
  assert.ok(s.stats.reputation >= 15 && s.stats.reputation <= 30,
    'reputação 0–100 derivada na migração (shopping Local)');
  assert.deepEqual(s.camera, v1.camera);
  assert.equal(s.settings.quality, 'media');
  assert.equal(s.selectedStoreId, 'cafe-aurora');
  assert.equal(s.stores.length, 1);
  assert.equal(s.stores[0].typeId, 'cafeteria');
  assert.equal(s.stores[0].employees, 3, 'equipe base entra na migração');
  assert.equal(s.stores[0].staff.length, 3, 'contagem vira quadro individual');
  assert.equal(s.economy.totalConstruction, 0, 'loja inicial não foi paga');
  assert.equal(s.economy.lastAccrualAt, 5000, 'ausência não é creditada');
  assert.equal(s.economy.lastSeenAt, 222, 'última visita preservada p/ offline futuro');
});

test('lojas construídas persistem no autosave e recarregam iguais', () => {
  const storage = fakeStorage();
  const s = createInitialState();
  s.stats.money = 11500;
  s.stores.push({
    id: 'hamburgueria-lote-3', typeId: 'hamburgueria', lotId: 'lote-3', level: 1,
    employees: 5, builtAt: 999, specialUpgrades: [], floor: 0, contract: null,
    staff: [
      { id: 'f1', name: 'Ana Beatriz', role: 'atendente', level: 2, managerId: null, specialty: null, hiredAt: 10 },
      { id: 'f2', name: 'Lucas Silva', role: 'vendedor', level: 1, managerId: null, specialty: null, hiredAt: 11 },
      { id: 'f3', name: 'Maria Clara', role: 'caixa', level: 3, managerId: null, specialty: null, hiredAt: 12 },
      { id: 'f4', name: 'Pedro Santos', role: 'supervisor', level: 1, managerId: null, specialty: null, hiredAt: 13 },
      { id: 'f5', name: 'Marina Duarte', role: 'gerente', level: 2, managerId: 'marina-duarte', specialty: 'vendas', hiredAt: 14 },
    ],
  });
  s.selectedStoreId = 'hamburgueria-lote-3';
  saveState(storage, s);
  const loaded = loadState(storage);
  assert.equal(loaded.stats.money, 11500);
  assert.deepEqual(
    loaded.stores.map((st) => [st.id, st.typeId, st.lotId, st.level,
      st.staff.map((e) => [e.id, e.role, e.level])]),
    s.stores.map((st) => [st.id, st.typeId, st.lotId, st.level,
      st.staff.map((e) => [e.id, e.role, e.level])]),
  );
  assert.ok(loaded.stores[0].staff.every((e) => Number.isFinite(e.xp)));
  assert.equal(loaded.selectedStoreId, 'hamburgueria-lote-3');
});

test('migração do save v2 reconstrói o gasto de construção das lojas', () => {
  const v2 = {
    version: 2,
    stats: { money: 11500, mallLevel: 1, reputation: 4.6 },
    stores: [
      { id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 1, builtAt: null },
      { id: 'hamburgueria-lote-3', typeId: 'hamburgueria', lotId: 'lote-3', level: 1, builtAt: 10 },
      { id: 'sorveteria-lote-2', typeId: 'sorveteria', lotId: 'lote-2', level: 1, builtAt: 20 },
    ],
    camera: { targetX: 0, targetZ: 2, distance: 54 },
    settings: { quality: 'alta' },
    selectedStoreId: null,
    createdAt: 1,
    updatedAt: 3000,
  };
  const s = sanitizeState(v2, 9000);
  assert.equal(s.version, 22);
  assert.equal(s.stats.money, 11500);
  assert.equal(s.stores.length, 3);
  assert.equal(s.economy.totalConstruction, 8000 + 5500);
  assert.equal(s.economy.totalSales, 0, 'totais da economia começam na ativação');
  assert.equal(s.economy.lastSeenAt, 3000);
  assert.equal(s.economy.lastAccrualAt, 9000);
});

test('livro-caixa adulterado é saneado e saldo com centavos é preservado', () => {
  const s = sanitizeState({
    stats: { money: 1234.567 },
    stores: [{ id: 'cafe-aurora', typeId: 'cafeteria', lotId: 'lote-cafe', level: 1, employees: 999 }],
    economy: {
      totalSales: -500, totalRent: 'muito', totalSalaries: 10.005,
      totalConstruction: 1e20, lastAccrualAt: 1, lastSeenAt: 9999999999999,
    },
  }, 50000);
  assert.equal(s.stats.money, 1234.57);
  assert.equal(s.stores[0].employees, 7, 'equipe absurda é limitada às vagas (porte médio: +1)');
  assert.equal(s.economy.totalSales, 0);
  assert.equal(s.economy.totalRent, 0);
  assert.equal(s.economy.totalConstruction, 1e15);
  assert.equal(s.economy.lastAccrualAt, 50000, 'marco antigo não credita ausência');
  assert.equal(s.economy.lastSeenAt, 50000, 'última visita no futuro é limitada');
});

test('saneamento descarta loja adulterada: tipo/lote inválidos e duplicados', () => {
  const s = sanitizeState({
    stats: { money: -100 },
    stores: [
      { id: 'x', typeId: 'sorveteria', lotId: 'lote-2', level: 99, builtAt: 5 },
      { id: 'y', typeId: 'hamburgueria', lotId: 'lote-2', level: 1 }, // lote duplicado
      { id: 'z', typeId: 'sorveteria', lotId: 'lote-3', level: 1 }, // tipo duplicado
      { id: 'w', typeId: 'padaria', lotId: 'lote-4', level: 1 }, // tipo inexistente
      { id: 'v', typeId: 'roupas', lotId: 'lote-99', level: 1 }, // lote inexistente
      'lixo',
      null,
    ],
    selectedStoreId: 'nao-existe',
  });
  assert.equal(s.stats.money, 0, 'saldo negativo vira zero');
  assert.deepEqual(s.stores.map((st) => st.typeId), ['cafeteria', 'sorveteria']);
  assert.equal(s.stores[1].level, 10, 'nível absurdo é limitado');
  assert.equal(s.selectedStoreId, null, 'seleção inválida é limpa');
});
