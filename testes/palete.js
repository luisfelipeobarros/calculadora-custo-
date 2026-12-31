// Testes do palete-nucleo.js: compra de piso em palete fechado.
const path = require('path');
const P = require(path.join(__dirname, '..', 'palete-nucleo.js'));
let problemas = 0;
const eq = (nome, a, b) => {
  if (JSON.stringify(a) === JSON.stringify(b)) console.log('  [ok] ' + nome);
  else { problemas++; console.log('  [X] ' + nome + '\n      esperado: ' + JSON.stringify(b) + '\n      obtido:   ' + JSON.stringify(a)); }
};

eq('m2 da caixa: as grafias do sistema', ['PISO A 60X60 (CX2,53MT) A', 'PISO 60X60(CX 2,89M) A', 'PISO A 45X45 (2MTS)B', 'PISO 88X88 (C2,32MT) C', 'PISO 60X1,20(2,16M)C', 'PISO 60X120 2,16MT C', 'PISO 60X1,20(CX2,16)C', 'PISO 46X46 CX2,79M (X)', 'TORNEIRA 1/2'].map(P.m2DaCaixa),
  [2.53, 2.89, 2, 2.32, 2.16, 2.16, 2.16, 2.79, null]);
eq('formato: metro vira cm, decimal fica, X do nome nao confunde, so um numero serve', ['PISO 60X1,20 A (CX2,16M)', 'PISO ,20X1,20 (1,44M)', 'PISO 1,21X1,21 (CX2,93M)', 'PISO 61,5X61,5 (CX2,65MT)', 'PISO RT ONDA LUX 67X67(CX 3,16M)', 'PISO REGIONAL 45 ( CX 2MT)', 'PISO CLARO CZ 32 (CX2MT)', 'PISO LISO (CX2MT)'].map(P.formatoDoNome),
  ['60x120', '20x120', '121x121', '61.5x61.5', '67x67', '45', '32', '']);
eq('formatos da linha', [P.formatosDaLinha('45x45; 45'), P.formatosDaLinha('61,5x61,5'), P.formatosDaLinha('60x1,20')], [['45x45', '45'], ['61.5x61.5'], ['60x120']]);

const tab = [{ forn: 'Fabrica A', formato: '75x75', cx: 2.23, caixas: 32 }, { forn: 'Fabrica A', formato: '57x57', cx: 2.23, caixas: 64 }, { forn: 'Fabrica A', formato: '60x60', cx: 2, caixas: 35 }, { forn: 'Fábrica B', formato: '60x60', cx: 2, caixas: 40 }];
eq('tabela: m2 do palete = caixas x caixa', tab.map(P.m2DoPalete), [71.36, 142.72, 70, 80]);
eq('tabela: linha ruim nao entra e diz por que', (c => [c.linhas.length, c.erros.length])(P.conferirTabela(tab.concat([{ forn: '', cx: 2, caixas: 3 }, { forn: 'C', cx: 0, caixas: 3 }, { forn: 'C', cx: 2, caixas: 3.5 }, tab[0]]))), [4, 4]);
const pt = P.preparar(tab), pal = (nome, f, nota) => (p => p && p.m2)(P.paleteDoProduto({ nome, fornecedor: f, fornecedorNota: nota }, pt));
eq('mesma caixa em dois formatos: decide o formato; sem formato, ninguem adivinha', [pal('PISO 75X75 (CX2,23M)', 'FABRICA A LTDA'), pal('PISO 57X57 (CX2,23M)', 'FABRICA A LTDA'), pal('PISO LISO (CX2,23M)', 'FABRICA A LTDA')], [71.36, 142.72, null]);
eq('sem acento, outro fornecedor, formato fora da tabela, e marca propria pelo nome de quem emite a nota',
  [pal('PISO 60X60 (CX2M)', 'FABRICA B'), pal('PISO 60X60 (CX2M)', 'FABRICA C'), pal('PISO 50X50 (CX2M)', 'FABRICA B'), pal('PISO 60X60 (CX2M)', 'Marca', 'FABRICA A LTDA (MARCA)')], [80, null, null, 70]);

