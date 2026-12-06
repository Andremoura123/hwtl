/**
 * hcrp-hud (UI)
 * ------------------------------------------------------------------
 * Renderiza os dados reais enviados por client/main.js e server/main.js
 * para a HUD permanente do Eldoria RP.
 */

const MONTH_NAMES = [
  "JANEIRO",
  "FEVEREIRO",
  "MAR\u00c7O",
  "ABRIL",
  "MAIO",
  "JUNHO",
  "JULHO",
  "AGOSTO",
  "SETEMBRO",
  "OUTUBRO",
  "NOVEMBRO",
  "DEZEMBRO",
];

const VOICE_MODES = ["SUSSURRANDO", "NORMAL", "BERRANDO"];

const SHORTCUT_ICONS = {
  flask:
    '<svg viewBox="0 0 24 24"><path d="M9.4 3.4h5.2v2.2h-5.2z" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10.4 5.6v4.2L6.7 16.4c-.9 1.6 0 3.6 1.9 3.6h6.8c1.9 0 2.8-2 1.9-3.6l-3.7-6.6V5.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8.4 14.8h7.2" stroke="currentColor" stroke-width="1.2" opacity=".75"/></svg>',
  mug:
    '<svg viewBox="0 0 24 24"><path d="M5 7h10v11H7a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M15 9.4h2.4a2.3 2.3 0 0 1 0 4.6H15" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 4.6v1.6M11 4.6v1.6" stroke="currentColor" stroke-width="1.2"/></svg>',
  candy:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8.2 9.4 4 7.6l1.4 4.4L4 16.4l4.2-1.8M15.8 9.4 20 7.6l-1.4 4.4L20 16.4l-4.2-1.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  water:
    '<svg viewBox="0 0 24 24"><path d="M12 3.2C9 7.8 6.4 11 6.4 14.6a5.6 5.6 0 0 0 11.2 0C17.6 11 15 7.8 12 3.2Z" fill="rgba(105, 190, 232, 0.35)" stroke="#7fd0f7" stroke-width="1.6" stroke-linejoin="round"/><path d="M9.6 14.5a2.4 2.4 0 0 0 2.4 2.4" fill="none" stroke="#d8f4ff" stroke-width="1.2" stroke-linecap="round"/></svg>',
  bread:
    '<svg viewBox="0 0 24 24"><path d="M5.2 12.2c0-3.4 3-5.6 6.8-5.6s6.8 2.2 6.8 5.6v4.6c0 1-.8 1.8-1.8 1.8H7c-1 0-1.8-.8-1.8-1.8v-4.6Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 8.8 10.6 12M12.4 8.2 14 11.8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  scroll:
    '<svg viewBox="0 0 24 24"><path d="M7 4.4h11.4a2 2 0 0 1 0 4H7a2 2 0 0 1 0-4ZM7 8.4v10.2h9.4a2 2 0 0 0 2-2V8.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  cauldron:
    '<svg viewBox="0 0 24 24"><path d="M4.4 8.8h15.2v4.6a6.4 6.4 0 0 1-6.4 6.2h-2.4a6.4 6.4 0 0 1-6.4-6.2z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  book:
    '<svg viewBox="0 0 24 24"><path d="M4 5.6c2.8-1 5.4-1 8 .8v13c-2.6-1.8-5.2-1.8-8-.8zM20 5.6c-2.8-1-5.4-1-8 .8v13c2.6-1.8 5.2-1.8 8-.8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  shirt:
    '<svg viewBox="0 0 24 24"><path d="M8.8 4 4.6 6.2l1.9 4 2.1-.9V20h7.2V9.3l2.1.9 1.9-4L15.2 4c-.5 1.4-1.7 2.2-3.2 2.2S9.3 5.4 8.8 4Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  feather:
    '<svg viewBox="0 0 24 24"><path d="M19.6 4.4c-6 0-10.6 3-12.4 8.6-.7 2.2-.8 4.4-.8 6.6 2.2 0 4.4-.1 6.6-.8 5.6-1.8 8.6-6.4 8.6-12.4Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  star:
    '<svg viewBox="0 0 24 24"><path d="m12 3.4 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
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

const HOUSE_PALETTES = {
  Gryffindor: { a: "#7f181c", b: "#c89d3c", glyph: "L", label: "Grifin\u00f3ria" },
  Slytherin: { a: "#174b34", b: "#9fb0a8", glyph: "S", label: "Sonserina" },
  Ravenclaw: { a: "#1d386a", b: "#b38a4c", glyph: "C", label: "Corvinal" },
  Hufflepuff: { a: "#a47a16", b: "#262320", glyph: "T", label: "Lufa-Lufa" },
};

const el = {
  crest: /** @type {HTMLElement} */ (document.getElementById("playerCrest")),
  name: /** @type {HTMLElement} */ (document.getElementById("playerName")),
  level: /** @type {HTMLElement} */ (document.getElementById("playerLevel")),
  xpTrack: /** @type {HTMLElement} */ (document.getElementById("xpTrack")),
  xpFill: /** @type {HTMLElement} */ (document.getElementById("xpFill")),
  xpPercent: /** @type {HTMLElement} */ (document.getElementById("xpPercent")),
  healthTrack: /** @type {HTMLElement} */ (document.getElementById("healthTrack")),
  healthFill: /** @type {HTMLElement} */ (document.getElementById("healthFill")),
  healthPercent: /** @type {HTMLElement} */ (document.getElementById("healthPercent")),
  galleons: /** @type {HTMLElement} */ (document.getElementById("galleonsValue")),
  slot0: /** @type {HTMLElement} */ (document.getElementById("slot0")),
  slot1: /** @type {HTMLElement} */ (document.getElementById("slot1")),
  slotIcon0: /** @type {HTMLElement} */ (document.getElementById("slotIcon0")),
  slotIcon1: /** @type {HTMLElement} */ (document.getElementById("slotIcon1")),
  slot2: /** @type {HTMLElement} */ (document.getElementById("slot2")),
  slot3: /** @type {HTMLElement} */ (document.getElementById("slot3")),
  slotIcon2: /** @type {HTMLElement} */ (document.getElementById("slotIcon2")),
  slotIcon3: /** @type {HTMLElement} */ (document.getElementById("slotIcon3")),
  clock: /** @type {HTMLElement} */ (document.getElementById("worldClock")),
  dateText: /** @type {HTMLElement} */ (document.getElementById("worldDateText")),
  onlineCount: /** @type {HTMLElement} */ (document.getElementById("onlineCount")),
  registeredCount: /** @type {HTMLElement} */ (document.getElementById("registeredCount")),
  needHunger: /** @type {HTMLElement} */ (document.getElementById("needHunger")),
  needThirst: /** @type {HTMLElement} */ (document.getElementById("needThirst")),
  needHealth: /** @type {HTMLElement} */ (document.getElementById("needHealth")),
  needDefense: /** @type {HTMLElement} */ (document.getElementById("needDefense")),
  hungerVal: /** @type {HTMLElement} */ (document.getElementById("hungerVal")),
  thirstVal: /** @type {HTMLElement} */ (document.getElementById("thirstVal")),
  healthVal: /** @type {HTMLElement} */ (document.getElementById("healthVal")),
  defenseVal: /** @type {HTMLElement} */ (document.getElementById("defenseVal")),
  voiceCluster: /** @type {HTMLElement} */ (document.getElementById("voiceCluster")),
  voiceBars: Array.from(document.querySelectorAll("#voiceBars .vbar")),
  voiceMode: /** @type {HTMLElement} */ (document.getElementById("voiceMode")),
  voiceRange: /** @type {HTMLElement} */ (document.getElementById("voiceRange")),
};

const hudState = {
  house: /** @type {string|null} */ (null),
  voiceRanges: [3, 15, 25],
};

// Horario real de Brasilia, independente do relogio RP do servidor.
const BRASILIA_TIME = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function renderBrasiliaClock() {
  try {
    const parts = BRASILIA_TIME.formatToParts(new Date());
    const get = (type) => (parts.find((part) => part.type === type) || {}).value || "00";
    let hour = get("hour");
    if (hour === "24") hour = "00";
    el.clock.textContent = `${hour}:${get("minute")}`;
  } catch {
    // Mantem o ultimo horario valido caso Intl nao esteja disponivel.
  }
}

renderBrasiliaClock();
setInterval(renderBrasiliaClock, 1000);

/**
 * @param {unknown} raw
 * @returns {any}
 */
function parseDetail(raw) {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw && typeof raw === "object" ? raw : null;
}

/**
 * @param {number} n
 * @returns {string}
 */
function formatInt(n) {
  return Math.max(0, Math.trunc(Number(n) || 0)).toLocaleString("pt-BR");
}

/**
 * @param {number} value
 * @returns {"normal"|"warn"|"crit"}
 */
function needLevelState(value) {
  if (value <= 15) return "crit";
  if (value <= 35) return "warn";
  return "normal";
}

/**
 * Enche/esvazia o icone do indicador de baixo para cima.
 * @param {HTMLElement} item
 * @param {number} value 0-100
 */
function setNeedFill(item, value) {
  const icon = /** @type {HTMLElement|null} */ (item.querySelector(".need-icon"));
  if (!icon) return;
  const level = Math.max(0, Math.min(100, Math.trunc(value)));
  icon.style.setProperty("--fill", `${level}%`);
}

/** Arquivo do brasao original de cada casa (hcrp-escmenu/ui/icons/houses/). */
const HOUSE_CREST_FILES = {
  Gryffindor: "grifinoria",
  Hufflepuff: "lufa-lufa",
  Ravenclaw: "corvinal",
  Slytherin: "sonserina",
};

/**
 * Desenha o brasao detalhado da casa do personagem.
 * @param {string|null} house
 * @returns {string}
 */
function buildCrestSvg(house) {
  // Brasao original da casa (mesma imagem do menu, pasta do hcrp-escmenu).
  const crestFile = house && HOUSE_CREST_FILES[/** @type {keyof typeof HOUSE_CREST_FILES} */ (house)];
  if (crestFile) {
    return `<img class="crest-img" src="fw://resources/hcrp-escmenu/ui/icons/houses/${crestFile}.png" alt="" />`;
  }

  const palette = house && HOUSE_PALETTES[/** @type {keyof typeof HOUSE_PALETTES} */ (house)]
    ? HOUSE_PALETTES[/** @type {keyof typeof HOUSE_PALETTES} */ (house)]
    : { a: "#1e2430", b: "#9e7e44", glyph: "E", label: "Eldoria" };

  let emblem =
    '<path d="M50 30c-9 0-15 6-15 15 0 11 15 24 15 24s15-13 15-24c0-9-6-15-15-15Zm0 8a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z" fill="#ecd59e" opacity=".9"/>';
  if (house === "Gryffindor") {
    emblem =
      '<path d="M40 31c3-4 9-5 14-3 4 1 8 5 8 10 0 4-2 7-5 9l4 15-6-3-5 6-5-6-6 3 4-15c-3-2-5-5-5-9 0-3 1-5 2-7Z" fill="#f2cf7e" stroke="#471012" stroke-width="1.4" stroke-linejoin="round"/>';
  } else if (house === "Slytherin") {
    emblem =
      '<path d="M56 30c-8 0-13 5-13 11 0 6 12 7 12 13 0 5-5 9-14 9m14-33c4 0 7 3 6 7" fill="none" stroke="#d9e5df" stroke-width="4.2" stroke-linecap="round"/>';
  } else if (house === "Ravenclaw") {
    emblem =
      '<path d="M50 28 65 44l-8 2 4 16-11-6-11 6 4-16-8-2 15-16Z" fill="#e5c886" stroke="#122140" stroke-width="1.3" stroke-linejoin="round"/>';
  } else if (house === "Hufflepuff") {
    emblem =
      '<path d="M36 44c0-7 6-12 14-12s14 5 14 12c0 8-6 15-14 17-8-2-14-9-14-17Z" fill="#231f1b" stroke="#f0d186" stroke-width="2"/><path d="M44 37v16M56 37v16" stroke="#f0d186" stroke-width="2.4" stroke-linecap="round"/>';
  }

  return `
    <svg viewBox="0 0 100 116" role="img" aria-label="${palette.label}">
      <defs>
        <linearGradient id="crestGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f5dea2" />
          <stop offset="50%" stop-color="#c39845" />
          <stop offset="100%" stop-color="#7c5b22" />
        </linearGradient>
      </defs>
      <path d="M50 4 90 15v37c0 27-17 47-40 58C27 99 10 79 10 52V15Z" fill="#131110" stroke="url(#crestGold)" stroke-width="3.6"/>
      <path d="M50 10 83 19v32c0 23-14 40-33 50C31 91 17 74 17 51V19Z" fill="${palette.a}"/>
      <path d="M50 10v91C31 91 17 74 17 51V19Z" fill="${palette.b}" opacity="0.28"/>
      <path d="M17 51h66M50 10v91" stroke="url(#crestGold)" stroke-width="1.4" opacity="0.72"/>
      ${emblem}
      <path d="M50 4 56 12H44Z" fill="url(#crestGold)" />
    </svg>
  `;
}

/**
 * @param {HTMLElement} slotEl
 * @param {HTMLElement} iconEl
 * @param {{ itemId?: string, name?: string, icon?: string, quantity?: number, nativeId?: string, art?: string } | null} entry
 */
function renderShortcut(slotEl, iconEl, entry) {
  if (!entry || !entry.itemId) {
    slotEl.classList.remove("is-filled");
    slotEl.classList.add("is-empty");
    iconEl.innerHTML = "";
    return;
  }

  slotEl.classList.remove("is-empty");
  slotEl.classList.add("is-filled");
  slotEl.title = `${entry.name || entry.itemId} (${entry.quantity || 1}x)`;

  // Item do jogo: mesmo icone nativo do inventario (pasta do hcrp-escmenu).
  // Arquivo: icons/native/<id em minusculas, so letras e numeros>.png.
  const nativeKey = typeof entry.nativeId === "string" ? entry.nativeId.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  if (nativeKey) {
    const base = "fw://resources/hcrp-escmenu/ui/icons";
    const fallback = typeof entry.art === "string" && /^[a-z]+$/.test(entry.art) ? entry.art : "ingredient";
    iconEl.innerHTML = `<img class="shortcut-art" src="${base}/native/${nativeKey}.png" alt="" onerror="this.onerror=null;this.src='${base}/items/art_${fallback}.svg'">`;
    return;
  }

  if (ITEM_ART_IDS.has(entry.itemId)) {
    iconEl.innerHTML = `<img class="shortcut-art" src="icons/items/${encodeURIComponent(entry.itemId)}.svg" alt="">`;
    return;
  }

  const iconKey = entry.icon && SHORTCUT_ICONS[/** @type {keyof typeof SHORTCUT_ICONS} */ (entry.icon)]
    ? entry.icon
    : "star";
  iconEl.innerHTML = SHORTCUT_ICONS[/** @type {keyof typeof SHORTCUT_ICONS} */ (iconKey)];
}

/**
 * @param {any} data
 */
function applyPlayer(data) {
  if (!data || typeof data !== "object") return;

  if (typeof data.name === "string" && data.name.trim()) {
    el.name.textContent = data.name.trim();
  }

  const nextHouse = typeof data.house === "string" && data.house ? data.house : null;
  if (nextHouse !== hudState.house || !el.crest.innerHTML) {
    hudState.house = nextHouse;
    el.crest.innerHTML = buildCrestSvg(nextHouse);
  }

  if (typeof data.galleons === "number") {
    el.galleons.textContent = formatInt(data.galleons);
  }

  if (typeof data.hunger === "number") {
    const hunger = Math.max(0, Math.min(100, Math.trunc(data.hunger)));
    el.hungerVal.textContent = String(hunger);
    el.needHunger.dataset.state = needLevelState(hunger);
    setNeedFill(el.needHunger, hunger);
  }

  if (typeof data.thirst === "number") {
    const thirst = Math.max(0, Math.min(100, Math.trunc(data.thirst)));
    el.thirstVal.textContent = String(thirst);
    el.needThirst.dataset.state = needLevelState(thirst);
    setNeedFill(el.needThirst, thirst);
  }

  if (Array.isArray(data.shortcuts)) {
    renderShortcut(el.slot0, el.slotIcon0, data.shortcuts[0] || null);
    renderShortcut(el.slot1, el.slotIcon1, data.shortcuts[1] || null);
    renderShortcut(el.slot2, el.slotIcon2, data.shortcuts[2] || null);
    renderShortcut(el.slot3, el.slotIcon3, data.shortcuts[3] || null);
  }
}

/**
 * @param {any} data
 */
function applyWorld(data) {
  if (!data || typeof data !== "object") return;

  if (typeof data.day === "number" && typeof data.month === "number") {
    const dd = String(Math.max(1, Math.min(31, Math.trunc(data.day))));
    const monthName = MONTH_NAMES[Math.max(0, Math.min(11, Math.trunc(data.month) - 1))] || "JANEIRO";
    const yearNum = typeof data.year === "number" && data.year > 0 ? Math.trunc(data.year) : 1920;
    el.dateText.textContent = `${dd} DE ${monthName} DE ${yearNum}`;
  }

  if (typeof data.onlineCount === "number") {
    el.onlineCount.textContent = formatInt(data.onlineCount);
  }

  if (typeof data.registeredCount === "number") {
    el.registeredCount.textContent = formatInt(data.registeredCount);
  }

  if (Array.isArray(data.voiceRanges) && data.voiceRanges.length >= 3) {
    hudState.voiceRanges = data.voiceRanges.map((v) => Math.max(1, Math.round(Number(v) || 15)));
  }
}

/**
 * @param {any} data
 */
function applyClient(data) {
  if (!data || typeof data !== "object") return;

  if (typeof data.level === "number") {
    el.level.textContent = `N\u00cdVEL ${Math.max(1, Math.trunc(data.level))}`;
  }

  if (typeof data.xpPercent === "number") {
    const pct = Math.max(0, Math.min(100, Math.trunc(data.xpPercent)));
    el.xpFill.style.width = `${pct}%`;
    el.xpTrack.setAttribute("aria-valuenow", String(pct));
    el.xpPercent.textContent = `${pct}%`;
  }

  if (typeof data.health === "number") {
    const hp = Math.max(0, Math.min(100, Math.trunc(data.health)));
    el.healthVal.textContent = String(hp);
    el.needHealth.dataset.state = needLevelState(hp);
    el.healthFill.style.width = `${hp}%`;
    el.healthTrack.setAttribute("aria-valuenow", String(hp));
    el.healthPercent.textContent = `${hp}%`;
  }

  if (typeof data.defense === "number") {
    el.defenseVal.textContent = String(Math.max(0, Math.trunc(data.defense)));
  }
}

/**
 * @param {any} data
 */
function applyVoice(data) {
  if (!data || typeof data !== "object") return;

  const enabled = data.enabled !== false;
  const talking = Boolean(data.talking) && enabled;
  const tier = typeof data.tier === "number" ? Math.max(0, Math.min(2, Math.trunc(data.tier))) : 1;
  const level = talking ? Math.max(0.08, Math.min(1, Number(data.level) || 0.2)) : 0;

  el.voiceCluster.classList.toggle("is-talking", talking);
  el.voiceCluster.classList.toggle("is-muted", !enabled || data.hasMic === false);

  el.voiceMode.textContent = VOICE_MODES[tier] || "NORMAL";
  const rangeFromTier = hudState.voiceRanges[tier];
  const rawRange = typeof data.range === "number" && data.range > 0 ? data.range : rangeFromTier;
  const meters = Math.max(1, Math.round(tier === 1 && rawRange ? rawRange : rangeFromTier || rawRange || 15));
  el.voiceRange.textContent = `${meters} M`;

  const multipliers = [0.65, 1.0, 0.8];
  el.voiceBars.forEach((bar, index) => {
    const htmlBar = /** @type {HTMLElement} */ (bar);
    if (!talking) {
      htmlBar.style.height = "26%";
      return;
    }
    const pct = Math.max(28, Math.min(100, Math.round(level * 100 * (multipliers[index] || 1))));
    htmlBar.style.height = `${pct}%`;
  });
}

// Estado inicial limpo antes do primeiro evento do servidor.
el.crest.innerHTML = buildCrestSvg(null);

window.addEventListener("hcrp-hud:state", (event) => {
  const detail = parseDetail(/** @type {CustomEvent} */ (event).detail);
  if (!detail) return;
  if (detail.player) applyPlayer(detail.player);
  if (detail.world) applyWorld(detail.world);
});

window.addEventListener("hcrp-hud:player", (event) => {
  applyPlayer(parseDetail(/** @type {CustomEvent} */ (event).detail));
});

window.addEventListener("hcrp-hud:world", (event) => {
  applyWorld(parseDetail(/** @type {CustomEvent} */ (event).detail));
});

window.addEventListener("hcrp-hud:client", (event) => {
  applyClient(parseDetail(/** @type {CustomEvent} */ (event).detail));
});

window.addEventListener("hcrp-hud:voice", (event) => {
  applyVoice(parseDetail(/** @type {CustomEvent} */ (event).detail));
});

if (typeof callEvent === "function") {
  callEvent("hcrp-hud:ready", null);
}

