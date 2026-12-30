/*
  Painel de metas da Calculadora: dias uteis, limite de 60% e a
  previsao de faturamento do mes corrente.

  A ARITMETICA e' a da planilha que o painel substitui (dias de
  trabalho mes a mes, faturamento diario previsto e realizado,
  diferenca objetivo x realizado); os VALORES sao sinteticos —
  repositorio publico, nenhum faturamento real fica aqui. Cada
  esperado foi conferido a mao a partir dos valores de entrada.

  Regras que estes testes travam:
  - dia de trabalho = tudo menos DOMINGO e menos feriado cadastrado
    (sabado e' dia normal);
  - feriado que cai no domingo nao desconta duas vezes;
  - a previsao so' projeta sobre dias uteis que FALTAM, e sem dia
    util decorrido nao ha' media — previsao em branco, nunca
    inventada de amostra vazia.
*/
const App = require('../app-shared.js');
const P = require('../painel-nucleo.js');

let problemas = 0;
const ok = (t) => console.log('  [ok] ' + t);
const erro = (t) => { console.log('  [X] ' + t); problemas++; };
const eq = (t, a, b) => {
  const va = JSON.stringify(a), vb = JSON.stringify(b);
  va === vb ? ok(t) : erro(t + ' — esperava ' + vb + ', veio ' + va);
};

// ── Dias de trabalho: os 12 meses de 2026, como na planilha ──

// [mes, feriados cadastrados, dias esperados na planilha]
[
  ['2026-01', ['2026-01-01'], 26],
  ['2026-02', ['2026-02-09', '2026-02-10'], 22],
  ['2026-03', [], 26],
  ['2026-04', ['2026-04-03'], 25],
  ['2026-05', ['2026-05-01'], 25],
  ['2026-06', ['2026-06-24'], 25],
  ['2026-07', [], 27],
  ['2026-08', [], 26],
  ['2026-09', [], 26],
  ['2026-10', [], 27],
  ['2026-11', [], 25],
  ['2026-12', [], 27]
].forEach(([mes, feriados, esperado]) => {
  eq('dias de trabalho de ' + mes + (feriados.length ? ' (' + feriados.length + ' feriado(s))' : ''),
    P.diasDeTrabalho(mes, feriados), esperado);
});

// Feriado no domingo nao desconta duas vezes (01/03/2026 e' domingo).
eq('feriado que cai no domingo nao desconta duas vezes',
  P.diasDeTrabalho('2026-03', ['2026-03-01']), 26);
// Fevereiro bissexto.
eq('fevereiro bissexto tem os dias certos (2028)',
  P.diasDeTrabalho('2028-02', []), 25); // 29 dias - 4 domingos

// ── Limite e derivados da linha (numeros da planilha) ────────

// Janeiro fechado (26 dias de trabalho): objetivo 5.200.000, vendas 5.356.000.
{
  const r = P.resumoDoMes({
    mes: '2026-01', objetivo: 5200000, feriados: ['2026-01-01'],
    faturamento: { acumulado: 5356000, ate: '2026-01-31' },
    aPagar: 3111749.24
  }, '2026-08-04');
  eq('limite = 60% do objetivo (janeiro)', r.limite, 3120000);
  eq('disponivel = limite - a pagar (janeiro)', r.disponivel, 8250.76);
  eq('diario previsto = objetivo / dias de trabalho', r.diarioPrevisto, 200000);
  eq('diario realizado (mes fechado) = vendas / dias de trabalho', r.diarioRealizado, 206000);
  eq('diferenca obj x real de janeiro = 3,00%', Math.round(r.difPct * 10000), 300);
  eq('mes anterior ao de hoje e "fechado"', r.estado, 'fechado');
  eq('mes fechado nao tem previsao', r.previsao, null);
}

// Maio: vendas abaixo do objetivo -> diferenca negativa.
{
  const r = P.resumoDoMes({
    mes: '2026-05', objetivo: 5000000, feriados: ['2026-05-01'],
    faturamento: { acumulado: 4936500, ate: '2026-05-31' }, aPagar: 0
  }, '2026-08-04');
  eq('diferenca negativa de maio ~ -1,27%', Math.round(r.difPct * 10000), -127);
}

