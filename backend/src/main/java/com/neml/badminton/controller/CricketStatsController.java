package com.neml.badminton.controller;

import com.neml.badminton.dto.CricketDtos.TournamentStatsDto;
import com.neml.badminton.service.CricketScoringService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/championships/{championshipId}/cricket/stats")
public class CricketStatsController {
    private final CricketScoringService scoring;

    @GetMapping
    @PreAuthorize("@championshipSecurity.canView(#championshipId,authentication)")
    public TournamentStatsDto tournament(@PathVariable UUID championshipId) {
        return scoring.tournamentStats(championshipId);
    }
}
