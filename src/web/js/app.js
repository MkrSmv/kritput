/* КритПуть — интерфейс. Зависит от core.js (KritPut), render.js (KritPutRender), examples.js (KritPutExamples). */
(function () {
  'use strict';
  const core = window.KritPut;
  const R = window.KritPutRender;
  const EX = window.KritPutExamples;
  const $ = (id) => document.getElementById(id);

  const state = { taskRows: [], riskRows: [], result: null, ranked: null, undo: null };
  const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
  const shortFmt = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
  function dayDate(startISO, day) {
    const [y, m, d] = startISO.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + day - 1));
  }

  // ------------------------------------------------------------ вкладки (ARIA tabs + адрес страницы)
  const tabs = [...document.querySelectorAll('[role=tab]')];
  function showTab(name, { focus = false, push = true } = {}) {
    if (!tabs.some((t) => t.dataset.tab === name)) name = 'network';
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    });
    document.querySelectorAll('[role=tabpanel]').forEach((p) => { p.hidden = p.id !== 'tab-' + name; });
    if (push && location.hash !== '#' + name) history.replaceState(null, '', '#' + name);
  }
  tabs.forEach((t, k) => {
    t.addEventListener('click', () => showTab(t.dataset.tab));
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); showTab(tabs[e.key === 'Home' ? 0 : tabs.length - 1].dataset.tab, { focus: true }); }
      if (!d) return;
      e.preventDefault();
      showTab(tabs[(k + d + tabs.length) % tabs.length].dataset.tab, { focus: true });
    });
  });
  document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.goto, { focus: true })));
  window.addEventListener('hashchange', () => showTab(location.hash.slice(1), { push: false }));

  // ------------------------------------------------------------ утилиты
  function download(name, content, type) {
    const blob = content instanceof Blob ? content : new Blob(['﻿' + content], { type: type || 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /**
   * Шрифт для экспорта: SVG, превращённый в картинку, не видит шрифты страницы,
   * поэтому Golos Text встраивается в сам SVG (data-URI). Файл со шрифтом подгружается
   * обычным <script> при первом экспорте — так это работает и по file://.
   */
  let fontReady = null;
  function loadExportFont() {
    if (window.KritPutFontData) return Promise.resolve(window.KritPutFontData);
    if (!fontReady) {
      fontReady = new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = 'fonts/golos-embed.js';
        s.onload = () => resolve(window.KritPutFontData || null);
        s.onerror = () => resolve(null); // без шрифта — системный, но экспорт всё равно работает
        document.head.appendChild(s);
      });
    }
    return fontReady;
  }

  /** SVG-строка → PNG (2×, белый фон, встроенный шрифт) → скачивание. */
  async function svgToPng(svg, name) {
    const font = await loadExportFont();
    if (font) {
      const face = `<defs><style>@font-face{font-family:"Golos Text";src:url(${font}) format("woff2");font-weight:400 900;}</style></defs>`;
      svg = svg.replace(/(<svg[^>]*>)/, '$1' + face);
    }
    const m = svg.match(/width="(\d+)" height="(\d+)"/);
    const w = Number(m[1]), h = Number(m[2]);
    // ×2 для чёткости, но не больше пределов canvas в браузерах (сторона ≤ 16384 px, площадь ≤ 16 Мп)
    const scale = Math.max(0.1, Math.min(2, 16384 / w, 16384 / h, Math.sqrt(16e6 / (w * h))));
    const img = new Image();
    img.onerror = () => showToast('Не удалось подготовить PNG. Скачайте расчёт в CSV');
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(w * scale); c.height = Math.round(h * scale);
      const ctx = c.getContext('2d');
      ctx.scale(scale, scale);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      c.toBlob((b) => (b ? download(name, b) : showToast('Диаграмма слишком большая для PNG. Скачайте расчёт в CSV')), 'image/png');
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function showErrors(box, errors) {
    box.replaceChildren();
    if (!errors || errors.length === 0) { box.hidden = true; return; }
    const head = document.createElement('strong');
    head.textContent = errors.length === 1 ? 'Исправьте одну ошибку, и расчёт запустится:' : `Исправьте ошибки (${errors.length}), и расчёт запустится:`;
    const ul = document.createElement('ul');
    errors.forEach((e) => { const li = document.createElement('li'); li.textContent = e; ul.appendChild(li); });
    box.append(head, ul);
    box.hidden = false;
  }

  function readFile(input, cb) {
    const f = input.files[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => { cb(String(fr.result)); input.value = ''; };
    fr.readAsText(f, 'utf-8');
  }

  // тост с отменой удаления
  let toastTimer = null;
  function offerUndo(text, restore) {
    state.undo = restore;
    $('toastText').textContent = text;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; state.undo = null; }, 8000);
    $('toastUndo').hidden = false;
  }
  // тост-сообщение без кнопки «Вернуть»
  function showToast(text) {
    offerUndo(text, null);
    $('toastUndo').hidden = true;
  }
  $('toastUndo').addEventListener('click', () => {
    if (state.undo) state.undo();
    state.undo = null;
    $('toast').hidden = true;
  });

  function inputCell(td, field, value, label, attrs = {}) {
    const inp = document.createElement('input');
    inp.dataset.f = field;
    inp.name = field;
    inp.value = value;
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.setAttribute('aria-label', label);
    Object.entries(attrs).forEach(([k, v]) => inp.setAttribute(k, v));
    td.appendChild(inp);
    return inp;
  }

  // ------------------------------------------------------------ сеть работ
  const tbody = $('taskTable').querySelector('tbody');

  function rowFromTask(t) {
    return { id: t.id || '', name: t.name || '', duration: t.duration === undefined || Number.isNaN(t.duration) ? '' : String(t.duration), preds: (t.preds || []).join(', ') };
  }

  function renderTaskTable() {
    const frag = document.createDocumentFragment();
    state.taskRows.forEach((r, k) => {
      const tr = document.createElement('tr');
      const n = k + 1;
      const cells = ['idx num', 'c-id', '', 'c-dur', 'c-pr', 'c-del'].map((cls) => { const td = document.createElement('td'); if (cls) td.className = cls; tr.appendChild(td); return td; });
      cells[0].textContent = n;
      const inputs = [
        inputCell(cells[1], 'id', r.id, `Код работы ${n}`, { placeholder: 'A…' }),
        inputCell(cells[2], 'name', r.name, `Название работы ${n}`, { placeholder: 'Например, «Анализ требований»…' }),
        inputCell(cells[3], 'duration', r.duration, `Длительность работы ${n}, дней`, { inputmode: 'numeric', placeholder: '4…' }),
        inputCell(cells[4], 'preds', r.preds, `Предшественники работы ${n}`, { placeholder: 'A, B…' }),
      ];
      inputs.forEach((inp) => inp.addEventListener('input', () => { state.taskRows[k][inp.dataset.f] = inp.value; inp.classList.remove('invalid'); }));
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'del'; del.textContent = '✕';
      del.setAttribute('aria-label', `Удалить работу ${n}${r.id ? ' (' + r.id + ')' : ''}`);
      del.addEventListener('click', () => {
        const removed = state.taskRows.splice(k, 1)[0];
        renderTaskTable();
        offerUndo(`Работа ${removed.id || n} удалена.`, () => { state.taskRows.splice(k, 0, removed); renderTaskTable(); });
      });
      cells[5].appendChild(del);
      frag.appendChild(tr);
    });
    tbody.replaceChildren(frag);
    const filled = state.taskRows.filter((r) => r.id.trim() || r.duration.trim()).length;
    $('taskCount').textContent = `Заполнено работ: ${filled}`;
  }

  function nextId() {
    const ids = new Set(state.taskRows.map((r) => r.id));
    for (let n = 1; ; n++) { const id = 'T' + n; if (!ids.has(id)) return id; }
  }

  function tasksFromRows() {
    return state.taskRows
      .map((r, k) => ({ r, line: k + 1 }))
      .filter(({ r }) => r.id.trim() || r.name.trim() || r.duration.trim() || r.preds.trim())
      .map(({ r, line }) => ({
        id: r.id.trim(), name: r.name.trim(),
        duration: r.duration.trim() === '' ? NaN : Number(r.duration.trim().replace(',', '.')),
        preds: r.preds.split(/[\s,;|]+/).map((s) => s.trim()).filter((s) => s && s !== '-' && s !== '—'),
        _line: line,
      }));
  }

  function loadNetwork(tasks, startDate) {
    state.taskRows = tasks.map(rowFromTask);
    if (startDate !== undefined) $('startDate').value = startDate;
    renderTaskTable();
    showErrors($('taskErrors'), []);
  }

  Object.entries(EX.networks).forEach(([key, ex]) => {
    const o = document.createElement('option');
    o.value = key; o.textContent = ex.title;
    $('exampleSelect').appendChild(o);
  });
  $('exampleSelect').addEventListener('change', (e) => {
    const ex = EX.networks[e.target.value];
    if (ex) loadNetwork(ex.tasks, ex.startDate);
  });
  $('importTasks').addEventListener('change', (e) => readFile(e.target, (text) => {
    const { tasks, errors } = core.parseTasksCSV(text);
    if (errors.length) return showErrors($('taskErrors'), errors);
    loadNetwork(tasks);
  }));
  $('exportTasks').addEventListener('click', () => download('network.csv', core.tasksToCSV(tasksFromRows())));
  $('addTask').addEventListener('click', () => {
    state.taskRows.push({ id: nextId(), name: '', duration: '', preds: '' });
    renderTaskTable();
    const inputs = tbody.querySelectorAll('tr:last-child input');
    if (inputs[1]) inputs[1].focus();
  });
  $('clearTasks').addEventListener('click', () => {
    const saved = state.taskRows;
    state.taskRows = Array.from({ length: 6 }, () => ({ id: '', name: '', duration: '', preds: '' }));
    renderTaskTable();
    offerUndo('Таблица работ очищена.', () => { state.taskRows = saved; renderTaskTable(); });
  });

  function markInvalid(errors) {
    errors.forEach((e) => {
      const m = e.match(/^строка (\d+)/);
      if (!m) return;
      const tr = tbody.children[Number(m[1]) - 1];
      if (!tr) return;
      const field = /длительность/.test(e) ? 'duration' : /предшественник/.test(e) ? 'preds' : 'id';
      const inp = tr.querySelector(`input[data-f="${field}"]`);
      if (inp) inp.classList.add('invalid');
    });
    const first = tbody.querySelector('input.invalid');
    if (first) first.focus();
  }

  $('calc').addEventListener('click', () => {
    const tasks = tasksFromRows();
    let result;
    const t0 = performance.now();
    try { result = core.computeCPM(tasks); }
    catch (err) { showErrors($('taskErrors'), err.errors || [err.message]); markInvalid(err.errors || []); return; }
    const ms = performance.now() - t0;
    showErrors($('taskErrors'), []);
    state.result = result;
    showTab('cpm');
    renderCPM(result, ms);
    renderGantt(result);
  });

  // ------------------------------------------------------------ результаты CPM
  function renderCPM(res, ms) {
    const start = $('startDate').value;
    $('cpmEmpty').hidden = true;
    $('cpmResult').hidden = false;
    $('cpLength').textContent = R.days(res.projectDuration);
    const nPaths = res.criticalPaths.length;
    const meta = [`${res.tasks.length} ${R.plural(res.tasks.length, 'работа', 'работы', 'работ')}`,
      nPaths === 1 ? 'один критический путь' : `${nPaths}${res.criticalPathsTruncated ? '+' : ''} ${R.plural(nPaths, 'критический путь', 'критических пути', 'критических путей')}`];
    if (start) meta.push(`${dateFmt.format(dayDate(start, 1))} – ${dateFmt.format(dayDate(start, res.projectDuration))}`);
    $('cpMeta').textContent = meta.join(', ');
    const chainBox = $('cpChain');
    chainBox.innerHTML = R.cpChainSVG(res, { width: Math.max(300, (chainBox.clientWidth || document.querySelector('main').clientWidth - 56) - 34), startDate: start || '' });
    chainBox.setAttribute('aria-label', 'Цепочка критических работ: ' + res.criticalPaths.map((p) => p.join(' → ')).join('; '));
    const ol = $('cpPaths');
    ol.replaceChildren(...res.criticalPaths.map((p) => { const li = document.createElement('li'); li.textContent = p.join(' → '); return li; }));
    $('calcTime').textContent = `Расчёт занял ${ms.toFixed(1).replace('.', ',')} мс`;
    const frag = document.createDocumentFragment();
    for (const t of res.tasks) {
      const tr = document.createElement('tr');
      if (t.critical) tr.className = 'critical';
      const dates = start ? `${shortFmt.format(dayDate(start, t.ES))}–${shortFmt.format(dayDate(start, t.EF))}` : '';
      const vals = [t.id, t.name, t.duration, t.preds.join(', ') || '—', t.ES, t.EF, t.LS, t.LF, t.TF, t.FF, dates];
      vals.forEach((v, i) => {
        const td = document.createElement('td');
        if (i === 0 && t.critical) { const mk = document.createElement('span'); mk.className = 'mark-crit'; mk.setAttribute('aria-hidden', 'true'); td.appendChild(mk); }
        td.appendChild(document.createTextNode(String(v)));
        if ((i >= 4 && i <= 9) || i === 2) td.className = 'num';
        tr.appendChild(td);
      });
      if (t.critical) tr.title = 'Критическая работа: резерв 0';
      frag.appendChild(tr);
    }
    $('cpmTable').querySelector('tbody').replaceChildren(frag);
  }
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!state.result || $('tab-cpm').hidden) return;
      const box = $('cpChain');
      box.innerHTML = R.cpChainSVG(state.result, { width: Math.max(300, box.clientWidth - 34), startDate: $('startDate').value || '' });
    }, 150);
  });
  $('exportCPM').addEventListener('click', () => state.result && download('critical_path.csv', core.cpmToCSV(state.result, $('startDate').value || '')));

  // ------------------------------------------------------------ Гантт
  function renderGantt(res) {
    $('ganttEmpty').hidden = true;
    $('ganttBox').hidden = false;
    const st = $('startDate').value;
    $('ganttSub').textContent = `Критический путь — ${R.days(res.projectDuration)}` + (st ? `, ${dateFmt.format(dayDate(st, 1))} – ${dateFmt.format(dayDate(st, res.projectDuration))}` : '') + '. Наведите на полосу, чтобы увидеть сроки и резервы.';
    $('ganttSvg').innerHTML = R.ganttSVG(res, { startDate: $('startDate').value || '', title: false });
  }
  $('exportGantt').addEventListener('click', () => state.result && svgToPng(R.ganttSVG(state.result, { startDate: $('startDate').value || '' }), 'gantt.png'));

  // ------------------------------------------------------------ риски
  const rbody = $('riskTable').querySelector('tbody');
  function renderRiskTable() {
    const frag = document.createDocumentFragment();
    state.riskRows.forEach((r, k) => {
      const n = k + 1;
      const tr = document.createElement('tr');
      const cells = ['idx num', 'c-id', '', 'c-pi', 'c-pi', 'c-own', 'c-del'].map((cls) => { const td = document.createElement('td'); if (cls) td.className = cls; tr.appendChild(td); return td; });
      cells[0].textContent = n;
      const inputs = [
        inputCell(cells[1], 'id', r.id, `Код риска ${n}`, { placeholder: 'R1…' }),
        inputCell(cells[2], 'name', r.name, `Описание риска ${n}`, { placeholder: 'Причина → событие → последствие…' }),
        inputCell(cells[3], 'p', r.p, `Вероятность риска ${n}, от 1 до 5`, { inputmode: 'numeric', placeholder: '1–5' }),
        inputCell(cells[4], 'i', r.i, `Влияние риска ${n}, от 1 до 5`, { inputmode: 'numeric', placeholder: '1–5' }),
        inputCell(cells[5], 'owner', r.owner, `Владелец риска ${n}`, { placeholder: 'Фамилия…' }),
      ];
      inputs.forEach((inp) => inp.addEventListener('input', () => { state.riskRows[k][inp.dataset.f] = inp.value; }));
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'del'; del.textContent = '✕';
      del.setAttribute('aria-label', `Удалить риск ${n}${r.id ? ' (' + r.id + ')' : ''}`);
      del.addEventListener('click', () => {
        const removed = state.riskRows.splice(k, 1)[0];
        renderRiskTable();
        offerUndo(`Риск ${removed.id || n} удалён.`, () => { state.riskRows.splice(k, 0, removed); renderRiskTable(); });
      });
      cells[6].appendChild(del);
      frag.appendChild(tr);
    });
    rbody.replaceChildren(frag);
  }
  function loadRisks(risks) {
    state.riskRows = risks.map((r) => ({ id: r.id, name: r.name || '', p: Number.isNaN(r.p) ? '' : String(r.p), i: Number.isNaN(r.i) ? '' : String(r.i), owner: r.owner || '' }));
    renderRiskTable();
    showErrors($('riskErrors'), []);
  }
  Object.entries(EX.riskSets).forEach(([key, ex]) => {
    const o = document.createElement('option');
    o.value = key; o.textContent = ex.title;
    $('riskExampleSelect').appendChild(o);
  });
  $('riskExampleSelect').addEventListener('change', (e) => { const ex = EX.riskSets[e.target.value]; if (ex) loadRisks(ex.risks); });
  $('importRisks').addEventListener('change', (e) => readFile(e.target, (text) => {
    const { risks, errors } = core.parseRisksCSV(text);
    if (errors.length) return showErrors($('riskErrors'), errors);
    loadRisks(risks);
  }));
  $('addRisk').addEventListener('click', () => {
    state.riskRows.push({ id: 'R' + (state.riskRows.length + 1), name: '', p: '', i: '', owner: '' });
    renderRiskTable();
    const inputs = rbody.querySelectorAll('tr:last-child input');
    if (inputs[1]) inputs[1].focus();
  });
  $('clearRisks').addEventListener('click', () => {
    const saved = state.riskRows;
    state.riskRows = [{ id: '', name: '', p: '', i: '', owner: '' }];
    renderRiskTable();
    offerUndo('Таблица рисков очищена.', () => { state.riskRows = saved; renderRiskTable(); });
  });

  $('rankRisks').addEventListener('click', () => {
    const risks = state.riskRows
      .map((r, k) => ({ r, line: k + 1 }))
      .filter(({ r }) => r.id.trim() || r.name.trim() || r.p.trim() || r.i.trim())
      .map(({ r, line }) => ({ id: r.id.trim(), name: r.name.trim(), p: r.p.trim() === '' ? NaN : Number(r.p), i: r.i.trim() === '' ? NaN : Number(r.i), owner: r.owner.trim(), _line: line }));
    let ranked;
    try { ranked = core.rankRisks(risks); }
    catch (err) { showErrors($('riskErrors'), err.errors || [err.message]); $('riskResult').hidden = true; return; }
    showErrors($('riskErrors'), []);
    state.ranked = ranked;
    $('riskResult').hidden = false;
    const frag = document.createDocumentFragment();
    for (const r of ranked) {
      const tr = document.createElement('tr');
      const vals = [r.place, r.id, r.name, r.p, r.i, r.rank, null, r.owner || '—'];
      vals.forEach((v, i) => {
        const td = document.createElement('td');
        if (i === 6) { const z = document.createElement('span'); z.className = 'zone ' + r.zone.key; z.textContent = r.zone.label; td.appendChild(z); }
        else td.textContent = String(v);
        if ([0, 3, 4, 5].includes(i)) td.className = 'num';
        if (i === 1 || i === 5) td.style.fontWeight = '700';
        tr.appendChild(td);
      });
      frag.appendChild(tr);
    }
    $('rankTable').querySelector('tbody').replaceChildren(frag);
    const noOwner = ranked.filter((r) => r.zone.key !== 'green' && !r.owner).map((r) => r.id);
    $('ownerWarn').hidden = noOwner.length === 0;
    $('ownerWarn').textContent = noOwner.length ? `Назначьте владельца рискам ${noOwner.join(', ')}: у каждого риска с рангом от 8 должен быть ответственный и мера реагирования (L8 сл.51).` : '';
    $('matrixSvg').innerHTML = R.riskMatrixSVG(ranked);
    $('map3Svg').innerHTML = R.riskMap3SVG(ranked);
  });
  $('exportRisks').addEventListener('click', () => state.ranked && download('risks_ranked.csv', core.risksToCSV(state.ranked)));
  $('exportMatrix').addEventListener('click', () => state.ranked && svgToPng(R.riskMatrixSVG(state.ranked), 'risk_matrix_5x5.png'));
  $('exportMap3').addEventListener('click', () => state.ranked && svgToPng(R.riskMap3SVG(state.ranked), 'risk_map_3x3.png'));

  // ------------------------------------------------------------ предупреждение о несохранённых данных
  let dirty = false;
  document.addEventListener('input', (e) => { if (e.target.matches('#taskTable input, #riskTable input')) dirty = true; });
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
  ['exportTasks', 'exportCPM', 'exportRisks'].forEach((id) => $(id).addEventListener('click', () => { dirty = false; }));

  // ------------------------------------------------------------ старт
  state.taskRows = Array.from({ length: 6 }, () => ({ id: '', name: '', duration: '', preds: '' }));
  renderTaskTable();
  state.riskRows = [{ id: '', name: '', p: '', i: '', owner: '' }];
  renderRiskTable();
  showTab(location.hash.slice(1) || 'network', { push: false });

  // Состояние приложения — для отладки из консоли браузера
  window.KritPutApp = { state, showTab };
})();
