/**
 * hcrp-economy
 * ------------------------------------------------------------------
 * Galeoes, loja, inventario e itens de roleplay.
 *
 * Regras:
 *   - o catalogo e do servidor (catalog.json); o cliente nunca define preco;
 *   - saldo e itens ficam no perfil do hcrp-core (JSON, com backup);
 *   - compras, pagamentos e entregas sao validados aqui;
 *   - a Web View so desenha e pede; toda decisao e do servidor.
 *
 * Vendedores:
 *   - vendors.json define os NPCs e a loja de cada um;
 *   - a posicao e capturada do vendedor nativo e salva em
 *     data/hcrp-economy/vendor-positions.json (fora de resources/);
 *   - o vendedor nativo e excluido no cliente e o nosso Character ocupa o
 *     lugar, com a loja do catalogo filtrada pela loja dele.
 *
 * Itens de roleplay nao entram no inventario nativo do jogo. Pocoes,
 * comidas e bebidas ficam no perfil do hcrp-core; varinhas e vassouras sao
 * servicos aplicados na hora.
 */

const fs = require("fs");
const path = require("path");

const RESOURCE_NAME = "hcrp-economy";
const SERVER_ROOT = process.cwd();
const CATALOG_FILE = path.join(SERVER_ROOT, "resources", RESOURCE_NAME, "catalog.json");
const VENDORS_FILE = path.join(SERVER_ROOT, "resources", RESOURCE_NAME, "vendors.json");
const DATA_DIR = path.join(SERVER_ROOT, "data", RESOURCE_NAME);
const VENDOR_POSITIONS_FILE = path.join(DATA_DIR, "vendor-positions.json");
/** Itens que a loja de criaturas compra (precos por tipo de criatura). */
const CREATURE_ITEMS_FILE = path.join(SERVER_ROOT, "resources", RESOURCE_NAME, "creature-items.json");
/** Icones das roupas: ui/icons/gear/<slot>_<nnn>[_<casa>].webp (os mesmos do hcrp-escmenu). */
const GEAR_ICON_DIR = path.join(SERVER_ROOT, "resources", RESOURCE_NAME, "ui", "icons", "gear");
const VENDOR_KEY_PREFIX = "hcrp-vendor:";

const COLOR_INFO = 0xf4ead6ff;
const COLOR_ERROR = 0xff9b9bff;
const COLOR_GOLD = 0xd4af37ff;
const COLOR_TRADE = 0x89c5c2ff;

const MAX_STACK = 99;
const MAX_TRANSFER = 1000000;
const VENDOR_INTERACT_RANGE = 500;
/** Altura do nome sobre o ponto da loja quando o vendedor e um NPC nativo. */
const NATIVE_HOST_LABEL_HEIGHT_CM = 195;
const MAX_COORDINATE = 100000000;

/** @type {any} */
const core = Imports.get("hcrp-core").store;

/**
 * @typedef {Object} CatalogItem
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {number} price
 * @property {string} category
 * @property {string[]} shops
 * @property {boolean} stackable
 * @property {boolean} consumable
 * @property {"heal"|"message"|"none"|"potion"|"wand"|"broom"|"mount"|"native"|"gear"} effect
 * @property {string} effectText
 * @property {string} potionEffect
 * @property {number} potionSeconds
 * @property {string} wandStyle
 * @property {number} broomTier
 * @property {"broom"|"flying"|""} mountKind Item de montaria: vassoura ou montaria voadora
 * @property {string} mountId Id nativo da montaria voadora (ex.: HippogriffMount)
 * @property {string} nativeIcon Icone do jogo (arquivo em hcrp-escmenu/ui/icons/native, sem .png)
 * @property {string} nativeItemId Item do jogo entregue na compra (effect "native")
 * @property {string} gearId Roupa do jogo vestida pelo inventario (effect "gear"), ex.: Outfit_002_Basic
 * @property {string} gearSlot Parte do corpo da roupa: Head, Face, Neck, Hand, Back ou Outfit
 * @property {string} gearIcon Visual da roupa (icons/gear/<gearIcon>.webp), ex.: outfit_002
 * @property {string} requires
 * @property {number} maxOwned
 * @property {number} weight
 * @property {string} rarity
 * @property {number} hungerRestore
 * @property {number} thirstRestore
 */

/**
 * @typedef {Object} VendorDefinition
 * @property {string} id
 * @property {string} characterId
 * @property {string} fallbackCharacterId
 * @property {string[]} nativeNames
 * @property {string} shop
 * @property {string} label
 * @property {string} shopName
 * @property {string} subtitle
 * @property {string} description
 * @property {string} prompt
 * @property {number} yaw
 * @property {string} areaId
 * @property {"character"|"native"} host "native": nao cria NPC proprio; a loja
 *   fica no NPC nativo que ja esta no lugar (so o nome e o prompt sao nossos).
 * @property {"shop"|"salon"|"sell"} kind "salon": o F abre o salao de beleza (hcrp-character)
 *   em vez da loja do catalogo. "sell": a loja COMPRA itens do jogador (creature-items.json).
 * @property {{ x: number, y: number, z: number, yaw: number } | null} position Posicao fixa
 *   do vendors.json (vence a capturada).
 * @property {{ x: number, y: number, z: number, radius: number } | null} anchor Ponto do
 *   cliente em frente ao balcao. Para NPC sem nome conhecido: o cliente captura o NPC
 *   nativo mais perto desse ponto e o nosso vendedor fica virado para ele.
 */

/**
 * @typedef {Object} VendorPosition
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} yaw
 * @property {string} areaId
 * @property {string} nativeName
 * @property {string} capturedAt
 */

/**
 * @typedef {Object} ShopContext
 * @property {string} vendorId
 * @property {string} shop
 * @property {string} label
 * @property {string} shopName
 * @property {string} subtitle
 * @property {string} description
 * @property {"buy"|"sell"} mode "sell": loja que compra itens do jogador.
 */

/**
 * Item que a loja de criaturas compra.
 * @typedef {Object} SellItem
 * @property {string} itemId Id do item do jogo (inventario nativo)
 * @property {string} name
 * @property {string} creature Aba da loja (criatura ou "Coleta")
 * @property {string} tier
 * @property {string} tierLabel
 * @property {number} price Galeoes por unidade
 * @property {string} icon Arquivo em ui/icons/native (sem .png)
 * @property {string} description
 */

/** @type {SellItem[]} */
let sellItems = [];
/** @type {Map<string, SellItem>} */
let sellItemMap = new Map();
/** Venda em andamento por jogador (uma por vez, contra duplicacao). @type {Map<number, number>} */
const pendingSales = new Map();
const SALE_TIMEOUT_MS = 10000;
const MAX_SELL_QUANTITY = 9999;

/** @type {CatalogItem[]} */
let items = [];
/** @type {Set<string>} */
let itemIds = new Set();

/** @type {VendorDefinition[]} */
let vendors = [];
/** @type {Map<string, VendorDefinition>} */
let vendorMap = new Map();
/** @type {Map<string, VendorPosition>} */
let vendorPositions = new Map();
/** NPC do vendedor, ou o nome flutuante quando a loja usa um NPC nativo. @type {Map<string, Character | TextLabel>} */
let vendorEntities = new Map();
/** Nomes flutuantes dos vendedores que usam um NPC nativo. @type {Map<string, TextLabel>} */
const vendorLabels = new Map();
/** @type {Map<number, ShopContext>} */
const openShops = new Map();
/** Quem esta no salao de beleza. @type {Map<number, { vendorId: string, at: number, saving: boolean, timer: any }>} */
const salonSessions = new Map();
/** Depois do "confirmar", espera o playerAppearanceChanged ate este tempo e entao le o visual direto. */
const SALON_SAVE_WAIT_MS = 3000;
const SALON_SESSION_MAX_MS = 30 * 60 * 1000;

let started = false;
const warnedVendorIds = new Set();

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/**
 * @param {unknown} value
 * @returns {string}
 */
