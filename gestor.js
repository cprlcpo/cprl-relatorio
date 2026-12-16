/* CPR-L · CPOI | Painel do gestor (dados reais dos relatórios de serviço).
   Usa a mesma sessão de login do formulário (sessionStorage 'cprl-admin-session'). */
(function () {
  'use strict';
  const SB = window.CPRL_SUPABASE || {}, SB_URL = String(SB.url || '').replace(/\/+$/, ''), SB_KEY = String(SB.anonKey || '');
  const SESSION_KEY = 'cprl-admin-session', POSTOS = ['Maj PM', 'Cap PM', 'Ten PM', 'Asp Of PM'], MAT_MAX = 8;
  const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const SITE = location.origin + location.pathname.replace(/gestor\.html$/, '');
  const $ = id => document.getElementById(id);
  const el = (tag, props, ...kids) => { const n = document.createElement(tag); Object.assign(n, props || {}); kids.forEach(k => k != null && n.append(k)); return n; };
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
  const hojeD = new Date(), HOJE = iso(hojeD.getFullYear(), hojeD.getMonth(), hojeD.getDate());
  const br = d => d ? d.split('-').reverse().join('/') : '';
  const hora = t => { const d = new Date(t); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const turnoCurto = t => /^Diurno/.test(t || '') ? 'Diurno' : /^Noturno/.test(t || '') ? 'Noturno' : (t || '');
  const digits = v => String(v || '').replace(/\D/g, '');
  const fmtTel = t => { t = digits(t); return t.length === 11 ? '(' + t.slice(0, 2) + ') ' + t.slice(2, 7) + '-' + t.slice(7) : t.length === 10 ? '(' + t.slice(0, 2) + ') ' + t.slice(2, 6) + '-' + t.slice(6) : t; };
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function mark(i, bad, msg) { i.classList.toggle('invalid', bad); let m = i.parentElement.querySelector(':scope > .error-msg'); if (!m) { m = el('span', { className: 'error-msg' }); i.after(m); } m.textContent = bad ? (msg || 'Preencha este campo.') : ''; }

  /* ---------- sessão ---------- */
  let sess = null; try { sess = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch {}
  const saveSess = s => { sess = s; try { s ? sessionStorage.setItem(SESSION_KEY, JSON.stringify(s)) : sessionStorage.removeItem(SESSION_KEY); } catch {} };
  const toLogin = msg => { saveSess(null); try { if (msg) sessionStorage.setItem('cprl-saiu', '1'); } catch {} location.replace('index.html'); };
  async function token() {
    if (!sess) return '';
    if (Date.now() < sess.expires_at) return sess.access_token;
    try {
      const r = await fetch(SB_URL + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: sess.refresh_token }) });
      const j = await r.json(); if (!r.ok || !j.access_token) throw 0;
      saveSess({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + ((Number(j.expires_in) || 3600) - 60) * 1000, email: (j.user && j.user.email) || sess.email });
      return sess.access_token;
    } catch { saveSess(null); return ''; }
  }
  async function rpc(fn, args, anon) {
    const t = anon ? SB_KEY : await token(); if (!t) { toLogin(); throw new Error('Sessão expirada.'); }
    let r; try { r = await fetch(SB_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + t }, body: JSON.stringify(args || {}) }); }
    catch { throw new Error('Não foi possível conectar. Verifique a internet.'); }
    const d = await r.json().catch(() => null);
    if (r.status === 401) { toLogin(); throw new Error('Sessão expirada.'); }
    if (!r.ok) throw new Error((d && d.code === 'P0001' && d.message) || 'Falha no banco de dados' + (d && d.code ? ' (' + d.code + ')' : '') + '.');
    return d;
  }
  async function saveOfficer(p) {
    const t = await token(); if (!t) { toLogin(); throw new Error('Sessão expirada.'); }
    const r = await fetch(SB_URL + '/functions/v1/cadastrar-oficial', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + t }, body: JSON.stringify(p) });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error((d && (d.message || d.msg)) || 'Não foi possível salvar o cadastro.');
    return d;
  }
  $('sair').onclick = async () => {
    const t = sess && sess.access_token; if (t) fetch(SB_URL + '/auth/v1/logout', { method: 'POST', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + t } }).catch(() => {});
    toLogin(true);
  };

  /* ---------- navegação ---------- */
  const loaded = {};
  function go(id) {
    document.querySelectorAll('.section').forEach(s => s.classList.toggle('active', s.id === id));
    document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.target === id));
    if (id === 'calendario' && !loaded.cal) { loaded.cal = 1; calendarPanel($('calRoot')); }
    if (id === 'oficiais' && !loaded.of) { loaded.of = 1; officersPanel($('ofRoot')); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  window.go = go;
  document.querySelectorAll('.nav button').forEach(b => b.addEventListener('click', () => go(b.dataset.target)));

  /* ---------- dados ---------- */
  const cache = {};
  async function year(y) {
    if (!cache[y]) cache[y] = rpc('admin_relatorios_periodo', { p_inicio: y + '-01-01', p_fim: y + '-12-31' }).catch(e => { delete cache[y]; throw e; });
    return cache[y];
  }
  const fU = $('fUnidade'), fM = $('fMes'), fA = $('fAno'), fA1 = $('fAnoA'), fA2 = $('fAnoB');
  const anoAtual = hojeD.getFullYear();
  for (let y = anoAtual; y >= anoAtual - 4; y--) [fA, fA1, fA2].forEach(s => s.add(new Option(String(y), String(y))));
  fA.value = anoAtual; fA1.value = anoAtual - 1; fA2.value = anoAtual; fM.value = String(hojeD.getMonth() + 1);
  const unitOk = (r, u) => !u || r.unidade === u;
  let current = [];

  function setMetric(id, v, sub, subCls) { const s = $(id); s.textContent = v; s.classList.toggle('on', v !== '—'); if (sub !== undefined) { const sm = $(id + 'S'); if (sm) { sm.textContent = sub; sm.className = subCls || ''; } } }

  async function refresh() {
    const u = fU.value, m = fM.value ? Number(fM.value) : 0, y = Number(fA.value);
    const periodo = (m ? MESES[m - 1] + ' de ' : 'todos os meses de ') + y;
    $('escopo').textContent = 'Recorte selecionado: ' + (u || 'todas as unidades') + ' · ' + periodo + '. Comparação: ' + fA1.value + ' × ' + fA2.value + '.';
    $('dashTag').textContent = 'CARREGANDO';
    let rows;
    try { rows = await year(y); } catch (e) { $('dashTag').textContent = 'ERRO'; $('resumo').textContent = e.message; return; }
    current = rows.filter(r => unitOk(r, u) && (!m || Number(r.data.slice(5, 7)) === m));
    const n = current.length;
    $('dashTag').textContent = n ? 'DADOS DO BANCO' : 'SEM RELATÓRIOS NO RECORTE';
    // período útil (até hoje) para contar turnos possíveis
    const ini = new Date(y, m ? m - 1 : 0, 1), fimP = m ? new Date(y, m, 0) : new Date(y, 11, 31);
    const fim = fimP > hojeD ? hojeD : fimP; const dias = fim < ini ? 0 : Math.floor((fim - ini) / 864e5) + 1;
    const turnos = new Set(current.filter(r => /^(Diurno|Noturno)/.test(r.turno || '')).map(r => r.data + '|' + turnoCurto(r.turno))).size;
    const ofs = new Set(current.map(r => r.matricula)).size;
    const pend = current.filter(r => r.pendencia);
    const sum = k => current.reduce((a, r) => a + (r[k] || 0), 0);
    setMetric('mRel', n ? String(n) : '0', n ? 'relatório(s) com data de serviço em ' + periodo : 'Nenhum relatório no recorte');
    setMetric('mOf', String(ofs), ofs ? 'oficial(is) diferentes' : 'Nenhum envio');
    setMetric('mTur', u ? String(turnos) : String(turnos) + (dias ? ' / ' + dias * 2 : ''), u ? 'turnos diurno/noturno com relatório nesta unidade' : (dias ? Math.round(turnos / (dias * 2) * 100) + '% dos turnos diurno e noturno até hoje' : 'período ainda não iniciado'));
    setMetric('mPen', String(pend.length), pend.length ? 'relatório(s) com pendência para o próximo turno' : 'Nenhuma pendência informada', pend.length ? 'down' : 'up');
    ['Adm', 'Com', 'Pos', 'Dif'].forEach(k => setMetric('m' + k, String(sum('n_' + k.toLowerCase()))));
    const fl = current.filter(r => r.prod);
    document.querySelectorAll('[data-prod]').forEach(e => { const t = fl.reduce((acc, r) => acc + (Number(r.prod[e.dataset.prod]) || 0), 0); e.textContent = fl.length ? String(t) : '—'; e.classList.toggle('on', fl.length > 0); });
    $('prodInfo').textContent = fl.length ? fl.length + ' relatório(s) da Operação Força Leste no recorte.' : 'Nenhum relatório da Operação Força Leste no recorte.';
    $('resumo').textContent = n
      ? 'No recorte selecionado foram lançados ' + n + ' relatório(s) de serviço por ' + ofs + ' oficial(is), cobrindo ' + turnos + ' turno(s). ' + (pend.length ? pend.length + ' relatório(s) trazem pendência para acompanhamento. ' : 'Não há pendências informadas. ') + 'Os registros somam ' + sum('n_adm') + ' alteração(ões) administrativa(s), ' + sum('n_com') + ' comunicação(ões), ' + sum('n_pos') + ' ponto(s) positivo(s) e ' + sum('n_dif') + ' dificuldade(s)/sugestão(ões).'
      : 'Nenhum relatório de serviço foi lançado no recorte selecionado. Ajuste a unidade, o mês ou o ano para consultar outro período.';
    // por unidade
    const porU = {}; current.forEach(r => { porU[r.unidade] = (porU[r.unidade] || 0) + 1; });
    const ent = Object.entries(porU).sort((a, b) => b[1] - a[1]), max = Math.max(1, ...ent.map(e => e[1]));
    $('porUnidade').replaceChildren(...(ent.length ? ent.map(([k, v]) => el('div', { className: 'bar' }, el('span', { textContent: k }), el('div', { className: 'track' }, Object.assign(el('div', { className: 'fill' }), { style: 'width:' + (v / max * 100) + '%' })), el('b', { textContent: String(v) })))
      : [el('div', { className: 'empty' }, el('b', { textContent: 'Sem relatórios' }), 'Nenhum envio no recorte.')]));
    // pendências
    $('pendencias').replaceChildren(...(pend.length ? pend.slice(0, 8).map(r => el('div', { className: 'list-item' }, el('b', { textContent: br(r.data) + ' · ' + turnoCurto(r.turno) + ' · ' + r.unidade }), el('div', { textContent: r.pendencia }), el('small', { textContent: r.oficial + (r.setor ? ' · Setor acionado: ' + r.setor : '') }))) : [el('div', { className: 'empty' }, el('b', { textContent: 'Nenhuma pendência' }), 'Os oficiais não informaram pendências no recorte.')]));
    // últimos
    $('ultimos').replaceChildren(...(n ? current.slice(0, 8).map(r => el('tr', {}, el('td', { textContent: br(r.data) }), el('td', { textContent: turnoCurto(r.turno) }), el('td', { textContent: r.oficial }), el('td', { textContent: r.unidade }), el('td', { textContent: hora(r.enviado_em) }))) : [el('tr', {}, el('td', { colSpan: 5, className: 'muted', textContent: 'Nenhum relatório no recorte.' }))]));
    renderServico(); renderTV(); compare();
  }

  async function compare() {
    const u = fU.value, a = Number(fA1.value), b = Number(fA2.value);
    $('cmpTitle').textContent = 'Comparação mensal de relatórios · ' + a + ' × ' + b + (u ? ' · ' + u : '');
    try {
      const [ra, rb] = await Promise.all([year(a), year(b)]);
      const cnt = rows => { const c = Array(12).fill(0); rows.filter(r => unitOk(r, u)).forEach(r => c[Number(r.data.slice(5, 7)) - 1]++); return c; };
      const ca = cnt(ra), cb = cnt(rb), mx = Math.max(1, ...ca, ...cb);
      $('cmp').replaceChildren(...MESES.map((nm, i) => el('div', { className: 'm', title: nm + ': ' + a + ' = ' + ca[i] + ' · ' + b + ' = ' + cb[i] },
        el('div', { className: 'cols' }, Object.assign(el('div', { className: 'c a' }), { style: 'height:' + (ca[i] / mx * 100) + '%' }), Object.assign(el('div', { className: 'c b' }), { style: 'height:' + (cb[i] / mx * 100) + '%' })),
        el('small', { textContent: nm.slice(0, 3) }))));
      const ta = ca.reduce((x, y) => x + y, 0), tb = cb.reduce((x, y) => x + y, 0);
      $('cmpLegend').replaceChildren(el('span', {}, el('i', { style: 'background:#c9c3b3' }), a + ': ' + ta + ' relatório(s)'), el('span', {}, el('i', { style: 'background:var(--blue)' }), b + ': ' + tb + ' relatório(s)'));
    } catch (e) { $('cmp').replaceChildren(el('div', { className: 'empty', textContent: e.message })); }
  }

  let escMes = null, escMesKey = '';
  async function escalaDoMes(force) {
    const k = iso(hojeD.getFullYear(), hojeD.getMonth(), 1);
    if (!escMes || escMesKey !== k || force) { escMesKey = k; escMes = await rpc('admin_escala', { p_inicio: k, p_fim: iso(hojeD.getFullYear(), hojeD.getMonth(), new Date(hojeD.getFullYear(), hojeD.getMonth() + 1, 0).getDate()) }).catch(() => []); }
    return escMes;
  }
  const curtoTV = e => { const nm = String(e.oficial || '').replace(/^(Cel|Ten Cel|Maj|Cap|Ten|Asp Of)\s+PM\s+/i, '').trim(); const p = nm.split(' ').filter(w => !/^(de|da|do|das|dos|e)$/i.test(w)); return 'Cap ' + (p[0] || '') + (p.length > 1 ? ' ' + p[p.length - 1] : ''); };
  async function renderTV(force) {
    const u = fU.value, m = fM.value ? Number(fM.value) : 0;
    const periodo = (m ? MESES[m - 1] + ' de ' : 'ano de ') + fA.value;
    $('tvPeriodo').textContent = (u || 'TODAS AS UNIDADES') + ' · ' + periodo.toUpperCase();
    $('tvAtual').textContent = 'ATUALIZADO ' + pad(new Date().getHours()) + ':' + pad(new Date().getMinutes());
    $('tvRel').textContent = current.length; $('tvRelS').textContent = new Set(current.map(r => r.matricula)).size + ' oficial(is) · ' + periodo;
    try { const rows = await year(anoAtual); $('tvHoje').textContent = rows.filter(r => r.data === HOJE && unitOk(r, u)).length; } catch { $('tvHoje').textContent = '—'; }
    // escala: oficiais de serviço hoje e pendências do mês
    const esc = await escalaDoMes(force);
    const hoje = esc.filter(e => e.data === HOJE);
    $('tvHojeData').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    $('tvServico').replaceChildren(...(hoje.length ? hoje.map(e => {
      const h = new Date().getHours(), emC1 = h >= 7 && h < 19, emC2 = h >= 19;
      const st = e.relatorio ? ['ok', 'Relatório enviado'] : e.codigo === 'C1' ? (emC1 ? ['fut', 'Em serviço'] : h >= 19 ? ['pend', 'Aguardando relatório'] : ['fut', 'Previsto']) : (emC2 ? ['fut', 'Em serviço'] : ['fut', 'Previsto']);
      return el('div', { className: 'tv-of' },
        el('div', {}, el('div', {}, el('span', { className: 'q' + (e.codigo === 'C2' ? ' n' : ''), textContent: e.codigo === 'C1' ? 'DIA 07h–19h' : 'NOITE 19h–07h' }), el('span', { className: 'nm', textContent: e.oficial })),
          el('div', { className: 'mt', textContent: [e.funcao, e.opm, e.telefone ? fmtTel(e.telefone) : ''].filter(Boolean).join(' · ') })),
        el('span', { className: 'tv-st ' + st[0], textContent: st[1] }));
    }) : [el('p', { className: 'tv-vazio', textContent: 'Sem escala cadastrada para hoje.' })]));
    // calendário do mês no modo TV
    { const y = hojeD.getFullYear(), mo = hojeD.getMonth(), first = new Date(y, mo, 1).getDay(), dias = new Date(y, mo + 1, 0).getDate();
      let repMes = []; try { repMes = (await year(y)).filter(r => Number(r.data.slice(5, 7)) === mo + 1); } catch {}
      $('tvCalTit').textContent = 'CALENDÁRIO · ' + MESES[mo].toUpperCase() + ' DE ' + y;
      const cells = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'].map(w => el('div', { className: 'wd', textContent: w }));
      for (let i = 0; i < first; i++) cells.push(el('div'));
      for (let d = 1; d <= dias; d++) {
        const k = iso(y, mo, d), es = esc.filter(e => e.data === k), its = repMes.filter(r => r.data === k), falta = es.filter(e => !e.relatorio).length;
        const cor = k < HOJE ? (falta ? 'pend' : (es.length || its.length ? 'ok' : '')) : (es.length ? (falta ? 'fut' : 'ok') : (its.length ? 'ok' : ''));
        cells.push(el('div', { className: 'd ' + cor + (k === HOJE ? ' hoje' : '') }, el('span', { className: 'n', textContent: String(d) }),
          ...es.map(e => el('span', { className: 'l' }, el('b', { textContent: (e.relatorio ? '✓ ' : '') + (e.codigo === 'C1' ? 'Dia' : 'Noite') }), ' ' + curtoTV(e) + (e.funcao === 'Adjunto ao Superior de Dia' ? ' (Adj)' : '')))));
      }
      $('tvCal').replaceChildren(...cells); }
    const pend = esc.filter(e => e.data < HOJE && !e.relatorio).reverse();
    $('tvPen').textContent = pend.length; $('tvPenS').textContent = pend.length ? 'escalados sem relatório em ' + MESES[hojeD.getMonth()].toLowerCase() : 'Nenhuma pendência no mês';
    $('tvPendList').replaceChildren(...(pend.length ? pend.slice(0, 9).map(e => el('div', { className: 'tv-pend' }, el('span', { textContent: curtoTV(e) + (e.funcao === 'Adjunto ao Superior de Dia' ? ' (Adj)' : '') + ' · ' + (e.codigo === 'C1' ? 'Dia' : 'Noite') }), el('b', { textContent: br(e.data).slice(0, 5) })))
      .concat(pend.length > 9 ? [el('p', { className: 'tv-vazio', textContent: '+ ' + (pend.length - 9) + ' pendência(s) mais antiga(s)' })] : [])
      : [el('p', { className: 'tv-vazio', textContent: 'Nenhum relatório pendente.' })]));
    $('tvPendSub').textContent = 'Escala de ' + MESES[hojeD.getMonth()].toLowerCase() + ' · serviços já cumpridos';
    // produtividade da Força Leste no recorte dos filtros
    const fl = current.filter(r => r.prod), soma = k => fl.reduce((a, r) => a + (Number(r.prod[k]) || 0), 0);
    const PROD = [['Intervenções (total)', 'Intervenções'], ['Notificações extraídas', 'Notificações extraídas'], ['Pessoas abordadas', 'Pessoas abordadas'], ['Equipamentos sonoros apreendidos', 'Equip. sonoros apreendidos'], ['Pessoas conduzidas à Delegacia', 'Conduzidos à Delegacia'], ['TCOs lavrados', 'TCOs lavrados'], ['Armas de fogo apreendidas', 'Armas de fogo'], ['Apreensões de droga', 'Apreensões de droga']];
    $('tvInt').textContent = fl.length ? soma('Intervenções (total)') : '0'; $('tvIntS').textContent = fl.length + ' relatório(s) da operação · ' + periodo;
    $('tvProdSub').textContent = fl.length ? fl.length + ' relatório(s) · ' + periodo + (u ? ' · ' + u : '') : 'Nenhum relatório da operação em ' + periodo;
    $('tvProd').replaceChildren(...PROD.map(([k, label]) => el('div', { className: 'tv-pi' }, el('strong', { textContent: fl.length ? String(soma(k)) : '0' }), el('small', { textContent: label }))));
  }
  setInterval(() => { if ($('tv').classList.contains('active')) { delete cache[fA.value]; delete cache[anoAtual]; escMes = null; refresh(); } }, 5 * 60 * 1000);

  /* ---------- relatórios de serviço ---------- */
  async function pdf(id, btn) {
    btn.disabled = true; btn.textContent = 'Gerando…';
    try {
      const rep = await rpc('admin_ler_relatorio', { p_id: id });
      const bytes = await CPRLReportPdf.create(rep);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = el('a', { href: url, download: 'CPRL_Relatorio_' + rep.data.fields['Data do serviço'] + '_' + rep.id + '.pdf' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { $('servStatus').hidden = false; $('servStatus').textContent = 'Não foi possível gerar o PDF: ' + e.message; }
    finally { btn.disabled = false; btn.textContent = 'PDF'; }
  }
  function acts(r) {
    const b = el('button', { type: 'button', className: 'btn outline', textContent: 'PDF' }); b.onclick = () => pdf(r.id, b);
    return el('div', { className: 'row-acts' }, el('a', { className: 'btn', href: 'index.html?editar=' + encodeURIComponent(r.id), textContent: 'Abrir / corrigir', style: 'text-decoration:none' }), b);
  }
  function renderServico() {
    const q = norm($('sBusca').value.trim()), t = $('sTurno').value, p = $('sPend').value;
    const rows = current.filter(r => (!q || norm([r.oficial, r.matricula, r.unidade, r.vtr, r.funcao].join(' ')).includes(q)) && (!t || turnoCurto(r.turno) === t) && (!p || (p === 'sim') === !!r.pendencia));
    $('servTag').textContent = rows.length + ' RELATÓRIO(S)';
    $('servBody').replaceChildren(...(rows.length ? rows.map(r => el('tr', {},
      el('td', { textContent: br(r.data) }), el('td', { textContent: turnoCurto(r.turno) }),
      el('td', {}, el('b', { textContent: r.oficial }), el('br'), el('small', { className: 'muted', textContent: 'Mat. ' + r.matricula + ' · enviado ' + hora(r.enviado_em) + (r.versao > 1 ? ' · v' + r.versao : '') }),
        r.prod ? el('div', { className: 'prod-mini', textContent: 'Produtividade: ' + Object.entries(r.prod).map(([k, v]) => k + ': ' + v).join(' · ') }) : null),
      el('td', { textContent: r.funcao }), el('td', { textContent: r.unidade }), el('td', { textContent: r.superior || '—' }),
      el('td', {}, el('span', { className: 'pill' + (r.pendencia ? ' warn' : ' ok'), textContent: r.pendencia ? 'Com pendência' : 'Sem pendência' })),
      el('td', {}, acts(r)))) : [el('tr', {}, el('td', { colSpan: 8, className: 'muted', textContent: 'Nenhum relatório no recorte. Ajuste os filtros no Dashboard.' }))]));
  }
  ['sBusca', 'sTurno', 'sPend'].forEach(id => $(id).addEventListener('input', renderServico));
  [fU, fM, fA].forEach(s => s.addEventListener('change', refresh)); [fA1, fA2].forEach(s => s.addEventListener('change', compare));

  /* ---------- calendário ---------- */
  function calendarPanel(root) {
    // Layout no estilo do painel "dz" (modelo Micareta 2026 · CPR-Leste): faixa de meses, indicadores, painéis.
    let ano = hojeD.getFullYear(), mes = hojeD.getMonth(), sel = null, rows = [], esc = [];
    const MES3 = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
    const ctrl = (t, title) => el('button', { type: 'button', className: 'dz-ctrl', textContent: t, title, ariaLabel: title });
    const prev = ctrl('‹', 'Mês anterior'), next = ctrl('›', 'Próximo mês'), btnHoje = el('button', { type: 'button', className: 'dz-day dz-hoje', textContent: 'HOJE' });
    const btnFull = ctrl('⛶', 'Tela cheia (modo TV)'), btnAtu = ctrl('↻', 'Atualizar agora');
    const chips = el('span', { className: 'dz-dates' }), conta = el('span', { className: 'dz-count' });
    const headline = el('div', { className: 'dz-headline' }), src = el('div', { className: 'dz-src' });
    const kpi = (cls, label) => { const v = el('div', { className: 'dz-kval', textContent: '—' }), n = el('div', { className: 'dz-knote' }); return { box: el('div', { className: 'dz-kpi ' + cls }, el('div', { className: 'dz-klabel', textContent: label }), v, n), v, n }; };
    const kEsc = kpi('', 'Serviços na escala'), kOk = kpi('blue', 'Relatórios enviados'), kPen = kpi('red', 'Relatórios pendentes'), kFut = kpi('amber', 'Ainda não executados');
    const panel = (title, sub, tag, body, cls) => el('section', { className: 'dz-panel ' + (cls || '') },
      el('div', { className: 'dz-phead' }, el('div', {}, el('div', { className: 'dz-ptitle', textContent: title }), sub ? el('div', { className: 'dz-psub', textContent: sub }) : null), tag ? el('span', { className: 'dz-tag', textContent: tag }) : null),
      el('div', { className: 'dz-pbody' }, body));
    const grid = el('div', { className: 'cal-grid' });
    const legenda = el('div', { className: 'cal-leg' }, el('span', {}, el('i', { className: 'st-pend' }), 'Relatório pendente'), el('span', {}, el('i', { className: 'st-ok' }), 'Relatório enviado'), el('span', {}, el('i', { className: 'st-fut' }), 'Ainda não executado'), el('span', { textContent: '✓ enviou · (Adj) Adjunto ao Superior de Dia · demais: Coordenador Regional' }));
    const pendList = el('div', { className: 'dz-ranks' }), proxList = el('div', { className: 'dz-ranks' });
    const pendInsight = el('div', { className: 'dz-insight' }), dayBody = el('div');
    const dayPanel = panel('Detalhe do dia', 'Escala e relatórios recebidos', 'DIA', dayBody, 'dz-full');
    const dayTitle = dayPanel.querySelector('.dz-ptitle');
    root.replaceChildren(
      el('div', { className: 'dz-top' }, el('span', { className: 'dz-dlabel', textContent: 'MÊS' }), prev, chips, next, conta, btnHoje, btnAtu, btnFull),
      el('div', { className: 'dz-head' }, headline, src),
      el('div', { className: 'dz-kpis n4' }, kEsc.box, kOk.box, kPen.box, kFut.box),
      el('div', { className: 'dz-main' },
        panel('Calendário do mês', 'Coordenador Regional e Adjunto ao Superior de Dia · pela data do serviço', 'ESCALA', el('div', {}, legenda, grid), 'dz-calp'),
        el('div', { className: 'dz-side' },
          panel('Relatórios pendentes', 'Serviços já realizados sem relatório', 'COBRAR', el('div', {}, pendList, pendInsight)),
          panel('Próximos serviços', 'A partir de hoje', 'ESCALA', proxList))),
      dayPanel);

    const curto = e => { const nm = String(e.nome || e.oficial || '').replace(/^(Cel|Ten Cel|Maj|Cap|Ten|Asp Of)\s+PM\s+/i, '').trim(); const p = nm.split(' ').filter(w => !/^(de|da|do|das|dos|e)$/i.test(w)); return 'Cap ' + (p[0] || '') + (p.length > 1 ? ' ' + p[p.length - 1] : ''); };
    const turnoTxt = e => e.codigo === 'C1' ? 'Dia' : e.codigo === 'C2' ? 'Noite' : e.codigo;
    const adj = e => e.funcao === 'Adjunto ao Superior de Dia' ? ' (Adj)' : '';
    const rank = (cor, txt, num, onclick) => el('div', { className: 'dz-rank' + (onclick ? ' clic' : ''), onclick }, el('span', {}, el('i', { className: 'dz-dot', style: 'background:' + cor }), txt), el('b', { textContent: num }));

    function showDay(d) {
      sel = d; [...grid.querySelectorAll('.cal-cell')].forEach(c => c.classList.toggle('sel', c.dataset.d === d));
      const items = rows.filter(r => r.data === d), escDia = esc.filter(e => e.data === d);
      dayTitle.textContent = 'Detalhe do dia · ' + br(d);
      const escRows = escDia.map(e => {
        const st = e.relatorio ? ['ok', 'Relatório enviado'] : d < HOJE ? ['pend', 'Sem relatório'] : ['fut', d === HOJE ? 'De serviço hoje' : 'Previsto'];
        return el('div', { className: 'dz-item' },
          el('div', {}, el('b', { textContent: (e.codigo === 'C1' ? 'Dia · 07h às 19h' : e.codigo === 'C2' ? 'Noite · 19h às 07h' : e.codigo) + ' — ' + e.oficial }),
            el('div', { className: 'dz-meta', textContent: [e.funcao, e.opm, 'Matrícula ' + e.matricula, e.telefone ? fmtTel(e.telefone) : ''].filter(Boolean).join(' · ') })),
          el('span', { className: 'dz-st ' + st[0], textContent: st[1] }));
      });
      const repRows = items.map(r => el('div', { className: 'dz-item' },
        el('div', {}, el('b', { textContent: turnoCurto(r.turno) + ' · ' + r.oficial }),
          el('div', { className: 'dz-meta', textContent: [r.funcao, r.unidade, 'Matrícula ' + r.matricula, r.superior ? 'Superior de Dia: ' + r.superior.trim() : '', 'Enviado em ' + hora(r.enviado_em) + (r.versao > 1 ? ' · editado (v' + r.versao + ')' : '')].filter(Boolean).join(' · ') })),
        acts(r)));
      dayBody.replaceChildren(
        el('div', { className: 'dz-sub', textContent: 'Escala' }), ...(escRows.length ? escRows : [el('p', { className: 'dz-vazio', textContent: 'Sem escala cadastrada para este dia.' })]),
        el('div', { className: 'dz-sub', textContent: 'Relatórios recebidos (' + items.length + ')' }), ...(repRows.length ? repRows : [el('p', { className: 'dz-vazio', textContent: 'Nenhum relatório com esta data de serviço.' })]));
    }

    function render() {
      chips.replaceChildren(...MES3.map((m, i) => { const b = el('button', { type: 'button', className: 'dz-day' + (i === mes ? ' active' : ''), textContent: m, title: MESES[i] + ' de ' + ano }); b.onclick = () => { mes = i; sel = null; load(); }; return b; }));
      conta.textContent = ano;
      headline.textContent = MESES[mes] + ' de ' + ano + ' · escala e relatórios';
      src.textContent = 'Base do sistema · atualizado às ' + new Date().toLocaleTimeString('pt-BR');
      const first = new Date(ano, mes, 1).getDay(), dias = new Date(ano, mes + 1, 0).getDate();
      const cells = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'].map(w => el('div', { className: 'cal-wd', textContent: w }));
      for (let i = 0; i < first; i++) cells.push(el('div', { className: 'cal-vazio' }));
      for (let d = 1; d <= dias; d++) {
        const k = iso(ano, mes, d), its = rows.filter(r => r.data === k), es = esc.filter(e => e.data === k);
        const passado = k < HOJE, falta = es.filter(e => !e.relatorio).length;
        const cor = passado ? (falta ? 'st-pend' : (es.length || its.length ? 'st-ok' : '')) : (es.length ? (falta ? 'st-fut' : 'st-ok') : (its.length ? 'st-ok' : ''));
        const linhas = es.map(e => el('span', { className: 'cal-p' + (e.relatorio ? ' ok' : ''), title: e.oficial + ' · ' + e.funcao + ' · ' + (e.codigo === 'C1' ? 'Dia (07h às 19h)' : 'Noite (19h às 07h)') + (e.relatorio ? ' · relatório enviado' : passado ? ' · sem relatório' : '') },
          el('b', { textContent: (e.relatorio ? '✓ ' : '') + turnoTxt(e) }), ' ' + curto(e) + adj(e)));
        const extras = its.filter(r => !es.some(e => e.relatorio === r.id)).length;
        const b = el('button', { type: 'button', className: 'cal-cell ' + cor + (k === HOJE ? ' today' : ''), onclick: () => showDay(k) },
          el('span', { className: 'cal-n', textContent: String(d) }), ...linhas, extras ? el('span', { className: 'cal-x', textContent: '+' + extras + ' fora da escala' }) : null);
        b.dataset.d = k; cells.push(b);
      }
      grid.replaceChildren(...cells);
      // indicadores
      const pass = esc.filter(e => e.data < HOJE), pend = pass.filter(e => !e.relatorio), ok = esc.filter(e => e.relatorio), fut = esc.filter(e => e.data >= HOJE && !e.relatorio);
      kEsc.v.textContent = esc.length; kEsc.n.textContent = esc.length ? new Set(esc.map(e => e.matricula)).size + ' oficiais escalados no mês' : 'Sem escala cadastrada para o mês';
      kOk.v.textContent = ok.length; kOk.n.textContent = pass.length ? Math.round((pass.length - pend.length) / pass.length * 100) + '% dos serviços já realizados' : 'Nenhum serviço realizado ainda';
      kPen.v.textContent = pend.length; kPen.n.textContent = pend.length ? 'serviços realizados sem relatório' : 'Nenhuma pendência';
      kFut.v.textContent = fut.length; kFut.n.textContent = fut.length ? 'de hoje até o fim do mês' : 'Mês encerrado';
      // pendências e próximos
      pendList.replaceChildren(...(pend.length ? pend.slice().reverse().slice(0, 12).map(e => rank('#c62828', curto(e) + adj(e) + ' · ' + turnoTxt(e), br(e.data).slice(0, 5), () => showDay(e.data))) : [el('p', { className: 'dz-vazio', textContent: 'Nenhum relatório pendente no mês.' })]));
      pendInsight.textContent = pend.length > 12 ? 'Mostrando os 12 mais recentes de ' + pend.length + ' pendentes.' : (pend.length ? 'Clique para ver o dia.' : '');
      const prox = esc.filter(e => e.data >= HOJE).slice(0, 8);
      proxList.replaceChildren(...(prox.length ? prox.map(e => rank(e.relatorio ? '#1e5aa8' : '#c9a55f', curto(e) + adj(e) + ' · ' + turnoTxt(e), e.data === HOJE ? 'HOJE' : br(e.data).slice(0, 5), () => showDay(e.data))) : [el('p', { className: 'dz-vazio', textContent: 'Sem serviços futuros neste mês.' })]));
      const keep = sel && sel.startsWith(ano + '-' + pad(mes + 1)) ? sel : (ano === hojeD.getFullYear() && mes === hojeD.getMonth() ? HOJE : iso(ano, mes, 1));
      showDay(keep);
    }
    async function load() {
      src.textContent = 'Carregando…';
      const per = { p_inicio: iso(ano, mes, 1), p_fim: iso(ano, mes, new Date(ano, mes + 1, 0).getDate()) };
      try { [rows, esc] = await Promise.all([rpc('admin_calendario', per), rpc('admin_escala', per).catch(() => [])]); render(); } catch (e) { src.textContent = e.message; }
    }
    prev.onclick = () => { mes--; if (mes < 0) { mes = 11; ano--; } sel = null; load(); };
    next.onclick = () => { mes++; if (mes > 11) { mes = 0; ano++; } sel = null; load(); };
    btnHoje.onclick = () => { ano = hojeD.getFullYear(); mes = hojeD.getMonth(); sel = null; load(); };
    btnAtu.onclick = load;
    btnFull.onclick = () => { if (!document.fullscreenElement) { (root.requestFullscreen ? root.requestFullscreen() : Promise.reject()).catch(() => {}); } else document.exitFullscreen && document.exitFullscreen(); };
    load();
  }

  /* ---------- oficiais ---------- */
  function officersPanel(root) {
    let rows = [], editing = null;
    const status = el('p', { className: 'muted', role: 'status' });
    const addBtn = el('button', { type: 'button', className: 'btn', textContent: '＋ Cadastrar oficial' });
    const search = el('input', { type: 'search', placeholder: 'Buscar por nome ou matrícula', ariaLabel: 'Buscar oficial' });
    const count = el('strong'), list = el('div');
    const fPosto = el('select', { id: 'of-posto' }); fPosto.add(new Option('Selecione', '')); POSTOS.forEach(p => fPosto.add(new Option(p, p)));
    const fNome = el('input', { id: 'of-nome', maxLength: 120, autocomplete: 'off' });
    const fMat = el('input', { id: 'of-mat', inputMode: 'numeric', maxLength: 16, autocomplete: 'off', placeholder: 'Até ' + MAT_MAX + ' dígitos' });
    const fMail = el('input', { id: 'of-mail', type: 'email', maxLength: 160 });
    const fTel = el('input', { id: 'of-tel', type: 'tel', inputMode: 'numeric', maxLength: 24, placeholder: 'DDD + número' });
    [[fMat, MAT_MAX], [fTel, 11]].forEach(([i, mx]) => i.addEventListener('input', () => { i.value = digits(i.value).slice(0, mx); }));
    const fSenha = el('input', { id: 'of-senha', type: 'password', maxLength: 72, autocomplete: 'new-password' });
    const fSenha2 = el('input', { id: 'of-senha2', type: 'password', maxLength: 72, autocomplete: 'new-password' });
    const fVer = el('input', { type: 'checkbox' }); fVer.onchange = () => { fSenha.type = fSenha2.type = fVer.checked ? 'text' : 'password'; };
    const fPapel = el('select', { id: 'of-papel' }); fPapel.add(new Option('Coordenador — envia relatórios', 'coordenador')); fPapel.add(new Option('Gestor — também acessa este painel', 'gestor'));
    const senhaLabel = el('label', { htmlFor: 'of-senha' });
    const cell = (label, input, wide) => el('div', { className: wide ? 'wide' : '' }, el('label', { htmlFor: input.id, textContent: label }), input);
    const fStatus = el('p', { className: 'wide', role: 'status', style: 'color:var(--red);margin:0' });
    const save = el('button', { type: 'submit', className: 'btn', textContent: 'Salvar' }), cancel = el('button', { type: 'button', className: 'btn outline', textContent: 'Cancelar' });
    const fTitle = el('h3', { className: 'wide' });
    const fForm = el('form', { className: 'of-form hidden', noValidate: true }, fTitle, cell('Posto *', fPosto), cell('Nome completo *', fNome), cell('Matrícula *', fMat), cell('Papel', fPapel),
      el('div', {}, senhaLabel, fSenha, el('label', { className: 'of-ver' }, fVer, ' Mostrar senha')), cell('Confirmar senha', fSenha2), cell('E-mail *', fMail), cell('Telefone (WhatsApp) *', fTel), fStatus, el('div', { className: 'wide acts' }, cancel, save));
    const openForm = o => {
      editing = o || null; fTitle.textContent = o ? 'Editar oficial' : 'Cadastrar oficial'; fStatus.textContent = '';
      fPosto.value = o ? o.posto : ''; fNome.value = o ? o.nome : ''; fMat.value = o ? o.matricula : ''; fTel.value = o ? (o.telefone || '') : ''; fMail.value = o ? (o.email || '') : ''; fPapel.value = o ? (o.papel || 'coordenador') : 'coordenador';
      fSenha.value = fSenha2.value = '';
      senhaLabel.textContent = !o ? 'Senha * (mín. 8 caracteres)' : o.tem_login ? 'Nova senha (em branco = manter)' : 'Senha * (criar login)';
      [fPosto, fNome, fMat, fTel, fMail, fSenha, fSenha2].forEach(i => mark(i, false));
      fForm.classList.remove('hidden'); addBtn.classList.add('hidden'); fPosto.focus();
    };
    const closeForm = () => { fForm.classList.add('hidden'); addBtn.classList.remove('hidden'); editing = null; };
    addBtn.onclick = () => openForm(); cancel.onclick = closeForm;
    fForm.onsubmit = async e => {
      e.preventDefault();
      const needPw = !editing || !editing.tem_login;
      const checks = [[fPosto, !fPosto.value, 'Selecione o posto.'], [fNome, fNome.value.trim().length < 3, 'Informe o nome completo.'], [fMat, !/^\d{1,8}$/.test(fMat.value), 'Até ' + MAT_MAX + ' dígitos.'],
        [fSenha, (needPw && !fSenha.value) || (fSenha.value && fSenha.value.length < 8), 'Mínimo 8 caracteres.'], [fSenha2, fSenha.value !== fSenha2.value, 'As senhas não conferem.'],
        [fMail, !fMail.value || !fMail.checkValidity(), 'Informe um e-mail válido.'], [fTel, !/^\d{10,11}$/.test(fTel.value), 'DDD + número (10 ou 11 dígitos).']];
      checks.forEach(([i, bad, m]) => mark(i, bad, m)); const first = checks.find(c => c[1]); if (first) { first[0].focus(); return; }
      save.disabled = true; save.textContent = 'Salvando…';
      try {
        const o = await saveOfficer({ id: editing ? editing.id : null, posto: fPosto.value, nome: fNome.value, matricula: fMat.value, telefone: fTel.value, email: fMail.value, papel: fPapel.value, senha: fSenha.value });
        const novo = !editing; closeForm(); await load();
        status.textContent = o.aviso || (novo ? 'Oficial cadastrado com login (' + o.email + ').' : 'Cadastro atualizado.');
      } catch (err) { fStatus.textContent = err.message; } finally { save.disabled = false; save.textContent = 'Salvar'; }
    };
    function card(o) {
      const info = ['Matrícula ' + o.matricula, o.telefone ? fmtTel(o.telefone) : '', o.email || '', o.papel === 'gestor' ? 'Gestor' : '', o.tem_login ? 'Com login' : 'Sem login', (o.relatorios || 0) + ' relatório(s) enviado(s)'].filter(Boolean).join(' · ');
      const actions = el('div', { className: 'of-actions' });
      if (o.ativo && o.telefone) {
        const msg = 'Olá, ' + o.posto + ' ' + o.nome + '. Acesse o Relatório de Serviço do CPR-L:\n' + SITE + '\n\nEntre com o seu e-mail (' + o.email + ') e a sua senha. Se não lembrar a senha, use "Esqueci minha senha".';
        actions.append(el('a', { className: 'btn-wa', href: 'https://wa.me/55' + digits(o.telefone) + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', textContent: 'Enviar acesso no WhatsApp' }));
      }
      actions.append(el('button', { type: 'button', className: 'btn outline', textContent: 'Editar', onclick: () => openForm(o) }));
      const confirmBtn = (label, ask, run) => { const b = el('button', { type: 'button', className: 'btn outline', textContent: label }); b.onclick = async () => { if (!b.dataset.ask) { b.dataset.ask = '1'; b.textContent = ask; setTimeout(() => { if (b.isConnected) { delete b.dataset.ask; b.textContent = label; } }, 5000); return; } b.disabled = true; try { await run(); } catch (err) { status.textContent = err.message; b.disabled = false; } }; return b; };
      actions.append(o.ativo
        ? confirmBtn('Desativar', 'Confirmar desativação', async () => { await rpc('admin_status_oficial', { p_id: o.id, p_ativo: false }); await load(); status.textContent = o.posto + ' ' + o.nome + ' desativado. Ele não consegue mais entrar nem enviar relatórios.'; })
        : el('button', { type: 'button', className: 'btn outline', textContent: 'Reativar', onclick: async () => { try { await rpc('admin_status_oficial', { p_id: o.id, p_ativo: true }); await load(); status.textContent = 'Oficial reativado.'; } catch (err) { status.textContent = err.message; } } }));
      return el('div', { className: 'of-card' + (o.ativo ? '' : ' inactive') },
        el('div', { className: 'of-top' }, el('b', { textContent: o.posto + ' ' + o.nome }), el('span', { className: 'pill' + (o.ativo ? ' ok' : ' warn'), textContent: o.ativo ? 'Ativo' : 'Desativado' })),
        el('div', { className: 'muted', style: 'font-size:12px;margin-top:4px', textContent: info }), actions);
    }
    function render() {
      const q = norm(search.value.trim()), shown = rows.filter(o => !q || norm(o.nome + ' ' + o.matricula + ' ' + o.posto).includes(q));
      count.textContent = rows.length ? rows.filter(o => o.ativo).length + ' oficial(is) ativo(s) · ' + rows.length + ' cadastrado(s)' : 'Nenhum oficial cadastrado';
      list.replaceChildren(...shown.map(card)); if (rows.length && !shown.length) list.append(el('p', { className: 'muted', textContent: 'Nenhum oficial encontrado.' }));
    }
    async function load() { rows = await rpc('admin_listar_oficiais'); render(); }
    search.addEventListener('input', render);
    root.append(el('div', { className: 'of-head' }, count, addBtn), fForm, el('div', { className: 'field', style: 'margin-bottom:6px' }, search), status, list);
    list.textContent = 'Carregando oficiais…'; load().catch(e => { list.replaceChildren(); status.textContent = e.message; });
  }

  /* ---------- início ---------- */
  (async function start() {
    if (!(await token())) return toLogin();
    let admin = false; try { admin = (await rpc('e_admin')) === true; } catch {}
    if (!admin) return location.replace('index.html?form=1');
    $('quem').textContent = sess.email || 'gestor';
    try { const cfg = await rpc('obter_configuracao', {}, true); (cfg.units || []).forEach(u => fU.add(new Option(u, u))); } catch {}
    $('loading').remove();
    const aba = new URLSearchParams(location.search).get('aba'); if (aba && $(aba)) go(aba);
    refresh();
  })();

  /* ---------- aviso de versão nova (abas antigas abertas) ---------- */
  (function () {
    const APP_V = '20261216m';
    let shown = false;
    async function check() {
      if (shown || document.hidden) return;
      try {
        const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' });
        const v = r.ok ? (await r.text()).trim() : '';
        if (v && v !== APP_V) {
          shown = true;
          const bar = document.createElement('div');
          bar.setAttribute('role', 'alert');
          bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;background:#1d2421;color:#fff;border-left:4px solid #b69b56;border-radius:10px;padding:14px 16px;display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;box-shadow:0 8px 24px #0005;font:14px system-ui,sans-serif';
          const t = document.createElement('span'); t.textContent = 'Há uma versão nova do site. Clique em Atualizar antes de continuar (se estiver preenchendo um relatório, copie os textos antes).';
          const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Atualizar'; b.style.cssText = 'background:#b69b56;color:#1d2421;border:0;border-radius:8px;padding:10px 16px;font-weight:700;cursor:pointer';
          b.onclick = () => location.reload();
          bar.append(t, b); document.body.append(bar);
        }
      } catch {}
    }
    setInterval(check, 120000); document.addEventListener('visibilitychange', check); setTimeout(check, 5000);
  })();
})();
