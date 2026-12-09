/* CPR-L | Cadastro de oficiais (painel do gestor) e link de acesso individual.
   Carregado depois de prompt-standard.js; usa as funções globais do index.html
   (configured, adminToken, setSession, openAdmin, restore, mark, form, BOOT, current, SB_URL, SB_KEY). */
(function () {
  'use strict';
  const POSTOS = ['Maj PM', 'Cap PM', 'Ten PM', 'Asp Of PM'];
  const ACCESS_KEY = 'cprl-acesso-oficial';
  const el = (tag, props, ...kids) => { const n = document.createElement(tag); Object.assign(n, props || {}); kids.forEach(k => k != null && n.append(k)); return n; };
  const digits = v => String(v || '').replace(/\D/g, '');
  const fmtTel = t => { t = digits(t); if (t.startsWith('55') && t.length >= 12) t = t.slice(2); return t.length === 11 ? '(' + t.slice(0, 2) + ') ' + t.slice(2, 7) + '-' + t.slice(7) : t.length === 10 ? '(' + t.slice(0, 2) + ') ' + t.slice(2, 6) + '-' + t.slice(6) : t; };
  const accessLink = token => BOOT.base + '#acesso=' + token;
  const store = { get() { try { return localStorage.getItem(ACCESS_KEY) || ''; } catch { return ''; } }, set(v) { try { v ? localStorage.setItem(ACCESS_KEY, v) : localStorage.removeItem(ACCESS_KEY); } catch {} } };

  async function rpc(fn, args, admin) {
    if (!configured()) throw new Error('Integração com o Supabase não configurada (config.js).');
    const headers = { 'Content-Type': 'application/json', apikey: SB_KEY };
    if (admin) { const t = await adminToken(); if (!t) throw new Error('Entre com sua conta pelo menu Administração / Editar.'); headers.Authorization = 'Bearer ' + t; }
    else if (SB_KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + SB_KEY;
    let res;
    try { res = await fetch(SB_URL + '/rest/v1/rpc/' + fn, { method: 'POST', headers, body: JSON.stringify(args || {}) }); }
    catch { throw new Error('Não foi possível conectar. Verifique a internet e tente novamente.'); }
    let data = null; try { data = await res.json(); } catch {}
    if (!res.ok) {
      if (data && data.code === 'P0001' && data.message) throw new Error(data.message);
      if (data && (data.code === 'PGRST202' || data.code === '42883')) throw new Error('O cadastro de oficiais ainda não foi instalado no banco. Rode o arquivo supabase-oficiais.sql no SQL Editor do Supabase.');
      if (res.status === 401) { if (admin) setSession(null); throw new Error(admin ? 'Sessão expirada. Entre novamente pelo menu Administração / Editar.' : 'Chave do Supabase inválida (config.js).'); }
      throw new Error('Falha no banco de dados' + (data && data.code ? ' (' + data.code + ')' : '') + '. Tente novamente.');
    }
    return data;
  }

  async function copyText(text, status) {
    let ok = false;
    try { if (navigator.clipboard) { await navigator.clipboard.writeText(text); ok = true; } } catch {}
    if (!ok) { const t = el('textarea', { value: text, readOnly: true }); t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); try { ok = document.execCommand('copy'); } catch {} t.remove(); }
    status.textContent = ok ? 'Link copiado. Envie somente ao próprio oficial.' : 'Não foi possível copiar automaticamente. Link: ' + text;
  }

  async function saveOfficer(p) {
    if (!configured()) throw new Error('Integração com o Supabase não configurada (config.js).');
    const t = await adminToken(); if (!t) throw new Error('Entre com sua conta pelo menu Administração / Editar.');
    let res; try { res = await fetch(SB_URL + '/functions/v1/cadastrar-oficial', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + t }, body: JSON.stringify(p) }); }
    catch { throw new Error('Não foi possível conectar. Verifique a internet e tente novamente.'); }
    let data = null; try { data = await res.json(); } catch {}
    if (!res.ok) { if (res.status === 401) { setSession(null); throw new Error('Sessão expirada. Entre novamente.'); } throw new Error((data && (data.message || data.msg)) || 'Não foi possível salvar o cadastro.'); }
    return data;
  }

  /* ---------------- Acesso do oficial pelo link ---------------- */
  let officer = null;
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
  function showBanner(o) {
    banner.replaceChildren(
      el('div', {}, el('strong', { textContent: 'Acesso identificado: ' + o.posto + ' ' + o.nome }), el('span', { textContent: 'Matrícula ' + o.matricula + '. Posto, nome e matrícula foram preenchidos pelo cadastro.' })),
      el('button', { type: 'button', className: 'secondary', textContent: 'Não sou eu', onclick: forgetOfficer })
    );
    banner.classList.remove('hidden');
  }
  function forgetOfficer() {
    store.set(''); officer = null; unlockIdentity();
    ['Posto do oficial', 'Oficial', 'Matrícula'].forEach(n => { form.elements[n].value = ''; });
    banner.classList.add('hidden');
    form.dispatchEvent(new Event('input', { bubbles: true }));
  }
  async function loadAccess() {
    const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
    const fromLink = hash.get('acesso');
    if (fromLink) { hash.delete('acesso'); const rest = hash.toString(); history.replaceState(null, '', location.pathname + location.search + (rest ? '#' + rest : '')); }
    const token = (fromLink || store.get()).trim().toLowerCase();
    if (!token || current.id) return; // link de edição de relatório tem prioridade
    try {
      officer = await rpc('ler_acesso_oficial', { p_token: token });
      store.set(token); lockIdentity(officer); showBanner(officer);
    } catch (e) {
      if (/inválido|desativado/i.test(e.message)) store.set('');
      if (fromLink) { banner.replaceChildren(el('div', {}, el('strong', { textContent: 'Link de acesso não reconhecido' }), el('span', { textContent: e.message }))); banner.classList.remove('hidden'); }
    }
  }
  // O relatório enviado pelo link fica vinculado ao cadastro do oficial.
  const basePayload = payload;
  payload = function () { const p = basePayload(); const t = officer && !adminEditing ? store.get() : ''; if (t) p.acesso = t; return p; };
  // Ao abrir um relatório para edição (gestor), libera os campos travados.
  const baseRestore = restore;
  restore = function (report) { unlockIdentity(); banner.classList.add('hidden'); return baseRestore(report); };
  loadAccess();

  /* ---------------- Cadastro (autocadastro) e Login ---------------- */
  const authDlg = el('dialog', { className: 'of-login' }); document.body.append(authDlg);
  const field = (label, input) => el('div', { className: input.dataset.wide ? 'wide' : '' }, el('label', { htmlFor: input.id, textContent: label }), input);
  const pwField = (id, label, autocomplete) => {
    const i = el('input', { type: 'password', id, required: true, maxLength: 72, autocomplete });
    const v = el('input', { type: 'checkbox' }); v.onchange = () => { i.type = v.checked ? 'text' : 'password'; };
    return { input: i, cell: el('div', {}, el('label', { htmlFor: id, textContent: label }), i, el('label', { className: 'of-ver' }, v, ' Mostrar senha')) };
  };
  async function enterAsOfficer(session) {
    const r = await fetch(SB_URL + '/rest/v1/rpc/meu_cadastro', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + session.access_token }, body: '{}' });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error((d && d.code === 'P0001' && d.message) || 'Não foi possível carregar seu cadastro.');
    if (current.id) throw new Error('Você está editando um relatório pelo link de edição. Abra o formulário em branco para entrar.');
    store.set(d.token); officer = d; lockIdentity(d); showBanner(d);
    return d;
  }
  async function isAdminToken(token) {
    const r = await fetch(SB_URL + '/rest/v1/rpc/e_admin', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + token }, body: '{}' });
    return r.ok && (await r.json().catch(() => false)) === true;
  }
  async function loginDialog() {
    if (adminSession && await adminToken()) { openAdmin(); return; }
    const email = el('input', { type: 'email', id: 'lg-email', required: true, autocomplete: 'username' }); email.dataset.wide = '1';
    const pw = pwField('lg-pass', 'Senha', 'current-password'); pw.cell.className = 'wide';
    const st = el('p', { className: 'hint wide', role: 'status' });
    const go = el('button', { type: 'submit', textContent: 'Entrar' });
    const f = el('form', { className: 'grid', noValidate: true }, field('E-mail', email), pw.cell, st,
      el('div', { className: 'actions wide' }, el('button', { type: 'button', className: 'secondary', textContent: 'Voltar', onclick: () => authDlg.close() }), go));
    f.onsubmit = async e => {
      e.preventDefault(); if (!email.value.trim() || !pw.input.value) { st.textContent = 'Informe e-mail e senha.'; return; }
      go.disabled = true; go.textContent = 'Entrando…';
      try {
        if (!configured()) throw new Error('Integração com o Supabase não configurada (config.js).');
        const s = await authRequest('password', { email: email.value.trim(), password: pw.input.value });
        if (await isAdminToken(s.access_token)) { setSession(s); authDlg.close(); openAdmin(); return; }
        setSession(null); await enterAsOfficer(s); authDlg.close();
      } catch (err) { st.textContent = err.message; } finally { go.disabled = false; go.textContent = 'Entrar'; }
    };
    authDlg.replaceChildren(el('h2', { textContent: 'Login' }), el('p', { className: 'sub', textContent: 'Entre com o e-mail e a senha do seu cadastro.' }), f);
    authDlg.showModal(); email.focus();
  }
  function signupDialog() {
    const nome = el('input', { id: 'cd-nome', required: true, maxLength: 120, autocomplete: 'name' }); nome.dataset.wide = '1';
    const posto = el('select', { id: 'cd-posto', required: true }); posto.add(new Option('Selecione', '')); POSTOS.forEach(x => posto.add(new Option(x, x)));
    const mat = el('input', { id: 'cd-mat', required: true, inputMode: 'numeric', maxLength: 24, autocomplete: 'off' });
    const mail = el('input', { id: 'cd-mail', type: 'email', required: true, maxLength: 160, autocomplete: 'email', placeholder: 'nome@exemplo.com' });
    const tel = el('input', { id: 'cd-tel', type: 'tel', required: true, inputMode: 'numeric', maxLength: 24, autocomplete: 'tel', placeholder: 'DDD + número, ex.: 71999998888' });
    [[mat, 15], [tel, 11]].forEach(([i, max]) => i.addEventListener('input', () => { i.value = digits(i.value).slice(0, max); }));
    const pw = pwField('cd-senha', 'Senha * (mínimo 8 caracteres)', 'new-password');
    const st = el('p', { className: 'hint wide', role: 'status' });
    const go = el('button', { type: 'submit', textContent: 'Salvar cadastro' });
    const f = el('form', { className: 'grid', noValidate: true },
      field('Nome completo *', nome), field('Posto *', posto), field('Matrícula *', mat), field('E-mail *', mail), field('Telefone (WhatsApp) *', tel), pw.cell, st,
      el('div', { className: 'actions wide' }, el('button', { type: 'button', className: 'secondary', textContent: 'Voltar', onclick: () => authDlg.close() }), go));
    f.onsubmit = async e => {
      e.preventDefault();
      const checks = [[nome, nome.value.trim().length < 3, 'Informe o nome completo.'], [posto, !posto.value, ''], [mat, !mat.value, ''],
        [mail, !mail.value || !mail.checkValidity(), 'Informe um e-mail válido.'], [tel, !/^\d{10,11}$/.test(tel.value), 'Use DDD + número (10 ou 11 dígitos).'],
        [pw.input, pw.input.value.length < 8, 'A senha deve ter pelo menos 8 caracteres.']];
      checks.forEach(([i, bad, msg]) => { mark(i, bad); if (bad && i.value && msg) i.parentElement.querySelector('.error-msg').textContent = msg; });
      const first = checks.find(c => c[1]); if (first) { first[0].focus(); return; }
      go.disabled = true; go.textContent = 'Salvando…'; st.textContent = '';
      try {
        if (!configured()) throw new Error('Integração com o Supabase não configurada (config.js).');
        let res; try { res = await fetch(SB_URL + '/functions/v1/cadastrar-oficial', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }, body: JSON.stringify({ nome: nome.value, posto: posto.value, matricula: mat.value, email: mail.value.trim(), telefone: tel.value, senha: pw.input.value }) }); }
        catch { throw new Error('Não foi possível conectar. Verifique a internet e tente novamente.'); }
        const d = await res.json().catch(() => null);
        if (!res.ok) throw new Error((d && (d.message || d.msg)) || 'Não foi possível salvar o cadastro.');
        go.textContent = 'Entrando…';
        const s = await authRequest('password', { email: mail.value.trim(), password: pw.input.value });
        await enterAsOfficer(s);
        authDlg.replaceChildren(el('h2', { textContent: 'Cadastro concluído' }),
          el('p', { textContent: d.posto + ' ' + d.nome + ', seu cadastro foi salvo. Seus dados já estão no relatório. Nas próximas vezes, use ⚙ → Login com o e-mail ' + d.email + '.' }),
          el('div', { className: 'actions' }, el('button', { type: 'button', textContent: 'Preencher relatório', onclick: () => authDlg.close() })));
      } catch (err) { st.textContent = err.message; go.disabled = false; go.textContent = 'Salvar cadastro'; }
    };
    authDlg.replaceChildren(el('h2', { textContent: 'Cadastro do oficial' }), el('p', { className: 'sub', textContent: 'Preencha seus dados e crie sua senha. Depois, use ⚙ → Login para entrar.' }), f);
    authDlg.showModal(); nome.focus();
  }

  /* ---------------- Painel do gestor: aba Oficiais ---------------- */
  let wantedTab = '';
  const baseOpenAdmin = openAdmin;
  openAdmin = async function (tab) {
    if (tab) wantedTab = tab;
    const formFirst = wantedTab === 'oficiais';
    await baseOpenAdmin();
    const dlg = document.getElementById('admin-info'), bar = dlg.querySelector(':scope > .actions');
    if (!bar || dlg.querySelector('.admin-tabs')) return; // ainda na tela de login
    const list = bar.nextElementSibling, panel = el('div', { className: 'hidden' });
    const tRep = el('button', { type: 'button', textContent: 'Relatórios' }), tOf = el('button', { type: 'button', textContent: 'Oficiais' });
    [tRep, tOf].forEach(b => b.setAttribute('role', 'tab'));
    const tabs = el('div', { className: 'admin-tabs' }, tRep, tOf); tabs.setAttribute('role', 'tablist');
    bar.after(tabs); dlg.append(panel); const h = dlg.querySelector('h2'); if (h) h.textContent = 'Administração';
    const show = which => {
      const rep = which !== 'oficiais';
      if (list) list.classList.toggle('hidden', !rep); panel.classList.toggle('hidden', rep);
      tRep.setAttribute('aria-selected', String(rep)); tOf.setAttribute('aria-selected', String(!rep));
      if (!rep && !panel.dataset.loaded) { panel.dataset.loaded = '1'; officersPanel(panel, which === 'oficiais' && formFirst); }
    };
    tRep.onclick = () => show('relatorios'); tOf.onclick = () => show('oficiais');
    show(wantedTab); wantedTab = '';
  };
  // Engrenagem: somente Cadastro e Login (o painel do gestor abre pelo Login).
  const signupBtn = el('button', { type: 'button', id: 'menu-cadastro', textContent: 'Cadastro' });
  const loginBtn = el('button', { type: 'button', id: 'menu-login', textContent: 'Login' });
  document.getElementById('admin-access').before(signupBtn, loginBtn);
  signupBtn.onclick = () => { document.querySelector('.settings').open = false; signupDialog(); };
  loginBtn.onclick = () => { document.querySelector('.settings').open = false; loginDialog(); };
  if (/(^|&)aba=oficiais(&|$)/.test(location.search.slice(1)) && !BOOT.admin) openAdmin('oficiais');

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
    const fMat = el('input', { id: 'of-mat', required: true, inputMode: 'numeric', maxLength: 24, autocomplete: 'off' });
    const fTel = el('input', { id: 'of-tel', type: 'tel', required: true, inputMode: 'numeric', maxLength: 24, placeholder: 'DDD + número, ex.: 71999998888' });
    const fMail = el('input', { id: 'of-mail', type: 'email', required: true, maxLength: 160, placeholder: 'nome@exemplo.com' });
    [[fMat, 15], [fTel, 11]].forEach(([i, max]) => i.addEventListener('input', () => { i.value = digits(i.value).slice(0, max); }));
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
      el('p', { className: 'hint wide', textContent: 'O oficial entra com este e-mail e esta senha em ⚙ → Login. Gestor também acessa este painel.' }), fStatus, el('div', { className: 'actions wide' }, cancel, save));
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
      const bad = [[fPosto, !fPosto.value], [fMat, !fMat.value], [fNome, fNome.value.trim().length < 3], [fTel, !/^\d{10,11}$/.test(fTel.value)], [fMail, !fMail.value || !fMail.checkValidity()], [fSenha, (fSenha.required && !fSenha.value) || (fSenha.value && fSenha.value.length < 8)]];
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
      const link = accessLink(o.token);
      const pill = el('span', { className: 'of-pill' + (o.ativo ? '' : ' off'), textContent: o.ativo ? 'Ativo' : 'Desativado' });
      const info = [ 'Matrícula ' + o.matricula, o.telefone ? fmtTel(o.telefone) : '', o.email || '', o.papel === 'gestor' ? 'Gestor' : '', o.tem_login ? 'Com login' : 'Sem login', (o.relatorios || 0) + ' relatório(s) pelo link' ].filter(Boolean).join(' · ');
      const actions = el('div', { className: 'of-actions' });
      if (o.ativo) {
        actions.append(el('button', { type: 'button', className: 'secondary', textContent: 'Copiar link', onclick: () => copyText(link, status) }));
        if (o.telefone) {
          let tel = digits(o.telefone); if (!(tel.startsWith('55') && tel.length >= 12)) tel = '55' + tel;
          const msg = 'Olá, ' + o.posto + ' ' + o.nome + '. Este é o seu link de acesso ao Relatório de Serviço do CPR-L:\n' + link + '\n\nEle preenche automaticamente posto, nome e matrícula. É pessoal: não compartilhe.';
          actions.append(el('a', { className: 'btn-link', href: 'https://wa.me/' + tel + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', textContent: 'Enviar no WhatsApp' }));
        }
      }
      actions.append(el('button', { type: 'button', className: 'secondary', textContent: 'Editar', onclick: () => openForm(o) }));
      const confirmBtn = (label, ask, run) => { const b = el('button', { type: 'button', className: 'secondary', textContent: label }); b.onclick = async () => { if (!b.dataset.ask) { b.dataset.ask = '1'; b.textContent = ask; setTimeout(() => { if (b.isConnected) { delete b.dataset.ask; b.textContent = label; } }, 5000); return; } b.disabled = true; try { await run(); } catch (err) { status.textContent = err.message; b.disabled = false; } }; return b; };
      if (o.ativo) actions.append(confirmBtn('Novo link', 'Confirmar? O link atual deixará de funcionar', async () => { await rpc('admin_novo_link_oficial', { p_id: o.id }, true); await load(); status.textContent = 'Novo link gerado para ' + o.posto + ' ' + o.nome + '. Envie o link novo.'; }));
      actions.append(o.ativo
        ? confirmBtn('Desativar', 'Confirmar desativação', async () => { await rpc('admin_status_oficial', { p_id: o.id, p_ativo: false }, true); await load(); status.textContent = o.posto + ' ' + o.nome + ' desativado. O link dele não funciona mais.'; })
        : el('button', { type: 'button', className: 'secondary', textContent: 'Reativar', onclick: async () => { try { await rpc('admin_status_oficial', { p_id: o.id, p_ativo: true }, true); await load(); status.textContent = 'Oficial reativado. O link anterior voltou a funcionar.'; } catch (err) { status.textContent = err.message; } } }));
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
    root.append(el('p', { className: 'sub', textContent: 'Oficiais cadastrados (pelo próprio site em ⚙ → Cadastro, ou aqui pelo gestor). Edite, desative ou envie o link de acesso individual.' }), head, fForm, search, status, list);
    list.textContent = 'Carregando oficiais…';
    load().catch(e => { list.replaceChildren(); status.textContent = e.message; });
    if (openFormNow) openForm();
  }
})();
