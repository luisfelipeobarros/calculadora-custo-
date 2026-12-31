/*
  Radar de estoque e compras (aba da Calculadora + radar-nucleo.js).

  O que estes testes travam:
  - a leitura do relatorio de vendas (cabecalho por rotulo, asterisco,
    barras so' digitos, linha ilegivel vira problema);
  - o resumo gravado (compacto, com o estoque anterior);
  - carteira (itens "pedido" das cotacoes, com a data do pedido) e
    movimentos (faturado x recebido pelas notas, por codigo de barras);
  - a conta da sugestao (media x cobertura - estoque - carteira -
    faturado), as abas, o "pedido feito" manual que expira;
  - o catalogo do Etiquetas atualizado de carona (pisos pelo catalogo
    ou pela nota com NCM 6907).
*/
const App = require('../app-shared.js');
const N = require('../radar-nucleo.js');

let problemas = 0;
const ok = (t) => console.log('  [ok] ' + t);
const erro = (t) => { console.log('  [X] ' + t); problemas++; };
const eq = (t, a, b) => {
  const va = JSON.stringify(a), vb = JSON.stringify(b);
  va === vb ? ok(t) : erro(t + ' — esperava ' + vb + ', veio ' + va);
};

// ── Leitura ──────────────────────────────────────────────────
const cab = ['Código Produto', 'Nome Produto', 'Código Adicional 1', 'Código Barras', 'Código Edição', 'Vendas', 'Valor', 'Estoque'];
const matriz = [
  ['Relatório', null, null, null, null, null, null, null],
  cab,
  ['100', 'ARGAMASSA AC-1 20 KG', '1000.1', '0700371770037', 0, 600, 12000, 300],
  ['200', 'PISO X 60X60', null, '7899000000011', 0, 120, 9000, 20],
  ['300', '*PISO ANTIGO 45X45', null, '7899000000028', 0, 0, 0, 50],
  ['400', 'PISO NOVO 80X80', null, '7899000000035', 0, 30, 3000, 0],
  ['500', 'SEM BARRAS', null, '', 0, 10, 100, 5],
  ['600', 'RUIM', null, '', 0, 'x', 1, 1]
];
const lido = N.lerPlanilhaVendas(matriz);
eq('le o relatorio: acha o cabecalho, 5 itens, 1 problema', [lido.itens.length, lido.problemas.length], [5, 1]);
eq('campos do item', lido.itens[2], { codigo: '300', nome: '*PISO ANTIGO 45X45', naoRepor: true, ean: '7899000000028', vendas: 0, valor: 0, estoque: 50 });
eq('sem cabecalho: problema explicado', N.lerPlanilhaVendas([['a'], [1]]).problemas.length, 1);
eq('sem a coluna de barras: avisa', N.lerPlanilhaVendas([['Código Produto', 'Nome Produto', 'Vendas', 'Estoque'], ['1', 'A', 1, 1]]).problemas.length, 1);

// ── Resumo gravado ───────────────────────────────────────────
const doc1 = N.resumoVendas(lido.itens, '2026-10-22', 60, null);
eq('resumo: compacto, com periodo e data', [doc1.qtd, doc1.produtos['200'], doc1.importadoEm, doc1.periodoDias, doc1.anteriorEm], [5, { n: 'PISO X 60X60', e: '7899000000011', v: 120, r: 9000, q: 20 }, '2026-10-22', 60, null]);
const doc2 = N.resumoVendas(lido.itens.map(it => it.codigo === '200' ? Object.assign({}, it, { estoque: 8 }) : it), '2026-10-23', 60, doc1);
eq('resumo seguinte guarda o estoque anterior', [doc2.anterior['200'], doc2.anteriorEm, doc2.produtos['200'].q], [20, '2026-10-22', 8]);

// ── Partes: documento do Firestore nao passa de 1 MB ─────────
{
  const muitos = {};
  for (let i = 0; i < 300; i++) muitos['c' + i] = { n: 'PRODUTO NUMERO ' + i + ' COM NOME COMPRIDO', e: '78990000' + String(i).padStart(5, '0'), v: i, r: i * 10, q: i % 7 };
  const doc = { produtos: muitos, qtd: 300, importadoEm: '2026-10-23', periodoDias: 62, anterior: { c1: 2 }, anteriorEm: '2026-10-22' };
  const div = N.dividirResumo(doc, 4000);
  eq('divide os produtos em partes abaixo do limite, com a meta separada',
    [div.partes.length > 1, div.partes.every(p => p.json.length <= 4200), div.meta.partes === div.partes.length, div.meta.produtos, div.meta.anterior],
    [true, true, true, undefined, undefined]);
  eq('partes e estoque anterior vao como texto JSON (nada indexado por dentro)', [typeof div.partes[0].json, Object.keys(div.partes[0]), div.meta.anteriorJson], ['string', ['json'], '{"c1":2}']);
  eq('juntar devolve o documento inteiro', (j => [Object.keys(j.produtos).length, j.importadoEm, j.produtos.c299.v, j.anterior, j.anteriorJson])(N.juntarResumo(div.meta, div.partes)), [300, '2026-10-23', 299, { c1: 2 }, undefined]);
  eq('formato antigo (mapa num documento so) continua lendo', N.juntarResumo({ importadoEm: 'x', anterior: { a: 1 } }, [{ produtos: { z: { v: 1 } } }]).produtos.z.v, 1);
  eq('o relatorio real (9 mil produtos) cabe em poucas partes de 700 KB', N.dividirResumo({ produtos: muitos }).partes.length, 1);
}

// ── Carteira e movimentos ────────────────────────────────────
const ts = (y, m, d) => ({ toDate: () => new Date(y, m - 1, d, 12) });
const cotacoes = [
  { fornecedor: 'F1', data: ts(2026, 10, 1), itens: [
    { codigo: '200', status: 'pedido', quantidadeEsperada: 100, quantidadeRecebida: 90, pedidoEm: '2026-10-15' },
    { codigo: '400', status: 'negociacao', quantidadeEsperada: 50 },
    { codigo: '100', status: 'pedido', quantidadeEsperada: 10 }] },
  { fornecedor: 'F2', data: ts(2026, 9, 1), itens: [{ codigo: '200', status: 'pedido', quantidadeEsperada: 30 }] }
];
const cart = N.carteira(cotacoes);
eq('carteira: soma os pedidos do codigo; data = pedidoEm (ou a da cotacao); fornecedor do mais recente',
  [(c => ({ qtd: c.qtd, restante: c.restante, em: c.em, fornecedor: c.fornecedor, cotacoes: c.cotacoes, ids: c.ids }))(cart['200']), cart['100'].em, cart['400']],
  [{ qtd: 120, restante: 0, em: '2026-10-15', fornecedor: 'F1', cotacoes: 2, ids: [] }, '2026-10-01', undefined]);
eq('carteira guarda UM registro por pedido (nao um so com a data do mais novo)',
  cart['200'].pedidos.map(p => [p.qtd, p.em, p.parcial]), [[90, '2026-10-15', false], [30, '2026-09-01', false]]);
eq('carteira guarda os ids das cotacoes de origem', N.carteira([{ id: 'c1', itens: [{ codigo: '9', status: 'pedido', quantidadeEsperada: 1 }] }, { id: 'c2', itens: [{ codigo: '9', status: 'pedido', quantidadeEsperada: 1 }] }])['9'].ids, ['c1', 'c2']);

const itensDocs = [
  { chave: 'A', numero: '10', dataEmissao: '2026-10-18', nomeEmitente: 'CERAMICA X', itens: [{ ean: '7899000000011', qtd: 40, ncm: '69072200' }, { ean: '7899000000035', qtd: 12, ncm: '69072100' }] },
  { chave: 'B', numero: '11', dataEmissao: '2026-10-20', nomeEmitente: 'CERAMICA X', itens: [{ ean: '7899000000011', qtd: 60, ncm: '69072200' }] },
  { chave: 'C', numero: '12', dataEmissao: '2026-10-10', nomeEmitente: 'CERAMICA X', itens: [{ ean: '7899000000011', qtd: 80, ncm: '69072200' }] },
  { chave: 'D', numero: '13', dataEmissao: '2026-10-01', nomeEmitente: 'CANCELADA', itens: [{ ean: '7899000000035', qtd: 99, ncm: '69072100' }] }
];
const notas = { C: { noSistema: true, noSistemaEm: '2026-10-14' }, D: { status: 'cancelada' } };
const mov = N.movimentos(itensDocs, notas);
eq('movimentos: faturado soma as notas sem entrada (data da mais recente); recebido = ultima entrada; cancelada fora',
  [mov['7899000000011'].faturado, mov['7899000000011'].recebido, mov['7899000000035'].faturado.qtd, mov['7899000000035'].recebido],
  [{ qtd: 100, em: '2026-10-20', fornecedor: 'CERAMICA X', numero: '11' }, { qtd: 80, em: '2026-10-14', fornecedor: 'CERAMICA X', numero: '12', notas: 1 }, 12, null]);
{
  // Duas notas do mesmo produto que entraram no mesmo dia.
  const nota = (ch, qs) => ({ chave: ch, numero: ch, dataEmissao: '2026-11-25', nomeEmitente: 'F', itens: qs.map(q => ({ ean: '77', qtd: q })) });
  const est = (em) => ({ noSistema: true, noSistemaEm: em });
  const rec = N.movimentos([nota('1', [200.5]), nota('2', [100.25]), nota('3', [50])], { 1: est('2026-11-27'), 2: est('2026-11-27'), 3: est('2026-11-10') })['77'].recebido;
  eq('recebido soma as notas que entraram no mesmo dia, e so as do ultimo dia', [rec.qtd, rec.em, rec.notas, rec.numero], [300.75, '2026-11-27', 2, '1, 2']);
  const lotes = N.movimentos([nota('9', [60, 40])], { 9: est('2026-11-27') })['77'].recebido;
  eq('recebido: duas linhas da mesma nota somam e contam uma nota', [lotes.qtd, lotes.notas, lotes.numero], [100, 1, '9']);
}

// ── O radar ──────────────────────────────────────────────────
const fichas = { '100': { fornecedor: 'DO MESTRE', custo: 20, venda: 30 }, '200': { fornecedor: 'CERAMICA X', custo: 25, venda: 40 }, '300': { fornecedor: 'CERAMICA X', custo: 10, venda: 15 } };
const base = { produtos: doc2.produtos, anterior: doc2.anterior, periodoDias: 60, fichas, carteira: cart, movimentos: mov, parametros: { coberturaDias: 30, compraMinima: 1 }, hoje: '2026-10-23' };
const linhas = N.calcularRadar(base);
const por = {}; linhas.forEach(l => { por[l.codigo] = l; });
eq('argamassa: 600 em 60 dias = 10/dia; alvo 300 - estoque 300 - carteira 10 = nada a comprar; cobertura 30 dias',
  [por['100'].mediaDia, por['100'].coberturaDias, por['100'].sugestao, por['100'].flags.comprar, por['100'].flags.chegando], [10, 30, 0, false, true]);
