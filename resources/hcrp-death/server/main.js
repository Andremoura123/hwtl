/**
 * hcrp-death (servidor)
 * ------------------------------------------------------------------
 * Morte no Hogwarts RP:
 *   - ao morrer o jogador fica caido (sem respawn automatico) com a tela de
 *     morte aberta; chat, comandos, voz, inventario e menus ficam travados
 *     em TODOS os resources (core.isDeathLocked);
 *   - depois de 3 minutos ele pode desistir: tudo o que carrega (menos os
 *     galeoes) vira um baú no chao por 10 minutos e ele escolhe onde
 *     renascer;
 *   - pode chamar um medbruxo (gancho pronto para o futuro sistema) e, sem
 *     nenhum medbruxo online, pagar galeoes para reviver ali mesmo;
 *   - desconectar morto conta como desistir (o baú fica onde ele caiu).
 *
 * Baús: qualquer jogador perto aperta F e leva tudo de uma vez. O
 * inventario do inventario (dropar) do hcrp-escmenu usa as mesmas baús.
 *
 * Anti-duplicacao: o servidor e a unica fonte da verdade. Itens sempre saem
 * do dono ANTES de entrar no baú e saem do baú ANTES de entrar em quem
 * pegou; cado baú so atende uma coleta por vez (busy).
 */

const fs = require("fs");
const path = require("path");

const RESOURCE_NAME = "hcrp-death";
const SERVER_ROOT = process.cwd();
const DATA_DIR = path.join(SERVER_ROOT, "data", RESOURCE_NAME);
const BAGS_FILE = path.join(DATA_DIR, "bags.json");
/** Itens que caíram no baú ao sair morto e que o jogo pode devolver no proximo login. */
const OWED_FILE = path.join(DATA_DIR, "owed-items.json");
/** Depois de entrar no mundo, por quanto tempo o que o jogo devolver e retirado. */
const OWED_WINDOW_MS = 90 * 1000;
/** Mortes em aberto por conta: sobrevivem a queda/reinicio do servidor. */
const PENDING_FILE = path.join(DATA_DIR, "pending-deaths.json");
const CONFIG_FILE = path.join(__dirname, "..", "config.json");

/** @type {any} */
const core = Imports.get("hcrp-core").store;
/** @type {any} */
const economy = Imports.get("hcrp-economy").economy;

const COLOR_INFO = 0xc9b37aff;
const COLOR_ERROR = 0xff6b6bff;
const COLOR_OK = 0x7ee0a0ff;

/** Intervalo da varredura de baús vencidas e da atualizacao da tela de morte. */
const TICK_MS = 5000;
/** Se o jogo nao confirmar o respawn, destrava o jogador depois disso. */
const RESPAWN_TIMEOUT_MS = 45000;
/** Espera maxima pela remocao dos itens nativos antes de criar o baú mesmo assim. */
const NATIVE_REMOVE_TIMEOUT_MS = 6000;
/** Distancia vertical maxima (cm) para pegar um baú. */
const PICKUP_MAX_DZ_CM = 400;
/** Distancia maxima (cm) entre medbruxo e paciente no gancho reviveByMedic. */
const MEDIC_REVIVE_RANGE_CM = 600;
/**
 * Depois de um reviver feito por nos, um playerDied atrasado do cliente nao
 * reabre a tela; ao fim deste tempo o servidor confere de novo.
 */
const REVIVE_GRACE_MS = 5000;
/** playerDownedEnded que nao pedimos: confere se esta vivo mesmo depois disto. */
const DOWNED_CONFIRM_MS = 1500;
/** Vitals mais velhos que isto nao servem para dizer que alguem esta caido. */
const VITALS_MAX_AGE_MS = 10000;

// ---------------------------------------------------------------------------
// Configuracao
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG = {
  giveUpDelaySeconds: 180,
  reviveCost: 50,
  /** @type {number|"max"} */
  reviveHealth: "max",
  medicCallCooldownSeconds: 60,
  bagLifetimeSeconds: 600,
  pickupRangeCm: 300,
  debugLogs: true,
  bagLight: { color: "#ffcf7a", intensity: 2.5, radius: 160, heightCm: 60 },
  /** A posicao do jogador e o centro do corpo: o baú desce isto para ficar no chao. */
  bagGroundOffsetCm: 90,
};

let config = { ...DEFAULT_CONFIG, bagLight: { ...DEFAULT_CONFIG.bagLight } };

/**
 * @param {unknown} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 */
function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function loadConfig() {
  /** @type {any} */
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] config.json ausente ou invalido; usando os padroes.`, error);
  }
  const light = raw && typeof raw.bagLight === "object" && raw.bagLight ? raw.bagLight : {};
  config = {
    giveUpDelaySeconds: Math.trunc(clampNumber(raw.giveUpDelaySeconds, 0, 3600, DEFAULT_CONFIG.giveUpDelaySeconds)),
    reviveCost: Math.trunc(clampNumber(raw.reviveCost, 0, 1000000, DEFAULT_CONFIG.reviveCost)),
    reviveHealth: raw.reviveHealth === "max" || raw.reviveHealth === undefined ? "max" : clampNumber(raw.reviveHealth, 1, 100000, 100),
    medicCallCooldownSeconds: Math.trunc(clampNumber(raw.medicCallCooldownSeconds, 5, 3600, DEFAULT_CONFIG.medicCallCooldownSeconds)),
    bagLifetimeSeconds: Math.trunc(clampNumber(raw.bagLifetimeSeconds, 30, 3600, DEFAULT_CONFIG.bagLifetimeSeconds)),
    pickupRangeCm: clampNumber(raw.pickupRangeCm, 100, 2000, DEFAULT_CONFIG.pickupRangeCm),
    debugLogs: raw.debugLogs !== false,
    bagGroundOffsetCm: clampNumber(raw && raw.bagGroundOffsetCm, 0, 300, DEFAULT_CONFIG.bagGroundOffsetCm),
    bagLight: {
      color: typeof light.color === "string" && /^#[0-9a-f]{6}$/i.test(light.color) ? light.color : DEFAULT_CONFIG.bagLight.color,
      intensity: clampNumber(light.intensity, 0, 100, DEFAULT_CONFIG.bagLight.intensity),
      radius: clampNumber(light.radius, 10, 5000, DEFAULT_CONFIG.bagLight.radius),
      heightCm: clampNumber(light.heightCm, 0, 300, DEFAULT_CONFIG.bagLight.heightCm),
    },
  };
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** @param {Player} player @param {string} text @param {number} [color] */
function tell(player, text, color = COLOR_INFO) {
  try {
    Chat.sendToPlayer(player, text, { author: "Hogwarts RP", color });
  } catch {
    // Jogador saindo.
  }
}

/** Moedas nativas (Knuts) nunca entram em baú: o dinheiro do RP sao os galeoes. @param {string} itemId */
function isNativeCoin(itemId) {
  return /knut|galleon|sickle/i.test(itemId);
}

/**
 * Posicao do jogador para o baú (mapa e mundo virtual incluidos).
 * @param {Player} player
 * @returns {{ x: number, y: number, z: number, areaId: string, virtualWorld: number }|null}
 */
function positionOf(player) {
  try {
    const loc = player.location();
    if (loc && Number.isFinite(loc.x) && Number.isFinite(loc.y) && Number.isFinite(loc.z)) {
      return { x: loc.x, y: loc.y, z: loc.z, areaId: String(loc.areaId || ""), virtualWorld: Number(player.virtualWorld) || 0 };
    }
  } catch {
    // Sem localizacao: tenta a posicao replicada.
  }
  try {
    const pos = player.position;
    if (pos && Number.isFinite(pos.x)) {
      return { x: pos.x, y: pos.y, z: pos.z, areaId: "", virtualWorld: Number(player.virtualWorld) || 0 };
    }
  } catch {
    // Sem posicao.
  }
  return null;
}

/** @param {string} areaId */
function isSharedMap(areaId) {
  return !areaId || areaId === "Overland";
}

/** @param {Player} player */
function displayName(player) {
  try {
    const profile = core.ensureProfile(player);
    const character = profile.character && profile.character.created ? profile.character : null;
    if (character) return `${character.firstName} ${character.lastName}`.trim();
  } catch {
    // Perfil indisponivel.
  }
  return player.nickname;
}

/** @param {Player} player */
function galleonsOf(player) {
  try {
    return Math.trunc(Number(core.ensureProfile(player).galleons) || 0);
  } catch {
    return 0;
  }
}

/** @param {Player} player @param {boolean} muted */
function setVoiceMuted(player, muted) {
  try {
    Voice.setPlayerMuted(player, muted);
  } catch {
    // Voz desativada no servidor.
  }
}

// ---------------------------------------------------------------------------
// Medbruxo (gancho para o sistema futuro)
// ---------------------------------------------------------------------------
// O sistema de medbruxo ainda nao existe. Quando existir, ele chama
// exports.death.registerMedicProvider({ countOnline, onCall }) e passa a
// receber os chamados; para reviver usa exports.death.reviveByMedic(medico, paciente).
// Sem provedor, o servidor conta 0 medbruxos online (libera o reviver pago).

/** @type {{ countOnline: () => number, onCall?: (patient: Player, info: any) => void } | null} */
let medicProvider = null;

function medicsOnline() {
  if (!medicProvider || typeof medicProvider.countOnline !== "function") return 0;
  try {
    return Math.max(0, Math.trunc(Number(medicProvider.countOnline())) || 0);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Provedor de medbruxos falhou ao contar.`, error);
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Estado de morte
// ---------------------------------------------------------------------------

