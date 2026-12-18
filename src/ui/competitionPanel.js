// Central de Mercado (Etapa 24): concorrência regional, ranking,
// oportunidades e relatórios. A HUD só renderiza o relatório pronto
// (systems/competition.js decide) e devolve intenções (campanha, prêmio,
// atalho). Mapa regional ilustrado em CSS/SVG — nenhum shopping rival é
// renderizado em 3D.

import { formatMoney } from '../systems/economy.js';
import { ICONS } from './icons.js';

const num = (v) => Number(v ?? 0).toLocaleString('pt-BR');
const pct = (v) => `${Number(v ?? 0).toLocaleString('pt-BR')}%`;

export const COMPETITION_TABS = [
  { id: 'visao', label: 'Visão geral' },
  { id: 'concorrentes', label: 'Concorrentes' },
  { id: 'ranking', label: 'Ranking' },
  { id: 'oportunidades', label: 'Oportunidades' },
  { id: 'relatorios', label: 'Relatórios' },
];

const logoBadge = (logo, primary, secondary, size = '') => `
  <span class="rival-logo ${size}" style="background:${primary};border-color:${secondary}">${logo}</span>`;

const bar = (value, color) => `
  <span class="mobility-mode-bar"><i style="width:${Math.min(100, Math.max(0, value))}%;background:${color}"></i></span>`;

function shareRows(report) {
  const rows = [
    {
      name: 'Seu Shopping Empire', logo: 'SE', primary: '#e2603f',
      secondary: '#f7c948', share: report.flow.sharePercent,
      visitors: report.visitorsWonPerMin, isPlayer: true,
    },
    ...report.rivals.map((rival) => ({
      name: rival.def.short, logo: rival.def.logo, primary: rival.def.primary,
      secondary: rival.def.secondary, share: rival.sharePercent,
      visitors: rival.visitorsPerMin, isPlayer: false,
    })),
  ].sort((a, b) => b.share - a.share);
  return rows.map((row) => `
    <div class="mobility-mode ${row.isPlayer ? 'is-player-row' : ''}">
      <span class="mobility-mode-label">${logoBadge(row.logo, row.primary, row.secondary, 'is-small')} ${row.name}</span>
      ${bar(row.share * 2.4, row.primary)}
      <strong>${pct(row.share)} · ~${num(row.visitors)}/min</strong>
    </div>`).join('');
}

function visaoHtml(report) {
  const { flow, market, ranking } = report;
  const dims = report.dims.map((dim) => `
    <div class="mobility-mode">
      <span class="mobility-mode-label">${dim.label}</span>
      ${bar(dim.player, dim.player >= dim.rivalAvg ? '#2e9e6b' : '#e2603f')}
      <strong>você ${Math.round(dim.player)} · região ${Math.round(dim.rivalAvg)}</strong>
    </div>`).join('');
  const demand = [...market.categoryDemand]
    .sort((a, b) => b.demand - a.demand)
    .map((cat) => `
      <div class="mobility-mode">
        <span class="mobility-mode-label">${cat.label}</span>
        ${bar(cat.demand, '#3a9ad9')}
        <strong>demanda ${Math.round(cat.demand)}/100 ${cat.trend >= 0 ? '↑' : '↓'}</strong>
      </div>`).join('');
  const recommendations = report.recommendations.map((rec) => `
    <article class="offline-upgrade infra-track">
      <strong>${ICONS.target} ${rec.title}</strong>
      <small>${rec.text}</small>
      <button class="soft-button" data-competition-route="${rec.route}">Ir resolver</button>
    </article>`).join('');
  return `
    <h3 class="finance-title">Participação de mercado</h3>
    <div class="mobility-modes">${shareRows(report)}</div>
    <ul class="panel-facts">
      <li>Mercado potencial: ~${num(report.potentialPerMin)} visitantes/min na região · você conquista ${num(report.visitorsWonPerMin)}/min (${pct(flow.sharePercent)}).</li>
      <li>Efeito no seu fluxo: ${flow.protectedStart
        ? 'início protegido — a concorrência ainda não afeta seus clientes (a partir de 3 lojas).'
        : `${flow.factorPercent >= 0 ? '+' : ''}${pct(flow.factorPercent)} de clientes pela posição regional (tetos +10%/−6%, visível na conta de clientes/min).`}</li>
      <li>População potencial ${num(market.population)} · poder de compra ${Math.round(market.purchasingPower)}/100 · crescimento regional +${pct(market.growthPercent)} · interesse por entretenimento ${Math.round(market.entertainmentInterest)}/100.</li>
      <li>Ranking: ${ranking.playerPosition}º de 7 · ${ranking.tier.label}${ranking.nextTier ? ` · próximo título: ${ranking.nextTier.label} (${ranking.nextTier.min} pts)` : ''}.</li>
    </ul>
    <h3 class="finance-title">Sua atratividade contra a média regional</h3>
    <div class="mobility-modes">${dims}</div>
    <h3 class="finance-title">Demanda regional por categoria</h3>
    <div class="mobility-modes">${demand}</div>
    <h3 class="finance-title">Inteligência comercial</h3>
    <div class="offline-upgrades infra-tracks">${recommendations}</div>`;
}

