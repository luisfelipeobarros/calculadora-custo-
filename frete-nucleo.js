/* ============================================================
   frete-nucleo.js — quanto custa trazer o piso (31/12/2026).

   Cada fornecedor cobra o frete de um jeito, e o mesmo fornecedor pode
   ter dois: a Cerbras de Conde/PB e' um valor fixo por viagem, a do Ceara
   e' por tonelada. A tabela (config/fretes, editada no Radar) tem uma
   linha para cada jeito:

   { forn (trecho do nome), formatos ('' = todos os outros), origem,
     tipo: 'tonelada' | 'viagem' | 'm2', valor (R$), carga (t por viagem) }

   - Vale a linha que lista o formato do produto; sem ela, a linha sem
     formato. Empate: o trecho de nome mais longo.
   - 'viagem': o caminhao custa o mesmo cheio ou vazio. Para o custo por
     m2 divide-se pela carga da viagem, que e' a carga normal, nao um
     palpite: quem edita ve' o R$/t ao lado.
   - O dashboard usa esta mesma tabela (o Apps Script copia para a
     planilha todo dia).

   Puro: nada de Firebase nem de tela. Vem DEPOIS de palete-nucleo.js.
   ============================================================ */
(function (global) {
  'use strict';

  var no = typeof module === 'object' && module.exports;
  var App = no ? require('./app-shared.js') : global.App;
  var P = no ? require('./palete-nucleo.js') : global.PaleteNucleo;
  if (!App || !P) throw new Error('frete-nucleo.js precisa de app-shared.js e palete-nucleo.js carregados antes.');

  var TIPOS = { tonelada: 'Por tonelada', viagem: 'Fixo por viagem', m2: 'Por m²' };

  function num(t) { return t === '' || t == null ? NaN : Number(String(t).replace(',', '.')); }
  function texto(v) { return App.normalizarTexto(v).replace(/[^a-z0-9]+/g, ' ').trim(); }

  function conferirTabela(tabela) {
    var vistos = {}, r = { linhas: [], erros: [] };
    (tabela || []).forEach(function (l, i) {
      var onde = 'linha ' + (i + 1) + ' (' + (l.forn || 'sem fornecedor') + (l.formatos ? ' ' + l.formatos : '') + ')', valor = num(l.valor), carga = num(l.carga);
      if (!texto(l.forn)) { r.erros.push(onde + ': falta o fornecedor'); return; }
      if (!Object.prototype.hasOwnProperty.call(TIPOS, l.tipo)) { r.erros.push(onde + ': escolha a cobrança'); return; }
      if (!(valor > 0)) { r.erros.push(onde + ': falta o valor do frete'); return; }
      if (l.tipo === 'viagem' && !(carga > 0 && carga <= 60)) { r.erros.push(onde + ': diga quantas toneladas vêm por viagem (até 60)'); return; }
      var fmts = P.formatosDaLinha(l.formatos);
      if (String(l.formatos || '').trim() && !fmts.length) { r.erros.push(onde + ': formato inválido'); return; }
      var rep = (fmts.length ? fmts : ['']).filter(function (f) { var k = texto(l.forn) + '|' + f, v = vistos[k]; vistos[k] = 1; return v; });
      if (rep.length) { r.erros.push(onde + ': ' + (rep[0] || 'fornecedor sem formato') + ' já está em outra linha'); return; }
      r.linhas.push({ forn: String(l.forn).trim(), formatos: String(l.formatos || '').trim(), origem: String(l.origem || '').trim(), tipo: l.tipo, valor: valor, carga: l.tipo === 'viagem' ? carga : null });
    });
    return r;
  }

  function preparar(tabela) {
    return conferirTabela(tabela).linhas.map(function (l) { return { regra: l, forn: ' ' + texto(l.forn) + ' ', fmts: P.formatosDaLinha(l.formatos) }; });
  }
  // produto: { nome, fornecedor, fornecedorNota } -> a linha da tabela, ou null.
  function regraDoProduto(produto, pronta) {
    var forn = ' ' + texto((produto.fornecedor || '') + ' ' + (produto.fornecedorNota || '')) + ' ', fmt = P.formatoDoNome(produto.nome);
    var c = pronta.filter(function (l) { return forn.indexOf(l.forn) !== -1; });
    var f = c.filter(function (l) { return fmt && l.fmts.indexOf(fmt) !== -1; });
    if (!f.length) f = c.filter(function (l) { return !l.fmts.length; });
    return f.length ? f.reduce(function (m, l) { return l.forn.length > m.forn.length ? l : m; }).regra : null;
  }

  // R$ por tonelada; null no frete por m2, que nao depende do peso.
  function porTonelada(r) {
    if (!r || !(num(r.valor) > 0)) return null;
    return r.tipo === 'tonelada' ? num(r.valor) : r.tipo === 'viagem' && num(r.carga) > 0 ? num(r.valor) / num(r.carga) : null;
  }
  // R$ por m2 de um produto de kgM2; null se falta o peso.
  function porM2(r, kgM2) {
    if (r && r.tipo === 'm2') return num(r.valor) > 0 ? num(r.valor) : null;
    var t = porTonelada(r);
    return t != null && kgM2 > 0 ? t * kgM2 / 1000 : null;
  }

  // Separa a compra pela regra do frete: cada origem enche o seu caminhao.
  // itens: [{ linha, m2 }] -> [{ regra (ou null), carga, viagens, valor (R$, ou null) }]
  function cargas(itens, tabela, limiteKg) {
    var pronta = preparar(tabela), grupos = [];
    (itens || []).forEach(function (i) {
      if (!(i.m2 > 0) || !i.linha.palete) return;
      var r = regraDoProduto(i.linha, pronta), g = grupos.filter(function (x) { return x.regra === r; })[0];
      if (!g) grupos.push(g = { regra: r, itens: [], m2: 0 });
      g.itens.push(i); g.m2 += i.m2;
    });
    return grupos.map(function (g) {
      var r = g.regra, fixo = !!r && r.tipo === 'viagem', c = P.carga(g.itens, fixo ? r.carga * 1000 : limiteKg);
      var viagens = c.kg ? c.cheias + (c.resto > 0 ? 1 : 0) : 0;
      var valor = !r ? null : r.tipo === 'm2' ? g.m2 * r.valor : !c.kg ? null : fixo ? viagens * r.valor : c.kg / 1000 * r.valor;
      return { regra: r, carga: c, viagens: viagens, valor: valor == null ? null : App.centavos(valor) };
    }).sort(function (a, b) { return b.carga.kg - a.carga.kg; });
  }
  function reais(v) { return 'R$ ' + Math.round(v).toLocaleString('pt-BR'); }
  // Uma frase por origem; o nome da origem so' aparece quando ha' mais de uma.
  function textos(grupos) {
    var g = (grupos || []).filter(function (x) { return x.carga.kg; });
    return g.map(function (x) {
      var fixo = !!x.regra && x.regra.tipo === 'viagem';
      return (g.length > 1 ? ((x.regra && x.regra.origem) || (x.regra && x.regra.formatos) || 'Outros formatos') + ': ' : '') +
        P.textoCarga(x.carga, fixo ? 'viagem' : 'carreta') +
        (x.valor ? ' · frete ' + reais(x.valor) + (fixo ? ' (' + x.viagens + ' x ' + reais(x.regra.valor) + ')' : '') : '');
    });
  }

  var api = { TIPOS: TIPOS, conferirTabela: conferirTabela, preparar: preparar, regraDoProduto: regraDoProduto, porTonelada: porTonelada, porM2: porM2, cargas: cargas, textos: textos };
  if (no) module.exports = api;
  else global.FreteNucleo = api;
})(typeof window !== 'undefined' ? window : this);
