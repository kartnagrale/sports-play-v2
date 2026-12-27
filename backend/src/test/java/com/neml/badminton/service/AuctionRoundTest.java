package com.neml.badminton.service;

import com.neml.badminton.entity.Bid;
import com.neml.badminton.entity.Team;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class AuctionRoundTest {
    private static final UUID A = new UUID(0, 1);
    private static final UUID B = new UUID(0, 2);
    private static final UUID C = new UUID(0, 3);
    private static final UUID D = new UUID(0, 4);
    private static final Map<UUID, BigDecimal> LIMITS = Map.of(A, money(200), B, money(200), C, money(200), D, money(200));

    @Test void openingIsAvailableToAllAndOnlyTheCurrentLeaderIsBlocked() {
        assertThat(round(List.of()).eligibleLimits()).containsOnlyKeys(A, B, C, D);

        Bid first = bid(A, 100);
        assertThat(round(List.of(first)).eligibleLimits()).containsOnlyKeys(B, C, D);

        Bid second = bid(B, 125);
        AuctionRound afterOutbid = round(List.of(second, first));
        assertThat(afterOutbid.minimum()).isEqualByComparingTo("150");
        assertThat(afterOutbid.eligibleLimits()).containsOnlyKeys(A, C, D);

        assertThat(round(List.of(bid(A, 150), second, first)).eligibleLimits()).containsOnlyKeys(B, C, D);
    }

    @Test void budgetStillAppliesWhenBiddingReopensForAPreviousLeader() {
        AuctionRound round = AuctionRound.calculate(money(100), money(25), money(200),
                Map.of(A, money(125), B, money(200), C, money(200)), List.of(bid(B, 125), bid(A, 100)), Set.of());
        assertThat(round.eligibleLimits()).containsOnlyKeys(C);
    }

    @Test void capCanBeMatchedInAnyOrderAndOnlyOncePerTeam() {
        Bid first = bid(A, 200);
        Bid second = bid(D, 200);
        assertThat(round(List.of(first)).eligibleLimits()).containsOnlyKeys(B, C, D);
        AuctionRound tied = round(List.of(second, first));
        assertThat(tied.tied()).isTrue();
        assertThat(tied.eligibleLimits()).containsOnlyKeys(B, C);

        AuctionRound complete = AuctionRound.calculate(money(100), money(25), money(200), LIMITS,
                List.of(bid(C, 200), second, first), Set.of(B));
        assertThat(complete.eligibleLimits()).isEmpty();
        assertThat(complete.maximumBids()).extracting(b -> b.getTeam().getId()).containsExactlyInAnyOrder(A, C, D);
    }

    private static AuctionRound round(List<Bid> bids) {
        return AuctionRound.calculate(money(100), money(25), money(200), LIMITS, bids, Set.of());
    }

    private static Bid bid(UUID team, int amount) {
        return Bid.builder().team(Team.builder().id(team).build()).amount(money(amount)).build();
    }

    private static BigDecimal money(int value) {
        return BigDecimal.valueOf(value);
    }
}