// Sem objetivo lancado, nada de limite nem diario previsto — campo
// vazio e' vazio, nao zero.
{
  const r = P.resumoDoMes({ mes: '2026-09', feriados: [], aPagar: 100 }, '2026-08-04');
  eq('sem objetivo: limite null', r.limite, null);
  eq('sem objetivo: disponivel null', r.disponivel, null);
  eq('sem vendas: diferenca null', r.difPct, null);
  eq('mes depois do de hoje e "futuro"', r.estado, 'futuro');
}

// ── A previsao do mes corrente ───────────────────────────────

// Agosto/2026, hoje dia 04, faturado 300.000 ate o dia 03.
// Dias uteis de 01..03 = sabado 01 + segunda 03 (domingo 02 fora) = 2.
// Agosto tem 26 uteis -> restam 24 depois do dia 03.
{
  const r = P.resumoDoMes({
    mes: '2026-08', objetivo: 6500000, feriados: [],
    faturamento: { acumulado: 300000, ate: '2026-08-03' }, aPagar: 0
  }, '2026-08-04');
  const p = r.previsao;
  eq('mes de hoje e "corrente"', r.estado, 'corrente');
  eq('dias uteis decorridos ate 03/08 = 2 (domingo fora)', p.decorridos, 2);
  eq('dias uteis restantes depois de 03/08 = 24', p.restantes, 24);
  eq('media = acumulado / decorridos', p.media, 150000);
  eq('previsao = acumulado + media x restantes', p.prevista, 300000 + 150000 * 24);
  eq('necessario por dia util restante', p.necessarioPorDia, App.centavos((6500000 - 300000) / 24));
  eq('diario realizado do mes corrente divide pelos DECORRIDOS', r.diarioRealizado, 150000);
}

// Um feriado no meio do mes tira um dia dos restantes.
{
  const r = P.resumoDoMes({
    mes: '2026-08', objetivo: null, feriados: ['2026-08-20'],
    faturamento: { acumulado: 300000, ate: '2026-08-03' }, aPagar: 0
  }, '2026-08-04');
  eq('feriado cadastrado sai dos dias restantes', r.previsao.restantes, 23);
  eq('sem objetivo, necessario por dia fica null', r.previsao.necessarioPorDia, null);
}

// Comeco de mes: lancamento "ate 31/07" nao tem dia util decorrido em
// agosto -> sem media e SEM previsao inventada.
{
  const r = P.resumoDoMes({
    mes: '2026-08', objetivo: 6500000, feriados: [],
    faturamento: { acumulado: 0, ate: '2026-08-01' }, aPagar: 0
  }, '2026-08-01');
  // 01/08 e' sabado, dia util: com um unico dia decorrido ja' ha' media.
  eq('primeiro dia util ja' + ' da media', r.previsao.decorridos, 1);
}
{
  // "ate" anterior ao inicio do mes: zero decorridos.
  const r = P.resumoDoMes({
    mes: '2026-08', objetivo: 6500000, feriados: [],
    faturamento: { acumulado: 100, ate: '2026-07-31' }, aPagar: 0
  }, '2026-08-01');
  eq('"ate" fora do mes: zero dias decorridos', r.previsao.decorridos, 0);
  eq('  ...sem media', r.previsao.media, null);
  eq('  ...sem previsao inventada', r.previsao.prevista, null);
  eq('  ...mas o necessario por dia existe', r.previsao.necessarioPorDia,
    App.centavos((6500000 - 100) / 26));
}

// ── Dif. obj. do mes corrente: contra o objetivo PROPORCIONAL ──
// Comparar vendas de 2 dias com o objetivo do mes inteiro diria
// "-91%" todo dia 04. O comparavel e' objetivo x decorridos/uteis.
{
  const r = P.resumoDoMes({
    mes: '2026-08', objetivo: 5200000, feriados: [],
    faturamento: { acumulado: 423720, ate: '2026-08-03' }, aPagar: 0
  }, '2026-08-04');
  eq('objetivo comparavel = proporcional (2 de 26 dias uteis)',
    r.objetivoComparavel, 400000);
  eq('dif do mes corrente vs proporcional ~ +5,93%',
    Math.round(r.difPct * 10000), 593);
}
{
  // Zero dia util decorrido: comparavel zero, diferenca em branco —
  // nunca "-100%" no primeiro dia do mes.
  const r = P.resumoDoMes({
    mes: '2026-08', objetivo: 6500000, feriados: [],
    faturamento: { acumulado: 100, ate: '2026-07-31' }, aPagar: 0
  }, '2026-08-01');
  eq('zero dias decorridos: objetivo comparavel zero', r.objetivoComparavel, 0);
  eq('  ...e diferenca em branco, nunca -100%', r.difPct, null);
}
{
  // Mes fechado segue comparando com o objetivo inteiro (a conta da
  // planilha, ja' travada nos testes de janeiro/maio acima).
  const r = P.resumoDoMes({
    mes: '2026-01', objetivo: 5200000, feriados: ['2026-01-01'],
    faturamento: { acumulado: 5356000, ate: '2026-01-31' }, aPagar: 0
  }, '2026-08-04');
  eq('mes fechado: objetivo comparavel = objetivo inteiro',
    r.objetivoComparavel, 5200000);
}

