package com.neml.badminton.controller;

import com.neml.badminton.dto.ChampionshipDtos.*;
import com.neml.badminton.entity.User;
import com.neml.badminton.service.ChampionshipService;
import com.neml.badminton.service.ResendMailSender;
import com.neml.badminton.service.AccountActivationService.Invitation;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.*;

@RestController
@RequestMapping("/api/championships")
public class ChampionshipController {
    private final ChampionshipService service;
    private final ResendMailSender mail;
    public ChampionshipController(ChampionshipService service, ResendMailSender mail) { this.service = service; this.mail = mail; }

    @PostMapping
    @PreAuthorize("hasRole('SUPER_ADMIN')")
    public CreateChampionshipResponse create(@Valid @RequestBody CreateChampionshipRequest req) {
        // The transactional service returns only after commit. Never email a rolled-back account.
        var created = service.create(req);
        var admin = created.admin();
        return new CreateChampionshipResponse(created.championship(), admin.withEmailStatus(
                mail.sendProvisioned(admin.email(), new Invitation(admin.setupPath(), admin.setupExpiresAt()), admin.userId())));
    }
    @GetMapping
    @PreAuthorize("hasAnyRole('SUPER_ADMIN', 'USER')")
    public List<ChampionshipDto> list(@AuthenticationPrincipal User user) { return service.listFor(user); }
    @PostMapping("/join-room") public JoinRoomResponse join(@Valid @RequestBody JoinRoomRequest req) { return service.join(req); }

    @GetMapping("/{championshipId}")
    @PreAuthorize("@championshipSecurity.canView(#championshipId, authentication)")
    public ChampionshipDto get(@PathVariable UUID championshipId) { return service.get(championshipId); }

    @PostMapping("/{championshipId}/roles")
    @PreAuthorize("@championshipSecurity.canManage(#championshipId, authentication)")
    public ResponseEntity<Void> assign(@PathVariable UUID championshipId, @Valid @RequestBody AssignRoleRequest req) {
        service.assign(championshipId, req); return ResponseEntity.noContent().build();
    }

    @PostMapping("/{championshipId}/accounts/{userId}/setup")
    @PreAuthorize("hasRole('SUPER_ADMIN') or @championshipSecurity.canManage(#championshipId, authentication)")
    public com.neml.badminton.service.AccountActivationService.Invitation reissueSetup(@PathVariable UUID championshipId,
            @PathVariable UUID userId,@AuthenticationPrincipal User actor){
        return service.reissueSetup(championshipId,userId,actor);
    }

    @GetMapping("/{championshipId}/settings")
    @PreAuthorize("@championshipSecurity.canManage(#championshipId, authentication)")
    public ChampionshipSettingsDto settings(@PathVariable UUID championshipId) { return service.settings(championshipId); }

    @PutMapping("/{championshipId}/settings")
    @PreAuthorize("@championshipSecurity.canManage(#championshipId, authentication)")
    public ChampionshipSettingsDto configure(@PathVariable UUID championshipId,
                                              @Valid @RequestBody ConfigureChampionshipRequest req) {
        return service.configure(championshipId, req);
    }

    @PostMapping("/{championshipId}/admin/teams")
    @PreAuthorize("@championshipSecurity.canManage(#championshipId, authentication)")
    public ProvisionedTeamDto createTeamCaptain(@PathVariable UUID championshipId,
                                                @Valid @RequestBody CreateTeamCaptainRequest req) {
        var created = service.createTeamCaptain(championshipId, req);
        return created.withEmailStatus(mail.sendProvisioned(created.captainEmail(),
                new Invitation(created.setupPath(), created.setupExpiresAt()), created.captainUserId()));
    }
}
