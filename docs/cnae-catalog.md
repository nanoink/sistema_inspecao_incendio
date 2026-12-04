# Catálogo CNAE: origem, diagnóstico e atualização

## Fonte e medições (03/12/2026)

Os formulários consumiam diretamente um endpoint público Google Apps Script.
A URL exata está em `shared/cnae-catalog.ts` (`CNAE_SOURCE_URL`). Não é uma
consulta ao IBGE. O serviço retorna código, ocupação/uso, divisão, descrição e
carga de incêndio. A tabela Supabase `cnae_catalogo` e o arquivo legado
`src/data/cnae-data.json` (texto extraído de PDF) não eram usados nesses seletores.
Não houve acesso ao código/conta do Apps Script: a base interna e os logs de
execução/quota não foram identificados.

Respostas observadas: HTTP 200, aproximadamente 6–7 segundos por consulta,
226.972 bytes, redirecionamento para `script.googleusercontent.com`. Na captura
versionada: 5.807 ms até os cabeçalhos e 5.850 ms totais. Não houve HTTP 429 nem
evidência suficiente para atribuir o incidente a rate limit ou timeout real.
Medições pontuais não substituem monitoramento histórico do serviço.

Gargalos confirmados no código anterior:

- Cadastro dependia da API ao abrir o campo; timeout de 20 s e cache apenas em memória.
- Edição buscava de novo a cada montagem, sem timeout, cache compartilhado ou retry na tela.
- Edição montava cerca de 975 itens de uma vez e deduplicava com `filter/findIndex` (quadrático).
- Busca da edição considerava apenas o código do item, não a descrição.
- Página de edição usava nomes de colunas com codificação corrompida. A resposta
  real não correspondia a essas chaves: descrição/divisão/ocupação vazias e carga
  de incêndio convertida em zero ao selecionar um CNAE.
- O diálogo legado tinha outro carregador duplicado (atualmente sem consumidores).

## Solução e limites

`src/data/cnae-catalog.snapshot.json` preserva as 1.209 linhas da MESMA fonte,
com data, URL e SHA-256 do corpo original. A normalização validou 974 códigos
não vazios, descartou 5 linhas sem código e deduplicou 230 repetições. Preserva a
primeira ocorrência por código, como fazia o cadastro. A entrada `--` permanece.
O código `0600-0/02` vem sem ocupação/uso na origem: essa lacuna é registrada na
auditoria e preservada; não se inventou classificação. Carga numérica/divisão/
descrição são validadas. Não há troca automática por um catálogo de atividades
econômicas sem os dados técnicos de incêndio.

O catálogo acompanha o chunk das telas de empresa, com normalização e índice de
busca executados uma vez por módulo. O `CnaeCombobox` é compartilhado pelas três
telas, pesquisa código com/sem pontuação e descrição sem exigir acentos, e monta
no máximo 80 resultados. Todos os 974 códigos continuam pesquisáveis.
Abrir, pesquisar e selecionar não faz chamadas a Google/Supabase para CNAE.
A indisponibilidade do Google não afeta mais o seletor de uma versão publicada.
Carregar o próprio aplicativo e buscar/salvar empresas ainda exige os serviços
normais do sistema; isso não torna todo o formulário offline.

Empresas existentes mantêm seus campos técnicos salvos ao abrir a edição.
Somente uma seleção explícita atualiza os campos do formulário. Nenhuma empresa
foi migrada/reclassificada e as funções de cálculo de risco não foram alteradas.

## Atualizar a fonte com revisão

Node 24 (ou runtime compatível com importação TypeScript nativa):

```sh
npm run cnae:sync             # consulta e audita, sem gravar
npm run cnae:sync -- --apply  # atualiza o snapshot se a resposta for válida
npm run cnae:test
npm run build
npm run lint
```

Revisar o diff e mudanças técnicas antes de commit/deploy. O snapshot NÃO se
atualiza sozinho: essa é uma troca explícita por estabilidade e rastreabilidade.
Alterações na fonte exigem revisão e nova publicação. Os testes de contagem são
uma referência da captura auditada e devem acompanhar uma atualização aprovada.
O sincronizador tem timeout de 30 s, valida HTTP/JSON/dados e rejeita queda de
mais de 5% nos códigos. Falhas não sobrescrevem o arquivo atual; substituição é
atômica. Não acessa `.env`, Supabase nem credenciais de clientes.

## Verificação

`scripts/cnae-catalog.test.mjs`: comparação de todos os códigos com a primeira
linha correspondente da fonte; campos acentuados; carga inválida nunca vira
zero; códigos com zeros iniciais; busca/limite e falhas do sincronizador.

`scripts/cnae-catalog.browser.test.mjs`: formulários React reais com fixtures
somente leitura, desktop/celular, busca de código fora dos 80 primeiros,
descrição sem acentos, teclado, preservação dos dados históricos, seleção com
serviços externos bloqueados e depois offline. Nenhum cadastro/envio real.
Executar após build, passando caminhos de Playwright/Chromium se necessário:

```sh
node scripts/cnae-catalog.browser.test.mjs [caminho/playwright/index.mjs] [caminho/chrome.exe]
```

Medição local dos testes: abertura em aproximadamente 60–280 ms (inclui interação
do Playwright). Não é um SLA de produção nem comparação em condições idênticas
com a medição HTTP da origem.
