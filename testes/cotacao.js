/*
  Regras da tela de cotacao que nao passam pelo nucleo de calculo, mas
  decidem QUAIS numeros chegam nele.

  normalizarCfg roda sem DOM: e' funcao pura, extraida do index.html.
  O resto sao travas de origem — a forma do codigo que garante que o
  campo escondido tambem some da tela, e que as escutas do Controle de
  Notas nao se multiplicam.
*/
const fs = require('fs');
const path = require('path');
const raiz = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, process.argv[2] || 'index.html'), 'utf8');
const notas = fs.readFileSync(path.join(raiz, 'controle-notas.html'), 'utf8');
const shared = fs.readFileSync(path.join(raiz, 'app-shared.js'), 'utf8');

function extrair(nome){
  const i = html.indexOf('function ' + nome + '(');
  if(i === -1) throw new Error('nao achei ' + nome + ' no index.html');
  let d = 0, j = html.indexOf('{', i);
  for(; j < html.length; j++){
    if(html[j] === '{') d++;
    else if(html[j] === '}'){ d--; if(d === 0) break; }
  }
  return html.slice(i, j + 1);
}

const normalizarCfg = new Function(extrair('normalizarCfg') + '\nreturn normalizarCfg;')();

let problemas = 0;
const ok = (m) => console.log('  [ok] ' + m);
const erro = (m) => { console.log('  [X] ' + m); problemas++; };

// ============================================================
// 1) O campo escondido nao entra na conta
// ============================================================

// Quem digitava 12% de credito sobre o frete e depois voltava para "Nao"
// continuava com o credito na conta: com custo 100 / frete 50 / ST 20%,
// o sugerido saia R$ 216,90 em vez de R$ 225,90, e a margem exibida
// (13,03%) discordava da Calculadora depois de salvar (11,20%).
let c = normalizarCfg({ pctCredFrete:'12', credIcmsFrete:0, comST:1, icmsCredito:'7', valorST:'20' });
if(c.pctCredFrete === '0') ok('credito de frete zerado quando o toggle esta em Nao');
else erro('credito de frete FANTASMA: pctCredFrete = ' + c.pctCredFrete);

c = normalizarCfg({ pctCredFrete:'12', credIcmsFrete:1, comST:1, icmsCredito:'7', valorST:'20' });
if(c.pctCredFrete === '12') ok('credito de frete preservado quando o toggle esta em Sim');
else erro('credito de frete sumiu com o toggle em Sim: ' + c.pctCredFrete);

// Com ST o ICMS de credito nao existe; sem ST o valor de ST nao existe.
c = normalizarCfg({ pctCredFrete:'0', credIcmsFrete:0, comST:1, icmsCredito:'7', valorST:'20' });
if(c.icmsCredito === '0' && c.valorST === '20') ok('com ST: zera o ICMS de credito, mantem o valor de ST');
else erro('com ST deu icmsCredito=' + c.icmsCredito + ' valorST=' + c.valorST);

c = normalizarCfg({ pctCredFrete:'0', credIcmsFrete:0, comST:0, icmsCredito:'7', valorST:'20' });
if(c.valorST === '0' && c.icmsCredito === '7') ok('sem ST: zera o valor de ST, mantem o ICMS de credito');
else erro('sem ST deu valorST=' + c.valorST + ' icmsCredito=' + c.icmsCredito);

// As duas telas precisam passar por ela — se uma escapar, so' aquela
// volta a somar o campo escondido, e em silencio.
const compacto = html.replace(/\s+/g, ' ');
['coletarConfigLote', 'configIndividual'].forEach(fn => {
  if(new RegExp('function ' + fn + '\\(\\)\\{ return normalizarCfg\\(').test(compacto)){
    ok(fn + '() passa por normalizarCfg');
  } else {
    erro(fn + '() nao passa por normalizarCfg');
  }
});

// configIndividual precisa LER o toggle, senao normalizarCfg recebe
// credIcmsFrete undefined e zera o credito sempre — inclusive com o
// toggle em Sim.
if(/credIcmsFrete: parseInt\(\$\('indCredIcmsFrete'\)\.value,10\)/.test(compacto)){
  ok('configIndividual() le o toggle de credito de frete');
} else {
  erro('configIndividual() nao le indCredIcmsFrete — o credito seria zerado sempre');
}

// E o campo tem que sumir da tela junto, senao o usuario ve 12% escrito
// e um preco que nao usa esse 12%.
[['lotePctCredFrete','lote'], ['indPctCredFrete','individual']].forEach(([id, tela]) => {
  if(new RegExp("\\$\\('" + id + "'\\)\\.value = ''").test(compacto)){
    ok('o campo escondido e limpo na tela (' + tela + ')');
  } else {
    erro('o campo de credito nao e limpo na tela (' + tela + ')');
  }
});

// ============================================================
// 2) A margem do historico e' a mesma da cotacao
// ============================================================

// O historico so' conhece o custo negociado; frete, ST, IPI e avarias
// vem da ficha em Produtos salvos. Zerando tudo isso, como antes, um
// item de custo 100 / frete 10 / ST 20% vendido a 173,90 aparecia com
// 25,45% aqui e 13,18% na cotacao.
const nucleo = require(path.join(raiz, 'calculo-nucleo.js'));
const fichaExemplo = {
  custoNFe:100, frete:10, pctCredFrete:0, valorST:20, icmsCredito:0, ipi:0.65,
  custoFinanceiroPct:0, avariasPct:1.5, bonificacao:0, tipoBonificacao:0,
  comST:1, prejuizoContabil:0, venda:0
};
const vendaExemplo = nucleo.arredondarNovanta(nucleo.precoParaMargem(fichaExemplo, 0.13));
const margemCotacao = nucleo.computeCalc(Object.assign({}, fichaExemplo, { venda: vendaExemplo })).margem;
const margemComFicha = nucleo.computeCalc(Object.assign({}, fichaExemplo, {
  custoNFe: 100, venda: vendaExemplo, prejuizoContabil: 0
})).margem;
const margemSemFicha = nucleo.computeCalc({
  custoNFe:100, frete:0, pctCredFrete:0, valorST:0, icmsCredito:0, ipi:0,
  custoFinanceiroPct:0, avariasPct:0, bonificacao:0, tipoBonificacao:0,
  venda: vendaExemplo, comST:1, prejuizoContabil:0
}).margem;

if(Math.abs(margemCotacao - margemComFicha) < 1e-12){
  ok('com a ficha, a margem do historico e a mesma da cotacao (' +
     (margemCotacao * 100).toFixed(2) + '%)');
} else {
  erro('a margem diverge: cotacao ' + margemCotacao + ' vs historico ' + margemComFicha);
}
if(margemSemFicha > margemComFicha + 0.05){
  ok('sem ficha o numero sai bem maior — por isso a celula marca com "*"');
} else {
  erro('o exemplo perdeu o efeito: sem ficha deu ' + margemSemFicha + ', com ficha ' + margemComFicha);
}

