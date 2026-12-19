# Shopping Empire — Arquitetura

Fundação (Prompt 01) + construção e estabelecimentos (Prompt 02) + sistema
econômico e faturamento (Prompt 03) + funcionários, gerentes e automação
(Prompt 05; o Prompt 04 foi pulado pelo Joao) + melhorias e progressão
(Prompt 06) + expansão do mapa (Prompt 07) + missões, objetivos e
conquistas (Prompt 08) + reputação e satisfação (Prompt 09) + ganhos
offline (Prompt 10) + decoração e personalização (Etapa 11) +
estacionamento/infraestrutura (Etapa 12) + shopping fechado, andares e
circulação vertical (Etapa 13) + entretenimento/atrações (Etapa 14) +
administração, departamentos e gestão automatizada (Etapa 15) + marketing,
publicidade e campanhas promocionais (Etapa 16) + segurança, limpeza,
manutenção e qualidade operacional (Etapa 17), com arquitetura preparada para crescer sem reescrever a base.

## Tecnologia

- **Three.js** — cena 3D real no navegador (WebGL), sombras suaves, névoa e
  céu em gradiente. Nenhum asset externo: placas com ícone por loja, toldos,
  pisos e grama são texturas desenhadas em canvas (`src/scene/materials.js`).
- **Vite** — desenvolvimento e build. `vite-plugin-singlefile` gera o
  `shopping-empire.html` único, que abre direto no celular/computador.
- **JavaScript modular (ES modules)**, sem framework de UI: a HUD é DOM leve
  sobre o canvas, o mapa é o protagonista.

## Camadas

| Camada | Arquivos | Responsabilidade |
|---|---|---|
| Dados | `src/data/catalog.js` + `economyConfig.js` + `staffConfig.js` | O que existe: 4 categorias, 11 estabelecimentos (custo, ticket médio, atratividade, equipe base, capacidade, desbloqueio, modelo), lotes, expansões, painéis — TODOS os valores econômicos ajustáveis (fluxo de clientes, aluguel, salários, manutenção, operacional, nível, recompensas, offline, formatação) e os de equipe (funções/efeitos, custos, limites, desbloqueios, progressão, automação, gerentes nomeados). Sem Three.js, sem DOM. |
| Estado | `src/state/gameState.js` | Estado versionado (v4), migração da v1/v2/v3 (contagem de equipe vira quadro individual), saneamento de saves (lojas, quadro, gerentes, livro-caixa) e autosave em `localStorage`. Lógica pura, storage injetável. |
| Sistemas | `src/systems/construction.js` + `economy.js` + `staff.js` + `roadmap.js` | Regras puras: construção (desbloqueio, posicionamento sem sobreposição, saldo), economia (faturamento por loja, aluguel, despesas, tick por tempo real, livro-caixa, projeções de equipe, ganhos offline em `offline.js`) e equipe (quadro individual, candidatos/gerentes, contratar/demitir/evoluir, efeitos por função, automação). `roadmap.js` mapeia onde cada sistema futuro entra. |
| Câmera | `src/camera/cameraMath.js` + `isometricCamera.js` | Matemática pura (limites, pan, zoom — testada) separada dos gestos (arrastar, pinça, roda, toque). |
| Cena | `src/scene/` | `materials.js` (paleta/texturas/ícones de placa), `props.js` (árvores, fonte, bancos…), `store.js` (Café Aurora), `stores.js` (modelos dos outros 10 tipos + prévia fantasma + molduras), `world.js` (praça, lotes dinâmicos, entrada, expansões, animação de construção), `visitors.js` (vida no cenário), `staffFigures.js` (funcionários de uniforme em frente às lojas). |
| Interface | `src/ui/hud.js` + `icons.js` + `storeThumbnails.js` + `styles.css` | Saldo animado/abreviado clicável, barra de ações, menu de construção, barra de confirmação, recompensas flutuantes (pool de elementos), toasts, painel financeiro, painel da loja (com seção Equipe), painel de funcionários e configurações. Miniaturas dos cards são renders do modelo 3D real, embutidas no jogo (geradas por `scripts/generate-thumbnails.mjs`; regenere ao mudar modelos). |
| Fiação | `src/main.js` | Liga estado → sistemas → cena → câmera → HUD; fluxo do jogador, raycast de toque, relógio econômico (tick de 500 ms por tempo real + ciclos de recompensa escalonados), loop e qualidade gráfica. |

Regra de ouro: **dados não conhecem cena; cena não conhece HUD; sistemas
leem/escrevem o estado** — assim cada fase nova pluga sem quebrar as
anteriores. Quem decide se uma construção pode acontecer é
`construction.js`; a cena só mostra a prévia e a HUD só mostra o menu.

## O que já funciona

### Prompt 01 — Fundação
- Mapa 3D isométrico navegável: arrastar (mouse/toque), zoom por roda e
  pinça, limites de pan/zoom, suavização, responsivo (retrato/paisagem).
- Praça comercial com fonte animada, caminhos, vegetação, bancos,
  luminárias, canteiros e bandeirinhas; entrada principal com pórtico e
  placa, calçada, rua e carros; 3 áreas de expansão bloqueadas cercadas.
- 14 visitantes ambientes passeando (ainda não é o sistema de clientes).
- HUD discreta, configurações reais (qualidade gráfica, recentrar câmera).

### Prompt 02 — Construção e estabelecimentos
- **Catálogo de 11 lojas em 4 categorias** (Alimentação, Moda, Tecnologia,
  Beleza), cada uma com nome próprio, custo, ticket médio, atratividade, equipe
  base, capacidade e requisito de desbloqueio. Cafeteria já construída
  (Café Aurora); restaurante, hamburgueria, sorveteria e roupas disponíveis
  desde o início (R$ 25.000 iniciais dão para 2–3, não todas); as demais
  desbloqueiam ao ter 2/3/4 lojas, e eletrônicos no nível 2 do shopping.
- **Modelos 3D distintos por loja** (`src/scene/stores.js`): telhados
  variados (duas águas, plano com parapeito, mansarda, cúpula, marquise),
  fachada com vitrine/interior visível, placa com nome e ícone, porta,
  elemento-assinatura (hambúrguer e casquinha gigantes, manequins, tênis,
  gema, celular, telão, frasco de perfume, batom…) e decoração própria.
  Lojas bloqueadas também têm modelo real (a miniatura do card é o render
  dele).
- **Menu de construção** por categorias (abas), cards com miniatura real,
  nome, categoria, preço, lucro estimado calculado, requisito e estado
  (disponível/bloqueada/construída/sem saldo/sem lote). Responsivo: grade no
  desktop, folha inferior rolável no celular.
- **Posicionamento**: prévia fantasma semitransparente sobre o lote, lotes
  livres destacados pulsando, tocar em outro lote move a prévia, lote
  ocupado/área inválida mostra prévia vermelha e bloqueia a confirmação
  (sem sobreposição nem sair dos limites — só lotes do catálogo). Confirmar
  deduz o custo, constrói com animação de surgimento + confete, ocupa o lote
  no save e anuncia desbloqueios; cancelar/Esc não cobra nada. Tocar num
  lote livre abre o menu já mirando aquele lote.
- **Seleção de qualquer loja construída**: painel com as finanças reais
  dela (Prompt 03) e botões Melhorias/Informações/Finanças. Moldura
  pulsante ao redor do lote.

### Prompt 03 — Sistema econômico e faturamento
- **Moeda Dinheiro** sempre visível: saldo abreviado (mil/mi/bi/tri),
  contador animado sem saltos e ritmo líquido/min ao lado; tocar no saldo
  abre o painel financeiro. Ganhos e gastos passam pelo mesmo livro-caixa.
- **Faturamento por loja, determinístico** (`src/systems/economy.js`):
  fluxo de clientes/min (base + lojas + variedade de categorias + nível do
  shopping) dividido pela atratividade; cada loja atende até o menor limite
  entre clientes que chegaram, capacidade física e capacidade da equipe;
  vendas = atendidos × ticket médio × produtividade (equipe) × nível.
- **Aluguel** por loja como receita complementar e separada das vendas:
  fração do valor comercial (custo), variando por categoria e nível.
- **Despesas** sem punir: salários da equipe base (que já trabalha e
  atende), manutenção proporcional ao valor da loja e custos operacionais
  do shopping divididos entre as lojas. Lucro líquido positivo desde o
  Café Aurora sozinho (~R$ 58/min com a equipe base individual) em todos os cenários alcançáveis.
- **Painel financeiro ao vivo**: dinheiro, receita bruta/líquida por
  minuto e por hora, vendas × aluguel, faturamento individual por loja,
  despesas por tipo, receita total acumulada, gastos com construção e
  lucro operacional acumulado (soma das lojas = total, sempre).
- **Painel da loja** com vendas, aluguel, despesas, líquido/min,
  funcionários, clientes atendidos/min, capacidade, nível e potencial de
  vendas (teto físico/equipe). Menu de construção mostra o lucro estimado
  calculado simulando o shopping com a loja aberta.
- **Feedback leve**: "+R$ X" com moeda flutuando sobre cada loja em ciclos
  escalonados de 8 s, representando o lucro líquido real daquele ciclo;
  pool de elementos reaproveitados, sem custo de desempenho relevante.
- **Integridade**: tick por tempo real decorrido (`lastAccrualAt`) —
  mesmo instante não duplica, relógio voltando não gera ganho, saldo nunca
  negativo, recarregar não duplica pelo tick online (a ausência é do
  sistema offline, Prompt 10). Save versionado com migração e saneamento
  do livro-caixa.

### Prompt 05 — Funcionários, gerentes e automação
- **Quadro individual por loja** (`instance.staff`, save v4): cada
  funcionário tem id, nome, função, nível e salário/min. A equipe base de
  cada loja virou pessoas reais com composição por categoria (ex.: Café
  Aurora = 2 atendentes + 1 caixa), preservando aproximadamente desempenho
  e salários anteriores; saves v1–v3 migram convertendo a contagem.
- **Cinco funções com efeitos distintos e reais** (`staffConfig.js` +
  `staff.js`, aplicados em `economy.js`): atendente = velocidade de
  atendimento, vendedor = +10% de ticket, caixa = +7% de capacidade,
  supervisor = +12% de produtividade da equipe (desbloqueia com 2 lojas),
  gerente = +12% de vendas/+8% de capacidade e atendimento + especialidade
  (desbloqueia com 3 lojas; no máximo 1 supervisor e 1 gerente por loja).
  Vagas = equipe base + 3, crescendo com o nível da loja.
- **Gerentes nomeados** (Marina Duarte/vendas, Rafael Costa/atendimento,
  Camila Prado/capacidade, Diego Almeida/equipe): aparência, nível, custo,
  salário e força próprios; um de cada no shopping; demitido volta ao
  mercado no nível em que estava.
- **Contratar com projeção honesta**: candidatos por função (nível 1 e
  experiente nível 2) mostram custo, salário e a variação projetada do
  lucro líquido/min já descontando o salário — calculada simulando a
  economia (`projectStaffChange`), e bate com o resultado real. Sem vaga,
  limite da função, bloqueio ou sem saldo: aviso claro, nada é cobrado.
  Contratações e treinamentos entram no livro-caixa (`totalStaffing`).
- **Evolução nível 1–5**: custo progressivo, atributo +22%/nível com bônus
  extra nos marcos 3 e 5, salário +12%/nível — evoluir compensa e a
  projeção também é mostrada. Demitir libera a vaga e corta o salário, sem
  reembolso, com confirmação inline e projeção do impacto.
- **Automação**: lojas funcionam continuamente e bônus de supervisor/
  gerente são automáticos; loja com as cinco funções preenchidas fica
  **automatizada** (+10% de vendas, +5% de capacidade), com status visível
  no painel da loja e no painel de funcionários.
- **Painéis**: Funcionários vira gestão completa (resumo do shopping, abas
  por loja, quadro/vagas/salários/líquido, candidatos e gerentes); na loja
  selecionada, o botão **Equipe** administra o quadro direto do painel
  dela. Painel financeiro soma os salários individuais e mostra o gasto
  acumulado com contratações/treinamentos.
- **Visual 3D** (`staffFigures.js`): funcionários de uniforme por função em
  frente às lojas (gerente de terno com gravata, supervisor de boné),
  acenando/atendendo, atualizados ao contratar/demitir sem recarregar.

### Prompt 06 — Melhorias e progressão
- **Nível da loja comprável (1–10)** (`upgrades.js` + `upgradesConfig.js`):
  custo = custo da loja × 0,13 × 1,42^(nível−1), arredondado à dezena
  (Café Aurora: R$ 780 no 1→2, R$ 12.890 no 9→10). Benefícios por nível
  com ênfase por categoria (alimentação velocidade/capacidade, moda
  ticket/atratividade, tecnologia capacidade/eficiência, beleza
  satisfação/ticket), aplicados na economia como fatores multiplicativos
  (`storeUpgradeEffects`); aluguel +12%/nível e manutenção +8%/nível.
  Projeção honesta simulando a economia (`projectStoreChange`, a mesma das
  contratações) com payback; barra de progresso = saldo atual vs custo da
  próxima melhoria. Gasto no livro-caixa (`totalUpgrades`).
- **Melhorias especiais**: 3 por categoria, compra única, desbloqueadas nos
  níveis 2/4/6 (cozinha aprimorada/atendimento express/mais mesas;
  expositores/variedade/provadores; expositores modernos/equipamentos/
  experiência imersiva; cabines/equipamentos/lounge), cada uma com efeito
  real distinto e peça visual própria no kit de evolução.
