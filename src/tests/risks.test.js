// Модуль рисков P×I (критерий К2, L8 сл.51–53).
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../web/js/core.js');
const { riskSets } = require('../web/js/examples.js');

test('L8 сл.53: ранги эталона совпадают 5 из 5 (R1 20, R3 15, R5 12, R4 8, R2 6)', () => {
  const ranked = core.rankRisks(riskSets.l8s53.risks);
  assert.deepEqual(ranked.map((r) => [r.id, r.rank]), [['R1', 20], ['R3', 15], ['R5', 12], ['R4', 8], ['R2', 6]]);
});

test('L8 сл.53: топ-2 — R1 и R3 (зона «реагировать первыми»)', () => {
  const ranked = core.rankRisks(riskSets.l8s53.risks);
  assert.deepEqual(ranked.filter((r) => r.zone.key === 'red').map((r) => r.id), ['R1', 'R3']);
});

test('Зоны по L8 сл.51: границы 6 / 8 / 12 / 15', () => {
  assert.equal(core.riskZone(1).key, 'green');
  assert.equal(core.riskZone(6).key, 'green');
  assert.equal(core.riskZone(8).key, 'yellow');
  assert.equal(core.riskZone(12).key, 'yellow');
  assert.equal(core.riskZone(15).key, 'red');
  assert.equal(core.riskZone(25).key, 'red');
});

test('Все 25 ячеек матрицы попадают ровно в одну из трёх зон', () => {
  const zones = { green: 0, yellow: 0, red: 0 };
  for (let p = 1; p <= 5; p++) for (let i = 1; i <= 5; i++) zones[core.riskZone(p * i).key]++;
  assert.deepEqual(zones, { green: 12, yellow: 7, red: 6 });
});

test('Равный ранг: выше риск с большим влиянием («редкая катастрофа важнее частой мелочи»)', () => {
  const ranked = core.rankRisks([{ id: 'X', p: 5, i: 2 }, { id: 'Y', p: 2, i: 5 }]);
  assert.deepEqual(ranked.map((r) => r.id), ['Y', 'X']);
  assert.deepEqual(ranked.map((r) => r.place), [1, 2]);
});

test('Риски проекта «КритПуть»: порядок и ранги совпадают с документом 06', () => {
  const ranked = core.rankRisks(riskSets.project.risks);
  assert.deepEqual(ranked.map((r) => `${r.id}:${r.rank}`), ['R1:20', 'R2:12', 'R3:10', 'R4:10', 'R6:9', 'R5:8', 'R7:6', 'R9:6', 'R8:4']);
});

test('P и I вне диапазона 1–5 — ошибка', () => {
  assert.equal(core.validateRisks([{ id: 'R1', p: 0, i: 6 }]).length, 2);
});

test('Дробные и пустые P/I — ошибка', () => {
  assert.equal(core.validateRisks([{ id: 'R1', p: 2.5, i: NaN }]).length, 2);
});

test('Повтор кода риска — ошибка', () => {
  assert.match(core.validateRisks([{ id: 'R1', p: 1, i: 1 }, { id: 'R1', p: 2, i: 2 }]).join(), /повторяется/);
});

test('Карта 3×3: 1–2 → низкий, 3 → средний, 4–5 → высокий', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(core.level3), [0, 0, 1, 2, 2]);
});

test('Импорт рисков из CSV и экспорт рангов', () => {
  const { risks, errors } = core.parseRisksCSV('id;name;p;i;owner\nR1;API;4;5;Смирнов\nR2;Чеки;2;3;\n');
  assert.deepEqual(errors, []);
  const csv = core.risksToCSV(core.rankRisks(risks));
  assert.match(csv, /^place;id;name;P;I;R;zone;owner\r\n1;R1;API;4;5;20;реагировать первыми;Смирнов/);
});
