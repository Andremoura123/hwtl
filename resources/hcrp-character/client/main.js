/**
 * hcrp-character (cliente)
 * ------------------------------------------------------------------
 * Tela de criacao de personagem (jogador novo) e tela de selecao
 * "Registro Magico" (jogador antigo). O avatar e o proprio personagem do
 * jogador, editado ao vivo pela API Creator; a camera e a CreatorPreview.
 * O servidor (hcrp-core) decide qual tela abrir, valida o nome, guarda o
 * visual e sorteia a linhagem.
 */

const RESOURCE_NAME = "hcrp-character";
const UI_URL = "fw://resources/hcrp-character/ui/index.html";
const POPUP_URL = "fw://resources/hcrp-character/ui/popup.html";

/** Enquadramento do avatar. shift desloca para o lado, deixando o painel (direita) livre. */
const CAMERA = { dist: 300, height: 60, pitch: 0, fov: 38, shift: -37 };
/** Limites do zoom (distancia da camera) e a altura do alvo em cada extremo (perto = rosto). */
const ZOOM_MIN_DIST = 90;
const ZOOM_MAX_DIST = 360;
const ZOOM_HEIGHT_NEAR = 88;
const ZOOM_STEP_PER_TICK = 18;
/** Habilidade de pose (classe Able terminada em _C). Vazio = sem pose; so o idle padrao. */
const IDLE_ABILITY = "";
/** Categorias do Creator que a UI pode editar (a ordem e a da tela). */
const CATEGORIES = [
  "preset",
  "faceShape",
  "skin",
  "hairStyle",
  "hairColour",
  "eyeColour",
  "browShape",
  "browColour",
  "facialHair",
  "glasses",
];
/** Salao de beleza (Emporio das Madeixas): so o que um cabeleireiro muda. */
const SALON_CATEGORIES = ["hairStyle", "hairColour", "facialHair", "browShape", "browColour", "eyeColour", "glasses"];
/** Depois de enviar o nome ao servidor, espera este tempo por um erro antes de gravar o visual. */
const COMMIT_DELAY_MS = 500;

/** @type {number|null} */
let view = null;
let viewReady = false;
/** @type {{ mode: "create"|"select"|"salon", panel?: any, salon?: any }|null} */
let pendingOpen = null;
/** @type {string|null} */
let mode = null;
let sessionHeld = false;
let submitted = false;
/** @type {string[]} */
let hiddenGroups = [];
/** @type {any} */
let commitTimer = null;
let lastGender = -1;
let zoomDist = CAMERA.dist;

/** @type {number|null} */
let popupView = null;

/**
 * @param {string} label
 * @param {() => any} fn
 */
