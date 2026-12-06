/**
 * Interface do Painel Administrativo (Web View).
 */

/** @type {any} */
const uiState = {
  snapshot: null,
  selectedTargetId: null,
  activeTab: "players",
  itemSource: "native",
  catalogItems: [],
  catalogTotal: 0,
  pendingSpellKey: /** @type {string|null} */ (null),
  catalogRequest: /** @type {"quick"|"detail"|null} */ (null),
};

/** Rotulos das 4 teclas do diamante (teclas 1-4 no jogo). */
const SPELL_KEY_LABELS = [
  "Tecla 1 (cima)",
  "Tecla 2 (direita)",
  "Tecla 3 (baixo)",
  "Tecla 4 (esquerda)",
];

const HOUSE_PT = {
  Gryffindor: "Grifinoria",
  Hufflepuff: "Lufa-Lufa",
  Ravenclaw: "Corvinal",
  Slytherin: "Sonserina",
  Unaffiliated: "Sem casa",
};

const el = {
  targetSelect: /** @type {HTMLSelectElement} */ (document.getElementById("targetSelect")),
  selectSelfBtn: /** @type {HTMLButtonElement} */ (document.getElementById("selectSelfBtn")),
  refreshBtn: /** @type {HTMLButtonElement} */ (document.getElementById("refreshBtn")),
  closeBtn: /** @type {HTMLButtonElement} */ (document.getElementById("closeBtn")),
  invulnOnBtn: /** @type {HTMLButtonElement} */ (document.getElementById("invulnOnBtn")),
  invulnOffBtn: /** @type {HTMLButtonElement} */ (document.getElementById("invulnOffBtn")),
  toast: /** @type {HTMLElement} */ (document.getElementById("toast")),
  targetName: /** @type {HTMLElement} */ (document.getElementById("targetName")),
  targetHouseBadge: /** @type {HTMLElement} */ (document.getElementById("targetHouseBadge")),
  targetIdMeta: /** @type {HTMLElement} */ (document.getElementById("targetIdMeta")),
  targetGalleonsMeta: /** @type {HTMLElement} */ (document.getElementById("targetGalleonsMeta")),
  targetHealthMeta: /** @type {HTMLElement} */ (document.getElementById("targetHealthMeta")),
  targetMapMeta: /** @type {HTMLElement} */ (document.getElementById("targetMapMeta")),
  targetPosMeta: /** @type {HTMLElement} */ (document.getElementById("targetPosMeta")),
  playerCount: /** @type {HTMLElement} */ (document.getElementById("playerCount")),
  playerSearch: /** @type {HTMLInputElement} */ (document.getElementById("playerSearch")),
  playersList: /** @type {HTMLElement} */ (document.getElementById("playersList")),
  moneyBalance: /** @type {HTMLElement} */ (document.getElementById("moneyBalance")),
  moneyAmount: /** @type {HTMLInputElement} */ (document.getElementById("moneyAmount")),
  resetHouseBtn: /** @type {HTMLButtonElement|null} */ (document.getElementById("resetHouseBtn")),
  broomTierSelect: /** @type {HTMLSelectElement} */ (document.getElementById("broomTierSelect")),
  broomSpeedInput: /** @type {HTMLInputElement} */ (document.getElementById("broomSpeedInput")),
  catalogQuery: /** @type {HTMLInputElement} */ (document.getElementById("catalogQuery")),
  catalogKind: /** @type {HTMLSelectElement} */ (document.getElementById("catalogKind")),
  nativeCountInput: /** @type {HTMLInputElement} */ (document.getElementById("nativeCountInput")),
  nativeIdentifiedCheck: /** @type {HTMLInputElement} */ (document.getElementById("nativeIdentifiedCheck")),
  nativeEquippedCheck: /** @type {HTMLInputElement} */ (document.getElementById("nativeEquippedCheck")),
  manualNativeId: /** @type {HTMLInputElement} */ (document.getElementById("manualNativeId")),
  catalogMeta: /** @type {HTMLElement} */ (document.getElementById("catalogMeta")),
  nativeCatalogList: /** @type {HTMLElement} */ (document.getElementById("nativeCatalogList")),
  rpCatalogList: /** @type {HTMLElement} */ (document.getElementById("rpCatalogList")),
  rpCountInput: /** @type {HTMLInputElement} */ (document.getElementById("rpCountInput")),
  nativeCatalogPane: /** @type {HTMLElement} */ (document.getElementById("nativeCatalogPane")),
  rpCatalogPane: /** @type {HTMLElement} */ (document.getElementById("rpCatalogPane")),
  targetRpItemsList: /** @type {HTMLElement} */ (document.getElementById("targetRpItemsList")),
  targetNativeItemsList: /** @type {HTMLElement} */ (document.getElementById("targetNativeItemsList")),
  beastSpeciesSelect: /** @type {HTMLSelectElement} */ (document.getElementById("beastSpeciesSelect")),
  beastColorSelect: /** @type {HTMLSelectElement} */ (document.getElementById("beastColorSelect")),
  beastNameInput: /** @type {HTMLInputElement} */ (document.getElementById("beastNameInput")),
  beastScaleInput: /** @type {HTMLInputElement} */ (document.getElementById("beastScaleInput")),
  beastCapturableCheck: /** @type {HTMLInputElement} */ (document.getElementById("beastCapturableCheck")),
  npcPresetSelect: /** @type {HTMLSelectElement} */ (document.getElementById("npcPresetSelect")),
  npcCustomIdInput: /** @type {HTMLInputElement} */ (document.getElementById("npcCustomIdInput")),
  npcDispositionSelect: /** @type {HTMLSelectElement} */ (document.getElementById("npcDispositionSelect")),
  npcScaleInput: /** @type {HTMLInputElement} */ (document.getElementById("npcScaleInput")),
  npcHealthInput: /** @type {HTMLInputElement} */ (document.getElementById("npcHealthInput")),
  npcFollowCheck: /** @type {HTMLInputElement} */ (document.getElementById("npcFollowCheck")),
  beastCount: /** @type {HTMLElement} */ (document.getElementById("beastCount")),
  npcCount: /** @type {HTMLElement} */ (document.getElementById("npcCount")),
  activeBeastsList: /** @type {HTMLElement} */ (document.getElementById("activeBeastsList")),
  activeNpcsList: /** @type {HTMLElement} */ (document.getElementById("activeNpcsList")),
  currentWandBadge: /** @type {HTMLElement} */ (document.getElementById("currentWandBadge")),
  wandSearchInput: /** @type {HTMLInputElement} */ (document.getElementById("wandSearchInput")),
  wandStylesList: /** @type {HTMLElement} */ (document.getElementById("wandStylesList")),
  wandColorPicker: /** @type {HTMLInputElement} */ (document.getElementById("wandColorPicker")),
  spellLoadoutSelect: /** @type {HTMLSelectElement} */ (document.getElementById("spellLoadoutSelect")),
  spellSlotSelect: /** @type {HTMLSelectElement} */ (document.getElementById("spellSlotSelect")),
  bonusLoadoutsSelect: /** @type {HTMLSelectElement} */ (document.getElementById("bonusLoadoutsSelect")),
  liveLoadoutsBox: /** @type {HTMLElement} */ (document.getElementById("liveLoadoutsBox")),
  customSpellInput: /** @type {HTMLInputElement} */ (document.getElementById("customSpellInput")),
  spellFilterInput: /** @type {HTMLInputElement} */ (document.getElementById("spellFilterInput")),
  spellCatalogList: /** @type {HTMLElement} */ (document.getElementById("spellCatalogList")),
  tpX: /** @type {HTMLInputElement} */ (document.getElementById("tpX")),
  tpY: /** @type {HTMLInputElement} */ (document.getElementById("tpY")),
  tpZ: /** @type {HTMLInputElement} */ (document.getElementById("tpZ")),
  tpYaw: /** @type {HTMLInputElement} */ (document.getElementById("tpYaw")),
  newWarpName: /** @type {HTMLInputElement} */ (document.getElementById("newWarpName")),
  warpsList: /** @type {HTMLElement} */ (document.getElementById("warpsList")),
  worldHour: /** @type {HTMLInputElement} */ (document.getElementById("worldHour")),
  worldMinute: /** @type {HTMLInputElement} */ (document.getElementById("worldMinute")),
  worldWeatherSelect: /** @type {HTMLSelectElement} */ (document.getElementById("worldWeatherSelect")),
  housePointsGrid: /** @type {HTMLElement} */ (document.getElementById("housePointsGrid")),
  announceText: /** @type {HTMLInputElement} */ (document.getElementById("announceText")),
  quickSpawnGrid: /** @type {HTMLElement} */ (document.getElementById("quickSpawnGrid")),
  quickSpawnMeta: /** @type {HTMLElement} */ (document.getElementById("quickSpawnMeta")),
  quickSpawnBtn: /** @type {HTMLButtonElement} */ (document.getElementById("quickSpawnBtn")),
  addSpellBtn: /** @type {HTMLButtonElement} */ (document.getElementById("addSpellBtn")),
  quickTpSelect: /** @type {HTMLSelectElement} */ (document.getElementById("quickTpSelect")),
};

