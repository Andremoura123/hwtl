# Design da HUD Principal — ELDORIA RP

**Data:** 2026-12-05  
**Escopo:** Novo resource `hcrp-hud` + extensões reais de Fome/Sede, Data RP, contagem de estudantes e sincronização de atalhos em `hcrp-core`, `hcrp-economy` e `hcrp-escmenu`.

---

## 1. Objetivo e Por Quê

Substituir a poluição visual da HUD padrão do Hogwarts Legacy por uma HUD permanente, discreta e imersiva para o servidor **ELDORIA RP**, reproduzindo com máxima fidelidade a composição, proporções, cores, tipografia serifada e distribuição nos cantos da imagem de referência (`Obliviate` substituído por **ELDORIA**).

Todos os elementos exibidos devem refletir dados reais do servidor e do cliente ArcaneMP — sem valores fictícios ou estáticos.

---

## 2. Abordagens Consideradas

### Abordagem A — Resource dedicado `hcrp-hud` + Minimapa nativo preservado *(Escolhida)*
- **Como funciona:** Um resource independente `resources/hcrp-hud/` cria uma Web View transparente em tela cheia (`focus: false`, `zIndex: 40`) para desenhar os quatro blocos periféricos e o título central superior, enquanto o **minimapa circular nativo** do Hogwarts Legacy permanece visível no canto inferior esquerdo e os demais grupos redundantes da HUD nativa são ocultados via `Hud.hideGroup(...)`.
- **Trade-offs:**
  - *Prós:* Fidelidade exata ao minimapa circular da referência (incluindo andares internos de Hogwarts, paredes/corredores em bege acinzentado, seta roxa, marcadores cardeais N/S/L/O e rotação nativa em tempo real), zero custo extra de GPU e separação limpa dos demais resources.
  - *Contras:* A renderização interna do círculo do minimapa depende dos grupos nativos expostos por `Hud.groups()`. (Como proteção contra nomes de grupo desconhecidos, o código inspeciona `Hud.groups()` em runtime e preserva qualquer grupo de minimapa).

### Abordagem B — HUD 100% em Web View com `MapCapture` *(Descartada)*
- **Como funciona:** Ocultar também o minimapa nativo e capturar imagens aéreas periódicas via `MapCapture.capture(...)`.
- **Por que descartada:** Dentro do castelo de Hogwarts o `MapCapture` captura de cima (mostrando telhados em vez da planta limpa dos corredores por andar), gera latência e custo de GPU contínuo, e se distancia da imagem de referência.

---

## 3. Arquitetura e Integração com o Servidor

### 3.1. `hcrp-core` (`resources/hcrp-core/`)
Extensões mínimas para persistência de necessidades e configuração do mundo RP:
- **`PlayerProfile` (em `data/hogwarts-rp/players.json`):**
  - `hunger: number` (`0..100`, padrão inicial `100`).
  - `thirst: number` (`0..100`, padrão inicial `100`).
  - Migração automática segura em `ensureProfile(player)` para perfis já existentes sem esses campos.
- **`config.json`:**
  - `rpDate`: `{ day: 11, month: 2, year: 1920 }` (aplicado no `resourceStart` via `World.setDate(day, month, year)`).
  - `needs`: `{ tickIntervalMs: 60000, hungerDecay: 1, thirstDecay: 2 }` (decaimento leve configurável; não reduz necessidades enquanto o jogador estiver morto).
- **Comportamento ao atingir `0` e ao morrer/reviver *(decisão do projeto)*:**
  - Ao atingir `0`, Fome e Sede permanecem em `0` com destaque visual crítico (vermelho) e aviso discreto no chat uma vez ao entrar em estado crítico, **sem** aplicar dano automático nem matar o jogador (evita interferir em duelos/cenas RP).
  - Quando o jogador morre e revive/respawna (`playerSpawn` após morte ou comando `/vida` em si/outro), necessidades abaixo de `50` são restauradas para pelo menos `50` (mantendo quem já estava acima de `50`).
- **Novos métodos no export `store`:**
  - `getRegisteredCount(): number` — retorna `Object.keys(data.players).length` (total real de estudantes cadastrados).
  - `getNeeds(player): { hunger: number, thirst: number }`
  - `setHunger(player, value): number` / `addHunger(player, delta): number`
  - `setThirst(player, value): number` / `addThirst(player, delta): number`
- **Notificações reativas internas:** sempre que casa, galeões, fome ou sede de um jogador mudarem no `store`, emitir evento interno `Events.emit("hcrp-core:profileChanged", player)` para que a HUD atualize imediatamente sem polling no servidor.

