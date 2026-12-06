/**
 * hcrp-houses (cliente)
 * ------------------------------------------------------------------
 * Cadeira do Chapeu Seletor no Salao Principal:
 *   - mostra "[F] Cerimonia de Selecao" perto da cadeira para quem ainda nao tem
 *     casa, so enquanto a equipe deixa a selecao aberta (Academia > Mundo);
 *   - ao sentar: ancora o personagem na cadeira, toca a animacao de sentar,
 *     vira a camera para o Chapeu e abre a legenda da cerimonia;
 *   - devolve ao servidor so o indice da resposta escolhida.
 * Nenhuma regra aqui: quem decide a casa e o servidor.
 */

const RESOURCE_NAME = "hcrp-houses";
const UI_URL = "fw://resources/hcrp-houses/ui/index.html";
const PROMPT_RANGE_CM = 250;
const PROMPT_FLOOR_CM = 300;
const PROMPT_TICK_MS = 250;
const PROMPT_HEIGHT_CM = 110;
const SIT_REQUEST_COOLDOWN_MS = 800;

/** Sons do jogo tentados em cada momento (o primeiro que existir toca). */
const SOUNDS = {
  start: ["UI_Journal_Update", "UI_Menu_Select"],
  select: ["UI_Menu_Select"],
  result: ["UI_Level_Up", "UI_Journal_Update", "UI_Owl_Post"],
};

/**
 * @typedef {{ x: number, y: number, z: number, yaw: number }} Pose
 * @type {{ chair: { seat: Pose, hat: Pose } | null, open: boolean, eligible: boolean, occupied: boolean, inCeremony: boolean }}
 */
let state = { chair: null, open: true, eligible: false, occupied: false, inCeremony: false };

/** @type {{ sessionId: string, seat: Pose, hat: Pose, house?: string } | null} */
let ceremony = null;
let promptShown = false;
let promptLabel = "";
let promptAt = 0;
let lastSitRequest = 0;

/** @type {number|null} */
let view = null;
let viewReady = false;
/** @type {Array<[string, unknown]>} */
let viewQueue = [];

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** @param {unknown} payload @returns {any} */
function parse(payload) {
  if (typeof payload === "string") {
    try {
      return JSON.parse(payload);
    } catch {
      return null;
    }
  }
  return payload && typeof payload === "object" ? payload : null;
}

