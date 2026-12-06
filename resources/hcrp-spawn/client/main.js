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

/*
 * Tela preta da transicao de spawn
 * ------------------------------------------------------------------
 * Ao escolher o local, a tela de spawn escurece aos poucos ate o preto,
 * que fica cobrindo o jogo enquanto o personagem e levado ao destino.
 * Quando o servidor avisa que ele chegou ("hcrp-spawn:arrived"), espera o
 * cenario terminar de aparecer e esmaece de volta para o jogo.
 * A tela preta fica ABAIXO da HUD (zIndex 40), entao a HUD continua visivel.
 */
const FADE_URL = "fw://resources/hcrp-spawn/ui/fade.html";
const FADE_Z_INDEX = 30;
/** Duracao do escurecimento da tela de spawn (igual ao CSS de ui/style.css). */
const FADE_IN_MS = 700;
/** Espera depois da chegada para o novo cenario terminar de carregar. */
const ARRIVAL_SETTLE_MS = 1000;
/** Duracao do esmaecimento da tela preta (igual ao CSS de ui/fade.html). */
const FADE_OUT_MS = 700;
/** Se a tela preta nao carregar, fecha a tela de spawn mesmo assim depois disso. */
const FADE_READY_TIMEOUT_MS = 1500;
/** Seguranca: a tela preta nunca fica presa se o aviso de chegada nao vier. */
const FADE_MAX_MS = 60000;

/** @type {number|null} */
let view = null;
let viewReady = false;
/** Dados recebidos do servidor, entregues à UI quando ela avisar que está pronta. */
/** @type {unknown} */
let pendingData = null;
let selectionSent = false;

/** @type {number|null} */
let fadeView = null;
/** @type {Array<ReturnType<typeof setTimeout>>} */
let fadeTimers = [];
let fadeLeaving = false;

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

/**
 * @param {() => void} fn
 * @param {number} ms
 */
function fadeLater(fn, ms) {
  fadeTimers.push(setTimeout(fn, ms));
}

function destroyFade() {
  fadeTimers.forEach((timer) => clearTimeout(timer));
  fadeTimers = [];
  fadeLeaving = false;
  if (fadeView !== null) {
    try {
      Web.destroyView(fadeView);
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] Erro ao destruir a tela preta.`, error);
    }
  }
  fadeView = null;
}

/** Esmaece a tela preta (volta ao jogo) e depois remove a view. */
function leaveFade() {
  if (fadeView === null || fadeLeaving) return;
  fadeLeaving = true;
  try {
    Web.emit(fadeView, "hcrp-spawn:fade-out", {});
  } catch {
    destroyFade();
    return;
  }
  fadeLater(destroyFade, FADE_OUT_MS + 150);
}

/**
 * Chamado depois que o jogador escolhe o local. A tela preta e criada ja
 * opaca POR BAIXO da tela de spawn (que e quase preta), entao nada muda na
 * tela ate a de spawn comecar a sumir; assim o jogo nunca aparece no meio.
 */
function startFade() {
  destroyFade();
  try {
    fadeView = Web.createView(FADE_URL, { focus: false, zIndex: FADE_Z_INDEX, visible: true });
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Nao foi possivel criar a tela preta.`, error);
    fadeView = null;
    destroyView();
    return;
  }

  let darkening = false;
  const darkenSpawnScreen = () => {
    if (darkening) return;
    darkening = true;
    if (view === null) return;
    try {
      Web.emit(view, "hcrp-spawn:leave", {});
    } catch {
      destroyView();
      return;
    }
    // Destruir (e nao so esconder) libera o foco/mouse para o jogo.
    fadeLater(destroyView, FADE_IN_MS + 100);
  };

  Web.on(fadeView, "hcrp-spawn:fade-ready", darkenSpawnScreen);
  fadeLater(darkenSpawnScreen, FADE_READY_TIMEOUT_MS);
  fadeLater(leaveFade, FADE_MAX_MS);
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
    pendingData = null;

    // A tela de spawn escurece ate o preto e e fechada (ver startFade).
    startFade();
  });
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.on("hcrp-spawn:open", (spawnData) => {
  console.log(`[${RESOURCE_NAME}] Recebido dados de spawn:`, JSON.stringify(spawnData));
  pendingData = spawnData;
  selectionSent = false;
  destroyFade();

  if (view !== null && viewReady) {
    flushPendingData();
    return;
  }
  initView();
});

// Outro resource (hcrp-character) pede a tela preta sem passar pela escolha de spawn:
// ela cobre o teleporte e sai quando o servidor avisar a chegada.
Events.on("hcrp-spawn:fade-start", () => {
  startFade();
});

// O servidor (hcrp-core) avisa quando o teleporte do spawn terminou.
Events.on("hcrp-spawn:arrived", () => {
  if (fadeView === null || fadeLeaving) return;
  fadeLater(leaveFade, ARRIVAL_SETTLE_MS);
});

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  console.log(`[${RESOURCE_NAME}] iniciado`);
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  destroyView();
  destroyFade();
});
