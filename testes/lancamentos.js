/*
  Lancamentos contabeis (telas do controle-notas.html + nucleo).

  O que estes testes travam:
  - as partidas dobradas montadas pelo app (a funcionaria NUNCA
    escolhe D/C): saida = D categoria / C banco; entrada = D banco /
    C categoria; transferencia = D destino / C origem — e nada de
    partida com dado faltando;
  - pendencia (sem data ou sem valor) e que a EXPORTACAO estoura em
    vez de queimar numero de lancamento com linha lixo;
  - em qual arquivo a transferencia sai: no banco de MOVIMENTO (como
    na amostra real do contador), origem em caso de empate;
  - o layout de 19 colunas: sem cabecalho, duas linhas por
    lancamento (D primeiro), numero com 8 digitos, historico em
    maiusculas, constantes nas colunas certas e os DOIS contadores
    continuos entre exportacoes;
  - os seeds com a acentuacao corrigida (os JSONs de origem vieram
    com UTF-8 lido como Latin-1: "ItaÃº", "CombustÃ­vel").
*/
const App = require('../app-shared.js');
const L = require('../lancamentos-nucleo.js');

let problemas = 0;
const ok = (t) => console.log('  [ok] ' + t);
const erro = (t) => { console.log('  [X] ' + t); problemas++; };
const eq = (t, a, b) => {
  const va = JSON.stringify(a), vb = JSON.stringify(b);
  va === vb ? ok(t) : erro(t + ' — esperava ' + vb + ', veio ' + va);
};

// ── Partidas dobradas ────────────────────────────────────────

const bradesco = { conta: '1.1.1.2.0001', tipo: 'movimento' };
const pagueveloz = { conta: '1.1.1.4.0006', tipo: 'vinculada' };
const combustivel = { conta: '4.2.1.1.0024' };

eq('saida: D categoria / C banco',
  L.montarPartidas('saida', bradesco, combustivel, null),
  { debito: '4.2.1.1.0024', credito: '1.1.1.2.0001' });
eq('entrada: D banco / C categoria',
  L.montarPartidas('entrada', bradesco, { conta: '1.1.2.1.0001' }, null),
  { debito: '1.1.1.2.0001', credito: '1.1.2.1.0001' });
eq('transferencia: D destino / C origem',
  L.montarPartidas('transferencia', pagueveloz, null, bradesco),
  { debito: '1.1.1.2.0001', credito: '1.1.1.4.0006' });
eq('saida sem categoria nao monta (null, nunca partida pela metade)',
  L.montarPartidas('saida', bradesco, null, null), null);
eq('transferencia sem destino nao monta',
  L.montarPartidas('transferencia', bradesco, null, null), null);
eq('transferencia para a MESMA conta nao monta',
  L.montarPartidas('transferencia', bradesco, null, { conta: '1.1.1.2.0001' }), null);
eq('tipo desconhecido nao monta', L.montarPartidas('zzz', bradesco, combustivel, null), null);

// ── Pendencia ────────────────────────────────────────────────

const completo = { data: '2026-07-06', valor: 90.88,
  contaDebito: '4.2.1.1.0036', contaCredito: '1.1.1.2.0001' };
eq('sem data e pendente', L.pendente(Object.assign({}, completo, { data: null })), true);
eq('sem valor e pendente', L.pendente(Object.assign({}, completo, { valor: null })), true);
eq('valor zero e pendente (nao ha lancamento de zero)',
  L.pendente(Object.assign({}, completo, { valor: 0 })), true);
eq('sem a partida montada e pendente (pagamento sem conta mapeada)',
  L.pendente({ data: '2026-07-06', valor: 90.88 }), true);
eq('completo nao e pendente', L.pendente(completo), false);

// ── Filtro e totais ──────────────────────────────────────────

const lista = [
  { id: 'a', mes: '2026-07', data: '2026-07-06', valor: 90.88, tipo: 'saida',
    bancoId: 'bradesco', categoriaId: 'agua', historico: 'Valor ref a Compesa', fornecedor: 'Compesa',
    contaDebito: '4.2.1.1.0036', contaCredito: '1.1.1.2.0001' },
  { id: 'b', mes: '2026-07', data: '2026-07-01', valor: 174673, tipo: 'transferencia',
    bancoId: 'pagueveloz', bancoDestinoId: 'bradesco', historico: 'Transf PagueVeloz/Bradesco',
    contaDebito: '1.1.1.2.0001', contaCredito: '1.1.1.4.0006' },
  { id: 'c', mes: '2026-07', data: null, valor: null, tipo: 'saida',
    bancoId: 'bradesco', categoriaId: 'energia', historico: 'Conta de luz Neo Energia',
    contaDebito: '4.2.1.1.0034', contaCredito: '1.1.1.2.0001' },
  { id: 'd', mes: '2026-08', data: '2026-08-02', valor: 50, tipo: 'entrada',
    bancoId: 'itau', categoriaId: 'receb_clientes', historico: 'Recebimento',
    contaDebito: '1.1.1.2.0002', contaCredito: '1.1.2.1.0001' }
];

