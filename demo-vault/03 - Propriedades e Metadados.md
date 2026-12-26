---
title: Propriedades e Metadados
date: 2026-09-25
tags:
  - frontmatter
  - propriedades
  - yaml
  - organizacao
prioridade: alta
estimativa_horas: 12
concluido: false
revisor: "Sérgio"
url_referencia: https://versomd.com
---

# Propriedades e Metadados

O Verso reconhece metadados escritos em formato YAML no início do arquivo (o chamado *frontmatter*) e os apresenta em um **Painel de Propriedades** elegante e editável logo acima do título da nota.

---

## 🗂️ Painel Retrátil de Propriedades

Observe a tabela de propriedades no topo desta nota:

1. **Recolher e expandir**: clique em **Propriedades**, no topo do painel, para recolher ou expandir a lista. O Verso lembra a sua escolha.
2. **Edição no local**: clique num valor para mudar um texto ou um número, marque e desmarque uma caixa, e acrescente ou tire itens de uma lista (como as tags). Uma data é escrita como texto, no formato `AAAA-MM-DD` (numa nota tipada, cujo schema declara a data, o campo é um seletor de data — veja [[13 - Notas Tipadas]]).
3. **Propriedade nova**: o botão **Adicionar propriedade** cria uma linha nova no painel. Numa nota ainda sem propriedades, o painel não ocupa espaço nenhum: **Adicionar propriedade** é o ícone de etiqueta ao lado do título, que aparece com o mouse sobre a nota; em qualquer tela, **Adicionar propriedade** na Paleta de comandos (`⌘⇧P`) ou, no celular, na seção **Esta nota** do **⋯** faz o mesmo.
4. **Persistência limpa**: o que muda no painel é gravado no bloco YAML da nota, sem mexer no resto do texto. Para editar o YAML direto, use o modo **Fonte**.

---

## Tipos de Propriedades Suportados

| Tipo | Exemplo no YAML | Renderização na Interface |
| :--- | :--- | :--- |
| **Texto** | `revisor: "Sérgio"` | Campo de texto editável |
| **Número** | `estimativa_horas: 12` | Campo numérico |
| **Data** | `date: 2026-09-25` | Texto, no formato `AAAA-MM-DD` (as bases leem como data) |
| **Caixa de seleção** | `concluido: false` | Caixa de seleção que se marca com um clique |
| **Lista** | `tags: [frontmatter, yaml]` | Uma pílula por item, cada uma com um botão para tirar |
| **Endereço** | `url_referencia: https://versomd.com` | Texto com um ↗ que abre o endereço |
| **Link para nota** | `relacionado: "[[Projeto Alpha]]"` | Um link de verdade: conta nos backlinks e acompanha renomeações |

---

## Integração com Bases

As propriedades definidas aqui são lidas automaticamente pelas **Bases do Verso** (`.base`), permitindo que você filtre, ordene e agrupe suas notas em tabelas dinâmicas e quadros Kanban, conforme demonstrado em [[14 - Visualização de Bases e Dados]].

Uma propriedade cujo valor é um wikilink **entre aspas** (ou uma lista deles) liga as duas notas: é a **relação tipada**, que um board também cria — veja [[20 - Board e Relações]].

Com `type:` e um **schema** do tipo, as propriedades viram um formulário: as declaradas primeiro, com rótulo e campo certos — veja [[13 - Notas Tipadas]].

Anterior: [[02 - Links, Âncoras e Notas Incorporadas]] · Próxima: [[04 - Escrevendo no Editor]] · [[00 - Bem-vindo ao Verso|Página Inicial]] · [[Tour do Verso.canvas|Tour do Verso]]