eq('piso X: 2/dia, alvo 60 - estoque 8 - carteira 120 - faturado 100 < 0: nada a comprar, chegando, cobertura 4 dias, variacao do estoque',
  [por['200'].sugestao, por['200'].flags.chegando, por['200'].coberturaDias, por['200'].estoqueAnterior, por['200'].recebido.em], [0, true, 4, 20, '2026-10-14']);
eq('piso novo: 0,5/dia, alvo 15 - estoque 0 - faturado 12 = 3 a comprar; sem cadastro; fornecedor vem da nota',
  [por['400'].sugestao, por['400'].flags.comprar, por['400'].custoDe, por['400'].fornecedor, por['400'].valorSugestao], [3, true, null, 'CERAMICA X', null]);
eq('asterisco: nunca sugere; baixo giro com valor parado (50 x 10)', [por['300'].sugestao, por['300'].flags.baixoGiro, por['300'].valorParado], [0, true, 500]);
{
  // 1 por dia (60 em 60 dias), hoje 23/10: 180 dias de estoque = 180.
  const giro = (p, mv, par) => { const l = N.calcularRadar({ produtos: { 1: Object.assign({ n: 'P', e: '77', v: 60, t: 9, c: 10, q: 0 }, p) }, periodoDias: 60, movimentos: mv || {}, parametros: par || {}, hoje: '2026-10-23' })[0]; return [l.flags.baixoGiro, l.estoqueAntigo, l.valorParado]; };
  const nt = (em, qtd, recebida) => ({ chave: em, qtd, em, recebida });
  eq('baixo giro: estoque para mais de 180 dias entra, 180 em ponto nao, e a venda alta nao livra', [giro({ q: 181 }), giro({ q: 180 }), giro({ v: 6000, q: 18001 })[0]], [[true, 181, 1810], [false, 180, 1800], true]);
  eq('baixo giro: sem venda entra com qualquer estoque; zerado nao', [giro({ v: 0, q: 2 })[0], giro({ v: 0, q: 0 })[0], giro({ v: -3, q: 5 })[0]], [true, false, true]);
  eq('baixo giro: carga que acabou de chegar nao conta, nem no valor', [giro({ v: 0, q: 500, ud: '2026-10-20', uq: 500 }), giro({ v: 0, q: 500, ud: '2026-10-20', uq: 480 }), giro({ v: 0, q: 500, ud: '2026-08-23', uq: 500 })[0]], [[false, 0, 0], [true, 20, 200], true]);
  eq('baixo giro: compra pequena recente nao esconde o estoque velho; varias notas recentes somam; nota que nao entrou nao conta',
    [giro({ q: 5000, ud: '2026-10-22', uq: 100 })[0], giro({ q: 1000, ud: '2026-10-22', uq: 100 }, { 77: { notas: [nt('2026-10-22', 100, true), nt('2026-09-10', 800, true), nt('2026-07-01', 300, true)] } }), giro({ q: 300 }, { 77: { notas: [nt('2026-10-22', 300, false)] } })[0]], [true, [false, 100, 1000], true]);
  eq('baixo giro: os dois prazos sao parametros', [giro({ q: 100 }, {}, { baixoGiroDias: 90 })[0], giro({ v: 0, q: 50, ud: '2026-10-01', uq: 50 }, {}, { baixoGiroCarencia: 0 })[0]], [true, true]);
}
eq('sem vendas no periodo e com estoque: cobertura sem numero (null)', por['300'].coberturaDias, null);
eq('contagem', (c => [c.comprar, c.chegando, c.carteira, c.faturado, c.baixoGiro, c.pedidoAntigo, c.valorParado, c.todos])(N.contar(linhas)), [1, 3, 1, 2, 1, 0, 500, 5]);
// Carteira viva x entregue x antiga
{
  const movR = { '7899000000011': { faturado: null, recebido: { qtd: 100, em: '2026-10-20', fornecedor: 'X', numero: '1' } } };
  const cartR = { '200': { qtd: 50, em: '2026-10-15', fornecedor: 'F1', cotacoes: 1 }, '100': { qtd: 10, em: '2026-06-01', fornecedor: 'F1', cotacoes: 1 } };
  const r = N.calcularRadar(Object.assign({}, base, { carteira: cartR, movimentos: movR }));
  const q = {}; r.forEach(l => { q[l.codigo] = l; });
  eq('pedido com recebimento depois dele conta como entregue: fora de Chegando, nao desconta da compra',
    [q['200'].carteira.entregue, q['200'].flags.carteira, q['200'].flags.chegando], [true, false, false]);
  eq('pedido sem nota ha mais de 60 dias e antigo: fora de Chegando; argamassa volta a precisar de compra (alvo 300 - estoque 300 = 0, mas sem a carteira)',
    [q['100'].carteira.velho, q['100'].flags.chegando, q['100'].sugestao], [true, false, 0]);
  eq('aba Pedido antigo: so o pedido velho, com os dias e as cotacoes de origem, do mais velho para o mais novo',
    [N.filtrar(r, { aba: 'pedidoAntigo' }).map(l => l.codigo), q['100'].carteira.dias, N.contar(r).pedidoAntigo,
     N.ordenar([{ carteira: { em: '2026-07-01' } }, { carteira: { em: '2026-05-01' } }], 'pedidoAntigo').map(l => l.carteira.em)],
    [['100'], 144, 1, ['2026-05-01', '2026-07-01']]);
  const movF = { '7899000000011': { faturado: { qtd: 100, em: '2026-10-20', fornecedor: 'X', numero: '1' }, recebido: null } };
  const rf = N.calcularRadar(Object.assign({}, base, { carteira: { '200': { qtd: 50, em: '2026-06-01', fornecedor: 'F1', cotacoes: 1 } }, movimentos: movF })).find(l => l.codigo === '200');
  eq('pedido com nota faturada depois dele: nao e antigo, sai da carteira (a nota ja conta no faturado), segue em Chegando',
    [rf.carteira.faturada, rf.carteira.velho, rf.flags.pedidoAntigo, rf.flags.carteira, rf.flags.faturado, rf.flags.chegando], [true, false, false, false, true, true]);
  // Pedido faturado em parte: a NF parcial e' posterior ao pedido, mas o
  // que faltou vir (restante) nao pode sair da carteira por causa dela.
  const cartP = { '200': { qtd: 30, restante: 30, em: '2026-10-01', fornecedor: 'F1', cotacoes: 1, ids: ['c1'] } };
  const rpF = N.calcularRadar(Object.assign({}, base, { carteira: cartP, movimentos: { '7899000000011': { faturado: { qtd: 70, em: '2026-10-10', fornecedor: 'X', numero: '1' }, recebido: null } } })).find(l => l.codigo === '200');
  eq('pedido parcial: o restante (30) fica em carteira mesmo com a NF parcial faturada depois do pedido; alvo 60 - estoque 8 - 30 - faturado 70 < 0',
    [rpF.flags.carteira, rpF.flags.faturado, rpF.carteira.faturada, rpF.sugestao], [true, true, true, 0]);
  const rpR = N.calcularRadar(Object.assign({}, base, { carteira: cartP, movimentos: { '7899000000011': { faturado: null, recebido: { qtd: 70, em: '2026-10-12', fornecedor: 'X', numero: '1' } } }, parametros: { coberturaDias: 90 } })).find(l => l.codigo === '200');
  eq('pedido parcial ja recebido em parte: o restante continua descontando da compra (alvo 180 - 8 - 30 = 142)', [rpR.flags.carteira, rpR.carteira.entregue, rpR.sugestao], [true, true, 142]);
  const rpM = N.calcularRadar(Object.assign({}, base, { carteira: { '200': { qtd: 80, restante: 30, em: '2026-10-01', fornecedor: 'F1', cotacoes: 2, ids: ['c1', 'c2'] } }, movimentos: { '7899000000011': { faturado: { qtd: 70, em: '2026-10-10', fornecedor: 'X', numero: '1' }, recebido: null } }, parametros: { coberturaDias: 90 } })).find(l => l.codigo === '200');
  eq('misto: o pedido inteiro (50) sai pela nota faturada depois dele, o restante parcial (30) fica: 180 - 8 - 30 - 70 = 72', rpM.sugestao, 72);
  eq('o prazo de pedido antigo e parametro', N.calcularRadar(Object.assign({}, base, { carteira: cartR, movimentos: movR, parametros: { coberturaDias: 30, pedidoVelhoDias: 400 } })).find(l => l.codigo === '100').carteira.velho, false);
  eq('abas: so carteira (o piso X tem nota faturada depois do pedido, saiu da carteira) e so faturado', [N.filtrar(linhas, { aba: 'carteira' }).map(l => l.codigo), N.filtrar(linhas, { aba: 'faturado' }).map(l => l.codigo)], [['100'], ['200', '400']]);
}
eq('compra minima corta a sugestao pequena', N.calcularRadar(Object.assign({}, base, { parametros: { coberturaDias: 30, compraMinima: 5 } })).find(l => l.codigo === '400').sugestao, 0);
eq('cobertura maior sugere mais: 90 dias para a argamassa = 900 - 300 - 10 = 590', N.calcularRadar(Object.assign({}, base, { parametros: { coberturaDias: 90 } })).find(l => l.codigo === '100').sugestao, 590);
// Sem as notas no caminho a marca manual vale; com faturado/carteira ela e' superada.
const comPedido = N.calcularRadar(Object.assign({}, base, { movimentos: {}, pedidos: { '400': { qtd: 5, em: '2026-10-20', ref: 'x' }, '500': { qtd: 1, em: '2026-07-01' } } }));
eq('pedido feito a mao tira da fila (e expira depois de 60 dias); faturado supera a marca',
  [comPedido.find(l => l.codigo === '400').flags.comprar, comPedido.find(l => l.codigo === '400').flags.pedidoFeito, comPedido.find(l => l.codigo === '500').flags.pedidoFeito,
   N.calcularRadar(Object.assign({}, base, { pedidos: { '400': { qtd: 5, em: '2026-10-20' } } })).find(l => l.codigo === '400').flags.pedidoFeito], [false, true, false, false]);
eq('filtro por aba, fornecedor e busca',
  [N.filtrar(linhas, { aba: 'comprar' }).map(l => l.codigo), N.filtrar(linhas, { aba: 'todos', fornecedor: 'CERAMICA X' }).length, N.filtrar(linhas, { termos: ['argamassa'] }).map(l => l.codigo)],
  [['400'], 3, ['100']]);
