/**
 * hcrp-core
 * ------------------------------------------------------------------
 * Dono dos dados persistentes do servidor:
 *   - carrega e salva os perfis dos jogadores em data/hogwarts-rp/players.json
 *   - define o spawn inicial em Hogwarts
 *   - aplica a casa ja escolhida quando o jogador entra no mundo
 *   - expoe uma API (export "store") para os outros resources
 *
 * Regras de seguranca:
 *   - dados e permissoes ficam SOMENTE no servidor;
 *   - o identificador usado para perfil e permissao e o accountId,
 *     que e provado pelo cliente no handshake (nao use nickname/hardwareId);
 *   - valores vindos do cliente nunca sao confiados sem validacao.
 */

const fs = require("fs");
const path = require("path");

const RESOURCE_NAME = "hcrp-core";
const SERVER_ROOT = process.cwd();
const CONFIG_FILE = path.join(SERVER_ROOT, "resources", RESOURCE_NAME, "config.json");
const DATA_DIR = path.join(SERVER_ROOT, "data", "hogwarts-rp");
const DATA_FILE = path.join(DATA_DIR, "players.json");
// Lista de admins vive em data/ (nunca em resources/) para sobreviver a
// reinicios e a atualizacoes que substituem a pasta resources.
const ADMINS_FILE = path.join(DATA_DIR, "admins.json");
// Cargos da Academia (Diretor, Vice-Diretor, Professor) e o historico de alteracoes.
const STAFF_FILE = path.join(DATA_DIR, "staff.json");
const SAVE_DELAY_MS = 2500;
/** De quanto em quanto tempo a posicao dos jogadores e lida para a "Ultima localizacao". */
const POSITION_SNAPSHOT_MS = 10000;
/** Distancia minima (cm) andada para gravar uma nova "Ultima localizacao". */
const POSITION_MIN_MOVE_CM = 100;
/** Espera apos o teleporte do spawn antes de comecar a gravar a posicao. */
const POSITION_TRACK_DELAY_MS = 3000;

/**
 * @typedef {Object} SpawnConfig
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} yaw
 */

/**
 * @typedef {Object} SpawnLocationConfig
 * @property {string} id
 * @property {string} label
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} yaw
 */

/**
 * @typedef {Object} RpDateConfig
 * @property {number} day
 * @property {number} month
 * @property {number} year
 */

/**
 * @typedef {Object} NeedsConfig
 * @property {number} tickIntervalMs
 * @property {number} hungerDecay
 * @property {number} thirstDecay
 */

/**
 * @typedef {Object} CoreConfig
 * @property {string[]} admins
 * @property {SpawnConfig} spawn
 * @property {SpawnLocationConfig[]} spawnLocations
 * @property {number} startingGalleons
 * @property {number} proximityChatRange
 * @property {number} chatRateLimitMs
 * @property {RpDateConfig} rpDate
 * @property {NeedsConfig} needs
 * @property {string[]} professores Legado: accountIds de professor. So e lido uma vez, para migrar ao staff.json.
 */

/**
 * @typedef {Object} PlayerProfile
 * @property {string} accountId
 * @property {string} nickname
 * @property {"Gryffindor"|"Hufflepuff"|"Ravenclaw"|"Slytherin"|null} house
 * @property {number} galleons
 * @property {number} hunger
 * @property {number} thirst
 * @property {Record<string, number>} items
 * @property {number} createdAt
 * @property {number} lastSeen
 * @property {{ x: number, y: number, z: number, yaw: number }|null} lastPosition
 * @property {number} matricula Numero de matricula na Academia (1, 2, 3... por ordem de cadastro)
 * @property {Array<Record<string, unknown>>} nativeInventory Linhas do inventario nativo (o runtime nao guarda entre conexoes)
 * @property {{ created: boolean, firstName: string, lastName: string, look: any, bloodline: string|null, revealed: boolean, level: number, knowledge: number, talentPoints: number, trait: string|null }} character
 * @property {number} [starterKitAt] Quando o kit inicial foi entregue (0/ausente = nunca)
 * @property {boolean} [hasWand] Ja comprou uma varinha (personagem novo comeca sem e nao lanca feiticos)
 */

/** @type {CoreConfig} */
const DEFAULT_CONFIG = {
  admins: [],
  spawn: { x: 366784, y: -461527, z: -82610, yaw: -130 },
  spawnLocations: [
    { id: "hogwarts", label: "Castelo de Hogwarts", x: 366784, y: -461527, z: -82610, yaw: -130 },
    { id: "hogsmeade", label: "Hogsmeade", x: 367500, y: -462000, z: -82000, yaw: 45 },
    { id: "expresso", label: "Expresso de Hogwarts", x: 368000, y: -460000, z: -81500, yaw: 180 },
  ],
  startingGalleons: 100,
  proximityChatRange: 2000,
  chatRateLimitMs: 1200,
  rpDate: { day: 11, month: 2, year: 1920 },
  needs: { tickIntervalMs: 60000, hungerDecay: 1, thirstDecay: 2 },
  professores: [],
};

/** @type {CoreConfig} */
let config = clone(DEFAULT_CONFIG);

/** Lista de accountIds com permissao de admin (fonte: data/hogwarts-rp/admins.json). */
/** @type {string[]} */
let adminList = [];

/** @type {{ version: number, players: Record<string, PlayerProfile> }} */
let data = { version: 1, players: {} };

let dirty = false;
/** @type {any} */
let saveTimer = null;
/** @type {any} */
let autosaveInterval = null;
/** @type {any} */
let positionInterval = null;

const HOUSE_IDS = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];

const HOUSE_LABELS = {
  Gryffindor: "Grifinória",
  Hufflepuff: "Lufa-Lufa",
  Ravenclaw: "Corvinal",
  Slytherin: "Sonserina",
};

/** Linhagens sorteadas na criacao do personagem (peso = chance relativa). */
const BLOODLINES = [
  { id: "pure", label: "Sangue-puro", weight: 30 },
  { id: "half", label: "Mestiço", weight: 50 },
  { id: "muggle", label: "Nascido-trouxa", weight: 20 },
];

/**
 * Talentos sorteados junto com a linhagem na "revelacao". Sao talentos de RP
 * (a regra vale no roleplay, nao ha efeito no jogo). Edite a vontade.
 */
const TALENTS = [
  { id: "nonverbal", label: "Não-verbal", weight: 8, description: "Consegue lançar feitiços sem pronunciar o encantamento." },
  { id: "duelist", label: "Duelista nato", weight: 14, description: "Reflexos e instinto afiados em duelos." },
  { id: "herbologist", label: "Dedo verde", weight: 18, description: "Plantas e criaturas mágicas respondem bem a você." },
  { id: "steady", label: "Mãos firmes", weight: 18, description: "Precisão natural em poções e trabalhos delicados." },
  { id: "flyer", label: "Voo natural", weight: 18, description: "Domina vassouras com facilidade desde a primeira vez." },
  { id: "closedmind", label: "Mente fechada", weight: 12, description: "Resistência natural a persuasão e leitura de mente." },
  { id: "memory", label: "Memória eidética", weight: 12, description: "Não esquece o que lê nem o que ouve." },
];

/** Local onde todo personagem novo nasce (id em config.spawnLocations). */
const NEW_CHARACTER_SPAWN_ID = "expresso";

/**
 * Kit inicial: itens do catalogo RP (hcrp-economy/catalog.json) entregues UMA
 * vez, quando o personagem e criado. Para mudar, edite esta lista.
 */
const STARTER_KIT = [
  { itemId: "pao_hogwarts", quantity: 3 },
  { itemId: "agua_fresca", quantity: 3 },
  { itemId: "pocao_cura", quantity: 2 },
];
/** Maior pilha de um item RP (mesmo limite da loja). */
const STARTER_KIT_MAX_STACK = 99;
/** Espera maxima pelo look salvo (playerAppearanceChanged) apos o jogador criar. */
const LOOK_WAIT_MS = 3000;
/** Espera apos o jogador chegar ao spawn antes de mostrar a revelacao. */
const REVEAL_POPUP_DELAY_MS = 2500;

/**
 * Chave de perfil fixada na conexao. O accountId pode ficar vazio durante
 * playerDisconnect; guardar a chave evita cair em nickname (que nao e prova
 * de identidade) e evita salvar no perfil errado.
 * @type {Map<number, string>}
 */
const sessionKeys = new Map();

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/**
 * Copia profunda simples para objetos de configuracao (apenas JSON).
 * @template T
 * @param {T} value
 * @returns {T}
 */
function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Limita um numero inteiro a uma faixa.
 * @param {unknown} value
 * @param {number} min
 * @param {number} max
 * @param {number} fallback
 * @returns {number}
 */
