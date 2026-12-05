/**
 * Pagina da loja.
 * Roda dentro da Web View do ArcaneMP; fala com o client.js por callEvent.
 */

/**
 * @typedef {Object} ShopItem
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {number} price
 * @property {string} category
 * @property {boolean} stackable
 * @property {boolean} consumable
 * @property {number} owned
 * @property {number} maxOwned
 * @property {string} effect
 * @property {string} effectText
 * @property {string} requires
 * @property {string} requiresName
 * @property {boolean} locked
 * @property {string} lockReason
 */

/**
 * @typedef {Object} ShopData
 * @property {number} balance
 * @property {string} currency
 * @property {string[]} categories
 * @property {ShopItem[]} items
 * @property {string} vendorId
 * @property {string} shop
 * @property {string} eyebrow
 * @property {string} title
 * @property {string} subtitle
 * @property {string} description
 */

const state = {
  /** @type {ShopData} */
  data: {
    balance: 0,
    currency: "Galeoes",
    categories: [],
    items: [],
    vendorId: "",
    shop: "",
    eyebrow: "Hogsmeade",
    title: "Emporio do Beco",
    subtitle: "Pocoes, doces e bugigangas",
    description: "Pocoes, doces e bugigangas para a sua vida em Hogwarts.",
  },
  /** @type {string} */
  category: "Todos",
  /** @type {Set<string>} */
  pending: new Set(),
};

const EFFECT_LABELS = {
  heal: "Cura",
  potion: "Pocao",
  wand: "Varinha",
  broom: "Vassoura",
  message: "Consumivel",
  none: "",
};

const ITEM_ART_IDS = new Set([
  "cerveja_amanteigada",
  "doce_abelha",
  "agua_fresca",
  "pao_hogwarts",
  "suco_abobora",
  "cha_camomila",
  "chocolate_quente",
  "torta_mel",
  "torta_abobora",
  "sanduiche_banquete",
  "bolo_caldeirao",
  "pudim_natal",
  "sapos_chocolate",
  "feijoes_todos_sabores",
]);

const balanceEl = /** @type {HTMLElement} */ (document.getElementById("balance"));
const tabsEl = /** @type {HTMLElement} */ (document.getElementById("tabs"));
const gridEl = /** @type {HTMLElement} */ (document.getElementById("grid"));
const statusEl = /** @type {HTMLElement} */ (document.getElementById("status"));
const closeButton = /** @type {HTMLButtonElement} */ (document.getElementById("close"));
const eyebrowEl = /** @type {HTMLElement} */ (document.getElementById("shop-eyebrow"));
const titleEl = /** @type {HTMLElement} */ (document.getElementById("shop-title"));
const ledeEl = /** @type {HTMLElement} */ (document.getElementById("shop-lede"));

/** @type {number|null} */
let statusTimer = null;

/**
 * @param {string} message
 * @param {"info"|"success"|"error"} [kind]
 */
function setStatus(message, kind = "info") {
  statusEl.textContent = message;
  statusEl.classList.toggle("is-success", kind === "success");
  statusEl.classList.toggle("is-error", kind === "error");

  if (statusTimer !== null) {
    window.clearTimeout(statusTimer);
    statusTimer = null;
  }

  if (kind !== "info") {
    statusTimer = window.setTimeout(() => {
      statusEl.classList.remove("is-success", "is-error");
      statusEl.textContent = `Saldo: ${state.data.balance} galeao(oes).`;
      statusTimer = null;
    }, 4200);
  }
}

function renderBalance() {
  balanceEl.textContent = String(state.data.balance);
}

function renderHeader() {
  const data = state.data;
  eyebrowEl.textContent = data.eyebrow || "Hogsmeade";
  titleEl.textContent = data.title || "Emporio do Beco";

  const lede = [data.subtitle, data.description]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .filter((part, index, list) => list.indexOf(part) === index)
    .join(" - ");
  ledeEl.textContent = lede || "Pocoes, doces e bugigangas para a sua vida em Hogwarts.";
  document.title = `${titleEl.textContent} - Hogwarts RP`;
}

