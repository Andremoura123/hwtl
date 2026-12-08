/**
 * hcrp-houses
 * ------------------------------------------------------------------
 * Cerimonia do Chapeu Seletor no Salao Principal.
 *
 * Nao existe mais escolha direta de casa. O jogador entra sem casa e so a
 * recebe sentando na cadeira diante do Chapeu Seletor (tecla F), quando a
 * selecao estiver aberta (Academia > Mundo > Chapeu Seletor). O Chapeu faz
 * perguntas uma a uma e espera cada resposta; o servidor sorteia as perguntas,
 * guarda o peso de cada resposta, soma os pontos e decide a casa. O cliente so
 * recebe texto e devolve o indice da resposta escolhida.
 *
 * Seguranca:
 *   - uma cerimonia por jogador e uma cadeira por vez (um ocupante);
 *   - cada pergunta tem numero (step) e so aceita uma resposta;
 *   - a casa so e gravada no fim, pelo servidor (core.setHouse);
 *   - desconectar, levantar ou ficar parado demais encerra sem casa.
 *
 * A posicao da cadeira fica salva em data/hogwarts-rp/sorting-chair.json.
 */

const fs = require("fs");
const path = require("path");

const RESOURCE_NAME = "hcrp-houses";
const DATA_DIR = path.join(process.cwd(), "data", "hogwarts-rp");
const CHAIR_FILE = path.join(DATA_DIR, "sorting-chair.json");

/** @type {any} */
const core = Imports.get("hcrp-core").store;

const HOUSE_IDS = ["Gryffindor", "Hufflepuff", "Ravenclaw", "Slytherin"];

const HOUSES = [
  {
    id: "Gryffindor",
    key: "G",
    name: "Grifinória",
    animal: "Leão",
    element: "Fogo",
    traits: "Coragem, ousadia e determinação",
    color: "#a3262a",
    colorSoft: "#e7b6b8",
    chatColor: 0xa3262aff,
  },
  {
    id: "Slytherin",
    key: "S",
    name: "Sonserina",
    animal: "Serpente",
    element: "Água",
    traits: "Ambição, astúcia e liderança",
    color: "#1f6b4a",
    colorSoft: "#b7d8c9",
    chatColor: 0x1f6b4aff,
  },
  {
    id: "Ravenclaw",
    key: "R",
    name: "Corvinal",
    animal: "Águia",
    element: "Ar",
    traits: "Inteligência, criatividade e sabedoria",
    color: "#2c4f8f",
    colorSoft: "#b9c8e4",
    chatColor: 0x2c4f8fff,
  },
  {
    id: "Hufflepuff",
    key: "H",
    name: "Lufa-Lufa",
    animal: "Texugo",
    element: "Terra",
    traits: "Lealdade, justiça e dedicação",
    color: "#b08a1e",
    colorSoft: "#eadcae",
    chatColor: 0xb08a1eff,
  },
];

/** @typedef {"G"|"H"|"R"|"S"} HouseKey */
/** @type {HouseKey[]} */
const HOUSE_KEYS = ["G", "H", "R", "S"];

// ---------------------------------------------------------------------------
// Banco de perguntas do Chapeu Seletor
// ---------------------------------------------------------------------------
// Cada resposta soma pontos para uma ou mais casas (3 = traco principal,
// 1 = secundario). O servidor sorteia as perguntas, embaralha as respostas e
// guarda sozinho o peso de cada uma: o cliente so recebe o texto.
//   G = Grifinoria (coragem, ousadia, determinacao, bravura)
//   H = Lufa-Lufa  (lealdade, justica, paciencia, dedicacao, honestidade)
//   R = Corvinal   (inteligencia, criatividade, sabedoria, curiosidade)
//   S = Sonserina  (ambicao, astucia, lideranca, determinacao por objetivos)

/** @typedef {{ G?: number, H?: number, R?: number, S?: number }} Weights */
/** @typedef {{ text: string, w: Weights }} Answer */
/** @typedef {{ id: string, trait: string, text: string, answers: Answer[] }} Question */

const QUESTIONS_PER_CEREMONY = 6;

