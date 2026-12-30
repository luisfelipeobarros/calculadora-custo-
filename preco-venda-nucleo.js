/* ============================================================
   preco-venda-nucleo.js — "a venda subiu quando o preço caiu?"

   As contas da tela Preço × venda da Calculadora. Mesmo desenho dos
   outros núcleos: carregável com <script src> no navegador e com
   require() nos testes; a tela só lê do banco e formata.

   De onde vêm os dados (gravados pelo Apps Script das coletas, um
   documento por dia em config/histDia_AAAA-MM-DD):

   - vendas: texto JSON { codigo: [quantidade, valor] } com o que foi
     vendido NAQUELE dia. "{}" é dia sem venda (domingo); campo
     ausente é dia sem dado (o arquivo da loja não cobriu).
   - precos: texto JSON { codigo: [de, para] } com o preço de tabela
     (tabela CARTÃO) que mudou entre a leitura anterior e a daquele
     dia. precosDesde = dia da leitura anterior.

   Regras:

   - O relatório é lido de manhã. Mudança vista no dia D aconteceu
     entre a leitura anterior (dia P) e a manhã de D: as vendas de P
     até D-1 são INCERTAS (não se sabe a que preço saíram) e ficam
     fora da comparação. "Antes" são os dias anteriores a P; "depois"
     começa em D.
   - Compara-se a MÉDIA POR DIA, contando só os dias com dado. Com
     janela múltipla de 7, cada lado tem os mesmos dias da semana.
   - Outra mudança de preço do mesmo produto dentro da janela corta a
     janela ali: cada lado tem um preço só.
   - Sem o mínimo de dias de um lado não há comparação: "aguardando"
     (os dias depois ainda não chegaram) ou "sem base" (não há venda
     registrada antes, ou as mudanças são coladas demais).
   - Variação menor que 10% para cima ou para baixo é "venda igual".

   A conta mostra coincidência, não causa: época do ano, falta de
   estoque e promoção também mexem na venda. Não depende de
   app-shared.js.
   ============================================================ */
