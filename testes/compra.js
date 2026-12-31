// Testes do compra-nucleo.js: prazo habitual do fornecedor, parcelas contra
// o limite de pagamento do mes, "faturar a partir de" e a lista impressa.
const path = require('path');
const C = require(path.join(__dirname, '..', 'compra-nucleo.js'));
const R = require(path.join(__dirname, '..', 'radar-nucleo.js'));

let problemas = 0;
const eq = (nome, a, b) => {
  if (JSON.stringify(a) === JSON.stringify(b)) console.log('  [ok] ' + nome);
  else { problemas++; console.log('  [X] ' + nome + '\n      esperado: ' + JSON.stringify(b) + '\n      obtido:   ' + JSON.stringify(a)); }
};
const compra = (em, dias, valor) => ({ em, dias, valor: valor || 100 });

// ── De quem e' a nota ──
const indice = C.indiceFornecedores([
  { ean: '789-1', fornecedor: 'PISOS A LTDA' }, { ean: '7892', fornecedor: 'PISOS A LTDA' }, { ean: '7893', fornecedor: 'DISTRIBUIDORA B' },
  { ean: '7899', fornecedor: 'PISOS A LTDA' }, { ean: '7899', fornecedor: 'DISTRIBUIDORA B' }, { ean: '', fornecedor: 'CERÂMICA C LTDA' }]);
const nota = (nome, eans) => ({ nomeEmitente: nome, itens: eans.map(e => ({ ean: e })) });
eq('a nota e do fornecedor dos produtos dela, nao do nome do emitente', C.fornecedorDaNota(nota('OUTRO NOME', ['7891', '7892', '7893']), indice), 'PISOS A LTDA');
eq('sem produto conhecido vale o nome, sem acento nem pontuacao', C.fornecedorDaNota(nota('CERAMICA C LTDA.', ['555']), indice), 'CERÂMICA C LTDA');
eq('barras que e de dois fornecedores nao decide; nome desconhecido nao vira chute', C.fornecedorDaNota(nota('X', ['7899']), indice), null);

// ── Compras e prazo ──
const compras = C.comprasPorFornecedor({ indice, cancelada: ch => ch === 'C',
  notas: [{ chave: 'A', dataEmissao: '2026-12-11', nomeEmitente: 'PISOS A', itens: [{ ean: '7891' }] }, { chave: 'B', dataEmissao: '2026-12-20', nomeEmitente: 'PISOS A', itens: [{ ean: '7891' }] },
    { chave: 'C', dataEmissao: '2026-12-22', nomeEmitente: 'PISOS A', itens: [{ ean: '7891' }] }],
  duplicatas: [{ chaveAcesso: 'A', vencimento: '2027-02-19', valor: 50 }, { chaveAcesso: 'A', vencimento: '2027-02-05', valor: 50.5 }, { chaveAcesso: 'C', vencimento: '2027-01-01', valor: 9 }] });
eq('dias contados da emissao, em ordem; nota sem boleto e nota cancelada ficam fora', compras, { 'PISOS A LTDA': [{ em: '2026-12-11', dias: [56, 70], valor: 100.5 }] });
eq('o prazo que mais se repete nos 3 ultimos dias de compra (o quarto nao conta)',
  C.prazoHabitual([compra('2026-12-10', [28, 56]), compra('2026-12-08', [30, 120]), compra('2026-12-01', [28, 56]), compra('2026-11-01', [30, 120]), compra('2026-10-01', [30, 120])]),
  { dias: [28, 56], vezes: 2, de: 3, ultima: '2026-12-10', outro: { dias: [30, 120], vezes: 3, de: 5 } });
eq('varias notas no mesmo dia sao uma compra: vale a de maior valor',
  C.prazoHabitual([compra('2026-12-30', [30], 10), compra('2026-12-30', [89], 900), compra('2026-12-30', [30], 20), compra('2026-12-29', [89], 900)]), { dias: [89], vezes: 2, de: 2, ultima: '2026-12-30', outro: null });
eq('ate 5 dias de diferenca e o mesmo prazo; numero de parcelas diferente nao',
  [C.prazoHabitual([compra('2026-12-15', [28, 57, 84]), compra('2026-11-26', [28, 56, 84]), compra('2026-11-13', [28, 56])]).vezes, C.prazoHabitual([compra('2026-12-15', [28]), compra('2026-12-14', [34])]).vezes], [2, 1]);
