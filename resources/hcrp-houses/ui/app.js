/**
 * Cerimonia do Chapeu Seletor (Web View).
 * O Chapeu fala letra a letra; ao fim de cada pergunta a fala PARA e as
 * respostas aparecem. So depois da escolha a cerimonia continua.
 * A pagina nao sabe o peso das respostas nem decide nada: ela so mostra o
 * texto do servidor e devolve o indice escolhido.
 */

/**
 * @typedef {{ id: number, text: string }} Option
 * @typedef {{ text: string, voice: string }} Line
 * @typedef {{ step: number, total: number, kind: string, lines: Line[], question: string, options: Option[] }} Step
 * @typedef {{ id: string, name: string, animal: string, element: string, traits: string, color: string, colorSoft: string }} House
 */

/** Brasao original de cada casa (pasta do hcrp-escmenu). */
const HOUSE_CREST_FILES = {
  Gryffindor: "grifinoria",
  Hufflepuff: "lufa-lufa",
  Ravenclaw: "corvinal",
  Slytherin: "sonserina",
};

const TYPE_MS = 32;
/** Linhas sem voz (entre as perguntas): so para ler. */
const FAST_TYPE_MS = 16;
const LINE_PAUSE_MS = 350;
const REVEAL_PAUSE_MS = 700;

const els = {
  progress: /** @type {HTMLOListElement} */ (document.getElementById("progress")),
  dialogue: /** @type {HTMLElement} */ (document.getElementById("dialogue")),
  speech: /** @type {HTMLElement} */ (document.getElementById("speech")),
  options: /** @type {HTMLOListElement} */ (document.getElementById("options")),
  hint: /** @type {HTMLElement} */ (document.getElementById("hint")),
  leave: /** @type {HTMLButtonElement} */ (document.getElementById("leave")),
  reveal: /** @type {HTMLElement} */ (document.getElementById("reveal")),
  sparks: /** @type {HTMLElement} */ (document.getElementById("sparks")),
  revealCrest: /** @type {HTMLElement} */ (document.getElementById("revealCrest")),
  revealName: /** @type {HTMLElement} */ (document.getElementById("revealName")),
  revealTraits: /** @type {HTMLElement} */ (document.getElementById("revealTraits")),
  revealMeta: /** @type {HTMLElement} */ (document.getElementById("revealMeta")),
  continue: /** @type {HTMLButtonElement} */ (document.getElementById("continue")),
};

const state = {
  total: 6,
  /** Fala em andamento: cada nova fala cancela a anterior. */
  speechToken: 0,
  /** Pergunta esperando resposta (null enquanto o Chapeu fala). @type {Step|null} */
  awaiting: null,
  answered: false,
  finished: false,
  /** Atalho para pular a digitacao da linha atual. @type {(() => void)|null} */
  skip: null,
  /** Cada abrir/fechar do balao de respostas invalida o fechamento anterior. */
  balloonToken: 0,
};

/** Tempo do balao de respostas recolher (igual a transicao do CSS). */
const BALLOON_CLOSE_MS = 380;

/** @param {number} ms */
function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Voz do Chapeu: cada fala tem o seu arquivo em voice/<id>.<extensao>
// (roteiro em docs/roteiro-voz-chapeu.md). Sem o arquivo, fica so o texto.
// ---------------------------------------------------------------------------

/** Uma fala nunca segura a cerimonia por mais que isso. */
const VOICE_MAX_MS = 25000;

/** Formato dos audios (voice/config.js): mp3 por padrao. */
const VOICE_EXT = (() => {
  const raw = /** @type {any} */ (window).HAT_VOICE;
  const ext = raw && typeof raw.extensao === "string" ? raw.extensao.toLowerCase().replace(/^\./, "") : "mp3";
  return /^(mp3|ogg|wav|m4a)$/.test(ext) ? ext : "mp3";
})();
const VOICE_VOLUME = (() => {
  const raw = /** @type {any} */ (window).HAT_VOICE;
  const volume = raw ? Number(raw.volume) : NaN;
  return Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 1;
})();

/** @param {unknown} id */
function voiceId(id) {
  return typeof id === "string" && /^[a-z0-9-]{1,60}$/.test(id) ? id : "";
}

