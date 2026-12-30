// Testes do preco-venda-nucleo.js (tela Preço × venda da Calculadora).
const path = require('path');
const N = require(path.join(__dirname, '..', 'preco-venda-nucleo.js'));

let problemas = 0;
const eq = (nome, obtido, esperado) => {
  if (JSON.stringify(obtido) === JSON.stringify(esperado)) console.log('  [ok] ' + nome);
  else { problemas++; console.log('  [X] ' + nome + '\n      esperado: ' + JSON.stringify(esperado) + '\n      obtido:   ' + JSON.stringify(obtido)); }
};
const dia = (base, n) => N.somarDias(base, n);
// Documento do dia como o script grava.
const doc = (d, vendas, precos, desde) => {
  const o = { dia: d };
  if (vendas) o.vendas = JSON.stringify(vendas);
  if (precos) { o.precos = JSON.stringify(precos); if (desde) o.precosDesde = desde; }
  return o;
};
// 01/12 a 31/12/2026: produto A vende 10 por dia a R$ 20 até 14/12; o preço cai para 16
// (visto em 16/12, leitura anterior em 15/12) e ele passa a vender 15 por dia.
function cenario(depois, ate) {
  const docs = [];
  for (let d = '2026-12-01'; d <= (ate || '2026-12-31'); d = dia(d, 1)) {
    const domingo = new Date(d + 'T12:00:00Z').getUTCDay() === 0;
    const q = d < '2026-12-16' ? 10 : (depois == null ? 15 : depois);
    const p = d < '2026-12-16' ? 20 : 16;
    docs.push(doc(d, domingo ? {} : { A: [q, q * p], B: [1, 50] }, d === '2026-12-16' ? { A: [20, 16] } : null, d === '2026-12-16' ? '2026-12-15' : null));
  }
  return docs;
}

// ── leitura dos documentos ──
{
  const h = N.montarHistorico([doc('2026-12-02', { A: [1, 10] }), doc('2026-12-01', {}), doc('2026-12-03', null, { A: [10, 9] }, '2026-12-02'),
    { dia: 'lixo', vendas: '{}' }, null, { dia: '2026-12-04', vendas: 'não é json' }, doc('2026-12-05', null, { A: [9, 8] }, '2026-12-09')]);
  eq('dia com "{}" e dia com venda contam como cobertos; dia so com preco, ilegivel ou sem data nao',
    [h.cobertos, h.primeiro, h.ultimo, h.dias['2026-12-03'].vendas, h.dias['2026-12-04'].vendas], [['2026-12-01', '2026-12-02'], '2026-12-01', '2026-12-02', null, null]);
  eq('precosDesde so vale se for anterior ao dia', [h.dias['2026-12-03'].desde, h.dias['2026-12-05'].desde], ['2026-12-02', null]);
  eq('sem documentos: historico vazio, nada quebra', [N.montarHistorico(null).cobertos, N.mudancasDePreco(N.montarHistorico([])), N.semanasDoProduto(N.montarHistorico([]), 'A')], [[], [], []]);
}

// ── soma de um periodo ──
{
  const h = N.montarHistorico(cenario());
  const s = N.somarPeriodo(h, 'A', '2026-12-01', '2026-12-07');
  eq('soma so os dias com dado; domingo sem venda conta como dia (media por dia)', [s.dias, s.qtd, s.valor, Math.round(s.mediaDia * 1000) / 1000, s.precoMedio], [7, 60, 1200, 8.571, 20]);
  eq('produto sem venda no periodo: zero, sem preco medio', (x => [x.dias, x.qtd, x.mediaDia, x.precoMedio])(N.somarPeriodo(h, 'Z', '2026-12-01', '2026-12-07')), [7, 0, 0, null]);
  eq('periodo invertido ou fora do historico: nenhum dia', [N.somarPeriodo(h, 'A', '2026-12-07', '2026-12-01').dias, N.somarPeriodo(h, 'A', '2026-01-01', '2026-01-31').dias, N.somarPeriodo(h, 'A', '2026-01-01', '2026-01-31').mediaDia], [0, 0, null]);
}