eq('filtro por mes', L.filtrarLancamentos(lista, { mes: '2026-07' }).length, 3);
eq('filtro por banco pega origem E destino da transferencia',
  L.filtrarLancamentos(lista, { mes: '2026-07', bancoId: 'bradesco' }).map(l => l.id), ['a', 'b', 'c']);
eq('filtro por tipo', L.filtrarLancamentos(lista, { tipo: 'entrada' }).map(l => l.id), ['d']);
eq('busca sem acento no historico ("compesa")',
  L.filtrarLancamentos(lista, { termo: 'compesa' }).map(l => l.id), ['a']);
// Busca com etiquetas: casa com QUALQUER termo; termo inexistente nao zera o resto.
eq('varios termos = uniao',
  L.filtrarLancamentos(lista, { termos: ['compesa', 'nao-existe-zzz'] }).map(l => l.id), ['a']);
eq('lista de termos vazia = sem filtro de texto',
  L.filtrarLancamentos(lista, { termos: [] }).length, L.filtrarLancamentos(lista, {}).length);
{
  const t = L.totaisDoFiltro(L.filtrarLancamentos(lista, { mes: '2026-07' }));
  eq('totais: transferencia NAO soma em saida nem entrada',
    [t.saidas, t.entradas, t.transferencias], [90.88, 0, 174673]);
  eq('totais: pendencias contadas', t.pendencias, 1);
}

// ── Em qual arquivo a transferencia sai ──────────────────────

const bancos = {
  bradesco: { tipo: 'movimento' }, itau: { tipo: 'movimento' },
  pagueveloz: { tipo: 'vinculada' }, picpay: { tipo: 'vinculada' }
};
eq('lancamento comum sai no proprio banco',
  L.bancoDoArquivo({ tipo: 'saida', bancoId: 'bradesco' }, bancos), 'bradesco');
eq('vinculada -> movimento sai no arquivo do MOVIMENTO (a amostra real)',
  L.bancoDoArquivo({ tipo: 'transferencia', bancoId: 'pagueveloz', bancoDestinoId: 'bradesco' }, bancos), 'bradesco');
eq('movimento -> vinculada tambem fica no movimento',
  L.bancoDoArquivo({ tipo: 'transferencia', bancoId: 'bradesco', bancoDestinoId: 'picpay' }, bancos), 'bradesco');
eq('movimento -> movimento: empate fica na ORIGEM',
  L.bancoDoArquivo({ tipo: 'transferencia', bancoId: 'itau', bancoDestinoId: 'bradesco' }, bancos), 'itau');
eq('agrupar poe cada lancamento no arquivo certo',
  Object.keys(L.agruparPorArquivo([
    { tipo: 'saida', bancoId: 'itau' },
    { tipo: 'transferencia', bancoId: 'pagueveloz', bancoDestinoId: 'bradesco' }
  ], bancos)).sort(), ['bradesco', 'itau']);

// ── Nome do arquivo ──────────────────────────────────────────

eq('nome do arquivo sem o C/C e com o mes por extenso',
  L.nomeArquivo({ nome: 'Bradesco C/C' }, '2026-08'), 'BANCO BRADESCO AGOSTO 2026.xlsx');
eq('nome com acento preservado',
  L.nomeArquivo({ nome: 'Caixa Econômica Ag. 4253' }, '2026-03'), 'BANCO CAIXA ECONÔMICA AG. 4253 MARÇO 2026.xlsx');

// ── Layout de 19 colunas ─────────────────────────────────────

