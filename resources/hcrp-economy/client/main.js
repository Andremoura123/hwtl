/**
 * hcrp-economy (cliente)
 * ------------------------------------------------------------------
 * Abre a loja em Web View e faz a ponte com o servidor.
 * Nenhum preco ou saldo e decidido aqui.
 *
 * Vendedores:
 *   - recebe a lista de vendedores fisicos do servidor;
 *   - captura a posicao dos vendedores nativos via
 *     World.scheduledEntities() e devolve ao servidor;
 *   - exclui o nativo substituido com World.setPopulationExclusions;
 *   - mostra o prompt F no NPC mais proximo e pede a loja ao servidor.
 */

// DEBUG: Log imediato ao carregar o resource
console.log("[HCRP-ECONOMY] Cliente carregado - iniciando...");

const RESOURCE_NAME = "hcrp-economy";
const UI_URL = "fw://resources/hcrp-economy/ui/index.html";

const VENDOR_PROMPT_RANGE = 350;
/** Altura do prompt "F" sobre o ponto da loja quando o vendedor e um NPC nativo (entityId 0). */
const NATIVE_HOST_PROMPT_HEIGHT_CM = 130;
const VENDOR_PROMPT_MS = 250;
const VENDOR_HARVEST_MS = 3000;
const NPC_SHOP_SCAN_RADIUS = 1500;
const VENDOR_HARVEST_REPEAT_MS = 10000;

/** @type {number|null} */
let view = null;
/** @type {unknown} */
let pendingData = null;

/**
 * @typedef {Object} VendorInfo
 * @property {string} id
 * @property {number} entityId
 * @property {string} label
 * @property {string} shop
 * @property {string} shopName
 * @property {string} prompt
 * @property {number} x
 * @property {number} y
 * @property {number} z
 */

const vendorState = {
  /** @type {VendorInfo[]} */
  vendors: [],
  /** @type {string[]} */
  excludeNames: [],
  /** @type {Array<{ id: string, nativeNames: string[], anchor: { x: number, y: number, z: number, radius: number } | null }>} */
  missing: [],
};

let vendorTimer = null;
let harvestTimer = null;
let npcTimer = null;
let nearbyVendorId = "";
let promptVendorId = "";
let lastPromptAt = 0;
let exclusionKey = "";
let lastHarvestKey = "";
let lastHarvestAt = 0;
let fBound = false;

/**
 * @param {unknown} payload
 * @returns {any}
 */
