/**
 * Pagina da loja.
 * Roda dentro da Web View do ArcaneMP; fala com o client.js por callEvent.
 * Layout: grade de itens a esquerda, detalhe + quantidade + compra a direita.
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
 * @property {string} nativeIcon
 * @property {string} gearIcon Roupa: icons/gear/<gearIcon>.webp
 * @property {string} gearSlot
 * @property {string} requires
 * @property {string} requiresName
 * @property {boolean} locked
 * @property {string} lockReason
 * @property {string} tierLabel Loja que compra: tipo de criatura (ex.: "Criatura forte")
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
 * @property {"buy"|"sell"} mode "sell": a loja compra itens do jogador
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
    mode: "buy",
  },
  category: "Todos",
  search: "",
  /** @type {"name"|"price"} */
  sort: "name",
  sortDesc: false,
  /** @type {string} */
  selectedId: "",
  quantity: 1,
  /** @type {Set<string>} */
  pending: new Set(),
  status: { message: "", kind: "info" },
  /** @type {{ id: string, name: string, quantity: number } | null} */
  lastBuy: null,
};

/** Itens RP com desenho proprio em icons/items/<id>.svg. */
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
const detailEl = /** @type {HTMLElement} */ (document.getElementById("detail"));
const closeButton = /** @type {HTMLButtonElement} */ (document.getElementById("close"));
const titleEl = /** @type {HTMLElement} */ (document.getElementById("shop-title"));
const ledeEl = /** @type {HTMLElement} */ (document.getElementById("shop-lede"));
const countEl = /** @type {HTMLElement} */ (document.getElementById("item-count"));
const searchEl = /** @type {HTMLInputElement} */ (document.getElementById("search"));
const sortButtons = /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll(".sort-btn"));
const modeLabelEl = /** @type {HTMLElement} */ (document.getElementById("mode-label"));

/** Loja que compra itens do jogador (ex.: Cacador de Criaturas). */
function isSell() {
  return state.data.mode === "sell";
}