(function (global) {
  'use strict';

  var DIA_MS = 86400000;
  var LIMIAR_PADRAO = 0.10;   // abaixo disto a venda "não mudou"

  var LEITURAS = {
    caiuSubiu:  { rotulo: 'preço caiu, venda subiu', tom: 'bom' },
    caiuIgual:  { rotulo: 'preço caiu, venda igual', tom: 'ruim' },
    caiuCaiu:   { rotulo: 'preço caiu, venda caiu', tom: 'ruim' },
    subiuCaiu:  { rotulo: 'preço subiu, venda caiu', tom: 'ruim' },
    subiuIgual: { rotulo: 'preço subiu, venda igual', tom: 'bom' },
    subiuSubiu: { rotulo: 'preço subiu, venda subiu', tom: 'bom' },
    semVenda:   { rotulo: 'sem venda antes nem depois', tom: '' },
    aguardando: { rotulo: 'aguardando os dias depois da mudança', tom: '' },
    semBase:    { rotulo: 'sem dias de venda para comparar', tom: '' }
  };

  function ehDia(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function somarDias(iso, n) {
    var d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().substring(0, 10);
  }
  function diasEntre(de, ate) {
    return Math.round((Date.parse(ate + 'T12:00:00Z') - Date.parse(de + 'T12:00:00Z')) / DIA_MS);
  }
  function arred(n, casas) { var f = Math.pow(10, casas); return Math.round(n * f) / f; }
  function objeto(texto) {
    try {
      var o = JSON.parse(texto);
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : null;
    } catch (e) { return null; }
  }

  // docs: os documentos config/histDia_* como vieram do banco.
  // Devolve { dias: { dia: { vendas, precos, desde } }, cobertos, primeiro, ultimo }.
  //   vendas = null: dia sem dado.   cobertos = dias COM dado de venda, em ordem.
  function montarHistorico(docs) {
    var dias = {};
    (docs || []).forEach(function (d) {
      if (!d || !ehDia(d.dia)) return;
      var reg = { vendas: null, precos: null, desde: null };
      if (typeof d.vendas === 'string') reg.vendas = objeto(d.vendas);
      if (typeof d.precos === 'string') {
        reg.precos = objeto(d.precos);
        var desde = String(d.precosDesde || '').substring(0, 10);
        if (ehDia(desde) && desde < d.dia) reg.desde = desde;
      }
      dias[d.dia] = reg;
    });
    var cobertos = Object.keys(dias).filter(function (k) { return !!dias[k].vendas; }).sort();
    return { dias: dias, cobertos: cobertos, primeiro: cobertos[0] || null, ultimo: cobertos[cobertos.length - 1] || null };
  }

  // O produto nos dias COM dado de [ini, fim]:
  // { ini, fim, dias, qtd, valor, mediaDia, valorDia, precoMedio }.
  // precoMedio = preço praticado (valor ÷ quantidade), não o de tabela.
  function somarPeriodo(hist, codigo, ini, fim) {
    var r = { ini: ini, fim: fim, dias: 0, qtd: 0, valor: 0, mediaDia: null, valorDia: null, precoMedio: null };
    if (!hist || !ehDia(ini) || !ehDia(fim) || ini > fim) return r;
    for (var d = ini, n = 0; d <= fim && n < 800; d = somarDias(d, 1), n++) {
      var reg = hist.dias[d];
      if (!reg || !reg.vendas) continue;
      r.dias++;
      var par = reg.vendas[codigo];
      if (par) { r.qtd += Number(par[0]) || 0; r.valor += Number(par[1]) || 0; }
    }
    r.qtd = arred(r.qtd, 3); r.valor = arred(r.valor, 2);
    if (r.dias) { r.mediaDia = r.qtd / r.dias; r.valorDia = r.valor / r.dias; }
    if (r.qtd > 0 && r.valor > 0) r.precoMedio = arred(r.valor / r.qtd, 2);
    return r;
  }

  // Todas as mudanças de preço de tabela, por produto, em ordem de dia:
  // { codigo: [ { dia, desde, de, para } ] }.
  function mudancasPorProduto(hist) {
    var por = {};
    Object.keys((hist && hist.dias) || {}).sort().forEach(function (dia) {
      var reg = hist.dias[dia];
      if (!reg.precos) return;
      var desde = reg.desde || somarDias(dia, -1);
      Object.keys(reg.precos).forEach(function (cod) {
        var p = reg.precos[cod];
        var de = Number(p && p[0]), para = Number(p && p[1]);
        if (!(de > 0) || !(para > 0) || Math.abs(de - para) < 0.005) return;
        (por[cod] = por[cod] || []).push({ dia: dia, desde: desde, de: de, para: para });
      });
    });
    return por;
  }

  // A lista da tela: cada mudança de preço com a venda antes e depois.
  // opcoes: { janela (dias de cada lado; 14), minimoDias (min(janela, 7)), limiar (0.10) }
  function mudancasDePreco(hist, opcoes) {
    var o = opcoes || {};
    var janela = Math.max(1, Math.round(Number(o.janela) || 14));
    var minimo = o.minimoDias != null ? Number(o.minimoDias) : Math.min(janela, 7);
    var limiar = o.limiar != null ? Number(o.limiar) : LIMIAR_PADRAO;
    var por = mudancasPorProduto(hist);
    var lista = [];
    Object.keys(por).forEach(function (cod) {
      var ms = por[cod];
      ms.forEach(function (m, i) {
        var antesIni = somarDias(m.desde, -janela), antesFim = somarDias(m.desde, -1);
        var depoisIni = m.dia, depoisFim = somarDias(m.dia, janela - 1);
        // Cada lado com um preço só: outra mudança do mesmo produto corta a janela.
        if (i > 0 && ms[i - 1].dia > antesIni) antesIni = ms[i - 1].dia;
        if (i < ms.length - 1 && somarDias(ms[i + 1].desde, -1) < depoisFim) depoisFim = somarDias(ms[i + 1].desde, -1);
        var antes = somarPeriodo(hist, cod, antesIni, antesFim);
        var depois = somarPeriodo(hist, cod, depoisIni, depoisFim);
        var varPreco = (m.para - m.de) / m.de;
        var varVenda = null, varValor = null, leitura;
        if (antes.dias < minimo) leitura = 'semBase';
        else if (depois.dias < minimo) leitura = (hist.ultimo && hist.ultimo >= depoisFim) ? 'semBase' : 'aguardando';
        else if (!(antes.qtd > 0) && !(depois.qtd > 0)) leitura = 'semVenda';
        else {
          if (antes.mediaDia > 0) varVenda = (depois.mediaDia - antes.mediaDia) / antes.mediaDia;
          if (antes.valorDia > 0) varValor = (depois.valorDia - antes.valorDia) / antes.valorDia;
          // Não vendia e passou a vender: subiu, sem percentual para mostrar.
          // Arredondado: 9 contra 10 por dia tem de dar -10% certinho, não -9,9999%.
          var v = varVenda == null ? null : arred(varVenda, 4);
          var subiu = v == null ? true : v >= limiar;
          var caiu = v != null && v <= -limiar;
          leitura = (varPreco < 0 ? 'caiu' : 'subiu') + (subiu ? 'Subiu' : caiu ? 'Caiu' : 'Igual');
        }
        lista.push({
          codigo: cod, dia: m.dia, desde: m.desde, de: m.de, para: m.para, varPreco: varPreco,
          antes: antes, depois: depois, varVenda: varVenda, varValor: varValor, leitura: leitura
        });
      });
    });
    lista.sort(function (a, b) {
      return a.dia !== b.dia ? (a.dia < b.dia ? 1 : -1) : (Math.abs(b.varPreco) - Math.abs(a.varPreco)) || (a.codigo < b.codigo ? -1 : 1);
    });
    return lista;
  }

  // Quantas mudanças em cada leitura (os contadores do alto da tela).
  function contar(lista) {
    var c = { total: 0, caiu: 0, subiu: 0 };
    Object.keys(LEITURAS).forEach(function (k) { c[k] = 0; });
    (lista || []).forEach(function (m) {
      c.total++;
      if (m.varPreco < 0) c.caiu++; else c.subiu++;
      if (c[m.leitura] != null) c[m.leitura]++;
    });
    return c;
  }

  // Preço de tabela do produto num dia, pelo que se sabe das mudanças:
  // depois da última mudança até aquele dia vale o "para" dela; antes da
  // primeira, o "de" dela. Sem mudança conhecida, o preço atual (ou null).
  function precoDeTabelaEm(mudancas, dia, precoAtual) {
    var ms = mudancas || [];
    if (!ms.length) return precoAtual > 0 ? precoAtual : null;
    var p = ms[0].de;
    for (var i = 0; i < ms.length; i++) { if (ms[i].dia <= dia) p = ms[i].para; else break; }
    return p;
  }

  // Semana a semana (segunda a domingo) de um produto, da mais recente
  // para a mais antiga, até `quantas`. Só entram semanas com algum dia
  // com dado. { ini, fim, dias, qtd, valor, precoMedio, precoTabela }
  function semanasDoProduto(hist, codigo, quantas, precoAtual) {
    if (!hist || !hist.ultimo) return [];
    var ms = mudancasPorProduto(hist)[codigo] || [];
    var dow = new Date(hist.ultimo + 'T12:00:00Z').getUTCDay();          // 0 = domingo
    var ini = somarDias(hist.ultimo, -((dow + 6) % 7));                   // a segunda da última semana
    var saida = [];
    for (var n = 0; n < (quantas || 26) && somarDias(ini, 6) >= hist.primeiro; n++, ini = somarDias(ini, -7)) {
      var s = somarPeriodo(hist, codigo, ini, somarDias(ini, 6));
      if (!s.dias) continue;
      s.precoTabela = precoDeTabelaEm(ms, s.fim, precoAtual);
      s.mudou = ms.some(function (m) { return m.dia >= s.ini && m.dia <= s.fim; });
      saida.push(s);
    }
    return saida;
  }

  var PrecoVendaNucleo = {
    LEITURAS: LEITURAS,
    somarDias: somarDias,
    diasEntre: diasEntre,
    montarHistorico: montarHistorico,
    somarPeriodo: somarPeriodo,
    mudancasPorProduto: mudancasPorProduto,
    mudancasDePreco: mudancasDePreco,
    contar: contar,
    precoDeTabelaEm: precoDeTabelaEm,
    semanasDoProduto: semanasDoProduto
  };

  global.PrecoVendaNucleo = PrecoVendaNucleo;
  if (typeof module === 'object' && module.exports) module.exports = PrecoVendaNucleo;
})(typeof window !== 'undefined' ? window : globalThis);
