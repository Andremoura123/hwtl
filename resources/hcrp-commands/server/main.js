/**
 * hcrp-commands
 * ------------------------------------------------------------------
 * Comandos gerais e administrativos do servidor.
 *
 * Importante: o ArcaneMP entrega cada /comando para TODOS os resources
 * que escutam "chatCommand". Para nao responder duas vezes, este resource:
 *   - mantem a lista completa de comandos do projeto;
 *   - so age nos comandos que sao dele;
 *   - responde "comando desconhecido" apenas quando ninguem mais conhece
 *     o nome (por isso a lista abaixo precisa ser mantida em dia).
 *
 * Permissoes usam o accountId verificado pelo ArcaneMP, nunca o nickname.
 */

const RESOURCE_NAME = "hcrp-commands";

/** @type {any} */
const core = Imports.get("hcrp-core").store;

const COLOR_INFO = 0xf4ead6ff;
const COLOR_ERROR = 0xff9b9bff;
const COLOR_ADMIN = 0xd4af37ff;
const COLOR_ANNOUNCE = 0xffd700ff;
const COLOR_HOUSE = 0xc9b37aff;

const MAX_ANNOUNCEMENT = 240;
const MAX_HOUSE_POINTS = 1000;
const BROOM_COOLDOWN_MS = 1500;

/** Ultimo uso de /vassoura por jogador, para evitar spam de montaria. */
/** @type {Map<string, number>} */
const lastBroomAt = new Map();

/**
 * Lista central de comandos do projeto.
 * "owner" serve para documentar quem executa; nao e usado em tempo de execucao.
 * @type {Array<{ name: string, usage: string, description: string, category: string, admin: boolean, owner: string }>}
 */
