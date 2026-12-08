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
// Magias equipadas nas teclas 1-4 (por conta e por conjunto), reaplicadas no login.
const SPELLS_FILE = path.join(DATA_DIR, "spells.json");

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

/**
 * Magias equipadas: { [accountId]: { [loadoutIndex]: [4 x lockId|null] } }.
 * @type {{ equipped: Record<string, Record<string, Array<string|null>>> }}
 */
let spellState = { equipped: {} };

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
// Atalhos do inventario (teclas 5-8; F1-F4 ficam com os conjuntos de feiticos) (persistencia em JSON)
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
// Magias equipadas nas teclas 1-4 (persistencia em JSON)
// ---------------------------------------------------------------------------

const SPELL_SLOTS = 4;
const SPELL_LOADOUTS = 4;

function loadSpellState() {
  try {
    if (!fs.existsSync(SPELLS_FILE)) {
      spellState = { equipped: {} };
      return;
    }
    const raw = JSON.parse(fs.readFileSync(SPELLS_FILE, "utf8"));
    const equipped = raw && typeof raw.equipped === "object" && raw.equipped ? raw.equipped : {};
    /** @type {Record<string, Record<string, Array<string|null>>>} */
    const clean = {};
    for (const [accountId, sets] of Object.entries(equipped)) {
      if (!accountId || !sets || typeof sets !== "object") continue;
      /** @type {Record<string, Array<string|null>>} */
      const cleanSets = {};
      for (let index = 0; index < SPELL_LOADOUTS; index += 1) {
        const list = /** @type {any} */ (sets)[String(index)];
        if (!Array.isArray(list)) continue;
        cleanSets[String(index)] = Array.from({ length: SPELL_SLOTS }, (_, slot) =>
          typeof list[slot] === "string" && list[slot] ? String(list[slot]) : null
        );
      }
      clean[accountId] = cleanSets;
    }
    spellState = { equipped: clean };
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler spells.json; comecando vazio.`, error);
    spellState = { equipped: {} };
  }
}

function saveSpellState() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const temp = `${SPELLS_FILE}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(spellState, null, 2));
    fs.renameSync(temp, SPELLS_FILE);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar spells.json.`, error);
  }
}

/**
 * Catalogo de magias (nome nativo, LockID, categoria, rotulo) exportado pelo hcrp-admin.
 * @returns {Array<{ name: string, lockId: string, category: string, label: string }>}
 */
function spellCatalog() {
  try {
    const admin = /** @type {any} */ (Imports.get("hcrp-admin"));
    const presets = admin && admin.spells && typeof admin.spells.getPresets === "function" ? admin.spells.getPresets() : [];
    return Array.isArray(presets) ? presets : [];
  } catch {
    return [];
  }
}

/**
 * @param {string} lockId
 * @param {Array<{ name: string, lockId: string, category: string, label: string }>} catalog
 */
function spellEntry(lockId, catalog) {
  const preset = catalog.find((entry) => entry.lockId === lockId);
  if (preset) {
    return { lockId, name: preset.name, label: preset.label, category: preset.category };
  }
  const base = lockId.replace(/^Spell_/, "");
  return {
    lockId,
    name: base,
    label: base.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim(),
    category: "Outras",
  };
}

/**
 * Converte o que o jogo devolve num slot (nome nativo ou LockID) em LockID.
 * @param {unknown} value
 * @param {Array<{ name: string, lockId: string }>} catalog
 * @returns {string|null}
 */
function lockIdFromSlot(value, catalog) {
  if (typeof value !== "string" || !value) return null;
  const key = value.replace(/^Spell_/i, "").toLowerCase();
  const preset = catalog.find(
    (entry) => entry.name.toLowerCase() === key || entry.lockId.replace(/^Spell_/i, "").toLowerCase() === key
  );
  return preset ? preset.lockId : `Spell_${value.replace(/^Spell_/i, "")}`;
}

/**
 * Slots reais (do cliente) de um conjunto, em LockIDs; null se o cliente nao informou.
 * @param {any} client
 * @param {number} loadout
 * @returns {Array<string|null>|null}
 */
function liveSlots(client, loadout) {
  const loadouts = client && client.spells && Array.isArray(client.spells.loadouts) ? client.spells.loadouts : [];
  const found = loadouts.find((entry) => entry && Number(entry.index) === loadout);
  if (!found || !Array.isArray(found.slots)) return null;
  const catalog = spellCatalog();
  return Array.from({ length: SPELL_SLOTS }, (_, slot) => lockIdFromSlot(found.slots[slot], catalog));
}

/**
 * @param {any} client
 * @returns {number}
 */
function currentLoadoutOf(client) {
  const current = client && client.spells ? Math.trunc(Number(client.spells.current)) : -1;
  return current >= 0 && current < SPELL_LOADOUTS ? current : 0;
}

/**
 * Magias equipadas salvas do jogador, sem as que ele nao tem mais liberadas.
 * @param {Player} player
 * @returns {Record<string, Array<string|null>>}
 */
function equippedSpellsOf(player) {
  const stored = spellState.equipped[player.accountId || ""] || {};
  const known = new Set(knownSpellsOf(player));
  /** @type {Record<string, Array<string|null>>} */
  const result = {};
  for (const [index, slots] of Object.entries(stored)) {
    result[index] = slots.map((lockId) => (lockId && known.has(lockId) ? lockId : null));
  }
  return result;
}

/**
 * Grava os slots de um conjunto (so magias liberadas). Retorna true se algo mudou.
 * @param {Player} player
 * @param {number} loadout
 * @param {Array<string|null>} slots
 */
function storeEquipped(player, loadout, slots) {
  const accountId = player.accountId || "";
  if (!accountId) return false;
  const known = new Set(knownSpellsOf(player));
  const clean = Array.from({ length: SPELL_SLOTS }, (_, slot) => {
    const lockId = slots[slot];
    return typeof lockId === "string" && known.has(lockId) ? lockId : null;
  });
  const sets = spellState.equipped[accountId] || {};
  const before = JSON.stringify(sets[String(loadout)] || null);
  if (before === JSON.stringify(clean)) return false;
  sets[String(loadout)] = clean;
  spellState.equipped[accountId] = sets;
  saveSpellState();
  return true;
}

/**
 * Manda ao cliente as magias salvas para reaplicar nos slots do jogo.
 * Sempre responde (mesmo vazio) para o cliente saber que a restauracao acabou.
 * @param {Player} player
 */
function sendSavedSpells(player) {
  if (!player.accountId) return;
  const catalog = spellCatalog();
  /** @type {Record<string, Array<string|null>>} */
  const loadouts = {};
  for (const [index, slots] of Object.entries(equippedSpellsOf(player))) {
    loadouts[index] = slots.map((lockId) => (lockId ? spellEntry(lockId, catalog).name : null));
  }
  player.emit("hcrp-escmenu:restoreSpells", JSON.stringify({ loadouts }));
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
 * Quantos conjuntos de magias (F1-F4) o jogador tem liberados: 1 + bonus do hcrp-admin.
 * Sem registro no admin, os 4 ficam liberados (padrao do servidor).
 * @param {Player} player
 * @returns {number}
 */
function unlockedSetsOf(player) {
  try {
    if (!fs.existsSync(ADMIN_STATE_FILE)) return SPELL_LOADOUTS;
    const raw = JSON.parse(fs.readFileSync(ADMIN_STATE_FILE, "utf8"));
    const spells = raw && raw.playerSpells && typeof raw.playerSpells === "object" ? raw.playerSpells : {};
    const entry = spells[player.accountId || `net_${player.id}`];
    if (!entry || !Number.isInteger(entry.bonusLoadouts)) return SPELL_LOADOUTS;
    return Math.max(1, Math.min(SPELL_LOADOUTS, entry.bonusLoadouts + 1));
  } catch {
    return SPELL_LOADOUTS;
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

/** @param {Player} player @returns {string|null} */
function roleOf(player) {
  try {
    return core.getRole(player) || null;
  } catch {
    return null;
  }
}

/**
 * Rotulo do cargo para o mural e a Academia (admin sem cargo aparece como Administrador).
 * @param {Player} player
 */
function roleLabelOf(player) {
  const role = roleOf(player);
  if (role) return String(core.roleLabel(role));
  return core.isAdmin(player) ? "Administrador(a)" : "Estudante";
}

/**
 * Dados do Gerenciamento de Cargos (so para Diretor, Vice e admins).
 * @param {Player} player
 */
function staffData(player) {
  const members = core.listStaff();
  const inStaff = new Set(members.map((/** @type {any} */ member) => member.accountId));
  const online = new Set(PlayerManager.getAll().map((other) => other.accountId || ""));
  const candidates = core
    .listProfiles()
    .filter((/** @type {any} */ profile) => profile.accountId && !inStaff.has(profile.accountId))
    .map((/** @type {any} */ profile) => ({
      accountId: profile.accountId,
      name: profile.name || profile.nickname,
      nickname: profile.nickname,
      matricula: profile.matricula,
      house: profile.house,
      online: online.has(profile.accountId),
    }))
    .sort((/** @type {any} */ a, /** @type {any} */ b) => Number(b.online) - Number(a.online) || String(a.name).localeCompare(String(b.name), "pt-BR"));
  return {
    self: player.accountId || "",
    admin: core.isAdmin(player),
    assignable: core.assignableRoles(player),
    members,
    candidates,
    log: core.staffLog(30),
  };
}

function academyOf(player, profile) {
  const matricula = Number(profile.matricula);
  return {
    matricula: Number.isInteger(matricula) && matricula > 0 ? matricula : null,
    isProfessor: canTeach(player),
    role: roleOf(player),
    roleLabel: roleLabelOf(player),
    canManageStaff: canManageStaff(player),
    staff: canManageStaff(player) ? staffData(player) : null,
    spells: {
      learned: learnedInClass(player.accountId || ""),
      known: knownSpellsOf(player),
    },
    // Presenca nas aulas concluidas (chamada do professor).
    classes: attendedClasses(player.accountId || ""),
    exams: [],
    animagus: null,
    // Grade: aulas agendadas pelos professores (aba Agenda). Formato:
    // { id, day, month, year, hour, minute, durationMin, title, subject,
    //   professor, location, plan, spell, spellLabel, status: "agendada"|"cancelada" }
    schedule: academySchedule(),
    rpNow: rpNow(),
    professor: canTeach(player) ? professorData(player) : null,
  };
}

/**
 * Magias aprendidas e os 4 conjuntos (F1-F4), cada um com as teclas 1-4.
 * @param {Player} player
 * @param {any} client
 */
function spellbookOf(player, client) {
  const catalog = spellCatalog();
  const known = knownSpellsOf(player);
  const order = new Map(catalog.map((entry, index) => [entry.lockId, index]));
  const learned = Array.from(new Set(known))
    .map((lockId) => spellEntry(lockId, catalog))
    .sort((a, b) => (order.has(a.lockId) ? order.get(a.lockId) : 999) - (order.has(b.lockId) ? order.get(b.lockId) : 999));

  const knownSet = new Set(known);
  const saved = equippedSpellsOf(player);
  const unlocked = unlockedSetsOf(player);
  let anyLive = false;
  const sets = Array.from({ length: SPELL_LOADOUTS }, (_, index) => {
    const live = liveSlots(client, index);
    if (live) anyLive = true;
    const slots = (live || saved[String(index)] || [null, null, null, null]).map((lockId) =>
      lockId && knownSet.has(lockId) ? lockId : null
    );
    return { index, slots, unlocked: index < unlocked };
  });

  return {
    learned,
    sets,
    current: currentLoadoutOf(client),
    live: anyLive,
  };
}

// ---------------------------------------------------------------------------
// Itens nativos no inventario RP
// ---------------------------------------------------------------------------
// Tudo que o jogador recebe (spawn de admin, coleta no chao) cai no inventario
// nativo do jogo, que fica fechado. Aqui ele aparece na lista do inventario RP
// com o prefixo "native:". Roupas/equipamentos (gear) e moedas ficam de fora.

const NATIVE_PREFIX = "native:";

/** Moedas nativas (Knuts) nao entram: o RP usa os galeoes do hcrp-core. @param {string} itemId */
function isNativeCoin(itemId) {
  return /knut|galleon|sickle/i.test(itemId);
}

/** @param {string} itemId */
function nativeName(itemId) {
  // Item vendido nas lojas (ex.: vassouras): usa o nome em portugues do catalogo.
  try {
    const sold = economy.getCatalog().find((item) => item.nativeItemId === itemId);
    if (sold && sold.name) return sold.name;
  } catch {
    // hcrp-economy pode nao estar pronto.
  }
  try {
    const admin = /** @type {any} */ (Imports.get("hcrp-admin"));
    const humanize = admin && admin.nativeItems && admin.nativeItems.humanize;
    if (typeof humanize === "function") return String(humanize(itemId));
  } catch {
    // hcrp-admin pode nao estar ativo.
  }
  return itemId;
}

/**
 * Como um item nativo e usado: "mount" (montaria voadora), "broom", "consume" (pocao/planta) ou "".
 * @param {string} itemId
 * @param {string} kind
 * @returns {"mount"|"broom"|"consume"|""}
 */
function nativeUseType(itemId, kind) {
  // Vassouras tambem sao "mount" no jogo: testa a vassoura primeiro.
  if (/broom/i.test(itemId)) return "broom";
  if (kind === "mount") return "mount";
  if (kind === "item") {
    try {
      const def = InventoryCatalog.get(itemId);
      if (def && def.usableFromInventory) return "consume";
    } catch {
      // catalogo indisponivel
    }
  }
  return "";
}

/**
 * Linhas do inventario nativo que valem para o RP, somadas por item.
 * @param {Player} player
 * @returns {Map<string, { itemId: string, kind: string, count: number }>}
 */
function nativeRows(player) {
  /** @type {Map<string, { itemId: string, kind: string, count: number }>} */
  const rows = new Map();
  let list = [];
  try {
    list = player.inventory.list();
  } catch {
    return rows;
  }
  for (const row of list) {
    if (!row || row.kind === "gear" || !(row.count > 0) || isNativeCoin(row.itemId)) continue;
    const current = rows.get(row.itemId);
    if (current) current.count += row.count;
    else rows.set(row.itemId, { itemId: row.itemId, kind: row.kind, count: row.count });
  }
  return rows;
}

/**
 * Arte do item nativo (ui/icons/items/art_<nome>.svg).
 * @param {string} itemId
 * @param {string} kind
 */
function nativeArt(itemId, kind) {
  if (/broom/i.test(itemId)) return "broom";
  if (kind === "mount") return "mount";
  if (kind === "tool") return "tool";
  if (/potion|elixir|draught|tonic|edurus|maxima|wiggenweld|focus|invisib/i.test(itemId)) return "potion";
  if (/mandrake|tentacula|cabbage|plant|seed|venomous|shrivelfig|fluxweed|knotgrass|mallowsweet|leaf|root|flower|moly|dittany|toad/i.test(itemId)) return "plant";
  return "ingredient";
}

/**
 * Entradas do inventario RP para os itens nativos.
 * @param {Player} player
 */
function nativeInventoryEntries(player) {
  return Array.from(nativeRows(player).values()).map((row) => {
    const useType = nativeUseType(row.itemId, row.kind);
    const category = useType === "broom" ? "Vassouras" : row.kind === "mount" ? "Montarias" : row.kind === "tool" ? "Ferramentas" : "Consumiveis";
    return {
      id: NATIVE_PREFIX + row.itemId,
      name: nativeName(row.itemId),
      category,
      description: "",
      quantity: row.count,
      weight: 0,
      rarity: "comum",
      consumable: false,
      usable: useType !== "",
      native: true,
      stackable: row.kind === "item",
      effect: "native",
      art: nativeArt(row.itemId, row.kind),
      // Icone extraido do jogo: ui/icons/native/<nativeId>.png (se existir).
      nativeId: row.itemId,
    };
  });
}

/**
 * Usa um item nativo. O resultado vai por callback (pode ser assincrono).
 * @param {Player} player
 * @param {string} nativeId id com ou sem o prefixo "native:"
 * @param {(message: string, ok: boolean) => void} done
 */
function useNativeItem(player, nativeId, done) {
  const itemId = nativeId.startsWith(NATIVE_PREFIX) ? nativeId.slice(NATIVE_PREFIX.length) : nativeId;
  const row = nativeRows(player).get(itemId);
  if (!row) return done("Voce nao tem esse item.", false);
  const name = nativeName(itemId);
  const useType = nativeUseType(itemId, row.kind);

  if (useType === "broom") {
    // mountId: o cliente equipa exatamente esta vassoura antes de montar.
    player.emit("hcrp-commands:mount", JSON.stringify({ kind: "broom", mountId: itemId, name }));
    return done(`Voce usou ${name}.`, true);
  }
  if (useType === "mount") {
    player.emit("hcrp-commands:mount", JSON.stringify({ kind: "flying", mountId: itemId, name }));
    return done(`Voce usou ${name}.`, true);
  }
  if (useType === "consume") {
    try {
      player.inventory.use(itemId, {}, (err) => {
        done(err ? `Nao foi possivel usar ${name}: ${err.message}` : `Voce usou ${name}.`, !err);
      });
    } catch (error) {
      done(`Nao foi possivel usar ${name} agora.`, false);
    }
    return;
  }
  return done(`${name} nao pode ser usado.`, false);
}

// Personagem novo: as magias equipadas da conta comecam do zero.
Events.on("hcrp-core:characterCreated", (/** @type {any} */ who) => {
  const player = /** @type {Player} */ (who);
  const key = player && player.accountId ? player.accountId : "";
  if (!key || !spellState.equipped[key]) return;
  delete spellState.equipped[key];
  saveSpellState();
});

// Itens pegos no jogo (chao, baus, criaturas) chegam como "aquisicao nativa"
// e so passam a existir no inventario do servidor (e a ser salvos) se forem
// adotados. Moedas sao ignoradas: o RP usa os galeoes do hcrp-core.
Events.on("playerInventoryNativeDelta", (player, delta) => {
  if (!delta || !delta.item || !delta.adoptionId) return;
  if (isNativeCoin(delta.item.itemId)) return;
  try {
    player.inventory.adoptNative(delta.adoptionId, { additionsOnly: true }, (err) => {
      if (err) console.warn(`[${RESOURCE_NAME}] Nao foi possivel adotar ${delta.item.itemId}: ${err.message}`);
    });
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao adotar ${delta.item.itemId}.`, error);
  }
});