- **Evolução visual** (`src/scene/evolution.js`): kit reutilizável
  parametrizado pela cor da loja, montado sobre qualquer um dos 15 modelos
  e sincronizado por assinatura `nível|especiais` em `world.setStores` —
  marcos nos níveis 2 (luzinhas/bandeirinhas/floreiras), 4 (moldura
  luminosa da placa, marquise ampliada, lanternas), 6 (pergolado com
  trepadeiras), 8 (cornija/faixas douradas, topiárias, tapete) e 10
  (estrela luminosa girando com feixe de luz). Luzinhas são instanciadas
  para não explodir draw calls.
- **Satisfação calculada** por loja na economia (fila vs capacidade,
  automação, supervisor/gerente, nível, produtividade) e média ponderada
  do shopping; alimenta a **reputação** (base + satisfação + automação +
  nível médio, faixa 3–5), que ajusta o fluxo de clientes em ±~4%.
- **Nível do shopping por XP** (`progression.js`): 30/loja, 15/nível de
  loja acima do 1, 20/especial, 20/loja automatizada, 1 a cada R$ 150 de
  receita acumulada, 150/expansão realizada, reputação acima de 3 rende
  20 XP/ponto. Limiares acumulados 0/170/380/700/1150/1750/2600/3800/
  5400/7500 (níveis 1–10). Desbloqueios reais: TechPoint no nível 2, +1
  vaga de equipe por loja nos níveis 4 e 7, +3 clientes/min de fluxo por
  nível. Nível guardado nunca regride; subir celebra com toast do
  desbloqueio. Painel ao tocar no nível/reputação da HUD mostra fatores,
  barra de XP e próximos desbloqueios.
- **Save v5**: `instance.specialUpgrades`, `economy.totalUpgrades` e
  `expansionsUnlocked` (pronto para a expansão funcional render XP);
  migração da v1–v4 sem perder lojas/equipe/dinheiro e saneamento de
  nível absurdo/especial inválida ou duplicada.

### Prompt 07 — Expansão do mapa e desbloqueio de terrenos
- **Setores** (`src/data/expansionConfig.js` + `src/systems/expansion.js`,
  lógica pura): praça inicial mista (5 lotes) + 5 setores compráveis com
  3 lotes cada = **20 lotes**. Oeste/Alimentação R$ 15 mil nível 2,
  Leste/Moda R$ 28 mil nível 3, Norte/Beleza R$ 42 mil nível 4,
  Noroeste/Tecnologia R$ 65 mil nível 5, Nordeste/Lazer+Serviços
  R$ 95 mil nível 6. Comprar valida saldo/nível com avisos, deduz pelo
  livro-caixa (`totalExpansion`), incorpora o setor permanentemente e
  rende os 150 XP previstos (pode subir o nível, celebração combinada).
  Primeira expansão alcançável em ~20–25 min de rota típica (2 lojas +
  evoluir o Café → nível 2 com saldo para o setor).
- **Bônus de setor sem obrigatoriedade**: qualquer loja em qualquer lote
  livre desbloqueado; categoria combinando com o setor ganha +12% de
  vendas e +4 de satisfação na economia (`sectorBonusFor`), visível na
  prévia de posicionamento, na projeção do menu (estimativa ciente do
  lote-alvo) e no painel da loja. Projeção = resultado real (teste).
- **Lazer e Serviços**: Cinema Luz (marquise/cartazes/rolo de filme,
  nível 4), Fliperama Neon (arco kids, fliperamas, piscina de bolinhas,
  5 lojas), Banco Aurora (colunas/frontão/moeda/ATM, nível 3) e Pet Feliz
  (patinha, casinha, aquário, 6 lojas) — modelos próprios, miniaturas
  reais regeneradas (15), parâmetros econômicos e 3 melhorias especiais
  por categoria (níveis 2/4/6) com peças visuais no kit de evolução.
- **Cena** (`world.js`): setor bloqueado = mata + cerca + placa com
  nome/custo/requisito (tocável); prévia pulsante + voo de câmera;
  desbloqueado = avenida conectada, pracinha, estacionamento que cresce
  por setor, área verde, espaço de decoração reservado identificado e
  placa do setor; entrada adicional ao norte no setor Nordeste; parque
  central do fundo. Animação de liberação: mata/cerca afundam, setor
  surge com pop + confete, câmera mostra a área. Visitantes ganham rotas
  e +3 por setor desbloqueado.
- **Estágios do shopping**: Pequena Praça Comercial → Praça Comercial
  Ampliada → Centro Comercial Moderno → Shopping de Médio Porte → Grande
  Shopping Center → Complexo Comercial Sofisticado, um por expansão
  (nível exigido acompanha). Nome no HUD/painel do shopping; entrada
  principal evolui (totens → segundo pórtico com luzes → torre-placa →
  dourado/refletores → segunda torre + estrela).
- **Câmera**: limites dinâmicos derivados dos setores desbloqueados +
  margem para ver a próxima expansão (`cameraBoundsFor`), zoom out até
  a visão geral do complexo, botão visível de visão geral e atalhos por
  setor no painel Expansão (voo suave).
- **Desempenho**: fusão de geometria estática por material
  (`src/scene/mergeStatic.js`) em cenário, setores bloqueados/
  desbloqueados, lotes, modelos de loja, kit de evolução e figuras
  (partes animadas de fora); sombra acompanha alvo/zoom da câmera;
  qualidade Média sem sombras. Medido no headless: mapa inicial cheio
  caiu de 4.661 draw calls (Prompt 06) para a casa de ~1 mil; mapa
  completo desbloqueado com 15 lojas na visão geral fica abaixo dos
  4.661 antigos (números da verificação em `scripts/screenshot.mjs`).
- **Pavimentos futuros (só preparação)**: `floor` em setor/lote/instância
  (0 = térreo), câmera com alvo sem premissa de térreo. Andares entram
  como novos setores com `floor > 0` e lotes próprios, ligados por
  escadas/elevadores na cena; construção/economia já trabalham por
  lote/setor. Nenhuma UI finge andar inexistente.
- **Save v6**: expansões saneadas (inválida/duplicada fora), loja em lote
  de setor implica setor desbloqueado (progresso nunca roubado),
  `totalExpansion` no livro-caixa, migração v1–v5 sem perder
  lojas/equipe/níveis/dinheiro.

### Prompt 08 — Missões, objetivos e conquistas
- **Base única de progresso** (`src/systems/missions.js` +
  `src/data/missionsConfig.js`, lógica pura): estatísticas de vida
  persistentes (`state.missions.stats`) alimentadas pelos eventos reais
  (construir/contratar/evoluir/melhorar/especial/expandir, registrados no
  `main.js`) e pelo tick econômico (clientes atendidos = clientes/min ×
  tempo real, gravado em `accrueEconomy` junto do crédito — idempotente),
  combinadas com métricas derivadas do estado (lojas, categorias, receita
  do livro-caixa, nível do shopping, automatizadas, bônus de setor).
  Migração inicializa os contadores do estado atual (lojas, receita,
  expansões, equipe, níveis): veterano encontra missão/conquista já
  cumprida pronta para resgatar. Clientes de save antigo não têm registro
  histórico e começam do zero — número não é inventado.
- **Missões principais (20)** em sequência guiada: primeira loja nova →
  primeira contratação → melhoria → R$ 150/min → 3 categorias → 500
  clientes → shopping nível 2 → primeiro terreno → bônus de setor →
  supervisor → especial → 5 lojas → gerente → automatizar → R$ 100 mil
  acumulados → 3 setores → 6 categorias → 10 lojas → R$ 1.000/min → mapa
  completo. A próxima só ativa após resgatar a anterior (prévia das
  seguintes no painel); metas alcançáveis no estágio em que aparecem.
- **Missões diárias (3/dia)**: fácil/média/difícil, seleção determinística
  pela data local, missão concreta (meta + recompensa escaladas pelo
  estágio) gravada no save — recarregar não troca. Progresso medido contra
  a linha de base do início do dia; não cumprida expira sem punição.
  Elegibilidade real evita pedir o impossível (construir sem lote livre,
  expandir sem setor viável, contratar sem vaga…).
- **Conquistas permanentes (25)** nas 5 categorias (Construção, Economia,
  Visitantes, Expansão, Funcionários), em tiers (1→5→10→15 lojas,
  R$ 100 mil→1 milhão, 1→50 mil clientes, setores, contratação→gerente→
  automatizadas). Cumprida fica pronta para resgatar uma vez e registrada
  para sempre. A de liberar os 5 setores concede o **Troféu do Complexo**,
  item decorativo real na praça central (`world.setMissionDecorations`),
  persistido no save.
- **Recompensas sem moeda nova**: dinheiro pelo livro-caixa
  (`economy.totalRewards`, visível no painel financeiro) + **XP bônus
  persistente** (`state.missions.bonusXp`) somado ao XP derivado em
  `progression.js` como fator próprio ("Missões e conquistas") — sem
  duplicar nem regredir o XP que as ações já rendiam. **Recompensa por
  nível** (2–10, R$ 1.500→55.000) resgatável uma vez no painel do
  shopping, junto da barra de XP e dos desbloqueios. Resgate idempotente
  em todos os tipos (clique duplo/recarregar/save adulterado saneado:
  ids inválidos e duplicados fora, sequência principal só vale como
  prefixo, contadores limitados).
- **Interface**: botão **Missões** na barra inferior com selo de
  recompensas esperando; painel com abas Principais/Diárias/Conquistas,
  barras de progresso ao vivo, estados (em andamento/pronta/concluída) e
  contador de resgates. Avisos discretos em fila (missão concluída,
  conquista desbloqueada, recompensa de nível, novas diárias), um de cada
  vez, sem repetir aviso já dado e resumidos na abertura.
- **Save v7**: `missions` (contadores, XP bônus, resgates, diárias do dia,
  decorações, avisos dados) + `economy.totalRewards`; migração v1–v6 sem
  perder nada. Preparado para eventos futuros: novos tipos de missão são
  registros em `missionsConfig` + métrica em `metricValue`; novas
  decorações entram em `MISSION_DECORATIONS` + cena.

### Prompt 09 — Reputação e satisfação
- **Sistema puro** (`src/systems/reputation.js` +
  `src/data/reputationConfig.js`): evolução do cálculo de reputação do
  Prompt 06, sem sistema paralelo e sem duplicar contas — a satisfação por
  loja continua na economia e vira componente da satisfação dos visitantes
  e da reputação geral. Parâmetros centralizados na configuração.
- **Reputação 0–100**: pontuação-alvo = soma de fatores reais com teto
  (presença 8, lojas/variedade 18, nível dos estabelecimentos 14,
  qualidade do atendimento 14, capacidade vs. demanda/fila 12,
  infraestrutura 12, organização 8, satisfação dos visitantes 14 — tetos
  somam 100, nenhum indicador domina). Calibração medida em cenários
  reais: início ~23 (Local), praça cheia ~40 (Popular), meio de jogo
  ~52, complexo desenvolvido ~88–91, topo ~94–97 (só perto de 100 com tudo
  evoluído e bem posicionado).
- **Suavização anti-oscilação**: a pontuação exibida persegue o alvo
  exponencialmente pelo tempo de jogo aberto (constante de 4 min subindo,
  15 min caindo — queda lenta e não punitiva), persistida em
  `state.reputation.score`. Com o jogo fechado ela não se move (o relógio
  de suavização parte do agora ao carregar): ninguém precisa ficar
  conectado para manter/recuperar reputação.
- **Categorias** (Desconhecido 0, Local 15, Popular 35, Reconhecido 55,
  Prestigiado 72, Referência comercial 88) pela pontuação suavizada. Cada
  categoria alcançada libera uma **decoração real no mapa**
  (`world.setReputationDecorations`): bandeiras da praça, iluminação
  festiva sobre a fonte, fonte dourada, arco festivo da entrada e
  monumento estrela — geometria fundida por material, persistida e nunca
  retirada se a categoria cair. Nenhuma trava nova sobre lojas/expansões
  (reputação soma atração, decoração e conquistas).
- **Satisfação dos visitantes 0–100**: espera/fila (25%), qualidade nas
  lojas (35%, reaproveita a satisfação por loja da economia), variedade
  (12%), disponibilidade/capacidade ociosa (8%), organização dos setores
  (10%) e infraestrutura (10%), com componentes legíveis no painel.
- **Avaliação por loja 0–100** (estrelas = avaliação/20): base + nível,
  equipe/supervisão/gerente/automação, fila, produtividade, melhorias
  especiais e bônus de setor, com os fatores que mais pesam no painel da
  loja e ranking ordenado no painel de reputação.
- **Popularidade 0–100** (reputação 55% + lojas/variedade + expansões +
  nível) é quem mexe no **fluxo potencial de visitantes**
  (`economy.footTrafficPerMin`), substituindo o ajuste leve de reputação
  do Prompt 06 sem duplicar efeito: início ~neutro (−1%), praça cheia
  ~+7%, complexo ~+34%. Depende só do estado persistido, então projeções
  (menu de construção, contratar/evoluir) e resultado real usam o mesmo
  número. Visitantes ambientes na praça também acompanham a popularidade.
- **Painel de reputação** (toque no indicador ★ da HUD, que mostra
  pontuação/categoria): medidor com marcos de categoria, progresso até a
  próxima, satisfação, popularidade e efeito no fluxo (% e
  visitantes/min), fatores com pontos/teto, pontos positivos e o que
  melhorar com dicas acionáveis dos dados reais, componentes da
  satisfação, avaliação das lojas e desbloqueios por categoria.
  Atualização ao vivo sem remontar a cada tick; legível no celular.
- **Eventos discretos** na fila de toasts existente: subida de categoria
  (com decoração aparecendo + confete), marco de satisfação
  (70/80/90), patamar de popularidade (25/50/75/90) e loja alcançando
  avaliação 80/90 (primeira vez por loja/marco). Marcos avisados são
  persistidos; migração marca os já alcançados e mostra um resumo único.