function parsePayload(payload) {
  if (typeof payload !== "string") return payload;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

function destroyView(notifyServer = true) {
  if (view !== null) {
    try {
      Web.destroyView(view);
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao fechar a loja.`, error);
    }
  }
  view = null;
  pendingData = null;
  nearbyVendorId = "";
  clearVendorPrompt();

  if (notifyServer) {
    try {
      Events.emitServer("hcrp-economy:shopClosed", {});
    } catch {
      // O servidor tambem limpa o contexto no disconnect.
    }
  }
}

/**
 * @param {unknown} data
 */
function sendData(data) {
  if (view === null) return;

  try {
    Web.emit(view, "hcrp-economy:data", data);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao atualizar a loja.`, error);
  }
}

function clearVendorPrompt() {
  if (!promptVendorId) return;
  promptVendorId = "";
  lastPromptAt = 0;
  try {
    Hud.hidePrompt();
  } catch {
    // A HUD pode nao estar pronta durante o carregamento.
  }
}

/**
 * Aplica a lista inteira de exclusoes. O runtime substitui a lista, entao
 * mandamos sempre o conjunto atual completo.
 * @param {string[]} names
 */
function applyVendorExclusions(names) {
  const clean = Array.from(
    new Set(
      (Array.isArray(names) ? names : [])
        .map((name) => String(name || "").trim())
        .filter((name) => /^[A-Za-z0-9_]{2,64}$/.test(name)),
    ),
  ).sort();

  const key = JSON.stringify(clean);
  if (key === exclusionKey) return;

  try {
    World.setPopulationExclusions({ names: clean });
    exclusionKey = key;
    console.log(
      `[${RESOURCE_NAME}] vendedores nativos excluidos: ${clean.length > 0 ? clean.join(", ") : "nenhum"}.`,
    );
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao excluir os vendedores nativos.`, error);
  }
}

/** Recolhe as posicoes dos vendedores nativos que o servidor ainda nao tem. */
function harvestVendorPositions() {
  if (vendorState.missing.length === 0) return;
  if (typeof World === "undefined" || typeof World.isReady !== "function" || !World.isReady()) return;
  if (typeof World.scheduledEntities !== "function") return;

  /** @type {Set<string>} */
  const wanted = new Set();
  const anchored = [];
  for (const missing of vendorState.missing) {
    if (missing.anchor) anchored.push(missing);
    for (const name of missing.nativeNames) {
      if (typeof name === "string" && name) wanted.add(name);
    }
  }
  if (wanted.size === 0 && anchored.length === 0) return;

  let scheduled = [];
  try {
    scheduled = World.scheduledEntities();
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Nao foi possivel ler os NPCs agendados.`, error);
    return;
  }

  const entries = [];
  for (const entity of scheduled) {
    if (!entity || !wanted.has(entity.name)) continue;
    const position = entity.position;
    if (
      !position ||
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y) ||
      !Number.isFinite(position.z)
    ) {
      continue;
    }

    entries.push({
      name: entity.name,
      x: position.x,
      y: position.y,
      z: position.z,
    });
  }

  // Vendedor sem nome conhecido: o NPC nativo mais perto do ponto do cliente (lojista primeiro).
  const othersNames = new Set(vendorState.excludeNames);
  for (const missing of anchored) {
    const anchor = missing.anchor;
    let best = null;
    let bestScore = Number.POSITIVE_INFINITY;
    for (const entity of scheduled) {
      if (!entity || typeof entity.name !== "string" || !/^[A-Za-z0-9_]{2,64}$/.test(entity.name)) continue;
      if (entity.type === "Player" || othersNames.has(entity.name) || wanted.has(entity.name)) continue;
      const position = entity.position;
      if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y) || !Number.isFinite(position.z)) continue;
      const dist = Math.hypot(position.x - anchor.x, position.y - anchor.y, position.z - anchor.z);
      if (dist > anchor.radius) continue;
      const score = entity.type === "Vendor" ? dist - 10000 : dist;
      if (score < bestScore) {
        bestScore = score;
        best = entity;
      }
    }
    if (best) {
      entries.push({ vendorId: missing.id, name: best.name, x: best.position.x, y: best.position.y, z: best.position.z });
    }
  }

  if (entries.length === 0) return;

  const key = entries
    .map((entry) => `${entry.name}:${Math.round(entry.x)}:${Math.round(entry.y)}:${Math.round(entry.z)}`)
    .sort()
    .join("|");
  const now = Date.now();
  if (key === lastHarvestKey && now - lastHarvestAt < VENDOR_HARVEST_REPEAT_MS) return;

  lastHarvestKey = key;
  lastHarvestAt = now;
  try {
    Events.emitServer("hcrp-economy:vendorPositions", { entries });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao enviar as posicoes dos vendedores.`, error);
  }
}

function startHarvest() {
  if (vendorState.missing.length === 0) {
    stopHarvest();
    return;
  }
  if (harvestTimer !== null) return;

  harvestVendorPositions();
  harvestTimer = setInterval(harvestVendorPositions, VENDOR_HARVEST_MS);
}

function stopHarvest() {
  if (harvestTimer !== null) {
    clearInterval(harvestTimer);
    harvestTimer = null;
  }
  lastHarvestKey = "";
  lastHarvestAt = 0;
}

/**
 * @returns {VendorInfo | null}
 */
function nearestVendor() {
  let localPosition = null;
  try {
    localPosition = LocalPlayer.getPosition();
  } catch {
    localPosition = null;
  }
  if (!localPosition) return null;

  let best = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const vendor of vendorState.vendors) {
    let position = null;
    if (vendor.entityId > 0) {
      try {
        position = Character.pose(vendor.entityId);
      } catch {
        position = null;
      }
    }

    const x = position ? position.x : vendor.x;
    const y = position ? position.y : vendor.y;
    const z = position ? position.z : vendor.z;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;

    const distance = Math.hypot(x - localPosition.x, y - localPosition.y, z - localPosition.z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = vendor;
    }
  }

  return bestDistance <= VENDOR_PROMPT_RANGE ? best : null;
}

function refreshVendorPrompt() {
  if (view !== null) {
    nearbyVendorId = "";
    clearVendorPrompt();
    return;
  }

  const nearest = nearestVendor();
  if (!nearest) {
    nearbyVendorId = "";
    clearVendorPrompt();
    return;
  }

  nearbyVendorId = nearest.id;
  const now = Date.now();
  if (promptVendorId === nearest.id && now - lastPromptAt < 1000) return;

  let shown = false;
  const promptText = nearest.prompt || `Abrir ${nearest.shopName || "loja"}`;
  try {
    if (nearest.entityId > 0) {
      shown = Hud.showPromptOn("character", nearest.entityId, "F", promptText, 120);
    } else {
      // Loja num NPC nativo: o prompt fica no ponto salvo da loja.
      Hud.showPrompt("F", promptText, nearest.x, nearest.y, nearest.z + NATIVE_HOST_PROMPT_HEIGHT_CM);
      shown = true;
    }
  } catch (error) {
    shown = false;
  }

  if (shown) {
    promptVendorId = nearest.id;
    lastPromptAt = now;
  } else {
    promptVendorId = "";
  }
}

function interactNearbyVendor() {
  if (deathLocked) return;
  if (view !== null) return;

  if (!nearbyVendorId) {
    refreshVendorPrompt();
  }
  if (!nearbyVendorId) return;

  try {
    Events.emitServer("hcrp-economy:vendorInteract", { vendorId: nearbyVendorId });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao pedir a loja do vendedor.`, error);
  }
}

