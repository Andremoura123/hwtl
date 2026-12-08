/**
 * hcrp-character (UI)
 * Renderiza a tela de criacao (jogador novo) ou de selecao (jogador antigo).
 * Toda a edicao do visual passa pelo cliente (API Creator); o servidor valida
 * o nome e grava o personagem.
 */

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

const CATEGORY_LABELS = {
  preset: "Corpo",
  faceShape: "Rosto",
  skin: "Pele",
  hairStyle: "Cabelo",
  hairColour: "Cor do cabelo",
  eyeColour: "Olhos",
  browShape: "Sobrancelhas",
  browColour: "Cor das sobrancelhas",
  facialHair: "Barba",
  glasses: "Óculos",
};
/** Categorias que aceitam "nenhum" (id vazio). */
const CLEARABLE = ["facialHair", "glasses"];
const NAME_PATTERN = /^[\p{L}][\p{L}'\-]{1,15}$/u;

/** @type {{ schema: any, state: any, categories: string[] }} */
const creator = { schema: null, state: null, categories: [] };
let locked = false;
/** Salao de beleza (Emporio das Madeixas): sem nome, com confirmar/cancelar. */
let salonMode = false;

/** @param {unknown} raw */
function parseDetail(raw) {
  if (typeof raw === "string") {
    try { return JSON.parse(raw); } catch { return null; }
  }
  return raw && typeof raw === "object" ? raw : null;
}

/** @param {string} name @param {unknown} payload */
function send(name, payload) {
  if (typeof callEvent === "function") callEvent(name, JSON.stringify(payload));
}

// ---------------------------------------------------------------------------
// Criacao
// ---------------------------------------------------------------------------

function optionList(category) {
  const entry = creator.schema && creator.schema.categories && creator.schema.categories[category];
  if (!entry || !Array.isArray(entry.options)) return null;
  return CLEARABLE.includes(category) ? ["", ...entry.options] : entry.options;
}

function step(category, direction) {
  if (locked) return;
  const list = optionList(category);
  if (!list || list.length === 0) return;
  const current = creator.state && creator.state.selections ? creator.state.selections[category] : undefined;
  let index = list.indexOf(CLEARABLE.includes(category) ? current || "" : current);
  if (index < 0) index = 0;
  const next = (index + direction + list.length) % list.length;
  if (creator.state) {
    creator.state.selections = { ...creator.state.selections, [category]: list[next] };
  }
  renderOptions();
  send("hcrp-character:patch", { category, id: list[next] });
}

function renderOptions() {
  const host = $("options");
  host.innerHTML = "";
  for (const category of creator.categories) {
    const list = optionList(category);
    if (!list || list.length === 0) continue;
    const selected = creator.state && creator.state.selections ? creator.state.selections[category] : undefined;
    let index = list.indexOf(CLEARABLE.includes(category) ? selected || "" : selected);
    const custom = index < 0;
    if (custom) index = 0;

    const row = document.createElement("div");
    row.className = "opt";

    const prev = document.createElement("button");
    prev.type = "button";
    prev.className = "arrow";
    prev.textContent = "‹";
    prev.addEventListener("click", () => step(category, -1));

    const label = document.createElement("div");
    label.className = "name";
    const isNone = CLEARABLE.includes(category) && list[index] === "";
    label.innerHTML = "";
    label.append(CATEGORY_LABELS[category] || category);
    const small = document.createElement("small");
    small.textContent = isNone ? "Nenhum" : `${custom ? "Personalizado" : `${CLEARABLE.includes(category) ? index : index + 1} de ${CLEARABLE.includes(category) ? list.length - 1 : list.length}`}`;
    label.appendChild(small);

    const next = document.createElement("button");
    next.type = "button";
    next.className = "arrow";
    next.textContent = "›";
    next.addEventListener("click", () => step(category, 1));

    row.append(prev, label, next);
    host.appendChild(row);
  }
}

function submitCreate() {
  if (locked) return;
  if (salonMode) {
    locked = true;
    /** @type {HTMLButtonElement} */ ($("createBtn")).disabled = true;
    send("hcrp-character:salon-confirm", {});
    return;
  }
  const firstName = /** @type {HTMLInputElement} */ ($("firstName")).value.trim();
  const lastName = /** @type {HTMLInputElement} */ ($("lastName")).value.trim();
  if (!NAME_PATTERN.test(firstName) || !NAME_PATTERN.test(lastName)) {
    $("formError").textContent = "Informe nome e sobrenome com 2 a 16 letras.";
    return;
  }
  $("formError").textContent = "";
  locked = true;
  /** @type {HTMLButtonElement} */ ($("createBtn")).disabled = true;
  send("hcrp-character:submit", { firstName, lastName });
}

// ---------------------------------------------------------------------------
// Selecao
// ---------------------------------------------------------------------------

function formatLogin(timestamp) {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  const day = date.toLocaleDateString("pt-BR");
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${day} às ${time}`;
}

function renderSelect(panel) {
  $("regNumber").textContent = `Registro Mágico Nº ${panel.matricula}`;
  $("charName").textContent = panel.name;
  const rows = [
    ["Casa", panel.house || "Não definida"],
    ["Nível de bruxo", panel.level],
    ["Conhecimento mágico", panel.knowledge],
    ["Pontos de talento", panel.talentPoints],
    ["Galeões em Gringotts", panel.galleons],
    ["Última vez em", panel.lastLocation || "—"],
    ["Último login", formatLogin(panel.lastLogin)],
    ["Linhagem", panel.bloodline || "—"],
    ["Característica", panel.trait || "Nenhuma"],
  ];
  const list = $("stats");
  list.innerHTML = "";
  for (const [key, value] of rows) {
    const li = document.createElement("li");
    const ico = document.createElement("span");
    ico.className = "ico";
    const k = document.createElement("span");
    k.className = "k";
    k.textContent = key;
    const v = document.createElement("span");
    v.className = "v";
    v.textContent = String(value);
    li.append(ico, k, v);
    list.appendChild(li);
  }
}

// ---------------------------------------------------------------------------
// Eventos do cliente
// ---------------------------------------------------------------------------

window.addEventListener("hcrp-character:show", (event) => {
  const data = parseDetail(/** @type {CustomEvent} */ (event).detail);
  if (!data) return;
  locked = false;
  salonMode = data.mode === "salon";
  /** @type {HTMLButtonElement} */ ($("createBtn")).disabled = false;
  $("namesBlock").hidden = salonMode;
  $("cancelBtn").hidden = !salonMode;
  $("formError").textContent = "";
  if (salonMode) {
    const salon = data.salon || {};
    $("screenEyebrow").textContent = salon.title || "Salão de Beleza";
    $("screenTitle").textContent = "Mude o seu visual";
    $("createEyebrow").textContent = salon.subtitle || "Salão de beleza";
    $("createHeading").textContent = "Salão de Beleza";
    $("createBtn").textContent = "Confirmar visual";
    $("createPanel").hidden = false;
    $("selectPanel").hidden = true;
  } else if (data.mode === "select" && data.panel) {
    $("screenTitle").textContent = "Escolha o Bruxo(a)";
    $("selectPanel").hidden = false;
    $("createPanel").hidden = true;
    renderSelect(data.panel);
  } else {
    $("screenTitle").textContent = "Crie seu Bruxo(a)";
    $("createPanel").hidden = false;
    $("selectPanel").hidden = true;
  }
  requestAnimationFrame(() => $("screen").classList.add("is-visible"));
});

window.addEventListener("hcrp-character:creator", (event) => {
  const data = parseDetail(/** @type {CustomEvent} */ (event).detail);
  if (!data) return;
  creator.state = data.state || creator.state;
  creator.categories = data.categories || creator.categories;
  if (data.schema) creator.schema = data.schema;
  if (!locked) renderOptions();
});

window.addEventListener("hcrp-character:error", (event) => {
  const data = parseDetail(/** @type {CustomEvent} */ (event).detail);
  locked = false;
  /** @type {HTMLButtonElement} */ ($("createBtn")).disabled = false;
  $("formError").textContent = (data && data.message) || "Não foi possível criar o personagem.";
});

$("createBtn").addEventListener("click", submitCreate);
$("cancelBtn").addEventListener("click", () => {
  if (!salonMode || locked) return;
  locked = true;
  send("hcrp-character:salon-cancel", {});
});
window.addEventListener("keydown", (event) => {
  if (salonMode && !locked && /** @type {KeyboardEvent} */ (event).key === "Escape") {
    event.preventDefault();
    locked = true;
    send("hcrp-character:salon-cancel", {});
  }
});
$("continueBtn").addEventListener("click", () => {
  /** @type {HTMLButtonElement} */ ($("continueBtn")).disabled = true;
  send("hcrp-character:continue", {});
});
$("rotLeft").addEventListener("click", () => send("hcrp-character:rotate", { delta: -25 }));
$("zoomIn").addEventListener("click", () => send("hcrp-character:zoom", { delta: 2 }));
$("zoomOut").addEventListener("click", () => send("hcrp-character:zoom", { delta: -2 }));
// Roda do mouse: zoom (acumula ticks para nao inundar o cliente).
let wheelAcc = 0;
window.addEventListener("wheel", (event) => {
  wheelAcc += /** @type {WheelEvent} */ (event).deltaY < 0 ? 1 : -1;
  if (wheelTimer === null) {
    wheelTimer = setTimeout(() => {
      wheelTimer = null;
      if (wheelAcc !== 0) send("hcrp-character:zoom", { delta: wheelAcc });
      wheelAcc = 0;
    }, 60);
  }
}, { passive: true });
/** @type {any} */
let wheelTimer = null;
$("rotRight").addEventListener("click", () => send("hcrp-character:rotate", { delta: 25 }));
for (const id of ["firstName", "lastName"]) {
  $(id).addEventListener("keydown", (event) => {
    if (/** @type {KeyboardEvent} */ (event).key === "Enter") submitCreate();
  });
}

if (typeof callEvent === "function") callEvent("hcrp-character:ready", null);
