/**
 * hcrp-death (cliente)
 * ------------------------------------------------------------------
 * - Tela de morte (Web View em foco, acima de tudo) enquanto o servidor
 *   disser que o jogador esta morto. A UI so desenha e pede acoes; o
 *   servidor valida tudo (tempo, saldo, medbruxos).
 * - Enquanto morto: chat bloqueado e aviso local "hcrp-death:locked" para
 *   os outros resources fecharem/recusarem menus, lojas e atalhos.
 * - Baús no chao: prompt "F Pegar pertences" na mais proxima.
 */

const RESOURCE_NAME = "hcrp-death";
const UI_URL = "fw://resources/hcrp-death/ui/index.html";
const UI_Z_INDEX = 500;

/** Distancia (cm) para mostrar o prompt do baú (o servidor confere de novo). */
const BAG_PROMPT_RANGE_CM = 260;
const BAG_PROMPT_HEIGHT_CM = 40;
const BAG_TICK_MS = 250;
const REFOCUS_MS = 1000;
/** Tela aberta mas o jogo diz que estamos de pe ha este tempo: pede ao servidor para conferir. */
const STUCK_SYNC_MS = 4000;

/** @type {number|null} */
let view = null;
let viewReady = false;
/** Ultimo estado enviado pelo servidor (entregue a UI quando ela ficar pronta). @type {any} */
let deathState = null;
let locked = false;
/** Maior numero de morte ja encerrada pelo servidor: estados antigos dessa morte sao ignorados. */
let closedDeathId = 0;
/** Desde quando o jogo diz que estamos de pe com a tela aberta (0 = nao). */
let aliveSince = 0;

/** @param {string} label @param {() => void} fn */
function tryNative(label, fn) {
  try {
    fn();
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao ${label}.`, error);
  }
}

// ---------------------------------------------------------------------------
// Trava (chat, menus, HUD)
// ---------------------------------------------------------------------------

/** @param {boolean} value */
function setLocked(value) {
  if (locked === value) return;
  locked = value;
  if (value) tryNative("fechar o chat", () => Chat.close());
  // Outros resources (menu ESC, lojas, admin) fecham e recusam abrir.
  tryNative("avisar a trava", () => Events.emit("hcrp-death:locked", value));
  // A HUD do RP some atras da tela de morte e volta depois.
  tryNative("alternar a HUD", () => Events.emit("hcrp-escmenu:visibility", value));
}

// Morto nao fala no chat (o servidor tambem recusa).
Events.on("chatSend", () => {
  if (!locked) return undefined;
  tryNative("avisar o chat bloqueado", () => Game.notify("Voce esta inconsciente e nao pode falar."));
  return false;
});

// ---------------------------------------------------------------------------
// Tela de morte
// ---------------------------------------------------------------------------

/** @param {string} name @param {unknown} data */
function sendToView(name, data) {
  if (view === null || !viewReady) return;
  tryNative("atualizar a tela de morte", () => Web.emit(view, name, data));
}

function destroyView() {
  if (view !== null) {
    const id = view;
    // Devolve teclado e mouse ao jogo antes de fechar.
    tryNative("soltar o foco da tela de morte", () => Web.focusView(id, false));
    tryNative("esconder a tela de morte", () => Web.hideView(id));
    tryNative("fechar a tela de morte", () => Web.destroyView(id));
  }
  view = null;
  viewReady = false;
}

function ensureView() {
  if (view !== null) {
    sendToView("hcrp-death:state", deathState);
    return;
  }
  try {
    view = Web.createView(UI_URL, { focus: true, zIndex: UI_Z_INDEX, visible: true });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel abrir a tela de morte.`, error);
    view = null;
    return;
  }
  const id = view;
  Web.on(id, "hcrp-death:ready", () => {
    if (view !== id) return;
    viewReady = true;
    sendToView("hcrp-death:state", deathState);
  });
  Web.on(id, "hcrp-death:callMedic", () => Events.emitServer("hcrp-death:callMedic", {}));
  Web.on(id, "hcrp-death:payRevive", () => Events.emitServer("hcrp-death:payRevive", {}));
  Web.on(id, "hcrp-death:giveUp", () => Events.emitServer("hcrp-death:giveUp", {}));
}

