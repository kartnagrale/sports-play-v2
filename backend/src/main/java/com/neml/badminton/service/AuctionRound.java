package com.neml.badminton.service;

import com.neml.badminton.entity.Bid;
import com.neml.badminton.entity.Gender;
import com.neml.badminton.entity.Player;
import com.neml.badminton.entity.Team;
import com.neml.badminton.entity.TournamentSettings;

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

    static AuctionRound calculate(Player player, TournamentSettings rules, List<Team> teams,
                                  List<Bid> newestFirst, UUID lastTurn) {
        // Team IDs are stable even when display names change.
        List<Team> ordered = teams.stream().sorted(Comparator.comparing(Team::getId)).toList();
        Map<UUID, BigDecimal> limits = new LinkedHashMap<>();
        for (Team team : ordered) {
            BigDecimal limit = limit(team, player, rules);
            if (limit != null && limit.compareTo(player.getBasePrice()) >= 0) {
                limits.put(team.getId(), limit);
            }
        }
        BigDecimal maximum = limits.values().stream().max(BigDecimal::compareTo).orElse(null);
        Bid highest = newestFirst.isEmpty() ? null : newestFirst.get(0);
        // When amounts tie, show the first bid at that price until the draw.
        List<Bid> samePrice = highest == null ? List.of() : newestFirst.stream()
                .filter(bid -> bid.getAmount().compareTo(highest.getAmount()) == 0).toList();
        Bid anchor = samePrice.isEmpty() ? null : samePrice.get(samePrice.size() - 1);
        boolean atMaximum = anchor != null && (samePrice.size() > 1 || maximum == null
                || anchor.getAmount().compareTo(maximum) >= 0);
        BigDecimal minimum = player.getBasePrice();
        if (anchor != null) {
            minimum = atMaximum ? anchor.getAmount() : anchor.getAmount().add(rules.getBidIncrement()).min(maximum);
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

    static BigDecimal limit(Team team, Player player, TournamentSettings rules) {
        int male = count(team.getMaleCount());
        int female = count(team.getFemaleCount());
        int slots = rules.getMaxSquadSize() - male - female;
        if (slots <= 0
                || (player.getGender() == Gender.MALE && male >= rules.getMaxSquadSize() - rules.getMinFemale())
                || (player.getGender() == Gender.FEMALE && female >= rules.getMaxSquadSize() - rules.getMinMale())) {
            return null;
        }
        BigDecimal reserve = rules.getPlayerBasePrice().multiply(BigDecimal.valueOf(slots - 1L));
        return team.getPurseRemaining().subtract(reserve);
    }

    boolean tied() {
        return maximumBids.size() > 1;
    }

    Bid draw(RandomGenerator random) {
        return maximumBids.get(random.nextInt(maximumBids.size()));
    }

    private static int count(Integer value) {
        return value == null ? 0 : value;
    }
}
