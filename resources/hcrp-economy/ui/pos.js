/**
 * Janela de captura de posicao.
 * Recebe as coordenadas do client.js via evento e copia para o clipboard.
 */

const state = {
  /** @type {any} */
  data: null,
  /** @type {number|null} */
  statusTimer: null,
  /** @type {number|null} */
  copyTimer: null,
};

const labelEl = /** @type {HTMLElement} */ (document.getElementById("label"));
const xEl = /** @type {HTMLElement} */ (document.getElementById("x"));
const yEl = /** @type {HTMLElement} */ (document.getElementById("y"));
const zEl = /** @type {HTMLElement} */ (document.getElementById("z"));
const yawEl = /** @type {HTMLElement} */ (document.getElementById("yaw"));
const areaEl = /** @type {HTMLElement} */ (document.getElementById("area"));
const jsonEl = /** @type {HTMLTextAreaElement} */ (document.getElementById("json"));
const copyEl = /** @type {HTMLButtonElement} */ (document.getElementById("copy"));
const closeEl = /** @type {HTMLButtonElement} */ (document.getElementById("close"));
const close2El = /** @type {HTMLButtonElement} */ (document.getElementById("close2"));
const statusEl = /** @type {HTMLElement} */ (document.getElementById("status"));

/**
 * @param {unknown} value
 * @returns {string}
 */
function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2) : "0.00";
}

/**
 * @param {string} text
 * @param {number} [resetAfter]
 */
function setStatus(text, resetAfter = 0) {
  statusEl.textContent = text;

  if (state.statusTimer !== null) {
    window.clearTimeout(state.statusTimer);
    state.statusTimer = null;
  }

  if (resetAfter > 0) {
    state.statusTimer = window.setTimeout(() => {
      statusEl.textContent = "Use /pos novamente para capturar outro local.";
      state.statusTimer = null;
    }, resetAfter);
  }
}

/**
 * @param {any} data
 */
function render(data) {
  if (!data || typeof data !== "object") return;

  state.data = data;
  const label = typeof data.label === "string" ? data.label : "pos";
  const x = Number(data.x);
  const y = Number(data.y);
  const z = Number(data.z);
  const yaw = Number(data.yaw);
  const areaId = typeof data.areaId === "string" ? data.areaId : "Overland";

  labelEl.textContent = label;
  xEl.textContent = formatNumber(x);
  yEl.textContent = formatNumber(y);
  zEl.textContent = formatNumber(z);
  yawEl.textContent = formatNumber(yaw);
  areaEl.textContent = areaId;

  jsonEl.value = JSON.stringify({
    label,
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
    z: Number.isFinite(z) ? z : 0,
    yaw: Number.isFinite(yaw) ? yaw : 0,
    areaId,
  });
}

/**
 * Copia texto para o clipboard, com fallback para o CEF.
 * @param {string} text
 * @returns {Promise<boolean>}
 */
async function copyText(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Tenta o seletor abaixo.
  }

  try {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.left = "-9999px";
    helper.style.top = "0";
    document.body.appendChild(helper);
    helper.focus();
    helper.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(helper);
    return ok;
  } catch {
    return false;
  }
}

copyEl.addEventListener("click", async () => {
  const text = jsonEl.value;
  if (!text) return;

  const ok = await copyText(text);
  if (ok) {
    copyEl.textContent = "Copiado!";
    setStatus("Coordenadas copiadas. Cole aqui no chat.", 3000);
    if (state.copyTimer !== null) window.clearTimeout(state.copyTimer);
    state.copyTimer = window.setTimeout(() => {
      copyEl.textContent = "Copiar coordenadas";
      state.copyTimer = null;
    }, 2000);
  } else {
    jsonEl.focus();
    jsonEl.select();
    setStatus("Nao foi possivel copiar automaticamente. O texto esta selecionado: use Ctrl+C.", 0);
  }
});

function close() {
  callEvent("hcrp-economy:posClose", null);
}

closeEl.addEventListener("click", close);
close2El.addEventListener("click", close);

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    close();
  }
});

window.addEventListener("hcrp-economy:posData", (event) => {
  const detail = /** @type {CustomEvent} */ (event).detail;
  render(detail);
  setStatus("Coordenadas capturadas. Use o botao Copiar.", 0);
});

callEvent("hcrp-economy:posReady", null);