/** @param {string} label @param {() => void} action */
function tryNative(label, action) {
  try {
    action();
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao ${label}.`, error);
  }
}

/** @param {keyof typeof SOUNDS} moment */
function playSound(moment) {
  for (const event of SOUNDS[moment]) {
    try {
      if (!Audio.bankFor(event)) continue;
      if (Audio.playSound(event) !== 0) return;
    } catch {
      // Proximo som.
    }
  }
}

// ---------------------------------------------------------------------------
// Musica original da cerimonia (eventos Wwise do proprio jogo)
// ---------------------------------------------------------------------------

/** Fundo da conversa com o Chapeu na abertura do jogo. */
const MUSIC_HAT_CONVO = "SortingHat_HatConvo";
/** Vinheta de cada casa no anuncio. */
const HOUSE_STINGERS = {
  Gryffindor: "SortingHat_SelectedHouse_Gryffindor",
  Hufflepuff: "SortingHat_SelectedHouse_Hufflepuff",
  Ravenclaw: "SortingHat_SelectedHouse_Ravenclaw",
  Slytherin: "SortingHat_SelectedHouse_Slytherin",
};
const MUSIC_RETRIES = 8;
const MUSIC_RETRY_MS = 400;

let musicId = 0;
/** Cada musica nova invalida as tentativas da anterior. */
let musicToken = 0;

/**
 * Toca um evento de musica do jogo, carregando o banco dele se preciso.
 * O banco carrega sem avisar, entao tenta de novo algumas vezes.
 * @param {string} event
 */
function playMusic(event) {
  stopMusic();
  const token = ++musicToken;
  let tries = 0;
  const attempt = () => {
    if (token !== musicToken) return;
    tries += 1;
    try {
      const bank = Audio.bankFor(event);
      if (bank && !Audio.isBankLoaded(bank)) Audio.loadBank(bank);
      const id = Audio.playSound(event);
      if (id) {
        musicId = id;
        return;
      }
    } catch {
      // Tenta de novo abaixo.
    }
    if (tries < MUSIC_RETRIES) setTimeout(attempt, MUSIC_RETRY_MS);
    else console.warn(`[${RESOURCE_NAME}] A musica ${event} nao tocou.`);
  };
  attempt();
}

function stopMusic() {
  musicToken += 1;
  if (!musicId) return;
  const id = musicId;
  musicId = 0;
  tryNative("parar a musica da cerimonia", () => Audio.stopSound(id));
}

/** @param {number} yaw */
function forward(yaw) {
  const rad = (yaw * Math.PI) / 180;
  return { x: Math.cos(rad), y: Math.sin(rad) };
}

/**
 * Rotacao (graus) para olhar de um ponto a outro.
 * @param {{ x: number, y: number, z: number }} from
 * @param {{ x: number, y: number, z: number }} to
 */
function lookRotation(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  return {
    pitch: (Math.atan2(dz, Math.hypot(dx, dy)) * 180) / Math.PI,
    yaw: (Math.atan2(dy, dx) * 180) / Math.PI,
    roll: 0,
  };
}

// ---------------------------------------------------------------------------
// Prompt [F] Sentar
// ---------------------------------------------------------------------------

function hidePrompt() {
  if (!promptShown) return;
  promptShown = false;
  promptLabel = "";
  tryNative("esconder o prompt", () => Hud.hidePrompt());
}

function refreshPrompt() {
  const seat = state.chair ? state.chair.seat : null;
  // Fechada pela equipe (Academia > Mundo), a cadeira e so decoracao: sem [F].
  if (!seat || !state.eligible || !state.open || ceremony || view !== null) {
    hidePrompt();
    return;
  }
  let position = null;
  try {
    position = LocalPlayer.getPosition();
  } catch {
    position = null;
  }
  if (!position) {
    hidePrompt();
    return;
  }
  const horizontal = Math.hypot(position.x - seat.x, position.y - seat.y);
  if (horizontal > PROMPT_RANGE_CM || Math.abs(position.z - seat.z) > PROMPT_FLOOR_CM) {
    hidePrompt();
    return;
  }

  const label = state.occupied ? "Cadeira ocupada" : "Cerimônia de Seleção";
  const now = Date.now();
  if (promptShown && promptLabel === label && now - promptAt < 1000) return;
  try {
    Hud.showPrompt("F", label, seat.x, seat.y, seat.z + PROMPT_HEIGHT_CM);
    promptShown = true;
    promptLabel = label;
    promptAt = now;
  } catch {
    promptShown = false;
  }
}

function onKeyF() {
  if (!promptShown || ceremony || view !== null) return;
  const now = Date.now();
  if (now - lastSitRequest < SIT_REQUEST_COOLDOWN_MS) return;
  lastSitRequest = now;
  // O servidor confere casa, selecao aberta, cadeira livre e distancia.
  Events.emitServer("hcrp-houses:sit", {});
}

setInterval(refreshPrompt, PROMPT_TICK_MS);
tryNative("vincular a tecla F da cadeira", () => {
  Key.bind("f", "down", onKeyF);
});

// ---------------------------------------------------------------------------
// Web View da cerimonia
// ---------------------------------------------------------------------------

/** @param {string} name @param {unknown} data */
function toView(name, data) {
  if (view === null) return;
  if (!viewReady) {
    viewQueue.push([name, data]);
    return;
  }
  tryNative(`enviar '${name}' para a cerimonia`, () => Web.emit(/** @type {number} */ (view), name, data));
}

function destroyView() {
  if (view !== null) {
    tryNative("fechar a cerimonia", () => Web.destroyView(/** @type {number} */ (view)));
  }
  view = null;
  viewReady = false;
  viewQueue = [];
}

function openView() {
  if (view !== null) return true;
  try {
    view = Web.createView(UI_URL, { focus: true, zIndex: 100 });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel abrir a cerimonia.`, error);
    view = null;
    return false;
  }
  viewReady = false;

  Web.on(view, "hcrp-houses:ready", () => {
    viewReady = true;
    const queued = viewQueue;
    viewQueue = [];
    for (const [name, data] of queued) toView(name, data);
  });

  Web.on(view, "hcrp-houses:answer", (payload) => {
    const data = parse(payload);
    if (!data || !ceremony) return;
    playSound("select");
    Events.emitServer("hcrp-houses:answer", {
      sessionId: ceremony.sessionId,
      step: Math.trunc(Number(data.step)),
      option: Math.trunc(Number(data.option)),
    });
  });

  // O Chapeu terminou uma fala e a camera se aproxima um pouco.
  Web.on(view, "hcrp-houses:spoke", () => {
    pushCamera(false);
  });

  Web.on(view, "hcrp-houses:leave", () => {
    if (!ceremony) return;
    Events.emitServer("hcrp-houses:leave", { sessionId: ceremony.sessionId });
  });

  Web.on(view, "hcrp-houses:finish", () => {
    if (!ceremony) return;
    Events.emitServer("hcrp-houses:finish", { sessionId: ceremony.sessionId });
  });

  // O nome da casa apareceu na tela: vinheta original da casa (ou um som de reserva).
  Web.on(view, "hcrp-houses:reveal", () => {
    const stinger = ceremony && ceremony.house ? HOUSE_STINGERS[/** @type {keyof typeof HOUSE_STINGERS} */ (ceremony.house)] : "";
    if (stinger) playMusic(stinger);
    else playSound("result");
  });
  return true;
}