- **Integração**: XP do nível do shopping lê a pontuação 0–100 (base 8,
  0,8 XP/ponto — paridade aproximada com o 0–5 antigo; nível guardado
  nunca regride); 8 conquistas novas na categoria Reputação (33 no
  total) + diárias elegíveis de satisfação/reputação só quando há espaço
  real para subir; painéis financeiro, da loja e do shopping consistentes
  com o novo fluxo.
- **Save v8**: `state.reputation` (pontuação suavizada, alvo, categoria
  máxima, decorações, marcos avisados) e `stats.reputation` como espelho
  0–100. Save antigo deriva a pontuação do estado real do shopping (sem
  salto artificial, sem perder nível/desbloqueio); saneamento limita
  valores adulterados e valida decorações/marcos. Preparado para
  decorações/eventos futuros: nova categoria/decoração é registro em
  `REPUTATION_CATEGORIES` + grupo em `createReputationDecorations`;
  eventos sazonais podem ler os mesmos fatores/marcos.

### Prompt 10 — Ganhos offline
- **Sistema puro** (`src/systems/offline.js`, parâmetros em
  `economyConfig.offline`): ao retornar, o ganho vem do retrato econômico
  real (`computeEconomy`: vendas + aluguel − salários/manutenção/
  operacionais, com níveis, equipe, gerentes, produtividade, popularidade
  e bônus de setor) × tempo contabilizado × eficiência offline. Nunca
  negativo, nunca acima do lucro líquido online do mesmo período. Os
  componentes creditados no livro-caixa são proporcionais ao lucro final
  (vendas + aluguel − despesas = lucro coletado), e clientes atendidos
  proporcionais alimentam missões/conquistas.
- **Eficiência menor que presença**: base 50% + equipe na base +5 pontos,
  equipe completa/automatizada +10, gerente +5 (+1/nível até +3), loja
  sem funcionário −20 (continua funcionando), média ponderada pelo lucro
  de cada loja, piso 25% e teto absoluto 85%. Exemplos medidos: início
  (Café Aurora) 55% → ~R$ 3.856 em 2h; praça cheia 55% → ~R$ 42.859 em
  2h; complexo nível 7 55% → ~R$ 627.692 em 2h (com as duas trilhas no
  máximo, 75% e 24h → ~R$ 10,27 mi no complexo).
- **Teto de acumulação** exatamente como pedido: 2h inicial, melhorias
  para 4h/6h/8h/12h/24h (R$ 5.000/12.000/25.000/55.000/120.000). Segunda
  trilha comprável: **eficiência operacional** +4 pontos percentuais por
  nível (R$ 4.000/10.000/22.000/45.000/90.000). Compra no painel
  financeiro (toque no saldo), sem saldo não cobra, gasto no livro-caixa
  (`totalOfflineUpgrades`).
