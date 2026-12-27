package com.neml.badminton.service;

import com.neml.badminton.dto.CricketDtos.DeliveryInput;
import com.neml.badminton.entity.CricketConfiguration;
import com.neml.badminton.entity.CricketDelivery;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class CricketDeliveryRulesTest {
    private final UUID batter = UUID.randomUUID(), partner = UUID.randomUUID(), bowler = UUID.randomUUID();
    private final CricketConfiguration rules = CricketConfiguration.builder().build();

    @Test void recordsTheRequestedOverWithSixLegalBallsAndElevenConceded() {
        int[][] runs = {
                {0,0,0,0}, {1,0,0,0}, {0,3,0,0}, {4,0,1,0},
                {2,0,0,0}, {0,0,0,0}, {0,0,0,1}, {0,0,0,0}
        };
        var ledger = new ArrayList<CricketDelivery>();
        var ends = new CricketDeliveryRules.Ends(batter, partner);
        int legal = 0;
        for (int[] row : runs) {
            var input = new DeliveryInput(ends.striker(), ends.nonStriker(), bowler, null,
                    row[0], row[1], row[2], 0, row[3], 0, false, null, null, null,
                    null, row[0] == 4 ? "FOUR" : null, false);
            assertThat(CricketDeliveryRules.validate(input, CricketScoringService.freeHitDue(ledger), rules)).isNull();
            CricketDelivery delivery = new CricketDelivery();
            CricketDeliveryRules.apply(delivery, input, rules);
            ledger.add(delivery);
            if (delivery.getLegalBall()) legal++;
            ends = CricketDeliveryRules.nextEnds(delivery, legal);
        }
        CricketFigures figures = new CricketFigures();
        figures.addInnings(ledger, batter, partner);

        assertThat(ledger.stream().mapToInt(CricketDelivery::getTotalRuns).sum()).isEqualTo(12);
        assertThat(legal).isEqualTo(6);
        assertThat(CricketScoringService.formatOvers(legal)).isEqualTo("1.0");
        assertThat(ledger).noneMatch(CricketDelivery::getWicket);
        assertThat(figures.batting().stream().mapToInt(line -> line.runs()).sum()).isEqualTo(7);
        assertThat(figures.batting().stream().mapToInt(line -> line.balls()).sum()).isEqualTo(7);
        assertThat(figures.bowling().get(0).runsConceded()).isEqualTo(11);
        assertThat(figures.bowling().get(0).wides()).isEqualTo(3);
        assertThat(figures.bowling().get(0).noBalls()).isEqualTo(1);
        assertThat(ledger.get(2).getStrikerPlayerId()).isEqualTo(ledger.get(3).getStrikerPlayerId());
        assertThat(ledger.get(3).getStrikerPlayerId()).isEqualTo(ledger.get(4).getStrikerPlayerId());
    }

    @Test void resetOverIncludesExtrasAndUsesTheLastCompletedOverWhenNoNewBallWasBowled() {
        var ledger = new ArrayList<CricketDelivery>();
        for (int i = 0; i < 7; i++) {
            ledger.add(CricketDelivery.builder().legalBall(i != 1).build());
        }
        assertThat(CricketScoringService.lastOverStart(ledger)).isZero();

        ledger.add(CricketDelivery.builder().legalBall(false).build());
        ledger.add(CricketDelivery.builder().legalBall(true).build());
        assertThat(CricketScoringService.lastOverStart(ledger)).isEqualTo(7);
    }

    @Test void sixthBallWicketLeavesTheIncomingBatterAtTheNonStrikerEnd() {
        var wicket = CricketDelivery.builder().strikerPlayerId(batter).nonStrikerPlayerId(partner)
                .wicket(true).wicketPlayerId(batter).dismissalType("BOWLED")
                .legalBall(true).completedRuns(0).build();
        assertThat(CricketDeliveryRules.nextEnds(wicket, 6))
                .isEqualTo(new CricketDeliveryRules.Ends(partner, null));

        UUID incoming = UUID.randomUUID();
        wicket.setIncomingPlayerId(incoming);
        assertThat(CricketDeliveryRules.nextEnds(wicket, 6))
                .isEqualTo(new CricketDeliveryRules.Ends(partner, incoming));
    }

    @Test void aPenaltyAloneKeepsTheBattersAtTheirEndsEvenWithConfiguredExtraValues() {
        rules.setWideBallRuns(3);
        rules.setNoBallRuns(3);
        for (int[] extras : new int[][]{{3,0,0}, {0,1,0}, {0,0,5}}) {
            CricketDelivery delivery = new CricketDelivery();
            CricketDeliveryRules.apply(delivery, new DeliveryInput(batter, partner, bowler, null,
                    0, extras[0], extras[1], 0, 0, extras[2], false, null, null, null, null, null, false), rules);
            assertThat(CricketDeliveryRules.nextEnds(delivery, 1)).isEqualTo(new CricketDeliveryRules.Ends(batter, partner));
        }
    }

    @Test void aWideRunOutCreditsTheCompletedRunAndUsesTheEndWhereTheBatterWasDismissed() {
        UUID incoming = UUID.randomUUID();
        var input = new DeliveryInput(batter, partner, bowler, partner, 0, 2, 0, 0, 0, 0,
                true, "RUN_OUT", bowler, incoming, 1, null, false);
        assertThat(CricketDeliveryRules.validate(input, true, rules)).isNull();
        CricketDelivery delivery = new CricketDelivery();
        CricketDeliveryRules.apply(delivery, input, rules);

        assertThat(delivery.getLegalBall()).isFalse();
        assertThat(CricketDeliveryRules.creditedWicket(delivery)).isFalse();
        assertThat(CricketDeliveryRules.nextEnds(delivery, 1)).isEqualTo(new CricketDeliveryRules.Ends(incoming, batter));
    }
}
