/**
 * hcrp-escmenu (cliente)
 * ------------------------------------------------------------------
 * Substitui o Guia de Campo (menu ESC) por uma Web View propria.
 *   - bloqueia as abas nativas do Guia de Campo (so o mapa fica, na tecla M)
 *     e as telas nativas de T e Tab;
 *   - abre/fecha a nossa interface com ESC, e com I direto no inventario;
 *   - libera as Configuracoes nativas so quando o jogador pede pelo menu;
 *   - envia ao servidor apenas dados reais do cliente (magias, XP,
 *     desafios) para completar o mural.
 */

const RESOURCE_NAME = "hcrp-escmenu";
const UI_URL = "fw://resources/hcrp-escmenu/ui/index.html";

/** @type {number|null} */
let view = null;
/** @type {unknown} */
let pendingSnapshot = null;
/** @type {string|null} */
let portraitData = null;
/** @type {any} */
let portraitTimer = null;

// ---------------------------------------------------------------------------
// Interfaces nativas
// ---------------------------------------------------------------------------
// O Guia de Campo nativo continua ligado so para o MAPA (tecla M). Todas as
// outras abas ficam bloqueadas; Configuracoes so e liberada por um instante,
// quando o jogador pede pelo botao da nossa pagina de configuracoes.
// Inventario (I) e ESC sao do nosso menu. Tab (roda de ferramentas) fica
// bloqueado. O T (editor de magias do jogo) fica liberado: ele so mostra as
// magias que o admin/professor liberou (Spells.setPolicy do hcrp-admin) e o
// que o jogador monta nele e salvo pelo spellAssignment -> spellSync.

/** Abas do Guia de Campo que o jogador nunca acessa. */
const BLOCKED_PAGES = /** @type {const} */ ([
  "inventory",
  "gear",
  "talents",
  "quests",
  "mail",
  "collections",
  "challenges",
]);

/**
 * @param {string} label
 * @param {() => void} action
 */
