---
title: Board e Relações
date: 2026-09-30
tags:
  - board
  - canvas
  - relacoes
status: ativo
relacionado: "[[projetos/Projeto Alpha]]"
---

# Board e Relações

Um **board** é um arquivo `.canvas` — o mesmo formato do canvas do Obsidian — desenhado com o Excalidraw. Abra o [[Board de Demonstração.canvas]] para ver: as notas da pasta aparecem como cartões, com o conteúdo delas; um grupo junta os projetos; setas ligam um cartão a outro; e dá para desenhar à mão livre por cima de tudo.

![[Board de Demonstração.canvas]]

---

## O que dá para fazer num board

- **Pôr coisas nele** pelo botão **Inserir**, na barra de ferramentas do board (onde fica a imagem; no celular, esses itens ficam em **⋯ › Board**, e as gavetas abrem pelas abas nas beiradas — veja [[29 - Verso no Celular e no Tablet]]): *Imagem ou PDF do computador…* (copiados para a pasta de anexos — também dá para soltar ou colar uma imagem no board), *Nota ou arquivo da pasta…* (qualquer nota, imagem ou PDF — ou arraste um arquivo da árvore para o board), *Cartão de texto* (Markdown), *Link da web…* (um endereço, que só abre com um clique) e *Página web…* (a página viva dentro de um cartão, de um site que você permitiu — veja [[19 - Páginas Web e HTML]]). No mesmo menu, *Setas soltas* faz as setas novas não prenderem nos cartões — segurar `⌘` enquanto desenha faz o mesmo.
- **Imagens** aparecem só como a imagem, sem moldura nem título; selecionada, os botões **Abrir**, **Trocar arquivo…** e **Recortar** ficam no alto à direita. **Recortar** escolhe a parte da imagem que o cartão mostra, arrastando os cantos — o arquivo da imagem não muda, e **Restaurar original** desfaz.
- **Ligar cartões**: com a ferramenta de seta do Excalidraw, desenhe de uma borda de cartão até a borda de outro. A seta vira uma aresta do canvas, que o Obsidian também mostra.
- **Desenhar à vontade**: formas, traço livre, texto solto e setas soltas ficam no mesmo arquivo, sob a chave `verso`. O Obsidian mantém essa parte intacta quando edita o canvas.
- **Ler e editar num cartão**: duplo clique num cartão de nota entra nele — dá para ler e rolar a nota ali — e mais um clique no texto edita, sem sair do board; `Esc` sai. O ↗ no canto do cartão (ou `⌘` + duplo clique) abre a nota numa aba, e o ⇄ troca o arquivo do cartão. Num cartão de texto, o duplo clique edita o texto.
- **Mapas**: selecione uma imagem e use **Usar como mapa** (nas ferramentas do canto): ela trava, vai para o fundo e fica marcada, para nunca se mover sem querer — **Deixar de usar como mapa** está no *Sumário*, em *Mapas*. Arraste uma nota da árvore para o mapa, ou use **Fixar uma nota aqui…**: nasce um **alfinete**, uma marca com a figurinha e o nome da nota que mantém o tamanho em qualquer zoom; um clique abre a nota, e parar o ponteiro sobre ele a mostra num cartão. **Enviar para trás** e **Trazer para a frente** valem para qualquer cartão. Um PNG grande é cortado em ladrilhos e abre rápido, até no celular. Num mapa, como em qualquer board, um cartão pode ser **Oculto dos leitores** num UniVerso — veja o cadeado e **Ver como leitor**; não é criptografia: quem tem o arquivo, e o Obsidian, vê o cartão. O mapa continua sendo um `.canvas` que o Obsidian abre, com a imagem e os alfinetes como cartões.
- **Ver como lista**: o botão *Sumário* mostra grupos, cartões e conexões numa lista que dá para percorrer pelo teclado.
- **Ver o JSON**: o modo *Texto*, no canto da aba (no celular, em **⋯ › Board**), mostra o arquivo como ele é.
- **Aprender a desenhar**: o [[Treino do Board.canvas|Treino do Board]] ensina o Excalidraw lição por lição, e [[21 - Desenhando no Board]] reúne as ferramentas e os atalhos.
- **Criar um board**: **Novo board** na paleta, no menu do botão **Nova nota** (`+`) da faixa da esquerda, ou no menu de uma pasta da árvore. Ele nasce como `Sem título.canvas`, na pasta de **Ajustes › Board › Pasta para boards novos** (vazia: a raiz).
- **Exportar**: **Exportar imagem** (`⌘⇧E`, ou o menu ☰ do board) — **Formato** PNG ou SVG, **Escala** de 1× a 3×, **Fundo**, **Escuro** e **Só a seleção**; depois **Salvar na pasta**, **Salvar em Downloads** ou **Copiar**.
- **Cartão perdido**: se o arquivo de um cartão some ou muda de nome fora do Verso, o cartão mostra *Não encontrado na pasta*; um duplo clique nele, ou **Trocar arquivo…**, aponta o cartão para o arquivo certo.
- **Ajustes › Board**: abrir um `.canvas` como board ou como texto, abrir mostrando tudo ou onde você parou, o traço das formas novas (à mão livre ou limpo), a fonte do texto desenhado, a grade, o que um duplo clique no vazio cria (**Cartão de texto** ou **Texto desenhado**) e a pasta dos boards novos.

