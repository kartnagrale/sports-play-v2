import Link from "next/link";
import { Timer, Crown, Gavel, Users } from "lucide-react";
import { useEffect, useState } from "react";
import type { AuctionStateDto, TeamDto } from "@/lib/api";
import { rankTeams } from "@/lib/auction-live";
import { TeamLogo } from "@/components/TeamLogo";
import { PlayerAvatar } from "@/components/players/PlayerAvatar";
import { ReorderGroup, UpdatedValue } from "@/components/ui/Motion";
import { auctionMoney as money } from "@/lib/format";
import s from "./SpectatorDashboard.module.css";

function Badge({team}: {team: TeamDto}) {
  return <span className={s.badge}>{team.logoUrl ? <TeamLogo team={team} size="md"/> :
    team.name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join("").toUpperCase()}</span>;
}

function clock(seconds: number) {
  return [Math.floor(seconds/60), seconds%60].map(n => String(n).padStart(2,"0")).join(":");
}

export default function SpectatorDashboard({state, title, tools, seconds, sport, championshipStatus, epoch, connected}: {
  state: AuctionStateDto; title: string; tools: React.ReactNode; seconds: number | null;
  sport: string; championshipStatus: string; epoch: number; connected: boolean;
}) {
  const {currentPlayer: player, highestBid: bid, teams, status, maxSquadSize} = state;
  const finished = status === "COMPLETED";
  const tied = (state.maximumBidTeamIds?.length ?? 0) > 1;
  const leader = teams.find(t => t.id === bid?.teamId);
  const [sort,setSort] = useState("bid");
  const rows = rankTeams(state);
  if (finished) rows.sort((a,b)=>(b.team.purseTotal-b.team.purseRemaining)-(a.team.purseTotal-a.team.purseRemaining));
  else if (sort==="name") rows.sort((a,b)=>a.team.name.localeCompare(b.team.name));
  else if (sort==="latest") rows.sort((a,b)=>Date.parse(b.bid?.createdAt || "1970-01-01")-Date.parse(a.bid?.createdAt || "1970-01-01"));
  const [now,setNow] = useState(Date.now);
  useEffect(()=>{
    const id = window.setInterval(()=>setNow(Date.now()),1000);
    return ()=>window.clearInterval(id);
  },[]);
  const label = {RUNNING:player ? "Live bidding" : "Live", COMPLETED:"Auction complete", PAUSED:"Paused", NOT_STARTED:"Upcoming"}[status];
  const price = bid?.amount ?? Math.max(Number(player?.basePrice ?? 0), Number(state.minimumBid ?? 0));
  const message = !connected ? "Connecting…" : status !== "RUNNING" ? label : !player ? "Waiting for next player" :
    tied ? "Tied at maximum bid" : state.atMaximumBid ? "Maximum bid reached" : "Live – Bidding in progress";
  const statusPill = <span className={s.status} data-live={connected && status==="RUNNING"}>{connected ? label : "Connecting"}</span>;
  return <div className={s.screen} data-testid="viewer-auction-board">
    <header className={s.bar}>
      <div><small>{title} · {sport}</small><h1>Auction Arena</h1><p>Spectator view</p></div>
      {tools}
      <span className={s.status} data-live={connected}>{connected ? "Live connection" : "Connecting"}</span>
      <span className={s.champ}>{championshipStatus.toLowerCase()}</span>
    </header>
    <p className={s.rules}>Maximum bid: {state.configuredMaximumBid == null ? "No ceiling" : money(state.configuredMaximumBid)} · Bid increment: {money(state.bidIncrement)}
      {state.minFemale > 0 && <> · Female players: {state.minFemale} minimum per squad, including captain.</>}</p>
    <div className={s.grid}>
      <section className={s.stage} data-testid="live-auction-card">
        <svg className={s.curves} viewBox="0 0 400 320" fill="none" aria-hidden="true">
          {[0,60,116].map(x=><path key={x} transform={`translate(${x} 0)`} d="M0 -30 C160 200 182 52 325 238 Q380 312 470 318"/>)}
        </svg>
        <div className={s.line}>{statusPill}<span className={s.left}><Users/> {state.remainingPlayers} players waiting</span></div>
        {player && !finished ? <>
          <div className={s.identity}>
            <div className={s.portrait} data-gender={player.gender}>
              {player.photoUrl && <PlayerAvatar name={player.fullName} imageUrl={player.photoUrl} size="xl" shape="square"/>}
            </div>
            <div className={s.info}>
              <h2 data-testid="current-player-name">{player.fullName}</h2>
              <div className={s.tags}>
                <span>{player.skillLevel || "Player"}</span>
                <span>Category: {state.starPlayerIds?.includes(player.id) ? "Star player" : player.gender === "FEMALE" ? "Female" : "Male"}</span>
              </div>
              <div className={s.offer} aria-live="polite">
                <div>Base price<strong>{money(player.basePrice)}</strong></div>
                <div className={s.price}>{bid ? "Current bid" : "Opening bid"}
                  <strong data-testid="current-bid-amount"><UpdatedValue revision={bid?.id || player.id}>{money(price)}</UpdatedValue></strong>
                </div>
              </div>
              <div className={s.leader}>
                {leader && !tied && <Badge team={leader}/>}
                <div>{tied ? "Tied teams" : "Leading team"}
                  <strong data-testid="leading-team">{tied ? teams.filter(t=>state.maximumBidTeamIds.includes(t.id)).map(t=>t.name).join(" · ") :
                    leader?.name || "Awaiting first bid"}</strong>
                </div>
                {leader && <Crown/>}
              </div>
            </div>
          </div>
        </> : <div className={s.summary}>
          <h1>{finished ? label : "Waiting for the next player"}</h1>
          <p>{teams.length} teams · {teams.reduce((n,t)=>n+t.totalPlayers,0)} players in squads</p>
          {finished && <strong>{money(teams.reduce((n,t)=>n+Number(t.purseTotal)-Number(t.purseRemaining),0))} spent</strong>}
        </div>}
        <div className={s.timer}><Gavel/><div>Auction status<strong>{message}</strong></div>
          {connected && seconds != null && !tied && player && <b data-testid="auction-timer"><Timer/><span>Time left<strong>{clock(seconds)}</strong></span></b>}
          {finished && <Link href="/teams">View squads →</Link>}
        </div>
      </section>
      <section className={s.ranking}>
        <div className={s.line}><h2>{finished ? "Team Spending" : "Bidding leaderboard"}</h2>
          {finished ? <Link href="/history">Bid history</Link> : <select aria-label="Sort leaderboard" value={sort} onChange={e=>setSort(e.target.value)}>
            <option value="bid">Current bid (high to low)</option>
            <option value="latest">Latest bid</option>
            <option value="name">Team name</option>
          </select>}</div>
        <ReorderGroup key={`${player?.id}:${epoch}`} revision={rows.map(r=>r.team.id).join(",")} className={s.rows} data-testid="viewer-bid-leaderboard">
          {rows.map(({team, bid: teamBid, rank})=><div key={team.id} data-motion-id={team.id} className={s.row}
            data-leading={!finished && (tied ? state.maximumBidTeamIds.includes(team.id) : team.id===bid?.teamId)}>
            <Badge team={team}/><div>{team.name}
              {!finished && <p>{!teamBid ? "No bid yet" : <>
                {tied && state.maximumBidTeamIds.includes(team.id) ? "Tied" : team.id===bid?.teamId ? "Leading bid" : rank===2 ? "Second highest" : "In contention"}
                {" · Last bid "}{Math.max(0,Math.floor((now-Date.parse(teamBid.createdAt))/1000))}s ago
              </>}</p>}
            </div>
            <strong>{finished ? money(team.purseTotal-team.purseRemaining) : teamBid ? money(teamBid.amount) : "–"}</strong>
          </div>)}
          {!rows.length && <p>Waiting for teams</p>}
        </ReorderGroup>
      </section>
      <section className={s.purse}>
        <div className={s.line}><h2>Team purse</h2><Link href="/teams"><Users/> View squads</Link></div>
        <div className={s.teams}>{teams.map(team=><div key={team.id} className={s.team} data-testid={"purse-card-"+team.shortCode}>
          <div><Badge team={team}/>{team.name}<div><strong>{money(team.purseRemaining)}</strong><small>Remaining</small></div></div>
          <div><span>{team.totalPlayers}/{maxSquadSize} players
            <progress aria-label={team.name+" squad size"} max={maxSquadSize || 1} value={team.totalPlayers}/></span>
            <span>{team.maleCount} M · {team.femaleCount} F</span></div>
        </div>)}</div>
      </section>
    </div>
  </div>;
}