const COMMANDS = [
  // hcrp-commands
  { name: "ajuda", usage: "/ajuda [comando]", description: "Lista os comandos ou detalha um deles.", category: "Geral", admin: false, owner: "hcrp-commands" },
  { name: "id", usage: "/id [jogador]", description: "Mostra seu ID de rede. Admin pode consultar outro jogador.", category: "Geral", admin: false, owner: "hcrp-commands" },
  { name: "casas", usage: "/casas", description: "Mostra a pontuacao das quatro casas.", category: "Geral", admin: false, owner: "hcrp-commands" },
  { name: "hora", usage: "/hora [HH] [MM]", description: "Mostra a hora do servidor. Admin pode ajustar.", category: "Geral", admin: false, owner: "hcrp-commands" },
  { name: "clima", usage: "/clima [nome]", description: "Mostra o clima. Admin pode trocar.", category: "Geral", admin: false, owner: "hcrp-commands" },
  { name: "vida", usage: "/vida [jogador]", description: "Restaura sua vida (ou a de alguem, se admin).", category: "Geral", admin: false, owner: "hcrp-commands" },
  { name: "vassoura", usage: "/vassoura", description: "Monta ou desmonta sua vassoura.", category: "Geral", admin: false, owner: "hcrp-commands" },
  { name: "tp", usage: "/tp <jogador> | /tp <x> <y> <z>", description: "Teleporta para um jogador ou coordenada.", category: "Admin", admin: true, owner: "hcrp-commands" },
  { name: "kick", usage: "/kick <jogador> [motivo]", description: "Expulsa um jogador do servidor.", category: "Admin", admin: true, owner: "hcrp-commands" },
  { name: "anuncio", usage: "/anuncio <texto>", description: "Envia um aviso para todos.", category: "Admin", admin: true, owner: "hcrp-commands" },
  { name: "pontos", usage: "/pontos <casa> <quantidade> [motivo]", description: "Adiciona ou retira pontos de uma casa.", category: "Admin", admin: true, owner: "hcrp-commands" },

  // hcrp-houses
  { name: "chapeu", usage: "/chapeu", description: "Diz se a selecao esta aberta e onde fica a cadeira do Chapeu Seletor.", category: "Geral", admin: false, owner: "hcrp-houses" },
  { name: "cadeira", usage: "/cadeira definir|procurar|modelo|info|testar|chapeu|girar|assento|animacao|remover", description: "Posiciona a cadeira da cerimonia no Salao Principal (admin ou Diretor).", category: "Admin", admin: true, owner: "hcrp-houses" },
  { name: "casa", usage: "/casa", description: "Mostra a sua casa.", category: "Geral", admin: false, owner: "hcrp-houses" },

  // hcrp-chat
  { name: "me", usage: "/me <acao>", description: "Descreve uma acao sua para quem esta perto.", category: "Roleplay", admin: false, owner: "hcrp-chat" },
  { name: "do", usage: "/do <texto>", description: "Descreve o ambiente para quem esta perto.", category: "Roleplay", admin: false, owner: "hcrp-chat" },
  { name: "ooc", usage: "/ooc <texto>", description: "Fala fora do personagem para todos.", category: "Roleplay", admin: false, owner: "hcrp-chat" },

  // hcrp-economy
  { name: "carteira", usage: "/carteira", description: "Mostra quantos galeoes voce tem.", category: "Economia", admin: false, owner: "hcrp-economy" },
  { name: "pagar", usage: "/pagar <jogador> <quantidade>", description: "Transfere galeoes para outro jogador.", category: "Economia", admin: false, owner: "hcrp-economy" },
  { name: "loja", usage: "/loja", description: "Abre a loja de Hogsmeade.", category: "Economia", admin: false, owner: "hcrp-economy" },
  { name: "comprar", usage: "/comprar <item> [quantidade]", description: "Compra um item da loja.", category: "Economia", admin: false, owner: "hcrp-economy" },
  { name: "inventario", usage: "/inventario", description: "Lista os itens que voce carrega.", category: "Economia", admin: false, owner: "hcrp-economy" },
  { name: "usar", usage: "/usar <item>", description: "Usa um item consumivel.", category: "Economia", admin: false, owner: "hcrp-economy" },
  { name: "dar", usage: "/dar <jogador> <item> [quantidade]", description: "Entrega um item a um jogador.", category: "Admin", admin: true, owner: "hcrp-economy" },
  { name: "pos", usage: "/pos [nome]", description: "Mostra/salva a sua posicao atual (tambem /local, /coordenadas).", category: "Admin", admin: true, owner: "hcrp-economy" },
  { name: "vendedor", usage: "/vendedor <acao>", description: "Gerencia os vendedores fisicos (tambem /vendedores).", category: "Admin", admin: true, owner: "hcrp-economy" },
  { name: "criatura", usage: "/criatura <acao>", description: "Gerencia as criaturas do mundo (tambem /criaturas).", category: "Admin", admin: true, owner: "hcrp-economy" },
  { name: "limparnpcs", usage: "/limparnpcs", description: "Remove NPCs criados pelo servidor.", category: "Admin", admin: true, owner: "hcrp-economy" },

  // hcrp-admin
  { name: "admin", usage: "/admin", description: "Abre o painel administrativo completo (ou use F5).", category: "Admin", admin: true, owner: "hcrp-admin" },
];

/** Apelidos aceitos por este resource. O nome canonico e o valor. */
const ALIASES = new Map([
  ["curar", "vida"],
  ["expulsar", "kick"],
  ["aviso", "anuncio"],
  ["horario", "hora"],
]);

const KNOWN_COMMANDS = new Set([
  ...COMMANDS.map((command) => command.name),
  ...ALIASES.keys(),
  // Apelidos tratados por outros resources (hcrp-economy).
  "local", "coordenadas", "vendedores", "criaturas", "limpar_npcs", "limpar-npcs",
]);

const HOUSE_LABELS = {
  Gryffindor: "Grifinoria",
  Hufflepuff: "Lufa-Lufa",
  Ravenclaw: "Corvinal",
  Slytherin: "Sonserina",
};

