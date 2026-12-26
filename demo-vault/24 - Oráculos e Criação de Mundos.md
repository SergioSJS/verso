---
title: Oráculos e Criação de Mundos
date: 2026-10-20
tags:
  - rpg
  - oraculo
  - mundos
status: ativo
---

# Oráculos e Criação de Mundos

Ferramentas para mestres, jogadores solo e quem constrói mundos — ou só escreve ficção. Tudo segue o princípio dos arquivos: o que as ferramentas criam é **Markdown puro** na sua nota, legível em qualquer editor. As fichas têm a sua nota: [[23 - Fichas]].

---

## 🎚️ Ligar e desligar: Ajustes › RPG & Mesa Solo › Dados e RPG

Os recursos de RPG têm uma página só deles, a primeira do grupo **RPG & Mesa Solo**: **Dados e RPG**. Cada ferramenta é um recurso com a sua chave: **Dados**, **Tabelas sorteadas**, **Oráculos**, **Fichas** (as de [[23 - Fichas]]), **Assistente de mundo e campanha**, **Dados 3D**, **Mesa** (veja [[25 - A Mesa]]) e **Som da mesa** (veja [[27 - Som e Música na Mesa]]). Todas vêm **ligadas**, menos os Dados 3D. A página tem os botões **Ligar todos** e **Desligar todos** (**Ligar todos** não liga os Dados 3D: esses só pela chave deles), e **Oráculos** e **Fichas** têm um link **Ajustes…** para a própria página. Os atalhos **Tudo** e **Só escrita**, em **Ajustes › Aplicação › Recursos** (onde ficam também o **Diagrama de dados**, as **Amostras de cor** e, no app de computador, o **Terminal**), ligam ou desligam todas de uma vez, as de RPG também — antes, o Verso mostra o que vai mudar, e você pode cancelar.

Desligar não muda arquivo nenhum: uma ficha vira um bloco de código, um `[!oracle]` vira um destaque comum, como o Obsidian os mostra sem o plugin. Ligar de novo traz tudo de volta. A escolha é **sua**: uma pasta nunca liga nem desliga um recurso para quem a abre.

---

## 🔮 Oráculo

Para jogo solo, improviso ou uma cena travada. Um destaque `[!oracle]` é a pergunta; a resposta vai **escrita na nota**:

> [!oracle] A patrulha da guarda ouviu o barulho da invasão?
> **Sim, mas…** _(d100: 33, 50 / 50)_
> Um oficial novato acha que foi só um gato derrubando caixotes.

**Experimente.** Clique em **Consultar Oráculo**, no cabeçalho do destaque acima. A janela abre com a pergunta já preenchida:

1. Em **Sim ou Não**, escolha a **Chance** — *Quase impossível*, *Improvável*, *50 / 50*, *Provável* ou *Quase certo* — e clique em **Consultar**. O Verso rola um d100 contra a linha daquela chance e lê uma de seis respostas (com os **Dados 3D** ligados, o d100 cai na tela e a resposta aparece quando ele para): *Sim, e…*, *Sim*, *Sim, mas…*, *Não, mas…*, *Não* ou *Não, e…*.
2. Clique em **Gravar no callout**: uma linha de resposta entra no destaque.
3. Consulte **a mesma pergunta** de novo: a nova resposta entra **abaixo** da anterior. As respostas se **acumulam**.
4. Reescreva a pergunta no destaque e consulte: só as linhas que o **oráculo** escreveu são trocadas. **O que você escreveu à mão nunca é apagado** — a linha do oficial novato, acima, fica.

Se o cursor não está num destaque, o botão se chama **Inserir na nota** e cria um destaque novo no cursor — nunca dentro de uma citação, tabela ou bloco de código. A janela também abre pelo `/` do editor (**Consultar Oráculo…**; **Oráculo** insere um destaque vazio) ou pela paleta (`⌘⇧P` › *Oráculo (sim/não e faíscas)…*).

As outras abas: **Faíscas** sorteia dois pares de palavras, *Ação + Tema* e *Descritor + Foco*, para destravar uma ideia; **Tabelas** sorteia numa tabela embutida ou numa tabela das suas notas.

### Tabelas são notas

Uma tabela Markdown ou uma lista com um identificador `^id` é sorteável, em qualquer pasta:

| d6 | Reviravolta inesperada |
|:--:|---|
| 1 | Um aliado de confiança revela uma dívida secreta |
| 2 | O clima vira tempestade violenta ou névoa espessa |
| 3 | Um recurso vital (chave, mapa, suprimento) foi roubado |
| 4 | Uma pista antiga aponta para uma ameaça mais urgente |
| 5 | Uma patrulha rival chega no pior momento |
| 6 | Algo sobrenatural muda as regras do lugar |
^reviravolta

