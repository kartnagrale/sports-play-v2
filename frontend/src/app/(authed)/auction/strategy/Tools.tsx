import { useState, useEffect } from "react";
import { type Input, type Settings, type Preference, defaults } from "./engine";
const roles = ["Batsman", "Bowler", "All-rounder", "Wicket-Keeper"];
const roleFields = {
  role: roles,
  secondary: roles,
  priority: ["Essential", "High", "Medium", "Low", "Avoid"],
};
const numeric = {
  rank: "Category rank",
  overall: "Overall rank",
  batting: "Batting /10",
  bowling: "Bowling /10",
  fielding: "Fielding /10",
  expected: "Expected ₹",
  target: "Target ₹",
  soft: "Soft ceiling ₹",
  hard: "Hard limit ₹",
  friend: "Friend rank",
  affinity: "Bond /10",
  premium: "Extra premium ₹",
};
const flags = {
  focus: "Primary female target",
  keeper: "Wicketkeeper",
  bond: "Preferred teammate",
  must: "Must have",
  avoid: "Avoid",
};
const fields = {
  bats: "Specialist batters",
  bowls: "Specialist bowlers",
  all: "All-rounders",
  depth: "Batting depth",
  options: "Bowling options",
  keepers: "Keepers",
  overs: "Overs",
  perBowler: "Overs per bowler",
  desired: "Desired friends",
  maxFriends: "Friend limit",
  bondBudget: "Friend budget ₹",
  femaleBudget: "Women budget ₹",
  buffer: "Emergency fund ₹",
};
const grid = "grid gap-3 sm:grid-cols-2 xl:grid-cols-4";
const panel = "card-elev rounded-xl p-5 space-y-4 text-sm";

