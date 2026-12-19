// Ícones SVG próprios da HUD (traço arredondado, sem emoji estrutural).
const wrap = (paths) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  money: wrap('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v10M15 9.2c-.6-.8-1.7-1.2-3-1.2-1.7 0-3 .9-3 2.1 0 2.9 6 1.5 6 4 0 1.2-1.3 2.1-3 2.1-1.3 0-2.4-.5-3-1.3"/>'),
  level: wrap('<path d="M4 20V10l8-6 8 6v10"/><path d="M9.5 20v-6h5v6"/><path d="M12 4v3"/>'),
  visitors: wrap('<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5"/><circle cx="17" cy="9.5" r="2.6"/><path d="M16.5 15.2c2.2.2 3.6 1.6 4 4"/>'),
  reputation: wrap('<path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>'),
  construir: wrap('<path d="M14.5 6.5a4 4 0 0 1 5.3-3.7l-2.9 2.9 1 2.6 2.6 1a4 4 0 0 1-5.2 3.4L8 20.2a2 2 0 0 1-2.8-2.8l7.5-7.5a4 4 0 0 1 1.8-3.4z"/>'),
  melhorias: wrap('<path d="M4 19.5h16"/><path d="M6 19.5v-6M11 19.5v-9M16 19.5V7M21 19.5V4.5" transform="translate(-1.5 0)"/><path d="M5.5 8.5l4.5-3.5 4 2.5 4.5-4"/>'),
  funcionarios: wrap('<rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M9 7.5V6a3 3 0 0 1 3-3h0a3 3 0 0 1 3 3v1.5"/><path d="M3.5 13h17"/>'),
  expansao: wrap('<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/><path d="M4 4l5.5 5.5M20 4l-5.5 5.5M4 20l5.5-5.5M20 20l-5.5-5.5"/>'),
  settings: wrap('<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="12" r="2.2"/><circle cx="17" cy="17" r="2.2"/>'),
  close: wrap('<path d="M6 6l12 12M18 6L6 18"/>'),
  store: wrap('<path d="M4.5 10.5L6 4.5h12l1.5 6"/><path d="M4.5 10.5a2.6 2.6 0 0 0 5.2 0 2.6 2.6 0 0 0 5.1 0 2.6 2.6 0 0 0 4.7 0"/><path d="M5.5 13.5V20h13v-6.5"/><path d="M9.5 20v-4.5h5V20"/>'),
  lock: wrap('<rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="15.2" r="1.6"/>'),
  info: wrap('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r="0.6" fill="currentColor"/>'),
  check: wrap('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  target: wrap('<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.6"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>'),
  // Missões/conquistas (Prompt 08)
  missoes: wrap('<path d="M6 3.5h12a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z" transform="translate(0 .5)"/><path d="M8.5 9l1.6 1.6L13.5 7"/><path d="M8.5 15.5h7M8.5 18.5h5"/>'),
  staff: wrap('<circle cx="12" cy="8" r="3.4"/><path d="M5 20c.8-3.6 3.4-5.4 7-5.4s6.2 1.8 7 5.4"/>'),
  upgrade: wrap('<path d="M5 19.5h14"/><path d="M12 16V6"/><path d="M6.5 11.5L12 6l5.5 5.5"/>'),
  expand: wrap('<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/><path d="M4 4l5.5 5.5M20 4l-5.5 5.5M4 20l5.5-5.5M20 20l-5.5-5.5"/>'),
  star: wrap('<path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>'),
  grid: wrap('<rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/>'),
  crown: wrap('<path d="M4 17.5L3 8l5.5 4L12 5.5 15.5 12 21 8l-1 9.5z"/><path d="M5 20.5h14"/>'),
  bolt: wrap('<path d="M13 3L5.5 13.5H11L9.8 21 18 10h-5.5z"/>'),
  spark: wrap('<path d="M12 4l1.6 4.6L18 10l-4.4 1.4L12 16l-1.6-4.6L6 10l4.4-1.4z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>'),
  trophy: wrap('<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 5.5H4.8a2.7 2.7 0 0 0 2.9 4.4M16.5 5.5h2.7a2.7 2.7 0 0 1-2.9 4.4"/><path d="M12 14v3.5M8.5 20.5h7M10 17.5h4l.6 3H9.4z"/>'),
  // Decoração (Etapa 11): flor com caule e folha; girar o objeto na prévia.
  decorar: wrap('<circle cx="12" cy="8" r="2.1"/><path d="M12 5.9c-1.8-2.3-4.9-1.6-5.6.6-.6 2 1.2 4 3.5 3.6M12 5.9c1.8-2.3 4.9-1.6 5.6.6.6 2-1.2 4-3.5 3.6M9.9 10.1c-2.4.5-3.4 3.3-1.9 5 1.4 1.5 3.9 1 4.8-1M14.1 10.1c2.4.5 3.4 3.3 1.9 5-1.4 1.5-3.9 1-4.8-1"/><path d="M12 13.5V21M12 17.5c-2.2.2-3.8-1-4.4-3 2-.2 3.8.8 4.4 3z"/>'),
  rotate: wrap('<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20.5 3.5v4h-4"/>'),
  // Infraestrutura/estacionamento (Etapa 12): placa "E" de estacionamento.
  parking: wrap('<rect x="5" y="3.5" width="14" height="17" rx="3"/><path d="M9.5 17V7.5h3.4a3 3 0 0 1 0 6H9.5"/>'),
  // Mobilidade urbana (Etapa 23): ônibus, táxi, moto e bicicleta.
  // Concorrência regional (Etapa 24): gráfico de participação com coroa.
  // Clientes VIP e relacionamento (Etapa 25): coroa sobre pessoas.
  clientes: wrap('<path d="M7 8.5L6 3.8l3.4 2.4L12 3l2.6 3.2L18 3.8 17 8.5z"/><circle cx="9" cy="13" r="2.7"/><path d="M3.8 20.5c.5-2.6 2.4-3.9 5.2-3.9s4.7 1.3 5.2 3.9"/><path d="M16.8 10.8a2.4 2.4 0 1 1 .4 4.7M17.6 16.8c1.9.3 3.1 1.6 3.5 3.7"/>'),
  // Calendário sazonal (Etapa 26): calendário com estrela da data.
  eventos: wrap('<rect x="4" y="5.5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8 3.5v4M16 3.5v4"/><path d="M12 12.6l1 2 2.2.3-1.6 1.6.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.6 2.2-.3z"/>'),
  mercado: wrap('<path d="M4 20.5h16"/><path d="M6.5 20.5v-6M12 20.5v-10M17.5 20.5V7"/><path d="M5 9l4.5-3L14 8.5 19.5 4"/>'),
  mobilidade: wrap('<rect x="4" y="4" width="16" height="13" rx="2.5"/><path d="M4 11h16M8 20l1.5-3M16 20l-1.5-3"/><circle cx="8" cy="14.2" r="0.7" fill="currentColor"/><circle cx="16" cy="14.2" r="0.7" fill="currentColor"/>'),
  bus: wrap('<rect x="4" y="4" width="16" height="13" rx="2.5"/><path d="M4 11h16M8 20l1.5-3M16 20l-1.5-3"/><circle cx="8" cy="14.2" r="0.7" fill="currentColor"/><circle cx="16" cy="14.2" r="0.7" fill="currentColor"/>'),
  taxi: wrap('<path d="M5 16l1.6-5A2 2 0 0 1 8.5 9.5h7a2 2 0 0 1 1.9 1.5L19 16"/><rect x="3.5" y="16" width="17" height="3.5" rx="1.2"/><path d="M9.5 9.5V7h5v2.5"/><circle cx="7.5" cy="17.8" r="0.7" fill="currentColor"/><circle cx="16.5" cy="17.8" r="0.7" fill="currentColor"/>'),
  moto: wrap('<circle cx="6" cy="17" r="3.2"/><circle cx="18" cy="17" r="3.2"/><path d="M6 17l3.5-6h4L16 17M13.5 11L15 7h2.5M9.5 11H6"/>'),
  bike: wrap('<circle cx="6" cy="17" r="3.4"/><circle cx="18" cy="17" r="3.4"/><path d="M6 17l4-7h5l3 7M10 10L8.5 6.5H6M15 10l-1.5-3.5H16"/>'),
  // Entretenimento/atrações/eventos (Etapa 14).
  film: wrap('<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4"/>'),
  kids: wrap('<circle cx="12" cy="8.5" r="5"/><path d="M12 13.5l-1 2 1.6 1.4-1.4 3.6"/>'),
  foodcourt: wrap('<path d="M4.5 17.5a7.5 7.5 0 0 1 15 0z"/><path d="M3 20.5h18"/><circle cx="12" cy="7.5" r="1.3"/>'),
  chef: wrap('<path d="M7 20.5v-6.2A4.6 4.6 0 1 1 9.4 6a4.8 4.8 0 0 1 5.2 0 4.6 4.6 0 1 1 2.4 8.3v6.2z"/><path d="M7 17h10"/>'),
  bowling: wrap('<circle cx="9" cy="15" r="5.5"/><circle cx="7.6" cy="13.2" r="0.7" fill="currentColor"/><circle cx="10.6" cy="12.6" r="0.7" fill="currentColor"/><path d="M17.5 3.5c1.8 2.6 2.4 5.4 1.8 8.4l.9 6.1h-5.4l.9-6.1c-.6-3 0-5.8 1.8-8.4z"/>'),
  vr: wrap('<rect x="3" y="8" width="18" height="8.5" rx="3.5"/><path d="M8.5 12.2h.01M15.5 12.2h.01" stroke-width="2.6"/><path d="M9 16.5l1.2 3h3.6l1.2-3"/>'),
  gym: wrap('<path d="M7 8v8M4.5 10v4M17 8v8M19.5 10v4M7 12h10"/>'),
  stage: wrap('<rect x="9.5" y="3.5" width="5" height="10" rx="2.5"/><path d="M6 11a6 6 0 0 0 12 0M12 17v3.5M8.5 20.5h7"/>'),
  gallery: wrap('<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17.5l5-4.5 3.5 3 3-2.5 4.5 4"/>'),
  prism: wrap('<path d="M12 4.5L19 19H5z"/><path d="M2.5 10.5L8 12M16 12l5.5-2M16.5 15.5l4.5 1"/>'),
  chip: wrap('<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3"/>'),
  entertainment: wrap('<path d="M4 20.5h16"/><path d="M5.5 20.5v-9M18.5 20.5v-9"/><path d="M5.5 11.5c2.2 1.8 4.3 1.8 6.5 0 2.2 1.8 4.3 1.8 6.5 0"/><path d="M12 4l1.1 2.3 2.5.4-1.8 1.8.4 2.5-2.2-1.2-2.2 1.2.4-2.5-1.8-1.8 2.5-.4z"/>'),
  // Administração e departamentos (Etapa 15).
  admin: wrap('<path d="M4 20.5h16"/><path d="M6 20.5v-11M10 20.5v-11M14 20.5v-11M18 20.5v-11"/><path d="M3.5 9.5L12 4l8.5 5.5z"/><circle cx="12" cy="7.2" r="1" fill="currentColor"/>'),
  shield: wrap('<path d="M12 3.5l7 2.5v5.2c0 4.6-2.9 7.8-7 9.3-4.1-1.5-7-4.7-7-9.3V6z"/><path d="M9 12l2.2 2.2L15.5 9.8"/>'),
  clean: wrap('<path d="M12 3.5l1.5 4.2 4.2 1.5-4.2 1.5L12 15l-1.5-4.3-4.2-1.5 4.2-1.5z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/><path d="M5 18.5c2-1.2 4-1.2 6 0s4 1.2 6 0"/>'),
  headset: wrap('<path d="M5 13a7 7 0 0 1 14 0"/><rect x="3.5" y="12" width="4" height="6" rx="1.8"/><rect x="16.5" y="12" width="4" height="6" rx="1.8"/><path d="M18.5 18a4 4 0 0 1-4 3h-2.5"/>'),
  megaphone: wrap('<path d="M4 10.5v3l11 5v-13z"/><path d="M15 8.5a4.5 4.5 0 0 1 0 7"/><path d="M7 14.5l1.2 5h3L10 15.7"/>'),
  finance: wrap('<path d="M4 19.5h16"/><path d="M6.5 16v-5M11 16V8M15.5 16v-7M20 16V5.5" transform="translate(-.8 0)"/><path d="M5.5 9.5l4-3 3.5 2 5-4.5"/>'),
  people: wrap('<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5"/><circle cx="17" cy="9.5" r="2.6"/><path d="M16.5 15.2c2.2.2 3.6 1.6 4 4"/>'),
  operations: wrap('<circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.1 2.1M15.9 15.9L18 18M18 6l-2.1 2.1M8.1 15.9L6 18"/>'),
  alert: wrap('<path d="M12 4L21 20H3z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r="0.7" fill="currentColor"/>'),
  automation: wrap('<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4.5"/><circle cx="12" cy="3.8" r="1.2"/><circle cx="9.3" cy="13" r="1" fill="currentColor"/><circle cx="14.7" cy="13" r="1" fill="currentColor"/><path d="M9.5 16.5h5"/>'),
  estoque: wrap('<path d="M4 8.5L12 4l8 4.5v7L12 20l-8-4.5z"/><path d="M4 8.5L12 13l8-4.5M12 13v7"/><path d="M8 6.2l8 4.5"/>'),
  wrench: wrap('<path d="M14.5 6.5a4 4 0 0 1 5.3-3.7l-2.9 2.9 1 2.6 2.6 1a4 4 0 0 1-5.2 3.4L8 20.2a2 2 0 0 1-2.8-2.8l7.5-7.5a4 4 0 0 1 1.8-3.4z"/>'),
};
