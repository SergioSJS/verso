---
title: Rodando uma Mesa
date: 2026-10-22
tags:
  - rpg
  - servidor
status: ativo
---

# Rodando uma Mesa

Uma **mesa** é uma pasta de campanha num UniVerso (o Verso num servidor seu, [[31 - Verso num Servidor]]): você, a mestra, convida as jogadoras só para ela, e cada nota fica **oculta** até você liberar. Nada disso é escrito nas notas: o que está liberado, o que tem nome secreto e quem pode editar fica no banco do servidor, então um arquivo sincronizado, ou aberto no Obsidian, é uma nota comum.

Só a dona da pasta faz isto, numa pasta de um servidor ou numa pasta deste computador **sincronizada** com ele ([[31 - Verso num Servidor]]): a mestra pode conduzir a sessão do app de desktop, com a pasta local, enquanto as jogadoras usam o navegador ou o app de desktop delas na pasta do servidor. Sem conexão (ou com a sincronização pausada) a mesa fica indisponível e o painel **Mesa** diz isso; ela volta sozinha quando a conexão volta. Numa pasta só deste computador não há mesa, e nada disto aparece — a não ser que o próprio Verso dela vire servidor e você se sente à mesa ([[30 - Mesa pela Internet]]): aí é a mesma mesa, com a mesma janela **Mesa** e os mesmos convites.

---

## Fazer da pasta uma mesa

1. Com a pasta aberta, o painel **Mesa** tem o botão **Tornar esta pasta uma mesa** (só para a dona de uma pasta de servidor que ainda não é mesa); depois dele, **Abrir a janela da Mesa**. Pode haver quantas mesas quiser na mesma pasta aberta, uma por subpasta, **e cada mesa tem a sua própria conversa** (o painel **Mesa** acompanha a nota aberta e diz *Mesa: nome*, veja [[25 - A Mesa]]): cada pasta que é mesa ganha um selo **Mesa** na lista, e para a dona ele abre a janela *daquela* mesa; as jogadoras veem o selo **Mesa · jogador**, que mostra o que podem fazer ali (ler as notas liberadas e editar as que foram entregues a elas naquela mesa, em links) e não tem ajustes. O botão ao lado do nome da pasta acompanha a nota aberta: **Mesa: nome** da mesa que a contém, ou **Mesas (N)** com a lista quando a nota está fora de todas. Também dá pelo botão direito numa pasta › **Tornar esta pasta uma mesa**, ou, para a pasta toda, no fundo da lista › **Tornar a pasta toda uma mesa**. Numa pasta só deste computador o painel diz por que não há mesa.
2. A janela **Mesa** abre. Toda nota da pasta, as que já estavam e as que você fizer depois, começa **oculta**, com um cadeado na lista.
3. Para voltar atrás: **Desfazer mesa** na mesma janela, ou no menu da pasta. Os arquivos nunca mudaram.

Uma mestra pode ter várias mesas, uma pasta cada.

---

## Convidar as jogadoras

Na janela **Mesa**, **Convidar jogadores › Gerar link** faz um link de uso único, válido por 7 dias, que dá **leitura** desta mesa e só dela: quem aceita vê a pasta da mesa e nada acima nem ao lado. **Copiar o link** e mande.

Num UniVerso, convida alguém que ainda não tem conta quem administra o servidor, e também a mestra a quem o admin deu a permissão **cria pastas**, nas mesas das pastas dela: o convite dela entra sempre como **leitura**, ela tem até **20 convites esperando** de uma vez, e a conta que nasce do convite não cria pastas. Se o admin tirar dela o **cria pastas**, os convites que ainda esperam acabam; quem já aceitou fica. Quem já tem conta entra pelo **Compartilhar…** da pasta ([[07 - Arquivos e Pastas]]). E quem já tem conta neste servidor, de outra mesa, **aceita o link com a conta que tem**: na página do convite, se já está dentro, o botão é **Entrar na mesa como** seu nome (**Não sou eu** sai da conta); se não, a página abre no formulário de quem é novo, com o link **Já tenho conta: entrar com ela** embaixo, que pede o e-mail e a senha ali mesmo (um navegador já usado com uma conta começa por ele). Não se cria outra conta, e um convite feito para um e-mail só serve àquela conta.