{
  const r = L.linhasExportacao([
    { data: '2026-07-06', valor: 90.88, historico: 'Valor ref a Compesa',
      contaDebito: '4.2.1.1.0036', contaCredito: '1.1.1.2.0001' },
    { data: '2026-07-02', valor: 6032.47, historico: 'Operação capital de giro 18/36',
      contaDebito: '1.1.2.4.0001', contaCredito: '1.1.1.2.0001' }
  ], { lancamento: 8902, linha: 1130342 });

  eq('duas linhas por lancamento', r.linhas.length, 4);
  eq('ordenado pela DATA, nao pela ordem de digitacao (02/07 vem antes)',
    r.linhas[0][1], '02/07/2026');
  eq('numero do lancamento com 8 digitos e zeros a esquerda', r.linhas[0][0], '00008902');
  eq('as duas pernas com o MESMO numero', r.linhas[1][0], '00008902');
  eq('perna a DEBITO primeiro', [r.linhas[0][6], r.linhas[1][6]], ['D', 'C']);
  eq('conta da perna certa (D na coluna 6)', r.linhas[2][5], '4.2.1.1.0036');
  eq('valor nas colunas 3 e 8', [r.linhas[2][2], r.linhas[2][7]], [90.88, 90.88]);
  eq('historico em MAIUSCULAS', r.linhas[2][11], 'VALOR REF A COMPESA');
  eq('constantes: col 4 = 1, col 9 = CNPJ|inscricao, col 13 = N, col 14 = D',
    [r.linhas[0][3], r.linhas[0][8], r.linhas[0][12], r.linhas[0][13]],
    [1, '04226489000175|027797147', 'N', 'D']);
  eq('col 19 e sequencial continuo de LINHA',
    r.linhas.map(l => l[18]), [1130342, 1130343, 1130344, 1130345]);
  eq('sao 19 colunas', r.linhas[0].length, 19);
  eq('devolve os contadores prontos para a proxima exportacao',
    [r.proximoLancamento, r.proximaLinha], [8904, 1130346]);

  // Pendente na exportacao e ERRO — a tela barra antes; se passar, o
  // nucleo estoura em vez de queimar numeracao com linha lixo.
  let estourou = false;
  try{ L.linhasExportacao([{ historico: 'sem data' }], { lancamento: 1, linha: 1 }); }
  catch(e){ estourou = true; }
  eq('lancamento pendente na exportacao estoura, nunca exporta lixo', estourou, true);
}

// ── Pagamento do Controle de Notas vira lancamento ───────────

const mapa = { fornecedor: 'forn_mercadoria', juros: 'juros',
  internas: { folha: 'salarios' } };
const bancosPag = { bradesco: { conta: '1.1.1.2.0001', tipo: 'movimento' } };
const categoriasPag = {
  forn_mercadoria: { conta: '2.1.1.1.0001' },
  juros: { conta: '4.2.4.1.0002' },
  salarios: { conta: '2.1.4.1.0001' }
};

