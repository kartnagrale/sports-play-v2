package com.neml.badminton.service;

import com.neml.badminton.entity.*;
import com.neml.badminton.repository.*;
import com.neml.badminton.websocket.AuctionBroadcaster;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.transaction.support.TransactionTemplate;
import java.math.BigDecimal;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AuctionPresentationTest {
    final AuctionRepository auctions=mock(AuctionRepository.class);
    final AuctionStateRepository states=mock(AuctionStateRepository.class);
    final PlayerRepository players=mock(PlayerRepository.class);
    final TeamRepository teams=mock(TeamRepository.class);
    final BidRepository bids=mock(BidRepository.class);
    final TournamentSettingsRepository settings=mock(TournamentSettingsRepository.class);
    final UUID cid=UUID.randomUUID(), aid=UUID.randomUUID();
    final Auction auction=mock(Auction.class);
    final AuctionState state=mock(AuctionState.class);
    final AuctionRuleEvaluator evaluator=mock(AuctionRuleEvaluator.class);
    final ChampionshipRepository championships=mock(ChampionshipRepository.class);
    final TenantAuctionService service=new TenantAuctionService(auctions,states,players,teams,bids,settings,
            mock(AuctionBroadcaster.class),mock(TransactionTemplate.class),mock(SquadConfirmationService.class),
            championships,mock(ConfigurationSectionService.class),evaluator);
    @Test void celebrationRequiresConfiguredMinimumPrice() {
        var config = new TournamentSettings();
        assertFalse(config.celebratesSale(new BigDecimal("15000")));
        config.setCatCelebrationPrice(new BigDecimal("12000.00"));
        assertTrue(config.celebratesSale(new BigDecimal("12000")));
        assertFalse(config.celebratesSale(new BigDecimal("11999.99")));
        assertTrue(config.celebratesSale(new BigDecimal("12000.01")));
        assertTrue(config.celebratesSale(new BigDecimal("15000")));
        config.setCatCelebrationPrice(null);
        assertFalse(config.celebratesSale(new BigDecimal("15000")));
    }

    void prepare() {
        when(evaluator.rules(cid)).thenReturn(new AuctionBidRules.Rules(11,11,0,3,BigDecimal.valueOf(5000),BigDecimal.valueOf(15000),4));
        when(auctions.findByIdAndChampionshipId(aid,cid)).thenReturn(Optional.of(auction));
        when(states.findByAuctionIdForUpdate(aid,cid)).thenReturn(Optional.of(state));
        when(settings.findByChampionshipId(cid)).thenReturn(Optional.of(mock(TournamentSettings.class)));
        when(auction.getId()).thenReturn(aid);
        when(state.getAuction()).thenReturn(auction);
        when(state.getChampionship()).thenReturn(Championship.builder().id(cid).build());
        when(auction.getChampionship()).thenReturn(Championship.builder().id(cid).build());
        when(state.getVersion()).thenReturn(17L);
        when(state.getStatus()).thenReturn(AuctionStatus.RUNNING);
    }
    @Test void snapshotExposesPersistedRevisionAndCompleteCurrentPlayerTeamBids() {
        prepare();
        Player player=mock(Player.class); Team team=mock(Team.class); Bid bid=mock(Bid.class);
        UUID pid=UUID.randomUUID(), tid=UUID.randomUUID(), bidId=UUID.randomUUID();
        when(state.getCurrentPlayer()).thenReturn(player);when(player.getId()).thenReturn(pid);when(player.getBasePrice()).thenReturn(BigDecimal.valueOf(5000));
        when(bid.getId()).thenReturn(bidId);when(bid.getPlayer()).thenReturn(player);when(bid.getTeam()).thenReturn(team);
        when(team.getId()).thenReturn(tid);when(bid.getAmount()).thenReturn(BigDecimal.valueOf(50000));when(bid.getActive()).thenReturn(true);
        // History is deliberately empty: leaderboard must use the independent complete query.
        when(bids.findCurrentTeamBids(aid,cid,player)).thenReturn(List.of(bid));
        var result=service.state(cid,aid);
        assertEquals(17L,result.revision());assertTrue(result.bidHistory().isEmpty());
        assertEquals(bidId,result.teamBids().get(0).id());assertEquals(tid,result.teamBids().get(0).teamId());
        verify(states).flush();verify(bids).findCurrentTeamBids(aid,cid,player);
    }
    @Test void playerlessSnapshotDoesNotLeakPreviousPlayerRankings() {
        prepare();var result=service.state(cid,aid);
        assertTrue(result.teamBids().isEmpty());assertNull(result.highestBid());
        verify(bids,never()).findCurrentTeamBids(any(),any(),any());
        verify(players).countByAuctionIdAndChampionshipIdAndStatus(aid,cid,PlayerStatus.AVAILABLE);
        verify(players,never()).findAllByAuctionIdAndChampionshipIdAndStatusOrderByAuctionOrderAsc(any(),any(),any());
    }
    @Test void foreignAuctionCannotReturnRankingData() {
        when(auctions.findByIdAndChampionshipId(aid,cid)).thenReturn(Optional.empty());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.state(cid,aid));
        verifyNoInteractions(bids);
    }
    @Test void starSelectionRejectsInvalidTotalsAndPlayersOutsideTheAuction() {
        prepare();
        when(state.getStatus()).thenReturn(AuctionStatus.NOT_STARTED);
        when(championships.findByIdForUpdate(cid)).thenReturn(Optional.of(new Championship()));
        when(teams.findAllByChampionshipIdOrderByName(cid)).thenReturn(List.of(new Team(), new Team()));
        UUID valid = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        when(players.findAllByChampionshipIdOrderByAuctionOrderAsc(cid)).thenReturn(List.of(
                Player.builder().id(valid).auction(auction).status(PlayerStatus.AVAILABLE).build(),
                Player.builder().id(other).auction(Auction.builder().id(UUID.randomUUID()).build())
                        .status(PlayerStatus.AVAILABLE).build()));

        var invalidTotal = assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> service.setStarPlayers(cid, aid, new com.neml.badminton.dto.Dtos.StarPlayersRequest(List.of(valid), 17L)));
        var invalidPlayer = assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> service.setStarPlayers(cid, aid, new com.neml.badminton.dto.Dtos.StarPlayersRequest(List.of(valid, other), 17L)));
        assertTrue(invalidTotal.getReason().contains("multiple"));
        assertTrue(invalidPlayer.getReason().contains("auction players"));
        verify(state, never()).setStarPlayerIds(any());
    }

    @Test void starSelectionCannotChangeAfterBiddingEvenIfTheStatusWasReset() {
        prepare();
        when(state.getStatus()).thenReturn(AuctionStatus.NOT_STARTED);
        when(championships.findByIdForUpdate(cid)).thenReturn(Optional.of(new Championship()));
        when(bids.existsByAuctionIdAndChampionshipId(aid, cid)).thenReturn(true);

        var error = assertThrows(org.springframework.web.server.ResponseStatusException.class,
                () -> service.setStarPlayers(cid, aid, new com.neml.badminton.dto.Dtos.StarPlayersRequest(List.of(), 17L)));
        assertTrue(error.getReason().contains("locked"));
        verify(state, never()).setStarPlayerIds(any());
    }

    @ParameterizedTest
    @CsvSource({"5500,false", "5000.01,false", "6500,true", "6000.01,true"})
    void offIncrementBidsAreRejectedBeforeAnyFinancialOrBidWrite(String amount,boolean existingBid) {
        prepare();
        Player player=Player.builder().id(UUID.randomUUID()).auction(auction).basePrice(new BigDecimal("5000")).build();
        Team team=Team.builder().id(UUID.randomUUID()).purseRemaining(new BigDecimal("100000")).build();
        when(championships.findByIdForUpdate(cid)).thenReturn(Optional.of(new Championship()));
        when(states.findByAuctionIdForUpdate(aid,cid)).thenReturn(Optional.of(state));
        when(state.getCurrentPlayer()).thenReturn(player);
        when(players.findByIdAndChampionshipId(player.getId(),cid)).thenReturn(Optional.of(player));
        when(teams.findByIdAndChampionshipId(team.getId(),cid)).thenReturn(Optional.of(team));
        TournamentSettings config=TournamentSettings.builder().playerBasePrice(new BigDecimal("5000")).bidIncrement(new BigDecimal("1000")).build();
        when(settings.findByChampionshipId(cid)).thenReturn(Optional.of(config));
        Team previous = Team.builder().id(new UUID(0, 1)).build();
        when(teams.findAllByChampionshipIdOrderByName(cid)).thenReturn(existingBid ? List.of(previous,team) : List.of(team));
        when(evaluator.evaluate(cid,team,player,new BigDecimal("5000"),Set.of(),null)).thenReturn(
                new AuctionRuleEvaluator.TeamEligibility(team.getId(),0,4,11,0,3,0,0,BigDecimal.valueOf(15000),null,0));
        if (existingBid) {
            when(evaluator.evaluate(cid,previous,player,new BigDecimal("5000"),Set.of(),null)).thenReturn(
                    new AuctionRuleEvaluator.TeamEligibility(previous.getId(),0,4,11,0,3,0,0,BigDecimal.valueOf(15000),null,0));
            when(bids.findAllByAuctionIdAndChampionshipIdAndPlayerAndActiveTrueOrderBySequenceNoDesc(aid,cid,player))
                    .thenReturn(List.of(Bid.builder().team(previous).amount(new BigDecimal("5000")).build()));
        }
        var rejected=assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.bid(cid,aid,
                new com.neml.badminton.dto.Dtos.PlaceBidRequest(player.getId(),team.getId(),new BigDecimal(amount),17L)));
        assertEquals(400,rejected.getStatusCode().value());assertTrue(rejected.getReason().contains("configured increment"));
        verify(bids,never()).save(any());verify(teams,never()).save(any());
        assertEquals(new BigDecimal("100000"),team.getPurseRemaining());
    }
}
