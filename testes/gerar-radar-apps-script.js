/*
  Gera a copia do nucleo do Radar que roda no Apps Script
  (amostras/RadarNucleo_AppsScript.txt — fora do git, como tudo em amostras/).

  A importacao automatica do Radar (importarRadar, no arquivo principal do
  Apps Script) tem de fazer EXATAMENTE a conta do botao "Importar vendas e
  estoque". Por isso ela usa uma copia do radar-nucleo.js embrulhada com
  as poucas funcoes do app-shared.js de que o nucleo precisa. Toda vez que
  o radar-nucleo.js (ou uma dessas funcoes) mudar:

      node testes/gerar-radar-apps-script.js

  e cole o arquivo gerado por cima do arquivo "RadarNucleo" no editor do
  Apps Script. O gerador confere a copia antes de gravar: carrega o texto
  gerado num contexto vazio (sem window, sem require) e compara o
  resultado com o do nucleo de verdade.

      node testes/gerar-radar-apps-script.js --conferir   (nao grava; so' diz se a copia em amostras/ esta' em dia)
*/
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.resolve(__dirname, '..');
const DESTINO = path.join(RAIZ, 'amostras', 'RadarNucleo_AppsScript.txt');
const ler = (nome) => fs.readFileSync(path.join(RAIZ, nome), 'utf8').replace(/\r\n/g, '\n');

const shared = ler('app-shared.js');
const nucleo = ler('radar-nucleo.js');
const versao = (ler('index.html').match(/radar-nucleo\.js\?v=(\d+)/) || [])[1];
if (!versao) throw new Error('Nao achei radar-nucleo.js?v=N no index.html.');