/** Itens exibidos na grade rapida do dashboard. */
const quickState = {
  items: /** @type {any[]} */ ([]),
  qty: /** @type {Map<string, number>} */ (new Map()),
  loaded: false,
};

/**
 * @param {Record<string, unknown>} payload
 */
function sendAction(payload) {
  callEvent("hcrp-admin:action", JSON.stringify(payload));
}

/**
 * @returns {number|null}
 */
function currentTargetId() {
  const val = Number(el.targetSelect.value);
  if (Number.isInteger(val) && val > 0) return val;
  return uiState.snapshot?.target?.id ?? uiState.snapshot?.adminId ?? null;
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

/**
 * @param {string} hex
 * @returns {{ r: number, g: number, b: number }}
 */
function hexToRgb01(hex) {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return {
    r: Number((((num >> 16) & 255) / 255).toFixed(3)),
    g: Number((((num >> 8) & 255) / 255).toFixed(3)),
    b: Number(((num & 255) / 255).toFixed(3)),
  };
}

/**
 * @param {string} title
 * @param {string} sub
 * @param {HTMLElement[]} buttons
 * @returns {HTMLElement}
 */
function makeRow(title, sub, buttons = []) {
  const row = document.createElement("div");
  row.className = "list-item";

  const main = document.createElement("div");
  main.className = "list-main";
  const t = document.createElement("div");
  t.className = "list-title";
  t.textContent = title;
  const s = document.createElement("div");
  s.className = "list-sub";
  s.textContent = sub;
  main.append(t, s);

  const actions = document.createElement("div");
  actions.className = "list-actions";
  for (const btn of buttons) actions.append(btn);

  row.append(main, actions);
  return row;
}

/**
 * @param {string} label
 * @param {string} cls
 * @param {() => void} onClick
 * @returns {HTMLButtonElement}
 */
function makeBtn(label, cls, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = `btn btn-xs ${cls}`;
  b.textContent = label;
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

function renderTargetHeader() {
  const snap = uiState.snapshot;
  if (!snap) return;

  const opts = document.createDocumentFragment();
  for (const p of snap.players) {
    const opt = document.createElement("option");
    opt.value = String(p.id);
    const house = HOUSE_PT[p.house] || p.house;
    opt.textContent = `#${p.id} ${p.nickname} (${house})${p.admin ? " [Admin]" : ""}`;
    opts.append(opt);
  }
  el.targetSelect.replaceChildren(opts);

  const desiredId = uiState.selectedTargetId ?? snap.target?.id ?? snap.adminId;
  el.targetSelect.value = String(desiredId);

  const t = snap.target;
  if (!t) return;
  uiState.selectedTargetId = t.id;

  el.targetName.textContent = t.nickname;
  el.targetHouseBadge.textContent = HOUSE_PT[t.house] || t.house;
  el.targetIdMeta.textContent = `#${t.id}`;
  el.targetGalleonsMeta.textContent = String(t.galleons);
  el.targetHealthMeta.textContent = t.vitals ? `${Math.round(t.vitals.hp)} / ${Math.round(t.vitals.max)}` : "—";
  el.targetMapMeta.textContent = `${t.areaId || "Overland"} (W${t.virtualWorld})`;
  el.targetPosMeta.textContent = t.position
    ? `${Math.round(t.position.x)}, ${Math.round(t.position.y)}, ${Math.round(t.position.z)}`
    : "—";

  el.moneyBalance.textContent = String(t.galleons);
  if (el.resetHouseBtn) {
    // Sem casa nao ha o que resetar: o jogador ja pode fazer a cerimonia.
    el.resetHouseBtn.disabled = !HOUSE_PT[t.house] || t.house === "Unaffiliated";
  }
  el.broomTierSelect.value = String(t.broomUpgradeTier ?? 1);
  el.broomSpeedInput.value = String(t.broomSpeedMultiplier ?? 1);

  const invuln = Boolean(t.invulnerable);
  el.invulnOnBtn.classList.toggle("is-on", invuln);
  el.invulnOffBtn.classList.toggle("is-on", !invuln);

  // Teleporte rapido: lugares salvos e jogadores online.
  const tpFrag = document.createDocumentFragment();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Escolher coordenadas / jogador";
  tpFrag.append(placeholder);

  const playerGroup = document.createElement("optgroup");
  playerGroup.label = "Jogadores";
  for (const p of snap.players) {
    if (p.id === snap.adminId) continue;
    const opt = document.createElement("option");
    opt.value = `p:${p.id}`;
    opt.textContent = p.nickname;
    playerGroup.append(opt);
  }
  if (playerGroup.children.length > 0) tpFrag.append(playerGroup);

  const warpGroup = document.createElement("optgroup");
  warpGroup.label = "Locais salvos";
  for (const w of snap.warps || []) {
    const opt = document.createElement("option");
    opt.value = `w:${w.id}`;
    opt.textContent = w.name;
    warpGroup.append(opt);
  }
  if (warpGroup.children.length > 0) tpFrag.append(warpGroup);

  el.quickTpSelect.replaceChildren(tpFrag);
}

/**
 * Icone generico por tipo de item da grade rapida.
 * @param {string} kind
 * @returns {string}
 */
function quickIconSvg(kind) {
  const icons = {
    mount: '<path d="M4 16 19 5M17 4l3 1-1 3M4 16l-1 4 4-1" /><path d="M8 12l2 2M12 8l2 2" />',
    gear: '<path d="M9 4 4 8l2 12h12l2-12-5-4-3 2-3-2Z" /><path d="M9 9h6" />',
    tool: '<path d="M5 4h14l-2 16H7L5 4Z" /><path d="M8 8h8M8 12h8M8 16h5" />',
    item: '<path d="M10 3h4M10.5 3v5.2L6.6 17.4a2 2 0 0 0 1.8 2.9h7.2a2 2 0 0 0 1.8-2.9L13.5 8.2V3" /><path d="M8.4 14h7.2" />',
  };
  const body = icons[kind] || icons.item;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4">${body}</svg>`;
}

/**
 * Desenha a grade rapida de itens do dashboard.
 */
function renderQuickSpawn() {
  if (!el.quickSpawnGrid) return;

  if (quickState.items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-note";
    empty.textContent = quickState.loaded
      ? "Nenhum item disponível no catálogo."
      : "Carregando catálogo de itens...";
    el.quickSpawnGrid.replaceChildren(empty);
    el.quickSpawnMeta.textContent = "";
    return;
  }

  const frag = document.createDocumentFragment();
  let total = 0;

  for (const item of quickState.items) {
    const current = quickState.qty.get(item.itemId) ?? 1;
    quickState.qty.set(item.itemId, current);
    total += current;

    const tile = document.createElement("div");
    tile.className = "quick-tile";

    const art = document.createElement("span");
    art.className = "tile-art";
    art.innerHTML = quickIconSvg(item.kind);

    const name = document.createElement("span");
    name.className = "tile-name";
    name.textContent = item.displayName || item.itemId;
    name.title = `${item.itemId} (${item.kindLabel || item.kind})`;

    const controls = document.createElement("span");
    controls.className = "tile-controls";

    const minus = document.createElement("button");
    minus.type = "button";
    minus.className = "tile-btn";
    minus.textContent = "−";
    minus.title = "Diminuir";
    minus.addEventListener("click", () => {
      const value = quickState.qty.get(item.itemId) ?? 1;
      quickState.qty.set(item.itemId, Math.max(0, value - 1));
      renderQuickSpawn();
    });

    const qty = document.createElement("span");
    qty.className = "tile-qty";
    qty.textContent = String(current);

    const plus = document.createElement("button");
    plus.type = "button";
    plus.className = "tile-btn";
    plus.textContent = "+";
    plus.title = "Aumentar";
    plus.addEventListener("click", () => {
      const value = quickState.qty.get(item.itemId) ?? 1;
      quickState.qty.set(item.itemId, Math.min(999, value + 1));
      renderQuickSpawn();
    });

    controls.append(minus, qty, plus);
    tile.append(art, name, controls);
    frag.append(tile);
  }

  el.quickSpawnGrid.replaceChildren(frag);
  el.quickSpawnMeta.textContent = `${quickState.items.length} itens • ${total} no total`;
}

function renderPlayersTab() {
  const snap = uiState.snapshot;
  if (!snap) return;

  el.playerCount.textContent = String(snap.players.length);
  const filter = el.playerSearch.value.trim().toLowerCase();
  const frag = document.createDocumentFragment();

  for (const p of snap.players) {
    const nick = (p.nickname || "").toLowerCase();
    if (filter && !nick.includes(filter) && !String(p.id).includes(filter)) continue;

    const row = document.createElement("div");
    row.className = "list-item player-row is-clickable";
    if (p.id === snap.target?.id) row.classList.add("is-selected");
    if (p.dead) row.classList.add("is-dead");

    const main = document.createElement("div");
    main.className = "list-main";
    const title = document.createElement("div");
    title.className = "list-title";
    title.textContent = p.nickname + (p.admin ? " [Admin]" : "");
    const sub = document.createElement("div");
    sub.className = "list-sub";
    sub.textContent = `ID: ${p.id} • ${HOUSE_PT[p.house] || p.house}`;
    main.append(title, sub);

    const status = document.createElement("div");
    status.className = "player-status";
    const hp = document.createElement("span");
    hp.className = "hp-line";
    hp.textContent = p.dead
      ? "Abatido"
      : p.vitals
        ? `HP: ${Math.round(p.vitals.hp)}/${Math.round(p.vitals.max)}`
        : "HP: —";
    const area = document.createElement("span");
    area.className = "area-line";
    area.textContent = p.areaId || "Overland";
    status.append(hp, area);

    row.append(main, status);
    row.addEventListener("click", () => {
      uiState.selectedTargetId = p.id;
      sendAction({ action: "getSnapshot", targetId: p.id });
    });
    frag.append(row);
  }

  el.playersList.replaceChildren(frag);
  renderQuickSpawn();
}

function renderNativeCatalog() {
  const frag = document.createDocumentFragment();
  el.catalogMeta.textContent = `Exibindo ${uiState.catalogItems.length} resultado(s) de ${uiState.catalogTotal || uiState.snapshot?.nativeCatalogTotal || 0} itens que podem ser dados ao jogador.`;

  if (uiState.catalogItems.length === 0) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "Nenhum item encontrado para essa busca.";
    el.nativeCatalogList.replaceChildren(empty);
    return;
  }

  for (const item of uiState.catalogItems) {
    const sub = `${item.kindLabel || item.kind} • ID: ${item.itemId} • max: ${item.maxStack}`;
    const btn = makeBtn("Dar ao alvo", "btn-gold", () => {
      const count = Math.max(1, Math.trunc(Number(el.nativeCountInput.value) || 1));
      sendAction({
        action: "nativeItem",
        op: "give",
        targetId: currentTargetId(),
        itemId: item.itemId,
        count,
        identified: el.nativeIdentifiedCheck.checked,
        equipped: el.nativeEquippedCheck.checked,
      });
    });
    frag.append(makeRow(item.displayName || item.itemId, sub, [btn]));
  }

  el.nativeCatalogList.replaceChildren(frag);
}

function renderItemsTab() {
  const snap = uiState.snapshot;
  if (!snap) return;

  // Catalogo RP
  const rpFrag = document.createDocumentFragment();
  for (const item of snap.rpCatalog || []) {
    const btn = makeBtn("Dar RP", "btn-gold", () => {
      const qty = Math.max(1, Math.trunc(Number(el.rpCountInput.value) || 1));
      sendAction({
        action: "rpItem",
        op: "give",
        targetId: currentTargetId(),
        itemId: item.id,
        quantity: qty,
      });
    });
    rpFrag.append(makeRow(`${item.name} (${item.id})`, `${item.category} • ${item.price} galeoes`, [btn]));
  }
  el.rpCatalogList.replaceChildren(rpFrag);

  // Inventario RP do alvo
  const t = snap.target;
  const targetRpFrag = document.createDocumentFragment();
  if (!t || t.rpItems.length === 0) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "Nenhum item RP no perfil do alvo.";
    el.targetRpItemsList.replaceChildren(p);
  } else {
    for (const item of t.rpItems) {
      targetRpFrag.append(
        makeRow(`${item.name} x${item.quantity}`, `ID: ${item.id}`, [
          makeBtn("-1", "btn-ghost", () => {
            sendAction({ action: "rpItem", op: "remove", targetId: t.id, itemId: item.id, quantity: 1 });
          }),
          makeBtn("Remover Tudo", "btn-danger", () => {
            sendAction({ action: "rpItem", op: "remove", targetId: t.id, itemId: item.id, quantity: item.quantity });
          }),
        ])
      );
    }
    el.targetRpItemsList.replaceChildren(targetRpFrag);
  }

  // Inventario Nativo do alvo
  const targetNatFrag = document.createDocumentFragment();
  if (!t || t.nativeItems.length === 0) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "Nenhum item nativo registrado nesta sessao do alvo.";
    el.targetNativeItemsList.replaceChildren(p);
  } else {
    for (const row of t.nativeItems) {
      const btns = [];
      if (row.kind === "gear" && !row.equipped) {
        btns.push(
          makeBtn("Equipar", "btn-green", () => {
            sendAction({
              action: "nativeItem",
              op: "equip",
              targetId: t.id,
              itemId: row.itemId,
              variation: row.variation,
            });
          })
        );
      }
      btns.push(
        makeBtn("-1", "btn-ghost", () => {
          sendAction({
            action: "nativeItem",
            op: "remove",
            targetId: t.id,
            itemId: row.itemId,
            count: 1,
            variation: row.variation,
            unique: row.unique,
          });
        }),
        makeBtn("Remover", "btn-danger", () => {
          sendAction({
            action: "nativeItem",
            op: "remove",
            targetId: t.id,
            itemId: row.itemId,
            count: row.count,
            variation: row.variation,
            unique: row.unique,
          });
        })
      );

      const flags = [row.kindLabel || row.kind, row.holder, row.equipped ? "EQUIPADO" : ""]
        .filter(Boolean)
        .join(" • ");
      targetNatFrag.append(makeRow(`${row.displayName || row.itemId} x${row.count}`, `${flags} • ID: ${row.itemId}`, btns));
    }
    el.targetNativeItemsList.replaceChildren(targetNatFrag);
  }
}

