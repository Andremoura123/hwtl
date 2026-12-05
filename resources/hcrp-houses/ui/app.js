/**
 * Pagina do Chapeu Seletor.
 * Roda dentro da Web View do ArcaneMP; fala com o client.js por callEvent.
 */

/**
 * @typedef {Object} House
 * @property {string} id
 * @property {string} name
 * @property {string} animal
 * @property {string} element
 * @property {string} traits
 * @property {string} color
 * @property {string} colorSoft
 */

const state = {
  /** @type {House[]} */
  houses: [],
  /** @type {string|null} */
  selected: null,
  locked: false,
};

const cardsEl = /** @type {HTMLElement} */ (document.getElementById("cards"));
const confirmEl = /** @type {HTMLElement} */ (document.getElementById("confirm"));
const confirmTextEl = /** @type {HTMLElement} */ (document.getElementById("confirm-text"));
const hintEl = /** @type {HTMLElement} */ (document.getElementById("hint"));
const errorEl = /** @type {HTMLElement} */ (document.getElementById("error"));
const backButton = /** @type {HTMLButtonElement} */ (document.getElementById("back"));
const sealButton = /** @type {HTMLButtonElement} */ (document.getElementById("seal"));

/**
 * @param {string} message
 */
function showError(message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
}

function clearError() {
  errorEl.textContent = "";
  errorEl.hidden = true;
}

/**
 * @param {House} house
 * @returns {HTMLButtonElement}
 */
function createCard(house) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "card";
  card.setAttribute("role", "listitem");
  card.style.setProperty("--house", house.color);
  card.style.setProperty("--soft", house.colorSoft);
  card.dataset.house = house.id;

  const shield = document.createElement("span");
  shield.className = "shield";
  shield.textContent = house.name.charAt(0).toUpperCase();

  const name = document.createElement("h2");
  name.className = "house-name";
  name.textContent = house.name;

  const traits = document.createElement("p");
  traits.className = "house-traits";
  traits.textContent = house.traits;

  const meta = document.createElement("p");
  meta.className = "house-meta";
  const animal = document.createElement("span");
  animal.textContent = house.animal;
  const element = document.createElement("span");
  element.textContent = house.element;
  meta.append(animal, element);

  card.append(shield, name, traits, meta);
  card.addEventListener("click", () => selectHouse(house.id));
  return card;
}

function renderCards() {
  cardsEl.replaceChildren(...state.houses.map(createCard));
  applySelection();
}

function applySelection() {
  for (const card of Array.from(cardsEl.querySelectorAll(".card"))) {
    const element = /** @type {HTMLElement} */ (card);
    element.classList.toggle("is-selected", element.dataset.house === state.selected);
    /** @type {HTMLButtonElement} */ (element).disabled = state.locked;
  }
}

/**
 * @param {string} houseId
 */
function selectHouse(houseId) {
  if (state.locked) return;
  clearError();

  const house = state.houses.find((item) => item.id === houseId);
  if (!house) return;

  state.selected = houseId;
  applySelection();

  confirmTextEl.textContent = `Voce escolheu ${house.name}. Deseja selar seu destino?`;
  confirmEl.hidden = false;
  hintEl.hidden = true;
  confirmEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function resetSelection() {
  if (state.locked) return;
  state.selected = null;
  applySelection();
  confirmEl.hidden = true;
  hintEl.hidden = false;
  clearError();
}

function sealDestiny() {
  if (state.locked || !state.selected) return;

  state.locked = true;
  clearError();
  applySelection();
  confirmTextEl.textContent = "O Chapeu esta decidindo...";
  sealButton.disabled = true;
  backButton.disabled = true;
  sealButton.textContent = "Selando...";

  callEvent("hcrp-houses:select", JSON.stringify({ house: state.selected }));
}

backButton.addEventListener("click", resetSelection);
sealButton.addEventListener("click", sealDestiny);

window.addEventListener("hcrp-houses:data", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  if (!payload || !Array.isArray(payload.houses)) return;

  state.houses = payload.houses
    .filter(
      (house) =>
        house &&
        typeof house.id === "string" &&
        typeof house.name === "string" &&
        typeof house.color === "string"
    )
    .map((house) => ({
      id: house.id,
      name: house.name,
      animal: typeof house.animal === "string" ? house.animal : "",
      element: typeof house.element === "string" ? house.element : "",
      traits: typeof house.traits === "string" ? house.traits : "",
      color: house.color,
      colorSoft: typeof house.colorSoft === "string" ? house.colorSoft : house.color,
    }));

  renderCards();
});

window.addEventListener("hcrp-houses:reject", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  const message =
    payload && typeof payload.message === "string"
      ? payload.message
      : "Nao foi possivel selar sua casa. Tente novamente.";

  state.locked = false;
  sealButton.disabled = false;
  backButton.disabled = false;
  sealButton.textContent = "Confirmar destino";
  confirmTextEl.textContent = state.selected
    ? "Escolha novamente para tentar."
    : "Escolha uma casa para continuar.";
  applySelection();
  showError(message);
});

callEvent("hcrp-houses:ready", null);
