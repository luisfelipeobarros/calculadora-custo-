/*
  Custos — custo operacional a partir dos lancamentos do contador
  (layout de 19 colunas, uma planilha por banco/caixa).

  Dados FABRICADOS com a forma dos arquivos reais (repositorio
  publico: nenhum nome, CNPJ ou valor de verdade). O que se trava:

  - a leitura em pares D/C, com o que nao fecha (uma perna so', sem
    data, sem valor, valores diferentes) indo para `problemas` e
    NUNCA virando lancamento pela metade;
  - a natureza pelo caminho do dinheiro: credito em caixa/banco =
    saida, debito = entrada, os dois = transferencia (fora de tudo);
  - a classificacao: escolha manual > regra da configuracao >
    historico (so' em conta generica) > conta > "a classificar";
  - mercadoria, frete de compra e ICMS de fronteira sao custo do
    PRODUTO, nao custo operacional (decisao de 21/09/2026);
  - estorno abate o grupo; recebimento soma em receita;
  - "valores a regularizar" sem padrao reconhecido fica A CLASSIFICAR,
    nunca herda grupo em silencio;
  - o id de importacao e' deterministico e nao colide quando o numero
    do contador se repete entre arquivos.
*/
const C = require('../custos-nucleo.js');

let problemas = 0;
const ok = (t) => console.log('  [ok] ' + t);
const erro = (t) => { console.log('  [X] ' + t); problemas++; };
const eq = (t, a, b) => {
  const va = JSON.stringify(a), vb = JSON.stringify(b);
  va === vb ? ok(t) : erro(t + ' — esperava ' + vb + ', veio ' + va);
};

const EMPRESA = '00111222000133|000000000';
const perna = (num, data, valor, conta, dc, hist, seq) =>
  [num, data, valor, '1', null, conta, dc, valor, EMPRESA, null, null, hist, 'N', 'D', null, null, null, null, seq];
const par = (num, data, valor, deb, cre, hist, seq) =>
  [perna(num, data, valor, deb, 'D', hist, seq), perna(num, data, valor, cre, 'C', hist, seq + 1)];

const BRADESCO = '1.1.1.2.0001', ITAU = '1.1.1.2.0002', CAIXA = '1.1.1.1.0001', VINC = '1.1.1.4.0006';

// ── 1. Leitura ───────────────────────────────────────────────

{
  const matriz = [].concat(
    par('00000001', new Date(2026, 0, 5), 700, '4.2.1.1.0021', BRADESCO, 'VALOR REF A FRETE  DE   ENTREGA ', 10),
    par('00000002', '12/01/2026', '1.234,56', '2.1.1.1.0001', BRADESCO, 'VALOR REF A FORNECEDOR', 12),
    [[null, null, null, null, null, null, null]],                        // linha em branco
    [perna('00000003', new Date(2026, 0, 7), 50, ITAU, 'D', 'UMA PERNA SO', 14)],
    par('00000004', null, 80, '4.2.4.1.0001', ITAU, 'TARIFA SEM DATA', 15),
    par('00000005', new Date(2026, 0, 8), null, '4.2.4.1.0001', ITAU, 'TARIFA SEM VALOR', 17),
    [perna('00000006', new Date(2026, 0, 9), 100, '4.2.4.1.0001', 'D', 'VALORES DIFERENTES', 19),
     perna('00000006', new Date(2026, 0, 9), 90, ITAU, 'C', 'VALORES DIFERENTES', 20)],
    [['Total', null, 999, null, null, 'abc', 'X']]                        // rodape estranho
  );
  const r = C.lerLayoutContador(matriz, 'BANCO TESTE.XLS');
  eq('leitura: dois lancamentos validos', r.lancamentos.length, 2);
  eq('leitura: data Date vira ISO, valor numero vira centavos, historico sem espaco sobrando',
    [r.lancamentos[0].data, r.lancamentos[0].mes, r.lancamentos[0].valorCentavos, r.lancamentos[0].historico],
    ['2026-01-05', '2026-01', 70000, 'VALOR REF A FRETE DE ENTREGA']);
  eq('leitura: data dd/mm/aaaa e valor "1.234,56" em texto tambem',
    [r.lancamentos[1].data, r.lancamentos[1].valorCentavos], ['2026-01-12', 123456]);
  eq('leitura: debito e credito no lugar, com o arquivo junto',
    [r.lancamentos[1].contaDebito, r.lancamentos[1].contaCredito, r.lancamentos[1].arquivo],
    ['2.1.1.1.0001', BRADESCO, 'BANCO TESTE.XLS']);
  eq('leitura: o que nao fecha vai para problemas, com o tipo',
    r.problemas.map(p => p.tipo), ['pernas', 'semData', 'semValor', 'valoresDiferentes', 'linhaEstranha']);
  eq('leitura: nenhuma linha de modelo neste arquivo', r.linhasDeModelo, 0);
  eq('leitura: o problema diz arquivo, linha e historico',
    /BANCO TESTE\.XLS, linha 6 .*UMA PERNA SO/.test(r.problemas[0].texto), true);
  eq('leitura: matriz vazia', C.lerLayoutContador([], 'x'), { lancamentos: [], problemas: [], linhasDeModelo: 0 });
  eq('leitura: planilha de outro formato (folha por funcionario) nao rende lancamento',
    C.lerLayoutContador([['Funcionario', 'VALOR', 'Banco'], ['FULANO', 1182.04, 'DINHEIRO'], ['TOTAL', 26331.52]], 'FOLHA.xlsx').lancamentos.length, 0);
}

