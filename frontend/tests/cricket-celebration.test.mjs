import assert from "node:assert/strict";
import {test} from "node:test";
import {updateCricketCelebration} from "../src/lib/cricket-celebration.ts";

function ball(id, changes = {}) {
  return {
    id: String(id), batterRuns: 0, totalRuns: 0, wicket: false,
    strikerPlayerId: "batter-1", bowlerPlayerId: "bowler-1", ...changes,
  };
}
function wicket(id, changes = {}) {
  return ball(id, {wicket: true, dismissalType: "BOWLED", wicketPlayerId: "batter-1", ...changes});
}
function appended(previous, ...newBalls) {
  return updateCricketCelebration(previous, [...previous, ...newBalls], null);
}

test("celebrates recorded boundaries but not four runs completed by running", () => {
  assert.equal(appended([], ball(1, {batterRuns: 4, totalRuns: 4})), null);
  assert.equal(appended([], ball(1, {batterRuns: 4, totalRuns: 4, boundary: "FOUR"})).boundary, "FOUR");
  assert.equal(appended([], ball(1, {batterRuns: 6, totalRuns: 6, boundary: "SIX"})).boundary, "SIX");
});

test("detects a player milestone and a team milestone on the same boundary", () => {
  const previous = [ball(1, {batterRuns: 47, totalRuns: 49})];
  const result = appended(previous, ball(2, {batterRuns: 4, totalRuns: 4, boundary: "FOUR"}));
  assert.deepEqual(result.batterMilestone, {mark: 50, runs: 51});
  assert.deepEqual(result.teamMilestone, {mark: 50, runs: 53});
  assert.equal(result.boundary, "FOUR");
});

test("celebrates a team century from extras without giving those runs to the batter", () => {
  const previous = [ball(1, {batterRuns: 48, totalRuns: 99})];
  const result = appended(previous, ball(2, {totalRuns: 1}));
  assert.deepEqual(result.teamMilestone, {mark: 100, runs: 100});
  assert.equal(result.batterMilestone, undefined);
});

test("detects a batter's century and uses the runs credited to that batter", () => {
  const previous = [
    ball(1, {batterRuns: 98, totalRuns: 98}),
    ball(2, {strikerPlayerId: "batter-2", batterRuns: 20, totalRuns: 20}),
  ];
  const result = appended(previous, ball(3, {batterRuns: 6, totalRuns: 6, boundary: "SIX"}));
  assert.deepEqual(result.batterMilestone, {mark: 100, runs: 104});
  assert.equal(result.teamMilestone, undefined);
});

test("counts a single bowler's hat-trick across overs and excludes run-outs", () => {
  const previous = [wicket(1), wicket(2), ball(3, {bowlerPlayerId: "bowler-2"})];
  assert.equal(appended(previous, wicket(4)).hatTrickBowlerId, "bowler-1");
  const runOut = appended(previous, wicket(4, {dismissalType: "RUN_OUT"}));
  assert.equal(runOut.hatTrickBowlerId, undefined);
  assert.equal(runOut.wicket.dismissal, "RUN_OUT");
  assert.equal(appended([...previous, ball(4)], wicket(5)).hatTrickBowlerId, undefined);
  assert.equal(appended([...previous, wicket(4)], wicket(5)).hatTrickBowlerId, undefined);
});

test("keeps an active celebration through snapshots and clears it on an undo or correction", () => {
  const previous = [ball(1)];
  const next = [...previous, wicket(2)];
  const event = updateCricketCelebration(previous, next, null);
  assert.equal(updateCricketCelebration(next, next.map(entry => ({...entry})), event), event);
  assert.equal(updateCricketCelebration(next, [...next, ball(3)], event), event);
  assert.equal(updateCricketCelebration(next, previous, event), null);
  assert.equal(updateCricketCelebration(next, [...previous, ball(2)], event), null);
  assert.equal(updateCricketCelebration(next, next, null), null);
});
