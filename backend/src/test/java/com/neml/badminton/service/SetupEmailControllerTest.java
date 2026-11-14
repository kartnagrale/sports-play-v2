package com.neml.badminton.service;

import com.neml.badminton.controller.SetupEmailController;
import com.neml.badminton.entity.User;
import com.neml.badminton.repository.UserRepository;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class SetupEmailControllerTest {
    final ChampionshipService championships = mock(ChampionshipService.class);
    final UserRepository users = mock(UserRepository.class);
    final ResendMailSender mail = mock(ResendMailSender.class);
    final SetupEmailController controller = new SetupEmailController(championships, users, mail);
    final UUID cid = UUID.randomUUID(), uid = UUID.randomUUID();
    final User actor = User.builder().id(UUID.randomUUID()).build();
    final AccountActivationService.Invitation invitation = new AccountActivationService.Invitation("/activate#token=test", Instant.now().plusSeconds(60));

    @Test void providerRunsAfterAuthorizedSetupAndFailurePreservesManualLink() {
        when(users.findById(uid)).thenReturn(Optional.of(User.builder().email("tester@example.com").build()));
        when(championships.reissueSetup(cid, uid, actor)).thenReturn(invitation);
        var result = controller.send(cid, uid, actor);
        assertThat(result.status()).isEqualTo("FAILED");
        assertThat(result.invitation()).isEqualTo(invitation);
        var order = inOrder(mail, championships);
        order.verify(mail).checkRecipient("tester@example.com");
        order.verify(championships).reissueSetup(cid, uid, actor);
        order.verify(mail).sendSetup(eq("tester@example.com"), eq(invitation), startsWith("setup/"));
    }
    @Test void disallowedRecipientDoesNotRotateToken() {
        when(users.findById(uid)).thenReturn(Optional.of(User.builder().email("tester@example.com").build()));
        doThrow(new IllegalArgumentException("not allowed")).when(mail).checkRecipient(anyString());
        assertThatThrownBy(() -> controller.send(cid, uid, actor)).hasMessage("not allowed");
        verifyNoInteractions(championships);
    }
    @Test void rejectedMembershipNeverSendsEmail() {
        when(users.findById(uid)).thenReturn(Optional.of(User.builder().email("tester@example.com").build()));
        when(championships.reissueSetup(cid, uid, actor)).thenThrow(new IllegalArgumentException("forbidden"));
        assertThatThrownBy(() -> controller.send(cid, uid, actor)).hasMessage("forbidden");
        verify(mail, never()).sendSetup(anyString(), any(), anyString());
    }
}
