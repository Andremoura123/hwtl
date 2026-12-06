/**
 * hcrp-escmenu (servidor)
 * ------------------------------------------------------------------
 * Alimenta o menu ESC com dados reais do servidor:
 *   - perfil (nome, casa, galeoes, itens de roleplay)
 *   - nivel nativo do personagem
 *   - criaturas capturadas (pets)
 *   - jogadores online e regiao
 *   - Copa das Casas
 *   - tickets de suporte do proprio jogador
 *
 * O cliente apenas desenha; nenhuma regra de negocio fica na Web View.
 */

const fs = require("fs");
const path = require("path");

const RESOURCE_NAME = "hcrp-escmenu";
const SERVER_ROOT = process.cwd();
const DATA_DIR = path.join(SERVER_ROOT, "data", "hogwarts-rp");
const TICKETS_FILE = path.join(DATA_DIR, "tickets.json");
// Somente leitura: magias liberadas pelo hcrp-admin (nao escrevemos neste arquivo).
const ADMIN_STATE_FILE = path.join(DATA_DIR, "admin-state.json");
const MENU_STATE_FILE = path.join(DATA_DIR, "escmenu.json");

const MAX_TICKETS = 400;
const MAX_SUBJECT = 80;
const MAX_MESSAGE = 1000;
const MAX_WEIGHT = 60;
const MAX_SLOTS = 36;

/** @type {any} */
const core = Imports.get("hcrp-core").store;
/** @type {any} */
const economy = Imports.get("hcrp-economy").economy;

const HOUSES = [
  { id: "Gryffindor", label: "Grifinoria", color: "#a3262a", soft: "#e7b6b8" },
  { id: "Slytherin", label: "Sonserina", color: "#1f6b4a", soft: "#b7d8c9" },
  { id: "Ravenclaw", label: "Corvinal", color: "#2c4f8f", soft: "#b9c8e4" },
  { id: "Hufflepuff", label: "Lufa-Lufa", color: "#b08a1e", soft: "#eadcae" },
];

/** @type {{ tickets: Array<{ id: string, accountId: string, nickname: string, subject: string, message: string, status: string, createdAt: number }> }} */
let ticketState = { tickets: [] };

/** @type {{ shortcuts: Record<string, Array<string|null>> }} */
let menuState = { shortcuts: {} };

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function houseInfo(houseId) {
  return HOUSES.find((house) => house.id === houseId) || null;
}

/**
 * Remove caracteres de controle e limita o tamanho de um texto vindo do cliente.
 * @param {unknown} value
 * @param {number} max
 * @returns {string}
 */
function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

// ---------------------------------------------------------------------------
// Tickets (persistencia simples em JSON)
// ---------------------------------------------------------------------------

function loadTickets() {
  try {
    if (!fs.existsSync(TICKETS_FILE)) {
      ticketState = { tickets: [] };
      return;
    }
    const raw = JSON.parse(fs.readFileSync(TICKETS_FILE, "utf8"));
    const list = Array.isArray(raw?.tickets) ? raw.tickets : [];
    ticketState = {
      tickets: list
        .filter((ticket) => ticket && typeof ticket === "object")
        .slice(-MAX_TICKETS)
        .map((ticket) => ({
          id: String(ticket.id || ""),
          accountId: String(ticket.accountId || ""),
          nickname: String(ticket.nickname || ""),
          subject: String(ticket.subject || ""),
          message: String(ticket.message || ""),
          status: ticket.status === "fechado" ? "fechado" : "aberto",
          createdAt: Number(ticket.createdAt) || 0,
        })),
    };
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler os tickets; comecando vazio.`, error);
    ticketState = { tickets: [] };
  }
}

function saveTickets() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const temp = `${TICKETS_FILE}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(ticketState, null, 2));
    fs.renameSync(temp, TICKETS_FILE);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar os tickets.`, error);
  }
}

/**
 * @param {Player} player
 * @returns {Array<{ id: string, subject: string, message: string, status: string, createdAt: number }>}
 */
function ticketsOf(player) {
  const accountId = player.accountId || "";
  if (!accountId) return [];
  return ticketState.tickets
    .filter((ticket) => ticket.accountId === accountId)
    .slice(-10)
    .reverse()
    .map((ticket) => ({
      id: ticket.id,
      subject: ticket.subject,
      message: ticket.message,
      status: ticket.status,
      createdAt: ticket.createdAt,
    }));
}

// ---------------------------------------------------------------------------
// Atalhos F1-F4 do inventario (persistencia em JSON)
// ---------------------------------------------------------------------------

function loadMenuState() {
  try {
    if (!fs.existsSync(MENU_STATE_FILE)) {
      menuState = { shortcuts: {} };
      return;
    }
    const raw = JSON.parse(fs.readFileSync(MENU_STATE_FILE, "utf8"));
    const shortcuts = raw && typeof raw.shortcuts === "object" && raw.shortcuts ? raw.shortcuts : {};
    /** @type {Record<string, Array<string|null>>} */
    const clean = {};
    for (const [accountId, value] of Object.entries(shortcuts)) {
      if (!accountId || !Array.isArray(value)) continue;
      clean[accountId] = [0, 1, 2, 3].map((index) =>
        typeof value[index] === "string" && value[index] ? String(value[index]) : null
      );
    }
    menuState = { shortcuts: clean };
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler escmenu.json; comecando vazio.`, error);
    menuState = { shortcuts: {} };
  }
}

