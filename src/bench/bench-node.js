// Замер времени расчёта CPM в Node.js (тот же движок V8, что и в Chrome).
const core = require('../web/js/core.js');
const gen = require('./gen.js');

for (const n of [50, 200, 1000]) {
  const tasks = gen(n);
  for (let k = 0; k < 20; k++) core.computeCPM(tasks); // прогрев
  const times = [];
  for (let k = 0; k < 100; k++) {
    const t0 = performance.now();
    core.computeCPM(tasks);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const r = core.computeCPM(tasks);
  console.log(`N=${n}: медиана ${times[50].toFixed(2)} мс, p95 ${times[95].toFixed(2)} мс, макс ${times[99].toFixed(2)} мс; КП ${r.projectDuration} дн., путей ${r.criticalPaths.length}`);
}
