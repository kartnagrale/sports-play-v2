package com.neml.badminton.controller;

import com.neml.badminton.entity.User;
import com.neml.badminton.repository.UserRepository;
import com.neml.badminton.service.AccountActivationService.Invitation;
import com.neml.badminton.service.ChampionshipService;
import com.neml.badminton.service.ResendMailSender;
import java.util.UUID;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.NOT_FOUND;

@RestController
@RequestMapping("/api/championships")
public class SetupEmailController {
    private final ChampionshipService championships;
    private final UserRepository users;
    private final ResendMailSender mail;
    public SetupEmailController(ChampionshipService championships, UserRepository users, ResendMailSender mail) {
        this.championships = championships; this.users = users; this.mail = mail;
    }
    public record Result(String status, Invitation invitation) {}

    @PostMapping("/{championshipId}/accounts/{userId}/setup-email")
    @PreAuthorize("hasRole('SUPER_ADMIN') or @championshipSecurity.canManage(#championshipId, authentication)")
    public Result send(@PathVariable UUID championshipId, @PathVariable UUID userId,
            @AuthenticationPrincipal User actor) {
        // Reject disabled delivery/invalid addresses before rotating an existing link.
        var user = users.findById(userId).orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Account not found"));
        mail.checkRecipient(user.getEmail());
        // Existing service verifies tenant membership and admin/captain provisioning rules.
        // Its transaction completes before any external email is sent.
        var invitation = championships.reissueSetup(championshipId, userId, actor);
        boolean accepted = mail.sendSetup(user.getEmail(), invitation, "setup/" + UUID.randomUUID());
        // Always return the newly rotated link for manual sharing if the provider fails.
        return new Result(accepted ? "ACCEPTED" : "FAILED", invitation);
    }
}