function concorrentesHtml(report) {
  const pins = report.rivals.map((rival) => `
    <span class="region-pin" style="left:${rival.def.map.x}%;top:${rival.def.map.y}%;background:${rival.def.primary};border-color:${rival.def.secondary}"
      title="${rival.def.name}">${rival.def.logo}</span>`).join('');
  const cards = report.rivals.map((rival) => `
    <article class="offline-upgrade infra-track rival-card">
      <strong>${logoBadge(rival.def.logo, rival.def.primary, rival.def.secondary)}
        ${rival.def.name} <small>${rival.position}º · ${pct(rival.sharePercent)}</small></strong>
      <small>${rival.def.profileLabel} · “${rival.def.slogan}”</small>
      <small>${rival.def.strategy}</small>
      <small class="infra-benefit">${rival.stores} lojas · nível ${rival.level} · reputação ${Math.round(rival.reputation)}/100 · popularidade ${Math.round(rival.popularity)}/100 · ~${num(rival.visitorsPerMin)} visitantes/min</small>
      <small>Categorias fortes: ${rival.categoryLabels.join(' · ')}</small>
      <small>Forças: ${rival.def.strengths.join(' · ')}<br>Fraquezas: ${rival.def.weaknesses.join(' · ')}</small>
      <small>Último movimento: ${rival.lastAction}.</small>
    </article>`).join('');
  return `
    <h3 class="finance-title">Mapa regional</h3>
    <div class="region-map" aria-label="Mapa ilustrado dos empreendimentos da região">
      <span class="region-road is-horizontal"></span>
      <span class="region-road is-vertical"></span>
      <span class="region-river"></span>
      ${pins}
      <span class="region-pin is-player" style="left:50%;top:48%" title="Seu Shopping Empire">SE</span>
      <span class="region-map-label" style="left:50%;top:58%">Você</span>
    </div>
    <p class="panel-note">Empreendimentos fictícios controlados pela simulação: evoluem no ritmo do seu estágio, sem renderizar outras cidades.</p>
    <h3 class="finance-title">Concorrentes</h3>
    <div class="offline-upgrades infra-tracks">${cards}</div>`;
}

