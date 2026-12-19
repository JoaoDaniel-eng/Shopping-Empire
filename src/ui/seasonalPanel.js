// Central de Eventos (Etapa 26): calendário sazonal interno, data
// selecionada com níveis de qualidade, decoração/cosméticos permanentes e
// resultados reais das edições. A HUD só renderiza o relatório pronto
// (systems/seasonal.js decide) e devolve intenções.

import { formatMoney } from '../systems/economy.js';
import { ICONS } from './icons.js';

export const SEASONAL_TABS = [
  { id: 'calendario', label: 'Calendário' },
  { id: 'evento', label: 'Evento' },
  { id: 'decoracao', label: 'Decoração' },
  { id: 'resultados', label: 'Resultados' },
];

const num = (v) => Math.round(Number(v ?? 0)).toLocaleString('pt-BR');
const bar = (value, color = '#b91c1c') => `
  <span class="mobility-mode-bar"><i style="width:${Math.min(100, Math.max(0, value * 100))}%;background:${color}"></i></span>`;

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function statusLabel(card) {
  if (card.status === 'organizado') return `Organizado · faltam ${card.daysRemaining} dia(s) de jogo`;
  if (card.status === 'preparando') return `Preparando · começa em ${card.startsInDays} dia(s)`;
  if (card.status === 'atual') return `Acontecendo agora · faltam ${card.daysRemaining} dia(s) de jogo`;
  return `Em ${card.startsInDays} dia(s) de jogo`;
}

function eventCardHtml(card, selectedId) {
  const def = card.def;
  return `
  <article class="offline-upgrade infra-track rival-card">
    <strong><span class="rival-logo" style="background:${def.color};border-color:${def.color}">${ICONS[def.icon] ?? ICONS.star}</span>
      ${def.name} · Ano ${card.year}</strong>
    <small>${MONTHS[def.month - 1]} · ${def.durationDays} dias de jogo · ${statusLabel(card)}</small>
    <small class="infra-benefit">${def.description}</small>
    <small class="infra-benefit">Categorias em alta: ${card.categoriesLabel} · produto temático: ${def.productName}${card.cosmeticUnlocked ? ' · cosmético já desbloqueado' : ''}</small>
    <div class="seasonal-actions">
      <button class="${selectedId === def.id ? 'offline-buy' : 'soft-button'}" data-seasonal-select="${def.id}">Ver evento</button>
      ${card.canOrganize ? `<button class="offline-buy" data-seasonal-organize="${def.id}:basico">Organizar · ${formatMoney(def.baseCost)}</button>` : ''}
    </div>
  </article>`;
}

function calendarioHtml(report, selectedId) {
  const current = report.current.length
    ? report.current.map((card) => eventCardHtml(card, selectedId)).join('')
    : '<p class="panel-note">Nenhuma data comemorativa hoje no calendário interno — a próxima já pode ser preparada.</p>';
  const upcoming = report.upcoming.slice(0, 4)
    .map((card) => eventCardHtml(card, selectedId)).join('');
  const yearRows = report.all.map((card) => `
    <button class="seasonal-year-row ${selectedId === card.def.id ? 'is-selected' : ''}" data-seasonal-select="${card.def.id}">
      <span class="seasonal-year-month">${MONTHS[card.def.month - 1]}</span>
      <span class="seasonal-year-name"><i style="background:${card.def.color}"></i>${card.def.name}</span>
      <span class="seasonal-year-meta">${card.def.durationDays}d · ${card.status === 'atual' || card.status === 'organizado' ? 'agora' : `em ${card.startsInDays}d`}${card.cosmeticUnlocked ? ' · ★' : ''}</span>
    </button>`).join('');
  return `
    <h3 class="finance-title">Acontecendo agora</h3>
    <div class="offline-upgrades infra-tracks">${current}</div>
    <h3 class="finance-title">Próximas datas</h3>
    <div class="offline-upgrades infra-tracks">${upcoming}</div>
    <h3 class="finance-title">Ano inteiro</h3>
    <div class="seasonal-year">${yearRows}</div>
    <p class="panel-note">Calendário interno do jogo: 1 dia = ${report.calendar.minutesPerDay} min de jogo, mês de ${report.calendar.daysPerMonth} dias, ano de ${num(report.calendar.yearMinutes)} min (30h). As datas voltam todo ano; cosméticos desbloqueados (★) ficam para sempre.</p>`;
}

