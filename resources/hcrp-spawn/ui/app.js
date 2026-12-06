/**
 * hcrp-spawn (UI)
 * ------------------------------------------------------------------
 * Tela "Onde sua historia continua?": carrossel de destinos. O card do
 * centro e o escolhido; "Viajar para ca" (ou Enter) envia a escolha.
 *
 * Imagens dos cards: ui/img/<id>.jpg ou .png (ex.: img/hogwarts.jpg).
 * A "Ultima posicao" usa img/last.* e, se nao existir, a de Hogwarts.
 * Sem imagem, o card mostra um icone sobre um fundo dourado escuro.
 */

const el = {
  overlay: /** @type {HTMLElement} */ (document.getElementById("spawnOverlay")),
  carousel: /** @type {HTMLElement} */ (document.getElementById("spawnCarousel")),
  dots: /** @type {HTMLElement} */ (document.getElementById("spawnDots")),
  travel: /** @type {HTMLButtonElement} */ (document.getElementById("spawnTravel")),
  entering: /** @type {HTMLElement} */ (document.getElementById("spawnEntering")),
  name: /** @type {HTMLElement} */ (document.getElementById("spawnName")),
};

/** Texto de cada destino conhecido (o resto usa o padrao). */
const DESCRIPTIONS = {
  last: "Voltar para onde você parou.",
  hogwarts: "O castelo da Escola de Magia e Bruxaria.",
  hogsmeade: "A única vila totalmente bruxa da Grã-Bretanha.",
  expresso: "A estação do Expresso de Hogwarts.",
};

const ICONS = {
  castle:
    '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M10 56V30l5-4 5 4v26M44 56V30l5-4 5 4v26M20 56V36h24v20M28 56v-9a4 4 0 0 1 8 0v9M24 36V22l8-10 8 10v14"/><path d="M6 56h52"/></svg>',
  village:
    '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8 56V32l14-12 14 12v24M36 40l10-9 10 9v16M18 56V44h8v12M6 56h52"/></svg>',
  train:
    '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="14" y="14" width="36" height="32" rx="6"/><path d="M14 32h36M24 46l-6 10M40 46l6 10M22 24h20"/><circle cx="22" cy="39" r="2"/><circle cx="42" cy="39" r="2"/></svg>',
  last:
    '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="32" cy="32" r="22"/><path d="M32 18v14l9 6"/></svg>',
};

/** @type {Array<{ id: string, label: string, kicker: string, desc: string, isLast: boolean }>} */
let destinations = [];
let active = 0;
let selectionLocked = false;
/** @type {HTMLButtonElement[]} */
let cards = [];
let wheelLock = 0;

/** @param {string} raw */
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

/** @param {string} id */
function iconFor(id) {
  if (id === "last") return ICONS.last;
  if (/hogsmeade|village/.test(id)) return ICONS.village;
  if (/expresso|train|station/.test(id)) return ICONS.train;
  return ICONS.castle;
}

/**
 * Procura a imagem do destino (jpg e png) e aplica no card; sem nenhuma, usa o icone.
 * @param {HTMLElement} art
 * @param {string} id
 */
function loadArt(art, id) {
  const ids = id === "last" ? ["last", "hogwarts"] : [id];
  const candidates = ids.flatMap((name) => [`img/${name}.jpg`, `img/${name}.png`]);
  const tryNext = (index) => {
    if (index >= candidates.length) {
      art.classList.add("is-fallback");
      art.innerHTML = iconFor(id);
      return;
    }
    const img = new Image();
    img.onload = () => {
      art.style.backgroundImage = `url("${candidates[index]}")`;
    };
    img.onerror = () => tryNext(index + 1);
    img.src = candidates[index];
  };
  tryNext(0);
}

/** @param {{ id: string, label: string, kicker: string, desc: string, isLast: boolean }} dest @param {number} index */
function createCard(dest, index) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "card";
  card.setAttribute("aria-label", dest.label);

  const art = document.createElement("div");
  art.className = "card-art";
  loadArt(art, dest.id);

  const shade = document.createElement("div");
  shade.className = "card-shade";

  const text = document.createElement("div");
  text.className = "card-text";
  const kicker = document.createElement("div");
  kicker.className = "card-kicker";
  kicker.textContent = dest.kicker;
  const title = document.createElement("div");
  title.className = "card-title";
  title.textContent = dest.label;
  const desc = document.createElement("div");
  desc.className = "card-desc";
  desc.textContent = dest.desc;
  text.append(kicker, title, desc);

  card.append(art, shade, text);
  if (dest.isLast) {
    const ribbon = document.createElement("div");
    ribbon.className = "ribbon";
    ribbon.textContent = "Continuar";
    card.append(ribbon);
  }

  card.addEventListener("click", () => {
    if (index === active) travel();
    else setActive(index);
  });
  return card;
}