function renderTabs() {
  const categories = ["Todos", ...state.data.categories];
  const fragment = document.createDocumentFragment();

  for (const category of categories) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tab";
    button.textContent = category;
    button.classList.toggle("is-active", category === state.category);
    button.addEventListener("click", () => {
      state.category = category;
      renderTabs();
      renderGrid();
    });
    fragment.append(button);
  }

  tabsEl.replaceChildren(fragment);
}

/**
 * @param {ShopItem} item
 * @returns {HTMLButtonElement}
 */
function createBuyButton(item) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "buy";

  const pending = state.pending.has(item.id);
  const atLimit = item.owned >= item.maxOwned;
  const tooExpensive = item.price > state.data.balance;

  if (pending) {
    button.textContent = "Enviando...";
    button.disabled = true;
  } else if (item.locked) {
    button.textContent = "Bloqueado";
    button.disabled = true;
    if (item.lockReason) button.title = item.lockReason;
  } else if (atLimit) {
    button.textContent = item.stackable ? "Limite" : "Ja possui";
    button.disabled = true;
  } else if (tooExpensive) {
    button.textContent = "Sem saldo";
    button.disabled = true;
  } else {
    button.textContent = "Comprar";
    button.addEventListener("click", () => buy(item));
  }

  return button;
}

/**
 * @param {ShopItem} item
 * @returns {HTMLElement}
 */
function createCard(item) {
  const card = document.createElement("article");
  card.className = "card";

  const top = document.createElement("div");
  top.className = "card-top";

  const icon = document.createElement("span");
  icon.className = "icon";
  if (ITEM_ART_IDS.has(item.id)) {
    icon.classList.add("has-art");
    const art = document.createElement("img");
    art.className = "item-art";
    art.src = `icons/items/${encodeURIComponent(item.id)}.svg`;
    art.alt = "";
    art.draggable = false;
    icon.append(art);
  } else {
    icon.textContent = item.name.charAt(0).toUpperCase();
  }

  const heading = document.createElement("div");
  const name = document.createElement("h2");
  name.className = "name";
  name.textContent = item.name;

  const tags = document.createElement("div");
  tags.className = "card-tags";

  const category = document.createElement("span");
  category.className = "category";
  category.textContent = item.category;
  tags.append(category);

  const effectLabel = EFFECT_LABELS[item.effect] || "";
  if (effectLabel) {
    const badge = document.createElement("span");
    badge.className = "effect-badge";
    badge.textContent = effectLabel;
    tags.append(badge);
  }

  heading.append(name, tags);

  top.append(icon, heading);

  const description = document.createElement("p");
  description.className = "description";
  description.textContent = item.description || "Sem descricao.";

  const owned = document.createElement("div");
  owned.className = "owned";
  owned.textContent = item.stackable
    ? `No inventario: ${item.owned} / ${item.maxOwned}`
    : item.owned > 0
      ? item.effect === "wand" || item.effect === "broom"
        ? "Ja adquirido e ativo"
        : "No inventario: 1 (item unico)"
      : item.effect === "wand"
        ? "Ainda nao usa esta varinha"
        : item.effect === "broom"
          ? "Melhoria ainda nao adquirida"
          : "Ainda nao possui";

  const requirement = document.createElement("div");
  requirement.className = "requirement";
  if (item.locked && item.lockReason) {
    requirement.classList.add("is-locked");
    requirement.textContent = item.lockReason;
  } else if (item.requiresName) {
    requirement.textContent = `Requer: ${item.requiresName}`;
  } else {
    requirement.hidden = true;
  }

  const bottom = document.createElement("div");
  bottom.className = "card-bottom";

  const price = document.createElement("div");
  price.className = "price";
  price.textContent = String(item.price);
  const unit = document.createElement("small");
  unit.textContent = "galeoes";
  price.append(unit);

  bottom.append(price, createBuyButton(item));
  card.append(top, description, owned, requirement, bottom);

  return card;
}