### 3.2. `hcrp-economy` (`resources/hcrp-economy/`)
Integração real entre itens consumíveis e Fome/Sede:
- **`catalog.json`:** adicionar campos opcionais `hungerRestore` e `thirstRestore` (numéricos, `0..100`) aos itens consumíveis de comida/bebida existentes (ex.: `cerveja_amanteigada` restaura sede, `doce_abelha` restaura fome) e incluir pelo menos um item básico de comida e água/bebida se útil, mantendo compatibilidade total com `heal`, `message` e `none`.
- **`useItem(player, item)`:** quando `hungerRestore > 0` ou `thirstRestore > 0`, chamar `core.addHunger` / `core.addThirst` no servidor e informar a restauração na mensagem de feedback. Se a quantidade do item chegar a `0` (via `/usar` ou menu ESC), limpar o item dos atalhos salvos via `escmenu` (se carregado) e sincronizar a HUD.

### 3.3. `hcrp-escmenu` (`resources/hcrp-escmenu/`)
Sincronização dos atalhos rápidos e abertura via tecla `HOME`:
- **Atalhos rápidos (`F1` e `F2` na HUD — apenas exibição *(decisão do projeto)*):**
  - Exportar `getShortcuts(player)` e `clearItemFromShortcuts(player, itemId)` (via `Exports.register("escmenu", ...)` e `"exports": ["escmenu"]` no `package.json`), e emitir evento interno `Events.emit("hcrp-escmenu:shortcutsChanged", player, shortcuts)` quando um atalho (`F1–F4`) for vinculado, limpo ou esgotado.
  - Na HUD em jogo, os dois losangos **exibem** os itens vinculados aos slots `F1` e `F2` (atualizados em tempo real quando o jogador equipa/consome itens), **sem** capturar as teclas `F1`/`F2` durante o gameplay para não conflitar com a troca nativa de conjuntos de magia do Hogwarts Legacy (`Spells`). O consumo continua acontecendo pelo menu ESC (`F1–F4` dentro do inventário) ou `/usar`.
- **Tecla `HOME`:** no `hcrp-escmenu/client/main.js`, registrar `Events.on("hcrp-escmenu:toggle", toggleMenu)` para que o `hcrp-hud` possa abrir/fechar o Menu Principal quando o jogador pressionar `Home`.
- **Compatibilidade com modais:** emitir evento local `Events.emit("hcrp-escmenu:visibility", isOpen)` ao abrir/fechar o menu ESC para que a HUD permanente possa ocultar-se suavemente enquanto telas cheias estiverem abertas (evitando sobreposição visual).

### 3.4. Novo resource `hcrp-hud` (`resources/hcrp-hud/`)
Manifesto `package.json`:
- `resourceDependencies`: `["hcrp-core", "hcrp-economy", "hcrp-escmenu"]`
- `serverScripts`: `["server/main.js"]`
- `clientScripts`: `["client/main.js"]`
- `files`: `["ui/**"]`

#### Servidor (`server/main.js`)
- **Snapshot inicial e deltas orientados a eventos:**
  - Quando o cliente sinaliza `hcrp-hud:ready` (ou entra no `worldReady`), envia estado completo:
    - Jogador: `name`, `house`, `galleons`, `hunger`, `thirst`, `shortcuts` (2 primeiros slots `F1`/`F2` resolvidos com `itemId`, `name`, `iconKey`, `quantity`).
    - Mundo: `hour`, `minute`, `day`, `month`, `year` (lidos de `World`), `onlineCount` (`World.getPlayerCount()`), `registeredCount` (`core.getRegisteredCount()`).
    - Voz: `voiceRanges` por tier (`Voice.getTierRange(0)`, `Voice.getTierRange(1)`, `Voice.getTierRange(2)`), além do `Voice.getPlayerRange(player)` quando alterado.
  - Escuta `hcrp-core:profileChanged`, `hcrp-escmenu:shortcutsChanged`, `playerConnect`, `playerDisconnect`, `playerVoiceTierChange` para enviar atualizações pontuais somente aos clientes necessários.
  - Sincronização leve do relógio/data RP: verifica mudança de minuto/data em intervalo moderado (ex.: `2000 ms`) e só faz broadcast aos clientes quando `hour`, `minute`, `day`, `month` ou `year` realmente mudam (e envia imediatamente quando `/hora` ou `World.setTime` é detectado na checagem).
- **Loop de decaimento de Fome e Sede:**
  - Um único `setInterval` no servidor (configurado por `core.getConfig().needs.tickIntervalMs`, padrão `60000 ms`) reduz `hunger` e `thirst` de jogadores conectados e vivos. Quando um valor muda, dispara `hcrp-core:profileChanged`.

