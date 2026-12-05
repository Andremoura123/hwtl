/**
 * hcrp-houses
 * ------------------------------------------------------------------
 * Cerimonia do Chapeu Seletor.
 *
 * A casa e escolhida uma unica vez e salva pelo hcrp-core. O servidor:
 *   - valida a escolha (a lista de casas e dele, nunca do cliente);
 *   - aplica a casa nativa no personagem (player.house), para vestes,
 *     dormitorios e portas funcionarem;
 *   - anuncia a escolha no chat;
 *   - reabre a selecao com /chapeu enquanto o jogador nao tiver casa.
 */

const RESOURCE_NAME = "hcrp-houses";

/** @type {any} */
const core = Imports.get("hcrp-core").store;

const HOUSE_IDS = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];

const HOUSES = [
  {
    id: "Gryffindor",
    name: "Grifinoria",
    animal: "Leao",
    element: "Fogo",
    traits: "Coragem, ousadia e lealdade",
    color: "#a3262a",
    colorSoft: "#e7b6b8",
    chatColor: 0xa3262aff,
  },
  {
    id: "Slytherin",
    name: "Sonserina",
    animal: "Serpente",
    element: "Agua",
    traits: "Ambicao, astucia e determinacao",
    color: "#1f6b4a",
    colorSoft: "#b7d8c9",
    chatColor: 0x1f6b4aff,
  },
  {
    id: "Ravenclaw",
    name: "Corvinal",
    animal: "Aguia",
    element: "Ar",
    traits: "Inteligencia, criatividade e sabedoria",
    color: "#2c4f8f",
    colorSoft: "#b9c8e4",
    chatColor: 0x2c4f8fff,
  },
  {
    id: "Hufflepuff",
    name: "Lufa-Lufa",
    animal: "Texugo",
    element: "Terra",
    traits: "Lealdade, paciencia e trabalho duro",
    color: "#b08a1e",
    colorSoft: "#eadcae",
    chatColor: 0xb08a1eff,
  },
];

/**
 * @param {string} houseId
 * @returns {{ id: string, name: string, animal: string, element: string, traits: string, color: string, colorSoft: string, chatColor: number } | undefined}
 */
function houseById(houseId) {
  return HOUSES.find((house) => house.id === houseId);
}

/**
 * @param {Player} player
 * @param {string} message
 */
function reject(player, message) {
  player.emit("hcrp-houses:reject", JSON.stringify({ message }));
}

/**
 * Envia a tela do Chapeu para o cliente.
 * @param {Player} player
 */
function openSorting(player) {
  player.emit(
    "hcrp-houses:open",
    JSON.stringify({
      houses: HOUSES.map(({ chatColor, ...publicHouse }) => publicHouse),
    })
  );
}

function scheduleSorting(player) {
  // Espera o load screen sumir para a NUI aparecer com o mundo ja carregado.
  setTimeout(() => {
    if (!player.connected) return;
    const profile = core.ensureProfile(player);
    if (!profile.house) openSorting(player);
  }, 800);
}

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  // Um resource recarregado nao recebe playerConnect dos jogadores online.
  // Reaplica a casa e reabre o Chapeu para quem ainda nao escolheu.
  for (const player of PlayerManager.getAll()) {
    const profile = core.ensureProfile(player);
    if (profile.house) {
      player.house = profile.house;
    } else {
      scheduleSorting(player);
    }
  }

  console.log(`[${RESOURCE_NAME}] pronto. Casas: ${HOUSE_IDS.join(", ")}.`);
});

Events.on("playerConnect", (player) => {
  // Garante o perfil cedo para que a escolha esteja pronta no loadingFinished.
  core.ensureProfile(player);
});

Events.on("worldReady", (player) => {
  const profile = core.ensureProfile(player);
  if (profile.house) player.house = profile.house;
});

Events.on("loadingFinished", (player) => {
  const profile = core.ensureProfile(player);

  if (profile.house) {
    player.house = profile.house;
    return;
  }

  scheduleSorting(player);
});

Events.onClient("hcrp-houses:select", (player, payload) => {
  if (!payload || typeof payload !== "object") return;

  const choice = /** @type {{ house?: unknown }} */ (payload);
  if (typeof choice.house !== "string") return;
  if (!HOUSE_IDS.includes(choice.house)) {
    reject(player, "Casa invalida.");
    return;
  }

  const house = /** @type {"Gryffindor"|"Hufflepuff"|"Ravenclaw"|"Slytherin"} */ (choice.house);
  const profile = core.ensureProfile(player);

  if (profile.house) {
    reject(player, "Voce ja foi sorteado(a). Sua casa e definitiva.");
    return;
  }

  if (!core.setHouse(player, house)) {
    reject(player, "Nao foi possivel salvar sua casa. Tente novamente.");
    return;
  }

  // player.house e a casa nativa do ArcaneMP: vestes, dormitorios e portas.
  player.house = house;

  const info = houseById(house);
  player.emit("hcrp-houses:close", JSON.stringify({ house }));

  Chat.sendToAll(`O Chapeu Seletor enviou ${player.nickname} para ${info ? info.name : house}!`, {
    author: "Chapeu Seletor",
    color: info ? info.chatColor : 0xffd700ff,
  });

  Chat.sendToPlayer(
    player,
    `Sua casa e ${info ? info.name : house}. Use /casa para consultar e /casas para ver os pontos.`,
    { author: "Chapeu Seletor", color: info ? info.chatColor : 0xffd700ff }
  );

  console.log(`[${RESOURCE_NAME}] ${player.nickname} (${player.accountId || "sem accountId"}) escolheu ${house}.`);
});

Events.on("chatCommand", (player, message, command, args) => {
  const cmd = command.toLowerCase();

  if (cmd === "chapeu") {
    const profile = core.ensureProfile(player);
    if (profile.house) {
      const info = houseById(profile.house);
      Chat.sendToPlayer(player, `Voce ja pertence a ${info ? info.name : profile.house}.`, {
        author: "Chapeu Seletor",
        color: info ? info.chatColor : 0xffd700ff,
      });
      return;
    }
    openSorting(player);
    return;
  }

  if (cmd === "casa") {
    const profile = core.ensureProfile(player);
    if (!profile.house) {
      Chat.sendToPlayer(player, "Voce ainda nao foi sorteado(a). Use /chapeu.", {
        author: "Chapeu Seletor",
        color: 0xffd700ff,
      });
      return;
    }
    const info = houseById(profile.house);
    Chat.sendToPlayer(player, `Sua casa: ${info ? info.name : profile.house}.`, {
      author: "Chapeu Seletor",
      color: info ? info.chatColor : 0xffd700ff,
    });
  }
});
