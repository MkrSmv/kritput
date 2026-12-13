// Генератор тестовой сети из N работ (детерминированный): у каждой работы 1–3 предшественника среди предыдущих 10.
module.exports = function generateNetwork(n, seed = 7) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const tasks = [];
  for (let k = 0; k < n; k++) {
    const preds = new Set();
    if (k > 0) {
      const m = 1 + Math.floor(rnd() * 3);
      for (let j = 0; j < m; j++) preds.add('W' + Math.max(0, k - 1 - Math.floor(rnd() * 10)));
    }
    tasks.push({ id: 'W' + k, name: 'Работа ' + k, duration: 1 + Math.floor(rnd() * 10), preds: [...preds] });
  }
  return tasks;
};