// Sobra do modelo do mes anterior: conta e D/C preenchidos, data e
// valor em branco. Contada, nao vira problema nem lancamento.
{
  const m = [].concat(
    par('00000001', new Date(2026, 7, 3), 100, '4.2.4.1.0001', BRADESCO, 'TARIFA', 1),
    par('00000002', null, null, '2.1.4.1.0001', CAIXA, 'SALARIO EM DINHEIRO', 3),
    par('00000003', null, null, '4.2.1.1.0042', CAIXA, 'EXTRA', 5));
  const r = C.lerLayoutContador(m, 'CAIXA AGOSTO.xls');
  eq('modelo: so o lancamento preenchido vale', [r.lancamentos.length, r.problemas.length, r.linhasDeModelo], [1, 0, 4]);
  const soModelo = C.lerLayoutContador(par('00000009', null, null, '4.2.4.1.0001', ITAU, 'TARIFA'), 'BANCO VAZIO.XLS');
  const j = C.juntarLeituras([Object.assign({ arquivo: 'CAIXA AGOSTO.xls' }, r), Object.assign({ arquivo: 'BANCO VAZIO.XLS' }, soModelo)]);
  eq('modelo: o lote soma as linhas e diz por que o arquivo vazio ficou de fora',
    [j.linhasDeModelo, j.ignorados], [6, [{ arquivo: 'BANCO VAZIO.XLS', motivo: 'só linhas de modelo, sem data nem valor' }]]);
  // Outro formato (relacao de notas de servico): zero avisos, e' so' ignorado.
  const outro = C.lerLayoutContador([['DATA', 'NFS', 'FORNECEDOR', 'DESCRICAO', 'VALOR', 'PAGAMENTO', 80], ['x', 1, 'y', 'z', 10, 'BOLETO', null]], 'SERVICOS.xlsx');
  eq('outro formato: nenhum lancamento e NENHUM aviso', [outro.lancamentos.length, outro.problemas.length], [0, 0]);
}

// Numero do contador repetido entre arquivos: ids diferentes; mesmo
// arquivo relido: id igual.
{
  const a = C.lerLayoutContador(par('00004425', new Date(2026, 0, 28), 110, '4.2.1.1.0021', CAIXA, 'FRETE', 598170), 'CAIXA.xlsx').lancamentos[0];
  const b = C.lerLayoutContador(par('00004425', new Date(2026, 0, 28), 110, '4.2.4.1.0001', ITAU, 'TARIFA', 598170), 'BANCO.xls').lancamentos[0];
  const a2 = C.lerLayoutContador(par('00004425', new Date(2026, 0, 28), 110, '4.2.1.1.0021', CAIXA, 'FRETE', 598170), 'CAIXA.xlsx').lancamentos[0];
  eq('id: mesmo numero em arquivos diferentes nao colide', C.idImportado(a) === C.idImportado(b), false);
  eq('id: reler o mesmo arquivo da o MESMO id (reimportar nao duplica)', C.idImportado(a), C.idImportado(a2));
  eq('id: comeca com imp_ e o mes', /^imp_2026-01_/.test(C.idImportado(a)), true);
  const renomeado = C.lerLayoutContador(par('00004425', new Date(2026, 0, 28), 110, '4.2.1.1.0021', CAIXA, 'FRETE', 598170), 'CAIXA (1).xlsx');
  eq('id: arquivo renomeado da o MESMO id (o nome fica de fora)', C.idImportado(renomeado.lancamentos[0]), C.idImportado(a));

  // Lote de arquivos: copia descartada pelo conteudo, documento de apoio listado.
  const lote = C.juntarLeituras([
    Object.assign({ arquivo: 'CAIXA.xlsx' }, C.lerLayoutContador(par('00004425', new Date(2026, 0, 28), 110, '4.2.1.1.0021', CAIXA, 'FRETE', 598170), 'CAIXA.xlsx')),
    Object.assign({ arquivo: 'CAIXA (1).xlsx' }, renomeado),
    Object.assign({ arquivo: 'FOLHA.xlsx' }, C.lerLayoutContador([['Funcionario', 'VALOR'], ['FULANO', 1182.04]], 'FOLHA.xlsx')),
    Object.assign({ arquivo: 'BANCO.xls' }, C.lerLayoutContador(par('00004425', new Date(2026, 0, 28), 110, '4.2.4.1.0001', ITAU, 'TARIFA', 598170), 'BANCO.xls'))
  ]);
  eq('lote: dois lancamentos (a copia nao dobra)', lote.lancamentos.length, 2);
  eq('lote: copia e documento de apoio listados como ignorados, com o motivo',
    lote.ignorados, [{ arquivo: 'CAIXA (1).xlsx', motivo: 'cópia de outro arquivo do lote' }, { arquivo: 'FOLHA.xlsx', motivo: 'outro formato (documento de apoio)' }]);
}

