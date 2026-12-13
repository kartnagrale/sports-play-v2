"use client";

import Link from "next/link";
import { AuctionStateDto } from "@/lib/api";
import { viewerLeaderboard } from "@/lib/viewer-auction";
import styles from "./ViewerAuctionBoard.module.css";

export const auctionMoney = (amount: number) => `₹${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("");

export default function ViewerAuctionBoard({ state, secondsLeft, flash }: {
  state: AuctionStateDto; secondsLeft: number | null; flash: boolean;
}) {
  const current = state.currentPlayer;
  const highest = state.highestBid;
  // The history can contain other players and undone bids. Only confirmed bids
  // for this player belong on this leaderboard; retain each team's highest one.
  const teams = viewerLeaderboard(state);
  const biddingCount = teams.filter(item => item.bid !== undefined).length;
  const status = { NOT_STARTED: "Ready", RUNNING: "Live", PAUSED: "Paused", COMPLETED: "Complete" }[state.status];
  const nextBid = state.minimumBid ?? (highest ? Number(highest.amount) + Number(state.bidIncrement) : Number(current?.basePrice ?? 0));
  return <div className={styles.board} data-testid="viewer-auction-board">
    <section className={styles.panel} aria-labelledby="viewer-leaderboard-title">
      <header className={styles.header}><h2 id="viewer-leaderboard-title">Bidding leaderboard</h2><span>{biddingCount} bidding</span></header>
      <p className={styles.description}>Each team’s highest valid bid. No-bid teams follow below.</p>
      <div className={styles.rows} data-testid="viewer-bid-leaderboard">
        {teams.map(({ team, bid }) => <div key={team.id} className={`${styles.bidRow} ${highest?.teamId === team.id ? styles.leading : ""}`}>
          <div className={styles.monogram} aria-hidden="true">{initials(team.name)}</div>
          <div className={styles.teamIdentity}><h3>{team.name}</h3><p>{bid !== undefined ? (highest?.teamId === team.id ? "Leading bid" : "Highest confirmed bid") : "No bid for this player"}</p></div>
          <strong className={styles.teamBid}>{bid !== undefined ? auctionMoney(bid) : "–"}</strong>
        </div>)}
        {!teams.length && <p className={styles.empty}>Teams will appear once they are added.</p>}
      </div>
    </section>

    <section className={`${styles.spotlight} ${flash ? styles.bidFlash : ""}`} aria-label="Current player and bid">
      <header className={styles.header}><span className={`${styles.status} ${state.status === "RUNNING" ? styles.live : ""}`} data-testid="auction-status">{status}</span><span>{state.remainingPlayers} players waiting</span></header>
      <div className={styles.player}>
        <div className={styles.avatar} aria-hidden="true">{current ? initials(current.fullName) : "–"}</div>
        <h1 data-testid="current-player-name">{current?.fullName || (state.status === "COMPLETED" ? "Auction complete" : "Waiting for the next player")}</h1>
        {current ? <p>{current.gender === "FEMALE" ? "Female" : "Male"}{current.skillLevel ? ` · ${current.skillLevel}` : ""}, base price {auctionMoney(current.basePrice)}</p>
          : <p>{state.status === "COMPLETED" ? "Every bid. Every moment. What an auction." : "The next player will appear here when selected."}</p>}
      </div>
      {current && <div className={styles.priceBox} aria-live="polite" aria-atomic="true">
        <p>{highest ? "Current highest bid" : "Bidding opens at"}</p>
        <strong data-testid="current-bid">{auctionMoney(highest?.amount ?? current.basePrice)}</strong>
        <p data-testid="leading-team">{highest ? `${highest.teamName} leads` : "No confirmed bids yet"}</p>
      </div>}
      {current && state.status === "RUNNING" && <div className={styles.round}>
        {state.turnTeamId && <span>{state.teams.find(team => team.id === state.turnTeamId)?.name}’s turn</span>}
        {secondsLeft !== null && <strong className={secondsLeft <= 10 ? styles.urgent : ""} role="timer" aria-label="Time remaining">{String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:{String(secondsLeft % 60).padStart(2, "0")}</strong>}
        {state.atMaximumBid && <span>Maximum bid reached · awaiting the result</span>}
      </div>}
      <p className={styles.footer}>Read-only auction access. Follow every confirmed bid.</p>
    </section>

    <section className={styles.panel} aria-labelledby="viewer-purses-title">
      <header className={styles.header}><h2 id="viewer-purses-title">Money left</h2><Link href="/teams">View squads</Link></header>
      <div className={styles.rows}>
        {state.teams.map(team => {
          const womenNeeded = Math.max(0, state.minFemale - team.femaleCount);
          const menNeeded = Math.max(0, state.minMale - team.maleCount);
          const slots = Math.max(0, state.maxSquadSize - team.totalPlayers);
          const quotaBlocked = !!current && (current.gender === "MALE" ? slots <= womenNeeded : slots <= menNeeded);
          // Live responses include the server's limit after reserving money for
          // remaining squad slots, rather than treating the whole purse as spendable.
          const canAfford = Number(state.teamBidLimits?.[team.id] ?? team.purseRemaining) >= nextBid;
          const blocked = slots === 0 || !canAfford || quotaBlocked;
          const note = slots === 0 ? "Squad full" : !canAfford ? "Low purse" : quotaBlocked ? "Can’t bid" : womenNeeded ? `Needs ${womenNeeded} ${womenNeeded === 1 ? "woman" : "women"}` : menNeeded ? `Needs ${menNeeded} ${menNeeded === 1 ? "man" : "men"}` : "Squad ready";
          return <div key={team.id} className={styles.purseRow} data-testid={`purse-card-${team.shortCode}`}>
            <h3>{team.name}</h3><strong>{auctionMoney(team.purseRemaining)}</strong>
            <p>{team.totalPlayers}/{state.maxSquadSize} players</p><span className={`${styles.quota} ${blocked ? styles.blocked : ""}`}>{note}</span>
          </div>;
        })}
        {!state.teams.length && <p className={styles.empty}>Team purses will appear here.</p>}
      </div>
    </section>
  </div>;
}