eq('ordem: comprar por valor sugerido; baixo giro por valor parado; resto por cobertura',
  [N.ordenar(N.filtrar(linhas, { aba: 'comprar' }), 'comprar')[0].codigo, N.ordenar(linhas, 'todos')[0].codigo, N.ordenar(N.filtrar(linhas, { aba: 'baixoGiro' }), 'baixoGiro')[0].codigo], ['400', '400', '300']);
eq('por fornecedor: valor somado, sem cadastro agrupado',
  N.porFornecedor(N.filtrar(linhas, { aba: 'comprar' })).map(g => g.fornecedor + ':' + g.itens + ':' + g.valor), ['CERAMICA X:1:0']);
eq('por fornecedor: sem fornecedor no relatorio e sem nota vai para o grupo proprio',
  N.porFornecedor([{ fornecedor: '', valorSugestao: 10 }, { fornecedor: 'F', valorSugestao: 5 }]).map(g => g.fornecedor + ':' + g.valor), ['Sem fornecedor:10', 'F:5']);
eq('planilha: uma linha por produto com as datas', (r => [r.length, r[0]['Pedido em'], r[1]['Recebido em']])(N.linhasExcel([por['100'], por['200']])), [2, '2026-10-01', '2026-10-14']);

// ── Relatorio "Produtos a Comprar" (completo) ─────────────────
{
  const cabC = ['Fornecedor', 'Ordem_Classe', 'Data_Inicial', 'Data_Final', 'Codigo', 'Nome', 'Codigo Barras', 'Qtde. Últ. Compra', 'Últ. Compra', 'Estoque', 'Vendas', 'V. Mensal', 'Sugestão', 'Pedido', 'C. NF-e', 'Total', 'Qtd. Vendas Feitas'];
  const mC = [cabC,
    ['CERAMICA X', 10000, '22/08/2026', '22/10/2026', '200', 'PISO X 60X60', '7899000000011', 100, '15/09/2026', 8, 120, 60, 52, null, 25, 1300, 12],
    ['DO MESTRE', 10020, '22/08/2026', '22/10/2026', '100', 'ARGAMASSA AC-1', '0700371770037', 500, '01/10/2026', 300, 600, 300, 0, null, 20, 0, 40],
    ['FORN GRANDE', 10002, '22/08/2026', '22/10/2026', '700', 'PORC 1 PEDIDO SO', '7899000000042', 50, '02/02/2026', 0, 400, 200, 200, null, 30, 6000, 1],
    ['FORN Z', 10007, '22/08/2026', '22/10/2026', '800', 'TINTA', '7899000000011', null, null, 2, 10, 5, 3, null, 9, 27, 5]
  ];
  const lC = N.lerPlanilhaVendas(mC);
  eq('relatorio completo: periodo lido das colunas (62 dias), fornecedor, classe, custo, ultima compra e vendas feitas',
    [lC.completo, lC.periodo, lC.itens[0].fornecedor, lC.itens[0].classe, lC.itens[0].custo, lC.itens[0].ultimaCompra, lC.itens[0].transacoes, lC.itens[3].ultimaCompra],
    [true, { ini: '2026-08-22', fim: '2026-10-22', dias: 62 }, 'CERAMICA X', '10000', 25, { em: '2026-09-15', qtd: 100, preco: 25 }, 12, null]);
  const docC = N.resumoVendas(lC.itens, '2026-10-23', 60, null, lC.periodo);
  eq('resumo completo: campos compactos e periodo do relatorio', [docC.periodoDias, docC.periodoIni, docC.produtos['200']], [62, '2026-08-22', { n: 'PISO X 60X60', e: '7899000000011', v: 120, r: 0, q: 8, f: 'CERAMICA X', k: '10000', c: 25, t: 12, ud: '2026-09-15', uq: 100 }]);
  const lin = N.calcularRadar({ produtos: docC.produtos, periodoDias: docC.periodoDias, fichas: { '100': { fornecedor: 'FICHA', custo: 99, venda: 30 } }, carteira: {}, movimentos: mov, parametros: { coberturaDias: 30, compraMinima: 1, minVendasFeitas: 3 }, hoje: '2026-10-23' });
  const pc = {}; lin.forEach(l => { pc[l.codigo] = l; });
  eq('fornecedor e custo vem do relatorio (a ficha so completa o preco de venda)', [pc['100'].fornecedor, pc['100'].custo, pc['100'].custoDe, pc['100'].venda], ['DO MESTRE', 20, 'última compra', 30]);
  eq('venda concentrada (1 venda feita): sugestao vai para Conferir, fora do Comprar', [pc['700'].concentrada, pc['700'].flags.comprar, pc['700'].flags.conferir, pc['700'].sugestao > 0], [true, false, true, true]);
  eq('barras repetido em dois produtos: nenhum ganha faturado/recebido, e a linha avisa', [pc['200'].eanRepetido, pc['200'].faturado, pc['800'].eanRepetido, pc['200'].flags.chegando], [true, null, true, false]);
  eq('ultima compra na linha', pc['200'].ultimaCompra, { em: '2026-09-15', qtd: 100, preco: 25 });
  eq('contagem separa comprar de conferir', (c => [c.comprar, c.conferir])(N.contar(lin)), [2, 1]);
  eq('pisos pela classe do relatorio entram no catalogo do Etiquetas (10000/10016/10002), tinta nao',
    (r => [r.novos, Object.keys(JSON.parse(r.doc.porCodigoJson)).sort()])(N.pisosParaEtiquetas(lC.itens, null, new Set(), '2026-10-23')), [2, ['200', '700']]);
}

// ── Cotacao x NF-e: status automatico ────────────────────────
{
  const cot = { id: 'c1', fornecedor: 'CERAMICA X LTDA', data: ts(2026, 10, 1), chavesNfe: [], itens: [
    { codigo: '200', codigoRecebido: 'FX-200', produto: 'PISO X 60X60', quantidadeEsperada: 100, status: 'pedido', pedidoEm: '2026-10-05' },
    { codigo: '201', codigoRecebido: '', produto: 'PISO Y 60X60', quantidadeEsperada: 50, status: 'pedido', pedidoEm: '2026-10-05' },
    { codigo: '202', codigoRecebido: '', produto: 'REVEST 33X60 LISO', quantidadeEsperada: 20, status: 'negociacao' },
    { codigo: '203', codigoRecebido: '', produto: 'OUTRA COISA', quantidadeEsperada: 5, status: 'pedido', pedidoEm: '2026-10-05' },
    { codigo: '204', codigoRecebido: 'FX-204', produto: 'JA RECEBIDO', quantidadeEsperada: 5, status: 'recebido', chaveNfe: 'OLD' }
  ] };
  const notasDocs = [
    { chave: 'N1', numero: '48157', dataEmissao: '2026-10-19', nomeEmitente: 'CERAMICA X LTDA.', itens: [
      { codigo: 'FX-200', ean: '7899000000011', descricao: 'PISO X 60X60 A', qtd: 100 },
      { codigo: 'Z', ean: '7899000000012', descricao: 'PISO Y 60X60 B', qtd: 50 },
      { codigo: 'Q', ean: '', descricao: 'REVEST 33X60 LISO BRANCO', qtd: 20 }] },
    { chave: 'N0', numero: '1', dataEmissao: '2026-09-01', nomeEmitente: 'CERAMICA X LTDA.', itens: [{ codigo: 'FX-200', ean: '7899000000011', descricao: 'PISO X 60X60 A', qtd: 999 }] },
    { chave: 'N2', numero: '2', dataEmissao: '2026-10-20', nomeEmitente: 'CERAMICA CAPRI', itens: [{ codigo: 'FX-200', ean: '7899000000011', descricao: 'PISO X 60X60 A', qtd: 7 }] }
  ];
  const estado = { N1: { noSistema: false } };
  const r = N.casarCotacaoComNotas(cot, notasDocs, estado, { '201': '7899000000012' }, '2026-10-23');
  eq('nomes compativeis: mesmo fornecedor com sufixo, outro fornecedor nao', [N.nomesCompativeis('CERAMICA X LTDA', 'CERAMICA X LTDA.'), N.nomesCompativeis('CERAMICA X', 'CERAMICA CAPRI')], [true, false]);
  eq('casa pelo codigo do fornecedor, pelas barras e pelo nome unico; outro fornecedor e nota anterior ao pedido ficam fora',
    r.itens.map(i => (i.status || '') + ':' + (i.numeroNfe || '-') + ':' + (i.casadoPor || '-')),
    ['transito:48157:código do fornecedor', 'transito:48157:código de barras', 'transito:48157:nome', 'pedido:-:-', 'recebido:-:-']);
  eq('faturadoEm e a emissao; negociacao que ganhou nota recebe pedidoEm da cotacao; a nota fica vinculada',
    [r.itens[0].faturadoEm, r.itens[0].qtdNfe, r.itens[2].pedidoEm, r.chavesNfe, r.mudou], ['2026-10-19', 100, '2026-10-01', ['N1'], true]);
  const r2 = N.casarCotacaoComNotas(Object.assign({}, cot, { itens: r.itens, chavesNfe: r.chavesNfe }), notasDocs, { N1: { noSistema: true, noSistemaEm: '2026-10-22' } }, {}, '2026-10-23');
  eq('a nota entrou no ERP: itens viram recebido com a data; nada e regravado sem mudanca depois',
    [r2.itens[0].status, r2.itens[0].recebidoEm, r2.mudou, N.casarCotacaoComNotas(Object.assign({}, cot, { itens: r2.itens, chavesNfe: r2.chavesNfe }), notasDocs, { N1: { noSistema: true, noSistemaEm: '2026-10-22' } }, {}, '2026-10-23').mudou],
    ['recebido', '2026-10-22', true, false]);
  eq('status nunca anda para tras (recebido manual continua recebido)', N.casarCotacaoComNotas({ fornecedor: 'CERAMICA X', data: ts(2026, 10, 1), itens: [{ codigo: '1', codigoRecebido: 'FX-200', produto: 'x', status: 'recebido' }] }, notasDocs, estado, {}, '2026-10-23').itens[0].status, 'recebido');
  // Faturamento parcial em duas notas, preco da nota e alertas
  const cotP = { fornecedor: 'CERAMICA X', data: ts(2026, 10, 1), itens: [
    { codigo: '300', codigoRecebido: 'FX-300', produto: 'PISO P', quantidadeEsperada: 100, precoRecebido: 10, status: 'pedido', pedidoEm: '2026-08-01' },
    { codigo: '301', codigoRecebido: 'FX-301', produto: 'PISO Q', quantidadeEsperada: 10, precoEsperado: 20, status: 'pedido', pedidoEm: '2026-08-01' }] };
  const notasP = [
    { chave: 'P1', numero: '11', dataEmissao: '2026-10-10', nomeEmitente: 'CERAMICA X', itens: [{ codigo: 'FX-300', qtd: 40, vUnit: 11 }] },
    { chave: 'P2', numero: '12', dataEmissao: '2026-10-15', nomeEmitente: 'CERAMICA X', itens: [{ codigo: 'FX-300', qtd: 30, vUnit: 11 }] }
  ];
  const rp = N.casarCotacaoComNotas(cotP, notasP, { P1: { noSistema: true, noSistemaEm: '2026-10-12' } }, {}, '2026-10-23');
  eq('parcial: soma as notas (70 de 100), fica em transito mesmo com uma recebida, guarda as duas NF e o preco da nota',
    [rp.itens[0].status, rp.itens[0].qtdNfe, rp.itens[0].parcial, rp.itens[0].notasNfe.map(x => x.numero), rp.itens[0].precoNfe, rp.chavesNfe.slice().sort()],
    ['transito', 70, { faturado: 70, pedido: 100 }, ['12', '11'], 11, ['P1', 'P2']]);
  eq('carteira: o que faltou faturar continua em carteira (30, marcado como restante), e o pedido sem nota inteiro (10, restante 0)',
    (c => [c['300'].qtd, c['300'].restante, c['301'].qtd, c['301'].restante])(N.carteira([Object.assign({}, cotP, { itens: rp.itens })])), [30, 30, 10, 0]);
  eq('preco da NF contra o cotado: +10%', Math.round(N.diferencaPrecoNfe(rp.itens[0]) * 1000) / 1000, 0.1);
  eq('alertas: pedido sem nota ha mais de 60 dias, 1 parcial, 1 preco acima',
    N.alertasDaCotacao(Object.assign({}, cotP, { itens: rp.itens }), '2026-10-23', 60), { semNota: { itens: 1, dias: 83 }, parciais: 1, precoAcima: 1, precoAbaixo: 0 });
  const rp2 = N.casarCotacaoComNotas(Object.assign({}, cotP, { itens: rp.itens, chavesNfe: rp.chavesNfe }), notasP.concat([{ chave: 'P3', numero: '13', dataEmissao: '2026-10-20', nomeEmitente: 'CERAMICA X', itens: [{ codigo: 'FX-300', qtd: 30, vUnit: 11 }] }]), { P1: { noSistema: true }, P2: { noSistema: true }, P3: { noSistema: true, noSistemaEm: '2026-10-22' } }, {}, '2026-10-23');
  eq('terceira nota completa o pedido e tudo recebido: fecha como recebido na ultima entrada', [rp2.itens[0].status, rp2.itens[0].parcial, rp2.itens[0].recebidoEm, rp2.itens[0].qtdNfe], ['recebido', null, '2026-10-22', 100]);

  const pf = N.pedidoFeitoNaCotacao({ itens: [{ status: 'negociacao' }, { status: 'pedido' }, { status: 'transito' }] }, '2026-10-23');
  eq('pedido feito: negociacao vira pedido com a data; pedido sem data ganha a data; o resto fica', pf.map(i => i.status + ':' + (i.pedidoEm || '-')), ['pedido:2026-10-23', 'pedido:2026-10-23', 'transito:-']);
  eq('pedido feito sem nada a mudar devolve null', N.pedidoFeitoNaCotacao({ itens: [{ status: 'transito' }] }, '2026-10-23'), null);
}

