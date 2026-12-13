// Валидация сети работ: понятные сообщения об ошибках ввода (критерий К5).
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../web/js/core.js');

const T = (id, duration, preds = []) => ({ id, duration, preds });
const errs = (tasks) => core.validateTasks(tasks);

test('Пустая сеть — ошибка', () => {
  assert.match(errs([])[0], /пуста/);
});

test('Корректная сеть — ошибок нет', () => {
  assert.deepEqual(errs([T('A', 1), T('B', 2, ['A'])]), []);
});

test('Повторяющийся код работы', () => {
  assert.match(errs([T('A', 1), T('A', 2)]).join(), /«A» повторяется/);
});

test('Пустой код работы', () => {
  assert.match(errs([T('', 1)]).join(), /не указан код/);
});

test('Длительность 0 — ошибка', () => {
  assert.match(errs([T('A', 0)]).join(), /целым числом дней ≥ 1/);
});

test('Отрицательная и дробная длительность — ошибка', () => {
  assert.equal(errs([T('A', -2), T('B', 1.5)]).length, 2);
});

test('Не заполненная длительность (NaN) — ошибка', () => {
  assert.match(errs([T('A', NaN)]).join(), /длительность/);
});

test('Ссылка на несуществующего предшественника', () => {
  assert.match(errs([T('A', 1, ['Q'])]).join(), /предшественник «Q» не найден/);
});

test('Работа — предшественник самой себя', () => {
  assert.match(errs([T('A', 1, ['A'])]).join(), /самой себя/);
});

test('Цикл из двух работ обнаруживается и показывается', () => {
  const e = errs([T('A', 1, ['B']), T('B', 1, ['A'])]).join();
  assert.match(e, /Цикл/);
  assert.match(e, /A → B → A|B → A → B/);
});

test('Цикл из трёх работ внутри большой сети', () => {
  const e = errs([T('S', 1), T('A', 1, ['S', 'C']), T('B', 1, ['A']), T('C', 1, ['B']), T('F', 1, ['C'])]).join();
  assert.match(e, /Цикл в зависимостях: [ABC] → [ABC] → [ABC] → [ABC]/);
});

test('computeCPM бросает ошибку со списком сообщений', () => {
  assert.throws(() => core.computeCPM([T('A', 1, ['B'])]), (err) => Array.isArray(err.errors) && err.errors.length === 1);
});

test('В сообщении указан номер строки исходных данных', () => {
  const { tasks } = core.parseTasksCSV('id;name;duration;predecessors\nA;Анализ;4;\nB;Дизайн;x;A\n');
  assert.match(errs(tasks).join(), /строка 3/);
});