function eventoHtml(report, selectedId) {
  const org = report.organized;
  const card = report.all.find((c) => c.def.id === selectedId)
    ?? report.current[0] ?? report.upcoming[0] ?? report.all[0];
  const def = card.def;
  const isOrganized = org && org.def.id === def.id;
  const tiers = report.tiers.map(({ tier, gaps }) => {
    const cost = Math.round(def.baseCost * tier.costFactor);
    const afford = report.spendable >= cost;
    const disabled = !card.canOrganize || gaps.length > 0 || !afford;
    const reason = gaps.length
      ? `Requer ${gaps.join(' e ')}.`
      : !afford
        ? 'Saldo livre insuficiente (fora da reserva).'
        : card.alreadyOrganizedThisYear
          ? 'Edição deste ano já organizada — volta no ano que vem.'
          : !card.canOrganize
            ? 'Organize a partir de 5 dias de jogo antes da data, uma comemoração por vez.'
            : tier.description;
    return `
    <article class="offline-upgrade infra-track rival-card">
      <strong>${tier.label} · ${formatMoney(cost)}</strong>
      <small>Capacidade de referência ${num(tier.capacity)} visitantes · operação ${formatMoney(tier.operationPerMin)}/min durante a data</small>
      <small class="infra-benefit">${reason}</small>
      <div class="seasonal-actions">
        <button class="offline-buy" data-seasonal-organize="${def.id}:${tier.id}" ${disabled ? 'disabled' : ''}>Organizar neste nível</button>
      </div>
    </article>`;
  }).join('');

  let organizedBlock = '';
  if (isOrganized) {
    const edition = org.edition;
    const reward = org.reward;
    organizedBlock = `
    <article class="offline-upgrade infra-track rival-card">
      <strong>${org.inWindow ? 'Comemoração em andamento' : 'Preparação em andamento'} · ${org.tier.label}</strong>
      <small>${org.inWindow
        ? `Faltam ${org.daysRemaining} dia(s) de jogo (${num(org.minutesRemaining)} min)`
        : `Começa em ${num(org.startsInMinutes)} min de jogo`} · fluxo sazonal +${report.effects.bonusPercent.toLocaleString('pt-BR')}% (teto +${report.effects.flowCapPercent}%) · popularidade +${report.effects.popularityBonus}</small>
      <small class="infra-benefit">Objetivo: receber ${num(edition.objectiveTarget)} visitantes durante a edição — ${num(edition.visitors)} até agora${edition.objectiveMet ? ' · objetivo cumprido!' : ''}</small>
      ${bar(org.objectiveProgress, def.color)}
      <small class="infra-benefit">Receita no período ${formatMoney(edition.revenue)} · produtos temáticos vendidos ${num(edition.thematicUnits)} · gasto na edição ${formatMoney(edition.spent)}</small>
      <small class="infra-benefit">Recompensa do objetivo: ${formatMoney(reward.money)} + ${reward.xp} XP + cosmético permanente “${reward.cosmetic.label}”.</small>
      <div class="seasonal-actions">
        <button class="soft-button" data-seasonal-activity="1" ${org.activity || !org.inWindow ? 'disabled' : ''}>
          ${org.activity ? `${org.activity.name} em andamento` : `Atividade: ${def.activity.name} · ${formatMoney(org.activityCost)}`}
        </button>
        <button class="soft-button" data-seasonal-campaign="1">Campanha sazonal no marketing</button>
        ${edition.objectiveMet && !edition.rewardClaimed
          ? `<button class="offline-buy" data-seasonal-claim="${def.id}@${org.year}">Resgatar recompensa</button>`
          : ''}
      </div>
      <small class="infra-benefit">Atividade: ${def.activity.name} · capacidade ${num(org.activityCapacity)} visitantes · ${def.activity.durationMinutes} min · atrai movimento dentro do teto sazonal. A campanha usa o centro de marketing (mesmos limites e tetos).</small>
    </article>`;
  }

  return `
    <article class="offline-upgrade infra-track rival-card">
      <strong><span class="rival-logo" style="background:${def.color};border-color:${def.color}">${ICONS[def.icon] ?? ICONS.star}</span>
        ${def.name} · Ano ${card.year}</strong>
      <small>${MONTHS[def.month - 1]} · ${def.durationDays} dias de jogo · ${statusLabel(card)}</small>
      <small class="infra-benefit">${def.description}</small>
      <small class="infra-benefit">Categorias em alta: ${card.categoriesLabel}. Produto temático temporário nas lojas dessas categorias: <strong>${def.productName}</strong> (estoque real, preço e reposição no painel Estoque).</small>
      <small class="infra-benefit">Atividade temática: ${def.activity.name} · recompensa cosmética: ${def.cosmetic.label}${card.cosmeticUnlocked ? ' (já desbloqueada)' : ''}.</small>
    </article>
    ${organizedBlock}
    <h3 class="finance-title">Nível de qualidade da comemoração</h3>
    <div class="offline-upgrades infra-tracks">${tiers}</div>
    <p class="panel-note">Organizar instala a decoração temática 3D na praça e no arco da entrada, entrega o kit inicial de produto temático às lojas das categorias e atrai movimento com teto — campanha, concorrência e especiais continuam nos tetos combinados de sempre.</p>`;
}

