// Central de Relacionamento (Etapa 25): visitantes especiais nomeados,
// fidelidade, avaliações reais, oportunidades e programa de benefícios.
// A HUD só renderiza o relatório pronto (systems/specialVisitors.js decide)
// e devolve intenções (benefício, evento, resgate, atalho).

import { formatMoney } from '../systems/economy.js';
import { ICONS } from './icons.js';

const num = (v) => Number(v ?? 0).toLocaleString('pt-BR');

export const SPECIAL_TABS = [
  { id: 'visitantes', label: 'Visitantes' },
  { id: 'fidelidade', label: 'Fidelidade' },
  { id: 'avaliacoes', label: 'Avaliações' },
  { id: 'oportunidades', label: 'Oportunidades' },
  { id: 'relacionamento', label: 'Relacionamento' },
];

const initials = (name) => name
  .replace(/^(Dona|Seu)\s+/, '')
  .split(/\s+/)
  .slice(0, 2)
  .map((part) => part[0])
  .join('')
  .toUpperCase();

const avatar = (person) => `
  <span class="rival-logo" style="background:#${person.def.look.primary.toString(16).padStart(6, '0')};border-color:#${person.def.look.accent.toString(16).padStart(6, '0')}">${initials(person.def.name)}</span>`;

const bar = (value, color = '#2e9e6b') => `
  <span class="mobility-mode-bar"><i style="width:${Math.min(100, Math.max(0, value))}%;background:${color}"></i></span>`;

function personCard(person) {
  if (!person.unlocked) {
    return `
    <article class="offline-upgrade infra-track rival-card">
      <strong>${avatar(person)} ${person.def.name} · ${person.kindLabel}</strong>
      <small>${person.trait}</small>
      <small class="infra-benefit">${ICONS.lock} Ainda não visita: requer ${person.gaps.join(' e ')}.</small>
    </article>`;
  }
  const status = person.present
    ? `Agora no shopping${person.currentStoreName ? ` · em ${person.currentStoreName}` : ''}`
    : person.visits
      ? `Próxima visita em ~${person.nextVisitMinutes} min de jogo`
      : 'Primeira visita a caminho';
  return `
    <article class="offline-upgrade infra-track rival-card">
      <strong>${avatar(person)} ${person.def.name} · ${person.kindLabel}</strong>
      <small>${person.personalityLabel} · ${person.def.ageLabel} · ${person.def.style}${person.def.followers ? ` · ${person.def.followers}` : ''}</small>
      <small class="infra-benefit">Favoritas: ${person.favorites.join(' e ')} · poder de compra ${person.def.purchasingPower.toLocaleString('pt-BR')}× · ${person.trait}</small>
      <small class="infra-benefit">${status} · ${person.visits} visita(s) · satisfação ${person.satisfaction}/100 · gasto atribuído ${formatMoney(person.totalSpend)}${person.favoriteStoreName ? ` · loja favorita: ${person.favoriteStoreName}` : ''}</small>
      <small class="infra-benefit">Fidelidade: <strong>${person.tier.label}</strong> (${person.loyaltyPoints} pts${person.tier.next ? ` · próximo: ${person.tier.next.label} aos ${person.tier.next.points}` : ' · nível máximo'})</small>
      ${bar(person.tier.progress * 100, '#f2b544')}
    </article>`;
}

function visitantesHtml(report) {
  const present = report.present.length
    ? report.present.map((p) => `${p.def.name} (${p.kindLabel})`).join(' · ')
    : 'nenhum neste momento';
  return `
    <ul class="panel-facts">
      <li>Visitantes especiais são uma fatia nomeada do seu fluxo de clientes — o gasto deles sai das vendas reais das lojas, sem dinheiro artificial.</li>
      <li>Efeito atual no fluxo: <strong>+${report.flow.bonusPercent.toLocaleString('pt-BR')}%</strong> (fidelidade +${report.flow.loyaltyPercent.toLocaleString('pt-BR')}% · programa +${report.flow.programPercent.toLocaleString('pt-BR')}% · visibilidade +${report.flow.temporaryPercent.toLocaleString('pt-BR')}%, teto +${report.flow.capPercent}%).</li>
      <li>Agora no mapa (anel colorido nos pés): ${present}.</li>
      <li>${report.unlockedCount} de ${report.people.length} rostos conhecidos já podem visitar · ${report.knownCount} já visitaram.</li>
    </ul>
    <h3 class="finance-title">Rostos conhecidos</h3>
    <div class="offline-upgrades infra-tracks">${report.people.map(personCard).join('')}</div>`;
}

