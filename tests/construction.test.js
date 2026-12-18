import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, LOTS, STORE_CATALOG, storeDefById } from '../src/data/catalog.js';
import {
  buildStore, catalogWithStatus, freeLots, isUnlocked, requirementLabel,
  storeStatus, validatePlacement,
} from '../src/systems/construction.js';
import { createInitialState } from '../src/state/gameState.js';

// Etapa 21: jogo novo nasce vazio; estes testes partem do Café já construído.
function stateWithCafe() {
  const state = createInitialState();
  buildStore(state, 'cafeteria', 'lote-cafe');
  state.stats.money = 25000;
  state.economy.totalConstruction = 0;
  return state;
}

test('catálogo tem 44 estabelecimentos nas 8 categorias (Prompts 02 + 07 + Etapas 14 e 18)', () => {
  assert.equal(STORE_CATALOG.length, 44);
  assert.deepEqual(CATEGORIES.map((c) => c.id), ['alimentacao', 'moda', 'tecnologia', 'beleza', 'lazer', 'servicos', 'casa', 'saude']);
  const kinds = STORE_CATALOG.map((s) => s.kind);
  for (const kind of [
    'Restaurante', 'Cafeteria', 'Hamburgueria', 'Sorveteria',
    'Loja de roupas', 'Loja de calçados', 'Loja de acessórios',
    'Loja de eletrônicos', 'Loja de celulares',
    'Perfumaria', 'Loja de cosméticos',
    'Cinema', 'Fliperama e parque kids', 'Banco e serviços financeiros', 'Pet shop',
    'Parque infantil', 'Praça de alimentação', 'Academia', 'Boliche',
    'Galeria de exposições', 'Realidade virtual', 'Espaço de eventos',
    'Restaurante especial', 'Complexo de salas de cinema', 'Cinema VIP',
    'Centro de experiências',
  ]) {
    assert.ok(kinds.includes(kind), `faltou ${kind}`);
  }
  // Ids únicos, categoria válida, valores econômicos positivos.
  assert.equal(new Set(STORE_CATALOG.map((s) => s.id)).size, 44);
  for (const def of STORE_CATALOG) {
    assert.ok(CATEGORIES.some((c) => c.id === def.category), def.id);
    assert.ok(def.cost > 0 && def.avgTicket > 0 && def.capacity > 0, def.id);
    assert.ok(def.attractiveness > 0 && def.staffBase > 0, def.id);
    assert.ok(def.name && def.description && def.model?.style, def.id);
  }
});

test('início do zero: praça vazia, cafeteria disponível, resto bloqueado com requisito claro', () => {
  const state = createInitialState();
  assert.equal(state.stores.length, 0);
  const byId = Object.fromEntries(catalogWithStatus(state).map((e) => [e.def.id, e]));
  assert.equal(byId.cafeteria.status, 'disponivel');
  const available = Object.values(byId).filter((e) => e.status === 'disponivel');
  assert.deepEqual(
    available.map((e) => e.def.id).sort(),
    ['cafeteria', 'hamburgueria', 'restaurante', 'roupas', 'sorveteria'],
  );
  for (const entry of Object.values(byId).filter((e) => e.status === 'bloqueada')) {
    assert.ok(entry.requirement.length > 5, entry.def.id);
  }
  assert.equal(requirementLabel(storeDefById('eletronicos')), 'Shopping nível 2');
  assert.equal(requirementLabel(storeDefById('cosmeticos')), 'Tenha 2 lojas no shopping');
  assert.equal(freeLots(state).length, 5);
});

test('saldo inicial permite construir mais de uma, mas não todas', () => {
  const state = createInitialState();
  const availableCost = STORE_CATALOG
    .filter((d) => storeStatus(d, state) === 'disponivel')
    .reduce((sum, d) => sum + d.cost, 0);
  assert.ok(availableCost > state.stats.money, 'não pode dar para comprar tudo');
  // Duas lojas baratas cabem no saldo.
  assert.equal(buildStore(state, 'sorveteria', 'lote-2').ok, true);
  assert.equal(buildStore(state, 'hamburgueria', 'lote-3').ok, true);
  assert.equal(state.stats.money, 25000 - 5500 - 8000);
});

