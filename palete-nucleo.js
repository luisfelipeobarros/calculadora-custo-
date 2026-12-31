/* ============================================================
   palete-nucleo.js — compra de piso em PALETE FECHADO (31/12/2026).

   A fabrica so' vende palete inteiro: palete de 70 m2 se compra 70,
   140, 210... O Radar sugere os m2 que faltam; aqui a sugestao vira um
   numero de paletes.

   - A tabela (config/paletes, editada no proprio Radar) diz quantas
     caixas vao no palete de cada fornecedor e tamanho de caixa. O m2 do
     palete e' caixas x m2 da caixa, nunca digitado: assim ele fecha com
     o que vem na nota.
   - O m2 da caixa e o formato saem do NOME do produto no sistema
     ("PISO A 60X60 (CX2,53MT)").
   - Regra 'proximo': o numero de paletes mais perto da falta, no minimo
     1. Regra 'cima': sempre o suficiente para cobrir a falta.
   - Produto em que UM palete ja' passaria dos dias de baixo giro sai de
     Comprar e vai para Conferir: a compra pode nao valer a pena.
   - A linha pode trazer o peso bruto por m2 (kgM2), tirado das notas. Com
     ele o Radar soma o peso da compra e diz quanto falta para fechar a
     carreta. Sem peso, o item e' contado a parte, nunca estimado.
   - Sem palete na tabela, a sugestao fica em m2, como era, e a tela
     avisa. Nada e' arredondado por um palpite.

   Puro: nada de Firebase nem de tela. Vem DEPOIS de app-shared.js.
   ============================================================ */
