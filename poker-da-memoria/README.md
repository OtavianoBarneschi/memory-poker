# 🃏 Poker da Memória

Jogo web do **Poker da Memória** (Memory Poker), o minijogo do reality **Jogo do Diabo / The Devil's Plan — 3ª temporada (*Dead Again*)**, no Dia 1 da partida principal.

**Jogo online:** https://memorypoker.pages.dev
**Repositório GitHub:** `memory-poker`
**Projeto Cloudflare Pages:** `memorypoker`

> Projeto para fãs, sem vínculo com a Netflix. Feito em HTML + CSS + JavaScript puros, sem build e sem framework. O único CDN externo é o PeerJS, usado só no modo online.

---

## Como jogar

Em **Configurar partida → Estilo do baralho**, escolha Clássico, Teatro de Papel, Risografia Pop, Art Déco ou Porcelana Pintada. Nas salas, todos usam o estilo escolhido pelo anfitrião.

1. **Memorize** as 16 cartas do tabuleiro 4×4 por **20 segundos** (ou toque em “Já memorizei”).
2. As cartas viram para baixo, identificadas de **A a P**, e **3 cartas comunitárias** são reveladas.
3. Cada jogador escolhe **secretamente 2 cartas** do tabuleiro, em até **60 segundos**, para formar a melhor mão de 5 cartas com as comunitárias.
4. Quem tiver a **melhor mão de pôquer** vence a rodada. Os dois podem escolher as mesmas cartas.
5. Quem não escolher 2 cartas no tempo **perde a rodada**; se ninguém escolher, a rodada **empata**.

### Classificação das mãos (da maior para a menor)

Royal Flush > Straight Flush > Quadra > Full House > Flush > Straight > Trinca > Dois Pares > Par > Carta Alta

Desempates: cartas mais altas, depois os kickers. **A-2-3-4-5 é um straight válido** (o Ás vale 5). Os naipes **nunca** desempatam.

### Partida

- Padrão: **melhor de 5 rodadas** (dá para escolher 3 ou 7 na configuração).
- Se a partida terminar empatada, vai para **morte súbita**: rodadas extras até alguém liderar.

---

## Modos de jogo

| Modo | Como funciona |
|---|---|
| 👥 **Com amigos no mesmo aparelho** | 2 jogadores. Tela de “passe o aparelho” entre as escolhas, para o Jogador 2 não ver as cartas do Jogador 1. |
| 🏠 **Com código · juntos no mesmo local** | Todos memorizam as cartas na tela do anfitrião. Os convidados usam seus aparelhos para ver as comunitárias e escolher as letras A–P. |
| 🤖 **Contra o robô** | O robô tem memória imperfeita: acerta a melhor escolha em ~70% das vezes; no resto, escolhe uma jogada plausível ou aleatória. |
| 🎯 **Solo / Treino** | 1 jogador. Pontos pela força da mão (Carta Alta = 1 … Straight Flush = 9, Royal Flush = 10). |
| 🌐 **Com código · à distância** | Duas pessoas jogam por internet. Cada pessoa memoriza as cartas e faz as escolhas no próprio aparelho. |

### Entrar com código ou link

1. O anfitrião escolhe um modo **Com código**, informa seu nome e toca em **Criar sala**.
2. O anfitrião toca em **Copiar link de convite** e envia o link. Quem abrir o link já encontra o modo e os quatro dígitos preenchidos. Quem receber só os dígitos escolhe o mesmo modo, toca em **Tenho um código** e digita o código.
3. Cada convidado informa seu nome, toca em **Entrar na sala** e aguarda. Quando todos estiverem na sala, o anfitrião toca em **Começar o jogo**.

### 🏠 Juntos no mesmo local

