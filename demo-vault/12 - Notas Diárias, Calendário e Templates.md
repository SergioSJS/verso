---
title: Notas Diárias, Calendário e Templates
date: 2026-10-14
tags:
  - diario
  - calendario
  - templates
  - produtividade
status: ativo
---

# Notas Diárias, Calendário e Templates

Uma nota por dia — e por semana, por mês, por trimestre e por ano —, um calendário com tudo o que tem data, e templates que preenchem as notas novas.

---

## 📅 A Nota de Hoje

- **`⌘⇧D`**, o botão **Nota de hoje** na faixa da esquerda, ou **Nota de hoje** na paleta (`⌘⇧P`).
- A nota se chama `AAAA-MM-DD.md` e fica na pasta **Diário** — o padrão de **Ajustes › Notas periódicas**.
- Se a nota do dia ainda não existe, o Verso a cria a partir do template com o mesmo nome da pasta, ou do chamado **Diário** — aqui, [[Templates/Diário|Templates/Diário]] — e põe o cursor no fim. Outro template se escolhe em **Ajustes › Notas periódicas**.

Notas deste cofre: [[Diário/2026-09-24|24 de setembro]] e [[Diário/2026-09-25|25 de setembro]].

---

## 📆 A Semana, o Mês, o Trimestre e o Ano

Além do dia, cada período tem a sua nota, na mesma pasta **Diário**:

| Período | Comando na paleta (`⌘⇧P`) | Nome da nota em 14/10/2026 |
|---|---|---|
| Semana | **Nota desta semana** | `2026-W42.md` |
| Mês | **Nota deste mês** | `2026-10.md` |
| Trimestre | **Nota deste trimestre** | `2026-Q4.md` |
| Ano | **Nota deste ano** | `2026.md` |

- A semana e o mês já vêm ligados; o trimestre e o ano se ligam em **Ajustes › Notas periódicas**.
- A nota da semana nasce do template [[Templates/Semanal|Semanal]]: `{{date}}` vira o primeiro dia da semana, `{{date+6d:DD/MM}}` o último, e `{{sunday:DD/MM}}` … `{{saturday:DD/MM}}` cada dia dela pelo nome. Veja [[Diário/2026-W39|a semana 39]] deste cofre.
- Numa nota periódica, **Nota periódica anterior** e **Próxima nota periódica** (na paleta e no menu da aba) pulam para a vizinha que existe, saltando as semanas sem nota.
- Nenhum desses comandos tem atalho: dê um em **Ajustes › Atalhos**. `⌘⇧D` continua sendo o do dia.
- Os formatos são os do Moment.js, como no Obsidian: `gggg-[W]ww` conta a semana a partir do domingo (o dia em que a semana começa é um ajuste da pasta), `GGGG-[W]WW` é a semana ISO. Uma `/` no formato cria pastas.
- Estes ajustes ficam na própria pasta (`.verso/settings.json`): quem abrir a pasta, em outro computador ou no servidor, encontra as mesmas notas. Se a pasta tem ajustes de notas diárias do Obsidian, os Ajustes oferecem **Usar os ajustes do Obsidian**.

---

## 🗓️ O Calendário

Toda nota com uma **data nas propriedades** aparece no calendário, no dia dela, sem configurar nada. As datas escritas no meio do texto não entram.

Abra de dois jeitos:

- **Numa aba**: o botão **Abrir o calendário** na faixa da esquerda, ou o mesmo nome na paleta (`⌘⇧P`). Em cima se escolhe **Mês**, **Semana** (pelas horas) ou **Agenda** (o que vem pela frente).
- **No painel da direita** (`⌘⌥→`), na aba **Calendário**: o mês pequeno, com a lista do dia embaixo. O botão no alto abre a aba grande.

Volte até **setembro de 2026** com a seta **‹**: os três projetos deste cofre estão nos seus dias.

### Escolher um dia

- Um clique **escolhe** o dia e mostra o que ele tem. A nota do dia só é criada quando você pede: **Criar a nota do dia**, na lista, ou um clique duplo no dia, no painel da direita.
- Arraste sobre vários dias para escolher todos: a lista mostra o que há neles e quantos dias são.
- **A seguir** mostra o que vem depois, com quantos dias faltam.
- **O que aparece** liga e desliga cada propriedade de data (`prazo`, `date`…). As de controle, como `criado` e `modificado`, começam desligadas.

### Criar um evento

1. Clique em **Novo evento**, no **+** de um dia, ou, na **Semana**, arraste sobre as horas.
2. Dê o nome. A hora é opcional: sem ela, o evento é do dia todo.
3. Em **Repete**, escolha toda semana, a cada 2 semanas, todo mês, todo ano… e, se quiser, **Até** quando.

Um evento **é uma nota**: abra e escreva nela o que precisar. O que o calendário lê são as propriedades, que você também pode escrever à mão:

```yaml
date: 2026-12-26T19:30:00
end: 2026-12-26T23:00:00
repeat: weekly
until: 2027-06-30
except:
  - 2027-01-02
```

- `data`, `início` e `fim` também valem, e `repeat` aceita `semanal`, `mensal`, `anual` ou `a cada 2 semanas`.
- `except` são os dias em que ele não acontece.

