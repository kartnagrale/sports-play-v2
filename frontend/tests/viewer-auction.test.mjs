import { test } from "node:test";
import assert from "node:assert/strict";
import { viewerLeaderboard } from "../src/lib/viewer-auction.ts";

const bid = (teamId, amount, extra = {}) => ({ id: `${teamId}-${amount}`, playerId: "current", teamId, amount, active: true, ...extra });
const fixture = extra => ({ teams: ["A", "B", "C", "D"].map(id => ({ id })), currentPlayer: { id: "current" }, highestBid: null, bidHistory: [], ...extra });

test("leaderboard excludes other players and undone bids, and ranks each team's highest bid", () => {
  const rows = viewerLeaderboard(fixture({ bidHistory: [bid("A", 9000, { active: false }), bid("A", 1000), bid("B", 2000), bid("B", 1500), bid("D", 50000, { playerId: "previous" })] }));
  assert.deepEqual(rows.map(row => [row.team.id, row.bid]), [["B", 2000], ["A", 1000], ["C", undefined], ["D", undefined]]);
});

test("complete current-team feed retains bids missing from the bounded recent history", () => {
  const rows = viewerLeaderboard(fixture({ currentTeamBids: [bid("A", 1000), bid("B", 2000)], bidHistory: Array.from({ length: 50 }, (_, i) => bid("D", i, { playerId: "previous" })), highestBid: bid("C", 3000) }));
  assert.deepEqual(rows.map(row => [row.team.id, row.bid]), [["C", 3000], ["B", 2000], ["A", 1000], ["D", undefined]]);
});

test("empty player and tied bids preserve a stable no-bid team order", () => {
  assert.ok(viewerLeaderboard(fixture({ currentPlayer: null, bidHistory: [bid("A", 1000)] })).every(row => row.bid === undefined));
  assert.deepEqual(viewerLeaderboard(fixture({ bidHistory: [bid("B", 1000), bid("A", 1000)] })).map(row => row.team.id), ["A", "B", "C", "D"]);
});
