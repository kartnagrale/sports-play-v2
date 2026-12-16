"use client";

import { TeamName } from "@/components/TeamLogo";
import {useCallback, useEffect, useState} from "react";
import Link from "next/link";
import {api, type CompetitionConfigurationDto, type CricketTournamentStatsDto, type MatchDto,
  type PlayerDto, type StandingDto} from "@/lib/api";
import {useNavigation} from "@/lib/navigation";
import {createMatchSocket} from "@/lib/ws";
import {BattingTable, BowlingTable, scoringPanel} from "./CricketScorecard";
import {CricketMatchPanel} from "./CricketMatchPanel";

export function CricketPointsTable({rows, rules}: {rows: StandingDto[]; rules?: CompetitionConfigurationDto}) {
  return <section className={`${scoringPanel} space-y-3 p-3 sm:p-5`}>
    <h2 className="text-lg font-bold">Cricket points table</h2>
    {rules && <p className="text-xs text-slate-700 dark:text-blue-100">Win {rules.pointsPerWin} · Loss {rules.pointsPerLoss} · Tie {rules.pointsPerTie} · No result {rules.pointsPerNoResult}</p>}
    <table className="w-full !min-w-0 table-auto text-center [&_td]:px-0.5 [&_th]:px-0.5 text-[11px] tabular-nums sm:text-sm">
      <thead className="text-slate-600 dark:text-blue-200"><tr>
        <th scope="col" className="w-[31%] py-2 text-left">Team</th>
        {[
          ["P","Played"],["W","Won"],["L","Lost"],["T","Tied"],["NR","No result"],["Pts","Points"],["NRR","Net run rate"],
        ].map(([label, full]) => <th key={label} scope="col"><abbr title={full} className="no-underline">{label}</abbr></th>)}
      </tr></thead>
      <tbody className="divide-y divide-slate-200 dark:divide-slate-700 border-t border-slate-200 dark:border-slate-700">
        {rows.map(row => <tr key={row.team.id}>
          <th scope="row" className="[overflow-wrap:anywhere] py-2 pr-1 text-left"><TeamName team={row.team}/></th>
          <td>{row.played}</td><td>{row.won}</td><td>{row.lost}</td><td>{row.tied ?? 0}</td><td>{row.noResult ?? 0}</td>
          <td className="font-bold">{row.totalPoints}</td><td>{row.netRunRate?.toFixed(3) ?? "—"}</td>
        </tr>)}
      </tbody>
    </table>
  </section>;
}

export function CricketRoom({championshipId, rows, refresh}: {championshipId: string; rows: StandingDto[]; refresh: () => void | Promise<void>}) {
  const playerPages = useNavigation(state => state.screens.some(screen => screen.path === "/players"));
  const [matches, setMatches] = useState<MatchDto[]>([]);
  const [players, setPlayers] = useState<PlayerDto[]>([]);
  const [rules, setRules] = useState<CompetitionConfigurationDto>();
  const [stats, setStats] = useState<CricketTournamentStatsDto>();
  const [error, setError] = useState("");
  const base = `/championships/${championshipId}`;
  const load = useCallback(async (all: boolean) => {
    try {
      const [fixtures, figures] = await Promise.all([
        api.get<MatchDto[]>(`${base}/matches`), api.get<CricketTournamentStatsDto>(`${base}/cricket/stats`),
      ]);
      setMatches(fixtures.data);
      setStats(figures.data);
      if (all) {
        const [roster, points] = await Promise.all([
          api.get<PlayerDto[]>(`${base}/players`), api.get<CompetitionConfigurationDto>(`${base}/competition/configuration`),
        ]);
        setPlayers(roster.data);
        setRules(points.data);
      }
      setError("");
    } catch {
      setError("Unable to refresh the cricket room.");
    }
  }, [base]);
  useEffect(() => {
    const initialLoad = window.setTimeout(() => void load(true), 0);
    const reconnect = () => {
      void load(true);
      void refresh();
    };
    const client = createMatchSocket(event => {
      if (event.type === "CRICKET_SCORE_UPDATED" && !event.data?.refreshTournament) return;
      void load(false);
      void refresh();
    }, connected => { if (connected) reconnect(); }, championshipId);
    window.addEventListener("online", reconnect);
    return () => {
      window.clearTimeout(initialLoad);
      window.removeEventListener("online", reconnect);
      void client.deactivate();
    };
  }, [championshipId, load, refresh]);

  const live = matches.filter(fixture => fixture.status === "LIVE");
  const recent = matches.filter(fixture => fixture.status === "COMPLETED").sort(
    (a,b) => b.scheduledAt.localeCompare(a.scheduledAt) || b.matchNumber - a.matchNumber);
  const featured = [...live, ...recent.slice(0,1)];
  const names = Object.fromEntries(players.map(player => [player.id,player.fullName]));
  const name = (id?: string | null) => id && names[id] || "Player";
  return <section className="mb-8 space-y-4" aria-label="Room cricket scores">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="h-heading text-2xl font-bold">{live.length ? "Live cricket" : "Room cricket"}</h2>
      <Link className="btn btn-ghost" href="/matches">All cricket matches</Link>
    </div>
    {error && <p role="alert" className="text-sm text-rose-800 dark:text-rose-200">{error} <button className="underline" onClick={() => void load(true)}>Retry</button></p>}
    {featured.length ? featured.map(fixture => <CricketMatchPanel key={fixture.id} championshipId={championshipId} match={fixture} players={players} canManage={false} compact/>)
      : <p className="text-sm text-slate-600 dark:text-slate-300">Live scores appear here when an innings starts.</p>}
    <CricketPointsTable rows={rows} rules={rules}/>
    {stats && (stats.batting.length > 0 || stats.bowling.length > 0) &&
      <div className="grid min-w-0 gap-3 xl:grid-cols-2">
        <BattingTable rows={[...stats.batting].sort((a,b) => b.runs-a.runs || a.balls-b.balls)} name={name} tournament linkPlayers={playerPages}/>
        <BowlingTable rows={[...stats.bowling].sort((a,b) => b.wickets-a.wickets || a.runsConceded-b.runsConceded)} name={name} tournament linkPlayers={playerPages}/>
      </div>}
  </section>;
}
