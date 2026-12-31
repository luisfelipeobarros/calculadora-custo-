/*
  Dashboard de Vendas (dashboard.html) — as regras de calculo, extraidas
  do proprio HTML (mesmo padrao do pagamentos.js: o teste mede o codigo
  que roda na tela, nao uma copia).

  O que estes testes travam:
  - o desembrulho do gviz (a resposta NAO e' JSON puro);
  - a leitura das colunas pelo ROTULO, tolerante a ordem e acento;
  - a REGRA DE OURO: margem = soma(lucro)/soma(faturamento), NUNCA
    media de margens — e null sem faturamento, nunca "0%";
  - series mensais com mes sem dado = null (zero seria afirmacao);
  - agrupamento ordenado por faturamento com total pela mesma regra;
  - participacao por categoria fechando 100%.
*/
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.resolve(__dirname, '..', 'dashboard.html'), 'utf8');
// Sem filtro, "Mes a mes" mostra a linha da loja inteira (31/10/2026).
if(!/data-visao="mensal"/.test(html) || !/const linhaMensal = recorteAtivo \|\| crescVisao === 'mensal'/.test(html)){
  console.log('  [X] Crescimento anual sem filtro perdeu a visao "Mes a mes" (linha da loja inteira)'); process.exitCode = 1;
} else console.log('  [ok] Crescimento anual: visao "Mes a mes" sem filtro');

function extrair(nome){
  const i = html.indexOf('function ' + nome + '(');
  if(i === -1) throw new Error('nao achei ' + nome + ' em dashboard.html');
  let d = 0, j = html.indexOf('{', i);
  for(; j < html.length; j++){
    if(html[j] === '{') d++;
    else if(html[j] === '}'){ d--; if(d === 0) break; }
  }
  return html.slice(i, j + 1);
}

const m = new Function(
  extrair('parseGvizTexto') + '\n' +
  extrair('linhasDaResposta') + '\n' +
  extrair('filtrarLinhas') + '\n' +
  extrair('resumoKpis') + '\n' +
  extrair('agruparPor') + '\n' +
  extrair('seriesMensais') + '\n' +
  extrair('participacaoCategorias') + '\n' +
  extrair('marketShareFornecedores') + '\n' +
  extrair('crescimentoAnual') + '\n' +
  extrair('crescimentoMensalComparado') + '\n' +
  extrair('crescimentoAcumulado') + '\n' +
  extrair('canonizarNomes') + '\n' +
  extrair('precoVersusVolume') + '\n' +
  ['diasFechados', 'diasDeVenda', 'mesEmAndamento', 'baseComparavel', 'metaDoPeriodo', 'aPagarFornecedores', 'seriePiso'].map(extrair).join('\n') + '\n' +
  extrair('destaquesAutomaticos') + '\n' +
  'return { parseGvizTexto, linhasDaResposta, filtrarLinhas, resumoKpis, agruparPor, seriesMensais, participacaoCategorias, marketShareFornecedores, crescimentoAnual, crescimentoMensalComparado, crescimentoAcumulado, canonizarNomes, precoVersusVolume, destaquesAutomaticos, diasDeVenda, mesEmAndamento, baseComparavel, metaDoPeriodo, aPagarFornecedores, seriePiso };'
)();

let problemas = 0;
const ok = (t) => console.log('  [ok] ' + t);
const erro = (t) => { console.log('  [X] ' + t); problemas++; };
const eq = (t, a, b) => {
  const va = JSON.stringify(a), vb = JSON.stringify(b);
  va === vb ? ok(t) : erro(t + ' — esperava ' + vb + ', veio ' + va);
};

// ── gviz: desembrulho ────────────────────────────────────────