/** @type {HTMLAudioElement|null} */
let currentVoice = null;

function stopVoice() {
  if (!currentVoice) return;
  try {
    currentVoice.pause();
  } catch {
    // Ja parou.
  }
  currentVoice = null;
}

/**
 * Toca a voz de uma fala e resolve quando ela acaba.
 * Sem o arquivo (ou se falhar), resolve na hora: a cerimonia segue so com texto.
 * @param {string} id nome do arquivo, sem extensao (ex.: "intro-1")
 * @returns {Promise<void>}
 */
function playVoice(id) {
  const name = voiceId(id);
  if (!name) return Promise.resolve();
  const file = `${name}.${VOICE_EXT}`;
  stopVoice();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(cap);
      if (currentVoice === audio) currentVoice = null;
      resolve();
    };
    const audio = new Audio(`voice/${file}`);
    audio.volume = VOICE_VOLUME;
    audio.addEventListener("ended", finish);
    audio.addEventListener("error", finish);
    audio.addEventListener("pause", finish);
    const cap = setTimeout(finish, VOICE_MAX_MS);
    currentVoice = audio;
    const playing = audio.play();
    if (playing && typeof playing.catch === "function") playing.catch(finish);
  });
}

/** @param {unknown} payload @returns {any} */
function readDetail(payload) {
  const detail = /** @type {CustomEvent} */ (payload).detail;
  if (typeof detail === "string") {
    try {
      return JSON.parse(detail);
    } catch {
      return null;
    }
  }
  return detail && typeof detail === "object" ? detail : null;
}

/** @param {string} name @param {unknown} [data] */
function send(name, data) {
  callEvent(name, data === undefined ? null : JSON.stringify(data));
}

function renderProgress(current) {
  const dots = [];
  for (let i = 0; i < state.total; i += 1) {
    const cls = i < current ? "is-done" : i === current ? "is-current" : "";
    dots.push(`<li class="${cls}"></li>`);
  }
  els.progress.innerHTML = dots.join("");
}

/**
 * Digita uma linha. Clicar na legenda (ou Espaco) completa a linha na hora.
 * @param {string} text
 * @param {number} token
 * @param {boolean} [fast] linha sem voz: digita mais rapido e quase sem pausas
 * @returns {Promise<boolean>} false se outra fala comecou no meio
 */
async function typeLine(text, token, fast = false) {
  els.speech.textContent = "";
  els.speech.classList.remove("is-question");
  els.speech.classList.add("is-typing");
  let skipped = false;
  state.skip = () => {
    skipped = true;
  };
  const charMs = fast ? FAST_TYPE_MS : TYPE_MS;
  const stopMul = fast ? 3 : 8;
  const commaMul = fast ? 2 : 4;
  for (let i = 1; i <= text.length; i += 1) {
    if (token !== state.speechToken) return false;
    if (skipped) break;
    els.speech.textContent = text.slice(0, i);
    const char = text.charAt(i - 1);
    await wait(/[.!?]/.test(char) ? charMs * stopMul : /[,;:]/.test(char) ? charMs * commaMul : charMs);
  }
  if (token !== state.speechToken) return false;
  els.speech.textContent = text;
  els.speech.classList.remove("is-typing");
  state.skip = null;
  return true;
}

/**
 * Uma fala: o texto digita enquanto a voz toca, e so segue quando os dois acabam.
 * @param {string} text
 * @param {number} token
 * @param {string} voice arquivo de voz da fala ("" sem voz)
 */
async function sayLine(text, token, voice) {
  // Toda fala do Chapeu toca a voz; o texto acompanha e so segue quando ela acaba.
  const voiced = Boolean(voice);
  const playing = voiced ? playVoice(voice) : Promise.resolve();
  // Fala sem arquivo de voz: o texto corre mais rapido, so precisa ser lido.
  if (!(await typeLine(text, token, !voiced))) return false;
  await playing;
  return token === state.speechToken;
}

/**
 * Fala varias linhas, uma de cada vez.
 * @param {Line[]} lines
 * @param {number} token
 */
async function speak(lines, token) {
  for (const line of lines) {
    if (!line.text) continue;
    if (!(await sayLine(line.text, token, line.voice))) return false;
    await wait(LINE_PAUSE_MS);
    if (token !== state.speechToken) return false;
  }
  return true;
}

