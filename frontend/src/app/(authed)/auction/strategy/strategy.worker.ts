import { analyze, defaults, market, names, solve, budget, female, sum, type Input } from "./engine";

export const markets = [
  "Random",
  "Category order",
  "Aggressive",
  "Conservative",
  "High priority demand",
  "Women in demand",
  "First female target expensive",
  "Second female target expensive",
  "First unavailable",
  "Second unavailable",
  "Both unavailable",
];

function simulate(input: Input, condition: number, runs: number) {
  const targets = market(input)
    .pool.filter((p) => p.q.focus)
    .sort((a, b) => a.fullName.localeCompare(b.fullName))
    .reverse();
  const results = names
    .concat(["Top ranks", "Save early", "All-rounders", "Friends", "Women early"])
    .map((name) => ({
      name,
      completed: 0,
      score: 0,
      skill: 0,
      balance: 0,
      friendship: 0,
      spent: 0,
      preferred: 0,
      bonds: 0,
      women: 0,
      focus: 0,
    }));
  for (let trial = 0; trial < runs; trial++) {
    const m = market(input);
    const order = m.pool
      .map((p) => ({ p, key: Math.random() }))
      .sort((a, b) => (condition === 1 ? a.p.role.localeCompare(b.p.role) : 0) || a.key - b.key);
    const sales = order.map(({ p }, i) => {
      const index = targets.findIndex((t) => t.id === p.id);
      const gone = index >= 0 && (condition === 10 || condition === 8 + index);
      const hot =
        condition === 2 ||
        (condition === 4 && p.q.rank === 1) ||
        (condition === 5 && p.gender === "FEMALE") ||
        (index >= 0 && condition === 6 + index);
      const factor = condition === 3 ? 0.3 : hot ? 2.5 : 1;
      const price =
        p.basePrice + Math.round(((p.high - p.basePrice) * Math.random() * factor) / m.step) * m.step;
      return { ...p, expected: price, high: price + m.step * 2, position: i, gone };
    });
    results.forEach((result, i) => {
      const pool = sales
        .filter((p) => !p.gone)
        .map((p) => {
          const boost = [
            false,
            false,
            false,
            false,
            p.q.rank === 1,
            false,
            p.role === "All-rounder",
            p.friend,
            p.gender === "FEMALE",
          ][i];
          return {
            ...p,
            cricket: boost ? 1 : p.cricket,
            avoid:
              p.avoid || (i === 5 && p.position < sales.length / 3 && p.expected > p.basePrice + m.step),
          };
        });
      // Replay the draw with a private copy of each public purse. Only our
      // simulated team uses this captain's settings. Rivals use public needs.
      const rivals = m.s.teams.filter((t) => t.id !== m.me.id).map((t) => ({ ...t }));
      const won: typeof pool = [];
      let cash = m.me.purseRemaining;
      let need = m.funds.need;
      for (const sale of sales) {
        if (won.length >= m.funds.slots) break;
        const left = m.funds.slots - won.length;
        const rivalBids = rivals
          .map((team) => {
            const b = budget(team, m.s, m.base);
            const eligible =
              b.slots > 0 && (female(sale) ? team.maleCount + b.slots > m.s.minMale : b.slots > b.need);
            const cap = eligible ? Math.min(b.limit, sale.expected) : 0;
            return { team, cap, urgency: female(sale) ? b.need : 0 };
          })
          .filter((x) => x.cap >= sale.basePrice)
          .sort((a, b) => b.cap - a.cap || b.urgency - a.urgency);
        const rival = rivalBids[0];
        const cost = rival?.cap ?? sale.basePrice;
        const allowed = !sale.gone && cost <= cash - (left - 1) * m.base && (female(sale) || left > need);
        const remaining = pool.filter((p) => p.position >= sale.position);
        const forecast = remaining.map((p) => ({
          ...p,
          expected: p.position === sale.position ? cost : m.pool.find((x) => x.id === p.id).expected,
        }));
        const projected =
          allowed &&
          solve(
            { ...m, pool: [...won, ...forecast], missing: sales.filter((p) => p.q.must && p.gone) },
            i < 4 ? i : 3,
            forecast[0],
            cost,
            undefined,
            i === 2 ? "high" : "expected",
            2,
          );
        const skip =
          allowed &&
          solve(
            { ...m, pool: [...won, ...forecast], missing: [] },
            i < 4 ? i : 3,
            undefined,
            0,
            forecast[0],
            i === 2 ? "high" : "expected",
            2,
          );
        if (projected && (!skip || projected.utility >= skip.utility - 1e-6)) {
          won.push({ ...sale, expected: cost, high: cost, q: { ...sale.q, must: true } });
          cash -= cost;
          if (female(sale)) need = Math.max(0, need - 1);
        } else if (rival) {
          const team = rival.team;
          team.purseRemaining -= cost;
          team.totalPlayers++;
          if (female(sale)) team.femaleCount++;
          else team.maleCount++;
        }
      }
      const projection = solve({ ...m, pool: won, missing: [] }, 3);
      if (
        !projection ||
        won.length !== m.funds.slots ||
        sales.some((p) => p.q.must && !won.some((x) => x.id === p.id))
      )
        return;
      result.completed++;
      result.spent += sum(projection.list.map((p) => p.soldPrice ?? p.expected));
      result.preferred += projection.list.filter((p) => p.q.rank).length;
      result.focus += projection.list.filter((p) => p.q.focus).length;
      result.bonds += projection.friends;
      result.women += projection.women;

      for (const key of ["score", "skill", "balance", "friendship"] as const)
        result[key] += projection[key];
    });
  }
  return results;
}
self.onmessage = ({ data }) => {
  try {
    const { input, mode, runs, condition } = data;
    input.prefs = { ...defaults, ...input.prefs };
    self.postMessage(runs ? simulate(input, condition, runs) : analyze(input, mode));
  } catch {
    self.postMessage(null);
  }
};
