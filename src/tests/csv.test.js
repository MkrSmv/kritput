// Импорт и экспорт CSV (критерий К5).
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../web/js/core.js');
const { networks } = require('../web/js/examples.js');

test('Импорт CSV с разделителем «;» и предшественниками через запятую', () => {
  const { tasks, errors } = core.parseTasksCSV('id;name;duration;predecessors\nA;Анализ;4;\nE;Интеграция;3;C,D\n');
  assert.deepEqual(errors, []);
  assert.deepEqual(tasks.map((t) => [t.id, t.duration, t.preds]), [['A', 4, []], ['E', 3, ['C', 'D']]]);
});

test('Импорт CSV с разделителем «,» и предшественниками в кавычках', () => {
  const { tasks } = core.parseTasksCSV('id,name,duration,predecessors\nE,"Интеграция, сборка",3,"C,D"\n');
  assert.equal(tasks[0].name, 'Интеграция, сборка');
  assert.deepEqual(tasks[0].preds, ['C', 'D']);
});

test('Русские заголовки, BOM, CRLF и пустые строки', () => {
  const { tasks, errors } = core.parseTasksCSV('﻿Код;Название;Длительность;Предшественники\r\n\r\nA;Старт;2;—\r\nB;Финиш;3;A\r\n');
  assert.deepEqual(errors, []);
  assert.equal(tasks.length, 2);
  assert.deepEqual(tasks[0].preds, []);
});

test('Нет обязательного столбца — понятная ошибка', () => {
  const { errors } = core.parseTasksCSV('id;name\nA;x\n');
  assert.match(errors[0], /нет столбцов: duration/);
});

test('Пустой файл — ошибка', () => {
  assert.match(core.parseTasksCSV('   \n').errors[0], /пустой/);
});

test('Экспорт сети и повторный импорт дают ту же сеть (round-trip)', () => {
  const csv = core.tasksToCSV(networks.l8s30.tasks);
  const { tasks } = core.parseTasksCSV(csv);
  assert.deepEqual(tasks.map((t) => [t.id, t.name, t.duration, t.preds]), networks.l8s30.tasks.map((t) => [t.id, t.name, t.duration, t.preds]));
});

test('Экспорт результата содержит ES/EF/LS/LF/TF/FF, даты и критический путь', () => {
  const res = core.computeCPM(networks.l8s29.tasks);
  const csv = core.cpmToCSV(res, '2026-11-21');
  assert.match(csv, /^id;name;duration;predecessors;ES;EF;LS;LF;TF;FF;critical;start_date;finish_date/);
  assert.match(csv, /D;Разработка бэкенда;7;A;5;11;9;15;4;4;нет;25\.11\.2026;01\.12\.2026/);
  assert.match(csv, /Длина критического пути, дн\.;22/);
  assert.match(csv, /Критический путь 1;A→B→C→E→F/);
});

test('Экранирование: точка с запятой и кавычки в названии', () => {
  const csv = core.toCSV(['a'], [['x;"y"']]);
  assert.equal(csv, 'a\r\n"x;""y"""\r\n');
});

test('CSV с «,»: лишние значения в строке не теряются молча, а дают ошибку', () => {
  const { tasks, errors } = core.parseTasksCSV('id,name,duration,predecessors\nA,a,2,\nC,c,2,"A,B"\nD,d,1,A,B');
  assert.deepEqual(tasks.find((t) => t.id === 'C').preds, ['A', 'B']);
  assert.equal(tasks.some((t) => t.id === 'D'), false);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Строка 4/);
});
