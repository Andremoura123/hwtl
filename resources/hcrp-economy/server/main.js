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
const CAPTURED_POSITIONS_FILE = path.join(DATA_DIR, "captured-positions.json");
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
 * @property {"heal"|"message"|"none"|"potion"|"wand"|"broom"|"mount"|"native"} effect
 * @property {string} effectText
 * @property {string} potionEffect
 * @property {number} potionSeconds
 * @property {string} wandStyle
 * @property {number} broomTier
 * @property {"broom"|"flying"|""} mountKind Item de montaria: vassoura ou montaria voadora
 * @property {string} mountId Id nativo da montaria voadora (ex.: HippogriffMount)
 * @property {string} nativeIcon Icone do jogo (arquivo em hcrp-escmenu/ui/icons/native, sem .png)
 * @property {string} nativeItemId Item do jogo entregue na compra (effect "native")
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
 */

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
        entry.effect === "native"
          ? entry.effect
          : "none";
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
        entry.stackable !== false && effect !== "wand" && effect !== "broom" && effect !== "mount" && effect !== "native";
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

      if (nativeNames.length === 0) {
        console.warn(`[${RESOURCE_NAME}] vendedor ${id}: sem nativeNames; a captura automatica nao funciona.`);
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
    if (!fs.existsSync(VENDOR_POSITIONS_FILE)) return;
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
 * Grava uma posicao capturada do jogador num arquivo separado, sem mover o
 * vendedor. Serve para o admin informar coordenadas exatas ao desenvolvedor.
 * @param {string} label
 * @param {{ x: number, y: number, z: number, yaw: number, areaId: string }} transform
 * @returns {boolean}
 */
function saveCapturedPosition(label, transform) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    let payload = { version: 1, positions: {} };
    if (fs.existsSync(CAPTURED_POSITIONS_FILE)) {
      try {
        const raw = JSON.parse(fs.readFileSync(CAPTURED_POSITIONS_FILE, "utf8"));
        if (raw && typeof raw === "object" && raw.positions && typeof raw.positions === "object") {
          payload = raw;
        }
      } catch {
        // Arquivo corrompido: recomeca.
      }
    }
    payload.positions[label] = {
      x: transform.x,
      y: transform.y,
      z: transform.z,
      yaw: normalizeYaw(transform.yaw),
      areaId: transform.areaId,
      capturedAt: new Date().toISOString(),
    };
    fs.writeFileSync(CAPTURED_POSITIONS_FILE, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar a posicao capturada.`, error);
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
  return position && position.nativeName ? position.nativeName : vendor.nativeNames[0] || vendor.characterId;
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
    character = Character.create(key, vendor.characterId, options);
  } catch (error) {
    if (!warnedVendorIds.has(`${vendor.id}:native`)) {
      warnedVendorIds.add(`${vendor.id}:native`);
      console.warn(
        `[${RESOURCE_NAME}] Character.create recusou ${vendor.characterId} para ${vendor.id}; usando fallback.`,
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
      missing.push({ id: vendor.id, nativeNames: vendor.nativeNames });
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
    if (!name) continue;

    const vendor = vendors.find((candidate) =>
      candidate.nativeNames.some((nativeName) => normalize(nativeName) === normalize(name)),
    );
    if (!vendor || vendorPositions.has(vendor.id)) continue;

    const x = finiteNumber(entry.x, Number.NaN);
    const y = finiteNumber(entry.y, Number.NaN);
    const z = finiteNumber(entry.z, Number.NaN);
    if (!isCoordinate(x) || !isCoordinate(y) || !isCoordinate(z)) continue;

    const transform = playerTransform(player);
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

// ---------------------------------------------------------------------------
// Lojas e validacao
// ---------------------------------------------------------------------------

/**
 * @param {Player} player
 * @param {CatalogItem} item
 * @returns {string}
 */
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
    if (!style) return 0;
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
 * @param {Player} player
 */
function sendShopUpdate(player) {
  const context = openShops.get(player.id) || null;
  try {
    player.emit("hcrp-economy:shopUpdate", JSON.stringify(shopPayload(player, context)));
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

  const context = shopContextOf(vendor);
  openShops.set(player.id, context);
  try {
    player.emit("hcrp-economy:openShop", JSON.stringify(shopPayload(player, context)));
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
    if (currentStyle && currentStyle === style) {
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
        Chat.sendToPlayer(player, `${item.name} agora e a sua varinha. ${item.effectText}`.trim(), {
          author: "Gringotes",
          color: COLOR_GOLD,
        });
      }

      sendShopUpdate(player);
    };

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

/**
 * Gera o proximo rotulo automatico (pos_1, pos_2, ...) olhando o arquivo de
 * capturas existente.
 * @returns {string}
 */
function nextCaptureLabel() {
  try {
    if (fs.existsSync(CAPTURED_POSITIONS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(CAPTURED_POSITIONS_FILE, "utf8"));
      const positions = raw && typeof raw === "object" && raw.positions ? raw.positions : {};
      let max = 0;
      for (const key of Object.keys(positions)) {
        const match = /^pos_(\d+)$/.exec(key);
        if (match) max = Math.max(max, Number(match[1]));
      }
      return `pos_${max + 1}`;
    }
  } catch {
    // Arquivo corrompido ou ausente: comeca do zero.
  }
  return "pos_1";
}

/**
 * Captura a posicao atual do jogador e a salva num arquivo de leitura, sem
 * mover nenhum vendedor. Uso: /pos [vendedor|rotulo]. Sem argumento gera
 * pos_1, pos_2, ... e abre a janela com o botao Copiar.
 * @param {Player} player
 * @param {string[]} args
 */
function commandCapturePosition(player, args) {
  if (!isAdmin(player)) {
    reply(player, "Apenas administradores podem capturar posicoes.", COLOR_ERROR);
    return;
  }

  const requested = args[0] ? normalize(args[0]) : "";
  const vendor = requested ? vendorById(requested) : null;
  const label = vendor ? vendor.id : requested || nextCaptureLabel();
  const transform = playerTransform(player);
  if (!transform) {
    reply(player, "Nao foi possivel ler a sua posicao agora. Tente de novo em alguns segundos.", COLOR_ERROR);
    return;
  }

  if (!saveCapturedPosition(label, transform)) {
    reply(player, "Falha ao salvar a posicao no servidor.", COLOR_ERROR);
    return;
  }

  const x = Number(transform.x);
  const y = Number(transform.y);
  const z = Number(transform.z);
  const yaw = normalizeYaw(transform.yaw);
  const payload = { label, x, y, z, yaw, areaId: transform.areaId };

  try {
    player.emit("hcrp-economy:showPosition", JSON.stringify(payload));
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao abrir a janela de captura de posicao.`, error);
  }

  reply(player, `Posicao ${label} capturada: x=${x.toFixed(2)} y=${y.toFixed(2)} z=${z.toFixed(2)} yaw=${yaw.toFixed(2)} area=${transform.areaId}`, COLOR_GOLD);
  reply(player, "Use o botao Copiar na janela para copiar as coordenadas.", COLOR_INFO);
  if (vendor) {
    reply(player, `Para aplicar direto: /vendedor posicionar ${vendor.id}`, COLOR_INFO);
  }
  console.log(`[${RESOURCE_NAME}] POSICAO ${label} ${JSON.stringify(payload)}`);
}

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandVendor(player, args) {
  if (!isAdmin(player)) {
    reply(player, "Apenas administradores podem gerenciar vendedores.", COLOR_ERROR);
    return;
  }

  const action = normalize(args[0] || "listar");
  const vendor = args[1] ? vendorById(args[1]) : null;

  if (action === "listar" || action === "") {
    reply(player, `Vendedores (${vendors.length}):`, COLOR_GOLD);
    for (const entry of vendors) {
      const position = vendorPositions.get(entry.id);
      const entity = vendorEntities.get(entry.id);
      const status = entity ? `entidade #${entity.id}` : position ? "sem entidade" : "sem posicao";
      const coords = position
        ? `(${Math.round(position.x)}, ${Math.round(position.y)}, ${Math.round(position.z)})`
        : "-";
      reply(
        player,
        `- ${entry.id}: ${entry.shopName} | ${status} | ${coords} | nativo ${replacedNativeName(entry)}`,
        COLOR_INFO,
      );
    }
    return;
  }

  if (action === "colher") {
    sendVendors(player);
    reply(player, "Captura solicitada ao seu cliente. Os vendedores nativos encontrados serao gravados.", COLOR_INFO);
    return;
  }

  if (action === "recarregar") {
    loadCatalog();
    loadVendors();
    loadVendorPositions();
    destroyAllVendors();
    const spawned = spawnAllVendors();
    broadcastVendors();
    reply(player, `Catalogo e vendedores recarregados. ${spawned} vendedor(es) ativo(s).`, COLOR_GOLD);
    return;
  }

  if (!vendor) {
    reply(player, "Informe um vendedor valido: " + vendors.map((entry) => entry.id).join(", ") + ".", COLOR_ERROR);
    return;
  }

  if (action === "posicionar") {
    const transform = playerTransform(player);
    if (!transform) {
      reply(player, "Nao foi possivel ler a sua posicao.", COLOR_ERROR);
      return;
    }

    vendorPositions.set(vendor.id, {
      x: transform.x,
      y: transform.y,
      z: transform.z,
      yaw: normalizeYaw(transform.yaw),
      areaId: transform.areaId,
      nativeName: replacedNativeName(vendor),
      capturedAt: new Date().toISOString(),
    });
    saveVendorPositions();
    spawnVendor(vendor);
    broadcastVendors();
    reply(player, `Posicao de ${vendor.id} gravada e vendedor reposicionado.`, COLOR_GOLD);
    return;
  }

  if (action === "girar") {
    const current = vendorPositions.get(vendor.id);
    if (!current) {
      reply(player, `O vendedor ${vendor.id} ainda nao tem posicao.`, COLOR_ERROR);
      return;
    }

    const yaw = Number(args[2]);
    if (!Number.isFinite(yaw)) {
      reply(player, "Uso: /vendedor girar <id> <graus>.", COLOR_ERROR);
      return;
    }

    current.yaw = normalizeYaw(yaw);
    current.capturedAt = new Date().toISOString();
    saveVendorPositions();
    spawnVendor(vendor);
    broadcastVendors();
    reply(player, `Yaw de ${vendor.id} ajustado para ${current.yaw} graus.`, COLOR_GOLD);
    return;
  }

  if (action === "abrir") {
    openVendorShop(player, vendor, true);
    reply(player, `Abrindo a loja de ${vendor.label}.`, COLOR_GOLD);
    return;
  }

  reply(
    player,
    "Uso: /vendedor <listar|colher|recarregar|posicionar|girar|abrir> [id] [graus].",
    COLOR_ERROR,
  );
}