// ── 2. Natureza ──────────────────────────────────────────────

const L = (deb, cre, hist, valor, extra) => Object.assign(
  { data: '2026-01-10', mes: '2026-01', valorCentavos: valor == null ? 10000 : valor, contaDebito: deb, contaCredito: cre, historico: hist || '' }, extra);

eq('natureza: credito em banco = saida', C.natureza(L('4.2.1.1.0034', BRADESCO)), 'saida');
eq('natureza: credito em caixa (dinheiro) = saida', C.natureza(L('4.2.1.1.0034', CAIXA)), 'saida');
eq('natureza: debito em banco = entrada', C.natureza(L(BRADESCO, '1.1.2.1.0001')), 'entrada');
eq('natureza: banco contra vinculada = transferencia', C.natureza(L(BRADESCO, VINC)), 'transferencia');
eq('natureza: nenhuma das duas e caixa = outro', C.natureza(L('4.2.1.1.0034', '2.1.1.1.0001')), 'outro');

// ── 3. Classificacao ─────────────────────────────────────────

const g = (l, cfg) => C.classificar(l, cfg).grupo;
const t = (l, cfg) => C.classificar(l, cfg).tipo;

eq('conta exata: energia = ocupacao (operacional)', [g(L('4.2.1.1.0034', BRADESCO)), t(L('4.2.1.1.0034', BRADESCO))], ['ocupacao', 'operacional']);
eq('prefixo: 2.1.4.x = pessoal', g(L('2.1.4.1.0007', BRADESCO, 'RESCISAO')), 'pessoal');
eq('prefixo mais longo vence: 4.2.4.x = financeiras, nao "outras"', g(L('4.2.4.1.0001', BRADESCO)), 'financeiras');
eq('4.2.x sem conta cadastrada = outras despesas (operacional)', [g(L('4.2.1.1.0099', BRADESCO)), t(L('4.2.1.1.0099', BRADESCO))], ['outras', 'operacional']);
eq('adiantamento quinzenal (1.1.2.4.0003) = pessoal', g(L('1.1.2.4.0003', CAIXA, 'QUINZENA')), 'pessoal');

// As tres decisoes de 21/09/2026: custo do PRODUTO, nao operacional.
eq('fornecedor de mercadoria = cmv', t(L('2.1.1.1.0001', BRADESCO)), 'cmv');
eq('frete de compra (CT-e, fretes a pagar) = cmv', [g(L('2.1.1.1.0003', BRADESCO, 'FRETE CTE 8800')), t(L('2.1.1.1.0003', BRADESCO))], ['frete_compra', 'cmv']);
eq('ICMS de fronteira (ST fora da nota) = cmv', [g(L('2.1.3.1.0001', BRADESCO)), t(L('2.1.3.1.0001', BRADESCO))], ['icms_fronteira', 'cmv']);
eq('demais tributos = impostos', t(L('2.1.3.2.0001', BRADESCO, 'IMPOSTO TRIBUTO')), 'imposto');
eq('frete pago na hora (entrega) CONTINUA operacional', t(L('4.2.1.1.0021', CAIXA, 'FRETE SEQ 1158949')), 'operacional');

// Conta generica: o historico decide.
const REG = '1.1.2.4.0001';
eq('a regularizar + PARCELAMENTO = emprestimos', g(L(REG, ITAU, 'PARCELAMENTO')), 'emprestimos');
eq('a regularizar + CAPITAL DE GIRO = emprestimos', g(L(REG, BRADESCO, 'OPERAÇÃO CAPITAL DE GIRO 12/36')), 'emprestimos');
eq('a regularizar + "PARCIAL PARCELAM 12/36" (abreviado) = emprestimos', g(L(REG, ITAU, 'PARCIAL PARCELAM 12/36')), 'emprestimos');
eq('a regularizar + aplicacao/resgate de CDB = aplicacoes (fora do custo)',
  [g(L(REG, ITAU, 'APLICAÇÃO CDB AUTOMATICO')), g(L(ITAU, REG, 'RESGATE CDB AUTOMATICO')), t(L(REG, ITAU, 'APLICAÇÃO CDB'))], ['aplicacoes', 'aplicacoes', 'financiamento']);
eq('a regularizar + venda cancelada = deducao de receita', g(L(REG, CAIXA, 'VALOR REF A VENDA CANCELADA')), 'devolucao_cliente');
eq('a regularizar + IPVA = impostos', g(L(REG, BRADESCO, 'VALOR REF A TRIBUTO IPVA')), 'impostos');
eq('a regularizar + aluguel = ocupacao', g(L(REG, BRADESCO, 'VALOR REF A ALUGUEL')), 'ocupacao');
eq('a regularizar + eletricista/serralheiro/manutencao = servicos',
  [g(L(REG, CAIXA, 'PAGTO DE SERVIÇO DE ELETRICISTA')), g(L(REG, CAIXA, 'PAGTO DE SERRALHEIRO')), g(L(REG, CAIXA, 'PAGTO MANUTENÇÃO DO AR'))], ['servicos', 'servicos', 'servicos']);
