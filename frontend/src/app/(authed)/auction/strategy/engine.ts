import type { AuctionStateDto, PlayerDto, TeamDto } from "@/lib/api";

export type Preference = {
  role?: string;
  secondary?: string;
  rank?: number;
  overall?: number;
  batting?: number;
  bowling?: number;
  fielding?: number;
  keeper?: boolean;
  expected?: number;
  target?: number;
  soft?: number;
  hard?: number;
  priority?: string;
  focus?: boolean;
  friend?: number;
  affinity?: number;
  bond?: boolean;
  must?: boolean;
  premium?: number;
  avoid?: boolean;
  notes?: string;
};
export const defaults = {
  cricket: 55,
  balance: 25,
  friends: 20,
  bats: 2,
  bowls: 3,
  all: 3,
  depth: 5,
  options: 5,
  keepers: 1,
  overs: 10,
  perBowler: 2,
  desired: 3,
  maxFriends: 4,
  bondBudget: 20000,
  femaleBudget: 17000,
  buffer: 2000,
  captain: "Batsman",
  players: {} as Record<string, Preference>,
};
export type Settings = typeof defaults;
export type Input = {
  state: AuctionStateDto;
  players: PlayerDto[];
  team: string;
  base: number;
  prefs: Settings;
};
export const female = (p: PlayerDto) => p.gender === "FEMALE";
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const fraction = (n: number, target: number) => (target ? Math.min(1, n / target) : 1);
const roles = ["Batsman", "Bowler", "All-rounder", "Wicket-Keeper"];
export function liveLimit(s: AuctionStateDto, team: string) {
  const rule = s.teamEligibility?.find(t => t.teamId === team);
  return rule && !rule.unavailableReason && s.eligibleBidTeamIds?.includes(team)
    ? rule.maximumAffordableBid : 0;
}

export function budget(t: TeamDto, s: AuctionStateDto, base: number) {
  const slots = Math.max(0, s.maxSquadSize - t.totalPlayers);
  const reserve = slots * base;
  return {
    slots,
    reserve,
    free: t.purseRemaining - reserve,
    limit: slots > 0 ? t.purseRemaining - reserve + base : 0,
    need: Math.max(0, s.minFemale - t.femaleCount),
  };
}

