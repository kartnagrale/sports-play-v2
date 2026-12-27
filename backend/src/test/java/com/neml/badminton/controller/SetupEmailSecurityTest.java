package com.neml.badminton.controller;

import com.neml.badminton.config.SecurityConfig;
import com.neml.badminton.entity.*;
import com.neml.badminton.repository.*;
import com.neml.badminton.security.*;
import com.neml.badminton.service.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers=SetupEmailController.class, properties="app.cors.allowed-origins=http://localhost:3000")
@Import({SecurityConfig.class, JwtAuthFilter.class, ChampionshipSecurity.class, TokenAuthenticationService.class,
        com.neml.badminton.config.AllowedOrigins.class})
class SetupEmailSecurityTest {
    @Autowired MockMvc mvc;
    @MockBean ChampionshipService championships;
    @MockBean UserRepository users;
    @MockBean ChampionshipRoleRepository roles;
    @MockBean JwtService jwt;
    @MockBean ResendMailSender mail;
    final UUID cid = UUID.randomUUID(), uid = UUID.randomUUID();
    String path() { return "/api/championships/" + cid + "/accounts/" + uid + "/setup-email"; }
    UsernamePasswordAuthenticationToken auth(Object principal, String role) {
        return new UsernamePasswordAuthenticationToken(principal, null, List.of(new SimpleGrantedAuthority("ROLE_" + role)));
    }
    @Test void anonymousAndViewerCannotSend() throws Exception {
        mvc.perform(post(path()).with(csrf())).andExpect(status().isUnauthorized());
        mvc.perform(post(path()).with(csrf()).with(authentication(auth(new ViewerPrincipal(cid), "VIEWER"))))
                .andExpect(status().isForbidden());
        verifyNoInteractions(mail, championships);
    }
    @Test void captainAndForeignChampionshipAdminCannotSend() throws Exception {
        var user = User.builder().id(UUID.randomUUID()).role(Role.USER).build();
        mvc.perform(post(path()).with(csrf()).with(authentication(auth(user, "USER"))))
                .andExpect(status().isForbidden());
        verifyNoInteractions(mail, championships);
    }
    @Test void csrfIsRequiredEvenForSuperAdmin() throws Exception {
        var admin = User.builder().id(UUID.randomUUID()).role(Role.SUPER_ADMIN).build();
        mvc.perform(post(path()).with(authentication(auth(admin, "SUPER_ADMIN"))))
                .andExpect(status().isForbidden());
        verifyNoInteractions(mail, championships);
    }
    @Test void superAdminReceivesExplicitProviderAcceptance() throws Exception {
        var admin = User.builder().id(UUID.randomUUID()).role(Role.SUPER_ADMIN).build();
        when(users.findById(uid)).thenReturn(Optional.of(User.builder().id(uid).email("tester@example.com").build()));
        when(championships.reissueSetup(cid, uid, admin)).thenReturn(
                new AccountActivationService.Invitation("/activate#token=test", Instant.now().plusSeconds(300)));
        when(mail.sendSetup(anyString(), any(), anyString())).thenReturn(true);
        mvc.perform(post(path()).with(csrf()).with(authentication(auth(admin, "SUPER_ADMIN"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACCEPTED"));
    }
}