/** @type {Map<string, "Gryffindor"|"Hufflepuff"|"Ravenclaw"|"Slytherin">} */
const HOUSE_ALIASES = new Map([
  ["gryffindor", "Gryffindor"],
  ["griffindor", "Gryffindor"],
  ["grifinoria", "Gryffindor"],
  ["grif", "Gryffindor"],
  ["hufflepuff", "Hufflepuff"],
  ["lufalufa", "Hufflepuff"],
  ["lufa-lufa", "Hufflepuff"],
  ["lufa lufa", "Hufflepuff"],
  ["lufa", "Hufflepuff"],
  ["ravenclaw", "Ravenclaw"],
  ["corvinal", "Ravenclaw"],
  ["slytherin", "Slytherin"],
  ["sonserina", "Slytherin"],
]);

/**
 * Clima aceito pelo jogo. O ArcaneMP nao valida o nome, entao validamos
 * aqui para um erro de digitacao nao estragar o ceu de todo mundo.
 * @type {Array<{ name: string, label: string, keys: string[] }>}
 */
const WEATHER_PRESETS = [
  { name: "Clear", label: "Ceu limpo", keys: ["limpo", "clear", "sol", "ceu limpo", "tempo limpo"] },
  { name: "LightClouds_01", label: "Poucas nuvens", keys: ["nublado", "nuvens", "lightclouds", "lightclouds_01", "poucas nuvens"] },
  { name: "LightRain_01", label: "Chuva leve", keys: ["chuvaleve", "lightrain", "lightrain_01", "garoa", "chuva leve"] },
  { name: "Rainy", label: "Chuva", keys: ["chuva", "rainy"] },
  { name: "Stormy_01", label: "Tempestade", keys: ["tempestade", "stormy", "stormy_01"] },
  { name: "Snow_01", label: "Neve", keys: ["neve", "snow", "snow_01"] },
  { name: "Misty_01", label: "Neblina", keys: ["neblina", "nevoa", "misty", "misty_01"] },
  { name: "Overcast_01", label: "Encoberto", keys: ["encoberto", "overcast", "overcast_01"] },
  { name: "Winter_Overcast_01", label: "Inverno encoberto", keys: ["inverno", "winter", "winter_overcast", "winter_overcast_01", "inverno encoberto"] },
];

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/**
 * Remove acentos, espacos extras e deixa em minusculas para comparar texto.
 * @param {unknown} value
 * @returns {string}
 */