> [!NOTE]
> Abrir um board nunca reescreve o arquivo. Ao salvar, o Verso muda só o que você mudou e mantém o layout em que o Obsidian escreve — um `git diff` mostra só a linha do cartão que você arrastou.

---

## Cenas e grade

Uma **cena** é um grupo do board (um *quadro*) com uma **grade** de jogo por cima do mapa: quadrada, hexagonal com a ponta para cima ou hexagonal com o lado para cima.

1. Selecione um grupo, ou uma imagem solta, e use **Fazer uma cena** (nas ferramentas do canto; no celular, na barra que aparece com a seleção). Uma imagem ganha um grupo em volta dela.
2. Em **Grade…** — na **barra da cena**, uma linha fixa acima do mapa, no mesmo lugar em Preparar e em Jogar (ela nunca cobre o mapa): **▶ Jogar · Paredes · (olho: mostrar paredes) · Névoa · Grade… · Pausar · Régua · Trazer todos · Janela do jogador**, cada um com ícone e palavra; num painel mais estreito só os ícones (a palavra aparece ao passar o mouse), e mais estreito ainda (o celular, uma ficha ao lado) os quatro primeiros e o resto em **Mais**, na mesma ordem — escolha a grade e o **tamanho da célula** — de centro a centro de duas células vizinhas. Para acertar a grade no desenho do mapa: **Células na largura do mapa** e **Ajustar**, ou **Alinhar clicando no mapa** (num canto de uma célula e no canto oposto; no hexágono, no centro de uma célula e no de uma vizinha), ou digite o início em **x** e **y**.
3. Diga quanto vale uma célula (**1,5 m**, **5 ft**…), se as diagonais contam 5-10-5, se as células levam números (**A1** no quadrado, **0101** no hexágono) e a aparência das linhas, que vem primeiro no diálogo: **Mostrar a grade**, a **espessura** (*Fina* é um pixel da tela, nítido em qualquer zoom), a opacidade e a cor — automática (uma linha só, clara num mapa escuro e escura num claro, sempre com o contraste mínimo de 3:1 contra o mapa), escura, clara ou uma cor sua.
4. Com **Encaixar** ligado, um cartão que você solta dentro da cena encaixa na grade: o canto num canto de célula na quadrada, o centro no centro da célula na hexagonal. A grade do Excalidraw se desliga enquanto uma cena mostra a sua, para nunca haver duas.

A cena guarda **em que foi alinhada**: o tamanho do grupo, onde a imagem do mapa está dentro dele e qual é a imagem. Se o mapa se mexer ou mudar de tamanho dentro da cena, o grupo mudar de tamanho ou a imagem for trocada — aqui ou no Obsidian —, a grade **some e a cena avisa** *A grade precisa ser alinhada de novo*, em vez de mostrar uma grade torta. **Seguir o mapa** leva a grade junto com o mapa; **Manter a grade onde está** aceita como está. Mover o grupo inteiro move tudo junto, e a grade continua certa.

Um mapa importado do Watabou já chega como cena: o quadro da masmorra, ou de cada andar de uma casa, com a grade nas células do gerador. A grade também vai na imagem exportada do board.

### A régua

Numa cena com grade, quem vê o board tem uma **Régua** (na barra da cena; no celular, **Régua** na seção Board da folha ⋯). Ligue-a e uma barra aparece no alto.

1. **Arraste** de uma célula a outra: a régua vai do meio de uma célula ao meio da outra, e a etiqueta no fim diz a distância nas unidades da cena (*20 ft*). A barra diz as células e quantos pontos.
2. **Toque** para acrescentar um canto: a régua mede em volta dele. Um arrasto de outro lugar começa uma régua nova. **Tirar o último ponto** desfaz um canto, **Limpar** abaixa a régua, **Pronto** a desliga (enquanto ela está ligada, as ferramentas do board esperam; mova a vista com a roda ou desligue-a).
3. Com o teclado: **Tab** até a régua, as **setas** movem o último ponto uma célula (**Shift**: cinco; na grade hexagonal são seis direções, as setas para cima e para baixo vão para a direita e, com **Alt**, para a esquerda), **Enter** fixa um ponto, **Backspace** tira o último, **Esc** a limpa. Uma linha de status diz a medida para um leitor de tela.

Ela conta de célula em célula pelo *Cada célula vale* e pelas *Diagonais* da cena: na grade quadrada, 5-10-5 faz toda segunda diagonal custar duas, *Iguais às retas* conta a diagonal como uma e *Distância real* mede a reta; na hexagonal, conta hexágonos. A régua é uma **presença**: os outros no board a veem enquanto você mede, na sua cor, e ela nunca é gravada no arquivo. Num UniVerso um jogador só vê uma régua numa cena que lhe é entregue. Medidas guardadas e gabaritos de área (cone, círculo) vêm depois.

