import type {CricketDeliveryDto, CricketSportConfiguration} from "@/lib/api";
import {CricketSelect, type Lineup, type Option} from "./CricketSetup";
import {words} from "./CricketScorecard";

export type DeliveryDraft = Lineup & {
  batterRuns: number; wides: number; noBalls: number; byes: number; legByes: number; penaltyRuns: number;
  wicket: boolean; dismissalType: string; wicketPlayerId: string; fielderPlayerId: string; incomingPlayerId: string;
  completedRuns: number | null; boundary: "" | "FOUR" | "SIX"; crossedOnDismissal: boolean;
};

export const emptyBall: DeliveryDraft = {
  strikerPlayerId: "", nonStrikerPlayerId: "", bowlerPlayerId: "",
  batterRuns: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0, penaltyRuns: 0,
  wicket: false, dismissalType: "", wicketPlayerId: "", fielderPlayerId: "", incomingPlayerId: "",
  completedRuns: null, boundary: "", crossedOnDismissal: false,
};

export function forCorrection(ball: CricketDeliveryDto): DeliveryDraft {
  return {
    ...ball,
    noBalls: ball.noBalls ? 1 : 0,
    dismissalType: ball.dismissalType || "",
    wicketPlayerId: ball.wicketPlayerId || "",
    fielderPlayerId: ball.fielderPlayerId || "",
    incomingPlayerId: ball.incomingPlayerId || "",
    boundary: ball.boundary || (ball.completedRuns == null && ball.batterRuns === 4 ? "FOUR"
      : ball.completedRuns == null && ball.batterRuns === 6 ? "SIX" : ""),
    completedRuns: ball.completedRuns ?? null,
  };
}

export function ballPayload(draft: DeliveryDraft) {
  const {strikerPlayerId, nonStrikerPlayerId, bowlerPlayerId, batterRuns, wides, noBalls, byes, legByes,
    penaltyRuns, wicket, dismissalType, wicketPlayerId, fielderPlayerId, incomingPlayerId, completedRuns,
    boundary, crossedOnDismissal} = draft;
  return {strikerPlayerId, nonStrikerPlayerId, bowlerPlayerId, batterRuns, wides, noBalls, byes, legByes, penaltyRuns,
    wicket, dismissalType: wicket ? dismissalType : null, wicketPlayerId: wicket ? wicketPlayerId : null,
    fielderPlayerId: wicket && fielderPlayerId ? fielderPlayerId : null,
    incomingPlayerId: wicket && incomingPlayerId ? incomingPlayerId : null,
    completedRuns, boundary: boundary || null, crossedOnDismissal};
}

export function totalRuns(draft: DeliveryDraft, rules: CricketSportConfiguration) {
  return draft.batterRuns + draft.wides + draft.noBalls * rules.noBallRuns + draft.byes + draft.legByes + draft.penaltyRuns;
}

export const dismissalOptions = ["BOWLED", "CAUGHT", "LBW", "RUN_OUT", "STUMPED", "HIT_WICKET", "OBSTRUCTING_THE_FIELD", "HIT_BALL_TWICE"];