/**
 * Varredura dos NPCs agendados perto do vendedor da loja (a area da loja).
 * Devolve os NPCs extras que estao fisicamente na mesma area.
 * @param {VendorInfo} vendor
 * @returns {Array<{ name: string, type: string, dist: number }>}
 */
function scanShopNpcs(vendor) {
  const x = Number(vendor.x) || 0;
  const z = Number(vendor.z) || 0;

  let scheduled = [];
  try {
    scheduled = World.scheduledEntities();
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Nao foi possivel ler os NPCs agendados.`, error);
    return [];
  }

  const found = [];
  const excluded = new Set(vendorState.excludeNames);
  for (const npc of scheduled) {
    if (!npc || !npc.spawned) continue;
    if (excluded.has(npc.name)) continue;
    const dx = Number(npc.position.x) - x;
    const dz = Number(npc.position.z) - z;
    const dist = Math.hypot(dx, dz);
    if (!Number.isFinite(dist) || dist > NPC_SHOP_SCAN_RADIUS) continue;
    found.push({ name: npc.name, type: npc.type, dist });
  }
  // Aplicar exclusoes apenas pelos nomes ja conhecidos, sem filtrar por tipo
  try {
    const namesToExclude = Array.from(excluded).filter((n) => n && n.length >= 2);
    if (namesToExclude.length > 0) {
      World.setPopulationExclusions({ names: namesToExclude });
    }
  } catch {
    // Ignorar se HUD nao estiver pronta
  }
  return found;
}

/**
 * Varre a loja mais proxima do jogador e, se houver NPCs extras na area,
 * exclui-os para que apenas o vendedor da loja fique ali.
 */
function checkShopNpcs() {
  if (view !== null) return;

  const nearest = nearestVendor();
  if (!nearest) {
    console.log(`[${RESOURCE_NAME}] checkShopNpcs: nearestVendor() retornou null`);
    return;
  }

  console.log(`[${RESOURCE_NAME}] checkShopNpcs: nearest vendor ${nearest.id} na loja ${nearest.shopName}`);

  let localPosition = null;
  try {
    localPosition = LocalPlayer.getPosition();
  } catch {
    localPosition = null;
  }
  if (!localPosition) return;

  const x = Number(nearest.x) || 0;
  const z = Number(nearest.z) || 0;
  const dist = Math.hypot(x - localPosition.x, z - localPosition.z);
  console.log(`[${RESOURCE_NAME}] checkShopNpcs: player dist to vendor ${Math.round(dist)}m (limite ${NPC_SHOP_SCAN_RADIUS}m)`);
  if (dist > NPC_SHOP_SCAN_RADIUS) {
    console.log(`[${RESOURCE_NAME}] checkShopNpcs: player muito longe, retornando`);
    return;
  }

  const npcs = scanShopNpcs(nearest);
  console.log(`[${RESOURCE_NAME}] checkShopNpcs: scan retornou ${npcs.length} NPC(s)`);
  if (npcs.length === 0) return;

  const extras = npcs.map((npc) => npc.name);
  console.log(`[${RESOURCE_NAME}] NPC scan na loja ${nearest.id}: ${npcs.length} NPC(s) proximo (${extras.join(", ")}).`);
  try {
    Events.emitServer("hcrp-economy:npcScan", { vendorId: nearest.id, count: npcs.length, names: extras });
    console.log(`[${RESOURCE_NAME}] checkShopNpcs: emitServer enviado`);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao enviar o scan de NPC para o servidor.`, error);
  }
  const merged = Array.from(new Set([...vendorState.excludeNames, ...extras]));
  applyVendorExclusions(merged);
  try {
    Game.notify(`A area da loja ${nearest.shopName} tem ${npcs.length} NPC(s). ${extras.join(", ")} sera(o) removido(s).`);
  } catch {
    // A HUD pode nao estar pronta.
  }
}

