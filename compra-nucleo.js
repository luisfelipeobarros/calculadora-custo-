/* ============================================================
   compra-nucleo.js — o lado do PAGAMENTO e do PAPEL de uma compra
   montada no Radar (31/12/2026).

   O Radar diz o que comprar; aqui se responde: comprando hoje deste
   fornecedor, em que meses as parcelas caem, e esses meses ainda cabem
   no limite de pagamento do Painel?

   - Prazo do fornecedor: o que mais se repete nos ultimos 3 DIAS de
     compra (varias notas no mesmo dia contam como uma compra; vale a de
     maior valor). Dois prazos com ate' 5 dias de diferenca em cada
     parcela sao o mesmo, como na tela Fornecedores do Controle de Notas.
     E' sempre um prazo que existiu numa nota, nunca uma media.
   - Nota sem boleto (bonificacao, remessa) nao conta como "a' vista".
   - A nota e' do fornecedor do RADAR quando os codigos de barras dela
     sao de produtos dele; o nome do emitente so' vale na falta disso.
   - Limite do mes: vem pronto do painel-nucleo.js (60% do objetivo).
     Usado do mes = boletos das notas + pedidos que ainda nao tem nota,
     como se fossem faturados hoje.
   - Mes sem objetivo cadastrado nao tem limite: nao fica vermelho.

   Puro: nada de Firebase nem de tela. Vem DEPOIS de app-shared.js.
   ============================================================ */
