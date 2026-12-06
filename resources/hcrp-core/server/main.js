/**
 * hcrp-core
 * ------------------------------------------------------------------
 * Dono dos dados persistentes do servidor:
 *   - carrega e salva os perfis dos jogadores em data/hogwarts-rp/players.json
 *   - define o spawn inicial em Hogwarts
 *   - aplica a casa ja escolhida quando o jogador entra no mundo
 *   - expoe uma API (export "store") para os outros resources
 *
 * Regras de seguranca:
 *   - dados e permissoes ficam SOMENTE no servidor;
 *   - o identificador usado para perfil e permissao e o accountId,
 *     que e provado pelo cliente no handshake (nao use nickname/hardwareId);
 *   - valores vindos do cliente nunca sao confiados sem validacao.
 */

const fs = require("fs");
const path = require("path");

const RESOURCE_NAME = "hcrp-core";
const SERVER_ROOT = process.cwd();
const CONFIG_FILE = path.join(SERVER_ROOT, "resources", RESOURCE_NAME, "config.json");
const DATA_DIR = path.join(SERVER_ROOT, "data", "hogwarts-rp");
const DATA_FILE = path.join(DATA_DIR, "players.json");
// Lista de admins vive em data/ (nunca em resources/) para sobreviver a
// reinicios e a atualizacoes que substituem a pasta resources.
const ADMINS_FILE = path.join(DATA_DIR, "admins.json");
const SAVE_DELAY_MS = 2500;
/** De quanto em quanto tempo a posicao dos jogadores e lida para a "Ultima localizacao". */
const POSITION_SNAPSHOT_MS = 10000;
/** Distancia minima (cm) andada para gravar uma nova "Ultima localizacao". */
const POSITION_MIN_MOVE_CM = 100;
/** Espera apos o teleporte do spawn antes de comecar a gravar a posicao. */
const POSITION_TRACK_DELAY_MS = 3000;

/**
 * @typedef {Object} SpawnConfig
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} yaw
 */

/**
 * @typedef {Object} SpawnLocationConfig
 * @property {string} id
 * @property {string} label
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} yaw
 */

/**
 * @typedef {Object} RpDateConfig
 * @property {number} day
 * @property {number} month
 * @property {number} year
 */

/**
 * @typedef {Object} NeedsConfig
 * @property {number} tickIntervalMs
 * @property {number} hungerDecay
 * @property {number} thirstDecay
 */

/**
 * @typedef {Object} CoreConfig
 * @property {string[]} admins
 * @property {SpawnConfig} spawn
 * @property {SpawnLocationConfig[]} spawnLocations
 * @property {number} startingGalleons
 * @property {number} proximityChatRange
 * @property {number} chatRateLimitMs
 * @property {RpDateConfig} rpDate
 * @property {NeedsConfig} needs
 * @property {string[]} professores accountIds com cargo de professor (ate existir o sistema de cargos)
 */

/**
 * @typedef {Object} PlayerProfile
 * @property {string} accountId
 * @property {string} nickname
 * @property {"Gryffindor"|"Hufflepuff"|"Ravenclaw"|"Slytherin"|null} house
 * @property {number} galleons
 * @property {number} hunger
 * @property {number} thirst
 * @property {Record<string, number>} items
 * @property {number} createdAt
 * @property {number} lastSeen
 * @property {{ x: number, y: number, z: number, yaw: number }|null} lastPosition
 * @property {number} matricula Numero de matricula na Academia (1, 2, 3... por ordem de cadastro)
 */

/** @type {CoreConfig} */
const DEFAULT_CONFIG = {
  admins: [],
  spawn: { x: 366784, y: -461527, z: -82610, yaw: -130 },
  spawnLocations: [
    { id: "hogwarts", label: "Castelo de Hogwarts", x: 366784, y: -461527, z: -82610, yaw: -130 },
    { id: "hogsmeade", label: "Hogsmeade", x: 367500, y: -462000, z: -82000, yaw: 45 },
    { id: "expresso", label: "Expresso de Hogwarts", x: 368000, y: -460000, z: -81500, yaw: 180 },
  ],
  startingGalleons: 100,
  proximityChatRange: 2000,
  chatRateLimitMs: 1200,
  rpDate: { day: 11, month: 2, year: 1920 },
  needs: { tickIntervalMs: 60000, hungerDecay: 1, thirstDecay: 2 },
  professores: [],
};

/** @type {CoreConfig} */
let config = clone(DEFAULT_CONFIG);

/** Lista de accountIds com permissao de admin (fonte: data/hogwarts-rp/admins.json). */
/** @type {string[]} */
let adminList = [];

/** @type {{ version: number, players: Record<string, PlayerProfile> }} */
let data = { version: 1, players: {} };

let dirty = false;
/** @type {any} */
let saveTimer = null;
/** @type {any} */
let autosaveInterval = null;
/** @type {any} */
let positionInterval = null;

