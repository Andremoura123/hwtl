/**
 * hcrp-admin (cliente)
 * ------------------------------------------------------------------
 * Faz a ponte entre a Web View do painel admin e o servidor, alem de
 * aplicar comandos de magias (Spells) no cliente alvo quando o servidor ordena.
 */

const RESOURCE_NAME = "hcrp-admin";
const UI_URL = "fw://resources/hcrp-admin/ui/index.html";

/** @type {number|null} */
let view = null;
/** @type {unknown} */
let pendingSnapshot = null;

function destroyView() {
  if (view !== null) {
    try {
      Web.destroyView(view);
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao fechar o painel admin.`, error);
    }
  }
  view = null;
  pendingSnapshot = null;
}

/**
 * @param {string} eventName
 * @param {unknown} data
 */
function sendToView(eventName, data) {
  if (view === null) return;
  try {
    Web.emit(view, eventName, data);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao enviar '${eventName}' para a UI.`, error);
  }
}

function reportSpellState() {
  try {
    const currentLoadout = Spells.currentLoadout();
    const loadouts = [];
    for (let i = 0; i < 4; i += 1) {
      const state = Spells.loadout(i);
      if (state) {
        loadouts.push({ index: state.index, slots: state.slots });
      }
    }
    Events.emitServer("hcrp-admin:reportSpellState", {
      currentLoadout,
      loadouts,
    });
  } catch {
    // O jogador pode ainda nao ter o QuickActionManager pronto.
  }
}

// Tela de morte (hcrp-death): fecha o painel e recusa abrir ate levantar.
let deathLocked = false;
Events.on("hcrp-death:locked", (value) => {
  deathLocked = Boolean(value);
  if (deathLocked && view !== null) destroyView();
});

Events.on("hcrp-admin:open", (payload) => {
  if (deathLocked) return;
  pendingSnapshot = payload;

  if (view !== null) {
    sendToView("hcrp-admin:snapshot", pendingSnapshot);
    return;
  }

  try {
    view = Web.createView(UI_URL, { focus: true, zIndex: 130 });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel abrir o painel admin.`, error);
    Game.notify("Nao foi possivel abrir o painel admin.");
    view = null;
    return;
  }

  Web.on(view, "hcrp-admin:ready", () => {
    if (pendingSnapshot !== null) {
      sendToView("hcrp-admin:snapshot", pendingSnapshot);
    }
  });

  Web.on(view, "hcrp-admin:action", (data) => {
    if (!data || typeof data !== "object") return;
    Events.emitServer("hcrp-admin:action", data);
  });

  Web.on(view, "hcrp-admin:close", () => {
    destroyView();
  });
});

Events.on("hcrp-admin:snapshot", (payload) => {
  pendingSnapshot = payload;
  sendToView("hcrp-admin:snapshot", payload);
});

Events.on("hcrp-admin:catalogResults", (payload) => {
  sendToView("hcrp-admin:catalogResults", payload);
});

Events.on("hcrp-admin:actionResult", (payload) => {
  sendToView("hcrp-admin:actionResult", payload);
  if (payload && typeof payload === "object") {
    const data = /** @type {{ ok?: unknown, message?: unknown }} */ (payload);
    if (typeof data.message === "string" && view === null) {
      Game.notify(data.message);
    }
  }
});

Events.on("hcrp-admin:requestSpellState", () => {
  reportSpellState();
});

Events.on("hcrp-admin:applySpellPolicy", (payload) => {
  if (!payload || typeof payload !== "object") return;
  const data = /** @type {{ lockIds?: unknown, relockIds?: unknown, bonusLoadouts?: unknown }} */ (payload);
  const lockIds = Array.isArray(data.lockIds)
    ? data.lockIds.filter((x) => typeof x === "string")
    : [];
  const relockIds = Array.isArray(data.relockIds)
    ? data.relockIds.filter((x) => typeof x === "string")
    : [];
  const bonusLoadouts =
    typeof data.bonusLoadouts === "number" ? Math.max(0, Math.min(3, Math.trunc(data.bonusLoadouts))) : 0;

  try {
    Spells.setPolicy(lockIds, bonusLoadouts, relockIds);
    reportSpellState();
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao aplicar Spells.setPolicy.`, error);
  }
  applyWandLock(/** @type {any} */ (data).noWand === true);
});

// ---------------------------------------------------------------------------
// Sem varinha (personagem novo ate comprar uma): varinha guardada e nada de
// feitico, mira ou Protego (o Protego fica trancado pela politica de magias).
// ---------------------------------------------------------------------------

let noWand = false;

/** @param {boolean} locked */
function applyWandLock(locked) {
  noWand = locked;
  try {
    LocalPlayer.setCastingEnabled(!locked);
    LocalPlayer.setAimEnabled(!locked);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao travar os feiticos sem varinha.`, error);
  }
  if (locked) stowWand();
}

function stowWand() {
  try {
    if (LocalPlayer.wand.isEquipped()) LocalPlayer.wand.unequip();
  } catch {
    // Sem corpo ainda (carregando).
  }
}

// O jogo pode sacar a varinha sozinho (combate, cena): guarda de novo.
setInterval(() => {
  if (noWand) stowWand();
}, 2000);

Events.on("hcrp-admin:setSpellSlot", (payload) => {
  if (!payload || typeof payload !== "object") return;
  const data = /** @type {{ slot?: unknown, loadoutIndex?: unknown, spellName?: unknown, activate?: unknown }} */ (payload);
  const slot = typeof data.slot === "number" ? Math.trunc(data.slot) : 0;
  const loadoutIndex = typeof data.loadoutIndex === "number" ? Math.trunc(data.loadoutIndex) : 0;
  const spellName = typeof data.spellName === "string" ? data.spellName : null;

  try {
    const ok = Spells.setLoadoutSlot(slot, spellName, loadoutIndex);
    if (!ok) {
      console.warn(`[${RESOURCE_NAME}] Spells.setLoadoutSlot recusou slot ${slot}.`);
    }
    // Equipar sozinho nao basta: o jogador precisa estar no conjunto certo.
    if (data.activate !== false) {
      const switched = Spells.setCurrentLoadout(loadoutIndex);
      if (!switched) {
        console.warn(
          `[${RESOURCE_NAME}] Nao foi possivel ativar o conjunto ${loadoutIndex + 1} (nao liberado?).`
        );
      }
    }
    reportSpellState();
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao aplicar Spells.setLoadoutSlot.`, error);
  }
});

Events.on("hcrp-admin:activateLoadout", (payload) => {
  if (!payload || typeof payload !== "object") return;
  const data = /** @type {{ loadoutIndex?: unknown }} */ (payload);
  const loadoutIndex = typeof data.loadoutIndex === "number" ? Math.trunc(data.loadoutIndex) : 0;

  try {
    const switched = Spells.setCurrentLoadout(loadoutIndex);
    if (!switched) {
      console.warn(`[${RESOURCE_NAME}] Conjunto ${loadoutIndex + 1} nao esta liberado.`);
    }
    reportSpellState();
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao aplicar Spells.setCurrentLoadout.`, error);
  }
});

try {
  Key.bind("F5", "down", () => {
    if (view !== null) {
      destroyView();
      return;
    }
    Events.emitServer("hcrp-admin:requestOpen", {});
  });
} catch (error) {
  console.warn(`[${RESOURCE_NAME}] Nao foi possivel vincular F5.`, error);
}