function clampInt(value, min, max, fallback) {
  const number = typeof value === "number" ? Math.trunc(value) : Number.NaN;
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/**
 * Retorna o identificador persistente do jogador.
 * accountId e provado no handshake. Se ele vier vazio durante a saida,
 * usamos a chave guardada no playerConnect; nunca nickname, que qualquer
 * cliente pode repetir.
 * @param {Player} player
 * @returns {string}
 */
function profileKey(player) {
  if (player.accountId) {
    sessionKeys.set(player.id, player.accountId);
    return player.accountId;
  }

  const cached = sessionKeys.get(player.id);
  if (cached) return cached;

  // Fallback apenas para uma conexao sem accountId: nao persiste entre sessoes.
  return "session:" + player.id;
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function isAdmin(player) {
  return Boolean(player.accountId) && adminList.includes(player.accountId);
}

// ---------------------------------------------------------------------------
// Cargos da Academia (referencia central de autorizacao)
// ---------------------------------------------------------------------------
// Hierarquia: diretor > vice > professor. So existe 1 Diretor e 1 Vice; os
// professores podem ser varios. O cargo e guardado pelo accountId (prova de
// identidade do handshake) em data/hogwarts-rp/staff.json e e lido sob demanda,
// entao vale assim que o jogador entra e muda na hora quando alguem o altera.
// Cargo NAO da poderes de admin do servidor. Admins (admins.json) tem acesso
// total a Academia e podem gerenciar qualquer cargo.

/** @typedef {"diretor"|"vice"|"professor"} StaffRole */

/** @type {StaffRole[]} */
const STAFF_ROLES = ["diretor", "vice", "professor"];
const ROLE_RANK = { professor: 1, vice: 2, diretor: 3 };
const ROLE_LABELS = { diretor: "Diretor(a)", vice: "Vice-Diretor(a)", professor: "Professor(a)" };
/** Quantas pessoas cabem em cada cargo (professor sem limite). */
const ROLE_LIMITS = { diretor: 1, vice: 1, professor: Infinity };
const MAX_STAFF_LOG = 300;

/**
 * @typedef {{ role: StaffRole, nickname: string, since: number, by: string, byName: string }} StaffMember
 * @typedef {{ at: number, actorId: string, actorName: string, targetId: string, targetName: string, from: StaffRole|null, to: StaffRole|null }} StaffLogEntry
 */

/** @type {{ members: Record<string, StaffMember>, log: StaffLogEntry[] }} */
let staff = { members: {}, log: [] };

/** @param {unknown} value @returns {value is StaffRole} */
function isStaffRole(value) {
  return typeof value === "string" && STAFF_ROLES.includes(/** @type {StaffRole} */ (value));
}

/** @param {StaffRole|null} role */
function roleLabel(role) {
  return role ? ROLE_LABELS[role] : "Sem cargo";
}

/**
 * @param {string} accountId
 * @returns {StaffRole|null}
 */
function getRoleById(accountId) {
  if (!accountId) return null;
  const member = staff.members[accountId];
  return member && isStaffRole(member.role) ? member.role : null;
}

/**
 * Cargo do jogador na Academia (null = aluno).
 * @param {Player} player
 * @returns {StaffRole|null}
 */
function getRole(player) {
  return getRoleById(player.accountId || "");
}

/**
 * O jogador tem pelo menos este cargo? Admins do servidor sempre passam.
 * E a funcao que todos os resources usam para liberar funcoes da Academia.
 * @param {Player} player
 * @param {StaffRole} minRole
 * @returns {boolean}
 */
function hasAcademyRole(player, minRole) {
  if (isAdmin(player)) return true;
  const role = getRole(player);
  return Boolean(role) && ROLE_RANK[/** @type {StaffRole} */ (role)] >= ROLE_RANK[minRole];
}

/**
 * Qualquer cargo da Academia (ou admin). Mantido com o nome antigo para os
 * resources que ja chamavam store.isProfessor.
 * @param {Player} player
 * @returns {boolean}
 */
function isProfessor(player) {
  return hasAcademyRole(player, "professor");
}

/**
 * Pode abrir o Gerenciamento de Cargos: admin, Diretor ou Vice-Diretor.
 * @param {Player} player
 */
function canManageStaff(player) {
  return hasAcademyRole(player, "vice");
}

/**
 * Cargos que o jogador pode atribuir no painel (para montar a interface;
 * a validacao de verdade e feita em setRole).
 * @param {Player} player
 * @returns {StaffRole[]}
 */
function assignableRoles(player) {
  if (isAdmin(player)) return STAFF_ROLES.slice();
  const role = getRole(player);
  if (role === "diretor") return ["vice", "professor"];
  if (role === "vice") return ["professor"];
  return [];
}

/** Nome de exibicao de uma conta: nome do personagem, senao o nickname. @param {string} accountId */
function displayNameById(accountId) {
  const profile = data.players[accountId];
  if (profile) {
    const character = /** @type {any} */ (profile.character || {});
    const full = `${character.firstName || ""} ${character.lastName || ""}`.trim();
    if (full) return full;
    if (profile.nickname) return String(profile.nickname);
  }
  const member = staff.members[accountId];
  return member && member.nickname ? member.nickname : accountId;
}

/**
 * Quem ocupa um cargo de vaga unica, ignorando uma conta.
 * @param {StaffRole} role
 * @param {string} exceptId
 * @returns {string|null}
 */
function roleHolder(role, exceptId) {
  for (const [accountId, member] of Object.entries(staff.members)) {
    if (accountId !== exceptId && member.role === role) return accountId;
  }
  return null;
}

/**
 * Regras da hierarquia. actor null = console do servidor (sem restricao).
 * @param {Player|null} actor
 * @param {string} targetId
 * @param {StaffRole|null} newRole
 * @returns {{ ok: true } | { ok: false, message: string }}
 */
function checkRoleChange(actor, targetId, newRole) {
  const current = getRoleById(targetId);
  const fullAccess = actor === null || isAdmin(actor);

  if (!fullAccess) {
    const actorRole = getRole(/** @type {Player} */ (actor));
    if (actorRole !== "diretor" && actorRole !== "vice") {
      return { ok: false, message: "Seu cargo não permite gerenciar a equipe da Academia." };
    }
    if ((/** @type {Player} */ (actor)).accountId === targetId) {
      return { ok: false, message: "Você não pode alterar o seu próprio cargo." };
    }
    if (actorRole === "diretor" && (current === "diretor" || newRole === "diretor")) {
      return { ok: false, message: "O cargo de Diretor só pode ser nomeado ou removido por um admin do servidor." };
    }
    if (actorRole === "vice") {
      if (current && current !== "professor") {
        return { ok: false, message: "O Vice-Diretor só pode gerenciar professores." };
      }
      if (newRole && newRole !== "professor") {
        return { ok: false, message: "O Vice-Diretor só pode atribuir o cargo de Professor." };
      }
    }
  }

  if (newRole === current) {
    return { ok: false, message: newRole ? `Este jogador já é ${roleLabel(newRole)}.` : "Este jogador não faz parte da equipe." };
  }
  if (newRole && ROLE_LIMITS[newRole] === 1) {
    const holder = roleHolder(newRole, targetId);
    if (holder) {
      return {
        ok: false,
        message: `Já existe um(a) ${roleLabel(newRole)}: ${displayNameById(holder)}. Rebaixe ou remova antes de nomear outro.`,
      };
    }
  }
  return { ok: true };
}

/**
 * Atribui, troca ou remove (newRole null) o cargo de uma conta. Valida a
 * hierarquia, grava em staff.json com o registro de quem alterou e quando,
 * e avisa os outros resources (evento hcrp-core:staffChanged).
 * @param {Player|null} actor null = console do servidor
 * @param {string} targetId accountId do jogador
 * @param {StaffRole|null} newRole
 * @returns {{ ok: boolean, message: string }}
 */
function setRole(actor, targetId, newRole) {
  const accountId = typeof targetId === "string" ? targetId.trim() : "";
  if (!accountId || accountId.startsWith("session:")) return { ok: false, message: "Jogador inválido." };
  if (newRole !== null && !isStaffRole(newRole)) return { ok: false, message: "Cargo inválido." };
  if (actor !== null && !data.players[accountId] && !staff.members[accountId]) {
    return { ok: false, message: "Jogador não encontrado no servidor." };
  }

  const check = checkRoleChange(actor, accountId, newRole);
  if (check.ok === false) return { ok: false, message: check.message };

  const from = getRoleById(accountId);
  const targetName = displayNameById(accountId);
  const actorId = actor ? actor.accountId || "" : "console";
  const actorName = actor ? displayNameById(actor.accountId || "") || actor.nickname : "Console do servidor";

  if (newRole) {
    const previous = staff.members[accountId];
    staff.members[accountId] = {
      role: newRole,
      nickname: (data.players[accountId] && data.players[accountId].nickname) || (previous && previous.nickname) || "",
      since: Date.now(),
      by: actorId,
      byName: actorName,
    };
  } else {
    delete staff.members[accountId];
  }
  staff.log.push({ at: Date.now(), actorId, actorName, targetId: accountId, targetName, from, to: newRole });
  if (staff.log.length > MAX_STAFF_LOG) staff.log = staff.log.slice(-MAX_STAFF_LOG);
  if (!saveStaff()) return { ok: false, message: "Não foi possível salvar o cargo. Tente novamente." };

  const verb = !newRole ? "removido(a) da equipe" : !from ? `nomeado(a) ${roleLabel(newRole)}` : `agora é ${roleLabel(newRole)}`;
  console.log(`[${RESOURCE_NAME}] cargo: ${targetName} (${accountId}) ${roleLabel(from)} -> ${roleLabel(newRole)} por ${actorName}.`);

  const target = PlayerManager.getAll().find((other) => other.accountId === accountId);
  if (target) {
    Chat.sendToPlayer(
      target,
      newRole
        ? `Seu cargo na Academia agora é ${roleLabel(newRole)} (alterado por ${actorName}).`
        : `Você não faz mais parte da equipe da Academia (alterado por ${actorName}).`,
      { author: "Academia de Hogwarts", color: 0xc8a96aff }
    );
  }
  Events.emit("hcrp-core:staffChanged", accountId, newRole, from);
  return { ok: true, message: `${targetName} ${verb}.` };
}

/**
 * Equipe da Academia para o painel.
 * @returns {Array<{ accountId: string, name: string, nickname: string, matricula: number, house: string|null, role: StaffRole, since: number, byName: string, online: boolean }>}
 */
function listStaff() {
  const online = new Set(PlayerManager.getAll().map((player) => player.accountId || ""));
  return Object.entries(staff.members)
    .filter(([, member]) => isStaffRole(member.role))
    .map(([accountId, member]) => {
      const profile = data.players[accountId];
      return {
        accountId,
        name: displayNameById(accountId),
        nickname: (profile && profile.nickname) || member.nickname || "",
        matricula: profile ? Number(profile.matricula) || 0 : 0,
        house: profile ? profile.house : null,
        role: member.role,
        since: Number(member.since) || 0,
        byName: String(member.byName || ""),
        online: online.has(accountId),
      };
    })
    .sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || a.name.localeCompare(b.name, "pt-BR"));
}

/**
 * Ultimas alteracoes de cargo (mais recente primeiro).
 * @param {number} [limit]
 */
function staffLog(limit = 40) {
  return staff.log.slice(-Math.max(1, limit)).reverse();
}

function loadStaff() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(STAFF_FILE)) {
      const raw = JSON.parse(fs.readFileSync(STAFF_FILE, "utf8")) || {};
      /** @type {Record<string, StaffMember>} */
      const members = {};
      const counts = { diretor: 0, vice: 0, professor: 0 };
      for (const [accountId, member] of Object.entries(raw.members && typeof raw.members === "object" ? raw.members : {})) {
        if (!accountId || !member || !isStaffRole(member.role)) continue;
        // Arquivo editado a mao com dois Diretores/Vices: o excedente vira Professor.
        let role = /** @type {StaffRole} */ (member.role);
        if (counts[role] >= ROLE_LIMITS[role]) role = "professor";
        counts[role] += 1;
        members[accountId] = {
          role,
          nickname: String(member.nickname || ""),
          since: Number(member.since) || 0,
          by: String(member.by || ""),
          byName: String(member.byName || ""),
        };
      }
      const log = (Array.isArray(raw.log) ? raw.log : [])
        .filter((entry) => entry && typeof entry.targetId === "string")
        .slice(-MAX_STAFF_LOG)
        .map((entry) => ({
          at: Number(entry.at) || 0,
          actorId: String(entry.actorId || ""),
          actorName: String(entry.actorName || ""),
          targetId: String(entry.targetId),
          targetName: String(entry.targetName || ""),
          from: isStaffRole(entry.from) ? entry.from : null,
          to: isStaffRole(entry.to) ? entry.to : null,
        }));
      staff = { members, log };
      console.log(`[${RESOURCE_NAME}] ${Object.keys(members).length} membro(s) da equipe carregado(s) de staff.json.`);
      return;
    }

    // Primeira execucao: a lista provisoria "professores" do config.json vira Professor.
    staff = { members: {}, log: [] };
    for (const accountId of config.professores) {
      staff.members[accountId] = { role: "professor", nickname: "", since: Date.now(), by: "config.json", byName: "Migração (config.json)" };
      staff.log.push({ at: Date.now(), actorId: "config.json", actorName: "Migração (config.json)", targetId: accountId, targetName: accountId, from: null, to: "professor" });
    }
    saveStaff();
    console.log(`[${RESOURCE_NAME}] staff.json criado (${config.professores.length} professor(es) migrado(s) do config.json).`);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler staff.json; a equipe fica vazia ate corrigir o arquivo.`, error);
    staff = { members: {}, log: [] };
  }
}

function saveStaff() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tempFile = `${STAFF_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(staff, null, 2), "utf8");
    try {
      fs.renameSync(tempFile, STAFF_FILE);
    } catch {
      fs.copyFileSync(tempFile, STAFF_FILE);
      fs.unlinkSync(tempFile);
    }
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar staff.json.`, error);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Configuracao
// ---------------------------------------------------------------------------

function loadConfig() {
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });

    if (!fs.existsSync(CONFIG_FILE)) {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2), "utf8");
      config = clone(DEFAULT_CONFIG);
      console.log(`[${RESOURCE_NAME}] config.json criado com os valores padrao.`);
      return;
    }

    const raw = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")) || {};
    const rawSpawn = raw.spawn && typeof raw.spawn === "object" ? raw.spawn : {};
    const rawDate = raw.rpDate && typeof raw.rpDate === "object" ? raw.rpDate : {};
    const rawNeeds = raw.needs && typeof raw.needs === "object" ? raw.needs : {};
    const rawSpawnLocations = Array.isArray(raw.spawnLocations) ? raw.spawnLocations : [];

    config = {
      admins: Array.isArray(raw.admins)
        ? raw.admins.filter((id) => typeof id === "string" && id.trim().length > 0)
        : [],
      spawn: {
        x: clampInt(rawSpawn.x, -100000000, 100000000, DEFAULT_CONFIG.spawn.x),
        y: clampInt(rawSpawn.y, -100000000, 100000000, DEFAULT_CONFIG.spawn.y),
        z: clampInt(rawSpawn.z, -100000000, 100000000, DEFAULT_CONFIG.spawn.z),
        yaw: clampInt(rawSpawn.yaw, -360, 360, DEFAULT_CONFIG.spawn.yaw),
      },
      spawnLocations: rawSpawnLocations.map((loc) => ({
        id: typeof loc.id === "string" ? loc.id : "",
        label: typeof loc.label === "string" ? loc.label : "Local",
        x: clampInt(loc.x, -100000000, 100000000, DEFAULT_CONFIG.spawn.x),
        y: clampInt(loc.y, -100000000, 100000000, DEFAULT_CONFIG.spawn.y),
        z: clampInt(loc.z, -100000000, 100000000, DEFAULT_CONFIG.spawn.z),
        yaw: clampInt(loc.yaw, -360, 360, DEFAULT_CONFIG.spawn.yaw),
      })).filter((loc) => loc.id),
      startingGalleons: clampInt(raw.startingGalleons, 0, 1000000, DEFAULT_CONFIG.startingGalleons),
      proximityChatRange: clampInt(raw.proximityChatRange, 100, 50000, DEFAULT_CONFIG.proximityChatRange),
      chatRateLimitMs: clampInt(raw.chatRateLimitMs, 0, 60000, DEFAULT_CONFIG.chatRateLimitMs),
      rpDate: {
        day: clampInt(rawDate.day, 1, 31, DEFAULT_CONFIG.rpDate.day),
        month: clampInt(rawDate.month, 1, 12, DEFAULT_CONFIG.rpDate.month),
        year: clampInt(rawDate.year, 0, 9999, DEFAULT_CONFIG.rpDate.year),
      },
      needs: {
        tickIntervalMs: clampInt(rawNeeds.tickIntervalMs, 5000, 600000, DEFAULT_CONFIG.needs.tickIntervalMs),
        hungerDecay: clampInt(rawNeeds.hungerDecay, 0, 25, DEFAULT_CONFIG.needs.hungerDecay),
        thirstDecay: clampInt(rawNeeds.thirstDecay, 0, 25, DEFAULT_CONFIG.needs.thirstDecay),
      },
      professores: Array.isArray(raw.professores)
        ? raw.professores.filter((id) => typeof id === "string" && id.trim().length > 0).map((id) => id.trim())
        : [],
    };

    console.log(
      `[${RESOURCE_NAME}] config carregada: ${config.admins.length} admin(s), ` +
        `spawn (${config.spawn.x}, ${config.spawn.y}, ${config.spawn.z}), ` +
        `chat ${config.proximityChatRange} cm.`
    );
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler config.json; usando padroes.`, error);
    config = clone(DEFAULT_CONFIG);
  }
}