function updateBeastColors() {
  const snap = uiState.snapshot;
  if (!snap) return;
  const species = el.beastSpeciesSelect.value;
  const info = (snap.beastCatalog || []).find((b) => b.id === species);
  const frag = document.createDocumentFragment();

  const randomOpt = document.createElement("option");
  randomOpt.value = "";
  randomOpt.textContent = "Aleatoria (padrao)";
  frag.append(randomOpt);

  for (const c of info?.colors || []) {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.effect ? `${c.id} (Especial)` : c.id;
    frag.append(opt);
  }
  el.beastColorSelect.replaceChildren(frag);
}

function renderCreaturesTab() {
  const snap = uiState.snapshot;
  if (!snap) return;

  if (el.beastSpeciesSelect.options.length === 0) {
    const bFrag = document.createDocumentFragment();
    for (const b of snap.beastCatalog || []) {
      const opt = document.createElement("option");
      opt.value = b.id;
      opt.textContent = b.mountable ? `${b.id} (Montavel)` : b.id;
      bFrag.append(opt);
    }
    el.beastSpeciesSelect.replaceChildren(bFrag);
    updateBeastColors();
  }

  if (el.npcPresetSelect.options.length === 0) {
    const nFrag = document.createDocumentFragment();
    for (const n of snap.npcPresets || []) {
      const opt = document.createElement("option");
      opt.value = n.id;
      opt.textContent = `[${n.category}] ${n.label} (${n.id})`;
      nFrag.append(opt);
    }
    el.npcPresetSelect.replaceChildren(nFrag);
  }

  const beasts = snap.activeBeasts || [];
  el.beastCount.textContent = String(beasts.length);
  const bListFrag = document.createDocumentFragment();
  for (const b of beasts) {
    bListFrag.append(
      makeRow(`${b.name} (#${b.id})`, `${b.species} • ${b.color} • ${b.life} • esc ${b.scale}x`, [
        makeBtn("TP", "btn-ghost", () => sendAction({ action: "manageEntity", kind: "beast", entityId: b.id, op: "tp" })),
        makeBtn("Reviver", "btn-green", () => sendAction({ action: "manageEntity", kind: "beast", entityId: b.id, op: "revive" })),
        makeBtn("Matar", "btn-ghost", () => sendAction({ action: "manageEntity", kind: "beast", entityId: b.id, op: "kill" })),
        makeBtn("Remover", "btn-danger", () => sendAction({ action: "manageEntity", kind: "beast", entityId: b.id, op: "destroy" })),
      ])
    );
  }
  el.activeBeastsList.replaceChildren(bListFrag);

  const npcs = snap.activeNpcs || [];
  el.npcCount.textContent = String(npcs.length);
  const nListFrag = document.createDocumentFragment();
  for (const n of npcs) {
    nListFrag.append(
      makeRow(`${n.enemyId} (#${n.id})`, `${n.disposition} • HP ${Math.round(n.health)}/${Math.round(n.maxHealth)} • esc ${n.scale}x`, [
        makeBtn("TP", "btn-ghost", () => sendAction({ action: "manageEntity", kind: "npc", entityId: n.id, op: "tp" })),
        makeBtn("Matar", "btn-ghost", () => sendAction({ action: "manageEntity", kind: "npc", entityId: n.id, op: "kill" })),
        makeBtn("Remover", "btn-danger", () => sendAction({ action: "manageEntity", kind: "npc", entityId: n.id, op: "destroy" })),
      ])
    );
  }
  el.activeNpcsList.replaceChildren(nListFrag);
}

