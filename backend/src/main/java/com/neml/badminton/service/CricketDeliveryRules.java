package com.neml.badminton.service;

import com.neml.badminton.dto.CricketDtos.DeliveryInput;
import com.neml.badminton.entity.*;
import java.util.*;

final class CricketDeliveryRules {
    private static final Set<String> BOWLER_WICKETS = Set.of("BOWLED", "CAUGHT", "LBW", "STUMPED", "HIT_WICKET");
    private static final Set<String> NO_BALL_WICKETS = Set.of("RUN_OUT", "HIT_BALL_TWICE", "OBSTRUCTING_THE_FIELD");
    private static final Set<String> WIDE_WICKETS = Set.of("RUN_OUT", "STUMPED", "HIT_WICKET", "OBSTRUCTING_THE_FIELD");

    record Ends(UUID striker, UUID nonStriker) {}

    static Ends nextEnds(CricketDelivery ball, int legalBalls) {
        boolean changeEnds = (completedRuns(ball) & 1) == 1;
        if (ball.getWicket()) {
            String dismissal = ball.getDismissalType();
            if ("RUN_OUT".equals(dismissal) || "OBSTRUCTING_THE_FIELD".equals(dismissal)) {
                changeEnds ^= ball.isCrossedOnDismissal();
            } else {
                changeEnds = false;
            }
        }
        UUID striker = ball.getStrikerPlayerId();
        UUID nonStriker = ball.getNonStrikerPlayerId();
        if (ball.getWicket()) {
            if (Objects.equals(striker, ball.getWicketPlayerId())) striker = ball.getIncomingPlayerId();
            if (Objects.equals(nonStriker, ball.getWicketPlayerId())) nonStriker = ball.getIncomingPlayerId();
        }
        changeEnds ^= ball.getLegalBall() && legalBalls % 6 == 0;
        return changeEnds ? new Ends(nonStriker, striker) : new Ends(striker, nonStriker);
    }

    static int completedRuns(CricketDelivery ball) {
        if (ball.getCompletedRuns() != null) return ball.getCompletedRuns();
        // Old deliveries stored calls in wides/noBalls and never distinguished boundaries.
        return ball.getBatterRuns() + ball.getByes() + ball.getLegByes();
    }

    static int wideRuns(CricketDelivery ball) {
        if (ball.getWides() == 0) return 0;
        return ball.getTotalRuns() - ball.getPenaltyRuns() - ball.getBatterRuns() - ball.getByes() - ball.getLegByes();
    }

    static int noBallRuns(CricketDelivery ball) {
        if (ball.getNoBalls() == 0) return 0;
        return ball.getTotalRuns() - ball.getPenaltyRuns() - ball.getBatterRuns() - ball.getByes() - ball.getLegByes();
    }

    static int conceded(CricketDelivery ball) {
        return ball.getTotalRuns() - ball.getByes() - ball.getLegByes() - ball.getPenaltyRuns();
    }

    static boolean creditedWicket(CricketDelivery ball) {
        return ball.getWicket() && ball.getDismissalType() != null
                && BOWLER_WICKETS.contains(ball.getDismissalType().toUpperCase(Locale.ROOT));
    }

