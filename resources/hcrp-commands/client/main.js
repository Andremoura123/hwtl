/**
 * hcrp-commands (cliente)
 * ------------------------------------------------------------------
 * A montaria da vassoura e nativa do cliente. O servidor apenas avisa
 * quando o jogador pede /vassoura; aqui chamamos a API Broom.
 */

const RESOURCE_NAME = "hcrp-commands";

/**
 * Monta/desmonta a vassoura. Com broomId (ex.: BroomAeromancer), equipa essa
 * vassoura antes de montar; sem ele, usa a que estiver equipada.
 * @param {string} [broomId]
 */
function toggleBroom(broomId = "") {
  try {
    const state = Broom.state();

    if (state.mountedOrTransitioning === true) {
      const dismounted = Broom.dismount(false);
      Game.notify(dismounted ? "Voce desmontou da vassoura." : "Aguarde a transicao da vassoura terminar.");
      return;
    }

    if (state.mountedOrTransitioning === null) {
      Game.notify("Aguarde a vassoura terminar a transicao.");
      return;
    }

    const inventory = Broom.inventory();
    if (!inventory) {
      Game.notify("Nao foi possivel ler o inventario de vassouras.");
      return;
    }

    if (inventory.total <= 0) {
      Game.notify("Voce ainda nao tem uma vassoura.");
      return;
    }

    if (broomId && inventory.equippedId !== broomId) {
      const owned = inventory.stored.some((entry) => entry.itemId === broomId);
      if (!owned) {
        Game.notify("Essa vassoura ainda nao chegou ao seu inventario do jogo. Tente de novo em instantes.");
        return;
      }
      if (!Broom.equip(broomId)) {
        Game.notify("Nao foi possivel equipar essa vassoura agora.");
        return;
      }
    } else if (!inventory.equippedId) {
      const equipped = Broom.equip();
      if (equipped === null) {
        Game.notify("Nao foi possivel equipar sua vassoura.");
        return;
      }
      if (!equipped) {
        Game.notify("Sua vassoura nao pode ser equipada agora.");
        return;
      }
    }

    const mounted = Broom.mount();
    Game.notify(mounted ? "Voce chamou sua vassoura." : "Nao foi possivel montar a vassoura agora.");
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao alternar a vassoura.`, error);
    Game.notify("Nao foi possivel montar a vassoura agora.");
  }
}

Events.on("hcrp-commands:broom", () => toggleBroom());

/**
 * Chama ou dispensa uma montaria voadora nativa (hipogrifo, testralio...).
 * @param {string} mountId Id nativo (ex.: HippogriffMount); vazio usa a equipada.
 * @param {string} name
 */
function toggleFlyingMount(mountId, name) {
  try {
    if (FlyingMount.isMounted() || FlyingMount.summoning()) {
      const dismounted = FlyingMount.dismount(false);
      Game.notify(dismounted ? `Voce dispensou ${name}.` : "Aguarde a transicao terminar.");
      return;
    }

    const inventory = FlyingMount.inventory();
    if (!inventory || inventory.total <= 0) {
      Game.notify(`${name} ainda nao esta disponivel na sua conta do jogo.`);
      return;
    }

    if (mountId && inventory.equippedId !== mountId) {
      const inStorage = inventory.stored.some((entry) => entry.itemId === mountId);
      if (!inStorage && inventory.equippedId !== mountId) {
        Game.notify(`${name} ainda nao esta disponivel na sua conta do jogo.`);
        return;
      }
      if (!FlyingMount.equip(mountId)) {
        Game.notify(`Nao foi possivel preparar ${name} agora.`);
        return;
      }
    }

    Game.notify(FlyingMount.mount() ? `Voce chamou ${name}.` : `Nao foi possivel montar ${name} agora.`);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao alternar a montaria.`, error);
    Game.notify("Nao foi possivel usar a montaria agora.");
  }
}

// Item de montaria usado no inventario (menu ou teclas 5-8): ver hcrp-economy.
Events.on("hcrp-commands:mount", (raw) => {
  /** @type {any} */
  let data = raw;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      data = null;
    }
  }
  if (!data) return;
  if (data.kind === "broom") toggleBroom(typeof data.mountId === "string" ? data.mountId : "");
  else if (data.kind === "flying") toggleFlyingMount(String(data.mountId || ""), String(data.name || "a montaria"));
});