eq('palete de 70, mais proximo: 60 e 100 viram 70, 110 vira 140, 3 vira 70', [60, 100, 110, 140, 3, 0].map(q => P.quantosPaletes(q, 70, 'proximo') * 70), [70, 70, 140, 140, 70, 0]);
eq('palete de 70, para cima: 71 vira 140, 70 e 140,05 nao sobem por centavo', [60, 71, 70, 140.05, 211].map(q => P.quantosPaletes(q, 70, 'cima')), [1, 2, 1, 2, 4]);

const L = (o) => Object.assign({ nome: 'PISO 60X60 (CX2M)', fornecedor: 'FABRICA A', sugestao: 100, custo: 10, mediaDia: 2, estoque: 0, flags: { comprar: true, conferir: false } }, o);
const ls = P.aplicar([L({}), L({ mediaDia: 0.2, sugestao: 5 }), L({ sugestao: 0, flags: { comprar: false } }), L({ fornecedor: 'SEM TABELA' }), L({ nome: 'ARGAMASSA', arg: 1 }), L({ custo: null, sugestao: 210 })], tab, { regra: 'proximo', diasBaixoGiro: 180, ehPiso: l => !l.arg });
eq('a sugestao e o valor passam a ser do palete', [ls[0].sugestao, ls[0].valorSugestao, ls[0].palete.qtd, ls[0].palete.falta, ls[0].flags.comprar], [70, 700, 1, 100, true]);
eq('um palete que dura mais que o baixo giro vai para Conferir', [ls[1].palete.dura, ls[1].palete.lento, ls[1].flags.comprar, ls[1].flags.conferir], [350, true, false, true]);
eq('sem falta nao ha palete a comprar; sem tabela fica em m2 com aviso; o que nao e piso nao muda', [ls[2].palete.qtd, ls[2].sugestao, ls[3].sugestao, ls[3].semPalete, ls[4].sugestao, ls[4].semPalete || false], [0, 0, 100, true, 100, false]);
eq('sem custo o valor fica vazio', [ls[5].sugestao, ls[5].valorSugestao], [210, null]);
eq('aplicar de novo nao arredonda duas vezes; tabela vazia nao mexe', [P.aplicar(ls, tab, { regra: 'cima' })[0].sugestao, P.aplicar([L({})], [], {})[0].sugestao], [70, 100]);

// ── Peso e carga ──
const tk = [{ forn: 'A', formato: '60x60', cx: 2, caixas: 50, kgM2: 15 }, { forn: 'A', formato: '50x50', cx: 2.5, caixas: 40, kgM2: '' }];
eq('peso por m2 e opcional; peso de caixa digitado no lugar e erro', [P.conferirTabela(tk).linhas.map(l => l.kgM2), P.conferirTabela([{ forn: 'A', cx: 2, caixas: 5, kgM2: 43.3 }]).erros.length], [[15, null], 1]);
const lk = P.aplicar([L({ fornecedor: 'A', sugestao: 1000 }), L({ fornecedor: 'A', nome: 'PISO 50X50 (CX2,5M)', sugestao: 500 })], tk, {});
eq('palete de 100 m2 pesa 1.500 kg; sem peso na tabela, null', [P.pesoDe(lk[0], 100), P.pesoDe(lk[1], 100)], [1500, null]);
const it = lk.map(l => ({ linha: l, m2: l.sugestao }));
eq('carga: 15 t numa carreta de 20 faltam 5 t, que sao 3 paletes; item sem peso e contado', P.carga(it, 20000), { kg: 15000, semPeso: 1, cheias: 0, resto: 15000, falta: 5000, paletes: 3 });
eq('carga maior que a carreta: uma cheia e o resto; exata nao falta nada', [(c => [c.cheias, c.resto, c.falta])(P.carga(it, 12000)), (c => [c.cheias, c.resto, c.falta])(P.carga(it, 15000))], [[1, 3000, 9000], [1, 0, 0]]);
eq('texto da carga', [P.textoCarga(P.carga(it, 20000)), P.textoCarga(P.carga([it[0]], 12000)), P.textoCarga(P.carga([it[1]], 12000))],
  ['15,0 t · faltam 5,0 t para fechar a carreta (cerca de 3 paletes) · 1 item(ns) sem peso', '15,0 t · 1 carreta cheia + 3,0 t · faltam 9,0 t para fechar a próxima (cerca de 6 paletes)', '']);

console.log(problemas ? '  >>> ' + problemas + ' PROBLEMA(S)' : '  >>> tudo certo');
process.exitCode = problemas ? 1 : 0;