/**
 * Aceita a fala como texto simples ou { text, voice }.
 * @param {unknown} raw
 * @returns {Line[]}
 */
function readLines(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === "string") return { text: item, voice: "" };
      if (item && typeof item === "object" && typeof item.text === "string") return { text: item.text, voice: voiceId(item.voice) };
      return null;
    })
    .filter(/** @returns {line is Line} */ (line) => line !== null);
}

function hideOptions() {
  // O balao recolhe suave; as respostas so somem depois da animacao.
  els.dialogue.classList.remove("has-options");
  els.hint.hidden = true;
  const token = ++state.balloonToken;
  setTimeout(() => {
    if (token !== state.balloonToken) return;
    els.options.hidden = true;
    els.options.replaceChildren();
  }, BALLOON_CLOSE_MS);
}

/** @param {Step} step */
function showOptions(step) {
  els.options.replaceChildren(
    ...step.options.map((option, index) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "option";
      button.dataset.option = String(option.id);
      const key = document.createElement("span");
      key.className = "option-key";
      key.textContent = String(index + 1);
      const text = document.createElement("span");
      text.className = "option-text";
      text.textContent = option.text;
      button.append(key, text);
      button.addEventListener("click", () => answer(option.id, button));
      item.append(button);
      return item;
    })
  );
  state.balloonToken += 1;
  els.options.hidden = false;
  els.hint.hidden = false;
  requestAnimationFrame(() => {
    els.dialogue.classList.add("has-options");
    els.options.classList.add("is-visible");
  });
}

/**
 * @param {number} optionId
 * @param {HTMLButtonElement} [button]
 */
function answer(optionId, button) {
  const step = state.awaiting;
  if (!step || state.answered) return;
  // Uma resposta por pergunta: trava ate o servidor mandar a proxima.
  state.answered = true;
  state.awaiting = null;
  for (const node of Array.from(els.options.querySelectorAll(".option"))) {
    const element = /** @type {HTMLButtonElement} */ (node);
    element.disabled = true;
    element.classList.toggle("is-chosen", element === button || element.dataset.option === String(optionId));
  }
  els.hint.hidden = true;
  send("hcrp-houses:answer", { step: step.step, option: optionId });
}

/** @param {Step} step */
async function runStep(step) {
  state.speechToken += 1;
  stopVoice();
  const token = state.speechToken;
  state.awaiting = null;
  state.answered = false;
  els.options.classList.remove("is-visible");
  hideOptions();
  els.dialogue.hidden = false;
  renderProgress(Math.min(step.step, state.total));

  // O Chapeu fala (abertura ou reacao a resposta anterior)...
  if (!(await speak(step.lines, token))) return;
  // ...e a pergunta aparece na hora, so em texto, com as respostas.
  els.speech.classList.remove("is-typing");
  els.speech.classList.add("is-question");
  els.speech.textContent = step.question;
  send("hcrp-houses:spoke");
  state.awaiting = step;
  showOptions(step);
}

/**
 * Brasao original da casa; sem a imagem, fica a inicial.
 * @param {House} house
 */
function showCrest(house) {
  const letter = document.createElement("span");
  letter.className = "reveal-letter";
  letter.textContent = house.name.charAt(0);
  const file = HOUSE_CREST_FILES[/** @type {keyof typeof HOUSE_CREST_FILES} */ (house.id)];
  if (!file) {
    els.revealCrest.replaceChildren(letter);
    return;
  }
  const img = document.createElement("img");
  img.alt = "";
  img.src = `fw://resources/hcrp-escmenu/ui/icons/houses/${file}.png`;
  img.onerror = () => els.revealCrest.replaceChildren(letter);
  els.revealCrest.replaceChildren(img);
}

function burstSparks() {
  const sparks = [];
  for (let i = 0; i < 46; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const distance = 160 + Math.random() * 320;
    const span = document.createElement("span");
    span.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    span.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
    span.style.setProperty("--delay", `${Math.random() * 0.5}s`);
    span.style.setProperty("--size", `${3 + Math.random() * 5}px`);
    sparks.push(span);
  }
  els.sparks.replaceChildren(...sparks);
}