function renderWandsTab() {
  const t = uiState.snapshot?.target;
  if (!t) return;

  const wand = t.wand || { equipped: false, style: "", styles: [] };
  el.currentWandBadge.textContent = `Atual: ${wand.style || "Padrao"} (${wand.equipped ? "Sacada" : "Guardada"})`;

  const filter = el.wandSearchInput.value.trim().toLowerCase();
  const styles = (wand.styles || []).filter((s) => !filter || s.toLowerCase().includes(filter));
  const frag = document.createDocumentFragment();

  if (styles.length === 0) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "Nenhum estilo de varinha disponivel ainda (aguarde o personagem carregar).";
    el.wandStylesList.replaceChildren(p);
    return;
  }

  for (const style of styles) {
    const isCurrent = style === wand.style;
    const row = makeRow(style, isCurrent ? "Em uso agora" : "DT_CustomWandStyle", [
      makeBtn(isCurrent ? "Aplicado" : "Aplicar", isCurrent ? "btn-green" : "btn-gold", () => {
        sendAction({ action: "wand", op: "setStyle", targetId: t.id, style });
      }),
    ]);
    if (isCurrent) row.classList.add("is-selected");
    frag.append(row);
  }
  el.wandStylesList.replaceChildren(frag);
}

function renderSpellsTab() {
  const snap = uiState.snapshot;
  const t = snap?.target;
  if (!snap || !t) return;

  const savedLocks = new Set(t.spells?.savedLockIds || []);
  el.bonusLoadoutsSelect.value = String(t.spells?.bonusLoadouts ?? 0);

  // Conjuntos ao vivo
  const live = t.spells?.live;
  const loadoutsFrag = document.createDocumentFragment();
  for (let i = 0; i < 4; i += 1) {
    const box = document.createElement("div");
    box.className = "loadout-box";
    const info = live?.loadouts?.find((l) => l.index === i);
    const title = document.createElement("strong");
    title.textContent = `Conjunto ${i + 1} (tecla F${i + 1})${live?.currentLoadout === i ? " — Ativo" : ""}`;
    const body = document.createElement("div");
    body.className = "muted";
    body.textContent = info
      ? info.slots.map((s, idx) => `[${idx + 1}] ${s || "vazio"}`).join(" | ")
      : "Sem leitura ainda";
    box.append(title, body);
    loadoutsFrag.append(box);
  }
  el.liveLoadoutsBox.replaceChildren(loadoutsFrag);

  // Catalogo de magias
  const filter = el.spellFilterInput.value.trim().toLowerCase();
  const spells = (snap.spellPresets || []).filter(
    (s) =>
      !filter ||
      s.label.toLowerCase().includes(filter) ||
      s.name.toLowerCase().includes(filter) ||
      s.category.toLowerCase().includes(filter)
  );

  // Onde cada magia esta agora (vindo do estado ao vivo do cliente).
  /** @type {Map<string, string[]>} */
  const spellPlaces = new Map();
  for (const info of live?.loadouts || []) {
    info.slots.forEach((name, idx) => {
      if (!name) return;
      const key = String(name).toLowerCase();
      const list = spellPlaces.get(key) || [];
      list.push(`tecla ${idx + 1} (conj. ${info.index + 1})`);
      spellPlaces.set(key, list);
    });
  }

  const frag = document.createDocumentFragment();
  for (const spell of spells) {
    const unlocked = savedLocks.has(spell.lockId);
    const places = spellPlaces.get(spell.name.toLowerCase());
    const sub = `${spell.category} • ${spell.lockId}${unlocked ? " • Liberado" : ""}${
      places ? ` • JA NA ${places.join(" e ")}` : ""
    }${spell.category === "Imperdoaveis" ? " • SO FUNCIONA COM ALVO TRAVADO (Caps Lock)" : ""}`;

    const row = makeRow(`${spell.label} (${spell.name})`, sub, []);
    const actions = /** @type {HTMLElement} */ (row.querySelector(".list-actions"));

    /** Mostra o interruptor de liberacao e o botao de escolher tecla. */
    const showDefaultButtons = () => {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = `pill-toggle${unlocked ? " is-on" : ""}`;
      toggle.title = unlocked ? "Bloquear magia" : "Liberar magia";
      toggle.setAttribute("aria-pressed", String(unlocked));
      const toggleLabel = document.createElement("span");
      toggleLabel.textContent = unlocked ? "Liberada" : "Bloqueada";
      toggle.append(toggleLabel);
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        sendAction({
          action: "spell",
          op: unlocked ? "lock" : "unlock",
          targetId: t.id,
          lockId: spell.lockId,
        });
      });

      const add = document.createElement("button");
      add.type = "button";
      add.className = "btn-square";
      add.textContent = "+";
      add.title = "Escolher tecla (1–4)";
      add.addEventListener("click", (e) => {
        e.stopPropagation();
        showKeyPicker();
      });

      actions.replaceChildren(toggle, add);
    };

    /** Pede para o admin escolher a tecla (1-4) onde a magia vai ficar. */
    function showKeyPicker() {
      uiState.pendingSpellKey = spell.name;
      setToast(`Escolha a tecla de ${spell.label}: aperte 1, 2, 3 ou 4 (ou clique num botao).`);
      const pick = document.createDocumentFragment();
      SPELL_KEY_LABELS.forEach((label, slot) => {
        pick.append(makeBtn(label, "btn-gold", () => assignSpellToSlot(spell.name, slot)));
      });
      pick.append(
        makeBtn("Cancelar", "btn-ghost", () => {
          uiState.pendingSpellKey = null;
          showDefaultButtons();
        })
      );
      actions.replaceChildren(pick);
    }

    showDefaultButtons();
    frag.append(row);
  }
  el.spellCatalogList.replaceChildren(frag);
}

