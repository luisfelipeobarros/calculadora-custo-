# Calculadora de Custo + Controle de Notas

Seis páginas (Calculadora, Controle de Notas, Assistências, Dashboard, Etiquetas e o redirecionamento do antigo Lançamentos) que compartilham o mesmo projeto Firebase.

| Arquivo | O que é |
|---|---|
| `index.html` | Custo, impostos, frete, margem, cotações, concorrentes, NF-e emitidas, Radar de estoque e compras |
| `controle-notas.html` | NF-e a importar, duplicatas, pagamentos, canceladas, vendas × compras, lançamentos contábeis + exportação para o contador, custos da loja (importa as planilhas do contador) |
| `assistencias.html` | Assistências/reclamações e avarias (gerentes de vendas, no celular) |
| `etiquetas.html` | Etiquetas de gôndola: azul (comprado, em trânsito) e vermelha (sem estoque, não faturado), com importação do relatório de estoque do sistema — instalável (`manifest-etiquetas.json`) |
| `lancamentos.html` | Redireciona para o Controle de Notas (as telas Lançamentos e Cadastros moram lá desde 04/09/2026) |
| `dashboard.html` | Dashboard de vendas (lê a coleção `vendas` do Firestore; a planilha do Google Sheets fica só de reserva) — relatório atrás de login, instalável como app (`manifest-dashboard.json`) |
| `calculo-nucleo.js` | **A fórmula**: alíquotas, custo, margem, preço-alvo, metas |
| `app-shared.css` | Design system comum aos apps |
| `app-shared.js` | Helpers, login, avisos, roteador — comum aos apps |
| `firestore.rules` | Regras de segurança do banco (**precisa ser publicada**) |
| `testes/` | Verificação automatizada, roda só com Node |
| `.github/workflows/testes.yml` | Roda os testes no GitHub a cada envio (não impede a publicação; avisa quando quebra) |

Tudo precisa ficar **na mesma pasta**. Se você publica os aplicativos em
algum lugar, suba também os `*-nucleo.js`, `app-shared.css`,
`app-shared.js`, os ícones (`icon-*.png`) e os cinco `manifest*.json`.

### ⚠ Sempre que alterar `app-shared.css`, `app-shared.js` ou qualquer `*-nucleo.js`

O navegador guarda esses arquivos em cache. Depois de publicar uma
mudança neles, as máquinas continuam usando a **cópia antiga** por um
tempo — e o sintoma é confuso: o app parece não ter mudado, ou mistura
comportamento novo com antigo.

Por isso os HTML referenciam os arquivos com um número de versão:

```html
<link rel="stylesheet" href="app-shared.css?v=18">
<script src="app-shared.js?v=33"></script>
<script src="calculo-nucleo.js?v=10"></script>
```

**Ao mexer nos arquivos compartilhados, aumente esse número em todos os
HTML que os carregam** (os números acima são só um exemplo — os de hoje
estão em `testes/versoes.json`; eles só crescem). Trocar `?v=12` por `?v=13` faz cada navegador baixar a versão nova
na hora, sem ninguém precisar limpar cache. O `node testes/executar.js`
reclama se a referência estiver sem `?v=`, se dois HTML apontarem versões
diferentes do mesmo arquivo, e — desde 11/11/2026 — se um arquivo
compartilhado **mudou e a versão não subiu** (`testes/versoes.js`, que
guarda o conteúdo de cada versão em `testes/versoes.json`).

O fluxo completo, então:

1. suba o `?v=` do arquivo em todos os HTML que o carregam (o
   `dashboard.html` carrega o `app-shared.js` por uma string no JavaScript:
   procure por `app-shared.js?v=` nele também);
2. rode `node testes/versoes.js --gravar` para registrar a versão nova.

O `calculo-nucleo.js` só é carregado pelo `index.html` (o Controle de
Notas não faz conta de margem), e precisa vir **depois** do
`app-shared.js` — ele usa o arredondamento de centavos de lá.

---

## ⚠ Passo obrigatório: fechar o banco

Sem as regras publicadas, qualquer pessoa que tenha o arquivo HTML consegue ler e apagar
**todas as notas, duplicatas, cotações e preços de fornecedor**. A
`apiKey` que aparece no código é pública por design — ela identifica o
projeto, não protege nada. Quem protege são as regras do Firestore — os
apps já exigem login na entrada, mas isso é só a tela; o banco só fica
fechado com as regras publicadas.

