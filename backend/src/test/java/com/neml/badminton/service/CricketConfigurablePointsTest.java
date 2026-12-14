package com.neml.badminton.service;

import com.neml.badminton.entity.CompetitionStageType;
import com.neml.badminton.entity.Match;
import com.neml.badminton.entity.Team;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class CricketConfigurablePointsTest {
    private final Team teamA = Team.builder().id(UUID.randomUUID()).build();
    private final Team teamB = Team.builder().id(UUID.randomUUID()).build();
    private final Match match = Match.builder().stageType(CompetitionStageType.LEAGUE)
            .teamA(teamA).teamB(teamB).build();

    @Test void usesConfiguredPointsForTheWinnerAndLoser() {
        match.setWinnerTeam(teamB);
        assertThat(CricketScoringService.pointsFor(match, teamA, 3, 1, 2)).isEqualTo(1);
        assertThat(CricketScoringService.pointsFor(match, teamB, 3, 1, 2)).isEqualTo(3);
    }

    @Test void usesConfiguredNeutralPointsForBothTeams() {
        assertThat(CricketScoringService.pointsFor(match, teamA, 2, 0, 1)).isEqualTo(1);
        assertThat(CricketScoringService.pointsFor(match, teamB, 2, 0, 1)).isEqualTo(1);
    }
}