export function Editor({ input, change }: { input: Input; change: (s: Settings) => void }) {
  const { players, prefs: f } = input;
  const [selected, select] = useState("");
  const [query, search] = useState("");
  const [status, filter] = useState("");
  const [flag, show] = useState("");
  const [drag, move] = useState("");
  const editable = players.filter((p) => p.status !== "PREASSIGNED");
  const list = editable
    .filter((p) => {
      const q = f.players[p.id] || {};
      return (
        (!status || status === p.status) &&
        (!flag || q[flag]) &&
        [p.fullName, p.gender, p.skillLevel, q.role, q.priority]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase())
      );
    })
    .sort((a, b) => (f.players[a.id]?.overall || 999) - (f.players[b.id]?.overall || 999));
  const p = list.find((x) => x.id === selected) || list[0];
  const q = f.players[p?.id] || {};
  function update(delta: Preference) {
    change({ ...f, players: { ...f.players, [p.id]: { ...q, ...delta } } });
  }
  function reorder(to: string) {
    if (!drag || drag === to) return;
    const order = editable
      .slice()
      .sort((a, b) => (f.players[a.id]?.overall || 999) - (f.players[b.id]?.overall || 999));
    const start = order.findIndex((x) => x.id === drag);
    if (start < 0) return;
    order.splice(
      order.findIndex((x) => x.id === to),
      0,
      order.splice(start, 1)[0],
    );
    const players = { ...f.players };
    order.forEach((x, i) => (players[x.id] = { ...players[x.id], overall: i + 1 }));
    change({ ...f, players });
    move("");
  }
  return (
    <>
      <section className={panel}>
        <h2 className="font-semibold text-lg">Private player preferences</h2>
        <div className={grid}>
          <input
            className="input"
            placeholder="Name, role, gender or priority"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            className="input"
            aria-label="Player status"
            value={status}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All statuses</option>
            {["AVAILABLE", "ON_BLOCK", "SOLD", "UNSOLD"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <select
            className="input"
            aria-label="Preference"
            value={flag}
            onChange={(e) => show(e.target.value)}
          >
            <option value="">All preferences</option>
            <option value="rank">Cricket rank</option>
            <option value="friend">Friend rank</option>
            {Object.entries(flags).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-5 lg:grid-cols-[15rem_1fr]">
          <div>
            <p className="mb-2">Drag to set overall rankings</p>
            <div className="max-h-64 overflow-y-auto lg:max-h-[36rem]">
              {list.map((item) => (
                <button
                  key={item.id}
                  draggable
                  onDragStart={() => move(item.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => reorder(item.id)}
                  className={"p-3 text-left rounded-lg w-full " + (item === p ? "bg-teal-500/20" : "")}
                  onClick={() => select(item.id)}
                >
                  {f.players[item.id]?.overall || "⋮"} · {item.fullName}
                </button>
              ))}
            </div>
          </div>
          {p ? (
            <div className="space-y-4">
              <div>
                <h3 className="font-bold text-xl">{p.fullName}</h3>
                <p>
                  {p.gender} · Registered {p.skillLevel} · {p.status}
                </p>
                <small className="break-all">{p.id}</small>
              </div>
              <div className={grid}>
                {Object.entries(roleFields).map(([key, options]) => (
                  <label key={key}>
                    {key}
                    <select
                      className="input"
                      value={q[key] || ""}
                      onChange={(e) => update({ [key]: e.target.value })}
                    >
                      <option value="">{key === "role" ? p.skillLevel : "Unassessed"}</option>
                      {options.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                ))}
                {Object.entries(numeric).map(([key, label]) => {
                  const max = label.includes("/10")
                    ? 10
                    : label.includes("rank")
                      ? editable.length
                      : input.state.teams.find((t) => t.id === input.team).purseTotal;
                  return (
                    <label key={key}>
                      {label}
                      <input
                        className="input"
                        type="number"
                        min={0}
                        max={max}
                        value={q[key] ?? ""}
                        onChange={(e) =>
                          update({
                            [key]: e.target.value
                              ? Math.min(max, Math.max(0, Math.floor(+e.target.value)))
                              : undefined,
                          })
                        }
                      />
                    </label>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-4">
                {Object.entries(flags).map(([k, label]) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      disabled={k === "focus" && p.gender !== "FEMALE"}
                      checked={!!q[k]}
                      onChange={(e) => update({ [k]: e.target.checked })}
                    />{" "}
                    {label}
                  </label>
                ))}
              </div>
              <label>
                Private notes
                <textarea
                  className="input"
                  maxLength={500}
                  value={q.notes || ""}
                  onChange={(e) => update({ notes: e.target.value })}
                />
              </label>
            </div>
          ) : (
            <p>No matching players.</p>
          )}
        </div>
      </section>
      <section className={panel}>
        <h2 className="text-lg font-bold">Plan D · Weights and team shape</h2>
        <div className={grid}>
          {(["cricket", "balance", "friends"] as const).map((key, i) => (
            <label key={key}>
              {key} · {f[key]}%
              <input
                type="range"
                className="w-full"
                min={0}
                max={100}
                value={f[key]}
                onChange={(e) => {
                  const a = (["balance", "friends", "cricket"] as const)[i],
                    b = (["friends", "cricket", "balance"] as const)[i];
                  const value = +e.target.value;
                  const share = Math.round(((100 - value) * f[a]) / Math.max(1, f[a] + f[b]));
                  change({ ...f, [key]: value, [a]: share, [b]: 100 - value - share });
                }}
              />
            </label>
          ))}
          <label>
            Captain role
            <select
              className="input"
              value={f.captain}
              onChange={(e) => change({ ...f, captain: e.target.value })}
            >
              {roles.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          {Object.entries(fields).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                className="input"
                type="number"
                min={0}
                value={f[key]}
                onChange={(e) =>
                  change({
                    ...f,
                    [key]: Math.min(
                      10000000,
                      Math.max(key === "perBowler" ? 1 : 0, Math.floor(+e.target.value)),
                    ),
                  })
                }
              />
            </label>
          ))}
        </div>
      </section>
    </>
  );
}

const markets = [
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
export function Simulation({ input }: { input: Input }) {
  const [condition, set] = useState(0);
  const [runs, count] = useState(10);
  const [running, run] = useState(false);
  useEffect(() => {
    display([]);
    run(false);
  }, [input]);
  const [results, display] = useState<
    Array<{
      name: string;
      completed: number;
      score: number;
      skill: number;
      balance: number;
      friendship: number;
      spent: number;
      preferred: number;
      bonds: number;
      women: number;
      focus: number;
    }>
  >([]);
  useEffect(() => {
    if (!running) return;
    display([]);
    const worker = new Worker(new URL("./strategy.worker.ts", import.meta.url));
    worker.onmessage = ({ data }) => {
      display(data || []);
      run(false);
    };
    worker.onerror = () => run(false);
    worker.postMessage({ input, runs, condition });
    return () => worker.terminate();
  }, [running, condition, runs, input]);
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Private simulation</h2>
      <p>
        Each trial replays a fresh order with random bids. Opponents compete within public limits and
        prioritise required slots. Results average completed squads. Prices and rival choices are
        assumptions.
      </p>
      <div className="flex flex-wrap gap-3">
        <select
          className="input max-w-xs"
          aria-label="Market"
          value={condition}
          disabled={running}
          onChange={(e) => {
            display([]);
            set(+e.target.value);
          }}
        >
          {markets.map((n, i) => (
            <option key={n} value={i}>
              {n}
            </option>
          ))}
        </select>
        <select
          className="input max-w-36"
          aria-label="Trials"
          value={runs}
          disabled={running}
          onChange={(e) => {
            display([]);
            count(+e.target.value);
          }}
        >
          {[5, 10, 25, 50].map((n) => (
            <option value={n} key={n}>
              {n} trials
            </option>
          ))}
        </select>
        <button className="btn btn-primary" onClick={() => run(!running)}>
          {running ? "Cancel" : "Compare strategies"}
        </button>
      </div>
      {results.map((r) => {
        const avg = (x: number) => (r.completed ? (x / r.completed).toFixed(1) : "—");
        return (
          <div className="py-3 border-t border-gray-500/25" key={r.name}>
            <strong>
              {r.name} · {r.completed}/{runs} feasible
            </strong>
            {!!r.completed && (
              <p>
                Score {avg(r.score * 100)}% · Cricket {avg(r.skill * 100)}% · Balance {avg(r.balance * 100)}
                % · Friendship {avg(r.friendship * 100)}% · Spent ₹{avg(r.spent)} · Left ₹
                {avg(r.completed * input.state.teams.find((t) => t.id === input.team).purseTotal - r.spent)}{" "}
                · Ranked {avg(r.preferred)} · Friends {avg(r.bonds)} · Women {avg(r.women)} · Primary{" "}
                {avg(r.focus)}
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}