/**
 * @typedef {{
 *   diedAt: number,
 *   giveUpAt: number,
 *   phase: "dead" | "spawn",
 *   position: { x: number, y: number, z: number, areaId: string, virtualWorld: number } | null,
 *   medicCalledAt: number,
 *   busy: boolean,
 *   respawnTimer: any,
 *   deathId: number,
 *   pending: "" | "respawn",
 *   soft: boolean,
 * }} DeathState
 */

/**
 * Fonte da verdade: quem esta no estado de morte. Nada fora deste resource
 * tira alguem daqui; so reviver pago, medbruxo, desistir+respawn, um revive
 * de admin/pocao confirmado pelo servidor ou desconectar.
 * @type {Map<number, DeathState>}
 */
const deaths = new Map();
// Comeca pelo relogio: numeros de morte seguem crescendo depois de um reinicio.
/** Numero da morte (a tela do cliente ignora estados de mortes ja encerradas). */
let deathCounter = Math.floor(Date.now() / 1000);
/** Revividos agora ha pouco por nos: playerId -> { at, deathId }. @type {Map<number, { at: number, deathId: number }>} */
const recentRevives = new Map();
/** Ultima saida do estado de morte (para logar teleportes logo depois). @type {Map<number, number>} */
const leftDeathAt = new Map();

/**
 * Log de depuracao do fluxo de morte (desligue com "debugLogs": false).
 * @param {Player} player
 * @param {string} message
 */
function debugLog(player, message) {
  if (!config.debugLogs) return;
  let name = "?";
  try {
    name = `${player.nickname}#${player.id}`;
  } catch {
    // Ignora.
  }
  console.log(`[${RESOURCE_NAME}][debug] ${name}: ${message}`);
}

/** Resumo do estado do jogador para os logs. @param {Player} player */
function vitalsText(player) {
  let dead = "?";
  let auto = "?";
  let hp = "sem vitals";
  try {
    dead = String(player.isDead());
  } catch {
    // Ignora.
  }
  try {
    auto = String(player.getAutoRespawn());
  } catch {
    // Ignora.
  }
  try {
    const vitals = Pvp.getVitals(player.id);
    if (vitals) hp = `hp ${vitals.hp}/${vitals.max} (${vitals.ageMs}ms)`;
  } catch {
    // Ignora.
  }
  return `isDead=${dead} autoRespawn=${auto} ${hp}`;
}

/**
 * Desliga o respawn automatico do jogo para este jogador (o server.json tem
 * mod.autoRespawn true). Sem isso o jogo levanta o morto sozinho em poucos
 * segundos e o leva ao spawn (escola), passando por cima da tela de morte.
 * Fica desligado a conexao inteira: quem decide o respawn e este resource.
 * @param {Player} player
 */
