// Testes diretos das funcoes de app-shared.js.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { instalar } = require('./dom-falso.js');

const { window } = instalar([]);
const ctx = vm.createContext(window);
vm.runInContext(fs.readFileSync(path.resolve(__dirname, '..', 'app-shared.js'), 'utf8'), ctx, {
  filename: 'app-shared.js'
});
const App = window.App;

let ok = 0, falhas = 0;
function conferir(nome, obtido, esperado) {
  const igual = JSON.stringify(obtido) === JSON.stringify(esperado);
  if (igual) { ok++; }
  else {
    falhas++;
    console.log('  [X] ' + nome + '\n      esperado: ' + JSON.stringify(esperado) +
                '\n      obtido:   ' + JSON.stringify(obtido));
  }
}

// --- escapeHtml: fecha todas as portas de injecao em atributo e texto ---
conferir('escapeHtml aspas duplas', App.escapeHtml('a"b'), 'a&quot;b');
conferir('escapeHtml aspas simples', App.escapeHtml("a'b"), 'a&#39;b');
conferir('escapeHtml tags', App.escapeHtml('<img onerror=x>'), '&lt;img onerror=x&gt;');
conferir('escapeHtml e comercial', App.escapeHtml('a&b'), 'a&amp;b');
conferir('escapeHtml nulo vira vazio', App.escapeHtml(null), '');

// --- safeUrl: so' http/https passam ---
conferir('safeUrl https', App.safeUrl('https://loja.com/p'), 'https://loja.com/p');
conferir('safeUrl bloqueia javascript:', App.safeUrl('javascript:alert(1)'), '');
conferir('safeUrl bloqueia data:', App.safeUrl('data:text/html,<script>x</script>'), '');
conferir('safeUrl bloqueia vbscript:', App.safeUrl('vbscript:msgbox'), '');
conferir('safeUrl com espacos e maiusculas', App.safeUrl('  JavaScript:alert(1)  '), '');
conferir('safeUrl vazio', App.safeUrl(''), '');
conferir('safeUrl nulo', App.safeUrl(null), '');

// --- moeda e porcentagem ---
conferir('brl inteiro', App.brl(1234.5), 'R$ 1.234,50');
conferir('brl zero', App.brl(0), 'R$ 0,00');
conferir('brl nao-numero', App.brl(undefined), '--');
conferir('brl NaN', App.brl(NaN), '--');
conferir('pct padrao 2 casas', App.pct(0.0825), '8,25%');
conferir('pct nulo', App.pct(null), '--');

// --- centavos: o arredondamento que faz os totais fecharem ---
conferir('centavos 0.1+0.2', App.centavos(0.1 + 0.2), 0.3);
conferir('centavos meio centavo pra cima', App.centavos(1.005), 1.01);
conferir('centavos: meio centavo pra cima tambem acima de 2 (8,325 e 2,675 nao podem cair)',
  [App.centavos(8.325), App.centavos(2.675), App.centavos(0.015), App.centavos(1234.565), App.centavos(-8.325)],
  [8.33, 2.68, 0.02, 1234.57, -8.33]);
conferir('emCentavos com o mesmo criterio', [App.emCentavos(8.325), App.emCentavos(1.005), App.emCentavos(2.675)], [833, 101, 268]);
conferir('centavos negativo', App.centavos(-2.345), -2.35);
conferir('centavos preserva nulo', App.centavos(null), null);

// --- numeros em formato brasileiro ---
conferir('parseNumeroBR com R$', App.parseNumeroBR('R$ 1.234,56'), 1234.56);
conferir('parseNumeroBR ponto decimal', App.parseNumeroBR('1234.56'), 1234.56);
// Planilha de fornecedor traz "0,325" e "1,500": virgula unica seguida
// de digitos e' decimal, com quantas casas vierem (antes virava 325).
conferir('parseNumeroBR virgula com 3 decimais', App.parseNumeroBR('0,325'), 0.325);
conferir('parseNumeroBR "1,500" e um e meio', App.parseNumeroBR('1,500'), 1.5);
conferir('parseNumeroBR duas virgulas = milhar', App.parseNumeroBR('1,234,567'), 1234567);
// AMBIGUIDADE CONHECIDA (comportamento original, mantido de proposito):
// sem virgula, "1.234" e' lido como 1,234 e nao como mil duzentos e
// trinta e quatro. Nao da' para desfazer sem saber como os fornecedores
// formatam as planilhas — precos quase sempre trazem centavos
// ("1.234,56"), que caem no ramo correto. Ver README.
conferir('parseNumeroBR ponto sem virgula = decimal', App.parseNumeroBR('1.234'), 1.234);
// Auditoria de 11/11/2026: dois pontos sem virgula so' pode ser milhar
// (devolvia 1,234), e o sinal a' direita ou antes do R$ era lido errado.
conferir('parseNumeroBR dois pontos = milhar', App.parseNumeroBR('1.234.567'), 1234567);
conferir('parseNumeroBR negativo a direita', App.parseNumeroBR('1.234,56-'), -1234.56);
conferir('parseNumeroBR negativo antes do R$', App.parseNumeroBR('-R$ 5,00'), -5);
conferir('parseNumeroBR negativo comum nao muda', App.parseNumeroBR('-12,5'), -12.5);
conferir('parseNumeroBR so o sinal e nulo', App.parseNumeroBR('-'), null);
conferir('parseNumeroBR vazio', App.parseNumeroBR(''), null);
conferir('parseNumeroBR nulo', App.parseNumeroBR(null), null);
conferir('parseNumeroBR ja numero', App.parseNumeroBR(9.9), 9.9);
conferir('parseNumeroBR lixo', App.parseNumeroBR('abc'), null);

// --- toNum: nunca devolve NaN ---
conferir('toNum texto invalido', App.toNum('abc'), 0);
conferir('toNum vazio', App.toNum(''), 0);
conferir('toNum decimal', App.toNum('12.5'), 12.5);

// --- datas: a aritmetica que decide atraso e vencimento ---
conferir('fmtData ISO', App.fmtData('2026-07-27'), '27/07/2026');
conferir('fmtData vazia', App.fmtData(''), '--');

// fmtDataFirestore: Timestamp (toDate), Date, string ISO e nulo — o
// nulo e' o serverTimestamp ainda pendente na leitura local, e virava
// 31/12/1969; a string ISO passava pelo fuso e perdia um dia.
conferir('fmtDataFirestore com Timestamp', App.fmtDataFirestore({ toDate: () => new Date(2026, 8, 14) }), '14/09/2026');
conferir('fmtDataFirestore com Date', App.fmtDataFirestore(new Date(2026, 0, 5)), '05/01/2026');
conferir('fmtDataFirestore com string ISO nao perde um dia', App.fmtDataFirestore('2026-09-14'), '14/09/2026');
conferir('fmtDataFirestore nulo = "-", nao 31/12/1969', App.fmtDataFirestore(null), '-');
conferir('fmtDataFirestore undefined = "-"', App.fmtDataFirestore(undefined), '-');
conferir('fmtDataFirestore com lixo = "-"', App.fmtDataFirestore('abc'), '-');

// iso: data local, sem passar por UTC (23h de Sao Paulo ainda e' hoje).
conferir('iso de Date local', App.iso(new Date(2026, 11, 31, 23, 30)), '2026-12-31');
conferir('iso preenche mes e dia com zero', App.iso(new Date(2026, 0, 2)), '2026-01-02');
// O fallback ESCAPADO: fmtData e' interpolado direto em innerHTML em
// ~10 pontos dos apps — valor fora do padrao nao pode voltar cru.
conferir('fmtData com lixo volta ESCAPADO (fecha o furo de XSS)',
  App.fmtData('<img src=x>'), '&lt;img src=x&gt;');

// --- dinheiro a brasileira (campos de valor grande) ---
// parseNumeroBR mantem "1.234" = 1,234 de proposito (precos unitarios
// de fornecedor); parseDinheiroBR le "1.234" como milhar — e' ele que
// os campos de DINHEIRO usam (o bug corrompia >= 1000 nas assistencias).
conferir('parseDinheiroBR 25.000 = vinte e cinco mil', App.parseDinheiroBR('25.000'), 25000);
conferir('parseDinheiroBR negativo com milhar', App.parseDinheiroBR('-25.000'), -25000);
conferir('parseDinheiroBR com R$', App.parseDinheiroBR('R$ 2.500.000'), 2500000);
conferir('parseDinheiroBR com centavos nao muda', App.parseDinheiroBR('1.234,56'), 1234.56);
conferir('parseDinheiroBR decimal simples nao muda', App.parseDinheiroBR('64.9'), 64.9);
conferir('parseDinheiroBR nulo', App.parseDinheiroBR(null), null);
// Auditoria externa de 11/11/2026: o sinal fora do lugar tirava o texto do
// padrao de milhar e "-R$ 25.000" era lido como -25.
conferir('parseDinheiroBR -R$ com milhar', App.parseDinheiroBR('-R$ 25.000'), -25000);
conferir('parseDinheiroBR R$ - com milhar', App.parseDinheiroBR('R$ -25.000'), -25000);
conferir('parseDinheiroBR sinal a direita com milhar', App.parseDinheiroBR('25.000-'), -25000);
conferir('parseDinheiroBR sinal a direita com centavos', App.parseDinheiroBR('1.234,56-'), -1234.56);
conferir('parseDinheiroBR milhoes negativos', App.parseDinheiroBR('-2.500.000'), -2500000);
conferir('parseDinheiroBR positivo com milhar nao muda', App.parseDinheiroBR('R$ 25.000'), 25000);
conferir('parseNumeroBR NaN e nulo', App.parseNumeroBR(NaN), null);
conferir('parseNumeroBR Infinity e nulo', App.parseNumeroBR(Infinity), null);
conferir('parseDinheiroBR NaN e nulo', App.parseDinheiroBR(NaN), null);
// Auditoria de 30/12/2026: texto depois do numero nao pode mudar a
// grandeza. A unidade e' ignorada; qualquer outra sobra e' null.
conferir('parseNumeroBR com unidade depois: le so o numero',
  ['150,00 reais', '89,90 m²', '12,5%', '10,00 un', '0,325kg', '120,50 m2', '1.234,56 CR', '1.234,56 D', '1.234,56.', 'R$ 45,90/m²', '3 m3', '7 cx.', '12,5 % a.m.'].map(App.parseNumeroBR),
  [150, 89.9, 12.5, 10, 0.325, 120.5, 1234.56, 1234.56, 1234.56, 45.9, 3, 7, 12.5]);
conferir('parseNumeroBR com unidade e sinal', [App.parseNumeroBR('-89,90 m²'), App.parseNumeroBR('-R$ 5,00 un'), App.parseNumeroBR('+12,5%')], [-89.9, -5, 12.5]);
conferir('parseNumeroBR: sobra que nao e unidade devolve null (nunca o comeco do texto)',
  ['5-3', '60x60', '10 a 12', '2026-12-30', '1.2.3', '1..2', '1,2,3', '12,34.5', '12.34,56', '0x10', 'Infinity', '1e5abc', '3 cx c/ 2,5', '5 m4', '5 m22'].map(App.parseNumeroBR),
  [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null]);
conferir('parseNumeroBR: espaco entre grupos de tres digitos e milhar; fora disso e null',
  ['1 234,56', '6 470 000', '1 234', '1\u00A0234,5', '1 234.56', '12 34', '1 234.567', '1 23 456'].map(App.parseNumeroBR),
  [1234.56, 6470000, 1234, 1234.5, 1234.56, null, null, null]);
