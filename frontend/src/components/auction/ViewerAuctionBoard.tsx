"use client";

import Link from "next/link";
import { AuctionStateDto } from "@/lib/api";
import { rankTeams } from "@/lib/auction-live";
import { ReorderGroup } from "@/components/ui/Motion";
import styles from "./ViewerAuctionBoard.module.css";

export const auctionMoney = (amount: number) => `₹${Number(amount).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("");

const themeLabels = { light: "Light", dark: "Dark", gold: "Gold & Black" } as const;
export type ViewerTheme = keyof typeof themeLabels;

export default function ViewerAuctionBoard({ state, secondsLeft, flash, theme, onThemeChange, epoch }: {
  state: AuctionStateDto; secondsLeft: number | null; flash: boolean;
  epoch: number;
  theme: ViewerTheme; onThemeChange: (theme: ViewerTheme) => void;
}) {
  const current = state.currentPlayer;
  const highest = state.highestBid;
  const teams = rankTeams(state);
  const teamOrder = teams.map(({ team }) => team.id).join(",");
  const biddingCount = teams.filter(item => item.bid).length;
  const tiedAtMaximum = (state.maximumBidTeamIds?.length ?? 0) > 1;
  const displayedPrice = highest?.amount ?? Math.max(Number(current?.basePrice ?? 0), Number(state.minimumBid ?? 0));
  const status = { NOT_STARTED: "Ready", RUNNING: "Live", PAUSED: "Paused", COMPLETED: "Complete" }[state.status];

  return <div className={styles.board} data-testid="viewer-auction-board" data-theme={theme}>
    <div className={styles.themePicker}>
      <label htmlFor="viewer-auction-theme">Viewer theme</label>
      <select id="viewer-auction-theme" value={theme}
        onChange={event => onThemeChange(event.target.value as ViewerTheme)}>
        {Object.entries(themeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    <section className={styles.panel} aria-labelledby="viewer-leaderboard-title">
      <header className={styles.header}><h2 id="viewer-leaderboard-title">Bidding leaderboard</h2><span>{biddingCount} bidding</span></header>
      <p className={styles.description}>Each team’s highest valid bid. No-bid teams follow below.</p>
      <ReorderGroup key={`${current?.id ?? "waiting"}:${epoch}`} revision={teamOrder}
        className={styles.rows} data-testid="viewer-bid-leaderboard">
        {teams.map(({ team, bid }) => <div key={team.id} data-motion-id={team.id} className={`${styles.bidRow} ${highest?.teamId === team.id ? styles.leading : ""}`}>
          <div className={styles.monogram} aria-hidden="true">{initials(team.name)}</div>
          <div className={styles.teamIdentity}><h3>{team.name}</h3><p>{bid !== undefined ? (highest?.teamId === team.id ? "Leading bid" : "Highest confirmed bid") : "No bid for this player"}</p></div>
          <strong className={styles.teamBid}>{bid !== undefined ? auctionMoney(bid.amount) : "–"}</strong>
        </div>)}
        {!teams.length && <p className={styles.empty}>Teams will appear once they are added.</p>}
      </ReorderGroup>
    </section>

    <section className={`${styles.spotlight} ${flash ? styles.bidFlash : ""}`} aria-label="Current player and bid">
      <header className={styles.header}><span className={`${styles.status} ${state.status === "RUNNING" ? styles.live : ""}`} data-testid="auction-status">{status}</span><span>{state.remainingPlayers} players waiting</span></header>
      <div className={styles.player}>
        <div className={styles.avatar} aria-hidden="true">{current ? initials(current.fullName) : "–"}</div>
        <h1 data-testid="current-player-name">{current?.fullName || (state.status === "COMPLETED" ? "Auction complete" : "Waiting for the next player")}</h1>
        {current ? <p>{current.gender === "FEMALE" ? "Female" : "Male"}{current.skillLevel ? ` · ${current.skillLevel}` : ""}, base price {auctionMoney(current.basePrice)}{state.starPlayerIds?.includes(current.id) ? " · Star player" : ""}</p>
          : <p>{state.status === "COMPLETED" ? "Every bid. Every moment. What an auction." : "The next player will appear here when selected."}</p>}
      </div>
      {current && <div className={styles.priceBox} aria-live="polite" aria-atomic="true">
        <p>{highest ? "Current highest bid" : "Bidding opens at"}</p>
        <strong data-testid="current-bid">{auctionMoney(displayedPrice)}</strong>
        <p data-testid="leading-team">{tiedAtMaximum ? "Tied at maximum bid" : highest ? `${highest.teamName} leads` : "No confirmed bids yet"}</p>
      </div>}
      {current && state.status === "RUNNING" && <div className={styles.round}>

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
          const eligibility = state.teamEligibility?.find(item => item.teamId === team.id);
          const reason = eligibility?.unavailableReason;
          const blocked = slots === 0 || Boolean(reason);
          const note = slots === 0 ? "Squad full" : reason ? "Can’t bid"
            : womenNeeded ? `Needs ${womenNeeded} ${womenNeeded === 1 ? "woman" : "women"}`
            : menNeeded ? `Needs ${menNeeded} ${menNeeded === 1 ? "man" : "men"}`
            : slots > 0 ? "Quota met" : "Squad full";
          return <div key={team.id} className={styles.purseRow} data-testid={`purse-card-${team.shortCode}`}>
            <h3>{team.name}</h3><strong>{auctionMoney(team.purseRemaining)}</strong>
            <p>{team.totalPlayers}/{state.maxSquadSize} players
              {state.starPlayerLimit != null && <span className={styles.starCount}>{eligibility?.starPlayers ?? 0}/{state.starPlayerLimit} stars</span>}
            </p><span title={reason ?? undefined} className={`${styles.quota} ${blocked ? styles.blocked : ""}`}>{note}</span>
          </div>;
        })}
        {!state.teams.length && <p className={styles.empty}>Team purses will appear here.</p>}
      </div>
    </section>
  </div>;
}
