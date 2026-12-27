package com.neml.badminton.service;

import com.neml.badminton.entity.Bid;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.Set;
import java.util.random.RandomGenerator;

record AuctionRound(Bid highest, BigDecimal minimum, BigDecimal maximum, boolean atMaximum,
                    Map<UUID, BigDecimal> eligibleLimits, List<Bid> maximumBids) {

    static AuctionRound calculate(BigDecimal opening, BigDecimal increment, BigDecimal configuredCap,
                                  Map<UUID, BigDecimal> limits, List<Bid> newestFirst, Set<UUID> passed) {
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
        Map<UUID, BigDecimal> eligible = new LinkedHashMap<>();
        UUID leader = anchor == null ? null : anchor.getTeam().getId();
        for (var team : limits.entrySet()) {
            UUID teamId = team.getKey();
            if (!teamId.equals(leader) && !matching.containsKey(teamId)
                    && (!atMaximum || !passed.contains(teamId)) && team.getValue().compareTo(minimum) >= 0) {
                eligible.put(teamId, team.getValue());
            }
        }
        return new AuctionRound(anchor, minimum, maximum, atMaximum, Map.copyOf(eligible),
                List.copyOf(matching.values()));
    }

    boolean tied() {
        return maximumBids.size() > 1;
    }

    Bid draw(RandomGenerator random) {
        return maximumBids.get(random.nextInt(maximumBids.size()));
    }

}