const HOUSE_IDS = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];

/**
 * Chave de perfil fixada na conexao. O accountId pode ficar vazio durante
 * playerDisconnect; guardar a chave evita cair em nickname (que nao e prova
 * de identidade) e evita salvar no perfil errado.
 * @type {Map<number, string>}
 */
const sessionKeys = new Map();

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/**
 * Copia profunda simples para objetos de configuracao (apenas JSON).
 * @template T
 * @param {T} value
 * @returns {T}
 */
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Limita um numero inteiro a uma faixa.
 * @param {unknown} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
function clampInt(value, min, max, fallback) {
  const number = typeof value === "number" ? Math.trunc(value) : Number.NaN;
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/**
 * Retorna o identificador persistente do jogador.
 * accountId e provado no handshake. Se ele vier vazio durante a saida,
 * usamos a chave guardada no playerConnect; nunca nickname, que qualquer
 * cliente pode repetir.
 * @param {Player} player
 * @returns {string}
 */
function profileKey(player) {
  if (player.accountId) {
    sessionKeys.set(player.id, player.accountId);
    return player.accountId;
  }

  const cached = sessionKeys.get(player.id);
  if (cached) return cached;

  // Fallback apenas para uma conexao sem accountId: nao persiste entre sessoes.
  return "session:" + player.id;
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function isAdmin(player) {
  return Boolean(player.accountId) && adminList.includes(player.accountId);
}

/**
 * Cargo de professor. Por enquanto vem da lista "professores" do config.json;
 * quando o sistema de cargos existir, so esta funcao precisa mudar.
 * @param {Player} player
 * @returns {boolean}
 */
function isProfessor(player) {
  return Boolean(player.accountId) && config.professores.includes(player.accountId);
}

// ---------------------------------------------------------------------------
// Configuracao
// ---------------------------------------------------------------------------

function loadConfig() {
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });

    if (!fs.existsSync(CONFIG_FILE)) {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2), "utf8");
      config = clone(DEFAULT_CONFIG);
      console.log(`[${RESOURCE_NAME}] config.json criado com os valores padrao.`);
      return;
    }

    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")) || {};
    const rawSpawn = raw.spawn && typeof raw.spawn === "object" ? raw.spawn : {};
    const rawDate = raw.rpDate && typeof raw.rpDate === "object" ? raw.rpDate : {};
    const rawNeeds = raw.needs && typeof raw.needs === "object" ? raw.needs : {};
    const rawSpawnLocations = Array.isArray(raw.spawnLocations) ? raw.spawnLocations : [];

    config = {
      admins: Array.isArray(raw.admins)
        ? raw.admins.filter((id) => typeof id === "string" && id.trim().length > 0)
        : [],
      spawn: {
        x: clampInt(rawSpawn.x, -100000000, 100000000, DEFAULT_CONFIG.spawn.x),
        y: clampInt(rawSpawn.y, -100000000, 100000000, DEFAULT_CONFIG.spawn.y),
        z: clampInt(rawSpawn.z, -100000000, 100000000, DEFAULT_CONFIG.spawn.z),
        yaw: clampInt(rawSpawn.yaw, -360, 360, DEFAULT_CONFIG.spawn.yaw),
      },
      spawnLocations: rawSpawnLocations.map((loc) => ({
        id: typeof loc.id === "string" ? loc.id : "",
        label: typeof loc.label === "string" ? loc.label : "Local",
        x: clampInt(loc.x, -100000000, 100000000, DEFAULT_CONFIG.spawn.x),
        y: clampInt(loc.y, -100000000, 100000000, DEFAULT_CONFIG.spawn.y),
        z: clampInt(loc.z, -100000000, 100000000, DEFAULT_CONFIG.spawn.z),
        yaw: clampInt(loc.yaw, -360, 360, DEFAULT_CONFIG.spawn.yaw),
      })).filter((loc) => loc.id),
      startingGalleons: clampInt(raw.startingGalleons, 0, 1000000, DEFAULT_CONFIG.startingGalleons),
      proximityChatRange: clampInt(raw.proximityChatRange, 100, 50000, DEFAULT_CONFIG.proximityChatRange),
      chatRateLimitMs: clampInt(raw.chatRateLimitMs, 0, 60000, DEFAULT_CONFIG.chatRateLimitMs),
      rpDate: {
        day: clampInt(rawDate.day, 1, 31, DEFAULT_CONFIG.rpDate.day),
        month: clampInt(rawDate.month, 1, 12, DEFAULT_CONFIG.rpDate.month),
        year: clampInt(rawDate.year, 0, 9999, DEFAULT_CONFIG.rpDate.year),
      },
      needs: {
        tickIntervalMs: clampInt(rawNeeds.tickIntervalMs, 5000, 600000, DEFAULT_CONFIG.needs.tickIntervalMs),
        hungerDecay: clampInt(rawNeeds.hungerDecay, 0, 25, DEFAULT_CONFIG.needs.hungerDecay),
        thirstDecay: clampInt(rawNeeds.thirstDecay, 0, 25, DEFAULT_CONFIG.needs.thirstDecay),
      },
      professores: Array.isArray(raw.professores)
        ? raw.professores.filter((id) => typeof id === "string" && id.trim().length > 0).map((id) => id.trim())
        : [],
    };

    console.log(
      `[${RESOURCE_NAME}] config carregada: ${config.admins.length} admin(s), ` +
        `spawn (${config.spawn.x}, ${config.spawn.y}, ${config.spawn.z}), ` +
        `chat ${config.proximityChatRange} cm.`
    );
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler config.json; usando padroes.`, error);
    config = clone(DEFAULT_CONFIG);
  }
}

function saveConfig() {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), "utf8");
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar config.json.`, error);
    return false;
  }
}