export function CricketDeliveryForm({draft, change, rules, batters, fielders, incoming, mode, editPlayers, freeHit, inningsEnds}: {
  draft: DeliveryDraft; change: (next: DeliveryDraft) => void; rules: CricketSportConfiguration;
  batters: Option[]; fielders: Option[]; incoming: Option[]; mode: string; editPlayers?: boolean;
  freeHit: boolean; inningsEnds: boolean;
}) {
  const shown = (name: string) => mode === name || ["Other", "Wicket", "Correct delivery"].includes(mode);
  const extra = draft.wides ? "wide" : draft.noBalls ? "noBall" : "";
  const source = draft.byes ? "byes" : draft.legByes ? "legByes" : "batterRuns";
  const dismissalList = dismissalOptions.filter(type => draft.noBalls || freeHit
    ? ["RUN_OUT", "OBSTRUCTING_THE_FIELD", "HIT_BALL_TWICE"].includes(type)
    : !draft.wides || ["RUN_OUT", "STUMPED", "HIT_WICKET", "OBSTRUCTING_THE_FIELD"].includes(type));
  const setSource = (key: string) => {
    if (!key) return;
    change({...draft, batterRuns: 0, boundary: "", byes: key === "byes" ? 1 : 0,
      legByes: key === "legByes" ? 1 : 0, completedRuns: null});
  };
  const number = (label: string, value: number, apply: (value: number) => void) =>
    <label className="block min-w-0"><span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-blue-100">{label}</span>
      <input className="input w-full min-w-0" type="number" min="0" max="99" value={value}
        onChange={e => apply(Math.min(99, Math.max(0, Math.trunc(Number(e.target.value)))))} /></label>;
  return <div className="grid grid-cols-2 gap-3">
    {editPlayers && <>
      <CricketSelect label="Striker" options={batters} value={draft.strikerPlayerId} onChange={id => change({...draft, strikerPlayerId: id})}/>
      <CricketSelect label="Non-striker" options={batters} value={draft.nonStrikerPlayerId} onChange={id => change({...draft, nonStrikerPlayerId: id})}/>
      <CricketSelect label="Bowler" options={fielders} value={draft.bowlerPlayerId} onChange={id => change({...draft, bowlerPlayerId: id})}/>
    </>}
    {["Other", "Wicket", "Correct delivery"].includes(mode) &&
      <CricketSelect label="Delivery type" value={extra} options={[{id:"wide", fullName:"Wide"},{id:"noBall", fullName:"No ball"}]} emptyLabel="Legal delivery"
        onChange={value => change({...draft, wides: value === "wide" ? rules.wideBallRuns : 0, noBalls: value === "noBall" ? 1 : 0,
          batterRuns: value === "wide" ? 0 : draft.batterRuns, byes: value === "wide" ? 0 : draft.byes,
          legByes: value === "wide" ? 0 : draft.legByes, boundary: value === "wide" ? "" : draft.boundary, completedRuns: null})}/>}
    {draft.wides > 0 && number("Additional wide runs", draft.wides - rules.wideBallRuns,
      value => change({...draft, wides: value + rules.wideBallRuns, completedRuns: null}))}
    {!draft.wides && (shown("No Ball") || extra === "noBall") &&
      <CricketSelect label="Runs credited as" value={source} options={[{id:"batterRuns",fullName:"Off the bat"},{id:"byes",fullName:"Byes"},{id:"legByes",fullName:"Leg byes"}]} onChange={setSource}/>}
    {!draft.wides && mode !== "Bye" && mode !== "Leg Bye" && source === "batterRuns" && shown("No Ball") &&
      number("Runs off the bat", draft.batterRuns, value => change({...draft, batterRuns:value, boundary:"", completedRuns:null}))}
    {(mode === "Bye" || source === "byes") && !draft.wides &&
      number("Byes", draft.byes, value => change({...draft, byes:value, completedRuns:null}))}
    {(mode === "Leg Bye" || source === "legByes") && !draft.wides &&
      number("Leg byes", draft.legByes, value => change({...draft, legByes:value, completedRuns:null}))}
    {draft.batterRuns >= 4 && <CricketSelect label="Batting boundary" emptyLabel="No boundary" value={draft.boundary}
      options={[{id:"FOUR",fullName:"Four"}, ...(draft.batterRuns >= 6 ? [{id:"SIX",fullName:"Six"}] : [])]}
      onChange={value => change({...draft, boundary: value as DeliveryDraft["boundary"], completedRuns:null})}/>}
    {["Other", "Wicket", "Correct delivery"].includes(mode) && <>
      {number("Penalty runs", draft.penaltyRuns, value => change({...draft, penaltyRuns:value}))}
      {number("Completed runs (change of ends)", draft.completedRuns ?? (
        draft.wides ? draft.wides - rules.wideBallRuns : draft.batterRuns + draft.byes + draft.legByes -
          (draft.boundary === "FOUR" ? 4 : draft.boundary === "SIX" ? 6 : 0)),
        value => change({...draft, completedRuns:value}))}
    </>}
    {mode !== "Wicket" && ["Other", "Correct delivery"].includes(mode) && <label className="col-span-2 flex items-center gap-2 text-sm">
      <input type="checkbox" checked={draft.wicket} onChange={e => change({...draft, wicket:e.target.checked})}/> Dismissal on this delivery
    </label>}
    {draft.wicket && <>
      <CricketSelect label="Dismissal type" value={draft.dismissalType}
        options={dismissalList.map(id => ({id, fullName: id === "LBW" ? "LBW" : words(id)}))}
        onChange={id => change({...draft, dismissalType:id, wicketPlayerId:draft.strikerPlayerId})}/>
      <CricketSelect label="Dismissed batter" value={draft.wicketPlayerId}
        options={batters.filter(p => p.id === draft.strikerPlayerId ||
          (["RUN_OUT","OBSTRUCTING_THE_FIELD"].includes(draft.dismissalType) && p.id === draft.nonStrikerPlayerId))}
        onChange={id => change({...draft, wicketPlayerId:id})}/>
      {["RUN_OUT","CAUGHT","STUMPED"].includes(draft.dismissalType) && <CricketSelect label="Fielder" value={draft.fielderPlayerId}
        options={fielders} onChange={id => change({...draft, fielderPlayerId:id})}/>}
      {!inningsEnds && <CricketSelect label="Incoming batter" value={draft.incomingPlayerId}
        options={incoming.filter(p => ![draft.strikerPlayerId, draft.nonStrikerPlayerId].includes(p.id))}
        onChange={id => change({...draft, incomingPlayerId:id})}/>}
      {["RUN_OUT","OBSTRUCTING_THE_FIELD"].includes(draft.dismissalType) &&
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.crossedOnDismissal}
          onChange={e => change({...draft, crossedOnDismissal:e.target.checked})}/> Batters crossed on the incomplete run</label>}
    </>}
    <p className="col-span-2 text-sm text-slate-700 dark:text-blue-100" aria-live="polite">
      <strong>{totalRuns(draft, rules)}</strong> team runs · {draft.wides || draft.noBalls ? "No legal ball" : "Legal ball"}
    </p>
  </div>;
}
