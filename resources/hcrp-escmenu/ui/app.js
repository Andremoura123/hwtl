/**
 * hcrp-escmenu (UI)
 * ------------------------------------------------------------------
 * Desenha o menu ESC personalizado e conversa com o client.js pela
 * ponte callEvent / CustomEvent do ArcaneMP. Nenhuma regra de negocio
 * aqui: os valores vem do servidor e do cliente.
 */

const NAV_ITEMS = [
  { id: "mural", label: "Mural do Aluno", icon: "home" },
  { id: "inventario", label: "Inventario", icon: "bag" },
  { id: "magias", label: "Magias", icon: "wand" },
  { id: "academia", label: "Academia", icon: "cap" },
  { id: "pets", label: "Pets", icon: "paw" },
  { id: "mapa", label: "Mapa", icon: "map" },
  { id: "taca", label: "Taca das Casas", icon: "trophy" },
  { id: "config", label: "Configuracoes", icon: "gear" },
  { id: "tickets", label: "Tickets", icon: "ticket" },
];

const SHORTCUT_ITEMS = [
  { id: "inventario", label: "Inventario", icon: "bag" },
  { id: "magias", label: "Magias", icon: "wand" },
  { id: "academia", label: "Academia", icon: "cap" },
  { id: "pets", label: "Pets", icon: "paw" },
  { id: "mapa", label: "Mapa", icon: "map" },
  { id: "taca", label: "Taca das Casas", icon: "trophy" },
  { id: "config", label: "Configuracoes", icon: "gear" },
];

const HOUSE_LABELS = {
  Gryffindor: "Grifinoria",
  Slytherin: "Sonserina",
  Ravenclaw: "Corvinal",
  Hufflepuff: "Lufa-Lufa",
  Unaffiliated: "Sem casa",
};

const HOUSE_COLORS = {
  Gryffindor: "#a3262a",
  Slytherin: "#1f6b4a",
  Ravenclaw: "#2c4f8f",
  Hufflepuff: "#b08a1e",
};

const INV_CATEGORIES = [
  { id: "mochila", label: "Mochila", icon: "bag", match: () => true },
  {
    id: "frascos",
    label: "Frascos",
    icon: "flask",
    match: (item) => item.consumable || ["Pocoes", "Bebidas", "Doces"].includes(item.category),
  },
  {
    id: "camiseta",
    label: "Vestuario",
    icon: "shirt",
    match: (item) => /vestuario|vestuário|roupa|uniforme/i.test(item.category),
  },
  {
    id: "vassoura",
    label: "Vassouras",
    icon: "broom",
    match: (item) => /vassoura|broom/i.test(item.category) || /vassoura|broom/i.test(item.id),
  },
  {
    id: "estrela",
    label: "Especiais",
    icon: "star",
    match: (item) =>
      ["Colecionaveis", "Utilidades", "Especiais"].includes(item.category) ||
      ["raro", "epico", "lendario"].includes(item.rarity),
  },
  {
    id: "escudo",
    label: "Defensivos",
    icon: "shield",
    match: (item) => /defensiv|armadura|escudo/i.test(item.category),
  },
];

const RARITIES = {
  comum: { label: "Comum", color: "#b9ae95" },
  incomum: { label: "Incomum", color: "#7fae8f" },
  raro: { label: "Raro", color: "#7e9cc4" },
  epico: { label: "Epico", color: "#a385c4" },
  lendario: { label: "Lendario", color: "#e0bf72" },
};

const ITEM_ICONS = {
  pocao_cura: "flask",
  cerveja_amanteigada: "mug",
  doce_abelha: "candy",
  pergaminho_coruja: "scroll",
  caldeirao_estanho: "cauldron",
  livro_feiticos: "book",
  uniforme_sob_medida: "shirt",
  pena_fenix: "feather",
};

// Itens de comida/bebida com arte propria; o restante segue nos icones de linha.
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

const ICONS = {
  home: '<path d="M3 11.6 12 4l9 7.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.6 10.4V20h12.8v-9.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M10 20v-4.6h4V20" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  bag: '<path d="M4 8.4h16V20H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 8.4V6.2A2.2 2.2 0 0 1 11.2 4h1.6A2.2 2.2 0 0 1 15 6.2v2.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4 12.2h16M10 12.2v2.2h4v-2.2" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  wand: '<path d="M4 20 15.4 8.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="m17.6 4 .9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>',
  book: '<path d="M4 5.6c2.8-1 5.4-1 8 .8v13c-2.6-1.8-5.2-1.8-8-.8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M20 5.6c-2.8-1-5.4-1-8 .8v13c2.6-1.8 5.2-1.8 8-.8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  cap: '<path d="M2.4 8.6 12 4.2l9.6 4.4L12 13z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M6.4 10.8V16c0 1.8 2.5 3.2 5.6 3.2s5.6-1.4 5.6-3.2v-5.2M21.6 8.6v5.2" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  paw: '<ellipse cx="7" cy="8.6" rx="1.9" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.4"/><ellipse cx="11.4" cy="6.6" rx="1.9" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.4"/><ellipse cx="16" cy="7.4" rx="1.9" ry="2.6" fill="none" stroke="currentColor" stroke-width="1.4"/><ellipse cx="19" cy="10.6" rx="1.7" ry="2.3" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 15c0-2.6 1.9-4.4 4.4-4.4S16.8 12.4 16.8 15c0 2.6-2 4.4-4.4 4.4S8 17.6 8 15Z" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  map: '<path d="M3.6 6.2 8.8 4l6.4 2.2L20.4 4v13.8L15.2 20l-6.4-2.2L3.6 20z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.8 4v13.8M15.2 6.2V20" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  trophy: '<path d="M8 4h8v5.4A4 4 0 0 1 12 13.4 4 4 0 0 1 8 9.4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 5.6H4.6v2.2A3.4 3.4 0 0 0 8 11.2M16 5.6h3.4v2.2a3.4 3.4 0 0 1-3.4 3.4M12 13.4V17M8.6 20h6.8l-.8-3H9.4z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  gear: '<circle cx="12" cy="12" r="3.1" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  ticket: '<path d="M3.6 7.2h16.8v3a2 2 0 0 0 0 3.6v3H3.6v-3a2 2 0 0 0 0-3.6z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.4 7.2v9.6M12.6 10.4h4.2M12.6 13.6h4.2" fill="none" stroke="currentColor" stroke-width="1.1" opacity=".7"/>',
  flask: '<path d="M9.4 3.4h5.2v2.2h-5.2z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.4 5.6v4.2L6.7 16.4c-.9 1.6 0 3.6 1.9 3.6h6.8c1.9 0 2.8-2 1.9-3.6l-3.7-6.6V5.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.4 14.4h7.2" stroke="currentColor" stroke-width="1.2" opacity=".7"/>',
  shirt: '<path d="M8.8 4 4.6 6.2l1.9 4 2.1-.9V20h7.2V9.3l2.1.9 1.9-4L15.2 4c-.5 1.4-1.7 2.2-3.2 2.2S9.3 5.4 8.8 4Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  broom: '<path d="M4.2 19.6 15.8 8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M14.4 6.4 18 3l1.4 1.4-3.4 3.6Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M4.2 19.6 3 21M5.8 17.8l-1.4 1.7M7.6 16.4l-1.3 1.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity=".7"/>',
  star: '<path d="m12 3.4 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  shield: '<path d="M12 3 20 6v6c0 4.6-3.4 8.1-8 9.6C7.4 20.1 4 16.6 4 12V6Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 6.6v9.2M9.2 10.2h5.6" stroke="currentColor" stroke-width="1.1" opacity=".6"/>',
  search: '<circle cx="10.6" cy="10.6" r="5.8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m15.2 15.2 5 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  mug: '<path d="M5 7h10v11H7a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M15 9.4h2.4a2.3 2.3 0 0 1 0 4.6H15" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 4.8v1.5M11 4.8v1.5M5.6 11.4h8.8" stroke="currentColor" stroke-width="1.1" opacity=".65"/>',
  candy: '<circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8.2 9.4 4 7.6l1.4 4.4L4 16.4l4.2-1.8M15.8 9.4 20 7.6l-1.4 4.4L20 16.4l-4.2-1.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  scroll: '<path d="M7 4.4h11.4a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4ZM7 8.4v10.2h9.4a2 2 0 0 0 2-2V8.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9.6 12h6.2M9.6 15h4.6" stroke="currentColor" stroke-width="1.1" opacity=".65"/>',
  cauldron: '<path d="M4.4 8.8h15.2v4.6a6.4 6.4 0 0 1-6.4 6.2h-2.4a6.4 6.4 0 0 1-6.4-6.2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 8.8c0-2 1.4-3.4 4-3.4s4 1.4 4 3.4M3 11.2h1.4M19.6 11.2H21" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  feather: '<path d="M19.6 4.4c-6 0-10.6 3-12.4 8.6-.7 2.2-.8 4.4-.8 6.6 2.2 0 4.4-.1 6.6-.8 5.6-1.8 8.6-6.4 8.6-12.4Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M5.4 19.6 16 9" stroke="currentColor" stroke-width="1.2" opacity=".7"/>',
  sparkle: '<path d="m12 4 1.6 5.2L19 11l-5.4 1.8L12 18l-1.6-5.2L5 11l5.4-1.8Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M18.6 16.4 19 18l1.6.4-1.6.4-.4 1.6-.4-1.6-1.6-.4 1.6-.4Z" fill="currentColor" opacity=".6"/>',
  coin: '<circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="6.2" fill="none" stroke="currentColor" stroke-width="1" opacity=".6"/><path d="M9.6 9.4h4.8M12 9.4v5.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity=".8"/>',
  gem: '<path d="m12 3 6 5-6 13L6 8Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 8h12M12 3v18" fill="none" stroke="currentColor" stroke-width="1" opacity=".6"/>',
};

