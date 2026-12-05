/**
 * hcrp-spawn (cliente)
 * ------------------------------------------------------------------
 * Tela de seleção de spawn exibida quando o jogador entra no servidor.
 * Permite escolher entre última localização e locais pré-definidos.
 * O cliente só desenha e envia o id escolhido; o servidor (hcrp-core)
 * resolve as coordenadas e faz o teleporte.
 */

const RESOURCE_NAME = "hcrp-spawn";
const UI_URL = "fw://resources/hcrp-spawn/ui/index.html";

/** @type {number|null} */
let view = null;
let viewReady = false;
/** Dados recebidos do servidor, entregues à UI quando ela avisar que está pronta. */
/** @type {unknown} */
let pendingData = null;
let selectionSent = false;

function destroyView() {
  if (view !== null) {
    try {
      Web.destroyView(view);
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] Erro ao destruir view.`, error);
    }
  }
  view = null;
  viewReady = false;
}

function flushPendingData() {
  if (view === null || !viewReady || pendingData === null) return;
  try {
    Web.emit(view, "hcrp-spawn:show", pendingData);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao enviar dados para a UI.`, error);
  }
}

/**
 * Extrai o locationId do payload da UI. O Web.on entrega JSON já parseado,
 * mas aceitamos string por segurança.
 * @param {unknown} data
 * @returns {string}
 */
function readLocationId(data) {
  /** @type {any} */
  let parsed = data;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return parsed;
    }
  }
  return parsed && typeof parsed.locationId === "string" ? parsed.locationId : "";
}

function initView() {
  if (view !== null) return;
  try {
    view = Web.createView(UI_URL, { focus: true, zIndex: 100, visible: true });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel criar a Web View do spawn.`, error);
    view = null;
    return;
  }

  Web.on(view, "hcrp-spawn:ready", () => {
    viewReady = true;
    console.log(`[${RESOURCE_NAME}] UI pronta`);
    flushPendingData();
  });

  Web.on(view, "hcrp-spawn:select", (data) => {
    if (selectionSent) return;
    const locationId = readLocationId(data);
    if (locationId.length === 0) return;

    selectionSent = true;
    Events.emitServer("hcrp-spawn:select", { locationId });

    // Fecha a tela (destruir libera o foco/mouse; só esconder podia deixar
    // a view focada segurando o input do jogo).
    destroyView();
    pendingData = null;
  });
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.on("hcrp-spawn:open", (spawnData) => {
  console.log(`[${RESOURCE_NAME}] Recebido dados de spawn:`, JSON.stringify(spawnData));
  pendingData = spawnData;
  selectionSent = false;

  if (view !== null && viewReady) {
    flushPendingData();
    return;
  }
  initView();
});

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  console.log(`[${RESOURCE_NAME}] iniciado`);
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  destroyView();
});
