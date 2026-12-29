package com.neml.badminton.service;

import com.neml.badminton.dto.Dtos.*;
import com.neml.badminton.entity.*;
import com.neml.badminton.repository.*;
import com.neml.badminton.websocket.AuctionBroadcaster;
import jakarta.transaction.Transactional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;
import java.math.BigDecimal;
import java.time.Instant;
import java.security.SecureRandom;
import java.util.*;

@Service
public class TenantAuctionService {
    private static final Logger log=LoggerFactory.getLogger(TenantAuctionService.class);
    private final SecureRandom drawRandom = new SecureRandom();
    private final AuctionRepository auctions; private final AuctionStateRepository states;
    private final PlayerRepository players; private final TeamRepository teams; private final BidRepository bids;
    private final TournamentSettingsRepository settings; private final AuctionBroadcaster broadcaster;
    private final TransactionTemplate transactions;
    private final SquadConfirmationService squadConfirmations;
    private final ChampionshipRepository championships;
    private final ConfigurationSectionService configurationSections;
    private final AuctionRuleEvaluator ruleEvaluator;

    public TenantAuctionService(AuctionRepository auctions,AuctionStateRepository states,PlayerRepository players,
            TeamRepository teams,BidRepository bids,TournamentSettingsRepository settings,
            AuctionBroadcaster broadcaster,TransactionTemplate transactions,
            SquadConfirmationService squadConfirmations, ChampionshipRepository championships,ConfigurationSectionService configurationSections,AuctionRuleEvaluator ruleEvaluator){
        this.auctions=auctions;this.states=states;this.players=players;this.teams=teams;this.bids=bids;
        this.settings=settings;this.broadcaster=broadcaster;this.transactions=transactions;
        this.squadConfirmations=squadConfirmations;
        this.championships=championships;
        this.configurationSections=configurationSections;
        this.ruleEvaluator=ruleEvaluator;
    }

    @Transactional public AuctionStateDto state(UUID cid,UUID aid){Auction a=auction(cid,aid);return snapshot(cid,a,states.findByAuctionIdForUpdate(aid,cid).orElseThrow(()->notFound("Auction state")));}
    @Transactional public List<BidDto> history(UUID cid,UUID aid){auction(cid,aid);return bids.findTop50ByAuctionIdAndChampionshipIdOrderBySequenceNoDesc(aid,cid).stream().map(BidDto::from).toList();}

    @Transactional
    public AuctionStateDto setStarPlayers(UUID cid, UUID aid, StarPlayersRequest request) {
        squadConfirmations.assertRosterMutable(cid);
        AuctionState state = locked(cid, aid);
        if (!starPlayersEditable(cid, state)) bad("Star-player selection is locked once the auction starts");
        if (!Objects.equals(state.getVersion(), request.revision())) bad("Auction state changed. Refresh before saving star players");

        Set<UUID> selected = new LinkedHashSet<>(request.playerIds());
        if (selected.size() != request.playerIds().size()) bad("A star player can only be selected once");
        int teamCount = teams.findAllByChampionshipIdOrderByName(cid).size();
        assertStarTotal(selected.size(), teamCount);
        List<Player> available = players.findAllByChampionshipIdOrderByAuctionOrderAsc(cid);
        long matched = available.stream().filter(player -> selected.contains(player.getId()))
                .filter(player -> player.getAuction() != null && aid.equals(player.getAuction().getId()))
                .filter(player -> player.getStatus() == PlayerStatus.AVAILABLE || player.getStatus() == PlayerStatus.UNSOLD
                        || player.getStatus() == PlayerStatus.ON_BLOCK)
                .count();
        if (matched != selected.size()) bad("Select only auction players who have not been purchased");

        state.setStarPlayerIds(selected.toArray(UUID[]::new));
        return publish(cid, aid, snapshot(cid, state.getAuction(), state));
    }

    private boolean starPlayersEditable(UUID cid, AuctionState state) {
        return state.getStatus() == AuctionStatus.NOT_STARTED
                && !bids.existsByAuctionIdAndChampionshipId(state.getAuction().getId(), cid);
    }

    static Integer starPlayerLimit(int starCount, int teamCount) {
        return starCount > 0 && teamCount > 0 && starCount % teamCount == 0 ? starCount / teamCount : null;
    }