/** @type {Question[]} */
const QUESTIONS = [
  {
    id: "irrita",
    trait: "valores",
    text: "O que mais te irrita numa pessoa?",
    answers: [
      { text: "Covardia.", w: { G: 3 } },
      { text: "Egoísmo.", w: { H: 3 } },
      { text: "Ignorância.", w: { R: 3 } },
      { text: "Fraqueza.", w: { S: 3 } },
    ],
  },
  {
    id: "medo",
    trait: "medo",
    text: "Qual é o seu maior medo?",
    answers: [
      { text: "Fugir quando importa.", w: { G: 3 } },
      { text: "Ficar sozinho.", w: { H: 3 } },
      { text: "Ficar sem respostas.", w: { R: 3 } },
      { text: "Ser um ninguém.", w: { S: 3 } },
    ],
  },
  {
    id: "elogio",
    trait: "orgulho",
    text: "Qual elogio mais te deixaria orgulhoso?",
    answers: [
      { text: "\"Você é corajoso.\"", w: { G: 3 } },
      { text: "\"Posso contar com você.\"", w: { H: 3 } },
      { text: "\"Você é brilhante.\"", w: { R: 3 } },
      { text: "\"Você chegou longe.\"", w: { S: 3 } },
    ],
  },
  {
    id: "decidir",
    trait: "decisão",
    text: "Na hora de decidir, você segue...",
    answers: [
      { text: "O instinto.", w: { G: 3 } },
      { text: "O que é justo.", w: { H: 3 } },
      { text: "A lógica.", w: { R: 3 } },
      { text: "O que me favorece.", w: { S: 3 } },
    ],
  },
  {
    id: "grupo",
    trait: "liderança",
    text: "Num grupo, quem é você?",
    answers: [
      { text: "Quem vai na frente.", w: { G: 3 } },
      { text: "Quem mantém todos unidos.", w: { H: 3 } },
      { text: "Quem tem as ideias.", w: { R: 3 } },
      { text: "Quem dá as ordens.", w: { S: 3 } },
    ],
  },
  {
    id: "derrota",
    trait: "persistência",
    text: "Como você lida com uma derrota?",
    answers: [
      { text: "Tento de novo, na hora.", w: { G: 3 } },
      { text: "Aceito e sigo em frente.", w: { H: 3 } },
      { text: "Descubro onde errei.", w: { R: 3 } },
      { text: "Nunca esqueço.", w: { S: 3 } },
    ],
  },
  {
    id: "regras",
    trait: "regras",
    text: "Para você, regras existem para...",
    answers: [
      { text: "Serem desafiadas.", w: { G: 3 } },
      { text: "Proteger todo mundo.", w: { H: 3 } },
      { text: "Serem entendidas.", w: { R: 3 } },
      { text: "Serem contornadas.", w: { S: 3 } },
    ],
  },
  {
    id: "sucesso",
    trait: "ambição",
    text: "O que é sucesso para você?",
    answers: [
      { text: "Um grande feito.", w: { G: 3 } },
      { text: "Gente querida por perto.", w: { H: 3 } },
      { text: "Saber mais que ontem.", w: { R: 3 } },
      { text: "Poder e influência.", w: { S: 3 } },
    ],
  },
  {
    id: "dia-livre",
    trait: "interesses",
    text: "Num dia livre, você prefere...",
    answers: [
      { text: "Explorar o proibido.", w: { G: 3 } },
      { text: "Estar com os amigos.", w: { H: 3 } },
      { text: "Aprender algo novo.", w: { R: 3 } },
      { text: "Fazer contatos úteis.", w: { S: 3 } },
    ],
  },
  {
    id: "defeito",
    trait: "defeito",
    text: "Qual é o seu maior defeito?",
    answers: [
      { text: "Agir sem pensar.", w: { G: 3 } },
      { text: "Confiar demais.", w: { H: 3 } },
      { text: "Pensar demais.", w: { R: 3 } },
      { text: "Querer sempre mais.", w: { S: 3 } },
    ],
  },
  {
    id: "risco",
    trait: "coragem",
    text: "Diante de um risco, você...",
    answers: [
      { text: "Vai em frente.", w: { G: 3 } },
      { text: "Protege quem está junto.", w: { H: 3, G: 1 } },
      { text: "Calcula as chances.", w: { R: 3 } },
      { text: "Só arrisca se valer a pena.", w: { S: 3 } },
    ],
  },
  {
    id: "briga",
    trait: "lealdade",
    text: "Dois amigos brigaram. Você...",
    answers: [
      { text: "Defende quem foi injustiçado.", w: { G: 3, H: 1 } },
      { text: "Tenta fazer as pazes.", w: { H: 3 } },
      { text: "Ouve os dois lados.", w: { R: 3 } },
      { text: "Fica fora. Não é problema seu.", w: { S: 3 } },
    ],
  },
  {
    id: "admira",
    trait: "inspiração",
    text: "Quem você mais admira?",
    answers: [
      { text: "Quem enfrenta o impossível.", w: { G: 3 } },
      { text: "Quem nunca abandona ninguém.", w: { H: 3 } },
      { text: "Quem sabe de tudo.", w: { R: 3 } },
      { text: "Quem chegou ao topo.", w: { S: 3 } },
    ],
  },
  {
    id: "poder",
    trait: "poder",
    text: "Se tivesse muito poder, você...",
    answers: [
      { text: "Lutaria contra injustiças.", w: { G: 3 } },
      { text: "Cuidaria de todos.", w: { H: 3 } },
      { text: "Descobriria os segredos da magia.", w: { R: 3 } },
      { text: "Conquistaria ainda mais.", w: { S: 3 } },
    ],
  },
  {
    id: "palavra",
    trait: "essência",
    text: "Uma palavra que te define.",
    answers: [
      { text: "Ousado.", w: { G: 3 } },
      { text: "Leal.", w: { H: 3 } },
      { text: "Curioso.", w: { R: 3 } },
      { text: "Determinado.", w: { S: 3 } },
    ],
  },
  {
    id: "critica",
    trait: "orgulho",
    text: "Quando te criticam, você...",
    answers: [
      { text: "Rebate na hora.", w: { G: 3 } },
      { text: "Fica chateado, mas perdoa.", w: { H: 3 } },
      { text: "Avalia se faz sentido.", w: { R: 3 } },
      { text: "Guarda para depois.", w: { S: 3 } },
    ],
  },
  {
    id: "dupla",
    trait: "trabalho",
    text: "Num trabalho em dupla, você...",
    answers: [
      { text: "Pega a parte mais difícil.", w: { G: 3 } },
      { text: "Divide tudo por igual.", w: { H: 3 } },
      { text: "Pesquisa além do pedido.", w: { R: 3 } },
      { text: "Garante a nota máxima.", w: { S: 3 } },
    ],
  },
  {
    id: "legado",
    trait: "legado",
    text: "Como você quer ser lembrado?",
    answers: [
      { text: "Como um herói.", w: { G: 3 } },
      { text: "Como um bom amigo.", w: { H: 3 } },
      { text: "Como um gênio.", w: { R: 3 } },
      { text: "Como uma lenda.", w: { S: 3 } },
    ],
  },
];

/**
 * Pergunta final de desempate: cada resposta vale para UMA casa. O servidor
 * mostra so as respostas das casas empatadas.
 * @type {Array<{ id: string, text: string, answers: Record<"G"|"H"|"R"|"S", string> }>}
 */
const TIEBREAKERS = [
  {
    id: "essencia",
    text: "Hmmm... ainda estou dividido. Sem pensar: o que você é, no fundo?",
    answers: {
      G: "Destemido.",
      H: "Fiel.",
      R: "Sábio.",
      S: "Ambicioso.",
    },
  },
  {
    id: "escolha",
    text: "Você está me deixando em dúvida... Só pode ter uma. Qual?",
    answers: {
      G: "Glória.",
      H: "Amizade.",
      R: "Sabedoria.",
      S: "Poder.",
    },
  },
  {
    id: "perder",
    text: "Interessante... muito interessante. O que você mais teme perder?",
    answers: {
      G: "A minha honra.",
      H: "Quem confia em mim.",
      R: "A minha curiosidade.",
      S: "O que conquistei.",
    },
  },
];