function holdRespawn(player) {
  try {
    if (player.getAutoRespawn()) player.setAutoRespawn(false);
  } catch {
    try {
      player.setAutoRespawn(false);
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] setAutoRespawn(false) recusado para ${player.nickname}.`, error);
    }
  }
}

/**
 * @param {Player} player
 * @param {DeathState} state
 * @param {string} [message]
 * @param {boolean} [error]
 */
function sendDeathState(player, state, message = "", error = false) {
  const now = Date.now();
  const medics = medicsOnline();
  const galleons = galleonsOf(player);
  const payload = {
    dead: true,
    deathId: state.deathId,
    phase: state.phase,
    giveUpInMs: Math.max(0, state.giveUpAt - now),
    giveUpTotalMs: config.giveUpDelaySeconds * 1000,
    medicsOnline: medics,
    medicCalled: state.medicCalledAt > 0,
    medicCooldownMs: Math.max(0, state.medicCalledAt + config.medicCallCooldownSeconds * 1000 - now),
    canPay: medics === 0,
    cost: config.reviveCost,
    galleons,
    canAfford: galleons >= config.reviveCost,
    busy: state.busy,
    bagMinutes: Math.max(1, Math.round(config.bagLifetimeSeconds / 60)),
    message,
    error,
  };
  try {
    player.emit("hcrp-death:update", JSON.stringify(payload));
  } catch {
    // Jogador saindo.
  }
}

/** @param {Player} player @param {string} message */
function sendDeathMessage(player, message, error = false) {
  const state = deaths.get(player.id);
  if (state) sendDeathState(player, state, message, error);
}

// ---------------------------------------------------------------------------
// Itens devidos (saiu morto)
// ---------------------------------------------------------------------------
// Ao sair morto o jogador ja se foi: o servidor tira os itens do inventario
// SALVO, mas o save do proprio jogo ainda os tem e os devolve no proximo
// login (o hcrp-escmenu adota o que o jogo reporta). Por isso a conta fica
// devendo esses itens: logo depois de entrar, eles sao retirados de novo.

/** @type {Map<string, { items: Record<string, number>, at: number, armedUntil: number }>} */
const owedItems = new Map();
/** @type {Set<number>} */
const owedBusy = new Set();
/** @type {Map<number, any>} */
const owedTimers = new Map();

function loadOwedItems() {
  owedItems.clear();
  /** @type {any} */
  let raw = null;
  try {
    raw = JSON.parse(fs.readFileSync(OWED_FILE, "utf8"));
  } catch {
    return;
  }
  const entries = raw && raw.owed && typeof raw.owed === "object" ? raw.owed : {};
  for (const [key, value] of Object.entries(entries)) {
    const entry = /** @type {any} */ (value);
    if (!key || !entry || typeof entry.items !== "object" || !entry.items) continue;
    /** @type {Record<string, number>} */
    const items = {};
    for (const [itemId, qty] of Object.entries(entry.items)) {
      const count = Math.trunc(Number(qty) || 0);
      if (itemId && count > 0) items[itemId] = count;
    }
    if (Object.keys(items).length === 0) continue;
    // Janela de uma sessao antiga nao vale: arma de novo no proximo login.
    owedItems.set(key, { items, at: Number(entry.at) || Date.now(), armedUntil: 0 });
  }
}

function saveOwedItems() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    /** @type {Record<string, any>} */
    const out = {};
    for (const [key, entry] of owedItems) out[key] = { items: entry.items, at: entry.at };
    const temp = `${OWED_FILE}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ version: 1, owed: out }, null, 2), "utf8");
    try {
      fs.renameSync(temp, OWED_FILE);
    } catch {
      fs.copyFileSync(temp, OWED_FILE);
      fs.unlinkSync(temp);
    }
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar os itens devidos.`, error);
  }
}

/** @param {Player} player @param {NativeStack[]} stacks */
function addOwedItems(player, stacks) {
  const key = accountKeyOf(player);
  if (!key || stacks.length === 0) return;
  const entry = owedItems.get(key) || { items: {}, at: Date.now(), armedUntil: 0 };
  for (const stack of stacks) entry.items[stack.itemId] = (entry.items[stack.itemId] || 0) + stack.count;
  entry.at = Date.now();
  entry.armedUntil = 0;
  owedItems.set(key, entry);
  saveOwedItems();
}

/** Entrou no mundo: abre a janela de cobranca. @param {Player} player */
function armOwedItems(player) {
  const entry = owedItems.get(accountKeyOf(player));
  if (!entry) return;
  if (!entry.armedUntil) entry.armedUntil = Date.now() + OWED_WINDOW_MS;
  scheduleOwedCollect(player, 1500);
}

/** @param {Player} player @param {number} delay */
function scheduleOwedCollect(player, delay) {
  if (owedTimers.has(player.id)) return;
  owedTimers.set(
    player.id,
    setTimeout(() => {
      owedTimers.delete(player.id);
      collectOwedItems(player);
    }, delay)
  );
}

/**
 * Retira do inventario o que a conta deve (so o que o jogo devolveu, nunca mais
 * do que o devido). Fora da janela, a divida e esquecida.
 * @param {Player} player
 */
function collectOwedItems(player) {
  if (!player.connected || owedBusy.has(player.id)) return;
  const key = accountKeyOf(player);
  const entry = key ? owedItems.get(key) : undefined;
  if (!entry || !entry.armedUntil) return;
  if (Date.now() > entry.armedUntil) {
    owedItems.delete(key);
    saveOwedItems();
    debugLog(player, "janela de cobranca encerrada; itens devidos esquecidos.");
    return;
  }
  let list = [];
  try {
    list = player.inventory.list();
  } catch {
    return;
  }
  /** @type {Array<{ op: "remove", itemId: string, count: number }>} */
  const operations = [];
  for (const [itemId, owed] of Object.entries(entry.items)) {
    const have = list.filter((row) => row && row.itemId === itemId).reduce((sum, row) => sum + (Number(row.count) || 0), 0);
    const take = Math.min(have, owed);
    if (take > 0) operations.push({ op: "remove", itemId, count: take });
  }
  if (operations.length === 0) return;
  owedBusy.add(player.id);
  const settle = (/** @type {any} */ err) => {
    owedBusy.delete(player.id);
    if (err) {
      console.warn(`[${RESOURCE_NAME}] Nao foi possivel retirar os itens devidos de ${player.nickname}: ${err.message || err}`);
      scheduleOwedCollect(player, 3000);
      return;
    }
    for (const op of operations) {
      entry.items[op.itemId] = (entry.items[op.itemId] || 0) - op.count;
      if (entry.items[op.itemId] <= 0) delete entry.items[op.itemId];
    }
    if (Object.keys(entry.items).length === 0) owedItems.delete(key);
    saveOwedItems();
    console.log(`[${RESOURCE_NAME}] ${player.nickname}: retirados ${JSON.stringify(operations.map((op) => [op.itemId, op.count]))} que o jogo devolveu (ficaram no baú ao sair morto).`);
    tell(player, "Os itens que voce deixou no baú ao sair morto foram retirados do seu inventario.", COLOR_ERROR);
  };
  try {
    player.inventory.patch(operations, {}, settle);
  } catch (error) {
    settle(error);
  }
}

// O jogo devolveu itens (adocao no login): cobra o que a conta deve.
Events.on("playerInventoryUpdated", (player) => {
  if (!player || !player.connected) return;
  const entry = owedItems.get(accountKeyOf(player));
  if (entry && entry.armedUntil) scheduleOwedCollect(player, 500);
});

// ---------------------------------------------------------------------------
// Mortes em aberto (disco)
// ---------------------------------------------------------------------------
// Se o servidor cair ou reiniciar com alguem morto, a conta fica marcada aqui
// (o servidor nao avisa a saida dos jogadores ao desligar). Ao voltar, o
// personagem reaparece caido onde morreu, com os itens e 3 minutos novos.
// Sair do jogo morto (o servidor no ar) conta como desistir: os itens caem
// num bau e a marca e apagada.

/**
 * @typedef {{ position: { x: number, y: number, z: number, areaId: string, virtualWorld: number },
 *   phase: "dead" | "spawn", name: string, at: number }} PendingDeath
 */

/** @type {Map<string, PendingDeath>} */
const pendingDeaths = new Map();
/** Restauracoes em andamento: playerId -> momento em que comecou. @type {Map<number, number>} */
const restoring = new Map();
/** Espera o jogo confirmar a morte imposta (setHealth 0) antes de usar o plano B. */
const RESTORE_CONFIRM_MS = 3000;
const RESTORED_LOCATION_ID = "morte";

/** Conta do jogador (accountId); vazio = sem conta, nao persiste. @param {Player} player */
function accountKeyOf(player) {
  try {
    if (player.accountId) return String(player.accountId);
  } catch {
    // Ignora.
  }
  try {
    const profile = core.ensureProfile(player);
    if (profile && profile.accountId) return String(profile.accountId);
  } catch {
    // Ignora.
  }
  return "";
}

function loadPendingDeaths() {
  pendingDeaths.clear();
  /** @type {any} */
  let raw = null;
  try {
    raw = JSON.parse(fs.readFileSync(PENDING_FILE, "utf8"));
  } catch {
    return;
  }
  const entries = raw && typeof raw.deaths === "object" && raw.deaths ? raw.deaths : {};
  for (const [key, entry] of Object.entries(entries)) {
    const value = /** @type {any} */ (entry);
    if (!key || !value || !value.position) continue;
    const pos = value.position;
    if (![pos.x, pos.y, pos.z].every((n) => Number.isFinite(Number(n)))) continue;
    pendingDeaths.set(key, {
      position: {
        x: Number(pos.x),
        y: Number(pos.y),
        z: Number(pos.z),
        areaId: typeof pos.areaId === "string" ? pos.areaId : "",
        virtualWorld: Number(pos.virtualWorld) || 0,
      },
      phase: value.phase === "spawn" ? "spawn" : "dead",
      name: typeof value.name === "string" ? value.name : "",
      at: Number(value.at) || Date.now(),
    });
  }
}

function savePendingDeaths() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    /** @type {Record<string, PendingDeath>} */
    const out = {};
    for (const [key, entry] of pendingDeaths) out[key] = entry;
    const temp = `${PENDING_FILE}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ version: 1, deaths: out }, null, 2), "utf8");
    try {
      fs.renameSync(temp, PENDING_FILE);
    } catch {
      fs.copyFileSync(temp, PENDING_FILE);
      fs.unlinkSync(temp);
    }
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar as mortes em aberto.`, error);
  }
}

/** @param {Player} player @param {DeathState} state */
function rememberDeath(player, state) {
  const key = accountKeyOf(player);
  const position = state.position || positionOf(player);
  if (!key || !position) return;
  pendingDeaths.set(key, { position, phase: state.phase, name: displayName(player), at: state.diedAt });
  savePendingDeaths();
}

/** @param {Player} player */
function forgetDeath(player) {
  const key = accountKeyOf(player);
  if (key && pendingDeaths.delete(key)) savePendingDeaths();
}

/**
 * Entrou no mundo num ponto de morte restaurado: deixa o personagem caido de
 * novo. Primeiro pede ao jogo a morte de verdade (vida 0); se o jogo nao
 * confirmar, deita o corpo (ragdoll) e trava do mesmo jeito.
 * @param {Player} player
 * @param {PendingDeath} entry
 */
function restoreDeath(player, entry) {
  if (!player.connected || deaths.has(player.id)) return;
  restoring.set(player.id, Date.now());
  holdRespawn(player);
  debugLog(player, `restaurando morte em aberto em ${JSON.stringify(entry.position)} (${vitalsText(player)}).`);
  console.log(`[${RESOURCE_NAME}] ${player.nickname} voltou e continua morto (servidor reiniciou com ele caido).`);
  if (isPlayerDead(player)) {
    restoring.delete(player.id);
    enterDeath(player, { position: entry.position });
    return;
  }
  try {
    player.setHealth(0);
  } catch (error) {
    debugLog(player, `setHealth(0) recusado: ${error instanceof Error ? error.message : String(error)}.`);
  }
  const playerId = player.id;
  setTimeout(() => {
    if (restoring.get(playerId) === undefined) return;
    restoring.delete(playerId);
    if (!player.connected || deaths.has(playerId)) return;
    if (isPlayerDead(player)) {
      enterDeath(player, { position: entry.position });
      return;
    }
    // Plano B: o jogo nao matou o personagem; deita o corpo e trava igual.
    debugLog(player, `o jogo nao confirmou a morte (${vitalsText(player)}); usando corpo deitado (ragdoll).`);
    try {
      player.setRagdoll(true);
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] setRagdoll recusado para ${player.nickname}.`, error);
    }
    enterDeath(player, { position: entry.position, soft: true });
  }, RESTORE_CONFIRM_MS);
}

/**
 * Entra no estado de morte (tela travada).
 * @param {Player} player
 * @param {{ position?: { x: number, y: number, z: number, areaId: string, virtualWorld: number } | null, soft?: boolean }} [options]
 *   position: onde caiu (restauracao); soft: corpo deitado sem a morte do jogo.
 */
function enterDeath(player, options = {}) {
  if (!player || !player.connected || deaths.has(player.id)) return;
  const restoredAt = restoring.get(player.id);
  restoring.delete(player.id);

  // Segura o corpo onde caiu: sem isso o jogo renasce sozinho em segundos.
  holdRespawn(player);
  recentRevives.delete(player.id);

  const now = Date.now();
  deathCounter += 1;
  /** @type {DeathState} */
  const state = {
    diedAt: now,
    giveUpAt: now + config.giveUpDelaySeconds * 1000,
    phase: "dead",
    position: options.position || positionOf(player),
    medicCalledAt: 0,
    busy: false,
    respawnTimer: null,
    deathId: deathCounter,
    pending: "",
    soft: Boolean(options.soft),
  };
  // Morte restaurada que o jogo confirmou pelo playerDied: usa o ponto gravado.
  if (!options.position && restoredAt !== undefined) {
    const entry = pendingDeaths.get(accountKeyOf(player));
    if (entry) state.position = entry.position;
  }
  deaths.set(player.id, state);
  rememberDeath(player, state);
  core.setDeathLocked(player, true);
  setVoiceMuted(player, true);
  sendDeathState(player, state);
  console.log(`[${RESOURCE_NAME}] ${player.nickname} morreu.`);
  debugLog(player, `entrou no estado de morte #${state.deathId} em ${JSON.stringify(state.position)} (${vitalsText(player)}).`);
}

/**
 * Sai do estado de morte (revivido, renasceu ou saiu).
 * @param {Player} player
 * @param {string} reason
 */
function leaveDeath(player, reason) {
  const state = deaths.get(player.id);
  if (!state) return;
  if (state.respawnTimer) clearTimeout(state.respawnTimer);
  state.respawnTimer = null;
  state.busy = false;
  deaths.delete(player.id);
  leftDeathAt.set(player.id, Date.now());
  forgetDeath(player);
  core.setDeathLocked(player, false);
  if (state.soft && player.connected) {
    try {
      player.setRagdoll(false);
    } catch {
      // Ignora.
    }
  }
  // Na escolha de spawn a tela continua valendo (respawnAt so leva ao local).
  if (state.phase === "dead") core.cancelSpawnPicker(player);
  if (!player.connected) return;

  setVoiceMuted(player, false);
  // O respawn automatico continua desligado (holdRespawn): a proxima morte
  // tambem passa pela tela de morte.
  holdRespawn(player);
  try {
    player.emit("hcrp-death:update", JSON.stringify({ dead: false, deathId: state.deathId }));
    // A tela preta do hcrp-spawn (se a escolha de spawn foi usada) sai agora.
    if (state.phase === "spawn") player.emit("hcrp-spawn:arrived", JSON.stringify({ ok: true }));
  } catch {
    // Jogador saindo.
  }
  console.log(`[${RESOURCE_NAME}] ${player.nickname} saiu do estado de morte (${reason}).`);
  debugLog(player, `saiu da morte #${state.deathId} (${reason}); ${vitalsText(player)}.`);
}