(function (global) {
  'use strict';

  var App = (typeof module === 'object' && module.exports)
    ? require('./app-shared.js')
    : global.App;
  if (!App || !App.centavos) throw new Error('palete-nucleo.js precisa de app-shared.js carregado antes.');

  var REGRAS = { proximo: 'palete mais próximo', cima: 'sempre para cima' };
  var FOLGA_CARGA = 0.02; // carga a menos de 2% do limite conta como cheia: o peso da nota varia
  var TOLERANCIA_CAIXA = 0.006; // 2,53 no nome x 2,53 na tabela, sem depender do ponto flutuante

  function num(t) { return Number(String(t).replace(',', '.')); }
  function r2(v) { return Math.round(v * 100) / 100; }
  function texto(v) { return App.normalizarTexto(v).replace(/[^a-z0-9]+/g, ' ').trim(); }

  // "PISO A 60X60 (CX2,53MT)" -> 2.53; "(2MTS)", "(C2,32MT)", "2,16MT" tambem.
  function m2DaCaixa(nome) {
    var n = String(nome || '').toUpperCase();
    var m = n.match(/\bCX\.?\s*(\d+(?:[.,]\d+)?)/) || n.match(/\(\s*C?\s*(\d+(?:[.,]\d+)?)\s*M/) || n.match(/\(\s*(\d[.,]\d+)\s*\)/) || n.match(/(\d[.,]\d+)\s*M(?:T|TS|2|²)?\b/);
    var v = m ? num(m[1]) : null;
    return v > 0 && v < 10 ? v : null;
  }
  // Um lado do formato em cm: "1,20" (metros) -> 120; "94,5" fica 94.5.
  function lado(t) { var v = num(t); return r2(v < 4 ? v * 100 : v); }
  // "60X1,20" -> "60x120"; "OREGON 45 (CX" -> "45"; sem formato -> ''.
  function formatoDoNome(nome) {
    var n = String(nome || '').toUpperCase();
    var m = n.match(/(\d{1,3}(?:[.,]\d+)?|[.,]\d+)\s*X\s*(\d{1,3}(?:[.,]\d+)?)(?!\d)/);
    if (m) return lado(m[1].replace(/^[.,]/, '')) + 'x' + lado(m[2]);
    m = n.match(/\b(\d{2})\s*(?:A\s*)?\(/);
    return m ? String(Number(m[1])) : '';
  }
  // A tabela aceita mais de um formato na linha: "45x45, 45".
  function formatosDaLinha(t) {
    return String(t || '').split(/[;/]|,\s+/).map(function (f) {
      var p = f.trim().toUpperCase().split(/\s*X\s*/);
      if (!p[0]) return '';
      return p.length === 2 ? lado(p[0]) + 'x' + lado(p[1]) : String(num(p[0]) || '');
    }).filter(Boolean);
  }

  function m2DoPalete(linha) { return r2(num(linha.cx) * Number(linha.caixas)); }

  // Linha da tabela com algo faltando nao vale: { linhas boas, erros }.
  function conferirTabela(tabela) {
    var vistos = {}, r = { linhas: [], erros: [] };
    (tabela || []).forEach(function (l, i) {
      var cx = num(l.cx), caixas = Number(l.caixas), onde = 'linha ' + (i + 1) + ' (' + (l.forn || 'sem fornecedor') + ' ' + (l.formato || '') + ')';
      if (!texto(l.forn)) { r.erros.push(onde + ': falta o fornecedor'); return; }
      if (!(cx > 0 && cx < 10)) { r.erros.push(onde + ': m² por caixa inválido'); return; }
      if (!(caixas > 0 && caixas === Math.round(caixas))) { r.erros.push(onde + ': caixas por palete tem de ser um número inteiro'); return; }
      var temKg = l.kgM2 !== '' && l.kgM2 != null, kgM2 = temKg ? num(l.kgM2) : null;
      // Piso pesa de 11 a 22 kg/m2; fora de 5 a 40 e' peso de caixa ou de palete digitado aqui.
      if (temKg && !(kgM2 >= 5 && kgM2 <= 40)) { r.erros.push(onde + ': peso por m² inválido (o normal é de 11 a 22 kg)'); return; }
      var ch = [texto(l.forn), formatosDaLinha(l.formato).join(), cx].join('|');
      if (vistos[ch]) { r.erros.push(onde + ': repetida'); return; }
      vistos[ch] = 1;
      r.linhas.push({ forn: String(l.forn).trim(), formato: String(l.formato || '').trim(), cx: cx, caixas: caixas, kgM2: kgM2 });
    });
    return r;
  }

  // Indice pronto da tabela, para nao refazer as contas a cada produto.
  function preparar(tabela) {
    return conferirTabela(tabela).linhas.map(function (l) {
      return { forn: ' ' + texto(l.forn) + ' ', formatos: formatosDaLinha(l.formato), cx: l.cx, caixas: l.caixas, m2: m2DoPalete(l), kgM2: l.kgM2 };
    });
  }
  // produto: { nome, fornecedor, fornecedorNota }. -> { caixas, cx, m2, kgM2 (ou null) } ou null.
  // Mesma caixa em dois formatos do fornecedor (Karina 75x75 e 57x57):
  // decide o formato; se o nome nao diz, ninguem adivinha. Formato que a
  // tabela nao lista tambem nao vale, mesmo com a caixa igual: outro
  // tamanho de peca pode ter outro palete.
  function paleteDoProduto(produto, tabela) {
    var forn = ' ' + texto((produto.fornecedor || '') + ' ' + (produto.fornecedorNota || '')) + ' ';
    var cx = m2DaCaixa(produto.nome), fmt = formatoDoNome(produto.nome);
    var c = tabela.filter(function (l) { return forn.indexOf(l.forn) !== -1 && (cx == null || Math.abs(l.cx - cx) < TOLERANCIA_CAIXA); });
    var noFormato = c.filter(function (l) { return fmt && l.formatos.indexOf(fmt) !== -1; });
    if (noFormato.length) c = noFormato;
    else if (cx == null || fmt) return null;
    if (!c.length || c.some(function (l) { return l.caixas !== c[0].caixas || l.cx !== c[0].cx; })) return null;
    return { caixas: c[0].caixas, cx: c[0].cx, m2: c[0].m2, kgM2: c[0].kgM2 };
  }

  function quantosPaletes(falta, m2, regra) {
    if (!(falta > 0) || !(m2 > 0)) return 0;
    var p = falta / m2;
    return Math.max(1, regra === 'cima' ? Math.ceil(p - 0.001) : Math.round(p));
  }

  // Muda as linhas do Radar no lugar. o: { regra, diasBaixoGiro, ehPiso(linha) }
  // l.palete = { m2, caixas, cx, qtd, falta, dura, lento } (qtd 0 = nada a comprar);
  // l.semPalete = true no piso que a tabela nao cobre.
  function aplicar(linhas, tabela, o) {
    var t = preparar(tabela), op = o || {};
    if (!t.length) return linhas;
    (linhas || []).forEach(function (l) {
      if (l.palete || l.semPalete || (op.ehPiso && !op.ehPiso(l))) return;
      var p = paleteDoProduto(l, t);
      if (!p) { l.semPalete = true; return; }
      l.palete = { m2: p.m2, caixas: p.caixas, cx: p.cx, kgM2: p.kgM2, qtd: quantosPaletes(l.sugestao, p.m2, op.regra), falta: l.sugestao };
      if (!l.palete.qtd) return;
      l.sugestao = r2(l.palete.qtd * p.m2);
      l.valorSugestao = l.custo != null ? App.centavos(l.sugestao * l.custo) : null;
      l.palete.dura = l.mediaDia > 0 ? Math.round((Math.max(0, l.estoque) + p.m2) / l.mediaDia) : null;
      l.palete.lento = l.palete.qtd === 1 && op.diasBaixoGiro > 0 && (l.palete.dura == null || l.palete.dura > op.diasBaixoGiro);
      if (l.palete.lento && l.flags && l.flags.comprar) { l.flags.comprar = false; l.flags.conferir = true; }
    });
    return linhas;
  }

  // Peso bruto de `m2` metros do produto, em kg; null se nao se sabe.
  function pesoDe(linha, m2) {
    var p = linha && linha.palete;
    return p && p.kgM2 > 0 ? m2 * p.kgM2 : null;
  }
  // itens: [{ linha, m2 }]; limiteKg = quanto a carreta leva.
  // -> { kg, semPeso (itens), cheias (carretas completas), resto, falta, paletes }
  //    falta = kg para completar a ultima carreta; paletes = quantos paletes
  //    do peso medio desta compra cabem nessa falta.
  function carga(itens, limiteKg) {
    var r = { kg: 0, semPeso: 0, cheias: 0, resto: 0, falta: 0, paletes: 0 }, qtdPal = 0;
    (itens || []).forEach(function (i) {
      if (!(i.m2 > 0)) return;
      var kg = pesoDe(i.linha, i.m2);
      if (kg == null) { r.semPeso++; return; }
      r.kg += kg; qtdPal += i.m2 / i.linha.palete.m2;
    });
    r.kg = Math.round(r.kg);
    if (!(limiteKg > 0) || !r.kg) return r;
    r.cheias = Math.floor(r.kg / limiteKg + FOLGA_CARGA);
    r.resto = Math.max(0, r.kg - r.cheias * limiteKg);
    if (r.cheias && r.resto <= limiteKg * FOLGA_CARGA) r.resto = 0;
    r.falta = r.resto > 0 ? limiteKg - r.resto : 0;
    r.paletes = qtdPal > 0 ? Math.floor(r.falta / (r.kg / qtdPal)) : 0;
    return r;
  }
  function toneladas(kg) { return (kg / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' t'; }
  // veiculo: 'carreta' (padrao) ou 'viagem', as duas no feminino.
  function textoCarga(c, veiculo) {
    if (!c || !c.kg) return '';
    var um = veiculo || 'carreta', varios = um === 'viagem' ? 'viagens' : um + 's';
    return toneladas(c.kg) + (c.cheias ? ' · ' + c.cheias + ' ' + (c.cheias === 1 ? um + ' cheia' : varios + ' cheias') + (c.resto ? ' + ' + toneladas(c.resto) : '') : '') +
      (c.falta ? ' · faltam ' + toneladas(c.falta) + ' para ' + (c.cheias ? 'fechar a próxima' : 'fechar a ' + um) + (c.paletes ? ' (cerca de ' + plural(c.paletes) + ')' : '') : '') +
      (c.semPeso ? ' · ' + c.semPeso + ' item(ns) sem peso' : '');
  }

  function plural(n) { return n + (n === 1 ? ' palete' : ' paletes'); }

  var api = {
    REGRAS: REGRAS, m2DaCaixa: m2DaCaixa, formatoDoNome: formatoDoNome, formatosDaLinha: formatosDaLinha,
    m2DoPalete: m2DoPalete, conferirTabela: conferirTabela, preparar: preparar, paleteDoProduto: paleteDoProduto,
    quantosPaletes: quantosPaletes, aplicar: aplicar, pesoDe: pesoDe, carga: carga, textoCarga: textoCarga, plural: plural
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.PaleteNucleo = api;
})(typeof window !== 'undefined' ? window : this);