function saveConfig() {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), "utf8");
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar config.json.`, error);
    return false;
  }
}

/**
 * Carrega a lista de admins de data/hogwarts-rp/admins.json.
 * Na primeira execucao, migra os admins que estiverem no config.json.
 */
function loadAdmins() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });

    if (fs.existsSync(ADMINS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(ADMINS_FILE, "utf8"));
      if (raw && Array.isArray(raw.admins)) {
        adminList = raw.admins.filter(
          (id) => typeof id === "string" && id.trim().length > 0
        );
        console.log(`[${RESOURCE_NAME}] ${adminList.length} admin(s) carregado(s) de admins.json.`);
        return;
      }
    }

    // Migracao: aproveita a lista antiga que ficava no config.json.
    adminList = config.admins.slice();
    saveAdmins();
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao carregar admins.json; usando config.json.`, error);
    adminList = config.admins.slice();
  }
}

function saveAdmins() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tempFile = `${ADMINS_FILE}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify({ admins: adminList }, null, 2), "utf8");
    try {
      fs.renameSync(tempFile, ADMINS_FILE);
    } catch {
      // No Windows, rename sobre arquivo existente pode falhar.
      fs.copyFileSync(tempFile, ADMINS_FILE);
      fs.unlinkSync(tempFile);
    }

    // Mantem o config.json em sincronia apenas para leitura/backup.
    config.admins = adminList.slice();
    saveConfig();
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar admins.json.`, error);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Persistencia
// ---------------------------------------------------------------------------

function loadData() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });

    if (!fs.existsSync(DATA_FILE)) {
      data = { version: 1, players: {} };
      console.log(`[${RESOURCE_NAME}] players.json ainda nao existe; sera criado no primeiro login.`);
      return;
    }

    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!raw || typeof raw !== "object" || typeof raw.players !== "object" || raw.players === null) {
      throw new Error("formato invalido");
    }

    data = { version: 1, players: raw.players };
    backfillMatriculas();
    console.log(
      `[${RESOURCE_NAME}] ${Object.keys(data.players).length} perfil(is) carregado(s) de data/hogwarts-rp/players.json.`
    );
  } catch (error) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const corruptFile = `${DATA_FILE}.corrompido-${stamp}`;
    console.error(`[${RESOURCE_NAME}] players.json invalido. Movendo para ${corruptFile}.`, error);
    try {
      if (fs.existsSync(DATA_FILE)) fs.renameSync(DATA_FILE, corruptFile);
    } catch (renameError) {
      console.error(`[${RESOURCE_NAME}] Nao foi possivel mover o arquivo corrompido.`, renameError);
    }
    data = { version: 1, players: {} };
  }
}

function saveData() {
  if (!dirty) return;

  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });

    const json = JSON.stringify(data, null, 2);
    const tempFile = DATA_FILE + ".tmp";
    fs.writeFileSync(tempFile, json, "utf8");

    if (fs.existsSync(DATA_FILE)) {
      try {
        fs.copyFileSync(DATA_FILE, DATA_FILE + ".bak");
      } catch (backupError) {
        console.warn(`[${RESOURCE_NAME}] Nao foi possivel criar backup do players.json.`, backupError);
      }
    }

    try {
      fs.renameSync(tempFile, DATA_FILE);
    } catch {
      // No Windows, rename sobre um arquivo existente pode falhar.
      fs.copyFileSync(tempFile, DATA_FILE);
      fs.unlinkSync(tempFile);
    }

    dirty = false;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar players.json.`, error);
  }
}

function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveData();
  }, SAVE_DELAY_MS);
}

// ---------------------------------------------------------------------------
// Perfis
// ---------------------------------------------------------------------------

/**
 * Notifica outros resources (ex.: hcrp-hud) sobre alteracao de perfil do jogador.
 * @param {Player} player
 */
function notifyProfileChanged(player) {
  try {
    Events.emit("hcrp-core:profileChanged", player);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao notificar alteracao de perfil.`, error);
  }
}

/**
 * Garante que o jogador tenha um perfil e devolve o objeto.
 * @param {Player} player
 * @returns {PlayerProfile}
 */
