/**
 * hcrp-hud (cliente) — portas
 * ------------------------------------------------------------------
 * Remove as trancas de todas as portas no cliente do jogador:
 *   - politica Doors.setPolicy({ unlockAll: true }), reaplicada a cada mundo;
 *   - chave-mestra Doors.superAlohomora(true), que abre cadeados de nivel
 *     e cadeados que so aceitam chave;
 *   - varredura periodica Doors.unlockNearby(...) para portas ja carregadas;
 *   - politica Gates.setPolicy({ unlockAll: true }) para portcullis com tranca.
 *
 * Portoes que nao sejam portcullis (rune gates, grades) nao possuem tranca
 * e seguem as regras proprias do jogo.
 */

const RESOURCE_NAME = "hcrp-hud";
const WORLD_POLL_MS = 1000;
const NEARBY_UNLOCK_RADIUS = 5000;
const NEARBY_REPORT_RADIUS = 2500;
const HIDDEN_MAP_ICON_PATTERN = /quest|mission|objective|task/i;

/** @type {any} */
let worldTimer = null;
let worldWasReady = false;
let policyApplied = false;
let masterKeyApplied = false;
let gatesApplied = false;
let populationApplied = false;
let mapIconsApplied = false;
let mapCategoriesLogged = false;
let missingDoorsLogged = false;
let lastLockedReportKey = "";
let lastHeldReportKey = "";

/** @returns {boolean} */
function isWorldReady() {
  try {
    return (
      typeof World !== "undefined" &&
      typeof World.isReady === "function" &&
      World.isReady()
    );
  } catch {
    return false;
  }
}

/** Liga a populacao nativa (alunos, adultos, funcionarios e townsfolk). */
function applyAmbientPopulation() {
  if (
    typeof World === "undefined" ||
    typeof World.setAmbientPopulation !== "function" ||
    typeof World.setPopulationDensity !== "function"
  ) {
    return false;
  }

  try {
    if (typeof World.ambientPopulation !== "function" || !World.ambientPopulation()) {
      World.setAmbientPopulation(true);
    }
    if (typeof World.populationDensity !== "function" || World.populationDensity() !== 1) {
      World.setPopulationDensity(1);
    }
    populationApplied = true;
    return true;
  } catch (error) {
    populationApplied = false;
    console.warn(`[${RESOURCE_NAME}] Falha ao ligar a populacao nativa.`, error);
    return false;
  }
}

/** Esconde icones nativos de missao, objetivo e tarefa do mapa/minimapa. */
function hideQuestMapIcons() {
  if (
    typeof MapIcons === "undefined" ||
    typeof MapIcons.categories !== "function" ||
    typeof MapIcons.setHidden !== "function"
  ) {
    return false;
  }

  try {
    const categories = MapIcons.categories();
    if (!Array.isArray(categories) || categories.length === 0) return false;

    const hidden = categories.filter((category) =>
      HIDDEN_MAP_ICON_PATTERN.test(String(category || "")),
    );

    for (const category of hidden) {
      MapIcons.setHidden(category, true);
    }

    if (!mapCategoriesLogged) {
      mapCategoriesLogged = true;
      console.log(
        `[${RESOURCE_NAME}] categorias de mapa: ${categories.join(", ") || "nenhuma"}; escondidas: ${hidden.join(", ") || "nenhuma"}.`,
      );
    }

    mapIconsApplied = true;
    return true;
  } catch (error) {
    mapIconsApplied = false;
    console.warn(`[${RESOURCE_NAME}] Falha ao esconder os icones de missao.`, error);
    return false;
  }
}

/** @returns {boolean} */
function isUnlockAllPolicyActive() {
  try {
    if (typeof Doors === "undefined" || typeof Doors.policy !== "function") return true;
    const policy = Doors.policy();
    return Boolean(policy && policy.unlockAll === true);
  } catch {
    return true;
  }
}

/**
 * Destranca todas as portas do mundo para este cliente.
 * @returns {boolean}
 */
