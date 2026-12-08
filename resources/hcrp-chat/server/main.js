/**
 * hcrp-chat
 * ------------------------------------------------------------------
 * Assume o relay do chat: quando um resource escuta "chatMessage", o
 * ArcaneMP para de repassar as mensagens sozinho. A partir daqui:
 *   - chat normal so chega a quem esta perto, no mesmo mapa/mundo;
 *   - /me e /do tambem sao locais;
 *   - /ooc e global;
 *   - ha limite de tamanho e anti-spam.
 */

const RESOURCE_NAME = "hcrp-chat";
const MAX_MESSAGE_LENGTH = 240;

/** @type {any} */
const core = Imports.get("hcrp-core").store;

const COLOR_NORMAL = 0xf4ead6ff;
const COLOR_ME = 0xc9a0ffff;
const COLOR_DO = 0x89c5c2ff;
const COLOR_OOC = 0x9aa4b2ff;

/** @type {Map<string, number>} */
const lastMessageAt = new Map();

/**
 * Chave do anti-spam fixada enquanto o jogador esta conectado. O accountId
 * pode ficar vazio no playerDisconnect; guardar a chave evita deixar lixo
 * no mapa e mantem o limite por conta.
 * @type {Map<number, string>}
 */
const rateKeys = new Map();

/**
 * @param {Player} player
 * @returns {string}
 */
function rateKey(player) {
  const cached = rateKeys.get(player.id);
  if (cached) return cached;

  const key = player.accountId || String(player.id);
  rateKeys.set(player.id, key);
  return key;
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function isRateLimited(player) {
  const limit = Number(core.getConfig().chatRateLimitMs) || 0;
  if (limit <= 0) return false;

  const key = rateKey(player);
  const now = Date.now();
  const previous = lastMessageAt.get(key) || 0;
  if (now - previous < limit) return true;

  lastMessageAt.set(key, now);
  return false;
}

/**
 * Posicao atual do jogador, com fallback para a posicao replicada.
 * @param {Player} player
 * @returns {{ x: number, y: number, z: number, areaId: string|null }}
 */
function positionOf(player) {
  const location = player.location();
  if (location) {
    return { x: location.x, y: location.y, z: location.z, areaId: location.areaId };
  }

  return { x: player.position.x, y: player.position.y, z: player.position.z, areaId: null };
}

/**
 * Envia uma linha para o jogador e para quem estiver dentro do raio.
 * Nunca atravessa mapas ou virtual worlds diferentes.
 * @param {Player} sender
 * @param {string} text
 * @param {{ author?: string, color?: number }} options
 */
function sendNearby(sender, text, options) {
  const range = Number(core.getConfig().proximityChatRange) || 2000;
  const rangeSquared = range * range;
  const origin = positionOf(sender);

  for (const other of PlayerManager.getAll()) {
    if (!other.connected) continue;
    if (other.virtualWorld !== sender.virtualWorld) continue;

    const target = positionOf(other);
    if (origin.areaId && target.areaId && origin.areaId !== target.areaId) continue;

    if (other.id !== sender.id) {
      const dx = target.x - origin.x;
      const dy = target.y - origin.y;
      const dz = target.z - origin.z;
      if (dx * dx + dy * dy + dz * dz > rangeSquared) continue;
    }

    Chat.sendToPlayer(other, text, options);
  }
}

/** @param {Player} player */
function isDeathLocked(player) {
  try {
    return typeof core.isDeathLocked === "function" && Boolean(core.isDeathLocked(player));
  } catch {
    return false;
  }
}

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  const config = core.getConfig();
  console.log(
    `[${RESOURCE_NAME}] chat local ativo: ${config.proximityChatRange} cm, anti-spam ${config.chatRateLimitMs} ms.`
  );
});

Events.on("playerDisconnect", (player) => {
  lastMessageAt.delete(rateKey(player));
  rateKeys.delete(player.id);
});

Events.on("chatMessage", (player, message) => {
  // Morto nao fala (o cliente tambem bloqueia, mas quem manda e o servidor).
  if (isDeathLocked(player)) {
    player.sendChat("Voce esta inconsciente e nao pode falar.");
    return;
  }
  const text = String(message || "").trim();
  if (!text) return;

  if (isRateLimited(player)) {
    player.sendChat("Calma: espere um instante antes de falar novamente.");
    return;
  }

  sendNearby(player, text.slice(0, MAX_MESSAGE_LENGTH), {
    author: player.nickname,
    color: COLOR_NORMAL,
  });
});

Events.on("chatCommand", (player, message, command, args) => {
  // Morto nao usa nenhum comando; este e o unico aviso (os outros resources so ignoram).
  if (isDeathLocked(player)) {
    player.sendChat("Voce esta inconsciente: comandos bloqueados.");
    return;
  }
  const cmd = command.toLowerCase();

  if (cmd !== "me" && cmd !== "do" && cmd !== "ooc") return;

  const text = args.join(" ").trim();
  if (!text) {
    player.sendChat(`Use /${cmd} <texto>.`);
    return;
  }

  if (isRateLimited(player)) {
    player.sendChat("Calma: espere um instante antes de agir novamente.");
    return;
  }

  const safeText = text.slice(0, MAX_MESSAGE_LENGTH);

  if (cmd === "me") {
    sendNearby(player, `* ${player.nickname} ${safeText}`, { color: COLOR_ME });
    return;
  }

  if (cmd === "do") {
    sendNearby(player, `(${player.nickname}) ${safeText}`, { color: COLOR_DO });
    return;
  }

  Chat.sendToAll(`[OOC] ${player.nickname}: ${safeText}`, { color: COLOR_OOC });
});
