/**
 * hcrp-spawn (cliente)
 * ------------------------------------------------------------------
 * Tela de seleção de spawn exibida quando o jogador entra no servidor.
 * Permite escolher entre última localização e locais pré-definidos.
 */

const RESOURCE_NAME = "hcrp-spawn";
const UI_URL = "fw://resources/hcrp-spawn/ui/index.html";

/** @type {number|null} */
let view = null;
let viewReady = false;

/**
 * @param {string} eventName
 * @param {unknown} payload
 */
function sendToView(eventName, payload) {
  if (view === null || !viewReady) return;
  try {
    Web.emit(view, eventName, payload);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao enviar '${eventName}' para a UI.`, error);
  }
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
  });

  Web.on(view, "hcrp-spawn:select", (data) => {
    let locationId = "";
    if (data && typeof data === "object" && typeof data.locationId === "string") {
      locationId = data.locationId;
    } else if (typeof data === "string") {
      try {
        const parsed = JSON.parse(data);
        locationId = parsed.locationId || "";
      } catch {
        locationId = data;
      }
    }
    if (locationId.length > 0) {
      Events.emitServer("hcrp-spawn:select", JSON.stringify({ locationId }));
      // Esconde a UI após seleção
      if (view !== null) {
        try {
          Web.hideView(view);
        } catch (e) {
          // Ignora
        }
      }
    }
  });
}

function destroyView() {
  if (view !== null) {
    try {
      Web.destroyView(view);
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] Erro ao destruir view.`, error);
    }
    view = null;
    viewReady = false;
  }
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.on("hcrp-spawn:open", (spawnData) => {
  console.log(`[${RESOURCE_NAME}] Recebido dados de spawn:`, JSON.stringify(spawnData));
  initView();

  // Aguarda a view estar pronta e envia os dados
  const waitForReady = setInterval(() => {
    if (viewReady) {
      clearInterval(waitForReady);
      sendToView("hcrp-spawn:show", spawnData);
    }
  }, 50);
});

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  console.log(`[${RESOURCE_NAME}] iniciado`);
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  destroyView();
});