/**
 * Reviveu no lugar (pago, medbruxo): sai do estado de morte AGORA, sem
 * esperar o playerDownedEnded do cliente, e ignora um playerDied atrasado.
 * @param {Player} player
 * @param {DeathState} state
 * @param {string} reason
 */
function finishRevive(player, state, reason) {
  recentRevives.set(player.id, { at: Date.now(), deathId: state.deathId });
  leaveDeath(player, reason);
  const playerId = player.id;
  // Fim da carencia: se o jogo ainda diz que esta caido, a tela volta.
  setTimeout(() => {
    const entry = recentRevives.get(playerId);
    if (!entry || entry.deathId !== state.deathId) return;
    recentRevives.delete(playerId);
    const again = PlayerManager.getAll().find((other) => other.id === playerId);
    if (!again || !again.connected || deaths.has(playerId)) return;
    if (isPlayerDead(again)) {
      debugLog(again, `ainda caido ${REVIVE_GRACE_MS}ms depois do reviver (${vitalsText(again)}); tela de morte volta.`);
      enterDeath(again);
    }
  }, REVIVE_GRACE_MS);
}

/**
 * Vivo de verdade para o servidor: o jogo nao o marca como morto e os vitals
 * recentes nao estao zerados.
 * @param {Player} player
 */
function isConfirmedAlive(player) {
  try {
    if (player.isDead()) return false;
  } catch {
    return false;
  }
  try {
    const vitals = Pvp.getVitals(player.id);
    if (vitals && vitals.max > 0 && vitals.hp <= 0 && vitals.ageMs < VITALS_MAX_AGE_MS) return false;
  } catch {
    // Sem vitals: vale o isDead.
  }
  return true;
}

/** @param {Player} player */
function isPlayerDead(player) {
  try {
    if (player.isDead()) return true;
  } catch {
    // Ignora.
  }
  try {
    const vitals = Pvp.getVitals(player.id);
    return Boolean(vitals && vitals.max > 0 && vitals.hp <= 0);
  } catch {
    return false;
  }
}

/**
 * Levanta o jogador: revive() do jogo; para o corpo so deitado (morte
 * restaurada sem a morte do jogo) solta o ragdoll e enche a vida.
 * @param {Player} player
 * @param {DeathState} state
 */
function standUp(player, state) {
  if (state.soft && !isPlayerDead(player)) {
    try {
      player.setRagdoll(false);
      const health = Number(config.reviveHealth);
      player.setHealth(Number.isFinite(health) && health > 0 ? health : "max");
      return true;
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] Falha ao levantar ${player.nickname} do corpo deitado.`, error);
      return false;
    }
  }
  try {
    return player.revive({ health: config.reviveHealth });
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] revive recusado para ${player.nickname}.`, error);
    return false;
  }
}

// playerDied e reportado pelo cliente: confirmamos com o estado do servidor.
Events.on("playerDied", (player) => {
  if (!player || !player.connected) return;
  // Decide esta morte ja dentro do evento: segura o corpo (sem respawn sozinho).
  holdRespawn(player);
  debugLog(player, `playerDied (${vitalsText(player)})${deaths.has(player.id) ? " - ja estava no estado de morte" : ""}.`);
  if (deaths.has(player.id)) return;
  const recent = recentRevives.get(player.id);
  if (recent && Date.now() - recent.at < REVIVE_GRACE_MS) {
    // Eco do reviver que acabamos de fazer: finishRevive confere de novo no fim da carencia.
    debugLog(player, "playerDied ignorado: acabou de ser revivido.");
    return;
  }
  if (isPlayerDead(player)) {
    enterDeath(player);
    return;
  }
  // O estado pode chegar um instante depois do evento.
  const playerId = player.id;
  setTimeout(() => {
    const again = PlayerManager.getAll().find((other) => other.id === playerId);
    if (again && again.connected && !deaths.has(playerId) && isPlayerDead(again)) enterDeath(again);
  }, 400);
});

Events.on("playerDowned", (player) => {
  if (player) debugLog(player, `playerDowned (${vitalsText(player)}).`);
});