const state = {
  /** @type {any} */
  snapshot: null,
  page: "mural",
  /** @type {string|null} */
  portrait: null,
  settings: {
    particles: true,
    motion: true,
  },
  inventory: {
    category: "mochila",
    search: "",
    selectedId: "",
    pendingDiscard: "",
  },
};

// ---------------------------------------------------------------------------
// Elementos
// ---------------------------------------------------------------------------

const el = {
  escmenu: /** @type {HTMLElement} */ (document.getElementById("escmenu")),
  nav: /** @type {HTMLElement} */ (document.getElementById("nav")),
  shortcuts: /** @type {HTMLElement} */ (document.getElementById("shortcuts")),
  viewMural: /** @type {HTMLElement} */ (document.getElementById("viewMural")),
  viewInventory: /** @type {HTMLElement} */ (document.getElementById("viewInventory")),
  viewDetail: /** @type {HTMLElement} */ (document.getElementById("viewDetail")),
  stage: /** @type {HTMLElement} */ (document.querySelector(".stage")),
  boardName: /** @type {HTMLElement} */ (document.getElementById("boardName")),
  boardRole: /** @type {HTMLElement} */ (document.getElementById("boardRoleText")),
  boardHouse: /** @type {HTMLElement} */ (document.getElementById("boardHouseMsg")),
  boardId: /** @type {HTMLElement} */ (document.getElementById("boardId")),
  boardCrest: /** @type {HTMLElement} */ (document.getElementById("boardCrest")),
  portraitFallback: /** @type {HTMLElement} */ (document.getElementById("portraitFallback")),
  portraitInitial: /** @type {HTMLElement} */ (document.getElementById("portraitInitial")),
  portraitImage: /** @type {HTMLImageElement} */ (document.getElementById("portraitImage")),
  galleons: /** @type {HTMLElement} */ (document.getElementById("galleonsValue")),
  gemsPurse: /** @type {HTMLElement} */ (document.getElementById("purseGems")),
  gems: /** @type {HTMLElement} */ (document.getElementById("gemsValue")),
  detailTitle: /** @type {HTMLElement} */ (document.getElementById("detailTitle")),
  detailSub: /** @type {HTMLElement} */ (document.getElementById("detailSub")),
  detailBody: /** @type {HTMLElement} */ (document.getElementById("detailBody")),
  detailCrest: /** @type {HTMLElement} */ (document.getElementById("detailCrest")),
  backBtn: /** @type {HTMLButtonElement} */ (document.getElementById("backBtn")),
  refreshBtn: /** @type {HTMLButtonElement} */ (document.getElementById("refreshBtn")),
  toast: /** @type {HTMLElement} */ (document.getElementById("toast")),
  purseGoldIcon: /** @type {HTMLElement} */ (document.getElementById("purseGoldIcon")),
  purseGemsIcon: /** @type {HTMLElement} */ (document.getElementById("purseGemsIcon")),
  canvas: /** @type {HTMLCanvasElement} */ (document.getElementById("particles")),
};

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/**
 * @param {unknown} value
 * @returns {string}
 */
