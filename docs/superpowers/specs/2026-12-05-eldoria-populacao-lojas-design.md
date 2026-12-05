# Populacao nativa, missoes desativadas e lojas com vendedores proprios

**Data:** 2026-12-05
**Status:** aprovado pelo pedido do usuario ("pode fazer")
**Recursos afetados:** `hcrp-hud`, `hcrp-escmenu`, `hcrp-economy`

## Objetivo

Deixar Hogwarts e Hogsmeade vivos com a populacao nativa do jogo, manter o
conteudo de missoes fora de alcance e substituir os vendedores das lojas
pedidas por NPCs proprios que abrem a loja `hcrp-economy`, com catalogo,
itens e precos editaveis.

## Escopo desta entrega

1. **Populacao nativa ligada** no cliente: alunos, adultos, funcionarios,
   fantasmas, townsfolk, prefeitos e professores que o jogo ja agenda.
   Densidade cheia (1.0) em todas as areas.
2. **Missoes desativadas**: pagina `quests` do Field Guide bloqueada e
   icones de missao/objetivo escondidos do mapa e do minimapa. Os gatilhos
   internos de historia do jogo nao tem API para desligar; a interface sai
   do alcance.
3. **Quatro vendedores proprios**:
   - Varinhas: `GerboldOllivander` (Ollivanders)
   - Vassouras: `AlbieWeekes` (Spintwitches)
   - Pocoes: `PercivalPippin` (J. Pippin's Potions)
   - Comidas e bebidas: `Penny` (Three Broomsticks), com fallback para
     `Arn` e `MarianneMoffett`
4. **Lojas editaveis**: o catalogo `catalog.json` define itens, precos,
   categorias, efeitos e em quais lojas cada item aparece.
5. **Varinhas e vassouras funcionais**: varinhas trocam o estilo nativo da
   varinha do jogador; vassouras vendem as melhorias nativas de voo
   (Tier 1 a 3).
6. **Pocoes funcionais**: cura e efeitos temporarios nativos quando a API
   aceitar o nome do efeito; caso contrario o item nao e consumido.

## Fora do escopo

- Editar estoque/preco das lojas nativas do jogo: a API do ArcaneMP nao
  expoe isso.
- Substituir **todos** os 24 vendedores nativos de Hogsmeade. Apenas os
  quatro vendedores acima sao removidos; os demais continuam para nao
  esvaziar a vila. O `vendors.json` permite adicionar mais depois.
- Spawn automatico de feras/criaturas pelo mundo. O painel `hcrp-admin`
  continua spawnando feras e criaturas manualmente. Uma fase futura pode
  adicionar uma lista de spawns ambientais.

## Arquitetura

### Populacao e missoes (`hcrp-hud`)

`client/world.js` ja roda uma manutencaoperiodica do mundo. Ele passa a:

- chamar `World.setAmbientPopulation(true)` quando `World.isReady()`;
- chamar `World.setPopulationDensity(1)`;
- reaplicar depois de cada recarga de mundo;
- esconder categorias de icones de mapa que casem com
  `quest|mission|objective|task` via `MapIcons.setHidden(category, true)`;
- registrar no log as categorias encontradas para diagnostico.

`hcrp-escmenu/client/main.js` ja segura o menu nativo fechado. Ele passa a
chamar tambem `Game.setMenuPageEnabled("quests", false)` e a liberar no
`resourceStop`.

### Vendedores (`hcrp-economy`)

**Servidor (`server/main.js`)**

- Le `vendors.json` (definicoes estaveis) e
  `data/hcrp-economy/vendor-positions.json` (posicoes capturadas em jogo).
- Spawna cada vendedor com `Character.create(chave, characterId, opts)` na
  posicao salva. Se o `characterId` nao for aceito, usa um look T3 de
  fallback. Aplica `setVirtualWorld(0, areaId)` quando necessario.
- Emite para cada jogador a lista de vendedores com `entityId`, posicao,
  nome da loja e lista de nomes nativos a excluir.
- Pede ao cliente uma captura de posicoes quando faltar alguma. O cliente
  le `World.scheduledEntities()` e devolve nome + posicao dos vendedores
  nativos que estiverem spawnados.
- Valida a interacao a distancia (ate 500 cm) e abre a loja do vendedor.
- Filtra o catalogo pela loja do vendedor e valida a compra no servidor.
- Aplica efeitos de varinha/vassoura/pocao e valida `requires`/tier.
- Comandos de admin `/vendedor ...` para listar, capturar, posicionar,
  girar, recarregar e testar.

**Cliente (`client/main.js`)**

- Recebe a lista de vendedores.
- A cada 250 ms procura o vendedor mais proximo dentro de 350 cm.
- Mostra `Hud.showPromptOn("character", entityId, "F", prompt, 120)`.
- Com F, envia `hcrp-economy:vendorInteract` ao servidor.
- Aplica `World.setPopulationExclusions({ names: [...] })` para remover os
  vendedores nativos substituidos.
- Ao parar o resource, limpa as exclusoes.

**UI (`ui/`)**

- Titulo, subtitulo e descricao vem do vendedor.
- Itens continuam vindo do servidor, ja filtrados.
- Mostra `Requer ...` quando o item tiver `requires`.
- Mostra o efeito (cura, varinha, vassoura, pocao) de forma curta.

### Dados

`resources/hcrp-economy/vendors.json` (novo):

```json
{
  "version": 1,
  "vendors": [
    {
      "id": "ollivander",
      "characterId": "GerboldOllivander",
      "fallbackCharacterId": "T3TownspersonMale3",
      "nativeNames": ["GerboldOllivander"],
      "shop": "wands",
      "label": "Ollivanders",
      "shopName": "Ollivanders",
      "subtitle": "Varinhas desde 382 a.C.",
      "description": "Cada varinha escolhe o bruxo.",
      "prompt": "Abrir loja de varinhas",
      "yaw": 180,
      "areaId": "Overland"
    }
  ]
}
```

`resources/hcrp-economy/catalog.json` ganha por item:

- `shops`: array de lojas (`wands`, `brooms`, `potions`, `food`).
- `effect`: `heal`, `message`, `none`, `potion`, `wand` ou `broom`.
- `potionEffect`, `potionSeconds` para pocoes.
- `wandStyle`: `auto:0`, `auto:1`, ... resolve para
  `player.wand.styles()[N]` (estilos que o cliente do jogador conhece).
- `broomTier`: 1..3.
- `requires`: id de item anterior (ex.: melhoria II exige melhoria I).

`C:\ArcaneMPServer\data\hcrp-economy\vendor-positions.json` (runtime):

```json
{
  "ollivander": {
    "x": 123,
    "y": 456,
    "z": 789,
    "yaw": 180,
    "areaId": "Overland",
    "nativeName": "GerboldOllivander",
    "capturedAt": "2026-12-05T..."
  }
}
```

O arquivo de runtime fica fora de `resources/` para o `sync-server.ps1` nao
sobrescrever as posicoes.

## Fluxo de substituicao dos vendedores

1. Servidor sobe, le posicoes salvas e spawna os vendedores que ja tem
   posicao.
2. Se falta posicao, pede captura ao primeiro jogador conectado.
3. Cliente le `World.scheduledEntities()` e devolve os vendedores nativos
   alvo que estao spawnados.
4. Servidor salva as posicoes, spawna os NPCs proprios e responde com
   `excludeNames`.
5. Cliente aplica as exclusoes; o vendedor nativo some e o nosso fica no
   lugar.
6. Se a captura falhar ou a posicao ficar ruim, o admin usa
   `/vendedor posicionar <id>` para gravar a posicao atual e
   `/vendedor girar <id> <graus>` para ajustar o yaw.

## Seguranca e validacao

- O cliente nunca define preco, saldo ou efeito; tudo e validado no
  servidor.
- Comprar por vendedor exige que o item pertenca aquela loja e que o
  jogador esteja a menos de 500 cm do NPC.
- Wands: o estilo precisa existir em `player.wand.styles()`; se o
  `setStyle` falhar, a compra e estornada.
- Brooms: nao permite comprar tier ja alcancado nem pular tier anterior.
- Pocoes: se `player.effects.apply` recusar o efeito, o item nao e
  consumido.
- Itens unicos respeitam `maxOwned = 1`.
- `/loja` e `/comprar` continuam existindo como loja geral/atalho; a
  experiencia principal passa a ser fisica. Podem ser restringidos depois.

## Riscos e mitigacoes

| Risco | Mitigacao |
|---|---|
| `Character.isAllowed` recusar um id | fallback T3 e log claro |
| Posicao capturada errada (vendedor andando ou fora do horario) | so captura `spawned`; admin reposiciona |
| Yaw inicial errado | `/vendedor girar` |
| Nome de efeito de pocao invalido | item nao e consumido e jogador recebe aviso |
| Categoria de mapa desconhecida | log lista categorias; match por texto |
| `setPopulationExclusions` apagar exclusoes de outro resource | nenhum outro resource usa hoje; documentado |

## Testes e verificacao

1. `npm run check` sem erros.
2. `tools/sync-server.ps1` e `ensure hcrp-economy`, `ensure hcrp-hud`,
   `ensure hcrp-escmenu` no servidor.
3. Em jogo:
   - alunos/adultos aparecem em Hogwarts e Hogsmeade;
   - pagina de missoes nao abre e icones de missao nao aparecem;
   - os quatro vendedores existem, com prompt F;
   - cada loja mostra apenas seus itens;
   - comprar varinha troca o estilo; comprar melhoria de vassoura sobe o
     tier; pocao cura/efeito; comida restaura fome/sede;
   - vendedores nativos substituidos sumiram e os demais continuam;
   - precos editados no `catalog.json` aparecem apos `/vendedor recarregar`
     ou `ensure`.