// ── Desvincular que "pega" e a nota que nao fecha duas cotacoes ──
{
  const notaX = (chave, numero, em, qtd) => ({ chave, numero, dataEmissao: em, nomeEmitente: 'CERAMICA X LTDA', itens: [{ codigo: 'FX-1', qtd, vUnit: 10 }] });
  const cotX = (id, em, status) => ({ id, fornecedor: 'CERAMICA X', data: em, chavesNfe: [], itens: [
    { codigo: '1', codigoRecebido: 'FX-1', produto: 'PISO A 60X60', quantidadeEsperada: 100, status, pedidoEm: status === 'negociacao' ? null : em }] });
  const aplicar = (rs) => rs.map(x => Object.assign({}, x.cotacao, { itens: x.resultado.itens, chavesNfe: x.resultado.chavesNfe }));
  const resumo = (rs, id) => (x => (x.resultado.itens[0].status || '') + ':' + (x.resultado.itens[0].numeroNfe || '-') + ':' + (x.resultado.itens[0].qtdNfe || 0))(rs.filter(x => x.cotacao.id === id)[0]);

  // Desvinculo manual: a nota vai para as recusadas e o item esquece o casamento.
  const cot = cotX('c1', '2026-10-01', 'pedido');
  const n1 = [notaX('N1', '10', '2026-10-05', 100)];
  const estadoN1 = { N1: { noSistema: true, noSistemaEm: '2026-10-08' } };
  const r1 = N.casarCotacaoComNotas(cot, n1, estadoN1, {}, '2026-10-10');
  const desv = N.desvincularNota(Object.assign({}, cot, { itens: r1.itens, chavesNfe: r1.chavesNfe }), 'N1');
  eq('desvincular: sai dos vinculos, entra nas recusadas, o item volta a pedido sem nenhum campo da nota',
    [r1.itens[0].status, desv.chavesNfe, desv.chavesNfeRecusadas, desv.itens[0].status, desv.itens[0].chaveNfe, desv.itens[0].notasNfe, desv.itens[0].recebidoEm, desv.itens[0].pedidoEm],
    ['recebido', [], ['N1'], 'pedido', null, null, null, '2026-10-01']);
  const r2 = N.casarCotacaoComNotas(Object.assign({}, cot, desv), n1, estadoN1, {}, '2026-10-11');
  eq('nota recusada nao e oferecida de novo: a sincronizacao seguinte nao recasa nem regrava',
    [r2.itens[0].status, r2.chavesNfe, r2.mudou], ['pedido', [], false]);
  eq('item que nao usava a nota fica intacto no desvinculo',
    N.desvincularNota({ itens: [{ codigo: '9', status: 'recebido', chaveNfe: 'OUTRA' }], chavesNfe: ['OUTRA', 'N1'] }, 'N1'),
    { itens: [{ codigo: '9', status: 'recebido', chaveNfe: 'OUTRA' }], chavesNfe: ['OUTRA'], chavesNfeRecusadas: ['N1'] });
  eq('vincular na mao uma nota recusada desfaz a recusa', N.vincularNota(Object.assign({}, cot, desv), 'N1'), { chavesNfe: ['N1'], chavesNfeRecusadas: [] });

  // Recompra: duas cotacoes abertas do mesmo produto e UMA nota de 100.
  const A = cotX('A', '2026-09-01', 'pedido'), B = cotX('B', '2026-10-20', 'pedido');
  const n2 = [notaX('N2', '20', '2026-10-25', 100)];
  const rs = N.casarCotacoesComNotas([A, B], n2, {}, {}, '2026-10-26');
  eq('uma nota de 100 nao fecha duas cotacoes: fica com o pedido mais recente, o antigo segue em carteira',
    [resumo(rs, 'A'), resumo(rs, 'B')], ['pedido:-:0', 'transito:20:100']);
  const rsDepois = N.casarCotacoesComNotas(aplicar(rs), n2, {}, {}, '2026-10-27');
  eq('rodar de novo nao muda nada (quem ja tem a nota continua com ela)', rsDepois.map(x => x.resultado.mudou), [false, false]);
  // Cotacao mais nova que aparece depois nao toma a nota de quem ja' a tinha.
  const Cnova = cotX('C', '2026-10-24', 'pedido');
  const rs3 = N.casarCotacoesComNotas(aplicar(rs).concat([Cnova]), n2, {}, {}, '2026-10-27');
  eq('quem chega depois nao tira a nota de quem ja estava casado', [resumo(rs3, 'B'), resumo(rs3, 'C')], ['transito:20:100', 'pedido:-:0']);
  // Cotacao que e' so' orcamento (negociacao) nao passa na frente de pedido de verdade.
  const orc = cotX('O', '2026-10-22', 'negociacao');
  const rs4 = N.casarCotacoesComNotas([orc, B], n2, {}, {}, '2026-10-26');
  eq('orcamento mais novo nao toma a nota do pedido de verdade', [resumo(rs4, 'O'), resumo(rs4, 'B')], ['negociacao:-:0', 'transito:20:100']);
  // O fornecedor juntou dois pedidos numa linha de 200: cada cotacao leva os seus 100.
  const rs5 = N.casarCotacoesComNotas([A, B], [notaX('N3', '30', '2026-10-25', 200)], {}, {}, '2026-10-26');
  eq('linha de nota que cobre dois pedidos atende os dois (100 para cada), sem parcial',
    [resumo(rs5, 'A'), resumo(rs5, 'B'), rs5.map(x => x.resultado.itens[0].parcial)], ['transito:30:100', 'transito:30:100', [null, null]]);
  // (30/12/2026: a quantidade gravada e' a ATRIBUIDA ao item — a cotacao
  // que casava primeiro ficava com qtdNfe 200 para um pedido de 100.)
  eq('quantidade gravada nunca passa do pedido quando a linha cobre dois (notasNfe e qtdNfe)',
    rs5.map(x => [x.resultado.itens[0].qtdNfe, x.resultado.itens[0].notasNfe.map(n => n.qtd)]), [[100, [100]], [100, [100]]]);
  eq('rodar de novo sobre a linha de 200 nao muda nada',
    N.casarCotacoesComNotas(aplicar(rs5), [notaX('N3', '30', '2026-10-25', 200)], {}, {}, '2026-10-27').map(x => x.resultado.mudou), [false, false]);
  // Dado antigo (gravado com a linha inteira) se corrige sozinho na sincronizacao seguinte.
  const velho200 = aplicar(rs5).map(c => c.id === 'B' ? Object.assign({}, c, { itens: [Object.assign({}, c.itens[0], { qtdNfe: 200, notasNfe: [Object.assign({}, c.itens[0].notasNfe[0], { qtd: 200 })] })] }) : c);
  eq('cotacao gravada com a linha inteira (200) volta para os 100 dela',
    (r => [resumo(r, 'A'), resumo(r, 'B')])(N.casarCotacoesComNotas(velho200, [notaX('N3', '30', '2026-10-25', 200)], {}, {}, '2026-10-27')), ['transito:30:100', 'transito:30:100']);
  // Sobrou so' parte da linha: a segunda cotacao fica com faturamento parcial.
  const rs6 = N.casarCotacoesComNotas([A, B], [notaX('N4', '40', '2026-10-25', 160)], {}, {}, '2026-10-26');
  eq('sobra de 60 numa linha de 160: a cotacao seguinte fica parcial (60 de 100), nao fechada',
    rs6.filter(x => x.cotacao.id === 'A')[0].resultado.itens[0].parcial, { faturado: 60, pedido: 100 });
  eq('sem o controle de consumo (uma cotacao sozinha) nada muda: usos so descreve o que ela passou a usar',
    N.casarCotacaoComNotas(B, n2, {}, {}, '2026-10-26').usos, [{ chave: 'N2', i: 0, qtd: 100 }]);
}