function normalize(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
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
 * @param {unknown} value
 * @param {number} fallback
 * @returns {number}
 */
function finiteNumber(value, fallback = 0) {
  const number = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(number) ? number : fallback;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCoordinate(value) {
  const number = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(number) && Math.abs(number) <= MAX_COORDINATE;
}

/**
 * @param {Player} player
 * @param {string} text
 * @param {number} [color]
 */
function reply(player, text, color = COLOR_INFO) {
  Chat.sendToPlayer(player, text, { author: "Gringotes", color });
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function isAdmin(player) {
  return Boolean(core.isAdmin(player));
}

/**
 * @param {Player} player
 * @returns {number}
 */
function balanceOf(player) {
  return Number(core.ensureProfile(player).galleons) || 0;
}

/**
 * @param {Player} player
 * @param {string} itemId
 * @returns {number}
 */
function ownedOf(player, itemId) {
  const profile = core.ensureProfile(player);
  return Number(profile.items[itemId]) || 0;
}

/**
 * @param {string} itemId
 * @returns {CatalogItem | null}
 */
function itemById(itemId) {
  const id = normalize(itemId);
  if (!itemIds.has(id)) return null;
  return items.find((item) => item.id === id) || null;
}

/**
 * Aceita ID, nome exato ou comeco do nome (sem acentos).
 * @param {string} query
 * @returns {CatalogItem | null}
 */
function findItem(query) {
  const needle = normalize(query);
  if (!needle) return null;

  const byId = itemById(needle);
  if (byId) return byId;

  const exact = items.find((item) => normalize(item.name) === needle);
  if (exact) return exact;

  return (
    items.find((item) => normalize(item.name).startsWith(needle)) ||
    items.find((item) => normalize(item.name).includes(needle)) ||
    null
  );
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function cleanText(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, 180);
}

/**
 * @param {number} yaw
 * @returns {number}
 */
function normalizeYaw(yaw) {
  const number = finiteNumber(yaw, 0);
  const wrapped = ((number + 180) % 360 + 360) % 360 - 180;
  return Math.round(wrapped * 100) / 100;
}

/**
 * @param {Player} player
 * @returns {{ x: number, y: number, z: number, yaw: number, areaId: string } | null}
 */
function playerTransform(player) {
  const location = player.location();
  if (location) {
    return {
      x: location.x,
      y: location.y,
      z: location.z,
      yaw: location.yaw,
      areaId: location.areaId || "Overland",
    };
  }

  const position = player.position;
  if (!position) return null;
  const rotation = /** @type {any} */ (player.rotation);
  return {
    x: position.x,
    y: position.y,
    z: position.z,
    yaw: finiteNumber(rotation && rotation.z, 0),
    areaId: "Overland",
  };
}

/** @type {Map<string, boolean>} */
const gearIconCache = new Map();

/**
 * Nome do icone da roupa (sem .webp). Roupas com cor de casa usam a versao da
 * casa do jogador quando ela existe.
 * @param {CatalogItem} item
 * @param {unknown} house
 * @returns {string}
 */
function gearIconFile(item, house) {
  if (!item || !item.gearIcon) return "";
  const houseKey = typeof house === "string" ? house.toLowerCase().replace(/[^a-z]/g, "") : "";
  if (houseKey) {
    const name = `${item.gearIcon}_${houseKey}`;
    if (!gearIconCache.has(name)) {
      let exists = false;
      try {
        exists = fs.existsSync(path.join(GEAR_ICON_DIR, `${name}.webp`));
      } catch {
        exists = false;
      }
      gearIconCache.set(name, exists);
    }
    if (gearIconCache.get(name)) return name;
  }
  return item.gearIcon;
}

// ---------------------------------------------------------------------------
// Catalogo
// ---------------------------------------------------------------------------

function loadCatalog() {
  try {
    if (!fs.existsSync(CATALOG_FILE)) {
      console.error(`[${RESOURCE_NAME}] catalog.json nao encontrado em ${CATALOG_FILE}.`);
      items = [];
      itemIds = new Set();
      return;
    }

    const raw = JSON.parse(fs.readFileSync(CATALOG_FILE, "utf8"));
    const list = raw && Array.isArray(raw.items) ? raw.items : [];
    const nextItems = [];
    const nextIds = new Set();

    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;

      const id = String(entry.id || "").trim().toLowerCase();
      if (!/^[a-z0-9_]{1,64}$/.test(id) || nextIds.has(id)) {
        console.warn(`[${RESOURCE_NAME}] item ignorado: id invalido ou repetido (${id || "vazio"}).`);
        continue;
      }

      const name = cleanText(entry.name);
      if (!name) {
        console.warn(`[${RESOURCE_NAME}] item ${id} ignorado: nome vazio.`);
        continue;
      }

      const effect =
        entry.effect === "heal" ||
        entry.effect === "message" ||
        entry.effect === "potion" ||
        entry.effect === "wand" ||
        entry.effect === "broom" ||
        entry.effect === "mount" ||
        entry.effect === "native" ||
        entry.effect === "gear"
          ? entry.effect
          : "none";
      // effect "gear": uma roupa do jogo; usar o item no inventario veste ou tira.
      const gearMatch = /^(Head|Face|Neck|Hand|Back|Outfit)_(\d{3})_(Basic|Common|Rare|Epic|Legendary)$/.exec(
        String(entry.gearId || ""),
      );
      if (effect === "gear" && !gearMatch) {
        console.warn(`[${RESOURCE_NAME}] item ${id}: gearId invalido; a roupa nao podera ser vestida.`);
      }
      // effect "native": a compra entrega um item do proprio jogo (ex.: a vassoura BroomAeromancer).
      const nativeItemId = /^[A-Za-z0-9_]{1,64}$/.test(String(entry.nativeItemId || "")) ? String(entry.nativeItemId) : "";
      if (effect === "native" && !nativeItemId) {
        console.warn(`[${RESOURCE_NAME}] item ${id}: nativeItemId invalido; compra sera recusada.`);
      }

      const shops = Array.isArray(entry.shops)
        ? Array.from(
            new Set(
              entry.shops
                .map((shop) => String(shop || "").trim().toLowerCase())
                .filter((shop) => /^[a-z0-9_-]{1,32}$/.test(shop)),
            ),
          )
        : [];

      const requires = String(entry.requires || "").trim().toLowerCase();
      const potionEffect = cleanText(entry.potionEffect);
      const wandStyle = cleanText(entry.wandStyle);
      const broomTier = clampInt(entry.broomTier, 0, 3, 0);

      if (effect === "potion" && !potionEffect) {
        console.warn(`[${RESOURCE_NAME}] item ${id}: efeito de pocao vazio; compra sera recusada.`);
      }

      if (effect === "wand" && !wandStyle) {
        console.warn(`[${RESOURCE_NAME}] item ${id}: varinha sem wandStyle; compra sera recusada.`);
      }

      if (effect === "broom" && (broomTier < 1 || broomTier > 3)) {
        console.warn(`[${RESOURCE_NAME}] item ${id}: broomTier invalido; compra sera recusada.`);
      }

      const stackable =
        entry.stackable !== false &&
        effect !== "wand" &&
        effect !== "broom" &&
        effect !== "mount" &&
        effect !== "native" &&
        effect !== "gear";
      const mountKind = effect === "mount" && (entry.mountKind === "flying" || entry.mountKind === "broom") ? entry.mountKind : "";
      if (effect === "mount" && !mountKind) {
        console.warn(`[${RESOURCE_NAME}] item ${id}: mountKind invalido; o item nao podera ser usado.`);
      }
      nextItems.push({
        id,
        name,
        description: cleanText(entry.description),
        price: clampInt(entry.price, 1, 100000000, 1),
        category: cleanText(entry.category) || "Geral",
        shops,
        stackable,
        consumable: Boolean(entry.consumable) && effect !== "wand" && effect !== "broom",
        effect,
        effectText: cleanText(entry.effectText),
        potionEffect,
        potionSeconds: clampInt(entry.potionSeconds, 1, 3600, 30),
        wandStyle,
        broomTier,
        mountKind,
        mountId: cleanText(entry.mountId),
        // Icone nativo: hcrp-escmenu/ui/icons/native/<nativeIcon>.png
        nativeIcon: cleanText(entry.nativeIcon).toLowerCase().replace(/[^a-z0-9]/g, ""),
        nativeItemId,
        gearId: effect === "gear" && gearMatch ? gearMatch[0] : "",
        gearSlot: effect === "gear" && gearMatch ? gearMatch[1] : "",
        gearIcon: effect === "gear" && gearMatch ? `${gearMatch[1]}_${gearMatch[2]}`.toLowerCase() : "",
        requires,
        maxOwned: stackable ? MAX_STACK : 1,
        weight: Math.max(0, Math.min(1000, Number(entry.weight) || 0)),
        rarity: cleanText(entry.rarity).toLowerCase() || "comum",
        hungerRestore: clampInt(entry.hungerRestore, 0, 100, 0),
        thirstRestore: clampInt(entry.thirstRestore, 0, 100, 0),
      });
      nextIds.add(id);
    }

    items = nextItems;
    itemIds = nextIds;
    console.log(
      `[${RESOURCE_NAME}] catalogo carregado: ${items.length} item(ns), ${vendors.length} vendedor(es).`,
    );
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler catalog.json; a loja ficara vazia.`, error);
    items = [];
    itemIds = new Set();
  }
}

// ---------------------------------------------------------------------------
// Loja de criaturas: itens comprados e precos por tipo
// ---------------------------------------------------------------------------

function loadCreatureItems() {
  /** @type {SellItem[]} */
  const next = [];
  try {
    if (!fs.existsSync(CREATURE_ITEMS_FILE)) {
      console.warn(`[${RESOURCE_NAME}] creature-items.json nao encontrado; a loja de criaturas fica vazia.`);
    } else {
      const raw = JSON.parse(fs.readFileSync(CREATURE_ITEMS_FILE, "utf8"));
      const tiers = raw && typeof raw.tiers === "object" && raw.tiers ? raw.tiers : {};
      const list = raw && Array.isArray(raw.items) ? raw.items : [];
      const seen = new Set();
      for (const entry of list) {
        if (!entry || typeof entry !== "object") continue;
        const itemId = cleanText(entry.itemId);
        if (!/^[A-Za-z0-9_]{2,64}$/.test(itemId) || seen.has(itemId)) {
          console.warn(`[${RESOURCE_NAME}] creature-items.json: itemId invalido ou repetido (${itemId || "vazio"}).`);
          continue;
        }
        const tierKey = cleanText(entry.tier) || "normal";
        const tier = tiers[tierKey] && typeof tiers[tierKey] === "object" ? tiers[tierKey] : null;
        const price = tier ? Math.trunc(Number(tier.price)) : Number.NaN;
        if (!Number.isFinite(price) || price < 1 || price > 1000000) {
          console.warn(`[${RESOURCE_NAME}] creature-items.json: ${itemId} com tier "${tierKey}" sem preco valido; ignorado.`);
          continue;
        }
        try {
          if (!InventoryCatalog.get(itemId)) {
            console.warn(`[${RESOURCE_NAME}] creature-items.json: ${itemId} nao existe no catalogo do jogo (confira o id).`);
          }
        } catch {
          // Catalogo indisponivel: confia no arquivo.
        }
        seen.add(itemId);
        next.push({
          itemId,
          name: cleanText(entry.name) || itemId,
          // Aba da loja: "category" (ex.: Coleta) ou o nome da criatura.
          creature: cleanText(entry.category) || cleanText(entry.creature) || "Criaturas",
          tier: tierKey,
          tierLabel: cleanText(tier && tier.label) || tierKey,
          price,
          icon: (cleanText(entry.icon) || itemId).toLowerCase().replace(/[^a-z0-9]/g, ""),
          description: cleanText(entry.description),
        });
      }
    }
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler creature-items.json; a loja de criaturas fica vazia.`, error);
  }
  sellItems = next;
  sellItemMap = new Map(next.map((item) => [item.itemId, item]));
  console.log(`[${RESOURCE_NAME}] loja de criaturas e coleta: ${sellItems.length} item(ns) comprado(s).`);
}

// ---------------------------------------------------------------------------
// Vendedores: definicoes e posicoes
// ---------------------------------------------------------------------------

function loadVendors() {
  try {
    if (!fs.existsSync(VENDORS_FILE)) {
      console.warn(`[${RESOURCE_NAME}] vendors.json nao encontrado; nenhum vendedor sera criado.`);
      vendors = [];
      vendorMap = new Map();
      return;
    }

    const raw = JSON.parse(fs.readFileSync(VENDORS_FILE, "utf8"));
    const list = raw && Array.isArray(raw.vendors) ? raw.vendors : [];
    const nextVendors = [];
    const nextMap = new Map();

    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;

      const id = String(entry.id || "").trim().toLowerCase();
      if (!/^[a-z0-9_-]{1,48}$/.test(id) || nextMap.has(id)) {
        console.warn(`[${RESOURCE_NAME}] vendedor ignorado: id invalido ou repetido (${id || "vazio"}).`);
        continue;
      }

      const characterId = cleanText(entry.characterId);
      const fallbackCharacterId = cleanText(entry.fallbackCharacterId);
      const shop = String(entry.shop || "").trim().toLowerCase();
      const label = cleanText(entry.label);
      const shopName = cleanText(entry.shopName);
      /** @type {"character"|"native"} */
      const host = String(entry.host || "").trim().toLowerCase() === "native" ? "native" : "character";

      if ((!characterId && host !== "native") || !shop || !label || !shopName) {
        console.warn(`[${RESOURCE_NAME}] vendedor ${id} ignorado: faltam characterId, shop, label ou shopName.`);
        continue;
      }

      const nativeNames = Array.isArray(entry.nativeNames)
        ? Array.from(
            new Set(
              entry.nativeNames
                .map((name) => cleanText(name))
                .filter((name) => /^[A-Za-z0-9_]{2,64}$/.test(name)),
            ),
          )
        : [];

      const rawAnchor = entry.anchor && typeof entry.anchor === "object" ? entry.anchor : null;
      const anchor =
        rawAnchor && isCoordinate(rawAnchor.x) && isCoordinate(rawAnchor.y) && isCoordinate(rawAnchor.z)
          ? {
              x: rawAnchor.x,
              y: rawAnchor.y,
              z: rawAnchor.z,
              radius: clampInt(rawAnchor.radius, 50, 1000, 300),
            }
          : null;

      const rawPosition = entry.position && typeof entry.position === "object" ? entry.position : null;
      const position =
        rawPosition && isCoordinate(rawPosition.x) && isCoordinate(rawPosition.y) && isCoordinate(rawPosition.z)
          ? { x: rawPosition.x, y: rawPosition.y, z: rawPosition.z, yaw: normalizeYaw(rawPosition.yaw ?? entry.yaw) }
          : null;
      const rawKind = String(entry.kind || "").trim().toLowerCase();
      /** @type {"shop"|"salon"|"sell"} */
      const kind = rawKind === "salon" ? "salon" : rawKind === "sell" ? "sell" : "shop";

      if (nativeNames.length === 0 && !anchor && !position && characterId !== "auto") {
        console.warn(`[${RESOURCE_NAME}] vendedor ${id}: sem nativeNames em vendors.json.`);
      }

      nextVendors.push({
        id,
        characterId,
        fallbackCharacterId,
        nativeNames,
        shop,
        label,
        shopName,
        subtitle: cleanText(entry.subtitle),
        description: cleanText(entry.description),
        prompt: cleanText(entry.prompt) || `Abrir ${shopName}`,
        yaw: normalizeYaw(entry.yaw),
        areaId: cleanText(entry.areaId) || "Overland",
        host,
        kind,
        anchor,
        position,
      });
      nextMap.set(id, nextVendors[nextVendors.length - 1]);
    }

    vendors = nextVendors;
    vendorMap = nextMap;
    console.log(`[${RESOURCE_NAME}] vendedores carregados: ${vendors.length}.`);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler vendors.json.`, error);
    vendors = [];
    vendorMap = new Map();
  }
}

function loadVendorPositions() {
  const next = new Map();
  try {
    if (!fs.existsSync(VENDOR_POSITIONS_FILE)) {
      // Sem capturas ainda: valem so as posicoes fixas do vendors.json.
      applyFixedVendorPositions();
      return;
    }
    const raw = JSON.parse(fs.readFileSync(VENDOR_POSITIONS_FILE, "utf8"));
    const source =
      raw && typeof raw === "object" && raw.positions && typeof raw.positions === "object"
        ? raw.positions
        : raw && typeof raw === "object"
          ? raw
          : {};

    for (const vendor of vendors) {
      const entry = source[vendor.id];
      if (!entry || typeof entry !== "object") continue;
      if (!isCoordinate(entry.x) || !isCoordinate(entry.y) || !isCoordinate(entry.z)) {
        console.warn(`[${RESOURCE_NAME}] posicao invalida para ${vendor.id}; ignorada.`);
        continue;
      }

      next.set(vendor.id, {
        x: entry.x,
        y: entry.y,
        z: entry.z,
        yaw: normalizeYaw(entry.yaw ?? vendor.yaw),
        areaId: cleanText(entry.areaId) || vendor.areaId,
        nativeName: cleanText(entry.nativeName) || vendor.nativeNames[0] || vendor.characterId,
        capturedAt: cleanText(entry.capturedAt),
      });
    }

    vendorPositions = next;
    if (next.size > 0) {
      console.log(`[${RESOURCE_NAME}] posicoes de vendedores carregadas: ${next.size}.`);
    }
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao ler as posicoes salvas dos vendedores.`, error);
  }
  applyFixedVendorPositions();
}