function tryNative(label, action) {
  try {
    action();
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao ${label}.`, error);
  }
}

/**
 * Modo normal: so o mapa liberado. Modo configuracoes: so Configuracoes liberada.
 * @param {"map"|"settings"} mode
 */
function applyNativePages(mode) {
  tryNative("ajustar a aba Mapa", () => Game.setMenuPageEnabled("map", mode === "map"));
  tryNative("ajustar a aba Configuracoes", () => Game.setMenuPageEnabled("settings", mode === "settings"));
}

tryNative("liberar o Guia de Campo", () => Game.setPauseMenuEnabled(true));
for (const page of BLOCKED_PAGES) {
  tryNative(`bloquear a aba ${page}`, () => Game.setMenuPageEnabled(page, false));
}
applyNativePages("map");
tryNative("liberar o editor de magias (T)", () => Game.setActionScreenEnabled(true));
tryNative("bloquear a roda de ferramentas (Tab)", () => Game.setToolWheelEnabled(false));

/**
 * Dados que so o cliente conhece: conjuntos de magias, progressao e desafios.
 * @returns {object}
 */
function collectClientData() {
  /** @type {Array<{ index: number, current: boolean, slots: Array<string|null> }>} */
  const loadouts = [];
  let currentLoadout = -1;
  try {
    const current = Spells.currentLoadout();
    currentLoadout = typeof current === "number" ? current : -1;
  } catch {
    currentLoadout = -1;
  }

  for (let index = 0; index < 4; index += 1) {
    try {
      const state = Spells.loadout(index);
      if (state) {
        loadouts.push({
          index: state.index,
          current: state.index === currentLoadout,
          slots: state.slots.map((slot) => (typeof slot === "string" && slot ? slot : null)),
        });
      }
    } catch {
      // Conjunto ainda nao liberado ou QuickActionManager ausente.
    }
  }

  let progression = { level: -1, points: -1, bounds: null };
  try {
    const level = Progression.getLevel();
    const points = Progression.getPoints();
    const bounds = level > 0 ? Progression.getLevelBounds(level) : null;
    progression = { level, points, bounds };
  } catch {
    // Progression indisponivel antes do mundo carregar.
  }

  let challenges = { total: 0, complete: 0, unclaimed: 0 };
  try {
    const list = FieldGuide.challenges();
    if (Array.isArray(list)) {
      challenges = {
        total: list.length,
        complete: list.filter((entry) => entry.complete).length,
        unclaimed: list.reduce((sum, entry) => sum + (Number(entry.unclaimedRewards) || 0), 0),
      };
    }
  } catch {
    // Guia de Campo ainda nao abriu.
  }

  let talentPoints = -1;
  try {
    talentPoints = Talents.getPoints();
  } catch {
    talentPoints = -1;
  }

  let worldLevel = "";
  try {
    worldLevel = World.currentLevelName();
  } catch {
    worldLevel = "";
  }

  return {
    spells: { loadouts, current: currentLoadout },
    progression,
    challenges,
    talentPoints,
    worldLevel,
  };
}

// ---------------------------------------------------------------------------
// Magias equipadas (teclas 1-4 do conjunto)
// ---------------------------------------------------------------------------
// O servidor valida e guarda; aqui so aplicamos nos slots do jogo. No login o
// servidor manda as magias salvas (restoreSpells) e so depois disso passamos a
// reportar mudancas (spellSync), para o estado inicial do jogo nao apagar o salvo.

/** O servidor ja mandou as magias salvas e elas foram reaplicadas. */
let spellsRestored = false;
/** @type {any} */
let spellSyncTimer = null;

/**
 * Grava nos slots do jogo. Devolve false se algum slot nao foi aceito.
 * @param {number} loadout
 * @param {Array<string|null>} names
 * @returns {boolean}
 */
function applySpellSlots(loadout, names) {
  let ok = true;
  for (let slot = 0; slot < 4; slot += 1) {
    const wanted = typeof names[slot] === "string" && names[slot] ? names[slot] : null;
    try {
      const state = Spells.loadout(loadout);
      if (!state) {
        ok = false;
        continue;
      }
      const current = typeof state.slots[slot] === "string" && state.slots[slot] ? state.slots[slot] : null;
      const same =
        (current === null && wanted === null) ||
        (current !== null && wanted !== null && current.replace(/^Spell_/i, "").toLowerCase() === wanted.toLowerCase());
      if (same) continue;
      if (!Spells.setLoadoutSlot(slot, wanted, loadout, false)) ok = false;
    } catch {
      ok = false;
    }
  }
  return ok;
}

function reportSpellState() {
  if (!spellsRestored) return;
  const data = /** @type {any} */ (collectClientData());
  const loadouts = data.spells.loadouts.map((entry) => ({ index: entry.index, slots: entry.slots }));
  Events.emitServer("hcrp-escmenu:spellSync", { loadouts });
}

function scheduleSpellSync() {
  if (!spellsRestored) return;
  if (spellSyncTimer !== null) clearTimeout(spellSyncTimer);
  spellSyncTimer = setTimeout(() => {
    spellSyncTimer = null;
    reportSpellState();
  }, 800);
}

Events.on("hcrp-escmenu:applySpells", (payload) => {
  const data = /** @type {any} */ (typeof payload === "string" ? safeParse(payload) : payload);
  if (!data || typeof data !== "object") return;
  const loadout = Math.trunc(Number(data.loadout));
  const names = Array.isArray(data.slots) ? data.slots : [];
  const ok = Number.isInteger(loadout) && loadout >= 0 && loadout < 4 && applySpellSlots(loadout, names);
  sendToView("hcrp-escmenu:actionResult", {
    ok,
    message: ok ? String(data.message || "Magias atualizadas.") : "O jogo nao aceitou a troca de magia. Tente de novo.",
  });
  requestSnapshot();
});

Events.on("hcrp-escmenu:restoreSpells", (payload) => {
  const data = /** @type {any} */ (typeof payload === "string" ? safeParse(payload) : payload);
  const loadouts = data && typeof data.loadouts === "object" && data.loadouts ? data.loadouts : {};
  let attempts = 0;
  const attempt = () => {
    attempts += 1;
    let ok = true;
    for (const [index, names] of Object.entries(loadouts)) {
      if (!Array.isArray(names)) continue;
      if (!applySpellSlots(Number(index), names)) ok = false;
    }
    // O hcrp-admin libera as magias e os conjuntos logo apos o login; tenta de novo ate dar certo.
    if (!ok && attempts < 8) {
      setTimeout(attempt, 1500);
      return;
    }
    spellsRestored = true;
  };
  setTimeout(attempt, 2500);
});

/**
 * @param {string} text
 * @returns {unknown}
 */
function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

tryNative("ouvir mudancas de magias", () => {
  Events.on("spellAssignment", scheduleSpellSync);
});

// Troca de conjunto pelas teclas nativas (F1-F4 / 5-8): com o menu aberto, atualiza o destaque.
tryNative("ouvir troca de conjunto", () => {
  Events.on("spellLoadoutChanged", () => {
    if (view !== null) requestSnapshot();
  });
});

function requestSnapshot() {
  Events.emitServer("hcrp-escmenu:request", collectClientData());
}

/**
 * Captura o retrato real do personagem e entrega como data: URI para a UI.
 * A captura e multi-frame; consultamos o resultado por alguns segundos.
 */
function ensurePortrait() {
  if (view === null) return;
  if (portraitData) {
    sendToView("hcrp-escmenu:portrait", { image: portraitData });
    return;
  }
  if (portraitTimer !== null) return;

  let queued = false;
  try {
    queued = Portrait.capture({ subjectId: 0, framing: "bust", size: 240, matte: true });
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Retrato indisponivel.`, error);
  }
  if (!queued) return;

  let attempts = 0;
  portraitTimer = setInterval(() => {
    attempts += 1;
    try {
      if (!Portrait.busy()) {
        const image = Portrait.lastImage(2 * 1024 * 1024);
        if (typeof image === "string" && image.startsWith("data:image")) {
          portraitData = image;
          sendToView("hcrp-escmenu:portrait", { image });
        }
        clearInterval(portraitTimer);
        portraitTimer = null;
        return;
      }
    } catch {
      clearInterval(portraitTimer);
      portraitTimer = null;
      return;
    }
    if (attempts >= 20) {
      clearInterval(portraitTimer);
      portraitTimer = null;
    }
  }, 150);
}