// Objetivo ja' batido: necessario por dia = 0, nao negativo.
{
  const r = P.resumoDoMes({
    mes: '2026-08', objetivo: 100000, feriados: [],
    faturamento: { acumulado: 150000, ate: '2026-08-03' }, aPagar: 0
  }, '2026-08-04');
  eq('objetivo batido: necessario por dia = 0', r.previsao.necessarioPorDia, 0);
}

// "ate" alem do fim do mes vale o fim (mes completo).
{
  const r = P.resumoDoMes({
    mes: '2026-07', objetivo: 5000000, feriados: [],
    faturamento: { acumulado: 6210000, ate: '2026-08-15' }, aPagar: 0
  }, '2026-08-04');
  eq('"ate" depois do fim do mes: divide pelos dias do mes inteiro',
    r.diarioRealizado, App.centavos(6210000 / 27));
}

// O 60% mora num lugar so'.
eq('a constante do limite e 60%', P.LIMITE_DO_OBJETIVO, 0.6);

// ── Projecao anual e crescimento vs ano anterior ────────────
// Regra de 21/08/2026: fechados pelas vendas, corrente pela previsao,
// futuros pelo objetivo ("vamos bater a meta") — e o que faltar e'
// AVISADO, nunca zero mudo.

{
  // Cenario minimo com as tres fatias: julho fechado (vendas 100.000),
  // agosto corrente (previsao) e setembro futuro (objetivo 120.000).
  // Agosto/2026 sem feriados: 26 dias uteis; ate 07/08 (6 uteis, o
  // domingo dia 02 fora) acumulou 30.000 -> media 5.000 -> previsao
  // 30.000 + 5.000 x 20 restantes = 130.000.
  const entradas = [
    { mes: '2026-07', objetivo: 100000, feriados: [], faturamento: { acumulado: 100000, ate: '2026-07-31' } },
    { mes: '2026-08', objetivo: 130000, feriados: [], faturamento: { acumulado: 30000, ate: '2026-08-07' } },
    { mes: '2026-09', objetivo: 120000, feriados: [], faturamento: null }
  ];
  const p = P.projecaoAnual(entradas, '2026-08-10');
  eq('fechado entra pelas vendas', p.realizado, 100000);
  eq('corrente entra pela PREVISAO', [p.corrente.fonte, p.corrente.valor], ['previsao', 130000]);
  eq('futuro entra pelo objetivo', p.futuros, 120000);
  eq('total = as tres fatias somadas', p.total, 350000);
  eq('nada faltando: listas vazias',
    [p.fechadosSemVendas, p.futurosSemObjetivo], [[], []]);
}
{
  // Mes corrente sem lancamento cai para o objetivo — e diz isso.
  const p = P.projecaoAnual([
    { mes: '2026-08', objetivo: 90000, feriados: [], faturamento: null }
  ], '2026-08-10');
  eq('corrente sem lancamento usa o objetivo, declarando a fonte',
    [p.corrente.fonte, p.corrente.valor, p.total], ['objetivo', 90000, 90000]);
}
{
  // Fechado sem vendas e futuro sem objetivo sao AVISADOS, nao zerados
  // em silencio.
  const p = P.projecaoAnual([
    { mes: '2026-06', objetivo: 100000, feriados: [], faturamento: null },
    { mes: '2026-10', objetivo: null, feriados: [], faturamento: null }
  ], '2026-08-10');
  eq('fechado sem vendas vai para a lista de avisos', p.fechadosSemVendas, ['2026-06']);
  eq('futuro sem objetivo tambem', p.futurosSemObjetivo, ['2026-10']);
  eq('e nenhum dos dois entra no total', p.total, 0);
}

