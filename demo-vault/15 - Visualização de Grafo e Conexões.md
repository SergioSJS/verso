---
title: Visualização de Grafo e Conexões
date: 2026-09-25
tags:
  - grafo
  - conexoes
  - zettelkasten
  - visualizacao
status: ativo
---

# Visualização de Grafo e Conexões

O **Grafo de Conhecimento** do Verso mapeia as conexões entre todas as suas notas, revelando aglomerados de ideias, tópicos centrais e pontes conceituais no seu cofre.

---

## 🕸️ Como Abrir o Grafo

- **Grafo do cofre**: todas as notas e todos os boards. Botão **Grafo do cofre** na faixa da esquerda, ou a paleta (`⌘⇧P`).
- **Relações** (`⌘⇧G`): o grafo em volta da nota aberta — a nota, as que ela cita e as que a citam. Também no menu de uma aba e no menu de uma nota na árvore de arquivos.


O grafo abre parado e inteiro no painel, com cada nota no mesmo lugar toda vez. Uma nota é um círculo, um board é um quadrado, e quem tem mais links é maior. Nem todo nome cabe de longe: aparecem os das notas mais ligadas, e os outros vêm conforme você aproxima. As notas sem links ficam em fileiras, embaixo dos grupos.

---

## 🎛️ Os Controles

- **Filtrar**: escreva parte de um nome, ou `tag:` e uma tag, para ver só essas notas; **Tags** escolhe uma tag da lista.
- **Profundidade** (em **Relações**): 1, 2 ou 3 passos a partir da nota.
- **Mostrar boards**, **Mostrar notas sem links**, **Nomes** e **Cor por pasta** ligam e desligam o que se vê.
- A **legenda** diz a cor de cada pasta: clique numa pasta para manter só as notas dela acesas, e de novo para soltar.
- **Só arquivos existentes** vem ligado. Desligue para ver também as notas que você já citou com `[[ ]]` mas ainda não criou: cada uma é um círculo vazio, de contorno tracejado e nome em itálico, ligado às notas que a citam. Dê um duplo clique nela, ou chegue pelas setas e aperte Enter, para criar a nota e abri-la — o Verso pergunta antes (**Criar a nota "Goblin Rei"?**).
- **Repulsão**, **Distância** e **Tamanho** ajustam o desenho.
- O botão **Ajustes do grafo**, no alto, guarda e mostra os controles; num painel estreito ou no celular eles começam guardados.
- **Afastar**, **Aproximar** e **Ver tudo**; o botão **Mostrar tudo** (no alto do grafo, só aparece quando uma nota, um filtro ou uma tag restringe a vista) limpa tudo e volta para o grafo inteiro; o **×** no campo de filtro, ou Esc dentro dele, limpa só o filtro.

---

## 🧭 Gestos de Navegação Suaves

A navegação no grafo foi projetada para se comportar com a fluidez esperada de aplicativos modernos:

- **Zoom com a Roda do Mouse**: Gire o scroll para aproximar ou afastar a visualização suavemente.
- **Pinça no Trackpad (Pinch-to-zoom)**: Aproxime ou afaste dois dedos no trackpad para zoom contínuo e preciso.
- **Navegação / Pan com Dois Dedos**: Deslize com dois dedos no trackpad para mover a área de visualização em qualquer direção.
- **Clique e duplo clique**: um clique em um nó **centra** o grafo nele (o mesmo que **Relações** daquela nota); um duplo clique — ou um duplo toque, no celular — **abre** a nota. Pelo teclado, clique no grafo (ou chegue nele com Tab) e use as **setas** para percorrer as notas — a nota atual ganha um anel e é anunciada —, Enter abre e ⇧Enter centra.
- **Arrastar uma nota**: só as notas ligadas a ela vão junto; o resto do grafo fica onde está.
- **Passar o ponteiro sobre uma nota**: ela e as vizinhas acendem, com os nomes; parado um instante, o ponteiro mostra a prévia dela.

---

## Estrutura de Conexões Deste Cofre

Neste cofre modelo, as notas formam nós conectados pelas relações:
- [[00 - Bem-vindo ao Verso]] funciona como o nó central de entrada.
- Os guias técnicos conectam-se mutuamente e apontam para os [[14 - Visualização de Bases e Dados|exemplos de Bases]].
- As notas de projetos ([[projetos/Projeto Alpha]], [[projetos/Projeto Beta]]) formam um cluster interligado pelas tags compartilhadas e referências cruzadas.

Anterior: [[14 - Visualização de Bases e Dados]] · Próxima: [[16 - Dados Estruturados como Diagrama]] · [[00 - Bem-vindo ao Verso|Página Inicial]] · [[Tour do Verso.canvas|Tour do Verso]]