No texto, `dice: [[#^reviravolta]]` vira um botão que sorteia uma linha. Todas as tabelas da pasta aparecem também na aba **Tabelas** do oráculo — com a nota de onde vêm e o `^id` embaixo da lista. Entram as tabelas com duas linhas ou mais e as listas que não são de tarefas. Cada uma se chama pelo título mais próximo acima dela (aqui, *Tabelas são notas*) ou, sem título, pelo seu `^id`; duas tabelas sob o mesmo título levam o `^id` depois dele.

### Ajustar o oráculo

Em **Ajustes › RPG & Mesa Solo › Oráculos e Solo RPG**, tudo se salva sozinho, sem botão de salvar:

- **Experimentar o oráculo** abre a janela para testar sem gravar nada.
- **Chances de sim ou não**: cada barra mostra como o d100 se divide entre as seis respostas, de *Sim, e…* a *Não, e…*. Escolha um **estilo** — *Equilibrado* (o padrão), *Viradas prováveis* (inspirado no Mythic GME, sem o fator caos dele), *Ironsworn* ou *Narrativo*, cada um com uma frase do que muda na mesa — e ele vale na hora; **Desfazer** volta ao anterior. Em **Ajustar à mão…** você muda os números de cada chance: a linha diz quanto falta ou sobra (*faltam 3%*) e só é salva quando soma 100.
- **Faíscas de ideias**: desligado, o oráculo usa as palavras do Verso, **no idioma da janela**. Ligue **Usar minhas próprias palavras** para editar as quatro listas: digite uma palavra e Enter, ou cole várias separadas por vírgula; o **×** tira uma (as setas andam entre elas, Delete apaga). **Voltar às palavras do Verso** desfaz.
- **Tabelas para sortear**: as do Verso e as das suas notas, com três opções de amostra. **Nova tabela** escreve uma nota com a lista e o `^id` — você vê o texto antes. **Importar JSON…** traz tabelas de um JSON (e também vira nota); **Copiar as da pasta (JSON)** leva as suas para outro lugar.

Esses ajustes ficam **na pasta** e valem para todos que a abrem: se você compartilha a pasta, a pessoa vê o oráculo como você vê. Onde você só lê a pasta, a página mostra os valores e diz por que não dá para mudá-los.

Numa sala de um servidor, quem **sorteia** é o servidor, e todos da sala veem quem consultou. Com a **Mesa** ligada, cada consulta entra também no painel **Mesa**. Fora de uma sala — pela paleta ou num board —, numa mesa de um servidor, quem sorteia é o servidor da mesa, e a consulta entra no painel **Mesa** de todos, como uma rolagem: com **Secreta** ligada, os outros só veem que você rolou em segredo. O que saiu é dito a todos, como se você lesse em voz alta; o nome de uma tabela sua só aparece para quem vê a nota em que ela está. Sem alcançar o servidor, o Verso sorteia neste aparelho e avisa que ninguém mais viu.

---

## 🏰 Novo projeto a partir de modelo

Em vez de criar pastas e arquivos um a um para um mundo, uma campanha ou um livro, use o assistente:

1. No menu de criar da barra lateral, escolha **Novo projeto a partir de modelo…** (ou `⌘⇧P` › *Novo projeto a partir de modelo…*).
2. Dê um **nome**, escolha a **pasta de destino** e um **modelo**: *Campanha de RPG (Dados Críticos)*, *Construção de Mundo (Worldbuilding)*, *Escrita de Romance e Ficção* ou *Organização Pessoal (P.A.R.A.)*. Abaixo, a prévia lista as pastas e os arquivos.
3. **Criar estrutura** mostra a árvore completa — *Confira o que será criado* — **antes de escrever qualquer coisa**. Desmarque o que não quer (uma pasta desmarcada leva o que há dentro) ou mude um nome, e confirme com **Criar agora**.
4. Nada que já existe é sobrescrito: o relatório diz o que foi criado, o que já estava lá e o que foi recusado.

Na aba **Gerador com IA**, **Copiar System Prompt para IA** copia as instruções para colar no Claude, no ChatGPT ou no Gemini (o Verso não envia nada a lugar nenhum). Cole de volta o JSON que a IA devolver e clique em **Validar e Importar**: o modelo entra na lista e fica guardado na pasta (`.verso/bundles/`), então volta na próxima vez e quem abrir a pasta também o tem. Se o JSON não passa, **Copiar pedido de correção para a IA** diz o que está errado.

---

## 🗺️ Mapas dos geradores do Watabou