/**
 * @param {string} eventName
 * @param {unknown} data
 */
function sendToView(eventName, data) {
  if (view === null) return;
  try {
    Web.emit(view, eventName, data);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao enviar '${eventName}' para a UI.`, error);
  }
}

function destroyView() {
  if (view !== null) {
    try {
      Web.destroyView(view);
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao fechar o menu ESC.`, error);
    }
  }
  view = null;
  pendingSnapshot = null;
  if (portraitTimer !== null) {
    clearInterval(portraitTimer);
    portraitTimer = null;
  }
  Events.emit("hcrp-escmenu:visibility", false);
}

/**
 * Pagina pedida antes da UI ficar pronta (ex.: tecla I abre direto no inventario).
 * @type {string|null}
 */
let pendingPage = null;

/**
 * @param {string} [page] Pagina para abrir direto; sem ela abre no mural.
 */
function openMenu(page) {
  if (deathLocked) return;
  if (view !== null) {
    requestSnapshot();
    ensurePortrait();
    try {
      Web.focusView(view, true);
      Web.showView(view);
      Events.emit("hcrp-escmenu:visibility", true);
    } catch {
      // A view sera recriada no proximo ESC se tiver sido fechada.
    }
    if (page) sendToView("hcrp-escmenu:page", { page });
    return;
  }

  try {
    view = Web.createView(UI_URL, { focus: true, zIndex: 140 });
    Events.emit("hcrp-escmenu:visibility", true);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel abrir o menu ESC.`, error);
    Game.notify("Nao foi possivel abrir o menu.");
    view = null;
    return;
  }
  pendingPage = page || null;

  Web.on(view, "hcrp-escmenu:ready", () => {
    requestSnapshot();
    ensurePortrait();
    if (pendingSnapshot !== null) {
      sendToView("hcrp-escmenu:data", pendingSnapshot);
    }
    if (pendingPage !== null) {
      sendToView("hcrp-escmenu:page", { page: pendingPage });
      pendingPage = null;
    }
  });

  Web.on(view, "hcrp-escmenu:nativeSettings", () => {
    armNativeSettings();
  });

  Web.on(view, "hcrp-escmenu:refresh", () => {
    requestSnapshot();
  });

  Web.on(view, "hcrp-escmenu:close", () => {
    destroyView();
  });

  Web.on(view, "hcrp-escmenu:ticket", (data) => {
    if (!data || typeof data !== "object") return;
    Events.emitServer("hcrp-escmenu:ticket", {
      subject: /** @type {any} */ (data).subject,
      message: /** @type {any} */ (data).message,
      client: collectClientData(),
    });
  });

  Web.on(view, "hcrp-escmenu:spell", (data) => {
    if (!data || typeof data !== "object") return;
    const payload = /** @type {any} */ (data);
    Events.emitServer("hcrp-escmenu:spell", {
      action: payload.action,
      lockId: payload.lockId,
      slot: payload.slot,
      loadout: payload.loadout,
      client: collectClientData(),
    });
  });

  // Botao "Ativar" (ou F1-F4 com a aba Magias aberta): troca o conjunto como as teclas nativas.
  Web.on(view, "hcrp-escmenu:activateSet", (data) => {
    const index = data && typeof data === "object" ? Math.trunc(Number(/** @type {any} */ (data).loadout)) : -1;
    if (!Number.isInteger(index) || index < 0 || index > 3) return;
    let ok = false;
    try {
      ok = Spells.setCurrentLoadout(index);
    } catch {
      ok = false;
    }
    sendToView("hcrp-escmenu:actionResult", {
      ok,
      message: ok ? `Conjunto F${index + 1} ativado.` : `Nao foi possivel ativar o conjunto F${index + 1}.`,
    });
    requestSnapshot();
  });

  // Painel do professor: o servidor valida o cargo e cada acao.
  Web.on(view, "hcrp-escmenu:academy", (data) => {
    if (!data || typeof data !== "object") return;
    Events.emitServer("hcrp-escmenu:academy", { ...(/** @type {any} */ (data)), client: collectClientData() });
  });

  Web.on(view, "hcrp-escmenu:inventory", (data) => {
    if (!data || typeof data !== "object") return;
    const payload = /** @type {any} */ (data);
    Events.emitServer("hcrp-escmenu:inventory", {
      action: payload.action,
      itemId: payload.itemId,
      slot: payload.slot,
      quantity: payload.quantity,
      targetId: payload.targetId,
      client: collectClientData(),
    });
  });
}

Events.on("hcrp-escmenu:data", (payload) => {
  pendingSnapshot = payload;
  sendToView("hcrp-escmenu:data", payload);
});

// ---------------------------------------------------------------------------
// Aviso de Hogwarts (enviado por professores)
// ---------------------------------------------------------------------------

const NOTICE_URL = "fw://resources/hcrp-escmenu/ui/notice.html";
const NOTICE_MS = 8000;
// Som de notificacao do proprio jogo (eventos Wwise). O primeiro que existir e
// tocar e usado; sem nenhum, a janela do aviso toca um sininho suave.
// "UI_Menu_Select" e um evento confirmado na documentacao do ArcaneMP.
const NOTICE_SOUNDS = [
  "UI_Notification",
  "UI_Notification_Play",
  "UI_HUD_Notification",
  "UI_Quest_Update",
  "UI_Mission_Update",
  "UI_Journal_Update",
  "UI_Owl_Post",
  "UI_Menu_Select",
];
/** @type {string|null|undefined} Evento escolhido (undefined = ainda nao testado; null = nenhum). */
let noticeSound = undefined;

/**
 * Toca o som de notificacao nativo.
 * @returns {boolean} false quando nenhum som do jogo tocou (usar o sininho).
 */
function playNoticeSound() {
  try {
    if (noticeSound) return Audio.playSound(noticeSound) !== 0;
    if (noticeSound === null) return false;
    for (const event of NOTICE_SOUNDS) {
      if (!Audio.bankFor(event)) continue;
      if (Audio.playSound(event) !== 0) {
        noticeSound = event;
        console.log(`[${RESOURCE_NAME}] Som do aviso: ${event}`);
        return true;
      }
    }
    noticeSound = null;
    console.log(`[${RESOURCE_NAME}] Nenhum som nativo de aviso disponivel; usando o sininho.`);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao tocar o som do aviso.`, error);
  }
  return false;
}
/** @type {number|null} */
let noticeView = null;
let noticeReady = false;
/** @type {unknown[]} */
let noticeQueue = [];
/** @type {any} */
let noticeTimer = null;