/**
 * Falas do Chapeu: o texto da tela e o mesmo do audio. O "id" e o nome do
 * arquivo de voz em ui/voice/ (ex.: intro-1.mp3); as perguntas usam
 * "pergunta-<id>" e os desempates "desempate-<id>". Reticencias marcam pausas
 * e exclamacoes, enfase: isso orienta a IA de voz, entao mantenha a pontuacao.
 * Roteiro completo para gerar as vozes: docs/roteiro-voz-chapeu.md
 * @typedef {{ id: string, text: string }} Line
 */

/** Aberturas da cerimonia (uma e sorteada). @type {Line[]} */
const INTROS = [
  { id: "intro-1", text: "Hmmm... mais uma cabeça nova. Fique quietinho, sim? Eu preciso me concentrar... Há tanta coisa aí dentro." },
  { id: "intro-2", text: "Ora, ora... há quanto tempo eu não sentia uma mente tão inquieta! Responda com sinceridade... eu sempre sei quando tentam me enganar." },
  { id: "intro-3", text: "Ahh... você esperou muito por este momento, não foi? Eu também. Não existe resposta errada... apenas a verdade sobre quem você é." },
];

/** Comentario do Chapeu depois de uma resposta, pela casa que ela mais favorece. @type {Record<"G"|"H"|"R"|"S", Line[]>} */
const REACTIONS = {
  G: [
    { id: "reacao-g1", text: "Hmm... há fogo em você. Muito fogo!" },
    { id: "reacao-g2", text: "Ousadia não lhe falta... isso eu vejo bem." },
    { id: "reacao-g3", text: "Corajoso... ou imprudente? Hmm... veremos." },
  ],
  H: [
    { id: "reacao-h1", text: "Ahh... um coração leal. Que interessante." },
    { id: "reacao-h2", text: "Justo... e paciente. Hmm, muito bem." },
    { id: "reacao-h3", text: "Você se importa com as pessoas... Isso é raro, sabia?" },
  ],
  R: [
    { id: "reacao-r1", text: "Uma mente afiada... sem dúvida alguma." },
    { id: "reacao-r2", text: "Curiosidade... ah, quanta curiosidade!" },
    { id: "reacao-r3", text: "Você pensa antes de agir. Gosto disso... gosto muito." },
  ],
  S: [
    { id: "reacao-s1", text: "Ahh... ambição. Posso sentir daqui." },
    { id: "reacao-s2", text: "Astuto... muito astuto. Hmm." },
    { id: "reacao-s3", text: "Você sabe exatamente o que quer... não sabe?" },
  ],
};

/**
 * Falas ja gravadas que servem depois de qualquer resposta. Entram (nesta
 * ordem) quando as 3 reacoes da casa ja sairam; nenhuma fala se repete.
 * @type {Line[]}
 */
const EXTRA_REACTIONS = [
  INTROS[1], // "Ora, ora... ha quanto tempo eu nao sentia uma mente tao inquieta!..."
  REACTIONS.S[2], // "Voce sabe exatamente o que quer... nao sabe?"
  INTROS[2], // "Ahh... voce esperou muito por este momento..."
  INTROS[0], // "Hmmm... mais uma cabeca nova..."
];

/** O Chapeu pensa em voz alta antes do veredito (uma e sorteada). @type {Line[]} */
const THINKING = [
  { id: "pensando-1", text: "Hmmm... difícil. Muito difícil... Mas eu já vi o bastante. Sim... agora está claro." },
  { id: "pensando-2", text: "Muito bem... já sei tudo o que precisava saber. Não há dúvida alguma." },
  { id: "pensando-3", text: "Interessante... realmente interessante. Sim, sim... eu sei exatamente onde colocar você." },
];

/** Fala final antes do anuncio, por casa. @type {Record<"G"|"H"|"R"|"S", Line>} */
const VERDICTS = {
  G: { id: "veredito-g", text: "Coragem... ousadia... e um coração que não foge da luta. Só existe um lugar para você..." },
  H: { id: "veredito-h", text: "Leal... justo... e incansável. Você será muito feliz em..." },
  R: { id: "veredito-r", text: "Uma mente brilhante... sedenta por saber. O seu lugar é em..." },
  S: { id: "veredito-s", text: "Ambição e astúcia como poucas vezes eu vi... Você fará grandes coisas em..." },
};

/** O grito com o nome da casa (arquivo de voz de cada uma). */
const HOUSE_SHOUT_VOICE = { G: "casa-grifinoria", H: "casa-lufa-lufa", R: "casa-corvinal", S: "casa-sonserina" };

/**
 * Falas como o cliente recebe: o texto e o arquivo de voz que toca junto.
 * @param {Line[]} lines
 */
function voiceLines(lines) {
  return lines.filter(Boolean).map((line) => ({ text: line.text, voice: line.id }));
}

// ---------------------------------------------------------------------------
// Parametros
// ---------------------------------------------------------------------------

const CHAIR_KEY = "hcrp-sorting-chair";
const HAT_KEY = "hcrp-sorting-hat";
const HAT_CHARACTER_ID = "SortingHat";
/** Distancia horizontal maxima (cm) da cadeira para poder sentar. */
const SIT_RANGE_CM = 300;
/** Diferenca de altura maxima (cm): quem esta em outro andar nao senta. */
const SIT_FLOOR_CM = 250;
/** Sem resposta por este tempo, a cerimonia termina sem casa. */
const ANSWER_TIMEOUT_MS = 4 * 60 * 1000;
/**
 * Rede de seguranca do resultado: so libera a cadeira por tempo se a tela do
 * jogador nunca avisar o fim. Quem encerra de verdade e o cliente
 * (hcrp-houses:finish), depois da voz e do brasao. A apresentacao mais longa
 * (pensando ~15 s + veredito ~12 s + casa ~3 s + brasao ~12 s) passa de 40 s;
 * com 25 s o servidor cortava a fala do Chapeu no meio.
 */
