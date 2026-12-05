/**
 * hcrp-hud (cliente)
 * ------------------------------------------------------------------
 * Mantem a HUD permanente do Eldoria RP em Web View transparente:
 *   - preserva o minimapa nativo do jogo e oculta grupos redundantes;
 *   - coleta nivel, XP, vida, defesa e voz apenas quando mudam;
 *   - vincula a tecla HOME para alternar o alcance da voz (sussurro/normal/berro).
 */

const RESOURCE_NAME = "hcrp-hud";
const UI_URL = "fw://resources/hcrp-hud/ui/index.html";

/** @type {number|null} */
let view = null;
let viewReady = false;
let menuOpen = false;
/** @type {any} */
let cachedServerState = null;

/** @type {string[]} */
const hiddenGroups = [];

/** @type {any} */
let statsTimer = null;
/** @type {any} */
let voiceTimer = null;
/** @type {number|null} */
let starvationTimer = null;

/** @type {{ hunger: number, thirst: number }} */
let needsState = { hunger: 100, thirst: 100 };
let lastStarvationNoticeAt = 0;

let lastClientKey = "";
let lastVoiceKey = "";

/**
 * Grupos nativos preservados: minimapa circular e avisos/prompts essenciais.
 * @param {string} groupName
 * @returns {boolean}
 */
function shouldKeepNativeGroup(groupName) {
  const lower = String(groupName || "").toLowerCase();
  if (lower.includes("minimap")) return true;
  if (lower.includes("prompt") || lower.includes("interact")) return true;
  if (lower.includes("subtitle") || lower.includes("caption")) return true;
  return false;
}

function hideRedundantNativeHud() {
  try {
    const groups = Hud.groups();
    if (!Array.isArray(groups)) return;
    for (const group of groups) {
      if (shouldKeepNativeGroup(group)) continue;
      if (hiddenGroups.includes(group)) continue;
      if (Hud.hideGroup(group)) {
        hiddenGroups.push(group);
      }
    }
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Nao foi possivel ocultar grupos nativos da HUD.`, error);
  }
}

function restoreNativeHud() {
  while (hiddenGroups.length > 0) {
    const group = hiddenGroups.pop();
    if (!group) continue;
    try {
      Hud.showGroup(group);
    } catch {
      // Runtime limpa ao encerrar o resource.
    }
  }
}

/**
 * @param {string} eventName
 * @param {unknown} payload
 */
function sendToView(eventName, payload) {
  if (view === null || !viewReady) return;
  try {
    Web.emit(view, eventName, payload);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao enviar '${eventName}' para a HUD.`, error);
  }
}

/**
 * @returns {{ level: number, xpPercent: number, health: number, defense: number }}
 */
function readClientStats() {
  let level = 1;
  let xpPercent = 0;

  try {
    const rawLevel = Progression.getLevel();
    const rawPoints = Progression.getPoints();
    if (typeof rawLevel === "number" && rawLevel > 0) {
      level = Math.trunc(rawLevel);
      const bounds = Progression.getLevelBounds(level);
      if (bounds && bounds.end > bounds.start && rawPoints >= 0) {
        const ratio = (rawPoints - bounds.start) / (bounds.end - bounds.start);
        xpPercent = Math.max(0, Math.min(100, Math.round(ratio * 100)));
      }
    } else {
      const stateLevel = LocalPlayer.stateInfo.getLevel();
      if (typeof stateLevel === "number" && stateLevel > 0) {
        level = Math.trunc(stateLevel);
      }
    }
  } catch {
    // Progression pode nao existir antes do mundo carregar.
  }

  let health = 100;
  try {
    const hp = LocalPlayer.stateInfo.getHealth();
    const maxHp = LocalPlayer.stateInfo.getMaxHealth();
    if (typeof hp === "number" && typeof maxHp === "number" && maxHp > 0) {
      health = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
    }
  } catch {
    health = 100;
  }

  let defense = 0;
  try {
    const stat = LocalPlayer.gameplayStat("DefenseStat");
    if (typeof stat === "number" && Number.isFinite(stat)) {
      defense = Math.max(0, Math.round(stat));
    }
  } catch {
    defense = 0;
  }

  return { level, xpPercent, health, defense };
}