conferir('parseNumeroBR: o que ja era lido continua igual',
  ['5,', '5.', ',5', '.5', '1,234.56', '1e-7', '1E3', '+5', '0', '007'].map(App.parseNumeroBR), [5, 5, 0.5, 0.5, 1234.56, 1e-7, 1000, 5, 0, 7]);
conferir('parseDinheiroBR com unidade: o milhar e julgado no numero',
  ['25.000 reais', '25.000,00 reais', 'R$ 1.500 un', '150,00 reais', '89,90 m²', '-25.000 reais', '1 234,56', '1.234,56 CR'].map(App.parseDinheiroBR),
  [25000, 25000, 1500, 150, 89.9, -25000, 1234.56, 1234.56]);
conferir('parseDinheiroBR: sobra que nao e unidade devolve null', ['5-3', '25.000 x 2', '1,2,3'].map(App.parseDinheiroBR), [null, null, null]);

// dataDeCelula: dia/mes com um digito valem; data que nao existe e' null.
conferir('dataDeCelula: dd/mm/aaaa, d/m/aaaa, ISO, Date e serial do Excel',
  [App.dataDeCelula('05/11/2026'), App.dataDeCelula('5/11/2026'), App.dataDeCelula('5/1/2026'), App.dataDeCelula(' 2026-11-05 '),
   App.dataDeCelula('2026-11-05T10:00:00'), App.dataDeCelula(new Date(2026, 10, 5)), App.dataDeCelula(46331)],
  ['2026-11-05', '2026-11-05', '2026-01-05', '2026-11-05', '2026-11-05', '2026-11-05', '2026-11-05']);
conferir('dataDeCelula: data impossivel e lixo -> null (29/02 so em ano bissexto)',
  [App.dataDeCelula('31/02/2026'), App.dataDeCelula('2026-02-31'), App.dataDeCelula('00/01/2026'), App.dataDeCelula('15/13/2026'),
   App.dataDeCelula('29/02/2026'), App.dataDeCelula('29/02/2028'), App.dataDeCelula('5/11/26'), App.dataDeCelula('abc'), App.dataDeCelula(''), App.dataDeCelula(null)],
  [null, null, null, null, null, '2028-02-29', null, null, null, null]);

// safeUrl: endereco sem esquema nao pode virar link para dentro do app.
conferir('safeUrl: o que tem cara de dominio ganha https://',
  [App.safeUrl('www.loja.com.br/x'), App.safeUrl('loja.com.br/produto?id=1'), App.safeUrl('loja.com.br'), App.safeUrl('WWW.Loja.Com'), App.safeUrl('sub.loja.xyz/p'), App.safeUrl('loja.com:8080/x')],
  ['https://www.loja.com.br/x', 'https://loja.com.br/produto?id=1', 'https://loja.com.br/', 'https://www.loja.com/', 'https://sub.loja.xyz/p', 'https://loja.com:8080/x']);
conferir('safeUrl: caminho relativo, //host, arquivo solto e texto qualquer -> vazio (nada resolvido contra a pagina)',
  [App.safeUrl('produto/123'), App.safeUrl('/produto/123'), App.safeUrl('#topo'), App.safeUrl('?a=1'), App.safeUrl('//loja.com/x'), App.safeUrl('arquivo.pdf'),
   App.safeUrl('nao informado'), App.safeUrl('java.script:alert(1)'), App.safeUrl('a.b@evil.com'), App.safeUrl('ftp://loja.com/x'), App.safeUrl('http://')],
  ['', '', '', '', '', '', '', '', '', '', '']);
conferir('safeUrl: http e https absolutos passam como estao', [App.safeUrl('http://loja.com/a b'), App.safeUrl(' HTTPS://Loja.com/P?q=1#x ')], ['http://loja.com/a%20b', 'https://loja.com/P?q=1#x']);
conferir('somarDias vira o mes', App.somarDias('2026-01-31', 1), '2026-02-01');
conferir('somarDias ano bissexto', App.somarDias('2028-02-28', 1), '2028-02-29');
conferir('somarDias nao bissexto', App.somarDias('2026-02-28', 1), '2026-03-01');
conferir('somarDias negativo (janela da segunda)', App.somarDias('2026-07-27', -2), '2026-07-25');
conferir('somarDias vira o ano', App.somarDias('2026-12-31', 1), '2027-01-01');
conferir('diasEntre', App.diasEntre('2026-01-01', '2026-03-01'), 59);
conferir('diasEntre mesmo dia', App.diasEntre('2026-05-05', '2026-05-05'), 0);

// somarMeses: a rolagem mensal de vencimento (recorrencia dos
// pagamentos internos e compras do Simulador). Encolhe mes curto em
// vez de transbordar, e o diaFixo faz o 31 VOLTAR a ser 31 depois de
// fevereiro — sem ele o encolhimento seria permanente.
conferir('somarMeses simples', App.somarMeses('2026-08-10', 1), '2026-09-10');
conferir('somarMeses dia 31 encolhe para mes de 30', App.somarMeses('2026-08-31', 1), '2026-09-30');
conferir('somarMeses fevereiro encolhe para 28', App.somarMeses('2026-01-31', 1), '2026-02-28');
conferir('somarMeses fevereiro bissexto vai a 29', App.somarMeses('2028-01-31', 1), '2028-02-29');
conferir('somarMeses NAO transborda (31/01 + 1 nunca e 03/03)',
         App.somarMeses('2026-01-31', 1) < '2026-03-01', true);
conferir('somarMeses vira o ano', App.somarMeses('2026-12-15', 1), '2027-01-15');
conferir('somarMeses varios meses de uma vez', App.somarMeses('2026-01-15', 13), '2027-02-15');
conferir('somarMeses diaFixo devolve o 31 depois do mes curto',
         App.somarMeses('2026-09-30', 1, { diaFixo: 31 }), '2026-10-31');
conferir('somarMeses ultimoDia cai no fim do mes de destino',
         App.somarMeses('2026-01-31', 1, { ultimoDia: true }), '2026-02-28');
conferir('somarMeses ultimoDia em mes de 31', App.somarMeses('2026-02-28', 1, { ultimoDia: true }), '2026-03-31');

// Datas em texto aaaa-mm-dd sao comparaveis alfabeticamente — o app
// depende disso em todos os filtros de vencimento.
conferir('ordem alfabetica = ordem cronologica', ['2026-10-01', '2026-02-01', '2026-01-15'].sort(),
         ['2026-01-15', '2026-02-01', '2026-10-01']);

// --- busca sem acento ---
conferir('normalizarTexto tira acento', App.normalizarTexto('Porcelanato AÇÃO Ônix'), 'porcelanato acao onix');
conferir('normalizarTexto nulo', App.normalizarTexto(null), '');

// --- busca com varios termos (etiquetas) ---
conferir('termosDaBusca: etiquetas + texto em digitacao, normalizados',
  App.termosDaBusca({ _chips: ['132500', ' Cerâmica '], value: ' 185066 ' }), ['132500', 'ceramica', '185066']);
conferir('termosDaBusca: campo sem etiqueta vale o texto', App.termosDaBusca({ value: 'Vetrus' }), ['vetrus']);
conferir('termosDaBusca: tudo vazio = lista vazia', App.termosDaBusca({ _chips: [], value: '  ' }), []);
conferir('termosDaBusca: sem campo = lista vazia', App.termosDaBusca(null), []);
conferir('normalizarTexto acha com acento no termo',
         App.normalizarTexto('CERÂMICA').includes(App.normalizarTexto('ceramica')), true);

// --- usuario simples <-> e-mail que o Firebase exige ---
conferir('usuario simples ganha dominio', App.usuarioParaEmail('Administrativo'),
         'administrativo@' + App.DOMINIO_LOGIN);
conferir('usuario com espacos', App.usuarioParaEmail('  Compras  '),
         'compras@' + App.DOMINIO_LOGIN);
conferir('maiusculas viram minusculas', App.usuarioParaEmail('COMPRAS'),
         'compras@' + App.DOMINIO_LOGIN);
conferir('espaco no meio some', App.usuarioParaEmail('conta bil'),
         'contabil@' + App.DOMINIO_LOGIN);
conferir('e-mail completo passa direto', App.usuarioParaEmail('chefe@empresa.com.br'),
         'chefe@empresa.com.br');
conferir('vazio continua vazio', App.usuarioParaEmail('   '), '');
conferir('volta para exibicao', App.emailParaUsuario('administrativo@' + App.DOMINIO_LOGIN),
         'administrativo');
conferir('e-mail de fora e exibido inteiro', App.emailParaUsuario('chefe@empresa.com.br'),
         'chefe@empresa.com.br');
// Ida e volta tem que fechar, senao a barra de conta mostraria uma coisa
// e o login esperaria outra.
conferir('ida e volta', App.emailParaUsuario(App.usuarioParaEmail('Compras')), 'compras');

// --- deteccao de permissao negada (dispara o login) ---
conferir('permissao negada por code', App.ehPermissaoNegada({ code: 'permission-denied' }), true);
conferir('permissao negada por mensagem',
         App.ehPermissaoNegada({ message: 'Missing or insufficient permissions.' }), true);
conferir('erro de rede nao e permissao', App.ehPermissaoNegada({ code: 'unavailable' }), false);
conferir('nulo nao e permissao', App.ehPermissaoNegada(null), false);

// --- casaFornecedor: busca sem acento dos dois lados ---
// As buscas de Produtos salvos ja' ignoravam acento; as telas de notas
// nao. Agora todas passam por normalizarTexto, inclusive esta.
conferir('casaFornecedor acha "CERÂMICA" digitando "ceramica"',
         App.casaFornecedor('CERÂMICA BRASILEIRA', 'CERÂMICA BRASILEIRA LTDA', 'ceramica'), true);
conferir('casaFornecedor aceita acento no termo digitado',
         App.casaFornecedor('Ceramica Brasileira', 'CERAMICA LTDA', 'cerâmica'), true);
conferir('casaFornecedor continua achando pelo rotulo da tela',
         App.casaFornecedor('Vetrus (Stela)', 'VETRUS S/A', 'stela'), true);
conferir('casaFornecedor nao casa a toa',
         App.casaFornecedor('Vetrus (Stela)', 'VETRUS S/A', 'pamesa'), false);

// --- notaAImportar: a regra da aba "A importar", usada pelas DUAS ---
// paginas (Controle de Notas e o filtro "so' as nao recebidas" da NF-e
// Emitidas). Se uma tela mostrar uma nota que a outra nao mostra, e'
// aqui que se conserta.
const pendente = { emitida: true, noSistema: false, status: 'ativa', dataEmissao: '2026-08-10' };
conferir('notaAImportar: emitida, ativa e sem entrada no ERP -> a importar',
         App.notaAImportar(pendente), true);
conferir('notaAImportar: ja deu entrada (noSistema) -> nao',
         App.notaAImportar(Object.assign({}, pendente, { noSistema: true })), false);
conferir('notaAImportar: cancelada -> nao',
         App.notaAImportar(Object.assign({}, pendente, { status: 'cancelada' })), false);
conferir('notaAImportar: sem o campo emitida (doc da funcao 2 do Apps Script) -> nao',
         App.notaAImportar({ noSistema: false, dataEmissao: '2026-08-10' }), false);
conferir('notaAImportar: sem status vale como ativa',
         App.notaAImportar({ emitida: true, noSistema: false, dataEmissao: '2026-08-10' }), true);
conferir('notaAImportar: antes do corte -> nao',
         App.notaAImportar(pendente, '2026-09-01'), false);
conferir('notaAImportar: nota ausente (null) -> nao, nunca chute',
         App.notaAImportar(null), false);