eq('crescimento = total / anterior - 1',
  Math.round(P.crescimentoAnual(55000000, 50000000) * 10000) / 10000, 0.1);
eq('queda sai negativa', P.crescimentoAnual(50, 100), -0.5);
eq('sem ano anterior: null, nunca 0%', P.crescimentoAnual(100, null), null);
eq('anterior zero nao divide', P.crescimentoAnual(100, 0), null);

// ── Historico mes a mes (metasMensais): total anual, crescimento ──
// ate agora e a projecao por sazonalidade. Nenhum faturamento fica
// escrito em codigo: a fonte e' o que o usuario lancou na tabela.

// Constroi o mapa no MESMO formato dos documentos do Firestore.
function metasDe(pares){
  const m = {};
  Object.keys(pares).forEach(mes => {
    m[mes] = { faturamento: { acumulado: pares[mes], ate: P.ultimoDiaDoMes(mes) } };
  });
  return m;
}
function anoCheio(ano, porMes){ // porMes: [12 valores]
  const pares = {};
  for(let m = 1; m <= 12; m++) pares[ano + '-' + String(m).padStart(2, '0')] = porMes[m - 1];
  return pares;
}

eq('vendasDoMes: sem lancamento -> null, nunca zero',
  P.vendasDoMes(metasDe({}), '2025-03'), null);
eq('vendasDoMes: com lancamento devolve o valor',
  P.vendasDoMes(metasDe({ '2025-03': 123.45 }), '2025-03'), 123.45);

{
  const cheio = metasDe(anoCheio(2025, [100,100,100,100,100,100,100,100,100,100,100,100]));
  eq('totalAnualVendas soma os 12 meses', P.totalAnualVendas(cheio, 2025), 1200);
  const semJun = metasDe(anoCheio(2025, [100,100,100,100,100,100,100,100,100,100,100,100]));
  delete semJun['2025-06'];
  eq('faltou um mes -> null (total parcial rotulado de anual seria mentira)',
    P.totalAnualVendas(semJun, 2025), null);
}

{
  // 2025 completo a 100/mes; 2026 jan-jul a 110 e agosto (corrente em
  // 15/08) tambem lancado — o corrente NAO pode entrar.
  const pares = Object.assign(
    anoCheio(2025, [100,100,100,100,100,100,100,100,100,100,100,100]),
    { '2026-01':110, '2026-02':110, '2026-03':110, '2026-04':110,
      '2026-05':110, '2026-06':110, '2026-07':110, '2026-08':500 });
  const g = P.crescimentoAteAgora(metasDe(pares), 2026, '2026-08-15');
  eq('crescimento ate agora: jan-jul x jan-jul, corrente FORA',
    [g.atual, g.anterior, g.deMes, g.ateMes], [770, 700, 1, 7]);
  eq('  ...com o pct de fato contra fato', Math.round(g.pct * 1000) / 1000, 0.1);
}
{
  // Mes sem lancamento num dos anos sai da conta DOS DOIS lados.
  const pares = Object.assign(
    anoCheio(2025, [100,100,100,100,100,100,100,100,100,100,100,100]),
    { '2026-01':110, '2026-03':110 }); // fevereiro/2026 nao lancado
  const g = P.crescimentoAteAgora(metasDe(pares), 2026, '2026-04-01');
  eq('mes faltando sai da conta dos dois anos', [g.atual, g.anterior], [220, 200]);
}
eq('sem meses comparaveis -> null, nunca 0%',
  P.crescimentoAteAgora(metasDe({ '2026-01': 100 }), 2026, '2026-03-01'), null);