/** @type {number|null} */
let statusTimer = null;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** @param {string} text */
function fold(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** @param {number} value */
function formatNumber(value) {
  try {
    return new Intl.NumberFormat("pt-BR").format(value);
  } catch {
    return String(value);
  }
}

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @param {number} amount */
function priceNode(amount) {
  const wrap = el("span");
  wrap.append(el("span", "coin sm"), document.createTextNode(formatNumber(amount)));
  return wrap;
}

/**
 * Medalhao com o icone do item: icone do jogo (icons/native), senao o desenho
 * RP (icons/items), senao a inicial do nome.
 * @param {ShopItem} item
 * @param {boolean} [large]
 */
function medal(item, large = false) {
  const box = el("span", large ? "medal lg" : "medal");
  if (item.gearIcon) box.classList.add("is-gear");
  const letter = () => {
    box.replaceChildren();
    box.textContent = item.name.charAt(0).toUpperCase();
  };

  /** @type {string[]} */
  const sources = [];
  if (item.gearIcon) {
    sources.push(`icons/gear/${item.gearIcon}.webp`);
    // Versao da casa sem arquivo: cai no visual padrao da peca.
    const base = item.gearIcon.replace(/_(gryffindor|hufflepuff|ravenclaw|slytherin)$/, "");
    if (base !== item.gearIcon) sources.push(`icons/gear/${base}.webp`);
  }
  if (item.nativeIcon) sources.push(`icons/native/${item.nativeIcon}.png`);
  if (ITEM_ART_IDS.has(item.id)) sources.push(`icons/items/${encodeURIComponent(item.id)}.svg`);
  if (sources.length === 0) {
    letter();
    return box;
  }

  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  let index = 0;
  img.onerror = () => {
    index += 1;
    if (index < sources.length) img.src = sources[index];
    else letter();
  };
  img.src = sources[0];
  box.append(img);
  return box;
}

/** @param {ShopItem} item */
function remainingRoom(item) {
  return Math.max(0, item.maxOwned - item.owned);
}

/** Maior quantidade que o jogador pode comprar agora (0 = nenhuma). @param {ShopItem} item */
function maxBuyable(item) {
  if (isSell()) return Math.max(0, item.owned);
  if (item.locked) return 0;
  const room = item.stackable ? remainingRoom(item) : item.owned > 0 ? 0 : 1;
  const affordable = item.price > 0 ? Math.floor(state.data.balance / item.price) : room;
  return Math.max(0, Math.min(room, affordable));
}

/** Quantidade maxima do seletor (mesmo sem saldo, para mostrar o total). @param {ShopItem} item */
function maxSelectable(item) {
  if (isSell()) return Math.max(1, item.owned);
  if (!item.stackable) return 1;
  return Math.max(1, remainingRoom(item));
}

function selectedItem() {
  return state.data.items.find((item) => item.id === state.selectedId) || null;
}

function visibleItems() {
  const query = fold(state.search.trim());
  const list = state.data.items.filter((item) => {
    if (state.category !== "Todos" && item.category !== state.category) return false;
    if (query && !fold(item.name).includes(query)) return false;
    return true;
  });
  list.sort((a, b) => {
    const diff = state.sort === "price" ? a.price - b.price : a.name.localeCompare(b.name, "pt-BR");
    const tie = diff === 0 ? a.name.localeCompare(b.name, "pt-BR") : diff;
    return state.sortDesc ? -tie : tie;
  });
  return list;
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function renderHeader() {
  const data = state.data;
  titleEl.textContent = data.title || "Emporio do Beco";
  const lede = [data.subtitle, data.description]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .filter((part, index, list) => list.indexOf(part) === index)
    .join(" - ");
  ledeEl.textContent = lede || "Pocoes, doces e bugigangas para a sua vida em Hogwarts.";
  countEl.textContent = String(data.items.length);
  if (modeLabelEl) modeLabelEl.textContent = isSell() ? "Vender" : "Comprar";
  balanceEl.textContent = formatNumber(data.balance);
  document.title = `${titleEl.textContent} - Hogwarts RP`;
}

function renderTabs() {
  const categories = state.data.categories.length > 1 ? ["Todos", ...state.data.categories] : [];
  tabsEl.hidden = categories.length === 0;
  tabsEl.replaceChildren(
    ...categories.map((category) => {
      const button = /** @type {HTMLButtonElement} */ (el("button", "chip", category));
      button.type = "button";
      button.classList.toggle("is-active", category === state.category);
      button.addEventListener("click", () => {
        state.category = category;
        renderTabs();
        renderGrid();
        renderDetail();
      });
      return button;
    })
  );
}

function renderSort() {
  for (const button of sortButtons) {
    const key = button.dataset.sort;
    const active = key === state.sort;
    button.classList.toggle("is-active", active);
    if (key === "price") button.textContent = active ? (state.sortDesc ? "Preço ↓" : "Preço ↑") : "Preço";
    if (key === "name") button.textContent = active && state.sortDesc ? "Z-A" : "A-Z";
  }
}

/** @param {ShopItem} item */
function cardNote(item) {
  if (isSell()) return item.owned > 0 ? { text: `Você tem ${formatNumber(item.owned)}`, muted: false } : { text: "Você não tem", muted: true };
  if (item.locked) return { text: "Bloqueado", muted: true };
  if (!item.stackable && item.owned > 0) return { text: "Já possui", muted: true };
  if (item.stackable && remainingRoom(item) === 0) return { text: "Limite atingido", muted: true };
  if (item.price > state.data.balance) return { text: "Saldo insuficiente", muted: false };
  return { text: "", muted: false };
}

function renderGrid() {
  const list = visibleItems();
  if (list.length === 0) {
    gridEl.replaceChildren(el("p", "empty", state.data.items.length ? "Nenhum item encontrado." : "A loja está vazia no momento."));
    return;
  }
  if (!list.some((item) => item.id === state.selectedId)) {
    selectItem(list[0].id, false);
  }

  gridEl.replaceChildren(
    ...list.map((item) => {
      const card = /** @type {HTMLButtonElement} */ (el("button", "card"));
      card.type = "button";
      card.classList.toggle("is-selected", item.id === state.selectedId);
      card.addEventListener("click", () => selectItem(item.id, true));

      const stock = el("span", "card-stock", isSell() ? `x${formatNumber(item.owned)}` : "∞");
      stock.title = isSell() ? "Quantidade no seu inventário" : "Estoque ilimitado";
      if (isSell() && item.owned <= 0) card.classList.add("is-empty");
      const note = cardNote(item);
      const noteEl = el("span", note.muted ? "card-note is-muted" : "card-note", note.text);
      if (isSell() && item.owned > 0) noteEl.classList.add("is-owned");
      const price = el("span", "card-price");
      price.append(el("span", "coin"), document.createTextNode(formatNumber(item.price)));

      card.append(stock, medal(item), el("p", "card-name", item.name), price, noteEl);
      return card;
    })
  );
}

function renderDetail() {
  const item = selectedItem();
  if (!item) {
    detailEl.replaceChildren(el("div", "detail-empty", "Escolha um item."));
    return;
  }
  if (isSell()) {
    renderSellDetail(item);
    return;
  }

  const fragment = document.createDocumentFragment();
  fragment.append(medal(item, true));
  fragment.append(el("div", "detail-category", item.category));
  fragment.append(el("h2", "detail-name", item.name));

  const chips = el("div", "detail-chips");
  const stockChip = el("span", "", "Estoque ");
  stockChip.append(el("b", "", "∞"));
  const ownedChip = el("span", "", "Você tem ");
  ownedChip.append(el("b", "", String(item.owned)));
  chips.append(stockChip, ownedChip);
  fragment.append(chips);

  const divider = el("div", "divider");
  divider.append(el("span", "diamond"));
  fragment.append(divider);

  fragment.append(el("p", "detail-desc", item.description || "Sem descrição."));
  if (item.effect === "gear") {
    fragment.append(el("p", "detail-req", "Vai para o inventário (ESC). Use a peça lá para vestir ou tirar."));
  }
  if (item.locked && item.lockReason) fragment.append(el("p", "detail-lock", item.lockReason));
  else if (item.requiresName) fragment.append(el("p", "detail-req", `Requer: ${item.requiresName}`));

  // Quantidade
  const selectMax = maxSelectable(item);
  state.quantity = Math.max(1, Math.min(selectMax, state.quantity));
  const singular = !item.stackable;

  fragment.append(el("div", "qty-label", "Quantidade"));
  const qty = el("div", "qty");
  const minus = /** @type {HTMLButtonElement} */ (el("button", "qty-btn", "−"));
  minus.type = "button";
  minus.disabled = singular || state.quantity <= 1;
  minus.addEventListener("click", () => setQuantity(state.quantity - 1));

  const input = /** @type {HTMLInputElement} */ (el("input", "qty-value"));
  input.type = "text";
  input.inputMode = "numeric";
  input.value = String(state.quantity);
  input.disabled = singular;
  input.addEventListener("change", () => setQuantity(Number.parseInt(input.value, 10) || 1));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") input.blur();
  });

  const plus = /** @type {HTMLButtonElement} */ (el("button", "qty-btn", "+"));
  plus.type = "button";
  plus.disabled = singular || state.quantity >= selectMax;
  plus.addEventListener("click", () => setQuantity(state.quantity + 1));

  const max = /** @type {HTMLButtonElement} */ (el("button", "qty-max", "MÁX"));
  max.type = "button";
  max.disabled = singular || maxBuyable(item) <= 1;
  max.addEventListener("click", () => setQuantity(Math.max(1, maxBuyable(item))));
  qty.append(minus, input, plus, max);
  fragment.append(qty);

  // Resumo
  const total = item.price * state.quantity;
  const after = state.data.balance - total;
  const summary = el("div", "summary");
  const row = (label, value, extra = "") => {
    const line = el("div", `summary-row ${extra}`.trim());
    line.append(el("span", "", label), value);
    return line;
  };
  summary.append(row("Preço por unidade", priceNode(item.price)));
  summary.append(row("Total", priceNode(total), "total"));
  const afterNode = priceNode(after);
  if (after < 0) afterNode.classList.add("is-negative");
  summary.append(row("Saldo depois", afterNode));
  fragment.append(summary);

  // Botao
  const button = /** @type {HTMLButtonElement} */ (el("button", "buy"));
  button.type = "button";
  const pending = state.pending.has(item.id);
  if (pending) {
    button.textContent = "Enviando...";
    button.disabled = true;
  } else if (item.locked) {
    button.textContent = "Bloqueado";
    button.disabled = true;
  } else if (!item.stackable && item.owned > 0) {
    button.textContent = item.effect === "wand" || item.effect === "broom" ? "Já adquirido" : "Já possui";
    button.disabled = true;
  } else if (item.stackable && remainingRoom(item) === 0) {
    button.textContent = "Limite atingido";
    button.disabled = true;
  } else if (after < 0) {
    button.textContent = "Saldo insuficiente";
    button.disabled = true;
  } else {
    button.textContent = state.quantity > 1 ? `Comprar ${state.quantity}` : "Comprar";
    button.addEventListener("click", () => buy(item));
  }
  fragment.append(button);

  const status = el("p", "status", state.status.message);
  if (state.status.kind === "success") status.classList.add("is-success");
  if (state.status.kind === "error") status.classList.add("is-error");
  fragment.append(status);

  detailEl.replaceChildren(fragment);
}