// Levantou: renasceu pelo nosso respawn, ou revive de admin/pocao.
// O evento vem do cliente, entao so tira da morte o que o servidor confirmar.
Events.on("playerDownedEnded", (player) => {
  if (!player) return;
  const state = deaths.get(player.id);
  debugLog(player, `playerDownedEnded (${vitalsText(player)})${state ? ` na morte #${state.deathId}, fase ${state.phase}${state.pending ? `, aguardando ${state.pending}` : ""}` : ""}.`);
  if (!state) return;
  if (state.pending === "respawn") {
    leaveDeath(player, "renasceu");
    return;
  }
  // Corpo deitado (morte restaurada): de pe nao quer dizer revivido.
  if (state.soft) return;
  // Nao pedimos este levantar: confere depois de um instante (os vitals chegam atrasados).
  setTimeout(() => {
    if (!player.connected || deaths.get(player.id) !== state) return;
    if (isConfirmedAlive(player)) {
      leaveDeath(player, "revivido (admin/pocao)");
      return;
    }
    console.warn(`[${RESOURCE_NAME}] ${player.nickname}: playerDownedEnded sem estar vivo (${vitalsText(player)}); continua no estado de morte.`);
    holdRespawn(player);
    if (state.phase === "dead") sendDeathState(player, state);
  }, DOWNED_CONFIRM_MS);
});

// Teleportes logo depois de morrer/reviver: ajuda a achar quem leva o jogador embora.
Events.on("playerTeleportCompleted", (player, requestId, status, completion) => {
  if (!player || !config.debugLogs) return;
  const left = leftDeathAt.get(player.id) || 0;
  if (!deaths.has(player.id) && Date.now() - left > 60000) return;
  let where = "";
  try {
    const target = /** @type {any} */ (completion);
    if (target && target.position) where = ` para (${Math.round(target.position.x)}, ${Math.round(target.position.y)}, ${Math.round(target.position.z)})`;
  } catch {
    // Ignora.
  }
  debugLog(player, `teleporte #${requestId} concluido${where}, status ${status}${deaths.has(player.id) ? " (no estado de morte)" : " (logo apos sair da morte)"}.`);
});

// ---------------------------------------------------------------------------
// Baús no chao
// ---------------------------------------------------------------------------

/**
 * @typedef {{ itemId: string, kind: string, count: number }} NativeStack
 * @typedef {{
 *   id: string,
 *   x: number, y: number, z: number,
 *   areaId: string,
 *   virtualWorld: number,
 *   rp: Record<string, number>,
 *   native: NativeStack[],
 *   owner: string,
 *   reason: string,
 *   createdAt: number,
 *   expiresAt: number,
 *   busy: boolean,
 *   lootableId?: number,
 * }} Bag
 */

/** @type {Map<string, Bag>} */
const bags = new Map();
let bagCounter = 0;

/** @param {Bag} bag */
function lightKey(bag) {
  return `hcrp-death:light:${bag.id}`;
}

/** @param {Bag} bag */
/** @param {Bag} bag */
function bagItemCount(bag) {
  let total = 0;
  for (const qty of Object.values(bag.rp)) total += Math.max(0, Math.trunc(Number(qty) || 0));
  for (const stack of bag.native) total += Math.max(0, Math.trunc(Number(stack.count) || 0));
  return total;
}

function saveBags() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const list = Array.from(bags.values()).map((bag) => ({ ...bag, busy: false, lootableId: undefined }));
    fs.writeFileSync(BAGS_FILE, JSON.stringify({ bags: list }, null, 2), "utf8");
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar as baús.`, error);
  }
}

/**
 * @param {unknown} value
 * @returns {Record<string, number>}
 */
function sanitizeRpItems(value) {
  /** @type {Record<string, number>} */
  const out = {};
  if (!value || typeof value !== "object") return out;
  for (const [itemId, qty] of Object.entries(value)) {
    const count = Math.trunc(Number(qty) || 0);
    if (typeof itemId === "string" && itemId && count > 0) out[itemId] = (out[itemId] || 0) + count;
  }
  return out;
}

/**
 * @param {unknown} value
 * @returns {NativeStack[]}
 */
function sanitizeNativeItems(value) {
  if (!Array.isArray(value)) return [];
  /** @type {NativeStack[]} */
  const out = [];
  for (const row of value) {
    if (!row || typeof row.itemId !== "string" || !row.itemId) continue;
    const count = Math.trunc(Number(row.count) || 0);
    if (count <= 0 || isNativeCoin(row.itemId)) continue;
    const kind = typeof row.kind === "string" ? row.kind : "item";
    if (kind === "gear") continue;
    const current = out.find((entry) => entry.itemId === row.itemId);
    if (current) current.count += count;
    else out.push({ itemId: row.itemId, kind, count });
  }
  return out;
}

function loadBags() {
  bags.clear();
  /** @type {any} */
  let raw = null;
  try {
    raw = JSON.parse(fs.readFileSync(BAGS_FILE, "utf8"));
  } catch {
    return;
  }
  const now = Date.now();
  const list = raw && Array.isArray(raw.bags) ? raw.bags : [];
  for (const entry of list) {
    if (!entry || typeof entry.id !== "string") continue;
    const expiresAt = Number(entry.expiresAt) || 0;
    if (expiresAt <= now) continue;
    /** @type {Bag} */
    const bag = {
      id: entry.id,
      x: Number(entry.x) || 0,
      y: Number(entry.y) || 0,
      z: Number(entry.z) || 0,
      areaId: typeof entry.areaId === "string" ? entry.areaId : "",
      virtualWorld: Number(entry.virtualWorld) || 0,
      rp: sanitizeRpItems(entry.rp),
      native: sanitizeNativeItems(entry.native),
      owner: typeof entry.owner === "string" ? entry.owner : "",
      reason: typeof entry.reason === "string" ? entry.reason : "",
      createdAt: Number(entry.createdAt) || now,
      expiresAt,
      busy: false,
    };
    if (bagItemCount(bag) <= 0) continue;
    bags.set(bag.id, bag);
  }
}

/** @param {Bag} bag */
function destroyBagVisuals(bag) {
  if (bag.lootableId) {
    try {
      Lootables.remove(bag.lootableId);
    } catch {
      // Ja sumiu.
    }
    bag.lootableId = undefined;
  }
  try {
    Light.destroy(lightKey(bag));
  } catch {
    // Ja sumiu.
  }
}

/**
 * Baú visivel: um baú nativo do jogo, trancado e vazio (so enfeite; a coleta
 * e pelo F do hcrp-death), e uma luz quente e discreta em cima dele.
 * @param {Bag} bag
 */
function spawnBagVisuals(bag) {
  destroyBagVisuals(bag);
  const ttl = Math.max(1, Math.min(3600, Math.ceil((bag.expiresAt - Date.now()) / 1000)));

  try {
    /** @type {{ items: LootItem[], locked: boolean, open: boolean, virtualWorld?: number, map?: string }} */
    const options = { items: [], locked: true, open: false };
    if (bag.virtualWorld) options.virtualWorld = bag.virtualWorld;
    if (!isSharedMap(bag.areaId)) options.map = bag.areaId;
    const id = Lootables.place("chest", bag.x, bag.y, bag.z - config.bagGroundOffsetCm, Math.random() * 360, options);
    if (id) bag.lootableId = id;
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Nao foi possivel colocar o baú ${bag.id}; fica so a luz.`, error);
  }

  try {
    const light = Light.create(lightKey(bag), "point", {
      x: bag.x,
      y: bag.y,
      z: bag.z - config.bagGroundOffsetCm + config.bagLight.heightCm,
      color: config.bagLight.color,
      intensity: config.bagLight.intensity,
      radius: config.bagLight.radius,
      temperature: 2600,
      sourceRadius: 4,
      drawDistance: 3500,
      streamRange: 8000,
      ttl,
    });
    if (light) {
      if (!isSharedMap(bag.areaId)) light.setVirtualWorld(bag.virtualWorld, bag.areaId);
      else if (bag.virtualWorld) light.setVirtualWorld(bag.virtualWorld);
    }
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Nao foi possivel criar a luz do baú ${bag.id}.`, error);
  }
}

/** Lista enviada aos clientes (so o necessario para o prompt F). */
function bagsPayload() {
  return JSON.stringify(
    Array.from(bags.values()).map((bag) => ({ id: bag.id, x: bag.x, y: bag.y, z: bag.z }))
  );
}

function broadcastBags() {
  try {
    Events.emitAllClients("hcrp-death:bags", bagsPayload());
  } catch {
    // Sem jogadores.
  }
}

/**
 * Cria um baú no chao. Os itens JA devem ter saido de quem dropou.
 * @param {{ x: number, y: number, z: number, areaId?: string, virtualWorld?: number }} position
 * @param {Record<string, number>} rpItems itens do catalogo RP (id -> quantidade)
 * @param {NativeStack[]} nativeItems itens do jogo
 * @param {string} owner nome de quem deixou (so para log)
 * @param {string} reason "morte", "saiu morto", "dropou"
 * @returns {string|null} id do baú ou null se nao havia itens
 */
function createBag(position, rpItems, nativeItems, owner, reason) {
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y) || !Number.isFinite(position.z)) return null;
  const rp = sanitizeRpItems(rpItems);
  const native = sanitizeNativeItems(nativeItems);
  const now = Date.now();
  bagCounter += 1;
  /** @type {Bag} */
  const bag = {
    id: `${now.toString(36)}${bagCounter.toString(36)}`,
    x: position.x,
    y: position.y,
    z: position.z,
    areaId: String(position.areaId || ""),
    virtualWorld: Number(position.virtualWorld) || 0,
    rp,
    native,
    owner: String(owner || ""),
    reason: String(reason || ""),
    createdAt: now,
    expiresAt: now + config.bagLifetimeSeconds * 1000,
    busy: false,
  };
  if (bagItemCount(bag) <= 0) return null;

  bags.set(bag.id, bag);
  spawnBagVisuals(bag);
  saveBags();
  broadcastBags();
  console.log(
    `[${RESOURCE_NAME}] baú ${bag.id} (${reason}) de ${bag.owner}: ${JSON.stringify(rp)} + ${JSON.stringify(native)} em ` +
      `(${Math.round(bag.x)}, ${Math.round(bag.y)}, ${Math.round(bag.z)}).`
  );
  return bag.id;
}

/**
 * @param {string} bagId
 * @param {string} why
 */
function removeBag(bagId, why) {
  const bag = bags.get(bagId);
  if (!bag) return;
  bags.delete(bagId);
  destroyBagVisuals(bag);
  saveBags();
  broadcastBags();
  console.log(`[${RESOURCE_NAME}] baú ${bagId} removida (${why}).`);
}

function sweepBags() {
  const now = Date.now();
  for (const bag of Array.from(bags.values())) {
    if (bag.busy || bag.expiresAt > now) continue;
    removeBag(bag.id, `venceu: ${JSON.stringify(bag.rp)} + ${JSON.stringify(bag.native)} sumiram`);
  }
}

/** @type {Map<number, number>} */
const lastPickupAt = new Map();

Events.onClient("hcrp-death:pickup", (player, payload) => {
  const data = /** @type {any} */ (payload && typeof payload === "object" ? payload : {});
  const bagId = typeof data.bagId === "string" ? data.bagId : "";
  const now = Date.now();
  if (now - (lastPickupAt.get(player.id) || 0) < 600) return;
  lastPickupAt.set(player.id, now);

  if (core.isDeathLocked(player) || isPlayerDead(player)) return;
  const bag = bags.get(bagId);
  if (!bag || bag.busy) return;

  const position = positionOf(player);
  if (!position) return;
  const sameMap = (isSharedMap(position.areaId) && isSharedMap(bag.areaId)) || position.areaId === bag.areaId;
  const horizontal = Math.hypot(position.x - bag.x, position.y - bag.y);
  if (!sameMap || position.virtualWorld !== bag.virtualWorld || horizontal > config.pickupRangeCm || Math.abs(position.z - bag.z) > PICKUP_MAX_DZ_CM) {
    tell(player, "Chegue mais perto do baú para pegar.", COLOR_ERROR);
    return;
  }

  // O baú some na hora: tudo o que era do morto vai para quem apertou F.
  const rp = bag.rp;
  const stacks = bag.native;
  bag.rp = {};
  bag.native = [];
  removeBag(bag.id, `coletada por ${player.nickname}`);

  let taken = 0;
  for (const [itemId, qty] of Object.entries(rp)) {
    const count = Math.trunc(Number(qty) || 0);
    if (count <= 0) continue;
    core.addItem(player, itemId, count);
    taken += count;
  }
  deliverNativeStacks(player, stacks, (given, refused) => {
    taken += given;
    if (taken > 0) tell(player, `Voce pegou ${taken} item(ns) do baú.`, COLOR_OK);
    else if (refused.length === 0) tell(player, "O baú estava vazio.", COLOR_OK);
    if (refused.length > 0) {
      tell(player, `O jogo nao aceitou: ${refused.join(", ")}. Esses itens sumiram com o baú.`, COLOR_ERROR);
      console.warn(`[${RESOURCE_NAME}] baú de ${bag.owner} para ${player.nickname}: recusados ${refused.join(", ")}.`);
    }
  });
});

/**
 * Entrega os itens do jogo um a um (o jogo recusa a operacao inteira se um
 * item falhar). Respeita o limite por pilha do jogo; um desbloqueio que o
 * jogador ja tem (ex.: receita repetida) nao e entregue de novo.
 * @param {Player} player
 * @param {NativeStack[]} stacks
 * @param {(given: number, refused: string[]) => void} done
 */
function deliverNativeStacks(player, stacks, done) {
  /** @type {string[]} */
  const refused = [];
  let given = 0;
  /** @type {Array<{ itemId: string, count: number }>} */
  const parts = [];
  /** @type {any[]} */
  let owned = [];
  try {
    owned = player.inventory.list();
  } catch {
    owned = [];
  }
  for (const stack of stacks) {
    /** @type {any} */
    let def = null;
    try {
      def = InventoryCatalog.get(stack.itemId);
    } catch {
      def = null;
    }
    const max = def && Number(def.maxStack) > 0 ? Number(def.maxStack) : 0;
    let left = stack.count;
    if (max === 1) {
      // Desbloqueio (receita, vassoura, montaria): uma copia so.
      const has = owned.some((row) => row && row.itemId === stack.itemId);
      if (has) {
        refused.push(`${stack.itemId} x${left} (ja tinha)`);
        continue;
      }
      if (left > 1) refused.push(`${stack.itemId} x${left - 1} (repetido)`);
      left = 1;
    }
    while (left > 0) {
      const count = max > 0 ? Math.min(max, left) : left;
      parts.push({ itemId: stack.itemId, count });
      left -= count;
    }
  }
  if (parts.length === 0) {
    done(0, refused);
    return;
  }
  let pending = parts.length;
  let finished = false;
  const settleOne = () => {
    pending -= 1;
    if (pending === 0 && !finished) {
      finished = true;
      done(given, refused);
    }
  };
  for (const part of parts) {
    let answered = false;
    /** @param {any} err */
    const onResult = (err) => {
      if (answered) return;
      answered = true;
      if (err) refused.push(`${part.itemId} x${part.count}`);
      else given += part.count;
      settleOne();
    };
    try {
      player.inventory.patch([{ op: "give", itemId: part.itemId, count: part.count }], {}, (err) => {
        if (err) console.warn(`[${RESOURCE_NAME}] ${part.itemId} x${part.count} recusado para ${player.nickname}: ${err.message}`);
        onResult(err);
      });
    } catch (error) {
      onResult(error);
    }
    // Sem resposta do jogo: conta como recusado (o baú ja sumiu; nada duplica).
    setTimeout(() => onResult(new Error("sem resposta")), NATIVE_REMOVE_TIMEOUT_MS * 2);
  }
}

// ---------------------------------------------------------------------------
// Tirar tudo do jogador (desistir / sair morto)
// ---------------------------------------------------------------------------

/**
 * Tira os itens RP do jogador (todos, inclusive roupas vestidas, vassouras e
 * montarias). Roupas vestidas saem do corpo.
 * @param {Player} player
 * @returns {Record<string, number>}
 */
function takeRpItems(player) {
  const profile = core.ensureProfile(player);
  const owned = profile.items && typeof profile.items === "object" ? profile.items : {};
  /** @type {Record<string, number>} */
  const taken = {};
  /** @type {Set<string>} */
  const gearIds = new Set();
  try {
    for (const item of economy.getCatalog()) if (item.effect === "gear") gearIds.add(item.id);
  } catch {
    // Catalogo indisponivel: as roupas saem do inventario mesmo assim.
  }

  for (const [itemId, qty] of Object.entries(owned)) {
    const count = Math.trunc(Number(qty) || 0);
    if (count <= 0) continue;
    if (gearIds.has(itemId) && player.connected) {
      try {
        economy.releaseGear(player, itemId);
      } catch {
        // Ignora: a peca sai do inventario de qualquer jeito.
      }
    }
    if (core.removeItem(player, itemId, count)) taken[itemId] = count;
  }
  return taken;
}

/**
 * Linhas do inventario nativo que entram no baú (sem roupas nativas e sem moedas).
 * @param {Player} player
 * @returns {NativeStack[]}
 */
function droppableNativeRows(player) {
  let list = [];
  try {
    list = player.inventory.list();
  } catch {
    return [];
  }
  return sanitizeNativeItems(list.filter((row) => isDroppableNative(row)));
}

/** Gavetas do jogo cujo conteudo cai no baú (ingredientes, pocoes, plantas, receitas). */
const DROPPABLE_HOLDERS = new Set(["ResourceInventory", "SanctuaryWheel", "HealthPotionStorage", "RecipeInventory"]);
const DROPPABLE_ITEM_TYPES = new Set(["PotionUsable", "PlantUsable"]);

/**
 * Cai no baú? Ingredientes, pocoes, plantas, receitas, vassouras e montarias.
 * Ficam com o dono: roupas, moedas, itens de missao, anotacoes e ferramentas.
 * @param {any} row
 */
function isDroppableNative(row) {
  if (!row || typeof row.itemId !== "string" || !row.itemId) return false;
  if (isNativeCoin(row.itemId)) return false;
  if (row.kind === "gear" || row.kind === "tool") return false;
  if (row.kind === "mount") return true;
  /** @type {any} */
  let def = null;
  try {
    def = InventoryCatalog.get(row.itemId);
  } catch {
    def = null;
  }
  const holder = typeof row.holder === "string" && row.holder ? row.holder : def ? def.holder : "";
  if (holder === "MissionItems" || holder === "NoteInventory") return false;
  if (DROPPABLE_HOLDERS.has(holder)) return true;
  return Boolean(def && DROPPABLE_ITEM_TYPES.has(def.itemType));
}

/**
 * Desistiu (conectado): tudo vira um baú onde ele caiu. Galeoes ficam.
 * Itens do jogo so entram no baú depois que o jogo confirma a remocao.
 * @param {Player} player
 * @param {{ x: number, y: number, z: number, areaId: string, virtualWorld: number }|null} position
 * @param {string} reason
 * @param {() => void} [done]
 */
function dropEverything(player, position, reason, done) {
  const where = position || positionOf(player);
  const owner = displayName(player);
  const rp = takeRpItems(player);
  const native = droppableNativeRows(player);

  let finished = false;
  /** @param {NativeStack[]} removedNative */
  const finish = (removedNative) => {
    if (finished) return;
    finished = true;
    if (where) createBag(where, rp, removedNative, owner, reason);
    else console.warn(`[${RESOURCE_NAME}] ${owner} morreu sem posicao conhecida; itens perdidos: ${JSON.stringify(rp)}`);
    if (done) done();
  };

  if (native.length === 0) {
    finish([]);
    return;
  }

  const operations = native.map((stack) => ({ op: /** @type {"remove"} */ ("remove"), itemId: stack.itemId, count: stack.count }));
  try {
    player.inventory.patch(operations, {}, (err) => {
      if (finished) {
        // Confirmacao chegou depois do prazo: os itens sairam, entao viram outro baú.
        if (!err && where) createBag(where, {}, native, owner, reason);
        return;
      }
      if (err) {
        // Nada saiu do inventario do jogo: so os itens RP vao para o baú.
        console.warn(`[${RESOURCE_NAME}] Itens do jogo de ${owner} nao sairam (${err.message}); ficam com ele.`);
        finish([]);
        return;
      }
      finish(native);
    });
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao tirar os itens do jogo de ${owner}.`, error);
    finish([]);
  }
  setTimeout(() => {
    if (finished) return;
    // Sem confirmacao: nao arrisca duplicar, os itens do jogo ficam com o dono.
    console.warn(`[${RESOURCE_NAME}] O jogo nao confirmou a remocao dos itens de ${owner}; ficam com ele.`);
    finish([]);
  }, NATIVE_REMOVE_TIMEOUT_MS);
}