Faça isto no [Firebase Console](https://console.firebase.google.com/):

1. **Authentication → Sign-in method →** ative **E-mail/senha**.
2. **Authentication → Users → Add user:** crie um usuário para cada
   função (veja a tabela abaixo).
3. **Firestore Database → Rules:** cole o conteúdo de `firestore.rules` e
   clique em **Publicar**.

### Usuários: cadastre com domínio, entre sem ele

O Firebase exige formato de e-mail, mas **ninguém precisa digitar
domínio**. Cadastre assim no Console:

| No Console, cadastre | Na tela de login, digite |
|---|---|
| `administrativo@calculadora.local` | `Administrativo` |
| `compras@calculadora.local` | `Compras` |
| `financeiro@calculadora.local` | `Financeiro` |

O app completa o `@calculadora.local` sozinho, e não faz diferença
maiúscula ou minúscula. Não precisa ser e-mail de verdade — o Firebase
não envia nada nem confirma nada. A senha tem mínimo de 6 caracteres.

Para usar o domínio real da empresa, troque `DOMINIO_LOGIN` no começo de
`app-shared.js` — e cadastre os usuários com esse mesmo domínio.

Crie **um usuário por função ou pessoa**, nunca um compartilhado: assim
você desativa o acesso de quem sai sem trocar a senha de todo mundo.

### Como fica no dia a dia

O login é **obrigatório na entrada**: sem entrar, os aplicativos não
mostram nenhum dado. A caixa não fecha com Esc nem clicando fora.

A opção **"Manter conectado neste computador"** vem marcada. Com ela, as
máquinas do escritório entram uma vez e continuam entrando sozinhas, para
sempre, até alguém clicar em **Sair**. Desmarque em computador
compartilhado ou emprestado: aí a sessão morre ao fechar o navegador.

O botão **Sair** fica no canto superior direito, ao lado dos botões de
tela, junto do nome de quem está conectado.

**Você pode publicar as regras sem parar o trabalho de ninguém.** Quem
já estiver com a sessão salva nem percebe; quem não estiver vê a caixa de
login. Se a sessão expirar no meio do uso, o app reabre o login e refaz
sozinho a operação que falhou.

### O que as regras permitem

- `notas` e `duplicatas` — o navegador **lê**, mas só pode
  alterar os campos de controle (`pago`, `status`, `previsaoEntrega`,
  `noSistema`, `vencimento`…), e toda alteração tem de vir com o carimbo
  `alteradoEm` (ver "Carimbo de alteração"). Criar e apagar nota fica proibido pelo
  navegador. `itensNotas` é só leitura. O Apps Script grava pela REST API
  com o token OAuth de quem roda o gatilho (credencial IAM, que ignora as
  regras), então a importação de XML continua igual.

  **A prorrogação de vencimento não é desfeita pelo Apps Script.** Ele
  grava duplicata com a precondição `currentDocument: { exists: false }`
  — se o documento já existe, a gravação é recusada (`FAILED_PRECONDITION`,
  contada no log como "já existiam") e nada é sobrescrito. É a mesma
  precondição que protege o `pago`, e vale até se você limpar os
  checkpoints e reprocessar a pasta inteira. O outro lado da moeda: se
  uma NF-e for reemitida com vencimentos diferentes, as duplicatas
  antigas **não** são atualizadas — corrigir isso é na mão, pelo app.
- `produtos`, `cotacoes`, `concorrentes`, `pagamentosInternos`,
  `assistencias`, `etiquetas`, `bancos`, `categorias`, `lancamentos`, `config`,
  `metasMensais`, `fiscaisNcm` — leitura e escrita para quem está
  autenticado (cada uma com as travas descritas no próprio
  `firestore.rules`).
- `vendas` — só leitura pelo navegador; quem grava é o Apps Script da
  planilha de vendas (ver "Vendas no Firestore").
- `assistenciasFotos` — fotos e termo das assistências, um documento
  por ficha (ver "Assistências: fotos fora da ficha").
- `config/notasSync` — só leitura pelo navegador. A exceção fica
  **dentro** do bloco `config/{id}`: as regras do Firestore somam
  permissões, e um bloco separado com `write: if false` não bloqueava
  nada enquanto o curinga ao lado liberava.
- Qualquer outra coleção: bloqueada.

### Antes de publicar as regras: fechar o cadastro de contas

As regras confiam em "quem está autenticado". Com e-mail/senha ativado,
o Firebase por padrão deixa **qualquer pessoa criar a própria conta**
pela API, usando a `apiKey` pública — e conta criada é "autenticado".
No Console: **Authentication → Settings → User actions → desmarque
"Enable create (sign-up)"** (feito em 11/11/2026). Confira também que o
provedor **Anônimo** está desligado em Sign-in method. Usuário novo,
só pelo Console.

### Bibliotecas de fora: versão travada e conferida

Firebase, SheetJS, pdf.js e Chart.js vêm de CDN e rodam com a sessão
logada. Cada `<script>` traz `integrity="sha384-..."`: o navegador
recusa o arquivo se a CDN entregar algo diferente do que foi conferido.
Ao trocar a versão de uma biblioteca, troque o hash junto:

```bash
curl -s URL_DO_ARQUIVO | openssl dgst -sha384 -binary | openssl base64 -A
```

O pdf.js abre arquivos com `isEvalSupported: false` (a versão 3.11 tem a
falha CVE-2024-4367: PDF forjado executa código na página). Não tire.

---

## Vendas no Firestore

O Dashboard e a tela Vendas do Controle de Notas liam a planilha de
vendas direto pelo Google Sheets. Para isso a planilha tinha de ser
**pública**, e o endereço dela está no HTML, que também é público:
faturamento e lucro por fornecedor ficavam legíveis sem login (o login
do Dashboard só escondia a tela).

Agora as vendas vêm da coleção `vendas` (um documento por ano), gravada
por um Apps Script na própria planilha. O script está em
`amostras/apps-script-vendas.gs` (fora do git, como o coletor de NF-e), e
o passo a passo de instalação está no cabeçalho dele. Em resumo:

1. publicar o `firestore.rules`;
2. colar o script na planilha e rodar `enviarVendas`;
3. conferir no rodapé do Dashboard: "Vendas do banco, enviadas pela
   planilha em ...";
4. **só então** tirar o compartilhamento público da planilha.

Enquanto a coleção não existir, os dois apps continuam lendo a planilha
como antes (`App.lerVendas` devolve `null` e cada tela cai na leitura
antiga) — nada quebra por publicar o código antes de rodar o script.
Depois de a planilha ficar privada, a leitura antiga deixa de funcionar
e o `SHEET_ID` nos dois HTML pode ser apagado.

---

## Assistências: fotos fora da ficha

A lista do app escuta a coleção `assistencias` inteira. Com as fotos
dentro de cada ficha (até ~700 KB em base64), todo celular baixava
**todas as fotos de todas as fichas** a cada abertura, sem teto.

Desde 11/11/2026 os anexos de cada ficha moram em
`assistenciasFotos/{mesmo id}` e só são lidos quando a ficha abre. No
documento principal ficam a marca e os contadores (`fotosFora`,
`fotosQtd`, `termoQtd`, `fotosVersao`), que é o que a lista e a planilha
exportada mostram.

- Ficha antiga (fotos ainda no campo `fotos`) continua abrindo normal e
  **migra sozinha na próxima vez que alguém a salvar**. O ganho de
  leitura vem aos poucos, conforme as fichas são salvas.
- A ficha e os anexos são gravados num lote só. Se as regras novas
  ainda não estiverem publicadas, o app grava do jeito antigo.
- Enquanto os anexos carregam, a ficha diz "Carregando as fotos..."; se
  a leitura falhar, salvar **não mexe** nas fotos.
- A ficha e a avaria ganharam **Excluir** (com confirmação), que apaga
  os anexos junto.

---

## Leituras do Firestore: cache do navegador

O Firestore cobra por documento lido **no servidor**. Um `get()` comum
paga a coleção inteira toda vez, mesmo com o cache local ligado. Duas
funções do `app-shared.js` (seção 9d-ter) pagam só pelo que mudou:

| Função | Para quê | Onde é usada |
|---|---|---|
| `App.lerComDelta` | coleção em que toda gravação carimba a hora do servidor: lê o cache e busca só o que tem carimbo mais novo | produtos salvos (`atualizadoEm`) e o índice de pesquisas de concorrentes (`data`) |
| `App.lerFaixaComCache` | coleção consultada por data, sem carimbo de alteração: o que tem mais de 60 dias vem do cache, o resto do servidor, e tudo é relido a cada 7 dias | duplicatas do Painel de metas; notas e duplicatas do Vendas × Compras no dashboard |

A regra de segurança é a mesma nas duas: **na dúvida, leitura completa**
— primeiro acesso do navegador, cache vazio ou menor do que deveria,
navegador sem cache, virada do dia (ou da semana). O risco assumido é
ver com atraso o que outra máquina alterou em dado antigo; nunca perder
dado. Exclusão de produto avisa os outros navegadores por um contador em
`config/produtosSync`. No dashboard, o botão "Recarregar dados" força a
leitura completa.

### O que fica em tempo real

Três telas precisam mostrar o dado mais recente possível, e ficam em
**escuta ao vivo** (o que muda no banco aparece sozinho, sem recarregar):

- **A importar** e **Pagamentos** (Controle de Notas) — as seis escutas
  de notas, duplicatas e pagamentos. Elas só são abertas quando uma tela
  que usa esses dados é aberta: entrar (ou dar F5) em **Lançamentos**,
  **Custos** ou **Cadastros** não lê nota nenhuma. Depois de abertas,
  ficam vivas até fechar a página — trocar de tela não desliga.
- **NF-e Emitidas** (Calculadora) — o estado das notas (entrou no ERP,
  cancelada, previsão, disponível) é uma escuta ao vivo, aberta na
  primeira vez que a aba é usada. Os itens das notas não mudam depois de
  gravados: só os últimos 30 dias vêm do servidor, o resto do cache
  (`App.lerFaixaComCache`), e a nota que aparece na escuta sem itens
  carregados tem os itens buscados um a um (`App.itensQueFaltam`).

### Carimbo de alteração (`alteradoEm`)

Sem carimbo, cada abertura fria das escutas (mais de 30 minutos depois
da última) paga a janela inteira de notas e duplicatas. Com ele, paga só
o que mudou:

- **Quem carimba.** Toda gravação em `notas` e `duplicatas` marca
  `alteradoEm` com a hora do servidor: o Apps Script (`updateTransforms`
  em `fsUpsertNota` e `fsCriarDuplicataSeNova`) e os apps
  (`App.gravarCarimbado` — um teste trava que nenhuma gravação escape).
  As regras **exigem** o carimbo em toda gravação vinda do navegador.
- **Quem lê.** `App.escutarComDelta`: a base vem do cache do navegador e
  fica aberta **uma escuta ao vivo** só do que tem carimbo mais novo que
  o último visto. Continua em tempo real. Vale para as notas e
  duplicatas do Controle de Notas e para o estado das notas na NF-e
  Emitidas da Calculadora. (`pagamentosInternos` segue como estava: é
  pequeno e tem exclusão pelo app.)
- **Na dúvida, leitura completa**: primeira vez do navegador, primeira
  abertura de cada dia, cache menor do que deveria, "carregar histórico
  completo", e quando o contador `config/notasSync.exclusoes` muda (a
  limpeza de duplicatas gêmeas do Apps Script apaga documentos — e
  documento apagado não tem carimbo).
- **Liga/desliga.** O documento `config/notasSync` (`{ carimbo: true }`)
  é gravado pela função `ligarLeituraPorCarimbo` do Apps Script;
  `desligarLeituraPorCarimbo` volta tudo à leitura de antes na hora, sem
  publicar nada. Desligado, os apps leem exatamente como antes do
  carimbo. A linha de status do Controle de Notas mostra o modo
  ("lendo só o que mudou" ou "leitura completa (motivo)").
- **Ordem da implantação**: (1) publicar o `firestore.rules`, (2) colar
  o Apps Script novo, (3) rodar `ligarLeituraPorCarimbo`. O app funciona
  antes e depois das regras novas: se as regras no ar recusam o carimbo,
  ele regrava sem e volta para a leitura inteira sozinho.
- **Limite conhecido**: gravação feita por fora (Console do Firebase,
  script antigo) não tem carimbo e só aparece nos outros computadores na
  leitura completa do dia seguinte. Aba do app aberta desde antes da
  atualização tem a gravação recusada pelas regras até dar F5.

---

## Frete (CT-e) nas notas

Desde 29/12/2026 o Apps Script lê no Espião NF-e (API v2) os CT-e em que
a empresa é a **tomadora** (quem paga o frete), descobre pelo XML quais
NF-e cada CT-e transporta e grava a parte de cada nota no campo `fretes`
do documento da coleção `notas`:

```
fretes: { c<chave do CT-e>: { cte, numero, transportadora, cnpj,
                              emissao, valor, valorCte, notas,
                              icmsAliq, icmsValor, icmsCte, icmsCst,
                              icmsSimples, pesoCteKg, pesoKg, rateio,
                              origem, destino } }
```

- `valor` já é a parte **desta** nota. CT-e com várias notas é rateado
  no script: pelo **peso bruto** de cada nota (`rateio: "peso"`) quando
  todas informam peso no XML, e pelo valor (`rateio: "valor"`) quando
  alguma não informa. `valorCte` é o CT-e inteiro e `notas` quantas
  dividiram.
- `pesoCteKg` é o peso da carga declarado no CT-e: as telas mostram o
  **R$/t** (`valorCte ÷ pesoCteKg`), que é como o frete é contratado.
  `pesoKg` é o peso desta nota. O script também grava `pesoBruto` e
  `pesoLiquido` no documento da nota quando lê o XML dela para ratear.
- ICMS do CT-e: `icmsAliq` é a alíquota (%), `icmsValor` a parte desta
  nota (rateada como o frete), `icmsCte` o ICMS do CT-e inteiro,
  `icmsCst` o CST e `icmsSimples` marca transportadora do Simples
  Nacional (sem ICMS destacado). `icmsAliq` ausente é "o script ainda
  não gravou", **não** "0%".
- `origem` e `destino` são a cidade/UF do início e do fim da prestação.
  `rotasDeFrete` junta os CT-e das notas em memória por rota e por
  transportadora (cada CT-e uma vez; média do R$/t ponderada pelo peso)
  e o quadro da nota lista quem faz a mesma rota e a que preço.
- Por unidade do produto (`fretePorUnidade`): quando todos os itens da
  nota têm a mesma unidade, o quadro mostra kg e frete por unidade
  (ex.: 13,70 kg/m² e R$ 1,55 de frete por m²). É a **média da nota**:
  o XML não traz peso por item, e o Shop9 não tem peso no cadastro.
- CT-e cancelado é **retirado** do mapa pelo script.
- Só o script escreve esse campo: ele não está na lista de campos que
  as regras deixam as telas alterarem, e as gravações das telas (com
  `merge`) não tocam nele.
- Nota sem o campo é "sem CT-e conhecido", **não** "frete zero": frete
  por conta do fornecedor (CIF) não gera CT-e contra a empresa.

