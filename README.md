# 🃏 Poker da Memória

Jogo web do **Poker da Memória** (Memory Poker), o minijogo do reality **Jogo do Diabo / The Devil's Plan — 3ª temporada (*Dead Again*)**, no Dia 1 da partida principal.

**Jogo online:** https://memorypoker.pages.dev
**Repositório GitHub:** `memory-poker`
**Projeto Cloudflare Pages:** `memorypoker`

> Projeto para fãs, sem vínculo com a Netflix. Feito em HTML + CSS + JavaScript puros, sem build e sem framework. O único CDN externo é o PeerJS, usado só no modo online.

---

## Como jogar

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
| 🤖 **Contra o robô** | O robô tem memória imperfeita: acerta a melhor escolha em ~70% das vezes; no resto, escolhe uma jogada plausível ou aleatória. |
| 🎯 **Solo / Treino** | 1 jogador. Pontos pela força da mão (Carta Alta = 1 … Straight Flush = 9, Royal Flush = 10). |
| 🌐 **Online com código** | Anfitrião cria uma sala com código de 6 letras; o convidado entra com o código. O anfitrião sincroniza tabuleiro, comunitárias, escolhas e resultado. Requer internet (PeerJS). Se a conexão falhar, o jogo mostra o erro e sugere o modo no mesmo aparelho. |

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

---

## Publicar no Cloudflare Pages (projeto `memorypoker`)

O site é estático: basta publicar a pasta com `index.html`, `styles.css` e `app.js`.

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
| `app.js` | Regras, avaliador de pôquer, timers, 4 modos (local, robô, solo e online via PeerJS). |
| `README.md` | Este arquivo. |

## Limitações conhecidas

- **Online:** depende do PeerJS (CDN `unpkg.com`) e do servidor público de sinalização do PeerJS. Sem internet, ou se o serviço estiver fora do ar, o modo online não conecta — o jogo avisa e sugere o modo local. Não há servidor próprio nem persistência de salas: se o anfitrião fechar a aba, a sala acaba.
- **Online:** o anfitrião é quem inicia as rodadas; o convidado aguarda. Se um jogador fechar a aba no meio da rodada, a partida online trava e precisa ser reiniciada.
- O jogo não salva placar entre sessões (sem conta nem banco de dados).
