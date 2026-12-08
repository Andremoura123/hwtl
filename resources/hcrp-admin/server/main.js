/**
 * hcrp-admin (servidor)
 * ------------------------------------------------------------------
 * Backend autoritativo do painel administrativo em Web View.
 * Toda acao recebida do cliente exige core.isAdmin(player) antes de rodar.
 */

const fs = require("fs");
const path = require("path");

const RESOURCE_NAME = "hcrp-admin";
const DATA_DIR = path.join(process.cwd(), "data", "hogwarts-rp");
const STATE_FILE = path.join(DATA_DIR, "admin-state.json");
const STATE_TEMP = `${STATE_FILE}.tmp`;

/** @type {any} */
const core = Imports.get("hcrp-core").store;
/** @type {any} */
const economy = Imports.get("hcrp-economy").economy;

const COLOR_ADMIN = 0xd4af37ff;
const COLOR_ERROR = 0xff9b9bff;
const COLOR_ANNOUNCE = 0xffd700ff;

const HOUSES = /** @type {const} */ (["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"]);

const WEATHER_NAMES = [
  "Clear",
  "LightClouds_01",
  "LightRain_01",
  "Rainy",
  "Stormy_01",
  "Snow_01",
  "Misty_01",
  "Overcast_01",
  "Winter_Overcast_01",
];

/** Rotulo em portugues para cada tipo de item nativo. */
const ITEM_KIND_LABELS = {
  item: "Consumivel",
  gear: "Equipamento",
  tool: "Ferramenta",
  mount: "Montaria",
};

/** Traducao de palavras comuns que aparecem nos itemIds nativos. */
const ITEM_TOKEN_PT = {
  potion: "Pocao",
  elixir: "Elixir",
  health: "Vida",
  stamina: "Vigor",
  focus: "Foco",
  mana: "Mana",
  small: "Pequena",
  medium: "Media",
  large: "Grande",
  greater: "Superior",
  grand: "Superior",
  supreme: "Suprema",
  max: "Maxima",
  broom: "Vassoura",
  cape: "Capa",
  robe: "Tunica",
  hat: "Chapeu",
  gloves: "Luvas",
  boots: "Botas",
  scarf: "Cachecol",
  glasses: "Oculos",
  mask: "Mascara",
  outfit: "Traje",
  gear: "Equipamento",
  wand: "Varinha",
  tool: "Ferramenta",
  mount: "Montaria",
  seed: "Semente",
  plant: "Planta",
  herb: "Erva",
  ingredient: "Ingrediente",
  essence: "Essencia",
  bag: "Bolsa",
  key: "Chave",
  scroll: "Pergaminho",
  note: "Nota",
  tea: "Cha",
  sweet: "Doce",
};

/**
 * Cria um nome legivel a partir do itemId nativo (ex.:
 * "Consumable_Potion_HealthSmall" -> "Pocao Vida Pequena").
 * @param {string} itemId
 * @returns {string}
 */
function humanizeItemId(itemId) {
  const cleaned = String(itemId || "")
    .replace(/^(Consumable|Consumables|Gear|Tool|Tools|Mount|Mounts|Item|Items|DA|DT)[_\-]/i, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-]+/g, " ")
    .trim();

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return String(itemId || "");

  return words
    .map((word) => ITEM_TOKEN_PT[word.toLowerCase()] || word)
    .join(" ");
}

/**
 * @param {string} itemId
 * @param {string} itemType
 * @param {string} kind
 * @returns {{ displayName: string, kindLabel: string }}
 */
function describeNativeItem(itemId, itemType, kind) {
  return {
    displayName: humanizeItemId(itemId) || String(itemId || ""),
    kindLabel: ITEM_KIND_LABELS[/** @type {keyof typeof ITEM_KIND_LABELS} */ (kind)] || String(itemType || kind || ""),
  };
}

/** Presets verificados de inimigos/criaturas para NPC.create. */
const NPC_PRESETS = [
  { id: "SpiderAccromantula", label: "Acromantula", category: "Aranhas" },
  { id: "SpiderVenomous", label: "Aranha Venenosa", category: "Aranhas" },
  { id: "SpiderVenomousBaby", label: "Aranha Venenosa Filhote", category: "Aranhas" },
  { id: "SpiderVenomousTank", label: "Aranha Venenosa Tanque", category: "Aranhas" },
  { id: "SpiderVenomousSniper", label: "Aranha Atiradora", category: "Aranhas" },
  { id: "SpiderVenomousSpitter", label: "Aranha Cuspidora", category: "Aranhas" },
  { id: "SpiderWoodlouse", label: "Aranha da Madeira", category: "Aranhas" },
  { id: "Troll_Forest", label: "Trasgo da Floresta", category: "Trasgos" },
  { id: "Troll_River", label: "Trasgo do Rio", category: "Trasgos" },
  { id: "Troll_Mountain", label: "Trasgo da Montanha", category: "Trasgos" },
  { id: "Troll_Armored", label: "Trasgo Blindado", category: "Trasgos" },
  { id: "Troll_Armored_2", label: "Trasgo Blindado II", category: "Trasgos" },
  { id: "Troll_Armored_3", label: "Trasgo Blindado III", category: "Trasgos" },
  { id: "Wolf", label: "Lobo", category: "Feras Hostis" },
  { id: "WolfBlack", label: "Lobo Negro", category: "Feras Hostis" },
  { id: "WolfWhite", label: "Lobo Branco", category: "Feras Hostis" },
  { id: "DW_Wolf", label: "Lobo das Trevas", category: "Feras Hostis" },
  { id: "Inferius", label: "Inferius", category: "Mortos-Vivos" },
  { id: "Dugbog_Marsh", label: "Dugbog do Pantano", category: "Pantano" },
  { id: "Dugbog_Coast", label: "Dugbog da Costa", category: "Pantano" },
  { id: "Dugbog_Lake", label: "Dugbog do Lago", category: "Pantano" },
  { id: "Goblin_Grunt", label: "Duende Soldado", category: "Humanoides" },
];

/** Conjuntos extras de magias por padrao: 3 = os 4 conjuntos (F1-F4) liberados. */
const DEFAULT_BONUS_LOADOUTS = 3;

