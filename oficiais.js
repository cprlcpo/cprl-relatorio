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
    const info = officer ? 'Matrícula ' + officer.matricula + '. Posto, nome e matrícula vêm do seu cadastro.' : 'Conectado como gestor. Para enviar um relatório novo, a conta precisa ter cadastro de oficial.';
    const kids = [el('div', {}, el('strong', { textContent: 'Conectado: ' + who }), el('span', { textContent: info }))];
    const btns = el('div', { className: 'acesso-btns' });
    if (gestor) btns.append(el('a', { className: 'btn-link', href: 'gestor.html', textContent: 'Painel do gestor' }));
    btns.append(el('button', { type: 'button', className: 'secondary', textContent: 'Sair', onclick: logout }));
    kids.push(btns); banner.replaceChildren(...kids); banner.classList.remove('hidden');
  }
  const baseRestore = restore;
  restore = function (report) { unlockIdentity(); const r = baseRestore(report); if (officer && !adminEditing) lockIdentity(officer); return r; };

  // PDF após o envio: guarda quem enviou e quando (vem do banco; se faltar, usa o login atual e a hora local).
  const baseShowSuccess = showSuccess;
  showSuccess = function (r, submitted) {
    baseShowSuccess(r, submitted);
    if (savedReport) savedReport.envio = (r && r.envio) || { por: officer ? officer.posto + ' ' + officer.nome : ((adminSession && adminSession.email) || ''), matricula: officer ? officer.matricula : '', em: new Date().toISOString(), versao: r && r.version };
  };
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
    const q = new URLSearchParams(location.search), editar = q.get('editar');
    if (gestor && editar) {
      showBanner(); setGate(false);
      try { const rep = await call('adminReadReport', editar); adminEditing = true; restore(rep); info.textContent = 'Gestor: corrigindo o relatório de ' + (rep.data.fields.Oficial || '') + ' · versão ' + rep.version + '. Ao salvar, a versão anterior fica no histórico.'; }
      catch (err) { info.textContent = 'Não foi possível abrir o relatório: ' + err.message; }
      return;
    }
    if (gestor && !q.has('form')) { location.replace('gestor.html'); return; }
    showBanner(); setGate(false);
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
    if (gestor) items.push(el('a', { href: 'gestor.html', textContent: 'Painel do gestor' }));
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


  /* ---------- aviso de versão nova (abas antigas abertas) ---------- */
  (function () {
    const APP_V = '20261217a';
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