**Mesa aberta** é uma **chave** no topo da janela, com um selo **Aberta** ou **Fechada**, e vale na hora: não há botão de salvar. Desligada, as jogadoras não conseguem abrir a pasta e quem está dentro sai; e você sempre entra. **O que a jogadora vê:** no lugar da pasta, "A mesa está fechada pelo mestre. Você entra quando ela abrir.", com **Tentar agora**; o app tenta de novo sozinho, de vez em quando, e ela entra assim que você ligar a chave. Para você, o botão da Mesa ao lado do nome da pasta diz **Mesa (fechada)** enquanto estiver desligada, para você não esquecer ninguém do lado de fora.

Uma mesa que você **levou para o outro servidor** (o computador ou o UniVerso, veja [[30 - Mesa pela Internet]]) fica fechada aqui de vez: a jogadora que a abre lê *A mesa mudou de servidor. O mestre levou esta mesa para outro servidor. Peça a ele um convite novo.*, sem tentar de novo, e a chave não reabre. **Desfazer** essa mesa antiga tira dela os jogadores que ela tinha.

A janela é feita de cartões: **Convidar jogadores** (o link num campo, com **Copiar** e o dia em que vence), **Jogadores** (uma tabela, veja [[#Quem pode o quê: a tabela de jogadoras]]), **Notas** (quantas liberadas e quantas ocultas, com **Liberar tudo** e **Ocultar tudo**, que valem para a mesa toda) e, recolhidos, os limites em **Avançado**. **Desfazer mesa** fica no pé, em vermelho e discreto, e pergunta antes.

**Na página da pasta** (a que abre ao clicar no nome da pasta) a mesa vira uma linha fina logo abaixo do título: **MESA ● Aberta · 2 jogadores · 3 online**, com **Acesso…** (o diálogo de acesso da pasta), **Convidar**, **Abrir a Mesa** e a engrenagem de **Configurações da mesa**, que abre a janela inteira, onde fica a chave **Mesa aberta**. Embaixo, a conta: quantas notas as jogadoras veem e quantas são só suas. Numa pasta que ainda não é mesa, a linha é só o botão **Tornar esta pasta uma mesa**. A jogadora vê uma linha só, **MESA ● Aberta · 3 online**, e o botão **Entrar na Mesa**.

---

## Liberar aos poucos

- Botão direito numa nota, num board, num arquivo ou numa pasta › **Acesso…**. Abre uma lista: a linha **Toda a mesa** e uma linha por jogadora, cada uma com uma escolha, **Não vê**, **Vê** ou **Edita**. Oculto é o padrão da mesa: quem está em **Não vê** não sabe que a nota existe. Numa nota, cada escolha vale na hora e o rodapé diz **Salvo ✓** com **Desfazer**; a linha **Toda a mesa** vale para quem entrar depois, e embaixo do nome de cada jogadora está de onde vem o acesso dela: **segue a mesa**, **segue a pasta** ou **acesso próprio**.
- O mesmo diálogo abre pelo ícone de pessoas no título de qualquer arquivo, e numa seleção de vários arquivos (**Acesso de N arquivos…**). Na janela **Mesa**, o número **Vê** ou **Edita** de cada jogadora abre a lista dela, com o mesmo controle em cada arquivo.
- **Uma pasta** vale para tudo o que está dentro dela, arquivos e subpastas. O diálogo da pasta tem **Cancelar** e **Aplicar** no rodapé, e diz **Altera N arquivos** antes de você aplicar. Para liberar ou ocultar a mesa toda, escolha **Toda a mesa** em **Vê** ou **Não vê** no diálogo da pasta raiz e aplique.
- **Exceção:** depois de aplicar a pasta, um único arquivo pode ter acesso próprio, diferente do da pasta. O diálogo da pasta mostra uma linha, **N arquivos com acesso próprio · Ver**, que abre a lista deles com busca; **↺ Seguir** devolve um arquivo ao acesso da pasta, e **Seguir a pasta em todos** devolve todos (pergunta antes). Se você muda a pasta e há exceções, o diálogo pergunta: **Manter** (o padrão) ou **Seguir a pasta em todos**. Um arquivo que entra na pasta vindo de outro lugar mantém o acesso que tinha, e aparece nas exceções. A **cópia** de uma nota oculta também nasce oculta, e assim o template feito dela e uma versão antiga trazida do **Histórico de versões**. Na dúvida, o Verso esconde: enquanto a mesa esconde alguma coisa, uma **nota nova que vem de uma pasta sincronizada** espera com o cadeado até você mostrar, e assim também um board novo, uma pasta nova, uma nota que você traz de outro lugar para a mesa e uma que você renomeia e edita antes da sincronização. Uma nota só editada, ou só renomeada, continua como estava, e o que você cria numa janela no servidor segue a pasta. Imagens, sons e PDFs também seguem a pasta, a não ser que algo oculto tenha sido mudado naquela mesma sincronização. Uma nota nova com o nome de uma oculta que está na Lixeira também espera. Um aparelho com o Verso mais antigo que o do servidor não diz de onde veio um arquivo novo, então as imagens dele também esperam com o cadeado: atualize-o. E uma nota oculta **não sai da mesa** para um lugar que outros leem: o Verso recusa e diz por quê. Mostre antes, ou deixe na mesa. Num computador que sincroniza, o arquivo fica só nele, com o motivo em **Ajustes › Sincronizar**; na dúvida, um arquivo novo fora da mesa espera do mesmo jeito. Ponha-o na pasta da mesa e ele vai, com o cadeado.
- Na árvore, uma marca pequena ao lado de cada arquivo mostra o estado dele para você: o cadeado para o que está oculto da mesa, o lápis para o que alguma jogadora edita.

Assim o **diário** de uma jogadora, uma **pista que só um personagem recebeu** ou a **ficha** de cada jogadora são só uma nota com **Vê** ou **Edita** para ela: não há recurso à parte. Dar **Edita** a uma jogadora que ainda não via a nota a **inclui** entre quem a vê, e a linha de status diz isso.

Uma nota oculta não existe para a jogadora: não está em lista nenhuma, e pedir por ela responde como pedir por uma que nunca houve. As imagens e arquivos só aparecem se uma nota **liberada** os mostra. Os blocos `> [!secret]` ([[22 - Dados e Tabelas Sorteadas]]) continuam escondendo um pedaço de uma nota liberada.

---

## Quem vê esta nota

Dentro da nota, ao lado da estrela, há um ícone de **usuários com um número**: quantas jogadoras veem esta nota. Passe o mouse (ou toque, ou dê foco com Tab e aperte Enter) para abrir a lista: para você, **cada jogadora da mesa**, com **Vê**, **Edita** ou **Não vê** (o ícone e a palavra, não só a cor) e um atalho **Alterar o acesso…** que abre o mesmo diálogo da nota; para a jogadora, só **quem vê a nota** ("Você, Bruno e o mestre" ou "A mesa toda"), nunca os seus controles. **Esc** fecha e o foco volta ao botão; no celular a lista abre como uma folha de baixo, com um botão para fechar. O ícone só aparece em notas de uma mesa que já tem jogadoras.

---

## Um link para uma nota que ainda não apareceu

Numa nota liberada, `[[Barão]]` para uma nota oculta chega à jogadora como **Barão 🔒**: o texto, sem link, para ela saber que há algo. Com apelido, `[[A traição do barão|um rumor]]` vira **um rumor 🔒**. Um incorporado `![[Cripta]]` vira "🔒 (ainda não revelado)". Nunca vai o caminho, o título de uma seção nem um `^id`.

Quando o nome já é um spoiler: botão direito na nota oculta › **Nome secreto**, e todo link para ela vira ▒▒▒▒, com o mesmo tamanho sempre. Um cartão de **board** para uma nota oculta também chega como um cartão trancado. Ao liberar a nota, os links funcionam para todo mundo. No board, o alfinete de uma nota não liberada é um cadeado com *ainda não revelado*.

---

## Quem edita

Por padrão as jogadoras só leem o que está em **Vê** para elas. Em **Acesso…** da nota, a linha da jogadora em **Edita** a torna quem a edita (a ficha dela, ou uma nota da mesa toda se a linha **Toda a mesa** for **Edita**). Quem edita a nota a vê, e a lê **inteira**, com os blocos secretos e os links como você os escreveu: se há segredo nela, não a dê para ninguém.

Quem edita pode **arrastar qualquer rolagem ou mensagem** do chat da [[25 - A Mesa|Mesa]] para dentro da nota, e o mesmo num board, onde o cartão entra como texto. Um jogador que edita um board edita **ao vivo**, e vê só o que lhe é permitido: os cartões de arquivos que ele não vê aparecem trancados. Quem só **vê** um board também o acompanha **ao vivo**: os cartões que você move e os desenhos que você faz aparecem na hora para ele, e a janela dele diz **só lendo** — ele não muda nada, e não recebe nada do que não vê (nem os blocos secretos de um cartão de texto, nem uma mudança num pin secreto). Por isso, o que você vai esconder, esconda antes de pôr no board.

Quem edita uma **pasta** da mesa edita tudo o que ela vê ali dentro e **renomeia** o que há nela; **criar** notas e boards depende dos direitos abaixo. Quem edita um arquivo também coloca imagens nele. Ninguém além de você apaga ou move; o servidor confere isso em cada porta (a janela, a sala de edição, o aparelho sincronizado).

---

## Quem pode o quê: a tabela de jogadoras

O cartão **Jogadores** é uma **tabela**, uma linha por jogadora, com colunas para o que cada uma pode fazer:

| Coluna | O que mostra |
|---|---|
| **Jogador** | o avatar, o nome e um ponto verde enquanto ela está na mesa |
| **Vê** | quantas notas estão liberadas para ela; clique no número para abrir a lista, com cada nota como link |
| **Edita** | quantas notas ela pode editar (as que você marcou com **Edita** em **Acesso…**); clique para ver quais |
| **Direitos** | quantos dos quatro direitos você deu a ela; clique no número para abrir as **quatro chaves** |

Por padrão a jogadora só lê e escreve texto no chat: os quatro direitos começam **desligados** e é você quem liga, uma jogadora de cada vez, ou pelas caixas de **Todos os jogadores**, logo abaixo da tabela, uma por direito, que ficam "mistas" quando as jogadoras diferem:

| Direito | O que ela passa a poder |
|---|---|
| **Imagens** | enviar uma imagem para o chat da [[25 - A Mesa|Mesa]] |
| **Arquivos** | enviar PDF, áudio e outros arquivos que não são imagem, para o chat e para dentro de um arquivo que ela edita |
| **Cria notas** | criar notas, bases e pastas dentro de uma pasta que ela edita |
| **Cria boards** | criar boards e desenhos dentro de uma pasta que ela edita |

**Editar** um arquivo já cobre o resto, sem direito nenhum: a jogadora coloca uma **imagem nova** nele (o servidor grava o arquivo, com as conferências de sempre) e o **renomeia** dentro da pasta. Ela nunca apaga, e mover um arquivo para outra pasta continua sendo só seu; o arquivo movido leva o acesso que tinha. Editar uma **pasta** sem **Cria notas** nem **Cria boards** é editar e renomear o que há nela, não acrescentar; quando a jogadora tenta, a janela diz qual direito falta ("O mestre não te deu o direito de criar boards.").

Cada chave salva na hora e diz **Salvo** ao lado; o leitor de tela lê "Ana pode criar notas". Ligada ou desligada, a janela da jogadora fica sabendo **na hora**: o botão de anexar, o colar e o soltar aparecem ou somem, sem recarregar. Quem grava o arquivo é o servidor, com as conferências de sempre (o tipo do arquivo pelos bytes, nunca SVG, página ou script, o limite de tamanho da mesa, a cota da pasta); tanto faz a jogadora ter entrado por um compartilhamento ou ser membro da pasta. Uma imagem nova posta numa nota ou num board que ela edita vai para uma pasta `assets` ao lado do arquivo (criada se faltar; `assets 2`, `assets 3`… se o nome estiver ocupado por algo que ela não vê), e quem vê o board ou a nota vê a imagem, e só essas pessoas. O chat continua guardando as imagens na pasta de anexos da mesa. Você, dona da pasta, sempre pode tudo. No celular cada jogadora é uma linha enxuta, e os direitos abrem embaixo dela, sem rolar para o lado. Tudo pelo teclado: Tab, Espaço na chave, Enter no número.

**Co-mestre.** Abaixo das quatro chaves de cada jogadora há uma quinta, que não é um direito, e sim um **papel**: **Co-mestre**. Ligada, a pessoa passa a ver **tudo o que você vê naquela mesa** (notas ocultas, trechos secretos, paredes, portas, a iniciativa inteira, os elementos escondidos do board) e a **conduzir o jogo** com você: edita dentro das cenas, move qualquer ficha, abre e fecha portas, mexe na iniciativa e leva todo mundo para um lugar do mapa. Ela **não** muda quem joga nem o acesso, **não** pausa a cena, **não** envia os mapas da névoa, **não** apaga a mesa nem a pasta, não move nem apaga notas, não vê as rolagens secretas e não abre nem fecha sessões. Ser **editora da pasta** não faz ninguém co-mestre: quem edita a pasta continua jogadora na mesa, e só você marca o papel, uma mesa de cada vez. A jogadora vê o papel dela: **Co-mestre** ao lado do nome na lista e uma linha no Painel da mesa. Se você desmarcar, a janela dela **volta a ser a de uma jogadora na hora**, mesmo com um board aberto. Uma mesa **fechada** fecha a porta para ela também: só você a reabre.

---

## Jogar: o painel da mesa

Ao abrir a página da pasta que é uma mesa (o botão no fim da linha da pasta, ou clicando no nome dela), logo abaixo da linha **MESA** fica o **Painel da mesa**, a página inicial da campanha:

- **A sessão.** *Nenhuma sessão ainda.*, ou *Sessão 3 em andamento · desde 15/11 20:00*, ou *Última sessão: Sessão 3 · 15/11 23:10*, com **Abrir a nota**. Para você, **Abrir sessão** cria a nota `Sessões/Sessão N — data` dentro da pasta da mesa (a partir do modelo de sessão do pacote de campanha, quando a pasta tem um, [[24 - Oráculos e Criação de Mundos]]) e marca o registro da [[25 - A Mesa|Mesa]]: *Sessão 3 começou*. **Encerrar sessão** junta as rolagens e mensagens daquela sessão num **Resumo** que você edita antes de **Escrever na nota**; **Agora não** deixa a nota como está.
- **Próxima sessão.** Uma linha livre que você escreve e **Guarda** (*próxima: sábado, 20h*, ou o que quiser): as jogadoras a leem aqui. Vazia, não aparece. Não é data nem lembrete.
- **A mesa.** **Abrir a Mesa**, os **dados rápidos** (d4 a d20, rolados na mesa) e as últimas cinco linhas do registro.
- **Novidades**: as notas liberadas para quem olha, as mais novas primeiro. **Fichas**: cada nota que só uma jogadora edita é a ficha dela. **Do grupo**: o que a mesa toda edita.
- **Só você vê:** **Ocultas**, as notas que ninguém vê ainda, cada uma com **Liberar**, e **Liberar tudo**; o olho de **Mostrar à mesa** em cada nota; e **Ver como jogador**.

Cada jogadora vê o painel dela: o servidor monta cada lista para quem olha, e uma nota que ela não vê não aparece em linha nenhuma — nem na sessão, nem nas Novidades, nem nas Fichas.

**Mostrar à mesa.** No painel, ou com o botão direito numa nota, imagem ou board da mesa › **Mostrar à mesa**: um cartão aparece sobre a janela de cada jogadora que vê aquele arquivo, com **Abrir** e **Fechar** (Esc também fecha); no celular ele sobe do pé da tela. Se a nota estiver oculta, o Verso pergunta antes e, com **Liberar e mostrar**, a libera para a mesa toda e então mostra. A barra de status diz a quantas jogadoras foi.

**Avisos de novidade.** Quando você libera notas, cada jogadora que ganhou alguma recebe **um aviso** (liberações feitas em até 20 segundos se juntam num só): *Novo: Diário do farol foi revelado*, com **Abrir**, ou *5 notas reveladas* para um **Liberar tudo**, com **Ver no painel**. É o tipo **Revelações** em Ajustes › Notificações. Quem não ganhou nada não recebe nada, nem um número.

**Ver como jogador.** No painel, **Ver como jogador** › o nome de uma jogadora abre outra janela com a mesa **exatamente como ela vê**: as notas dela, os links com cadeado, o board sem os alfinetes secretos, o painel dela. Quem monta é o servidor, pelos olhos dela; a janela é **só para olhar** (não escreve, não rola, não entra na mesa por ela) e vale por uma hora. Uma faixa no alto diz *Vendo como Ana: só para olhar*. O board nessa janela é o dela, ao vivo, com a visão, o que ela explorou e as portas, e abre no token dela; tentar agir responde *Esta janela é só para olhar*.

**Revelar um alfinete secreto.** Num board da mesa, selecione um alfinete marcado **Oculto dos leitores** ([[20 - Board e Relações]]) › **Revelar…**: **À mesa toda** tira a marca de secreto (fica no arquivo do board, e aparece no Obsidian); **A jogadores escolhidos** marca uma jogadora de cada vez, e só elas veem o alfinete sobre o board — isso fica no servidor, e o arquivo não muda. Uma jogadora vê a nota do alfinete só se a nota também foi liberada para ela.

**Iniciativa.** No painel da **Mesa**, a seção **Iniciativa** é uma lista de personagens **na ordem que você decide**, cada uma com um check de **já agiu** (a jogadora vê só uma marca). Não tem rodada, vez, atraso nem rolagem: você rola com os dados da mesa, como sempre. Você acrescenta um token pelo botão **Pôr na iniciativa** da lista de tokens do board ([[20 - Board e Relações]]), ou digita o nome de uma nota; ordena com as setas de cada linha (ou **Alt** com as setas do teclado: o leitor de tela diz a posição) e **Limpar os checks** recomeça a lista. Marcar um check não escreve nada no registro. Cada entrada nasce **escondida**, a não ser que seja a ficha de uma jogadora; o olho mostra ou esconde para elas. A jogadora vê **só as entradas mostradas, na ordem**, pelo **rosto público** do token (nunca pelo nome da nota que ela não vê), sem posições nem quantas há escondidas; um token vem com o número dele no board, o mesmo que você vê (*Goblin 3*, mesmo com o *Goblin 2* escondido); o check de uma entrada escondida ela não vê. Uma entrada mostrada de uma nota escondida e sem rosto público continua escondida. A lista fica no servidor, uma por mesa; uma pasta só deste computador não tem mesa, então não tem iniciativa. Esconder um token pelo olho, ou a cena dele, também tira a entrada dele da lista das jogadoras (a de um token delas continua para a dona).

**Trazer todos aqui.** Numa mesa num UniVerso, o botão **Trazer todos aqui** (na linha de cima do board, no chip da cena ou no pé do trilho; no celular, na barra) leva a **visão de todos** que veem o board para o lugar que você está olhando — ou para o **cartão selecionado**, com uma margem. É para dar foco ou mostrar algo. Cada jogador recebe só um **retângulo** do board, nunca o nome ou a identidade de um item: o que está escondido dele continua escondido no lugar para onde vai. Cada jogador vê antes *O mestre está trazendo todos para cá*, com **Não** e os segundos: **Não** em 5 segundos o deixa onde está, e sem resposta a câmera **desliza** até lá (com **movimento reduzido** ligado, **pula**), no lugar que você chamou; **Voltar para onde eu estava** devolve a câmera; o aviso sai sozinho depois de vinte segundos à vista (**×** dispensa antes). Ninguém fica preso: cada um continua movendo a própria visão depois, e um arrasto em andamento espera o dedo ser solto. Só o mestre pode; um jogador não tem o botão. Um cartão escondido nunca é o lugar: o botão usa o que você está vendo.

**Uma janela para a tela dos jogadores.** Numa mesa num UniVerso, o botão **Janela do jogador** (na linha de cima do board, ao lado de *Trazer todos aqui*) pergunta **qual jogador** e abre, em **outra janela ou aba do navegador**, a cena que você está olhando **como esse jogador a vê** — para uma TV ou uma segunda tela que a mesa olha. Ela mostra **o próprio board** como esse jogador o recebe, só para ver, em Tokens e sem trilho (só mover a vista e dar zoom); **não tem caminho de volta**, nem edição, nem dados, e não senta à mesa como esse jogador. **Tela cheia** é um botão (ou **F**). O que ela mostra é **o que o servidor entrega a esse jogador**, não o seu board filtrado pela página: um cartão escondido, o nome de uma nota ou um token sem rosto público não está em lugar nenhum dela, nem no código-fonte. Ela **acompanha o Trazer todos aqui**, sem perguntar nada: você olha um lugar, traz, e a tela vai para lá (com *movimento reduzido* ela pula). Enquanto nenhuma cena é entregue a esse jogador, ela diz *Esperando o mestre mostrar uma cena…*. A janela dura uma hora, como o *Ver como jogador*. É para uma mesa num servidor: uma pasta só deste computador não tem jogadores para escolher, então não tem o botão.

**Mover o seu token.** Uma jogadora move **os próprios tokens**: os tokens de uma nota que ela **edita** (a ficha dela), dentro de uma cena — mesmo num board que ela só *vê*. Ao abrir a pasta da mesa sem nenhuma aba, ela chega **no board em que a mesa está jogando, em Tokens**, com a câmera no token dela (ver [[20 - Board e Relações#O trilho de modos]]): ali **arrastar** o token o move (e **Meu token**, no trilho dela, traz a câmera até ele), e as **setas** ou **W A S D** movem o token selecionado **uma casa** por toque; num mapa hexagonal **duas teclas juntas** vão às casas inclinadas — **W+D** ao nordeste, **S+D** ao sudeste, **W+A** e **S+A** aos lados de lá, e as setas do mesmo jeito (**↑+→**), na grade de topo plano e na de topo pontudo; **Esc** solta o token. **Arrastar** solta o token na grade onde você largar. As mesmas teclas valem enquanto nenhum campo de texto está sendo digitado; o resto do board é do mestre. Só o **lugar** do token muda — nunca o tamanho, a nota ou o rosto — e só **dentro da cena dele**: ir para outra cena é coisa do mestre. Cada movimento vai ao servidor, que o confere contra **todas as paredes**, vistas ou não, e as **portas fechadas** (uma porta aberta deixa passar): um movimento que cruzaria uma é **recusado inteiro** com uma palavra, *Bloqueado*, e o token fica onde estava — nunca se diz onde está a parede. Vários toques vão **um de cada vez**, e o primeiro recusado descarta o resto. Os outros tokens nunca bloqueiam o seu. Arrastar um token que não é seu move o mapa e diz *Esse token não é seu.*; quem só vê o board, ao apagar um traço que não é dela, lê *Esse traço não é seu.* Um arrasto não aparece para os outros até você soltar. O mestre e um co-mestre movem qualquer token. Quem edita uma nota move os tokens dela: o diálogo **Acesso** de uma nota diz isso. Segurar uma seta anda casa após casa até a parede ou até soltar, e a vista acompanha. Numa tela de toque, um toque no mapa pergunta **Mover 9 m?** e anda até lá quando você diz **Sim**.

**Pausar a cena.** Numa mesa num servidor, o **Pausar a cena** do mestre (um interruptor na linha de cima do board, para a cena que você está olhando, e também no menu do chip da cena) para **todo movimento e toda mudança dos jogadores dentro da cena** até **Continuar a cena** (o aviso de cena pausada aparece só para quem tem um token nela): o servidor os recusa com uma resposta só, *O mestre pausou a cena*. Você continua movendo tudo. Todos que veem o board são avisados em palavras no alto do board, sob as ferramentas dele — *Cena pausada pelo mestre* — e um leitor de tela ouve em voz baixa. **Dados, chat, ler notas, editar a própria ficha** e um clique na barra de um token não pausam. A pausa fica no servidor, com as portas e a iniciativa, nunca no arquivo do board. Um co-mestre não pausa. **Sozinho numa pasta deste computador** (sem mesa) você também pausa: a cena mostra *Cena pausada*, um teleporte para ela não leva o token, e as outras janelas deste app na pasta (uma numa TV) mostram a pausa; ela fica neste app, nunca no arquivo do board.

**Anotações no mapa.** Dentro de uma cena toda jogadora da mesa pode **anotar** — a que **edita** o board e a que só o **vê**: desenhar (um traço livre, um retângulo, uma elipse, um losango, uma seta, uma linha), escrever um **texto**, ou soltar o **cartão de uma nota** da lista de arquivos — para lembrar da porta com armadilha ou apontar o canto onde os bandidos se esconderam. As anotações dos jogadores são **livres entre os jogadores que editam o board**: qualquer uma delas move, muda ou apaga qualquer anotação, até a que uma amiga pôs e esqueceu; quem só **vê** o board muda ou apaga só o que ela mesma pôs (o servidor recusa o resto com *Você só vê este board: muda ou apaga só o que você pôs*). O servidor anota **quem pôs cada uma**, pela sua sessão (nunca pela sua janela), para separar as anotações dos jogadores das coisas do mestre; não diz a nenhum jogador de quem é o quê — só quem só vê o board fica sabendo quais são **as dela**, para a borracha dela apagá-las também depois de recarregar a página. O mapa, as paredes, os tokens (além de mover o seu) e os desenhos e cartões do próprio mestre continuam dele: uma mudança num deles é recusada com *Dentro da cena os jogadores mudam só o que os jogadores puseram*. Se você só *vê* o board, ele deixa você desenhar enquanto uma cena deixa os jogadores anotarem, e só ali: o que você desenha fora de toda cena assim sai do seu board na hora (*Você só vê este board…*); um cartão de texto com palavras que você não vê se move, mas as palavras ficam. Todos que veem a cena veem as anotações, mas o **cartão de uma nota** aparece para cada pessoa só se ela pode ler aquela nota — **título incluído**; os outros veem o cartão com cadeado de toda nota oculta. Uma seta que termina num desenho do mestre muda esse desenho também, e é recusada: segure **Ctrl** (**⌘** no Mac) enquanto a desenha para ela não grudar. Anotar é recusado enquanto a cena está **pausada**. O diálogo da cena do mestre (**Grade** › **Mais da cena…**) tem **Jogadores podem anotar aqui** — ligado de saída; desligado, só ele muda algo na cena — e **Limpar as anotações dos jogadores**, que diz quantas são, pergunta antes e apaga só as dos jogadores.

---

## Limites da mesa

Em **Avançado: limites da mesa** (recolhido; cada campo salva ao sair dele ou com Enter e diz **Salvo** ao lado): quantas entradas o registro da [[25 - A Mesa|Mesa]] guarda (de 1.000 a 200.000; 20.000 de início) e o tamanho de um arquivo nela — imagem, PDF ou áudio (de 1 a 30 MB; 10 de início). Passando do limite do registro, saem as mais antigas que não estão fixadas. Cada mesa tem o seu registro e os seus limites: o ajuste de uma não muda a outra.

---

Anterior: [[25 - A Mesa]] · Próxima: [[27 - Som e Música na Mesa]] · [[00 - Bem-vindo ao Verso|Página Inicial]] · [[Tour do Verso.canvas|Tour do Verso]]