export function market({ state: s, players, team, base, prefs: f }: Input) {
  const me = s.teams.find((t) => t.id === team)!;
  const funds = budget(me, s, base);
  const step = s.bidIncrement;
  if (!Number.isFinite(step) || step <= 0 || !base || !me) throw Error("Incomplete auction rules");
  const sold = players.filter((p) => p.status === "SOLD" && p.soldPrice > 0);
  const open = players.filter((p) => p.status === "AVAILABLE" || p.status === "ON_BLOCK");
  const women = open.filter(female).length;
  const demand = sum(s.teams.map((t) => budget(t, s, base).need));
  const scarcity = demand / Math.max(1, women);
  const pressure = sum(s.teams.map((t) => budget(t, s, base).free)) / Math.max(1, open.length);
  function assess(p: PlayerDto) {
    const q = f.players[p.id] || {};
    const captain = p.status === "PREASSIGNED" || (p.status === "SOLD" && p.soldPrice === 0);
    const role = q.role || (captain ? f.captain : p.skillLevel);
    const has = (name: string) => role === name || q.secondary === name;
    const similar = sold.filter((x) => x.gender === p.gender && x.skillLevel === p.skillLevel);
    const sample = similar.length ? similar : sold;
    const premium = sample.length
      ? sum(sample.map((x) => x.soldPrice - x.basePrice)) / sample.length
      : step * 2;
    const demandFactor = female(p) ? 1 + scarcity : 1;
    const estimated =
      p.basePrice +
      Math.round(((premium + Math.max(0, pressure) * 0.2) * demandFactor) / (2 * step)) * step;
    const expected = Math.max(p.basePrice, q.expected || q.target || estimated);
    const high = expected + Math.ceil(((expected - p.basePrice) * 0.5) / step + 1) * step;
    const ratings = [q.batting, q.bowling, q.fielding].filter((x) => x > 0);
    const signals = [
      q.rank && 1 / q.rank,
      q.overall && 1 / q.overall,
      ...ratings.map((x) => x / 10),
      ({ Essential: 1, High: 0.85, Medium: 0.55, Low: 0.25 } as Record<string, number>)[q.priority],
      q.focus ? 1 : 0,
    ].filter(Boolean);
    const friend = !!(q.friend || q.bond);
    const avoid = q.avoid || q.priority === "Avoid";
    return {
      ...p,
      q,
      role,
      captain,
      friend,
      avoid,
      expected,
      high,
      low: p.basePrice,
      confidence: q.expected ? "Manual" : similar.length >= 3 ? "Moderate" : "Low",
      cricket: avoid ? 0 : signals.length ? sum(signals) / signals.length : 0.4,
      affinity: friend ? (q.affinity ? q.affinity / 10 : q.friend ? 1 / Math.sqrt(q.friend) : 0.7) : 0,
      bat: has(roles[0]) || has(roles[2]) || !!q.batting,
      bowl: has(roles[1]) || has(roles[2]) || !!q.bowling,
      keeper: has(roles[3]) || q.keeper,
    };
  }
  const all = players.map(assess);
  const owned = all.filter((p) => p.teamId === team && (p.captain || p.status === "SOLD"));
  const pool = all.filter((p) => p.status === "AVAILABLE" || p.status === "ON_BLOCK");
  const current = pool.find((p) => p.id === s.currentPlayer?.id);
  const future = pool.filter((p) => p !== current);
  const missing = all.filter((p) => p.q.must && !owned.includes(p) && !pool.includes(p));
  const stage =
    funds.slots <= Math.ceil(s.maxSquadSize * 0.3) || pressure < step
      ? "Late"
      : open.length > players.length * 0.65
        ? "Early"
        : "Middle";
  return { s, f, me, funds, step, all, owned, pool, current, future, missing, stage, women, demand, base };
}
type Market = ReturnType<typeof market>;
export type Candidate = Market["pool"][number];
type Pick = Candidate & { price: number };
export const names = ["Cricket", "Balance", "Budget safe", "Combined"];
function metrics(list: Pick[], f: Settings, size: number) {
  let bats = 0,
    bowls = 0,
    all = 0,
    depth = 0,
    options = 0,
    keepers = 0,
    women = 0,
    cricket = 0,
    bond = 0,
    friends = 0,
    personal = 0,
    focus = 0;
  for (const p of list) {
    bats += Number(p.role === roles[0]);
    bowls += Number(p.role === roles[1]);
    all += Number(p.role === roles[2]);
    depth += Number(p.bat);
    options += Number(p.bowl);
    keepers += Number(!!p.keeper);
    women += Number(female(p));
    if (p.captain) continue;
    cricket += p.cricket;
    bond += p.affinity;
    friends += Number(p.friend);
    personal += p.friend ? p.price : 0;
    focus += p.q.focus ? p.price : 0;
  }
  const required = Math.max(f.options, Math.ceil(f.overs / Math.max(1, f.perBowler)));
  const balance =
    sum([
      fraction(bats, f.bats),
      fraction(bowls, f.bowls),
      fraction(all, f.all),
      fraction(depth, f.depth),
      fraction(options, required),
      fraction(keepers, f.keepers),
    ]) / 6;
  const skill = cricket / Math.max(1, size - 1);
  const friendship = fraction(bond, f.desired);
  const score =
    (skill * f.cricket + balance * f.balance + friendship * f.friends) /
    Math.max(1, f.cricket + f.balance + f.friends);
  return {
    score,
    skill,
    balance,
    friendship,
    friends,
    personal,
    focus,
    women,
    depth,
    options,
    keepers,
    required,
  };
}