{
  // Duplicata de 1.000 paga com 1.030: principal + juros de 30.
  const docs = L.lancamentosDePagamento({
    tipo: 'fornecedor', id: 'ABC1', data: '2026-09-02', valor: 1000,
    valorPago: 1030, bancoId: 'bradesco',
    historico: 'PAGTO CERBRAS NF 375912', fornecedor: 'CERBRAS', numeroDoc: '375912'
  }, mapa, bancosPag, categoriasPag);
  eq('paga com juros: DOIS lancamentos', docs.length, 2);
  eq('ids DETERMINISTICOS (pagar de novo nao duplica; desfazer sabe o que apagar)',
    docs.map(d => d.id), ['dup_ABC1', 'jurosdup_ABC1']);
  eq('principal: valor da DIVIDA e partida D fornecedor / C banco',
    [docs[0].doc.valor, docs[0].doc.contaDebito, docs[0].doc.contaCredito],
    [1000, '2.1.1.1.0001', '1.1.1.2.0001']);
  eq('juros: a DIFERENCA, na conta de juros',
    [docs[1].doc.valor, docs[1].doc.contaDebito, docs[1].doc.historico],
    [30, '4.2.4.1.0002', 'JUROS PAGTO CERBRAS NF 375912']);
  eq('mes derivado da data do pagamento', docs[0].doc.mes, '2026-09');
  eq('origem gravada para rastreio', docs[0].doc.origemId, 'dup_ABC1');
}
{
  // Interno mapeado (folha -> salarios), pago sem juros: um doc so'.
  const docs = L.lancamentosDePagamento({
    tipo: 'interno', id: 'X9', data: '2026-09-05', valor: 5000,
    valorPago: 5000, bancoId: 'bradesco',
    historico: 'PAGTO FOLHA', categoriaInterna: 'folha'
  }, mapa, bancosPag, categoriasPag);
  eq('interno sem juros: um lancamento (int_)', docs.map(d => d.id), ['int_X9']);
  eq('categoria interna mapeada -> conta de salarios',
    docs[0].doc.contaDebito, '2.1.4.1.0001');
}
{
  // Sem mapa/banco o PAGAMENTO nao trava: o doc nasce sem partida e
  // fica pendente na tela Lancamentos.
  const docs = L.lancamentosDePagamento({
    tipo: 'interno', id: 'Y1', data: '2026-09-05', valor: 100,
    valorPago: 100, bancoId: null,
    historico: 'PAGTO SEGURANCA', categoriaInterna: 'seguranca'
  }, mapa, bancosPag, categoriasPag);
  eq('sem mapa: doc criado SEM partida', [docs[0].doc.contaDebito, docs[0].doc.contaCredito], [null, null]);
  eq('  ...e por isso pendente (a exportacao barra)', L.pendente(docs[0].doc), true);
}
{
  // Sujeira de float no valor pago nao inventa juros de meio centavo.
  const docs = L.lancamentosDePagamento({
    tipo: 'fornecedor', id: 'Z', data: '2026-09-02', valor: 1000,
    valorPago: 1000.004, bancoId: 'bradesco', historico: 'PAGTO X'
  }, mapa, bancosPag, categoriasPag);
  eq('diferenca que arredonda para zero nao vira juros', docs.length, 1);
}
{
  // Pago MENOS que o devido (desconto negociado): o que conta para o
  // extrato e' o que SAIU do banco — o principal e' o valor pago.
  const docs = L.lancamentosDePagamento({
    tipo: 'fornecedor', id: 'D1', data: '2026-09-02', valor: 1000,
    valorPago: 950, bancoId: 'bradesco', historico: 'PAGTO COM DESCONTO'
  }, mapa, bancosPag, categoriasPag);
  eq('desconto: um lancamento so, com o valor que saiu do banco',
    [docs.length, docs[0].doc.valor], [1, 950]);
}
{
  // Interno VARIAVEL (folha com horas extras): pago acima do previsto
  // NAO e' juro — o valor pago sai INTEIRO pela propria categoria
  // (pedido de 04/09/2026). Juros so existem em pagamento de
  // fornecedor.
  const docs = L.lancamentosDePagamento({
    tipo: 'interno', id: 'HX', data: '2026-09-05', valor: 10000,
    valorPago: 12000, bancoId: 'bradesco',
    historico: 'PAGTO FOLHA', categoriaInterna: 'folha'
  }, mapa, bancosPag, categoriasPag);
  eq('interno pago a mais: UM lancamento, valor pago inteiro na categoria',
    [docs.length, docs[0].doc.valor], [1, 12000]);
  const menos = L.lancamentosDePagamento({
    tipo: 'interno', id: 'HX2', data: '2026-09-05', valor: 10000,
    valorPago: 9000, bancoId: 'bradesco',
    historico: 'PAGTO FOLHA', categoriaInterna: 'folha'
  }, mapa, bancosPag, categoriasPag);
  eq('interno pago a menos: idem, vale o que saiu do banco',
    [menos.length, menos[0].doc.valor], [1, 9000]);
}
{
  // Auditoria de 30/12/2026: o principal sai em CENTAVOS (so' o juros era arredondado).
  const pg = (o) => L.lancamentosDePagamento(Object.assign({ data: '2026-09-05', bancoId: 'bradesco', historico: 'PAGTO' }, o), mapa, bancosPag, categoriasPag);
  eq('principal com 3 casas vira 2: interno 130,555 -> 130,56; fornecedor pago 99,999 de 100 -> 100; divida 1000,004 -> 1000',
    [pg({ tipo: 'interno', id: 'A', valor: 100, valorPago: 130.555, categoriaInterna: 'folha' })[0].doc.valor,
     pg({ tipo: 'fornecedor', id: 'B', valor: 100, valorPago: 99.999 }).map(d => d.doc.valor),
     pg({ tipo: 'fornecedor', id: 'C', valor: 1000.004, valorPago: 1000.004 })[0].doc.valor],
    [130.56, [100], 1000]);
  eq('valor ausente continua ausente (nao vira zero)', pg({ tipo: 'interno', id: 'D', categoriaInterna: 'folha' })[0].doc.valor, undefined);
}

// As categorias internas espelhadas aqui TEM que existir no
// controle-notas.html — se uma categoria mudar la', este teste grita.
{
  const fs = require('fs');
  const path = require('path');
  const htmlControle = fs.readFileSync(path.resolve(__dirname, '..', 'controle-notas.html'), 'utf8');
  const sumidas = L.CATEGORIAS_CONTROLE
    .map(c => c.valor)
    .filter(v => htmlControle.indexOf("valor: '" + v + "'") === -1);
  eq('todas as categorias do espelho existem no controle-notas.html',
    sumidas.join(',') || 'nenhuma sumida', 'nenhuma sumida');
}

// ── Seeds com acentuacao corrigida ───────────────────────────