function decoracaoHtml(report) {
  const cards = report.cosmetics.map(({ cosmetic, eventName, unlocked, equipped }) => `
    <article class="offline-upgrade infra-track rival-card">
      <strong>${unlocked ? '★' : ICONS.lock} ${cosmetic.label}</strong>
      <small>${eventName} · ${{ decoracao: 'decoração', acessorio: 'acessório', roupa: 'roupa', fachada: 'fachada', veiculo: 'veículo temático', arquitetura: 'elemento arquitetônico', trofeu: 'troféu' }[cosmetic.kind] ?? cosmetic.kind}</small>
      <small class="infra-benefit">${unlocked
        ? (equipped ? 'Equipado na praça agora — fica o ano todo.' : 'Desbloqueado para sempre. Equipe para exibir na praça.')
        : 'Cumpra o objetivo da data e resgate a recompensa para desbloquear.'}</small>
      ${unlocked ? `<div class="seasonal-actions"><button class="${equipped ? 'soft-button' : 'offline-buy'}" data-seasonal-cosmetic="${cosmetic.id}">${equipped ? 'Retirar da praça' : 'Equipar na praça'}</button></div>` : ''}
    </article>`).join('');
  return `
    <p class="panel-note">A decoração temática da data organizada aparece automaticamente na praça. Cosméticos de recompensa são permanentes: roupas/acessórios, fachadas, veículos temáticos, elementos arquitetônicos e troféus da coleção.</p>
    <div class="offline-upgrades infra-tracks">${cards}</div>`;
}

