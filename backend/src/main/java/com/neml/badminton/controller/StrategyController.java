package com.neml.badminton.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.neml.badminton.entity.*;
import com.neml.badminton.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/championships/{cid}/strategy")
@Transactional
public class StrategyController {
    private final ChampionshipRoleRepository roles;
    private final TournamentSettingsRepository settings;
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    private ChampionshipRole captain(UUID cid, User user) {
        var denied = new ResponseStatusException(HttpStatus.FORBIDDEN, "Captain access required");
        if (user == null || user.getRole()!=Role.USER) throw denied;
        return roles.findByUserIdAndChampionshipId(user.getId(),cid)
                .filter(r -> r.getRole()==ChampionshipRoleType.TEAM_CAPTAIN && r.getTeam()!=null
                        && "NPL3".equals(r.getChampionship().getRoomCode()))
                .orElseThrow(() -> denied);
    }

    @GetMapping
    public Map<String,Object> read(@PathVariable UUID cid,@AuthenticationPrincipal User user) throws Exception {
        var role = captain(cid,user);
        var rules = settings.findByChampionshipId(cid).orElseThrow();
        var row = jdbc.queryForMap("select preferences::text as prefs, revision from auction_strategy where role_id=?",role.getId());
        return Map.of("preferences",mapper.readTree((String)row.get("prefs")), "revision", row.get("revision"),
                "team",role.getTeam().getId(),"base",rules.getPlayerBasePrice());
    }

    public record Change(long version, JsonNode payload) {}

    @PutMapping
    public long save(@PathVariable UUID cid,@AuthenticationPrincipal User user,@RequestBody Change change) {
        return record(cid,user,change,true);
    }

    @PostMapping("/recommendations")
    public void log(@PathVariable UUID cid,@AuthenticationPrincipal User user,@RequestBody Change change) {
        record(cid,user,change,false);
    }

    private long record(UUID cid, User user, Change change, boolean edit) {
        UUID id = captain(cid,user).getId();
        if (change.payload()==null || !change.payload().isObject() || change.payload().toString().length()>65536
                || change.version()<0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String json = change.payload().toString();
        if (edit && jdbc.update("update auction_strategy set preferences=?::jsonb,revision=revision+1 where role_id=? and revision=?",
                json,id,change.version())!=1) throw new ResponseStatusException(HttpStatus.CONFLICT,"Reload preferences");
        jdbc.update("insert into auction_strategy_audit(role_id,event_version,event_type,payload) values (?,?,?,?::jsonb)",
                id,change.version(),edit?"PREFERENCES":"CLIENT_PROJECTION",json);
        return change.version()+1;
    }
}