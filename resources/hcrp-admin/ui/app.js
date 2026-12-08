/**
 * ACCIO Admin - interface do painel administrativo (Web View).
 *
 * Fala com o servidor so por "hcrp-admin:action" (mesmas acoes de antes).
 * Os icones e o logo vem de outros resources (hcrp-escmenu e hcrp-hud).
 */

// No jogo os arquivos ficam em fw://resources/...; no preview local (http) os
// resources sao servidos a partir da pasta resources/.
const ASSET_ROOT = /^https?:$/.test(location.protocol) ? "../.." : "fw://resources";

/** @param {string} path */
function asset(path) {
  return `${ASSET_ROOT}/${path}`;
}

/** @type {(name: string, data: unknown) => void} */
const emitToClient =
  // @ts-ignore - callEvent existe so dentro da Web View do ArcaneMP.
  typeof callEvent === "function" ? callEvent : (name, data) => console.info("[preview] callEvent", name, data);

/** @type {any} */
const uiState = {
  snapshot: null,
  selectedTargetId: null,
  activeTab: "players",
  itemSource: "native",
  catalogItems: [],
  catalogTotal: 0,
  catalogLoaded: false,
  pendingSpellKey: /** @type {string|null} */ (null),
};

const PAGES = {
  players: { title: "Jogadores", sub: "Quem está no castelo agora. Escolha um nome para ver as ações." },
  items: { title: "Itens", sub: "Dar ou retirar itens da bolsa do jogador escolhido." },
  spells: { title: "Magias", sub: "Liberar feitiços, montar as teclas e cuidar da varinha." },
  teleport: { title: "Teleporte", sub: "Ir até alguém, trazer, usar coordenadas e locais salvos." },
  world: { title: "Mundo", sub: "Horário, clima, Taça das Casas e anúncios." },
  creatures: { title: "Criaturas", sub: "Feras mágicas e NPCs no mundo." },
};

/** Rotulos das 4 teclas do diamante (teclas 1-4 no jogo). */
const SPELL_KEY_LABELS = ["1 · cima", "2 · direita", "3 · baixo", "4 · esquerda"];

const HOUSES = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];

const HOUSE_PT = {
  Gryffindor: "Grifinória",
  Hufflepuff: "Lufa-Lufa",
  Ravenclaw: "Corvinal",
  Slytherin: "Sonserina",
  Unaffiliated: "Sem casa",
};

const HOUSE_CREST = {
  Gryffindor: "grifinoria",
  Hufflepuff: "lufa-lufa",
  Ravenclaw: "corvinal",
  Slytherin: "sonserina",
};

/** Arte por tipo de item quando o icone do jogo nao existe. */
const KIND_ART = {
  item: "potion",
  gear: "tool",
  tool: "tool",
  mount: "broom",
};

/** @param {string} id */
const $ = (id) => /** @type {any} */ (document.getElementById(id));

const el = {
  pageTitle: $("pageTitle"),
  pageSub: $("pageSub"),
  targetChip: $("targetChip"),
  targetSelect: $("targetSelect"),
  onlineCount: $("onlineCount"),
  toast: $("toast"),
  // Jogadores
  playerCount: $("playerCount"),
  playerSearch: $("playerSearch"),
  playersList: $("playersList"),
  targetCrest: $("targetCrest"),
  targetName: $("targetName"),
  targetLine: $("targetLine"),
  targetHealthMeta: $("targetHealthMeta"),
  targetGalleonsMeta: $("targetGalleonsMeta"),
  targetPosMeta: $("targetPosMeta"),
  sendWarpSelect: $("sendWarpSelect"),
  invulnOnBtn: $("invulnOnBtn"),
  invulnOffBtn: $("invulnOffBtn"),
  moneyBalance: $("moneyBalance"),
  moneyAmount: $("moneyAmount"),
  broomTierSelect: $("broomTierSelect"),
  broomSpeedInput: $("broomSpeedInput"),
  gearZeroBtn: $("gearZeroBtn"),
  gearFullBtn: $("gearFullBtn"),
  traitsOnBtn: $("traitsOnBtn"),
  traitsOffBtn: $("traitsOffBtn"),
  resetHouseBtn: $("resetHouseBtn"),
  // Itens
  catalogQuery: $("catalogQuery"),
  catalogKind: $("catalogKind"),
  nativeCountInput: $("nativeCountInput"),
  nativeIdentifiedCheck: $("nativeIdentifiedCheck"),
  nativeEquippedCheck: $("nativeEquippedCheck"),
  manualNativeId: $("manualNativeId"),
  catalogMeta: $("catalogMeta"),
  nativeCatalogList: $("nativeCatalogList"),
  nativeCatalogPane: $("nativeCatalogPane"),
  rpCatalogPane: $("rpCatalogPane"),
  rpCatalogList: $("rpCatalogList"),
  rpCountInput: $("rpCountInput"),
  bagOwnerName: $("bagOwnerName"),
  targetRpItemsList: $("targetRpItemsList"),
  targetNativeItemsList: $("targetNativeItemsList"),
  // Magias e varinha
  spellFilterInput: $("spellFilterInput"),
  spellCatalogList: $("spellCatalogList"),
  spellLoadoutSelect: $("spellLoadoutSelect"),
  spellSlotSelect: $("spellSlotSelect"),
  bonusLoadoutsSelect: $("bonusLoadoutsSelect"),
  liveLoadoutsBox: $("liveLoadoutsBox"),
  customSpellInput: $("customSpellInput"),
  currentWandBadge: $("currentWandBadge"),
  wandSearchInput: $("wandSearchInput"),
  wandStylesList: $("wandStylesList"),
  wandColorPicker: $("wandColorPicker"),
  // Teleporte
  tpX: $("tpX"),
  tpY: $("tpY"),
  tpZ: $("tpZ"),
  tpYaw: $("tpYaw"),
  newWarpName: $("newWarpName"),
  warpsList: $("warpsList"),
  // Mundo
  worldHour: $("worldHour"),
  worldMinute: $("worldMinute"),
  worldWeatherSelect: $("worldWeatherSelect"),
  housePointsGrid: $("housePointsGrid"),
  announceText: $("announceText"),
  // Criaturas
  beastSpeciesSelect: $("beastSpeciesSelect"),
  beastColorSelect: $("beastColorSelect"),
  beastNameInput: $("beastNameInput"),
  beastScaleInput: $("beastScaleInput"),
  beastCapturableCheck: $("beastCapturableCheck"),
  npcPresetSelect: $("npcPresetSelect"),
  npcCustomIdInput: $("npcCustomIdInput"),
  npcDispositionSelect: $("npcDispositionSelect"),
  npcScaleInput: $("npcScaleInput"),
  npcHealthInput: $("npcHealthInput"),
  npcFollowCheck: $("npcFollowCheck"),
  beastCount: $("beastCount"),
  npcCount: $("npcCount"),
  activeBeastsList: $("activeBeastsList"),
  activeNpcsList: $("activeNpcsList"),
};

