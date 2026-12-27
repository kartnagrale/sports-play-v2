package com.neml.badminton.seed;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.neml.badminton.entity.*;
import com.neml.badminton.repository.*;
import com.neml.badminton.service.ChampionshipService;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.io.File;
import java.math.BigDecimal;
import java.util.*;

@Component
@RequiredArgsConstructor
@ConditionalOnProperty("npl.import-file")
public class NplImport implements CommandLineRunner {
    private final EntityManager db;
    private final ChampionshipService service;
    private final ChampionshipRepository championships;
    private final CompetitionConfigurationRepository competitions;
    private final AuctionConfigurationRepository configurations;
    private final UserRepository users;
    private final ObjectMapper mapper;
    private final Environment environment;
    private final PasswordEncoder encoder;
    private final JdbcTemplate jdbc;

    record Entry(String email, String name, Gender gender, String role, String login,
                 String password, Map<String,Object> preference) {}
    record Registration(Entry admin, List<Entry> participants, String preferenceOwnerEmail) {}

    private User account(Entry entry) {
        if (users.findByEmail(entry.login()).isPresent() || users.findByEmail(entry.email()).isPresent())
            throw new IllegalArgumentException("Existing identity requires manual reconciliation");
        return users.save(User.builder().email(entry.login()).fullName(entry.name())
                .passwordHash(encoder.encode(entry.password())).role(Role.USER).build());
    }

    @Override
    @Transactional
    public void run(String... args) throws Exception {
        if (championships.existsByRoomCodeIgnoreCase("NPL3")) throw new IllegalStateException("Room already exists");
        Registration input = mapper.readValue(new File(environment.getRequiredProperty("npl.import-file")), Registration.class);
        var rows = input.participants();
        var captains = rows.stream().filter(p -> p.login() != null).toList();
        var pool = rows.stream().filter(p -> p.login() == null).toList();
        if (rows.size() != 44 || captains.size() != 4 || pool.stream().filter(p -> p.gender()==Gender.FEMALE).count()!=11
                || rows.stream().map(p -> p.email().toLowerCase(Locale.ROOT)).distinct().count()!=44)
            throw new IllegalArgumentException("Check confirmed roster and captain assignments");
        if (captains.stream().noneMatch(p -> p.email().equalsIgnoreCase(input.preferenceOwnerEmail())))
            throw new IllegalArgumentException("Preference owner must be a confirmed captain");
        User admin = account(input.admin());
        Championship c = championships.save(Championship.builder().name("NPL Season 3").roomCode("NPL3")
                .sportType("CRICKET").createdBy(admin).status(ChampionshipStatus.ACTIVE)
                .lifecyclePhase(ChampionshipPhase.PLAYER_REGISTRATION).build());
        service.initializeConfigurations(c);
        var competition = competitions.findByChampionshipId(c.getId()).orElseThrow();
        competition.setMinimumRosterSize(11);
        competition.setMaximumRosterSize(11);
        BigDecimal purse = BigDecimal.valueOf(100000);
        BigDecimal base = BigDecimal.valueOf(5000);
        BigDecimal step = BigDecimal.valueOf(500);
        var config = configurations.findFirstByChampionshipIdOrderByConfigurationVersionDesc(c.getId()).orElseThrow();
        config.setMinimumRosterSize(11);
        config.setMaximumRosterSize(11);
        config.setTeamBudget(purse);
        config.setCaptainPreassignmentRequired(true);
        config.setMinimumBid(base);
        config.setBidIncrement(step);
        db.persist(TournamentSettings.builder().championship(c).maxSquadSize(11).minMale(1).minFemale(2)
                .purseLimit(purse).playerBasePrice(base).bidIncrement(step).build());
        db.persist(ChampionshipRole.builder().championship(c).user(admin).role(ChampionshipRoleType.CHAMPIONSHIP_ADMIN).build());
        Auction auction = Auction.builder().championship(c).name("NPL Season 3 Auction").build();
        db.persist(auction);
        db.persist(AuctionState.builder().championship(c).auction(auction).status(AuctionStatus.NOT_STARTED).timerSeconds(30).build());
        Map<String, Object> preferences = new HashMap<>();
        int order = 0;
        for (Entry row : pool) {
            if (users.existsByEmail(row.email()))
                throw new IllegalArgumentException("Existing player identity requires reconciliation");
            Player player = Player.builder().championship(c).auction(auction).fullName(row.name()).gender(row.gender())
                    .skillLevel(row.role()).basePrice(base).auctionOrder(++order).status(PlayerStatus.AVAILABLE).build();
            db.persist(player);
            if (row.preference()!=null) preferences.put(player.getId().toString(),row.preference());
        }
        int index = 0;
        for (Entry row : captains) {
            User captain = account(row);
            Team team = Team.builder().championship(c).name(row.name()).shortCode("T"+(++index))
                    .primaryColor(List.of("#14b8a6","#818cf8","#fb923c","#f472b6").get(index-1))
                    .purseTotal(purse).purseRemaining(purse).maleCount(1).femaleCount(0).build();
            db.persist(team);
            var role = ChampionshipRole.builder().championship(c).user(captain).team(team)
                    .role(ChampionshipRoleType.TEAM_CAPTAIN).build();
            db.persist(role);
            db.flush();
            // The retained captain counts toward the playing XI, outside the draw and purse.
            db.persist(Player.builder().championship(c).team(team).fullName(row.name()).gender(row.gender())
                    .skillLevel(row.role()).basePrice(BigDecimal.ZERO).captainUserId(captain.getId())
                    .status(PlayerStatus.PREASSIGNED).build());
            db.flush();
            var defaults = new HashMap<String,Object>();
            defaults.put("captain",row.role());
            if (row.email().equalsIgnoreCase(input.preferenceOwnerEmail())) defaults.put("players",preferences);
            jdbc.update("insert into auction_strategy(role_id,preferences) values (?,?::jsonb)",
                    role.getId(), mapper.writeValueAsString(defaults));
        }
    }
}