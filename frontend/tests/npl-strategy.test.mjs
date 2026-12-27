import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, defaults, budget } from "../src/app/(authed)/auction/strategy/engine.ts";

function fixture() {
  const team = {
    id: "home",
    name: "Home",
    totalPlayers: 1,
    purseRemaining: 100000,
    purseTotal: 100000,
    maleCount: 1,
    femaleCount: 0,
  };
  const players = Array.from({ length: 16 }, (_, i) => ({
    id: String(i),
    fullName: "Player " + i,
    gender: i >= 11 ? "FEMALE" : "MALE",
    skillLevel: i % 2 ? "Bowler" : "Batsman",
    status: "AVAILABLE",
    basePrice: 5000,
  }));
  players[0] = { ...players[0], teamId: "home", soldPrice: null, status: "PREASSIGNED", basePrice: 0 };
  const currentPlayer = players[11];
  currentPlayer.status = "ON_BLOCK";
  const prefs = {
    ...defaults,
    players: { 11: { focus: true, rank: 1, friend: 1, bond: true, hard: 8000 } },
  };
  const state = {
    maxSquadSize: 11,
    minFemale: 2,
    minMale: 1,
    teams: [team],
    currentPlayer,
    minimumBid: 5000,
    maximumBidTeamIds: [],
    teamEligibility: [{teamId:"home",maximumAffordableBid:55000}],
    bidIncrement: 500,
    status: "RUNNING",
    eligibleBidTeamIds: ["home"],
  };
  return { state, players, team: team.id, base: 5000, prefs };
}

test("captain is free, target counts once and every projection respects the reserve", () => {
  const input = fixture();
  const before = JSON.stringify(input);
  const result = analyze(input, 3);
  assert.equal(result.funds.reserve, 50000);
  assert.equal(result.funds.limit, 55000);
  assert.equal(result.buy.friends, 1);
  assert.equal(result.buy.personal, 5000);
  assert.equal(result.buy.focus, 5000);
  assert.ok(result.cap >= 5000 && result.cap <= 8000);
  for (const plan of [...result.plans, result.buy, result.skip]) {
    assert.equal(new Set(plan.list.map((p) => p.id)).size, 11);
    assert.ok(plan.women >= 2);
    assert.equal(
      plan.spent,
      plan.list.reduce((n, p) => n + p.price, 0),
    );
    assert.ok(plan.spent <= 100000);
  }
  assert.equal(JSON.stringify(input), before);
});

test("does not recommend self-bidding or purchases above a hard cap", () => {
  const input = fixture();
  input.state.highestBid = { teamId: "home", amount: 5000 };
  assert.match(analyze(input, 3).action, /highest/i);
  input.state.highestBid = null;
  input.state.minimumBid = 8500;
  assert.equal(analyze(input, 3).cap, 0);
  input.state.teamEligibility[0].maximumAffordableBid = 0;
  assert.match(analyze(input, 3).action, /afford/i);
});

test("enforces gender, sold players, late reserve, required picks and unavailability", () => {
  const input = fixture();
  input.players.slice(13).forEach((x) => (x.status = "UNSOLD"));
  input.players[1].status = "SOLD";
  input.players[1].teamId = "away";
  input.players[1].soldPrice = 8000;
  const report = analyze(input, 3);
  assert.equal(report.skip, null);
  assert.ok(report.buy.women >= 2);
  assert.ok(!report.buy.list.some((p) => p.id === "1"));
  input.prefs.players["1"] = { must: true };
  assert.equal(analyze(input, 3).buy, null);
  const team = { ...input.state.teams[0], totalPlayers: 2, purseRemaining: 82000 };
  assert.equal(budget(team, input.state, 5000).limit, 42000);
  team.totalPlayers = 11;
  assert.equal(budget(team, input.state, 5000).limit, 0);
});

test("last 2 slots with 2 women needed cannot accept a male player", () => {
  const input = fixture();
  const me = input.state.teams[0];
  Object.assign(me, { totalPlayers: 9, maleCount: 9, purseRemaining: 60000 });
  for (const p of input.players.slice(1, 9))
    Object.assign(p, { teamId: me.id, soldPrice: 5000, status: "SOLD" });
  input.players[11].status = "AVAILABLE";
  input.players[9].status = "ON_BLOCK";
  input.state.currentPlayer = input.players[9];
  assert.equal(analyze(input, 3).buy, null);
  input.state.status = "PAUSED";
  assert.equal(analyze(input, 3).action, "Wait");
});