function applyDoorPolicy() {
  if (typeof Doors === "undefined" || typeof Doors.setPolicy !== "function") {
    if (!missingDoorsLogged) {
      missingDoorsLogged = true;
      console.warn(
        `[${RESOURCE_NAME}] API Doors indisponivel neste cliente; as trancas nao foram removidas.`,
      );
    }
    return false;
  }

  try {
    const checked = Doors.setPolicy({ unlockAll: true });
    policyApplied = true;
    console.log(`[${RESOURCE_NAME}] Trancas removidas: ${checked} porta(s) verificada(s).`);
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao remover as trancas das portas.`, error);
    return false;
  }
}

/** Liga a chave-mestra, que tambem abre cadeados de chave e de nivel alto. */
function applyDoorMasterKey() {
  if (typeof Doors === "undefined" || typeof Doors.superAlohomora !== "function") return;
  try {
    masterKeyApplied = Doors.superAlohomora(true) !== false;
  } catch {
    masterKeyApplied = false;
  }
}

/** Remove a tranca de portcullis (os demais portoes nao possuem tranca). */
function applyGatePolicy() {
  if (typeof Gates === "undefined" || typeof Gates.setPolicy !== "function") return;
  try {
    Gates.setPolicy({ unlockAll: true });
    gatesApplied = true;
  } catch {
    gatesApplied = false;
  }
}

function unlockNearbyDoors() {
  if (typeof Doors === "undefined" || typeof Doors.unlockNearby !== "function") return;
  try {
    Doors.unlockNearby(NEARBY_UNLOCK_RADIUS);
  } catch {
    // A politica continua valendo; a varredura e apenas um reforco.
  }
}

/** Forca o destrancamento individual das portas carregadas que resistirem. */
function forceUnlockLoadedDoors() {
  if (
    typeof Doors === "undefined" ||
    typeof Doors.list !== "function" ||
    typeof Doors.setLocked !== "function"
  ) {
    return;
  }

  try {
    const list = Doors.list(NEARBY_UNLOCK_RADIUS);
    if (!Array.isArray(list)) return;
    for (const door of list) {
      if (!door || !door.locked) continue;
      const selector = door.id || door.path || door.name;
      if (!selector) continue;
      try {
        Doors.setLocked(selector, false);
      } catch {
        // Tenta as proximas; o relatorio no log dira qual resistiu.
      }
    }
  } catch {
    // A politica continua valendo; a varredura e apenas um reforco.
  }
}

/**
 * Portas carregadas e ainda trancadas perto do jogador.
 * @returns {Array<{ name: string, id: string, cls: string, path: string, dist: number, lockLevel: string|number|null }>}
 */
function lockedDoorsNearby() {
  if (typeof Doors === "undefined" || typeof Doors.list !== "function") return [];
  try {
    const list = Doors.list(NEARBY_REPORT_RADIUS);
    if (!Array.isArray(list)) return [];
    return list
      .filter((door) => door && door.locked)
      .slice(0, 12)
      .map((door) => ({
        name: String(door.name || "?"),
        id: String(door.id || ""),
        cls: String(door.cls || ""),
        path: String(door.path || ""),
        dist: Math.round(Number(door.dist) || 0),
        lockLevel: door.lockLevel ?? null,
      }));
  } catch {
    return [];
  }
}

/** Envia ao servidor as portas que resistiram, para aparecerem no log. */
function reportLockedDoors() {
  const locked = lockedDoorsNearby();
  if (locked.length === 0) {
    lastLockedReportKey = "";
    return;
  }

  const key = locked.map((door) => `${door.name}#${door.cls}#${door.lockLevel}`).join("|");
  if (key === lastLockedReportKey) return;
  lastLockedReportKey = key;

  let held = [];
  try {
    held = typeof Doors.held === "function" ? Doors.held() : [];
  } catch {
    held = [];
  }
  Events.emitServer("hcrp-hud:doors:report", { locked, held });
}

/** Avisa no log se o servidor estiver mantendo alguma porta trancada. */
function reportHeldDoors() {
  if (typeof Doors === "undefined" || typeof Doors.held !== "function") return;
  let held = [];
  try {
    held = Doors.held();
  } catch {
    return;
  }
  if (!Array.isArray(held) || held.length === 0) {
    lastHeldReportKey = "";
    return;
  }

  const key = JSON.stringify(held);
  if (key === lastHeldReportKey) return;
  lastHeldReportKey = key;
  Events.emitServer("hcrp-hud:doors:report", { locked: [], held });
}

function runDoorMaintenance() {
  const ready = isWorldReady();

  if (ready !== worldWasReady) {
    worldWasReady = ready;
    if (ready) {
      // Um novo mundo/save recarrega portas, locks e populacao: reaplica tudo.
      policyApplied = false;
      masterKeyApplied = false;
      gatesApplied = false;
      populationApplied = false;
      mapIconsApplied = false;
      lastLockedReportKey = "";
      lastHeldReportKey = "";
    }
  }

  if (!ready) return;

  if (!policyApplied || !isUnlockAllPolicyActive()) applyDoorPolicy();
  if (!masterKeyApplied) applyDoorMasterKey();
  if (!gatesApplied) applyGatePolicy();
  if (!populationApplied) applyAmbientPopulation();
  if (!mapIconsApplied) hideQuestMapIcons();

  // Reforco para portas que ja estavam carregadas e para as que streamam depois.
  unlockNearbyDoors();
  forceUnlockLoadedDoors();
  reportLockedDoors();
  reportHeldDoors();
}

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  policyApplied = false;
  masterKeyApplied = false;
  gatesApplied = false;
  populationApplied = false;
  mapIconsApplied = false;
  mapCategoriesLogged = false;
  missingDoorsLogged = false;
  lastLockedReportKey = "";
  lastHeldReportKey = "";
  worldWasReady = isWorldReady();

  runDoorMaintenance();

  if (worldTimer !== null) {
    clearInterval(worldTimer);
  }
  worldTimer = setInterval(runDoorMaintenance, WORLD_POLL_MS);
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  if (worldTimer !== null) {
    clearInterval(worldTimer);
    worldTimer = null;
  }
  policyApplied = false;
  masterKeyApplied = false;
  gatesApplied = false;
  populationApplied = false;
  mapIconsApplied = false;
  worldWasReady = false;

  // Devolve a populacao e os icones ao estado padrao do mod.
  try {
    if (typeof World !== "undefined" && typeof World.setAmbientPopulation === "function") {
      World.setAmbientPopulation(false);
    }
  } catch {
    // O runtime tambem limpa o estado ao encerrar a sessao.
  }

  try {
    if (typeof MapIcons !== "undefined" && typeof MapIcons.reset === "function") {
      MapIcons.reset();
    }
  } catch {
    // Sem regras pendentes.
  }
});
