// Расчёт критического пути: эталоны лекций (критерий К1) и свойства метода.
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../web/js/core.js');
const { networks } = require('../web/js/examples.js');

const byId = (res) => Object.fromEntries(res.tasks.map((t) => [t.id, t]));
const pick = (t) => [t.ES, t.EF, t.LS, t.LF];

test('L6 сл.24: критический путь A→C→D = 9 дней', () => {
  const r = core.computeCPM(networks.l6s24.tasks);
  assert.equal(r.projectDuration, 9);
  assert.deepEqual(r.criticalPaths, [['A', 'C', 'D']]);
});

test('L6 сл.24: резерв работы B = 1 день', () => {
  const t = byId(core.computeCPM(networks.l6s24.tasks));
  assert.equal(t.B.TF, 1);
  assert.equal(t.B.critical, false);
});

test('L8 сл.24: ранние и поздние сроки всех работ совпадают со слайдом', () => {
  const t = byId(core.computeCPM(networks.l8s24.tasks));
  // Узлы слайда: [ранний старт | длит | ранний финиш] / [поздний старт | резерв | поздний финиш]
  assert.deepEqual(pick(t.A), [1, 5, 1, 5]);
  assert.deepEqual(pick(t.B), [6, 10, 11, 15]);
  assert.deepEqual(pick(t.C), [6, 15, 6, 15]);
  assert.deepEqual(pick(t.D), [16, 30, 16, 30]);
});

test('L8 сл.24: КП A→C→D = 30, путь A→B→D = 25, резерв B = 5', () => {
  const r = core.computeCPM(networks.l8s24.tasks);
  assert.equal(r.projectDuration, 30);
  assert.deepEqual(r.criticalPaths, [['A', 'C', 'D']]);
  assert.equal(byId(r).B.TF, 5);
  const paths = core.enumeratePaths(networks.l8s24.tasks);
  assert.deepEqual(paths.map((p) => [p.path.join(''), p.length]), [['ACD', 30], ['ABD', 25]]);
});

test('L8 сл.28: ранние и поздние сроки всех 10 работ совпадают со слайдом', () => {
  const t = byId(core.computeCPM(networks.l8s28.tasks));
  const expected = {
    A: [1, 3, 1, 3], B: [4, 5, 5, 6], C: [4, 5, 4, 5], D: [4, 8, 6, 10], E: [6, 9, 7, 10],
    F: [6, 8, 6, 8], H: [10, 10, 12, 12], I: [9, 10, 9, 10], G: [11, 12, 11, 12], J: [13, 14, 13, 14],
  };
  for (const [id, v] of Object.entries(expected)) assert.deepEqual(pick(t[id]), v, `работа ${id}`);
});

test('L8 сл.28: критическая цепь A→C→F→I→G→J = 14', () => {
  const r = core.computeCPM(networks.l8s28.tasks);
  assert.equal(r.projectDuration, 14);
  assert.deepEqual(r.criticalPaths, [['A', 'C', 'F', 'I', 'G', 'J']]);
});

test('L8 сл.29: КП A→B→C→E→F = 22 дня, резерв D = 4', () => {
  const r = core.computeCPM(networks.l8s29.tasks);
  assert.equal(r.projectDuration, 22);
  assert.deepEqual(r.criticalPaths, [['A', 'B', 'C', 'E', 'F']]);
  assert.equal(byId(r).D.TF, 4);
  assert.equal(byId(r).D.FF, 4);
});

test('L8 сл.30: два критических пути по 43 дня', () => {
  const r = core.computeCPM(networks.l8s30.tasks);
  assert.equal(r.projectDuration, 43);
  const paths = r.criticalPaths.map((p) => p.join('')).sort();
  assert.deepEqual(paths, ['ABEFGHI', 'ACDFGHI']);
  assert.equal(byId(r).B.TF, 0);
  assert.equal(byId(r).C.TF, 0);
});

for (const key of ['l6s24', 'l8s24', 'l8s28', 'l8s29', 'l8s30', 'project']) {
  test(`Сверка двумя методами (${networks[key].source}): длина CPM = максимальный путь перебора`, () => {
    const r = core.computeCPM(networks[key].tasks);
    const paths = core.enumeratePaths(networks[key].tasks);
    assert.equal(r.projectDuration, paths[0].length);
    const longest = paths.filter((p) => p.length === paths[0].length).map((p) => p.path.join('→')).sort();
    assert.deepEqual(r.criticalPaths.map((p) => p.join('→')).sort(), longest);
  });
}

test('Проект «КритПуть» (план v2): КП 88 дней, 17.09–13.12.2026', () => {
  const r = core.computeCPM(networks.project.tasks);
  assert.equal(r.projectDuration, 88);
  assert.deepEqual(r.criticalPaths, [['A', 'B', 'D', 'E', 'H', 'J', 'K', 'Z', 'M', 'N', 'P', 'Q', 'R', 'S', 'T', 'X']]);
  assert.equal(core.dayToDate('2026-09-17', 1), '17.09.2026');
  assert.equal(core.dayToDate('2026-09-17', 88), '13.12.2026');
});