// ---------------------------------------------------------------------------
// Utilitarios
// ---------------------------------------------------------------------------

/** @param {Record<string, unknown>} payload */
function sendAction(payload) {
  emitToClient("hcrp-admin:action", JSON.stringify(payload));
}

/** @returns {number|null} */
function currentTargetId() {
  return uiState.selectedTargetId ?? uiState.snapshot?.target?.id ?? uiState.snapshot?.adminId ?? null;
}

/** @param {number} id */
function selectTarget(id) {
  uiState.selectedTargetId = id;
  sendAction({ action: "getSnapshot", targetId: id });
}

/**
 * @param {string} text
 * @param {"info"|"ok"|"err"} [kind]
 */
function setToast(text, kind = "info") {
  el.toast.textContent = text;
  el.toast.classList.toggle("is-ok", kind === "ok");
  el.toast.classList.toggle("is-err", kind === "err");
}

/** @param {string} house */
function houseName(house) {
  return HOUSE_PT[house] || house || "Sem casa";
}

/** @param {string} areaId */
function areaName(areaId) {
  if (!areaId || areaId === "Overland") return "Mundo aberto";
  return areaId;
}

/** @param {number} n */
function fmt(n) {
  return Math.round(Number(n) || 0).toLocaleString("pt-BR");
}

/** @param {string} hex */
function hexToRgb01(hex) {
  const num = parseInt(hex.replace("#", ""), 16);
  return {
    r: Number((((num >> 16) & 255) / 255).toFixed(3)),
    g: Number((((num >> 8) & 255) / 255).toFixed(3)),
    b: Number(((num & 255) / 255).toFixed(3)),
  };
}

/**
 * @param {string} tag
 * @param {string} [cls]
 * @param {string} [text]
 */
function make(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Botao pequeno de lista.
 * @param {string} label
 * @param {string} cls
 * @param {() => void} onClick
 * @param {string} [confirmLabel] se informado, pede um segundo clique
 */
function makeBtn(label, cls, onClick, confirmLabel) {
  const b = /** @type {HTMLButtonElement} */ (make("button", `btn btn-xs ${cls}`, label));
  b.type = "button";
  if (confirmLabel) {
    b.dataset.confirm = confirmLabel;
    bindConfirm(b, onClick);
  } else {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
  }
  return b;
}

/**
 * Acao perigosa: o primeiro clique troca o texto para "Confirmar..." e o
 * segundo (em ate 4 s) executa.
 * @param {HTMLElement} button
 * @param {() => void} onConfirm
 */
function bindConfirm(button, onConfirm) {
  const original = button.textContent;
  /** @type {any} */
  let timer = null;
  const reset = () => {
    clearTimeout(timer);
    timer = null;
    button.textContent = original;
    button.classList.remove("is-confirming");
  };
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    if (timer === null) {
      button.textContent = button.dataset.confirm || "Confirmar";
      button.classList.add("is-confirming");
      timer = setTimeout(reset, 4000);
      return;
    }
    reset();
    onConfirm();
  });
}

/**
 * Medalhao com a primeira imagem que carregar da lista, senao a inicial.
 * @param {string[]} sources
 * @param {string} name
 */
function medal(sources, name) {
  const box = make("span", "medal");
  const letter = () => {
    box.replaceChildren();
    box.textContent = (name || "?").charAt(0).toUpperCase();
  };
  if (sources.length === 0) {
    letter();
    return box;
  }
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  let index = 0;
  img.onerror = () => {
    index += 1;
    if (index < sources.length) img.src = sources[index];
    else letter();
  };
  img.src = sources[0];
  box.append(img);
  return box;
}