// ── Status do item: a regra do pedidoEm num lugar so' ────────
{
  const st = (it) => it.status + ':' + (it.pedidoEm || '-');
  eq('negociacao -> pedido: data de hoje, mesmo com data de pedido antigo sobrando',
    st(N.mudarStatusItem({ status: 'negociacao', pedidoEm: '2026-08-01' }, 'pedido', '2026-11-11')), 'pedido:2026-11-11');
  eq('pedido sem data ganha a de hoje; pedido com data mantem',
    [st(N.mudarStatusItem({ status: 'pedido' }, 'pedido', '2026-11-11')), st(N.mudarStatusItem({ status: 'pedido', pedidoEm: '2026-10-01' }, 'pedido', '2026-11-11'))],
    ['pedido:2026-11-11', 'pedido:2026-10-01']);
  eq('transito -> pedido (rebaixado na mao) mantem a data do pedido; voltar a negociacao apaga a data',
    [st(N.mudarStatusItem({ status: 'transito', pedidoEm: '2026-10-01' }, 'pedido', '2026-11-11')), st(N.mudarStatusItem({ status: 'pedido', pedidoEm: '2026-10-01' }, 'negociacao', '2026-11-11'))],
    ['pedido:2026-10-01', 'negociacao:-']);
  eq('"todos faturado" so avanca: recebido continua recebido, negociacao e pedido viram transito',
    ['recebido', 'pedido', 'negociacao', undefined].map(s => N.mudarStatusItem({ status: s }, 'transito', '2026-11-11', { soAvancar: true }).status),
    ['recebido', 'transito', 'transito', 'transito']);
  eq('status desconhecido nao muda nada; o item original nao e alterado',
    (orig => [N.mudarStatusItem(orig, 'banana', '2026-11-11').status, N.mudarStatusItem(orig, 'recebido', '2026-11-11').status, orig.status])({ status: 'pedido', pedidoEm: '2026-10-01' }),
    ['pedido', 'recebido', 'pedido']);
}

// ── Gravar sem apagar a edicao dos outros ────────────────────
{
  const base = [
    { codigo: '1', produto: 'PISO A', precoRecebido: 10, status: 'pedido', pedidoEm: '2026-10-01', chaveNfe: null },
    { codigo: '2', produto: 'PISO B', precoRecebido: 20, status: 'negociacao' },
    { codigo: '3', produto: 'PISO C', precoRecebido: 30, status: 'negociacao' }];
  eq('acha o item pela posicao, e pelo codigo+nome quando a lista mudou de ordem; item que saiu = -1',
    [N.indiceDoItem(base, base[1], 1), N.indiceDoItem([base[2], base[1]], base[1], 1), N.indiceDoItem([base[0]], base[2], 2), N.indiceDoItem(base, { codigo: '2', produto: 'OUTRO NOME' }, 0)],
    [1, 1, -1, 1]);
  // Na tela: mudou o preco do item 2 e removeu o item 3. No banco, no meio
  // tempo: a nota avancou o item 1 e outro computador acrescentou o item 4.
  const editados = [Object.assign({}, base[0]), Object.assign({}, base[1], { precoRecebido: 22 })];
  const frescos = [
    Object.assign({}, base[0], { status: 'transito', chaveNfe: 'N1', numeroNfe: '10' }),
    Object.assign({}, base[1], { precoEsperado: 19 }),
    base[2],
    { codigo: '4', produto: 'PISO D', precoRecebido: 40, status: 'negociacao' }];
  const m = N.mesclarEdicao(base, editados, [0, 1], frescos);
  eq('edicao x banco: o que a tela nao tocou vale o do banco (status da nota), o que tocou vale o da tela, removido sai, item novo do banco fica',
    m.map(i => [i.codigo, i.status, i.precoRecebido, i.chaveNfe || null, i.precoEsperado || null]),
    [['1', 'transito', 10, 'N1', null], ['2', 'negociacao', 22, null, 19], ['4', 'negociacao', 40, null, null]]);
  eq('item criado na tela (sem origem) entra como esta; status mexido na tela vence o do banco',
    N.mesclarEdicao(base, [Object.assign({}, base[0], { status: 'recebido' }), { codigo: '9', produto: 'NOVO', status: 'negociacao' }], [0, -1], frescos.slice(0, 1)).map(i => i.codigo + ':' + i.status),
    ['1:recebido', '9:negociacao']);
}

// ── Periodo das vendas: do relatorio quando ele traz, do campo quando nao ──
eq('relatorio completo (com datas) manda no periodo; o simples usa o campo, mesmo mudado depois de importar',
  [N.periodoDoRadar({ periodoDias: 62, periodoIni: '2026-08-22', periodoFim: '2026-10-22' }, { periodoDias: 30 }),
   N.periodoDoRadar({ periodoDias: 60, periodoIni: null, periodoFim: null }, { periodoDias: 30 }),
   N.periodoDoRadar({ periodoDias: 45 }, {}), N.periodoDoRadar(null, null)],
  [{ dias: 62, doRelatorio: true }, { dias: 30, doRelatorio: false }, { dias: 45, doRelatorio: false }, { dias: 60, doRelatorio: false }]);

// ── Etiquetas de carona ──────────────────────────────────────
const catalogo ={ porCodigo: { '200': { n: 'PISO X 60X60', e: '7899000000011', q: 20 }, '999': { n: 'OUTRO', e: '', q: 3 } }, geradoEm: '2026-10-09', qtd: 2 };
const eans = N.eansComNcm(itensDocs, ['6907']);
eq('eans com NCM 6907 nas notas', [...eans].sort(), ['7899000000011', '7899000000035']);
const novo = N.pisosParaEtiquetas(lido.itens, catalogo, eans, '2026-10-23');
eq('catalogo: quem ja esta ganha o estoque do dia; piso novo entra pela nota; argamassa e sem-barras ficam de fora',
  (m => [novo.atualizados, novo.novos, novo.doc.qtd, m['200'].q, m['400'], m['100'], m['999'].q, novo.doc.geradoEm])(JSON.parse(novo.doc.porCodigoJson)),
  [1, 1, 3, 20, { n: 'PISO NOVO 80X80', e: '7899000000035', q: 0 }, undefined, 3, '2026-10-23']);
// O catalogo sai como TEXTO JSON (porCodigoJson) — ver etiquetas-nucleo.js.
eq('catalogo gravado sem o mapa solto (um campo de texto so)', [typeof novo.doc.porCodigoJson, novo.doc.porCodigo], ['string', undefined]);
// Os dois nucleos leem e gravam o MESMO formato: o que o Radar grava o
// Etiquetas le, e o que o Etiquetas grava o Radar atualiza.
{
  const E = require('../etiquetas-nucleo.js');
  eq('o Etiquetas le o catalogo que o Radar gravou', E.expandirCatalogo(novo.doc).porCodigo['400'], { n: 'PISO NOVO 80X80', e: '7899000000035', q: 0 });
  const doEtq = E.montarCatalogo([{ codigo: '200', nome: 'PISO X 60X60', ean: '7899000000011', quantidade: 5, classe: 'Piso' }], '2026-10-20');
  eq('o Radar atualiza o catalogo que o Etiquetas gravou (formato novo)',
    (r => [r.atualizados, JSON.parse(r.doc.porCodigoJson)['200'].q])(N.pisosParaEtiquetas(lido.itens, doEtq, new Set(), '2026-10-23')), [1, 20]);
}

