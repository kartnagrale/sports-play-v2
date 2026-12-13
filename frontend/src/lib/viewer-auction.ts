import type { AuctionStateDto } from "./api";

export function viewerLeaderboard(state: Pick<AuctionStateDto, "currentPlayer" | "highestBid" | "bidHistory" | "teams" | "currentTeamBids">) {
  const bids = new Map<string, number>();
  for (const bid of [...(state.currentTeamBids ?? state.bidHistory), ...(state.highestBid ? [state.highestBid] : [])]) {
    if (bid.active && bid.playerId === state.currentPlayer?.id) bids.set(bid.teamId, Math.max(bids.get(bid.teamId) ?? 0, Number(bid.amount)));
  }
  return state.teams.map((team, index) => ({ team, index, bid: bids.get(team.id) }))
    .sort((a, b) => (b.bid ?? -1) - (a.bid ?? -1) || a.index - b.index);
}