/** Magias nativas organizadas por categoria (nome do slot + LockID). */
const SPELL_PRESETS = [
  { name: "Revelio", lockId: "Spell_Revelio", category: "Essenciais", label: "Revelio" },
  { name: "Lumos", lockId: "Spell_Lumos", category: "Essenciais", label: "Lumos" },
  { name: "Reparo", lockId: "Spell_Reparo", category: "Essenciais", label: "Reparo" },
  { name: "Disillusionment", lockId: "Spell_Disillusionment", category: "Essenciais", label: "Desilusao" },
  { name: "Protego", lockId: "Spell_Protego", category: "Essenciais", label: "Protego" },
  { name: "Stupefy", lockId: "Spell_Stupefy", category: "Essenciais", label: "Estupefaca (Basico)" },
  { name: "Alohomora", lockId: "Spell_Alohomora", category: "Essenciais", label: "Alohomora" },
  { name: "WingardiumLeviosa", lockId: "Spell_WingardiumLeviosa", category: "Utilidade", label: "Wingardium Leviosa" },
  { name: "Levioso", lockId: "Spell_Levioso", category: "Controle", label: "Levioso" },
  { name: "ArrestoMomentum", lockId: "Spell_ArrestoMomentum", category: "Controle", label: "Arresto Momentum" },
  { name: "Glacius", lockId: "Spell_Glacius", category: "Controle", label: "Glacius" },
  { name: "Transformation", lockId: "Spell_Transformation", category: "Controle", label: "Transformacao" },
  { name: "Accio", lockId: "Spell_Accio", category: "Forca", label: "Accio" },
  { name: "Depulso", lockId: "Spell_Depulso", category: "Forca", label: "Depulso" },
  { name: "Descendo", lockId: "Spell_Descendo", category: "Forca", label: "Descendo" },
  { name: "Flipendo", lockId: "Spell_Flipendo", category: "Forca", label: "Flipendo" },
  { name: "Incendio", lockId: "Spell_Incendio", category: "Dano", label: "Incendio" },
  { name: "Confringo", lockId: "Spell_Confringo", category: "Dano", label: "Confringo" },
  { name: "Diffindo", lockId: "Spell_Diffindo", category: "Dano", label: "Diffindo" },
  { name: "Bombarda", lockId: "Spell_Bombarda", category: "Dano", label: "Bombarda" },
  { name: "Expelliarmus", lockId: "Spell_Expelliarmus", category: "Dano", label: "Expelliarmus" },
  { name: "Crucio", lockId: "Spell_Crucio", category: "Imperdoaveis", label: "Crucio" },
  { name: "Imperio", lockId: "Spell_Imperio", category: "Imperdoaveis", label: "Imperio" },
  { name: "AvadaKedavra", lockId: "Spell_AvadaKedavra", category: "Imperdoaveis", label: "Avada Kedavra" },
  { name: "Conjuration", lockId: "Spell_Conjuration", category: "Transfiguracao", label: "Conjuracao" },
  { name: "Alteration", lockId: "Spell_Alteration", category: "Transfiguracao", label: "Alteracao" },
  { name: "Evanesco", lockId: "Spell_Evanesco", category: "Transfiguracao", label: "Evanesco" },
];

/** @type {{ warps: Array<{ id: string, name: string, x: number, y: number, z: number, yaw: number, areaId: string }>, playerSpells: Record<string, { lockIds: string[], relockIds: string[], bonusLoadouts: number }> }} */
let adminState = {
  warps: [],
  playerSpells: {},
};

/** Cache em memoria do catalogo nativo compilado (carregado sob demanda). */
/** @type {InventoryCatalogDefinition[]|null} */
let nativeCatalogCache = null;

/** Ultimo estado de magias reportado por cada cliente conectado. */
/** @type {Map<number, { currentLoadout: number|null, loadouts: Array<{ index: number, slots: Array<string|null> }> }>} */
const clientSpellStates = new Map();

/**
 * @param {Player} player
 * @param {string} text
 * @param {number} [color]
 */
function reply(player, text, color = COLOR_ADMIN) {
  Chat.sendToPlayer(player, text, { author: "Admin", color });
}

/**
 * @param {Player} player
 * @param {boolean} ok
 * @param {string} message
 * @param {Record<string, unknown>} [extra]
 */
function sendFeedback(player, ok, message, extra = {}) {
  player.emit(
    "hcrp-admin:actionResult",
    JSON.stringify({ ok, message, ...extra })
  );
}

/**
 * @returns {InventoryCatalogDefinition[]}
 */
function getNativeCatalog() {
  if (nativeCatalogCache !== null) return nativeCatalogCache;
  try {
    nativeCatalogCache = InventoryCatalog.list();
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler InventoryCatalog.`, error);
    nativeCatalogCache = [];
  }
  return nativeCatalogCache;
}

function loadState() {
  const cfg = core.getConfig();
  const defaultWarp = {
    id: "hogwarts_spawn",
    name: "Spawn de Hogwarts",
    x: Number(cfg?.spawn?.x) || 366784,
    y: Number(cfg?.spawn?.y) || -461527,
    z: Number(cfg?.spawn?.z) || -82610,
    yaw: Number(cfg?.spawn?.yaw) || -130,
    areaId: "Overland",
  };

  try {
    if (!fs.existsSync(STATE_FILE)) {
      adminState = { warps: [defaultWarp], playerSpells: {} };
      return;
    }

    const raw = fs.readFileSync(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const warps = Array.isArray(parsed?.warps) ? parsed.warps : [defaultWarp];
    const playerSpells =
      parsed?.playerSpells && typeof parsed.playerSpells === "object"
        ? parsed.playerSpells
        : {};

    adminState = { warps, playerSpells };
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Erro ao carregar admin-state.json.`, error);
    adminState = { warps: [defaultWarp], playerSpells: {} };
  }
}

