/**
 * hcrp-hud (servidor)
 * ------------------------------------------------------------------
 * Sincroniza dados autoritativos para a HUD permanente do Eldoria RP:
 *   - personagem (nome, casa, galeoes, fome, sede, atalhos 5-8)
 *   - mundo RP (hora, minuto, dia, mes, ano, online e cadastrados)
 *   - distancias reais de voz por tier
 *   - decaimento periodico de fome e sede e restauracao ao reviver
 */

const RESOURCE_NAME = "hcrp-hud";

/** @type {any} */
const core = Imports.get("hcrp-core").store;
/** @type {any} */
const economy = Imports.get("hcrp-economy").economy;
/** @type {any} */
const escmenu = Imports.get("hcrp-escmenu").escmenu;

const ITEM_ICONS = {
  pocao_cura: "flask",
  cerveja_amanteigada: "mug",
  doce_abelha: "candy",
  agua_fresca: "water",
  pao_hogwarts: "bread",
  pergaminho_coruja: "scroll",
  caldeirao_estanho: "cauldron",
  livro_feiticos: "book",
  uniforme_sob_medida: "shirt",
  pena_fenix: "feather",
};

/** @type {Set<number>} */
const readyPlayers = new Set();
/** @type {Set<number>} */
const diedPlayers = new Set();
/** @type {Map<number, { hunger: boolean, thirst: boolean }>} */
const criticalAlerted = new Map();
/** @type {Set<number>} */
const starvingPlayers = new Set();

/** @type {any} */
let worldSyncTimer = null;
/** @type {any} */
let needsDecayTimer = null;
/** @type {string} */
let lastWorldKey = "";

/**
 * @param {string} itemId
 * @param {any} catalogItem
 * @returns {string}
 */
function resolveItemIcon(itemId, catalogItem) {
  if (ITEM_ICONS[/** @type {keyof typeof ITEM_ICONS} */ (itemId)]) {
    return ITEM_ICONS[/** @type {keyof typeof ITEM_ICONS} */ (itemId)];
  }
  if (!catalogItem) return "star";
  if (catalogItem.thirstRestore > 0) return "water";
  if (catalogItem.hungerRestore > 0) return "bread";
  if (catalogItem.effect === "heal") return "flask";
  return "star";
}

/**
 * Resolve os quatro atalhos rapidos (teclas 5 a 8) do inventario RP.
 * @param {Player} player
 * @param {Record<string, number>} ownedItems
 * @returns {Array<{ itemId: string, name: string, icon: string, quantity: number } | null>}
 */
function resolveTopShortcuts(player, ownedItems) {
  let shortcuts = [null, null, null, null];
  try {
    if (escmenu && typeof escmenu.getShortcuts === "function") {
      const raw = escmenu.getShortcuts(player);
      if (Array.isArray(raw)) shortcuts = [raw[0] || null, raw[1] || null, raw[2] || null, raw[3] || null];
    }
  } catch {
    shortcuts = [null, null, null, null];
  }

  const catalog = economy && typeof economy.getCatalog === "function" ? economy.getCatalog() : [];
  const catalogById = new Map(catalog.map((item) => [item.id, item]));

  return shortcuts.map((itemId) => {
    if (typeof itemId !== "string" || !itemId) return null;
    // Item nativo (vassoura, montaria, pocao do jogo): o hcrp-escmenu sabe descrever.
    if (itemId.startsWith("native:")) {
      let info = null;
      try {
        info = escmenu && typeof escmenu.describeShortcut === "function" ? escmenu.describeShortcut(player, itemId) : null;
      } catch {
        info = null;
      }
      if (!info) return null;
      return {
        itemId,
        name: info.name,
        icon: /broom/i.test(itemId) ? "broom" : "star",
        quantity: info.quantity,
        nativeId: info.nativeId,
        art: info.art,
      };
    }
    const qty = Math.trunc(Number(ownedItems[itemId]) || 0);
    if (qty <= 0) return null;
    const item = catalogById.get(itemId) || null;
    return {
      itemId,
      name: item ? item.name : itemId,
      icon: resolveItemIcon(itemId, item),
      quantity: qty,
      // Mesmo icone do jogo do inventario (nativeIcon do catalogo ou a criatura da montaria).
      nativeId: item && item.nativeIcon ? item.nativeIcon : item && item.effect === "mount" && item.mountId ? item.mountId : undefined,
      art: item && item.effect === "mount" ? (item.mountKind === "broom" ? "broom" : "mount") : item && item.consumable ? "potion" : undefined,
    };
  });
}

/**
 * @param {Player} player
 * @returns {object}
 */
