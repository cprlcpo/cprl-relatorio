/* CPR-L | Função "Operação Força Leste": modalidade Extraordinário, sem Superior de Dia,
   tópico 3 = Produtividade. Carregado depois de prompt-standard.js e antes de oficiais.js. */
(function () {
  'use strict';
  const FL = 'Operação Força Leste';
  const PROD = [
    ['Intervenções (total)', 'Quantidade de intervenções no total'],
    ['Notificações extraídas', 'Quantidade de notificações extraídas'],
    ['Pessoas abordadas', 'Quantidade de pessoas abordadas'],
    ['Equipamentos sonoros apreendidos', 'Quantidade de apreensões de equipamento sonoro'],
    ['Pessoas conduzidas à Delegacia', 'Quantidade de pessoas conduzidas à Delegacia'],
    ['TCOs lavrados', 'Quantidade de TCOs lavrados'],
    ['Armas de fogo apreendidas', 'Quantidade de apreensão de arma de fogo'],
    ['Apreensões de droga', 'Quantidade de apreensão de droga']];
  window.CPRL_PRODUTIVIDADE = PROD;
  const el = (tag, props, ...kids) => { const n = document.createElement(tag); Object.assign(n, props || {}); kids.forEach(k => k != null && n.append(k)); return n; };

  // Opção na lista de funções
  const funcao = form.elements['Função'], modal = form.elements['Modalidade'];
  if (![...funcao.options].some(o => o.value === FL)) funcao.add(new Option(FL, FL));

  // Seção de produtividade (entra logo depois de "Guarnição e assunção")
  const grid = el('div', { className: 'grid' });
  PROD.forEach(([key, label], i) => {
    const input = el('input', { type: 'text', inputMode: 'numeric', name: 'Produtividade — ' + key, id: 'prod-' + i, maxLength: 5, placeholder: '0', autocomplete: 'off', pattern: '[0-9]+', title: 'Informe apenas números' });
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 5); });
    grid.append(el('div', {}, el('label', { htmlFor: input.id, textContent: label + ' *' }), input));
  });
  const sec = el('section', { className: 'card hidden', id: 'produtividade' },
    el('div', { className: 'title' }, el('span', { className: 'number', textContent: '03' }), el('h2', { textContent: 'Produtividade' })),
    el('p', { className: 'sub', textContent: 'Resultados da Operação Força Leste no turno. Informe 0 quando não houver.' }), grid);
  document.getElementById('equipe').after(sec);
  const prodInputs = [...grid.querySelectorAll('input')];

  // Numeração dos tópicos e menu lateral, conforme o que estiver visível
  const nav = document.getElementById('nav');
  function renumber() {
    let n = 1;
    [...form.querySelectorAll('section.card')].forEach(s => { if (s.classList.contains('hidden')) return; const num = s.querySelector('.number'); if (num) num.textContent = String(n).padStart(2, '0'); n++; });
    const note = nav.querySelector('.note');
    const links = [...form.querySelectorAll('.card')].filter(c => !c.classList.contains('hidden')).map((c, i) => {
      const title = (c.querySelector('h2') || c.querySelector('summary')).firstChild.textContent;
      return el('a', { href: '#' + c.id }, el('span', { textContent: String(i + 1) }), title);
    });
    nav.replaceChildren(...links, ...(note ? [note] : []));
  }

  const haBox = document.getElementById('ha-superior'), haLabel = haBox && haBox.previousElementSibling;
  function apply() {
    const on = funcao.value === FL;
    sec.classList.toggle('hidden', !on);
    prodInputs.forEach(i => { i.disabled = !on; i.required = on; if (!on) { i.classList.remove('invalid'); const m = i.parentElement.querySelector('.error-msg'); if (m) m.textContent = ''; } });
    [...modal.options].forEach(o => { o.disabled = on && o.value !== '' && o.value !== 'Extraordinário'; });
    if (on) modal.value = 'Extraordinário';
    const ha = form.elements['Há Superior de Dia'];
    if (on && ha) { ha.value = 'Não'; syncSuperior(); }
    if (haBox) haBox.classList.toggle('hidden', on); if (haLabel) haLabel.classList.toggle('hidden', on);
    const pend = document.getElementById('pendencias');
    if (pend) { pend.classList.toggle('hidden', on); if (on) { const nao = pend.querySelector('input[name="Há pendências"][value="Não"]'); if (nao && !nao.checked) { nao.checked = true; nao.dispatchEvent(new Event('change', { bubbles: true })); } } }
    renumber();
    form.dispatchEvent(new Event('input', { bubbles: true }));
  }
  funcao.addEventListener('change', apply);
  const baseRestore = restore;
  restore = function (r) { const x = baseRestore(r); apply(); return x; };
  form.addEventListener('reset', () => setTimeout(apply));

  // Extrato do WhatsApp: produtividade antes dos registros; sem a linha de Superior de Dia
  const baseWa = whatsappText;
  whatsappText = function () {
    const txt = baseWa();
    if (funcao.value !== FL) return txt;
    const lines = txt.split('\n').filter(l => !/^\*Há Superior de Dia:\*/.test(l));
    const i = lines.findIndex(l => /ALTERAÇÕES ADMINISTRATIVAS/.test(l));
    const block = ['', '📊 *PRODUTIVIDADE*', ...PROD.map(([k, label]) => '*' + label + ':* ' + (form.elements['Produtividade — ' + k].value || '0'))];
    lines.splice(i < 0 ? lines.length : i - 1, 0, ...block);
    const p = lines.findIndex(l => /PENDÊNCIAS AO ENCERRAR O TURNO/.test(l));
    if (p > 0) lines.splice(p - 1);
    return lines.join('\n');
  };
  apply();
})();