// E a tela precisa mesmo LER a ficha, nao so' chamar computeCalc.
if(/const ficha = fichaDoProduto\(it\.produto, it\.codigo\);/.test(compacto)){
  ok('o historico busca a ficha do produto');
} else {
  erro('o historico nao busca a ficha (fichaDoProduto)');
}
if(/computeCalc\(Object\.assign\(\{\}, ficha \? ficha\.cfg : CFG_SO_PRODUTO, \{ custoNFe: it\.precoRecebido, venda: precoVenda/.test(compacto)){
  ok('o historico aplica a cfg da ficha sobre o custo desta cotacao');
} else {
  erro('o historico nao aplica a cfg da ficha — a margem volta a sair inflada');
}
// Os indices precisam carregar a cfg junto, senao ficha.cfg vem vazia.
if(/vendaPorProduto = new Map\(comVenda\.map\(p => \[p\.nome, \{ venda: p\.r\.venda, cfg: p\.cfg \}\]\)\)/.test(compacto) &&
   /vendaPorCodigo\.set\(cod, \{ venda: p\.r\.venda, cfg: p\.cfg \}\)/.test(compacto)){
  ok('os indices de Produtos salvos carregam a cfg da ficha');
} else {
  erro('os indices guardam so o preco — ficha.cfg chegaria indefinida');
}

// O selo "✓ por código" le a ficha do indice — que guarda um OBJETO
// { venda, cfg }. Comparar o objeto com "> 0" dava sempre false: o selo
// nunca aparecia e todo casamento seguro era rebaixado a "≈ por nome".
if(!/vendaPorCodigo\.get\([^)]*\) > 0/.test(compacto)){
  ok('o selo "por código" nao compara a ficha (objeto) com numero');
} else {
  erro('vendaPorCodigo.get(...) > 0 voltou — o selo "por código" nunca aparece');
}

// ============================================================
// 2b) A chave do produto: ida e volta
// ============================================================

// Estas duas viraram funcao numa limpeza, e a substituicao por texto
// trocou o corpo da propria definicao pelo nome dela — chaveDoProduto
// passou a chamar a si mesma, e todo "Salvar produto" estourava a pilha.
//
// Nenhum teste pegou porque nenhum teste CHAMAVA a funcao: a carga em
// DOM so' executa o arquivo, e executar a definicao de uma arrow
// function nao dispara a recursao. Nao basta o codigo carregar: tem que
// rodar com dado de verdade.
const defsChave = ['chaveDoProduto', 'nomeDaChave'].map(n => {
  const m = html.match(new RegExp('const ' + n + ' = [^\\n]+'));
  if(!m) throw new Error('nao achei a definicao de ' + n);
  return m[0];
});
const chaves = new Function(defsChave.join('\n') + '\nreturn { chaveDoProduto, nomeDaChave };')();

[
  'Porcelanato Onyx 60x60',
  'TELHA 2,44M x 1,10',
  'Produto com / barra e % porcento',
  'Acentuacao: ACAO',
  'aspas "duplas" e \'simples\''
].forEach(nome => {
  let chave, volta, estourou = null;
  try {
    chave = chaves.chaveDoProduto(nome);
    volta = chaves.nomeDaChave(chave);
  } catch(e) { estourou = e.message; }

  if(estourou){
    erro('chaveDoProduto/nomeDaChave estourou em "' + nome + '": ' + estourou);
  } else if(!chave.startsWith('calc:')){
    erro('a chave nao comeca com o prefixo: ' + chave);
  } else if(volta !== nome){
    erro('ida e volta perdeu o nome: "' + nome + '" -> "' + chave + '" -> "' + volta + '"');
  } else {
    ok('chave ida e volta: "' + nome.slice(0, 28) + (nome.length > 28 ? '...' : '') + '"');
  }
});

// A chave vira id de documento no Firestore: "/" separaria caminho.
if(chaves.chaveDoProduto('a/b').indexOf('/') === -1){
  ok('a barra e codificada — id de documento valido no Firestore');
} else {
  erro('a chave manteve "/", que o Firestore leria como caminho');
}

// ============================================================
// 3) A ficha gravada tambem e' normalizada na LEITURA
// ============================================================

// Fichas salvas antes de normalizarCfg existir podem ter um percentual
// de credito de frete guardado com o toggle em "Nao". A Calculadora
// zera o campo ao abrir a ficha (onToggleChange), entao sem normalizar
// na leitura a mesma ficha rendia 14,85% na lista de Produtos salvos e
// 13,10% depois de aberta — e agora tambem no historico, que passou a
// usar essa configuracao.
const dadosParaCalculo = new Function('toNum', extrair('dadosParaCalculo') + '\nreturn dadosParaCalculo;')
  (v => { const x = parseFloat(v); return isNaN(x) ? 0 : x; });

let d = dadosParaCalculo({ pctCredFrete:'12', valorST:'20', icmsCredito:'7',
  toggles:{ credIcmsFrete:0, comST:1 } });
if(d.pctCredFrete === 0) ok('ficha gravada com credito de frete e toggle em Nao: credito ignorado');
else erro('a leitura da ficha manteve o credito fantasma: ' + d.pctCredFrete);
if(d.icmsCredito === 0 && d.valorST === 20) ok('ficha com ST: le o valor de ST, ignora o ICMS de credito');
else erro('ficha com ST leu icmsCredito=' + d.icmsCredito + ' valorST=' + d.valorST);

d = dadosParaCalculo({ pctCredFrete:'12', valorST:'20', icmsCredito:'7',
  toggles:{ credIcmsFrete:1, comST:0 } });
if(d.pctCredFrete === 12) ok('ficha com o toggle em Sim: credito preservado');
else erro('ficha com o toggle em Sim perdeu o credito: ' + d.pctCredFrete);
if(d.valorST === 0 && d.icmsCredito === 7) ok('ficha sem ST: le o ICMS de credito, ignora o valor de ST');
else erro('ficha sem ST leu valorST=' + d.valorST + ' icmsCredito=' + d.icmsCredito);

// ============================================================
// 4) Uma ponte so' entre a tela e a formula
// ============================================================

// O mapeamento cfg -> nucleo estava copiado em quatro lugares (nucleo,
// margem do lote, margem do individual, coluna do historico). Bastava
// um deles esquecer um campo para aquela tela discordar das outras.
const mapeado = nucleo.valoresParaCalculo(100, {
  frete:'10', pctCredFrete:'12', valorST:'20', icmsCredito:'7', ipi:'0.65',
  custoFinanceiroPct:'2', avariasPct:'1.5', bonificacao:'3',
  tipoBonificacao:1, comST:0
}, 250);
const esperado = {
  custoNFe:100, frete:10, pctCredFrete:12, valorST:20, icmsCredito:7, ipi:0.65,
  custoFinanceiroPct:2, avariasPct:1.5, bonificacao:3, tipoBonificacao:1,
  venda:250, comST:0, prejuizoContabil:0
};
const errados = Object.keys(esperado).filter(k => mapeado[k] !== esperado[k]);
if(errados.length === 0) ok('valoresParaCalculo mapeia os 13 campos que computeCoeficientes le');
else erro('valoresParaCalculo perdeu/torceu: ' + errados.join(', '));

// E as telas precisam usar a ponte, nao remontar o objeto na mao.
const copias = (compacto.match(/custoFinanceiroPct: toNum\(cfg\.custoFinanceiroPct\)/g) || []).length;
if(copias === 0) ok('nenhuma tela remonta o objeto do nucleo por conta propria');
else erro(copias + ' copia(s) do mapeamento cfg -> nucleo sobraram no index.html');

// ============================================================
// 5) A tabela do lote e' chaveada por indice, nao por nome
// ============================================================

// Numa cotacao com dois itens de mesmo nome, a chave por nome fazia as
// duas linhas apontarem para a mesma celula e para o mesmo objeto: a
// segunda nunca recebia margem, e digitar nela alterava a primeira.
// Precisa mirar SO' o card da cotacao. "data-produto-acao" e
// "dataset.produtoNome" sao da lista de Produtos salvos, onde chavear
// pelo nome e' o certo — ali o nome E' a chave do registro.
if(!/data-produto=/.test(compacto) && !/dataset\.produto\b/.test(compacto)){
  ok('as linhas do card de produtos sao chaveadas por indice');
} else {
  erro('ainda ha celula do card de produtos chaveada pelo nome do produto');
}

// ============================================================
// 6) Barra de conta e escutas: nada se multiplica
// ============================================================

if(/container\.dataset\.contaMontada/.test(shared.replace(/\s+/g, ' '))){
  ok('montarBarraConta e idempotente');
} else {
  erro('montarBarraConta sem guarda — cada reconexao acrescenta outro botao Sair');
}

const cn = notas.replace(/\s+/g, ' ');
if(/function escutarColecoes\(\)\{ [^}]*pararEscutas\(\);/.test(cn)){
  ok('escutarColecoes cancela as escutas anteriores antes de abrir novas');
} else {
  erro('escutarColecoes nao cancela as anteriores — as assinaturas se somam');
}
if(/var iniciando = false;/.test(cn) && /function iniciar\(\)\{ if\(iniciando\) return;/.test(cn)){
  ok('iniciar() tem guarda de reentrancia');
} else {
  erro('iniciar() sem guarda — quatro consultas falhando disparam quatro inicializacoes');
}
if(/\}\)\.then\(function\(\)\{ iniciando = false; \}\);/.test(cn)){
  ok('a guarda de iniciar() e liberada no fim da cadeia');
} else {
  erro('a guarda de iniciar() nunca e liberada — uma falha travaria o app para sempre');
}

// NF-e Emitidas ao vivo (05/10/2026): o estado vem de UMA escuta, os
// itens do cache + ultimos dias, e a escuta anterior e' cancelada
// antes de abrir outra.
const ix = html.replace(/\s+/g, ' ');
if(/function escutarEstadoNotas\(corteISO\)\{ if\(pararEscutaNotas\)\{ pararEscutaNotas\(\); pararEscutaNotas = null; \}/.test(ix)){
  ok('escutarEstadoNotas cancela a escuta anterior antes de abrir outra');
} else {
  erro('escutarEstadoNotas nao cancela a anterior — cada Recarregar somaria uma escuta');
}
if(/const consulta = colNotas\.where\('dataEmissao', '>=', corteISO\);/.test(ix) &&
   (ix.match(/consulta\.onSnapshot\(/g) || []).length === 1 && /consultas: \[consulta\], delta: colNotas/.test(ix) &&
   !/where\('dataEmissao', '>=', corteISO\)\.get\(\)/.test(ix)){
  ok('o estado das notas emitidas e uma escuta ao vivo (nao um get por sessao)');
} else {
  erro('o estado das notas emitidas voltou a ser lido uma vez so — a aba fica parada no tempo');
}
if(/App\.lerFaixaComCache\(\{ col: firestoreDb\.collection\('itensNotas'\)/.test(ix) &&
   !/collection\('itensNotas'\)\.where\('dataEmissao', '>=', corteISO\)\.get\(\)/.test(ix)){
  ok('os itens das notas vem do cache do navegador + ultimos dias');
} else {
  erro('os itens das notas voltaram a ser lidos inteiros do servidor a cada abertura');
}
// Recarregar com uma carga em voo entra numa fila de UMA vaga e a trava
// so' e' solta por quem a pos. Antes o .then da 1a carga zerava a
// variavel com a recarga ja' encadeada nela: durante a recarga nao havia
// trava, e um terceiro pedido abria outra carga (duas escutas vivas).
if(/if\(notasEmitidasCache && pararEscutaNotas && !forcar\)/.test(ix) &&
   /if\(cargaNotasEmAndamento\)\{[^}]*if\(forcar && !cargaAtualForcada\) recargaNaFila = true; return cargaNotasEmAndamento; \}/.test(ix) &&
   /while\(recargaNaFila\)\{ recargaNaFila = false; cargaAtualForcada = true; await baixarNotasEmitidas\(true\); \}/.test(ix) &&
   /if\(cargaNotasEmAndamento === carga\) cargaNotasEmAndamento = null;/.test(ix) &&
   !/\.then\(\(\) => \{ cargaNotasEmAndamento = null; \}\)/.test(ix)){
  ok('reabrir a aba so reaproveita a memoria com a escuta viva; cargas simultaneas viram uma, e a recarga pedida no meio roda depois (uma vez)');
} else {
  erro('carregarNotasEmitidas sem as guardas de escuta viva / carga unica / fila de recarga');
}

// ============================================================
// Cotacao: UM ponto de gravacao, por transacao
// ============================================================
// Toda mudanca numa cotacao existente passa por gravarCotacao (le o
// documento fresco, aplica, grava). Um update/set direto com o array
// `itens` tirado da copia em memoria apaga o que outra maquina — ou a
// sincronizacao com as notas — gravou no meio tempo.
if(/async function gravarCotacao\(id, mudar\)\{/.test(ix) && /db\.runTransaction\(async tx => \{ const snap = await tx\.get\(ref\);/.test(ix) &&
   /const campos = mudar\(fresco\); if\(!campos\) return \{ gravou: false, doc: fresco \}; tx\.update\(ref, campos\);/.test(ix)){
  ok('gravarCotacao le o documento fresco dentro da transacao antes de gravar');
} else {
  erro('gravarCotacao nao esta mais no formato transacao: ler fresco -> mudar -> gravar');
}
{
  const diretas = ix.match(/collection\('cotacoes'\)\.doc\([^)]*\)\.(update|set)\(/g) || [];
  if(diretas.length === 0) ok('nenhuma tela grava cotacao por update/set direto (so por gravarCotacao; criar e excluir a parte)');
  else erro(diretas.length + ' gravacao(oes) direta(s) em cotacoes escapando de gravarCotacao: ' + diretas.join(' | '));
  const usos = (ix.match(/gravarCotacao\(/g) || []).length;
  if(usos >= 6) ok('gravarCotacao e usado pelos pontos de gravacao (Pedido feito, Comparar, vinculo, edicao, sincronizacao)');
  else erro('gravarCotacao so aparece ' + usos + ' vez(es) — algum ponto de gravacao saiu dele');
}
// A regra do status (e da data do pedido) mora no radar-nucleo: a tela
// nao escreve `.status =` na mao em item de cotacao.
if(!/\]\.status = /.test(ix) && !/it\.status = 'transito'/.test(ix) && /R\.mudarStatusItem\(/.test(ix)){
  ok('o status do item muda por R.mudarStatusItem (nenhuma atribuicao direta sobrou)');
} else {
  erro('ha atribuicao direta de status de item no index.html — a regra do pedidoEm volta a ter copia');
}
// "Marcar todos como faturado" so' avanca: recebido continua recebido.
if(/R\.mudarStatusItem\(it, 'transito', App\.hojeISO\(\), \{ soAvancar: true \}\)/.test(ix)){
  ok('"todos como faturado" usa soAvancar (nunca rebaixa item recebido)');
} else {
  erro('"todos como faturado" perdeu o soAvancar — volta a rebaixar item recebido');
}
// O Radar nao calcula com carga que falhou.
if(/if\(historicoOk === false\) throw new Error\(/.test(ix) && /if\(!notasEmitidasCache \|\| notasEmitidasErro\)\{ throw new Error\(/.test(ix)){
  ok('o Radar para com erro quando as cotacoes ou as notas nao carregam (nao calcula com zero)');
} else {
  erro('o Radar voltou a calcular sem conferir se cotacoes e notas carregaram');
}
// PDF de fornecedor e' arquivo de fora: sem eval no pdf.js (CVE-2024-4367).
if(/pdfjsLib\.getDocument\(\{ data: buf, isEvalSupported: false \}\)/.test(ix) && !/getDocument\(\{data: buf\}\)/.test(ix)){
  ok('pdf.js abre o PDF com isEvalSupported: false');
} else {
  erro('pdfjsLib.getDocument sem isEvalSupported: false');
}

// ============================================================
// Auditoria de 11/11/2026 (index.html, parte 1): travas de origem
// ============================================================
const corpo = (nome) => extrair(nome).replace(/\s+/g, ' ');

// Erro de LEITURA da ficha nao e' "produto novo": a leitura fica fora do
// try, e produto que a lista conhece sem ficha lida aborta a gravacao.
{
  const g = corpo('gravarPrecoVenda');
  if(!/try\{ const res = await storageGet/.test(g) && /const res = await storageGet\(key\);/.test(g) &&
     /if\(salvo && !\(res && res\.value\)\)\{ throw new Error\(/.test(g)){
    ok('gravarPrecoVenda: falha de leitura sobe; produto existente sem ficha lida nao e recriado por cima');
  } else {
    erro('gravarPrecoVenda voltou a engolir o erro de leitura (a ficha seria sobrescrita com a config do lote)');
  }
}
// Com o Firestore configurado, o teste de conexao que falha NAO rebaixa
// para o armazenamento local.
{
  const t = corpo('testarConexaoFirebase');
  if(/if\(firestoreDb\)\{ storageBackend = 'firebase'; atualizarStatusArmazenamento\(\); \} else \{ rebaixarBackend\(\); \}/.test(t)){
    ok('testarConexaoFirebase: falha com banco configurado mantem o backend firebase');
  } else {
    erro('testarConexaoFirebase voltou a rebaixar para o navegador com o banco configurado');
  }
}
// Desconectar pergunta antes e tem caminho de volta.
if(/\$\('firebaseClearBtn'\)\.addEventListener\('click', async \(\)=>\{ const ok = await App\.confirmar\(/.test(ix) &&
   /\$\('geminiClearBtn'\)\.addEventListener\('click', async \(\)=>\{[^}]*const ok = await App\.confirmar\(/.test(ix) &&
   /localStorage\.removeItem\(FIREBASE_CONFIG_KEY\)/.test(ix) && /localStorage\.removeItem\(RECAPTCHA_KEY\)/.test(ix) &&
   /id="firebasePadraoBtn"/.test(html) && /id="geminiPadraoBtn"/.test(html)){
  ok('Desconectar (Firebase e Gemini) confirma antes, e "usar padrao" apaga a escolha gravada');
} else {
  erro('Desconectar sem confirmacao ou sem o caminho de volta para a configuracao padrao');
}
// O texto nao afirma o que nao foi testado.
if(!/Gemini conectado/.test(html)) ok('a tela nao diz "Gemini conectado" sem ter testado a chave');
else erro('voltou o "✓ Gemini conectado": a Site Key so e testada na primeira chamada');
// Campo ausente na ficha limpa o formulario (nao herda o do produto anterior).
if(!/if\(data\[id\] !== undefined\) \$\(id\)\.value = data\[id\];/.test(ix) &&
   /\$\(id\)\.value = \(data\[id\] !== undefined && data\[id\] !== null\) \? data\[id\] : '';/.test(corpo('preencherForm'))){
  ok('preencherForm limpa o campo que a ficha nao tem');
} else {
  erro('preencherForm voltou a pular campo ausente (ficha antiga herda o codigo do produto anterior)');
}
// Pesquisa em lote: salvar nunca duplica; sair da tela para; resposta
// atrasada do "refazer" nao cai em outro pedido.
if((ix.match(/collection\('concorrentes'\)\.add\(/g) || []).length === 1 &&
   /if\(!it\.docId\) it\.docId = col\.doc\(\)\.id; const ref = col\.doc\(it\.docId\);/.test(ix) && /ref\.set\(dados\)/.test(ix)){
  ok('"Salvar estas pesquisas" regrava o documento do item (docId) — so a busca individual usa add()');
} else {
  erro('"Salvar estas pesquisas" voltou a criar documento novo a cada clique');
}
if(/pararLoteAoSairDaTela\(nome\); \}/.test(ix) &&
   /if\(nome !== 'PesquisaLote' && loteRodando\) loteParar = true;/.test(corpo('pararLoteAoSairDaTela')) &&
   /id="continuarLoteBtn"/.test(html) && /ConcorrentesNucleo\.produtoPesquisado\(/.test(corpo('atualizarBotaoContinuar'))){
  ok('sair da tela do lote para a varredura; "Continuar" pesquisa so o que falta');
} else {
  erro('a varredura em lote voltou a rodar fora da tela, ou perdeu o "Continuar"');
}
if(!/loteItens\[f\.idx\]\.porLoja\[f\.lojaIdx\] = /.test(ix) &&
   /const itemF = loteItens\[f\.idx\]; if\(!itemF\) continue;/.test(ix) &&
   /itemF\.porLoja\[f\.lojaIdx\] = resultado; if\(meuToken !== loteExecToken\) break;/.test(ix)){
  ok('"Refazer as sem resultado" grava no item capturado antes do await e confere o token depois');
} else {
  erro('"Refazer as sem resultado" voltou a gravar por indice em loteItens depois do await');
}
// O menor preco e' o do nucleo, nos tres pontos que tinham copia.
if(!/r\.preco < menorPreco/.test(ix) && !/r\.preco < menor\)/.test(ix) && !/r\.preco < m\)/.test(ix) &&
   (ix.match(/ConcorrentesNucleo\.menorConcorrente\(/g) || []).length >= 6){
  ok('menor preco: lote, comparacoes salvas e pesquisas do pedido usam ConcorrentesNucleo.menorConcorrente');
} else {
  erro('ha copia da regra do menor preco no index.html (o nucleo ignora erro e preco zerado; a copia nao)');
}
// Painel por fabricante hidrata pelo preco do catalogo gravado no documento.
if(/precoCatalogoCent: \(loteOrigemPlanilha && it\.codigo && precoCatalogo\[it\.codigo\] != null\) \? precoCatalogo\[it\.codigo\] : null/.test(ix) &&
   /const refCent = ConcorrentesNucleo\.precoReferenciaCent\(d, daPlanilha\);/.test(ix)){
  ok('a pesquisa de planilha grava precoCatalogoCent e o painel se reidrata por ele');
} else {
  erro('o painel por fabricante voltou a hidratar pelo "Nosso preco" editavel (gera "preco mudou" falso)');
}
// Aba Concorrentes: a lista salva e a consulta por fabricante nao sao
// relidas a cada entrada / clique.
if(/if\(!forcar && concorrentesDocsCache && concorrentesDocsDb === firestoreDb\)\{ renderHistoricoConcorrentes\(\); return; \}/.test(ix) &&
   /let docsFab = pesquisasPorFabricante\.get\(fabricanteAberto\); if\(!docsFab\)\{/.test(ix)){
  ok('comparacoes salvas e "ultima pesquisa" do fabricante reaproveitam o que ja foi lido na sessao');
} else {
  erro('a aba Concorrentes voltou a reler o Firestore a cada entrada/clique');
}
// Previsao de entrega: digitar o ano nao grava 0002-...
{
  const previsaoPlausivel = new Function(extrair('previsaoPlausivel') + '\nreturn previsaoPlausivel;')();
  const casos = [['2026-11-20', true], ['2020-01-01', true], ['0002-11-20', false], ['0202-11-20', false],
                 ['2019-12-31', false], ['20266-01-01', false], ['', false], [null, false], ['20/11/2026', false]];
  const errados = casos.filter(c => previsaoPlausivel(c[0]) !== c[1]);
  if(!errados.length) ok('previsaoPlausivel: so data aaaa-mm-dd com ano de 2020 a 2099 (0002/0202 sao digitacao em andamento)');
  else erro('previsaoPlausivel errou em: ' + errados.map(c => JSON.stringify(c[0])).join(', '));
  if(/if\(valor !== null && !previsaoPlausivel\(valor\)\) return; const antes = notasInfoPorChave\[chave\] \|\| \{\}; inp\.disabled = true;/.test(ix)){
    ok('a previsao de entrega so e gravada (e o campo travado) com data plausivel ou campo limpo');
  } else {
    erro('a previsao de entrega voltou a ser gravada no primeiro change (digitar o ano grava 0002-...)');
  }
}

// ============================================================
// Recebimento derivado do vinculo cotacao <-> NF-e
// ============================================================
// O selo NUNCA e' gravado: deriva das notas vinculadas na hora de
// exibir. Regras travadas: sem vinculo -> null (ausencia de vinculo
// nao e' "nao recebida"); "recebida" exige TODAS com noSistema true;
// nota vinculada sem documento carregado conta como nao recebida —
// o selo nao sai por falta de dado.

const statusRecebimentoCotacao = new Function(
  extrair('statusRecebimentoCotacao') + '\nreturn statusRecebimentoCotacao;')();

const eqRec = (t, a, b) => {
  const va = JSON.stringify(a), vb = JSON.stringify(b);
  va === vb ? ok(t) : erro(t + ' — esperava ' + vb + ', veio ' + va);
};

const estado = {
  'chave-ok-1': { noSistema: true },
  'chave-ok-2': { noSistema: true },
  'chave-pendente': { noSistema: false },
  'chave-sem-flag': {}
};

eqRec('sem vinculo -> null (sem selo, nao "nao recebida")',
  statusRecebimentoCotacao([], estado), null);
eqRec('vinculo ausente (undefined) tambem -> null',
  statusRecebimentoCotacao(undefined, estado), null);
eqRec('todas as vinculadas no ERP -> recebida completa',
  statusRecebimentoCotacao(['chave-ok-1', 'chave-ok-2'], estado),
  { total: 2, recebidas: 2, completa: true });
eqRec('parte no ERP -> parcial, nunca completa',
  statusRecebimentoCotacao(['chave-ok-1', 'chave-pendente'], estado),
  { total: 2, recebidas: 1, completa: false });
eqRec('noSistema ausente no doc conta como NAO recebida',
  statusRecebimentoCotacao(['chave-sem-flag'], estado),
  { total: 1, recebidas: 0, completa: false });
eqRec('nota vinculada sem documento carregado nao vira "recebida"',
  statusRecebimentoCotacao(['chave-que-nao-veio'], estado),
  { total: 1, recebidas: 0, completa: false });

// ── Auditoria externa de 11/11/2026 — salvar pelo Modo Lote / Individual ──
// A ficha gravada parte da que JA' existe: o que a cotacao nao sabe
// (codigo, prejuizo contabil, campos extras) nao pode sumir.
{
  const f = new Function(extrair('normalizarCodigo') + '\n' + extrair('fichaSobreExistente') + '\nreturn fichaSobreExistente;')();
  const existente = { produto: 'TELHA', codigo: 'A10', codigoFornecedor: 'F-9', fornecedor: 'Forn', frete: '5', campoExtra: 'x',
    toggles: { comST: 1, credIcmsFrete: 0, prejuizoContabil: 1, tipoBonificacao: 0 } };
  const nova = { produto: 'TELHA', codigo: '', codigoFornecedor: '', fornecedor: '', frete: '8', venda: '99',
    toggles: { comST: 0, credIcmsFrete: 1, prejuizoContabil: 0, tipoBonificacao: 1 } };
  const r = f(nova, existente);
  eqRec('linha sem codigo (casou pelo nome) NAO apaga o codigo nem o do fornecedor da ficha', [r.codigo, r.codigoFornecedor], ['A10', 'F-9']);
  eqRec('o prejuizo contabil da ficha e preservado; os outros toggles sao os da cotacao',
    r.toggles, { comST: 0, credIcmsFrete: 1, prejuizoContabil: 1, tipoBonificacao: 1 });
  eqRec('o que a cotacao configurou vale (frete, venda); campo que so a ficha tem continua; fornecedor em branco nao apaga',
    [r.frete, r.venda, r.campoExtra, r.fornecedor], ['8', '99', 'x', 'Forn']);
  eqRec('codigo ja preenchido nao e trocado pelo da planilha (quem manda e a ficha)', f(Object.assign({}, nova, { codigo: 'B20' }), existente).codigo, 'A10');
  eqRec('ficha sem codigo ganha o da cotacao', f(Object.assign({}, nova, { codigo: 'B20' }), Object.assign({}, existente, { codigo: '' })).codigo, 'B20');
  eqRec('produto novo: a ficha e a da cotacao, sem mexer', f(nova, null), nova);

  const trecho = (id, n) => { const i = html.indexOf("$('" + id + "').addEventListener"); return i === -1 ? '' : html.slice(i, i + n); };
  const ind = trecho('salvarIndividualBtn', 5000), lote = trecho('salvarLoteBtn', 7000);
  eqRec('Modo Individual: grava a configuracao NORMALIZADA (a mesma da previa), le a ficha antes e nao le campo oculto direto',
    [/configIndividual\(\)/.test(ind), /lerFichaParaRegravar\(/.test(ind), /fichaSobreExistente\(/.test(ind), /\$\('indValorST'\)\.value/.test(ind)], [true, true, true, false]);
  eqRec('Modo Lote: le a ficha antes de regravar, preserva pelo fichaSobreExistente e avisa dos ja cadastrados',
    [/lerFichaParaRegravar\(/.test(lote), /fichaSobreExistente\(/.test(lote), /jaCadastrados/.test(lote)], [true, true, true]);
  eqRec('Radar "Desfazer": nada de caminho com ponto montado a partir do codigo do produto', /\['pedidos\.' \+/.test(html), false);
  eqRec('Historico: a margem nao forca mais prejuizoContabil: 0 por cima da ficha',
    /venda: precoVenda, prejuizoContabil: 0/.test(html), false);
}

// ============================================================
// Auditoria de 30/12/2026 (index.html)
// ============================================================
{
  const RN = require(path.join(raiz, 'radar-nucleo.js'));

  // ── 1) Rebaixar o status na "Edição completa" vale ──
  // R.mudarStatusItem poe em nfeRecusadas a nota que o item largou; a tela
  // de edicao nao lia nem gravava o campo, e a sincronizacao seguinte
  // casava a mesma nota de novo (o item voltava a "em transito").
  const itemDaCotacaoParaSalvar = new Function(extrair('itemDaCotacaoParaSalvar') + '\nreturn itemDaCotacaoParaSalvar;')();
  // A linha da tela a partir do item gravado: os mesmos campos que
  // carregarCotacaoParaEdicao monta (a trava de origem abaixo garante que
  // a funcao de verdade tambem le o nfeRecusadas).
  const linhaDaTela = (it, posicao) => ({
    origemIdx: posicao, codigo: it.codigo || '', produtoEsperado: it.produto || '',
    quantidadeEsperada: it.quantidadeEsperada != null ? it.quantidadeEsperada : null, precoEsperado: null,
    produtoRecebido: null, quantidadeRecebida: null, precoRecebido: it.precoRecebido != null ? it.precoRecebido : null,
    codigoRecebido: it.codigoRecebido || '', status: it.status || 'negociacao', pedidoEm: it.pedidoEm || null,
    faturadoEm: it.faturadoEm || null, recebidoEm: it.recebidoEm || null, chaveNfe: it.chaveNfe || null,
    numeroNfe: it.numeroNfe || null, qtdNfe: it.qtdNfe != null ? it.qtdNfe : null, casadoPor: it.casadoPor || null,
    notasNfe: it.notasNfe || null, parcial: it.parcial || null, precoNfe: it.precoNfe != null ? it.precoNfe : null,
    nfeRecusadas: it.nfeRecusadas || null, flags: []
  });
  const notasNf = [{ chave: 'X', numero: '10', dataEmissao: '2026-12-10', nomeEmitente: 'CERAMICA ABC LTDA',
    itens: [{ codigo: 'F1', ean: '789', descricao: 'PISO 60X60', qtd: 100, vUnit: 20 }] }];
  const estadoNf = { X: { noSistema: false } };
  let cot = { id: 'c1', fornecedor: 'Ceramica ABC', data: '2026-12-01', chavesNfe: [],
    itens: [{ codigo: 'P1', produto: 'PISO 60X60', quantidadeEsperada: 100, precoRecebido: 20, codigoRecebido: 'F1', status: 'pedido', pedidoEm: '2026-12-01', flags: [] }] };
  let sinc = RN.casarCotacaoComNotas(cot, notasNf, estadoNf, {}, '2026-12-30');
  cot = Object.assign({}, cot, { itens: sinc.itens, chavesNfe: sinc.chavesNfe });
  eqRec('cenario: a nota X casou e o item foi para "em transito"', [cot.itens[0].status, cot.itens[0].chaveNfe], ['transito', 'X']);

  // Abre para editar, rebaixa para "pedido" (aplicarStatusNaLinha) e salva.
  const linha = linhaDaTela(cot.itens[0], 0);
  const baseEdicao = [itemDaCotacaoParaSalvar(linha)];
  Object.assign(linha, RN.mudarStatusItem(linha, 'pedido', '2026-12-30'));
  const gravado = RN.mesclarEdicao(baseEdicao, [itemDaCotacaoParaSalvar(linha)], [0], cot.itens);
  eqRec('edicao completa: o item rebaixado vai ao banco com a nota em nfeRecusadas',
    [gravado[0].status, gravado[0].chaveNfe, gravado[0].nfeRecusadas], ['pedido', null, ['X']]);
  sinc = RN.casarCotacaoComNotas(Object.assign({}, cot, { itens: gravado }), notasNf, estadoNf, {}, '2026-12-30');
  eqRec('a sincronizacao seguinte NAO recasa a nota recusada (o rebaixamento vale)',
    [sinc.mudou, sinc.itens[0].status, sinc.itens[0].chaveNfe || null], [false, 'pedido', null]);

  // Item que a pessoa NAO mexeu: a recusa gravada por outra tela depois
  // de a edicao ser aberta continua valendo (vale o banco).
  const linha2 = linhaDaTela(cot.itens[0], 0);
  const frescoComRecusa = [Object.assign({}, cot.itens[0], { status: 'pedido', chaveNfe: null, nfeRecusadas: ['X'] })];
  const gravado2 = RN.mesclarEdicao([itemDaCotacaoParaSalvar(linha2)], [itemDaCotacaoParaSalvar(linha2)], [0], frescoComRecusa);
  eqRec('item nao mexido na tela: a recusa que surgiu no banco no meio nao e apagada',
    [gravado2[0].status, gravado2[0].nfeRecusadas], ['pedido', ['X']]);
  eqRec('linha sem recusa grava null (nunca undefined, que o Firestore rejeita)',
    [itemDaCotacaoParaSalvar(linhaDaTela({ produto: 'A' }, 0)).nfeRecusadas, itemDaCotacaoParaSalvar(Object.assign(linhaDaTela({ produto: 'A' }, 0), { nfeRecusadas: [] })).nfeRecusadas], [null, null]);
  eqRec('a tela de edicao le o nfeRecusadas do item e o carrega quando a correspondencia e refeita',
    [/nfeRecusadas: it\.nfeRecusadas \|\| null,/.test(corpo('carregarCotacaoParaEdicao')),
     /const CAMPOS_HERDADOS = \[[^\]]*'nfeRecusadas'\];/.test(ix)], [true, true]);

  // ── 2) O Modo Lote acompanha a tabela da cotacao ──
  // Remover item, trocar a correspondencia e digitar o "Preco Atual"
  // refaziam so' o Modo Individual: o lote seguia com a lista velha (item
  // removido era regravado em "Salvar todos"; a cotacao montada pelo
  // Radar nunca saia do "Nenhum produto com preco reconhecido").
  eqRec('Modo Lote: os tres handlers da tabela (remover, correspondencia, preco atual) redesenham o lote E o individual',
    [/\{ renderListaLote\(\); sincronizarIndividual\(\); \}/.test(corpo('sincronizarProdutosDaCotacao')),
     (ix.match(/renderResultadoCotacao\(\); renderSugestoesCotacao\(\); sincronizarProdutosDaCotacao\(\); \}\);/g) || []).length,
     /renderSugestoesCotacao\(\); sincronizarIndividual\(\);/.test(ix)], [true, 3, false]);

  // ── 3) Historico: as cotacoes lidas valem pela sessao ──
  {
    const emMemoria = (db, lidoDe, lidas, mudancas) => new Function('firestoreDb', 'historicoDocsDb', 'historicoMudancasLidas', 'historicoMudancas',
      extrair('historicoEmMemoria') + '\nreturn historicoEmMemoria();')(db, lidoDe, lidas, mudancas);
    const dbA = { nome: 'A' }, dbB = { nome: 'B' };
    eqRec('Historico em memoria: mesmo banco e nenhuma cotacao nova -> reaproveita; banco trocado, cotacao nova, nada lido ou sem banco -> rele',
      [emMemoria(dbA, dbA, 0, 0), emMemoria(dbA, dbB, 0, 0), emMemoria(dbA, dbA, 0, 1), emMemoria(dbA, null, -1, 0), emMemoria(null, null, 0, 0)],
      [true, false, false, false, false]);
    const ch = corpo('carregarHistorico'), bh = corpo('baixarHistorico');
    eqRec('carregarHistorico(forcar): sem forcar reaproveita a memoria; o botao, o login e o Radar forcado relêem',
      [/if\(!forcar && historicoEmMemoria\(\)\)\{ mostrarHistoricoLido\(\); return Promise\.resolve\(true\); \}/.test(ch),
       /id="recarregarHistoricoBtn"/.test(html) && /\$\('recarregarHistoricoBtn'\)\.addEventListener\('click', \(\)=> carregarHistorico\(true\)\);/.test(ix),
       /historicoDocsDb = null; if\(router\.atual\(\) === 'Painel'\) carregarPainel\(true\); if\(router\.atual\(\) === 'Historico'\) carregarHistorico\(true\);/.test(ix),
       /\(!forcar && historicoEmMemoria\(\)\) \? Promise\.resolve\(true\) : carregarHistorico\(!!forcar\),/.test(ix),
       /if\(radarCarregado && !forcar && historicoEmMemoria\(\)\)\{ calcularERenderRadar\(\);/.test(ix)],
      [true, true, true, true, true]);
    eqRec('baixarHistorico: banco e contador capturados antes da leitura; erro nao deixa a memoria marcada como boa',
      [/const db = firestoreDb, mudancas = historicoMudancas; const snap = await App\.comAuth\(\(\)=> db\.collection\('cotacoes'\)/.test(bh),
       /historicoDocsDb = db; historicoMudancasLidas = mudancas;/.test(bh), /\}catch\(e\)\{ console\.error\(e\); historicoDocsDb = null;/.test(bh)],
      [true, true, true]);
    eqRec('cotacao NOVA invalida a memoria do Historico (a edicao passa por gravarCotacao, que atualiza a memoria no lugar)',
      /itens: itens\.map\(it => R\.mudarStatusItem\(it, it\.status, hoje\)\) \}\)\);[^;]*invalidarHistorico\(\);/.test(ix), true);
  }

  // ── 4) Radar: parametro mexido depois de carga que falhou ──
  eqRec('Radar: mudar parametro so recalcula com a carga boa e a gravacao feita; erro de gravacao repoe os campos',
    [/\.then\(gravou => \{[^}]*if\(gravou && radarCarregado\) calcularERenderRadar\(\); \}\);/.test(ix),
     /\.catch\(e => \{ App\.toastErro\('Erro ao guardar os parâmetros', e\); mostrarParametrosRadar\(\); return false; \}\);/.test(corpo('gravarParametrosRadar')),
     /\}\)\.then\(calcularERenderRadar\);/.test(ix)], [true, true, false]);

  // ── 5) Importacao sem as colunas de dias zerado ──
  eqRec('Radar: importacao avisa quando "Corrigir pela falta" esta marcado e o relatorio nao trouxe dias zerado (so com o false explicito)',
    /const semDiasZerado = lido\.temDiasZerado === false && \$\('rdCorrigir'\)\.checked;/.test(ix) && /\(semDiasZerado \? '\\n\\n⚠ Este relatório NÃO trouxe as colunas de dias zerado/.test(ix), true);

  // ── 6) Link do concorrente na tabela do lote ──
  eqRec('pesquisa em lote: so vira link o endereco que safeUrl aceita (nada de <a href="">)',
    [/const urlLoja = safeUrl\(r\.url\); const precoHtml = urlLoja \? '<a href="'\+escapeHtml\(urlLoja\)\+'"/.test(corpo('celulaLoteLoja')), /const precoHtml = r\.url/.test(ix)], [true, false]);

  // ── 7) Resumo do Radar: nada de delete em config ──
  // As regras proibem apagar em `config`; um delete no lote derrubava a
  // importacao inteira quando a nova tinha menos partes que a anterior.
  {
    const partesSobrandoRadar = new Function(extrair('partesSobrandoRadar') + '\nreturn partesSobrandoRadar;')();
    eqRec('partes que sobram da importacao anterior: so as de numero acima das novas',
      [partesSobrandoRadar(2, 4), partesSobrandoRadar(4, 4), partesSobrandoRadar(5, 3), partesSobrandoRadar(1, 0)], [[3, 4], [], [], []]);
    const g = corpo('gravarResumoRadar');
    eqRec('gravarResumoRadar: a parte que sobrou e regravada vazia, no lote e no caminho em sequencia — nenhum delete',
      [/\.delete\(/.test(g), /sobram\.forEach\(n => lote\.set\(parte\(n\), PARTE_VAZIA_RADAR\)\);/.test(g),
       /for\(const n of sobram\)\{ await App\.comAuth\(\(\) => parte\(n\)\.set\(PARTE_VAZIA_RADAR\)\)/.test(g),
       /const PARTE_VAZIA_RADAR = \{ json: '\{\}' \};/.test(ix)], [false, true, true, true]);
    // A parte vazia tem o formato das outras e nao acrescenta produto.
    const resumo = { produtos: { a: { n: 'A', v: 1, q: 2 }, b: { n: 'B', v: 3, q: 4 } }, qtd: 2, importadoEm: '2026-12-30', periodoDias: 60 };
    const div = RN.dividirResumo(resumo);
    eqRec('a parte vazia ({ json: "{}" }) tem o formato das partes e a leitura a ignora',
      [Object.keys(div.partes[0]), RN.juntarResumo(div.meta, div.partes.concat([{ json: '{}' }])).produtos], [['json'], resumo.produtos]);
  }

  // ── 8) "Criar cotacao" tambem na aba Em falta ──
  {
    const itemCotavelRadar = new Function(extrair('itemCotavelRadar') + '\nreturn itemCotavelRadar;')();
    eqRec('Radar: entra na cotacao o item com sugestao e sem a marca de "pedido feito"',
      [itemCotavelRadar({ sugestao: 5, flags: {} }), itemCotavelRadar({ sugestao: 0, flags: {} }),
       itemCotavelRadar({ sugestao: 5, flags: { pedidoFeito: true } }), itemCotavelRadar({ sugestao: 5 }), itemCotavelRadar(null)],
      [true, false, false, true, false]);
    const b = corpo('blocosRadar');
    eqRec('Radar: o botao "Criar cotacao" existe em Comprar, Conferir e Em falta, so no fornecedor com item cotavel',
      [/radarAba === 'comprar' \|\| radarAba === 'conferir' \|\| radarAba === 'emFalta'/.test(corpo('abaComCotacaoRadar')),
       /abaComCotacao && \(daAba\.some\(itemCotavelRadar\) \|\| deFora\.length > 0\)/.test(b),
       /v\.lista\.filter\(l => doForn\(l\) && itemCotavelRadar\(l\)\)/.test(ix)], [true, true, true]);
  }

  // ── Consulta de estoque: o que a busca acha fora da aba aberta ──
  {
    const separar = new Function('R', extrair('separarForaDaAba') + '\nreturn separarForaDaAba;')(RN);
    const L = (codigo, nome, forn, flags) => ({ codigo: codigo, nome: nome, fornecedor: forn, ean: '', flags: flags || {}, sugestao: flags && flags.comprar ? 5 : 0, valorSugestao: 0, vendas: 0, coberturaDias: null });
    const linhas = [L('1', 'PORC B GAUDI', 'ALMEIDA', { comprar: true }), L('2', 'PORC C GAUDI', 'ALMEIDA', {}),
      L('3', 'PORC A GAUDI', 'ALMEIDA', { baixoGiro: true }), L('4', 'PISO X', 'OUTRO', { comprar: true }), L('5', 'ARGAMASSA', 'OUTRO', {})];
    const cods = (a) => a.map(l => l.codigo);
    const fechado = separar(linhas, 'comprar', ['gaudi'], false, 200);
    eqRec('Radar: a busca conta o que achou fora da aba, mas so mostra quando pedem',
      [cods(fechado.lista), cods(fechado.fora), fechado.mostrar, cods(fechado.visiveis)], [['1'], ['3', '2'], false, []]);
    const aberto = separar(linhas, 'comprar', ['gaudi'], true, 200);
    eqRec('Radar: "ver tambem" mostra os de fora da aba, em ordem de nome, sem repetir os da aba',
      [aberto.mostrar, cods(aberto.visiveis)], [true, ['3', '2']]);
    const vazia = separar(linhas, 'comprar', ['argamassa'], false, 200);
    eqRec('Radar: aba vazia com a busca achando o produto em outra situacao mostra direto (consulta de estoque)',
      [cods(vazia.lista), vazia.mostrar, cods(vazia.visiveis)], [[], true, ['5']]);
    eqRec('Radar: sem busca, na aba Todos ou com termo vazio nao ha "fora da aba"',
      [separar(linhas, 'comprar', [], true, 200).fora.length, separar(linhas, 'todos', ['gaudi'], true, 200).fora.length,
       separar(linhas, 'comprar', ['', null], true, 200).fora.length], [0, 0, 0]);
    eqRec('Radar: busca larga demais corta os de fora no limite',
      [separar(linhas, 'baixoGiro', ['o'], true, 2).fora.length, separar(linhas, 'baixoGiro', ['o'], true, 2).visiveis.length], [4, 2]);
    eqRec('Radar: o reforco digitado entra na cotacao do fornecedor e nao fica guardado depois',
      [/reforcos = v\.visiveis\.filter\(l => doForn\(l\) && radarReforco\[l\.codigo\] > 0\)/.test(ix),
       /reforcos\.forEach\(l => \{ delete radarReforco\[l\.codigo\]; \}\)/.test(ix)], [true, true]);
  }

  // ── "Mostrar todos os produtos" do fornecedor ──
  {
    const restantes = new Function(extrair('produtosRestantes') + '\nreturn produtosRestantes;')();
    const L = (codigo, forn, vendas, estoque) => ({ codigo: codigo, nome: 'P' + codigo, fornecedor: forn, vendas: vendas, estoque: estoque });
    const linhas = [L('1', 'FORN A', 10, 0), L('2', 'FORN A', 0, 0), L('3', 'FORN A', 50, 9), L('4', 'FORN A', 0, 7), L('5', 'OUTRO', 99, 1), L('6', '', 1, 1)];
    const cods = (a) => a.map(l => l.codigo);
    eqRec('Radar: mostrar todos traz o resto do fornecedor, sem repetir, do que mais vende ao parado sem estoque',
      cods(restantes(linhas, new Set(['FORN A']), [linhas[0]])), ['3', '4', '2']);
    eqRec('Radar: sem fornecedor aberto nao traz nada; "Sem fornecedor" tambem pode ser aberto',
      [restantes(linhas, new Set(), []).length, cods(restantes(linhas, new Set(['Sem fornecedor']), []))], [0, ['6']]);
    const b = corpo('blocosRadar'), h = corpo('htmlChegando');
    const pos = (t, xs) => xs.map(x => t.indexOf(x));
    const crescente = (a) => a.every((v, i) => v >= 0 && (!i || v > a[i - 1]));
    eqRec('Radar: botoes na ordem Criar cotacao, Mostrar todos, Imprimir, Ocultar',
      crescente(pos(b.slice(b.lastIndexOf('cabecalho:')), ['Criar cotação', 'botaoTodos', 'botaoImprimir', 'botaoOcultar'])), true);
    eqRec('Radar: historico na ordem pedido, faturado, recebido, ultima compra',
      crescente(pos(h, ['📝 pedido', '🧾 faturado', '📦 recebido', '🛒 últ. compra'])), true);
    eqRec('Radar: falha ao ler prazo e limite nao derruba a lista (carga sem await, erro so na linha do pagamento)',
      [/await sincronizarCotacoes\(\); carregarPagamentoRadar\(!!forcar\);/.test(ix), /radarPagamento\.pronto = false; radarPagamento\.erro = App\.erroDe\(e\);/.test(corpo('carregarPagamentoRadar'))], [true, true]);
  }

  // ── Fornecedores ocultos no Radar ──
  {
    const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const separarOcultos = new Function(extrair('separarOcultosDoRadar') + '\nreturn separarOcultosDoRadar;')();
    const separar = new Function('R', extrair('separarForaDaAba') + '\nreturn separarForaDaAba;')(RN);
    const L = (codigo, nome, forn, flags) => ({ codigo: codigo, nome: nome, fornecedor: forn, ean: '', flags: flags || {}, sugestao: flags && flags.comprar ? 5 : 0, valorSugestao: flags && flags.comprar ? 50 : 0, vendas: 0, coberturaDias: null });
    const linhas = [L('1', 'PORC B GAUDI', 'ALMEIDA', { comprar: true }), L('2', 'PORC C GAUDI', 'Cerâmica Antiga', { comprar: true }),
      L('3', 'PORC A GAUDI', 'CERAMICA ANTIGA', {}), L('4', 'PREGO', '', { comprar: true }), L('5', 'ARGAMASSA', 'OUTRO', {})];
    const cods = (a) => a.map(l => l.codigo);
    const p = separarOcultos(linhas, ['ceramica antiga', ''], norm);
    eqRec('Radar: fornecedor oculto sai da lista sem depender de acento ou maiuscula; produto sem fornecedor nunca e oculto',
      [cods(p.visiveis), cods(p.ocultas)], [['1', '4', '5'], ['2', '3']]);
    eqRec('Radar: sem lista de ocultos (ou lista vazia) nada muda',
      [cods(separarOcultos(linhas, undefined, norm).visiveis), separarOcultos(linhas, [], norm).ocultas.length, separarOcultos(null, ['x'], norm).visiveis.length],
      [['1', '2', '3', '4', '5'], 0, 0]);
    eqRec('Radar: os contadores (Comprar e o valor) nao contam fornecedor oculto',
      [RN.contar(linhas).comprar, RN.contar(p.visiveis).comprar], [3, 2]);
    const semBusca = separar(p.visiveis, 'comprar', [], true, 200, p.ocultas);
    eqRec('Radar: sem busca, produto de fornecedor oculto nao aparece em aba nenhuma',
      [cods(semBusca.lista).sort(), semBusca.fora.length, cods(separar(p.visiveis, 'todos', [], true, 200, p.ocultas).lista).sort()], [['1', '4'], 0, ['1', '4', '5']]);
    const busca = separar(p.visiveis, 'comprar', ['gaudi'], true, 200, p.ocultas);
    eqRec('Radar: a busca ainda acha o produto de fornecedor oculto (consulta de estoque), fora da aba e em ordem de nome',
      [cods(busca.lista), cods(busca.visiveis)], [['1'], ['3', '2']]);
    eqRec('Radar: na aba Todos a busca tambem traz os ocultos como "fora da aba"',
      [cods(separar(p.visiveis, 'todos', ['gaudi'], false, 200, p.ocultas).fora), separar(p.visiveis, 'todos', ['gaudi'], false, 200).fora.length], [['3', '2'], 0]);
    eqRec('Radar: tela, contadores e Excel usam a lista sem os ocultos; a gravacao nao apaga a escolha de outro usuario',
      [/const c = R\.contar\(partesDoRadar\(\)\.visiveis\);/.test(ix),
       /R\.filtrar\(partesDoRadar\(\)\.visiveis, \{ aba: radarAba, termos: App\.termosDaBusca\(\$\('buscaRadar'\)\) \}\)/.test(ix),
       /separarForaDaAba\(p\.visiveis, radarAba, App\.termosDaBusca\(\$\('buscaRadar'\)\), radarVerFora, RD_MAX_FORA, p\.ocultas\)/.test(ix),
       /fornecedoresOcultos: ocultar \? FV\.arrayUnion\.apply\(FV, alvo\) : FV\.arrayRemove\.apply\(FV, alvo\) \}, \{ merge: true \}/.test(ix)],
      [true, true, true, true]);
  }

  // ── Preco x venda: busca de produto e ligacao da tela ──
  {
    const norm = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const achar = new Function(extrair('acharProdutosPv') + '\nreturn acharProdutosPv;')();
    const prods = { '10': { n: 'PORCELANATO GAUDÍ 60X60' }, '100': { n: 'ARGAMASSA AC3' }, '7': { n: 'PORCELANATO ALFA 10' }, '8': {} };
    eqRec('Preco x venda: codigo exato vem primeiro; depois todas as palavras no nome, sem acento, em ordem de nome',
      [achar(prods, '10', norm, 12), achar(prods, 'gaudi porcelanato', norm, 12), achar(prods, 'porcelanato', norm, 12), achar(prods, 'porcelanato', norm, 1)],
      [['10', '100', '7'], ['10'], ['7', '10'], ['7']]);
    eqRec('Preco x venda: texto vazio, lista vazia ou sem produtos nao quebra', [achar(prods, '  ', norm, 12), achar(null, 'x', norm, 12), achar({}, 'x', norm, 12)], [[], [], []]);
    eqRec('Preco x venda: a tela le so o periodo pedido de config/histDia_*, e os precos atuais de config/histPrecos',
      [/collection\('config'\)\.where\(id, '>=', 'histDia_' \+ ini\)\.where\(id, '<=', 'histDia_' \+ hoje\)\.get\(\)/.test(ix),
       /collection\('config'\)\.doc\('histPrecos'\)\.get\(\)/.test(ix), /PrecoVenda: 'viewPrecoVenda'/.test(ix), /id="viewPrecoVenda"/.test(ix),
       /<script src="preco-venda-nucleo\.js\?v=\d+"><\/script>/.test(ix)], [true, true, true, true, true]);
    eqRec('Preco x venda: toda leitura do nucleo tem grupo na tela (nenhuma mudanca some dos contadores)',
      (() => { const PVN = require(path.join(raiz, 'preco-venda-nucleo.js')); const m = /const PV_GRUPOS = \[(.*?)\];/.exec(ix);
        return Object.keys(PVN.LEITURAS).filter(k => !new RegExp("'" + k + "'").test(m ? m[1] : '')); })(), []);
  }

  // ── Coleta parada e nota cancelada pelo fornecedor ──
  {
    const cn = fs.readFileSync(path.resolve(__dirname, '..', 'controle-notas.html'), 'utf8');
    eqRec('aviso de coleta parada: as duas telas leem config/coletasStatus depois do login, sem abrir janela de login pelo relogio',
      [/await App\.exigirLogin\(\);\s+vigiarColetas\(\);/.test(ix), /prontoParaEscutar = true;\s+vigiarColetas\(\);/.test(cn),
       /App\.vigiarColetas\(\(\) => firestoreDb\s+\? firestoreDb\.collection\('config'\)\.doc\('coletasStatus'\)\.get\(\)/.test(ix),
       /return db\.collection\('config'\)\.doc\('coletasStatus'\)\.get\(\)/.test(cn)], [true, true, true, true]);
    eqRec('nota cancelada pelo fornecedor: as telas dizem quem cancelou',
      [/fmtData\(n\.canceladaEm\) \+ htmlOrigemCancelamento\(n\)/.test(cn), /info\.canceladaOrigem === 'fornecedor' \? ' pelo fornecedor'/.test(ix)], [true, true]);
  }

  // ── 9) Catalogo do Etiquetas grande demais ──
  {
    const grande = new Function('LIMITE_CATALOGO_ETQ', extrair('catalogoEtqGrandeDemais') + '\nreturn catalogoEtqGrandeDemais;')(900000);
    eqRec('catalogo do Etiquetas: acima de 900 mil caracteres nao e gravado (devolve o tamanho); ate o limite, ou sem texto, cabe',
      [grande({ porCodigoJson: 'x'.repeat(900001) }), grande({ porCodigoJson: 'x'.repeat(900000) }), grande({}), grande(null)], [900001, 0, 0, 0]);
    eqRec('a importacao confere o tamanho ANTES de gravar o catalogo',
      /const LIMITE_CATALOGO_ETQ = 900000;/.test(ix) &&
      /const tamanhoEtq = catalogoEtqGrandeDemais\(r\.doc\); if\(tamanhoEtq\)\{[^}]*\} else if\(r\.doc\.qtd\)\{ await App\.comAuth\(\(\) => exigirDb\(\)\.collection\('config'\)\.doc\(CATALOGO_ETQ\)\.set\(r\.doc\)\);/.test(ix), true);
  }

  // ── 10) Gravacao sem internet: avisa que ficou na fila ──
  {
    const aviso = (db, nav) => new Function('firestoreDb', 'navigator', extrair('avisoGravacaoNaFila') + '\nreturn avisoGravacaoNaFila("a cotação");')(db, nav);
    eqRec('sem internet e com Firebase: avisa que a gravacao fica na fila; com internet, sem banco ou sem saber: nada',
      [/^Sem internet: a cotação fica na fila/.test(aviso({}, { onLine: false })), aviso({}, { onLine: true }), aviso(null, { onLine: false }), aviso({}, {})],
      [true, '', '', '']);
    eqRec('o aviso aparece ao salvar cotacao NOVA e ficha de produto (a edicao de cotacao e transacao: falha na hora)',
      [/if\(!cotacaoEditandoId\)\{ const naFila = avisoGravacaoNaFila\('a cotação'\);/.test(ix), /avisoGravacaoNaFila\('a ficha de "' \+ nome \+ '"'\)/.test(corpo('salvarProduto'))], [true, true]);
  }
}

console.log(problemas ? '  >>> ' + problemas + ' PROBLEMA(S)' : '  >>> tudo certo');
process.exitCode = problemas ? 1 : 0;
