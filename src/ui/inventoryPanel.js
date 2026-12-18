// ─────────────────────────────────────────────────────────────────────────────
// Painel de produtos, estoque e abastecimento (Etapa 20): visão geral,
// lojas/produtos com filtros, fornecedores e pedidos. Só renderiza o
// relatório pronto (systems/inventory.js) e devolve intenções via
// data-inv-* — a delegação de cliques mora na HUD. Os números ao vivo têm
// data-inv-live para atualização no lugar, sem remontar o painel no tick.
// ─────────────────────────────────────────────────────────────────────────────

import { formatMoney, formatMoneyPerMin } from '../systems/economy.js';
import { CATEGORIES, categoryLabel } from '../data/catalog.js';
import { ICONS } from './icons.js';

export const INVENTORY_TABS = [
  { id: 'visao', label: 'Visão geral' },
  { id: 'lojas', label: 'Lojas e produtos' },
  { id: 'fornecedores', label: 'Fornecedores' },
  { id: 'pedidos', label: 'Pedidos' },
];

const escapeHtml = (text) => String(text ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');
const money2 = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
})}`;
const STATUS = {
  ok: ['Disponível', 'is-ok'],
  baixo: ['Baixo', 'is-low'],
  esgotado: ['Esgotado', 'is-out'],
  bloqueado: ['Premium bloqueado', 'is-locked'],
};
const DISPLAY_LABEL = {
  prateleira: 'Prateleiras', vitrine: 'Vitrine', expositor: 'Expositores',
  balcao: 'Balcão', geladeira: 'Geladeiras', freezer: 'Freezers',
  display: 'Displays', arara: 'Araras', manequim: 'Manequins',
};
const forecastText = (minutes) => {
  if (minutes === null || minutes === undefined) return 'sem consumo agora';
  if (minutes < 60) return `dura ~${minutes} min`;
  if (minutes < 1440) return `dura ~${(minutes / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  return `dura ~${(minutes / 1440).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`;
};

function productRow(store, product) {
  const [label, cls] = STATUS[product.status] ?? STATUS.ok;
  const locked = product.status === 'bloqueado';
  return `
  <article class="inv-product ${cls}" data-inv-product="${escapeHtml(product.productId)}">
    <div class="inv-product-main">
      <strong>${escapeHtml(product.name)}${product.premium ? ' <em class="inv-premium">premium</em>' : ''}</strong>
      <small>${DISPLAY_LABEL[product.display] ?? product.display}${product.service ? ' · serviço/insumo' : ''} · espaço ${product.space}/un</small>
      <small data-inv-live="meta:${escapeHtml(product.productId)}">
        ${locked
          ? `Desbloqueia com a loja no nível ${product.unlockStoreLevel}`
          : `Estoque ${Math.floor(product.qty)}${product.pendingQty ? ` (+${Math.floor(product.pendingQty)} a caminho)` : ''} · alvo ${product.targetQty} · ${forecastText(product.forecastMinutes)} · vende ${product.consumptionPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min`}
      </small>
      <small>Vendidos ${Math.floor(product.soldUnits).toLocaleString('pt-BR')} · receita ${formatMoney(product.soldRevenue)} · lucro ${formatMoney(product.profit)}</small>
    </div>
    <div class="inv-product-side">
      <span class="inv-status ${cls}" data-inv-live="status:${escapeHtml(product.productId)}">${label}</span>
      <div class="inv-price" aria-label="Preço de ${escapeHtml(product.name)}">
        <button data-inv-price-down="${escapeHtml(product.productId)}" data-inv-store="${store.storeId}" ${locked ? 'disabled' : ''} aria-label="Diminuir preço">−</button>
        <span data-inv-live="price:${escapeHtml(product.productId)}">${money2(product.effectivePrice)}</span>
        <button data-inv-price-up="${escapeHtml(product.productId)}" data-inv-store="${store.storeId}" ${locked ? 'disabled' : ''} aria-label="Aumentar preço">+</button>
      </div>
      <small>custo ${money2(product.unitCost)} · margem ${money2(product.marginPerUnit)}/un (${product.marginPercent}%)</small>
      <div class="inv-order-row">
        <input type="number" min="1" step="10" value="50" data-inv-qty="${escapeHtml(product.productId)}" aria-label="Quantidade para pedir" ${locked ? 'disabled' : ''}>
        <button class="soft-button" data-inv-order="${escapeHtml(product.productId)}" data-inv-store="${store.storeId}" ${locked ? 'disabled' : ''}>Pedir</button>
      </div>
    </div>
  </article>`;
}

function storeSection(store, ui) {
  const expanded = ui.storeId === store.storeId;
  const fillPct = Math.round(store.fillRatio * 100);
  const products = store.products.filter((p) => {
    if (ui.category !== 'todas' && p.category !== ui.category) return false;
    if (ui.status !== 'todas' && p.status !== ui.status) return false;
    return true;
  });
  return `
  <section class="inv-store ${store.outCount ? 'has-out' : store.lowCount ? 'has-low' : ''}">
    <button class="inv-store-head" data-inv-store-toggle="${store.storeId}" aria-expanded="${expanded}">
      <span>
        <strong>${escapeHtml(store.name)}</strong>
        <small>${escapeHtml(store.kind)} · ${categoryLabel(store.category)} · nível ${store.level}</small>
      </span>
      <span class="inv-store-meta" data-inv-live="store:${store.storeId}">
        ${store.outCount ? `${store.outCount} esgotado(s)` : store.lowCount ? `${store.lowCount} baixo(s)` : 'estoque saudável'}
        · ${fillPct}% cheio
      </span>
      <span aria-hidden="true">${expanded ? '▾' : '▸'}</span>
    </button>
    <div class="inv-fill"><i style="width:${fillPct}%" data-inv-live="fill:${store.storeId}"></i></div>
    ${expanded ? `
    <div class="inv-store-tools">
      <label class="inv-auto-toggle">
        <input type="checkbox" data-inv-auto="${store.storeId}" ${store.auto.enabled ? 'checked' : ''}>
        Reposição automática ${store.auto.enabled ? 'ligada' : 'desligada'}
      </label>
      <label>Mínimo
        <select data-inv-auto-min="${store.storeId}">
          ${[0.15, 0.3, 0.45, 0.6].map((v) => `<option value="${v}" ${Math.abs(store.auto.minRatio - v) < 0.01 ? 'selected' : ''}>${Math.round(v * 100)}%</option>`).join('')}
        </select>
      </label>
      <label>Alvo
        <select data-inv-auto-target="${store.storeId}">
          ${[0.5, 0.75, 0.9, 1].map((v) => `<option value="${v}" ${Math.abs(store.auto.targetRatio - v) < 0.01 ? 'selected' : ''}>${Math.round(v * 100)}%</option>`).join('')}
        </select>
      </label>
      <label>Máximo
        <select data-inv-auto-max="${store.storeId}">
          ${[0.75, 0.95, 1].map((v) => `<option value="${v}" ${Math.abs(store.auto.maxRatio - v) < 0.01 ? 'selected' : ''}>${Math.round(v * 100)}%</option>`).join('')}
        </select>
      </label>
      ${store.auto.blockedReason ? `<p class="inv-alert">⚠ Reposição aguardando: ${store.auto.blockedReason === 'sem-saldo' ? 'saldo livre insuficiente' : escapeHtml(store.auto.blockedReason)}.</p>` : ''}
      <div class="inv-store-actions">
        <button class="soft-button" data-inv-restock="${store.storeId}">Repor loja agora</button>
        ${[0.1, 0.2, 0.3].map((d) => `<button class="soft-button" data-inv-promo="${d}" data-inv-store="${store.storeId}">Promo −${Math.round(d * 100)}%</button>`).join('')}
        ${store.promo ? `<span class="inv-promo-active">Promoção −${Math.round(store.promo.discount * 100)}% ativa</span>` : ''}
      </div>
      <div class="inv-store-actions">
        <button class="soft-button" data-inv-storage="${store.storeId}" ${store.storageCost === null ? 'disabled' : ''}>
          Armazenamento nv. ${store.storageLevel}${store.storageCost === null ? ' (máx.)' : ` · melhorar ${formatMoney(store.storageCost)}`}
        </button>
        <button class="soft-button" data-inv-display="${store.storeId}" ${store.displayCost === null ? 'disabled' : ''}>
          Exposição nv. ${store.displayLevel}${store.displayCost === null ? ' (máx.)' : ` · melhorar ${formatMoney(store.displayCost)}`}
        </button>
      </div>
      <p class="panel-note">Vendas ${formatMoneyPerMin(store.salesPerMin)} · custo de mercadoria ${formatMoneyPerMin(store.cogsPerMin)} · capacidade ${Math.round(store.space.used)}/${Math.round(store.space.capacity)} de espaço${store.space.pending ? ` (+${Math.round(store.space.pending)} a caminho)` : ''}${store.efficiency.discount ? ` · equipe negocia −${Math.round(store.efficiency.discount * 100)}% no fornecedor` : ''}.</p>
    </div>
    <div class="inv-products">
      ${products.length ? products.map((p) => productRow(store, p)).join('') : '<p class="panel-note">Nenhum produto neste filtro.</p>'}
    </div>` : ''}
  </section>`;
}

export function inventoryPanelHtml(report, ui) {
  const t = report.totals;
  const tabs = INVENTORY_TABS.map((tab) => `
    <button role="tab" data-inv-tab="${tab.id}" class="${ui.tab === tab.id ? 'is-selected' : ''}">${tab.label}</button>`).join('');
  let body = '';
  if (ui.tab === 'visao') {
    body = `
      <div class="inv-kpis">
        <div><small>Produtos</small><strong data-inv-live="kpi-products">${t.products}</strong></div>
        <div><small>Unidades em estoque</small><strong data-inv-live="kpi-units">${t.totalUnits.toLocaleString('pt-BR')}</strong></div>
        <div><small>Baixo / esgotado</small><strong data-inv-live="kpi-alerts">${t.lowCount} / ${t.outCount}</strong></div>
        <div><small>Pedidos a caminho</small><strong data-inv-live="kpi-pending">${t.pendingOrders}</strong></div>
        <div><small>Valor em estoque (custo)</small><strong>${formatMoney(t.stockValue)}</strong></div>
        <div><small>Gasto com abastecimento</small><strong>${formatMoney(t.supplyCost)}</strong></div>
        <div><small>Receita de produtos</small><strong>${formatMoney(t.productRevenue)}</strong></div>
        <div><small>Unidades vendidas</small><strong>${t.unitsSold.toLocaleString('pt-BR')}</strong></div>
      </div>
      ${t.outCount ? `<p class="inv-alert">⚠ ${t.outCount} produto(s) esgotado(s): sem venda até a reposição chegar. A reposição automática já está ${report.stores.some((s) => s.auto.enabled) ? 'ligada nas lojas' : 'desligada'} — confira saldo e pedidos.</p>` : '<p class="panel-note">Nenhum produto esgotado. Prateleira cheia vende; prateleira vazia aparece no mapa e perde venda.</p>'}
      <h3 class="inv-subtitle">Mais vendidos</h3>
      <ol class="inv-best">
        ${report.bestSellers.filter((p) => p.soldUnits > 0).map((p) => `<li><span>${escapeHtml(p.name)} <small>· ${escapeHtml(p.storeName)}</small></span><strong>${Math.floor(p.soldUnits).toLocaleString('pt-BR')} un · ${formatMoney(p.soldRevenue)}</strong></li>`).join('') || '<li>Ainda sem vendas registradas.</li>'}
      </ol>
      <h3 class="inv-subtitle">Lojas</h3>
      ${report.stores.map((store) => storeSection(store, { ...ui, storeId: null })).join('')}`;
  } else if (ui.tab === 'lojas') {
    body = `
      <div class="inv-filters">
        <label>Categoria
          <select data-inv-filter-category>
            <option value="todas">Todas</option>
            ${CATEGORIES.map((c) => `<option value="${c.id}" ${ui.category === c.id ? 'selected' : ''}>${c.label}</option>`).join('')}
          </select>
        </label>
        <label>Situação
          <select data-inv-filter-status>
            ${[['todas', 'Todas'], ['ok', 'Disponível'], ['baixo', 'Baixo'], ['esgotado', 'Esgotado'], ['bloqueado', 'Premium bloqueado']]
              .map(([v, l]) => `<option value="${v}" ${ui.status === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </label>
        <label>Loja
          <select data-inv-filter-store>
            <option value="">Todas</option>
            ${report.stores.map((s) => `<option value="${s.storeId}" ${ui.storeId === s.storeId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
          </select>
        </label>
      </div>
      ${report.stores
        .filter((s) => ui.category === 'todas' || s.category === ui.category)
        .map((store) => storeSection(store, ui)).join('') || '<p class="panel-note">Nenhuma loja nesta categoria ainda.</p>'}`;
  } else if (ui.tab === 'fornecedores') {
    body = `
      <p class="panel-note">Fornecedores fictícios com preço, prazo, capacidade por pedido e confiabilidade. A reposição automática escolhe o melhor custo/prazo desbloqueado; o pedido manual usa o fornecedor selecionado aqui.</p>
      <div class="inv-suppliers">
      ${report.suppliers.map((supplier) => `
        <article class="inv-supplier ${supplier.unlocked ? '' : 'is-locked'} ${ui.supplierId === supplier.id ? 'is-selected' : ''}">
          <div>
            <strong>${supplier.icon} ${escapeHtml(supplier.name)}</strong>
            <small>${escapeHtml(supplier.blurb)}</small>
            <small>Atende: ${supplier.categories.map(categoryLabel).join(', ')}</small>
            <small>Preço ${Math.round(supplier.priceFactor * 100)}% do custo-base · prazo ${supplier.leadMinutes} min de jogo · até ${supplier.capacityPerOrder.toLocaleString('pt-BR')} un/pedido · confiabilidade ${Math.round(supplier.reliability * 100)}%</small>
          </div>
          ${supplier.unlocked
            ? `<button class="soft-button" data-inv-supplier="${supplier.id}">${ui.supplierId === supplier.id ? 'Selecionado' : 'Usar nos pedidos'}</button>`
            : `<span class="inv-status is-locked">🔒 ${escapeHtml(supplier.requirement)}</span>`}
        </article>`).join('')}
      </div>`;
  } else {
    body = `
      <p class="panel-note">Pedido pago uma vez, entregue após o prazo em tempo de jogo. Entrega entra direto no estoque da loja.</p>
      <div class="inv-orders">
      ${report.orders.length ? report.orders.map((order) => `
        <article class="inv-order ${order.status}">
          <div>
            <strong>${escapeHtml(order.storeName)} · ${escapeHtml(order.supplierName)}</strong>
            <small>${order.units.toLocaleString('pt-BR')} unidades · ${formatMoney(order.cost)}${order.auto ? ' · reposição automática' : ' · pedido manual'}</small>
          </div>
          <span class="inv-status ${order.status === 'pendente' ? 'is-low' : 'is-ok'}" data-inv-live="order:${order.id}">
            ${order.status === 'pendente' ? `chega em ~${order.remainingMinutes} min` : 'entregue'}
          </span>
        </article>`).join('') : '<p class="panel-note">Nenhum pedido ainda. A reposição automática pede sozinha quando o estoque cai abaixo do mínimo.</p>'}
      </div>`;
  }
  return `
    <div class="panel-head">
      <span class="panel-icon">${ICONS.estoque}</span>
      <div>
        <h2>Produtos e estoque</h2>
        <small class="panel-subtitle">Saldo livre ${formatMoney(report.spendable)} · abastecimento sai do caixa, venda entra da prateleira</small>
      </div>
      <span class="panel-badge ${t.outCount ? 'inv-badge-out' : 'panel-badge-open'}" data-inv-live="badge">${t.outCount ? `${t.outCount} esgotado(s)` : 'abastecido'}</span>
    </div>
    <div class="inv-tabs" role="tablist" aria-label="Estoque">${tabs}</div>
    ${body}`;
}