{
  const resposta = '/*O_o*/\ngoogle.visualization.Query.setResponse({"table":{"cols":[],"rows":[]}});';
  eq('desembrulha o setResponse(...) do gviz',
    m.parseGvizTexto(resposta), { table: { cols: [], rows: [] } });
  // Parenteses DENTRO do JSON (nome de fornecedor "(sem)") nao podem
  // confundir o recorte — por isso o ultimo ")", nao o primeiro.
  const comParenteses = 'setResponse({"table":{"cols":[],"rows":[],"x":"a(b)c"}});';
  eq('parenteses no conteudo nao quebram o recorte',
    m.parseGvizTexto(comParenteses).table.x, 'a(b)c');
  let estourou = false;
  try{ m.parseGvizTexto('<html>erro</html>'); }catch(e){ estourou = true; }
  eq('resposta fora do formato estoura em vez de devolver lixo', estourou, true);
}

// ── Leitura das colunas ──────────────────────────────────────

const gviz = (cols, rows) => ({ table: {
  cols: cols.map(l => ({ label: l })),
  rows: rows.map(r => ({ c: r.map(v => v == null ? null : { v }) }))
} });

{
  // Ordem trocada + acento no rotulo: casa pelo NOME, nao pela posicao.
  const json = gviz(['Faturamento', 'Ano', 'Mês', 'Fornecedor', 'Categoria', 'Quantidade', 'LucroBruto'],
    [[1000, 2026, 3, 'PAMESA', 'Cerâmica', 50, 100]]);
  const l = m.linhasDaResposta(json)[0];
  eq('colunas casadas pelo rotulo, mesmo fora de ordem',
    [l.ano, l.mes, l.fornecedor, l.faturamento, l.lucro], [2026, 3, 'PAMESA', 1000, 100]);
}
{
  const json = gviz(['Ano', 'Mes', 'Fornecedor', 'Categoria', 'Quantidade', 'Faturamento', 'LucroBruto'], [
    [2026, 1, 'A', 'Cerâmica', 10, 100, 10],
    [null, 5, 'B', 'Cerâmica', 10, 100, 10],   // sem ano
    [2026, 13, 'C', 'Cerâmica', 10, 100, 10],  // mes invalido
    [2026, 2, 'D', 'Telhas', null, 50, 5]      // quantidade vazia vira 0
  ]);
  const ls = m.linhasDaResposta(json);
  eq('linha sem ano ou com mes invalido e descartada', ls.length, 2);
  eq('quantidade vazia vira 0 (soma nao pode dar NaN)', ls[1].quantidade, 0);
}

// ── A regra de ouro da margem ────────────────────────────────

const linhas = [
  { ano: 2026, mes: 1, fornecedor: 'A', categoria: 'Cerâmica', quantidade: 10, faturamento: 100, lucro: 50 },
  { ano: 2026, mes: 1, fornecedor: 'B', categoria: 'Cerâmica', quantidade: 20, faturamento: 900, lucro: 45 },
  { ano: 2026, mes: 3, fornecedor: 'A', categoria: 'Telhas', quantidade: 5, faturamento: 500, lucro: 100 },
  { ano: 2025, mes: 1, fornecedor: 'A', categoria: 'Cerâmica', quantidade: 1, faturamento: 10, lucro: 1 }
];

{
  const k = m.resumoKpis(linhas.slice(0, 2));
  // Media das margens seria (50% + 5%) / 2 = 27,5% — ERRADO.
  eq('margem = soma/soma, NUNCA media de margens (9,5%, nao 27,5%)',
    k.margem, 0.095);
  eq('itens soma quantidade', k.itens, 30);
  eq('sem faturamento: margem null, nunca 0%',
    m.resumoKpis([{ faturamento: 0, lucro: 0, quantidade: 0 }]).margem, null);
}

// ── Filtros e agrupamento ────────────────────────────────────

eq('filtros combinam (ano + categoria)',
  m.filtrarLinhas(linhas, { ano: 2026, categoria: 'Cerâmica' }).length, 2);
eq('sem filtro passa tudo', m.filtrarLinhas(linhas, {}).length, 4);

{
  const g = m.agruparPor(m.filtrarLinhas(linhas, { ano: 2026 }), 'categoria');
  eq('agrupado ordenado por faturamento desc',
    g.lista.map(x => x.nome), ['Cerâmica', 'Telhas']);
  eq('margem do grupo pela regra de ouro', g.lista[0].margem, 0.095);
  eq('total do agrupamento fecha com o conjunto',
    [g.total.faturamento, g.total.lucro], [1500, 195]);
}