/**
 * Carrega a lista de admins de data/hogwarts-rp/admins.json.
 * Na primeira execucao, migra os admins que estiverem no config.json.
 */
function loadAdmins() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });

    if (fs.existsSync(ADMINS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(ADMINS_FILE, "utf8"));
      if (raw && Array.isArray(raw.admins)) {
        adminList = raw.admins.filter(
          (id) => typeof id === "string" && id.trim().length > 0
        );
        console.log(`[${RESOURCE_NAME}] ${adminList.length} admin(s) carregado(s) de admins.json.`);
        return;
      }
    }

    // Migracao: aproveita a lista antiga que ficava no config.json.
    adminList = config.admins.slice();
    saveAdmins();
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao carregar admins.json; usando config.json.`, error);
    adminList = config.admins.slice();
  }
}

function saveAdmins() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tempFile = `${ADMINS_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify({ admins: adminList }, null, 2), "utf8");
    try {
      fs.renameSync(tempFile, ADMINS_FILE);
    } catch {
      // No Windows, rename sobre arquivo existente pode falhar.
      fs.copyFileSync(tempFile, ADMINS_FILE);
      fs.unlinkSync(tempFile);
    }

    // Mantem o config.json em sincronia apenas para leitura/backup.
    config.admins = adminList.slice();
    saveConfig();
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar admins.json.`, error);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Persistencia
// ---------------------------------------------------------------------------

function loadData() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });

    if (!fs.existsSync(DATA_FILE)) {
      data = { version: 1, players: {} };
      console.log(`[${RESOURCE_NAME}] players.json ainda nao existe; sera criado no primeiro login.`);
      return;
    }

    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!raw || typeof raw !== "object" || typeof raw.players !== "object" || raw.players === null) {
      throw new Error("formato invalido");
    }

    data = { version: 1, players: raw.players };
    backfillMatriculas();
    console.log(
      `[${RESOURCE_NAME}] ${Object.keys(data.players).length} perfil(is) carregado(s) de data/hogwarts-rp/players.json.`
    );
  } catch (error) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const corruptFile = `${DATA_FILE}.corrompido-${stamp}`;
    console.error(`[${RESOURCE_NAME}] players.json invalido. Movendo para ${corruptFile}.`, error);
    try {
      if (fs.existsSync(DATA_FILE)) fs.renameSync(DATA_FILE, corruptFile);
    } catch (renameError) {
      console.error(`[${RESOURCE_NAME}] Nao foi possivel mover o arquivo corrompido.`, renameError);
    }
    data = { version: 1, players: {} };
  }
}

function saveData() {
  if (!dirty) return;

  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });

    const json = JSON.stringify(data, null, 2);
    const tempFile = DATA_FILE + ".tmp";
    fs.writeFileSync(tempFile, json, "utf8");

    if (fs.existsSync(DATA_FILE)) {
      try {
        fs.copyFileSync(DATA_FILE, DATA_FILE + ".bak");
      } catch (backupError) {
        console.warn(`[${RESOURCE_NAME}] Nao foi possivel criar backup do players.json.`, backupError);
      }
    }

    try {
      fs.renameSync(tempFile, DATA_FILE);
    } catch {
      // No Windows, rename sobre um arquivo existente pode falhar.
      fs.copyFileSync(tempFile, DATA_FILE);
      fs.unlinkSync(tempFile);
    }

    dirty = false;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar players.json.`, error);
  }
}

function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveData();
  }, SAVE_DELAY_MS);
}

// ---------------------------------------------------------------------------
// Perfis
// ---------------------------------------------------------------------------

/**
 * Notifica outros resources (ex.: hcrp-hud) sobre alteracao de perfil do jogador.
 * @param {Player} player
 */