/** @param {string} id */
function nativeKey(id) {
  return String(id || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Visual de uma roupa: "Back_001_Rare" -> "back_001" (icons/gear/back_001.webp).
 * @param {string} itemId
 * @returns {string|null}
 */
function gearIconKey(itemId) {
  const m = /^([A-Za-z]+)_(\d+|Hidden)/.exec(String(itemId || ""));
  return m ? `${m[1]}_${m[2]}`.toLowerCase() : null;
}

/**
 * Icone de item do jogo: roupa (icons/gear, na cor da casa do jogador
 * escolhido quando existir), senao PNG nativo, senao arte pelo tipo.
 */
function nativeItemMedal(/** @type {any} */ item) {
  const key = nativeKey(item.itemId);
  const art = KIND_ART[item.kind] || "ingredient";
  const sources = [];
  const gearKey = item.kind === "gear" ? gearIconKey(item.itemId) : null;
  if (gearKey) {
    const house = uiState.snapshot?.target?.house;
    if (HOUSE_CREST[house]) sources.push(asset(`hcrp-escmenu/ui/icons/gear/${gearKey}_${String(house).toLowerCase()}.webp`));
    sources.push(asset(`hcrp-escmenu/ui/icons/gear/${gearKey}.webp`));
  }
  sources.push(asset(`hcrp-escmenu/ui/icons/native/${key}.png`), asset(`hcrp-escmenu/ui/icons/items/art_${art}.svg`));
  return medal(sources, item.displayName || item.itemId);
}

/** Icone de item RP: icone do jogo indicado no catalogo, senao desenho RP. */
function rpItemMedal(/** @type {any} */ item) {
  const sources = [];
  if (item.nativeIcon) sources.push(asset(`hcrp-escmenu/ui/icons/native/${nativeKey(item.nativeIcon)}.png`));
  sources.push(asset(`hcrp-escmenu/ui/icons/items/${encodeURIComponent(item.id)}.svg`));
  return medal(sources, item.name || item.id);
}

/** @param {string} house */
function crestNode(house, name) {
  const box = make("span", "crest");
  const file = HOUSE_CREST[house];
  if (file) {
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.onerror = () => {
      box.replaceChildren();
      box.textContent = (name || "?").charAt(0).toUpperCase();
    };
    img.src = asset(`hcrp-escmenu/ui/icons/houses/${file}.png`);
    box.append(img);
  } else {
    box.textContent = (name || "?").charAt(0).toUpperCase();
  }
  return box;
}

/**
 * Linha padrao de lista: [icone] titulo/subtitulo [botoes].
 * @param {string} title
 * @param {string} sub
 * @param {HTMLElement[]} buttons
 * @param {HTMLElement} [icon]
 */
function makeRow(title, sub, buttons = [], icon) {
  const row = make("div", "list-row");
  if (icon) row.append(icon);
  const main = make("div", "list-main");
  const t = make("div", "list-title", title);
  t.title = title;
  const s = make("div", "list-sub", sub);
  s.title = sub;
  main.append(t, s);
  const actions = make("div", "list-actions");
  actions.append(...buttons);
  row.append(main, actions);
  return row;
}

/** @param {HTMLElement} box @param {string} text */
function showEmpty(box, text) {
  box.replaceChildren(make("p", "empty", text));
}

/**
 * Preenche um <select> mantendo o valor escolhido, se ainda existir.
 * @param {HTMLSelectElement} select
 * @param {{ value: string, label: string }[]} options
 */
function fillSelect(select, options) {
  const previous = select.value;
  const frag = document.createDocumentFragment();
  for (const o of options) {
    const opt = document.createElement("option");
    opt.value = o.value;
    opt.textContent = o.label;
    frag.append(opt);
  }
  select.replaceChildren(frag);
  if (options.some((o) => o.value === previous)) select.value = previous;
}

// ---------------------------------------------------------------------------
// Jogadores
// ---------------------------------------------------------------------------

function renderTargetSelect() {
  const snap = uiState.snapshot;
  fillSelect(
    el.targetSelect,
    snap.players.map((/** @type {any} */ p) => ({
      value: String(p.id),
      label: `${p.nickname} (ID ${p.id})${p.id === snap.adminId ? " · você" : ""}`,
    }))
  );
  if (snap.target) el.targetSelect.value = String(snap.target.id);
}

function renderPlayersList() {
  const snap = uiState.snapshot;
  if (!snap) return;

  el.playerCount.textContent = String(snap.players.length);
  el.onlineCount.textContent = String(snap.players.length);

  const filter = el.playerSearch.value.trim().toLowerCase();
  const frag = document.createDocumentFragment();

  for (const p of snap.players) {
    const nick = String(p.nickname || "");
    if (filter && !nick.toLowerCase().includes(filter) && !String(p.id).includes(filter)) continue;

    const row = /** @type {HTMLButtonElement} */ (make("button", "player-row"));
    row.type = "button";
    if (p.id === snap.target?.id) row.classList.add("is-selected");
    if (p.dead) row.classList.add("is-dead");

    const main = make("span", "player-main");
    const name = make("span", "player-name", nick);
    if (p.id === snap.adminId) name.append(make("span", "tag", "você"));
    else if (p.admin) name.append(make("span", "tag", "admin"));

    const bits = [houseName(p.house), `ID ${p.id}`];
    if (typeof p.ping === "number") bits.push(`${p.ping} ms`);
    if (p.dead) bits.push("abatido");
    main.append(name, make("span", "player-sub", bits.join(" · ")));

    row.append(crestNode(p.house, nick), main);
    row.addEventListener("click", () => selectTarget(p.id));
    frag.append(row);
  }

  if (frag.childNodes.length === 0) {
    showEmpty(el.playersList, filter ? "Ninguém com esse nome." : "Ninguém online.");
  } else {
    el.playersList.replaceChildren(frag);
  }
}

function renderPlayerDetail() {
  const snap = uiState.snapshot;
  const t = snap?.target;
  if (!t) return;

  uiState.selectedTargetId = t.id;

  el.targetCrest.replaceWith((el.targetCrest = crestNode(t.house, t.nickname)));
  el.targetCrest.id = "targetCrest";
  el.targetName.textContent = t.nickname;
  el.targetLine.textContent = [
    houseName(t.house),
    `ID ${t.id}`,
    `${areaName(t.areaId)} (mundo ${t.virtualWorld ?? 0})`,
    t.id === snap.adminId ? "você" : t.admin ? "admin" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  el.targetHealthMeta.textContent = t.vitals ? `${fmt(t.vitals.hp)} / ${fmt(t.vitals.max)}` : "—";
  el.targetGalleonsMeta.textContent = fmt(t.galleons);
  el.targetPosMeta.textContent = t.position
    ? `${fmt(t.position.x)}, ${fmt(t.position.y)}, ${fmt(t.position.z)}`
    : "—";
  el.moneyBalance.textContent = fmt(t.galleons);

  // Locais salvos para "Enviar para o local".
  const warps = snap.warps || [];
  fillSelect(
    el.sendWarpSelect,
    warps.length > 0
      ? warps.map((/** @type {any} */ w) => ({ value: String(w.id), label: w.name }))
      : [{ value: "", label: "Nenhum local salvo" }]
  );
  el.sendWarpSelect.disabled = warps.length === 0;

  const invuln = Boolean(t.invulnerable);
  el.invulnOnBtn.classList.toggle("is-on", invuln);
  el.invulnOffBtn.classList.toggle("is-on", !invuln);

  el.broomTierSelect.value = String(t.broomUpgradeTier ?? 1);
  el.broomSpeedInput.value = String(t.broomSpeedMultiplier ?? 1);

  const gearOn = Number(t.gearStatMultiplier ?? 1) > 0;
  el.gearZeroBtn.classList.toggle("is-on", !gearOn);
  el.gearFullBtn.classList.toggle("is-on", gearOn);
  const traitsOn = t.gearTraits !== false;
  el.traitsOnBtn.classList.toggle("is-on", traitsOn);
  el.traitsOffBtn.classList.toggle("is-on", !traitsOn);

  // Sem casa nao ha o que resetar: o jogador ja pode fazer a cerimonia.
  el.resetHouseBtn.disabled = !HOUSE_CREST[t.house];
}

// ---------------------------------------------------------------------------
// Itens
// ---------------------------------------------------------------------------

function renderNativeCatalog() {
  const total = uiState.catalogTotal || uiState.snapshot?.nativeCatalogTotal || 0;
  el.catalogMeta.textContent = `${uiState.catalogItems.length} resultado(s) de ${fmt(total)} itens que podem ir para a bolsa.`;

  if (uiState.catalogItems.length === 0) {
    showEmpty(el.nativeCatalogList, uiState.catalogLoaded ? "Nenhum item encontrado." : "Carregando itens...");
    return;
  }

  const frag = document.createDocumentFragment();
  for (const item of uiState.catalogItems) {
    const give = makeBtn("Dar", "btn-good", () => {
      sendAction({
        action: "nativeItem",
        op: "give",
        targetId: currentTargetId(),
        itemId: item.itemId,
        count: Math.max(1, Math.trunc(Number(el.nativeCountInput.value) || 1)),
        identified: el.nativeIdentifiedCheck.checked,
        equipped: el.nativeEquippedCheck.checked,
      });
    });
    const sub = `${item.kindLabel || item.kind} · ${item.itemId}${item.maxStack ? ` · máx. ${item.maxStack}` : ""}`;
    frag.append(makeRow(item.displayName || item.itemId, sub, [give], nativeItemMedal(item)));
  }
  el.nativeCatalogList.replaceChildren(frag);
}

function renderItemsTab() {
  const snap = uiState.snapshot;
  if (!snap) return;
  const t = snap.target;

  el.bagOwnerName.textContent = t ? t.nickname : "—";

  // Catalogo da loja RP
  const rpCatalog = snap.rpCatalog || [];
  if (rpCatalog.length === 0) {
    showEmpty(el.rpCatalogList, "O catálogo da loja está vazio.");
  } else {
    const rpFrag = document.createDocumentFragment();
    for (const item of rpCatalog) {
      const give = makeBtn("Dar", "btn-good", () => {
        sendAction({
          action: "rpItem",
          op: "give",
          targetId: currentTargetId(),
          itemId: item.id,
          quantity: Math.max(1, Math.trunc(Number(el.rpCountInput.value) || 1)),
        });
      });
      rpFrag.append(makeRow(item.name, `${item.category} · ${fmt(item.price)} galeões`, [give], rpItemMedal(item)));
    }
    el.rpCatalogList.replaceChildren(rpFrag);
  }

  // Bolsa RP do jogador
  const rpIcons = new Map(rpCatalog.map((/** @type {any} */ i) => [i.id, i]));
  if (!t || t.rpItems.length === 0) {
    showEmpty(el.targetRpItemsList, "Nenhum item RP na bolsa.");
  } else {
    const frag = document.createDocumentFragment();
    for (const item of t.rpItems) {
      const info = rpIcons.get(item.id) || { id: item.id, name: item.name };
      frag.append(
        makeRow(
          `${item.name} ×${item.quantity}`,
          item.id,
          [
            makeBtn("−1", "", () => sendAction({ action: "rpItem", op: "remove", targetId: t.id, itemId: item.id, quantity: 1 })),
            makeBtn("Tirar tudo", "btn-bad", () =>
              sendAction({ action: "rpItem", op: "remove", targetId: t.id, itemId: item.id, quantity: item.quantity })
            ),
          ],
          rpItemMedal(info)
        )
      );
    }
    el.targetRpItemsList.replaceChildren(frag);
  }

  // Bolsa de itens do jogo
  if (!t || t.nativeItems.length === 0) {
    showEmpty(el.targetNativeItemsList, "Nenhum item do jogo registrado nesta sessão.");
  } else {
    const frag = document.createDocumentFragment();
    for (const row of t.nativeItems) {
      const btns = [];
      if (row.kind === "gear" && !row.equipped) {
        btns.push(
          makeBtn("Equipar", "btn-good", () =>
            sendAction({ action: "nativeItem", op: "equip", targetId: t.id, itemId: row.itemId, variation: row.variation })
          )
        );
      }
      const removePayload = { action: "nativeItem", op: "remove", targetId: t.id, itemId: row.itemId, variation: row.variation, unique: row.unique };
      btns.push(
        makeBtn("−1", "", () => sendAction({ ...removePayload, count: 1 })),
        makeBtn("Tirar", "btn-bad", () => sendAction({ ...removePayload, count: row.count }))
      );
      const sub = [row.kindLabel || row.kind, row.equipped ? "equipado" : "", row.itemId].filter(Boolean).join(" · ");
      frag.append(makeRow(`${row.displayName || row.itemId} ×${row.count}`, sub, btns, nativeItemMedal(row)));
    }
    el.targetNativeItemsList.replaceChildren(frag);
  }
}

function requestCatalog() {
  sendAction({ action: "catalogSearch", query: el.catalogQuery.value, kind: el.catalogKind.value });
}

// ---------------------------------------------------------------------------
// Magias e varinha
// ---------------------------------------------------------------------------

function renderSpellsTab() {
  const snap = uiState.snapshot;
  const t = snap?.target;
  if (!snap || !t) return;

  const savedLocks = new Set(t.spells?.savedLockIds || []);
  el.bonusLoadoutsSelect.value = String(t.spells?.bonusLoadouts ?? 0);

  // Conjuntos lidos ao vivo do jogo do jogador.
  const live = t.spells?.live;
  const boxes = document.createDocumentFragment();
  for (let i = 0; i < 4; i += 1) {
    const info = live?.loadouts?.find((/** @type {any} */ l) => l.index === i);
    const box = make("div", "loadout-box");
    if (live?.currentLoadout === i) box.classList.add("is-active");
    box.append(make("strong", "", `Conjunto ${i + 1} · F${i + 1}${live?.currentLoadout === i ? " · em uso" : ""}`));
    const slots = make("div", "loadout-slots");
    for (let s = 0; s < 4; s += 1) {
      const name = info?.slots?.[s];
      const cell = make("span", name ? "" : "is-empty");
      cell.append(make("b", "", String(s + 1)), document.createTextNode(info ? name || "vazia" : "—"));
      slots.append(cell);
    }
    box.append(slots);
    boxes.append(box);
  }
  el.liveLoadoutsBox.replaceChildren(boxes);

  // Onde cada feitico esta agora.
  /** @type {Map<string, string[]>} */
  const spellPlaces = new Map();
  for (const info of live?.loadouts || []) {
    info.slots.forEach((/** @type {string} */ name, /** @type {number} */ idx) => {
      if (!name) return;
      const key = String(name).toLowerCase();
      const list = spellPlaces.get(key) || [];
      list.push(`tecla ${idx + 1} do conj. ${info.index + 1}`);
      spellPlaces.set(key, list);
    });
  }

  const filter = el.spellFilterInput.value.trim().toLowerCase();
  const spells = (snap.spellPresets || []).filter(
    (/** @type {any} */ s) =>
      !filter ||
      s.label.toLowerCase().includes(filter) ||
      s.name.toLowerCase().includes(filter) ||
      s.category.toLowerCase().includes(filter)
  );

  if (spells.length === 0) {
    showEmpty(el.spellCatalogList, "Nenhum feitiço encontrado.");
    return;
  }

  const frag = document.createDocumentFragment();
  for (const spell of spells) {
    const unlocked = savedLocks.has(spell.lockId);
    const places = spellPlaces.get(spell.name.toLowerCase());
    const bits = [spell.category];
    if (places) bits.push(`na ${places.join(" e ")}`);
    if (spell.category === "Imperdoaveis") bits.push("só funciona com alvo travado (Caps Lock)");

    const row = makeRow(spell.label === spell.name ? spell.label : `${spell.label} (${spell.name})`, bits.join(" · "));
    row.title = `LockID: ${spell.lockId}`;
    const actions = /** @type {HTMLElement} */ (row.querySelector(".list-actions"));

    const showDefault = () => {
      const toggle = /** @type {HTMLButtonElement} */ (make("button", `pill-toggle${unlocked ? " is-on" : ""}`, unlocked ? "Liberado" : "Bloqueado"));
      toggle.type = "button";
      toggle.title = unlocked ? "Clique para bloquear" : "Clique para liberar";
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        sendAction({ action: "spell", op: unlocked ? "lock" : "unlock", targetId: t.id, lockId: spell.lockId });
      });
      actions.replaceChildren(toggle, makeBtn("Pôr na tecla", "", showKeyPicker));
    };

    const showKeyPicker = () => {
      uiState.pendingSpellKey = spell.name;
      setToast(`Escolha a tecla de ${spell.label}: aperte 1, 2, 3 ou 4 ou clique em um botão.`);
      const btns = SPELL_KEY_LABELS.map((label, slot) => makeBtn(label, "btn-good", () => assignSpellToSlot(spell.name, slot)));
      btns.push(
        makeBtn("Cancelar", "", () => {
          uiState.pendingSpellKey = null;
          showDefault();
        })
      );
      actions.replaceChildren(...btns);
    };

    showDefault();
    frag.append(row);
  }
  el.spellCatalogList.replaceChildren(frag);
}

/**
 * Libera o feitico, coloca na tecla do conjunto escolhido e ativa o conjunto.
 * @param {string} spellName
 * @param {number} slot 0-3 (teclas 1-4)
 */
function assignSpellToSlot(spellName, slot) {
  uiState.pendingSpellKey = null;
  const loadoutIndex = Number(el.spellLoadoutSelect.value);
  sendAction({ action: "spell", op: "setSlot", targetId: currentTargetId(), loadoutIndex, slot, spellName });
  setToast(`${spellName} foi para a tecla ${slot + 1} do conjunto ${loadoutIndex + 1}. Feche o painel e aperte ${slot + 1} no jogo.`, "ok");
  renderSpellsTab();
}

function renderWandsTab() {
  const t = uiState.snapshot?.target;
  if (!t) return;

  const wand = t.wand || { equipped: false, style: "", styles: [] };
  el.currentWandBadge.textContent = `${wand.style || "Padrão"} · ${wand.equipped ? "na mão" : "guardada"}`;

  const filter = el.wandSearchInput.value.trim().toLowerCase();
  const styles = (wand.styles || []).filter((/** @type {string} */ s) => !filter || s.toLowerCase().includes(filter));

  if (styles.length === 0) {
    showEmpty(el.wandStylesList, "Nenhum estilo disponível ainda. Espere o personagem carregar.");
    return;
  }

  const frag = document.createDocumentFragment();
  for (const style of styles) {
    const isCurrent = style === wand.style;
    const row = makeRow(style, isCurrent ? "Em uso agora" : "Estilo de varinha", [
      makeBtn(isCurrent ? "Em uso" : "Usar", isCurrent ? "btn-good" : "", () => sendAction({ action: "wand", op: "setStyle", targetId: t.id, style })),
    ]);
    if (isCurrent) row.classList.add("is-selected");
    frag.append(row);
  }
  el.wandStylesList.replaceChildren(frag);
}

// ---------------------------------------------------------------------------
// Teleporte e mundo
// ---------------------------------------------------------------------------

function renderTeleportTab() {
  const snap = uiState.snapshot;
  if (!snap) return;

  const warps = snap.warps || [];
  if (warps.length === 0) {
    showEmpty(el.warpsList, "Nenhum local salvo. Vá até um lugar e clique em Salvar aqui.");
    return;
  }

  const frag = document.createDocumentFragment();
  for (const w of warps) {
    const btns = [
      makeBtn("Ir", "btn-good", () => sendAction({ action: "teleport", op: "warp", targetId: snap.adminId, warpId: w.id })),
      makeBtn("Enviar jogador", "", () => sendAction({ action: "teleport", op: "warp", targetId: currentTargetId(), warpId: w.id })),
    ];
    if (w.id !== "hogwarts_spawn") {
      btns.push(makeBtn("Excluir", "btn-bad", () => sendAction({ action: "teleport", op: "deleteWarp", warpId: w.id }), "Confirmar"));
    }
    frag.append(makeRow(w.name, `${fmt(w.x)}, ${fmt(w.y)}, ${fmt(w.z)} · ${areaName(w.areaId)}`, btns));
  }
  el.warpsList.replaceChildren(frag);
}

function renderWorldTab() {
  const snap = uiState.snapshot;
  if (!snap) return;

  const weathers = snap.world?.weatherOptions || [];
  if (el.worldWeatherSelect.options.length !== weathers.length) {
    fillSelect(el.worldWeatherSelect, weathers.map((/** @type {string} */ w) => ({ value: w, label: w })));
  }
  if (snap.world?.weather) el.worldWeatherSelect.value = snap.world.weather;

  const points = snap.world?.housePoints || {};
  const frag = document.createDocumentFragment();
  for (const house of HOUSES) {
    const card = make("div", "house-card");
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.src = asset(`hcrp-escmenu/ui/icons/houses/${HOUSE_CREST[house]}.png`);
    img.onerror = () => img.remove();

    const row = make("div", "chip-row");
    for (const delta of [-50, -10, 10, 50]) {
      const chip = /** @type {HTMLButtonElement} */ (make("button", delta > 0 ? "chip" : "chip chip-bad", delta > 0 ? `+${delta}` : `−${-delta}`));
      chip.type = "button";
      chip.addEventListener("click", () => sendAction({ action: "world", op: "housePoints", house, delta }));
      row.append(chip);
    }
    card.append(img, make("span", "house-name", HOUSE_PT[house]), make("span", "house-points", `${fmt(points[house] ?? 0)} pts`), row);
    frag.append(card);
  }
  el.housePointsGrid.replaceChildren(frag);
}

// ---------------------------------------------------------------------------
// Criaturas
// ---------------------------------------------------------------------------

function updateBeastColors() {
  const snap = uiState.snapshot;
  if (!snap) return;
  const info = (snap.beastCatalog || []).find((/** @type {any} */ b) => b.id === el.beastSpeciesSelect.value);
  fillSelect(el.beastColorSelect, [
    { value: "", label: "Aleatória" },
    ...(info?.colors || []).map((/** @type {any} */ c) => ({ value: c.id, label: c.effect ? `${c.id} (especial)` : c.id })),
  ]);
}

function renderCreaturesTab() {
  const snap = uiState.snapshot;
  if (!snap) return;

  if (el.beastSpeciesSelect.options.length === 0) {
    fillSelect(
      el.beastSpeciesSelect,
      (snap.beastCatalog || []).map((/** @type {any} */ b) => ({ value: b.id, label: b.mountable ? `${b.id} (montável)` : b.id }))
    );
    updateBeastColors();
  }

  if (el.npcPresetSelect.options.length === 0) {
    fillSelect(
      el.npcPresetSelect,
      (snap.npcPresets || []).map((/** @type {any} */ n) => ({ value: n.id, label: `${n.label} · ${n.category}` }))
    );
  }

  const beasts = snap.activeBeasts || [];
  el.beastCount.textContent = String(beasts.length);
  if (beasts.length === 0) {
    showEmpty(el.activeBeastsList, "Nenhuma fera criada.");
  } else {
    const frag = document.createDocumentFragment();
    for (const b of beasts) {
      const manage = (/** @type {string} */ op) => () => sendAction({ action: "manageEntity", kind: "beast", entityId: b.id, op });
      frag.append(
        makeRow(`${b.name} (#${b.id})`, `${b.species} · ${b.color} · ${b.life} · tamanho ${b.scale}x`, [
          makeBtn("Ir até", "", manage("tp")),
          makeBtn("Reviver", "btn-good", manage("revive")),
          makeBtn("Abater", "", manage("kill")),
          makeBtn("Remover", "btn-bad", manage("destroy")),
        ])
      );
    }
    el.activeBeastsList.replaceChildren(frag);
  }

  const npcs = snap.activeNpcs || [];
  el.npcCount.textContent = String(npcs.length);
  if (npcs.length === 0) {
    showEmpty(el.activeNpcsList, "Nenhum NPC criado.");
  } else {
    const frag = document.createDocumentFragment();
    for (const n of npcs) {
      const manage = (/** @type {string} */ op) => () => sendAction({ action: "manageEntity", kind: "npc", entityId: n.id, op });
      const mood = n.disposition === "friendly" ? "amigável" : "hostil";
      frag.append(
        makeRow(`${n.enemyId} (#${n.id})`, `${mood} · vida ${fmt(n.health)}/${fmt(n.maxHealth)} · tamanho ${n.scale}x`, [
          makeBtn("Ir até", "", manage("tp")),
          makeBtn("Abater", "", manage("kill")),
          makeBtn("Remover", "btn-bad", manage("destroy")),
        ])
      );
    }
    el.activeNpcsList.replaceChildren(frag);
  }
}

// ---------------------------------------------------------------------------
// Render geral e navegacao
// ---------------------------------------------------------------------------

function renderAll() {
  if (!uiState.snapshot) return;
  renderTargetSelect();
  renderPlayersList();
  renderPlayerDetail();
  renderItemsTab();
  renderSpellsTab();
  renderWandsTab();
  renderTeleportTab();
  renderWorldTab();
  renderCreaturesTab();
}

/** @param {string} tab */
function setActiveTab(tab) {
  if (!PAGES[tab]) tab = "players";
  uiState.activeTab = tab;

  for (const b of Array.from(document.querySelectorAll(".nav-item"))) {
    b.classList.toggle("is-active", b.getAttribute("data-tab") === tab);
  }
  for (const page of Array.from(document.querySelectorAll(".page"))) {
    page.classList.toggle("is-active", page.getAttribute("data-page") === tab);
  }

  el.pageTitle.textContent = PAGES[tab].title;
  el.pageSub.textContent = PAGES[tab].sub;
  // A pagina de jogadores ja tem a lista; nas outras o seletor fica no topo.
  el.targetChip.hidden = tab === "players" || tab === "world" || tab === "creatures";

  if (tab === "items" && !uiState.catalogLoaded) requestCatalog();
}

for (const btn of Array.from(document.querySelectorAll(".nav-item"))) {
  btn.addEventListener("click", () => setActiveTab(btn.getAttribute("data-tab") || "players"));
}

// Imagens com data-asset (logo e icones do menu) apontam para outros resources.
for (const img of Array.from(document.querySelectorAll("img[data-asset]"))) {
  const image = /** @type {HTMLImageElement} */ (img);
  image.onerror = () => {
    image.style.visibility = "hidden";
  };
  image.src = asset(image.dataset.asset || "");
}

// Botoes de acao perigosa declarados no HTML (data-confirm) sao ligados abaixo
// com bindConfirm, junto da acao de cada um.

// ---------------------------------------------------------------------------
// Eventos: topo
// ---------------------------------------------------------------------------

el.targetSelect.addEventListener("change", () => selectTarget(Number(el.targetSelect.value)));

$("selectSelfBtn").addEventListener("click", () => {
  if (uiState.snapshot) selectTarget(uiState.snapshot.adminId);
});

$("refreshBtn").addEventListener("click", () => {
  sendAction({ action: "getSnapshot", targetId: currentTargetId() });
  setToast("Atualizando...");
});

$("closeBtn").addEventListener("click", () => emitToClient("hcrp-admin:close", null));

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    emitToClient("hcrp-admin:close", null);
    return;
  }
  // Com a escolha de tecla aberta, apertar 1-4 ja coloca o feitico.
  const pending = uiState.pendingSpellKey;
  const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  if (pending && !typing && /^[1-4]$/.test(e.key)) {
    e.preventDefault();
    assignSpellToSlot(pending, Number(e.key) - 1);
  }
});

