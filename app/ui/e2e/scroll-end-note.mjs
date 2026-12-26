// A long working note of the shape the maintainer types in (2026-12-01):
// Portuguese prose under H2 headings, bullet lists with bold and inline
// code, fenced HCL blocks, a table of 3 columns × 4 rows whose cells wrap
// with inline code, paragraphs with hard line breaks, and a heading with a
// 3-item list as its last lines. Made up here: his own notes are his work.

const PROSA = [
  "Esta nota junta o que foi decidido sobre a migração dos serviços para a nova conta, com o motivo de cada passo e o que ainda falta conferir antes de desligar a infraestrutura antiga.",
  "A equipe combinou que cada módulo tem um dono e que nenhuma mudança vai para produção sem passar pelo plano revisado por outra pessoa, mesmo quando parece pequena.",
  "O estado remoto fica num bucket com versionamento ligado e trava no banco de chaves, para que duas execuções ao mesmo tempo não corrompam o arquivo de estado.",
  "Quando um recurso muda de nome, o caminho certo é mover o endereço no estado em vez de destruir e criar de novo, o que derrubaria o serviço por alguns minutos.",
  "Os testes de fumaça rodam depois de cada aplicação e conferem se o balanceador responde, se os certificados estão válidos e se os registros de DNS apontam para o lugar novo.",
];

const para = (i) => `${PROSA[i % PROSA.length]} ${PROSA[(i + 2) % PROSA.length]}`;

const HCL = [
  "```hcl",
  'resource "aws_s3_bucket" "estado" {',
  '  bucket = "time-plataforma-estado"',
  "  versioning {",
  "    enabled = true",
  "  }",
  "  tags = {",
  '    dono    = "plataforma"',
  '    ambiente = "producao"',
  "  }",
  "}",
  "```",
].join("\n");

const TABELA = [
  "| Recurso | Situação atual | O que fazer |",
  "| --- | --- | --- |",
  "| `aws_s3_bucket.estado` com versionamento e trava no banco de chaves | Criado na conta nova, ainda sem a política de retenção que a auditoria pediu na última revisão | Aplicar `lifecycle_rule` com noventa dias e conferir com a equipe de segurança antes de sexta |",
  "| `aws_lb.publico` e os seus ouvintes nas portas de entrada | Respondendo nas duas contas ao mesmo tempo, com o tráfego dividido pelo peso no DNS | Baixar o peso da conta antiga aos poucos, `10` por cento por dia, olhando os erros de cada passo |",
  "| `aws_rds_cluster.principal` com as réplicas de leitura | Replicando da conta antiga com atraso de poucos segundos nas horas de pico | Promover a réplica na janela de manutenção e trocar `endpoint` nos segredos de cada serviço |",
  "| `aws_iam_role.implantacao` usada pela esteira de entrega | Com permissões largas demais, herdadas do tempo em que tudo rodava numa conta só | Cortar para o mínimo com `iam:PassRole` restrito e registrar cada exceção no documento da equipe |",
].join("\n");

const LISTA = (n) => [
  `- **Passo ${n}.1**: rodar \`terraform plan\` no módulo e guardar a saída no pedido de revisão`,
  `- **Passo ${n}.2**: conferir o \`backend\` de estado antes de aplicar, para não escrever no bucket antigo`,
  `- **Passo ${n}.3**: anotar no canal da equipe o que mudou e quem revisou`,
  `- **Passo ${n}.4**: abrir o painel de erros e olhar por \`15\` minutos depois da mudança`,
].join("\n");

const QUEBRAS = [
  "Contatos para a janela de manutenção:",
  "plataforma de plantão no canal da equipe,",
  "banco de dados com a pessoa responsável pelo cluster,",
  "rede com quem cuida do DNS e dos certificados.",
].join("\n");

/** About 1300 words; its last lines a heading and a 3-item list. */
export const NOTA_LONGA = [
  "# Migração da plataforma",
  "",
  para(0),
  "",
  "## Contexto",
  "",
  para(1),
  "",
  para(2),
  "",
  LISTA(1),
  "",
  "## Estado remoto",
  "",
  para(3),
  "",
  HCL,
  "",
  para(4),
  "",
  QUEBRAS,
  "",
  "## Recursos e situação",
  "",
  para(0),
  "",
  TABELA,
  "",
  para(1),
  "",
  "## Ordem da virada",
  "",
  LISTA(2),
  "",
  para(2),
  "",
  HCL.replace("estado", "registros").replace("time-plataforma-estado", "time-plataforma-registros"),
  "",
  para(3),
  "",
  "## Riscos",
  "",
  para(4),
  "",
  LISTA(3),
  "",
  QUEBRAS,
  "",
  para(0),
  "",
  "## Depois da virada",
  "",
  para(1),
  "",
  para(2),
  "",
  LISTA(4),
  "",
  para(3),
  "",
  "## Pendências",
  "",
  "- conferir os alarmes de custo na conta nova",
  "- apagar as chaves de acesso antigas depois de uma semana",
  "- revisar esta nota com a equipe na próxima reunião",
  "",
].join("\n");
