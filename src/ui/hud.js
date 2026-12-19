// ─────────────────────────────────────────────────────────────────────────────
// HUD do Shopping Empire: indicadores no topo (saldo animado e abreviado,
// clicável para o painel financeiro), barra de ações embaixo, menu de
// construção por categorias (Prompt 02), barra de confirmação do
// posicionamento, recompensas flutuantes sobre as lojas, avisos (toast com
// fila, Prompt 08), painel de retorno dos ganhos offline (Prompt 10) e
// painéis (financeiro, loja selecionada, Melhorias, Funcionários, Missões,
// Expansão, Reputação — Prompt 09 —, Infraestrutura/estacionamento —
// Etapa 12, pelo indicador de visitantes — e Configurações). O mapa é o protagonista:
// a interface é leve e todos os
// números exibidos são calculados de verdade (Prompt 03).
//
// A HUD não conhece regras: recebe dados prontos via callbacks do main.js
// (catálogo com estados, miniaturas, conteúdo dos painéis) e devolve intenções
// (escolheu loja, confirmou, cancelou).
// ─────────────────────────────────────────────────────────────────────────────

import { CATEGORIES, PANEL_CONTENT, categoryLabel } from '../data/catalog.js';
import { DECORATION_CATEGORIES } from '../data/decorationConfig.js';
import {
  formatMoney, formatMoneyCompact, formatMoneyPerMin,
} from '../systems/economy.js';
import { formatOfflineDuration } from '../systems/offline.js';
import { ICONS } from './icons.js';
import { financePanelHtml } from './financePanel.js';
import { inventoryPanelHtml } from './inventoryPanel.js';
import { competitionPanelHtml } from './competitionPanel.js';
import { specialVisitorsPanelHtml } from './specialVisitorsPanel.js';
import { seasonalPanelHtml } from './seasonalPanel.js';

const ACTIONS = [
  { id: 'construir', label: 'Construir' },
  { id: 'melhorias', label: 'Melhorias' },
  { id: 'funcionarios', label: 'Funcionários' },
  { id: 'decorar', label: 'Decorar' },
  { id: 'estoque', label: 'Estoque' },
  { id: 'missoes', label: 'Missões' },
  { id: 'expansao', label: 'Expansão' },
  { id: 'mobilidade', label: 'Transporte' },
  { id: 'mercado', label: 'Mercado' },
  { id: 'clientes', label: 'Clientes' },
  { id: 'eventos', label: 'Eventos' },
];

const STATUS_LABEL = {
  disponivel: 'Construir',
  construida: 'Construída',
  bloqueada: 'Bloqueada',
  'sem-saldo': 'Sem saldo',
  'sem-lote': 'Sem lote livre',
  'andar-bloqueado': 'Andar bloqueado',
  'limite-ancoras': 'Limite de âncoras',
  'sem-espaco': 'Precisa de espaço maior',
};

/**
 * Monta a HUD dentro de `root`.
 * callbacks: {
 *   getQuality(), onQualityChange(q), onRecenter(),
 *   getPanelContent(id) -> {title, body, facts} (opcional, números reais),
 *   getBuildCatalog() -> [{def, status, requirement, thumbnail, estimate}],
 *   onChooseStore(typeId), onCloseBuildMenu(),
 *   onConfirmPlacement(), onCancelPlacement(),
 *   onCloseStore(),
 *   getFinanceReport() -> {money, totals, stores, ledger} (painel financeiro),
 * }
 */