/**
 * Saiu morto: o inventario do jogo ja esta sendo descartado pelo runtime,
 * entao os itens saem do inventario SALVO (o que volta no proximo login).
 * @param {Player} player
 * @param {DeathState} state
 */
function dropOnDisconnect(player, state) {
  const owner = displayName(player);
  const rp = takeRpItems(player);
  const native = droppableNativeRows(player);
  try {
    const profile = core.ensureProfile(player);
    if (Array.isArray(profile.nativeInventory)) {
      // Fica tudo o que nunca entra em baú (roupas, moedas, missao, anotacoes, ferramentas).
      profile.nativeInventory = profile.nativeInventory.filter((/** @type {any} */ row) => row && !isDroppableNative(row));
    }
    core.saveNow();
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao limpar o inventario salvo de ${owner}.`, error);
  }
  const where = state.position || positionOf(player);
  if (where) createBag(where, rp, native, owner, "saiu morto");
  // O save do jogo ainda tem esses itens: ficam devidos ate o proximo login.
  addOwedItems(player, native);
}

// ---------------------------------------------------------------------------
// Acoes da tela de morte
// ---------------------------------------------------------------------------

/** @type {Map<number, number>} */
const lastActionAt = new Map();

/** @param {Player} player */
function rateLimited(player) {
  const now = Date.now();
  if (now - (lastActionAt.get(player.id) || 0) < 500) return true;
  lastActionAt.set(player.id, now);
  return false;
}

Events.onClient("hcrp-death:ready", (player) => {
  try {
    player.emit("hcrp-death:bags", bagsPayload());
  } catch {
    // Ignora.
  }
  const state = deaths.get(player.id);
  if (state) sendDeathState(player, state);
  else player.emit("hcrp-death:update", JSON.stringify({ dead: false, deathId: 0 }));
});

// O cliente acha que ja esta de pe mas a tela continua: o servidor decide.
Events.onClient("hcrp-death:sync", (player) => {
  if (rateLimited(player)) return;
  const state = deaths.get(player.id);
  debugLog(player, `pediu sincronizacao (${vitalsText(player)})${state ? ` na morte #${state.deathId}` : " fora do estado de morte"}.`);
  if (!state) {
    player.emit("hcrp-death:update", JSON.stringify({ dead: false, deathId: 0 }));
    return;
  }
  if (state.phase === "dead" && !state.soft && !state.busy && !state.pending && isConfirmedAlive(player)) {
    leaveDeath(player, "vivo (sincronizacao)");
    return;
  }
  sendDeathState(player, state);
});

Events.onClient("hcrp-death:callMedic", (player) => {
  if (rateLimited(player)) return;
  const state = deaths.get(player.id);
  if (!state || state.phase !== "dead" || state.busy) return;
  const now = Date.now();
  const cooldown = config.medicCallCooldownSeconds * 1000;
  if (state.medicCalledAt > 0 && now - state.medicCalledAt < cooldown) {
    sendDeathMessage(player, "Voce ja chamou um medbruxo. Aguarde para chamar de novo.", true);
    return;
  }
  state.medicCalledAt = now;

  const position = state.position || positionOf(player);
  const info = {
    playerId: player.id,
    name: displayName(player),
    position: position ? { x: position.x, y: position.y, z: position.z } : null,
    areaId: position ? position.areaId : "",
    diedAt: state.diedAt,
    calledAt: now,
  };

  // Gancho para o futuro sistema de medbruxos.
  try {
    Events.emit("hcrp-death:medicCalled", player, info);
  } catch {
    // Ninguem escutando.
  }
  if (medicProvider && typeof medicProvider.onCall === "function") {
    try {
      medicProvider.onCall(player, info);
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] Provedor de medbruxos falhou ao receber o chamado.`, error);
    }
  }

  const medics = medicsOnline();
  console.log(`[${RESOURCE_NAME}] ${player.nickname} chamou um medbruxo (${medics} online).`);
  sendDeathMessage(
    player,
    medics > 0
      ? `Chamado enviado a ${medics} medbruxo(s). Aguarde o atendimento.`
      : `Nenhum medbruxo online agora. Voce pode pagar ${config.reviveCost} galeoes para se recuperar aqui.`
  );
});