// --- confirmar / pedirData: o que a Promise devolve -----------
//
// Estes testes existem por causa de um bug real: alguem acrescentou uma
// opcao `inputDate` ao confirmar() para reaproveita-lo como seletor de
// data. So' que confirmar() termina em `.then(v => v === true)`, entao a
// data escolhida virava `false` e o "Prorrogar vencimento" nao fazia
// NADA — sem erro no console, sem aviso. Nao basta o modal abrir: o
// teste tem que apertar o botao e olhar o valor que volta.
const { achar, acharTodos } = require('./dom-falso.js');

function modalAberto() {
  return achar(window.document.body, el => el.className === 'modal-caixa');
}
function botaoDoModal(texto) {
  return acharTodos(modalAberto(), el => el.tagName === 'BUTTON')
    .find(b => b.textContent === texto);
}
function campoDataDoModal() {
  return achar(modalAberto(), el => el.type === 'date');
}

const pendentes = [];
function assincrono(nome, executar) { pendentes.push({ nome, executar }); }

assincrono('confirmar devolve true no Confirmar', () => {
  const p = App.confirmar({ titulo: 'x', mensagem: 'y' });
  botaoDoModal('Confirmar').disparar('click');
  return p.then(v => conferir('confirmar devolve true no Confirmar', v, true));
});

assincrono('confirmar devolve false no Cancelar', () => {
  const p = App.confirmar({ titulo: 'x', mensagem: 'y' });
  botaoDoModal('Cancelar').disparar('click');
  return p.then(v => conferir('confirmar devolve false no Cancelar', v, false));
});

assincrono('pedirData devolve a data escolhida', () => {
  const p = App.pedirData({ titulo: 'Prorrogar', mensagem: 'Nova data:', confirmar: 'Prorrogar' });
  campoDataDoModal().value = '2026-09-15';
  botaoDoModal('Prorrogar').disparar('click');
  return p.then(v => conferir('pedirData devolve a data escolhida', v, '2026-09-15'));
});

assincrono('pedirData devolve null no Cancelar', () => {
  const p = App.pedirData({ titulo: 'Prorrogar', mensagem: 'Nova data:' });
  botaoDoModal('Cancelar').disparar('click');
  return p.then(v => conferir('pedirData devolve null no Cancelar', v, null));
});

// Sem data escolhida o modal NAO fecha: fechar aqui gravaria '' no
// vencimento de todo mundo que estivesse selecionado.
assincrono('pedirData nao fecha com o campo vazio', () => {
  let resolveu = false;
  const p = App.pedirData({ titulo: 'Prorrogar', mensagem: 'Nova data:' });
  p.then(() => { resolveu = true; });
  const caixa = modalAberto();
  botaoDoModal('Confirmar').disparar('click');
  return Promise.resolve().then(() => {
    conferir('pedirData nao fecha com o campo vazio', resolveu, false);
    conferir('e avisa o que falta',
      achar(caixa, el => el.className === 'modal-erro').textContent, 'Escolha uma data.');
    botaoDoModal('Cancelar').disparar('click');
    return p;
  });
});

// pedirTexto: cancelar devolve null; confirmar devolve o texto — e
// confirmar VAZIO devolve '' (limpar a observacao e' resposta valida,
// diferente de cancelar). Quem chama testa `!== null`.
function campoTextoDoModal() {
  return achar(modalAberto(), el => el.type === 'text');
}

assincrono('pedirTexto devolve o texto digitado', () => {
  const p = App.pedirTexto({ titulo: 'Observação', mensagem: 'x', confirmar: 'Salvar' });
  campoTextoDoModal().value = '  acordo com o fornecedor  ';
  botaoDoModal('Salvar').disparar('click');
  return p.then(v => conferir('pedirTexto devolve o texto digitado (sem espacos das pontas)',
    v, 'acordo com o fornecedor'));
});

assincrono('pedirTexto devolve null no Cancelar', () => {
  const p = App.pedirTexto({ titulo: 'Observação', mensagem: 'x' });
  campoTextoDoModal().value = 'digitei mas desisti';
  botaoDoModal('Cancelar').disparar('click');
  return p.then(v => conferir('pedirTexto devolve null no Cancelar', v, null));
});

assincrono('pedirTexto confirmado em branco devolve "" (limpar), nao null', () => {
  const p = App.pedirTexto({ titulo: 'Observação', mensagem: 'x' });
  botaoDoModal('Confirmar').disparar('click');
  return p.then(v => conferir('pedirTexto confirmado em branco devolve "" (limpar), nao null', v, ''));
});

// --- leitura economica: cache do navegador + so' o que mudou ---
//
// Firestore de mentira: uma lista "servidor" e uma lista "cache". Toda
// leitura do servidor ALIMENTA o cache (como o SDK faz) e fica
// registrada em `log`, que e' o que os testes conferem: quantos
// documentos cada caminho pagou.
function firestoreFalso(servidor, cache, log, opcoes) {
  const offline = !!(opcoes && opcoes.offline);
  const doc = (x) => ({ id: x.id, data: () => x.dados, get: (c) => x.dados[c] });
  const valor = (v) => (v && v.toMillis ? v.toMillis() : v);
  function consulta(filtros) {
    return {
      where(campo, op, v) { return consulta(filtros.concat([[campo, op, v]])); },
      get(opts) {
        const deCache = !!(opts && opts.source === 'cache') || offline;
        if (deCache && cache === null) return Promise.reject(new Error('sem cache'));
        const lista = (deCache ? cache : servidor).filter(x => filtros.every(([c, op, v]) => {
          const a = valor(x.dados[c]), b = valor(v);
          if (a == null) return false;
          return op === '>' ? a > b : op === '>=' ? a >= b : op === '<' ? a < b : op === '<=' ? a <= b : a === b;
        }));
        log.push((deCache ? 'cache' : 'servidor') + ':' + lista.length);
        if (!deCache && cache) lista.forEach(x => {
          const i = cache.findIndex(y => y.id === x.id);
          if (i === -1) cache.push(x); else cache[i] = x;
        });
        return Promise.resolve({ size: lista.length, metadata: { fromCache: deCache }, forEach: (fn) => lista.map(doc).forEach(fn) });
      }
    };
  }
  return consulta([]);
}
const carimbo = (ms) => ({ toMillis: () => ms });
const HORA = 3600000;
function armazenamentoFalso() {
  const m = {};
  return { m, getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; }, removeItem: k => { delete m[k]; } };
}
const ids = (r) => r.docs.map(d => d.id).sort().join(',');

assincrono('lerComDelta: completa na primeira vez, delta depois, e completa de novo na duvida', async () => {
  const servidor = [
    { id: 'a', dados: { v: 1, atualizadoEm: carimbo(10 * HORA) } },
    { id: 'b', dados: { v: 1, atualizadoEm: carimbo(20 * HORA) } },
    { id: 'c', dados: { v: 1 } } // ficha antiga, sem carimbo
  ];
  const cache = [], log = [], arm = armazenamentoFalso();
  const ler = (extra) => App.lerComDelta(Object.assign({
    consulta: firestoreFalso(servidor, cache, log), campo: 'atualizadoEm', chave: 'k', hoje: '2026-10-05',
    versao: 0, armazenamento: arm, deMillis: carimbo
  }, extra));

  const r1 = await ler();
  conferir('delta: primeira leitura e completa e paga tudo', [r1.modo, r1.lidasNoServidor, ids(r1)], ['completa', 3, 'a,b,c']);

  log.length = 0;
  const r2 = await ler();
  conferir('delta: segunda leitura vem do cache e paga so o que esta na folga do ultimo carimbo',
    [r2.modo, r2.lidasNoServidor, ids(r2), log], ['delta', 1, 'a,b,c', ['cache:3', 'servidor:1']]);

  // Outra maquina alterou "a" e criou "d".
  servidor[0] = { id: 'a', dados: { v: 2, atualizadoEm: carimbo(30 * HORA) } };
  servidor.push({ id: 'd', dados: { v: 1, atualizadoEm: carimbo(31 * HORA) } });
  const r3 = await ler();
  // 3 leituras: as duas novidades + "b", que estava dentro da folga do ultimo carimbo.
  conferir('delta: traz a ficha alterada e a nova, com o valor NOVO',
    [r3.modo, r3.lidasNoServidor, ids(r3), r3.docs.find(d => d.id === 'a').data().v], ['delta', 3, 'a,b,c,d', 2]);
  conferir('delta: o controle avanca para o ultimo carimbo visto', [JSON.parse(arm.m.k).ultima, JSON.parse(arm.m.k).qtd], [31 * HORA, 4]);

  const r4 = await ler({ hoje: '2026-10-06' });
  conferir('delta: primeira leitura de outro dia e completa', [r4.modo, r4.motivo], ['completa', 'renovação diária']);
  const r5 = await ler({ hoje: '2026-10-06', versao: 1 });
  conferir('delta: contador de exclusao diferente = completa', [r5.modo, r5.motivo], ['completa', 'houve exclusão em outra máquina']);

  // O navegador limpou parte do cache: menos documentos do que o controle diz.
  cache.splice(0, 2);
  const r6 = await ler({ hoje: '2026-10-06', versao: 1 });
  conferir('delta: cache menor que o esperado = completa (nunca lista pela metade)', [r6.modo, r6.motivo, ids(r6)], ['completa', 'cache do navegador incompleto', 'a,b,c,d']);

  // Exclusao feita AQUI: some do cache local, e o controle e ajustado
  // para a propria maquina nao pagar uma leitura inteira por isso.
  servidor.splice(servidor.findIndex(x => x.id === 'd'), 1);
  cache.splice(cache.findIndex(x => x.id === 'd'), 1);
  App.ajustarLeitura('k', (m) => { m.qtd -= 1; m.versao += 1; }, arm);
  const r7 = await ler({ hoje: '2026-10-06', versao: 2 });
  conferir('delta: depois de excluir aqui e ajustar o controle, continua em delta', [r7.modo, ids(r7)], ['delta', 'a,b,c']);

  App.esquecerLeitura('k', arm);
  const r8 = await ler({ hoje: '2026-10-06', versao: 2 });
  conferir('delta: controle apagado = completa', r8.modo, 'completa');
});

assincrono('lerComDelta: sem rede, a "completa" vem do cache e NAO vale como controle', async () => {
  const servidor = [{ id: 'a', dados: { atualizadoEm: carimbo(HORA) } }, { id: 'b', dados: { atualizadoEm: carimbo(2 * HORA) } }];
  const cache = [{ id: 'a', dados: { atualizadoEm: carimbo(HORA) } }], log = [], arm = armazenamentoFalso();
  const o = { campo: 'atualizadoEm', chave: 'k', hoje: '2026-10-05', armazenamento: arm, deMillis: carimbo };
  const off = await App.lerComDelta(Object.assign({ consulta: firestoreFalso(servidor, cache, log, { offline: true }) }, o));
  conferir('offline: devolve o que tem no cache, sem guardar controle', [off.modo, ids(off), arm.m.k], ['completa', 'a', undefined]);
  const on = await App.lerComDelta(Object.assign({ consulta: firestoreFalso(servidor, cache, log) }, o));
  conferir('de volta com rede: leitura completa de verdade, com os dois', [on.modo, ids(on)], ['completa', 'a,b']);
});