// Console do servidor: "hcrp:itemids" gera a lista de itens do jogo (sem
// roupas/equipamentos e sem moedas) para extrair os icones nativos. Cada icone
// vai em resources/hcrp-escmenu/ui/icons/native/<itemId>.png.
function dumpNativeItemIds() {
  try {
    const rows = InventoryCatalog.list()
      .filter((def) => def.kind !== "gear" && !isNativeCoin(def.itemId))
      .map((def) =>
        [def.itemId, def.kind, def.itemType, def.holder, def.usableFromInventory ? "sim" : "nao", `${def.itemId}.png`].join(";")
      );
    const file = path.join(DATA_DIR, "itens-nativos.csv");
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file, ["itemId;tipo;itemType;holder;usavel;arquivo do icone", ...rows].join(String.fromCharCode(10)), "utf8");
    console.log(`[${RESOURCE_NAME}] ${rows.length} item(ns) do jogo listados em ${file}`);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao listar os itens do jogo.`, error);
  }
}

// Console do servidor: "hcrp:roupas" gera a lista das roupas/equipamentos do
// jogo (GearIDs) em roupas-nativas.csv. Serve para ligar cada roupa ao seu
// icone (os icones de roupa usam o id de aparencia GA_<Slot>_<NNN>).
function dumpGearIds() {
  try {
    const rows = InventoryCatalog.list()
      .filter((def) => def.kind === "gear")
      .map((def) => [def.itemId, def.itemType, def.holder, def.inventoryable ? "sim" : "nao"].join(";"));
    const file = path.join(DATA_DIR, "roupas-nativas.csv");
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file, ["itemId;itemType;holder;inventariavel", ...rows].join(String.fromCharCode(10)), "utf8");
    console.log(`[${RESOURCE_NAME}] ${rows.length} roupa(s) do jogo listadas em ${file}`);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao listar as roupas do jogo.`, error);
  }
}

Events.on("consoleCommand", (command) => {
  if (command === "hcrp:itemids") dumpNativeItemIds();
  if (command === "hcrp:roupas") dumpGearIds();
});

// Tambem gera as listas ao carregar o recurso (o catalogo nativo e fixo).
setTimeout(() => {
  dumpNativeItemIds();
  dumpGearIds();
}, 2000);

/**
 * Chama uma funcao nova do hcrp-economy sem quebrar o menu se ela faltar.
 * @template T
 * @param {() => T} fn
 * @param {T} fallback
 * @returns {T}
 */
function safeEconomy(fn, fallback) {
  try {
    const value = fn();
    return value === undefined ? fallback : value;
  } catch {
    return fallback;
  }
}

/** Ultimo estado de cliente (magias) de quem abriu o inventario, para redesenhar depois. @type {Map<number, any>} */
const lastMenuClient = new Map();

// ---------------------------------------------------------------------------
// Morte, jogadores proximos e mover itens (dropar / descartar / enviar)
// ---------------------------------------------------------------------------

/** Distancia (cm) maxima para entregar um item em maos. */
const SEND_RANGE_CM = 500;

/** Morto nao usa o menu (o servidor e quem manda; o cliente tambem bloqueia). @param {Player} player */
function isDeathLocked(player) {
  try {
    return typeof core.isDeathLocked === "function" && Boolean(core.isDeathLocked(player));
  } catch {
    return false;
  }
}

/** @returns {any} */
function deathApi() {
  try {
    const mod = /** @type {any} */ (Imports.get("hcrp-death"));
    return mod && mod.death ? mod.death : null;
  } catch {
    return null;
  }
}

