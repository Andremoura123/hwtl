# Roteiro de voz do Chapéu Seletor

São **47 falas**, cada uma num arquivo separado. O nome do arquivo é a coluna **Arquivo** + `.mp3` (ex.: `intro-1.mp3`). Coloque todos em `resources/hcrp-houses/ui/voice/`, rode `npm run sync` e reinicie o servidor.

Por que separado: o Chapéu sorteia 6 das 18 perguntas e comenta conforme cada resposta, então a ordem muda em toda cerimônia. Cada arquivo toca exatamente quando o texto dele aparece na tela, e o texto espera a fala terminar.

## Voz do personagem (use para todas as falas)

- **Quem é:** um chapéu mágico muito antigo, com séculos de sabedoria. Masculino, idoso.
- **Timbre:** grave, rouco, levemente áspero, como tecido velho. Um pouco nasal.
- **Jeito:** teatral, sábio e divertido. Fala devagar, saboreia as palavras e gosta de fazer suspense.
- **Ritmo:** pausado. Cada **...** é uma pausa real (meio segundo a um segundo). **!** é ênfase.
- **Interjeições:** "Hmmm..." é um murmúrio pensativo e prolongado; "Ahh..." é uma descoberta; "Ora, ora..." é surpresa simpática.
- **Sotaque:** português do Brasil, neutro.

Dica: na ferramenta de IA, use estabilidade média/baixa (mais expressão) e gere de novo a fala que sair monótona. Não leia o texto da coluna "Como falar": ele é só a direção.

## 1. Abertura (quando o aluno senta)

**Como falar:** Curioso e acolhedor, com um ar de mistério. Começa baixo, quase murmurando, e cresce.

| Arquivo | Fala |
|---|---|
| `intro-1` | Hmmm... mais uma cabeça nova. Fique quietinho, sim? Eu preciso me concentrar... Há tanta coisa aí dentro. |
| `intro-2` | Ora, ora... há quanto tempo eu não sentia uma mente tão inquieta! Responda com sinceridade... eu sempre sei quando tentam me enganar. |
| `intro-3` | Ahh... você esperou muito por este momento, não foi? Eu também. Não existe resposta errada... apenas a verdade sobre quem você é. |

## 2. Reação depois da resposta (puxou para Grifinória)

**Como falar:** Impressionado, com energia. Um sorriso na voz.

| Arquivo | Fala |
|---|---|
| `reacao-g1` | Hmm... há fogo em você. Muito fogo! |
| `reacao-g2` | Ousadia não lhe falta... isso eu vejo bem. |
| `reacao-g3` | Corajoso... ou imprudente? Hmm... veremos. |

## 2. Reação depois da resposta (puxou para Lufa-Lufa)

**Como falar:** Caloroso e terno.

| Arquivo | Fala |
|---|---|
| `reacao-h1` | Ahh... um coração leal. Que interessante. |
| `reacao-h2` | Justo... e paciente. Hmm, muito bem. |
| `reacao-h3` | Você se importa com as pessoas... Isso é raro, sabia? |

## 2. Reação depois da resposta (puxou para Corvinal)

**Como falar:** Admirado, pensativo, como quem aprecia uma boa ideia.

| Arquivo | Fala |
|---|---|
| `reacao-r1` | Uma mente afiada... sem dúvida alguma. |
| `reacao-r2` | Curiosidade... ah, quanta curiosidade! |
| `reacao-r3` | Você pensa antes de agir. Gosto disso... gosto muito. |

## 2. Reação depois da resposta (puxou para Sonserina)

**Como falar:** Desconfiado e intrigado, quase sussurrando, com um toque de malícia.

| Arquivo | Fala |
|---|---|
| `reacao-s1` | Ahh... ambição. Posso sentir daqui. |
| `reacao-s2` | Astuto... muito astuto. Hmm. |
| `reacao-s3` | Você sabe exatamente o que quer... não sabe? |

## 3. Perguntas

**Como falar:** Teatral e intrigado. Pausas nas reticências, como quem pensa enquanto fala. A frase final é uma pergunta de verdade: termine subindo a entonação.