function rankingHtml(report) {
  const rows = report.ranking.rows.map((row) => `
    <div class="mobility-mode ${row.isPlayer ? 'is-player-row' : ''}">
      <span class="mobility-mode-label"><strong>${row.position}º</strong>
        ${logoBadge(row.logo, row.primary, row.secondary, 'is-small')} ${row.short}</span>
      ${bar(row.composite, row.primary)}
      <strong>${num(row.composite)} pts · ${pct(row.sharePercent)}</strong>
    </div>`).join('');
  const events = report.events.map((entry) => `
    <article class="offline-upgrade infra-track">
      <strong>${ICONS[entry.def.icon] ?? ICONS.trophy} ${entry.def.name}
        <small>${entry.claimed ? 'premiado neste ciclo ✓' : entry.winning ? 'você está vencendo' : 'rival à frente'}</small></strong>
      <small>${entry.def.description}</small>
      <small class="infra-benefit">Você ${num(entry.value)} · melhor rival ${num(entry.bestRival)} · prêmio ${formatMoney(entry.def.reward)} + troféu no painel</small>
      ${entry.claimed
        ? '<button class="offline-buy" disabled>Resgatado neste ciclo</button>'
        : `<button class="offline-buy" data-competition-claim="${entry.def.id}" ${entry.winning ? '' : 'disabled'}>${entry.winning ? `Resgatar ${formatMoney(entry.def.reward)}` : 'Ainda não venceu'}</button>`}
    </article>`).join('');
  return `
    <h3 class="finance-title">Ranking regional — ${report.ranking.tier.label}</h3>
    <div class="mobility-modes">${rows}</div>
    <ul class="panel-facts">
      <li>Pontuação composta: atratividade, reputação, entretenimento, acesso, tamanho e popularidade. Atualiza com a simulação.</li>
      <li>Ciclo de premiação regional: ${report.cycleProgressPercent}% percorrido (ciclo ${report.cycle + 1}).</li>
    </ul>
    <h3 class="finance-title">Eventos competitivos</h3>
    <div class="offline-upgrades infra-tracks">${events}</div>`;
}

function oportunidadesHtml(report) {
  const categories = [...report.categories]
    .sort((a, b) => b.demand - a.demand)
    .map((cat) => `
      <div class="mobility-mode">
        <span class="mobility-mode-label">${cat.label}</span>
        ${bar(cat.playerScore, cat.status === 'destaque' ? '#2e9e6b' : cat.status === 'disputada' ? '#f2a03d' : '#e2603f')}
        <strong>${cat.status} · você ${Math.round(cat.playerScore)}${cat.rivalName ? ` · ${cat.rivalName} ${Math.round(cat.rivalScore)}` : ''} · demanda ${Math.round(cat.demand)}</strong>
      </div>`).join('');
  const brands = report.brands.map((brand) => `
    <article class="offline-upgrade infra-track">
      <strong>${logoBadge(brand.logo, brand.primary, brand.secondary)} ${brand.name}
        <small>prestígio ${brand.prestige}</small></strong>
      <small>${brand.storeName} · ${brand.categoryLabel} · ${brand.statusLabel}</small>
      <small class="infra-benefit">Apelo do seu shopping ${Math.round(brand.playerAppeal)}/100 · ${brand.rivalName} ${Math.round(brand.rivalAppeal)}/100 · taxa de instalação ${brand.feeFactor < 1 ? `${Math.round((1 - brand.feeFactor) * 100)}% mais barata` : brand.feeFactor > 1 ? `${Math.round((brand.feeFactor - 1) * 100)}% mais cara` : 'normal'} — a disputa nunca bloqueia a marca.</small>
      <button class="soft-button" data-competition-route="construir">Ver no catálogo</button>
    </article>`).join('');
  const campaigns = report.campaigns.map((entry) => {
    const def = entry.def;
    const button = entry.active
      ? `<button class="offline-buy" disabled>No ar · faltam ${entry.remainingMinutes} min</button>`
      : entry.cooldownMinutes > 0
        ? `<button class="offline-buy" disabled>Volta em ${entry.cooldownMinutes} min</button>`
        : entry.gaps.length
          ? `<button class="offline-buy" data-competition-campaign="${def.id}" title="Requer ${entry.gaps.join(' e ')}">Lançar · ${formatMoney(def.cost)}</button>`
          : `<button class="offline-buy" data-competition-campaign="${def.id}" ${entry.afford ? '' : 'disabled'}>${entry.afford ? 'Lançar' : 'Sem saldo'} · ${formatMoney(def.cost)}</button>`;
    return `
    <article class="offline-upgrade infra-track">
      <strong>${ICONS[def.icon] ?? ICONS.megaphone} ${def.name}
        <small>${def.durationMinutes} min · atratividade +${def.boost}</small></strong>
      <small>${def.description}</small>
      ${entry.gaps.length ? `<small class="infra-benefit">Requer ${entry.gaps.join(' e ')}.</small>` : ''}
      ${button}
    </article>`;
  }).join('');
  return `
    <h3 class="finance-title">Categorias disputadas</h3>
    <div class="mobility-modes">${categories}</div>
    <h3 class="finance-title">Marcas disputadas</h3>
    <div class="offline-upgrades infra-tracks">${brands || '<p class="panel-note">Todas as marcas prestigiadas já estão no seu shopping.</p>'}</div>
    <h3 class="finance-title">Campanhas competitivas</h3>
    <p class="panel-note">Disputam a atenção regional somando atratividade temporária com teto, respeitando o marketing existente — sem bônus duplicado.</p>
    <div class="offline-upgrades infra-tracks">${campaigns}</div>`;
}

