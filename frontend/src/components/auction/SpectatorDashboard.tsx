import Link from "next/link";
import { Clock3, Gavel, Users, Wallet } from "lucide-react";
import type { AuctionStateDto, TeamDto } from "@/lib/api";
import { rankTeams } from "@/lib/auction-live";
import { TeamLogo } from "@/components/TeamLogo";
import { PlayerAvatar } from "@/components/players/PlayerAvatar";
import { ReorderGroup, UpdatedValue } from "@/components/ui/Motion";
import { auctionMoney as money } from "./ViewerAuctionBoard";
import s from "./SpectatorDashboard.module.css";

function Badge({team}: {team: TeamDto}) {
  return <span className={s.badge}>{team.logoUrl ? <TeamLogo team={team} size="md"/> :
    team.name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join("").toUpperCase()}</span>;
}

function clock(seconds: number) {
  return [Math.floor(seconds/60), seconds%60].map(n => String(n).padStart(2,"0")).join(":");
}

export default function SpectatorDashboard({state, title, tools, seconds, total, epoch, connected}: {
  state: AuctionStateDto; title: string; tools: React.ReactNode; seconds: number | null;
  total: number; epoch: number; connected: boolean;
}) {
  const {currentPlayer: player, highestBid: bid, teams, status, maxSquadSize} = state;
  const finished = status === "COMPLETED";
  const tied = (state.maximumBidTeamIds?.length ?? 0) > 1;
  const leader = teams.find(t => t.id === bid?.teamId);
  const rows = rankTeams(state);
  const label = {RUNNING:"Live Auction", COMPLETED:"Auction complete", PAUSED:"Paused", NOT_STARTED:"Upcoming"}[status];
  const left = state.remainingPlayers + (player && !finished ? 1 : 0);
  const price = bid?.amount ?? Math.max(Number(player?.basePrice ?? 0), Number(state.minimumBid ?? 0));
  const message = !connected ? "Connecting…" : status !== "RUNNING" ? label : !player ? "Waiting for next player" :
    tied ? "Tied at maximum bid" : state.atMaximumBid ? "Maximum bid reached" : "Bidding in progress…";
  const statusPill = <span className={s.status} data-live={connected && status==="RUNNING"}>{connected ? label : "Connecting"}</span>;
  return <div className={s.screen} data-testid="viewer-auction-board">
    <header className={s.bar}>
      <div><strong><Link href="/dashboard" title="Back to dashboard">Play-Neml</Link> <span>/</span> Auction</strong>
        <p>{title}　·　Spectator</p></div>
      {tools}{statusPill}
    </header>
    <div className={s.grid}>
      <section className={s.stage} data-testid="live-auction-card">
        <svg className={s.curves} viewBox="0 0 400 320" fill="none" aria-hidden="true">
          {[0,60,116].map(x=><path key={x} transform={`translate(${x} 0)`} d="M0 -30 C160 200 182 52 325 238 Q380 312 470 318"/>)}
        </svg>
        <div className={s.line}>{statusPill}<span className={s.left}><Users/> Players Left: <b>{left}{total >= left && total > 0 && " / "+total}</b></span></div>
        {player && !finished ? <>
          <div className={s.identity}>
            <PlayerAvatar name={player.fullName} imageUrl={player.photoUrl} size="xl" shape="square"/>
            <div><h1 data-testid="current-player-name">{player.fullName}</h1>
              <div className={s.tags}><span>{player.skillLevel || "Player"}</span>
                {state.starPlayerIds?.includes(player.id) && <span>Star player</span>}
                <span>Base {money(player.basePrice)}</span></div>
            </div>
          </div>
          <div className={s.offer} aria-live="polite">
            <div className={s.price}>{bid ? "Current Bid" : "Opening Bid"}
              <strong data-testid="current-bid-amount"><UpdatedValue revision={bid?.id || player.id}>{money(price)}</UpdatedValue></strong>
            </div>
            <div className={s.leader}>{tied ? "Tied Teams" : "Leading Team"}
              <strong data-testid="leading-team">{tied ? teams.filter(t=>state.maximumBidTeamIds.includes(t.id)).map(t=>t.name).join(" · ") :
                leader ? <><Badge team={leader}/>{leader.name}</> : "Awaiting first bid"}</strong>
            </div>
          </div>
        </> : <div className={s.summary}>
          <h1>{finished ? label : "Waiting for the next player"}</h1>
          <p>{teams.length} teams · {teams.reduce((n,t)=>n+t.totalPlayers,0)} players in squads</p>
          {finished && <strong>{money(teams.reduce((n,t)=>n+Number(t.purseTotal)-Number(t.purseRemaining),0))} spent</strong>}
        </div>}
        <div className={s.timer}><Gavel/>{message}
          {connected && seconds != null && !tied && player && <b data-testid="auction-timer"><Clock3/>{clock(seconds)}</b>}
          {finished && <Link href="/teams">View squads →</Link>}
        </div>
      </section>
      <section className={s.ranking}>
        <div className={s.line}><h2>{finished ? "Team Spending" : "Bidding Leaderboard"}</h2>
          {finished ? <Link href="/history">Bid history</Link> : <span>{status==="RUNNING" && connected ? "Live bids" : label}</span>}</div>
        <ReorderGroup key={`${player?.id}:${epoch}`} revision={rows.map(r=>r.team.id).join(",")} className={s.rows} data-testid="viewer-bid-leaderboard">
          {rows.map(({team, bid: teamBid, rank})=><div key={team.id} data-motion-id={team.id} className={s.row}
            data-leading={!finished && (tied ? state.maximumBidTeamIds.includes(team.id) : team.id===bid?.teamId)}>
            {!finished && <b>{rank ?? "–"}</b>}<Badge team={team}/><span>{team.name}</span>
            <strong>{finished ? money(team.purseTotal-team.purseRemaining) : teamBid ? money(teamBid.amount) : "–"}</strong>
          </div>)}
          {!rows.length && <p>Waiting for teams</p>}
        </ReorderGroup>
      </section>
      <section className={s.purse}>
        <Link href="/teams"><Wallet/><span>Team Purse<small>(Remaining)</small></span></Link>
        <div className={s.teams}>{teams.map(team=><div key={team.id} className={s.team} data-testid={"purse-card-"+team.shortCode}>
          <div><Badge team={team}/>{team.name}</div>
          <div><strong>{money(team.purseRemaining)}</strong>
            <span className={s.slots}>{team.totalPlayers} / {maxSquadSize}
              <progress aria-label={team.name+" squad size"} max={maxSquadSize || 1} value={team.totalPlayers}/></span></div>
        </div>)}</div>
      </section>
    </div>
  </div>;
}
