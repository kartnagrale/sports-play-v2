package com.neml.badminton.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;

public class CricketDtos {
    public record PlayingXiRequest(@NotEmpty List<@NotNull UUID> playerIds, @NotNull UUID captainId,
                                   UUID wicketkeeperId, List<@NotNull UUID> wicketkeeperIds) {}
    public record TossRequest(@NotNull UUID winnerTeamId, @NotBlank @Pattern(regexp="BAT|BOWL") String decision) {}
    public record StartInningsRequest(@NotNull UUID battingTeamId, @NotNull UUID strikerPlayerId,
                                      @NotNull UUID nonStrikerPlayerId, @NotNull UUID bowlerPlayerId) {}
    public record DeliveryInput(@NotNull UUID strikerPlayerId, @NotNull UUID nonStrikerPlayerId,
                                @NotNull UUID bowlerPlayerId, UUID wicketPlayerId,
                                @Min(0) @Max(99) int batterRuns,
                                @Min(0) @Max(99) int wides, @Min(0) @Max(1) int noBalls,
                                @Min(0) @Max(99) int byes, @Min(0) @Max(99) int legByes,
                                @Min(0) @Max(99) int penaltyRuns, boolean wicket,
                                @Size(max=32) String dismissalType, UUID fielderPlayerId, UUID incomingPlayerId,
                                @Min(0) @Max(99) Integer completedRuns, @Pattern(regexp="FOUR|SIX") String boundary,
                                boolean crossedOnDismissal) {}
    public record DeliveryRequest(@NotBlank @Size(max=100) String idempotencyKey,
                                  @NotNull Long expectedInningsVersion, @NotNull @Valid DeliveryInput ball) {}
    public record BatterStatsDto(UUID playerId, int runs, int balls, int fours, int sixes, boolean out,
                                 String dismissal, Double strikeRate) {}
    public record BowlerStatsDto(UUID playerId, int runsConceded, int wickets, int legalBalls, String overs,
                                 int maidens, int wides, int noBalls, Double economy) {}
    public record DeliveryDto(UUID id, int sequence, UUID strikerPlayerId, UUID nonStrikerPlayerId,
                              UUID bowlerPlayerId, int batterRuns, int wides, int noBalls, int byes, int legByes,
                              int penaltyRuns, boolean wicket, String dismissalType, boolean legalBall, int totalRuns,
                              UUID wicketPlayerId, UUID fielderPlayerId, UUID incomingPlayerId,
                              Integer completedRuns, String boundary, boolean crossedOnDismissal) {}
    public record InningsDto(UUID id, Long version, int inningsNumber, UUID battingTeamId, int runs, int wickets,
                             int legalBalls, String overs, String status, Integer target, Double requiredRunRate,
                             UUID nextStrikerPlayerId, UUID nextNonStrikerPlayerId, UUID nextBowlerPlayerId,
                             List<UUID> eligibleBowlerIds, List<UUID> availableBatterIds, int ballsRemaining,
                             Double currentRunRate, boolean freeHit, List<BatterStatsDto> batters,
                             List<BowlerStatsDto> bowlers, List<DeliveryDto> deliveries) {}
    public record AwardDto(String category, UUID playerId, int runs, int balls, int wickets, int runsConceded,
                           int legalBalls) {}
    public record MatchStateDto(UUID matchId, UUID tossWinnerTeamId, String tossDecision, String resultText,
                                List<InningsDto> innings, Map<UUID, List<UUID>> playingSides, int oversPerInnings,
                                String status, UUID winnerTeamId, int resultRevision, boolean resultPending,
                                List<AwardDto> awards) {}
    public record TournamentStatsDto(List<BatterStatsDto> batting, List<BowlerStatsDto> bowling) {}
    public record ConfirmResultRequest(@NotNull Integer expectedResultRevision, Map<String, @NotNull UUID> awards) {}
    public record AdministrativeResultRequest(@NotBlank @Pattern(regexp="TEAM_WIN|TIE|NO_RESULT|ABANDONED") String outcome,
                                              UUID winnerTeamId, @NotBlank @Size(max=500) String reason) {}
    public record IncomingBatterRequest(@NotNull Long expectedInningsVersion, @NotNull UUID playerId) {}
    public record DeliveryCorrectionRequest(@NotNull Long expectedInningsVersion,
                                             @NotBlank @Size(max=500) String reason) {}
    public record ReplaceDeliveryRequest(@NotNull Long expectedInningsVersion, @NotBlank @Size(max=500) String reason,
                                          @NotNull @Valid DeliveryInput ball,
                                          Map<Integer, @Valid DeliveryInput> laterDeliveries,
                                          Integer discardFromSequence, boolean trimChaseAfterFinish,
                                          boolean restartLaterInnings) {}
    public record TargetOverrideRequest(@NotNull @Min(1) Integer targetRuns, @NotBlank @Size(max=500) String reason) {}
}