const RESULT_HOLD_MS = 90000;
const SIT_COOLDOWN_MS = 1500;
const CHAT_AUTHOR = "Chapéu Seletor";
const CHAT_COLOR = 0xffd700ff;
const SORTING_CLOSED_MESSAGE = "A seleção está fechada. Aguarde um professor abrir a cerimônia do Chapéu Seletor.";

/**
 * Animacoes de sentar do proprio jogo (caminhos conferidos no indice dos paks):
 * a pose do jogador sentado em cadeira, masculina e feminina, e duas reservas
 * de NPC. O cliente tenta na ordem; a do sorting-chair.json (sitClip) vem antes.
 */
const SIT_CLIP_MALE = "/Game/Animation/Human/AnimForge/Body/SittingPoseGroups/Player/YM/SitChair/Idle/HU_YM_YF_SitChair_Idle_anm.HU_YM_YF_SitChair_Idle_anm";
const SIT_CLIP_FEMALE = "/Game/Animation/Human/AnimForge/Body/SittingPoseGroups/Player/YF/SitChair/Idle/HU_YF_SitChair_Idle_anm.HU_YF_SitChair_Idle_anm";
const SIT_CLIP_FALLBACKS = [
  "/Game/Animation/Human/Stations/Sitting/STUM_STN_SIT_Couch_Observe_Upright_ANM.STUM_STN_SIT_Couch_Observe_Upright_ANM",
  "/Game/Animation/Human/Stations/Sitting/STU_STN_SIT_Desk_Bored_v01_anm.STU_STN_SIT_Desk_Bored_v01_anm",
];

/**
 * Ordem de animacoes para este jogador (a do corpo dele primeiro).
 * @param {Player} player
 */
function sitClipsFor(player) {
  let gender = "";
  try {
    gender = String(/** @type {any} */ (player).gender || "");
    if (!gender) {
      const look = player.getLook();
      gender = look && look.gender ? String(look.gender) : "";
    }
  } catch {
    gender = "";
  }
  const own = gender === "female" ? [SIT_CLIP_FEMALE, SIT_CLIP_MALE] : [SIT_CLIP_MALE, SIT_CLIP_FEMALE];
  const custom = chair && chair.sitClip ? [chair.sitClip] : [];
  return [...custom, ...own, ...SIT_CLIP_FALLBACKS];
}

/**
 * @typedef {{ x: number, y: number, z: number, yaw: number, model: string, modelYawOffset: number,
 *   hatForward: number, hatUp: number, hatScale: number, seatForward: number, seatHeight: number,
 *   sitClip: string, by: string, at: number }} ChairConfig
 */

/** @type {ChairConfig|null} */
let chair = null;

/**
 * @typedef {{ id: string, playerId: number, accountId: string, step: number, total: number,
 *   questions: Array<{ q: Question, order: number[] }>, scores: Record<HouseKey, number>,
 *   phase: "await"|"busy"|"result", kind: "question"|"tiebreak",
 *   tie: { keys: HouseKey[], text: string } | null, answers: string[], usedLines: Set<string>, robeGiven: boolean,
 *   timer: any, startedAt: number }} Session
 */

/** Cerimonias em andamento: playerId -> sessao. @type {Map<number, Session>} */
const sessions = new Map();
/** Quem esta sentado na cadeira (0 = livre). */
let occupantId = 0;
/** @type {Map<number, number>} */
const lastSitAt = new Map();

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** @template T @param {T[]} list @returns {T} */
function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Sorteia uma fala que ainda nao saiu nesta cerimonia. Nunca repete: se todas
 * da lista ja sairam, devolve null.
 * @param {{ usedLines: Set<string> }} session
 * @param {Line[]} list
 * @returns {Line|null}
 */
function pickLine(session, list) {
  const options = list.filter((line) => !session.usedLines.has(line.id));
  if (options.length === 0) return null;
  const line = pick(options);
  session.usedLines.add(line.id);
  return line;
}

/**
 * Reacao a uma resposta, sem repetir nada na cerimonia. Primeiro as da casa;
 * acabando (o jogador puxou a mesma casa 4 ou 5 vezes), entra a primeira fala
 * livre de EXTRA_REACTIONS. Um jogador puxa no maximo 5 reacoes da mesma casa
 * (3 da casa + 2 extras) e sempre sobram ao menos 2 extras livres. Se mesmo
 * assim nao houver fala nova, o Chapeu fica em silencio (null).
 * @param {{ usedLines: Set<string> }} session
 * @param {HouseKey} key
 * @returns {Line|null}
 */
function pickReaction(session, key) {
  const own = pickLine(session, REACTIONS[key]);
  if (own) return own;
  const extra = EXTRA_REACTIONS.find((line) => !session.usedLines.has(line.id));
  if (!extra) return null;
  session.usedLines.add(extra.id);
  return extra;
}