// ---------------------------------------------------------------------------
// Eventos: jogadores
// ---------------------------------------------------------------------------

el.playerSearch.addEventListener("input", renderPlayersList);

/** @param {string} op @param {Record<string, unknown>} [extra] */
const playerMod = (op, extra = {}) => sendAction({ action: "playerMod", op, targetId: currentTargetId(), ...extra });

const tpToTarget = () => sendAction({ action: "teleport", op: "toPlayer", targetId: currentTargetId() });
const bringTarget = () => sendAction({ action: "teleport", op: "bringPlayer", targetId: currentTargetId() });
$("tpToTargetBtn").addEventListener("click", tpToTarget);
$("bringTargetBtn").addEventListener("click", bringTarget);
$("tpToTargetBtn2").addEventListener("click", tpToTarget);
$("bringTargetBtn2").addEventListener("click", bringTarget);

$("sendWarpBtn").addEventListener("click", () => {
  const warpId = el.sendWarpSelect.value;
  if (!warpId) {
    setToast("Salve um local na seção Teleporte primeiro.", "err");
    return;
  }
  sendAction({ action: "teleport", op: "warp", targetId: currentTargetId(), warpId });
});

$("healBtn").addEventListener("click", () => playerMod("heal"));
bindConfirm($("killBtn"), () => playerMod("kill"));
el.invulnOnBtn.addEventListener("click", () => playerMod("invuln", { value: true }));
el.invulnOffBtn.addEventListener("click", () => playerMod("invuln", { value: false }));