[Os geradores do Watabou](https://watabou.github.io) fazem masmorras, regiões, cidades e vilas de graça; os mapas que eles fazem são seus para usar (o crédito é apreciado). O Verso os traz para a sua pasta:

1. No **One Page Dungeon**, clique com o botão direito no mapa e use **Export as › PNG…** (ou **Shift+E**; deixe o tamanho de célula que ele oferece, 70) — o mapa sozinho, nunca girado, no esquadro da grade do board — depois **Export as › JSON** (as salas) e **Export as › Markdown** (o texto e a semente). O desenho vem sem título, história nem números das salas: os alfinetes do Verso e a nota os trazem. Para a página inteira, com o título e os quadros das notas, desligue **View › Rotate-to-fit** e use **Export as › SVG** e **Save as PNG**. No **Dwellings** (casas), **Export › as JSON** dá a casa inteira, todos os andares; depois, em cada andar, **Export › as SVG** e **as PNG** dão o desenho daquele andar. Nos geradores de **vila** e de **cidade**, **Export as › JSON** e **› PNG**. No **Perilous Shores**, **Save** dá o JSON da região.
2. No Verso, **Importar mapa do Watabou…** (`⌘⇧P`, ou **Novo** no menu de uma pasta). Escolha os arquivos, ou solte-os no diálogo, que diz o que exportar de cada gerador e lista os escolhidos, cada um com um botão para tirar. Ele diz o que são e o que vai criar **antes de escrever qualquer coisa**; **Importar** grava.
3. Uma masmorra vira uma pasta com a **nota** — o título, a história e as salas numeradas, exatamente como o gerador escreveu (em inglês), com a semente nas propriedades — e um **board** cujo **mapa é o desenho do próprio Watabou**, alinhado exatamente às salas. O **número de cada sala é um alfinete** em cima do próprio número do desenho: um clique abre a nota, passar o mouse mostra o texto. Por baixo do desenho fica o **traçado do Verso** das salas, paredes e portas, escondido: **Mostrar o traçado** (nas ferramentas de mapa, no alto à direita, ou no ⋯ › Board do celular) mostra o traçado em azul para editar, e esconde de novo. É só para a sua janela: quem mais abrir o board continua sem ver o traçado, e o arquivo não muda. A nota fica ao lado do mapa como cartão, e é também a versão em texto do mapa.
4. Uma casa vira uma pasta com a **nota** — a casa numa frase e os cômodos andar por andar, com o tamanho, as portas e para onde levam, as escadas e as janelas — e um **board** com **um quadro por andar**, do porão para cima, todos na mesma grade, então a escada de um andar fica no mesmo lugar no de cima. Cada andar que veio com o seu desenho mostra o **desenho do Watabou** daquele andar, com o traçado do Verso escondido por baixo. Os nomes dos cômodos são os do gerador; dois de mesmo nome num andar viram *Room 1* e *Room 2* na nota, que é a versão em texto da casa.
5. Uma **vila** ou uma **cidade** vira uma pasta com a nota e um board cujo mapa é o desenho do gerador, numa **cena Sem grade** com o nome dela: fixe as suas notas nele, ponha tokens, névoa ou a régua — a escala começa na de sempre (1,5 m a célula), acerte em **Grade…** › *Escala*.

Sem o SVG (numa masmorra) ou o desenho de um andar (numa casa), o board mostra o **desenho do próprio Verso** no lugar — salas, paredes, portas, água, colunas e os números das salas, um desenho comum que você edita com dois cliques dentro dele — e a importação diz o que mais exportar. Só o PNG de *Save as PNG* (a página) não basta: só o SVG dela diz onde o mapa está na página, em que escala e em que giro (o mapa de *Export as › PNG…* dispensa o SVG: o tamanho dele diz tudo). Uma página exportada com *Rotate-to-fit* ligado ainda entra, girada; a importação e a nota avisam, e dizem como exportar de novo no esquadro.
6. Uma região vira **uma nota** com a lista das cidades, dos perigos e dos lugares (a imagem de uma região você põe num board e usa **Fazer uma cena**, **Sem grade**). A nota de uma cidade ou de um perigo só é criada quando você clica no link dela, já com a descrição, o **gerador dentro dela** na semente dela, e **Abrir no gerador**.

**Novo mapa gerado…** cria uma nota com um gerador **dentro dela** e a semente que o Verso sorteou guardada nas propriedades, para refazer o mesmo mapa; o site é perguntado uma vez, como qualquer página numa nota (o gerador precisa de internet). No app do computador, o **Export** do gerador grava o arquivo na sua pasta, ao lado da nota, e um export do Watabou abre a importação com ele.

O quadro do mapa — o da masmorra, ou o de cada andar de uma casa — já vem como uma **cena** com a **grade alinhada** às células do gerador (veja *Cenas e grade* em [[20 - Board e Relações]]); um mapa exportado girado vem como cena sem grade. As paredes também ficam guardadas no board, para quando a mesa tiver visão e névoa. Elas são do mestre: num UniVerso, jogadores e leitores do board não as recebem, e as **portas secretas** de uma masmorra (as linhas tracejadas do desenho e do traçado) são desenhadas só para o mestre — para um jogador, a passagem parece aberta. Nada do código do Watabou vem com o Verso: os geradores rodam no site dele.

---

## 🗺️ Mapas do Dungeondraft e de outros (Universal VTT)

O **Dungeondraft**, o **DungeonFog** e o **Dungeon Alchemist** exportam o mapa no formato **Universal VTT** (`.dd2vtt`, `.df2vtt` ou `.uvtt`): um arquivo só com a imagem do mapa, a grade, as paredes, as portas e as luzes. O Verso o lê, e só lê (nada dele é gravado de volta no formato, e nenhum código desses programas vem com o Verso).

1. No programa de origem, exporte em **Universal VTT**.
2. No Verso, **Importar mapa Universal VTT…** (`⌘⇧P`, ou **Novo** no menu de uma pasta). Escolha o arquivo ou solte-o no diálogo. Ele diz o que o arquivo é (quantos quadrados, quantas paredes e portas) e o que vai criar **antes de escrever qualquer coisa**; **Importar** grava.
   - **Cada quadrado vale**: o arquivo diz quantos pixels tem um quadrado, mas não quanto ele vale no jogo, então o diálogo pergunta — **1,5 m**, **3 m**, **5 ft** ou **Outro** (um número e a unidade que você quiser). Começa no de costume da língua (1,5 m em português). Um mapa do Dungeondraft feito com quadrados de 3 m importa em **3 m**: a grade, a régua e as **luzes** saem nessa escala, e a linha *Cria a pasta…* diz o que foi escolhido. Escolha certo aqui: as luzes ficam guardadas em metros (ou pés), então mudar o valor da célula depois deixa cada luz com menos ou mais quadrados de alcance.
3. O resultado é uma pasta com a **imagem do mapa** como arquivo (nunca dentro do board) e um **board** com uma **cena**: a grade do arquivo sobre a imagem (veja *Cenas e grade* em [[20 - Board e Relações]]), e as paredes e portas no editor **Paredes e portas** — uma porta começa fechada ou aberta como o arquivo diz. As **luzes** do arquivo entram como luzes da cena (veja *Iluminação* em [[20 - Board e Relações]]): cada uma no seu lugar, a penumbra dela é o alcance do arquivo na escala escolhida (6 quadrados de 1,5 m: 9 m; de 3 m: 18 m), a luz forte, metade disso, na cor do arquivo; aparecem quando a cena está na **Penumbra** ou no **Escuro**, e nenhum jogador as recebe. O arquivo original não é copiado para a pasta.
4. **Numa mesa, o mestre tem uma caixa marcada: *Os jogadores ainda não veem esta imagem*.** A pasta nova é escondida da mesa **antes** de a imagem ser gravada, então a imagem não chega ao aparelho de nenhum jogador até você mostrar a pasta em **Acesso** (veja [[25 - A Mesa]]). Se não der para esconder, nada é gravado. Desmarque a caixa só se a imagem já pode ser vista. No board, **Mostrar o mapa** também a libera; e, com a visão ou a névoa ligada, os jogadores recebem as partes que veem, em pedaços, com a figura ainda escondida.
5. O limite é um arquivo de **40 MB**; as paredes não têm limite — todas são importadas, porque uma parede que falta é um buraco por onde o token de um jogador passa. Acima de **10.000** a importação avisa *Este mapa tem N paredes; pode ficar lento no celular*. Se o arquivo disser que a origem do mapa não é 0, 0, confira as paredes no editor.

O formato não tem termos publicados por quem o criou; o Verso o lê a partir da descrição pública que a Arkenforge mantém.

---

## 🙏 Créditos

**Ajustes › Aplicação › Créditos e agradecimentos** lista as pessoas e obras de que o Verso parte (como o Fractal, de Igor Téuri e Walter Licínio), os avisos de licença dos layouts de ficha e o software livre. **Abrir** leva ao site de cada um no navegador.

---

Para ver os dados de qualquer arquivo como caixas, veja [[16 - Dados Estruturados como Diagrama]].

Anterior: [[23 - Fichas]] · Próxima: [[25 - A Mesa]] · [[00 - Bem-vindo ao Verso|Página Inicial]] · [[Tour do Verso.canvas|Tour do Verso]]