/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isValidMatricula(value) {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/**
 * Proximo numero de matricula livre: maior existente + 1. Numeros nunca sao
 * reaproveitados e continuam crescendo (1, 2, ... 300, 301 ... 1000 ...).
 * @returns {number}
 */
function nextMatricula() {
  let max = 0;
  for (const profile of Object.values(data.players)) {
    if (profile && isValidMatricula(profile.matricula) && profile.matricula > max) max = profile.matricula;
  }
  return max + 1;
}

/** Da matricula aos perfis antigos que ainda nao tem, por ordem de cadastro. */
function backfillMatriculas() {
  const missing = Object.values(data.players)
    .filter((profile) => profile && typeof profile === "object" && !isValidMatricula(profile.matricula))
    .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  for (const profile of missing) {
    profile.matricula = nextMatricula();
  }
  if (missing.length > 0) {
    dirty = true;
    console.log(`[${RESOURCE_NAME}] matricula atribuida a ${missing.length} perfil(is) antigo(s).`);
  }
}

function ensureProfile(player) {
  const key = profileKey(player);
  let profile = data.players[key];

  if (!profile || typeof profile !== "object") {
    profile = {
      accountId: player.accountId || "",
      nickname: player.nickname,
      house: null,
      galleons: config.startingGalleons,
      hunger: 100,
      thirst: 100,
      items: {},
      createdAt: Date.now(),
      lastSeen: Date.now(),
      lastPosition: null,
      matricula: nextMatricula(),
      character: null,
      nativeInventory: [],
      // Personagem novo chega sem varinha: compra na loja de Varinhas.
      hasWand: false,
    };
    data.players[key] = profile;
    dirty = true;
  }

  if (!isValidMatricula(profile.matricula)) {
    profile.matricula = nextMatricula();
    dirty = true;
  }

  profile.nickname = player.nickname;
  profile.accountId = player.accountId || profile.accountId || "";
  profile.lastSeen = Date.now();

  if (!profile.items || typeof profile.items !== "object") profile.items = {};
  if (typeof profile.galleons !== "number" || !Number.isFinite(profile.galleons)) {
    profile.galleons = config.startingGalleons;
  }
  profile.hunger = clampInt(profile.hunger, 0, 100, 100);
  profile.thirst = clampInt(profile.thirst, 0, 100, 100);
  if (!Array.isArray(profile.nativeInventory)) profile.nativeInventory = [];
  ensureCharacter(profile);
  // Perfis de antes da regra da varinha: quem ja tinha personagem fica com ela.
  if (typeof profile.hasWand !== "boolean") {
    profile.hasWand = profile.character.created === true;
    dirty = true;
  }

  return profile;
}

/**
 * Garante o bloco "character" do perfil. Perfis antigos nao tem personagem
 * criado e passam pela tela de criacao no proximo login.
 * level/knowledge/talentPoints/trait ja ficam prontos para os sistemas futuros.
 * @param {any} profile
 */
function ensureCharacter(profile) {
  const raw = profile.character && typeof profile.character === "object" ? profile.character : {};
  const bloodlineIds = BLOODLINES.map((entry) => entry.id);
  const created = raw.created === true;
  profile.character = {
    created,
    firstName: typeof raw.firstName === "string" ? raw.firstName : "",
    lastName: typeof raw.lastName === "string" ? raw.lastName : "",
    look: raw.look && typeof raw.look === "object" ? raw.look : null,
    bloodline: bloodlineIds.includes(raw.bloodline) ? raw.bloodline : null,
    // true depois que o jogador sorteou linhagem e talento na revelacao.
    revealed: raw.revealed === true,
    level: clampInt(raw.level, 1, 1000, 1),
    knowledge: clampInt(raw.knowledge, 0, 100000000, 0),
    talentPoints: clampInt(raw.talentPoints, 0, 100000, 0),
    trait: TALENTS.some((talent) => talent.id === raw.trait) ? raw.trait : null,
  };
}

/**
 * Nome RP valido: 2 a 16 letras (com acento), apostrofo ou hifen.
 * @param {unknown} value
 * @returns {string} nome normalizado, ou "" se invalido
 */
function sanitizeCharacterName(value) {
  if (typeof value !== "string") return "";
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 16) return "";
  if (!/^[\p{L}][\p{L}'\-]*$/u.test(name)) return "";
  return name.charAt(0).toLocaleUpperCase("pt-BR") + name.slice(1);
}

/**
 * Sorteio por peso.
 * @template {{ weight: number }} T
 * @param {T[]} list
 * @returns {T}
 */
function rollWeighted(list) {
  const total = list.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = Math.random() * total;
  for (const entry of list) {
    roll -= entry.weight;
    if (roll < 0) return entry;
  }
  return list[list.length - 1];
}

/** @param {string|null} id */
function bloodlineLabel(id) {
  const entry = BLOODLINES.find((item) => item.id === id);
  return entry ? entry.label : "A revelar";
}

/** @param {string|null} id @returns {string|null} */
function talentLabel(id) {
  const entry = TALENTS.find((item) => item.id === id);
  return entry ? entry.label : null;
}

/**
 * Aplica a casa RP. A primeira escolha e definitiva.
 * @param {Player} player
 * @param {"Gryffindor"|"Hufflepuff"|"Ravenclaw"|"Slytherin"} house
 * @returns {boolean}
 */
function setHouse(player, house) {
  if (!HOUSE_IDS.includes(house)) return false;

  const profile = ensureProfile(player);
  if (profile.house === house) return true;
  if (profile.house) return false;

  profile.house = house;
  scheduleSave();
  notifyProfileChanged(player);
  return true;
}

/**
 * Deixa o jogador sem casa para refazer a cerimonia do Chapeu Seletor.
 * Uso exclusivo de admin (Painel Admin > Resetar casa).
 * @param {Player} player
 * @returns {boolean} false se ele ja estava sem casa
 */
function resetHouse(player) {
  const profile = ensureProfile(player);
  if (!profile.house) return false;
  profile.house = null;
  try {
    player.house = "Unaffiliated";
  } catch {
    // Jogador ainda sem corpo: a casa nativa e aplicada no proximo worldReady.
  }
  dirty = true;
  saveData();
  notifyProfileChanged(player);
  return true;
}

/**
 * @param {Player} player
 * @returns {PlayerProfile}
 */
function getProfile(player) {
  return ensureProfile(player);
}

/**
 * @param {Player} player
 * @param {number} amount
 * @returns {number} saldo final
 */
function addGalleons(player, amount) {
  const profile = ensureProfile(player);
  const delta = typeof amount === "number" ? Math.trunc(amount) : 0;
  if (!Number.isFinite(delta) || delta === 0) return profile.galleons;

  profile.galleons = Math.max(0, Math.min(100000000, profile.galleons + delta));
  scheduleSave();
  notifyProfileChanged(player);
  return profile.galleons;
}

/**
 * @param {Player} player
 * @param {number} amount
 * @returns {boolean}
 */
function spendGalleons(player, amount) {
  const profile = ensureProfile(player);
  const cost = typeof amount === "number" ? Math.trunc(amount) : 0;
  if (!Number.isFinite(cost) || cost <= 0 || profile.galleons < cost) return false;

  profile.galleons -= cost;
  scheduleSave();
  notifyProfileChanged(player);
  return true;
}

/**
 * @param {Player} from
 * @param {Player} to
 * @param {number} amount
 * @returns {boolean}
 */
function transferGalleons(from, to, amount) {
  const value = typeof amount === "number" ? Math.trunc(amount) : 0;
  if (!Number.isFinite(value) || value <= 0) return false;
  if (!spendGalleons(from, value)) return false;
  addGalleons(to, value);
  return true;
}

/**
 * @param {Player} player
 * @param {string} itemId
 * @param {number} [quantity]
 * @returns {number}
 */
function addItem(player, itemId, quantity = 1) {
  const profile = ensureProfile(player);
  const qty = Math.max(1, Math.trunc(quantity) || 1);
  profile.items[itemId] = (profile.items[itemId] || 0) + qty;
  scheduleSave();
  notifyProfileChanged(player);
  return profile.items[itemId];
}

/**
 * @param {Player} player
 * @param {string} itemId
 * @param {number} [quantity]
 * @returns {boolean}
 */
function removeItem(player, itemId, quantity = 1) {
  const profile = ensureProfile(player);
  const qty = Math.max(1, Math.trunc(quantity) || 1);
  const current = profile.items[itemId] || 0;
  if (current < qty) return false;

  const next = current - qty;
  if (next <= 0) delete profile.items[itemId];
  else profile.items[itemId] = next;

  scheduleSave();
  notifyProfileChanged(player);
  return true;
}

/**
 * @param {Player} player
 * @returns {{ hunger: number, thirst: number }}
 */
function getNeeds(player) {
  const profile = ensureProfile(player);
  return { hunger: profile.hunger, thirst: profile.thirst };
}

/**
 * Atualiza um campo de necessidade (0..100) com persistencia e notificacao.
 * @param {Player} player
 * @param {"hunger"|"thirst"} key
 * @param {number} value
 * @returns {number}
 */
function setNeed(player, key, value) {
  const profile = ensureProfile(player);
  const next = clampInt(value, 0, 100, profile[key]);
  if (profile[key] === next) return next;
  profile[key] = next;
  scheduleSave();
  notifyProfileChanged(player);
  return next;
}

/**
 * @param {Player} player
 * @param {"hunger"|"thirst"} key
 * @param {number} delta
 * @returns {number}
 */
function addNeed(player, key, delta) {
  const profile = ensureProfile(player);
  const amount = typeof delta === "number" ? Math.trunc(delta) : 0;
  if (!Number.isFinite(amount) || amount === 0) return profile[key];
  return setNeed(player, key, profile[key] + amount);
}

/**
 * @param {Player} player
 * @param {number} value
 * @returns {number}
 */
function setHunger(player, value) {
  return setNeed(player, "hunger", value);
}

/**
 * @param {Player} player
 * @param {number} delta
 * @returns {number}
 */
function addHunger(player, delta) {
  return addNeed(player, "hunger", delta);
}

/**
 * @param {Player} player
 * @param {number} value
 * @returns {number}
 */
function setThirst(player, value) {
  return setNeed(player, "thirst", value);
}

/**
 * @param {Player} player
 * @param {number} delta
 * @returns {number}
 */
function addThirst(player, delta) {
  return addNeed(player, "thirst", delta);
}

/**
 * Garante um piso minimo de necessidades ao reviver/respawnar apos morte.
 * @param {Player} player
 * @param {number} [floor]
 */
function restoreNeedsOnRevive(player, floor = 50) {
  const profile = ensureProfile(player);
  const minVal = clampInt(floor, 0, 100, 50);
  let changed = false;
  if (profile.hunger < minVal) {
    profile.hunger = minVal;
    changed = true;
  }
  if (profile.thirst < minVal) {
    profile.thirst = minVal;
    changed = true;
  }
  if (changed) {
    scheduleSave();
    notifyProfileChanged(player);
  }
}

/**
 * @returns {number}
 */
function getRegisteredCount() {
  return Object.keys(data.players).length;
}

/**
 * Lista somente leitura dos perfis cadastrados (painel de professores).
 * @returns {Array<{ accountId: string, nickname: string, name: string, house: string|null, matricula: number, createdAt: number, lastSeen: number }>}
 */
function listProfiles() {
  return Object.values(data.players).map((profile) => ({
    accountId: profile.accountId,
    nickname: profile.nickname,
    name: displayNameById(profile.accountId || ""),
    house: profile.house,
    matricula: Number(profile.matricula) || 0,
    createdAt: Number(profile.createdAt) || 0,
    lastSeen: Number(profile.lastSeen) || 0,
  }));
}

/**
 * @param {Player} player
 * @returns {{ house: string|null, galleons: number, hunger: number, thirst: number, items: Record<string, number> }}
 */
function getPublicProfile(player) {
  const profile = ensureProfile(player);
  return {
    house: profile.house,
    galleons: profile.galleons,
    hunger: profile.hunger,
    thirst: profile.thirst,
    items: { ...profile.items },
  };
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  loadConfig();
  loadAdmins();
  loadData();
  loadStaff();

  const spawnOk = World.setSpawn({
    position: { x: config.spawn.x, y: config.spawn.y, z: config.spawn.z },
    yaw: config.spawn.yaw,
  });

  if (!spawnOk) {
    console.warn(`[${RESOURCE_NAME}] World.setSpawn recusou o spawn configurado.`);
  }

  const dateOk = World.setDate(config.rpDate.day, config.rpDate.month, config.rpDate.year);
  if (!dateOk) {
    console.warn(`[${RESOURCE_NAME}] World.setDate recusou a data configurada.`);
  }

  // Recarregar o resource nao dispara playerConnect de novo. Reaplica o
  // perfil aos jogadores que ja estao online para nao perder casa/spawn.
  for (const player of PlayerManager.getAll()) {
    if (player.accountId) sessionKeys.set(player.id, player.accountId);
    const profile = ensureProfile(player);
    if (profile.house) player.house = profile.house;
    player.setSpawn({
      position: { x: config.spawn.x, y: config.spawn.y, z: config.spawn.z },
      yaw: config.spawn.yaw,
    });
    // Quem ja esta jogando continua tendo a "Ultima localizacao" gravada.
    if (isWorldLoaded(player)) positionTracked.add(player.id);
    // O inventario do runtime sobrevive ao reload: volta a ser salvo, sem
    // sobrescrever o que esta salvo com um inventario vazio.
    try {
      if (player.inventory.list().length > 0 || profile.nativeInventory.length === 0) inventoryReady.add(player.id);
      else restoreNativeInventory(player);
    } catch {
      // inventario indisponivel
    }
  }

  autosaveInterval = setInterval(saveData, 60000);
  positionInterval = setInterval(snapshotPositions, POSITION_SNAPSHOT_MS);
  console.log(`[${RESOURCE_NAME}] pronto.`);
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;

  if (autosaveInterval) {
    clearInterval(autosaveInterval);
    autosaveInterval = null;
  }
  if (positionInterval) {
    clearInterval(positionInterval);
    positionInterval = null;
  }
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }

  // Grava onde cada jogador esta agora: desligar o servidor nao passa pelo
  // playerDisconnect, entao sem isso a "Ultima localizacao" ficava antiga.
  for (const player of PlayerManager.getAll()) {
    recordLastPosition(player, 0);
  }

  dirty = true;
  saveData();
  console.log(`[${RESOURCE_NAME}] dados salvos antes de encerrar.`);
});

