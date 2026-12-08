# Hogwarts RP — servidor privado com ArcaneMP

Servidor de roleplay leve para **Hogwarts Legacy** usando **ArcaneMP**. Feito para um grupo pequeno de amigos, sem MySQL, sem Foundations e sem dependências de nuvem. Os dados ficam em JSON no próprio servidor.

> **Status:** código revisado com `npm run check` (TypeScript/JSDoc) e testes de fumaça em Node com a API do ArcaneMP simulada. O teste em jogo ainda depende de baixar o runtime oficial do ArcaneMP; ele não está incluído neste repositório.

---

## O que está pronto

- **hcrp-core** — perfis persistentes, spawn, permissões por `accountId`, galeões, itens, exports e comandos de console.
- **hcrp-houses** — Chapéu Seletor com interface, casa nativa (`player.house`), persistência e pontuação das casas.
- **hcrp-chat** — chat por proximidade, `/me`, `/do`, `/ooc`, anti-spam e limite de mensagem.
- **hcrp-commands** — `/ajuda`, `/id`, `/tp`, `/hora`, `/clima`, `/vida`, `/vassoura`, `/kick`, `/anuncio`, `/casas`, `/pontos` e aliases.
- **hcrp-economy** — carteira, pagamentos, loja em Web View, catálogo JSON, compra, inventário, uso de itens e `/dar` para admin.
- **hcrp-escmenu** — menu ESC personalizado (mural do aluno, atalhos, inventário RP, magias, Copa das Casas, pets, mapa e tickets). No inventário, qualquer item pode ser dropado (baú no chão), descartado ou enviado a um jogador a até 5 m.
- **hcrp-death** — tela de morte com chat/comandos/voz/menus travados no servidor, cronômetro de 3 min para desistir, chamado de medbruxo (gancho `exports.death.registerMedicProvider` / `reviveByMedic` para o sistema futuro), reviver por 50 galeões sem medbruxo online e baús de pertences no chão por 10 min (baú nativo do jogo com uma luz discreta; F pega tudo). Ajustes em `resources/hcrp-death/config.json`.

Tudo foi escrito contra a API real do **ArcaneMP 1.15.1** (`@hogwartsmp/types@1.15.1`). Não há chamadas inventadas.

---

## Requisitos

- Windows x64 (o runtime também existe para Linux, mas este guia é para Windows).
- Hogwarts Legacy no PC (Steam, Epic ou Game Pass experimental).
- Release do **ArcaneMP** para servidor e cliente, **da mesma versão**.
- Porta **27015 UDP e TCP** liberada no firewall/roteador, se amigos forem conectar de fora.
- Node.js 20+ apenas para desenvolvimento e `npm run check` (o servidor usa o Node embutido no ArcaneMP).

Não é necessário MySQL, MariaDB, Foundations ou Docker.

---

## Estrutura

```text
.
├── resources/
│   ├── hcrp-core/       # perfis, config, permissões, persistência
│   ├── hcrp-houses/     # Chapéu Seletor (servidor, cliente e UI)
│   ├── hcrp-chat/       # chat local e comandos de roleplay
│   ├── hcrp-commands/   # comandos gerais e administrativos
│   ├── hcrp-economy/    # loja, galeões, inventário e UI
│   └── hcrp-escmenu/    # menu ESC personalizado em Web View
├── data/                # criado em runtime; NUNCA versionar
├── server.json          # configuração local (senha, porta, segredo)
├── server.example.json  # modelo versionável
├── package.json         # ferramentas de checagem
├── tsconfig.*.json
└── README.md
```

Cada resource fica **um nível abaixo** de `resources/` e o nome da pasta deve ser igual ao `name` do `package.json`.

---

## Instalação

### 1. Baixe o ArcaneMP

Baixe a release oficial no **canal `#builds` do Discord oficial do ArcaneMP**: <https://discord.gg/C2rNGufVcF>. Não baixe de mirrors.

Se o `#builds` não aparecer, conclua a verificação/onboarding do servidor, aceite as regras e confira **Canais & Cargos**. O canal pode ficar oculto até essa etapa.

> **Não confunda:** o **Arcana RP** (`arcanarp.com`) é um servidor de roleplay separado, com launcher próprio e ainda fechado ao público. O ZIP do framework para o seu servidor privado é o do Discord oficial do **ArcaneMP**.

O ZIP vem mais ou menos assim:

```text
ArcaneMP-<versao>/
├── client/
├── server/
└── server-linux/
```

