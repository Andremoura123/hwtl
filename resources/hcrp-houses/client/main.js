/**
 * hcrp-houses (cliente)
 * ------------------------------------------------------------------
 * Abre a Web View do Chapeu Seletor, envia a escolha ao servidor e fecha
 * a tela quando o servidor confirma. Nenhuma regra de negocio aqui:
 * o cliente so desenha e pede; o servidor valida e salva.
 */

const RESOURCE_NAME = "hcrp-houses";
const UI_URL = "fw://resources/hcrp-houses/ui/index.html";

/** @type {number|null} */
let view = null;
/** @type {unknown} */
let pendingData = null;

function destroyView() {
  if (view !== null) {
    try {
      Web.destroyView(view);
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao fechar a Web View.`, error);
    }
  }
  view = null;
  pendingData = null;
}

Events.on("hcrp-houses:open", (payload) => {
  pendingData = payload;

  if (view !== null) {
    // Se a tela ja estiver aberta, apenas reenvia os dados.
    try {
      Web.emit(view, "hcrp-houses:data", pendingData);
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao atualizar a Web View.`, error);
    }
    return;
  }

  try {
    view = Web.createView(UI_URL, { focus: true, zIndex: 100 });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel abrir a selecao de casas.`, error);
    Game.notify("Nao foi possivel abrir a selecao de casas. Tente /chapeu novamente.");
    view = null;
    return;
  }

  Web.on(view, "hcrp-houses:ready", () => {
    if (view === null) return;
    Web.emit(view, "hcrp-houses:data", pendingData);
  });

  Web.on(view, "hcrp-houses:select", (payload) => {
    if (!payload || typeof payload !== "object") return;
    const choice = /** @type {{ house?: unknown }} */ (payload);
    if (typeof choice.house !== "string") return;

    Events.emitServer("hcrp-houses:select", { house: choice.house });
  });

  Web.on(view, "hcrp-houses:close", () => {
    destroyView();
  });
});

Events.on("hcrp-houses:reject", (payload) => {
  if (!payload || typeof payload !== "object") return;
  const data = /** @type {{ message?: unknown }} */ (payload);
  const message = typeof data.message === "string" ? data.message : "Nao foi possivel concluir a escolha.";

  if (view !== null) {
    Web.emit(view, "hcrp-houses:reject", { message });
  }
  Game.notify(message);
});

Events.on("hcrp-houses:close", () => {
  destroyView();
});