eq('a regularizar + JUROS = financeiras (juros vence emprestimo)', g(L(REG, ITAU, 'JUROS MORA GIRO 23/42')), 'financeiras');
eq('a regularizar + advogada = servicos', g(L(REG, BRADESCO, 'VALORES A REGULARIZAR PAGTO ADVOGADA FULANA')), 'servicos');
eq('a regularizar + contabilidade = servicos', g(L(REG, BRADESCO, 'PAGTO XYZ SOLUÇÕES CONTABEIS')), 'servicos');
eq('a regularizar + marketing = servicos', g(L(REG, BRADESCO, 'AGENCIA NOVA DIGITAL (MARKETING)')), 'servicos');
eq('a regularizar + devolucao cliente = deducao de receita', [g(L(REG, CAIXA, 'VALOR REF DEVOLUÇÃO CLIENTE')), t(L(REG, CAIXA, 'VALOR REF DEVOLUÇÃO CLIENTE'))], ['devolucao_cliente', 'receita']);
eq('a regularizar SEM padrao = a classificar (nunca herda grupo)', g(L(REG, BRADESCO, 'VALORES A REGULARIZAR FULANO DE TAL')), 'a_classificar');
eq('outras despesas + EXTRA SEMANAL = extras', g(L('4.2.1.1.0042', CAIXA, 'VALOR REF A EXTRA SEMANAL')), 'extras');
eq('outras despesas + seguranca = servicos', g(L('4.2.1.1.0042', CAIXA, 'SEGURANÇA ARMADA SEMANAL')), 'servicos');
eq('fornecedor de servicos + FRETE no historico = frete de compra', g(L('2.1.1.1.0002', BRADESCO, 'VALOR REF A FRETE TRANSPORTADOR NFSE 148')), 'frete_compra');
eq('fornecedor de servicos sem frete = servicos', g(L('2.1.1.1.0002', BRADESCO, 'NFSE 22 PLACAS')), 'servicos');
// Conta ESPECIFICA nao passa pelo historico: "frete" numa tarifa nao muda o grupo.
eq('historico so decide em conta generica', g(L('4.2.4.1.0001', BRADESCO, 'TARIFA FRETE')), 'financeiras');

// Configuracao (vem do Firestore — e' onde moram os nomes proprios).
{
  const cfg = { regras: [{ contem: 'Fulano de Tal', grupo: 'socios' }, { contem: 'xyz', grupo: 'nao-existe' }], porConta: { '4.2.1.1.0044': 'pessoal' } };
  eq('regra da configuracao: casa sem caixa/acento e vence a conta generica',
    [g(L(REG, BRADESCO, 'VALORES A REGULARIZAR FULANO DE TAL'), cfg), t(L(REG, BRADESCO, 'FULANO DE TAL'), cfg)], ['socios', 'socios']);
  eq('regra da configuracao vale para QUALQUER conta', g(L('4.2.1.1.0034', BRADESCO, 'ENERGIA FULANO DE TAL'), cfg), 'socios');
  eq('regra com grupo inexistente e ignorada', g(L(REG, BRADESCO, 'PAGTO XYZ'), cfg), 'a_classificar');
  eq('porConta da configuracao troca o grupo da conta', g(L('4.2.1.1.0044', BRADESCO, 'CARTAO'), cfg), 'pessoal');
  eq('escolha manual no lancamento vence tudo',
    [g(L(REG, BRADESCO, 'FULANO DE TAL', 100, { grupoCusto: 'ocupacao' }), cfg), C.classificar(L(REG, BRADESCO, 'x', 1, { grupoCusto: 'ocupacao' }), cfg).como], ['ocupacao', 'escolhido no lançamento']);
  eq('escolha manual com grupo inexistente e ignorada', g(L('4.2.1.1.0034', BRADESCO, '', 1, { grupoCusto: 'zzz' })), 'ocupacao');
}

// ── 4. Resumo do mes ─────────────────────────────────────────