As telas só somam e mostram, sempre pelas três funções de
`app-shared.js` (seção 9c2): `freteDaNota` (total e percentual sobre o
valor da nota), `seloFrete` (o selo `🚚 transportadora · valor · %` na
linha da nota) e `linhaFrete` (o quadro acima dos itens, com R$/t,
rota, ICMS, frete por unidade e as transportadoras da rota). Hoje aparecem
na aba **A importar** do Controle de Notas e na **NF-e Emitidas** da
Calculadora.

## Dashboard: mês em andamento, metas e "Hoje na loja" (31/12/2026)

- **Mês em andamento** (`mesEmAndamento`, `baseComparavel`): a planilha é
  atualizada toda manhã. Enquanto o mês não fecha, ele é comparado só com a
  parte proporcional do mesmo mês do ano anterior, pelos dias de venda
  (segunda a sábado, menos os dias em que a loja fecha: `diasFechados`).
  "Fechou com" e "melhor do ano" só valem para mês fechado.
- **`config/dashboardLoja`**: gravado às 7h30 pelo Apps Script
  (`lojaAtualizar`, em Painel_Vendas.gs): até que dia vão as vendas, estoque
  de hoje, piso mês a mês e metas por categoria. Sem ele, o relatório
  funciona e só faltam esses quadros. Nenhum desses números vai para a
  planilha nem para o código.
- **Estoque a preço de venda** = tabela Cartão menos 8% de custo financeiro.
- **A pagar** = duplicatas que vencem de hoje em diante, sem nota cancelada. O
  vencido fica de fora porque a marca de "pago" ainda não é usada no dia a dia.
- **Piso**: estoque médio (saldo no fim de cada dia), m² vendidos e cobertura
  (estoque médio ÷ venda do mês cheio). O saldo de cada dia é refeito a partir
  dos movimentos do Shop9 (`Estoque_Dias.json`).
- **Destaques**: "Outros" não disputa alta nem queda; fornecedor com menos de
  1% da base conta como começando; a queda olha quem era relevante no ano
  passado; e entram a margem do ano e quem mais ganhou ou perdeu margem.

## O preço de venda mora em um lugar só

O preço de venda de um produto fica em **Produtos salvos**
(`produtos/{nome}`, campo `venda`). Não existe outra cópia.

Quem identifica o produto é o **código interno** (campo `codigo`), não o
nome. Nome muda de planilha para planilha — `TELHA 2,44M`, `Telha 2.44
m` — e casar por texto erra justamente nos produtos que mais aparecem.
O nome fica como segunda tentativa, para os produtos salvos antes de
existir campo de código.

A ficha guarda os dois códigos: `codigo` (o nosso, da coluna Código da
planilha de cotação) e `codigoFornecedor` (o que vem no PDF do
fornecedor, só para conferência — não é usado para buscar).

Produto salvo sem código **ganha o código sozinho** na primeira cotação
em que aparecer: se ele foi achado pelo nome e a cotação traz um código,
o campo é preenchido na gravação. Código já preenchido nunca é
sobrescrito — quem manda é a ficha do produto.

Na tabela do card "3. Adicionar produtos", cada linha com preço mostra
de onde ele veio: **✓ por código** (casamento seguro) ou **≈ por nome**
(palpite — confira antes de salvar).

Dois produtos com o mesmo código interno é erro de cadastro: salvar pela
Calculadora pergunta antes, e na carga o segundo é ignorado com aviso no
console. O primeiro encontrado é que vale.

Isso vale para as três telas onde ele aparece:

| Tela | O que faz com o preço |
|---|---|
| Calculadora / Produtos salvos | Lê e grava — é a fonte |
| Cotação, card "3. Adicionar produtos" | Chega preenchido com o preço do produto (achado pelo código); o que você digitar passa a valer em Produtos salvos |
| Histórico e Pesquisar concorrentes | Só leem |

**Antes** o mesmo número era guardado duas vezes: em `produtos.venda` e
em `cotacoes.itens[].precoVenda`. Alterar um não alterava o outro, então
a mesma peça podia aparecer a R$ 90 no histórico e a R$ 110 na
Calculadora, sem nada dizendo qual dos dois valia.

Duas consequências de a fonte ser única, que valem saber:

- A coluna **Venda** do Histórico mostra o preço de **hoje**, não uma
  foto do dia da cotação. Trocar o preço em Produtos salvos muda a
  coluna e a margem em todas as cotações daquele produto.
- A coluna **Margem** do Histórico sai da mesma ficha: frete, ST, IPI e
  avarias vêm dela, e só o custo é o negociado naquela cotação. Produto
  que não está em Produtos salvos não tem de onde tirar isso — a margem
  dele considera só o custo do produto, sai maior que a real, e a célula
  marca com `*` avisando.
- **Apagar o campo Venda na cotação não apaga o preço do produto.**
  Tirar o preço de um produto é decisão da tela de Produtos salvos —
  uma cotação não mexe no catálogo por omissão.

Salvar a cotação grava os preços digitados em Produtos salvos e diz
quantos foram (`"Cotação salva no histórico. 3 preços de venda gravados
em Produtos salvos."`). Produto que ainda não existia nasce com a
configuração de custo que está na tela do modo em lote; produto que já
existe tem **só** o preço trocado — frete, impostos e o resto da ficha
dele ficam como estavam.

As cotações salvas antes dessa unificação ainda têm o `precoVenda`
gravado no item. Ele continua sendo lido quando o produto não tem preço
em Produtos salvos, para nada sumir da tela, mas nada volta a escrever
ali.

---

## Rodando os testes

```bash
node testes/executar.js
```

Não precisa instalar nada. São trinta e quatro etapas, em vinte e quatro frentes:

0. **Versões dos arquivos compartilhados** — `testes/versoes.js`: o
   `?v=` de cada arquivo é o mesmo em todos os HTML, e arquivo que mudou
   de conteúdo mudou de versão (ver o começo deste README).

1. **Núcleo de cálculo** — carrega o `calculo-nucleo.js` de verdade (o
   mesmo arquivo que a tela usa) e compara com a fórmula original em
   200 mil casos aleatórios. É a rede de proteção contra mexer nas
   alíquotas sem perceber. Também confere que a coluna TOTAL fecha com
   a soma das linhas, que o preço sugerido atinge a margem pedida, que
   a cotação sugere o mesmo número da calculadora, e que o `index.html`
   continua ligado no núcleo em vez de ter voltado a ter sua própria
   cópia da conta.
2. **Estrutura dos seis HTML** — sintaxe dos scripts, tags balanceadas,
   ids duplicados, `$()` apontando para id inexistente, `label for=`
   órfão, arquivo referenciado que sumiu.
3. **Carga em DOM simulado** — executa os scripts de verdade (os que
   cada página carrega, na ordem em que ela carrega) e pega referência
   quebrada em tempo de carga.
4. **Helpers** — 197 verificações em `app-shared.js` (escape de HTML,
   bloqueio de `javascript:`, aritmética de datas, arredondamento,
   busca sem acento). As
   últimas abrem os modais de verdade e **apertam o botão**, para
   conferir o valor que a Promise devolve — foi assim que apareceu um
   "Prorrogar vencimento" que não fazia nada. Inclui o `pedirTexto`
   (observação de pagamento): cancelar devolve `null`, confirmar em
   branco devolve `''` — limpar é resposta válida, diferente de
   desistir.
5. **Roteador de telas** — 12 verificações no endereço `#Tela`.
6. **Regras da tela de cotação** — campo escondido não entra na conta,
   a margem do histórico bate com a da cotação, e nada (barra de conta,
   escutas do Firestore) se multiplica a cada reconexão.
7. **Fornecedores e prazos** — 58 verificações: a separação da Vetrus
   por produto e a moda dos prazos com a folga de ±5 dias. Trava o
   principal: o prazo mostrado é sempre um que **existiu de verdade**
   numa nota, nunca uma média. E trava que a regra da Vetrus continue
   morando num lugar só (`app-shared.js`, seção 9c) — as seis telas que
   mostram fornecedor têm de chamar o mesmo fornecedor pelo mesmo nome.
8. **Pagamentos e recorrência** — 144 verificações: categorias (toda
   categoria precisa ter cor no CSS), o cálculo do próximo vencimento
   (dia 31 em mês de 30, fevereiro bissexto, virada de ano) e o filtro
   de período. Trava também que a tela espere as três coleções antes de
   dizer "nenhum item" — zero é uma afirmação. E o relatório impresso
   da tela (`pagamentos-nucleo.js`): a lista como está na tela, por dia
   de vencimento, com resumo, subtotais e caixinha para marcar.
9. **Conferência de DDA** — 189 verificações em `dda-nucleo.js`. O parser
   do PDF roda contra a **camada de texto real** de um DDA do Bradesco
   (`testes/dda-fixture.js`, 36 boletos em 3 páginas), incluindo os dois
   registros que atravessam a quebra de página e a coluna "Situação" que
   o PDF desenha fora de ordem. O leitor da **planilha do Safra** (.xlsx)
   acha as colunas pelo rótulo, onde quer que estejam, aceita data como
   texto, `Date` ou serial do Excel, e manda linha ilegível para "não
   consegui ler" em vez de registro pela metade. Trava os formatos de
   documento vistos nos arquivos reais (parcela em letra = posição,
   "1666488B H" da Formigres, nota colada na sigla do cedente) e a
   exportação cortada do Safra (boletos parando dias antes do fim que o
   cabeçalho promete). O leitor do **extrato do Bradesco** (.xls, várias
   páginas de uma vez, bloco repetido descartado) e o casamento débito ×
   boleto em três passadas (valor exato com cedente, valor exato sem
   cedente, juros só com o que sobrou; data mais próxima do vencimento
   entre repetidos) também estão travados. Também trava o
   casamento: a **nota é o eixo** e, dentro dela, valor e vencimento
   decidem; a parcela do boleto só desempata (fornecedor que conta a
   partir da segunda, ou numera em letra, não atrapalha) e, quando nenhuma
   parcela tem o valor, é o que permite acusar o valor adulterado. Fora
   disso: valor escopado ao cedente (Cerbras) e o último recurso
   valor+vencimento na base inteira, que só vale com UMA candidata, o CNPJ de 15 dígitos do Bradesco, a comparação em
   centavos inteiros com tolerância de 10 centavos (arredondamento não é
   divergência), a lista do que pode ser **baixado em lote** (banco
   diz PAGO, aqui em aberto, nenhum 🔴 na linha; BAIXADO nunca entra) e
   — principalmente — que boleto sem par **fora da janela de carga**
   vira ⚪ indeterminado, nunca 🔴 fraude.