test('construir deduz o custo, ocupa o lote e persiste na lista de lojas', () => {
  const state = stateWithCafe();
  const result = buildStore(state, 'roupas', 'lote-4', 123456);
  assert.equal(result.ok, true);
  assert.equal(state.stats.money, 25000 - 9000);
  assert.equal(result.store.id, 'roupas-lote-4');
  assert.equal(result.store.typeId, 'roupas');
  assert.equal(result.store.lotId, 'lote-4');
  assert.equal(result.store.level, 1);
  assert.equal(result.store.employees, 4);
  assert.equal(result.store.builtAt, 123456);
  assert.deepEqual(
    result.store.staff.map((e) => e.role),
    ['atendente', 'atendente', 'vendedor', 'caixa'],
    'loja abre com quadro individual base',
  );
  assert.equal(state.economy.totalConstruction, 9000, 'gasto entra no livro-caixa');
  assert.equal(storeStatus(storeDefById('roupas'), state), 'construida');
  assert.equal(freeLots(state).length, 3);
});

test('sobreposição é impedida: lote ocupado, tipo repetido e lote inexistente', () => {
  const state = stateWithCafe();
  assert.equal(validatePlacement(state, 'sorveteria', 'lote-cafe').reason, 'lote-ocupado');
  assert.equal(validatePlacement(state, 'cafeteria', 'lote-2').reason, 'ja-construida');
  assert.equal(validatePlacement(state, 'sorveteria', 'lote-99').reason, 'lote-invalido');
  assert.equal(validatePlacement(state, 'padaria', 'lote-2').reason, 'tipo-invalido');
  buildStore(state, 'sorveteria', 'lote-2');
  const moneyBefore = state.stats.money;
  const again = buildStore(state, 'hamburgueria', 'lote-2');
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'lote-ocupado');
  assert.equal(state.stats.money, moneyBefore, 'tentativa inválida não cobra');
  assert.equal(state.stores.length, 2);
});

test('loja bloqueada não constrói; desbloqueia ao atingir o requisito', () => {
  const state = stateWithCafe();
  assert.equal(isUnlocked(storeDefById('cosmeticos'), state), false);
  assert.equal(buildStore(state, 'cosmeticos', 'lote-2').reason, 'bloqueada');
  const result = buildStore(state, 'sorveteria', 'lote-2');
  assert.equal(result.ok, true);
  // 2 estabelecimentos → cosméticos, pizzaria, barbearia, lavanderia
  // (Etapa 18) e o parque infantil (Etapa 14) desbloqueiam.
  assert.deepEqual(result.unlockedNow.map((d) => d.id),
    ['cosmeticos', 'pizzaria', 'barbearia', 'lavanderia', 'parque-infantil']);
  assert.equal(storeStatus(storeDefById('cosmeticos'), state), 'disponivel');
  // Eletrônicos exige nível 2 do shopping (fase futura).
  assert.equal(storeStatus(storeDefById('eletronicos'), state), 'bloqueada');
  state.stats.mallLevel = 2;
  assert.equal(isUnlocked(storeDefById('eletronicos'), state), true);
});

test('saldo insuficiente bloqueia sem cobrar nada', () => {
  const state = stateWithCafe();
  state.stats.money = 4000;
  assert.equal(storeStatus(storeDefById('sorveteria'), state), 'sem-saldo');
  const result = buildStore(state, 'sorveteria', 'lote-2');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'sem-saldo');
  assert.equal(state.stats.money, 4000);
  assert.equal(state.stores.length, 1);
});

test('praça inicial cheia sem expansão: sem lote livre, status vira sem-lote', () => {
  const state = stateWithCafe();
  state.stats.money = 999999;
  for (const [typeId, lotId] of [
    ['sorveteria', 'lote-2'], ['hamburgueria', 'lote-3'],
    ['roupas', 'lote-4'], ['restaurante', 'lote-5'],
  ]) {
    assert.equal(buildStore(state, typeId, lotId).ok, true, typeId);
  }
  assert.equal(freeLots(state).length, 0);
  assert.equal(state.stores.length, 5, 'praça inicial cheia; setores ainda cercados');
  // Cosméticos desbloqueou (5 lojas), mas não há lote.
  assert.equal(storeStatus(storeDefById('cosmeticos'), state), 'sem-lote');
});