/** Posiciona os cards em leque a partir do ativo. */
function layout() {
  const width = cards[0] ? cards[0].offsetWidth : 200;
  cards.forEach((card, index) => {
    const d = index - active;
    const dist = Math.abs(d);
    const side = Math.sign(d);
    const x = side * (dist === 0 ? 0 : width * (0.62 + (dist - 1) * 0.5));
    const scale = 1 - Math.min(dist, 3) * 0.12;
    const rotate = -side * Math.min(dist, 2) * 16;
    card.style.transform = `translateX(${x}px) translateZ(${-dist * 60}px) rotateY(${rotate}deg) scale(${scale})`;
    card.style.zIndex = String(20 - dist);
    card.style.opacity = dist > 2 ? "0" : dist === 2 ? "0.55" : dist === 1 ? "0.85" : "1";
    card.style.filter = dist === 0 ? "none" : `brightness(${dist === 1 ? 0.62 : 0.42}) saturate(0.8)`;
    card.style.pointerEvents = dist > 2 ? "none" : "auto";
    card.classList.toggle("is-active", dist === 0);
    card.tabIndex = dist === 0 ? 0 : -1;
  });
  el.dots.querySelectorAll("span").forEach((dot, index) => dot.classList.toggle("is-active", index === active));
}

/** @param {number} index */
function setActive(index) {
  if (selectionLocked || destinations.length === 0) return;
  active = Math.max(0, Math.min(destinations.length - 1, index));
  layout();
}

function travel() {
  if (selectionLocked || destinations.length === 0) return;
  const dest = destinations[active];
  selectionLocked = true;
  el.travel.disabled = true;
  el.travel.textContent = "Viajando...";

  if (typeof callEvent === "function") {
    callEvent("hcrp-spawn:select", JSON.stringify({ locationId: dest.id }));
  }
}

/** @param {any} data */
function showSpawnSelector(data) {
  selectionLocked = false;
  document.body.classList.remove("is-leaving");
  el.travel.disabled = false;
  el.travel.textContent = "Viajar para cá";

  const name = typeof data.characterName === "string" ? data.characterName.trim() : "";
  el.name.textContent = name;
  el.entering.hidden = !name;

  const list = Array.isArray(data.locations)
    ? data.locations
        .filter((loc) => loc && typeof loc.id === "string")
        .map((loc) => ({
          id: loc.id,
          label: typeof loc.label === "string" ? loc.label : loc.id,
          kicker: "Destino",
          desc: DESCRIPTIONS[loc.id] || "Um novo capítulo começa aqui.",
          isLast: false,
        }))
    : [];

  // A ultima posicao fica no meio do leque, ja escolhida.
  active = 0;
  if (data.lastPosition) {
    const middle = Math.floor(list.length / 2);
    list.splice(middle, 0, {
      id: "last",
      label: "Última posição",
      kicker: "Continuar",
      desc: DESCRIPTIONS.last,
      isLast: true,
    });
    active = middle;
  } else {
    active = Math.floor((list.length - 1) / 2);
  }
  destinations = list;

  cards = destinations.map(createCard);
  el.carousel.replaceChildren(...cards);
  el.dots.replaceChildren(...destinations.map(() => document.createElement("span")));
  layout();

  requestAnimationFrame(() => {
    el.overlay.classList.add("is-visible");
    el.travel.focus();
  });
}

el.travel.addEventListener("click", travel);

window.addEventListener("keydown", (event) => {
  if (!el.overlay.classList.contains("is-visible")) return;
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") {
    event.preventDefault();
    setActive(active - 1);
  } else if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") {
    event.preventDefault();
    setActive(active + 1);
  } else if (event.key === "Enter") {
    event.preventDefault();
    travel();
  }
});

window.addEventListener(
  "wheel",
  (event) => {
    const now = Date.now();
    if (now < wheelLock || Math.abs(event.deltaY) + Math.abs(event.deltaX) < 8) return;
    wheelLock = now + 260;
    setActive(active + ((event.deltaY || event.deltaX) > 0 ? 1 : -1));
  },
  { passive: true }
);

window.addEventListener("resize", layout);

window.addEventListener("hcrp-spawn:show", (event) => {
  const data = parseDetail(/** @type {CustomEvent} */ (event).detail);
  if (data) showSpawnSelector(data);
});

// Local escolhido: a tela escurece ate o preto (o cliente fecha a view depois).
window.addEventListener("hcrp-spawn:leave", () => {
  document.body.classList.add("is-leaving");
});

if (typeof callEvent === "function") {
  callEvent("hcrp-spawn:ready", null);
}