// Tela de morte (hcrp-death): fecha a loja e recusa abrir ate levantar.
let deathLocked = false;
Events.on("hcrp-death:locked", (value) => {
  deathLocked = Boolean(value);
  if (deathLocked && view !== null) destroyView();
});

try {
  fBound = Key.bind("f", "down", interactNearbyVendor);
} catch (error) {
  fBound = false;
  console.warn(`[${RESOURCE_NAME}] Nao foi possivel vincular a tecla F dos vendedores.`, error);
}

Events.on("hcrp-economy:vendors", (payload) => {
  const data = parsePayload(payload);
  if (!data || typeof data !== "object") return;

  const vendors = Array.isArray(data.vendors)
    ? data.vendors
        .filter(
          (vendor) =>
            vendor &&
            typeof vendor === "object" &&
            typeof vendor.id === "string" &&
            Number.isFinite(vendor.entityId),
        )
        .map((vendor) => ({
          id: vendor.id,
          entityId: Number(vendor.entityId),
          label: typeof vendor.label === "string" ? vendor.label : vendor.id,
          shop: typeof vendor.shop === "string" ? vendor.shop : "",
          shopName: typeof vendor.shopName === "string" ? vendor.shopName : "Loja",
          prompt: typeof vendor.prompt === "string" ? vendor.prompt : "Abrir loja",
          x: Number(vendor.x) || 0,
          y: Number(vendor.y) || 0,
          z: Number(vendor.z) || 0,
        }))
    : [];

  const missing = Array.isArray(data.missing)
    ? data.missing
        .filter((entry) => entry && typeof entry.id === "string" && Array.isArray(entry.nativeNames))
        .map((entry) => ({
          id: entry.id,
          nativeNames: entry.nativeNames.filter((name) => typeof name === "string" && name),
          anchor:
            entry.anchor &&
            Number.isFinite(entry.anchor.x) &&
            Number.isFinite(entry.anchor.y) &&
            Number.isFinite(entry.anchor.z)
              ? {
                  x: Number(entry.anchor.x),
                  y: Number(entry.anchor.y),
                  z: Number(entry.anchor.z),
                  radius: Number(entry.anchor.radius) || 300,
                }
              : null,
        }))
    : [];

  vendorState.vendors = vendors;
  vendorState.excludeNames = Array.isArray(data.excludeNames)
    ? data.excludeNames.filter((name) => typeof name === "string")
    : [];
  vendorState.missing = missing;

  // Inclui também os nomes dos vendedores que nao têm posicao salva
  // (arquivo vendor-positions.json ausente) na lista de exclusoes.
  if (vendorState.missing.length > 0) {
    const missingNames = vendorState.missing
      .map((m) => m.nativeNames)
      .flat()
      .filter((name) => typeof name === "string" && name);
    // Merge com excludeNames existente, sem duplicatas
    const combined = Array.from(
      new Set([...vendorState.excludeNames, ...missingNames]),
    );
    vendorState.excludeNames = combined;
  }

  for (const vendor of vendors) {
    try {
      Blips.setMarker(
        `hcrp-economy:vendor:${vendor.id}`,
        vendor.x,
        vendor.y,
        vendor.z,
        undefined,
        `${vendor.shopName || "Loja"} - ${vendor.label || vendor.id}`,
        true,
        false,
      );
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] Falha ao colocar marcador do vendedor ${vendor.id}.`, error);
    }
  }

  const currentIds = new Set(vendors.map((vendor) => vendor.id));
  if (nearbyVendorId && !currentIds.has(nearbyVendorId)) nearbyVendorId = "";
  if (promptVendorId && !currentIds.has(promptVendorId)) clearVendorPrompt();

  applyVendorExclusions(vendorState.excludeNames);
  startHarvest();
});

// Alertas de criaturas (encontros do jogo) via marcador no mapa e no minimapa.
Events.on("hcrp-economy:creatureEvent", (payload) => {
  const data = parsePayload(payload);
  if (!data || typeof data !== "object") return;

  const type = String(data.type || "");
  const spotId = String(data.spotId || "");
  if (!spotId) return;

  const key = `hcrp-economy:creature:${spotId}`;
  const alertKey = `hcrp-economy:creature-alert:${spotId}`;

  if (type === "started") {
    try {
      Blips.setMarker(key, Number(data.x) || 0, Number(data.y) || 0, Number(data.z) || 0, undefined, `Criatura: ${data.kind || "desconhecida"}`, true, false);
      Blips.setCircle(alertKey, Number(data.x) || 0, Number(data.y) || 0, Number(data.z) || 0, 30);
      Blips.pulseCircle(alertKey, true);
      Game.notify(`Uma criatura se aproxima: ${data.kind || "desconhecida"}.`);
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] Falha ao colocar o marcador da criatura ${spotId}.`, error);
    }
    return;
  }

  try {
    Blips.remove(key);
    Blips.remove(alertKey);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao remover o marcador da criatura ${spotId}.`, error);
  }
});

Events.on("hcrp-economy:openShop", (payload) => {
  if (deathLocked) return;
  pendingData = parsePayload(payload);

  if (view !== null) {
    sendData(pendingData);
    return;
  }

  try {
    view = Web.createView(UI_URL, { focus: true, zIndex: 120 });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel abrir a loja.`, error);
    Game.notify("Nao foi possivel abrir a loja. Tente novamente.");
    view = null;
    return;
  }

  clearVendorPrompt();

  Web.on(view, "hcrp-economy:ready", () => {
    sendData(pendingData);
  });

  Web.on(view, "hcrp-economy:buy", (rawPayload) => {
    const payload = parsePayload(rawPayload);
    if (!payload || typeof payload !== "object") return;

    const data = /** @type {{ itemId?: unknown, quantity?: unknown, vendorId?: unknown }} */ (payload);
    if (typeof data.itemId !== "string") return;

    const quantity = typeof data.quantity === "number" ? Math.trunc(data.quantity) : 1;
    const vendorId = typeof data.vendorId === "string" ? data.vendorId : "";
    Events.emitServer("hcrp-economy:buy", { itemId: data.itemId, quantity, vendorId });
  });

  // Loja de compra (ex.: itens de criaturas): o servidor confere tudo.
  Web.on(view, "hcrp-economy:sell", (rawPayload) => {
    const payload = parsePayload(rawPayload);
    if (!payload || typeof payload !== "object") return;

    const data = /** @type {{ itemId?: unknown, quantity?: unknown, vendorId?: unknown }} */ (payload);
    if (typeof data.itemId !== "string") return;

    const quantity = typeof data.quantity === "number" ? Math.trunc(data.quantity) : 1;
    const vendorId = typeof data.vendorId === "string" ? data.vendorId : "";
    Events.emitServer("hcrp-economy:sell", { itemId: data.itemId, quantity, vendorId });
  });

  Web.on(view, "hcrp-economy:close", () => {
    destroyView(true);
  });
});