// ---------------------------------------------------------------------------
// Sentar, camera e levantar
// ---------------------------------------------------------------------------

let cameraStage = 0;

/**
 * Camera de frente para quem esta sentado, um pouco de lado, enquadrando o
 * rosto e o Chapeu na cabeca. A cada fala ela chega mais perto.
 * @param {number} stage 0 (plano aberto) a 6 (close do resultado)
 */
function ceremonyShot(stage) {
  if (!ceremony) return null;
  const { seat, hat } = ceremony;
  const f = forward(seat.yaw);
  const right = { x: -f.y, y: f.x };
  const ahead = 330 - stage * 32;
  const side = 70 - stage * 8;
  // Mira entre o rosto e o Chapeu.
  const target = { x: hat.x, y: hat.y, z: hat.z - 5 };
  const position = {
    x: seat.x + f.x * ahead + right.x * side,
    y: seat.y + f.y * ahead + right.y * side,
    z: target.z + 25 - stage * 3,
  };
  return { position, rotation: lookRotation(position, target) };
}

function cameraOnHat() {
  const shot = ceremonyShot(0);
  if (!shot) return;
  tryNative("posicionar a camera da cerimonia", () => {
    Camera.activate({ ...shot, lens: { fov: 55 } }, { duration: 1.6, curve: "easeInOut" });
  });
}

/**
 * Aproxima a camera aos poucos a cada fala (e bem perto no resultado).
 * @param {boolean} reveal
 */
function pushCamera(reveal) {
  if (!ceremony) return;
  cameraStage = reveal ? 6 : Math.min(5, cameraStage + 1);
  const shot = ceremonyShot(cameraStage);
  if (!shot) return;
  const { position, rotation } = shot;
  tryNative("aproximar a camera", () => {
    Camera.animateTo(
      { position, rotation, lens: { fov: reveal ? 45 : 55 - cameraStage * 1.5 } },
      { duration: reveal ? 2.2 : 3.5, easing: "easeInOut" }
    );
  });
}

/**
 * @param {string[]} clips
 * @returns {string} a animacao que o jogo aceitou ("" se nenhuma)
 */
function playSitClip(clips) {
  for (const clip of clips) {
    try {
      if (LocalPlayer.playClip(clip, { loop: true })) {
        console.log(`[${RESOURCE_NAME}] Animacao de sentar: ${clip}`);
        return clip;
      }
    } catch {
      // Proxima animacao.
    }
  }
  console.warn(`[${RESOURCE_NAME}] Nenhuma animacao de sentar aceita. Use /cadeira animacao <caminho>.`);
  return "";
}

function standUp() {
  const current = ceremony;
  ceremony = null;
  cameraStage = 0;
  stopMusic();
  tryNative("restaurar a camera", () => Camera.restore({ duration: 1.2, curve: "easeInOut" }));
  tryNative("parar a animacao de sentar", () => LocalPlayer.stopEmote());
  if (current) {
    // Levanta na frente da cadeira (por onde chegou), sem atravessar o encosto.
    const f = forward(current.seat.yaw);
    tryNative("levantar da cadeira", () =>
      LocalPlayer.releaseAnchor({ x: current.seat.x + f.x * 110, y: current.seat.y + f.y * 110, z: current.seat.z, yaw: current.seat.yaw })
    );
  } else {
    tryNative("levantar da cadeira", () => LocalPlayer.releaseAnchor());
  }
}

