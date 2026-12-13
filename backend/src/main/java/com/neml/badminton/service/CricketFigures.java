package com.neml.badminton.service;

import com.neml.badminton.dto.CricketDtos.*;
import com.neml.badminton.entity.CricketDelivery;
import java.util.*;

final class CricketFigures {
    private final Map<UUID, Batting> batters = new LinkedHashMap<>();
    private final Map<UUID, Bowling> bowlers = new LinkedHashMap<>();

    private static final class Batting {
        int runs, balls, fours, sixes;
        String dismissal;
    }

    private static final class Bowling {
        int runs, wickets, balls, maidens, wides, noBalls;
    }

    void addInnings(List<CricketDelivery> ledger, UUID opener, UUID partner) {
        if (opener != null) batters.computeIfAbsent(opener, key -> new Batting());
        if (partner != null) batters.computeIfAbsent(partner, key -> new Batting());
        UUID overBowler = null;
        boolean sharedOver = false;
        int legal = 0, overRuns = 0;
        for (CricketDelivery ball : ledger) {
            Batting batting = batters.computeIfAbsent(ball.getStrikerPlayerId(), key -> new Batting());
            batters.computeIfAbsent(ball.getNonStrikerPlayerId(), key -> new Batting());
            batting.runs += ball.getBatterRuns();
            if (ball.getWides() == 0) batting.balls++;
            if ("FOUR".equals(ball.getBoundary()) || ball.getCompletedRuns() == null && ball.getBatterRuns() == 4) batting.fours++;
            if ("SIX".equals(ball.getBoundary()) || ball.getCompletedRuns() == null && ball.getBatterRuns() == 6) batting.sixes++;
            if (ball.getWicketPlayerId() != null && ball.getWicket())
                batters.computeIfAbsent(ball.getWicketPlayerId(), key -> new Batting()).dismissal = ball.getDismissalType();
            Bowling bowling = bowlers.computeIfAbsent(ball.getBowlerPlayerId(), key -> new Bowling());
            int conceded = CricketDeliveryRules.conceded(ball);
            bowling.runs += conceded;
            bowling.wides += CricketDeliveryRules.wideRuns(ball);
            bowling.noBalls += CricketDeliveryRules.noBallRuns(ball);
            if (CricketDeliveryRules.creditedWicket(ball)) bowling.wickets++;
            overRuns += conceded;
            if (overBowler == null) overBowler = ball.getBowlerPlayerId();
            else if (!overBowler.equals(ball.getBowlerPlayerId())) sharedOver = true;
            if (ball.getLegalBall()) {
                bowling.balls++;
                if (++legal % 6 == 0) {
                    if (overRuns == 0 && !sharedOver) bowling.maidens++;
                    overBowler = null;
                    sharedOver = false;
                    overRuns = 0;
                }
            }
        }
    }

    List<BatterStatsDto> batting() {
        return batters.entrySet().stream().map(entry -> {
            Batting b = entry.getValue();
            return new BatterStatsDto(entry.getKey(), b.runs, b.balls, b.fours, b.sixes, b.dismissal != null,
                    b.dismissal, rate(b.runs, 100, b.balls));
        }).toList();
    }

    List<BowlerStatsDto> bowling() {
        return bowlers.entrySet().stream().map(entry -> {
            Bowling b = entry.getValue();
            return new BowlerStatsDto(entry.getKey(), b.runs, b.wickets, b.balls,
                    CricketScoringService.formatOvers(b.balls), b.maidens, b.wides, b.noBalls, rate(b.runs, 6, b.balls));
        }).toList();
    }

    List<AwardDto> awards(CricketMatchStateView selections) {
        Comparator<UUID> battingOrder = Comparator.<UUID>comparingInt(id -> batters.get(id).runs).reversed()
                .thenComparingInt(id -> batters.get(id).balls).thenComparing(Comparator.naturalOrder());
        Comparator<UUID> bowlingOrder = Comparator.<UUID>comparingInt(id -> bowlers.get(id).wickets).reversed()
                .thenComparingInt(id -> bowlers.get(id).runs).thenComparing(Comparator.naturalOrder());
        Set<UUID> involved = new HashSet<>(batters.keySet());
        involved.addAll(bowlers.keySet());
        UUID batter = batters.keySet().stream().filter(id -> batters.get(id).balls > 0).min(battingOrder).orElse(null);
        UUID bowler = bowlers.keySet().stream().min(bowlingOrder).orElse(null);
        UUID player = involved.stream().min(Comparator.<UUID>comparingInt(id ->
                batters.getOrDefault(id, new Batting()).runs + 20 * bowlers.getOrDefault(id, new Bowling()).wickets)
                .reversed().thenComparing(Comparator.naturalOrder())).orElse(null);
        List<AwardDto> awards = new ArrayList<>();
        addAward(awards, "BEST_BATTER", selections.batter(), batter, selections.confirmed());
        addAward(awards, "BEST_BOWLER", selections.bowler(), bowler, selections.confirmed());
        addAward(awards, "PLAYER_OF_THE_MATCH", selections.player(), player, selections.confirmed());
        return awards;
    }

    private void addAward(List<AwardDto> awards, String category, UUID selected, UUID suggestion, boolean confirmed) {
        UUID id = confirmed ? selected : suggestion;
        if (id == null) return;
        Batting bat = batters.getOrDefault(id, new Batting());
        Bowling bowl = bowlers.getOrDefault(id, new Bowling());
        awards.add(new AwardDto(category, id, bat.runs, bat.balls, bowl.wickets, bowl.runs, bowl.balls));
    }

    record CricketMatchStateView(boolean confirmed, UUID batter, UUID bowler, UUID player) {}

    static Double rate(int runs, int multiplier, int balls) {
        return balls == 0 ? null : runs * (double) multiplier / balls;
    }
}
