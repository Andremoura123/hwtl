/**
 * hcrp-escmenu (cliente)
 * ------------------------------------------------------------------
 * Substitui o Guia de Campo (menu ESC) por uma Web View propria.
 *   - bloqueia as abas nativas do Guia de Campo (so o mapa fica, na tecla M)
 *     e as telas nativas de T e Tab;
 *   - abre/fecha a nossa interface com ESC, e com I direto no inventario;
 *   - libera as Configuracoes nativas so quando o jogador pede pelo menu;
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

// ---------------------------------------------------------------------------
// Interfaces nativas
// ---------------------------------------------------------------------------
// O Guia de Campo nativo continua ligado so para o MAPA (tecla M). Todas as
// outras abas ficam bloqueadas; Configuracoes so e liberada por um instante,
// quando o jogador pede pelo botao da nossa pagina de configuracoes.
// Inventario (I) e ESC sao do nosso menu. T (editor de magias) e Tab (roda de
// ferramentas) ficam bloqueados.

/** Abas do Guia de Campo que o jogador nunca acessa. */
const BLOCKED_PAGES = /** @type {const} */ ([
  "inventory",
  "gear",
  "talents",
  "quests",
  "mail",
  "collections",
  "challenges",
]);

/**
 * @param {string} label
 * @param {() => void} action
 */