/** @param {string} op @param {number} amount */
const money = (op, amount) => sendAction({ action: "money", op, targetId: currentTargetId(), amount });
$("moneyGiveBtn").addEventListener("click", () => money("give", Number(el.moneyAmount.value)));
$("moneyRemoveBtn").addEventListener("click", () => money("remove", Number(el.moneyAmount.value)));
$("moneySetBtn").addEventListener("click", () => money("set", Number(el.moneyAmount.value)));
bindConfirm($("moneyZeroBtn"), () => money("set", 0));
for (const chip of Array.from(document.querySelectorAll(".money-quick"))) {
  chip.addEventListener("click", () => money(chip.getAttribute("data-op") || "give", Number(chip.getAttribute("data-val"))));
}

$("setBroomTierBtn").addEventListener("click", () => playerMod("broomTier", { value: Number(el.broomTierSelect.value) }));
$("setBroomSpeedBtn").addEventListener("click", () => playerMod("broomSpeed", { value: Number(el.broomSpeedInput.value) }));
el.gearZeroBtn.addEventListener("click", () => playerMod("gearMult", { value: 0 }));
el.gearFullBtn.addEventListener("click", () => playerMod("gearMult", { value: 1 }));
el.traitsOnBtn.addEventListener("click", () => playerMod("gearTraits", { value: true }));
el.traitsOffBtn.addEventListener("click", () => playerMod("gearTraits", { value: false }));
bindConfirm(el.resetHouseBtn, () => playerMod("resetHouse"));