/** Posicao fixa do vendors.json ("position") sempre vence a capturada. */
function applyFixedVendorPositions() {
  for (const vendor of vendors) {
    if (!vendor.position) continue;
    vendorPositions.set(vendor.id, {
      x: vendor.position.x,
      y: vendor.position.y,
      z: vendor.position.z,
      yaw: vendor.position.yaw,
      areaId: vendor.areaId,
      // Sem nome nativo: nenhum NPC do jogo e excluido por causa deste vendedor.
      nativeName: "",
      capturedAt: "vendors.json",
    });
  }
}

function saveVendorPositions() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const positions = {};
    for (const [id, position] of vendorPositions) positions[id] = { ...position };
    const payload = { version: 1, positions };
    fs.writeFileSync(VENDOR_POSITIONS_FILE, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar as posicoes dos vendedores.`, error);
    return false;
  }
}

/**
 * @param {string} vendorId
 * @returns {VendorDefinition | null}
 */
function vendorById(vendorId) {
  return vendorMap.get(normalize(vendorId)) || null;
}

/**
 * @param {VendorDefinition} vendor
 * @returns {string}
 */
function vendorKey(vendor) {
  return `${VENDOR_KEY_PREFIX}${vendor.id}`;
}

/**
 * O nome nativo que este vendedor substitui. Apenas ele e excluido; os
 * demais nomes de fallback continuam na vila.
 * @param {VendorDefinition} vendor
 * @returns {string}
 */
function replacedNativeName(vendor) {
  const position = vendorPositions.get(vendor.id);
  if (position && position.nativeName) return position.nativeName;
  if (vendor.nativeNames[0]) return vendor.nativeNames[0];
  return vendor.characterId === "auto" ? "" : vendor.characterId;
}

/**
 * Modelo do NPC: o characterId do vendors.json ou, com "auto", o proprio NPC
 * nativo capturado (o nosso fica com a mesma cara de quem estava no balcao).
 * @param {VendorDefinition} vendor
 * @returns {string}
 */
function vendorCharacterId(vendor) {
  if (vendor.characterId !== "auto") return vendor.characterId;
  const position = vendorPositions.get(vendor.id);
  return (position && position.nativeName) || vendor.nativeNames[0] || vendor.fallbackCharacterId;
}

/**
 * @param {VendorDefinition} vendor
 * @returns {ShopContext}
 */
function shopContextOf(vendor) {
  return {
    vendorId: vendor.id,
    shop: vendor.shop,
    label: vendor.label,
    shopName: vendor.shopName,
    subtitle: vendor.subtitle,
    description: vendor.description,
    mode: vendor.kind === "sell" ? "sell" : "buy",
  };
}

/**
 * @param {VendorDefinition} vendor
 * @returns {number}
 */
function vendorDistance(player, vendor) {
  const position = vendorPositions.get(vendor.id);
  if (!position) return Number.POSITIVE_INFINITY;

  const transform = playerTransform(player);
  if (!transform) return Number.POSITIVE_INFINITY;
  if (position.areaId && transform.areaId && position.areaId !== transform.areaId) {
    return Number.POSITIVE_INFINITY;
  }

  return Math.hypot(position.x - transform.x, position.y - transform.y, position.z - transform.z);
}

/**
 * @param {VendorDefinition} vendor
 * @returns {boolean}
 */
function spawnVendor(vendor) {
  const position = vendorPositions.get(vendor.id);
  if (!position) return false;

  const key = vendorKey(vendor);
  try {
    Character.destroy(key);
  } catch {
    // Pode nao existir ainda; create substitui pelo mesmo key.
  }
  destroyVendorLabel(vendor.id);

  if (vendor.host === "native") return spawnNativeHostVendor(vendor, position);

  /** @type {Character | undefined} */
  let character;
  const options = {
    x: position.x,
    y: position.y,
    z: position.z,
    yaw: position.yaw,
    label: vendor.label,
  };

  try {
    character = Character.create(key, vendorCharacterId(vendor), options);
  } catch (error) {
    if (!warnedVendorIds.has(`${vendor.id}:native`)) {
      warnedVendorIds.add(`${vendor.id}:native`);
      console.warn(
        `[${RESOURCE_NAME}] Character.create recusou ${vendorCharacterId(vendor)} para ${vendor.id}; usando fallback.`,
        error && error.message ? error.message : error,
      );
    }
  }

  if (!character && vendor.fallbackCharacterId) {
    try {
      character = Character.create(key, vendor.fallbackCharacterId, options);
    } catch (error) {
      if (!warnedVendorIds.has(`${vendor.id}:fallback`)) {
        warnedVendorIds.add(`${vendor.id}:fallback`);
        console.error(
          `[${RESOURCE_NAME}] Fallback ${vendor.fallbackCharacterId} tambem falhou para ${vendor.id}.`,
          error && error.message ? error.message : error,
        );
      }
    }
  }

  if (!character) {
    if (!warnedVendorIds.has(`${vendor.id}:failed`)) {
      warnedVendorIds.add(`${vendor.id}:failed`);
      console.error(`[${RESOURCE_NAME}] Nao foi possivel criar o vendedor ${vendor.id}.`);
    }
    vendorEntities.delete(vendor.id);
    return false;
  }

  try {
    character.setVirtualWorld(0, position.areaId || vendor.areaId || "Overland");
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao colocar ${vendor.id} no mapa.`, error);
  }

  vendorEntities.set(vendor.id, character);
  console.log(
    `[${RESOURCE_NAME}] vendedor ${vendor.id} em (${Math.round(position.x)}, ${Math.round(position.y)}, ${Math.round(position.z)}), entidade ${character.id}.`,
  );
  return true;
}

/**
 * @param {string} vendorId
 */
function destroyVendorLabel(vendorId) {
  const label = vendorLabels.get(vendorId);
  if (!label) return;
  vendorLabels.delete(vendorId);
  if (vendorEntities.get(vendorId) === label) vendorEntities.delete(vendorId);
  try {
    label.destroy();
  } catch {
    // Ja pode ter sido removido pelo runtime.
  }
}

/**
 * Vendedor sem NPC proprio: a loja fica no NPC nativo que esta no ponto
 * salvo. Criamos so o nome flutuante; o prompt "F" e desenhado pelo cliente
 * nesse mesmo ponto (entityId 0 em sendVendors).
 * @param {VendorDefinition} vendor
 * @param {VendorPosition} position
 * @returns {boolean}
 */
function spawnNativeHostVendor(vendor, position) {
  /** @type {TextLabel} */
  let label;
  try {
    label = TextLabel.create(position.x, position.y, position.z + NATIVE_HOST_LABEL_HEIGHT_CM, vendor.label, {
      style: "box",
      anchor: "bottom",
      drawDistance: 1500,
    });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel criar o nome do vendedor ${vendor.id}.`, error);
    vendorEntities.delete(vendor.id);
    return false;
  }

  vendorLabels.set(vendor.id, label);
  // vendorEntities marca o vendedor como ativo (interacao e lista dos clientes).
  vendorEntities.set(vendor.id, label);
  console.log(
    `[${RESOURCE_NAME}] vendedor ${vendor.id} usa o NPC nativo em (${Math.round(position.x)}, ${Math.round(position.y)}, ${Math.round(position.z)}).`,
  );
  return true;
}

/**
 * Id da entidade que o cliente usa para o prompt (0 = desenhar no ponto da loja).
 * @param {VendorDefinition} vendor
 * @returns {number}
 */
function vendorPromptEntityId(vendor) {
  if (vendor.host === "native") return 0;
  const entity = vendorEntities.get(vendor.id);
  return entity ? entity.id : 0;
}

function spawnAllVendors() {
  let spawned = 0;
  const missing = [];
  for (const vendor of vendors) {
    if (!vendorPositions.has(vendor.id)) {
      missing.push(vendor.id);
      continue;
    }
    if (spawnVendor(vendor)) spawned += 1;
  }

  if (missing.length > 0) {
    console.log(
      `[${RESOURCE_NAME}] vendedores sem posicao (aguardando captura): ${missing.join(", ")}.`,
    );
  }
  return spawned;
}

function destroyAllVendors() {
  for (const vendor of vendors) {
    try {
      Character.destroy(vendorKey(vendor));
    } catch {
      // O runtime tambem limpa entidades quando o resource para.
    }
    destroyVendorLabel(vendor.id);
  }
  vendorEntities.clear();
}

/**
 * @param {Player} player
 */
function sendVendors(player) {
  const list = [];
  const excludeNames = new Set();
  const missing = [];

  for (const vendor of vendors) {
    const position = vendorPositions.get(vendor.id);
    const entity = vendorEntities.get(vendor.id);
    if (!position || !entity) {
      missing.push({ id: vendor.id, nativeNames: vendor.nativeNames, anchor: vendor.anchor });
      // Mesmo sem posicao salva, adicionamos o nome nativo ao excludeNames
      // para que o cliente saiba quais NPCs excluir.
      if (vendor.nativeNames.length > 0) {
        vendor.nativeNames.forEach((name) => excludeNames.add(name));
      }
      continue;
    }

    list.push({
      id: vendor.id,
      entityId: vendorPromptEntityId(vendor),
      label: vendor.label,
      shop: vendor.shop,
      shopName: vendor.shopName,
      subtitle: vendor.subtitle,
      description: vendor.description,
      prompt: vendor.prompt,
      x: position.x,
      y: position.y,
      z: position.z,
      yaw: position.yaw,
      areaId: position.areaId,
    });

    if (position.nativeName) excludeNames.add(position.nativeName);
    else if (vendor.nativeNames[0]) excludeNames.add(vendor.nativeNames[0]);
  }

  const payload = {
    vendors: list,
    excludeNames: Array.from(excludeNames),
    missing,
  };

  try {
    player.emit("hcrp-economy:vendors", JSON.stringify(payload));
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao enviar a lista de vendedores.`, error);
  }
}