// ── Auditoria externa de 11/11/2026 ──────────────────────────
{
  const prod = { p1: { n: 'PISO P1', e: '7890000000017', v: 300, q: 0 } };
  const base = { produtos: prod, periodoDias: 30, parametros: { coberturaDias: 30, pedidoVelhoDias: 60, compraMinima: 0, minVendasFeitas: 0 }, movimentos: {}, hoje: '2026-11-11' };
  // codigo com letra minuscula: fichas vem em MAIUSCULAS do index.html, a carteira agora tambem
  const cotMin = [{ id: 'c1', fornecedor: 'F', itens: [{ codigo: 'p1', status: 'pedido', quantidadeEsperada: 100, pedidoEm: '2026-11-01' }] }];
  const lin = N.calcularRadar(Object.assign({}, base, { fichas: { P1: { fornecedor: 'F', custo: 10, venda: 20 } }, carteira: N.carteira(cotMin) }))[0];
  eq('codigo com minuscula acha a ficha (chave em maiusculas) e a propria carteira',
    [lin.venda, lin.carteira && lin.carteira.qtd, lin.flags.carteira], [20, 100, true]);
  eq('cotacao x NF-e: barras do produto achadas mesmo com a caixa do codigo diferente',
    N.casarCotacaoComNotas({ fornecedor: 'FORN X', itens: [{ codigo: 'AB1', produto: 'NOME QUE NAO CASA', status: 'pedido', pedidoEm: '2026-11-01', quantidadeEsperada: 5 }] },
      [{ chave: 'K1', numero: '1', dataEmissao: '2026-11-05', nomeEmitente: 'FORN X LTDA', itens: [{ codigo: 'zzz', ean: '7890000000024', descricao: 'OUTRA COISA', qtd: 5 }] }],
      {}, { ab1: '7890000000024' }, '2026-11-11').itens[0].status, 'transito');

  // restante de pedido parcial ENVELHECE (contado da ultima nota)
  const parcial = (faturadoEm) => N.calcularRadar(Object.assign({}, base, { fichas: {}, carteira: N.carteira([{ id: 'c2', fornecedor: 'F',
    itens: [{ codigo: 'p1', status: 'transito', pedidoEm: '2026-06-01', faturadoEm: faturadoEm, parcial: { pedido: 100, faturado: 40 } }] }]) }))[0];
  eq('restante de parcial com nota recente continua em carteira', [parcial('2026-10-20').flags.carteira, parcial('2026-10-20').flags.pedidoAntigo], [true, false]);
  eq('restante de parcial parado ha mais que o prazo sai da carteira e cai em Pedido antigo',
    [parcial('2026-07-01').flags.carteira, parcial('2026-07-01').flags.pedidoAntigo, parcial('2026-07-01').sugestao > 0], [false, true, true]);

  // dois pedidos do mesmo produto: a nota do antigo nao vale para o novo
  const dois = N.carteira([
    { id: 'velho', fornecedor: 'F', itens: [{ codigo: 'p1', status: 'pedido', quantidadeEsperada: 50, pedidoEm: '2026-10-01' }] },
    { id: 'novo', fornecedor: 'F', itens: [{ codigo: 'p1', status: 'pedido', quantidadeEsperada: 70, pedidoEm: '2026-11-05' }] }]);
  const movs = { '7890000000017': { faturado: { qtd: 50, em: '2026-10-20', fornecedor: 'F', numero: '9' }, recebido: null } };
  const l2 = N.calcularRadar(Object.assign({}, base, { fichas: {}, carteira: dois, movimentos: movs }))[0];
  eq('dois pedidos: o antigo virou a nota (sai da carteira), o novo continua pedido vivo — a sugestao desconta os 70 e os 50 faturados',
    [l2.flags.carteira, l2.flags.faturado, l2.sugestao], [true, true, 300 - 70 - 50]);

  // status rebaixado a' mao larga a nota e a sincronizacao nao a devolve
  const docs = [{ chave: 'N9', numero: '9', dataEmissao: '2026-11-03', nomeEmitente: 'FORN X LTDA', itens: [{ codigo: 'FX', ean: '', descricao: 'PISO Y', qtd: 10 }] }];
  const cot = { fornecedor: 'FORN X', itens: [{ codigo: '7', codigoRecebido: 'FX', produto: 'PISO Y', status: 'pedido', pedidoEm: '2026-11-01', quantidadeEsperada: 10 },
                                              { codigo: '8', codigoRecebido: 'FX', produto: 'PISO Y', status: 'pedido', pedidoEm: '2026-11-01', quantidadeEsperada: 10 }] };
  const casado = N.casarCotacaoComNotas(cot, docs, {}, {}, '2026-11-11');
  const rebaixado = N.mudarStatusItem(casado.itens[0], 'pedido', '2026-11-11');
  eq('rebaixar a mao: o item larga a nota (campos da NF limpos) e guarda a recusa',
    [rebaixado.status, rebaixado.chaveNfe, rebaixado.notasNfe, rebaixado.nfeRecusadas], ['pedido', null, null, ['N9']]);
  const depois = N.casarCotacaoComNotas({ fornecedor: 'FORN X', chavesNfe: casado.chavesNfe, itens: [rebaixado, casado.itens[1]] }, docs, {}, {}, '2026-11-11');
  eq('a sincronizacao seguinte NAO devolve o item rebaixado; o outro item da mesma nota continua casado',
    [depois.itens[0].status, depois.itens[1].status], ['pedido', 'transito']);
  eq('subir o status a mao nao larga nota nenhuma', N.mudarStatusItem(casado.itens[0], 'recebido', '2026-11-11').chaveNfe, 'N9');
  const revinc = N.vincularNota({ itens: [rebaixado], chavesNfe: [] }, 'N9');
  eq('vincular a nota de novo desfaz a recusa do item', [revinc.itens[0].nfeRecusadas, revinc.chavesNfe], [null, ['N9']]);

  // nota antiga (fora das carregadas) nao e' apagada pela 2a nota do parcial
  const itemParcial = { codigo: '7', codigoRecebido: 'FX', produto: 'PISO Y', status: 'transito', pedidoEm: '2026-05-01', quantidadeEsperada: 100,
    chaveNfe: 'VELHA', notasNfe: [{ chave: 'VELHA', numero: '1', em: '2026-05-10', qtd: 40, recebida: true }], qtdNfe: 40, parcial: { faturado: 40, pedido: 100 } };
  const r2 = N.casarCotacaoComNotas({ fornecedor: 'FORN X', chavesNfe: ['VELHA'], itens: [itemParcial] },
    [{ chave: 'NOVA', numero: '2', dataEmissao: '2026-11-03', nomeEmitente: 'FORN X LTDA', itens: [{ codigo: 'FX', descricao: 'PISO Y', qtd: 60 }] }],
    { NOVA: { noSistema: true, noSistemaEm: '2026-11-08' } }, {}, '2026-11-11').itens[0];
  eq('2a nota de um parcial soma com a 1a (que saiu da janela): 40 + 60 fecha o pedido como recebido',
    [r2.qtdNfe, r2.notasNfe.map(n => n.chave).sort(), r2.parcial, r2.status], [100, ['NOVA', 'VELHA'], null, 'recebido']);

  // catalogo do Etiquetas: o que veio agora corrige nome e barras; nota cancelada nao conta
  const cat0 = { porCodigoJson: JSON.stringify({ '5': { n: 'NOME VELHO', e: '111', q: 1 } }) };
  eq('catalogo: nome e barras corrigidos na planilha chegam ao catalogo',
    JSON.parse(N.pisosParaEtiquetas([{ codigo: '5', nome: 'NOME NOVO', ean: '222', estoque: 9 }], cat0, new Set(), '2026-11-11').doc.porCodigoJson)['5'], { n: 'NOME NOVO', e: '222', q: 9 });
  eq('catalogo: planilha sem barras nao apaga as que ja estavam',
    JSON.parse(N.pisosParaEtiquetas([{ codigo: '5', nome: '', ean: '', estoque: 9 }], cat0, new Set(), '2026-11-11').doc.porCodigoJson)['5'], { n: 'NOME VELHO', e: '111', q: 9 });
  const dN = [{ chave: 'C1', itens: [{ ncm: '69072300', ean: '333' }] }, { chave: 'C2', itens: [{ ncm: '69072300', ean: '444' }] }];
  eq('eans com NCM 6907: nota cancelada fica de fora', [...N.eansComNcm(dN, ['6907'], { C1: { status: 'cancelada' } })], ['444']);
}

// ── Dias zerado: media corrigida pela falta e aba Em falta (23/12/2026) ──
{
  const cab = ['Fornecedor', 'Data_Inicial', 'Data_Final', 'Codigo', 'Nome', 'Codigo Barras', 'Estoque', 'Vendas', 'C. NF-e', 'Qtd. Vendas Feitas', 'Preço Cartão', 'Dias Zerado', 'Zerado Há'];
  const lin = (cod, est, v, t, z, h, nome) => ['F', '23/09/2026', '22/12/2026', cod, nome || 'P' + cod, '9' + cod, est, v, 10, t, 50, z, h];
  const lidoZ = N.lerPlanilhaVendas([cab, lin('1', 0, 910, 50, 46, 5), lin('2', 0, 3, 3, 90, 90), lin('3', 0, 6, 3, 91, 91),
    lin('4', 0, 910, 2, 46, 5), lin('5', 100, 910, 50, 0, 0), lin('6', 0, 910, 50, 46, 0, '*FORA'), lin('7', 20, 910, 50, 46, 0)]);
  eq('le Dias Zerado e Zerado Ha (e Preco Cartao nao vira custo)', [lidoZ.itens[0].diasZerado, lidoZ.itens[0].zeradoHa, lidoZ.itens[0].custo, lidoZ.periodo.dias], [46, 5, 10, 91]);
  const docZ = N.resumoVendas(lidoZ.itens, '2026-12-23', 60, null, lidoZ.periodo);
  eq('zero dias nao ocupa espaco no resumo', [docZ.produtos['1'].z, docZ.produtos['1'].h, 'z' in docZ.produtos['5'], 'h' in docZ.produtos['5']], [46, 5, false, false]);
  const calc = (par) => { const m = {}; N.calcularRadar({ produtos: docZ.produtos, periodoDias: 91, parametros: par || {}, hoje: '2026-12-23' }).forEach(l => { m[l.codigo] = l; }); return m; };
  const z = calc();
  eq('46 de 91 dias zerado: divide pelos 45 com estoque (910/45), nao por 91', [Math.round(z['1'].mediaDia * 1000) / 1000, z['1'].mediaBruta, z['1'].corrigida, z['1'].sugestao], [20.222, 10, true, 607]);
  eq('1 dia so com estoque: divide por 30, nao por 1 (3 vendidas nao viram 90)', [z['2'].mediaDia, z['2'].sugestao], [0.1, 3]);
  eq('zerado todos os dias e vendeu = encomenda: sem correcao', [z['3'].corrigida, z['3'].sugestao], [false, 2]);
  eq('venda concentrada nao e corrigida', [z['4'].corrigida, z['4'].flags.conferir], [false, true]);
  eq('sem dia zerado nada muda', [z['5'].corrigida, z['5'].mediaDia], [false, 10]);
  eq('correcao desligada volta a media do periodo', [calc({ corrigirFalta: false })['1'].mediaDia, calc({ corrigirFalta: false })['1'].sugestao], [10, 300]);
  eq('em falta: zerado agora com venda; "nao repor" e quem tem estoque ficam fora', Object.keys(z).filter(c => z[c].flags.emFalta), ['1', '2', '3', '4']);
  eq('zerado ha so vale para quem esta zerado', [z['1'].zeradoHa, z['7'].zeradoHa, z['7'].diasZerado], [5, 0, 46]);
  const fz = N.calcularRadar({ produtos: docZ.produtos, periodoDias: 91, hoje: '2026-12-23', pedidos: { '1': { qtd: 5, em: '2026-12-20' } }, movimentos: { '92': { faturado: { qtd: 1, em: '2026-12-20' } } } });
  eq('sem pedido: fora quem tem nota a caminho ou pedido feito', [N.contar(fz).emFalta, N.contar(fz).faltaSemPedido], [4, 2]);
  eq('aba Em falta: o mais procurado primeiro', N.ordenar(N.filtrar(fz, { aba: 'emFalta' }), 'emFalta')[0].codigo, '1');
  eq('Excel traz os dias', [N.linhasExcel([z['1']])[0]['Dias zerado'], N.linhasExcel([z['1']])[0]['Zerado há (dias)']], [46, 5]);
  const antigo = N.lerPlanilhaVendas([cab.slice(0, 11), lin('1', 0, 910, 50, 46, 5).slice(0, 11)]);
  eq('relatorio sem as colunas novas continua igual', [antigo.itens.length, 'diasZerado' in antigo.itens[0]], [1, false]);
}

