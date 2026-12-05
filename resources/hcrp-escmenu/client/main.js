/**
 * hcrp-escmenu (cliente)
 * ------------------------------------------------------------------
 * Substitui o Guia de Campo (menu ESC) por uma Web View propria.
 *   - segura o menu nativo fechado (Game.setPauseMenuEnabled);
 *   - abre/fecha a nossa interface com ESC;
 *   - envia ao servidor apenas dados reais do cliente (magias, XP,
 *     desafios) para completar o mural.
 */

const RESOURCE_NAME = "hcrp-escmenu";
const UI_URL = "fw://resources/hcrp-escmenu/ui/index.html";

/** @type {number|null} */
let view = null;
/** @type {unknown} */
let pendingSnapshot = null;
/** @type {string|null} */
let portraitData = null;
/** @type {any} */
let portraitTimer = null;

// Liberamos o menu do Field Guide para que o hotkey do mapa (pagina "map") abra.
// O ESC continua sendo capturado pelo bind do proprio menu (abaixo).
try {
  Game.setPauseMenuEnabled(true);
} catch (error) {
  console.warn(`[${RESOURCE_NAME}] Nao foi possivel liberar o menu ESC nativo.`, error);
}

// Missoes ficam desativadas no servidor: esconde a pagina do Guia de Campo.
try {
  Game.setMenuPageEnabled("quests", false);
} catch (error) {
  console.warn(`[${RESOURCE_NAME}] Nao foi possivel desativar a pagina de missoes.`, error);
}

/**
 * Dados que so o cliente conhece: conjuntos de magias, progressao e desafios.
 * @returns {object}
 */
function collectClientData() {
  /** @type {Array<{ index: number, current: boolean, slots: Array<string|null> }>} */
  const loadouts = [];
  let currentLoadout = -1;
  try {
    const current = Spells.currentLoadout();
    currentLoadout = typeof current === "number" ? current : -1;
  } catch {
    currentLoadout = -1;
  }

  for (let index = 0; index < 4; index += 1) {
    try {
      const state = Spells.loadout(index);
      if (state) {
        loadouts.push({
          index: state.index,
          current: state.index === currentLoadout,
          slots: state.slots.map((slot) => (typeof slot === "string" && slot ? slot : null)),
        });
      }
    } catch {
      // Conjunto ainda nao liberado ou QuickActionManager ausente.
    }
  }

  let progression = { level: -1, points: -1, bounds: null };
  try {
    const level = Progression.getLevel();
    const points = Progression.getPoints();
    const bounds = level > 0 ? Progression.getLevelBounds(level) : null;
    progression = { level, points, bounds };
  } catch {
    // Progression indisponivel antes do mundo carregar.
  }

  let challenges = { total: 0, complete: 0, unclaimed: 0 };
  try {
    const list = FieldGuide.challenges();
    if (Array.isArray(list)) {
      challenges = {
        total: list.length,
        complete: list.filter((entry) => entry.complete).length,
        unclaimed: list.reduce((sum, entry) => sum + (Number(entry.unclaimedRewards) || 0), 0),
      };
    }
  } catch {
    // Guia de Campo ainda nao abriu.
  }

  let talentPoints = -1;
  try {
    talentPoints = Talents.getPoints();
  } catch {
    talentPoints = -1;
  }

  let worldLevel = "";
  try {
    worldLevel = World.currentLevelName();
  } catch {
    worldLevel = "";
  }

  return {
    spells: { loadouts, current: currentLoadout },
    progression,
    challenges,
    talentPoints,
    worldLevel,
  };
}

function requestSnapshot() {
  Events.emitServer("hcrp-escmenu:request", collectClientData());
}

/**
 * Captura o retrato real do personagem e entrega como data: URI para a UI.
 * A captura e multi-frame; consultamos o resultado por alguns segundos.
 */