Events.on("playerConnect", (player) => {
  // Fixa a chave verificada desta conexao antes de qualquer chamada.
  sessionKeys.set(player.id, profileKey(player));
  // Ultimo login anterior a esta conexao (ensureProfile atualiza lastSeen).
  const previousProfile = data.players[sessionKeys.get(player.id)];
  const previousSeen = previousProfile && Number(previousProfile.lastSeen) > 0 ? Number(previousProfile.lastSeen) : 0;
  const profile = ensureProfile(player);
  scheduleSave();

  // NÃO define spawn aqui - o cliente vai escolher via hcrp-spawn
  // Envia locais de spawn para o cliente
  const spawnLocations = config.spawnLocations.map((loc) => ({
    id: loc.id,
    label: loc.label,
    x: loc.x,
    y: loc.y,
    z: loc.z,
    yaw: loc.yaw,
  }));

  // Inclui última posição se existir
  const hasLastPosition = profile.lastPosition && typeof profile.lastPosition === "object";
  const character = profile.character && profile.character.created ? profile.character : null;
  const spawnData = {
    // "Entrando como ..." na tela de spawn.
    characterName: character ? `${character.firstName} ${character.lastName}`.trim() : player.nickname,
    locations: spawnLocations,
    lastPosition: hasLastPosition ? {
      id: "last",
      label: "Última localização",
      x: profile.lastPosition.x,
      y: profile.lastPosition.y,
      z: profile.lastPosition.z,
      yaw: profile.lastPosition.yaw,
    } : null,
  };

  // Ate o teleporte do spawn terminar, a posicao NAO e gravada: o jogador
  // esta na escola so temporariamente e isso apagaria a "Ultima localizacao".
  positionTracked.delete(player.id);
  spawnPending.delete(player.id);
  pendingTeleports.delete(player.id);
  worldLoaded.delete(player.id);

  restoreNativeInventory(player);

  // Jogador novo: tela de criacao de personagem. Jogador antigo: tela de
  // selecao; so depois de "Voltar ao Mundo Bruxo" abre a escolha de spawn
  // (hcrp-spawn:open, ver hcrp-character:continue). As telas so abrem no
  // loadingFinished, quando o personagem ja existe no mundo.
  clearCharacterFlow(player.id);
  pendingSpawnData.set(player.id, spawnData);
  characterFlow.set(player.id, {
    mode: profile.character.created ? "select" : "create",
    previousSeen,
    opened: false,
    submitted: false,
    done: false,
    firstName: "",
    lastName: "",
    timer: null,
  });

  Chat.sendToPlayer(player, `Bem-vindo(a) a Hogwarts, ${player.nickname}!`, {
    author: "Hogwarts RP",
    color: 0xffd700ff,
  });
  Chat.sendToPlayer(player, "Use /ajuda para ver os comandos disponiveis.", {
    author: "Hogwarts RP",
    color: 0xc9b37aff,
  });

  console.log(
    `[${RESOURCE_NAME}] ${player.nickname} conectou | accountId=${player.accountId || "(vazio)"} | admin=${isAdmin(player)} | ` +
      `cargo=${roleLabel(getRole(player))}`
  );
  // O cargo e reconhecido pelo accountId assim que o jogador entra.
  const role = getRole(player);
  if (role) {
    Chat.sendToPlayer(player, `Cargo na Academia: ${roleLabel(role)}.`, { author: "Academia de Hogwarts", color: 0xc8a96aff });
  }
});

Events.on("worldReady", (player) => {
  const profile = ensureProfile(player);
  if (profile.house) {
    player.house = profile.house;
  }
});

Events.on("playerDisconnect", (player) => {
  // ensureProfile usa a chave guardada se o accountId ja estiver vazio.
  const profile = ensureProfile(player);
  profile.lastSeen = Date.now();

  // Grava a posicao de saida so se o jogador ja tinha passado pela tela de
  // spawn (senao seria a escola, onde o jogo o coloca durante a conexao).
  // Se location() nao estiver mais disponivel, fica a ultima gravada pelo
  // snapshot periodico. Nunca usa player.position, que pode estar velho.
  recordLastPosition(player, 0);

  positionTracked.delete(player.id);
  spawnPending.delete(player.id);
  pendingTeleports.delete(player.id);
  worldLoaded.delete(player.id);
  clearCharacterFlow(player.id);
  inventoryReady.delete(player.id);
  deathLocked.delete(player.id);
  spawnPickers.delete(player.id);

  dirty = true;

  // Salva na hora: o jogador pode nao voltar tao cedo.
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveData();
  sessionKeys.delete(player.id);

  console.log(`[${RESOURCE_NAME}] ${player.nickname} saiu; perfil salvo.`);
});

// Comandos do console do servidor (uso exclusivo do dono da maquina).
Events.on("consoleCommand", (command, args) => {
  if (command === "hcrp:save") {
    dirty = true;
    saveData();
    console.log(`[${RESOURCE_NAME}] salvamento forcado concluido.`);
    return;
  }

  if (command === "hcrp:who") {
    const players = PlayerManager.getAll();
    if (players.length === 0) {
      console.log(`[${RESOURCE_NAME}] ninguem conectado.`);
      return;
    }

    for (const player of players) {
      const profile = ensureProfile(player);
      console.log(
        `[${RESOURCE_NAME}] ${player.nickname} | accountId=${player.accountId || "(vazio)"} | ` +
          `casa=${profile.house || "nenhuma"} | galeoes=${profile.galleons} | admin=${isAdmin(player)}`
      );
    }
    return;
  }

  if (command === "hcrp:admin") {
    const action = (args[0] || "").toLowerCase();
    const accountId = (args[1] || "").trim();

    if (action === "list") {
      console.log(`[${RESOURCE_NAME}] admins: ${adminList.join(", ") || "(nenhum)"}`);
      return;
    }

    if ((action === "add" || action === "remove") && accountId) {
      if (action === "add" && !adminList.includes(accountId)) {
        adminList.push(accountId);
      }
      if (action === "remove") {
        adminList = adminList.filter((id) => id !== accountId);
      }
      if (saveAdmins()) {
        console.log(
          `[${RESOURCE_NAME}] admin ${action}: ${accountId}. Admin agora: ${isAdminById(accountId)} ` +
            `(salvo em data/hogwarts-rp/admins.json).`
        );
      }
      return;
    }

    console.log(`[${RESOURCE_NAME}] uso: hcrp:admin add <accountId> | remove <accountId> | list`);
    return;
  }

  // Cargos da Academia pelo console (ex.: nomear o primeiro Diretor).
  if (command === "hcrp:cargo") {
    const action = (args[0] || "").toLowerCase();
    if (action === "list") {
      const members = listStaff();
      if (members.length === 0) console.log(`[${RESOURCE_NAME}] equipe da Academia vazia.`);
      for (const member of members) {
        console.log(`[${RESOURCE_NAME}] ${roleLabel(member.role)} | ${member.name} | accountId=${member.accountId}`);
      }
      return;
    }
    const accountId = (args[1] || "").trim();
    if (action === "set" && accountId && isStaffRole((args[2] || "").toLowerCase())) {
      const result = setRole(null, accountId, /** @type {StaffRole} */ ((args[2] || "").toLowerCase()));
      console.log(`[${RESOURCE_NAME}] ${result.message}`);
      return;
    }
    if (action === "remove" && accountId) {
      const result = setRole(null, accountId, null);
      console.log(`[${RESOURCE_NAME}] ${result.message}`);
      return;
    }
    console.log(`[${RESOURCE_NAME}] uso: hcrp:cargo set <accountId> <diretor|vice|professor> | remove <accountId> | list`);
  }
});