Num UniVerso, dentro de uma cena **só o mestre muda alguma coisa**: um jogador vê a grade, mas não move, apaga nem acrescenta nada lá dentro (mover o próprio token vem depois). O que uma cena guardar para o mestre — névoa e paredes, quando vierem — não chega aos jogadores. No Obsidian, a cena é um grupo comum; os dados ficam na chave `verso` do grupo, que ele ignora.

### Tokens

Um **token** é o cartão de uma nota — um personagem, uma criatura — numa cena, desenhado **redondo**, do tamanho de **células** da grade.

1. Selecione o cartão de uma nota e use **Tornar token** (nas ferramentas que aparecem com a seleção). Ele fica do tamanho de uma célula e encaixa na grade; solto de novo dentro da cena, encaixa outra vez.
2. Em **Ajustes** (no painel do token, com ícone e nome em cada botão) você escolhe o **tamanho** (quantas células de lado), o **rosto público** — um **nome** e uma **imagem** para os jogadores — e se a **barra** aparece para eles. **Voltar a ser um cartão** desfaz. O token feito de uma nota que um **jogador edita** (a ficha do personagem) já começa com o nome da nota como nome público; apague-o em **Ajustes** e ele continua vazio. O token de uma criatura não recebe nenhum.
3. O token mostra a imagem dele; sem ela, a imagem que a propriedade **`token-image`** da nota indica (por exemplo `token-image: "[[Goblin.webp]]"`); sem nenhuma, as iniciais. Ler a propriedade nunca muda a nota.
4. **Clique num token** e aparecem **botões redondos em volta dele**, no board e em Jogar (no lugar das cores e traços do Excalidraw): à esquerda **Esconder** e **Ficha**, à direita **⋯** (Ajustes, Imagem, Tamanho, Iniciativa e, por último, **Tirar do board**, que pergunta antes), e a **vida** numa pílula **− 28 / 28 +** em cima ou embaixo. O centro do token fica livre para arrastar; as **setas** ou **W A S D** movem o token selecionado um quadrado por toque. Tirado do board, ele avisa *Ana saiu do board · Desfazer*. Uma **nota solta numa cena** pergunta **Token ou cartão?** (ou alfinete, sobre um mapa), e o **mapa** de uma cena não se arrasta: ele só se move pelo alinhamento em **Cena e grade…**. Dois tokens da mesma nota: o primeiro usa a vida da ficha (*PV da ficha*), os outros guardam a própria (*PV deste token*).
5. A **barra** é, por padrão, o primeiro contador da ficha da nota (os pontos de vida, por exemplo); em **Ajustes**, **Barra** lista os contadores da ficha pelo nome — escolha outro, ou **Nenhuma** —, e uma **segunda barra** pequena é opcional. Ela tem o valor escrito (*7/12*) e a cor só como segundo sinal. Use **−** e **+** no painel: o Verso grava esse único valor na nota, se você a edita; se a nota mudou enquanto isso, ele avisa e não grava.
6. Vários tokens da mesma nota ganham números — *Goblin 1*, *Goblin 2* — e a lista **Tokens** do painel de estrutura mostra todos, com o tamanho e o estado.
7. Para fazer a imagem de um token, abra **Token** (ou *Fazer a imagem…* no painel) e use **Criar imagem do token…**: escolha uma imagem da pasta (ou uma do computador), mova e dê zoom no **recorte redondo** (as setas movem, Shift mais longe; **+** e **−** dão zoom; arrastar ou o controle deslizante também servem), dê uma **borda** (a largura e uma cor do tema ou outra que você escolher) e veja o resultado antes de gravar. **Criar e usar no token** grava uma **imagem nova** ao lado da nota — *Goblin token.webp*, um nome livre se esse já existir, PNG onde o navegador não grava WebP — e põe a propriedade `token-image` da nota apontando para ela, a única linha da nota que muda. A imagem de origem nunca é tocada, e você precisa do direito de editar a nota.

Num UniVerso, um jogador que **não vê a nota** recebe só o **rosto público**: o nome e a imagem que você deu, nunca o nome, o caminho, a imagem nem o texto da nota. **Sem nome nem imagem, ele não recebe o token** — nem as setas ligadas nele. Com a barra ligada para os jogadores, eles veem só o estado em quatro passos (**ileso**, **ferido**, **muito ferido**, **caído**), nunca o número; o estado segue a nota enquanto o board está aberto na sua janela. A numeração de cada um conta só os tokens que ele recebe: para você aparece *Goblin 3 · jogadores: Goblin 2*. Quem vê a nota vê o token inteiro, e quando você libera a nota o token chega inteiro. Por enquanto só o mestre muda ou move um token; os jogadores moverem os próprios vem depois. No Obsidian, um token é um cartão de arquivo comum.

### Preparar e Jogar

Uma cena tem **dois modos no mesmo board**. **Preparar** é o board como ele é: montar a cena, a grade, as paredes, a névoa, pôr os tokens — é o que tudo acima ensina. **Jogar** é a **mesa**: a cena numa tela só dela, onde **só o que é de jogo responde ao clique** — os tokens, as portas e a régua; o mapa, a moldura da cena e os desenhos não se mexem, e nada do Excalidraw aparece.