Events.on("hcrp-economy:shopUpdate", (payload) => {
  pendingData = parsePayload(payload);
  sendData(pendingData);
});

Events.on("hcrp-economy:shopError", (payload) => {
  const data = parsePayload(payload);
  if (view !== null) {
    try {
      Web.emit(view, "hcrp-economy:error", data);
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao mostrar o erro da loja.`, error);
    }
  }

  if (data && typeof data === "object") {
    const message = /** @type {{ message?: unknown }} */ (data).message;
    if (typeof message === "string") Game.notify(message);
  }
});

// Mantem o prompt alinhado ao NPC mais proximo sem depender de eventos do jogo.
if (vendorTimer !== null) clearInterval(vendorTimer);
vendorTimer = setInterval(refreshVendorPrompt, VENDOR_PROMPT_MS);

// NPC scan removido - timer desativado para evitar conflitos com NPCs nativos.
// checkShopNpcs e npcTimer foram removidos para impedir varreduras automáticas.

/**
 * Escaneia NPCs próximos e aplica exclusoes.
 * Função removida para evitar remocao acidental de NPCs nativos.
 */
function checkShopNpcs() {
  // Removido intencionalmente - scan de NPCs desativado.
  return;
}

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  if (vendorTimer !== null) {
    clearInterval(vendorTimer);
    vendorTimer = null;
  }
  // npcTimer removido - scan de NPCs desativado
  stopHarvest();
  destroyView(false);
  clearVendorPrompt();

  if (fBound) {
    try {
      Key.unbind("f", "down", interactNearbyVendor);
    } catch {
      // O runtime tambem remove os binds ao parar.
    }
    fBound = false;
  }

  try {
    World.setPopulationExclusions({ names: [] });
  } catch {
    // O runtime limpa as exclusoes ao parar o resource.
  }

  vendorState.vendors = [];
  vendorState.excludeNames = [];
  vendorState.missing = [];
  exclusionKey = "";
});