export function createHud(root, callbacks) {
  root.innerHTML = `
    <header class="hud-top">
      <div class="brand" aria-label="Shopping Empire">
        <span class="brand-mark">${ICONS.store}</span>
        <span class="brand-name">Shopping<em>Empire</em><small class="brand-stage" data-stage></small></span>
      </div>
      <div class="stats" role="status" aria-label="Indicadores do shopping">
        <button class="stat stat-money" data-finance-open title="Dinheiro disponível — toque para ver o painel financeiro" aria-label="Abrir painel financeiro">
          ${ICONS.money}
          <span class="money-text"><strong data-stat="money">—</strong><small data-stat="net-rate"></small></span>
        </button>
        <button class="stat stat-mall" data-mall-open title="Nível do shopping — toque para ver o progresso" aria-label="Abrir painel do nível do shopping">${ICONS.level}<strong data-stat="level">—</strong></button>
        <button class="stat stat-visitors" data-infra-open title="Visitantes e estacionamento — toque para ver vagas, preço e infraestrutura" aria-label="Abrir painel de infraestrutura e estacionamento">${ICONS.visitors}<strong data-stat="visitors">—</strong></button>
        <button class="stat stat-reputation" data-reputation-open title="Reputação do shopping — toque para ver fatores, satisfação e popularidade" aria-label="Abrir painel de reputação">${ICONS.reputation}<span class="money-text"><strong data-stat="reputation">—</strong><small data-stat="reputation-category"></small></span></button>
      </div>
      <button class="icon-button" data-overview title="Visão geral do complexo" aria-label="Visão geral do complexo">${ICONS.target}</button>
      <button class="icon-button" data-action="configuracoes" aria-label="Configurações">${ICONS.settings}</button>
    </header>

    <nav class="hud-bottom" aria-label="Ações do shopping">
      ${ACTIONS.map((a) => `
        <button class="action-button" data-action="${a.id}">
          <span class="action-icon">${ICONS[a.id]}</span>
          <span class="action-label">${a.label}</span>
          ${a.id === 'missoes' ? '<span class="action-badge" data-mission-badge hidden></span>' : ''}
          ${a.id === 'estoque' ? '<span class="action-badge action-badge-attention" data-inventory-badge hidden></span>' : ''}
          ${a.id === 'funcionarios' ? '<span class="action-badge action-badge-admin" data-admin-badge hidden></span>' : ''}
          ${['construir', 'expansao'].includes(a.id) ? `<span class="action-badge action-badge-attention" data-attention-badge="${a.id}" hidden></span>` : ''}
        </button>`).join('')}
    </nav>

    <nav class="floor-selector" data-floor-selector aria-label="Pavimento ativo">
      <span class="floor-selector-label">Andar</span>
      ${[3, 2, 1, 0].map((floor) => `
        <button class="floor-button" data-floor="${floor}" aria-label="${floor === 0 ? 'Térreo' : `${floor}º andar`}">
          <strong>${floor === 0 ? 'T' : `${floor}º`}</strong><small data-floor-state="${floor}"></small>
        </button>`).join('')}
      <button class="floor-arch-button" data-arch-open title="Shopping fechado, andares e arquitetura" aria-label="Abrir painel de arquitetura e andares">${ICONS.expansao}</button>
    </nav>

    <button class="event-banner" data-event-banner hidden></button>
    <button class="objective-chip" data-objective hidden aria-label="Próximo objetivo">
      <span class="objective-icon">${ICONS.target}</span>
      <span class="objective-copy">
        <small data-objective-eyebrow>Próximo objetivo</small>
        <strong data-objective-title></strong>
        <span class="objective-progress"><i data-objective-bar></i></span>
        <small data-objective-progress></small>
      </span>
      <span class="objective-arrow" aria-hidden="true">›</span>
    </button>
    <section class="tutorial-card" data-tutorial hidden aria-live="polite" aria-label="Tutorial inicial">
      <div class="tutorial-head">
        <span class="tutorial-step" data-tutorial-step></span>
        <button class="tutorial-skip" data-tutorial-skip>Pular tutorial</button>
      </div>
      <strong data-tutorial-title></strong>
      <p data-tutorial-text></p>
      <div class="tutorial-dots" data-tutorial-dots aria-hidden="true"></div>
      <button class="tutorial-go" data-tutorial-go>Ir para lá</button>
    </section>
    <section class="discovery-card" data-discovery hidden aria-live="polite" aria-label="Novo sistema desbloqueado">
      <span class="discovery-icon">${ICONS.spark}</span>
      <div class="discovery-copy">
        <small>Novo no seu shopping</small>
        <strong data-discovery-title></strong>
        <p data-discovery-text></p>
      </div>
      <div class="discovery-actions">
        <button class="discovery-open" data-discovery-open>Abrir</button>
        <button class="discovery-close" data-discovery-close aria-label="Fechar aviso">${ICONS.close}</button>
      </div>
    </section>
    <p class="hint" data-hint>Arraste para explorar · toque num lote livre para construir · toque no saldo para ver as finanças</p>
    <div class="rewards" data-rewards aria-hidden="true"></div>
    <div class="toast" data-toast hidden role="status"></div>

    <section class="build-menu" data-build-menu hidden aria-label="Menu de construção">
      <div class="build-head">
        <div>
          <h2>Construir loja</h2>
          <small data-build-subtitle>Escolha um estabelecimento para o lote livre</small>
        </div>
        <button class="soft-button build-entertainment" data-commercial-open>Setores comerciais</button>
        <button class="soft-button build-entertainment" data-entertainment-open>${ICONS.entertainment} Entretenimento e eventos</button>
        <button class="panel-close build-close" data-build-close aria-label="Fechar menu de construção">${ICONS.close}</button>
      </div>
      <div class="build-tabs" role="tablist" aria-label="Categorias de lojas">
        <button role="tab" data-category="todas">Todas</button>
        <button role="tab" data-category="atracoes">${ICONS.film} Atrações</button>
        ${CATEGORIES.map((c) => `<button role="tab" data-category="${c.id}">${c.label}</button>`).join('')}
      </div>
      <div class="build-tools">
        <label class="build-search">
          <span>Buscar</span>
          <input type="search" data-build-search placeholder="Loja ou marca…" aria-label="Buscar loja ou marca">
        </label>
        <label class="build-filter">
          <span>Porte</span>
          <select data-build-size aria-label="Filtrar por porte">
            <option value="todos">Todos</option>
            <option value="pequeno">Pequeno</option>
            <option value="medio">Médio</option>
            <option value="grande">Grande</option>
            <option value="ancora">Âncoras</option>
          </select>
        </label>
        <label class="build-filter">
          <span>Ordenar</span>
          <select data-build-sort aria-label="Ordenar catálogo">
            <option value="potencial">Potencial</option>
            <option value="lucro">Lucro estimado</option>
            <option value="preco">Preço</option>
            <option value="prestigio">Prestígio</option>
          </select>
        </label>
      </div>
      <div class="build-grid" data-build-grid></div>
    </section>

    <section class="build-menu decor-menu" data-decor-menu hidden aria-label="Catálogo de decoração">
      <div class="build-head">
        <div>
          <h2>Decorar o shopping</h2>
          <small data-decor-subtitle>Compre e posicione objetos pelo mapa</small>
        </div>
        <button class="panel-close build-close" data-decor-close aria-label="Fechar catálogo de decoração">${ICONS.close}</button>
      </div>
      <div class="decor-beauty" data-decor-beauty></div>
      <div class="build-tabs" role="tablist" aria-label="Categorias de decoração">
        <button role="tab" data-decor-category="todas">Todas</button>
        ${DECORATION_CATEGORIES.map((c) => `<button role="tab" data-decor-category="${c.id}">${c.label}</button>`).join('')}
      </div>
      <div class="build-grid" data-decor-grid></div>
    </section>

    <section class="placement-bar" data-placement hidden aria-live="polite">
      <div class="placement-info">
        <strong data-placement-title></strong>
        <small data-placement-message></small>
      </div>
      <button class="placement-rotate" data-placement-rotate hidden>${ICONS.rotate} Girar</button>
      <button class="placement-cancel" data-placement-cancel>Cancelar</button>
      <button class="placement-confirm" data-placement-confirm>${ICONS.check} Confirmar</button>
    </section>

    <section class="panel" data-panel hidden aria-live="polite">
      <button class="panel-close" data-close aria-label="Fechar painel">${ICONS.close}</button>
      <div data-panel-body></div>
    </section>

    <div class="offline-return" data-offline-return hidden role="dialog" aria-modal="true" aria-label="Ganhos enquanto você esteve fora">
      <div class="offline-card">
        <div class="offline-coins" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <span class="offline-moon" aria-hidden="true">${ICONS.money}</span>
        <h2>Bem-vindo de volta!</h2>
        <p class="offline-subtitle" data-offline-subtitle></p>
        <strong class="offline-amount" data-offline-amount></strong>
        <div class="offline-rows" data-offline-rows></div>
        <p class="offline-note" data-offline-note></p>
        <button class="offline-collect" data-offline-collect-main></button>
        <button class="offline-later" data-offline-later>Coletar depois</button>
      </div>
    </div>
  `;

  const panel = root.querySelector('[data-panel]');
  const panelBody = root.querySelector('[data-panel-body]');
  const hint = root.querySelector('[data-hint]');
  const toast = root.querySelector('[data-toast]');
  const buildMenu = root.querySelector('[data-build-menu]');
  const decorMenu = root.querySelector('[data-decor-menu]');
  const decorGrid = root.querySelector('[data-decor-grid]');
  const decorBeauty = root.querySelector('[data-decor-beauty]');
  const buildGrid = root.querySelector('[data-build-grid]');
  const buildSubtitle = root.querySelector('[data-build-subtitle]');
  const placementBar = root.querySelector('[data-placement]');
  let openPanelId = null;
  let staffStoreId = null; // loja em foco no painel de funcionários
  let pendingFireKey = null; // confirmação inline de demissão (loja:funcionário)
  let storeTeamOpen = false; // seção Equipe aberta no painel da loja
  let storeUpgradeOpen = false; // seção Melhorias aberta no painel da loja
  let buildMenuOpen = false;
  let decorMenuOpen = false;
  let activeCategory = 'todas';
  let buildSearch = '';
  let buildSize = 'todos';
  let buildSort = 'potencial';
  let activeDecorCategory = 'todas';
  let pendingSellDecorationId = null; // confirmação inline de venda
  let toastTimer = null;
  // Saldo exibido anima suavemente até o saldo real (sem saltos).
  let displayedMoney = null;
  let targetMoney = null;
  const rewardsLayer = root.querySelector('[data-rewards]');
  const rewardPool = []; // elementos reaproveitados (sem criar DOM a cada ciclo)
  let rewardsFrozen = false; // só para a verificação visual capturar o efeito

  const statEls = {
    money: root.querySelector('[data-stat="money"]'),
    netRate: root.querySelector('[data-stat="net-rate"]'),
    moneyButton: root.querySelector('[data-finance-open]'),
    level: root.querySelector('[data-stat="level"]'),
    visitors: root.querySelector('[data-stat="visitors"]'),
    reputation: root.querySelector('[data-stat="reputation"]'),
    reputationCategory: root.querySelector('[data-stat="reputation-category"]'),
    reputationButton: root.querySelector('[data-reputation-open]'),
  };

  function setActiveButton(id) {
    root.querySelectorAll('[data-action]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.action === id);
    });
  }

  function showPanel(id, html) {
    if (openPanelId === id) {
      closePanel();
      return false;
    }
    openPanelId = id;
    if (id !== 'financas') panel.classList.remove('panel-finance');
    if (id !== 'funcionarios') panel.classList.remove('panel-staff');
    if (id !== 'melhorias' && id !== 'shopping') panel.classList.remove('panel-upgrades');
    if (id !== 'expansao') panel.classList.remove('panel-expansion');
    if (id !== 'missoes') panel.classList.remove('panel-missions');
    if (id !== 'reputacao') panel.classList.remove('panel-reputation');
    if (id !== 'decoracao') panel.classList.remove('panel-decoration');
    if (id !== 'infraestrutura') panel.classList.remove('panel-infra');
    if (id !== 'arquitetura') panel.classList.remove('panel-architecture');
    if (id !== 'entretenimento') panel.classList.remove('panel-entertainment');
    if (id !== 'administracao') panel.classList.remove('panel-administration');
    if (id !== 'estoque') panel.classList.remove('panel-inventory');
    if (id !== 'mobilidade') panel.classList.remove('panel-mobility');
    if (id !== 'mercado' && id !== 'clientes' && id !== 'eventos') panel.classList.remove('panel-competition');
    panelBody.innerHTML = html;
    panel.hidden = false;
    panel.classList.remove('panel-in');
    void panel.offsetWidth;
    panel.classList.add('panel-in');
    setActiveButton(buildMenuOpen ? 'construir' : decorMenuOpen ? 'decorar' : id);
    dismissHint();
    return true;
  }

  function closePanel() {
    if (openPanelId === 'loja') callbacks.onCloseStore?.();
    if (openPanelId === 'decoracao') callbacks.onCloseDecoration?.();
    pendingSellDecorationId = null;
    openPanelId = null;
    panel.hidden = true;
    panel.classList.remove('panel-finance', 'panel-staff', 'panel-upgrades', 'panel-expansion', 'panel-missions', 'panel-reputation', 'panel-decoration', 'panel-infra', 'panel-architecture', 'panel-entertainment', 'panel-administration', 'panel-inventory', 'panel-mobility', 'panel-competition');
    storeTeamOpen = false;
    storeUpgradeOpen = false;
    pendingFireKey = null;
    pendingAdminConfirm = null;
    setActiveButton(buildMenuOpen ? 'construir' : decorMenuOpen ? 'decorar' : null);
  }

  function factsList(facts) {
    return `<ul class="panel-facts">${facts.map((f) => `<li>${f}</li>`).join('')}</ul>`;
  }

  function openInfoPanel(id) {
    const content = callbacks.getPanelContent?.(id) ?? PANEL_CONTENT[id];
    if (!content) return;
    closeBuildMenu({ notify: false });
    showPanel(id, `
      <div class="panel-head">
        <span class="panel-icon">${ICONS[id]}</span>
        <h2>${content.title}</h2>
        <span class="panel-badge">${content.badge ?? 'em breve'}</span>
      </div>
      <p>${content.body}</p>
      ${factsList(content.facts)}
    `);
  }

  function openSettings(quality) {
    closeBuildMenu({ notify: false });
    showPanel('configuracoes', `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.settings}</span>
        <h2>Configurações</h2>
      </div>
      <div class="setting-row">
        <div>
          <strong>Qualidade gráfica</strong>
          <small>Sombras e nitidez da cena 3D</small>
        </div>
        <div class="segmented segmented-quality" role="group" aria-label="Qualidade gráfica">
          <button data-quality="automatica" class="${quality === 'automatica' ? 'is-selected' : ''}">Automática</button>
          <button data-quality="alta" class="${quality === 'alta' ? 'is-selected' : ''}">Alta</button>
          <button data-quality="media" class="${quality === 'media' ? 'is-selected' : ''}">Média</button>
          <button data-quality="baixa" class="${quality === 'baixa' ? 'is-selected' : ''}">Baixa</button>
        </div>
      </div>
      <p class="panel-note" data-quality-status>${callbacks.getQualityStatus?.() ?? ''}</p>
      <div class="setting-row">
        <div>
          <strong>Tutorial</strong>
          <small>Rever os primeiros passos sem perder progresso</small>
        </div>
        <button class="soft-button" data-replay-tutorial>${ICONS.target} Rever tutorial</button>
      </div>
      <div class="setting-row">
        <div>
          <strong>Câmera</strong>
          <small>Voltar para a vista da praça principal</small>
        </div>
        <button class="soft-button" data-recenter>${ICONS.target} Recentrar</button>
      </div>
      <div class="setting-row">
        <div>
          <strong>Save na nuvem</strong>
          <small data-cloud-status>${callbacks.getCloudStatus?.() ?? 'Desativado neste aparelho'}</small>
        </div>
      </div>
      <div class="cloud-actions">
        <button class="soft-button" data-cloud-enable>Ativar e gerar código</button>
        <button class="soft-button" data-cloud-push>Enviar agora</button>
        <button class="soft-button" data-cloud-pull>Baixar da nuvem</button>
      </div>
      <div class="cloud-actions">
        <input class="cloud-code-input" data-cloud-code-input type="text" inputmode="text"
          autocomplete="off" spellcheck="false" placeholder="Código de outro aparelho (XXXX-XXXX-XXXX)"
          aria-label="Código de jogador de outro aparelho">
        <button class="soft-button" data-cloud-use-code>Usar código</button>
      </div>
      <p class="panel-note">Guarde seu código: ele é a chave do save na nuvem. Com ele você continua o mesmo shopping em outro aparelho. O save deste aparelho nunca é apagado sem você confirmar.</p>
      <p class="panel-note">Shopping Empire · lojas, saldo e progresso são salvos automaticamente neste aparelho e, com a nuvem ativa, também no servidor; com o jogo fechado, o shopping continua faturando com eficiência reduzida até o teto de acumulação.</p>
    `);
    const cloudStatus = panelBody.querySelector('[data-cloud-status]');
    const refreshCloud = () => {
      if (cloudStatus) cloudStatus.textContent = callbacks.getCloudStatus?.() ?? '';
    };
    const cloudAction = (fn) => async () => {
      try { await fn?.(); } finally { refreshCloud(); }
    };
    panelBody.querySelector('[data-cloud-enable]')?.addEventListener('click',
      cloudAction(() => callbacks.onCloudEnable?.()));
    panelBody.querySelector('[data-cloud-push]')?.addEventListener('click',
      cloudAction(() => callbacks.onCloudPush?.()));
    panelBody.querySelector('[data-cloud-pull]')?.addEventListener('click',
      cloudAction(() => callbacks.onCloudPull?.()));
    panelBody.querySelector('[data-cloud-use-code]')?.addEventListener('click',
      cloudAction(() => callbacks.onCloudUseCode?.(
        panelBody.querySelector('[data-cloud-code-input]')?.value ?? '',
      )));
    panelBody.querySelectorAll('[data-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        panelBody.querySelectorAll('[data-quality]').forEach((b) => b.classList.toggle('is-selected', b === btn));
        callbacks.onQualityChange?.(btn.dataset.quality);
      });
    });
    panelBody.querySelector('[data-recenter]')?.addEventListener('click', () => {
      callbacks.onRecenter?.();
      closePanel();
    });
    panelBody.querySelector('[data-replay-tutorial]')?.addEventListener('click', () => {
      closePanel();
      callbacks.onReplayTutorial?.();
    });
  }

  /**
   * Painel da loja selecionada com as finanças REAIS dela (Prompt 03):
   * vendas, aluguel, despesas e lucro líquido por minuto, equipe, clientes
   * atendidos, capacidade e potencial — tudo calculado por economy.js.
   * updateStorePanel() atualiza os números ao vivo sem fechar o detalhe.
   */
  function storeStatFields(details) {
    return {
      level: String(details.level),
      employees: details.employeesLabel ?? String(details.employees),
      customers: `${details.customersPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min`,
      sales: formatMoneyPerMin(details.salesPerMin),
      rent: formatMoneyPerMin(details.rentPerMin),
      expenses: formatMoneyPerMin(details.expensesPerMin),
      net: formatMoneyPerMin(details.netPerMin),
      potential: formatMoneyPerMin(details.potentialSalesPerMin),
      cost: formatMoney(details.cost),
      satisfaction: `${Math.round(details.satisfaction ?? 0)}/100`,
      rating: details.rating
        ? `${Math.round(details.rating.score)}/100 · ${details.rating.stars.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}★`
        : '—',
      productivity: `${Math.round((details.productivity ?? 1) * 100)}%`,
      vacancies: details.vacanciesLabel ?? '—',
      ...(details.attraction ? {
        occupancy: `${Math.round(details.attraction.occupancy)}/${Math.round(details.attraction.sessionCapacity)} (${Math.round(details.attraction.occupancyPercent)}%)`,
        queue: `${Math.round(details.attraction.queueVisitors)} aguardando`,
        wait: details.attraction.waitMinutes < 1
          ? 'sem espera'
          : `~${details.attraction.waitMinutes.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} min`,
        ticket: formatMoney(details.attraction.ticketPrice),
        session: `~${details.attraction.sessionMinutes} min`,
        attractionVisitors: `${details.attraction.visitorsPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min`,
      } : {}),
    };
  }

  function openStorePanel(details, { openDetail = null } = {}) {
    openPanelId = null; // força reabrir mesmo se já estiver aberto
    const fields = storeStatFields(details);
    const statCell = (label, key, cls = '') =>
      `<div class="${cls}"><small>${label}</small><strong data-field="${key}">${fields[key]}</strong></div>`;
    const shown = showPanel('loja', `
      <div class="panel-head">
        <span class="panel-icon panel-icon-store">${ICONS.store}</span>
        <div>
          <h2>${details.name}</h2>
          <small class="panel-subtitle">${details.kind} · ${details.categoryLabel}</small>
        </div>
        <span class="panel-badge panel-badge-open">${details.status}</span>
      </div>
      <div class="store-stats store-stats-finance">
        ${statCell('Vendas', 'sales')}
        ${statCell('Aluguel', 'rent')}
        ${statCell('Despesas', 'expenses')}
        ${statCell('Lucro líquido', 'net', 'is-net')}
        ${statCell('Clientes atendidos', 'customers')}
        ${statCell('Funcionários', 'employees')}
        ${statCell('Nível', 'level')}
        ${statCell('Potencial de vendas', 'potential')}
        ${statCell('Avaliação da loja', 'rating', 'is-rating')}
        ${statCell('Satisfação', 'satisfaction')}
        ${statCell('Produtividade', 'productivity')}
        ${statCell('Vagas de equipe', 'vacancies')}
        ${statCell('Custo de construção', 'cost')}
        ${details.attraction ? `
        ${statCell('Ocupação da sessão', 'occupancy')}
        ${statCell('Fila', 'queue')}
        ${statCell('Espera estimada', 'wait')}
        ${statCell('Ingresso', 'ticket')}
        ${statCell('Tempo de sessão', 'session')}
        ${statCell('Visitantes na atração', 'attractionVisitors')}` : ''}
      </div>
      ${details.attraction ? `<p class="automation-line is-complete" data-attraction-line>${details.attractionText ?? ''}</p>
      <div class="store-actions">
        <button class="soft-button" data-entertainment-open>${ICONS.entertainment} Entretenimento e eventos</button>
      </div>` : ''}
      ${details.rating ? `<p class="automation-line is-complete" data-rating-line>Avaliação ${Math.round(details.rating.score)}/100 (${details.rating.stars.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}★) — o que mais pesa: ${details.rating.topFactors}</p>` : ''}
      <p class="automation-line ${details.automationComplete ? 'is-complete' : ''}" data-automation-line>${details.automationText ?? ''}</p>
      ${details.floorText ? `<p class="automation-line is-complete">${details.floorText}</p>` : ''}
      ${details.sectorText ? `<p class="automation-line ${details.sectorBonusActive ? 'is-complete' : ''}" data-sector-line>${details.sectorText}</p>` : ''}
      ${details.decorText ? `<p class="automation-line is-complete" data-decor-line>${details.decorText}</p>` : ''}
      ${storeCommercialHtml(details)}
      <div class="store-actions">
        <button class="soft-button" data-store-team>${ICONS.funcionarios} Equipe</button>
        <button class="soft-button" data-store-upgrade>${ICONS.melhorias} Melhorias</button>
        <button class="soft-button" data-store-info>${ICONS.info} Informações</button>
        <button class="soft-button" data-store-finance>${ICONS.money} Finanças</button>
        <button class="soft-button" data-store-inventory>${ICONS.estoque} Estoque</button>
      </div>
      <div data-store-detail></div>
      <p class="panel-note">Vendas e aluguel entram no saldo em tempo real; despesas incluem salários da equipe, manutenção e a parte dos custos operacionais.</p>
    `);
    if (!shown) return;
    panelBody.querySelector('[data-entertainment-open]')?.addEventListener('click', () => {
      openEntertainmentPanel();
    });
    panelBody.querySelectorAll('[data-sign-contract]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSignContract?.(details.storeId, btn.dataset.signContract);
      });
    });
    const detail = panelBody.querySelector('[data-store-detail]');
    const toggleDetail = (html, btn) => {
      const already = detail.dataset.open === btn;
      detail.innerHTML = already ? '' : html;
      detail.dataset.open = already ? '' : btn;
      storeTeamOpen = !already && btn === 'team';
      storeUpgradeOpen = !already && btn === 'upgrade';
      if (storeTeamOpen) bindStaffActions(detail);
      if (storeUpgradeOpen) bindUpgradeActions(detail);
      panelBody.querySelectorAll('[data-store-team],[data-store-upgrade],[data-store-info]').forEach((b) => {
        const key = btn === 'team' ? 'storeTeam' : btn === 'upgrade' ? 'storeUpgrade' : 'storeInfo';
        b.classList.toggle('is-selected', !already && b.dataset[key] !== undefined);
      });
    };
    panelBody.querySelector('[data-store-team]').addEventListener('click', () => {
      const report = callbacks.getStaffReport?.(details.storeId);
      if (!report) return;
      staffStoreId = details.storeId;
      toggleDetail(staffSectionHtml(report, { compact: true }), 'team');
    });
    panelBody.querySelector('[data-store-upgrade]').addEventListener('click', () => {
      const report = callbacks.getStoreUpgrades?.(details.storeId);
      if (!report) return;
      toggleDetail(upgradesSectionHtml(report), 'upgrade');
    });
    panelBody.querySelector('[data-store-info]').addEventListener('click', () => {
      toggleDetail(`
        <p class="store-detail-text">${details.description}</p>
        ${factsList([
          `Categoria: ${details.categoryLabel}`,
          `Capacidade: ${details.capacity} clientes simultâneos`,
          `Equipe: ${details.employeesLabel ?? details.employees} vagas preenchidas (base: ${details.staffBase})`,
          `Satisfação dos clientes: ${Math.round(details.satisfaction ?? 0)}/100`,
          details.rating ? `Avaliação da loja: ${Math.round(details.rating.score)}/100 (${details.rating.stars.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}★) — ${details.rating.topFactors}` : '',
          details.automationText ?? '',
          details.sectorText ?? '',
          details.decorText ?? '',
          `Lote: ${details.lotLabel}`,
        ])}
      `, 'info');
    });
    panelBody.querySelector('[data-store-finance]').addEventListener('click', () => {
      openFinancePanel();
    });
    panelBody.querySelector('[data-store-inventory]')?.addEventListener('click', () => {
      openInventoryPanel({ storeId: details.storeId });
    });
    if (openDetail === 'upgrade') {
      panelBody.querySelector('[data-store-upgrade]')?.click();
    } else if (openDetail === 'team') {
      panelBody.querySelector('[data-store-team]')?.click();
    }
  }

  /** Atualiza os números do painel da loja sem remontar o painel. */
  function updateStorePanel(details) {
    if (openPanelId !== 'loja') return;
    const fields = storeStatFields(details);
    for (const [key, value] of Object.entries(fields)) {
      const el = panelBody.querySelector(`[data-field="${key}"]`);
      if (el && el.textContent !== value) el.textContent = value;
    }
    const attractionLine = panelBody.querySelector('[data-attraction-line]');
    if (attractionLine && details.attractionText && attractionLine.textContent !== details.attractionText) {
      attractionLine.textContent = details.attractionText;
    }
    const automationLine = panelBody.querySelector('[data-automation-line]');
    if (automationLine && details.automationText && automationLine.textContent !== details.automationText) {
      automationLine.textContent = details.automationText;
      automationLine.classList.toggle('is-complete', Boolean(details.automationComplete));
    }
  }

  // ── Central financeira (Etapa 19): abas em financePanel.js ─────────────
  const financeUi = {
    tab: 'visao', periodId: '60min',
    historyCategory: 'todas', historyPeriodId: 'tudo',
    pendingLoanTier: null, pendingSettleId: null,
  };
  function financeReportForUi() {
    return callbacks.getFinanceReport?.({
      tab: financeUi.tab,
      periodId: financeUi.periodId,
      historyCategory: financeUi.historyCategory,
      historyPeriodId: financeUi.historyPeriodId,
    });
  }
  function renderFinancePanel() {
    const report = financeReportForUi();
    if (!report) return;
    const scroll = panel.scrollTop;
    panelBody.innerHTML = financePanelHtml(report, financeUi, offlineHtml(report.offline));
    panel.scrollTop = scroll;
  }

  const pctPoints = (v, { sign = false } = {}) => {
    const points = v * 100;
    const text = points.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    return `${sign && points > 0 ? '+' : ''}${text}%`;
  };

  /** Seção de ganhos offline (Prompt 10) dentro do painel financeiro. */
  function offlineHtml(off) {
    if (!off) return '';
    const d = off.efficiencyDetail;
    const pips = (level, max) => Array.from(
      { length: max }, (_, i) => `<i class="${i < level ? 'is-on' : ''}"></i>`,
    ).join('');
    const buyButton = (track, cost, canAfford, maxed) => (maxed
      ? '<button class="offline-buy" disabled>Nível máximo</button>'
      : `<button class="offline-buy" data-offline-buy="${track}" ${canAfford ? '' : 'disabled'}>${canAfford ? `Comprar · ${formatMoney(cost)}` : `Sem saldo · ${formatMoney(cost)}`}</button>`);
    const pendingBanner = off.pending ? `
      <div class="offline-pending">
        <span><strong>${formatMoney(off.pending.net)} esperando coleta</strong>
        <small>Ganhos de ${formatOfflineDuration(off.pending.absenceMs)} fora (${formatOfflineDuration(off.pending.countedMs)} contabilizados)</small></span>
        <button class="offline-buy is-collect" data-offline-collect>Coletar</button>
      </div>` : '';
    return `
      <h3 class="finance-title">Ganhos offline — o shopping trabalha na sua ausência</h3>
      ${pendingBanner}
      ${factsList([
        `Eficiência offline atual: ${pctPoints(off.efficiency)} (base ${pctPoints(d.base)} + melhoria ${pctPoints(d.upgradeBonus, { sign: true })} + equipe ${pctPoints(d.teamBonus, { sign: true })}${d.administrationBonus ? ` + administração ${pctPoints(d.administrationBonus, { sign: true })}` : ''}${Math.abs(d.capAdjustment) > 0.001 ? ` + teto/piso ${pctPoints(d.capAdjustment, { sign: true })}` : ''}) — presente rende 100%`,
        `Teto de acumulação: ${off.capHours}h · estimativa no ritmo atual: ${formatMoney(off.estimatedPerHour)}/h offline, até ${formatMoney(off.estimatedFullCap)} por ausência`,
        `Já coletado: ${formatMoney(off.totalCollected)} em ${off.collections} retorno(s) · tempo contabilizado: ${formatOfflineDuration(off.totalCountedMs)}`,
        'Equipe completa/automatizada e gerente rendem mais na ausência; loja sem funcionário continua funcionando, com eficiência menor.',
      ])}
      <div class="offline-upgrades">
        <article class="offline-upgrade">
          <strong>Tempo máximo de ausência</strong>
          <span class="offline-pips" aria-hidden="true">${pips(off.capLevel, off.capMaxLevel)}</span>
          <small>${off.capNextHours
            ? `Agora acumula até ${off.capHours}h → próximo nível ${off.capNextHours}h`
            : `Acumula até ${off.capHours}h — teto máximo`}</small>
          ${buyButton('cap', off.capNextCost, off.capCanAfford, off.capNextCost === null)}
        </article>
        <article class="offline-upgrade">
          <strong>Eficiência operacional</strong>
          <span class="offline-pips" aria-hidden="true">${pips(off.efficiencyLevel, off.efficiencyMaxLevel)}</span>
          <small>${off.efficiencyNextCost !== null
            ? `Agora ${pctPoints(off.efficiency)} → +${Math.round(off.efficiencyNextBonus * 100)} pontos percentuais (teto de ${pctPoints(d.cap)})`
            : `Eficiência ${pctPoints(off.efficiency)} — trilha completa`}</small>
          ${buyButton('efficiency', off.efficiencyNextCost, off.efficiencyCanAfford, off.efficiencyNextCost === null)}
        </article>
      </div>`;
  }

  function openFinancePanel(tab = null) {
    if (typeof tab === 'string' && tab) financeUi.tab = tab;
    const report = financeReportForUi();
    if (!report) return;
    closeBuildMenu({ notify: false });
    if (openPanelId === 'financas' && !tab) {
      closePanel();
      return;
    }
    if (openPanelId === 'financas') {
      renderFinancePanel();
      return;
    }
    openPanelId = null;
    panel.classList.add('panel-finance');
    showPanel('financas', financePanelHtml(report, financeUi, offlineHtml(report.offline)));
  }

  // Enquanto o ponteiro está sobre um botão do painel (ex.: comprar
  // melhoria offline), o re-render ao vivo espera: desanexar o botão do
  // DOM no meio do clique faria o clique se perder.
  let panelButtonHover = false;
  panelBody.addEventListener('pointerover', (event) => {
    if (event.target.closest('button')) panelButtonHover = true;
  });
  panelBody.addEventListener('pointerout', (event) => {
    if (event.target.closest('button')) panelButtonHover = false;
  });

  /**
   * Atualiza a central financeira ao vivo sem remontar o painel a cada
   * tick: chamada em cadência lenta pelo main e nunca enquanto o jogador
   * está com o dedo/cursor num botão ou digitando num campo (reserva).
   */
  function updateFinancePanel() {
    if (openPanelId !== 'financas' || panelButtonHover) return;
    const active = document.activeElement;
    if (active && panelBody.contains(active)
      && ['INPUT', 'SELECT', 'TEXTAREA'].includes(active.tagName)) return;
    if (financeUi.pendingLoanTier || financeUi.pendingSettleId) return;
    renderFinancePanel();
  }


  // ── Produtos e estoque (Etapa 20) ─────────────────────────────────────
  const inventoryUi = {
    tab: 'visao', storeId: null, category: 'todas', status: 'todas',
    supplierId: null,
  };
  let inventorySignature = '';
  function renderInventoryPanel() {
    const report = callbacks.getInventoryReport?.();
    if (!report) return;
    if (!inventoryUi.supplierId) {
      inventoryUi.supplierId = report.suppliers.find((s) => s.unlocked)?.id ?? null;
    }
    inventorySignature = [
      report.totals.pendingOrders, report.totals.outCount, report.totals.lowCount,
      report.orders.map((o) => `${o.id}:${o.status}`).join(','),
    ].join('|');
    panelBody.innerHTML = inventoryPanelHtml(report, inventoryUi);
  }
  function openInventoryPanel(options = {}) {
    if (options.tab) inventoryUi.tab = options.tab;
    if (options.storeId !== undefined) {
      inventoryUi.storeId = options.storeId;
      if (options.storeId) inventoryUi.tab = 'lojas';
    }
    closeBuildMenu({ notify: false });
    if (openPanelId === 'estoque' && !options.tab && !options.storeId) {
      closePanel();
      return;
    }
    if (openPanelId === 'estoque') { renderInventoryPanel(); return; }
    openPanelId = null;
    panel.classList.add('panel-inventory');
    const report = callbacks.getInventoryReport?.();
    if (!report) return;
    if (!inventoryUi.supplierId) {
      inventoryUi.supplierId = report.suppliers.find((s) => s.unlocked)?.id ?? null;
    }
    showPanel('estoque', inventoryPanelHtml(report, inventoryUi));
    inventorySignature = [
      report.totals.pendingOrders, report.totals.outCount, report.totals.lowCount,
      report.orders.map((o) => `${o.id}:${o.status}`).join(','),
    ].join('|');
  }
  /**
   * Atualização ao vivo SEM remontar o painel: só os números marcados com
   * data-inv-live mudam no lugar (botões/inputs continuam clicáveis no
   * celular durante os ticks). Mudança estrutural (pedido entregue,
   * esgotado novo) re-renderiza uma vez — nunca com dedo em botão/campo.
   */
  function updateInventoryPanel() {
    if (openPanelId !== 'estoque') return;
    const report = callbacks.getInventoryReport?.();
    if (!report) return;
    const signature = [
      report.totals.pendingOrders, report.totals.outCount, report.totals.lowCount,
      report.orders.map((o) => `${o.id}:${o.status}`).join(','),
    ].join('|');
    const active = document.activeElement;
    const editing = panelButtonHover || (active && panelBody.contains(active)
      && ['INPUT', 'SELECT', 'TEXTAREA'].includes(active.tagName));
    if (signature !== inventorySignature && !editing) {
      renderInventoryPanel();
      return;
    }
    const setText = (key, text) => {
      const el = panelBody.querySelector(`[data-inv-live="${key}"]`);
      if (el && el.textContent !== text) el.textContent = text;
    };
    setText('badge', report.totals.outCount ? `${report.totals.outCount} esgotado(s)` : 'abastecido');
    setText('kpi-units', report.totals.totalUnits.toLocaleString('pt-BR'));
    setText('kpi-alerts', `${report.totals.lowCount} / ${report.totals.outCount}`);
    setText('kpi-pending', String(report.totals.pendingOrders));
    for (const store of report.stores) {
      const fillPct = Math.round(store.fillRatio * 100);
      setText(`store:${store.storeId}`,
        `${store.outCount ? `${store.outCount} esgotado(s)` : store.lowCount ? `${store.lowCount} baixo(s)` : 'estoque saudável'} · ${fillPct}% cheio`);
      const fill = panelBody.querySelector(`[data-inv-live="fill:${store.storeId}"]`);
      if (fill) fill.style.width = `${fillPct}%`;
      for (const product of store.products) {
        const meta = panelBody.querySelector(`[data-inv-live="meta:${product.productId}"]`);
        if (meta && product.status !== 'bloqueado') {
          const forecast = product.forecastMinutes === null
            ? 'sem consumo agora'
            : product.forecastMinutes < 60
              ? `dura ~${product.forecastMinutes} min`
              : `dura ~${(product.forecastMinutes / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
          const text = `Estoque ${Math.floor(product.qty)}${product.pendingQty ? ` (+${Math.floor(product.pendingQty)} a caminho)` : ''} · alvo ${product.targetQty} · ${forecast} · vende ${product.consumptionPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min`;
          if (meta.textContent.trim() !== text) meta.textContent = text;
        }
      }
    }
    for (const order of report.orders) {
      setText(`order:${order.id}`,
        order.status === 'pendente' ? `chega em ~${order.remainingMinutes} min` : 'entregue');
    }
  }
  function setInventoryBadge(count) {
    const badge = root.querySelector('[data-inventory-badge]');
    if (!badge) return;
    badge.hidden = !(count > 0);
    badge.textContent = count > 0 ? String(count) : '';
  }

  // ── Funcionários, gerentes e automação (Prompt 05) ───────────────────────
  // A HUD só renderiza o relatório pronto (main.js + staff.js + economy.js
  // calculam quadro, salários, projeções e bloqueios) e devolve intenções.
  const deltaText = (delta) => {
    if (delta >= 0.05) return `<span class="staff-delta is-good">+${formatMoneyPerMin(delta)} projetado</span>`;
    if (delta <= -0.05) return `<span class="staff-delta is-bad">−${formatMoneyPerMin(Math.abs(delta))} projetado · não compensa agora</span>`;
    return '<span class="staff-delta">sem mudança no lucro projetado</span>';
  };
  const avatarHtml = (person) => `
    <span class="staff-avatar" style="background:${person.uniform}" aria-hidden="true">${person.initials}</span>`;

  function rosterHtml(report) {
    const sel = report.selected;
    if (!sel.roster.length) {
      return '<p class="staff-empty">Nenhum funcionário nesta loja — as vendas param sem equipe. Contrate abaixo.</p>';
    }
    return `<div class="staff-list">${sel.roster.map((emp) => {
      const fireKey = `${sel.storeId}:${emp.id}`;
      const confirming = pendingFireKey === fireKey;
      return `
      <article class="staff-row" data-employee="${emp.id}">
        ${avatarHtml(emp)}
        <div class="staff-main">
          <strong>${emp.name} <small>Nv. ${emp.level}</small></strong>
          <small>${emp.roleLabel}${emp.specialtyLabel ? ` · ${emp.specialtyLabel}` : ''} · ${emp.effectText}</small>
          <small>Salário ${formatMoneyPerMin(emp.salaryPerMin)}</small>
          ${emp.career ? `<small class="career-line">${emp.career.tierLabel} · ${emp.career.trackLabel} · XP ${Math.floor(emp.career.xp)} (Nv. prof. ${emp.career.professionalLevel}) · moral ${emp.career.morale}/100 · turno ${emp.career.shift}</small>
          <span class="progress-track factor-track" aria-hidden="true"><span class="progress-fill" style="width:${emp.career.xpPercent}%"></span></span>` : ''}
        </div>
        <div class="staff-actions">
          ${emp.upgradeCost === null
            ? '<span class="staff-max">Nível máximo</span>'
            : `<button class="staff-btn" data-staff-upgrade="${emp.id}" ${emp.canUpgrade ? '' : 'disabled'}
                 title="Projeção ao evoluir">${ICONS.melhorias} Evoluir · ${formatMoney(emp.upgradeCost)}</button>
               <small class="staff-projection">${deltaText(emp.upgradeDeltaPerMin)}</small>`}
          ${emp.career ? `<details class="career-details">
            <summary>Ficha e carreira</summary>
            <small>${emp.career.skills.length ? emp.career.skills.map((sk) => `${sk.label} Nv.${sk.level}`).join(' · ') : 'Nenhuma habilidade ainda — treine para especializar.'}</small>
            ${emp.career.training ? `<small>Em treinamento: ${emp.career.training.label} · faltam ~${emp.career.training.remainingMinutes} min</small>` : `
            <label class="career-training-label">Treinamento
              <select data-career-training-select="${emp.id}">
                ${emp.career.trainings.map((t) => `<option value="${t.id}" ${t.ok ? '' : 'disabled'}>${t.label} · ${formatMoney(t.cost)} · ${t.durationMinutes} min${t.ok ? '' : ` — ${t.message}`}</option>`).join('')}
              </select>
            </label>
            <button class="staff-btn" data-career-train="${emp.id}">Treinar</button>`}
            <button class="staff-btn" data-career-promote="${emp.id}" ${emp.career.promotion.ok ? '' : 'disabled'} title="${emp.career.promotion.message ?? ''}">${emp.career.promotion.nextLabel ? `Promover a ${emp.career.promotion.nextLabel}` : 'Topo da carreira'}</button>
            ${emp.career.promotion.message ? `<small>${emp.career.promotion.message}</small>` : ''}
            <div class="career-shifts" role="group" aria-label="Turno">
              ${['manha', 'tarde', 'noite'].map((shift) => `<button class="staff-btn ${emp.career.shift === shift ? 'is-selected' : 'is-ghost'}" data-career-shift="${emp.id}:${shift}">${shift === 'manha' ? 'Manhã' : shift === 'tarde' ? 'Tarde' : 'Noite'}</button>`).join('')}
            </div>
            ${emp.career.history.length ? `<small>Histórico: ${emp.career.history.join(' · ')}</small>` : ''}
          </details>` : ''}
          ${confirming
            ? `<button class="staff-btn is-danger" data-staff-fire-confirm="${emp.id}">Confirmar demissão</button>
               <button class="staff-btn" data-staff-fire-cancel>Manter</button>
               <small class="staff-projection">${deltaText(emp.fireDeltaPerMin)} · sem reembolso</small>`
            : `<button class="staff-btn is-ghost" data-staff-fire="${emp.id}">Demitir</button>`}
        </div>
      </article>`;
    }).join('')}</div>`;
  }

  function candidatesHtml(report) {
    const sel = report.selected;
    const regular = report.candidates.filter((c) => !c.isManager);
    const managers = report.candidates.filter((c) => c.isManager);
    const roleGroups = [];
    for (const cand of regular) {
      let group = roleGroups.find((g) => g.role === cand.role);
      if (!group) {
        group = { role: cand.role, label: cand.rolePlural, items: [] };
        roleGroups.push(group);
      }
      group.items.push(cand);
    }
    const candidateCard = (cand) => `
      <article class="candidate-card ${cand.locked ? 'is-locked' : ''}" data-candidate="${cand.candidateId}">
        <div class="candidate-head">
          ${avatarHtml(cand)}
          <div class="staff-main">
            <strong>${cand.name} <small>Nv. ${cand.level}${cand.experienced && !cand.isManager ? ' · experiente' : ''}</small></strong>
            <small>${cand.roleLabel}${cand.specialtyLabel ? ` · especialidade ${cand.specialtyLabel}` : ''}</small>
          </div>
          ${cand.locked ? `<span class="candidate-lock">${ICONS.lock}</span>` : ''}
        </div>
        <small class="candidate-effect">${cand.effectText}</small>
        ${cand.trait ? `<small class="candidate-trait">${cand.trait}</small>` : ''}
        <div class="candidate-numbers">
          <span>Contratar <strong>${formatMoney(cand.hireCost)}</strong></span>
          <span>Salário <strong>${formatMoneyPerMin(cand.salaryPerMin)}</strong></span>
        </div>
        ${cand.locked
          ? `<small class="build-requirement">${ICONS.lock} ${cand.requirement}</small>`
          : `<small class="staff-projection">${deltaText(cand.deltaPerMin)}${cand.paybackMin ? ` · payback ~${cand.paybackMin} min` : ''}</small>`}
        <button class="build-choose candidate-hire" data-staff-hire="${cand.candidateId}" ${cand.canHire ? '' : 'disabled'}>
          ${cand.locked ? 'Bloqueado' : cand.blockReason ?? `Contratar para ${sel.name}`}
        </button>
      </article>`;
    return `
      <h3 class="finance-title">Candidatos para ${sel.name}</h3>
      ${roleGroups.map((group) => `
        <h4 class="staff-role-title">${group.label}</h4>
        <div class="candidate-grid">${group.items.map(candidateCard).join('')}</div>`).join('')}
      <h4 class="staff-role-title">Gerentes especializados</h4>
      ${managers.length
        ? `<div class="candidate-grid candidate-grid-managers">${managers.map(candidateCard).join('')}</div>`
        : '<p class="staff-empty">Todos os gerentes já foram contratados pelo shopping.</p>'}
    `;
  }

  /** Seção de equipe de uma loja (painel Funcionários e painel da loja). */
  function staffSectionHtml(report, { compact = false } = {}) {
    const sel = report.selected;
    if (!sel) return '<p class="staff-empty">Nenhuma loja aberta ainda.</p>';
    return `
      <div class="staff-store-head">
        <div>
          <strong>${sel.name}</strong>
          <small>${sel.kind} · quadro ${sel.headcount}/${sel.maxStaff} · ${sel.vacancies} vaga(s) livre(s)</small>
        </div>
        <span class="panel-badge ${sel.automationComplete ? 'panel-badge-open' : ''}">
          ${sel.automationComplete ? 'automatizada' : 'equipe parcial'}
        </span>
      </div>
      <p class="automation-line ${sel.automationComplete ? 'is-complete' : ''}">${sel.automationText}</p>
      ${sel.synergy ? `<p class="automation-line">Sinergia da equipe: +${(sel.synergy.bonus * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% nas vendas (${sel.synergy.tracks} especializações, teto +8%) · Turnos: ${sel.shiftCoverage.label} (${sel.shiftCoverage.factor >= 0.999 && sel.shiftCoverage.factor <= 1.001 ? 'sem efeito' : `${sel.shiftCoverage.factor > 1 ? '+' : ''}${((sel.shiftCoverage.factor - 1) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% no atendimento`})</p>` : ''}
      <div class="store-stats staff-summary">
        <div><small>Salários da loja</small><strong>${formatMoneyPerMin(sel.salariesPerMin)}</strong></div>
        <div class="is-net"><small>Lucro líquido</small><strong>${formatMoneyPerMin(sel.netPerMin)}</strong></div>
        <div><small>Produtividade</small><strong>${sel.productivityPercent}%</strong></div>
      </div>
      ${rosterHtml(report)}
      ${candidatesHtml(report)}
      ${compact ? '' : '<p class="panel-note">As lojas funcionam automaticamente, sem ações constantes: bônus de supervisor, gerente e equipe completa são aplicados sozinhos. Projeções já descontam o salário novo.</p>'}
    `;
  }

  function staffPanelHtml(report) {
    const t = report.totals;
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.funcionarios}</span>
        <div>
          <h2>Funcionários</h2>
          <small class="panel-subtitle">Contrate, evolua e automatize as equipes</small>
        </div>
        <span class="panel-badge panel-badge-open">${t.automatedStores}/${t.stores} automatizadas</span>
      </div>
      <div class="people-switch" role="tablist" aria-label="Equipes ou administração">
        <button role="tab" class="is-selected" aria-selected="true">${ICONS.funcionarios} Equipes das lojas</button>
        <button role="tab" data-open-administration aria-selected="false">${ICONS.admin} Administração do shopping${report.administration?.totals.problems ? ` <span class="tab-badge">${report.administration.totals.problems}</span>` : ''}</button>
      </div>
      ${report.administration ? `<button class="admin-entry" data-open-administration>
        <span class="admin-entry-icon">${ICONS.admin}</span>
        <span><strong>${report.administration.totals.departmentsUnlocked}/8 departamentos · eficiência média ${Math.round(report.administration.totals.averageEfficiency)}/100</strong>
        <small>Segurança, limpeza, atendimento, marketing e mais · custo ${formatMoneyPerMin(report.administration.totals.totalCostPerMin)}${report.administration.totals.problems ? ` · ${report.administration.totals.problems} problema(s) pendente(s)` : ''}</small></span>
        <span class="admin-entry-arrow">›</span>
      </button>` : ''}
      <div class="store-stats finance-summary">
        <div><small>Funcionários das lojas</small><strong>${t.employees}</strong></div>
        <div><small>Salários das lojas</small><strong>${formatMoneyPerMin(t.salariesPerMin)}</strong></div>
        <div class="is-net"><small>Lucro líquido</small><strong>${formatMoneyPerMin(t.netPerMin)}</strong></div>
        <div><small>Moral média</small><strong>${Math.round(t.moraleAvg ?? 68)}/100</strong></div>
        <div><small>Prontos p/ promoção</small><strong>${t.promotionReady ?? 0}</strong></div>
        <div><small>Em treinamento</small><strong>${t.inTraining ?? 0}</strong></div>
      </div>
      <div class="build-tabs staff-store-tabs" role="tablist" aria-label="Loja da equipe">
        ${report.stores.map((store) => `
          <button role="tab" data-staff-store="${store.storeId}"
            class="${store.storeId === report.selectedStoreId ? 'is-selected' : ''}">
            ${store.name} · ${store.headcount}/${store.maxStaff}${store.automationComplete ? ' ✓' : ''}
          </button>`).join('')}
      </div>
      ${staffSectionHtml(report)}
    `;
  }

  function bindStaffActions(container) {
    container.querySelectorAll('[data-open-administration]').forEach((btn) => {
      btn.addEventListener('click', () => openAdministrationPanel());
    });
    container.querySelectorAll('[data-staff-store]').forEach((btn) => {
      btn.addEventListener('click', () => {
        staffStoreId = btn.dataset.staffStore;
        pendingFireKey = null;
        renderStaffPanel({ preserveScroll: false });
      });
    });
    container.querySelectorAll('[data-career-train]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const select = container.querySelector(`[data-career-training-select="${btn.dataset.careerTrain}"]`);
        if (select) callbacks.onCareerAction?.('training', staffStoreId, btn.dataset.careerTrain, select.value);
      });
    });
    container.querySelectorAll('[data-career-promote]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onCareerAction?.('promote', staffStoreId, btn.dataset.careerPromote));
    });
    container.querySelectorAll('[data-career-shift]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [employeeId, shift] = btn.dataset.careerShift.split(':');
        callbacks.onCareerAction?.('shift', staffStoreId, employeeId, shift);
      });
    });
    container.querySelectorAll('[data-staff-hire]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onHireStaff?.(staffStoreId, btn.dataset.staffHire);
      });
    });
    container.querySelectorAll('[data-staff-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onUpgradeStaff?.(staffStoreId, btn.dataset.staffUpgrade);
      });
    });
    container.querySelectorAll('[data-staff-fire]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingFireKey = `${staffStoreId}:${btn.dataset.staffFire}`;
        refreshStaffViews();
      });
    });
    container.querySelectorAll('[data-staff-fire-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingFireKey = null;
        refreshStaffViews();
      });
    });
    container.querySelectorAll('[data-staff-fire-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingFireKey = null;
        callbacks.onFireStaff?.(staffStoreId, btn.dataset.staffFireConfirm);
      });
    });
  }

  function renderStaffPanel({ preserveScroll = true } = {}) {
    const report = callbacks.getStaffReport?.(staffStoreId);
    if (!report) return;
    staffStoreId = report.selectedStoreId;
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null; // força reabrir/atualizar sem alternar fechar
    panel.classList.add('panel-staff');
    showPanel('funcionarios', staffPanelHtml(report));
    bindStaffActions(panelBody);
    panel.scrollTop = scroll;
  }

  function openStaffPanel(storeId = null) {
    closeBuildMenu({ notify: false });
    if (openPanelId === 'funcionarios' && !storeId) {
      closePanel();
      return;
    }
    if (storeId) staffStoreId = storeId;
    pendingFireKey = null;
    renderStaffPanel({ preserveScroll: false });
  }

  /** Re-renderiza painel de funcionários e seção Equipe da loja, se abertos. */
  function refreshStaffViews() {
    if (openPanelId === 'funcionarios') renderStaffPanel();
    if (openPanelId === 'loja' && storeTeamOpen) {
      const detail = panelBody.querySelector('[data-store-detail]');
      const report = callbacks.getStaffReport?.(staffStoreId);
      if (detail && report) {
        const scroll = panel.scrollTop;
        detail.innerHTML = staffSectionHtml(report, { compact: true });
        detail.dataset.open = 'team';
        bindStaffActions(detail);
        panel.scrollTop = scroll;
      }
    }
  }



  // ── Administração, departamentos e automação (Etapa 15) ─────────────────
  // Painel central acessível por Funcionários (barra inferior intacta):
  // visão geral, departamentos, detalhe com equipe/gestor/melhorias,
  // mercado de gestores e automação configurável. A HUD só renderiza o
  // relatório pronto (main.js + administration.js + economy.js).
  let adminTab = 'visao';
  let adminDepartmentId = null;
  let adminManagerDepartmentId = 'todos';
  let pendingAdminConfirm = null;
  let adminSignature = '';

  const adminEfficiencyClass = (efficiency, activated = true) => (!activated
    ? 'is-locked'
    : efficiency >= 82 ? 'is-excellent'
      : efficiency >= 70 ? 'is-healthy'
        : efficiency >= 58 ? 'is-tight' : 'is-overloaded');
  const adminBar = (efficiency, activated = true) => `
    <span class="admin-bar" aria-hidden="true"><i class="${adminEfficiencyClass(efficiency, activated)}"
      style="width:${activated ? Math.round(Math.min(100, Math.max(0, efficiency))) : 0}%"></i></span>`;
  const adminDelta = (delta) => {
    if (delta === undefined || delta === null) return '';
    if (delta >= 0.05) return `<span class="staff-delta is-good">+${formatMoneyPerMin(delta)} projetado</span>`;
    if (delta <= -0.05) return `<span class="staff-delta is-bad">−${formatMoneyPerMin(Math.abs(delta))} projetado</span>`;
    return '<span class="staff-delta">lucro projetado quase igual</span>';
  };
  const managerPortrait = (manager, large = false) => {
    const a = manager.appearance ?? {};
    return `<span class="manager-portrait ${large ? 'is-large' : ''}" style="--manager-color:${a.color ?? '#2e7d7b'};--manager-accent:${a.accent ?? '#bfe8d8'}" aria-hidden="true">
      <svg viewBox="0 0 64 64" role="img" aria-label="Retrato de ${manager.name}">
        <rect width="64" height="64" rx="14" fill="${a.accent ?? '#bfe8d8'}"/>
        <circle cx="50" cy="13" r="9" fill="rgba(255,255,255,.45)"/>
        <path d="M12 64c2-13 9-19 20-19s18 6 20 19z" fill="${a.color ?? '#2e7d7b'}"/>
        <path d="M27 46l5 7 5-7-2-3h-6z" fill="#fff8ec"/>
        <path d="M30.5 49h3l-1.5 9z" fill="${a.accent ?? '#f2b544'}"/>
        <circle cx="32" cy="29" r="13" fill="${a.skin ?? '#f2c79b'}"/>
        <path d="M19 28c0-10 6-16 13-16s13 6 13 16c-4-7-8-9-13-9s-9 2-13 9z" fill="${a.hair ?? '#3a2a1c'}"/>
        <circle cx="27.5" cy="30" r="1.5" fill="#4a3428"/><circle cx="36.5" cy="30" r="1.5" fill="#4a3428"/>
        <path d="M27 36c3 2.4 7 2.4 10 0" fill="none" stroke="#8a5a3b" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <b>${a.initials ?? ''}</b>
    </span>`;
  };

  function adminProblemCards(report) {
    if (!report.problems.length) {
      return '<p class="admin-calm">Nenhum problema operacional pendente. A operação está sob controle.</p>';
    }
    return `<div class="admin-problem-list">${report.problems.map((problem) => {
      const dept = report.byId[problem.departmentId];
      return `<article class="admin-problem" data-admin-problem="${problem.id}">
        <span class="admin-dept-icon" style="--dept-color:${dept.color};--dept-accent:${dept.accent}">${ICONS.alert}</span>
        <div>
          <strong>${problem.title}</strong>
          <small>${dept.name} · gravidade ${problem.severity}/3</small>
          <small>${problem.cause}</small>
          <small><b>Solução:</b> ${problem.solution}</small>
        </div>
        <div class="admin-problem-actions">
          <button class="staff-btn is-buy" data-admin-resolve="${problem.id}"
            ${report.money < problem.resolveCost ? 'disabled' : ''}>
            Resolver agora · ${formatMoney(problem.resolveCost)}
          </button>
          <button class="staff-btn is-ghost" data-admin-open-dept="${dept.id}">Ver departamento</button>
        </div>
      </article>`;
    }).join('')}</div>`;
  }

  function adminDepartmentCard(dept) {
    return `<button class="admin-dept-card ${dept.activated ? '' : 'is-locked'}"
      data-admin-open-dept="${dept.id}" style="--dept-color:${dept.color};--dept-accent:${dept.accent}">
      <span class="admin-dept-top">
        <span class="admin-dept-icon">${ICONS[dept.icon] ?? ICONS.admin}</span>
        <span class="admin-dept-title"><strong>${dept.name}</strong><small>${dept.functionLabel}</small></span>
        <span class="admin-efficiency ${adminEfficiencyClass(dept.efficiency, dept.activated)}">
          ${dept.activated ? `${Math.round(dept.efficiency)}` : ICONS.lock}<small>${dept.activated ? '/100' : ''}</small>
        </span>
      </span>
      ${adminBar(dept.efficiency, dept.activated)}
      <span class="admin-dept-meta">
        ${dept.activated
          ? `<span>Demanda ${dept.demand} · capacidade ${dept.capacity}</span>
             <span>${dept.headcount}/${dept.vacancy} vagas · ${dept.manager ? dept.manager.name : 'sem gestor'}</span>
             <span>${formatMoneyPerMin(dept.totalCostPerMin)} · ${dept.status}</span>`
          : `<span>${dept.requirementsMet ? 'Pronto para abrir' : `Exige ${dept.requirementText}`}</span>
             <span>Sem custo enquanto bloqueado</span>`}
      </span>
      ${dept.problem ? `<span class="admin-dept-alert">${ICONS.alert} ${dept.problem.title}</span>` : ''}
    </button>`;
  }

  function adminOverviewHtml(report) {
    const t = report.totals;
    const ring = Math.round(Math.min(100, Math.max(0, t.averageEfficiency)));
    return `
      <section class="admin-hero">
        <div class="admin-ring" style="--efficiency:${ring}" aria-label="Eficiência média ${ring} de 100">
          <strong>${ring}</strong><small>/100</small>
        </div>
        <div class="admin-hero-main">
          <strong>${t.departmentsUnlocked}/8 departamentos cuidando do shopping</strong>
          <small>${t.employees} funcionário(s) de departamento · ${t.managers} gestor(es) especializado(s)</small>
          <div class="admin-hero-numbers">
            <span>Salários <b>${formatMoneyPerMin(t.salariesPerMin)}</b></span>
            <span>Operação <b>${formatMoneyPerMin(t.operatingPerMin)}</b></span>
            <span>Total <b>${formatMoneyPerMin(t.totalCostPerMin)}</b>${t.costShareOfGrossPercent !== undefined ? ` · ${t.costShareOfGrossPercent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% da receita bruta` : ''}</span>
          </div>
        </div>
      </section>
      <h3 class="finance-title">Problemas pendentes (${t.problems})</h3>
      ${adminProblemCards(report)}
      ${report.recommendations.length ? `<h3 class="finance-title">Recomendações da administração</h3>
      <div class="admin-recommendations">${report.recommendations.map((rec) => `
        <button data-admin-open-dept="${rec.departmentId}">
          <strong>${rec.title}</strong><small>${rec.detail}</small><span>›</span>
        </button>`).join('')}</div>` : ''}
      <h3 class="finance-title">Departamentos</h3>
      <div class="admin-dept-grid">${report.departments.map(adminDepartmentCard).join('')}</div>
      <p class="panel-note">Departamentos são a estrutura do shopping inteiro — diferentes das equipes de cada loja. A demanda cresce com lojas, setores, andares e atrações: equipe que bastava no início fica apertada depois, e cada efeito tem teto.</p>`;
  }

  function adminManagerCard(candidate, report, { compact = false } = {}) {
    const dept = report.byId[candidate.departmentId];
    const projection = report.projections?.managers?.[candidate.id];
    const confirmKey = `hire-manager:${candidate.id}`;
    const replacing = dept.manager && !candidate.employedHere;
    return `<article class="manager-card ${candidate.employedHere ? 'is-current' : ''}"
      data-manager-card="${candidate.id}" style="--dept-color:${dept.color};--dept-accent:${dept.accent}">
      <div class="manager-card-head">
        ${managerPortrait(candidate, !compact)}
        <div>
          <strong>${candidate.name} <small>Nv. ${candidate.level}</small></strong>
          <small>${candidate.title} · ${dept.name}</small>
          <small class="manager-specialty">${candidate.specialty} · bônus ${candidate.bonusPercent >= 0 ? '+' : ''}${candidate.bonusPercent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</small>
        </div>
        ${candidate.employedHere ? '<span class="panel-badge panel-badge-open">no comando</span>' : ''}
      </div>
      <p>${candidate.trait}</p>
      <div class="manager-attrs">
        ${[['Liderança', candidate.attributes.leadership], ['Especialidade', candidate.attributes.expertise], ['Organização', candidate.attributes.organization]]
          .map(([label, value]) => `<span><small>${label} <b>${value}</b></small><i><em style="width:${value}%"></em></i></span>`).join('')}
      </div>
      <div class="candidate-numbers">
        <span>Contratar <strong>${formatMoney(candidate.hireCost)}</strong></span>
        <span>Salário <strong>${formatMoneyPerMin(candidate.salaryPerMin)}</strong></span>
      </div>
      ${projection ? `<small class="staff-projection">Eficiência ${Math.round(dept.efficiency)} → ${Math.round(projection.efficiencyAfter)}/100 · ${adminDelta(projection.netDeltaPerMin)}</small>` : ''}
      ${candidate.blockReason && !candidate.employedHere
        ? `<small class="build-requirement">${candidate.blockReason}</small>` : ''}
      ${!candidate.employedHere ? (pendingAdminConfirm === confirmKey
        ? `<div class="admin-confirm">
             <small>${replacing ? `Substituir ${dept.manager.name}? O nível dele(a) fica preservado.` : `Contratar ${candidate.name} para ${dept.name}?`}</small>
             <button class="staff-btn is-buy" data-admin-hire-manager-confirm="${candidate.id}">Confirmar · ${formatMoney(candidate.hireCost)}</button>
             <button class="staff-btn is-ghost" data-admin-cancel-confirm>Cancelar</button>
           </div>`
        : `<button class="build-choose candidate-hire" data-admin-hire-manager="${candidate.id}"
             ${candidate.canHire ? '' : 'disabled'}>
             ${replacing ? `Substituir gestor · ${formatMoney(candidate.hireCost)}` : `Contratar · ${formatMoney(candidate.hireCost)}`}
           </button>`) : ''}
    </article>`;
  }

  function adminDetailHtml(report, dept) {
    const manager = dept.manager;
    const candidates = report.managerMarket.filter((c) => c.departmentId === dept.id);
    const staffRows = dept.staff.map((row) => {
      const projection = report.projections?.staff?.[`${dept.id}:${row.id}`];
      const confirmKey = `fire-staff:${dept.id}:${row.id}`;
      const hireCost = projection?.hireCost ?? row.hireCost;
      const canHire = dept.activated && dept.headcount < dept.vacancy
        && row.count < row.cap && report.money >= hireCost;
      return `<article class="admin-role-row" data-admin-role="${row.id}">
        <span class="admin-role-count">${row.count}<small>/${row.cap}</small></span>
        <div>
          <strong>${row.label}</strong>
          <small>${row.description}</small>
          <small>Capacidade ${row.capacity} cada · qualificação ${Math.round(row.qualification * 100)} · salário ${formatMoneyPerMin(row.salaryPerMin)} cada</small>
          ${projection && dept.activated ? `<small class="staff-projection">Contratar: eficiência ${Math.round(dept.efficiency)} → ${Math.round(projection.efficiencyAfter)}/100 · ${adminDelta(projection.netDeltaPerMin)}</small>` : ''}
        </div>
        <div class="admin-row-actions">
          <button class="staff-btn is-buy" data-admin-hire-staff="${dept.id}:${row.id}" ${canHire ? '' : 'disabled'}>
            Contratar · ${formatMoney(hireCost)}
          </button>
          ${row.count > 0 ? (pendingAdminConfirm === confirmKey
            ? `<button class="staff-btn is-danger" data-admin-fire-staff-confirm="${dept.id}:${row.id}">Confirmar demissão</button>
               <button class="staff-btn is-ghost" data-admin-cancel-confirm>Manter</button>`
            : `<button class="staff-btn is-ghost" data-admin-fire-staff="${dept.id}:${row.id}">Demitir 1</button>`) : ''}
        </div>
      </article>`;
    }).join('');
    const upgradeRows = dept.upgrades.map((upgrade) => {
      const projection = report.projections?.upgrades?.[`${dept.id}:${upgrade.id}`];
      return `<article class="admin-upgrade-row" data-admin-upgrade-row="${upgrade.id}">
        <span class="admin-upgrade-level">${upgrade.level}<small>/3</small></span>
        <div>
          <strong>${upgrade.name}</strong>
          <small>${upgrade.description}</small>
          <small>+${Math.round(upgrade.capacityBonusPerLevel * 100)}% de capacidade e +${upgrade.vacancyPerLevel} vaga(s) por nível · operação +${formatMoneyPerMin(upgrade.operatingPerLevel)} por nível</small>
          ${projection && upgrade.nextCost !== null ? `<small class="staff-projection">Próximo nível: eficiência ${Math.round(dept.efficiency)} → ${Math.round(projection.efficiencyAfter)}/100 · ${adminDelta(projection.netDeltaPerMin)}</small>` : ''}
        </div>
        ${upgrade.nextCost === null
          ? '<span class="staff-max">Nível máximo</span>'
          : `<button class="staff-btn is-buy" data-admin-buy-upgrade="${dept.id}:${upgrade.id}"
              ${dept.activated && report.money >= upgrade.nextCost ? '' : 'disabled'}>
              Melhorar · ${formatMoney(upgrade.nextCost)}
            </button>`}
      </article>`;
    }).join('');
    const automation = dept.automation;
    return `
      <button class="soft-button admin-back" data-admin-back>‹ Todos os departamentos</button>
      <section class="admin-detail-hero" style="--dept-color:${dept.color};--dept-accent:${dept.accent}">
        <span class="admin-dept-icon is-large">${ICONS[dept.icon] ?? ICONS.admin}</span>
        <div>
          <h3>${dept.name}</h3>
          <p>${dept.blurb}</p>
          <small><b>Função:</b> ${dept.functionLabel}</small>
          <small><b>Efeito atual:</b> ${dept.effectText}</small>
        </div>
        <div class="admin-detail-efficiency">
          <strong>${dept.activated ? Math.round(dept.efficiency) : '—'}</strong><small>${dept.activated ? '/100' : 'bloqueado'}</small>
          ${adminBar(dept.efficiency, dept.activated)}
          <small>${dept.status}</small>
        </div>
      </section>
      ${dept.activated ? `<div class="store-stats finance-summary admin-detail-stats">
        <div><small>Demanda</small><strong>${dept.demand}</strong></div>
        <div><small>Capacidade</small><strong>${dept.capacity}</strong></div>
        <div><small>Equipe</small><strong>${dept.headcount}/${dept.vacancy}</strong></div>
        <div><small>Qualificação</small><strong>${Math.round(dept.qualification)}/100</strong></div>
        <div><small>Salários</small><strong>${formatMoneyPerMin(dept.salariesPerMin)}</strong></div>
        <div><small>Operação</small><strong>${formatMoneyPerMin(dept.operatingPerMin)}</strong></div>
        <div class="is-expense-cell"><small>Custo total</small><strong>${formatMoneyPerMin(dept.totalCostPerMin)}</strong></div>
      </div>
      <div class="admin-indicators">${dept.indicatorValues.map((item) => `
        <span><small>${item.label}</small><strong>${item.value}</strong></span>`).join('')}</div>`
      : `<p class="admin-locked-note">${ICONS.lock} ${dept.requirementsMet
        ? 'Requisitos cumpridos: o departamento abre com equipe mínima ao sincronizar.'
        : `Para desbloquear: ${dept.requirementText}. Enquanto isso, nenhum custo nem efeito.`}</p>`}
      ${dept.problem ? `<h3 class="finance-title">Problema pendente</h3>${adminProblemCards({
        ...report, problems: [dept.problem],
      })}` : ''}
      <h3 class="finance-title">Gestor responsável</h3>
      ${manager ? `<article class="manager-card is-current" data-current-manager="${manager.id}"
          style="--dept-color:${dept.color};--dept-accent:${dept.accent}">
          <div class="manager-card-head">
            ${managerPortrait(manager, true)}
            <div>
              <strong>${manager.name} <small>Nv. ${manager.level}/5</small></strong>
              <small>${manager.title} · ${manager.specialty}</small>
              <small class="manager-specialty">Bônus ${manager.bonusPercent >= 0 ? '+' : ''}${manager.bonusPercent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% · ${manager.specializationTier}</small>
            </div>
            <span class="panel-badge panel-badge-open">no comando</span>
          </div>
          <p>${manager.trait}</p>
          <div class="manager-attrs">
            ${[['Liderança', manager.attributes.leadership], ['Especialidade', manager.attributes.expertise], ['Organização', manager.attributes.organization]]
              .map(([label, value]) => `<span><small>${label} <b>${value}</b></small><i><em style="width:${value}%"></em></i></span>`).join('')}
          </div>
          <div class="candidate-numbers">
            <span>Salário <strong>${formatMoneyPerMin(manager.salaryPerMin)}</strong></span>
            <span>${manager.upgradeCost === null ? 'Nível máximo' : `Evoluir <strong>${formatMoney(manager.upgradeCost)}</strong>`}</span>
          </div>
          <div class="admin-row-actions">
            ${manager.upgradeCost === null
              ? '<span class="staff-max">Especialização máxima</span>'
              : `<button class="staff-btn is-buy" data-admin-upgrade-manager="${dept.id}"
                  ${report.money >= manager.upgradeCost ? '' : 'disabled'}>
                  Evoluir gestor · ${formatMoney(manager.upgradeCost)}
                </button>`}
            ${pendingAdminConfirm === `fire-manager:${dept.id}`
              ? `<button class="staff-btn is-danger" data-admin-fire-manager-confirm="${dept.id}">Confirmar demissão</button>
                 <button class="staff-btn is-ghost" data-admin-cancel-confirm>Manter</button>`
              : `<button class="staff-btn is-ghost" data-admin-fire-manager="${dept.id}">Demitir gestor</button>`}
          </div>
        </article>`
      : `<p class="admin-calm">Vaga de gestor aberta. Escolha um candidato especializado abaixo — a automação nunca contrata gestor sozinha.</p>`}
      <div class="manager-grid">${candidates
        .filter((candidate) => candidate.id !== manager?.id)
        .map((candidate) => adminManagerCard(candidate, report, { compact: true })).join('')}</div>
      <h3 class="finance-title">Equipe do departamento</h3>
      <div class="admin-role-list">${staffRows}</div>
      <h3 class="finance-title">Melhorias do departamento</h3>
      <div class="admin-upgrade-list">${upgradeRows}</div>
      <h3 class="finance-title">Automação deste departamento</h3>
      ${adminAutomationControls(report, dept)}
      ${dept.id === 'marketing' ? `<p class="panel-note">A equipe de marketing melhora o potencial de visitantes e a eficiência das campanhas. Gerencie campanhas, promoções, eventos e retorno na Central de Marketing.</p>
      <button class="build-choose" data-mkt-open-central>Abrir Central de Marketing</button>` : ''}
      ${['limpeza-manutencao', 'seguranca'].includes(dept.id) ? `<p class="panel-note">A equipe deste departamento trabalha por área no painel de Qualidade: distribua limpeza, técnicos e seguranças entre praça, setores, estacionamento e andares, resolva ocorrências e manutenções e compre câmeras/postos/central.</p>
      <button class="build-choose" data-quality-open>Abrir Qualidade operacional</button>` : ''}`;
  }

  function adminAutomationControls(report, dept) {
    const automation = dept.automation;
    const unlocked = report.automation.unlocked;
    const option = (value, current, label) =>
      `<option value="${value}" ${Number(value) === Number(current) ? 'selected' : ''}>${label}</option>`;
    return `<section class="admin-automation-card" data-admin-automation="${dept.id}">
      <div>
        <strong>${automation.enabled ? 'Automação ligada' : 'Automação desligada'}</strong>
        <small>${unlocked
          ? 'Contrata só equipe comum, dentro de vagas, meta e orçamento. Nunca contrata gestor nem compra melhoria.'
          : 'Libera no shopping nível 3, com a administração geral eficiente.'}</small>
      </div>
      <button class="staff-btn ${automation.enabled ? 'is-danger' : 'is-buy'}"
        data-admin-automation-toggle="${dept.id}" ${dept.activated && unlocked ? '' : 'disabled'}>
        ${automation.enabled ? 'Desligar' : 'Ligar automação'}
      </button>
      <label>Meta de eficiência
        <select data-admin-auto-setting="${dept.id}:targetEfficiency" ${dept.activated ? '' : 'disabled'}>
          ${[70, 80, 90].map((v) => option(v, automation.targetEfficiency, `${v}/100`)).join('')}
        </select>
      </label>
      <label>Orçamento por ciclo
        <select data-admin-auto-setting="${dept.id}:budget" ${dept.activated ? '' : 'disabled'}>
          ${[0, 1000, 3000, 6000, 12000, 25000].map((v) => option(v, automation.budget, formatMoney(v))).join('')}
        </select>
      </label>
      <label>Máx. contratações/ciclo
        <select data-admin-auto-setting="${dept.id}:maxHires" ${dept.activated ? '' : 'disabled'}>
          ${[0, 1, 2, 3, 5].map((v) => option(v, automation.maxHires, String(v))).join('')}
        </select>
      </label>
    </section>`;
  }

  function adminManagersHtml(report) {
    const filters = [
      { id: 'todos', label: 'Todos' },
      ...report.departments.map((d) => ({ id: d.id, label: d.shortName })),
    ];
    const candidates = report.managerMarket.filter((candidate) =>
      adminManagerDepartmentId === 'todos'
      || candidate.departmentId === adminManagerDepartmentId);
    return `
      <p class="panel-note">Gestores especializados do shopping inteiro, diferentes dos gerentes de loja. Compare liderança, especialidade, organização, salário e bônus antes de contratar ou substituir.</p>
      <div class="build-tabs admin-manager-filters" role="tablist" aria-label="Departamento do gestor">
        ${filters.map((filter) => `<button role="tab" data-admin-manager-filter="${filter.id}"
          class="${adminManagerDepartmentId === filter.id ? 'is-selected' : ''}">${filter.label}</button>`).join('')}
      </div>
      <div class="manager-grid">${candidates.map((candidate) => adminManagerCard(candidate, report)).join('')}</div>`;
  }

  function adminAutomationHtml(report) {
    const auto = report.automation;
    return `
      <section class="admin-hero is-automation">
        <span class="admin-dept-icon is-large">${ICONS.automation}</span>
        <div class="admin-hero-main">
          <strong>${auto.unlocked ? 'Automação administrativa liberada' : 'Automação em preparo'}</strong>
          <small>${auto.unlocked
            ? 'Revisa os departamentos a cada minuto com o jogo aberto e contrata dentro dos limites que você definir.'
            : 'Libera no shopping nível 3, com a administração geral eficiente.'}</small>
          <div class="admin-hero-numbers">
            <span>Manutenção preventiva <b>${auto.preventiveMaintenanceUnlocked ? 'liberada' : 'bloqueada'}</b></span>
            <span>Distribuição inteligente <b>${auto.distributionUnlocked ? 'liberada' : 'bloqueada'}</b></span>
            <span>Contratações automáticas <b>${report.stats.automationHires}</b></span>
          </div>
        </div>
        <button class="staff-btn is-buy" data-admin-run-automation ${auto.unlocked ? '' : 'disabled'}>
          Revisar agora
        </button>
      </section>
      ${auto.returnSummary ? `<p class="admin-calm">${auto.returnSummary.message}</p>` : ''}
      ${auto.lastSummary ? `<p class="panel-note">Último ciclo: ${auto.lastSummary.message}</p>` : ''}
      <h3 class="finance-title">Problemas pendentes (${report.problems.length})</h3>
      ${adminProblemCards(report)}
      <h3 class="finance-title">Limites por departamento</h3>
      <div class="admin-automation-list">
        ${report.departments.filter((d) => d.activated).map((dept) => `
          <article>
            <button class="admin-automation-dept" data-admin-open-dept="${dept.id}">
              <span class="admin-dept-icon" style="--dept-color:${dept.color};--dept-accent:${dept.accent}">${ICONS[dept.icon] ?? ICONS.admin}</span>
              <span><strong>${dept.name}</strong><small>Eficiência ${Math.round(dept.efficiency)}/100 · ${dept.headcount}/${dept.vacancy} vagas</small></span>
            </button>
            ${adminAutomationControls(report, dept)}
          </article>`).join('')}
      </div>
      <p class="panel-note">Você continua no controle: a automação nunca passa do orçamento, nunca contrata gestor, nunca compra melhoria grande e não age com o jogo fechado além dos ganhos offline já calculados.</p>`;
  }

  // ── Central de Marketing (Etapa 16) ─────────────────────────────────────
  // Dentro do painel administrativo: campanhas, promoções, eventos
  // promocionais, público-alvo, relatórios de retorno e espaços
  // publicitários. A HUD só renderiza o relatório pronto (main.js +
  // marketing.js + economia real).
  let marketingSection = 'visao';
  let marketingSegmentId = 'geral';

  const mktMinutes = (ms) => `${Math.max(0, Math.ceil(ms / 60000))} min`;
  const mktStatusLabel = (item) => {
    switch (item.status) {
      case 'ativa': return 'no ar';
      case 'bloqueada': return `Exige ${item.gaps.join(', ')}`;
      case 'resfriamento': return `Resfriamento: ${mktMinutes(item.cooldownRemainingMs)}`;
      case 'limite': return 'Limite de ações simultâneas atingido';
      case 'outro-ativo': return 'Outro evento promocional ativo';
      case 'sem-saldo': return 'Saldo insuficiente';
      default: return '';
    }
  };
  const mktEstimateLine = (estimate) => estimate && estimate.extraRevenue > 0
    ? `<small class="staff-projection">Estimativa honesta: +${Math.round(estimate.extraVisitors).toLocaleString('pt-BR')} visitantes e receita adicional de ${formatMoney(estimate.extraRevenueLow)} a ${formatMoney(estimate.extraRevenueHigh)} no período (resultado estimado ${estimate.estimatedResult >= 0 ? '+' : '−'}${formatMoney(Math.abs(estimate.estimatedResult))}${estimate.costPerVisitor ? ` · custo por visitante ${formatMoney(estimate.costPerVisitor)}` : ''}). Capacidade e filas podem segurar parte do fluxo.</small>`
    : '<small class="staff-projection">Sem linha de base suficiente para estimar retorno agora.</small>';

  function marketingActiveHtml(mkt) {
    if (!mkt.active.length && !mkt.pendingOpenings.length) {
      return '<p class="admin-calm">Nenhuma ação de marketing no ar. Contrate uma campanha para atrair visitantes.</p>';
    }
    const active = mkt.active.map((item) => `
      <article class="admin-problem" data-mkt-active="${item.def.id}" style="--dept-color:${item.def.color};--dept-accent:#fff3df">
        <span class="admin-dept-icon">${ICONS[item.def.icon] ?? ICONS.megaphone}</span>
        <div>
          <strong>${item.def.name}</strong>
          <small>${item.kind}${item.segment ? ` · público: ${item.segment.name}` : ''} · termina em ${mktMinutes(item.remainingMs)} · força ${Math.round(item.strength * 100)}%</small>
          <small>Até agora: +${Math.round(item.accrued.extraVisitors).toLocaleString('pt-BR')} visitantes · receita adicional ${formatMoney(item.accrued.extraRevenue)} · resultado parcial ${item.resultSoFar >= 0 ? '+' : '−'}${formatMoney(Math.abs(item.resultSoFar))}</small>
          ${item.progress ? `<small>Objetivo: ${Math.round(item.progress.progress).toLocaleString('pt-BR')}/${item.progress.target.toLocaleString('pt-BR')} ${item.progress.label} (${Math.round(item.progress.percent)}%)${item.progress.rewardClaimed ? ' · recompensa paga' : ''}</small>` : ''}
        </div>
      </article>`).join('');
    const openings = mkt.pendingOpenings.map((opening) => `
      <article class="admin-problem" data-mkt-opening="${opening.key}">
        <span class="admin-dept-icon">${ICONS.spark}</span>
        <div>
          <strong>Inauguração possível: ${opening.label}</strong>
          <small>Organize em até ${mktMinutes(opening.remainingMs)}: visitantes extras, popularidade temporária, balões na entrada e +40 XP. Uma vez por construção, sem obrigação.</small>
        </div>
        <div class="admin-problem-actions">
          <button class="staff-btn is-buy" data-mkt-start-opening="${opening.key}"
            ${mkt.money < opening.cost ? 'disabled' : ''}>
            Organizar inauguração · ${formatMoney(opening.cost)}
          </button>
        </div>
      </article>`).join('');
    return `<div class="admin-problem-list">${active}${openings}</div>`;
  }

  function marketingCampaignsHtml(mkt) {
    const fronts = [
      { id: 'local', label: 'Publicidade local' },
      { id: 'digital', label: 'Publicidade digital' },
      { id: 'grande-alcance', label: 'Grande alcance' },
    ];
    const segment = mkt.segments.find((s) => s.segment.id === marketingSegmentId)
      ?? mkt.segments[0];
    return `
      <p class="panel-note">Mire um público-alvo: a campanha rende mais quando o shopping tem estabelecimentos da preferência dele. Segmento atual: <b>${segment.segment.name}</b> (afinidade ${segment.score}/100 · rendimento ${Math.round(segment.factor * 100)}%). Troque na aba Público-alvo.</p>
      ${fronts.map((front) => `
        <h3 class="finance-title">${front.label}</h3>
        <div class="manager-grid">${mkt.campaigns
          .filter((c) => c.def.front === front.id)
          .map((item) => `
          <article class="manager-card" data-mkt-campaign="${item.def.id}"
            style="--dept-color:${item.def.color};--dept-accent:#fff3df">
            <div class="manager-card-head">
              <span class="admin-dept-icon is-large">${ICONS[item.def.icon] ?? ICONS.megaphone}</span>
              <div>
                <strong>${item.def.name}</strong>
                <small>${item.def.durationMinutes} min · alcance ~${item.def.reach.toLocaleString('pt-BR')} pessoas</small>
                <small class="manager-specialty">Fluxo potencial +${Math.round(item.def.trafficBonus * 100)}% · popularidade +${item.def.popularityBonus}${item.def.basic ? ' · pode rodar sem departamento' : ''}</small>
              </div>
              ${item.status === 'ativa' ? '<span class="panel-badge panel-badge-open">no ar</span>' : ''}
            </div>
            <p>${item.def.description}</p>
            ${mktEstimateLine(item.estimate)}
            ${mktStatusLabel(item) && item.status !== 'ativa'
              ? `<small class="build-requirement">${mktStatusLabel(item)}</small>` : ''}
            <button class="build-choose candidate-hire" data-mkt-start-campaign="${item.def.id}"
              ${item.status === 'disponivel' ? '' : 'disabled'}>
              Contratar · ${formatMoney(item.def.cost)}
            </button>
          </article>`).join('')}</div>`).join('')}
      <p class="panel-note">Limite de ${mkt.maxCampaigns} campanha(s) simultânea(s), sem duplicar a mesma, com decaimento e tetos combinados. O fluxo extra continua limitado por capacidade, filas, estacionamento e circulação.</p>`;
  }

  function marketingPromotionsHtml(mkt) {
    return `
      <p class="panel-note">Promoções influenciam o interesse na categoria correspondente. O desconto é pequeno e o fator de vendas já é o resultado líquido — sem fazer o shopping perder dinheiro por padrão. Coexistem com eventos de entretenimento dentro dos tetos combinados.</p>
      <div class="manager-grid">${mkt.promotions.map((item) => `
        <article class="manager-card" data-mkt-promotion="${item.def.id}"
          style="--dept-color:${item.def.color};--dept-accent:#fff3df">
          <div class="manager-card-head">
            <span class="admin-dept-icon is-large">${ICONS[item.def.icon] ?? ICONS.money}</span>
            <div>
              <strong>${item.def.name}</strong>
              <small>${item.def.durationMinutes} min · fluxo +${Math.round(item.def.trafficBonus * 100)}%</small>
              <small class="manager-specialty">Vendas da frente +${Math.round((item.def.salesBonus.factor - 1) * 100)}% · popularidade +${item.def.popularityBonus}</small>
            </div>
            ${item.status === 'ativa' ? '<span class="panel-badge panel-badge-open">ativa</span>' : ''}
          </div>
          <p>${item.def.description}</p>
          ${mktEstimateLine(item.estimate)}
          ${mktStatusLabel(item) && item.status !== 'ativa'
            ? `<small class="build-requirement">${mktStatusLabel(item)}</small>` : ''}
          <button class="build-choose candidate-hire" data-mkt-start-promotion="${item.def.id}"
            ${item.status === 'disponivel' ? '' : 'disabled'}>
            Iniciar promoção · ${formatMoney(item.def.cost)}
          </button>
        </article>`).join('')}</div>`;
  }

  function marketingEventsHtml(mkt) {
    return `
      <p class="panel-note">Eventos promocionais temporários com identidade própria, objetivo e recompensa — você inicia quando estiver elegível, sem calendário obrigatório.</p>
      <div class="manager-grid">${mkt.promoEvents.map((item) => `
        <article class="manager-card" data-mkt-event="${item.def.id}"
          style="--dept-color:${item.def.color};--dept-accent:#fff3df">
          <div class="manager-card-head">
            <span class="admin-dept-icon is-large">${ICONS[item.def.icon] ?? ICONS.spark}</span>
            <div>
              <strong>${item.def.name}</strong>
              <small>${item.def.durationMinutes} min · fluxo +${Math.round(item.def.trafficBonus * 100)}% · popularidade +${item.def.popularityBonus}</small>
              <small class="manager-specialty">Objetivo: ${item.target.toLocaleString('pt-BR')} ${item.def.objective.label} · recompensa ${formatMoney(item.def.reward.money)} + ${item.def.reward.xp} XP</small>
            </div>
            ${item.status === 'ativa' ? '<span class="panel-badge panel-badge-open">acontecendo</span>' : ''}
          </div>
          <p>${item.def.description}</p>
          ${mktEstimateLine(item.estimate)}
          ${mktStatusLabel(item) && item.status !== 'ativa'
            ? `<small class="build-requirement">${mktStatusLabel(item)}</small>` : ''}
          <button class="build-choose candidate-hire" data-mkt-start-event="${item.def.id}"
            ${item.status === 'disponivel' ? '' : 'disabled'}>
            Iniciar evento · ${formatMoney(item.def.cost)}
          </button>
        </article>`).join('')}</div>`;
  }

  function marketingAudienceHtml(mkt) {
    return `
      <p class="panel-note">Cada segmento responde diferente: a afinidade depende dos estabelecimentos que seu shopping realmente tem. Escolha o público-alvo das próximas campanhas.</p>
      <div class="manager-grid">${mkt.segments.map((item) => `
        <article class="manager-card ${marketingSegmentId === item.segment.id ? 'is-current' : ''}"
          data-mkt-segment-card="${item.segment.id}"
          style="--dept-color:${item.segment.color};--dept-accent:#fff3df">
          <div class="manager-card-head">
            <span class="admin-dept-icon is-large">${ICONS[item.segment.icon] ?? ICONS.visitors}</span>
            <div>
              <strong>${item.segment.name}</strong>
              <small>Afinidade ${item.score}/100 · ${item.matching}/${item.total} estabelecimentos combinam</small>
              <small class="manager-specialty">Rendimento da campanha mirando este público: ${Math.round(item.factor * 100)}%</small>
            </div>
            ${marketingSegmentId === item.segment.id ? '<span class="panel-badge panel-badge-open">alvo atual</span>' : ''}
          </div>
          <p>${item.segment.description}</p>
          <span class="admin-bar" aria-hidden="true"><i class="${item.score >= 60 ? 'is-healthy' : item.score >= 35 ? 'is-tight' : 'is-overloaded'}" style="width:${item.score}%"></i></span>
          <button class="build-choose candidate-hire" data-mkt-segment="${item.segment.id}"
            ${marketingSegmentId === item.segment.id ? 'disabled' : ''}>
            Mirar este público
          </button>
        </article>`).join('')}</div>`;
  }

  function marketingReportHtml(mkt) {
    const t = mkt.historyTotals;
    const rows = mkt.history.map((h) => `
      <article class="admin-role-row" data-mkt-history="${h.id}">
        <span class="admin-role-count" style="color:${h.result >= 0 ? '#2e7d4f' : '#c0453a'}">${h.result >= 0 ? '+' : '−'}</span>
        <div>
          <strong>${h.name}</strong>
          <small>${{ campanha: 'Campanha', promocao: 'Promoção', evento: 'Evento promocional', abertura: 'Inauguração' }[h.kind] ?? h.kind}${h.segmentId ? ` · público ${h.segmentId}` : ''} · investimento ${formatMoney(h.cost)} · estimativa ${formatMoney(h.estimateExtraRevenue)}</small>
          <small>Resultado real atribuído: +${Math.round(h.extraVisitors).toLocaleString('pt-BR')} visitantes · receita adicional ${formatMoney(h.extraRevenue)} · resultado ${h.result >= 0 ? '+' : '−'}${formatMoney(Math.abs(h.result))}${h.rewardMoney ? ` (inclui recompensa ${formatMoney(h.rewardMoney)})` : ''}${h.objectiveComplete === false ? ' · objetivo não cumprido' : ''}</small>
        </div>
      </article>`).join('');
    return `
      <div class="store-stats finance-summary admin-detail-stats">
        <div><small>Investido (histórico)</small><strong>${formatMoney(t.invested)}</strong></div>
        <div><small>Visitantes adicionais</small><strong>${t.extraVisitors.toLocaleString('pt-BR')}</strong></div>
        <div><small>Receita adicional</small><strong>${formatMoney(t.extraRevenue)}</strong></div>
        <div><small>Resultado financeiro</small><strong>${t.result >= 0 ? '+' : '−'}${formatMoney(Math.abs(t.result))}</strong></div>
        <div><small>Custo por visitante</small><strong>${t.costPerVisitor ? formatMoney(t.costPerVisitor) : '—'}</strong></div>
        <div><small>Campanhas concluídas</small><strong>${mkt.stats.campaignsCompleted}</strong></div>
      </div>
      <p class="panel-note">O retorno é medido na economia real: durante cada ação, o jogo compara o shopping com e sem marketing (mesmo cálculo) e atribui visitantes e receita adicionais. Estimativa antes, resultado depois — sem número fictício.</p>
      <h3 class="finance-title">Histórico de campanhas e ações</h3>
      ${rows ? `<div class="admin-role-list">${rows}</div>`
        : '<p class="admin-calm">Nenhuma ação concluída ainda. O relatório aparece aqui quando a primeira campanha terminar.</p>'}`;
  }

  function marketingSpacesHtml(mkt) {
    return `
      <p class="panel-note">Materiais físicos no mapa — poucos e bem posicionados, sem bloquear lojas nem circulação. Ampliam o alcance das campanhas (hoje +${Math.round(mkt.spaces.bonus * 100)}%, teto +25%) e exibem a arte da campanha ativa.</p>
      <div class="manager-grid">${mkt.adSpaces.map((item) => `
        <article class="manager-card" data-mkt-space="${item.def.id}">
          <div class="manager-card-head">
            <span class="admin-dept-icon is-large">${ICONS[item.def.icon] ?? ICONS.megaphone}</span>
            <div>
              <strong>${item.def.name} <small>Nv. ${item.level}/${item.maxLevel}</small></strong>
              <small>Alcance +${item.reachBonusPercent}% neste nível</small>
            </div>
            ${item.level ? '<span class="panel-badge panel-badge-open">no mapa</span>' : ''}
          </div>
          <p>${item.def.description}</p>
          ${item.gaps.length ? `<small class="build-requirement">Exige ${item.gaps.join(', ')}</small>` : ''}
          ${item.nextCost === null
            ? '<span class="staff-max">Nível máximo</span>'
            : `<button class="build-choose candidate-hire" data-mkt-buy-space="${item.def.id}"
                ${!item.gaps.length && mkt.money >= item.nextCost ? '' : 'disabled'}>
                ${item.level ? 'Melhorar' : 'Instalar'} · ${formatMoney(item.nextCost)}
              </button>`}
        </article>`).join('')}</div>`;
  }

  function marketingHtml(report) {
    const mkt = report.marketing;
    if (!mkt) return '<p class="admin-calm">Central de marketing indisponível.</p>';
    const sections = [
      { id: 'visao', label: 'Visão geral' },
      { id: 'campanhas', label: 'Campanhas' },
      { id: 'promocoes', label: 'Promoções' },
      { id: 'eventos', label: 'Eventos' },
      { id: 'publico', label: 'Público-alvo' },
      { id: 'relatorios', label: 'Relatórios' },
      { id: 'espacos', label: 'Espaços' },
    ];
    let body = '';
    if (marketingSection === 'campanhas') body = marketingCampaignsHtml(mkt);
    else if (marketingSection === 'promocoes') body = marketingPromotionsHtml(mkt);
    else if (marketingSection === 'eventos') body = marketingEventsHtml(mkt);
    else if (marketingSection === 'publico') body = marketingAudienceHtml(mkt);
    else if (marketingSection === 'relatorios') body = marketingReportHtml(mkt);
    else if (marketingSection === 'espacos') body = marketingSpacesHtml(mkt);
    else {
      body = `
        <section class="admin-hero is-marketing">
          <span class="admin-dept-icon is-large">${ICONS.megaphone}</span>
          <div class="admin-hero-main">
            <strong>Central de Marketing</strong>
            <small>${mkt.departmentActive
              ? `Departamento ativo · equipe de ${mkt.team.headcount} · eficiência de campanha ${Math.round(mkt.team.factor * 100)}%`
              : 'Sem departamento de Marketing: só campanhas básicas, com eficiência de 65%. Desbloqueie em Funcionários → Administração.'}</small>
            <div class="admin-hero-numbers">
              <span>Popularidade <b>${mkt.popularity ? `${Math.round(mkt.popularity.score)}/100` : '—'}</b></span>
              <span>Visitantes <b>${mkt.trafficPerMin.toLocaleString('pt-BR')}/min</b></span>
              <span>Alcance ativo <b>${mkt.effects.reach.toLocaleString('pt-BR')}</b></span>
              <span>Fluxo de marketing <b>+${mkt.effects.trafficBonusPercent}%</b></span>
              <span>Investido <b>${formatMoney(mkt.stats.totalInvested)}</b></span>
              <span>Retorno histórico <b>${mkt.historyTotals.result >= 0 ? '+' : '−'}${formatMoney(Math.abs(mkt.historyTotals.result))}</b></span>
            </div>
          </div>
        </section>
        <h3 class="finance-title">Ações no ar e inaugurações</h3>
        ${marketingActiveHtml(mkt)}
        <p class="panel-note">Marketing atrai visitantes, mas não ignora capacidade de atendimento, filas, estacionamento nem circulação — e todo bônus é temporário, com decaimento e teto.</p>`;
    }
    return `
      <div class="build-tabs admin-manager-filters marketing-sections" role="tablist" aria-label="Central de marketing">
        ${sections.map((section) => `<button role="tab" data-mkt-section="${section.id}"
          class="${marketingSection === section.id ? 'is-selected' : ''}">${section.label}</button>`).join('')}
      </div>
      ${body}`;
  }

  // ── Qualidade operacional (Etapa 17) ─────────────────────────────────────
  // Limpeza, segurança e conservação por área, com distribuição de equipes,
  // ocorrências, manutenções, infraestrutura de segurança e automação.
  // Contratar/demitir continua nos departamentos (Etapa 15); aqui só se
  // distribui quem já foi contratado, sem salário duplicado.
  function qualityBar(value) {
    const tone = value >= 80 ? 'is-excellent' : value >= 62 ? 'is-healthy'
      : value >= 45 ? 'is-tight' : 'is-critical';
    return `<span class="admin-bar"><i class="${tone}" style="width:${Math.max(0, Math.min(100, value))}%"></i></span>`;
  }

  function qualityHtml(report) {
    const quality = report.quality;
    if (!quality) return '<p class="panel-note">Qualidade operacional indisponível.</p>';
    const totals = quality.totals;
    const deptEfficiency = (id) => {
      const dept = report.byId?.[id];
      return dept?.activated ? `${Math.round(dept.efficiency)}/100` : 'bloqueado';
    };
    const assignControl = (area, functionId, label, icon) => {
      const people = quality.people.filter(
        (person) => person.functionId === functionId && person.areaId === area.id,
      ).length;
      const elsewhere = quality.people.filter(
        (person) => person.functionId === functionId && person.areaId !== area.id,
      ).length;
      return `<span class="quality-assign">
        <small>${ICONS[icon] ?? ''} ${label}</small>
        <button class="staff-btn is-ghost" data-quality-assign="${functionId}:${area.id}:-1"
          ${people ? '' : 'disabled'} aria-label="Retirar ${label} de ${area.name}">−</button>
        <strong>${people}</strong>
        <button class="staff-btn is-buy" data-quality-assign="${functionId}:${area.id}:1"
          ${elsewhere ? '' : 'disabled'} aria-label="Mover ${label} para ${area.name}">+</button>
      </span>`;
    };
    const areaCards = quality.areas.map((area) => `
      <article class="quality-area-card" data-quality-area="${area.id}">
        <div class="quality-area-head">
          <strong>${area.name}</strong>
          <span class="panel-badge ${area.quality >= 62 ? 'panel-badge-open' : ''}">${area.status} · ${Math.round(area.quality)}/100</span>
        </div>
        <small>${area.stores} estabelecimento(s)${area.attractions ? ` · ${area.attractions} atração(ões)` : ''} · fluxo estimado ${area.trafficPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min${area.occurrences ? ` · ${area.occurrences} ocorrência(s)` : ''}</small>
        <div class="quality-meters">
          <span><small>Limpeza ${Math.round(area.cleanliness)}/100</small>${qualityBar(area.cleanliness)}</span>
          <span><small>Segurança ${Math.round(area.coverage)}/100</small>${qualityBar(area.coverage)}</span>
          <span><small>Conservação ${Math.round(area.conservation)}/100</small>${qualityBar(area.conservation)}</span>
        </div>
        <small>Capacidade alocada × necessidade — limpeza ${area.allocated.limpeza.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/${area.cleaningNeed.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} · manutenção ${area.allocated.manutencao.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/${area.maintenanceNeed.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} · segurança ${area.allocated.seguranca.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/${area.securityNeed.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</small>
        <div class="quality-assign-row">
          ${assignControl(area, 'limpeza', 'Limpeza', 'clean')}
          ${assignControl(area, 'manutencao', 'Técnicos', 'wrench')}
          ${assignControl(area, 'seguranca', 'Segurança', 'shield')}
        </div>
      </article>`).join('');
    const peopleRows = quality.people.map((person) => `
      <article class="quality-person" data-quality-person="${person.id}">
        <div>
          <strong>${person.name}</strong>
          <small>${person.roleLabel} · ${person.experienceLabel} (Nv. ${person.level}/5) · produtividade ${Math.round(person.productivity * 100)}%</small>
          <small>Salário ${formatMoneyPerMin(person.salaryPerMin)} (pago pelo departamento, uma vez só)</small>
        </div>
        <label>Área
          <select data-quality-person-area="${person.id}">
            ${quality.areas.map((area) => `<option value="${area.id}" ${area.id === person.areaId ? 'selected' : ''}>${area.name}</option>`).join('')}
          </select>
        </label>
      </article>`).join('');
    const occurrenceCards = quality.occurrences.length ? quality.occurrences.map((occ) => `
      <article class="admin-problem" data-quality-occurrence="${occ.id}">
        <span class="admin-problem-icon">${ICONS.alert ?? ICONS.shield}</span>
        <div>
          <strong>${occ.title} · gravidade ${occ.severity}/3</strong>
          <small>${occ.areaName} · ${occ.description}</small>
          <small><b>Solução:</b> ${occ.solution}</small>
        </div>
        <button class="staff-btn is-buy" data-quality-resolve="${occ.id}"
          ${report.money >= occ.resolveCost ? '' : 'disabled'}>
          Resolver${occ.resolveCost ? ` · ${formatMoney(occ.resolveCost)}` : ' · sem custo'}
        </button>
      </article>`).join('')
      : '<p class="admin-calm">Nenhuma ocorrência ativa. Cobertura, limpeza e conservação boas reduzem a chance de incidentes.</p>';
    const maintenanceCards = quality.pendingMaintenances.length
      ? quality.pendingMaintenances.map((structure) => `
      <article class="admin-problem" data-quality-maintenance="${structure.id}">
        <span class="admin-problem-icon">${ICONS.wrench}</span>
        <div>
          <strong>${structure.name} · conservação ${Math.round(structure.conservation)}/100${structure.critical ? ' (crítica)' : ''}</strong>
          <small>${structure.areaName} · ${structure.effectText}</small>
        </div>
        <button class="staff-btn is-buy" data-quality-maintain="${structure.id}"
          ${report.money >= structure.maintenanceCost ? '' : 'disabled'}>
          Manutenção · ${formatMoney(structure.maintenanceCost)}
        </button>
      </article>`).join('')
      : '<p class="admin-calm">Nenhuma manutenção pendente: todas as estruturas acima do limiar.</p>';
    const structureRows = quality.structures.map((structure) => `
      <div class="quality-structure" data-quality-structure="${structure.id}">
        <span><strong>${structure.name}</strong><small>${structure.areaName} · ${structure.status}</small></span>
        <span class="quality-structure-bar"><small>${Math.round(structure.conservation)}/100</small>${qualityBar(structure.conservation)}</span>
        <button class="staff-btn is-ghost" data-quality-maintain="${structure.id}"
          ${report.money >= structure.maintenanceCost && structure.conservation < 94 ? '' : 'disabled'}>
          ${formatMoney(structure.maintenanceCost)}
        </button>
      </div>`).join('');
    const infraCards = quality.securityInfra.map((infra) => `
      <article class="admin-upgrade-row" data-quality-infra="${infra.id}">
        <span class="admin-upgrade-level">${infra.level}<small>/3</small></span>
        <div>
          <strong>${infra.name}</strong>
          <small>${infra.description}</small>
          <small>+${infra.coveragePerLevel} de cobertura por nível (com teto) · operação ${formatMoneyPerMin(infra.operatingPerLevel)} por nível · aparece no mapa</small>
        </div>
        ${infra.nextCost === null
          ? '<span class="staff-max">Nível máximo</span>'
          : `<button class="staff-btn is-buy" data-quality-buy-infra="${infra.id}"
              ${infra.canAfford ? '' : 'disabled'}>Comprar · ${formatMoney(infra.nextCost)}</button>`}
      </article>`).join('');
    const automation = quality.automation;
    const autoToggle = (field, label, note, unlocked) => `
      <div class="quality-auto-row">
        <div><strong>${label}</strong><small>${note}</small></div>
        <button class="staff-btn ${automation[field] ? 'is-danger' : 'is-buy'}"
          data-quality-auto-toggle="${field}" ${unlocked ? '' : 'disabled'}>
          ${automation[field] ? 'Desligar' : 'Ligar'}
        </button>
      </div>`;
    return `
      <p class="panel-note">Qualidade operacional por área (praça, setores, estacionamento e andares). Limpeza acumula com o fluxo e a equipe alocada recupera; segurança depende de equipe, câmeras/postos e tamanho; conservação cai com o uso e técnicos restauram. Contratar e demitir continua nos departamentos — aqui você distribui a equipe, sem salário duplicado.</p>
      <div class="store-stats finance-summary admin-detail-stats">
        <div><small>Qualidade geral</small><strong>${Math.round(totals.quality)}/100</strong></div>
        <div><small>Limpeza geral</small><strong>${Math.round(totals.cleanliness)}/100</strong></div>
        <div><small>Segurança geral</small><strong>${Math.round(totals.coverage)}/100</strong></div>
        <div><small>Conservação</small><strong>${Math.round(totals.conservation)}/100</strong></div>
        <div><small>Equipe operacional</small><strong>${totals.people} pessoa(s)</strong></div>
        <div><small>Ocorrências</small><strong>${totals.occurrences} ativa(s)</strong></div>
        <div><small>Manutenções</small><strong>${totals.pendingMaintenances} pendente(s)</strong></div>
        <div class="is-expense-cell"><small>Operação da segurança</small><strong>${formatMoneyPerMin(totals.operatingPerMin)}</strong></div>
      </div>
      <div class="admin-indicators">
        <span><small>Eficiência segurança</small><strong>${deptEfficiency('seguranca')}</strong></span>
        <span><small>Eficiência limpeza/manutenção</small><strong>${deptEfficiency('limpeza-manutencao')}</strong></span>
        <span><small>Problemas de departamento</small><strong>${report.problems.length}</strong></span>
        <span><small>Investido em qualidade</small><strong>${formatMoney(totals.qualitySpent)}</strong></span>
      </div>
      <p class="panel-note">Efeitos com teto: limpeza ±5, segurança ±2,5 e conservação ±3 pontos de satisfação (total da qualidade até ±9); segurança até ±2,5 de reputação; fluxo entre −3% e +2%. Um problema isolado não derruba o shopping inteiro.</p>
      <h3 class="finance-title">Áreas de cobertura e distribuição de equipes</h3>
      <div class="quality-area-grid">${areaCards}</div>
      <h3 class="finance-title">Ocorrências ativas</h3>
      ${occurrenceCards}
      <h3 class="finance-title">Manutenções pendentes</h3>
      ${maintenanceCards}
      <h3 class="finance-title">Conservação das estruturas</h3>
      <div class="quality-structure-list">${structureRows}</div>
      <h3 class="finance-title">Infraestrutura de segurança</h3>
      <div class="admin-upgrade-list">${infraCards}</div>
      <h3 class="finance-title">Equipe operacional nomeada</h3>
      <p class="panel-note">Nome, função, salário, produtividade e experiência de cada funcionário de limpeza, manutenção e segurança. Supervisores apoiam limpeza e manutenção da área onde estão.</p>
      <div class="quality-people-list">${peopleRows || '<p class="admin-calm">Nenhum funcionário operacional contratado ainda.</p>'}</div>
      <h3 class="finance-title">Automação operacional</h3>
      <section class="admin-automation-card">
        ${autoToggle('autoDistribute', 'Redistribuir equipes', automation.unlocked
          ? 'Gestores movem equipe para as áreas com maior déficit.'
          : 'Libera com a automação administrativa (shopping nível 3).', automation.unlocked)}
        ${autoToggle('autoResolve', 'Resolver ocorrências leves', automation.autoResolveUnlocked
          ? 'Equipe/gestor resolve sozinho após um tempo, dentro do orçamento.'
          : 'Libera com gestor de segurança/limpeza ou central de monitoramento.', automation.autoResolveUnlocked)}
        ${autoToggle('preventive', 'Manutenção preventiva automática', automation.preventiveUnlocked
          ? 'Técnicos fazem a preventiva pendente com 20% de desconto, dentro do orçamento.'
          : 'Libera com a melhoria de manutenção preventiva ou shopping nível 5.', automation.preventiveUnlocked)}
        <label>Orçamento operacional por ciclo
          <select data-quality-auto-budget>
            ${[0, 1000, 3000, 6000, 12000, 25000, 50000].map((v) => `<option value="${v}" ${v === automation.budgetPerCycle ? 'selected' : ''}>${formatMoney(v)}</option>`).join('')}
          </select>
        </label>
        ${automation.lastSummary ? `<small>Última automação: ${automation.lastSummary.message}</small>` : ''}
      </section>`;
  }

  function administrationHtml(report) {
    const tabs = [
      { id: 'visao', label: 'Visão geral' },
      { id: 'departamentos', label: 'Departamentos' },
      { id: 'gestores', label: 'Gestores' },
      { id: 'automacao', label: `Automação${report.problems.length ? ` (${report.problems.length})` : ''}` },
      { id: 'marketing', label: 'Marketing' },
      {
        id: 'qualidade',
        label: `Qualidade${(report.quality?.totals.occurrences ?? 0)
          + (report.quality?.totals.pendingMaintenances ?? 0)
          ? ` (${(report.quality.totals.occurrences
            + report.quality.totals.pendingMaintenances)})` : ''}`,
      },
    ];
    const selected = adminDepartmentId ? report.byId[adminDepartmentId] : null;
    let body = '';
    if (selected) body = adminDetailHtml(report, selected);
    else if (adminTab === 'departamentos') {
      body = `<div class="admin-dept-grid">${report.departments.map(adminDepartmentCard).join('')}</div>
        <p class="panel-note">Toque num departamento para contratar equipe e gestor, comprar melhorias e configurar automação.</p>`;
    } else if (adminTab === 'gestores') body = adminManagersHtml(report);
    else if (adminTab === 'automacao') body = adminAutomationHtml(report);
    else if (adminTab === 'marketing') body = marketingHtml(report);
    else if (adminTab === 'qualidade') body = qualityHtml(report);
    else body = adminOverviewHtml(report);
    return `
      <div class="people-switch" role="tablist" aria-label="Equipes ou administração">
        <button role="tab" data-admin-open-staff aria-selected="false">${ICONS.funcionarios} Equipes das lojas</button>
        <button role="tab" class="is-selected" aria-selected="true">${ICONS.admin} Administração do shopping</button>
      </div>
      <div class="panel-head">
        <span class="panel-icon">${ICONS.admin}</span>
        <div>
          <h2>Administração do shopping</h2>
          <small class="panel-subtitle">Departamentos, gestores, qualidade operacional e automação</small>
        </div>
        <span class="panel-badge ${report.problems.length ? '' : 'panel-badge-open'}">
          ${report.problems.length ? `${report.problems.length} problema(s)` : 'operação saudável'}
        </span>
      </div>
      <div class="mission-tabs admin-tabs" role="tablist" aria-label="Administração">
        ${tabs.map((tab) => `<button role="tab" data-admin-tab="${tab.id}"
          class="${adminTab === tab.id && !selected ? 'is-selected' : ''}"
          aria-selected="${adminTab === tab.id && !selected}">${tab.label}</button>`).join('')}
      </div>
      ${body}`;
  }

  function bindAdministrationActions() {
    panelBody.querySelector('[data-admin-open-staff]')?.addEventListener('click', () => {
      openStaffPanel();
    });
    panelBody.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        adminTab = btn.dataset.adminTab;
        adminDepartmentId = null;
        pendingAdminConfirm = null;
        renderAdministrationPanel({ preserveScroll: false });
      });
    });
    panelBody.querySelectorAll('[data-admin-open-dept]').forEach((btn) => {
      btn.addEventListener('click', () => {
        adminDepartmentId = btn.dataset.adminOpenDept;
        adminTab = 'departamentos';
        pendingAdminConfirm = null;
        renderAdministrationPanel({ preserveScroll: false });
      });
    });
    panelBody.querySelector('[data-admin-back]')?.addEventListener('click', () => {
      adminDepartmentId = null;
      pendingAdminConfirm = null;
      renderAdministrationPanel({ preserveScroll: false });
    });
    panelBody.querySelectorAll('[data-admin-manager-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        adminManagerDepartmentId = btn.dataset.adminManagerFilter;
        pendingAdminConfirm = null;
        renderAdministrationPanel({ preserveScroll: false });
      });
    });
    panelBody.querySelectorAll('[data-admin-hire-staff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [departmentId, roleId] = btn.dataset.adminHireStaff.split(':');
        callbacks.onHireDepartmentStaff?.(departmentId, roleId);
      });
    });
    panelBody.querySelectorAll('[data-admin-fire-staff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingAdminConfirm = `fire-staff:${btn.dataset.adminFireStaff}`;
        renderAdministrationPanel({ preserveScroll: true });
      });
    });
    panelBody.querySelectorAll('[data-admin-fire-staff-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [departmentId, roleId] = btn.dataset.adminFireStaffConfirm.split(':');
        pendingAdminConfirm = null;
        callbacks.onFireDepartmentStaff?.(departmentId, roleId);
      });
    });
    panelBody.querySelectorAll('[data-admin-hire-manager]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingAdminConfirm = `hire-manager:${btn.dataset.adminHireManager}`;
        renderAdministrationPanel({ preserveScroll: true });
      });
    });
    panelBody.querySelectorAll('[data-admin-hire-manager-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingAdminConfirm = null;
        callbacks.onHireDepartmentManager?.(btn.dataset.adminHireManagerConfirm);
      });
    });
    panelBody.querySelectorAll('[data-admin-upgrade-manager]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onUpgradeDepartmentManager?.(btn.dataset.adminUpgradeManager);
      });
    });
    panelBody.querySelectorAll('[data-admin-fire-manager]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingAdminConfirm = `fire-manager:${btn.dataset.adminFireManager}`;
        renderAdministrationPanel({ preserveScroll: true });
      });
    });
    panelBody.querySelectorAll('[data-admin-fire-manager-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingAdminConfirm = null;
        callbacks.onFireDepartmentManager?.(btn.dataset.adminFireManagerConfirm);
      });
    });
    panelBody.querySelectorAll('[data-admin-buy-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [departmentId, upgradeId] = btn.dataset.adminBuyUpgrade.split(':');
        callbacks.onBuyDepartmentUpgrade?.(departmentId, upgradeId);
      });
    });
    panelBody.querySelectorAll('[data-admin-resolve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onResolveAdministrationProblem?.(btn.dataset.adminResolve);
      });
    });
    panelBody.querySelectorAll('[data-admin-automation-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const departmentId = btn.dataset.adminAutomationToggle;
        const report = callbacks.getAdministrationReport?.({
          tab: adminTab, departmentId: adminDepartmentId, projections: false,
        });
        const dept = report?.byId?.[departmentId];
        callbacks.onSetDepartmentAutomation?.(departmentId, {
          enabled: !dept?.automation.enabled,
        });
      });
    });
    panelBody.querySelectorAll('[data-admin-auto-setting]').forEach((select) => {
      select.addEventListener('change', () => {
        const [departmentId, field] = select.dataset.adminAutoSetting.split(':');
        callbacks.onSetDepartmentAutomation?.(departmentId, {
          [field]: Number(select.value),
        });
      });
    });
    panelBody.querySelector('[data-admin-run-automation]')?.addEventListener('click', () => {
      callbacks.onRunAdministrationAutomation?.();
    });
    panelBody.querySelectorAll('[data-mkt-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        marketingSection = btn.dataset.mktSection;
        renderAdministrationPanel({ preserveScroll: false });
      });
    });
    panelBody.querySelector('[data-mkt-open-central]')?.addEventListener('click', () => {
      adminTab = 'marketing';
      adminDepartmentId = null;
      marketingSection = 'visao';
      renderAdministrationPanel({ preserveScroll: false });
    });
    panelBody.querySelectorAll('[data-mkt-segment]').forEach((btn) => {
      btn.addEventListener('click', () => {
        marketingSegmentId = btn.dataset.mktSegment;
        renderAdministrationPanel({ preserveScroll: true });
      });
    });
    panelBody.querySelectorAll('[data-mkt-start-campaign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onStartCampaign?.(btn.dataset.mktStartCampaign, marketingSegmentId);
      });
    });
    panelBody.querySelectorAll('[data-mkt-start-promotion]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onStartPromotion?.(btn.dataset.mktStartPromotion);
      });
    });
    panelBody.querySelectorAll('[data-mkt-start-event]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onStartPromoEvent?.(btn.dataset.mktStartEvent);
      });
    });
    panelBody.querySelectorAll('[data-mkt-start-opening]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onStartOpening?.(btn.dataset.mktStartOpening);
      });
    });
    panelBody.querySelectorAll('[data-mkt-buy-space]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onBuyAdSpace?.(btn.dataset.mktBuySpace);
      });
    });
    panelBody.querySelectorAll('[data-quality-assign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [functionId, areaId, delta] = btn.dataset.qualityAssign.split(':');
        callbacks.onAssignOperationStaff?.(functionId, areaId, Number(delta));
      });
    });
    panelBody.querySelectorAll('[data-quality-person-area]').forEach((select) => {
      select.addEventListener('change', () => {
        callbacks.onAssignOperationPerson?.(select.dataset.qualityPersonArea, select.value);
      });
    });
    panelBody.querySelectorAll('[data-quality-resolve]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onResolveOccurrence?.(btn.dataset.qualityResolve);
      });
    });
    panelBody.querySelectorAll('[data-quality-maintain]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onPerformMaintenance?.(btn.dataset.qualityMaintain);
      });
    });
    panelBody.querySelectorAll('[data-quality-buy-infra]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onBuySecurityInfra?.(btn.dataset.qualityBuyInfra);
      });
    });
    panelBody.querySelectorAll('[data-quality-auto-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const report = callbacks.getAdministrationReport?.({
          tab: adminTab, departmentId: adminDepartmentId, projections: false,
        });
        const field = btn.dataset.qualityAutoToggle;
        callbacks.onSetOperationsAutomation?.({
          [field]: !report?.quality?.automation?.[field],
        });
      });
    });
    panelBody.querySelector('[data-quality-auto-budget]')?.addEventListener('change', (event) => {
      callbacks.onSetOperationsAutomation?.({ budgetPerCycle: Number(event.target.value) });
    });
    panelBody.querySelector('[data-quality-open]')?.addEventListener('click', () => {
      adminTab = 'qualidade';
      adminDepartmentId = null;
      renderAdministrationPanel({ preserveScroll: false });
    });
    panelBody.querySelectorAll('[data-admin-cancel-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pendingAdminConfirm = null;
        renderAdministrationPanel({ preserveScroll: true });
      });
    });
  }

  function administrationSignature(report) {
    return [
      adminTab, adminDepartmentId, adminManagerDepartmentId, pendingAdminConfirm,
      // Balde de dinheiro proporcional: shopping rico fatura rápido e o
      // painel não pode re-renderizar a cada poucos segundos.
      Math.round(report.money / (report.money < 20000 ? 250
        : report.money < 100000 ? 1000 : 5000)),
      report.departments.map((d) => [
        d.id, d.activated ? 1 : 0, Math.round(d.efficiency), d.headcount,
        d.vacancy, d.manager?.id ?? '-', d.manager?.level ?? 0,
        d.upgradeLevelTotal, d.automation.enabled ? 1 : 0,
        d.automation.targetEfficiency, d.automation.budget, d.automation.maxHires,
      ].join(':')).join(','),
      report.problems.map((p) => p.id).join(','),
      report.automation.lastSummary?.at ?? 0,
      // Níveis em baldes de 5 pontos: o painel não re-renderiza a cada
      // ponto que evolui, para não desanexar botões no meio do clique.
      report.quality ? [
        Math.round(report.quality.totals.cleanliness / 5),
        Math.round(report.quality.totals.coverage / 5),
        Math.round(report.quality.totals.conservation / 5),
        report.quality.areas.map((a) => `${a.id}:${Math.round(a.cleanliness / 5)}:${Math.round(a.coverage / 5)}:${a.allocatedPeople}`).join(','),
        report.quality.occurrences.map((o) => o.id).join(','),
        report.quality.pendingMaintenances.map((s) => s.id).join(','),
        report.quality.securityInfra.map((s) => s.level).join(','),
        report.quality.people.map((person) => `${person.id}:${person.areaId}`).join(','),
        report.quality.automation.autoDistribute ? 1 : 0,
        report.quality.automation.autoResolve ? 1 : 0,
        report.quality.automation.preventive ? 1 : 0,
        report.quality.automation.budgetPerCycle,
      ].join(':') : '',
      marketingSection, marketingSegmentId,
      report.marketing
        ? [
          report.marketing.active.map((a) => `${a.def.id}:${Math.ceil(a.remainingMs / 60000)}`).join(','),
          report.marketing.pendingOpenings.map((o) => o.key).join(','),
          report.marketing.history.length,
          report.marketing.adSpaces.map((s) => s.level).join(','),
          Math.round(report.marketing.historyTotals.result / 100),
        ].join(':')
        : '',
    ].join('|');
  }

  function renderAdministrationPanel({ preserveScroll = false } = {}) {
    const report = callbacks.getAdministrationReport?.({
      tab: adminTab, departmentId: adminDepartmentId, projections: true,
    });
    if (!report) return;
    adminSignature = administrationSignature(report);
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-administration');
    showPanel('administracao', administrationHtml(report));
    setActiveButton('funcionarios');
    panel.scrollTop = scroll;
    bindAdministrationActions();
  }

  function openAdministrationPanel(options = {}) {
    closeBuildMenu({ notify: false });
    closeDecorMenu();
    if (options.tab) adminTab = options.tab;
    if (options.departmentId !== undefined) adminDepartmentId = options.departmentId;
    if (openPanelId === 'administracao' && !options.tab && !options.departmentId) {
      closePanel();
      return;
    }
    pendingAdminConfirm = null;
    renderAdministrationPanel({ preserveScroll: false });
  }

  function updateAdministrationPanel(force = false) {
    if (openPanelId !== 'administracao') return;
    if (!force && panelButtonHover) return;
    const report = callbacks.getAdministrationReport?.({
      tab: adminTab, departmentId: adminDepartmentId, projections: false,
    });
    if (!report) return;
    if (!force && administrationSignature(report) === adminSignature) return;
    renderAdministrationPanel({ preserveScroll: true });
  }

  function setAdministrationBadge(count) {
    const badge = root.querySelector('[data-admin-badge]');
    if (!badge) return;
    badge.hidden = !(count > 0);
    badge.textContent = count > 9 ? '9+' : String(count);
    const button = root.querySelector('[data-action="funcionarios"]');
    if (button) {
      button.setAttribute('aria-label', count > 0
        ? `Funcionários — ${count} problema(s) operacional(is) na administração`
        : 'Funcionários');
    }
  }


  // ── Melhorias e progressão (Prompt 06) ───────────────────────────────────
  // A HUD renderiza o relatório pronto (main.js + upgrades.js + economy.js
  // calculam custos, benefícios e projeções) e devolve intenções.
  const progressBar = (percent, label) => `
    <div class="progress-track" role="progressbar" aria-label="${label}"
      aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(percent * 100)}">
      <span class="progress-fill" style="width:${Math.round(Math.min(1, Math.max(0, percent)) * 100)}%"></span>
    </div>`;

  function upgradesSectionHtml(report) {
    const next = report.nextLevel;
    const levelBlock = next ? `
      <div class="upgrade-level-head">
        <div>
          <strong>Nível ${report.level} → ${next.level}</strong>
          <small>${report.profileLabel} · ênfase da categoria</small>
        </div>
        <span class="panel-badge panel-badge-open">${formatMoney(next.cost)}</span>
      </div>
      ${progressBar(next.affordPercent, 'Progresso até poder pagar a próxima melhoria')}
      <small class="upgrade-progress-label">${next.canAfford
        ? 'Saldo suficiente para melhorar agora'
        : `Faltam ${formatMoney(next.missing)} para a próxima melhoria (saldo ${formatMoney(report.money)} de ${formatMoney(next.cost)})`}</small>
      <ul class="panel-facts upgrade-benefits">
        ${next.benefits.map((b) => `<li>${b}</li>`).join('')}
        <li>Lucro líquido: ${formatMoneyPerMin(report.netPerMin)} → <strong>${formatMoneyPerMin(next.projectedNetPerMin)}</strong> (${deltaText(next.deltaPerMin)})</li>
        <li>Vendas: ${formatMoneyPerMin(report.salesPerMin)} → <strong>${formatMoneyPerMin(next.projectedSalesPerMin)}</strong></li>
        ${next.paybackMin ? `<li>Payback estimado: ~${next.paybackMin} min</li>` : ''}
        ${next.visualMilestone
          ? `<li><strong>Marco visual no nível ${next.level}:</strong> ${next.visualMilestone.label} — ${next.visualMilestone.description}</li>`
          : report.nextVisualMilestone
            ? `<li>Próximo marco visual: nível ${report.nextVisualMilestone.level} — ${report.nextVisualMilestone.label}</li>`
            : ''}
        <li>Vagas de equipe: ${report.headcount}/${report.maxStaff} agora → ${report.headcount}/${next.maxStaff} no nível ${next.level}</li>
      </ul>
      <button class="build-choose upgrade-buy" data-upgrade-level ${next.canAfford ? '' : 'disabled'}>
        ${next.canAfford ? `Melhorar para o nível ${next.level} · ${formatMoney(next.cost)}` : `Sem saldo · ${formatMoney(next.cost)}`}
      </button>`
    : `
      <div class="upgrade-level-head">
        <div>
          <strong>Nível ${report.level} — máximo</strong>
          <small>${report.profileLabel} · estrela luminosa no telhado</small>
        </div>
        <span class="panel-badge panel-badge-open">máximo</span>
      </div>`;
    const specialCards = report.specials.map((entry) => {
      const statusLabel = {
        comprada: 'Comprada ✓',
        bloqueada: `Bloqueada · loja nível ${entry.unlockLevel}`,
        'sem-saldo': 'Sem saldo',
        disponivel: `Comprar · ${formatMoney(entry.cost)}`,
      }[entry.status];
      return `
      <article class="candidate-card special-card is-${entry.status}" data-special="${entry.id}">
        <div class="candidate-head">
          <div class="staff-main">
            <strong>${entry.name}</strong>
            <small>Melhoria especial · desbloqueia no nível ${entry.unlockLevel}</small>
          </div>
          ${entry.status === 'bloqueada' ? `<span class="candidate-lock">${ICONS.lock}</span>` : ''}
          ${entry.status === 'comprada' ? `<span class="candidate-lock is-done">${ICONS.check}</span>` : ''}
        </div>
        <small class="candidate-trait">${entry.description}</small>
        <small class="candidate-effect">${entry.effectText}</small>
        <div class="candidate-numbers">
          <span>Custo <strong>${formatMoney(entry.cost)}</strong></span>
          ${entry.status === 'disponivel' || entry.status === 'sem-saldo'
            ? `<span>${deltaText(entry.deltaPerMin)}${entry.paybackMin ? ` · payback ~${entry.paybackMin} min` : ''}</span>`
            : ''}
        </div>
        <button class="build-choose candidate-hire" data-buy-special="${entry.id}"
          ${entry.status === 'disponivel' ? '' : 'disabled'}>${statusLabel}</button>
      </article>`;
    }).join('');
    return `
      <div class="upgrade-section">
        <div class="staff-store-head">
          <div>
            <strong>Melhorias · ${report.name}</strong>
            <small>Nível ${report.level}/${report.maxLevel} · satisfação ${Math.round(report.satisfaction)}/100 · produtividade ${Math.round(report.productivity * 100)}%</small>
          </div>
          <span class="panel-badge panel-badge-open">Nv. ${report.level}</span>
        </div>
        <div class="level-pips" aria-label="Nível da loja">
          ${Array.from({ length: report.maxLevel }, (_, i) =>
            `<span class="level-pip ${i < report.level ? 'is-on' : ''} ${[2, 4, 6, 8, 10].includes(i + 1) ? 'is-milestone' : ''}" title="Nível ${i + 1}"></span>`).join('')}
        </div>
        ${levelBlock}
        <h4 class="staff-role-title">Melhorias especiais de ${report.categoryLabel}</h4>
        <div class="candidate-grid">${specialCards}</div>
        <p class="panel-note">Benefícios reais na economia, com projeção já descontando aluguel e manutenção maiores. Marcos visuais nos níveis 2, 4, 6, 8 e 10 mudam a fachada no mapa.</p>
      </div>`;
  }

  function bindUpgradeActions(container) {
    container.querySelector('[data-upgrade-level]')?.addEventListener('click', () => {
      callbacks.onUpgradeStoreLevel?.();
    });
    container.querySelectorAll('[data-buy-special]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onBuySpecial?.(btn.dataset.buySpecial);
      });
    });
  }

  /** Re-renderiza a seção Melhorias da loja aberta, se estiver visível. */
  function refreshUpgradeViews() {
    if (openPanelId === 'loja' && storeUpgradeOpen) {
      const detail = panelBody.querySelector('[data-store-detail]');
      const report = callbacks.getStoreUpgrades?.();
      if (detail && report) {
        const scroll = panel.scrollTop;
        detail.innerHTML = upgradesSectionHtml(report);
        detail.dataset.open = 'upgrade';
        bindUpgradeActions(detail);
        panel.scrollTop = scroll;
      }
    }
    if (openPanelId === 'melhorias') renderUpgradesPanel();
    if (openPanelId === 'shopping') renderMallPanel();
  }

  function upgradesOverviewHtml(report) {
    const rows = report.stores.map((store) => `
      <article class="staff-row upgrade-overview-row">
        <div class="staff-main">
          <strong>${store.name} <small>Nv. ${store.level}/${store.maxLevel}</small></strong>
          <small>${store.kind} · lucro ${formatMoneyPerMin(store.netPerMin)} · satisfação ${Math.round(store.satisfaction)}/100</small>
          <small>${store.nextCost === null
            ? 'Nível máximo alcançado'
            : `Próxima melhoria: ${formatMoney(store.nextCost)} (${deltaText(store.nextDeltaPerMin)})`}</small>
        </div>
        <div class="staff-actions">
          <button class="staff-btn" data-open-store-upgrades="${store.storeId}">${ICONS.melhorias} Melhorias</button>
        </div>
      </article>`).join('');
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.melhorias}</span>
        <div>
          <h2>Melhorias das lojas</h2>
          <small class="panel-subtitle">Evolua cada loja e compre melhorias especiais da categoria</small>
        </div>
        <span class="panel-badge panel-badge-open">Shopping Nv. ${report.mallLevel}</span>
      </div>
      <div class="staff-list">${rows}</div>
      <p class="panel-note">Cada nível aumenta receita, capacidade e satisfação com ênfase da categoria, libera vagas de equipe e muda a fachada nos marcos 2, 4, 6, 8 e 10.</p>`;
  }

  function renderUpgradesPanel() {
    const report = callbacks.getUpgradesOverview?.();
    if (!report) return;
    const scroll = panel.scrollTop;
    openPanelId = null;
    panel.classList.add('panel-upgrades');
    showPanel('melhorias', upgradesOverviewHtml(report));
    panelBody.querySelectorAll('[data-open-store-upgrades]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onOpenStoreUpgrades?.(btn.dataset.openStoreUpgrades);
      });
    });
    panel.scrollTop = scroll;
  }

  function openUpgradesPanel() {
    closeBuildMenu({ notify: false });
    if (openPanelId === 'melhorias') {
      closePanel();
      return;
    }
    renderUpgradesPanel();
  }

  function mallPanelHtml(report) {
    const factorRows = report.factors.map((f) => `
      <div class="finance-row">
        <span class="finance-store">${f.label}<small>${f.detail}</small></span>
        <span class="is-net">${Math.round(f.xp)} XP</span>
      </div>`).join('');
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.level}</span>
        <div>
          <h2>Shopping nível ${report.level}</h2>
          <small class="panel-subtitle">Reputação ${Math.round(report.reputation)}/100${report.reputationCategory ? ` (${report.reputationCategory})` : ''} · satisfação dos visitantes ${Math.round(report.visitorSatisfaction ?? report.satisfaction)}/100</small>
        </div>
        <span class="panel-badge panel-badge-open">Nv. ${report.level}/${report.maxLevel}</span>
      </div>
      ${report.nextThreshold === null
        ? '<p class="automation-line is-complete">Nível máximo do shopping alcançado.</p>'
        : `${progressBar(report.percent, 'Progresso para o próximo nível do shopping')}
           <small class="upgrade-progress-label">${Math.round(report.xp)} XP · faltam ${Math.ceil(report.xpMissing)} XP para o nível ${report.level + 1}</small>`}
      ${report.stage ? `<p class="automation-line is-complete"><strong>${report.stage.name}</strong> — ${report.stage.blurb}${report.stage.next ? `<br>Próximo estágio: <strong>${report.stage.next.name}</strong> ao desbloquear ${report.stage.next.sectorName}.` : ''}</p>` : ''}
      <h3 class="finance-title">O que conta para o nível</h3>
      <div class="finance-table mall-factors">${factorRows}
        ${report.administration ? `<div class="finance-row finance-admin-row">
          <span class="finance-store">Departamentos do shopping<small>${report.administration.totals.departmentsUnlocked}/8 ativos · eficiência média ${Math.round(report.administration.totals.averageEfficiency)}/100 · ${report.administration.totals.employees} funcionário(s)</small></span>
          <span>—</span><span>—</span>
          <span class="is-expense">−${rate(t.administrationPerMin ?? 0)}</span>
          <span class="is-expense">−${rate(t.administrationPerMin ?? 0)}</span>
        </div>` : ''}
        <div class="finance-row finance-total-row">
          <span class="finance-store">Total<small>XP acumulado do empreendimento</small></span>
          <span class="is-net">${Math.round(report.xp)} XP</span>
        </div>
      </div>
      <h3 class="finance-title">Próximo nível libera</h3>
      ${factsList(report.nextThreshold === null
        ? ['Nada pendente: o shopping está no topo.']
        : [
          `+${report.trafficBonusPerLevel} clientes/min de fluxo no shopping`,
          ...report.nextUnlocks,
        ])}
      ${report.levelRewards ? `
      <h3 class="finance-title">Recompensa por nível</h3>
      <div class="level-rewards">
        ${report.levelRewards.map((reward) => `
          <div class="level-reward is-${reward.status}">
            <span class="level-reward-badge">Nv. ${reward.level}</span>
            <strong>${formatMoney(reward.money)}</strong>
            ${reward.status === 'ready'
              ? `<button class="staff-btn is-buy" data-claim-level="${reward.level}">Resgatar</button>`
              : `<small>${reward.status === 'claimed' ? 'Resgatada ✓' : 'Bloqueada'}</small>`}
          </div>`).join('')}
      </div>` : ''}
      <div class="store-actions"><button class="soft-button" data-open-reputation>${ICONS.reputation} Reputação, satisfação e popularidade</button></div>
      <p class="panel-note">A reputação 0–100 é calculada de fatores reais (lojas, variedade, nível, atendimento, fila, infraestrutura, organização e satisfação) e rende XP aqui. A popularidade derivada dela mexe no fluxo de visitantes. XP de missões e conquistas entra como bônus permanente no total acima.</p>`;
  }

  function renderMallPanel() {
    const report = callbacks.getMallReport?.();
    if (!report) return;
    const scroll = panel.scrollTop;
    openPanelId = null;
    panel.classList.add('panel-upgrades');
    showPanel('shopping', mallPanelHtml(report));
    panelBody.querySelectorAll('[data-claim-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onClaimMission?.('level', btn.dataset.claimLevel);
      });
    });
    panelBody.querySelector('[data-open-reputation]')?.addEventListener('click', () => {
      openReputationPanel();
    });
    panel.scrollTop = scroll;
  }

  function openMallPanel() {
    closeBuildMenu({ notify: false });
    if (openPanelId === 'shopping') {
      closePanel();
      return;
    }
    renderMallPanel();
  }

  function updateMallPanel() {
    if (openPanelId === 'shopping') renderMallPanel();
  }


  // ── Painel de expansão (Prompt 07) ───────────────────────────────────────
  let expansionSelectedId = null;
  let expansionSignature = '';
  const EXPANSION_STATUS = {
    desbloqueada: { label: 'Desbloqueado', cls: 'is-unlocked' },
    disponivel: { label: 'Disponível', cls: 'is-available' },
    'sem-nivel': { label: 'Nível insuficiente', cls: 'is-locked' },
    'sem-saldo': { label: 'Sem saldo', cls: 'is-locked' },
  };

  function expansionPanelHtml(report) {
    const cards = report.sectors.map((sector) => {
      const st = EXPANSION_STATUS[sector.status] ?? EXPANSION_STATUS.disponivel;
      const buyLabel = sector.status === 'desbloqueada'
        ? 'Ir para o setor'
        : sector.status === 'sem-nivel'
          ? `Exige nível ${sector.mallLevel}`
          : sector.status === 'sem-saldo'
            ? `Faltam ${formatMoney(sector.missingMoney)}`
            : `Desbloquear · ${formatMoney(sector.cost)}`;
      return `
      <article class="expansion-card ${st.cls} ${expansionSelectedId === sector.id ? 'is-selected' : ''}" data-expansion-card="${sector.id}">
        <div class="expansion-card-head">
          <span class="expansion-dot" style="background:${sector.accent}"></span>
          <div>
            <strong>${sector.name}</strong>
            <small>${sector.identity} · ${sector.lotCount} lotes${sector.status === 'desbloqueada' ? ` · ${sector.freeLots} livre(s)` : ''}</small>
          </div>
          <span class="panel-badge ${sector.status === 'desbloqueada' ? 'panel-badge-open' : ''}">${st.label}</span>
        </div>
        <p class="expansion-blurb">${sector.blurb}</p>
        <ul class="expansion-facts">
          <li>Custo: <strong>${formatMoney(sector.cost)}</strong></li>
          <li>Requisito: <strong>shopping nível ${sector.mallLevel}</strong></li>
          <li>Bônus: <strong>${sector.bonusText}</strong></li>
          ${sector.parkingCapacity ? `<li>Estacionamento: <strong>+${sector.parkingCapacity} vagas</strong> ao desbloquear</li>` : ''}
        </ul>
        <div class="expansion-actions">
          <button class="soft-button" data-expansion-preview="${sector.id}">${ICONS.target} Ver área</button>
          <button class="staff-btn ${sector.status === 'disponivel' ? 'is-buy' : ''}" data-expansion-buy="${sector.id}" ${sector.status === 'sem-nivel' || sector.status === 'sem-saldo' ? 'disabled' : ''}>${buyLabel}</button>
        </div>
      </article>`;
    }).join('');
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.expansao}</span>
        <div>
          <h2>Expansão do shopping</h2>
          <small class="panel-subtitle">${report.stage.name} · nível ${report.mallLevel} · saldo <span data-expansion-money>${formatMoney(report.money)}</span></small>
        </div>
        <span class="panel-badge">${report.unlockedCount}/${report.sectors.length} setores</span>
      </div>
      <p>Desbloqueie setores ao redor da praça para abrir <strong>3 lotes novos</strong> em cada um. Loja da categoria do setor ganha <strong>+12% de vendas e +4 de satisfação</strong> — mas qualquer loja pode ocupar qualquer lote livre. Cada expansão rende <strong>150 XP</strong> e soma as vagas do estacionamento do setor.</p>
      <button class="soft-button infra-open-button" data-infra-open-panel>${ICONS.parking} Estacionamento e infraestrutura</button>
      <button class="soft-button infra-open-button" data-arch-open-panel>${ICONS.expansao} Shopping fechado, andares e arquitetura</button>
      <div class="expansion-list">${cards}</div>
      <p class="panel-note">Toque em “Ver área” para a câmera voar até o setor e destacar a área cercada. Você também pode tocar direto numa área cercada no mapa.</p>`;
  }

  function bindExpansionActions() {
    panelBody.querySelectorAll('[data-expansion-preview]').forEach((btn) => {
      btn.addEventListener('click', () => {
        expansionSelectedId = btn.dataset.expansionPreview;
        callbacks.onPreviewExpansion?.(expansionSelectedId);
        renderExpansionPanel({ preserveScroll: true });
      });
    });
    panelBody.querySelectorAll('[data-expansion-buy]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onBuyExpansion?.(btn.dataset.expansionBuy));
    });
    panelBody.querySelector('[data-infra-open-panel]')
      ?.addEventListener('click', () => openInfrastructurePanel());
    panelBody.querySelector('[data-arch-open-panel]')
      ?.addEventListener('click', () => openArchitecturePanel());
  }

  function renderExpansionPanel({ preserveScroll = false } = {}) {
    const report = callbacks.getExpansionReport?.();
    if (!report) return;
    expansionSignature = report.mallLevel + '|' + report.sectors
      .map((sector) => `${sector.status}:${sector.freeLots}`).join('|');
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-expansion');
    showPanel('expansao', expansionPanelHtml(report));
    bindExpansionActions();
    panel.scrollTop = scroll;
  }

  function openExpansionPanel(selectedId = null) {
    closeBuildMenu({ notify: false });
    if (selectedId) expansionSelectedId = selectedId;
    if (openPanelId === 'expansao' && !selectedId) {
      closePanel();
      return;
    }
    renderExpansionPanel();
  }

  // Atualização ao vivo sem remontar o painel a cada tick (isso destacaria
  // os botões no meio do clique): só re-renderiza se estado/nível mudarem.
  function updateExpansionPanel() {
    if (openPanelId !== 'expansao') return;
    const report = callbacks.getExpansionReport?.();
    if (!report) return;
    const signature = report.mallLevel + '|' + report.sectors
      .map((sector) => `${sector.status}:${sector.freeLots}`).join('|');
    const moneyEl = panelBody.querySelector('[data-expansion-money]');
    if (moneyEl) moneyEl.textContent = formatMoney(report.money);
    if (signature === expansionSignature) return;
    expansionSignature = signature;
    renderExpansionPanel({ preserveScroll: true });
  }



  // ── Painel de arquitetura e andares (Etapa 13) ─────────────────────────
  let architectureSignature = '';
  function architectureHtml(report) {
    const circ = report.circulation;
    const floorCards = report.floors.map((floor) => {
      const unlock = floor.unlock;
      const statusLabel = floor.unlocked
        ? (floor.floor === report.activeFloor ? 'Você está aqui' : 'Desbloqueado')
        : unlock.status === 'disponivel' ? 'Pronto para construir'
          : unlock.status === 'sem-saldo' ? 'Saldo insuficiente' : 'Bloqueado';
      const buyLabel = floor.unlocked
        ? (floor.floor === report.activeFloor ? 'Pavimento ativo' : `Ver ${floor.label}`)
        : unlock.status === 'disponivel'
          ? `Construir · ${formatMoney(unlock.def.cost)}`
          : unlock.status === 'sem-saldo'
            ? `Faltam ${formatMoney(unlock.missingMoney)}`
            : 'Requisitos pendentes';
      return `
      <article class="expansion-card ${floor.unlocked ? 'is-unlocked' : 'is-locked'} ${floor.floor === report.activeFloor ? 'is-selected' : ''}">
        <div class="expansion-card-head">
          <span class="floor-card-badge">${floor.floor === 0 ? 'T' : `${floor.floor}º`}</span>
          <div>
            <strong>${floor.label}</strong>
            <small>${floor.stores} loja(s) · ${floor.lotCount} lote(s)${floor.freeLots !== null ? ` · ${floor.freeLots} livre(s)` : ''} · atratividade ${Math.round(floor.attractivenessFactor * 100)}%</small>
          </div>
          <span class="panel-badge ${floor.unlocked ? 'panel-badge-open' : ''}">${statusLabel}</span>
        </div>
        ${unlock ? `<p class="expansion-blurb">${unlock.def.blurb}</p>
        <ul class="expansion-facts">
          <li>Custo: <strong>${formatMoney(unlock.def.cost)}</strong></li>
          <li>Requisitos: <strong>nível ${unlock.def.mallLevel} · ${unlock.def.expansions} setores · reputação ${unlock.def.reputation}</strong></li>
          <li>Inclui: <strong>6 lotes, átrio, escada rolante, elevador e escada</strong></li>
          ${unlock.missing.length ? `<li>Falta: <strong>${unlock.missing.join(', ')}</strong></li>` : ''}
        </ul>` : '<p class="expansion-blurb">Praça, setores, estacionamento e a entrada principal do shopping.</p>'}
        <div class="expansion-actions">
          <button class="staff-btn ${!floor.unlocked && unlock?.status === 'disponivel' ? 'is-buy' : ''}"
            data-floor-action="${floor.floor}"
            ${(!floor.unlocked && unlock?.status !== 'disponivel') || floor.floor === report.activeFloor ? 'disabled' : ''}>${buyLabel}</button>
        </div>
      </article>`;
    }).join('');
    const tracks = report.tracks.map((track) => `
      <article class="expansion-card">
        <div class="expansion-card-head">
          <div>
            <strong>${track.label}</strong>
            <small>Nível ${track.level}/${track.maxLevel}</small>
          </div>
          <span class="infra-pips">${Array.from({ length: track.maxLevel }, (_, i) => `<i class="${i < track.level ? 'is-on' : ''}"></i>`).join('')}</span>
        </div>
        <p class="expansion-blurb">${track.description}</p>
        <div class="expansion-actions">
          <button class="staff-btn ${track.canAfford ? 'is-buy' : ''}" data-arch-buy="${track.id}" ${track.complete || !track.canAfford ? 'disabled' : ''}>
            ${track.complete ? 'Nível máximo' : track.canAfford ? `Melhorar · ${formatMoney(track.nextCost)}` : `Faltam ${formatMoney(track.nextCost - report.money)}`}
          </button>
        </div>
      </article>`).join('');
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.expansao}</span>
        <div>
          <h2>Shopping fechado e andares</h2>
          <small class="panel-subtitle">${report.stage.name} · arquitetura nível ${report.level}/${report.maxLevel} · saldo ${formatMoney(report.money)}</small>
        </div>
        <span class="panel-badge">${report.floorsUnlocked} andar(es)</span>
      </div>
      <p>${report.stage.blurb} O recorte da fachada de vidro nunca esconde as lojas: o pavimento ativo fica em destaque e os demais somem da vista.</p>
      <div class="expansion-list">${floorCards}</div>
      <h3 class="finance-title">Circulação vertical</h3>
      <div class="finance-table">
        <div class="finance-row"><span class="finance-store">Capacidade<small>escadas rolantes ${circ.escalatorCapacity}/min · elevador ${circ.elevatorCapacity}/min · escada ${circ.stairsCapacity}/min</small></span><span class="is-net">${circ.capacity}/min</span></div>
        <div class="finance-row"><span class="finance-store">Demanda dos andares<small>${circ.upperStores} loja(s) superior(es) aberta(s)</small></span><span class="is-net">${circ.demand}/min</span></div>
        <div class="finance-row"><span class="finance-store">Situação<small>${circ.status === 'insuficiente' || circ.status === 'apertada' ? 'fila no átrio: melhore escadas rolantes e elevadores' : 'visitantes sobem sem fila'}</small></span><span class="is-net">${circ.status}</span></div>
        <div class="finance-row"><span class="finance-store">Benefícios da arquitetura<small>satisfação e popularidade com teto, sem contar duas vezes</small></span><span class="is-net">+${report.effects.satisfactionBonus} sat. · +${report.effects.popularityBonus} pop.</span></div>
      </div>
      <h3 class="finance-title">Melhorias arquitetônicas</h3>
      <div class="expansion-list">${tracks}</div>
      <p class="panel-note">Construir e Decorar agem no pavimento ativo do seletor lateral. Filiais do mesmo tipo podem abrir em andares diferentes, cada uma com equipe, nível e receita próprios.</p>`;
  }
  function bindArchitectureActions() {
    panelBody.querySelectorAll('[data-floor-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onFloorAction?.(Number(btn.dataset.floorAction));
      });
    });
    panelBody.querySelectorAll('[data-arch-buy]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onBuyArchitecture?.(btn.dataset.archBuy));
    });
  }
  function renderArchitecturePanel({ preserveScroll = false } = {}) {
    const report = callbacks.getArchitectureReport?.();
    if (!report) return;
    architectureSignature = JSON.stringify([
      report.activeFloor, report.floorsUnlocked, report.level,
      report.floors.map((f) => f.unlock?.status), Math.floor(report.money / 1000),
    ]);
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-architecture');
    showPanel('arquitetura', architectureHtml(report));
    bindArchitectureActions();
    panel.scrollTop = scroll;
  }
  function openArchitecturePanel() {
    closeBuildMenu({ notify: false });
    closeDecorMenu();
    if (openPanelId === 'arquitetura') { closePanel(); return; }
    renderArchitecturePanel();
  }
  function updateArchitecturePanel() {
    if (openPanelId !== 'arquitetura') return;
    const report = callbacks.getArchitectureReport?.();
    if (!report) return;
    const signature = JSON.stringify([
      report.activeFloor, report.floorsUnlocked, report.level,
      report.floors.map((f) => f.unlock?.status), Math.floor(report.money / 1000),
    ]);
    if (signature !== architectureSignature) {
      renderArchitecturePanel({ preserveScroll: true });
    }
  }
  function updateFloorSelector(report) {
    if (!report) return;
    root.querySelectorAll('[data-floor]').forEach((btn) => {
      const floor = Number(btn.dataset.floor);
      const info = report.floors.find((f) => f.floor === floor);
      btn.classList.toggle('is-active', floor === report.activeFloor);
      btn.classList.toggle('is-locked', !info?.unlocked);
      btn.title = info?.unlocked
        ? `${info.label} — ${info.stores} loja(s)`
        : `${info?.label ?? floor} bloqueado — toque para ver custo e requisitos`;
      const state = btn.querySelector(`[data-floor-state="${floor}"]`);
      if (state) {
        state.textContent = floor === report.activeFloor
          ? 'ativo'
          : info?.unlocked ? `${info.stores} loja(s)` : '🔒';
      }
    });
  }

  // ── Painel de infraestrutura e estacionamento (Etapa 12) ─────────────────
  // Capacidade/ocupação reais do mapa, preço configurável, áreas e trilhas
  // de melhoria com custo/benefício. A HUD só renderiza o relatório pronto
  // (systems/parking.js decide) e devolve intenções. Atualização ao vivo
  // preserva rolagem e espera o ponteiro sair dos botões.
  let infraSignature = '';

  function infrastructureHtml(report) {
    const r = report.parking;
    const pips = (level, max) => Array.from(
      { length: max }, (_, i) => `<i class="${i < level ? 'is-on' : ''}"></i>`,
    ).join('');
    const statusLabel = {
      folgado: 'Folgado', adequado: 'Adequado',
      apertado: 'Apertado', lotado: 'Lotado',
    }[r.status] ?? r.status;
    const priceButtons = report.prices.map((option) => `
      <button class="price-option ${option.value === r.price ? 'is-active' : ''}"
        data-parking-price="${option.value}"
        aria-pressed="${option.value === r.price}">${option.label}</button>`).join('');
    const areaRows = r.areas.filter((a) => a.capacity > 0).map((area) => `
      <button class="infra-area" data-parking-focus="${area.id}">
        <span>${ICONS.parking} ${area.name}</span>
        <strong>${area.capacity} vaga(s)</strong>
      </button>`).join('');
    const lockedRows = r.lockedAreas.map((area) => `
      <div class="infra-area is-locked">
        <span>${ICONS.lock} ${area.name}</span>
        <strong>+${area.capacity} ao desbloquear</strong>
      </div>`).join('');
    const trackCards = report.tracks.map((track) => {
      const blocked = track.blockedByDecorations.length > 0;
      const button = track.nextCost === null
        ? '<button class="offline-buy" disabled>Nível máximo</button>'
        : blocked
          ? `<button class="offline-buy" data-infra-buy="${track.id}">Bloqueado por decoração</button>`
          : `<button class="offline-buy" data-infra-buy="${track.id}" ${track.canAfford ? '' : 'disabled'}>${track.canAfford ? `Comprar · ${formatMoney(track.nextCost)}` : `Sem saldo · ${formatMoney(track.nextCost)}`}</button>`;
      return `
      <article class="offline-upgrade infra-track">
        <strong>${track.label} <small>Nv. ${track.level}/${track.maxLevel}</small></strong>
        <span class="offline-pips" aria-hidden="true">${pips(track.level, track.maxLevel)}</span>
        <small>${track.description}</small>
        <small class="infra-benefit">${track.nextCost === null
          ? 'Trilha completa.'
          : `Próximo nível: ${track.benefitText}${track.capacityAfter !== null ? ` · capacidade vai a ${track.capacityAfter} vagas` : ''}`}</small>
        ${blocked ? `<small class="infra-blocked">A próxima fileira passa sobre ${[...new Set(track.blockedByDecorations.map((b) => b.name))].join(', ')} — mova ou venda a decoração antes.</small>` : ''}
        ${button}
      </article>`;
    }).join('');
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.parking}</span>
        <div>
          <h2>Estacionamento e infraestrutura</h2>
          <small class="panel-subtitle">Infraestrutura nível ${r.infraLevel}/${r.infraMaxLevel} · saldo ${formatMoney(report.money)}</small>
        </div>
        <span class="panel-badge ${r.status === 'lotado' || r.status === 'apertado' ? 'panel-badge-warn' : 'panel-badge-open'}">${statusLabel}</span>
      </div>
      <div class="infra-occupancy">
        <div class="infra-occupancy-head">
          <strong>${report.vehiclesPresent} veículo(s) no mapa</strong>
          <span>${r.capacity} vaga(s) · ${Math.max(0, r.capacity - report.vehiclesPresent)} livre(s)</span>
        </div>
        <div class="progress-track infra-track-bar" role="progressbar" aria-label="Ocupação do estacionamento"
          aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(r.occupancyPercent)}">
          <i style="width:${Math.min(100, r.occupancyPercent)}%"></i>
        </div>
        <small>Demanda atual: ~${r.demandVehicles.toLocaleString('pt-BR')} veículo(s) · ocupação-alvo ${r.occupiedTarget.toLocaleString('pt-BR')} (${r.occupancyPercent.toLocaleString('pt-BR')}%) · fluxo de visitantes ${r.trafficPercent >= 0 ? '+' : ''}${r.trafficPercent.toLocaleString('pt-BR')}% pela adequação das vagas</small>
      </div>
      <h3 class="finance-title">Estacionamento pago</h3>
      ${factsList([
        `Preço atual: ${r.priceLabel} por permanência (padrão inicial R$ 5) · permanência média ${r.stayMinutes} min · eficiência de cobrança ${Math.round(r.collectionEfficiency * 100)}%`,
        `Receita do estacionamento: ${formatMoneyPerMin(r.revenuePerMin)} · acumulada ${formatMoney(report.parkingRevenueTotal)}`,
        `Satisfação dos visitantes pelo estacionamento: ${r.satisfactionBonus >= 0 ? '+' : ''}${r.satisfactionBonus.toLocaleString('pt-BR')} pontos (vagas ${r.status === 'folgado' || r.status === 'adequado' ? 'dão conta' : 'apertadas'} e preço ${r.priceLabel})`,
        'Preço alto rende mais por carro, mas espanta um pouco a procura e pesa na satisfação; grátis agrada e não rende. A receita é complementar — quem sustenta o shopping são as lojas.',
      ])}
      <div class="price-selector" role="group" aria-label="Preço do estacionamento por permanência">${priceButtons}</div>
      <h3 class="finance-title">Áreas de estacionamento</h3>
      <div class="infra-areas">${areaRows}${lockedRows}</div>
      <h3 class="finance-title">Melhorias de infraestrutura</h3>
      <div class="offline-upgrades infra-tracks">${trackCards}</div>
      <p class="panel-note">Toque numa área para a câmera ir até ela — ou toque direto no estacionamento no mapa. O indicador colorido junto à placa principal mostra a lotação: verde folgado, amarelo apertado, vermelho lotado.</p>`;
  }

  function bindInfrastructureActions() {
    panelBody.querySelectorAll('[data-parking-price]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSetParkingPrice?.(Number(btn.dataset.parkingPrice));
      });
    });
    panelBody.querySelectorAll('[data-infra-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onBuyParkingUpgrade?.(btn.dataset.infraBuy);
      });
    });
    panelBody.querySelectorAll('[data-parking-focus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onFocusParkingArea?.(btn.dataset.parkingFocus);
      });
    });
  }

  function renderInfrastructurePanel({ preserveScroll = false } = {}) {
    const report = callbacks.getInfrastructureReport?.();
    if (!report) return;
    infraSignature = [
      report.parking.capacity, report.parking.price, report.parking.infraLevel,
      report.parking.status, report.vehiclesPresent,
      Math.floor(report.money / 100),
    ].join('|');
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-infra');
    showPanel('infraestrutura', infrastructureHtml(report));
    bindInfrastructureActions();
    panel.scrollTop = scroll;
  }

  function openInfrastructurePanel() {
    closeBuildMenu({ notify: false });
    closeDecorMenu({ notify: false });
    if (openPanelId === 'infraestrutura') {
      closePanel();
      return;
    }
    renderInfrastructurePanel();
  }

  function updateInfrastructurePanel(force = false) {
    if (openPanelId !== 'infraestrutura' || (panelButtonHover && !force)) return;
    const report = callbacks.getInfrastructureReport?.();
    if (!report) return;
    const signature = [
      report.parking.capacity, report.parking.price, report.parking.infraLevel,
      report.parking.status, report.vehiclesPresent,
      Math.floor(report.money / 100),
    ].join('|');
    if (signature === infraSignature) return;
    renderInfrastructurePanel({ preserveScroll: true });
  }

  // ── Painel de mobilidade urbana (Etapa 23) ─────────────────────────────
  // Repartição modal do MESMO fluxo de clientes, linhas/pontos, trânsito,
  // custos e melhorias. A HUD só renderiza o relatório pronto
  // (systems/mobility.js decide) e devolve intenções de compra/foco.
  let mobilitySignature = '';

  function mobilityHtml(report) {
    const m = report.mobility;
    const pips = (level, max) => Array.from(
      { length: max }, (_, i) => `<i class="${i < level ? 'is-on' : ''}"></i>`,
    ).join('');
    const buyButton = (action, id, cost, label, disabledReason = '') => {
      if (cost === null || cost === undefined) {
        return '<button class="offline-buy" disabled>Nível máximo</button>';
      }
      if (disabledReason) {
        return `<button class="offline-buy" data-mobility-buy="${action}:${id}" title="${disabledReason}">${label} · ${formatMoney(cost)}</button>`;
      }
      const afford = report.money >= cost;
      return `<button class="offline-buy" data-mobility-buy="${action}:${id}" ${afford ? '' : 'disabled'}>${afford ? label : 'Sem saldo'} · ${formatMoney(cost)}</button>`;
    };
    const modeRows = m.modes.map((mode) => `
      <div class="mobility-mode">
        <span class="mobility-mode-label">${ICONS[mode.icon] ?? ICONS.visitors} ${mode.label}</span>
        <span class="mobility-mode-bar"><i style="width:${Math.min(100, mode.sharePercent)}%;background:${mode.color}"></i></span>
        <strong>${mode.perMin.toLocaleString('pt-BR')}/min · ${mode.sharePercent.toLocaleString('pt-BR')}%</strong>
      </div>`).join('');
    const stopCards = m.stops.map((stop) => `
      <article class="offline-upgrade infra-track">
        <strong>${ICONS.bus} ${stop.def.name} <small>${stop.built ? `Nv. ${stop.level}/3` : 'não construído'}</small></strong>
        <small>${stop.def.description}</small>
        <small class="infra-benefit">${stop.built
          ? `Capacidade ${stop.capacity} aguardando · agora ~${stop.waiting.toLocaleString('pt-BR')} esperando`
          : `Capacidade ${stop.capacity} aguardando · requer ${stop.requirementText}`}</small>
        ${stop.built ? `<button class="soft-button" data-mobility-focus="${stop.def.id}">Ver no mapa</button>` : ''}
        ${buyButton(stop.built ? 'stop-upgrade' : 'stop', stop.def.id, stop.nextCost,
          stop.built ? 'Melhorar ponto' : 'Construir ponto',
          stop.requirementOk ? '' : `Requer ${stop.requirementMissing.join(' e ')}`)}
      </article>`).join('');
    const lineCards = m.lines.map((line) => `
      <article class="offline-upgrade infra-track">
        <strong><i class="mobility-line-dot" style="background:${line.def.color}"></i>${line.def.name}
          <small>${line.active ? `${line.buses} ônibus · ${line.size.label}` : 'não ativada'}</small></strong>
        <small>${line.def.routeLabel}</small>
        <small>${line.def.description}</small>
        <small class="infra-benefit">${line.active
          ? `${line.passengersPerMin.toLocaleString('pt-BR')} passageiros/min de ${line.capacityPerMin.toLocaleString('pt-BR')} de capacidade (${line.loadPercent}%) · popularidade ${line.popularity}/100 · ${line.passengersTotal.toLocaleString('pt-BR')} transportados`
          : line.missingStops.length
            ? `Construa antes: ${line.missingStops.join(', ')}`
            : `Requer ${line.requirementText} · começa com 1 micro-ônibus`}</small>
        ${line.active ? `<small>Receita ${formatMoneyPerMin(line.revenuePerMin)} · custo ${formatMoneyPerMin(line.costPerMin)}</small>` : ''}
        ${line.active
          ? `${buyButton('add-bus', line.def.id, line.addBusCost, 'Adicionar ônibus')}
             ${line.nextSize ? buyButton('bus-size', line.def.id, line.nextSize.cost, `Frota ${line.nextSize.label.toLowerCase()}`) : ''}`
          : buyButton('line', line.def.id, line.def.cost, 'Ativar linha',
            line.requirementOk && !line.missingStops.length ? '' : 'Requisitos pendentes')}
      </article>`).join('');
    const groupLabel = {
      taxi: 'Táxi e aplicativo', alternativo: 'Bicicleta, moto e pedestres',
      vias: 'Vias e acessos',
    };
    const trackSections = ['taxi', 'alternativo', 'vias'].map((groupId) => `
      <h3 class="finance-title">${groupLabel[groupId]}</h3>
      <div class="offline-upgrades infra-tracks">
        ${m.tracks.filter((t) => t.def.group === groupId).map((track) => `
        <article class="offline-upgrade infra-track">
          <strong>${track.def.label} <small>Nv. ${track.level}/${track.maxLevel}</small></strong>
          <span class="offline-pips" aria-hidden="true">${pips(track.level, track.maxLevel)}</span>
          <small>${track.def.description}</small>
          <small class="infra-benefit">${track.nextCost === null
            ? 'Melhoria completa.'
            : `${track.def.benefit} · requer ${track.requirementText}`}</small>
          ${buyButton('track', track.def.id, track.nextCost, 'Comprar',
            track.requirementOk ? '' : `Requer ${track.requirementMissing.join(' e ')}`)}
        </article>`).join('')}
      </div>`).join('');
    const congestion = m.congestion;
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.mobilidade}</span>
        <div>
          <h2>Mobilidade urbana</h2>
          <small class="panel-subtitle">Como os clientes chegam · saldo ${formatMoney(report.money)}</small>
        </div>
        <span class="panel-badge ${congestion.status.includes('congestionado') ? 'panel-badge-warn' : 'panel-badge-open'}">Eficiência ${m.efficiency}/100</span>
      </div>
      <h3 class="finance-title">Visitantes por meio de transporte</h3>
      <div class="mobility-modes">${modeRows}</div>
      ${factsList([
        `Fluxo total entrando: ${report.flowPerMin.toLocaleString('pt-BR')} clientes/min — a repartição acima é desse mesmo fluxo, ninguém contado duas vezes.`,
        `Acesso por transporte: +${m.accessBonusPercent.toLocaleString('pt-BR')}% de clientes (teto +12%) · satisfação de acesso ${m.satisfactionBonus >= 0 ? '+' : ''}${m.satisfactionBonus.toLocaleString('pt-BR')} pontos.`,
        `Trânsito ${congestion.status}: ${congestion.vehicleUnits.toLocaleString('pt-BR')} unidades de veículo/min contra ${congestion.roadCapacity.toLocaleString('pt-BR')} de capacidade das vias (${congestion.loadPercent}%) · ${congestion.peak.label.toLowerCase()}${congestion.peak.isPeak ? '' : `, pico em ~${congestion.peak.nextPeakInMinutes} min`}${m.congestionPenalty > 0 ? ` · chegada freada em ${m.congestionPenaltyPercent.toLocaleString('pt-BR')}%` : ''}.`,
        `Ônibus: ${m.busesCirculating} circulando em ${m.activeLines} linha(s) · ${m.stopsBuilt} ponto(s) · ~${m.waitingAtStops.toLocaleString('pt-BR')} aguardando · ${Math.round(m.stats.busPassengers).toLocaleString('pt-BR')} passageiros transportados no total.`,
        `Financeiro da mobilidade: receita ${formatMoneyPerMin(m.revenuePerMin)} (tarifas e concessões) − custo ${formatMoneyPerMin(m.costPerMin)} (operação e manutenção) = ${formatMoneyPerMin(m.netPerMin)}. Complementar: quem sustenta o shopping são as lojas.`,
        `Estacionamento agora recebe só quem vem de carro/moto: demanda de vagas ${report.parking.demandVehicles.toLocaleString('pt-BR')} veículo(s), ${report.parking.status}.`,
      ])}
      <h3 class="finance-title">Pontos de ônibus</h3>
      <div class="offline-upgrades infra-tracks">${stopCards}</div>
      <h3 class="finance-title">Linhas de ônibus</h3>
      <div class="offline-upgrades infra-tracks">${lineCards}</div>
      ${trackSections}
      <p class="panel-note">Toque num ponto construído no mapa para abrir este painel. Ônibus param nos pontos, embarcam quem aguarda e desembarcam visitantes que caminham até a entrada — os mesmos clientes do fluxo.</p>`;
  }

  function bindMobilityActions() {
    panelBody.querySelectorAll('[data-mobility-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [action, id] = btn.dataset.mobilityBuy.split(':');
        callbacks.onBuyMobility?.(action, id);
      });
    });
    panelBody.querySelectorAll('[data-mobility-focus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onFocusMobility?.(btn.dataset.mobilityFocus);
      });
    });
  }

  function mobilityPanelSignature(report) {
    const m = report.mobility;
    // Só estrutura/trânsito: saldo e repartição mudam a cada tick e
    // remontar o painel desanexaria os botões no meio do clique.
    return [
      m.stopsBuilt, m.activeLines, m.busesCirculating,
      m.congestion.status, m.congestion.peak.isPeak,
      m.stops.map((stop) => stop.level).join(','),
      m.lines.map((line) => `${line.buses}:${line.size.id}`).join(','),
      m.tracks.map((t) => t.level).join(','),
    ].join('|');
  }

  function renderMobilityPanel({ preserveScroll = false } = {}) {
    const report = callbacks.getMobilityReport?.();
    if (!report) return;
    mobilitySignature = mobilityPanelSignature(report);
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-mobility');
    showPanel('mobilidade', mobilityHtml(report));
    bindMobilityActions();
    panel.scrollTop = scroll;
  }

  function openMobilityPanel() {
    closeBuildMenu({ notify: false });
    closeDecorMenu({ notify: false });
    if (openPanelId === 'mobilidade') {
      closePanel();
      return;
    }
    renderMobilityPanel();
  }

  function updateMobilityPanel(force = false) {
    if (openPanelId !== 'mobilidade' || (panelButtonHover && !force)) return;
    const report = callbacks.getMobilityReport?.();
    if (!report) return;
    if (mobilityPanelSignature(report) === mobilitySignature) return;
    renderMobilityPanel({ preserveScroll: true });
  }

  // ── Central de Mercado (Etapa 24) ──────────────────────────────────────
  // Concorrência regional com abas. Re-renderiza só quando a estrutura
  // muda (aba, campanha, prêmio, posição) — números do tick não desanexam
  // botões no meio do clique.
  let competitionTab = 'visao';
  let competitionSignature = '';

  function competitionPanelSignature(report) {
    return [
      competitionTab,
      Math.round(report.flow.sharePercent),
      report.ranking.playerPosition,
      report.campaigns.map((c) => `${c.active ? 1 : 0}:${c.cooldownMinutes > 0 ? 1 : 0}:${c.afford ? 1 : 0}:${c.gaps.length}`).join(','),
      report.events.map((e) => `${e.claimed ? 1 : 0}:${e.winning ? 1 : 0}`).join(','),
      report.rivals.map((r) => r.position).join(','),
      report.history.length,
    ].join('|');
  }

  function renderCompetitionPanel({ preserveScroll = false } = {}) {
    const report = callbacks.getCompetitionReport?.();
    if (!report) return;
    competitionSignature = competitionPanelSignature(report);
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-competition');
    showPanel('mercado', competitionPanelHtml(report, competitionTab));
    panelBody.querySelectorAll('[data-competition-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        competitionTab = btn.dataset.competitionTab;
        renderCompetitionPanel();
      });
    });
    panelBody.querySelectorAll('[data-competition-campaign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onCompetitionAction?.('campaign', btn.dataset.competitionCampaign);
      });
    });
    panelBody.querySelectorAll('[data-competition-claim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onCompetitionAction?.('claim', btn.dataset.competitionClaim);
      });
    });
    panelBody.querySelectorAll('[data-competition-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onCompetitionRoute?.(btn.dataset.competitionRoute);
      });
    });
    panel.scrollTop = scroll;
  }

  function openCompetitionPanel(tab = null) {
    closeBuildMenu({ notify: false });
    closeDecorMenu({ notify: false });
    if (tab) competitionTab = tab;
    if (openPanelId === 'mercado' && !tab) {
      closePanel();
      return;
    }
    renderCompetitionPanel();
  }

  function updateCompetitionPanel(force = false) {
    if (openPanelId !== 'mercado' || (panelButtonHover && !force)) return;
    const report = callbacks.getCompetitionReport?.();
    if (!report) return;
    if (!force && competitionPanelSignature(report) === competitionSignature) return;
    renderCompetitionPanel({ preserveScroll: true });
  }

  // ── Central de Relacionamento (Etapa 25) ───────────────────────────────
  // Mesmo padrão da Central de Mercado: re-renderiza só quando a estrutura
  // muda (aba, presença, benefício, evento, oportunidade, avaliação nova).
  let specialTab = 'visitantes';
  let specialSignature = '';

  function specialPanelSignature(report) {
    return [
      specialTab,
      report.present.map((p) => p.def.id).join(','),
      report.people.map((p) => `${p.visits}:${p.tier.id}:${p.unlocked ? 1 : 0}`).join(','),
      report.program.benefits.map((b) => `${b.active ? 1 : 0}:${b.afford ? 1 : 0}:${b.gaps.length}`).join(','),
      report.events.map((e) => `${e.active ? 1 : 0}:${e.cooldownMinutes > 0 ? 1 : 0}:${e.afford ? 1 : 0}:${e.gaps.length}`).join(','),
      report.opportunities.map((o) => `${o.id}:${o.ready ? 1 : 0}`).join(','),
      report.reviews.length,
      report.history.length,
    ].join('|');
  }

  function renderSpecialPanel({ preserveScroll = false } = {}) {
    const report = callbacks.getSpecialReport?.();
    if (!report) return;
    specialSignature = specialPanelSignature(report);
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-competition');
    showPanel('clientes', specialVisitorsPanelHtml(report, specialTab));
    panelBody.querySelectorAll('[data-special-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        specialTab = btn.dataset.specialTab;
        renderSpecialPanel();
      });
    });
    panelBody.querySelectorAll('[data-special-benefit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSpecialAction?.('benefit', btn.dataset.specialBenefit);
      });
    });
    panelBody.querySelectorAll('[data-special-event]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSpecialAction?.('event', btn.dataset.specialEvent);
      });
    });
    panelBody.querySelectorAll('[data-special-claim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSpecialAction?.('claim', btn.dataset.specialClaim);
      });
    });
    panelBody.querySelectorAll('[data-special-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSpecialRoute?.(btn.dataset.specialRoute);
      });
    });
    panel.scrollTop = scroll;
  }

  function openSpecialPanel(tab = null) {
    closeBuildMenu({ notify: false });
    closeDecorMenu({ notify: false });
    if (tab) specialTab = tab;
    if (openPanelId === 'clientes' && !tab) {
      closePanel();
      return;
    }
    renderSpecialPanel();
  }

  function updateSpecialPanel(force = false) {
    if (openPanelId !== 'clientes' || (panelButtonHover && !force)) return;
    const report = callbacks.getSpecialReport?.();
    if (!report) return;
    if (!force && specialPanelSignature(report) === specialSignature) return;
    renderSpecialPanel({ preserveScroll: true });
  }

  // ── Central de Eventos (Etapa 26) ──────────────────────────────────────
  // Mesmo padrão estrutural: re-renderiza só quando aba/seleção/organização/
  // objetivo/cosmético muda — o tick não desanexa botões no meio do clique.
  let seasonalTab = 'calendario';
  let seasonalSelectedId = null;
  let seasonalSignature = '';

  function seasonalPanelSignature(report) {
    const org = report.organized;
    return [
      seasonalTab, seasonalSelectedId ?? '',
      report.date.label,
      org ? `${org.def.id}:${org.tier.id}:${org.inWindow ? 1 : 0}:${org.edition?.objectiveMet ? 1 : 0}:${org.edition?.rewardClaimed ? 1 : 0}:${org.activity ? 1 : 0}` : '',
      report.current.map((c) => `${c.def.id}:${c.canOrganize ? 1 : 0}`).join(','),
      report.upcoming.slice(0, 4).map((c) => `${c.def.id}:${c.canOrganize ? 1 : 0}`).join(','),
      report.cosmetics.map((c) => `${c.unlocked ? 1 : 0}${c.equipped ? 1 : 0}`).join(''),
      report.pending.map((p) => p.key).join(','),
      report.history.length,
      // Sem saldo na assinatura: dinheiro mexendo a cada tick destacaria
      // os botões no meio do toque (custo/afford atualiza ao agir/trocar aba).
    ].join('|');
  }

  function renderSeasonalPanel({ preserveScroll = false } = {}) {
    const report = callbacks.getSeasonalReport?.();
    if (!report) return;
    if (!seasonalSelectedId) {
      seasonalSelectedId = report.organized?.def.id
        ?? report.current[0]?.def.id ?? report.upcoming[0]?.def.id ?? null;
    }
    seasonalSignature = seasonalPanelSignature(report);
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-competition');
    showPanel('eventos', seasonalPanelHtml(report, seasonalTab, seasonalSelectedId));
    panelBody.querySelectorAll('[data-seasonal-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        seasonalTab = btn.dataset.seasonalTab;
        renderSeasonalPanel();
      });
    });
    panelBody.querySelectorAll('[data-seasonal-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        seasonalSelectedId = btn.dataset.seasonalSelect;
        seasonalTab = 'evento';
        renderSeasonalPanel();
      });
    });
    panelBody.querySelectorAll('[data-seasonal-organize]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [eventId, tierId] = btn.dataset.seasonalOrganize.split(':');
        callbacks.onSeasonalAction?.('organize', { eventId, tierId });
      });
    });
    panelBody.querySelector('[data-seasonal-activity]')?.addEventListener('click', () => {
      callbacks.onSeasonalAction?.('activity', {});
    });
    panelBody.querySelector('[data-seasonal-campaign]')?.addEventListener('click', () => {
      callbacks.onSeasonalAction?.('campaign', {});
    });
    panelBody.querySelectorAll('[data-seasonal-claim]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSeasonalAction?.('claim', { key: btn.dataset.seasonalClaim });
      });
    });
    panelBody.querySelectorAll('[data-seasonal-cosmetic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onSeasonalAction?.('cosmetic', { cosmeticId: btn.dataset.seasonalCosmetic });
      });
    });
    panel.scrollTop = scroll;
  }

  function openSeasonalPanel(tab = null) {
    closeBuildMenu({ notify: false });
    closeDecorMenu({ notify: false });
    if (tab) seasonalTab = tab;
    if (openPanelId === 'eventos' && !tab) {
      closePanel();
      return;
    }
    renderSeasonalPanel();
  }

  function updateSeasonalPanel(force = false) {
    if (openPanelId !== 'eventos' || (panelButtonHover && !force)) return;
    const report = callbacks.getSeasonalReport?.();
    if (!report) return;
    if (!force && seasonalPanelSignature(report) === seasonalSignature) return;
    renderSeasonalPanel({ preserveScroll: true });
  }

  // ── Painel de missões e conquistas (Prompt 08) ───────────────────────────
  // Abas Principais/Diárias/Conquistas com progresso real, recompensas e
  // resgate. A HUD só renderiza o relatório pronto (missions.js decide) e
  // devolve a intenção de resgatar. Atualização ao vivo mexe só nos textos/
  // barras de progresso; re-renderiza quando algum estado muda (pronta,
  // resgatada, virada do dia) para nunca destacar um botão no meio do clique.
  let missionsTab = 'principais';
  let missionsSignature = '';
  const MISSION_TABS = [
    { id: 'principais', label: 'Principais' },
    { id: 'diarias', label: 'Diárias' },
    { id: 'conquistas', label: 'Conquistas' },
  ];
  const ACHIEVEMENT_CATEGORY_LABEL = {
    construcao: 'Construção', economia: 'Economia', visitantes: 'Visitantes',
    expansao: 'Expansão', funcionarios: 'Funcionários', reputacao: 'Reputação',
    offline: 'Ganhos offline', decoracao: 'Decoração',
    infraestrutura: 'Infraestrutura', arquitetura: 'Arquitetura e andares',
    entretenimento: 'Entretenimento e atrações', administracao: 'Administração e departamentos',
    marketing: 'Marketing e campanhas', qualidade: 'Segurança, limpeza e manutenção',
    comercial: 'Marcas, contratos e âncoras', financas: 'Finanças e crédito',
    estoque: 'Produtos e estoque', carreira: 'Carreira e treinamento',
    mobilidade: 'Mobilidade e transporte',
    concorrencia: 'Concorrência e mercado regional',
    relacionamento: 'Clientes VIP e relacionamento',
  };

  function missionProgressText(entry) {
    if (entry.format === 'money') {
      return `${formatMoney(Math.min(entry.current, entry.target))} / ${formatMoney(entry.target)}`;
    }
    if (entry.format === 'moneyPerMin') {
      return `${formatMoneyPerMin(Math.min(entry.current, entry.target))} / ${formatMoneyPerMin(entry.target)}`;
    }
    const current = Math.min(Math.floor(entry.current), entry.target);
    return `${current.toLocaleString('pt-BR')} / ${entry.target.toLocaleString('pt-BR')}`;
  }

  function missionRewardText(entry) {
    const parts = [];
    if (entry.reward.money > 0) parts.push(formatMoney(entry.reward.money));
    if (entry.reward.xp > 0) parts.push(`+${entry.reward.xp} XP`);
    if (entry.reward.decor) parts.push('Troféu do Complexo');
    return parts.join(' · ') || '—';
  }

  function missionCardHtml(entry, kind, { featured = false } = {}) {
    const statusLabel = entry.status === 'claimed'
      ? 'Concluída ✓'
      : entry.status === 'ready'
        ? 'Pronta para resgatar'
        : entry.status === 'upcoming' ? 'Em breve' : 'Em andamento';
    return `
    <article class="mission-card is-${entry.status} ${featured ? 'is-featured' : ''}"
      data-mission-card="${kind}:${entry.id}">
      <span class="mission-icon">${ICONS[entry.icon] ?? ICONS.target}</span>
      <div class="mission-body">
        <div class="mission-head">
          <strong>${entry.title}</strong>
          ${entry.difficultyLabel ? `<span class="mission-diff is-${entry.difficulty}">${entry.difficultyLabel}</span>` : ''}
          <span class="mission-status">${statusLabel}</span>
        </div>
        <small class="mission-desc">${entry.description}</small>
        <div class="progress-track mission-track" role="progressbar"
          aria-label="Progresso: ${entry.title}" aria-valuemin="0" aria-valuemax="100"
          aria-valuenow="${Math.round(entry.percent)}">
          <span class="progress-fill" data-progress-fill style="width:${Math.round(entry.percent)}%"></span>
        </div>
        <div class="mission-foot">
          <small data-progress-text>${missionProgressText(entry)}</small>
          <small class="mission-reward">${missionRewardText(entry)}</small>
          ${entry.status === 'ready'
            ? `<button class="staff-btn is-buy mission-claim" data-claim-mission="${kind}:${entry.id}">Resgatar</button>`
            : ''}
        </div>
      </div>
    </article>`;
  }

  function missionsPanelHtml(report) {
    const readyIn = (entries) => entries.filter((e) => e.status === 'ready').length;
    const tabReady = {
      principais: readyIn(report.main),
      diarias: readyIn(report.daily),
      conquistas: readyIn(report.achievements),
    };
    let body = '';
    if (missionsTab === 'principais') {
      const current = report.main.find((m) => m.status === 'active' || m.status === 'ready');
      const upcoming = report.main.filter((m) => m.status === 'upcoming').slice(0, 4);
      const claimed = report.main.filter((m) => m.status === 'claimed');
      body = `
        ${current
          ? `<h3 class="finance-title">Missão atual</h3>${missionCardHtml(current, 'main', { featured: true })}`
          : '<p class="automation-line is-complete">Todas as missões principais concluídas. O complexo é seu!</p>'}
        ${upcoming.length ? `<h3 class="finance-title">A seguir</h3>
          <div class="mission-list">${upcoming.map((m) => missionCardHtml(m, 'main')).join('')}</div>` : ''}
        ${claimed.length ? `<h3 class="finance-title">Concluídas (${claimed.length}/${report.mainTotal})</h3>
          <div class="mission-list is-compact">${claimed.map((m) => missionCardHtml(m, 'main')).join('')}</div>` : ''}
        <p class="panel-note">As missões principais acompanham o crescimento do shopping, uma de cada vez. O progresso é real e retroativo: o que você já fez conta.</p>`;
    } else if (missionsTab === 'diarias') {
      body = `
        <div class="mission-list">${report.daily.map((m) => missionCardHtml(m, 'daily')).join('')}</div>
        <p class="panel-note">Três missões novas a cada dia (fácil, média e difícil), com metas do tamanho do seu shopping. Missão não cumprida expira na virada do dia, sem punição.</p>`;
    } else {
      const categories = [...new Set(report.achievements.map((a) => a.category))];
      body = categories.map((category) => `
        <h3 class="finance-title">${ACHIEVEMENT_CATEGORY_LABEL[category] ?? category}</h3>
        <div class="mission-list">${report.achievements
          .filter((a) => a.category === category)
          .map((a) => missionCardHtml(a, 'achievement')).join('')}</div>`).join('')
        + '<p class="panel-note">Conquistas são permanentes: cumpriu, fica pronta para resgatar uma única vez e registrada para sempre.</p>';
    }
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.missoes}</span>
        <div>
          <h2>Missões e conquistas</h2>
          <small class="panel-subtitle">${report.readyCount > 0
            ? `${report.readyCount} recompensa(s) esperando resgate`
            : 'Nenhuma recompensa esperando'} · +${report.bonusXp} XP bônus acumulado</small>
        </div>
        <span class="panel-badge panel-badge-open">${report.mainClaimed}/${report.mainTotal} principais</span>
      </div>
      <div class="build-tabs mission-tabs" role="tablist" aria-label="Tipos de missão">
        ${MISSION_TABS.map((tab) => `
          <button role="tab" data-mission-tab="${tab.id}"
            class="${missionsTab === tab.id ? 'is-selected' : ''}"
            aria-selected="${missionsTab === tab.id}">${tab.label}${tabReady[tab.id] ? ` <span class="tab-badge">${tabReady[tab.id]}</span>` : ''}</button>`).join('')}
      </div>
      ${body}`;
  }

  function missionsReportSignature(report) {
    const statuses = (entries) => entries.map((e) => `${e.id}:${e.status}`).join(',');
    return [missionsTab, report.dailyDateKey, report.readyCount,
      statuses(report.main), statuses(report.daily), statuses(report.achievements),
    ].join('|');
  }

  function renderMissionsPanel({ preserveScroll = false } = {}) {
    const report = callbacks.getMissionsReport?.();
    if (!report) return;
    missionsSignature = missionsReportSignature(report);
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-missions');
    showPanel('missoes', missionsPanelHtml(report));
    panelBody.querySelectorAll('[data-mission-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        missionsTab = btn.dataset.missionTab;
        renderMissionsPanel();
      });
    });
    panelBody.querySelectorAll('[data-claim-mission]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [kind, id] = btn.dataset.claimMission.split(':');
        callbacks.onClaimMission?.(kind, id);
      });
    });
    panel.scrollTop = scroll;
  }

  function openMissionsPanel(tab = null) {
    closeBuildMenu({ notify: false });
    if (tab) missionsTab = tab;
    if (openPanelId === 'missoes' && !tab) {
      closePanel();
      return;
    }
    renderMissionsPanel();
  }

  function updateMissionsPanel() {
    if (openPanelId !== 'missoes') return;
    const report = callbacks.getMissionsReport?.();
    if (!report) return;
    if (missionsReportSignature(report) !== missionsSignature) {
      renderMissionsPanel({ preserveScroll: true });
      return;
    }
    const entries = {
      main: report.main, daily: report.daily, achievement: report.achievements,
    };
    panelBody.querySelectorAll('[data-mission-card]').forEach((card) => {
      const [kind, id] = card.dataset.missionCard.split(':');
      const entry = entries[kind]?.find((e) => e.id === id);
      if (!entry) return;
      const fill = card.querySelector('[data-progress-fill]');
      if (fill) fill.style.width = `${Math.round(entry.percent)}%`;
      const text = card.querySelector('[data-progress-text]');
      if (text) text.textContent = missionProgressText(entry);
    });
  }

  /** Selo de recompensas esperando no botão Missões da barra inferior. */
  function setMissionBadge(count) {
    const badge = root.querySelector('[data-mission-badge]');
    if (!badge) return;
    badge.hidden = !(count > 0);
    badge.textContent = count > 9 ? '9+' : String(count);
    const button = root.querySelector('[data-action="missoes"]');
    if (button) {
      button.setAttribute('aria-label', count > 0
        ? `Missões — ${count} recompensa(s) esperando resgate`
        : 'Missões');
    }
  }


  // ── Painel de reputação (Prompt 09) ──────────────────────────────────────
  // Reputação 0–100 com categoria e progresso, satisfação dos visitantes,
  // popularidade e efeito no fluxo, fatores com pontos/teto, avaliação das
  // lojas ordenada, pontos positivos, o que melhorar (dicas dos dados
  // reais) e desbloqueios da categoria. A HUD só renderiza o relatório
  // pronto de reputation.js (via main.js).
  let reputationSignature = '';
  const starsText = (stars) => {
    const filled = Math.round(stars);
    return '★'.repeat(filled) + '☆'.repeat(Math.max(0, 5 - filled));
  };
  const factorBar = (points, max) => `
    <span class="progress-track factor-track" aria-hidden="true">
      <span class="progress-fill" style="width:${Math.round(Math.min(1, points / max) * 100)}%"></span>
    </span>`;

  function reputationPanelHtml(report) {
    const cat = report.category;
    const next = report.nextCategory;
    const factorRows = report.factors.map((f) => `
      <div class="factor-row">
        <span class="factor-main"><strong>${f.label}</strong><small>${f.detail}</small>${factorBar(f.points, f.max)}</span>
        <span class="factor-points">${f.points.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}<small>/${f.max}</small></span>
      </div>`).join('');
    const satisfactionRows = report.satisfaction.components.map((c) => `
      <div class="factor-row">
        <span class="factor-main"><strong>${c.label}</strong><small>${c.detail}</small>${factorBar(c.score, 100)}</span>
        <span class="factor-points">${Math.round(c.score)}<small>/100</small></span>
      </div>`).join('');
    const ratingRows = report.ratings.map((r) => `
      <div class="factor-row">
        <span class="factor-main"><strong>${r.name}</strong><small>${starsText(r.stars)} ${r.stars.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} · satisfação ${Math.round(r.satisfaction)}/100</small>${factorBar(r.score, 100)}</span>
        <span class="factor-points">${Math.round(r.score)}<small>/100</small></span>
      </div>`).join('');
    const categoryRows = report.categories.map((c) => `
      <div class="category-row ${c.current ? 'is-current' : ''} ${c.reached ? 'is-reached' : ''}">
        <span class="category-dot">${c.reached ? '✓' : c.min}</span>
        <span class="category-main"><strong>${c.label}</strong><small>${c.blurb}${c.decor ? ` Decoração: ${c.decor.label}.` : ''}</small></span>
        <span class="category-min">${c.min}+</span>
      </div>`).join('');
    const pop = report.popularity;
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.reputation}</span>
        <div>
          <h2>Reputação ${Math.round(report.score)}/100</h2>
          <small class="panel-subtitle">${starsText(report.stars)} ${report.stars.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} · categoria <strong>${cat.label}</strong></small>
        </div>
        <span class="panel-badge panel-badge-open">${cat.label}</span>
      </div>
      <div class="reputation-meter" role="progressbar" aria-label="Reputação do shopping"
        aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(report.score)}">
        <span class="reputation-meter-fill" style="width:${Math.round(report.score)}%"></span>
        ${report.categories.slice(1).map((c) => `<span class="reputation-tick" style="left:${c.min}%" title="${c.label} (${c.min}+)"></span>`).join('')}
      </div>
      ${next
        ? `${progressBar(report.progressToNext * 100, `Progresso para ${next.label}`)}
           <small class="upgrade-progress-label">Faltam ${next.missing.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} pontos para <strong>${next.label}</strong>${next.decor ? ` — libera a decoração ${next.decor.label}` : ''}. Alvo com o shopping atual: ${Math.round(report.target)}/100 (a reputação caminha até lá aos poucos).</small>`
        : `<p class="automation-line is-complete">Categoria máxima alcançada: o shopping é a referência comercial. Alvo atual: ${Math.round(report.target)}/100.</p>`}
      <div class="store-stats reputation-summary">
        <div><small>Satisfação dos visitantes</small><strong>${Math.round(report.satisfaction.score)}/100</strong></div>
        <div><small>Popularidade</small><strong>${Math.round(pop.score)}/100</strong></div>
        <div><small>Efeito no fluxo</small><strong>${pop.trafficPercent >= 0 ? '+' : ''}${pop.trafficPercent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</strong></div>
        <div><small>Visitantes estimados</small><strong>${pop.footTrafficPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min</strong></div>
        <div><small>Atração da popularidade</small><strong>${pop.extraVisitorsPerMin >= 0 ? '+' : ''}${pop.extraVisitorsPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min</strong></div>
        <div><small>Avaliação média das lojas</small><strong>${Math.round(report.averageRating)}/100</strong></div>
      </div>
      ${report.customerFlow ? `<h3 class="finance-title">Clientes por minuto: a conta aberta (${report.customerFlow.totalPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min entrando)</h3>
      <div class="factor-list">${report.customerFlow.parts.map((part) => `
        <div class="factor-row">
          <span class="factor-main"><strong>${part.label}</strong><small>${part.detail}</small></span>
          <span class="factor-points">${part.value >= 0 ? '+' : '−'}${Math.abs(part.value).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}<small>/min</small></span>
        </div>`).join('')}
        <div class="factor-row">
          <span class="factor-main"><strong>Total entrando · atendidos · esperando</strong><small>Mais lojas, marketing ativo e beleza aumentam a conta; estacionamento cheio e qualidade baixa freiam.</small></span>
          <span class="factor-points">${report.customerFlow.totalPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} · ${report.customerFlow.servedPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} · ${report.customerFlow.waitingPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}<small>/min</small></span>
        </div>
      </div>` : ''}
      <h3 class="finance-title">O que forma a reputação (alvo ${Math.round(report.target)}/100)</h3>
      <div class="factor-list">${factorRows}</div>
      <h3 class="finance-title">Pontos positivos</h3>
      ${factsList(report.tips.positives)}
      <h3 class="finance-title">O que melhorar</h3>
      ${factsList(report.tips.improvements)}
      <h3 class="finance-title">Satisfação dos visitantes (${Math.round(report.satisfaction.score)}/100)</h3>
      <div class="factor-list">${satisfactionRows}</div>
      <h3 class="finance-title">Avaliação das lojas</h3>
      <div class="factor-list">${ratingRows}</div>
      ${report.beauty ? `<h3 class="finance-title">Beleza e decoração (${Math.round(report.beauty.beauty.score)}/100)</h3>
      <div class="factor-list">${report.beauty.beauty.components.map((c) => `
        <div class="factor-row">
          <span class="factor-main"><strong>${c.label}</strong><small>${c.detail}</small>${factorBar(c.points, c.max)}</span>
          <span class="factor-points">${c.points.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}<small>/${c.max}</small></span>
        </div>`).join('')}</div>
      ${factsList([
        `Efeitos atuais da beleza: +${report.beauty.satisfactionBonus.toLocaleString('pt-BR')} pontos de satisfação dos visitantes e +${report.beauty.popularityBonus.toLocaleString('pt-BR')} de popularidade (tetos de +6 cada).`,
        `${report.beauty.beauty.placedCount} decoração(ões) colocada(s) em ${report.beauty.beauty.areaCount} área(s) — setor decorado também vende até +5% nas lojas dele.`,
      ])}
      <div class="store-actions"><button class="soft-button" data-open-decor>${ICONS.decorar} Abrir catálogo Decorar</button></div>` : ''}
      <h3 class="finance-title">Categorias e desbloqueios</h3>
      <div class="category-list">${categoryRows}</div>
      <p class="panel-note">A reputação sobe gradualmente com o shopping funcionando bem — construir, evoluir e cuidar das equipes move o alvo, e a pontuação acompanha em minutos de jogo. Com o jogo fechado ela não cai: ninguém precisa ficar conectado para manter a fama. Decorações de categoria ficam para sempre no mapa.</p>`;
  }

  function renderReputationPanel({ preserveScroll = false } = {}) {
    const report = callbacks.getReputationReport?.();
    if (!report) return;
    reputationSignature = [
      Math.round(report.score * 2), Math.round(report.target),
      report.category.id, Math.round(report.satisfaction.score),
      Math.round(report.popularity.score),
      report.ratings.map((r) => Math.round(r.score)).join(','),
      Math.round(report.beauty?.beauty.score ?? 0),
      Math.round((report.customerFlow?.totalPerMin ?? 0) * 2),
    ].join('|');
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-reputation');
    showPanel('reputacao', reputationPanelHtml(report));
    panel.scrollTop = scroll;
  }

  function openReputationPanel() {
    closeBuildMenu({ notify: false });
    if (openPanelId === 'reputacao') {
      closePanel();
      return;
    }
    renderReputationPanel();
  }

  /** Atualização ao vivo sem remontar a cada tick (só quando algo muda). */
  function updateReputationPanel() {
    if (openPanelId !== 'reputacao') return;
    const report = callbacks.getReputationReport?.();
    if (!report) return;
    const signature = [
      Math.round(report.score * 2), Math.round(report.target),
      report.category.id, Math.round(report.satisfaction.score),
      Math.round(report.popularity.score),
      report.ratings.map((r) => Math.round(r.score)).join(','),
      Math.round(report.beauty?.beauty.score ?? 0),
      Math.round((report.customerFlow?.totalPerMin ?? 0) * 2),
    ].join('|');
    if (signature !== reputationSignature) {
      renderReputationPanel({ preserveScroll: true });
    }
  }


  // ── Entretenimento, atrações e eventos (Etapa 14) ────────────────────────
  let entertainmentTab = 'atracoes';
  const eventBanner = root.querySelector('[data-event-banner]');
  function formatRemaining(ms) {
    const totalSeconds = Math.max(0, Math.round(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }
  function updateEventBanner(info) {
    if (!info) {
      eventBanner.hidden = true;
      eventBanner.textContent = '';
      return;
    }
    eventBanner.hidden = false;
    eventBanner.innerHTML = `${ICONS[info.icon] ?? ICONS.spark} <strong>${info.name}</strong> · ${formatRemaining(info.remainingMs)} restantes · objetivo ${Math.round(info.percent)}%${info.rewardClaimed ? ' · recompensa recebida' : ''}`;
  }
  eventBanner.addEventListener('click', () => openEntertainmentPanel('eventos'));
  root.querySelector('[data-entertainment-open]')?.addEventListener('click', () => {
    closeBuildMenu({ notify: false });
    openEntertainmentPanel();
  });

  function entertainmentHtml(report) {
    const d = report.diversity;
    const tabs = `
      <div class="mission-tabs" role="tablist" aria-label="Entretenimento">
        <button role="tab" data-entertainment-tab="atracoes" class="${entertainmentTab === 'atracoes' ? 'is-selected' : ''}">Atrações</button>
        <button role="tab" data-entertainment-tab="eventos" class="${entertainmentTab === 'eventos' ? 'is-selected' : ''}">Eventos especiais${report.events.active ? ' · ativo' : ''}</button>
      </div>`;
    const head = `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.entertainment}</span>
        <div>
          <h2>Entretenimento</h2>
          <small class="panel-subtitle">${d.count} atração(ões) em ${d.groupCount} frente(s) · diversidade ${d.score}/100</small>
        </div>
        <span class="panel-badge panel-badge-open">${report.attractionSharePercent.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% da receita</span>
      </div>
      <p class="panel-note">Atrações complementam as lojas: seguram o visitante (permanência média ~${d.avgStayMinutes || 0} min${d.stayBonusMinutes ? `, +${d.stayBonusMinutes} min pela diversidade` : ''}), puxam fluxo (+${Math.round(d.trafficBonus * 100)}%), satisfação (+${d.satisfactionBonus.toLocaleString('pt-BR')}) e popularidade (+${d.popularityBonus.toLocaleString('pt-BR')}), sempre com teto. Ingressos: ${formatMoneyPerMin(report.attractionRevenuePerMin)} de ${formatMoneyPerMin(report.salesPerMin)} em vendas.</p>
      ${tabs}`;
    if (entertainmentTab === 'eventos') {
      const ev = report.events;
      const activeHtml = ev.active ? `
        <article class="mission-card is-featured">
          <span class="mission-icon">${ICONS[ev.active.def.icon] ?? ICONS.spark}</span>
          <div class="mission-body">
            <strong>${ev.active.def.name} — acontecendo agora</strong>
            <small>${formatRemaining(ev.active.remainingMs)} restantes · fluxo +${Math.round(ev.active.def.trafficBonus * 100)}% · popularidade +${ev.active.def.popularityBonus}</small>
            <small>Objetivo: ${Math.floor(ev.active.progress).toLocaleString('pt-BR')} / ${ev.active.target.toLocaleString('pt-BR')} ${ev.active.def.objective.label}</small>
            <span class="progress-track factor-track"><span class="progress-fill" style="width:${Math.round(ev.active.percent)}%"></span></span>
            <small>${ev.active.rewardClaimed
              ? `Recompensa já recebida: ${formatMoney(ev.active.def.reward.money)} e +${ev.active.def.reward.xp} XP`
              : `Recompensa ao cumprir: ${formatMoney(ev.active.def.reward.money)} e +${ev.active.def.reward.xp} XP`}</small>
          </div>
        </article>` : '';
      const cooldownHtml = !ev.active && ev.cooldownRemainingMs > 0
        ? `<p class="panel-note">A equipe de eventos está descansando: próximo evento em ${formatRemaining(ev.cooldownRemainingMs)}.</p>`
        : '';
      const cards = ev.events.map(({ def, gaps, target, status }) => `
        <article class="mission-card ${status === 'ativo' ? 'is-featured' : ''}" data-event-card="${def.id}">
          <span class="mission-icon">${ICONS[def.icon] ?? ICONS.spark}</span>
          <div class="mission-body">
            <strong>${def.name}</strong>
            <small>${def.description}</small>
            <small>Custo ${formatMoney(def.cost)} · dura ${def.durationMinutes} min · fluxo +${Math.round(def.trafficBonus * 100)}% · popularidade +${def.popularityBonus}</small>
            <small>Objetivo: ${target.toLocaleString('pt-BR')} ${def.objective.label} → ${formatMoney(def.reward.money)} e +${def.reward.xp} XP</small>
            ${gaps.length ? `<small class="build-requirement">${ICONS.lock} Exige: ${gaps.join(', ')}</small>` : ''}
            ${status === 'sem-saldo' ? '<small class="build-requirement">Saldo insuficiente</small>' : ''}
            ${status === 'outro-ativo' ? '<small>Outro evento está acontecendo</small>' : ''}
            ${status === 'resfriamento' ? '<small>Em resfriamento entre eventos</small>' : ''}
          </div>
          <button class="build-choose mission-claim" data-start-event="${def.id}" ${status !== 'disponivel' ? 'disabled' : ''}>
            ${status === 'ativo' ? 'Acontecendo' : 'Iniciar evento'}
          </button>
        </article>`).join('');
      return `${head}${activeHtml}${cooldownHtml}
        <h3 class="finance-title">Eventos disponíveis</h3>
        <div class="mission-list">${cards}</div>
        <p class="panel-note">Eventos completados: ${ev.stats.eventsCompleted} · recompensas pagas: ${formatMoney(ev.stats.eventRewards)}. Expirar sem cumprir o objetivo não pune — só perde a recompensa. Resfriamento entre eventos para a festa não virar rotina.</p>`;
    }
    const builtHtml = report.built.length ? report.built.map((a) => `
      <article class="mission-card" data-attraction-card="${a.storeId}">
        <span class="mission-icon">${ICONS[a.icon] ?? ICONS.film}</span>
        <div class="mission-body">
          <strong>${a.name}</strong>
          <small>${a.kind} · ${a.groupLabel} · nível ${a.level}${a.floorLabel ? ` · ${a.floorLabel}` : ''}</small>
          <small>Receita ${formatMoneyPerMin(a.salesPerMin)} · ${a.visitorsPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} visitantes/min · satisfação ${Math.round(a.satisfaction)}/100</small>
          <small>Ocupação ${Math.round(a.occupancy)}/${Math.round(a.sessionCapacity)} (${Math.round(a.occupancyPercent)}%) · fila ${Math.round(a.queueVisitors)} · espera ${a.waitMinutes < 1 ? 'sem espera' : `~${a.waitMinutes.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} min`} · ingresso ${formatMoney(a.ticketPrice)} · sessão ~${a.sessionMinutes} min</small>
          <span class="progress-track factor-track"><span class="progress-fill" style="width:${Math.round(a.occupancyPercent)}%"></span></span>
        </div>
        <button class="build-choose mission-claim" data-open-attraction="${a.storeId}">Gerenciar</button>
      </article>`).join('')
      : '<p class="panel-note">Nenhuma atração ainda. Comece pelo Parque Arco-Íris (2 estabelecimentos) ou pela Praça Sabor &amp; Arte (shopping nível 2) na aba Atrações do Construir.</p>';
    const availableHtml = report.available.map((a) => `
      <article class="mission-card" data-attraction-available="${a.def.id}">
        <span class="mission-icon">${ICONS[a.icon] ?? ICONS.film}</span>
        <div class="mission-body">
          <strong>${a.def.name}</strong>
          <small>${a.def.kind} · ${a.groupLabel} · ${formatMoney(a.def.cost)}</small>
          <small>${a.sessionCapacity} visitantes/sessão · sessão ~${a.sessionMinutes} min · ingresso ${formatMoney(a.ticketPrice)} · equipe base ${a.def.staffBase}</small>
          <small>${a.status === 'bloqueada' || a.status === 'andar-bloqueado'
            ? `${ICONS.lock} ${a.requirement}`
            : a.status === 'construida' ? 'Já construída neste pavimento (filial em outro andar é possível)'
            : a.status === 'sem-saldo' ? 'Saldo insuficiente'
            : a.status === 'sem-lote' ? 'Nenhum lote livre neste pavimento'
            : 'Pronta para construir'}</small>
        </div>
        <button class="build-choose mission-claim" data-build-attraction="${a.def.id}" ${a.status !== 'disponivel' ? 'disabled' : ''}>Construir</button>
      </article>`).join('');
    return `${head}
      <h3 class="finance-title">Atrações construídas</h3>
      <div class="mission-list">${builtHtml}</div>
      <h3 class="finance-title">Catálogo de atrações</h3>
      <div class="mission-list">${availableHtml}</div>
      <p class="panel-note">Fila grande derruba a satisfação da atração: equipe maior, nível e melhorias especiais próprias (novas salas, mais pistas, novas máquinas…) aumentam a capacidade e fazem a fila andar.</p>`;
  }

  function bindEntertainmentActions() {
    panelBody.querySelectorAll('[data-entertainment-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        entertainmentTab = btn.dataset.entertainmentTab;
        renderEntertainmentPanel({ preserveScroll: false });
      });
    });
    panelBody.querySelectorAll('[data-start-event]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onStartEvent?.(btn.dataset.startEvent));
    });
    panelBody.querySelectorAll('[data-open-attraction]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onOpenAttraction?.(btn.dataset.openAttraction));
    });
    panelBody.querySelectorAll('[data-build-attraction]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onBuildAttraction?.(btn.dataset.buildAttraction));
    });
  }

  let entertainmentSignature = '';
  function entertainmentReportSignature(report) {
    return [
      entertainmentTab,
      report.built.map((a) => [
        a.storeId, Math.round(a.queueVisitors), Math.round(a.waitMinutes * 2),
        Math.round(a.occupancyPercent / 5), a.level,
      ].join(':')).join(','),
      report.available.map((a) => a.status).join(','),
      report.events.active
        ? `${report.events.active.def.id}:${Math.round(report.events.active.remainingMs / 5000)}:${Math.round(report.events.active.percent)}:${report.events.active.rewardClaimed}`
        : `sem-evento:${Math.round(report.events.cooldownRemainingMs / 5000)}`,
      report.events.events.map((e) => e.status).join(','),
    ].join('|');
  }
  function renderEntertainmentPanel({ preserveScroll = false } = {}) {
    const report = callbacks.getEntertainmentReport?.();
    if (!report) return;
    entertainmentSignature = entertainmentReportSignature(report);
    const scroll = preserveScroll ? panel.scrollTop : 0;
    openPanelId = null;
    panel.classList.add('panel-entertainment');
    showPanel('entretenimento', entertainmentHtml(report));
    panel.scrollTop = scroll;
    bindEntertainmentActions();
  }

  function openEntertainmentPanel(tab = null) {
    closeBuildMenu({ notify: false });
    closeDecorMenu();
    if (tab) entertainmentTab = tab;
    if (openPanelId === 'entretenimento' && !tab) {
      closePanel();
      return;
    }
    renderEntertainmentPanel();
  }

  /** Atualização ao vivo (fila/espera/evento) sem roubar o clique:
   * só remonta quando algo visível mudou (e nunca com o ponteiro num botão). */
  function updateEntertainmentPanel(force = false) {
    if (openPanelId !== 'entretenimento') return;
    if (!force && panelButtonHover) return;
    const report = callbacks.getEntertainmentReport?.();
    if (!report) return;
    if (!force
      && entertainmentReportSignature(report) === entertainmentSignature) return;
    renderEntertainmentPanel({ preserveScroll: true });
  }

  // ── Menu de construção ────────────────────────────────────────────────────
  // ── Expansão comercial (Etapa 18): marca, contrato e setores ─────────────
  const logoChipHtml = (brand, sizeClass = '') => (brand ? `
    <span class="brand-logo brand-logo-${brand.shape} ${sizeClass}" title="Logotipo de ${brand.name}"
      style="background:${brand.primary};border-color:${brand.secondary}">${brand.logo}</span>` : '');

  const contractEffectsText = (option) => [
    `aluguel ${option.scaledRentPercent >= 0 ? '+' : ''}${option.scaledRentPercent ?? Math.round((option.rentFactor - 1) * 100)}%`,
    `vendas ${option.scaledSalesPercent >= 0 ? '+' : ''}${option.scaledSalesPercent ?? Math.round((option.salesFactor - 1) * 100)}%`,
    `atração ${option.scaledAttractivenessPercent >= 0 ? '+' : ''}${option.scaledAttractivenessPercent ?? Math.round((option.attractivenessFactor - 1) * 100)}%`,
    (option.scaledSatisfactionPoints ?? option.satisfactionPoints) ? `satisfação +${(option.scaledSatisfactionPoints ?? option.satisfactionPoints).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}` : '',
  ].filter(Boolean).join(' · ');

  function contractOptionsHtml(options, actionAttr) {
    return `<div class="contract-options">${options.map((option) => `
      <article class="contract-option" data-contract-option="${option.id}">
        <strong>${option.name}</strong>
        <small>${option.description}</small>
        <small class="contract-effects">${contractEffectsText(option)} · ${option.durationMinutes} min de jogo</small>
        <small class="contract-fee">Instalação: <strong>${formatMoney(option.fee)}</strong>${option.discountPercent ? ` <span class="is-good">(−${option.discountPercent}%: ${option.improvementReasons.join('; ')})</span>` : ''}</small>
        ${option.projection ? `<small class="contract-projection">Projeção honesta: lucro ${formatMoneyPerMin(option.projection.netPerMin)} (${option.projection.deltaNetPerMin >= 0 ? '+' : '−'}${formatMoneyPerMin(Math.abs(option.projection.deltaNetPerMin))} vs. agora)${option.projection.paybackMinutes ? ` · instalação se paga em ~${Math.ceil(option.projection.paybackMinutes)} min` : ''}</small>` : ''}
        <button class="soft-button contract-sign" ${actionAttr}="${option.id}" ${option.canAfford === false ? 'disabled' : ''}>
          ${option.canAfford === false ? 'Sem saldo para a instalação' : option.actionLabel ?? 'Assinar contrato'}
        </button>
      </article>`).join('')}</div>`;
  }

  /** Seção comercial do painel da loja: marca, porte, prestígio e contrato. */
  function storeCommercialHtml(details) {
    const c = details.commercial;
    if (!c) return '';
    const contractLine = c.contract?.active
      ? `<p class="automation-line is-complete" data-contract-line>Contrato ativo: <strong>${c.contract.optionName}</strong> · restam ~${Math.ceil(c.contract.remainingMinutes)} min de jogo. Ao vencer, volta à condição base até renovar — a loja não fecha.</p>`
      : c.contract?.expired
        ? `<p class="automation-line" data-contract-line>Contrato vencido (${c.contract.optionName}) — a loja segue aberta na condição base. Renove para recuperar as vantagens${c.contract.improvement?.reasons?.length ? `; condições melhores disponíveis: ${c.contract.improvement.reasons.join('; ')}` : ''}.</p>`
        : c.contractRequired
          ? '<p class="automation-line" data-contract-line>Marca de prestígio: assine um contrato para liberar as vantagens comerciais dela.</p>'
          : '<p class="automation-line is-complete" data-contract-line>Marca comum: contrato é opcional — assine só se a projeção compensar.</p>';
    return `
      <div class="store-commercial" data-store-commercial>
        <div class="store-commercial-head">
          ${logoChipHtml(c.brand, 'brand-logo-large')}
          <div>
            <strong>${c.brand.name}</strong>
            <small>“${c.brand.slogan}”</small>
            <small>Porte ${c.size.label.toLowerCase()} · prestígio ${c.tier.label} (${c.brand.prestige}/100) · potencial comercial ${c.brand.potential}/100${c.anchor ? ' · <strong>loja âncora</strong>' : ''}</small>
          </div>
        </div>
        ${contractLine}
        ${contractOptionsHtml(c.contractOptions ?? [], 'data-sign-contract')}
      </div>`;
  }

  /** Escolha de contrato antes de posicionar uma marca de prestígio/âncora. */
  function openContractChoice(choice) {
    if (!choice) return;
    closeBuildMenu({ notify: false });
    openPanelId = null;
    const shown = showPanel('contrato', `
      <div class="panel-head">
        <span class="panel-icon panel-icon-store">${ICONS.store}</span>
        <div>
          <h2>Contrato com ${choice.brand.name}</h2>
          <small class="panel-subtitle">${choice.def.kind} · porte ${choice.size.label.toLowerCase()} · prestígio ${choice.tier.label} (${choice.brand.prestige}/100) · potencial ${choice.brand.potential}/100</small>
        </div>
        ${choice.anchor ? '<span class="panel-badge">Âncora</span>' : ''}
      </div>
      <p class="panel-note">“${choice.brand.slogan}” — marcas desse prestígio só entram com contrato. Compare as opções: a projeção usa a mesma economia do jogo, já com o contrato. Construção: <strong>${formatMoney(choice.def.cost)}</strong> + instalação de cada opção. Cancelar não cobra nada.</p>
      ${contractOptionsHtml(choice.options, 'data-contract-choice')}
      <div class="store-actions">
        <button class="soft-button" data-contract-cancel>Voltar sem assinar</button>
      </div>
    `);
    if (!shown) return;
    panelBody.querySelectorAll('[data-contract-choice]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onContractChoice?.(btn.dataset.contractChoice));
    });
    panelBody.querySelector('[data-contract-cancel]')?.addEventListener('click', () => {
      callbacks.onContractCancel?.();
    });
  }

  /** Painel de setores comerciais por categoria + âncoras e contratos. */
  function commercialPanelHtml(report) {
    const sectorCards = report.sectors.map((sector) => `
      <article class="commercial-sector" data-commercial-sector="${sector.category}">
        <div class="commercial-sector-head">
          <strong>${sector.label}</strong>
          <span class="commercial-development" title="Desenvolvimento do setor">${Math.round(sector.development)}/100</span>
        </div>
        <div class="commercial-bar"><i style="width:${Math.round(sector.development)}%"></i></div>
        <small>${sector.stores} loja(s) · ${sector.types} tipo(s)${sector.anchors ? ` · ${sector.anchors} âncora(s)` : ''}</small>
        <small>Receita ${formatMoneyPerMin(sector.revenuePerMin)} · ${sector.visitorsPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} visitantes/min</small>
        <small>Satisfação ${Math.round(sector.satisfaction)}/100 · nível médio ${sector.avgLevel.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} · prestígio médio ${Math.round(sector.avgPrestige)}/100</small>
        <small>${sector.cluster.count >= 2
          ? `Concentração em ${sector.cluster.areaLabel}: ${sector.cluster.count} lojas · bônus de setor +${sector.cluster.salesPercent}% vendas (teto +6%)`
          : 'Sem concentração ainda: 2+ lojas da categoria no mesmo setor/andar rendem bônus pequeno (teto +6% vendas)'}</small>
      </article>`).join('');
    const contractRows = report.contracts.length ? report.contracts.map((contract) => `
      <div class="finance-row commercial-contract-row">
        <span class="finance-store">${logoChipHtml(contract.brand)} ${contract.name}<small>${contract.brand.name} · prestígio ${contract.tier.label}</small></span>
        <span>${contract.active
          ? `${contract.optionName} · ~${Math.ceil(contract.remainingMinutes)} min restantes`
          : contract.expired ? 'Vencido — condição base' : 'Sem contrato'}</span>
        <button class="soft-button" data-contract-store="${contract.storeId}">${contract.active ? 'Renovar' : 'Assinar'}</button>
      </div>`).join('')
      : '<p class="panel-note">Nenhuma marca de prestígio construída ainda. Marcas reconhecidas ou maiores pedem contrato; comuns podem assinar se compensar.</p>';
    return `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.store}</span>
        <div>
          <h2>Setores comerciais</h2>
          <small class="panel-subtitle">Categorias, marcas, âncoras e contratos do seu shopping</small>
        </div>
      </div>
      ${factsList([
        `Lojas âncora: ${report.anchorCount}/${report.anchorLimit}${report.anchorTrafficPercent ? ` · +${report.anchorTrafficPercent}% de fluxo de visitantes (teto +10%)` : ' · cada âncora atrai +3% de fluxo (teto +10%)'}`,
        `Contratos ativos: ${report.activeContracts} · assinados ${report.stats.contractsSigned} · renovações ${report.stats.contractsRenewed} · instalações pagas ${formatMoney(report.stats.contractFeesPaid)}`,
        `Prestígio das marcas abertas: média ${Math.round(report.popularity.avgPrestige)}/100 · popularidade comercial +${report.popularity.total.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} pontos (com tetos)`,
        'Concentrar lojas da mesma categoria no mesmo setor territorial ou andar rende bônus pequeno com teto — liberdade total de disposição, sem obrigação.',
      ])}
      <div class="commercial-sectors">${sectorCards}</div>
      <h3 class="finance-title">Contratos comerciais</h3>
      <div class="finance-table">${contractRows}</div>
    `;
  }

  function openCommercialPanel() {
    const report = callbacks.getCommercialReport?.();
    if (!report) return;
    closeBuildMenu({ notify: false });
    if (openPanelId === 'comercial') {
      closePanel();
      return;
    }
    openPanelId = null;
    const shown = showPanel('comercial', commercialPanelHtml(report));
    if (!shown) return;
    panelBody.querySelectorAll('[data-contract-store]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onOpenStore?.(btn.dataset.contractStore));
    });
  }

  function updateCommercialPanel() {
    if (openPanelId !== 'comercial' || panelButtonHover) return;
    const report = callbacks.getCommercialReport?.();
    if (!report) return;
    const scroll = panel.scrollTop;
    panelBody.innerHTML = commercialPanelHtml(report);
    panel.scrollTop = scroll;
    panelBody.querySelectorAll('[data-contract-store]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onOpenStore?.(btn.dataset.contractStore));
    });
  }

  function renderBuildGrid() {
    // Filtro/busca/ordenação vão ao main para estimar só o que aparece
    // (44 estimativas a cada tecla travariam o celular); o filtro puro
    // continua sendo a mesma função testada.
    const catalog = callbacks.getBuildCatalog?.({
      category: activeCategory, size: buildSize, search: buildSearch, sort: buildSort,
    }) ?? [];
    const entries = catalog;
    buildGrid.innerHTML = entries.length ? entries.map((entry) => {
      const { def, status, requirement, thumbnail, estimate, attraction } = entry;
      const brand = entry.brand;
      const tier = entry.tier;
      const size = entry.size;
      return `
      <article class="build-card is-${status} ${def.id === tutorialStoreId ? 'is-tutorial-suggested' : ''}" data-store-card="${def.id}">
        <div class="build-thumb">
          <img data-thumb="${def.id}" ${thumbnail ? `src="${thumbnail}"` : ''} alt="Modelo 3D de ${brand?.name ?? def.name}">
          ${status === 'bloqueada' ? `<span class="build-lock">${ICONS.lock}</span>` : ''}
          ${status === 'construida' ? `<span class="build-done">${ICONS.check}</span>` : ''}
          ${entry.anchor ? '<span class="build-anchor-badge">Âncora</span>' : ''}
          ${def.id === tutorialStoreId ? '<span class="build-tutorial-badge">👉 Comece por aqui</span>' : ''}
        </div>
        <div class="build-card-body">
          <div class="build-brand-row">${logoChipHtml(brand)}<strong>${brand?.name ?? def.name}</strong></div>
          <small>${def.kind} · ${categoryLabel(def.category)}</small>
          <small class="build-commercial-line">Porte ${size?.label.toLowerCase() ?? ''} · prestígio ${tier?.label ?? ''} (${brand?.prestige ?? 0}/100) · potencial ${brand?.potential ?? 0}/100</small>
          <span class="build-price">${formatMoney(def.cost)}</span>
          <small class="build-income">${estimate
            ? `${status === 'construida' ? 'Lucro atual' : 'Lucro estimado'}: <strong>${formatMoneyPerMin(estimate.netPerMin)}</strong> · vendas ${formatMoneyPerMin(estimate.salesPerMin)}`
            : ''}</small>
          ${entry.contractRequired ? '<small class="build-contract-line">Exige contrato comercial — você escolhe as condições antes de posicionar</small>' : ''}
          ${attraction ? `<small class="build-attraction">${ICONS[attraction.icon] ?? ICONS.film} Atração · ${attraction.groupLabel} · ${attraction.sessionCapacity} visitantes/sessão · sessão ~${attraction.sessionMinutes} min · ingresso ${formatMoney(attraction.ticketPrice)}</small>` : ''}
          ${entry.blockReason && status !== 'disponivel' ? `<small class="build-requirement">${ICONS.lock} ${entry.blockReason}</small>`
            : status === 'bloqueada' ? `<small class="build-requirement">${ICONS.lock} ${requirement}</small>` : ''}
          ${estimate?.sectorBonusActive ? `<small class="build-sector-bonus">Bônus do ${estimate.sectorName}: +${estimate.sectorSalesBonusPercent}% vendas já na estimativa</small>` : ''}
          <button class="build-choose" data-choose-store="${def.id}" ${status !== 'disponivel' ? 'disabled' : ''}>
            ${STATUS_LABEL[status] ?? status}
          </button>
        </div>
      </article>`;
    }).join('')
      : '<p class="build-empty">Nenhum estabelecimento com esses filtros — limpe a busca ou troque categoria/porte.</p>';
    buildGrid.querySelectorAll('[data-choose-store]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onChooseStore?.(btn.dataset.chooseStore));
    });
    buildMenu.querySelectorAll('[data-category]').forEach((tab) => {
      tab.classList.toggle('is-selected', tab.dataset.category === activeCategory);
      tab.setAttribute('aria-selected', String(tab.dataset.category === activeCategory));
    });
  }

  let tutorialStoreId = null;
  function openBuildMenu({
    subtitle = null, category = null, size = null, search = null, sort = null,
    tutorialStoreId: suggested = undefined,
  } = {}) {
    if (suggested !== undefined) tutorialStoreId = suggested;
    const hasPreset = category !== null || size !== null || search !== null || sort !== null;
    if (buildMenuOpen && !hasPreset) {
      closeBuildMenu();
      return;
    }
    if (category !== null) activeCategory = category;
    if (size !== null) {
      buildSize = size;
      const select = buildMenu.querySelector('[data-build-size]');
      if (select) select.value = size;
    }
    if (search !== null) {
      buildSearch = search;
      const input = buildMenu.querySelector('[data-build-search]');
      if (input) input.value = search;
    }
    if (sort !== null) {
      buildSort = sort;
      const select = buildMenu.querySelector('[data-build-sort]');
      if (select) select.value = sort;
    }
    if (buildMenuOpen) {
      renderBuildGrid();
      buildGrid.scrollTop = 0;
      return;
    }
    closePanel();
    buildMenuOpen = true;
    if (subtitle) buildSubtitle.textContent = subtitle;
    buildMenu.hidden = false;
    buildMenu.classList.remove('panel-in');
    void buildMenu.offsetWidth;
    buildMenu.classList.add('panel-in');
    setActiveButton('construir');
    renderBuildGrid();
    dismissHint();
  }

  function refreshBuildMenu() {
    if (buildMenuOpen) renderBuildGrid();
  }

  function closeBuildMenu({ notify = true } = {}) {
    if (!buildMenuOpen) return;
    buildMenuOpen = false;
    buildMenu.hidden = true;
    setActiveButton(openPanelId);
    if (notify) callbacks.onCloseBuildMenu?.();
  }

  // ── Catálogo de decoração (Etapa 11) ─────────────────────────────────────
  // Objetos compráveis com o dinheiro do jogo, por categoria, com miniatura
  // do modelo 3D real, preço, efeito de beleza, pegada e requisito. O
  // cabeçalho mostra a beleza atual e sua composição resumida.
  const DECOR_STATUS_LABEL = {
    disponivel: 'Colocar',
    bloqueada: 'Bloqueada',
    'sem-saldo': 'Sem saldo',
    limite: 'Limite atingido',
  };

  let decorSignature = '';
  function renderDecorGrid() {
    const report = callbacks.getDecorationReport?.();
    if (!report) return;
    decorSignature = [
      report.placedCount, Math.round(report.beauty.score * 10),
      report.catalog.map((e) => `${e.status}:${e.count}`).join(','),
    ].join('|');
    const beauty = report.beauty;
    decorBeauty.innerHTML = `
      <div class="decor-beauty-head">
        <strong>Beleza ${Math.round(beauty.score)}/100</strong>
        <span>${report.placedCount}/${report.maxPlaced} decorações · ${beauty.categoryCount} categoria(s) · ${beauty.areaCount} área(s)</span>
      </div>
      <span class="progress-track factor-track" aria-hidden="true">
        <span class="progress-fill" style="width:${Math.round(beauty.score)}%"></span>
      </span>
      <small>Satisfação dos visitantes +${report.satisfactionBonus.toLocaleString('pt-BR')} · popularidade +${report.popularityBonus.toLocaleString('pt-BR')} · lojas de setor decorado vendem até +5% a mais. Variedade e distribuição valem mais que repetir o mesmo objeto.</small>`;
    const entries = activeDecorCategory === 'todas'
      ? report.catalog
      : report.catalog.filter((e) => e.def.category === activeDecorCategory);
    decorGrid.innerHTML = entries.map(({ def, status, requirement, categoryLabel: catLabel, count, thumbnail }) => `
      <article class="build-card is-${status}" data-decor-card="${def.id}">
        <div class="build-thumb">
          <img data-decor-thumb="${def.id}" ${thumbnail ? `src="${thumbnail}"` : ''} alt="Modelo 3D de ${def.name}">
          ${status === 'bloqueada' ? `<span class="build-lock">${ICONS.lock}</span>` : ''}
          ${count > 0 ? `<span class="build-done decor-count">${count} no mapa</span>` : ''}
        </div>
        <div class="build-card-body">
          <strong>${def.name}</strong>
          <small>${catLabel} · ocupa ${def.footprint.w.toLocaleString('pt-BR')}×${def.footprint.d.toLocaleString('pt-BR')}</small>
          <span class="build-price">${formatMoney(def.price)}</span>
          <small class="build-income">Beleza <strong>+${def.beauty}</strong>${def.seats ? ' · visitantes sentam aqui' : ''}</small>
          <small class="decor-description">${def.description}</small>
          ${status === 'bloqueada' ? `<small class="build-requirement">${ICONS.lock} Requer: ${requirement}</small>` : ''}
          ${status === 'sem-saldo' ? `<small class="build-requirement">Saldo insuficiente</small>` : ''}
          ${status === 'limite' ? `<small class="build-requirement">Limite de ${report.maxPlaced} decorações — venda alguma para abrir espaço</small>` : ''}
          <button class="build-choose" data-choose-decor="${def.id}" ${status !== 'disponivel' ? 'disabled' : ''}>
            ${DECOR_STATUS_LABEL[status] ?? status}
          </button>
        </div>
      </article>`).join('');
    decorGrid.querySelectorAll('[data-choose-decor]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onChooseDecoration?.(btn.dataset.chooseDecor));
    });
    decorMenu.querySelectorAll('[data-decor-category]').forEach((tab) => {
      tab.classList.toggle('is-selected', tab.dataset.decorCategory === activeDecorCategory);
      tab.setAttribute('aria-selected', String(tab.dataset.decorCategory === activeDecorCategory));
    });
  }

  function openDecorMenu() {
    if (decorMenuOpen) {
      closeDecorMenu();
      return;
    }
    closePanel();
    closeBuildMenu({ notify: false });
    decorMenuOpen = true;
    decorMenu.hidden = false;
    decorMenu.classList.remove('panel-in');
    void decorMenu.offsetWidth;
    decorMenu.classList.add('panel-in');
    setActiveButton('decorar');
    renderDecorGrid();
    dismissHint();
  }

  function refreshDecorMenu() {
    if (!decorMenuOpen) return;
    // Só remonta quando algo visível mudou (beleza, contagem, estado dos
    // cards): remontar a cada tick destacaria o botão sob o dedo do jogador.
    const report = callbacks.getDecorationReport?.();
    if (!report) return;
    const signature = [
      report.placedCount, Math.round(report.beauty.score * 10),
      report.catalog.map((e) => `${e.status}:${e.count}`).join(','),
    ].join('|');
    if (signature === decorSignature) return;
    const scroll = decorGrid.scrollTop;
    renderDecorGrid();
    decorGrid.scrollTop = scroll;
  }

  function closeDecorMenu() {
    if (!decorMenuOpen) return;
    decorMenuOpen = false;
    decorMenu.hidden = true;
    setActiveButton(openPanelId);
  }

  /**
   * Painel de uma decoração colocada: mover (sem custo) ou vender com
   * reembolso parcial, com confirmação inline antes de remover.
   */
  function openDecorationPanel(entry) {
    if (!entry) return;
    closeDecorMenu();
    closeBuildMenu({ notify: false });
    const confirming = pendingSellDecorationId === entry.id;
    openPanelId = null;
    panel.classList.add('panel-decoration');
    showPanel('decoracao', `
      <div class="panel-head">
        <span class="panel-icon">${ICONS.decorar}</span>
        <div>
          <h2>${entry.def.name}</h2>
          <small class="panel-subtitle">${entry.categoryLabel} · em ${entry.areaName || 'área do shopping'}</small>
        </div>
        <span class="panel-badge panel-badge-open">Beleza +${entry.def.beauty}</span>
      </div>
      <p>${entry.def.description}</p>
      ${factsList([
        `Preço de compra: ${formatMoney(entry.def.price)} · venda devolve ${formatMoney(entry.sellValue)} (50%)`,
        `Ocupa ${entry.def.footprint.w.toLocaleString('pt-BR')}×${entry.def.footprint.d.toLocaleString('pt-BR')} no mapa${entry.def.seats ? ' · visitantes sentam aqui' : ''}`,
        `Beleza atual do shopping: ${Math.round(entry.beautyScore)}/100`,
      ])}
      <div class="store-actions">
        <button class="soft-button" data-decor-move="${entry.id}">${ICONS.expand} Mover (sem custo)</button>
        <button class="soft-button ${confirming ? 'is-danger' : ''}" data-decor-sell="${entry.id}">
          ${emp.career ? `<details class="career-details">
            <summary>Ficha e carreira</summary>
            <small>${emp.career.skills.length ? emp.career.skills.map((sk) => `${sk.label} Nv.${sk.level}`).join(' · ') : 'Nenhuma habilidade ainda — treine para especializar.'}</small>
            ${emp.career.training ? `<small>Em treinamento: ${emp.career.training.label} · faltam ~${emp.career.training.remainingMinutes} min</small>` : `
            <label class="career-training-label">Treinamento
              <select data-career-training-select="${emp.id}">
                ${emp.career.trainings.map((t) => `<option value="${t.id}" ${t.ok ? '' : 'disabled'}>${t.label} · ${formatMoney(t.cost)} · ${t.durationMinutes} min${t.ok ? '' : ` — ${t.message}`}</option>`).join('')}
              </select>
            </label>
            <button class="staff-btn" data-career-train="${emp.id}">Treinar</button>`}
            <button class="staff-btn" data-career-promote="${emp.id}" ${emp.career.promotion.ok ? '' : 'disabled'} title="${emp.career.promotion.message ?? ''}">${emp.career.promotion.nextLabel ? `Promover a ${emp.career.promotion.nextLabel}` : 'Topo da carreira'}</button>
            ${emp.career.promotion.message ? `<small>${emp.career.promotion.message}</small>` : ''}
            <div class="career-shifts" role="group" aria-label="Turno">
              ${['manha', 'tarde', 'noite'].map((shift) => `<button class="staff-btn ${emp.career.shift === shift ? 'is-selected' : 'is-ghost'}" data-career-shift="${emp.id}:${shift}">${shift === 'manha' ? 'Manhã' : shift === 'tarde' ? 'Tarde' : 'Noite'}</button>`).join('')}
            </div>
            ${emp.career.history.length ? `<small>Histórico: ${emp.career.history.join(' · ')}</small>` : ''}
          </details>` : ''}
          ${confirming ? `Confirmar venda por ${formatMoney(entry.sellValue)}` : `Vender por ${formatMoney(entry.sellValue)}`}
        </button>
      </div>
      ${confirming ? '<p class="panel-note">Toque de novo para confirmar: a decoração sai do mapa e o reembolso entra no saldo.</p>' : ''}
    `);
    panelBody.querySelector('[data-decor-move]')?.addEventListener('click', () => {
      pendingSellDecorationId = null;
      callbacks.onMoveDecoration?.(entry.id);
    });
    panelBody.querySelector('[data-decor-sell]')?.addEventListener('click', () => {
      if (pendingSellDecorationId !== entry.id) {
        pendingSellDecorationId = entry.id;
        openDecorationPanel(entry);
        return;
      }
      pendingSellDecorationId = null;
      callbacks.onSellDecoration?.(entry.id);
    });
  }

  // ── Barra de confirmação do posicionamento ───────────────────────────────
  function showPlacement({ title, message, canConfirm, canRotate = false }) {
    placementBar.hidden = false;
    root.querySelector('[data-placement-rotate]').hidden = !canRotate;
    placementBar.classList.toggle('is-invalid', !canConfirm);
    root.querySelector('[data-placement-title]').textContent = title;
    root.querySelector('[data-placement-message]').textContent = message;
    root.querySelector('[data-placement-confirm]').disabled = !canConfirm;
    dismissHint();
  }

  function hidePlacement() {
    placementBar.hidden = true;
  }

  // Avisos discretos em fila (Prompt 08): um de cada vez, sem sobrepor nem
  // interromper o jogo; erro passa na frente. Fila limitada para nunca
  // virar uma enxurrada de popups.
  const toastQueue = [];
  let toastActive = false;
  function pumpToastQueue() {
    if (toastActive) return;
    const next = toastQueue.shift();
    if (!next) return;
    toastActive = true;
    toast.textContent = next.message;
    toast.classList.toggle('is-error', next.error);
    toast.hidden = false;
    toast.classList.remove('toast-in');
    void toast.offsetWidth;
    toast.classList.add('toast-in');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
      toastActive = false;
      setTimeout(pumpToastQueue, 160);
    }, next.ms);
  }
  function showToast(message, { error = false, ms = 3400, priority = false } = {}) {
    if (toastQueue.some((t) => t.message === message)) return;
    if (error || priority) toastQueue.unshift({ message, error, ms });
    else toastQueue.push({ message, error, ms });
    while (toastQueue.length > 6) toastQueue.splice(1, 1);
    pumpToastQueue();
  }

  function dismissHint() {
    hint.classList.add('hint-hidden');
  }
  setTimeout(dismissHint, 11000);

  // ── Tutorial, guia de objetivo e descoberta (polimento) ─────────────────
  // Cartões pequenos e clicáveis: nunca bloqueiam o mapa nem os ticks.
  // O destaque pulsa no botão certo da barra inferior.
  const objectiveChip = root.querySelector('[data-objective]');
  const tutorialCard = root.querySelector('[data-tutorial]');
  const discoveryCard = root.querySelector('[data-discovery]');
  let currentObjective = null;
  let currentTutorial = null;
  let guidanceSignature = '';
  const discoveryQueue = [];
  let discoveryTimer = null;

  function updateGuidance({ tutorial = null, objective = null } = {}) {
    const signature = JSON.stringify([
      tutorial?.active, tutorial?.step?.id, tutorial?.stepIndex,
      objective?.id, objective?.title, objective?.progressLabel,
      Math.round((objective?.progress ?? 0) * 100),
    ]);
    if (signature === guidanceSignature) return;
    guidanceSignature = signature;
    currentObjective = objective;
    currentTutorial = tutorial;
    if (objective) {
      objectiveChip.hidden = false;
      root.querySelector('[data-objective-eyebrow]').textContent = objective.eyebrow;
      root.querySelector('[data-objective-title]').textContent = objective.title;
      root.querySelector('[data-objective-progress]').textContent = objective.progressLabel;
      root.querySelector('[data-objective-bar]').style.width =
        `${Math.round(Math.min(1, Math.max(0, objective.progress ?? 0)) * 100)}%`;
      objectiveChip.setAttribute(
        'aria-label',
        `${objective.eyebrow}: ${objective.title}. ${objective.progressLabel}. Toque para abrir.`,
      );
    } else {
      objectiveChip.hidden = true;
    }
    root.querySelectorAll('[data-action]').forEach((btn) => {
      btn.classList.toggle(
        'tutorial-target',
        Boolean(tutorial?.active && btn.dataset.action === tutorial.step?.target),
      );
    });
    root.querySelector('[data-placement-confirm]')?.classList.toggle(
      'tutorial-target', tutorial?.step?.id === 'confirmar-loja',
    );
    tutorialCard.classList.toggle('is-balloon', Boolean(tutorial?.active));
    if (tutorial?.active && tutorial.step) {
      dismissHint();
      tutorialCard.hidden = false;
      root.querySelector('[data-tutorial-step]').textContent =
        `Tutorial · passo ${tutorial.stepIndex + 1} de ${tutorial.totalSteps}`;
      root.querySelector('[data-tutorial-title]').textContent = tutorial.step.title;
      root.querySelector('[data-tutorial-text]').textContent = tutorial.step.text;
      root.querySelector('[data-tutorial-dots]').innerHTML = Array.from(
        { length: tutorial.totalSteps },
        (_, i) => `<i class="${i <= tutorial.stepIndex ? 'is-done' : ''}"></i>`,
      ).join('');
    } else {
      tutorialCard.hidden = true;
    }
  }

  function setAttentionBadges(counts = {}) {
    root.querySelectorAll('[data-attention-badge]').forEach((badge) => {
      const count = counts[badge.dataset.attentionBadge] ?? 0;
      badge.hidden = !(count > 0);
      badge.textContent = count > 9 ? '9+' : String(count);
    });
  }

  function pumpDiscoveryQueue() {
    if (!discoveryCard.hidden || !discoveryQueue.length) return;
    const notice = discoveryQueue.shift();
    discoveryCard.dataset.route = notice.route;
    discoveryCard.dataset.departmentId = notice.departmentId ?? '';
    root.querySelector('[data-discovery-title]').textContent = notice.title;
    root.querySelector('[data-discovery-text]').textContent = notice.notice;
    discoveryCard.hidden = false;
    discoveryCard.classList.remove('discovery-in');
    void discoveryCard.offsetWidth;
    discoveryCard.classList.add('discovery-in');
    clearTimeout(discoveryTimer);
    discoveryTimer = setTimeout(() => {
      discoveryCard.hidden = true;
      setTimeout(pumpDiscoveryQueue, 250);
    }, 12000);
  }
  function showDiscovery(notice) {
    if (!notice) return;
    if (discoveryQueue.some((item) => item.id === notice.id)) return;
    discoveryQueue.push(notice);
    while (discoveryQueue.length > 4) discoveryQueue.splice(1, 1);
    pumpDiscoveryQueue();
  }
  objectiveChip.addEventListener('click', () => {
    if (currentObjective) callbacks.onObjectiveRoute?.(currentObjective);
  });
  root.querySelector('[data-tutorial-go]').addEventListener('click', () => {
    if (currentTutorial?.step) callbacks.onTutorialGo?.(currentTutorial.step);
  });
  root.querySelector('[data-tutorial-skip]').addEventListener('click', () => {
    callbacks.onTutorialSkip?.();
  });
  root.querySelector('[data-discovery-open]').addEventListener('click', () => {
    const notice = {
      route: discoveryCard.dataset.route,
      departmentId: discoveryCard.dataset.departmentId || null,
    };
    discoveryCard.hidden = true;
    clearTimeout(discoveryTimer);
    callbacks.onDiscoveryRoute?.(notice);
    setTimeout(pumpDiscoveryQueue, 250);
  });
  root.querySelector('[data-discovery-close]').addEventListener('click', () => {
    discoveryCard.hidden = true;
    clearTimeout(discoveryTimer);
    setTimeout(pumpDiscoveryQueue, 250);
  });

  // ── Painel de retorno dos ganhos offline (Prompt 10) ─────────────────────
  const offlineReturn = root.querySelector('[data-offline-return]');
  function showOfflineReturn(pending) {
    if (!pending) return;
    root.querySelector('[data-offline-subtitle]').textContent =
      `Você ficou ${formatOfflineDuration(pending.absenceMs)} fora e o shopping continuou trabalhando.`;
    root.querySelector('[data-offline-amount]').textContent = `+${formatMoney(pending.net)}`;
    const row = (label, value, cls = '') =>
      `<div class="offline-row ${cls}"><span>${label}</span><strong>${value}</strong></div>`;
    root.querySelector('[data-offline-rows]').innerHTML = [
      row('Tempo ausente', formatOfflineDuration(pending.absenceMs)),
      row('Tempo contabilizado', formatOfflineDuration(pending.countedMs)),
      row('Receita das lojas (vendas + aluguel)', formatMoney(pending.gross)),
      row('Despesas descontadas', `−${formatMoney(pending.expenses)}`, 'is-expense'),
      row(`Ajuste de eficiência (${pctPoints(pending.efficiency)} na ausência)`,
        `−${formatMoney(pending.efficiencyAdjustment)}`, 'is-expense'),
      row('Clientes atendidos no período',
        Math.round(pending.customersServed).toLocaleString('pt-BR')),
      row('Lucro final a coletar', formatMoney(pending.net), 'is-net'),
    ].join('');
    root.querySelector('[data-offline-note]').textContent = pending.capped
      ? `Você ficou ${formatOfflineDuration(pending.absenceMs)} fora, mas contabilizamos ${formatOfflineDuration(pending.countedMs)} — o teto atual é de ${pending.capHours}h. Melhore o tempo máximo no painel financeiro para acumular por mais tempo.`
      : 'Administrar presente rende mais: na ausência, a eficiência é menor. Equipe completa e gerentes ajudam o shopping a render sozinho.';
    root.querySelector('[data-offline-collect-main]').textContent =
      `Coletar ${formatMoney(pending.net)}`;
    offlineReturn.hidden = false;
    offlineReturn.classList.remove('offline-in');
    void offlineReturn.offsetWidth;
    offlineReturn.classList.add('offline-in');
    dismissHint();
  }
  function hideOfflineReturn() {
    offlineReturn.hidden = true;
  }
  root.querySelector('[data-offline-collect-main]').addEventListener('click', () => {
    callbacks.onCollectOffline?.();
  });
  root.querySelector('[data-offline-later]').addEventListener('click', hideOfflineReturn);
  // Compras/coletas offline no painel financeiro (delegação: sobrevive ao
  // re-render ao vivo do painel).
  panelBody.addEventListener('click', (event) => {
    const buy = event.target.closest('[data-offline-buy]');
    if (buy && !buy.disabled) {
      callbacks.onBuyOfflineUpgrade?.(buy.dataset.offlineBuy);
      return;
    }
    const collect = event.target.closest('[data-offline-collect]');
    if (collect) callbacks.onCollectOffline?.();
  });

  // Produtos e estoque (Etapa 20): delegação única do painel.
  panelBody.addEventListener('click', (event) => {
    if (openPanelId !== 'estoque') return;
    const tab = event.target.closest('[data-inv-tab]');
    if (tab) { inventoryUi.tab = tab.dataset.invTab; panel.scrollTop = 0; renderInventoryPanel(); return; }
    const toggle = event.target.closest('[data-inv-store-toggle]');
    if (toggle) {
      const storeId = toggle.dataset.invStoreToggle;
      inventoryUi.storeId = inventoryUi.storeId === storeId ? null : storeId;
      if (inventoryUi.tab === 'visao') inventoryUi.tab = 'lojas';
      renderInventoryPanel();
      return;
    }
    const supplier = event.target.closest('[data-inv-supplier]');
    if (supplier) { inventoryUi.supplierId = supplier.dataset.invSupplier; renderInventoryPanel(); return; }
    const priceUp = event.target.closest('[data-inv-price-up]');
    const priceDown = event.target.closest('[data-inv-price-down]');
    if (priceUp || priceDown) {
      const btn = priceUp ?? priceDown;
      callbacks.onInventoryAction?.({
        kind: priceUp ? 'price-up' : 'price-down',
        storeId: btn.dataset.invStore, productId: btn.dataset.invPriceUp ?? btn.dataset.invPriceDown,
      });
      renderInventoryPanel();
      return;
    }
    const order = event.target.closest('[data-inv-order]');
    if (order) {
      const qty = Number(panelBody.querySelector(`[data-inv-qty="${order.dataset.invOrder}"]`)?.value || 0);
      callbacks.onInventoryAction?.({
        kind: 'order', storeId: order.dataset.invStore,
        productId: order.dataset.invOrder, qty, supplierId: inventoryUi.supplierId,
      });
      renderInventoryPanel();
      return;
    }
    const restock = event.target.closest('[data-inv-restock]');
    if (restock) {
      callbacks.onInventoryAction?.({
        kind: 'restock', storeId: restock.dataset.invRestock, supplierId: inventoryUi.supplierId,
      });
      renderInventoryPanel();
      return;
    }
    const promo = event.target.closest('[data-inv-promo]');
    if (promo) {
      callbacks.onInventoryAction?.({
        kind: 'promo', storeId: promo.dataset.invStore, discount: Number(promo.dataset.invPromo),
      });
      renderInventoryPanel();
      return;
    }
    const storage = event.target.closest('[data-inv-storage]');
    if (storage && !storage.disabled) {
      callbacks.onInventoryAction?.({ kind: 'storage', storeId: storage.dataset.invStorage });
      renderInventoryPanel();
      return;
    }
    const display = event.target.closest('[data-inv-display]');
    if (display && !display.disabled) {
      callbacks.onInventoryAction?.({ kind: 'display', storeId: display.dataset.invDisplay });
      renderInventoryPanel();
    }
  });
  panelBody.addEventListener('change', (event) => {
    if (openPanelId !== 'estoque') return;
    const auto = event.target.closest('[data-inv-auto]');
    if (auto) {
      callbacks.onInventoryAction?.({ kind: 'auto', storeId: auto.dataset.invAuto, enabled: auto.checked });
      renderInventoryPanel();
      return;
    }
    for (const [attr, field] of [['data-inv-auto-min', 'minRatio'], ['data-inv-auto-target', 'targetRatio'], ['data-inv-auto-max', 'maxRatio']]) {
      const select = event.target.closest(`[${attr}]`);
      if (select) {
        callbacks.onInventoryAction?.({
          kind: 'auto-config', storeId: select.getAttribute(attr),
          settings: { [field]: Number(select.value) },
        });
        renderInventoryPanel();
        return;
      }
    }
    const cat = event.target.closest('[data-inv-filter-category]');
    if (cat) { inventoryUi.category = cat.value; renderInventoryPanel(); return; }
    const status = event.target.closest('[data-inv-filter-status]');
    if (status) { inventoryUi.status = status.value; renderInventoryPanel(); return; }
    const storeFilter = event.target.closest('[data-inv-filter-store]');
    if (storeFilter) {
      inventoryUi.storeId = storeFilter.value || null;
      renderInventoryPanel();
    }
  });

  // Central financeira (Etapa 19): delegação única — abas, filtros,
  // empréstimos, reservas e atalhos sobrevivem aos re-renders ao vivo.
  panelBody.addEventListener('click', (event) => {
    if (openPanelId !== 'financas') return;
    const tab = event.target.closest('[data-fin-tab]');
    if (tab) {
      financeUi.tab = tab.dataset.finTab;
      financeUi.pendingLoanTier = null;
      financeUi.pendingSettleId = null;
      panel.scrollTop = 0;
      renderFinancePanel();
      return;
    }
    const period = event.target.closest('[data-fin-period]');
    if (period) { financeUi.periodId = period.dataset.finPeriod; renderFinancePanel(); return; }
    const historyPeriod = event.target.closest('[data-fin-history-period]');
    if (historyPeriod) {
      financeUi.historyPeriodId = historyPeriod.dataset.finHistoryPeriod;
      renderFinancePanel();
      return;
    }
    const route = event.target.closest('[data-fin-route]');
    if (route) { callbacks.onFinanceRoute?.(route.dataset.finRoute); return; }
    if (event.target.closest('[data-fin-cancel]')) {
      financeUi.pendingLoanTier = null;
      financeUi.pendingSettleId = null;
      renderFinancePanel();
      return;
    }
    const loan = event.target.closest('[data-fin-loan]');
    if (loan) { financeUi.pendingLoanTier = loan.dataset.finLoan; renderFinancePanel(); return; }
    const loanConfirm = event.target.closest('[data-fin-loan-confirm]');
    if (loanConfirm) {
      financeUi.pendingLoanTier = null;
      callbacks.onFinanceAction?.('take-loan', { tierId: loanConfirm.dataset.finLoanConfirm });
      return;
    }
    const payNext = event.target.closest('[data-fin-pay-next]');
    if (payNext) {
      callbacks.onFinanceAction?.('pay-next', { loanId: payNext.dataset.finPayNext });
      return;
    }
    const settle = event.target.closest('[data-fin-settle]');
    if (settle) { financeUi.pendingSettleId = settle.dataset.finSettle; renderFinancePanel(); return; }
    const settleConfirm = event.target.closest('[data-fin-settle-confirm]');
    if (settleConfirm) {
      financeUi.pendingSettleId = null;
      callbacks.onFinanceAction?.('settle-loan', { loanId: settleConfirm.dataset.finSettleConfirm });
      return;
    }
    const amountOf = (reserveId) => Number(
      panelBody.querySelector(`[data-fin-reserve-amount="${reserveId}"]`)?.value || 0,
    );
    const deposit = event.target.closest('[data-fin-deposit]');
    if (deposit) {
      callbacks.onFinanceAction?.('deposit-reserve', {
        reserveId: deposit.dataset.finDeposit,
        amount: amountOf(deposit.dataset.finDeposit),
      });
      return;
    }
    const withdraw = event.target.closest('[data-fin-withdraw]');
    if (withdraw) {
      callbacks.onFinanceAction?.('withdraw-reserve', {
        reserveId: withdraw.dataset.finWithdraw,
        amount: amountOf(withdraw.dataset.finWithdraw),
      });
      return;
    }
    const withdrawAll = event.target.closest('[data-fin-withdraw-all]');
    if (withdrawAll) {
      callbacks.onFinanceAction?.('withdraw-reserve', {
        reserveId: withdrawAll.dataset.finWithdrawAll, amount: null,
      });
      return;
    }
    const closeReserve = event.target.closest('[data-fin-close-reserve]');
    if (closeReserve) {
      callbacks.onFinanceAction?.('close-reserve', {
        reserveId: closeReserve.dataset.finCloseReserve,
      });
      return;
    }
    const suggested = event.target.closest('[data-fin-suggested]');
    if (suggested) {
      const nameInput = panelBody.querySelector('[data-fin-new-name]');
      const goalInput = panelBody.querySelector('[data-fin-new-goal]');
      if (nameInput) nameInput.value = suggested.dataset.name;
      if (goalInput) goalInput.value = suggested.dataset.goal;
      nameInput?.focus();
      return;
    }
    if (event.target.closest('[data-fin-create-reserve]')) {
      callbacks.onFinanceAction?.('create-reserve', {
        name: panelBody.querySelector('[data-fin-new-name]')?.value ?? '',
        goal: Number(panelBody.querySelector('[data-fin-new-goal]')?.value || 0),
        deposit: Number(panelBody.querySelector('[data-fin-new-deposit]')?.value || 0),
      });
    }
  });
  panelBody.addEventListener('change', (event) => {
    const select = event.target.closest('[data-fin-history-category]');
    if (select && openPanelId === 'financas') {
      financeUi.historyCategory = select.value;
      renderFinancePanel();
    }
  });

  root.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.action;
      callbacks.onActionOpened?.(id);
      if (id === 'construir') callbacks.onOpenBuildMenu?.();
      else if (id === 'configuracoes') openSettings(callbacks.getQuality?.() ?? 'alta');
      else if (id === 'funcionarios') openStaffPanel();
      else if (id === 'melhorias') callbacks.onOpenUpgrades?.();
      else if (id === 'decorar') callbacks.onOpenDecorMenu?.();
      else if (id === 'estoque') openInventoryPanel();
      else if (id === 'missoes') openMissionsPanel();
      else if (id === 'expansao') openExpansionPanel();
      else if (id === 'mobilidade') openMobilityPanel();
      else if (id === 'mercado') openCompetitionPanel();
      else if (id === 'clientes') openSpecialPanel();
      else if (id === 'eventos') openSeasonalPanel();
      else openInfoPanel(id);
    });
  });
  root.querySelector('[data-close]').addEventListener('click', closePanel);
  root.querySelector('[data-overview]')?.addEventListener('click', () => callbacks.onOverview?.());
  statEls.moneyButton.addEventListener('click', () => openFinancePanel());
  root.querySelectorAll('[data-mall-open]').forEach((btn) => {
    btn.addEventListener('click', openMallPanel);
  });
  statEls.reputationButton?.addEventListener('click', openReputationPanel);
  root.querySelector('[data-infra-open]')?.addEventListener('click', openInfrastructurePanel);
  root.querySelectorAll('[data-floor]').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onSelectFloor?.(Number(btn.dataset.floor)));
  });
  root.querySelector('[data-arch-open]')?.addEventListener('click', openArchitecturePanel);
  root.querySelector('[data-build-close]').addEventListener('click', () => closeBuildMenu());
  root.querySelector('[data-decor-close]').addEventListener('click', () => closeDecorMenu());
  decorMenu.querySelectorAll('[data-decor-category]').forEach((tab) => {
    tab.addEventListener('click', () => {
      activeDecorCategory = tab.dataset.decorCategory;
      renderDecorGrid();
      decorGrid.scrollTop = 0;
    });
  });
  panelBody.addEventListener('click', (event) => {
    if (event.target.closest('[data-open-decor]')) callbacks.onOpenDecorMenu?.();
    if (event.target.closest('[data-open-administration]') && openPanelId !== 'administracao') {
      openAdministrationPanel();
    }
  });
  buildMenu.querySelectorAll('[data-category]').forEach((tab) => {
    tab.addEventListener('click', () => {
      activeCategory = tab.dataset.category;
      renderBuildGrid();
      buildGrid.scrollTop = 0;
    });
  });
  // Ferramentas do catálogo avançado (Etapa 18): busca/porte/ordenação
  // persistem entre re-renders dos ticks — os controles não remontam.
  buildMenu.querySelector('[data-build-search]')?.addEventListener('input', (event) => {
    buildSearch = event.target.value;
    renderBuildGrid();
  });
  buildMenu.querySelector('[data-build-size]')?.addEventListener('change', (event) => {
    buildSize = event.target.value;
    renderBuildGrid();
    buildGrid.scrollTop = 0;
  });
  buildMenu.querySelector('[data-build-sort]')?.addEventListener('change', (event) => {
    buildSort = event.target.value;
    renderBuildGrid();
    buildGrid.scrollTop = 0;
  });
  buildMenu.querySelector('[data-commercial-open]')?.addEventListener('click', () => {
    openCommercialPanel();
  });
  root.querySelector('[data-placement-confirm]').addEventListener('click', () => {
    callbacks.onConfirmPlacement?.();
  });
  root.querySelector('[data-placement-cancel]').addEventListener('click', () => {
    callbacks.onCancelPlacement?.();
  });
  root.querySelector('[data-placement-rotate]').addEventListener('click', () => {
    callbacks.onRotatePlacement?.();
  });

  // ── Recompensas flutuantes ("+R$ X" sobre as lojas) ─────────────────────
  // Pool de elementos reaproveitados: nenhum DOM novo a cada ciclo e no
  // máximo um punhado de animações simultâneas (leve no celular).
  function spawnReward({ worldX, worldZ, worldY = 7.6, amount = 0, sparkle = true, label = null }) {
    let item = rewardPool.find((r) => !r.active);
    if (!item) {
      if (rewardPool.length >= 12) return;
      const el = document.createElement('div');
      el.className = 'reward-pop';
      el.innerHTML = '<span class="reward-inner"><i class="reward-coin"></i><b></b></span>';
      rewardsLayer.appendChild(el);
      item = { el, active: false, worldX: 0, worldZ: 0, bornAt: 0 };
      rewardPool.push(item);
    }
    item.active = true;
    item.worldX = worldX;
    item.worldZ = worldZ;
    item.bornAt = performance.now();
    item.el.querySelector('b').textContent = label ?? `+${formatMoney(amount)}`;
    item.el.classList.toggle('no-sparkle', !sparkle);
    item.el.classList.toggle('is-level-badge', Boolean(label));
    item.el.classList.remove('is-live');
    void item.el.offsetWidth; // reinicia a animação CSS
    item.el.classList.add('is-live');
    statEls.moneyButton.classList.remove('money-pulse');
    void statEls.moneyButton.offsetWidth;
    statEls.moneyButton.classList.add('money-pulse');
  }

  /** Posiciona as recompensas ativas projetando o mundo 3D na tela. */
  function updateRewards(project) {
    const now = performance.now();
    for (const item of rewardPool) {
      if (!item.active) continue;
      if (!rewardsFrozen && now - item.bornAt > 1750) {
        item.active = false;
        item.el.classList.remove('is-live');
        continue;
      }
      const pos = project(item.worldX, item.worldY ?? 7.6, item.worldZ);
      item.el.style.transform = `translate(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px)`;
    }
  }

  const activeRewardCount = () => rewardPool.filter((r) => r.active).length;

  return {
    /**
     * Atualiza os indicadores. O saldo exibido persegue o saldo real com
     * suavização em update(dt) — ganhos e gastos aparecem como contador
     * animado, sem saltos. `netPerMin` mostra o ritmo atual ao lado.
     */
    updateStats(stats, visitorCount, { netPerMin = null, immediate = false } = {}) {
      targetMoney = stats.money;
      if (immediate || displayedMoney === null) {
        displayedMoney = stats.money;
        statEls.money.textContent = formatMoneyCompact(displayedMoney);
      }
      statEls.moneyButton.title = `Dinheiro disponível: ${formatMoney(stats.money)} — toque para ver o painel financeiro`;
      statEls.netRate.textContent = netPerMin === null
        ? ''
        : `${netPerMin >= 0 ? '+' : ''}${formatMoneyCompact(netPerMin)}/min`;
      statEls.level.textContent = `Nv. ${stats.mallLevel}`;
      const stageEl = root.querySelector('[data-stage]');
      if (stageEl && stats.stageName && stageEl.textContent !== stats.stageName) {
        stageEl.textContent = stats.stageName;
      }
      statEls.visitors.textContent = String(visitorCount);
      statEls.reputation.textContent = `${Math.round(stats.reputation)}/100`;
      if (statEls.reputationCategory) {
        statEls.reputationCategory.textContent = stats.reputationCategory ?? '';
      }
      if (statEls.reputationButton) {
        statEls.reputationButton.title = `Reputação ${Math.round(stats.reputation)}/100${stats.reputationCategory ? ` (${stats.reputationCategory})` : ''} — toque para ver fatores, satisfação e popularidade`;
      }
    },
    /** Animação do contador de saldo (chamada a cada quadro pelo main). */
    update(dt) {
      if (displayedMoney === null || targetMoney === null) return;
      const diff = targetMoney - displayedMoney;
      if (Math.abs(diff) < 0.5) {
        if (displayedMoney !== targetMoney) {
          displayedMoney = targetMoney;
          statEls.money.textContent = formatMoneyCompact(displayedMoney);
        }
        return;
      }
      // Aproximação exponencial: rápido no começo, suave no fim.
      displayedMoney += diff * Math.min(1, dt * 5);
      statEls.money.textContent = formatMoneyCompact(displayedMoney);
    },
    spawnReward,
    updateRewards,
    freezeRewards: (value) => { rewardsFrozen = Boolean(value); },
    activeRewardCount,
    openStorePanel,
    updateStorePanel,
    openFinancePanel,
    updateFinancePanel,
    openInventoryPanel,
    updateInventoryPanel,
    setInventoryBadge,
    isInventoryOpen: () => openPanelId === 'estoque',
    showOfflineReturn,
    hideOfflineReturn,
    isOfflineReturnOpen: () => !offlineReturn.hidden,
    openStaffPanel,
    refreshStaffViews,
    openAdministrationPanel,
    updateAdministrationPanel,
    setAdministrationBadge,
    isAdministrationOpen: () => openPanelId === 'administracao',
    openUpgradesPanel,
    openMallPanel,
    updateMallPanel,
    openReputationPanel,
    updateReputationPanel,
    isReputationOpen: () => openPanelId === 'reputacao',
    openExpansionPanel,
    updateExpansionPanel,
    openInfrastructurePanel,
    updateInfrastructurePanel,
    openMobilityPanel,
    updateMobilityPanel,
    isMobilityOpen: () => openPanelId === 'mobilidade',
    openCompetitionPanel,
    updateCompetitionPanel,
    isCompetitionOpen: () => openPanelId === 'mercado',
    openSpecialPanel,
    updateSpecialPanel,
    isSpecialOpen: () => openPanelId === 'clientes',
    openSeasonalPanel,
    updateSeasonalPanel,
    isSeasonalOpen: () => openPanelId === 'eventos',
    openArchitecturePanel,
    updateArchitecturePanel,
    updateFloorSelector,
    isArchitectureOpen: () => openPanelId === 'arquitetura',
    isInfrastructureOpen: () => openPanelId === 'infraestrutura',
    openMissionsPanel,
    updateMissionsPanel,
    openEntertainmentPanel,
    updateEntertainmentPanel,
    updateEventBanner,
    isEntertainmentOpen: () => openPanelId === 'entretenimento',
    setMissionBadge,
    isMissionsOpen: () => openPanelId === 'missoes',
    isExpansionOpen: () => openPanelId === 'expansao',
    refreshUpgradeViews,
    isUpgradesOpen: () => openPanelId === 'melhorias',
    isMallOpen: () => openPanelId === 'shopping',
    isStaffOpen: () => openPanelId === 'funcionarios',
    isFinanceOpen: () => openPanelId === 'financas',
    financeTab: () => financeUi.tab,
    openBuildMenu,
    refreshBuildMenu,
    openCommercialPanel,
    updateCommercialPanel,
    isCommercialOpen: () => openPanelId === 'comercial',
    openContractChoice,
    openDecorMenu,
    refreshDecorMenu,
    closeDecorMenu,
    isDecorMenuOpen: () => decorMenuOpen,
    openDecorationPanel,
    isDecorationPanelOpen: () => openPanelId === 'decoracao',
    updateThumbnail(typeId, url) {
      const img = buildGrid.querySelector(`[data-thumb="${typeId}"]`);
      if (img && !img.src) img.src = url;
    },
    closeBuildMenu,
    isBuildMenuOpen: () => buildMenuOpen,
    showPlacement,
    hidePlacement,
    showToast,
    updateGuidance,
    setAttentionBadges,
    showDiscovery,
    isTutorialVisible: () => !tutorialCard.hidden,
    isObjectiveVisible: () => !objectiveChip.hidden,
    isDiscoveryVisible: () => !discoveryCard.hidden,
    closePanel,
    isPanelOpen: () => openPanelId !== null,
    dismissHint,
  };
}
