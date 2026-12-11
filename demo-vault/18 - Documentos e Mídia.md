---
title: Documentos e Mídia
date: 2026-09-25
tags:
  - midia
  - pdf
  - imagens
  - iframes
  - audio
status: ativo
---

# Documentos e Mídia

Imagens, PDFs, sons e páginas da web moram nas notas como o texto: num link, num embed ou numa aba só deles.

---

## 🖼️ Imagens com Controle de Escala

Inclua uma imagem com wikilink (`![[arquivo]]`) ou com Markdown, e dê a largura depois de `|`:

### Wikilink com largura (`![[assets/diagrama.svg|320]]`)
![[assets/diagrama.svg|320]]

### Markdown com largura (`![Diagrama|320](assets/diagrama.svg)`)
![Diagrama|320](assets/diagrama.svg)

- Arraste o **canto** de uma imagem para mudar o tamanho: o Verso escreve a medida no embed.
- No modo Editar, o botão **Inserir imagem** da barra de ferramentas (o último) abre um menu: **Do computador…** abre o seletor de arquivos do sistema, e a imagem escolhida é **copiada** para a pasta `assets` ao lado da nota (o nome da pasta está em **Ajustes › Arquivos e links › Pasta de anexos (ao lado da nota)**) e o embed `![[nome.png]]` é inserido onde está o cursor. Se já existe uma imagem com esse nome, a nova fica como `nome (2).png`; nada é sobrescrito, e os bytes não são alterados. **Da pasta…** continua mostrando os arquivos que já estão na pasta. No celular e no tablet, o menu oferece **Fotos e arquivos…** e **Tirar foto** (a câmera; a foto entra como `Foto 2026-10-15 142530.jpg`).
- **Cole** ou **arraste** uma imagem para dentro de uma nota (modo Editar) faz o mesmo caminho: ela é salva em `assets` ao lado da nota, e o embed é inserido onde está o cursor.
- Num servidor, uma imagem que passa de **32 MB** não é enviada, e quem só lê a pasta não insere imagens.
- Para ver uma imagem da nota **na janela inteira**, passe o mouse nela e clique em **Ampliar** (a lupa no canto). Os gestos e as teclas são os dos diagramas ([[17 - Diagramas Mermaid]]).
- Numa aba de imagem, um clique alterna entre caber na tela e o tamanho real.

---

## 📑 Leitor de PDF

Abra o [[assets/manual-verso.pdf|Manual do Verso (PDF)]]. O Verso lembra, neste aparelho, onde você parou em cada PDF: a página, o zoom, as páginas lado a lado, a rolagem e o giro voltam como estavam. A barra do leitor tem, em ordem:

- **Painel lateral do PDF**, com quatro abas: **Sumário** (os capítulos, quando o PDF os traz), **Páginas** (em miniatura), **Marcas** e **Resultados** da busca.
- Uma seta de **voltar**, que aparece depois de você seguir um link, o sumário, um resultado ou digitar uma página: leva de volta ao ponto em que você lia (também `Alt+←`; `Alt+→` refaz).
- **Página anterior**, o número da página e **Próxima página**. Quando o livro numera as páginas do seu jeito (i, ii, 1, 2…), é esse o número que aparece e que você digita.
- **Afastar**, o zoom atual e **Aproximar**. Clique no número do zoom para **Ajustar à largura**, **Página inteira** ou uma medida certa. Com o PDF em foco, `+`, `−` e `0` fazem o mesmo; a pinça no trackpad, ou `⌘` com a roda do mouse, aproxima onde está o ponteiro.
- **Exibição**: **Páginas lado a lado** (com ou sem capa), **Rolagem** vertical, horizontal ou **Página a página**, **Cores da página** (originais, sépia ou escuras, para ler à noite), girar e **Modo foco**.
- **Buscar no PDF** (também `⌘F` com o PDF aberto), com **Aa** para diferenciar maiúsculas e **ab|** para a palavra inteira. As setas vão de um resultado a outro, e a lista ao lado delas mostra todos, cada um com as palavras em volta.
- **Marcar esta página**: põe um marcador nela.
- **Marcar a seleção**, **Copiar link desta página** (copia `[[arquivo.pdf#page=N]]`, com o trecho, se houver texto selecionado) e **Citar seleção nas anotações**.