/** Detalhe da loja que compra: quantidade a vender, MÁX e quanto vai receber. @param {ShopItem} item */
function renderSellDetail(item) {
  const fragment = document.createDocumentFragment();
  fragment.append(medal(item, true));
  fragment.append(el("div", "detail-category", item.category));
  fragment.append(el("h2", "detail-name", item.name));

  const chips = el("div", "detail-chips");
  if (item.tierLabel) {
    const tierChip = el("span", "", "");
    tierChip.append(el("b", "", item.tierLabel));
    chips.append(tierChip);
  }
  const ownedChip = el("span", "", "Você tem ");
  ownedChip.append(el("b", "", formatNumber(item.owned)));
  chips.append(ownedChip);
  fragment.append(chips);

  const divider = el("div", "divider");
  divider.append(el("span", "diamond"));
  fragment.append(divider);
  fragment.append(el("p", "detail-desc", item.description || "Sem descrição."));

  const hasItem = item.owned > 0;
  const selectMax = maxSelectable(item);
  state.quantity = Math.max(1, Math.min(selectMax, state.quantity));

  fragment.append(el("div", "qty-label", "Quantidade a vender"));
  const qty = el("div", "qty");
  const minus = /** @type {HTMLButtonElement} */ (el("button", "qty-btn", "−"));
  minus.type = "button";
  minus.disabled = !hasItem || state.quantity <= 1;
  minus.addEventListener("click", () => setQuantity(state.quantity - 1));

  const input = /** @type {HTMLInputElement} */ (el("input", "qty-value"));
  input.type = "text";
  input.inputMode = "numeric";
  input.value = String(state.quantity);
  input.disabled = !hasItem;
  input.addEventListener("change", () => setQuantity(Number.parseInt(input.value, 10) || 1));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") input.blur();
  });

  const plus = /** @type {HTMLButtonElement} */ (el("button", "qty-btn", "+"));
  plus.type = "button";
  plus.disabled = !hasItem || state.quantity >= selectMax;
  plus.addEventListener("click", () => setQuantity(state.quantity + 1));

  const max = /** @type {HTMLButtonElement} */ (el("button", "qty-max", "MÁX"));
  max.type = "button";
  max.disabled = !hasItem || state.quantity >= item.owned;
  max.title = "Vender tudo o que você tem deste item";
  max.addEventListener("click", () => setQuantity(Math.max(1, item.owned)));
  qty.append(minus, input, plus, max);
  fragment.append(qty);

  const total = item.price * state.quantity;
  const summary = el("div", "summary");
  /** @param {string} label @param {Node} value @param {string} [extra] */
  const row = (label, value, extra = "") => {
    const line = el("div", `summary-row ${extra}`.trim());
    line.append(el("span", "", label), value);
    return line;
  };
  summary.append(row("Paga por unidade", priceNode(item.price)));
  summary.append(row("Você recebe", priceNode(hasItem ? total : 0), "total"));
  summary.append(row("Saldo depois", priceNode(state.data.balance + (hasItem ? total : 0))));
  fragment.append(summary);

  const button = /** @type {HTMLButtonElement} */ (el("button", "buy"));
  button.type = "button";
  if (state.pending.has(item.id)) {
    button.textContent = "Enviando...";
    button.disabled = true;
  } else if (!hasItem) {
    button.textContent = "Você não tem este item";
    button.disabled = true;
  } else {
    button.textContent = `Vender ${state.quantity > 1 ? `${formatNumber(state.quantity)} ` : ""}por ${formatNumber(total)} ${total === 1 ? "galeão" : "galeões"}`;
    button.addEventListener("click", () => sell(item));
  }
  fragment.append(button);

  const status = el("p", "status", state.status.message);
  if (state.status.kind === "success") status.classList.add("is-success");
  if (state.status.kind === "error") status.classList.add("is-error");
  fragment.append(status);

  detailEl.replaceChildren(fragment);
}