#### Cliente (`client/main.js`)
- **Web View permanente:**
  - `Web.createView("fw://resources/hcrp-hud/ui/index.html", { focus: false, zIndex: 40, visible: true })`.
  - Nunca chama `Game.lockControls(true)` — o mouse e teclado permanecem 100% livres no jogo.
- **Preservação do Minimapa nativo e ocultação dos grupos redundantes *(decisão do projeto)*:**
  - Ao carregar o mundo, lê `Hud.groups()` e chama `Hud.hideGroup(group)` em todos os grupos redundantes da HUD padrão — incluindo barra de vida/medidores, XP, bússola/topo, barra de magias e roda de ferramentas no canto inferior direito — exatamente como na imagem de referência (onde o canto inferior direito exibe apenas Voz + `HOME`). Preserva explicitamente o grupo do **Minimapa** (qualquer grupo com `minimap`/`map` conforme catálogo de `Hud.groups()`, além de manter intactos prompts/notificações do ArcaneMP se separados). No `resourceStop`, chama `Hud.showGroup(group)` em todos os grupos ocultados.
- **Coleta local leve (sem polling pesado):**
  - Loop único de `200 ms` (e listeners imediatos em `voiceStart` / `voiceStop`) compara valores anteriores antes de chamar `Web.emit`:
    - **Nível e XP:** `Progression.getLevel()`, `Progression.getPoints()`, `Progression.getLevelBounds(level)` -> porcentagem `0..100` calculada no intervalo do nível atual.
    - **3º Indicador — Vida:** `LocalPlayer.stateInfo.getHealth()` e `getMaxHealth()`, normalizado de `0` a `100` (ou inteiro proporcional, exibindo `0..100`).
    - **4º Indicador — Defesa:** `LocalPlayer.gameplayStat("DefenseStat")` arredondado para inteiro (valor real de defesa do personagem equipado; `0` se ainda indisponível).
    - **Voz:** `Voice.isEnabled()`, `Voice.hasMicrophone()`, `Voice.isTalking()`, `Voice.getInputLevel()` (`0..1`), `Voice.getTier()` (`0 = SUSSURRANDO`, `1 = NORMAL`, `2 = BERRANDO`), `Voice.getRange()`. Enquanto `isTalking()` for `true`, amostra `getInputLevel()` a cada `100 ms` apenas para animar as barrinhas de atividade; fora de fala não envia atualizações contínuas.
- **Tecla `HOME`:**
  - `Key.bind("home", "down", () => Events.emit("hcrp-escmenu:toggle"))` (removida no `resourceStop`).
- **Ocultação em menus:**
  - Escuta `hcrp-escmenu:visibility` (e pausa/loja se desejado) para esconder/mostrar a view da HUD com `Web.hideView` / `Web.showView`.

---

## 4. Layout e Identidade Visual (`ui/index.html`, `ui/style.css`, `ui/app.js`)

Reprodução fiel da imagem de referência em 1920×1080 com escalonamento proporcional por viewport (`clamp` / unidades relativas), mantendo todos os blocos junto às extremidades e o centro da tela totalmente livre:

1. **Identidade Visual (fiel à imagem de referência):**
   - Paleta: dourado envelhecido (`#c8a96a`, `#e6cd93`, `#8c7243`), fundo preto/grafite/marrom-escuro semitransparente apenas no painel superior esquerdo (`rgba(12, 14, 18, 0.72)`), borda fina (`1px`) dourada com ornamentos discretos nos cantos, brilho dourado suave (`text-shadow` / `box-shadow` sutil) e tipografia serifada medieval (`"Palatino Linotype", "Book Antiqua", Georgia, "Times New Roman", serif`).
   - Os blocos do **Centro Superior**, **Superior Direito** e **Inferior Direito** ficam **flutuantes diretamente sobre a tela** (sem cartão ou caixa escura atrás, usando `text-shadow` escuro suave para leitura nítida, exatamente como na referência).
2. **Canto Superior Esquerdo — Identificação do Jogador:**
   - Painel horizontal compacto com moldura fina ornamentada.
   - **Brasão da casa** à esquerda, detalhado em SVG com as cores/emblemas de `Gryffindor`, `Slytherin`, `Ravenclaw`, `Hufflepuff` (ou brasão neutro de Eldoria/Hogwarts se `house === null`), levemente sobreposto à borda esquerda do painel como na referência.
   - **Nome do personagem** em destaque dourado serifado e **`NÍVEL X`** logo abaixo.
   - **Barra horizontal de XP** fina com preenchimento dourado animado suavemente (`transition: width 0.35s ease`) e **porcentagem (`X%`)** ao lado.
   - **Galeões:** ícone pequeno de moeda dourada + saldo formatado (`1.541`).
   - **Dois atalhos rápidos em losango** (`transform: rotate(45deg)` com ícone reto dentro) à direita dos galeões: exibem apenas o ícone limpo dos 2 primeiros atalhos (`F1` e `F2`) configurados no `hcrp-escmenu` (sem textos `F1`/`F2` nem badges numéricos sobre o losango, mantendo o visual idêntico à referência; quando vazio, exibe losango escuro discreto).