function broadcastVendors() {
  for (const player of PlayerManager.getAll()) {
    if (player.connected) sendVendors(player);
  }
}

/**
 * @param {Player} player
 * @param {unknown} payload
 */
function handleVendorPositions(player, payload) {
  if (!payload || typeof payload !== "object") return;
  const data = /** @type {{ entries?: unknown }} */ (payload);
  if (!Array.isArray(data.entries)) return;

  let changed = false;
  const added = [];

  for (const rawEntry of data.entries.slice(0, 100)) {
    if (!rawEntry || typeof rawEntry !== "object") continue;
    const entry = /** @type {any} */ (rawEntry);
    const name = cleanText(entry.name);
    if (!/^[A-Za-z0-9_]{2,64}$/.test(name)) continue;

    const x = finiteNumber(entry.x, Number.NaN);
    const y = finiteNumber(entry.y, Number.NaN);
    const z = finiteNumber(entry.z, Number.NaN);
    if (!isCoordinate(x) || !isCoordinate(y) || !isCoordinate(z)) continue;

    // Vendedor com ponto do cliente: o NPC precisa estar perto do ponto e nao ser de outro vendedor.
    const anchored = typeof entry.vendorId === "string" ? vendorById(entry.vendorId) : null;
    let vendor = null;
    if (anchored && anchored.anchor) {
      const anchor = anchored.anchor;
      const taken = vendors.some(
        (other) => other.id !== anchored.id && normalize(replacedNativeName(other)) === normalize(name),
      );
      if (!taken && Math.hypot(anchor.x - x, anchor.y - y, anchor.z - z) <= anchor.radius + 100) vendor = anchored;
    } else {
      vendor = vendors.find((candidate) =>
        candidate.nativeNames.some((nativeName) => normalize(nativeName) === normalize(name)),
      );
    }
    if (!vendor || vendorPositions.has(vendor.id)) continue;

    // Fica virado para o ponto do cliente (ou para quem capturou).
    const transform = vendor.anchor || playerTransform(player);
    const yaw =
      transform && (transform.x !== x || transform.y !== y)
        ? (Math.atan2(transform.y - y, transform.x - x) * 180) / Math.PI
        : vendor.yaw;

    vendorPositions.set(vendor.id, {
      x,
      y,
      z,
      yaw: normalizeYaw(yaw),
      areaId: vendor.areaId,
      nativeName: name,
      capturedAt: new Date().toISOString(),
    });
    added.push(vendor);
    changed = true;
  }

  if (!changed) return;

  saveVendorPositions();
  for (const vendor of added) {
    if (spawnVendor(vendor)) {
      console.log(`[${RESOURCE_NAME}] posicao de ${vendor.id} capturada de ${replacedNativeName(vendor)}.`);
    }
  }
  broadcastVendors();
}

/**
 * @param {Player} player
 * @param {VendorDefinition} vendor
 */
function openSalon(player, vendor) {
  const current = salonSessions.get(player.id);
  if (current && Date.now() - current.at < SALON_SESSION_MAX_MS) return;
  if (current && current.timer) clearTimeout(current.timer);

  salonSessions.set(player.id, { vendorId: vendor.id, at: Date.now(), saving: false, timer: null });
  try {
    player.emit("hcrp-character:salon-open", JSON.stringify({ title: vendor.shopName, subtitle: vendor.subtitle }));
  } catch (error) {
    salonSessions.delete(player.id);
    console.error(`[${RESOURCE_NAME}] Falha ao abrir o salao para ${player.nickname}.`, error);
    sendShopError(player, "Nao foi possivel abrir o salao agora.");
  }
}

/**
 * @param {Player} player
 * @param {any} look
 */
function finishSalon(player, look) {
  const session = salonSessions.get(player.id);
  if (!session || !session.saving) return;
  if (session.timer) clearTimeout(session.timer);
  salonSessions.delete(player.id);
  if (!player.connected) return;

  let finalLook = look && typeof look === "object" ? look : null;
  if (!finalLook) {
    try {
      finalLook = player.getLook();
    } catch {
      finalLook = null;
    }
  }
  if (!finalLook) {
    Chat.sendToPlayer(player, "Nao foi possivel guardar o seu visual novo.", { author: "Emporio das Madeixas", color: COLOR_ERROR });
    return;
  }

  const profile = core.ensureProfile(player);
  profile.character.look = finalLook;
  if (typeof core.saveNow === "function") core.saveNow();
  Chat.sendToPlayer(player, "Visual novo pronto! Ficou otimo.", { author: "Emporio das Madeixas", color: COLOR_GOLD });
}

Events.onClient("hcrp-character:salon-save", (player) => {
  const session = salonSessions.get(player.id);
  if (!session || session.saving) return;
  session.saving = true;
  session.timer = setTimeout(() => finishSalon(player, null), SALON_SAVE_WAIT_MS);
});

Events.onClient("hcrp-character:salon-cancel", (player) => {
  const session = salonSessions.get(player.id);
  if (!session || session.saving) return;
  salonSessions.delete(player.id);
});

Events.on("playerAppearanceChanged", (player, look) => {
  finishSalon(player, look);
});

// ---------------------------------------------------------------------------
// Lojas e validacao
// ---------------------------------------------------------------------------

/**
 * @param {Player} player
 * @param {CatalogItem} item
 * @returns {string}
 */
/**
 * Ja comprou uma varinha? (personagem novo chega sem; ver hcrp-core hasWand)
 * @param {Player} player
 */
function playerHasWand(player) {
  try {
    return typeof core.hasWand === "function" ? core.hasWand(player) === true : true;
  } catch {
    return true;
  }
}

function resolveWandStyle(player, item) {
  const configured = String(item.wandStyle || "").trim();
  if (!configured) return "";

  if (!configured.toLowerCase().startsWith("auto:")) return configured;

  const index = Number(configured.slice(5));
  if (!Number.isInteger(index) || index < 0) return "";

  let styles = [];
  try {
    styles = player.wand.styles();
  } catch {
    styles = [];
  }
  if (!Array.isArray(styles) || index >= styles.length) return "";
  return typeof styles[index] === "string" ? styles[index] : "";
}

/**
 * Quantas unidades de um item do jogo o jogador tem no inventario nativo.
 * @param {Player} player
 * @param {string} nativeItemId
 * @returns {number}
 */
function nativeOwnedCount(player, nativeItemId) {
  if (!nativeItemId) return 0;
  try {
    return player.inventory
      .list()
      .filter((row) => row && row.itemId === nativeItemId)
      .reduce((sum, row) => sum + (Number(row.count) || 0), 0);
  } catch {
    return 0;
  }
}

/**
 * @param {Player} player
 * @param {CatalogItem} item
 * @returns {number}
 */
function displayOwned(player, item) {
  if (item.effect === "native") return nativeOwnedCount(player, item.nativeItemId) > 0 ? 1 : 0;

  if (item.effect === "wand") {
    const style = resolveWandStyle(player, item);
    if (!style || !playerHasWand(player)) return 0;
    try {
      return player.wand.style() === style ? 1 : 0;
    } catch {
      return 0;
    }
  }

  if (item.effect === "broom") {
    const current = Math.trunc(Number(player.broomUpgradeTier) || 0);
    return current >= item.broomTier ? 1 : 0;
  }

  return ownedOf(player, item.id);
}

/**
 * @param {Player} player
 * @param {CatalogItem} item
 * @returns {string}
 */
function purchaseLockReason(player, item) {
  if (item.effect === "native" && !item.nativeItemId) return "Item indisponivel";

  if (item.effect === "wand") {
    const style = resolveWandStyle(player, item);
    if (!style) return "Aguarde o carregamento da varinha";
    return "";
  }

  if (item.effect === "broom") {
    if (item.broomTier < 1) return "Melhoria invalida";
    const current = Math.trunc(Number(player.broomUpgradeTier) || 0);
    if (item.broomTier > current + 1) {
      const previous = items.find(
        (candidate) => candidate.effect === "broom" && candidate.broomTier === item.broomTier - 1,
      );
      return previous ? `Requer ${previous.name}` : "Requer a melhoria anterior";
    }
    return "";
  }

  if (item.requires) {
    const required = itemById(item.requires);
    if (required && ownedOf(player, required.id) <= 0) return `Requer ${required.name}`;
  }

  return "";
}

/**
 * @param {Player} player
 * @param {ShopContext | null} context
 * @returns {{ balance: number, currency: string, categories: string[], items: Array<object>, vendorId: string, shop: string, eyebrow: string, title: string, subtitle: string, description: string }}
 */
function shopPayload(player, context = null) {
  const profile = core.ensureProfile(player);
  const visible = context
    ? items.filter((item) => item.shops.includes(context.shop))
    : items;
  const categories = Array.from(new Set(visible.map((item) => item.category)));

  return {
    balance: Number(profile.galleons) || 0,
    currency: "Galeoes",
    categories,
    vendorId: context ? context.vendorId : "",
    shop: context ? context.shop : "",
    eyebrow: context ? context.label : "Hogsmeade",
    title: context ? context.shopName : "Emporio do Beco",
    subtitle: context ? context.subtitle : "Pocoes, doces e bugigangas",
    description: context
      ? context.description
      : "Pocoes, doces e bugigangas para a sua vida em Hogwarts.",
    items: visible.map((item) => {
      const required = item.requires ? itemById(item.requires) : null;
      const lockReason = purchaseLockReason(player, item);
      return {
        id: item.id,
        name: item.name,
        description: item.description,
        price: item.price,
        category: item.category,
        stackable: item.stackable,
        consumable: item.consumable,
        effect: item.effect,
        effectText: item.effectText,
        nativeIcon: item.nativeIcon,
        gearIcon: gearIconFile(item, profile.house),
        gearSlot: item.gearSlot,
        owned: displayOwned(player, item),
        maxOwned: item.maxOwned,
        requires: item.requires,
        requiresName: required ? required.name : "",
        locked: Boolean(lockReason),
        lockReason,
      };
    }),
  };
}

/**
 * Loja que compra: os itens de criaturas, quanto o jogador tem de cada um
 * (inventario do jogo) e quanto a loja paga por unidade.
 * @param {Player} player
 * @param {ShopContext} context
 */
function sellPayload(player, context) {
  const profile = core.ensureProfile(player);
  const categories = Array.from(new Set(sellItems.map((item) => item.creature)));
  return {
    mode: "sell",
    balance: Number(profile.galleons) || 0,
    currency: "Galeoes",
    categories,
    vendorId: context.vendorId,
    shop: context.shop,
    eyebrow: context.label,
    title: context.shopName,
    subtitle: context.subtitle,
    description: context.description,
    pending: pendingSales.has(player.id),
    items: sellItems.map((item) => ({
      id: item.itemId,
      name: item.name,
      description: item.description,
      price: item.price,
      category: item.creature,
      tierLabel: item.tierLabel,
      stackable: true,
      consumable: false,
      effect: "none",
      effectText: "",
      nativeIcon: item.icon,
      gearIcon: "",
      gearSlot: "",
      owned: nativeOwnedCount(player, item.itemId),
      maxOwned: MAX_SELL_QUANTITY,
      requires: "",
      requiresName: "",
      locked: false,
      lockReason: "",
    })),
  };
}