/**
 * Libera a magia, coloca no conjunto escolhido e ativa esse conjunto.
 * @param {string} spellName
 * @param {number} slot 0-3 (teclas 1-4)
 */
function assignSpellToSlot(spellName, slot) {
  uiState.pendingSpellKey = null;
  const loadoutIndex = Number(el.spellLoadoutSelect.value);
  sendAction({
    action: "spell",
    op: "setSlot",
    targetId: currentTargetId(),
    loadoutIndex,
    slot,
    spellName,
  });
  setToast(
    `${spellName} colocada na tecla ${slot + 1} do Conjunto ${loadoutIndex + 1}. ` +
      `Feche o painel (F5) e aperte ${slot + 1} no jogo para usar.`,
    "ok"
  );
  renderSpellsTab();
}

function renderTeleportAndWorldTab() {
  const snap = uiState.snapshot;
  if (!snap) return;

  if (el.worldWeatherSelect.options.length === 0) {
    const wFrag = document.createDocumentFragment();
    for (const w of snap.world?.weatherOptions || []) {
      const opt = document.createElement("option");
      opt.value = w;
      opt.textContent = w;
      wFrag.append(opt);
    }
    el.worldWeatherSelect.replaceChildren(wFrag);
  }
  if (snap.world?.weather) {
    el.worldWeatherSelect.value = snap.world.weather;
  }

  // Warps
  const warpFrag = document.createDocumentFragment();
  for (const w of snap.warps || []) {
    const btns = [
      makeBtn("Ir", "btn-gold", () => {
        sendAction({ action: "teleport", op: "warp", targetId: snap.adminId, warpId: w.id });
      }),
      makeBtn("Enviar Alvo", "btn-ghost", () => {
        sendAction({ action: "teleport", op: "warp", targetId: currentTargetId(), warpId: w.id });
      }),
    ];
    if (w.id !== "hogwarts_spawn") {
      btns.push(
        makeBtn("Excluir", "btn-danger", () => {
          sendAction({ action: "teleport", op: "deleteWarp", warpId: w.id });
        })
      );
    }
    warpFrag.append(makeRow(w.name, `(${w.x}, ${w.y}, ${w.z}) • ${w.areaId}`, btns));
  }
  el.warpsList.replaceChildren(warpFrag);

  // Pontos das casas
  const hpFrag = document.createDocumentFragment();
  const points = snap.world?.housePoints || {};
  for (const house of ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"]) {
    const card = document.createElement("div");
    card.className = "house-point-card";
    const title = document.createElement("strong");
    title.textContent = `${HOUSE_PT[house]}: ${points[house] ?? 0} pts`;
    const row = document.createElement("div");
    row.className = "chip-row";
    for (const delta of [-50, -10, 10, 50]) {
      row.append(
        makeBtn(delta > 0 ? `+${delta}` : String(delta), delta > 0 ? "btn-green" : "btn-danger", () => {
          sendAction({ action: "world", op: "housePoints", house, delta });
        })
      );
    }
    card.append(title, row);
    hpFrag.append(card);
  }
  el.housePointsGrid.replaceChildren(hpFrag);
}

