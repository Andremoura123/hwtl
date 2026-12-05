# Populacao nativa, missoes desativadas e lojas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ligar a populacao nativa, esconder missoes e substituir quatro vendedores nativos por NPCs proprios com lojas editaveis.

**Architecture:** A populacao e os icones de mapa ficam no cliente do `hcrp-hud`; a pagina de missoes e bloqueada no `hcrp-escmenu`; os vendedores, a captura de posicoes, a validacao de compra e os efeitos ficam no `hcrp-economy` (servidor + cliente + UI). As posicoes capturadas sao gravadas em `data/hcrp-economy/vendor-positions.json`, fora de `resources/`.

**Tech Stack:** JavaScript (ArcaneMP server/client APIs), Web View HTML/CSS/JS, JSON, TypeScript `checkJs`.

**Spec:** `docs/superpowers/specs/2026-12-05-eldoria-populacao-lojas-design.md`

## Global Constraints

- Responder e comentar em portugues.
- Nao reiniciar o servidor; aplicar com `ensure`.
- Nao editar lojas nativas; apenas substituir os quatro vendedores pedidos.
- Catalogo e precos sempre validados no servidor.
- Itens novos usam IDs `[a-z0-9_]` e nomes em portugues.
- `npm run check` precisa passar.
- Preservar `hcrp-core/config.json` no sync.
- Posicoes de runtime ficam em `C:\ArcaneMPServer\data\hcrp-economy\`, nao em `resources/`.

## Review Focus

- Jogador compra item de outra loja forjando `vendorId`/`itemId`: o servidor deve recusar.
- Jogador tenta comprar melhoria II sem a I: o servidor deve recusar.
- Estilo de varinha inexistente ou lista vazia: compra recusada/estornada, sem perder galeoes.
- Vendedor nativo sem posicao capturada: nao deve ser excluido nem ficar sem substituto.
- Icones/categorias de mapa desconhecidas: nao podem esconder lojas nem fast travel.

---

### Task 1: Catalogo e definicoes dos vendedores

**Files:**
- Modify: `resources/hcrp-economy/catalog.json`
- Create: `resources/hcrp-economy/vendors.json`

**Interfaces:**
- Produces: itens com `shops`, `effect`, `potionEffect`, `potionSeconds`, `wandStyle`, `broomTier`, `requires`; vendedores com `id`, `characterId`, `fallbackCharacterId`, `nativeNames`, `shop`, `label`, `shopName`, `subtitle`, `description`, `prompt`, `yaw`, `areaId`.

- [ ] Adicionar `shops` aos 20 itens existentes (pocoes, comidas/bebidas, gerais).
- [ ] Adicionar 6 varinhas (`varinha_*`), 3 melhorias de vassoura (`vassoura_melhoria_*`) e 6 pocoes novas.
- [ ] Criar `vendors.json` com os quatro vendedores e fallbacks.
- [ ] Validar JSON com `node -e "JSON.parse(...)"`.

### Task 2: Servidor — carga, spawn e captura de posicoes

**Files:**
- Modify: `resources/hcrp-economy/server/main.js`

**Interfaces:**
- Produces: `loadVendors()`, `loadVendorPositions()`, `saveVendorPositions()`, `spawnVendor(vendor)`, `spawnAllVendors()`, `sendVendors(player)`, `requestVendorPositions(player)`, `handleVendorPositions(player, payload)`, `getVendor(id)`, `vendorDistance(player, vendorId)`.

- [ ] Ler `vendors.json` e `data/hcrp-economy/vendor-positions.json` no `resourceStart`.
- [ ] Spawnar com `Character.create("vendor:" + id, characterId, opts)` e fallback T3; aplicar `setVirtualWorld(0, areaId)`.
- [ ] Emitir `hcrp-economy:vendors` com `{ vendors, excludeNames }`.
- [ ] Pedir captura ao cliente quando faltar posicao; aceitar `hcrp-economy:vendorPositions`.
- [ ] Destruir personagens no `resourceStop` e limpar timers.
- [ ] Comandos admin `/vendedor listar|colher|posicionar|girar|recarregar|abrir`.

### Task 3: Servidor — lojas, compras e efeitos

**Files:**
- Modify: `resources/hcrp-economy/server/main.js`

**Interfaces:**
- Produces: `shopPayload(player, shop, vendor)`, `buyItem(player, item, quantity, shop)`, `applyWandStyle(player, item, refundOnError)`, `applyBroomTier(player, item)`, `applyPotionEffect(player, item)`, `canAcquire(player, item)`.

- [ ] Filtrar itens por `shops` no `shopPayload`; incluir `vendorId`, `shopName`, `subtitle`, `description`.
- [ ] Validar `vendorId` e distancia (ate 500 cm) no `hcrp-economy:buy`.
- [ ] Validar `requires`, `maxOwned`, tier de vassoura e estilo de varinha.
- [ ] Aplicar varinha via `player.wand.setStyle` com estorno no callback de erro.
- [ ] Aplicar vassoura via `player.setBroomUpgradeTier`.
- [ ] Consumir pocoes via `player.effects.apply`; se recusar, nao consumir.
- [ ] Manter `/loja` e `/comprar` como loja geral.

### Task 4: Cliente — interacao com vendedores e exclusao dos nativos

**Files:**
- Modify: `resources/hcrp-economy/client/main.js`

**Interfaces:**
- Produces: `applyVendorExclusions(names)`, `harvestVendorPositions(names)`, `updateNearbyVendor()`, `interactNearbyVendor()`.

- [ ] Receber `hcrp-economy:vendors` e guardar a lista.
- [ ] A cada 250 ms achar o vendedor mais proximo (350 cm) e mostrar `Hud.showPromptOn("character", entityId, "F", prompt, 120)`.
- [ ] `Key.bind("f", "down", ...)` envia `hcrp-economy:vendorInteract`.
- [ ] Capturar posicoes via `World.scheduledEntities()` quando solicitado.
- [ ] Aplicar `World.setPopulationExclusions({ names: [...] })`; limpar no stop.
- [ ] Enviar `vendorId` junto da compra da UI.
- [ ] Limpar prompt, timer, view e bindings no `resourceStop`.

### Task 5: UI — titulo dinamico, requisitos e efeitos

**Files:**
- Modify: `resources/hcrp-economy/ui/index.html`
- Modify: `resources/hcrp-economy/ui/app.js`

- [ ] Atualizar `#shop-title`, `.eyebrow` e `.lede` com os dados do vendedor.
- [ ] Exibir `Requer: <nome>` quando `requiresName` existir.
- [ ] Exibir selo curto de efeito (`Cura`, `Varinha`, `Vassoura`, `Poção`).
- [ ] Enviar `vendorId` no payload de compra.

### Task 6: Populacao nativa e missoes

**Files:**
- Modify: `resources/hcrp-hud/client/world.js`
- Modify: `resources/hcrp-escmenu/client/main.js`

- [ ] Ligar `World.setAmbientPopulation(true)` e densidade 1 quando o mundo estiver pronto; reaplicar se cair.
- [ ] Esconder categorias/icones de mapa com `quest|mission|objective|task`.
- [ ] Bloquear `Game.setMenuPageEnabled("quests", false)` e liberar no stop.
- [ ] Restaurar populacao no `resourceStop` do HUD.

### Task 7: Verificacao e deploy

- [ ] `npm run check`.
- [ ] `powershell -NoProfile -ExecutionPolicy Bypass -File tools/sync-server.ps1`.
- [ ] `ensure hcrp-economy`, `ensure hcrp-hud`, `ensure hcrp-escmenu`.
- [ ] Conferir no log: catalogo, vendedores spawnados, exclusoes, erros.
- [ ] Teste em jogo: populacao, missoes, quatro vendedores, compras, efeitos, precos.
