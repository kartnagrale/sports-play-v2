"use client";
import { TeamName } from "@/components/TeamLogo";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, AuctionStateDto, PlayerDto } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useChampionship } from "@/lib/championship";
import { useLiveAuction } from "@/lib/use-live-auction";
import { formatCr } from "@/lib/format";
import { humanize, PortalLoading } from "@/components/portal/Portal";
import { Button, Card, EmptyState, ErrorState, IconButton, PageHeader, Select, StatusBadge } from "@/components/ui";
import { UpdatedValue } from "@/components/ui/Motion";
import { PlayerAvatar, PlayerIdentity } from "@/components/players/PlayerAvatar";
import { BiddingLeaderboard } from "@/components/auction/BiddingLeaderboard";
import { SaleCelebration } from "@/components/auction/SaleCelebration";
import StarPlayerControls from "@/components/auction/StarPlayerControls";
import SoldCelebration from "@/components/auction/SoldCelebration";
import {useTheme} from "next-themes";
import {ViewerTools, useAuctionFullscreen, type ViewerTheme} from "./ViewerTools";
import SpectatorDashboard from "./SpectatorDashboard";
import BidPanel from "@/components/auction/BidPanel";
import BasePriceDialog from "@/components/auction/BasePriceDialog";
import CoinTossDialog from "@/components/auction/CoinTossDialog";
import AuctionUnavailable from "@/components/auction/AuctionUnavailable";
import { Pencil, Radio, RefreshCw, Timer } from "lucide-react";

function catDanceVideo(saleId: string) {
  // The winning bid has a random UUID, so every viewer gets the same clip for this sale.
  const clip = (parseInt(saleId.slice(0, 8), 16) % 6) + 1;
  return `/media/auction/score_0${clip}.mp4`;
}