function buildPlayerPayload(player) {
  const profile = core.ensureProfile(player);
  const owned = profile.items && typeof profile.items === "object" ? profile.items : {};

  let voiceRange = 15;
  let voiceTier = 1;
  try {
    voiceTier = Voice.getPlayerTier(player);
    voiceRange = Voice.getPlayerRange(player);
  } catch {
    voiceTier = 1;
    voiceRange = 15;
  }

  return {
    name: profile.nickname || player.nickname || "Estudante",
    house: profile.house || player.house || null,
    galleons: Math.trunc(Number(profile.galleons) || 0),
    hunger: Math.trunc(Number(profile.hunger ?? 100)),
    thirst: Math.trunc(Number(profile.thirst ?? 100)),
    shortcuts: resolveTopShortcuts(player, owned),
    voiceTier,
    voiceRange,
  };
}

/**
 * @param {number} [onlineOverride]
 * @returns {{ hour: number, minute: number, day: number, month: number, year: number, onlineCount: number, registeredCount: number, voiceRanges: number[] }}
 */
function buildWorldPayload(onlineOverride) {
  const onlineCount =
    typeof onlineOverride === "number" ? Math.max(0, onlineOverride) : World.getPlayerCount();
  const registeredCount = Math.max(onlineCount, Number(core.getRegisteredCount()) || 0);

  let voiceRanges = [3, 15, 25];
  try {
    voiceRanges = [Voice.getTierRange(0), Voice.getTierRange(1), Voice.getTierRange(2)];
  } catch {
    voiceRanges = [3, 15, 25];
  }

  return {
    hour: World.hour,
    minute: World.minute,
    day: World.day,
    month: World.month,
    year: World.year,
    onlineCount,
    registeredCount,
    voiceRanges,
  };
}

/**
 * @param {any} world
 * @returns {string}
 */
function worldKey(world) {
  return `${world.hour}:${world.minute}|${world.day}/${world.month}/${world.year}|${world.onlineCount}/${world.registeredCount}|${world.voiceRanges.join(",")}`;
}

/**
 * @param {Player} player
 */
function sendPlayerState(player) {
  if (!player || !player.connected || !readyPlayers.has(player.id)) return;
  try {
    player.emit("hcrp-hud:player", JSON.stringify(buildPlayerPayload(player)));
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao enviar estado do jogador para #${player.id}.`, error);
  }
}

/**
 * @param {Player} player
 */
function sendFullState(player) {
  if (!player || !player.connected) return;
  const world = buildWorldPayload();
  lastWorldKey = worldKey(world);
  try {
    player.emit("hcrp-hud:state", JSON.stringify({ player: buildPlayerPayload(player), world }));
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao enviar estado completo para #${player.id}.`, error);
  }
}

/**
 * @param {number} [onlineOverride]
 */
function broadcastWorldIfChanged(onlineOverride) {
  const world = buildWorldPayload(onlineOverride);
  const key = worldKey(world);
  if (key === lastWorldKey) return;
  lastWorldKey = key;

  const json = JSON.stringify(world);
  for (const player of PlayerManager.getAll()) {
    if (!player.connected || !readyPlayers.has(player.id)) continue;
    try {
      player.emit("hcrp-hud:world", json);
    } catch {
      // Jogador pode estar saindo neste tick.
    }
  }
}

/**
 * Envia aviso discreto no chat uma vez ao entrar em estado critico (<= 15).
 * @param {Player} player
 * @param {number} hunger
 * @param {number} thirst
 */
function checkCriticalWarnings(player, hunger, thirst) {
  let state = criticalAlerted.get(player.id);
  if (!state) {
    state = { hunger: false, thirst: false };
    criticalAlerted.set(player.id, state);
  }

  if (hunger <= 15 && !state.hunger) {
    state.hunger = true;
    Chat.sendToPlayer(player, "Voce esta com muita fome. Alimente-se assim que possivel.", {
      author: "Eldoria RP",
      color: 0xe68b4eff,
    });
  } else if (hunger > 20) {
    state.hunger = false;
  }

  if (thirst <= 15 && !state.thirst) {
    state.thirst = true;
    Chat.sendToPlayer(player, "Voce esta com muita sede. Beba agua ou outra bebida.", {
      author: "Eldoria RP",
      color: 0xe68b4eff,
    });
  } else if (thirst > 20) {
    state.thirst = false;
  }
}

/**
 * Desliga a recuperacao natural quando fome e sede estao zeradas e a religa
 * assim que o jogador come ou bebe. O dano em si e aplicado pelo cliente.
 * @param {Player} player
 * @param {number} hunger
 * @param {number} thirst
 */
function updateStarvationState(player, hunger, thirst) {
  const starving = hunger <= 0 && thirst <= 0;
  const wasStarving = starvingPlayers.has(player.id);
  if (starving === wasStarving) return;

  if (starving) {
    starvingPlayers.add(player.id);
    try {
      player.setHealthRecovery(false);
    } catch {
      // API indisponivel; o cliente ainda tenta aplicar o dano.
    }
  } else {
    starvingPlayers.delete(player.id);
    try {
      player.setHealthRecovery(true);
    } catch {
      // Ignora.
    }
  }
}