function closeNotice() {
  if (noticeTimer !== null) {
    clearTimeout(noticeTimer);
    noticeTimer = null;
  }
  if (noticeView !== null) {
    try {
      Web.destroyView(noticeView);
    } catch {
      // ja fechado
    }
  }
  noticeView = null;
  noticeReady = false;
}

function showNextNotice() {
  if (!noticeReady || noticeView === null) return;
  const next = noticeQueue.shift();
  if (next === undefined) {
    closeNotice();
    return;
  }
  try {
    const chime = !playNoticeSound();
    Web.emit(noticeView, "hcrp-escmenu:notice", { .../** @type {object} */ (next), chime });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao mostrar o aviso.`, error);
  }
  noticeTimer = setTimeout(showNextNotice, NOTICE_MS);
}

Events.on("hcrp-escmenu:notice", (payload) => {
  const data = typeof payload === "string" ? safeParse(payload) : payload;
  if (!data || typeof data !== "object") return;
  noticeQueue.push(data);
  if (noticeQueue.length > 5) noticeQueue = noticeQueue.slice(-5);
  if (noticeView !== null) return;
  try {
    // Sem foco: o jogador continua jogando enquanto le o aviso.
    noticeView = Web.createView(NOTICE_URL, { focus: false, zIndex: 150, visible: true });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel abrir o aviso.`, error);
    noticeView = null;
    return;
  }
  Web.on(noticeView, "hcrp-escmenu:noticeReady", () => {
    noticeReady = true;
    if (noticeTimer === null) showNextNotice();
  });
});