10. **Painel de metas** — 90 verificações em `painel-nucleo.js`, com os
    números da planilha de 2026 como referência: dias de trabalho mês a
    mês (sem domingos e feriados; sábado é dia normal; feriado no
    domingo não desconta duas vezes), limite = 60% do objetivo, diários
    previsto/realizado e a previsão do mês corrente — que só projeta
    sobre os dias úteis restantes e **nunca inventa média de amostra
    vazia**. Também a **projeção anual** (vendas dos meses fechados +
    previsão do corrente + objetivos dos futuros; mês sem dado é
    **avisado**, nunca zero mudo) e o histórico mês a mês lançado na
    própria tabela (`metasMensais` — nenhum faturamento fica escrito
    em código, o repositório é público): total do ano anterior **só com
    os 12 meses** (parcial vira null, nunca "total do ano"), crescimento
    até agora (fechados × os mesmos meses, corrente fora) e a projeção
    por **sazonalidade** (média de até 4 anos-base completos; mês sem
    lançamento sai da conta inteiro, sem distorcer a proporção). E o
    **A pagar por semana de pagamento** (sáb–sex, a mesma regra do
    filtro "Pgto semana"): a soma das semanas fecha com o total do mês,
    e a semana que cruza a virada aparece nos dois meses, cada um com
    a sua parte.
11. **Simulador de compra** — 84 verificações em `simulador-nucleo.js`:
    a soma das parcelas **sempre bate** com o valor da compra (centavos
    inteiros, sobra na última), a **ST** como valor adicional cobrado
    junto da 1ª parcela (quando ela vence antes de 30 dias) ou em
    parcela própria aos 30 dias (parcela única ou 1ª aos 30+), datas
    de compra que encolhem no mês curto e voltam ao dia 31, "à vista"
    como parcela única na data da compra, a **rampa** (o 12º mês
    recebe a mesma carga de regime que o 6º), o **ajuste percentual
    por mês de compra** (escala mercadoria + ST + frete daquele mês,
    refazendo a divisão para a soma bater; trava em −100%), a projeção
    de recorrentes que **não conta em dobro** o mês cujo documento já
    existe (mesmo quando esse documento foi prorrogado: basta existir um
    sucessor), e `parcelasTotal` encerrando a corrente mesmo com
    `parcelaAtual` ausente.
12. **DANFE simplificado** — as duas leituras determinísticas do
    documento de conferência: a **UF do emitente** extraída dos 2
    primeiros dígitos da chave de acesso (código IBGE; desconhecido →
    "—", nunca chute) e a **classificação da operação pelo CFOP**
    (interna/interestadual/exterior; venda com/sem ST; e 5405/6404 como
    "ST retida anteriormente", que legitimamente vem sem cobrança e não
    pode virar alarme falso na checagem cruzada com o valor de ST).