| Arquivo | Fala |
|---|---|
| `pergunta-desconhecido` | Diga-me... quando você se depara com algo desconhecido e perigoso... como costuma agir? |
| `pergunta-amigo-regra` | Um amigo seu quebrou uma regra da escola... e um professor pergunta se você sabe quem foi. O que você faz? |
| `pergunta-bolsa` | Você encontra uma bolsa cheia de galeões no corredor... e ninguém está olhando. O que você faz? |
| `pergunta-presente` | Se pudesse escolher apenas um destes presentes... qual deles levaria? |
| `pergunta-aula-vazia` | O professor saiu da sala por um instante... e a aula parou. O que você faz? |
| `pergunta-lembrado` | Daqui a vinte anos... como você gostaria de ser lembrado? |
| `pergunta-secao-restrita` | Você precisa entrar na Seção Restrita da biblioteca... Hmm, proibido, não é? Como você faz? |
| `pergunta-porta-trancada` | Um barulho estranho... vindo de uma porta trancada no terceiro andar. E agora? |
| `pergunta-trabalho-grupo` | Seu grupo precisa terminar um trabalho difícil... e ninguém se entende. O que você faz? |
| `pergunta-falha` | Você errou um feitiço... na frente da turma inteira! Como reage? |
| `pergunta-valentao` | Um aluno mais velho está implicando com um calouro no pátio... O que você faz? |
| `pergunta-magia-favorita` | Diga-me... que tipo de magia mais atrai você? |
| `pergunta-pior-destino` | Agora pense bem... qual destes destinos seria o pior para você? |
| `pergunta-trilhas` | Na floresta... a trilha se divide em quatro caminhos. Qual deles você segue? |
| `pergunta-competicao` | Você pode vencer uma competição usando uma regra... de um jeito que ninguém pensou. O que você faz? |
| `pergunta-valor-amigo` | E nos seus amigos... o que você mais valoriza? |
| `pergunta-dom` | Um objeto mágico, muito antigo, oferece a você um único dom... Qual deles você aceita? |
| `pergunta-monitor` | Você foi escolhido monitor! Qual é a primeira coisa que você faz? |

## 4. Desempate (só quando duas casas empatam)

**Como falar:** Dividido, hesitante. Mais lento e mais grave, como quem está realmente em dúvida.

| Arquivo | Fala |
|---|---|
| `desempate-noite` | Hmmm... ainda estou dividido. Diga-me... quando a noite cai sobre Hogwarts, onde o seu coração quer estar? |
| `desempate-pedido` | Você está me deixando em dúvida... Se pudesse pedir uma única coisa ao castelo... o que seria? |
| `desempate-perder` | Interessante... muito interessante. Então responda com o coração... o que você mais teme perder? |

## 5. Pensando antes do veredito

**Como falar:** Começa resmungando, em dúvida; termina decidido e satisfeito.

| Arquivo | Fala |
|---|---|
| `pensando-1` | Hmmm... difícil. Muito difícil... Mas eu já vi o bastante. Sim... agora está claro. |
| `pensando-2` | Muito bem... já sei tudo o que precisava saber. Não há dúvida alguma. |
| `pensando-3` | Interessante... realmente interessante. Sim, sim... eu sei exatamente onde colocar você. |

## 6. Veredito (logo antes do nome da casa)

**Como falar:** Solene, crescendo. As reticências do final seguram o suspense: termine em suspensão, sem fechar a frase.

| Arquivo | Fala |
|---|---|
| `veredito-g` | Coragem... ousadia... e um coração que não foge da luta. Só existe um lugar para você... |
| `veredito-h` | Leal... justo... e incansável. Você será muito feliz em... |
| `veredito-r` | Uma mente brilhante... sedenta por saber. O seu lugar é em... |
| `veredito-s` | Ambição e astúcia como poucas vezes eu vi... Você fará grandes coisas em... |

## 7. Nome da casa (o grito final)

**Como falar:** Gritado, triunfante e alegre, para o salão inteiro ouvir. Uma palavra só, com muita energia.

| Arquivo | Fala |
|---|---|
| `casa-grifinoria` | GRIFINÓRIA! |
| `casa-lufa-lufa` | LUFA-LUFA! |
| `casa-corvinal` | CORVINAL! |
| `casa-sonserina` | SONSERINA! |