// ---------------------------------------------------------------------------
// Licao de magia (Academia): o professor manda, o jogo abre a licao nativa
// ---------------------------------------------------------------------------
// A licao nativa e o minijogo de tracar o feitico das aulas do jogo. O jogo tem
// licao propria para algumas magias; as outras usam o tracado de uma licao
// parecida com o icone da magia certa. Quem decide se a magia e liberada e o
// servidor, a partir do resultado que mandamos.

const LESSON_RETRY_MS = 3000;
const LESSON_WAIT_MS = 120000;
// Licoes nativas usadas como tracado para magias sem licao propria (na ordem).
const LESSON_LOOKS = ["Levioso", "Accio", "Revelio", "Lumos"];

/** @type {{ classId: string, name: string, label: string, since: number, requestId: number|null, timer: any }|null} */
let lesson = null;

/** @param {string} value */
function lessonKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/^spell_/, "")
    .replace(/[^a-z]/g, "");
}

/**
 * Nome da licao para a magia: a do proprio jogo, ou uma criada por este resource.
 * @param {string} name
 * @param {string} label
 * @returns {string|null}
 */
function lessonFor(name, label) {
  const supported = SpellLearning.supportedSpells();
  const stock = supported.find((entry) => lessonKey(entry) === lessonKey(name));
  if (stock) return stock;
  const id = `hc_${String(name).replace(/[^A-Za-z0-9_]/g, "")}`.slice(0, 32);
  if (SpellLearning.lessons().includes(id)) return id;
  const look =
    LESSON_LOOKS.map((wanted) => supported.find((entry) => lessonKey(entry) === lessonKey(wanted))).find(Boolean) ||
    supported[0];
  if (!look) return null;
  const title = String(label || name).slice(0, 128);
  let defined = SpellLearning.define(id, { title, look, icon: name });
  // Sem icone conhecido para essa magia: fica o icone da licao base.
  if (!defined.ok) defined = SpellLearning.define(id, { title, look });
  if (!defined.ok) console.error(`[${RESOURCE_NAME}] Licao para ${name} recusada: ${defined.reason}`);
  return defined.ok ? id : null;
}

/**
 * @param {string} classId
 * @param {string} status
 * @param {string|null} [reason]
 */
function reportLesson(classId, status, reason) {
  Events.emitServer("hcrp-escmenu:lessonResult", { classId, status, reason: reason || null });
}

function clearLesson() {
  if (lesson && lesson.timer !== null) clearTimeout(lesson.timer);
  lesson = null;
}