{
  // Sazonalidade de 2025: jan pesa 10%, fev 30%, o resto 60%.
  const base2025 = anoCheio(2025, [100,300,60,60,60,60,60,60,60,60,60,60]);
  const m1 = metasDe(Object.assign({}, base2025, { '2026-01': 150, '2026-02': 450 }));
  const s1 = P.projecaoSazonal(m1, 2026, '2026-03-10');
  eq('sazonalidade: vendido 600 sobre 40% do ano -> projeta 1.500',
    [s1.total, s1.anosBase], [1500, [2025]]);

  // Ano-base INCOMPLETO nao entra na media.
  const m2 = metasDe(Object.assign({}, base2025,
    { '2024-01': 999 }, { '2026-01': 150, '2026-02': 450 }));
  const s2 = P.projecaoSazonal(m2, 2026, '2026-03-10');
  eq('ano-base incompleto fica fora da media', s2.anosBase, [2025]);

  // Dois anos-base completos: a media dos pesos e' que vale.
  const m3 = metasDe(Object.assign({},
    anoCheio(2024, [200,200,60,60,60,60,60,60,60,60,60,60]), // total 1.000: jan 20%, fev 20%
    base2025,                                                 // total 1.000: jan 10%, fev 30%
    { '2026-01': 150, '2026-02': 450 }));
  const s3 = P.projecaoSazonal(m3, 2026, '2026-03-10');
  eq('dois anos-base: media dos pesos (15% + 25% = 40%) -> 1.500 tambem',
    [s3.total, s3.anosBase], [1500, [2024, 2025]]);

  // Mes fechado sem lancamento sai da conta inteiro (vendido E peso).
  const m4 = metasDe(Object.assign({}, base2025, { '2026-01': 150 }));
  const s4 = P.projecaoSazonal(m4, 2026, '2026-03-10'); // fev fechado, nao lancado
  eq('mes fechado sem lancamento nao distorce a proporcao', s4.total, 1500);

  eq('sem ano-base completo -> null',
    P.projecaoSazonal(metasDe({ '2026-01': 150 }), 2026, '2026-03-10'), null);
  eq('sem mes fechado lancado -> null',
    P.projecaoSazonal(metasDe(base2025), 2026, '2026-01-10'), null);
}

// ── Mes fechado com lancamento PARCIAL ───────────────────────
// O card de previsao grava "acumulado ate' o dia D". Virou o mes e o
// ultimo lancamento foi ate' 19/10: 200.000 nao e' o outubro inteiro.
// A linha avisa, compara com o objetivo proporcional e o mes fica fora
// dos totais, do crescimento e da sazonalidade (como mes sem lancamento).
{
  // Outubro/2026: 27 dias uteis; ate' 19/10 sao 16. Objetivo 270.000
  // -> comparavel 270.000 x 16/27 = 160.000; 200.000 / 160.000 = +25%.
  const parcial = { mes: '2026-10', objetivo: 270000, feriados: [],
    faturamento: { acumulado: 200000, ate: '2026-10-19' }, aPagar: 0 };
  const r = P.resumoDoMes(parcial, '2026-11-11');
  eq('mes fechado com lancamento ate 19/10: avisa a data e compara com o objetivo proporcional',
    [r.estado, r.parcialAte, r.objetivoComparavel, r.difPct, r.diarioRealizado],
    ['fechado', '2026-10-19', 160000, 0.25, 12500]);
  eq('lancado ate o ultimo dia: mes inteiro, sem aviso',
    P.resumoDoMes(Object.assign({}, parcial, { faturamento: { acumulado: 200000, ate: '2026-10-31' } }), '2026-11-11').parcialAte, null);
  eq('mes corrente nunca e "parcial" (ele ESTA andando)',
    P.resumoDoMes(parcial, '2026-10-20').parcialAte, null);
  // So' domingo ou feriado depois da data lancada: nao falta dia de venda.
  eq('faltou so um domingo (31/05/2026) ou um feriado no fim: nao e parcial; sem data (documento antigo) tambem nao',
    [P.lancamentoParcial('2026-05', { acumulado: 1, ate: '2026-05-30' }, []),
     P.lancamentoParcial('2026-04', { acumulado: 1, ate: '2026-04-29' }, ['2026-04-30']),
     P.lancamentoParcial('2026-04', { acumulado: 1, ate: '2026-04-29' }, []),
     P.lancamentoParcial('2026-04', { acumulado: 1 }, [])],
    [null, null, { ate: '2026-04-29' }, null]);

  const metas = metasDe(anoCheio(2025, [100,100,100,100,100,100,100,100,100,100,100,100]));
  metas['2025-10'] = { faturamento: { acumulado: 60, ate: '2025-10-19' } };
  eq('vendasDoMes segue devolvendo o lancado; vendasFechadasDoMes nao conta o parcial',
    [P.vendasDoMes(metas, '2025-10'), P.vendasFechadasDoMes(metas, '2025-10'), P.vendasFechadasDoMes(metas, '2025-09')], [60, null, 100]);
  eq('ano com um mes parcial nao tem "total do ano"', P.totalAnualVendas(metas, 2025), null);
  const doisAnos = Object.assign({}, metas, metasDe({ '2026-09': 110, '2026-10': 110 }));
  const g = P.crescimentoAteAgora(doisAnos, 2026, '2026-11-11');
  eq('crescimento ate agora deixa de fora o mes parcial (dos dois lados)', [g.atual, g.anterior, g.deMes, g.ateMes], [110, 100, 9, 9]);
  const p = P.projecaoAnual([
    { mes: '2026-09', objetivo: 100000, feriados: [], faturamento: { acumulado: 90000, ate: '2026-09-30' } },
    parcial
  ], '2026-11-11');
  eq('projecao anual: o mes parcial e avisado e nao entra na soma',
    [p.realizado, p.fechadosParciais, p.fechadosSemVendas], [90000, ['2026-10'], []]);
}