Events.onClient("hcrp-death:payRevive", (player) => {
  if (rateLimited(player)) return;
  const state = deaths.get(player.id);
  if (!state || state.phase !== "dead" || state.busy) return;

  if (medicsOnline() > 0) {
    sendDeathMessage(player, "Ha medbruxos online: chame um deles para ser atendido.", true);
    return;
  }
  if (!state.soft && !isPlayerDead(player)) {
    leaveDeath(player, "ja estava de pe");
    return;
  }

  const cost = config.reviveCost;
  debugLog(player, `pediu reviver pago (${cost} galeoes, saldo ${galleonsOf(player)}, ${vitalsText(player)}).`);
  // spendGalleons confere o saldo e desconta na mesma operacao.
  if (cost > 0 && !core.spendGalleons(player, cost)) {
    debugLog(player, "reviver pago recusado: saldo insuficiente.");
    sendDeathMessage(player, `Voce precisa de ${cost} galeoes para se recuperar aqui (tem ${galleonsOf(player)}).`, true);
    return;
  }

  state.busy = true;
  const revived = standUp(player, state);
  if (!revived) {
    if (cost > 0) core.addGalleons(player, cost);
    state.busy = false;
    debugLog(player, "revive() recusado pelo jogo; galeoes devolvidos.");
    sendDeathMessage(player, "Nao foi possivel se recuperar agora. Seus galeoes foram devolvidos.", true);
    return;
  }

  try {
    if (typeof core.restoreNeedsOnRevive === "function") core.restoreNeedsOnRevive(player);
  } catch {
    // Ignora.
  }
  console.log(`[${RESOURCE_NAME}] ${player.nickname} pagou ${cost} galeoes para reviver.`);
  debugLog(player, `revive() aceito apos pagar ${cost} galeoes; resetando o estado de morte.`);
  // Pagamento aprovado e revive aceito: sai da morte agora (tela, travas, voz).
  finishRevive(player, state, "reviver pago");
  tell(player, `Voce pagou ${cost} galeoes e se recuperou.`, COLOR_OK);
});

Events.onClient("hcrp-death:giveUp", (player) => {
  if (rateLimited(player)) return;
  const state = deaths.get(player.id);
  if (!state || state.phase !== "dead" || state.busy) return;
  if (Date.now() < state.giveUpAt) {
    sendDeathMessage(player, "Ainda nao e possivel desistir.", true);
    return;
  }

  state.busy = true;
  state.phase = "spawn";
  // Se o servidor cair agora, na volta ele so escolhe onde nascer (itens ja cairam).
  rememberDeath(player, state);
  sendDeathState(player, state);
  dropEverything(player, state.position, "morte", () => {
    if (!player.connected || deaths.get(player.id) !== state) return;
    state.busy = false;
    const opened = core.openSpawnPicker(player, (location) => respawnAt(player, state, location));
    if (!opened) respawnAt(player, state, null);
  });
  console.log(`[${RESOURCE_NAME}] ${player.nickname} desistiu.`);
  debugLog(player, `desistiu na morte #${state.deathId}; abrindo a escolha de spawn.`);
});

/**
 * @param {Player} player
 * @param {DeathState} state
 * @param {{ id: string, x: number, y: number, z: number, yaw: number }|null} location
 */
function respawnAt(player, state, location) {
  if (!player.connected) return;
  if (deaths.get(player.id) !== state) {
    // Foi revivido enquanto escolhia (admin/medbruxo): so leva ao local escolhido.
    if (location) {
      player
        .teleportAsync(location.x, location.y, location.z, { yaw: location.yaw, snapToGround: true })
        .then(() => player.emit("hcrp-spawn:arrived", JSON.stringify({ ok: true })))
        .catch(() => {});
    }
    return;
  }

  if (location) {
    try {
      // Mortes futuras desta conexao tambem voltam para ca.
      player.setSpawn({ position: { x: location.x, y: location.y, z: location.z }, yaw: location.yaw });
    } catch {
      // Ignora.
    }
  }

  let ok = false;
  try {
    ok = location
      ? player.respawn({ position: { x: location.x, y: location.y, z: location.z }, yaw: location.yaw })
      : player.respawn();
  } catch (error) {
    ok = false;
    console.warn(`[${RESOURCE_NAME}] respawn recusado para ${player.nickname}.`, error);
  }

  if (!ok) {
    // Ja estava de pe (ex.: revivido no meio do caminho): so leva ao local.
    if (!isPlayerDead(player)) {
      if (location) {
        player
          .teleportAsync(location.x, location.y, location.z, { yaw: location.yaw, snapToGround: true })
          .catch(() => {});
      }
      leaveDeath(player, "respawn sem corpo caido");
      return;
    }
    tell(player, "Nao foi possivel renascer agora. Tente escolher o local de novo.", COLOR_ERROR);
    core.openSpawnPicker(player, (next) => respawnAt(player, state, next));
    return;
  }

  console.log(`[${RESOURCE_NAME}] ${player.nickname} renasceu em ${location ? location.id : "spawn padrao"}.`);
  debugLog(player, `respawn() aceito para ${location ? `${location.id} (${Math.round(location.x)}, ${Math.round(location.y)}, ${Math.round(location.z)})` : "spawn padrao"}.`);
  state.pending = "respawn";
  if (state.respawnTimer) clearTimeout(state.respawnTimer);
  state.respawnTimer = setTimeout(() => {
    if (deaths.get(player.id) === state) leaveDeath(player, "respawn (sem confirmacao)");
  }, RESPAWN_TIMEOUT_MS);
}

// Saiu morto: conta como desistir.
Events.on("playerDisconnected", (player) => {
  lastActionAt.delete(player.id);
  lastPickupAt.delete(player.id);
  recentRevives.delete(player.id);
  leftDeathAt.delete(player.id);
  restoring.delete(player.id);
  owedBusy.delete(player.id);
  const owedTimer = owedTimers.get(player.id);
  if (owedTimer) clearTimeout(owedTimer);
  owedTimers.delete(player.id);
  const state = deaths.get(player.id);
  const key = accountKeyOf(player);
  const entry = key ? pendingDeaths.get(key) : undefined;
  if (!state && !entry) return;
  // Caido (ou voltando caido depois de um reinicio): os pertences ficam no chao.
  const dropAt = state ? (state.phase === "dead" ? state.position : null) : entry && entry.phase === "dead" ? entry.position : null;
  if (dropAt) {
    try {
      dropOnDisconnect(player, /** @type {any} */ ({ position: dropAt }));
      console.log(`[${RESOURCE_NAME}] ${player.nickname} saiu morto: desistiu, pertences ficaram no chao.`);
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao dropar os pertences de ${player.nickname}.`, error);
    }
  }
  // Saiu morto = desistiu: no proximo login escolhe onde nascer (sem "Ultima localizacao").
  try {
    core.forgetLastPosition(player);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao esquecer a ultima posicao de ${player.nickname}.`, error);
  }
  if (key && pendingDeaths.delete(key)) savePendingDeaths();
  if (!state) return;
  if (state.respawnTimer) clearTimeout(state.respawnTimer);
  deaths.delete(player.id);
  core.setDeathLocked(player, false);
});