// Declaracoes de primeiro nivel do app-shared.js (recuo de 2 espacos,
// dentro do embrulho): "function nome(...) { ... }" e "var NOME = ...;".
const declaracoes = {};
(function () {
  const linhas = shared.split('\n');
  for (let i = 0; i < linhas.length; i++) {
    const f = linhas[i].match(/^  function ([A-Za-z_$][\w$]*)\s*\(/);
    const v = linhas[i].match(/^  var ([A-Za-z_$][\w$]*)\s*=/);
    if (!f && !v) continue;
    let fim = i;
    if (f) { while (fim < linhas.length && linhas[fim] !== '  }') fim++; }
    else { while (fim < linhas.length && !/;\s*(\/\/.*)?$/.test(linhas[fim])) fim++; }
    if (fim >= linhas.length) throw new Error('Declaracao sem fim no app-shared.js: ' + linhas[i]);
    // O comentario colado logo acima vai junto: e' ele que explica a regra.
    let ini = i;
    while (ini > 0 && /^  \/\//.test(linhas[ini - 1])) ini--;
    declaracoes[(f || v)[1]] = { texto: linhas.slice(ini, fim + 1).join('\n'), corpo: linhas.slice(i, fim + 1).join('\n'), ordem: i };
    i = fim;
  }
})();

// O que o nucleo usa do App, e tudo de que essas funcoes dependem.
const usadas = [...new Set((nucleo.match(/\bApp\.([A-Za-z_$][\w$]*)/g) || []).map(s => s.slice(4)))].sort();
const faltando = usadas.filter(n => !declaracoes[n]);
if (faltando.length) throw new Error('O nucleo usa App.' + faltando.join(', App.') + ', que nao e\' funcao de primeiro nivel do app-shared.js.');
const incluir = new Set();
(function fechar(nomes) {
  nomes.forEach(function (n) {
    if (incluir.has(n)) return;
    incluir.add(n);
    const semComentario = declaracoes[n].corpo.replace(/\/\/.*$/gm, '');
    fechar(Object.keys(declaracoes).filter(d => d !== n && new RegExp('(^|[^\\w$.])' + d.replace(/\$/g, '\\$') + '\\b').test(semComentario)));
  });
})(usadas);
const naOrdem = [...incluir].sort((a, b) => declaracoes[a].ordem - declaracoes[b].ordem);

const ultima = "})(typeof window !== 'undefined' ? window : globalThis);";
const corpoNucleo = nucleo.replace(/\n+$/, '');
if (!corpoNucleo.endsWith(ultima)) throw new Error('O fim do radar-nucleo.js mudou: ajuste o gerador.');
const recuar = (t) => t.split('\n').map(l => l ? '  ' + l : l).join('\n');

const gerado = [
  '// ═══════════════════════════════════════════════════════════',
  '// NÚCLEO DO RADAR — cópia do que o app usa (radar-nucleo.js, versão ' + versao + ').',
  '//',
  '// NÃO EDITE ESTE ARQUIVO. Ele é gerado a partir do app, para que a',
  '// importação automática (importarRadar, no arquivo principal) faça',
  '// exatamente a mesma conta que o botão "Importar vendas e estoque".',
  '// Quando a regra do Radar mudar no app, este arquivo é gerado de novo',
  '// (node testes/gerar-radar-apps-script.js) e colado por cima.',
  '// ═══════════════════════════════════════════════════════════',
  'var RADAR_NUCLEO_VERSAO = "' + versao + '";',
  'var RADAR_NUCLEO = (function () {',
  '  // Funções do app (app-shared.js) de que o núcleo precisa.',
  naOrdem.map(n => declaracoes[n].texto).join('\n'),
  '  var escopo = { App: { ' + usadas.map(n => n + ': ' + n).join(', ') + ' } };',
  '',
  recuar(corpoNucleo.slice(0, -ultima.length) + '})(escopo);'),
  '  return escopo.RadarNucleo;',
  '})();',
  ''
].join('\n');

// Conferencia: a copia, sozinha num contexto vazio, da' o mesmo que o nucleo.
(function () {
  const ctx = vm.createContext({});
  vm.runInContext(gerado, ctx, { filename: 'RadarNucleo_AppsScript.txt' });
  const copia = ctx.RADAR_NUCLEO;
  const real = require(path.join(RAIZ, 'radar-nucleo.js'));
  const cab = ['Fornecedor', 'Data_Inicial', 'Data_Final', 'Codigo', 'Nome', 'Codigo Barras', 'Estoque', 'Vendas', 'C. NF-e', 'Qtd. Vendas Feitas', 'Preço Cartão', 'Dias Zerado', 'Zerado Há'];
  const matriz = [cab,
    ['F1', '29/09/2026', '28/12/2026', '10', 'PISO A 60X60', '7890000000017', '120,50', '910', '29,42', 50, '59,90', 46, 0],
    ['F1', '29/09/2026', '28/12/2026', '11', '*FORA DE LINHA', '7890000000024', 0, 3, 10, 3, 50, 90, 90],
    ['F2', '29/09/2026', '28/12/2026', '12', 'ARGAMASSA', '7890000000031', '1.234,5', '6', 12.5, 2, 30, 0, 0]];
  const conta = (N) => {
    const lido = N.lerPlanilhaVendas(matriz);
    const doc = N.resumoVendas(lido.itens, '2026-12-29', 60, null, lido.periodo);
    const partes = N.dividirResumo(doc);
    const linhas = N.calcularRadar({ produtos: N.juntarResumo(partes.meta, partes.partes).produtos, periodoDias: lido.periodo ? lido.periodo.dias : 60, hoje: '2026-12-29',
      pedidos: { '10': { qtd: 5, em: '2026-12-20' } } });
    return JSON.stringify([lido, doc, partes, linhas, N.contar(linhas)]);
  };
  if (conta(copia) !== conta(real)) throw new Error('A copia gerada NAO da\' o mesmo resultado do radar-nucleo.js. Nada foi gravado.');
  if (JSON.stringify(Object.keys(copia).sort()) !== JSON.stringify(Object.keys(real).sort())) throw new Error('A copia nao exporta as mesmas funcoes do nucleo.');
})();

const atual = fs.existsSync(DESTINO) ? fs.readFileSync(DESTINO, 'utf8').replace(/\r\n/g, '\n') : null;
if (process.argv.includes('--conferir')) {
  console.log(atual === gerado
    ? '  >>> a copia do Apps Script esta\' em dia (versao ' + versao + ')'
    : '  >>> a copia do Apps Script esta\' DESATUALIZADA: rode "node testes/gerar-radar-apps-script.js" e cole no editor');
  process.exitCode = atual === gerado ? 0 : 1;
} else if (atual === gerado) {
  console.log('  >>> nada a fazer: ' + DESTINO + ' ja\' esta\' em dia (versao ' + versao + ')');
} else {
  fs.mkdirSync(path.dirname(DESTINO), { recursive: true });
  fs.writeFileSync(DESTINO, gerado);
  console.log('  >>> gravado ' + DESTINO + ' (versao ' + versao + ', ' + gerado.split('\n').length + ' linhas; do app: ' + naOrdem.join(', ') + ')');
  console.log('      cole por cima do arquivo do nucleo do Radar no editor do Apps Script.');
}
