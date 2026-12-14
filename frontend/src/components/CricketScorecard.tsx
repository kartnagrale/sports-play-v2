import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import type { CricketBatterDto, CricketBowlerDto, CricketDeliveryDto, CricketInningsDto, CricketMatchStateDto, MatchDto } from "@/lib/api";

import { CricketCelebrationBanner } from "./CricketCelebrationBanner";

export const scoringPanel = "min-w-0 rounded-xl border border-slate-200 bg-bg-surface text-[color:var(--text-main)] shadow-sm dark:border-slate-700 dark:bg-[#0b172c]";
export const rate = (value?: number | null) => value == null ? "—" : value.toFixed(2);
export const words = (value: string) => value.toLowerCase().replaceAll("_", " ");

function Team({team, batting}: { team: MatchDto["teamA"]; batting: boolean }) {
  return <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:text-left">
    {team.logoUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={team.logoUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-contain sm:h-14 sm:w-14" />
    ) : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-300 bg-[#fff]/75 dark:border-slate-400/50 dark:bg-black/25 text-xs font-black sm:h-14 sm:w-14 sm:text-sm">{team.shortCode}</span>}
    <div className="min-w-0 break-words text-sm font-bold leading-tight sm:text-lg">
      {team.name}{batting && <span className="mt-1 block text-[11px] font-medium text-slate-700 dark:text-blue-100">Batting</span>}
    </div>
  </div>;
}

export function CricketBanner({ match, state, current, animate, name }: {
  match: MatchDto;
  state: CricketMatchStateDto | null;
  current?: CricketInningsDto;
  animate?: boolean;
  name: NameFor;
}) {
  const teams = [match.teamA, match.teamB];
  const [left, right] = current?.battingTeamId === match.teamB.id ? [match.teamB, match.teamA] : teams;
  const status = state?.resultPending ? "Awaiting confirmation" : state?.status === "LIVE"
    ? (current?.status === "LIVE" ? "Live" : "Innings break")
    : state?.status === "COMPLETED" || match.status === "COMPLETED" ? "Completed" : "Upcoming";
  const winner = teams.find(team => team.id === state?.winnerTeamId);
  const toss = teams.find(team => team.id === state?.tossWinnerTeamId);
  return <div>
  <section aria-label="Cricket scoreboard" className="cricket-score-banner overflow-hidden rounded-2xl border border-blue-200 dark:border-blue-400/35">
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-slate-700 dark:text-blue-100">
      <span>Match {match.matchNumber}{match.venue ? ` · ${match.venue}` : ""}</span>
      <span className={`rounded-full px-3 py-1 font-semibold ${status === "Live" ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300" : "bg-bg-elev"}`} data-testid="cricket-status">{status}</span>
    </div>
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-slate-950 dark:text-[#fff] px-3 py-5 sm:gap-5 sm:px-6">
      <Team team={left} batting={current?.status === "LIVE"} />
      <div className="text-center tabular-nums">
        <div className="text-4xl font-black leading-none sm:text-6xl" data-testid="cricket-score">{current ? `${current.runs}/${current.wickets}` : "–"}</div>
        <div className="mt-1 text-xs font-semibold text-slate-700 dark:text-blue-100 sm:text-base" data-testid="cricket-overs">{current ? `${current.overs} overs` : state ? `${state.oversPerInnings} overs per innings` : ""}</div>
      </div>
      <div className="min-w-0 max-w-full justify-self-end"><Team team={right} batting={false} /></div>
    </div>
    {current && <div className="flex flex-wrap justify-center gap-x-5 gap-y-1 px-3 py-3 text-sm tabular-nums text-slate-700 dark:text-blue-100">
      <span>CRR <strong>{rate(current.currentRunRate)}</strong></span>
      {current.target != null && <><span>Target <strong>{current.target}</strong></span>
        {current.status === "LIVE" && <><span><strong>{Math.max(0, current.target - current.runs)}</strong> runs needed</span>
          <span><strong>{current.ballsRemaining}</strong> balls left</span><span>RRR <strong>{rate(current.requiredRunRate)}</strong></span></>}</>}
    </div>}
    {state?.resultText && <p className="border-t border-white/10 px-3 py-2 text-center font-bold text-blue-950 dark:text-blue-50">
      {winner ? `${winner.name} · ` : ""}{state.resultText}
    </p>}
    {toss && <p className="border-t border-white/10 px-3 py-2 text-center text-xs text-slate-600 dark:text-blue-200">{toss.name} won the toss and chose to {state?.tossDecision?.toLowerCase()}</p>}
  </section>
  {animate && current && <CricketCelebrationBanner key={current.id} deliveries={current.deliveries}
    team={left.name} name={name}/>}
  </div>;
}

type NameFor = (id?: string | null) => string;
function deliveryLabel(ball: CricketDeliveryDto) {
  if (ball.wicket) return ball.totalRuns ? `W+${ball.totalRuns}` : "W";
  if (ball.wides) return `${ball.wides}wd`;
  if (ball.noBalls) return `${ball.totalRuns}nb`;
  if (ball.byes) return `${ball.byes}b`;
  if (ball.legByes) return `${ball.legByes}lb`;
  if (ball.penaltyRuns) return `${ball.totalRuns}p`;
  return String(ball.batterRuns);
}

function describe(ball: CricketDeliveryDto, name: NameFor) {
  const extras = [
    ball.wides ? `${ball.wides} wide runs` : "",
    ball.noBalls ? `${ball.noBalls} no-ball extras` : "",
    ball.byes ? `${ball.byes} byes` : "",
    ball.legByes ? `${ball.legByes} leg byes` : "",
    ball.penaltyRuns ? `${ball.penaltyRuns} penalty runs` : "",
  ].filter(Boolean);
  const bat = ball.boundary ? `boundary ${ball.boundary.toLowerCase()}`
    : ball.batterRuns ? `${ball.batterRuns} off the bat` : "";
  const wicket = ball.wicket ? `${name(ball.wicketPlayerId)} out ${words(ball.dismissalType || "")}${ball.fielderPlayerId ? ` (${name(ball.fielderPlayerId)})` : ""}` : "";
  return `${name(ball.bowlerPlayerId)} to ${name(ball.strikerPlayerId)} · ${[bat, ...extras, wicket].filter(Boolean).join(", ") || "dot ball"}`;
}

function BallChip({ball}: { ball: CricketDeliveryDto }) {
  const style = ball.wicket ? "bg-[#ad1740]" : !ball.legalBall || ball.byes || ball.legByes
    ? "bg-[#532f92]" : ball.boundary ? "bg-[#176447]" : ball.totalRuns ? "bg-[#114f9f]" : "bg-[#253954]";
  return <span className={`inline-grid min-h-8 min-w-8 place-items-center rounded-full px-2 text-xs font-bold text-[#fff] ${style}`}>{deliveryLabel(ball)}</span>;
}

export function CricketCurrent({innings, name}: {innings: CricketInningsDto; name: NameFor}) {
  const bowler = innings.bowlers.find(p => p.playerId === innings.nextBowlerPlayerId);
  const recent = innings.deliveries.slice(-8);
  const last = recent.at(-1);
  return <aside className={scoringPanel}>
    {innings.status === "LIVE" && <div className="divide-y divide-slate-200 dark:divide-slate-700">
      <div className="p-4">
        <h3 className="mb-2 font-bold">Current batters</h3>
        {[innings.nextStrikerPlayerId, innings.nextNonStrikerPlayerId].map((id, index) => {
          const batter = innings.batters.find(p => p.playerId === id);
          return <div key={index} className="flex items-center justify-between gap-2 py-1 text-sm">
            <span>{id ? name(id) : "Awaiting selection"} {index === 0 && <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-semibold text-blue-900 dark:bg-blue-900 dark:text-blue-100">Striker</span>}</span>
            <span className="shrink-0 font-semibold tabular-nums">{id ? `${batter?.runs || 0} (${batter?.balls || 0})` : "—"}{id && <span className="ml-2 text-xs font-normal text-slate-600 dark:text-blue-200">SR {rate(batter?.strikeRate)}</span>}</span>
          </div>;
        })}
      </div>
      <div className="p-4">
        <h3 className="mb-2 font-bold">Current bowler</h3>
        {innings.nextBowlerPlayerId ? <div className="flex justify-between gap-2 text-sm"><span>{name(innings.nextBowlerPlayerId)}</span>
          <span className="shrink-0 font-semibold tabular-nums">{bowler?.overs || "0.0"} · {bowler?.runsConceded || 0}/{bowler?.wickets || 0}
            <span className="ml-2 text-xs font-normal text-slate-600 dark:text-blue-200">Econ {rate(bowler?.economy)}</span></span></div>
          : <p className="text-sm text-slate-600 dark:text-blue-200">Awaiting bowler selection</p>}
      </div>
    </div>}
    <div className="border-t border-slate-200 dark:border-slate-700 p-4">
      <h3 className="mb-3 font-bold">Recent deliveries</h3>
      <div className="flex flex-wrap gap-1.5">{recent.map(ball => <BallChip key={ball.id} ball={ball}/>)}</div>
      <p className="mt-2 text-sm text-slate-700 dark:text-blue-100" data-testid="cricket-latest-event">{last ? describe(last, name) : "No deliveries yet"}</p>
    </div>
  </aside>;
}

export function CricketScorecards({ innings, name, teams, correct }: {
  innings: CricketInningsDto[];
  name: NameFor;
  teams: [MatchDto["teamA"], MatchDto["teamB"]];
  correct?: (innings: CricketInningsDto, ball: CricketDeliveryDto) => void;
}) {
  const [teamId, setTeamId] = useState<string>();
  const tabId = useId();
  const selected = teamId ?? innings[0]?.battingTeamId ?? teams[0].id;
  const batting = innings.filter(i => i.battingTeamId === selected);
  const bowling = innings.filter(i => i.battingTeamId !== selected);
  const selectedIndex = teams.findIndex(team => team.id === selected);
  return <section className="space-y-4" aria-label="Match scorecard">
    <div role="tablist" aria-label="Teams" className="ui-tabs grid grid-cols-2">
      {teams.map((team, index) => <button type="button" role="tab" id={`${tabId}-team-${index}`}
        key={team.id} aria-selected={selected === team.id} aria-controls={`${tabId}-panel`}
        tabIndex={selected === team.id ? 0 : -1} className="btn px-2"
        onClick={() => setTeamId(team.id)} onKeyDown={event => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - index;
          setTeamId(teams[next].id);
          document.getElementById(`${tabId}-team-${next}`)?.focus();
        }}>{team.name}</button>)}
    </div>
    <div role="tabpanel" id={`${tabId}-panel`} aria-labelledby={`${tabId}-team-${selectedIndex}`} tabIndex={0} className="space-y-4">
      {!batting.length && <p className="text-sm text-slate-600 dark:text-blue-200">This team has yet to bat.</p>}
      {batting.map(i => {
    const extras = i.deliveries.reduce((total, b) => total + b.wides + b.noBalls + b.byes + b.legByes + b.penaltyRuns, 0);
    return <section key={i.id} className="space-y-3">
      <h3 className="font-bold">Innings {i.inningsNumber} · {i.runs}/{i.wickets} ({i.overs} overs)</h3>
      <BattingTable rows={i.batters} name={name} deliveries={i.deliveries} />
      <p className="text-sm text-slate-700 dark:text-blue-100">Extras {extras}</p>
      <details className={`${scoringPanel} p-4`}>
        <summary className="cursor-pointer font-bold">Ball-by-ball history ({i.deliveries.length})</summary>
        <ol className="mt-2 divide-y divide-slate-200 dark:divide-slate-700">{[...i.deliveries].reverse().map(ball => <li className="flex flex-wrap items-center gap-2 py-2 text-sm" key={ball.id}>
          <span className="text-slate-600 dark:text-blue-200">#{ball.sequence}</span><BallChip ball={ball}/><span className="min-w-0 flex-1">{describe(ball, name)}</span>
          {correct && <button className="btn btn-ghost text-xs" onClick={() => correct(i, ball)}>Correct #{ball.sequence}</button>}
        </li>)}</ol>
      </details>
    </section>;
      })}
      {bowling.filter(i => i.bowlers.length > 0).map(i => <section key={i.id} className="space-y-2">
        {bowling.length > 1 && <h3 className="font-bold">Bowling in innings {i.inningsNumber}</h3>}
        <BowlingTable rows={i.bowlers} name={name}/>
      </section>)}
    </div>
  </section>;
}

function Table({ title, columns, children }: { title: string; columns: string[]; children: ReactNode }) {
  return <section className={scoringPanel}>
    <h3 className="rounded-t-xl bg-blue-50 text-blue-950 dark:bg-[#122b51] dark:text-blue-50 px-3 py-2 font-bold">{title}</h3>
    <div className="px-2">
      <table className="w-full !min-w-0 table-auto text-center [&_td]:px-0.5 [&_th]:px-0.5 text-[11px] tabular-nums sm:text-xs">
        <thead className="text-slate-600 dark:text-blue-200"><tr>{columns.map((column, index) => <th scope="col" key={column} className={index === 0 ? "w-[30%] py-2 text-left" : "py-2"}>{column}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-700 border-t border-slate-200 dark:border-slate-700">{children}</tbody>
      </table>
    </div>
  </section>;
}

const td = "py-2";
function PlayerCell({ id, name, link, children }: {id: string; name: NameFor; link?: boolean; children?: ReactNode}) {
  return <th scope="row" className="[overflow-wrap:anywhere] py-2 pr-1 text-left font-semibold">{link
    ? <Link className="underline decoration-blue-400/70 underline-offset-2" href={`/players#player-${id}`}>{name(id)}</Link> : name(id)}{children}</th>;
}
function dismissalLabel(ball: CricketDeliveryDto, name: NameFor) {
  if (ball.dismissalType === "BOWLED") return `b ${name(ball.bowlerPlayerId)}`;
  if (ball.dismissalType === "LBW") return `lbw b ${name(ball.bowlerPlayerId)}`;
  if (ball.dismissalType === "CAUGHT" && ball.fielderPlayerId) return `c ${name(ball.fielderPlayerId)} b ${name(ball.bowlerPlayerId)}`;
  if (ball.dismissalType === "STUMPED" && ball.fielderPlayerId) return `st ${name(ball.fielderPlayerId)} b ${name(ball.bowlerPlayerId)}`;
  if (ball.dismissalType === "RUN_OUT" && ball.fielderPlayerId) return `Run out (${name(ball.fielderPlayerId)})`;
  return words(ball.dismissalType || "Out");
}

export function BattingTable({rows, name, tournament, linkPlayers, deliveries}: {
  rows: CricketBatterDto[]; name: NameFor; tournament?: boolean; linkPlayers?: boolean; deliveries?: CricketDeliveryDto[];
}) {
  return <Table title={tournament ? "Tournament batting" : "Batting scorecard"} columns={["Batter", "R", "B", "4s", "6s", "SR"]}>
    {rows.map(row => {
      const wicket = deliveries?.find(ball => ball.wicketPlayerId === row.playerId);
      return <tr key={row.playerId}>
      <PlayerCell id={row.playerId} name={name} link={linkPlayers}>
        {!tournament && <span className="block font-normal text-slate-600 dark:text-blue-200">
          {wicket ? dismissalLabel(wicket, name) : row.out ? words(row.dismissal || "Out") : "Not out"}
        </span>}
      </PlayerCell>
      <td className={td}>{row.runs}</td><td>{row.balls}</td><td>{row.fours}</td><td>{row.sixes}</td><td>{rate(row.strikeRate)}</td>
    </tr>;})}
  </Table>;
}
export function BowlingTable({rows, name, tournament, linkPlayers}: { rows: CricketBowlerDto[]; name: NameFor; tournament?: boolean; linkPlayers?: boolean }) {
  return <Table title={tournament ? "Tournament bowling" : "Bowling scorecard"} columns={["Bowler", "O", "M", "R", "W", "Wd", "Nb", "Econ"]}>
    {rows.map(row => <tr key={row.playerId}>
      <PlayerCell id={row.playerId} name={name} link={linkPlayers} />
      <td className={td}>{row.overs}</td><td>{row.maidens}</td><td>{row.runsConceded}</td><td>{row.wickets}</td><td>{row.wides}</td><td>{row.noBalls}</td><td>{rate(row.economy)}</td>
    </tr>)}
  </Table>;
}
