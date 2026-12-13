/*
 * КритПуть — отрисовка в SVG: цепочка критического пути (нотация узла L8 сл.24),
 * диаграмма Гантта, матрица рисков 5×5, карта рисков 3×3.
 * Чистые функции: принимают результаты ядра, возвращают строку SVG (её же выгружаем в PNG).
 * Цвета: критическая работа — красный #dc3c3d, работа с резервом — синий #257de0;
 * зоны рисков — зелёный / жёлтый / красный.
 */
(function (root, factory) {
  const api = factory(root.KritPut || (typeof require !== 'undefined' ? require('./core.js') : null));
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KritPutRender = api;
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';

  const FONT = `font-family="Golos Text, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"`;
  const C = {
    paper: '#ffffff', ink: '#1d2522', ink2: '#5f6b66', rule: '#d3ddd8', gridMinor: '#e9efeb', gridMajor: '#d3ddd8',
    crit: '#dc3c3d', critWash: '#fbeceb', normal: '#257de0', slack: '#c9d4cf',
    good: '#0aac23', goodWash: '#d5efd9', warn: '#fbb315', warnWash: '#fde7c2', bad: '#dc3c3d', badWash: '#f8d6d3',
  };
  const LABEL_W = 260;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function trunc(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

  /** 1 день, 2 дня, 5 дней. */
  function plural(n, one, few, many) {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b === 1) return one;
    if (b >= 2 && b <= 4) return few;
    return many;
  }
  const days = (n) => `${n} ${plural(n, 'день', 'дня', 'дней')}`;

  function open(W, H, label) {
    return [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ${FONT} font-size="12" role="img" aria-label="${esc(label)}">`,
      `<rect width="${W}" height="${H}" fill="${C.paper}"/>`];
  }

  // ------------------------------------------------------------------ цепочка КП

  /**
   * Критический путь как цепочка узлов в нотации лекции:
   *   [ES | d | EF] / код и название / [LS | TF | LF].
   * opts.width — ширина области (перенос по строкам), opts.startDate — подписи дат, opts.maxPaths — сколько путей рисовать.
   */
  function cpChainSVG(result, opts = {}) {
    const byId = new Map(result.tasks.map((t) => [t.id, t]));
    const paths = result.criticalPaths.slice(0, opts.maxPaths || 3);
    const w = 124, h = 74, gapX = 36, gapY = opts.startDate ? 56 : 40, padX = 6, titleH = paths.length > 1 ? 22 : 0;
    const maxW = Math.max(w + 2 * padX, opts.width || 1140);
    // справа от последнего узла строки нужен запас под поворот соединителя
    const perRow = Math.max(1, Math.floor((maxW - 2 * padX - gapX / 2 + gapX) / (w + gapX)));
    let y0 = 8;
    const blocks = [];
    let W = 0;
    paths.forEach((path, pi) => {
      const rows = Math.ceil(path.length / perRow);
      const out = [];
      if (titleH) out.push(`<text x="${padX}" y="${y0 + 14}" fill="${C.ink2}" font-size="12">Путь ${pi + 1}</text>`);
      const top = y0 + titleH;
      path.forEach((id, k) => {
        const t = byId.get(id);
        const r = Math.floor(k / perRow), c = k % perRow;
        const x = padX + c * (w + gapX), y = top + r * (h + gapY);
        W = Math.max(W, x + w + padX);
        // связь с предыдущим узлом
        if (k > 0) {
          const pr = Math.floor((k - 1) / perRow), pc = (k - 1) % perRow;
          const px = padX + pc * (w + gapX) + w, py = top + pr * (h + gapY) + h / 2;
          if (pr === r) out.push(`<line x1="${px}" y1="${py}" x2="${x - 4}" y2="${py}" stroke="${C.crit}" stroke-width="2" marker-end="url(#arr)"/>`);
          else {
            // перенос строки: из правого края узла → вниз справа от него → влево ниже подписи дат → в верх следующего узла
            const turnX = px + gapX / 2;
            const midY = top + pr * (h + gapY) + h + (opts.startDate ? 30 : gapY / 2);
            out.push(`<path d="M${px} ${py} H${turnX} V${midY} H${x + w / 2} V${y - 4}" fill="none" stroke="${C.crit}" stroke-width="2" stroke-linejoin="round" marker-end="url(#arr)"/>`);
            W = Math.max(W, turnX + padX);
          }
        }
        const cw = w / 3, rh = 20;
        out.push(`<g class="node" data-id="${esc(id)}"><title>${esc(`${id}${t.name ? ' — ' + t.name : ''}: ES ${t.ES}, EF ${t.EF}, LS ${t.LS}, LF ${t.LF}, резерв ${t.TF}`)}</title>`);
        out.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${C.paper}" stroke="${C.crit}" stroke-width="1.5"/>`);
        out.push(`<line x1="${x}" y1="${y + rh}" x2="${x + w}" y2="${y + rh}" stroke="${C.rule}"/><line x1="${x}" y1="${y + h - rh}" x2="${x + w}" y2="${y + h - rh}" stroke="${C.rule}"/>`);
        for (const yy of [y, y + h - rh]) for (const k2 of [1, 2]) out.push(`<line x1="${x + cw * k2}" y1="${yy}" x2="${x + cw * k2}" y2="${yy + rh}" stroke="${C.rule}"/>`);
        const cell = (vals, yy) => vals.map((v, i) => `<text x="${x + cw * i + cw / 2}" y="${yy + 14}" text-anchor="middle" fill="${C.ink2}" font-size="11" style="font-variant-numeric:tabular-nums">${v}</text>`).join('');
        out.push(cell([t.ES, t.duration, t.EF], y));
        out.push(cell([t.LS, t.TF, t.LF], y + h - rh));
        out.push(`<text x="${x + 8}" y="${y + rh + 22}" fill="${C.ink}" font-weight="700" font-size="14">${esc(trunc(id, 8))}<tspan dx="6" font-weight="400" font-size="11" fill="${C.ink2}">${esc(trunc(t.name || '', id.length > 3 ? 10 : 14))}</tspan></text>`);
        if (opts.startDate) out.push(`<text x="${x + w / 2}" y="${y + h + 15}" text-anchor="middle" fill="${C.ink2}" font-size="11">${core.dayToDate(opts.startDate, t.ES).slice(0, 5)}–${core.dayToDate(opts.startDate, t.EF).slice(0, 5)}</text>`);
        out.push('</g>');
      });
      y0 = top + rows * (h + gapY) + 6;
      blocks.push(out.join(''));
    });
    const H = y0;
    const svg = open(W, H, `Критический путь: ${paths.map((p) => p.join(' → ')).join('; ')}`);
    svg.push(`<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${C.crit}"/></marker></defs>`);
    svg[1] = `<rect width="${W}" height="${H}" fill="none"/>`; // фон даёт «миллиметровка» контейнера; при экспорте подложим белый
    svg.push(...blocks, '</svg>');
    return svg.join('');
  }

  // ------------------------------------------------------------------ Гантт

  /**
   * Диаграмма Гантта. Работы — в порядке ввода. Критические — красные,
   * с резервом — синие; общий резерв TF — тонкая серая дорожка за полосой.
   * opts.startDate — 'YYYY-MM-DD': шкала подписывается датами, крупная сетка — по понедельникам.
   */
  function ganttSVG(result, opts = {}) {
    const tasks = result.tasks;
    const D = result.projectDuration;
    const showTitle = opts.title !== false;
    const rowH = 26, top = showTitle ? 80 : 30, barH = 14;
    const dayW = Math.max(6, Math.min(28, Math.floor(960 / D)));
    const W = LABEL_W + D * dayW + 24;
    const H = top + tasks.length * rowH + 16;
    const out = open(W, H, `Диаграмма Гантта, критический путь ${days(D)}`);
    if (showTitle) {
      out.push(`<text x="16" y="24" font-size="15" font-weight="600" fill="${C.ink}">Диаграмма Гантта</text>`);
      out.push(`<text x="16" y="44" fill="${C.ink2}">Критический путь — ${days(D)}${opts.startDate ? `, ${core.dayToDate(opts.startDate, 1)} – ${core.dayToDate(opts.startDate, D)}` : ''}</text>`);
    }

    // «миллиметровка»: тонкая сетка по дням, крупная — по неделям
    const dow = (d) => {
      if (!opts.startDate) return (d - 1) % 7;
      const [y, m, dd] = opts.startDate.split('-').map(Number);
      return (new Date(Date.UTC(y, m - 1, dd + d - 1)).getUTCDay() + 6) % 7; // 0 = понедельник
    };
    const gridTop = top - 4, gridBot = top + tasks.length * rowH;
    const labelEvery = dayW >= 22 ? 1 : 7;
    for (let d = 1; d <= D + 1; d++) {
      const x = LABEL_W + (d - 1) * dayW;
      const major = dow(d) === 0;
      if (dayW >= 8 || major) out.push(`<line x1="${x}" y1="${gridTop}" x2="${x}" y2="${gridBot}" stroke="${major ? C.gridMajor : C.gridMinor}"/>`);
      const firstFits = d === 1 && !major && (7 - dow(1)) * dayW >= 46;
      if (d <= D && ((labelEvery === 1) || major || firstFits)) {
        const lbl = opts.startDate ? core.dayToDate(opts.startDate, d).slice(0, 5) : String(d);
        out.push(`<text x="${x + 2}" y="${top - 10}" font-size="10" fill="${C.ink2}" style="font-variant-numeric:tabular-nums">${esc(lbl)}</text>`);
      }
    }
    for (let k = 0; k <= tasks.length; k++) out.push(`<line x1="${LABEL_W}" y1="${top + k * rowH}" x2="${W - 24}" y2="${top + k * rowH}" stroke="${C.gridMinor}"/>`);

    tasks.forEach((t, k) => {
      const y = top + k * rowH;
      const cy = y + rowH / 2;
      if (t.critical) out.push(`<rect x="16" y="${cy - 4}" width="8" height="8" rx="2" fill="${C.crit}"/>`);
      out.push(`<text x="30" y="${cy + 4}" fill="${C.ink}"><tspan font-weight="${t.critical ? 700 : 600}">${esc(trunc(t.id, 8))}</tspan><tspan dx="8" fill="${C.ink2}">${esc(trunc(t.name || '', 28))}</tspan></text>`);
      const x = LABEL_W + (t.ES - 1) * dayW;
      const w = t.duration * dayW;
      if (t.TF > 0) out.push(`<rect class="slack" x="${x + w + 2}" y="${cy - 2}" width="${Math.max(0, t.TF * dayW - 2)}" height="4" rx="2" fill="${C.slack}"/>`);
      out.push(`<rect class="bar${t.critical ? ' critical' : ''}" data-id="${esc(t.id)}" x="${x}" y="${cy - barH / 2}" width="${w}" height="${barH}" rx="4" fill="${t.critical ? C.crit : C.normal}"><title>${esc(`${t.id}${t.name ? ' — ' + t.name : ''}: дни ${t.ES}–${t.EF}, поздние ${t.LS}–${t.LF}, резерв TF ${t.TF}, FF ${t.FF}`)}</title></rect>`);
    });
    out.push('</svg>');
    return out.join('');
  }

  // ------------------------------------------------------------------ риски

  const ZONE = { green: [C.goodWash, C.good], yellow: [C.warnWash, C.warn], red: [C.badWash, C.bad] };

  function legendRows(x, y) {
    return [['green', '1–6 — принять / мониторить'], ['yellow', '8–12 — план реагирования'], ['red', '15–25 — реагировать первыми']]
      .map(([z, t], k) => `<rect x="${x}" y="${y + k * 20 - 10}" width="12" height="12" rx="2" fill="${ZONE[z][1]}"/><text x="${x + 20}" y="${y + k * 20}" fill="${C.ink}">${t}</text>`).join('');
  }

  /** Матрица рисков 5×5 (L8 сл.51): в ячейке ранг R = P × I и коды рисков. */
  function riskMatrixSVG(ranked) {
    const cell = 88, left = 64, top = 52, gap = 2;
    const W = left + cell * 5 + 24, H = top + cell * 5 + 120;
    const out = open(W, H, 'Матрица рисков P × I');
    out.push(`<text x="16" y="26" font-size="15" font-weight="600" fill="${C.ink}">Матрица рисков P × I</text>`);
    for (let p = 5; p >= 1; p--) {
      for (let i = 1; i <= 5; i++) {
        const x = left + (i - 1) * cell, y = top + (5 - p) * cell;
        const R = p * i;
        const zone = core.riskZone(R).key;
        out.push(`<rect class="cell zone-${zone}" data-p="${p}" data-i="${i}" x="${x + gap / 2}" y="${y + gap / 2}" width="${cell - gap}" height="${cell - gap}" rx="3" fill="${ZONE[zone][0]}"/>`);
        out.push(`<text x="${x + 8}" y="${y + 17}" font-size="11" fill="${C.ink2}">${R}</text>`);
        const ids = ranked.filter((r) => r.p === p && r.i === i).map((r) => r.id);
        const shown = ids.length > 4 ? 3 : 4;
        ids.slice(0, shown).forEach((id, k) => out.push(`<text class="risk-id" data-id="${esc(id)}" x="${x + cell / 2}" y="${y + 38 + k * 15}" text-anchor="middle" font-weight="700" fill="${C.ink}">${esc(trunc(id, 9))}</text>`));
        if (ids.length > shown) out.push(`<text x="${x + cell / 2}" y="${y + cell - 8}" text-anchor="middle" font-size="10" fill="${C.ink2}">ещё ${ids.length - shown}</text>`);
      }
      out.push(`<text x="${left - 12}" y="${top + (5 - p) * cell + cell / 2 + 4}" text-anchor="end" fill="${C.ink}">${p}</text>`);
    }
    for (let i = 1; i <= 5; i++) out.push(`<text x="${left + (i - 1) * cell + cell / 2}" y="${top + 5 * cell + 18}" text-anchor="middle" fill="${C.ink}">${i}</text>`);
    out.push(`<text x="${left + 2.5 * cell}" y="${top + 5 * cell + 38}" text-anchor="middle" fill="${C.ink2}">Влияние I</text>`);
    out.push(`<text transform="translate(22 ${top + 2.5 * cell}) rotate(-90)" text-anchor="middle" fill="${C.ink2}">Вероятность P</text>`);
    out.push(legendRows(left, top + 5 * cell + 66));
    out.push('</svg>');
    return out.join('');
  }

  /** Карта рисков 3×3 (L6 сл.29, L8 сл.49–50): производная от шкал 1–5. */
  function riskMap3SVG(ranked) {
    const cell = 118, left = 92, top = 52, gap = 2;
    const W = left + cell * 3 + 24, H = top + cell * 3 + 56;
    const zone = [['green', 'green', 'yellow'], ['green', 'yellow', 'red'], ['yellow', 'red', 'red']]; // [P][I]
    const names = ['Низкая', 'Средняя', 'Высокая'];
    const namesI = ['Низкое', 'Среднее', 'Высокое'];
    const out = open(W, H, 'Карта рисков 3 × 3');
    out.push(`<text x="16" y="26" font-size="15" font-weight="600" fill="${C.ink}">Карта рисков 3 × 3</text>`);
    for (let p = 2; p >= 0; p--) {
      for (let i = 0; i < 3; i++) {
        const x = left + i * cell, y = top + (2 - p) * cell;
        out.push(`<rect class="cell3" data-p="${p}" data-i="${i}" x="${x + gap / 2}" y="${y + gap / 2}" width="${cell - gap}" height="${cell - gap}" rx="3" fill="${ZONE[zone[p][i]][0]}"/>`);
        const ids = ranked.filter((r) => core.level3(r.p) === p && core.level3(r.i) === i).map((r) => r.id);
        out.push(`<text x="${x + cell / 2}" y="${y + cell / 2 + 5}" text-anchor="middle" font-weight="700" fill="${C.ink}">${esc(trunc(ids.join(', '), 18))}</text>`);
      }
      out.push(`<text x="${left - 10}" y="${top + (2 - p) * cell + cell / 2 + 4}" text-anchor="end" fill="${C.ink}">${names[p]}</text>`);
    }
    for (let i = 0; i < 3; i++) out.push(`<text x="${left + i * cell + cell / 2}" y="${top + 3 * cell + 18}" text-anchor="middle" fill="${C.ink}">${namesI[i]}</text>`);
    out.push(`<text x="${left + 1.5 * cell}" y="${top + 3 * cell + 40}" text-anchor="middle" fill="${C.ink2}">Влияние (по вертикали — вероятность)</text>`);
    out.push('</svg>');
    return out.join('');
  }

  return { ganttSVG, cpChainSVG, riskMatrixSVG, riskMap3SVG, esc, plural, days, LABEL_W };
});