/**
 * Limpa todos os NPCs nativos ao redor do jogador e spawna nossos vendedores.
 * Use este comando se os vendedores nativos estiverem tomando o lugar dos nossos.
 * @param {Player} player
 * @param {string[]} args
 */
function commandLimparNPCs(player, args) {
  try {
    // 1. Definir exclusoes de popolazione para todos os nomes nativos dos nossos vendedores
    const allNativeNames = [];
    for (const vendor of vendors) {
      if (vendor.nativeNames && vendor.nativeNames.length > 0) {
        vendor.nativeNames.forEach((name) => allNativeNames.push(name));
      }
      // Se tem posicao salva, usa o nome nativo da posicao
      const position = vendorPositions.get(vendor.id);
      if (position && position.nativeName) {
        allNativeNames.push(position.nativeName);
      }
    }

    // Remover duplicatas e filtrar nomes validos
    const uniqueNames = Array.from(
      new Set(allNativeNames.map((n) => String(n).trim()).filter((n) => n && n.length >= 2)),
    );

    if (uniqueNames.length > 0) {
      World.setPopulationExclusions({ names: uniqueNames });
      console.log(
        `[${RESOURCE_NAME}] Exclusoes de população aplicadas: ${uniqueNames.join(", ")}`,
      );
    }

    // 2. Spawnar todos os nossos vendedores nas posicoes conhecidas
    let spawned = 0;
    const missing = [];

    for (const vendor of vendors) {
      const position = vendorPositions.get(vendor.id);
      if (!position) {
        missing.push(vendor.id);
        continue;
      }

      // Mesma rotina do spawn normal (respeita vendedores com NPC nativo).
      if (spawnVendor(vendor)) spawned += 1;
    }

    // Broadcast a lista atualizada para todos os jogadores
    broadcastVendors();

    // Reply ao jogador
    const msg = `Limpeza concluída: ${spawned} vendedor(es) nosso(s) reposicionado(s).${missing.length > 0 ? ` ${missing.length} vendedor(es) nao tiveram posicao salva.` : ""}`;
    reply(player, msg, COLOR_GOLD);

  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Erro no comando /limparnpcs.`, error);
    reply(player, "Ocorreu um erro ao limpar NPCs. Veja o console para mais detalhes.", COLOR_ERROR);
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

  if (cmd === "pos" || cmd === "local" || cmd === "coordenadas") {
    commandCapturePosition(player, args);
    return;
  }

  if (cmd === "vendedor" || cmd === "vendedores") {
    commandVendor(player, args);
    return;
  }

  if (cmd === "limparnpcs" || cmd === "limpar_npcs" || cmd === "limpar-npcs") {
    commandLimparNPCs(player, args);
    return;
  }

  if (cmd === "criatura" || cmd === "criaturas") {
    commandCreature(player, args);
    return;
  }

  // Comandos de outros resources: quem responde "desconhecido" e o hcrp-commands.
});

/**
 * @param {Player} player
 * @param {string[]} args
 */
function commandCreature(player, args) {
  const action = normalize(args[0] || "status");

  if (action === "status") {
    let spots = [];
    try {
      spots = WorldEvents.getAll();
    } catch (error) {
      reply(player, "Nao foi possivel ler os spots de encontros.", COLOR_ERROR);
      return;
    }

    reply(player, `Encontros de mundo (${spots.length}):`, COLOR_GOLD);
    for (const spot of spots) {
      const kinds = Array.isArray(spot.kinds) ? spot.kinds.join(", ") : "-";
      reply(
        player,
        `- ${spot.id}: ${spot.state} | ${kinds} | inimigos ${spot.npcs ? spot.npcs.length : 0}`,
        COLOR_INFO,
      );
    }
    return;
  }

  if (action === "spawnar") {
    const kind = args[0] ? String(args[0]).trim().toUpperCase() : "";
    let spots = [];
    try {
      spots = WorldEvents.getAll();
    } catch (error) {
      reply(player, "Nao foi possivel ler os spots de encontros.", COLOR_ERROR);
      return;
    }

    let spot = null;
    if (kind) {
      spot =
        spots.find((candidate) => Array.isArray(candidate.kinds) && candidate.kinds.some((k) => String(k).includes(kind))) ||
        null;
      if (!spot) {
        reply(player, `Nenhum spot de encontro com o tipo "${args[0]}".`, COLOR_ERROR);
        return;
      }
    } else {
      const transform = playerTransform(player);
      const center = transform ? { x: transform.x, y: transform.y, z: transform.z } : null;
      spot =
        spots
          .filter((candidate) => candidate.state !== "active")
          .sort((a, b) => {
            if (!center) return 0;
            return Math.hypot(a.x - center.x, a.y - center.y, a.z - center.z) - Math.hypot(b.x - center.x, b.y - center.y, b.z - center.z);
          })[0] || null;
      if (!spot) {
        reply(player, "Nao ha spots de encontro disponiveis agora.", COLOR_INFO);
        return;
      }
    }

    const started = WorldEvents.start(spot.id, kind || undefined);
    if (started) {
      reply(player, `Um encontro (${kind || "aleatorio"}) foi iniciado no spot ${spot.id}.`, COLOR_GOLD);
      return;
    }
    reply(player, `O encontro no spot ${spot.id} nao pode ser iniciado.`, COLOR_ERROR);
    return;
  }

  if (action === "parar") {
    const id = args[0] ? String(args[0]) : "";
    if (id) {
      const reset = WorldEvents.reset(id);
      reply(player, reset ? `O encontro ${id} foi encerrado.` : `O spot ${id} nao existe ou ja esta encerrado.`, reset ? COLOR_GOLD : COLOR_ERROR);
      return;
    }
    let resetCount = 0;
    for (const spot of WorldEvents.getAll()) {
      if (spot.state === "active") {
        if (WorldEvents.reset(spot.id)) resetCount += 1;
      }
    }
    reply(player, `Foram encerrados ${resetCount} encontro(s) ativo(s).`, COLOR_GOLD);
    return;
  }

  reply(player, "Uso: /criatura <status|spawnar|parar> [id|tipo].", COLOR_ERROR);
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  started = true;
  warnedVendorIds.clear();
  openShops.clear();
  loadCatalog();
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
});