/**
 * Vende itens de criaturas: confere a quantidade no inventario do jogo,
 * remove os itens PRIMEIRO e so entao credita os galeoes. Uma venda por vez
 * por jogador; se o jogo recusar a remocao, nada e pago.
 * @param {Player} player
 * @param {VendorDefinition} vendor
 * @param {string} itemId
 * @param {unknown} rawQuantity
 */
function sellItem(player, vendor, itemId, rawQuantity) {
  const item = sellItemMap.get(itemId);
  if (!item) {
    sendShopError(player, "Esta loja nao compra esse item.");
    return;
  }
  // So inteiros: 1.5, "2", NaN e afins sao recusados (nada e arredondado).
  const quantity = typeof rawQuantity === "number" && Number.isInteger(rawQuantity) ? rawQuantity : 0;
  if (quantity < 1 || quantity > MAX_SELL_QUANTITY) {
    sendShopError(player, "Quantidade invalida.");
    return;
  }

  const startedAt = pendingSales.get(player.id);
  if (startedAt && Date.now() - startedAt < SALE_TIMEOUT_MS) {
    sendShopError(player, "Aguarde a venda anterior terminar.");
    return;
  }

  const owned = nativeOwnedCount(player, item.itemId);
  if (owned < quantity) {
    sendShopError(player, owned > 0 ? `Voce so tem ${owned}x ${item.name}.` : `Voce nao tem ${item.name}.`);
    sendShopUpdate(player);
    return;
  }

  const total = item.price * quantity;
  pendingSales.set(player.id, Date.now());
  console.log(`[${RESOURCE_NAME}] venda: ${player.nickname} vendendo ${quantity}x ${item.itemId} por ${total} galeao(oes) a ${vendor.id}.`);

  let settled = false;
  /** @param {string} failure */
  const finish = (failure) => {
    if (settled) return;
    settled = true;
    pendingSales.delete(player.id);
    if (!player.connected) {
      if (!failure) {
        // Itens ja sairam: paga mesmo saindo (o perfil e salvo pelo core).
        try {
          core.addGalleons(player, total);
        } catch (error) {
          console.error(`[${RESOURCE_NAME}] Venda de ${player.nickname} concluida sem conseguir pagar ${total}.`, error);
        }
      }
      return;
    }
    if (failure) {
      console.warn(`[${RESOURCE_NAME}] venda recusada: ${quantity}x ${item.itemId} de ${player.nickname}: ${failure}`);
      sendShopError(player, `Nao foi possivel vender ${item.name}. Nada foi cobrado do seu inventario.`);
      sendShopUpdate(player);
      return;
    }
    core.addGalleons(player, total);
    console.log(`[${RESOURCE_NAME}] venda concluida: ${player.nickname} recebeu ${total} galeao(oes) por ${quantity}x ${item.itemId}.`);
    reply(player, `Voce vendeu ${quantity}x ${item.name} por ${total} galeao(oes).`, COLOR_GOLD);
    sendShopUpdate(player);
  };

  // Sem resposta do jogo: libera a trava sem pagar (os itens nao sairam).
  const timer = setTimeout(() => finish("sem resposta do inventario"), SALE_TIMEOUT_MS);
  try {
    player.inventory.remove(item.itemId, quantity, {}, (err) => {
      clearTimeout(timer);
      if (settled && !err) {
        // Chegou depois do timeout: os itens sairam, entao paga agora.
        console.warn(`[${RESOURCE_NAME}] venda de ${player.nickname} confirmada depois do tempo; pagando ${total}.`);
        try {
          core.addGalleons(player, total);
          if (player.connected) {
            reply(player, `Voce vendeu ${quantity}x ${item.name} por ${total} galeao(oes).`, COLOR_GOLD);
            sendShopUpdate(player);
          }
        } catch (error) {
          console.error(`[${RESOURCE_NAME}] Falha ao pagar venda atrasada de ${player.nickname}.`, error);
        }
        return;
      }
      finish(err ? err.message || "o jogo recusou a remocao" : "");
    });
  } catch (error) {
    clearTimeout(timer);
    finish(error && error.message ? error.message : "erro ao remover o item");
  }
}

/**
 * @param {Player} player
 */
function sendShopUpdate(player) {
  const context = openShops.get(player.id) || null;
  try {
    const payload = context && context.mode === "sell" ? sellPayload(player, context) : shopPayload(player, context);
    player.emit("hcrp-economy:shopUpdate", JSON.stringify(payload));
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao atualizar a loja.`, error);
  }
}

/**
 * @param {Player} player
 * @param {string} message
 */
function sendShopError(player, message) {
  try {
    player.emit("hcrp-economy:shopError", JSON.stringify({ message }));
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao enviar erro da loja.`, error);
  }
}

/**
 * @param {Player} player
 * @param {VendorDefinition} vendor
 * @param {boolean} [bypassRange]
 */
function openVendorShop(player, vendor, bypassRange = false) {
  if (!vendorEntities.has(vendor.id) || !vendorPositions.has(vendor.id)) {
    sendShopError(player, "Este vendedor esta indisponivel agora. Tente novamente em instantes.");
    return;
  }

  const distance = vendorDistance(player, vendor);
  if (!bypassRange && distance > VENDOR_INTERACT_RANGE) {
    sendShopError(player, "Voce precisa estar mais perto do vendedor.");
    return;
  }

  if (vendor.kind === "salon") {
    openSalon(player, vendor);
    return;
  }

  const context = shopContextOf(vendor);
  openShops.set(player.id, context);
  try {
    const payload = context.mode === "sell" ? sellPayload(player, context) : shopPayload(player, context);
    player.emit("hcrp-economy:openShop", JSON.stringify(payload));
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao abrir a loja de ${vendor.id}.`, error);
    sendShopError(player, "Nao foi possivel abrir a loja agora.");
  }
}

/**
 * Procura jogadores por ID ou nickname (exato ou comeco).
 * @param {string} query
 * @returns {Player[]}
 */
function findPlayers(query) {
  const text = String(query || "").trim();
  if (!text) return [];

  const id = Number(text);
  if (Number.isInteger(id) && id > 0 && String(id) === text) {
    const player = PlayerManager.getById(id);
    return player ? [player] : [];
  }

  const needle = normalize(text);
  const all = PlayerManager.getAll().filter((player) => player.connected);

  const exact = all.filter((player) => normalize(player.nickname) === needle);
  if (exact.length > 0) return exact;

  return all.filter((player) => normalize(player.nickname).startsWith(needle));
}

/**
 * Resolve um alvo e devolve as palavras restantes, aceitando nickname com espacos.
 * @param {Player} sender
 * @param {string[]} args
 * @returns {{ target: Player, rest: string[] } | null}
 */
function resolveTarget(sender, args) {
  if (args.length === 0) {
    reply(sender, "Informe o nome ou o ID do jogador.", COLOR_ERROR);
    return null;
  }

  for (let length = args.length; length >= 1; length -= 1) {
    const query = args.slice(0, length).join(" ");
    const matches = findPlayers(query);

    if (matches.length === 1) {
      return { target: matches[0], rest: args.slice(length) };
    }

    if (matches.length > 1) {
      const names = matches.map((player) => `${player.nickname} (#${player.id})`).join(", ");
      reply(sender, `Mais de um jogador corresponde a "${query}": ${names}.`, COLOR_ERROR);
      return null;
    }
  }

  reply(sender, `Jogador nao encontrado: ${args.join(" ")}.`, COLOR_ERROR);
  return null;
}

/**
 * Le "item [quantidade]" das palavras restantes.
 * @param {string[]} args
 * @returns {{ item: CatalogItem, quantity: number } | null}
 */
function parseItemArgs(args) {
  if (args.length === 0) return null;

  let quantity = 1;
  const words = args.slice();

  if (words.length > 1) {
    const last = words[words.length - 1];
    const parsed = Number(last);
    if (Number.isInteger(parsed) && parsed > 0) {
      quantity = parsed;
      words.pop();
    }
  }

  const item = findItem(words.join(" "));
  if (!item) return null;

  return { item, quantity };
}

// ---------------------------------------------------------------------------
// Operacoes de economia
// ---------------------------------------------------------------------------

/**
 * @param {Player} player
 * @param {CatalogItem} item
 * @param {number} quantity
 * @param {ShopContext | null} [context]
 * @returns {{ ok: boolean, message: string, balance: number, deferred?: boolean }}
 */
function buyItem(player, item, quantity, context = null) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_STACK) {
    return { ok: false, message: "Quantidade invalida.", balance: balanceOf(player) };
  }

  if (context && !item.shops.includes(context.shop)) {
    return { ok: false, message: "Este item nao pertence a loja deste vendedor.", balance: balanceOf(player) };
  }

  if (item.effect === "native") {
    if (quantity !== 1) {
      return { ok: false, message: `${item.name} e vendido uma unidade por vez.`, balance: balanceOf(player) };
    }
    return buyNativeItem(player, item);
  }

  if (item.effect === "wand" || item.effect === "broom") {
    if (quantity !== 1) {
      return { ok: false, message: `${item.name} e vendido uma unidade por vez.`, balance: balanceOf(player) };
    }
  } else if (!item.stackable && quantity > 1) {
    return { ok: false, message: `${item.name} e um item unico: compre uma unidade por vez.`, balance: balanceOf(player) };
  }

  const qty = item.stackable && item.effect !== "wand" && item.effect !== "broom"
    ? clampInt(quantity, 1, MAX_STACK, 0)
    : 1;
  if (qty <= 0) {
    return { ok: false, message: "Quantidade invalida.", balance: balanceOf(player) };
  }

  if (item.effect === "wand") {
    const style = resolveWandStyle(player, item);
    if (!style) {
      return {
        ok: false,
        message: "O estilo desta varinha ainda nao carregou. Tente novamente em instantes.",
        balance: balanceOf(player),
      };
    }

    let currentStyle = "";
    try {
      currentStyle = player.wand.style();
    } catch {
      currentStyle = "";
    }
    if (currentStyle && currentStyle === style && playerHasWand(player)) {
      return { ok: false, message: `Voce ja esta usando ${item.name}.`, balance: balanceOf(player) };
    }
  }

  if (item.effect === "broom") {
    const current = Math.trunc(Number(player.broomUpgradeTier) || 0);
    if (item.broomTier < 1 || item.broomTier > 3) {
      return { ok: false, message: "Esta melhoria de vassoura e invalida.", balance: balanceOf(player) };
    }
    if (item.broomTier <= current) {
      return {
        ok: false,
        message: `Voce ja possui a melhoria de vassoura ${current}.`,
        balance: balanceOf(player),
      };
    }
    if (item.broomTier !== current + 1) {
      return {
        ok: false,
        message: "Compre primeiro a melhoria anterior da vassoura.",
        balance: balanceOf(player),
      };
    }
  }

  if (item.requires && item.effect !== "broom") {
    const required = itemById(item.requires);
    if (required && ownedOf(player, required.id) <= 0) {
      return { ok: false, message: `Voce precisa de ${required.name} primeiro.`, balance: balanceOf(player) };
    }
  }

  const owned = ownedOf(player, item.id);
  if (item.effect !== "wand" && item.effect !== "broom" && owned + qty > item.maxOwned) {
    const message = item.stackable
      ? `Voce ja tem ${owned} ${item.name}. O limite e ${item.maxOwned}.`
      : `Voce ja possui ${item.name}.`;
    return { ok: false, message, balance: balanceOf(player) };
  }

  const total = item.price * qty;
  if (!core.spendGalleons(player, total)) {
    return {
      ok: false,
      message: `Saldo insuficiente. ${item.name} custa ${total} galeao(oes); voce tem ${balanceOf(player)}.`,
      balance: balanceOf(player),
    };
  }

  if (item.effect === "wand") {
    const style = resolveWandStyle(player, item);
    let settled = false;

    /** @param {string} failure */
    const finish = (failure) => {
      if (settled) return;
      settled = true;

      if (failure) {
        core.addGalleons(player, total);
        Chat.sendToPlayer(player, `A troca de varinha falhou: ${failure}. Seus galeoes foram devolvidos.`, {
          author: "Gringotes",
          color: COLOR_ERROR,
        });
        sendShopError(player, "A varinha recusou a troca. Seus galeoes foram devolvidos.");
      } else {
        const firstWand = !playerHasWand(player);
        // Com a varinha comprada o personagem passa a lancar o feitico basico.
        try {
          if (typeof core.setWandOwned === "function") core.setWandOwned(player, true);
        } catch (error) {
          console.warn(`[${RESOURCE_NAME}] Falha ao marcar a varinha de ${player.nickname}.`, error);
        }
        Chat.sendToPlayer(player, `${item.name} agora e a sua varinha. ${item.effectText}`.trim(), {
          author: "Gringotes",
          color: COLOR_GOLD,
        });
        if (firstWand) {
          Chat.sendToPlayer(player, "Com a varinha em maos voce ja consegue lancar o feitico basico.", {
            author: "Gringotes",
            color: COLOR_GOLD,
          });
        }
      }

      sendShopUpdate(player);
    };

    // Sem varinha e o estilo ja e este: so entrega a varinha (nada a trocar no jogo).
    let sameStyle = false;
    try {
      sameStyle = player.wand.style() === style;
    } catch {
      sameStyle = false;
    }
    if (sameStyle) {
      finish("");
      return {
        ok: true,
        message: `Compra concluida: ${item.name} por ${total} galeao(oes).`,
        balance: balanceOf(player),
      };
    }

    let requestId = 0;
    try {
      requestId = player.wand.setStyle(style, (error) => {
        finish(error ? error.message || "a varinha nao respondeu" : "");
      });
    } catch (error) {
      finish(error && error.message ? error.message : "erro ao trocar a varinha");
    }

    if (!requestId) finish("a varinha nao aceitou o pedido");
    return {
      ok: true,
      message: `Compra concluida: ${item.name} por ${total} galeao(oes). Trocando a varinha...`,
      balance: balanceOf(player),
      deferred: true,
    };
  }

  if (item.effect === "broom") {
    try {
      player.setBroomUpgradeTier(item.broomTier);
    } catch (error) {
      core.addGalleons(player, total);
      console.error(`[${RESOURCE_NAME}] Falha ao aplicar melhoria de vassoura.`, error);
      return {
        ok: false,
        message: "Nao foi possivel aplicar a melhoria de vassoura. Seus galeoes foram devolvidos.",
        balance: balanceOf(player),
      };
    }

    return {
      ok: true,
      message: `Compra concluida: ${item.name} por ${total} galeao(oes). ${item.effectText}`,
      balance: balanceOf(player),
    };
  }

  core.addItem(player, item.id, qty);
  return {
    ok: true,
    message: `Compra concluida: ${qty}x ${item.name} por ${total} galeao(oes).`,
    balance: balanceOf(player),
  };
}

