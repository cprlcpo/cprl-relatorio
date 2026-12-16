/* CPR-L | Acesso por login (oficial e gestor), autocadastro, recuperação de senha
   e painel do gestor (aba Oficiais). Carregado depois de prompt-standard.js; usa as
   funções globais do index.html (configured, authRequest, adminToken, setSession,
   adminSession, openAdmin, restore, payload, call, mark, form, BOOT, current, SB_URL, SB_KEY). */
(function () {
  'use strict';
  const POSTOS = ['Maj PM', 'Cap PM', 'Ten PM', 'Asp Of PM'];
  const MAT_MAX = 8;
  const el = (tag, props, ...kids) => { const n = document.createElement(tag); Object.assign(n, props || {}); kids.forEach(k => k != null && n.append(k)); return n; };
  const digits = v => String(v || '').replace(/\D/g, '');
  const fmtTel = t => { t = digits(t); if (t.startsWith('55') && t.length >= 12) t = t.slice(2); return t.length === 11 ? '(' + t.slice(0, 2) + ') ' + t.slice(2, 7) + '-' + t.slice(7) : t.length === 10 ? '(' + t.slice(0, 2) + ') ' + t.slice(2, 6) + '-' + t.slice(6) : t; };
  const SITE = BOOT.base;
  try { localStorage.removeItem('cprl-acesso-oficial'); } catch {}

  async function rpc(fn, args, admin) {
    if (!configured()) throw new Error('Integração com o Supabase não configurada (config.js).');
    const headers = { 'Content-Type': 'application/json', apikey: SB_KEY };
    const t = await adminToken();
    if (admin && !t) { showGate('login', 'Sua sessão expirou. Entre novamente.'); throw new Error('Sua sessão expirou. Entre novamente.'); }
    headers.Authorization = 'Bearer ' + (t || SB_KEY);
    let res;
    try { res = await fetch(SB_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers, body: JSON.stringify(args || {}) }); }
    catch { throw new Error('Não foi possível conectar. Verifique a internet e tente novamente.'); }
    let data = null; try { data = await res.json(); } catch {}
    if (!res.ok) {
      if (data && data.code === 'P0001' && data.message) throw new Error(data.message);
      if (res.status === 401) { setSession(null); showGate('login', 'Sua sessão expirou. Entre novamente.'); throw new Error('Sua sessão expirou. Entre novamente.'); }
      throw new Error('Falha no banco de dados' + (data && data.code ? ' (' + data.code + ')' : '') + '. Tente novamente.');
    }
    return data;
  }
  async function fn(name, body, token) {
    let res; try { res = await fetch(SB_URL + '/functions/v1/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + (token || SB_KEY) }, body: JSON.stringify(body) }); }
    catch { throw new Error('Não foi possível conectar. Verifique a internet e tente novamente.'); }
    const data = await res.json().catch(() => null);
    if (!res.ok) { if (res.status === 401 && token) { setSession(null); throw new Error('Sua sessão expirou. Entre novamente.'); } throw new Error((data && (data.message || data.msg)) || 'Não foi possível salvar o cadastro.'); }
    return data;
  }
  async function saveOfficer(p) { const t = await adminToken(); if (!t) throw new Error('Sua sessão expirou. Entre novamente.'); return fn('cadastrar-oficial', p, t); }

  /* ---------------- Identidade do oficial no formulário ---------------- */
  let officer = null, gestor = false;
  const banner = el('div', { className: 'acesso-box hidden', role: 'status' });
  document.getElementById('ident').before(banner);
  function lockIdentity(o) {
    const posto = form.elements['Posto do oficial'], nome = form.elements['Oficial'], mat = form.elements['Matrícula'];
    if (![...posto.options].some(x => x.value === o.posto)) posto.add(new Option(o.posto, o.posto));
    posto.value = o.posto; nome.value = o.nome; mat.value = o.matricula;
    [...posto.options].forEach(x => { x.disabled = x.value !== o.posto; });
    [nome, mat].forEach(i => { i.readOnly = true; });
    [posto, nome, mat].forEach(i => { i.classList.add('locked'); mark(i, false); });
    form.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function unlockIdentity() {
    const posto = form.elements['Posto do oficial'];
    [...posto.options].forEach(x => { x.disabled = false; });
    [form.elements['Oficial'], form.elements['Matrícula']].forEach(i => { i.readOnly = false; });
    [posto, form.elements['Oficial'], form.elements['Matrícula']].forEach(i => i.classList.remove('locked'));
  }
  function showBanner() {
    const who = officer ? officer.posto + ' ' + officer.nome : (adminSession && adminSession.email) || '';
    const info = officer ? 'Matrícula ' + officer.matricula + '. Posto, nome e matrícula vêm do seu cadastro.' : 'Conectado como gestor. Para enviar relatórios, a conta precisa ter cadastro de oficial.';
    const kids = [el('div', {}, el('strong', { textContent: 'Conectado: ' + who }), el('span', { textContent: info }))];
    const btns = el('div', { className: 'acesso-btns' });
    if (gestor) btns.append(el('button', { type: 'button', className: 'secondary', textContent: 'Painel do gestor', onclick: () => openAdmin() }));
    btns.append(el('button', { type: 'button', className: 'secondary', textContent: 'Sair', onclick: logout }));
    kids.push(btns); banner.replaceChildren(...kids); banner.classList.remove('hidden');
  }
  const baseRestore = restore;
  restore = function (report) { unlockIdentity(); const r = baseRestore(report); if (officer && !adminEditing) lockIdentity(officer); return r; };

  // Envio do relatório: sempre com o login do oficial.
  const baseCall = call;
  call = async function (action, ...args) {
    if (action === 'adminSaveReport' && !gestor) throw new Error('Este relatório foi aberto pelo painel do gestor. Saia e entre novamente para enviar um relatório novo');
    if (action !== 'saveReport') return baseCall(action, ...args);
    if (!configured()) throw new Error('Integração com o Supabase não configurada (config.js).');
    const t = await adminToken();
    if (!t) { showGate('login', 'Sua sessão expirou. Entre novamente; os dados do relatório continuam no formulário.'); throw new Error('Faça login para enviar o relatório'); }
    let res; try { res = await fetch(SB_URL + '/rest/v1/rpc/salvar_relatorio', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + t }, body: JSON.stringify({ p: args[0] }) }); }
    catch { throw new Error('Não foi possível conectar. Verifique a internet e tente novamente.'); }
    let data = null; try { data = await res.json(); } catch {}
    if (!res.ok) {
      if (res.status === 401) { setSession(null); showGate('login', 'Sua sessão expirou. Entre novamente; os dados do relatório continuam no formulário.'); throw new Error('Sessão expirada'); }
      throw new Error((data && data.code === 'P0001' && data.message) || 'Falha no banco de dados' + (data && data.code ? ' (' + data.code + ')' : '') + '. Tente novamente.');
    }
    if (data && data.token) data.editUrl = BOOT.base + '?id=' + encodeURIComponent(data.id) + '#chave=' + encodeURIComponent(data.token);
    return data;
  };

  /* ---------------- Tela de acesso (login obrigatório) ---------------- */
  const gate = el('div', { className: 'gate', id: 'gate', role: 'dialog' }); gate.setAttribute('aria-modal', 'true'); gate.setAttribute('aria-labelledby', 'gate-title');
  const gateCard = el('div', { className: 'gate-card' });
  gate.append(el('div', { className: 'gate-brand' }, el('strong', { textContent: 'CPR-L | Relatório de serviço' }), el('span', { textContent: 'Região Maria Quitéria' })), gateCard);
  document.body.append(gate);
  const page = [document.querySelector('header'), document.querySelector('main'), document.querySelector('.footer')].filter(Boolean);
  function setGate(on) { gate.classList.toggle('hidden', !on); page.forEach(x => { x.inert = on; }); document.body.classList.toggle('gate-open', on); }
  const field = (label, input, wide) => el('div', { className: wide ? 'wide' : '' }, el('label', { htmlFor: input.id, textContent: label }), input);
  const pwField = (id, label, autocomplete) => {
    const i = el('input', { type: 'password', id, required: true, maxLength: 72, autocomplete });
    const v = el('input', { type: 'checkbox' }); v.onchange = () => { i.type = v.checked ? 'text' : 'password'; };
    return { input: i, cell: el('div', {}, el('label', { htmlFor: id, textContent: label }), i, el('label', { className: 'of-ver' }, v, ' Mostrar senha')) };
  };
  const linkBtn = (text, onclick) => el('button', { type: 'button', className: 'gate-link', textContent: text, onclick });
  function errorOn(i, msg) { mark(i, true); if (msg) i.parentElement.querySelector('.error-msg').textContent = msg; }

  async function afterLogin(s) {
    setSession(s);
    const t = s.access_token, h = { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + t };
    const [ra, rc] = await Promise.all([
      fetch(SB_URL + '/rest/v1/rpc/e_admin', { method: 'POST', headers: h, body: '{}' }),
      fetch(SB_URL + '/rest/v1/rpc/meu_cadastro', { method: 'POST', headers: h, body: '{}' })]);
    gestor = ra.ok && (await ra.json().catch(() => false)) === true;
    const cad = await rc.json().catch(() => null);
    if (rc.ok) { officer = cad; if (adminEditing && !gestor) { adminEditing = false; current = { id: '', version: 0, token: '', nonce: crypto.randomUUID() }; form.reset(); syncSuperior(); document.querySelector('h1').textContent = 'Relatório de serviço'; history.replaceState(null, '', location.pathname); } lockIdentity(cad); }
    else { officer = null; unlockIdentity(); if (!gestor) { setSession(null); throw new Error((cad && cad.code === 'P0001' && cad.message) || 'Não foi possível carregar seu cadastro.'); } }
    showBanner(); setGate(false);
    if (gestor && !officer) openAdmin();
  }
  async function logout() {
    const t = adminSession && adminSession.access_token;
    if (t) fetch(SB_URL + '/auth/v1/logout', { method: 'POST', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + t } }).catch(() => {});
    setSession(null); officer = null; gestor = false; adminEditing = false;
    try { sessionStorage.setItem('cprl-saiu', '1'); } catch {}
    location.replace(location.pathname); // recarrega sem relatório aberto nem dados do gestor
  }

  function showGate(view, msg) {
    setGate(true);
    ({ login: viewLogin, cadastro: viewSignup, esqueci: viewForgot }[view] || viewLogin)(msg);
  }
  function viewLogin(msg) {
    const email = el('input', { type: 'email', id: 'lg-email', required: true, autocomplete: 'username', maxLength: 160 });
    const pw = pwField('lg-pass', 'Senha', 'current-password'); pw.cell.className = 'wide';
    const st = el('p', { className: 'hint wide gate-status', role: 'status', textContent: msg || '' });
    const go = el('button', { type: 'submit', className: 'wide', textContent: 'Entrar' });
    const f = el('form', { className: 'grid', noValidate: true }, field('E-mail', email, true), pw.cell, st, go);
    f.onsubmit = async e => {
      e.preventDefault(); st.textContent = '';
      if (!email.value.trim() || !email.checkValidity()) return errorOn(email, 'Informe seu e-mail.');
      if (!pw.input.value) return errorOn(pw.input, 'Informe sua senha.');
      go.disabled = true; go.textContent = 'Entrando…';
      try { if (!configured()) throw new Error('Integração com o Supabase não configurada (config.js).'); await afterLogin(await authRequest('password', { email: email.value.trim(), password: pw.input.value })); }
      catch (err) { st.textContent = err.message; } finally { go.disabled = false; go.textContent = 'Entrar'; }
    };
    gateCard.replaceChildren(el('h2', { id: 'gate-title', textContent: 'Entrar' }), el('p', { className: 'sub', textContent: 'Faça login para preencher o relatório de serviço.' }), f,
      el('div', { className: 'gate-links' }, linkBtn('Esqueci minha senha', () => showGate('esqueci')), el('span', { textContent: 'Ainda não tem cadastro?' }), linkBtn('Cadastre-se', () => showGate('cadastro'))));
    email.focus();
  }
  function viewSignup() {
    const posto = el('select', { id: 'cd-posto', required: true }); posto.add(new Option('Selecione', '')); POSTOS.forEach(x => posto.add(new Option(x, x)));
    const nome = el('input', { id: 'cd-nome', required: true, maxLength: 120, autocomplete: 'name' });
    const mat = el('input', { id: 'cd-mat', required: true, inputMode: 'numeric', maxLength: 16, autocomplete: 'off', placeholder: 'Até ' + MAT_MAX + ' dígitos' });
    const pw = pwField('cd-senha', 'Senha * (mínimo 8 caracteres)', 'new-password');
    const pw2 = pwField('cd-senha2', 'Confirmar senha *', 'new-password');
    const mail = el('input', { id: 'cd-mail', type: 'email', required: true, maxLength: 160, autocomplete: 'email', placeholder: 'nome@exemplo.com' });
    const tel = el('input', { id: 'cd-tel', type: 'tel', required: true, inputMode: 'numeric', maxLength: 24, autocomplete: 'tel', placeholder: 'DDD + número, ex.: 71999998888' });
    [[mat, MAT_MAX], [tel, 11]].forEach(([i, max]) => i.addEventListener('input', () => { i.value = digits(i.value).slice(0, max); }));
    const st = el('p', { className: 'hint wide gate-status', role: 'status' });
    const go = el('button', { type: 'submit', className: 'wide', textContent: 'Salvar cadastro' });
    const f = el('form', { className: 'grid', noValidate: true },
      field('Posto *', posto), field('Nome completo *', nome), field('Matrícula *', mat, true), pw.cell, pw2.cell, field('E-mail *', mail), field('Telefone (WhatsApp) *', tel), st, go);
    f.onsubmit = async e => {
      e.preventDefault(); st.textContent = '';
      const checks = [[posto, !posto.value, ''], [nome, nome.value.trim().length < 3, 'Informe o nome completo.'],
        [mat, !/^\d{1,8}$/.test(mat.value), 'A matrícula deve ter até ' + MAT_MAX + ' dígitos.'],
        [pw.input, pw.input.value.length < 8, 'A senha deve ter pelo menos 8 caracteres.'],
        [pw2.input, !pw2.input.value || pw2.input.value !== pw.input.value, 'As senhas não conferem.'],
        [mail, !mail.value || !mail.checkValidity(), 'Informe um e-mail válido.'], [tel, !/^\d{10,11}$/.test(tel.value), 'Use DDD + número (10 ou 11 dígitos).']];
      checks.forEach(([i, bad, m]) => { mark(i, bad); if (bad && m && (i.value || i === pw2.input)) i.parentElement.querySelector('.error-msg').textContent = m; });
      const first = checks.find(c => c[1]); if (first) { first[0].focus(); return; }
      go.disabled = true; go.textContent = 'Salvando…';
      try {
        if (!configured()) throw new Error('Integração com o Supabase não configurada (config.js).');
        await fn('cadastrar-oficial', { posto: posto.value, nome: nome.value, matricula: mat.value, email: mail.value.trim(), telefone: tel.value, senha: pw.input.value });
        go.textContent = 'Entrando…';
        await afterLogin(await authRequest('password', { email: mail.value.trim(), password: pw.input.value }));
        info.textContent = 'Cadastro concluído. Bem-vindo, ' + officer.posto + ' ' + officer.nome + '.';
      } catch (err) { st.textContent = err.message; go.disabled = false; go.textContent = 'Salvar cadastro'; }
    };
    gateCard.replaceChildren(el('h2', { id: 'gate-title', textContent: 'Cadastro do oficial' }), el('p', { className: 'sub', textContent: 'Preencha seus dados e crie sua senha de acesso.' }), f,
      el('div', { className: 'gate-links' }, el('span', { textContent: 'Já tem cadastro?' }), linkBtn('Entrar', () => showGate('login'))));
    posto.focus();
  }
  function viewForgot() {
    const email = el('input', { type: 'email', id: 'fg-email', required: true, autocomplete: 'username', maxLength: 160 });
    const st = el('p', { className: 'hint wide gate-status', role: 'status' });
    const go = el('button', { type: 'submit', className: 'wide', textContent: 'Enviar link para nova senha' });
    const f = el('form', { className: 'grid', noValidate: true }, field('E-mail cadastrado', email, true), st, go);
    f.onsubmit = async e => {
      e.preventDefault(); st.textContent = '';
      if (!email.value.trim() || !email.checkValidity()) return errorOn(email, 'Informe seu e-mail.');
      go.disabled = true; go.textContent = 'Enviando…';
      try {
        const r = await fetch(SB_URL + '/auth/v1/recover?redirect_to=' + encodeURIComponent(SITE), { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY }, body: JSON.stringify({ email: email.value.trim() }) });
        if (r.status === 429) throw new Error('Muitos pedidos em pouco tempo. Aguarde alguns minutos e tente de novo.');
        if (!r.ok) throw new Error('Não foi possível enviar agora. Tente novamente.');
        st.textContent = 'Pronto. Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha. Confira também a caixa de spam.';
        go.textContent = 'Enviar novamente';
      } catch (err) { st.textContent = err.message; go.textContent = 'Enviar link para nova senha'; } finally { go.disabled = false; }
    };
    gateCard.replaceChildren(el('h2', { id: 'gate-title', textContent: 'Esqueci minha senha' }), el('p', { className: 'sub', textContent: 'Informe o e-mail do seu cadastro. Enviaremos um link para você criar uma nova senha.' }), f,
      el('div', { className: 'gate-links' }, linkBtn('Voltar para o login', () => showGate('login'))));
    email.focus();
  }
  function viewNewPassword(session) {
    setGate(true);
    const pw = pwField('np-senha', 'Nova senha (mínimo 8 caracteres)', 'new-password'); pw.cell.className = 'wide';
    const pw2 = pwField('np-senha2', 'Confirmar nova senha', 'new-password'); pw2.cell.className = 'wide';
    const st = el('p', { className: 'hint wide gate-status', role: 'status' });
    const go = el('button', { type: 'submit', className: 'wide', textContent: 'Salvar nova senha' });
    const f = el('form', { className: 'grid', noValidate: true }, pw.cell, pw2.cell, st, go);
    f.onsubmit = async e => {
      e.preventDefault(); st.textContent = '';
      if (pw.input.value.length < 8) return errorOn(pw.input, 'A senha deve ter pelo menos 8 caracteres.');
      if (pw2.input.value !== pw.input.value) return errorOn(pw2.input, 'As senhas não conferem.');
      go.disabled = true; go.textContent = 'Salvando…';
      try {
        const r = await fetch(SB_URL + '/auth/v1/user', { method: 'PUT', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ password: pw.input.value }) });
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(r.status === 401 ? 'O link expirou. Peça um novo em "Esqueci minha senha".' : /same|different/i.test((d && (d.msg || d.message)) || '') ? 'A nova senha deve ser diferente da anterior.' : 'Não foi possível salvar a nova senha.');
        await afterLogin(session); info.textContent = 'Senha alterada com sucesso.';
      } catch (err) { st.textContent = err.message; go.disabled = false; go.textContent = 'Salvar nova senha'; }
    };
    gateCard.replaceChildren(el('h2', { id: 'gate-title', textContent: 'Criar nova senha' }), f,
      el('div', { className: 'gate-links' }, linkBtn('Voltar para o login', () => showGate('login'))));
    pw.input.focus();
  }

  // Engrenagem: Sair (e Painel do gestor, para gestores).
  const menu = document.querySelector('.settings-menu');
  function buildMenu() {
    const items = [];
    if (gestor) items.push(el('button', { type: 'button', textContent: 'Painel do gestor', onclick: () => { document.querySelector('.settings').open = false; openAdmin(); } }));
    items.push(el('button', { type: 'button', textContent: 'Sair', onclick: () => { document.querySelector('.settings').open = false; logout(); } }));
    menu.replaceChildren(...items);
  }
  document.querySelector('.settings summary').addEventListener('click', buildMenu);

  // Início: link de nova senha, sessão salva ou tela de login.
  (async function start() {
    setGate(true); gateCard.replaceChildren(el('p', { className: 'sub', textContent: 'Carregando…' })); document.body.classList.add('gate-ready');
    const h = new URLSearchParams(location.hash.replace(/^#/, ''));
    if (h.get('type') === 'recovery' && h.get('access_token')) {
      history.replaceState(null, '', location.pathname + location.search);
      viewNewPassword({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') || '', expires_at: Date.now() + ((Number(h.get('expires_in')) || 3600) - 60) * 1000, email: '' });
      return;
    }
    if (h.get('error_code') || h.get('error')) {
      history.replaceState(null, '', location.pathname + location.search);
      showGate('login', /expired/i.test(h.get('error_code') || h.get('error_description') || '') ? 'O link de nova senha expirou. Peça outro em "Esqueci minha senha".' : 'Link inválido. Peça outro em "Esqueci minha senha".');
      return;
    }
    if (await adminToken()) { try { await afterLogin(adminSession); return; } catch {} }
    let saiu = false; try { saiu = sessionStorage.getItem('cprl-saiu') === '1'; sessionStorage.removeItem('cprl-saiu'); } catch {}
    showGate('login', saiu ? 'Você saiu.' : '');
  })();

  /* ---------------- Painel do gestor: aba Oficiais ---------------- */
  let wantedTab = '';
  const baseOpenAdmin = openAdmin;
  openAdmin = async function (tab) {
    if (tab) wantedTab = tab;
    const formFirst = wantedTab === 'oficiais';
    await baseOpenAdmin();
    const dlg = document.getElementById('admin-info'), bar = dlg.querySelector(':scope > .actions');
    if (!bar || dlg.querySelector('.admin-tabs')) return;
    [...bar.querySelectorAll('button')].forEach(b => { if (/Sair/.test(b.textContent)) b.remove(); });
    const list = bar.nextElementSibling, panel = el('div', { className: 'hidden' });
    const tRep = el('button', { type: 'button', textContent: 'Relatórios' }), tCal = el('button', { type: 'button', textContent: 'Calendário' }), tOf = el('button', { type: 'button', textContent: 'Oficiais' });
    [tRep, tCal, tOf].forEach(b => b.setAttribute('role', 'tab'));
    const tabs = el('div', { className: 'admin-tabs' }, tRep, tCal, tOf); tabs.setAttribute('role', 'tablist');
    const calPanel = el('div', { className: 'hidden' });
    bar.after(tabs); dlg.append(calPanel, panel); const hh = dlg.querySelector('h2'); if (hh) hh.textContent = 'Painel do gestor';
    const show = which => {
      const v = which === 'oficiais' || which === 'calendario' ? which : 'relatorios';
      if (list) list.classList.toggle('hidden', v !== 'relatorios'); calPanel.classList.toggle('hidden', v !== 'calendario'); panel.classList.toggle('hidden', v !== 'oficiais');
      tRep.setAttribute('aria-selected', String(v === 'relatorios')); tCal.setAttribute('aria-selected', String(v === 'calendario')); tOf.setAttribute('aria-selected', String(v === 'oficiais'));
      if (v === 'oficiais' && !panel.dataset.loaded) { panel.dataset.loaded = '1'; officersPanel(panel, formFirst); }
      if (v === 'calendario' && !calPanel.dataset.loaded) { calPanel.dataset.loaded = '1'; calendarPanel(calPanel, dlg); }
    };
    tRep.onclick = () => show('relatorios'); tCal.onclick = () => show('calendario'); tOf.onclick = () => show('oficiais');
    show(wantedTab); wantedTab = '';
  };

  /* ---------------- Painel do gestor: Calendário de relatórios ---------------- */
  function calendarPanel(root, dlg) {
    const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    const pad = n => String(n).padStart(2, '0');
    const iso = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
    const hoje = new Date(); let ano = hoje.getFullYear(), mes = hoje.getMonth(), sel = null, rows = [];
    const title = el('strong', { className: 'cal-title' });
    const prev = el('button', { type: 'button', className: 'secondary', textContent: '‹', ariaLabel: 'Mês anterior' });
    const next = el('button', { type: 'button', className: 'secondary', textContent: '›', ariaLabel: 'Próximo mês' });
    const today = el('button', { type: 'button', className: 'secondary', textContent: 'Hoje' });
    const resumo = el('p', { className: 'hint', role: 'status' });
    const grid = el('div', { className: 'cal-grid' });
    const dayBox = el('div', { className: 'cal-day' });
    root.append(el('div', { className: 'cal-head' }, prev, title, next, today), resumo, grid, dayBox);
    const fmtHora = t => { const d = new Date(t); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + ' às ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const turnoCurto = t => /^Diurno/.test(t || '') ? 'Diurno' : /^Noturno/.test(t || '') ? 'Noturno' : (t || '');
    function showDay(d) {
      sel = d; [...grid.querySelectorAll('.cal-cell')].forEach(c => c.classList.toggle('sel', c.dataset.d === d));
      const items = rows.filter(r => r.data === d);
      const [y, m, dd] = d.split('-');
      const head = el('h3', { textContent: dd + '/' + m + '/' + y + ' · ' + (items.length ? items.length + ' relatório(s)' : 'nenhum relatório') });
      const list = items.map(r => {
        const abrir = el('button', { type: 'button', className: 'secondary', textContent: 'Abrir relatório' });
        abrir.onclick = async () => { abrir.disabled = true; try { const rep = await call('adminReadReport', r.id); adminEditing = true; restore(rep); dlg.close(); document.getElementById('ident').scrollIntoView(); } catch (e) { resumo.textContent = e.message; abrir.disabled = false; } };
        return el('div', { className: 'cal-item' },
          el('div', {}, el('strong', { textContent: turnoCurto(r.turno) + ' · ' + r.oficial }),
            el('div', { className: 'hint', textContent: [r.funcao, r.unidade, 'Matrícula ' + r.matricula, r.superior ? 'Superior de Dia: ' + r.superior.trim() : '', 'Enviado em ' + fmtHora(r.enviado_em) + (r.versao > 1 ? ' · editado (v' + r.versao + ')' : '')].filter(Boolean).join(' · ') })),
          abrir);
      });
      dayBox.replaceChildren(head, ...(list.length ? list : [el('p', { className: 'hint', textContent: 'Nenhum oficial enviou relatório com esta data de serviço.' })]));
    }
    function render() {
      title.textContent = MESES[mes] + ' ' + ano;
      const first = new Date(ano, mes, 1).getDay(), dias = new Date(ano, mes + 1, 0).getDate();
      const cells = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(w => el('div', { className: 'cal-wd', textContent: w }));
      for (let i = 0; i < first; i++) cells.push(el('div', { className: 'cal-empty' }));
      for (let d = 1; d <= dias; d++) {
        const k = iso(ano, mes, d), its = rows.filter(r => r.data === k);
        const di = its.filter(r => /^Diurno/.test(r.turno)).length, no = its.filter(r => /^Noturno/.test(r.turno)).length;
        const b = el('button', { type: 'button', className: 'cal-cell' + (its.length ? ' has' : '') + (k === iso(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()) ? ' today' : ''), onclick: () => showDay(k) },
          el('span', { className: 'cal-n', textContent: String(d) }), its.length ? el('span', { className: 'cal-c', textContent: (di ? 'D ' + di : '') + (di && no ? ' · ' : '') + (no ? 'N ' + no : '') }) : null);
        b.dataset.d = k; b.setAttribute('aria-label', d + ' de ' + MESES[mes] + ': ' + its.length + ' relatório(s)');
        cells.push(b);
      }
      grid.replaceChildren(...cells);
      const ofs = new Set(rows.map(r => r.matricula)).size;
      resumo.textContent = rows.length ? rows.length + ' relatório(s) em ' + MESES[mes].toLowerCase() + ' · ' + ofs + ' oficial(is) · D = diurno, N = noturno. Toque no dia para ver quem enviou.' : 'Nenhum relatório em ' + MESES[mes].toLowerCase() + '.';
      const keep = sel && sel.startsWith(ano + '-' + pad(mes + 1)) ? sel : (ano === hoje.getFullYear() && mes === hoje.getMonth() ? iso(ano, mes, hoje.getDate()) : null);
      if (keep) showDay(keep); else dayBox.replaceChildren();
    }
    async function load() {
      resumo.textContent = 'Carregando…'; grid.replaceChildren();
      try { rows = await rpc('admin_calendario', { p_inicio: iso(ano, mes, 1), p_fim: iso(ano, mes, new Date(ano, mes + 1, 0).getDate()) }, true); render(); }
      catch (e) { resumo.textContent = e.message; }
    }
    prev.onclick = () => { mes--; if (mes < 0) { mes = 11; ano--; } load(); };
    next.onclick = () => { mes++; if (mes > 11) { mes = 0; ano++; } load(); };
    today.onclick = () => { ano = hoje.getFullYear(); mes = hoje.getMonth(); sel = null; load(); };
    load();
  }

  function officersPanel(root, openFormNow) {
    let rows = [];
    const status = el('p', { className: 'hint', role: 'status' });
    const addBtn = el('button', { type: 'button', textContent: '+ Cadastrar oficial' });
    const search = el('input', { type: 'search', placeholder: 'Buscar por nome ou matrícula', ariaLabel: 'Buscar oficial' });
    const count = el('strong');
    const head = el('div', { className: 'of-head' }, count, addBtn);
    const list = el('div', { className: 'of-list' });

    // Formulário de cadastro / edição
    const fPosto = el('select', { id: 'of-posto', required: true }); fPosto.add(new Option('Selecione', '')); POSTOS.forEach(p => fPosto.add(new Option(p, p)));
    const fNome = el('input', { id: 'of-nome', required: true, maxLength: 120, autocomplete: 'off' });
    const fMat = el('input', { id: 'of-mat', required: true, inputMode: 'numeric', maxLength: 16, autocomplete: 'off', placeholder: 'Até ' + MAT_MAX + ' dígitos' });
    const fTel = el('input', { id: 'of-tel', type: 'tel', required: true, inputMode: 'numeric', maxLength: 24, placeholder: 'DDD + número, ex.: 71999998888' });
    const fMail = el('input', { id: 'of-mail', type: 'email', required: true, maxLength: 160, placeholder: 'nome@exemplo.com' });
    [[fMat, MAT_MAX], [fTel, 11]].forEach(([i, max]) => i.addEventListener('input', () => { i.value = digits(i.value).slice(0, max); }));
    const fSenha = el('input', { id: 'of-senha', type: 'password', maxLength: 72, autocomplete: 'new-password' });
    const fVer = el('input', { type: 'checkbox', id: 'of-ver' }); fVer.onchange = () => { fSenha.type = fVer.checked ? 'text' : 'password'; };
    const senhaLabel = el('label', { htmlFor: 'of-senha' });
    const senhaCell = el('div', {}, senhaLabel, fSenha, el('label', { className: 'of-ver', htmlFor: 'of-ver' }, fVer, ' Mostrar senha'));
    const fPapel = el('select', { id: 'of-papel' }); fPapel.add(new Option('Coordenador — envia relatórios', 'coordenador')); fPapel.add(new Option('Gestor — também acessa o painel', 'gestor'));
    const cell = (label, input, wide) => el('div', { className: wide ? 'wide' : '' }, el('label', { htmlFor: input.id, textContent: label }), input);
    const fStatus = el('p', { className: 'hint wide', role: 'status' });
    const save = el('button', { type: 'submit', textContent: 'Salvar' });
    const cancel = el('button', { type: 'button', className: 'secondary', textContent: 'Cancelar' });
    const fTitle = el('h3', { className: 'wide' });
    const fForm = el('form', { className: 'grid of-form hidden', noValidate: true },
      fTitle, cell('Nome completo *', fNome, true), cell('Posto *', fPosto), cell('Matrícula *', fMat),
      cell('E-mail *', fMail), cell('Telefone (WhatsApp) *', fTel), senhaCell, cell('Papel', fPapel),
      el('p', { className: 'hint wide', textContent: 'O oficial entra no site com este e-mail e esta senha. Gestor também acessa este painel.' }), fStatus, el('div', { className: 'actions wide' }, cancel, save));
    let editing = null;
    const openForm = o => {
      editing = o || null; fTitle.textContent = o ? 'Editar oficial' : 'Cadastrar oficial'; fStatus.textContent = '';
      fPosto.value = o ? o.posto : ''; fNome.value = o ? o.nome : ''; fMat.value = o ? o.matricula : ''; fTel.value = o ? (o.telefone || '') : ''; fMail.value = o ? (o.email || '') : ''; fPapel.value = o ? (o.papel || 'coordenador') : 'coordenador';
      fSenha.value = ''; fVer.checked = false; fSenha.type = 'password'; fSenha.required = !o || !o.tem_login;
      senhaLabel.textContent = !o ? 'Senha de acesso * (mín. 8 caracteres)' : o.tem_login ? 'Nova senha (deixe em branco para manter)' : 'Senha de acesso * (criar login)';
      [fPosto, fNome, fMat, fTel, fMail, fSenha].forEach(i => mark(i, false));
      fForm.classList.remove('hidden'); addBtn.classList.add('hidden'); fNome.focus(); fForm.scrollIntoView({ block: 'nearest' });
    };
    const closeForm = () => { fForm.classList.add('hidden'); addBtn.classList.remove('hidden'); editing = null; };
    addBtn.onclick = () => openForm(); cancel.onclick = closeForm;
    fForm.onsubmit = async e => {
      e.preventDefault();
      const bad = [[fPosto, !fPosto.value], [fMat, !/^\d{1,8}$/.test(fMat.value)], [fNome, fNome.value.trim().length < 3], [fTel, !/^\d{10,11}$/.test(fTel.value)], [fMail, !fMail.value || !fMail.checkValidity()], [fSenha, (fSenha.required && !fSenha.value) || (fSenha.value && fSenha.value.length < 8)]];
      bad.forEach(([i, b]) => { mark(i, !!b); if (b && i.value) i.parentElement.querySelector('.error-msg').textContent = i === fTel ? 'Use DDD + número (10 ou 11 dígitos).' : i === fSenha ? 'A senha deve ter pelo menos 8 caracteres.' : i === fNome ? 'Informe o nome completo.' : 'Confira o valor informado.'; });
      const first = bad.find(([, b]) => b); if (first) { first[0].focus(); return; }
      save.disabled = true; save.textContent = 'Salvando…';
      try {
        const o = await saveOfficer({ id: editing ? editing.id : null, posto: fPosto.value, nome: fNome.value, matricula: fMat.value, telefone: fTel.value, email: fMail.value, papel: fPapel.value, senha: fSenha.value });
        const isNew = !editing; fSenha.value = ''; closeForm(); await load();
        status.textContent = o.aviso ? o.aviso : isNew ? 'Oficial cadastrado com login (' + o.email + '). Ele já pode entrar com o e-mail e a senha definidos.' : 'Cadastro atualizado.';
      } catch (err) { fStatus.textContent = err.message; }
      finally { save.disabled = false; save.textContent = 'Salvar'; }
    };

    function card(o) {
      const pill = el('span', { className: 'of-pill' + (o.ativo ? '' : ' off'), textContent: o.ativo ? 'Ativo' : 'Desativado' });
      const info = [ 'Matrícula ' + o.matricula, o.telefone ? fmtTel(o.telefone) : '', o.email || '', o.papel === 'gestor' ? 'Gestor' : '', o.tem_login ? 'Com login' : 'Sem login', (o.relatorios || 0) + ' relatório(s) enviado(s)' ].filter(Boolean).join(' · ');
      const actions = el('div', { className: 'of-actions' });
      if (o.ativo && o.telefone) {
        let tel = digits(o.telefone); if (!(tel.startsWith('55') && tel.length >= 12)) tel = '55' + tel;
        const msg = 'Olá, ' + o.posto + ' ' + o.nome + '. Acesse o Relatório de Serviço do CPR-L:\n' + SITE + '\n\nEntre com o seu e-mail (' + o.email + ') e a sua senha. Se não lembrar a senha, use "Esqueci minha senha".';
        actions.append(el('a', { className: 'btn-link', href: 'https://wa.me/' + tel + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', textContent: 'Enviar acesso no WhatsApp' }));
      }
      actions.append(el('button', { type: 'button', className: 'secondary', textContent: 'Editar', onclick: () => openForm(o) }));
      const confirmBtn = (label, ask, run) => { const b = el('button', { type: 'button', className: 'secondary', textContent: label }); b.onclick = async () => { if (!b.dataset.ask) { b.dataset.ask = '1'; b.textContent = ask; setTimeout(() => { if (b.isConnected) { delete b.dataset.ask; b.textContent = label; } }, 5000); return; } b.disabled = true; try { await run(); } catch (err) { status.textContent = err.message; b.disabled = false; } }; return b; };
      actions.append(o.ativo
        ? confirmBtn('Desativar', 'Confirmar desativação', async () => { await rpc('admin_status_oficial', { p_id: o.id, p_ativo: false }, true); await load(); status.textContent = o.posto + ' ' + o.nome + ' desativado. Ele não consegue mais entrar nem enviar relatórios.'; })
        : el('button', { type: 'button', className: 'secondary', textContent: 'Reativar', onclick: async () => { try { await rpc('admin_status_oficial', { p_id: o.id, p_ativo: true }, true); await load(); status.textContent = 'Oficial reativado.'; } catch (err) { status.textContent = err.message; } } }));
      return el('div', { className: 'of-card' + (o.ativo ? '' : ' inactive') },
        el('div', { className: 'of-top' }, el('strong', { textContent: o.posto + ' ' + o.nome }), pill),
        el('div', { className: 'hint', textContent: info }), actions);
    }
    function render() {
      const q = search.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
      const shown = rows.filter(o => !q || (o.nome + ' ' + o.matricula + ' ' + o.posto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(q));
      const active = rows.filter(o => o.ativo).length;
      count.textContent = rows.length ? active + ' oficial(is) ativo(s) · ' + rows.length + ' cadastrado(s)' : 'Nenhum oficial cadastrado';
      list.replaceChildren(...shown.map(card));
      if (rows.length && !shown.length) list.append(el('p', { className: 'hint', textContent: 'Nenhum oficial encontrado para a busca.' }));
    }
    async function load() { rows = await rpc('admin_listar_oficiais', {}, true); render(); }
    search.addEventListener('input', render);
    root.append(el('p', { className: 'sub', textContent: 'Oficiais cadastrados pelo próprio site (Cadastre-se) ou aqui pelo gestor. Edite, desative ou envie o acesso pelo WhatsApp.' }), head, fForm, search, status, list);
    list.textContent = 'Carregando oficiais…';
    load().catch(e => { list.replaceChildren(); status.textContent = e.message; });
    if (openFormNow) openForm();
  }
})();