// ── a comparacao antes x depois ──
{
  const h = N.montarHistorico(cenario());
  const l = N.mudancasDePreco(h, { janela: 14 });
  const m = l[0];
  eq('uma mudanca: de 20 para 16 (-20%), vista em 16/12', [l.length, m.codigo, m.dia, m.de, m.para, Math.round(m.varPreco * 100)], [1, 'A', '2026-12-16', 20, 16, -20]);
  eq('"antes" termina na vespera da leitura anterior (15/12 e incerto e fica de fora); "depois" comeca no dia da mudanca',
    [m.antes.ini, m.antes.fim, m.depois.ini, m.depois.fim], ['2026-12-01', '2026-12-14', '2026-12-16', '2026-12-29']);
  eq('media por dia: 120 em 14 dias antes, 180 em 14 dias depois = +50% na quantidade', [m.antes.dias, m.antes.qtd, m.depois.dias, m.depois.qtd, Math.round(m.varVenda * 100)], [14, 120, 14, 180, 50]);
  eq('faturamento por dia: 2400 antes, 2880 depois = +20%; preco praticado 20 e 16', [m.antes.valor, m.depois.valor, Math.round(m.varValor * 100), m.antes.precoMedio, m.depois.precoMedio], [2400, 2880, 20, 20, 16]);
  eq('leitura: preco caiu, venda subiu', [m.leitura, N.LEITURAS[m.leitura].rotulo], ['caiuSubiu', 'preço caiu, venda subiu']);

  const ler = (depois, janela) => N.mudancasDePreco(N.montarHistorico(cenario(depois)), { janela: janela || 14 })[0].leitura;
  eq('venda dentro de 10% para cima ou para baixo e "igual"; abaixo disso, "caiu"', [ler(10.9), ler(11), ler(9.1), ler(9), ler(4)], ['caiuIgual', 'caiuSubiu', 'caiuIgual', 'caiuCaiu', 'caiuCaiu']);
  eq('janela de 7 dias usa so a semana de cada lado', (x => [x.antes.ini, x.antes.fim, x.depois.fim, x.antes.dias])(N.mudancasDePreco(h, { janela: 7 })[0]), ['2026-12-08', '2026-12-14', '2026-12-22', 7]);
}
{
  // Preco sobe
  const docs = cenario().map(d => d.precos ? Object.assign({}, d, { precos: JSON.stringify({ A: [16, 20] }) }) : d);
  const sobe = (depois) => N.mudancasDePreco(N.montarHistorico(cenario(depois).map(d => d.precos ? Object.assign({}, d, { precos: JSON.stringify({ A: [16, 20] }) }) : d)))[0].leitura;
  eq('preco subiu: venda caiu, igual ou subiu', [N.mudancasDePreco(N.montarHistorico(docs))[0].varPreco, sobe(5), sobe(10), sobe(15)], [0.25, 'subiuCaiu', 'subiuIgual', 'subiuSubiu']);
}
{
  // Dias que ainda nao chegaram, e historico que comeca tarde
  const cedo = N.mudancasDePreco(N.montarHistorico(cenario(null, '2026-12-18')), { janela: 14 })[0];
  eq('so 3 dias depois da mudanca: aguardando, sem percentual', [cedo.leitura, cedo.depois.dias, cedo.varVenda, cedo.varValor], ['aguardando', 3, null, null]);
  const sete = N.mudancasDePreco(N.montarHistorico(cenario(null, '2026-12-22')), { janela: 14 })[0];
  eq('com 7 dias de cada lado ja compara (minimo), mesmo com janela de 14', [sete.leitura, sete.depois.dias], ['caiuSubiu', 7]);
  const tarde = N.mudancasDePreco(N.montarHistorico(cenario().filter(d => d.dia >= '2026-12-12')), { janela: 14 })[0];
  eq('sem venda registrada antes da mudanca: sem base (nunca vai dar para comparar)', [tarde.leitura, tarde.antes.dias], ['semBase', 3]);
  const soPreco = N.mudancasDePreco(N.montarHistorico([doc('2026-12-16', null, { A: [20, 16] }, '2026-12-15')]))[0];
  eq('so o preco, sem arquivo de vendas: a mudanca aparece, sem comparacao', [soPreco.leitura, soPreco.antes.dias, soPreco.depois.dias], ['semBase', 0, 0]);
  const parado = cenario().map(d => Object.assign({}, d, { vendas: d.vendas === '{}' ? '{}' : JSON.stringify({ B: [1, 50] }) }));
  eq('produto que nao vendeu nem antes nem depois', N.mudancasDePreco(N.montarHistorico(parado))[0].leitura, 'semVenda');
  const novo = cenario().map(d => d.dia < '2026-12-16' && d.vendas !== '{}' ? Object.assign({}, d, { vendas: JSON.stringify({ B: [1, 50] }) }) : d);
  const mn = N.mudancasDePreco(N.montarHistorico(novo))[0];
  eq('nao vendia e passou a vender depois da queda: venda subiu, sem percentual', [mn.leitura, mn.varVenda], ['caiuSubiu', null]);
}
{
  // Duas mudancas do mesmo produto: cada janela para na outra
  const docs = cenario();
  docs.forEach(d => { if (d.dia === '2026-12-23') { d.precos = JSON.stringify({ A: [16, 18], B: [50, 45] }); d.precosDesde = '2026-12-22'; } });
  const l = N.mudancasDePreco(N.montarHistorico(docs), { janela: 14 });
  const a1 = l.find(m => m.codigo === 'A' && m.dia === '2026-12-16'), a2 = l.find(m => m.codigo === 'A' && m.dia === '2026-12-23');
  eq('o "depois" da primeira para na vespera da leitura anterior a segunda; o "antes" da segunda comeca na primeira',
    [a1.depois.ini, a1.depois.fim, a2.antes.ini, a2.antes.fim], ['2026-12-16', '2026-12-21', '2026-12-16', '2026-12-21']);
  eq('janela cortada com menos que o minimo de dias, e os dias ja passaram: sem base (nao "aguardando")', [a1.depois.dias, a1.leitura], [6, 'semBase']);
  eq('lista: mais recente primeiro; no mesmo dia, a maior variacao de preco primeiro', l.map(m => m.codigo + ' ' + m.dia), ['A 2026-12-23', 'B 2026-12-23', 'A 2026-12-16']);
  const c = N.contar(l);
  eq('contadores: total, quantos caíram e subiram, e por leitura', [c.total, c.caiu, c.subiu, c.semBase + c.aguardando + c.caiuSubiu + c.subiuCaiu + c.subiuIgual + c.subiuSubiu + c.caiuIgual + c.caiuCaiu + c.semVenda], [3, 2, 1, 3]);
  eq('mudanca com preco zerado, igual ou invalido e ignorada',
    N.mudancasDePreco(N.montarHistorico([doc('2026-12-16', {}, { A: [0, 16], B: [16, 16], C: [16, 0], D: 'x', E: [10, 12] }, '2026-12-15')])).map(m => m.codigo), ['E']);
  eq('sem precosDesde vale a vespera', N.mudancasDePreco(N.montarHistorico([doc('2026-12-16', {}, { A: [20, 16] })]))[0].desde, '2026-12-15');
  // Segunda-feira: a leitura anterior foi no sabado; sabado e domingo sao incertos
  const seg = N.mudancasDePreco(N.montarHistorico(cenario().map(d => d.precos ? Object.assign({}, d, { dia: d.dia }) : d).map(d => d.dia === '2026-12-16' ? Object.assign({}, d, { precosDesde: '2026-12-12' }) : d)), { janela: 7 })[0];
  eq('leitura anterior ha varios dias: os dias do meio ficam fora do "antes"', [seg.antes.ini, seg.antes.fim], ['2026-12-05', '2026-12-11']);
}