/** @param {unknown} raw */
function parse(raw) {
  if (typeof raw !== "string") return raw && typeof raw === "object" ? raw : null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

Events.on("hcrp-death:update", (raw) => {
  const data = /** @type {any} */ (parse(raw));
  if (!data) return;

  const deathId = Number(data.deathId) || 0;
  if (!data.dead) {
    // Reset completo: estado, tela, foco e travas.
    if (deathId > closedDeathId) closedDeathId = deathId;
    deathState = null;
    aliveSince = 0;
    destroyView();
    setLocked(false);
    return;
  }

  // Atualizacao atrasada de uma morte que o servidor ja encerrou: ignora.
  if (deathId > 0 && deathId <= closedDeathId) return;

  setLocked(true);
  deathState = data;
  if (data.phase === "dead") ensureView();
  // Desistiu: a tela de spawn (hcrp-spawn) toma o lugar; continua travado.
  else destroyView();
});

// Se algo roubar o foco (alt-tab, outra view), devolve para a tela de morte.
// Se o jogo diz que ja estamos de pe e a tela continua, o servidor confere.
setInterval(() => {
  if (!locked || !deathState || deathState.phase !== "dead") {
    aliveSince = 0;
    return;
  }
  let dead = null;
  try {
    dead = LocalPlayer.stateInfo.isDead();
  } catch {
    dead = null;
  }
  if (dead === false) {
    if (aliveSince === 0) aliveSince = Date.now();
    else if (Date.now() - aliveSince >= STUCK_SYNC_MS) {
      aliveSince = Date.now();
      tryNative("pedir sincronizacao da morte", () => Events.emitServer("hcrp-death:sync", {}));
    }
  } else {
    aliveSince = 0;
  }
  if (view === null) return;
  tryNative("focar a tela de morte", () => Web.focusView(/** @type {number} */ (view), true));
}, REFOCUS_MS);

// ---------------------------------------------------------------------------
// Baús no chao
// ---------------------------------------------------------------------------

/** @type {Array<{ id: string, x: number, y: number, z: number }>} */
let bags = [];
let nearbyBagId = "";
let promptBagId = "";
let lastPromptAt = 0;

/** A lista de baús ja chegou nesta conexao? (senao pede de novo) */
let bagsReceived = false;

Events.on("hcrp-death:bags", (raw) => {
  bagsReceived = true;
  const list = parse(raw);
  bags = Array.isArray(list)
    ? list.filter(
        (/** @type {any} */ bag) =>
          bag && typeof bag.id === "string" && Number.isFinite(bag.x) && Number.isFinite(bag.y) && Number.isFinite(bag.z)
      )
    : [];
  if (promptBagId && !bags.some((bag) => bag.id === promptBagId)) clearBagPrompt();
});

function clearBagPrompt() {
  if (!promptBagId) return;
  promptBagId = "";
  lastPromptAt = 0;
  tryNative("esconder o prompt do baú", () => Hud.hidePrompt());
}

function nearestBag() {
  if (bags.length === 0) return null;
  /** @type {{ x: number, y: number, z: number } | null} */
  let me = null;
  try {
    me = LocalPlayer.getPosition();
  } catch {
    me = null;
  }
  if (!me) return null;
  let best = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const bag of bags) {
    const horizontal = Math.hypot(bag.x - me.x, bag.y - me.y);
    if (Math.abs(bag.z - me.z) > 400) continue;
    if (horizontal < bestDistance) {
      bestDistance = horizontal;
      best = bag;
    }
  }
  return bestDistance <= BAG_PROMPT_RANGE_CM ? best : null;
}

function refreshBagPrompt() {
  const bag = locked ? null : nearestBag();
  if (!bag) {
    nearbyBagId = "";
    clearBagPrompt();
    return;
  }
  nearbyBagId = bag.id;
  const now = Date.now();
  if (promptBagId === bag.id && now - lastPromptAt < 1000) return;
  try {
    Hud.showPrompt("F", "Pegar pertences", bag.x, bag.y, bag.z + BAG_PROMPT_HEIGHT_CM);
    promptBagId = bag.id;
    lastPromptAt = now;
  } catch {
    promptBagId = "";
  }
}

setInterval(refreshBagPrompt, BAG_TICK_MS);

function pickupNearbyBag() {
  if (locked) return;
  if (!nearbyBagId) refreshBagPrompt();
  if (!nearbyBagId) return;
  Events.emitServer("hcrp-death:pickup", { bagId: nearbyBagId });
}

let fBound = false;
tryNative("vincular a tecla F das baús", () => {
  fBound = Key.bind("f", "down", pickupNearbyBag);
});

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  Events.emitServer("hcrp-death:ready", {});
});

// O primeiro pedido pode sair antes de a conexao ficar pronta: insiste ate receber.
const readyRetry = setInterval(() => {
  if (bagsReceived) {
    clearInterval(readyRetry);
    return;
  }
  tryNative("pedir os baús", () => Events.emitServer("hcrp-death:ready", {}));
}, 5000);

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  destroyView();
  clearBagPrompt();
  setLocked(false);
  if (fBound) tryNative("soltar a tecla F", () => Key.unbind("f", "down", pickupNearbyBag));
});