assincrono('lerFaixaComCache: documento que mudou de data para tras nao fica na tela com a data velha', async () => {
  const servidor = [
    { id: 'a', dados: { vencimento: '2026-03-01' } },
    { id: 'b', dados: { vencimento: '2026-09-20' } }
  ];
  const cache = [], log = [], arm = armazenamentoFalso();
  const o = { campo: 'vencimento', ini: '2026-01-01', corte: '2026-08-06', chave: 'kf', hoje: '2026-10-05', armazenamento: arm };
  await App.lerFaixaComCache(Object.assign({ col: firestoreFalso(servidor, cache, log) }, o));
  // Em outra maquina: b corrigida para 2026-02-10 (faixa antiga) e c nova.
  servidor[1] = { id: 'b', dados: { vencimento: '2026-02-10' } };
  servidor.push({ id: 'c', dados: { vencimento: '2026-09-25' } });
  const r = await App.lerFaixaComCache(Object.assign({ col: firestoreFalso(servidor, cache, log), hoje: '2026-10-06' }, o));
  conferir('b nao aparece com a data velha; c chega do servidor', [r.modo, ids(r)], ['parcial', 'a,c']);
  const semRede = await App.lerFaixaComCache(Object.assign({ col: firestoreFalso(servidor, cache, log, { offline: true }), hoje: '2026-10-06' }, o));
  conferir('sem rede: le o que tem, sem fingir que foi ao servidor', [semRede.modo, semRede.motivo], ['completa', 'sem conexão com o servidor']);
});

assincrono('lerComDelta: navegador sem cache cai na leitura completa', async () => {
  const servidor = [{ id: 'a', dados: { atualizadoEm: carimbo(HORA) } }];
  const arm = armazenamentoFalso(), log = [];
  const o = { campo: 'atualizadoEm', chave: 'k', hoje: '2026-10-05', armazenamento: arm, deMillis: carimbo };
  await App.lerComDelta(Object.assign({ consulta: firestoreFalso(servidor, [], log) }, o));
  const r = await App.lerComDelta(Object.assign({ consulta: firestoreFalso(servidor, null, log) }, o));
  conferir('delta: erro ao ler o cache = completa', [r.modo, r.motivo, ids(r)], ['completa', 'cache do navegador indisponível', 'a']);
  const semLS = await App.lerComDelta(Object.assign({ consulta: firestoreFalso(servidor, [], log) }, o, { armazenamento: null }));
  conferir('delta: sem localStorage, sempre completa', semLS.modo, 'completa');
});

assincrono('lerComDelta: consulta com filtro proprio usa a colecao pura no delta e filtra o que chega', async () => {
  const servidor = [
    { id: 'p1', dados: { codigo: '10', data: carimbo(10 * HORA) } },
    { id: 's1', dados: { data: carimbo(11 * HORA) } } // pesquisa sem codigo: fora da consulta
  ];
  const cache = [], log = [], arm = armazenamentoFalso();
  const col = firestoreFalso(servidor, cache, log);
  const o = { consulta: col.where('codigo', '>=', ''), delta: col, aceita: d => !!d.data().codigo,
    campo: 'data', chave: 'c', hoje: '2026-10-05', armazenamento: arm, deMillis: carimbo };
  const r1 = await App.lerComDelta(o);
  conferir('delta com filtro: a completa respeita a consulta', ids(r1), 'p1');
  servidor.push({ id: 'p2', dados: { codigo: '11', data: carimbo(12 * HORA) } }, { id: 's2', dados: { data: carimbo(13 * HORA) } });
  const r2 = await App.lerComDelta(o);
  conferir('delta com filtro: o que chega sem codigo e descartado, mas o carimbo avanca',
    [r2.modo, ids(r2), JSON.parse(arm.m.c).ultima], ['delta', 'p1,p2', 13 * HORA]);
});

assincrono('lerFaixaComCache: passado do cache, recente do servidor, completa a cada 7 dias', async () => {
  const servidor = [
    { id: 'jan', dados: { vencimento: '2026-01-10', valor: 1 } },
    { id: 'jun', dados: { vencimento: '2026-06-10', valor: 1 } },
    { id: 'set', dados: { vencimento: '2026-09-20', valor: 1 } },
    { id: 'out', dados: { vencimento: '2026-10-02', valor: 1 } },
    { id: 'antes', dados: { vencimento: '2025-12-31', valor: 1 } } // fora da faixa
  ];
  const cache = [], log = [], arm = armazenamentoFalso();
  const ler = (extra) => App.lerFaixaComCache(Object.assign({
    col: firestoreFalso(servidor, cache, log), campo: 'vencimento', ini: '2026-01-01', corte: '2026-08-06',
    chave: 'f', hoje: '2026-10-05', armazenamento: arm
  }, extra));

  const r1 = await ler();
  conferir('faixa: primeira leitura e completa', [r1.modo, r1.lidasNoServidor, ids(r1)], ['completa', 4, 'jan,jun,out,set']);

  log.length = 0;
  const r2 = await ler({ hoje: '2026-10-06' });
  conferir('faixa: no dia seguinte, so os recentes pagam leitura; servidor ANTES do cache',
    [r2.modo, r2.lidasNoServidor, ids(r2), log], ['parcial', 2, 'jan,jun,out,set', ['servidor:2', 'cache:4']]);

  // "jun" foi prorrogado para outubro em outra maquina: chega pelo
  // servidor e NAO pode aparecer duas vezes nem com a data velha.
  servidor[1] = { id: 'jun', dados: { vencimento: '2026-10-20', valor: 1 } };
  const r3 = await ler({ hoje: '2026-10-06' });
  conferir('faixa: documento que mudou de data entra uma vez so, com a data nova',
    [ids(r3), r3.docs.find(d => d.id === 'jun').data().vencimento, r3.lidasNoServidor], ['jan,jun,out,set', '2026-10-20', 3]);

  const r4 = await ler({ hoje: '2026-10-12' });
  conferir('faixa: depois de 7 dias, completa', [r4.modo, r4.motivo], ['completa', 'renovação a cada 7 dias']);
  const r5 = await ler({ hoje: '2026-10-13', forcar: true });
  conferir('faixa: recarga pedida = completa', [r5.modo, r5.motivo], ['completa', 'recarga pedida']);
  const r6 = await ler({ hoje: '2026-10-13', ini: '2025-01-01' });
  conferir('faixa: periodo diferente do guardado = completa', [r6.modo, ids(r6)], ['completa', 'antes,jan,jun,out,set']);

  cache.splice(cache.findIndex(x => x.id === 'jan'), 1);
  const r7 = await ler({ hoje: '2026-10-14', ini: '2025-01-01' });
  conferir('faixa: cache menor que o esperado = completa', [r7.modo, r7.motivo, ids(r7)], ['completa', 'cache do navegador incompleto', 'antes,jan,jun,out,set']);

  const semCache = await App.lerFaixaComCache({ col: firestoreFalso(servidor, null, log), campo: 'vencimento', ini: '2025-01-01',
    corte: '2026-08-06', chave: 'f', hoje: '2026-10-14', armazenamento: arm });
  conferir('faixa: erro ao ler o cache = completa', [semCache.modo, semCache.motivo], ['completa', 'cache do navegador indisponível']);
});

assincrono('lerFaixaComCache: faixa com fim; ano passado inteiro nao paga leitura nenhuma', async () => {
  const servidor = [
    { id: 'a', dados: { vencimento: '2025-03-10' } }, { id: 'b', dados: { vencimento: '2025-11-10' } },
    { id: 'c', dados: { vencimento: '2026-07-10' } } // depois do fim
  ];
  const cache = [], log = [], arm = armazenamentoFalso();
  const o = { col: firestoreFalso(servidor, cache, log), campo: 'vencimento', ini: '2025-01-01', fim: '2026-06-30',
    corte: '2026-08-06', chave: 'p', hoje: '2026-10-05', armazenamento: arm };
  const r1 = await App.lerFaixaComCache(o);
  conferir('faixa com fim: a completa respeita o fim', ids(r1), 'a,b');
  log.length = 0;
  const r2 = await App.lerFaixaComCache(Object.assign({}, o, { hoje: '2026-10-06' }));
  conferir('faixa com fim antes do corte: tudo do cache, zero leitura no servidor',
    [r2.modo, r2.lidasNoServidor, ids(r2), log], ['parcial', 0, 'a,b', ['cache:2']]);
});

// --- carimbo de alteracao: escuta ao vivo so' do que mudou ---
//
// Firestore de mentira com escuta: `mudar`/`apagar` mexem no servidor e
// avisam quem esta' escutando. O log conta o que cada escuta recebeu do
// servidor (e' o que se paga) e o que foi lido do cache.
function firestoreVivo(servidor, cache, log) {
  const ouvintes = [];
  const valor = (v) => (v && v.toMillis ? v.toMillis() : v);
  const casa = (dados, filtros) => filtros.every(([c, op, v]) => {
    const a = valor(dados[c]), b = valor(v);
    if (op === '==') return a !== undefined && a === b;
    if (a == null) return false;
    return op === '>' ? a > b : op === '>=' ? a >= b : false;
  });
  const doc = (x) => ({ id: x.id, data: () => Object.assign({}, x.dados), get: (c) => x.dados[c] });
  function entregar(o) {
    if (!o.ativo) return;
    const agora = servidor.filter(x => casa(x.dados, o.filtros));
    const ids = new Set(agora.map(x => x.id));
    const mud = [];
    agora.forEach(x => {
      const antes = o.vistos.get(x.id);
      if (antes !== x.dados) mud.push({ type: antes ? 'modified' : 'added', doc: doc(x) });
      o.vistos.set(x.id, x.dados);
    });
    Array.from(o.vistos.keys()).forEach(id => {
      if (!ids.has(id)) { mud.push({ type: 'removed', doc: { id, data: () => ({}), get: () => undefined } }); o.vistos.delete(id); }
    });
    const pagos = mud.filter(m => m.type !== 'removed').length;
    if (pagos) log.push('servidor:' + pagos);
    if (cache) agora.forEach(x => {
      const i = cache.findIndex(y => y.id === x.id);
      if (i === -1) cache.push(x); else cache[i] = x;
    });
    o.ok({ metadata: { fromCache: false }, docChanges: () => mud, forEach: (fn) => agora.map(doc).forEach(fn) });
  }
  function consulta(filtros) {
    return {
      where(c, op, v) { return consulta(filtros.concat([[c, op, v]])); },
      get() {
        if (cache === null) return Promise.reject(new Error('sem cache'));
        const l = cache.filter(x => casa(x.dados, filtros));
        log.push('cache:' + l.length);
        return Promise.resolve({ size: l.length, forEach: (fn) => l.map(doc).forEach(fn) });
      },
      onSnapshot(opcoes, ok) {
        const o = { filtros, ok, vistos: new Map(), ativo: true };
        ouvintes.push(o);
        Promise.resolve().then(() => entregar(o));
        return () => { o.ativo = false; };
      },
      doc(id) {
        return { get() {
          if (cache === null) return Promise.reject(new Error('sem cache'));
          const x = cache.find(y => y.id === id);
          log.push('cache-doc:' + id);
          return Promise.resolve({ id, exists: !!x, data: () => (x ? Object.assign({}, x.dados) : undefined) });
        } };
      }
    };
  }
  const avisar = () => ouvintes.forEach(entregar);
  return {
    col: consulta([]),
    mudar(id, dados) {
      const i = servidor.findIndex(x => x.id === id);
      if (i === -1) servidor.push({ id, dados }); else servidor[i] = { id, dados };
      avisar();
    },
    apagar(id) {
      servidor.splice(servidor.findIndex(x => x.id === id), 1);
      if (cache) { const i = cache.findIndex(x => x.id === id); if (i !== -1) cache.splice(i, 1); }
      avisar();
    },
    // Escrita local com serverTimestamp: o cache ganha a versao nova (carimbo
    // ainda sem hora) e, como o SDK, a consulta por carimbo emite "removed".
    pendente(id, dados) {
      const i = cache.findIndex(x => x.id === id);
      if (i === -1) cache.push({ id, dados }); else cache[i] = { id, dados };
      ouvintes.forEach(o => {
        if (!o.ativo || !o.vistos.has(id)) return;
        o.vistos.delete(id);
        o.ok({ metadata: { fromCache: false }, docChanges: () => [{ type: 'removed', doc: { id, data: () => ({}), get: () => undefined } }], forEach() {} });
      });
    },
    ativos: () => ouvintes.filter(o => o.ativo).length
  };
}
const respiro = () => new Promise(r => setImmediate(r));