- `server/` é o servidor dedicado (`ArcaneMPServer.exe` e arquivos de runtime).
- `client/` é a cópia local do cliente; **cada jogador baixa a sua** pelo launcher oficial.
- Servidor e cliente precisam ser da **mesma release**.

### 2. Coloque o runtime junto deste projeto

Recomendado: crie uma pasta permanente, por exemplo `C:\ArcaneMPServer`, copie **todo o conteúdo de `server/`** para ela e depois copie a pasta `resources/` deste projeto para o mesmo lugar. Copie também `server.json` (ou use o seu próprio).

Também funciona copiar os arquivos do runtime para dentro desta pasta atual. O importante é que `ArcaneMPServer.exe`, `server.json`, `resources/` e `data/` fiquem no **mesmo diretório de trabalho**.

Não copie a pasta `client/` para o servidor e não distribua o ZIP oficial.

### 3. Revise o `server.json`

O arquivo já está pronto, com senha gerada e `server-token` vazio (servidor **não listado**). Antes de abrir para os amigos:

- troque `password` por uma senha sua, de até 64 caracteres ASCII e sem espaços nas pontas;
- mantenha `"server-token": ""` para o servidor **não aparecer na lista pública**;
- ajuste `maxplayers` se quiser (neste projeto está em 10);
- mantenha `package-secret` em segredo. Se trocá-lo, todos os clientes baixam os resources de novo;
- se for usar outra porta, mude `port` e libere **UDP e TCP** na nova porta.

O `server.json` está no `.gitignore` porque contém segredos. O modelo versionável é `server.example.json`.

### 4. Libere a porta

No Windows, na primeira execução o firewall pergunta. Se preferir criar a regra manualmente, em um PowerShell **como administrador**:

```powershell
New-NetFirewallRule -DisplayName "ArcaneMP UDP" -Direction Inbound -Protocol UDP -LocalPort 27015 -Action Allow
New-NetFirewallRule -DisplayName "ArcaneMP TCP" -Direction Inbound -Protocol TCP -LocalPort 27015 -Action Allow
```

Se o servidor estiver atrás de um roteador, encaminhe **27015 UDP e TCP** para o IP local da máquina. TCP é obrigatório: é por ele que os clientes baixam os resources.

### 5. Inicie o servidor

Sempre a partir da pasta que contém o executável:

```powershell
cd C:\ArcaneMPServer
.\ArcaneMPServer.exe
```

O log aparece no console e em `logs/hogwarts-mp.log`. Procure linhas como:

```text
Started JS resource: hcrp-core
Started JS resource: hcrp-houses
Started JS resource: hcrp-chat
Started JS resource: hcrp-economy
Started JS resource: hcrp-commands
```

Se algum resource falhar, o servidor não deve ser aberto ao público. Leia o primeiro erro do log.

### 6. Entre no jogo

Abra o ArcaneMP pelo launcher, use **Play** e informe o endereço:

- `127.0.0.1` se estiver na mesma máquina;
- `IP-LAN-DA-MAQUINA` se estiver na mesma rede;
- `SEU-IP-PUBLICO` (ou domínio) se estiver fora de casa.

Digite a senha do `server.json`. Se mudou a porta, use `endereco:porta`.

---

## Administração

### Descobrir o `accountId`

O `accountId` é o identificador **verificado** do jogador. Nunca use nickname ou hardware ID para permissão.

Opções:

- o jogador digita `/id` e vê o próprio `accountId`;
- o console do servidor mostra o `accountId` quando ele conecta;
- o console aceita `hcrp:who` para listar os conectados.

### Adicionar um admin

No console do servidor:

```text
hcrp:admin add <accountId>
hcrp:admin list
hcrp:admin remove <accountId>
```

O console salva a lista na hora em `data/hogwarts-rp/admins.json`. Esse arquivo **não** é apagado quando você atualiza a pasta `resources/`, então o admin continua admin depois de reiniciar o servidor.

Na primeira execução, se `admins.json` ainda não existir, o core migra automaticamente a lista que estiver em `resources/hcrp-core/config.json`. Depois disso, `admins.json` é a fonte de verdade; editar `config.json` só tem efeito enquanto `admins.json` não existir:

```json
{
  "admins": ["cole-o-accountId-aqui"]
}
```

### Comandos de console

```text
hcrp:save          # força o salvamento dos perfis
hcrp:who           # lista jogadores, casa, galeões e admin
hcrp:admin ...     # gerencia a lista de admins
```

---

## Comandos

### Gerais