eq('tres prazos diferentes: vale o da compra mais nova', C.prazoHabitual([compra('2026-10-01', [90]), compra('2026-12-01', [28]), compra('2026-11-01', [60])]), { dias: [28], vezes: 1, de: 3, ultima: '2026-12-01', outro: null });
eq('compra muito pequena (menos de 10% do maior dia) nao define o prazo', (p => [p.dias, p.vezes, p.de])(C.prazoHabitual([compra('2026-12-20', [1], 9), compra('2026-12-18', [1], 9), compra('2026-12-15', [30, 60], 100), compra('2026-12-10', [30, 60], 11)])), [[30, 60], 2, 2]);
eq('o corte e pela soma do dia: varias notas pequenas no mesmo dia contam', (p => [p.dias, p.de])(C.prazoHabitual([compra('2026-12-20', [28], 6), compra('2026-12-20', [28], 6), compra('2026-12-15', [60], 100)])), [[28], 2]);
eq('sem compra com boleto nao ha prazo', [C.prazoHabitual([]), C.prazoHabitual(undefined)], [null, null]);

// ── Parcelas ──
eq('parcelas iguais, e o centavo que sobra vai na ultima', C.parcelas(100, [30, 60, 90], '2026-12-31').map(p => [p.venc, p.valor]), [['2027-01-30', 33.33], ['2027-03-01', 33.33], ['2027-03-31', 33.34]]);
eq('a pagar por mes soma os boletos, sem nota cancelada nem sem vencimento',
  C.aPagarPorMes([{ chaveAcesso: 'A', vencimento: '2027-01-10', valor: 10.1 }, { chaveAcesso: 'A', vencimento: '2027-01-20', valor: 20.2 }, { chaveAcesso: 'C', vencimento: '2027-01-20', valor: 99 }, { chaveAcesso: 'A', vencimento: null, valor: 5 }], ch => ch === 'C'), { '2027-01': 30.3 });

// ── Prazo 56/70/84/98/112 com a primeira parcela num mes ja' estourado (numeros inventados) ──
const caso = { valor: 1000.02, dias: [56, 70, 84, 98, 112], emissao: '2026-12-31',
  limites: { '2027-02': 5000, '2027-03': 5000, '2027-04': 5000 }, aPagar: { '2027-02': 6000, '2027-03': 4000, '2027-04': 1000 }, comprometido: {} };
const m = C.mesesDaCompra(caso);
eq('cada mes com a soma das parcelas dele', m.map(x => [x.mes, x.parcela]), [['2027-02', 200], ['2027-03', 400], ['2027-04', 400.02]]);
eq('so o mes cheio fica vermelho, e ja tinha passado antes da compra', m.map(x => [x.vermelho, x.jaPassou]), [[true, true], [false, false], [false, false]]);
eq('faturar a partir de 04/01: a primeira parcela cai em 01/03', C.faturarAPartirDe(caso), { em: '2027-01-04' });
const m2 = C.mesesDaCompra(Object.assign({}, caso, { comprometido: { '2027-03': 700 } }))[1];
eq('pedido sem nota entra na conta: o mes passa do limite por causa desta compra', [m2.vermelho, m2.jaPassou, m2.livre, m2.depois], [true, false, 300, -100]);
eq('tudo dentro do limite: pode faturar hoje', C.faturarAPartirDe(Object.assign({}, caso, { aPagar: {} })), { hoje: true });
const cheios = {}; for (let i = 0; i < 24; i++) cheios[(2026 + Math.floor((11 + i) / 12)) + '-' + String((11 + i) % 12 + 1).padStart(2, '0')] = 1;
eq('nenhum mes comporta: diz que nao cabe em vez de inventar data', C.faturarAPartirDe(Object.assign({}, caso, { limites: cheios, aPagar: {} })), { nenhum: true });
eq('mes sem objetivo no Painel nao tem limite: nem vermelho nem "livre"', C.mesesDaCompra(Object.assign({}, caso, { limites: {} })).map(x => [x.limite, x.livre, x.vermelho]), [[null, null, false], [null, null, false], [null, null, false]]);
eq('parcela que usa exatamente o que sobra ainda cabe', C.mesesDaCompra({ valor: 100, dias: [30], emissao: '2027-01-01', limites: { '2027-01': 100 }, aPagar: {} })[0].vermelho, false);