// ── semana a semana de um produto ──
{
  const h = N.montarHistorico(cenario());
  const s = N.semanasDoProduto(h, 'A', 26);
  eq('semanas de segunda a domingo, da mais recente para a mais antiga; a ultima pode estar pela metade',
    s.map(x => [x.ini, x.fim, x.dias, x.qtd]), [['2026-12-28', '2027-01-03', 4, 60], ['2026-12-21', '2026-12-27', 7, 90], ['2026-12-14', '2026-12-20', 7, 80], ['2026-12-07', '2026-12-13', 7, 60], ['2026-11-30', '2026-12-06', 6, 50]]);
  eq('preco de tabela de cada semana pelas mudancas conhecidas, e a semana em que mudou', s.map(x => [x.precoTabela, x.mudou]), [[16, false], [16, false], [16, true], [20, false], [20, false]]);
  eq('preco praticado da semana (valor / quantidade)', [s[1].precoMedio, s[3].precoMedio, s[2].precoMedio], [16, 20, 17]);
  eq('produto sem mudanca conhecida: vale o preco atual informado (ou nada)', [N.semanasDoProduto(h, 'B', 2, 55).map(x => x.precoTabela), N.semanasDoProduto(h, 'B', 1)[0].precoTabela], [[55, 55], null]);
  eq('limite de semanas respeitado', N.semanasDoProduto(h, 'A', 2).length, 2);
  eq('precoDeTabelaEm: antes da primeira mudanca vale o "de"; depois de cada uma, o "para"',
    [N.precoDeTabelaEm([{ dia: '2026-12-10', de: 20, para: 16 }, { dia: '2026-12-20', de: 16, para: 18 }], '2026-12-01'), N.precoDeTabelaEm([{ dia: '2026-12-10', de: 20, para: 16 }, { dia: '2026-12-20', de: 16, para: 18 }], '2026-12-10'),
     N.precoDeTabelaEm([{ dia: '2026-12-10', de: 20, para: 16 }, { dia: '2026-12-20', de: 16, para: 18 }], '2026-12-25'), N.precoDeTabelaEm([], '2026-12-25', 0)], [20, 16, 18, null]);
}

console.log(problemas ? '  >>> ' + problemas + ' FALHA(S)' : '  >>> tudo certo');
process.exitCode = problemas ? 1 : 0;