function saveState() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STATE_TEMP, JSON.stringify(adminState, null, 2), "utf8");
    fs.renameSync(STATE_TEMP, STATE_FILE);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Erro ao salvar admin-state.json.`, error);
  }
}

/** Trancar este LockID tira o feitico basico (clique esquerdo). */
const BASIC_CAST_LOCK_ID = "Spell_Stupefy";

/** @param {Player} player */
function playerHasWand(player) {
  try {
    return typeof core.hasWand === "function" ? core.hasWand(player) === true : true;
  } catch {
    return true;
  }
}

/**
 * @param {Player} player
 */
function syncSavedSpellsToPlayer(player) {
  if (!player.accountId) return;
  // Sem registro: nenhuma magia extra, mas os 4 conjuntos (F1-F4) liberados.
  const saved = adminState.playerSpells[player.accountId] || {
    lockIds: [],
    relockIds: [],
    bonusLoadouts: DEFAULT_BONUS_LOADOUTS,
  };

  const lockIds = Array.isArray(saved.lockIds) ? saved.lockIds : [];
  // Magia que a equipe nao liberou fica trancada (o jogo pode trazer algumas
  // do save). O Spell_Stupefy fica de fora: trancar ele tira o feitico basico.
  const relockIds = new Set(Array.isArray(saved.relockIds) ? saved.relockIds : []);
  for (const preset of SPELL_PRESETS) {
    if (preset.lockId !== BASIC_CAST_LOCK_ID && !lockIds.includes(preset.lockId)) relockIds.add(preset.lockId);
  }
  // Sem varinha (personagem novo ate comprar uma): nao lanca nada.
  const noWand = !playerHasWand(player);

  player.emit(
    "hcrp-admin:applySpellPolicy",
    JSON.stringify({
      lockIds,
      relockIds: Array.from(relockIds),
      bonusLoadouts: Number.isInteger(saved.bonusLoadouts) ? saved.bonusLoadouts : DEFAULT_BONUS_LOADOUTS,
      noWand,
    })
  );
}

/**
 * Le a posicao e yaw atuais do jogador usando location() com fallback em position.
 * @param {Player} player
 * @returns {{ x: number, y: number, z: number, yaw: number, areaId: string }|null}
 */
function getPlayerTransform(player) {
  const loc = player.location();
  if (loc) {
    return {
      x: loc.x,
      y: loc.y,
      z: loc.z,
      yaw: loc.yaw,
      areaId: loc.areaId || "Overland",
    };
  }
  const pos = player.position;
  if (!pos) return null;
  const rot = player.rotation;
  return {
    x: pos.x,
    y: pos.y,
    z: pos.z,
    yaw: rot ? rot.z : 0,
    areaId: "Overland",
  };
}

/**
 * Calcula uma posicao segura a frente do jogador (em centimetros).
 * @param {Player} player
 * @param {number} [distanceCm]
 * @returns {{ x: number, y: number, z: number, yaw: number }|null}
 */
function positionInFront(player, distanceCm = 350) {
  const tf = getPlayerTransform(player);
  if (!tf) return null;

  const rad = (tf.yaw * Math.PI) / 180;
  const dist = Math.max(100, Math.min(3000, Number(distanceCm) || 350));

  return {
    x: Math.round(tf.x + Math.cos(rad) * dist),
    y: Math.round(tf.y + Math.sin(rad) * dist),
    z: Math.round(tf.z + 20),
    yaw: (tf.yaw + 180) % 360,
  };
}

/**
 * @param {number} playerId
 * @returns {Player|null}
 */
function findConnectedPlayer(playerId) {
  const numericId = Number(playerId);
  if (!Number.isInteger(numericId)) return null;
  return PlayerManager.getAll().find((p) => p.id === numericId && p.connected) || null;
}

/**
 * @param {Player} target
 */
function buildTargetDetails(target) {
  const pub = core.getPublicProfile(target);
  const rpCatalog = economy.getCatalog();
  const rpNameMap = new Map(rpCatalog.map((item) => [item.id, item.name]));

  const rpItems = Object.entries(pub.items || {}).map(([id, quantity]) => ({
    id,
    name: rpNameMap.get(id) || id,
    quantity: Number(quantity) || 0,
  }));

  let nativeItems = [];
  try {
    nativeItems = target.inventory.list().map((row) => ({
      itemId: row.itemId,
      holder: row.holder,
      variation: row.variation,
      count: row.count,
      kind: row.kind,
      unique: row.unique,
      equipped: row.equipped,
      identified: row.identified,
      ...describeNativeItem(row.itemId, "", row.kind),
    }));
  } catch {
    nativeItems = [];
  }

  let wand = { equipped: false, style: "", styles: /** @type {string[]} */ ([]) };
  try {
    wand = {
      equipped: Boolean(target.wand.equipped()),
      style: target.wand.style() || "",
      styles: target.wand.styles() || [],
    };
  } catch {
    wand = { equipped: false, style: "", styles: [] };
  }

  const vitals = Pvp.getVitals(target.id);
  let invulnerable = false;
  try {
    invulnerable = Boolean(target.isInvulnerable());
  } catch {
    invulnerable = false;
  }
  const savedSpells = target.accountId ? adminState.playerSpells[target.accountId] : null;
  const reportedSpells = clientSpellStates.get(target.id) || null;
  const tf = getPlayerTransform(target);

  return {
    id: target.id,
    accountId: target.accountId || "",
    nickname: target.nickname,
    house: pub.house || target.house || "Unaffiliated",
    galleons: pub.galleons,
    admin: core.isAdmin(target),
    areaId: tf ? tf.areaId : "Overland",
    virtualWorld: target.virtualWorld,
    position: tf ? { x: tf.x, y: tf.y, z: tf.z } : null,
    yaw: tf ? tf.yaw : 0,
    vitals,
    invulnerable,
    broomUpgradeTier: target.broomUpgradeTier,
    broomSpeedMultiplier: target.broomSpeedMultiplier,
    gearStatMultiplier: target.gearStatMultiplier,
    gearTraits: target.gearTraits,
    rpItems,
    nativeItems,
    wand,
    spells: {
      savedLockIds: savedSpells?.lockIds || [],
      savedRelockIds: savedSpells?.relockIds || [],
      bonusLoadouts: savedSpells ? savedSpells.bonusLoadouts || 0 : DEFAULT_BONUS_LOADOUTS,
      live: reportedSpells,
    },
  };
}

/**
 * Monta o pacote completo enviado ao painel.
 * @param {Player} adminPlayer
 * @param {number|null} [selectedId]
 */
function buildSnapshot(adminPlayer, selectedId = null) {
  const allPlayers = PlayerManager.getAll().map((p) => {
    const pub = core.getPublicProfile(p);
    const loc = p.location();
    let vitals = null;
    try {
      vitals = Pvp.getVitals(p.id);
    } catch {
      vitals = null;
    }
    return {
      id: p.id,
      accountId: p.accountId || "",
      nickname: p.nickname,
      house: pub.house || p.house || "Unaffiliated",
      galleons: pub.galleons,
      admin: core.isAdmin(p),
      areaId: loc ? loc.areaId : "Overland",
      virtualWorld: p.virtualWorld,
      ping: p.ping,
      dead: p.isDead(),
      vitals,
    };
  });

  const target =
    (selectedId !== null ? findConnectedPlayer(selectedId) : null) ||
    adminPlayer;

  const beasts = BeastManager.getAll().map((b) => ({
    id: b.id,
    species: b.species,
    name: b.name || b.species,
    color: b.color,
    life: b.life,
    scale: b.scale,
    mountable: b.mountable,
    position: b.position,
  }));

  const npcs = NPCManager.getAll().map((n) => ({
    id: n.id,
    enemyId: n.enemyId,
    disposition: n.disposition || "hostile",
    alive: n.alive,
    health: n.health,
    maxHealth: n.maxHealth,
    scale: n.scale,
    position: n.position,
  }));

  let beastCatalog = [];
  try {
    beastCatalog = Beast.catalog();
  } catch {
    beastCatalog = [];
  }

  const adminTf = getPlayerTransform(adminPlayer);
  return {
    adminId: adminPlayer.id,
    adminPosition: adminTf ? { x: adminTf.x, y: adminTf.y, z: adminTf.z } : null,
    adminYaw: adminTf ? adminTf.yaw : 0,
    players: allPlayers,
    target: buildTargetDetails(target),
    rpCatalog: economy.getCatalog(),
    nativeCatalogTotal: getNativeCatalog().length,
    beastCatalog,
    npcPresets: NPC_PRESETS,
    spellPresets: SPELL_PRESETS,
    activeBeasts: beasts,
    activeNpcs: npcs,
    warps: adminState.warps,
    world: {
      weather: World.weather,
      weatherOptions: WEATHER_NAMES,
      housePoints: HousePoints.all(),
    },
  };
}

/**
 * @param {Player} player
 * @param {number|null} [targetId]
 */
function sendSnapshot(player, targetId = null) {
  if (!core.isAdmin(player)) return;
  const target = targetId !== null ? findConnectedPlayer(targetId) : player;
  if (target) {
    target.emit("hcrp-admin:requestSpellState", "{}");
  }
  player.emit("hcrp-admin:snapshot", JSON.stringify(buildSnapshot(player, targetId)));
}

/**
 * @param {Player} player
 */
function openAdminPanel(player) {
  if (!core.isAdmin(player)) {
    reply(player, "Voce nao tem permissao de administrador.", COLOR_ERROR);
    return;
  }

  player.emit("hcrp-admin:requestSpellState", "{}");
  player.emit("hcrp-admin:open", JSON.stringify(buildSnapshot(player, player.id)));
}

// ---------------------------------------------------------------------------
// Handlers das acoes do painel
// ---------------------------------------------------------------------------

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleCatalogSearch(admin, data) {
  const query = String(data.query || "").trim().toLowerCase();
  const kind = String(data.kind || "all").toLowerCase();
  const catalog = getNativeCatalog();

  const matches = [];
  let inventoryableTotal = 0;
  for (const item of catalog) {
    // So faz sentido dar ao jogador o que o inventario aceita.
    if (!item.inventoryable) continue;
    inventoryableTotal += 1;
    if (kind !== "all" && item.kind !== kind) continue;

    const info = describeNativeItem(item.itemId, item.itemType, item.kind);
    if (query) {
      const hay = `${item.itemId} ${item.itemType} ${item.holder} ${info.displayName} ${info.kindLabel}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }
    matches.push({
      itemId: item.itemId,
      itemType: item.itemType,
      holder: item.holder,
      kind: item.kind,
      maxStack: item.maxStack,
      consumable: item.consumable,
      usableFromInventory: item.usableFromInventory,
      displayName: info.displayName,
      kindLabel: info.kindLabel,
    });
    if (matches.length >= 80) break;
  }

  admin.emit(
    "hcrp-admin:catalogResults",
    JSON.stringify({ query, kind, totalCatalog: inventoryableTotal, items: matches })
  );
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleMoneyAction(admin, data) {
  const target = findConnectedPlayer(data.targetId);
  if (!target) return sendFeedback(admin, false, "Jogador alvo desconectado.");

  const amount = Math.trunc(Number(data.amount));
  const op = String(data.op || "");

  if (op === "give") {
    if (!Number.isFinite(amount) || amount <= 0) return sendFeedback(admin, false, "Valor invalido.");
    const total = core.addGalleons(target, amount);
    sendFeedback(admin, true, `Adicionado +${amount} galeao(oes) para ${target.nickname} (Saldo: ${total}).`);
  } else if (op === "remove") {
    if (!Number.isFinite(amount) || amount <= 0) return sendFeedback(admin, false, "Valor invalido.");
    const total = core.addGalleons(target, -amount);
    sendFeedback(admin, true, `Removido ${amount} galeao(oes) de ${target.nickname} (Saldo: ${total}).`);
  } else if (op === "set") {
    if (!Number.isFinite(amount) || amount < 0) return sendFeedback(admin, false, "Valor invalido.");
    const current = core.getPublicProfile(target).galleons;
    const total = core.addGalleons(target, amount - current);
    sendFeedback(admin, true, `Saldo de ${target.nickname} definido para ${total} galeao(oes).`);
  } else {
    return sendFeedback(admin, false, "Operacao financeira invalida.");
  }

  sendSnapshot(admin, target.id);
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleRpItemAction(admin, data) {
  const target = findConnectedPlayer(data.targetId);
  if (!target) return sendFeedback(admin, false, "Jogador alvo desconectado.");

  const op = String(data.op || "");
  const itemId = String(data.itemId || "").trim();
  const quantity = Math.max(1, Math.min(999, Math.trunc(Number(data.quantity) || 1)));

  if (op === "clearAll") {
    const itemsMap = core.getPublicProfile(target).items || {};
    let removed = 0;
    for (const [id, qty] of Object.entries(itemsMap)) {
      if (core.removeItem(target, id, Number(qty) || 1)) removed += 1;
    }
    sendFeedback(admin, true, `Removidos ${removed} tipo(s) de itens RP de ${target.nickname}.`);
    sendSnapshot(admin, target.id);
    return;
  }

  if (!itemId) return sendFeedback(admin, false, "Informe o ID do item RP.");

  if (op === "give") {
    const nextQty = core.addItem(target, itemId, quantity);
    sendFeedback(admin, true, `Entregue ${quantity}x ${itemId} para ${target.nickname} (Total: ${nextQty}).`);
  } else if (op === "remove") {
    const ok = core.removeItem(target, itemId, quantity);
    if (!ok) return sendFeedback(admin, false, `${target.nickname} nao possui ${quantity}x ${itemId}.`);
    sendFeedback(admin, true, `Removido ${quantity}x ${itemId} de ${target.nickname}.`);
  } else {
    return sendFeedback(admin, false, "Operacao de item RP invalida.");
  }

  sendSnapshot(admin, target.id);
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleNativeItemAction(admin, data) {
  const target = findConnectedPlayer(data.targetId);
  if (!target) return sendFeedback(admin, false, "Jogador alvo desconectado.");

  const op = String(data.op || "");

  if (op === "clear") {
    target.inventory.clear((err) => {
      if (!admin.connected) return;
      if (err) {
        sendFeedback(admin, false, `Falha ao limpar inventario nativo: ${err.message}`);
      } else {
        sendFeedback(admin, true, `Inventario nativo de ${target.nickname} limpo.`);
      }
      sendSnapshot(admin, target.id);
    });
    return;
  }

  const itemId = String(data.itemId || "").trim();
  if (!itemId) return sendFeedback(admin, false, "Item nativo nao informado.");

  if (op === "give") {
    const count = Math.max(1, Math.min(999, Math.trunc(Number(data.count) || 1)));
    /** @type {import("@hogwartsmp/types/shared").InventoryOptions} */
    const opts = {};
    if (data.identified) opts.identified = true;
    if (data.equipped) {
      opts.identified = true;
      opts.equipped = true;
    }

    target.inventory.give(itemId, count, opts, (err, res) => {
      if (!admin.connected) return;
      if (err) {
        sendFeedback(admin, false, `Erro ao dar ${itemId}: ${err.message}`);
      } else {
        sendFeedback(
          admin,
          true,
          `Spawnado ${count}x ${res?.item?.itemId || itemId} no inventario de ${target.nickname}.`
        );
      }
      sendSnapshot(admin, target.id);
    });
    return;
  }

  if (op === "remove") {
    const count = Math.max(1, Math.min(99999, Math.trunc(Number(data.count) || 1)));
    /** @type {import("@hogwartsmp/types/shared").InventoryOptions} */
    const opts = {};
    if (typeof data.variation === "string" && data.variation) opts.variation = data.variation;
    if (typeof data.unique === "boolean") opts.unique = data.unique;

    target.inventory.remove(itemId, count, opts, (err) => {
      if (!admin.connected) return;
      if (err) {
        sendFeedback(admin, false, `Erro ao remover ${itemId}: ${err.message}`);
      } else {
        sendFeedback(admin, true, `Removido ${count}x ${itemId} de ${target.nickname}.`);
      }
      sendSnapshot(admin, target.id);
    });
    return;
  }

  if (op === "equip") {
    target.gear.equip(itemId, { variation: typeof data.variation === "string" ? data.variation : undefined }, (err) => {
      if (!admin.connected) return;
      if (err) {
        sendFeedback(admin, false, `Erro ao equipar ${itemId}: ${err.message}`);
      } else {
        sendFeedback(admin, true, `${target.nickname} equipou ${itemId}.`);
      }
      sendSnapshot(admin, target.id);
    });
    return;
  }

  sendFeedback(admin, false, "Operacao de inventario nativo invalida.");
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleSpawnCreature(admin, data) {
  const kind = String(data.kind || "beast");
  const distanceCm = Number(data.distanceCm) || 350;
  const pos = positionInFront(admin, distanceCm);
  if (!pos) return sendFeedback(admin, false, "Aguarde seu personagem carregar o mundo.");

  if (kind === "beast") {
    const species = String(data.species || "").trim();
    if (!species) return sendFeedback(admin, false, "Escolha uma especie de fera.");

    /** @type {import("@hogwartsmp/types/shared").BeastSpawnOptions} */
    const opts = {
      x: pos.x,
      y: pos.y,
      z: pos.z,
      yaw: pos.yaw,
      preferredOwnerId: admin.id,
    };
    const scale = Number(data.scale);
    if (Number.isFinite(scale) && scale > 0 && scale <= 10) opts.scale = scale;
    if (typeof data.color === "string" && data.color.trim()) opts.color = data.color.trim();
    if (typeof data.name === "string" && data.name.trim()) opts.name = data.name.trim().slice(0, 64);

    try {
      const beast = Beast.create(
        /** @type {import("@hogwartsmp/types/shared").BeastSpecies} */ (species),
        opts
      );
      beast.capturable = Boolean(data.capturable);
      sendFeedback(admin, true, `Fera spawnada: ${beast.species} (#${beast.id}).`);
      sendSnapshot(admin, admin.id);
    } catch (error) {
      sendFeedback(admin, false, `Falha ao spawnar fera: ${error.message || error}`);
    }
    return;
  }

  if (kind === "npc") {
    const enemyId = String(data.enemyId || "").trim();
    if (!enemyId) return sendFeedback(admin, false, "Informe o ID do inimigo/criatura.");
    const disposition = data.disposition === "friendly" ? "friendly" : "hostile";

    try {
      const npc = NPC.create(enemyId, {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        yaw: pos.yaw,
        disposition,
        preferredOwnerId: admin.id,
      });

      if (!npc) return sendFeedback(admin, false, `Nao foi possivel spawnar ${enemyId}.`);

      const scale = Number(data.scale);
      if (Number.isFinite(scale) && scale > 0 && scale <= 10 && scale !== 1) {
        npc.setScale(scale);
      }

      const maxHp = Number(data.maxHealth);
      if (Number.isFinite(maxHp) && maxHp > 0) {
        npc.setMaxHealth(maxHp);
      }

      if (data.followAdmin && disposition === "friendly") {
        npc.setLeader(admin);
        npc.follow(admin, { gait: "jog" });
      }

      sendFeedback(admin, true, `Criatura/NPC spawnado: ${enemyId} (#${npc.id}, ${disposition}).`);
      sendSnapshot(admin, admin.id);
    } catch (error) {
      sendFeedback(admin, false, `Falha ao spawnar NPC: ${error.message || error}`);
    }
  }
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleManageEntity(admin, data) {
  const kind = String(data.kind || "");
  const op = String(data.op || "");

  if (op === "clearAll") {
    let removed = 0;
    if (kind === "beast" || kind === "all") {
      for (const b of BeastManager.getAll()) {
        b.destroy();
        removed += 1;
      }
    }
    if (kind === "npc" || kind === "all") {
      for (const n of NPCManager.getAll()) {
        n.destroy();
        removed += 1;
      }
    }
    sendFeedback(admin, true, `${removed} entidade(s) removida(s) do mundo.`);
    sendSnapshot(admin, admin.id);
    return;
  }

  const entityId = Number(data.entityId);
  if (!Number.isInteger(entityId)) return sendFeedback(admin, false, "ID de entidade invalido.");

  if (kind === "beast") {
    const beast = BeastManager.getAll().find((b) => b.id === entityId);
    if (!beast) return sendFeedback(admin, false, "Fera nao encontrada.");

    if (op === "destroy") beast.destroy();
    else if (op === "kill") beast.kill();
    else if (op === "revive") beast.revive();
    else if (op === "tp") {
      admin.teleport(beast.position.x, beast.position.y, beast.position.z + 100, { snapToGround: true });
    }
    sendFeedback(admin, true, `Acao '${op}' aplicada na fera #${entityId}.`);
    sendSnapshot(admin, admin.id);
    return;
  }

  if (kind === "npc") {
    const npc = NPCManager.getAll().find((n) => n.id === entityId);
    if (!npc) return sendFeedback(admin, false, "NPC nao encontrado.");

    if (op === "destroy") npc.destroy();
    else if (op === "kill") npc.kill();
    else if (op === "tp") {
      admin.teleport(npc.position.x, npc.position.y, npc.position.z + 100, { snapToGround: true });
    }
    sendFeedback(admin, true, `Acao '${op}' aplicada no NPC #${entityId}.`);
    sendSnapshot(admin, admin.id);
  }
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleWandAction(admin, data) {
  const target = findConnectedPlayer(data.targetId);
  if (!target) return sendFeedback(admin, false, "Jogador alvo desconectado.");

  const op = String(data.op || "");

  if (op === "setStyle") {
    const style = String(data.style || "").trim();
    if (!style) return sendFeedback(admin, false, "Escolha um estilo de varinha.");
    target.wand.setStyle(style, (err, res) => {
      if (!admin.connected) return;
      if (err) sendFeedback(admin, false, `Erro ao trocar varinha: ${err.message}`);
      else sendFeedback(admin, true, `Varinha de ${target.nickname} alterada para ${res.style}.`);
      sendSnapshot(admin, target.id);
    });
    return;
  }

  if (op === "equip") {
    target.wand.equip((err) => {
      if (!admin.connected) return;
      if (err) sendFeedback(admin, false, `Nao foi possivel sacar: ${err.message}`);
      else sendFeedback(admin, true, `${target.nickname} sacou a varinha.`);
      sendSnapshot(admin, target.id);
    });
    return;
  }

  if (op === "unequip") {
    target.wand.unequip((err) => {
      if (!admin.connected) return;
      if (err) sendFeedback(admin, false, `Nao foi possivel guardar: ${err.message}`);
      else sendFeedback(admin, true, `${target.nickname} guardou a varinha.`);
      sendSnapshot(admin, target.id);
    });
    return;
  }

  if (op === "setGlow") {
    const c = data.color;
    if (!c || typeof c !== "object") return sendFeedback(admin, false, "Cor invalida.");
    target.setWandGlow({
      r: Math.max(0, Math.min(1, Number(c.r) || 0)),
      g: Math.max(0, Math.min(1, Number(c.g) || 0)),
      b: Math.max(0, Math.min(1, Number(c.b) || 0)),
    });
    sendFeedback(admin, true, `Brilho da varinha de ${target.nickname} atualizado.`);
    return;
  }

  if (op === "clearGlow") {
    target.setWandGlow(null);
    sendFeedback(admin, true, `Brilho da varinha de ${target.nickname} restaurado ao padrao.`);
  }
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleSpellAction(admin, data) {
  const target = findConnectedPlayer(data.targetId);
  if (!target) return sendFeedback(admin, false, "Jogador alvo desconectado.");

  const accountKey = target.accountId || `net_${target.id}`;
  const current = adminState.playerSpells[accountKey] || {
    lockIds: [],
    relockIds: [],
    bonusLoadouts: DEFAULT_BONUS_LOADOUTS,
  };

  const lockSet = new Set(current.lockIds);
  const relockSet = new Set(current.relockIds);
  const op = String(data.op || "");

  if (op === "unlock") {
    const lockId = String(data.lockId || "").trim();
    if (!lockId) return sendFeedback(admin, false, "Informe o LockID da magia.");
    lockSet.add(lockId);
    relockSet.delete(lockId);
    adminState.playerSpells[accountKey] = {
      lockIds: Array.from(lockSet),
      relockIds: Array.from(relockSet),
      bonusLoadouts: current.bonusLoadouts,
    };
    saveState();
    syncSavedSpellsToPlayer(target);
    sendFeedback(admin, true, `Magia ${lockId} liberada para ${target.nickname}.`);
    sendSnapshot(admin, target.id);
    return;
  }

  if (op === "lock") {
    const lockId = String(data.lockId || "").trim();
    if (!lockId) return sendFeedback(admin, false, "Informe o LockID da magia.");
    lockSet.delete(lockId);
    relockSet.add(lockId);
    adminState.playerSpells[accountKey] = {
      lockIds: Array.from(lockSet),
      relockIds: Array.from(relockSet),
      bonusLoadouts: current.bonusLoadouts,
    };
    saveState();
    syncSavedSpellsToPlayer(target);
    sendFeedback(admin, true, `Magia ${lockId} bloqueada/removida de ${target.nickname}.`);
    sendSnapshot(admin, target.id);
    return;
  }

  if (op === "unlockAll") {
    const allLocks = SPELL_PRESETS.map((s) => s.lockId);
    adminState.playerSpells[accountKey] = {
      lockIds: allLocks,
      relockIds: [],
      bonusLoadouts: 3,
    };
    saveState();
    syncSavedSpellsToPlayer(target);
    sendFeedback(admin, true, `Todas as magias e 4 conjuntos liberados para ${target.nickname}.`);
    sendSnapshot(admin, target.id);
    return;
  }

  if (op === "lockAll") {
    const allLocks = SPELL_PRESETS.map((s) => s.lockId);
    adminState.playerSpells[accountKey] = {
      lockIds: [],
      relockIds: allLocks,
      // Bloquear as magias nao tira os conjuntos F1-F4.
      bonusLoadouts: current.bonusLoadouts,
    };
    saveState();
    syncSavedSpellsToPlayer(target);
    sendFeedback(admin, true, `Todas as magias bloqueadas para ${target.nickname}.`);
    sendSnapshot(admin, target.id);
    return;
  }

  if (op === "setBonusLoadouts") {
    const bonus = Math.max(0, Math.min(3, Math.trunc(Number(data.bonusLoadouts) || 0)));
    adminState.playerSpells[accountKey] = {
      lockIds: Array.from(lockSet),
      relockIds: Array.from(relockSet),
      bonusLoadouts: bonus,
    };
    saveState();
    syncSavedSpellsToPlayer(target);
    sendFeedback(admin, true, `Conjuntos de magias de ${target.nickname}: ${1 + bonus} liberado(s).`);
    sendSnapshot(admin, target.id);
    return;
  }

  if (op === "activateLoadout") {
    const loadoutIndex = Math.trunc(Number(data.loadoutIndex) || 0);
    if (loadoutIndex < 0 || loadoutIndex > 3) {
      return sendFeedback(admin, false, "Conjunto deve estar entre 1 e 4.");
    }

    // O conjunto precisa estar liberado (setPolicy) antes de ser ativado.
    const neededBonus = Math.max(current.bonusLoadouts || 0, loadoutIndex);
    if (neededBonus !== (current.bonusLoadouts || 0)) {
      adminState.playerSpells[accountKey] = {
        lockIds: Array.from(lockSet),
        relockIds: Array.from(relockSet),
        bonusLoadouts: neededBonus,
      };
      saveState();
      syncSavedSpellsToPlayer(target);
    }

    target.emit("hcrp-admin:activateLoadout", JSON.stringify({ loadoutIndex }));
    sendFeedback(admin, true, `Conjunto ${loadoutIndex + 1} ativado para ${target.nickname}.`);
    setTimeout(() => {
      if (admin.connected) sendSnapshot(admin, target.id);
    }, 250);
    return;
  }

  if (op === "setSlot") {
    const slot = Math.trunc(Number(data.slot));
    const loadoutIndex = Math.trunc(Number(data.loadoutIndex) || 0);
    const spellName = data.spellName === null || data.spellName === "" ? null : String(data.spellName).trim();

    if (slot < 0 || slot > 3 || loadoutIndex < 0 || loadoutIndex > 3) {
      return sendFeedback(admin, false, "Slot ou conjunto deve estar entre 0 e 3.");
    }

    // Garante que o conjunto esteja liberado antes de o jogador trocar para ele.
    const neededBonus = Math.max(current.bonusLoadouts || 0, loadoutIndex);
    let policyChanged = neededBonus !== (current.bonusLoadouts || 0);

    if (spellName) {
      const preset = SPELL_PRESETS.find((s) => s.name.toLowerCase() === spellName.toLowerCase());
      if (preset && !lockSet.has(preset.lockId)) {
        lockSet.add(preset.lockId);
        relockSet.delete(preset.lockId);
        policyChanged = true;
      }
    }

    if (policyChanged) {
      adminState.playerSpells[accountKey] = {
        lockIds: Array.from(lockSet),
        relockIds: Array.from(relockSet),
        bonusLoadouts: neededBonus,
      };
      saveState();
      syncSavedSpellsToPlayer(target);
    }

    // activate:true faz o cliente trocar para o conjunto logo depois de equipar.
    target.emit(
      "hcrp-admin:setSpellSlot",
      JSON.stringify({ slot, loadoutIndex, spellName, activate: true })
    );
    sendFeedback(
      admin,
      true,
      spellName
        ? `${spellName} equipado no Conjunto ${loadoutIndex + 1}, Slot ${slot + 1} de ${target.nickname}. Conjunto ativado.`
        : `Slot ${slot + 1} do Conjunto ${loadoutIndex + 1} de ${target.nickname} limpo.`
    );
    setTimeout(() => {
      if (admin.connected) sendSnapshot(admin, target.id);
    }, 250);
  }
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleTeleportAction(admin, data) {
  const op = String(data.op || "");
  const target = findConnectedPlayer(data.targetId);

  if (op === "toPlayer") {
    if (!target) return sendFeedback(admin, false, "Jogador alvo desconectado.");
    const dest = getPlayerTransform(target);
    const orig = getPlayerTransform(admin);
    if (!dest || !orig) return sendFeedback(admin, false, "Posicao indisponivel no momento.");
    if (orig.areaId !== dest.areaId) {
      return sendFeedback(admin, false, "Jogadores em mapas diferentes; use Floo flame.");
    }
    admin.teleport(dest.x, dest.y, dest.z, { yaw: dest.yaw, snapToGround: true });
    sendFeedback(admin, true, `Teleportado para ${target.nickname}.`);
    return;
  }

  if (op === "bringPlayer") {
    if (!target) return sendFeedback(admin, false, "Jogador alvo desconectado.");
    const dest = positionInFront(admin, 200);
    if (!dest) return sendFeedback(admin, false, "Sua posicao ainda nao carregou.");
    const orig = target.location();
    const adminLoc = admin.location();
    if (orig && adminLoc && orig.areaId !== adminLoc.areaId) {
      return sendFeedback(admin, false, "Voces estao em mapas diferentes.");
    }
    target.teleport(dest.x, dest.y, dest.z, { yaw: dest.yaw, snapToGround: true });
    sendFeedback(admin, true, `${target.nickname} foi trazido ate voce.`);
    return;
  }

  if (op === "coords") {
    const mover = target || admin;
    const x = Number(data.x);
    const y = Number(data.y);
    const z = Number(data.z);
    const yaw = Number.isFinite(Number(data.yaw)) ? Number(data.yaw) : undefined;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return sendFeedback(admin, false, "Coordenadas X, Y e Z invalidas.");
    }
    mover.teleport(x, y, z, { yaw, snapToGround: true });
    sendFeedback(admin, true, `${mover.nickname} teleportado para (${Math.round(x)}, ${Math.round(y)}, ${Math.round(z)}).`);
    return;
  }

  if (op === "warp") {
    const warp = adminState.warps.find((w) => w.id === String(data.warpId || ""));
    if (!warp) return sendFeedback(admin, false, "Local salvo nao encontrado.");
    const mover = target || admin;
    mover.teleport(warp.x, warp.y, warp.z, { yaw: warp.yaw, snapToGround: true });
    sendFeedback(admin, true, `${mover.nickname} teleportado para '${warp.name}'.`);
    return;
  }

  if (op === "saveWarp") {
    const name = String(data.name || "").trim().slice(0, 48);
    if (!name) return sendFeedback(admin, false, "Digite um nome para o local.");
    const tf = getPlayerTransform(admin);
    if (!tf) return sendFeedback(admin, false, "Posicao atual indisponivel.");

    const warp = {
      id: `warp_${Date.now()}`,
      name,
      x: Math.round(tf.x),
      y: Math.round(tf.y),
      z: Math.round(tf.z),
      yaw: Math.round(tf.yaw),
      areaId: tf.areaId || "Overland",
    };
    adminState.warps.push(warp);
    saveState();
    sendFeedback(admin, true, `Local '${name}' salvo nas coordenadas atuais.`);
    sendSnapshot(admin, target ? target.id : admin.id);
    return;
  }

  if (op === "deleteWarp") {
    const warpId = String(data.warpId || "");
    const before = adminState.warps.length;
    adminState.warps = adminState.warps.filter((w) => w.id !== warpId);
    if (adminState.warps.length === before) {
      return sendFeedback(admin, false, "Local nao encontrado.");
    }
    saveState();
    sendFeedback(admin, true, "Local salvo removido.");
    sendSnapshot(admin, target ? target.id : admin.id);
  }
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handlePlayerMod(admin, data) {
  const target = findConnectedPlayer(data.targetId);
  if (!target) return sendFeedback(admin, false, "Jogador alvo desconectado.");

  const op = String(data.op || "");

  if (op === "heal") {
    if (target.isDead()) target.revive({ health: "max" });
    else target.setHealth("max");
    sendFeedback(admin, true, `Vida de ${target.nickname} restaurada.`);
  } else if (op === "kill") {
    target.setHealth(0);
    sendFeedback(admin, true, `${target.nickname} foi abatido.`);
  } else if (op === "invuln") {
    const enabled = Boolean(data.value);
    target.setInvulnerable(enabled);
    sendFeedback(admin, true, `Invulnerabilidade de ${target.nickname}: ${enabled ? "LIGADA" : "DESLIGADA"}.`);
  } else if (op === "broomTier") {
    const tier = Math.max(0, Math.min(3, Math.trunc(Number(data.value) || 0)));
    target.setBroomUpgradeTier(tier);
    sendFeedback(admin, true, `Tier da vassoura de ${target.nickname}: ${tier}.`);
  } else if (op === "broomSpeed") {
    const mult = Math.max(0.25, Math.min(3, Number(data.value) || 1));
    target.setBroomSpeedMultiplier(mult);
    sendFeedback(admin, true, `Velocidade da vassoura de ${target.nickname}: ${mult}x.`);
  } else if (op === "gearMult") {
    const mult = Math.max(0, Math.min(1, Number(data.value) || 0));
    target.setGearStatMultiplier(mult);
    sendFeedback(admin, true, `Stats das roupas de ${target.nickname}: ${Math.round(mult * 100)}%.`);
  } else if (op === "gearTraits") {
    const on = Boolean(data.value);
    target.setGearTraits(on);
    sendFeedback(admin, true, `Traits de roupas de ${target.nickname}: ${on ? "ATIVOS" : "DESATIVADOS"}.`);
  } else if (op === "resetHouse") {
    // A casa so e definida pela cerimonia do Chapeu Seletor (hcrp-houses).
    // O admin pode apenas devolver o jogador ao estado "sem casa".
    if (!core.resetHouse(target)) {
      return sendFeedback(admin, false, `${target.nickname} ja esta sem casa.`);
    }
    Events.emit("hcrp-houses:houseReset", target);
    Chat.sendToPlayer(target, "Sua casa foi resetada pela administracao. Procure o Chapeu Seletor no Salao Principal.", {
      author: "Chapeu Seletor",
      color: 0xffd700ff,
    });
    console.log(`[${RESOURCE_NAME}] ${admin.nickname} resetou a casa de ${target.nickname}.`);
    sendFeedback(admin, true, `Casa de ${target.nickname} resetada. O jogador precisa refazer a cerimonia.`);
  } else {
    return sendFeedback(admin, false, "Modificacao desconhecida.");
  }

  sendSnapshot(admin, target.id);
}

/**
 * @param {Player} admin
 * @param {Record<string, any>} data
 */
function handleWorldAction(admin, data) {
  const op = String(data.op || "");

  if (op === "time") {
    const hour = Math.max(0, Math.min(23, Math.trunc(Number(data.hour) || 0)));
    const minute = Math.max(0, Math.min(59, Math.trunc(Number(data.minute) || 0)));
    World.setTime(hour, minute, 0);
    sendFeedback(admin, true, `Horario ajustado para ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}.`);
  } else if (op === "weather") {
    const weather = String(data.weather || "");
    if (!WEATHER_NAMES.includes(weather)) return sendFeedback(admin, false, "Clima invalido.");
    World.setWeather(weather);
    sendFeedback(admin, true, `Clima alterado para ${weather}.`);
  } else if (op === "housePoints") {
    const house = String(data.house || "");
    const delta = Math.trunc(Number(data.delta) || 0);
    if (!HOUSES.includes(/** @type {any} */ (house)) || delta === 0 || Math.abs(delta) > 1000) {
      return sendFeedback(admin, false, "Casa ou pontuacao invalida.");
    }
    const total = HousePoints.add(/** @type {any} */ (house), delta);
    sendFeedback(admin, true, `${house}: ${delta > 0 ? "+" : ""}${delta} ponto(s) (Total: ${total}).`);
  } else if (op === "announce") {
    const text = String(data.text || "").trim().slice(0, 240);
    if (!text) return sendFeedback(admin, false, "Digite uma mensagem para anunciar.");
    Chat.sendToAll(text, { author: "Anuncio", color: COLOR_ANNOUNCE });
    sendFeedback(admin, true, "Anuncio enviado para todos.");
  } else {
    return sendFeedback(admin, false, "Acao de mundo invalida.");
  }

  sendSnapshot(admin, admin.id);
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  loadState();
  for (const player of PlayerManager.getAll()) {
    syncSavedSpellsToPlayer(player);
  }
  console.log(`[${RESOURCE_NAME}] painel admin pronto. Use /admin ou F5 no jogo.`);
});

Events.on("loadingFinished", (player) => {
  syncSavedSpellsToPlayer(player);
});

// Comprou (ou perdeu) a varinha: libera ou bloqueia os feiticos na hora.
Events.on("hcrp-core:wandChanged", (/** @type {any} */ who) => {
  const player = /** @type {Player} */ (who);
  if (player && player.connected) syncSavedSpellsToPlayer(player);
});

// Personagem novo: a conta comeca do zero, sem magias liberadas.
Events.on("hcrp-core:characterCreated", (/** @type {any} */ who) => {
  const player = /** @type {Player} */ (who);
  if (!player || !player.accountId) return;
  if (adminState.playerSpells[player.accountId]) {
    delete adminState.playerSpells[player.accountId];
    saveState();
    console.log(`[${RESOURCE_NAME}] ${player.nickname}: personagem novo, magias liberadas apagadas.`);
  }
  syncSavedSpellsToPlayer(player);
});

Events.on("playerDisconnected", (player) => {
  clientSpellStates.delete(player.id);
});

Events.on("chatCommand", (player, _message, command) => {
  if (core.isDeathLocked && core.isDeathLocked(player)) return;
  if (command.toLowerCase() !== "admin") return;
  openAdminPanel(player);
});

Events.onClient("hcrp-admin:requestOpen", (player) => {
  if (core.isDeathLocked && core.isDeathLocked(player)) return;
  openAdminPanel(player);
});

Events.onClient("hcrp-admin:reportSpellState", (player, payload) => {
  if (!payload || typeof payload !== "object") return;
  const data = /** @type {any} */ (payload);
  clientSpellStates.set(player.id, {
    currentLoadout: typeof data.currentLoadout === "number" ? data.currentLoadout : null,
    loadouts: Array.isArray(data.loadouts) ? data.loadouts : [],
  });
});

Events.onClient("hcrp-admin:action", (player, payload) => {
  if (core.isDeathLocked && core.isDeathLocked(player)) return;
  if (!core.isAdmin(player)) {
    sendFeedback(player, false, "Acesso negado: voce nao e administrador.");
    return;
  }

  if (!payload || typeof payload !== "object") {
    sendFeedback(player, false, "Pedido invalido.");
    return;
  }

  const data = /** @type {Record<string, any>} */ (payload);
  const action = String(data.action || "");

  try {
    if (action === "getSnapshot") {
      const targetId = typeof data.targetId === "number" ? data.targetId : null;
      sendSnapshot(player, targetId);
    } else if (action === "catalogSearch") {
      handleCatalogSearch(player, data);
    } else if (action === "money") {
      handleMoneyAction(player, data);
    } else if (action === "rpItem") {
      handleRpItemAction(player, data);
    } else if (action === "nativeItem") {
      handleNativeItemAction(player, data);
    } else if (action === "spawnCreature") {
      handleSpawnCreature(player, data);
    } else if (action === "manageEntity") {
      handleManageEntity(player, data);
    } else if (action === "wand") {
      handleWandAction(player, data);
    } else if (action === "spell") {
      handleSpellAction(player, data);
    } else if (action === "teleport") {
      handleTeleportAction(player, data);
    } else if (action === "playerMod") {
      handlePlayerMod(player, data);
    } else if (action === "world") {
      handleWorldAction(player, data);
    } else {
      sendFeedback(player, false, `Acao desconhecida: ${action}`);
    }
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Erro na acao '${action}':`, error);
    sendFeedback(player, false, `Erro interno: ${error.message || error}`);
  }
});

// Catalogo de magias para outros resources (ex.: aba Magias do hcrp-escmenu).
// Nome legivel dos itens nativos (usado pelo inventario do hcrp-escmenu).
Exports.register("nativeItems", {
  /** @param {string} itemId */
  humanize: (itemId) => humanizeItemId(itemId) || String(itemId || ""),
});

Exports.register("spells", {
  /** @returns {Array<{ name: string, lockId: string, category: string, label: string }>} */
  getPresets: () => SPELL_PRESETS.map((preset) => ({ ...preset })),
  /**
   * Libera uma magia para o jogador (mesmo registro do "unlock" do painel admin).
   * Usado pela Academia quando o aluno conclui a licao da aula.
   * @param {Player} player
   * @param {string} lockId
   * @returns {boolean}
   */
  grant: (player, lockId) => {
    const id = String(lockId || "").trim();
    if (!player || !player.accountId || !id) return false;
    const current = adminState.playerSpells[player.accountId] || {
      lockIds: [],
      relockIds: [],
      bonusLoadouts: DEFAULT_BONUS_LOADOUTS,
    };
    const lockSet = new Set(current.lockIds);
    const relockSet = new Set(current.relockIds);
    lockSet.add(id);
    relockSet.delete(id);
    adminState.playerSpells[player.accountId] = {
      lockIds: Array.from(lockSet),
      relockIds: Array.from(relockSet),
      bonusLoadouts: current.bonusLoadouts,
    };
    saveState();
    syncSavedSpellsToPlayer(player);
    return true;
  },
});