(function (global) {
  'use strict';

  var App = (typeof module === 'object' && module.exports)
    ? require('./app-shared.js')
    : global.App;
  if (!App || !App.centavos) throw new Error('compra-nucleo.js precisa de app-shared.js carregado antes.');

  var TOLERANCIA_DIAS = 5;
  var COMPRAS_NA_MODA = 3;
  var MINIMO_DO_MAIOR = 0.10;
  var BUSCA_MAX_DIAS = 120; // ate' onde procurar a data de "faturar a partir de"
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  function digitos(v) { return String(v == null ? '' : v).replace(/[^0-9]/g, ''); }
  function nomeForn(v) { return App.normalizarTexto(v).replace(/[^a-z0-9]+/g, ' ').trim(); }
  function rotuloMes(mes) { return MESES[Number(mes.slice(5, 7)) - 1] + '/' + mes.slice(2, 4); }

  /* ---------- 0. Marca propria que fatura por outra fabrica ---------- */

  // A marca aluga o forno e a nota sai pela fabrica: no ERP as duas tem o
  // mesmo fornecedor, mas a negociacao e' outra. So' o nome do produto
  // separa. Mesmas regras do dashboard de vendas (Dashboard_Automatico.gs):
  // mudou aqui, mudar la'. Os nomes sao os de REGRAS_FORNECEDOR
  // (app-shared.js), que faz o mesmo pelos produtos da NOTA.
  var MARCAS_PROPRIAS = [
    { fabrica: /\bcerbras\b/, produto: /\bcercamp\b/, nome: 'Cerbras (Cercamp)', marca: 'CERCAMP' },
    { fabrica: /^incenor\b/, produto: /\bisa\b|isadora/, nome: 'Incenor (Isadora)', marca: 'ISADORA' }
  ];
  // Muda as linhas do Radar no lugar: fornecedor vira a marca;
  // fornecedorNota guarda quem emite a nota.
  function separarMarcas(linhas) {
    (linhas || []).forEach(function (l) {
      if (!l.fornecedor || l.fornecedorNota) return;
      var f = App.normalizarTexto(l.fornecedor), p = App.normalizarTexto(l.nome);
      var r = MARCAS_PROPRIAS.filter(function (x) { return x.fabrica.test(f) && x.produto.test(p); })[0];
      if (r) { l.fornecedorNota = l.fornecedor + ' (' + r.marca + ')'; l.fornecedor = r.nome; }
    });
    return linhas;
  }

  /* ---------- 1. De qual fornecedor e' a nota, e em que prazo ---------- */

  // produtos: [{ ean, fornecedor }] (as linhas do Radar). Codigo de
  // barras repetido em fornecedores diferentes nao decide nada.
  function indiceFornecedores(produtos) {
    var porEan = {}, porNome = {};
    (produtos || []).forEach(function (p) {
      if (!p.fornecedor) return;
      porNome[nomeForn(p.fornecedor)] = p.fornecedor;
      var e = digitos(p.ean);
      if (!e) return;
      porEan[e] = (porEan[e] && porEan[e] !== p.fornecedor) ? '?' : p.fornecedor;
    });
    return { porEan: porEan, porNome: porNome };
  }
  function fornecedorDaNota(nota, indice) {
    var votos = {}, melhor = null;
    ((nota && nota.itens) || []).forEach(function (it) {
      var f = indice.porEan[digitos(it && it.ean)];
      if (!f || f === '?') return;
      votos[f] = (votos[f] || 0) + 1;
      if (!melhor || votos[f] > votos[melhor]) melhor = f;
    });
    return melhor || indice.porNome[nomeForn(nota && nota.nomeEmitente)] || null;
  }

  // o: { notas [{ chave, dataEmissao, nomeEmitente, itens }], duplicatas
  //      [{ chaveAcesso, vencimento, valor }], cancelada(chave), indice }
  // -> { fornecedor: [{ em, dias, valor }] }, da mais nova para a mais antiga.
  function comprasPorFornecedor(o) {
    var dup = {}, saida = {};
    (o.duplicatas || []).forEach(function (d) {
      if (d && d.chaveAcesso && d.vencimento) (dup[d.chaveAcesso] || (dup[d.chaveAcesso] = [])).push(d);
    });
    (o.notas || []).forEach(function (n) {
      var parcelas = n && dup[n.chave];
      if (!parcelas || !n.dataEmissao || (o.cancelada && o.cancelada(n.chave))) return;
      var f = fornecedorDaNota(n, o.indice);
      if (!f) return;
      var em = String(n.dataEmissao).slice(0, 10);
      (saida[f] || (saida[f] = [])).push({
        em: em,
        dias: parcelas.map(function (d) { return App.diasEntre(em, d.vencimento); }).sort(function (a, b) { return a - b; }),
        valor: App.centavos(parcelas.reduce(function (s, d) { return s + (Number(d.valor) || 0); }, 0))
      });
    });
    Object.keys(saida).forEach(function (f) { saida[f].sort(function (a, b) { return b.em.localeCompare(a.em) || b.valor - a.valor; }); });
    return saida;
  }

  function mesmoPrazo(a, b) {
    return a.length === b.length && a.every(function (v, i) { return Math.abs(v - b[i]) <= TOLERANCIA_DIAS; });
  }
  // compras de UM fornecedor -> { dias, vezes, de, ultima, outro } ou null.
  // Dia de compra pequeno (menos de 10% do maior dia do periodo) nao conta:
  // e' complemento, amostra ou acerto, muitas vezes pago 'a vista, e
  // dizia "1 dia" de um fornecedor que vende parcelado.
  // outro = o prazo mais comum do periodo inteiro, quando e' diferente do
  // escolhido (fornecedor que fatura por duas empresas, cada uma com o seu).
  function prazoHabitual(compras, quantas) {
    var porDia = {};
    (compras || []).forEach(function (c) {
      if (!c.dias.length) return;
      var d = porDia[c.em] || (porDia[c.em] = { em: c.em, dias: c.dias, maior: c.valor, total: 0 });
      d.total += c.valor;
      if (c.valor > d.maior) { d.maior = c.valor; d.dias = c.dias; }
    });
    var dias = Object.keys(porDia).map(function (k) { return porDia[k]; });
    if (!dias.length) return null;
    var maiorDia = Math.max.apply(null, dias.map(function (d) { return d.total; }));
    dias = dias.filter(function (d) { return d.total >= MINIMO_DO_MAIOR * maiorDia; })
      .sort(function (a, b) { return b.em.localeCompare(a.em); });
    function moda(lista) { // empate: vale a mais nova (vem primeiro)
      var m = null;
      lista.forEach(function (c) {
        var vezes = lista.filter(function (x) { return mesmoPrazo(c.dias, x.dias); }).length;
        if (!m || vezes > m.vezes) m = { dias: c.dias, vezes: vezes, de: lista.length };
      });
      return m;
    }
    var r = moda(dias.slice(0, quantas || COMPRAS_NA_MODA)), geral = moda(dias);
    r.ultima = dias[0].em;
    r.outro = (geral.vezes > 1 && !mesmoPrazo(geral.dias, r.dias)) ? geral : null;
    return r;
  }
  function prazosPorFornecedor(compras) {
    var p = {};
    Object.keys(compras || {}).forEach(function (f) { var x = prazoHabitual(compras[f]); if (x) p[f] = x; });
    return p;
  }

  /* ---------- 2. Parcelas x limite do mes ---------- */

  // Parcelas iguais; o centavo que sobra vai na ultima.
  function parcelas(valor, dias, emissao) {
    var n = dias.length, cada = Math.floor(Math.round(valor * 100) / n) / 100;
    return dias.map(function (d, i) {
      var venc = App.somarDias(emissao, d);
      return { venc: venc, mes: venc.slice(0, 7), valor: i === n - 1 ? App.centavos(valor - cada * (n - 1)) : cada };
    });
  }

  // Boletos por mes: { mes: valor }, sem as notas canceladas.
  function aPagarPorMes(duplicatas, cancelada) {
    var m = {};
    (duplicatas || []).forEach(function (d) {
      if (!d || !d.vencimento || (cancelada && cancelada(d.chaveAcesso))) return;
      var k = String(d.vencimento).slice(0, 7);
      m[k] = App.centavos((m[k] || 0) + (Number(d.valor) || 0));
    });
    return m;
  }

  // O que ja' foi pedido e ainda nao tem nota: o "aberto" da carteira do
  // Radar (pedido velho ou entregue ja' vem zerado de la') e a marca
  // "Pedido feito". Pelo custo da ultima compra, sem ST nem frete.
  function comprometidoPorMes(linhas, prazos, hoje) {
    var porForn = {}, r = { porMes: {}, total: 0, semPrazo: 0 };
    (linhas || []).forEach(function (l) {
      var qtd = l.carteira && l.carteira.aberto > 0 ? l.carteira.aberto
        : (l.flags && l.flags.pedidoFeito && l.pedido ? Number(l.pedido.qtd) || 0 : 0);
      var v = qtd * (Number(l.custo) || 0);
      if (v > 0) porForn[l.fornecedor || ''] = (porForn[l.fornecedor || ''] || 0) + v;
    });
    Object.keys(porForn).forEach(function (f) {
      var v = App.centavos(porForn[f]);
      r.total = App.centavos(r.total + v);
      if (!prazos[f]) { r.semPrazo = App.centavos(r.semPrazo + v); return; }
      parcelas(v, prazos[f].dias, hoje).forEach(function (p) { r.porMes[p.mes] = App.centavos((r.porMes[p.mes] || 0) + p.valor); });
    });
    return r;
  }

  // o: { valor, dias, emissao, limites {mes: valor|null}, aPagar {mes}, comprometido {mes} }
  // -> [{ mes, parcela, limite, aPagar, comprometido, livre, depois, vermelho, jaPassou }]
  //    livre = antes desta compra; vermelho = com ela o mes passa do limite.
  function mesesDaCompra(o) {
    var porMes = {};
    parcelas(o.valor, o.dias, o.emissao).forEach(function (p) { porMes[p.mes] = App.centavos((porMes[p.mes] || 0) + p.valor); });
    return Object.keys(porMes).sort().map(function (mes) {
      var limite = o.limites && o.limites[mes] != null ? o.limites[mes] : null;
      var ap = (o.aPagar && o.aPagar[mes]) || 0, co = (o.comprometido && o.comprometido[mes]) || 0;
      var livre = limite == null ? null : App.centavos(limite - ap - co);
      var depois = livre == null ? null : App.centavos(livre - porMes[mes]);
      return { mes: mes, parcela: porMes[mes], limite: limite, aPagar: ap, comprometido: co, livre: livre, depois: depois,
        vermelho: depois != null && depois < 0, jaPassou: livre != null && livre < 0 };
    });
  }

  // Primeiro dia em que a nota pode sair sem parcela em mes acima do
  // limite. { em } | { hoje: true } | { nenhum: true } (nem em 120 dias).
  function faturarAPartirDe(o) {
    for (var i = 0; i <= BUSCA_MAX_DIAS; i++) {
      var em = App.somarDias(o.emissao, i);
      var m = mesesDaCompra(Object.assign({}, o, { emissao: em }));
      if (!m.some(function (x) { return x.vermelho; })) return i === 0 ? { hoje: true } : { em: em };
    }
    return { nenhum: true };
  }

  /* ---------- 3. Relatorio impresso ---------- */

  function q(v) { return v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }); }
  // Quanto ja' vem: pedido sem nota + nota que ainda nao entrou.
  function aCaminho(l) { return ((l.carteira && l.carteira.aberto) || 0) + ((l.faturado && l.faturado.qtd) || 0); }

  // o: { fornecedor, hoje, hora, estoqueDe, titulo, prazo, avisoPagamento, loja, carga }
  function htmlImpressao(linhas, o) {
    var e = App.escapeHtml, lista = linhas || [];
    var total = App.centavos(lista.reduce(function (s, l) { return s + (l.valorSugestao || 0); }, 0));
    return '<div class="rl rl-compra">' +
      '<div class="rl-loja">' + e(o.loja || 'LOJÃO DA CONSTRUÇÃO') + '</div>' +
      '<div class="rl-titulo">' + e(o.fornecedor) + '</div>' +
      '<div class="rl-ref">' + e(o.titulo || 'Produtos') + ' · impresso em ' + e(App.fmtData(o.hoje)) + (o.hora ? ' ' + e(o.hora) : '') +
        (o.estoqueDe ? ' · estoque de ' + e(App.fmtData(o.estoqueDe)) : '') +
        (o.prazo ? '<br>Prazo habitual: ' + e(o.prazo) + ' dias' : '') + (o.avisoPagamento ? ' · ' + e(o.avisoPagamento) : '') + '</div>' +
      '<table class="rl-tab"><thead><tr><th class="rl-c-cod">CÓDIGO</th><th>PRODUTO</th><th class="rl-q">ESTOQUE</th><th class="rl-q">VENDAS/MÊS</th>' +
      '<th class="rl-q">COBERTURA</th><th class="rl-q">A CAMINHO</th><th class="rl-q">SUGESTÃO</th><th class="rl-q rl-anotar">QUANTIDADE</th></tr></thead><tbody>' +
      lista.map(function (l) {
        var vem = aCaminho(l);
        return '<tr><td>' + e(l.codigo) + '</td><td>' + e(l.nome) + (l.palete ? '<br><small>palete ' + q(l.palete.m2) + ' m²</small>' : '') + '</td><td class="rl-q">' + q(l.estoque) + '</td>' +
          '<td class="rl-q">' + q(Math.round((l.mediaMes || 0) * 100) / 100) + '</td>' +
          '<td class="rl-q">' + (l.coberturaDias == null ? 'sem venda' : l.coberturaDias + ' d') + '</td>' +
          '<td class="rl-q">' + (vem > 0 ? q(vem) : '—') + '</td>' +
          '<td class="rl-q">' + (l.sugestao > 0 ? '<b>' + q(l.sugestao) + '</b>' + (l.palete && l.palete.qtd ? '<br>' + l.palete.qtd + ' pal.' : '') : '—') + '</td><td class="rl-anotar"></td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="rl-vazio">' + lista.length + ' produto(s)' + (total > 0 ? ' · sugestão de compra: <b>' + e(App.brl(total)) + '</b> (custo da última compra, sem ST nem frete)' : '') + (o.carga ? '<br>Carga: ' + e(o.carga) : '') + '</div></div>';
  }

  var api = {
    separarMarcas: separarMarcas,
    rotuloMes: rotuloMes, indiceFornecedores: indiceFornecedores, fornecedorDaNota: fornecedorDaNota,
    comprasPorFornecedor: comprasPorFornecedor, prazoHabitual: prazoHabitual, prazosPorFornecedor: prazosPorFornecedor,
    parcelas: parcelas, aPagarPorMes: aPagarPorMes, comprometidoPorMes: comprometidoPorMes,
    mesesDaCompra: mesesDaCompra, faturarAPartirDe: faturarAPartirDe, aCaminho: aCaminho, htmlImpressao: htmlImpressao
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.CompraNucleo = api;
})(typeof window !== 'undefined' ? window : this);