function tryStartLesson() {
  const current = lesson;
  if (!current) return;
  current.timer = null;
  let started = false;
  let reason = "";
  try {
    const name = lessonFor(current.name, current.label);
    if (!name) {
      reason = "sem licao para esta magia";
    } else {
      const request = SpellLearning.start(name);
      started = request.started;
      reason = request.reason || "";
      if (started) current.requestId = request.requestId;
    }
  } catch (error) {
    reason = String(error);
  }
  if (started) return;
  // O jogo so abre a licao com o mundo pronto e sem menu nativo aberto: tenta de novo.
  if (Date.now() - current.since < LESSON_WAIT_MS && reason !== "sem licao para esta magia") {
    current.timer = setTimeout(tryStartLesson, LESSON_RETRY_MS);
    return;
  }
  console.error(`[${RESOURCE_NAME}] Licao de ${current.label} nao abriu: ${reason}`);
  clearLesson();
  reportLesson(current.classId, "unavailable", reason);
}

Events.on("hcrp-escmenu:lesson", (payload) => {
  const data = /** @type {any} */ (typeof payload === "string" ? safeParse(payload) : payload);
  if (!data || typeof data !== "object" || typeof data.classId !== "string") return;
  if (lesson && lesson.requestId !== null) {
    tryNative("cancelar a licao anterior", () => SpellLearning.cancel(/** @type {number} */ (lesson && lesson.requestId)));
  }
  clearLesson();
  // O menu ESC fecha para a licao ocupar a tela.
  destroyView();
  lesson = {
    classId: data.classId,
    name: String(data.name || ""),
    label: String(data.label || data.name || ""),
    since: Date.now(),
    requestId: null,
    timer: null,
  };
  lesson.timer = setTimeout(tryStartLesson, 600);
});

Events.on("hcrp-escmenu:lessonCancel", (payload) => {
  const data = /** @type {any} */ (typeof payload === "string" ? safeParse(payload) : payload);
  if (!lesson || !data || data.classId !== lesson.classId) return;
  const requestId = lesson.requestId;
  clearLesson();
  if (requestId !== null) tryNative("encerrar a licao", () => SpellLearning.cancel(requestId));
});

tryNative("ouvir o fim da licao", () => {
  Events.on("spellLearningFinished", (result) => {
    if (!lesson || result.requestId !== lesson.requestId) return;
    const classId = lesson.classId;
    clearLesson();
    reportLesson(classId, result.status, result.reason);
  });
});

// O painel do professor se atualiza quando um aluno termina a licao.
Events.on("hcrp-escmenu:academyChanged", () => {
  if (view !== null) requestSnapshot();
});

Events.on("hcrp-escmenu:ticketResult", (payload) => {
  sendToView("hcrp-escmenu:ticketResult", payload);
});

Events.on("hcrp-escmenu:actionResult", (payload) => {
  sendToView("hcrp-escmenu:actionResult", payload);
});

function toggleMenu() {
  if (view !== null) {
    destroyView();
    return;
  }
  openMenu();
}

Events.on("hcrp-escmenu:toggle", toggleMenu);

// Tela de morte (hcrp-death): fecha o menu e recusa abrir ate levantar.
let deathLocked = false;
Events.on("hcrp-death:locked", (value) => {
  deathLocked = Boolean(value);
  if (deathLocked && view !== null) destroyView();
});

// ---------------------------------------------------------------------------
// Teclas: ESC, I e M
// ---------------------------------------------------------------------------
// O ESC normalmente fica "engolido" (o jogo nao ve a tecla) e abre o nosso
// menu. Enquanto uma tela nativa esta aberta (mapa ou configuracoes), o ESC
// e devolvido ao jogo para que ele feche essa tela.
//
// A API nao avisa quando o Guia de Campo nativo abre ou fecha, entao o estado
// e acompanhado pelas teclas. Se o jogador fechar a tela de outro jeito
// (clique em "Voltar", viagem rapida), o estado volta ao normal assim que o
// personagem se mexer.

/** @type {string|null} */
let escKeyName = null;
let escSwallowed = false;

/**
 * "none": nenhuma tela nativa aberta (ESC abre o nosso menu).
 * "map": mapa nativo aberto pela tecla M.
 * "actions": editor de magias nativo aberto pela tecla T.
 * "settingsArmed": botao de configuracoes clicado, esperando o ESC.
 * "settings": configuracoes nativas abertas.
 * @type {"none"|"map"|"actions"|"settingsArmed"|"settings"}
 */