// ── Series mensais ───────────────────────────────────────────

{
  const s = m.seriesMensais(m.filtrarLinhas(linhas, { ano: 2026 }));
  eq('mes com dado soma', s.faturamento[0], 1000);
  eq('mes SEM dado e null, nunca zero', s.faturamento[1], null);
  eq('margem mensal pela regra de ouro', s.margem[0], 0.095);
  eq('margem de mes vazio e null', s.margem[1], null);
  eq('sao sempre 12 posicoes', s.faturamento.length, 12);
  eq('quantidade mensal soma (10 + 20 em janeiro)', s.quantidade[0], 30);
  eq('quantidade de mes vazio e null', s.quantidade[1], null);
  // A linha "Outros" da planilha vem com quantidade 0 num mes COM
  // venda: e' ausencia de dado, nao "vendeu zero".
  eq('quantidade zerada num mes com venda e null (nao desenha ponto no chao)',
    m.seriesMensais([{ ano: 2026, mes: 5, fornecedor: 'Outros', categoria: 'Outros',
      quantidade: 0, faturamento: 100, lucro: 10 }]).quantidade[4], null);
}

// ── Participacao por categoria ───────────────────────────────

{
  const p = m.participacaoCategorias(m.filtrarLinhas(linhas, { ano: 2026 }));
  eq('participacao ordenada e fechando 100%',
    Math.round(p.reduce((s, x) => s + x.pct, 0) * 1000) / 1000, 1);
  eq('maior categoria primeiro', p[0].nome, 'Cerâmica');
  eq('sem faturamento nenhum: lista vazia (nao divide por zero)',
    m.participacaoCategorias([]), []);
}

// ── Market share por fornecedor (pizza) ──────────────────────

{
  // 15 fornecedores com faturamento decrescente; topN=3 vira 3 fatias
  // nomeadas + a "Demais (12)".
  const muitos = [];
  for(let i = 1; i <= 15; i++){
    muitos.push({ ano: 2026, mes: 1, fornecedor: 'F' + String(i).padStart(2, '0'),
      categoria: 'X', quantidade: 1, faturamento: 1600 - i * 100, lucro: 10 });
  }
  const ms = m.marketShareFornecedores(muitos, 3);
  eq('topN fatias nomeadas + a fatia Demais', ms.length, 4);
  eq('maior fornecedor primeiro', ms[0].nome, 'F01');
  eq('a Demais agrega os que sobraram, com a contagem no nome',
    [ms[3].demais, ms[3].nome], [true, 'Demais (12)']);
  eq('as participacoes fecham 100%',
    Math.round(ms.reduce((s, f) => s + f.pct, 0) * 1000) / 1000, 1);
  eq('sem faturamento: pizza vazia (nao divide por zero)',
    m.marketShareFornecedores([], 3), []);
}

// ── Crescimento anual no PERÍODO COMPARÁVEL ──────────────────