function runNeedsDecayTick() {
  const cfg = core.getConfig();
  const needsCfg = cfg && cfg.needs ? cfg.needs : { hungerDecay: 1, thirstDecay: 2 };
  const hungerDecay = Math.max(0, Math.trunc(Number(needsCfg.hungerDecay) || 0));
  const thirstDecay = Math.max(0, Math.trunc(Number(needsCfg.thirstDecay) || 0));

  if (hungerDecay === 0 && thirstDecay === 0) return;

  for (const player of PlayerManager.getAll()) {
    if (!player.connected || player.isDead()) continue;

    if (hungerDecay > 0) core.addHunger(player, -hungerDecay);
    if (thirstDecay > 0) core.addThirst(player, -thirstDecay);

    const needs = core.getNeeds(player);
    checkCriticalWarnings(player, needs.hunger, needs.thirst);
    updateStarvationState(player, needs.hunger, needs.thirst);
  }
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.onClient("hcrp-hud:ready", (player) => {
  readyPlayers.add(player.id);
  sendFullState(player);
});

Events.on("playerConnect", () => {
  broadcastWorldIfChanged();
});

Events.on("playerDisconnect", (player) => {
  readyPlayers.delete(player.id);
  diedPlayers.delete(player.id);
  criticalAlerted.delete(player.id);
  starvingPlayers.delete(player.id);

  // World.getPlayerCount() ainda pode contar o jogador durante o evento de saida.
  const remaining = PlayerManager.getAll().filter((p) => p.connected && p.id !== player.id).length;
  broadcastWorldIfChanged(remaining);
});

Events.on("playerDied", (player) => {
  diedPlayers.add(player.id);
});

Events.on("playerDownedEnded", (player) => {
  if (!diedPlayers.has(player.id)) return;
  diedPlayers.delete(player.id);
  if (typeof core.restoreNeedsOnRevive === "function") {
    core.restoreNeedsOnRevive(player, 50);
  }
  if (starvingPlayers.delete(player.id)) {
    try {
      player.setHealthRecovery(true);
    } catch {
      // Ignora.
    }
  }
});

Events.on("hcrp-core:profileChanged", (rawPlayer) => {
  const player = /** @type {Player} */ (rawPlayer);
  if (!player || !player.connected) return;
  const needs = core.getNeeds(player);
  checkCriticalWarnings(player, needs.hunger, needs.thirst);
  updateStarvationState(player, needs.hunger, needs.thirst);
  sendPlayerState(player);
});

Events.on("hcrp-escmenu:shortcutsChanged", (rawPlayer) => {
  const player = /** @type {Player} */ (rawPlayer);
  if (!player || !player.connected) return;
  sendPlayerState(player);
});

Events.on("playerVoiceTierChange", (player) => {
  if (!player || !player.connected) return;
  sendPlayerState(player);
});

Events.onClient("hcrp-hud:doors:report", (player, payload) => {
  if (!player || !player.connected || !payload || typeof payload !== "object") return;
  const data = /** @type {any} */ (payload);
  const locked = Array.isArray(data.locked) ? data.locked : [];
  const held = Array.isArray(data.held) ? data.held : [];

  if (locked.length > 0) {
    const doors = locked
      .slice(0, 12)
      .map((rawDoor) => {
        const door = rawDoor && typeof rawDoor === "object" ? rawDoor : {};
        const level =
          typeof door.lockLevel === "number" || typeof door.lockLevel === "string"
            ? door.lockLevel
            : "-";
        return `${door.name || "?"} [nivel ${level}, ${door.dist ?? "?"}cm, id=${door.id || "-"}]`;
      })
      .join("; ");
    console.log(`[${RESOURCE_NAME}] Portas ainda trancadas perto de ${player.nickname}: ${doors}`);
  }

  if (held.length > 0) {
    console.log(
      `[${RESOURCE_NAME}] Estado de portas mantido pelo servidor para ${player.nickname}: ${JSON.stringify(held)}`,
    );
  }
});

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  const cfg = core.getConfig();
  const intervalMs = Math.max(5000, Math.trunc(Number(cfg?.needs?.tickIntervalMs) || 60000));

  worldSyncTimer = setInterval(() => broadcastWorldIfChanged(), 2000);
  needsDecayTimer = setInterval(runNeedsDecayTick, intervalMs);

  console.log(`[${RESOURCE_NAME}] pronto. Decaimento de fome/sede a cada ${Math.round(intervalMs / 1000)}s.`);
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  if (worldSyncTimer) {
    clearInterval(worldSyncTimer);
    worldSyncTimer = null;
  }
  if (needsDecayTimer) {
    clearInterval(needsDecayTimer);
    needsDecayTimer = null;
  }
  for (const player of PlayerManager.getAll()) {
    if (!starvingPlayers.has(player.id)) continue;
    try {
      player.setHealthRecovery(true);
    } catch {
      // Ignora.
    }
  }
  starvingPlayers.clear();
  readyPlayers.clear();
  diedPlayers.clear();
  criticalAlerted.clear();
});