/** Nome do personagem (ou o nick). @param {Player} player */
function characterNameOf(player) {
  try {
    const profile = core.ensureProfile(player);
    const character = profile.character && profile.character.created ? profile.character : null;
    if (character) return `${character.firstName} ${character.lastName}`.trim();
  } catch {
    // Perfil indisponivel.
  }
  return player.nickname;
}

/**
 * Distancia entre dois jogadores no mesmo mapa e mundo; Infinity se nao der para comparar.
 * @param {Player} a
 * @param {Player} b
 */
function playerDistance(a, b) {
  try {
    const la = a.location();
    const lb = b.location();
    if (!la || !lb || la.areaId !== lb.areaId || a.virtualWorld !== b.virtualWorld) return Number.POSITIVE_INFINITY;
    return Math.hypot(la.x - lb.x, la.y - lb.y, la.z - lb.z);
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * Jogadores perto o bastante para receber um item em maos.
 * @param {Player} player
 */
function nearbyPlayersOf(player) {
  return PlayerManager.getAll()
    .filter((other) => other.connected && other.id !== player.id && !isDeathLocked(other))
    .map((other) => ({ other, distance: playerDistance(player, other) }))
    .filter((entry) => entry.distance <= SEND_RANGE_CM)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 12)
    .map((entry) => ({ id: entry.other.id, name: characterNameOf(entry.other), distance: Math.round(entry.distance / 100) }));
}

/** @type {Map<number, number>} */
const lastMoveAt = new Map();

/**
 * Dropar (bau no chao por 10 min), descartar (some) ou enviar (jogador perto)
 * qualquer item, RP ou do jogo. O item SEMPRE sai de quem tem antes de ir
 * para outro lugar; se o destino falhar, volta para o dono. Assim nada duplica.
 * @param {Player} player
 * @param {"drop"|"discard"|"send"} action
 * @param {string} itemId id do inventario RP ou "native:<id>"
 * @param {any} data payload do cliente (quantity, targetId)
 * @param {(message: string, ok?: boolean) => void} reply
 * @param {() => void} refresh
 */
function moveInventoryItem(player, action, itemId, data, reply, refresh) {
  const now = Date.now();
  if (now - (lastMoveAt.get(player.id) || 0) < 300) return;
  lastMoveAt.set(player.id, now);

  const isNative = itemId.startsWith(NATIVE_PREFIX);
  /** @type {any} */
  let item = null;
  /** @type {{ itemId: string, kind: string, count: number }|null} */
  let row = null;
  let owned = 0;
  let name = "";

  if (isNative) {
    row = nativeRows(player).get(itemId.slice(NATIVE_PREFIX.length)) || null;
    if (!row) return reply("Voce nao possui esse item.", false);
    owned = row.count;
    name = nativeName(row.itemId);
  } else {
    item = economy.getCatalog().find((/** @type {any} */ entry) => entry.id === itemId) || null;
    const profile = core.ensureProfile(player);
    owned = Math.trunc(Number(profile.items[itemId]) || 0);
    if (owned <= 0) return reply("Voce nao possui esse item.", false);
    name = item ? item.name : itemId;
  }

  const requested = data.quantity === undefined ? 1 : Math.trunc(Number(data.quantity));
  if (!Number.isInteger(requested) || requested < 1) return reply("Quantidade invalida.", false);
  if (requested > owned) return reply(`Voce so tem ${owned}x ${name}.`, false);
  const qty = requested;

  /** @type {Player|null} */
  let target = null;
  if (action === "send") {
    const targetId = Math.trunc(Number(data.targetId));
    target = PlayerManager.getAll().find((other) => other.id === targetId && other.connected) || null;
    if (!target || target.id === player.id) return reply("Escolha um jogador perto de voce.", false);
    if (isDeathLocked(target)) return reply(`${characterNameOf(target)} esta inconsciente.`, false);
    if (playerDistance(player, target) > SEND_RANGE_CM) return reply(`Chegue mais perto de ${characterNameOf(target)} para entregar.`, false);
  }

  /** @type {any} */
  let position = null;
  const death = action === "drop" ? deathApi() : null;
  if (action === "drop") {
    position = death ? death.positionOf(player) : null;
    if (!death || !position) return reply("Nao e possivel deixar itens no chao agora.", false);
  }

  const owner = characterNameOf(player);
  const tellTarget = () => {
    if (!target) return;
    try {
      Chat.sendToPlayer(target, `${owner} te entregou ${qty}x ${name}.`, { author: "Hogwarts RP", color: 0x7ee0a0ff });
    } catch {
      // Ignora.
    }
    if (lastMenuClient.has(target.id)) sendSnapshot(target, lastMenuClient.get(target.id));
  };

  // ----- Itens RP (sincrono) -----
  if (!isNative) {
    if (!core.removeItem(player, itemId, qty)) return reply("Nao foi possivel mover o item.", false);
    if (owned - qty <= 0) {
      clearItemFromShortcuts(player, itemId);
      // Roupa que saiu do inventario sai do corpo tambem.
      if (item && item.effect === "gear") safeEconomy(() => economy.releaseGear(player, itemId), undefined);
    }

    if (action === "discard") {
      reply(`${qty}x ${name} descartado(s).`);
    } else if (action === "drop") {
      const bagId = death.createBag(position, { [itemId]: qty }, [], owner, "dropou");
      if (!bagId) {
        core.addItem(player, itemId, qty);
        reply("Nao foi possivel deixar o item no chao.", false);
      } else {
        reply(`${qty}x ${name} deixado(s) no chao.`);
      }
    } else if (action === "send" && target) {
      core.addItem(target, itemId, qty);
      reply(`Voce entregou ${qty}x ${name} para ${characterNameOf(target)}.`);
      tellTarget();
    }
    console.log(`[${RESOURCE_NAME}] ${player.nickname} ${action} ${qty}x ${itemId}${target ? ` -> ${target.nickname}` : ""}.`);
    refresh();
    return;
  }

  // ----- Itens do jogo (assincrono: so segue depois que o jogo confirmar a saida) -----
  const nativeId = /** @type {{ itemId: string, kind: string, count: number }} */ (row).itemId;
  const kind = /** @type {{ itemId: string, kind: string, count: number }} */ (row).kind;
  /** @param {string} why */
  const refund = (why) => {
    try {
      player.inventory.give(nativeId, qty, {}, (err) => {
        if (err) console.error(`[${RESOURCE_NAME}] ${player.nickname} perdeu ${qty}x ${nativeId} (${why}; devolucao falhou: ${err.message}).`);
      });
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Devolucao de ${qty}x ${nativeId} para ${player.nickname} falhou.`, error);
    }
  };

  try {
    player.inventory.remove(nativeId, qty, {}, (err) => {
      if (err) {
        reply(`Nao foi possivel mover ${name}: ${err.message}`, false);
        refresh();
        return;
      }
      if (owned - qty <= 0) clearItemFromShortcuts(player, itemId);

      if (action === "discard") {
        reply(`${qty}x ${name} descartado(s).`);
        refresh();
        return;
      }

      if (action === "drop") {
        const bagId = death.createBag(position, {}, [{ itemId: nativeId, kind, count: qty }], owner, "dropou");
        if (!bagId) {
          refund("bau recusado");
          reply("Nao foi possivel deixar o item no chao.", false);
        } else {
          reply(`${qty}x ${name} deixado(s) no chao.`);
        }
        refresh();
        return;
      }

      if (!target || !target.connected) {
        refund("destinatario saiu");
        reply("O jogador saiu; o item voltou para voce.", false);
        refresh();
        return;
      }
      const receiver = target;
      try {
        receiver.inventory.give(nativeId, qty, {}, (giveErr) => {
          if (giveErr) {
            refund(`entrega recusada: ${giveErr.message}`);
            reply(`${characterNameOf(receiver)} nao pode receber ${name} agora; o item voltou para voce.`, false);
          } else {
            reply(`Voce entregou ${qty}x ${name} para ${characterNameOf(receiver)}.`);
            tellTarget();
          }
          refresh();
        });
      } catch (error) {
        refund("entrega falhou");
        reply("Nao foi possivel entregar o item; ele voltou para voce.", false);
        refresh();
      }
    });
  } catch (error) {
    reply(`Nao foi possivel mover ${name} agora.`, false);
  }
}

// Roupa vestida ou tirada: redesenha o inventario de quem ja abriu o menu.
for (const eventName of ["hcrp-economy:gearChanged", "playerGearChanged"]) {
  Events.on(eventName, (/** @type {any} */ player) => {
    if (!player || !lastMenuClient.has(player.id) || !player.connected) return;
    sendSnapshot(player, lastMenuClient.get(player.id));
  });
}

Events.on("playerDisconnected", (player) => {
  if (player) lastMenuClient.delete(player.id);
});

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
        // Usavel mas nao consumivel (vassoura, montarias, roupas).
        usable: item
          ? (item.effect === "mount" && Boolean(item.mountKind)) || (item.effect === "gear" && Boolean(item.gearId))
          : false,
        art: item && item.effect === "mount" ? (item.mountKind === "broom" ? "broom" : "mount") : "",
        // Roupas: icone icons/gear/<gearIcon>.webp e se esta vestida (botao Vestir/Tirar).
        gearIcon: item && item.effect === "gear" ? safeEconomy(() => economy.gearIcon(player, item.id), item.gearIcon || "") : undefined,
        worn: item && item.effect === "gear" ? safeEconomy(() => economy.isWorn(player, item.id), false) : undefined,
        // Icone do jogo definido no catalogo (nativeIcon) ou, para montaria, a criatura dela.
        nativeId: item && item.nativeIcon ? item.nativeIcon : item && item.effect === "mount" && item.mountId ? item.mountId : undefined,
        stackable: item ? Boolean(item.stackable) : true,
        effect: item ? item.effect || "none" : "none",
      };
    })
    .concat(/** @type {any[]} */ (nativeInventoryEntries(player)))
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
      roleLabel: roleLabelOf(player),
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
    // Quem pode receber um item em maos agora (o servidor confere de novo ao enviar).
    nearby: nearbyPlayersOf(player),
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
    spellbook: spellbookOf(player, client),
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
// Academia: painel do professor (agenda, taca, mundo, avisos, alunos)
// ---------------------------------------------------------------------------
// Tudo e validado aqui: a Web View so pede. Persistencia em academy.json.

const ACADEMY_FILE = path.join(DATA_DIR, "academy.json");
const HOUSE_IDS = HOUSES.map((house) => house.id);
const SUBJECTS = [
  "Feitiços",
  "Defesa Contra as Artes das Trevas",
  "Poções",
  "Herbologia",
  "Transfiguração",
  "Astronomia",
  "História da Magia",
  "Trato das Criaturas Mágicas",
  "Aulas de Voo",
];
const DUELING_TABLES = ["game", "short", "long"];
const BEAST_RANGES_M = [10, 20, 30, 50];
const NOTICE_RANGE_CM = 6000;
const NOTICE_COOLDOWN_MS = 10000;
const MAX_CLASSES = 500;
const MAX_POINTS_LOG = 200;
// Chamada: mesma area do professor, ate 30 m na horizontal e no maximo 3 m de
// diferenca de altura (quem esta no andar de cima ou de baixo nao entra).
const ROLL_RADIUS_CM = 3000;
const ROLL_FLOOR_CM = 300;
// Licao de magia: chances por aluno (falhar ou desistir gasta uma).
const LESSON_ATTEMPTS = 3;
const LESSON_RETRY_DELAY_MS = 3000;
// Resultado que chega rapido demais nao e uma licao de verdade.
const LESSON_MIN_MS = 3000;
const LESSON_STATUS = ["pendente", "em_andamento", "aprendeu", "falhou", "ja_sabia", "incompleta"];

const BEAST_LABELS = {
  Diricawl: "Diricawl",
  Fwooper: "Fwooper",
  GiantPurpleToad: "Sapo Roxo Gigante",
  Graphorn: "Graforn",
  Hippogriff: "Hipogrifo",
  Jobberknoll: "Jobberknoll",
  Kneazle: "Amasso",
  Mooncalf: "Bezerro-lunar",
  Niffler: "Pelúcio",
  Phoenix: "Fênix",
  Puffskein: "Pufoso",
  Thestral: "Testrálio",
  Unicorn: "Unicórnio",
};

/**
 * @typedef {{ id: string, subject: string, title: string, year: number, month: number, day: number,
 *   hour: number, minute: number, durationMin: number, location: string, plan: string, spell: string|null,
 *   status: "agendada"|"cancelada"|"realizada", professor: string, professorId: string, createdAt: number, updatedAt: number,
 *   roll: RollEntry[], rollAt: number, lessonAt: number, results: Record<string, LessonResult>, concludedAt: number }} AcademyClass
 * @typedef {{ accountId: string, name: string, house: string|null, professor: boolean, at: number }} RollEntry
 * @typedef {{ name: string, status: string, attempts: number, sentAt: number, at: number }} LessonResult
 * @typedef {{ id: string, house: string, delta: number, reason: string, professor: string, at: number }} PointsEntry
 */

/** @type {{ classes: AcademyClass[], housePoints: Record<string, number>|null, pointsLog: PointsEntry[],
 *   sorting: { open: boolean, by: string, at: number }, dueling: { table: string, by: string, at: number } }} */
let academyState = {
  classes: [],
  housePoints: null,
  pointsLog: [],
  sorting: { open: true, by: "", at: 0 },
  dueling: { table: "game", by: "", at: 0 },
};

/** Criaturas acompanhando um professor: beastId -> playerId. @type {Map<number, number>} */
const followingBeasts = new Map();
/** Ultimo aviso enviado por professor (anti-spam). @type {Map<string, number>} */
const lastNoticeAt = new Map();

function loadAcademy() {
  try {
    if (!fs.existsSync(ACADEMY_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(ACADEMY_FILE, "utf8")) || {};
    const classes = Array.isArray(raw.classes) ? raw.classes : [];
    academyState.classes = classes
      .filter((entry) => entry && typeof entry === "object" && typeof entry.id === "string")
      .slice(-MAX_CLASSES)
      .map((entry) => ({
        id: String(entry.id),
        subject: String(entry.subject || ""),
        title: String(entry.title || ""),
        year: Math.trunc(Number(entry.year)) || 1920,
        month: Math.trunc(Number(entry.month)) || 1,
        day: Math.trunc(Number(entry.day)) || 1,
        hour: Math.trunc(Number(entry.hour)) || 0,
        minute: Math.trunc(Number(entry.minute)) || 0,
        durationMin: Math.trunc(Number(entry.durationMin)) || 60,
        location: String(entry.location || ""),
        plan: String(entry.plan || ""),
        spell: typeof entry.spell === "string" && entry.spell ? entry.spell : null,
        status: entry.status === "cancelada" || entry.status === "realizada" ? entry.status : "agendada",
        professor: String(entry.professor || ""),
        professorId: String(entry.professorId || ""),
        createdAt: Number(entry.createdAt) || 0,
        updatedAt: Number(entry.updatedAt) || 0,
        roll: (Array.isArray(entry.roll) ? entry.roll : [])
          .filter((item) => item && typeof item.accountId === "string" && item.accountId)
          .map((item) => ({
            accountId: String(item.accountId),
            name: String(item.name || ""),
            house: typeof item.house === "string" && item.house ? item.house : null,
            professor: Boolean(item.professor),
            at: Number(item.at) || 0,
          })),
        rollAt: Number(entry.rollAt) || 0,
        lessonAt: Number(entry.lessonAt) || 0,
        results: loadLessonResults(entry.results),
        concludedAt: Number(entry.concludedAt) || 0,
      }));
    if (raw.housePoints && typeof raw.housePoints === "object") {
      /** @type {Record<string, number>} */
      const points = {};
      for (const house of HOUSE_IDS) points[house] = Math.trunc(Number(raw.housePoints[house]) || 0);
      academyState.housePoints = points;
    }
    academyState.pointsLog = (Array.isArray(raw.pointsLog) ? raw.pointsLog : [])
      .filter((entry) => entry && HOUSE_IDS.includes(entry.house))
      .slice(-MAX_POINTS_LOG)
      .map((entry) => ({
        id: String(entry.id || ""),
        house: String(entry.house),
        delta: Math.trunc(Number(entry.delta)) || 0,
        reason: String(entry.reason || ""),
        professor: String(entry.professor || ""),
        at: Number(entry.at) || 0,
      }));
    if (raw.sorting && typeof raw.sorting === "object") {
      academyState.sorting = {
        open: raw.sorting.open !== false,
        by: String(raw.sorting.by || ""),
        at: Number(raw.sorting.at) || 0,
      };
    }
    if (raw.dueling && typeof raw.dueling === "object" && DUELING_TABLES.includes(raw.dueling.table)) {
      academyState.dueling = {
        table: String(raw.dueling.table),
        by: String(raw.dueling.by || ""),
        at: Number(raw.dueling.at) || 0,
      };
    }
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler academy.json; usando o padrao.`, error);
  }
}

/**
 * @param {unknown} raw
 * @returns {Record<string, LessonResult>}
 */
function loadLessonResults(raw) {
  /** @type {Record<string, LessonResult>} */
  const results = {};
  if (!raw || typeof raw !== "object") return results;
  for (const [accountId, item] of Object.entries(raw)) {
    if (!item || typeof item !== "object") continue;
    const status = LESSON_STATUS.includes(item.status) ? item.status : "pendente";
    results[accountId] = {
      name: String(item.name || ""),
      // Uma licao que estava aberta quando o servidor caiu nao vai terminar.
      status: status === "em_andamento" ? "pendente" : status,
      attempts: Math.max(0, Math.min(LESSON_ATTEMPTS, Math.trunc(Number(item.attempts)) || 0)),
      sentAt: 0,
      at: Number(item.at) || 0,
    };
  }
  return results;
}

function saveAcademy() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const temp = `${ACADEMY_FILE}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(academyState, null, 2));
    fs.renameSync(temp, ACADEMY_FILE);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar academy.json.`, error);
  }
}