// ---------------------------------------------------------------------------
// Eventos: itens
// ---------------------------------------------------------------------------

for (const tab of Array.from(document.querySelectorAll(".tab-mini"))) {
  tab.addEventListener("click", () => {
    const src = tab.getAttribute("data-item-source") || "native";
    uiState.itemSource = src;
    for (const t of Array.from(document.querySelectorAll(".tab-mini"))) t.classList.toggle("is-active", t === tab);
    el.nativeCatalogPane.hidden = src !== "native";
    el.rpCatalogPane.hidden = src !== "rp";
  });
}

$("catalogSearchBtn").addEventListener("click", requestCatalog);
el.catalogKind.addEventListener("change", requestCatalog);
el.catalogQuery.addEventListener("keydown", (/** @type {KeyboardEvent} */ e) => {
  if (e.key === "Enter") requestCatalog();
});

$("giveManualNativeBtn").addEventListener("click", () => {
  const itemId = el.manualNativeId.value.trim();
  if (!itemId) {
    setToast("Digite o ID do item.", "err");
    return;
  }
  sendAction({
    action: "nativeItem",
    op: "give",
    targetId: currentTargetId(),
    itemId,
    count: Math.max(1, Math.trunc(Number(el.nativeCountInput.value) || 1)),
    identified: el.nativeIdentifiedCheck.checked,
    equipped: el.nativeEquippedCheck.checked,
  });
});