function renderAll() {
  renderTargetHeader();
  renderPlayersTab();
  renderItemsTab();
  renderCreaturesTab();
  renderWandsTab();
  renderSpellsTab();
  renderTeleportAndWorldTab();
}

// ---------------------------------------------------------------------------
// Navegacao e Eventos da UI
// ---------------------------------------------------------------------------

/**
 * Ativa uma aba do painel.
 * @param {string} tab
 */
function setActiveTab(tab) {
  uiState.activeTab = tab;

  for (const b of Array.from(document.querySelectorAll(".nav-btn"))) {
    b.classList.toggle("is-active", b.getAttribute("data-tab") === tab);
  }
  for (const pane of Array.from(document.querySelectorAll(".tab-pane"))) {
    pane.classList.toggle("is-active", pane.getAttribute("data-pane") === tab);
  }
  if (tab === "items" && uiState.catalogItems.length === 0) {
    uiState.catalogRequest = "detail";
    sendAction({ action: "catalogSearch", query: "", kind: "all" });
  }
}

for (const btn of Array.from(document.querySelectorAll(".nav-btn"))) {
  btn.addEventListener("click", () => {
    setActiveTab(btn.getAttribute("data-tab") || "players");
  });
}

el.addSpellBtn.addEventListener("click", () => {
  setActiveTab("spells");
  el.customSpellInput.focus();
});

el.quickTpSelect.addEventListener("change", () => {
  const value = el.quickTpSelect.value;
  el.quickTpSelect.value = "";
  if (!value) return;

  const [kind, id] = value.split(":");
  if (kind === "p") {
    sendAction({ action: "teleport", op: "toPlayer", targetId: Number(id) });
  } else if (kind === "w") {
    sendAction({
      action: "teleport",
      op: "warp",
      targetId: uiState.snapshot?.adminId,
      warpId: id,
    });
  }
});

el.quickSpawnBtn.addEventListener("click", () => {
  const targetId = currentTargetId();
  if (!targetId) {
    setToast("Selecione um jogador alvo antes de spawnar.", "err");
    return;
  }

  let sent = 0;
  for (const item of quickState.items) {
    const count = quickState.qty.get(item.itemId) ?? 0;
    if (count <= 0) continue;
    sendAction({
      action: "nativeItem",
      op: "give",
      targetId,
      itemId: item.itemId,
      count,
      identified: true,
      equipped: false,
    });
    sent += 1;
  }

  if (sent === 0) {
    setToast("Ajuste a quantidade de pelo menos um item.", "err");
    return;
  }
  setToast(`Spawnando ${sent} tipo(s) de item no alvo.`, "ok");
});