function notifyProfileChanged(player) {
  try {
    Events.emit("hcrp-core:profileChanged", player);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao notificar alteracao de perfil.`, error);
  }
}

/**
 * Garante que o jogador tenha um perfil e devolve o objeto.
 * @param {Player} player
 * @returns {PlayerProfile}
 */
/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isValidMatricula(value) {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * Proximo numero de matricula livre: maior existente + 1. Numeros nunca sao
 * reaproveitados e continuam crescendo (1, 2, ... 300, 301 ... 1000 ...).
 * @returns {number}
 */
function nextMatricula() {
  let max = 0;
  for (const profile of Object.values(data.players)) {
    if (profile && isValidMatricula(profile.matricula) && profile.matricula > max) max = profile.matricula;
  }
  return max + 1;
}

/** Da matricula aos perfis antigos que ainda nao tem, por ordem de cadastro. */
function backfillMatriculas() {
  const missing = Object.values(data.players)
    .filter((profile) => profile && typeof profile === "object" && !isValidMatricula(profile.matricula))
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  for (const profile of missing) {
    profile.matricula = nextMatricula();
  }
  if (missing.length > 0) {
    dirty = true;
    console.log(`[${RESOURCE_NAME}] matricula atribuida a ${missing.length} perfil(is) antigo(s).`);
  }
}

function ensureProfile(player) {
  const key = profileKey(player);
  let profile = data.players[key];

  if (!profile || typeof profile !== "object") {
    profile = {
      accountId: player.accountId || "",
      nickname: player.nickname,
      house: null,
      galleons: config.startingGalleons,
      hunger: 100,
      thirst: 100,
      items: {},
      createdAt: Date.now(),
      lastSeen: Date.now(),
      lastPosition: null,
      matricula: nextMatricula(),
    };
    data.players[key] = profile;
    dirty = true;
  }

  if (!isValidMatricula(profile.matricula)) {
    profile.matricula = nextMatricula();
    dirty = true;
  }

  profile.nickname = player.nickname;
  profile.accountId = player.accountId || profile.accountId || "";
  profile.lastSeen = Date.now();

  if (!profile.items || typeof profile.items !== "object") profile.items = {};
  if (typeof profile.galleons !== "number" || !Number.isFinite(profile.galleons)) {
    profile.galleons = config.startingGalleons;
  }
  profile.hunger = clampInt(profile.hunger, 0, 100, 100);
  profile.thirst = clampInt(profile.thirst, 0, 100, 100);

  return profile;
}

/**
 * Aplica a casa RP. A primeira escolha e definitiva.
 * @param {Player} player
 * @param {"Gryffindor"|"Hufflepuff"|"Ravenclaw"|"Slytherin"} house
 * @returns {boolean}
 */
function setHouse(player, house) {
  if (!HOUSE_IDS.includes(house)) return false;

  const profile = ensureProfile(player);
  if (profile.house === house) return true;
  if (profile.house) return false;

  profile.house = house;
  scheduleSave();
  notifyProfileChanged(player);
  return true;
}

/**
 * @param {Player} player
 * @returns {PlayerProfile}
 */
function getProfile(player) {
  return ensureProfile(player);
}

/**
 * @param {Player} player
 * @param {number} amount
 * @returns {number} saldo final
 */
function addGalleons(player, amount) {
  const profile = ensureProfile(player);
  const delta = typeof amount === "number" ? Math.trunc(amount) : 0;
  if (!Number.isFinite(delta) || delta === 0) return profile.galleons;

  profile.galleons = Math.max(0, Math.min(100000000, profile.galleons + delta));
  scheduleSave();
  notifyProfileChanged(player);
  return profile.galleons;
}

/**
 * @param {Player} player
 * @param {number} amount
 * @returns {boolean}
 */
function spendGalleons(player, amount) {
  const profile = ensureProfile(player);
  const cost = typeof amount === "number" ? Math.trunc(amount) : 0;
  if (!Number.isFinite(cost) || cost <= 0 || profile.galleons < cost) return false;

  profile.galleons -= cost;
  scheduleSave();
  notifyProfileChanged(player);
  return true;
}

/**
 * @param {Player} from
 * @param {Player} to
 * @param {number} amount
 * @returns {boolean}
 */
function transferGalleons(from, to, amount) {
  const value = typeof amount === "number" ? Math.trunc(amount) : 0;
  if (!Number.isFinite(value) || value <= 0) return false;
  if (!spendGalleons(from, value)) return false;
  addGalleons(to, value);
  return true;
}

/**
 * @param {Player} player
 * @param {string} itemId
 * @param {number} [quantity]
 * @returns {number}
 */
function addItem(player, itemId, quantity = 1) {
  const profile = ensureProfile(player);
  const qty = Math.max(1, Math.trunc(quantity) || 1);
  profile.items[itemId] = (profile.items[itemId] || 0) + qty;
  scheduleSave();
  notifyProfileChanged(player);
  return profile.items[itemId];
}

/**
 * @param {Player} player
 * @param {string} itemId
 * @param {number} [quantity]
 * @returns {boolean}
 */
function removeItem(player, itemId, quantity = 1) {
  const profile = ensureProfile(player);
  const qty = Math.max(1, Math.trunc(quantity) || 1);
  const current = profile.items[itemId] || 0;
  if (current < qty) return false;

  const next = current - qty;
  if (next <= 0) delete profile.items[itemId];
  else profile.items[itemId] = next;

  scheduleSave();
  notifyProfileChanged(player);
  return true;
}

/**
 * @param {Player} player
 * @returns {{ hunger: number, thirst: number }}
 */
function getNeeds(player) {
  const profile = ensureProfile(player);
  return { hunger: profile.hunger, thirst: profile.thirst };
}

/**
 * Atualiza um campo de necessidade (0..100) com persistencia e notificacao.
 * @param {Player} player
 * @param {"hunger"|"thirst"} key
 * @param {number} value
 * @returns {number}
 */
function setNeed(player, key, value) {
  const profile = ensureProfile(player);
  const next = clampInt(value, 0, 100, profile[key]);
  if (profile[key] === next) return next;
  profile[key] = next;
  scheduleSave();
  notifyProfileChanged(player);
  return next;
}

/**
 * @param {Player} player
 * @param {"hunger"|"thirst"} key
 * @param {number} delta
 * @returns {number}
 */
function addNeed(player, key, delta) {
  const profile = ensureProfile(player);
  const amount = typeof delta === "number" ? Math.trunc(delta) : 0;
  if (!Number.isFinite(amount) || amount === 0) return profile[key];
  return setNeed(player, key, profile[key] + amount);
}

/**
 * @param {Player} player
 * @param {number} value
 * @returns {number}
 */
function setHunger(player, value) {
  return setNeed(player, "hunger", value);
}

/**
 * @param {Player} player
 * @param {number} delta
 * @returns {number}
 */
function addHunger(player, delta) {
  return addNeed(player, "hunger", delta);
}

/**
 * @param {Player} player
 * @param {number} value
 * @returns {number}
 */
function setThirst(player, value) {
  return setNeed(player, "thirst", value);
}

/**
 * @param {Player} player
 * @param {number} delta
 * @returns {number}
 */
function addThirst(player, delta) {
  return addNeed(player, "thirst", delta);
}

/**
 * Garante um piso minimo de necessidades ao reviver/respawnar apos morte.
 * @param {Player} player
 * @param {number} [floor]
 */
function restoreNeedsOnRevive(player, floor = 50) {
  const profile = ensureProfile(player);
  const minVal = clampInt(floor, 0, 100, 50);
  let changed = false;
  if (profile.hunger < minVal) {
    profile.hunger = minVal;
    changed = true;
  }
  if (profile.thirst < minVal) {
    profile.thirst = minVal;
    changed = true;
  }
  if (changed) {
    scheduleSave();
    notifyProfileChanged(player);
  }
}

/**
 * @returns {number}
 */
function getRegisteredCount() {
  return Object.keys(data.players).length;
}

/**
 * @param {Player} player
 * @returns {{ house: string|null, galleons: number, hunger: number, thirst: number, items: Record<string, number> }}
 */
function getPublicProfile(player) {
  const profile = ensureProfile(player);
  return {
    house: profile.house,
    galleons: profile.galleons,
    hunger: profile.hunger,
    thirst: profile.thirst,
    items: { ...profile.items },
  };
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  loadConfig();
  loadAdmins();
  loadData();

  const spawnOk = World.setSpawn({
    position: { x: config.spawn.x, y: config.spawn.y, z: config.spawn.z },
    yaw: config.spawn.yaw,
  });

  if (!spawnOk) {
    console.warn(`[${RESOURCE_NAME}] World.setSpawn recusou o spawn configurado.`);
  }

  const dateOk = World.setDate(config.rpDate.day, config.rpDate.month, config.rpDate.year);
  if (!dateOk) {
    console.warn(`[${RESOURCE_NAME}] World.setDate recusou a data configurada.`);
  }

  // Recarregar o resource nao dispara playerConnect de novo. Reaplica o
  // perfil aos jogadores que ja estao online para nao perder casa/spawn.
  for (const player of PlayerManager.getAll()) {
    if (player.accountId) sessionKeys.set(player.id, player.accountId);
    const profile = ensureProfile(player);
    if (profile.house) player.house = profile.house;
    player.setSpawn({
      position: { x: config.spawn.x, y: config.spawn.y, z: config.spawn.z },
      yaw: config.spawn.yaw,
    });
    // Quem ja esta jogando continua tendo a "Ultima localizacao" gravada.
    if (isWorldLoaded(player)) positionTracked.add(player.id);
  }

  autosaveInterval = setInterval(saveData, 60000);
  positionInterval = setInterval(snapshotPositions, POSITION_SNAPSHOT_MS);
  console.log(`[${RESOURCE_NAME}] pronto.`);
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  if (autosaveInterval) {
    clearInterval(autosaveInterval);
    autosaveInterval = null;
  }
  if (positionInterval) {
    clearInterval(positionInterval);
    positionInterval = null;
  }
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }

  // Grava onde cada jogador esta agora: desligar o servidor nao passa pelo
  // playerDisconnect, entao sem isso a "Ultima localizacao" ficava antiga.
  for (const player of PlayerManager.getAll()) {
    recordLastPosition(player, 0);
  }

  dirty = true;
  saveData();
  console.log(`[${RESOURCE_NAME}] dados salvos antes de encerrar.`);
});

Events.on("playerConnect", (player) => {
  // Fixa a chave verificada desta conexao antes de qualquer chamada.
  sessionKeys.set(player.id, profileKey(player));
  const profile = ensureProfile(player);
  scheduleSave();

  // NÃO define spawn aqui - o cliente vai escolher via hcrp-spawn
  // Envia locais de spawn para o cliente
  const spawnLocations = config.spawnLocations.map((loc) => ({
    id: loc.id,
    label: loc.label,
    x: loc.x,
    y: loc.y,
    z: loc.z,
    yaw: loc.yaw,
  }));

  // Inclui última posição se existir
  const hasLastPosition = profile.lastPosition && typeof profile.lastPosition === "object";
  const spawnData = {
    locations: spawnLocations,
    lastPosition: hasLastPosition ? {
      id: "last",
      label: "Última localização",
      x: profile.lastPosition.x,
      y: profile.lastPosition.y,
      z: profile.lastPosition.z,
      yaw: profile.lastPosition.yaw,
    } : null,
  };

  // A escolha so e aceita uma vez por conexao (ver hcrp-spawn:select).
  // Ate o teleporte do spawn terminar, a posicao NAO e gravada: o jogador
  // esta na escola so temporariamente e isso apagaria a "Ultima localizacao".
  positionTracked.delete(player.id);
  spawnPending.add(player.id);
  pendingTeleports.delete(player.id);
  worldLoaded.delete(player.id);

  player.emit("hcrp-spawn:open", JSON.stringify(spawnData));

  Chat.sendToPlayer(player, `Bem-vindo(a) a Hogwarts, ${player.nickname}!`, {
    author: "Hogwarts RP",
    color: 0xffd700ff,
  });
  Chat.sendToPlayer(player, "Use /ajuda para ver os comandos disponiveis.", {
    author: "Hogwarts RP",
    color: 0xc9b37aff,
  });

  console.log(
    `[${RESOURCE_NAME}] ${player.nickname} conectou | accountId=${player.accountId || "(vazio)"} | admin=${isAdmin(player)}`
  );
});

Events.on("worldReady", (player) => {
  const profile = ensureProfile(player);
  if (profile.house) {
    player.house = profile.house;
  }
});

Events.on("playerDisconnect", (player) => {
  // ensureProfile usa a chave guardada se o accountId ja estiver vazio.
  const profile = ensureProfile(player);
  profile.lastSeen = Date.now();

  // Grava a posicao de saida so se o jogador ja tinha passado pela tela de
  // spawn (senao seria a escola, onde o jogo o coloca durante a conexao).
  // Se location() nao estiver mais disponivel, fica a ultima gravada pelo
  // snapshot periodico. Nunca usa player.position, que pode estar velho.
  recordLastPosition(player, 0);

  positionTracked.delete(player.id);
  spawnPending.delete(player.id);
  pendingTeleports.delete(player.id);
  worldLoaded.delete(player.id);

  dirty = true;

  // Salva na hora: o jogador pode nao voltar tao cedo.
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveData();
  sessionKeys.delete(player.id);

  console.log(`[${RESOURCE_NAME}] ${player.nickname} saiu; perfil salvo.`);
});

// Comandos do console do servidor (uso exclusivo do dono da maquina).
Events.on("consoleCommand", (command, args) => {
  if (command === "hcrp:save") {
    dirty = true;
    saveData();
    console.log(`[${RESOURCE_NAME}] salvamento forcado concluido.`);
    return;
  }

  if (command === "hcrp:who") {
    const players = PlayerManager.getAll();
    if (players.length === 0) {
      console.log(`[${RESOURCE_NAME}] ninguem conectado.`);
      return;
    }

    for (const player of players) {
      const profile = ensureProfile(player);
      console.log(
        `[${RESOURCE_NAME}] ${player.nickname} | accountId=${player.accountId || "(vazio)"} | ` +
          `casa=${profile.house || "nenhuma"} | galeoes=${profile.galleons} | admin=${isAdmin(player)}`
      );
    }
    return;
  }

  if (command === "hcrp:admin") {
    const action = (args[0] || "").toLowerCase();
    const accountId = (args[1] || "").trim();

    if (action === "list") {
      console.log(`[${RESOURCE_NAME}] admins: ${adminList.join(", ") || "(nenhum)"}`);
      return;
    }

    if ((action === "add" || action === "remove") && accountId) {
      if (action === "add" && !adminList.includes(accountId)) {
        adminList.push(accountId);
      }
      if (action === "remove") {
        adminList = adminList.filter((id) => id !== accountId);
      }
      if (saveAdmins()) {
        console.log(
          `[${RESOURCE_NAME}] admin ${action}: ${accountId}. Admin agora: ${isAdminById(accountId)} ` +
            `(salvo em data/hogwarts-rp/admins.json).`
        );
      }
      return;
    }

    console.log(`[${RESOURCE_NAME}] uso: hcrp:admin add <accountId> | remove <accountId> | list`);
  }
});

/**
 * @param {string} accountId
 * @returns {boolean}
 */
function isAdminById(accountId) {
  return adminList.includes(accountId);
}

// ---------------------------------------------------------------------------
// Seleção de Spawn
// ---------------------------------------------------------------------------

/**
 * Jogadores que receberam a tela de spawn e ainda nao escolheram.
 * Sem isso o cliente poderia reenviar "hcrp-spawn:select" a qualquer momento
 * e se teleportar de graca (o payload vindo do cliente nao e confiavel).
 * @type {Set<number>}
 */
const spawnPending = new Set();

/**
 * Destino escolhido antes do mundo do jogador terminar de carregar.
 * O teleporte e feito assim que chegar o evento loadingFinished.
 * @type {Map<number, { id: string, x: number, y: number, z: number, yaw: number }>}
 */
const pendingTeleports = new Map();

/**
 * Jogadores cujo mundo ja carregou (loadingFinished) nesta conexao.
 * @type {Set<number>}
 */
const worldLoaded = new Set();

/**
 * Jogadores que ja passaram pelo spawn nesta conexao: so destes a posicao
 * e gravada como "Ultima localizacao".
 * @type {Set<number>}
 */
const positionTracked = new Set();

/**
 * Posicao atual do jogador, so se estiver no mapa aberto (Overland). Em
 * mapas separados (masmorras, interiores) as coordenadas nao valem no mapa
 * aberto, entao a ultima posicao do mapa aberto e mantida.
 * @param {Player} player
 * @returns {{ x: number, y: number, z: number, yaw: number }|null}
 */
function readOpenWorldPosition(player) {
  try {
    // location() traz o yaw em graus; player.rotation e um quaternion.
    const loc = typeof player.location === "function" ? player.location() : null;
    if (!loc) return null;
    const area = String(loc.areaId || "").toLowerCase();
    if (area !== "" && area !== "overland") return null;
    if (!Number.isFinite(loc.x) || !Number.isFinite(loc.y) || !Number.isFinite(loc.z)) return null;
    return {
      x: Math.round(loc.x),
      y: Math.round(loc.y),
      z: Math.round(loc.z),
      yaw: Number.isFinite(loc.yaw) ? loc.yaw : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Grava a posicao atual como "Ultima localizacao" do perfil.
 * @param {Player} player
 * @param {number} minMoveCm So grava se andou pelo menos isto desde a ultima gravacao.
 * @returns {boolean} true se o perfil mudou.
 */
function recordLastPosition(player, minMoveCm) {
  if (!positionTracked.has(player.id)) return false;
  const pos = readOpenWorldPosition(player);
  if (!pos) return false;

  const profile = ensureProfile(player);
  const prev = profile.lastPosition;
  if (prev && Math.hypot(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z) < minMoveCm) return false;

  profile.lastPosition = pos;
  return true;
}

/** Snapshot periodico: protege a posicao se o servidor fechar de repente. */
function snapshotPositions() {
  let changed = false;
  for (const player of PlayerManager.getAll()) {
    if (recordLastPosition(player, POSITION_MIN_MOVE_CM)) changed = true;
  }
  if (changed) scheduleSave();
}

/**
 * Comeca a gravar a posicao depois que o teleporte do spawn termina.
 * A espera evita gravar uma leitura antiga (ainda na escola) logo apos o teleporte.
 * @param {Player} player
 */
function startPositionTracking(player) {
  const playerId = player.id;
  const sessionKey = sessionKeys.get(playerId);
  setTimeout(() => {
    // Mesmo jogador, ainda conectado nesta mesma sessao.
    if (sessionKeys.get(playerId) !== sessionKey || spawnPending.has(playerId)) return;
    positionTracked.add(playerId);
  }, POSITION_TRACK_DELAY_MS);
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function isWorldLoaded(player) {
  if (worldLoaded.has(player.id)) return true;
  try {
    // location() e null ate o cliente chegar num mundo jogavel.
    return typeof player.location === "function" && player.location() !== null;
  } catch {
    return false;
  }
}

/**
 * Resolve o id escolhido para coordenadas. Nunca usa coordenadas do cliente.
 * @param {Player} player
 * @param {string} locationId
 * @returns {{ id: string, x: number, y: number, z: number, yaw: number }}
 */
function resolveSpawnLocation(player, locationId) {
  const profile = ensureProfile(player);

  if (locationId === "last" && profile.lastPosition) {
    const last = profile.lastPosition;
    return { id: "last", x: last.x, y: last.y, z: last.z, yaw: Number(last.yaw) || 0 };
  }

  const configLoc = config.spawnLocations.find((loc) => loc.id === locationId);
  if (configLoc) {
    return { id: configLoc.id, x: configLoc.x, y: configLoc.y, z: configLoc.z, yaw: configLoc.yaw };
  }

  // Fallback para spawn padrão
  return { id: "default", x: config.spawn.x, y: config.spawn.y, z: config.spawn.z, yaw: config.spawn.yaw };
}

/**
 * Teleporta o jogador e registra o resultado (status 0 = sucesso).
 * @param {Player} player
 * @param {{ id: string, x: number, y: number, z: number, yaw: number }} location
 */
function teleportToSpawn(player, location) {
  const nickname = player.nickname;
  player
    .teleportAsync(location.x, location.y, location.z, { yaw: location.yaw, snapToGround: true })
    .then((completion) => {
      // Daqui em diante o jogador esta jogando de verdade (no destino, ou onde
      // ficou se o teleporte falhou): sua posicao passa a ser gravada.
      startPositionTracking(player);
      // O personagem ja esta no destino (ou ficou onde estava, se falhou):
      // o cliente do hcrp-spawn pode tirar a tela preta.
      player.emit("hcrp-spawn:arrived", JSON.stringify({ ok: completion.status === 0 }));
      if (completion.status === 0) {
        console.log(`[${RESOURCE_NAME}] ${nickname} spawnou em ${location.id}.`);
        return;
      }
      console.warn(
        `[${RESOURCE_NAME}] Teleporte de ${nickname} para ${location.id} falhou (status=${completion.status}: ` +
          "1 substituido, 2 indisponivel, 3 mundo mudou, 4 falhou, 5 timeout)."
      );
      Chat.sendToPlayer(player, "Nao foi possivel te levar ao local escolhido. Use /ajuda ou chame um admin.", {
        author: "Hogwarts RP",
        color: 0xff6b6bff,
      });
    })
    .catch(() => {
      // Jogador desconectou antes do teleporte terminar.
    });
}

/**
 * Define o spawn do jogador com base na seleção do cliente.
 * @param {Player} player
 * @param {string} locationId
 */
function handleSpawnSelection(player, locationId) {
  const location = resolveSpawnLocation(player, locationId);

  // Respawns (morte, etc.) desta conexao voltam para o local escolhido.
  player.setSpawn({
    position: { x: location.x, y: location.y, z: location.z },
    yaw: location.yaw,
  });

  if (isWorldLoaded(player)) {
    teleportToSpawn(player, location);
  } else {
    // Escolheu ainda na tela de carregamento: teleporte imediato seria
    // recusado (status 2). Guarda e executa no loadingFinished.
    pendingTeleports.set(player.id, location);
  }

  console.log(
    `[${RESOURCE_NAME}] ${player.nickname} escolheu spawn: ${locationId} (${location.x}, ${location.y}, ${location.z})`
  );
}

Events.on("loadingFinished", (player) => {
  worldLoaded.add(player.id);
  const location = pendingTeleports.get(player.id);
  if (!location) return;
  pendingTeleports.delete(player.id);
  teleportToSpawn(player, location);
});

// IMPORTANTE: eventos enviados pelo cliente com Events.emitServer so chegam em
// handlers registrados com Events.onClient (namespace isolado). Com Events.on
// o servidor nunca recebia a escolha e o jogador ficava parado no spawn padrao.
Events.onClient("hcrp-spawn:select", (player, payload) => {
  if (!spawnPending.has(player.id)) {
    console.warn(`[${RESOURCE_NAME}] ${player.nickname} enviou hcrp-spawn:select sem tela de spawn aberta; ignorado.`);
    return;
  }

  /** @type {any} */
  let data = payload;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      data = null;
    }
  }

  const locationId = data && typeof data.locationId === "string" ? data.locationId.trim() : "";
  if (locationId.length === 0 || locationId.length > 64) return;

  spawnPending.delete(player.id);
  handleSpawnSelection(player, locationId);
});

// ---------------------------------------------------------------------------
// API para os outros resources
// ---------------------------------------------------------------------------

Exports.register("store", {
  getConfig: () => config,
  ensureProfile,
  getProfile,
  getPublicProfile,
  getRegisteredCount,
  getNeeds,
  setHunger,
  addHunger,
  setThirst,
  addThirst,
  restoreNeedsOnRevive,
  setHouse,
  isAdmin,
  isProfessor,
  addGalleons,
  spendGalleons,
  transferGalleons,
  addItem,
  removeItem,
  saveNow: () => {
    dirty = true;
    saveData();
  },
});