bindConfirm($("clearRpItemsBtn"), () => sendAction({ action: "rpItem", op: "clearAll", targetId: currentTargetId() }));
bindConfirm($("clearNativeItemsBtn"), () => sendAction({ action: "nativeItem", op: "clear", targetId: currentTargetId() }));

// ---------------------------------------------------------------------------
// Eventos: magias e varinha
// ---------------------------------------------------------------------------

el.spellFilterInput.addEventListener("input", renderSpellsTab);

/** @param {string} op @param {Record<string, unknown>} [extra] */
const spellAction = (op, extra = {}) => sendAction({ action: "spell", op, targetId: currentTargetId(), ...extra });

$("unlockAllSpellsBtn").addEventListener("click", () => spellAction("unlockAll"));
bindConfirm($("lockAllSpellsBtn"), () => spellAction("lockAll"));
$("applyBonusLoadoutsBtn").addEventListener("click", () => spellAction("setBonusLoadouts", { bonusLoadouts: Number(el.bonusLoadoutsSelect.value) }));
$("activateLoadoutBtn").addEventListener("click", () => spellAction("activateLoadout", { loadoutIndex: Number(el.spellLoadoutSelect.value) }));
$("clearSlotBtn").addEventListener("click", () =>
  spellAction("setSlot", {
    loadoutIndex: Number(el.spellLoadoutSelect.value),
    slot: Number(el.spellSlotSelect.value),
    spellName: null,
  })
);
$("unlockCustomSpellBtn").addEventListener("click", () => spellAction("unlock", { lockId: el.customSpellInput.value.trim() }));
$("lockCustomSpellBtn").addEventListener("click", () => spellAction("lock", { lockId: el.customSpellInput.value.trim() }));