let nativeState = "none";
/** @type {any} */
let nativeWatchTimer = null;
/** @type {any} */
let nativeArmTimer = null;
/** @type {{ x: number, y: number, z: number }|null} */
let nativeAnchor = null;

/** Distancia (cm) que o personagem precisa andar para considerarmos a tela nativa fechada. */
const NATIVE_MOVE_RESET_CM = 300;
/** Tempo para o jogador apertar ESC depois de clicar em "Configuracoes do jogo". */
const NATIVE_SETTINGS_ARM_MS = 15000;

/**
 * @param {boolean} swallowed
 */
function setEscSwallowed(swallowed) {
  if (escKeyName === null || escSwallowed === swallowed) return;
  const keyName = escKeyName;
  tryNative(swallowed ? "bloquear o ESC no jogo" : "devolver o ESC ao jogo", () =>
    Game.setKeySwallowed(keyName, swallowed)
  );
  escSwallowed = swallowed;
}

function readLocalPosition() {
  try {
    const pos = LocalPlayer.getPosition();
    return pos && Number.isFinite(pos.x) ? { x: pos.x, y: pos.y, z: pos.z } : null;
  } catch {
    return null;
  }
}

function stopNativeTimers() {
  if (nativeWatchTimer !== null) {
    clearInterval(nativeWatchTimer);
    nativeWatchTimer = null;
  }
  if (nativeArmTimer !== null) {
    clearTimeout(nativeArmTimer);
    nativeArmTimer = null;
  }
  nativeAnchor = null;
}

/** Reseta o estado se o personagem andar: a tela nativa ja foi fechada. */
function watchNativeClose() {
  stopNativeTimers();
  nativeAnchor = readLocalPosition();
  nativeWatchTimer = setInterval(() => {
    const pos = readLocalPosition();
    if (!pos) return;
    if (!nativeAnchor) {
      nativeAnchor = pos;
      return;
    }
    const moved = Math.hypot(pos.x - nativeAnchor.x, pos.y - nativeAnchor.y, pos.z - nativeAnchor.z);
    if (moved > NATIVE_MOVE_RESET_CM) leaveNative();
  }, 500);
}

/** Volta ao modo normal: so o mapa liberado e ESC com o nosso menu. */
function leaveNative() {
  nativeState = "none";
  stopNativeTimers();
  // Espera a tecla que fechou a tela chegar ao jogo antes de engolir o ESC
  // de novo e trocar as abas liberadas.
  setTimeout(() => {
    if (nativeState !== "none") return;
    applyNativePages("map");
    setEscSwallowed(true);
  }, 150);
}

/** Botao "Configuracoes do jogo": libera so Configuracoes e pede o ESC. */
function armNativeSettings() {
  destroyView();
  stopNativeTimers();
  applyNativePages("settings");
  setEscSwallowed(false);
  nativeState = "settingsArmed";
  Game.notify("Pressione ESC para abrir as configuracoes do jogo.");
  nativeArmTimer = setTimeout(() => {
    if (nativeState !== "settingsArmed") return;
    leaveNative();
    Game.notify("Tempo esgotado. Abra o menu e clique em Configuracoes do jogo de novo.");
  }, NATIVE_SETTINGS_ARM_MS);
}

function onEscPressed() {
  // Morto: ESC nao abre nada (nem o menu do jogo).
  if (deathLocked) return;
  switch (nativeState) {
    case "map":
    case "actions":
    case "settings":
      // Este ESC chega ao jogo e fecha a tela nativa.
      leaveNative();
      return;
    case "settingsArmed":
      // Este ESC chega ao jogo e abre o Guia so com Configuracoes.
      nativeState = "settings";
      watchNativeClose();
      return;
    default:
      toggleMenu();
  }
}

function onMapKeyPressed() {
  if (deathLocked) return;
  // Com o nosso menu aberto a UI tem o foco e esta tecla nem chega aqui.
  if (view !== null) return;
  if (nativeState === "none") {
    nativeState = "map";
    setEscSwallowed(false);
    watchNativeClose();
  } else if (nativeState === "map") {
    // M de novo fecha o mapa nativo.
    leaveNative();
  }
}