// ── Auditoria de 30/12/2026 ──────────────────────────────────
{
  // 1. Dois pedidos do mesmo produto: a baixa e' por QUANTIDADE, com a
  //    data de EMISSAO da nota (nao a da entrada no ERP).
  const prod = { p1: { n: 'PISO P1', e: '7890000000017', v: 600, q: 0 } };
  const base = { produtos: prod, periodoDias: 60, parametros: { coberturaDias: 30, pedidoVelhoDias: 60, compraMinima: 0, minVendasFeitas: 0 }, fichas: {}, hoje: '2026-10-28' };
  const ped = (id, em, qtd, extra) => ({ id, fornecedor: 'F', itens: [Object.assign({ codigo: 'p1', status: 'pedido', quantidadeEsperada: qtd, pedidoEm: em }, extra || {})] });
  const nf = (chave, em, qtd) => ({ chave, numero: chave, dataEmissao: em, nomeEmitente: 'F', itens: [{ ean: '7890000000017', qtd }] });
  const radar = (cots, docs, estado) => N.calcularRadar(Object.assign({}, base, { carteira: N.carteira(cots), movimentos: N.movimentos(docs, estado || {}) }))[0];
  const AB = [ped('A', '2026-10-01', 100), ped('B', '2026-10-20', 100)];
  // alvo = 600/60 x 30 = 300
  const entre = radar(AB, [nf('N1', '2026-10-10', 100)]);
  eq('dois pedidos, nota ENTRE eles: so o antigo virou a nota; o novo segue em carteira (300 - 100 - 100 = 100)',
    [entre.carteira.aberto, entre.flags.carteira, entre.carteira.faturada, entre.sugestao], [100, true, false, 100]);
  const depois = radar(AB, [nf('N1', '2026-10-25', 100)]);
  eq('dois pedidos de 100 e UMA nota de 100 depois dos dois: a nota atende um so (o mais antigo) — carteira 100, sugestao 100 (era 200)',
    [depois.carteira.aberto, depois.faturado.qtd, depois.sugestao], [100, 100, 100]);
  const duas = radar(AB, [nf('N1', '2026-10-25', 100), nf('N2', '2026-10-26', 100)]);
  eq('duas notas de 100 depois dos dois pedidos: os dois saem da carteira', [duas.carteira.aberto, duas.carteira.faturada, duas.sugestao], [0, true, 100]);
  // Recompra antes de a carga anterior entrar no ERP.
  const erp = radar([ped('A', '2026-10-01', 100), ped('B', '2026-10-10', 100)], [nf('N1', '2026-10-05', 100)], { N1: { noSistema: true, noSistemaEm: '2026-10-15' } });
  eq('nota emitida ANTES do 2o pedido e recebida no ERP depois dele: o 2o pedido nao esta entregue, segue em carteira',
    [erp.carteira.entregue, erp.carteira.aberto, erp.flags.carteira, erp.recebido.em], [false, 100, true, '2026-10-15']);
  eq('um pedido so, com a nota dele recebida: entregue, fora da carteira',
    (l => [l.carteira.entregue, l.carteira.aberto])(radar([ped('A', '2026-10-01', 100)], [nf('N1', '2026-10-05', 100)], { N1: { noSistema: true, noSistemaEm: '2026-10-15' } })), [true, 0]);
  // Quantidades parciais.
  const sobra = radar(AB, [nf('N1', '2026-10-25', 150)]);
  eq('nota de 150 para dois pedidos de 100: faltam 50 do pedido novo em carteira (300 - 50 - 150 = 100)', [sobra.carteira.aberto, sobra.sugestao], [50, 100]);
  const menos = radar([ped('A', '2026-10-01', 100)], [nf('N1', '2026-10-25', 60)]);
  eq('nota de 60 para um pedido de 100: os 40 que faltam continuam em carteira (nao somem com a nota)',
    [menos.carteira.aberto, menos.carteira.faturada, menos.flags.carteira, menos.sugestao], [40, false, true, 300 - 40 - 60]);
  eq('diferenca de caixa (99,84 de 100 m2): pedido atendido por inteiro',
    (l => [l.carteira.aberto, l.carteira.faturada])(radar([ped('A', '2026-10-01', 100)], [nf('N1', '2026-10-25', 99.84)])), [0, true]);
  const parte = N.calcularRadar(Object.assign({}, base, { hoje: '2027-02-01', carteira: N.carteira([ped('A', '2026-10-01', 100)]), movimentos: N.movimentos([nf('N1', '2026-10-25', 60)], {}) }))[0];
  eq('o que faltou de um pedido atendido em parte envelhece contado da ultima nota (99 dias): sai da carteira e cai em Pedido antigo',
    [parte.carteira.aberto, parte.carteira.velho, parte.carteira.dias, parte.flags.pedidoAntigo], [0, true, 99, true]);
  // Nota que ja' tem dono (casada num item de cotacao) nao da' baixa em outro pedido.
  const casadaEmOutro = [
    { id: 'X', fornecedor: 'F', itens: [{ codigo: 'p1', status: 'transito', quantidadeEsperada: 100, pedidoEm: '2026-10-01', chaveNfe: 'N1', notasNfe: [{ chave: 'N1', numero: 'N1', em: '2026-10-25', qtd: 100, recebida: false }], qtdNfe: 100 }] },
    ped('B', '2026-10-20', 100)];
  const dono = radar(casadaEmOutro, [nf('N1', '2026-10-25', 100)]);
  eq('nota ja casada com o item de outra cotacao nao baixa o pedido novo (carteira 100 + faturado 100)',
    [dono.carteira.aberto, dono.carteira.faturada, dono.sugestao], [100, false, 100]);
  eq('casamento antigo, sem a quantidade gravada, fica com a nota inteira',
    radar([{ id: 'X', fornecedor: 'F', itens: [{ codigo: 'p1', status: 'transito', quantidadeEsperada: 100, chaveNfe: 'N1' }] }, ped('B', '2026-10-20', 100)], [nf('N1', '2026-10-25', 300)]).carteira.aberto, 100);
  eq('produto em duas linhas da mesma nota soma numa nota so nos movimentos',
    N.movimentos([{ chave: 'N1', numero: '1', dataEmissao: '2026-10-25', nomeEmitente: 'F', itens: [{ ean: '7890000000017', qtd: 60 }, { ean: '7890000000017', qtd: 40 }] }], {})['7890000000017'].notas,
    [{ chave: 'N1', qtd: 100, em: '2026-10-25', recebida: false }]);
  // Carteira e movimentos no formato antigo (montados por fora): a mesma regra.
  const antigo = N.calcularRadar(Object.assign({}, base, { carteira: { p1: { qtd: 100, em: '2026-10-01', fornecedor: 'F', cotacoes: 1 } },
    movimentos: { '7890000000017': { faturado: { qtd: 60, em: '2026-10-25', fornecedor: 'F', numero: '1' }, recebido: null } } }))[0];
  eq('formato antigo (sem pedidos[] nem notas[]): continua funcionando, com a baixa por quantidade', [antigo.carteira.aberto, antigo.sugestao], [40, 200]);

  // 4. Mesmo produto em duas linhas da nota (lotes): vale a soma.
  const cot1 = (id, em, qtd, extra) => ({ id, fornecedor: 'CERAMICA X', data: em, chavesNfe: [], itens: [Object.assign(
    { codigo: '1', codigoRecebido: 'FX-1', produto: 'PISO A 60X60', quantidadeEsperada: qtd, status: 'pedido', pedidoEm: em }, extra || {})] });
  const notaL = (chave, em, qtds) => ({ chave, numero: chave, dataEmissao: em, nomeEmitente: 'CERAMICA X LTDA', itens: qtds.map(q => ({ codigo: 'FX-1', qtd: q, vUnit: 10 })) });
  const r64 = N.casarCotacaoComNotas(cot1('c1', '2026-10-01', 100), [notaL('L1', '2026-10-05', [60, 40])], { L1: { noSistema: true, noSistemaEm: '2026-10-08' } }, {}, '2026-10-10');
  eq('nota com o produto em duas linhas (60 + 40) fecha o pedido de 100, sem parcial',
    [r64.itens[0].status, r64.itens[0].qtdNfe, r64.itens[0].parcial, r64.usos], ['recebido', 100, null, [{ chave: 'L1', i: 0, qtd: 60 }, { chave: 'L1', i: 1, qtd: 40 }]]);
  const preso = cot1('c1', '2026-10-01', 100, { status: 'transito', chaveNfe: 'L1', numeroNfe: 'L1', qtdNfe: 60, parcial: { faturado: 60, pedido: 100 },
    notasNfe: [{ chave: 'L1', numero: 'L1', em: '2026-10-05', qtd: 60, recebida: true }] });
  const solto = N.casarCotacoesComNotas([Object.assign({}, preso, { chavesNfe: ['L1'] })], [notaL('L1', '2026-10-05', [60, 40])], { L1: { noSistema: true, noSistemaEm: '2026-10-08' } }, {}, '2026-10-10')[0].resultado;
  eq('item que ficou parcial pela regra antiga (so a 1a linha) se completa sozinho na sincronizacao seguinte',
    [solto.itens[0].status, solto.itens[0].qtdNfe, solto.itens[0].parcial, solto.usos], ['recebido', 100, null, [{ chave: 'L1', i: 1, qtd: 40 }]]);
  const rsL = N.casarCotacoesComNotas([cot1('A', '2026-09-01', 100), cot1('B', '2026-10-20', 100)], [notaL('L2', '2026-10-25', [60, 40, 100])], {}, {}, '2026-10-26');
  eq('consumo por linha: duas cotacoes de 100 e uma nota de 60 + 40 + 100 — cada uma fecha com os seus 100',
    rsL.map(x => [x.cotacao.id, x.resultado.itens[0].qtdNfe, x.resultado.itens[0].parcial, x.resultado.usos.map(u => u.i + ':' + u.qtd)]),
    [['B', 100, null, ['0:60', '1:40']], ['A', 100, null, ['2:100']]]);
  // Uma nota de 60 + 60 para dois pedidos de 99,84: o primeiro leva a 1a
  // linha e 39,84 da 2a; o segundo fica com os 20,16 que sobraram. Na
  // rodada seguinte NADA muda — antes a quantidade era redistribuida
  // pelas linhas "na ordem" e a nota aparecia usada alem dos 120.
  const aplicarRs = (rs, cots) => cots.map(d => { const x = rs.filter(r => r.cotacao.id === d.id)[0].resultado; return Object.assign({}, d, { itens: x.itens, chavesNfe: x.chavesNfe }); });
  const doisPed = [cot1('A', '2026-09-01', 99.84), cot1('B', '2026-10-20', 99.84)];
  const nota6060 = [notaL('L3', '2026-10-25', [60, 60])];
  const rod1 = aplicarRs(N.casarCotacoesComNotas(doisPed, nota6060, {}, {}, '2026-10-26'), doisPed);
  const perto = (v) => Math.round(v * 100) / 100;
  eq('nota de 60 + 60 e dois pedidos de 99,84: 99,84 para um e 20,16 (parcial) para o outro — nunca mais que os 120 da nota',
    rod1.map(c => [c.id, perto(c.itens[0].qtdNfe), !!c.itens[0].parcial, c.itens[0].notasNfe[0].linhas.map(l => l.i + ':' + perto(l.qtd))]),
    [['A', 20.16, true, ['1:20.16']], ['B', 99.84, false, ['0:60', '1:39.84']]]);
  const rod2 = N.casarCotacoesComNotas(rod1, nota6060, {}, {}, '2026-10-27');
  eq('e a sincronizacao seguinte nao muda nada (nem regrava)', rod2.map(x => [x.resultado.mudou, x.resultado.usos.length]), [[false, 0], [false, 0]]);
  eq('produto em UMA linha da nota: o registro da nota no item fica como sempre foi (sem "linhas")',
    Object.keys(N.casarCotacaoComNotas(cot1('c1', '2026-10-01', 100), [notaL('U1', '2026-10-05', [100])], {}, {}, '2026-10-10').itens[0].notasNfe[0]).sort(),
    ['chave', 'em', 'numero', 'qtd', 'recebida']);
  // Pedido que vem em duas notas, a 2a chegando depois: a "ultima nota"
  // e a ordem da lista saem certas de primeira (a mais recente na
  // frente) e a rodada seguinte nao regrava.
  const emDuas = [cot1('A', '2026-10-01', 100)];
  const n1 = notaL('D1', '2026-10-05', [60]), n2 = notaL('D2', '2026-10-20', [40]);
  const passo1 = aplicarRs(N.casarCotacoesComNotas(emDuas, [n1], {}, {}, '2026-10-06'), emDuas);
  const res2 = N.casarCotacoesComNotas(passo1, [n1, n2], {}, {}, '2026-10-21');
  const passo2 = aplicarRs(res2, passo1);
  eq('2a nota de um pedido parcial: a ultima nota do item ja e a mais recente, e a lista vem da mais nova para a mais antiga',
    [passo2[0].itens[0].chaveNfe, passo2[0].itens[0].faturadoEm, passo2[0].itens[0].notasNfe.map(n => n.chave), passo2[0].itens[0].qtdNfe, passo2[0].itens[0].parcial],
    ['D2', '2026-10-20', ['D2', 'D1'], 100, null]);
  eq('e a rodada seguinte nao regrava a cotacao', N.casarCotacoesComNotas(passo2, [n1, n2], {}, {}, '2026-10-22')[0].resultado.mudou, false);

  // 5. Tolerancia do parcial: ate' 3% do pedido fecha como completo.
  const tol = (qtdNota) => N.casarCotacaoComNotas(cot1('c1', '2026-10-01', 100), [notaL('T1', '2026-10-05', [qtdNota])], { T1: { noSistema: true, noSistemaEm: '2026-10-08' } }, {}, '2026-10-10').itens[0];
  eq('99,84 m2 de um pedido de 100 (caixas fechadas): recebido, sem parcial', [tol(99.84).status, tol(99.84).parcial, tol(99.84).qtdNfe], ['recebido', null, 99.84]);
  eq('97 de 100 ainda fecha (3%); 96 de 100 e parcial', [tol(97).parcial, tol(96).parcial, tol(96).status], [null, { faturado: 96, pedido: 100 }, 'transito']);
  eq('veio a mais (110 para um pedido de 100): grava os 100 do pedido', [tol(110).qtdNfe, tol(110).parcial, tol(110).status], [100, null, 'recebido']);
  eq('nota nova de um pedido ja coberto por outra nao gruda no item',
    (r => [r.itens[0].qtdNfe, r.itens[0].notasNfe.map(n => n.chave), r.chavesNfe])(N.casarCotacaoComNotas(cot1('c1', '2026-10-01', 100),
      [notaL('T1', '2026-10-05', [100]), notaL('T2', '2026-10-20', [100])], {}, {}, '2026-10-21')), [100, ['T1'], ['T1']]);

  // 15. Desvincular UMA nota de um item que veio em duas.
  const duasNotas = { fornecedor: 'CERAMICA X', chavesNfe: ['VELHA', 'NOVA'], itens: [{ codigo: '1', codigoRecebido: 'FX-1', produto: 'PISO A', status: 'transito', pedidoEm: '2026-05-01', quantidadeEsperada: 100,
    chaveNfe: 'NOVA', numeroNfe: '2', qtdNfe: 70, parcial: { faturado: 70, pedido: 100 }, faturadoEm: '2026-11-03', recebidoEm: '2026-05-12', precoNfe: 10, casadoPor: 'código do fornecedor',
    notasNfe: [{ chave: 'NOVA', numero: '2', em: '2026-11-03', qtd: 30, recebida: false }, { chave: 'VELHA', numero: '1', em: '2026-05-10', qtd: 40, recebida: true }] }] };
  const dv = N.desvincularNota(duasNotas, 'NOVA');
  eq('desvincular a 2a nota preserva a 1a (a antiga, fora da janela): item segue em transito com 40 de 100',
    [dv.itens[0].status, dv.itens[0].chaveNfe, dv.itens[0].numeroNfe, dv.itens[0].qtdNfe, dv.itens[0].parcial, dv.itens[0].notasNfe.map(n => n.chave), dv.itens[0].faturadoEm, dv.itens[0].recebidoEm, dv.chavesNfe, dv.chavesNfeRecusadas],
    ['transito', 'VELHA', '1', 40, { faturado: 40, pedido: 100 }, ['VELHA'], '2026-05-10', '2026-05-12', ['VELHA'], ['NOVA']]);
  eq('o documento original nao e alterado pelo desvinculo', duasNotas.itens[0].notasNfe.length, 2);
  const fechado = { itens: [Object.assign({}, duasNotas.itens[0], { status: 'recebido', qtdNfe: 100, parcial: null,
    notasNfe: [{ chave: 'NOVA', numero: '2', em: '2026-11-03', qtd: 60, recebida: true }, { chave: 'VELHA', numero: '1', em: '2026-05-10', qtd: 40, recebida: true }] })], chavesNfe: ['VELHA', 'NOVA'] };
  eq('item fechado com duas notas: sem uma delas volta a transito, parcial',
    (i => [i.status, i.parcial])(N.desvincularNota(fechado, 'NOVA').itens[0]), ['transito', { faturado: 40, pedido: 100 }]);

  // Casamento de antes da lista de notas (so' chaveNfe) volta a avancar.
  const legado = cot1('c1', '2026-10-01', 100, { status: 'transito', chaveNfe: 'G1', numeroNfe: 'G1', qtdNfe: 100 });
  eq('item casado no formato antigo (so chaveNfe) avanca para recebido quando a nota entra no ERP, mesmo com o controle de consumo',
    (r => [r.itens[0].status, r.itens[0].notasNfe.map(n => n.qtd), r.usos])(N.casarCotacoesComNotas([Object.assign({}, legado, { chavesNfe: ['G1'] })],
      [notaL('G1', '2026-10-05', [100])], { G1: { noSistema: true, noSistemaEm: '2026-10-08' } }, {}, '2026-10-10')[0].resultado), ['recebido', [100], []]);

  // 8. Cabecalhos com sublinhado e o aviso de que a coluna veio.
  const cabU = ['Fornecedor', 'Data_Inicial', 'Data_Final', 'Codigo', 'Nome', 'Codigo Barras', 'Estoque', 'Vendas', 'Dias_Zerado', 'Zerado_Ha'];
  const lidoU = N.lerPlanilhaVendas([cabU, ['F', '23/09/2026', '22/12/2026', '1', 'P1', '91', 0, 910, 46, 5]]);
  eq('cabecalho "Dias_Zerado" / "Zerado_Ha" (com sublinhado) e lido', [lidoU.itens[0].diasZerado, lidoU.itens[0].zeradoHa, lidoU.temDiasZerado], [46, 5, true]);
  eq('temDiasZerado: true com a coluna, false sem ela',
    [N.lerPlanilhaVendas([['Codigo', 'Nome', 'Estoque', 'Vendas', 'Dias Zerado'], ['1', 'A', 1, 1, 0]]).temDiasZerado,
     N.lerPlanilhaVendas([['Codigo', 'Nome', 'Estoque', 'Vendas'], ['1', 'A', 1, 1]]).temDiasZerado], [true, false]);

  // 18a. Ordem da aba Pedido antigo: empate mantem a ordem de entrada.
  const emp = [{ id: 'a', carteira: { em: '2026-07-01' } }, { id: 'b', carteira: { em: '2026-05-01' } }, { id: 'c', carteira: { em: '2026-07-01' } }, { id: 'd', carteira: { em: '2026-05-01' } }];
  eq('pedido antigo: do mais velho para o mais novo, e empate nao troca a ordem', N.ordenar(emp, 'pedidoAntigo').map(l => l.id), ['b', 'd', 'a', 'c']);
}