function renderGrid() {
  const visible =
    state.category === "Todos"
      ? state.data.items
      : state.data.items.filter((item) => item.category === state.category);

  if (visible.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "Nenhum item nesta categoria.";
    gridEl.replaceChildren(empty);
    return;
  }

  gridEl.replaceChildren(...visible.map(createCard));
}

/**
 * @param {ShopItem} item
 */
function buy(item) {
  if (state.pending.has(item.id)) return;

  state.pending.add(item.id);
  renderGrid();
  setStatus(`Comprando ${item.name}...`, "info");

  callEvent(
    "hcrp-economy:buy",
    JSON.stringify({
      itemId: item.id,
      quantity: 1,
      vendorId: state.data.vendorId || "",
    })
  );
}

/**
 * @param {unknown} raw
 * @returns {ShopData | null}
 */
function parseShopData(raw) {
  if (!raw || typeof raw !== "object") return null;

  const data = /** @type {any} */ (raw);
  if (typeof data.balance !== "number" || !Array.isArray(data.items)) return null;

  const items = data.items
    .filter((item) => item && typeof item === "object" && typeof item.id === "string")
    .map((item) => ({
      id: item.id,
      name: typeof item.name === "string" ? item.name : item.id,
      description: typeof item.description === "string" ? item.description : "",
      price: typeof item.price === "number" ? item.price : 0,
      category: typeof item.category === "string" ? item.category : "Geral",
      stackable: item.stackable !== false,
      consumable: Boolean(item.consumable),
      owned: typeof item.owned === "number" ? item.owned : 0,
      maxOwned: typeof item.maxOwned === "number" ? item.maxOwned : item.stackable === false ? 1 : 99,
      effect: typeof item.effect === "string" ? item.effect : "none",
      effectText: typeof item.effectText === "string" ? item.effectText : "",
      requires: typeof item.requires === "string" ? item.requires : "",
      requiresName: typeof item.requiresName === "string" ? item.requiresName : "",
      locked: Boolean(item.locked),
      lockReason: typeof item.lockReason === "string" ? item.lockReason : "",
    }));

  const categories = Array.isArray(data.categories)
    ? data.categories.filter((category) => typeof category === "string")
    : Array.from(new Set(items.map((item) => item.category)));

  return {
    balance: Math.max(0, Math.trunc(data.balance)),
    currency: typeof data.currency === "string" ? data.currency : "Galeoes",
    categories,
    items,
    vendorId: typeof data.vendorId === "string" ? data.vendorId : "",
    shop: typeof data.shop === "string" ? data.shop : "",
    eyebrow: typeof data.eyebrow === "string" ? data.eyebrow : "Hogsmeade",
    title: typeof data.title === "string" ? data.title : "Emporio do Beco",
    subtitle: typeof data.subtitle === "string" ? data.subtitle : "",
    description: typeof data.description === "string" ? data.description : "",
  };
}

window.addEventListener("hcrp-economy:data", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  const data = parseShopData(payload);
  if (!data) return;

  state.data = data;
  state.pending.clear();

  if (state.category !== "Todos" && !data.categories.includes(state.category)) {
    state.category = "Todos";
  }

  renderHeader();
  renderBalance();
  renderTabs();
  renderGrid();
  setStatus(`Saldo: ${data.balance} galeao(oes).`, "info");

  if (data.items.length === 0) {
    setStatus("A loja esta vazia no momento.", "error");
  }
});

window.addEventListener("hcrp-economy:error", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  const message =
    payload && typeof payload.message === "string" ? payload.message : "Nao foi possivel concluir a compra.";

  state.pending.clear();
  renderGrid();
  setStatus(message, "error");
});

closeButton.addEventListener("click", () => {
  callEvent("hcrp-economy:close", null);
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    callEvent("hcrp-economy:close", null);
  }
});

callEvent("hcrp-economy:ready", null);