function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function icon(value) {
  const key = String(value || "");
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[key] || ICONS.home}</svg>`;
}

/**
 * @param {unknown} value
 * @returns {number}
 */
function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * @param {number} value
 * @returns {string}
 */
function formatNumber(value) {
  try {
    return new Intl.NumberFormat("pt-BR").format(Math.trunc(value));
  } catch {
    return String(Math.trunc(value));
  }
}

/**
 * @param {number} value
 * @returns {string}
 */
function formatDate(value) {
  try {
    return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return "";
  }
}

/**
 * @param {string} name
 * @returns {string}
 */
function spellLabel(name) {
  return String(name || "")
    .replace(/^Spell_/, "")
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
}

/**
 * @param {string} species
 * @returns {string}
 */
function speciesLabel(species) {
  return String(species || "")
    .replace(/^BP_/, "")
    .replace(/^Creature_/, "")
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
}

/**
 * @param {string|null|undefined} house
 * @returns {string}
 */
function houseLabel(house) {
  if (!house) return "Sem casa";
  return HOUSE_LABELS[house] || String(house);
}

/**
 * @param {string|null|undefined} house
 * @returns {string}
 */
function crestSvg(house) {
  if (!house || !HOUSE_COLORS[house]) {
    return `
      <svg viewBox="0 0 100 120" role="img" aria-label="Brasao de Hogwarts">
        <path d="M50 4 92 15v36c0 25-18 44-42 55C26 95 8 76 8 51V15Z" fill="#12161f" stroke="#8c7243" stroke-width="2"/>
        <path d="M50 11 85 20v31c0 21-15 37-35 47-20-10-35-26-35-47V20Z" fill="none" stroke="#c8a96a" stroke-width="1" opacity=".5"/>
        <path d="M50 34v46M32 52h36" stroke="#c8a96a" stroke-width="2" opacity=".7"/>
        <circle cx="50" cy="52" r="9" fill="none" stroke="#c8a96a" stroke-width="1.4" opacity=".72"/>
      </svg>`;
  }

  const colors = {
    Gryffindor: { field: "#7d1f24", second: "#b08a1e", metal: "#e6cd93", dark: "#3d1013" },
    Slytherin: { field: "#144634", second: "#9fb8ad", metal: "#cfe0d8", dark: "#082119" },
    Ravenclaw: { field: "#1f3866", second: "#8c7243", metal: "#d9c08a", dark: "#101d38" },
    Hufflepuff: { field: "#8a6a15", second: "#1c1a16", metal: "#f0dda4", dark: "#3d2f08" },
  };
  const c = colors[house];
  const animals = {
    Gryffindor:
      '<path d="M50 42c-7 0-12 6-12 13 0 9 5 16 12 16s12-7 12-16c0-7-5-13-12-13Zm-9 2-8-6 2 10Zm18 0 8-6-2 10Z" fill="' +
      c.metal +
      '" opacity=".92"/><circle cx="45" cy="54" r="1.6" fill="' +
      c.dark +
      '"/><circle cx="55" cy="54" r="1.6" fill="' +
      c.dark +
      '"/><path d="M46 63h8l-4 4Z" fill="' +
      c.dark +
      '"/>',
    Slytherin:
      '<path d="M50 40c-9 5-12 13-8 20 4 8 14 8 16 15 1 4-2 7-6 7" fill="none" stroke="' +
      c.metal +
      '" stroke-width="5" stroke-linecap="round"/><path d="M50 40c-3-3-1-7 3-7" fill="none" stroke="' +
      c.metal +
      '" stroke-width="4" stroke-linecap="round"/><circle cx="49" cy="44" r="2" fill="' +
      c.dark +
      '"/>',
    Ravenclaw:
      '<path d="M50 62V44M50 50 30 38l3 13-9 4Zm0 0 20-12-3 13 9 4Z" fill="none" stroke="' +
      c.metal +
      '" stroke-width="3" stroke-linejoin="round"/><path d="M44 69h12l-6-6Z" fill="' +
      c.metal +
      '"/>',
    Hufflepuff:
      '<path d="M36 46h28v10c0 8-6 13-14 13s-14-5-14-13Z" fill="' +
      c.metal +
      '"/><path d="M40 46v-5M46 46v-5M54 46v-5M60 46v-5" stroke="' +
      c.metal +
      '" stroke-width="2.4" stroke-linecap="round"/><circle cx="44" cy="55" r="2" fill="' +
      c.dark +
      '"/><circle cx="56" cy="55" r="2" fill="' +
      c.dark +
      '"/><path d="M46 61h8l-4 3Z" fill="' +
      c.dark +
      '"/>',
  };

  return `
    <svg viewBox="0 0 100 120" role="img" aria-label="Brasao ${esc(houseLabel(house))}">
      <defs>
        <linearGradient id="field-${house}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="${c.second}"/>
          <stop offset="1" stop-color="${c.field}"/>
        </linearGradient>
      </defs>
      <path d="M50 3 93 15v36c0 26-18 45-43 56C25 96 7 77 7 51V15Z" fill="#0d1017" stroke="${c.metal}" stroke-width="2.4"/>
      <path d="M50 9 87 19v32c0 23-15 39-37 49-22-10-37-26-37-49V19Z" fill="url(#field-${house})" stroke="${c.dark}" stroke-width="1"/>
      <path d="M50 9v81M13 61h74" stroke="${c.metal}" stroke-width=".8" opacity=".32"/>
      ${animals[house]}
      <path d="M50 18v6M20 30h60" stroke="${c.metal}" stroke-width="1" opacity=".55"/>
      <text x="50" y="108" text-anchor="middle" font-family="Palatino Linotype, Georgia, serif" font-size="9" letter-spacing="1.4" fill="${c.metal}">${esc(houseLabel(house).toUpperCase())}</text>
    </svg>`;
}

// ---------------------------------------------------------------------------
// Navegacao
// ---------------------------------------------------------------------------

function buildNavigation() {
  el.nav.innerHTML = NAV_ITEMS.map(
    (item) => `
      <button class="nav-item" type="button" data-page="${item.id}" aria-label="${esc(item.label)}">
        <span class="nav-icon">${icon(item.icon)}</span>
        <span class="nav-label">${esc(item.label)}</span>
      </button>`
  ).join("");

  el.shortcuts.innerHTML = SHORTCUT_ITEMS.map(
    (item) => `
      <button class="shortcut" type="button" data-page="${item.id}" aria-label="${esc(item.label)}">
        <span class="shortcut-icon">${icon(item.icon)}</span>
        <span class="shortcut-label">${esc(item.label)}</span>
        <span class="shortcut-sub" data-sub="${item.id}" hidden></span>
      </button>`
  ).join("");

  el.nav.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => {
      const page = /** @type {HTMLElement} */ (button).dataset.page;
      if (page) activate(page);
    });
  });

  el.shortcuts.querySelectorAll(".shortcut").forEach((button) => {
    button.addEventListener("click", () => {
      const page = /** @type {HTMLElement} */ (button).dataset.page;
      if (page) activate(page);
    });
  });
}

/**
 * @param {string} page
 */
function activate(page) {
  state.page = page;
  const isMural = page === "mural";
  const isInventory = page === "inventario";

  el.nav.querySelectorAll(".nav-item").forEach((button) => {
    const elButton = /** @type {HTMLElement} */ (button);
    elButton.classList.toggle("is-active", elButton.dataset.page === page);
  });

  el.viewMural.hidden = !isMural;
  el.viewInventory.hidden = !isInventory;
  el.viewDetail.hidden = isMural || isInventory;
  el.stage.classList.toggle("inventory-mode", isInventory);
  el.escmenu.classList.toggle("inventory-mode", isInventory);

  if (isMural) {
    renderBoard();
    return;
  }
  renderPage(page);
}

// ---------------------------------------------------------------------------
// Mural
// ---------------------------------------------------------------------------

function renderBoard() {
  const snap = state.snapshot;
  const player = snap && snap.player ? snap.player : null;

  if (!player) {
    el.boardName.textContent = "---";
    el.boardRole.textContent = "Carregando";
    el.boardHouse.textContent = "";
    el.boardId.textContent = "------";
    el.boardCrest.innerHTML = crestSvg(null);
    return;
  }

  const name = String(player.name || "Bruxo sem nome");
  el.boardName.textContent = name;
  el.boardRole.textContent = `${player.admin ? "Professor(a)" : "Estudante"} \u00b7 N\u00edvel ${formatNumber(
    toNumber(player.level)
  )}`;
  el.boardId.textContent = String(player.accountIdShort || "------");
  el.boardCrest.innerHTML = crestSvg(player.house);

  if (player.house) {
    el.boardHouse.classList.remove("is-waiting");
    el.boardHouse.classList.add("is-sorted");
    el.boardHouse.textContent = `Casa ${houseLabel(player.house)}${player.region ? " \u00b7 " + player.region : ""}`;
  } else {
    el.boardHouse.classList.add("is-waiting");
    el.boardHouse.classList.remove("is-sorted");
    el.boardHouse.textContent = "AINDA SEM CASA \u2014 AGUARDE A CERIM\u00d4NIA DO CHAP\u00c9U SELETOR.";
  }

  const initial = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  el.portraitInitial.textContent = initial;

  el.galleons.textContent = formatNumber(toNumber(player.galleons));
  if (player.gems === null || player.gems === undefined) {
    el.gemsPurse.hidden = true;
  } else {
    el.gemsPurse.hidden = false;
    el.gems.textContent = formatNumber(toNumber(player.gems));
  }
}

// ---------------------------------------------------------------------------
// Paginas
// ---------------------------------------------------------------------------

/**
 * @param {string} title
 * @param {string} subtitle
 * @param {string} bodyHtml
 */
function setPage(title, subtitle, bodyHtml) {
  el.detailTitle.textContent = title;
  el.detailSub.textContent = subtitle;
  el.detailBody.innerHTML = bodyHtml;
  const player = state.snapshot && state.snapshot.player ? state.snapshot.player : null;
  el.detailCrest.innerHTML = crestSvg(player ? player.house : null);
  el.detailBody.scrollTop = 0;
}

/**
 * @param {string} page
 */
function renderPage(page) {
  switch (page) {
    case "inventario":
      renderInventory();
      return;
    case "magias":
      renderSpells();
      return;
    case "academia":
      renderAcademy();
      return;
    case "pets":
      renderPets();
      return;
    case "mapa":
      renderMap();
      return;
    case "taca":
      renderHouseCup();
      return;
    case "config":
      renderSettings();
      return;
    case "tickets":
      renderTickets();
      return;
    default:
      activate("mural");
  }
}

/** @type {any} */
let invDiscardTimer = null;

function inventoryItems() {
  const snap = state.snapshot || {};
  return Array.isArray(snap.inventory) ? snap.inventory : [];
}

function inventoryMeta() {
  const snap = state.snapshot || {};
  return snap.inventoryMeta && typeof snap.inventoryMeta === "object" ? snap.inventoryMeta : {};
}

/** @param {unknown} value */
function searchKey(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** @param {any} item */
function itemRarity(item) {
  return RARITIES[item.rarity] || RARITIES.comum;
}

/** @param {any} item */
function itemIcon(item) {
  const itemId = String(item.id || "");
  if (ITEM_ART_IDS.has(itemId)) {
    return `<img class="item-art" src="icons/items/${encodeURIComponent(itemId)}.svg" alt="" draggable="false">`;
  }

  const key =
    ITEM_ICONS[itemId] || (item.consumable ? "flask" : /vestuario/i.test(item.category) ? "shirt" : "sparkle");
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[key] || ICONS.sparkle}</svg>`;
}