Num painel estreito ou no celular a barra é uma linha só: a busca abre pela lupa, e o zoom e o link da página ficam em **Exibição**.

### Marcar e anotar

Selecione um trecho: uma barrinha aparece ao lado dele com quatro cores, **Copiar** e **Citar**. Uma cor marca o trecho na página e o guarda numa nota ao lado do PDF, `Nome do PDF — Anotações.md`, como uma citação que leva de volta à página. **Citar** faz o mesmo e abre essa nota ao lado.

- O PDF nunca é alterado: marcas e marcadores moram só nessa nota, que é sua. Escreva embaixo de cada citação o que quiser.
- Clique numa marca para vê-la nas anotações, trocar a cor, copiar o link dela ou apagá-la. Se houver palavras suas junto, o Verso pergunta antes.
- A aba **Marcas** do painel lista tudo, em ordem de página.

Um PDF com senha pede a senha ao abrir; ela não fica guardada.

### Um PDF dentro da nota

`![[assets/manual-verso.pdf#page=2]]` abre o PDF na página 2:

![[assets/manual-verso.pdf#page=2]]

Também valem `#2`, `|page=5`, `|600` (a altura, em pixels) e `|800x600` (largura e altura). O que vem depois de `|` vale no modo Leitura.

---

## 🎵 Som na Nota

Um arquivo de som incluído como embed vira um **player**, como no Obsidian. `![[assets/sons/taverna.mp3]]`:

![[assets/sons/taverna.mp3]]

- **Tocar** e **Pausar**; a barra com o tempo (arraste, ou use as setas, para ir a outro ponto); **Silenciar** e o **Volume**; **Repetir** toca o arquivo de novo sem parar, só para você. O volume é seu, guardado neste aparelho, e vale para todos os players.
- Um clique no **nome** abre o arquivo (com `⌘`, ao lado).
- Toca **só para você**, e um por vez: começar um player pausa o outro.
- Vale para `.mp3`, `.m4a`, `.aac`, `.ogg`, `.opus`, `.wav` e `.flac`, e para o embed em Markdown também: `![](assets/sons/estrada.mp3)`. **MP3** e **AAC** tocam em todo lugar; OGG não toca no iPhone, no iPad nem no Mac.
- No modo **Fonte** aparece o texto como está escrito; abrir ou tocar nunca muda a nota.
- No celular e no tablet, o volume é o dos botões do aparelho; **Silenciar** continua no player.
- Num **board**, um arquivo de som — trazido de **Inserir › Nota ou arquivo da pasta…** ou arrastado do computador — vira um cartão com o mesmo player, que se redimensiona como os outros.
- Numa mesa, o mestre tem também **Tocar para a mesa**: veja [[27 - Som e Música na Mesa]].

---

## 🌐 Páginas da Web Dentro da Nota

Um `<iframe>` mostra uma página da web no meio da nota:

<iframe src="https://www.openstreetmap.org/export/embed.html?bbox=-46.66%2C-23.57%2C-46.63%2C-23.54&amp;layer=mapnik" style="width: 100%; height: 320px; border-radius: 8px;"></iframe>

Na primeira vez que um site aparece numa nota, o Verso pergunta antes de carregar: **Permitir sempre** libera aquele site em todas as notas; **Cancelar** troca a página por um link. Uma página da sua rede local (deste computador ou de um aparelho da rede) vem com um aviso a mais.

- Os sites liberados ficam em **Ajustes › Geral › Sites permitidos nas notas**, um por linha.
- **Ajustes › Geral › Carregar conteúdo remoto** desligado não carrega nada de fora: a nota mostra um botão **Carregar**.

Uma página inteira também pode ser uma nota sua — veja [[19 - Páginas Web e HTML]].

---

Anterior: [[17 - Diagramas Mermaid]] · Próxima: [[19 - Páginas Web e HTML]] · [[00 - Bem-vindo ao Verso|Página Inicial]] · [[Tour do Verso.canvas|Tour do Verso]]