function tryNative(label, fn) {
  try {
    return fn();
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao ${label}.`, error);
    return undefined;
  }
}

/**
 * @param {unknown} raw
 * @returns {any}
 */
function parse(raw) {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw && typeof raw === "object" ? raw : null;
}

/** @param {string} eventName @param {unknown} payload */
function sendToView(eventName, payload) {
  if (view === null || !viewReady) return;
  tryNative(`enviar '${eventName}' para a UI`, () => Web.emit(view, eventName, payload));
}

function hideGameHud() {
  tryNative("ocultar a HUD nativa", () => {
    for (const group of Hud.groups()) {
      if (Hud.hideGroup(group)) hiddenGroups.push(group);
    }
  });
  // A HUD do RP (hcrp-hud) ja se esconde com este evento (o mesmo do menu ESC).
  tryNative("esconder a HUD do RP", () => Events.emit("hcrp-escmenu:visibility", true));
  tryNative("bloquear o menu de pausa", () => Game.setPauseMenuEnabled(false));
}

function restoreGameHud() {
  while (hiddenGroups.length > 0) {
    const group = hiddenGroups.pop();
    if (group) tryNative("restaurar a HUD nativa", () => Hud.showGroup(group));
  }
  tryNative("mostrar a HUD do RP", () => Events.emit("hcrp-escmenu:visibility", false));
  tryNative("liberar o menu de pausa", () => Game.setPauseMenuEnabled(true));
}

/** Categorias editaveis no modo atual. */
function editableCategories() {
  return mode === "salon" ? SALON_CATEGORIES : CATEGORIES;
}

/** Manda ao painel o schema (opcoes) e o estado atual do Creator. */
function pushCreator(includeSchema) {
  if ((mode !== "create" && mode !== "salon") || !sessionHeld) return;
  const state = tryNative("ler o estado do Creator", () => Creator.getState());
  if (!state) return;
  /** @type {any} */
  const payload = { state, categories: editableCategories() };
  if (includeSchema || state.gender !== lastGender) {
    const schema = tryNative("ler o schema do Creator", () => Creator.getSchema());
    if (schema) payload.schema = { gender: schema.gender, categories: schema.categories };
  }
  lastGender = state.gender;
  sendToView("hcrp-character:creator", payload);
}

/** Aplica a camera no zoom atual: perto o alvo sobe para o rosto e o deslocamento lateral encolhe junto. */
function applyCamera() {
  const t = (zoomDist - ZOOM_MIN_DIST) / (CAMERA.dist - ZOOM_MIN_DIST);
  const height = ZOOM_HEIGHT_NEAR + (CAMERA.height - ZOOM_HEIGHT_NEAR) * Math.max(0, Math.min(1, t));
  const shift = CAMERA.shift * (zoomDist / CAMERA.dist);
  tryNative("posicionar a camera", () =>
    CreatorPreview.setCamera({ dist: zoomDist, height, pitch: CAMERA.pitch, fov: CAMERA.fov, shift })
  );
}

function startPreview() {
  const began = tryNative("iniciar a sessao do Creator", () => Creator.begin());
  sessionHeld = began === true;
  if (!sessionHeld) console.warn(`[${RESOURCE_NAME}] Creator.begin recusou (outra sessao ativa?).`);
  zoomDist = CAMERA.dist;
  applyCamera();
  // Personagem parado: congela a animacao para ele nao ficar se mexendo.
  tryNative("congelar o personagem", () => CreatorPreview.freeze(true));
  if (sessionHeld && IDLE_ABILITY) tryNative("aplicar a pose", () => CreatorPreview.playIdle(IDLE_ABILITY));
}

function destroyView() {
  if (view !== null) tryNative("destruir a view", () => Web.destroyView(view));
  view = null;
  viewReady = false;
}

function closeScreen() {
  if (commitTimer) {
    clearTimeout(commitTimer);
    commitTimer = null;
  }
  // Criar: o commit ja encerrou a sessao. Selecionar: nada foi alterado, descarta.
  if (sessionHeld) {
    tryNative("encerrar a sessao do Creator", () => Creator.cancel());
    sessionHeld = false;
  }
  tryNative("descongelar o personagem", () => CreatorPreview.freeze(false));
  tryNative("devolver a camera", () => CreatorPreview.restoreCamera());
  destroyView();
  restoreGameHud();
  pendingOpen = null;
  mode = null;
  submitted = false;
  lastGender = -1;
}

function openScreen(data) {
  if (view !== null) closeScreen();
  /** @type {"create"|"select"|"salon"} */
  const openMode = data.mode === "select" ? "select" : data.mode === "salon" ? "salon" : "create";
  mode = openMode;
  pendingOpen = { mode: openMode, panel: data.panel, salon: data.salon };
  submitted = false;
  lastGender = -1;

  hideGameHud();
  startPreview();
  if (openMode === "salon" && !sessionHeld) {
    // Outra tela ja edita o visual: nao abre o salao pela metade.
    closeScreen();
    Events.emitServer("hcrp-character:salon-cancel", {});
    tryNative("avisar", () => Game.notify("O salao esta indisponivel agora. Tente de novo em instantes."));
    return;
  }

  try {
    view = Web.createView(UI_URL, { focus: true, zIndex: 100, visible: true });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel criar a Web View.`, error);
    view = null;
    restoreGameHud();
    return;
  }

  Web.on(view, "hcrp-character:ready", () => {
    viewReady = true;
    sendToView("hcrp-character:show", pendingOpen);
    pushCreator(true);
  });

  Web.on(view, "hcrp-character:patch", (raw) => {
    const data = parse(raw);
    if ((mode !== "create" && mode !== "salon") || !sessionHeld || submitted || !data) return;
    if (!editableCategories().includes(data.category) || typeof data.id !== "string") return;
    tryNative("aplicar a opcao", () => Creator.applyPatch({ [data.category]: data.id }));
  });

  Web.on(view, "hcrp-character:rotate", (raw) => {
    const data = parse(raw);
    if (!data || !Number.isFinite(data.delta)) return;
    const delta = Math.max(-45, Math.min(45, data.delta));
    tryNative("girar o personagem", () => CreatorPreview.rotate(delta));
  });

  Web.on(view, "hcrp-character:zoom", (raw) => {
    const data = parse(raw);
    if (!data || !Number.isFinite(data.delta)) return;
    // delta > 0 aproxima, delta < 0 afasta.
    const ticks = Math.max(-5, Math.min(5, data.delta));
    zoomDist = Math.max(ZOOM_MIN_DIST, Math.min(ZOOM_MAX_DIST, zoomDist - ticks * ZOOM_STEP_PER_TICK));
    applyCamera();
  });

  Web.on(view, "hcrp-character:submit", (raw) => {
    const data = parse(raw);
    if (mode !== "create" || !sessionHeld || submitted || !data) return;
    const firstName = String(data.firstName || "").trim();
    const lastName = String(data.lastName || "").trim();
    submitted = true;
    tryNative("definir o nome", () => Creator.setName(firstName, lastName));
    Events.emitServer("hcrp-character:create", { firstName, lastName });
    // Se o servidor recusar o nome, chega hcrp-character:error antes do commit.
    commitTimer = setTimeout(() => {
      commitTimer = null;
      const ok = tryNative("gravar o visual", () => Creator.commit());
      // Commit feito: a sessao nao e mais nossa; o servidor fecha a tela.
      if (ok) sessionHeld = false;
    }, COMMIT_DELAY_MS);
  });

  Web.on(view, "hcrp-character:continue", () => {
    if (mode !== "select") return;
    Events.emitServer("hcrp-character:continue", {});
  });

  // Salao: confirmar grava o visual novo; cancelar volta o de antes.
  Web.on(view, "hcrp-character:salon-confirm", () => {
    if (mode !== "salon" || !sessionHeld || submitted) return;
    submitted = true;
    const ok = tryNative("gravar o visual", () => Creator.commit());
    if (ok) sessionHeld = false;
    // O servidor guarda o visual quando chegar o playerAppearanceChanged.
    Events.emitServer(ok ? "hcrp-character:salon-save" : "hcrp-character:salon-cancel", {});
    closeScreen();
  });

  Web.on(view, "hcrp-character:salon-cancel", () => {
    if (mode !== "salon") return;
    Events.emitServer("hcrp-character:salon-cancel", {});
    closeScreen();
  });
}

