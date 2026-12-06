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
 * A posicao da cadeira e definida no jogo com /cadeira definir (admin ou
 * Diretor) e fica salva em data/hogwarts-rp/sorting-chair.json.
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
    id: "desconhecido",
    trait: "coragem",
    text: "Diga-me... quando você se depara com algo desconhecido e perigoso... como costuma agir?",
    answers: [
      { text: "Enfrento o desafio sem hesitar, mesmo diante dos riscos.", w: { G: 3 } },
      { text: "Procuro ajudar aqueles que estão comigo antes de qualquer coisa.", w: { H: 3 } },
      { text: "Analiso cuidadosamente a situação antes de tomar uma decisão.", w: { R: 3 } },
      { text: "Procuro uma maneira inteligente de transformar a situação em uma oportunidade.", w: { S: 3 } },
    ],
  },
  {
    id: "amigo-regra",
    trait: "lealdade",
    text: "Um amigo seu quebrou uma regra da escola... e um professor pergunta se você sabe quem foi. O que você faz?",
    answers: [
      { text: "Fico ao lado do meu amigo, mas o convenço a contar a verdade por conta própria.", w: { H: 3, G: 1 } },
      { text: "Assumo a culpa junto com ele. Não deixo um amigo enfrentar isso sozinho.", w: { G: 3, H: 1 } },
      { text: "Pergunto ao professor por que a regra existe antes de dizer qualquer coisa.", w: { R: 3 } },
      { text: "Fico em silêncio. Um segredo guardado hoje pode valer muito amanhã.", w: { S: 3 } },
    ],
  },
  {
    id: "bolsa",
    trait: "honestidade",
    text: "Você encontra uma bolsa cheia de galeões no corredor... e ninguém está olhando. O que você faz?",
    answers: [
      { text: "Levo direto para a sala dos professores, sem pensar duas vezes.", w: { H: 3 } },
      { text: "Procuro o dono pessoalmente, nem que precise atravessar o castelo inteiro.", w: { G: 2, H: 1 } },
      { text: "Examino a bolsa em busca de pistas sobre quem é o dono.", w: { R: 3 } },
      { text: "Devolvo, mas faço questão de que o dono saiba quem a encontrou.", w: { S: 3 } },
    ],
  },
  {
    id: "presente",
    trait: "inteligência",
    text: "Se pudesse escolher apenas um destes presentes... qual deles levaria?",
    answers: [
      { text: "Um livro que responde a qualquer pergunta feita a ele.", w: { R: 3 } },
      { text: "Uma espada que só aparece para quem tem coragem de verdade.", w: { G: 3 } },
      { text: "Um caldeirão que nunca deixa faltar comida para quem precisa.", w: { H: 3 } },
      { text: "Um anel que faz qualquer pessoa ouvir com atenção o que você diz.", w: { S: 3 } },
    ],
  },
  {
    id: "aula-vazia",
    trait: "criatividade",
    text: "O professor saiu da sala por um instante... e a aula parou. O que você faz?",
    answers: [
      { text: "Invento uma variação do feitiço da aula só para ver o que acontece.", w: { R: 2, G: 1 } },
      { text: "Desafio alguém para um pequeno duelo amistoso antes que ele volte.", w: { G: 3 } },
      { text: "Ajudo o colega que estava com dificuldade na lição.", w: { H: 3 } },
      { text: "Converso com os alunos que podem me ser úteis no futuro.", w: { S: 3 } },
    ],
  },
  {
    id: "lembrado",
    trait: "ambição",
    text: "Daqui a vinte anos... como você gostaria de ser lembrado?",
    answers: [
      { text: "Como alguém que chegou ao topo e mudou o mundo bruxo.", w: { S: 3 } },
      { text: "Como a mente que descobriu algo que ninguém imaginava.", w: { R: 3 } },
      { text: "Como quem enfrentou o perigo quando todos os outros fugiram.", w: { G: 3 } },
      { text: "Como alguém em quem todos podiam confiar.", w: { H: 3 } },
    ],
  },
  {
    id: "secao-restrita",
    trait: "astúcia",
    text: "Você precisa entrar na Seção Restrita da biblioteca... Hmm, proibido, não é? Como você faz?",
    answers: [
      { text: "Convenço um monitor de que tenho autorização. Palavras abrem portas.", w: { S: 3 } },
      { text: "Vou à noite, sozinho, e encaro as consequências se for pego.", w: { G: 3 } },
      { text: "Estudo os horários e os feitiços de proteção até achar uma brecha.", w: { R: 3 } },
      { text: "Peço permissão a um professor e explico honestamente por que preciso.", w: { H: 3 } },
    ],
  },
  {
    id: "porta-trancada",
    trait: "curiosidade",
    text: "Um barulho estranho... vindo de uma porta trancada no terceiro andar. E agora?",
    answers: [
      { text: "Anoto tudo e pesquiso nos livros o que poderia haver lá dentro.", w: { R: 3 } },
      { text: "Abro a porta. Quero ver com os meus próprios olhos.", w: { G: 3 } },
      { text: "Chamo meus amigos. Se for perigoso, ninguém deve ir sozinho.", w: { H: 3 } },
      { text: "Descubro quem tem a chave. Quem guarda segredos costuma ter poder.", w: { S: 3 } },
    ],
  },
  {
    id: "trabalho-grupo",
    trait: "liderança",
    text: "Seu grupo precisa terminar um trabalho difícil... e ninguém se entende. O que você faz?",
    answers: [
      { text: "Assumo o comando e divido as tarefas pelo talento de cada um.", w: { S: 3 } },
      { text: "Escuto cada um e garanto que todos tenham voz e uma parte justa.", w: { H: 3 } },
      { text: "Proponho um plano bem pensado e mostro por que ele vai funcionar.", w: { R: 3 } },
      { text: "Pego a parte mais difícil para mim e dou o exemplo.", w: { G: 3 } },
    ],
  },
  {
    id: "falha",
    trait: "determinação",
    text: "Você errou um feitiço... na frente da turma inteira! Como reage?",
    answers: [
      { text: "Tento de novo na mesma hora, sem me importar com os risos.", w: { G: 3 } },
      { text: "Treino com paciência, todas as noites, até conseguir.", w: { H: 3 } },
      { text: "Estudo onde errei: a pronúncia, o movimento, a teoria.", w: { R: 3 } },
      { text: "Treino escondido e volto para impressionar quem riu de mim.", w: { S: 3 } },
    ],
  },
  {
    id: "valentao",
    trait: "justiça",
    text: "Um aluno mais velho está implicando com um calouro no pátio... O que você faz?",
    answers: [
      { text: "Me coloco entre os dois, não importa o tamanho dele.", w: { G: 3 } },
      { text: "Fico ao lado do calouro e chamo um professor.", w: { H: 3 } },
      { text: "Descubro algo sobre o valentão que o faça pensar duas vezes.", w: { S: 3 } },
      { text: "Crio uma distração esperta que acaba com a situação sem briga.", w: { R: 3 } },
    ],
  },
  {
    id: "magia-favorita",
    trait: "dedicação",
    text: "Diga-me... que tipo de magia mais atrai você?",
    answers: [
      { text: "Herbologia e criaturas: coisas que crescem com cuidado e dedicação.", w: { H: 3 } },
      { text: "Feitiços antigos e runas que quase ninguém entende.", w: { R: 3 } },
      { text: "Defesa Contra as Artes das Trevas, para proteger quem eu amo.", w: { G: 3 } },
      { text: "Poções poderosas, que dão vantagem a quem sabe usá-las.", w: { S: 3 } },
    ],
  },
  {
    id: "pior-destino",
    trait: "bravura",
    text: "Agora pense bem... qual destes destinos seria o pior para você?",
    answers: [
      { text: "Ser lembrado como um covarde.", w: { G: 3 } },
      { text: "Ser esquecido pelos meus amigos.", w: { H: 3 } },
      { text: "Passar a vida sem aprender nada de novo.", w: { R: 3 } },
      { text: "Ser comum. Só mais um na multidão.", w: { S: 3 } },
    ],
  },
  {
    id: "trilhas",
    trait: "ousadia",
    text: "Na floresta... a trilha se divide em quatro caminhos. Qual deles você segue?",
    answers: [
      { text: "A trilha escura, de onde vem um rugido distante.", w: { G: 3 } },
      { text: "A trilha ensolarada, onde alguém pede ajuda.", w: { H: 3 } },
      { text: "A trilha coberta de símbolos que eu ainda não sei ler.", w: { R: 3 } },
      { text: "A trilha que leva ao castelo de um bruxo poderoso.", w: { S: 3 } },
    ],
  },
  {
    id: "competicao",
    trait: "astúcia",
    text: "Você pode vencer uma competição usando uma regra... de um jeito que ninguém pensou. O que você faz?",
    answers: [
      { text: "Uso, é claro. Regras existem para quem sabe lê-las.", w: { S: 3 } },
      { text: "Não uso. Uma vitória que não é justa não vale nada.", w: { H: 3 } },
      { text: "Mostro a falha aos juízes. Encontrá-la já é uma vitória.", w: { R: 2, H: 1 } },
      { text: "Prefiro vencer de frente, com o meu próprio esforço.", w: { G: 3 } },
    ],
  },
  {
    id: "valor-amigo",
    trait: "lealdade",
    text: "E nos seus amigos... o que você mais valoriza?",
    answers: [
      { text: "Lealdade, em qualquer situação.", w: { H: 3 } },
      { text: "Coragem para me dizer a verdade, mesmo quando dói.", w: { G: 2, H: 1 } },
      { text: "Uma boa conversa e ideias interessantes.", w: { R: 3 } },
      { text: "Ambição. Gosto de quem quer chegar longe comigo.", w: { S: 3 } },
    ],
  },
  {
    id: "dom",
    trait: "sabedoria",
    text: "Um objeto mágico, muito antigo, oferece a você um único dom... Qual deles você aceita?",
    answers: [
      { text: "Influência sobre as pessoas ao meu redor.", w: { S: 3 } },
      { text: "Sabedoria para compreender qualquer magia.", w: { R: 3 } },
      { text: "Força para proteger os indefesos.", w: { G: 3 } },
      { text: "O poder de curar qualquer ferida.", w: { H: 3 } },
    ],
  },
  {
    id: "monitor",
    trait: "liderança",
    text: "Você foi escolhido monitor! Qual é a primeira coisa que você faz?",
    answers: [
      { text: "Uso a posição para conquistar o respeito de todos.", w: { S: 3 } },
      { text: "Garanto que os calouros se sintam acolhidos.", w: { H: 3 } },
      { text: "Leio o regulamento inteiro: quero saber exatamente o que posso fazer.", w: { R: 3 } },
      { text: "Faço a ronda nos lugares mais perigosos do castelo.", w: { G: 3 } },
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
    id: "noite",
    text: "Hmmm... ainda estou dividido. Diga-me... quando a noite cai sobre Hogwarts, onde o seu coração quer estar?",
    answers: {
      G: "No alto da torre, olhando o horizonte e pensando na próxima aventura.",
      H: "Perto da lareira, rodeado das pessoas que eu amo.",
      R: "Entre estantes e pergaminhos, descobrindo algo novo.",
      S: "Às margens do lago, planejando os meus próximos passos.",
    },
  },
  {
    id: "pedido",
    text: "Você está me deixando em dúvida... Se pudesse pedir uma única coisa ao castelo... o que seria?",
    answers: {
      G: "Uma chance de provar o meu valor.",
      H: "Amigos verdadeiros para a vida inteira.",
      R: "Acesso a todo o conhecimento guardado aqui.",
      S: "Um caminho para a grandeza.",
    },
  },
  {
    id: "perder",
    text: "Interessante... muito interessante. Então responda com o coração... o que você mais teme perder?",
    answers: {
      G: "A minha honra.",
      H: "As pessoas que confiam em mim.",
      R: "A minha curiosidade.",
      S: "As minhas conquistas.",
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
/** Tempo maximo da apresentacao da casa antes de liberar a cadeira. */
const RESULT_HOLD_MS = 25000;
/** Teste de posicao do Chapeu (/cadeira testar). */
const HAT_TEST_MS = 20000;
const SIT_COOLDOWN_MS = 1500;
const PROBE_TTL_MS = 15000;
const PROBE_MAX_DISTANCE_CM = 500;
const CHAT_AUTHOR = "Chapéu Seletor";
const CHAT_COLOR = 0xffd700ff;
const SORTING_CLOSED_MESSAGE = "A seleção está fechada. Aguarde um professor abrir a cerimônia do Chapéu Seletor.";

/**
 * Animacoes de sentar do proprio jogo (caminhos conferidos no indice dos paks):
 * a pose do jogador sentado em cadeira, masculina e feminina, e duas reservas
 * de NPC. O cliente tenta na ordem; a do /cadeira animacao vem antes de todas.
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
 *   tie: { keys: HouseKey[], text: string } | null, answers: string[], usedLines: Set<string>, lastLine: string,
 *   timer: any, startedAt: number }} Session
 */

/** Cerimonias em andamento: playerId -> sessao. @type {Map<number, Session>} */
const sessions = new Map();
/** Quem esta sentado na cadeira (0 = livre). */
let occupantId = 0;
/** @type {Map<number, number>} */
const lastSitAt = new Map();
/** Pedidos de medicao do /cadeira definir: playerId -> token. @type {Map<number, { token: string, at: number }>} */
const probes = new Map();
/** Pedidos do /cadeira procurar: playerId -> token. @type {Map<number, { token: string, at: number }>} */
const scans = new Map();
/** Ultima lista do /cadeira procurar, para /cadeira modelo <numero>. @type {Map<number, string[]>} */
const scanResults = new Map();
/** @type {any} */
let hatTestTimer = null;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

/** @template T @param {T[]} list @returns {T} */
function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Sorteia uma fala que ainda nao saiu nesta cerimonia. Se todas da lista ja
 * sairam, repete, mas nunca a ultima que o Chapeu disse.
 * @param {{ usedLines: Set<string>, lastLine: string }} session
 * @param {{ id: string, text: string }[]} list
 */
function pickLine(session, list) {
  let options = list.filter((line) => !session.usedLines.has(line.id));
  if (options.length === 0) options = list.filter((line) => line.id !== session.lastLine);
  if (options.length === 0) options = list;
  const line = pick(options);
  session.usedLines.add(line.id);
  session.lastLine = line.id;
  return line;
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

/**
 * Pode posicionar a cadeira: admin do servidor ou Diretor da Academia.
 * @param {Player} player
 */
function canPlaceChair(player) {
  try {
    return Boolean(core.isAdmin(player)) || core.getRole(player) === "diretor";
  } catch {
    return false;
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
      console.log(`[${RESOURCE_NAME}] cadeira do Chapeu ainda nao posicionada. Use /cadeira definir no Salao Principal.`);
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

function saveChair() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!chair) {
      if (fs.existsSync(CHAIR_FILE)) fs.unlinkSync(CHAIR_FILE);
      return true;
    }
    const temp = `${CHAIR_FILE}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(chair, null, 2), "utf8");
    try {
      fs.renameSync(temp, CHAIR_FILE);
    } catch {
      fs.copyFileSync(temp, CHAIR_FILE);
      fs.unlinkSync(temp);
    }
    return true;
  } catch (error) {
    console.error(`[${RESOURCE_NAME}] Falha ao salvar sorting-chair.json.`, error);
    return false;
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
  if (hatTestTimer !== null) {
    clearTimeout(hatTestTimer);
    hatTestTimer = null;
  }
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
    lastLine: "",
    timer: null,
    startedAt: Date.now(),
  };
  sessions.set(player.id, session);
  occupantId = player.id;
  if (hatTestTimer !== null) {
    clearTimeout(hatTestTimer);
    hatTestTimer = null;
  }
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
    sendQuestion(player, session, [pickLine(session, REACTIONS[leaning])]);
    return;
  }

  const top = leaders(session.scores);
  if (top.length > 1) {
    // Empate: uma pergunta final so com as casas empatadas decide.
    sendTiebreak(player, session, top, [pickLine(session, REACTIONS[leaning])]);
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

// Fim da apresentacao da casa: libera a cadeira.
Events.onClient("hcrp-houses:finish", (player, payload) => {
  const data = readPayload(payload) || {};
  const session = sessions.get(player.id);
  if (!session || session.phase !== "result" || data.sessionId !== session.id) return;
  endCeremony(player.id, "done");
});

// Medicao do /cadeira definir: posicao do chao, direcao e o modelo da cadeira nativa mais proxima.
Events.onClient("hcrp-houses:probeResult", (player, payload) => {
  const data = readPayload(payload);
  const probe = probes.get(player.id);
  probes.delete(player.id);
  if (!data || !probe || data.token !== probe.token || Date.now() - probe.at > PROBE_TTL_MS) return;
  if (!canPlaceChair(player)) return;

  const x = Number(data.x);
  const y = Number(data.y);
  const z = Number(data.z);
  const yaw = Number(data.yaw);
  if (![x, y, z, yaw].every(Number.isFinite)) {
    tell(player, "Não foi possível medir a posição. Tente de novo parado no chão.");
    return;
  }
  const loc = player.location();
  if (!loc || Math.hypot(loc.x - x, loc.y - y) > PROBE_MAX_DISTANCE_CM || Math.abs(loc.z - z) > PROBE_MAX_DISTANCE_CM) {
    tell(player, "A medição não bate com a sua posição. Tente de novo.");
    return;
  }

  const model = isAssetPath(data.model) ? data.model : chair ? chair.model : "";
  chair = {
    x: Math.round(x),
    y: Math.round(y),
    z: Math.round(z),
    yaw: normYaw(yaw),
    model,
    modelYawOffset: chair ? chair.modelYawOffset : 0,
    hatForward: chair ? chair.hatForward : HAT_DEFAULT_FORWARD,
    hatUp: chair ? chair.hatUp : HAT_DEFAULT_UP,
    hatScale: chair ? chair.hatScale : HAT_DEFAULT_SCALE,
    seatForward: chair ? chair.seatForward : 0,
    seatHeight: chair ? chair.seatHeight : 0,
    sitClip: chair ? chair.sitClip : "",
    by: player.nickname,
    at: Date.now(),
  };
  if (!saveChair()) {
    tell(player, "Não foi possível salvar a cadeira.");
    return;
  }
  spawnChair();
  broadcastState();
  tell(
    player,
    `Cadeira posicionada em (${chair.x}, ${chair.y}, ${chair.z}), virada para ${chair.yaw}°. ` +
      (model ? `Modelo: ${model}.` : "Não achei nenhum móvel de sentar por perto para copiar o modelo.")
  );
  if (!model) {
    tell(player, "Vá até qualquer cadeira, trono ou banco do jogo, use /cadeira procurar e depois /cadeira modelo <número>.");
  }
  tell(player, "Use /cadeira testar para ver o Chapéu sobre o assento e /cadeira chapeu, girar ou assento para ajustar.");
  console.log(`[${RESOURCE_NAME}] ${player.nickname} posicionou a cadeira do Chapeu (${chair.x}, ${chair.y}, ${chair.z}).`);
});

// Resultado do /cadeira procurar: modelos de cadeira perto de quem pediu.
Events.onClient("hcrp-houses:scanResult", (player, payload) => {
  const data = readPayload(payload);
  const scan = scans.get(player.id);
  scans.delete(player.id);
  if (!data || !scan || data.token !== scan.token || Date.now() - scan.at > PROBE_TTL_MS) return;
  if (!canPlaceChair(player)) return;

  const models = (Array.isArray(data.models) ? data.models : [])
    .filter((item) => item && isAssetPath(item.path))
    .slice(0, 10)
    .map((item) => ({
      path: String(item.path),
      name: String(item.name || item.path).slice(0, 60),
      dist: Math.max(0, Math.round(Number(item.dist) || 0)),
    }));
  scanResults.set(player.id, models.map((item) => item.path));

  if (models.length === 0) {
    tell(player, "Nenhuma cadeira, trono ou banco por perto. Chegue mais perto de um móvel de sentar e tente de novo.");
    return;
  }
  tell(player, `Modelos encontrados (${models.length}):`);
  models.forEach((item, index) => {
    tell(player, `${index + 1}) ${item.name} — ${Math.round(item.dist / 100)} m`);
  });
  tell(player, "Use /cadeira modelo <número> para aplicar. Dá para trocar quantas vezes quiser.");
});

// ---------------------------------------------------------------------------
// Comandos
// ---------------------------------------------------------------------------

/**
 * /cadeira (admin ou Diretor): posiciona e ajusta a cadeira da cerimonia.
 * @param {Player} player
 * @param {string[]} args
 */
function commandChair(player, args) {
  if (!canPlaceChair(player)) {
    tell(player, "Apenas admins do servidor e o Diretor podem posicionar a cadeira do Chapéu.", 0xff9b9bff);
    return;
  }
  const sub = String(args[0] || "").toLowerCase();

  if (sub === "definir") {
    const token = randomId();
    probes.set(player.id, { token, at: Date.now() });
    player.emit("hcrp-houses:probe", JSON.stringify({ token }));
    tell(player, "Medindo a sua posição... Fique parado onde a cadeira deve ficar, olhando para onde quem sentar vai olhar.");
    return;
  }

  if (sub === "procurar") {
    const token = randomId();
    scans.set(player.id, { token, at: Date.now() });
    player.emit("hcrp-houses:scanModels", JSON.stringify({ token }));
    tell(player, "Procurando cadeiras, tronos e bancos por perto...");
    return;
  }

  if (sub === "info") {
    if (!chair) {
      tell(player, "A cadeira ainda não foi posicionada. Use /cadeira definir no Salão Principal.");
      return;
    }
    tell(
      player,
      `Cadeira: (${chair.x}, ${chair.y}, ${chair.z}) yaw ${chair.yaw}° | modelo ${chair.model || "nenhum"} (giro ${chair.modelYawOffset}°) | ` +
        `chapéu ${chair.hatForward} cm à frente do assento, ${chair.hatUp} cm de altura, tamanho ${chair.hatScale} | assento ${chair.seatForward}/${chair.seatHeight} cm | ` +
        `animação ${chair.sitClip || "padrão"} | por ${chair.by || "—"}`
    );
    return;
  }

  if (sub === "remover") {
    if (occupantId !== 0) {
      tell(player, "Há uma cerimônia em andamento. Espere terminar.");
      return;
    }
    chair = null;
    saveChair();
    spawnChair();
    destroyHat();
    broadcastState();
    tell(player, "Cadeira removida. A cerimônia fica indisponível até uma nova /cadeira definir.");
    return;
  }

  if (!chair) {
    tell(player, "Posicione a cadeira primeiro com /cadeira definir.");
    return;
  }

  if (sub === "girar") {
    const degrees = Number(args[1]);
    if (!Number.isFinite(degrees)) {
      tell(player, "Uso: /cadeira girar <graus> (gira só o modelo; o jogador continua olhando para a mesma direção).");
      return;
    }
    chair.modelYawOffset = normYaw(chair.modelYawOffset + degrees);
    saveChair();
    spawnChair();
    tell(player, `Modelo da cadeira girado. Giro atual: ${chair.modelYawOffset}°.`);
    return;
  }

  if (sub === "chapeu") {
    if (String(args[1] || "").toLowerCase() === "padrao") {
      chair.hatForward = HAT_DEFAULT_FORWARD;
      chair.hatUp = HAT_DEFAULT_UP;
      chair.hatScale = HAT_DEFAULT_SCALE;
    } else {
      const ahead = Number(args[1]);
      const height = Number(args[2]);
      const size = args[3] === undefined ? chair.hatScale : Number(args[3]);
      if (!Number.isFinite(ahead) || !Number.isFinite(height) || !Number.isFinite(size)) {
        tell(
          player,
          `Uso: /cadeira chapeu <frente_cm> <altura_cm> [tamanho] (medido do assento; 0 ${HAT_DEFAULT_UP} = na cabeça) ou /cadeira chapeu padrao. ` +
            `Atual: ${chair.hatForward} / ${chair.hatUp} cm, tamanho ${chair.hatScale}.`
        );
        return;
      }
      chair.hatForward = clampNum(ahead, -300, 800, chair.hatForward);
      chair.hatUp = clampNum(height, -100, 500, chair.hatUp);
      chair.hatScale = clampNum(size, 0.3, 3, chair.hatScale);
    }
    saveChair();
    broadcastState();
    if (occupantId === 0) showHatTest();
    tell(player, `Chapéu: ${chair.hatForward} cm à frente do assento, ${chair.hatUp} cm de altura, tamanho ${chair.hatScale}. Aparece por 20 s para conferir.`);
    return;
  }

  if (sub === "assento") {
    const ahead = Number(args[1]);
    const height = Number(args[2]);
    if (!Number.isFinite(ahead) || !Number.isFinite(height)) {
      tell(player, `Uso: /cadeira assento <frente_cm> <altura_cm>. Atual: ${chair.seatForward} / ${chair.seatHeight} cm.`);
      return;
    }
    chair.seatForward = clampNum(ahead, -150, 150, chair.seatForward);
    chair.seatHeight = clampNum(height, -100, 150, chair.seatHeight);
    saveChair();
    broadcastState();
    tell(player, `Ponto de sentar ajustado: ${chair.seatForward} cm à frente, ${chair.seatHeight} cm de altura.`);
    return;
  }

  if (sub === "modelo") {
    const arg = String(args[1] || "");
    let model = arg;
    if (/^\d+$/.test(arg)) {
      const list = scanResults.get(player.id) || [];
      model = list[Number(arg) - 1] || "";
      if (!model) {
        tell(player, list.length ? `Escolha um número de 1 a ${list.length}.` : "Use /cadeira procurar primeiro, perto de uma cadeira do jogo.");
        return;
      }
    }
    if (!isAssetPath(model)) {
      tell(player, "Uso: /cadeira modelo <número da lista do /cadeira procurar> (ou o caminho /Game/.../SM_X.SM_X)");
      return;
    }
    chair.model = model;
    saveChair();
    if (spawnChair()) {
      tell(player, `Modelo da cadeira: ${model}. Se ficar de lado, use /cadeira girar 90.`);
    } else {
      tell(player, `O jogo não aceitou o modelo ${model}. Escolha outro da lista.`, 0xff9b9bff);
    }
    return;
  }

  if (sub === "animacao") {
    const clip = String(args[1] || "");
    if (clip.toLowerCase() === "padrao") {
      chair.sitClip = "";
    } else if (isAssetPath(clip)) {
      chair.sitClip = clip;
    } else {
      tell(player, "Uso: /cadeira animacao /Game/Animation/.../X_anm.X_anm (ou padrao)");
      return;
    }
    saveChair();
    tell(player, `Animação de sentar: ${chair.sitClip || "padrão"}.`);
    return;
  }

  if (sub === "testar") {
    if (occupantId !== 0) {
      tell(player, "Há uma cerimônia em andamento; o Chapéu já está na cadeira.");
      return;
    }
    showHatTest();
    tell(player, "O Chapéu aparece sobre o assento (altura da cabeça) por 20 segundos para conferir a posição.");
    return;
  }

  tell(player, "Uso: /cadeira definir | procurar | modelo <número> | info | testar | chapeu <dist> <alt> | girar <graus> | assento <frente> <alt> | animacao <caminho> | remover");
}

function showHatTest() {
  destroyHat();
  spawnHat();
  hatTestTimer = setTimeout(() => {
    hatTestTimer = null;
    if (occupantId === 0) destroyHat();
  }, HAT_TEST_MS);
}

Events.on("chatCommand", (player, message, command, args) => {
  const cmd = command.toLowerCase();

  if (cmd === "cadeira") {
    commandChair(player, args);
    return;
  }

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
  probes.delete(player.id);
  scans.delete(player.id);
  scanResults.delete(player.id);
});

// Equipe abriu/fechou a selecao: todos recebem o novo estado da cadeira.
Events.on("hcrp-escmenu:sortingChanged", () => {
  broadcastState();
});

// Admin resetou a casa de alguem (Painel Admin): ele volta a poder sentar.
Events.on("hcrp-houses:houseReset", (player) => {
  if (player && typeof player === "object") sendState(/** @type {Player} */ (player));
});