1. Crie a sala no aparelho que todos usarão para memorizar as cartas.
2. Envie o convite aos outros aparelhos antes de começar.
3. O anfitrião configura a partida **antes de começar** e toca em **“Começar o jogo”**:
   - **Memorização:** 5–60 s (padrão 20 s)
   - **Escolha:** 15–120 s (padrão 60 s)
   - **Rodadas:** 1–10 (padrão 5)
   - **Anfitrião também joga:** ligado por padrão; desligado, o anfitrião só conduz a partida
   - **Pontuação por colocação:** 1º, 2º, 3º, 4º, outras colocações e último lugar (padrões 5 / 3 / 2 / 1 / 0 / −1)
4. **Memorização:** as 16 cartas aparecem **só na tela principal**. Nos controles aparece apenas “Olhe para a tela principal para memorizar” + o tempo. O anfitrião pode encerrar antes com “Já memorizei”.
5. As cartas viram (A–P) e as 3 comunitárias aparecem em todos os celulares. Cada jogador escolhe **2 letras em segredo** no seu celular. A tela principal mostra **quem já escolheu** (só os nomes, nunca as cartas).
6. Quando todos escolhem ou o tempo acaba, a tela principal revela as mãos de todos, a colocação, os pontos da rodada e o placar. Os controles veem o mesmo resultado.
7. Só o anfitrião avança para a próxima rodada. No fim das rodadas, aparece o vencedor da partida.

> Os controles **nunca recebem** as cartas do tabuleiro: o anfitrião envia só as comunitárias e as letras A–P. As cartas de cada jogador só aparecem no resultado, depois que todos já escolheram.

### Pontuação do modo local

- Colocação na rodada: **1º = 5, 2º = 3, 3º = 2, 4º = 1, outras = 0, último = −1** (tudo editável na configuração).
- O valor de **último lugar** só vale para quem ficar **sozinho** em último (ex.: em 4 jogadores, o 4º sozinho leva −1, não 1).
- Quem **não escolhe 2 cartas no tempo** fica em último (colocação = nº de jogadores, empatado com outros que também não escolheram) e leva os pontos de último lugar.
- **Desempate:** mão de pôquer → kickers. **Mãos idênticas dividem os pontos** — não há desempate por "carta menor": no mesmo tabuleiro e com as mesmas comunitárias, mãos empatadas sempre têm as mesmas cartas.
- **Empate divide os pontos:** se *k* jogadores empatam nas colocações *p…p+k−1*, cada um leva a **média dos valores da tabela** dessas colocações, e o próximo jogador é o *p+k*. Ex.: 2 empatam em 1º → (5+3)/2 = **4 pontos cada**, o próximo é o **3º colocado**. 3 empatam em 1º → (5+3+2)/3 = 3,33 cada. Se o empate incluir as últimas colocações, a média usa a tabela, sem o −1 de último lugar (ex.: 2 empatam em 3º em 4 jogadores → (2+1)/2 = **1,5 cada**).

### Testar o modo local com 2 abas/celulares

1. Sirva a pasta (`python3 -m http.server 8000`) e abra o jogo em duas abas (ou dois celulares na mesma rede, se o servidor estiver acessível).
2. Aba 1 (anfitrião): **Com código · juntos no mesmo local** → **Criar sala**.
3. Aba 2 (convidado): abra o link do convite ou selecione o mesmo modo e toque em **Tenho um código**. Informe seu nome e toque em **Entrar na sala**.
4. Na aba 1, confira o nome na lista “Quem entrou” e toque em **Começar o jogo**.
5. Memorize na aba 1, toque em “Já memorizei”, escolha 2 cartas em cada aba e confira o resultado nas duas.

Todos os modos, exceto o online, funcionam **offline**, direto no navegador.

---

## Rodar localmente

Não precisa instalar nada. Basta servir a pasta (o `fetch`/módulo não é usado, mas servir por HTTP evita restrições de `file://`):

```bash
cd memory-poker
python3 -m http.server 8000
# abrir http://localhost:8000
```

Ou, com Node:

```bash
npx serve .
```

## Testes do avaliador de pôquer

O avaliador (`evaluateHand` em `app.js`) é exportado para Node e pode ser testado sem navegador:

```bash
node --check app.js
node -e "
const {evaluateHand, compareHands} = require('./app.js');
const C = (r,s) => ({rank:r, suit:s});
// Straight flush vence quadra
console.log(compareHands(
  evaluateHand([C(10,'♠'),C(11,'♠'),C(12,'♠'),C(13,'♠'),C(14,'♠')]),
  evaluateHand([C(14,'♥'),C(14,'♦'),C(14,'♣'),C(14,'♠'),C(2,'♥')]))); // 1
// Straight baixo A-2-3-4-5 funciona
console.log(evaluateHand([C(14,'♠'),C(2,'♥'),C(3,'♦'),C(4,'♣'),C(5,'♠')])); // Straight, tiebreak [5]
// Full house: desempate pela trinca
console.log(compareHands(
  evaluateHand([C(13,'♠'),C(13,'♥'),C(13,'♦'),C(2,'♣'),C(2,'♠')]),
  evaluateHand([C(12,'♠'),C(12,'♥'),C(12,'♦'),C(14,'♣'),C(14,'♠')]))); // 1
"
```

Casos cobertos: straight flush > quadra, straight baixo A-2-3-4-5, desempate de full house pela trinca, desempate de flush pela carta mais alta e mãos idênticas empatam.

### Testes da pontuação do modo local (`scorePartyRound` em `app.js`)

```bash
node -e "
const m = require('./app.js');
const assert = require('assert');
const ev = (rank, tb) => ({ rank, tiebreak: tb || [14] });
const E = (ev, picks) => ({ ev, picks: picks || [0, 1] });
// (a) 2 empatam em 1º -> 4 e 4, o próximo é 3º
let r = m.scorePartyRound([E(ev(9)), E(ev(9)), E(ev(5)), E(ev(1))]);
assert.deepStrictEqual(r.map(x => [x.place, x.points]), [[1, 4], [1, 4], [3, 2], [4, -1]]);
// (b) 3 empatam em 1º -> 3,33 cada
r = m.scorePartyRound([E(ev(9)), E(ev(9)), E(ev(9))]);
assert.ok(r.every(x => x.place === 1 && Math.abs(x.points - 10 / 3) < 1e-9));
// (c) último lugar sozinho em jogo de 4 -> -1
r = m.scorePartyRound([E(ev(9)), E(ev(5)), E(ev(3)), E(ev(1))]);
assert.deepStrictEqual(r.map(x => [x.place, x.points]), [[1, 5], [2, 3], [3, 2], [4, -1]]);
// (d) 2 empatam em 3º em 4 jogadores -> 1,5 cada (média da tabela, sem o -1)
r = m.scorePartyRound([E(ev(9)), E(ev(5)), E(ev(2)), E(ev(2))]);
assert.deepStrictEqual(r.map(x => [x.place, x.points]), [[1, 5], [2, 3], [3, 1.5], [3, 1.5]]);
// (e) escolhas idênticas dividem os pontos (não há desempate por carta menor)
r = m.scorePartyRound([E(ev(9)), E(ev(9))]);
assert.deepStrictEqual(r.map(x => [x.place, x.points]), [[1, 4], [1, 4]]);
// (f) sem escolha -> pontos de último E colocação de último (nº de jogadores)
r = m.scorePartyRound([E(ev(9)), { ev: null, picks: [] }, { ev: null, picks: [] }]);
assert.deepStrictEqual(r.map(x => [x.place, x.points]), [[1, 5], [3, -1], [3, -1]]);
r = m.scorePartyRound([{ ev: null, picks: [] }, { ev: null, picks: [] }]);
assert.deepStrictEqual(r.map(x => [x.place, x.points]), [[2, -1], [2, -1]]);
// (g) tabela personalizada (1º = 10, último = -5) respeitada
r = m.scorePartyRound([E(ev(9)), E(ev(1))], { first: 10, last: -5 });
assert.deepStrictEqual(r.map(x => x.points), [10, -5]);
// (h) escolha inválida de outro aparelho conta como 'não escolheu'
assert.strictEqual(m.validPicks([0, 0]), false);
assert.strictEqual(m.validPicks([0, 16]), false);
assert.strictEqual(m.validPicks(['a', 1]), false);
assert.strictEqual(m.validPicks([3, 7]), true);
console.log('todos os testes de pontuação passaram');
"
```