13. **Fiscal (NCM & ST)** — 33 verificações em `fiscal-nucleo.js`: o
    agrupamento por **NCM + UF de origem** (da chave de acesso), o % de
    ST observado em centavos inteiros (null sem base, nunca zero
    inventado), a contagem por classe de CFOP (com "retida
    anteriormente" separada de "com ST"), a divergência cadastro ×
    observado — **só categórica**: percentual não ganha veredito
    automático, porque tolerância numérica seria invenção — e a trava
    de cadastro (`grupoCadastravel`), que espelha o regex do
    `firestore.rules`: item sem NCM ou UF desconhecida não ganha
    formulário, senão o salvamento morreria em permission-denied.
14. **Concorrentes em lote (planilha)** — 60 verificações em
    `concorrentes-nucleo.js`: leitura do catálogo (cabeçalho tolerante a
    ordem/acento/caixa, preço com sujeira de float → centavos inteiros,
    linha ruim **contada com motivo**, nunca engolida), a consulta de
    busca sem a notação interna (`*` e `(CX...)`) com o nome original
    intacto, fabricante **sem agrupamento** de grafias parecidas
    (variação é sinal, não ruído), o comparativo da substituição
    (novo/saiu/mudou/igual, chaveado pelo código) e os **três motivos**
    de desatualização — nunca pesquisado, preço mudou desde a pesquisa
    (vence o prazo: comparação contra preço que não praticamos mais diz
    a coisa errada) e prazo vencido.
15. **Assistências e reclamações** — 89 verificações em
    `assistencias-nucleo.js`: as **avarias** (perda sem cliente, na mesma
    coleção com `tipo: 'avaria'`: motivos, somadas à parte no mês, nunca
    "em aberto", chip e coluna próprios), as listas de status/causa/solução (a troca
    é duas: **reposição** do mesmo produto e **troca por produto novo**,
    que guarda o que o cliente leva), os **vários produtos por ficha**
    (`itens`; documento antigo com um produto nos campos soltos continua
    valendo), a ordem de entrega (a tabela "a ser entregue" só sai
    quando há o que entregar) e a cor
    do badge (status desconhecido cai no **vermelho**, nunca parece
    resolvido), o resumo dos cartões (em aberto = tudo que não está
    resolvido; custos só do mês corrente; líquido = custo −
    ressarcimento), o filtro (busca em cliente **e** sequência, sem
    acento), a **duplicidade de sequência** (outro documento avisa; o
    próprio em edição não conta), o **termo de acordo** no mesmo campo
    das fotos (marcado com `{termo:true}`; documento antigo só com
    strings continua funcionando, e juntar/separar fecham o ciclo) e a
    exportação (linha sem dinheiro sai com líquido em branco, não "0";
    fotos exportam como contagem, termo como "sim").
15b. **Etiquetas de produto em trânsito** — 93 verificações em
    `etiquetas-nucleo.js`: a situação de cada item (nota que entrou no
    ERP = recebida → **retirar etiqueta**; cancelada some; etiquetada /
    dispensada / retirada), uma linha por item de NF-e com o fornecedor
    rotulado pela regra comum, contagem, ordem (ação primeiro), filtro
    com chips, as **vermelhas** (pendentes e a dica quando o produto
    aparece faturado) e o relatório impresso (retirar, etiquetar,
    vermelhas; por fornecedor; escapado), o **catálogo interno** (código
    interno ↔ código de barras, gravado na importação do estoque: a linha
    ganha código e nome da loja, a vermelha digitada pelo código sai com
    as barras e casa exato com a nota), a troca vermelha → azul, o estoque
    do cadastro decidindo quem não precisa de azul (e "estoque baixo"
    marcado à mão por cima dele) e a etiqueta "não exposto"
    (produto novo: barras na nota e fora do cadastro), o registro de **saldão**
    (interno/externo, estoque acompanhado pelo catálogo, encerrado ao zerar).
15b-2. **Exposição (mapa dos expositores)** — 40 verificações em
    `exposicao-nucleo.js` (aba Exposição do Etiquetas): o desenho dos
    expositores com as correções combinadas (o "L" de E16/E17/E18 abraça
    P6, P7, P8–P11 e P4; F8 ao lado de F2; F7 e F6 fechando a loja; F5 e
    F4 na continuação do E19; F9 depois do E15), o SVG com área de toque
    maior, o cadastro do que está em cada expositor (coleção
    `exposicao`, um documento por expositor, só lista), a busca que
    acende o mapa (na aba só o mapa aparece: status, cartões, botões,
    chips e busca somem, e "Voltar às etiquetas" devolve a lista), o
    "exposto em" nas listas e no relatório, a lista do expositor em ordem
    de código (sem código vai para o fim, por nome), o estoque do catálogo
    ao lado de cada produto (pelo código ou pelas barras, com a data da
    última importação), e o modo
    "Editar mapa" (arrastar, puxador de tamanho, setas e giro; o editado
    fica em `config/exposicaoMapa` por cima do desenho original).
15c. **Radar de estoque e compras** — 110 verificações em
    `radar-nucleo.js` (aba Radar da Calculadora): leitura do relatório de
    vendas do sistema, resumo compacto com o estoque anterior, carteira
    (itens "pedido" das cotações, com a data do pedido), faturado e
    recebido pelas NF-e (código de barras), a sugestão de compra
    (média × cobertura − estoque − carteira − faturado), abas, "pedido
    feito" manual que expira, e o catálogo do Etiquetas atualizado de
    carona (pisos pelo catálogo ou por nota com NCM 6907), e a **cotação ×
    NF-e automática** (faturado e recebido pelos itens das notas: código do
    fornecedor, barras ou nome único; status nunca volta; "Pedido feito"),
    faturamento parcial em várias notas (o restante segue em carteira e
    **não sai dela por causa da própria nota parcial**), a ficha mandando
    o custo da NF-e (não o custo total da venda),
    preço da NF-e contra o cotado e selos no Histórico (pedido sem nota,
    parcial, preço acima), "Criar cotação" pelo Radar, aba "Pedido antigo"
    (pedido sem nota há mais que o prazo, do mais velho ao mais novo, com
    botão que abre a cotação no Histórico); todas as abas agrupadas por
    fornecedor; pedido com nota faturada depois dele sai da carteira;
    dias zerado (relatório Compras_Radar): a média corrigida pela falta
    de estoque (divide pelos dias com estoque, no mínimo 30; venda
    concentrada e encomenda ficam fora) e a aba "Em falta".
15c2. **Compra: prazo, limite do mês e impressão** — em `compra-nucleo.js`
    (Radar): de qual fornecedor é a nota (pelo código de barras), a moda
    dos 3 últimos dias de compra, as parcelas contra o limite do Painel,
    pedido sem nota contado no mês, "faturar a partir de" e as colunas da
    lista impressa. Os valores do teste são inventados: o repositório é público.
15d. **Preço × venda** — 35 verificações em `preco-venda-nucleo.js` (tela
    Preço × venda da Calculadora): leitura dos documentos do dia, média
    por dia só com os dias que têm dado, os dias incertos em volta da
    mudança de preço fora da conta, janela cortada por outra mudança do
    mesmo produto, "aguardando" × "sem base", a faixa de 10% que separa
    "venda igual" de subiu ou caiu, e o semana a semana de um produto.
16. **Lançamentos contábeis** — 95 verificações em
    `lancamentos-nucleo.js`: as **partidas dobradas** montadas pelo app
    (saída = D categoria / C banco; entrada = D banco / C categoria;
    transferência = D destino / C origem — dado faltando não monta
    partida pela metade), pendência (sem data ou valor **trava a
    exportação**, que estoura em vez de queimar numeração com linha
    lixo), em qual arquivo a transferência sai (**banco de movimento**,
    como na amostra real do contador; empate fica na origem), o layout
    de 19 colunas (sem cabeçalho, duas linhas por lançamento com D
    primeiro, nº com 8 dígitos, histórico em maiúsculas, contadores
    das colunas 1 e 19 **contínuos entre exportações**), os seeds com
    a acentuação corrigida (os JSONs de origem vieram com UTF-8 lido
    como Latin-1) e a ponte com o Controle de Notas: **pagamento vira
    lançamento** com id determinístico (pagar de novo não duplica;
    desfazer sabe o que apagar), valor pago acima do devido vira
    **juros** em lançamento próprio, sem mapa de conta o doc nasce
    pendente (nunca trava o pagamento), e o espelho das categorias
    internas é conferido **textualmente** contra o controle-notas.html.

17. **Dashboard de vendas** — 74 verificações extraídas do próprio
    `dashboard.html` (o teste mede o código que roda na tela): o
    desembrulho do gviz do Google Sheets, colunas casadas pelo rótulo
    (ordem e acento não importam), a **regra de ouro** da margem
    (soma/soma, nunca média de margens — e null sem faturamento, nunca
    "0%"), séries mensais com mês vazio = null, a participação por
    categoria fechando 100%, o crescimento anual no período comparável
    (e a linha mês a mês quando há fornecedor/categoria filtrado, ou na
    visão "Mês a mês" sem filtro, para a loja inteira),
    a canonização de nomes (grafias que só diferem em maiúsculas/acento
    viram um nome só — o caso real "Outros"/"OUTROS") e os destaques
    automáticos calculados por regra, sem IA.

18. **Vendas × Compras** — 15 verificações: o cruzamento da planilha pública de vendas
    com as notas (compra pela **emissão**) e os títulos (duplicatas
    pelo **vencimento** no período, **pagas ou não** — a comparação
    não depende de o pagamento ter sido efetivado, e o título vale
    pelo valor dele, nunca pelo valorPago), por marca da planilha. O
    vínculo por **rótulo** vence o por CNPJ (é o que separa a Vetrus:
    mesmo CNPJ, duas marcas decididas pelo produto), marca casa sem
    caixa/acento, nota cancelada fica fora dos dois lados, quem não
    tem vínculo vai para "sem vínculo" (nunca somado em silêncio) e
    o "não comparar" sai da conta somado em ignorados. As regras do
    cruzamento moram no `app-shared.js` (seção 9e) e são testadas
    direto de lá — o Controle de Notas e o Dashboard usam a mesma
    função, sem cópia; a leitura do gviz é extraída do
    `controle-notas.html`.
19. **Custos da loja** — 96 verificações em `custos-nucleo.js`, com dados
    fabricados na forma das planilhas do contador (layout de 19 colunas, uma
    por banco/caixa): leitura em pares D/C com o que não fecha indo para
    "problemas" (nunca lançamento pela metade), natureza pelo caminho do
    dinheiro (crédito em caixa/banco = saída; os dois lados em caixa =
    transferência, fora de tudo), grupo por escolha manual > regra da
    configuração > histórico (só em conta genérica) > conta, e o resumo do
    mês. Trava as decisões de 21/09/2026: mercadoria, frete de compra e ICMS
    de fronteira são custo do **produto**, não custo operacional; "valores a
    regularizar" sem padrão reconhecido fica **a classificar**, nunca herda
    grupo. Regra com nome de pessoa ou empresa **não** mora no código
    (repositório público): vem de `config/custos`, no Firestore.

Rode antes de publicar qualquer alteração.

---

## Onde mexer em cada coisa

**Alíquotas de imposto** — `calculo-nucleo.js`, objeto `TRIBUTOS`, no
começo do arquivo:

```js
const TRIBUTOS = {
  pisCofins:  0.0925,
  icmsDebito: 0.205,
  irpj:       0.25,
  csll:       0.09
};
```

É o **único** lugar. Antes esses números estavam escritos à mão em duas
funções diferentes; se alguém mudasse só uma, a margem exibida e o preço
sugerido passariam a discordar sem erro nenhum. Agora `computeCalc` e
`precoParaMargem` saem os dois da mesma decomposição
(`custo = C0 + k × venda`).

**Metas de margem** (mínimo 4%, aceitável 8%, ideal 13%) — array `METAS`,
no mesmo arquivo. Mudar um percentual aí muda **tudo junto**: o preço de
cada faixa, o texto "margem de 13%" embaixo dele e a coluna "Sugerido"
da cotação. A meta marcada com `sugerida: true` é a que serve de
referência na cotação.

Antes esses três números apareciam em quatro lugares (o markup do HTML,
o array dentro de `calcular()`, a constante `MARGEM_SUGERIDA` e o
teste). Dava para trocar a meta e a tela continuar escrito "margem de
8%" ao lado de um preço de 13% — foi o que quase aconteceu quando o
preço sugerido da cotação passou de Aceitável para Ideal.

**Por que a fórmula não mora mais no `index.html`** — porque o teste não
tinha como chamá-la. Ele recortava o texto da função de dentro do HTML
com `indexOf` e remontava com `new Function()`: media uma cópia
remontada, não o código que roda na tela. Renomear uma função ou mover
um trecho era suficiente para o teste passar a medir outra coisa sem
avisar. Hoje a tela e o teste carregam o mesmo arquivo, e o teste
reclama se o `index.html` voltar a definir a fórmula por conta própria
ou parar de carregar o núcleo.

**Quanto de histórico o Controle de Notas baixa** — `controle-notas.html`:

```js
var DATA_CORTE_IMPORTACAO = '2026-01-01'; // o que conta como "a importar"
var MESES_HISTORICO       = 12;           // janela padrão de carga
var MESES_FOLGA_NOTAS     = 6;            // notas vêm com folga extra
```

O app baixa as duplicatas e os pagamentos internos que vencem nos
últimos 12 meses, e as notas dos últimos 18. A folga existe porque a
nota é emitida **antes** de a parcela vencer: sem ela, o app não saberia
dizer se a duplicata foi recebida ou se a nota foi cancelada. Quando
mesmo assim a nota de origem está fora da janela, a coluna "Recebido"
mostra `—` em vez de afirmar "NÃO" sem ter como saber.

Os pagamentos internos entraram na janela pelo mesmo motivo: cada
pagamento recorrente cria **um documento por mês**, então sem corte a
coleção só cresce e toda abertura do app paga por ela inteira.

Três coisas nunca são cortadas pela janela, porque some justamente o que
importa:

- **Notas canceladas** de qualquer época (consulta própria).
- **Duplicatas sem data de vencimento** — as que ninguém acha depois.
- **Pagamentos internos ainda em aberto**, de qualquer época. Um imposto
  de 14 meses atrás que ninguém pagou é exatamente o que não pode sumir
  da tela. O corte existe para não pagar leitura por histórico velho — e
  histórico velho é o que já **foi** pago.

O selo **"últimos 12 meses"** aparece na barra de cima, ao lado do
contador, junto com o botão **"carregar histórico completo"**, que refaz
a carga sem corte nenhum quando você precisar consultar algo antigo.

**Lojas pesquisadas** — textarea na aba Concorrentes; o padrão está na
constante `LOJAS_PADRAO`.

**Modelos do Gemini** — bloco `<script type="module">`, constantes
`MODELO_EXTRATOR`, `MODELO_PESQUISA`, `MODELO_FORMATADOR`.

**Esforço de raciocínio da pesquisa de preços** (`thinkingLevel`), no
mesmo bloco. São dois níveis na pesquisa (o formatador roda em `minimal`):

| Nível | Onde roda | Volume |
|---|---|---|
| `medium` | toda pesquisa, em lote ou avulsa | produtos × lojas |
| `high` | 2ª tentativa do que não foi achado, e a lupa 🔍 de uma célula | só o que falhou |

O padrão já foi `low`. O barato saía caro: preço do produto errado passa
despercebido na tabela, enquanto "não encontrado" pelo menos se vê — e
cada falha voltava como uma segunda chamada, devolvendo parte da
economia em repetição.

O `high` fica onde não há custo de escala. É a última chance de acertar
aquela célula, e são poucas chamadas.

---

## Endereços das telas

As telas agora ficam no endereço, então dá para recarregar a página sem
voltar ao início e para mandar um link já aberto na tela certa:

- `controle-notas.html#Painel`, `#Importar` (Canceladas é um filtro aí dentro), `#Pagamentos`,
  `#Lancamentos`, `#Custos`, `#Dda`, `#Simulador`, `#Vendas`, `#Fornecedores`, `#Cadastros`
- `index.html#Calculadora`, `#Painel`, `#Historico`, `#Cotacao`, `#Concorrentes`, `#Fiscal`,
  `#Produtos`, `#Notas`, `#Frete`, `#Sync`

As telas de comparação e de pesquisa em lote dependem de um pedido
selecionado, então caem na tela inicial se você abrir o link direto.

---

## Ponto em aberto, para você decidir

**Como ler "1.234" numa planilha de fornecedor.** A função
`parseNumeroBR` lê `"1.234,56"` como 1234,56 (certo) e `"1.234"` como
**1,234** — não como mil duzentos e trinta e quatro. Esse é o
comportamento original, mantido de propósito: não dá para adivinhar sem
ver como os seus fornecedores formatam as planilhas. Preços quase sempre
vêm com centavos e caem no caso certo; o risco é uma **quantidade**
escrita com ponto de milhar e sem casas decimais.

Se você confirmar que nenhum fornecedor usa três casas decimais em preço
unitário, dá para tratar `"1.234"` como 1234 com segurança — é uma linha.

---

## Auditoria de 11/11/2026: o que mudou de comportamento

Uma varredura completa (segurança, erros e custo) gerou as correções
abaixo. Só o que muda o que a pessoa vê ou como o dado é gravado.

### Controle de Notas

- **Recorrente tem data programada.** Cada pagamento interno recorrente
  guarda `vencimentoBase`: a data em que aquela parcela estava
  programada. **Prorrogar e editar o vencimento não mexem nela**, e a
  próxima parcela é contada a partir dela (antes: 30/11 prorrogado para
  05/12 fazia a próxima nascer em 30/01, pulando dezembro). O Simulador
  e o Painel usam a mesma regra (`simulador-nucleo.js`, seção 4). A
  edição do recorrente tem o campo "Data programada desta parcela" para
  corrigir um cadastro errado. Parcela antiga sem o campo usa a data do
  próprio id; por isso uma parcela antiga prorrogada por vários meses,
  quando paga, gera a seguinte no mês certo — que pode já estar vencido.
- **Pagar é uma gravação só.** Pagamento individual, lote e baixa pelo
  DDA passam por `gravarPagamentos`: o pagamento, o lançamento contábil e
  o de juros entram no mesmo lote do Firestore, ou nenhum entra. Desfazer
  também. A próxima parcela do recorrente é criada logo depois, por
  transação (só grava se ainda não existir).
- **Aviso de recorrente interrompido.** Recorrente pago, que não é a
  última parcela e ficou sem a seguinte, aparece num aviso na tela de
  Pagamentos com "Criar próximas parcelas" e "não repete mais".
- **Painel soma os recorrentes futuros** em "Próximo mês" e "Próximos 5
  meses", marcados como "🔄 projetado".
- **Fornecedores** ignora, no cálculo de prazo, a nota emitida antes do
  corte das duplicatas (ela aparecia como "à vista" ou com prazo cortado).
- **Fim de semana:** no domingo o vencimento de sábado conta como de
  hoje, como já era na segunda.
- **DDA:** casamento só por valor e vencimento, com cedente diferente do
  fornecedor da duplicata, **não entra no lote** (baixa-se pelo botão da
  linha). Número de documento que coincide com a nota de outro fornecedor
  não gera mais vermelho quando o cedente tem a duplicata exata. O botão
  da linha baixa o boleto daquela linha. Data em branco nunca gera
  pagamento com data futura. Trocar de DDA descarta o extrato carregado.
- **Exportação ao contador:** a numeração usada e a cópia do que foi
  exportado ficam em `config/exportacao_<mês>`; há **"Baixar de novo"**
  (mesmos arquivos, sem gastar numeração). Criar, editar ou excluir
  lançamento em mês já exportado pede confirmação; pagamento que cai em
  mês exportado avisa.
- **Custos:** a reimportação compara com o que já está gravado e oferece
  apagar o que não está mais nas planilhas (antes, linha corrigida pelo
  contador ficava em dobro).
- **Simulador:** remover linha e "usar" redesenham o formulário.

### Calculadora

- **Cotação é gravada por transação** (`gravarCotacao`): o documento é
  relido na hora e só a mudança é aplicada. Duas máquinas, ou a
  sincronização automática e um clique, não se sobrescrevem mais. Sem
  internet a gravação é recusada com aviso.
- **Desvincular NF-e vale de verdade.** A nota desvinculada entra em
  `chavesNfeRecusadas` e não é mais oferecida àquela cotação; os itens
  voltam a "pedido". Uma linha de nota não fecha duas cotações: cada
  item consome só a quantidade pedida.
- **Status só avança** em "Marcar todos como faturado"; a data do pedido
  tem uma regra só (`RadarNucleo.mudarStatusItem`).
- **Nota cancelada** aparece como "✕ cancelada" na NF-e Emitidas e fica
  fora da soma do Fiscal.
- **Radar** não calcula sugestão quando as cotações ou as notas não
  carregaram: mostra o erro.
- **Painel de metas:** mês fechado com lançamento parcial ("até 19/10")
  mostra "⚠ lançado até dd/mm" e fica fora dos totais.
- **Erro de leitura não vira "produto novo".** Salvar cotação com a
  ficha do produto ilegível (rede, cota) aborta com aviso, em vez de
  gravar a configuração do lote por cima da ficha.
- **Falha de conexão na abertura não rebaixa para o armazenamento
  local** quando há Firebase configurado: o erro aparece e nada é
  gravado "só neste computador" sem a pessoa saber.
- **Pesquisa de concorrentes:** salvar de novo regrava a mesma pesquisa
  (não duplica); sair da tela para a varredura; depois de "Parar" há
  "▶ Continuar" só com o que falta.
- **Desconectar** do Firebase e do Gemini pede confirmação, e há "↺ Usar
  configuração padrão" para voltar.
- **Salvar produto** com custo vazio, zero ou negativo pede confirmação.
- **Previsão de entrega** só grava com ano plausível (digitar o ano pelo
  teclado gravava `0002-…` no meio do caminho).
- **Carregar um produto** limpa os campos que a ficha não tem, em vez de
  herdar os do produto carregado antes.

### Etiquetas e Assistências

- **Exposição** grava o expositor por transação (dois celulares não se
  apagam). Precisa de internet para salvar.
- **Catálogo do Etiquetas** (`config/etiquetasProdutos`) é gravado como
  texto JSON (`porCodigoJson`); o formato antigo continua sendo lido.

### Segunda rodada: auditoria externa

Um segundo relatório, de fora, foi conferido contra o código; o que se
confirmou foi corrigido no mesmo dia.

- **Custos — entrada não é estorno por padrão.** Depósito ou PIX ainda
  não identificado, que o contador lança em "valores a regularizar",
  entrava NEGATIVO no "a classificar" e derrubava o custo total da loja
  (um depósito de R$ 30.000 tirava R$ 30.000 do custo). Agora a entrada
  sem classificação fica fora do custo e aparece num aviso próprio; para
  valer como estorno, escolhe-se o grupo no lançamento. Regra de texto
  da configuração não vale para entrada em conta de receita.
- **Salvar pelo Modo Lote e Individual não apaga a ficha.** Código
  interno, código do fornecedor e a marca de prejuízo contábil de produto
  já cadastrado são preservados; o Individual grava a mesma configuração
  normalizada que a prévia de margem mostra; o Lote avisa quantos
  produtos já cadastrados terão a configuração substituída.
- **Prejuízo contábil vale no Histórico:** a margem lá é a mesma da
  Calculadora (`Calculo.valoresParaCalculo` respeita a ficha).
- **Lucro fecha com a tabela:** lucro exibido = venda − total exibido,
  sempre (antes diferia em 1 ou 2 centavos em boa parte dos casos).
- **Dinheiro negativo com milhar** ("-R$ 25.000", "25.000-") é lido
  certo; `NaN` de planilha vira vazio.
- **Radar:** o código interno casa sem depender de maiúscula; a conta da
  carteira é **por pedido** (dois pedidos do mesmo produto não viram um);
  o que faltou vir de um pedido parcial **envelhece** e cai em "Pedido
  antigo" depois do prazo sem nota nova; a 2ª nota de um parcial soma com
  a 1ª mesmo que a 1ª já tenha saído da janela de leitura.
- **Rebaixar o status de um item à mão vale:** o item larga as notas que
  tinha (`nfeRecusadas`, por item) e a sincronização não o empurra de
  volta. Vincular a nota de novo desfaz.
- **Fiscal** não soma nota de devolução. **Simulador/Painel** não
  projetam recorrente a partir de parcela paga cuja seguinte foi
  excluída. **DDA** avisa quando o boleto vence depois da duplicata.
- **Controle de Notas:** excluir pagamento pago em mês já exportado
  avisa; o juros do pagamento em lote guarda os itens do lote e é
  oferecido para apagar ao desfazer; prorrogar em lote ignora o que já
  está pago; desfazer um recorrente avisa da parcela seguinte; salvar o
  mapa de contas oferece aplicar aos lançamentos pendentes; a aba Custos
  avisa dos lançamentos sem conta que ficaram fora.
- **Dashboard:** o período comparável de um fornecedor ou categoria é o
  da loja — mês em que a loja vendeu e ele não é queda de 100%, não mês
  ignorado.
- **Regras:** documento de `config` não pode ser apagado pelo navegador
  (precisa republicar o `firestore.rules`).

Do relatório, **não procediam**: o recuo de um dia nas datas de planilha
(vale para o SheetJS 0.20; a versão em uso gera a data no horário local),
a releitura completa "em todas as aberturas" (acontece uma vez) e a
projeção sazonal "sem o mês faltante" (ela extrapola o ano inteiro pela
proporção). **Ficaram como estão, por decisão**: a fórmula da bonificação
(só o texto da tela foi corrigido para dizer o que a conta faz — abate o
custo, e o lucro a mais paga IRPJ/CSLL) e a deduplicação do extrato do
Bradesco pelo número do documento.

### O que ficou de fora, e por quê

- **Backup do banco:** é configuração do Console (Firestore → Disaster
  recovery). Hoje só Produtos e Cotações têm exportação manual.
- **Papéis nas regras** (conta do financeiro × conta da loja): precisa da
  lista de usuários de cada grupo.
- **SheetJS 0.18.5 → 0.20:** a versão nova muda como as datas das
  planilhas são lidas; trocar sem testar em navegador arrisca errar um
  dia em DDA, extrato e estoque.
- **Janela na escuta de `etiquetas`:** a coleção tem um mês; a mudança
  mexe com gravação offline no celular e pede teste no aparelho.
- **Nomes de categorias e CNPJ no código:** já estão no histórico público
  do repositório; tirá-los do arquivo atual não os apaga de lá.

---

## Auditoria de 30/12/2026: o que mudou de comportamento

Revisão completa depois das mudanças de dezembro (frete por CT-e, Radar
com dias zerado). Nada foi testado em navegador de verdade: as correções
passaram pela suíte em Node. As regras do Firestore não mudaram (só um
comentário).

### Radar

- **Baixa da carteira por quantidade e por data de emissão.** Uma nota só
  atende pedido feito até a emissão dela, do mais antigo para o mais novo,
  e só até a quantidade dela: a nota de 100 não baixa mais dois pedidos de
  100 (o Radar mandava comprar de novo o que já estava pedido). Pedido
  atendido em parte fica em carteira com o que falta (`carteira.aberto`;
  a tela mostra "falta chegar N"). Campos novos, só acrescentados:
  `movimentos[ean].notas`, `carteira[cod].notasUsadas`.
- **Mesmo produto em várias linhas da nota soma** (60 + 40 fecha o pedido
  de 100). Nesse caso o item grava o uso por linha em `notasNfe[].linhas`.
- **`qtdNfe` é a quantidade atribuída ao item**, nunca maior que o pedido.
- **Parcial com tolerância de 3%** (`TOLERANCIA_PARCIAL`): pedido de
  100 m² que veio 99,84 fecha como completo. É a diferença de caixa.
- **Desvincular uma nota preserva as outras** do mesmo item.
- **Média por mês na tela** (`mediaMes`, `mediaMesBruta`): relatório de 3
  meses mostra a venda dividida por 3; com "Corrigir pela falta", a média
  corrigida. A conta da sugestão continua por dia (`diasDoMes` converte).
- **Consulta de estoque fora da aba.** Com um termo na busca, o botão
  "＋ Ver também N produto(s) da busca fora desta aba" mostra os produtos
  que batem com a busca em qualquer situação, com um selo dizendo onde
  estão ("em: chegando", "sem pendência"). Com a aba vazia eles aparecem
  direto. Em Comprar, Conferir e Em falta cada um tem um campo "reforço":
  a quantidade digitada entra na cotação do fornecedor.
- **Busca por várias palavras:** "almeida broadway" acha o Broadway da
  Cerâmica Almeida (todas as palavras, em qualquer ordem e campo).
- **"Criar cotação" também na aba Em falta.**
- **Importação:** a parte `radarVendas_pN` que sobra é regravada vazia em
  vez de apagada (as regras proíbem apagar em `config`, e o lote inteiro
  era recusado). Cabeçalhos "Dias_Zerado"/"Zerado_Ha" são aceitos, e a
  importação avisa quando "Corrigir pela falta" está marcado e o relatório
  não trouxe os dias zerado. Catálogo do Etiquetas acima de 900 mil
  caracteres não é gravado, com mensagem clara.
- **Parâmetros:** mexer neles depois de uma carga que falhou não recalcula
  em cima de dado incompleto.

**Cópia do núcleo no Apps Script.** A importação automática do Radar roda
uma cópia do `radar-nucleo.js` no Apps Script. Toda vez que o núcleo
mudar: `node testes/gerar-radar-apps-script.js` e colar o arquivo gerado
(`amostras/RadarNucleo_AppsScript.txt`, fora do git) no editor. O gerador
confere que a cópia dá o mesmo resultado do núcleo antes de gravar;
`--conferir` só diz se a cópia local está em dia.

### Calculadora

- **Edição completa da cotação:** rebaixar o status de um item passa a
  valer (`nfeRecusadas` é lido e gravado nessa tela também).
- **Modo Lote acompanha a tabela** ao remover item, trocar correspondência
  ou digitar o preço atual.
- **Histórico em memória na sessão:** voltar à aba não relê as 200
  cotações. Aparece "lido às HH:MM" e o botão "⟳ Recarregar". Relê sozinho
  ao salvar cotação nova, no login e na troca de banco. Mudança feita em
  outro aparelho só aparece com o Recarregar.
- **Sem internet**, salvar ficha ou cotação nova avisa que a gravação fica
  na fila do navegador.

### Controle de Notas

- **Previsão de entrega** só grava data completa com ano plausível.
- **Vendas e Custos** depois de F5 ou link direto esperam o login e leem
  do banco.
- **Pagamento reconferido:** se o item foi pago ou excluído em outro
  computador com o diálogo aberto, nada é gravado. No lote, qualquer item
  que mudou aborta o lote inteiro (a soma conferida já não vale).
- **Valor pago mais de 10% diferente do devido** pede confirmação com os
  dois valores (boleto, interno e total do lote; não vale para o DDA).
- **Mês já exportado ao contador:** o aviso aparece dentro do diálogo,
  antes de confirmar, e depois de gravado fica na tela até ser fechado.
- **Recorrentes:** cada item do aviso tem o seu "criar".
- **Falha de carga** que não é de permissão mostra "Não carregou — Tentar
  de novo" em vez de "carregando..." para sempre.
- **Custos:** padrão embutido de custo não classifica mais ENTRADA em
  conta genérica como estorno (depósito de "JS SERVICOS" abatia o custo);
  vai para "a classificar". A regra de texto da configuração continua
  valendo nos dois sentidos. Lançamento sem sequencial descartado como
  cópia, mas com histórico diferente, gera aviso próprio na prévia.
- **DDA:** boleto que casa por nota e valor, com vencimento diferente e
  cedente diferente do emitente, fica fora do lote de baixa.

### Camada comum

- **`parseNumeroBR`/`parseDinheiroBR`:** unidade no fim é ignorada
  ("89,90 m²" = 89,9; antes virava 8.990), espaço vale como milhar, e
  sobra estranha devolve `null`.
- **`dataDeCelula`** aceita 5/3/2026 e recusa data que não existe.
- **`safeUrl`** só aceita http(s); domínio sem esquema ganha `https://`.
- **Frete:** CT-e contado uma vez; transportadora com e sem CNPJ na mesma
  linha; "Último" determinístico; M2 = M²; sem "R$ 0,00" sem valor do CT-e.

### Etiquetas, Assistências e Dashboard

- **Assistências:** ficha existente grava as fotos em transação e precisa
  de internet. Ficha aberta sem rede não carrega as fotos e o salvar não
  mexe nelas. Sair de ficha mexida pede confirmação.
- **Mapa da exposição:** gravação em transação com `versao`; o segundo
  aparelho vê "outro aparelho alterou o mapa" em vez de sobrescrever.
  Peça girada redimensiona com o canto oposto parado.
- **Saldão:** reabrir é barrado se o produto já tem outro ativo.
- **Dashboard:** mensagem com botão Recarregar se os gráficos não baixam.

### O que ficou de fora, e por quê

- **Script do coletor (Apps Script):** resolvido em 30/12/2026, ver a
  seção seguinte.
- **Conferência de integridade do worker do pdf.js:** mexe na leitura de
  PDF e pede teste em navegador.
- **Id do lançamento importado sem sequencial:** mudar duplicaria o que já
  foi importado; ficou o aviso.
- **Cotações que já contaram a mesma nota duas vezes** pelo núcleo antigo
  não são desfeitas; só os casamentos novos respeitam a quantidade.

---

## 30/12/2026, segunda rodada: coletas, notas canceladas e Radar

### Script das coletas (Apps Script, projeto "Exportar NFe")

A cópia de trabalho fica em `amostras/` (fora do git) e é colada à mão no
editor. `amostras/teste-script/` tem um simulador (Drive, Firestore REST,
API do Espião e relógio falsos) para comparar duas versões do script
antes de colar.

- **Mesmo documento duas vezes no lote:** parcelas "2" e "02" da mesma
  nota viravam o mesmo documento e o Firestore recusava o lote inteiro,
  toda execução. O lote agora é fechado antes de repetir um documento e
  a parcela repetida ganha sufixo.
- **Limite de 6 minutos:** as cinco coletas dividem um prazo só (320 s);
  o que não coube fica para a execução seguinte.
- **Nota cancelada pelo fornecedor:** quando o Espião informa o
  cancelamento (ou a denegação), o script grava `status: "cancelada"`,
  `canceladaEm` e `canceladaOrigem` (`fornecedor` ou `denegada`) na nota
  que já está no app. Cada nota é marcada uma vez só: quem clicar em
  "Reativar" não vê a nota ser cancelada de novo.
- **Situação das coletas:** ao fim de cada execução o script grava
  `config/coletasStatus` = `{ rodouEm, etapas: { radar | historico |
  entradas | notas | nfse | frete: { nome, nivel, texto, em, desde } } }`.

### Aviso de coleta parada (Calculadora e Controle de Notas)

`App.vigiarColetas` lê `config/coletasStatus` ao entrar e de 10 em 10
minutos, e mostra uma faixa no alto da tela quando:

- o script não roda há mais de 100 minutos da janela de trabalho (segunda
  a sábado, 7h às 19h; domingo e madrugada não contam);
- uma etapa terminou com erro (credencial do Espião recusada, por exemplo);
- uma etapa está com aviso há mais de 1 hora (Radar e entradas avisam na
  hora, porque o script já espera antes de reclamar).

"Ocultar por hoje" vale para aquele conjunto de avisos, naquele navegador.
A regra é `App.avisosDasColetas` (pura, testada em `testes/helpers.js`).
Enquanto o script antigo estiver no editor o documento não existe e nada
aparece.

### Controle de Notas e NF-e Emitidas

- A lista de Canceladas mostra quem cancelou ("pelo fornecedor" ou
  "denegada pela SEFAZ") e avisa quando a nota já tinha entrada no
  sistema ou boleto pago. A aba NF-e Emitidas mostra o mesmo no selo.
- As regras do Firestore não mudaram: o navegador continua sem poder
  gravar `canceladaOrigem`, só o script.

### Radar: fornecedores ocultos

- Botão "🙈 Ocultar" na faixa de cada fornecedor. Os produtos dele saem
  das abas, dos contadores, dos valores e do Excel, para todos os
  usuários. Serve para fornecedor com quem a loja parou e para compra
  diária que não passa por quem olha o Radar.
- A lista fica em `config/radarParametros.fornecedoresOcultos` (gravada
  com `arrayUnion` / `arrayRemove`) e a comparação ignora acento e caixa.
- A busca continua achando os produtos, com o selo "fornecedor oculto".
  "🙈 Fornecedores ocultos (N)" lista todos e traz de volta.
- O `radar-nucleo.js` não mudou: a cópia do Apps Script continua valendo.

### Preço × venda: histórico por dia

Pergunta que a tela responde: a venda subiu quando o preço caiu? O app
não guardava passado (cada importação do Radar substitui a anterior), então
o script das coletas ganhou a etapa `historico` (`importarHistorico`):

- **Preço de tabela** (tabela CARTÃO): coluna "Preço Cartão" do
  `Compras_Radar.json`. O último preço de cada produto fica em
  `config/histPrecos`; quando o de hoje é diferente, a mudança entra em
  `config/histDia_AAAA-MM-DD`, campo `precos` = `{ codigo: [de, para] }`,
  com `precosDesde` = dia da leitura anterior. Funciona sem mudar nada
  na loja e não depende de o Radar automático estar ligado.
- **Venda do dia:** arquivo `Vendas_Dia.json`, que o programa do
  computador da loja precisa passar a gravar na mesma pasta do Drive
  (`{ geradoEm, periodoIni, periodoFim, registros, colunas: [Data,
  Codigo, Quantidade, Valor], linhas }`, só dias fechados, últimos 10
  dias). Cada dia vira `config/histDia_AAAA-MM-DD`, campo `vendas` =
  `{ codigo: [quantidade, valor] }`. Cada dia é regravado inteiro: dia
  perdido se conserta sozinho. Dia do período sem linha é dia sem venda
  (`{}`), diferente de dia sem dado (campo ausente). O mesmo arquivo com
  até 400 dias carrega o passado. O pedido para quem cuida do programa
  da loja está em `amostras/pedido-vendas-dia.txt`.
- `simularHistorico` não grava: diz as colunas que leu e o que faria.

A tela (`#PrecoVenda`, botão "📈 Preço × venda") lista cada mudança de
preço com a venda por dia antes e depois (7, 14 ou 28 dias de cada
lado), a variação na quantidade e no faturamento, e uma leitura ("preço
caiu, venda subiu"). O card de baixo mostra um produto semana a semana,
com o preço praticado (valor ÷ quantidade), e serve também para produto
sem mudança de tabela. As regras estão no cabeçalho do
`preco-venda-nucleo.js`. Sem regra nova no Firestore: tudo mora em
`config`, que já é leitura para quem está logado.

### O que ficou de fora

- **Recuperar notas antigas:** a coleta olha 10 dias para trás. Não foi
  feito porque não houve parada maior que isso; o aviso novo mostra se
  acontecer.
- **Preço × venda e falta de estoque:** a comparação não sabe se o produto
  ficou zerado em algum dos dias. Queda de venda por falta de estoque
  aparece como "venda caiu".

---

## Notas técnicas

- Os dois SDKs do Firebase convivem na calculadora: `compat` v10.14 para
  o Firestore e o modular v12.15 (carregado sob demanda) para o Gemini,
  que só existe na versão modular. Unificar exigiria transformar o script
  principal em módulo ESM, o que quebraria a abertura por `file://`.
  Ficou como está de propósito.
- O cache local do Firestore (`enablePersistence`) fica ligado: a segunda
  visita abre na hora e o app continua útil sem internet. Ele falha de
  propósito quando há outra aba aberta — não é erro, o app segue sem cache.
- O Controle de Notas usa `onSnapshot` em vez de `get()`: a tela se
  atualiza sozinha quando o Apps Script importa algo, e as visitas
  seguintes só pagam pelos documentos que mudaram.
- O widget de sugestão de busca do Google roda dentro de um `<iframe
  sandbox>`. É HTML de fora, e o Google exige exibi-lo — mas ele não
  precisa (nem deve) ter acesso ao Firestore nem ao resto da página.

---

## 31/12/2026: Radar, a compra vista pelo pagamento

- **Faixa do fornecedor**, nesta ordem: "📝 Criar cotação", "📋 Mostrar
  todos os produtos" (alterna com "🛒 Só a comprar"; vale por aba, na
  sessão), "🖨 Imprimir" e "🙈 Ocultar". Os produtos que "Mostrar todos"
  acrescenta usam o mesmo caminho dos "fora da aba" da busca: selo da
  situação e campo de reforço para levar à cotação; não entram no valor.
- **Imprimir** leva o que está na tela daquele fornecedor
  (`CompraNucleo.htmlImpressao`, `#relatorioImpressao`): código, produto,
  estoque, vendas/mês, cobertura, a caminho (pedido sem nota + faturado),
  sugestão e quantidade em branco.
- **Linha 💳 do pagamento** (`compra-nucleo.js`, novo): o prazo que mais se
  repete nos últimos 3 dias de compra (dia com menos de 10% do maior dia
  de compra do período não conta: é complemento ou amostra; "também usa" =
  o prazo mais comum do período, se for outro) e o mês de cada parcela se a
  sugestão fosse faturada hoje. Vermelho = o mês passa do limite do Painel
  (60% do objetivo), contando os boletos emitidos e os pedidos que ainda
  não têm nota (carteira em aberto e "Pedido feito", como se faturados
  hoje no prazo habitual). "Faturar a partir de" é o primeiro dia em que
  nenhuma parcela cai em mês vermelho. Mês sem objetivo não tem limite.
  Valores pelo custo da última compra, sem ST nem frete.
- **Marca própria com nota de outra fábrica:** "Cerbras (Cercamp)" e
  "Incenor (Isadora)" são fornecedores à parte. Nas telas de nota e
  pagamento quem separa é o produto da nota (`REGRAS_FORNECEDOR`,
  app-shared.js); no Radar, o nome no ERP (`CompraNucleo.separarMarcas`),
  com a mesma regra do dashboard de vendas. No Vendas x Compras a marca da
  regra vale enquanto ninguém vincular o rótulo. A cotação aberta pelo
  Radar leva o nome de quem emite a nota, com a marca entre parênteses: é
  por ele que a nota acha o pedido.
- **Só pisos** (`#rdSoPisos`): a caixa filtra o Radar inteiro (abas, totais,
  busca, impressão, Excel) pela classe do produto (`R.CLASSES_PISOS`). O
  relatório não traz grupo nem NCM. A escolha fica no navegador.
- **Baixo giro** deixou de ser "vendeu até N unidades": entra o produto cujo
  estoque antigo dá para mais de 180 dias no ritmo atual (`baixoGiroDias`),
  ou que não vende. Estoque antigo = estoque menos o que chegou há até 60
  dias (`baixoGiroCarencia`), pelas notas recebidas ou pela última compra.
  O valor parado é só o do estoque antigo. Os dois prazos estão na tela;
  `baixoGiroMax` gravado antes é ignorado.
- **Palete fechado** (`palete-nucleo.js`): em piso, revestimento e porcelanato
  a sugestão vira paletes inteiros. A tabela (`config/paletes`, botão
  "📦 Paletes") tem trecho do nome do fornecedor, formato, m² da caixa e
  caixas por palete; o m² do palete é calculado. O produto é achado pelo m²
  da caixa e pelo formato que estão no nome dele. "Arredondar o palete"
  (`paleteRegra`): mais próximo, no mínimo 1, ou sempre para cima. Se um
  palete só passa dos dias de baixo giro, o item sai de Comprar e vai para
  Conferir. Produto fora da tabela fica em m², com aviso. O reforço
  digitado também é ajustado para palete fechado.
- **Carga:** a tabela de paletes tem o peso bruto por m² (`kgM2`). A faixa do
  fornecedor soma o peso do que iria para a cotação (sugestões e reforço) e
  diz quanto falta para fechar a carreta (`cargaMaxT`, padrão 48 t). Item sem
  peso na tabela é contado à parte. O peso também sai na impressão e no Excel.
- **Fretes** (`frete-nucleo.js`, `config/fretes`, botão **🚚 Fretes**): como cada
  fornecedor cobra — por tonelada, fixo por viagem (com a carga da viagem) ou por
  m² —, por formato quando ele carrega em dois lugares. A faixa do fornecedor
  mostra uma linha por origem, com o valor do frete. O Apps Script copia as
  tabelas de paletes (peso) e de fretes para a planilha do dashboard todo dia.
- **Leitura:** `duplicatas` por `App.lerComDelta` (completa uma vez por dia
  em cada navegador, depois só o que mudou). Carrega depois da lista; se
  falhar, o Radar segue e só essa linha avisa.
- **Chegando / histórico** na ordem pedido, faturado, recebido, última
  compra. "Falta chegar" virou "falta faturar": é a parte sem nota.
- **Recebido** soma as notas (e linhas) do produto que entraram no mesmo
  dia; antes mostrava só a primeira. `movimentos[ean].recebido.notas`.
- `radar-nucleo.js` v=15 mudou só em `movimentos`, que a importação
  automática não usa: a cópia do Apps Script continua válida.