// ── Pedidos ainda sem nota ──
const comp = C.comprometidoPorMes([
  { fornecedor: 'PISOS A', custo: 10, carteira: { aberto: 30, qtd: 100 }, flags: {} },
  { fornecedor: 'PISOS A', custo: 10, carteira: { aberto: 0, qtd: 500 }, flags: {} },
  { fornecedor: 'PISOS A', custo: 10, carteira: null, pedido: { qtd: 10 }, flags: { pedidoFeito: true } },
  { fornecedor: 'PISOS A', custo: 10, carteira: null, pedido: { qtd: 99 }, flags: { pedidoFeito: false } },
  { fornecedor: 'NOVO', custo: 5, carteira: { aberto: 2 }, flags: {} }, { fornecedor: 'PISOS A', custo: null, carteira: { aberto: 7 }, flags: {} }],
  { 'PISOS A': { dias: [28, 56] } }, '2026-12-31');
eq('pedido em aberto e "pedido feito" ocupam o mes; entregue, vencido e sem custo nao; fornecedor sem prazo fica a parte',
  comp, { porMes: { '2027-01': 200, '2027-02': 200 }, total: 410, semPrazo: 10 });

// ── Marca propria que fatura por outra fabrica ──
const FAB = 'CERAMICA BRASILEIRA CERBRAS LTDA', INC = 'INCENOR INDUSTRIA CERAMICA DO NORDESTE LTDA';
const mp = C.separarMarcas([{ nome: 'PISO A REF. 4604 46X46 (CX2,30MT CERCAMP', fornecedor: FAB, ean: '71' }, { nome: 'PISO IPANEMA 46X46 A CERBRAS', fornecedor: FAB, ean: '72' },
  { nome: 'PISO A REF. ISA-58070 58X58 (CX2,68MT) ISADORA', fornecedor: INC, ean: '73' }, { nome: 'PISO A REF. PSI-67000 58X58 INCENOR', fornecedor: INC, ean: '74' },
  { nome: 'ARGAMASSA PARA CERCAMP', fornecedor: 'OUTRA LTDA' }, { nome: 'PISO CERCAMP', fornecedor: '' }]);
eq('Cercamp e Isadora viram fornecedor proprio; o resto da fabrica fica', mp.map(l => l.fornecedor), ['Cerbras (Cercamp)', FAB, 'Incenor (Isadora)', INC, 'OUTRA LTDA', '']);
eq('separar de novo nao muda nada', C.separarMarcas(mp).map(l => l.fornecedorNota || null), [FAB + ' (CERCAMP)', null, INC + ' (ISADORA)', null, null, null]);
eq('o nome levado para a cotacao casa com quem emite a nota', [R.nomesCompativeis(mp[0].fornecedorNota, 'Ceramica Brasileira Cerbras Ltda'), R.nomesCompativeis(mp[2].fornecedorNota, INC)], [true, true]);
const idxM = C.indiceFornecedores(mp);
eq('a nota vai para a marca pelo codigo de barras, e sem ele fica na fabrica',
  [C.fornecedorDaNota({ nomeEmitente: FAB, itens: [{ ean: '71' }] }, idxM), C.fornecedorDaNota({ nomeEmitente: FAB, itens: [{ ean: '72' }] }, idxM), C.fornecedorDaNota({ nomeEmitente: FAB, itens: [{ ean: '' }] }, idxM)],
  ['Cerbras (Cercamp)', FAB, FAB]);

// ── Impressao ──
const linha = { codigo: '1', nome: 'PISO <A> CLASSICO', estoque: 0, mediaMes: 1234.567, coberturaDias: 0, sugestao: 2000, valorSugestao: 20000, carteira: { aberto: 24.01 }, faturado: { qtd: 100 } };
const h = C.htmlImpressao([linha, { codigo: '2', nome: 'SEM GIRO', estoque: 5.5, mediaMes: 0, coberturaDias: null, sugestao: 0 }], { fornecedor: 'PISOS A LTDA', hoje: '2026-12-31', titulo: 'Comprar', prazo: '56/70' });
eq('impressao: as colunas pedidas, na ordem', (h.match(/<th[^>]*>([^<]+)</g) || []).map(t => t.replace(/<[^>]*>|</g, '')),
  ['CÓDIGO', 'PRODUTO', 'ESTOQUE', 'VENDAS/MÊS', 'COBERTURA', 'A CAMINHO', 'SUGESTÃO', 'QUANTIDADE']);
eq('impressao: nome escapado, a caminho = pedido + faturado, quantidade em branco, sem venda e sem sugestao',
  [h.includes('PISO &lt;A&gt; CLASSICO'), h.includes('>124,01<'), h.includes('1.234,57'), h.includes('<td class="rl-anotar"></td>'), h.includes('sem venda'), h.includes('56/70 dias')], [true, true, true, true, true, true]);

console.log(problemas ? '  >>> ' + problemas + ' PROBLEMA(S)' : '  >>> tudo certo');
process.exitCode = problemas ? 1 : 0;
