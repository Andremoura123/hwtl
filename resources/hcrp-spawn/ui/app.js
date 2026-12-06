/**
 * hcrp-spawn (UI)
 * ------------------------------------------------------------------
 * Renderiza a tela de seleção de spawn e envia a escolha para o servidor.
 */

const el = {
  overlay: /** @type {HTMLElement} */ (document.getElementById("spawnOverlay")),
  options: /** @type {HTMLElement} */ (document.getElementById("spawnOptions")),
};

let currentSpawnData = null;
let selectionLocked = false;

/**
 * @param {string} raw
 * @returns {any}
 */
function parseDetail(raw) {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw && typeof raw === "object" ? raw : null;
}

/**
 * @param {string} type
 * @returns {string}
 */
function getIconSvg(type) {
  const icons = {
    castle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10"/><path d="M6 10V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5"/><path d="M6 14h12v8H6z"/></svg>',
    village: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
    train: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M4 10h16"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
    last: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
  };
  return icons[type] || icons.castle;
}

/**
 * Determina o tipo de ícone baseado no ID do local
 * @param {string} id
 * @returns {string}
 */
function getIconType(id) {
  if (id === "last") return "last";
  if (id.includes("hogwarts") || id.includes("castle")) return "castle";
  if (id.includes("hogsmeade") || id.includes("village")) return "village";
  if (id.includes("expresso") || id.includes("train")) return "train";
  return "castle";
}

/**
 * @param {Object} location
 * @param {number} index
 * @returns {HTMLButtonElement}
 */
function createOptionElement(location, index) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "spawn-option" + (location.id === "last" ? " is-last" : "");
  btn.dataset.locationId = location.id;
  btn.setAttribute("aria-label", `Spawn em ${location.label}`);

  const iconType = getIconType(location.id);
  btn.innerHTML = `
    <div class="spawn-option-icon" aria-hidden="true">${getIconSvg(iconType)}</div>
    <div class="spawn-option-label">${escapeHtml(location.label)}</div>
    <div class="spawn-option-desc">${getDescription(location.id)}</div>
    <div class="spawn-option-coords">X: ${location.x}  Y: ${location.y}  Z: ${location.z}</div>
  `;

  btn.addEventListener("click", () => selectLocation(location.id));
  btn.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectLocation(location.id);
    }
  });

  return btn;
}

/**
 * @param {string} id
 * @returns {string}
 */
function getDescription(id) {
  const descriptions = {
    hogwarts: "O majestoso castelo da Escola de Magia e Bruxaria",
    hogsmeade: "A única vila totalmente bruxa da Grã-Bretanha",
    expresso: "A estação do Expresso de Hogwarts em King's Cross",
    last: "Retorne exatamente onde você estava ao sair",
  };
  return descriptions[id] || "Local de spawn disponível";
}

/**
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/**
 * @param {string} locationId
 */
function selectLocation(locationId) {
  // Evita clique duplo: a escolha só pode ser enviada uma vez.
  if (selectionLocked) return;
  selectionLocked = true;
  el.options.querySelectorAll("button").forEach((b) => {
    /** @type {HTMLButtonElement} */ (b).disabled = true;
  });

  // Usar callEvent - esse é o método padrão do framework fw/ArcaneMP
  // para comunicação entre a Web View e o cliente.
  // Outros resources (hcrp-houses, hcrp-escmenu, etc) utilizam o mesmo padrão.
  if (typeof callEvent === "function") {
    callEvent("hcrp-spawn:select", JSON.stringify({ locationId }));
    return;
  }
  
  // Fallback: dispatchar evento CustomEvent no window.
  // Isso serve como alternativa se callEvent não estiver disponível no contexto atual.
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    try {
      window.dispatchEvent(new CustomEvent("hcrp-spawn:select", {
        detail: { locationId },
        bubbles: true,
        cancelable: true
      }));
    } catch (e) {
      console.warn("[hcrp-spawn] Falha ao dispatchar evento customizado:", e);
    }
  }
}

/**
 * @param {Object} data
 */
function showSpawnSelector(data) {
  currentSpawnData = data;
  selectionLocked = false;
  document.body.classList.remove("is-leaving");
  el.options.innerHTML = "";

  const locations = [];

  // Adiciona última posição primeiro se existir
  if (data.lastPosition) {
    locations.push(data.lastPosition);
  }

  // Adiciona locais configurados
  if (Array.isArray(data.locations)) {
    locations.push(...data.locations);
  }

  locations.forEach((loc, index) => {
    const btn = createOptionElement(loc, index);
    el.options.appendChild(btn);
  });

  // Mostra o overlay com animação
  requestAnimationFrame(() => {
    el.overlay.classList.add("is-visible");
  });
}

// Escuta eventos da web view
window.addEventListener("hcrp-spawn:show", (event) => {
  const data = parseDetail(/** @type {CustomEvent} */ (event).detail);
  if (data) showSpawnSelector(data);
});

// Local escolhido: a tela escurece ate o preto (o cliente fecha a view depois).
window.addEventListener("hcrp-spawn:leave", () => {
  document.body.classList.add("is-leaving");
});

// Notifica que a UI está pronta
if (typeof callEvent === "function") {
  callEvent("hcrp-spawn:ready", null);
}