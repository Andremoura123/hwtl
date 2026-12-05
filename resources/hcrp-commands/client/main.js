/**
 * hcrp-commands (cliente)
 * ------------------------------------------------------------------
 * A montaria da vassoura e nativa do cliente. O servidor apenas avisa
 * quando o jogador pede /vassoura; aqui chamamos a API Broom.
 */

const RESOURCE_NAME = "hcrp-commands";

Events.on("hcrp-commands:broom", () => {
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

    if (!inventory.equippedId) {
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
});