function resultadosHtml(report) {
  const stats = report.stats;
  const pending = report.pending.map(({ key, edition, reward }) => `
    <article class="offline-upgrade infra-track rival-card">
      <strong>Recompensa pronta · ${edition.eventId}</strong>
      <small>Objetivo cumprido com ${num(edition.visitors)} visitantes.</small>
      <small class="infra-benefit">${formatMoney(reward.money)} + ${reward.xp} XP + “${reward.cosmetic.label}”.</small>
      <div class="seasonal-actions"><button class="offline-buy" data-seasonal-claim="${key}">Resgatar</button></div>
    </article>`).join('');
  const history = report.history.length ? report.history.map((h) => `
    <article class="offline-upgrade infra-track rival-card">
      <strong>${h.name} · Ano ${h.year}</strong>
      <small>${num(h.visitors)} visitantes · receita ${formatMoney(h.revenue)} · gasto ${formatMoney(h.spent)}${h.satisfaction != null ? ` · satisfação ${h.satisfaction}/100` : ''}</small>
      <small class="infra-benefit">Produtos temáticos ${num(h.thematicUnits)} · objetivo ${h.objectiveMet ? 'cumprido' : 'não cumprido'}.</small>
    </article>`).join('')
    : '<p class="panel-note">Nenhuma edição encerrada ainda — organize a data atual e os resultados aparecem aqui.</p>';
  const ann = report.anniversary;
  return `
    <div class="offline-upgrades infra-tracks">
      <article class="offline-upgrade infra-track rival-card">
        <strong>Resumo sazonal</strong>
        <small>${num(stats.eventsOrganized)} data(s) organizada(s) · ${num(stats.eventsCompleted)} encerrada(s) · ${num(stats.activities)} atividade(s) · ${num(stats.campaigns)} campanha(s)</small>
        <small class="infra-benefit">Visitantes durante comemorações ${num(stats.visitorsAttracted)} · receita no período ${formatMoney(stats.revenueDuringEvents)} · produtos temáticos ${num(stats.thematicUnits)}</small>
        <small class="infra-benefit">Gasto sazonal ${formatMoney(stats.totalSpent)} · recompensas ${formatMoney(stats.totalRewards)} · cosméticos ${report.cosmetics.filter((c) => c.unlocked).length}/${report.cosmetics.length}</small>
      </article>
      <article class="offline-upgrade infra-track rival-card">
        <strong>Aniversário do shopping</strong>
        <small>${ann.stores} lojas · reputação ${ann.reputation}/100 · ${num(ann.totalVisitors)} visitantes acumulados · ${ann.achievements} conquistas</small>
        <small class="infra-benefit">Celebrado ${num(ann.celebrated)} vez(es) — todo dezembro, com decoração exclusiva, show e recompensas conforme a evolução do empreendimento.</small>
      </article>
    </div>
    ${pending ? `<h3 class="finance-title">Recompensas pendentes</h3><div class="offline-upgrades infra-tracks">${pending}</div>` : ''}
    <h3 class="finance-title">Edições encerradas</h3>
    <div class="offline-upgrades infra-tracks">${history}</div>`;
}

export function seasonalPanelHtml(report, tab = 'calendario', selectedId = null) {
  const tabs = SEASONAL_TABS.map((t) => `
    <button data-seasonal-tab="${t.id}" class="${t.id === tab ? 'is-selected' : ''}">${t.label}</button>`).join('');
  const body = tab === 'evento' ? eventoHtml(report, selectedId)
    : tab === 'decoracao' ? decoracaoHtml(report)
      : tab === 'resultados' ? resultadosHtml(report)
        : calendarioHtml(report, selectedId);
  const org = report.organized;
  return `
    <div class="panel-head">
      <span class="panel-icon">${ICONS.eventos}</span>
      <div>
        <h2>Central de Eventos</h2>
        <small class="panel-subtitle">${report.date.label} · saldo ${formatMoney(report.money)}</small>
      </div>
      <span class="panel-badge ${org ? 'panel-badge-open' : ''}">${org ? `${org.def.name} ${org.inWindow ? 'em andamento' : 'em preparação'}` : 'nenhuma data organizada'}</span>
    </div>
    <div class="segmented competition-tabs" role="group" aria-label="Abas da Central de Eventos">${tabs}</div>
    ${body}`;
}
