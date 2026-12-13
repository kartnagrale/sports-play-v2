package com.neml.badminton.service;

import com.neml.badminton.dto.Dtos.AuctionStateDto;
import com.neml.badminton.dto.Dtos.PassBidRequest;
import com.neml.badminton.dto.Dtos.PlaceBidRequest;
import com.neml.badminton.entity.*;
import com.neml.badminton.repository.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.MessageHandler;
import org.springframework.messaging.SubscribableChannel;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.*;

@EnabledIfEnvironmentVariable(named = "AUCTION_TEST_DB_URL", matches = ".+")
@SpringBootTest(properties = {
        "spring.datasource.url=${AUCTION_TEST_DB_URL}",
        "spring.datasource.username=${AUCTION_TEST_DB_USER}",
        "spring.datasource.password=${AUCTION_TEST_DB_PASSWORD}",
        "app.jwt.secret=auction-integration-test-only-secret-with-enough-bytes",
        "logging.file.path=${java.io.tmpdir}/sports-play-auction-tests",
        "app.seed.enabled=false"
})
class TenantAuctionPostgresTest {
    @Autowired TenantAuctionService service;
    @Autowired ChampionshipRepository championships;
    @Autowired AuctionRepository auctions;
    @Autowired AuctionStateRepository states;
    @Autowired TeamRepository teams;
    @Autowired PlayerRepository players;
    @Autowired TournamentSettingsRepository settings;
    @Autowired JdbcTemplate jdbc;
    @Autowired @Qualifier("brokerChannel") SubscribableChannel broker;
    @Autowired ObjectMapper json;

    private Championship championship;
    private Auction auction;
    private Player player;
    private Player nextPlayer;
    private AuctionState auctionState;
    private List<Team> order;

    @BeforeEach void fixture() {
        championship = championships.save(Championship.builder().name("Auction test")
                .sportType("BADMINTON").roomCode("TEST-" + UUID.randomUUID().toString().substring(0, 20)).build());
        auction = auctions.save(Auction.builder().championship(championship).name("Test auction")
                .status(AuctionStatus.RUNNING).build());
        settings.save(TournamentSettings.builder().championship(championship).maxSquadSize(4)
                .minMale(2).minFemale(1).playerBasePrice(money(100)).bidIncrement(money(25)).build());
        order = IntStream.range(0, 4).mapToObj(i -> teams.save(Team.builder().championship(championship)
                        .name("Team " + i).shortCode("T" + i).maleCount(0).femaleCount(0)
                        .purseTotal(money(500)).purseRemaining(money(500)).build()))
                .sorted(Comparator.comparing(Team::getId)).toList();
        player = newPlayer(1, PlayerStatus.ON_BLOCK);
        nextPlayer = newPlayer(2, PlayerStatus.AVAILABLE);
        auctionState = states.save(AuctionState.builder().championship(championship).auction(auction)
                .currentPlayer(player).status(AuctionStatus.RUNNING).timerSeconds(120)
                .bidDeadline(Instant.now().plusSeconds(120)).build());
    }

    @Test void allFourTeamsCanMatchAndDrawAwardsExactlyOnce() {
        List<String> messages = new CopyOnWriteArrayList<>();
        String topic = "/topic/championship/" + cid() + "/auction/" + aid();
        MessageHandler capture = message -> {
            if (topic.equals(SimpMessageHeaderAccessor.getDestination(message.getHeaders()))) {
                messages.add(new String((byte[]) message.getPayload(), java.nio.charset.StandardCharsets.UTF_8));
            }
        };
        broker.subscribe(capture);
        try {
            exerciseDraw();
        } finally {
            broker.unsubscribe(capture);
        }
        assertThat(messages).anySatisfy(message -> {
            var event = json.readTree(message);
            assertThat(event.path("type").asText()).isEqualTo("MAXIMUM_BID_DRAW");
            assertThat(event.path("data").path("teams").size()).isEqualTo(4);
        }).anySatisfy(message -> {
            var event = json.readTree(message);
            assertThat(event.path("type").asText()).isEqualTo("STATE");
            assertThat(event.path("data").path("maximumBidTeamIds").size()).isEqualTo(4);
            assertThat(event.path("data").hasNonNull("bidDeadline")).isFalse();
        });
    }