1. **▶ Jogar**, o primeiro botão da **barra da cena** (no celular, também na seção Board da folha ⋯; ou a lista **Cenas** no painel de estrutura), abre Jogar **no mesmo lugar que o board mostrava** quando a cena está à vista (senão, a cena inteira). **Preparar**, na barra de Jogar, devolve o board **no lugar onde Jogar estava**: os dois modos são um só lugar visto de dois jeitos.
2. Num token: **clique** para selecioná-lo — um anel na cor de destaque, e o nome embaixo fica cheio — e o **painel do token** aparece ao lado dele (no celular, uma folha embaixo, com **×** para fechar). **Arraste** para mover (não precisa selecionar antes): ele encaixa na grade ao soltar, e o movimento **desliza** de uma casa para a outra (com *reduzir movimento* ligado no sistema, ele salta). **Duplo clique** (ou **Enter** com ele em foco) abre a **ficha ao lado da mesa**, e Jogar continua ali. Um token pequeno na tela ainda pega o clique: nunca menos de 28 pixels com o mouse e 44 com o dedo, e onde dois se encostam vale o centro mais perto.
3. O **nome e a barra** de cada token ficam **embaixo dele, num tamanho fixo na tela** (legíveis em qualquer zoom); quando o token fica pequeno demais, eles se escondem para não cobrir o mapa.
4. **Esc** solta a seleção e **nunca sai de Jogar** (uma tecla perdida não derruba a mesa). **Arraste** o chão para mover o mapa; a **roda** ou **dois dedos** aproximam; as **setas** movem, **+**, **−** e **0** (a cena toda), e os três botões de zoom no canto de baixo à direita do mapa também (no celular, em **Mais**). **Tab** passa pelos tokens; as setas ou **W A S D** movem o que está em foco, se ele é seu.
5. A **barra da cena** é uma linha só de **ícones**, no mesmo lugar e na mesma ordem em Preparar e em Jogar (entrar ou sair de Jogar nunca desloca o mapa), em quatro grupos: o **modo** (**Jogar** · **Preparar**); as **ferramentas** (**Régua**, **Paredes**, **Névoa**, **Grade**, **Teleporte**); os **interruptores** (paredes e portas à mostra — um clique numa porta a abre ou fecha —, **Visão dos jogadores**, **Pausar**, **Explorar**; o estado é o ícone apertado); e a **sessão** (**Trazer todos**, **Chamar todos**, **Janela do jogador**, **⋯**). Cada ícone tem o nome numa **dica rápida** (aponte para ele, ou chegue com o teclado; **Esc** a guarda). Só **uma ferramenta fica aberta por vez**: em Jogar, **Régua**, **Paredes** e **Névoa** abrem no board e voltam para Jogar no **Concluir**. O que cobre ou revela a névoa em bloco (**Cobrir tudo** e, por último, **Revelar tudo…**, que pergunta antes: um toque errado mostraria a masmorra inteira) fica no **⋯**. A **roda**, **Ctrl/⌘ com a roda** e a **pinça** dão zoom no board com qualquer ferramenta ligada e em Jogar; a barra da régua é uma linha só. Onde a barra não cabe, os primeiros ícones ficam e o resto vai para o **⋯**, na mesma ordem; no celular o **⋯** é uma folha embaixo. Jogar nunca abre com as células da grade menores que 32 pixels, e o nome de um token aparece embaixo dele a partir de 20 pixels de token (a barra a partir de 34, ou quando ele está selecionado).
6. A ordem das camadas é sempre a mesma: o mapa, a grade, a névoa, os tokens, as paredes e portas (só para você), os nomes e o anel, e as barras. Para você a névoa fica **hachurada, numa força fixa**; um token **debaixo da névoa** continua nítido, com contorno tracejado, e o nome diz *sob névoa*; um token escondido dos jogadores, apagado, com um **selo de olho riscado** e um anel tracejado esmaecido, e dito *escondido dos jogadores*.
7. **Um jogador da mesa abre o board direto em Jogar**, na cena do token dele, com uma linha de ajuda na primeira vez. Ele vê só o que recebe: nenhuma parede, nenhuma porta, nada da névoa nem token escondido. **Meu token** traz a câmera de volta ao token dele, e a câmera acompanha o token quando ele o arrasta perto da borda; no celular a barra são três botões flutuando no alto à direita, e o mapa começa logo abaixo das abas. **Ver o board** leva ao board inteiro (com o que está ao lado da cena), e o board não o força de volta. No board, um toque no token dele mostra o painel; ele move o token em **Jogar** (ou pelas setas com o token selecionado) — arrastar no board não move.
8. **Você, o mestre, em Jogar** é parado pelas paredes e portas fechadas como um jogador, com o mesmo aviso. Para passar, segure **Alt (⌥)** ao arrastar, ou ligue **Mover livre** no **⋯** do token. Em Preparar, o arrasto continua livre. Os jogadores não mudam: o servidor julga cada movimento deles.
9. **Notas e tokens sem sair de Jogar.** Os cartões de nota da cena também aparecem em Jogar, **só para leitura**, sobre o mapa e sob os tokens (para você, o mestre; o jogador vê os cartões das notas que pode ler): um clique, ou **Enter**, abre a nota ao lado e Jogar continua; o mesmo vale para **⌘P**, a busca e a árvore de arquivos, que abrem uma nota **ao lado** de Jogar, nunca por cima. Para pôr um token, **arraste uma nota da árvore de arquivos para a cena** (o Verso pergunta *Token ou cartão?*) ou aperte **＋ Adicionar token**, a última da barra da sessão, e escolha uma nota: o token dela cai no meio da vista, na casa livre mais próxima. **⌘Z** em Jogar desfaz.
10. **Desenhos e anotações em Jogar.** Jogar também mostra os **desenhos** da cena e as **anotações** dos jogadores (formas, traços, setas, texto), **só para ver**, sob a névoa: arrastar sobre eles move o mapa, nada é selecionado.