/**
 * @returns {{ enabled: boolean, hasMic: boolean, talking: boolean, tier: number, range: number, level: number }}
 */
function readVoiceState() {
  try {
    const enabled = Boolean(Voice.isEnabled());
    const hasMic = Boolean(Voice.hasMicrophone());
    const talking = Boolean(Voice.isTalking());
    const tier = typeof Voice.getTier === "function" ? Voice.getTier() : 1;
    const range = typeof Voice.getRange === "function" ? Voice.getRange() : 15;
    const level = talking ? Math.max(0, Math.min(1, Number(Voice.getInputLevel()) || 0)) : 0;
    return { enabled, hasMic, talking, tier, range, level };
  } catch {
    return { enabled: false, hasMic: false, talking: false, tier: 1, range: 15, level: 0 };
  }
}

function pushClientStatsIfChanged() {
  const stats = readClientStats();
  const key = `${stats.level}|${stats.xpPercent}|${stats.health}|${stats.defense}`;
  if (key === lastClientKey) return;
  lastClientKey = key;
  sendToView("hcrp-hud:client", stats);
}

function pushVoiceIfChanged() {
  const voice = readVoiceState();
  const quantized = Math.round(voice.level * 20);
  const key = `${voice.enabled}|${voice.hasMic}|${voice.talking}|${voice.tier}|${voice.range}|${quantized}`;
  if (key === lastVoiceKey) return;
  lastVoiceKey = key;
  sendToView("hcrp-hud:voice", voice);
}

/**
 * @returns {any}
 */