// ── O que foi digitado num campo de dinheiro ─────────────────
eq('campo vazio = apagar; numero a brasileira = valor; texto que nao e numero = invalido (nunca apaga nem aproxima)',
  ['', '  ', '6.470.000', 'R$ 1.234,56', ' 0 ', 'abc', '6,47mi', '-', '12a'].map(t => P.valorDigitado(t)),
  [{ vazio: true }, { vazio: true }, { valor: 6470000 }, { valor: 1234.56 }, { valor: 0 },
   { invalido: true }, { invalido: true }, { invalido: true }, { invalido: true }]);
// Auditoria de 30/12/2026: a validacao deixava passar espaco e separador
// repetido, e a conversao parava no primeiro: "6 470 000" virava 6. A
// correcao e' do leitor de numeros (App.parseNumeroBR): espaco entre
// grupos de tres e' milhar; o resto e' invalido — nunca o comeco do texto.
eq('espaco como milhar vale ("6 470 000" = 6.470.000, nunca 6); separador fora do lugar e invalido',
  ['6 470 000', '1 234,56', 'R$ 6 470 000,50', '-1 000', '1..2', '1,2,3', '6 47', '1 2 3', '1.2.3'].map(t => P.valorDigitado(t)),
  [{ valor: 6470000 }, { valor: 1234.56 }, { valor: 6470000.5 }, { valor: -1000 }, { invalido: true }, { invalido: true }, { invalido: true }, { invalido: true }, { invalido: true }]);
eq('unidade no campo de dinheiro continua invalida (o campo e so numero)',
  ['100 reais', '10%', '5-3'].map(t => P.valorDigitado(t)), [{ invalido: true }, { invalido: true }, { invalido: true }]);

// ── A pagar por semana de pagamento (sab-sex) dentro do mes ──
// A regra combinada em 30/08/2026: cada semana soma SO os vencimentos
// do proprio mes (a soma das semanas fecha com o "A pagar real"), e a
// semana que cruza a virada aparece nos dois meses, cada um com a sua
// parte. Agosto/2026 comeca num sabado; setembro comeca numa terca.
{
  const porDia = { '2026-08-01': 100, '2026-08-07': 50, '2026-08-10': 200,
                   '2026-08-31': 400, '2026-09-01': 70 };
  const ago = P.semanasDoMes(porDia, '2026-08');
  eq('agosto comeca no proprio sabado: 1a semana 01-07 cheia',
    [ago[0].ini, ago[0].fim, ago[0].valor, ago[0].parcial],
    ['2026-08-01', '2026-08-07', 150, false]);
  eq('a semana seguinte pega o dia 10', ago[1].valor, 200);
  eq('a ultima semana de agosto cruza para setembro (parcial)',
    [ago[ago.length - 1].ini, ago[ago.length - 1].fim, ago[ago.length - 1].parcial],
    ['2026-08-29', '2026-09-04', true]);
  eq('  ...e soma SO a parte de agosto (o 31/08)', ago[ago.length - 1].valor, 400);
  eq('a soma das semanas fecha com o total do mes',
    ago.reduce((s, x) => s + x.valor, 0), 750);
  const set = P.semanasDoMes(porDia, '2026-09');
  eq('a MESMA semana aparece em setembro com a parte DELE (01/09)',
    [set[0].ini, set[0].valor, set[0].parcial], ['2026-08-29', 70, true]);
}

console.log(problemas ? '  >>> ' + problemas + ' PROBLEMA(S)' : '  >>> tudo certo');
process.exitCode = problemas ? 1 : 0;
