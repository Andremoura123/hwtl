/**
 * hcrp-escmenu - janela "Aviso de Hogwarts" (sem foco; o jogador continua jogando).
 * O client manda cada aviso por "hcrp-escmenu:notice" e fecha a janela sozinho.
 */

const host = /** @type {HTMLElement} */ (document.getElementById("host"));

/**
 * @param {unknown} value
 * @returns {string}
 */
function escNotice(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const NOTICE_SEAL =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4l3 .5V9.5z" fill="currentColor"/><path d="M7 9.3 18 5v14L7 14.7z" fill="currentColor"/><path d="M8 15.2 9.6 20h2.6L11 15.8z" fill="currentColor"/></svg>';

/** @type {AudioContext|null} */
let chimeContext = null;

/**
 * Sininho suave (duas notas), usado quando o jogo nao tem um som de notificacao disponivel.
 */
function playChime() {
  try {
    const Ctx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
    if (!Ctx) return;
    if (!chimeContext) chimeContext = new Ctx();
    const ctx = chimeContext;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const start = ctx.currentTime + 0.02;
    [
      { freq: 1318.5, at: 0 },
      { freq: 1760, at: 0.12 },
    ].forEach((note) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = note.freq;
      const t = start + note.at;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1);
    });
  } catch {
    // Sem audio na Web View: o aviso aparece em silencio.
  }
}

window.addEventListener("hcrp-escmenu:notice", (event) => {
  const data = /** @type {CustomEvent} */ (event).detail || {};
  host.classList.remove("is-visible");
  host.innerHTML = `
    <article class="hw-notice">
      <p class="hw-notice-eyebrow">${NOTICE_SEAL}Aviso de Hogwarts</p>
      <p class="hw-notice-from">Prof. ${escNotice(data.professor || "")}</p>
      <h2 class="hw-notice-title">${escNotice(data.title || "")}</h2>
      <p class="hw-notice-message">${escNotice(data.message || "")}</p>
    </article>`;
  // Recomeca a animacao de entrada mesmo quando um aviso segue o outro.
  void host.offsetWidth;
  requestAnimationFrame(() => host.classList.add("is-visible"));
  if (data.chime) playChime();
});

callEvent("hcrp-escmenu:noticeReady", null);