    private void assertStarTotal(int starCount, int teamCount) {
        if (starCount > 0 && starPlayerLimit(starCount, teamCount) == null) {
            bad("Star-player total must be a multiple of the number of teams (" + teamCount + ")");
        }
    }

    private void assertReady(UUID cid, AuctionState state) {
        List<Team> participants = teams.findAllByChampionshipIdOrderByName(cid);
        ruleEvaluator.assertReady(cid, participants);
        assertStarTotal(state.starPlayers().size(), participants.size());
    }

    @Transactional public AuctionStateDto start(UUID cid,UUID aid){
        squadConfirmations.assertRosterMutable(cid);
        Championship championship=championships.findByIdForUpdate(cid).orElseThrow(()->notFound("Championship"));
        if ("NPL3".equals(championship.getRoomCode()) && championship.getLifecyclePhase()==ChampionshipPhase.PLAYER_REGISTRATION) {
            validateNplRoster(cid,aid);
        }
        configurationSections.lock(cid,"AUCTION",null);
        championship.setLifecyclePhase(ChampionshipPhase.AUCTION);championships.save(championship);
        Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);
        if(s.getStatus()==AuctionStatus.COMPLETED)bad("Completed auctions cannot be restarted; reset unsold players first");
        assertReady(cid,s);
        if(s.getCurrentPlayer()==null)selectNext(a,s);if(s.getCurrentPlayer()==null)bad("Add available players before starting the auction");
        s.setStatus(AuctionStatus.RUNNING);a.setStatus(AuctionStatus.RUNNING);deadlineIfRunning(s);save(a,s);return publish(cid,aid,snapshot(cid,a,s));
    }
    private void validateNplRoster(UUID cid, UUID aid) {
        List<Player> roster = players.findAllByChampionshipIdOrderByAuctionOrderAsc(cid);
        List<Team> squads = teams.findAllByChampionshipIdOrderByName(cid);
        TournamentSettings rules = config(cid);
        int places = squads.size() * (rules.getMaxSquadSize()-1);
        List<Player> pool = roster.stream().filter(p -> p.getAuction()!=null && aid.equals(p.getAuction().getId())).toList();
        long women = pool.stream().filter(p -> p.getGender()==Gender.FEMALE).count();
        boolean captains = squads.stream().allMatch(t -> roster.stream()
                .filter(p -> p.getAuction()==null && p.getTeam()!=null && p.getTeam().getId().equals(t.getId())
                        && p.getStatus()==PlayerStatus.PREASSIGNED && p.isRosterEligible())
                .count()==1);
        if (squads.size()!=4 || !captains || roster.size()!=places+squads.size() || pool.size()!=places
                || women!=11 || women<rules.getMinFemale()*squads.size()
                || pool.stream().anyMatch(p -> p.getStatus()!=PlayerStatus.AVAILABLE && p.getStatus()!=PlayerStatus.ON_BLOCK))
            bad("Check NPL registrations, retained captains and auction quotas before starting");
    }

    @Transactional public AuctionStateDto pause(UUID cid,UUID aid){return changeStatus(cid,aid,AuctionStatus.PAUSED);}
    @Transactional public AuctionStateDto resume(UUID cid,UUID aid){
        squadConfirmations.assertRosterMutable(cid);
        Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);if(s.getStatus()==AuctionStatus.COMPLETED)bad("Completed auctions cannot be resumed");
        assertReady(cid,s);
        if(s.getCurrentPlayer()==null)selectNext(a,s);if(s.getCurrentPlayer()==null)bad("No available players remain");
        s.setStatus(AuctionStatus.RUNNING);a.setStatus(AuctionStatus.RUNNING);deadlineIfRunning(s);save(a,s);return publish(cid,aid,snapshot(cid,a,s));
    }
    @Transactional public AuctionStateDto status(UUID cid,UUID aid,AuctionStatus status){if(status==null)bad("Auction status is required");return changeStatus(cid,aid,status);}
    private AuctionStateDto changeStatus(UUID cid,UUID aid,AuctionStatus status){
        squadConfirmations.assertRosterMutable(cid);
        Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);
        if (status != AuctionStatus.RUNNING && status != AuctionStatus.PAUSED) requireNoMaximumRound(s);
        if(status==AuctionStatus.RUNNING)assertReady(cid,s);
        s.setStatus(status);a.setStatus(status);
        deadlineIfRunning(s);save(a,s);return publish(cid,aid,snapshot(cid,a,s));
    }

    @Transactional public AuctionStateDto bid(UUID cid,UUID aid,PlaceBidRequest req){
        squadConfirmations.assertRosterMutable(cid);
        if(req==null||req.playerId()==null||req.teamId()==null||req.amount()==null)bad("Player, team and amount are required");
        Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);if(s.getStatus()!=AuctionStatus.RUNNING)bad("Auction is not running");
        Player p=players.findByIdAndChampionshipId(req.playerId(),cid).orElseThrow(()->notFound("Player"));
        Team t=teams.findByIdAndChampionshipId(req.teamId(),cid).orElseThrow(()->notFound("Team"));
        if(p.getAuction()==null||!p.getAuction().getId().equals(aid)||s.getCurrentPlayer()==null||!p.getId().equals(s.getCurrentPlayer().getId()))bad("Player is not on this auction block");
        AuctionRound round = round(s);
        BigDecimal limit = requireBiddingEligible(s, round, t.getId());
        if (req.amount().stripTrailingZeros().scale() > 2) bad("Bid must have at most two decimal places");
        if (req.amount().compareTo(round.minimum()) < 0) bad("Bid is below the minimum");
        if (req.amount().compareTo(limit) > 0
                || (round.atMaximum() && req.amount().compareTo(round.minimum()) != 0)) {
            bad("Bid exceeds the permitted maximum");
        }
        TournamentSettings cfg = config(cid);
        BigDecimal opening = p.getBasePrice().max(cfg.getPlayerBasePrice());
        BigDecimal incrementBase = round.highest() == null ? opening : round.highest().getAmount();
        boolean atCeiling = round.maximum() != null && req.amount().compareTo(round.maximum()) == 0;
        if (!round.atMaximum() && !atCeiling && req.amount().subtract(incrementBase).remainder(cfg.getBidIncrement()).signum() != 0) {
            bad("Bid must use the configured increment of ₹"+cfg.getBidIncrement().toPlainString());
        }
        validateBid(cid, s, t, p, req.amount());
        long sequence = bids.maxSequence(aid,cid)+1;
        bids.save(Bid.builder().championship(a.getChampionship()).auction(a).player(p).team(t)
                .amount(req.amount()).sequenceNo(sequence).active(true).build());
        s.setLastBidTeamId(t.getId());
        AuctionRound updated = round(s);
        deadlineIfRunning(s, updated);
        broadcaster.broadcastEvent(cid,aid,"BID_PLACED",Map.of("teamName",t.getName(),"amount",req.amount(),"player",p.getFullName(),"sequence",sequence));
        return publish(cid,aid,snapshot(cid,a,s));
    }

    @Transactional public AuctionStateDto pass(UUID cid, UUID aid, PassBidRequest request) {
        squadConfirmations.assertRosterMutable(cid);
        Auction a = auction(cid, aid);
        AuctionState s = locked(cid, aid);
        if (s.getCurrentPlayer() == null || !s.getCurrentPlayer().getId().equals(request.playerId())
                || !Objects.equals(s.getVersion(), request.revision())) bad("The auction has changed. Refresh and try again.");
        AuctionRound round = round(s);
        if (!round.atMaximum()) bad("Passing is only available when matching the maximum bid");
        requireBiddingEligible(s, round, request.teamId());
        Set<UUID> passed = maximumBidPasses(s);
        passed.add(request.teamId());
        s.setMaximumBidPassTeamIds(passed.toArray(UUID[]::new));
        AuctionRound updated = round(s);
        if (updated.eligibleLimits().isEmpty() && !updated.tied()) {
            sellLocked(cid, a, s, updated.highest());
        }
        return publish(cid, aid, snapshot(cid, a, s));
    }

    private BigDecimal requireBiddingEligible(AuctionState s, AuctionRound round, UUID teamId) {
        if (s.getStatus() != AuctionStatus.RUNNING
                || (s.getBidDeadline() != null && !Instant.now().isBefore(s.getBidDeadline()))) {
            bad("Bidding is closed");
        }
        if (round.highest() != null && teamId.equals(round.highest().getTeam().getId())) {
            bad("Your team already holds the highest bid");
        }
        BigDecimal limit = round.eligibleLimits().get(teamId);
        if (limit == null) bad("This team is not eligible to place the next bid");
        return limit;
    }

    private Set<UUID> maximumBidPasses(AuctionState state) {
        var passIds = state.getMaximumBidPassTeamIds();
        return passIds == null ? new HashSet<>() : new HashSet<>(Arrays.asList(passIds));
    }

    @Transactional public AuctionStateDto draw(UUID cid, UUID aid, UUID playerId) {
        squadConfirmations.assertRosterMutable(cid);
        Auction a = auction(cid, aid);
        AuctionState s = locked(cid, aid);
        if (s.getCurrentPlayer() == null || !s.getCurrentPlayer().getId().equals(playerId)) {
            bad("This player is no longer on the block");
        }
        AuctionRound round = round(s);
        if (!round.tied() || !round.eligibleLimits().isEmpty()) bad("The maximum bid draw is not ready");
        Bid winner = round.draw(drawRandom);
        String playerName = s.getCurrentPlayer().getFullName();
        s.setStatus(AuctionStatus.RUNNING);
        a.setStatus(AuctionStatus.RUNNING);
        sellLocked(cid, a, s, winner);
        broadcaster.broadcastEvent(cid, aid, "MAXIMUM_BID_DRAW", Map.of(
                "playerId", playerId, "player", playerName, "revision", s.getVersion(),
                "amount", winner.getAmount(), "winnerTeamId", winner.getTeam().getId(),
                "winnerTeamName", winner.getTeam().getName(), "teams",
                round.maximumBids().stream().map(bid -> Map.of(
                        "id", bid.getTeam().getId(), "name", bid.getTeam().getName())).toList()));
        return publish(cid, aid, snapshot(cid, a, s));
    }

    private void requireNoMaximumRound(AuctionState state) {
        if (state.getCurrentPlayer() == null) return;
        AuctionRound round = round(state);
        if (round.atMaximum() && (round.tied() || !round.eligibleLimits().isEmpty())) {
            bad("Complete the maximum bid round before moving on");
        }
    }

    @Transactional public AuctionStateDto undo(UUID cid,UUID aid){
        squadConfirmations.assertRosterMutable(cid);
        Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);if(s.getCurrentPlayer()==null)bad("No active player");Bid b=highest(cid,aid,s.getCurrentPlayer());
        b.setActive(false);bids.save(b);s.setLastBidTeamId(null);s.setMaximumBidPassTeamIds(null);deadlineIfRunning(s);states.save(s);broadcaster.broadcastEvent(cid,aid,"BID_UNDONE",Map.of("amount",b.getAmount(),"teamName",b.getTeam().getName()));
        return publish(cid,aid,snapshot(cid,a,s));
    }
    @Transactional public AuctionStateDto sell(UUID cid,UUID aid){squadConfirmations.assertRosterMutable(cid);Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);if(s.getCurrentPlayer()==null)bad("No active player");requireNoMaximumRound(s);sellLocked(cid,a,s,highest(cid,aid,s.getCurrentPlayer()));return publish(cid,aid,snapshot(cid,a,s));}
    private void sellLocked(UUID cid,Auction a,AuctionState s,Bid b){
        if(s.getCurrentPlayer()==null)bad("No active player");Player p=s.getCurrentPlayer();if(p.getStatus()==PlayerStatus.SOLD){advanceLocked(a,s);return;}
        Team t=b.getTeam();
        validateBid(cid, s, t, p, b.getAmount());
        p.setTeam(t);p.setSoldPrice(b.getAmount());p.setStatus(PlayerStatus.SOLD);players.save(p);t.setPurseRemaining(t.getPurseRemaining().subtract(b.getAmount()));
        if(p.getGender()==Gender.MALE)t.setMaleCount(n(t.getMaleCount())+1);else t.setFemaleCount(n(t.getFemaleCount())+1);teams.save(t);s.setCurrentPlayer(null);states.save(s);
        boolean specialCelebration = config(cid).celebratesSale(b.getAmount());
        int clipNumber = clipFor(b.getId());
        if (requiresConfirmation(s)) {
            holdResult(s,p);
        } else if (specialCelebration) {
            // No current player plus a deadline represents the wait after a sale.
            // Use the longest shipped clip (19.562 seconds), plus time to receive it.
            s.setBidDeadline(Instant.now().plusSeconds(23));
            save(a, s);
        } else {
            advanceLocked(a, s);
        }
        states.flush();
        broadcaster.broadcastEvent(cid, a.getId(), "PLAYER_SOLD", Map.ofEntries(
                Map.entry("saleId", b.getId()), Map.entry("playerId", p.getId()), Map.entry("teamId", t.getId()),
                Map.entry("player", p.getFullName()), Map.entry("teamName", t.getName()), Map.entry("amount", b.getAmount()),
                Map.entry("revision", s.getVersion()), Map.entry("photoUrl", Optional.ofNullable(PlayerDto.photoUrl(p)).orElse("")),
                Map.entry("specialCelebration", specialCelebration), Map.entry("clipNumber", clipNumber), Map.entry("manualContinue", s.getPendingResult()!=null)));
    }
    @Transactional public AuctionStateDto unsold(UUID cid,UUID aid){squadConfirmations.assertRosterMutable(cid);Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);requireNoMaximumRound(s);unsoldLocked(cid,a,s);return publish(cid,aid,snapshot(cid,a,s));}
    private void unsoldLocked(UUID cid,Auction a,AuctionState s){
        if(s.getCurrentPlayer()==null)bad("No active player");Player p=s.getCurrentPlayer();
        activeBids(a, p).forEach(bid -> bid.setActive(false));
        p.setStatus(PlayerStatus.UNSOLD);players.save(p);s.setCurrentPlayer(null);states.save(s);
        if (requiresConfirmation(s)) holdResult(s,p);
        else advanceLocked(a,s);
        states.flush();
        broadcaster.broadcastEvent(cid,a.getId(),"PLAYER_UNSOLD",Map.of("playerId",p.getId(),"player",p.getFullName(),"revision",s.getVersion(),"manualContinue",s.getPendingResult()!=null));
    }
    private boolean requiresConfirmation(AuctionState state) {
        return "NPL3".equals(state.getChampionship().getRoomCode());
    }

    private void holdResult(AuctionState state, Player player) {
        state.setPendingResult(player);
        state.setBidDeadline(null);
        states.save(state);
    }

    @Transactional
    public AuctionStateDto continueAuction(UUID cid, UUID aid, long revision) {
        squadConfirmations.assertRosterMutable(cid);
        AuctionState state = lockState(cid, aid);
        if (state.getPendingResult() == null || !Objects.equals(state.getVersion(), revision)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Result already closed or changed");
        }
        Auction auction = state.getAuction();
        state.setPendingResult(null);
        advanceLocked(auction, state);
        return publish(cid, aid, snapshot(cid, auction, state));
    }

    @Transactional public AuctionStateDto next(UUID cid,UUID aid){
        squadConfirmations.assertRosterMutable(cid);
        Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);requireNoMaximumRound(s);if(s.getCurrentPlayer()!=null&&s.getCurrentPlayer().getStatus()==PlayerStatus.ON_BLOCK){s.getCurrentPlayer().setStatus(PlayerStatus.AVAILABLE);players.save(s.getCurrentPlayer());}
        s.setCurrentPlayer(null);advanceLocked(a,s);return publish(cid,aid,snapshot(cid,a,s));
    }
    private void advanceLocked(Auction a,AuctionState s){selectNext(a,s);if(s.getCurrentPlayer()==null){s.setStatus(AuctionStatus.COMPLETED);a.setStatus(AuctionStatus.COMPLETED);s.setBidDeadline(null);Championship c=a.getChampionship();c.setLifecyclePhase(ChampionshipPhase.SQUAD_CONFIRMATION);championships.save(c);}else deadlineIfRunning(s);save(a,s);}

    @Transactional public AuctionStateDto setCurrent(UUID cid,UUID aid,UUID playerId){
        squadConfirmations.assertRosterMutable(cid);
        if(playerId==null)bad("Player is required");Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);Player p=players.findByIdAndChampionshipId(playerId,cid).orElseThrow(()->notFound("Player"));
        if(p.getAuction()==null||!p.getAuction().getId().equals(aid)||(p.getStatus()!=PlayerStatus.AVAILABLE&&p.getStatus()!=PlayerStatus.UNSOLD))bad("Player is not available in this auction");
        if(s.getCurrentPlayer()!=null&&s.getCurrentPlayer().getStatus()==PlayerStatus.ON_BLOCK){s.getCurrentPlayer().setStatus(PlayerStatus.AVAILABLE);players.save(s.getCurrentPlayer());}
        requireNoMaximumRound(s);
        p.setStatus(PlayerStatus.ON_BLOCK);players.save(p);s.setCurrentPlayer(p);s.setLastBidTeamId(null);s.setMaximumBidPassTeamIds(null);if(s.getStatus()==AuctionStatus.COMPLETED){s.setStatus(AuctionStatus.NOT_STARTED);a.setStatus(AuctionStatus.NOT_STARTED);}
        deadlineIfRunning(s);save(a,s);return publish(cid,aid,snapshot(cid,a,s));
    }
    @Transactional public AuctionStateDto resetUnsold(UUID cid,UUID aid){
        squadConfirmations.assertRosterMutable(cid);
        Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);List<Player> list=players.findAllByAuctionIdAndChampionshipIdAndStatusOrderByAuctionOrderAsc(aid,cid,PlayerStatus.UNSOLD);list.forEach(p->p.setStatus(PlayerStatus.AVAILABLE));players.saveAll(list);
        if(s.getStatus()==AuctionStatus.COMPLETED&&!list.isEmpty()){s.setStatus(AuctionStatus.NOT_STARTED);a.setStatus(AuctionStatus.NOT_STARTED);save(a,s);}
        broadcaster.broadcastEvent(cid,aid,"UNSOLD_RESET",Map.of("count",list.size()));return publish(cid,aid,snapshot(cid,a,s));
    }
    @Transactional public PlayerDto basePrice(UUID cid,UUID aid,UUID playerId,BigDecimal amount){
        squadConfirmations.assertRosterMutable(cid);
        Auction a=auction(cid,aid);AuctionState s=locked(cid,aid);if(amount==null||amount.signum()<=0||amount.stripTrailingZeros().scale()>2)bad("Base price must be positive with at most two decimal places");
        BigDecimal ceiling=ruleEvaluator.rules(cid).maximumBid();
        if(ceiling!=null&&amount.compareTo(ceiling)>0)bad("Base price exceeds the configured maximum bid");Player p=players.findByIdAndChampionshipId(playerId,cid).orElseThrow(()->notFound("Player"));
        if(p.getAuction()==null||!p.getAuction().getId().equals(aid)||p.getStatus()==PlayerStatus.SOLD)bad("Player cannot be edited in this auction");if (!activeBids(a, p).isEmpty()) bad("Base price cannot change after bidding starts");
        p.setBasePrice(amount);
        players.save(p);
        if (s.getCurrentPlayer() != null && s.getCurrentPlayer().getId().equals(playerId)) {
            s.setLastBidTeamId(null);s.setMaximumBidPassTeamIds(null);
            deadlineIfRunning(s);
            publish(cid,aid,snapshot(cid,a,s));
        }
        return PlayerDto.from(p);
    }
    @Transactional public Map<String,Object> coinToss(UUID cid,UUID aid,List<UUID> teamIds){
        auction(cid,aid);if(teamIds==null||teamIds.size()<2)bad("At least two teams are required");List<Team> candidates=teamIds.stream().distinct().map(id->teams.findByIdAndChampionshipId(id,cid).orElseThrow(()->notFound("Team"))).toList();
        if(candidates.size()<2)bad("At least two distinct teams are required");
        Team team=candidates.get(drawRandom.nextInt(candidates.size()));Map<String,Object> result=Map.of("winnerTeamId",team.getId().toString(),"winnerTeamName",team.getName());broadcaster.broadcastEvent(cid,aid,"COIN_TOSS",result);return result;
    }

    @Scheduled(fixedDelay=1000L) public void timerSweep(){for(UUID id:states.findExpiredStateIds(Instant.now())){try{transactions.executeWithoutResult(x->processExpired(id));}catch(Exception ex){log.error("Unable to process expired auction state {}",id,ex);}}}
    private void processExpired(UUID id){UUID cidForLock=states.findChampionshipId(id).orElse(null);if(cidForLock==null)return;
        championships.findByIdForUpdate(cidForLock).orElseThrow();
        AuctionState s=states.findByIdForUpdate(id).orElse(null);if (s == null || s.getBidDeadline() == null || Instant.now().isBefore(s.getBidDeadline())) return;
        if (s.getPendingResult() != null) return;
        Auction a = s.getAuction();
        UUID cid = s.getChampionship().getId();
        if (s.getCurrentPlayer() == null) {
            advanceLocked(a, s);
            publish(cid, a.getId(), snapshot(cid, a, s));
            return;
        }
        if (s.getStatus() != AuctionStatus.RUNNING) return;
        AuctionRound round = round(s);
        if (round.tied()) s.setBidDeadline(null);
        else if (round.highest() != null) sellLocked(cid, a, s, round.highest());
        else unsoldLocked(cid, a, s);
        publish(cid, a.getId(), snapshot(cid, a, s));
    }

    private List<Bid> activeBids(Auction auction, Player player) {
        return bids.findAllByAuctionIdAndChampionshipIdAndPlayerAndActiveTrueOrderBySequenceNoDesc(
                auction.getId(), auction.getChampionship().getId(), player);
    }

    private void validateBid(UUID cid, AuctionState state, Team team, Player player, BigDecimal amount) {
        Set<UUID> starIds = Set.copyOf(state.starPlayers());
        Integer starLimit = starIds.contains(player.getId())
                ? starPlayerLimit(starIds.size(), teams.findAllByChampionshipIdOrderByName(cid).size()) : null;
        String reason = ruleEvaluator.evaluate(cid, team, player, amount, starIds, starLimit).unavailableReason();
        if (reason != null) bad(reason);
    }

    private AuctionRound round(AuctionState s) {
        UUID cid = s.getChampionship().getId();
        Player player = s.getCurrentPlayer();
        var rules = ruleEvaluator.rules(cid);
        BigDecimal opening = player.getBasePrice().max(rules.minimumBid());
        List<Team> participants = teams.findAllByChampionshipIdOrderByName(cid);
        Set<UUID> starIds = Set.copyOf(s.starPlayers());
        Integer starLimit = starPlayerLimit(starIds.size(), participants.size());
        Map<UUID,BigDecimal> affordable = new HashMap<>();
        for (Team team : participants) {
            var eligibility = ruleEvaluator.evaluate(cid,team,player,opening,starIds,starLimit);
            if (eligibility.unavailableReason() == null) affordable.put(team.getId(),eligibility.maximumAffordableBid());
        }
        return AuctionRound.calculate(opening,config(cid).getBidIncrement(),rules.maximumBid(),
                affordable,activeBids(s.getAuction(),player),maximumBidPasses(s));
    }

    private AuctionStateDto snapshot(UUID cid,Auction a,AuctionState s){
        // Flush the state revision before emitting it in HTTP or WebSocket snapshots.
        states.flush();
        Player player = s.getCurrentPlayer();
        AuctionRound round = player == null ? null : round(s);
        List<BidDto> history=bids.findTop50ByAuctionIdAndChampionshipIdOrderBySequenceNoDesc(a.getId(),cid).stream().map(BidDto::from).toList();
        BidDto top = round == null || round.highest() == null ? null : BidDto.from(round.highest());
        var participants = teams.findAllByChampionshipIdOrderByName(cid);
        List<TeamDto> teamDtos=participants.stream().map(TeamDto::from).toList();
        int remaining=players.countByAuctionIdAndChampionshipIdAndStatus(a.getId(),cid,PlayerStatus.AVAILABLE);
        TournamentSettings cfg=config(cid);
        var rules = ruleEvaluator.rules(cid);
        List<BidDto> teamBids=player==null?List.of():bids.findCurrentTeamBids(a.getId(),cid,player).stream().map(BidDto::from).toList();
        List<UUID> starPlayers = s.starPlayers();
        Set<UUID> starIds = Set.copyOf(starPlayers);
        Integer starLimit = starPlayerLimit(starIds.size(), participants.size());
        var eligibility=participants.stream().map(t->ruleEvaluator.evaluate(cid,t,player,
                round==null?rules.minimumBid():round.minimum(),starIds,starLimit)).toList();
        Player result = s.getPendingResult();
        Integer pendingClip = null;
        if (result != null && result.getStatus() == PlayerStatus.SOLD && cfg.celebratesSale(result.getSoldPrice())) {
            pendingClip = clipFor(highest(cid,a.getId(),result).getId());
        }
        return new AuctionStateDto(s.getStatus(),player==null?null:PlayerDto.from(player),top,history,teamDtos,
                remaining,s.getBidDeadline(),s.getTimerSeconds(),cfg.getBidIncrement(),cfg.getMaxSquadSize(),
                cfg.getMinMale(),cfg.getMinFemale(),s.getVersion(),teamBids,rules.minimumBid(),
                round==null?rules.maximumBid():round.maximum(),rules.maximumPremiumPurchases(),eligibility,
                round==null?List.of():List.copyOf(round.eligibleLimits().keySet()),round==null?null:round.minimum(),
                round!=null&&round.atMaximum(),round==null?List.of():round.maximumBids().stream()
                        .map(bid->bid.getTeam().getId()).toList(),starPlayers,starLimit,starPlayersEditable(cid,s),rules.maximumBid(),
                result == null ? null : PlayerDto.from(result),pendingClip);
    }

    private void selectNext(Auction a,AuctionState s){
        s.setLastBidTeamId(null);s.setMaximumBidPassTeamIds(null);
        Player p=players.findFirstByAuctionIdAndChampionshipIdAndStatusOrderByAuctionOrderAsc(a.getId(),s.getChampionship().getId(),PlayerStatus.AVAILABLE).orElse(null);
        if(p!=null){p.setStatus(PlayerStatus.ON_BLOCK);players.save(p);}
        s.setCurrentPlayer(p);
    }
    private void deadline(AuctionState s){int seconds=s.getTimerSeconds()==null?30:s.getTimerSeconds();s.setTimerSeconds(seconds);s.setBidDeadline(Instant.now().plusSeconds(seconds));}
    private void deadlineIfRunning(AuctionState s) {
        deadlineIfRunning(s, s.getCurrentPlayer() == null ? null : round(s));
    }
    private void deadlineIfRunning(AuctionState s, AuctionRound round) {
        if (s.getStatus() == AuctionStatus.RUNNING && round != null && !round.tied()) deadline(s);
        else s.setBidDeadline(null);
    }
    private void save(Auction a,AuctionState s){auctions.save(a);states.save(s);}private Auction auction(UUID cid,UUID aid){return auctions.findByIdAndChampionshipId(aid,cid).orElseThrow(()->notFound("Auction"));}
    private static int clipFor(UUID saleId) {
        return Integer.remainderUnsigned((int)(saleId.getMostSignificantBits() >>> 32), 6) + 1;
    }
    private AuctionState locked(UUID cid, UUID aid) {
        AuctionState state = lockState(cid, aid);
        if (state.getPendingResult() != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Close the current result to continue the auction.");
        }
        return state;
    }
    private AuctionState lockState(UUID cid, UUID aid) {
        championships.findByIdForUpdate(cid).orElseThrow(() -> notFound("Championship"));
        AuctionState state = states.findByAuctionIdForUpdate(aid, cid).orElseThrow(() -> notFound("Auction state"));
        if (state.getCurrentPlayer() == null && state.getBidDeadline() != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Wait for the sale celebration to finish");
        }
        return state;
    }
    private TournamentSettings config(UUID cid){return settings.findByChampionshipId(cid).orElseThrow(()->notFound("Tournament settings"));}private Bid highest(UUID cid,UUID aid,Player p){return bids.findFirstByAuctionIdAndChampionshipIdAndPlayerAndActiveTrueOrderBySequenceNoDesc(aid,cid,p).orElseThrow(()->notFound("Active bid"));}
    private AuctionStateDto publish(UUID cid,UUID aid,AuctionStateDto dto){broadcaster.broadcastState(cid,aid,dto);return dto;}private int n(Integer v){return v==null?0:v;}private void bad(String m){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,m);}private ResponseStatusException notFound(String v){return new ResponseStatusException(HttpStatus.NOT_FOUND,v+" not found");}
}