// T: editor de magias do jogo. Enquanto ele esta aberto o ESC volta ao jogo
// (que fecha o editor) em vez de abrir o nosso menu por cima.
function onActionsKeyPressed() {
  if (deathLocked) return;
  if (view !== null) return;
  if (nativeState === "none") {
    nativeState = "actions";
    setEscSwallowed(false);
    watchNativeClose();
  } else if (nativeState === "actions") {
    // T de novo fecha o editor nativo.
    leaveNative();
  }
}

function onInventoryKeyPressed() {
  if (deathLocked) return;
  // Com uma tela nativa aberta, I nao faz nada (a aba Inventario nativa esta bloqueada).
  if (nativeState !== "none") return;
  openMenu("inventario");
}

// O runtime aceita nomes fisicos de tecla; tentamos as duas grafias usuais.
for (const keyName of ["escape", "esc"]) {
  try {
    if (Key.bind(keyName, "down", onEscPressed)) {
      escKeyName = keyName;
      break;
    }
  } catch {
    // Tenta o proximo nome.
  }
}
if (escKeyName === null) {
  console.warn(`[${RESOURCE_NAME}] Nao foi possivel vincular ESC.`);
} else {
  // Tira o ESC do jogo: sem isso o Guia de Campo nativo abria junto, atras do nosso menu.
  setEscSwallowed(true);
}

tryNative("vincular a tecla I", () => Key.bind("i", "down", onInventoryKeyPressed));
// A aba Inventario nativa ja esta bloqueada; engolir o I garante que o jogo nao reaja.
tryNative("bloquear o I no jogo", () => Game.setKeySwallowed("i", true));
// Teclas 5-8: usam o item vinculado ao atalho do inventario (as F1-F4 e 1-4 sao dos feiticos).
// O Key.bind so dispara com o jogo em foco e sem UI capturando a entrada, entao com o menu
// aberto quem trata as teclas e a propria UI do menu.
const HOTKEY_NAMES = [["5"], ["6"], ["7"], ["8"]];
HOTKEY_NAMES.forEach((names, slot) => {
  let bound = false;
  for (const name of names) {
    if (bound) break;
    try {
      bound = Key.bind(name, "down", () => {
        if (nativeState !== "none" || deathLocked) return;
        Events.emitServer("hcrp-escmenu:hotkey", { slot });
      });
    } catch (error) {
      console.warn(`[${RESOURCE_NAME}] Tecla '${name}' recusada pelo Key.bind.`, error);
    }
  }
  if (!bound) console.warn(`[${RESOURCE_NAME}] Nao foi possivel vincular a tecla do atalho ${slot + 5}.`);
});

Events.on("hcrp-escmenu:toast", (raw) => {
  /** @type {any} */
  let data = raw;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      data = null;
    }
  }
  if (data && typeof data.message === "string" && data.message) {
    tryNative("avisar na tela", () => Game.notify(data.message));
  }
});

// O M NAO e engolido: o jogo precisa dele para abrir e fechar o mapa nativo.
tryNative("vincular a tecla M", () => Key.bind("m", "down", onMapKeyPressed));
// O T NAO e engolido: o jogo precisa dele para abrir o editor de magias.
tryNative("vincular a tecla T", () => Key.bind("t", "down", onActionsKeyPressed));

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  destroyView();
  closeNotice();
  stopNativeTimers();
  if (lesson && lesson.requestId !== null) {
    const requestId = lesson.requestId;
    tryNative("encerrar a licao", () => SpellLearning.cancel(requestId));
  }
  clearLesson();
  // O runtime ja libera estas travas ao parar o resource; desfazemos por garantia.
  tryNative("restaurar o Guia de Campo", () => {
    Game.setPauseMenuEnabled(true);
    for (const page of BLOCKED_PAGES) Game.setMenuPageEnabled(page, true);
    Game.setMenuPageEnabled("map", true);
    Game.setMenuPageEnabled("settings", true);
    Game.setActionScreenEnabled(true);
    Game.setToolWheelEnabled(true);
  });
  tryNative("liberar as teclas", () => {
    if (escKeyName !== null) Game.setKeySwallowed(escKeyName, false);
    Game.setKeySwallowed("i", false);
    Key.unbind("escape");
    Key.unbind("esc");
    Key.unbind("i");
    Key.unbind("m");
    Key.unbind("t");
    for (const names of HOTKEY_NAMES) for (const name of names) Key.unbind(name);
  });
});