/** @template T @param {T[]} list @returns {T[]} */
function shuffle(list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function randomId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** @param {number} yaw */
function normYaw(yaw) {
  let value = Number(yaw) % 360;
  if (value > 180) value -= 360;
  if (value <= -180) value += 360;
  return Math.round(value * 10) / 10;
}

/** @param {unknown} value @param {number} min @param {number} max @param {number} fallback */
function clampNum(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/** @param {unknown} payload @returns {any} */
function readPayload(payload) {
  if (typeof payload === "string") {
    try {
      return JSON.parse(payload);
    } catch {
      return null;
    }
  }
  return payload && typeof payload === "object" ? payload : null;
}

/** @param {string} id */
function houseById(id) {
  return HOUSES.find((house) => house.id === id);
}

/** @param {HouseKey} key */
function houseByKey(key) {
  return HOUSES.find((house) => house.key === key);
}

/** @param {{ chatColor: number, key: string }} house */
function publicHouse(house) {
  const { chatColor, ...rest } = /** @type {any} */ (house);
  return rest;
}

/** @param {Player} player @param {string} message @param {number} [color] */
function tell(player, message, color) {
  Chat.sendToPlayer(player, message, { author: CHAT_AUTHOR, color: color || CHAT_COLOR });
}

/** @param {string} path */
function isAssetPath(path) {
  return typeof path === "string" && path.length <= 256 && /^\/[A-Za-z0-9_]+\/[A-Za-z0-9_\/.\-]+$/.test(path);
}

/**
 * Selecao aberta ou fechada pela equipe (Academia > Mundo, no hcrp-escmenu).
 * Sem o hcrp-escmenu carregado, fica aberta.
 * @returns {boolean}
 */
function sortingOpen() {
  try {
    const esc = /** @type {any} */ (Imports.get("hcrp-escmenu"))?.escmenu;
    return esc && typeof esc.isSortingOpen === "function" ? Boolean(esc.isSortingOpen()) : true;
  } catch {
    return true;
  }
}

// ---------------------------------------------------------------------------
// Cadeira e Chapeu no Salao Principal
// ---------------------------------------------------------------------------

/** @param {number} yaw */
function forward(yaw) {
  const rad = (yaw * Math.PI) / 180;
  return { x: Math.cos(rad), y: Math.sin(rad) };
}

/** Ponto (no chao) onde o jogador senta, virado para frente da cadeira. */
function seatPoint() {
  if (!chair) return null;
  const f = forward(chair.yaw);
  return {
    x: Math.round(chair.x + f.x * chair.seatForward),
    y: Math.round(chair.y + f.y * chair.seatForward),
    z: Math.round(chair.z + chair.seatHeight),
    yaw: chair.yaw,
  };
}

/** Ajustes padrao do Chapeu: na cabeca de quem esta sentado. */
const HAT_DEFAULT_FORWARD = 0;
const HAT_DEFAULT_UP = 130;
const HAT_DEFAULT_SCALE = 1;

/**
 * Posicao do Chapeu: medida a partir do ponto de sentar (por padrao, na cabeca
 * do jogador sentado), olhando para o mesmo lado que ele.
 */
function hatPoint() {
  const seat = seatPoint();
  if (!seat || !chair) return null;
  const f = forward(chair.yaw);
  return {
    x: Math.round(seat.x + f.x * chair.hatForward),
    y: Math.round(seat.y + f.y * chair.hatForward),
    z: Math.round(seat.z + chair.hatUp),
    yaw: chair.yaw,
    scale: chair.hatScale,
  };
}

function loadChair() {
  try {
    if (!fs.existsSync(CHAIR_FILE)) {
      chair = null;
      console.log(`[${RESOURCE_NAME}] cadeira do Chapeu ainda nao posicionada. Defina-a em data/hogwarts-rp/sorting-chair.json.`);
      return;
    }
    const raw = JSON.parse(fs.readFileSync(CHAIR_FILE, "utf8")) || {};
    if (![raw.x, raw.y, raw.z, raw.yaw].every((value) => Number.isFinite(Number(value)))) throw new Error("coordenadas invalidas");
    chair = {
      x: Number(raw.x),
      y: Number(raw.y),
      z: Number(raw.z),
      yaw: normYaw(Number(raw.yaw)),
      model: isAssetPath(raw.model) ? raw.model : "",
      modelYawOffset: normYaw(clampNum(raw.modelYawOffset, -360, 360, 0)),
      // hatDistance/hatHeight (versao antiga, Chapeu a frente da cadeira) sao ignorados.
      hatForward: clampNum(raw.hatForward, -300, 800, HAT_DEFAULT_FORWARD),
      hatUp: clampNum(raw.hatUp, -100, 500, HAT_DEFAULT_UP),
      hatScale: clampNum(raw.hatScale, 0.3, 3, HAT_DEFAULT_SCALE),
      seatForward: clampNum(raw.seatForward, -150, 150, 0),
      seatHeight: clampNum(raw.seatHeight, -100, 150, 0),
      sitClip: isAssetPath(raw.sitClip) ? raw.sitClip : "",
      by: String(raw.by || ""),
      at: Number(raw.at) || 0,
    };
    console.log(`[${RESOURCE_NAME}] cadeira do Chapeu em (${chair.x}, ${chair.y}, ${chair.z}) yaw ${chair.yaw}.`);
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao ler sorting-chair.json; a cadeira fica desativada.`, error);
    chair = null;
  }
}

/** Cria (ou recria) a cadeira no mundo. Some sozinha se nao houver modelo. */
function spawnChair() {
  try {
    WorldObject.destroy(CHAIR_KEY);
  } catch {
    // Nao existia.
  }
  if (!chair || !chair.model) return false;
  try {
    WorldObject.create(CHAIR_KEY, chair.model, {
      x: chair.x,
      y: chair.y,
      z: chair.z,
      yaw: normYaw(chair.yaw + chair.modelYawOffset),
      collision: true,
      streamRange: 20000,
    });
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel criar a cadeira com o modelo ${chair.model}.`, error);
    return false;
  }
}

/** Chapeu Seletor na cabeca de quem senta: aparece so durante a cerimonia (ou no teste). */
function spawnHat() {
  const hat = hatPoint();
  if (!hat) return;
  try {
    if (typeof Character.isAllowed === "function" && !Character.isAllowed(HAT_CHARACTER_ID)) return;
    Character.create(HAT_KEY, HAT_CHARACTER_ID, { x: hat.x, y: hat.y, z: hat.z, yaw: hat.yaw, scale: hat.scale });
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Nao foi possivel colocar o Chapeu Seletor.`, error);
  }
}

function destroyHat() {
  try {
    Character.destroy(HAT_KEY);
  } catch {
    // Nao existia.
  }
}

function publicChair() {
  if (!chair) return null;
  return { seat: seatPoint(), hat: hatPoint() };
}

/**
 * Estado da cadeira para um jogador (decide o prompt [F] Sentar no cliente).
 * @param {Player} player
 */
function stateFor(player) {
  const profile = core.ensureProfile(player);
  return {
    chair: publicChair(),
    open: sortingOpen(),
    eligible: !profile.house,
    occupied: occupantId !== 0 && occupantId !== player.id,
    inCeremony: sessions.has(player.id),
  };
}

/** @param {Player} player */
function sendState(player) {
  try {
    if (player.connected) player.emit("hcrp-houses:state", JSON.stringify(stateFor(player)));
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao enviar o estado da cadeira.`, error);
  }
}