el.wandSearchInput.addEventListener("input", renderWandsTab);
$("wandEquipBtn").addEventListener("click", () => sendAction({ action: "wand", op: "equip", targetId: currentTargetId() }));
$("wandUnequipBtn").addEventListener("click", () => sendAction({ action: "wand", op: "unequip", targetId: currentTargetId() }));
$("applyWandColorBtn").addEventListener("click", () =>
  sendAction({ action: "wand", op: "setGlow", targetId: currentTargetId(), color: hexToRgb01(el.wandColorPicker.value) })
);
$("clearWandColorBtn").addEventListener("click", () => sendAction({ action: "wand", op: "clearGlow", targetId: currentTargetId() }));
for (const preset of Array.from(document.querySelectorAll(".glow-preset"))) {
  preset.addEventListener("click", () => {
    const hex = preset.getAttribute("data-hex") || "#ffffff";
    el.wandColorPicker.value = hex;
    sendAction({ action: "wand", op: "setGlow", targetId: currentTargetId(), color: hexToRgb01(hex) });
  });
}

// ---------------------------------------------------------------------------
// Eventos: teleporte e mundo
// ---------------------------------------------------------------------------

/** @param {{x:number,y:number,z:number}|null|undefined} pos @param {number} yaw */
function fillCoords(pos, yaw) {
  if (!pos) {
    setToast("Posição ainda não disponível.", "err");
    return;
  }
  el.tpX.value = String(Math.round(pos.x));
  el.tpY.value = String(Math.round(pos.y));
  el.tpZ.value = String(Math.round(pos.z));
  el.tpYaw.value = String(Math.round(yaw || 0));
}

$("copyMyCoordsBtn").addEventListener("click", () => fillCoords(uiState.snapshot?.adminPosition, uiState.snapshot?.adminYaw));
$("copyTargetCoordsBtn").addEventListener("click", () => fillCoords(uiState.snapshot?.target?.position, uiState.snapshot?.target?.yaw));

/** @param {number|null} targetId */
function tpCoords(targetId) {
  if (el.tpX.value === "" || el.tpY.value === "" || el.tpZ.value === "") {
    setToast("Preencha X, Y e Z.", "err");
    return;
  }
  sendAction({
    action: "teleport",
    op: "coords",
    targetId,
    x: Number(el.tpX.value),
    y: Number(el.tpY.value),
    z: Number(el.tpZ.value),
    yaw: Number(el.tpYaw.value),
  });
}
$("tpCoordsBtn").addEventListener("click", () => tpCoords(currentTargetId()));
$("tpCoordsSelfBtn").addEventListener("click", () => tpCoords(uiState.snapshot?.adminId ?? null));

$("saveWarpBtn").addEventListener("click", () => {
  const name = el.newWarpName.value.trim();
  if (!name) {
    setToast("Dê um nome ao local.", "err");
    return;
  }
  sendAction({ action: "teleport", op: "saveWarp", name });
  el.newWarpName.value = "";
});

$("setTimeBtn").addEventListener("click", () =>
  sendAction({ action: "world", op: "time", hour: Number(el.worldHour.value), minute: Number(el.worldMinute.value) })
);
$("setWeatherBtn").addEventListener("click", () => sendAction({ action: "world", op: "weather", weather: el.worldWeatherSelect.value }));
$("sendAnnounceBtn").addEventListener("click", () => {
  const text = el.announceText.value.trim();
  if (!text) {
    setToast("Escreva o anúncio primeiro.", "err");
    return;
  }
  sendAction({ action: "world", op: "announce", text });
  el.announceText.value = "";
});

// ---------------------------------------------------------------------------
// Eventos: criaturas
// ---------------------------------------------------------------------------

el.beastSpeciesSelect.addEventListener("change", updateBeastColors);
$("spawnBeastBtn").addEventListener("click", () =>
  sendAction({
    action: "spawnCreature",
    kind: "beast",
    species: el.beastSpeciesSelect.value,
    color: el.beastColorSelect.value,
    name: el.beastNameInput.value,
    scale: Number(el.beastScaleInput.value) || 1,
    capturable: el.beastCapturableCheck.checked,
  })
);
$("spawnNpcBtn").addEventListener("click", () =>
  sendAction({
    action: "spawnCreature",
    kind: "npc",
    enemyId: el.npcCustomIdInput.value.trim() || el.npcPresetSelect.value,
    disposition: el.npcDispositionSelect.value,
    scale: Number(el.npcScaleInput.value) || 1,
    maxHealth: Number(el.npcHealthInput.value) || 0,
    followAdmin: el.npcFollowCheck.checked,
  })
);
bindConfirm($("clearBeastsBtn"), () => sendAction({ action: "manageEntity", kind: "beast", op: "clearAll" }));
bindConfirm($("clearNpcsBtn"), () => sendAction({ action: "manageEntity", kind: "npc", op: "clearAll" }));

// ---------------------------------------------------------------------------
// Eventos vindos do client/main.js
// ---------------------------------------------------------------------------

window.addEventListener("hcrp-admin:snapshot", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  if (!payload || typeof payload !== "object") return;
  uiState.snapshot = payload;
  renderAll();
});

window.addEventListener("hcrp-admin:catalogResults", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  if (!payload || typeof payload !== "object") return;
  uiState.catalogItems = Array.isArray(payload.items) ? payload.items : [];
  uiState.catalogTotal = Number(payload.totalCatalog) || uiState.catalogItems.length;
  uiState.catalogLoaded = true;
  renderNativeCatalog();
});

window.addEventListener("hcrp-admin:actionResult", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  if (!payload || typeof payload !== "object") return;
  setToast(String(payload.message || ""), payload.ok ? "ok" : "err");
});

setActiveTab("players");
emitToClient("hcrp-admin:ready", null);