/**
 * @param {string} accountId
 * @returns {boolean}
 */
function isAdminById(accountId) {
  return adminList.includes(accountId);
}

// ---------------------------------------------------------------------------
// Seleção de Spawn
// ---------------------------------------------------------------------------

/**
 * Jogadores que receberam a tela de spawn e ainda nao escolheram.
 * Sem isso o cliente poderia reenviar "hcrp-spawn:select" a qualquer momento
 * e se teleportar de graca (o payload vindo do cliente nao e confiavel).
 * @type {Set<number>}
 */
const spawnPending = new Set();

/**
 * Estado da tela de personagem de cada conexao (criar ou selecionar).
 * @type {Map<number, { mode: "create"|"select", previousSeen: number, opened: boolean, submitted: boolean, done: boolean, firstName: string, lastName: string, timer: any }>}
 */
const characterFlow = new Map();

/**
 * Dados da tela de spawn, guardados ate o jogador antigo clicar em "Voltar ao Mundo Bruxo".
 * @type {Map<number, unknown>}
 */
const pendingSpawnData = new Map();

/**
 * Destino escolhido antes do mundo do jogador terminar de carregar.
 * O teleporte e feito assim que chegar o evento loadingFinished.
 * @type {Map<number, { id: string, x: number, y: number, z: number, yaw: number }>}
 */
const pendingTeleports = new Map();

/**
 * Jogadores cujo mundo ja carregou (loadingFinished) nesta conexao.
 * @type {Set<number>}
 */
const worldLoaded = new Set();

/**
 * Jogadores que ja passaram pelo spawn nesta conexao: so destes a posicao
 * e gravada como "Ultima localizacao".
 * @type {Set<number>}
 */
const positionTracked = new Set();

// ---------------------------------------------------------------------------
// Trava de morte (usada pelo hcrp-death)
// ---------------------------------------------------------------------------
// Enquanto o jogador esta morto, TODOS os resources recusam chat, comandos,
// inventario, menus e lojas no servidor (o cliente tambem bloqueia, mas nao
// confiamos nele). O estado vive aqui porque todo resource ja depende do core.

/** @type {Set<number>} */
const deathLocked = new Set();

/**
 * @param {Player} player
 * @param {boolean} locked
 */
function setDeathLocked(player, locked) {
  if (!player) return;
  if (locked) deathLocked.add(player.id);
  else deathLocked.delete(player.id);
}

/**
 * O jogador esta morto (tela de morte ativa)? Resources usam isto para recusar acoes.
 * @param {Player} player
 * @returns {boolean}
 */
function isDeathLocked(player) {
  return Boolean(player) && deathLocked.has(player.id);
}

/**
 * Escolha de spawn aberta por outro resource (ex.: depois de desistir na tela
 * de morte). O jogador so pode escolher os locais do config (nunca "last") e
 * a escolha vai para o callback em vez do teleporte normal.
 * @type {Map<number, (location: { id: string, x: number, y: number, z: number, yaw: number }) => void>}
 */
const spawnPickers = new Map();

/**
 * Abre a tela de spawn sem a "Ultima localizacao" e entrega o local escolhido ao callback.
 * @param {Player} player
 * @param {(location: { id: string, x: number, y: number, z: number, yaw: number }) => void} onSelect
 * @returns {boolean}
 */
function openSpawnPicker(player, onSelect) {
  if (!player || !player.connected || typeof onSelect !== "function") return false;
  const profile = ensureProfile(player);
  const character = profile.character && profile.character.created ? profile.character : null;
  spawnPickers.set(player.id, onSelect);
  // Uma escolha de spawn normal pendente perde a vez: so vale a do picker.
  spawnPending.delete(player.id);
  player.emit(
    "hcrp-spawn:open",
    JSON.stringify({
      characterName: character ? `${character.firstName} ${character.lastName}`.trim() : player.nickname,
      locations: config.spawnLocations.map((loc) => ({ id: loc.id, label: loc.label, x: loc.x, y: loc.y, z: loc.z, yaw: loc.yaw })),
      lastPosition: null,
    })
  );
  return true;
}

/** @param {Player} player */
function cancelSpawnPicker(player) {
  if (player) spawnPickers.delete(player.id);
}

/**
 * Posicao atual do jogador, so se estiver no mapa aberto (Overland). Em
 * mapas separados (masmorras, interiores) as coordenadas nao valem no mapa
 * aberto, entao a ultima posicao do mapa aberto e mantida.
 * @param {Player} player
 * @returns {{ x: number, y: number, z: number, yaw: number }|null}
 */
function readOpenWorldPosition(player) {
  try {
    // location() traz o yaw em graus; player.rotation e um quaternion.
    const loc = typeof player.location === "function" ? player.location() : null;
    if (!loc) return null;
    const area = String(loc.areaId || "").toLowerCase();
    if (area !== "" && area !== "overland") return null;
    if (!Number.isFinite(loc.x) || !Number.isFinite(loc.y) || !Number.isFinite(loc.z)) return null;
    return {
      x: Math.round(loc.x),
      y: Math.round(loc.y),
      z: Math.round(loc.z),
      yaw: Number.isFinite(loc.yaw) ? loc.yaw : 0,
    };
  } catch {
    return null;
  }
}

/**
 * Grava a posicao atual como "Ultima localizacao" do perfil.
 * @param {Player} player
 * @param {number} minMoveCm So grava se andou pelo menos isto desde a ultima gravacao.
 * @returns {boolean} true se o perfil mudou.
 */
function recordLastPosition(player, minMoveCm) {
  if (!positionTracked.has(player.id)) return false;
  const pos = readOpenWorldPosition(player);
  if (!pos) return false;

  const profile = ensureProfile(player);
  const prev = profile.lastPosition;
  if (prev && Math.hypot(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z) < minMoveCm) return false;

  profile.lastPosition = pos;
  return true;
}

/** Snapshot periodico: protege a posicao se o servidor fechar de repente. */
function snapshotPositions() {
  let changed = false;
  for (const player of PlayerManager.getAll()) {
    if (recordLastPosition(player, POSITION_MIN_MOVE_CM)) changed = true;
  }
  if (changed) scheduleSave();
}

/**
 * Comeca a gravar a posicao depois que o teleporte do spawn termina.
 * A espera evita gravar uma leitura antiga (ainda na escola) logo apos o teleporte.
 * @param {Player} player
 */
function startPositionTracking(player) {
  const playerId = player.id;
  const sessionKey = sessionKeys.get(playerId);
  setTimeout(() => {
    // Mesmo jogador, ainda conectado nesta mesma sessao.
    if (sessionKeys.get(playerId) !== sessionKey || spawnPending.has(playerId)) return;
    positionTracked.add(playerId);
  }, POSITION_TRACK_DELAY_MS);
}

/**
 * @param {Player} player
 * @returns {boolean}
 */
function isWorldLoaded(player) {
  if (worldLoaded.has(player.id)) return true;
  try {
    // location() e null ate o cliente chegar num mundo jogavel.
    return typeof player.location === "function" && player.location() !== null;
  } catch {
    return false;
  }
}

/**
 * Resolve o id escolhido para coordenadas. Nunca usa coordenadas do cliente.
 * @param {Player} player
 * @param {string} locationId
 * @returns {{ id: string, x: number, y: number, z: number, yaw: number }}
 */
function resolveSpawnLocation(player, locationId) {
  const profile = ensureProfile(player);

  if (locationId === "last" && profile.lastPosition) {
    const last = profile.lastPosition;
    return { id: "last", x: last.x, y: last.y, z: last.z, yaw: Number(last.yaw) || 0 };
  }

  const configLoc = config.spawnLocations.find((loc) => loc.id === locationId);
  if (configLoc) {
    return { id: configLoc.id, x: configLoc.x, y: configLoc.y, z: configLoc.z, yaw: configLoc.yaw };
  }

  // Fallback para spawn padrão
  return { id: "default", x: config.spawn.x, y: config.spawn.y, z: config.spawn.z, yaw: config.spawn.yaw };
}

/**
 * Gancho de entrada (usado pelo hcrp-death): ao "Voltar ao Mundo Bruxo" decide
 * se o jogador vai direto a um ponto ({ location }) ou se a tela de spawn abre
 * sem a "Ultima localizacao" ({ hideLast: true }). null = fluxo normal.
 * @type {((player: Player) => ({ location?: { id: string, x: number, y: number, z: number, yaw: number }, hideLast?: boolean } | null)) | null}
 */
let spawnInterceptor = null;

/** @param {any} fn */
function setSpawnInterceptor(fn) {
  spawnInterceptor = typeof fn === "function" ? fn : null;
  return true;
}

/**
 * Ja tem varinha (comprou na loja)? Sem varinha nao lanca nada.
 * @param {Player} player
 */
function hasWand(player) {
  return ensureProfile(player).hasWand === true;
}

/**
 * Marca (ou tira) a varinha do personagem e avisa os outros resources.
 * @param {Player} player
 * @param {boolean} value
 */