function broadcastState() {
  for (const player of PlayerManager.getAll()) sendState(player);
}

// ---------------------------------------------------------------------------
// Cerimonia
// ---------------------------------------------------------------------------

/** @param {Session} session */
function armTimeout(session) {
  if (session.timer) clearTimeout(session.timer);
  session.timer = setTimeout(() => {
    const player = PlayerManager.getAll().find((other) => other.id === session.playerId);
    endCeremony(session.playerId, "timeout", "O Chapéu cansou de esperar. A cerimônia foi interrompida e nenhuma casa foi atribuída.");
    if (player) console.log(`[${RESOURCE_NAME}] cerimonia de ${player.nickname} encerrada por inatividade.`);
  }, ANSWER_TIMEOUT_MS);
}

/**
 * Envia a proxima pergunta. O Chapeu fala as linhas, faz a pergunta e PARA:
 * o cliente so mostra as respostas quando a fala termina.
 * @param {Player} player
 * @param {Session} session
 * @param {Line[]} lines
 */
function sendQuestion(player, session, lines) {
  const entry = session.questions[session.step];
  session.kind = "question";
  session.phase = "await";
  armTimeout(session);
  player.emit(
    "hcrp-houses:step",
    JSON.stringify({
      sessionId: session.id,
      step: session.step,
      total: session.total,
      kind: "question",
      lines: voiceLines(lines),
      question: entry.q.text,
      options: entry.order.map((answerIndex, id) => ({ id, text: entry.q.answers[answerIndex].text })),
    })
  );
}

/**
 * Pergunta final de desempate, so com as casas empatadas.
 * @param {Player} player
 * @param {Session} session
 * @param {HouseKey[]} tied
 * @param {Line[]} lines
 */
function sendTiebreak(player, session, tied, lines) {
  const tiebreak = pick(TIEBREAKERS);
  const keys = shuffle(tied);
  session.kind = "tiebreak";
  session.phase = "await";
  session.tie = { keys, text: tiebreak.text };
  armTimeout(session);
  player.emit(
    "hcrp-houses:step",
    JSON.stringify({
      sessionId: session.id,
      step: session.step,
      total: session.total,
      kind: "tiebreak",
      lines: voiceLines(lines),
      question: tiebreak.text,
      options: keys.map((key, id) => ({ id, text: tiebreak.answers[key] })),
    })
  );
}

/** @param {Record<HouseKey, number>} scores @returns {HouseKey[]} */
function leaders(scores) {
  const best = Math.max(...HOUSE_KEYS.map((key) => scores[key]));
  return HOUSE_KEYS.filter((key) => scores[key] === best);
}

/** @param {Weights} weights @returns {HouseKey} */
function strongestKey(weights) {
  let bestKey = /** @type {HouseKey} */ ("G");
  let bestValue = -1;
  for (const key of HOUSE_KEYS) {
    const value = Number(weights[key]) || 0;
    if (value > bestValue) {
      bestValue = value;
      bestKey = key;
    }
  }
  return bestKey;
}

/**
 * Inicia a cerimonia para quem sentou.
 * @param {Player} player
 */
function startCeremony(player) {
  const picked = shuffle(QUESTIONS).slice(0, QUESTIONS_PER_CEREMONY);
  /** @type {Session} */
  const session = {
    id: randomId(),
    playerId: player.id,
    accountId: player.accountId || "",
    step: 0,
    total: picked.length,
    questions: picked.map((q) => ({ q, order: shuffle(q.answers.map((_, index) => index)) })),
    scores: { G: 0, H: 0, R: 0, S: 0 },
    phase: "busy",
    kind: "question",
    tie: null,
    answers: [],
    usedLines: new Set(),
    robeGiven: false,
    timer: null,
    startedAt: Date.now(),
  };
  sessions.set(player.id, session);
  occupantId = player.id;
  spawnHat();
  try {
    player.setFacialEmotion("anticipation");
  } catch {
    // Sem expressao facial: segue a cerimonia.
  }

  const clips = sitClipsFor(player);
  player.emit(
    "hcrp-houses:ceremonyStart",
    JSON.stringify({ sessionId: session.id, seat: seatPoint(), hat: hatPoint(), sitClips: clips, total: session.total })
  );
  sendQuestion(player, session, [pickLine(session, INTROS)]);
  broadcastState();
  console.log(`[${RESOURCE_NAME}] ${player.nickname} sentou na cadeira do Chapeu Seletor.`);
}

/** API do hcrp-economy, lida na hora (o resource pode subir depois deste). */
function economyApi() {
  try {
    return /** @type {any} */ (Imports.get("hcrp-economy"))?.economy || null;
  } catch {
    return null;
  }
}

/**
 * Veste a Capa do Uniforme (o jogo pinta o forro com a cor da casa) e recolhe
 * a capa neutra de aluno. Uma vez por cerimonia: no anuncio da casa ou, se o
 * anuncio nao chegar, no fim do resultado.
 * @param {Player} player
 * @param {Session} session
 */