eq('Itaú com acento no seed de bancos', L.SEED_BANCOS.itau.nome, 'Itaú C/C');
eq('Caixa Econômica com acento', L.SEED_BANCOS.caixa_economica.nome, 'Caixa Econômica Ag. 4253');
eq('Combustível com acento no seed de categorias', L.SEED_CATEGORIAS.combustivel.nome, 'Combustível');
eq('Água, Salários e 13º corrigidos',
  [L.SEED_CATEGORIAS.agua.nome, L.SEED_CATEGORIAS.salarios.nome, L.SEED_CATEGORIAS.decimo.nome],
  ['Água', 'Salários', '13º salário a pagar']);
{
  const quebrado = Object.keys(L.SEED_CATEGORIAS).filter(k =>
    /Ã|Â/.test(L.SEED_CATEGORIAS[k].nome + L.SEED_CATEGORIAS[k].obs + L.SEED_CATEGORIAS[k].grupo));
  eq('nenhum seed sobrou com encoding quebrado', quebrado.join(','), '');
  eq('40 categorias no seed', Object.keys(L.SEED_CATEGORIAS).length, 40);
  eq('12 bancos no seed', Object.keys(L.SEED_BANCOS).length, 12);
}
// O seed so' entra com a colecao vazia NO SERVIDOR. Vazio vindo do cache
// (navegador novo, sem rede no boot) nao autoriza: o seed ficava na fila
// offline e regravava os cadastros reais quando a rede voltava
// (auditoria de 11/11/2026).
{
  const fs = require('fs');
  const path = require('path');
  const htmlControle = fs.readFileSync(path.resolve(__dirname, '..', 'controle-notas.html'), 'utf8');
  eq('o seed de bancos e de categorias exige resposta do servidor (nao do cache)',
    [/if\(bSnap\.empty && !bSnap\.metadata\.fromCache\)\{/.test(htmlControle),
     /if\(cSnap\.empty && !cSnap\.metadata\.fromCache\)\{/.test(htmlControle),
     /if\((b|c)Snap\.empty\)\{/.test(htmlControle)], [true, true, false]);
}

// ── Registro da exportacao: baixar de novo com a MESMA numeracao ──
// A numeracao avanca antes do download; sem registro, arquivo que nao
// desceu so' se recuperava voltando os contadores a mao (auditoria de
// 11/11/2026).
{
  const bancosExp = { bradesco: { nome: 'Bradesco C/C', tipo: 'movimento' }, itau: { nome: 'Itaú C/C', tipo: 'movimento' } };
  const doMes = [
    { id: 'a', mes: '2026-08', data: '2026-08-10', valor: 100, historico: 'Itaú dez', bancoId: 'itau', tipo: 'saida',
      contaDebito: '4.2.1.1.0036', contaCredito: '1.1.1.2.0002' },
    { id: 'b', mes: '2026-08', data: '2026-08-05', valor: 50.5, historico: 'Bradesco cinco', bancoId: 'bradesco', tipo: 'saida',
      contaDebito: '4.2.1.1.0024', contaCredito: '1.1.1.2.0001' },
    { id: 'c', mes: '2026-08', data: '2026-08-02', valor: 30, historico: 'Bradesco dois', bancoId: 'bradesco', tipo: 'saida',
      contaDebito: '4.2.1.1.0024', contaCredito: '1.1.1.2.0001' }
  ];
  const exp = L.montarExportacao(L.agruparPorArquivo(doMes, bancosExp), bancosExp, '2026-08', { lancamento: 500, linha: 9000 });

  eq('um arquivo por banco, em ordem alfabetica do nome',
    exp.arquivos.map(a => a.nome), ['BANCO BRADESCO AGOSTO 2026.xlsx', 'BANCO ITAÚ AGOSTO 2026.xlsx']);
  eq('a numeracao continua de um arquivo para o outro',
    [exp.arquivos[0].linhas[0][0], exp.arquivos[1].linhas[0][0], exp.arquivos[1].linhas[1][18]],
    ['00000500', '00000502', 9005]);
  eq('devolve os proximos contadores', [exp.proximoLancamento, exp.proximaLinha, exp.totalLinhas], [503, 9006, 6]);
  eq('o registro guarda o intervalo usado (lancamento de/ate, linha de/ate)',
    [exp.registro.lancDe, exp.registro.lancAte, exp.registro.linhaDe, exp.registro.linhaAte, exp.registro.qtd],
    [500, 502, 9000, 9005, 3]);
  eq('...e os ids NA ORDEM em que sairam (por data dentro do arquivo)',
    exp.registro.arquivos.map(a => a.itens.map(i => i[0]).join('')), ['cb', 'a']);
  eq('resumo para mesesExportados: pequeno, sem a copia dos lancamentos',
    L.resumoDoRegistro(exp.registro, '2026-09-03'),
    { em: '2026-09-03', linhas: 6, qtd: 3, lancDe: 500, lancAte: 502, linhaDe: 9000, linhaAte: 9005 });

  // Ida e volta pelo documento do Firestore (a copia vai como texto).
  const doc = L.docDoRegistro(exp.registro, '2026-09-03');
  eq('o documento leva o intervalo e a copia em texto',
    [doc.mes, doc.em, doc.lancDe, typeof doc.registroJson], ['2026-08', '2026-09-03', 500, 'string']);
  const volta = L.registroDoDoc(doc);
  eq('baixar de novo: os MESMOS arquivos, linha por linha, com a mesma numeracao',
    L.arquivosDoRegistro(volta), exp.arquivos);
  eq('documento sem a copia (exportacao antiga) ou corrompido: null, nunca arquivo inventado',
    [L.registroDoDoc(null), L.registroDoDoc({ em: '2026-09-03', linhas: 6 }), L.registroDoDoc({ registroJson: '{quebrado' }),
     L.registroDoDoc({ registroJson: '{"arquivos":[]}' })], [null, null, null, null]);

  // Mes grande demais para um documento: nao trava a exportacao.
  const muitos = [];
  for(let i = 0; i < 6000; i++){
    muitos.push({ id: 'dup_' + String(i).padStart(48, '0'), mes: '2026-08', data: '2026-08-10', valor: 1, bancoId: 'itau',
      tipo: 'saida', historico: 'PAGTO FORNECEDOR COM NOME COMPRIDO LTDA NF ' + i, contaDebito: '2.1.1.1.0001', contaCredito: '1.1.1.2.0002' });
  }
  const grande = L.montarExportacao(L.agruparPorArquivo(muitos, bancosExp), bancosExp, '2026-08', { lancamento: 1, linha: 1 });
  const docGrande = L.docDoRegistro(grande.registro, '2026-09-03');
  eq('registro grande demais: sai so com o intervalo (sem a copia), e a exportacao segue',
    [docGrande.registroJson, docGrande.lancAte, L.registroDoDoc(docGrande)], [null, 6000, null]);

  // O que mudou no mes depois de exportar.
  const hoje = [
    doMes[0],                                         // igual
    Object.assign({}, doMes[1], { valor: 60 }),      // alterado
    { id: 'novo', data: '2026-08-20', valor: 10, historico: 'pagamento marcado depois', contaDebito: 'x', contaCredito: 'y' }
  ];                                                  // 'c' foi excluido
  eq('diferencas desde a exportacao: novos, alterados e excluidos',
    L.diferencasDaExportacao(volta, hoje), { novos: 1, removidos: 1, alterados: 1 });
  eq('nada mudou: tudo zero (caixa do historico nao conta — sai em maiusculas)',
    L.diferencasDaExportacao(volta, doMes.map(l => Object.assign({}, l, { historico: l.historico.toUpperCase() }))),
    { novos: 0, removidos: 0, alterados: 0 });
}

// ── A tela (controle-notas.html): correcoes da auditoria de 11/11/2026 ──
// Guardas textuais e, onde a funcao e' pequena, a propria funcao
// extraida do HTML e executada.
const assincronos = [];
{
  const fs = require('fs');
  const path = require('path');
  const html = fs.readFileSync(path.resolve(__dirname, '..', 'controle-notas.html'), 'utf8');
  const extrair = (nome) => {
    const i = html.indexOf('function ' + nome + '(');
    if(i === -1) throw new Error('nao achei ' + nome + ' em controle-notas.html');
    let d = 0, j = html.indexOf('{', i);
    for(; j < html.length; j++){
      if(html[j] === '{') d++;
      else if(html[j] === '}'){ d--; if(d === 0) break; }
    }
    return html.slice(i, j + 1);
  };
  const trecho = (de, ate) => html.slice(html.indexOf(de), html.indexOf(ate, html.indexOf(de)));

  // Exportacao: registro + baixar de novo.
  const exportar = trecho("$('lcExportarBtn').addEventListener", '// ─── Baixar de novo ───');
  eq('exportar: numeracao e registro saem do nucleo, na MESMA transacao (contadores + config/exportacao_<mes>)',
    [/db\.runTransaction\(async \(tx\) => \{/.test(exportar), /N\.montarExportacao\(grupos, bancos, mes,/.test(exportar),
     /db\.collection\('config'\)\.doc\('exportacao_' \+ mes\)/.test(exportar), /tx\.set\(refRegistro, docRegistro\);/.test(exportar)],
    [true, true, true, true]);
  eq('exportar: "mes ja exportado" e\' rechecado DENTRO da transacao',
    /chaveExportacaoLc\(meses\[mes\] \|\| null\) !== chaveExportacaoLc\(leuExportados \? jaExportado : null\)/.test(exportar), true);
  eq('exportar: toda falha depois da transacao diz que os contadores JA avancaram e aponta o "Baixar de novo"',
    [(exportar.match(/Os contadores JÁ avançaram/g) || []).length, /use "Baixar de novo" para gerar os mesmos arquivos/.test(exportar),
     /ajuste-os em Cadastros de volta ao valor anterior/.test(html)], [2, true, false]);
  const baixar = trecho("$('lcBaixarDeNovoBtn').addEventListener", '// ─── Cadastros ───');
  eq('baixar de novo: existe o botao, sai da copia registrada e NAO toca nos contadores',
    [/id="lcBaixarDeNovoBtn"/.test(html), /N\.registroDoDoc\(dados\)/.test(baixar), /N\.arquivosDoRegistro\(registro\)/.test(baixar),
     /runTransaction|proxLancamento|\.set\(/.test(baixar)], [true, true, true, false]);

  // Mes ja' exportado: criar, editar, excluir e pagar.
  eq('mes exportado: gravar (destino e origem) e excluir pedem confirmacao; pagamento so\' avisa',
    [/confirmarMesExportadoLc\(\[doc\.mes, originalLc && originalLc\.mes\], 'Gravar'\)/.test(extrair('salvarLancamento')),
     /const exportadoLc = mesExportadoLc\(l\.mes\);/.test(html),
     /avisoDeMesExportado\(itens, paresAvulsos\)/.test(extrair('gravarPagamentos')),
     // O aviso fica ATE' SER FECHADO (era um toast de 5 s, que sumia junto com o "Pago").
     /if\(avisoExportado\) avisarMesExportado\(avisoExportado\);/.test(extrair('gravarPagamentos')) &&
       /App\.toast\(texto, 'info', 0\)/.test(extrair('avisarMesExportado'))], [true, true, true, true]);
  {
    // A propria funcao do aviso, com um mes exportado em memoria.
    const aviso = new Function('duplicatas', 'pgtoInternoPorId', 'mesExportadoLc', 'rotuloMesLc',
      extrair('avisoDeMesExportado') + '\nreturn avisoDeMesExportado;')(
      [{ id: 'd1', dataPagamento: '2026-08-20' }], () => null,
      (m) => (m === '2026-08' ? { em: '2026-09-03' } : null),
      (m) => m.substring(5, 7) + '/' + m.substring(0, 4));
    eq('aviso: pagamento com lançamento em mes exportado',
      /^Atenção: 08\/2026 já foi exportado/.test(aviso([{ colecao: 'duplicatas', id: 'x', pares: [{ id: 'dup_x', doc: { mes: '2026-08' } }] }], null) || ''), true);
    eq('aviso: DESFAZER um pagamento de mes exportado tambem avisa (pela data que esta\' em memoria)',
      /08\/2026/.test(aviso([{ colecao: 'duplicatas', id: 'd1', dados: { pago: false }, apagar: ['dup_d1'] }], null) || ''), true);
    eq('aviso: mes nao exportado nao gera aviso nenhum',
      aviso([{ colecao: 'duplicatas', id: 'x', pares: [{ id: 'dup_x', doc: { mes: '2026-09' } }] }], [{ id: 'j', doc: { mes: '2026-10' } }]), null);
  }

  // Contadores em Cadastros.
  eq('contadores: relidos ao entrar em Cadastros e gravados em transacao que recusa valor velho',
    [/Cadastros: function\(\)\{ carregarContadoresLc\(\); renderCadastrosLc\(\); \}/.test(html),
     /if\(plAgora !== lidos\.pl \|\| pnAgora !== lidos\.pn\)\{/.test(html),
     /\.doc\('contadoresExportacao'\)\s*\.set\(/.test(html)], [true, true, false]);

  // Lista e formulario.
  eq('filtro de banco dos Lançamentos sobrevive ao snapshot de cadastro',
    /const bf = \$\('lcBancoFiltro'\)\.value;\s*encherSelectBancos\(\$\('lcBancoFiltro'\), true\);\s*if\(bf\) \$\('lcBancoFiltro'\)\.value = bf;/.test(extrair('montarSelectsLc')), true);
  eq('lançamento manual grava o valor arredondado a centavos', /App\.centavos\(digitado\)/.test(extrair('salvarLancamento')), true);

  // Pagamentos/DDA: bancos e categorias ao vivo.
  eq('pagamentos usam os cadastros AO VIVO (contabilDoPagamento), nao o cache da sessao',
    [/if\(!carregouBancosLc \|\| !carregouCategoriasLc\) return carregarContabil\(\);/.test(extrair('contabilDoPagamento')),
     (html.match(/contabilDoPagamento\(\)\.then\(/g) || []).length, /[^ ]carregarContabil\(\)\.then\(/.test(html)], [true, 4, false]);

  // DDA.
  eq('DDA: o botao da linha leva a POSICAO da linha, nao o id da duplicata',
    [/data-baixar-dda="' \+ rel\.linhas\.indexOf\(l\) \+ '"/.test(html),
     /\(ddaRelatorio \|\| \[\]\)\[Number\(btn\.dataset\.baixarDda\)\]/.test(html),
     /l\.casamento\.duplicata\.id === id/.test(html)], [true, true, false]);
  {
    const dataDaBaixa = new Function(extrair('dataDaBaixaDda') + '\nreturn dataDaBaixaDda;')();
    const linha = (venc, extrato) => ({ registro: { vencimento: venc }, extrato: extrato || null });
    eq('DDA: data em branco usa o vencimento, mas NUNCA depois de hoje (boleto pago adiantado)',
      [dataDaBaixa(linha('2026-11-05'), null, '2026-11-11'), dataDaBaixa(linha('2026-11-25'), null, '2026-11-11'),
       dataDaBaixa(linha('2026-11-11'), null, '2026-11-11')], ['2026-11-05', '2026-11-11', '2026-11-11']);
    eq('DDA: data do extrato e data escolhida continuam mandando',
      [dataDaBaixa(linha('2026-11-25', { data: '2026-11-09' }), null, '2026-11-11'),
       dataDaBaixa(linha('2026-11-25', { data: '2026-11-09' }), '2026-11-10', '2026-11-11')], ['2026-11-09', '2026-11-10']);
    eq('DDA: a baixa usa essa funcao', /var dataPgto = dataDaBaixaDda\(l, r\.data, hojeBaixa\);/.test(extrair('baixarPelaDda')), true);
  }
  eq('DDA: extrato pode ser removido, sai ao trocar de DDA e as linhas ilegiveis dele sao listadas',
    [/id="btnRemoverExtrato"/.test(html), /if\(ddaLido && extratoLido\)\{\s*removerExtrato\(\);/.test(html),
     /extratoLido\.ilegiveis\.map\(function\(il\)\{/.test(extrair('renderDda'))], [true, true, true]);

  // Simulador.
  eq('Simulador: a guarda de foco so\' vale para CAMPO (botao "✕"/"usar" redesenha o formulario)',
    [/ativoSim\.tagName === 'INPUT'/.test(extrair('renderSimulador')),
     /if\(!\$\('linhasSim'\)\.contains\(document\.activeElement\)\) renderLinhasSim\(\);/.test(html)], [true, false]);

  // Vendas x Compras: primeiro o Firestore, depois a planilha.
  {
    const montar = (lerVendas, fetchFalso) => new Function('fetch', 'router', '$', 'App', 'URL_GVIZ_VENDAS', 'linhasVendasDaResposta', 'parseGvizTexto', 'db',
      'var vendasLinhas = null, vendasErro = null, buscandoVendas = false, vendasOrigem = null;\n' +
      'function renderVendas(){}\n' + extrair('carregarVendas') +
      '\nreturn { carregar: carregarVendas, ver: function(){ return [vendasLinhas && vendasLinhas.length, vendasOrigem && vendasOrigem.fonte, vendasErro]; } };'
    )(fetchFalso, { atual: () => 'Vendas' }, () => ({}), { erroDe: (e) => e.message, lerVendas: lerVendas }, 'url',
      () => [{ ano: 2026, mes: 1 }, { ano: 2026, mes: 2 }], () => ({}), {});
    let buscas = 0;
    const doBanco = montar(() => Promise.resolve({ linhas: [{ ano: 2026, mes: 1 }], descartadas: 0, atualizadoEm: 1 }),
      () => { buscas++; return Promise.reject(new Error('nao devia buscar')); });
    doBanco.carregar(false);
    const daPlanilha = montar(() => Promise.resolve(null), () => Promise.resolve({ ok: true, text: () => Promise.resolve('x') }));
    daPlanilha.carregar(false);
    assincronos.push(new Promise(r => setTimeout(r, 30)).then(() => {
      eq('vendas: com a colecao no Firestore, vem do banco e a planilha nem e\' buscada',
        [doBanco.ver(), buscas], [[1, 'banco', null], 0]);
      eq('vendas: sem vendas no Firestore (null), cai na planilha como antes',
        daPlanilha.ver(), [2, 'planilha', null]);
    }));
  }
}

Promise.all(assincronos).then(() => {
  console.log(problemas ? '  >>> ' + problemas + ' PROBLEMA(S)' : '  >>> tudo certo');
  process.exitCode = problemas ? 1 : 0;
});