function ensurePortrait() {
  if (view === null) return;
  if (portraitData) {
    sendToView("hcrp-escmenu:portrait", { image: portraitData });
    return;
  }
  if (portraitTimer !== null) return;

  let queued = false;
  try {
    queued = Portrait.capture({ subjectId: 0, framing: "bust", size: 240, matte: true });
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Retrato indisponivel.`, error);
  }
  if (!queued) return;

  let attempts = 0;
  portraitTimer = setInterval(() => {
    attempts += 1;
    try {
      if (!Portrait.busy()) {
        const image = Portrait.lastImage(2 * 1024 * 1024);
        if (typeof image === "string" && image.startsWith("data:image")) {
          portraitData = image;
          sendToView("hcrp-escmenu:portrait", { image });
        }
        clearInterval(portraitTimer);
        portraitTimer = null;
        return;
      }
    } catch {
      clearInterval(portraitTimer);
      portraitTimer = null;
      return;
    }
    if (attempts >= 20) {
      clearInterval(portraitTimer);
      portraitTimer = null;
    }
  }, 150);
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

function destroyView() {
  if (view !== null) {
    try {
      Web.destroyView(view);
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao fechar o menu ESC.`, error);
    }
  }
  view = null;
  pendingSnapshot = null;
  if (portraitTimer !== null) {
    clearInterval(portraitTimer);
    portraitTimer = null;
  }
  Events.emit("hcrp-escmenu:visibility", false);
}

function openMenu() {
  if (view !== null) {
    requestSnapshot();
    ensurePortrait();
    try {
      Web.focusView(view, true);
      Web.showView(view);
      Events.emit("hcrp-escmenu:visibility", true);
    } catch {
      // A view sera recriada no proximo ESC se tiver sido fechada.
    }
    return;
  }

  try {
    view = Web.createView(UI_URL, { focus: true, zIndex: 140 });
    Events.emit("hcrp-escmenu:visibility", true);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel abrir o menu ESC.`, error);
    Game.notify("Nao foi possivel abrir o menu.");
    view = null;
    return;
  }

  Web.on(view, "hcrp-escmenu:ready", () => {
    requestSnapshot();
    ensurePortrait();
    if (pendingSnapshot !== null) {
      sendToView("hcrp-escmenu:data", pendingSnapshot);
    }
  });

  Web.on(view, "hcrp-escmenu:refresh", () => {
    requestSnapshot();
  });

  Web.on(view, "hcrp-escmenu:close", () => {
    destroyView();
  });

  Web.on(view, "hcrp-escmenu:ticket", (data) => {
    if (!data || typeof data !== "object") return;
    Events.emitServer("hcrp-escmenu:ticket", {
      subject: /** @type {any} */ (data).subject,
      message: /** @type {any} */ (data).message,
      client: collectClientData(),
    });
  });

  Web.on(view, "hcrp-escmenu:inventory", (data) => {
    if (!data || typeof data !== "object") return;
    const payload = /** @type {any} */ (data);
    Events.emitServer("hcrp-escmenu:inventory", {
      action: payload.action,
      itemId: payload.itemId,
      slot: payload.slot,
      client: collectClientData(),
    });
  });
}

Events.on("hcrp-escmenu:data", (payload) => {
  pendingSnapshot = payload;
  sendToView("hcrp-escmenu:data", payload);
});

Events.on("hcrp-escmenu:ticketResult", (payload) => {
  sendToView("hcrp-escmenu:ticketResult", payload);
});

Events.on("hcrp-escmenu:actionResult", (payload) => {
  sendToView("hcrp-escmenu:actionResult", payload);
});

function toggleMenu() {
  if (view !== null) {
    destroyView();
    return;
  }
  openMenu();
}

Events.on("hcrp-escmenu:toggle", toggleMenu);

// O runtime aceita nomes fisicos de tecla; tentamos as duas grafias usuais.
let escBound = false;
for (const keyName of ["escape", "esc"]) {
  try {
    if (Key.bind(keyName, "down", toggleMenu)) {
      escBound = true;
      break;
    }
  } catch {
    // Tenta o proximo nome.
  }
}
if (!escBound) {
  console.warn(`[${RESOURCE_NAME}] Nao foi possivel vincular ESC.`);
}

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  destroyView();
  try {
    Game.setPauseMenuEnabled(true);
    Game.setMenuPageEnabled("quests", true);
    Key.unbind("escape");
    Key.unbind("esc");
  } catch {
    // O runtime ja libera as travas ao parar o resource.
  }
});