| Comando | Efeito |
| --- | --- |
| `/ajuda` | Lista os comandos. |
| `/ajuda <comando>` | Mostra uso e descrição de um comando. |
| `/id` | Mostra seu ID de rede e seu `accountId`. |
| `/id <jogador>` | Admin: mostra o ID/conta de outro jogador. |
| `/casa` | Mostra sua casa. |
| `/chapeu` | Reabre o Chapéu Seletor enquanto você não tem casa. |
| `/casas` | Mostra a pontuação das quatro casas. |
| `/hora` | Mostra a hora do servidor. |
| `/clima` | Mostra o clima atual. |
| `/vida` | Restaura sua vida (revive se estiver morto). |
| `/vassoura` | Monta ou desmonta sua vassoura nativa. |

### Roleplay

| Comando | Efeito |
| --- | --- |
| `/me <ação>` | Ação local, vista por quem está perto. |
| `/do <texto>` | Descrição de ambiente local. |
| `/ooc <texto>` | Conversa fora do personagem, para todos. |

O chat normal e `/me`/`/do` usam **proximidade de 20 metros** (2000 cm), no mesmo mapa e na mesma instância. `/ooc` é global.

### Economia

| Comando | Efeito |
| --- | --- |
| `/carteira` | Mostra saldo e quantidade de itens. |
| `/pagar <jogador> <quantia>` | Transfere galeões para outro jogador online. |
| `/loja` | Abre a loja em Web View. |
| `/comprar <item> [quantidade]` | Compra pelo chat, sem abrir a loja. |
| `/inventario` | Lista seus itens RP. |
| `/usar <item>` | Usa um item consumível. |

O saldo inicial é **100 galeões** (configurável). A loja usa o catálogo `resources/hcrp-economy/catalog.json`.

### Administração

| Comando | Efeito |
| --- | --- |
| `/hora <0-23> [0-59]` | Ajusta a hora do servidor. |
| `/clima <nome>` | Troca o clima para todos. |
| `/vida <jogador>` | Restaura a vida de outro jogador. |
| `/tp <jogador>` | Teleporta até um jogador no mesmo mapa/instância. |
| `/tp <x> <y> <z>` | Teleporta para coordenadas do mapa atual. |
| `/kick <jogador> [motivo]` | Expulsa um jogador. |
| `/anuncio <texto>` | Envia um anúncio global. |
| `/pontos <casa> <quantidade> [motivo]` | Adiciona/retira pontos de uma casa (limite de ±1000 por comando). |
| `/dar <jogador> <item> [quantidade]` | Entrega um item sem cobrar. |

Exemplos:

```text
/hora 20 30
/clima chuva
/clima neve
/tp 366784 -461527 -82610
/tp Joao
/kick Joao comportamento fora do RP
/pontos Grifinoria 10 aula exemplar
/dar Joao pocao_cura 2
```

Aliases: `/curar` = `/vida`, `/expulsar` = `/kick`, `/aviso` = `/anuncio`, `/horario` = `/hora`.

### Limitações dos comandos

- `/tp` funciona **dentro do mesmo mapa e da mesma instância**. Para trocar de mapa, use Floo flame/fast travel do jogo.
- `/vassoura` só funciona se o jogador já tiver uma vassoura no inventário nativo. O servidor não concede vassouras.
- `/pontos` altera a pontuação nativa das casas (as ampulhetas do Salão Principal).
- A casa é escolhida **uma vez** e é definitiva.

---

## Casas e Chapéu Seletor

- Na primeira entrada, se o perfil não tiver casa, o Chapéu Seletor abre automaticamente.
- A escolha é validada no servidor, salva no perfil e aplicada em `player.house` (casa nativa: vestes, dormitórios, portas).
- A casa escolhida é definitiva. Para resetar um jogador, pare o servidor, edite `data/hogwarts-rp/players.json` e coloque `"house": null` no perfil; ao voltar, o Chapéu abre de novo.
- `/casas` mostra a classificação; `/pontos` altera os pontos nativos.

---

## Chat

- Relé mensagens apenas para jogadores próximos (2000 cm), no mesmo `areaId` e `virtualWorld`.
- `/me` e `/do` também são locais; `/ooc` é global.
- Limite de 240 caracteres e anti-spam de 1200 ms por `accountId`.
- O servidor anuncia entradas e saídas automaticamente; o chat não duplica esse aviso.

Para mudar o raio ou o anti-spam, edite `resources/hcrp-core/config.json`:

```json
{
  "proximityChatRange": 2000,
  "chatRateLimitMs": 1200
}
```

---

## Economia e loja

### Catálogo