function parseHudPayload(payload) {
  if (typeof payload !== "string") return payload;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

/**
 * Atualiza o estado de fome/sede recebido do servidor.
 * @param {unknown} payload
 */
function updateNeedsFromPayload(payload) {
  const data = parseHudPayload(payload);
  const player = data && typeof data === "object" && data.player && typeof data.player === "object" ? data.player : data;
  const hunger = Number(player && player.hunger);
  const thirst = Number(player && player.thirst);
  if (Number.isFinite(hunger)) needsState.hunger = Math.max(0, Math.min(100, Math.trunc(hunger)));
  if (Number.isFinite(thirst)) needsState.thirst = Math.max(0, Math.min(100, Math.trunc(thirst)));
}

/**
 * Quando fome e sede estao zeradas, aplica dano progressivo na vida local.
 */
function applyStarvationDamage() {
  if (needsState.hunger > 0 || needsState.thirst > 0) return;

  let health = null;
  let maxHealth = null;
  try {
    health = LocalPlayer.stateInfo.getHealth();
    maxHealth = LocalPlayer.stateInfo.getMaxHealth();
  } catch {
    return;
  }
  if (typeof health !== "number" || typeof maxHealth !== "number" || maxHealth <= 0) return;
  if (!Number.isFinite(health) || health <= 0) return;

  const damage = Math.max(1, Math.round(maxHealth * 0.01));
  const next = Math.max(0, Math.round(health - damage));

  try {
    LocalPlayer.stateInfo.setHealth(next, true);
  } catch {
    return;
  }

  const now = Date.now();
  if (now - lastStarvationNoticeAt > 30000) {
    lastStarvationNoticeAt = now;
    try {
      Game.notify("Voce esta morrendo de fome e sede. Coma e beba algo.");
    } catch {
      // Ignora.
    }
  }
}

function startStarvationTimer() {
  if (starvationTimer !== null) return;
  applyStarvationDamage();
  starvationTimer = setInterval(applyStarvationDamage, 5000);
}

function stopStarvationTimer() {
  if (starvationTimer !== null) {
    clearInterval(starvationTimer);
    starvationTimer = null;
  }
}

function cycleVoiceTier() {
  try {
    const current = typeof Voice.getTier === "function" ? Number(Voice.getTier()) : 1;
    const tier = Number.isFinite(current) ? Math.max(0, Math.min(2, Math.trunc(current))) : 1;
    Voice.setTier((tier + 1) % 3);
    lastVoiceKey = "";
    pushVoiceIfChanged();
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Nao foi possivel alterar o nivel da voz.`, error);
  }
}

function startVoiceMeter() {
  if (voiceTimer !== null) return;
  pushVoiceIfChanged();
  voiceTimer = setInterval(() => {
    pushVoiceIfChanged();
    if (!readVoiceState().talking) {
      stopVoiceMeter();
    }
  }, 90);
}

function stopVoiceMeter() {
  if (voiceTimer !== null) {
    clearInterval(voiceTimer);
    voiceTimer = null;
  }
  pushVoiceIfChanged();
}

function initView() {
  if (view !== null) return;
  try {
    view = Web.createView(UI_URL, { focus: false, zIndex: 40, visible: !menuOpen });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel criar a Web View da HUD.`, error);
    view = null;
    return;
  }

  Web.on(view, "hcrp-hud:ready", () => {
    viewReady = true;
    lastClientKey = "";
    lastVoiceKey = "";
    if (cachedServerState !== null) {
      sendToView("hcrp-hud:state", cachedServerState);
    }
    pushClientStatsIfChanged();
    pushVoiceIfChanged();
    Events.emitServer("hcrp-hud:ready", {});
  });
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.on("hcrp-hud:state", (payload) => {
  cachedServerState = payload;
  sendToView("hcrp-hud:state", payload);
  updateNeedsFromPayload(payload);
});

Events.on("hcrp-hud:player", (payload) => {
  const data = parseHudPayload(payload);
  const playerPayload = data && typeof data === "object" ? data : payload;
  if (cachedServerState && typeof cachedServerState === "object") {
    cachedServerState = { ...cachedServerState, player: playerPayload };
  }
  sendToView("hcrp-hud:player", playerPayload);
  updateNeedsFromPayload(playerPayload);
});

Events.on("hcrp-hud:world", (payload) => {
  if (cachedServerState && typeof cachedServerState === "object") {
    cachedServerState = { ...cachedServerState, world: payload };
  }
  sendToView("hcrp-hud:world", payload);
});

Events.on("hcrp-escmenu:visibility", (isOpen) => {
  menuOpen = Boolean(isOpen);
  if (view === null) return;
  try {
    if (menuOpen) Web.hideView(view);
    else Web.showView(view);
  } catch {
    // Ignora caso a view ainda esteja sendo destruida.
  }
});

Events.on("voiceStart", startVoiceMeter);
Events.on("voiceStop", stopVoiceMeter);

try {
  Key.bind("home", "down", cycleVoiceTier);
} catch (error) {
  console.warn(`[${RESOURCE_NAME}] Nao foi possivel vincular a tecla HOME.`, error);
}

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  hideRedundantNativeHud();
  initView();

  // Reaplica ocultacao quando o mundo terminar de inicializar e monitora stats leves.
  let nativeCheckTicks = 0;
  statsTimer = setInterval(() => {
    if (nativeCheckTicks < 20 && World.isReady()) {
      hideRedundantNativeHud();
      nativeCheckTicks += 1;
    }
    pushClientStatsIfChanged();
    pushVoiceIfChanged();
  }, 250);

  startStarvationTimer();
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  if (statsTimer !== null) {
    clearInterval(statsTimer);
    statsTimer = null;
  }
  stopStarvationTimer();
  if (voiceTimer !== null) {
    clearInterval(voiceTimer);
    voiceTimer = null;
  }
  if (view !== null) {
    try {
      Web.destroyView(view);
    } catch {
      // Ignora erro ao encerrar.
    }
    view = null;
  }
  viewReady = false;
  restoreNativeHud();
  try {
    Key.unbind("home");
  } catch {
    // Runtime libera automaticamente.
  }
});