export default function AuctionArena({ broadcast = false }: { broadcast?: boolean }) {
  const active=useChampionship(s=>s.active); const user=useAuth(s=>s.user);
  const access=user?.championships.find(c=>c.championshipId===active?.id);
  // Super Admin observes tenant auctions; only the assigned championship admin manages them.
  const admin=!broadcast && user?.role!=="SUPER_ADMIN" && access?.role==="CHAMPIONSHIP_ADMIN";
  const captain=!broadcast && access?.role==="TEAM_CAPTAIN" && !!access.teamId;
  const live=useLiveAuction(active?.id,active?.defaultAuctionId);
  const {state,connection}=live;
  const [busy,setBusy]=useState(""); const [error,setError]=useState(""); const [edit,setEdit]=useState<PlayerDto|null>(null); const [toss,setToss]=useState(false); const [pick,setPick]=useState("");
  const [announcement,setAnnouncement]=useState("");
  const {resolvedTheme, setTheme} = useTheme();
  const viewerTheme: ViewerTheme = resolvedTheme === "light" ? "light" : "dark";
  useEffect(()=>{ const timer=window.setTimeout(()=>setAnnouncement((state?.maximumBidTeamIds?.length ?? 0) > 1 ? "Multiple teams tied at the maximum bid" : state?.highestBid ? `${state.highestBid.teamName} leads at ${formatCr(Number(state.highestBid.amount))}` : ""),800);return ()=>window.clearTimeout(timer); },[state?.highestBid,state?.maximumBidTeamIds]);
  const [now, setNow] = useState(() => Date.now());
  const deadline = state?.status === "RUNNING" ? state.bidDeadline : null;
  useEffect(() => {
    if (!deadline || admin || captain) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [deadline, admin, captain]);
  const secondsLeft = deadline ? Math.max(0, Math.ceil((Date.parse(deadline) - now) / 1000)) : null;
  const viewer = !admin && !captain;
  const fullscreen = useAuctionFullscreen(viewer && Boolean(state && active?.defaultAuctionId));
  const pending = state?.pendingResult;
  const controls = pending && state ? (
    <div className="relative z-10 mt-4 w-full space-y-2 text-center">
      {admin ? <>
        <Button className="w-full" disabled={!!busy || connection !== "live"}
          onClick={() => action("continue?revision=" + state.revision)} data-testid="admin-continue-result">
          {busy ? "Continuing…" : state.remainingPlayers ? "Continue to next player" : "Finish auction"}
        </Button>
        {connection === "live" && <button type="button" className="px-4 py-2 font-semibold underline"
          disabled={!!busy} onClick={() => action("continue?revision=" + state.revision)}>Close</button>}
        {error && <p role="alert">{error}</p>}
      </> : <p role="status">Waiting for the auction admin to continue</p>}
      {connection !== "live" && <Button onClick={live.refresh}>Reconnect</Button>}
    </div>
  ) : undefined;
  const sale = pending ? pending.status === "SOLD" ? {
    saleId: pending.id, playerId: pending.id, teamId: pending.teamId, player: pending.fullName,
    teamName: pending.teamName, amount: pending.soldPrice, photoUrl: pending.photoUrl,
    revision: state.revision, specialCelebration: !!state.pendingClip, clipNumber: state.pendingClip,
  } : null : live.sale;
  const unsold = pending ? pending.status === "UNSOLD" ? { player: pending.fullName, revision: state.revision } : null : live.unsold;
  const showCatDance = sale?.specialCelebration;
  const celebration = unsold ? <SaleCelebration key={unsold.revision} controls={controls} unsold={unsold.player} onDismiss={live.dismissSale}/> : sale && (showCatDance
    ? <SoldCelebration controls={controls} key={sale.saleId} videoSrc={sale.clipNumber ? `/media/auction/score_0${sale.clipNumber}.mp4` : catDanceVideo(sale.saleId)} theme={viewerTheme}
        sale={{ playerName: sale.player, teamName: sale.teamName, price: sale.amount, photoUrl: sale.photoUrl }}
        onClose={live.dismissSale}/>
    : <SaleCelebration controls={controls} key={sale.saleId} sale={sale} onDismiss={live.dismissSale}/>);
  if(active && !active.defaultAuctionId)return <AuctionUnavailable/>;
  if(!state)return live.error ? <ErrorState title="Unable to load auction" description={live.error} onRetry={live.refresh}/> : <PortalLoading/>;
  const tools = viewer && <ViewerTools theme={viewerTheme} change={setTheme} fullscreen={fullscreen}/>;
  if (viewer) return <section className="viewer-stage">
      {connection === "interrupted" && <div className="auction-notice" role="status">
        <Radio size={18}/><span>Connection interrupted</span>
        <Button variant="ghost" onClick={live.refresh}>Refresh</Button>
      </div>}
      {live.error && <div className="form-error" role="alert">{live.error}</div>}
      {live.outcome && <div className="auction-notice" role="status" data-testid="auction-announcement">{live.outcome}</div>}
      <SpectatorDashboard state={state} title={active.name} sport={active.sportType} championshipStatus={active.status} tools={tools} epoch={live.epoch}
          seconds={secondsLeft} connected={connection==="live"}/>
      {celebration}
    </section>;
  const current=state.currentPlayer; const highest=state.highestBid; const enabled=connection==="live" && !busy && !(state.bidDeadline && !current);
  const minNext = Number(state.nextBid ?? state.minimumBid ?? 0);
  const eligibleTeams = state.teams.filter(team => state.eligibleBidTeamIds?.includes(team.id));
  const tied = state.teams.filter(team => (state.maximumBidTeamIds ?? []).includes(team.id));
  const pendingDraw = tied.length > 1;
  const maximumRound = state.atMaximumBid && (pendingDraw || eligibleTeams.length > 0);
  const canBid = (teamId: string) => eligibleTeams.some(team => team.id === teamId)
    && (admin || (captain && access.teamId === teamId));
  const biddingTeams = eligibleTeams.filter(team => canBid(team.id));
  const base=`/championships/${active.id}/auctions/${active.defaultAuctionId}`;
  async function action(path:string,body?:unknown) {
    if(!enabled)return; setBusy(path);setError("");
    try { const {data}=await api.post<AuctionStateDto>(`${base}/admin/${path}`,body); live.commit(data); }
    catch(failure:any){setError(failure?.response?.data?.message || "Action was not accepted. Refresh and try again.");}
    finally{setBusy("");}
  }
  async function saveStarPlayers(playerIds: string[], revision: number) {
    if (!enabled) return;
    setBusy("star-players"); setError("");
    try {
      const { data } = await api.put<AuctionStateDto>(base + "/admin/star-players", { playerIds, revision });
      live.commit(data);
    } catch (failure: any) {
      setError(failure?.response?.data?.message || "Could not save star players. Refresh and try again.");
    } finally {
      setBusy("");
    }
  }
  async function bid(teamId:string,amount?:number) {
    if(!enabled)return;setBusy("bid");setError("");
    try{const {data}=await api.post<AuctionStateDto>(base+(amount==null?"/pass":"/bid"),{playerId:current.id,teamId,amount,revision:state.revision});live.commit(data);}
    catch(failure:any){setError(failure?.response?.data?.message || "Bid was not accepted. Check the latest minimum and try again.");}
    finally{setBusy("");}
  }
  const available=live.players.filter(p=>p.status==="AVAILABLE" || p.status==="UNSOLD");
  return <div className="portal-page auction-page"><div data-testid="auction-heading"><PageHeader title={broadcast ? "Live auction broadcast" : "Auction Arena"} eyebrow={`${active.name} · ${humanize(active.sportType)}`} description="The players. The teams. The next winning bid." actions={<div className="flex flex-wrap items-center gap-2">{!broadcast && active.roomCode && <Link className="btn btn-ghost" href={`/room/join?auction=${encodeURIComponent(active.roomCode)}`}>Spectator link · {active.roomCode}</Link>}<StatusBadge tone={connection==="live" ? "success" : "warning"} live={connection==="live"}>{connection==="live" ? "Live connection" : connection==="interrupted" ? "Connection interrupted" : "Reconciling live state"}</StatusBadge><StatusBadge tone={state.status==="RUNNING" ? "live" : state.status==="PAUSED" ? "warning" : "neutral"}>{humanize(state.status)}</StatusBadge></div>}/></div>
    {connection!=="live" && <div className="auction-notice" role="status"><Radio size={18}/><span>{connection==="interrupted" ? "Live updates interrupted. Bidding is disabled until the connection is reconciled." : "Connecting to live updates. Controls become available once the latest state is confirmed."}</span><Button variant="ghost" onClick={live.refresh}>Refresh</Button></div>}
    {(error || live.error) && <div className="form-error mb-5" role="alert">{error || live.error}<Button variant="ghost" className="ml-3" onClick={live.refresh}>Refresh state</Button></div>}
    {live.outcome && <div className="auction-notice mb-5" role="status" data-testid="auction-announcement">{live.outcome}</div>}
    <div className="auction-notice mb-5 text-sm">Maximum bid: {state.maximumBid==null?"No ceiling":formatCr(Number(state.maximumBid))} · Bid increment: {formatCr(Number(state.bidIncrement))} · Female players: {state.minFemale} minimum per squad, including captain.</div>
    <p className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>
    <div className="auction-grid"><div className="min-w-0 space-y-5"><section className={`player-spotlight ${state.status==="RUNNING" ? "is-live" : ""}`} data-testid="live-auction-card"><div className="spotlight-track" aria-hidden="true"/><div className="flex flex-wrap items-center justify-between gap-3"><StatusBadge tone={current ? "live" : "neutral"}>{current ? "Player spotlight" : "Auction broadcast"}</StatusBadge><span className="text-xs text-muted">{state.remainingPlayers} players waiting</span></div>
      {current ? <><div className="spotlight-identity"><PlayerAvatar name={current.fullName} imageUrl={current.photoUrl} size="xl" shape="square"/><div className="min-w-0"><p className="label-cap">{current.gender} · {current.skillLevel || "Player"}{state.starPlayerIds?.includes(current.id) ? " · Star player" : ""}</p><h2 className="spotlight-name" data-testid="current-player-name">{current.fullName}</h2><div className="mt-3 flex items-center gap-2 text-sm text-muted">Base price <strong className="text-foreground tabular-nums">{formatCr(Number(current.basePrice))}</strong>{admin && <IconButton label="Edit base price" onClick={()=>setEdit(current)} disabled={!enabled} data-testid="edit-base-price-btn"><Pencil size={14}/></IconButton>}</div></div></div>
      <div className="spotlight-bid"><div><p className="label-cap">{highest ? "Current highest bid" : "Bidding opens at"}</p><p className="spotlight-price" data-testid="current-bid-amount"><UpdatedValue revision={highest?.id || current.id}>{formatCr(highest ? Number(highest.amount) : Math.max(Number(current.basePrice),Number(state.minimumBid||0)))}</UpdatedValue></p><p className="mt-2 text-sm" data-testid="leading-team">{pendingDraw ? "Tied at maximum bid" : highest ? <TeamName team={{id:highest.teamId,name:highest.teamName}}/> : "No confirmed bids yet"}</p></div><AuctionClock key={state.bidDeadline || state.status} deadline={state.status==="RUNNING" ? state.bidDeadline : null} status={pendingDraw ? "TIMER STOPPED" : state.status}/></div></> : <EmptyState title={state.status==="COMPLETED" ? "Auction completed" : "Ready for the next player"} description={state.status==="COMPLETED" ? "Confirmed purchases are available in team rosters and auction history." : "Your championship administrator will bring a player onto the block."}/>}</section>
      {current && state.status==="RUNNING" && <div className="auction-notice mb-5" role="status">
        <div>
          {pendingDraw && <p>Timer stopped. Random draw required. Tied teams: {tied.map(team => team.name).join(", ")}.</p>}
          {eligibleTeams.length > 0 && <p>{state.atMaximumBid ? "Can match the maximum" : "Can bid"}: {eligibleTeams.map(team => team.name).join(", ")}.</p>}
          {!pendingDraw && eligibleTeams.length === 0 && <p>No eligible team can place the next bid.</p>}
          {!state.atMaximumBid && captain && highest?.teamId === access.teamId && <p>Your team holds the highest bid. You can bid again after another team outbids you.</p>}
        </div>
        {pendingDraw && eligibleTeams.length === 0 && admin && <Button onClick={()=>action("draw",{playerId:current.id})} disabled={!enabled}>Draw winner and sell</Button>}
      </div>}
      {current && state.status==="RUNNING" && biddingTeams.length > 0 && <BidPanel
        key={current.id}
        minNext={minNext}
        increment={Number(state.bidIncrement)}
        current={current}
        teams={biddingTeams}
        isAdmin={admin}
        eligibility={state.teamEligibility}
        maximumBid={state.maximumBid}
        userTeamId={access?.teamId}
        disabled={!enabled}
        onBid={bid}
        onPass={state.atMaximumBid ? teamId => bid(teamId) : undefined}
        matchOnly={state.atMaximumBid}
      />}
      {admin && <Card data-testid="admin-controls"><h2 className="section-title">Auction control desk</h2><p className="mt-2 text-xs text-muted">Changes are confirmed by the server before the arena updates.</p><div className="auction-controls">{state.status==="NOT_STARTED" && <Button onClick={()=>action("start")} disabled={!enabled} data-testid="admin-start">Start auction</Button>}{state.status==="RUNNING" && <Button variant="warn" onClick={()=>action("pause")} disabled={!enabled} data-testid="admin-pause">Pause</Button>}{state.status==="PAUSED" && <Button onClick={()=>action("resume")} disabled={!enabled} data-testid="admin-resume">Resume</Button>}<Button onClick={()=>action("sell")} disabled={!enabled || maximumRound || !highest || !current} loading={busy==="sell"} data-testid="admin-sell">Sell to highest bidder</Button><Button variant="ghost" onClick={()=>action("unsold")} disabled={!enabled || maximumRound || !current} data-testid="admin-unsold">Mark unsold</Button><Button variant="ghost" onClick={()=>action("undo")} disabled={!enabled || !highest} data-testid="admin-undo">Undo last bid</Button><Button variant="ghost" onClick={()=>action("next")} disabled={!enabled || maximumRound || state.status==="COMPLETED"} data-testid="admin-next">Next player</Button><Button variant="ghost" onClick={()=>setToss(true)} disabled={!enabled || maximumRound || state.teams.length<2} data-testid="admin-coin-toss">Coin toss</Button></div><div className="mt-5 border-t border-border pt-5"><label className="field-label" htmlFor="pick-auction-player">Select a player</label><div className="flex gap-2"><Select id="pick-auction-player" value={pick} onChange={e=>setPick(e.target.value)} disabled={!enabled}><option value="">Choose an available player…</option>{available.map(p=><option key={p.id} value={p.id}>{p.fullName} · {p.status}</option>)}</Select><Button variant="ghost" disabled={!enabled || maximumRound || !available.some(p=>p.id===pick)} onClick={()=>action("set-current",{playerId:pick})}>Bring to block</Button></div></div><details className="mt-5 border-t border-border pt-4"><summary className="cursor-pointer text-sm text-muted">Recovery controls</summary><div className="auction-controls"><Button variant="ghost" disabled={!enabled} onClick={()=>{if(window.confirm("Make unsold players available again?"))void action("reset-unsold");}} data-testid="admin-reset-unsold">Reset unsold</Button><Button variant="ghost" disabled={!enabled} onClick={()=>{if(window.confirm("Reset auction status to not started? Purchases are preserved."))void action("set-status",{status:"NOT_STARTED"});}}>Reset status</Button><Button variant="ghost" disabled={!enabled} onClick={()=>{if(window.confirm("Mark this auction completed?"))void action("set-status",{status:"COMPLETED"});}}>Force complete</Button></div></details></Card>}
      {admin && <StarPlayerControls
        key={base + (state.starPlayerIds ?? []).join(",")}
        state={state}
        available={live.players.filter(player => player.status === "ON_BLOCK" || player.status === "AVAILABLE" || player.status === "UNSOLD")}
        disabled={!enabled}
        saving={busy === "star-players"}
        onSave={saveStarPlayers}
      />}
    </div><aside className="min-w-0 space-y-5"><BiddingLeaderboard state={state} epoch={live.epoch}/><Card><div className="flex items-center justify-between gap-3"><h2 className="section-title">Team purse</h2><Link href="/teams" className="text-xs text-primary underline">View squads</Link></div><div className="mt-4 divide-y divide-border">{state.teams.map(team=><div className="py-4" key={team.id}><div className="flex items-center justify-between gap-3"><span className="text-sm font-medium"><TeamName team={team}/></span><span className="text-sm font-mono">{formatCr(Number(team.purseRemaining))}</span></div><div className="mt-2 flex justify-between text-xs text-muted"><span>{team.totalPlayers}/{state.maxSquadSize} players</span><span>{team.maleCount} M · {team.femaleCount} F</span></div><div className="mt-2 text-xs text-muted">Premium purchases: {state.teamEligibility?.find(e=>e.teamId===team.id)?.premiumPurchases??0}/{state.maximumPremiumPurchases??"Unlimited"} · Squad slots remaining: {state.teamEligibility?.find(e=>e.teamId===team.id)?.squadSlotsRemaining??Math.max(0,state.maxSquadSize-team.totalPlayers)}<br/>Female players: {team.femaleCount}/{state.minFemale} minimum
      {state.starPlayerLimit != null && <><br/>Star players: {state.teamEligibility?.find(e=>e.teamId===team.id)?.starPlayers ?? 0}/{state.starPlayerLimit}</>}
    </div>{state.teamEligibility?.find(e=>e.teamId===team.id)?.unavailableReason&&<p className="mt-2 text-xs text-warning">{state.teamEligibility.find(e=>e.teamId===team.id).unavailableReason}</p>}{current && state.status==="RUNNING" && canBid(team.id) && <Button variant="ghost" className="mt-3 w-full" disabled={!enabled} onClick={()=>bid(team.id,minNext)} data-testid={`quick-bid-${team.shortCode}`}>Bid {formatCr(minNext)}</Button>}</div>)}</div></Card></aside></div>
    <Card className="mt-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="section-title">Confirmed bid activity</h2><Link href="/history" className="text-sm text-primary underline">Auction history</Link></div><p className="mt-2 text-xs text-muted">Latest {state.bidHistory.length} recorded bids · Undone bids remain marked in the record.</p><div className="bid-activity" data-testid="bid-history">{state.bidHistory.length ? state.bidHistory.map(b=><div key={b.id} className="activity-row"><PlayerIdentity name={b.playerName} imageUrl={b.playerPhotoUrl} metadata={<TeamName team={{id:b.teamId,name:b.teamName}}/>}/><div className="text-right"><p className={`font-mono text-sm ${b.active ? "text-primary" : "text-muted line-through"}`}>{formatCr(Number(b.amount))}</p><p className="mt-1 text-xs text-muted">{b.active ? new Date(b.createdAt).toLocaleTimeString() : "Bid undone"}</p></div></div>) : <EmptyState title="The first bid sets the pace" description="Confirmed bidding activity will appear here."/>}</div></Card>
    {edit && <BasePriceDialog player={edit} onClose={()=>setEdit(null)} onSaved={()=>{setEdit(null);void live.refresh();}}/>}
    {toss && <CoinTossDialog teams={state.teams} onClose={()=>setToss(false)} onToss={async ids=>{try{const {data}=await api.post<{winnerTeamName:string}>(base+"/admin/coin-toss",{teamIds:ids});setToss(false);setAnnouncement(`Coin toss winner: ${data.winnerTeamName}`);}catch(failure:any){setError(failure?.response?.data?.message || "Coin toss was not accepted.");setToss(false);}}}/>}
    {celebration}
  </div>;
}
function AuctionClock({deadline,status}:{deadline?:string|null;status:string}) {
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{if(!deadline)return;const id=window.setInterval(()=>setNow(Date.now()),1000);return ()=>window.clearInterval(id);},[deadline]);
  const seconds=deadline ? Math.max(0,Math.ceil((Date.parse(deadline)-now)/1000)) : null;
  return <div className="auction-clock" data-testid="auction-timer"><p className="label-cap flex items-center justify-center gap-2"><Timer size={14}/>{seconds===null ? "Status" : "Time remaining"}</p><p className={`mt-2 font-mono text-2xl ${seconds!==null && seconds<=10 ? "text-warning" : "text-primary"}`}>{seconds===null ? humanize(status) : `${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`}</p>{seconds===0 && <p className="mt-2 text-xs text-muted">Awaiting server result</p>}</div>;
}