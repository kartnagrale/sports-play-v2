package com.neml.badminton.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.neml.badminton.dto.CricketDtos.*;
import com.neml.badminton.entity.*;
import com.neml.badminton.repository.*;
import com.neml.badminton.websocket.AuctionBroadcaster;
import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CricketScoringService {
    private final ChampionshipRepository championships;
    private final MatchRepository matches;
    private final TeamRepository teams;
    private final PlayerRepository players;
    private final CricketConfigurationRepository configs;
    private final CricketMatchStateRepository states;
    private final CricketPlayingMemberRepository members;
    private final CricketInningsRepository innings;
    private final CricketDeliveryRepository deliveries;
    private final SquadConfirmationService squads;
    private final CompetitionService competition;
    private final ObjectMapper json;
    private final ConfigurationSectionService configurationSections;
    private final RosterQuotaRuleRepository quotaRules;
    private final AuctionBroadcaster broadcaster;

    @Transactional
    public void lockXi(UUID cid, UUID matchId, UUID teamId, PlayingXiRequest request, User actor) {
        Match match = lockedMatch(cid, matchId);
        Team team = team(cid, teamId);
        assertParticipant(match, team);
        if (match.getStatus() != MatchStatus.SCHEDULED)
            conflict("Playing sides must be locked before scoring starts");
        if (!xi(cid, match, teamId).isEmpty()) conflict("Playing XI is already locked");
        squads.assertTeamLocked(cid, teamId);
        CricketConfiguration rules = config(cid);
        if (request.playerIds().size() != rules.getPlayersPerSide()
                || new HashSet<>(request.playerIds()).size() != request.playerIds().size())
            bad("Playing XI must contain exactly " + rules.getPlayersPerSide() + " distinct players");
        Set<UUID> keepers = new LinkedHashSet<>();
        if (request.wicketkeeperId() != null) keepers.add(request.wicketkeeperId());
        if (request.wicketkeeperIds() != null) keepers.addAll(request.wicketkeeperIds());
        if (!request.playerIds().contains(request.captainId()) || !request.playerIds().containsAll(keepers))
            bad("Captain and wicketkeepers must be members of the playing XI");
        if (keepers.size() != rules.getRequiredWicketkeepers())
            bad("Playing XI must contain exactly " + rules.getRequiredWicketkeepers() + " wicketkeeper(s)");
        List<Player> selected = request.playerIds().stream()
                .map(id -> players.findByIdAndChampionshipId(id, cid).orElseThrow(() -> notFound("Player"))).toList();
        if (selected.stream().anyMatch(player -> player.getTeam() == null || !player.getTeam().getId().equals(teamId)
                || player.getStatus() != PlayerStatus.SOLD))
            bad("Select eligible players from the locked auction squad");
        validatePlayingSideQuotas(cid, selected);
        members.saveAll(selected.stream().map(player -> CricketPlayingMember.builder()
                .championship(match.getChampionship()).match(match).team(team).player(player)
                .captain(player.getId().equals(request.captainId())).wicketkeeper(keepers.contains(player.getId()))
                .lockedAt(Instant.now()).build()).toList());
        competition.recordResultAudit(match, actor, "CRICKET_PLAYING_SIDE_LOCKED",
                Map.of("teamId", teamId, "playerIds", request.playerIds(), "captainId", request.captainId(), "wicketkeeperIds", keepers));
        publish(match, true);
    }

    @Transactional
    public MatchStateDto toss(UUID cid, UUID matchId, TossRequest request, User actor) {
        Match match = lockedMatch(cid, matchId);
        if (match.getStatus() == MatchStatus.COMPLETED) conflict("This match is complete");
        CricketMatchState state = stateOrCreate(cid, match);
        if (state.getTossWinner() != null || !played(cid, match).isEmpty()) conflict("Toss is already recorded or play has begun");
        requirePlayingSides(cid, match, config(cid));
        Team winner = team(cid, request.winnerTeamId());
        assertParticipant(match, winner);
        state.setTossWinner(winner);
        state.setTossDecision(request.decision());
        competition.recordResultAudit(match, actor, "CRICKET_TOSS_RECORDED",
                Map.of("winnerTeamId", winner.getId(), "decision", request.decision()));
        return saveScore(match, state);
    }

    @Transactional
    public MatchStateDto startInnings(UUID cid, UUID matchId, StartInningsRequest request, User actor) {
        Match match = lockedMatch(cid, matchId);
        CricketConfiguration rules = config(cid);
        CricketMatchState state = stateOrCreate(cid, match);
        List<CricketInnings> played = played(cid, match);
        if (match.getStatus() == MatchStatus.COMPLETED || state.getOutcomeType() != null
                || played.stream().anyMatch(i -> i.getStatus() == CricketInningsStatus.LIVE)
                || played.size() >= 2 + 2 * rules.getMaximumSuperOvers())
            conflict("The next innings cannot start yet");
        if (played.size() >= 2 && !superOverDue(state)) conflict("A super over is not currently required");
        if (state.getTossWinner() == null && Boolean.TRUE.equals(rules.getTossRequired())) conflict("Record the toss first");
        requirePlayingSides(cid, match, rules);
        if (overs(match, rules) > rules.getPlayersPerSide() * rules.getMaximumOversPerBowler())
            conflict("The overs allocation exceeds the combined bowling limit of the playing XI");
        Team batting = team(cid, request.battingTeamId());
        assertParticipant(match, batting);
        if (played.isEmpty() && state.getTossWinner() != null) {
            UUID tossWinner = state.getTossWinner().getId();
            UUID expected = "BAT".equals(state.getTossDecision()) ? tossWinner : opponent(match, tossWinner);
            if (!expected.equals(batting.getId())) bad("First innings batting team must match the toss decision");
        }
        if (!played.isEmpty() && played.get(played.size() - 1).getBattingTeam().getId().equals(batting.getId()))
            bad("Consecutive innings must use the other batting team");
        if (request.strikerPlayerId().equals(request.nonStrikerPlayerId())
                || !xi(cid, match, batting.getId()).containsAll(List.of(request.strikerPlayerId(), request.nonStrikerPlayerId())))
            bad("Choose two different batters from the locked batting XI");
        if (!xi(cid, match, opponent(match, batting.getId())).contains(request.bowlerPlayerId()))
            bad("Choose an opening bowler from the locked fielding XI");
        int nextNumber = played.size() + 1;
        CricketInnings created = innings.findAllByChampionshipIdAndMatchIdOrderByInningsNumber(cid, matchId).stream()
                .filter(i -> i.getInningsNumber() == nextNumber).findFirst().orElseGet(() -> CricketInnings.builder()
                        .championship(match.getChampionship()).match(match).inningsNumber(nextNumber).build());
        created.setBattingTeam(batting);
        created.setStatus(CricketInningsStatus.LIVE);
        created.setStartedAt(Instant.now());
        created.setOpeningStrikerId(request.strikerPlayerId());
        created.setOpeningNonStrikerId(request.nonStrikerPlayerId());
        created.setOpeningBowlerId(request.bowlerPlayerId());
        innings.save(created);
        match.setStatus(MatchStatus.LIVE);
        state.setResultText(null);
        configurationSections.lock(cid, "SPORT_RULES", actor);
        competition.recordResultAudit(match, actor, "CRICKET_INNINGS_STARTED",
                Map.of("inningsId", created.getId(), "inningsNumber", created.getInningsNumber(), "battingTeamId", batting.getId()));
        return saveScore(match, state);
    }

    @Transactional
    public MatchStateDto delivery(UUID cid, UUID matchId, UUID inningsId, DeliveryRequest request, User actor) {
        Match match = lockedMatch(cid, matchId);
        CricketMatchState state = stateOrCreate(cid, match);
        Optional<CricketDelivery> duplicate = deliveries.findByChampionshipIdAndIdempotencyKey(cid, request.idempotencyKey());
        if (duplicate.isPresent()) {
            if (!duplicate.get().getInnings().getId().equals(inningsId)
                    || !duplicate.get().getInnings().getMatch().getId().equals(matchId))
                conflict("This delivery request ID was used in another innings");
            return dto(match, state);
        }
        CricketInnings current = matchInnings(cid, match, inningsId);
        if (current.getStatus() != CricketInningsStatus.LIVE || state.getOutcomeType() != null
                || match.getStatus() != MatchStatus.LIVE) conflict("Innings is not live");
        verifyVersion(current, request.expectedInningsVersion());
        CricketConfiguration rules = config(cid);
        List<CricketInnings> played = played(cid, match);
        Score score = score(current, rules, target(played, current));
        List<CricketDelivery> ledger = ledger(current);
        ledger.forEach(score::add);
        int sequence = deliveries.findTopByInningsIdOrderByDeliverySequenceDesc(inningsId)
                .map(d -> d.getDeliverySequence() + 1).orElse(1);
        CricketDelivery ball = CricketDelivery.builder().championship(match.getChampionship()).innings(current)
                .deliverySequence(sequence).idempotencyKey(request.idempotencyKey()).occurredAt(Instant.now()).build();
        if (score.awaitingIncomingBatter()) conflict("Select the incoming batter before scoring another delivery");
        validateBall(request.ball(), score, ledger, ball, false);
        deliveries.save(ball);
        score.add(ball);
        persistInnings(current, score);
        deriveResult(match, state, played, rules);
        return saveScore(match, state, false);
    }

    @Transactional
    public MatchStateDto selectIncomingBatter(UUID cid, UUID matchId, UUID inningsId, IncomingBatterRequest request) {
        Match match = lockedMatch(cid, matchId);
        CricketInnings current = matchInnings(cid, match, inningsId);
        if (current.getStatus() != CricketInningsStatus.LIVE || match.getStatus() != MatchStatus.LIVE)
            conflict("Innings is not live");
        verifyVersion(current, request.expectedInningsVersion());
        Score score = score(current, config(cid), target(played(cid, match), current));
        ledger(current).forEach(score::add);
        if (!score.awaitingIncomingBatter()) conflict("There is no wicket awaiting an incoming batter");
        if (!score.eligibleIncomingBatter(score.last, request.playerId())) bad("Choose an eligible incoming batter");
        score.last.setIncomingPlayerId(request.playerId());
        current.setScoreUpdatedAt(Instant.now());
        return saveScore(match, stateOrCreate(cid, match), false);
    }

    @Transactional
    public MatchStateDto resetLastOver(UUID cid, UUID matchId, UUID inningsId, DeliveryCorrectionRequest request, User actor) {
        return revise(cid, matchId, inningsId, null, request.expectedInningsVersion(),
                request.reason(), null, Map.of(), null, false, false, actor);
    }

    @Transactional
    public MatchStateDto correctDelivery(UUID cid, UUID matchId, UUID inningsId, UUID deliveryId,
                                        DeliveryCorrectionRequest request, User actor) {
        return revise(cid, matchId, inningsId, deliveryId, request.expectedInningsVersion(),
                request.reason(), null, Map.of(), null, false, false, actor);
    }

    @Transactional
    public MatchStateDto replaceDelivery(UUID cid, UUID matchId, UUID inningsId, UUID deliveryId,
                                         ReplaceDeliveryRequest request, User actor) {
        return revise(cid, matchId, inningsId, deliveryId, request.expectedInningsVersion(), request.reason(),
                request.ball(), request.laterDeliveries() == null ? Map.of() : request.laterDeliveries(),
                request.discardFromSequence(), request.trimChaseAfterFinish(), request.restartLaterInnings(), actor);
    }


    private MatchStateDto revise(UUID cid, UUID matchId, UUID inningsId, UUID deliveryId, Long version,
                                 String reason, DeliveryInput replacement, Map<Integer, DeliveryInput> later,
                                 Integer discardFrom, boolean trimChaseAfterFinish, boolean restartLaterInnings, User actor) {
        lockChampionship(cid);
        Match match = lockedMatch(cid, matchId);
        CricketInnings current = matchInnings(cid, match, inningsId);
        verifyVersion(current, version);
        CricketMatchState state = stateOrCreate(cid, match);
        List<CricketInnings> played = played(cid, match);
        List<CricketDelivery> ledger = ledger(current);
        boolean resetOver = deliveryId == null;
        if (resetOver && ledger.isEmpty()) conflict("There are no deliveries to reset");
        CricketDelivery original = resetOver ? ledger.get(lastOverStart(ledger))
                : ledger.stream().filter(d -> d.getId().equals(deliveryId)).findFirst()
                    .orElseThrow(() -> notFound("Active delivery"));
        int sequence = original.getDeliverySequence();
        if (replacement == null) {
            List<CricketInnings> following = played.subList(played.indexOf(current) + 1, played.size());
            if ((!resetOver && ledger.get(ledger.size() - 1) != original)
                    || following.stream().anyMatch(i -> !ledger(i).isEmpty()))
                conflict("Undo and reset apply to the latest scored innings. Open the ball log to correct an earlier delivery.");
            // Starting a subsequent innings without scoring a ball should not prevent an umpire reversal.
            restartLaterInnings = !following.isEmpty();
        }
        if (discardFrom != null && (discardFrom <= sequence
                || ledger.stream().noneMatch(d -> d.getDeliverySequence().equals(discardFrom))))
            bad("Choose a later delivery from this innings to replay");
        Set<Integer> laterSequences = ledger.stream().map(CricketDelivery::getDeliverySequence)
                .filter(number -> number > sequence && (discardFrom == null || number < discardFrom)).collect(Collectors.toSet());
        if (!laterSequences.containsAll(later.keySet())) bad("Later changes must refer to active deliveries after the selected ball");
        reopen(match, state);
        CricketConfiguration rules = config(cid);
        Score score = score(current, rules, target(played, current));
        List<CricketDelivery> reviewed = new ArrayList<>();
        List<DeliveryDto> before = new ArrayList<>();
        List<DeliveryDto> after = new ArrayList<>();
        for (CricketDelivery ball : ledger) {
            int number = ball.getDeliverySequence();
            if (number < sequence) {
                score.add(ball);
                reviewed.add(ball);
                continue;
            }
            before.add(deliveryDto(ball));
            ball.setCorrectedAt(Instant.now());
            ball.setCorrectedByUserId(actor == null ? null : actor.getId());
            ball.setCorrectionReason(reason.trim());
            if (replacement == null || discardFrom != null && number >= discardFrom) {
                ball.setVoided(true);
                continue;
            }
            DeliveryInput input = number == sequence ? replacement : later.get(number);
            if (input == null) {
                CricketDeliveryRules.Ends ends = score.ends();
                if (ends.striker() != null && ends.nonStriker() != null
                        && !Set.of(ends.striker(), ends.nonStriker()).equals(Set.of(ball.getStrikerPlayerId(), ball.getNonStrikerPlayerId())))
                    conflict("Delivery #" + number + ": the correction changed the batters at the crease. Review the later selection.");
                input = CricketDeliveryRules.asInput(ball,
                        ends.striker() == null ? ball.getStrikerPlayerId() : ends.striker(),
                        ends.nonStriker() == null ? ball.getNonStrikerPlayerId() : ends.nonStriker());
            }
            validateBall(input, score, reviewed, ball, true);
            score.add(ball);
            reviewed.add(ball);
            after.add(deliveryDto(ball));
        }
        persistInnings(current, score);
        int index = played.indexOf(current);
        if (restartLaterInnings) {
            for (CricketInnings laterInnings : played.subList(index + 1, played.size())) {
                for (CricketDelivery delivery : ledger(laterInnings)) {
                    before.add(deliveryDto(delivery));
                    voidDelivery(delivery, reason, actor);
                }
                laterInnings.setStatus(CricketInningsStatus.NOT_STARTED);
                laterInnings.setCompletedAt(null);
                laterInnings.setScoreUpdatedAt(Instant.now());
                laterInnings.setTargetOverride(null);
                laterInnings.setRuns(0);
                laterInnings.setWickets(0);
                laterInnings.setLegalBalls(0);
            }
            played = played.subList(0, index + 1);
        }
        if (index + 1 < played.size() && !score.finished())
            conflict("Replay later innings to reopen innings " + current.getInningsNumber() + ".");
        for (CricketInnings laterInnings : played.subList(index + 1, played.size())) {
            Score laterScore = score(laterInnings, rules, target(played, laterInnings));
            for (CricketDelivery ball : ledger(laterInnings)) {
                if (laterScore.finished()) {
                    if (!trimChaseAfterFinish || laterInnings.getInningsNumber() % 2 == 1)
                        conflict("The updated target ends innings " + laterInnings.getInningsNumber()
                                + " before delivery #" + ball.getDeliverySequence() + ". Review the chase ledger.");
                    before.add(deliveryDto(ball));
                    voidDelivery(ball, reason, actor);
                } else {
                    laterScore.add(ball);
                }
            }
            persistInnings(laterInnings, laterScore);
            if (laterInnings.getInningsNumber() % 2 == 0 && played.indexOf(laterInnings) < played.size() - 1
                    && (!laterScore.finished() || !Objects.equals(laterScore.target - 1, laterScore.runs)))
                conflict("Replay later innings because the corrected result conflicts with a later super over.");
        }
        if (current.getInningsNumber() % 2 == 0 && index + 1 < played.size()
                && (!score.finished() || !Objects.equals(score.target - 1, score.runs)))
            conflict("Replay later innings because the corrected result conflicts with a later super over.");
        deriveResult(match, state, played, rules);
        competition.recordResultAudit(match, actor, "CRICKET_DELIVERY_CORRECTED",
                Map.of("reason", reason.trim(), "before", before, "after", after, "resetLastOver", resetOver));
        return saveScore(match, state);
    }

    static int lastOverStart(List<CricketDelivery> ledger) {
        int legal = 0;
        int start = 0;
        for (int i = 0; i < ledger.size(); i++) {
            if (i > 0 && ledger.get(i - 1).getLegalBall() && legal % 6 == 0) start = i;
            if (ledger.get(i).getLegalBall()) legal++;
        }
        return start;
    }

    private void voidDelivery(CricketDelivery ball, String reason, User actor) {
        ball.setVoided(true);
        ball.setCorrectionReason(reason.trim());
        ball.setCorrectedAt(Instant.now());
        ball.setCorrectedByUserId(actor == null ? null : actor.getId());
    }

    private void validateBall(DeliveryInput input, Score score, List<CricketDelivery> prior, CricketDelivery ball, boolean replay) {
        String prefix = replay ? "Delivery #" + ball.getDeliverySequence() + ": " : "";
        String issue = score.finished() ? "the innings has already ended. Remove these later deliveries and rescore if needed."
                : CricketDeliveryRules.validate(input, Boolean.TRUE.equals(score.rules.getFreeHitEnabled()) && freeHitDue(prior), score.rules);
        if (issue != null) invalidBall(prefix, issue, replay);
        if (!score.batting.containsAll(List.of(input.strikerPlayerId(), input.nonStrikerPlayerId())))
            invalidBall(prefix, "choose batters from the locked XI", replay);
        CricketDeliveryRules.Ends ends = score.ends();
        if (ends.striker() != null && !ends.striker().equals(input.strikerPlayerId())
                || ends.nonStriker() != null && !ends.nonStriker().equals(input.nonStrikerPlayerId()))
            invalidBall(prefix, "batters do not match the end assignments from the previous delivery", replay);
        if (score.dismissed.contains(input.strikerPlayerId()) || score.dismissed.contains(input.nonStrikerPlayerId()))
            invalidBall(prefix, "a dismissed batter was selected. Select a batter who is still eligible.", replay);
        if (!score.eligibleBowlers().contains(input.bowlerPlayerId()))
            invalidBall(prefix, "select an eligible bowler for this over", replay);
        if (input.fielderPlayerId() != null && !score.fielding.contains(input.fielderPlayerId()))
            invalidBall(prefix, "select a fielder from the locked fielding XI", replay);
        CricketDeliveryRules.apply(ball, input, score.rules);
        boolean endsInnings = score.finished(score.runs + ball.getTotalRuns(),
                score.wickets + (ball.getWicket() ? 1 : 0), score.legal + (ball.getLegalBall() ? 1 : 0));
        if (ball.getWicket() && !endsInnings) {
            UUID incoming = ball.getIncomingPlayerId();
            if (incoming != null && !score.eligibleIncomingBatter(ball, incoming))
                invalidBall(prefix, "choose an eligible incoming batter", replay);
        }
        if (endsInnings) ball.setIncomingPlayerId(null);
    }

    private void invalidBall(String prefix, String message, boolean replay) {
        if (replay) conflict(prefix + message);
        bad(message);
    }

    @Transactional
    public MatchStateDto overrideTarget(UUID cid, UUID matchId, TargetOverrideRequest request, User actor) {
        Match match = lockedMatch(cid, matchId);
        CricketConfiguration rules = config(cid);
        if (!Boolean.TRUE.equals(rules.getAdministrativeTargetOverrideAllowed())) conflict("Target overrides are disabled");
        CricketMatchState state = stateOrCreate(cid, match);
        List<CricketInnings> played = played(cid, match);
        if (played.isEmpty()) conflict("A target can only be overridden during a chase");
        CricketInnings current = played.get(played.size() - 1);
        if (current.getInningsNumber() % 2 != 0 || current.getStatus() != CricketInningsStatus.LIVE)
            conflict("A target can only be overridden during a live chase");
        Integer before = target(played, current);
        current.setTargetOverride(request.targetRuns());
        Score score = score(current, rules, request.targetRuns());
        for (CricketDelivery ball : ledger(current)) {
            if (score.finished()) conflict("The new target would have ended the chase before delivery #" + ball.getDeliverySequence());
            score.add(ball);
        }
        persistInnings(current, score);
        deriveResult(match, state, played, rules);
        competition.recordResultAudit(match, actor, "CRICKET_TARGET_OVERRIDDEN",
                Map.of("before", before, "after", request.targetRuns(), "reason", request.reason()));
        return saveScore(match, state);
    }

    @Transactional
    public MatchStateDto administrativeResult(UUID cid, UUID matchId, AdministrativeResultRequest request, User actor) {
        lockChampionship(cid);
        Match match = lockedMatch(cid, matchId);
        CricketConfiguration rules = config(cid);
        if (!Boolean.TRUE.equals(rules.getAdministrativeResultOverrideAllowed())) conflict("Result overrides are disabled");
        String outcome = "ABANDONED".equals(request.outcome()) ? "NO_RESULT" : request.outcome();
        if ("NO_RESULT".equals(outcome) && !"ADMINISTRATIVE_NO_RESULT".equals(rules.getAbandonmentPolicy()))
            conflict("The configured abandonment policy does not allow a no-result decision");
        CricketMatchState state = stateOrCreate(cid, match);
        Team winner = null;
        if ("TEAM_WIN".equals(outcome)) {
            if (request.winnerTeamId() == null) bad("Select a winning team");
            winner = team(cid, request.winnerTeamId());
            assertParticipant(match, winner);
        }
        reopen(match, state);
        played(cid, match).stream().filter(i -> i.getStatus() == CricketInningsStatus.LIVE).forEach(i -> {
            i.setStatus(CricketInningsStatus.COMPLETED);
            i.setCompletedAt(Instant.now());
            i.setScoreUpdatedAt(Instant.now());
        });
        markResult(match, state, outcome, winner, switch (outcome) {
            case "NO_RESULT" -> "No result";
            case "TIE" -> "Match tied";
            default -> "Won by administrative decision";
        });
        competition.recordResultAudit(match, actor, "CRICKET_ADMINISTRATIVE_RESULT",
                Map.of("outcome", outcome, "reason", request.reason(), "winnerTeamId", winner == null ? "" : winner.getId()));
        return saveScore(match, state);
    }

    @Transactional
    public MatchStateDto confirmResult(UUID cid, UUID matchId, ConfirmResultRequest request, User actor) {
        lockChampionship(cid);
        Match match = lockedMatch(cid, matchId);
        CricketMatchState state = stateOrCreate(cid, match);
        if (match.getStatus() == MatchStatus.COMPLETED) return dto(match, state);
        if (state.getOutcomeType() == null) conflict("This match has no result to confirm");
        if (!Objects.equals(match.getResultRevision(), request.expectedResultRevision()))
            conflict("The result changed. Reload and review it before confirming.");
        if (match.getStageType() == CompetitionStageType.SEMI_FINAL && match.getWinnerTeam() == null)
            conflict("A semifinal needs a winning team before it can advance");
        Map<String, UUID> selected = new HashMap<>();
        awards(match, state, figures(played(cid, match))).forEach(award -> selected.put(award.category(), award.playerId()));
        if (request.awards() != null) selected.putAll(request.awards());
        if (!Set.of("BEST_BATTER", "BEST_BOWLER", "PLAYER_OF_THE_MATCH").containsAll(selected.keySet()))
            bad("Unknown award category");
        Set<UUID> eligible = new HashSet<>(xi(cid, match, match.getTeamA().getId()));
        eligible.addAll(xi(cid, match, match.getTeamB().getId()));
        if (!eligible.containsAll(selected.values())) bad("Awards must go to players in the match playing XIs");
        state.setBestBatterId(selected.get("BEST_BATTER"));
        state.setBestBowlerId(selected.get("BEST_BOWLER"));
        state.setPlayerOfMatchId(selected.get("PLAYER_OF_THE_MATCH"));
        var points = competition.configuration(cid);
        int neutral = "NO_RESULT".equals(state.getOutcomeType()) ? points.pointsPerNoResult() : points.pointsPerTie();
        match.setTeamAPoints(pointsFor(match, match.getTeamA(), points.pointsPerWin(), points.pointsPerLoss(), neutral));
        match.setTeamBPoints(pointsFor(match, match.getTeamB(), points.pointsPerWin(), points.pointsPerLoss(), neutral));
        match.setStatus(MatchStatus.COMPLETED);
        match.setResultRevision(match.getResultRevision() + 1);
        competition.recordResultAudit(match, actor, "CRICKET_RESULT_CONFIRMED", Map.of("awards", selected));
        competition.advanceAfterCompletion(cid, matchId, actor);
        return saveScore(match, state);
    }

    static int pointsFor(Match match, Team team, int win, int loss, int neutral) {
        if (match.getStageType() != CompetitionStageType.LEAGUE) return 0;
        return match.getWinnerTeam() == null ? neutral : match.getWinnerTeam().getId().equals(team.getId()) ? win : loss;
    }

    private void reopen(Match match, CricketMatchState state) {
        if (match.getStatus() != MatchStatus.COMPLETED) return;
        UUID cid = match.getChampionship().getId();
        if (match.getStageType() == CompetitionStageType.SEMI_FINAL && competition.hasDownstreamFixture(cid, match.getStageType()))
            conflict("The final already uses this semifinal result. Resolve the downstream fixture before reopening it.");
        competition.reopenAfterCorrection(cid, match.getId());
        state.setBestBatterId(null);
        state.setBestBowlerId(null);
        state.setPlayerOfMatchId(null);
    }


    private void deriveResult(Match match, CricketMatchState state, List<CricketInnings> played, CricketConfiguration rules) {
        state.setOutcomeType(null);
        state.setResultText(null);
        match.setWinnerTeam(null);
        match.setStatus(MatchStatus.LIVE);
        match.setTeamAPoints(0);
        match.setTeamBPoints(0);
        match.setResultRevision(match.getResultRevision() + 1);
        CricketInnings last = played.get(played.size() - 1);
        state.setSuperOverCount((int) played.stream().filter(i -> i.getInningsNumber() > 2
                && i.getInningsNumber() % 2 == 1 && i.getStatus() == CricketInningsStatus.COMPLETED).count());
        state.setTargetRuns(last.getInningsNumber() % 2 == 1
                ? (last.getStatus() == CricketInningsStatus.COMPLETED ? last.getRuns() + 1 : null)
                : target(played, last));
        if (last.getStatus() == CricketInningsStatus.LIVE || last.getInningsNumber() % 2 == 1) return;

        int par = target(played, last) - 1;
        boolean superOver = last.getInningsNumber() > 2;
        if (last.getRuns() > par) {
            int wickets = wicketLimit(last, rules) - last.getWickets();
            setResult(match, state, "TEAM_WIN", last.getBattingTeam(),
                    superOver ? "Won after super over" : "Won by " + margin(wickets, "wicket"));
        } else if (last.getRuns() < par) {
            Team defending = played.get(played.size() - 2).getBattingTeam();
            setResult(match, state, "TEAM_WIN", defending,
                    superOver ? "Won after super over" : "Won by " + margin(par - last.getRuns(), "run"));
        } else if ("SUPER_OVER".equals(rules.getTiePolicy()) && state.getSuperOverCount() < rules.getMaximumSuperOvers()) {
            state.setResultText("Match tied · super over required");
        } else if ("ADMINISTRATIVE".equals(rules.getTiePolicy())) {
            state.setResultText("Match tied · administrative decision required");
        } else {
            setResult(match, state, "TIE", null, "Match tied");
        }
    }

    private static String margin(int number, String unit) {
        return number + " " + unit + (number == 1 ? "" : "s");
    }

    private boolean superOverDue(CricketMatchState state) {
        return state.getResultText() != null && state.getResultText().contains("super over required");
    }

    private void markResult(Match match, CricketMatchState state, String outcome, Team winner, String result) {
        match.setStatus(MatchStatus.LIVE);
        match.setTeamAPoints(0);
        match.setTeamBPoints(0);
        match.setResultRevision(match.getResultRevision() + 1);
        setResult(match, state, outcome, winner, result);
    }

    private void setResult(Match match, CricketMatchState state, String outcome, Team winner, String result) {
        state.setOutcomeType(outcome);
        state.setResultText(result);
        match.setWinnerTeam(winner);
    }

    private void persistInnings(CricketInnings innings, Score score) {
        boolean complete = score.finished();
        innings.setRuns(score.runs);
        innings.setWickets(score.wickets);
        innings.setLegalBalls(score.legal);
        innings.setStatus(complete ? CricketInningsStatus.COMPLETED : CricketInningsStatus.LIVE);
        if (complete && innings.getCompletedAt() == null) innings.setCompletedAt(Instant.now());
        if (!complete) innings.setCompletedAt(null);
        innings.setScoreUpdatedAt(Instant.now());
    }

    private Score score(CricketInnings innings, CricketConfiguration rules, Integer target) {
        Match match = innings.getMatch();
        UUID cid = match.getChampionship().getId();
        UUID batting = innings.getBattingTeam().getId();
        return new Score(innings, rules, target, xi(cid, match, batting), xi(cid, match, opponent(match, batting)));
    }

    private static final class Score {
        final CricketInnings innings;
        final CricketConfiguration rules;
        final Integer target;
        final List<UUID> batting, fielding;
        final Set<UUID> dismissed = new HashSet<>();
        final Map<UUID, Integer> bowling = new HashMap<>();
        final int ballLimit, wicketLimit;
        CricketDelivery last;
        int runs, wickets, legal;

        Score(CricketInnings innings, CricketConfiguration rules, Integer target, List<UUID> batting, List<UUID> fielding) {
            this.innings = innings;
            this.rules = rules;
            this.target = target;
            this.batting = batting;
            this.fielding = fielding;
            ballLimit = innings.getInningsNumber() > 2 ? 6 : overs(innings.getMatch(), rules) * 6;
            wicketLimit = wicketLimit(innings, rules);
        }

        void add(CricketDelivery ball) {
            runs += ball.getTotalRuns();
            if (ball.getWicket() && ball.getWicketPlayerId() != null) {
                wickets++;
                dismissed.add(ball.getWicketPlayerId());
            }
            if (ball.getLegalBall()) {
                legal++;
                bowling.merge(ball.getBowlerPlayerId(), 1, Integer::sum);
            }
            last = ball;
        }

        CricketDeliveryRules.Ends ends() {
            if (last == null) return new CricketDeliveryRules.Ends(innings.getOpeningStrikerId(), innings.getOpeningNonStrikerId());
            return CricketDeliveryRules.nextEnds(last, legal);
        }

        boolean awaitingIncomingBatter() {
            return !finished() && last != null && last.getWicket() && last.getIncomingPlayerId() == null
                    && (ends().striker() == null || ends().nonStriker() == null);
        }

        boolean eligibleIncomingBatter(CricketDelivery wicket, UUID player) {
            return batting.contains(player) && !dismissed.contains(player)
                    && !player.equals(wicket.getStrikerPlayerId()) && !player.equals(wicket.getNonStrikerPlayerId());
        }

        UUID nextBowler() {
            if (last == null) return innings.getOpeningBowlerId();
            return last.getLegalBall() && legal % 6 == 0 ? null : last.getBowlerPlayerId();
        }

        List<UUID> eligibleBowlers() {
            UUID current = nextBowler();
            if (current != null) return List.of(current);
            return fielding.stream().filter(id -> (last == null || !id.equals(last.getBowlerPlayerId()))
                    && bowling.getOrDefault(id, 0) < rules.getMaximumOversPerBowler() * 6).toList();
        }

        boolean finished() {
            return finished(runs, wickets, legal);
        }

        boolean finished(int runs, int wickets, int legal) {
            return legal >= ballLimit || wickets >= wicketLimit || (target != null && runs >= target);
        }
    }

    private static int wicketLimit(CricketInnings innings, CricketConfiguration rules) {
        return innings.getInningsNumber() > 2 ? Math.min(2, rules.getPlayersPerSide() - 1) : rules.getPlayersPerSide() - 1;
    }

    private static int overs(Match match, CricketConfiguration rules) {
        return Optional.ofNullable(match.getCricketOvers()).orElse(rules.getOversPerInnings());
    }

    private Integer target(List<CricketInnings> played, CricketInnings current) {
        if (current.getInningsNumber() % 2 == 1) return null;
        if (current.getTargetOverride() != null) return current.getTargetOverride();
        return played.get(current.getInningsNumber() - 2).getRuns() + 1;
    }

    @org.springframework.transaction.annotation.Transactional(readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public MatchStateDto stateView(UUID cid, UUID matchId) {
        Match match = cricketMatch(matches.findByIdAndChampionshipId(matchId, cid).orElseThrow(() -> notFound("Match")));
        return dto(match, states.findByMatchIdAndChampionshipId(matchId, cid).orElse(null));
    }

    @org.springframework.transaction.annotation.Transactional(readOnly = true,
            isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public TournamentStatsDto tournamentStats(UUID cid) {
        config(cid);
        CricketFigures figures = new CricketFigures();
        Map<UUID, List<CricketDelivery>> ledgers = deliveries.finalizedLedger(cid).stream()
                .collect(Collectors.groupingBy(d -> d.getInnings().getId(), LinkedHashMap::new, Collectors.toList()));
        ledgers.values().forEach(ledger -> figures.addInnings(ledger, null, null));
        return new TournamentStatsDto(figures.batting(), figures.bowling());
    }

    private MatchStateDto saveScore(Match match, CricketMatchState state) {
        return saveScore(match, state, true);
    }

    private MatchStateDto saveScore(Match match, CricketMatchState state, boolean refreshTournament) {
        // Flush the innings version used by the optimistic write precondition before serializing it.
        innings.flush();
        MatchStateDto snapshot = dto(match, state);
        try {
            match.setScoreData(json.writeValueAsString(snapshot));
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("Could not save the cricket scorecard", error);
        }
        publish(match, refreshTournament);
        return snapshot;
    }

    private void publish(Match match, boolean refreshTournament) {
        broadcaster.broadcastMatch(match.getChampionship().getId(), "CRICKET_SCORE_UPDATED",
                Map.of("matchId", match.getId(), "status", match.getStatus(), "refreshTournament", refreshTournament));
    }

    private MatchStateDto dto(Match match, CricketMatchState state) {
        UUID cid = match.getChampionship().getId();
        CricketConfiguration rules = config(cid);
        List<CricketInnings> played = played(cid, match);
        CricketFigures combined = new CricketFigures();
        List<InningsDto> cards = new ArrayList<>();
        for (CricketInnings innings : played) {
            List<CricketDelivery> ledger = ledger(innings);
            cards.add(inningsDto(innings, rules, target(played, innings), ledger));
            combined.addInnings(ledger, innings.getOpeningStrikerId(), innings.getOpeningNonStrikerId());
        }
        boolean pending = state != null && state.getOutcomeType() != null && match.getStatus() != MatchStatus.COMPLETED;
        return new MatchStateDto(match.getId(), state == null || state.getTossWinner() == null ? null : state.getTossWinner().getId(),
                state == null ? null : state.getTossDecision(), state == null ? null : state.getResultText(), cards,
                Map.of(match.getTeamA().getId(), xi(cid, match, match.getTeamA().getId()),
                       match.getTeamB().getId(), xi(cid, match, match.getTeamB().getId())),
                overs(match, rules), match.getStatus().name(), match.getWinnerTeam() == null ? null : match.getWinnerTeam().getId(),
                match.getResultRevision(), pending, state == null ? List.of() : awards(match, state, combined));
    }

    private CricketFigures figures(List<CricketInnings> played) {
        CricketFigures figures = new CricketFigures();
        played.forEach(i -> figures.addInnings(ledger(i), i.getOpeningStrikerId(), i.getOpeningNonStrikerId()));
        return figures;
    }

    private List<AwardDto> awards(Match match, CricketMatchState state, CricketFigures figures) {
        if (state.getOutcomeType() == null && match.getStatus() != MatchStatus.COMPLETED) return List.of();
        return figures.awards(new CricketFigures.CricketMatchStateView(match.getStatus() == MatchStatus.COMPLETED,
                state.getBestBatterId(), state.getBestBowlerId(), state.getPlayerOfMatchId()));
    }

    private InningsDto inningsDto(CricketInnings innings, CricketConfiguration rules, Integer target, List<CricketDelivery> ledger) {
        Score score = score(innings, rules, target);
        ledger.forEach(score::add);
        CricketFigures figures = new CricketFigures();
        figures.addInnings(ledger, innings.getOpeningStrikerId(), innings.getOpeningNonStrikerId());
        int remaining = Math.max(0, score.ballLimit - innings.getLegalBalls());
        boolean live = innings.getStatus() == CricketInningsStatus.LIVE;
        Double required = live && target != null ? CricketFigures.rate(Math.max(0, target - innings.getRuns()), 6, remaining) : null;
        CricketDeliveryRules.Ends ends = score.ends();
        List<UUID> batterOptions = score.batting.stream().filter(id -> !score.dismissed.contains(id)).toList();
        return new InningsDto(innings.getId(), innings.getVersion(), innings.getInningsNumber(), innings.getBattingTeam().getId(),
                innings.getRuns(), innings.getWickets(), innings.getLegalBalls(), formatOvers(innings.getLegalBalls()),
                innings.getStatus().name(), target, required, ends.striker(), ends.nonStriker(), score.nextBowler(),
                live ? score.eligibleBowlers() : List.of(), batterOptions, remaining,
                CricketFigures.rate(innings.getRuns(), 6, innings.getLegalBalls()),
                live && Boolean.TRUE.equals(rules.getFreeHitEnabled()) && freeHitDue(ledger),
                figures.batting(), figures.bowling(), ledger.stream().map(this::deliveryDto).toList());
    }

    private DeliveryDto deliveryDto(CricketDelivery ball) {
        return new DeliveryDto(ball.getId(), ball.getDeliverySequence(), ball.getStrikerPlayerId(), ball.getNonStrikerPlayerId(),
                ball.getBowlerPlayerId(), ball.getBatterRuns(), CricketDeliveryRules.wideRuns(ball),
                CricketDeliveryRules.noBallRuns(ball), ball.getByes(), ball.getLegByes(), ball.getPenaltyRuns(), ball.getWicket(),
                ball.getDismissalType(), ball.getLegalBall(), ball.getTotalRuns(), ball.getWicketPlayerId(), ball.getFielderPlayerId(),
                ball.getIncomingPlayerId(), ball.getCompletedRuns(), ball.getBoundary(), ball.isCrossedOnDismissal());
    }

    static boolean freeHitDue(List<CricketDelivery> deliveries) {
        for (int index = deliveries.size() - 1; index >= 0; index--) {
            CricketDelivery ball = deliveries.get(index);
            if (ball.getNoBalls() > 0) return true;
            if (ball.getLegalBall()) return false;
        }
        return false;
    }

    private List<CricketInnings> played(UUID cid, Match match) {
        return innings.findAllByChampionshipIdAndMatchIdOrderByInningsNumber(cid, match.getId()).stream()
                .filter(i -> i.getStatus() != CricketInningsStatus.NOT_STARTED).toList();
    }

    private List<CricketDelivery> ledger(CricketInnings innings) {
        return deliveries.findAllByChampionshipIdAndInningsIdAndVoidedFalseOrderByDeliverySequence(
                innings.getChampionship().getId(), innings.getId());
    }

    private CricketInnings matchInnings(UUID cid, Match match, UUID id) {
        return played(cid, match).stream().filter(i -> i.getId().equals(id)).findFirst().orElseThrow(() -> notFound("Innings"));
    }

    private List<UUID> xi(UUID cid, Match match, UUID teamId) {
        return members.findAllByChampionshipIdAndMatchIdAndTeamId(cid, match.getId(), teamId).stream()
                .map(member -> member.getPlayer().getId()).toList();
    }

    private void requirePlayingSides(UUID cid, Match match, CricketConfiguration rules) {
        if (members.countByChampionshipIdAndMatchId(cid, match.getId()) != 2L * rules.getPlayersPerSide())
            conflict("Both playing XIs must be locked first");
    }

    private void validatePlayingSideQuotas(UUID cid, List<Player> selected) {
        List<String> errors = new ArrayList<>();
        for (RosterQuotaRule quota : quotaRules.findAllByChampionshipIdAndEnabledTrue(cid)) {
            if (!"PLAYING_SIDE".equalsIgnoreCase(quota.getAppliesTo())) continue;
            long count = switch (quota.getCategoryType().toUpperCase(Locale.ROOT)) {
                case "GENDER" -> selected.stream().filter(p -> p.getGender().name().equalsIgnoreCase(quota.getCategoryValue())).count();
                case "SKILL_LEVEL", "PLAYER_CATEGORY" -> selected.stream().filter(p -> p.getSkillLevel() != null
                        && p.getSkillLevel().equalsIgnoreCase(quota.getCategoryValue())).count();
                default -> 0;
            };
            if (quota.getMinimumCount() != null && count < quota.getMinimumCount()
                    || quota.getMaximumCount() != null && count > quota.getMaximumCount()) {
                String message = quota.getValidationMessage();
                errors.add(message == null || message.isBlank() ? quota.getRuleCode() + " playing-side quota is not satisfied" : message);
            }
        }
        if (!errors.isEmpty()) bad(String.join("; ", errors));
    }

    static boolean isLegal(int wides, int noBalls) { return wides == 0 && noBalls == 0; }

    static int deliveryRuns(int batter, int wides, int noBalls, int byes, int legByes, int penalties) {
        return batter + wides + noBalls + byes + legByes + penalties;
    }

    static String formatOvers(int legalBalls) { return legalBalls / 6 + "." + legalBalls % 6; }

    private CricketMatchState stateOrCreate(UUID cid, Match match) {
        return states.findByMatchIdAndChampionshipId(match.getId(), cid).orElseGet(() -> states.save(CricketMatchState.builder()
                .championship(match.getChampionship()).match(match).build()));
    }

    private CricketConfiguration config(UUID cid) {
        return configs.findFirstByChampionshipIdOrderByConfigurationVersionDesc(cid)
                .orElseThrow(() -> notFound("Cricket configuration"));
    }

    private void lockChampionship(UUID id) {
        championships.findByIdForUpdate(id).orElseThrow(() -> notFound("Championship"));
    }

    private Match lockedMatch(UUID cid, UUID id) {
        return cricketMatch(matches.findByIdAndChampionshipIdForUpdate(id, cid).orElseThrow(() -> notFound("Match")));
    }

    private Match cricketMatch(Match match) {
        if (!"CRICKET".equalsIgnoreCase(match.getChampionship().getSportType())) bad("This match is not a cricket fixture");
        return match;
    }

    private Team team(UUID cid, UUID id) {
        return teams.findByIdAndChampionshipId(id, cid).orElseThrow(() -> notFound("Team"));
    }

    private void assertParticipant(Match match, Team team) {
        if (!match.getTeamA().getId().equals(team.getId()) && !match.getTeamB().getId().equals(team.getId()))
            bad("Team does not participate in this match");
    }

    private UUID opponent(Match match, UUID team) {
        return match.getTeamA().getId().equals(team) ? match.getTeamB().getId() : match.getTeamA().getId();
    }

    private void verifyVersion(CricketInnings innings, Long expected) {
        if (!Objects.equals(innings.getVersion(), expected))
            conflict("The score changed in another session. Reload the innings before recording a delivery.");
    }

    private void bad(String message) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private void conflict(String message) { throw new ResponseStatusException(HttpStatus.CONFLICT, message); }
    private ResponseStatusException notFound(String value) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, value + " not found");
    }
}