function tryNative(label, action) {
  try {
    action();
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao ${label}.`, error);
  }
}

/**
 * Modo normal: so o mapa liberado. Modo configuracoes: so Configuracoes liberada.
 * @param {"map"|"settings"} mode
 */
function applyNativePages(mode) {
  tryNative("ajustar a aba Mapa", () => Game.setMenuPageEnabled("map", mode === "map"));
  tryNative("ajustar a aba Configuracoes", () => Game.setMenuPageEnabled("settings", mode === "settings"));
}

tryNative("liberar o Guia de Campo", () => Game.setPauseMenuEnabled(true));
for (const page of BLOCKED_PAGES) {
  tryNative(`bloquear a aba ${page}`, () => Game.setMenuPageEnabled(page, false));
}
applyNativePages("map");
tryNative("bloquear o editor de magias (T)", () => Game.setActionScreenEnabled(false));
tryNative("bloquear a roda de ferramentas (Tab)", () => Game.setToolWheelEnabled(false));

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

/**
 * Pagina pedida antes da UI ficar pronta (ex.: tecla I abre direto no inventario).
 * @type {string|null}
 */
let pendingPage = null;

/**
 * @param {string} [page] Pagina para abrir direto; sem ela abre no mural.
 */
function openMenu(page) {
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
    if (page) sendToView("hcrp-escmenu:page", { page });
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
  pendingPage = page || null;

  Web.on(view, "hcrp-escmenu:ready", () => {
    requestSnapshot();
    ensurePortrait();
    if (pendingSnapshot !== null) {
      sendToView("hcrp-escmenu:data", pendingSnapshot);
    }
    if (pendingPage !== null) {
      sendToView("hcrp-escmenu:page", { page: pendingPage });
      pendingPage = null;
    }
  });

  Web.on(view, "hcrp-escmenu:nativeSettings", () => {
    armNativeSettings();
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

// ---------------------------------------------------------------------------
// Teclas: ESC, I e M
// ---------------------------------------------------------------------------
// O ESC normalmente fica "engolido" (o jogo nao ve a tecla) e abre o nosso
// menu. Enquanto uma tela nativa esta aberta (mapa ou configuracoes), o ESC
// e devolvido ao jogo para que ele feche essa tela.
//
// A API nao avisa quando o Guia de Campo nativo abre ou fecha, entao o estado
// e acompanhado pelas teclas. Se o jogador fechar a tela de outro jeito
// (clique em "Voltar", viagem rapida), o estado volta ao normal assim que o
// personagem se mexer.

/** @type {string|null} */
let escKeyName = null;
let escSwallowed = false;

/**
 * "none": nenhuma tela nativa aberta (ESC abre o nosso menu).
 * "map": mapa nativo aberto pela tecla M.
 * "settingsArmed": botao de configuracoes clicado, esperando o ESC.
 * "settings": configuracoes nativas abertas.
 * @type {"none"|"map"|"settingsArmed"|"settings"}
 */
let nativeState = "none";
/** @type {any} */
let nativeWatchTimer = null;
/** @type {any} */
let nativeArmTimer = null;
/** @type {{ x: number, y: number, z: number }|null} */
let nativeAnchor = null;

/** Distancia (cm) que o personagem precisa andar para considerarmos a tela nativa fechada. */
const NATIVE_MOVE_RESET_CM = 300;
/** Tempo para o jogador apertar ESC depois de clicar em "Configuracoes do jogo". */
const NATIVE_SETTINGS_ARM_MS = 15000;

/**
 * @param {boolean} swallowed
 */
function setEscSwallowed(swallowed) {
  if (escKeyName === null || escSwallowed === swallowed) return;
  const keyName = escKeyName;
  tryNative(swallowed ? "bloquear o ESC no jogo" : "devolver o ESC ao jogo", () =>
    Game.setKeySwallowed(keyName, swallowed)
  );
  escSwallowed = swallowed;
}

function readLocalPosition() {
  try {
    const pos = LocalPlayer.getPosition();
    return pos && Number.isFinite(pos.x) ? { x: pos.x, y: pos.y, z: pos.z } : null;
  } catch {
    return null;
  }
}

function stopNativeTimers() {
  if (nativeWatchTimer !== null) {
    clearInterval(nativeWatchTimer);
    nativeWatchTimer = null;
  }
  if (nativeArmTimer !== null) {
    clearTimeout(nativeArmTimer);
    nativeArmTimer = null;
  }
  nativeAnchor = null;
}

/** Reseta o estado se o personagem andar: a tela nativa ja foi fechada. */
function watchNativeClose() {
  stopNativeTimers();
  nativeAnchor = readLocalPosition();
  nativeWatchTimer = setInterval(() => {
    const pos = readLocalPosition();
    if (!pos) return;
    if (!nativeAnchor) {
      nativeAnchor = pos;
      return;
    }
    const moved = Math.hypot(pos.x - nativeAnchor.x, pos.y - nativeAnchor.y, pos.z - nativeAnchor.z);
    if (moved > NATIVE_MOVE_RESET_CM) leaveNative();
  }, 500);
}

/** Volta ao modo normal: so o mapa liberado e ESC com o nosso menu. */
function leaveNative() {
  nativeState = "none";
  stopNativeTimers();
  // Espera a tecla que fechou a tela chegar ao jogo antes de engolir o ESC
  // de novo e trocar as abas liberadas.
  setTimeout(() => {
    if (nativeState !== "none") return;
    applyNativePages("map");
    setEscSwallowed(true);
  }, 150);
}

/** Botao "Configuracoes do jogo": libera so Configuracoes e pede o ESC. */
function armNativeSettings() {
  destroyView();
  stopNativeTimers();
  applyNativePages("settings");
  setEscSwallowed(false);
  nativeState = "settingsArmed";
  Game.notify("Pressione ESC para abrir as configuracoes do jogo.");
  nativeArmTimer = setTimeout(() => {
    if (nativeState !== "settingsArmed") return;
    leaveNative();
    Game.notify("Tempo esgotado. Abra o menu e clique em Configuracoes do jogo de novo.");
  }, NATIVE_SETTINGS_ARM_MS);
}

function onEscPressed() {
  switch (nativeState) {
    case "map":
    case "settings":
      // Este ESC chega ao jogo e fecha a tela nativa.
      leaveNative();
      return;
    case "settingsArmed":
      // Este ESC chega ao jogo e abre o Guia so com Configuracoes.
      nativeState = "settings";
      watchNativeClose();
      return;
    default:
      toggleMenu();
  }
}

function onMapKeyPressed() {
  // Com o nosso menu aberto a UI tem o foco e esta tecla nem chega aqui.
  if (view !== null) return;
  if (nativeState === "none") {
    nativeState = "map";
    setEscSwallowed(false);
    watchNativeClose();
  } else if (nativeState === "map") {
    // M de novo fecha o mapa nativo.
    leaveNative();
  }
}

function onInventoryKeyPressed() {
  // Com uma tela nativa aberta, I nao faz nada (a aba Inventario nativa esta bloqueada).
  if (nativeState !== "none") return;
  openMenu("inventario");
}

// O runtime aceita nomes fisicos de tecla; tentamos as duas grafias usuais.
for (const keyName of ["escape", "esc"]) {
  try {
    if (Key.bind(keyName, "down", onEscPressed)) {
      escKeyName = keyName;
      break;
    }
  } catch {
    // Tenta o proximo nome.
  }
}
if (escKeyName === null) {
  console.warn(`[${RESOURCE_NAME}] Nao foi possivel vincular ESC.`);
} else {
  // Tira o ESC do jogo: sem isso o Guia de Campo nativo abria junto, atras do nosso menu.
  setEscSwallowed(true);
}

tryNative("vincular a tecla I", () => Key.bind("i", "down", onInventoryKeyPressed));
// A aba Inventario nativa ja esta bloqueada; engolir o I garante que o jogo nao reaja.
tryNative("bloquear o I no jogo", () => Game.setKeySwallowed("i", true));
// O M NAO e engolido: o jogo precisa dele para abrir e fechar o mapa nativo.
tryNative("vincular a tecla M", () => Key.bind("m", "down", onMapKeyPressed));

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  destroyView();
  stopNativeTimers();
  // O runtime ja libera estas travas ao parar o resource; desfazemos por garantia.
  tryNative("restaurar o Guia de Campo", () => {
    Game.setPauseMenuEnabled(true);
    for (const page of BLOCKED_PAGES) Game.setMenuPageEnabled(page, true);
    Game.setMenuPageEnabled("map", true);
    Game.setMenuPageEnabled("settings", true);
    Game.setActionScreenEnabled(true);
    Game.setToolWheelEnabled(true);
  });
  tryNative("liberar as teclas", () => {
    if (escKeyName !== null) Game.setKeySwallowed(escKeyName, false);
    Game.setKeySwallowed("i", false);
    Key.unbind("escape");
    Key.unbind("esc");
    Key.unbind("i");
    Key.unbind("m");
  });
});