/** Guarda a pontuacao atual das casas (inclui mudancas feitas por outros resources). */
function captureHousePoints() {
  try {
    const all = HousePoints.all();
    /** @type {Record<string, number>} */
    const points = {};
    for (const house of HOUSE_IDS) points[house] = Math.trunc(Number(all[house]) || 0);
    if (JSON.stringify(points) === JSON.stringify(academyState.housePoints)) return false;
    academyState.housePoints = points;
    return true;
  } catch {
    return false;
  }
}

/**
 * Cargo minimo exigido por cada acao do painel da Academia. A referencia de
 * cargos e o hcrp-core (staff.json); admins do servidor passam em todas.
 *   professor: Agenda, Avaliacoes, Alunos, Taca das Casas, Mundo e Avisos;
 *   vice:      alem disso, editar/cancelar aulas de outros professores;
 *   staff*:    Gerenciamento de Cargos (regras da hierarquia no hcrp-core).
 * @type {Record<string, "professor"|"vice"|"diretor">}
 */
const ACADEMY_ACTION_ROLE = {
  classCreate: "professor",
  classUpdate: "professor",
  classCancel: "professor",
  classRestore: "professor",
  classRoll: "professor",
  classTeach: "professor",
  classConclude: "professor",
  points: "professor",
  sorting: "professor",
  dueling: "professor",
  beastCreate: "professor",
  beastRemove: "professor",
  beastFollow: "professor",
  notice: "professor",
};

/**
 * @param {Player} player
 * @param {"professor"|"vice"|"diretor"} minRole
 */
function hasRole(player, minRole) {
  try {
    return Boolean(core.hasAcademyRole(player, minRole));
  } catch {
    return false;
  }
}

/**
 * Qualquer cargo da Academia (Professor, Vice, Diretor) ou admin.
 * @param {Player} player
 */
function canTeach(player) {
  return hasRole(player, "professor");
}

/** @param {Player} player */
function canManageStaff(player) {
  try {
    return Boolean(core.canManageStaff(player));
  } catch {
    return false;
  }
}

/** @param {Player} player */
function teacherName(player) {
  try {
    const profile = core.ensureProfile(player);
    return String(profile.nickname || player.nickname || "Professor");
  } catch {
    return String(player.nickname || "Professor");
  }
}

/**
 * Texto com quebras de linha (plano de aula, aviso).
 * @param {unknown} value
 * @param {number} max
 */
function cleanMultiline(value, max) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

/** @param {AcademyClass} entry */
function publicClass(entry) {
  const catalog = spellCatalog();
  return {
    id: entry.id,
    subject: entry.subject,
    title: entry.title,
    year: entry.year,
    month: entry.month,
    day: entry.day,
    hour: entry.hour,
    minute: entry.minute,
    durationMin: entry.durationMin,
    location: entry.location,
    plan: entry.plan,
    spell: entry.spell,
    spellLabel: entry.spell ? spellEntry(entry.spell, catalog).label : "",
    status: entry.status,
    professor: entry.professor,
    concludedAt: entry.concludedAt || 0,
  };
}

/** Grade de aulas (vista por todos na Academia). */
function academySchedule() {
  return academyState.classes.map(publicClass);
}

/**
 * Valida o formulario de aula. Devolve a aula limpa ou uma mensagem de erro.
 * @param {any} data
 * @returns {{ ok: true, value: Pick<AcademyClass, "subject"|"title"|"year"|"month"|"day"|"hour"|"minute"|"durationMin"|"location"|"plan"|"spell"> } | { ok: false, message: string }}
 */