function saveMenuState() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const temp = `${MENU_STATE_FILE}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(menuState, null, 2));
    fs.renameSync(temp, MENU_STATE_FILE);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar escmenu.json.`, error);
  }
}

/**
 * @param {Player} player
 * @returns {Array<string|null>}
 */
function shortcutsOf(player) {
  const accountId = player.accountId || "";
  const stored = accountId ? menuState.shortcuts[accountId] : null;
  return [0, 1, 2, 3].map((index) =>
    Array.isArray(stored) && typeof stored[index] === "string" ? stored[index] : null
  );
}

/**
 * Remove um item de todos os atalhos do jogador e notifica ouvintes.
 * @param {Player} player
 * @param {string} itemId
 * @returns {boolean}
 */
function clearItemFromShortcuts(player, itemId) {
  const accountId = player.accountId || "";
  if (!accountId || !Array.isArray(menuState.shortcuts[accountId])) return false;

  const list = menuState.shortcuts[accountId];
  let changed = false;
  for (let index = 0; index < list.length; index += 1) {
    if (list[index] === itemId) {
      list[index] = null;
      changed = true;
    }
  }
  if (!changed) return false;

  saveMenuState();
  Events.emit("hcrp-escmenu:shortcutsChanged", player, shortcutsOf(player));
  return true;
}

// ---------------------------------------------------------------------------
// Snapshot enviado a Web View
// ---------------------------------------------------------------------------

/**
 * @param {Player} player
 * @param {any} client
 */
/**
 * Magias que o jogador ja tem liberadas (LockIDs salvos pelo hcrp-admin).
 * @param {Player} player
 * @returns {string[]}
 */
function knownSpellsOf(player) {
  try {
    if (!fs.existsSync(ADMIN_STATE_FILE)) return [];
    const raw = JSON.parse(fs.readFileSync(ADMIN_STATE_FILE, "utf8"));
    const spells = raw && raw.playerSpells && typeof raw.playerSpells === "object" ? raw.playerSpells : {};
    const entry = spells[player.accountId || `net_${player.id}`];
    const lockIds = entry && Array.isArray(entry.lockIds) ? entry.lockIds : [];
    return lockIds.filter((id) => typeof id === "string" && id.length > 0);
  } catch {
    return [];
  }
}

/**
 * Dados do menu Academia de Hogwarts. Aulas, presenca, provas e animagia
 * ainda nao tem sistema no servidor: vao vazios e a UI mostra o estado vazio.
 * @param {Player} player
 * @param {any} profile
 */
/**
 * Data e hora de RP atuais (relogio do servidor). Ano 0 = ano nativo do jogo;
 * nesse caso usa o ano de RP do config do hcrp-core.
 */
function rpNow() {
  let year = 0;
  try {
    year = Number(World.year) || 0;
  } catch {
    year = 0;
  }
  if (!year) {
    try {
      const cfg = core.getConfig();
      year = cfg && cfg.rpDate ? Number(cfg.rpDate.year) || 0 : 0;
    } catch {
      year = 0;
    }
  }
  try {
    return {
      day: Number(World.day) || 1,
      month: Number(World.month) || 1,
      year: year || 1920,
      hour: Number(World.hour) || 0,
      minute: Number(World.minute) || 0,
    };
  } catch {
    return null;
  }
}