    static String validate(DeliveryInput input, boolean freeHit, CricketConfiguration rules) {
        if (input.strikerPlayerId().equals(input.nonStrikerPlayerId())) return "Choose two different batters";
        if (input.wides() > 0 && (input.batterRuns() + input.noBalls() + input.byes() + input.legByes() > 0))
            return "A wide cannot be combined with bat runs or another type of extra";
        if (input.wides() > 0 && input.wides() < rules.getWideBallRuns()) return "Enter the configured wide penalty";
        if ((input.byes() > 0 && input.legByes() > 0) ||
                (input.batterRuns() > 0 && input.byes() + input.legByes() > 0))
            return "Use only one of bat runs, byes or leg byes";
        if (input.boundary() != null && input.batterRuns() < (input.boundary().equals("FOUR") ? 4 : 6))
            return "A batting boundary must include its boundary allowance";
        int physicalRuns = input.batterRuns() + input.byes() + input.legByes()
                + (input.wides() == 0 ? 0 : input.wides() - rules.getWideBallRuns());
        if (input.completedRuns() != null && input.completedRuns() > physicalRuns)
            return "Completed runs cannot exceed the runs in play";
        if (!input.wicket()) return null;
        String type = input.dismissalType();
        if (type == null || (!BOWLER_WICKETS.contains(type) && !NO_BALL_WICKETS.contains(type)))
            return "Select an eligible dismissal type";
        if ((freeHit || input.noBalls() > 0) && !NO_BALL_WICKETS.contains(type))
            return "This dismissal is unavailable on a no-ball or free hit";
        if (input.wides() > 0 && !WIDE_WICKETS.contains(type)) return "This dismissal is unavailable on a wide";
        boolean eitherBatter = Set.of("RUN_OUT", "OBSTRUCTING_THE_FIELD").contains(type);
        if (!Objects.equals(input.wicketPlayerId(), input.strikerPlayerId())
                && !(eitherBatter && Objects.equals(input.wicketPlayerId(), input.nonStrikerPlayerId())))
            return "Select the dismissed batter at the crease";
        if (!eitherBatter && physicalRuns > 0) return "Only penalty runs can count on this dismissal";
        if (Set.of("CAUGHT", "STUMPED").contains(type) && input.fielderPlayerId() == null)
            return "Select the fielder involved in the dismissal";
        return null;
    }

    static void apply(CricketDelivery ball, DeliveryInput input, CricketConfiguration rules) {
        int noBallRuns = input.noBalls() * rules.getNoBallRuns();
        ball.setStrikerPlayerId(input.strikerPlayerId());
        ball.setNonStrikerPlayerId(input.nonStrikerPlayerId());
        ball.setBowlerPlayerId(input.bowlerPlayerId());
        ball.setBatterRuns(input.batterRuns());
        ball.setWides(input.wides());
        ball.setNoBalls(noBallRuns);
        ball.setByes(input.byes());
        ball.setLegByes(input.legByes());
        ball.setPenaltyRuns(input.penaltyRuns());
        ball.setTotalRuns(CricketScoringService.deliveryRuns(input.batterRuns(), input.wides(), noBallRuns,
                input.byes(), input.legByes(), input.penaltyRuns()));
        ball.setLegalBall(CricketScoringService.isLegal(input.wides(), input.noBalls()));
        ball.setBoundary(input.boundary());
        int boundary = "FOUR".equals(input.boundary()) ? 4 : ("SIX".equals(input.boundary()) ? 6 : 0);
        ball.setCompletedRuns(input.completedRuns() != null ? input.completedRuns() :
                input.batterRuns() - boundary + input.byes() + input.legByes()
                + (input.wides() == 0 ? 0 : input.wides() - rules.getWideBallRuns()));
        ball.setWicket(input.wicket());
        ball.setWicketPlayerId(input.wicket() ? input.wicketPlayerId() : null);
        ball.setDismissalType(input.wicket() ? input.dismissalType() : null);
        ball.setFielderPlayerId(input.wicket() ? input.fielderPlayerId() : null);
        ball.setIncomingPlayerId(input.wicket() ? input.incomingPlayerId() : null);
        ball.setCrossedOnDismissal(input.wicket() && input.crossedOnDismissal());
    }

    static DeliveryInput asInput(CricketDelivery ball, UUID striker, UUID nonStriker) {
        String boundary = ball.getBoundary();
        if (ball.getCompletedRuns() == null && boundary == null)
            boundary = ball.getBatterRuns() == 4 ? "FOUR" : (ball.getBatterRuns() == 6 ? "SIX" : null);
        return new DeliveryInput(striker, nonStriker, ball.getBowlerPlayerId(), ball.getWicketPlayerId(),
                ball.getBatterRuns(), wideRuns(ball), ball.getNoBalls() == 0 ? 0 : 1, ball.getByes(),
                ball.getLegByes(), ball.getPenaltyRuns(), ball.getWicket(), ball.getDismissalType(),
                ball.getFielderPlayerId(), ball.getIncomingPlayerId(), ball.getCompletedRuns(),
                boundary, ball.isCrossedOnDismissal());
    }
}