function fidelidadeHtml(report) {
  const rows = [...report.people]
    .filter((p) => p.unlocked)
    .sort((a, b) => b.loyaltyPoints - a.loyaltyPoints)
    .map((person) => `
      <div class="mobility-mode">
        <span class="mobility-mode-label">${avatar(person)} ${person.def.name}</span>
        ${bar(person.tier.progress * 100, '#f2b544')}
        <strong>${person.tier.label} · ${person.loyaltyPoints} pts · ${person.visits} visitas</strong>
      </div>`).join('');
  const history = report.history.length
    ? report.history.map((h) => `
      <li>${h.personName}${h.storeName ? ` em ${h.storeName}` : ''} · gasto atribuído ${formatMoney(h.spend)}</li>`).join('')
    : '<li>Nenhuma visita concluída ainda — os primeiros rostos conhecidos chegam com o movimento.</li>';
  return `
    <ul class="panel-facts">
      <li>Níveis: Visitante → Cliente recorrente → Cliente fiel → Cliente especial → Cliente VIP. Fidelidade sobe com visitas satisfatórias e faz a pessoa voltar mais cedo e preferir seu shopping.</li>
      <li>${report.loyalCount} cliente(s) fiel(is) ou acima · ${report.vipTierCount} no nível VIP${report.avgSatisfaction !== null ? ` · satisfação média dos conhecidos ${report.avgSatisfaction}/100` : ''}.</li>
    </ul>
    <h3 class="finance-title">Relacionamento por pessoa</h3>
    <div class="mobility-modes">${rows}</div>
    <h3 class="finance-title">Visitas recentes</h3>
    <ul class="panel-facts">${history}</ul>`;
}

function avaliacoesHtml(report) {
  const dims = Object.entries(report.reviewScores.dims).map(([id, score]) => `
    <div class="mobility-mode">
      <span class="mobility-mode-label">${{
        atendimento: 'Atendimento', variedade: 'Variedade de lojas',
        produtos: 'Produtos e estoque', precos: 'Preços',
        entretenimento: 'Entretenimento', limpeza: 'Limpeza e organização',
        acessibilidade: 'Acesso e transporte',
      }[id] ?? id}</span>
      ${bar(score, score >= 62 ? '#2e9e6b' : '#e2603f')}
      <strong>${Math.round(score)}/100</strong>
    </div>`).join('');
  const reviews = report.reviews.length
    ? report.reviews.map((review) => `
      <article class="offline-upgrade infra-track">
        <strong>${ICONS.star} ${review.personName} · ${review.kindLabel} — ${review.stars.toLocaleString('pt-BR')} de 5</strong>
        <small>“${review.comment}”${review.storeName ? ` · visita a ${review.storeName}` : ''}</small>
        ${review.weakestLabel ? `<small class="infra-benefit">Ponto mais fraco hoje: ${review.weakestLabel}. ${review.fix ?? ''}</small>
        <button class="soft-button" data-special-route="${review.route}">Ir resolver</button>` : ''}
      </article>`).join('')
    : '<p class="panel-note">Nenhuma avaliação ainda. Influenciadores publicam a cada visita; os demais, a cada poucas visitas — sempre pelas condições reais do shopping.</p>';
  return `
    <ul class="panel-facts">
      <li>Nota média das condições reais hoje: <strong>${Math.round(report.reviewScores.avg)}/100</strong>. Avaliação positiva ajuda reputação e popularidade (com teto); a negativa aponta o problema corrigível.</li>
    </ul>
    <h3 class="finance-title">Condições avaliadas</h3>
    <div class="mobility-modes">${dims}</div>
    <h3 class="finance-title">Avaliações recentes</h3>
    <div class="offline-upgrades infra-tracks">${reviews}</div>`;
}

