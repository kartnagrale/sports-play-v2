"use client";

import { TeamLogo } from "@/components/TeamLogo";
import Link from "next/link";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {RotateCcw} from "lucide-react";
import {api, type CricketDeliveryDto, type CricketInningsDto, type CricketMatchStateDto,
  type CricketSportConfiguration, type MatchDto, type PlayerDto} from "@/lib/api";
import {createMatchSocket} from "@/lib/ws";
import {CricketBanner, CricketCurrent, CricketScorecards, scoringPanel} from "./CricketScorecard";
import {CricketSelect, CricketSetup} from "./CricketSetup";
import {ballPayload, CricketDeliveryForm, emptyBall, forCorrection, type DeliveryDraft} from "./CricketDeliveryForm";

const BUTTON = "min-h-12 rounded-lg border px-2 py-2 font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 text-[#fff] focus-visible:outline-blue-700 dark:focus-visible:outline-blue-200 disabled:opacity-50 enabled:active:translate-y-px";
const BLUE = BUTTON + " border-[#3987de] bg-gradient-to-b from-[#116cce] to-[#104588] enabled:hover:brightness-95";
const PURPLE = BUTTON + " border-[#8167d8] bg-gradient-to-b from-[#6039b7] to-[#382879] enabled:hover:brightness-95";
const RED = BUTTON + " border-[#df5270] bg-[#aa1f42] enabled:hover:bg-[#921737]";
const awardLabels = {BEST_BATTER: "Best Batter", BEST_BOWLER: "Best Bowler", PLAYER_OF_THE_MATCH: "Player of the Match"};
type Edit = {innings: CricketInningsDto; ball: CricketDeliveryDto; draft: DeliveryDraft; later: Record<number, DeliveryDraft>; discard?: number; trimChase?: boolean; restartLater?: boolean};
type Pending = {inningsId: string; expectedInningsVersion: number; ball: ReturnType<typeof ballPayload>; idempotencyKey: string};

function errorMessage(error: unknown, fallback: string) {
  const response = (error as {response?: {data?: {message?: string; detail?: string}}})?.response;
  return response?.data?.message || response?.data?.detail || fallback;
}

