/* ============================================================
   app-shared.js — nucleo comum aos aplicativos (Calculadora de
   Custo, Controle de Notas, Assistencias e Dashboard).

   Antes cada HTML tinha sua propria copia de escapeHtml, debounce,
   formatacao de moeda/data e da config do Firebase. Corrigir um bug
   em um arquivo e esquecer o outro era so' questao de tempo.

   Carregue com <script src="app-shared.js"></script> ANTES do script
   da pagina. Nao usa modulos ES, entao funciona tambem em file://.

   O rodape tambem exporta para require(), sem prejuizo do navegador:
   e' assim que os testes e o calculo-nucleo.js usam o arredondamento
   de centavos de verdade, em vez de uma copia escrita a parte.
   ============================================================ */
(function (global) {
  'use strict';

  /* ============================================================
     1. Configuracao
     ============================================================ */

  // A apiKey de um app web do Firebase e' publica por design — ela
  // identifica o projeto, nao autoriza nada. Quem autoriza sao as
  // regras do Firestore (veja firestore.rules) + o login abaixo.
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyCYZmYORbmVpgN0rNDsdCwN0Xm2Ce1SRyU',
    authDomain: 'bd-calculadora-d2ce0.firebaseapp.com',
    projectId: 'bd-calculadora-d2ce0',
    storageBucket: 'bd-calculadora-d2ce0.firebasestorage.app',
    messagingSenderId: '543548220495',
    appId: '1:543548220495:web:b3559aff504028b3ad363a'
  };

  var DEBOUNCE_BUSCA = 250;

  /* ============================================================
     2. Helpers de DOM e texto
     ============================================================ */

  function $(id) { return document.getElementById(id); }

  var MAPA_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return MAPA_ESCAPE[c]; });
  }

  // Toda URL que vai parar num href precisa passar por aqui.
  // O escapeHtml impede quebrar o atributo, mas nao impede
  // "javascript:..." — e boa parte das URLs desta aplicacao vem de
  // texto que o Gemini leu de paginas da web, ou seja, de fora.
  //
  // So' endereco ABSOLUTO http(s). Endereco sem esquema nao e' resolvido
  // contra a pagina (auditoria de 30/12/2026): "www.loja.com.br/x" virava
  // um link para dentro do proprio app (".../www.loja.com.br/x"), que
  // abria uma pagina de erro. O que tem cara de dominio ganha https://;
  // caminho relativo, "//host" e qualquer outro esquema devolvem ''.
  var TLD_COMUM = /\.(br|com|net|org|gov|edu|io|app|dev|co|me|info|biz|shop|store|online|site|blog|art|tech|ltda)$/i;
  function safeUrl(u) {
    if (!u) return '';
    var s = String(u).trim();
    if (!/^https?:\/\//i.test(s)) {
      var m = s.match(/^((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(:\d+)?([\/?#].*)?$/i);
      // dominio.tld/..., www.dominio.tld ou dominio de terminacao conhecida
      // ("arquivo.pdf" solto nao e' site).
      if (!m || !(m[3] || /^www\./i.test(m[1]) || TLD_COMUM.test(m[1]))) return '';
      s = 'https://' + s;
    }
    try {
      var p = new URL(s);
      return ((p.protocol === 'http:' || p.protocol === 'https:') && p.hostname) ? p.href : '';
    } catch (e) {
      return '';
    }
  }

  // Minusculas + sem acento, para busca tolerante.
  function normalizarTexto(str) {
    return String(str == null ? '' : str)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''); // remove os acentos separados pelo NFD
  }

  function norm(s) { return String(s == null ? '' : s).toLowerCase(); }

  /* ============================================================
     3. Numeros, moeda e datas
     ============================================================ */

  function toNum(v) {
    var n = parseFloat(v);
    return isNaN(n) ? 0 : n;
  }

  // Dinheiro em float acumula erro de fracao de centavo. Arredondar
  // nos pontos em que o valor vira "resultado" mantem os totais
  // batendo com a soma das partes exibidas.
  //
  // Arredonda meio centavo SEMPRE para longe do zero (2,345 -> 2,35 e
  // -2,345 -> -2,35). O Math.round puro empurra o meio para cima nos
  // dois sinais, o que trataria prejuizo e lucro com criterios
  // diferentes — e aqui ha' valores negativos de verdade (lucro
  // negativo, diferenca de preco para menos).
  //
  // A folga entra DEPOIS de multiplicar por 100: somada antes, o EPSILON
  // so' tinha efeito abaixo de ~2 (8,325 virava 8,32; 1,005 virava 1,01).
  var FOLGA_CENTAVOS = 1e-7;
  function centavos(v) {
    if (v == null || !isFinite(v)) return v;
    var sinal = v < 0 ? -1 : 1;
    return sinal * Math.round(Math.abs(v) * 100 + FOLGA_CENTAVOS) / 100;
  }

  // Reais -> centavos INTEIROS, com o mesmo criterio do centavos():
  // 1.005 vira 101, nao 100. Vazio/invalido vira 0 (e' o que toda
  // soma em centavos quer). Um so' para os nucleos — quatro copias de
  // Math.round(v * 100) arredondavam o mesmo valor de jeitos diferentes.
  function emCentavos(v) {
    var n = Number(v);
    if (!isFinite(n)) return 0;
    var sinal = n < 0 ? -1 : 1;
    return sinal * Math.round(Math.abs(n) * 100 + FOLGA_CENTAVOS);
  }

  function brl(v) {
    if (typeof v !== 'number' || !isFinite(v)) return '--';
    return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function pct(v, casas) {
    if (v == null || !isFinite(v)) return '--';
    var c = casas == null ? 2 : casas;
    return (v * 100).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }) + '%';
  }

  function num(v, casas) {
    if (v == null || !isFinite(v)) return '0';
    var o = {};
    if (casas != null) { o.minimumFractionDigits = casas; o.maximumFractionDigits = casas; }
    return Number(v).toLocaleString('pt-BR', o);
  }

  // Aceita "1.234,56", "1234.56", "R$ 99,90", "0,325" e devolve numero
  // ou null. Uma UNICA virgula seguida so' de digitos e' o decimal, com
  // quantas casas vierem (planilha de fornecedor traz "0,325" e
  // "1,500"); virgula em qualquer outra posicao e' milhar e sai.
  //
  // O texto INTEIRO tem de ser o numero (auditoria de 30/12/2026). Antes
  // a conversao parava no primeiro caractere estranho e o que ja' tinha
  // sido lido valia: "89,90 m²" virava 8990 (a virgula, sem "so' digitos
  // depois", era tratada como milhar), "1.234,56 CR" virava 1,23456,
  // "5-3" virava 5 e "1.2.3" virava 1,2 — errado em silencio. Agora:
  //   - depois do numero so' pode vir uma UNIDADE (letras, %, /, ², ³,
  //     ponto final; "m2"/"m3" com o digito colado na letra), que e'
  //     ignorada: "89,90 m²" = 89,9; "12,5%" = 12,5; "0,325kg" = 0,325;
  //   - espaco entre grupos de tres digitos e' milhar ("1 234,56");
  //   - qualquer outra sobra, ou separador fora do lugar, devolve null.
  var SUFIXO_UNIDADE = /^[.,;:]?(?:[mM][23](?![0-9])|[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF%\/\u00B2\u00B3\u00BA\u00AA$.\s])*$/;
  var ESPACO_MILHAR = /^(\d{1,3}(?:[ \u00A0\u202F]\d{3})+(?:,\d+|\.\d{1,2})?)(?![\d.,])([\s\S]*)$/;
  // O trecho numerico de `s` (digitos, ponto e virgula, sem sinal), ou
  // null quando o que vem depois dele nao e' so' uma unidade.
  function numeroSemUnidade(s) {
    var esp = s.match(ESPACO_MILHAR);
    if (esp) s = esp[1].replace(/[ \u00A0\u202F]/g, '') + esp[2];
    var m = s.match(/^([\d.,]*\d)([\s\S]*)$/);
    return (m && SUFIXO_UNIDADE.test(m[2])) ? m[1] : null;
  }
  function parseNumeroBR(v) {
    if (v === '' || v == null) return null;
    // NaN e Infinity (celula com erro de formula, divisao por zero) nao
    // sao valor: null, como qualquer outra coisa ilegivel.
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).trim();
    // Sinal fora do lugar (auditoria de 11/11/2026): relatorio de banco
    // e de ERP escreve o negativo a' direita ("1.234,56-") ou antes do
    // R$ ("-R$ 5,00"). Sem isto o primeiro virava 1,23456 e o segundo
    // null — errado em silencio.
    var negativo = false;
    if (/\d\s*-$/.test(s)) { negativo = true; s = s.replace(/\s*-$/, ''); }
    else if (/^-\s*R\$/i.test(s)) { negativo = true; s = s.replace(/^-\s*/, ''); }
    s = s.replace(/^R\$\s*/i, '').trim();
    if (s === '') return null;
    // Numero que o proprio JavaScript escreveu em notacao cientifica
    // (String(0.0000001) = "1e-7"): vale como esta'.
    if (/^[+-]?\d+(\.\d+)?e[+-]?\d+$/i.test(s)) {
      var c = Number(s);
      return isFinite(c) ? (negativo ? -c : c) : null;
    }
    var sinal = s.match(/^([+-])\s*/);
    if (sinal) { if (sinal[1] === '-') negativo = true; s = s.slice(sinal[0].length); }
    s = numeroSemUnidade(s);
    if (s == null) return null;
    var virgulas = s.split(',').length - 1;
    if (virgulas === 1 && /,\d+$/.test(s)) {
      // UMA virgula seguida so' de digitos: decimal. Antes dela, digitos
      // corridos ou milhar com ponto ("1.234,56") — nada de "12.34,56".
      if (!/^(\d*|\d{1,3}(\.\d{3})+),\d+$/.test(s)) return null;
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (virgulas >= 1) {
      // Virgula em outra posicao so' pode ser milhar ("1,234,567",
      // "1,234.56"): grupos de tres. "1,2,3" nao e' numero.
      if (!/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return null;
      s = s.replace(/,/g, '');
    } else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) {
      // Dois ou mais pontos e nenhuma virgula ("1.234.567") so' pode ser
      // milhar: nao ha' numero com dois separadores decimais. A
      // ambiguidade historica de UM ponto ("1.234" = 1,234) continua.
      s = s.replace(/\./g, '');
    }
    if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
    var n = Number(s);
    if (isNaN(n)) return null;
    return negativo ? -n : n;
  }

  function iso(d) {
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function hojeISO() { return iso(new Date()); }

  // aaaa-mm-dd -> dd/mm/aaaa
  function fmtData(v) {
    if (!v) return '--';
    var m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    // O fallback ESCAPADO fecha de uma vez todos os pontos que
    // interpolam fmtData(...) direto em innerHTML (auditoria de
    // 02/09/2026): um valor fora do padrao vinha cru e era um furo de
    // XSS em ~10 lugares. Data valida nao muda um caractere.
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : escapeHtml(String(v));
  }

  // Dinheiro digitado a brasileira. parseNumeroBR mantem, de
  // proposito, a ambiguidade historica "1.234" = 1,234 (precos
  // unitarios de planilha de fornecedor). Em campo de DINHEIRO
  // grande (objetivo de vendas, catalogo de precos, custo de
  // assistencia), "25.000" sem virgula e' vinte e cinco mil — use
  // ESTE nos campos assim.
  function parseDinheiroBR(v) {
    if (typeof v === 'string') {
      // O sinal sai ANTES de olhar o milhar, onde quer que esteja
      // ("-25.000", "-R$ 25.000", "R$ -25.000", "25.000-"): com ele
      // no caminho o texto nao casava com o padrao de milhar e caia no
      // leitor de planilha, que lia vinte e cinco mil como -25
      // (auditoria externa de 11/11/2026).
      var s = v.trim();
      var negativo = /^-/.test(s) || /^R\$\s*-/i.test(s) || /\d\s*-$/.test(s);
      var corpo = s.replace(/^-\s*/, '').replace(/^R\$\s*/i, '').replace(/^-\s*/, '').replace(/\s*-$/, '').trim();
      // O milhar e' julgado no NUMERO, sem a unidade que vier depois:
      // "25.000 reais" e' vinte e cinco mil, como "25.000".
      var numero = numeroSemUnidade(corpo);
      if (numero != null && /^\d{1,3}(\.\d{3})+$/.test(numero)) {
        var n = parseNumeroBR(numero.replace(/\./g, ''));
        return n == null ? null : (negativo ? -n : n);
      }
    }
    return parseNumeroBR(v);
  }

  // Meio-dia evita que fuso horario empurre a data para o dia anterior.
  function somarDias(isoStr, n) {
    var d = new Date(isoStr + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return iso(d);
  }

  // Soma n meses preservando o DIA, encolhendo quando o mes de destino
  // e' curto (31 -> 30 -> 28/29). Date somaria e deixaria transbordar
  // (31/01 + 1 mes = 03/03), que e' exatamente o que vencimento mensal
  // nao pode fazer.
  //
  // opcoes.diaFixo: usa este dia em vez do dia da data (quem rola
  // vencimento mes a mes precisa que o 31 volte a ser 31 depois de
  // fevereiro — sem ele, o dia encolhido viraria permanente).
  // opcoes.ultimoDia: ignora o dia e cai no ultimo do mes de destino.
  function somarMeses(isoStr, n, opcoes) {
    opcoes = opcoes || {};
    var ano = Number(isoStr.substring(0, 4));
    var mes0 = Number(isoStr.substring(5, 7)) - 1 + n;
    var alvoAno = ano + Math.floor(mes0 / 12);
    var alvoMes = ((mes0 % 12) + 12) % 12 + 1;
    var ultimo = new Date(alvoAno, alvoMes, 0).getDate();
    var dia = opcoes.ultimoDia ? ultimo
      : Math.min(opcoes.diaFixo || Number(isoStr.substring(8, 10)), ultimo);
    return alvoAno + '-' + String(alvoMes).padStart(2, '0') + '-' + String(dia).padStart(2, '0');
  }

  // Data de uma celula de planilha, como o SheetJS entrega: Date (com
  // cellDates), serial do Excel (numero), "dd/mm/aaaa" ou ISO. Qualquer
  // outra coisa: null — quem chama decide o que fazer com linha sem data.
  function dataDeCelula(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return isNaN(v) ? null : iso(v);
    if (typeof v === 'number') {
      if (v < 20000 || v > 80000) return null; // serial plausivel: 1954..2119
      return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
    }
    // Dia e mes com um digito tambem ("5/11/2026"), e data que nao existe
    // ("31/02/2026") e' null — antes saia "2026-02-31", que o resto do
    // app tratava como data (auditoria de 30/12/2026).
    var t = String(v).trim();
    var m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return dataQueExiste(Number(m[1]), Number(m[2]), Number(m[3]));
    m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return m ? dataQueExiste(Number(m[3]), Number(m[2]), Number(m[1])) : null;
  }
  // aaaa-mm-dd se o dia existe no calendario; senao null.
  function dataQueExiste(ano, mes, dia) {
    if (!(mes >= 1 && mes <= 12 && dia >= 1 && dia <= new Date(ano, mes, 0).getDate())) return null;
    return ano + '-' + String(mes).padStart(2, '0') + '-' + String(dia).padStart(2, '0');
  }

  function diasEntre(a, b) {
    return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
  }

  function fmtDataFirestore(ts) {
    // null (serverTimestamp ainda pendente na leitura local) virava
    // 31/12/1969; string ISO passava pelo fuso e perdia um dia.
    if (ts == null) return '-';
    if (typeof ts === 'string' && /^\d{4}-\d{2}-\d{2}/.test(ts)) return fmtData(ts.slice(0, 10));
    try {
      var d = (ts && ts.toDate) ? ts.toDate() : new Date(ts);
      if (isNaN(d.getTime())) return '-';
      return d.toLocaleDateString('pt-BR');
    } catch (e) { return '-'; }
  }

  function horaAgora() { return new Date().toLocaleTimeString('pt-BR'); }

  /* ============================================================
     4. Eventos
     ============================================================ */

  // Agrupa disparos rapidos (digitacao) numa unica execucao.
  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms == null ? DEBOUNCE_BUSCA : ms);
    };
  }

  // Delegacao de evento: registre UMA vez no container, e vale para
  // todo elemento que casar com o seletor, inclusive os que ainda nem
  // existem. Substitui o padrao "innerHTML + querySelectorAll +
  // addEventListener em cada render", que reanexava centenas de
  // listeners a cada redesenho.
  function delegar(container, evento, seletor, handler) {
    if (!container) return;
    container.addEventListener(evento, function (ev) {
      var alvo = ev.target.closest ? ev.target.closest(seletor) : null;
      if (alvo && container.contains(alvo)) handler(alvo, ev);
    });
  }

  // (Havia aqui um delegarTeclado, para cabecalho que abre/fecha
  // responder a Enter e Espaco quando nao era um <button> de verdade.
  // Os cabecalhos viraram <button>, o navegador passou a cuidar disso
  // sozinho, e a funcao ficou sem nenhum chamador.)

  // Menu de telas do mobile. No desktop o CSS mantem a nav sempre
  // visivel e o botao escondido, entao isto so' tem efeito abaixo de
  // 880px — nao ha' nada a desligar quando a janela cresce.
  function montarMenu(idBotao, idNav) {
    var botao = $(idBotao), nav = $(idNav);
    if (!botao || !nav) return;

    function fechar() {
      nav.classList.remove('aberto');
      botao.setAttribute('aria-expanded', 'false');
    }

    botao.addEventListener('click', function () {
      var abrindo = !nav.classList.contains('aberto');
      nav.classList.toggle('aberto', abrindo);
      botao.setAttribute('aria-expanded', abrindo ? 'true' : 'false');
    });

    // Escolher uma tela fecha o menu — senao ele cobriria justamente o
    // conteudo que a pessoa acabou de pedir. O <a> para o outro app
    // troca de pagina, entao nao precisa de tratamento.
    nav.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('button')) fechar();
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && nav.classList.contains('aberto')) {
        fechar();
        botao.focus();
      }
    });
  }

  /* ============================================================
     5. Avisos e confirmacoes (substituem alert/confirm)
     ============================================================ */

  function areaToast() {
    var el = $('toastArea');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toastArea';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    return el;
  }

  // tipo: 'ok' | 'erro' | 'info'
  function toast(mensagem, tipo, segundos) {
    var area = areaToast();
    var el = document.createElement('div');
    el.className = 'toast ' + (tipo || 'info');

    var msg = document.createElement('div');
    msg.className = 'toast-msg';
    msg.textContent = String(mensagem);

    var fechar = document.createElement('button');
    fechar.type = 'button';
    fechar.className = 'toast-fechar';
    fechar.setAttribute('aria-label', 'Fechar aviso');
    fechar.textContent = '✕';

    function sair() { if (el.parentNode) el.parentNode.removeChild(el); }
    fechar.addEventListener('click', sair);

    el.appendChild(msg);
    el.appendChild(fechar);
    area.appendChild(el);

    // Erro fica ate' o usuario fechar; o resto some sozinho.
    var espera = segundos != null ? segundos : (tipo === 'erro' ? 0 : 5);
    if (espera > 0) setTimeout(sair, espera * 1000);
    return el;
  }

  function erroDe(e) {
    if (!e) return 'erro desconhecido';
    return e.message || String(e);
  }

  function toastErro(prefixo, e) {
    console.error(prefixo, e);
    return toast(prefixo + ': ' + erroDe(e), 'erro');
  }

  // Modal generico. Devolve uma Promise com o valor passado a resolver().
  // opcoes.obrigatorio = true: nao fecha com Esc nem clicando no fundo
  // (usado no login de entrada, que nao pode ser dispensado).
  // Pilha dos modais abertos: com dois empilhados (um confirm e o
  // login por cima), o Esc fechava OS DOIS de uma vez — cada modal
  // tinha seu proprio keydown no document. So' o do topo reage.
  var _pilhaModais = [];

  function abrirModal(construir, opcoes) {
    var op = opcoes || {};
    return new Promise(function (resolve) {
      var focoAnterior = document.activeElement;
      var fundo = document.createElement('div');
      fundo.className = 'modal-fundo';

      var caixa = document.createElement('div');
      caixa.className = 'modal-caixa';
      caixa.setAttribute('role', 'dialog');
      caixa.setAttribute('aria-modal', 'true');

      var fechado = false;
      function fechar(valor) {
        if (fechado) return;
        fechado = true;
        var i = _pilhaModais.indexOf(fechar);
        if (i !== -1) _pilhaModais.splice(i, 1);
        document.removeEventListener('keydown', aoTeclar, true);
        if (fundo.parentNode) fundo.parentNode.removeChild(fundo);
        if (focoAnterior && focoAnterior.focus) focoAnterior.focus();
        resolve(valor);
      }
      _pilhaModais.push(fechar);

      function aoTeclar(ev) {
        if (_pilhaModais[_pilhaModais.length - 1] !== fechar) return; // outro modal esta' por cima
        if (ev.key === 'Escape' && !op.obrigatorio) { ev.preventDefault(); fechar(null); return; }
        if (ev.key !== 'Tab') return;
        // Prende o Tab dentro do modal.
        // Desabilitado ou oculto nao recebe foco: se o ULTIMO da lista
        // estivesse desabilitado, o Tab nunca "chegava" nele e escapava
        // do modal para a pagina de tras.
        var focaveis = Array.prototype.filter.call(
          caixa.querySelectorAll('button, input, select, textarea, a[href]'),
          function (el) { return !el.disabled && !el.hidden && el.type !== 'hidden'; });
        if (!focaveis.length) return;
        var primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
        if (ev.shiftKey && document.activeElement === primeiro) { ev.preventDefault(); ultimo.focus(); }
        else if (!ev.shiftKey && document.activeElement === ultimo) { ev.preventDefault(); primeiro.focus(); }
      }

      if (!op.obrigatorio) {
        fundo.addEventListener('mousedown', function (ev) { if (ev.target === fundo) fechar(null); });
      }
      document.addEventListener('keydown', aoTeclar, true);

      construir(caixa, fechar);
      fundo.appendChild(caixa);
      document.body.appendChild(fundo);

      var primeiroFoco = caixa.querySelector('input, button');
      if (primeiroFoco) primeiroFoco.focus();
    });
  }

  // Substitui confirm(). opcoes: {titulo, mensagem, confirmar, cancelar, perigo}
  function confirmar(opcoes) {
    var o = opcoes || {};
    return abrirModal(function (caixa, fechar) {
      var h = document.createElement('h2');
      h.textContent = o.titulo || 'Confirmar';
      var p = document.createElement('p');
      p.textContent = o.mensagem || '';
      var acoes = document.createElement('div');
      acoes.className = 'modal-acoes';

      var cancelar = document.createElement('button');
      cancelar.type = 'button';
      cancelar.className = 'btn secondary';
      cancelar.textContent = o.cancelar || 'Cancelar';
      cancelar.addEventListener('click', function () { fechar(false); });

      var ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'btn' + (o.perigo ? ' perigo' : '');
      ok.textContent = o.confirmar || 'Confirmar';
      ok.addEventListener('click', function () { fechar(true); });

      acoes.appendChild(cancelar);
      acoes.appendChild(ok);
      caixa.appendChild(h);
      caixa.appendChild(p);
      caixa.appendChild(acoes);
      caixa.setAttribute('aria-label', o.titulo || 'Confirmar');
      // Foco comeca no Cancelar: acao destrutiva nao deve sair no Enter reflexo.
      setTimeout(function () { cancelar.focus(); }, 0);
    }).then(function (v) { return v === true; });
  }

  // Pede UMA data ao usuario. Devolve a data em aaaa-mm-dd, ou null se
  // a pessoa cancelou / fechou / nao escolheu nada.
  //
  // E' uma funcao separada de proposito: confirmar() promete um booleano
  // (todas as chamadas dependem disso, e o `.then(v => v === true)` no fim
  // dela transformaria qualquer data escolhida em `false`). Quem precisa
  // de um valor de volta usa esta.
  //
  // opcoes: {titulo, mensagem, confirmar, cancelar, minimo}
  function pedirData(opcoes) {
    var o = opcoes || {};
    return abrirModal(function (caixa, fechar) {
      var h = document.createElement('h2');
      h.textContent = o.titulo || 'Escolher data';

      var p = document.createElement('p');
      p.textContent = o.mensagem || '';

      var campo = document.createElement('input');
      campo.type = 'date';
      campo.className = 'modal-data';
      campo.id = 'modalDataCampo';
      if (o.minimo) campo.min = o.minimo;

      var rotulo = document.createElement('label');
      rotulo.className = 'sr-only';
      rotulo.setAttribute('for', campo.id);
      rotulo.textContent = o.mensagem || 'Data';

      var erro = document.createElement('p');
      erro.className = 'modal-erro';
      erro.setAttribute('role', 'alert');
      erro.style.display = 'none';

      var acoes = document.createElement('div');
      acoes.className = 'modal-acoes';

      var cancelar = document.createElement('button');
      cancelar.type = 'button';
      cancelar.className = 'btn secondary';
      cancelar.textContent = o.cancelar || 'Cancelar';
      cancelar.addEventListener('click', function () { fechar(null); });

      var ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'btn';
      ok.textContent = o.confirmar || 'Confirmar';

      // Sair sem data escolhida seria gravar `''` no vencimento. Em vez
      // de fechar calado, o modal diz o que falta e continua aberto.
      function confirmarData() {
        var v = campo.value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) {
          erro.textContent = 'Escolha uma data.';
          erro.style.display = '';
          campo.focus();
          return;
        }
        if (o.minimo && v < o.minimo) {
          erro.textContent = 'A data não pode ser anterior a ' + fmtData(o.minimo) + '.';
          erro.style.display = '';
          campo.focus();
          return;
        }
        fechar(v);
      }
      ok.addEventListener('click', confirmarData);
      campo.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); confirmarData(); }
      });

      acoes.appendChild(cancelar);
      acoes.appendChild(ok);
      caixa.appendChild(h);
      caixa.appendChild(p);
      caixa.appendChild(rotulo);
      caixa.appendChild(campo);
      caixa.appendChild(erro);
      caixa.appendChild(acoes);
      caixa.setAttribute('aria-label', o.titulo || 'Escolher data');
      setTimeout(function () { campo.focus(); }, 0);
    }).then(function (v) { return typeof v === 'string' ? v : null; });
  }

  // Pede UM texto curto e OPCIONAL (observacao de pagamento, por
  // exemplo). Confirmar com o campo vazio devolve '' — limpar e'
  // resposta valida; cancelar/fechar devolve null. Por isso quem chama
  // testa `!== null`, nunca só truthiness.
  //
  // opcoes: {titulo, mensagem, rotulo, confirmar, cancelar, valor,
  //          maxlength, sugestoes: ['acordo', ...]} — as sugestoes
  // viram um datalist (autocomplete do proprio navegador).
  function pedirTexto(opcoes) {
    var o = opcoes || {};
    return abrirModal(function (caixa, fechar) {
      var h = document.createElement('h2');
      h.textContent = o.titulo || 'Informar';

      var p = document.createElement('p');
      p.textContent = o.mensagem || '';

      var campo = document.createElement('input');
      campo.type = 'text';
      campo.className = 'modal-data';
      campo.id = 'modalTextoCampo';
      campo.maxLength = o.maxlength || 200;
      campo.value = o.valor || '';
      if (o.rotulo) campo.placeholder = o.rotulo;

      var rotulo = document.createElement('label');
      rotulo.className = 'sr-only';
      rotulo.setAttribute('for', campo.id);
      rotulo.textContent = o.rotulo || o.mensagem || 'Texto';

      if (o.sugestoes && o.sugestoes.length) {
        var lista = document.createElement('datalist');
        lista.id = 'modalTextoSugestoes';
        o.sugestoes.forEach(function (s) {
          var opt = document.createElement('option');
          opt.value = s;
          lista.appendChild(opt);
        });
        campo.setAttribute('list', lista.id);
        caixa.appendChild(lista);
      }

      var acoes = document.createElement('div');
      acoes.className = 'modal-acoes';

      var cancelar = document.createElement('button');
      cancelar.type = 'button';
      cancelar.className = 'btn secondary';
      cancelar.textContent = o.cancelar || 'Cancelar';
      cancelar.addEventListener('click', function () { fechar(null); });

      var ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'btn';
      ok.textContent = o.confirmar || 'Confirmar';
      ok.addEventListener('click', function () { fechar(campo.value.trim()); });
      campo.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); fechar(campo.value.trim()); }
      });

      acoes.appendChild(cancelar);
      acoes.appendChild(ok);
      caixa.appendChild(h);
      caixa.appendChild(p);
      caixa.appendChild(rotulo);
      caixa.appendChild(campo);
      caixa.appendChild(acoes);
      caixa.setAttribute('aria-label', o.titulo || 'Informar');
      setTimeout(function () { campo.focus(); }, 0);
    }).then(function (v) { return typeof v === 'string' ? v : null; });
  }

  // Substitui alert().
  function avisar(mensagem, titulo) {
    return abrirModal(function (caixa, fechar) {
      var h = document.createElement('h2');
      h.textContent = titulo || 'Aviso';
      var p = document.createElement('p');
      p.textContent = String(mensagem);
      var acoes = document.createElement('div');
      acoes.className = 'modal-acoes';
      var ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'btn';
      ok.textContent = 'Entendi';
      ok.addEventListener('click', function () { fechar(true); });
      acoes.appendChild(ok);
      caixa.appendChild(h);
      caixa.appendChild(p);
      caixa.appendChild(acoes);
      caixa.setAttribute('aria-label', titulo || 'Aviso');
    });
  }

  /* ============================================================
     6. Autenticacao
     ============================================================

     Login obrigatorio na entrada: sem usuario e senha o app nao
     mostra dado nenhum. Alem disso, toda operacao no Firestore passa
     por comAuth(), que reabre o login se a sessao expirar no meio do
     trabalho.

     "Manter conectado" usa a persistencia LOCAL do Firebase: o
     computador do escritorio entra uma vez e continua entrando
     sozinho, ate' alguem clicar em Sair. Desmarcado, a sessao morre
     ao fechar o navegador — util em maquina compartilhada.
  */

  // O Firebase exige formato de e-mail, mas ninguem precisa digitar
  // dominio: "administrativo" vira "administrativo@calculadora.local"
  // aqui dentro. Para usar o dominio real da empresa, troque a
  // constante — e cadastre os usuarios no Console com o mesmo dominio.
  var DOMINIO_LOGIN = 'calculadora.local';
  var CHAVE_MANTER = 'app_manter_conectado';

  function usuarioParaEmail(entrada) {
    var s = String(entrada == null ? '' : entrada).trim().toLowerCase().replace(/\s+/g, '');
    if (!s) return '';
    return s.indexOf('@') === -1 ? (s + '@' + DOMINIO_LOGIN) : s;
  }

  // Caminho inverso, para exibir "administrativo" e nao o e-mail inteiro.
  function emailParaUsuario(email) {
    var s = String(email == null ? '' : email);
    var sufixo = '@' + DOMINIO_LOGIN;
    return s.slice(-sufixo.length) === sufixo ? s.slice(0, -sufixo.length) : s;
  }

  function manterConectado() {
    try { return localStorage.getItem(CHAVE_MANTER) !== '0'; } // padrao: sim
    catch (e) { return true; }
  }
  function setManterConectado(v) {
    // Engolir e' de proposito: e' preferencia de maquina, nao dado. Se
    // localStorage nao estiver disponivel (aba anonima, cota estourada),
    // a caixa de login volta marcada no proximo acesso — incomodo
    // pequeno, longe de justificar interromper o login por causa disso.
    try { localStorage.setItem(CHAVE_MANTER, v ? '1' : '0'); } catch (e) {}
  }

  var _auth = null;
  var _usuario = null;
  var _loginEmAndamento = null;
  var _ouvintesUsuario = [];
  var _authPronto = null;

  function ehPermissaoNegada(e) {
    if (!e) return false;
    var c = e.code || '';
    return c === 'permission-denied' ||
      c === 'firestore/permission-denied' ||
      c === 'unauthenticated' ||
      /missing or insufficient permissions/i.test(e.message || '');
  }

  function iniciarAuth(app) {
    if (!app || typeof app.auth !== 'function') return null; // SDK de auth nao carregado
    _auth = app.auth();

    // Resolve na PRIMEIRA notificacao, que e' quando o Firebase termina
    // de restaurar (ou nao) a sessao salva neste computador. Sem esperar
    // por ela, o app acharia que ninguem esta' logado e pediria senha a
    // cada F5, mesmo com "manter conectado" marcado.
    _authPronto = new Promise(function (resolve) {
      var primeira = true;
      _auth.onAuthStateChanged(function (u) {
        _usuario = u;
        _ouvintesUsuario.forEach(function (fn) {
          try { fn(u); } catch (e) { console.error('ouvinte de auth:', e); }
        });
        if (primeira) { primeira = false; resolve(u); }
      });
    });
    return _auth;
  }

  function usuario() { return _usuario; }

  // Espera o Firebase decidir se ha' sessao salva.
  function authPronto() {
    return _authPronto || Promise.resolve(null);
  }

  // Porta de entrada: garante que ha' alguem logado antes de o app
  // mostrar qualquer dado. Se ja' havia sessao salva, passa direto.
  function exigirLogin(motivo) {
    if (!_auth) {
      return Promise.reject(new Error(
        'Este app precisa de login, mas o SDK de autenticacao do Firebase nao carregou.'
      ));
    }
    return authPronto().then(function (u) {
      if (u) return u;
      return pedirLogin(motivo || 'Entre com seu usuário para acessar o sistema.', true);
    });
  }

  function aoMudarUsuario(fn) {
    _ouvintesUsuario.push(fn);
    // Mesmo tratamento do disparo em iniciarAuth: um ouvinte que estoura
    // nao pode derrubar quem chamou, mas tambem nao pode sumir sem deixar
    // rastro no console.
    if (_usuario !== undefined) {
      try { fn(_usuario); } catch (e) { console.error('ouvinte de auth:', e); }
    }
  }

  // Abre a caixa de login. Chamadas simultaneas compartilham a mesma
  // caixa, em vez de empilhar cinco modais quando cinco consultas
  // falham juntas.
  function pedirLogin(motivo, obrigatorio) {
    if (_loginEmAndamento) return _loginEmAndamento;
    if (!_auth) {
      return Promise.reject(new Error(
        'Este app precisa de login, mas o SDK de autenticacao do Firebase nao carregou.'
      ));
    }

    _loginEmAndamento = abrirModal(function (caixa, fechar) {
      var h = document.createElement('h2');
      h.textContent = 'Entrar';
      caixa.setAttribute('aria-label', 'Entrar');

      var p = document.createElement('p');
      p.textContent = motivo || 'Entre com seu usuário para acessar os dados da empresa.';

      var form = document.createElement('form');
      form.noValidate = true;

      function campo(id, rotulo, tipo, autocomplete, dica) {
        var wrap = document.createElement('div');
        wrap.className = 'field';
        var lab = document.createElement('label');
        lab.setAttribute('for', id);
        lab.textContent = rotulo;
        if (dica) {
          var span = document.createElement('span');
          span.className = 'hint';
          span.textContent = dica;
          lab.appendChild(span);
        }
        var linha = document.createElement('div');
        linha.className = 'input-row';
        var inp = document.createElement('input');
        inp.type = tipo;
        inp.id = id;
        inp.autocomplete = autocomplete;
        inp.required = true;
        linha.appendChild(inp);
        wrap.appendChild(lab);
        wrap.appendChild(linha);
        form.appendChild(wrap);
        return inp;
      }

      // type=text, e nao email: senao o navegador recusaria "administrativo"
      // por nao ter arroba — e o dominio quem poe e' o app.
      var user = campo('authUsuario', 'Usuário', 'text', 'username', 'ex: administrativo');
      var senha = campo('authSenha', 'Senha', 'password', 'current-password');

      // Manter conectado
      var wrapLembrar = document.createElement('label');
      wrapLembrar.style.cssText =
        'display:flex; align-items:center; gap:8px; font-size:13px; margin:2px 0 0; cursor:pointer;';
      var lembrar = document.createElement('input');
      lembrar.type = 'checkbox';
      lembrar.id = 'authLembrar';
      lembrar.checked = manterConectado();
      lembrar.style.cssText = 'width:16px; height:16px; cursor:pointer; accent-color:var(--brick);';
      wrapLembrar.appendChild(lembrar);
      wrapLembrar.appendChild(document.createTextNode('Manter conectado neste computador'));
      form.appendChild(wrapLembrar);

      var msg = document.createElement('div');
      msg.className = 'empty-note';
      msg.style.display = 'block';
      msg.style.margin = '8px 0 0';
      msg.setAttribute('role', 'alert');

      var acoes = document.createElement('div');
      acoes.className = 'modal-acoes';
      acoes.style.marginTop = '14px';

      var entrar = document.createElement('button');
      entrar.type = 'submit';
      entrar.className = 'btn';
      entrar.textContent = 'Entrar';
      acoes.appendChild(entrar);

      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var email = usuarioParaEmail(user.value), s = senha.value;
        if (!email || !s) {
          msg.textContent = 'Preencha usuário e senha.';
          msg.style.color = 'var(--loss)';
          return;
        }
        entrar.disabled = true;
        msg.style.color = 'var(--ink-soft)';
        msg.textContent = 'Entrando...';

        setManterConectado(lembrar.checked);
        // LOCAL sobrevive a fechar o navegador; SESSION morre junto com a aba.
        var modo = lembrar.checked
          ? global.firebase.auth.Auth.Persistence.LOCAL
          : global.firebase.auth.Auth.Persistence.SESSION;

        _auth.setPersistence(modo)
          .then(function () { return _auth.signInWithEmailAndPassword(email, s); })
          .then(function (cred) { fechar(cred.user); })
          .catch(function (err) {
            entrar.disabled = false;
            msg.style.color = 'var(--loss)';
            msg.textContent = mensagemErroAuth(err);
            senha.value = '';
            senha.focus();
          });
      });

      form.appendChild(msg);
      form.appendChild(acoes);
      caixa.appendChild(h);
      caixa.appendChild(p);
      caixa.appendChild(form);
    }, { obrigatorio: !!obrigatorio }).then(function (u) {
      _loginEmAndamento = null;
      if (!u) throw new Error('Login cancelado.');
      _usuario = u;
      return u;
    }, function (e) {
      _loginEmAndamento = null;
      throw e;
    });

    return _loginEmAndamento;
  }

  function mensagemErroAuth(err) {
    var c = (err && err.code) || '';
    if (c === 'auth/invalid-credential' || c === 'auth/wrong-password' ||
        c === 'auth/user-not-found' || c === 'auth/invalid-email') {
      return 'Usuário ou senha incorretos.';
    }
    if (c === 'auth/too-many-requests') return 'Muitas tentativas. Aguarde alguns minutos.';
    if (c === 'auth/network-request-failed') return 'Sem conexão com a internet.';
    if (c === 'auth/user-disabled') return 'Este usuário foi desativado.';
    if (c === 'auth/operation-not-allowed') {
      return 'Login por e-mail/senha ainda não foi ativado no Firebase Console ' +
             '(Authentication > Sign-in method).';
    }
    return erroDe(err);
  }

  function sair() {
    if (!_auth) return Promise.resolve();
    return _auth.signOut();
  }

  // Envolve qualquer operacao no Firestore. Se cair por permissao,
  // pede o login e tenta UMA vez mais.
  function comAuth(operacao) {
    return Promise.resolve().then(operacao).catch(function (e) {
      if (!ehPermissaoNegada(e)) throw e;
      // Logado e mesmo assim negado: e' a REGRA recusando (campo fora da
      // lista, colecao fechada), nao sessao vencida — pedir login de
      // novo so' repetiria o erro depois do modal. O Firebase renova o
      // token sozinho; sessao expirada de verdade chega com _usuario nulo.
      if (_usuario) throw e;
      return pedirLogin('Sua sessao expirou ou estes dados exigem login.').then(function () {
        return operacao();
      });
    });
  }

  /* ============================================================
     7. Firebase
     ============================================================ */

  // Inicializa (ou reinicializa) um app nomeado do Firebase.
  // Aguarda o delete do app anterior — sem o await, o initializeApp
  // seguinte podia esbarrar num app com o mesmo nome ainda vivo.
  function iniciarFirebase(nomeApp, config) {
    if (typeof global.firebase === 'undefined') {
      return Promise.reject(new Error('SDK do Firebase nao carregou (sem internet?)'));
    }
    var existente = null;
    try {
      existente = global.firebase.apps.filter(function (a) { return a.name === nomeApp; })[0] || null;
    } catch (e) { /* apps ainda nao inicializado */ }

    return Promise.resolve(existente ? existente.delete() : null).then(function () {
      var app = global.firebase.initializeApp(config || FIREBASE_CONFIG, nomeApp);
      var db = app.firestore();
      iniciarAuth(app);
      // Cache local: a segunda visita abre instantaneamente e o app
      // continua util sem internet. Falha de proposito quando ha' outra
      // aba aberta com persistencia — nao e' erro, so' seguir sem cache.
      return Promise.resolve()
        .then(function () { return db.enablePersistence({ synchronizeTabs: true }); })
        .catch(function (e) {
          if (e && e.code !== 'failed-precondition' && e.code !== 'unimplemented') {
            console.warn('Cache local indisponivel:', e);
          }
        })
        .then(function () { return { app: app, db: db }; });
    });
  }

  /* ============================================================
     8. Roteador por hash
     ============================================================

     Antes a navegacao era um monte de style.display na mao e nao dava
     para recarregar a pagina na mesma tela, nem mandar um link para
     alguem "ja' aberto em Pagamentos".
  */

  function criarRouter(config) {
    var views = config.views;                       // { Painel: 'viewPainel', ... }
    var padrao = config.padrao;
    var aoEntrar = config.aoEntrar || {};
    var naoRestauraveis = config.naoRestauraveis || []; // telas que dependem de contexto
    var nomes = Object.keys(views);
    var atual = null;

    function existe(nome) { return Object.prototype.hasOwnProperty.call(views, nome); }

    function aplicar(nome) {
      nomes.forEach(function (n) {
        var el = $(views[n]);
        if (el) el.style.display = (n === nome) ? 'block' : 'none';
      });
      atual = nome;
      if (config.aoTrocar) config.aoTrocar(nome);
      var fn = aoEntrar[nome];
      if (fn) fn();
    }

    function ir(nome, opcoes) {
      var o = opcoes || {};
      if (!existe(nome)) nome = padrao;
      if (nome === atual && !o.forcar) return;

      // Troca a tela AGORA e so' depois atualiza o endereco. Delegar a
      // troca ao evento hashchange nao funciona: ele e' assincrono, e a
      // tela ficava sem mudar no mesmo instante do clique.
      aplicar(nome);

      var alvoHash = '#' + nome;
      if (global.location.hash !== alvoHash) global.location.hash = nome;
      // O hashchange que isso dispara cai no guarda "nome === atual"
      // do ouvinte abaixo e nao faz nada — o estado ja' esta' certo.

      if (!o.semRolar) global.scrollTo(0, 0);
    }

    // "#%E0" (escape quebrado) faz decodeURIComponent lancar URIError:
    // vira hash vazio, que cai na tela padrao.
    function lerHash() {
      try { return decodeURIComponent(global.location.hash.slice(1)); } catch (e) { return ''; }
    }

    global.addEventListener('hashchange', function () {
      var bruto = lerHash();

      // Navegacao feita pelo proprio app: ir() ja' aplicou a tela e so'
      // depois mexeu no endereco. Sem esta saida antecipada, as telas de
      // "naoRestauraveis" eram jogadas de volta para a tela padrao logo
      // apos abrir — era o que fazia a pesquisa em lote e a comparacao
      // com NF-e pularem sozinhas para a Calculadora.
      if (bruto === atual) return;

      // Daqui para baixo e' navegacao de fora (Voltar/Avancar do
      // navegador, ou link colado): ai' sim vale o filtro das telas que
      // dependem de um registro selecionado.
      var nome = bruto;
      if (!existe(nome) || naoRestauraveis.indexOf(nome) !== -1) nome = padrao;
      if (nome === atual) return;
      aplicar(nome);
      global.scrollTo(0, 0);
    });

    function iniciar() {
      var nome = lerHash();
      // Telas que precisam de um registro selecionado nao podem ser
      // restauradas de um link; caem na tela padrao.
      if (!existe(nome) || naoRestauraveis.indexOf(nome) !== -1) nome = padrao;
      aplicar(nome);
    }

    return { ir: ir, iniciar: iniciar, atual: function () { return atual; } };
  }

  /* ============================================================
     9. Tabela de itens de NF-e (usada pela Calculadora e pelo Controle de Notas)
     ============================================================ */

  // dados: { itens:[...], stTotal, valorProdutos }
  // opcoes: { comPisCofins: bool, larguraMinima: '900px' }
  function tabelaItensNota(dados, opcoes) {
    var o = opcoes || {};
    var itens = (dados && dados.itens) || [];
    if (!itens.length) {
      return '<p class="empty-note" style="display:block;">Esta nota nao tem itens detalhados.</p>';
    }

    var colunas = ['Cod. / Produto', 'NCM / CFOP', 'Qtd', 'V. Unit.', 'V. Total', 'ICMS', 'IPI'];
    if (o.comPisCofins) colunas.push('PIS+COFINS');

    // A classe propria permite regras de impressao mirarem SO' esta
    // tabela (a de itens), sem acertar a tabela externa que a abriga
    // nem a de vencimentos — as tres compartilham .quote-table.
    var html = '<div class="tabela-rolavel"><table class="quote-table tabela-itens-nota" style="min-width:' +
      (o.larguraMinima || '860px') + ';"><thead><tr>' +
      colunas.map(function (c) { return '<th scope="col">' + c + '</th>'; }).join('') +
      '</tr></thead><tbody>';

    itens.slice().sort(function (a, b) { return (a.n || 0) - (b.n || 0); }).forEach(function (it) {
      // semCst: o DANFE simplificado mostra so' aliquota/valor — o CST
      // e' ruido para quem confere valores; as telas de itens seguem
      // mostrando.
      var icms = o.semCst ? '' : 'CST ' + escapeHtml(it.icmsCst || '-');
      if (it.icmsValor) icms += (icms ? ' · ' : '') + num(it.icmsAliq || 0) + '% · ' + brl(it.icmsValor);
      if (!icms) icms = '—';
      if (it.icmsStValor > 0) {
        var pctSt = (it.vTotal > 0) ? (it.icmsStValor / it.vTotal * 100) : 0;
        icms += '<br><span style="color:var(--brick); font-weight:600;">ST: ' + brl(it.icmsStValor) +
          ' · ' + num(pctSt, 2) + '%</span>';
      }
      var ipi = it.ipiValor ? (num(it.ipiAliq || 0) + '% · ' + brl(it.ipiValor)) : '—';

      html += '<tr>' +
        '<td><span style="font-family:var(--font-mono); font-size:10.5px; color:var(--ink-soft);">' +
        escapeHtml(it.codigo || '-') + '</span><br>' + escapeHtml(it.descricao || '-') + '</td>' +
        '<td style="font-size:11px;">' + escapeHtml(it.ncm || '-') + '<br>CFOP ' + escapeHtml(it.cfop || '-') + '</td>' +
        '<td>' + num(it.qtd || 0) + ' ' + escapeHtml(it.un || '') + '</td>' +
        '<td>' + brl(it.vUnit || 0) + '</td>' +
        '<td>' + brl(it.vTotal || 0) + '</td>' +
        '<td style="font-size:11px;">' + icms + '</td>' +
        '<td style="font-size:11px;">' + ipi + '</td>';
      if (o.comPisCofins) {
        var pc = (it.pisValor || it.cofinsValor)
          ? (num((it.pisAliq || 0) + (it.cofinsAliq || 0)) + '% · ' + brl((it.pisValor || 0) + (it.cofinsValor || 0)))
          : '—';
        html += '<td style="font-size:11px;">' + pc + '</td>';
      }
      html += '</tr>';
    });

    html += '</tbody></table></div>';

    if ((dados.stTotal || 0) > 0) {
      var baseProd = dados.valorProdutos || itens.reduce(function (s, it) { return s + (it.vTotal || 0); }, 0);
      var pctStNota = baseProd > 0 ? (dados.stTotal / baseProd * 100) : 0;
      // A classe deixa cada tela decidir se a linha vai para o papel
      // (a impressao de "A importar" a esconde; o DANFE mantem).
      html += '<div class="st-total-nota" style="margin-top:8px; font-family:var(--font-mono); font-size:12px; color:var(--brick); font-weight:600;">' +
        'ST total da nota: ' + brl(dados.stTotal) + ' · ' + num(pctStNota, 2) + '% sobre os produtos' +
        (baseProd > 0 ? ' (' + brl(baseProd) + ')' : '') + '</div>';
    }

    var link = safeUrl(dados.linkXml);
    if (link) {
      html += '<div style="margin-top:8px;"><a class="btn secondary" style="text-decoration:none; font-size:12px; padding:6px 12px;" href="' +
        escapeHtml(link) + '" target="_blank" rel="noopener noreferrer">⬇ Baixar XML</a></div>';
    }
    return html;
  }

  /* ============================================================
     9b. Vencimentos (duplicatas) de uma nota
     ============================================================

     Usada pela Calculadora e pelo Controle de Notas. O Controle ja' tem as duplicatas
     em memoria (onSnapshot) e so' filtra; a Calculadora nao carrega a
     colecao e consulta por nota, quando alguem abre a linha. Quem
     desenha e' esta funcao nos dois casos, para o quadro ser o mesmo.

     dups: [{ vencimento, valor, parcela, pago, dataPagamento }]
     opcoes: { dataEmissao }  — necessaria para calcular o prazo
  */
  function tabelaVencimentos(dups, opcoes) {
    var o = opcoes || {};
    var lista = (dups || []).slice().sort(function (a, b) {
      return String(a.vencimento || '9999').localeCompare(String(b.vencimento || '9999'));
    });
    if (!lista.length) {
      return '<p class="empty-note" style="display:block;">Esta nota nao tem duplicatas registradas.</p>';
    }

    // inicioHoje (opcional): a "janela de hoje" de quem chama. O
    // Controle de Notas trata o que venceu no fim de semana como de
    // hoje ate' a segunda; sem passar a mesma data aqui, este quadro
    // dizia ATRASADO onde a tela de Pagamentos dizia A VENCER.
    var hoje = o.inicioHoje || hojeISO();
    var emissao = o.dataEmissao || '';
    var total = 0, somaPonderada = 0, comPrazo = 0;
    var prazos = [];

    var linhas = lista.map(function (d) {
      var valor = d.valor || 0;
      total += valor;

      // Prazo = dias entre a emissao da nota e o vencimento da parcela.
      // Sem data de emissao (ou de vencimento) nao da' para calcular:
      // a celula fica com "—" em vez de um numero inventado.
      var dias = null;
      if (emissao && d.vencimento) {
        dias = diasEntre(emissao, d.vencimento);
        // Data mal formada ("2026-02-31") da' NaN: fica como "sem prazo"
        // em vez de contaminar a media inteira.
        if (!isFinite(dias)) dias = null;
        else {
          prazos.push(dias);
          somaPonderada += dias * valor;
          comPrazo += valor;
        }
      }

      var sit, classe;
      if (d.pago === true) {
        sit = 'PAGO' + (d.dataPagamento ? ' em ' + fmtData(d.dataPagamento) : '');
        classe = 'pago';
      } else if (d.vencimento && d.vencimento < hoje) {
        sit = 'ATRASADO'; classe = 'atrasado';
      } else {
        sit = 'A VENCER'; classe = 'avencer';
      }

      return '<tr>' +
        '<td>' + escapeHtml(d.parcela || '-') + '</td>' +
        '<td>' + fmtData(d.vencimento) + '</td>' +
        '<td>' + (dias != null ? dias + ' dias' : '—') + '</td>' +
        '<td>' + brl(valor) + '</td>' +
        '<td><span class="badge ' + classe + '">' + escapeHtml(sit) + '</span>' +
        // Observacao do pagamento (acordo, direto na fabrica...): vale
        // mais visivel do que num tooltip — inclusive na impressao.
        (d.obsPagamento
          ? '<br><span style="font-family:var(--font-mono); font-size:10.5px; color:var(--ink-soft);">💬 ' +
            escapeHtml(d.obsPagamento) + '</span>'
          : '') + '</td>' +
        '</tr>';
    }).join('');

    var html = '<div class="tabela-rolavel"><table class="quote-table"><thead><tr>' +
      '<th scope="col">Parc.</th><th scope="col">Vencimento</th><th scope="col">Prazo</th>' +
      '<th scope="col">Valor</th><th scope="col">Situacao</th></tr></thead><tbody>' +
      linhas + '</tbody></table></div>';

    // Resumo. O prazo medio e' PONDERADO PELO VALOR, nao a media simples
    // dos dias: uma parcela de R$ 9.000 em 90 dias e outra de R$ 1.000
    // em 30 pesam diferente no caixa. Com parcelas iguais os dois dao o
    // mesmo numero, que e' o caso de 30/60/90.
    var resumo = [];
    if (prazos.length) resumo.push('prazo ' + prazos.join('/'));
    if (comPrazo > 0) {
      resumo.push('prazo médio ' + Math.round(somaPonderada / comPrazo) + ' dias');
    } else if (prazos.length) {
      // Parcelas com valor zero/ausente nao tem peso: cai para a
      // media simples em vez de omitir a linha do lado do "prazo".
      resumo.push('prazo médio ' + Math.round(prazos.reduce(function (s, d) { return s + d; }, 0) / prazos.length) + ' dias');
    }
    resumo.push('total ' + brl(total));

    html += '<div style="margin-top:8px; font-family:var(--font-mono); font-size:12px; color:var(--ink-soft);">' +
      escapeHtml(resumo.join(' · ')) + '</div>';
    return html;
  }

  /* ============================================================
     9c. Nome do fornecedor (usado por todos os apps)
     ============================================================

     Um mesmo CNPJ pode representar negociacoes diferentes. A Vetrus
     vende duas linhas, e o que separa uma da outra e' o PRODUTO — nao
     ha' campo na nota que diga isso.

     A regra mora aqui porque mais de uma pagina mostra fornecedor:
     Painel, Pagamentos, A importar, Canceladas e a aba Fornecedores no
     Controle de Notas, e Notas Emitidas na Calculadora. Se cada tela
     tivesse a sua copia, a Vetrus apareceria separada numa e junta na
     outra.

     O mesmo vale para a marca propria que aluga o forno e fatura pela
     fabrica: Cercamp (nota da Cerbras) e Isadora (nota da Incenor).

     Para acrescentar outra separacao, basta juntar uma regra: o
     "termo" (ou o "padrao", quando um texto fixo nao basta) e'
     procurado na descricao dos produtos da nota. Sem "semTermo", o
     resto da fabrica fica com o nome da nota. "marca" e' o nome dela
     na planilha de vendas (Vendas x Compras): vale quando ninguem
     vinculou o rotulo, senao cairia na marca do CNPJ da fabrica.
     O Radar separa pelo nome do ERP (compra-nucleo.js, separarMarcas).
     ============================================================ */

  var REGRAS_FORNECEDOR = [
    { fornecedor: 'vetrus', termo: '46x46', comTermo: 'Vetrus (Stela)', semTermo: 'Vetrus (Pamesa)' },
    // Na nota: "4604 46x46 A cx 2.3m2" (a Cerbras escreve o nome da linha).
    { fornecedor: 'cerbras', padrao: /\b4[56]\d\d\s+46x46\b|\bcercamp\b/, comTermo: 'Cerbras (Cercamp)', marca: 'CERCAMP' },
    // Na nota: "PISO ESMALTADO ... REF. ISA-58010 A".
    { fornecedor: 'incenor', padrao: /\bisa[- ]?\d|\bisadora\b/, comTermo: 'Incenor (Isadora)', marca: 'ISADORA' }
  ];

  // produtos = null significa "nao sei quais sao os produtos" — a nota
  // de origem nao esta' carregada. Nesse caso fica o nome cru, sem
  // parenteses: melhor uma linha "VETRUS S/A" do que afirmar "Pamesa"
  // sobre uma nota que o app nao leu.
  function rotularFornecedor(nome, produtos) {
    nome = String(nome == null ? '' : nome).trim() || 'Sem nome';
    var alvo = norm(nome);
    for (var i = 0; i < REGRAS_FORNECEDOR.length; i++) {
      var r = REGRAS_FORNECEDOR[i];
      if (alvo.indexOf(norm(r.fornecedor)) === -1) continue;
      if (produtos == null) return nome;
      var tem = produtos.some(function (p) {
        return r.padrao ? r.padrao.test(norm(p)) : norm(p).indexOf(norm(r.termo)) !== -1;
      });
      return tem ? r.comTermo : (r.semTermo || nome);
    }
    return nome;
  }

  // A busca casa com o que esta' ESCRITO na tela e tambem com o nome
  // que veio da nota: quem digita "stela" acha a linha separada, e quem
  // digita "vetrus s/a" continua achando as duas.
  //
  // Sem acento dos dois lados: "ceramica" tem que achar "CERÂMICA",
  // como ja' acontecia nas buscas de Produtos salvos e do Historico.
  function casaFornecedor(rotulo, nomeCru, termo) {
    var t = normalizarTexto(termo);
    return normalizarTexto(rotulo).indexOf(t) !== -1 || normalizarTexto(nomeCru).indexOf(t) !== -1;
  }

  // "A importar": nota emitida contra a empresa que AINDA NAO deu
  // entrada no ERP. E' a lista da aba homonima do Controle de Notas e
  // o filtro "so' as nao recebidas" da NF-e Emitidas na Calculadora —
  // as duas telas tem que concordar nota por nota, dai' a regra viver
  // aqui. dataCorte (opcional) descarta o que ficou para tras em anos
  // ja' informados a' fazenda. NFS-e NAO e' decidido aqui: cada tela
  // separa servico de mercadoria do seu jeito (chips / sem itens).
  function notaAImportar(n, dataCorte) {
    if (!n || n.emitida !== true || n.noSistema === true) return false;
    if ((n.status || 'ativa') === 'cancelada') return false;
    if (dataCorte && (n.dataEmissao || '') < dataCorte) return false;
    return true;
  }

  /* ============================================================
     9c2. Frete (CT-e) de uma nota — 29/12/2026

     O Apps Script le no Espiao os CT-e em que a empresa e' a
     TOMADORA (quem paga o frete) e grava, em cada NF-e transportada,
     a parte dela no campo "fretes" do documento da colecao "notas":

       fretes: { c<chave do CT-e>: { cte, numero, transportadora, cnpj,
                 emissao, valor, valorCte, notas,
                 icmsAliq, icmsValor, icmsCte, icmsCst, icmsSimples,
                 pesoCteKg, pesoKg, rateio, origem, destino } }

     "valor" ja' e' a parte DESTA nota (CT-e com varias notas e'
     rateado la' no script: pelo PESO BRUTO de cada nota quando todas
     informam peso — rateio "peso" — e pelo valor quando alguma nao
     informa — rateio "valor"); "valorCte" e' o
     CT-e inteiro e "notas" quantas dividiram. CT-e cancelado e'
     RETIRADO do mapa pelo script — aqui nao ha' o que filtrar.

     ICMS do CT-e: icmsAliq e' a aliquota (%), icmsValor a parte desta
     nota (rateada como o frete), icmsCte o ICMS do CT-e inteiro,
     icmsCst o CST e icmsSimples = transportadora do Simples Nacional
     (sem ICMS destacado). Frete gravado antes de 29/12/2026 10h40 pode
     nao ter esses campos: icmsAliq ausente = "nao sei", nao "0%".

     Peso: pesoCteKg e' o peso da carga declarado no CT-e (e' dele que
     sai o R$/t, que e' como o frete e' contratado); pesoKg e' o peso
     desta nota. Zero ou ausente = nao informado.

     Rota: origem e destino sao "Cidade/UF" do inicio e do fim da
     prestacao, como a transportadora escreveu (caixa e acento variam
     de uma para outra — rotaDoFrete uniformiza). rotasDeFrete junta os
     CT-e das notas em memoria por rota e por transportadora, para
     comparar o R$/t de quem faz o mesmo trecho.

     As telas so' somam e mostram. Nota sem o campo (ou com o mapa
     vazio) devolve null: "sem CT-e conhecido", que NAO e' "frete zero"
     — frete por conta do fornecedor (CIF) nao gera CT-e contra nos.
     ============================================================ */
  // "Goianinha/RN" + "IGARASSU/PE" -> "GOIANINHA/RN → IGARASSU/PE".
  // Vazio quando falta uma das pontas: rota pela metade nao agrupa.
  function rotaDoFrete(origem, destino) {
    var limpa = function (t) { return normalizarTexto(t).toUpperCase().replace(/\s+/g, ' ').replace(/\s*\/\s*/g, '/').trim(); };
    var o = limpa(origem), d = limpa(destino);
    return (o && d) ? o + ' → ' + d : '';
  }

  function freteDaNota(nota, valorNota) {
    var mapa = nota && nota.fretes;
    if (!mapa || typeof mapa !== 'object') return null;
    var ctes = [];
    var totalCent = 0;
    var icmsCent = 0;
    Object.keys(mapa).forEach(function (k) {
      var f = mapa[k];
      if (!f || typeof f !== 'object') return;
      var cent = emCentavos(f.valor);
      if (!(cent > 0)) return;
      totalCent += cent;
      ctes.push({
        cte: String(f.cte || k.replace(/^c/, '')),
        numero: String(f.numero == null ? '' : f.numero),
        transportadora: String(f.transportadora || ''),
        cnpj: String(f.cnpj || '').replace(/\D/g, ''),
        rota: rotaDoFrete(f.origem, f.destino),
        emissao: String(f.emissao || ''),
        valor: cent / 100,
        valorCte: toNum(f.valorCte),
        notas: Math.max(1, Math.round(toNum(f.notas)) || 1),
        // null = o script ainda nao gravou o ICMS deste CT-e
        icmsAliq: (f.icmsAliq == null || !isFinite(Number(f.icmsAliq))) ? null : Number(f.icmsAliq),
        icmsValor: emCentavos(f.icmsValor) / 100,
        icmsCst: String(f.icmsCst || ''),
        icmsSimples: f.icmsSimples === true,
        pesoCteKg: Math.max(0, toNum(f.pesoCteKg)),
        pesoKg: Math.max(0, toNum(f.pesoKg)),
        rateio: (f.rateio === 'peso' || f.rateio === 'valor') ? f.rateio : '',
        // R$ por tonelada do CT-e inteiro; null quando o CT-e nao declara peso
        porTon: (toNum(f.pesoCteKg) > 0 && toNum(f.valorCte) > 0) ? toNum(f.valorCte) / toNum(f.pesoCteKg) * 1000 : null
      });
      icmsCent += emCentavos(f.icmsValor);
    });
    if (!ctes.length) return null;
    ctes.sort(function (a, b) {
      return a.emissao.localeCompare(b.emissao) || a.numero.localeCompare(b.numero) || a.cte.localeCompare(b.cte);
    });
    var base = toNum(valorNota != null ? valorNota : nota.valorTotal);
    return {
      total: totalCent / 100,
      // percentual do frete sobre o valor da nota; null quando a nota nao tem valor
      pct: base > 0 ? (totalCent / 100) / base * 100 : null,
      base: base > 0 ? base : null,
      // ICMS destacado nos CT-e, na parte desta nota (0 quando nao ha')
      icms: icmsCent / 100,
      ctes: ctes
    };
  }

  // Transportadoras por rota, a partir dos CT-e gravados nas notas.
  // Cada CT-e conta UMA vez (ele aparece em todas as notas que levou).
  // So' entra CT-e com rota, peso e valor: sem peso nao ha' R$/t.
  // Devolve { rota: [ { nome, cnpj, ctes, porTon, min, max, ultimaEmissao,
  //                     ultimoPorTon } ] }, do menor R$/t para o maior.
  // porTon e' a media PONDERADA pelo peso (soma dos fretes / soma dos
  // pesos): uma carga pequena e cara nao distorce o preco da rota.
  //
  // Acertos de 30/12/2026:
  // - o CT-e e' identificado como em freteDaNota (campo `cte`, ou a chave
  //   do mapa sem o "c" da frente): gravado com o campo numa nota e sem
  //   ele em outra, contava duas vezes;
  // - transportadora que veio com CNPJ num CT-e e sem CNPJ em outro fica
  //   na MESMA linha da rota (pelo nome), desde que o nome so' pertenca a
  //   um CNPJ naquela rota — mesmo nome com CNPJ diferente segue separado;
  // - "ultimo" e' o CT-e de emissao mais recente e, no empate, o de maior
  //   numero (depois a chave): nao depende mais da ordem das notas.
  // Cada linha traz tambem `ids` (os CT-e que a compoem), para a tela
  // marcar com certeza a transportadora "desta nota".
  function rotasDeFrete(notas) {
    var vistos = Object.create(null);
    var porRota = Object.create(null);
    (notas || []).forEach(function (n) {
      var fretes = n && n.fretes;
      if (!fretes || typeof fretes !== 'object') return;
      Object.keys(fretes).forEach(function (k) {
        var f = fretes[k];
        if (!f || typeof f !== 'object') return;
        var id = String(f.cte || k.replace(/^c/, ''));
        if (vistos[id]) return;
        var rota = rotaDoFrete(f.origem, f.destino);
        var peso = toNum(f.pesoCteKg), valor = toNum(f.valorCte);
        if (!rota || !(peso > 0) || !(valor > 0)) return;
        vistos[id] = true;
        (porRota[rota] || (porRota[rota] = [])).push({
          id: id, cnpj: String(f.cnpj || '').replace(/\D/g, ''), nome: String(f.transportadora || ''),
          chaveNome: normalizarTexto(f.transportadora).replace(/\s+/g, ' ').trim(),
          valor: valor, peso: peso, porTon: valor / peso * 1000,
          emissao: String(f.emissao || ''), numero: String(f.numero == null ? '' : f.numero)
        });
      });
    });
    // a > b: emissao, depois numero do CT-e (como numero), depois a chave.
    var maisRecente = function (a, b) {
      if (a.emissao !== b.emissao) return a.emissao > b.emissao;
      var na = Number(a.numero), nb = Number(b.numero);
      if (a.numero !== b.numero) return (isFinite(na) && isFinite(nb) && na !== nb) ? na > nb : a.numero > b.numero;
      return a.id > b.id;
    };
    var saida = {};
    Object.keys(porRota).forEach(function (rota) {
      // Sempre na mesma ordem: nem as somas dependem da ordem das notas.
      var lista = porRota[rota].sort(function (a, b) { return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0); });
      // De quem e' cada nome nesta rota: { nome: { cnpj: true } }.
      var cnpjsDoNome = Object.create(null);
      lista.forEach(function (c) {
        if (c.cnpj && c.chaveNome) (cnpjsDoNome[c.chaveNome] || (cnpjsDoNome[c.chaveNome] = Object.create(null)))[c.cnpj] = true;
      });
      var grupos = Object.create(null);
      lista.forEach(function (c) {
        var quem = c.cnpj;
        if (!quem) {
          var donos = Object.keys(cnpjsDoNome[c.chaveNome] || {});
          quem = donos.length === 1 ? donos[0] : 'nome:' + c.chaveNome;
        }
        var t = grupos[quem] || (grupos[quem] = { cnpj: c.cnpj ? c.cnpj : (quem.indexOf('nome:') === 0 ? '' : quem),
          ctes: 0, valor: 0, pesoKg: 0, min: null, max: null, ultimo: null, ids: [] });
        t.ctes++;
        t.valor += c.valor;
        t.pesoKg += c.peso;
        t.ids.push(c.id);
        if (t.min == null || c.porTon < t.min) t.min = c.porTon;
        if (t.max == null || c.porTon > t.max) t.max = c.porTon;
        if (!t.ultimo || maisRecente(c, t.ultimo)) t.ultimo = c;
      });
      saida[rota] = Object.keys(grupos).map(function (q) {
        var t = grupos[q];
        // O nome e' o do CT-e mais recente que tem nome.
        var comNome = lista.filter(function (c) { return t.ids.indexOf(c.id) !== -1 && c.nome; })
          .reduce(function (m, c) { return (!m || maisRecente(c, m)) ? c : m; }, null);
        return {
          nome: comNome ? comNome.nome : '', cnpj: t.cnpj, ctes: t.ctes, porTon: t.valor / t.pesoKg * 1000,
          min: t.min, max: t.max, ultimaEmissao: t.ultimo.emissao, ultimoPorTon: t.ultimo.porTon, ids: t.ids.slice().sort()
        };
      }).sort(function (a, b) { return a.porTon - b.porTon || a.nome.localeCompare(b.nome) || a.cnpj.localeCompare(b.cnpj); });
    });
    return saida;
  }

  // "M2", "M²", "m2." e "M 2" -> "M2": a unidade sem acento, expoente
  // nem pontuacao, so' para COMPARAR (30/12/2026: "M2" e "M²" na mesma
  // nota eram unidades diferentes e a linha "por unidade" sumia).
  function unidadeNormalizada(u) {
    return String(u == null ? '' : u).replace(/\u00B2/g, '2').replace(/\u00B3/g, '3').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  // Peso e frete POR UNIDADE do produto (kg/m² e R$ de frete por m²).
  // So' quando todos os itens da nota tem a MESMA unidade — somar m²
  // com caixa nao e' conta. E' a media da nota: com dois formatos de
  // piso na mesma nota, o mais pesado paga um pouco menos do que
  // deveria e o mais leve um pouco mais (o XML nao traz peso por item).
  // Devolve { un, qtd, kgPorUn (null sem peso), fretePorUn, produtos } ou null.
  function fretePorUnidade(nota, itens, valorNota) {
    var f = freteDaNota(nota, valorNota);
    if (!f || !itens || !itens.length) return null;
    var un = null, chaveUn = null, qtd = 0, produtos = Object.create(null), misturado = false;
    itens.forEach(function (it) {
      var u = String((it && it.un) || '').trim().toUpperCase();
      // "M2", "M²", "m2." e "M 2" sao a mesma unidade: a comparacao e'
      // pela forma sem pontuacao; o que se mostra e' a primeira grafia.
      var cu = unidadeNormalizada(u);
      if (un === null) { un = u; chaveUn = cu; } else if (cu !== chaveUn) misturado = true;
      qtd += toNum(it && it.qtd);
      produtos[String((it && it.codigo) || (it && it.descricao) || '')] = true;
    });
    if (misturado || !un || !(qtd > 0)) return null;
    var pesoKg = 0;
    f.ctes.forEach(function (c) { if (c.pesoKg > pesoKg) pesoKg = c.pesoKg; });
    if (!(pesoKg > 0)) pesoKg = Math.max(0, toNum(nota.pesoBruto));
    return {
      un: un, qtd: qtd,
      kgPorUn: pesoKg > 0 ? pesoKg / qtd : null,
      fretePorUn: f.total / qtd,
      produtos: Object.keys(produtos).length
    };
  }

  // O ICMS de UM CT-e, em texto: "ICMS 12% · R$ 1.242,23", "Simples
  // Nacional, sem ICMS destacado", "ICMS 0% (CST 90)". Vazio quando o
  // script ainda nao gravou o ICMS desse CT-e.
  function textoIcmsFrete(c) {
    if (!c) return '';
    if (c.icmsSimples) return 'Simples Nacional, sem ICMS destacado';
    if (c.icmsAliq == null) return '';
    if (c.icmsAliq > 0) return 'ICMS ' + num(c.icmsAliq) + '%' + (c.icmsValor > 0 ? ' · ' + brl(c.icmsValor) : '');
    return 'ICMS 0%' + (c.icmsCst ? ' (CST ' + c.icmsCst + ')' : '');
  }

  // "47.988.390 JOSE ANSELMO NETO PEREIRA" -> "JOSE ANSELMO". O nome de
  // MEI vem com a raiz do CNPJ na frente; no selo cabem duas palavras.
  function nomeCurtoTransportadora(nome) {
    var limpo = String(nome || '').replace(/^\s*\d{2}\.?\d{3}\.?\d{3}\s+/, '').replace(/\s+/g, ' ').trim();
    if (!limpo) return '';
    var curto = limpo.split(' ').slice(0, 2).join(' ');
    return curto.length > 20 ? curto.slice(0, 19) + '…' : curto;
  }

  // Selo de uma linha: "🚚 TF TRANSPORTES · R$ 5.079,20 · 11,29%".
  // opcoes: { classe: classes CSS do selo na pagina, valorNota }
  function seloFrete(nota, opcoes) {
    var o = opcoes || {};
    var f = freteDaNota(nota, o.valorNota);
    if (!f) return '';
    var nomes = [];
    f.ctes.forEach(function (c) {
      var n = nomeCurtoTransportadora(c.transportadora);
      if (n && nomes.indexOf(n) === -1) nomes.push(n);
    });
    var quem = nomes.length === 1 ? nomes[0] : (nomes.length > 1 ? nomes.length + ' transportadoras' : '');
    var dica = f.ctes.map(function (c) {
      var icms = textoIcmsFrete(c);
      return 'CT-e ' + (c.numero || '-') + ' · ' + (c.transportadora || 'transportadora não informada') + ' · ' + brl(c.valor) +
        (c.rota ? ' · ' + c.rota : '') +
        (c.porTon != null ? ' · ' + brl(c.porTon) + '/t' : '') +
        (icms ? ' · ' + icms : '');
    }).join(' | ');
    return '<span class="' + escapeHtml(o.classe || 'badge') + ' selo-frete" title="' + escapeHtml('Frete: ' + dica) + '">🚚 ' +
      (quem ? escapeHtml(quem) + ' · ' : '') + brl(f.total) +
      (f.pct != null ? ' · ' + num(f.pct, 2) + '%' : '') + '</span>';
  }

  // Quadro do frete para a area aberta da nota (acima dos itens).
  // opcoes: { valorNota, itens (itens da nota: liga a linha "por
  //           unidade"), rotas (saida de rotasDeFrete: liga a lista de
  //           transportadoras de cada rota, que abre e fecha) }
  function linhaFrete(nota, opcoes) {
    var o = opcoes || {};
    var f = freteDaNota(nota, o.valorNota);
    if (!f) return '';
    var html = '<div class="frete-nota" style="margin-bottom:10px; font-family:var(--font-mono); font-size:12px;">' +
      '<strong>Frete (CT-e): ' + brl(f.total) + '</strong>' +
      (f.pct != null ? ' · ' + num(f.pct, 2) + '% sobre a nota (' + brl(f.base) + ')' : '');
    f.ctes.forEach(function (c) {
      html += '<br>🚚 ' + escapeHtml(c.transportadora || 'Transportadora não informada') +
        ' · CT-e ' + escapeHtml(c.numero || '-') +
        (c.emissao ? ' · ' + fmtData(c.emissao) : '') +
        (c.rota ? ' · ' + escapeHtml(c.rota) : '') +
        (f.ctes.length > 1 ? ' · ' + brl(c.valor) : '') +
        // Sem o valor do CT-e inteiro gravado, a frase nao cita valor
        // (antes saia "no CT-e de R$ 0,00").
        (c.notas > 1 ? ' · parte desta nota ' + (c.valorCte > 0 ? 'no CT-e de ' + brl(c.valorCte) + ', ' : 'no CT-e, ') + 'rateado ' +
          (c.rateio === 'peso' ? 'por peso ' : (c.rateio === 'valor' ? 'pelo valor ' : '')) + 'entre ' + c.notas + ' notas' : '') +
        (c.porTon != null ? ' · <strong>' + brl(c.porTon) + '/t</strong> (' + num(c.pesoCteKg, 0) + ' kg' +
          (c.notas > 1 && c.pesoKg > 0 ? ', ' + num(c.pesoKg, 0) + ' kg desta nota' : '') + ')' : '');
      var icms = textoIcmsFrete(c);
      if (icms) html += ' · ' + escapeHtml(icms);
    });

    var porUn = fretePorUnidade(nota, o.itens, o.valorNota);
    if (porUn) {
      html += '<br>Por ' + escapeHtml(porUn.un) + (porUn.produtos > 1 ? ', na média da nota' : '') + ': ' +
        (porUn.kgPorUn != null ? '<strong>' + num(porUn.kgPorUn, 2) + ' kg</strong> · ' : '') +
        '<strong>' + brl(porUn.fretePorUn) + '</strong> de frete' +
        ' <span style="color:var(--ink-soft);">(' + num(porUn.qtd, 2) + ' ' + escapeHtml(porUn.un) + ')</span>';
    }

    // Quem mais faz cada rota desta nota, e a que preco por tonelada.
    var rotasVistas = {};
    f.ctes.forEach(function (c) {
      var lista = c.rota && o.rotas && o.rotas[c.rota];
      if (!lista || !lista.length || rotasVistas[c.rota]) return;
      rotasVistas[c.rota] = true;
      var daNota = {}, ctesDaNota = {};
      f.ctes.forEach(function (x) {
        if (x.rota !== c.rota) return;
        daNota[x.cnpj || normalizarTexto(x.transportadora)] = true;
        ctesDaNota[x.cte] = true;
      });
      html += '<details class="frete-rotas" style="margin-top:6px;"><summary style="cursor:pointer;">' +
        'Transportadoras na rota ' + escapeHtml(c.rota) + ' (' + lista.length + ')</summary>' +
        '<div class="tabela-rolavel"><table class="quote-table" style="margin-top:6px; min-width:560px;"><thead><tr>' +
        '<th scope="col">Transportadora</th><th scope="col">R$/t médio</th><th scope="col">Menor – maior</th>' +
        '<th scope="col">CT-e</th><th scope="col">Último</th></tr></thead><tbody>';
      lista.forEach(function (t) {
        // Pelo proprio CT-e (t.ids) quando a linha o traz — e' o que acha a
        // transportadora que veio sem CNPJ e foi juntada a' linha do CNPJ.
        var desta = !!daNota[t.cnpj || normalizarTexto(t.nome)] || (t.ids || []).some(function (id) { return ctesDaNota[id]; });
        html += '<tr' + (desta ? ' style="font-weight:700;"' : '') + '>' +
          '<td>' + escapeHtml(t.nome || '-') + (desta ? ' ◀ desta nota' : '') + '</td>' +
          '<td>' + brl(t.porTon) + '</td>' +
          '<td>' + (t.ctes > 1 ? brl(t.min) + ' – ' + brl(t.max) : '—') + '</td>' +
          '<td>' + t.ctes + '</td>' +
          '<td>' + (t.ultimaEmissao ? fmtData(t.ultimaEmissao) + ' · ' : '') + brl(t.ultimoPorTon) + '/t</td></tr>';
      });
      html += '</tbody></table></div></details>';
    });
    return html + '</div>';
  }

  /* ============================================================
     9d. DANFE simplificado (documento de conferencia interna)

     Usado por mais de uma pagina (Controle de Notas e a tela NF-e
     Emitidas da Calculadora) — o construtor mora aqui para os dois
     documentos serem UM SO'. E' conferencia, nao documento fiscal:
     o proprio papel diz "SEM VALOR FISCAL".

     Leituras deterministicas que ele faz:
     - UF do emitente: os 2 primeiros digitos da chave de acesso sao
       o codigo IBGE da UF, por definicao do padrao da NF-e;
     - natureza da operacao pelo CFOP: 1o digito = ambito (5 interna /
       6 interestadual / 7 exterior); grupo x.4xx = regime de ST,
       sendo 5405/6404 "ST retida anteriormente" (a nota vem sem
       cobranca e esta' CERTA assim — tratar como "venda com ST"
       geraria alarme falso na checagem cruzada); x.1xx = sem ST.
     Codigo desconhecido devolve null e a tela mostra "—", sem chute.
     ============================================================ */

  var UF_POR_CODIGO = {
    11: 'RO (Rondônia)', 12: 'AC (Acre)', 13: 'AM (Amazonas)', 14: 'RR (Roraima)',
    15: 'PA (Pará)', 16: 'AP (Amapá)', 17: 'TO (Tocantins)', 21: 'MA (Maranhão)',
    22: 'PI (Piauí)', 23: 'CE (Ceará)', 24: 'RN (Rio Grande do Norte)', 25: 'PB (Paraíba)',
    26: 'PE (Pernambuco)', 27: 'AL (Alagoas)', 28: 'SE (Sergipe)', 29: 'BA (Bahia)',
    31: 'MG (Minas Gerais)', 32: 'ES (Espírito Santo)', 33: 'RJ (Rio de Janeiro)',
    35: 'SP (São Paulo)', 41: 'PR (Paraná)', 42: 'SC (Santa Catarina)',
    43: 'RS (Rio Grande do Sul)', 50: 'MS (Mato Grosso do Sul)', 51: 'MT (Mato Grosso)',
    52: 'GO (Goiás)', 53: 'DF (Distrito Federal)'
  };

  function ufDaChave(chave) {
    if (!/^\d{44}$/.test(String(chave || ''))) return null;
    return UF_POR_CODIGO[Number(String(chave).substring(0, 2))] || null;
  }

  function classificarCfop(cfop) {
    var c = String(cfop == null ? '' : cfop).replace(/\D/g, '');
    if (c.length !== 4) return null;
    var ambito = { 5: 'interna (mesmo estado do fornecedor)', 6: 'interestadual', 7: 'exterior' }[Number(c.charAt(0))] || null;
    if (!ambito) return null;
    var st = null;
    if (c.charAt(1) === '4') {
      st = (c === '5405' || c === '6404') ? 'ST retida anteriormente (sem cobrança nesta nota)' : 'venda com ST';
    } else if (c.charAt(1) === '1') {
      st = 'venda sem ST';
    }
    return { ambito: ambito, st: st };
  }

  function fmtCnpj14(v) {
    var d = String(v == null ? '' : v).replace(/\D/g, '');
    return d.length === 14
      ? d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
      : (d || '—');
  }

  // ctx: { chave, numero, serie, dataEmissao, valorTotal, nomeEmitente,
  //   cnpjEmitente, ehNfse, cancelada, canceladaEm, rotuloInterno,
  //   itens (dados de itensNotas | {carregando} | {erro} | {semItens}),
  //   duplicatas (lista | null = carregando),
  //   msgSemDuplicatas, origem ('Controle de Notas' | ...) }
  //
  // A tabela de itens do DANFE sai SEM PIS+COFINS e SEM o CST do ICMS
  // (pedido de 08/08/2026): quem confere o documento olha valores e
  // ST; esses dois eram ruido aqui — e continuam nas telas de itens.
  function htmlDanfe(ctx) {
    var chaveEspacada = escapeHtml(String(ctx.chave || '').replace(/(\d{4})(?=\d)/g, '$1 '));
    var dados = ctx.itens;

    var html = '<div class="danfe-titulo"><span>DANFE simplificado — conferência interna</span>' +
      '<span class="sem-valor">SEM VALOR FISCAL</span></div>';

    if (ctx.cancelada) {
      html += '<div class="danfe-cancelada">NOTA CANCELADA' +
        (ctx.canceladaEm ? ' EM ' + fmtData(ctx.canceladaEm) : '') + '</div>';
    }

    html += '<div class="danfe-secao">Nota</div><div class="danfe-grade">' +
      '<div class="danfe-campo"><span class="rotulo">Número</span><span class="valor">' + escapeHtml(ctx.numero || '—') + '</span></div>' +
      '<div class="danfe-campo"><span class="rotulo">Série</span><span class="valor">' + escapeHtml(ctx.serie || '—') + '</span></div>' +
      '<div class="danfe-campo"><span class="rotulo">Emissão</span><span class="valor">' + fmtData(ctx.dataEmissao) + '</span></div>' +
      (ctx.ehNfse ? '<div class="danfe-campo"><span class="rotulo">Tipo</span><span class="valor">NFS-e (serviço)</span></div>' : '') +
      '</div>';

    // Documento reproduz o XML: a RAZAO SOCIAL crua e' o correto aqui
    // (o DANFE nao conhece nossos apelidos). A regra da Vetrus nao se
    // perde: quando o rotulo interno diverge, ele aparece ao lado.
    var razaoSocial = String(ctx.nomeEmitente || '—');
    html += '<div class="danfe-secao">Emitente</div><div class="danfe-grade">' +
      '<div class="danfe-campo"><span class="rotulo">Razão social</span><span class="valor">' + escapeHtml(razaoSocial) + '</span></div>' +
      '<div class="danfe-campo"><span class="rotulo">CNPJ</span><span class="valor">' + fmtCnpj14(ctx.cnpjEmitente) + '</span></div>' +
      '<div class="danfe-campo"><span class="rotulo">UF de origem</span><span class="valor">' +
        escapeHtml(ufDaChave(ctx.chave) || '—') + '</span></div>' +
      (ctx.rotuloInterno && ctx.rotuloInterno !== razaoSocial
        ? '<div class="danfe-campo"><span class="rotulo">No app</span><span class="valor">' + escapeHtml(ctx.rotuloInterno) + '</span></div>'
        : '') +
      '</div>';

    html += '<div class="danfe-secao">Chave de acesso</div>' +
      '<div class="danfe-chave">' + chaveEspacada + '</div>';

    // Natureza da operacao pelo CFOP dos itens + checagem cruzada com
    // o valor de ST. "ST retida anteriormente" fica FORA da checagem:
    // nota de substituido legitimamente vem sem vST.
    if (dados && (dados.itens || []).length) {
      var porCfop = Object.create(null);
      dados.itens.forEach(function (it) {
        var c = String(it.cfop == null ? '' : it.cfop).replace(/\D/g, '');
        porCfop[c] = (porCfop[c] || 0) + 1;
      });
      html += '<div class="danfe-secao">Natureza da operação (pelo CFOP)</div>';
      Object.keys(porCfop).sort().forEach(function (c) {
        var cl = classificarCfop(c);
        var rotulo = cl ? [cl.ambito, cl.st].filter(Boolean).join(' · ') : 'CFOP fora do padrão';
        html += '<div style="padding:2px 0;">CFOP <strong>' + escapeHtml(c || '—') + '</strong> — ' +
          escapeHtml(rotulo) + ' <span style="color:var(--ink-soft); font-family:var(--font-mono); font-size:11px;">(' +
          porCfop[c] + (porCfop[c] === 1 ? ' item' : ' itens') + ')</span></div>';
      });
      var temVendaComSt = dados.itens.some(function (it) {
        var cl = classificarCfop(it.cfop);
        return cl && cl.st === 'venda com ST';
      });
      var stNota = dados.stTotal || 0;
      if (temVendaComSt && !(stNota > 0)) {
        html += '<div style="padding:2px 0; color:var(--loss);">⚠ o CFOP indica venda com ST, mas a nota veio sem valor de ST — confira.</div>';
      } else if (!temVendaComSt && stNota > 0) {
        html += '<div style="padding:2px 0; color:var(--loss);">⚠ há valor de ST na nota, mas nenhum item tem CFOP de venda com ST — confira.</div>';
      }
    }

    html += '<div class="danfe-secao">Produtos (NCM / CFOP / impostos por item)</div>';
    if (!dados || dados.carregando) {
      html += '<p class="nota-explicativa">Carregando itens...</p>';
    } else if (dados.erro) {
      html += '<p class="nota-explicativa" style="color:var(--loss);">Erro ao carregar os itens: ' + escapeHtml(dados.erro) + '</p>';
    } else if (dados.semItens || !(dados.itens || []).length) {
      html += '<p class="nota-explicativa">Itens não disponíveis para esta nota — o detalhamento por produto ' +
        '(CFOP, NCM, ST por item) cobre as notas dos últimos 60 dias. Os totais abaixo continuam valendo.</p>';
    } else {
      html += tabelaItensNota(dados, { semCst: true, larguraMinima: '760px' });
    }

    // ST sempre presente nos totais: zero e' resposta, campo sumido e'
    // duvida. Destaque so' quando ha' cobranca de verdade.
    var st = (dados && dados.stTotal) || 0;
    html += '<div class="danfe-totais">' +
      (dados && dados.valorProdutos != null
        ? '<div class="danfe-campo"><span class="rotulo">Valor dos produtos</span><span class="valor">' + brl(dados.valorProdutos) + '</span></div>'
        : '') +
      '<div class="danfe-campo"><span class="rotulo">Total de ICMS-ST</span><span class="valor' +
        (st > 0 ? ' danfe-st-destaque' : '') + '">' + brl(st) + '</span></div>' +
      '<div class="danfe-campo"><span class="rotulo">Valor total da nota</span><span class="valor">' + brl(ctx.valorTotal || 0) + '</span></div>' +
      '</div>';

    html += '<div class="danfe-secao">Duplicatas / vencimentos</div>';
    if (ctx.duplicatas === null) {
      html += '<p class="nota-explicativa">Carregando duplicatas...</p>';
    } else if ((ctx.duplicatas || []).length) {
      html += tabelaVencimentos(ctx.duplicatas, { dataEmissao: ctx.dataEmissao || '' });
    } else {
      html += '<p class="nota-explicativa">' + escapeHtml(ctx.msgSemDuplicatas || 'Nenhuma duplicata registrada.') + '</p>';
    }

    html += '<div class="danfe-rodape">Gerado' + (ctx.origem ? ' pelo ' + escapeHtml(ctx.origem) : '') + ' em ' +
      fmtData(hojeISO()) + ' ' + horaAgora() + ' · dados da importação do XML (nota emitida contra a empresa) · ' +
      'documento de conferência — não substitui o DANFE do emitente.</div>';
    return html;
  }

  /* ============================================================
     Linhas posicionadas de PDF (camada de texto do pdf.js)

     A ORDEM SEQUENCIAL dos itens de getTextContent() mente: o PDF
     pode desenhar uma coluna inteira num ponto do content stream e
     o resto da tabela em outro (o DDA do Bradesco faz isso com a
     coluna "Situação"). A unica verdade e' a POSICAO — por isso
     tudo aqui se ancora em x/y e nada na ordem de leitura.

     Nasceu dentro do parsePdfFornecedor do index.html (cotacao) e
     foi promovida para ca' quando a conferencia de DDA precisou da
     mesma tecnica. As duas telas mudam so' na interpretacao das
     linhas; o agrupamento e' este, unico.
     ============================================================ */

  // itens: [{texto, x, y}] de UMA pagina (o y reinicia a cada pagina,
  // entao misturar paginas aqui colaria o rodape de uma no topo da
  // outra). Devolve linhas de cima para baixo, cada uma com celulas
  // da esquerda para a direita: [{y, celulas: [{texto, x}]}].
  function linhasDePdf(itens, opcoes) {
    opcoes = opcoes || {};
    // Tolerancias herdadas da cotacao, que le PDF de fornecedor em
    // producao: 3pt de folga vertical (meia altura de linha) e 12pt
    // de vao horizontal para separar celulas. A largura de caractere
    // e' uma estimativa (Helvetica ~4pt no corpo usado) — serve para
    // medir o VAO entre itens, nao para alinhar nada.
    var tolY = opcoes.tolY == null ? 3 : opcoes.tolY;
    var gapCelula = opcoes.gapCelula == null ? 12 : opcoes.gapCelula;
    var larguraChar = opcoes.larguraChar == null ? 4 : opcoes.larguraChar;

    var uteis = (itens || [])
      .filter(function (it) { return it && it.texto && String(it.texto).trim() !== ''; })
      .slice()
      .sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); });

    // Agrupa em linhas: um item entra na linha corrente se o y dele
    // esta' a menos de tolY do PRIMEIRO item dela (ancora fixa; media
    // movel deixaria a linha "escorregar" linha abaixo em PDFs com
    // itens levemente desalinhados).
    var grupos = [];
    var atual = [], yAtual = null;
    uteis.forEach(function (it) {
      if (yAtual === null || Math.abs(it.y - yAtual) <= tolY) {
        atual.push(it);
        if (yAtual === null) yAtual = it.y;
      } else {
        grupos.push(atual);
        atual = [it];
        yAtual = it.y;
      }
    });
    if (atual.length) grupos.push(atual);

    // Dentro da linha, quebra em celulas onde o vao horizontal passa
    // de gapCelula; itens proximos se juntam com espaco (ex.: "R$" e
    // "33.383,97" viram a celula "R$ 33.383,97").
    return grupos.map(function (linha) {
      linha.sort(function (a, b) { return a.x - b.x; });
      var celulas = [];
      var texto = String(linha[0].texto);
      var xCelula = linha[0].x;
      var fimAnterior = linha[0].x + texto.length * larguraChar;
      for (var i = 1; i < linha.length; i++) {
        var t = String(linha[i].texto);
        var gap = linha[i].x - fimAnterior;
        if (gap > gapCelula) {
          celulas.push({ texto: texto.trim(), x: xCelula });
          texto = t;
          xCelula = linha[i].x;
        } else {
          texto += ' ' + t;
        }
        fimAnterior = linha[i].x + t.length * larguraChar;
      }
      celulas.push({ texto: texto.trim(), x: xCelula });
      return {
        y: linha[0].y,
        celulas: celulas.filter(function (c) { return c.texto !== ''; })
      };
    }).filter(function (l) { return l.celulas.length > 0; });
  }

  /* ============================================================
     9d-bis. Busca com varios termos (pedido de 03/10/2026)

     O campo de busca continua sendo o MESMO <input>: digitar filtra
     na hora, como sempre. Enter transforma o que foi digitado numa
     etiqueta e libera o campo para o proximo termo; o resultado e' a
     UNIAO — aparece o que casar com QUALQUER etiqueta (ou com o texto
     ainda em digitacao). Backspace no campo vazio tira a ultima.

     Cada tela continua decidindo o que e' "casar"; daqui so' sai a
     lista de termos, ja' normalizados.
     ============================================================ */

  function termosDaBusca(input) {
    if (!input) return [];
    var ts = (input._chips || []).slice();
    var vivo = String(input.value || '').trim();
    if (vivo) ts.push(vivo);
    return ts.map(function (t) { return normalizarTexto(t).trim(); }).filter(Boolean);
  }

  function buscaComChips(input) {
    if (!input || input._chips) return;
    input._chips = [];
    // DOM de teste (ou pagina sem o campo no lugar): sem etiqueta
    // desenhada, mas termosDaBusca continua valendo com o texto vivo.
    if (!input.parentNode || typeof document === 'undefined' || !input.addEventListener) return;

    var caixa = document.createElement('span');
    caixa.className = 'campo-chips';
    var lista = document.createElement('span');
    lista.className = 'chips-lista';
    if (input.style && input.style.display === 'none') caixa.style.display = 'none';
    input.parentNode.insertBefore(caixa, input);
    caixa.appendChild(lista);
    caixa.appendChild(input);
    if (input.style) input.style.display = '';
    input._caixaChips = caixa;
    input.title = 'Digite e pressione Enter para somar mais um termo à busca';

    function avisar() {
      // As telas ja' escutam 'input' para refiltrar: o mesmo evento serve.
      if (typeof Event === 'function') input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    function desenhar() {
      lista.innerHTML = '';
      input._chips.forEach(function (t, i) {
        var chip = document.createElement('span');
        chip.className = 'chip-termo';
        var txt = document.createElement('span');
        txt.textContent = t;
        var x = document.createElement('button');
        x.type = 'button';
        x.textContent = '×';
        x.setAttribute('aria-label', 'Remover o termo ' + t);
        x.addEventListener('click', function () { input._chips.splice(i, 1); desenhar(); avisar(); input.focus(); });
        chip.appendChild(txt); chip.appendChild(x); lista.appendChild(chip);
      });
    }
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        var v = input.value.trim();
        if (!v) return;
        var ja = input._chips.map(normalizarTexto).indexOf(normalizarTexto(v)) !== -1;
        if (!ja) input._chips.push(v);
        input.value = '';
        desenhar(); avisar();
      } else if (ev.key === 'Backspace' && input.value === '' && input._chips.length) {
        input._chips.pop();
        desenhar(); avisar();
      }
    });
  }

  // Mostrar/esconder o campo junto com as etiquetas dele.
  function mostrarBusca(input, visivel) {
    if (!input) return;
    var alvo = input._caixaChips || input;
    alvo.style.display = visivel ? '' : 'none';
  }

  /* ============================================================
     9d-ter. Leitura economica — cache do navegador (05/10/2026)

     O Firestore cobra por documento LIDO NO SERVIDOR. Com o cache
     local ligado (enablePersistence), um get() comum ainda vai ao
     servidor e paga a colecao inteira toda vez. Aqui ha' dois jeitos
     de pagar so' pelo que mudou, e os dois tem a MESMA regra de
     seguranca: na duvida, leitura completa. Cache vazio, cache menor
     do que deveria, navegador sem cache, primeiro acesso do dia (ou
     da semana) — tudo isso cai no get() inteiro de sempre. O que se
     arrisca e' ver um dado de outra maquina com atraso, nunca perder
     dado.

     1. lerComDelta — colecao em que TODA gravacao carimba um campo
        com a hora do servidor (produtos: atualizadoEm; concorrentes:
        data). Le o cache e busca no servidor so' o que tem carimbo
        mais novo que o ultimo visto. Exclusao feita em outra maquina
        nao tem carimbo: quem exclui avisa por um contador (`versao`)
        e, de qualquer jeito, a primeira leitura de cada dia e' inteira.

     2. lerFaixaComCache — colecao consultada por DATA que nao tem
        carimbo de alteracao (notas, duplicatas — gravadas pelo Apps
        Script). O passado quase nao muda: vem do cache. Os ultimos
        dias (a partir de `corte`) vem do servidor. E a cada
        `diasCompleta` dias a faixa inteira e' relida.

     O que fica guardado no localStorage e' so' o controle (dia, total
     de documentos, ultimo carimbo) — os documentos moram no cache do
     proprio Firestore.
     ============================================================ */

  var FOLGA_DELTA_MS = 5 * 60 * 1000; // gravacoes quase simultaneas ao ultimo carimbo visto

  function armazenamentoPadrao() {
    try { return global.localStorage || null; } catch (e) { return null; }
  }
  function lerMetaLeitura(chave, arm) {
    try { var t = arm && arm.getItem(chave); return t ? JSON.parse(t) : null; } catch (e) { return null; }
  }
  function gravarMetaLeitura(chave, meta, arm) {
    try { if (arm) arm.setItem(chave, JSON.stringify(meta)); } catch (e) { /* sem controle = proxima leitura completa */ }
  }
  // Apaga o controle: a proxima leitura daquela chave e' completa.
  function esquecerLeitura(chave, arm) {
    arm = arm === undefined ? armazenamentoPadrao() : arm;
    try { if (arm) arm.removeItem(chave); } catch (e) { /* idem */ }
  }
  // Ajusta o controle depois de uma mudanca feita AQUI (ex.: excluir um
  // documento: um a menos na conta, versao um a mais), para a propria
  // maquina nao pagar uma leitura completa por causa do que ela fez.
  function ajustarLeitura(chave, ajuste, arm) {
    arm = arm === undefined ? armazenamentoPadrao() : arm;
    var meta = lerMetaLeitura(chave, arm);
    if (!meta) return;
    ajuste(meta);
    gravarMetaLeitura(chave, meta, arm);
  }

  function listaDeDocs(snap) {
    var l = [];
    snap.forEach(function (d) { l.push(d); });
    return l;
  }
  function veioDoCache(snap) {
    return !!(snap && snap.metadata && snap.metadata.fromCache);
  }
  function carimboMaximo(docs, campo) {
    var max = 0;
    docs.forEach(function (d) {
      var v = d.data()[campo];
      var ms = v && v.toMillis ? v.toMillis() : 0;
      if (ms > max) max = ms;
    });
    return max;
  }

  // o: { consulta, campo, chave, hoje, versao?, delta?, aceita?,
  //      armazenamento?, deMillis? }
  //   consulta — o que se leria inteiro (colecao ou query); delta — a
  //   base da consulta "mais novo que" (padrao: a propria consulta; use
  //   a colecao pura quando a consulta ja' tem outra desigualdade);
  //   aceita(doc) — filtra o que veio no delta.
  // Devolve { docs, modo: 'completa'|'delta', motivo, lidasNoServidor }.
  function lerComDelta(o) {
    var arm = o.armazenamento === undefined ? armazenamentoPadrao() : o.armazenamento;
    var versao = o.versao == null ? null : o.versao;
    var deMillis = o.deMillis || function (ms) { return global.firebase.firestore.Timestamp.fromMillis(ms); };
    var meta = lerMetaLeitura(o.chave, arm);

    function completa(motivo) {
      return o.consulta.get().then(function (snap) {
        var docs = listaDeDocs(snap);
        // Sem rede o get() cai no cache (fromCache): o que veio nao e' a
        // colecao inteira, e guardar o controle assim esconderia para o
        // resto do dia tudo que nao estava no cache.
        if (!veioDoCache(snap)) {
          gravarMetaLeitura(o.chave, { dia: o.hoje, versao: versao, ultima: carimboMaximo(docs, o.campo), qtd: docs.length }, arm);
        }
        return { docs: docs, modo: 'completa', motivo: motivo, lidasNoServidor: docs.length };
      });
    }

    if (!meta) return completa('primeira leitura neste navegador');
    if (meta.dia !== o.hoje) return completa('renovação diária');
    if (meta.versao !== versao) return completa('houve exclusão em outra máquina');

    return o.consulta.get({ source: 'cache' }).then(function (cache) {
      var emCache = listaDeDocs(cache);
      if (emCache.length < meta.qtd) return completa('cache do navegador incompleto');
      var desde = deMillis(Math.max(0, (meta.ultima || 0) - FOLGA_DELTA_MS));
      return (o.delta || o.consulta).where(o.campo, '>', desde).get().then(function (delta) {
        var porId = new Map();
        emCache.forEach(function (d) { porId.set(d.id, d); });
        var novos = listaDeDocs(delta);
        // O que veio no delta e NAO e' mais aceito sai da resposta: a
        // versao que esta' no cache e' a velha (antes ele so' deixava de
        // entrar em `aceitos` e a copia antiga continuava na lista).
        novos.forEach(function (d) {
          if (!o.aceita || o.aceita(d)) porId.set(d.id, d);
          else porId.delete(d.id);
        });
        var docs = Array.from(porId.values());
        // So' resposta do SERVIDOR avanca o controle: sem rede o delta
        // vem do cache, e marcar "ja' vi ate' aqui" esconderia o que
        // mudou nesse intervalo.
        if (!veioDoCache(delta)) {
          gravarMetaLeitura(o.chave, {
            dia: meta.dia, versao: versao,
            ultima: Math.max(meta.ultima || 0, carimboMaximo(novos, o.campo)), qtd: docs.length
          }, arm);
        }
        return { docs: docs, modo: 'delta', motivo: null, lidasNoServidor: novos.length };
      });
    }, function () { return completa('cache do navegador indisponível'); });
  }

  // o: { col, campo, ini, fim?, corte, chave, hoje, diasCompleta?,
  //      forcar?, armazenamento? } — datas em 'aaaa-mm-dd'.
  // Devolve { docs, modo: 'completa'|'parcial', motivo, lidasNoServidor }.
  function lerFaixaComCache(o) {
    var arm = o.armazenamento === undefined ? armazenamentoPadrao() : o.armazenamento;
    var fim = o.fim == null ? null : o.fim;
    var dias = o.diasCompleta || 7;
    var meta = lerMetaLeitura(o.chave, arm);

    function faixa(de, ate, exclusivo) {
      var q = o.col.where(o.campo, '>=', de);
      if (ate != null) q = q.where(o.campo, exclusivo ? '<' : '<=', ate);
      return q;
    }
    function completa(motivo) {
      return faixa(o.ini, fim).get().then(function (snap) {
        var docs = listaDeDocs(snap);
        if (!veioDoCache(snap)) {
          gravarMetaLeitura(o.chave, { dia: o.hoje, ini: o.ini, fim: fim, qtd: docs.length }, arm);
        }
        return { docs: docs, modo: 'completa', motivo: motivo, lidasNoServidor: docs.length };
      });
    }

    if (o.forcar) return completa('recarga pedida');
    if (!meta) return completa('primeira leitura neste navegador');
    if (meta.ini !== o.ini || meta.fim !== fim) return completa('período diferente do guardado');
    var idade = diasEntre(meta.dia, o.hoje);
    if (!(idade >= 0) || idade >= dias) return completa('renovação a cada ' + dias + ' dias');
    if (!(o.corte > o.ini)) return completa('período curto demais para dividir');

    // Servidor PRIMEIRO, cache depois. O cache e' lido na faixa INTEIRA
    // e o servidor manda na parte recente: documento que o cache tem
    // com data recente mas o servidor nao devolveu mudou de faixa (data
    // prorrogada OU corrigida para tras) ou foi apagado — a versao do
    // cache e' velha e fica de fora; se ele ainda existir com data
    // antiga, e' a leitura completa (a cada 7 dias) que o traz de volta.
    var temRecente = fim == null || o.corte <= fim;
    var recentes = temRecente ? faixa(o.corte, fim).get() : Promise.resolve(null);
    return recentes.then(function (rec) {
      if (rec && veioDoCache(rec)) return completa('sem conexão com o servidor');
      return faixa(o.ini, fim).get({ source: 'cache' }).then(function (ant) {
        var porId = new Map();
        var doServidor = rec ? listaDeDocs(rec) : [];
        var idsServidor = new Set(doServidor.map(function (d) { return d.id; }));
        listaDeDocs(ant).forEach(function (d) {
          var valor = d.get ? d.get(o.campo) : d.data()[o.campo];
          var recente = temRecente && valor != null && valor >= o.corte;
          if (!recente || idsServidor.has(d.id)) porId.set(d.id, d);
        });
        doServidor.forEach(function (d) { porId.set(d.id, d); });
        if (porId.size < meta.qtd) return completa('cache do navegador incompleto');
        // O total guardado acompanha o que a leitura parcial viu: sem
        // isto ele ficava o da ultima leitura completa, e o documento
        // que entrou na janela nesse meio nao contava na conferencia.
        if (porId.size !== meta.qtd) {
          gravarMetaLeitura(o.chave, { dia: meta.dia, ini: meta.ini, fim: meta.fim, qtd: porId.size }, arm);
        }
        return { docs: Array.from(porId.values()), modo: 'parcial', motivo: null, lidasNoServidor: doServidor.length };
      }, function () { return completa('cache do navegador indisponível'); });
    });
  }

  // 3. itensQueFaltam — NF-e Emitidas da Calculadora. O ESTADO das
  //    notas (colecao "notas") fica numa escuta ao vivo; os ITENS
  //    (itensNotas, que nao mudam depois de gravados) vem de
  //    lerFaixaComCache. Nota que aparece na escuta sem os itens
  //    carregados — XML que acabou de chegar, ou que chegou com atraso
  //    maior que a faixa lida no servidor — tem os itens buscados um a
  //    um. Aqui so' se decide QUAIS buscar (puro; quem le e' a pagina).
  //
  //    tentativas: { chave: { n, em } } — o documento de itens pode
  //    nascer segundos depois do da nota, entao uma chave sem itens e'
  //    tentada de novo apos `espera`, ate' `maxTentativas`. `limite`
  //    trava o total de chaves buscadas na sessao: se a suposicao
  //    "toda nota emitida tem itens" falhar, o custo fica pequeno.
  // o: { agora, corte?, limite?, maxTentativas?, espera? }
  function itensQueFaltam(infoPorChave, chavesComItens, tentativas, o) {
    o = o || {};
    var limite = o.limite == null ? 60 : o.limite;
    var maxTentativas = o.maxTentativas || 3;
    var espera = o.espera == null ? 60000 : o.espera;
    var agora = o.agora || 0;
    var vagas = limite - Object.keys(tentativas).length;

    var candidatas = Object.keys(infoPorChave).filter(function (ch) {
      var n = infoPorChave[ch];
      if (!n || n.emitida !== true || n.tipo === 'nfse') return false;
      if (o.corte && (n.dataEmissao || '') < o.corte) return false;
      return !chavesComItens.has(ch);
    });
    // As mais novas primeiro: se o limite cortar, corta o que e' antigo.
    candidatas.sort(function (a, b) {
      return (infoPorChave[b].dataEmissao || '').localeCompare(infoPorChave[a].dataEmissao || '');
    });

    var faltam = [];
    candidatas.forEach(function (ch) {
      var t = tentativas[ch];
      if (t) {
        if (t.n < maxTentativas && agora - t.em >= espera) faltam.push(ch);
        return;
      }
      if (vagas > 0) { vagas--; faltam.push(ch); }
    });
    return faltam;
  }

  /* ============================================================
     9d-quater. Carimbo de alteracao em notas e duplicatas (06/10/2026)

     Toda gravacao em `notas` e `duplicatas` marca `alteradoEm` com a
     hora do servidor — o Apps Script (updateTransforms) e os apps
     (gravarCarimbado). Com isso a tela guarda a base no cache do
     navegador e ESCUTA AO VIVO so' o que tem carimbo mais novo: fica
     em tempo real pagando pelo que mudou, nao pela janela inteira.

     Quem liga a leitura por carimbo e' o documento config/notasSync
     ({ carimbo: true }), gravado pela funcao ligarLeituraPorCarimbo do
     Apps Script — so' depois de as regras e o script novos estarem no
     ar. Desligado, as telas leem exatamente como antes.
     ============================================================ */

  var CAMPO_CARIMBO = 'alteradoEm';
  // Preferencia da sessao. Enquanto as regras antigas estiverem no ar,
  // elas recusam o campo novo: a gravacao e' refeita sem ele e a sessao
  // passa a gravar sem. Com as regras novas (que EXIGEM o carimbo) e' o
  // contrario. Assim o app funciona antes e depois da publicacao das
  // regras, sem depender da ordem.
  var carimboAceito = true;
  // Quem esta' lendo por carimbo precisa saber quando as regras o
  // recusam: sem carimbo, a gravacao feita AQUI nao voltaria pela
  // escuta — a tela tem de voltar para a leitura inteira.
  var ouvintesDeRecusa = [];
  function aoRecusarCarimbo(fn) { ouvintesDeRecusa.push(fn); }

  // fn(carimbar) faz a gravacao e devolve a Promise; carimbar(campos)
  // devolve os campos com (ou sem) o carimbo. Use para TODA gravacao em
  // notas/duplicatas — um teste trava isso.
  function gravarCarimbado(fn) {
    function tentar(com) {
      var usou = false;
      var p;
      try {
        p = fn(function (campos) {
          usou = true;
          if (!com) return campos;
          var c = Object.assign({}, campos);
          c[CAMPO_CARIMBO] = global.firebase.firestore.FieldValue.serverTimestamp();
          return c;
        });
      } catch (e) { p = Promise.reject(e); }
      return { promessa: Promise.resolve(p), usou: function () { return usou; } };
    }
    var primeira = carimboAceito;
    var t = tentar(primeira);
    return t.promessa.catch(function (e) {
      // Sem carimbo na gravacao, tentar "do outro jeito" seria repetir a mesma coisa.
      if (!ehPermissaoNegada(e) || !t.usou()) throw e;
      return tentar(!primeira).promessa.then(function (r) {
        carimboAceito = !primeira;
        if (!carimboAceito) ouvintesDeRecusa.forEach(function (f) { try { f(); } catch (x) { console.error(x); } });
        return r;
      }, function () { throw e; });
    });
  }

  // Le config/notasSync. Devolve { exclusoes } quando a leitura por
  // carimbo esta' ligada, null quando nao (ou quando nao deu para saber).
  function lerSincNotas(db) {
    if (!carimboAceito) return Promise.resolve(null); // as regras no ar ainda nao aceitam o carimbo
    return db.collection('config').doc('notasSync').get().then(function (d) {
      var x = d && d.exists ? d.data() : null;
      return (x && x.carimbo === true) ? { exclusoes: Number(x.exclusoes) || 0 } : null;
    }).catch(function (e) {
      // "Nao deu para saber" e' diferente de "desligado": quem chama abre
      // a escuta inteira, mas NAO apaga o controle guardado — uma
      // oscilacao de rede nao pode custar uma leitura completa a mais.
      console.error('Nao foi possivel ler config/notasSync:', e);
      return undefined;
    });
  }

  // escutarComDelta — a versao AO VIVO do lerComDelta.
  //
  // o: { consultas, delta, campo, chave, hoje, versao?, aceita,
  //      aoReceber, aoFalhar, armazenamento?, deMillis? }
  //   consultas — as consultas que se escutaria inteiras; a tela mostra
  //     a UNIAO delas (ex.: notas da janela + canceladas de qualquer epoca);
  //   delta — a colecao pura, base da escuta "carimbo mais novo que";
  //   aceita(dados) — o documento pertence a' uniao das consultas? O que
  //     chega pelo carimbo pode ter saido dela (nota reativada fora da
  //     janela, duplicata sem vencimento que ganhou data antiga);
  //   aoReceber(mudancas, info) — mudancas: [{ id, dados }], dados null
  //     quando o documento saiu; info: { modo, motivo }.
  //
  // Modo "completa": escuta as consultas inteiras, como sempre — primeira
  //   vez do navegador, virada do dia, exclusao em outra maquina (versao),
  //   cache menor do que deveria. Quando todas estao em dia com o
  //   servidor, guarda o controle { dia, versao, ultima, qtd }.
  // Modo "delta": base = as consultas lidas do CACHE; ao vivo = so' a
  //   escuta por carimbo. Nada e' lido do servidor alem do que mudou.
  //
  // Devolve { parar, modo }.
  function escutarComDelta(o) {
    var arm = o.armazenamento === undefined ? armazenamentoPadrao() : o.armazenamento;
    var versao = o.versao == null ? null : o.versao;
    var deMillis = o.deMillis || function (ms) { return global.firebase.firestore.Timestamp.fromMillis(ms); };
    var cancelar = [];
    var parado = false;
    var modo = null;
    var VIVO = { includeMetadataChanges: true }; // avisa quando a escuta fica em dia com o servidor

    function carimboDe(doc) {
      var v = doc.get ? doc.get(o.campo) : doc.data()[o.campo];
      return v && v.toMillis ? v.toMillis() : 0;
    }
    function maiorCarimbo(docs, atual) {
      docs.forEach(function (d) { var ms = carimboDe(d); if (ms > atual) atual = ms; });
      return atual;
    }
    function falha(e) { if (!parado && o.aoFalhar) o.aoFalhar(e); }

    function completa(motivo) {
      modo = 'completa';
      var n = o.consultas.length;
      var mapas = [], chegou = [], emDia = [], varrida = [];
      for (var k = 0; k < n; k++) { mapas.push(new Map()); chegou.push(false); emDia.push(false); varrida.push(false); }
      var ultima = 0;
      var avisou = false;

      function naUniao(id) {
        for (var j = 0; j < n; j++) if (mapas[j].has(id)) return mapas[j].get(id);
        return null;
      }
      function tamanhoDaUniao() {
        var ids = new Set();
        mapas.forEach(function (m) { m.forEach(function (_, id) { ids.add(id); }); });
        return ids.size;
      }

      o.consultas.forEach(function (q, i) {
        cancelar.push(q.onSnapshot(VIVO, function (snap) {
          if (parado) return;
          var mexidos = [];
          snap.docChanges().forEach(function (ch) {
            if (ch.type === 'removed') mapas[i].delete(ch.doc.id);
            else mapas[i].set(ch.doc.id, ch.doc.data());
            mexidos.push(ch.doc);
          });
          chegou[i] = true;
          emDia[i] = !snap.metadata.fromCache;
          if (emDia[i]) {
            // Na primeira vez em dia, o conjunto inteiro; depois, so' o que mudou.
            if (!varrida[i]) { varrida[i] = true; ultima = maiorCarimbo(listaDeDocs(snap), ultima); }
            else ultima = maiorCarimbo(mexidos, ultima);
          }
          if (chegou.indexOf(false) !== -1) return; // a tela so' recebe quando todas chegaram

          if (emDia.indexOf(false) === -1) {
            gravarMetaLeitura(o.chave, { dia: o.hoje, versao: versao, ultima: ultima, qtd: tamanhoDaUniao() }, arm);
          }
          var mudancas;
          if (!avisou) {
            avisou = true;
            var vistos = new Set();
            mudancas = [];
            mapas.forEach(function (m) {
              m.forEach(function (dados, id) {
                if (!vistos.has(id)) { vistos.add(id); mudancas.push({ id: id, dados: dados }); }
              });
            });
          } else {
            // Saiu de uma consulta mas continua em outra: continua na tela.
            mudancas = mexidos.map(function (d) { return { id: d.id, dados: naUniao(d.id) }; });
            if (!mudancas.length) return;
          }
          o.aoReceber(mudancas, { modo: 'completa', motivo: motivo });
        }, falha));
      });
    }

    function delta(meta) {
      Promise.all(o.consultas.map(function (q) { return q.get({ source: 'cache' }); })).then(function (snaps) {
        if (parado) return;
        var uniao = new Map();
        snaps.forEach(function (s) { s.forEach(function (d) { uniao.set(d.id, d.data()); }); });
        if (uniao.size < meta.qtd) { completa('cache do navegador incompleto'); return; }

        modo = 'delta';
        var ultima = meta.ultima || 0;
        var avisou = false;
        var desde = deMillis(Math.max(0, ultima - FOLGA_DELTA_MS));
        function aplicar(id, dados, mudancas) {
          if (dados && o.aceita(dados)) { uniao.set(id, dados); mudancas.push({ id: id, dados: dados }); }
          else if (uniao.has(id)) { uniao.delete(id); mudancas.push({ id: id, dados: null }); }
        }
        cancelar.push(o.delta.where(o.campo, '>', desde).onSnapshot(VIVO, function (snap) {
          if (parado) return;
          var mudancas = [];
          var sumidos = [];
          snap.docChanges().forEach(function (ch) {
            if (ch.type === 'removed') sumidos.push(ch.doc.id);
            else aplicar(ch.doc.id, ch.doc.data(), mudancas);
          });
          // So' a escuta em dia com o servidor garante que NADA mais novo
          // ficou de fora: e' a unica que pode avancar o controle.
          if (!veioDoCache(snap)) {
            ultima = maiorCarimbo(listaDeDocs(snap), ultima);
            gravarMetaLeitura(o.chave, { dia: meta.dia, versao: versao, ultima: ultima, qtd: uniao.size }, arm);
          }
          // "Removido" desta consulta NAO quer dizer apagado. A propria
          // tela, ao regravar um documento com alteradoEm =
          // serverTimestamp(), deixa o campo PENDENTE (sem hora) ate' o
          // servidor confirmar — e nesse meio tempo o documento sai do
          // "carimbo > desde". O cache diz o que houve: se o documento
          // ainda esta' la' (com a escrita pendente), e' isso que a tela
          // mostra; se sumiu do cache, foi apagado de verdade.
          var conferidos = sumidos.length
            ? Promise.all(sumidos.map(function (id) {
                return o.delta.doc(id).get({ source: 'cache' })
                  .then(function (d) { return { id: id, dados: d && d.exists ? d.data() : null }; },
                        function () { return { id: id, dados: null }; });
              }))
            : Promise.resolve([]);
          conferidos.then(function (lista) {
            if (parado) return;
            lista.forEach(function (x) { aplicar(x.id, x.dados, mudancas); });
            if (!avisou) {
              avisou = true;
              mudancas = [];
              uniao.forEach(function (dados, id) { mudancas.push({ id: id, dados: dados }); });
            } else if (!mudancas.length) {
              return;
            }
            o.aoReceber(mudancas, { modo: 'delta', motivo: null });
          });
        }, falha));
      }, function () { if (!parado) completa('cache do navegador indisponível'); });
    }

    var meta = lerMetaLeitura(o.chave, arm);
    if (!meta) completa('primeira leitura neste navegador');
    else if (meta.dia !== o.hoje) completa('renovação diária');
    else if (meta.versao !== versao) completa('houve exclusão em outra máquina');
    else delta(meta);

    return {
      parar: function () {
        parado = true;
        cancelar.forEach(function (c) { try { c(); } catch (e) { /* ja' cancelada */ } });
        cancelar = [];
      },
      modo: function () { return modo; }
    };
  }

  /* ============================================================
     9e. Vendas x Compras (Controle de Notas e Dashboard)
     ============================================================

     O cruzamento da planilha de vendas com as notas (compra) e as
     duplicatas (titulos) por marca. Vivia copiado em controle-notas e
     dashboard, com um teste comparando as copias caractere a
     caractere; desde 09/09/2026 mora aqui, uma vez so'.
  */

  var IGNORAR_VINCULO = '__ignorar';

  // "Megaó" na planilha e "MEGAO" no vinculo sao a MESMA marca: a
  // chave ignora caixa e acento (a licao do Outros/OUTROS do
  // dashboard vale aqui tambem).
  function chaveMarca(nome){
    return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  // O vinculo por ROTULO vence o por CNPJ: e' ele que separa a Vetrus
  // (mesmo CNPJ, duas marcas, decididas pelo produto da nota).
  function marcaDoVinculo(cnpj, rotulo, vinculos){
    var v = vinculos || {};
    if(v.porRotulo && v.porRotulo[rotulo] != null) return v.porRotulo[rotulo];
    // Marca propria sem vinculo gravado: a da regra, nunca a da fabrica.
    var regra = REGRAS_FORNECEDOR.filter(function(r){ return r.marca && r.comTermo === rotulo; })[0];
    if(regra) return regra.marca;
    if(v.porCnpj && cnpj && v.porCnpj[cnpj] != null) return v.porCnpj[cnpj];
    return null;
  }

  // O cruzamento em si. Puro de proposito (recebe tudo, inclusive a
  // funcao de rotular) — e' o que o teste trava:
  // - vendido: soma da planilha no periodo (mes = null -> ano inteiro);
  // - comprado: notas ATIVAS emitidas no periodo (cancelada fora);
  // - titulos: duplicatas que VENCEM no periodo, pelo valor do
  //   titulo, pagas ou nao (pedido de 04/09/2026: a comparacao nao
  //   pode depender de o pagamento ja ter sido efetivado). Duplicata
  //   de nota cancelada fica fora; sem a nota carregada, classifica
  //   pelo proprio nome; sem vencimento, fica fora (nao ha mes onde
  //   encaixar);
  // - marca IGNORAR_VINCULO sai da conta (somada em "ignorados");
  // - compra/titulo sem vinculo nenhum vai para semVinculo.
  function cruzarVendasCompras(vendas, notas, duplicatas, vinculos, rotular, ano, mes){
    function noPeriodo(a, m){ return a === ano && (!mes || m === mes); }
    function anoMesISO(d){ return d ? { ano: +d.slice(0, 4), mes: +d.slice(5, 7) } : null; }

    var porMarca = Object.create(null);
    function garantir(marca){
      var ch = chaveMarca(marca);
      if(!porMarca[ch]) porMarca[ch] = { marca: marca, vendido: 0, comprado: 0, titulos: 0 };
      return porMarca[ch];
    }

    (vendas || []).forEach(function(v){
      if(!noPeriodo(v.ano, v.mes)) return;
      garantir(v.fornecedor).vendido += v.faturamento || 0;
    });

    var semVinculo = Object.create(null);
    var ignorados = { comprado: 0, titulos: 0 };
    var notasPorId = Object.create(null);
    notas.forEach(function(n){ notasPorId[n.id] = n; });

    function produtosDe(n){ return Array.isArray(n.produtosResumo) ? n.produtosResumo : null; }
    function classificar(cnpj, nome, produtos){
      var rotulo = rotular(nome || '', produtos);
      return { rotulo: rotulo, cnpj: cnpj, marca: marcaDoVinculo(cnpj, rotulo, vinculos) };
    }
    function somar(cls, campo, valor){
      if(cls.marca === IGNORAR_VINCULO){ ignorados[campo] += valor; return; }
      if(cls.marca){ garantir(cls.marca)[campo] += valor; return; }
      var s = semVinculo[cls.rotulo];
      if(!s) s = semVinculo[cls.rotulo] = { rotulo: cls.rotulo, cnpjs: Object.create(null), comprado: 0, titulos: 0 };
      if(cls.cnpj) s.cnpjs[cls.cnpj] = true;
      s[campo] += valor;
    }

    notas.forEach(function(n){
      if((n.status || 'ativa') === 'cancelada') return;
      var d = anoMesISO(n.dataEmissao);
      if(!d || !noPeriodo(d.ano, d.mes)) return;
      somar(classificar(n.cnpjEmitente, n.nomeEmitente, produtosDe(n)), 'comprado', n.valorTotal || 0);
    });

    duplicatas.forEach(function(dup){
      var d = anoMesISO(dup.vencimento);
      if(!d || !noPeriodo(d.ano, d.mes)) return;
      var n = notasPorId[dup.chaveAcesso];
      if(n && (n.status || 'ativa') === 'cancelada') return;
      var cls = n ? classificar(n.cnpjEmitente, n.nomeEmitente, produtosDe(n))
                  : classificar(null, dup.nomeEmitente, null);
      somar(cls, 'titulos', dup.valor || 0);
    });

    var linhas = Object.keys(porMarca).map(function(k){ return porMarca[k]; });
    linhas.sort(function(a, b){ return b.vendido - a.vendido || b.comprado - a.comprado; });
    var soltos = Object.keys(semVinculo).map(function(k){
      var s = semVinculo[k];
      return { rotulo: s.rotulo, cnpjs: Object.keys(s.cnpjs), comprado: s.comprado, titulos: s.titulos };
    });
    soltos.sort(function(a, b){ return (b.comprado + b.titulos) - (a.comprado + a.titulos); });
    var totais = { vendido: 0, comprado: 0, titulos: 0 };
    linhas.forEach(function(l){ totais.vendido += l.vendido; totais.comprado += l.comprado; totais.titulos += l.titulos; });
    return { linhas: linhas, semVinculo: soltos, ignorados: ignorados, totais: totais };
  }

  /* ============================================================
     9f. Vendas no Firestore (11/11/2026)
     ============================================================

     A planilha de vendas era lida direto do Google Sheets (gviz), o
     que obriga a planilha a ser PUBLICA — e o endereco dela esta' no
     HTML, que tambem e' publico: faturamento e lucro por fornecedor
     ficavam legiveis sem login. Aqui as vendas passam a vir do
     Firestore, atras das regras.

     Colecao `vendas`: um documento por ano (id 'aaaa'), gravado pelo
     Apps Script da propria planilha (o navegador so' le):
       { linhasJson: '[[mes, fornecedor, categoria, quantidade,
                        faturamento, lucro], ...]', qtd, atualizadoEm }
     O texto JSON (em vez de um array de mapas) e' de proposito: um
     campo so' nao gera milhares de entradas de indice — a mesma licao
     do resumo do Radar.

     Enquanto a colecao nao existir (ou as regras novas nao estiverem
     publicadas), lerVendas devolve null e cada tela continua lendo a
     planilha como antes. Com a colecao no ar, a planilha pode — e
     deve — voltar a ser privada.
  */

  // docs: [{ id: 'aaaa', dados }]. Devolve as linhas no formato das
  // telas ({ano, mes, fornecedor, categoria, quantidade, faturamento,
  // lucro}); documento ilegivel ou linha fora do padrao fica de fora,
  // contado em `descartadas` (nunca vira zero mudo).
  function vendasDosDocs(docs) {
    var linhas = [], descartadas = 0, atualizadoEm = null;
    (docs || []).forEach(function (doc) {
      var ano = Number(doc && doc.id);
      var dados = (doc && doc.dados) || {};
      if (!(ano >= 2000)) return;
      var lista;
      try { lista = JSON.parse(dados.linhasJson || '[]'); } catch (e) { lista = null; }
      if (!Array.isArray(lista)) { descartadas++; return; }
      lista.forEach(function (l) {
        var mes = Array.isArray(l) ? Number(l[0]) : NaN;
        if (!(mes >= 1 && mes <= 12)) { descartadas++; return; }
        linhas.push({
          ano: ano, mes: mes,
          fornecedor: String(l[1] == null ? '' : l[1]).trim(),
          categoria: String(l[2] == null ? '' : l[2]).trim(),
          quantidade: Number(l[3]) || 0,
          faturamento: Number(l[4]) || 0,
          lucro: Number(l[5]) || 0
        });
      });
      var quando = dados.atualizadoEm && dados.atualizadoEm.toMillis ? dados.atualizadoEm.toMillis() : 0;
      if (quando && (!atualizadoEm || quando > atualizadoEm)) atualizadoEm = quando;
    });
    return { linhas: linhas, descartadas: descartadas, atualizadoEm: atualizadoEm };
  }

  // Devolve { linhas, descartadas, atualizadoEm } ou null quando nao ha'
  // vendas no Firestore (colecao vazia, regra ainda nao publicada, sem
  // rede) — quem chama cai na leitura da planilha.
  function lerVendas(db) {
    if (!db) return Promise.resolve(null);
    return db.collection('vendas').get().then(function (snap) {
      var docs = [];
      snap.forEach(function (d) { docs.push({ id: d.id, dados: d.data() }); });
      var r = vendasDosDocs(docs);
      return r.linhas.length ? r : null;
    }).catch(function (e) {
      console.warn('Vendas no Firestore indisponiveis (lendo a planilha):', e && (e.code || e.message));
      return null;
    });
  }

  /* ============================================================
     10. Rede de seguranca
     ============================================================ */

  // Sem isto, um erro inesperado deixava a tela em branco em silencio.
  // Um clique por vez: enquanto a execucao anterior nao termina, os
  // cliques seguintes sao ignorados (duplo clique em "salvar" criava dois
  // documentos). Com `botao`, ele fica desabilitado nesse meio tempo.
  function umPorVez(fn, botao) {
    var pendente = null;
    return function () {
      if (pendente) return pendente;
      if (botao) botao.disabled = true;
      var r;
      try { r = Promise.resolve(fn.apply(this, arguments)); } catch (e) { r = Promise.reject(e); }
      pendente = r.then(function (x) { pendente = null; if (botao) botao.disabled = false; return x; },
                        function (e) { pendente = null; if (botao) botao.disabled = false; throw e; });
      return pendente;
    };
  }

  function instalarErroGlobal() {
    global.addEventListener('error', function (ev) {
      console.error('Erro nao tratado:', ev.error || ev.message);
      toast('Algo deu errado nesta tela. Recarregue a pagina se ela parar de responder.', 'erro');
    });
    global.addEventListener('unhandledrejection', function (ev) {
      var e = ev.reason;
      if (e && e.message === 'Login cancelado.') return; // o usuario fechou a caixa de proposito
      console.error('Promise rejeitada sem tratamento:', e);
      toast('Uma operacao falhou: ' + erroDe(e), 'erro');
    });
  }

  // Barra de conta no cabecalho: mostra quem esta' logado e o botao Sair.
  // Idempotente de proposito: iniciarFirebase() roda de novo toda vez
  // que alguem troca a configuracao na aba Sincronizacao, e sem esta
  // guarda cada chamada acrescentava um segundo nome de usuario, um
  // segundo botao "Sair" e mais um ouvinte de auth que nunca saia.
  function montarBarraConta(container) {
    if (!container) return;
    if (container.dataset.contaMontada === '1') return;
    container.dataset.contaMontada = '1';
    container.className = 'conta-barra';
    var email = document.createElement('span');
    email.className = 'conta-email';
    var botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'btn secondary mini';

    function pintar(u) {
      if (u) {
        // Mostra "administrativo", nao "administrativo@calculadora.local".
        email.textContent = emailParaUsuario(u.email) || 'conectado';
        email.title = u.email || '';
        botao.textContent = 'Sair';
        botao.onclick = function () {
          confirmar({
            titulo: 'Sair',
            mensagem: 'Sair da conta neste computador? Será preciso entrar de novo com usuário e senha.',
            confirmar: 'Sair'
          }).then(function (ok) {
            if (!ok) return;
            sair().then(function () { global.location.reload(); });
          });
        };
      } else {
        email.textContent = '';
        email.title = '';
        botao.textContent = 'Entrar';
        botao.onclick = function () {
          pedirLogin().then(function () {
            toast('Conectado. Recarregando os dados...', 'ok');
            if (typeof global.__aoEntrar === 'function') global.__aoEntrar();
          }).catch(function () { /* cancelado */ });
        };
      }
    }

    container.appendChild(email);
    container.appendChild(botao);
    aoMudarUsuario(pintar);
    pintar(_usuario);
  }

  /* ============================================================
     Situacao das coletas automaticas (Apps Script)
     ============================================================ */
  // O rodarColetas do Apps Script (a cada 30 min, de segunda a sabado,
  // das 7h as 19h de Pernambuco) grava em config/coletasStatus:
  //   { rodouEm: ms,
  //     etapas: { radar | entradas | notas | nfse | frete:
  //       { nome, nivel: 'ok'|'aviso'|'erro', texto, em: ms, desde: ms } } }
  // Ate' 30/12/2026 os avisos dele (credencial do Espiao recusada,
  // computador da loja desligado, relatorio do Radar que nao chegou)
  // ficavam so' no registro do Google, que ninguem abre: as notas
  // paravam de chegar e a tela nao dizia nada.
  var COLETAS = {
    horaIni: 7, horaFim: 19,    // janela em que o acionador trabalha (hora de Pernambuco)
    fusoMs: 3 * 3600000,        // UTC-3, sem horario de verao (igual ao script)
    paradaMin: 100,             // minutos de janela sem rodar = 3 execucoes perdidas
    avisoPersisteMin: 60,       // aviso de nota/frete so' aparece se durar isto
    etapaVelhaMin: 240          // situacao de etapa que nao roda ha' isto nao e' mais noticia
  };
  var ETAPAS_COLETA = [
    ['radar', 'Radar (vendas e estoque do dia)'],
    ['entradas', 'Entradas lançadas no Shop9'],
    ['notas', 'Notas de fornecedor (Espião)'],
    ['nfse', 'Notas de serviço (Espião)'],
    ['frete', 'Frete das notas (CT-e)'],
    ['historico', 'Histórico de preço e venda']
  ];
  // Estas duas ja' esperam antes de avisar (o Radar so' reclama depois das
  // 9h; as entradas, com o arquivo parado ha' mais de 26 h): aparecem na hora.
  var COLETAS_SEM_ESPERA = { radar: true, entradas: true };

  // Minutos da JANELA de trabalho (seg a sab, 7h-19h) entre dois instantes.
  // Sabado 18h30 -> segunda 7h20 sao 50 minutos, nao 37 horas: e' assim que
  // a segunda de manha nao acusa "parada" antes da primeira execucao do dia.
  function minutosDeColeta(deMs, ateMs) {
    if (!(ateMs > deMs)) return 0;
    var ini = deMs - COLETAS.fusoMs, fim = ateMs - COLETAS.fusoMs; // relogio de Pernambuco "em UTC"
    var d = new Date(ini);
    var dia = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    var total = 0;
    for (var n = 0; dia <= fim && n < 45; dia += 86400000, n++) {
      if (new Date(dia).getUTCDay() === 0) continue; // domingo nao roda
      var a = Math.max(ini, dia + COLETAS.horaIni * 3600000), b = Math.min(fim, dia + COLETAS.horaFim * 3600000);
      if (b > a) total += (b - a) / 60000;
    }
    return total;
  }

  // "30/12 às 14:30", na hora de Pernambuco.
  function quandoColeta(ms) {
    var d = new Date(Number(ms) - COLETAS.fusoMs);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + ' às ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }

  // Puro. status = o documento config/coletasStatus (ou null).
  // Devolve [{ id, nivel: 'erro'|'aviso', titulo, detalhe }] — vazio quando
  // esta' tudo bem ou quando o script ainda nao grava a situacao.
  function avisosDasColetas(status, agoraMs) {
    var s = status || {};
    var rodou = Number(s.rodouEm) || 0;
    if (!rodou) return [];
    var agora = Number(agoraMs) || Date.now();
    if (minutosDeColeta(rodou, agora) > COLETAS.paradaMin) {
      // Parada: a situacao de cada etapa e' de antes da parada, nao vale mais.
      return [{
        id: 'parada', nivel: 'erro',
        titulo: 'A coleta automática está parada desde ' + quandoColeta(rodou) + '.',
        detalhe: 'Notas novas, entradas no sistema, frete e o estoque do Radar não estão chegando ao app. ' +
          'No Apps Script (projeto Exportar NFe), a tela Execuções mostra o motivo.'
      }];
    }
    var etapas = (s.etapas && typeof s.etapas === 'object') ? s.etapas : {};
    var lista = [];
    ETAPAS_COLETA.forEach(function (par) {
      var id = par[0], e = etapas[id];
      if (!e || (e.nivel !== 'erro' && e.nivel !== 'aviso')) return;
      var em = Number(e.em) || rodou, desde = Number(e.desde) || em;
      if (minutosDeColeta(em, agora) > COLETAS.etapaVelhaMin) return;
      if (e.nivel === 'aviso' && !COLETAS_SEM_ESPERA[id] && (em - desde) < COLETAS.avisoPersisteMin * 60000) return;
      lista.push({
        id: id, nivel: e.nivel,
        titulo: par[1] + ': ' + (e.nivel === 'erro' ? 'com erro' : 'com aviso') + ' desde ' + quandoColeta(desde) + '.',
        detalhe: String(e.texto || '')
      });
    });
    return lista;
  }

  // Faixa no topo da pagina. "Ocultar por hoje" vale para ESTE conjunto de
  // avisos, neste navegador, ate' o dia virar: problema novo aparece de novo.
  function mostrarAvisosColetas(lista) {
    var CHAVE = 'coletasAvisoOculto';
    var antigo = $('coletasAviso');
    if (antigo && antigo.parentNode) antigo.parentNode.removeChild(antigo);
    if (!lista || !lista.length) return null;
    var assinatura = hojeISO() + '|' + lista.map(function (a) { return a.id + ':' + a.nivel; }).join(',');
    try { if (global.localStorage && global.localStorage.getItem(CHAVE) === assinatura) return null; } catch (e) { /* sem armazenamento: mostra */ }
    var grave = lista.some(function (a) { return a.nivel === 'erro'; });
    var faixa = document.createElement('div');
    faixa.id = 'coletasAviso';
    faixa.setAttribute('role', 'alert');
    faixa.style.cssText = 'padding:10px 16px;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;' +
      (grave ? 'background:#fef2f2;border-bottom:3px solid #b91c1c;color:#7f1d1d;' : 'background:#fff7ed;border-bottom:3px solid #c2410c;color:#7c2d12;');
    lista.forEach(function (a) {
      var linha = document.createElement('div');
      linha.style.cssText = 'margin:2px 0;';
      var t = document.createElement('strong');
      t.textContent = (a.nivel === 'erro' ? '⛔ ' : '⚠ ') + a.titulo;
      linha.appendChild(t);
      if (a.detalhe) {
        var det = document.createElement('details');
        det.style.cssText = 'display:inline-block;margin-left:8px;vertical-align:top;max-width:100%;';
        var su = document.createElement('summary');
        su.textContent = 'detalhe';
        su.style.cssText = 'cursor:pointer;';
        var tx = document.createElement('div');
        tx.textContent = a.detalhe;
        tx.style.cssText = 'font-size:12.5px;margin-top:4px;word-break:break-word;';
        det.appendChild(su); det.appendChild(tx);
        linha.appendChild(det);
      }
      faixa.appendChild(linha);
    });
    var ocultar = document.createElement('button');
    ocultar.type = 'button';
    ocultar.textContent = 'Ocultar por hoje';
    ocultar.style.cssText = 'margin-top:6px;padding:3px 10px;border:1px solid currentColor;border-radius:4px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:12.5px;';
    ocultar.addEventListener('click', function () {
      try { if (global.localStorage) global.localStorage.setItem(CHAVE, assinatura); } catch (e) { /* so' some desta vez */ }
      if (faixa.parentNode) faixa.parentNode.removeChild(faixa);
    });
    faixa.appendChild(ocultar);
    // Nao sai em etiqueta, DANFE nem relatorio impresso.
    if (!$('coletasAvisoEstilo')) {
      var estilo = document.createElement('style');
      estilo.id = 'coletasAvisoEstilo';
      estilo.textContent = '@media print{#coletasAviso{display:none !important;}}';
      (document.head || document.body).appendChild(estilo);
    }
    document.body.insertBefore(faixa, document.body.firstChild);
    return faixa;
  }

  // Le a situacao agora e de 10 em 10 minutos (com a aba visivel).
  // ler: funcao que devolve Promise com os dados de config/coletasStatus
  // (ou null). Falha de leitura nao mostra nada: o aviso e' sobre as
  // coletas, nao sobre a internet de quem esta' na tela.
  var _coletasRelogio = null;
  function vigiarColetas(ler) {
    function conferir() {
      return Promise.resolve().then(ler).then(function (dados) {
        mostrarAvisosColetas(avisosDasColetas(dados, Date.now()));
      }).catch(function (e) { console.warn('situacao das coletas:', e); });
    }
    if (_coletasRelogio) clearInterval(_coletasRelogio);
    _coletasRelogio = setInterval(function () { if (!document.hidden) conferir(); }, 10 * 60000);
    return conferir();
  }

  /* ============================================================
     Exporta
     ============================================================ */
  // So' entra aqui o que algum dos apps (ou os testes) realmente usa.
  // num, norm, iniciarAuth, authPronto, sair, usuario e aoMudarUsuario
  // existem e sao usados INTERNAMENTE — por tabelaItensNota,
  // rotularFornecedor, confirmar/avisar/pedirLogin, iniciarFirebase,
  // exigirLogin e montarBarraConta. abrirModal foi exportado em
  // 02/09/2026: o dialogo de pagamento do Controle de Notas (data +
  // banco + valor + observacao) e' um modal proprio.
  global.App = {
    FIREBASE_CONFIG: FIREBASE_CONFIG,
    DEBOUNCE_BUSCA: DEBOUNCE_BUSCA,

    $: $,
    escapeHtml: escapeHtml,
    safeUrl: safeUrl,
    normalizarTexto: normalizarTexto,

    toNum: toNum,
    centavos: centavos,
    emCentavos: emCentavos,
    brl: brl,
    pct: pct,
    parseNumeroBR: parseNumeroBR,

    iso: iso,
    hojeISO: hojeISO,
    fmtData: fmtData,
    somarDias: somarDias,
    somarMeses: somarMeses,
    diasEntre: diasEntre,
    fmtDataFirestore: fmtDataFirestore,
    dataDeCelula: dataDeCelula,
    horaAgora: horaAgora,

    debounce: debounce,
    delegar: delegar,
    montarMenu: montarMenu,

    toast: toast,
    toastErro: toastErro,
    erroDe: erroDe,
    confirmar: confirmar,
    pedirData: pedirData,
    pedirTexto: pedirTexto,
    abrirModal: abrirModal,
    parseDinheiroBR: parseDinheiroBR,
    avisar: avisar,

    iniciarFirebase: iniciarFirebase,
    pedirLogin: pedirLogin,
    exigirLogin: exigirLogin,
    comAuth: comAuth,
    ehPermissaoNegada: ehPermissaoNegada,
    montarBarraConta: montarBarraConta,
    DOMINIO_LOGIN: DOMINIO_LOGIN,
    usuarioParaEmail: usuarioParaEmail,
    mensagemErroAuth: mensagemErroAuth,
    emailParaUsuario: emailParaUsuario,

    criarRouter: criarRouter,
    tabelaItensNota: tabelaItensNota,
    tabelaVencimentos: tabelaVencimentos,
    linhasDePdf: linhasDePdf,
    ufDaChave: ufDaChave,
    classificarCfop: classificarCfop,
    htmlDanfe: htmlDanfe,

    REGRAS_FORNECEDOR: REGRAS_FORNECEDOR,
    rotularFornecedor: rotularFornecedor,
    casaFornecedor: casaFornecedor,
    notaAImportar: notaAImportar,
    freteDaNota: freteDaNota,
    rotaDoFrete: rotaDoFrete,
    rotasDeFrete: rotasDeFrete,
    fretePorUnidade: fretePorUnidade,
    seloFrete: seloFrete,
    linhaFrete: linhaFrete,

    IGNORAR_VINCULO: IGNORAR_VINCULO,
    chaveMarca: chaveMarca,
    marcaDoVinculo: marcaDoVinculo,
    cruzarVendasCompras: cruzarVendasCompras,
    vendasDosDocs: vendasDosDocs,
    lerVendas: lerVendas,
    lerComDelta: lerComDelta,
    lerFaixaComCache: lerFaixaComCache,
    esquecerLeitura: esquecerLeitura,
    itensQueFaltam: itensQueFaltam,
    gravarCarimbado: gravarCarimbado,
    aoRecusarCarimbo: aoRecusarCarimbo,
    lerSincNotas: lerSincNotas,
    escutarComDelta: escutarComDelta,
    ajustarLeitura: ajustarLeitura,
    termosDaBusca: termosDaBusca,
    buscaComChips: buscaComChips,
    mostrarBusca: mostrarBusca,

    avisosDasColetas: avisosDasColetas,
    minutosDeColeta: minutosDeColeta,
    mostrarAvisosColetas: mostrarAvisosColetas,
    vigiarColetas: vigiarColetas,

    instalarErroGlobal: instalarErroGlobal,
    umPorVez: umPorVez
  };

  // No Node (testes, calculo-nucleo.js) nao existe window: cai no
  // globalThis e devolve o mesmo App pelo require().
  if (typeof module === 'object' && module.exports) module.exports = global.App;
})(typeof window !== 'undefined' ? window : globalThis);
