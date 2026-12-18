// ─────────────────────────────────────────────────────────────────────────────
// Central financeira (Etapa 19): abas Visão geral / Receitas / Despesas /
// Relatórios / Histórico / Empréstimos / Investimentos / Reservas, na
// identidade do jogo. Só renderiza o relatório pronto (main.js +
// systems/finance.js calculam) e devolve intenções via data-fin-* —
// a delegação de cliques mora na HUD e sobrevive aos re-renders.
// ─────────────────────────────────────────────────────────────────────────────

import {
  formatMoney, formatMoneyCompact, formatMoneyPerMin,
} from '../systems/economy.js';
import { FINANCE_CATEGORIES } from '../data/financeConfig.js';
import { ICONS } from './icons.js';

export const FINANCE_TABS = [
  { id: 'visao', label: 'Visão geral' },
  { id: 'receitas', label: 'Receitas' },
  { id: 'despesas', label: 'Despesas' },
  { id: 'relatorios', label: 'Relatórios' },
  { id: 'historico', label: 'Histórico' },
  { id: 'emprestimos', label: 'Empréstimos' },
  { id: 'investimentos', label: 'Investimentos' },
  { id: 'reservas', label: 'Reservas' },
];

const escapeHtml = (text) => String(text ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

const rate = (v) => Number(v ?? 0).toLocaleString('pt-BR', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const pct = (v, digits = 0) => `${(Number(v ?? 0) * 100).toLocaleString('pt-BR', {
  maximumFractionDigits: digits,
})}%`;
const signedMoney = (v) => `${v >= 0 ? '+' : '−'}${formatMoney(Math.abs(v))}`;
const dateTime = (t) => new Date(t).toLocaleString('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});
const minutesText = (minutes) => {
  if (minutes === null || minutes === undefined) return 'retorno indireto';
  if (minutes < 60) return `~${minutes} min`;
  if (minutes < 1440) return `~${(minutes / 60).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h de jogo`;
  return `~${(minutes / 1440).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias de jogo`;
};
const cell = (label, value, cls = '') =>
  `<div class="${cls}"><small>${label}</small><strong>${value}</strong></div>`;
const facts = (list) => `<ul class="panel-facts">${list.map((f) => `<li>${f}</li>`).join('')}</ul>`;

function healthHtml(center) {
  const health = center.health;
  const cls = health.label === 'Excelente' ? 'is-excellent'
    : health.label === 'Estável' ? 'is-stable'
      : health.label === 'Atenção' ? 'is-attention' : 'is-critical';
  return `
    <section class="fin-health ${cls}" aria-label="Saúde financeira">
      <div class="fin-health-head">
        <span class="fin-health-score">${health.score}</span>
        <div>
          <strong>Saúde financeira: ${health.label}</strong>
          <small>${health.overdue
            ? 'Parcela atrasada — regularize para liberar novo crédito.'
            : center.debt > 0
              ? `Dívida de ${formatMoney(center.debt)} · parcelas de ${formatMoneyPerMin(center.installmentPerMin)}`
              : 'Sem dívida no momento.'}</small>
        </div>
      </div>
      <div class="fin-health-bar"><i style="width:${health.score}%"></i></div>
      <div class="fin-factors">
        ${health.factors.map((factor) => `
          <div class="fin-factor">
            <span>${factor.label}<small>${factor.detail}</small></span>
            <strong>${factor.value}</strong>
            <i><b style="width:${factor.score}%"></b></i>
          </div>`).join('')}
      </div>
      ${health.recommendations.map((rec) => `
        <button class="fin-recommendation" data-fin-route="${rec.route}">
          ${ICONS.spark}<span>${rec.text}</span><span aria-hidden="true">›</span>
        </button>`).join('')}
    </section>`;
}

function overviewHtml(report, center, offlineSection) {
  const t = report.totals;
  const l = report.ledger;
  const next = center.nextInstallment;
  return `
    <div class="store-stats finance-summary">
      ${cell('Saldo total', formatMoney(center.money), 'is-balance')}
      ${cell('Saldo livre para gastar', formatMoney(center.spendable), 'is-net')}
      ${cell('Guardado em reservas', formatMoney(center.reserved))}
      ${cell('Lucro líquido', formatMoneyPerMin(t.netPerMin), 'is-net')}
      ${cell('Receita bruta', formatMoneyPerMin(t.grossPerMin))}
      ${cell('Despesas operacionais', `−${formatMoneyPerMin(t.expensesPerMin)}`, 'is-expense-cell')}
      ${cell('Receita por hora', `${formatMoney(t.grossPerHour)}/h`)}
      ${cell('Lucro por hora', `${formatMoney(t.netPerHour)}/h`, 'is-net')}
      ${cell('Dívida total', center.debt > 0 ? formatMoney(center.debt) : 'sem dívida', center.debt > 0 ? 'is-expense-cell' : '')}
      ${cell('Próxima parcela', next
        ? `${formatMoney(next.amount)} · ${next.overdue ? 'ATRASADA' : dateTime(next.dueAt)}`
        : 'nenhuma', next?.overdue ? 'is-expense-cell' : '')}
      ${cell('Clientes atendidos', `${t.customersPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min`)}
      ${cell('Limite de crédito livre', formatMoney(center.credit.available))}
    </div>
    ${healthHtml(center)}
    ${report.popularity ? `<h3 class="finance-title">Visitantes e popularidade</h3>
    ${facts([
      `Fluxo de visitantes: ${report.footTrafficPerMin.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}/min`,
      `Popularidade ${Math.round(report.popularity.score)}/100: ${report.popularity.trafficPercent >= 0 ? '+' : ''}${report.popularity.trafficPercent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% de fluxo`,
      `Satisfação dos visitantes: ${Math.round(report.visitorSatisfaction ?? 0)}/100 · reputação ${Math.round(report.reputationScore ?? 0)}/100 (${report.reputationCategory ?? ''})`,
    ])}` : ''}
    ${offlineSection}
    <h3 class="finance-title">Acumulado no livro-caixa</h3>
    ${facts([
      `Receita total acumulada: ${formatMoney(l.totalRevenue)} (vendas ${formatMoney(l.totalSales)} + aluguel ${formatMoney(l.totalRent)} + estacionamento ${formatMoney(l.totalParkingRevenue ?? 0)})`,
      `Despesas operacionais acumuladas: ${formatMoney(l.totalExpenses)} · lucro operacional acumulado: ${formatMoney(l.totalNetProfit)}`,
      `Construção: ${formatMoney(l.totalConstruction)} · melhorias: ${formatMoney(l.totalUpgrades ?? 0)} · expansões: ${formatMoney(l.totalExpansion ?? 0)} · arquitetura/andares: ${formatMoney(l.totalArchitecture ?? 0)}`,
      `Contratações/treinamentos: ${formatMoney(l.totalStaffing ?? 0)} · departamentos: ${formatMoney(l.totalAdministration ?? 0)} · qualidade operacional: ${formatMoney(l.totalOperationalQualityCosts ?? 0)}`,
      `Marketing investido: ${formatMoney(l.totalMarketingCosts ?? 0)} · receita adicional atribuída: ${formatMoney(l.totalMarketingRevenue ?? 0)} (parte das vendas)`,
      `Empréstimos recebidos: ${formatMoney(l.totalLoanReceived ?? 0)} · parcelas pagas: ${formatMoney(l.totalLoanPayments ?? 0)} (juros: ${formatMoney(l.totalLoanInterest ?? 0)})`,
      `Recompensas: ${formatMoney(l.totalRewards ?? 0)} · ganhos offline coletados: ${formatMoney(l.totalOfflineEarnings ?? 0)}`,
    ])}
    <p class="panel-note">Histórico financeiro registrado desde ${dateTime(center.startedAt)}. Saves antigos começam o histórico na atualização — o passado não é inventado. O saldo livre é o total menos o guardado em reservas.</p>`;
}

function revenueHtml(report, center) {
  const t = report.totals;
  const rows = report.stores.map((store) => `
    <div class="finance-row">
      <span class="finance-store">${store.name}<small>${store.kind} · Nv. ${store.level} · ${store.employees} func.</small></span>
      <span>${rate(store.salesPerMin)}</span>
      <span>${rate(store.rentPerMin)}</span>
      <span class="is-expense">−${rate(store.expensesPerMin)}</span>
      <span class="is-net">${rate(store.netPerMin)}</span>
    </div>`).join('');
  return `
    <div class="store-stats finance-summary">
      ${cell('Vendas das lojas', formatMoneyPerMin(t.storeRevenuePerMin ?? t.salesPerMin))}
      ${cell('Ingressos das atrações', `${formatMoneyPerMin(t.attractionRevenuePerMin ?? 0)} · ${Math.round(t.attractionSharePercent ?? 0)}% das vendas`)}
      ${cell('Aluguel das lojas', formatMoneyPerMin(t.rentPerMin))}
      ${cell('Estacionamento pago', formatMoneyPerMin(t.parkingPerMin ?? 0))}
      ${cell('Receita bruta total', formatMoneyPerMin(t.grossPerMin), 'is-net')}
      ${cell('Receita por hora', `${formatMoney(t.grossPerHour)}/h`)}
    </div>
    <h3 class="finance-title">Faturamento por estabelecimento (R$/min)</h3>
    <div class="finance-table">
      <div class="finance-row finance-head-row">
        <span>Estabelecimento</span><span>Vendas</span><span>Aluguel</span><span>Despesas</span><span>Líquido</span>
      </div>
      ${rows}
      <div class="finance-row finance-parking-row">
        <span class="finance-store">Estacionamento pago<small>${report.parking ? `${report.parking.occupiedTarget} veículo(s) · ${report.parking.priceLabel} por permanência` : 'receita complementar'}</small></span>
        <span>${rate(t.parkingPerMin ?? 0)}</span><span>—</span><span>—</span>
        <span class="is-net">${rate(t.parkingPerMin ?? 0)}</span>
      </div>
      <div class="finance-row finance-total-row">
        <span class="finance-store">Total<small>${t.stores} estabelecimento(s) · ${t.employees} funcionários</small></span>
        <span>${rate(t.salesPerMin + (t.parkingPerMin ?? 0))}</span>
        <span>${rate(t.rentPerMin)}</span>
        <span class="is-expense">−${rate(t.expensesPerMin)}</span>
        <span class="is-net">${rate(t.netPerMin)}</span>
      </div>
    </div>
    <p class="panel-note">Ingressos das atrações já estão dentro das vendas — nunca somam duas vezes. O aluguel é a parte que cada loja paga ao shopping.</p>`;
}

function expensesHtml(report, center) {
  const t = report.totals;
  const l = report.ledger;
  const share = (v) => (t.expensesPerMin > 0 ? pct(v / t.expensesPerMin) : '0%');
  const row = (label, value, detail) => `
    <div class="fin-expense-row">
      <span>${label}<small>${detail}</small></span>
      <strong>−${formatMoneyPerMin(value)}</strong>
      <em>${share(value)}</em>
    </div>`;
  return `
    <div class="store-stats finance-summary">
      ${cell('Despesas totais', `−${formatMoneyPerMin(t.expensesPerMin)}`, 'is-expense-cell')}
      ${cell('Despesas por hora', `−${formatMoney(t.expensesPerMin * 60)}/h`, 'is-expense-cell')}
      ${cell('Parcelas de empréstimo', center.installmentPerMin > 0 ? `−${formatMoneyPerMin(center.installmentPerMin)}` : 'nenhuma')}
      ${cell('Margem líquida', pct(t.grossPerMin > 0 ? t.netPerMin / t.grossPerMin : 0))}
    </div>
    <h3 class="finance-title">Despesas operacionais por tipo</h3>
    <div class="fin-expense-list">
      ${row('Salários das equipes das lojas', t.storeSalariesPerMin ?? t.salariesPerMin, 'funcionários e gerentes das lojas')}
      ${row('Salários dos departamentos', t.departmentSalariesPerMin ?? 0, 'equipes e gestores dos 8 departamentos')}
      ${row('Manutenção das lojas', t.maintenancePerMin, 'conservação proporcional ao valor das lojas')}
      ${row('Custos operacionais gerais', t.genericOperationalPerMin ?? t.operationalPerMin, 'energia, limpeza e administração do complexo')}
      ${row('Operação dos departamentos', t.departmentOperatingPerMin ?? 0, 'custo de funcionamento dos departamentos')}
      ${row('Infraestrutura de segurança', t.qualityOperatingPerMin ?? 0, 'câmeras, postos e central de monitoramento')}
    </div>
    <h3 class="finance-title">Gastos acumulados fora da operação</h3>
    ${facts([
      `Marketing: ${formatMoney(l.totalMarketingCosts ?? 0)} investidos (campanhas, promoções, eventos e espaços)`,
      `Infraestrutura/estacionamento: ${formatMoney(l.totalInfrastructure ?? 0)} · arquitetura e andares: ${formatMoney(l.totalArchitecture ?? 0)}`,
      `Eventos de entretenimento: ${formatMoney(l.totalEventCosts ?? 0)} · decoração: ${formatMoney(l.totalDecorations ?? 0)}`,
      `Contratos comerciais: ${formatMoney(l.totalContractFees ?? 0)} · melhorias offline: ${formatMoney(l.totalOfflineUpgrades ?? 0)}`,
      `Parcelas de empréstimo pagas: ${formatMoney(l.totalLoanPayments ?? 0)} (juros ${formatMoney(l.totalLoanInterest ?? 0)})`,
    ])}
    <p class="panel-note">Salários e custos contínuos são debitados uma única vez pelo tick da economia. Se o saldo cair abaixo do guardado, a reserva encolhe de forma registrada — o saldo nunca fica negativo.</p>`;
}

function chartHtml(series) {
  if (!series.length) {
    return '<p class="panel-note">Ainda sem dados neste período: jogue alguns minutos e o gráfico nasce dos registros reais.</p>';
  }
  const max = Math.max(1, ...series.map((s) => Math.max(s.revenue, s.expenses)));
  return `
    <div class="fin-chart" role="img" aria-label="Gráfico de receita e despesas do período">
      ${series.map((point) => `
        <div class="fin-chart-col" title="${dateTime(point.t)} · receita ${formatMoney(point.revenue)} · despesas ${formatMoney(point.expenses)} · líquido ${signedMoney(point.net)}">
          <i class="is-revenue" style="height:${Math.max(2, (point.revenue / max) * 100)}%"></i>
          <i class="is-expense" style="height:${Math.max(2, (point.expenses / max) * 100)}%"></i>
        </div>`).join('')}
    </div>
    <div class="fin-chart-legend"><span><i class="is-revenue"></i>Receita</span><span><i class="is-expense"></i>Despesas</span></div>`;
}

function reportsHtml(report, center, ui) {
  const period = center.period;
  const d = period.detail;
  const profit = center.profitability;
  const moneySeries = period.series.filter((s) => s.moneyEnd !== null);
  return `
    <div class="fin-periods" role="tablist" aria-label="Período do relatório">
      ${center.periods.map((p) => `
        <button role="tab" data-fin-period="${p.id}" class="${ui.periodId === p.id ? 'is-active' : ''}">${p.label}</button>`).join('')}
    </div>
    ${period.hasData ? `
    <div class="store-stats finance-summary">
      ${cell('Receita bruta do período', formatMoney(d.revenue), 'is-net')}
      ${cell('Despesas do período', `−${formatMoney(d.expenses)}`, 'is-expense-cell')}
      ${cell('Lucro operacional', signedMoney(d.operatingNet), d.operatingNet >= 0 ? 'is-net' : 'is-expense-cell')}
      ${cell('Movimentações discretas', signedMoney(d.discreteIn - d.discreteOut))}
      ${cell('Resultado do período', signedMoney(d.net), d.net >= 0 ? 'is-net' : 'is-expense-cell')}
      ${cell('Margem do período', pct(d.margin))}
    </div>
    <h3 class="finance-title">Receita × despesas (${period.label.toLowerCase()})</h3>
    ${chartHtml(period.series)}
    ${facts([
      `Vendas das lojas: ${formatMoney(d.storeRevenue)} · ingressos: ${formatMoney(d.attraction)} · aluguel: ${formatMoney(d.rent)} · estacionamento: ${formatMoney(d.parking)}`,
      `Salários: ${formatMoney(d.salaries)} · manutenção: ${formatMoney(d.maintenance)} · operacional: ${formatMoney(d.operational)}`,
      `Entradas discretas (empréstimos/recompensas): ${formatMoney(d.discreteIn)} · saídas discretas (obras/parcelas/marketing): ${formatMoney(d.discreteOut)}`,
      ...(period.comparison ? [
        `Comparação com o período anterior: receita ${signedMoney(period.comparison.revenueDelta)} · resultado ${signedMoney(period.comparison.netDelta)}`,
      ] : []),
      ...(moneySeries.length > 1 ? [
        `Patrimônio (saldo) no período: de ${formatMoney(moneySeries[0].moneyEnd)} para ${formatMoney(moneySeries.at(-1).moneyEnd)}`,
      ] : []),
    ])}` : `<p class="panel-note">Sem registros neste período ainda. O histórico começou em ${dateTime(center.startedAt)} e cresce com o jogo aberto.</p>`}
    <h3 class="finance-title">Rentabilidade por estabelecimento (agora)</h3>
    <div class="fin-profit-list">
      ${profit.stores.map((store) => `
        <div class="fin-profit-row">
          <span>${store.name}<small>${store.sectorName ?? 'Praça inicial'} · Nv. ${store.level} · margem ${pct(store.margin)}</small></span>
          <strong class="${store.netPerMin >= 0 ? 'is-net' : 'is-expense'}">${formatMoneyPerMin(store.netPerMin)}</strong>
          <em>${store.paybackMinutes ? `payback ${minutesText(store.paybackMinutes)}` : 'sem retorno no ritmo atual'}</em>
        </div>`).join('')}
    </div>
    <h3 class="finance-title">Rentabilidade por setor (agora)</h3>
    <div class="fin-profit-list">
      ${profit.sectors.map((sector) => `
        <div class="fin-profit-row">
          <span>${sector.sectorName}<small>${sector.stores} estabelecimento(s)</small></span>
          <strong class="${sector.netPerMin >= 0 ? 'is-net' : 'is-expense'}">${formatMoneyPerMin(sector.netPerMin)}</strong>
          <em>receita ${formatMoneyPerMin(sector.revenuePerMin)}</em>
        </div>`).join('')}
    </div>`;
}

function historyHtml(report, center, ui) {
  const history = center.history;
  return `
    <div class="fin-history-tools">
      <label>Categoria
        <select data-fin-history-category aria-label="Filtrar histórico por categoria">
          <option value="todas" ${ui.historyCategory === 'todas' ? 'selected' : ''}>Todas</option>
          ${FINANCE_CATEGORIES.map((cat) => `
            <option value="${cat.id}" ${ui.historyCategory === cat.id ? 'selected' : ''}>${cat.label}</option>`).join('')}
        </select>
      </label>
      <div class="fin-periods" role="tablist" aria-label="Período do histórico">
        ${center.periods.map((p) => `
          <button role="tab" data-fin-history-period="${p.id}" class="${ui.historyPeriodId === p.id ? 'is-active' : ''}">${p.id === 'tudo' ? 'Tudo' : p.label.replace('Últimos ', '').replace('Última ', '')}</button>`).join('')}
      </div>
    </div>
    <p class="panel-note">Registrado desde ${dateTime(center.startedAt)}${history.archived.events
      ? ` · ${history.archived.events} movimentações antigas arquivadas em totais por categoria (antes de ${dateTime(history.archived.before)})`
      : ''}. Operação contínua aparece agregada em blocos de 10 min.</p>
    ${history.entries.length ? `<div class="fin-history-list">
      ${history.entries.map((entry) => `
        <div class="fin-history-row">
          <span>${escapeHtml(entry.label)}<small>${dateTime(entry.t)}${entry.neutral ? ' · movimentação interna' : ''}</small></span>
          <strong class="${entry.amount >= 0 ? 'is-net' : 'is-expense'}">${entry.amount === 0 ? '—' : signedMoney(entry.amount)}</strong>
        </div>`).join('')}
    </div>` : '<p class="panel-note">Nenhuma movimentação neste filtro ainda.</p>'}`;
}

function loansHtml(report, center, ui) {
  const credit = center.credit;
  return `
    <div class="store-stats finance-summary">
      ${cell('Limite de crédito total', formatMoney(credit.limit))}
      ${cell('Dívida atual', center.debt > 0 ? formatMoney(center.debt) : 'sem dívida')}
      ${cell('Crédito livre', formatMoney(credit.available), 'is-net')}
      ${cell('Parcelas comprometidas', center.installmentPerMin > 0 ? formatMoneyPerMin(center.installmentPerMin) : 'nenhuma')}
    </div>
    ${facts([
      `Limite pelo desempenho: lucro/min sustenta ${formatMoney(credit.byNet)} · receita/min sustenta ${formatMoney(credit.byGross)}`,
      `Nível ${credit.mallLevel} e reputação ${credit.reputation} ajustam o limite (×${credit.performanceFactor.toLocaleString('pt-BR')}); saúde ${credit.healthLabel} aplica ×${credit.healthFactor.toLocaleString('pt-BR')}`,
      'Shopping saudável paga juros menores. Atraso bloqueia novo crédito por um tempo, com mora limitada — nenhuma loja fecha e não há falência.',
    ])}
    <h3 class="finance-title">Contratar empréstimo</h3>
    <div class="fin-card-list">
      ${center.offers.map((offer) => `
        <article class="fin-card ${offer.available ? '' : 'is-blocked'}">
          <div class="fin-card-head">
            <strong>${offer.label}</strong>
            <span>${formatMoney(offer.amount)}</span>
          </div>
          <small>${offer.description}</small>
          ${facts([
            `Juros totais: ${pct(offer.interestRate, 1)} (${formatMoney(offer.interestAmount)}) · custo total ${formatMoney(offer.totalDue)}`,
            `${offer.installments} parcelas de ${formatMoney(offer.installmentAmount)} a cada ${offer.installmentEveryMinutes} min de jogo (${minutesText(offer.durationMinutes)})`,
            offer.commitmentShare !== null
              ? `Compromete ${pct(offer.commitmentShare)} do lucro/min atual`
              : 'Comprometimento calculado sobre o lucro atual',
            offer.cappedByAvailable
              ? 'Valor limitado pelo crédito livre: o custo total (principal + juros) não passa do seu limite.'
              : null,
          ].filter(Boolean))}
          ${offer.available
            ? (ui.pendingLoanTier === offer.tierId
              ? `<div class="fin-confirm">
                   <span>Contratar ${formatMoney(offer.amount)} pagando ${formatMoney(offer.totalDue)} no total?</span>
                   <button class="fin-btn is-primary" data-fin-loan-confirm="${offer.tierId}">Confirmar empréstimo</button>
                   <button class="fin-btn" data-fin-cancel>Cancelar</button>
                 </div>`
              : `<button class="fin-btn is-primary" data-fin-loan="${offer.tierId}">Contratar · recebe ${formatMoney(offer.amount)}</button>`)
            : `<small class="fin-blocked">${offer.blockedReason}</small>`}
        </article>`).join('')}
    </div>
    <h3 class="finance-title">Empréstimos ativos</h3>
    ${center.loans.length ? `<div class="fin-card-list">
      ${center.loans.map((loan) => `
        <article class="fin-card ${loan.overdue ? 'is-overdue' : ''}">
          <div class="fin-card-head">
            <strong>${loan.label}</strong>
            <span>deve ${formatMoney(loan.remaining)}</span>
          </div>
          ${facts([
            `Principal ${formatMoney(loan.principal)} · juros ${pct(loan.interestRate, 1)} · total ${formatMoney(loan.totalDue)}${loan.lateCharges ? ` · mora acumulada ${formatMoney(loan.lateCharges)}` : ''}`,
            `Parcelas pagas: ${loan.paidInstallments}/${loan.installments} · faltam ${loan.remainingInstallments}`,
            loan.overdue
              ? `Parcela ATRASADA desde ${dateTime(loan.overdueSince)} — regularize para liberar novo crédito`
              : `Próxima parcela: ${formatMoney(loan.nextInstallmentAmount)} em ${dateTime(loan.nextDueAt)} (débito automático)`,
          ])}
          ${ui.pendingSettleId === loan.id
            ? `<div class="fin-confirm">
                 <span>Quitar agora por ${formatMoney(loan.remaining)} do saldo livre?</span>
                 <button class="fin-btn is-primary" data-fin-settle-confirm="${loan.id}">Confirmar quitação</button>
                 <button class="fin-btn" data-fin-cancel>Cancelar</button>
               </div>`
            : `<div class="fin-actions">
                 <button class="fin-btn" data-fin-pay-next="${loan.id}">${loan.overdue ? 'Regularizar parcela' : 'Antecipar parcela'} · ${formatMoney(loan.nextInstallmentAmount)}</button>
                 <button class="fin-btn" data-fin-settle="${loan.id}">Quitar · ${formatMoney(loan.remaining)}</button>
               </div>`}
        </article>`).join('')}
    </div>` : '<p class="panel-note">Nenhum empréstimo ativo. Crédito é ferramenta de aceleração: o custo total sempre passa do valor recebido.</p>'}
    ${center.settledLoans.length ? `<h3 class="finance-title">Empréstimos quitados</h3>
    ${facts(center.settledLoans.map((loan) =>
      `${loan.tierId} de ${formatMoney(loan.principal)} quitado em ${dateTime(loan.settledAt)} · pago no total ${formatMoney(loan.totalPaid)}${loan.lateInstallments ? ` · ${loan.lateInstallments} parcela(s) atrasada(s)` : ' · sem atrasos'}`))}` : ''}`;
}

function investmentsHtml(report, center) {
  return `
    <p class="panel-note">Oportunidades calculadas do estado real do shopping, ligadas às melhorias que já existem — o botão leva à tela certa, sem bônus paralelo. Payback = custo ÷ ganho líquido projetado por minuto.</p>
    <div class="fin-card-list">
      ${center.opportunities.map((opp) => `
        <article class="fin-card">
          <div class="fin-card-head">
            <strong>${opp.title}</strong>
            <span>${formatMoney(opp.cost)}</span>
          </div>
          <small>${opp.description}</small>
          ${facts([
            opp.deltaPerMin !== null
              ? `Benefício projetado: ${opp.deltaPerMin >= 0 ? '+' : '−'}${formatMoneyPerMin(Math.abs(opp.deltaPerMin))} de lucro${opp.estimate ? ' (estimativa)' : ''}`
              : 'Benefício indireto (circulação/conforto)',
            `Prazo de retorno: ${minutesText(opp.paybackMinutes)} · impacto: ${opp.impact}`,
          ])}
          <button class="fin-btn ${opp.canAfford ? 'is-primary' : ''}" data-fin-route="${opp.route}">
            ${opp.canAfford ? 'Ir para a tela do investimento' : 'Ver na tela (saldo livre insuficiente ou requisito pendente)'}
          </button>
        </article>`).join('')}
    </div>
    <h3 class="finance-title">Investimentos já feitos</h3>
    ${center.investments.length ? `<div class="fin-history-list">
      ${center.investments.map((inv) => `
        <div class="fin-history-row">
          <span>${escapeHtml(inv.label)}<small>${dateTime(inv.t)}</small></span>
          <strong class="is-expense">−${formatMoney(inv.cost)}</strong>
        </div>`).join('')}
    </div>
    ${facts([`Total investido registrado: ${formatMoney(center.stats.investmentsTotal)} em ${center.stats.investmentsMade} investimento(s)`])}`
    : '<p class="panel-note">Nenhum investimento registrado desde o início do histórico.</p>'}`;
}

function reservesHtml(report, center) {
  return `
    <div class="store-stats finance-summary">
      ${cell('Saldo total', formatMoney(center.money), 'is-balance')}
      ${cell('Saldo livre', formatMoney(center.spendable), 'is-net')}
      ${cell('Guardado', formatMoney(center.reserved))}
    </div>
    <p class="panel-note">Dinheiro guardado sai do saldo gastável: construção, contratação e melhorias não gastam a reserva sem você retirar. Parcelas e despesas obrigatórias podem entrar nela se o saldo cair — sempre registrado${center.stats.reserveDrawnByObligations
      ? ` (já saíram ${formatMoney(center.stats.reserveDrawnByObligations)} por obrigações)` : ''}.</p>
    <div class="fin-card-list">
      ${center.reserves.map((reserve) => `
        <article class="fin-card">
          <div class="fin-card-head">
            <strong>${escapeHtml(reserve.name)}</strong>
            <span>${formatMoney(reserve.amount)} / ${formatMoney(reserve.goal)}</span>
          </div>
          <div class="fin-progress"><i style="width:${Math.round(reserve.progress * 100)}%"></i></div>
          <small>${reserve.progress >= 1
            ? 'Objetivo alcançado! Retire quando for usar.'
            : `Faltam ${formatMoney(reserve.missing)} para o objetivo (${pct(reserve.progress)}).`}</small>
          <div class="fin-reserve-actions">
            <input type="number" min="0" step="100" placeholder="Valor" data-fin-input data-fin-reserve-amount="${reserve.id}" aria-label="Valor para ${escapeHtml(reserve.name)}">
            <button class="fin-btn" data-fin-deposit="${reserve.id}">Guardar</button>
            <button class="fin-btn" data-fin-withdraw="${reserve.id}">Retirar</button>
            <button class="fin-btn" data-fin-withdraw-all="${reserve.id}">Retirar tudo</button>
            <button class="fin-btn is-ghost" data-fin-close-reserve="${reserve.id}">Encerrar</button>
          </div>
        </article>`).join('')}
    </div>
    <h3 class="finance-title">Nova reserva</h3>
    <div class="fin-reserve-form">
      <label>Nome<input type="text" maxlength="60" placeholder="Ex.: Próxima expansão" data-fin-input data-fin-new-name></label>
      <label>Objetivo (R$)<input type="number" min="100" step="500" placeholder="30000" data-fin-input data-fin-new-goal></label>
      <label>Guardar agora (R$)<input type="number" min="0" step="100" placeholder="0" data-fin-input data-fin-new-deposit></label>
      <button class="fin-btn is-primary" data-fin-create-reserve>Criar reserva</button>
    </div>
    <div class="fin-suggested">
      ${center.suggestedReserves.map((suggested) => `
        <button class="fin-btn" data-fin-suggested="${suggested.id}" data-name="${suggested.name}" data-goal="${suggested.goal}">
          ${suggested.name} · ${formatMoney(suggested.goal)}
        </button>`).join('')}
    </div>`;
}

/** HTML completo da central financeira para a aba ativa. */
export function financePanelHtml(report, ui, offlineSection = '') {
  const center = report.center;
  const body = {
    visao: () => overviewHtml(report, center, offlineSection),
    receitas: () => revenueHtml(report, center),
    despesas: () => expensesHtml(report, center),
    relatorios: () => reportsHtml(report, center, ui),
    historico: () => historyHtml(report, center, ui),
    emprestimos: () => loansHtml(report, center, ui),
    investimentos: () => investmentsHtml(report, center),
    reservas: () => reservesHtml(report, center),
  }[ui.tab] ?? (() => overviewHtml(report, center, offlineSection));
  return `
    <div class="panel-head">
      <span class="panel-icon">${ICONS.money}</span>
      <div>
        <h2>Central financeira</h2>
        <small class="panel-subtitle">Saldo livre ${formatMoneyCompact(center.spendable)} · lucro ${formatMoneyPerMin(report.totals.netPerMin)} · saúde ${center.health.label} (${center.health.score}/100)</small>
      </div>
    </div>
    <nav class="fin-tabs" role="tablist" aria-label="Abas da central financeira">
      ${FINANCE_TABS.map((tab) => `
        <button role="tab" data-fin-tab="${tab.id}" class="${ui.tab === tab.id ? 'is-active' : ''}" aria-selected="${ui.tab === tab.id}">${tab.label}${tab.id === 'emprestimos' && center.health.overdue ? ' !' : ''}</button>`).join('')}
    </nav>
    <div class="fin-tab-body" data-fin-body="${ui.tab}">
      ${body()}
    </div>`;
}