Jogar nunca grava nada que o board não gravaria: mover um token, abrir uma porta, mudar a barra são as mesmas ações, julgadas pelo servidor. A figura do mapa vem inteira para você e em peças para os jogadores.

### Paredes e portas

O mestre desenha as **paredes e portas** de uma cena com **Paredes** na barra da cena (no celular, na seção Board da folha ⋯). O editor é só do mestre: um jogador nunca recebe uma parede nem uma porta, nem mesmo a secreta.

1. O editor é uma barra fina logo abaixo das ferramentas do board: escolha o modo — **Desenhar**, **Porta**, **Selecionar** ou **Abrir e fechar** — e a linha sob a barra diz o que fazer agora (no celular a mesma barra fica embaixo, na mesma ordem). *Desenhar*: toque ou clique para pôr o primeiro ponto e em outros pontos para continuar a linha; cada ponta se prende às meias células da grade. **Esc** (ou *Terminar a linha*) a termina, *Desfazer ponto* tira o último. *Porta* pede as duas pontas. *Selecionar*: toque numa parede ou porta para escolher, arraste uma ponta ou o meio; o que é dela aparece num **balão ao lado**: uma parede pode **bloquear** visão e luz, só visão, só luz ou só movimento; uma porta pode ser aberta, **trancada** ou **secreta**; qualquer uma vira porta ou parede, ou é apagada. *Abrir e fechar*: toque numa porta. **Concluir** fecha o editor.
2. Pelo teclado: **Tab** até o editor, as **setas** movem uma mira (**Shift**: uma célula inteira), **Enter** age onde ela está; em *Selecionar*, **Alt** com as setas move a parede escolhida, **E** troca a ponta que as setas movem, **Delete** a apaga, **O** abre ou fecha a porta, **L** tranca, **S** marca secreta. Todos os botões também estão lá para o Tab.
3. As paredes ficam no nó da cena, gravadas **uma vez, quando um clique, uma tecla ou um arraste termina**, nunca enquanto o ponteiro se move.
4. **Num UniVerso, se uma porta está aberta ou trancada não vai para o arquivo**: é da mesa, fica no servidor, e abrir uma porta manda uma mensagem minúscula (uns 150 bytes) em vez da cena inteira. A porta do arquivo só diz como ela **começa**: *Começar assim* (no balão da porta) grava o estado atual dela no arquivo, e *Portas como no arquivo* (no **⋯** da barra) faz todas recomeçarem. Numa pasta sem mesa não há servidor para guardar, então o arquivo guarda.
5. Uma cena feita por uma importação do Watabou já traz suas paredes e portas assim, prontas para editar.
6. **Fora do editor você continua vendo as paredes e portas**: linhas finas (as paredes em ciano) e, no meio de cada porta, um botão redondo com o estado dela em ícone — fechada, aberta, trancada ou secreta. **Clique numa porta** para abri-la ou fechá-la (uma trancada é destrancada no primeiro clique e aberta no segundo). Os botões diminuem quando você afasta o zoom; em Jogar, tocar num token sempre pega o token, nunca uma porta ao lado. O **olho** na barra da cena (e **Paredes** na barra de Jogar; no celular, *Mostrar paredes* na folha ⋯) esconde ou mostra o desenho nesta janela. Só a sua janela desenha isso: o jogador continua sem receber parede nenhuma.

### Névoa

O mestre esconde partes de uma cena com **Névoa** na barra da cena (no celular, na seção Board da folha ⋯). Ele aparece numa cena cujo mapa é uma **figura**; um calabouço desenhado no próprio board ainda não tem névoa — importe-o como figura (o Watabou exporta a figura com e sem as salas secretas).

