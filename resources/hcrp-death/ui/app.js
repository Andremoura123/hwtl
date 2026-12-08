/**
 * hcrp-death (UI)
 * ------------------------------------------------------------------
 * So desenha o estado que o servidor manda e pede acoes. Quem decide se
 * pode desistir, pagar ou chamar o medbruxo e sempre o servidor.
 */

const RING_LENGTH = 2 * Math.PI * 52;

const el = {
  timer: /** @type {HTMLElement} */ (document.querySelector(".timer")),
  ringFill: /** @type {SVGCircleElement} */ (/** @type {unknown} */ (document.getElementById("ringFill"))),
  timerValue: /** @type {HTMLElement} */ (document.getElementById("timerValue")),
  timerLabel: /** @type {HTMLElement} */ (document.getElementById("timerLabel")),
  status: /** @type {HTMLElement} */ (document.getElementById("status")),
  btnMedic: /** @type {HTMLButtonElement} */ (document.getElementById("btnMedic")),
  medicTitle: /** @type {HTMLElement} */ (document.getElementById("medicTitle")),
  medicSub: /** @type {HTMLElement} */ (document.getElementById("medicSub")),
  btnPay: /** @type {HTMLButtonElement} */ (document.getElementById("btnPay")),
  payTitle: /** @type {HTMLElement} */ (document.getElementById("payTitle")),
  paySub: /** @type {HTMLElement} */ (document.getElementById("paySub")),
  btnGiveUp: /** @type {HTMLButtonElement} */ (document.getElementById("btnGiveUp")),
  giveUpSub: /** @type {HTMLElement} */ (document.getElementById("giveUpSub")),
  confirm: /** @type {HTMLElement} */ (document.getElementById("confirm")),
  confirmText: /** @type {HTMLElement} */ (document.getElementById("confirmText")),
  confirmCancel: /** @type {HTMLButtonElement} */ (document.getElementById("confirmCancel")),
  confirmOk: /** @type {HTMLButtonElement} */ (document.getElementById("confirmOk")),
};

/** @type {any} */
let state = null;
/** Momentos locais (performance.now) calculados a partir dos tempos restantes do servidor. */
let giveUpDeadline = 0;
let medicDeadline = 0;
/** Bloqueia cliques repetidos enquanto o servidor responde. */
let waitingUntil = 0;

/** @param {string} name @param {unknown} [payload] */
function send(name, payload) {
  if (typeof callEvent !== "function") return;
  callEvent(name, payload === undefined ? null : JSON.stringify(payload));
}

/** @param {number} ms */
function formatClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** @param {number} value */
function formatNumber(value) {
  try {
    return new Intl.NumberFormat("pt-BR").format(value);
  } catch {
    return String(value);
  }
}

/** @param {string} text @param {"error"|"ok"|""} [tone] */
function setStatus(text, tone = "") {
  el.status.textContent = text || "";
  el.status.classList.toggle("is-error", tone === "error");
  el.status.classList.toggle("is-ok", tone === "ok");
}

function busy() {
  return Boolean(state && state.busy) || performance.now() < waitingUntil;
}

function render() {
  if (!state) return;
  const now = performance.now();
  const giveUpLeft = Math.max(0, giveUpDeadline - now);
  const total = Math.max(1, Number(state.giveUpTotalMs) || 180000);
  const ready = giveUpLeft <= 0;

  // Cronometro
  el.timerValue.textContent = ready ? "0:00" : formatClock(giveUpLeft);
  el.timerLabel.textContent = ready ? "você já pode desistir" : "para poder desistir";
  el.timer.classList.toggle("is-ready", ready);
  el.ringFill.style.strokeDashoffset = String(RING_LENGTH * (1 - giveUpLeft / total));

  // Medbruxo
  const medics = Math.max(0, Math.trunc(Number(state.medicsOnline) || 0));
  const medicLeft = Math.max(0, medicDeadline - now);
  el.btnMedic.disabled = busy() || medicLeft > 0;
  if (medicLeft > 0) {
    el.medicTitle.textContent = "Medbruxo chamado";
    el.medicSub.textContent = `Chamar de novo em ${formatClock(medicLeft)}`;
  } else {
    el.medicTitle.textContent = state.medicCalled ? "Chamar de novo" : "Chamar medbruxo";
    el.medicSub.textContent =
      medics > 0 ? `${medics} medbruxo(s) de plantão agora` : "Nenhum medbruxo de plantão no momento";
  }

  // Reviver pago: so sem medbruxo online (o servidor confere de novo)
  const cost = Math.max(0, Math.trunc(Number(state.cost) || 0));
  el.btnPay.hidden = !state.canPay;
  el.btnPay.disabled = busy() || !state.canAfford;
  el.payTitle.textContent = `Recuperar-se aqui · ${formatNumber(cost)} galeões`;
  el.paySub.textContent = state.canAfford
    ? `Nenhum medbruxo online · seu saldo: ${formatNumber(Math.trunc(Number(state.galleons) || 0))} galeões`
    : `Saldo insuficiente: você tem ${formatNumber(Math.trunc(Number(state.galleons) || 0))} galeões`;

  // Desistir
  el.btnGiveUp.disabled = busy() || !ready;
  el.giveUpSub.textContent = ready
    ? "Seus itens ficam num baú no chão; escolha onde despertar"
    : `Disponível em ${formatClock(giveUpLeft)}`;
  if (!ready && !el.confirm.hidden) el.confirm.hidden = true;
}

/** @param {any} data */
function applyState(data) {
  if (!data || typeof data !== "object") return;
  state = data;
  const now = performance.now();
  giveUpDeadline = now + Math.max(0, Number(data.giveUpInMs) || 0);
  medicDeadline = now + Math.max(0, Number(data.medicCooldownMs) || 0);
  waitingUntil = 0;
  const minutes = Math.max(1, Math.trunc(Number(data.bagMinutes) || 10));
  el.confirmText.textContent =
    `Todos os seus itens ficarão num baú no chão, onde você caiu, por ${minutes} minutos, e qualquer bruxo poderá pegá-los. ` +
    "Seus galeões ficam com você.";
  if (typeof data.message === "string" && data.message) setStatus(data.message, data.error ? "error" : "ok");
  render();
}

/** @param {string} eventName */
function act(eventName) {
  if (busy()) return;
  waitingUntil = performance.now() + 1500;
  send(eventName);
  render();
}

el.btnMedic.addEventListener("click", () => act("hcrp-death:callMedic"));
el.btnPay.addEventListener("click", () => act("hcrp-death:payRevive"));
el.btnGiveUp.addEventListener("click", () => {
  if (el.btnGiveUp.disabled) return;
  el.confirm.hidden = false;
  el.confirmCancel.focus();
});
el.confirmCancel.addEventListener("click", () => {
  el.confirm.hidden = true;
});
el.confirmOk.addEventListener("click", () => {
  el.confirm.hidden = true;
  act("hcrp-death:giveUp");
});

// Nenhuma tecla sai daqui para o jogo (ESC so fecha a confirmacao).
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !el.confirm.hidden) el.confirm.hidden = true;
  event.stopPropagation();
});
window.addEventListener("contextmenu", (event) => event.preventDefault());

window.addEventListener("hcrp-death:state", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  let data = payload;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      data = null;
    }
  }
  applyState(data);
});

setInterval(render, 250);

send("hcrp-death:ready");