/**
 * Compra de item do jogo (effect "native"): cobra, entrega no inventario nativo
 * e devolve os galeoes se o jogo recusar. Item unico por jogador.
 * @param {Player} player
 * @param {CatalogItem} item
 * @returns {{ ok: boolean, message: string, balance: number, deferred?: boolean }}
 */
function buyNativeItem(player, item) {
  if (!item.nativeItemId) {
    return { ok: false, message: `${item.name} esta indisponivel no momento.`, balance: balanceOf(player) };
  }
  if (nativeOwnedCount(player, item.nativeItemId) > 0) {
    return { ok: false, message: `Voce ja possui ${item.name}.`, balance: balanceOf(player) };
  }

  const total = item.price;
  if (!core.spendGalleons(player, total)) {
    return {
      ok: false,
      message: `Saldo insuficiente. ${item.name} custa ${total} galeao(oes); voce tem ${balanceOf(player)}.`,
      balance: balanceOf(player),
    };
  }

  let settled = false;
  /** @param {string} failure */
  const finish = (failure) => {
    if (settled || !player.connected) return;
    settled = true;
    if (failure) {
      core.addGalleons(player, total);
      console.warn(`[${RESOURCE_NAME}] Falha ao entregar ${item.nativeItemId} a ${player.nickname}: ${failure}`);
      sendShopError(player, `Nao foi possivel entregar ${item.name}. Seus galeoes foram devolvidos.`);
    } else {
      Chat.sendToPlayer(player, `${item.name} foi para o seu inventario. ${item.effectText}`.trim(), {
        author: "Gringotes",
        color: COLOR_GOLD,
      });
    }
    sendShopUpdate(player);
  };

  try {
    player.inventory.give(item.nativeItemId, 1, { identified: true }, (err) => {
      finish(err ? err.message || "o jogo recusou o item" : "");
    });
  } catch (error) {
    finish(error && error.message ? error.message : "erro ao entregar o item");
  }

  return {
    ok: true,
    message: `Compra concluida: ${item.name} por ${total} galeao(oes).`,
    balance: balanceOf(player),
    deferred: true,
  };
}

/** Ultimo uso de vassoura/montaria por jogador, contra spam. @type {Map<number, number>} */
const lastMountUse = new Map();
const MOUNT_USE_COOLDOWN_MS = 1500;

/**
 * Usa um item de montaria (vassoura ou montaria voadora). O jogo nativo roda no
 * cliente, entao o servidor so valida e pede (hcrp-commands:mount).
 * @param {Player} player
 * @param {CatalogItem} item
 * @returns {{ ok: boolean, message: string }}
 */
function useMountItem(player, item) {
  if (!item.mountKind) return { ok: false, message: `${item.name} nao tem uma montaria valida configurada.` };
  if (player.isDead()) return { ok: false, message: "Voce nao pode fazer isso agora." };

  const now = Date.now();
  if (now - (lastMountUse.get(player.id) || 0) < MOUNT_USE_COOLDOWN_MS) {
    return { ok: false, message: "Espere um instante antes de usar de novo." };
  }
  lastMountUse.set(player.id, now);

  player.emit("hcrp-commands:mount", JSON.stringify({ kind: item.mountKind, mountId: item.mountId, name: item.name }));
  return { ok: true, message: `Voce usou ${item.name}.` };
}

/**
 * @param {Player} player
 * @param {CatalogItem} item
 * @returns {{ ok: boolean, message: string }}
 */
function useItem(player, item) {
  const owned = ownedOf(player, item.id);
  if (owned <= 0) {
    return { ok: false, message: `Voce nao tem ${item.name}.` };
  }

  // Vassoura e montarias: nao se gastam; o cliente monta/desmonta.
  if (item.effect === "mount") return useMountItem(player, item);

  // Roupas: usar veste; usar de novo tira.
  if (item.effect === "gear") return useGearItem(player, item);

  if (!item.consumable) {
    return { ok: false, message: `${item.name} e um item de colecao e nao pode ser usado.` };
  }

  if (!core.removeItem(player, item.id, 1)) {
    return { ok: false, message: "Nao foi possivel consumir o item. Tente novamente." };
  }

  if (item.effect === "heal") {
    if (player.isDead()) {
      if (!player.revive({ health: "max" })) {
        core.addItem(player, item.id, 1);
        return { ok: false, message: "Nao foi possivel reviver voce agora. Tente novamente." };
      }
      if (typeof core.restoreNeedsOnRevive === "function") {
        core.restoreNeedsOnRevive(player);
      }
    } else {
      player.setHealth("max");
    }
  }

  if (item.effect === "potion") {
    if (!item.potionEffect) {
      core.addItem(player, item.id, 1);
      return { ok: false, message: `${item.name} nao tem um efeito valido configurado.` };
    }

    let applied = false;
    try {
      applied = player.effects.apply(item.potionEffect, item.potionSeconds);
    } catch (error) {
      applied = false;
      console.warn(`[${RESOURCE_NAME}] Efeito ${item.potionEffect} recusado.`, error);
    }

    if (!applied) {
      core.addItem(player, item.id, 1);
      return {
        ok: false,
        message: `O efeito de ${item.name} nao pode ser aplicado agora. A pocao nao foi consumida.`,
      };
    }
  }

  if (item.hungerRestore > 0 && typeof core.addHunger === "function") {
    core.addHunger(player, item.hungerRestore);
  }
  if (item.thirstRestore > 0 && typeof core.addThirst === "function") {
    core.addThirst(player, item.thirstRestore);
  }

  if (owned - 1 <= 0) {
    try {
      const esc = /** @type {any} */ (Imports.get("hcrp-escmenu")?.escmenu);
      if (esc && typeof esc.clearItemFromShortcuts === "function") {
        esc.clearItemFromShortcuts(player, item.id);
      }
    } catch {
      // hcrp-escmenu pode nao estar ativo ainda.
    }
  }

  const flavor = item.effectText ? ` ${item.effectText}` : "";
  return { ok: true, message: `Voce usou ${item.name}.${flavor}` };
}

// ---------------------------------------------------------------------------
// Roupas (effect "gear")
// ---------------------------------------------------------------------------
// O item RP e a posse da roupa. A peca do jogo so existe no inventario nativo
// enquanto esta vestida: vestir entrega (ou reaproveita) a peca ja vestida, e
// tirar devolve a roupa que o jogador usava antes e apaga a peca do jogo.

/**
 * @param {Player} player
 * @param {string} text
 * @param {boolean} ok
 */
function gearReply(player, text, ok) {
  Chat.sendToPlayer(player, text, { author: "Vestuario", color: ok ? COLOR_GOLD : COLOR_ERROR });
}

/** @param {string} itemId */
function isCatalogGear(itemId) {
  return items.some((item) => item.effect === "gear" && item.gearId === itemId);
}

/**
 * O que o jogador veste numa parte do corpo (null = nada ou ainda sem relatorio).
 * @param {Player} player
 * @param {string} slot
 * @returns {{ itemId: string, variation: string } | null}
 */
function wornGearOf(player, slot) {
  try {
    const equipped = player.gear.equipped();
    if (!equipped) return null;
    const key = Object.keys(equipped).find((name) => name.toLowerCase() === slot.toLowerCase());
    const worn = key ? equipped[key] : null;
    return worn && typeof worn.itemId === "string" ? worn : null;
  } catch {
    return null;
  }
}

/**
 * @param {Player} player
 * @param {CatalogItem} item
 * @returns {boolean}
 */
function isGearWorn(player, item) {
  if (!item || item.effect !== "gear" || !item.gearId) return false;
  const worn = wornGearOf(player, item.gearSlot);
  return Boolean(worn && worn.itemId === item.gearId);
}

/** Avisa o menu ESC para redesenhar o inventario (Vestir/Tirar). @param {Player} player */
function notifyGearChanged(player) {
  try {
    Events.emit("hcrp-economy:gearChanged", player);
  } catch {
    // Ninguem ouvindo.
  }
}

/**
 * Apaga do inventario nativo as pecas da loja que nao estao vestidas.
 * @param {Player} player
 * @param {string} [keepId] Peca recem-entregue que o jogo ainda pode estar vestindo.
 */