for (const sub of Array.from(document.querySelectorAll(".subtab"))) {
  sub.addEventListener("click", () => {
    const src = sub.getAttribute("data-item-source") || "native";
    uiState.itemSource = src;
    for (const s of Array.from(document.querySelectorAll(".subtab"))) {
      s.classList.toggle("is-active", s === sub);
    }
    el.nativeCatalogPane.hidden = src !== "native";
    el.rpCatalogPane.hidden = src !== "rp";
  });
}

el.playerSearch.addEventListener("input", renderPlayersTab);

el.targetSelect.addEventListener("change", () => {
  const id = Number(el.targetSelect.value);
  uiState.selectedTargetId = id;
  sendAction({ action: "getSnapshot", targetId: id });
});

el.selectSelfBtn.addEventListener("click", () => {
  if (!uiState.snapshot) return;
  uiState.selectedTargetId = uiState.snapshot.adminId;
  sendAction({ action: "getSnapshot", targetId: uiState.snapshot.adminId });
});

el.refreshBtn.addEventListener("click", () => {
  sendAction({ action: "getSnapshot", targetId: currentTargetId() });
});

el.closeBtn.addEventListener("click", () => callEvent("hcrp-admin:close", null));

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    callEvent("hcrp-admin:close", null);
  }
});

// Dinheiro
document.getElementById("moneyGiveBtn")?.addEventListener("click", () => {
  sendAction({ action: "money", op: "give", targetId: currentTargetId(), amount: Number(el.moneyAmount.value) });
});
document.getElementById("moneyRemoveBtn")?.addEventListener("click", () => {
  sendAction({ action: "money", op: "remove", targetId: currentTargetId(), amount: Number(el.moneyAmount.value) });
});
document.getElementById("moneySetBtn")?.addEventListener("click", () => {
  sendAction({ action: "money", op: "set", targetId: currentTargetId(), amount: Number(el.moneyAmount.value) });
});
for (const chip of Array.from(document.querySelectorAll(".money-quick"))) {
  chip.addEventListener("click", () => {
    sendAction({
      action: "money",
      op: chip.getAttribute("data-op"),
      targetId: currentTargetId(),
      amount: Number(chip.getAttribute("data-val")),
    });
  });
}