{
  const l = (ano, mes, categoria, fat) =>
    ({ ano, mes, fornecedor: 'F', categoria, quantidade: 1, faturamento: fat, lucro: 1 });
  // 2025 cheio (jan..mar); 2026 preenchido só até fevereiro.
  const dados = [
    l(2025, 1, 'Cerâmica', 100), l(2025, 2, 'Cerâmica', 100), l(2025, 3, 'Cerâmica', 999),
    l(2025, 1, 'Telhas', 50), l(2025, 2, 'Telhas', 50),
    l(2026, 1, 'Cerâmica', 120), l(2026, 2, 'Cerâmica', 124),
    l(2026, 1, 'Argamassa', 80) // nova em 2026
    // Telhas zerou em 2026
  ];
  const r = m.crescimentoAnual(dados, 2026, 'categoria', null);
  eq('o período comparável é o preenchido do ano selecionado (jan–fev)',
    [r.periodo.de, r.periodo.ate, r.periodo.anoAnterior], [1, 2, 2025]);
  const porNome = {};
  r.itens.forEach(i => { porNome[i.nome] = i; });
  eq('crescimento compara SÓ os mesmos meses (244/200 − 1 = 22%, mar/2025 fora)',
    Math.round(porNome['Cerâmica'].cresc * 100) / 100, 0.22);
  eq('categoria nova vira "novo", nunca % infinito',
    [porNome['Argamassa'].novo, porNome['Argamassa'].cresc], [true, null]);
  eq('quem zerou aparece com −100%', porNome['Telhas'].cresc, -1);
  eq('ordenado da maior alta para a maior queda (novos no topo)',
    r.itens.map(i => i.nome), ['Argamassa', 'Cerâmica', 'Telhas']);

  // Mês específico: julho × julho.
  const dadosJul = [l(2025, 7, 'Cerâmica', 200), l(2026, 7, 'Cerâmica', 300)];
  const rj = m.crescimentoAnual(dadosJul, 2026, 'categoria', 7);
  eq('com mês filtrado, compara mês × mesmo mês (+50%)',
    [rj.periodo.de, rj.periodo.ate, rj.itens[0].cresc], [7, 7, 0.5]);
  // Mês que o ano selecionado ainda não tem (dezembro com dados até
  // julho): aviso, nunca uma parede de −100%.
  eq('mês sem dado no ano selecionado -> periodo null, nada de -100% inventado',
    m.crescimentoAnual(dadosJul, 2026, 'categoria', 12), { periodo: null, itens: [] });

  // Sem NADA do ano anterior no período: aviso, não gráfico vazio.
  eq('sem ano anterior -> periodo null (a tela avisa)',
    m.crescimentoAnual([l(2026, 1, 'Cerâmica', 100)], 2026, 'categoria', null).periodo, null);
}

// ── Crescimento mês a mês de um recorte filtrado ─────────────

{
  // Com fornecedor/categoria filtrado, o gráfico de crescimento vira
  // a LINHA mês a mês: cada mês × o mesmo mês do ano anterior.
  const l = (ano, mes, fat) =>
    ({ ano, mes, fornecedor: 'F', categoria: 'C', quantidade: 1, faturamento: fat, lucro: 1 });
  const dados = [l(2025, 1, 100), l(2025, 2, 200), l(2026, 1, 150), l(2026, 3, 80)];
  const r = m.crescimentoMensalComparado(dados, 2026);
  eq('mês presente nos dois anos cresce (150/100 − 1 = 50%)', r.valores[0], 0.5);
  eq('sem base no ano anterior: null, nunca % inventado', r.valores[2], null);
  eq('sem venda no mês do ano em curso: null, nunca −100%', r.valores[1], null);
  eq('sempre 12 posições, com a flag de base', [r.valores.length, r.temBase], [12, true]);
  eq('nenhum mês comparável -> temBase false (a tela avisa)',
    m.crescimentoMensalComparado([l(2026, 1, 10)], 2026).temBase, false);
}

// ── Crescimento ACUMULADO do ano de um recorte ───────────────