function validateClass(data) {
  const subject = typeof data.subject === "string" ? data.subject : "";
  if (!SUBJECTS.includes(subject)) return { ok: false, message: "Escolha a matéria da aula." };
  const title = cleanText(data.title, 80);
  if (title.length < 3) return { ok: false, message: "Dê um título à aula (pelo menos 3 letras)." };
  const year = Math.trunc(Number(data.year));
  const month = Math.trunc(Number(data.month));
  const day = Math.trunc(Number(data.day));
  const hour = Math.trunc(Number(data.hour));
  const minute = Math.trunc(Number(data.minute));
  const check = new Date(2000, 0, 1);
  check.setFullYear(year, month - 1, day);
  if (
    !Number.isInteger(year) || year < 1 || year > 9999 ||
    check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day ||
    !Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59
  ) {
    return { ok: false, message: "Data ou horário inválido." };
  }
  const durationMin = Math.trunc(Number(data.durationMin));
  if (!Number.isInteger(durationMin) || durationMin < 5 || durationMin > 600) {
    return { ok: false, message: "A duração deve ficar entre 5 e 600 minutos." };
  }
  const location = cleanText(data.location, 80);
  if (location.length < 2) return { ok: false, message: "Informe o local da aula." };
  const plan = cleanMultiline(data.plan, 2000);
  let spell = null;
  if (typeof data.spell === "string" && data.spell) {
    if (!spellCatalog().some((entry) => entry.lockId === data.spell)) {
      return { ok: false, message: "Magia a ensinar inválida." };
    }
    spell = data.spell;
  }
  return { ok: true, value: { subject, title, year, month, day, hour, minute, durationMin, location, plan, spell } };
}