/**
 * @param {{ lines: Line[], house: House, houseVoice: string }} data
 */
async function runResult(data) {
  state.speechToken += 1;
  stopVoice();
  const token = state.speechToken;
  state.awaiting = null;
  state.finished = true;
  hideOptions();
  els.leave.hidden = true;
  els.dialogue.hidden = false;
  renderProgress(state.total);

  // O Chapeu pensa em voz alta e da o veredito.
  if (!(await speak(data.lines, token))) return;
  const house = data.house;
  await wait(REVEAL_PAUSE_MS);
  if (token !== state.speechToken) return;

  // Anuncio: o nome da casa em voz alta e o brasao.
  els.speech.classList.add("is-shout");
  const shout = playVoice(data.houseVoice);
  await typeLine(`${house.name.toUpperCase()}!`, token);
  await shout;
  document.body.style.setProperty("--house", house.color);
  document.body.style.setProperty("--house-soft", house.colorSoft || house.color);
  showCrest(house);
  els.revealName.textContent = house.name;
  els.revealTraits.textContent = house.traits || "";
  els.revealMeta.innerHTML = [house.animal, house.element]
    .filter(Boolean)
    .map((text) => `<span>${String(text).replace(/[<>&]/g, "")}</span>`)
    .join("");
  burstSparks();
  els.reveal.hidden = false;
  requestAnimationFrame(() => els.reveal.classList.add("is-visible"));
  send("hcrp-houses:reveal");
  setTimeout(() => {
    els.dialogue.hidden = true;
  }, 900);

  await wait(3500);
  els.continue.hidden = false;
  // Se ninguem clicar, a cerimonia termina sozinha.
  setTimeout(finish, 9000);
}

let finishedSent = false;
function finish() {
  if (finishedSent) return;
  finishedSent = true;
  stopVoice();
  send("hcrp-houses:finish");
}

els.leave.addEventListener("click", () => {
  if (state.finished) return;
  send("hcrp-houses:leave");
});

els.continue.addEventListener("click", finish);

els.dialogue.addEventListener("click", (event) => {
  if (/** @type {HTMLElement} */ (event.target).closest(".option")) return;
  // Primeiro clique completa o texto; o segundo corta a fala.
  if (state.skip) state.skip();
  else stopVoice();
});

window.addEventListener("keydown", (event) => {
  // ESC: antes do resultado, levanta da cadeira (como o botao); depois, encerra a apresentacao.
  if (event.key === "Escape") {
    event.preventDefault();
    if (!state.finished) send("hcrp-houses:leave");
    else finish();
    return;
  }
  if (event.key === " ") {
    event.preventDefault();
    if (state.skip) state.skip();
    else stopVoice();
    return;
  }
  if (state.awaiting && /^[1-9]$/.test(event.key)) {
    const index = Number(event.key) - 1;
    const option = state.awaiting.options[index];
    const button = /** @type {HTMLButtonElement|undefined} */ (els.options.querySelectorAll(".option")[index]);
    if (option) answer(option.id, button);
  }
});

window.addEventListener("hcrp-houses:start", (event) => {
  const data = readDetail(event) || {};
  state.total = Math.max(1, Math.trunc(Number(data.total)) || 6);
  state.finished = false;
  els.leave.hidden = false;
  renderProgress(0);
});

window.addEventListener("hcrp-houses:step", (event) => {
  const data = readDetail(event);
  if (!data || !Array.isArray(data.options) || typeof data.question !== "string") return;
  runStep({
    step: Math.trunc(Number(data.step)) || 0,
    total: Number(data.total) || state.total,
    kind: String(data.kind || "question"),
    lines: readLines(data.lines),
    question: data.question,
    options: data.options
      .filter((option) => option && typeof option.text === "string")
      .map((option) => ({ id: Math.trunc(Number(option.id)), text: option.text })),
  });
});

window.addEventListener("hcrp-houses:result", (event) => {
  const data = readDetail(event);
  if (!data || !data.house || typeof data.house.id !== "string") return;
  runResult({ lines: readLines(data.lines), house: data.house, houseVoice: voiceId(data.houseVoice) });
});

callEvent("hcrp-houses:ready", null);