{
  // 2026 vendeu em jan, fev e mar; 2025 tem o ano inteiro. O acumulado
  // compara jan–mar × jan–mar: abril em diante de 2025 fica de fora.
  const l = (ano, mes, fat, qtd) =>
    ({ ano, mes, fornecedor: 'F', categoria: 'C', quantidade: qtd, faturamento: fat, lucro: 1 });
  const dados = [
    l(2025, 1, 100, 10), l(2025, 2, 200, 20), l(2025, 3, 100, 10), l(2025, 4, 999, 99), l(2025, 12, 500, 50),
    l(2026, 1, 150, 10), l(2026, 2, 150, 10), l(2026, 3, 180, 12)
  ];
  const r = m.crescimentoAcumulado(dados, 2026);
  eq('acumulado: periodo = meses com venda no ano', [r.de, r.ate, r.meses], [1, 3, 3]);
  eq('acumulado: faturamento 480 × 400 dos MESMOS meses = +20%',
    [r.faturamento.atual, r.faturamento.anterior, Math.round(r.faturamento.cresc * 1000) / 1000], [480, 400, 0.2]);
  eq('acumulado: quantidade 32 × 40 = -20%', [r.quantidade.atual, r.quantidade.anterior, Math.round(r.quantidade.cresc * 1000) / 1000], [32, 40, -0.2]);
  eq('acumulado: preco medio do PERIODO (480/32 = 15 × 400/40 = 10) = +50%, nao a media dos meses',
    [r.preco.atual, r.preco.anterior, Math.round(r.preco.cresc * 1000) / 1000], [15, 10, 0.5]);
  // Mes sem venda no meio do ano em curso nao entra na comparacao.
  const comBuraco = m.crescimentoAcumulado([l(2025, 1, 100, 1), l(2025, 2, 100, 1), l(2025, 3, 100, 1), l(2026, 1, 100, 1), l(2026, 3, 100, 1)], 2026);
  eq('acumulado: mes sem venda no ano fica fora dos dois lados', [comBuraco.meses, comBuraco.faturamento.anterior, comBuraco.faturamento.cresc], [2, 200, 0]);
  eq('acumulado: sem base no ano anterior = cresc null, nunca infinito',
    m.crescimentoAcumulado([l(2026, 1, 100, 1)], 2026).faturamento.cresc, null);
  eq('acumulado: ano sem venda = null', m.crescimentoAcumulado([l(2025, 1, 100, 1)], 2026), null);
  eq('acumulado: sem quantidade na planilha, preco medio null',
    m.crescimentoAcumulado([l(2025, 1, 100, 0), l(2026, 1, 100, 0)], 2026).preco.atual, null);
}

// ── Canonização de nomes (o caso real "Outros"/"OUTROS") ─────

{
  const l = (ano, mes, forn, cat, fat) =>
    ({ ano, mes, fornecedor: forn, categoria: cat, quantidade: 1, faturamento: fat, lucro: 1 });
  // A planilha real: "Outros" em 2025, "OUTROS" em 2026 — mesmo
  // fornecedor, grafia diferente. Sem canonizar, 2026 vira "novo".
  const dados = [
    l(2025, 1, 'Outros', 'Outros', 100), l(2025, 2, 'Outros', 'Outros', 100),
    l(2026, 1, 'OUTROS', 'Outros', 120), l(2026, 2, 'OUTROS', 'Outros', 130)
  ];
  m.canonizarNomes(dados);
  eq('grafias que só diferem em maiúsculas viram UM nome',
    [...new Set(dados.map(d => d.fornecedor))], ['Outros']);
  const r = m.crescimentoAnual(dados, 2026, 'fornecedor', null);
  eq('canonizado, o fornecedor deixa de aparecer como "novo"',
    [r.itens[0].novo, Math.round(r.itens[0].cresc * 100) / 100], [false, 0.25]);

  const acentos = [
    l(2026, 1, 'A', 'Cerâmica', 10), l(2026, 1, 'B', 'CERAMICA', 10),
    l(2026, 1, 'A', 'Cerâmica', 10)
  ];
  m.canonizarNomes(acentos);
  eq('acento também não separa; vence a grafia mais frequente',
    [...new Set(acentos.map(d => d.categoria))], ['Cerâmica']);
  const distintos = [l(2026, 1, 'PAMESA', 'X', 10), l(2026, 1, 'POINTER', 'Y', 10)];
  m.canonizarNomes(distintos);
  eq('nomes realmente diferentes ficam como estão',
    distintos.map(d => d.fornecedor), ['PAMESA', 'POINTER']);
}

// ── Destaques automáticos (regra, sem IA) ────────────────────

