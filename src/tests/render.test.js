// Отрисовка: цепочка КП, диаграмма Гантта и матрицы рисков (критерий К5).
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../web/js/core.js');
const render = require('../web/js/render.js');
const { networks, riskSets } = require('../web/js/examples.js');

const count = (s, re) => (s.match(re) || []).length;

test('Гантт: по одной полосе на работу, критические выделены', () => {
  const svg = render.ganttSVG(core.computeCPM(networks.l8s28.tasks));
  assert.equal(count(svg, /class="bar/g), 10);
  assert.equal(count(svg, /class="bar critical"/g), 6);
});

test('Гантт: полоса начинается в день ES и имеет длину d дней', () => {
  const svg = render.ganttSVG(core.computeCPM(networks.l6s24.tasks));
  const m = svg.match(/data-id="D" x="(\d+)" y="[\d.]+" width="(\d+)"/);
  const dayW = Number(m[2]) / 4; // D длится 4 дня
  assert.equal((Number(m[1]) - render.LABEL_W) / dayW, 5); // ES(D) = 6 → смещение 5 дней
});

test('Гантт: при заданной дате начала шкала и подзаголовок — в датах', () => {
  const svg = render.ganttSVG(core.computeCPM(networks.project.tasks), { startDate: '2026-09-17' });
  assert.match(svg, />21\.09</); // крупная сетка и подписи — по понедельникам
  assert.match(svg, /Критический путь — 88 дней, 17\.09\.2026 – 13\.12\.2026/);
});

test('Цепочка КП: узлы в нотации лекции (ES, d, EF / LS, TF, LF) только для критических работ', () => {
  const res = core.computeCPM(networks.l8s24.tasks);
  const svg = render.cpChainSVG(res);
  assert.deepEqual([...svg.matchAll(/class="node" data-id="(\w+)"/g)].map((m) => m[1]), ['A', 'C', 'D']);
  // узел D: ES 16, d 15, EF 30 / LS 16, TF 0, LF 30
  const d = svg.slice(svg.indexOf('data-id="D"'));
  const nums = [...d.matchAll(/tabular-nums">(\d+)</g)].slice(0, 6).map((m) => Number(m[1]));
  assert.deepEqual(nums, [16, 15, 30, 16, 0, 30]);
});

test('Цепочка КП: несколько критических путей рисуются отдельно (L8 сл.30)', () => {
  const svg = render.cpChainSVG(core.computeCPM(networks.l8s30.tasks));
  assert.match(svg, />Путь 1</);
  assert.match(svg, />Путь 2</);
  assert.equal(count(svg, /class="node"/g), 14);
});

test('Цепочка КП: длинный путь переносится по строкам и не выходит за ширину', () => {
  const svg = render.cpChainSVG(core.computeCPM(networks.project.tasks), { width: 700 });
  const W = Number(svg.match(/width="(\d+)"/)[1]);
  assert.ok(W <= 700, `ширина ${W}`);
  assert.equal(count(svg, /class="node"/g), 16);
});

test('Склонение: 1 день, 22 дня, 88 дней, 11 дней', () => {
  assert.deepEqual([1, 22, 88, 11, 104].map(render.days), ['1 день', '22 дня', '88 дней', '11 дней', '104 дня']);
});

test('Матрица 5×5: 25 ячеек, риски в правильных ячейках', () => {
  const svg = render.riskMatrixSVG(core.rankRisks(riskSets.l8s53.risks));
  assert.equal(count(svg, /class="cell zone-/g), 25);
  assert.equal(count(svg, /class="cell zone-red"/g), 6);
  const idx = (s) => svg.indexOf(s);
  assert.ok(idx('data-p="4" data-i="5"') < idx('data-id="R1"'));
  assert.ok(idx('data-id="R1"') < idx('data-p="3" data-i="1"'));
});

test('Карта 3×3: 9 ячеек, риски сгруппированы', () => {
  const svg = render.riskMap3SVG(core.rankRisks(riskSets.project.risks));
  assert.equal(count(svg, /class="cell3"/g), 9);
  assert.match(svg, /R3, R4, R8/);
});

test('Спецсимволы в названиях экранируются (SVG остаётся корректным)', () => {
  const svg = render.ganttSVG(core.computeCPM([{ id: 'A<1>', name: 'R&D "x"', duration: 2, preds: [] }]));
  assert.ok(!svg.includes('<1>'));
  assert.match(svg, /A&lt;1&gt;/);
  assert.match(svg, /R&amp;D &quot;x&quot;/);
});