function setWandOwned(player, value) {
  const profile = ensureProfile(player);
  const next = Boolean(value);
  if (profile.hasWand !== next) {
    profile.hasWand = next;
    dirty = true;
    saveData();
  }
  try {
    Events.emit("hcrp-core:wandChanged", player, next);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao avisar a varinha de ${player.nickname}.`, error);
  }
  return true;
}

/**
 * Esquece a "Ultima localizacao" do jogador (ex.: saiu morto = desistiu) e nao
 * grava a posicao de saida desta conexao.
 * @param {Player} player
 */
function forgetLastPosition(player) {
  positionTracked.delete(player.id);
  const profile = ensureProfile(player);
  if (profile.lastPosition) {
    profile.lastPosition = null;
    dirty = true;
    saveData();
  }
  return true;
}

/**
 * Teleporta o jogador e registra o resultado (status 0 = sucesso).
 * @param {Player} player
 * @param {{ id: string, x: number, y: number, z: number, yaw: number }} location
 */
function teleportToSpawn(player, location) {
  const nickname = player.nickname;
  player
    .teleportAsync(location.x, location.y, location.z, { yaw: location.yaw, snapToGround: true })
    .then((completion) => {
      // Daqui em diante o jogador esta jogando de verdade (no destino, ou onde
      // ficou se o teleporte falhou): sua posicao passa a ser gravada.
      startPositionTracking(player);
      // O personagem ja esta no destino (ou ficou onde estava, se falhou):
      // o cliente do hcrp-spawn pode tirar a tela preta.
      player.emit("hcrp-spawn:arrived", JSON.stringify({ ok: completion.status === 0 }));
      showRevealIfNeeded(player);
      // Outros resources (ex.: hcrp-death) sabem que o jogador chegou ao mundo.
      try {
        Events.emit("hcrp-core:spawned", player, location.id, completion.status);
      } catch (error) {
        console.warn(`[${RESOURCE_NAME}] Falha ao avisar o spawn de ${nickname}.`, error);
      }
      if (completion.status === 0) {
        console.log(`[${RESOURCE_NAME}] ${nickname} spawnou em ${location.id}.`);
        return;
      }
      console.warn(
        `[${RESOURCE_NAME}] Teleporte de ${nickname} para ${location.id} falhou (status=${completion.status}: ` +
          "1 substituido, 2 indisponivel, 3 mundo mudou, 4 falhou, 5 timeout)."
      );
      Chat.sendToPlayer(player, "Nao foi possivel te levar ao local escolhido. Use /ajuda ou chame um admin.", {
        author: "Hogwarts RP",
        color: 0xff6b6bff,
      });
    })
    .catch(() => {
      // Jogador desconectou antes do teleporte terminar.
    });
}

/**
 * Define o spawn do jogador com base na seleção do cliente.
 * @param {Player} player
 * @param {string} locationId
 */
function handleSpawnSelection(player, locationId) {
  const location = resolveSpawnLocation(player, locationId);

  // Respawns (morte, etc.) desta conexao voltam para o local escolhido.
  player.setSpawn({
    position: { x: location.x, y: location.y, z: location.z },
    yaw: location.yaw,
  });

  if (isWorldLoaded(player)) {
    teleportToSpawn(player, location);
  } else {
    // Escolheu ainda na tela de carregamento: teleporte imediato seria
    // recusado (status 2). Guarda e executa no loadingFinished.
    pendingTeleports.set(player.id, location);
  }

  console.log(
    `[${RESOURCE_NAME}] ${player.nickname} escolheu spawn: ${locationId} (${location.x}, ${location.y}, ${location.z})`
  );
}

Events.on("loadingFinished", (player) => {
  worldLoaded.add(player.id);
  openCharacterScreen(player);
  const location = pendingTeleports.get(player.id);
  if (!location) return;
  pendingTeleports.delete(player.id);
  teleportToSpawn(player, location);
});

// IMPORTANTE: eventos enviados pelo cliente com Events.emitServer so chegam em
// handlers registrados com Events.onClient (namespace isolado). Com Events.on
// o servidor nunca recebia a escolha e o jogador ficava parado no spawn padrao.
Events.onClient("hcrp-spawn:select", (player, payload) => {
  // Tela aberta por outro resource (openSpawnPicker): so locais do config.
  const picker = spawnPickers.get(player.id);
  if (picker) {
    /** @type {any} */
    let picked = payload;
    if (typeof picked === "string") {
      try {
        picked = JSON.parse(picked);
      } catch {
        picked = null;
      }
    }
    const pickedId = picked && typeof picked.locationId === "string" ? picked.locationId.trim() : "";
    const configLoc = config.spawnLocations.find((loc) => loc.id === pickedId);
    if (!configLoc) return;
    spawnPickers.delete(player.id);
    try {
      picker({ id: configLoc.id, x: configLoc.x, y: configLoc.y, z: configLoc.z, yaw: configLoc.yaw });
    } catch (error) {
      console.error(`[${RESOURCE_NAME}] Falha ao aplicar o spawn escolhido por ${player.nickname}.`, error);
    }
    return;
  }

  if (!spawnPending.has(player.id)) {
    console.warn(`[${RESOURCE_NAME}] ${player.nickname} enviou hcrp-spawn:select sem tela de spawn aberta; ignorado.`);
    return;
  }

  /** @type {any} */
  let data = payload;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      data = null;
    }
  }

  const locationId = data && typeof data.locationId === "string" ? data.locationId.trim() : "";
  if (locationId.length === 0 || locationId.length > 64) return;

  spawnPending.delete(player.id);
  handleSpawnSelection(player, locationId);
});

// ---------------------------------------------------------------------------
// Inventario nativo: o runtime comeca vazio a cada conexao e descarta tudo ao
// desconectar. Guardamos as linhas no perfil e devolvemos ao conectar.
// ---------------------------------------------------------------------------

/**
 * Jogadores cujo inventario ja foi restaurado nesta conexao. Antes disso as
 * atualizacoes (inventario vazio do inicio) nao podem apagar o que esta salvo.
 * @type {Set<number>}
 */
const inventoryReady = new Set();

/**
 * Copia simples de uma linha do inventario (para JSON).
 * @param {any} row
 */
function serializeInventoryRow(row) {
  /** @type {Record<string, unknown>} */
  const out = {
    itemId: String(row.itemId || ""),
    holder: String(row.holder || ""),
    variation: String(row.variation || ""),
    count: Math.max(0, Math.trunc(Number(row.count) || 0)),
    kind: String(row.kind || "item"),
    unique: Boolean(row.unique),
    identified: Boolean(row.identified),
    equipped: Boolean(row.equipped),
    hoodUp: Boolean(row.hoodUp),
    appearanceOverride: String(row.appearanceOverride || ""),
  };
  if (row.stats && typeof row.stats === "object") out.stats = { ...row.stats };
  return out;
}

/** @param {Player} player */
function restoreNativeInventory(player) {
  inventoryReady.delete(player.id);
  const profile = ensureProfile(player);
  const rows = profile.nativeInventory.filter((row) => row && typeof row.itemId === "string" && Number(row.count) > 0);
  if (rows.length === 0) {
    inventoryReady.add(player.id);
    return;
  }
  const playerId = player.id;
  const sessionKey = sessionKeys.get(playerId);
  try {
    player.inventory.replace(/** @type {any} */ (rows), (err) => {
      if (sessionKeys.get(playerId) !== sessionKey) return;
      if (err) {
        // Nao marca como pronto: o que esta salvo nao e sobrescrito nesta conexao.
        console.warn(`[${RESOURCE_NAME}] Falha ao restaurar o inventario de ${player.nickname}: ${err.message}`);
        return;
      }
      inventoryReady.add(playerId);
    });
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Nao foi possivel restaurar o inventario de ${player.nickname}.`, error);
  }
}

Events.on("playerInventoryUpdated", (player, items) => {
  if (!inventoryReady.has(player.id) || !Array.isArray(items)) return;
  const profile = ensureProfile(player);
  profile.nativeInventory = items.filter((row) => row && row.count > 0).map(serializeInventoryRow);
  scheduleSave();
});

// ---------------------------------------------------------------------------
// Personagem: criacao (jogador novo) e selecao (jogador antigo)
// ---------------------------------------------------------------------------

/** @param {number} playerId */
function clearCharacterFlow(playerId) {
  const flow = characterFlow.get(playerId);
  if (flow && flow.timer) clearTimeout(flow.timer);
  characterFlow.delete(playerId);
  pendingSpawnData.delete(playerId);
}

/**
 * Le o payload de um evento do cliente (objeto ou JSON em texto).
 * @param {unknown} payload
 * @returns {any}
 */