/**
 * "Voltar ao Mundo Bruxo" (hcrp-core): quem tem morte em aberto volta caido
 * onde estava; quem ja tinha desistido (itens no chao) escolhe onde nascer.
 * @param {Player} player
 */
function spawnInterceptor(player) {
  const key = accountKeyOf(player);
  const entry = key ? pendingDeaths.get(key) : undefined;
  if (!entry) return null;
  if (entry.phase === "spawn") {
    pendingDeaths.delete(key);
    savePendingDeaths();
    debugLog(player, "voltou depois de desistir (servidor reiniciou na escolha de spawn); abrindo a escolha.");
    return { hideLast: true };
  }
  debugLog(player, `voltou com morte em aberto; indo direto ao ponto da morte.`);
  const pos = entry.position;
  return { location: { id: RESTORED_LOCATION_ID, x: pos.x, y: pos.y, z: pos.z, yaw: 0 } };
}

/**
 * Reload do resource no meio da escolha de spawn: abre a escolha de novo.
 * @param {Player} player
 * @param {PendingDeath} entry
 */
function reopenSpawnChoice(player, entry) {
  const key = accountKeyOf(player);
  if (key) {
    pendingDeaths.delete(key);
    savePendingDeaths();
  }
  const opened = core.openSpawnPicker(player, (location) => {
    if (!location || !player.connected) return;
    let ok = false;
    try {
      ok = player.respawn({ position: { x: location.x, y: location.y, z: location.z }, yaw: location.yaw });
    } catch {
      ok = false;
    }
    if (!ok) {
      player
        .teleportAsync(location.x, location.y, location.z, { yaw: location.yaw, snapToGround: true })
        .then(() => player.emit("hcrp-spawn:arrived", JSON.stringify({ ok: true })))
        .catch(() => {});
    } else {
      player.emit("hcrp-spawn:arrived", JSON.stringify({ ok: true }));
    }
  });
  debugLog(player, `escolha de spawn reaberta apos reload (${opened ? "aberta" : "nao abriu"}); posicao ${JSON.stringify(entry.position)}.`);
}

/** @param {Player} player */
function sendBagsTo(player) {
  try {
    if (player && player.connected) player.emit("hcrp-death:bags", bagsPayload());
  } catch {
    // Jogador saindo.
  }
}

// Entrou no mundo: manda os baús de novo (o pedido do cliente pode ter se perdido na conexao).
Events.on("loadingFinished", (player) => {
  sendBagsTo(player);
  armOwedItems(player);
});

// Chegou ao ponto da morte restaurada: deita de novo e trava a tela.
Events.on("hcrp-core:spawned", (/** @type {any} */ who, locationId) => {
  const player = /** @type {Player} */ (who);
  sendBagsTo(player);
  if (player) armOwedItems(player);
  if (!player || !player.connected || locationId !== RESTORED_LOCATION_ID) return;
  const entry = pendingDeaths.get(accountKeyOf(player));
  if (!entry || entry.phase !== "dead") return;
  restoreDeath(player, entry);
});

// Toda conexao nasce com o respawn automatico desligado (ver holdRespawn).
Events.on("playerConnected", (player) => {
  if (player) holdRespawn(player);
});

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------

/** @type {any} */
let tickTimer = null;

function tick() {
  sweepBags();
  // Mantem a tela de morte atualizada (medbruxos online, saldo).
  for (const player of PlayerManager.getAll()) {
    const state = deaths.get(player.id);
    if (!state || state.phase !== "dead" || !player.connected) continue;
    // Revive que o servidor confirma mas cujo evento se perdeu: nao deixa a tela presa.
    if (state.soft) {
      // Corpo deitado: se levantou sozinho, deita de novo.
      try {
        if (!isPlayerDead(player) && !player.isRagdoll()) player.setRagdoll(true);
      } catch {
        // Ignora.
      }
    } else if (!state.busy && !state.pending && Date.now() - state.diedAt > 3000 && isConfirmedAlive(player)) {
      leaveDeath(player, "vivo confirmado pelo servidor");
      continue;
    }
    holdRespawn(player);
    sendDeathState(player, state);
  }
}

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  loadConfig();
  loadBags();
  loadPendingDeaths();
  loadOwedItems();
  core.setSpawnInterceptor(spawnInterceptor);
  for (const bag of bags.values()) spawnBagVisuals(bag);
  broadcastBags();
  tickTimer = setInterval(tick, TICK_MS);

  // Reload do resource: segura o respawn de todos e quem ja estava morto volta a ver a tela.
  for (const player of PlayerManager.getAll()) {
    if (!player.connected) continue;
    holdRespawn(player);
    const entry = pendingDeaths.get(accountKeyOf(player));
    if (entry && entry.phase === "spawn") {
      // Recarregou no meio da escolha de spawn (itens ja cairam): reabre a escolha.
      reopenSpawnChoice(player, entry);
      continue;
    }
    if (isPlayerDead(player)) enterDeath(player, { position: entry ? entry.position : null });
    else if (entry && core.isInWorld && core.isInWorld(player)) restoreDeath(player, entry);
  }
  console.log(
    `[${RESOURCE_NAME}] pronto: desistir apos ${config.giveUpDelaySeconds}s, reviver por ${config.reviveCost} galeoes, ` +
      `baús por ${config.bagLifetimeSeconds}s (${bags.size} restaurada(s)), ${pendingDeaths.size} morte(s) em aberto.`
  );
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  saveBags();
  // As mortes em aberto ficam no disco: quem estava caido volta caido.
  savePendingDeaths();
  try {
    core.setSpawnInterceptor(null);
  } catch {
    // hcrp-core ja parou.
  }
  for (const bag of bags.values()) destroyBagVisuals(bag);
  for (const player of PlayerManager.getAll()) {
    try {
      player.setAutoRespawn(null);
    } catch {
      // Ignora.
    }
    if (!deaths.has(player.id)) continue;
    core.setDeathLocked(player, false);
    core.cancelSpawnPicker(player);
    setVoiceMuted(player, false);
    try {
      player.setAutoRespawn(null);
    } catch {
      // Ignora.
    }
  }
  deaths.clear();
});

// ---------------------------------------------------------------------------
// API para outros resources
// ---------------------------------------------------------------------------

Exports.register("death", {
  /** Esta morto (tela de morte ativa)? */
  isDead: (/** @type {Player} */ player) => Boolean(player) && deaths.has(player.id),
  /** Jogadores mortos agora (para a lista de chamados do futuro medbruxo). */
  listDead: () =>
    PlayerManager.getAll()
      .filter((player) => deaths.has(player.id))
      .map((player) => {
        const state = /** @type {DeathState} */ (deaths.get(player.id));
        return {
          playerId: player.id,
          name: displayName(player),
          phase: state.phase,
          diedAt: state.diedAt,
          medicCalledAt: state.medicCalledAt,
          position: state.position ? { x: state.position.x, y: state.position.y, z: state.position.z } : null,
        };
      }),
  /**
   * Gancho do sistema de medbruxos: countOnline() diz quantos estao em servico;
   * onCall(paciente, info) recebe cada chamado. Passe null para remover.
   */
  registerMedicProvider: (/** @type {any} */ provider) => {
    medicProvider = provider && typeof provider.countOnline === "function" ? provider : null;
    return true;
  },
  medicsOnline: () => medicsOnline(),
  /**
   * Medbruxo revive o paciente onde ele caiu (o sistema de medbruxo valida
   * quem e medbruxo; aqui so conferimos estado e distancia).
   */
  reviveByMedic: (/** @type {Player} */ medic, /** @type {Player} */ patient) => {
    if (!medic || !patient || !medic.connected || !patient.connected) return { ok: false, message: "Jogador desconectado." };
    const state = deaths.get(patient.id);
    if (!state || state.phase !== "dead" || state.busy) return { ok: false, message: "Esse jogador nao esta caido." };
    if (deaths.has(medic.id)) return { ok: false, message: "Voce esta caido." };
    const a = positionOf(medic);
    const b = positionOf(patient);
    if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > MEDIC_REVIVE_RANGE_CM) {
      return { ok: false, message: "Chegue mais perto do paciente." };
    }
    const ok = standUp(patient, state);
    if (!ok) return { ok: false, message: "Nao foi possivel reviver agora." };
    try {
      if (typeof core.restoreNeedsOnRevive === "function") core.restoreNeedsOnRevive(patient);
    } catch {
      // Ignora.
    }
    debugLog(patient, `revivido pelo medbruxo ${medic.nickname}#${medic.id}.`);
    finishRevive(patient, state, `medbruxo ${medic.nickname}`);
    tell(patient, `${displayName(medic)} cuidou de voce.`, COLOR_OK);
    return { ok: true, message: `${displayName(patient)} foi revivido.` };
  },
  /**
   * Cria um baú no chao (usada pelo dropar do inventario). Os itens JA
   * devem ter saido do jogador. Retorna o id ou null.
   */
  createBag: (
    /** @type {any} */ position,
    /** @type {Record<string, number>} */ rpItems,
    /** @type {NativeStack[]} */ nativeItems,
    /** @type {string} */ owner,
    /** @type {string} */ reason
  ) => createBag(position, rpItems || {}, nativeItems || [], owner, reason || "dropou"),
  /** Posicao usada paro baús (com mapa e mundo virtual). */
  positionOf: (/** @type {Player} */ player) => positionOf(player),
});
