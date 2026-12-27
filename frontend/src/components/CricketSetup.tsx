import { TeamName } from "@/components/TeamLogo";
import {useId, useState} from "react";
import type {CricketMatchStateDto, CricketSportConfiguration, MatchDto, PlayerDto} from "@/lib/api";
import {scoringPanel} from "./CricketScorecard";

export type Option = {id: string; fullName: string};
export type CricketAction = (action: string, request: () => Promise<unknown>) => Promise<boolean>;
export type Lineup = {strikerPlayerId: string; nonStrikerPlayerId: string; bowlerPlayerId: string};
export const emptyLineup: Lineup = {strikerPlayerId: "", nonStrikerPlayerId: "", bowlerPlayerId: ""};

export function CricketSelect({label, value, options, onChange, emptyLabel = "Select…", disabled}: {
  label: string; value: string; options: Option[]; onChange: (s: string) => void; emptyLabel?: string; disabled?: boolean;
}) {
  const id = useId();
  return <div className="min-w-0">
    <label htmlFor={id} className="mb-1 block text-xs font-semibold text-slate-700 dark:text-blue-100">{label}</label>
    <select id={id} className="input w-full min-w-0" value={value} onChange={e => onChange(e.target.value)} disabled={disabled}>
      <option value="">{emptyLabel}</option>
      {options.map(option => <option value={option.id} key={option.id}>{option.fullName}</option>)}
    </select>
  </div>;
}