function renderAll() {
  renderHeader();
  renderTabs();
  renderSort();
  renderGrid();
  renderDetail();
}

// ---------------------------------------------------------------------------
// Acoes
// ---------------------------------------------------------------------------

/**
 * @param {string} id
 * @param {boolean} rerender
 */
function selectItem(id, rerender) {
  if (state.selectedId !== id) {
    state.selectedId = id;
    state.quantity = 1;
  }
  if (rerender) {
    renderGrid();
    renderDetail();
  }
}

/** @param {number} value */
function setQuantity(value) {
  const item = selectedItem();
  if (!item) return;
  state.quantity = Math.max(1, Math.min(maxSelectable(item), Math.trunc(value) || 1));
  renderDetail();
}

/**
 * @param {string} message
 * @param {"info"|"success"|"error"} [kind]
 */
function setStatus(message, kind = "info") {
  state.status = { message, kind };
  if (statusTimer !== null) {
    window.clearTimeout(statusTimer);
    statusTimer = null;
  }
  if (kind !== "info") {
    statusTimer = window.setTimeout(() => {
      state.status = { message: "", kind: "info" };
      statusTimer = null;
      renderDetail();
    }, 4200);
  }
  renderDetail();
}

/** @param {ShopItem} item */
function buy(item) {
  if (state.pending.has(item.id)) return;
  const quantity = item.stackable ? state.quantity : 1;
  state.pending.add(item.id);
  state.lastBuy = { id: item.id, name: item.name, quantity };
  setStatus(`Comprando ${quantity > 1 ? `${quantity}x ` : ""}${item.name}...`, "info");

  callEvent(
    "hcrp-economy:buy",
    JSON.stringify({
      itemId: item.id,
      quantity,
      vendorId: state.data.vendorId || "",
    })
  );
}