assincrono('escutarComDelta: completa na primeira vez, depois so o que mudou — e ao vivo', async () => {
  // Janela: emissao >= 2026-01-01, mais as canceladas de qualquer epoca.
  const servidor = [
    { id: 'n1', dados: { dataEmissao: '2026-03-01', alteradoEm: carimbo(10 * HORA) } },
    { id: 'n0', dados: { dataEmissao: '2026-02-01' } },                                   // nunca carimbadas
    { id: 'n2', dados: { dataEmissao: '2026-05-01' } },
    { id: 'velha', dados: { dataEmissao: '2024-01-01', status: 'cancelada', alteradoEm: carimbo(20 * HORA) } },
    { id: 'fora', dados: { dataEmissao: '2024-02-02' } }
  ];
  const cache = [], log = [], arm = armazenamentoFalso();
  const fs1 = firestoreVivo(servidor, cache, log);
  const telas = [];
  const abrir = (fb, extra) => {
    const tela = { mapa: {}, eventos: [] };
    telas.push(tela);
    tela.escuta = App.escutarComDelta(Object.assign({
      consultas: [fb.col.where('dataEmissao', '>=', '2026-01-01'), fb.col.where('status', '==', 'cancelada')],
      delta: fb.col, campo: 'alteradoEm', chave: 'kn', hoje: '2026-10-06', versao: 0,
      armazenamento: arm, deMillis: carimbo,
      aceita: (n) => (n.dataEmissao || '') >= '2026-01-01' || n.status === 'cancelada',
      aoReceber: (mud, info) => {
        mud.forEach(m => { if (m.dados === null) delete tela.mapa[m.id]; else tela.mapa[m.id] = m.dados; });
        tela.eventos.push(info.modo + ':' + mud.map(m => m.id + (m.dados === null ? '-' : '')).sort().join(','));
      }
    }, extra));
    return tela;
  };
  const chaves = (t) => Object.keys(t.mapa).sort().join(',');

  const t1 = abrir(fs1);
  await respiro();
  conferir('carimbo: primeira vez e completa, a tela recebe a uniao de uma vez so',
    [t1.escuta.modo(), t1.eventos, chaves(t1)], ['completa', ['completa:n0,n1,n2,velha'], 'n0,n1,n2,velha']);
  conferir('carimbo: a completa paga as duas consultas inteiras', log, ['servidor:3', 'servidor:1']);
  conferir('carimbo: o controle guarda o dia, o total e o ultimo carimbo',
    JSON.parse(arm.m.kn), { dia: '2026-10-06', versao: 0, ultima: 20 * HORA, qtd: 4 });

  // Completa: nota cancelada que tambem esta' na janela sai de UMA consulta e fica na tela.
  fs1.mudar('n1', { dataEmissao: '2026-03-01', status: 'cancelada', alteradoEm: carimbo(21 * HORA) });
  fs1.mudar('n1', { dataEmissao: '2026-03-01', status: 'ativa', alteradoEm: carimbo(22 * HORA) });
  await respiro();
  conferir('carimbo: sair de uma consulta e continuar em outra nao tira da tela',
    [chaves(t1), t1.mapa.n1.status], ['n0,n1,n2,velha', 'ativa']);
  t1.escuta.parar();
  conferir('carimbo: parar cancela todas as escutas', fs1.ativos(), 0);

  // Segunda abertura no mesmo dia: base do cache, servidor so' com o carimbo novo.
  log.length = 0;
  const fs2 = firestoreVivo(servidor, cache, log);
  const t2 = abrir(fs2);
  await respiro();
  conferir('carimbo: segunda abertura le a base do cache e paga so o ultimo carimbo',
    [t2.escuta.modo(), log, chaves(t2)], ['delta', ['cache:3', 'cache:1', 'servidor:1'], 'n0,n1,n2,velha']);
  conferir('carimbo: uma escuta so no modo delta', fs2.ativos(), 1);

  // Ao vivo: nota nova do Apps Script, entrada no ERP, e nota que sai da uniao.
  log.length = 0;
  fs2.mudar('n3', { dataEmissao: '2026-10-06', emitida: true, alteradoEm: carimbo(30 * HORA) });
  await respiro();
  fs2.mudar('n2', { dataEmissao: '2026-05-01', noSistema: true, alteradoEm: carimbo(31 * HORA) });
  await respiro();
  fs2.mudar('velha', { dataEmissao: '2024-01-01', status: 'ativa', alteradoEm: carimbo(32 * HORA) });
  await respiro();
  conferir('carimbo: o que muda chega ao vivo, um documento por vez',
    [t2.eventos.slice(1), log, chaves(t2), t2.mapa.n2.noSistema],
    [['delta:n3', 'delta:n2', 'delta:velha-'], ['servidor:1', 'servidor:1', 'servidor:1'], 'n0,n1,n2,n3', true]);
  conferir('carimbo: o controle avanca com o que chegou', JSON.parse(arm.m.kn).ultima, 32 * HORA);

  // O limite conhecido: gravacao SEM carimbo nao chega no modo delta...
  fs2.mudar('n0', { dataEmissao: '2026-02-01', noSistema: true });
  fs2.mudar('fora', { dataEmissao: '2024-02-02', alteradoEm: carimbo(33 * HORA) }); // carimbada, mas fora da janela
  await respiro();
  conferir('carimbo: gravacao sem carimbo nao aparece no delta; a de fora da janela e ignorada',
    [t2.mapa.n0.noSistema, chaves(t2)], [undefined, 'n0,n1,n2,n3']);
  // ...apagar com a escuta aberta sai na hora (o documento tinha carimbo recente).
  fs2.apagar('n3');
  await respiro();
  conferir('carimbo: documento apagado sai da tela', chaves(t2), 'n0,n1,n2');
  // A propria tela regrava n1 (carimbo pendente): sai da consulta, mas
  // NAO da tela — e ja' aparece com o que foi gravado.
  fs2.pendente('n1', { dataEmissao: '2026-03-01', noSistema: true, alteradoEm: null });
  await respiro();
  conferir('carimbo: escrita pendente da propria tela nao apaga a linha, e mostra o novo valor',
    [chaves(t2), t2.mapa.n1.noSistema], ['n0,n1,n2', true]);
  t2.escuta.parar();

  // ...e a virada do dia relê tudo: a gravacao sem carimbo aparece.
  log.length = 0;
  const t3 = abrir(firestoreVivo(servidor, cache, log), { hoje: '2026-10-07' });
  await respiro();
  conferir('carimbo: no dia seguinte a leitura e completa e pega o que ficou sem carimbo',
    [t3.escuta.modo(), t3.eventos[0].slice(0, 8), t3.mapa.n0.noSistema], ['completa', 'completa', true]);
  t3.escuta.parar();

  // Exclusao avisada pelo contador, cache menor que o guardado, navegador sem cache.
  const t4 = abrir(firestoreVivo(servidor, cache, log), { hoje: '2026-10-07', versao: 1 });
  await respiro();
  conferir('carimbo: contador de exclusoes diferente = completa', t4.escuta.modo(), 'completa');
  t4.escuta.parar();
  const t5 = abrir(firestoreVivo(servidor, cache.slice(0, 1), log), { hoje: '2026-10-07', versao: 1 });
  await respiro();
  conferir('carimbo: cache menor que o guardado = completa', [t5.escuta.modo(), chaves(t5)], ['completa', 'n0,n1,n2']);
  t5.escuta.parar();
  const t6 = abrir(firestoreVivo(servidor, null, log), { hoje: '2026-10-07', versao: 1 });
  await respiro();
  conferir('carimbo: navegador sem cache = completa', [t6.escuta.modo(), chaves(t6)], ['completa', 'n0,n1,n2']);
  t6.escuta.parar();
  const t7 = abrir(firestoreVivo(servidor, cache, log), { hoje: '2026-10-07', versao: 1, armazenamento: null });
  await respiro();
  conferir('carimbo: sem localStorage, sempre completa', t7.escuta.modo(), 'completa');
  t7.escuta.parar();
});

assincrono('gravarCarimbado: grava com carimbo e se ajusta as regras que estiverem no ar', async () => {
  const negada = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
  let regras = 'novas';          // 'antigas' recusam o campo; 'novas' exigem; 'fechadas' recusam tudo
  const tentativas = [];
  const gravar = () => App.gravarCarimbado((carimbar) => {
    const campos = carimbar({ pago: true });
    const com = 'alteradoEm' in campos;
    tentativas.push(com ? 'com' : 'sem');
    if (regras === 'fechadas' || (regras === 'antigas') === com) return Promise.reject(negada());
    return Promise.resolve(campos);
  });
  let recusas = 0;
  App.aoRecusarCarimbo(() => { recusas++; });

  const g1 = await gravar();
  conferir('carimbo na gravacao: vai com a hora do servidor', [tentativas, g1], [['com'], { pago: true, alteradoEm: 'ts' }]);

  tentativas.length = 0; regras = 'antigas';
  const g2 = await gravar();
  conferir('regras antigas recusam o campo: a gravacao e refeita sem ele', [tentativas, g2, recusas], [['com', 'sem'], { pago: true }, 1]);
  tentativas.length = 0;
  await gravar();
  conferir('  ...e a sessao passa a gravar sem, direto', tentativas, ['sem']);
  conferir('  ...com a leitura por carimbo respondendo "desligada" sem nem consultar',
    await App.lerSincNotas({ collection() { throw new Error('nao era para ler'); } }), null);

  tentativas.length = 0; regras = 'novas';
  await gravar();
  conferir('regras novas publicadas com o app aberto: volta a carimbar sozinho', [tentativas, recusas], [['sem', 'com'], 1]);
  tentativas.length = 0;
  await gravar();
  conferir('  ...e segue carimbando', tentativas, ['com']);

  tentativas.length = 0; regras = 'fechadas';
  const erro = await gravar().then(() => null, e => e.code);
  conferir('recusado dos dois jeitos: devolve o erro de permissao (quem chama pede o login)',
    [tentativas, erro], [['com', 'sem'], 'permission-denied']);
  tentativas.length = 0; regras = 'novas';
  await gravar();
  conferir('  ...sem mudar a preferencia da sessao', tentativas, ['com']);

  let chamadas = 0;
  const outro = await App.gravarCarimbado((carimbar) => { chamadas++; carimbar({}); return Promise.reject(new Error('rede')); })
    .then(() => null, e => e.message);
  conferir('erro que nao e de permissao nao repete a gravacao', [chamadas, outro], [1, 'rede']);
  chamadas = 0;
  await App.gravarCarimbado(() => { chamadas++; return Promise.reject(negada()); }).catch(() => {});
  conferir('lote sem nenhuma nota/duplicata nao e repetido', chamadas, 1);

  const banco = (dados, falha) => ({ collection: () => ({ doc: () => ({
    get: () => falha ? Promise.reject(new Error('offline')) : Promise.resolve({ exists: dados !== null, data: () => dados })
  }) }) });
  const erroOriginal = console.error; console.error = () => {};
  conferir('config/notasSync ligado devolve o contador de exclusoes',
    [await App.lerSincNotas(banco({ carimbo: true, exclusoes: 4 })), await App.lerSincNotas(banco({ carimbo: true }))],
    [{ exclusoes: 4 }, { exclusoes: 0 }]);
  conferir('config/notasSync desligado, ausente ou ilegivel = leitura de sempre',
    [await App.lerSincNotas(banco({ carimbo: false })), await App.lerSincNotas(banco(null)), await App.lerSincNotas(banco(null, true))],
    [null, null, null]);
  console.error = erroOriginal;
});