function normalize(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * @param {Player} player
 * @param {string} text
 * @param {number} [color]
 */
function reply(player, text, color = COLOR_INFO) {
  Chat.sendToPlayer(player, text, { author: "Hogwarts RP", color });
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function isAdmin(player) {
  return Boolean(core.isAdmin(player));
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function requireAdmin(player) {
  if (isAdmin(player)) return true;
  reply(player, "Apenas administradores podem usar este comando.", COLOR_ERROR);
  return false;
}

/**
 * Converte "12", "12.5" e "12,5" em numero. Retorna NaN quando invalido.
 * @param {string} value
 * @returns {number}
 */
function parseNumber(value) {
  return Number(String(value).replace(",", "."));
}

/**
 * @param {string} command
 * @returns {string}
 */
function canonicalCommand(command) {
  const name = normalize(command);
  return ALIASES.get(name) || name;
}

/**
 * Procura jogadores por ID de rede ou por nickname (exato ou comeco).
 * @param {string} query
 * @returns {Player[]}
 */
function findPlayers(query) {
  const text = String(query || "").trim();
  if (!text) return [];

  const id = Number(text);
  if (Number.isInteger(id) && id > 0 && String(id) === text) {
    const player = PlayerManager.getById(id);
    return player ? [player] : [];
  }

  const needle = normalize(text);
  const all = PlayerManager.getAll().filter((player) => player.connected);

  const exact = all.filter((player) => normalize(player.nickname) === needle);
  if (exact.length > 0) return exact;

  return all.filter((player) => normalize(player.nickname).startsWith(needle));
}

/**
 * Resolve um alvo e devolve as palavras restantes.
 * Funciona com nicknames que tem espacos, escolhendo o maior prefixo
 * que identifica exatamente um jogador.
 * @param {Player} sender
 * @param {string[]} args
 * @returns {{ target: Player, rest: string[] } | null}
 */
function resolveTarget(sender, args) {
  if (args.length === 0) {
    reply(sender, "Informe o nome ou o ID do jogador.", COLOR_ERROR);
    return null;
  }

  for (let length = args.length; length >= 1; length -= 1) {
    const query = args.slice(0, length).join(" ");
    const matches = findPlayers(query);

    if (matches.length === 1) {
      return { target: matches[0], rest: args.slice(length) };
    }

    if (matches.length > 1) {
      const names = matches.map((player) => `${player.nickname} (#${player.id})`).join(", ");
      reply(sender, `Mais de um jogador corresponde a "${query}": ${names}.`, COLOR_ERROR);
      return null;
    }
  }

  reply(sender, `Jogador nao encontrado: ${args.join(" ")}.`, COLOR_ERROR);
  return null;
}

/**
 * @param {Player} player
 * @returns {{ x: number, y: number, z: number, yaw: number, areaId: string } | null}
 */
function positionOf(player) {
  const location = player.location();
  if (!location) return null;

  return {
    x: location.x,
    y: location.y,
    z: location.z,
    yaw: location.yaw,
    areaId: location.areaId,
  };
}

/**
 * @param {number} hour
 * @param {number} minute
 * @returns {string}
 */
function formatTime(hour, minute) {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * @param {string} weatherName
 * @returns {string}
 */
function weatherLabel(weatherName) {
  const preset = WEATHER_PRESETS.find((item) => item.name.toLowerCase() === String(weatherName).toLowerCase());
  return preset ? preset.label : weatherName || "desconhecido";
}

/**
 * @param {string} query
 * @returns {{ name: string, label: string, keys: string[] } | null}
 */
function findWeather(query) {
  const needle = normalize(query);
  return (
    WEATHER_PRESETS.find((item) => normalize(item.name) === needle) ||
    WEATHER_PRESETS.find((item) => item.keys.some((key) => normalize(key) === needle)) ||
    null
  );
}

/**
 * @param {string} query
 * @returns {"Gryffindor"|"Hufflepuff"|"Ravenclaw"|"Slytherin"|null}
 */
function findHouse(query) {
  return HOUSE_ALIASES.get(normalize(query)) || null;
}

/**
 * @param {string} commandName
 * @param {Player} player
 */
function showCommandHelp(commandName, player) {
  const command = COMMANDS.find((item) => item.name === commandName);
  if (!command) {
    reply(player, "Comando nao encontrado. Use /ajuda para ver a lista.", COLOR_ERROR);
    return;
  }

  if (command.admin && !isAdmin(player)) {
    reply(player, "Esse comando e apenas para administradores.", COLOR_ERROR);
    return;
  }

  reply(player, `${command.usage} - ${command.description}`, COLOR_HOUSE);
  reply(
    player,
    `Categoria: ${command.category} | Administrador: ${command.admin ? "sim" : "nao"} | Resource: ${command.owner}`,
    COLOR_INFO
  );
}

/**
 * @param {Player} player
 */
function showHelp(player) {
  reply(player, "Comandos disponiveis:", COLOR_HOUSE);

  const categories = ["Geral", "Roleplay", "Economia"];
  if (isAdmin(player)) categories.push("Admin");

  for (const category of categories) {
    const commands = COMMANDS.filter((command) => command.category === category);
    if (commands.length === 0) continue;

    const names = commands.map((command) => `/${command.name}`).join(" ");
    reply(player, `${category}: ${names}`, COLOR_INFO);
  }

  reply(player, "Use /ajuda <comando> para ver o uso e a descricao.", COLOR_INFO);
}

// ---------------------------------------------------------------------------
// Comandos
// ---------------------------------------------------------------------------

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandId(player, args) {
  if (args.length === 0) {
    reply(
      player,
      `Seu ID de rede: #${player.id} | Conta: ${player.accountId || "(indisponivel)"}`,
      COLOR_INFO
    );
    return;
  }

  if (!requireAdmin(player)) return;

  const resolved = resolveTarget(player, args);
  if (!resolved) return;

  const target = resolved.target;
  reply(
    player,
    `${target.nickname}: ID #${target.id} | Conta: ${target.accountId || "(indisponivel)"}`,
    COLOR_INFO
  );
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandTeleport(player, args) {
  if (!requireAdmin(player)) return;

  if (args.length === 1) {
    const matches = findPlayers(args[0]);
    if (matches.length !== 1) {
      if (matches.length > 1) {
        reply(player, "Mais de um jogador corresponde a esse nome. Use o ID.", COLOR_ERROR);
      } else {
        reply(player, `Jogador nao encontrado: ${args[0]}.`, COLOR_ERROR);
      }
      return;
    }

    const target = matches[0];
    const origin = positionOf(player);
    const destination = positionOf(target);

    if (!origin || !destination) {
      reply(player, "Um dos jogadores ainda esta carregando o mundo. Tente novamente.", COLOR_ERROR);
      return;
    }

    if (origin.areaId !== destination.areaId) {
      reply(player, "Voces estao em mapas diferentes. Use uma Floo flame para viajar.", COLOR_ERROR);
      return;
    }

    if (player.virtualWorld !== target.virtualWorld) {
      reply(player, "Voces estao em instancias diferentes. Nao e possivel teleportar.", COLOR_ERROR);
      return;
    }

    const requestId = player.teleport(destination.x, destination.y, destination.z, {
      yaw: destination.yaw,
      snapToGround: true,
    });

    if (!requestId) {
      reply(player, "O servidor recusou o teleporte. Tente novamente.", COLOR_ERROR);
      return;
    }

    reply(player, `Teleportando para ${target.nickname}...`, COLOR_ADMIN);
    return;
  }

  if (args.length === 3) {
    const x = parseNumber(args[0]);
    const y = parseNumber(args[1]);
    const z = parseNumber(args[2]);

    if (![x, y, z].every((value) => Number.isFinite(value) && Math.abs(value) <= 1_000_000_000)) {
      reply(player, "Coordenadas invalidas. Use /tp <x> <y> <z>.", COLOR_ERROR);
      return;
    }

    const origin = positionOf(player);
    const requestId = player.teleport(x, y, z, { yaw: origin ? origin.yaw : 0 });

    if (!requestId) {
      reply(player, "O servidor recusou o teleporte. Tente novamente.", COLOR_ERROR);
      return;
    }

    reply(player, `Teleportando para (${x}, ${y}, ${z})...`, COLOR_ADMIN);
    return;
  }

  reply(player, "Uso: /tp <jogador> ou /tp <x> <y> <z>.", COLOR_ERROR);
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandTime(player, args) {
  if (args.length === 0) {
    reply(player, `Hora do servidor: ${formatTime(World.hour, World.minute)}.`, COLOR_INFO);
    return;
  }

  if (!requireAdmin(player)) return;

  const hour = Number(args[0]);
  const minute = args.length > 1 ? Number(args[1]) : 0;

  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    reply(player, "Uso: /hora <0-23> [0-59].", COLOR_ERROR);
    return;
  }

  if (!World.setTime(hour, minute, 0)) {
    reply(player, "Nao foi possivel ajustar a hora agora.", COLOR_ERROR);
    return;
  }

  Chat.sendToAll(`O horario foi ajustado para ${formatTime(hour, minute)}.`, {
    author: "Hogwarts RP",
    color: COLOR_ADMIN,
  });
  console.log(`[${RESOURCE_NAME}] ${player.nickname} ajustou a hora para ${formatTime(hour, minute)}.`);
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandWeather(player, args) {
  if (args.length === 0) {
    reply(player, `Clima atual: ${weatherLabel(World.weather)} (${World.weather}).`, COLOR_INFO);
    return;
  }

  if (!requireAdmin(player)) return;

  const query = args.join(" ");
  const weather = findWeather(query);

  if (!weather) {
    const options = WEATHER_PRESETS.map((item) => item.keys[0]).join(", ");
    reply(player, `Clima desconhecido. Opcoes: ${options}.`, COLOR_ERROR);
    return;
  }

  if (!World.setWeather(weather.name)) {
    reply(player, "Nao foi possivel trocar o clima agora.", COLOR_ERROR);
    return;
  }

  Chat.sendToAll(`O clima mudou para: ${weather.label}.`, {
    author: "Hogwarts RP",
    color: COLOR_ADMIN,
  });
  console.log(`[${RESOURCE_NAME}] ${player.nickname} trocou o clima para ${weather.name}.`);
}

/**
 * @param {Player} player
 * @param {Player} target
 * @returns {boolean}
 */
function healPlayer(player, target) {
  if (target.isDead()) {
    const revived = target.revive({ health: "max" });
    if (!revived) {
      reply(player, `Nao foi possivel reviver ${target.nickname} agora.`, COLOR_ERROR);
      return false;
    }
    if (typeof core.restoreNeedsOnRevive === "function") {
      core.restoreNeedsOnRevive(target);
    }
    return true;
  }

  target.setHealth("max");
  return true;
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandHealth(player, args) {
  if (args.length === 0) {
    if (!healPlayer(player, player)) return;
    reply(player, "Sua vida foi restaurada.", COLOR_INFO);
    return;
  }

  if (!requireAdmin(player)) return;

  const resolved = resolveTarget(player, args);
  if (!resolved) return;

  if (!healPlayer(player, resolved.target)) return;

  reply(player, `A vida de ${resolved.target.nickname} foi restaurada.`, COLOR_ADMIN);
  reply(resolved.target, "Sua vida foi restaurada por um administrador.", COLOR_ADMIN);
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandKick(player, args) {
  if (!requireAdmin(player)) return;

  const resolved = resolveTarget(player, args);
  if (!resolved) return;

  const target = resolved.target;
  if (target.id === player.id) {
    reply(player, "Voce nao pode expulsar a si mesmo.", COLOR_ERROR);
    return;
  }

  const reason = resolved.rest.join(" ").trim() || "Expulso por um administrador.";
  const safeReason = reason.slice(0, 200);

  target.kick(safeReason);
  reply(player, `${target.nickname} foi expulso. Motivo: ${safeReason}`, COLOR_ADMIN);

  console.log(
    `[${RESOURCE_NAME}] ${player.nickname} expulsou ${target.nickname} (${target.accountId || "sem accountId"}): ${safeReason}`
  );
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandAnnounce(player, args) {
  if (!requireAdmin(player)) return;

  const text = args.join(" ").trim();
  if (!text) {
    reply(player, "Uso: /anuncio <texto>.", COLOR_ERROR);
    return;
  }

  const safeText = text.slice(0, MAX_ANNOUNCEMENT);
  Chat.sendToAll(safeText, { author: "Anuncio", color: COLOR_ANNOUNCE });
  console.log(`[${RESOURCE_NAME}] Anuncio de ${player.nickname}: ${safeText}`);
}

/**
 * @param {Player} player
 */
function commandHouses(player) {
  const standings = HousePoints.all();
  const rows = Object.entries(standings)
    .map(([house, points]) => ({
      house,
      label: HOUSE_LABELS[house] || house,
      points: Number(points) || 0,
    }))
    .sort((a, b) => b.points - a.points);

  reply(player, "Copa das Casas:", COLOR_HOUSE);
  for (const [index, row] of rows.entries()) {
    reply(player, `${index + 1}. ${row.label}: ${row.points} ponto(s)`, COLOR_INFO);
  }
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandPoints(player, args) {
  if (!requireAdmin(player)) return;

  if (args.length < 2) {
    reply(player, "Uso: /pontos <casa> <quantidade> [motivo].", COLOR_ERROR);
    return;
  }

  const house = findHouse(args[0]);
  if (!house) {
    reply(player, "Casa invalida. Use Gryffindor, Hufflepuff, Ravenclaw ou Slytherin.", COLOR_ERROR);
    return;
  }

  const amount = Number(args[1]);
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > MAX_HOUSE_POINTS) {
    reply(player, `A quantidade deve ser um inteiro entre -${MAX_HOUSE_POINTS} e ${MAX_HOUSE_POINTS}, diferente de zero.`, COLOR_ERROR);
    return;
  }

  const reason = args.slice(2).join(" ").trim();
  const total = HousePoints.add(house, amount);
  const label = HOUSE_LABELS[house] || house;
  const action = amount > 0 ? `recebeu ${amount}` : `perdeu ${Math.abs(amount)}`;

  Chat.sendToAll(
    `${label} ${action} ponto(s)${reason ? `: ${reason.slice(0, 120)}` : "."} Total: ${total}.`,
    { author: "Copa das Casas", color: COLOR_HOUSE }
  );

  console.log(
    `[${RESOURCE_NAME}] ${player.nickname} ajustou ${house} em ${amount} (total ${total})${reason ? `: ${reason}` : ""}.`
  );
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandBroom(player, args) {
  if (args.length > 0) {
    reply(player, "Uso: /vassoura.", COLOR_ERROR);
    return;
  }

  if (player.isDead()) {
    reply(player, "Voce nao pode montar uma vassoura agora.", COLOR_ERROR);
    return;
  }

  // A vassoura e um item do inventario: sem ela (comprada ou dada por um admin), nada de voar.
  const profile = core.ensureProfile(player);
  let nativeBroom = false;
  try {
    nativeBroom = player.inventory.list().some((row) => row.count > 0 && /broom/i.test(row.itemId));
  } catch {
    nativeBroom = false;
  }
  if (!nativeBroom && (Number(profile.items && profile.items.vassoura) || 0) <= 0) {
    reply(player, "Voce nao tem uma Vassoura no inventario.", COLOR_ERROR);
    return;
  }

  const key = String(player.id);
  const now = Date.now();
  const previous = lastBroomAt.get(key) || 0;
  if (now - previous < BROOM_COOLDOWN_MS) {
    reply(player, "Espere um instante antes de usar a vassoura novamente.", COLOR_ERROR);
    return;
  }
  lastBroomAt.set(key, now);

  // O inventario e a montaria nativa ficam no cliente; o servidor so pede.
  player.emit("hcrp-commands:broom", JSON.stringify({ action: "toggle" }));
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  console.log(`[${RESOURCE_NAME}] pronto. ${COMMANDS.length} comandos registrados.`);
});

Events.on("playerDisconnect", (player) => {
  lastBroomAt.delete(String(player.id));
});

Events.on("chatCommand", (player, message, command, args) => {
  const cmd = canonicalCommand(command);
  if (!cmd) return;

  if (cmd === "ajuda") {
    if (args.length > 0) showCommandHelp(canonicalCommand(args[0]), player);
    else showHelp(player);
    return;
  }

  if (cmd === "id") {
    commandId(player, args);
    return;
  }

  if (cmd === "casas") {
    commandHouses(player);
    return;
  }

  if (cmd === "hora") {
    commandTime(player, args);
    return;
  }

  if (cmd === "clima") {
    commandWeather(player, args);
    return;
  }

  if (cmd === "vida") {
    commandHealth(player, args);
    return;
  }

  if (cmd === "vassoura") {
    commandBroom(player, args);
    return;
  }

  if (cmd === "tp") {
    commandTeleport(player, args);
    return;
  }

  if (cmd === "kick") {
    commandKick(player, args);
    return;
  }

  if (cmd === "anuncio") {
    commandAnnounce(player, args);
    return;
  }

  if (cmd === "pontos") {
    commandPoints(player, args);
    return;
  }

  // Comandos de outro resource (casa, chapeu, me, do, ooc, economia)
  // sao ignorados aqui para nao duplicar respostas.
  if (KNOWN_COMMANDS.has(normalize(command))) return;

  reply(player, `Comando desconhecido: /${command}. Use /ajuda para ver a lista.`, COLOR_ERROR);
});
