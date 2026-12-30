/*
  A tela de Pagamentos: categorias, recorrencia e o filtro de periodo.

  Duas coisas aqui nasceram de defeitos reais e nao podem voltar:

  1. Duplicata de fornecedor nao estava em CATEGORIAS, entao caia no
     ultimo item da lista e a aba "Todos" carimbava TODA nota como
     "Outros".
  2. A recorrencia parava de contar parcelas quando parcelaAtual vinha
     vazio: `undefined >= 12` e' falso, e a corrente nunca terminava.
*/
const fs = require('fs');
const path = require('path');
const raiz = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'controle-notas.html'), 'utf8');

function extrair(nome){
  const i = html.indexOf('function ' + nome + '(');
  if(i === -1) throw new Error('nao achei ' + nome + ' em controle-notas.html');
  let d = 0, j = html.indexOf('{', i);
  for(; j < html.length; j++){
    if(html[j] === '{') d++;
    else if(html[j] === '}'){ d--; if(d === 0) break; }
  }
  return html.slice(i, j + 1);
}
function bloco(re, nome){
  const m = html.match(re);
  if(!m) throw new Error('nao achei ' + nome);
  return m[0];
}

const somarDias = (iso, n) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

// calcularProximoVencimento virou involucro do nucleo
// (SimuladorNucleo.proximoVencimentoRecorrente, que usa o App.somarMeses)
// — os dois de verdade entram na sandbox para o teste medir a conta real.
const App = require('../app-shared.js');
const SimuladorNucleo = require('../simulador-nucleo.js');

const estado = { filtroPag: 'pendentes' };
const m = new Function('estado', 'somarDias', 'App', 'SimuladorNucleo',
  'var filtroPag;\n' +
  bloco(/var CATEGORIAS = \[[\s\S]*?\n  \];/, 'CATEGORIAS') + '\n' +
  bloco(/var CAT_FORNECEDOR = \{[^}]*\};/, 'CAT_FORNECEDOR') + '\n' +
  extrair('categoriaPorValor') + '\n' +
  extrair('calcularProximoVencimento') + '\n' +
  extrair('janelaSemanaPagamento') + '\n' +
  extrair('passaFiltroPag') + '\n' +
  'return { CATEGORIAS: CATEGORIAS, CAT_FORNECEDOR: CAT_FORNECEDOR,' +
  ' categoriaPorValor: categoriaPorValor,' +
  ' calcularProximoVencimento: calcularProximoVencimento,' +
  ' passaFiltroPag: function(p, v, h, i){ filtroPag = estado.filtroPag; return passaFiltroPag(p, v, h, i); } };'
)(estado, somarDias, App, SimuladorNucleo);

let problemas = 0;
const ok = (t) => console.log('  [ok] ' + t);
const erro = (t) => { console.log('  [X] ' + t); problemas++; };
const eq = (t, a, b) => a === b ? ok(t) : erro(t + ' — esperava "' + b + '", veio "' + a + '"');

// ── Categorias ───────────────────────────────────────────────
eq('duplicata de fornecedor tem rotulo proprio',
  m.categoriaPorValor('fornecedor').rotulo, 'Fornecedor');
eq('e cor propria, nao a de "Outros"',
  m.categoriaPorValor('fornecedor').classe, 'cat-fornecedor');
// Se voltasse para CATEGORIAS, "Fornecedor" viraria opcao do <select>
// do formulario de pagamento interno — e nao e'.
eq('"Fornecedor" nao e escolhivel no formulario',
  m.CATEGORIAS.some(c => c.valor === 'fornecedor'), false);