// --- itensQueFaltam: quais itens buscar um a um (NF-e Emitidas ao vivo) ---
(function () {
  const info = {
    A: { emitida: true, dataEmissao: '2026-10-01' },
    B: { emitida: true, dataEmissao: '2026-10-03' },
    C: { emitida: true, dataEmissao: '2026-10-02', tipo: 'nfse' },
    D: { emitida: false, dataEmissao: '2026-10-04' },
    E: { emitida: true, dataEmissao: '2026-05-01' },
    F: { emitida: true, dataEmissao: '2026-10-05', status: 'cancelada' }
  };
  const com = new Set(['A']);
  conferir('itensQueFaltam: so nota emitida, NF-e, na janela e sem itens — mais nova primeiro',
    App.itensQueFaltam(info, com, {}, { agora: 1000, corte: '2026-06-01' }), ['F', 'B']);
  conferir('itensQueFaltam: sem corte, a antiga tambem entra',
    App.itensQueFaltam(info, com, {}, { agora: 1000 }), ['F', 'B', 'E']);
  conferir('itensQueFaltam: o limite corta o que e antigo',
    App.itensQueFaltam(info, com, {}, { agora: 1000, limite: 1 }), ['F']);
  conferir('itensQueFaltam: chave ja buscada conta no limite da sessao',
    App.itensQueFaltam(info, com, { X: { n: 3, em: 0 } }, { agora: 1000, limite: 2 }), ['F']);
  conferir('itensQueFaltam: tentativa recente espera',
    App.itensQueFaltam(info, com, { B: { n: 1, em: 1000 } }, { agora: 2000, corte: '2026-06-01' }), ['F']);
  conferir('itensQueFaltam: passada a espera, tenta de novo',
    App.itensQueFaltam(info, com, { B: { n: 1, em: 1000 } }, { agora: 70000, corte: '2026-06-01' }), ['F', 'B']);
  conferir('itensQueFaltam: desiste depois de 3 tentativas',
    App.itensQueFaltam(info, com, { B: { n: 3, em: 0 } }, { agora: 9e9, corte: '2026-06-01' }), ['F']);
  conferir('itensQueFaltam: nada falta quando todas tem itens',
    App.itensQueFaltam(info, new Set(['A', 'B', 'E', 'F']), {}, { agora: 1 }), []);
})();

// --- Vendas no Firestore (colecao `vendas`, um documento por ano) ---
(function () {
  const r = App.vendasDosDocs([
    { id: '2026', dados: { linhasJson: JSON.stringify([[1, ' Karina ', 'Pisos', 10, 1000.5, 150], [13, 'X', 'Y', 1, 1, 1], 'lixo']),
      atualizadoEm: { toMillis: () => 5000 } } },
    { id: '2025', dados: { linhasJson: JSON.stringify([[12, 'Outros', '', null, '200', null]]), atualizadoEm: { toMillis: () => 3000 } } },
    { id: 'abc', dados: { linhasJson: '[[1,"A","B",1,1,1]]' } },
    { id: '2024', dados: { linhasJson: '{quebrado' } }
  ]);
  conferir('vendasDosDocs: linhas validas no formato das telas', r.linhas, [
    { ano: 2026, mes: 1, fornecedor: 'Karina', categoria: 'Pisos', quantidade: 10, faturamento: 1000.5, lucro: 150 },
    { ano: 2025, mes: 12, fornecedor: 'Outros', categoria: '', quantidade: 0, faturamento: 200, lucro: 0 }
  ]);
  conferir('vendasDosDocs: mes invalido, linha lixo e documento quebrado sao CONTADOS, nunca somados', r.descartadas, 3);
  conferir('vendasDosDocs: a data e a da gravacao mais recente', r.atualizadoEm, 5000);
  conferir('vendasDosDocs: sem documentos, sem linhas', App.vendasDosDocs([]).linhas, []);
})();

// O quadro de vencimentos aceita a "janela de hoje" de quem chama: o que
// venceu no fim de semana nao pode sair ATRASADO aqui e A VENCER na tela.
(function () {
  const ontem = App.somarDias(App.hojeISO(), -1);
  const dup = [{ parcela: '1', vencimento: ontem, valor: 10, pago: false }];
  conferir('tabelaVencimentos: sem a opcao, vencido ontem e ATRASADO',
    /ATRASADO/.test(App.tabelaVencimentos(dup, {})), true);
  conferir('tabelaVencimentos: com inicioHoje recuado, o mesmo titulo e A VENCER',
    /A VENCER/.test(App.tabelaVencimentos(dup, { inicioHoje: ontem })), true);
})();