/** @param {number} value */
function formatWeight(value) {
  try {
    return new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
      Math.max(0, value)
    );
  } catch {
    return value.toFixed(1);
  }
}

function currentCategory() {
  return INV_CATEGORIES.find((category) => category.id === state.inventory.category) || INV_CATEGORIES[0];
}

function filteredInventoryItems() {
  const category = currentCategory();
  const needle = searchKey(state.inventory.search);
  return inventoryItems()
    .filter((item) => category.match(item))
    .filter((item) => {
      if (!needle) return true;
      return searchKey(`${item.name} ${item.description} ${item.category}`).includes(needle);
    });
}

function selectedInventoryItem() {
  return inventoryItems().find((item) => item.id === state.inventory.selectedId) || null;
}

function renderInventory() {
  const snap = state.snapshot || {};
  const player = snap.player || {};
  const items = inventoryItems();

  if (state.inventory.selectedId && !items.some((item) => item.id === state.inventory.selectedId)) {
    state.inventory.selectedId = "";
  }
  if (!INV_CATEGORIES.some((category) => category.id === state.inventory.category)) {
    state.inventory.category = "mochila";
  }

  const searchEl = /** @type {HTMLInputElement|null} */ (document.getElementById("invSearch"));
  const searchFocused = Boolean(searchEl && document.activeElement === searchEl);
  const caret = searchEl ? searchEl.selectionStart : null;

  const gems = player.gems === null || player.gems === undefined ? 0 : player.gems;

  el.viewInventory.innerHTML = `
    <div class="inventory">
      <header class="inv-head">
        <div>
          <h2 class="inv-title">INVENT\u00c1RIO</h2>
          <p class="inv-sub">${esc(player.name || "Personagem")} <span class="muted">|</span> ID: <b>${formatNumber(
            toNumber(player.id)
          )}</b></p>
        </div>
        <div class="inv-head-right">
          <div class="purse purse-gold">
            <span class="purse-icon">${icon("coin")}</span>
            <span class="purse-label">Gale\u00f5es</span>
            <strong class="purse-value">${formatNumber(toNumber(player.galleons))}</strong>
          </div>
          <div class="purse purse-arcane"><span class="purse-icon">${icon(
            "gem"
          )}</span><span class="purse-label">Gemas Arcanas</span><strong class="purse-value">${formatNumber(
            toNumber(gems)
          )}</strong></div>
          <label class="inv-search" for="invSearch">
            ${icon("search")}
            <input id="invSearch" type="text" maxlength="60" placeholder="Buscar itens..." value="${esc(
              state.inventory.search
            )}" autocomplete="off" spellcheck="false" />
          </label>
        </div>
      </header>
      <div class="inv-body">
        <section class="inv-main">
          <div class="inv-main-row">
            <aside class="inv-cats" id="invCats" aria-label="Categorias"></aside>
            <div class="inv-grid-wrap" id="invGridWrap">
              <div class="inv-grid" id="invGrid"></div>
            </div>
          </div>
          <footer class="inv-foot">
            <div class="inv-weight" id="invWeight"></div>
            <div class="inv-slots" id="invSlots"></div>
            <div class="quick-row" id="quickRow"></div>
          </footer>
        </section>
        <aside class="inv-detail" id="invDetail" aria-label="Detalhes do item"></aside>
      </div>
    </div>`;

  const input = /** @type {HTMLInputElement|null} */ (document.getElementById("invSearch"));
  if (input) {
    input.addEventListener("input", () => {
      state.inventory.search = input.value;
      renderInventoryGrid();
    });
    if (searchFocused) {
      input.focus();
      const position = Math.min(caret ?? input.value.length, input.value.length);
      try {
        input.setSelectionRange(position, position);
      } catch {
        // Campo sem selecao disponivel.
      }
    }
  }

  refreshInventoryParts();
}

function refreshInventoryParts() {
  renderInventoryCategories();
  renderInventoryGrid();
  renderInventoryDetail();
  renderInventoryFoot();
}