function readClientPayload(payload) {
  if (typeof payload !== "string") return payload && typeof payload === "object" ? payload : null;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

/**
 * Nome do local conhecido mais proximo da ultima posicao do jogador.
 * @param {PlayerProfile} profile
 * @returns {string}
 */
function describeLastLocation(profile) {
  const last = profile.lastPosition;
  if (!last || typeof last !== "object") return "—";
  let best = null;
  let bestDistance = Infinity;
  for (const loc of config.spawnLocations) {
    const distance = Math.hypot(loc.x - last.x, loc.y - last.y, loc.z - last.z);
    if (distance < bestDistance) {
      best = loc;
      bestDistance = distance;
    }
  }
  return best ? best.label : "—";
}

/**
 * Dados do painel "Registro Magico" da tela de selecao.
 * @param {PlayerProfile} profile
 * @param {number} previousSeen
 */
function buildCharacterPanel(profile, previousSeen) {
  const character = profile.character;
  return {
    matricula: profile.matricula,
    name: `${character.firstName} ${character.lastName}`.trim() || profile.nickname,
    house: profile.house ? HOUSE_LABELS[profile.house] || profile.house : null,
    level: character.level,
    knowledge: character.knowledge,
    talentPoints: character.talentPoints,
    galleons: profile.galleons,
    lastLocation: describeLastLocation(profile),
    lastLogin: previousSeen > 0 ? previousSeen : null,
    bloodline: bloodlineLabel(character.bloodline),
    trait: talentLabel(character.trait),
  };
}

/**
 * Abre a tela de criacao/selecao no cliente (uma vez por conexao).
 * @param {Player} player
 */
function openCharacterScreen(player) {
  const flow = characterFlow.get(player.id);
  if (!flow || flow.opened) return;
  flow.opened = true;

  const profile = ensureProfile(player);
  if (flow.mode === "select") {
    // O avatar da tela de selecao veste o visual salvo do personagem.
    if (profile.character.look) {
      try {
        player.setLook(profile.character.look);
      } catch (error) {
        console.warn(`[${RESOURCE_NAME}] Nao foi possivel aplicar o visual salvo de ${player.nickname}.`, error);
      }
    }
    player.emit(
      "hcrp-character:open",
      JSON.stringify({ mode: "select", panel: buildCharacterPanel(profile, flow.previousSeen) })
    );
    return;
  }

  player.emit("hcrp-character:open", JSON.stringify({ mode: "create" }));
}

/**
 * Conclui a criacao: grava nome, visual e linhagem sorteada, e leva o
 * personagem novo ao Expresso de Hogwarts.
 * @param {Player} player
 * @param {any} look
 */
function finalizeCharacter(player, look) {
  const flow = characterFlow.get(player.id);
  if (!flow || flow.mode !== "create" || !flow.submitted || flow.done) return;
  flow.done = true;
  if (flow.timer) {
    clearTimeout(flow.timer);
    flow.timer = null;
  }

  let finalLook = look && typeof look === "object" ? look : null;
  if (!finalLook) {
    try {
      finalLook = player.getLook();
    } catch {
      finalLook = null;
    }
  }

  const profile = ensureProfile(player);
  profile.character = {
    ...profile.character,
    created: true,
    firstName: flow.firstName,
    lastName: flow.lastName,
    look: finalLook,
    bloodline: null,
    trait: null,
    revealed: false,
  };
  // Personagem novo comeca sem varinha (e sem magias: ver hcrp-core:characterCreated).
  profile.hasWand = false;
  dirty = true;
  saveData();
  notifyProfileChanged(player);
  // hcrp-admin e hcrp-escmenu apagam as magias liberadas/equipadas da conta.
  try {
    Events.emit("hcrp-core:characterCreated", player);
  } catch (error) {
    console.warn(`[${RESOURCE_NAME}] Falha ao avisar o personagem novo de ${player.nickname}.`, error);
  }

  player.emit("hcrp-character:close", "{}");
  characterFlow.delete(player.id);
  pendingSpawnData.delete(player.id);

  console.log(
    `[${RESOURCE_NAME}] ${player.nickname} criou o personagem ${flow.firstName} ${flow.lastName}.`
  );
  giveStarterKit(player);
  handleSpawnSelection(player, NEW_CHARACTER_SPAWN_ID);
}

/**
 * Entrega o kit inicial uma unica vez por perfil. A marca (starterKitAt) e
 * gravada junto com os itens, antes de salvar: reconectar, trocar de mapa ou
 * recriar o personagem nao entrega de novo.
 * @param {Player} player
 */
function giveStarterKit(player) {
  const profile = ensureProfile(player);
  if (Number(profile.starterKitAt) > 0) return;

  // Confere os itens no catalogo da loja (se o hcrp-economy estiver ativo).
  /** @type {Set<string>|null} */
  let known = null;
  try {
    const economy = /** @type {any} */ (Imports.get("hcrp-economy")).economy;
    if (economy && typeof economy.getCatalog === "function") {
      known = new Set(economy.getCatalog().map((/** @type {any} */ item) => item.id));
    }
  } catch {
    known = null;
  }

  /** @type {string[]} */
  const given = [];
  for (const entry of STARTER_KIT) {
    if (known && !known.has(entry.itemId)) {
      console.warn(`[${RESOURCE_NAME}] kit inicial: ${entry.itemId} nao existe no catalogo; ignorado.`);
      continue;
    }
    const current = Math.max(0, Math.trunc(Number(profile.items[entry.itemId]) || 0));
    const room = Math.max(0, STARTER_KIT_MAX_STACK - current);
    const quantity = Math.min(room, entry.quantity);
    if (quantity <= 0) continue;
    profile.items[entry.itemId] = current + quantity;
    given.push(`${quantity}x ${entry.itemId}`);
  }

  profile.starterKitAt = Date.now();
  dirty = true;
  saveData();
  notifyProfileChanged(player);
  console.log(`[${RESOURCE_NAME}] kit inicial entregue a ${player.nickname}: ${given.join(", ") || "nada (sem espaco)"}.`);
  try {
    Chat.sendToPlayer(player, "Voce recebeu o kit inicial: 3 paes, 3 aguas e 2 pocoes de cura. Veja no inventario (ESC).", {
      author: "Hogwarts RP",
      color: 0xd4af37ff,
    });
  } catch {
    // Jogador saindo.
  }
}

/**
 * Oferece a revelacao (sorteio de linhagem e talento) enquanto o jogador
 * ainda nao sorteou. O sorteio em si acontece em hcrp-character:reveal.
 * @param {Player} player
 */
function showRevealIfNeeded(player) {
  const playerId = player.id;
  const sessionKey = sessionKeys.get(playerId);
  const profile = ensureProfile(player);
  if (!profile.character.created || profile.character.revealed) return;

  setTimeout(() => {
    if (sessionKeys.get(playerId) !== sessionKey) return;
    if (ensureProfile(player).character.revealed) return;
    player.emit("hcrp-character:reveal-open", "{}");
  }, REVEAL_POPUP_DELAY_MS);
}

// Sorteio da revelacao: so uma vez por personagem, decidido pelo servidor.
Events.onClient("hcrp-character:reveal", (player) => {
  if (!characterFlowIdle(player)) return;
  const profile = ensureProfile(player);
  if (!profile.character.created || profile.character.revealed) return;

  const bloodline = rollWeighted(BLOODLINES);
  const talent = rollWeighted(TALENTS);
  profile.character.bloodline = bloodline.id;
  profile.character.trait = talent.id;
  profile.character.revealed = true;
  dirty = true;
  saveData();
  notifyProfileChanged(player);

  player.emit(
    "hcrp-character:reveal-result",
    JSON.stringify({
      bloodline: bloodline.label,
      talent: { label: talent.label, description: talent.description },
    })
  );
  console.log(`[${RESOURCE_NAME}] ${player.nickname} revelou: ${bloodline.label} / ${talent.label}.`);
});

/** O jogador nao esta no meio da criacao/selecao. @param {Player} player */
function characterFlowIdle(player) {
  return !characterFlow.has(player.id);
}

// O jogador confirmou a criacao: o servidor valida o nome e espera o visual
// (Creator.commit no cliente gera playerAppearanceChanged).
Events.onClient("hcrp-character:create", (player, payload) => {
  const flow = characterFlow.get(player.id);
  if (!flow || flow.mode !== "create" || !flow.opened || flow.submitted) return;

  const data = readClientPayload(payload);
  const firstName = sanitizeCharacterName(data && data.firstName);
  const lastName = sanitizeCharacterName(data && data.lastName);
  if (!firstName || !lastName) {
    player.emit(
      "hcrp-character:error",
      JSON.stringify({ message: "Informe nome e sobrenome com 2 a 16 letras." })
    );
    return;
  }

  flow.submitted = true;
  flow.firstName = firstName;
  flow.lastName = lastName;
  // Se o aviso de visual nao chegar, usa o visual atual do jogador.
  flow.timer = setTimeout(() => finalizeCharacter(player, null), LOOK_WAIT_MS);
});

Events.on("playerAppearanceChanged", (player, look) => {
  finalizeCharacter(player, look);
});

// Jogador antigo clicou em "Voltar ao Mundo Bruxo": abre a escolha de spawn.
Events.onClient("hcrp-character:continue", (player) => {
  const flow = characterFlow.get(player.id);
  if (!flow || flow.mode !== "select" || !flow.opened) return;
  const spawnData = pendingSpawnData.get(player.id);
  characterFlow.delete(player.id);
  pendingSpawnData.delete(player.id);

  /** @type {any} */
  let decision = null;
  try {
    decision = spawnInterceptor ? spawnInterceptor(player) : null;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha no gancho de entrada para ${player.nickname}.`, error);
    decision = null;
  }

  // Ponto imposto (ex.: voltou morto depois de o servidor reiniciar): sem tela de spawn.
  const forced = decision && decision.location;
  if (forced && [forced.x, forced.y, forced.z].every((value) => Number.isFinite(Number(value)))) {
    const location = {
      id: String(forced.id || "imposto"),
      x: Number(forced.x),
      y: Number(forced.y),
      z: Number(forced.z),
      yaw: Number(forced.yaw) || 0,
    };
    player.emit("hcrp-character:close", "{}");
    if (isWorldLoaded(player)) teleportToSpawn(player, location);
    else pendingTeleports.set(player.id, location);
    console.log(`[${RESOURCE_NAME}] ${player.nickname} volta direto para ${location.id} (${location.x}, ${location.y}, ${location.z}).`);
    return;
  }

  const data = /** @type {any} */ (spawnData || { locations: [], lastPosition: null });
  if (decision && decision.hideLast) data.lastPosition = null;
  spawnPending.add(player.id);
  player.emit("hcrp-character:close", "{}");
  player.emit("hcrp-spawn:open", JSON.stringify(data));
});

// ---------------------------------------------------------------------------
// API para os outros resources
// ---------------------------------------------------------------------------

Exports.register("store", {
  getConfig: () => config,
  setSpawnInterceptor,
  forgetLastPosition,
  hasWand,
  setWandOwned,
  /** Ja esta jogando (passou da tela de personagem e chegou ao mundo)? */
  isInWorld: (/** @type {Player} */ player) => Boolean(player) && positionTracked.has(player.id),
  ensureProfile,
  getProfile,
  getPublicProfile,
  getRegisteredCount,
  listProfiles,
  getNeeds,
  setHunger,
  addHunger,
  setThirst,
  addThirst,
  restoreNeedsOnRevive,
  setHouse,
  resetHouse,
  isAdmin,
  isProfessor,
  // Cargos da Academia
  STAFF_ROLES,
  roleLabel,
  getRole,
  getRoleById,
  hasAcademyRole,
  canManageStaff,
  assignableRoles,
  setRole,
  listStaff,
  staffLog,
  displayNameById,
  addGalleons,
  spendGalleons,
  transferGalleons,
  addItem,
  removeItem,
  // Morte (hcrp-death)
  setDeathLocked,
  isDeathLocked,
  openSpawnPicker,
  cancelSpawnPicker,
  saveNow: () => {
    dirty = true;
    saveData();
  },
});
