/*
 * КритПуть — ядро расчётов.
 * Метод критического пути (CPM) по нотации лекции 8 (L8 сл.24–28):
 *   старт проекта — день 1; EF = ES + d − 1; ES(послед.) = max(EF предш.) + 1;
 *   LF = min(LS послед.) − 1; LS = LF − d + 1;
 *   TF = LS − ES (общий резерв); FF = min(ES послед.) − EF − 1 (свободный резерв, L8 сл.27).
 * Качественная оценка рисков P×I (L8 сл.51): R = P × I; зоны 1–6 / 8–12 / 15–25.
 *
 * Файл работает и в браузере (глобальный объект KritPut), и в Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KritPut = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_TASKS = 2000;
  const MAX_CRITICAL_PATHS = 100;

  // ---------------------------------------------------------------- CSV

  /** Разбор одной строки CSV с учётом кавычек. */
  function splitCSVLine(line, delim) {
    const out = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === delim) { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  }

  function detectDelimiter(headerLine) {
    if (headerLine.includes(';')) return ';';
    if (headerLine.includes('\t')) return '\t';
    return ',';
  }

  /** Читает CSV в массив объектов по заголовку. Возвращает {rows, errors, header}. */
  function parseCSV(text, columns) {
    const errors = [];
    const lines = String(text).replace(/^﻿/, '').split(/\r?\n/);
    const nonEmpty = lines.map((l, i) => ({ l, n: i + 1 })).filter((x) => x.l.trim() !== '');
    if (nonEmpty.length === 0) return { rows: [], errors: ['Файл пустой'], header: [] };
    const delim = detectDelimiter(nonEmpty[0].l);
    const header = splitCSVLine(nonEmpty[0].l, delim).map((h) => h.toLowerCase());
    const idx = {};
    for (const [key, aliases] of Object.entries(columns)) {
      idx[key] = header.findIndex((h) => aliases.includes(h));
    }
    const missing = Object.entries(idx).filter(([k, v]) => v < 0 && columns[k].required !== false && !columns[k].optional).map(([k]) => k);
    if (missing.length) {
      errors.push(`В заголовке нет столбцов: ${missing.map((k) => columns[k][0]).join(', ')}. Ожидается: ${Object.values(columns).map((a) => a[0]).join(delim)}`);
      return { rows: [], errors, header };
    }
    const rows = [];
    for (const { l, n } of nonEmpty.slice(1)) {
      const cells = splitCSVLine(l, delim);
      if (cells.length > header.length) {
        errors.push(`Строка ${n}: значений больше, чем столбцов в заголовке (${cells.length} > ${header.length}). Если в ячейке несколько значений через «${delim}», заключите её в кавычки или используйте разделитель «;»`);
        continue;
      }
      const row = { _line: n };
      for (const k of Object.keys(columns)) row[k] = idx[k] >= 0 ? (cells[idx[k]] ?? '') : '';
      rows.push(row);
    }
    return { rows, errors, header, delim };
  }

  function csvEscape(v, delim) {
    const s = v === undefined || v === null ? '' : String(v);
    return /["\n\r]/.test(s) || s.includes(delim) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCSV(header, rows, delim = ';') {
    return [header, ...rows].map((r) => r.map((c) => csvEscape(c, delim)).join(delim)).join('\r\n') + '\r\n';
  }

  // ---------------------------------------------------------------- Сеть работ

  const TASK_COLUMNS = {
    id: Object.assign(['id', 'код', 'работа_id'], {}),
    name: Object.assign(['name', 'название', 'работа', 'задача'], { optional: true }),
    duration: ['duration', 'длительность', 'длит', 'дни'],
    preds: Object.assign(['predecessors', 'предшественники', 'предш'], { optional: true }),
  };

  function splitPreds(s) {
    return String(s || '').split(/[\s,|]+/).map((x) => x.trim()).filter((x) => x && x !== '-' && x !== '—');
  }

  /** CSV → массив работ {id, name, duration, preds}. Длительность сохраняется как введена (проверка — в validateTasks). */
  function parseTasksCSV(text) {
    const { rows, errors } = parseCSV(text, TASK_COLUMNS);
    const tasks = rows.map((r) => ({
      id: r.id.trim(),
      name: (r.name || '').trim(),
      duration: r.duration.trim() === '' ? NaN : Number(r.duration.replace(',', '.')),
      preds: splitPreds(r.preds),
      _line: r._line,
    }));
    return { tasks, errors };
  }

  function tasksToCSV(tasks) {
    return toCSV(['id', 'name', 'duration', 'predecessors'],
      tasks.map((t) => [t.id, t.name || '', t.duration, (t.preds || []).join(',')]));
  }

  /** Находит один цикл (как список id) или null. */
  function findCycle(tasks) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const state = new Map(); // 1 — в стеке, 2 — обработан
    const stack = [];
    let cycle = null;
    function dfs(id) {
      state.set(id, 1);
      stack.push(id);
      for (const p of byId.get(id).preds) {
        if (!byId.has(p)) continue;
        if (state.get(p) === 1) {
          cycle = stack.slice(stack.indexOf(p)).concat(p).reverse();
          return true;
        }
        if (!state.get(p) && dfs(p)) return true;
      }
      stack.pop();
      state.set(id, 2);
      return false;
    }
    for (const t of tasks) if (!state.get(t.id) && dfs(t.id)) break;
    return cycle;
  }

  /** Проверка сети. Возвращает массив понятных сообщений (пустой — ошибок нет). */
  function validateTasks(tasks) {
    const errs = [];
    if (!Array.isArray(tasks) || tasks.length === 0) return ['Сеть пуста: добавьте хотя бы одну работу'];
    if (tasks.length > MAX_TASKS) errs.push(`Слишком много работ: ${tasks.length} (максимум ${MAX_TASKS})`);
    const seen = new Map();
    tasks.forEach((t, i) => {
      const where = t._line ? `строка ${t._line}` : `строка ${i + 1}`;
      if (!t.id) errs.push(`${where}: не указан код работы`);
      else if (seen.has(t.id)) errs.push(`${where}: код «${t.id}» повторяется (уже есть в строке ${seen.get(t.id)})`);
      else seen.set(t.id, t._line || i + 1);
      if (!Number.isInteger(t.duration) || t.duration < 1) {
        errs.push(`${where}: длительность работы «${t.id || '?'}» должна быть целым числом дней ≥ 1 (сейчас: «${Number.isNaN(t.duration) ? '' : t.duration}»)`);
      }
    });
    const ids = new Set(tasks.map((t) => t.id));
    tasks.forEach((t, i) => {
      const where = t._line ? `строка ${t._line}` : `строка ${i + 1}`;
      for (const p of t.preds || []) {
        if (p === t.id) errs.push(`${where}: работа «${t.id}» указана предшественником самой себя`);
        else if (!ids.has(p)) errs.push(`${where}: у работы «${t.id}» предшественник «${p}» не найден в сети`);
      }
    });
    if (errs.length === 0) {
      const cyc = findCycle(tasks);
      if (cyc) errs.push(`Цикл в зависимостях: ${cyc.join(' → ')}. В сетевом графике циклов быть не может`);
    }
    return errs;
  }

  /** Топологический порядок (Кана), устойчивый к порядку ввода. */
  function topoOrder(tasks) {
    const indeg = new Map(tasks.map((t) => [t.id, 0]));
    const succ = new Map(tasks.map((t) => [t.id, []]));
    for (const t of tasks) for (const p of t.preds) { indeg.set(t.id, indeg.get(t.id) + 1); succ.get(p).push(t.id); }
    const pos = new Map(tasks.map((t, i) => [t.id, i]));
    const queue = tasks.filter((t) => indeg.get(t.id) === 0).map((t) => t.id);
    const order = [];
    while (queue.length) {
      const id = queue.shift();
      order.push(id);
      for (const s of succ.get(id).sort((a, b) => pos.get(a) - pos.get(b))) {
        indeg.set(s, indeg.get(s) - 1);
        if (indeg.get(s) === 0) queue.push(s);
      }
    }
    return { order, succ };
  }

  /**
   * Расчёт CPM. Бросает Error с массивом errors, если сеть некорректна.
   * Результат: {tasks:[{id,name,duration,preds,succs,ES,EF,LS,LF,TF,FF,critical}], projectDuration, criticalPaths, criticalPathsTruncated}
   */
  function computeCPM(input) {
    const tasks = input.map((t) => ({ id: String(t.id).trim(), name: t.name || '', duration: t.duration, preds: [...new Set((t.preds || []).map(String))], _line: t._line }));
    const errors = validateTasks(tasks);
    if (errors.length) { const e = new Error(errors.join('\n')); e.errors = errors; throw e; }

    const { order, succ } = topoOrder(tasks);
    const T = new Map(tasks.map((t) => [t.id, Object.assign({}, t, { succs: succ.get(t.id) })]));

    // Прямой проход
    for (const id of order) {
      const t = T.get(id);
      t.ES = t.preds.length ? Math.max(...t.preds.map((p) => T.get(p).EF)) + 1 : 1;
      t.EF = t.ES + t.duration - 1;
    }
    const end = Math.max(...order.map((id) => T.get(id).EF));
    // Обратный проход
    for (let i = order.length - 1; i >= 0; i--) {
      const t = T.get(order[i]);
      t.LF = t.succs.length ? Math.min(...t.succs.map((s) => T.get(s).LS)) - 1 : end;
      t.LS = t.LF - t.duration + 1;
      t.TF = t.LS - t.ES;
      t.FF = t.succs.length ? Math.min(...t.succs.map((s) => T.get(s).ES)) - t.EF - 1 : end - t.EF;
      t.critical = t.TF === 0;
    }

    // Все критические пути: цепочки критических работ, связанных «впритык» (EF + 1 = ES)
    const paths = [];
    let truncated = false;
    const starts = order.filter((id) => T.get(id).critical && T.get(id).ES === 1);
    function walk(id, acc) {
      if (paths.length >= MAX_CRITICAL_PATHS) { truncated = true; return; }
      const t = T.get(id);
      const next = t.succs.filter((s) => T.get(s).critical && T.get(s).ES === t.EF + 1);
      if (t.EF === end && next.length === 0) { paths.push(acc.concat(id)); return; }
      for (const s of next) walk(s, acc.concat(id));
    }
    for (const s of starts) walk(s, []);

    const outTasks = tasks.map((t) => {
      const r = T.get(t.id);
      return { id: r.id, name: r.name, duration: r.duration, preds: r.preds, succs: r.succs, ES: r.ES, EF: r.EF, LS: r.LS, LF: r.LF, TF: r.TF, FF: r.FF, critical: r.critical };
    });
    return { tasks: outTasks, order, projectDuration: end, criticalPaths: paths, criticalPathsTruncated: truncated };
  }

  /**
   * Независимая проверка: перебор всех путей «начало → конец» (L6 сл.24).
   * Возвращает пути, отсортированные по убыванию длины. limit — защита от взрыва числа путей.
   */
  function enumeratePaths(input, limit = 100000) {
    const errors = validateTasks(input);
    if (errors.length) { const e = new Error(errors.join('\n')); e.errors = errors; throw e; }
    const byId = new Map(input.map((t) => [t.id, t]));
    const succ = new Map(input.map((t) => [t.id, []]));
    for (const t of input) for (const p of t.preds) succ.get(p).push(t.id);
    const res = [];
    function go(id, acc, len) {
      if (res.length >= limit) return;
      const path = acc.concat(id);
      const l = len + byId.get(id).duration;
      if (succ.get(id).length === 0) { res.push({ path, length: l }); return; }
      for (const s of succ.get(id)) go(s, path, l);
    }
    for (const t of input) if (t.preds.length === 0) go(t.id, [], 0);
    return res.sort((a, b) => b.length - a.length);
  }

  /** День проекта → дата (день 1 = startDate). Возвращает строку ДД.ММ.ГГГГ. */
  function dayToDate(startISO, day) {
    const [y, m, d] = startISO.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + day - 1));
    const p = (n) => String(n).padStart(2, '0');
    return `${p(dt.getUTCDate())}.${p(dt.getUTCMonth() + 1)}.${dt.getUTCFullYear()}`;
  }

  function cpmToCSV(result, startISO) {
    const header = ['id', 'name', 'duration', 'predecessors', 'ES', 'EF', 'LS', 'LF', 'TF', 'FF', 'critical'];
    if (startISO) header.push('start_date', 'finish_date');
    const rows = result.tasks.map((t) => {
      const r = [t.id, t.name, t.duration, t.preds.join(','), t.ES, t.EF, t.LS, t.LF, t.TF, t.FF, t.critical ? 'да' : 'нет'];
      if (startISO) r.push(dayToDate(startISO, t.ES), dayToDate(startISO, t.EF));
      return r;
    });
    rows.push([]);
    rows.push(['Длина критического пути, дн.', result.projectDuration]);
    result.criticalPaths.forEach((p, i) => rows.push([`Критический путь ${i + 1}`, p.join('→')]));
    return toCSV(header, rows);
  }

  // ---------------------------------------------------------------- Риски

  const RISK_COLUMNS = {
    id: ['id', 'код'],
    name: Object.assign(['name', 'риск', 'название'], { optional: true }),
    p: ['p', 'вероятность', 'probability'],
    i: ['i', 'влияние', 'impact'],
    owner: Object.assign(['owner', 'владелец', 'ответственный'], { optional: true }),
  };

  function parseRisksCSV(text) {
    const { rows, errors } = parseCSV(text, RISK_COLUMNS);
    return {
      risks: rows.map((r) => ({ id: r.id.trim(), name: (r.name || '').trim(), p: r.p.trim() === '' ? NaN : Number(r.p), i: r.i.trim() === '' ? NaN : Number(r.i), owner: (r.owner || '').trim(), _line: r._line })),
      errors,
    };
  }

  function validateRisks(risks) {
    const errs = [];
    if (!Array.isArray(risks) || risks.length === 0) return ['Список рисков пуст'];
    const seen = new Set();
    risks.forEach((r, k) => {
      const where = r._line ? `строка ${r._line}` : `строка ${k + 1}`;
      if (!r.id) errs.push(`${where}: не указан код риска`);
      else if (seen.has(r.id)) errs.push(`${where}: код риска «${r.id}» повторяется`);
      seen.add(r.id);
      for (const [key, label] of [['p', 'вероятность P'], ['i', 'влияние I']]) {
        if (!Number.isInteger(r[key]) || r[key] < 1 || r[key] > 5) errs.push(`${where}: ${label} риска «${r.id || '?'}» должна быть целым числом от 1 до 5`);
      }
    });
    return errs;
  }

  /** Зона по рангу (L8 сл.51). */
  function riskZone(rank) {
    if (rank <= 6) return { key: 'green', label: 'принять / мониторить' };
    if (rank <= 12) return { key: 'yellow', label: 'план реагирования' };
    return { key: 'red', label: 'реагировать первыми' };
  }

  /** Уровень по шкале 1–5 для карты 3×3 (L6 сл.29): 1–2 низкий, 3 средний, 4–5 высокий. */
  function level3(v) { return v <= 2 ? 0 : v === 3 ? 1 : 2; }

  /**
   * Ранжирование: R = P×I по убыванию; при равном ранге выше риск с бо́льшим влиянием
   * («редкая катастрофа важнее частой мелочи», L8 сл.52), затем — порядок ввода.
   */
  function rankRisks(input) {
    const risks = input.map((r, k) => Object.assign({}, r, { _k: k }));
    const errors = validateRisks(risks);
    if (errors.length) { const e = new Error(errors.join('\n')); e.errors = errors; throw e; }
    const ranked = risks.map((r) => Object.assign(r, { rank: r.p * r.i, zone: riskZone(r.p * r.i) }))
      .sort((a, b) => b.rank - a.rank || b.i - a.i || a._k - b._k);
    let place = 0;
    ranked.forEach((r, k) => {
      if (k === 0 || r.rank !== ranked[k - 1].rank || r.i !== ranked[k - 1].i) place = k + 1;
      r.place = place;
      delete r._k;
    });
    return ranked;
  }

  function risksToCSV(ranked) {
    return toCSV(['place', 'id', 'name', 'P', 'I', 'R', 'zone', 'owner'],
      ranked.map((r) => [r.place, r.id, r.name, r.p, r.i, r.rank, r.zone.label, r.owner || '']));
  }

  return {
    parseCSV, toCSV, parseTasksCSV, tasksToCSV, validateTasks, findCycle, computeCPM, enumeratePaths,
    dayToDate, cpmToCSV, parseRisksCSV, validateRisks, riskZone, level3, rankRisks, risksToCSV,
    MAX_TASKS,
  };
});
