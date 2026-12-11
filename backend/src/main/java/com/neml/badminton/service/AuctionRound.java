package com.neml.badminton.service;

import com.neml.badminton.entity.Bid;
import com.neml.badminton.entity.Team;

import java.math.BigDecimal;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.random.RandomGenerator;

record AuctionRound(Bid highest, BigDecimal minimum, BigDecimal maximum, boolean atMaximum,
                    UUID turnTeamId, BigDecimal turnMaximum, List<Bid> maximumBids) {

    static AuctionRound calculate(BigDecimal opening, BigDecimal increment, BigDecimal configuredCap, List<Team> teams,
                                  Map<UUID, BigDecimal> affordable,
                                  List<Bid> newestFirst, UUID lastTurn) {
        // Team IDs are stable even when display names change.
        List<Team> ordered = teams.stream().sorted(Comparator.comparing(Team::getId)).toList();
        Map<UUID, BigDecimal> limits = new LinkedHashMap<>();
        for (Team team : ordered) {
            BigDecimal limit = affordable.get(team.getId());
            if (limit != null && limit.compareTo(opening) >= 0) {
                limits.put(team.getId(), limit);
            }
        }
        BigDecimal maximum = configuredCap != null ? configuredCap
                : limits.values().stream().max(BigDecimal::compareTo).orElse(null);
        Bid highest = newestFirst.isEmpty() ? null : newestFirst.get(0);
        // When amounts tie, show the first bid at that price until the draw.
        List<Bid> samePrice = highest == null ? List.of() : newestFirst.stream()
                .filter(bid -> bid.getAmount().compareTo(highest.getAmount()) == 0).toList();
        Bid anchor = samePrice.isEmpty() ? null : samePrice.get(samePrice.size() - 1);
        boolean atMaximum = anchor != null && (samePrice.size() > 1 || maximum == null
                || anchor.getAmount().compareTo(maximum) >= 0);
        BigDecimal minimum = opening;
        if (anchor != null) {
            minimum = atMaximum ? anchor.getAmount() : anchor.getAmount().add(increment).min(maximum);
        }
        Map<UUID, Bid> matching = new LinkedHashMap<>();
        if (atMaximum) {
            for (Bid bid : samePrice) {
                BigDecimal limit = limits.get(bid.getTeam().getId());
                if (limit != null && limit.compareTo(minimum) >= 0) {
                    matching.put(bid.getTeam().getId(), bid);
                }
            }
        }
        List<UUID> order = ordered.stream().map(Team::getId).toList();
        UUID anchorId = anchor == null ? null : anchor.getTeam().getId();
        UUID previousTurn = lastTurn == null ? anchorId : lastTurn;
        int cursor = previousTurn == null ? -1 : Collections.binarySearch(order, previousTurn);
        if (cursor < -1) cursor = -cursor - 2;
        UUID turn = null;
        for (int offset = 1; offset <= order.size(); offset++) {
            int index = cursor + offset;
            if (anchorId == null && index >= order.size()) break;
            UUID candidate = order.get(index % order.size());
            if (candidate.equals(anchorId)) break;
            BigDecimal limit = limits.get(candidate);
            if (!matching.containsKey(candidate) && limit != null && limit.compareTo(minimum) >= 0) {
                turn = candidate;
                break;
            }
        }
        return new AuctionRound(anchor, minimum, maximum, atMaximum, turn, limits.get(turn),
                List.copyOf(matching.values()));
    }

    boolean tied() {
        return maximumBids.size() > 1;
    }

    Bid draw(RandomGenerator random) {
        return maximumBids.get(random.nextInt(maximumBids.size()));
    }

}