1. Na barra logo abaixo das ferramentas do board, escolha **Cobrir** ou **Revelar** e a forma: **Retângulo** (arraste), **Polígono** (um toque ou clique por ponto, *Fechar o polígono* ou **Enter** fecha), **Pincel** (arraste; o tamanho aparece na barra enquanto ele está escolhido) ou **Células** da grade; a linha sob a barra diz o que fazer agora. **Cobrir tudo** e **Revelar tudo**, no **⋯** da barra, recomeçam a cena assim; **Concluir** fecha a névoa. Pelo teclado, em *Células*: as **setas** movem a célula, **Enter** ou **Espaço** a pinta; **Esc** sai.
2. Você vê a névoa **meio transparente e hachurada, com uma borda amarela**, no desenho exato que pintou — o que está coberto não se confunde com um mapa escuro, e o que está revelado aparece normal; cada traço é gravado **uma vez, quando termina**, como um item pequeno próprio no board, sob a cena (nunca o nó da cena com as paredes: um traço tem algumas centenas de bytes). A barra conta como a névoa está (*3 áreas cobertas*; depois de *Cobrir tudo*, *Toda coberta, 2 áreas reveladas*).
3. **O que um jogador recebe**: a cena é cortada num quadriculado fino (8 unidades, sem relação com a grade). Um quadrado com **qualquer** névoa fica coberto, e **nada que toque um quadrado coberto chega a um jogador** — nem cartão, nem token, nem desenho, nem a seta que aponta para lá: nem no board ao vivo, nem no arquivo, nem na sincronização, nem na janela do jogador, nem na lista de iniciativa. Ele recebe só os quadrados cobertos, nunca os seus traços, e os vê sólidos. O **token dele** continua dele, mesmo dentro da névoa, e ele o move para lá.
4. **A figura do mapa** de uma cena com névoa vai aos jogadores **só em peças**: a sua janela corta a figura uma vez, no seu computador, em quadradinhos de 256 pixels e os manda ao servidor sozinha (a barra da névoa diz *Preparando o mapa: 40 de 120 peças*); o servidor dá a cada jogador a peça como ela é onde a névoa não toca, a peça com os pixels sob a névoa apagados onde a névoa toca parte dela, e nada onde a névoa a cobre toda. Assim **nenhum pixel sob a névoa sai do servidor**, em zoom nenhum. Até as peças chegarem, os jogadores veem a cena coberta, e a barra diz isso. No primeiro traço numa cena o Verso pergunta se quer pôr a figura como **Não vê** para a mesa: o arquivo da figura é do modelo de acesso, e quem já a tem no aparelho continua com ela.
   - **As duas figuras do Watabou**: exporte o calabouço duas vezes — com *Salas secretas* ligado (a sua) e desligado (a dos jogadores) — e no **⋯** da barra da névoa escolha **Figura dos jogadores…** com a segunda. Os jogadores passam a receber essa, em peças, no lugar da sua, com névoa ou sem; **Sem figura dos jogadores** volta atrás.
   - **Jogar** desenha a mesma névoa e as mesmas peças do board, no celular também, e o botão **Névoa** de lá cobre tudo, revela tudo (depois de uma pergunta) ou abre o editor e volta. Um movimento de token que a mesa recusa (*Bloqueado*, *pausada*) aparece numa linha curta sobre o board por alguns segundos.
5. Revelar ou cobrir durante o jogo chega aos jogadores como uma mudança pequena do board, sem recarregar. O que eles exploraram fica no servidor, não no arquivo; **Reiniciar a névoa** e **Esquecer o explorado** (no **⋯** da barra da névoa, numa mesa) estão em *Visão dos tokens*, logo abaixo.

### Visão dos tokens

Numa mesa de um UniVerso, cada jogador pode ver **só o que os tokens dele veem**: as paredes param a visão (as que bloqueiam visão), e uma porta fechada também. Quem calcula é o servidor; nada que um token não vê sai dele.