{
  const mes = [
    L('4.2.1.1.0034', BRADESCO, 'ENERGIA', 100000),                  // operacional 1.000
    L('2.1.4.1.0001', CAIXA, 'SALARIO', 500000),                     // operacional 5.000
    L(BRADESCO, '4.2.1.1.0034', 'ESTORNO ENERGIA', 10000),           // estorno -100
    L('2.1.1.1.0001', BRADESCO, 'FORNECEDOR', 4000000),              // cmv 40.000
    L('2.1.3.1.0001', BRADESCO, 'ICMS FRONTEIRA', 800000),           // cmv 8.000
    L('2.1.3.2.0001', BRADESCO, 'TRIBUTO', 200000),                  // imposto 2.000
    L('4.2.4.1.0001', ITAU, 'TARIFA', 5000),                         // financeiro 50
    L(REG, ITAU, 'PARCELAMENTO', 1000000),                           // financiamento +10.000
    L(ITAU, REG, 'PARCELAMENTO', 1000000),                           // ...e a entrada que anula
    L(VINC, '1.1.2.1.0002', 'RECEBIMENTO DE CARTAO', 9000000),       // receita 90.000
    L(REG, CAIXA, 'VALOR REF DEVOLUÇÃO CLIENTE', 20000),             // receita -200
    L(BRADESCO, VINC, 'TRANSF VINCULADA/BANCO', 8000000),            // transferencia
    L(REG, BRADESCO, 'VALORES A REGULARIZAR FULANO', 30000)          // pendente 300
  ];
  const r = C.resumoDoMes(mes, {});
  eq('custo operacional = energia + salario - estorno', r.custoOperacionalCentavos, 590000);
  eq('custo TOTAL = operacional + impostos + financeiro + a classificar (mercadoria, emprestimo e receita fora)',
    r.custoTotalCentavos, 590000 + 200000 + 5000 + 30000);
  eq('custo total com financeiro NEGATIVO (estorno maior que os juros) abate, nao some',
    C.custoTotalCentavos({ operacional: 1000, imposto: 200, financeiro: -300, pendente: 50, cmv: 999999 }), 950);
  eq('custo total sem tipos = 0', C.custoTotalCentavos(null), 0);
  eq('cmv = mercadoria + ICMS de fronteira, FORA do operacional', r.tipos.cmv, 4800000);
  eq('impostos e financeiro separados', [r.tipos.imposto, r.tipos.financeiro], [200000, 5000]);
  eq('parcelamento que entra e sai no mes se anula', r.tipos.financiamento, 0);
  eq('receita = recebimentos - devolucao a cliente', r.tipos.receita, 8980000);
  eq('transferencia nao entra em nada', [r.transferenciasCentavos, r.saidasCentavos + r.entradasCentavos], [8000000, 6655000 + 10010000]);
  eq('a classificar: valor e a lista para a tela resolver', [r.pendenteCentavos, r.pendentes.length, r.pendentes[0].historico], [30000, 1, 'VALORES A REGULARIZAR FULANO']);
  const ocup = r.grupos.find(x => x.id === 'ocupacao');
  eq('grupo traz total, quantidade e o detalhe por conta',
    [ocup.totalCentavos, ocup.qtd, ocup.contas['4.2.1.1.0034']], [90000, 2, { totalCentavos: 90000, qtd: 2 }]);
  eq('grupos ordenados pelo valor (maior primeiro)', r.grupos[0].id, 'recebimentos');
  eq('mes vazio: tudo zero, nada explode', C.resumoDoMes([], {}).custoOperacionalCentavos, 0);
}

eq('percentual do faturamento: 590.000 centavos sobre R$ 100.000 = 5,9%', C.percentualDoFaturamento(590000, 100000), 0.059);
eq('sem faturamento: null, nunca zero nem infinito', [C.percentualDoFaturamento(590000, 0), C.percentualDoFaturamento(590000, null)], [null, null]);

// Todo grupo aponta para um tipo que existe (a tela monta as secoes por tipo).
eq('todo grupo tem tipo valido', Object.keys(C.GRUPOS).filter(k => !C.TIPOS[C.GRUPOS[k].tipo]), []);