Edite `resources/hcrp-economy/catalog.json` e reinicie o resource (`ensure hcrp-economy` no console) ou o servidor.

Campos de cada item:

| Campo | Obrigatório | Descrição |
| --- | --- | --- |
| `id` | sim | Identificador único, minúsculo, `a-z 0-9 _`. |
| `name` | sim | Nome exibido. |
| `description` | não | Texto da loja. |
| `price` | sim | Preço em galeões, inteiro maior que zero. |
| `category` | não | Categoria na loja. |
| `stackable` | não | `true` (padrão) acumula até 99; `false` é item único. |
| `consumable` | não | Se pode ser usado com `/usar`. |
| `effect` | não | `heal` (cura/revive), `message` (só sabor) ou `none`. |
| `effectText` | não | Texto mostrado ao usar. |

Itens comprados são **itens de roleplay**, guardados no perfil JSON. Eles **não entram no inventário nativo do jogo** e não alteram save/quests.

### Dados

- Perfis: `data/hogwarts-rp/players.json`
- Backup automático: `data/hogwarts-rp/players.json.bak`
- Autosave: a cada 60 segundos, ao desconectar e ao parar o servidor
- Gravação atômica (arquivo temporário + rename)
- Arquivo corrompido é movido para `players.json.corrompido-<data>` em vez de sobrescrever tudo

Faça cópias da pasta `data/` de vez em quando. **Não rode dois servidores usando a mesma pasta `data/` ao mesmo tempo.**

---

## Personalização

### `resources/hcrp-core/config.json`

```json
{
  "admins": [],
  "spawn": { "x": 366784, "y": -461527, "z": -82610, "yaw": -130 },
  "startingGalleons": 100,
  "proximityChatRange": 2000,
  "chatRateLimitMs": 1200
}
```

> A lista `admins` do `config.json` é usada apenas como semente na primeira execução. A lista real e persistente fica em `data/hogwarts-rp/admins.json` e é gerenciada por `hcrp:admin`.

- `spawn`: coordenadas oficiais de exemplo em Hogwarts.
- `startingGalleons`: saldo inicial de quem cria perfil.
- `proximityChatRange`: raio do chat em centímetros (2000 = 20 m).
- `chatRateLimitMs`: intervalo mínimo entre mensagens.

Reinicie o servidor ou use `ensure hcrp-core` após editar. Como os outros resources dependem do core, o runtime reinicia a cadeia.

### `server.json`

- `password`: senha de entrada.
- `maxplayers`: limite de conexões.
- `port`: porta do jogo (UDP) e dos resources (TCP).
- `host`: `0.0.0.0` para aceitar conexões externas.
- `server-token`: **vazio** para servidor não listado.
- `mod.autoRespawn`: respawn automático após morte.
- `mod.broomUpgradeTier`: 0–3.
- `mod.broomSpeedMultiplier`: 0.25–3.
- `mod.gearStatMultiplier`: 0–1.
- `mod.gearTraits`: traits do equipamento.

O servidor valida os tipos no boot; um valor errado impede a inicialização com uma mensagem no log.

### Casas

Os nomes e cores das casas ficam em `resources/hcrp-houses/server/main.js` e `resources/hcrp-houses/ui/`. Se mudar os IDs, mantenha os quatro IDs nativos (`Gryffindor`, `Hufflepuff`, `Ravenclaw`, `Slytherin`); o texto pode ser traduzido à vontade.

---

## Desenvolvimento e checagem

```powershell
npm install
npm run check
```

- `check:server` valida os scripts de servidor.
- `check:client` valida os scripts de cliente.
- `check:ui` valida as Web Views.
- Os tipos vêm de `@hogwartsmp/types@1.15.1`.

Se você atualizar o runtime para outra release, atualize os tipos para a mesma versão e rode a checagem de novo.

Para recarregar um resource sem reiniciar o servidor:

```text
ensure hcrp-economy
ensure hcrp-commands
```

`playerConnect` não dispara de novo para quem já está online. Por isso, ao reiniciar um resource, `hcrp-core` e `hcrp-houses` reaplicam casa e spawn em `PlayerManager.getAll()` e reabrem o Chapéu para quem ainda não escolheu. Para testar o fluxo de entrada do zero, reconecte.

---

## Solução de problemas

### O servidor fecha sozinho

- Confirme que iniciou na pasta do `ArcaneMPServer.exe`.
- Veja o primeiro erro em `logs/hogwarts-mp.log`.
- Valide o JSON do `server.json` (vírgula sobrando, aspas, etc.).
- Confirme que `resources/`, `data/` e `logs/` existem e são graváveis.