eq('a classe existe no CSS', /\.badge\.cat-fornecedor\{/.test(html), true);

eq('categoria conhecida vem inteira', m.categoriaPorValor('folha').rotulo, 'Folha de Pagamento');
eq('categoria desconhecida cai em Outros', m.categoriaPorValor('zzz').rotulo, 'Outros');
eq('categoria vazia cai em Outros', m.categoriaPorValor(undefined).rotulo, 'Outros');
// Documentos gravados antes da revisao das categorias.
eq('valor antigo "impostos" migra', m.categoriaPorValor('impostos').rotulo, 'Imposto Mensal');
eq('valor antigo "emprestimo" migra', m.categoriaPorValor('emprestimo').rotulo, 'Empréstimos');

// Toda categoria tem uma classe de badge escrita no CSS: sem isso o
// rotulo aparece sem cor nenhuma e ninguem percebe.
const semCss = m.CATEGORIAS.filter(c => !new RegExp('\\.badge\\.' + c.classe + '\\{').test(html));
eq('toda categoria tem cor definida', semCss.map(c => c.valor).join(',') || 'nenhuma sem cor', 'nenhuma sem cor');

// ── Proximo vencimento da recorrencia ────────────────────────
const prox = (p) => m.calcularProximoVencimento(p);
eq('dia fixo no mes seguinte',
  prox({ vencimento:'2026-08-10', regra:'diaFixo', diaFixo:10 }), '2026-09-10');
eq('vira o ano em dezembro',
  prox({ vencimento:'2026-12-05', regra:'diaFixo', diaFixo:5 }), '2027-01-05');
// Dia 31 em mes de 30 nao pode virar 1o do mes seguinte.
eq('dia 31 encolhe para o ultimo dia do mes',
  prox({ vencimento:'2026-08-31', regra:'diaFixo', diaFixo:31 }), '2026-09-30');
eq('dia 30 encolhe em fevereiro',
  prox({ vencimento:'2027-01-30', regra:'diaFixo', diaFixo:30 }), '2027-02-28');
eq('ultimo dia do mes segue sendo o ultimo',
  prox({ vencimento:'2026-08-31', regra:'ultimoDia' }), '2026-09-30');
eq('ultimo dia em fevereiro bissexto',
  prox({ vencimento:'2028-01-31', regra:'ultimoDia' }), '2028-02-29');
// Sem diaFixo gravado, o dia sai da propria data.
eq('sem diaFixo usa o dia do vencimento',
  prox({ vencimento:'2026-08-07', regra:'diaFixo' }), '2026-09-07');

// ── Filtro de periodo ────────────────────────────────────────
// Roda antes de montar a linha; se errar, a tela some com item pago ou
// mostra item que nao devia.
const HOJE = '2026-08-03', INICIO = '2026-08-03';
function comFiltro(f, pago, venc){
  estado.filtroPag = f;
  return m.passaFiltroPag(pago, venc, HOJE, INICIO);
}
eq('pendentes: nao mostra pago', comFiltro('pendentes', true, '2026-08-10'), false);
eq('pendentes: mostra a vencer', comFiltro('pendentes', false, '2026-08-10'), true);
eq('atrasadas: ontem entra', comFiltro('atrasadas', false, '2026-08-02'), true);
eq('atrasadas: hoje nao esta atrasado', comFiltro('atrasadas', false, '2026-08-03'), false);
eq('atrasadas: pago nunca entra', comFiltro('atrasadas', true, '2026-07-01'), false);
eq('hoje: vence hoje', comFiltro('hoje', false, '2026-08-03'), true);
eq('hoje: amanha nao', comFiltro('hoje', false, '2026-08-04'), false);
// Semana de PAGAMENTO = sabado a sexta (paga-se de segunda a sexta; a
// segunda acumula o fim de semana). HOJE e' segunda 03/08/2026, entao
// a janela vai do sabado 01/08 ate a sexta 07/08 — inclusive os dias
// que JA' passaram: e' exatamente o que a segunda acumula.
eq('semana: sabado passado entra (a segunda acumula o fim de semana)',
  comFiltro('semana', false, '2026-08-01'), true);
eq('semana: hoje entra', comFiltro('semana', false, '2026-08-03'), true);
eq('semana: a sexta desta semana entra', comFiltro('semana', false, '2026-08-07'), true);
eq('semana: o sabado SEGUINTE fica fora', comFiltro('semana', false, '2026-08-08'), false);
eq('semana: semana anterior fica fora (é caso de Atrasadas)',
  comFiltro('semana', false, '2026-07-31'), false);
eq('semana: pago nao entra', comFiltro('semana', true, '2026-08-05'), false);
// No proprio sabado, o "ultimo sabado" e' o dia mesmo.
{
  estado.filtroPag = 'semana';
  eq('semana começando no proprio sabado: a sexta dali entra',
    m.passaFiltroPag(false, '2026-08-07', '2026-08-01', '2026-08-01'), true);
  eq('  ...e a sexta anterior nao',
    m.passaFiltroPag(false, '2026-07-31', '2026-08-01', '2026-08-01'), false);
}
eq('pagas: so as pagas', comFiltro('pagas', true, '2026-07-01'), true);
eq('pagas: pendente fica de fora', comFiltro('pagas', false, '2026-07-01'), false);
eq('todas: deixa tudo passar', comFiltro('todas', true, '2026-01-01'), true);
eq('todas: inclusive sem vencimento', comFiltro('todas', false, null), true);

// ── carregarContabil devolve Promise no primeiro uso ─────────
// O bug de 02/09/2026: a funcao montava a promessa em
// carregandoContabil mas nao a DEVOLVIA — o primeiro clique em pagar
// recebia undefined e morria no .then, derrubando a tela.
{
  const fonte = extrair('carregarContabil');
  const resultado = new Function('App', 'db',
    'var cadContabil = null, carregandoContabil = null;\n' + fonte +
    '\nreturn carregarContabil();')(
    { comAuth: () => Promise.resolve([{ forEach(){} }, { forEach(){} }, { exists: false }]) },
    null);
  eq('carregarContabil devolve uma Promise no PRIMEIRO uso',
    typeof (resultado && resultado.then), 'function');
}

// ── Guardas de estrutura ─────────────────────────────────────
// Prorrogar tem que usar pedirData. Com confirmar (que promete um
// booleano) a data escolhida virava `false` e o botao nao fazia nada.
eq('prorrogar usa App.pedirData', /App\.pedirData\(\{/.test(html), true);
eq('e nao sobrou inputDate na pagina', /inputDate/.test(html), false);

// "Nenhum item nesse filtro" e' uma afirmacao: nao pode aparecer
// enquanto as colecoes ainda estao chegando.
eq('renderPagamentos espera as tres colecoes (incluindo as notas)',
  /if\(!carregouDuplicatas \|\| !carregouPgtosInternos \|\| !carregouNotas\)\{\s*\$\('tabelaPag'\)/.test(html), true);

// A recorrencia sai do documento, nao da linha da tabela — e o
// documento e' capturado ANTES da gravacao (docsRecorrentes): pago, o
// interno fora da janela some das escutas e a corrente morreria.
eq('recorrencia em lote parte do documento capturado antes',
  /docsRecorrentes\[id\] = pgtoInternoPorId\(id\);/.test(html) &&
  /var doc = docsRecorrentes\[id\];/.test(html), true);

// Selecao em massa por indice, nao por varredura.
eq('a selecao usa o indice por id', /pagPorId\.get\(id\)/.test(html), true);
// A lista solta que as acoes varriam nao existe mais.
eq('nao sobrou a lista varrida por .find', /ultimaListaPag/.test(html), false);

// ── Janela de carga dos pagamentos internos ──────────────────
// Cada recorrente cria um documento por mes: sem corte, a colecao so'
// cresce e toda abertura do app paga por ela inteira.
eq('pagamentos internos respeitam MESES_HISTORICO',
  /colPgto\s*\n?\s*\.where\('vencimento', '>=', cortePorMeses\(MESES_HISTORICO\)\)/.test(html), true);
// Mas o que esta' EM ABERTO vem de qualquer epoca — some justamente o
// que importa. Mesmo principio das notas canceladas.
eq('o que esta em aberto vem de qualquer epoca',
  /colPgto\s*\n?\s*\.where\('pago', '==', false\)/.test(html), true);
// O botao "carregar historico completo" tem que valer para eles tambem.
eq('historico completo tambem traz os pagamentos internos',
  /if\(carregarTudo\)\{\s*\n\s*assinaturas\.push\(colPgto\.onSnapshot\(/.test(html), true);
// Duas consultas, dois mapas, unidos por id: sem isso o pendente que
// cai nas duas apareceria duplicado na tela.
eq('as duas consultas se unem por id, sem duplicar',
  /\[mapaPgtoJanela, mapaPgtoEmAberto\]\.forEach/.test(html), true);
// E nao pode voltar a ser uma escuta unica na colecao inteira.
eq('nao ha mais escuta na colecao inteira',
  /db\.collection\('pagamentosInternos'\)\.onSnapshot/.test(html), false);

// O filtro por `pago` so' funciona se o campo existir SEMPRE. Todo
// caminho que grava um pagamento interno tem que defini-lo.
const gravaPagoFalse = (html.match(/pago: false,/g) || []).length;
eq('todo pagamento nasce com pago definido', gravaPagoFalse >= 2, true);
// E a edicao nao pode reescrever o campo: quem edita um pagamento ja'
// pago nao o torna pendente de novo.
eq('editar nao mexe em pago', /delete dados\.pago;/.test(html), true);

// ── Dinheiro digitado nunca passa por parseNumeroBR ──────────
// parseNumeroBR le "1.500" como 1,5 (serve para preco unitario de
// planilha); num campo de valor pago ou de lancamento isso trocaria
// mil e quinhentos reais por um real e cinquenta. Toda entrada de
// dinheiro desta pagina usa App.parseDinheiroBR.
eq('controle-notas.html nao chama parseNumeroBR em lugar nenhum (dinheiro digitado = parseDinheiroBR)',
  html.split('parseNumeroBR(').length - 1, 0);
{
  const App = require('../app-shared.js');
  eq('parseDinheiroBR: "1.500" = 1500, "1.500,50" = 1500.5, "1500" = 1500, "15,5" = 15.5',
    [App.parseDinheiroBR('1.500'), App.parseDinheiroBR('1.500,50'), App.parseDinheiroBR('1500'), App.parseDinheiroBR('15,5')].join(' | '), '1500 | 1500.5 | 1500 | 15.5');
}
// O proximo recorrente nasce com o id da PRIMEIRA parcela + a data
// programada: sem isso o id crescia 11 letras por mes. A regra mudou
// de casa (simulador-nucleo.js, secao 4) e a tela so' chama.
const nucleoSim = fs.readFileSync(path.join(raiz, 'simulador-nucleo.js'), 'utf8');
eq('id do proximo recorrente vem do nucleo (primeira parcela + data programada)',
  html.indexOf('var idProximo = SimuladorNucleo.idProximoRecorrente(pgto);') !== -1, true);
eq('  ...que tira as datas ja penduradas',
  ['abc123_2026-03-15_2026-04-15', 'abc123'].map(id => SimuladorNucleo.idProximoRecorrente(
    { id, vencimento: '2026-04-15', regra: 'diaFixo', diaFixo: 15 })).join(' | '),
  'abc123_2026-05-15 | abc123_2026-05-15');
// A expressao escrita com as barras (sem elas, "\d" virava a letra d e
// nada era removido).
eq('  ...com a regex escrita com as barras no nucleo',
  nucleoSim.indexOf("var SUFIXO_DATAS = /(_\\d{4}-\\d{2}-\\d{2})+$/;") !== -1, true);
// O sucessor e' reconhecido pelo id OU por quem aponta para a parcela
// como origem — comparar pelo vencimento deixava passar o sucessor
// prorrogado.
eq('o proximo recorrente e checado em memoria pelo nucleo (id ou origem, sem vencimento)',
  /if\(SimuladorNucleo\.temSucessorRecorrente\(pgto, pagamentosInternos\)\)\{\s*return Promise\.resolve\(\{ motivo: 'jaExistia'/.test(html), true);
eq('  ...e a comparacao por vencimento nao voltou',
  /p\.origemId === pgto\.id && p\.vencimento === proxVenc/.test(html), false);
// Nunca mais set() cego: a maquina com a tela atrasada regravava como
// "nao pago" um sucessor que outra ja' tinha criado e pago.
eq('o sucessor nasce por transacao, nunca por set() cego',
  html.indexOf('.doc(idProximo).set(novo)') === -1 &&
  /db\.runTransaction\(function\(tx\)\{\s*return tx\.get\(ref\)\.then\(function\(doc\)\{\s*if\(doc\.exists\) return false;\s*tx\.set\(ref, novo\);/.test(html), true);

// --- Carga sob demanda (05/10/2026) ---
// As seis escutas so' abrem quando uma tela que usa notas/pagamentos
// e' aberta. A funcao e' a da pagina, rodando contra contadores.
(function(){
  const telas = bloco(/var TELAS_SEM_NOTAS = \{[^}]*\};/, 'TELAS_SEM_NOTAS');
  function cenario(pronto){
    const f = new Function(
      'var prontoParaEscutar = ' + pronto + ', escutasAbertas = false, aberturas = 0, status = "";' +
      'function setStatus(t){ status = t; } function escutarColecoes(){ aberturas++; }' +
      telas + extrair('garantirEscutas') +
      'return { ir: garantirEscutas, ver: function(){ return aberturas; } };');
    return f();
  }
  const c = cenario(true);
  ['Lancamentos', 'Custos', 'Cadastros'].forEach(t => c.ir(t));
  eq('Lancamentos, Custos e Cadastros nao abrem escuta nenhuma', c.ver(), 0);
  c.ir('Pagamentos');
  eq('abrir Pagamentos abre as escutas', c.ver(), 1);
  ['Importar', 'Painel', 'Lancamentos', 'Pagamentos', 'Dda'].forEach(t => c.ir(t));
  eq('trocar de tela depois nao abre de novo (nem fecha)', c.ver(), 1);
  const s = cenario(false);
  s.ir('Pagamentos');
  eq('antes do login nada e aberto', s.ver(), 0);

  // Toda tela fora da lista TEM que abrir as escutas: uma tela nova
  // que use notas e ficasse de fora mostraria "Carregando" para sempre.
  const views = bloco(/views: \{ Painel:'viewPainel'[\s\S]*?\}/, 'views do router');
  const nomes = [...views.matchAll(/(\w+):'view/g)].map(m => m[1]);
  const semNotas = [...telas.matchAll(/(\w+): true/g)].map(m => m[1]);
  eq('as telas sem notas existem no router', semNotas.filter(t => nomes.indexOf(t) === -1).join(','), '');
  eq('so tres telas ficam sem notas', semNotas.sort().join(','), 'Cadastros,Custos,Lancamentos');
  eq('o router chama garantirEscutas a cada troca de tela',
    /aoTrocar: function\(nome\)\{\s*garantirEscutas\(nome\);/.test(html), true);
  eq('a entrada nao abre mais as escutas direto',
    /setStatus\('Carregando notas\.\.\.'\);\s*escutarColecoes\(\);\s*iniciarLancamentos\(\);/.test(html), false);
  eq('login refeito reabre o que ja estava aberto',
    /if\(escutasAbertas\)\{\s*setStatus\('Carregando notas\.\.\.'\);\s*escutarColecoes\(\);/.test(html), true);
  // As telas sem notas nao podem ler as colecoes que nao foram pedidas.
  const usa = /(^|[^a-zA-Z_.'])(notas|duplicatas|pagamentosInternos|notasPorChave)(\.|\[)/;
  ['renderLancamentos', 'renderCadastrosLc', 'entrarCustos', 'carregarCustos'].forEach(fn => {
    eq(fn + ' nao le notas/duplicatas/pagamentos', usa.test(extrair(fn)), false);
  });
})();

// --- Carimbo de alteracao (06/10/2026) ---
// As regras novas RECUSAM gravacao em notas/duplicatas sem alteradoEm, e
// quem le so' o que mudou nao enxerga gravacao sem carimbo. Entao toda
// gravacao nessas colecoes, nas duas paginas, passa por carimbar().
(function(){
  const paginas = { 'controle-notas.html': html, 'index.html': fs.readFileSync(path.join(raiz, 'index.html'), 'utf8') };
  Object.keys(paginas).forEach(nome => {
    const t = paginas[nome];
    const gravacoes = [...t.matchAll(/collection\('(notas|duplicatas)'\)\.doc\([^)]*\)(?:\.set\(|,\s*)(\w+)/g)];
    eq(nome + ': toda gravacao em notas/duplicatas leva o carimbo',
      gravacoes.filter(m => m[2] !== 'carimbar').map(m => m[0]).join(' | '), '');
    eq(nome + ': ...e ha gravacoes para conferir', gravacoes.length > 0, true);
    eq(nome + ': nenhum update() direto nessas colecoes',
      /collection\('(notas|duplicatas)'\)\.doc\([^)]*\)\.update\(/.test(t), false);
  });
  // Auditoria de 29/10/2026: pagamento interno x lancamento contabil.
  eq('excluir interno apaga o lancamento contabil dele no mesmo lote',
    /\.excluir-pgto'[\s\S]{0,4500}batch\.delete\(db\.collection\('lancamentos'\)\.doc\('int_' \+ id\)\)/.test(html), true);
  eq('editar interno ja pago e barrado (o lancamento nasceu dos dados antigos)',
    /\.editar-pgto'[\s\S]{0,400}if\(pgto\.pago\)/.test(html), true);
  eq('o lote Pagar deixa de fora o que ja esta pago',
    /selPagarBtn'\)\.addEventListener[\s\S]{0,600}return !\(it && it\.pago\)/.test(html), true);
  eq('o lote de Pagamentos carimba so o que e duplicata',
    /c\.colecao === 'duplicatas' \? carimbar\(c\.dados\) : c\.dados/.test(html), true);

  const regras = fs.readFileSync(path.join(raiz, 'firestore.rules'), 'utf8');
  ['notas', 'duplicatas'].forEach(col => {
    const i = regras.indexOf('match /' + col + '/{');
    const trecho = regras.slice(i, regras.indexOf('match /', i + 10));
    eq('regras de ' + col + ': aceitam e exigem o carimbo',
      /'alteradoEm'\]\)/.test(trecho) && /&& carimbado\(\)/.test(trecho), true);
  });
  eq('regras: o carimbo tem de ser a hora do servidor',
    /function carimbado\(\) \{\s*return request\.resource\.data\.alteradoEm == request\.time;/.test(regras), true);

  // Ligado, as duas colecoes leem pelo carimbo; desligado, o controle guardado e' apagado.
  eq('notas e duplicatas usam a escuta por carimbo quando ligada',
    (html.match(/App\.escutarComDelta\(\{/g) || []).length, 2);
  eq('desligado, o controle guardado nao sobrevive',
    /if\(sinc === null && !carregarTudo\)\{[\s\S]{0,300}App\.esquecerLeitura\(LEITURA_NOTAS\);\s*App\.esquecerLeitura\(LEITURA_DUPLICATAS\);/.test(html), true);
  eq('historico completo nunca le por carimbo',
    /var espera = carregarTudo \? Promise\.resolve\(null\) : App\.lerSincNotas\(db\);/.test(html), true);
  eq('regras que recusam o carimbo fazem a tela voltar para a leitura inteira',
    /App\.aoRecusarCarimbo\(function\(\)\{ if\(db && escutasAbertas\) escutarColecoes\(\); \}\);/.test(html), true);
})();

// ── Auditoria de 11/11/2026 ───────────────────────────────────
// As verificacoes assincronas daqui terminam antes do resumo final
// (ver o Promise.all no fim do arquivo).
const assincronos = [];

// 1) Recorrencia com base fixa. A conta em si esta' em
//    testes/simulador.js (secao 7b); aqui, que a TELA grava e respeita
//    o campo.
eq('pagamento novo nasce com a data programada (vencimentoBase)',
  /vencimento: vencimento,\s*vencimentoBase: vencimentoBase,/.test(extrair('salvarPgtoInterno')), true);
eq('o sucessor nasce com a propria data programada',
  /vencimento: proxVenc,[\s\S]{0,300}vencimentoBase: proxVenc,/.test(extrair('criarProximoRecorrente')), true);
eq('prorrogar grava o vencimento novo e, no maximo, FIXA a base antiga — nunca a desloca',
  /var dados = \{ vencimento: novaData \};\s*if\(item\._tipo === 'interno' && basesAntigas\[id\]\) dados\.vencimentoBase = basesAntigas\[id\];/.test(html) &&
  /if\(doc && !doc\.vencimentoBase\) basesAntigas\[id\] = SimuladorNucleo\.baseRecorrencia\(doc\);/.test(html), true);
eq('a tela calcula a proxima pelo nucleo (base fixa), nao pelo vencimento',
  /function calcularProximoVencimento\(pgto\)\{\s*return SimuladorNucleo\.proximoVencimentoRecorrente\(pgto\);\s*\}/.test(html), true);
eq('prorrogada de 30/11 para 05/12 gera 30/12 na tela tambem',
  m.calcularProximoVencimento({ id: 'p', vencimento: '2026-12-05', vencimentoBase: '2026-11-30', regra: 'diaFixo', diaFixo: 30 }), '2026-12-30');

// criarProximoRecorrente contra um Firestore de mentira: transacao que
// so' grava se o documento nao existe, e o motivo certo em cada caso.
(function(){
  function cenario(o){
    const gravados = [], log = [];
    const db = {
      collection(){ return {
        doc(id){ return { id }; },
        where(campo, op, valor){ log.push('consulta:' + campo + op + valor);
          return { limit(){ return { get(){ return Promise.resolve({ empty: !(o.origens || {})[valor] }); } }; } }; }
      }; },
      runTransaction(fn){ log.push('transacao');
        return Promise.resolve(fn({
          get(ref){ return Promise.resolve({ exists: !!(o.existentes || {})[ref.id] }); },
          set(ref, dados){ gravados.push({ id: ref.id, dados }); }
        })); }
    };
    const AppFalso = { comAuth: (op) => Promise.resolve().then(op) };
    const criar = new Function('db', 'App', 'SimuladorNucleo', 'pagamentosInternos',
      extrair('calcularProximoVencimento') + '\n' + extrair('criarProximoRecorrente') + '\nreturn criarProximoRecorrente;'
    )(db, AppFalso, SimuladorNucleo, o.carregados || []);
    return criar(o.pgto).then(res => ({ res, gravados, log }));
  }
  const A = { id: 'alug', descricao: 'Aluguel', categoria: 'outro', valor: 900, vencimento: '2026-12-05', vencimentoBase: '2026-11-30',
              recorrente: true, regra: 'diaFixo', diaFixo: 30, parcelaAtual: 3, parcelasTotal: 12, pago: true };
  const j = (x) => JSON.stringify(x);

  assincronos.push(cenario({ pgto: A }).then(r => {
    eq('sucessor: nasce com id deterministico, na data programada (30/12) e apontando a origem',
      j([r.res, r.gravados.map(g => [g.id, g.dados.vencimento, g.dados.vencimentoBase, g.dados.origemId, g.dados.parcelaAtual, g.dados.pago])]),
      j([{ motivo: 'criado', vencimento: '2026-12-30' }, [['alug_2026-12-30', '2026-12-30', '2026-12-30', 'alug', 4, false]]]));
    eq('  ...consultando a origem e gravando por transacao', r.log.join(' > '), 'consulta:origemId==alug > transacao');
  }));
  assincronos.push(cenario({ pgto: A, existentes: { 'alug_2026-12-30': true } }).then(r => {
    eq('sucessor ja criado por outra maquina (talvez pago): a transacao NAO grava por cima',
      j([r.res.motivo, r.gravados.length]), j(['jaExistia', 0]));
  }));
  assincronos.push(cenario({ pgto: A, origens: { alug: true } }).then(r => {
    eq('sucessor antigo fora da janela, achado pela origem: nem abre transacao',
      j([r.res.motivo, r.gravados.length, r.log.indexOf('transacao')]), j(['jaExistia', 0, -1]));
  }));
  assincronos.push(cenario({ pgto: A, carregados: [A, { id: 'XyZ', origemId: 'alug', vencimento: '2027-01-07' }] }).then(r => {
    eq('sucessor em memoria (prorrogado): responde "ja existia" sem ir ao banco',
      j([r.res.motivo, r.log.length]), j(['jaExistia', 0]));
  }));
  assincronos.push(cenario({ pgto: Object.assign({}, A, { parcelaAtual: 12 }) }).then(r => {
    eq('ultima parcela: motivo proprio, nada gravado', j([r.res.motivo, r.gravados.length, r.log.length]), j(['ultima', 0, 0]));
  }));
})();
// O toast separa "ja existia" de "era a ultima parcela" (antes os dois
// vinham como null e a tela afirmava "ultima" para ambos).
eq('o toast do pagamento distingue "ja existia" de "ultima parcela"',
  /res\.motivo === 'jaExistia'[\s\S]{0,200}já existia[\s\S]{0,120}era a última parcela/.test(html), true);

// 2) Pagar e desfazer atomicos: UMA funcao, UM batch.
eq('nao sobrou gravacao encadeada do lancamento (as duas funcoes antigas sairam)',
  /gravarLancamentosDePagamento|apagarLancamentosDePagamento/.test(html), false);
eq('gravarPagamentos monta o batch DENTRO do gravarCarimbado (a funcao pode rodar duas vezes) e faz um commit so',
  /App\.gravarCarimbado\(function\(carimbar\)\{\s*var batch = db\.batch\(\);/.test(extrair('gravarPagamentos')) &&
  extrair('gravarPagamentos').split('batch.commit()').length - 1 === 1, true);
eq('lote (gravarSelecionados) e baixa do DDA gravam pela mesma funcao',
  /return gravarPagamentos\(itens, ultimo \? paresDoFim : null\)/.test(extrair('gravarSelecionados')) &&
  /return gravarPagamentos\(pedaco\.map\(/.test(extrair('baixarPelaDda')), true);
eq('nenhum batch.commit de pagamento fora dela na baixa do DDA', /batch\.commit\(\)/.test(extrair('baixarPelaDda')), false);
eq('pagar e desfazer (duplicata e interno) passam por ela: 4 chamadas nos botoes da linha',
  (html.match(/return gravarPagamentos\(\[\{ colecao: '(duplicatas|pagamentosInternos)', id: id,/g) || []).length, 4);
eq('a mensagem do lote nao manda mais "repetir" o que o filtro de ja-pagos impede',
  /Confira e repita se necessário/.test(html), false);

(function(){
  function dbFalso(){
    const lotes = [];
    return { lotes,
      collection(c){ return { doc(id){ return { caminho: c + '/' + id }; } }; },
      batch(){ const ops = []; return {
        set(ref, dados, opc){ ops.push('set ' + ref.caminho + (dados.alteradoEm ? ' +carimbo' : '') + (opc && opc.merge ? ' merge' : '')); },
        delete(ref){ ops.push('delete ' + ref.caminho); },
        commit(){ lotes.push(ops); return Promise.resolve(); } }; } };
  }
  const carimbar = (c) => Object.assign({}, c, { alteradoEm: 'AGORA' });
  const AppUma = { comAuth: (op) => Promise.resolve().then(op), gravarCarimbado: (fn) => fn(carimbar) };
  // As regras recusaram o carimbo: a funcao roda de novo, sem ele.
  const AppDuas = { comAuth: AppUma.comAuth, gravarCarimbado: (fn) => fn(carimbar).then(() => fn((c) => c)) };
  const montar = (db, AppFalso) => new Function('db', 'App', 'firebase',
    extrair('lancamentosNoBatch') + '\n' + extrair('gravarPagamentos') + '\nreturn gravarPagamentos;'
  )(db, AppFalso, { firestore: { FieldValue: { serverTimestamp: () => 'AGORA' } } });
  const L = require('../lancamentos-nucleo.js');
  const pares = (tipo, id, valor, valorPago) => L.lancamentosDePagamento(
    { tipo, id, data: '2026-11-11', valor, valorPago, bancoId: 'b', historico: 'PAGTO X' }, {}, {}, {});
  const j = (x) => JSON.stringify(x);

  const db1 = dbFalso();
  assincronos.push(montar(db1, AppUma)([
    { colecao: 'duplicatas', id: 'd1', dados: { pago: true }, pares: pares('fornecedor', 'd1', 100, 100) },
    { colecao: 'duplicatas', id: 'd2', dados: { pago: true }, pares: pares('fornecedor', 'd2', 100, 110) },
    { colecao: 'pagamentosInternos', id: 'p1', dados: { pago: true }, pares: pares('interno', 'p1', 50, 60) }
  ], [{ id: 'juroslote_x', doc: { valor: 1 } }]).then(() => {
    eq('pagar: pagamentos e lancamentos em UM batch', db1.lotes.length, 1);
    eq('  ...so a duplicata carimbada; juros gravado quando ha, apagado quando nao se aplica', j(db1.lotes[0]), j([
      'set duplicatas/d1 +carimbo merge', 'set duplicatas/d2 +carimbo merge', 'set pagamentosInternos/p1 merge',
      'set lancamentos/juroslote_x',
      'set lancamentos/dup_d1', 'delete lancamentos/jurosdup_d1',
      'set lancamentos/dup_d2', 'set lancamentos/jurosdup_d2',
      'set lancamentos/int_p1', 'delete lancamentos/jurosint_p1']));
  }));

  const db2 = dbFalso();
  assincronos.push(montar(db2, AppUma)([
    { colecao: 'duplicatas', id: 'd1', dados: { pago: false }, apagar: ['dup_d1'] }
  ]).then(() => {
    eq('desfazer: despagar e apagar os lancamentos (principal e juros) no MESMO batch', j(db2.lotes), j([[
      'set duplicatas/d1 +carimbo merge', 'delete lancamentos/dup_d1', 'delete lancamentos/jurosdup_d1']]));
  }));

  const db3 = dbFalso();
  assincronos.push(montar(db3, AppDuas)([
    { colecao: 'duplicatas', id: 'd1', dados: { pago: true }, pares: pares('fornecedor', 'd1', 100, 100) }
  ]).then(() => {
    eq('funcao rodando duas vezes: o batch e remontado do zero (nada acumulado), a 2a sem carimbo', j(db3.lotes), j([
      ['set duplicatas/d1 +carimbo merge', 'set lancamentos/dup_d1', 'delete lancamentos/jurosdup_d1'],
      ['set duplicatas/d1 merge', 'set lancamentos/dup_d1', 'delete lancamentos/jurosdup_d1']]));
  }));

  const db4 = dbFalso();
  assincronos.push(Promise.resolve(montar(db4, AppUma)([])).then(() => {
    eq('nada a gravar: nenhum commit vazio', db4.lotes.length, 0);
  }));
})();

// Corrente que morreu no meio (pago sem a parcela seguinte): a tela
// acusa e deixa criar — pela mesma funcao, que e' idempotente.
eq('Pagamentos acusa recorrente pago sem sucessor e oferece criar',
  /id="avisoRecorrentes"/.test(html) && /renderAvisoRecorrentes\(\);/.test(extrair('renderPagamentos')) &&
  /SimuladorNucleo\.recorrentesSemSucessor\(pagamentosInternos,/.test(extrair('recorrentesInterrompidos')) &&
  /criarProximoRecorrente\(p\)/.test(extrair('criarProximasDe')) &&
  /'#btnCriarProximas'[\s\S]{0,1600}criarProximasDe\(/.test(html), true);
eq('  ...sem acusar o que ainda esta sendo criado', /return !aguardandoSucessor\[p\.id\];/.test(extrair('recorrentesInterrompidos')), true);

// 3) Trava de pagamento com aviso (antes o clique morria calado).
eq('nenhum "if(pagandoId) return;" mudo sobrou', /if\(pagandoId\) return;/.test(html), false);
eq('  ...as cinco entradas avisam', (html.match(/if\(pagamentoOcupado\(\)\) return;/g) || []).length, 5);

// 4) Fim de semana: no domingo o sabado conta como "hoje" (so' a
//    segunda recuava, e o boleto de sabado ficava ATRASADO um dia).
(function(){
  const com = (dow) => new Function('hojeISO', 'somarDias', 'Date',
    extrair('inicioJanelaHoje') + '\nreturn inicioJanelaHoje();'
  )(() => '2026-11-16', somarDias, function(){ this.getDay = () => dow; });
  eq('janela de hoje: segunda recua 2, domingo recua 1, os outros dias nao recuam',
    [com(1), com(0), com(2), com(6)].join(' | '), '2026-11-14 | 2026-11-15 | 2026-11-16 | 2026-11-16');
  eq('os vencimentos de "A importar" usam a mesma janela',
    /App\.tabelaVencimentos\(dups, \{[^}]*inicioHoje: inicioJanelaHoje\(\) \}\)/.test(html), true);
})();

// 5) "Zero e' afirmacao" tambem em A importar e no Painel.
eq('A importar espera as notas antes de dizer "nenhuma nota pendente"',
  /if\(!carregouNotas\)\{/.test(extrair('renderImportar')) && /if\(!carregouNotas\)\{/.test(extrair('renderCanceladas')), true);
eq('Painel: os cartoes esperam tambem as notas, e "NF-e a receber" nao afirma zero',
  /var painelPronto = carregouDuplicatas && carregouPgtosInternos && carregouNotas;/.test(extrair('renderPainel')) &&
  /if\(!carregouNotas\)\{[\s\S]{0,200}\$\('kReceberValor'\)\.textContent = '--';/.test(extrair('renderPainel')), true);
eq('Painel: "Proximo mes" e "Proximos 5 meses" somam os recorrentes projetados, marcados',
  /SimuladorNucleo\.projetarInternos\(pagamentosInternos, fimProx5\)/.test(extrair('renderPainel')) &&
  /_projetado: true/.test(extrair('renderPainel')) && /🔄 projetado/.test(extrair('renderPainel')), true);

// 6) Fornecedores: nota emitida antes do corte das duplicatas tem
//    parcelas que nem foram baixadas — entrava como "a vista".
eq('Fornecedores ignora nota anterior ao corte das duplicatas (fora do historico completo)',
  /var corteDuplicatas = carregarTudo \? '' : cortePorMeses\(MESES_HISTORICO\);/.test(extrair('mapaFornecedores')) &&
  /if\(corteDuplicatas && n\.dataEmissao && n\.dataEmissao < corteDuplicatas\) return;/.test(extrair('mapaFornecedores')), true);

// 7) Vendas x Compras: falha nao vira laco, e salvar nao apaga vinculo.
(function(){
  let buscas = 0;
  const tela = new Function('fetch', 'router', '$', 'App', 'URL_GVIZ_VENDAS', 'linhasVendasDaResposta', 'parseGvizTexto',
    'var vendasLinhas = null, vendasErro = null, buscandoVendas = false, renders = 0;\n' +
    'function renderVendas(){ renders++; carregarVendas(false); }\n' + // como a tela: todo render pede a carga
    extrair('carregarVendas') +
    '\nreturn { carregar: carregarVendas, ver: function(){ return [vendasErro, renders]; } };'
  )(() => { buscas++; return Promise.reject(new Error('sem rede')); },
    { atual: () => 'Vendas' }, () => ({}), { erroDe: (e) => e.message }, 'url', null, null);
  tela.carregar(false);
  assincronos.push(new Promise(r => setTimeout(r, 30)).then(() => {
    eq('planilha fora do ar: UMA busca, o erro fica na tela (antes: laco de fetch sem pausa)',
      JSON.stringify([buscas, tela.ver()]), JSON.stringify([1, ['sem rede', 1]]));
    tela.carregar(true);
    return new Promise(r => setTimeout(r, 30));
  }).then(() => {
    eq('  ...e so o botao Recarregar (forcar) tenta de novo', buscas, 2);
  }));
})();
eq('vinculos: erro de leitura tambem so tenta de novo pelo botao',
  /\|\| \(erroVinculos && !forcar\)\) return;/.test(extrair('carregarVinculos')) &&
  /carregarVendas\(true\); carregarVinculos\(true\);/.test(html), true);
eq('salvar vinculos: barrado sem a leitura do banco, e gravado por transacao relendo o documento',
  /if\(!db \|\| !carregouVinculos\)\{/.test(extrair('salvarVinculos')) &&
  /db\.runTransaction\(function\(tx\)\{\s*return tx\.get\(ref\)/.test(extrair('salvarVinculos')) &&
  /\.doc\('vendasCompras'\)\.set\(novo\)/.test(html) === false, true);
eq('busca de vinculo nao trava mais com edicao pendente',
  /if\(Object\.keys\(vinculosEdicao\)\.length\) return;/.test(html), false);

// 8) PDF do DDA lido sem eval (CVE-2024-4367, pdf.js 3.x).
eq('pdf.js: getDocument com isEvalSupported:false',
  /pdfjsLib\.getDocument\(\{ data: buf, isEvalSupported: false \}\)/.test(html) &&
  /getDocument\(\{ data: buf \}\)/.test(html) === false, true);

// ── Relatorio impresso (pagamentos-nucleo.js) ─────────────────
(function(){
  const P = require('../pagamentos-nucleo.js');
  const eqj = (t, a, b) => eq(t, JSON.stringify(a), JSON.stringify(b));
  const lista = [
    { id: 'a', _tipo: 'fornecedor', descricao: 'CERAMICA X', numeroNota: '10', parcela: '1', valor: 100.1, vencimento: '2026-10-20', pago: false, _recebido: true },
    { id: 'b', _tipo: 'fornecedor', descricao: 'CERAMICA X', numeroNota: '11', parcela: '2', valor: 50, vencimento: '2026-10-20', pago: true, dataPagamento: '2026-10-19', _recebido: false, obsPagamento: 'pix' },
    { id: 'c', _tipo: 'interno', descricao: 'Energia', categoria: 'energia', valor: 300, vencimento: '2026-10-28', pago: false, recorrente: true },
    { id: 'd', _tipo: 'interno', descricao: 'Sem data', categoria: 'outro', valor: 1, vencimento: null, pago: false }
  ];
  const r = P.resumo(lista, '2026-10-26');
  eqj('resumo: total, atrasado (vencido antes de hoje e nao pago), a vencer (inclui sem data) e pago', [r.itens, r.total, r.atrasado, r.aVencer, r.pago], [4, 451.1, 100.1, 301, 50]);
  eqj('por dia: agrupa por vencimento com subtotal, sem data por ultimo', P.porDia(lista).map(d => d.dia + ':' + d.linhas.length + ':' + d.total), ['2026-10-20:2:150.1', '2026-10-28:1:300', ':1:1']);
  const h = P.htmlRelatorio(lista, { hoje: '2026-10-26', hora: '08:40', inicioHoje: '2026-10-26', escopo: 'todos', filtro: 'todas', busca: 'x', categoriaRotulo: v => v === 'energia' ? 'Energia elétrica' : 'Outros' });
  eqj('relatorio: titulo, filtro, busca, dia atrasado marcado, pago com data, categoria pelo rotulo, recorrente e observacao',
    ['CONTROLE DE PAGAMENTOS — TODOS', 'filtro: Todas', 'busca: "x"', 'VENCIMENTO 20/10/2026 — ATRASADO', 'PAGO 19/10/2026', 'Energia elétrica', '· recorrente', '· pix', 'SEM VENCIMENTO'].map(t => h.includes(t)), [true, true, true, true, true, true, true, true, true]);
  eqj('relatorio: escopo fornecedores tem a coluna recebido e nao tem categoria; interno o contrario',
    [P.htmlRelatorio(lista, { escopo: 'fornecedores' }).includes('REC.'), P.htmlRelatorio(lista, { escopo: 'fornecedores' }).includes('CATEGORIA'),
     P.htmlRelatorio(lista, { escopo: 'interno' }).includes('REC.'), P.htmlRelatorio(lista, { escopo: 'interno' }).includes('CATEGORIA')], [true, false, false, true]);
  eq('relatorio: lista vazia avisa', P.htmlRelatorio([], {}).includes('Nenhum item nesse filtro.'), true);
  eq('relatorio: escapa HTML', P.htmlRelatorio([{ descricao: '<b>x</b>', valor: 1, vencimento: '2026-01-01' }], {}).includes('&lt;b&gt;x&lt;/b&gt;'), true);
  eq('a tela guarda a lista inteira do render para o relatorio', /listaPagRelatorio = lista;/.test(html) && /PagamentosNucleo\.htmlRelatorio\(listaPagRelatorio/.test(html), true);
})();

// ── Auditoria externa de 11/11/2026 ──────────────────────────
{
  // Listas e objetos comparados pelo CONTEUDO (o eq deste arquivo compara por identidade).
  const eqJ = (t, a, b) => eq(t, JSON.stringify(a), JSON.stringify(b));
  const excluir = html.slice(html.indexOf("'.excluir-pgto'"), html.indexOf("'.excluir-pgto'") + 4500);
  eqJ('excluir interno PAGO confere o mes exportado e o juros do lote antes de apagar',
    [/mesExportadoLc\(m\)/.test(excluir), /jurosDeLoteDe\('int_' \+ id\)/.test(excluir), /apagarJuros\.forEach/.test(excluir)], [true, true, true]);
  eqJ('o juros do lote grava a lista de quem entrou nele (itensDoLote), e o desfazer consulta por ela',
    [/itensDoLote: itensDoLote/.test(html), /where\('itensDoLote', 'array-contains', prefixo\)/.test(extrair('jurosDeLoteDe')),
     /confirmarDesfazer\([\s\S]{0,200}'dup_' \+ id/.test(html), /confirmarDesfazer\([\s\S]{0,200}'int_' \+ id/.test(html)], [true, true, true, true]);
  eqJ('prorrogar em lote tira os ja pagos', /selProrrogarBtn'\)\.addEventListener[\s\S]{0,1500}pago/.test(html), true);
  eqJ('desfazer recorrente oferece tratar a parcela seguinte', /oferecerApagarSucessor\(pgto\)/.test(html), true);

  // Funcoes puras extraidas da tela.
  const Dda = require('../dda-nucleo.js');
  const Lanc = require('../lancamentos-nucleo.js');
  const f = new Function('App', 'DdaNucleo', 'N',
    extrair('valorPagoNaBaixaDda') + '\n' + extrair('jurosDaBaixaDda') + '\n' + extrair('cuNativosFora') + '\n' + extrair('lancamentosQueOMapaResolve') + '\n' +
    'return { valorPagoNaBaixaDda, jurosDaBaixaDda, cuNativosFora, lancamentosQueOMapaResolve };')(App, Dda, Lanc);

  // DDA: o juros anunciado e' o que sera' gravado (pago - DUPLICATA), nao pago - boleto.
  const linha = (dup, boletoCent, pagoCent) => ({ casamento: { duplicata: { valor: dup } }, registro: { valorCentavos: boletoCent },
    extrato: pagoCent == null ? null : { lancamento: {}, valorPagoCentavos: pagoCent } });
  eqJ('DDA: debito igual a duplicata (dentro da tolerancia) = paga a duplicata, sem juros',
    [f.valorPagoNaBaixaDda(linha(100, 10003, 10003)), f.jurosDaBaixaDda(linha(100, 10003, 10003))], [100, 0]);
  eqJ('DDA: boleto 3 centavos acima da duplicata e debito com R$ 5 de juros: juros = pago - duplicata (5,03), o mesmo do lancamento',
    [f.valorPagoNaBaixaDda(linha(100, 10003, 10503)), f.jurosDaBaixaDda(linha(100, 10003, 10503)),
     Lanc.lancamentosDePagamento({ tipo: 'fornecedor', id: 'x', data: '2026-11-11', valor: 100, valorPago: 105.03, bancoId: 'b' }, {}, {}, {})[1].doc.valor], [105.03, 5.03, 5.03]);
  eqJ('DDA sem extrato: boleto diferente da duplicata vale o boleto; pago a menor nao gera juros',
    [f.valorPagoNaBaixaDda(linha(100, 9000, null)), f.jurosDaBaixaDda(linha(100, 9000, null))], [90, 0]);

  // Custos no modo "do app": o que fica de fora e' contado.
  eqJ('custos: lancamentos do app sem conta (e sem valor) sao contados, com o total em centavos',
    f.cuNativosFora([{ contaDebito: 'a', contaCredito: 'b', valorCentavos: 100 }, { contaDebito: null, contaCredito: 'b', valorCentavos: 5000 },
      { contaDebito: null, contaCredito: null, valorCentavos: 2500 }, { contaDebito: 'a', contaCredito: 'b', valorCentavos: 0 }]),
    { semConta: { qtd: 2, centavos: 7500 }, semValor: 1 });

  // Mapa de contas: o que o mapa novo resolve entre os pendentes.
  const bancos = { b1: { conta: '1.1.1.2.0001' } };
  const cats = { c1: { conta: '2.1.1.1.0001' }, cj: { conta: '4.2.4.1.0002' }, cf: { conta: '2.1.4.1.0001' } };
  const pend = [
    { id: 'dup_A', origemId: 'dup_A', bancoId: 'b1', mes: '2026-10' },
    { id: 'jurosdup_A', origemId: 'dup_A', bancoId: 'b1', mes: '2026-10' },
    { id: 'int_F', origemId: 'int_F', bancoId: 'b1', mes: '2026-10' },
    { id: 'int_SEM', origemId: 'int_SEM', bancoId: 'b1', mes: '2026-10' },
    { id: 'dup_SEMBANCO', origemId: 'dup_SEMBANCO', bancoId: null, mes: '2026-10' },
    { id: 'manual', origemId: null, bancoId: 'b1' },
    { id: 'dup_OK', origemId: 'dup_OK', bancoId: 'b1', contaDebito: 'x', contaCredito: 'y' }
  ];
  const r = f.lancamentosQueOMapaResolve(pend, { fornecedor: 'c1', juros: 'cj', internas: { folha: 'cf' } }, bancos, cats,
    (id) => id === 'F' ? 'folha' : (id === 'SEM' ? 'outro' : null));
  eqJ('mapa de contas: resolve os pendentes de pagamento que passaram a ter conta (principal, juros e interno)',
    r.resolvidos.map(x => [x.id, x.campos.contaDebito, x.campos.contaCredito]),
    [['dup_A', '2.1.1.1.0001', '1.1.1.2.0001'], ['jurosdup_A', '4.2.4.1.0002', '1.1.1.2.0001'], ['int_F', '2.1.4.1.0001', '1.1.1.2.0001']]);
  eqJ('mapa de contas: o que continua sem conta e CONTADO (categoria sem mapa, pagamento sem banco); manual e ja resolvido ficam de fora',
    r.restantes, 2);
}

// ── Auditoria de 30/12/2026 ──────────────────────────────────
// Sete achados da leitura completa da tela + duas melhorias. Onde da',
// o teste roda o codigo DA PAGINA contra objetos de mentira.
{
  const eqJ = (t, a, b) => eq(t, JSON.stringify(a), JSON.stringify(b));
  const { criarElemento } = require('./dom-falso.js');
  const Lanc = require('../lancamentos-nucleo.js');
  const espera = (ms) => new Promise(r => setTimeout(r, ms || 25));

  // 1) Previsao de entrega digitada pelo teclado: o campo de data
  //    dispara `change` a cada valor completo, e o ano passa por 0002,
  //    0020, 0202 antes de chegar em 2026. Gravava "0002-..." no primeiro.
  {
    const previsaoPlausivel = new Function(extrair('previsaoPlausivel') + '\nreturn previsaoPlausivel;')();
    const casos = [['2026-11-20', true], ['2020-01-01', true], ['2099-12-31', true], ['0002-11-20', false], ['0202-11-20', false],
                   ['2019-12-31', false], ['20266-01-01', false], ['', false], [null, false], ['20/11/2026', false]];
    eqJ('previsaoPlausivel (copia da Calculadora): so data aaaa-mm-dd com ano de 2020 a 2099',
      casos.filter(c => previsaoPlausivel(c[0]) !== c[1]).map(c => c[0]), []);

    // Os dois ouvintes da tela (change e focusout), como estao na pagina.
    const ini = html.indexOf("App.delegar($('tabelaImportar'), 'change', '[data-previsao]'");
    const fim = html.indexOf("// Disponivel para retirada: so' aponta o estado");
    const ouvintes = {}, gravacoes = [], toasts = [];
    new Function('App', '$', 'notasPorChave', 'atualizarNota', 'previsaoPlausivel', 'avisoPrevisao', 'hojeISO', 'document', 'CSS',
      html.slice(ini, fim))(
      { delegar: (c, ev, sel, fn) => { ouvintes[ev] = fn; }, toast: (msg) => toasts.push(msg), toastErro: (msg) => toasts.push('ERRO ' + msg) },
      () => ({}), { K: { previsaoEntrega: '2026-11-05' }, VELHA: { previsaoEntrega: '0002-01-01' } },
      (chave, campos) => { gravacoes.push([chave, campos.previsaoEntrega]); return Promise.resolve(); },
      previsaoPlausivel, () => '', () => '2026-12-30', { querySelector: () => null }, { escape: (s) => s });
    const campo = (valor, chave) => ({ dataset: { previsao: chave || 'K' }, value: valor, disabled: false, isConnected: true, closest: () => null });

    const meio = campo('0002-11-20');
    ouvintes.change(meio);
    eqJ('previsao: ano ainda sendo digitado (0002) NAO grava e NAO trava o campo', [gravacoes.length, meio.disabled], [0, false]);
    const inteira = campo('2026-11-20');
    ouvintes.change(inteira);
    eqJ('previsao: data inteira grava na hora (e trava o campo enquanto grava)', [gravacoes, inteira.disabled], [[['K', '2026-11-20']], true]);
    ouvintes.change(campo(''));
    eqJ('previsao: campo limpo grava null', gravacoes[1], ['K', null]);

    const largado = campo('0202-11-20');
    ouvintes.focusout(largado);
    eqJ('previsao: sair do campo com a data pela metade devolve o valor do banco e avisa',
      [largado.value, toasts.length, /incompleta/.test(toasts[0] || '')], ['2026-11-05', 1, true]);
    ouvintes.focusout(campo('2026-11-21'));
    ouvintes.focusout(Object.assign(campo('0202-11-20'), { disabled: true }));
    ouvintes.focusout(campo('0002-01-01', 'VELHA'));
    eq('  ...e fica calado com data inteira, campo gravando ou data ruim que ja estava no banco', toasts.length, 1);
    assincronos.push(espera());
  }

  // 2 e 3) F5 / link direto em Custos e em Vendas: a tela nasce antes do
  //        banco e do login, e ninguem a redesenhava depois.
  {
    eqJ('a entrada, terminando (com banco ou com erro), redesenha Custos e Vendas — e a guarda de iniciar() continua liberada no fim',
      [/carregarFornOcultos\(\);\s*aoResolverEntrada\(\);\s*\}\)\.catch\(function\(e\)\{[\s\S]{0,300}aoResolverEntrada\(\);\s*\}\)\.then\(function\(\)\{ iniciando = false; \}\);/.test(extrair('iniciar')),
       /entradaResolvida = true;/.test(extrair('aoResolverEntrada')),
       /if\(tela === 'Custos'\) entrarCustos\(\);\s*else if\(tela === 'Vendas'\) renderVendas\(\);/.test(extrair('aoResolverEntrada')),
       /try\{/.test(extrair('aoResolverEntrada'))], [true, true, true, true]);

    let buscas = 0, leituras = 0;
    const tela = new Function('fetch', 'router', '$', 'App', 'URL_GVIZ_VENDAS', 'linhasVendasDaResposta', 'parseGvizTexto', 'db',
      'var vendasLinhas = null, vendasErro = null, buscandoVendas = false, vendasOrigem = null, entradaResolvida = false;\n' +
      'function renderVendas(){}\n' + extrair('carregarVendas') +
      '\nreturn { carregar: carregarVendas, entrou: function(){ entradaResolvida = true; },' +
      ' ver: function(){ return [vendasLinhas && vendasLinhas.length, vendasOrigem && vendasOrigem.fonte, vendasErro]; } };'
    )(() => { buscas++; return Promise.reject(new Error('planilha privada')); }, { atual: () => 'Vendas' }, () => ({}),
      { erroDe: (e) => e.message, lerVendas: () => { leituras++; return Promise.resolve({ linhas: [{ ano: 2026, mes: 12 }], descartadas: 0, atualizadoEm: 1 }); } },
      'url', null, null, {});
    tela.carregar(false);
    assincronos.push(espera().then(() => {
      eqJ('vendas: antes de a entrada terminar NADA e lido (nem a planilha, nem o banco)', [buscas, leituras, tela.ver()], [0, 0, [null, null, null]]);
      tela.entrou();
      tela.carregar(false);
      return espera();
    }).then(() => {
      eqJ('  ...e depois dela vem do banco, sem tocar na planilha', [buscas, leituras, tela.ver()], [0, 1, [1, 'banco', null]]);
    }));
  }

  // 4) Pagar sem reconferir: o dialogo fica aberto o tempo que a pessoa
  //    quiser, e outro computador paga o mesmo item nesse intervalo.
  {
    const motivo = new Function('fmtData', extrair('motivoParaNaoPagar') + '\nreturn motivoParaNaoPagar;')(App.fmtData);
    eqJ('reconferencia: em aberto pode pagar; pago em outro computador e sumido NAO (com o motivo)',
      [motivo({ id: 'a', pago: false }), /pago em outro computador[\s\S]*20\/12\/2026[\s\S]*Nada foi gravado/.test(motivo({ pago: true, dataPagamento: '2026-12-20' }) || ''),
       /saiu da lista[\s\S]*Nada foi gravado/.test(motivo(null) || '')], [null, true, true]);
    eqJ('pagamento individual (duplicata e interno) reconfere DEPOIS do dialogo e ANTES de gravar',
      [/motivoParaNaoPagar\(duplicatas\.find\(function\(x\)\{ return x\.id === id; \}\) \|\| null\);\s*if\(motivo\)\{ App\.toast\(motivo, 'info', 0\); return; \}[\s\S]{0,900}return gravarPagamentos\(\[\{ colecao: 'duplicatas', id: id,/.test(html),
       /motivoParaNaoPagar\(pgtoInternoPorId\(id\)\);\s*if\(motivo\)\{ App\.toast\(motivo, 'info', 0\); return; \}[\s\S]{0,900}return gravarPagamentos\(\[\{ colecao: 'pagamentosInternos', id: id,/.test(html)], [true, true]);

    // O botao "Marcar como pagas" DA PAGINA, com o dialogo de mentira
    // mexendo na lista enquanto esta' "aberto".
    const iniLote = html.indexOf("$('selPagarBtn').addEventListener('click', function(){");
    const fimLote = html.indexOf('  // Prorrogar vencimento');
    function lote(enquantoODialogoEstaAberto){
      const toasts = [], chamadas = [], els = {};
      const itens = new Map([
        ['a', { id: 'a', _tipo: 'fornecedor', descricao: 'CERAMICA X', numeroNota: '10', valor: 100, pago: false }],
        ['b', { id: 'b', _tipo: 'fornecedor', descricao: 'CERAMICA Y', numeroNota: '11', valor: 200, pago: false }]]);
      const tela = new Function('$', 'App', 'pagPorId', 'contabilDoPagamento', 'pedirPagamento', 'gravarSelecionados', 'sugestoesObs',
        'LancamentosNucleo', 'fmtData', 'brl', 'pgtoInternoPorId', 'criarProximoRecorrente', 'atualizarBarraSelecao', 'agendarRender',
        'var pagandoId = null, gravandoLote = false, selecionados = { a: true, b: true }, aguardandoSucessor = {};\n' +
        extrair('pagamentoOcupado') + '\n' + extrair('somaSelecionada') + '\n' + html.slice(iniLote, fimLote) +
        '\nreturn { trava: function(){ return pagandoId; } };'
      )((id) => els[id] || (els[id] = criarElemento('button', id)),
        { toast: (msg) => toasts.push(msg), toastErro: (msg, e) => toasts.push('ERRO ' + msg + ' ' + (e && e.stack || e)), centavos: App.centavos },
        itens, () => Promise.resolve({ bancos: {}, categorias: {}, mapa: {} }),
        () => { enquantoODialogoEstaAberto(itens); return Promise.resolve({ data: '2026-12-30', bancoId: 'b1', valorPago: null, obs: null }); },
        (ids, btn, verbo, camposDe) => { chamadas.push({ ids: ids, camposDe: camposDe }); return { gravadas: ids.length, promessa: Promise.resolve() }; },
        () => [], Lanc, App.fmtData, App.brl, () => null, () => Promise.resolve({ motivo: 'ultima' }), () => {}, () => {});
      els.selPagarBtn.disparar('click');
      return espera().then(() => ({ toasts, chamadas, trava: tela.trava(), itens }));
    }
    assincronos.push(lote((itens) => { itens.get('b').pago = true; }).then(r => {
      eqJ('lote: item PAGO em outro computador com o dialogo aberto -> nada e gravado, aviso com a contagem, trava liberada',
        [r.chamadas.length, /1 de 2 item\(ns\) do lote foi pago ou saiu[\s\S]*NADA foi gravado/.test(r.toasts.join(' | ')), r.trava], [0, true, null]);
    }));
    assincronos.push(lote((itens) => { itens.delete('b'); }).then(r => {
      eqJ('lote: item que SAIU da lista com o dialogo aberto -> tambem nao grava', [r.chamadas.length, r.toasts.length, r.trava], [0, 1, null]);
    }));
    assincronos.push(lote(() => {}).then(r => {
      const camposDe = r.chamadas[0] && r.chamadas[0].camposDe;
      const c = camposDe(r.itens.get('a'), 'a');
      eqJ('lote: sem mudanca, grava os dois — duplicata paga com o lancamento no mesmo item, trava liberada',
        [r.chamadas.length, r.chamadas[0].ids, c.colecao, c.dados.pago, c.dados.pagoEmLote, c.dados.valorPago, c.pares[0].id, r.trava],
        [1, ['a', 'b'], 'duplicatas', true, true, 100, 'dup_a', null]);
      eqJ('lote: a montagem de cada item pula o ja pago e o desconhecido (a mesma guarda do prorrogar)',
        [camposDe(Object.assign({}, r.itens.get('a'), { pago: true }), 'a'), camposDe(undefined, 'z')], [null, null]);
      eq('  ...e diz quantos ficaram de fora na mensagem final', /foraDoLote \+ ' item\(ns\) ficaram de fora/.test(html), true);
    }));
  }

  // 5 e 9) Mês ja' exportado para o contador: avisado ANTES de confirmar
  //        (selo no dialogo) e, depois de gravado, num aviso que fica.
  {
    const exportado = (mes) => (mes === '2026-11' ? { em: '2026-12-03' } : null);
    const selo = new Function('mesExportadoLc', 'rotuloMesLc', 'App', extrair('seloMesExportado') + '\nreturn seloMesExportado;')(
      exportado, (mes) => mes.substring(5, 7) + '/' + mes.substring(0, 4), App);
    eqJ('selo de mês exportado: so fala do mês exportado, uma vez, com o texto de pagar ou de desfazer',
      [selo(['2026-12-30', null, ''], false), /^⚠ 11\/2026 já foi exportado para o contador em 03\/12\/2026: o lançamento deste pagamento NÃO está/.test(selo(['2026-11-28', '2026-11-05', '2026-12-01'], false)),
       /CONTINUA no arquivo/.test(selo(['2026-11-28'], true))], ['', true, true]);
    eqJ('desfazer mostra o selo (mês do pagamento e do juros de lote apagado junto) antes de confirmar',
      [/seloMesExportado\(\[dataPagamento\]\.concat\(apagar\.map\(/.test(extrair('confirmarDesfazer')),
       /'dup_' \+ id, d\.pagoEmLote === true, d\.dataPagamento\)/.test(html), /'int_' \+ id, true, pgto\.dataPagamento\)/.test(html)], [true, true, true]);
    eq('a baixa pelo DDA, com a data em branco, entrega ao dialogo as datas de cada boleto',
      /datasSemEscolha: itens\.map\(function\(l\)\{ return dataDaBaixaDda\(l, null, hojeBaixa\); \}\)/.test(extrair('baixarPelaDda')), true);

    const abertos = [];
    const avisar = new Function('App', 'var toastMesExportado = null;\n' + extrair('avisarMesExportado') + '\nreturn avisarMesExportado;')(
      { toast: (texto, tipo, segundos) => { const el = { parentNode: {}, texto, tipo, segundos }; abertos.push(el); return el; } });
    avisar('mês X'); avisar('mês X');
    eqJ('aviso de mês exportado: fica ate ser fechado (0 segundos) e o mesmo texto, ainda aberto, nao empilha',
      [abertos.length, abertos[0].tipo, abertos[0].segundos], [1, 'info', 0]);
    abertos[0].parentNode = null; // a pessoa fechou
    avisar('mês X'); avisar('mês Y');
    eq('  ...fechado, ou com outro texto, avisa de novo', abertos.length, 3);
  }

  // 8) Valor pago muito diferente do devido: confirmacao propria.
  {
    const dif = new Function(extrair('diferencaGrandeNoPagamento') + '\nreturn diferencaGrandeNoPagamento;')();
    eqJ('diferenca grande: ate 10% (inclusive) passa direto, para cima e para baixo; sem base ou sem valor nao compara',
      [dif(1500, 1500), dif(1650, 1500), dif(1350, 1500), dif(36.66, 33.33), dif(100, 0), dif(null, 1500), dif(1500, null)],
      [null, null, null, null, null, null, null]);
    eqJ('diferenca grande: acima de 10% devolve a diferenca, o sentido e o percentual (em centavos, sem float)',
      [dif(15000, 1500), dif(150, 1500), dif(1650.01, 1500).diferenca, dif(1349.99, 1500).paraMais, dif(36.67, 33.33).diferenca],
      [{ diferenca: 13500, paraMais: true, pct: 900 }, { diferenca: 1350, paraMais: false, pct: 90 }, 150.01, false, 3.34]);

    // O dialogo DA PAGINA, num DOM de mentira: digita, clica em confirmar.
    function dialogo(opcoes, digitado, respostaDaConfirmacao, data){
      const criados = [], confirmacoes = [];
      const pedir = new Function('App', 'document', 'hojeISO', 'escapeHtml', 'brl', 'localStorage', 'mesExportadoLc', 'rotuloMesLc',
        extrair('seloMesExportado') + '\n' + extrair('diferencaGrandeNoPagamento') + '\n' + extrair('pedirPagamento') + '\nreturn pedirPagamento;'
      )({ abrirModal: (construir) => new Promise(res => construir(criarElemento('div'), res)),
          confirmar: (o) => { confirmacoes.push(o); return Promise.resolve(respostaDaConfirmacao); },
          parseDinheiroBR: App.parseDinheiroBR, centavos: App.centavos, fmtData: App.fmtData },
        { createElement: (tag) => { const el = criarElemento(tag); criados.push(el); return el; } },
        () => '2026-12-30', App.escapeHtml, App.brl, { getItem: () => null, setItem(){} },
        (mes) => (mes === '2026-11' ? { em: '2026-12-03' } : null), (mes) => mes.substring(5, 7) + '/' + mes.substring(0, 4));
      let fechou = false, resposta;
      pedir(Object.assign({ bancos: {} }, opcoes)).then(v => { fechou = true; resposta = v; });
      const campoData = criados.find(el => el.type === 'date');
      const campoValor = criados.find(el => el.inputMode === 'decimal');
      const selo = criados.find(el => el.attr_role === 'status');
      const seloAntes = selo.textContent;
      if(data){ campoData.value = data; campoData.disparar('change'); }
      if(digitado != null) campoValor.value = digitado;
      // (o titulo do dialogo tem o mesmo texto do botao — por isso a tag)
      criados.find(el => el.tagName === 'BUTTON' && el.textContent === (opcoes.confirmar || 'Confirmar pagamento')).disparar('click');
      return espera().then(() => ({ fechou, resposta, confirmacoes, seloAntes, selo: selo.textContent }));
    }
    assincronos.push(dialogo({ valorBase: 1500 }, '15.000,00', false).then(r => {
      const msg = (r.confirmacoes[0] || {}).mensagem || '';
      eqJ('boleto de 1.500 com 15.000 digitado: pergunta antes, mostrando os dois valores, a diferenca e o sentido',
        [r.confirmacoes.length, msg.includes(App.brl(15000)), msg.includes(App.brl(1500)), msg.includes(App.brl(13500)), /a MAIS \(900% do devido\)/.test(msg)],
        [1, true, true, true, true]);
      eq('  ..."Corrigir o valor": o dialogo do pagamento continua aberto e nada e devolvido para gravar', r.fechou, false);
    }));
    assincronos.push(dialogo({ valorBase: 1500 }, '15.000,00', true).then(r => {
      eqJ('  ...confirmando, o valor digitado segue para a gravacao', [r.fechou, r.resposta && r.resposta.valorPago, r.resposta && r.resposta.data], [true, 15000, '2026-12-30']);
    }));
    assincronos.push(dialogo({ valorBase: 1500 }, '150,00', false).then(r => {
      eqJ('um zero a MENOS (150 num boleto de 1.500) tambem pergunta', [r.confirmacoes.length, /a MENOS \(90% do devido\)/.test((r.confirmacoes[0] || {}).mensagem || ''), r.fechou], [1, true, false]);
    }));
    assincronos.push(dialogo({ valorBase: 1500 }, '1.600,00', false).then(r => {
      eqJ('juros normais (1.600 num boleto de 1.500) passam direto, sem pergunta', [r.confirmacoes.length, r.fechou, r.resposta && r.resposta.valorPago], [0, true, 1600]);
    }));
    assincronos.push(dialogo({ valorBase: 300, valorOpcional: true, confirmar: 'Marcar como pagas' }, '', false).then(r => {
      eqJ('lote sem total digitado: nada a comparar', [r.confirmacoes.length, r.fechou, r.resposta && r.resposta.valorPago], [0, true, null]);
    }));
    assincronos.push(dialogo({ valorBase: 300, valorOpcional: true, confirmar: 'Marcar como pagas' }, '400,00', false).then(r => {
      eqJ('lote com total 33% acima da soma: pergunta antes de virar juros do lote', [r.confirmacoes.length, r.fechou], [1, false]);
    }));
    assincronos.push(dialogo({ valorBase: 1500 }, null, false, '2026-11-28').then(r => {
      eqJ('dialogo: a data de hoje (mês aberto) nao tem selo; trocar para um mês ja exportado faz o selo aparecer ANTES de confirmar',
        [r.seloAntes, /^⚠ 11\/2026 já foi exportado/.test(r.selo), r.fechou, r.resposta && r.resposta.data], ['', true, true, '2026-11-28']);
    }));
  }

  // 6) "Criar próximas parcelas": um "criar" por item; todas, so' com
  //    confirmacao que lista os nomes.
  {
    const el = criarElemento('div', 'avisoRecorrentes');
    const toasts = [], criadosPara = [];
    const interrompidos = [{ id: 'alug', descricao: 'Aluguel', valor: 900 }, { id: 'cons', descricao: 'Consórcio <b>', valor: 500 }];
    const registrados = []; // o console.error da falha, para nao sujar a saida do teste
    const tela = new Function('$', 'App', 'escapeHtml', 'fmtData', 'recorrentesInterrompidos', 'calcularProximoVencimento', 'criarProximoRecorrente', 'console',
      'var criandoProximas = false;\n' + extrair('renderAvisoRecorrentes') + '\n' + extrair('criarProximasDe') +
      '\nreturn { desenhar: renderAvisoRecorrentes, criar: criarProximasDe, travado: function(){ return criandoProximas; } };'
    )(() => el, { toast: (msg, tipo) => toasts.push([msg, tipo]) }, App.escapeHtml, App.fmtData, () => interrompidos, () => '2027-01-10',
      (p) => { criadosPara.push(p.id); if(p.id === 'cons') throw new Error('quebrou na montagem'); return Promise.resolve({ motivo: 'criado', vencimento: '2027-01-10' }); },
      { error: function(){ registrados.push(arguments[0]); } });
    tela.desenhar();
    eqJ('aviso de recorrentes: cada item tem o seu "criar" e o seu "não repete mais"; o "criar todas" continua la',
      [(el.innerHTML.match(/data-criar-rec="/g) || []).length, (el.innerHTML.match(/data-encerrar-rec="/g) || []).length,
       /data-criar-rec="alug"/.test(el.innerHTML), /id="btnCriarProximas"/.test(el.innerHTML), /<b>/.test(el.innerHTML)], [2, 2, true, true, false]);
    eqJ('"criar" de um item cria SO o dele; "criar todas" pede confirmacao listando os nomes antes',
      [/'\[data-criar-rec\]'[\s\S]{0,200}criarProximasDe\(recorrentesInterrompidos\(\)\.filter\(function\(p\)\{ return p\.id === id; \}\)\);/.test(html),
       /'#btnCriarProximas'[\s\S]{0,300}App\.confirmar\(\{[\s\S]{0,400}lista\.map\(function\(p\)\{[\s\S]{0,900}if\(!ok\) return;[\s\S]{0,400}criarProximasDe\(/.test(html)], [true, true]);
    tela.criar(interrompidos);
    assincronos.push(espera().then(() => {
      eqJ('criar proximas: uma por vez; erro na montagem de uma vira falha contada e o botao NAO fica travado',
        [criadosPara, toasts[0], tela.travado(), registrados.length], [['alug', 'cons'], ['1 parcela(s) criada(s). 1 não foram criadas — tente de novo.', 'erro'], false, 1]);
    }));
  }

  // 7) Carga que falha por erro que NAO e' de permissao (cota, indice):
  //    a escuta nao volta sozinha e a tela ficava em "carregando..." ate' o F5.
  {
    const com = (falha) => new Function('escapeHtml', 'var falhaCarga = ' + JSON.stringify(falha) + ';\n' + extrair('htmlCarregando') + '\nreturn htmlCarregando;')(App.escapeHtml);
    eqJ('carregando: sem falha, o texto de sempre; com falha, "Não carregou" + o motivo (escapado) + botao de tentar de novo',
      [com(null)('Carregando notas...'), /^⚠ Não carregou \(notas: Quota &lt;x&gt;\) — <button type="button" class="acao-mini" data-tentar-carga>Tentar de novo<\/button>$/.test(com('notas: Quota <x>')('Carregando notas...'))],
      ['Carregando notas...', true]);
    eqJ('a falha e marcada na escuta, some na carga nova, e as telas desenham mesmo sem nada carregado',
      [/App\.toast\('Erro ao carregar ' \+ rotulo \+ ': ' \+ App\.erroDe\(e\), 'erro'\);[\s\S]{0,300}falhaCarga = rotulo \+ ': ' \+ App\.erroDe\(e\);\s*atualizarAvisoFalhaCarga\(\);\s*agendarRender\(\);/.test(html),
       /pararEscutas\(\);[\s\S]{0,120}falhaCarga = null;\s*atualizarAvisoFalhaCarga\(\);/.test(extrair('escutarColecoes')),
       /if\(!forcar && !TELAS_SEM_NOTAS\[router\.atual\(\)\] && !carregouNotas && !carregouDuplicatas && !falhaCarga\) return;/.test(extrair('renderAtual')),
       /id="avisoFalhaCarga"/.test(html), (html.match(/htmlCarregando\('/g) || []).length >= 9,
       (html.match(/falhaCarga \? 'não carregou' : 'carregando\.\.\.'/g) || []).length], [true, true, true, true, true, 2]);

    function tentar(pronto){
      const passos = [];
      const f = new Function('db', 'setStatus', 'escutarColecoes', 'renderAtual',
        'var prontoParaEscutar = ' + pronto + ', escutasAbertas = false;\n' + extrair('tentarCargaDeNovo') + '\ntentarCargaDeNovo(); return escutasAbertas;');
      const abertas = f({}, (t) => passos.push('status:' + t), () => passos.push('escutar'), (forcar) => passos.push('desenhar:' + forcar));
      return [abertas, passos];
    }
    eqJ('"Tentar de novo" refaz as escutas e redesenha a tela; antes do login nao faz nada',
      [tentar(true), tentar(false)], [[true, ['status:Carregando notas...', 'escutar', 'desenhar:true']], [false, []]]);
    eq('  ...e o clique vale em qualquer tela (ouvinte no document)',
      /document\.addEventListener\('click', function\(ev\)\{[\s\S]{0,200}closest\('\[data-tentar-carga\]'\)[\s\S]{0,60}tentarCargaDeNovo\(\);/.test(html), true);
  }
}

// O resumo espera as verificacoes assincronas (gravacoes de mentira).
Promise.all(assincronos).catch((e) => { erro('verificacao assincrona estourou: ' + (e && e.stack || e)); }).then(() => {
  console.log(problemas ? '  >>> ' + problemas + ' PROBLEMA(S)' : '  >>> tudo certo');
  process.exitCode = problemas ? 1 : 0;
});