function cleanupCatalogGear(player, keepId = "") {
  let rows = [];
  try {
    rows = player.inventory.list();
  } catch {
    return;
  }
  for (const row of rows) {
    if (!row || row.kind !== "gear" || row.equipped || row.itemId === keepId || !isCatalogGear(row.itemId)) continue;
    try {
      player.inventory.remove(row.itemId, 1, { variation: row.variation }, () => {});
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] Falha ao recolher a roupa ${row.itemId}.`, error);
    }
  }
}

/**
 * Roupa que o jogador usava antes das pecas da loja, por parte do corpo.
 * @param {Player} player
 * @returns {Record<string, string>}
 */
function previousGearOf(player) {
  const profile = core.ensureProfile(player);
  if (!profile.gearPrevious || typeof profile.gearPrevious !== "object") profile.gearPrevious = {};
  return profile.gearPrevious;
}

/**
 * Tira a peca: veste de novo a roupa anterior do jogador (se ele ainda a
 * tiver) ou deixa a parte do corpo vazia.
 * @param {Player} player
 * @param {CatalogItem} item
 * @param {boolean} quiet
 */
function takeOffGear(player, item, quiet) {
  const slot = item.gearSlot;
  const previous = previousGearOf(player)[slot];
  const playerId = player.id;
  /** @param {any} error */
  const done = (error) => {
    if (!player.connected || player.id !== playerId) return;
    if (error) {
      if (!quiet) gearReply(player, `Nao foi possivel tirar ${item.name} (${error.code || error.message || "erro"}).`, false);
    } else {
      if (!quiet) gearReply(player, `Voce tirou ${item.name}.`, true);
      cleanupCatalogGear(player);
    }
    notifyGearChanged(player);
  };

  if (previous && previous !== item.gearId && !isCatalogGear(previous) && nativeOwnedCount(player, previous) > 0) {
    player.gear.equip(previous, { expectedSlot: slot }, (error) => {
      if (!error) return done(null);
      // A roupa antiga nao serve mais: so tira.
      player.gear.unequip(slot, done);
    });
  } else {
    player.gear.unequip(slot, done);
  }
}

/**
 * @param {Player} player
 * @param {CatalogItem} item
 * @returns {{ ok: boolean, message: string }}
 */
function useGearItem(player, item) {
  if (!item.gearId || !item.gearSlot) {
    return { ok: false, message: `${item.name} nao pode ser vestido agora.` };
  }

  try {
    if (isGearWorn(player, item)) {
      takeOffGear(player, item, false);
      return { ok: true, message: `Tirando ${item.name}...` };
    }

    // Guarda a roupa propria do jogador (nao as da loja) para voltar a ela ao tirar.
    const worn = wornGearOf(player, item.gearSlot);
    if (worn && worn.itemId && !isCatalogGear(worn.itemId)) {
      previousGearOf(player)[item.gearSlot] = worn.itemId;
      if (typeof core.saveNow === "function") core.saveNow();
    }

    const playerId = player.id;
    /** @param {any} error */
    const done = (error) => {
      if (!player.connected || player.id !== playerId) return;
      if (error) {
        gearReply(player, `Nao foi possivel vestir ${item.name} (${error.code || error.message || "erro"}).`, false);
      } else {
        gearReply(player, `Voce vestiu ${item.name}.`, true);
        cleanupCatalogGear(player, item.gearId);
      }
      notifyGearChanged(player);
    };

    if (nativeOwnedCount(player, item.gearId) > 0) {
      player.gear.equip(item.gearId, { expectedSlot: item.gearSlot }, done);
    } else {
      player.inventory.give(item.gearId, 1, { identified: true, equipped: true }, done);
    }
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao vestir ${item.id}.`, error);
    return { ok: false, message: `Nao foi possivel vestir ${item.name} agora.` };
  }

  return { ok: true, message: `Vestindo ${item.name}...` };
}

/**
 * A roupa saiu do inventario RP (descarte): tira do corpo se estiver vestida.
 * @param {Player} player
 * @param {CatalogItem} item
 */
function releaseGear(player, item) {
  if (!item || item.effect !== "gear") return;
  if (ownedOf(player, item.id) > 0) return;
  try {
    if (isGearWorn(player, item)) takeOffGear(player, item, true);
    else cleanupCatalogGear(player);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao recolher ${item.id}.`, error);
  }
}

/** Capa do uniforme: o jogo pinta o forro com as cores da casa do jogador. */
const HOUSE_ROBE_ITEM = "roupa_back_001";
/** Capa neutra de aluno (sem casa), vendida na loja de roupas de Hogsmeade. */
const STUDENT_ROBE_ITEM = "roupa_back_070";

/**
 * Cerimonia de Selecao: entrega e veste a capa do uniforme (o forro sai na cor
 * da casa nova) e recolhe a capa neutra de aluno, do inventario RP e do corpo.
 * Chame depois de gravar a casa do jogador.
 * @param {Player} player
 * @returns {boolean} false se a capa do uniforme nao estiver no catalogo
 */
function dressSortedStudent(player) {
  const robe = itemById(HOUSE_ROBE_ITEM);
  if (!robe || robe.effect !== "gear" || !robe.gearId || !robe.gearSlot) return false;
  const neutral = itemById(STUDENT_ROBE_ITEM);

  if (ownedOf(player, robe.id) < 1) core.addItem(player, robe.id, 1);

  /**
   * Tira a capa neutra do inventario RP. Com takeOff, tambem a tira do corpo
   * se ela ainda estiver vestida; sem, so recolhe as pecas soltas (a capa da
   * casa acabou de ocupar o lugar dela e o relatorio do jogo pode estar velho).
   * @param {boolean} takeOff
   */
  const dropNeutral = (takeOff) => {
    if (!neutral) return;
    const count = ownedOf(player, neutral.id);
    if (count > 0) core.removeItem(player, neutral.id, count);
    try {
      const esc = /** @type {any} */ (Imports.get("hcrp-escmenu")?.escmenu);
      if (esc && typeof esc.clearItemFromShortcuts === "function") esc.clearItemFromShortcuts(player, neutral.id);
    } catch {
      // hcrp-escmenu pode nao estar ativo.
    }
    if (takeOff) releaseGear(player, neutral);
  };

  if (isGearWorn(player, robe)) {
    dropNeutral(true);
    notifyGearChanged(player);
    return true;
  }

  // Guarda a roupa propria do jogador (nao as da loja), como ao vestir pelo inventario.
  const worn = wornGearOf(player, robe.gearSlot);
  if (worn && worn.itemId && !isCatalogGear(worn.itemId)) {
    previousGearOf(player)[robe.gearSlot] = worn.itemId;
    if (typeof core.saveNow === "function") core.saveNow();
  }

  const playerId = player.id;
  /** @param {any} error */
  const done = (error) => {
    if (!player.connected || player.id !== playerId) return;
    if (error) {
      gearReply(player, `Nao foi possivel vestir ${robe.name} (${error.code || error.message || "erro"}). Ela esta no seu inventario.`, false);
      dropNeutral(true);
    } else {
      gearReply(player, `Voce vestiu ${robe.name}, com as cores da sua casa.`, true);
      dropNeutral(false);
      cleanupCatalogGear(player, robe.gearId);
    }
    notifyGearChanged(player);
  };

  try {
    if (nativeOwnedCount(player, robe.gearId) > 0) {
      player.gear.equip(robe.gearId, { expectedSlot: robe.gearSlot }, done);
    } else {
      player.inventory.give(robe.gearId, 1, { identified: true, equipped: true }, done);
    }
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao vestir a capa da casa em ${player.nickname}.`, error);
    dropNeutral(true);
    notifyGearChanged(player);
  }
  return true;
}

/**
 * @param {Player} player
 * @param {Player} target
 * @param {CatalogItem} item
 * @param {number} quantity
 * @returns {{ ok: boolean, message: string }}
 */
function giveItem(player, target, item, quantity) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_STACK) {
    return { ok: false, message: "Quantidade invalida." };
  }

  if (!item.stackable && quantity > 1) {
    return { ok: false, message: `${item.name} e um item unico: entregue uma unidade por vez.` };
  }

  const qty = item.stackable ? clampInt(quantity, 1, MAX_STACK, 0) : 1;
  if (qty <= 0) {
    return { ok: false, message: "Quantidade invalida." };
  }

  const owned = ownedOf(target, item.id);
  if (owned + qty > item.maxOwned) {
    return { ok: false, message: `${target.nickname} ja atingiu o limite de ${item.name}.` };
  }

  core.addItem(target, item.id, qty);
  return { ok: true, message: `${target.nickname} recebeu ${qty}x ${item.name}.` };
}

// ---------------------------------------------------------------------------
// Comandos
// ---------------------------------------------------------------------------

/**
 * @param {Player} player
 */
function commandWallet(player) {
  const profile = core.ensureProfile(player);
  const types = Object.keys(profile.items).length;
  const totalItems = Object.values(profile.items).reduce((sum, value) => sum + (Number(value) || 0), 0);

  reply(
    player,
    `Carteira: ${profile.galleons} galeao(oes). Inventario: ${totalItems} item(ns) em ${types} tipo(s).`,
    COLOR_GOLD,
  );
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandPay(player, args) {
  const resolved = resolveTarget(player, args);
  if (!resolved) return;

  const target = resolved.target;
  if (target.id === player.id) {
    reply(player, "Voce nao pode pagar a si mesmo.", COLOR_ERROR);
    return;
  }

  const amount = Number(resolved.rest[0]);
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_TRANSFER) {
    reply(player, `Uso: /pagar <jogador> <1-${MAX_TRANSFER}>.`, COLOR_ERROR);
    return;
  }

  if (!core.transferGalleons(player, target, amount)) {
    reply(player, `Saldo insuficiente. Voce tem ${balanceOf(player)} galeao(oes).`, COLOR_ERROR);
    return;
  }

  reply(player, `Voce pagou ${amount} galeao(oes) a ${target.nickname}. Saldo: ${balanceOf(player)}.`, COLOR_TRADE);
  Chat.sendToPlayer(target, `${player.nickname} pagou ${amount} galeao(oes). Saldo: ${balanceOf(target)}.`, {
    author: "Gringotes",
    color: COLOR_TRADE,
  });

  sendShopUpdate(player);
  sendShopUpdate(target);
}

/**
 * @param {Player} player
 */
function commandInventory(player) {
  const profile = core.ensureProfile(player);
  const entries = Object.entries(profile.items).filter(([, quantity]) => Number(quantity) > 0);

  if (entries.length === 0) {
    reply(player, "Seu inventario esta vazio. Use /loja para comprar alguma coisa.", COLOR_INFO);
    return;
  }

  entries.sort((a, b) => {
    const itemA = itemById(a[0]);
    const itemB = itemById(b[0]);
    return (itemA ? itemA.name : a[0]).localeCompare(itemB ? itemB.name : b[0], "pt-BR");
  });

  reply(player, `Inventario (${entries.length} tipo(s)):`, COLOR_GOLD);

  for (const [itemId, quantity] of entries.slice(0, 20)) {
    const item = itemById(itemId);
    const name = item ? item.name : itemId;
    const suffix = item ? ` - ${item.price} galeao(oes) cada` : " - item desconhecido";
    reply(player, `- ${name} x${quantity}${suffix}`, COLOR_INFO);
  }

  if (entries.length > 20) {
    reply(player, `... e mais ${entries.length - 20} tipo(s).`, COLOR_INFO);
  }
}

/**
 * @param {Player} player
 */