1. **Ligar**: selecione a cena, abra **Cena e grade…** e marque **Visão dos tokens** (a cena precisa de uma figura como mapa, como a névoa). Ali você escolhe **Quem compartilha a visão** — **Por jogador** (cada um pelos próprios tokens; o padrão), **Pelo grupo** (veem e lembram juntos) ou **Por token** (cada token lembra o que explorou) —, **A visão acompanha o arraste (ao vivo)** (desligado, a visão muda quando o token é solto) e **Fantasmas** (onde um token foi visto por último; ligados por padrão). Mudar quem compartilha pergunta antes e diz quem ganha o quê: *Pelo grupo*, a memória de cada jogador e de cada token passa a ser do grupo; *Por jogador*, cada um fica com a do grupo e a dos seus tokens; *Por token*, cada token recebe a memória dos jogadores que o movem. Nada é tirado de ninguém, e o que um aparelho já recebeu não volta.
2. **A visão de um token**: no diálogo do token (**Ajustes**, no painel do token), em **Visão**: **Alcance** nas unidades da grade (vazio é sem limite; 0 não vê nada), **Ângulo** (360 é em volta toda) e **Direção** (0 é leste, 90 é sul). Um token sem nada disso vê em volta toda, sem limite. Numa cena com muitas paredes, uma visão sem limite pesa mais no servidor, e o diálogo avisa.
3. **O que o jogador vê**: o que está **à vista** agora, claro; o que ele **já explorou**, escurecido e **hachurado** (só o mapa: um token ali não aparece); o que você **revelou** com a **Névoa** (só o mapa também); o resto, coberto. Uma cena com visão mostra o mapa aos jogadores sem pintar nada: você não precisa cobri-lo antes. A névoa que você pinta **não esconde o que um token vê**: ela só cobre o que nenhum token vê nem explorou. Numa cena com visão, comece com **Cobrir tudo** e revele o que o grupo já conhece; sem nada pintado, fora da vista fica tudo coberto. Um token que sai da vista deixa um **fantasma** apagado, com um **relógio** e *Visto por último*, que não se move nem se seleciona; ele some quando o lugar volta à vista. O leitor de tela diz *Cripta: à vista Heroína. Visto por último: Orc.* — só com o que o servidor mandou. O mesmo vale em Jogar.
4. **Você, o mestre**, vê tudo, com a **visão dos jogadores contornada** em amarelo numa **curva lisa que segue a linha de visão** (o interruptor **Visão dos jogadores** da barra; a borda da névoa e da visão é desenhada suave, e o jogador continua vendo exatamente os quadrados que recebe). **Clique num token** para ver **só o que ele vê**, como o jogador dele recebe: uma barra no alto diz *Vendo como Heroína*, conta os fantasmas e tem um botão **Tirar fantasma** para cada um; **Esc**, um clique no chão ou **Ver tudo** voltam.
5. **Reiniciar a névoa** (o explorado e os fantasmas somem; a névoa pintada fica) e **Esquecer o explorado** (só a memória; os fantasmas ficam) estão no **⋯** da barra da névoa; cada um pergunta antes e lembra que os aparelhos ficam com o que já receberam.
6. Com **por token**, quem receber depois a nota de um token herda o que esse token explorou; o diálogo **Acesso…** da nota diz isso.

7. **Em Jogar**, clicar num token mostra a visão dele ali mesmo, com **Vendo como Bia · Ver tudo** no alto. Se a barra disser que ele **não vê nada**, confira o alcance nos Ajustes do token. **Visão dos jogadores**, na barra, mostra ou esconde o contorno laranja do que os tokens dos jogadores veem agora.
8. **Quem vê por este token**, nos **Ajustes** do token: *Quem edita a nota* (o padrão), *Todos os jogadores da mesa*, *Jogadores escolhidos* (marque cada um) ou *Só o mestre*; e **Este token dá visão**, com o alcance (ligar de novo dá 12 quadrados). Quem não está na lista nunca recebe o que esse token vê.

### Teleportes

Um **teleporte** liga dois pontos: um token que **termina o movimento** num ponto chega ao outro. Em **Preparar**, escolha **Teleporte** na barra da cena (uma ferramenta de cada vez).

1. Clique na cena para pôr o **primeiro ponto** (no centro da célula, se a grade encaixa) e clique de novo para pôr o **par**, na mesma cena ou em outra do board; entre os dois cliques você move e dá zoom no board à vontade. **Esc** desiste de uma ligação pela metade. As duas pontas são gravadas de uma vez: **um desfazer** tira as duas.
2. A ligação é de **ida e volta**, salvo se **Só ida** estiver ligado, e os pontos aparecem aos jogadores se **Visível aos jogadores** estiver ligado. Um ponto muito perto de uma parede ou porta, em cima de outro ponto, ou numa cena que já tem 200, é recusado com palavras. Selecione um ponto para mostrá-lo ou escondê-lo, torná-lo de ida ou de ida e volta, ligá-lo de novo ou tirá-lo.
3. Os pontos são desenhados num tamanho só, no board e em Jogar, sob os tokens, e nunca respondem ao ponteiro; os escondidos aparecem esmaecidos, com anel tracejado e olho riscado, para quem conduz a cena; os pares levam nome (→, ↔, ←).
4. Em Jogar, um token que chega a outra cena **leva a visão do jogador junto**: a cena abre, a câmera desliza até o token e uma linha diz *Ana chegou a Torre*. O token aparece no ponto de chegada e a tela dela fica centrada nele; a sua também, quando você está *Vendo como* esse token. **Os jogadores veem só os pontos mostrados a eles, nunca para onde levam.** Num UniVerso o servidor julga o movimento e faz a chegada; um arquivo nunca teleporta.

### Onde cada um está, e Chamar

Numa mesa de um UniVerso, o **mestre** (e o co-mestre) veem **onde cada jogador está jogando** — o board e a cena, ou fora de qualquer cena —, ao vivo, no painel **Mesa** e numa linha na barra de Jogar (*Nesta cena: Ana, Bia · Em outra: Bruno (Torre)*). Um **clique no nome** leva você àquele board e àquela cena. Sem espaço, os rótulos viram ícones e depois um chip só (*1 aqui · 2 fora*) que lista os nomes, cada um levando até lá; no celular a barra mostra esse chip. Os jogadores não veem isso.

1. **Chamar** (um jogador, no painel Mesa), **Chamar todos** (na barra) e **Chamar para cá** (no **⋯** de um token: chama quem edita a nota do token, ou, sem ninguém, quem vê o board) trazem os jogadores para a cena que **você está jogando**, em qualquer board em que estejam. É preciso ter uma cena aberta em Jogar.
2. A janela de quem foi chamado abre a cena **no token dele**, diz *O mestre te chamou para Cripta* e oferece **Voltar** ao lugar de onde ele veio.
3. **Ver como jogador** e a janela do jogador mostram o **mapa** da cena como aquele jogador o recebe, com a névoa; um mapa que não carrega diz *O mapa não pôde ser carregado*.