### Um resource não inicia

- O diretório precisa estar **um nível abaixo** de `resources/`: `resources/hcrp-core/package.json` funciona; `resources/grupo/hcrp-core/package.json` não.
- O `name` do `package.json` deve ser igual ao nome da pasta.
- `resourceDependencies` precisa estar correto. `hcrp-commands` depende de `hcrp-core`, `hcrp-chat`, `hcrp-houses` e `hcrp-economy`.
- Procure `Started JS resource: ...` no log. Se não aparecer, use `start <resource>` no console para ver o erro.

### “Comando desconhecido” em um comando que existe

O `hcrp-commands` mantém a lista central para responder comandos desconhecidos sem duplicar mensagens. Se você criar um comando novo em outro resource, adicione o nome em `COMMANDS` dentro de `resources/hcrp-commands/server/main.js`.

### A loja abre em branco

- Confirme que `resources/hcrp-economy/package.json` tem `"files": ["ui/**"]`.
- Confira o log do cliente.
- Teste `ensure hcrp-economy` e abra `/loja` de novo.
- Verifique se o `catalog.json` é JSON válido; itens inválidos são ignorados com aviso no log.

### A loja está vazia

O `catalog.json` não foi encontrado ou não tem itens válidos. Leia o log do servidor; cada item inválido é reportado. Depois use `ensure hcrp-economy`.

### Admin não reconhecido

- O `accountId` do jogador pode ter mudado se ele perdeu o arquivo de conta do cliente.
- Use `/id` com o jogador ou `hcrp:who` no console.
- Adicione o ID certo com `hcrp:admin add <accountId>`.
- Se editou `config.json` à mão, reinicie o core/servidor.

### Amigos não conseguem conectar

- Servidor e cliente precisam ser da **mesma release**.
- Libere **UDP e TCP** na porta (o TCP é necessário para baixar resources).
- Confirme o IP/porta e a senha.
- Teste de fora da sua rede; conectar de dentro da própria máquina não valida o caminho público.
- Veja se o firewall do Windows ou o roteador está bloqueando.

### A casa não abre de novo

Isso é intencional: a escolha é definitiva. Para resetar, pare o servidor, edite o perfil em `data/hogwarts-rp/players.json` (`"house": null`) e inicie de novo. Faça backup antes.

### Perdi dados

Verifique `players.json.bak`. Se o arquivo principal estiver corrompido, o servidor guarda uma cópia com sufixo `.corrompido-<data>`; pare o servidor antes de restaurar qualquer arquivo.

---

## Segurança e escopo

- Este é um servidor **privado para amigos**. Não há anti-cheat completo, proteção contra DDoS, moderação automática ou isolamento de processos.
- O `accountId` é a identidade verificada; nickname, Steam ID e hardware ID não são usados para permissão.
- Eventos vindos do cliente são tratados como **não confiáveis**; o servidor valida casas, compras, pagamentos, itens e pontos.
- `server.json` contém senha e `package-secret`; `data/` contém perfis. Não versione nem compartilhe esses arquivos.
- O servidor não usa MySQL, então não há porta de banco exposta.
- A persistência é single-writer em JSON. Dois servidores na mesma pasta `data/` podem corromper os perfis.

### O que este projeto não faz

- Não substitui um sistema completo de personagens/progressão. Ele guarda **casa RP, galeões e itens RP**; o save nativo do jogo continua sendo do jogo/ArcaneMP.
- Não adiciona trabalhos, aulas, quests, economia global, leilão, banco com juros, combate PvP balanceado ou anti-cheat.
- Não integra os itens da loja ao inventário nativo de Hogwarts Legacy.
- Não sincroniza dados entre servidores.
- Não faz backup rotativo além do `.bak`; copie `data/` manualmente.

---

## Referências oficiais

- Documentação: <https://docs.arcane.mp/>
- API do servidor: <https://docs.arcane.mp/reference/server/>
- API do cliente: <https://docs.arcane.mp/reference/client/>
- Configuração do servidor: <https://docs.arcane.mp/guides/hosting-a-server/configuration/>
- Web Views: <https://docs.arcane.mp/guides/user-interface/web-views/>
- Chat e comandos: <https://docs.arcane.mp/guides/players/chat-and-commands/>
- Tempo e clima: <https://docs.arcane.mp/guides/world/time-and-weather/>

Baixe o runtime e o cliente apenas pelo **Discord oficial do ArcaneMP** (`#builds`, <https://discord.gg/C2rNGufVcF>). Este repositório não redistribui o runtime.