function commandShop(player) {
  if (items.length === 0) {
    reply(player, "A loja esta fechada no momento: nenhum item foi carregado.", COLOR_ERROR);
    return;
  }

  openShops.delete(player.id);
  try {
    player.emit("hcrp-economy:openShop", JSON.stringify(shopPayload(player)));
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao abrir a loja geral.`, error);
  }
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandBuy(player, args) {
  const parsed = parseItemArgs(args);
  if (!parsed) {
    reply(player, "Uso: /comprar <item> [quantidade]. Veja os itens com /loja.", COLOR_ERROR);
    return;
  }

  const result = buyItem(player, parsed.item, parsed.quantity, null);
  reply(player, result.message, result.ok ? COLOR_GOLD : COLOR_ERROR);

  if (result.ok && !result.deferred) sendShopUpdate(player);
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandUse(player, args) {
  const item = findItem(args.join(" "));
  if (!item) {
    reply(player, "Uso: /usar <item>. Veja o inventario com /inventario.", COLOR_ERROR);
    return;
  }

  const result = useItem(player, item);
  reply(player, result.message, result.ok ? COLOR_INFO : COLOR_ERROR);
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandGive(player, args) {
  if (!isAdmin(player)) {
    reply(player, "Apenas administradores podem entregar itens.", COLOR_ERROR);
    return;
  }

  const resolved = resolveTarget(player, args);
  if (!resolved) return;

  const parsed = parseItemArgs(resolved.rest);
  if (!parsed) {
    reply(player, "Uso: /dar <jogador> <item> [quantidade].", COLOR_ERROR);
    return;
  }

  const result = giveItem(player, resolved.target, parsed.item, parsed.quantity);
  reply(player, result.message, result.ok ? COLOR_GOLD : COLOR_ERROR);

  if (result.ok) {
    Chat.sendToPlayer(
      resolved.target,
      `Voce recebeu ${parsed.quantity}x ${parsed.item.name} de um administrador.`,
      { author: "Gringotes", color: COLOR_GOLD },
    );
    sendShopUpdate(player);
    sendShopUpdate(resolved.target);
  }
}

// ---------------------------------------------------------------------------
// Chat commands
// ---------------------------------------------------------------------------

/**
 * Processa comandos de chat digitados no jogo.
 * @param {Player} player
 * @param {string} message
 * @param {string} command
 * @param {string[]} args
 */
Events.on("chatCommand", (player, message, command, args) => {
  if (core.isDeathLocked && core.isDeathLocked(player)) return;
  const cmd = normalize(command);

  if (cmd === "carteira") {
    commandWallet(player);
    return;
  }

  if (cmd === "pagar") {
    commandPay(player, args);
    return;
  }

  if (cmd === "loja") {
    commandShop(player);
    return;
  }

  if (cmd === "comprar") {
    commandBuy(player, args);
    return;
  }

  if (cmd === "inventario") {
    commandInventory(player);
    return;
  }

  if (cmd === "usar") {
    commandUse(player, args);
    return;
  }

  if (cmd === "dar") {
    commandGive(player, args);
    return;
  }

  // Comandos de outros resources: quem responde "desconhecido" e o hcrp-commands.
});

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  started = true;
  warnedVendorIds.clear();
  openShops.clear();
  loadCatalog();
  loadCreatureItems();
  loadVendors();
  loadVendorPositions();
  destroyAllVendors();
  spawnAllVendors();
  broadcastVendors();
  console.log(
    `[${RESOURCE_NAME}] pronto. ${vendors.length} vendedor(es), ${items.length} item(ns). Use /loja ou converse com um vendedor.`,
  );

  // Criaturas: liga os encontros de rosto do Overland (magos negros, lobos,
  // aranhas, troll e outros) para rodar no servidor e todos os jogadores
  // encontrarem as mesmas criaturas pelo mapa.
  try {
    const encounterPolicy = World.setEncounterPolicy("server");
    console.log(`[${RESOURCE_NAME}] encounter policy "server" aplicado: ${encounterPolicy}.`);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao aplicar o encounter policy "server".`, error);
  }

  try {
    WorldEvents.setEnabled(true);
    WorldEvents.setCooldownHours(0);
    console.log(`[${RESOURCE_NAME}] world events de encontros ligados.`);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao ligar os world events de encontros.`, error);
  }
});

Events.on("playerConnected", (player) => {
  if (!started) return;
  setTimeout(() => {
    if (!started || !player.connected) return;
    sendVendors(player);
  }, 1500);
});

Events.on("playerDisconnected", (player) => {
  openShops.delete(player.id);
  const salon = salonSessions.get(player.id);
  if (salon && salon.timer) clearTimeout(salon.timer);
  salonSessions.delete(player.id);
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  started = false;
  destroyAllVendors();
  openShops.clear();
  warnedVendorIds.clear();
});

// Interacao com um vendedor fisico, enviada pelo cliente.
Events.onClient("hcrp-economy:vendorInteract", (player, payload) => {
  if (core.isDeathLocked && core.isDeathLocked(player)) return;
  try {
    if (!payload || typeof payload !== "object") return;
    const data = /** @type {{ vendorId?: unknown }} */ (payload);
    if (typeof data.vendorId !== "string") return;

    const vendor = vendorById(data.vendorId);
    if (!vendor) {
      sendShopError(player, "Vendedor nao encontrado.");
      return;
    }
    openVendorShop(player, vendor, false);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao abrir a loja do vendedor.`, error);
    sendShopError(player, "Erro interno ao abrir a loja.");
  }
});

// Posicoes capturadas do cliente via World.scheduledEntities().
Events.onClient("hcrp-economy:vendorPositions", (player, payload) => {
  try {
    handleVendorPositions(player, payload);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao receber posicoes de vendedores.`, error);
  }
});

// O jogador fechou a Web View.
Events.onClient("hcrp-economy:shopClosed", (player) => {
  openShops.delete(player.id);
});

// Compra feita pela Web View da loja.
Events.onClient("hcrp-economy:buy", (player, payload) => {
  if (core.isDeathLocked && core.isDeathLocked(player)) return;
  try {
    if (!payload || typeof payload !== "object") {
      sendShopError(player, "Pedido de compra invalido.");
      return;
    }

    const data = /** @type {{ itemId?: unknown, quantity?: unknown, vendorId?: unknown }} */ (payload);
    if (typeof data.itemId !== "string") {
      sendShopError(player, "Item invalido.");
      return;
    }

    const item = itemById(data.itemId);
    if (!item) {
      sendShopError(player, "Item nao encontrado na loja.");
      return;
    }

    let context = null;
    if (typeof data.vendorId === "string" && data.vendorId) {
      const vendor = vendorById(data.vendorId);
      if (!vendor) {
        sendShopError(player, "Vendedor nao encontrado.");
        return;
      }
      if (!vendorEntities.has(vendor.id) || !vendorPositions.has(vendor.id)) {
        sendShopError(player, "Este vendedor esta indisponivel agora.");
        return;
      }
      if (vendorDistance(player, vendor) > VENDOR_INTERACT_RANGE) {
        sendShopError(player, "Voce se afastou demais do vendedor.");
        return;
      }
      context = shopContextOf(vendor);
      openShops.set(player.id, context);
    }

    const quantity = typeof data.quantity === "number" ? Math.trunc(data.quantity) : 1;
    const result = buyItem(player, item, quantity, context);

    if (!result.ok) {
      sendShopError(player, result.message);
      return;
    }

    reply(player, result.message, COLOR_GOLD);
    if (!result.deferred) sendShopUpdate(player);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao processar compra da loja.`, error);
    sendShopError(player, "Erro interno ao processar a compra.");
  }
});

// Venda feita pela Web View de uma loja que compra (ex.: itens de criaturas).
Events.onClient("hcrp-economy:sell", (player, payload) => {
  if (core.isDeathLocked && core.isDeathLocked(player)) return;
  try {
    if (!payload || typeof payload !== "object") {
      sendShopError(player, "Pedido de venda invalido.");
      return;
    }
    const data = /** @type {{ itemId?: unknown, quantity?: unknown, vendorId?: unknown }} */ (payload);
    if (typeof data.itemId !== "string" || typeof data.vendorId !== "string") {
      sendShopError(player, "Pedido de venda invalido.");
      return;
    }
    const vendor = vendorById(data.vendorId);
    if (!vendor || vendor.kind !== "sell") {
      sendShopError(player, "Este vendedor nao compra itens.");
      return;
    }
    if (!vendorEntities.has(vendor.id) || !vendorPositions.has(vendor.id)) {
      sendShopError(player, "Este vendedor esta indisponivel agora.");
      return;
    }
    if (vendorDistance(player, vendor) > VENDOR_INTERACT_RANGE) {
      sendShopError(player, "Voce se afastou demais do vendedor.");
      return;
    }
    openShops.set(player.id, shopContextOf(vendor));
    sellItem(player, vendor, data.itemId, data.quantity);
  } catch (error) {
    pendingSales.delete(player.id);
    console.error(`[${RESOURCE_NAME}] Falha ao processar venda.`, error);
    sendShopError(player, "Erro interno ao processar a venda.");
  }
});

// ---------------------------------------------------------------------------
// Criaturas e encontros
// ---------------------------------------------------------------------------

/**
 * Um encontro de mundo com criatura comecou: avisa todos os clientes para
 * colocarem um marcador/alerta no mapa e no minimapa.
 * @param {string} spotId
 * @param {string} kind
 */
function handleWorldEventStarted(spotId, kind) {
  let spot = null;
  try {
    spot = WorldEvents.get(spotId);
  } catch {
    // Spot desconhecido: avisa mesmo assim.
  }

  const payload = JSON.stringify({
    type: "started",
    spotId,
    kind,
    x: spot ? spot.x : 0,
    y: spot ? spot.y : 0,
    z: spot ? spot.z : 0,
  });

  try {
    Events.emitAllClients("hcrp-economy:creatureEvent", payload);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao avisar o evento de criatura ${spotId}.`, error);
  }

  try {
    Chat.sendToAll(`Uma criatura se aproxima: ${kind}.`, { author: "Hagrid", color: COLOR_ERROR });
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao aviar o alerta de criatura ${spotId}.`, error);
  }
}

Events.on("worldEventStarted", (spotId, kind) => {
  handleWorldEventStarted(spotId, kind);
});

Events.on("worldEventCleared", (spotId) => {
  try {
    Events.emitAllClients("hcrp-economy:creatureEvent", JSON.stringify({ type: "cleared", spotId }));
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao avisar o fim do encontro ${spotId}.`, error);
  }
});

Events.on("worldEventEnded", (spotId) => {
  try {
    Events.emitAllClients("hcrp-economy:creatureEvent", JSON.stringify({ type: "cleared", spotId }));
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao avisar o fim do encontro ${spotId}.`, error);
  }
});

// ---------------------------------------------------------------------------
// API para outros resources
// ---------------------------------------------------------------------------

Exports.register("economy", {
  getCatalog: () => items.map((item) => ({ ...item })),
  getBalance: (player) => balanceOf(player),
  getOwned: (player, itemId) => ownedOf(player, String(itemId)),
  getVendors: () =>
    vendors.map((vendor) => ({
      id: vendor.id,
      label: vendor.label,
      shop: vendor.shop,
      shopName: vendor.shopName,
      entityId: vendorPromptEntityId(vendor),
    })),
  buy: (player, itemId, quantity = 1) => {
    const item = itemById(String(itemId));
    if (!item) return { ok: false, message: "Item nao encontrado.", balance: balanceOf(player) };
    return buyItem(player, item, quantity, null);
  },
  use: (player, itemId) => {
    const item = itemById(String(itemId));
    if (!item) return { ok: false, message: "Item nao encontrado." };
    return useItem(player, item);
  },
  /** Roupa: nome do icone (icons/gear/<nome>.webp) na cor da casa do jogador. */
  gearIcon: (player, itemId) => {
    const item = itemById(String(itemId));
    return item ? gearIconFile(item, core.ensureProfile(player).house) : "";
  },
  /** Roupa: se o jogador esta com a peca vestida. */
  isWorn: (player, itemId) => isGearWorn(player, itemById(String(itemId))),
  /** Roupa: tira do corpo a peca que saiu do inventario RP. */
  releaseGear: (player, itemId) => releaseGear(player, itemById(String(itemId))),
  /** Cerimonia de Selecao: veste a capa do uniforme (cor da casa) e recolhe a capa neutra de aluno. */
  dressSortedStudent: (player) => dressSortedStudent(player),
});
