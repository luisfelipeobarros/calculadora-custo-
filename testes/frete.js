// Testes do frete-nucleo.js: como cada fornecedor cobra o frete (valores inventados).
const path = require('path');
const F = require(path.join(__dirname, '..', 'frete-nucleo.js'));
let problemas = 0;
const eq = (nome, a, b) => {
  if (JSON.stringify(a) === JSON.stringify(b)) console.log('  [ok] ' + nome);
  else { problemas++; console.log('  [X] ' + nome + '\n      esperado: ' + JSON.stringify(b) + '\n      obtido:   ' + JSON.stringify(a)); }
};
const T = [
  { forn: 'FABRICA A', formatos: '70x70; 90x90', origem: 'Perto', tipo: 'viagem', valor: 1000, carga: 10 },
  { forn: 'FABRICA A', formatos: '', origem: 'Longe', tipo: 'tonelada', valor: 200 },
  { forn: 'FABRICA', formatos: '', origem: '', tipo: 'm2', valor: '3,5' }
];
const pr = F.preparar(T), regra = (nome, fornecedor, nota) => (r => r && r.origem + r.tipo)(F.regraDoProduto({ nome, fornecedor, fornecedorNota: nota }, pr));
eq('formato listado vale antes da linha sem formato; trecho mais longo ganha; sem fornecedor, null',
  [regra('PISO 70X70 (CX2M)', 'FABRICA A LTDA'), regra('PISO 46X46 (CX2,3M)', 'FABRICA A LTDA'), regra('PISO LISO', 'Marca X', 'Fábrica A Ltda'), regra('PISO 70X70', 'FABRICA B'), regra('PISO 70X70', 'OUTRA')],
  ['Pertoviagem', 'Longetonelada', 'Longetonelada', 'm2', null]);
eq('R$ por tonelada: viagem divide pela carga; por m2 nao tem', T.map(F.porTonelada), [100, 200, null]);
eq('R$ por m2 de um piso de 15 kg; sem peso, so o frete por m2 se sabe', [T.map(r => F.porM2(r, 15)), T.map(r => F.porM2(r, null))], [[1.5, 3, 3.5], [null, null, 3.5]]);
eq('tabela: o que falta vira erro, nao palpite', F.conferirTabela([{ forn: '', tipo: 'm2', valor: 1 }, { forn: 'A', tipo: 'x', valor: 1 }, { forn: 'A', tipo: 'tonelada', valor: '' }, { forn: 'A', tipo: 'viagem', valor: 900 },
  { forn: 'A', tipo: 'm2', valor: 2 }, { forn: 'a', tipo: 'tonelada', valor: 2 }, { forn: 'B', formatos: 'abc', tipo: 'm2', valor: 2 }]).erros.map(e => e.split(': ')[1]),
  ['falta o fornecedor', 'escolha a cobrança', 'falta o valor do frete', 'diga quantas toneladas vêm por viagem (até 60)', 'fornecedor sem formato já está em outra linha', 'formato inválido']);
eq('mesmo formato em duas linhas do fornecedor e erro; carga so fica no frete por viagem', [F.conferirTabela([T[0], { forn: 'FABRICA A', formatos: '70x70', tipo: 'm2', valor: 1 }]).erros.length, F.conferirTabela([{ forn: 'A', tipo: 'tonelada', valor: 5, carga: 9 }]).linhas[0].carga], [1, null]);

const L = (nome, fornecedor, kgM2) => ({ nome, fornecedor, palete: { m2: 100, cx: 2, caixas: 50, kgM2 } });
const g = F.cargas([{ linha: L('PISO 70X70', 'FABRICA A', 15), m2: 1500 }, { linha: L('PISO 46X46', 'FABRICA A', 12), m2: 1000 }, { linha: L('PISO 90X90', 'FABRICA A', null), m2: 100 }, { linha: { nome: 'TORNEIRA', fornecedor: 'FABRICA A' }, m2: 5 }], T, 20000);
eq('cada origem enche o seu caminhao: 22,5 t em viagens de 10 t sao 3; 12 t por tonelada', g.map(x => [x.regra.origem, x.carga.kg, x.viagens, x.valor, x.carga.semPeso]), [['Perto', 22500, 3, 3000, 1], ['Longe', 12000, 1, 2400, 0]]);
eq('texto: origem quando ha mais de uma', F.textos(g), ['Perto: 22,5 t · 2 viagens cheias + 2,5 t · faltam 7,5 t para fechar a próxima (cerca de 5 paletes) · 1 item(ns) sem peso · frete R$ 3.000 (3 x R$ 1.000)', 'Longe: 12,0 t · faltam 8,0 t para fechar a carreta (cerca de 6 paletes) · frete R$ 2.400']);
eq('um grupo so: sem o nome da origem; viagem quase cheia (menos de 2%) conta como cheia', F.textos(F.cargas([{ linha: L('PISO 70X70', 'FABRICA A', 15), m2: 1323 }], T, 20000)), ['19,8 t · 2 viagens cheias · frete R$ 2.000 (2 x R$ 1.000)']);
eq('sem tabela de frete, a carga continua aparecendo', F.textos(F.cargas([{ linha: L('PISO 70X70', 'FABRICA A', 15), m2: 1000 }], [], 20000)), ['15,0 t · faltam 5,0 t para fechar a carreta (cerca de 3 paletes)']);

console.log(problemas ? '\n  >>> ' + problemas + ' problema(s)' : '\n  >>> tudo certo');
process.exit(problemas ? 1 : 0);