function oportunidadesHtml(report) {
  const opportunities = report.opportunities.length
    ? report.opportunities.map((opp) => `
      <article class="offline-upgrade infra-track">
        <strong>${ICONS.target} ${opp.title}</strong>
        <small>${opp.personName}: ${opp.description}</small>
        <small class="infra-benefit">Progresso ${num(opp.value)} de ${num(opp.target)} · recompensa ${formatMoney(opp.rewardMoney)} + ${opp.rewardXp} XP</small>
        <button class="offline-buy" data-special-claim="${opp.id}" ${opp.ready ? '' : 'disabled'}>${opp.ready ? `Resgatar ${formatMoney(opp.rewardMoney)}` : 'Em andamento'}</button>
      </article>`).join('')
    : '<p class="panel-note">Nenhuma oportunidade aberta. Empresários, influenciadores, VIPs e celebridades geram oportunidades depois de algumas visitas.</p>';
  const events = report.events.map((entry) => {
    const { def } = entry;
    let button;
    if (entry.active) {
      button = `<button class="offline-buy" disabled>Em andamento · faltam ${entry.remainingMinutes} min</button>`;
    } else if (entry.gaps.length) {
      button = `<button class="offline-buy" disabled>Requer ${entry.gaps.join(' e ')}</button>`;
    } else if (entry.cooldownMinutes > 0) {
      button = `<button class="offline-buy" disabled>Volta em ${entry.cooldownMinutes} min</button>`;
    } else if (report.activeEvent) {
      button = '<button class="offline-buy" disabled>Outro evento em andamento</button>';
    } else {
      button = `<button class="offline-buy" data-special-event="${def.id}" ${entry.afford ? '' : 'disabled'}>Realizar por ${formatMoney(def.cost)}</button>`;
    }
    return `
      <article class="offline-upgrade infra-track">
        <strong>${ICONS[def.icon] ?? ICONS.star} ${def.name}</strong>
        <small>${def.description}</small>
        <small class="infra-benefit">${def.durationMinutes} min de jogo · visibilidade +${(def.flowBoost * 100).toLocaleString('pt-BR')}% de fluxo (dentro do teto temporário) · +${def.rewardXp} XP ao concluir</small>
        ${button}
      </article>`;
  }).join('');
  return `
    <h3 class="finance-title">Oportunidades abertas</h3>
    <div class="offline-upgrades infra-tracks">${opportunities}</div>
    <h3 class="finance-title">Eventos com visitantes especiais</h3>
    <div class="offline-upgrades infra-tracks">${events}</div>`;
}

function relacionamentoHtml(report) {
  const benefits = report.program.benefits.map((entry) => {
    const { def } = entry;
    let button;
    if (entry.active) {
      button = `<button class="offline-buy" data-special-benefit="${def.id}">Pausar benefício</button>`;
    } else if (entry.gaps.length) {
      button = `<button class="offline-buy" disabled>Requer ${entry.gaps.join(' e ')}</button>`;
    } else {
      button = `<button class="offline-buy" data-special-benefit="${def.id}" ${entry.afford ? '' : 'disabled'}>${entry.setupPaid ? 'Reativar' : `Ativar por ${formatMoney(def.setupCost)}`}</button>`;
    }
    return `
      <article class="offline-upgrade infra-track">
        <strong>${ICONS[def.icon] ?? ICONS.people} ${def.name}${entry.active ? ' · ativo' : ''}</strong>
        <small>${def.description}</small>
        <small class="infra-benefit">Operação ${formatMoney(def.costPerMin)}/min enquanto ativo · fluxo +${((def.effects.flow ?? 0) * 100).toLocaleString('pt-BR')}% · fidelidade +${Math.round((def.effects.loyaltyGain ?? 0) * 100)}%${def.effects.ticketDiscount ? ` · desconto real de ${(def.effects.ticketDiscount * 100).toLocaleString('pt-BR')}% no ticket` : ''}</small>
        ${button}
      </article>`;
  }).join('');
  return `
    <ul class="panel-facts">
      <li>Programa de relacionamento: ${report.program.activeCount} benefício(s) ativo(s) custando <strong>${formatMoney(report.program.costPerMin)}/min</strong> de operação, registrados nas finanças. Sem segunda moeda.</li>
      <li>Investido em ativação até aqui: ${formatMoney(report.program.totalSpend)} · gasto atribuído dos especiais: ${formatMoney(report.stats.attributedSpend)} em ${num(report.stats.visits)} visitas.</li>
    </ul>
    <div class="offline-upgrades infra-tracks">${benefits}</div>`;
}

export function specialVisitorsPanelHtml(report, tab = 'visitantes') {
  const body = {
    visitantes: visitantesHtml,
    fidelidade: fidelidadeHtml,
    avaliacoes: avaliacoesHtml,
    oportunidades: oportunidadesHtml,
    relacionamento: relacionamentoHtml,
  }[tab]?.(report) ?? visitantesHtml(report);
  return `
    <div class="panel-head">
      <span class="panel-icon">${ICONS.clientes ?? ICONS.crown}</span>
      <div>
        <h2>Central de Relacionamento</h2>
        <small class="panel-subtitle">Clientes VIP, fidelidade, avaliações e oportunidades</small>
      </div>
      <span class="panel-badge">${report.present.length} no shopping</span>
    </div>
    <div class="segmented competition-tabs" role="tablist" aria-label="Abas da Central de Relacionamento">
      ${SPECIAL_TABS.map((t) => `
        <button role="tab" data-special-tab="${t.id}" class="${t.id === tab ? 'is-selected' : ''}">${t.label}</button>`).join('')}
    </div>
    ${body}`;
}