test('Проект «КритПуть» (план v1, без ЗНИ-1): КП 72 дня, окончание 27.11.2026', () => {
  const v1 = networks.project.tasks
    .filter((t) => !['Z', 'M', 'V', 'W'].includes(t.id))
    .map((t) => ({ ...t, preds: t.id === 'N' ? ['K', 'L'] : t.id === 'T' ? ['S'] : t.preds }));
  const r = core.computeCPM(v1);
  assert.equal(r.projectDuration, 72);
  assert.equal(core.dayToDate('2026-09-17', 72), '27.11.2026');
});

test('Проект: резервы некритических работ совпадают с документом 05 (C 2, F 3/0, G 1, I 3, L 23, O 5, V 32, W 18)', () => {
  const t = byId(core.computeCPM(networks.project.tasks));
  const exp = { C: [2, 2], F: [3, 0], G: [1, 1], I: [3, 3], L: [23, 23], O: [5, 5], V: [32, 32], W: [18, 18] };
  for (const [id, [tf, ff]] of Object.entries(exp)) assert.deepEqual([t[id].TF, t[id].FF], [tf, ff], id);
});

test('Свободный резерв может быть меньше общего (работа F проекта: TF 3, FF 0)', () => {
  const t = byId(core.computeCPM(networks.project.tasks));
  assert.ok(t.F.FF < t.F.TF);
  assert.equal(t.F.FF, t.I.ES - t.F.EF - 1);
});

test('TF = LS − ES = LF − EF для всех работ всех примеров', () => {
  for (const ex of Object.values(networks)) {
    for (const t of core.computeCPM(ex.tasks).tasks) {
      assert.equal(t.TF, t.LS - t.ES);
      assert.equal(t.TF, t.LF - t.EF);
      assert.ok(t.FF >= 0 && t.FF <= t.TF);
    }
  }
});

test('Результат не зависит от порядка ввода работ', () => {
  const tasks = networks.l8s28.tasks;
  const shuffled = [...tasks].reverse();
  const a = byId(core.computeCPM(tasks));
  const b = byId(core.computeCPM(shuffled));
  for (const id of Object.keys(a)) assert.deepEqual(pick(a[id]), pick(b[id]));
});

test('Одна работа: КП = эта работа', () => {
  const r = core.computeCPM([{ id: 'A', duration: 5, preds: [] }]);
  assert.equal(r.projectDuration, 5);
  assert.deepEqual(r.criticalPaths, [['A']]);
});

test('Несколько стартовых и финишных работ', () => {
  const r = core.computeCPM([
    { id: 'S1', duration: 2, preds: [] }, { id: 'S2', duration: 5, preds: [] },
    { id: 'M', duration: 3, preds: ['S1', 'S2'] }, { id: 'F1', duration: 1, preds: ['M'] }, { id: 'F2', duration: 4, preds: ['M'] },
  ]);
  assert.equal(r.projectDuration, 12);
  assert.deepEqual(r.criticalPaths, [['S2', 'M', 'F2']]);
  assert.equal(byId(r).S1.TF, 3);
  assert.equal(byId(r).F1.TF, 3);
});

test('Параллельные независимые цепочки равной длины — два критических пути', () => {
  const r = core.computeCPM([
    { id: 'A', duration: 3, preds: [] }, { id: 'B', duration: 4, preds: ['A'] },
    { id: 'C', duration: 5, preds: [] }, { id: 'D', duration: 2, preds: ['C'] },
  ]);
  assert.equal(r.projectDuration, 7);
  assert.equal(r.criticalPaths.length, 2);
});

test('Повтор предшественника в списке не меняет расчёт', () => {
  const r = core.computeCPM([{ id: 'A', duration: 2, preds: [] }, { id: 'B', duration: 3, preds: ['A', 'A'] }]);
  assert.equal(r.projectDuration, 5);
});

test('Случайные сети (200 шт.): CPM совпадает с перебором путей', () => {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let n = 0; n < 200; n++) {
    const size = 3 + Math.floor(rnd() * 9);
    const tasks = [];
    for (let k = 0; k < size; k++) {
      const preds = [];
      for (let j = 0; j < k; j++) if (rnd() < 0.3) preds.push('T' + j);
      tasks.push({ id: 'T' + k, duration: 1 + Math.floor(rnd() * 9), preds });
    }
    const r = core.computeCPM(tasks);
    const paths = core.enumeratePaths(tasks);
    assert.equal(r.projectDuration, paths[0].length);
    const longest = paths.filter((p) => p.length === paths[0].length).map((p) => p.path.join('→')).sort();
    assert.deepEqual(r.criticalPaths.map((p) => p.join('→')).sort(), longest);
  }
});

test('Сеть из 200 работ рассчитывается корректно и быстро (< 200 мс в Node)', () => {
  const tasks = [];
  for (let k = 0; k < 200; k++) tasks.push({ id: 'W' + k, duration: 1 + (k % 7), preds: k === 0 ? [] : [`W${k - 1}`].concat(k > 5 ? [`W${k - 5}`] : []) });
  const t0 = performance.now();
  const r = core.computeCPM(tasks);
  const ms = performance.now() - t0;
  assert.equal(r.tasks.length, 200);
  assert.ok(ms < 200, `расчёт занял ${ms} мс`);
});

test('Перевод дня проекта в дату учитывает смену месяца и года', () => {
  assert.equal(core.dayToDate('2026-12-30', 3), '01.01.2027');
  assert.equal(core.dayToDate('2026-09-17', 15), '01.10.2026');
});