function relatoriosHtml(report) {
  const history = report.history;
  const points = history.map((entry, index) => {
    const x = history.length > 1 ? (index / (history.length - 1)) * 100 : 50;
    const y = 92 - Math.min(88, entry.share * 2.6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const chart = history.length > 1
    ? `<svg class="share-chart" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Histórico de participação de mercado">
        <polyline points="${points}" fill="none" stroke="#e2603f" stroke-width="2.4" vector-effect="non-scaling-stroke"/>
      </svg>`
    : '<p class="panel-note">O histórico de participação nasce a partir de agora, com amostras a cada 15 min de jogo — nenhum passado inventado.</p>';
  const trophies = report.trophies.length
    ? report.trophies.map((trophy) => {
      const def = report.events.find((e) => e.def.id === trophy.id)?.def;
      return `<li>${ICONS.trophy} ${def?.name ?? trophy.id} · ciclo ${trophy.cycle + 1}</li>`;
    }).join('')
    : '<li>Nenhum troféu regional ainda — vença um evento na aba Ranking.</li>';
  return `
    <h3 class="finance-title">Evolução da participação</h3>
    ${chart}
    <ul class="panel-facts">
      <li>Participação atual ${pct(report.flow.sharePercent)} · variação no histórico ${report.shareDelta >= 0 ? '+' : ''}${pct(report.shareDelta)} · pico ${pct(report.stats.peakShare)}.</li>
      <li>Melhor posição no ranking: ${report.stats.bestRank}º · visitantes conquistados acumulados ~${num(Math.round(report.stats.visitorsWon))}.</li>
      <li>Campanhas competitivas: ${report.stats.campaignsStarted} lançada(s), ${formatMoney(report.stats.campaignSpend)} investidos · prêmios regionais: ${report.stats.awardsWon} (${formatMoney(report.stats.awardMoney)}).</li>
      <li>Fluxo atual conquistado: ${num(report.visitorsWonPerMin)} clientes/min de ~${num(report.potentialPerMin)} potenciais na região.</li>
    </ul>
    <h3 class="finance-title">Troféus regionais</h3>
    <ul class="panel-facts">${trophies}</ul>
    <h3 class="finance-title">Comparativo rápido</h3>
    <div class="mobility-modes">${shareRows(report)}</div>`;
}

export function competitionPanelHtml(report, tab = 'visao') {
  const { flow, ranking } = report;
  const tabs = COMPETITION_TABS.map((entry) => `
    <button data-competition-tab="${entry.id}" class="${entry.id === tab ? 'is-selected' : ''}">${entry.label}</button>`).join('');
  const body = tab === 'concorrentes' ? concorrentesHtml(report)
    : tab === 'ranking' ? rankingHtml(report)
      : tab === 'oportunidades' ? oportunidadesHtml(report)
        : tab === 'relatorios' ? relatoriosHtml(report)
          : visaoHtml(report);
  return `
    <div class="panel-head">
      <span class="panel-icon">${ICONS.mercado}</span>
      <div>
        <h2>Central de Mercado</h2>
        <small class="panel-subtitle">Concorrência regional · saldo ${formatMoney(report.money)}</small>
      </div>
      <span class="panel-badge ${flow.factorPercent >= 0 ? 'panel-badge-open' : 'panel-badge-warn'}">${pct(flow.sharePercent)} do mercado · ${ranking.playerPosition}º</span>
    </div>
    <div class="segmented competition-tabs" role="group" aria-label="Abas da Central de Mercado">${tabs}</div>
    ${body}`;
}