// ── Reimportacao: o que saiu ou mudou nas planilhas ──────────
// A gravacao e' por id e nunca apagava nada: linha que o contador
// corrigia entrava de novo e a antiga ficava, contando em dobro — com a
// tela dizendo "nada duplica" (auditoria de 11/11/2026).
{
  const ler = (linhas, arquivo) => {
    const r = C.lerLayoutContador(linhas, arquivo);
    r.arquivo = arquivo;
    return r;
  };
  // Como a tela guarda um importado ja' gravado (cuDoDoc).
  const gravado = (l, extra) => Object.assign({
    id: C.idImportado(l), arquivo: l.arquivo, data: l.data, valorCentavos: l.valorCentavos,
    contaDebito: l.contaDebito, contaCredito: l.contaCredito, historico: l.historico, grupoCusto: null
  }, extra || {});

  const antes = C.juntarLeituras([
    ler([].concat(
      par('00000001', new Date(2026, 7, 3), 500, '4.2.1.1.0034', BRADESCO, 'VALOR REF A ENERGIA', 1),
      par('00000002', new Date(2026, 7, 4), 300, '1.1.2.4.0001', BRADESCO, 'VALORES A REGULARIZAR BELTRANO', 3),
      par('00000003', new Date(2026, 7, 5), 80, '4.2.4.1.0001', BRADESCO, 'TARIFA', 5)
    ), 'BANCO BRADESCO AGOSTO.xls'),
    ler(par('00000001', new Date(2026, 7, 6), 900, '4.2.1.1.0024', ITAU, 'COMBUSTIVEL', 1), 'BANCO ITAU AGOSTO.xls')
  ]).lancamentos;
  const existentes = antes.map(l => gravado(l));
  existentes[1].grupoCusto = 'servicos'; // o "a regularizar" foi classificado a mao

  const igual = C.compararImportacao(existentes, antes);
  eq('reimportar as MESMAS planilhas: tudo igual, nada novo, nada sumido',
    [igual.iguais, igual.novos.length, igual.sumidos.length, igual.outrosQtd], [4, 0, 0, 0]);

  // O contador corrigiu o valor da linha 2 (300 -> 350) e TIROU a tarifa;
  // so' o arquivo do Bradesco voltou.
  const depois = C.juntarLeituras([ler([].concat(
    par('00000001', new Date(2026, 7, 3), 500, '4.2.1.1.0034', BRADESCO, 'VALOR REF A ENERGIA', 1),
    par('00000002', new Date(2026, 7, 4), 350, '1.1.2.4.0001', BRADESCO, 'VALORES A REGULARIZAR BELTRANO', 3)
  ), 'BANCO BRADESCO AGOSTO.xls')]).lancamentos;
  const cmp = C.compararImportacao(existentes, depois);
  eq('linha corrigida e linha retirada: as duas versoes antigas aparecem como SUMIDAS (nunca ficam caladas)',
    [cmp.iguais, cmp.novos.length, cmp.sumidos.map(s => s.valorCentavos).sort((a, b) => a - b), cmp.sumidosCentavos],
    [1, 1, [8000, 30000], 38000]);
  eq('arquivo que NAO veio no lote (Itau) nao e\' condenado: so\' avisado, com o nome',
    [cmp.outrosQtd, cmp.outros], [1, [{ arquivo: 'BANCO ITAU AGOSTO.xls', qtd: 1 }]]);
  eq('a classificacao feita a mao passa para a versao corrigida (substituto obvio)',
    cmp.herdar, [{ de: existentes[1].id, para: C.idImportado(depois[1]), grupoCusto: 'servicos' }]);

  // Nome do arquivo com caixa/acento diferente continua sendo o mesmo arquivo.
  const outroNome = depois.map(l => Object.assign({}, l, { arquivo: 'banco bradesco agosto.XLS' }));
  eq('o mesmo arquivo com outra caixa no nome ainda e\' "o mesmo arquivo"',
    C.compararImportacao(existentes, outroNome).sumidos.length, 2);

  // Duas linhas identicas de cada lado: nao ha' substituto OBVIO — nao herda.
  const tarifas = C.juntarLeituras([ler([].concat(
    par('00000001', new Date(2026, 7, 5), 10, '1.1.2.4.0001', BRADESCO, 'TARIFA AVULSA', 1),
    par('00000002', new Date(2026, 7, 5), 10, '1.1.2.4.0001', BRADESCO, 'TARIFA AVULSA', 3)
  ), 'B.xls')]).lancamentos;
  const renumeradas = C.juntarLeituras([ler([].concat(
    par('00000007', new Date(2026, 7, 5), 10, '1.1.2.4.0001', BRADESCO, 'TARIFA AVULSA', 13),
    par('00000008', new Date(2026, 7, 5), 10, '1.1.2.4.0001', BRADESCO, 'TARIFA AVULSA', 15)
  ), 'B.xls')]).lancamentos;
  const amb = C.compararImportacao(tarifas.map(l => gravado(l, { grupoCusto: 'financeiras' })), renumeradas);
  eq('planilha renumerada: tudo sumido + tudo novo (e\' o caso que DOBRAVA o mes); par ambiguo nao herda',
    [amb.iguais, amb.sumidos.length, amb.novos.length, amb.herdar.length], [0, 2, 2, 0]);

  eq('mes sem importacao anterior: tudo novo, nada a apagar',
    [C.compararImportacao([], depois).novos.length, C.compararImportacao([], depois).sumidos.length], [2, 0]);
}

// ── Regras da configuracao: funcoes puras para a transacao ───
{
  const regras = [{ contem: 'Fulano', grupo: 'servicos' }, { contem: 'Posto', grupo: 'combustivel' }];
  eq('adicionar: entra no fim, sem mexer na lista recebida',
    [C.adicionarRegra(regras, 'Grafica', 'consumo').map(r => r.contem), regras.length], [['Fulano', 'Posto', 'Grafica'], 2]);
  eq('adicionar com o mesmo texto (sem caixa/acento): substitui, nao duplica',
    C.adicionarRegra(regras, 'FULANO', 'extras'), [{ contem: 'Posto', grupo: 'combustivel' }, { contem: 'FULANO', grupo: 'extras' }]);
  eq('remover pelo TEXTO, nao pela posicao',
    C.removerRegra(regras, 'posto'), [{ contem: 'Fulano', grupo: 'servicos' }]);
  eq('remover o que ja\' nao existe (outra maquina tirou): lista igual, sem erro',
    [C.removerRegra(regras, 'nao existe').length, C.removerRegra(null, 'x')], [2, []]);
}