function PlayingSide({team, roster, locked, config, busy, save}: {
  team: MatchDto["teamA"]; roster: PlayerDto[]; locked: string[]; config: CricketSportConfiguration; busy: boolean;
  save: (ids: string[], captain: string, keepers: string[]) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [captain, setCaptain] = useState("");
  const [keepers, setKeepers] = useState<string[]>([]);
  const toggle = (id: string) => {
    if (selected.includes(id)) {
      setSelected(selected.filter(player => player !== id));
      setKeepers(keepers.filter(player => player !== id));
      if (captain === id) setCaptain("");
    } else if (selected.length < config.playersPerSide) setSelected([...selected, id]);
  };
  const options = roster.filter(player => selected.includes(player.id));
  return <section className={`${scoringPanel} p-4`}>
    <h3 className="font-bold"><TeamName team={team}/> · {locked.length ? "XI locked" : `${selected.length}/${config.playersPerSide} selected`}</h3>
    {locked.length > 0 ? <p className="mt-2 text-sm text-slate-700 dark:text-blue-100">{locked.map(id => roster.find(p => p.id === id)?.fullName || "Player").join(", ")}</p> :
      <div className="mt-3 space-y-3">
        <fieldset className="grid max-h-52 gap-2 overflow-y-auto sm:grid-cols-2">
          <legend className="sr-only">Playing XI</legend>
          {roster.map(player => <label key={player.id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={selected.includes(player.id)} onChange={() => toggle(player.id)} />{player.fullName}
          </label>)}
        </fieldset>
        <CricketSelect label="Captain" options={options} value={captain} onChange={setCaptain}/>
        {config.requiredWicketkeepers > 0 && <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-2 text-xs font-semibold text-slate-700 dark:text-blue-100">Wicketkeepers · {keepers.length}/{config.requiredWicketkeepers}</legend>
          {options.map(player => <label key={player.id} className="flex items-center gap-1 text-sm">
            <input type="checkbox" checked={keepers.includes(player.id)} onChange={() => setKeepers(keepers.includes(player.id)
              ? keepers.filter(id => id !== player.id) : keepers.length < config.requiredWicketkeepers ? [...keepers, player.id] : keepers)}/>
            {player.fullName}
          </label>)}
        </fieldset>}
        <button className="btn btn-primary" disabled={busy || selected.length !== config.playersPerSide || !captain || keepers.length !== config.requiredWicketkeepers}
          onClick={() => void save(selected, captain, keepers)}>Lock {team.shortCode} XI</button>
      </div>}
  </section>;
}

export function CricketSetup({match, state, config, players, busy, saveXi, saveToss, start}: {
  match: MatchDto; state: CricketMatchStateDto; config: CricketSportConfiguration; players: PlayerDto[]; busy: boolean;
  saveXi: (teamId: string, ids: string[], captain: string, keepers: string[]) => Promise<boolean>;
  saveToss: (winnerTeamId: string, decision: string) => Promise<boolean>;
  start: (teamId: string, lineup: Lineup) => Promise<boolean>;
}) {
  const [tossWinner, setTossWinner] = useState(match.teamA.id);
  const [decision, setDecision] = useState("BAT");
  const [manualBatting, setManualBatting] = useState(match.teamA.id);
  const [lineup, setLineup] = useState(emptyLineup);
  const teams = [match.teamA, match.teamB];
  const teamOptions = teams.map(team => ({id: team.id, fullName: team.name}));
  const other = (id: string) => id === match.teamA.id ? match.teamB.id : match.teamA.id;
  const last = state.innings.at(-1);
  const batting = last ? other(last.battingTeamId) : state.tossWinnerTeamId
    ? (state.tossDecision === "BAT" ? state.tossWinnerTeamId : other(state.tossWinnerTeamId)) : manualBatting;
  const options = (team: string) => players.filter(player => state.playingSides[team]?.includes(player.id));
  const sidesReady = teams.every(team => state.playingSides[team.id]?.length === config.playersPerSide);
  const canStart = sidesReady && (Boolean(state.tossWinnerTeamId) || !config.tossRequired);
  const lastNeedsDecision = state.resultText?.includes("administrative decision required");
  return <div className="space-y-3">
    {!last && !state.tossWinnerTeamId && <div className="grid gap-3 md:grid-cols-2">{teams.map(team =>
      <PlayingSide key={team.id} team={team} roster={players.filter(player => player.teamId === team.id && player.status === "SOLD")}
        locked={state.playingSides[team.id] || []} config={config} busy={busy}
        save={(ids, captain, keepers) => saveXi(team.id, ids, captain, keepers)} />)}</div>}
    {sidesReady && !last && !state.tossWinnerTeamId && <section className={`${scoringPanel} p-4`}>
      <h3 className="mb-3 font-bold">Toss</h3>
      <div className="grid items-end gap-3 sm:grid-cols-3">
        <CricketSelect label="Toss winner" value={tossWinner} options={teamOptions} onChange={setTossWinner} />
        <CricketSelect label="Decision" value={decision} options={[{id:"BAT",fullName:"Bat"},{id:"BOWL",fullName:"Bowl"}]} onChange={setDecision} />
        <button className="btn btn-primary" disabled={busy || !decision || !tossWinner} onClick={() => void saveToss(tossWinner, decision)}>Record toss</button>
      </div>
    </section>}
    {canStart && !lastNeedsDecision && <section className={`${scoringPanel} p-4`}>
      <h3 className="mb-3 font-bold">{last ? `Set up innings ${last.inningsNumber + 1}` : "Set up the first innings"} · {teamOptions.find(team => team.id === batting)?.fullName} batting</h3>
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {!last && !state.tossWinnerTeamId && <CricketSelect label="Batting first" value={manualBatting} options={teamOptions} onChange={id => {setManualBatting(id);setLineup(emptyLineup);}}/>}
        <CricketSelect label="Opening striker" value={lineup.strikerPlayerId} options={options(batting).filter(p => p.id !== lineup.nonStrikerPlayerId)} onChange={id => setLineup({...lineup, strikerPlayerId:id})}/>
        <CricketSelect label="Opening non-striker" value={lineup.nonStrikerPlayerId} options={options(batting).filter(p => p.id !== lineup.strikerPlayerId)} onChange={id => setLineup({...lineup, nonStrikerPlayerId:id})}/>
        <CricketSelect label="Opening bowler" value={lineup.bowlerPlayerId} options={options(other(batting))} onChange={id => setLineup({...lineup, bowlerPlayerId:id})}/>
      </div>
      <button className="btn btn-primary mt-3" disabled={busy || !Object.values(lineup).every(Boolean)} onClick={() => void start(batting, lineup)}>Start {last ? "next innings" : "innings"}</button>
    </section>}
  </div>;
}