Casos verificados: (a) 2 empatam em 1º → 4 e 4, próximo 3º; (b) 3 empatam em 1º → 3,33 cada; (c) último lugar sozinho em jogo de 4 → −1; (d) 2 empatam em 3º em 4 jogadores → 1,5 cada; (e) escolhas idênticas dividem os pontos (sem desempate por carta menor); (f) sem escolha → pontos de último e colocação de último; (g) tabela personalizada (ex.: 1º = 10, último = −5) respeitada; (h) escolha inválida (índice fora de 0–15, repetido ou não numérico) conta como “não escolheu”.

---

## Publicar no Cloudflare Pages (projeto `memorypoker`)

O hub é estático. Publique a raiz do repositório, incluindo `poker-da-memoria/assets/decks/` com as imagens dos baralhos.

### Opção 1 — pelo GitHub (recomendado)

1. Crie o repositório **`memory-poker`** no GitHub e envie estes arquivos:
   ```bash
   git init
   git add .
   git commit -m "Poker da Memória — primeira versão"
   git branch -M main
   git remote add origin https://github.com/<seu-usuario>/memory-poker.git
   git push -u origin main
   ```
2. No painel do Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**.
3. Escolha o repositório `memory-poker`.
4. Configuração do build:
   - **Project name:** `memorypoker`
   - **Framework preset:** None
   - **Build command:** *(deixe em branco)*
   - **Build output directory:** `.` (a raiz do repositório)
5. Clique em **Save and Deploy**.

O endereço final será:

**https://memorypoker.pages.dev**

### Opção 2 — upload direto (sem Git)

1. No painel do Cloudflare: **Workers & Pages → Create → Pages → Upload assets**.
2. **Project name:** `memorypoker`.
3. Arraste a pasta com `index.html`, `styles.css` e `app.js` e clique em **Deploy site**.

### Opção 3 — Wrangler (linha de comando)

```bash
npx wrangler pages deploy . --project-name memorypoker
```

---

## Arquivos

| Arquivo | O quê |
|---|---|
| `index.html` | Estrutura: setup, tabuleiro, comunitárias, placar, histórico e telas de revelação. |
| `styles.css` | Visual cassino escuro, mobile-first, cartas em texto (♠ ♥ ♦ ♣). |
| `app.js` | Regras, avaliador de pôquer, timers, 5 modos (local, jogar local, robô, solo e online via PeerJS) e pontuação do modo local. |
| `README.md` | Este arquivo. |

## Limitações conhecidas

- **Jogar local:** depende do PeerJS (CDN `unpkg.com`) e do servidor público de sinalização do PeerJS, como o modo online. Os celulares precisam de internet para se conectar, mesmo estando no mesmo lugar. O anfitrião é o centro da sala: se ele fechar a aba, a sala acaba. Um convidado que desconectar no meio da rodada conta como “não escolheu” naquela rodada (o anfitrião pode continuar). Convidados devem entrar **antes** de a partida começar; quem tentar entrar no meio da partida é recusado e avisado para esperar a próxima sala.
- **Online:** depende do PeerJS (CDN `unpkg.com`) e do servidor público de sinalização do PeerJS. Sem internet, ou se o serviço estiver fora do ar, o modo online não conecta — o jogo avisa e sugere o modo local. Não há servidor próprio nem persistência de salas: se o anfitrião fechar a aba, a sala acaba.
- **Online:** o anfitrião é quem inicia as rodadas; o convidado aguarda. Se um jogador fechar a aba no meio da escolha, a rodada é revelada com a escolha dele contando como “não escolheu” (a partida pode continuar, mas só o anfitrião inicia a próxima rodada).
- O jogo não salva placar entre sessões (sem conta nem banco de dados).