// ── A tela usa as funcoes acima (controle-notas.html) ────────
{
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'controle-notas.html'), 'utf8');
  eq('a previa compara o lote com o que ja\' esta\' gravado, e gravar oferece apagar o que saiu (com confirmacao)',
    [/CustosNucleo\.compararImportacao\(cu\.importados, p\.lancamentos\)/.test(html),
     /titulo: 'Lançamentos que saíram das planilhas'/.test(html),
     /return cuApagarSumidos\(cmp\)/.test(html)], [true, true, true]);
  eq('nenhum texto da tela promete mais "nada duplica"', /nada duplica/.test(html), false);
  eq('regras: gravadas por transacao em cima do que esta\' no banco, nunca o documento inteiro da copia local',
    [/cuSalvarConfig\(function\(regras\)\{ return CustosNucleo\.adicionarRegra\(regras, txt, grupo\); \}\)/.test(html),
     /cuSalvarConfig\(function\(regras\)\{ return CustosNucleo\.removerRegra\(regras, r\.contem\); \}\)/.test(html),
     /\.doc\('custos'\)\.set\(/.test(html), /cu\.config\.regras\.(push|splice)\(/.test(html)], [true, true, false, false]);
}

// Auditoria externa de 11/11/2026 — entrada nao classificada NAO abate o custo.
{
  const energia = L('4.2.1.1.0034', '1.1.1.2.0001', 'ENERGIA', 1000000);
  const deposito = L('1.1.1.2.0001', '1.1.2.4.0001', 'DEPOSITO NAO IDENTIFICADO', 3000000);
  const r = C.resumoDoMes([energia, deposito], {});
  eq('deposito a regularizar (entrada) fica FORA do custo: 10.000 de energia continuam 10.000',
    [r.custoTotalCentavos, r.pendenteCentavos], [1000000, 0]);
  eq('a entrada sai contada a parte, para a tela avisar (nunca some calada)',
    [r.entradasAClassificar.qtd, r.entradasAClassificar.centavos, r.entradasCentavos], [1, 3000000, 3000000]);
  eq('SAIDA em valores a regularizar continua no "a classificar" e continua no custo total',
    (x => [x.custoTotalCentavos, x.pendenteCentavos, x.entradasAClassificar.qtd])(C.resumoDoMes([L('1.1.2.4.0001', '1.1.1.2.0001', 'SEM PADRAO NENHUM', 500000)], {})),
    [500000, 500000, 0]);
  // Regra de texto so' vale para saida: a entrada de cliente com a palavra no historico nao vira custo negativo.
  const grupoOp = Object.keys(C.GRUPOS).filter(g => C.GRUPOS[g].tipo === 'operacional')[0];
  const pix = L('1.1.1.2.0001', '1.1.2.1.0001', 'PIX JOAO ALUGUEL', 500000);
  const rr = C.resumoDoMes([pix], { regras: [{ contem: 'aluguel', grupo: grupoOp }] });
  eq('regra de texto NAO pega entrada de cliente: custo operacional zero, entrada na receita',
    [rr.custoOperacionalCentavos, rr.custoTotalCentavos, C.classificar(pix, { regras: [{ contem: 'aluguel', grupo: grupoOp }] }).tipo], [0, 0, 'receita']);
  eq('a mesma regra continua valendo para a SAIDA',
    C.classificar(L('1.1.2.4.0001', '1.1.1.2.0001', 'ALUGUEL GALPAO', 100000), { regras: [{ contem: 'aluguel', grupo: grupoOp }] }).grupo, grupoOp);
  // Estorno de verdade continua abatendo: entrada numa conta de custo, ou escolhida a mao.
  eq('entrada em conta de despesa (estorno) continua abatendo o grupo',
    C.resumoDoMes([energia, L('1.1.1.2.0001', '4.2.1.1.0034', 'ESTORNO ENERGIA', 200000)], {}).custoTotalCentavos, 800000);
  eq('entrada a regularizar com grupo escolhido A MAO vale como estorno daquele grupo',
    C.resumoDoMes([energia, Object.assign({}, deposito, { grupoCusto: grupoOp })], {}).custoTotalCentavos, 1000000 - 3000000);
}

// Linhas de modelo SEM numero (varios pares no rodape) sao contadas, nao viram erro de pernas.
{
  const linha = (num, conta, dc) => { const r = new Array(19).fill(''); r[0] = num; r[5] = conta; r[6] = dc; return r; };
  const lido = C.lerLayoutContador([linha('', '4.2.1.1.0034', 'D'), linha('', '1.1.1.2.0001', 'C'), linha('', '4.2.1.1.0034', 'D'), linha('', '1.1.1.2.0001', 'C')], 'x.xlsx');
  eq('modelo sem numero no rodape: 4 linhas contadas como modelo, nenhum problema de pernas',
    [lido.lancamentos.length, lido.problemas.length, lido.linhasDeModelo], [0, 0, 4]);
}

// Auditoria de 30/12/2026 — padrao EMBUTIDO de historico nao faz de uma entrada um estorno de custo.
{
  const REG = '1.1.2.4.0001';
  const servico = L('4.2.1.1.0026', BRADESCO, 'SERVICO DE PINTURA', 500000);
  const deposito = L(BRADESCO, REG, 'PIX RECEBIDO JS SERVICOS DE CONSTRUCAO LTDA', 3000000);
  const r = C.resumoDoMes([servico, deposito], {});
  eq('deposito de cliente com "SERVICOS" no nome nao abate o custo: servicos continuam 5.000 e o deposito vai para "entradas a classificar"',
    [r.custoOperacionalCentavos, r.custoTotalCentavos, r.entradasAClassificar.qtd, r.entradasAClassificar.centavos, C.classificar(deposito, {}).grupo],
    [500000, 500000, 1, 3000000, 'a_classificar']);
  eq('vale para todo padrao embutido de CUSTO (frete, aluguel, juros, extra, ipva, manutencao): entrada generica fica a classificar',
    ['DEPOSITO FRETE BRASIL TRANSPORTES', 'PIX ALUGUEL DE ANDAIME DEVOLVIDO', 'JUROS RECEBIDOS', 'PIX EXTRA', 'DEPOSITO IPVA', 'TED MANUTENCAO PREDIAL LTDA']
      .map(h => C.classificar(L(BRADESCO, REG, h), {}).grupo), ['a_classificar', 'a_classificar', 'a_classificar', 'a_classificar', 'a_classificar', 'a_classificar']);
  eq('a SAIDA com a mesma palavra continua classificada pelo historico',
    [C.classificar(L(REG, BRADESCO, 'PIX JS SERVICOS DE CONSTRUCAO LTDA'), {}).grupo, C.classificar(L(REG, BRADESCO, 'FRETE BRASIL TRANSPORTES'), {}).grupo], ['servicos', 'frete_compra']);
  eq('entrada que NAO e custo continua com o padrao embutido: emprestimo que entra, resgate de aplicacao, devolucao de fornecedor',
    ['CREDITO CAPITAL DE GIRO', 'RESGATE CDB', 'DEVOLUCAO DE FORNECEDOR CERAMICA X'].map(h => C.classificar(L(BRADESCO, REG, h), {}).grupo), ['emprestimos', 'aplicacoes', 'mercadoria']);
  eq('na duvida (primeiro padrao que casa e de custo) a entrada nao e classificada pelo seguinte', C.classificar(L(BRADESCO, REG, 'JUROS EMPRESTIMO'), {}).grupo, 'a_classificar');
  // A regra de texto CADASTRADA continua valendo nos dois sentidos em conta generica (decisao do README).
  const cfg = { regras: [{ contem: 'js servicos', grupo: 'servicos' }] };
  eq('regra de texto da configuracao continua valendo para a entrada em conta generica (estorno)',
    [C.classificar(deposito, cfg).grupo, C.classificar(deposito, cfg).sinal, C.resumoDoMes([servico, deposito], cfg).custoOperacionalCentavos], ['servicos', -1, 500000 - 3000000]);
  eq('estorno em conta de despesa continua abatendo (e a conta, nao o padrao embutido)',
    C.resumoDoMes([servico, L(BRADESCO, '4.2.1.1.0026', 'ESTORNO SERVICO', 100000)], {}).custoOperacionalCentavos, 400000);

  // Planilhas SEM a coluna 19: dois lancamentos diferentes com o mesmo numero, data, valor e contas.
  const semSeq = (hist, arq) => {
    const linhas = par('00000009', new Date(2026, 7, 5), 150, '4.2.4.1.0001', BRADESCO, hist, 1).map(l => { const c = l.slice(); c[18] = null; return c; });
    return Object.assign({ arquivo: arq }, C.lerLayoutContador(linhas, arq));
  };
  const a = semSeq('TARIFA PIX', 'BANCO A.xls'), b = semSeq('TARIFA BOLETO', 'BANCO B.xls');
  const jl = C.juntarLeituras([a, b]);
  eq('sem sequencial: o segundo continua de fora (o id nao muda — reimportar nao duplica), mas agora AVISADO',
    [jl.lancamentos.length, jl.problemas.map(p => p.tipo), /TARIFA BOLETO.*TARIFA PIX/.test(jl.problemas[0].texto), C.idImportado(a.lancamentos[0]) === C.idImportado(b.lancamentos[0])],
    [1, ['possivelColisao'], true, true]);
  eq('copia de verdade (mesmo historico) nao gera aviso', C.juntarLeituras([a, semSeq('TARIFA  PIX', 'BANCO A (1).xls')]).problemas.length, 0);
  // O id de quem ja' foi importado nao pode mudar (compatibilidade com o banco).
  eq('id de importacao e o mesmo de antes (com e sem sequencial)',
    [C.idImportado({ numero: '00000009', sequencial: null, data: '2026-08-05', mes: '2026-08', valorCentavos: 15000, contaDebito: '4.2.4.1.0001', contaCredito: BRADESCO, historico: 'X' }),
     C.idImportado({ numero: '00004425', sequencial: '598170', data: '2026-01-28', mes: '2026-01', valorCentavos: 11000, contaDebito: '4.2.1.1.0021', contaCredito: CAIXA, historico: 'FRETE' })],
    ['imp_2026-08_1kxqekv_15000', 'imp_2026-01_2qttmt_11000']); // valores calculados com a versao de 29/12/2026
}

console.log(problemas ? '  >>> ' + problemas + ' PROBLEMA(S)' : '  >>> tudo certo');
process.exitCode = problemas ? 1 : 0;