// Bounded knapsack frontier. Keep inexpensive completions alongside high-scoring
// ones so a costly early pick cannot eliminate all gender-feasible solutions.
export function solve(
  m: Market,
  mode: number,
  forced?: Candidate,
  bid = 0,
  skip?: Candidate,
  price: "expected" | "low" | "high" = "expected",
  width = 22,
) {
  const { s, f, me, owned, pool, missing } = m;
  if (missing.length || (skip?.q.must && skip !== forced)) return null;
  const fixed: Pick[] = owned.map((p) => ({ ...p, price: p.soldPrice ?? 0 }));
  const choices: Pick[] = [];
  for (const p of pool) {
    if (p === skip) continue;
    const cost = p === forced ? bid : p[price];
    if (p.q.hard && cost > p.q.hard) {
      if (p === forced || p.q.must) return null;
      continue;
    }
    const item = { ...p, price: cost };
    if (p === forced || p.q.must) fixed.push(item);
    else choices.push(item);
  }
  const size = s.maxSquadSize;
  const count = size - fixed.length;
  if (count < 0 || choices.length < count) return null;
  function evaluate(list: Pick[], spent: number) {
    const stats = metrics(list, f, size);
    const excess = Math.max(0, stats.personal - f.bondBudget) + Math.max(0, stats.focus - f.femaleBudget);
    const utility =
      [stats.skill, stats.balance, stats.score - (0.16 * spent) / me.purseTotal, stats.score][mode] -
      (excess / me.purseTotal) * 0.15 -
      list.filter((p) => p.avoid).length * 0.15;
    return { list, spent, ...stats, utility };
  }
  const start = evaluate(fixed, sum(fixed.map((p) => p.price)));
  const existingFriends = owned.filter((p) => p.friend).length;
  const valid = (x: typeof start) =>
    x.spent <= me.purseTotal &&
    x.women <= size - s.minMale &&
    x.women + size - x.list.length >= s.minFemale &&
    x.friends <= Math.max(f.maxFriends, existingFriends);
  if (!valid(start)) return null;
  let beam = [start];
  for (let i = 0; i < count; i++) {
    const next: typeof beam = [];
    for (const plan of beam) {
      const last =
        plan.list.length === fixed.length ? -1 : choices.findIndex((p) => p === plan.list.at(-1));
      for (let j = last + 1; j <= choices.length - (count - i); j++) {
        const p = choices[j];
        const result = evaluate([...plan.list, p], plan.spent + p.price);
        if (valid(result)) next.push(result);
      }
    }
    next.sort((a, b) => b.utility - a.utility || a.spent - b.spent);
    if (i === count - 1) return next[0] ?? null;
    beam = next.slice(0, width);
    const seen = new Set<number>();
    for (const plan of next.sort((a, b) => a.spent - b.spent)) {
      if (!seen.has(plan.women)) {
        seen.add(plan.women);
        if (!beam.includes(plan)) beam.push(plan);
      }
    }
  }
  return start;
}