Events.on("hcrp-houses:state", (payload) => {
  const data = parse(payload);
  if (!data) return;
  state = {
    chair: data.chair && data.chair.seat && data.chair.hat ? data.chair : null,
    open: data.open !== false,
    eligible: Boolean(data.eligible),
    occupied: Boolean(data.occupied),
    inCeremony: Boolean(data.inCeremony),
  };
  refreshPrompt();
});

Events.on("hcrp-houses:ceremonyStart", (payload) => {
  const data = parse(payload);
  if (!data || !data.seat || !data.hat || typeof data.sessionId !== "string") return;
  ceremony = { sessionId: data.sessionId, seat: data.seat, hat: data.hat };
  hidePrompt();

  let seated = false;
  try {
    seated = LocalPlayer.anchor({ x: data.seat.x, y: data.seat.y, z: data.seat.z, yaw: data.seat.yaw, camera: true, seated: true });
  } catch {
    seated = false;
  }
  if (!seated) {
    Game.notify("Não foi possível sentar agora. Tente de novo em pé, parado e fora de combate.");
    Events.emitServer("hcrp-houses:leave", { sessionId: data.sessionId });
    ceremony = null;
    return;
  }
  const clips = Array.isArray(data.sitClips) ? data.sitClips.filter((clip) => typeof clip === "string") : [];
  const sitClip = playSitClip(clips);
  // A ancoragem pode trocar a pose no quadro seguinte: reaplica a de sentar.
  if (sitClip) {
    setTimeout(() => {
      if (ceremony && ceremony.sessionId === data.sessionId) tryNative("manter a pose sentada", () => LocalPlayer.playClip(sitClip, { loop: true }));
    }, 400);
  }
  cameraStage = 0;
  cameraOnHat();
  playSound("start");
  playMusic(MUSIC_HAT_CONVO);

  if (!openView()) {
    Game.notify("Não foi possível abrir a cerimônia.");
    Events.emitServer("hcrp-houses:leave", { sessionId: data.sessionId });
    return;
  }
  toView("hcrp-houses:start", { total: Number(data.total) || 6 });
});

Events.on("hcrp-houses:step", (payload) => {
  const data = parse(payload);
  if (!data || !ceremony || data.sessionId !== ceremony.sessionId) return;
  toView("hcrp-houses:step", data);
});

Events.on("hcrp-houses:result", (payload) => {
  const data = parse(payload);
  if (!data || !ceremony || data.sessionId !== ceremony.sessionId) return;
  if (data.house && typeof data.house.id === "string") ceremony.house = data.house.id;
  toView("hcrp-houses:result", data);
  // O som e a camera vao junto com o anuncio, quando a UI terminar a fala.
  setTimeout(() => {
    if (!ceremony) return;
    pushCamera(true);
  }, 2500);
});

Events.on("hcrp-houses:ceremonyEnd", (payload) => {
  const data = parse(payload) || {};
  standUp();
  destroyView();
  if (typeof data.message === "string" && data.message) Game.notify(data.message);
  refreshPrompt();
});

Events.on("hcrp-houses:notice", (payload) => {
  const data = parse(payload);
  if (data && typeof data.message === "string") Game.notify(data.message);
});

// O jogo soltou o personagem (morte, teleporte, montaria...): a cerimonia acaba.
tryNative("ouvir o fim da ancoragem", () => {
  Events.on("anchorReleased", (reason) => {
    if (!ceremony || reason === "script") return;
    Events.emitServer("hcrp-houses:leave", { sessionId: ceremony.sessionId });
  });
});

// ---------------------------------------------------------------------------
// Modelos de cadeira do proprio jogo, para a cadeira da cerimonia
// ---------------------------------------------------------------------------

/** Prioridade: trono > cadeira > banquinho > banco > assento. */
const CHAIR_PATTERNS = [/throne/i, /chair/i, /stool/i, /bench/i, /seat/i];

/** @param {string} text */
function chairRank(text) {
  for (let i = 0; i < CHAIR_PATTERNS.length; i += 1) {
    if (CHAIR_PATTERNS[i].test(text)) return i;
  }
  return -1;
}