// --- Frete (CT-e) de uma nota: campo "fretes" gravado pelo Apps Script ---
(function () {
  const umCte = { valorTotal: 19417.20, fretes: { c26261247988390000113570010000000401007140763: {
    cte: '26261247988390000113570010000000401007140763', numero: '40',
    transportadora: '47.988.390 JOSE ANSELMO NETO PEREIRA', cnpj: '47988390000113',
    emissao: '2026-12-29', valor: 1614.87, valorCte: 1614.87, notas: 1 } } };
  const f1 = App.freteDaNota(umCte);
  conferir('freteDaNota: um CT-e -> total e percentual sobre a nota',
    [f1.total, Math.round(f1.pct * 100) / 100, f1.base, f1.ctes.length], [1614.87, 8.32, 19417.2, 1]);

  // Dois CT-e na mesma nota; um deles rateado entre 3 notas.
  const dois = { valorTotal: 20000, fretes: {
    cB: { cte: 'B', numero: '40', transportadora: 'JOSE', emissao: '2026-12-29', valor: 0.1, valorCte: 0.1, notas: 1 },
    cA: { cte: 'A', numero: '9289', transportadora: 'TF TRANSPORTES DE CARGAS E SERVICOS LTDA', emissao: '2026-12-28', valor: 0.2, valorCte: 5079.2, notas: 3 } } };
  const f2 = App.freteDaNota(dois);
  conferir('freteDaNota: soma em centavos (0,1 + 0,2 = 0,30) e ordena por emissao',
    [f2.total, f2.ctes.map(c => c.numero)], [0.3, ['9289', '40']]);
  conferir('freteDaNota: valorNota informado vence o valorTotal do documento',
    Math.round(App.freteDaNota(umCte, 16148.70).pct * 100) / 100, 10);
  conferir('freteDaNota: nota sem valor -> percentual null, nunca divisao por zero',
    App.freteDaNota({ fretes: umCte.fretes }).pct, null);

  // "Sem CT-e conhecido" e' null — nao e' frete zero.
  conferir('freteDaNota: sem o campo, mapa vazio, lixo e valor zero -> null',
    [App.freteDaNota(null), App.freteDaNota({}), App.freteDaNota({ fretes: {} }), App.freteDaNota({ fretes: 'x' }),
     App.freteDaNota({ fretes: { c1: null, c2: { valor: 0 }, c3: { valor: 'abc' } } })],
    [null, null, null, null, null]);

  const selo = App.seloFrete(umCte, { classe: 'nf-badge aguarda' });
  conferir('seloFrete: transportadora curta (sem a raiz do CNPJ do MEI), valor e percentual',
    [/🚚 JOSE ANSELMO · R\$\s1\.614,87 · 8,32%/.test(selo), /class="nf-badge aguarda selo-frete"/.test(selo)], [true, true]);
  conferir('seloFrete: duas transportadoras viram contagem',
    /🚚 2 transportadoras · /.test(App.seloFrete(dois)), true);
  conferir('seloFrete e linhaFrete: nota sem frete nao desenha nada',
    [App.seloFrete({ valorTotal: 10 }), App.linhaFrete({ valorTotal: 10 }), App.linhaFrete(undefined)], ['', '', '']);

  const linha = App.linhaFrete(dois);
  conferir('linhaFrete: mostra o rateio so\' no CT-e dividido',
    [/CT-e 9289 · 28\/12\/2026 · R\$\s0,20 · parte desta nota no CT-e de R\$\s5\.079,20, rateado entre 3 notas/.test(linha),
     /CT-e 40 · 29\/12\/2026 · R\$\s0,10(<br>|<\/div>)/.test(linha)], [true, true]);
  conferir('linhaFrete: com um CT-e so\', o valor nao se repete na linha da transportadora',
    /47\.988\.390 JOSE ANSELMO NETO PEREIRA · CT-e 40 · 29\/12\/2026<\/div>/.test(App.linhaFrete(umCte)), true);

  // ICMS do CT-e: aliquota, Simples Nacional, 0% e "ainda nao gravado".
  const comIcms = { valorTotal: 50582.02, fretes: {
    cA: { numero: '40341', transportadora: 'RODRIGO', emissao: '2026-12-28', valor: 10351.92, valorCte: 10351.92, notas: 1,
          icmsAliq: 12, icmsValor: 1242.23, icmsCte: 1242.23, icmsCst: '00', icmsSimples: false },
    cB: { numero: '9289', transportadora: 'TF', emissao: '2026-12-29', valor: 100, valorCte: 100, notas: 1,
          icmsAliq: 0, icmsValor: 0, icmsCte: 0, icmsCst: '90', icmsSimples: true },
    cC: { numero: '40', transportadora: 'JOSE', emissao: '2026-12-30', valor: 50, valorCte: 50, notas: 1,
          icmsAliq: 0, icmsValor: 0, icmsCte: 0, icmsCst: '90', icmsSimples: false } } };
  const fi = App.freteDaNota(comIcms);
  conferir('freteDaNota: aliquota, CST e Simples de cada CT-e; ICMS somado da nota',
    [fi.icms, fi.ctes.map(c => [c.icmsAliq, c.icmsValor, c.icmsCst, c.icmsSimples])],
    [1242.23, [[12, 1242.23, '00', false], [0, 0, '90', true], [0, 0, '90', false]]]);
  const li = App.linhaFrete(comIcms);
  conferir('linhaFrete: "ICMS 12% · valor", "Simples Nacional" e "ICMS 0% (CST 90)"',
    [/CT-e 40341 · 28\/12\/2026 · R\$\s10\.351,92 · ICMS 12% · R\$\s1\.242,23<br>/.test(li),
     /CT-e 9289 · 29\/12\/2026 · R\$\s100,00 · Simples Nacional, sem ICMS destacado<br>/.test(li),
     /CT-e 40 · 30\/12\/2026 · R\$\s50,00 · ICMS 0% \(CST 90\)<\/div>/.test(li)], [true, true, true]);
  conferir('seloFrete: o ICMS vai na dica (title), nao no texto do selo',
    [/title="[^"]*ICMS 12%/.test(App.seloFrete(comIcms)), />[^<]*ICMS/.test(App.seloFrete(comIcms))], [true, false]);
  // Frete gravado antes de o script ler o ICMS: nao afirma "0%".
  conferir('freteDaNota: sem icmsAliq -> null, e a linha nao fala de ICMS',
    [f1.ctes[0].icmsAliq, f1.icms, /ICMS|Simples/.test(App.linhaFrete(umCte))], [null, 0, false]);
  conferir('linhaFrete: aliquota quebrada (7,5%) sai no formato brasileiro',
    /ICMS 7,5% · R\$\s7,50/.test(App.linhaFrete({ valorTotal: 1000, fretes: { c1: { numero: '1', valor: 100, icmsAliq: 7.5, icmsValor: 7.5 } } })), true);

  // Peso da carga e R$ por tonelada (e' assim que o frete e' contratado).
  const comPeso = { valorTotal: 19417.20, fretes: {
    cA: { numero: '9289', transportadora: 'TF', emissao: '2026-12-28', valor: 1643.27, valorCte: 5079.20, notas: 3,
          pesoCteKg: 44167.7, pesoKg: 14289.55, rateio: 'peso' },
    cB: { numero: '40', transportadora: 'JOSE', emissao: '2026-12-29', valor: 1614.87, valorCte: 1614.87, notas: 1,
          pesoCteKg: 14289.55, pesoKg: 14289.55, rateio: '' } } };
  const fp = App.freteDaNota(comPeso);
  conferir('freteDaNota: R$/t = frete do CT-e inteiro / peso da carga (115,00 e 113,01)',
    fp.ctes.map(c => [Math.round(c.porTon * 100) / 100, c.pesoCteKg, c.pesoKg, c.rateio]),
    [[115, 44167.7, 14289.55, 'peso'], [113.01, 14289.55, 14289.55, '']]);
  const lp = App.linhaFrete(comPeso);
  conferir('linhaFrete: "rateado por peso entre 3 notas", R$/t, peso da carga e desta nota',
    [/rateado por peso entre 3 notas · <strong>R\$\s115,00\/t<\/strong> \(44\.168 kg, 14\.290 kg desta nota\)/.test(lp),
     /CT-e 40 · 29\/12\/2026 · R\$\s1\.614,87 · <strong>R\$\s113,01\/t<\/strong> \(14\.290 kg\)<\/div>/.test(lp)], [true, true]);
  conferir('linhaFrete: rateio pelo valor e\' dito com todas as letras',
    /rateado pelo valor entre 2 notas/.test(App.linhaFrete({ valorTotal: 100, fretes: { c1: { numero: '1', valor: 5, valorCte: 10, notas: 2, rateio: 'valor' } } })), true);
  conferir('freteDaNota: CT-e sem peso declarado -> porTon null, e a linha nao inventa R$/t',
    [f1.ctes[0].porTon, /\/t/.test(App.linhaFrete(umCte)), /\/t/.test(App.seloFrete(umCte))], [null, false, false]);
  conferir('seloFrete: o R$/t vai na dica',
    /title="[^"]*R\$\s115,00\/t/.test(App.seloFrete(comPeso)), true);

  // Rota, comparacao de transportadoras e frete por unidade do produto.
  conferir('rotaDoFrete: caixa, acento e espaco em volta da barra nao separam a mesma rota',
    [App.rotaDoFrete('Goianinha/RN', 'Igarassu/PE'), App.rotaDoFrete(' GOIANINHA / RN ', 'IGARASSU/PE'),
     App.rotaDoFrete('São  José/SC', 'Igarassu/PE'), App.rotaDoFrete('', 'Igarassu/PE'), App.rotaDoFrete('X/RN', null)],
    ['GOIANINHA/RN → IGARASSU/PE', 'GOIANINHA/RN → IGARASSU/PE', 'SAO JOSE/SC → IGARASSU/PE', '', '']);
  const ent = (o) => Object.assign({ notas: 1, rateio: '' }, o);
  const notasRota = [
    { valorTotal: 19417.2, fretes: { cA: ent({ cte: 'A', numero: '40', transportadora: 'JOSE ANSELMO', cnpj: '47.988.390/0001-13',
        emissao: '2026-12-29', valor: 1614.87, valorCte: 1614.87, pesoCteKg: 14289.55, pesoKg: 14289.55, origem: 'GOIANINHA/RN', destino: 'IGARASSU/PE' }) } },
    // O MESMO CT-e B em duas notas: conta uma vez so'.
    { valorTotal: 19417.2, fretes: { cB: ent({ cte: 'B', numero: '9289', transportadora: 'TF TRANSPORTES', cnpj: '30021446000163',
        emissao: '2026-12-28', valor: 1643.27, valorCte: 5079.2, notas: 3, rateio: 'peso', pesoCteKg: 44167.7, pesoKg: 14289.55, origem: 'Goianinha/RN', destino: 'Igarassu/PE' }) } },
    { valorTotal: 21182.4, fretes: { cB: ent({ cte: 'B', numero: '9289', transportadora: 'TF TRANSPORTES', cnpj: '30021446000163',
        emissao: '2026-12-28', valor: 1717.97, valorCte: 5079.2, notas: 3, rateio: 'peso', pesoCteKg: 44167.7, pesoKg: 14939.075, origem: 'Goianinha/RN', destino: 'Igarassu/PE' }) } },
    { valorTotal: 5000, fretes: { cC: ent({ cte: 'C', numero: '9200', transportadora: 'TF TRANSP. (nome antigo)', cnpj: '30021446000163',
        emissao: '2026-12-10', valor: 1200, valorCte: 1200, pesoCteKg: 10000, pesoKg: 10000, origem: 'GOIANINHA / RN', destino: 'IGARASSU/PE' }) } },
    // Sem peso nao ha' R$/t; sem rota nao agrupa: os dois ficam de fora.
    { valorTotal: 100, fretes: { cD: ent({ cte: 'D', transportadora: 'SEM PESO', cnpj: '9', valor: 10, valorCte: 10, origem: 'GOIANINHA/RN', destino: 'IGARASSU/PE' }),
                                 cE: ent({ cte: 'E', transportadora: 'SEM ROTA', cnpj: '8', valor: 10, valorCte: 10, pesoCteKg: 1000 }) } },
    null, { valorTotal: 1 }, { fretes: 'x' }
  ];
  const rotas = App.rotasDeFrete(notasRota);
  const r1 = rotas['GOIANINHA/RN → IGARASSU/PE'];
  conferir('rotasDeFrete: uma rota, duas transportadoras, da mais barata para a mais cara',
    [Object.keys(rotas), r1.map(t => [t.nome, t.ctes])], [['GOIANINHA/RN → IGARASSU/PE'], [['JOSE ANSELMO', 1], ['TF TRANSPORTES', 2]]]);
  conferir('rotasDeFrete: media PONDERADA pelo peso ((5079,20 + 1200) / 54,1677 t), menor, maior e ultimo',
    [r1[1].porTon, r1[1].min, r1[1].max, r1[1].ultimoPorTon].map(v => Math.round(v * 100) / 100).concat([r1[1].ultimaEmissao]),
    [115.92, 115, 120, 115, '2026-12-28']);
  conferir('rotasDeFrete: lista vazia, null e notas sem frete -> {}',
    [App.rotasDeFrete([]), App.rotasDeFrete(null), App.rotasDeFrete([{ valorTotal: 1 }])], [{}, {}, {}]);

  const itensM2 = [{ codigo: 'X', un: 'M2', qtd: 379.2 }, { codigo: 'X', un: 'm2 ', qtd: 663.6 }];
  const pu = App.fretePorUnidade(notasRota[0], itensM2);
  conferir('fretePorUnidade: 14.289,55 kg e R$ 1.614,87 em 1.042,8 m² -> 13,70 kg/m² e R$ 1,55/m²',
    [pu.un, Math.round(pu.qtd * 10) / 10, Math.round(pu.kgPorUn * 100) / 100, Math.round(pu.fretePorUn * 100) / 100, pu.produtos],
    ['M2', 1042.8, 13.7, 1.55, 1]);
  conferir('fretePorUnidade: unidades misturadas, sem itens, sem quantidade ou sem frete -> null',
    [App.fretePorUnidade(notasRota[0], [{ un: 'M2', qtd: 1 }, { un: 'CX', qtd: 1 }]), App.fretePorUnidade(notasRota[0], []),
     App.fretePorUnidade(notasRota[0], null), App.fretePorUnidade(notasRota[0], [{ un: 'M2', qtd: 0 }]),
     App.fretePorUnidade({ valorTotal: 1 }, itensM2)], [null, null, null, null, null]);
  conferir('fretePorUnidade: nota sem peso ainda da\' o frete por unidade (kg fica null)',
    [App.fretePorUnidade(umCte, [{ un: 'UN', qtd: 10 }]).kgPorUn, Math.round(App.fretePorUnidade(umCte, [{ un: 'UN', qtd: 10 }]).fretePorUn * 1000) / 1000],
    [null, 161.487]);

  const lr = App.linhaFrete(notasRota[0], { itens: itensM2, rotas: rotas });
  conferir('linhaFrete: rota na linha do CT-e, linha "Por M2" e a lista de transportadoras que abre e fecha',
    [/CT-e 40 · 29\/12\/2026 · GOIANINHA\/RN → IGARASSU\/PE · <strong>R\$\s113,01\/t/.test(lr),
     /Por M2: <strong>13,70 kg<\/strong> · <strong>R\$\s1,55<\/strong> de frete/.test(lr),
     /<details class="frete-rotas"[^>]*><summary[^>]*>Transportadoras na rota GOIANINHA\/RN → IGARASSU\/PE \(2\)<\/summary>/.test(lr),
     /<td>JOSE ANSELMO ◀ desta nota<\/td><td>R\$\s113,01<\/td>/.test(lr), /<td>TF TRANSPORTES<\/td><td>R\$\s115,92<\/td><td>R\$\s115,00 – R\$\s120,00<\/td><td>2<\/td>/.test(lr)],
    [true, true, true, true, true]);
  conferir('linhaFrete: dois produtos na nota -> "na média da nota"; sem itens/rotas nao desenha os extras',
    [/Por M2, na média da nota: /.test(App.linhaFrete(notasRota[0], { itens: [{ codigo: 'A', un: 'M2', qtd: 1 }, { codigo: 'B', un: 'M2', qtd: 1 }] })),
     /Por |<details/.test(App.linhaFrete(notasRota[0]))], [true, false]);
  const rotaXss = App.linhaFrete({ valorTotal: 10, fretes: { c1: { cte: '1', cnpj: '1', transportadora: '<i>T', valor: 5, valorCte: 5, pesoCteKg: 1000, origem: '<b>A/RN', destino: "D'AVILA/BA" } } },
    { rotas: App.rotasDeFrete([{ fretes: { c1: { cte: '1', cnpj: '1', transportadora: '<i>T', valor: 5, valorCte: 5, pesoCteKg: 1000, origem: '<b>A/RN', destino: "D'AVILA/BA" } } }]) });
  conferir('linhaFrete: rota e transportadora da lista saem escapadas',
    [/<b>|<i>/.test(rotaXss), /&lt;B&gt;A\/RN → D&#39;AVILA\/BA/.test(rotaXss)], [false, true]);

  // ── Auditoria de 30/12/2026 ──
  const AB = { origem: 'A/RN', destino: 'B/PE' };
  const cteR = (o) => Object.assign({ notas: 1, pesoCteKg: 1000 }, AB, o);
  // "Ultimo" com duas emissoes no mesmo dia: a ordem das notas nao decide.
  const e1 = { fretes: { c1: cteR({ cte: '1', numero: '9', transportadora: 'T', cnpj: '5', emissao: '2026-12-10', valor: 100, valorCte: 100 }) } };
  const e2 = { fretes: { c2: cteR({ cte: '2', numero: '10', transportadora: 'T', cnpj: '5', emissao: '2026-12-10', valor: 200, valorCte: 200 }) } };
  const linhaAB = (ns) => App.rotasDeFrete(ns)['A/RN → B/PE'];
  conferir('rotasDeFrete: no empate de emissao, "ultimo" e o CT-e de maior numero (10 > 9), em qualquer ordem das notas',
    [linhaAB([e1, e2])[0].ultimoPorTon, linhaAB([e2, e1])[0].ultimoPorTon, JSON.stringify(linhaAB([e1, e2])) === JSON.stringify(linhaAB([e2, e1]))], [200, 200, true]);
  // O mesmo CT-e gravado com o campo `cte` numa nota e sem ele na outra.
  const semCampo = { fretes: { c777: cteR({ numero: '7', transportadora: 'T', cnpj: '5', emissao: '2026-12-01', valor: 50, valorCte: 100 }) } };
  const comCampo = { fretes: { c777: cteR({ cte: '777', numero: '7', transportadora: 'T', cnpj: '5', emissao: '2026-12-01', valor: 50, valorCte: 100 }) } };
  conferir('rotasDeFrete: CT-e com e sem o campo cte conta UMA vez (mesmo id de freteDaNota)',
    [linhaAB([semCampo, comCampo])[0].ctes, linhaAB([comCampo, semCampo])[0].ids, App.freteDaNota(semCampo).ctes[0].cte], [1, ['777'], '777']);
  // A mesma transportadora com CNPJ num CT-e e sem CNPJ em outro.
  const comCnpj = { fretes: { c1: cteR({ cte: '1', numero: '1', transportadora: 'TF Transportes', cnpj: '30.021.446/0001-63', emissao: '2026-12-01', valor: 100, valorCte: 100 }) } };
  const semCnpj = { fretes: { c2: cteR({ cte: '2', numero: '2', transportadora: 'TF  TRANSPORTES', emissao: '2026-12-05', valor: 120, valorCte: 120 }) } };
  const outroCnpj = { fretes: { c3: cteR({ cte: '3', numero: '3', transportadora: 'TF TRANSPORTES', cnpj: '99', emissao: '2026-12-06', valor: 300, valorCte: 300 }) } };
  conferir('rotasDeFrete: transportadora com e sem CNPJ fica na mesma linha (com o CNPJ)',
    [linhaAB([comCnpj, semCnpj]).map(t => [t.cnpj, t.ctes, t.porTon]), linhaAB([semCnpj, comCnpj]).map(t => [t.cnpj, t.ctes, t.porTon])],
    [[['30021446000163', 2, 110]], [['30021446000163', 2, 110]]]);
  conferir('rotasDeFrete: mesmo nome com dois CNPJ diferentes segue separado, e o CT-e sem CNPJ nao e dado a nenhum dos dois',
    linhaAB([comCnpj, semCnpj, outroCnpj]).map(t => [t.cnpj, t.ctes]), [['30021446000163', 1], ['', 1], ['99', 1]]);
  conferir('linhaFrete: a nota do CT-e sem CNPJ acha a propria transportadora na linha juntada',
    /<td>TF  TRANSPORTES ◀ desta nota<\/td>/.test(App.linhaFrete(Object.assign({ valorTotal: 1000 }, semCnpj), { rotas: App.rotasDeFrete([comCnpj, semCnpj]) })), true);
  // Unidade: M2 e M² sao a mesma coisa.
  const puM = App.fretePorUnidade(notasRota[0], [{ codigo: 'X', un: 'M2', qtd: 100 }, { codigo: 'Y', un: 'M²', qtd: 50 }, { codigo: 'Z', un: 'm2.', qtd: 50 }]);
  conferir('fretePorUnidade: "M2", "M²" e "m2." somam (mostra a primeira grafia); M2 com CX continua misturado',
    [puM && puM.un, puM && puM.qtd, App.fretePorUnidade(notasRota[0], [{ un: 'M²', qtd: 1 }, { un: 'CX', qtd: 1 }])], ['M2', 200, null]);
  // CT-e dividido sem o valor do CT-e inteiro gravado.
  const semValorCte = App.linhaFrete({ valorTotal: 100, fretes: { c1: { numero: '1', valor: 5, notas: 3, rateio: 'peso' } } });
  conferir('linhaFrete: sem valorCte nao escreve "R$ 0,00" — so "parte desta nota no CT-e, rateado por peso entre 3 notas"',
    [/R\$\s0,00/.test(semValorCte), /parte desta nota no CT-e, rateado por peso entre 3 notas/.test(semValorCte)], [false, true]);

  // Nome de transportadora vem de XML de terceiro: tem de sair escapado.
  const xss = { valorTotal: 100, fretes: { c1: { numero: '<b>1', transportadora: '<img src=x onerror=alert(1)> "Y', emissao: '2026-12-01', valor: 5 } } };
  conferir('seloFrete e linhaFrete escapam transportadora e numero',
    [/<img|<b>/.test(App.seloFrete(xss)), /<img|<b>/.test(App.linhaFrete(xss))], [false, false]);
})();