/** @param {ShopItem} item */
function sell(item) {
  if (state.pending.size > 0 || item.owned <= 0) return;
  const quantity = Math.max(1, Math.min(item.owned, state.quantity));
  state.pending.add(item.id);
  state.lastBuy = { id: item.id, name: item.name, quantity };
  setStatus(`Vendendo ${quantity > 1 ? `${quantity}x ` : ""}${item.name}...`, "info");

  callEvent(
    "hcrp-economy:sell",
    JSON.stringify({
      itemId: item.id,
      quantity,
      vendorId: state.data.vendorId || "",
    })
  );
}

// ---------------------------------------------------------------------------
// Dados do servidor
// ---------------------------------------------------------------------------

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
      nativeIcon: typeof item.nativeIcon === "string" ? item.nativeIcon.toLowerCase().replace(/[^a-z0-9]/g, "") : "",
      gearIcon: typeof item.gearIcon === "string" ? item.gearIcon.toLowerCase().replace(/[^a-z0-9_]/g, "") : "",
      gearSlot: typeof item.gearSlot === "string" ? item.gearSlot : "",
      requires: typeof item.requires === "string" ? item.requires : "",
      requiresName: typeof item.requiresName === "string" ? item.requiresName : "",
      locked: Boolean(item.locked),
      lockReason: typeof item.lockReason === "string" ? item.lockReason : "",
      tierLabel: typeof item.tierLabel === "string" ? item.tierLabel : "",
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
    mode: data.mode === "sell" ? "sell" : "buy",
  };
}

window.addEventListener("hcrp-economy:data", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  const data = parseShopData(payload);
  if (!data) return;

  const wasPending = state.pending.size > 0;
  const lastBuy = state.lastBuy;
  const sameShop = state.data.shop === data.shop && state.data.vendorId === data.vendorId;
  state.data = data;
  state.pending.clear();

  if (!sameShop) {
    state.category = "Todos";
    state.search = "";
    searchEl.value = "";
    state.selectedId = "";
    state.quantity = 1;
    state.status = { message: "", kind: "info" };
  }
  if (state.category !== "Todos" && !data.categories.includes(state.category)) {
    state.category = "Todos";
  }

  renderAll();
  if (wasPending && lastBuy) {
    state.quantity = 1;
    const verb = isSell() ? "Vendeu" : "Comprou";
    setStatus(`${verb} ${lastBuy.quantity > 1 ? `${lastBuy.quantity}x ` : ""}${lastBuy.name}.`, "success");
    state.lastBuy = null;
  }
});

window.addEventListener("hcrp-economy:error", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  const message =
    payload && typeof payload.message === "string"
      ? payload.message
      : isSell()
        ? "Não foi possível concluir a venda."
        : "Não foi possível concluir a compra.";
  state.pending.clear();
  state.lastBuy = null;
  renderGrid();
  setStatus(message, "error");
});

// ---------------------------------------------------------------------------
// Controles
// ---------------------------------------------------------------------------

searchEl.addEventListener("input", () => {
  state.search = searchEl.value;
  renderGrid();
  renderDetail();
});

for (const button of sortButtons) {
  button.addEventListener("click", () => {
    const key = button.dataset.sort === "price" ? "price" : "name";
    if (state.sort === key) state.sortDesc = !state.sortDesc;
    else {
      state.sort = key;
      state.sortDesc = false;
    }
    renderSort();
    renderGrid();
  });
}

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