function academyOf(player, profile) {
  const matricula = Number(profile.matricula);
  return {
    matricula: Number.isInteger(matricula) && matricula > 0 ? matricula : null,
    isProfessor: typeof core.isProfessor === "function" ? Boolean(core.isProfessor(player)) : false,
    spells: {
      learned: [],
      known: knownSpellsOf(player),
    },
    classes: [],
    exams: [],
    animagus: null,
    // Grade: aulas agendadas pelos professores (ainda sem sistema). Formato:
    // { id, day, month, year, hour, minute, durationMin, title, subject,
    //   professor, location, status: "agendada"|"realizada"|"cancelada" }
    schedule: [],
    rpNow: rpNow(),
  };
}

function buildSnapshot(player, client) {
  const profile = core.ensureProfile(player);
  const catalog = economy.getCatalog();
  const catalogById = new Map(catalog.map((item) => [item.id, item]));
  const owned = profile.items && typeof profile.items === "object" ? profile.items : {};

  const inventory = Object.entries(owned)
    .filter(([, qty]) => Number(qty) > 0)
    .map(([itemId, qty]) => {
      const item = catalogById.get(itemId);
      return {
        id: itemId,
        name: item ? item.name : itemId,
        category: item ? item.category : "",
        description: item ? item.description : "",
        quantity: Math.trunc(Number(qty) || 0),
        weight: item ? Number(item.weight) || 0 : 0,
        rarity: item ? item.rarity || "comum" : "comum",
        consumable: item ? Boolean(item.consumable) : false,
        stackable: item ? Boolean(item.stackable) : true,
        effect: item ? item.effect || "none" : "none",
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const weightUsed = Math.round(
    inventory.reduce((sum, item) => sum + item.weight * item.quantity, 0) * 100
  ) / 100;

  const vitals = Pvp.getVitals(player.id);
  const location = player.location();
  const house = houseInfo(profile.house);

  let pets = [];
  try {
    pets = Beast.bagOf(player).map((beast) => ({
      id: beast.id,
      name: beast.name || "",
      species: beast.species,
      color: beast.color || "",
      gender: beast.gender,
    }));
  } catch {
    pets = [];
  }

  const online = PlayerManager.getAll().map((other) => {
    const loc = other.location();
    return {
      id: other.id,
      name: other.nickname,
      house: other.house || "Unaffiliated",
      region: loc ? loc.regionId || loc.areaId : "",
    };
  });

  const standings = HousePoints.all();

  return {
    serverTime: Date.now(),
    player: {
      id: player.id,
      name: profile.nickname || player.nickname,
      accountIdShort: (player.accountId || "").slice(-6) || "------",
      house: profile.house || null,
      houseLabel: house ? house.label : null,
      houseColor: house ? house.color : null,
      houseSoft: house ? house.soft : null,
      level: vitals ? Math.max(0, Math.trunc(vitals.level)) : 0,
      galleons: Math.trunc(Number(profile.galleons) || 0),
      gems: null,
      admin: core.isAdmin(player),
      region: location ? location.regionId || location.areaId : "",
      areaId: location ? location.areaId : "",
      position: location ? { x: location.x, y: location.y, z: location.z } : null,
    },
    inventory,
    inventoryMeta: {
      weight: weightUsed,
      maxWeight: MAX_WEIGHT,
      slots: inventory.length,
      maxSlots: MAX_SLOTS,
      shortcuts: shortcutsOf(player),
    },
    pets,
    online,
    houseCup: HOUSES.map((entry) => ({
      id: entry.id,
      label: entry.label,
      color: entry.color,
      soft: entry.soft,
      points: Math.trunc(Number(standings[entry.id]) || 0),
    })).sort((a, b) => b.points - a.points),
    tickets: ticketsOf(player),
    academy: academyOf(player, profile),
    client: client && typeof client === "object" ? client : {},
  };
}

function sendSnapshot(player, client) {
  try {
    player.emit("hcrp-escmenu:data", JSON.stringify(buildSnapshot(player, client)));
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao montar o menu ESC.`, error);
    player.emit("hcrp-escmenu:data", JSON.stringify({ error: "Falha ao carregar o menu." }));
  }
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.onClient("hcrp-escmenu:request", (player, payload) => {
  sendSnapshot(player, payload);
});

Events.onClient("hcrp-escmenu:ticket", (player, payload) => {
  const data = /** @type {any} */ (payload && typeof payload === "object" ? payload : {});
  const subject = cleanText(data.subject, MAX_SUBJECT);
  const message = cleanText(data.message, MAX_MESSAGE);

  if (subject.length < 3 || message.length < 10) {
    player.emit(
      "hcrp-escmenu:ticketResult",
      JSON.stringify({ ok: false, message: "Escreva um assunto e uma descricao com pelo menos 10 caracteres." })
    );
    return;
  }

  const accountId = player.accountId || "";
  if (!accountId) {
    player.emit(
      "hcrp-escmenu:ticketResult",
      JSON.stringify({ ok: false, message: "Sua conta ainda nao foi identificada." })
    );
    return;
  }

  const openCount = ticketState.tickets.filter(
    (ticket) => ticket.accountId === accountId && ticket.status === "aberto"
  ).length;
  if (openCount >= 5) {
    player.emit(
      "hcrp-escmenu:ticketResult",
      JSON.stringify({ ok: false, message: "Voce ja tem 5 tickets abertos. Aguarde uma resposta." })
    );
    return;
  }

  ticketState.tickets.push({
    id: `T${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase(),
    accountId,
    nickname: player.nickname,
    subject,
    message,
    status: "aberto",
    createdAt: Date.now(),
  });
  if (ticketState.tickets.length > MAX_TICKETS) {
    ticketState.tickets = ticketState.tickets.slice(-MAX_TICKETS);
  }
  saveTickets();

  console.log(`[${RESOURCE_NAME}] ticket aberto por ${player.nickname}: ${subject}`);
  player.emit(
    "hcrp-escmenu:ticketResult",
    JSON.stringify({ ok: true, message: "Ticket enviado. A equipe respondera em breve." })
  );
  sendSnapshot(player, clone(data.client));
});

Events.onClient("hcrp-escmenu:inventory", (player, payload) => {
  const data = /** @type {any} */ (payload && typeof payload === "object" ? payload : {});
  const action = typeof data.action === "string" ? data.action : "";
  const itemId = typeof data.itemId === "string" ? data.itemId : "";
  const catalog = economy.getCatalog();
  const item = catalog.find((entry) => entry.id === itemId) || null;
  const accountId = player.accountId || "";

  /** @param {string} message @param {boolean} [ok] */
  const reply = (message, ok = true) => {
    player.emit("hcrp-escmenu:actionResult", JSON.stringify({ ok, message }));
  };

  if (action === "shortcut") {
    const slot = Math.trunc(Number(data.slot));
    if (!accountId) {
      reply("Sua conta ainda nao foi identificada.", false);
      return;
    }
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) {
      reply("Atalho invalido.", false);
      return;
    }
    if (itemId && (!item || !item.consumable)) {
      reply("Apenas itens utilizaveis podem ocupar atalhos.", false);
      return;
    }
    const profile = core.ensureProfile(player);
    if (itemId && (Number(profile.items[itemId]) || 0) <= 0) {
      reply("Voce nao possui esse item.", false);
      return;
    }

    const list = Array.isArray(menuState.shortcuts[accountId])
      ? menuState.shortcuts[accountId].slice(0, 4)
      : [null, null, null, null];
    while (list.length < 4) list.push(null);
    list[slot] = itemId || null;
    menuState.shortcuts[accountId] = list;
    saveMenuState();
    Events.emit("hcrp-escmenu:shortcutsChanged", player, shortcutsOf(player));
    reply(itemId ? `${item ? item.name : itemId} vinculado a F${slot + 1}.` : `Atalho F${slot + 1} limpo.`);
    sendSnapshot(player, data.client);
    return;
  }

  if (!item) {
    reply("Item nao encontrado.", false);
    return;
  }

  const profile = core.ensureProfile(player);
  const owned = Number(profile.items[item.id]) || 0;
  if (owned <= 0) {
    reply("Voce nao possui esse item.", false);
    return;
  }

  if (action === "use") {
    const result = economy.use(player, item.id);
    reply(result && result.message ? result.message : "Item utilizado.", Boolean(result && result.ok));
    sendSnapshot(player, data.client);
    return;
  }

  if (action === "discard") {
    if (!core.removeItem(player, item.id, 1)) {
      reply("Nao foi possivel descartar o item.", false);
      return;
    }

    // Um item que acabou sai dos atalhos.
    const remaining = owned - 1;
    if (remaining <= 0) {
      clearItemFromShortcuts(player, item.id);
    }

    reply(`1x ${item.name} descartado.`);
    sendSnapshot(player, data.client);
    return;
  }

  reply("Acao desconhecida.", false);
});

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  loadTickets();
  loadMenuState();
  console.log(
    `[${RESOURCE_NAME}] pronto. Tickets: ${ticketState.tickets.length} | atalhos salvos: ${
      Object.keys(menuState.shortcuts).length
    }.`
  );
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  saveTickets();
  saveMenuState();
});

Exports.register("escmenu", {
  getShortcuts: shortcutsOf,
  clearItemFromShortcuts,
});