// --- Situacao das coletas automaticas (aviso no topo das telas) ---
(function () {
  // Hora de Pernambuco (UTC-3) -> instante. 30/12/2026 e' quarta.
  const pe = (dia, h, m) => Date.UTC(2026, 11, dia, h + 3, m || 0);
  conferir('minutosDeColeta: sabado 18h30 ate segunda 7h20 sao 50 minutos de janela (domingo e madrugada nao contam)',
    App.minutosDeColeta(pe(26, 18, 30), pe(28, 7, 20)), 50);
  conferir('minutosDeColeta: dentro do dia conta corrido; de tras para frente e 0',
    [App.minutosDeColeta(pe(30, 10), pe(30, 12)), App.minutosDeColeta(pe(30, 12), pe(30, 10)), App.minutosDeColeta(pe(30, 20), pe(30, 23))], [120, 0, 0]);

  const agora = pe(30, 12);
  const st = (etapas, rodouEm) => ({ rodouEm: rodouEm || pe(30, 11, 40), etapas: etapas || {} });
  conferir('avisosDasColetas: sem documento, ou script antigo que ainda nao grava a situacao, nao avisa nada',
    [App.avisosDasColetas(null, agora), App.avisosDasColetas({}, agora), App.avisosDasColetas({ etapas: { notas: { nivel: 'erro' } } }, agora)], [[], [], []]);
  conferir('avisosDasColetas: tudo ok e rodando nao mostra nada',
    App.avisosDasColetas(st({ notas: { nivel: 'ok', texto: 'x', em: pe(30, 11, 40), desde: pe(30, 8) } }), agora), []);

  const parada = App.avisosDasColetas(st({ notas: { nivel: 'erro', texto: 'velho', em: pe(30, 9), desde: pe(30, 9) } }, pe(30, 9)), agora);
  conferir('avisosDasColetas: 3 horas de janela sem rodar e UM aviso de parada, com a hora da ultima execucao',
    [parada.length, parada[0].id, parada[0].nivel, /30\/12 às 09:00/.test(parada[0].titulo)], [1, 'parada', 'erro', true]);
  conferir('avisosDasColetas: segunda 7h20 depois de rodar sabado 18h30 nao e parada',
    App.avisosDasColetas(st({}, pe(26, 18, 30)), pe(28, 7, 20)), []);
  conferir('avisosDasColetas: no limite (100 minutos) ainda nao e parada; passou, e',
    [App.avisosDasColetas(st({}, pe(30, 10, 20)), agora).length, App.avisosDasColetas(st({}, pe(30, 10, 19)), agora).length], [0, 1]);

  const erro = App.avisosDasColetas(st({ notas: { nivel: 'erro', texto: 'Credencial recusada (401)', em: pe(30, 11, 40), desde: pe(30, 11, 40) } }), agora);
  conferir('avisosDasColetas: erro de etapa aparece na hora, com o texto do script',
    [erro.length, erro[0].id, erro[0].nivel, erro[0].detalhe, /Notas de fornecedor.*com erro desde 30\/12 às 11:40/.test(erro[0].titulo)],
    [1, 'notas', 'erro', 'Credencial recusada (401)', true]);

  const avisoNovo = st({ frete: { nivel: 'aviso', texto: 'lote recusado', em: pe(30, 11, 40), desde: pe(30, 11, 10) } });
  const avisoVelho = st({ frete: { nivel: 'aviso', texto: 'lote recusado', em: pe(30, 11, 40), desde: pe(30, 10, 10) } });
  conferir('avisosDasColetas: aviso de nota/frete so aparece se durar 1 hora (um lote recusado uma vez nao vira faixa)',
    [App.avisosDasColetas(avisoNovo, agora).length, App.avisosDasColetas(avisoVelho, agora).map(a => a.id + ':' + a.nivel)], [0, ['frete:aviso']]);
  conferir('avisosDasColetas: aviso do Radar e das entradas aparece na hora (o script ja esperou antes de reclamar)',
    App.avisosDasColetas(st({ radar: { nivel: 'aviso', texto: 'relatorio de hoje nao chegou', em: pe(30, 11, 40), desde: pe(30, 11, 40) },
      entradas: { nivel: 'aviso', texto: 'arquivo parado', em: pe(30, 11, 40), desde: pe(30, 11, 40) } }), agora).map(a => a.id), ['radar', 'entradas']);
  conferir('avisosDasColetas: situacao de etapa que nao roda ha mais de 4 horas de janela nao e mais noticia',
    App.avisosDasColetas(st({ nfse: { nivel: 'erro', texto: 'antigo', em: pe(29, 17), desde: pe(29, 17) } }), agora), []);
  conferir('avisosDasColetas: etapas saem na ordem fixa e nivel desconhecido e ignorado',
    App.avisosDasColetas(st({ frete: { nivel: 'erro', texto: 'a', em: pe(30, 11, 40) }, notas: { nivel: 'erro', texto: 'b', em: pe(30, 11, 40) },
      radar: { nivel: 'outro', texto: 'c', em: pe(30, 11, 40) } }), agora).map(a => a.id), ['notas', 'frete']);

  // A faixa: o texto vem de mensagem de erro de terceiro, entao entra por
  // textContent (nunca innerHTML). O DOM de teste nao desenha: confere o
  // que a funcao devolve e que o codigo nao monta HTML com o texto.
  const faixa = App.mostrarAvisosColetas([{ id: 'notas', nivel: 'erro', titulo: 'Notas <b>x</b>', detalhe: '<img src=x onerror=alert(1)>' }]);
  const fonteFaixa = String(App.mostrarAvisosColetas);
  conferir('mostrarAvisosColetas: devolve a faixa (role alert) e nao usa innerHTML',
    [!!faixa, faixa && faixa.id, /innerHTML/.test(fonteFaixa), /t\.textContent = /.test(fonteFaixa) && /tx\.textContent = a\.detalhe/.test(fonteFaixa)],
    [true, 'coletasAviso', false, true]);
  conferir('mostrarAvisosColetas: sem avisos nao cria faixa', [App.mostrarAvisosColetas([]), App.mostrarAvisosColetas(null)], [null, null]);
})();

// E o confirmar nao pode voltar a aceitar inputDate por engano.
conferir('confirmar nao tem mais inputDate',
  /inputDate/.test(fs.readFileSync(path.resolve(__dirname, '..', 'app-shared.js'), 'utf8')), false);

// Modal que nunca resolve a promessa deixaria a fila parada e o
// processo sairia com 0: o codigo de saida comeca em 1 e so' vira 0
// quando o ultimo .then de fato rodou.
process.exitCode = 1;
pendentes
  .reduce((fila, t) => fila.then(t.executar).catch(e => {
    falhas++;
    console.log('  [X] ' + t.nome + ' — explodiu: ' + (e && e.message));
  }), Promise.resolve())
  .then(() => {
    console.log('  ' + ok + ' verificacoes passaram' + (falhas ? ', ' + falhas + ' falharam' : ''));
    if (falhas) { console.log('  >>> ' + falhas + ' FALHA(S)'); process.exitCode = 1; }
    else { console.log('  >>> tudo certo'); process.exitCode = 0; }
  });