function renderInventoryCategories() {
  const host = document.getElementById("invCats");
  if (!host) return;
  const items = inventoryItems();

  host.innerHTML = INV_CATEGORIES.map((category) => {
    const count = items.filter(category.match).length;
    return `
      <button class="inv-cat ${state.inventory.category === category.id ? "is-active" : ""}" type="button" data-cat="${
      category.id
    }" title="${esc(category.label)}" aria-label="${esc(category.label)}">
        ${icon(category.icon)}
        ${count > 0 ? `<span class="cat-count">${count}</span>` : ""}
      </button>`;
  }).join("");

  host.querySelectorAll(".inv-cat").forEach((button) => {
    button.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (button).dataset.cat || "mochila";
      state.inventory.category = id;
      renderInventoryCategories();
      renderInventoryGrid();
    });
  });
}

function renderInventoryGrid() {
  const host = document.getElementById("invGrid");
  if (!host) return;
  const items = filteredInventoryItems();
  const selectedId = state.inventory.selectedId;

  const cells = items.map((item) => {
    const rarity = itemRarity(item);
    return `
      <button class="inv-slot ${item.id === selectedId ? "is-selected" : ""}" type="button" data-item="${esc(
        item.id
      )}" style="--rarity:${rarity.color}" title="${esc(item.name)}">
        <span class="rarity"></span>
        ${itemIcon(item)}
        <span class="qty">${formatNumber(toNumber(item.quantity))}</span>
      </button>`;
  });

  const total = items.length;
  const maxSlots = Math.max(6, toNumber(inventoryMeta().maxSlots) || 36);
  const target = Math.max(maxSlots, Math.ceil(Math.max(1, total) / 6) * 6);
  for (let index = total; index < target; index += 1) {
    cells.push('<span class="inv-slot is-empty" aria-hidden="true"><span>&#10022;</span></span>');
  }

  const emptyMessage = total === 0
    ? `<p class="inv-no-items">${esc(
        state.inventory.search ? "Nenhum item corresponde \u00e0 busca." : "Nenhum item nesta categoria."
      )}</p>`
    : "";

  host.innerHTML = emptyMessage + cells.join("");

  host.querySelectorAll(".inv-slot[data-item]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = /** @type {HTMLElement} */ (button).dataset.item || "";
      state.inventory.selectedId = id;
      state.inventory.pendingDiscard = "";
      renderInventoryGrid();
      renderInventoryDetail();
    });
  });
}

function renderInventoryDetail() {
  const host = document.getElementById("invDetail");
  if (!host) return;
  const item = selectedInventoryItem();
  const meta = inventoryMeta();
  const shortcuts = Array.isArray(meta.shortcuts) ? meta.shortcuts : [];

  if (!item) {
    host.innerHTML = `
      <div class="inv-detail-empty">
        <p>Selecione um item para ver os detalhes.</p>
      </div>`;
    return;
  }

  const rarity = itemRarity(item);
  const isConsumable = Boolean(item.consumable);
  const pending = state.inventory.pendingDiscard === item.id;
  const boundSlot = shortcuts.indexOf(item.id);

  host.style.setProperty("--rarity", rarity.color);
  host.innerHTML = `
    <div class="inv-detail-art" style="color:${rarity.color}">${itemIcon(item)}</div>
    <p class="inv-rarity" style="--rarity:${rarity.color}">${esc(rarity.label)}</p>
    <h3 class="inv-detail-name">${esc(item.name)}</h3>
    <p class="inv-detail-cat">${esc(item.category || "Geral")}</p>
    <p class="inv-detail-desc">${esc(item.description || "Sem descricao.")}</p>
    <div class="inv-stats">
      <div class="inv-stat"><span>Quantidade</span><b>${formatNumber(toNumber(item.quantity))}</b></div>
      <div class="inv-stat"><span>Peso unit\u00e1rio</span><b>${formatWeight(toNumber(item.weight))} kg</b></div>
      <div class="inv-stat"><span>Tipo</span><b>${item.stackable ? "Acumul\u00e1vel" : "\u00danico"}</b></div>
      <div class="inv-stat"><span>Raridade</span><b>${esc(rarity.label)}</b></div>
    </div>
    <div class="inv-actions">
      ${
        isConsumable
          ? '<button class="btn-gold" type="button" data-inv-action="use">Usar item</button>'
          : '<p class="inv-detail-note">Item de roleplay. Nao possui uso direto.</p>'
      }
      <button class="btn-ghost ${pending ? "is-danger" : ""}" type="button" data-inv-action="discard">${
        pending ? "Confirmar descarte" : "Descartar 1"
      }</button>
      ${
        isConsumable
          ? `<p class="inv-bind-label">Vincular atalho r\u00e1pido</p>
             <div class="inv-bind">${[0, 1, 2, 3]
               .map(
                 (slot) =>
                   `<button type="button" data-inv-action="bind" data-slot="${slot}" class="${
                     boundSlot === slot ? "is-bound" : ""
                   }">F${slot + 1}</button>`
               )
               .join("")}</div>`
          : ""
      }
      <p class="inv-detail-note">Itens de roleplay ficam separados do invent\u00e1rio nativo do jogo.</p>
    </div>`;

  host.querySelectorAll("[data-inv-action]").forEach((button) => {
    button.addEventListener("click", () => {
      const elButton = /** @type {HTMLElement} */ (button);
      const action = elButton.dataset.invAction || "";
      const slot = Math.trunc(Number(elButton.dataset.slot || 0));
      handleInventoryAction(action, item, slot);
    });
  });
}