### Mudar um evento

- **Arraste** para outro dia, ou, na **Semana**, para outra hora: a data muda na nota. **Desfazer** aparece embaixo por alguns segundos.
- Na **Semana**, puxe a borda de baixo para ele terminar mais tarde.
- O **⋯** (ou o botão direito) abre a nota, edita o evento e, num que se repete, **Não acontece em…** tira só aquele dia. Arrastar um que se repete muda todos, e o Verso avisa.

### Fazer conta com datas

No campo **Ir para uma data ou calcular**, escreva e aperte `Enter`:

| Você escreve | O Verso responde |
|---|---|
| `25/12` ou `sexta` | que dia é, e quanto falta |
| `hoje + 45 dias` | a data |
| `10 dias úteis antes de 25/12` | a data, contando de segunda a sexta |
| `10/01 a 25/01` | quantos dias, semanas e dias úteis há entre as duas |

Os feriados **não** são descontados dos dias úteis.

### As notas dos períodos

- Um traço embaixo do número marca os dias que têm nota na pasta **Diário**; no painel da direita, os pontos são os eventos.
- A coluna **Sem.** numera as semanas: um clique abre a nota daquela semana, ou a cria. Volte a setembro de 2026 e veja a semana 39 marcada.
- O nome do mês, no alto, abre a nota do mês; o ano, a do ano (quando ligado).
- **Hoje** volta para o dia de hoje.

### Assinar um calendário do Google, Outlook ou outro

O Verso mostra os eventos de outro calendário junto das suas notas. Ele **só lê**: nada do que você faz aqui muda o calendário de lá.

1. Na coluna do lado do calendário, em **De outros calendários**, clique em **Assinar um calendário…**.
2. Cole o **endereço secreto** dele, que termina em `.ics`. **Onde fica esse endereço?** mostra o caminho no Google, no Outlook e no iCloud.
3. Dê um nome, se quiser outro, e clique em **Assinar**.

Os eventos de fora têm a **cor** do calendário deles e não se arrastam. Um clique num deles mostra a hora, o lugar e o link; **Criar uma nota dele…** faz uma nota com a mesma data, que passa a ser sua. O calendário é lido de novo sozinho enquanto está aberto; o **⋯** dele tem **Ler de novo**, **Mudar o nome…** e **Parar de ler…**.

- O endereço é uma **senha**: quem o tem lê o calendário inteiro. O Verso o guarda no chaveiro deste aparelho, nunca na pasta; por isso, assine de novo em cada aparelho.
- A caixinha ao lado do nome diz se ele aparece **nesta pasta**: o do trabalho pode ficar fora do cofre de RPG.
- Um calendário público de **feriados** se assina do mesmo jeito.
- Funciona no app, no computador e no celular; numa pasta aberta pelo navegador, não.

### Pelo teclado

As setas andam pelos dias, com `Shift` escolhem vários, `Page Up` e `Page Down` mudam o mês e `Enter` cria um evento (no painel da direita, abre a nota do dia). Num evento da lista, `Alt` com as setas o leva para outro dia. No painel, `←` no primeiro dia de uma semana chega ao número dela.

---

## 📋 Templates

Um template é uma nota qualquer da pasta **Templates** (**Ajustes › Arquivos e links › Pasta de templates**). Os deste cofre:

- [[Templates/Diário|Diário]]: o modelo das notas diárias — foco, tarefas, ideias e reflexão.
- [[Templates/Semanal|Semanal]]: o modelo das notas da semana — metas, os sete dias e a revisão.
- [[Templates/Nota de Reunião|Nota de Reunião]]: pauta, participantes, decisões e próximos passos.
- [[Templates/Novo Projeto|Novo Projeto]]: propriedades de projeto, escopo e cronograma.

Ao ser usado, um template troca `{{date}}` pela data de hoje (`AAAA-MM-DD`), `{{time}}` pela hora (`HH:mm`) e `{{title}}` pelo nome da nota; `{{date:DD/MM/YYYY}}` e `{{time:HH[h]mm}}` escrevem a data e a hora no formato do Moment.js, como no Obsidian.

### Começar uma nota nova por um template

Uma nota nova (`⌘N`, ou **Nova nota** na árvore) mostra **Começar com** logo abaixo do título: **Em branco** e cada template da pasta. Clique num — ou chegue com `Tab`, ande com as setas e aperte `Enter` — e o texto do template vira o da nota. **Em branco**, `Esc` ou começar a digitar guardam a lista. Numa pasta cuja nota define `items_template`, a nota nova já nasce daquele template.

### Inserir um template numa nota

1. Numa linha vazia, digite `/` e escolha **Inserir template…** (ou use **Inserir template…** na paleta, ou o botão da faixa da esquerda).
2. Escolha o template: o texto entra onde está o cursor.

### Transformar uma nota em template

Na paleta (`⌘⇧P`), **Salvar esta nota como template** copia a nota aberta para a pasta **Templates**.

---

Anterior: [[11 - Organizando com figurinhas, capas e páginas]] · Próxima: [[13 - Notas Tipadas]] · [[00 - Bem-vindo ao Verso|Página Inicial]] · [[Tour do Verso.canvas|Tour do Verso]]
