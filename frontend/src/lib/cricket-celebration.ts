import type { CricketDeliveryDto } from "./api";

const creditedDismissals = new Set(["BOWLED", "CAUGHT", "LBW", "STUMPED", "HIT_WICKET"]);

export type CricketCelebration = {
  id: string;
  boundary?: "FOUR" | "SIX";
  batterId: string;
  wicket?: { playerId?: string | null; dismissal?: string | null };
  hatTrickBowlerId?: string;
  batterMilestone?: { mark: number; runs: number };
  teamMilestone?: { mark: number; runs: number };
};

function crossedMilestone(before: number, runs: number) {
  const mark = Math.floor(runs / 50) * 50;
  return mark > before ? { mark, runs } : undefined;
}

function sameScoreEvent(first: CricketDeliveryDto, second: CricketDeliveryDto | undefined) {
  return second && first.id === second.id && first.boundary === second.boundary
    && first.totalRuns === second.totalRuns && first.batterRuns === second.batterRuns
    && first.strikerPlayerId === second.strikerPlayerId && first.bowlerPlayerId === second.bowlerPlayerId
    && first.wicket === second.wicket && first.dismissalType === second.dismissalType
    && first.wicketPlayerId === second.wicketPlayerId;
}

export function updateCricketCelebration(
  previous: CricketDeliveryDto[],
  deliveries: CricketDeliveryDto[],
  current: CricketCelebration | null,
): CricketCelebration | null {
  // A revised or truncated ledger should not replay a historical celebration.
  if (!previous.every((ball, index) => sameScoreEvent(ball, deliveries[index]))) return null;
  if (deliveries.length === previous.length) return current;

  const runsByBatter = new Map<string, number>();
  const streaks = new Map<string, number>();
  let teamRuns = 0;
  let celebration = current;

  deliveries.forEach((ball, index) => {
    const previousBatterRuns = runsByBatter.get(ball.strikerPlayerId) ?? 0;
    const batterRuns = previousBatterRuns + ball.batterRuns;
    runsByBatter.set(ball.strikerPlayerId, batterRuns);

    const credited = ball.wicket && creditedDismissals.has(ball.dismissalType ?? "");
    const streak = credited ? (streaks.get(ball.bowlerPlayerId) ?? 0) + 1 : 0;
    streaks.set(ball.bowlerPlayerId, streak);

    const batterMilestone = crossedMilestone(previousBatterRuns, batterRuns);
    const teamMilestone = crossedMilestone(teamRuns, teamRuns + ball.totalRuns);
    teamRuns += ball.totalRuns;
    if (index < previous.length) return;

    const boundary = ball.boundary === "FOUR" || ball.boundary === "SIX" ? ball.boundary : undefined;
    if (boundary || ball.wicket || batterMilestone || teamMilestone) {
      celebration = {
        id: ball.id,
        boundary,
        batterId: ball.strikerPlayerId,
        wicket: ball.wicket ? { playerId: ball.wicketPlayerId, dismissal: ball.dismissalType } : undefined,
        hatTrickBowlerId: streak === 3 ? ball.bowlerPlayerId : undefined,
        batterMilestone,
        teamMilestone,
      };
    }
  });
  return celebration;
}
