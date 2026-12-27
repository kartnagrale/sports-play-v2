import { useState } from "react";
import { analyze, budget, female, names, sum, type Candidate } from "./engine";
type Report = ReturnType<typeof analyze>;
type Plan = Report["buy"];
const money = (v: number) => (v == null ? "—" : "₹" + v.toLocaleString("en-IN"));
const pct = (v: number) => Math.round(100 * v) + "%";
const card = "card-elev rounded-2xl p-5 space-y-3";
const grid = "grid gap-4 md:grid-cols-2";
const line = "flex justify-between flex-wrap items-center gap-2 border-b border-current/10 py-2 text-sm";

function Stats({ items }: { items: Record<string, string | number> }) {
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
      {Object.entries(items).map(([k, v]) => (
        <div key={k}>
          <dt className="label-cap opacity-70">{k}</dt>
          <dd className="font-semibold text-lg tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Player({ p }: { p: Candidate }) {
  return (
    <div className="min-w-0">
      <b>{p.fullName}</b> {p.friend && <span className="text-purple-400">♥ {p.q.friend || ""}</span>}
      <div className="opacity-75 text-xs">
        {p.gender} · {p.role || "Unassessed"} {p.q.rank ? "#" + p.q.rank : ""}{" "}
        {p.q.focus ? " · Primary target" : ""} {p.q.must ? " · Required" : ""}
      </div>
    </div>
  );
}

function Squad({ plan, title, data }: { plan: Plan; title: string; data: Report }) {
  if (!plan)
    return (
      <article className={card}>
        <h3>{title}</h3>
        <p>
          {data.missing.length
            ? "Required player unavailable: " + data.missing.map((p) => p.fullName).join(", ")
            : "No completion found. Check remaining players, required picks, quotas, friend limit and price caps."}
        </p>
      </article>
    );
  const left = data.me.purseTotal - plan.spent;
  return (
    <article className={card}>
      <h3 className="text-xl font-semibold">
        {title} · {pct(plan.score)}
      </h3>
      <Stats
        items={{
          Cricket: pct(plan.skill),
          Balance: pct(plan.balance),
          Bonding: pct(plan.friendship),
          Cost: money(plan.spent),
          Left: money(left),
          Women: plan.women,
          Friends: plan.friends,
          "Bat depth": plan.depth,
          Bowlers: plan.options,
          Keepers: plan.keepers,
        }}
      />
      <p className="text-sm">
        {left < data.f.buffer ? "High budget risk" : "Within reserve"} ·{" "}
        {plan.list.filter((p) => !p.q.rank && !p.captain).length} unranked ·{" "}
        {plan.list.filter((p) => p.q.focus).length} primary targets
      </p>
      {plan.list.map((p) => (
        <div className={line} key={p.id}>
          <Player p={p} />
          <span>
            {p.captain ? "Captain" : p.status === "SOLD" ? "Paid" : "Est."} {money(p.price)}
          </span>
        </div>
      ))}
      <p className="text-sm">
        Alternatives ·{" "}
        {data.targets
          .filter((p) => !plan.list.some((x) => x.id === p.id))
          .slice(0, 3)
          .map((p) => p.fullName)
          .join(", ") || "None"}
      </p>
    </article>
  );
}

export default function Dashboard({
  data: d,
  tab,
  mode,
  stale,
}: {
  data: Report;
  tab: number;
  mode: number;
  stale: boolean;
}) {
  const [filter, setFilter] = useState("");
  const { me, s, owned, funds, current: p, f, targets } = d;
  const friends = owned.filter((x) => x.friend);
  const spend = sum(friends.map((x) => x.soldPrice));
  const womenSpend = sum(owned.filter(female).map((x) => x.soldPrice));
  const focus = d.all.filter((x) => x.q.focus);
  const opponents = s.teams.filter((t) => t.id !== me.id);
  const lost = d.all.filter(
    (x) =>
      x.status === "SOLD" && x.teamId !== me.id && (x.q.focus || x.friend || x.q.must || x.q.rank === 1),
  );
  const selected = d.plans[mode];
  const needs = owned.filter((x) => x.bowl).length;
  const remaining = selected?.list.filter((x) => x.status !== "SOLD" && x.id !== p?.id) ?? [];
  const friendReserve = sum(
    remaining.filter((x) => x.friend && !female(x)).map((x) => x.price - x.basePrice),
  );
  const womenReserve = sum(remaining.filter(female).map((x) => x.price - x.basePrice));
  const cricketReserve = sum(
    remaining.filter((x) => !x.friend && !female(x)).map((x) => x.price - x.basePrice),
  );
  const contested = s.teams.filter(
    (t) => t.id !== me.id && t.purseRemaining > 0 && t.totalPlayers < s.maxSquadSize,
  );

  const lastSale = d.all.filter((x) => x.status === "SOLD" && !x.captain).length;
  const average = lastSale
    ? sum(d.all.filter((x) => x.status === "SOLD").map((x) => x.soldPrice)) / lastSale
    : 0;
  const metrics = {
    Purse: money(me.purseRemaining),
    Spent: money(me.purseTotal - me.purseRemaining),
    Reserved: money(funds.reserve),
    Competitive: money(funds.free),
    "Open slots": funds.slots,
    Purchased: owned.filter((x) => !x.captain).length,
    "Women signed": me.femaleCount,
    "Women needed": funds.need,
    Friends: friends.length,
    Affordable: money(funds.limit),
  };
  if (tab === 1)
    return (
      <>
        <p>
          Projected squads include your captain. Budget safe uses expensive estimates. Scores measure
          preference satisfaction. The search samples feasible combinations.
        </p>
        <div className={grid}>
          {d.plans.map((plan, i) => (
            <Squad key={i} plan={plan} data={d} title={String.fromCharCode(65 + i) + " · " + names[i]} />
          ))}
        </div>
      </>
    );
  if (tab === 2)
    return (
      <section className={card}>
        <h2 className="text-xl font-semibold">Upcoming targets</h2>
        <p className="text-sm">
          Estimates use public sales, purse pressure and your private prices. A zero ceiling means the
          current plan favours skipping.
        </p>
        <input
          className="input"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search by name, role or gender"
        />
        {targets
          .filter((x) =>
            [x.fullName, x.role, x.gender].join(" ").toLowerCase().includes(filter.toLowerCase()),
          )
          .map((x) => (
            <div key={x.id} className={line}>
              <Player p={x} />
              <div>
                <b>
                  {x.q.must
                    ? "Mandatory"
                    : selected?.list.some((y) => y.id === x.id)
                      ? "Target"
                      : "Alternative"}
                </b>{" "}
                · {x.status} · {x.confidence} confidence
                <div>
                  {money(x.low)} – {money(x.high)} · Aim {money(x.q.target || x.expected)} · Ceiling{" "}
                  {money(x.cap)}
                </div>
                <div className="text-xs opacity-70">
                  Alternatives ·{" "}
                  {targets
                    .filter((t) => t !== x && t.role === x.role && t.gender === x.gender)
                    .slice(0, 2)
                    .map((t) => t.fullName)
                    .join(", ") || "None"}
                </div>
              </div>
            </div>
          ))}
      </section>
    );
  if (tab === 3)
    return (
      <div className={grid}>
        {s.teams.map((t) => {
          const b = budget(t, s, d.base);
          const capacity = s.teamBidLimits?.[t.id] ?? 0;
          return (
            <section className={card} key={t.id}>
              <h3 className="font-bold text-xl">
                {t.name} {p && capacity >= d.next ? "· Can compete" : ""}
              </h3>
              <Stats
                items={{
                  Initial: money(t.purseTotal),
                  Paid: money(t.purseTotal - t.purseRemaining),
                  Purse: money(t.purseRemaining),
                  Purchased: t.totalPlayers - 1,
                  Slots: b.slots,
                  Reserved: money(b.reserve),
                  Competitive: money(b.free),
                  Affordable: money(b.limit),
                  Women: t.femaleCount,
                  Required: b.need,
                }}
              />
              {p && (
                <p>
                  Legal limit {money(capacity)} · Estimated demand{" "}
                  {female(p) && b.need ? "High due to quota" : "Unknown"}
                </p>
              )}
              {d.all
                .filter((x) => x.teamId === t.id)
                .map((x) => (
                  <div className={line} key={x.id}>
                    {x.fullName} · {x.gender} · {x.skillLevel} <span>{money(x.soldPrice)}</span>
                  </div>
                ))}
            </section>
          );
        })}
      </div>
    );
  const isLive = !stale && s.status === "RUNNING" && !!p;
  const color = /Bid$|Strong|Secure/.test(d.action)
    ? "text-emerald-400"
    : /Skip|Stop|affordable/.test(d.action)
      ? "text-rose-400"
      : d.action === "Caution"
        ? "text-amber-400"
        : "text-sky-400";
  return (
    <>
      <section className={card}>
        <Stats items={metrics} />
        <div
          className="flex overflow-hidden h-2 rounded-full bg-gray-500/20"
          aria-label="Remaining purse allocations"
        >
          {[
            [funds.reserve, "bg-slate-400"],
            [womenReserve, "bg-teal-400"],
            [friendReserve, "bg-purple-400"],
            [cricketReserve, "bg-sky-500"],
          ].map(([n, c]) => (
            <div
              key={c}
              className={String(c)}
              style={{ width: pct(Number(n) / Math.max(1, me.purseRemaining)) }}
            />
          ))}
        </div>
        <p className="text-sm">
          Projected premiums above base · Women {money(womenReserve)} · Other friends {money(friendReserve)}{" "}
          · Other picks {money(cricketReserve)} · Buffer {money(f.buffer)}
        </p>
        <p className="text-sm">
          {needs} bowling options signed · {contested.length} opponents with open slots · Average sale{" "}
          {average ? money(Math.round(average)) : "—"}
        </p>
      </section>
      <section className={card}>
        <div className="flex flex-wrap justify-between items-start gap-4">
          <div>
            <p className="label-cap">On the block</p>
            <h2 className="text-3xl font-bold">{p?.fullName || "Waiting for draw"}</h2>
            {p && (
              <p>
                {p.gender} · {p.role} · {p.q.rank ? "Rank " + p.q.rank : "Unranked"}{" "}
                {p.q.focus ? "· Primary target" : ""}{" "}
                {p.friend ? "· ♥ " + (p.q.friend || "Preferred") : ""}
              </p>
            )}
          </div>
          <div aria-live="polite">
            <strong className={"text-3xl " + (stale ? "opacity-50" : color)}>
              {stale ? "Suspended" : d.action}
            </strong>
            <p className="max-w-md">{!stale && d.reason}</p>
          </div>
        </div>
        {p && (
          <>
            <Stats
              items={{
                Current: money(s.highestBid?.amount),
                Next: money(d.next),
                "Buy near": isLive && d.cap ? money(Math.min(d.cap, p.q.target || p.expected)) : "—",
                "Strategy limit": isLive ? money(d.cap) : "—",
                "Legal limit": money(s.teamBidLimits?.[me.id]),
              }}
            />
            <div className="flex h-2 rounded-full overflow-hidden bg-slate-500/30">
              <div
                className="bg-emerald-400"
                style={{ width: pct(Math.min(p.expected, d.cap) / Math.max(1, funds.limit)) }}
              />
              <div
                className="bg-amber-400"
                style={{ width: pct(Math.max(0, d.cap - p.expected) / Math.max(1, funds.limit)) }}
              />
            </div>
            <p>
              Base {money(p.basePrice)} · {p.confidence} confidence · Leader{" "}
              {s.highestBid?.teamName || "None"} · Turn{" "}
              {s.teams.find((t) => t.id === s.turnTeamId)?.name || "Closed"}
            </p>
            {isLive && (
              <p>
                Ceilings with low / expected / expensive future prices · {d.ranges.map(money).join(" / ")}
              </p>
            )}
            <p>
              Can compete ·{" "}
              {opponents
                .filter((t) => s.teamBidLimits?.[t.id] >= d.next)
                .map((t) => t.name)
                .join(", ") || "None"}
            </p>
            <p>
              Alternatives ·{" "}
              {targets
                .filter((t) => t.role === p.role || (female(t) && female(p)))
                .slice(0, 3)
                .map((t) => t.fullName + " " + money(t.expected))
                .join(" · ") || "None"}
            </p>
          </>
        )}
      </section>
      <div role="status" className="space-y-1 text-amber-400">
        {isLive && s.highestBid && s.highestBid.amount > d.cap && (
          <p>Standing price exceeds this plan’s ceiling.</p>
        )}
        {p && isLive && d.next <= p.expected && d.cap >= d.next && (
          <p>Next bid is within the expected price.</p>
        )}
        {focus.length >= 2 && focus.every((x) => x.teamId === me.id) && (
          <p>Both primary targets secured.</p>
        )}
        {selected && selected.list.filter((x) => x.avoid).length > 0 && (
          <p>Plan uses players marked avoid. Compare alternatives before committing another slot.</p>
        )}
        {lost.length > 0 && <p>Sold elsewhere · {lost.map((x) => x.fullName).join(", ")}</p>}
        {d.women <= d.demand && funds.need > 0 && <p>Women remaining are at or below public demand.</p>}
        {spend > f.bondBudget && <p>Personal spending target exceeded.</p>}
        {selected && selected.options < selected.required && (
          <p>Projected bowling shortfall · {selected.required - selected.options} options.</p>
        )}
        {!selected && <p>No feasible projection found for this plan.</p>}
        {isLive && p && (p.q.focus || p.friend || p.q.rank === 1) && (
          <p>Preferred player on the block · {p.fullName}</p>
        )}
      </div>
      <div className={grid}>
        <section className={card}>
          <h3 className="font-semibold">
            Women · {me.femaleCount} of {s.minFemale} required
          </h3>
          <p>
            {d.women} left for {d.demand} required slots · Target budget left{" "}
            {money(f.femaleBudget - womenSpend)}
          </p>
          {focus.map((x) => (
            <div key={x.id} className={line}>
              <Player p={x} />
              <p>
                {x.teamName || x.status} · {money(x.soldPrice ?? x.expected)} · Max{" "}
                {money(x === p ? d.cap : targets.find((t) => t.id === x.id)?.cap)}
              </p>
            </div>
          ))}
          <p>
            Options ·{" "}
            {targets
              .filter((x) => female(x) && !x.q.focus)
              .slice(0, 3)
              .map((x) => x.fullName)
              .join(", ") || "None"}
          </p>
        </section>
        <section className={card}>
          <h3 className="font-semibold">
            Preferred teammates · {friends.length} of {f.desired} desired
          </h3>
          <p>
            {money(spend)} spent · {money(f.bondBudget - spend)} left on target
          </p>
          {d.all
            .filter((x) => x.friend)
            .map((x) => (
              <div key={x.id} className={line}>
                <Player p={x} />
                <span>
                  {x.teamName || x.status} · {money(x.soldPrice ?? x.expected)}
                </span>
              </div>
            ))}
        </section>
      </div>
      {p && !stale && (
        <div className={grid}>
          <Squad
            data={d}
            plan={d.buy}
            title={"Buy · " + money(me.purseRemaining - d.next) + " left · " + (funds.slots - 1) + " slots"}
          />
          <Squad
            data={d}
            plan={d.skip}
            title={"Skip · " + money(me.purseRemaining) + " left · " + funds.slots + " slots"}
          />
        </div>
      )}
      <section className={card}>
        <h3 className="font-bold">My squad</h3>
        {owned.map((x) => (
          <div className={line} key={x.id}>
            <Player p={x} />
            {x.captain ? "Captain" : money(x.soldPrice)}
          </div>
        ))}
      </section>
    </>
  );
}