{
  const l = (ano, mes, forn, cat, fat, lucro) =>
    ({ ano, mes, fornecedor: forn, categoria: cat, quantidade: 1, faturamento: fat, lucro });
  const dados = [
    l(2025, 1, 'A', 'Cerâmica', 100, 20), l(2025, 1, 'B', 'Telhas', 100, 10),
    l(2025, 2, 'A', 'Cerâmica', 100, 20), l(2025, 2, 'B', 'Telhas', 100, 10),
    l(2026, 1, 'A', 'Cerâmica', 150, 30), l(2026, 1, 'B', 'Telhas', 80, 8),
    l(2026, 2, 'A', 'Cerâmica', 200, 40), l(2026, 2, 'B', 'Telhas', 70, 7),
    l(2026, 2, 'C', 'Argamassa', 50, 5) // novo em 2026, 9% do período
  ];
  const d = m.destaquesAutomaticos(dados, 2026);
  eq('a sequência dos achados é estável (mês, comparações, recorde, margem do ano, categorias, fornecedores, novos, margem)',
    d.map(x => x.tipo),
    ['mes', 'comparaMes', 'comparaMes', 'recorde', 'margemAno', 'altaCategoria', 'quedaCategoria',
     'altaFornecedor', 'quedaFornecedor', 'novos', 'margemBaixa']);
  const mes = d[0];
  eq('o último mês fecha com a soma certa e a margem pela regra de ouro',
    [mes.mes, mes.fat, mes.margem], [2, 320, 0.1625]);
  // As comparações trazem faturamento E lucro bruto lado a lado
  // (pedido de 03/09/2026): é o par que revela o movimento da margem —
  // venda caindo mais que o lucro significa margem SUBINDO.
  const arred = (v) => v == null ? null : Math.round(v * 100) / 100;
  eq('vs mês anterior: variação do faturamento (320/230) e do lucro (52/38), cada uma a sua',
    [d[1].contra, arred(d[1].fatVar), arred(d[1].lucroVar)], ['mesAnterior', 0.39, 0.37]);
  eq('vs mesmo mês do ano anterior: faturamento +60% e lucro +73%',
    [d[2].contra, arred(d[2].fatVar), arred(d[2].lucroVar)], ['anoAnterior', 0.6, 0.73]);
  eq('as margens de/para acompanham para o veredito em p.p. (15% -> 16,25%)',
    [d[2].margemDe, d[2].margemPara], [0.15, 0.1625]);
  eq('o recorde sabe quando é o próprio último mês',
    [d[3].mes, d[3].ehUltimo], [2, true]);
  eq('maior alta e maior queda de categoria no período comparável',
    [d[5].nome, d[5].cresc, d[6].nome, d[6].cresc], ['Cerâmica', 0.75, 'Telhas', -0.25]);
  eq('fornecedor novo relevante entra na lista de novos', d[9].nomes, ['C']);
  eq('a margem destoante aponta o pior entre os grandes',
    [d[10].nome, d[10].margem], ['B', 0.1]);
  eq('ano sem dado nenhum: nenhum destaque inventado',
    m.destaquesAutomaticos(dados, 2030), []);
}

// ── Preço × volume ───────────────────────────────────────────

{
  const l = (ano, mes, forn, fat, qtd) =>
    ({ ano, mes, fornecedor: forn, categoria: 'C', quantidade: qtd, faturamento: fat, lucro: 1 });
  const dados = [
    l(2025, 1, 'F', 100, 10), l(2026, 1, 'F', 130, 8),   // +30% R$, −20% qtd: preço
    l(2025, 1, 'G', 100, 10), l(2026, 1, 'G', 90, 12),   // −10% R$, +20% qtd: volume
    l(2025, 1, 'H', 100, 10), l(2026, 1, 'H', 120, 12),  // as duas juntas: não diverge
    l(2025, 1, 'Outros', 50, 0), l(2026, 1, 'Outros', 60, 0) // sem quantidade: fora
  ];
  const r = m.precoVersusVolume(dados, 2026);
  eq('só quem divergiu, maior faturamento primeiro', r.map(x => x.nome), ['F', 'G']);
  eq('variações certas (F: +30% R$ / −20% qtd)',
    [Math.round(r[0].fatVar * 100) / 100, Math.round(r[0].qtdVar * 100) / 100], [0.3, -0.2]);
  eq('vira destaque "precoVolume" (até dois, os maiores)',
    m.destaquesAutomaticos(dados, 2026).filter(d => d.tipo === 'precoVolume').map(d => d.nome), ['F', 'G']);
}