/**
 * Caminho de malha utilizavel pelo WorldObject.create ("/Game/Dir/SM_X.SM_X").
 * Aceita "StaticMesh'/Game/...'" e completa o ".Nome" quando falta.
 * @param {unknown} raw
 */
function cleanMeshPath(raw) {
  if (typeof raw !== "string") return "";
  let path = raw.trim();
  const quoted = /'([^']+)'/.exec(path);
  if (quoted) path = quoted[1];
  if (!/^\/[A-Za-z0-9_]+\/[A-Za-z0-9_\/.\-]+$/.test(path)) return "";
  const last = path.slice(path.lastIndexOf("/") + 1);
  if (!last.includes(".")) path = `${path}.${last}`;
  return path;
}

/**
 * Moveis de sentar perto do jogador, do mais adequado ao menos adequado.
 * Junta os assentos do jogo (LevelObjects.seats) e os objetos do cenario
 * cuja malha tem nome de cadeira (LevelObjects.near).
 * @param {number} limit
 * @returns {Array<{ path: string, name: string, dist: number }>}
 */
function findChairModels(limit) {
  /** @type {Map<string, { path: string, name: string, dist: number, rank: number }>} */
  const found = new Map();
  /** @param {unknown} raw @param {string} text @param {number} dist */
  const add = (raw, text, dist) => {
    const path = cleanMeshPath(raw);
    if (!path) return;
    const rank = chairRank(`${text} ${path}`);
    if (rank < 0) return;
    const distance = Math.round(Number(dist) || 0);
    const previous = found.get(path);
    if (previous && previous.dist <= distance) return;
    const name = path.slice(path.lastIndexOf("/") + 1).split(".")[0];
    found.set(path, { path, name, dist: distance, rank });
  };

  try {
    for (const seat of LevelObjects.seats({ radius: 20000, limit: 200 })) {
      if (!seat.bed && seat.prop) add(seat.prop, String(seat.kind || ""), seat.dist);
    }
  } catch {
    // Sem assentos carregados.
  }
  try {
    for (const object of LevelObjects.near({ radius: 20000, instances: true, limit: 500 })) {
      const dist = Number(object.distance) || 0;
      if (object.mesh) add(object.mesh, String(object.actor || ""), dist);
      for (const group of object.instanced || []) {
        if (group && group.mesh) add(group.mesh, String(group.component || ""), dist);
      }
    }
  } catch {
    // Sem objetos carregados.
  }

  return Array.from(found.values())
    .sort((a, b) => a.rank - b.rank || a.dist - b.dist)
    .slice(0, Math.max(1, limit))
    .map(({ path, name, dist }) => ({ path, name, dist }));
}

// /cadeira procurar: lista os modelos de cadeira por perto para escolher pelo numero.
Events.on("hcrp-houses:scanModels", (payload) => {
  const data = parse(payload);
  if (!data || typeof data.token !== "string") return;
  Events.emitServer("hcrp-houses:scanResult", { token: data.token, models: findChairModels(10) });
});

// ---------------------------------------------------------------------------
// /cadeira definir: mede o chao e procura o modelo da cadeira nativa mais proxima
// ---------------------------------------------------------------------------

Events.on("hcrp-houses:probe", (payload) => {
  const data = parse(payload);
  if (!data || typeof data.token !== "string") return;

  let position = null;
  let rotation = null;
  try {
    position = LocalPlayer.getPosition();
    rotation = LocalPlayer.getRotation();
  } catch {
    position = null;
  }
  if (!position) return;

  // Chao logo abaixo dos pes (a posicao do jogador e o centro da capsula).
  let floorZ = position.z - 90;
  try {
    const hit = World.lineTrace(
      { x: position.x, y: position.y, z: position.z + 20 },
      { x: position.x, y: position.y, z: position.z - 400 },
      { objectTypes: ["worldStatic"] }
    );
    if (hit && hit.impactPoint && Number.isFinite(hit.impactPoint.z)) floorZ = hit.impactPoint.z;
  } catch {
    // Fica a estimativa.
  }

  // Modelo: o movel de sentar mais proximo (cadeira, trono, banquinho ou banco).
  const found = findChairModels(1);
  const model = found.length ? found[0].path : "";

  Events.emitServer("hcrp-houses:probeResult", {
    token: data.token,
    x: position.x,
    y: position.y,
    z: floorZ,
    yaw: rotation ? rotation.yaw : 0,
    model,
  });
});