// Modificadores de jogador
document.getElementById("healBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "heal", targetId: currentTargetId() }));
document.getElementById("killBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "kill", targetId: currentTargetId() }));
document.getElementById("invulnOnBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "invuln", targetId: currentTargetId(), value: true }));
document.getElementById("invulnOffBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "invuln", targetId: currentTargetId(), value: false }));
// Resetar casa: dois cliques (o segundo confirma em ate 4 s). O jogador volta a ficar
// sem casa e precisa refazer a cerimonia do Chapeu Seletor.
/** @type {any} */
let resetHouseTimer = null;
el.resetHouseBtn?.addEventListener("click", () => {
  const button = /** @type {HTMLButtonElement} */ (el.resetHouseBtn);
  if (resetHouseTimer === null) {
    button.textContent = "Confirmar reset";
    resetHouseTimer = setTimeout(() => {
      resetHouseTimer = null;
      button.textContent = "Resetar casa";
    }, 4000);
    return;
  }
  clearTimeout(resetHouseTimer);
  resetHouseTimer = null;
  button.textContent = "Resetar casa";
  sendAction({ action: "playerMod", op: "resetHouse", targetId: currentTargetId() });
});
document.getElementById("setBroomTierBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "broomTier", targetId: currentTargetId(), value: Number(el.broomTierSelect.value) }));
document.getElementById("setBroomSpeedBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "broomSpeed", targetId: currentTargetId(), value: Number(el.broomSpeedInput.value) }));
document.getElementById("gearZeroBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "gearMult", targetId: currentTargetId(), value: 0 }));
document.getElementById("gearFullBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "gearMult", targetId: currentTargetId(), value: 1 }));
document.getElementById("traitsOffBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "gearTraits", targetId: currentTargetId(), value: false }));
document.getElementById("traitsOnBtn")?.addEventListener("click", () => sendAction({ action: "playerMod", op: "gearTraits", targetId: currentTargetId(), value: true }));

// Itens
function triggerCatalogSearch() {
  uiState.catalogRequest = "detail";
  sendAction({ action: "catalogSearch", query: el.catalogQuery.value, kind: el.catalogKind.value });
}
document.getElementById("catalogSearchBtn")?.addEventListener("click", triggerCatalogSearch);
el.catalogKind.addEventListener("change", triggerCatalogSearch);
el.catalogQuery.addEventListener("keydown", (e) => {
  if (e.key === "Enter") triggerCatalogSearch();
});

document.getElementById("giveManualNativeBtn")?.addEventListener("click", () => {
  sendAction({
    action: "nativeItem",
    op: "give",
    targetId: currentTargetId(),
    itemId: el.manualNativeId.value,
    count: Math.max(1, Math.trunc(Number(el.nativeCountInput.value) || 1)),
    identified: el.nativeIdentifiedCheck.checked,
    equipped: el.nativeEquippedCheck.checked,
  });
});

document.getElementById("clearRpItemsBtn")?.addEventListener("click", () => {
  sendAction({ action: "rpItem", op: "clearAll", targetId: currentTargetId() });
});
document.getElementById("clearNativeItemsBtn")?.addEventListener("click", () => {
  sendAction({ action: "nativeItem", op: "clear", targetId: currentTargetId() });
});

// Criaturas & NPCs
el.beastSpeciesSelect.addEventListener("change", updateBeastColors);
document.getElementById("spawnBeastBtn")?.addEventListener("click", () => {
  sendAction({
    action: "spawnCreature",
    kind: "beast",
    species: el.beastSpeciesSelect.value,
    color: el.beastColorSelect.value,
    name: el.beastNameInput.value,
    scale: Number(el.beastScaleInput.value) || 1,
    capturable: el.beastCapturableCheck.checked,
  });
});
document.getElementById("spawnNpcBtn")?.addEventListener("click", () => {
  const enemyId = el.npcCustomIdInput.value.trim() || el.npcPresetSelect.value;
  sendAction({
    action: "spawnCreature",
    kind: "npc",
    enemyId,
    disposition: el.npcDispositionSelect.value,
    scale: Number(el.npcScaleInput.value) || 1,
    maxHealth: Number(el.npcHealthInput.value) || 0,
    followAdmin: el.npcFollowCheck.checked,
  });
});
document.getElementById("clearBeastsBtn")?.addEventListener("click", () => sendAction({ action: "manageEntity", kind: "beast", op: "clearAll" }));
document.getElementById("clearNpcsBtn")?.addEventListener("click", () => sendAction({ action: "manageEntity", kind: "npc", op: "clearAll" }));

// Varinhas
el.wandSearchInput.addEventListener("input", renderWandsTab);
document.getElementById("wandEquipBtn")?.addEventListener("click", () => sendAction({ action: "wand", op: "equip", targetId: currentTargetId() }));
document.getElementById("wandUnequipBtn")?.addEventListener("click", () => sendAction({ action: "wand", op: "unequip", targetId: currentTargetId() }));
document.getElementById("applyWandColorBtn")?.addEventListener("click", () => {
  sendAction({ action: "wand", op: "setGlow", targetId: currentTargetId(), color: hexToRgb01(el.wandColorPicker.value) });
});
document.getElementById("clearWandColorBtn")?.addEventListener("click", () => {
  sendAction({ action: "wand", op: "clearGlow", targetId: currentTargetId() });
});
for (const preset of Array.from(document.querySelectorAll(".glow-preset"))) {
  preset.addEventListener("click", () => {
    const hex = preset.getAttribute("data-hex") || "#ffffff";
    el.wandColorPicker.value = hex;
    sendAction({ action: "wand", op: "setGlow", targetId: currentTargetId(), color: hexToRgb01(hex) });
  });
}

// Magias
el.spellFilterInput.addEventListener("input", renderSpellsTab);

// Com a escolha de tecla aberta, apertar 1-4 no teclado ja coloca a magia.
window.addEventListener("keydown", (e) => {
  const pending = uiState.pendingSpellKey;
  if (!pending) return;
  if (!/^[1-4]$/.test(e.key)) return;
  e.preventDefault();
  assignSpellToSlot(pending, Number(e.key) - 1);
});
document.getElementById("unlockAllSpellsBtn")?.addEventListener("click", () => sendAction({ action: "spell", op: "unlockAll", targetId: currentTargetId() }));
document.getElementById("lockAllSpellsBtn")?.addEventListener("click", () => sendAction({ action: "spell", op: "lockAll", targetId: currentTargetId() }));
document.getElementById("applyBonusLoadoutsBtn")?.addEventListener("click", () => {
  sendAction({ action: "spell", op: "setBonusLoadouts", targetId: currentTargetId(), bonusLoadouts: Number(el.bonusLoadoutsSelect.value) });
});
document.getElementById("activateLoadoutBtn")?.addEventListener("click", () => {
  sendAction({
    action: "spell",
    op: "activateLoadout",
    targetId: currentTargetId(),
    loadoutIndex: Number(el.spellLoadoutSelect.value),
  });
});
document.getElementById("clearSlotBtn")?.addEventListener("click", () => {
  sendAction({
    action: "spell",
    op: "setSlot",
    targetId: currentTargetId(),
    loadoutIndex: Number(el.spellLoadoutSelect.value),
    slot: Number(el.spellSlotSelect.value),
    spellName: null,
  });
});
document.getElementById("unlockCustomSpellBtn")?.addEventListener("click", () => {
  sendAction({ action: "spell", op: "unlock", targetId: currentTargetId(), lockId: el.customSpellInput.value });
});
document.getElementById("lockCustomSpellBtn")?.addEventListener("click", () => {
  sendAction({ action: "spell", op: "lock", targetId: currentTargetId(), lockId: el.customSpellInput.value });
});

// Teleporte & Mundo
document.getElementById("tpToTargetBtn")?.addEventListener("click", () => sendAction({ action: "teleport", op: "toPlayer", targetId: currentTargetId() }));
document.getElementById("bringTargetBtn")?.addEventListener("click", () => sendAction({ action: "teleport", op: "bringPlayer", targetId: currentTargetId() }));
document.getElementById("copyMyCoordsBtn")?.addEventListener("click", () => {
  const pos = uiState.snapshot?.adminPosition;
  if (pos) {
    el.tpX.value = String(Math.round(pos.x));
    el.tpY.value = String(Math.round(pos.y));
    el.tpZ.value = String(Math.round(pos.z));
    el.tpYaw.value = String(Math.round(uiState.snapshot?.adminYaw || 0));
  }
});
document.getElementById("tpCoordsBtn")?.addEventListener("click", () => {
  sendAction({
    action: "teleport",
    op: "coords",
    targetId: currentTargetId(),
    x: Number(el.tpX.value),
    y: Number(el.tpY.value),
    z: Number(el.tpZ.value),
    yaw: Number(el.tpYaw.value),
  });
});
document.getElementById("saveWarpBtn")?.addEventListener("click", () => {
  sendAction({ action: "teleport", op: "saveWarp", name: el.newWarpName.value });
  el.newWarpName.value = "";
});
document.getElementById("setTimeBtn")?.addEventListener("click", () => {
  sendAction({ action: "world", op: "time", hour: Number(el.worldHour.value), minute: Number(el.worldMinute.value) });
});
document.getElementById("setWeatherBtn")?.addEventListener("click", () => {
  sendAction({ action: "world", op: "weather", weather: el.worldWeatherSelect.value });
});
document.getElementById("sendAnnounceBtn")?.addEventListener("click", () => {
  sendAction({ action: "world", op: "announce", text: el.announceText.value });
  el.announceText.value = "";
});

// ---------------------------------------------------------------------------
// Eventos vindos do client.js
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
  const items = Array.isArray(payload.items) ? payload.items : [];

  if (uiState.catalogRequest === "quick") {
    quickState.items = items.slice(0, 6);
    quickState.qty.clear();
    quickState.loaded = true;
    renderQuickSpawn();
    uiState.catalogRequest = null;
    return;
  }

  uiState.catalogItems = items;
  uiState.catalogTotal = Number(payload.totalCatalog) || uiState.catalogItems.length;
  renderNativeCatalog();
});

window.addEventListener("hcrp-admin:actionResult", (event) => {
  const payload = /** @type {CustomEvent} */ (event).detail;
  if (!payload || typeof payload !== "object") return;
  setToast(String(payload.message || ""), payload.ok ? "ok" : "err");
});

callEvent("hcrp-admin:ready", null);

// Grade rapida do dashboard: primeiros itens do catalogo nativo.
uiState.catalogRequest = "quick";
sendAction({ action: "catalogSearch", query: "", kind: "all" });