// Auditoria externa de 11/11/2026: o periodo comparavel de um recorte e' o
// da LOJA. Fornecedor que nao vendeu num mes em que a loja funcionou
// caiu 100% naquele mes — antes o mes saia da conta e a queda sumia.
{
  const l = (ano, mes, fat, qtd) => ({ ano, mes, fornecedor: 'F', categoria: 'C', quantidade: qtd || 1, faturamento: fat, lucro: 1 });
  // F vendeu jan e mai/2025 (100 + 50); em 2026 so' jan (100). A loja esta' aberta de jan a mai/2026.
  const dados = [l(2025, 1, 100), l(2025, 5, 50), l(2026, 1, 100)];
  const loja = [1, 2, 3, 4, 5];
  eq('acumulado com os meses da LOJA: maio entra na conta (100 x 150 = -33,3%), nao some',
    Math.round(m.crescimentoAcumulado(dados, 2026, loja).faturamento.cresc * 1000), -333);
  eq('sem os meses da loja, vale a regra antiga (so os meses do proprio recorte: 100 x 100 = 0%)',
    m.crescimentoAcumulado(dados, 2026).faturamento.cresc, 0);
  const mensal = m.crescimentoMensalComparado(dados, 2026, loja);
  eq('mes a mes: maio (loja aberta, recorte sem venda, havia base) e -100%; fevereiro (sem base) continua null',
    [mensal.valores[4], mensal.valores[1], mensal.valores[0]], [-1, null, 0]);
  eq('mes que a loja ainda nao teve (junho) continua null — nada de -100% inventado',
    m.crescimentoMensalComparado([l(2025, 6, 80), l(2026, 1, 10), l(2025, 1, 10)], 2026, loja).valores[5], null);
  eq('recorte sem venda nenhuma no ano, com a loja aberta: -100% no acumulado (antes: null)',
    m.crescimentoAcumulado([l(2025, 1, 100)], 2026, [1]).faturamento.cresc, -1);
}