// ---------------------------------------------------------------------------
// Revelacao (linhagem + talento)
// ---------------------------------------------------------------------------

function destroyPopup() {
  if (popupView !== null) tryNative("destruir o pop-up", () => Web.destroyView(popupView));
  popupView = null;
}

function showRevealPopup() {
  destroyPopup();
  try {
    // focus: true para o jogador poder clicar em "Sortear".
    popupView = Web.createView(POPUP_URL, { focus: true, zIndex: 90, visible: true });
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Nao foi possivel criar o pop-up da revelacao.`, error);
    popupView = null;
    return;
  }
  Web.on(popupView, "hcrp-character:popup-ready", () => {
    if (popupView !== null) tryNative("abrir a revelacao", () => Web.emit(popupView, "hcrp-character:popup-show", {}));
  });
  Web.on(popupView, "hcrp-character:reveal", () => Events.emitServer("hcrp-character:reveal", {}));
  Web.on(popupView, "hcrp-character:popup-close", () => destroyPopup());
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------

Events.on("hcrp-character:open", (raw) => {
  const data = parse(raw);
  if (data) openScreen(data);
});

// Emporio das Madeixas: o vendedor (hcrp-economy) abre o salao direto no F.
Events.on("hcrp-character:salon-open", (raw) => {
  const data = parse(raw) || {};
  if (view !== null) return;
  openScreen({ mode: "salon", salon: { title: String(data.title || "Salão de Beleza"), subtitle: String(data.subtitle || "") } });
});

Events.on("hcrp-character:close", () => {
  // Personagem recem-criado: tela preta (a do hcrp-spawn) cobre o teleporte ao Expresso.
  if (mode === "create") tryNative("iniciar a tela preta", () => Events.emit("hcrp-spawn:fade-start", {}));
  closeScreen();
});

Events.on("hcrp-character:error", (raw) => {
  const data = parse(raw);
  if (commitTimer) {
    clearTimeout(commitTimer);
    commitTimer = null;
  }
  submitted = false;
  sendToView("hcrp-character:error", { message: (data && data.message) || "Nao foi possivel criar o personagem." });
});

Events.on("hcrp-character:reveal-open", () => showRevealPopup());

Events.on("hcrp-character:reveal-result", (raw) => {
  const data = parse(raw);
  if (data && popupView !== null) {
    tryNative("enviar o resultado", () => Web.emit(popupView, "hcrp-character:popup-result", data));
  }
});

Events.on("creatorChanged", () => pushCreator(false));

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  closeScreen();
  destroyPopup();
});