/** @param {number} at */
function timeLabel(at) {
  try {
    return new Date(at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return "";
  }
}

/** Especies de criaturas do jogo (Beast.catalog), com rotulo em portugues. */
function beastSpecies() {
  /** @type {string[]} */
  let ids = [];
  try {
    ids = Beast.catalog().map((info) => String(info.id));
  } catch {
    ids = [];
  }
  return ids.map((id) => {
    const adult = id.replace(/Offspring$/, "");
    const base = BEAST_LABELS[adult] || adult.replace(/([a-z])([A-Z])/g, "$1 $2");
    return { id, label: adult === id ? base : `${base} (filhote)` };
  });
}

/** @param {string} species */
function beastLabel(species) {
  const found = beastSpecies().find((entry) => entry.id === species);
  return found ? found.label : species;
}

/** Criaturas vivas no mundo (criadas por scripts). */
function liveBeasts() {
  try {
    return BeastManager.getAll().map((beast) => ({
      id: beast.id,
      species: String(beast.species),
      label: beastLabel(String(beast.species)),
      name: String(/** @type {any} */ (beast).name || ""),
      following: followingBeasts.has(beast.id),
    }));
  } catch {
    return [];
  }
}

/**
 * Le os LockIDs liberados de todos os jogadores no admin-state (para a aba Alunos).
 * @returns {Record<string, string[]>}
 */
function allKnownSpells() {
  try {
    if (!fs.existsSync(ADMIN_STATE_FILE)) return {};
    const raw = JSON.parse(fs.readFileSync(ADMIN_STATE_FILE, "utf8"));
    const spells = raw && raw.playerSpells && typeof raw.playerSpells === "object" ? raw.playerSpells : {};
    /** @type {Record<string, string[]>} */
    const result = {};
    for (const [key, entry] of Object.entries(spells)) {
      result[key] = Array.isArray(entry && entry.lockIds) ? entry.lockIds.filter((id) => typeof id === "string") : [];
    }
    return result;
  } catch {
    return {};
  }
}

/** Alunos cadastrados (perfis do hcrp-core), com o que existe de dado academico. */
function academyStudents() {
  /** @type {Array<any>} */
  let profiles = [];
  try {
    profiles = typeof core.listProfiles === "function" ? core.listProfiles() : [];
  } catch {
    profiles = [];
  }
  const online = new Map(PlayerManager.getAll().map((player) => [player.accountId || "", player]));
  const known = allKnownSpells();
  const catalog = spellCatalog();
  return profiles
    .map((profile) => {
      const player = online.get(profile.accountId) || null;
      let region = "";
      if (player) {
        try {
          const loc = player.location();
          region = loc ? loc.regionId || loc.areaId || "" : "";
        } catch {
          region = "";
        }
      }
      const spells = (known[profile.accountId] || []).map((lockId) => spellEntry(lockId, catalog).label);
      return {
        key: String(profile.accountId).slice(-6),
        name: String(profile.nickname || "Sem nome"),
        house: profile.house || null,
        matricula: profile.matricula || 0,
        createdAt: profile.createdAt || 0,
        lastSeen: profile.lastSeen || 0,
        online: Boolean(player),
        region,
        spells,
        classes: attendedClasses(String(profile.accountId || "")).length,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/**
 * Dados extras so para professores.
 * @param {Player} player
 */
function professorData(player) {
  return {
    name: teacherName(player),
    subjects: SUBJECTS,
    spells: spellCatalog().map((entry) => ({ lockId: entry.lockId, label: entry.label, category: entry.category })),
    pointsLog: academyState.pointsLog.slice(-60).reverse(),
    sorting: academyState.sorting,
    dueling: academyState.dueling,
    sessions: classSessions(player),
    beasts: { species: beastSpecies(), live: liveBeasts(), ranges: BEAST_RANGES_M },
    students: academyStudents(),
    noticeRangeM: NOTICE_RANGE_CM / 100,
  };
}

/**
 * @param {Player} player
 * @param {number} distanceCm
 */
function pointInFront(player, distanceCm) {
  const loc = player.location();
  if (!loc) return null;
  const rad = (Number(loc.yaw || 0) * Math.PI) / 180;
  return {
    x: Math.round(loc.x + Math.cos(rad) * distanceCm),
    y: Math.round(loc.y + Math.sin(rad) * distanceCm),
    z: Math.round(loc.z + 20),
    yaw: (Number(loc.yaw || 0) + 180) % 360,
    areaId: loc.areaId || "",
  };
}

// ---------------------------------------------------------------------------
// Conducao da aula: chamada, licao de magia e conclusao
// ---------------------------------------------------------------------------

const ACADEMY_CHAT_COLOR = 0xc8a96aff;

/** @param {string} accountId */
function onlineByAccount(accountId) {
  if (!accountId) return null;
  return PlayerManager.getAll().find((other) => other.connected && other.accountId === accountId) || null;
}

/**
 * Aula que o professor pode conduzir: so quem agendou, e so enquanto nao foi cancelada nem concluida.
 * @param {Player} player
 * @param {unknown} id
 * @returns {{ entry: AcademyClass|null, message: string }}
 */
function conductableClass(player, id) {
  const entry = academyState.classes.find((item) => item.id === id) || null;
  if (!entry) return { entry: null, message: "Aula não encontrada." };
  if (!entry.professorId || entry.professorId !== (player.accountId || "")) {
    return { entry: null, message: "Só o professor que agendou esta aula pode conduzi-la." };
  }
  if (entry.status === "cancelada") return { entry: null, message: "Esta aula foi cancelada." };
  if (entry.status === "realizada") return { entry: null, message: "Esta aula já foi concluída." };
  return { entry, message: "" };
}

/**
 * Libera a magia para o aluno pelo hcrp-admin (mesmo registro do painel admin).
 * @param {Player} player
 * @param {string} lockId
 */
function grantSpell(player, lockId) {
  try {
    const admin = /** @type {any} */ (Imports.get("hcrp-admin"));
    return Boolean(admin && admin.spells && typeof admin.spells.grant === "function" && admin.spells.grant(player, lockId));
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao liberar a magia ${lockId}.`, error);
    return false;
  }
}

/**
 * Avisa o professor da aula (chat opcional) e atualiza o painel dele se estiver aberto.
 * @param {AcademyClass} entry
 * @param {string} [message]
 */
function notifyProfessor(entry, message) {
  const professor = onlineByAccount(entry.professorId);
  if (!professor) return;
  if (message) Chat.sendToPlayer(professor, message, { author: "Academia", color: ACADEMY_CHAT_COLOR });
  professor.emit("hcrp-escmenu:academyChanged", "{}");
}

/**
 * Abre a licao nativa da magia da aula na tela do aluno.
 * @param {Player} student
 * @param {AcademyClass} entry
 * @param {LessonResult} result
 */
function sendLesson(student, entry, result) {
  const info = spellEntry(String(entry.spell), spellCatalog());
  result.status = "em_andamento";
  result.sentAt = Date.now();
  student.emit(
    "hcrp-escmenu:lesson",
    JSON.stringify({
      classId: entry.id,
      lockId: info.lockId,
      name: info.name,
      label: info.label,
      attempt: result.attempts + 1,
      maxAttempts: LESSON_ATTEMPTS,
    })
  );
  Chat.sendToPlayer(
    student,
    `Lição de ${info.label}: tentativa ${result.attempts + 1} de ${LESSON_ATTEMPTS}. Trace o feitiço que aparece na tela.`,
    { author: `Prof. ${entry.professor}`, color: ACADEMY_CHAT_COLOR }
  );
}

/**
 * Fecha as licoes ainda abertas (aula cancelada ou concluida).
 * @param {AcademyClass} entry
 */
function stopLessons(entry) {
  for (const [accountId, result] of Object.entries(entry.results)) {
    if (result.status !== "em_andamento") continue;
    result.status = "incompleta";
    const student = onlineByAccount(accountId);
    if (student) student.emit("hcrp-escmenu:lessonCancel", JSON.stringify({ classId: entry.id }));
  }
}

/**
 * Aulas assistidas pelo aluno (presenca nas aulas concluidas).
 * @param {string} accountId
 */
function attendedClasses(accountId) {
  if (!accountId) return [];
  return academyState.classes
    .filter((entry) => entry.status === "realizada" && entry.roll.some((item) => item.accountId === accountId && !item.professor))
    .map((entry) => ({ at: entry.concludedAt, title: entry.title, subject: entry.subject, professor: entry.professor }))
    .sort((a, b) => b.at - a.at);
}

/**
 * Magias aprendidas em aula.
 * @param {string} accountId
 */
function learnedInClass(accountId) {
  if (!accountId) return [];
  const catalog = spellCatalog();
  return academyState.classes
    .filter((entry) => entry.spell && entry.status !== "cancelada" && entry.results[accountId] && entry.results[accountId].status === "aprendeu")
    .map((entry) => ({
      spell: spellEntry(String(entry.spell), catalog).label,
      subject: entry.subject,
      at: entry.results[accountId].at,
      professor: entry.professor,
    }))
    .sort((a, b) => b.at - a.at);
}

/**
 * Chamada e licao das aulas do proprio professor (para os botoes da Agenda).
 * @param {Player} player
 */
function classSessions(player) {
  const accountId = player.accountId || "";
  /** @type {Record<string, any>} */
  const sessions = {};
  if (!accountId) return sessions;
  for (const entry of academyState.classes) {
    if (entry.professorId !== accountId) continue;
    sessions[entry.id] = {
      rollAt: entry.rollAt,
      lessonAt: entry.lessonAt,
      roll: entry.roll.map((item) => ({ name: item.name, house: item.house, professor: item.professor })),
      results: Object.values(entry.results).map((item) => ({ name: item.name, status: item.status, attempts: item.attempts })),
      maxAttempts: LESSON_ATTEMPTS,
    };
  }
  return sessions;
}

/**
 * @param {Player} player
 * @param {string} name
 * @param {any} data
 * @returns {{ ok: boolean, message: string }}
 */
function handleClassConduct(player, name, data) {
  const action = data.action;
  const found = conductableClass(player, data.id);
  const entry = found.entry;
  if (!entry) return { ok: false, message: found.message };
  const now = Date.now();

  if (action === "classRoll") {
    const origin = player.location();
    if (!origin) return { ok: false, message: "Aguarde seu personagem carregar o mundo." };
    let present = 0;
    let added = 0;
    for (const other of PlayerManager.getAll()) {
      if (!other.connected || !other.accountId) continue;
      if (other.id !== player.id) {
        const loc = other.location();
        if (!loc || (loc.areaId || "") !== (origin.areaId || "")) continue;
        // Andar de cima ou de baixo nao entra, mesmo estando "perto" no mapa.
        if (Math.abs(loc.z - origin.z) > ROLL_FLOOR_CM) continue;
        if (Math.hypot(loc.x - origin.x, loc.y - origin.y) > ROLL_RADIUS_CM) continue;
      }
      present += 1;
      if (entry.roll.some((item) => item.accountId === other.accountId)) continue;
      /** @type {string|null} */
      let house = null;
      try {
        house = core.ensureProfile(other).house || null;
      } catch {
        house = null;
      }
      entry.roll.push({ accountId: other.accountId, name: teacherName(other), house, professor: other.id === player.id, at: now });
      added += 1;
      if (other.id !== player.id) {
        Chat.sendToPlayer(other, `Presença registrada na aula "${entry.title}".`, { author: `Prof. ${name}`, color: ACADEMY_CHAT_COLOR });
      }
    }
    entry.rollAt = now;
    entry.updatedAt = now;
    saveAcademy();
    const students = entry.roll.filter((item) => !item.professor).length;
    console.log(`[${RESOURCE_NAME}] ${name} fez a chamada da aula "${entry.title}": ${present} na sala, ${added} novo(s).`);
    return {
      ok: true,
      message: `Chamada feita: ${present} pessoa(s) na sala, ${added} nova(s) na lista. Alunos presentes: ${students}.`,
    };
  }

  if (action === "classTeach") {
    if (!entry.spell) return { ok: false, message: "Esta aula não tem magia a ensinar. Edite a aula e escolha uma em Materiais." };
    const students = entry.roll.filter((item) => !item.professor);
    if (!students.length) return { ok: false, message: "Faça a chamada primeiro: nenhum aluno na lista de presença." };
    const info = spellEntry(entry.spell, spellCatalog());
    let sent = 0;
    let running = 0;
    let offline = 0;
    let done = 0;
    let spent = 0;
    for (const item of students) {
      const result =
        entry.results[item.accountId] ||
        (entry.results[item.accountId] = { name: item.name, status: "pendente", attempts: 0, sentAt: 0, at: 0 });
      if (result.status === "aprendeu" || result.status === "ja_sabia") {
        done += 1;
        continue;
      }
      if (result.status === "em_andamento") {
        running += 1;
        continue;
      }
      if (result.attempts >= LESSON_ATTEMPTS) {
        result.status = "falhou";
        spent += 1;
        continue;
      }
      const student = onlineByAccount(item.accountId);
      if (!student) {
        offline += 1;
        continue;
      }
      if (knownSpellsOf(student).includes(entry.spell)) {
        result.status = "ja_sabia";
        result.at = now;
        done += 1;
        continue;
      }
      sendLesson(student, entry, result);
      sent += 1;
    }
    if (!entry.lessonAt) entry.lessonAt = now;
    entry.updatedAt = now;
    saveAcademy();
    const extras = [
      running ? `${running} já fazendo` : "",
      done ? `${done} já sabe(m)` : "",
      spent ? `${spent} sem chances` : "",
      offline ? `${offline} offline` : "",
    ].filter(Boolean);
    console.log(`[${RESOURCE_NAME}] ${name} enviou a lição de ${info.label} (aula "${entry.title}") para ${sent} aluno(s).`);
    return {
      ok: sent > 0 || running > 0,
      message: `Lição de ${info.label} enviada para ${sent} aluno(s)${extras.length ? ` (${extras.join(", ")})` : ""}.`,
    };
  }

  if (action === "classConclude") {
    if (!entry.rollAt) return { ok: false, message: "Faça a chamada antes de concluir a aula." };
    stopLessons(entry);
    entry.status = "realizada";
    entry.concludedAt = now;
    entry.updatedAt = now;
    saveAcademy();
    const students = entry.roll.filter((item) => !item.professor);
    const learned = Object.values(entry.results).filter((item) => item.status === "aprendeu").length;
    for (const item of students) {
      const student = onlineByAccount(item.accountId);
      if (student) {
        Chat.sendToPlayer(student, `Aula "${entry.title}" concluída. Sua presença foi registrada.`, {
          author: `Prof. ${name}`,
          color: ACADEMY_CHAT_COLOR,
        });
      }
    }
    const spellText = entry.spell ? `, ${learned} aprendeu(ram) ${spellEntry(entry.spell, spellCatalog()).label}` : "";
    console.log(`[${RESOURCE_NAME}] ${name} concluiu a aula "${entry.title}".`);
    return { ok: true, message: `Aula "${entry.title}" concluída: ${students.length} aluno(s) presente(s)${spellText}.` };
  }

  return { ok: false, message: "Ação desconhecida." };
}

/**
 * Executa uma acao do painel. Devolve a mensagem para o professor.
 * @param {Player} player
 * @param {any} data
 * @returns {{ ok: boolean, message: string }}
 */
function handleAcademyAction(player, data) {
  const action = typeof data.action === "string" ? data.action : "";
  const name = teacherName(player);
  const accountId = player.accountId || "";

  if (action === "classCreate" || action === "classUpdate") {
    const result = validateClass(data);
    if (result.ok === false) return { ok: false, message: result.message };
    if (action === "classCreate") {
      academyState.classes.push({
        id: `A${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase(),
        ...result.value,
        status: "agendada",
        professor: name,
        professorId: accountId,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        roll: [],
        rollAt: 0,
        lessonAt: 0,
        results: {},
        concludedAt: 0,
      });
      if (academyState.classes.length > MAX_CLASSES) academyState.classes = academyState.classes.slice(-MAX_CLASSES);
      saveAcademy();
      console.log(`[${RESOURCE_NAME}] ${name} agendou a aula "${result.value.title}".`);
      return { ok: true, message: `Aula "${result.value.title}" agendada.` };
    }
    const entry = academyState.classes.find((item) => item.id === data.id);
    if (!entry) return { ok: false, message: "Aula não encontrada." };
    if (entry.professorId && entry.professorId !== accountId && !hasRole(player, "vice")) {
      return { ok: false, message: "Só quem agendou a aula (ou a Direção) pode editá-la." };
    }
    if (entry.status === "realizada") return { ok: false, message: "Esta aula já foi concluída e não pode ser editada." };
    if (entry.lessonAt && entry.spell !== result.value.spell) {
      return { ok: false, message: "A magia não pode ser trocada depois que a lição começou." };
    }
    Object.assign(entry, result.value, { updatedAt: Date.now() });
    saveAcademy();
    return { ok: true, message: `Aula "${entry.title}" atualizada.` };
  }

  if (action === "classCancel" || action === "classRestore") {
    const entry = academyState.classes.find((item) => item.id === data.id);
    if (!entry) return { ok: false, message: "Aula não encontrada." };
    if (entry.professorId && entry.professorId !== accountId && !hasRole(player, "vice")) {
      return { ok: false, message: "Só quem agendou a aula (ou a Direção) pode alterá-la." };
    }
    if (entry.status === "realizada") return { ok: false, message: "Esta aula já foi concluída." };
    if (action === "classCancel") stopLessons(entry);
    entry.status = action === "classCancel" ? "cancelada" : "agendada";
    entry.updatedAt = Date.now();
    saveAcademy();
    return { ok: true, message: action === "classCancel" ? `Aula "${entry.title}" cancelada.` : `Aula "${entry.title}" reagendada.` };
  }

  if (action === "classRoll" || action === "classTeach" || action === "classConclude") {
    return handleClassConduct(player, name, data);
  }

  if (action === "points") {
    const house = typeof data.house === "string" ? data.house : "";
    if (!HOUSE_IDS.includes(house)) return { ok: false, message: "Selecione a casa." };
    const amount = Math.trunc(Number(data.amount));
    if (!Number.isInteger(amount) || amount < 1 || amount > 1000) {
      return { ok: false, message: "A quantidade deve ficar entre 1 e 1000 pontos." };
    }
    const reason = cleanText(data.reason, 120);
    if (reason.length < 3) return { ok: false, message: "Escreva o motivo (pelo menos 3 letras)." };
    const delta = data.mode === "take" ? -amount : amount;
    const total = HousePoints.add(/** @type {any} */ (house), delta);
    academyState.pointsLog.push({
      id: `P${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase(),
      house,
      delta,
      reason,
      professor: name,
      at: Date.now(),
    });
    if (academyState.pointsLog.length > MAX_POINTS_LOG) academyState.pointsLog = academyState.pointsLog.slice(-MAX_POINTS_LOG);
    captureHousePoints();
    saveAcademy();
    const label = houseInfo(house)?.label || house;
    console.log(`[${RESOURCE_NAME}] ${name}: ${delta > 0 ? "+" : ""}${delta} para ${house} (${reason}).`);
    return {
      ok: true,
      message: `${delta > 0 ? "+" : ""}${delta} ponto(s) para ${label}. Total: ${total}.`,
    };
  }

  if (action === "sorting") {
    const open = Boolean(data.open);
    if (academyState.sorting.open === open) {
      return { ok: true, message: open ? "A seleção já está aberta." : "A seleção já está fechada." };
    }
    academyState.sorting = { open, by: name, at: Date.now() };
    saveAcademy();
    Chat.sendToAll(
      open
        ? "A cerimônia do Chapéu Seletor está ABERTA. Alunos sem casa já podem fazer a seleção."
        : "A cerimônia do Chapéu Seletor está FECHADA. Aguarde um professor abrir a cerimônia.",
      { author: "Chapéu Seletor", color: 0xc8a96aff }
    );
    Events.emit("hcrp-escmenu:sortingChanged", open);
    console.log(`[${RESOURCE_NAME}] ${name} ${open ? "abriu" : "fechou"} a seleção das casas.`);
    return { ok: true, message: open ? "Seleção aberta." : "Seleção fechada." };
  }

  if (action === "dueling") {
    const table = typeof data.table === "string" ? data.table : "";
    if (!DUELING_TABLES.includes(table)) return { ok: false, message: "Configuração de sala inválida." };
    let applied = false;
    try {
      applied = World.setDuelingTable(/** @type {"game"|"short"|"long"} */ (table));
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha em World.setDuelingTable.`, error);
    }
    if (!applied) return { ok: false, message: "O servidor não aceitou a troca da sala." };
    academyState.dueling = { table, by: name, at: Date.now() };
    saveAcademy();
    const labels = { game: "Carteiras", short: "Mesa curta", long: "Mesa longa" };
    return { ok: true, message: `Sala de DCAT: ${labels[/** @type {"game"|"short"|"long"} */ (table)]}.` };
  }

  if (action === "beastCreate") {
    const species = typeof data.species === "string" ? data.species : "";
    if (!beastSpecies().some((entry) => entry.id === species)) return { ok: false, message: "Escolha uma espécie." };
    const rangeM = Math.trunc(Number(data.rangeM));
    if (!BEAST_RANGES_M.includes(rangeM)) return { ok: false, message: "Alcance de liberação inválido." };
    const pos = pointInFront(player, 250);
    if (!pos) return { ok: false, message: "Aguarde seu personagem carregar o mundo." };
    try {
      const beast = Beast.create(/** @type {any} */ (species), {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        yaw: pos.yaw,
        preferredOwnerId: player.id,
      });
      // Criaturas do professor nao podem ser capturadas pelos alunos.
      beast.capturable = false;
      beast.area = { x: pos.x, y: pos.y, z: pos.z, radius: rangeM * 100 };
      beast.idle = "wander";
      console.log(`[${RESOURCE_NAME}] ${name} criou ${species} (#${beast.id}).`);
      return { ok: true, message: `${beastLabel(species)} criado ao seu lado.` };
    } catch (error) {
      return { ok: false, message: `Não foi possível criar a criatura: ${error && error.message ? error.message : error}` };
    }
  }

  if (action === "beastRemove" || action === "beastFollow") {
    const id = Math.trunc(Number(data.id));
    const beast = BeastManager.getAll().find((entry) => entry.id === id);
    if (!beast) return { ok: false, message: "Criatura não encontrada." };
    if (action === "beastRemove") {
      followingBeasts.delete(id);
      beast.destroy();
      return { ok: true, message: `${beastLabel(String(beast.species))} removido.` };
    }
    if (followingBeasts.has(id)) {
      followingBeasts.delete(id);
      beast.stop("wander");
      return { ok: true, message: `${beastLabel(String(beast.species))} parou de acompanhar.` };
    }
    if (!beast.follow(player)) return { ok: false, message: "A criatura não conseguiu acompanhar você." };
    followingBeasts.set(id, player.id);
    return { ok: true, message: `${beastLabel(String(beast.species))} está acompanhando você.` };
  }

  if (action === "notice") {
    const title = cleanText(data.title, 60);
    const message = cleanMultiline(data.message, 400);
    if (title.length < 3) return { ok: false, message: "Escreva o título do aviso (pelo menos 3 letras)." };
    if (message.length < 3) return { ok: false, message: "Escreva a mensagem do aviso." };
    const audience = data.audience === "all" || data.audience === "near" ? data.audience : "";
    if (!audience) return { ok: false, message: "Escolha quem recebe o aviso." };
    const last = lastNoticeAt.get(accountId) || 0;
    if (Date.now() - last < NOTICE_COOLDOWN_MS) return { ok: false, message: "Aguarde alguns segundos antes de outro aviso." };

    let recipients = PlayerManager.getAll().filter((other) => other.connected);
    if (audience === "near") {
      const origin = player.location();
      if (!origin) return { ok: false, message: "Aguarde seu personagem carregar o mundo." };
      recipients = recipients.filter((other) => {
        if (other.id === player.id) return true;
        const loc = other.location();
        if (!loc || (loc.areaId || "") !== (origin.areaId || "")) return false;
        return Math.hypot(loc.x - origin.x, loc.y - origin.y, loc.z - origin.z) <= NOTICE_RANGE_CM;
      });
    }
    const payload = JSON.stringify({ title, message, professor: name, at: Date.now() });
    for (const other of recipients) {
      other.emit("hcrp-escmenu:notice", payload);
      Chat.sendToPlayer(other, `[Aviso de Hogwarts] ${title}: ${message.replace(/\n+/g, " ")}`, {
        author: `Prof. ${name}`,
        color: 0xc8a96aff,
      });
    }
    lastNoticeAt.set(accountId, Date.now());
    console.log(`[${RESOURCE_NAME}] ${name} enviou o aviso "${title}" para ${recipients.length} jogador(es).`);
    return { ok: true, message: `Aviso enviado para ${recipients.length} jogador(es).` };
  }

  return { ok: false, message: "Ação desconhecida." };
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.onClient("hcrp-escmenu:request", (player, payload) => {
  if (isDeathLocked(player)) return;
  sendSnapshot(player, payload);
});

Events.onClient("hcrp-escmenu:ticket", (player, payload) => {
  if (isDeathLocked(player)) return;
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
  if (isDeathLocked(player)) return;
  const data = /** @type {any} */ (payload && typeof payload === "object" ? payload : {});
  const action = typeof data.action === "string" ? data.action : "";
  const itemId = typeof data.itemId === "string" ? data.itemId : "";
  const catalog = economy.getCatalog();
  const item = catalog.find((entry) => entry.id === itemId) || null;
  const accountId = player.accountId || "";
  lastMenuClient.set(player.id, clone(data.client));

  /** @param {string} message @param {boolean} [ok] */
  const reply = (message, ok = true) => {
    player.emit("hcrp-escmenu:actionResult", JSON.stringify({ ok, message }));
  };

  // Itens nativos: so usar e vincular ao atalho; descartar fica de fora.
  if (itemId.startsWith(NATIVE_PREFIX)) {
    if (action === "use") {
      useNativeItem(player, itemId, (message, ok) => {
        reply(message, ok);
        sendSnapshot(player, data.client);
      });
      return;
    }
    if (action === "shortcut") {
      const slot = Math.trunc(Number(data.slot));
      const row = nativeRows(player).get(itemId.slice(NATIVE_PREFIX.length));
      if (!accountId || !Number.isInteger(slot) || slot < 0 || slot > 3) {
        reply("Atalho invalido.", false);
        return;
      }
      if (!row || nativeUseType(row.itemId, row.kind) === "") {
        reply("Apenas itens utilizaveis podem ocupar atalhos.", false);
        return;
      }
      const list = Array.isArray(menuState.shortcuts[accountId])
        ? menuState.shortcuts[accountId].slice(0, 4)
        : [null, null, null, null];
      while (list.length < 4) list.push(null);
      list[slot] = itemId;
      menuState.shortcuts[accountId] = list;
      saveMenuState();
      Events.emit("hcrp-escmenu:shortcutsChanged", player, shortcutsOf(player));
      reply(`${nativeName(row.itemId)} vinculado a tecla ${slot + 5}.`);
      sendSnapshot(player, data.client);
      return;
    }
    if (action === "drop" || action === "discard" || action === "send") {
      moveInventoryItem(player, action, itemId, data, reply, () => sendSnapshot(player, data.client));
      return;
    }
    reply("Esse item do jogo nao permite essa acao.", false);
    return;
  }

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
    if (itemId && (!item || !(item.consumable || item.effect === "mount" || item.effect === "gear"))) {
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
    reply(itemId ? `${item ? item.name : itemId} vinculado a tecla ${slot + 5}.` : `Atalho da tecla ${slot + 5} limpo.`);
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

  // Dropar no chao, descartar ou enviar a um jogador perto (com quantidade).
  if (action === "drop" || action === "discard" || action === "send") {
    moveInventoryItem(player, action, item.id, data, reply, () => sendSnapshot(player, data.client));
    return;
  }

  reply("Acao desconhecida.", false);
});

// Tecla de atalho (5-8) apertada no jogo, com o menu fechado: usa o item vinculado.
// O resultado volta como aviso na tela (hcrp-escmenu:toast), nao pela UI do menu.
/** @type {Map<number, number>} */
const lastHotkeyAt = new Map();
Events.onClient("hcrp-escmenu:hotkey", (player, payload) => {
  if (isDeathLocked(player)) return;
  const data = /** @type {any} */ (payload && typeof payload === "object" ? payload : {});
  const slot = Math.trunc(Number(data.slot));
  if (!Number.isInteger(slot) || slot < 0 || slot > 3) return;

  const now = Date.now();
  if (now - (lastHotkeyAt.get(player.id) || 0) < 400) return;
  lastHotkeyAt.set(player.id, now);

  /** @param {string} message */
  const toast = (message) => player.emit("hcrp-escmenu:toast", JSON.stringify({ message }));

  const itemId = shortcutsOf(player)[slot];
  if (!itemId) return;
  if (itemId.startsWith(NATIVE_PREFIX)) {
    useNativeItem(player, itemId, (message, ok) => {
      // Montaria/vassoura: o proprio cliente avisa. Falhas e consumiveis mostram o resultado.
      if (!ok && !nativeRows(player).has(itemId.slice(NATIVE_PREFIX.length))) clearItemFromShortcuts(player, itemId);
      const type = nativeUseType(itemId.slice(NATIVE_PREFIX.length), (nativeRows(player).get(itemId.slice(NATIVE_PREFIX.length)) || { kind: "" }).kind);
      if (!ok || type === "consume") toast(message);
    });
    return;
  }
  const item = economy.getCatalog().find((entry) => entry.id === itemId) || null;
  const profile = core.ensureProfile(player);
  if (!item || (Number(profile.items[itemId]) || 0) <= 0) {
    toast("Voce nao tem mais esse item.");
    clearItemFromShortcuts(player, itemId);
    return;
  }

  const result = economy.use(player, item.id);
  // Montaria usada: o proprio cliente avisa (montou, desmontou...). Os demais mostram o resultado.
  if (!(item.effect === "mount" && result && result.ok)) {
    toast(result && result.message ? result.message : "Item utilizado.");
  }
});

Events.onClient("hcrp-escmenu:academy", (player, payload) => {
  if (isDeathLocked(player)) return;
  const data = /** @type {any} */ (payload && typeof payload === "object" ? payload : {});
  /** @param {string} message @param {boolean} ok */
  const reply = (message, ok) => {
    player.emit("hcrp-escmenu:actionResult", JSON.stringify({ ok, message }));
  };
  const action = typeof data.action === "string" ? data.action : "";
  let result = { ok: false, message: "Erro interno." };

  // Gerenciamento de Cargos: as regras da hierarquia ficam no hcrp-core.
  if (action === "staffSet" || action === "staffRemove") {
    if (!canManageStaff(player)) {
      reply("Apenas a Direção da Academia pode gerenciar cargos.", false);
      return;
    }
    const accountId = typeof data.accountId === "string" ? data.accountId : "";
    const role = action === "staffRemove" ? null : typeof data.role === "string" ? data.role : "";
    try {
      result = core.setRole(player, accountId, role);
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Erro ao alterar cargo.`, error);
    }
    reply(result.message, result.ok);
    sendSnapshot(player, data.client);
    return;
  }

  // Validacao de cargo sempre no servidor: chamadas diretas sem o cargo exigido sao recusadas.
  const minRole = ACADEMY_ACTION_ROLE[action];
  if (!minRole) {
    reply("Ação desconhecida.", false);
    return;
  }
  if (!hasRole(player, minRole)) {
    reply(minRole === "professor" ? "Apenas a equipe da Academia pode usar o painel do professor." : "Seu cargo não permite esta ação.", false);
    return;
  }
  try {
    result = handleAcademyAction(player, data);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Erro na acao da Academia '${data.action}'.`, error);
  }
  reply(result.message, result.ok);
  sendSnapshot(player, data.client);
});

// Resultado da licao nativa, enviado pelo client do aluno. So vale para uma
// licao que o servidor abriu e ainda espera resposta.
Events.onClient("hcrp-escmenu:lessonResult", (player, payload) => {
  const data = /** @type {any} */ (payload && typeof payload === "object" ? payload : {});
  const accountId = player.accountId || "";
  const entry = academyState.classes.find((item) => item.id === data.classId);
  if (!entry || !accountId || entry.status !== "agendada" || !entry.spell) return;
  const result = entry.results[accountId];
  if (!result || result.status !== "em_andamento") return;
  const info = spellEntry(entry.spell, spellCatalog());
  const status = String(data.status || "");
  const author = `Prof. ${entry.professor}`;
  const now = Date.now();

  if (status === "unavailable") {
    // A licao nao abriu (menu do jogo aberto, cutscene...): nao gasta chance.
    result.status = "pendente";
    saveAcademy();
    Chat.sendToPlayer(player, `Não foi possível abrir a lição de ${info.label}. Feche os menus do jogo e peça ao professor para enviar de novo.`, {
      author,
      color: ACADEMY_CHAT_COLOR,
    });
    notifyProfessor(entry, `${result.name} não conseguiu abrir a lição de ${info.label}. Clique em "Ensinar magia" de novo para reenviar.`);
    return;
  }

  if (status === "completed") {
    if (now - result.sentAt < LESSON_MIN_MS) {
      console.warn(`[${RESOURCE_NAME}] Licao de ${player.nickname} concluida rapido demais; ignorada.`);
      result.status = "pendente";
      saveAcademy();
      notifyProfessor(entry);
      return;
    }
    if (!grantSpell(player, entry.spell)) {
      result.status = "pendente";
      saveAcademy();
      Chat.sendToPlayer(player, `Você concluiu a lição, mas o servidor não conseguiu liberar ${info.label}. Avise o professor.`, {
        author,
        color: ACADEMY_CHAT_COLOR,
      });
      notifyProfessor(entry, `${result.name} concluiu a lição, mas ${info.label} não foi liberada (hcrp-admin indisponível).`);
      return;
    }
    result.status = "aprendeu";
    result.at = now;
    saveAcademy();
    Chat.sendToPlayer(player, `Você aprendeu ${info.label}! A magia já está disponível na aba Magias.`, { author, color: ACADEMY_CHAT_COLOR });
    notifyProfessor(entry, `${result.name} aprendeu ${info.label}.`);
    console.log(`[${RESOURCE_NAME}] ${result.name} aprendeu ${info.label} na aula "${entry.title}".`);
    return;
  }

  // Falhou ou desistiu: gasta uma chance.
  result.attempts = Math.min(LESSON_ATTEMPTS, result.attempts + 1);
  const why = status === "cancelled" ? "Lição interrompida" : "Não foi dessa vez";
  if (result.attempts >= LESSON_ATTEMPTS) {
    result.status = "falhou";
    result.at = now;
    saveAcademy();
    Chat.sendToPlayer(player, `${why}. Você usou as ${LESSON_ATTEMPTS} chances e não aprendeu ${info.label} nesta aula.`, {
      author,
      color: ACADEMY_CHAT_COLOR,
    });
    notifyProfessor(entry, `${result.name} usou as ${LESSON_ATTEMPTS} chances e não aprendeu ${info.label}.`);
    return;
  }
  result.status = "pendente";
  saveAcademy();
  const left = LESSON_ATTEMPTS - result.attempts;
  Chat.sendToPlayer(player, `${why}. Resta(m) ${left} chance(s); a próxima tentativa começa em instantes.`, {
    author,
    color: ACADEMY_CHAT_COLOR,
  });
  notifyProfessor(entry);
  setTimeout(() => {
    if (entry.status !== "agendada" || result.status !== "pendente") return;
    const student = onlineByAccount(accountId);
    if (!student) return;
    sendLesson(student, entry, result);
    saveAcademy();
    notifyProfessor(entry);
  }, LESSON_RETRY_DELAY_MS);
});

Events.onClient("hcrp-escmenu:spell", (player, payload) => {
  if (isDeathLocked(player)) return;
  const data = /** @type {any} */ (payload && typeof payload === "object" ? payload : {});
  const action = typeof data.action === "string" ? data.action : "";

  /** @param {string} message @param {boolean} [ok] */
  const reply = (message, ok = true) => {
    player.emit("hcrp-escmenu:actionResult", JSON.stringify({ ok, message }));
  };

  if (!player.accountId) {
    reply("Sua conta ainda nao foi identificada.", false);
    return;
  }
  if (action !== "equip" && action !== "unequip") {
    reply("Acao desconhecida.", false);
    return;
  }

  const slot = Math.trunc(Number(data.slot));
  if (!Number.isInteger(slot) || slot < 0 || slot >= SPELL_SLOTS) {
    reply("Tecla invalida.", false);
    return;
  }

  const catalog = spellCatalog();
  // Conjunto escolhido na aba (F1-F4); sem ele, o conjunto ativo.
  const requested = Math.trunc(Number(data.loadout));
  const loadout =
    Number.isInteger(requested) && requested >= 0 && requested < SPELL_LOADOUTS ? requested : currentLoadoutOf(data.client);
  if (loadout >= unlockedSetsOf(player)) {
    reply(`O conjunto F${loadout + 1} ainda nao esta liberado.`, false);
    return;
  }
  const slots = (liveSlots(data.client, loadout) ||
    equippedSpellsOf(player)[String(loadout)] || [null, null, null, null]).slice(0, SPELL_SLOTS);
  while (slots.length < SPELL_SLOTS) slots.push(null);

  let message = "";
  if (action === "equip") {
    const lockId = typeof data.lockId === "string" ? data.lockId : "";
    if (!lockId || !knownSpellsOf(player).includes(lockId)) {
      reply("Voce ainda nao aprendeu essa magia.", false);
      return;
    }
    // Uma magia fica em uma tecla so: sai da tecla anterior ao ser movida.
    for (let index = 0; index < slots.length; index += 1) {
      if (slots[index] === lockId) slots[index] = null;
    }
    slots[slot] = lockId;
    message = `${spellEntry(lockId, catalog).label} equipada na tecla ${slot + 1} do conjunto F${loadout + 1}.`;
  } else {
    slots[slot] = null;
    message = `Tecla ${slot + 1} do conjunto F${loadout + 1} limpa.`;
  }

  storeEquipped(player, loadout, slots);
  player.emit(
    "hcrp-escmenu:applySpells",
    JSON.stringify({
      loadout,
      slots: slots.map((lockId) => (lockId ? spellEntry(lockId, catalog).name : null)),
      message,
    })
  );
});

// Mudancas feitas fora do menu (admin, tela nativa) tambem ficam salvas.
Events.onClient("hcrp-escmenu:spellSync", (player, payload) => {
  const data = /** @type {any} */ (payload && typeof payload === "object" ? payload : {});
  const loadouts = Array.isArray(data.loadouts) ? data.loadouts : [];
  const catalog = spellCatalog();
  for (const entry of loadouts) {
    const index = Math.trunc(Number(entry && entry.index));
    if (!Number.isInteger(index) || index < 0 || index >= SPELL_LOADOUTS || !Array.isArray(entry.slots)) continue;
    storeEquipped(
      player,
      index,
      Array.from({ length: SPELL_SLOTS }, (_, slot) => lockIdFromSlot(entry.slots[slot], catalog))
    );
  }
});

Events.on("loadingFinished", (player) => {
  sendSavedSpells(player);
});

// Cargo alterado (painel, console): quem estiver com o menu aberto recebe as permissoes novas.
Events.on("hcrp-core:staffChanged", () => {
  for (const other of PlayerManager.getAll()) {
    if (other.connected) other.emit("hcrp-escmenu:academyChanged", "{}");
  }
});

/** @type {any} */
let housePointsTimer = null;

Events.on("playerDisconnected", (player) => {
  // Criatura que acompanhava quem saiu volta a passear.
  for (const [beastId, playerId] of followingBeasts) {
    if (playerId !== player.id) continue;
    followingBeasts.delete(beastId);
    const beast = BeastManager.getAll().find((entry) => entry.id === beastId);
    if (beast) beast.stop("wander");
  }
  // Licao aberta de quem saiu volta a aguardar (o professor pode reenviar).
  const accountId = player.accountId || "";
  if (!accountId) return;
  let changed = false;
  for (const entry of academyState.classes) {
    const result = entry.results[accountId];
    if (result && result.status === "em_andamento") {
      result.status = "pendente";
      changed = true;
      notifyProfessor(entry);
    }
  }
  if (changed) saveAcademy();
});

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  loadTickets();
  loadMenuState();
  loadSpellState();
  for (const player of PlayerManager.getAll()) sendSavedSpells(player);
  loadAcademy();
  // A pontuacao das casas do jogo comeca em 0 a cada inicio: devolve a salva.
  if (academyState.housePoints) {
    try {
      HousePoints.setAll(/** @type {any} */ (academyState.housePoints));
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao restaurar os pontos das casas.`, error);
    }
  } else {
    captureHousePoints();
  }
  if (academyState.dueling.table !== "game") {
    try {
      World.setDuelingTable(/** @type {"game"|"short"|"long"} */ (academyState.dueling.table));
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao restaurar a sala de DCAT.`, error);
    }
  }
  if (housePointsTimer !== null) clearInterval(housePointsTimer);
  // Pontos dados por outros caminhos (admin, comandos) tambem ficam salvos.
  housePointsTimer = setInterval(() => {
    if (captureHousePoints()) saveAcademy();
  }, 60000);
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
  saveSpellState();
  if (housePointsTimer !== null) {
    clearInterval(housePointsTimer);
    housePointsTimer = null;
  }
  captureHousePoints();
  saveAcademy();
});

Exports.register("escmenu", {
  getShortcuts: shortcutsOf,
  /**
   * Resumo de um atalho para a HUD (item RP ou nativo). null se o jogador nao tem mais o item.
   * @param {Player} player
   * @param {string} itemId
   * @returns {{ name: string, quantity: number, native: boolean, nativeId: string, art: string }|null}
   */
  describeShortcut: (player, itemId) => {
    if (!itemId.startsWith(NATIVE_PREFIX)) return null;
    const row = nativeRows(player).get(itemId.slice(NATIVE_PREFIX.length));
    return row
      ? { name: nativeName(row.itemId), quantity: row.count, native: true, nativeId: row.itemId, art: nativeArt(row.itemId, row.kind) }
      : null;
  },
  clearItemFromShortcuts,
  /** Cerimonia do Chapeu Seletor aberta (painel do professor > Mundo). */
  isSortingOpen: () => academyState.sorting.open,
});
