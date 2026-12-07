# 😈 Jogos do Diabo — Hub

Recriações para fãs dos minijogos do reality **The Devil's Plan / Jogo do Diabo** (Netflix), para jogar com os amigos no navegador.

> Projeto de fãs, sem vínculo com a Netflix. Feito em HTML + CSS + JavaScript puros, sem build e sem framework. Cada jogo é uma pasta independente com `index.html`, `style.css` e `app.js`.

**Online:** https://memorypoker.pages.dev (Poker da Memória — o hub ainda não foi publicado)

## Como rodar localmente

```bash
cd memory-poker
python3 -m http.server 8000
```

Depois abra http://localhost:8000 no navegador. Também dá para abrir cada `index.html` direto, mas o servidor local é o recomendado (evita bloqueios de arquivo local).

## Jogos

| Jogo | Pasta | Jogadores | Descrição |
| --- | --- | --- | --- |
| Poker da Memória | `poker-da-memoria/` | 2 | Memorize 16 cartas em 20 s e escolha 2 às cegas para formar a melhor mão de pôquer. Modos: mesmo aparelho, contra o robô, solo e online com código (PeerJS). |
| Wall Go (+ Wall Go II) | `wall-go/` | 2–3 | Tabuleiro 7×7: mova peças e levante muros para cercar território. Contra o robô ou local. |
| Sniper Hold'em | `sniper-holdem/` | 2–5 | Hold'em com cartas numeradas 1–10. Antes do showdown, cada um pode "snipar" a mão de outro: acertou, ela cai para último. |
| Hit, Stay | `hit-stay/` | 5 | Blackjack às cegas: um dado define o limite (5–12); chegue perto sem estourar, apostando no caminho. |
| Heavy 13 | `heavy-13/` | 4–7 | Pedras secretas (0–6) em três suportes coloridos: quem empurrar um suporte para 13+ leva a penalidade. |
| Time Auction | `time-auction/` | 2–6 | Leilão de tempo: segure o botão para levar a pedra, mas cada segundo segurado é tempo perdido. |
| Piggy Bank | `piggy-bank/` | 4 | Cofrinhos com moedas pretas e brancas passam de mão em mão. Lembre o que entrou — e duvide dos outros. |
| Mercado Misterioso | `mystery-stock-market/` | Solo | 7 ações com regras secretas. Decifre os padrões em 24 rodadas e multiplique seus 100.000. |
| Contar Retângulos | `count-rectangles/` | Solo | Quantos retângulos há numa grade? Conte rápido, conte certo. |

## Regras da casa

Cada jogo tem um painel **"Como jogar"** dentro da própria página, incluindo as regras da casa adotadas quando o programa não mostra todos os detalhes (ex.: desempates, penalidades e comportamento dos robôs). Os robôs usam heurísticas simples e documentadas em cada jogo.

## Estrutura

```
memory-poker/
├── index.html            # Hub
├── README.md
├── poker-da-memoria/     # jogo original (movido da raiz)
├── wall-go/
├── sniper-holdem/
├── hit-stay/
├── heavy-13/
├── time-auction/
├── piggy-bank/
└── mystery-stock-market/
```