### Jogar sozinho, sem servidor

A visão dos tokens funciona também **numa pasta deste computador, sem mesa e sem servidor**: você é o mestre e o grupo ao mesmo tempo. O Verso calcula a visão no próprio app e guarda o que foi explorado **fora da pasta**, ao lado do índice; nenhuma nota nem o board são reescritos por isso.

1. Numa cena com tokens e sem visão, a barra mostra **Visão dos tokens**: um clique liga a visão da cena e dá aos tokens **do grupo** um alcance de **12 quadrados** (18 m numa grade de 1,5 m). Do grupo são os tokens marcados **Do grupo** nos Ajustes do token; sem nenhum marcado, os tokens **sem nome público** (o mestre dá nome público aos monstros, não aos personagens). **⌘Z** desfaz.
2. **▶ Jogar** abre em **Explorar**: só o que o grupo vê aparece claro, o que ele já viu fica escurecido e hachurado, o resto coberto, e um monstro fora da vista não é desenhado — até um token do grupo chegar perto. Ande com Ana pela porta e a sala se abre.
3. **Explorar** desligado (o mesmo botão) mostra **tudo**, para preparar; ligue de novo para voltar a explorar.
4. **Clique num token** para ver só o que ele vê (**Vendo como Ana · Ver tudo**); **Esc** volta.
5. **Reiniciar a névoa** e **Esquecer o explorado**, no **⋯** da barra da névoa, apagam a memória da cena.

Numa mesa (no servidor, numa pasta sincronizada com ele ou no navegador), quem calcula é sempre o servidor, e nada disso é perguntado ao app.

## Esconder dos jogadores

Num UniVerso, o mestre pode esconder do que os jogadores recebem **qualquer coisa do board**: um cartão, um alfinete, um desenho, uma seta. O botão **Escondido dos jogadores** (o cadeado nas ferramentas que aparecem com a seleção) esconde o que está selecionado e, apertado de novo, mostra; o **menu do botão direito** tem o mesmo, como **Esconder dos jogadores** ou **Mostrar aos jogadores**. Um desenho escondido aparece para você com um **contorno tracejado e um cadeado** (não só uma cor), e o leitor de tela diz *Escondido dos jogadores*. Os jogadores não recebem nada dele, nem o traço. Quem pode fazer isto é quem já podia marcar um cartão como secreto.

Para **preparar na frente da mesa**, ligue **Novos itens escondidos** (o cadeado com um mais, na barra de ferramentas; no celular, na seção Board da folha ⋯). Enquanto ele está ligado, tudo o que você põe — um desenho, um cartão, um alfinete, o que você cola ou solta — **já nasce escondido**, na mesma atualização que o cria: nenhum jogador chega a ver aquilo por um instante. O botão fica **apertado** enquanto o modo vale, e no celular a barra o mantém à vista para você nunca esquecê-lo ligado. O modo é só desta janela: vem **desligado**, não vai para o arquivo e é lembrado para cada board neste aparelho.

Quando for a hora, selecione e mostre, ou use **Mostrar tudo que está escondido**: o Verso pergunta *Mostrar aos jogadores 3 itens escondidos?* e, com o seu **Mostrar**, tira a marca de tudo de uma vez. **Esc** ou **Cancelar** deixam como está. Não é criptografia: quem tem o arquivo, e o Obsidian, vê tudo.

---

## Relações tipadas

Uma seta entre duas notas pode virar uma **relação**: selecione a seta e use *Promover a relação*. O Verso pede o tipo — por exemplo `depende_de` — e mostra a mudança no frontmatter da nota de origem antes de gravar:

```yaml
depende_de: "[[projetos/Projeto Alpha]]"
```

Esta própria nota tem uma: a propriedade `relacionado` no topo aponta para [[projetos/Projeto Alpha]]. Uma propriedade cujo valor é um wikilink **entre aspas** (ou uma lista deles) é um link — aparece nos backlinks da nota de destino e acompanha renomeações. Sem aspas, `[[x]]` é só YAML.

---

## Desenhos do plugin Excalidraw

Uma nota desenhada com o plugin Excalidraw do Obsidian abre mostrando o desenho, só para ver; abaixo do título, **Ver o texto** mostra a nota como ela está escrita (e **Ver o desenho** volta), e **Converter em board** — também no menu da nota na árvore — mostra o `.canvas` novo e o cria ao lado do desenho quando você confirmar; o desenho original fica como estava. Experimente com [[Desenho do Excalidraw.excalidraw|o desenho deste cofre]].

Anterior: [[19 - Páginas Web e HTML]] · Próxima: [[21 - Desenhando no Board]] · [[00 - Bem-vindo ao Verso|Página Inicial]] · [[Tour do Verso.canvas|Tour do Verso]]