function renderInventoryFoot() {
  const weightHost = document.getElementById("invWeight");
  const slotsHost = document.getElementById("invSlots");
  const quickHost = document.getElementById("quickRow");
  const meta = inventoryMeta();
  const items = inventoryItems();
  const weight = Math.max(0, toNumber(meta.weight));
  const maxWeight = Math.max(1, toNumber(meta.maxWeight) || 60);
  const slots = Math.max(0, toNumber(meta.slots) || items.length);
  const maxSlots = Math.max(1, toNumber(meta.maxSlots) || 36);
  const percent = Math.min(100, Math.round((weight / maxWeight) * 100));
  const shortcuts = Array.isArray(meta.shortcuts) ? meta.shortcuts : [null, null, null, null];

  if (weightHost) {
    weightHost.classList.toggle("is-alert", percent >= 80);
    weightHost.innerHTML = `
      <div class="inv-weight-line"><b>${formatWeight(weight)} / ${formatWeight(maxWeight)} kg</b></div>
      <div class="inv-weight-bar"><i style="width:${percent}%"></i></div>`;
  }

  if (slotsHost) {
    slotsHost.innerHTML = `Espa\u00e7os <b>${formatNumber(slots)}</b> / ${formatNumber(maxSlots)} slots`;
  }

  if (quickHost) {
    quickHost.innerHTML = [0, 1, 2, 3]
      .map((slot) => {
        const itemId = typeof shortcuts[slot] === "string" ? shortcuts[slot] : "";
        const item = items.find((entry) => entry.id === itemId) || null;
        return `
          <button class="quick-slot ${item ? "is-filled" : "is-empty"}" type="button" data-quick="${slot}" title="F${
          slot + 1
        }${item ? ` - ${esc(item.name)}` : ""}">
            <span class="qs-key">F${slot + 1}</span>
            <span class="qs-icon">${item ? itemIcon(item) : "&#10022;"}</span>
            ${item ? `<span class="qs-clear" data-clear="${slot}" title="Limpar atalho">&#215;</span>` : ""}
          </button>`;
      })
      .join("");

    quickHost.querySelectorAll(".quick-slot").forEach((button) => {
      button.addEventListener("click", (event) => {
        const target = /** @type {HTMLElement} */ (event.target);
        const slot = Math.trunc(Number(/** @type {HTMLElement} */ (button).dataset.quick || 0));
        if (target.dataset.clear !== undefined) {
          callEvent(
            "hcrp-escmenu:inventory",
            JSON.stringify({ action: "shortcut", slot, itemId: "" })
          );
          return;
        }
        useShortcut(slot);
      });
    });
  }
}

/**
 * @param {string} action
 * @param {any} item
 * @param {number} slot
 */
function handleInventoryAction(action, item, slot) {
  if (action === "use") {
    callEvent("hcrp-escmenu:inventory", JSON.stringify({ action: "use", itemId: item.id }));
    return;
  }

  if (action === "discard") {
    if (state.inventory.pendingDiscard !== item.id) {
      state.inventory.pendingDiscard = item.id;
      renderInventoryDetail();
      if (invDiscardTimer !== null) clearTimeout(invDiscardTimer);
      invDiscardTimer = setTimeout(() => {
        state.inventory.pendingDiscard = "";
        renderInventoryDetail();
      }, 3500);
      return;
    }

    state.inventory.pendingDiscard = "";
    if (invDiscardTimer !== null) clearTimeout(invDiscardTimer);
    callEvent("hcrp-escmenu:inventory", JSON.stringify({ action: "discard", itemId: item.id }));
    return;
  }

  if (action === "bind") {
    callEvent(
      "hcrp-escmenu:inventory",
      JSON.stringify({ action: "shortcut", slot, itemId: item.consumable ? item.id : "" })
    );
  }
}

/** @param {number} slot */
function useShortcut(slot) {
  const meta = inventoryMeta();
  const shortcuts = Array.isArray(meta.shortcuts) ? meta.shortcuts : [];
  const itemId = typeof shortcuts[slot] === "string" ? shortcuts[slot] : "";
  if (!itemId) return;
  const item = inventoryItems().find((entry) => entry.id === itemId) || null;
  if (!item) return;
  if (!item.consumable) {
    showToast("Esse item nao pode ser usado por atalho.", true);
    return;
  }
  callEvent("hcrp-escmenu:inventory", JSON.stringify({ action: "use", itemId }));
}

function renderSpells() {
  const snap = state.snapshot || {};
  const client = snap.client || {};
  const spells = client.spells || {};
  const loadouts = Array.isArray(spells.loadouts) ? spells.loadouts : [];

  if (!loadouts.length) {
    setPage(
      "Magias",
      "Conjuntos equipados no personagem",
      `<div class="empty"><strong>Conjuntos indisponiveis</strong><span>O jogo ainda nao liberou o QuickActionManager. Feche o menu, aguarde o mundo carregar e tente de novo.</span></div>`
    );
    return;
  }

  const sets = loadouts
    .map((loadout) => {
      const slots = Array.isArray(loadout.slots) ? loadout.slots : [];
      const rows = [0, 1, 2, 3]
        .map((index) => {
          const name = slots[index] ? spellLabel(slots[index]) : "";
          return `<div class="spell-slot ${name ? "" : "is-empty"}"><span class="key">${index + 1}</span><span>${
            name ? esc(name) : "Slot vazio"
          }</span></div>`;
        })
        .join("");

      return `
        <article class="spell-set ${loadout.current ? "is-current" : ""}">
          <header class="spell-set-head">
            <span>Conjunto ${toNumber(loadout.index) + 1}</span>
            ${loadout.current ? '<span class="chip">Ativo</span>' : ""}
          </header>
          <div class="spell-slots">${rows}</div>
        </article>`;
    })
    .join("");

  setPage(
    "Magias",
    "Conjuntos e slots equipados no seu personagem",
    `<p class="section-title">Conjuntos de magias</p><div class="spell-sets">${sets}</div>
     <p class="muted" style="margin-top:16px;font-size:12px;line-height:1.6">A troca de magias e feita pela equipe durante as aulas e atividades. As teclas 1 a 4 selecionam o slot no conjunto ativo.</p>`
  );
}

function renderAcademy() {
  const snap = state.snapshot || {};
  const client = snap.client || {};
  const player = snap.player || {};
  const progression = client.progression || {};
  const level = toNumber(progression.level) > 0 ? toNumber(progression.level) : toNumber(player.level);
  const points = toNumber(progression.points);
  const bounds = progression.bounds && typeof progression.bounds === "object" ? progression.bounds : null;
  const start = bounds ? toNumber(bounds.start) : 0;
  const end = bounds ? toNumber(bounds.end) : 0;
  const percent = end > start ? Math.min(100, Math.max(0, Math.round(((points - start) / (end - start)) * 100))) : 0;
  const talentPoints = toNumber(client.talentPoints);

  setPage(
    "Academia",
    "Seu progresso academico em Hogwarts",
    `<div class="stat-grid">
      <div class="stat"><div class="stat-label">Nivel</div><div class="stat-value">${formatNumber(
        level
      )}</div><div class="stat-note">${esc(houseLabel(player.house))}</div></div>
      <div class="stat"><div class="stat-label">Experiencia</div><div class="stat-value">${formatNumber(
        points
      )}</div><div class="stat-note">${bounds ? `proximo nivel em ${formatNumber(end)}` : "XP do jogo"}</div>
        <div class="progress"><i style="width:${percent}%"></i></div></div>
      <div class="stat"><div class="stat-label">Pontos de talento</div><div class="stat-value">${
        talentPoints < 0 ? "&mdash;" : formatNumber(talentPoints)
      }</div><div class="stat-note">Disponiveis para gastar</div></div>
    </div>
    <div class="empty"><strong>Arvore de talentos</strong><span>Os talentos e as aulas nativas continuam no jogo. Use o Guia de Campo original ao pausar pelo jogo base para investir seus pontos.</span></div>`
  );
}

function renderPets() {
  const snap = state.snapshot || {};
  const pets = Array.isArray(snap.pets) ? snap.pets : [];

  if (!pets.length) {
    setPage(
      "Pets",
      "Criaturas resgatadas no seu Nab-Sack",
      `<div class="empty"><strong>Nenhuma criatura capturada</strong><span>Use o Nab-Sack no jogo para resgatar criaturas. Elas aparecem aqui automaticamente.</span></div>`
    );
    return;
  }

  const cards = pets
    .map((pet) => {
      const mark = String(pet.name || speciesLabel(pet.species) || "?").charAt(0).toUpperCase();
      return `
        <article class="pet-card">
          <div class="pet-mark">${esc(mark)}</div>
          <div>
            <div class="pet-name">${esc(pet.name || "Sem nome")}</div>
            <div class="pet-meta">${esc(speciesLabel(pet.species) || "Criatura")} \u00b7 ${
              pet.gender === "female" ? "Femea" : "Macho"
            }</div>
          </div>
        </article>`;
    })
    .join("");

  setPage("Pets", `${formatNumber(pets.length)} criatura(s) no seu Nab-Sack`, `<div class="pet-grid">${cards}</div>`);
}

function renderMap() {
  const snap = state.snapshot || {};
  const player = snap.player || {};
  const online = Array.isArray(snap.online) ? snap.online : [];
  const position = player.position || null;
  const region = player.region || "Local desconhecido";
  const coords = position
    ? `X ${formatNumber(toNumber(position.x))} \u00b7 Y ${formatNumber(toNumber(position.y))} \u00b7 Z ${formatNumber(
        toNumber(position.z)
      )}`
    : "Coordenadas indisponiveis";

  const rows = online.length
    ? online
        .map(
          (other) => `
        <div class="online-row">
          <span style="color:var(--ink);font-family:var(--serif)">${esc(other.name)}${
            other.id === player.id ? " (voce)" : ""
          }</span>
          <span>${esc(houseLabel(other.house))}${other.region ? " \u00b7 " + esc(other.region) : ""}</span>
        </div>`
        )
        .join("")
    : `<div class="empty"><strong>Ninguem por perto</strong><span>Nenhum jogador online neste momento.</span></div>`;

  setPage(
    "Mapa",
    "Sua localizacao e jogadores online",
    `<div class="map-grid">
      <div class="map-block">
        <p class="section-title">Sua localizacao</p>
        <div class="map-region">${esc(region)}</div>
        <div class="map-coords">${esc(coords)}<br/>Mapa: ${esc(player.areaId || "Overland")}</div>
      </div>
      <div class="map-block">
        <p class="section-title">Jogadores online (${formatNumber(online.length)})</p>
        <div class="online-list">${rows}</div>
      </div>
    </div>
    <p class="muted" style="margin-top:16px;font-size:12px">O mapa nativo continua acessivel pelo jogo base. Este painel mostra o servidor.</p>`
  );
}

function renderHouseCup() {
  const snap = state.snapshot || {};
  const standings = Array.isArray(snap.houseCup) ? snap.houseCup : [];
  const myHouse = snap.player ? snap.player.house : null;
  const max = standings.reduce((top, row) => Math.max(top, toNumber(row.points)), 0) || 1;

  if (!standings.length) {
    setPage("Taca das Casas", "Classificacao do servidor", `<div class="empty"><strong>Sem pontuacao</strong><span>A Copa ainda nao registrou pontos.</span></div>`);
    return;
  }

  const rows = standings
    .map((row, index) => {
      const points = toNumber(row.points);
      const width = Math.max(2, Math.round((points / max) * 100));
      const mine = myHouse && row.id === myHouse;
      return `
        <div class="standing ${mine ? "is-mine" : ""}">
          <span class="standing-pos">${index + 1}</span>
          <span class="standing-name">${esc(row.label)}${mine ? ' <span class="gold">(sua casa)</span>' : ""}</span>
          <span class="standing-bar"><i style="width:${width}%;--house:${esc(row.color)}"></i></span>
          <span class="standing-points">${formatNumber(points)}</span>
        </div>`;
    })
    .join("");

  setPage("Taca das Casas", "Classificacao ao vivo do servidor", `<div class="standings">${rows}</div>`);
}

function renderSettings() {
  const particles = state.settings.particles;
  const motion = state.settings.motion;

  setPage(
    "Configuracoes",
    "Preferencias deste menu (salvas no seu cliente)",
    `<div class="settings-list">
      <div class="setting-row">
        <div><p>Particulas douradas</p><small>Poeira magica flutuando pelo menu.</small></div>
        <button class="toggle ${particles ? "is-on" : ""}" type="button" data-setting="particles" aria-label="Particulas"></button>
      </div>
      <div class="setting-row">
        <div><p>Animacoes</p><small>Transicoes suaves ao abrir e navegar.</small></div>
        <button class="toggle ${motion ? "is-on" : ""}" type="button" data-setting="motion" aria-label="Animacoes"></button>
      </div>
    </div>
    <p class="muted" style="margin-top:18px;font-size:12px;line-height:1.6">Para sair do menu, pressione Esc. As configuracoes ficam salvas neste computador.</p>`
  );

  el.detailBody.querySelectorAll(".toggle").forEach((button) => {
    button.addEventListener("click", () => {
      const elButton = /** @type {HTMLElement} */ (button);
      const key = elButton.dataset.setting === "particles" ? "particles" : "motion";
      state.settings[key] = !state.settings[key];
      elButton.classList.toggle("is-on", state.settings[key]);
      saveSettings();
      applySettings();
      if (key === "particles") {
        if (state.settings.particles) startParticles();
        else stopParticles();
      }
    });
  });
}

function renderTickets() {
  const snap = state.snapshot || {};
  const tickets = Array.isArray(snap.tickets) ? snap.tickets : [];

  const list = tickets.length
    ? tickets
        .map(
          (ticket) => `
        <article class="ticket">
          <div class="ticket-top">
            <span class="ticket-subject">${esc(ticket.subject)}</span>
            <span class="ticket-status ${ticket.status === "fechado" ? "is-closed" : ""}">${esc(
              ticket.status
            )}</span>
          </div>
          <p class="ticket-body">${esc(ticket.message)}</p>
          <div class="ticket-meta">${esc(ticket.id)} \u00b7 ${esc(formatDate(toNumber(ticket.createdAt)))}</div>
        </article>`
        )
        .join("")
    : `<div class="empty"><strong>Nenhum ticket</strong><span>Abra um ticket para falar com a equipe do servidor.</span></div>`;

  setPage(
    "Tickets",
    "Fale com a equipe do servidor",
    `<form class="ticket-form" id="ticketForm">
      <div class="field"><label for="ticketSubject">Assunto</label><input id="ticketSubject" maxlength="80" placeholder="Ex.: Problema com minha casa" /></div>
      <div class="field"><label for="ticketMessage">Descricao</label><textarea id="ticketMessage" maxlength="1000" placeholder="Explique o que aconteceu, com o maximo de detalhes."></textarea></div>
      <button class="btn-gold" id="ticketSend" type="submit">Enviar ticket</button>
    </form>
    <p class="section-title">Seus tickets recentes</p>
    <div class="ticket-list">${list}</div>`
  );

  const form = /** @type {HTMLFormElement|null} */ (document.getElementById("ticketForm"));
  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const subjectEl = /** @type {HTMLInputElement|null} */ (document.getElementById("ticketSubject"));
      const messageEl = /** @type {HTMLTextAreaElement|null} */ (document.getElementById("ticketMessage"));
      const sendBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("ticketSend"));
      const subject = subjectEl ? subjectEl.value.trim() : "";
      const message = messageEl ? messageEl.value.trim() : "";

      if (subject.length < 3 || message.length < 10) {
        showToast("Escreva um assunto e uma descricao com pelo menos 10 caracteres.", true);
        return;
      }

      if (sendBtn) {
        sendBtn.disabled = true;
        sendBtn.textContent = "Enviando...";
      }
      callEvent("hcrp-escmenu:ticket", JSON.stringify({ subject, message }));
    });
  }
}

// ---------------------------------------------------------------------------
// Configuracoes locais
// ---------------------------------------------------------------------------

const SETTINGS_KEY = "hcrp-escmenu:settings";

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      state.settings.particles = parsed.particles !== false;
      state.settings.motion = parsed.motion !== false;
    }
  } catch {
    // Sem localStorage: usa os padroes.
  }
}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
  } catch {
    // Web View sem armazenamento persistente.
  }
}

function applySettings() {
  document.body.classList.toggle("no-particles", !state.settings.particles);
  document.body.classList.toggle("no-motion", !state.settings.motion);
}

// ---------------------------------------------------------------------------
// Particulas
// ---------------------------------------------------------------------------

/** @type {Array<{ x: number, y: number, r: number, speed: number, drift: number, phase: number, alpha: number }>} */
let particles = [];
/** @type {number|null} */
let particleFrame = null;

function resizeParticles() {
  const ratio = window.devicePixelRatio || 1;
  el.canvas.width = Math.max(1, Math.floor(window.innerWidth * ratio));
  el.canvas.height = Math.max(1, Math.floor(window.innerHeight * ratio));
  seedParticles();
}

function seedParticles() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const count = Math.min(70, Math.max(24, Math.round((width * height) / 42000)));
  particles = Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: 0.6 + Math.random() * 1.9,
    speed: 6 + Math.random() * 20,
    drift: (Math.random() - 0.5) * 14,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.12 + Math.random() * 0.42,
  }));
}

function stopParticles() {
  if (particleFrame !== null) {
    cancelAnimationFrame(particleFrame);
    particleFrame = null;
  }
  const context = el.canvas.getContext("2d");
  if (context) {
    context.clearRect(0, 0, el.canvas.width, el.canvas.height);
  }
}

function startParticles() {
  if (!state.settings.particles) return;
  if (particleFrame !== null) return;
  const context = el.canvas.getContext("2d");
  if (!context) return;

  let last = performance.now();
  const ratio = window.devicePixelRatio || 1;

  /** @param {number} now */
  const frame = (now) => {
    const delta = Math.min(0.05, (now - last) / 1000);
    last = now;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, window.innerWidth, window.innerHeight);

    for (const particle of particles) {
      particle.y -= particle.speed * delta;
      particle.phase += delta * 0.8;
      particle.x += Math.sin(particle.phase) * particle.drift * delta;
      if (particle.y < -8) {
        particle.y = window.innerHeight + 8;
        particle.x = Math.random() * window.innerWidth;
      }
      if (particle.x < -8) particle.x = window.innerWidth + 8;
      if (particle.x > window.innerWidth + 8) particle.x = -8;

      context.beginPath();
      context.arc(particle.x, particle.y, particle.r, 0, Math.PI * 2);
      context.fillStyle = `rgba(230, 205, 147, ${particle.alpha})`;
      context.shadowColor = "rgba(200, 169, 106, 0.75)";
      context.shadowBlur = 8;
      context.fill();
    }
    context.shadowBlur = 0;
    particleFrame = requestAnimationFrame(frame);
  };

  particleFrame = requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// Toast e ciclo de vida
// ---------------------------------------------------------------------------

/** @type {any} */
let toastTimer = null;

/**
 * @param {string} message
 * @param {boolean} [isError]
 */
function showToast(message, isError) {
  if (!message) return;
  el.toast.textContent = message;
  el.toast.classList.toggle("is-error", Boolean(isError));
  el.toast.hidden = false;
  requestAnimationFrame(() => el.toast.classList.add("is-visible"));
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.remove("is-visible");
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 260);
  }, 3200);
}

function closeMenu() {
  document.body.classList.add("is-closing");
  setTimeout(() => callEvent("hcrp-escmenu:close", null), 180);
}

// ---------------------------------------------------------------------------
// Eventos da ponte
// ---------------------------------------------------------------------------

window.addEventListener("hcrp-escmenu:data", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  if (!payload || typeof payload !== "object") return;
  if (payload.error) {
    showToast(String(payload.error), true);
    return;
  }
  state.snapshot = payload;
  renderBoard();
  if (state.page !== "mural") renderPage(state.page);
});

window.addEventListener("hcrp-escmenu:portrait", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  const image = payload && typeof payload.image === "string" ? payload.image : "";
  if (!image) return;
  state.portrait = image;
  el.portraitImage.src = image;
  el.portraitImage.hidden = false;
  el.portraitFallback.style.opacity = "0";
});

window.addEventListener("hcrp-escmenu:actionResult", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  if (!payload || typeof payload !== "object") return;
  showToast(String(payload.message || ""), !payload.ok);
});

window.addEventListener("hcrp-escmenu:ticketResult", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  if (!payload || typeof payload !== "object") return;
  showToast(String(payload.message || ""), !payload.ok);
  const sendBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("ticketSend"));
  if (sendBtn) {
    sendBtn.disabled = false;
    sendBtn.textContent = "Enviar ticket";
  }
  if (payload.ok) {
    const subjectEl = /** @type {HTMLInputElement|null} */ (document.getElementById("ticketSubject"));
    const messageEl = /** @type {HTMLTextAreaElement|null} */ (document.getElementById("ticketMessage"));
    if (subjectEl) subjectEl.value = "";
    if (messageEl) messageEl.value = "";
    callEvent("hcrp-escmenu:refresh", null);
  }
});

window.addEventListener("keydown", (event) => {
  if (state.page === "inventario" && /^F[1-4]$/.test(event.key)) {
    event.preventDefault();
    useShortcut(Number(event.key.slice(1)) - 1);
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    closeMenu();
  }
});

window.addEventListener("resize", () => {
  if (state.settings.particles) resizeParticles();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    stopParticles();
  } else if (state.settings.particles) {
    startParticles();
  }
});

// ---------------------------------------------------------------------------
// Inicializacao
// ---------------------------------------------------------------------------

buildNavigation();
loadSettings();
applySettings();

el.purseGoldIcon.innerHTML =
  '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.6" fill="#c8a96a" stroke="#f0daa4" stroke-width="1.2"/><circle cx="12" cy="12" r="6.4" fill="none" stroke="#8c7243" stroke-width="1"/><path d="M9.4 9.4h5.2M12 9.4v5.4" stroke="#6b5527" stroke-width="1.5" stroke-linecap="round"/></svg>';
el.purseGemsIcon.innerHTML =
  '<svg viewBox="0 0 24 24"><path d="m12 3 6 5-6 13L6 8Z" fill="#9b6bd6" stroke="#d6bdf5" stroke-width="1"/><path d="M6 8h12M12 3v18" fill="none" stroke="#4b2a78" stroke-width=".9"/></svg>';

document.querySelector(".backdrop")?.addEventListener("click", () => closeMenu());

el.backBtn.addEventListener("click", () => activate("mural"));

el.refreshBtn.addEventListener("click", () => {
  el.refreshBtn.textContent = "Atualizando...";
  callEvent("hcrp-escmenu:refresh", null);
  setTimeout(() => {
    el.refreshBtn.textContent = "Atualizar";
  }, 900);
});

activate("mural");
resizeParticles();
if (state.settings.particles) startParticles();
requestAnimationFrame(() => {
  document.body.classList.remove("is-loading");
  document.body.classList.add("is-open");
});
callEvent("hcrp-escmenu:ready", null);