3. **Centro Superior — Identidade do Servidor:**
   - Logotipo **`ELDORIA`** centralizado no topo, letras grandes serifadas ornamentadas, dourado envelhecido com gradiente/brilho dourado discreto.
4. **Canto Superior Direito — Mundo e Necessidades:**
   - **Relógio 24h** grande em dourado (`23:31`).
   - **Data RP** logo abaixo, alinhada à direita, letras pequenas serifadas em dourado suave (`✦ 11 DE FEVEREIRO DE 1920`).
   - **População do castelo** abaixo da data (`• HÁ X DE Y ESTUDANTES NO CASTELO`) com ponto indicador verde/dourado e valores dinâmicos.
   - **Linha horizontal com 4 indicadores compactos** (ícone pequeno detalhado + valor numérico legível):
     1. **Fome** (`0–100`): ícone de alimento/chama em tom quente suave normal; destaque **amarelo** quando `<= 35`; destaque **vermelho** pulsante suave quando `<= 15`.
     2. **Sede** (`0–100`): ícone de cálice/gota em tom âmbar/dourado suave normal; destaque **amarelo** quando `<= 35`; destaque **vermelho** quando `<= 15`.
     3. **Vida** (`0–100`): ícone de escudo prateado/dourado suave.
     4. **Defesa** (valor inteiro real): ícone de frasco/proteção em ciano/turquesa suave.
5. **Canto Inferior Esquerdo — Minimapa:**
   - Área livre para o **minimapa circular nativo** do Hogwarts Legacy (sem painéis sobrepostos).
6. **Canto Inferior Direito — Comunicação por Voz e `HOME`:**
   - Ícone de microfone dourado (muda estado visual se mutado/sem microfone/falando).
   - 3 pequenas barras verticais animadas suavemente conforme `getInputLevel()` durante a fala.
   - Modo de voz (`SUSSURRANDO`, `NORMAL`, `BERRANDO`) · distância (`3 M`, `15 M`, `25 M`, etc.).
   - Pequeno botão retangular com borda dourada fina e texto **`HOME`** centralizado.

---

## 5. O Que Fica a Cargo da Implementação e Verificação

- **Detalhe deixado ao implementador:** inspecionar o catálogo de grupos retornado por `Hud.groups()` em runtime (e proteger com `try/catch` caso algum nome varie entre versões do jogo), garantindo que o minimapa nativo nunca seja ocultado.
- **Verificação técnica obrigatória:** `npm run check` (`check:server`, `check:client`, `check:ui`) sem erros e testes em Node simulando `hcrp-core` (fome/sede, `rpDate`, `getRegisteredCount`), `hcrp-economy` (consumo restaurando fome/sede) e `hcrp-hud`.
- **Verificação visual obrigatória:** renderizar `resources/hcrp-hud/ui/index.html` em viewport `1920x1080` com dados realistas injetados via ponte de teste em navegador headless, capturar screenshot e conferir os 10 pontos obrigatórios comparando com a imagem de referência (`media_1796483759920_9bdc7c23.jpg`):
  1. Painel do jogador no canto superior esquerdo (brasão, nome, nível, barra XP + %, moeda + galeões, 2 losangos).
  2. Logotipo **ELDORIA** centralizado no topo em fonte serifada dourada ornamentada.
  3. Relógio 24h em destaque dourado no canto superior direito.
  4. Data RP posicionada logo abaixo do relógio (`✦ 11 DE FEVEREIRO DE 1920`).
  5. População do castelo visível abaixo da data (`• HÁ X DE Y ESTUDANTES NO CASTELO`).
  6. Quatro indicadores alinhados horizontalmente abaixo da população.
  7. Os dois primeiros representam **Fome** e **Sede** (e os dois seguintes **Vida** e **Defesa**).
  8. Espaço do minimapa preservado no canto inferior esquerdo (para o minimapa circular nativo).
  9. Comunicação por voz + botão `HOME` no canto inferior direito (flutuante, sem caixa pesada).
  10. Proporções, espaçamentos, transparências e ausência de elementos no centro da tela fiéis à imagem de referência.