export function analyze(input: Input, mode: number) {
  const m = market(input);
  const { s, f, me, pool, current, step, funds, stage } = m;
  const next = s.nextBid ?? s.minimumBid ?? current?.basePrice ?? 0;
  const forecast = mode === 2 ? "high" : "expected";
  const plans = names.map((_, i) => solve(m, i, undefined, 0, undefined, i === 2 ? "high" : "expected"));
  const skip = current ? solve(m, mode, undefined, 0, current, forecast) : plans[mode];
  const buy = current ? solve(m, mode, current, next, undefined, forecast) : null;
  const urgent = m.women <= m.demand && funds.need > 0;
  function ceiling(p: Candidate, plan: typeof buy, other: typeof skip, start: number) {
    if (!plan || (other && plan.utility + 1e-6 < other.utility)) return 0;
    const lock = plan.list.find((x) => x.id === p.id);
    if (!lock || step <= 0) return 0;
    if (!female(p) && funds.need >= funds.slots) return 0;
    const law = p === current ? liveLimit(s, me.id) : funds.limit;
    const margin = Math.max(0, funds.free) / Math.max(1, funds.slots);
    const need = female(p) && funds.need > 0;
    const soft = p.q.soft || p.expected + margin * (p.cricket + 0.5 * p.affinity + (need ? 0.5 : 0));
    const premium = p.friend ? p.q.premium ?? 0 : 0;
    const room = me.purseTotal - plan.spent + lock.price - start;
    const reserve = stage === "Late" || !other ? 0 : Math.min(f.buffer, room);
    const cap = Math.min(
      law,
      p.q.hard || Infinity,
      start + room - reserve,
      other ? soft + premium + (need && urgent ? margin : 0) : Infinity,
    );
    // Reprice the fixed completion on legal increments. Utility is monotone
    // here: the remaining roster is fixed and extra cost only attracts penalties.
    for (let price = start + Math.floor((cap - start) / step) * step; price >= start; price -= step) {
      const extra = price - lock.price;
      const impact = (n: number, limit: number) => Math.max(0, n + extra - limit) - Math.max(0, n - limit);
      const penalty =
        (p.friend ? impact(plan.personal, f.bondBudget) : 0) +
        (p.q.focus ? impact(plan.focus, f.femaleBudget) : 0);
      const value = plan.utility - (penalty * 0.15 + (mode === 2 ? extra * 0.16 : 0)) / me.purseTotal;
      if (!other || value + 1e-6 >= other.utility) return price;
    }
    return 0;
  }
  const cap = current ? ceiling(current, buy, skip, next) : 0;
  let action = "Wait",
    reason = "Waiting for the next player.";
  const leading = s.highestBid?.teamId === me.id || s.maximumBidTeamIds.includes(me.id);
  if (funds.slots <= 0) action = "Squad completed";
  else if (s.status !== "RUNNING") reason = "Auction " + s.status.toLowerCase().replace("_", " ") + ".";
  else if (current) {
    if (leading) {
      action = "Already highest bidder";
      reason = "Hold for the result.";
    } else if (!s.eligibleBidTeamIds?.length) {
      action = "Wait";
      reason = "No open turn. Await the sale or maximum-price draw.";
    } else if (!next || !step || !s.teamEligibility?.length) {
      action = "Insufficient data";
      reason = "Missing auction limits.";
    } else if (liveLimit(s, me.id) < next) {
      action = "Not affordable";
      reason = "Purse reserve or roster quota blocks this bid.";
    } else if (!buy) {
      action = "Skip";
      reason = "No complete squad found within your constraints at this price.";
    } else if (!cap) {
      action = next > current.expected ? "Stop bidding" : "Wait for alternative";
      reason = "Skipping preserves a better projection or protects your price limits.";
    } else if (female(current) && funds.need && (urgent || !skip)) {
      action = "Secure required slot";
      reason = "Limited women remain for outstanding team quotas.";
    } else if (current.avoid || next > current.expected || !skip) {
      action = "Caution";
      reason = "Above target, private avoid flag or no feasible fallback.";
    } else if (current.q.focus || current.q.rank === 1 || current.q.must) {
      action = "Strong buy";
      reason = "Priority target fits the projected squad and reserve.";
    } else {
      action = "Bid";
      reason = "The next bid preserves your preferred completion.";
    }
  }
  const targets = m.future
    .map((p) => {
      const plan = solve(m, mode, p, p.basePrice, undefined, forecast, 8);
      const score = plan
        ? plan.utility +
          (p.q.must ? 0.25 : 0) +
          (female(p) && funds.need ? 0.05 : 0) +
          (p.q.focus ? 0.03 : 0)
        : -Infinity;
      return { ...p, score, cap: ceiling(p, plan, plans[mode], p.basePrice) };
    })
    .sort((a, b) => b.score - a.score || b.cricket - a.cricket);
  return {
    ...m,
    plans,
    skip,
    buy,
    next,
    cap,
    action,
    reason,
    targets,
    ranges: current
      ? ["low", "expected", "high"].map((k: "low" | "expected" | "high") =>
          ceiling(
            current,
            solve(m, mode, current, next, undefined, k),
            solve(m, mode, undefined, 0, current, k),
            next,
          ),
        )
      : [],
  };
}