// ── Mês em andamento, metas, a pagar e piso (31/12/2026) ─────
{
  const l = (ano, mes, forn, fat, lucro, cat) => ({ ano, mes, fornecedor: forn, categoria: cat || 'C', quantidade: fat, faturamento: fat, lucro: lucro == null ? fat / 10 : lucro });
  eq('dias de venda de 2027 iguais aos da aba Metas 2027 (sem domingo e sem os dias em que a loja fecha)',
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(x => m.diasDeVenda(2027, x)), [25, 22, 26, 26, 25, 25, 27, 26, 25, 25, 26, 26]);
  const dados = [l(2025, 12, 'A', 2000), l(2026, 1, 'A', 2500), l(2026, 11, 'A', 900), l(2026, 12, 'A', 1000), l(2027, 1, 'A', 1200)];
  const and = m.mesEmAndamento(dados, '2027-01-14', '2027-01-15');
  eq('janeiro ate o dia 14: 11 de 25 dias de venda', [and.ano, and.mes, and.dia, and.dias, and.total, and.fracao], [2027, 1, 14, 11, 25, 0.44]);
  eq('ultimo dia de venda alcancado: o mes esta fechado', m.mesEmAndamento(dados, '2027-01-30', '2027-02-01'), null);
  eq('a data das vendas e de outro mes: nada em andamento', m.mesEmAndamento(dados, '2026-12-30', '2027-01-15'), null);
  eq('sem a data do script, so o mes do calendario fica aberto, ate ontem', [m.mesEmAndamento(dados, null, '2027-01-15').dia, m.mesEmAndamento(dados, null, '2027-02-03')], [14, null]);
  const cmp = m.baseComparavel(dados, and);
  eq('compara com a parte proporcional: 1200 x 1100 = +9,1% (e nao -52% contra o mes cheio)',
    Math.round(m.crescimentoAnual(cmp, 2027, 'categoria').itens[0].cresc * 1000) / 1000, 0.091);
  eq('as linhas originais nao mudam', dados[1].faturamento, 2500);
  const metas = [{ ano: 2027, mes: 1, categoria: 'Cerâmica', fat: 2000, lucro: 160 }, { ano: 2027, mes: 1, categoria: 'Outros', fat: 500, lucro: 65 }, { ano: 2027, mes: 2, categoria: 'Outros', fat: 9, lucro: 1 }];
  eq('meta do mes: cheia, a proporcional ate hoje e a margem ponderada', (x => [x.fat, x.ate, x.margem])(m.metaDoPeriodo(metas, 2027, [1], null, and)), [2500, 1100, 0.09]);
  eq('meta por categoria ignora acento e caixa; ano sem meta e null', [m.metaDoPeriodo(metas, 2027, [1], 'CERAMICA', null).fat, m.metaDoPeriodo(metas, 2026, [1], null, null)], [2000, null]);
  const d = m.destaquesAutomaticos(dados, 2027, { andamento: and, metas });
  eq('janeiro aberto: a linha do andamento, e quem "fechou" foi dezembro', d.slice(0, 4).map(x => [x.tipo, x.mes || x.mesBase, x.ano || x.anoBase || null]), [['andamento', 1, null], ['mes', 12, 2026], ['comparaMes', 11, 2026], ['comparaMes', 12, 2025]]);
  eq('projecao pelo ritmo (1200 / 0,44) e a meta do mes', [Math.round(d[0].projecao), d[0].meta.fat], [2727, 2500]);
  const cedo = m.destaquesAutomaticos(dados, 2027, { andamento: m.mesEmAndamento(dados, '2027-01-04', '2027-01-05') });
  eq('com dois dias no ano nao ha projecao nem crescimento: seria ruido', [cedo[0].projecao, cedo.filter(x => /alta|queda|margemA|novos/.test(x.tipo)).length], [null, 0]);
  const cat = [l(2025, 1, 'Grande', 1000, 100, 'X'), l(2025, 1, 'Caiu', 100, 10, 'X'), l(2025, 1, 'Outros', 400, 40, 'Outros'), l(2025, 1, 'Comecando', 2, 1, 'X'),
    l(2026, 1, 'Grande', 1100, 70, 'X'), l(2026, 1, 'Caiu', 20, 2, 'X'), l(2026, 1, 'Outros', 100, 10, 'Outros'), l(2026, 1, 'Comecando', 200, 20, 'X')];
  const t = Object.fromEntries(m.destaquesAutomaticos(cat, 2026).map(x => [x.tipo, x]));
  eq('"Outros" nao disputa a queda; quem desabou aparece mesmo pequeno hoje; quem comecava nao e alta', [t.quedaCategoria, t.quedaFornecedor.nome, t.altaFornecedor.nome, t.novos.nomes], [undefined, 'Caiu', 'Grande', ['Comecando']]);
  eq('quem mais perdeu margem, com o efeito em reais (de 10% para 6,36% sobre 1100)', [t.margemCaiu.nome, Math.round(t.margemCaiu.efeito)], ['Grande', -40]);
  const dup = [{ vencimento: '2026-12-30', valor: 999, pago: false }, { vencimento: '2026-12-31', valor: 10 }, { vencimento: '2027-03-01', valor: 20, chaveAcesso: 'x' }, { vencimento: '2027-01-20', valor: 5, pago: true }, { vencimento: '2027-01-20', valor: 7, chaveAcesso: 'c' }];
  eq('a pagar: de hoje em diante, sem pago nem nota cancelada', m.aPagarFornecedores(dup, [{ id: 'c', status: 'cancelada' }, { id: 'x', status: 'ativa' }], '2026-12-31', '2027-01-30'), { total: 30, em30: 10, titulos: 2 });
  const p = m.seriePiso({ '2026-11': { media: 260, vendido: 130, ateDia: 30 }, '2027-01': { media: 300, vendido: 44, ateDia: 14 } }, 2027);
  eq('cobertura do mes em andamento leva a venda ao mes cheio (44 em 11 de 25 dias = 100): 3 meses', [p.media[0], Math.round(p.cobertura[0] * 100) / 100, p.media[10], p.tem], [300, 3, null, true]);
}

console.log(problemas ? '  >>> ' + problemas + ' PROBLEMA(S)' : '  >>> tudo certo');
process.exitCode = problemas ? 1 : 0;