function dressHouseRobe(player, session) {
  if (session.robeGiven) return;
  session.robeGiven = true;
  const economy = economyApi();
  if (!economy || typeof economy.dressSortedStudent !== "function") {
    console.warn(`[${RESOURCE_NAME}] hcrp-economy indisponivel: ${player.nickname} ficou sem a capa da casa.`);
    return;
  }
  try {
    if (!economy.dressSortedStudent(player)) {
      console.warn(`[${RESOURCE_NAME}] A capa do uniforme (roupa_back_001) nao esta no catalogo.`);
    }
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao vestir a capa da casa em ${player.nickname}.`, error);
  }
}

/**
 * Encerra a cerimonia e libera a cadeira.
 * @param {number} playerId
 * @param {"done"|"left"|"timeout"|"error"|"stopped"|"disconnect"} reason
 * @param {string} [message]
 */
function endCeremony(playerId, reason, message) {
  const session = sessions.get(playerId);
  if (!session) return;
  if (session.timer) clearTimeout(session.timer);
  sessions.delete(playerId);
  if (occupantId === playerId) occupantId = 0;
  destroyHat();

  const player = PlayerManager.getAll().find((other) => other.id === playerId);
  // Resultado encerrado antes do anuncio chegar: a capa da casa vem mesmo assim.
  if (player && reason === "done" && session.phase === "result") dressHouseRobe(player, session);
  if (player && reason !== "disconnect") {
    try {
      player.setFacialEmotion(null);
    } catch {
      // ignorado
    }
    player.emit("hcrp-houses:ceremonyEnd", JSON.stringify({ sessionId: session.id, reason, message: message || "" }));
  }
  broadcastState();
}

/**
 * Fim das perguntas: grava a casa (so agora) e mostra o resultado.
 * @param {Player} player
 * @param {Session} session
 * @param {HouseKey} key
 */
function finishCeremony(player, session, key) {
  const house = houseByKey(key);
  if (!house) {
    endCeremony(player.id, "error", "O Chapéu se confundiu. Tente sentar novamente.");
    return;
  }
  const profile = core.ensureProfile(player);
  if (profile.house) {
    endCeremony(player.id, "error", "Você já pertence a uma casa.");
    return;
  }
  if (!core.setHouse(player, house.id)) {
    endCeremony(player.id, "error", "Não foi possível salvar sua casa. Tente sentar novamente.");
    return;
  }
  // Casa nativa do ArcaneMP: vestes, dormitorios e portas.
  player.house = /** @type {any} */ (house.id);

  session.phase = "result";
  if (session.timer) clearTimeout(session.timer);
  // Se o cliente nao avisar o fim da apresentacao, libera a cadeira mesmo assim.
  session.timer = setTimeout(() => endCeremony(player.id, "done"), RESULT_HOLD_MS);
  try {
    player.setFacialEmotion("delight");
  } catch {
    // ignorado
  }

  player.emit(
    "hcrp-houses:result",
    JSON.stringify({
      sessionId: session.id,
      lines: voiceLines([pick(THINKING), VERDICTS[key]]),
      house: publicHouse(house),
      houseVoice: HOUSE_SHOUT_VOICE[key],
    })
  );

  Chat.sendToAll(`O Chapéu Seletor enviou ${player.nickname} para ${house.name}!`, {
    author: CHAT_AUTHOR,
    color: house.chatColor,
  });
  tell(player, `Sua casa é ${house.name}. Use /casa para consultar e /casas para ver os pontos.`, house.chatColor);
  Events.emit("hcrp-houses:sorted", player, house.id);
  console.log(
    `[${RESOURCE_NAME}] ${player.nickname} (${player.accountId || "sem accountId"}) foi selecionado(a) para ${house.id} ` +
      `| pontos G${session.scores.G} H${session.scores.H} R${session.scores.R} S${session.scores.S} | respostas: ${session.answers.join(", ")}`
  );
}

// ---------------------------------------------------------------------------
// Eventos do cliente
// ---------------------------------------------------------------------------

// [F] Sentar
Events.onClient("hcrp-houses:sit", (player) => {
  if (core.isDeathLocked && core.isDeathLocked(player)) return;
  const now = Date.now();
  if (now - (lastSitAt.get(player.id) || 0) < SIT_COOLDOWN_MS) return;
  lastSitAt.set(player.id, now);

  if (sessions.has(player.id)) return;
  const profile = core.ensureProfile(player);
  if (profile.house) {
    const info = houseById(profile.house);
    tell(player, `Você já pertence a ${info ? info.name : profile.house}. O Chapéu não seleciona ninguém duas vezes.`);
    sendState(player);
    return;
  }
  if (!chair) {
    tell(player, "A cadeira da cerimônia ainda não foi posicionada. Avise a Direção da Academia.");
    return;
  }
  if (!sortingOpen()) {
    tell(player, SORTING_CLOSED_MESSAGE);
    player.emit("hcrp-houses:notice", JSON.stringify({ message: SORTING_CLOSED_MESSAGE }));
    return;
  }
  if (occupantId !== 0) {
    tell(player, "A cadeira está ocupada. Aguarde a cerimônia atual terminar.");
    return;
  }

  const seat = seatPoint();
  const loc = player.location();
  if (!seat || !loc) return;
  const horizontal = Math.hypot(loc.x - seat.x, loc.y - seat.y);
  if (horizontal > SIT_RANGE_CM || Math.abs(loc.z - seat.z) > SIT_FLOOR_CM + 120) {
    tell(player, "Chegue mais perto da cadeira para sentar.");
    return;
  }

  startCeremony(player);
});

// Resposta a uma pergunta: so vale para a pergunta atual da propria sessao.
Events.onClient("hcrp-houses:answer", (player, payload) => {
  const data = readPayload(payload);
  const session = sessions.get(player.id);
  if (!data || !session) return;
  if (data.sessionId !== session.id || session.phase !== "await") return;
  if (Math.trunc(Number(data.step)) !== session.step) return;
  const option = Math.trunc(Number(data.option));

  if (session.kind === "tiebreak") {
    const keys = session.tie ? session.tie.keys : [];
    if (!Number.isInteger(option) || option < 0 || option >= keys.length) return;
    session.phase = "busy";
    const key = keys[option];
    session.scores[key] += 3;
    session.answers.push(`desempate:${key}`);
    finishCeremony(player, session, key);
    return;
  }

  const entry = session.questions[session.step];
  if (!entry || !Number.isInteger(option) || option < 0 || option >= entry.order.length) return;
  session.phase = "busy";

  const answer = entry.q.answers[entry.order[option]];
  for (const key of HOUSE_KEYS) session.scores[key] += Number(answer.w[key]) || 0;
  const leaning = strongestKey(answer.w);
  session.answers.push(`${entry.q.id}:${leaning}`);
  session.step += 1;

  if (session.step < session.total) {
    sendQuestion(player, session, [pickReaction(session, leaning)]);
    return;
  }

  const top = leaders(session.scores);
  if (top.length > 1) {
    // Empate: uma pergunta final so com as casas empatadas decide.
    sendTiebreak(player, session, top, [pickReaction(session, leaning)]);
    return;
  }
  finishCeremony(player, session, top[0]);
});

// Levantou da cadeira (botao, ou o jogo soltou o personagem).
Events.onClient("hcrp-houses:leave", (player, payload) => {
  const data = readPayload(payload) || {};
  const session = sessions.get(player.id);
  if (!session || (data.sessionId && data.sessionId !== session.id)) return;
  if (session.phase === "result") {
    endCeremony(player.id, "done");
    return;
  }
  endCeremony(player.id, "left", "Você se levantou. A cerimônia foi interrompida e nenhuma casa foi atribuída.");
  console.log(`[${RESOURCE_NAME}] ${player.nickname} levantou antes do fim da cerimonia.`);
});

// A casa foi anunciada na tela: a capa troca para a da casa.
Events.onClient("hcrp-houses:reveal", (player, payload) => {
  const data = readPayload(payload) || {};
  const session = sessions.get(player.id);
  if (!session || session.phase !== "result" || data.sessionId !== session.id) return;
  dressHouseRobe(player, session);
});

// Fim da apresentacao da casa: libera a cadeira.
Events.onClient("hcrp-houses:finish", (player, payload) => {
  const data = readPayload(payload) || {};
  const session = sessions.get(player.id);
  if (!session || session.phase !== "result" || data.sessionId !== session.id) return;
  endCeremony(player.id, "done");
});

// ---------------------------------------------------------------------------
// Comandos
// ---------------------------------------------------------------------------

Events.on("chatCommand", (player, message, command, args) => {
  if (core.isDeathLocked && core.isDeathLocked(player)) return;
  const cmd = command.toLowerCase();

  if (cmd === "chapeu") {
    const profile = core.ensureProfile(player);
    if (profile.house) {
      const info = houseById(profile.house);
      tell(player, `Você já pertence a ${info ? info.name : profile.house}.`, info ? info.chatColor : CHAT_COLOR);
      return;
    }
    if (!chair) {
      tell(player, "A cerimônia acontece no Salão Principal, mas a cadeira ainda não foi posicionada. Avise a Direção.");
      return;
    }
    if (!sortingOpen()) {
      tell(player, SORTING_CLOSED_MESSAGE);
      return;
    }
    tell(player, "A seleção está aberta! Vá ao Salão Principal e sente-se na cadeira diante do Chapéu Seletor (tecla F).");
    return;
  }

  if (cmd === "casa") {
    const profile = core.ensureProfile(player);
    if (!profile.house) {
      tell(player, "Você ainda não tem casa. Participe da cerimônia do Chapéu Seletor no Salão Principal (/chapeu).");
      return;
    }
    const info = houseById(profile.house);
    tell(player, `Sua casa: ${info ? info.name : profile.house}.`, info ? info.chatColor : CHAT_COLOR);
  }
});

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------

/** @param {Player} player */
function applyHouse(player) {
  const profile = core.ensureProfile(player);
  if (profile.house) player.house = profile.house;
}

Events.on("resourceStart", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  loadChair();
  spawnChair();
  // Resource recarregado nao recebe playerConnect de quem ja esta online.
  for (const player of PlayerManager.getAll()) {
    applyHouse(player);
    sendState(player);
  }
  console.log(`[${RESOURCE_NAME}] pronto. ${QUESTIONS.length} perguntas, ${QUESTIONS_PER_CEREMONY} por cerimonia.`);
});

Events.on("resourceStop", (resourceName) => {
  if (resourceName !== RESOURCE_NAME) return;
  for (const playerId of Array.from(sessions.keys())) {
    endCeremony(playerId, "stopped", "A cerimônia foi interrompida pelo servidor. Nenhuma casa foi atribuída.");
  }
  destroyHat();
  try {
    WorldObject.destroy(CHAIR_KEY);
  } catch {
    // ignorado
  }
});

Events.on("playerConnect", (player) => {
  core.ensureProfile(player);
});

Events.on("worldReady", (player) => {
  applyHouse(player);
});

Events.on("loadingFinished", (player) => {
  applyHouse(player);
  sendState(player);
  const profile = core.ensureProfile(player);
  if (profile.house) return;
  // Lembrete para quem ainda nao passou pela cerimonia (depois da tela de spawn).
  const playerId = player.id;
  setTimeout(() => {
    if (!player.connected || player.id !== playerId) return;
    if (core.ensureProfile(player).house || sessions.has(player.id)) return;
    tell(
      player,
      sortingOpen()
        ? "Você ainda não tem casa. Vá ao Salão Principal e sente-se diante do Chapéu Seletor para a cerimônia."
        : "Você ainda não tem casa. A cerimônia do Chapéu Seletor acontece no Salão Principal quando a Academia abrir a seleção."
    );
  }, 20000);
});

Events.on("playerDisconnect", (player) => {
  endCeremony(player.id, "disconnect");
  lastSitAt.delete(player.id);
});

// Equipe abriu/fechou a selecao: todos recebem o novo estado da cadeira.
Events.on("hcrp-escmenu:sortingChanged", () => {
  broadcastState();
});

// Admin resetou a casa de alguem (Painel Admin): ele volta a poder sentar.
Events.on("hcrp-houses:houseReset", (player) => {
  if (player && typeof player === "object") sendState(/** @type {Player} */ (player));
});