// ── Media por mes na tela e busca por varias palavras (30/12/2026) ──
{
  const r2 = (v) => Math.round(v * 100) / 100;
  eq('dias do mes: periodo em meses redondos divide pelo numero de meses; o resto usa o mes medio',
    [30, 60, 90, 91, 92, 45, 7].map(p => r2(N.diasDoMes(p))), [30, 30, 30, 30.33, 30.67, 30.44, 30.44]);
  const lm = N.calcularRadar({ produtos: { a: { n: 'COM FALTA', v: 528, q: 28.4, z: 15, t: 9 }, b: { n: 'SEM FALTA', v: 528, q: 10, t: 9 } }, periodoDias: 91, hoje: '2026-12-30' });
  eq('91 dias sem dia zerado: media por mes = venda / 3 (528 -> 176)', [r2(lm[1].mediaMes), r2(lm[1].mediaMesBruta), lm[1].corrigida], [176, 176, false]);
  eq('15 de 91 dias zerado: media por mes corrigida (528 / 76 dias x 30,33) e a do periodo inteiro ao lado', [r2(lm[0].mediaMes), r2(lm[0].mediaMesBruta), lm[0].corrigida], [210.74, 176, true]);
  const semCorr = N.calcularRadar({ produtos: { a: { n: 'COM FALTA', v: 528, q: 28.4, z: 15, t: 9 } }, periodoDias: 91, parametros: { corrigirFalta: false }, hoje: '2026-12-30' })[0];
  eq('correcao desligada: a media por mes volta a ser a venda / 3', r2(semCorr.mediaMes), 176);
  eq('a media por mes e a por dia sao a mesma conta (a sugestao nao muda)', r2(lm[0].mediaMes / N.diasDoMes(91)), r2(lm[0].mediaDia));
  eq('Excel traz a media por mes', [N.linhasExcel([lm[0]])[0]['Média/mês'], N.linhasExcel([lm[0]])[0]['Média/mês sem correção']], [210.74, 176]);
  const lb = [{ nome: 'PORC A BROADWAY -GRAY- AC 81X81', codigo: '33760', ean: '789', fornecedor: 'CERAMICA ALMEIDA LTDA', flags: {} },
              { nome: 'ARGAMASSA AC3', codigo: '9', ean: '', fornecedor: 'OUTRO', flags: {} }];
  const acha = (t) => N.filtrar(lb, { aba: 'todos', termos: [t] }).map(l => l.codigo);
  eq('busca: fornecedor + produto no mesmo termo, em qualquer ordem', [acha('almeida broadway'), acha('broadway almeida'), acha('gray 81x81')], [['33760'], ['33760'], ['33760']]);
  eq('busca: todas as palavras tem de bater; uma so continua valendo', [acha('almeida argamassa'), acha('broadway'), acha('33760'), acha('  ')], [[], ['33760'], ['33760'], ['33760', '9']]);
}

console.log(problemas ? '  >>> ' + problemas + ' PROBLEMA(S)' : '  >>> tudo certo');
process.exitCode = problemas ? 1 : 0;