- **Painel de retorno** ao voltar após 5+ min: tempo ausente e
  contabilizado, receita das lojas, despesas descontadas, ajuste de
  eficiência, clientes atendidos e lucro final, com animação de moedas e
  botão Coletar (+ "Coletar depois"). Ausência de 30s–5min é creditada em
  silêncio com aviso; menos de 30s (recarregamento) não credita. Ausência
  além do teto é dita com clareza ("você ficou 9h fora, contabilizamos
  2h").
- **Anti-duplicação**: a recompensa vira UMA pendente gravada no save
  antes de o painel aparecer; fechar sem coletar mantém exatamente a
  mesma recompensa (sem recalcular nem somar a nova ausência); coletar
  credita uma vez e limpa a pendente. Relógio voltando/futuro/ausência
  absurda (limitada a 1 ano para exibição) não geram ganho indevido;
  pendente adulterada é limitada ao que o shopping produziria no teto,
  com componentes reconstruídos do retrato real.
- **Fechamento e segundo plano**: salvamento frequente com heartbeat de
  presença, `pagehide`/`beforeunload`/`visibilitychange` congelando o
  marco de último acesso e salvando na hora — sem depender de
  temporizador em segundo plano (o tick não credita com a aba escondida).
  Aba escondida por até 2 min conta como jogo aberto (troca rápida sem
  punição); acima disso vale a regra offline ao voltar.
- **Integração**: coleta entra no livro-caixa (`totalOfflineEarnings`),
  nas estatísticas de vida (clientes, coletas, lucro e minutos offline)
  e rende 3 conquistas novas na categoria Ganhos offline (36 no total).
  Reputação não se move com o jogo fechado (regra do Prompt 09); diárias
  seguem a data local, sem expirar nem duplicar pela ausência.
- **Save v9**: `state.offline` (níveis das trilhas, último acesso,
  pendente, totais) + `economy.totalOfflineEarnings/totalOfflineUpgrades`.
  Save anterior migra **sem ganho retroativo** pelo tempo anterior a esta
  versão (o marco nasce no carregamento), sem apagar progresso.

### Etapa 11 — Decoração e personalização
- **Catálogo** (`src/data/decorationConfig.js`): 23 objetos em 10
  categorias (árvores/plantas, jardins/canteiros, bancos/descanso,
  iluminação, fontes/água, lixeiras, placas/sinalização,
  esculturas/monumentos, temáticas, paisagismo), cada um com modelo 3D
  próprio (`src/scene/decorationModels.js`, partes animadas leves: água,
  estrela girando, balanço, bandeirolas), miniatura renderizada do modelo
  real, preço no dinheiro do jogo (sem segunda moeda), pegada, valor de
  beleza e desbloqueio progressivo (início / nível do shopping / categoria
  de reputação / conquista Beleza 50).
- **Sistema puro** (`src/systems/decoration.js`): posicionamento livre nas
  áreas desbloqueadas (praça, setores, parque norte e espaços reservados)
  com grade de 0,5, rotação de 45° e sobreposição proibida (lojas, lotes,
  caminhos principais, fonte central, infraestrutura e outros objetos;
  SAT para pegadas giradas). O espaço reservado encosta na borda de um lote
  em alguns setores: o objeto pode ficar ali e a construção naquele lote
  fica bloqueada até mover/vender a decoração — nada some sem o jogador
  mandar. Limite de 80 objetos colocados (performance), dito na interface.
  Mover é grátis; vender devolve 50% no livro-caixa
  (`totalDecorations`/`totalDecorationSales`).
- **Beleza 0–100**: base de paisagismo 15 + quantidade com retorno
  decrescente por tipo (repetir o mesmo objeto rende cada vez menos) +
  variedade de categorias + distribuição pelas áreas + jardins/iluminação
  + equilíbrio comércio/convivência. Praça com 7 objetos variados ≈ 49,5;
  complexo bem decorado (20 objetos, 6+ áreas) > 80; spam de 80 lixeiras
  (a mais barata) fica < 40.
- **Efeitos reais e limitados, sem duplicar**: beleza rende até +6 pontos
  de satisfação dos visitantes e +6 de popularidade (reputation.js; a
  reputação sobe pelo fator satisfação existente, sem fator paralelo nem
  passar de 100) e até +5% de vendas / +2 de satisfação nas lojas do setor
  decorado (economy.js, mesmo cálculo da projeção — projeção = resultado).
- **Interface**: sexta ação compacta **Decorar** na barra inferior;
  catálogo por categorias com cabeçalho de beleza (composição, contagem/
  limite, efeitos), prévia fantasma verde/vermelha seguindo o toque/mouse
  com barra Girar (botão e tecla R)/Confirmar/Cancelar, painel do objeto
  colocado (mover/vender com confirmação), seção de beleza no painel de
  reputação e linha no financeiro/painel da loja.
- **Visitantes**: grupo pequeno senta nos bancos/pergolado colocados
  (pose de sentado), descansa junto a jardins/fontes/esculturas e passeia
  ao redor; mover/vender o banco faz o visitante levantar/reacomodar.
  Ciclo barato, sem simulação nem impacto no fluxo econômico.
- **Cena/performance**: camada de decorações fundida por material
  (mergeStatic) a cada mudança, partes animadas fora da fusão;
  paisagismo base reforçado (manchas de gramado, pinheiros nos cantos,
  canteiros na entrada) sem refazer o mapa. Draw calls medidos na
  verificação headless (`scripts/verify-etapa11.mjs`).
- **Integração**: 5 conquistas novas de decoração/beleza (41 no total) +
  diária elegível de colocar decoração; evento de missão na compra.
- **Save v10**: `state.decorations` (id, tipo, posição, rotação) +
  `nextDecorationSeq`; migração sem perda e saneamento (tipo inválido,
  sobreposição, fora de área desbloqueada, ids duplicados renomeados,
  acima do limite).

### Etapa 12 — Estacionamento, acessos e infraestrutura
- **Áreas funcionais sobre as faixas existentes** (`src/data/parkingConfig.js`):
  principal oeste/leste na rua da praça (7+7 vagas), Oeste/Leste 8 cada,
  Norte 10, Noroeste/Nordeste 5 cada — 14 no início, 50 com o mapa
  completo. Vagas individuais demarcadas em fileira, via de circulação ao
  lado, entrada/saída sinalizadas (placas + setas + lombadas), calçada e
  faixas de pedestres ligando ao caminho comercial, área de
  embarque/desembarque, lixeiras e jardins junto às vias
  (`src/scene/parkingLayer.js`, geometria fundida por material). A próxima
  expansão aparece como contorno tracejado de "futura expansão".
- **Veículos 3D variados** (`src/scene/parkingVehicles.js`): popular,
  sedã, SUV e moderno com cores variadas, rodas/cabine/faróis, modelos
  fundidos por material. Entram pelo acesso, circulam pela via em rota
  pré-definida por área, estacionam alinhados na **vaga reservada**
  (reserva do nascimento à saída — sem sobreposição, sem fora de vaga),
  ficam um período e saem. Teto de 88 simultâneos; carros ambientes da
  rua circulam separados. Ao abrir, parte da ocupação é reconstruída já
  estacionada (posição de veículo não é salva).
- **Sistema puro** (`src/systems/parking.js`): capacidade = áreas
  desbloqueadas + expansão comprada; demanda de veículos derivada do
  fluxo de visitantes; **adequação** (capacidade efetiva ÷ demanda) mexe
  no fluxo potencial com curva limitada (+3% folgado a −8% lotado — um
  fator entre vários, projeção = resultado via `computeEconomy`).
- **Estacionamento pago configurável**: grátis/R$ 5/10/15/25 por
  permanência (padrão R$ 5, dito na interface); receita/min = veículos
  ocupados × preço ÷ permanência média (12 min) × eficiência de cobrança
  (75% base), creditada no livro-caixa (`totalParkingRevenue`), linha
  própria no painel financeiro e incluída no snapshot offline pela mesma
  economia (sem duplicar). Preço alto reduz procura/satisfação; grátis
  agrada e não rende. Complementar: início ~R$ 3,09/min vs ~R$ 58/min
  das lojas.
- **Trilhas de melhoria** (custo progressivo, benefício real, evolução
  visual, gasto em `totalInfrastructure`): **vagas** 5 níveis
  (R$ 5/12/25/50/90 mil; alonga fileiras e abre o bolsão sul — até 36
  vagas só na praça e 91 no mapa completo), **pavimentação** 3
  (R$ 4/12/30 mil; asfalto/meio-fio/demarcação + satisfação),
  **iluminação e sinalização** 3 (R$ 3,5/10/25 mil; postes/placas +
  satisfação), **fluxo e acessos** 3 (R$ 5/15/40 mil; +5% de capacidade
  efetiva e veículos mais rápidos por nível, cancelas), **cobrança
  eficiente** 3 (R$ 3/9/22 mil; +8 p.p. de eficiência por nível, totens).
  Nível geral de infraestrutura = soma das trilhas (máx. 17). Decoração
  da Etapa 11 sobre a próxima fileira **bloqueia a compra de vagas** com
  aviso para mover/vender — nada é apagado; vaga já expandida bloqueia
  colocar decoração sobre ela. Elementos fixos de infraestrutura não
  contam na beleza (sem dupla contagem).
- **Acessos e visitantes**: entrada principal, entrada norte (Nordeste),
  acesso/saída do estacionamento sinalizados; parte dos visitantes surge
  no estacionamento principal/dos setores e caminha por calçada/faixa até
  a praça/lojas e volta (rotas pré-definidas em `visitors.js`).
- **Painel de infraestrutura**: toque no indicador de visitantes, botão
  no painel Expansão ou toque no estacionamento no mapa — capacidade,
  ocupadas/livres com barra, veículos presentes, receita/min e acumulada,
  seletor de preço, nível de infraestrutura, áreas (toque foca a câmera)
  e trilhas com custo/benefício/estado. Indicador colorido de lotação
  junto à placa principal.
- **Integração**: economia (fluxo + receita), satisfação (componente
  legível "Estacionamento", bônus com teto −4..+6), reputação dentro do
  fator infraestrutura existente (12 = setores 6 + nível 3 +
  estacionamento/infraestrutura 3, sem passar de 100), 5 conquistas novas
  (46 no total, categoria Infraestrutura) + diária elegível, expansão
  territorial somando vagas/acesso, decoração/beleza intactas.
- **Save v11**: `state.parking` (trilhas + preço) +
  `economy.totalParkingRevenue/totalInfrastructure`; migração sem perda
  nem receita retroativa, saneamento de níveis/preço adulterados,
  ocupação reconstruída ao carregar.

## Onde entra cada sistema das próximas fases

| Sistema | Como pluga |
|---|---|
| Clientes entrando/filas | O fluxo de clientes/min já alimenta o faturamento; a parte visual evolui `src/scene/visitors.js` + `src/systems/customers.js`: visitante ganha destino (instância → lote/porta na fachada +z), fila e compra; `capacity` limita a lotação. |
| Funcionários/gerentes | Implementado (Prompt 05): quadro individual, candidatos, gerentes especializados, evolução e automação. Próximos passos naturais: turnos/escala, treinamento por categoria, gerente regional para várias lojas. |
| Melhorias/progressão | Implementado (Prompt 06): nível da loja 1–10, especiais por categoria, marcos visuais, satisfação/reputação calculadas e nível do shopping por XP. Próximos passos naturais: decorações do shopping liberadas por nível e melhorias de área comum. |
| Novas categorias/lojas | Adicionar em `CATEGORIES`/`STORE_CATALOG` + um estilo em `STYLES` (`stores.js`); menu, desbloqueio e miniatura funcionam sozinhos. |
| Expansão do mapa | Implementado (Prompt 07): 5 setores, bônus de categoria, estágios. Próximos passos naturais: pavimentos (`floor > 0` + escadas/elevadores), decorações nos espaços reservados e infraestrutura com sistema próprio (estacionamento/energia com custo e benefício). |
| Missões/conquistas | Implementado (Prompt 08): 20 principais, 3 diárias/dia, 36 conquistas, XP bônus, recompensa por nível, troféu decorativo. Próximos passos naturais: eventos temporários/sazonais e novas decorações de conquista ocupando os espaços reservados. |
| Reputação/satisfação | Implementado (Prompt 09): reputação 0–100 por fatores com suavização, 6 categorias com decoração real, satisfação dos visitantes, avaliação por loja e popularidade no fluxo. Próximos passos naturais: decorações compráveis nos espaços reservados, eventos sazonais lendo reputação/satisfação e avaliações com comentários dos visitantes. |
| Ganhos offline | Implementado (Prompt 10): eficiência por equipe/gerente, teto 2h→24h e eficiência compráveis, painel de retorno, pendente única anti-duplicação. Próximos passos naturais: gerente regional com bônus offline maior, eventos de retorno (fim de semana) e decorações que aumentam a eficiência. |
| Autosave | Já existe (versão 11). Novos campos entram com migração em `sanitizeState`. |

## Verificação

```bash
npm test             # lógica pura: câmera, estado/migração, construção, economia, equipe, melhorias/progressão, expansão, missões/conquistas, reputação/satisfação, ganhos offline, decoração/beleza, estacionamento/infraestrutura
npm run build        # build normal (dist/)
npm run build:single # arquivo único shopping-empire.html
npm run thumbnails   # regenera as miniaturas a partir dos modelos 3D
npm run screenshots  # abre o jogo headless: economia (saldo sobe,
                     # recompensas, painel financeiro), construção
                     # completa, funcionários/gerentes/automação,
                     # melhorias/nível do shopping (comparação visual),
                     # migração v1/v2, mapa cheio, mobile, expansão
                     # (painel/prévia/compra/bônus/mapa completo), missões
                     # (painel/resgate único/conquista/diárias/virada de
                     # dia simulada/troféu/recompensa de nível/mobile)
                     # (SECTIONS=expansion roda só uma parte)
```

### Etapa 13 — Shopping fechado, andares e circulação vertical

- **Parâmetros/sistema puro**: `src/data/floorsConfig.js` (altura do
  pavimento, laje/átrio, 6 lotes por andar com fachada virada para o
  corredor, desbloqueios, trilhas arquitetônicas, atratividade/circulação)
  e `src/systems/floors.js` (estado/saneamento, compra de andar/melhoria,
  efeitos com teto, capacidade vs. demanda da circulação, estágio
  arquitetônico, relatório). O campo `floor` do Prompt 07 é a identidade
  de lote/instância/decoração; `ALL_LOTS` reúne térreo + andares sem
  mudar a contagem dos 20 lotes do térreo.
- **Desbloqueios sequenciais**: 1º andar R$ 180 mil (nível 5, 3 setores,
  reputação 45, +350 XP); 2º R$ 420 mil (nível 7, 5 setores, reputação
  60, +600 XP); 3º R$ 850 mil (nível 8, 5 setores, reputação 72, +900
  XP). Cada um inclui laje, corredores, átrio, escadas rolantes,
  elevador panorâmico, escada convencional e 6 lotes. Estrutura de
  dados preparada para andares futuros, sem promessa na interface.
- **Cena** (`src/scene/architectureLayer.js`, fundida por material):
  evolução em recorte casa de boneca sobre os estágios/setores —
  pergolados → cobertura parcial de vidro → fachada principal transparente
  com vitrines/portas automáticas/marquise/placa, paredes externas nos
  fundos/laterais com janelas, claraboia sobre o átrio, iluminação
  interna, lajes com corredores/guarda-corpos de vidro/convivência e
  decoração base. Pavimento inativo não renderiza laje nem lojas dele;
  cobertura/fachada nunca tampam o pavimento ativo.
- **Lojas/filiais**: uma unidade do tipo por pavimento; filial identificada
  ("Burger da Praça · 1º andar") com equipe/nível/receita próprios e
  gerente nomeado continua único no shopping. Bônus de setor é do térreo;
  atratividade do andar 82%/74%/68% entra nos pesos da economia (projeção
  do menu/prévia = resultado, mesmo `computeEconomy`), melhorável por
  circulação folgada e melhorias arquitetônicas até 98%.
- **Circulação vertical real**: capacidade 42 pessoas/min por andar
  (escada rolante 24 + elevador 10 + escada 8), ampliada pelas trilhas;
  demanda das lojas superiores/fluxo. Adequação mexe na eficiência das
  lojas superiores e na satisfação delas (limites claros), gera fila
  visível no átrio e dica acionável no painel de reputação. Visitantes
  com destino (`visitors.js`) entram, circulam, sobem pela rampa ou na
  cabine do elevador (que se move com eles), andam pelos corredores até a
  frente da loja, voltam e saem — distribuídos entre pavimentos conforme
  as lojas abertas.
- **Melhorias arquitetônicas** (8 trilhas × 3 níveis, custo progressivo):
  fachada, iluminação, pisos, corredores, escadas rolantes, elevadores,
  cobertura e decoração interna — visual perceptível por nível e
  benefício real com teto (satisfação até +6, popularidade até +5,
  atratividade/circulação limitadas), dentro dos fatores existentes de
  reputação/satisfação sem dupla contagem.
- **Integração**: economia/offline pelo mesmo livro-caixa
  (`economy.totalArchitecture`), XP de andares/arquitetura no nível,
  estacionamento respondendo ao fluxo maior, decorações da Etapa 11
  colocáveis nos andares (área própria, bônus do pavimento, beleza sem
  inflar), 5 conquistas novas (51 no total, categoria Arquitetura e
  andares) + diária elegível de obra arquitetônica.
- **Save v12**: `state.architecture` (andares + melhorias), lojas e
  decorações com `floor`; migração v11 e anteriores sem perda (tudo vira
  térreo), saneamento descarta loja/decoração em andar bloqueado,
  duplicidade de tipo no mesmo pavimento e melhoria inválida.
- **Desempenho medido** (headless, arquivo único): térreo coberto de
  veterano 2.304 draw calls; 1º andar com 3 lojas 2.819; complexo
  completo (3 andares, 18 lojas superiores) visto do 3º andar 2.778 draw
  calls / ~1,22 mi de triângulos — pavimento inativo não renderiza laje
  nem lojas, e lotes centrais do térreo sob a laje também saem da cena.

### Etapa 14 — Entretenimento, lazer e atrações especiais

- **Dados** (`src/data/entertainmentConfig.js`): metadados das 13 atrações
  (frente, interação, capacidade por sessão, tempo de utilização,
  ingresso, permanência, 3 especiais próprios por tipo), definições das 11
  atrações novas (entram no `STORE_CATALOG` de `catalog.js`; Cinema Luz e
  Fliperama Neon ganham metadados e viram atrações sem duplicar catálogo
  nem apagar instâncias) e os 7 eventos especiais — novo evento é só um
  registro em `ENTERTAINMENT_EVENTS`. Desbloqueio combinado
  (`unlock.type: 'entertainment'`: nível do shopping, reputação, nº de
  estabelecimentos, pavimento mínimo) em `construction.js`, com requisito
  legível no card e validação de lote/pavimento/filial pelo sistema
  existente.
- **Sistema puro** (`src/systems/entertainment.js`): instâncias de atração,
  diversidade (frentes/tipos → fluxo/satisfação/popularidade/permanência
  com tetos em `ENTERTAINMENT_EFFECTS`) e eventos (requisitos, iniciar
  cobrando no livro-caixa, objetivo com linha de base, progresso real,
  recompensa única dinheiro+XP, expiração sem punição, resfriamento,
  catálogo para a HUD, saneamento do estado persistido).
- **Economia** (`economy.js`, mesmo `computeEconomy`): atração atende pela
  vazão da sessão (capacidade ÷ tempo de utilização, acelerada pela
  equipe/especiais de velocidade e limitada pela equipe), ocupação =
  atendidos × tempo de sessão (teto na capacidade), fila estimada do
  excesso de demanda e espera = fila ÷ vazão; satisfação da atração cai
  com a espera (teto próprio). Ingresso substitui o ticket médio;
  diversidade e evento ativo multiplicam a demanda; bônus de vendas do
  evento por frente/categoria/tudo. Totais reportam receita/visitantes/
  fila das atrações e a participação nas vendas; `accrueEconomy` credita
  ingressos em `economy.totalAttractionRevenue` (parte das vendas, sem
  somar duas vezes) e visitantes em `entertainment.stats`; offline credita
  a parte proporcional. Projeção (`estimateCandidate`/`projectStoreChange`)
  usa o mesmo caminho — projeção = resultado real também nas atrações.
- **Upgrades** (`upgrades.js`): `specialsForStore` devolve os especiais
  próprios da atração (lojas seguem com os da categoria); especiais de
  categoria já comprados por cinema/fliperama antes da Etapa 14 continuam
  válidos e visíveis. Peças visuais novas em `evolution.js`
  (imersiva/mesas/cozinha/express/lounge) somadas às existentes.
- **Reputação/satisfação/popularidade** (`reputation.js`): componente
  "Entretenimento e atrações" na satisfação (bônus direto com teto, como
  beleza/estacionamento — alimenta a reputação pelo fator satisfação, sem
  dupla contagem) e parcela de entretenimento na popularidade
  (diversidade + evento ativo temporário).
- **Cena**: modelos próprios em `src/scene/attractionModels.js` (11
  estilos, despachados por `createStoreModel` em `stores.js`, fundidos por
  material); ícones de placa novos em `materials.js` e de HUD em
  `icons.js`. Visitantes das atrações (`visitors.js`): pool de 28 agentes
  alocados pela ocupação/espera reais (teto visual, número exato no
  painel) com poses por interação — entrar/sair do cinema, máquinas,
  grupo no boliche, crianças menores no parque, sentados nas mesas,
  circulação na galeria/experiências, fila aguardando — integrados ao
  pavimento ativo e à circulação da Etapa 13.
- **HUD** (`hud.js`/`main.js`): aba **Atrações** no Construir (card com
  frente, capacidade/sessão, tempo de sessão e ingresso), botão
  **Entretenimento e eventos** no Construir e no painel da atração, painel
  de entretenimento com abas Atrações/Eventos (construídas, catálogo,
  eventos com custo/duração/objetivo/recompensa, clicável durante os
  ticks), banner do evento ativo com tempo restante e progresso, seção da
  atração no painel do estabelecimento (ocupação/fila/espera/ingresso/
  sessão/visitantes) e linha de ingressos nas finanças. Barra inferior
  segue com 6 ações.
- **Missões** (`missions.js`/`missionsConfig.js`): métricas
  `attractions`, `attractionGroups`, `attractionVisitors`,
  `eventsCompleted`, `attractionRevenue`; 5 conquistas na categoria
  Entretenimento (56 no total) e diária média elegível "Sessão do dia"
  (só com atração aberta, meta escalada pela vazão real).
- **Save v13**: `state.entertainment` (evento ativo com
  objetivo/linha de base/recompensa paga, resfriamento, estatísticas) +
  `economy.totalAttractionRevenue/totalEventCosts`; migração sem perda
  (cinema/fliperama mantêm lote/nível/equipe/especiais), saneamento
  descarta evento inválido/expirado/adulterado e limita contadores.
- **Equilíbrio medido**: cenário desenvolvido (10 lojas + cinema,
  fliperama, praça de alimentação e boliche, nível 2) — ingressos ≈ 24,5%
  das vendas, lojas seguem dominantes; payback das atrações a partir do
  início entre ~88 e ~130 min, na mesma faixa das lojas.

### Etapa 15 — Administração, departamentos e gestão automatizada

- **Dados** (`src/data/administrationConfig.js`): parâmetros centralizados
  (`ADMINISTRATION_CONFIG`: tetos de efeito, problemas, automação), os 8
  departamentos (desbloqueio por nível/reputação/lojas/setores, pesos de
  demanda, custo operacional, 3 cargos com salário/capacidade/qualificação,
  3 melhorias × 3 níveis com custo progressivo, problema leve próprio e
  indicadores) e 24 gestores nomeados (3 por departamento: cargo,
  especialidade, nível inicial, custo/salário, liderança/especialidade/
  organização, aparência para o retrato e característica). Marketing já
  existe como departamento/gestor/equipe/eficiência; campanhas são a
  Etapa 16 e nenhum estado de campanha foi criado.
- **Sistema puro** (`src/systems/administration.js`): relatório completo
  sem mutar estado (demanda estrutural de lojas/categorias/setores/andares/
  atrações/quadro das lojas — sem realimentação circular de fluxo —,
  capacidade de equipe+gestor+melhorias, coordenação da administração
  geral, fator de RH, eficiência 0–100 com retorno decrescente, vagas/
  limites de cargo, mercado de gestores, recomendações e efeitos com
  tetos), ações de contratar/demitir equipe, contratar/evoluir/substituir/
  demitir gestor (nível preservado em `managerLevels`), comprar melhoria,
  resolver problema, configurar automação e projeção honesta. Problemas
  só surgem após eficiência abaixo de 58 sustentada (graça de 90 s, 30 s se
  abaixo de 40), no máximo 3 ativos/1 por departamento/1 novo por sync,
  penalidade pequena (6 pontos/gravidade), resolução manual com custo e
  resfriamento de 10 min ou automática ao recuperar eficiência ≥72.
  Automação (nível 3 + administração eficiente; manutenção preventiva no
  nível 5 ou com a melhoria; distribuição com RH ou automação
  administrativa nível 2) roda em ciclos de 60 s com o jogo aberto,
  contrata só equipe comum dentro de meta/orçamento/máximo de contratações/
  vagas/saldo, nunca contrata gestor nem compra melhoria, pode ser
  desligada por departamento e não age fechada — ao voltar,
  `administrationReturnSummary` só resume o que revisaria.
- **Efeitos com tetos** (normalizados em torno da eficiência neutra 62):
  satisfação dos departamentos ±8 no total (limpeza ±5, atendimento ±4,
  segurança ±2, administração ±1); segurança ±2,5 dentro do fator
  organização da reputação; marketing ±6 de popularidade (~±2,7% de fluxo);
  operações ±5% nas vendas de lojas/atrações; limpeza+financeiro no custo
  de manutenção/operacional com fator combinado limitado a 0,84–1,14; RH
  ±6% de capacidade dos demais e até 18% de desconto de contratação;
  administração geral ±4 pontos de eficiência nos outros departamentos;
  administração/RH eficientes somam até +3 pontos percentuais de eficiência
  offline, dentro do teto existente.
- **Economia/livro-caixa/offline** (`economy.js`, `offline.js`): salários e
  operação dos departamentos são custo central do shopping, somados uma
  única vez em `computeEconomy` (totais separam lojas × departamentos;
  lucro = lojas + estacionamento − administração). `accrueEconomy` e a
  coleta offline registram `totalDepartmentSalaries`/
  `totalDepartmentOperations` como subconjuntos de salários/operacional
  (detalhe, sem dupla cobrança); gastos únicos (contratações, gestores,
  melhorias, problemas, automação) vão para `economy.totalAdministration`.
  No início: R$ 6,80/min de salários + R$ 1,13/min de operação =
  R$ 7,93/min (~9,5% da receita bruta só com o Café Aurora), lucro inicial
  ~R$ 53,6/min.
- **Reputação/satisfação/popularidade** (`reputation.js`): componente
  "Administração e departamentos" na satisfação, segurança dentro do fator
  "Organização e segurança" (sem inflar tetos) e parcela de marketing na
  popularidade — tudo pelos efeitos centralizados, sem dupla contagem.
- **HUD/cena** (`hud.js`, `main.js`, `staffFigures.js`, `styles.css`):
  acesso por **Funcionários → Administração do shopping** (barra inferior
  segue com 6 ações; selo de problemas no botão), painel central com visão
  geral (anel de eficiência, custos e % da receita, problemas,
  recomendações), grade de departamentos, detalhe (demanda × capacidade,
  efeito atual, gestor/vaga, equipe com projeção, melhorias, automação),
  mercado de gestores com retrato SVG próprio e atributos comparáveis, e
  aba de automação com limites por departamento — identidade creme/coral/
  verde-azulado do jogo, atualização por assinatura sem desanexar botões
  durante os ticks e layout mobile sem overflow. Financeiro separa
  salários/operação de lojas × departamentos. Patrulhas leves de segurança
  (boné/crachá/rádio), limpeza (carrinho) e atendimento (headset) circulam
  pelo térreo, no máximo 12 agentes, ocultas nos andares superiores.
- **Missões** (`missions.js`/`missionsConfig.js`): métricas de
  departamentos/funcionários/gestores/eficiência/contratações/melhorias/
  problemas/automação, 6 conquistas na categoria Administração (62 no
  total) e diárias elegíveis de contratar funcionário, comprar melhoria e
  resolver problema (só quando a ação é realmente possível).
- **Save v14**: `state.administration` (departamentos ativados, gestor/
  nível, equipe, melhorias, automação, problemas ativos, estatísticas e
  resumos) + campos de livro-caixa acima. Migração de saves anteriores
  abre os departamentos já merecidos com equipe mínima proporcional ao
  tamanho do shopping, sem custo retroativo e sem tocar equipes/gerentes
  de loja do Prompt 05; saneamento remove gestor duplicado/de outro
  departamento, limita equipe às vagas, melhorias ao nível 3, automação
  aos tetos (e desligada antes do desbloqueio) e problemas a 3 com custo
  recalculado.

### Etapa 16 — Marketing, publicidade e campanhas promocionais

- **Dados** (`src/data/marketingConfig.js`): todos os parâmetros
  centralizados — 12 campanhas (3 frentes, custo/duração/alcance/fluxo/
  popularidade/requisitos/resfriamento), 7 promoções por categoria/frente,
  7 segmentos de público, 7 eventos promocionais (objetivo/recompensa),
  6 espaços publicitários × 3 níveis, inaugurações (janela/custos por
  tipo) e os tetos (`MARKETING_CAPS`).
- **Sistema puro** (`src/systems/marketing.js`): estado
  (`state.marketing`: ativas, inaugurações pendentes/feitas, resfriamentos,
  espaços, histórico, estatísticas), saneamento/migração, efeitos
  temporários com decaimento linear até 55%, afinidade de segmento a
  partir dos estabelecimentos reais (fator 0,75–1,25), fator de equipe
  lido do departamento da Etapa 15 (sem departamento 0,65 só para
  campanhas básicas; com departamento 0,6–1,3 por quadro/gestor/
  melhorias), estimativa honesta antes de contratar (conversão marginal
  limitada pela capacidade ociosa) e atribuição de retorno por
  contrafactual. Limites: 3 campanhas (1 sem departamento), 2 promoções,
  1 evento promocional, 1 inauguração; sem duplicar a mesma ação.
- **Economia/reputação** (`economy.js`, `reputation.js`): fluxo temporário
  de marketing + evento de entretenimento somados com teto de +50%;
  fator de vendas por loja com teto combinado ×1,45 (marketing sozinho
  ×1,25); popularidade temporária de marketing até +12 dentro da
  popularidade existente. `accrueEconomy` atribui o resultado incremental
  real (mesma economia com marketing zerado × real) às ações ativas e
  registra `totalMarketingCosts`/`totalMarketingRevenue` no livro-caixa
  (receita atribuída é subconjunto das vendas, sem dupla contagem).
  Capacidade, filas, estacionamento e circulação continuam limitando o
  ganho — marketing não ignora infraestrutura. Promoções coexistem com os
  eventos da Etapa 14 (sistemas separados, tetos combinados na economia).
- **Cena** (`src/scene/marketingLayer.js`): modelos 3D próprios dos 6
  espaços publicitários em posições fixas coerentes (entrada, rua
  principal, praça, fachada, estacionamento), faces em canvas com a
  arte/tema da ação ativa (campanha/evento/promoção/inauguração) ou arte
  institucional, banners balançando e balões/faixa de inauguração na
  entrada. Não bloqueia lojas nem circulação.
- **HUD** (`hud.js`, `styles.css`): Central de Marketing dentro do painel
  administrativo (Funcionários → Administração → Marketing), seções
  Visão geral/Campanhas/Promoções/Eventos/Público-alvo/Relatórios/Espaços,
  identidade creme/coral/verde-azulado do jogo, atualização por assinatura
  sem desanexar botões, legível no celular, barra inferior com 6 ações.
  Financeiro mostra investimento × receita atribuída acumulados.
- **Missões** (`missions.js`/`missionsConfig.js`): métricas de campanhas,
  visitantes/receita adicionais, inaugurações, espaços e eventos
  promocionais; 6 conquistas na categoria Marketing (68 no total) e
  diária "Campanha do dia" só quando uma campanha é realmente possível.
- **Save v15**: `state.marketing` completo + livro-caixa de marketing.
  Migração da v14 sem custo retroativo; saneamento remove ativa
  inválida/duplicada, manda expirada para o histórico, limita espaços/
  histórico/pendências e apaga resfriamento absurdo. Campanha expirada
  com o jogo fechado encerra com relatório no retorno, sem punição nem
  efeito retroativo nos ganhos offline (mesmo comportamento do evento da
  Etapa 14); campanha ainda ativa entra no retrato offline como os outros
  bônus temporários.

### Etapa 17 — Segurança, limpeza, manutenção e qualidade operacional

- **Dados** (`src/data/operationsConfig.js`): parâmetros centralizados —
  ciclo de 30s, tetos de sincronização/offline, taxas de sujeira/recuperação,
  cobertura base/por capacidade e transbordo de patrulha, decaimento/
  restauração de conservação e limiares (pendente <55, crítica <35),
  ocorrências (máx. 3, resfriamento, chances por ciclo), tetos de efeito
  (satisfação/reputação/fluxo), áreas fixas (praça/estacionamento),
  infraestrutura de segurança (câmeras/postos/central × 3 níveis, custo e
  operação), 6 tipos de ocorrência, estruturas fixas de manutenção,
  nomes da equipe e funções operacionais.
- **Sistema puro** (`src/systems/operations.js`): áreas reais de cobertura
  (praça/entrada, estacionamento, cada setor desbloqueado, cada andar) com
  limpeza/cobertura/conservação 0–100 evoluindo em ciclos a partir de
  fluxo/tamanho/estabelecimentos (alimentação e atrações sujam mais);
  pessoas nomeadas reconciliadas com a contagem por cargo dos departamentos
  da Etapa 15 (fonte única de contratação/salário — contratar cria a
  pessoa, demitir remove, salário nunca duplica), com produtividade,
  experiência/nível e área; supervisor apoia limpeza (45%) e manutenção
  (55%) da área; transbordo de patrulha/limpeza entre áreas (30%).
  Ocorrências leves com probabilidade por risco real (limpeza/cobertura/
  conservação), limite de 3, resfriamento e resolução manual/automática;
  ocorrência (evento localizado) ≠ problema de departamento da Etapa 15
  (eficiência baixa sustentada). Conservação por estrutura (iluminação,
  fachada, estacionamento, escadas rolantes, elevadores, lojas/corredores
  e equipamento de cada atração) com manutenção preventiva/corretiva,
  custo transparente e desconto de preventiva automática. Automação
  operacional (redistribuir/resolver/preventiva) dentro do orçamento por
  ciclo do jogador. Não importa economia/reputação/estacionamento/andares
  (sem ciclo): quem consome são eles.
- **Integrações**: `economy.js` multiplica o fluxo pelo fator de qualidade
  (0,97–1,02), reduz o atendimento de atração desgastada, cobra a operação
  da infraestrutura de segurança uma vez e acumula
  `totalOperationalQualityOperations`/`totalOperationalQualityCosts` no
  livro-caixa; `reputation.js` soma limpeza (±5), segurança (±2,5),
  conservação (±3) e ocorrências (até −2) com teto total ±9, substituindo
  as parcelas de limpeza/segurança do bônus de departamentos (sem dupla
  contagem; atendimento/coordenação continuam da eficiência) e usa a
  cobertura real na reputação de organização (±2,5); `floors.js` reduz a
  capacidade de escadas rolantes/elevadores conforme a conservação;
  `parking.js` pesa a conservação do estacionamento na satisfação dentro
  do teto existente. Melhorias dos departamentos (equipamentos de limpeza,
  manutenção preventiva, central técnica, rádios, câmeras inteligentes,
  treinamento) multiplicam recuperação/cobertura/restauração e reduzem
  desgaste/custo, com pisos.
- **Cena** (`src/scene/operationsLayer.js` + `staffFigures.js`): sujeira
  controlada por área (papéis, sacos/resíduos, mancha de piso; teto de 6
  elementos/área, proporcional à limpeza, some ao recuperar), câmeras em
  postes com LED, postos de segurança com placa/beacon, central de
  monitoramento com parede de telas/antena, cones e placas de
  manutenção/ocorrência/interdição; reconstrói só por assinatura e funde
  geometria estática. Agentes operacionais são as pessoas nomeadas nas
  suas áreas/andares (limpeza com carrinho/vassoura, técnico com maleta,
  supervisor com prancheta, segurança patrulhando), pool de no máximo 12
  com o atendimento.
- **HUD** (`hud.js`, `styles.css`): aba Qualidade dentro do painel
  administrativo — gerais de limpeza/segurança/conservação/qualidade,
  equipe, ocorrências, manutenções, custos, eficiência dos departamentos,
  cartões por área/setor/andar com medidores, necessidade × capacidade e
  distribuição +/− por função, lista de pessoas nomeadas com seletor de
  área, ocorrências/manutenções resolvidas ali, conservação das estruturas,
  compra de infraestrutura e automação com orçamento. Assinatura com
  níveis em baldes de 5 pontos para não desanexar botões durante os ticks;
  financeiro mostra operação da segurança e acumulados de qualidade.
- **Missões** (`missions.js`/`missionsConfig.js`): métricas de ocorrências
  resolvidas, manutenções, níveis de infraestrutura, limpeza e qualidade;
  6 conquistas na categoria Qualidade operacional (74 no total) e diária
  "Qualidade do dia" só com ocorrência/manutenção real pendente.
- **Save v16**: `state.operations` (áreas, estruturas, pessoas e
  distribuição, infraestrutura, ocorrências, automação, estatísticas) +
  livro-caixa de qualidade. Migração da v15 com níveis honestos conforme a
  eficiência dos departamentos, sem sujeira/ocorrência/custo retroativo;
  saneamento limita níveis, pessoas, ocorrências (máx. 3), infraestrutura
  (máx. nível 3) e automação (desligada sem desbloqueio). Offline: evolução
  limitada a 2h com pisos de limpeza (38) e conservação (45), sem
  ocorrência nova nem penalidade desproporcional, respeitando os ganhos
  offline existentes.

### Polimento — balanceamento, tutorial/guia e performance mobile

- **Simulação de sessão** (`src/systems/sessionSimulation.js` +
  `scripts/simulate-session.mjs`, `npm run simulate`): régua de
  balanceamento, não sistema de gameplay. Jogador determinístico decide
  a cada 5 min de jogo (construir com variedade primeiro, contratar,
  melhorar, expandir/abrir andar) pelas APIs reais, resgatando
  recompensas prontas; mede marcos (2ª/3ª loja, nível 2, primeira
  contratação que se paga, primeira expansão, primeira atração, 1º
  andar), saldo/líquido nos marcos, maior espera sem decisão e maior
  caixa parado. Ritmo alvo: primeira expansão em ~20–30 min de sessão
  ativa, decisões frequentes no início, sem parede longa nem inflação;
  testes travam as faixas iniciais.
- **Ajustes centralizados**: custos de setores/andares
  (`expansionConfig.js`/`floorsConfig.js` — Oeste mais acessível,
  estruturas tardias mais caras), XP de receita
  (`upgradesConfig.js`, 1 XP/R$ 250), custos de campanha
  (`marketingConfig.js` — campanha boa ~1,5–3× em shopping desenvolvido,
  TV pior custo-benefício, estimativa dentro de ±35% do realizado),
  fila de atração (`economy.js`/`entertainmentConfig.js` — giro maior,
  fila e penalidade menores com teto, pressão por capacidade mantida) e
  salários/operação dos departamentos básicos
  (`administrationConfig.js` — ~7,5% da receita bruta inicial).
  Parâmetros, não regras novas: save existente e compras feitas seguem
  válidos.
- **Orientação** (`src/systems/guidance.js`, puro): tutorial de 5 passos
  avançando por ação real/condição do estado (revisão avança abrindo as
  telas), guia do próximo objetivo reusando missão principal e
  desbloqueios reais (setores, andares, departamentos, atrações,
  qualidade) com rota para a tela certa, e descoberta uma única vez por
  sistema. HUD (`hud.js`/`styles.css`): cartão de tutorial com destaque
  pulsante no botão alvo, chip de objetivo com progresso, cartão de
  descoberta com atalho e selos de atenção; tudo clicável durante os
  ticks, sem cobrir o mapa, legível no celular.
- **Performance/LOD**: qualidade manual alta/média/baixa ou automática
  por FPS medido com histerese e resfriamento (`main.js` — pixel ratio,
  sombras/mapa de sombra e fração de agentes por degrau; automática
  começa média em tela estreita). LOD por distância: lojas fundidas por
  material de longe (`world.js`, reconstruído por assinatura, modelos
  individuais de perto), carros estacionados fundidos
  (`parkingVehicles.js`, entrada/saída individuais), fração de
  visitantes/funcionários/patrulhas (`visitors.js`/`staffFigures.js`),
  marketing estático fundido (`marketingLayer.js`) e área de sombra
  proporcional ao zoom com teto menor. Meta: visão geral completa bem
  abaixo dos 4.405 draw calls da Etapa 17 nas mesmas vistas, sem
  empobrecer as vistas normais; `sceneProfile()` no gancho de teste
  quebra malhas/sombras/triângulos por camada. Medido nas vistas da
  Etapa 17 (qualidade alta): entrada 3.660 → 2.684 draw calls; visão
  geral completa 4.405 → 1.632 (−63%). Personagens fundidos por cores de
  vértice (`mergeVertexColored`: ~5 malhas por agente em vez de ~10) e
  LOD de longe a partir de distância 64 (destino da câmera ao afastar).
- **Save v17**: `state.guidance` (tutorial, descobertas vistas) +
  qualidade `automatica`/`baixa` nas configurações. Migração: veterano
  nasce com tutorial concluído e descobertas marcadas (sem spam) e
  preserva a qualidade manual que já tinha; partida nova usa qualidade
  automática e tutorial ativo.

### Etapa 18 — Expansão comercial, marcas, contratos e âncoras

- **Dados centralizados** (`src/data/commercialConfig.js`, puro):
  `PRESTIGE_TIERS` (6 faixas), `STORE_SIZES` (pequeno/médio/grande/âncora:
  vagas extras, fator de custo de melhoria, escala visual, exigência de
  espaço), `COMMERCIAL_EFFECTS` (todos os tetos), `CONTRACT_OPTIONS`
  (3 opções, duração 240 min, escala por faixa) e `BRANDS` — marca fictícia
  exclusiva para os 44 estabelecimentos (nome, monograma/forma do
  logotipo, cores, prestígio, potencial, porte, slogan, âncora). Catálogo
  (`catalog.js`): 14 lojas novas + 4 âncoras novas (Cineplex Horizonte é a
  âncora de cinema), categorias novas `casa`/`saude` com identidade
  econômica (`economyConfig.js`), perfis e especiais próprios
  (`upgradesConfig.js`) e desbloqueio `commercial` combinado
  (nível/reputação/estabelecimentos/setores/receita em `construction.js`,
  com `requirementLabel`/`blockReason` legíveis). Setores territoriais
  Leste (Moda e Casa) e Norte (Beleza e Saúde) cobrem as categorias novas
  no bônus territorial existente.
- **Sistema comercial** (`src/systems/commercial.js`, puro): estado
  `state.commercial` (marcas desbloqueadas + estatísticas), saneamento,
  efeitos de prestígio com teto, fluxo/popularidade de âncoras com teto
  (máx. 4, uma por tipo), `lotFitsSize` (grande/âncora só em setor
  desbloqueado ou andar — modelo maior no lote inteiro, sem roubar vizinho;
  construída antiga na praça não é punida), bônus de concentração por
  categoria/área com teto (soma ao territorial, sem duplicar),
  `commercialSectorsReport`/`commercialReport` (indicadores a partir do
  relatório real da economia), contratos (`signContract`,
  `contractEffects` — vencido = fatores base, loja aberta;
  `contractImprovement` — desconto de renovação com motivos;
  `pendingContract` para projeção/construção) e
  `filterCatalogEntries` (busca sem acento por loja/marca, filtro
  categoria/porte, ordenação potencial/lucro/preço/prestígio — testável
  sem DOM).
- **Integração sem duplicar economia**: `computeEconomy` continua único —
  demanda × fluxo de âncoras, peso de divisão × prestígio/contrato, vendas
  × prestígio/cluster/contrato, aluguel × contrato, satisfação +
  prestígio/cluster/contrato (clamp existente); linhas por loja expõem
  marca/faixa/porte/âncora/contrato/cluster. `estimateCandidate` aceita
  `contractOptionId` e filtra lote por porte; `projectStoreChange` projeta
  assinatura/renovação — projeção = resultado real. Popularidade soma
  prestígio médio + âncoras com tetos próprios (`reputation.js`); reputação
  recebe até 2 pontos de marca dentro do fator variedade existente (sem
  inflar o total). Equipe: vagas e limites por função cientes do porte
  (`staff.js` — âncora comporta equipe base 14–18); melhorias custam pelo
  fator do porte (`upgrades.js`).
- **Construção/contrato no fluxo do jogador** (`main.js` + `hud.js`):
  escolher marca de prestígio/âncora abre a tela de contrato com as 3
  opções, instalação, duração, efeitos escalados e projeção honesta;
  "Assinar e posicionar" leva a opção à prévia (barra mostra marca, custo
  total obra + instalação e lucro estimado com contrato) e
  `buildStore(..., { contractOptionId })` cobra os dois no livro-caixa
  (`totalContractFees`, visível nas finanças). Cancelar não cobra. Painel
  da loja mostra logotipo/marca/slogan/porte/prestígio/potencial/âncora,
  estado do contrato e opções de assinar/renovar com projeção e payback.
  Catálogo avançado no Construir (busca/porte/ordenação persistentes entre
  ticks, controles fora do grid remontado) e painel **Setores comerciais**
  (indicadores por categoria, âncoras, contratos com atalho para a loja).
  Guia: candidatos de âncora/marca de prestígio com rota `comercial`
  (abre o catálogo filtrado em Âncoras); missões/conquistas novas
  (22 principais, 81 conquistas) e diária de contrato elegível só com
  oportunidade real.
- **Cena** (`stores.js`/`materials.js`/`attractionModels.js`/`store.js`/
  `world.js`): 18 modelos novos com arquitetura/assinatura próprias a
  partir das peças compartilhadas (fundidos por material como os demais),
  ícones de placa novos e **logotipo da marca desenhado no letreiro**
  (forma nas cores da marca + ícone + monograma). Porte vira escala visual
  via grupo interno do modelo (animação de construção e LOD fundido
  preservam o tamanho; kit de evolução escala junto). Miniaturas reais
  regeneradas para os 44 (`scripts/generate-thumbnails.mjs`).
- **Save v18**: `state.commercial` + `contract` por instância +
  `totalContractFees` no livro-caixa. Migração v17: lojas ganham
  marca/porte/prestígio dos dados, **sem contrato retroativo obrigatório**
  e sem remover grande/âncora antiga da praça; contrato/comercial
  adulterados são saneados (opção inválida some, duração limitada,
  estatísticas limitadas, marcas desbloqueadas derivadas/validadas).
- **Simulação**: jogador simulado compara as 3 opções de contrato pela
  projeção real e soma a instalação ao custo/payback
  (`sessionSimulation.js`). Marcos com o catálogo expandido: 2ª loja
  6 min, 3ª 11 min, nível 2 aos 15 min, primeira expansão decidida aos
  25 min, 1º andar aos 156 min — início dentro das faixas travadas.
- **Verificação**: `tests/commercial.test.js` (catálogo/marcas/porte/
  prestígio/tetos/contrato assinar-renovar-vencer/âncora limite-fluxo/
  setores/busca-filtros/migração-saneamento/projeção=real/simulação) e
  `scripts/verify-etapa18.mjs` (headless sobre o arquivo único: busca/
  filtro/ordenação, construir pequeno/grande/âncora com contrato pela
  interface, painel de setores, persistência, draw calls nas vistas do
  polimento, mobile, zero erros de console; capturas
  `screenshots/etapa18-*.png`). Medido: entrada 2.446 e visão geral 1.552
draw calls (polimento: 2.684/1.632) — modelos fundidos por material e
escala de porte em grupo interno não regrediram o LOD.

### Deploy e save na nuvem (2026-12-18)

- `server/index.js`: Node http puro + `pg`; serve `dist/`, `GET /health`,
  `POST /api/cloud/register` (gera código), `GET/PUT/DELETE
  /api/cloud/save` com header `x-player-code`. Tabela `cloud_saves`
  (code_hash SHA-256 PK, save JSONB, save_version, client_updated_at,
  updated_at) criada no boot. Rate limit 90/min por IP, save máx. 1 MB,
  versão validada. Sem `DATABASE_URL` cai para memória (dev/testes).
- `src/systems/cloudSave.js`: código no localStorage
  (`shopping-empire-cloud-code`), envio automático com respiro de 60 s a
  partir do autosave, baixar manual com comparação de datas e confirmação
  (`compareSaves` nunca decide pelo jogador), aviso ao abrir se a nuvem
  estiver mais nova. Interface em Configurações (hud.js), fiação em
  main.js. Arquivo único segue 100% local (chamadas falham em silêncio).
- Infra: GitHub privado `JoaoDaniel-eng/Shopping-Empire`, Neon projeto
  `shopping-empire` (aws-us-east-1), Render web service free (virginia),
  build `npm install && npm run build`, start `npm start`, health
  `/health`, `DATABASE_URL` só em env do Render e `.env` local ignorado.
- Testes: `tests/cloudSave.test.js` (fluxo registrar/enviar/baixar/apagar,
  validação, comparação) — suíte 252/252.

### Etapa 19 — Finanças avançadas, empréstimos, investimentos e reservas

- **Núcleo** (`src/data/financeConfig.js` + `src/systems/financeCore.js`,
  sem depender da economia para não criar ciclo): estado `state.finance`
  com histórico de eventos discretos (teto 400, arquivamento em totais por
  categoria), baldes de operação contínua por minuto de jogo (teto 720 →
  baldes por hora, teto 336 → totais arquivados), empréstimos, reservas,
  investimentos registrados e estatísticas. `spendableMoney(state)` =
  saldo − reservado é a regra de TODOS os pontos de gasto do jogador
  (construção, equipe, melhorias, expansão, decoração, estacionamento,
  andares/arquitetura, eventos, departamentos, marketing, qualidade,
  contratos, offline) e das automações configuráveis; obrigações
  automáticas (despesas contínuas do `accrueEconomy` e parcelas) pagam do
  saldo total e, se entrarem na reserva, ela encolhe proporcionalmente
  com registro em `reserveDrawnByObligations` — saldo nunca negativo,
  reserva nunca maior que o saldo. Cada sistema registra sua
  movimentação discreta via `recordFinanceEvent` (investimentos também
  entram na lista própria); a operação contínua entra nos baldes dentro
  do próprio `accrueEconomy`, com os mesmos valores creditados uma vez.
- **Sistema** (`src/systems/finance.js`): limite de crédito =
  min(lucro/min×180, bruto/min×120) × fator(nível/reputação) × fator de
  saúde; ofertas pequeno/médio/grande (25%/55%/90% do limite, custo total
  limitado ao limite) com juros totais base 6%/10%/15% ajustados por
  saúde e histórico (desconto por parcelas em dia, penalidade por
  atraso); parcela a cada 15 min de jogo debitada por `syncFinance` no
  tick (e após coletar offline), antecipação empurra o vencimento,
  quitação idempotente, atraso com multa 2% + mora 0,5%/10 min com teto
  de 10% da parcela e resfriamento de 30 min para novo crédito — sem
  falência. Saúde 0–100 (margem, comprometimento, caixa, reserva,
  dívida) com fatores/recomendações; relatórios por período dos baldes +
  arquivo, comparação e rentabilidade por loja/setor do `computeEconomy`;
  oportunidades de investimento calculadas dos sistemas reais
  (projeções existentes) com rota para a tela certa.
- **Interface** (`src/ui/financePanel.js` + HUD): central com 8 abas
  (Visão geral/Receitas/Despesas/Relatórios/Histórico/Empréstimos/
  Investimentos/Reservas), delegação única de cliques, confirmação
  inline para contratar/quitar, gráfico receita × despesas em barras
  CSS, filtros de histórico; re-render em cadência lenta e nunca com
  dedo/cursor em botão, campo em edição ou confirmação pendente.
- **Save v19**: `state.finance` + `totalLoanReceived/Payments/Interest`
  no livro-caixa. Migração sem dívida/reserva e histórico começando na
  migração; saneamento dedupe ids, deriva saldo devedor de
  total−pago, limita reserva ao saldo e tetos de histórico.
- **Missões/guia/simulação**: 6 conquistas de finanças (87 no total),
  diárias de reserva/parcela elegíveis, guia aponta parcela
  atrasada/vencendo; `simulateSession({ loanTier })` contrata no início
  e debita parcelas no tick — 90 min: sem empréstimo 2ª loja aos 11 min,
  com o grande aos 6 min (3ª aos 11), sem atrasos, juros de R$ 1.044 no
  custo total. Script: `node scripts/simulate-session.mjs --loan=grande`.
- **Verificação**: `tests/finance.test.js` (histórico/filtros/
  arquivamento, empréstimo contratar/parcela/antecipar/quitar sem
  duplicar, atraso sem falência, limite por desempenho, reserva não
  gastável, saúde/recomendações, migração/saneamento, simulação com/sem
  empréstimo) e `scripts/verify-etapa19.mjs` (headless arquivo único +
  servidor local: abas, empréstimo e reserva pela interface durante
  ticks, filtro de histórico, gráfico, persistência, mobile, zero erros
  de console; capturas `screenshots/etapa19-*.png`).

### Etapa 20 — Produtos, estoque e abastecimento

- **Catálogo** (`src/data/productsConfig.js`): 132 produtos fictícios para
  os 31 estabelecimentos que vendem mercadoria/insumo (4 por loja, 6 por
  âncora, último premium no nível 3 da loja); 11 atrações seguem só com
  ingresso (sem duplicar receita) e serviços usam insumos leves. Cada
  categoria tem custo-base (% do preço), fator de cesta e elasticidade:
  Alimentação 40%/1,40, Moda 42%/1,45, Tecnologia 48%/1,62, Beleza
  36%/1,31, Lazer 38%/1,35, Serviços 30%/1,20, Casa & Mercado 42%/1,55,
  Saúde & Bem-estar 38%/1,35. O ticket médio é decomposto no mix (share ×
  preço relativo): estoque cheio + preço padrão rende ticket × fator de
  cesta, e o custo da mercadoria (COGS) sai dessa receita — contribuição
  de 84–90% da antiga, sem somar receita nova à genérica.
- **Sistema** (`src/systems/inventory.js`): estado `state.inventory`
  (estoque/preço/vendidos/comprados/consumo médio por produto e loja,
  automação, armazenamento/exposição, promoção, histórico; pedidos com
  seq idempotente; estatísticas). Capacidade = porte×14 espaço (+8%/nível
  da loja, +35%/nível de armazenamento até 5); alvo por produto segue
  share/espaço. 8 fornecedores fictícios (preço 85–112% do custo-base,
  prazo 2–18 min de jogo, capacidade 400–2.000 un/pedido, confiabilidade
  90–98% com atraso determinístico) desbloqueiam por nível/lojas/
  reputação. Pedido corta por espaço livre (inclui pendentes), capacidade
  do fornecedor e saldo gastável; pago uma vez (livro-caixa
  `totalSupplyCosts` + evento financeiro `estoque`), entrega idempotente
  pelo status. Reposição automática (padrão ligada, mínimo 30%/alvo
  75%/teto 95%) escolhe o melhor fornecedor desbloqueado, escala pelo
  saldo e registra `sem-saldo` em vez de comprar fiado. Equipe/gerente
  negociam até 8% e antecipam o ponto de reposição. Preço ajustável
  40–300% do padrão; promoção da loja −10/−20/−30% por 30 min entra no
  preço efetivo. Exposição até nível 3 = +2% demanda/nível.
- **Economia** (`src/systems/economy.js`): `computeEconomy(state, config,
  now)` usa o relógio do estado (`economy.lastAccrualAt`) — contratos,
  eventos, marketing e promoções expiram no tempo injetado, não no relógio
  de parede (causa raiz dos 2 testes comerciais que falhavam após as
  16:00 UTC). Loja com produtos vende pela cesta (`inventoryBasket`:
  demanda por preço/elasticidade, esgotado = 0, satisfação −12×fração
  indisponível no máximo); `netPerMin` é lucro após COGS,
  `cashNetPerMin` é caixa antes da compra de estoque e `cogsPerMin` a
  taxa de custo — projeções/payback/simulação usam o lucro real, o caixa
  só sai no pedido. `accrueEconomy` roda em subpassos de até 1 min de
  jogo: entrega → economia → consumo limitado ao estoque → crédito →
  reposição → entrega; atribuição de marketing sobre contribuição.
- **Offline** (`src/systems/offline.js` + `simulateInventoryOffline`):
  ausência consome estoque, recebe entregas e repõe em blocos dentro do
  teto/eficiência, com gasto limitado ao saldo + ganho do período;
  pendência guarda `supplyCost`/`lostRevenue` e coletar não reaplica nada.
- **Interface/cena** (`src/ui/inventoryPanel.js`, HUD, `src/scene/
  inventoryDisplay.js` + `world.setInventoryDisplay`): painel Estoque com
  4 abas e filtros, atualização no lugar via `data-inv-live` (sem remontar
  a cada tick nem apagar campo em edição), selo de esgotados no botão.
  Expositor 3D por loja (prateleira/vitrine/arara+manequins/balcão/
  geladeira/freezer) com itens ∝ estoque, placa vermelha quando vazio e
  marquise dourada por nível de exposição; mesclado por material, some no
  LOD distante e só reconstrói quando o balde de enchimento muda.
- **Save v20**: `state.inventory` + `totalSupplyCosts`. Save antigo migra
  com estoque inicial incluso (75% do alvo) e reposição ligada, sem custo
  retroativo; saneamento limita quantidades à capacidade, dedupe pedidos
  e nunca deixa estoque negativo.
- **Missões/guia/marketing**: categoria de conquistas Estoque e
  abastecimento (6 novas, 93 no total), diária de produtos vendidos
  elegível, guia aponta esgotado/sem-saldo; retorno de campanha medido
  sobre contribuição e custos de campanha recalibrados (~×0,82).
- **Verificação**: `tests/inventory.test.js` (12 testes: catálogo/mix,
  construir e desbloquear, comprar/entregar sem duplicar, visitantes
  vendendo, esgotar, reposição automática e sem-saldo, financeiro sem
  duplicar, preço/promoção, fornecedores, offline, save v20/migração,
  armazenamento/exposição) e `scripts/verify-etapa20.mjs` (headless
  arquivo único + servidor local: cena cheia/vazia, painel, pedido e preço
  pela interface, fornecedores, pedidos, persistência, mobile, draw calls
  com shopping desenvolvido, zero erros de console; capturas
  `screenshots/etapa20-*.png`). Simulação: 2ª loja 6 min, 3ª 11 min,
  nível 2 aos 13 min, expansão aos 21 min, 1º andar aos 156 min.

### Etapa 21 — Carreira, começar do zero e padrão de clientes

- **Carreira** (`src/data/careerConfig.js` + `src/systems/career.js`):
  campos por pessoa (`xp`, `careerTier`, `skills`, `morale`, `shift`,
  `training`, `careerHistory`) nos funcionários de loja e nas pessoas
  operacionais existentes — sem segundo quadro nem segundo salário
  (`employeeSalary` multiplica pelo fator da carreira; `staffEffects`
  soma habilidades/sinergia/turnos com tetos; `personCapacity` usa
  XP/moral/habilidade operacional; `restockEfficiency` usa a trilha de
  estoque). `processCareer` roda no subpasso do `accrueEconomy` (XP ×
  atividade real da loja, moral em deriva lenta, conclusão de
  treinamento) e uma vez na coleta offline (teto 12h × eficiência).
- **Começar do zero** (`gameState.js` + `guidance.js` + HUD/main): jogo
  novo com `stores: []`; `sanitizeStores` só restaura o Café legado em
  save < v21. Tutorial de 8 passos com balão, card sugerido destacado,
  câmera no lote indicado e Confirmar pulsando; ações `open-build` /
  `choose-store` / `choose-lot` (só toque do jogador) / `store-built`.
- **Padrão de clientes** (`economy.js: customerFlowReport`): mesma conta
  do fluxo, decomposta em parcelas sequenciais em clientes/min que somam
  o total (base, lojas, variedade, nível, âncoras, beleza até +6%,
  reputação, entretenimento, marketing/evento com teto combinado,
  qualidade, estacionamento); painel de Reputação mostra a conta aberta
  e `visitors.setCustomerFlow` ajusta os visitantes do mapa com teto.
- **Save v21**: `state.career` (estatísticas) + campos por pessoa;
  migração deriva XP do nível comprável/`expMinutes`, saneamento limita
  XP/moral/habilidades/turno/treinamento.
- **Verificação**: `tests/career.test.js` (9 testes) + suíte completa
  288/288; `scripts/verify-etapa21.mjs` (headless: tutorial do zero
  clicando, treinar/turno pela UI, painel de clientes = economia,
  persistência, mobile, zero console; capturas `screenshots/etapa21-*.png`).
  Simulação do zero: 1ª loja 0 min, 2ª 6, 3ª 11, nível 2 aos 16,
  expansão 26, atração 126, 1º andar 151 min.


### Etapa 22 — Identidade visual low-poly replicada

- **Biblioteca** (`src/scene/lowpolyModels.js`): modelos originais
  procedurais — segmentos articulados fundidos por cores de vértice +
  texturas pintadas em canvas (cache compartilhado). Fase 1 (referência
  aprovada): visitante F/M, funcionária, segurança, sedã. Fase 2:
  `createVisitorVariant` (7 arquétipos), `createStaffVariant` (11 funções
  com uniforme/carreira), `createVehicleVariant` (8 tipos, rodas em
  `userData.wheels` + `rollWheels`), poses
  caminhar/correr/sentar/conversar/fila/trabalhar e LOD
  `buildFarVersion`/`withFarLod` (1 malha fundida de longe).
- **Integração**: `visitors.js` (passeio, famílias com criança acompanhante,
  descanso/sentar, pavimentos, atrações, entregadores por pedido pendente
  via `setDeliveryScenario`), `staffFigures.js` (equipes de loja e
  patrulhas operacionais), `parkingVehicles.js` (tipos por peso no
  estacionamento, tráfego de rua com táxi/ônibus/entrega/esportivo,
  pedestres entrando/saindo dos carros, rodas girando por distância).
  `main.js` passa o `far` do LOD por distância/qualidade e sincroniza os
  entregadores em `syncInventoryScene`. Sem mudança de regra/economia;
  save continua v21.
- **Verificação**: `tests/lowpoly.test.js` (5 testes: arquétipos, funções,
  poses, LOD, veículos/rodas) + `scripts/verify-etapa22.mjs` (headless
  desktop/mobile: gente variada/famílias, funcionários, entregadores,
  tipos de veículo, LOD na visão geral, draw calls/FPS, zero console;
  capturas `screenshots/etapa22-fase2-*.png`).


### Etapa 23 — Mobilidade urbana e transporte de visitantes

- **Config** (`src/data/mobilityConfig.js`): 6 meios com pesos-base
  (carro 62, táxi 8, moto 8, bicicleta 4, a pé 18, ônibus 0), bônus de
  acesso com teto +12% (ônibus +6, táxi/app +2,5, alternativas +2,5,
  vias +2), capacidade viária base 16 un/min +1,5/setor, congestionamento
  acima de 80% de carga com teto −7%, pico em ciclo determinístico de
  240 min (janelas 50–85 e 170–205, fator 1,3/0,7), tarifa R$ 1,10,
  custos operacionais por porte, 6 pontos estratégicos, 3 portes de
  ônibus (18/30/48), 4 linhas, 10 trilhas compráveis (táxi, aplicativo,
  bicicletário, motos, calçadas, vias, nova entrada, rotatória,
  sinalização, faixa de ônibus).
- **Sistema** (`src/systems/mobility.js`): `mobilityReport(state,
  demandPerMin, now)` reparte a demanda por water-filling respeitando a
  capacidade real de cada meio (frota de ônibus = ônibus×lugares÷ciclo;
  táxi/app, moto, bicicleta e a pé com tetos por infraestrutura; carro é
  a válvula), calcula bônus de acesso, congestionamento, receita/custo/
  líquido, satisfação (teto +4/−2), eficiência, aguardando por ponto e
  `parkingDemandFactor` (carro+moto relativos à base 0,668).
  `buyMobility` cobra uma vez pelo saldo gastável, registra evento
  financeiro `mobilidade` e investimento; `processMobility` acumula
  visitantes por meio e passageiros por linha uma vez.
- **Economia**: `customerFlowReport` soma as parcelas visíveis
  `mobilidade` (+) e `transito` (−) à conta aberta; a demanda de vagas
  usa o fluxo pós-mobilidade × `parkingDemandFactor`. `computeEconomy`/
  `accrueEconomy` incluem receita/custo de mobilidade uma vez no
  livro-caixa (`totalMobilityRevenue/Costs/Investment`); finanças ganham
  categoria e buckets 11/12 (`BUCKET_LENGTH` 13, buckets antigos de 11
  campos são completados com zero). Satisfação (reputação) soma o bônus
  de acesso com teto; offline proporcional dentro dos tetos, passageiros
  creditados uma vez na coleta. Missões: métricas `busPassengers`,
  `mobilityStops/Lines/Upgrades/Efficiency`, `alternativeVisitors`;
  6 conquistas + diária `onibus-facil`; descoberta no objetivo guiado.
- **Cena** (`src/scene/mobilityLayer.js`): infraestrutura estática
  fundida (pontos detalhados por nível, área de táxi, bicicletário com
  bicicletas, área de motos, calçadas/faixas/rampas, faixa extra,
  faixa de ônibus, semáforos, nova entrada, rotatória) reconstruída só
  quando a assinatura muda; pools com limite — até 12 ônibus das linhas
  (rota pelos pontos, parada de 3,2s com embarque/desembarque de
  visitantes low-poly da Etapa 22), 6 táxis na área exclusiva, 5
  ciclistas, 4 motociclistas, 24 aguardando nos pontos, 20 passageiros
  caminhando; LOD distante esconde figuras. Tocar num ponto/área abre o
  painel. Painel em `hud.js` (botão **Transporte**), atualização por
  assinatura sem desanexar botões durante ticks.
- **Save v22**: `state.mobility` (pontos, linhas/frota/passageiros,
  trilhas, estatísticas); migração de v21 sem nada construído; saneamento
  limita níveis/frota e remove linha sem os pontos do trajeto.
- **Verificação**: `tests/mobility.test.js` (11 testes: base inalterada,
  ponto/linha, capacidade da frota, táxi/alternativos, congestionamento
  com teto e alívio, finanças uma vez, recusas sem cobrar, save v22/
  migração/saneamento, offline, métricas/conta aberta, custo do cálculo)
  + `scripts/verify-etapa23.mjs` (headless desktop/mobile: compras pela
  interface, ônibus parando/trocando passageiros, aguardando, táxi/bike/
  moto, repartição, draw calls, persistência, zero console; capturas
  `screenshots/etapa23-*.png`).


### Etapa 24 — Concorrência comercial e mercado regional

- **Config** (`src/data/competitionConfig.js`): 6 rivais fictícios com
  perfil/estratégia/logotipo/cores/dimensões iniciais/ritmo de crescimento,
  8 dimensões de atratividade com pesos, tetos do fator de fluxo
  (+10%/−6%, início protegido abaixo de 3 lojas), títulos do ranking,
  7 campanhas competitivas e 6 eventos competitivos.
- **Sistema** (`src/systems/competition.js`, sem ciclos: importa só
  configs/catálogo/financeCore): atratividade do jogador de dados reais
  (reputação, variedade/categorias/níveis/prestígio, preços reais de
  produtos + promoções + estacionamento, equipe/gerentes/moral,
  atrações/evento, mobilidade/estacionamento/setores, marketing ativo +
  campanhas competitivas com teto, satisfação); participação =
  atratividade^1,15 normalizada entre os 7; fator de fluxo pela distância
  à referência 1/7 com maturidade e tetos. IA dos rivais puxa cada nota
  devagar (≤~1,1 ponto/h × ritmo do perfil) para uma faixa ao redor do
  jogador (nunca acima de +14 nem abaixo de −26) com ações determinísticas
  a cada ~30 min de jogo; mercado regional (população/poder de compra/
  demanda por categoria com tendência) cresce com teto; ranking composto
  e títulos; comparação por categoria; recomendações dos dados reais com
  rota; disputa por marcas (apelo × melhor rival da categoria, fator de
  taxa 0,85–1,25 aplicado em `contractInstallationFee`, sem bloquear);
  campanhas (máx. 2, reforço com teto entra só na dimensão marketing);
  eventos por ciclo de 480 min de mercado, resgate único se vencendo a
  métrica medida; histórico de participação a cada 15 min (teto 96).
- **Integrações**: parcela `concorrencia` na conta aberta
  (`customerFlowReport`, projeção = real); `processCompetition` em cada
  subpasso de `accrueEconomy` e na coleta offline (minutos contados ×
  eficiência, teto 720, uma vez); finanças categoria `concorrencia`
  (campanhas) e `recompensas` (prêmios), livro-caixa
  `totalCompetitionCosts`; missões métricas `marketSharePeak`,
  `competitionCampaigns`, `regionalAwards`, `regionalPositionScore`,
  6 conquistas + diária `mercado-facil`; descoberta `sistema:mercado` no
  objetivo guiado. Painel `src/ui/competitionPanel.js` (5 abas, mapa
  regional ilustrado em CSS, logos originais) via botão **Mercado**,
  atualização por assinatura estrutural sem desanexar botões.
- **Save v23**: `state.competition` (rivais/dimensões, mercado,
  campanhas/cooldowns, eventos resgatados/troféus, histórico,
  estatísticas); migração desloca os rivais para a faixa do jogador
  (sem choque retroativo); saneamento limita dimensões/estatísticas e
  remove campanha desconhecida.
- **Verificação**: `tests/competition.test.js` (11 testes: rivais
  distintos, início protegido, participação sobe com melhorias + tetos,
  evolução justa na faixa, campanha cobra uma vez/cooldown, marcas sem
  bloqueio, ranking, evento resgate único, offline proporcional, save
  v23/migração/saneamento, ritmo inicial na simulação de sessão) +
  `scripts/verify-etapa24.mjs` (headless desktop/mobile: abas, campanha e
  prêmio pela interface, persistência, zero console; capturas
  `screenshots/etapa24-*.png`).


### Etapa 25 — Clientes VIP, personalidades e visitantes especiais

- **Dados/sistema**: `src/data/specialVisitorsConfig.js` (6 categorias,
  8 personalidades, 18 pessoas nomeadas com look fixo, 5 níveis de
  fidelidade, 6 benefícios, 8 eventos, 7 dimensões de avaliação, tetos:
  fluxo +6%, temporário +3,5%, ticket +4,5%, popularidade +4/−1,
  6 simultâneos) e `src/systems/specialVisitors.js` (desbloqueio por
  nível/reputação/lojas/atrações, escolha de loja por
  personalidade/preferência/estoque/preço/prestígio, visita com permanência
  por categoria, gasto atribuído limitado a 30% das vendas reais do
  subpasso e ao teto da visita — nenhum dinheiro novo é criado,
  satisfação das condições reais, fidelidade, avaliações com ponto fraco
  e rota, oportunidades máx. 4 abertas/resgate único, eventos com
  cooldown/XP/convidado da categoria).
- **Integrações**: parcela `especiais` na conta aberta
  (`customerFlowReport`, partes somam o total); `storeSpecialFactor` no
  multiplicador de vendas (afinidade premium/fiel com teto menos desconto
  real do programa); custo do programa em `totals.relationshipCostPerMin`
  → despesas/líquido uma vez; `processSpecialVisitors` em cada subpasso
  de `accrueEconomy` com as vendas reais por loja e na coleta offline
  (minutos contados × eficiência, teto 720, sem gasto atribuído);
  popularidade parte `specialVisitors` (teto +4/−1); finanças categoria
  `relacionamento`, livro-caixa `totalRelationshipCosts`; missões
  métricas `specialVisits`, `loyalCustomers`, `positiveReviews`,
  `specialEvents`, `opportunitiesClaimed`, 6 conquistas (117) + diária
  `clientes-facil`; descoberta `sistema:clientes` no objetivo guiado.
- **Cena/performance**: `createSpecialVisitorVariant` em
  `lowpolyModels.js` (13 modelos com silhueta/acessório próprios, mesma
  identidade low-poly, LOD distante fundido); pool com teto de 6 em
  `visitors.js` com anel da categoria, poses por categoria (foto/conversa,
  fila, passeio), pose congelada no LOD distante e **troca 1:1 com
  visitantes comuns** — draw calls medidos nas mesmas vistas da Etapa 23
  no `verify-etapa25` (entrada/visão geral relatados na entrega).
- **Painel**: `src/ui/specialVisitorsPanel.js` (5 abas) via botão
  **Clientes**, atualização por assinatura estrutural sem desanexar
  botões; ações benefício/evento/resgate/atalho pelo `main.js`.
- **Save v24**: `state.specialVisitors` (pessoas/visitas/fidelidade/
  satisfação/gasto, programa, evento/cooldowns, avaliações,
  oportunidades, histórico, boosts, estatísticas) +
  `economy.totalRelationshipCosts`; migração sem histórico inventado;
  saneamento limita valores e remove benefício/oportunidade desconhecidos.
- **Verificação**: `tests/specialVisitors.test.js` (14 testes: categorias/
  personalidades/modelos, início protegido, VIP escolhe loja compatível e
  compra do estoque real sem duplicar dinheiro, programa cobra uma
  vez/operação por minuto, influenciador avalia e visibilidade com teto,
  fidelidade sobe de nível, evento custo/XP/cooldown, avaliação real com
  atalho, oportunidade resgate único, tetos, save v24/migração/saneamento,
  offline sem duplicar, teto de 6 simultâneos, ritmo inicial) +
  `scripts/verify-etapa25.mjs` (headless desktop/mobile: abas,
  benefício/evento/resgate pela interface, especiais no mapa,
  persistência, draw calls, zero console; capturas
  `screenshots/etapa25-*.png`).

### Etapa 26 — Calendário sazonal, datas comemorativas e grandes eventos

- **Dados/sistema**: `src/data/seasonalConfig.js` (calendário interno:
  1 dia = 5 min de jogo, mês 30 dias, ano 360 dias/1.800 min, nascimento
  em 15 nov ano 1; 25 datas com janela/tema/categorias/produto/atividade/
  cosmético; 5 níveis de qualidade com custo/capacidade/operação/
  exigências; tetos fluxo +12%, vendas 1,18, popularidade +5) e
  `src/systems/seasonal.js` (data/janelas/edições, organizar com kit
  inicial de produto temático e objetivo escalado por fluxo×duração×
  nível, atividade, campanha via `startCampaign('campanha-sazonal')`,
  recompensa uma vez com cosmético permanente, finalizar edição uma vez
  preservando pendente, `processSeasonal` só com tempo de jogo
  processado, relatório e saneamento).
- **Integrações**: parcela `sazonal` na conta aberta
  (`customerFlowReport`, partes somam o total; sem organizar = 0);
  `seasonalSalesFactor` dentro do `Math.min(combinedTemporarySalesCap)`
  existente; custo operacional central `totals.seasonalCostPerMin` →
  despesas/líquido uma vez; produto temático via `storeProducts` em
  `inventory.js` (cesta, pedido, reposição automática, preço, relatório,
  alertas, saneamento de linhas/pedidos sazonais; consumo devolve
  `thematicUnits`); `processSeasonal` em cada subpasso de
  `accrueEconomy` com visitantes/receita/unidades reais e na coleta
  offline (minutos contados × eficiência, teto 720); popularidade parte
  `seasonal` (teto +5); finanças categoria `sazonal`, livro-caixa
  `totalSeasonalCosts`/`totalSeasonalRewards`; campanha
  `campanha-sazonal` no catálogo de marketing (13 campanhas); missões
  métricas `seasonalEvents`, `seasonalActivities`, `thematicUnits`,
  `seasonalCosmetics`, `anniversaries`, 6 conquistas (123) + diária
  `eventos-facil` (só com comemoração organizada); descoberta
  `sistema:eventos` no objetivo guiado; especiais/influenciadores e
  concorrência seguem nos sistemas existentes e tetos combinados.
- **Cena/performance**: `src/scene/seasonalLayer.js` (temas modelados
  por data ao redor da fonte/entrada/arco, cosmético equipado permanente,
  reconstrução só por assinatura tema/nível/cosmético/qualidade,
  `mergeStaticGroup` por material, partículas `THREE.Points` com teto
  220/140/70, fogueira animada fora da fusão) e acessórios sazonais em
  `visitors.js` (`setSeasonalTheme`, parte dos visitantes + crianças das
  famílias, sem agente novo); draw calls medidos nas mesmas vistas com
  Natal ativo no `verify-etapa26`.
- **Painel**: `src/ui/seasonalPanel.js` (Calendário/Evento/Decoração/
  Resultados) via botão **Eventos** (11ª ação; celular em duas fileiras
  de 6), atualização por assinatura estrutural sem desanexar botões;
  ações organizar/atividade/campanha/resgate/cosmético pelo `main.js`.
- **Save v25**: `state.seasonal` (calendário, organizada, atividade,
  edições/progresso, recompensas pendentes, cosméticos/equipado,
  histórico, estatísticas) + totais sazonais do livro-caixa; migração de
  save anterior nasce em 15 nov ano 1 sem custo/recompensa retroativa;
  saneamento valida eventos/cosméticos/edições e deduplica pendentes.
- **Verificação**: `tests/seasonal.test.js` (calendário anual/ano
  jogável, nascimento sem choque, organizar/decoração/fluxo com teto,
  níveis/exigências, produto temático do estoque real, atividade +
  campanha no marketing, objetivo/recompensa/encerramento/cosmético
  preservado, pendente pós-save, repetição no ano seguinte, temas
  Natal/Halloween/Junina, aniversário, offline com teto, migração/
  saneamento, tetos combinados, ritmo inicial) +
  `scripts/verify-etapa26.mjs` (headless desktop/mobile: Central de
  Eventos, organizar Natal/atividade/campanha/recompensa pela interface,
  Natal e Halloween no mapa, persistência v25, draw calls com evento
  ativo, zero console; capturas `screenshots/etapa26-*.png`).