    private void exerciseDraw() {
        AuctionStateDto current = state();
        assertThat(current.maximumBid()).isEqualByComparingTo("200");
        assertThatThrownBy(() -> bid(0, 201, current)).isInstanceOf(ResponseStatusException.class);
        AuctionStateDto first = bid(0, 200, current);
        assertThat(first.bidDeadline()).isNotNull();
        AuctionStateDto second = bid(1, 200, first);
        assertThat(second.bidDeadline()).isNull();
        assertThat(second.turnTeamId()).isEqualTo(order.get(2).getId());
        assertThatThrownBy(() -> service.draw(cid(), aid(), player.getId()))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> service.sell(cid(), aid())).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> bid(1, 200, second)).isInstanceOf(ResponseStatusException.class);
        AuctionStateDto third = bid(2, 200, second);
        AuctionStateDto tied = bid(3, 200, third);
        assertThat(tied.maximumBidTeamIds()).containsExactlyInAnyOrderElementsOf(order.stream().map(Team::getId).toList());
        assertThat(tied.turnTeamId()).isNull();
        assertThat(tied.bidDeadline()).isNull();
        service.timerSweep();
        assertThat(state().currentPlayer().id()).isEqualTo(player.getId());
        AuctionStateDto next = service.draw(cid(), aid(), player.getId());
        assertThat(next.currentPlayer().id()).isEqualTo(nextPlayer.getId());
        assertThat(next.bidDeadline()).isNotNull();
        assertThat(next.maximumBidTeamIds()).isEmpty();
        assertThatThrownBy(() -> service.draw(cid(), aid(), player.getId()))
                .isInstanceOf(ResponseStatusException.class);
        UUID winner = jdbc.queryForObject("select team_id from play_neml.players where id = ?", UUID.class, player.getId());
        assertThat(winner).isIn(order.stream().map(Team::getId).toList());
        assertThat(jdbc.queryForObject("select purse_remaining from play_neml.teams where id = ?", BigDecimal.class, winner))
                .isEqualByComparingTo("300");
    }

    @Test void bidsRotateAndTimeoutAutomaticallySkipsUnaffordableAndFullTeams() {
        AuctionStateDto first = bid(0, 100, state());
        assertThat(first.turnTeamId()).isEqualTo(order.get(1).getId());
        assertThatThrownBy(() -> bid(0, 125, first)).isInstanceOf(ResponseStatusException.class);
        AuctionStateDto second = bid(1, 125, first);
        AuctionStateDto third = bid(2, 150, second);
        AuctionStateDto fourth = bid(3, 175, third);
        assertThat(fourth.turnTeamId()).isEqualTo(order.get(0).getId());
        jdbc.update("update play_neml.teams set purse_remaining = 399 where id = ?", order.get(0).getId());
        jdbc.update("update play_neml.teams set male_count = 3, female_count = 1 where id = ?", order.get(1).getId());
        assertThat(state().turnTeamId()).isEqualTo(order.get(2).getId());
        jdbc.update("update play_neml.auction_state set bid_deadline = now() - interval '1 second' where id = ?", auctionState.getId());
        assertThatThrownBy(() -> bid(2, 200, state())).isInstanceOf(ResponseStatusException.class);
        service.timerSweep();
        assertThat(state().currentPlayer().id()).isEqualTo(nextPlayer.getId());
    }

    @Test void concurrentDuplicateRequestsOnlyRecordOneBidAndPassesCloseMaximumRound() throws Exception {
        AuctionStateDto current = state();
        var pool = Executors.newFixedThreadPool(2);
        var ready = new CountDownLatch(2);
        var go = new CountDownLatch(1);
        try {
            var attempts = IntStream.range(0, 2).mapToObj(i -> pool.submit(() -> {
                ready.countDown();
                if (!go.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("Timed out waiting for bid");
                try {
                    bid(0, 200, current);
                    return true;
                } catch (ResponseStatusException rejected) {
                    return false;
                }
            })).toList();
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            go.countDown();
            assertThat(List.of(attempts.get(0).get(10, TimeUnit.SECONDS), attempts.get(1).get(10, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(true, false);
        } finally {
            pool.shutdownNow();
        }
        assertThat(state().bidHistory()).hasSize(1);
        AuctionStateDto tied = bid(1, 200, state());
        AuctionStateDto passed = pass(2, tied);
        assertThat(passed.turnTeamId()).isEqualTo(order.get(3).getId());
        assertThat(passed.bidDeadline()).isNull();
        assertThatThrownBy(() -> pass(2, tied)).isInstanceOf(ResponseStatusException.class);
        AuctionStateDto closed = pass(3, passed);
        assertThat(closed.turnTeamId()).isNull();
        assertThat(closed.maximumBidTeamIds()).containsExactlyInAnyOrder(order.get(0).getId(), order.get(1).getId());
        assertThatThrownBy(() -> bid(3, 200, closed)).isInstanceOf(ResponseStatusException.class);
    }

    private AuctionStateDto pass(int index, AuctionStateDto state) {
        return service.pass(cid(), aid(), new PassBidRequest(player.getId(), order.get(index).getId(), state.revision()));
    }

    private AuctionStateDto bid(int index, int value, AuctionStateDto state) {
        return service.bid(cid(), aid(), new PlaceBidRequest(player.getId(), order.get(index).getId(), money(value), state.revision()));
    }

    private AuctionStateDto state() { return service.state(cid(), aid()); }
    private UUID cid() { return championship.getId(); }
    private UUID aid() { return auction.getId(); }
    private static BigDecimal money(int amount) { return BigDecimal.valueOf(amount); }

    private Player newPlayer(int order, PlayerStatus status) {
        return players.save(Player.builder().championship(championship).auction(auction).gender(Gender.MALE)
                .basePrice(money(100)).fullName("Player " + order).auctionOrder(order).status(status).build());
    }
}