export function CricketMatchPanel({championshipId, match, players, canManage, compact = false}: {
  championshipId: string; match: MatchDto; players: PlayerDto[]; canManage: boolean; compact?: boolean;
}) {
  const base = `/championships/${championshipId}/cricket/matches/${match.id}`;
  const [state, setState] = useState<CricketMatchStateDto | null>(null);
  const [config, setConfig] = useState<CricketSportConfiguration | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [statusNotice, setStatusNotice] = useState("");
  const [retry, setRetry] = useState<Pending>();
  const [detail, setDetail] = useState<{mode: string; draft: DeliveryDraft}>();
  const [edit, setEdit] = useState<Edit>();
  const [reason, setReason] = useState("");
  const [awardDraft, setAwardDraft] = useState<{revision?: number; choices: Record<string, string>}>({choices: {}});
  const [bowler, setBowler] = useState("");
  const [striker, setStriker] = useState("");
  const [nonStriker, setNonStriker] = useState("");
  const pending = useRef(false);
  const reloadSequence = useRef(0);
  const editRef = useRef<HTMLElement | null>(null);

  const load = useCallback(async () => {
    const request = ++reloadSequence.current;
    try {
      const response = await api.get<CricketMatchStateDto>(base);
      if (request === reloadSequence.current) {
        setState(response.data);
        setLoadError("");
      }
    } catch (failure) {
      if (request === reloadSequence.current) setLoadError(errorMessage(failure, "Unable to load the saved cricket score."));
    }
  }, [base]);
  useEffect(() => {
    const initialLoad = window.setTimeout(() => void load(), 0);
    const client = createMatchSocket(event => {
      if (event.data?.matchId === match.id) void load();
    }, connected => { if (connected) void load(); }, championshipId);
    window.addEventListener("online", load);
    return () => {
      window.clearTimeout(initialLoad);
      window.removeEventListener("online", load);
      void client.deactivate();
    };
  }, [championshipId, load, match.id]);
  useEffect(() => {
    if (!canManage) return;
    let open = true;
    api.get<CricketSportConfiguration>(`/championships/${championshipId}/sport-configuration/cricket`).then(response => {
      if (open) setConfig(response.data);
    }).catch(failure => { if (open) setError(errorMessage(failure, "Unable to load the cricket playing conditions.")); });
    return () => {open = false;};
  }, [canManage, championshipId]);
  const resultRevision = state?.resultRevision;
  const awardChoices = awardDraft.revision === resultRevision ? awardDraft.choices : {};

  const editedBallId = edit?.ball.id;
  useEffect(() => {
    if (editedBallId) editRef.current?.scrollIntoView({block: "nearest"});
  }, [editedBallId]);

  const name = useMemo(() => {
    const names = Object.fromEntries(players.map(player => [player.id, player.fullName]));
    return (id?: string | null) => id ? names[id] || "Player" : "—";
  }, [players]);
  const active = state?.innings.find(i => i.status === "LIVE");
  const current = active || state?.innings.at(-1);
  const latest = state?.innings.at(-1);
  const latestScored = state?.innings.filter(i => i.deliveries.length > 0).at(-1);
  const lockedPlayers = (teamId?: string) => (state?.playingSides[teamId || ""] || []).map(id => ({id, fullName: name(id)}));
  const other = (teamId: string) => teamId === match.teamA.id ? match.teamB.id : match.teamA.id;
  const batting = lockedPlayers(active?.battingTeamId);
  const fielding = active ? lockedPlayers(other(active.battingTeamId)) : [];
  const availableBatters = batting.filter(option => active?.availableBatterIds.includes(option.id));
  const lineup = {
    strikerPlayerId: active?.nextStrikerPlayerId || striker,
    nonStrikerPlayerId: active?.nextNonStrikerPlayerId || nonStriker,
    bowlerPlayerId: active?.nextBowlerPlayerId || bowler,
  };
  const lastActiveBall = active?.deliveries.at(-1);
  const awaitingBatter = Boolean(lastActiveBall?.wicket && !lastActiveBall.incomingPlayerId &&
    (!active?.nextStrikerPlayerId || !active.nextNonStrikerPlayerId));
  const ready = !awaitingBatter && active && config && lineup.strikerPlayerId && lineup.nonStrikerPlayerId &&
    lineup.strikerPlayerId !== lineup.nonStrikerPlayerId && active.eligibleBowlerIds.includes(lineup.bowlerPlayerId);
  const statusCode = (failure: unknown) => (failure as {response?: {status?: number}})?.response?.status;

  const act = async (action: string, request: () => Promise<unknown>, failed?: (failure: unknown) => void) => {
    if (pending.current) return false;
    pending.current = true;
    setBusy(action);
    setError("");
    setStatusNotice("");
    try {
      await request();
      await load();
      return true;
    } catch (failure) {
      setError(errorMessage(failure, "The score could not be saved. Please try again."));
      failed?.(failure);
      return false;
    } finally {
      pending.current = false;
      setBusy("");
    }
  };

  const clearScoringInputs = () => {
    setDetail(undefined);
    setBowler("");
    setStriker("");
    setNonStriker("");
  };
  const saveBall = async (request: Pending) => {
    const {inningsId, ...payload} = request;
    const saved = await act("ball", () => api.post(`${base}/innings/${inningsId}/deliveries`, payload), failure => {
      const status = statusCode(failure);
      if (!status || status >= 500) setRetry(request);
      else setRetry(undefined);
      if (status === 409) void load();
    });
    if (saved) {
      setRetry(undefined);
      clearScoringInputs();
      setStatusNotice("Delivery saved");
    }
  };
  const submitBall = (draft: DeliveryDraft) => {
    if (!active || !ready || pending.current || retry) return;
    void saveBall({inningsId: active.id, expectedInningsVersion: active.version,
      idempotencyKey: crypto.randomUUID(), ball: ballPayload(draft)});
  };
  const beginDetail = (mode: string) => {
    if (!config) return;
    setDetail({mode, draft: {...emptyBall, ...lineup, wides: mode === "Wide" ? config.wideBallRuns : 0,
      noBalls: mode === "No Ball" ? 1 : 0, byes: mode === "Bye" ? 1 : 0, legByes: mode === "Leg Bye" ? 1 : 0,
      wicket: mode === "Wicket", dismissalType: mode === "Wicket" && !active?.freeHit ? "BOWLED" : "",
      wicketPlayerId: mode === "Wicket" ? lineup.strikerPlayerId : ""}});
  };
  const undo = async () => {
    const last = latestScored?.deliveries.at(-1);
    if (!latestScored || !last || !window.confirm(`Undo delivery #${last.sequence}?`)) return;
    const saved = await act("undo", () => api.delete(`${base}/innings/${latestScored.id}/deliveries/${last.id}`, {
      data: {expectedInningsVersion: latestScored.version, reason: "Undo last ball"},
    }));
    if (saved) clearScoringInputs();
  };
  const resetLastOver = async () => {
    if (!latestScored || !window.confirm("Reset the last over? All deliveries in that over, including extras, will be reversed.")) return;
    const saved = await act("reset over", () => api.post(`${base}/innings/${latestScored.id}/reset-last-over`, {
      expectedInningsVersion: latestScored.version, reason: "Reset last over",
    }));
    if (saved) clearScoringInputs();
  };
  const confirmBatter = async () => {
    if (!active) return;
    const playerId = active.nextStrikerPlayerId ? nonStriker : striker;
    if (!playerId) return;
    if (await act("incoming batter", () => api.put(`${base}/innings/${active.id}/incoming-batter`, {
      expectedInningsVersion: active.version, playerId,
    }))) {
      setStriker("");
      setNonStriker("");
    }
  };
  const overrideTarget = () => {
    const targetRuns = Number(window.prompt("New target (runs)", String(active?.target ?? "")));
    if (!Number.isInteger(targetRuns) || targetRuns < 1) return;
    const reason = window.prompt("Reason for overriding the target")?.trim();
    if (reason) void act("target", () => api.put(`${base}/target`, {targetRuns, reason}));
  };
  const endMatch = (outcome: string, winnerTeamId?: string) => {
    const reason = window.prompt("Reason for ending the match")?.trim();
    if (reason && window.confirm("End play and save this result for review?")) void act("end", () =>
      api.post(`${base}/administrative-result`, {outcome, winnerTeamId, reason}));
  };
  const openingEdit = (innings: CricketInningsDto, ball: CricketDeliveryDto) => {
    if (busy || retry) return;
    setError("");
    setReason("");
    setEdit({innings, ball, draft: forCorrection(ball), later: {}});
  };
  const submitEdit = async () => {
    if (!edit || !reason.trim()) return;
    const saved = await act("correct", () =>
      api.put(`${base}/innings/${edit.innings.id}/deliveries/${edit.ball.id}`, {
        expectedInningsVersion: edit.innings.version, reason: reason.trim(), ball: ballPayload(edit.draft),
        laterDeliveries: Object.fromEntries(Object.entries(edit.later)
          .filter(([sequence]) => !edit.discard || Number(sequence) < edit.discard)
          .map(([sequence, draft]) => [sequence, ballPayload(draft)])),
        discardFromSequence: edit.discard,
        trimChaseAfterFinish: edit.trimChase || false,
        restartLaterInnings: edit.restartLater || false,
      }));
    if (saved) {
      setEdit(undefined);
      setStatusNotice("Correction saved");
    }
  };
  const confirmResult = () => {
    if (!state || !window.confirm("Confirm this result and its awards for the tournament standings?")) return;
    void act("confirm", () => api.post(`${base}/confirmation`, {expectedResultRevision:state.resultRevision, awards: awardChoices}));
  };
  const disabled = !ready || Boolean(busy || retry);
  const reversalControls = <div className="flex flex-wrap gap-2">
    <button type="button" className="btn btn-ghost min-h-11" disabled={Boolean(busy || retry) || !latestScored} onClick={undo}>
      <RotateCcw size={15}/> Undo Last Ball
    </button>
    <button type="button" className="btn btn-ghost min-h-11" disabled={Boolean(busy || retry) || !latestScored} onClick={resetLastOver}>
      Reset Last Over
    </button>
  </div>;
  const issueNumber = Number(/^Delivery #(\d+):/u.exec(error)?.[1]);
  const conflictBall = edit && issueNumber > edit.ball.sequence ? edit.innings.deliveries.find(ball => ball.sequence === issueNumber) : undefined;


  return <div className="min-w-0 space-y-4 text-[color:var(--text-main)]">
    <CricketBanner match={match} state={state} current={current} animate={!canManage} name={name}/>
    {canManage && !active && latestScored && reversalControls}
    {!state && !error && !loadError && <p className="p-2 text-sm text-slate-700 dark:text-blue-100" role="status">Loading scorecard…</p>}
    {(error || loadError) && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-rose-500/70 bg-rose-50 text-rose-900 dark:bg-rose-950 dark:text-rose-100 p-3 text-sm" role="alert">
      {error || loadError}
      {retry ? <button className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => void saveBall(retry)}>Retry same delivery</button>
        : <button className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => {setError(""); void load();}}>Reload score</button>}
    </div>}
    <span className="sr-only" role="status">{busy ? "Saving cricket update" : statusNotice}</span>
    {canManage && state && config && !active && state.status !== "COMPLETED" && !state.resultPending &&
      <CricketSetup key={latest?.id || "first"} state={state} match={match} config={config} players={players} busy={Boolean(busy)}
        saveXi={(teamId,playerIds,captainId,wicketkeeperIds) => act("xi", () => api.put(`${base}/playing-xi/${teamId}`, {playerIds,captainId,wicketkeeperIds}))}
        saveToss={(winnerTeamId,decision) => act("toss", () => api.post(`${base}/toss`, {winnerTeamId,decision}))}
        start={(battingTeamId,openers) => act("innings", () => api.post(`${base}/innings`, {battingTeamId,...openers}))}/>}
    <div className={`grid min-w-0 gap-3 ${canManage && active ? "lg:grid-cols-[minmax(0,1.8fr)_minmax(15rem,1fr)]" : ""}`}>
      {canManage && active && config && <section aria-label="Scoring controls" className={`${scoringPanel} space-y-3 p-3 sm:p-4`}>
        {(!active.nextStrikerPlayerId || !active.nextNonStrikerPlayerId || !active.nextBowlerPlayerId) &&
          <div className="grid gap-2 rounded-lg border border-blue-500/40 bg-blue-50 dark:bg-[#10234a] p-3 sm:grid-cols-2">
            {!active.nextStrikerPlayerId && <CricketSelect label={awaitingBatter ? "Incoming batter on strike" : "Select striker"} value={striker} options={availableBatters.filter(p => p.id !== lineup.nonStrikerPlayerId)} onChange={setStriker}/>}
            {!active.nextNonStrikerPlayerId && <CricketSelect label={awaitingBatter ? "Incoming batter at non-striker’s end" : "Select non-striker"} value={nonStriker} options={availableBatters.filter(p => p.id !== lineup.strikerPlayerId)} onChange={setNonStriker}/>}
            {awaitingBatter && <button type="button" className="btn btn-primary self-end"
              disabled={Boolean(busy || retry) || !(active.nextStrikerPlayerId ? nonStriker : striker)}
              onClick={() => void confirmBatter()}>Confirm incoming batter</button>}
            {!active.nextBowlerPlayerId && <CricketSelect label={active.legalBalls ? "Select next bowler" : "Select opening bowler"}
              value={bowler} options={fielding.filter(p => active.eligibleBowlerIds.includes(p.id))} onChange={setBowler}/>}
          </div>}
        {active.freeHit && <p className="text-sm font-bold text-amber-800 dark:text-amber-200">Free hit</p>}
        <div className="rounded-lg border border-blue-500/30 bg-blue-50 dark:bg-[#102746] p-3">
          <h3 className="mb-2 font-bold">Normal runs</h3>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {[0,1,2,3,4,6].map(runs => <button type="button" key={runs} className={`${BLUE} text-2xl`}
              aria-label={runs === 0 ? "0 runs, dot ball" : runs >= 4 ? `${runs} runs, boundary` : `${runs} runs`}
              disabled={disabled} onClick={event => {
                if (event.detail > 1) return;
                submitBall({...emptyBall,...lineup,batterRuns:runs,boundary:runs === 4 ? "FOUR" : runs === 6 ? "SIX" : "",
                  completedRuns:runs >= 4 ? 0 : runs});
              }}>{runs}</button>)}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
          <div className="rounded-lg border border-violet-500/35 bg-violet-50 dark:bg-[#211d42] p-3">
            <h3 className="mb-2 font-bold">Extras</h3>
            <div className="grid grid-cols-2 gap-2 2xl:grid-cols-4">
              {["Wide","No Ball","Bye","Leg Bye"].map(action => <button key={action} type="button" className={`${PURPLE} text-sm`}
                disabled={disabled} onClick={() => beginDetail(action)}>{action}
                {action === "Wide" ? ` (${config.wideBallRuns})` : action === "No Ball" ? ` (${config.noBallRuns})` : ""}</button>)}
            </div>
          </div>
          <button type="button" className={RED} disabled={disabled} onClick={() => beginDetail("Wicket")}>Wicket</button>
        </div>
        {detail && <section className="space-y-3 rounded-lg border border-blue-500/40 bg-blue-50 dark:bg-[#10234a] p-3">
          <h3 className="font-bold">{detail.mode}</h3>
          <CricketDeliveryForm mode={detail.mode} draft={detail.draft} change={draft => setDetail({...detail,draft})}
            rules={config} batters={batting} fielders={fielding} freeHit={active.freeHit}/>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={disabled} onClick={() => submitBall({...detail.draft,...lineup})}>Save delivery</button>
            <button className="btn btn-ghost" disabled={Boolean(busy || retry)} onClick={() => setDetail(undefined)}>Cancel</button>
          </div>
        </section>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost min-h-11" disabled={disabled} onClick={() => beginDetail("Other")}>Other</button>
          {reversalControls}
        </div>
      </section>}
      {current && <CricketCurrent innings={current} name={name}/>}
    </div>
    {canManage && config && state && state.status !== "COMPLETED" && !state.resultPending && <div className="flex flex-wrap gap-2">
      {active?.target && config.administrativeTargetOverrideAllowed && <button className="btn btn-ghost" disabled={Boolean(busy || retry)} onClick={overrideTarget}>Override target</button>}
      {config.administrativeResultOverrideAllowed && config.abandonmentPolicy === "ADMINISTRATIVE_NO_RESULT" &&
        <button className="btn btn-ghost" disabled={Boolean(busy || retry)} onClick={() => endMatch("NO_RESULT")}>End match as no result</button>}
      {config.administrativeResultOverrideAllowed && state.resultText?.includes("administrative decision required") &&
        <>{[match.teamA,match.teamB].map(team => <button key={team.id} className="btn btn-ghost" disabled={Boolean(busy || retry)}
          onClick={() => endMatch("TEAM_WIN",team.id)}><TeamLogo team={team}/> Award win to {team.shortCode}</button>)}
        {match.stageType === "LEAGUE" && <button className="btn btn-ghost" onClick={() => endMatch("TIE")}>Record tie</button>}</>}
    </div>}
    {state && (state.status === "COMPLETED" || canManage && state.resultPending) && (state.awards.length > 0 || state.resultPending) &&
      <section aria-label="Match awards" className={`${scoringPanel} space-y-3 p-4`}>
        {state.awards.length > 0 && <><h3 className="font-bold">{state.resultPending ? "Suggested awards" : "Match awards"}</h3>
          {state.resultPending && <p className="text-xs text-slate-700 dark:text-blue-100">Batting ranks by runs then fewer balls. Bowling ranks by wickets then fewer runs conceded. Player of the Match uses runs plus 20 per wicket. Player IDs break remaining ties.</p>}
          <div className="grid gap-3 md:grid-cols-3">{state.awards.map(award => <div key={award.category} className="space-y-1">
            <p className="text-sm font-semibold">{awardLabels[award.category]}</p>
            <p className="text-sm">{name(award.playerId)} · {award.runs} ({award.balls}), {award.wickets}/{award.runsConceded} bowling · {award.legalBalls} balls</p>
            {state.resultPending && <CricketSelect label={`Override ${awardLabels[award.category]}`} emptyLabel="Use suggestion" value={awardChoices[award.category] || ""}
              options={[...lockedPlayers(match.teamA.id), ...lockedPlayers(match.teamB.id)]}
              onChange={id => setAwardDraft(previous => {
                const choices = previous.revision === resultRevision ? {...previous.choices} : {};
                if (id) choices[award.category] = id;
                else delete choices[award.category];
                return {revision: resultRevision, choices};
              })}/>}
          </div>)}</div>
        </>}
        {canManage && state.resultPending && <button className="btn btn-primary" disabled={Boolean(busy || retry)} onClick={confirmResult}>Confirm result</button>}
      </section>}
    {edit && config && <section ref={editRef} className={`${scoringPanel} space-y-4 p-4`}>
      <h3 className="font-bold">Correct delivery #{edit.ball.sequence} · Innings {edit.innings.inningsNumber}</h3>
      <CricketDeliveryForm mode="Correct delivery" draft={edit.draft} change={draft => setEdit({...edit,draft})} rules={config}
        batters={lockedPlayers(edit.innings.battingTeamId)} fielders={lockedPlayers(other(edit.innings.battingTeamId))}
        incoming={lockedPlayers(edit.innings.battingTeamId)} freeHit={false} editPlayers/>
      {error && <p role="alert" className="rounded bg-rose-50 text-rose-900 dark:bg-rose-950 dark:text-rose-100 p-2 text-sm">{error}</p>}
      {error.startsWith("The updated target ends innings") && !edit.trimChase && <button className="btn btn-ghost" onClick={() => {
        if (window.confirm("Remove deliveries made after the revised chase was won?")) setEdit({...edit,trimChase:true});
      }}>Remove deliveries after revised target was reached</button>}
      {error.startsWith("Replay later innings") && !edit.restartLater && <button className="btn btn-ghost" onClick={() => {
        if (window.confirm("Reopen play from this innings and remove subsequent innings from the current scorecard?")) setEdit({...edit,restartLater:true});
      }}>Replay later innings</button>}
      {edit.restartLater && <p className="text-sm text-amber-800 dark:text-amber-200">Later innings will be removed from the scorecard and can be scored again.</p>}
      {edit.trimChase && <p className="text-sm text-amber-800 dark:text-amber-200">Deliveries after the corrected chase ends will be removed from the score.</p>}
      {conflictBall && edit.discard === undefined && <div className="space-y-3 rounded-lg border border-purple-400/40 p-3">
        <p className="text-sm">Update player or delivery selections for #{conflictBall.sequence}, or replay the suffix from this ball.</p>
        <button className="btn btn-ghost" onClick={() => setEdit({...edit,later:{...edit.later,[conflictBall.sequence]:forCorrection(conflictBall)}})}>Edit delivery #{conflictBall.sequence}</button>
        <button className="btn btn-ghost" onClick={() => {
          if (window.confirm(`Remove delivery #${conflictBall.sequence} and the rest of this innings from the score? You can score them again from that point.`))
            setEdit({...edit,discard:conflictBall.sequence});
        }}>Replay from #{conflictBall.sequence}</button>
      </div>}
      {Object.entries(edit.later).filter(([sequence]) => !edit.discard || Number(sequence) < edit.discard).map(([sequence,draft]) =>
        <div key={sequence} className="space-y-2 border-t border-slate-300 dark:border-slate-600 pt-3">
          <h4 className="font-semibold">Resolve delivery #{sequence}</h4>
          <CricketDeliveryForm mode="Correct delivery" draft={draft} change={next => setEdit({...edit,later:{...edit.later,[sequence]:next}})} rules={config}
            batters={lockedPlayers(edit.innings.battingTeamId)} fielders={lockedPlayers(other(edit.innings.battingTeamId))}
            incoming={lockedPlayers(edit.innings.battingTeamId)} freeHit={false} editPlayers/>
        </div>)}
      {edit.discard && <p className="text-sm text-amber-800 dark:text-amber-200">Delivery #{edit.discard} and later will be removed from this innings.</p>}
      <label className="block text-sm">Correction reason<input className="input mt-1 w-full" maxLength={500} value={reason} onChange={e => setReason(e.target.value)}/></label>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={Boolean(busy || retry) || !reason.trim()} onClick={() => void submitEdit()}>Save correction</button>
        <button className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => setEdit(undefined)}>Cancel</button>
      </div>
    </section>}
    {state && Boolean(state.innings.length) && (compact
      ? <Link className="btn btn-ghost" href={`/matches?match=${match.id}`}>Full scorecard and ball-by-ball history</Link>
      : <CricketScorecards innings={state.innings} name={name} teams={[match.teamA, match.teamB]}
        correct={canManage ? openingEdit : undefined}/>)}
  </div>;
}
