package com.neml.badminton.controller;

import com.neml.badminton.dto.ChampionshipDtos.*;
import com.neml.badminton.service.*;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class AutomaticInvitationTest {
    final ChampionshipService service=mock(ChampionshipService.class);
    final ResendMailSender mail=mock(ResendMailSender.class);
    final ChampionshipController controller=new ChampionshipController(service,mail);
    final UUID userId=UUID.randomUUID(),cid=UUID.randomUUID();
    final String email="new-recipient@example.com",path="/activate#token="+"a".repeat(43);
    final Instant expires=Instant.now().plusSeconds(300);

    @Test void administratorCreationAutomaticallySendsItsCommittedInvitation() {
        var request=new CreateChampionshipRequest("Auto email","BADMINTON",null,null,false,"Admin",email,"9999999999");
        var admin=new ProvisionedAdminDto(userId,"Admin",email,"9999999999",path,expires,true,"NOT_ATTEMPTED");
        when(service.create(request)).thenReturn(new CreateChampionshipResponse(null,admin));
        when(mail.sendProvisioned(eq(email),any(),eq(userId))).thenReturn("ACCEPTED");
        var result=controller.create(request);
        assertThat(result.admin().emailStatus()).isEqualTo("ACCEPTED");
        assertThat(result.admin().setupPath()).isEqualTo(path);
        var order=inOrder(service,mail);
        order.verify(service).create(request);
        order.verify(mail).sendProvisioned(email,new AccountActivationService.Invitation(path,expires),userId);
    }
    @Test void captainCreationAutomaticallySendsAndReturnsDeliveryFailureWithoutLosingAccount() {
        var request=new CreateTeamCaptainRequest("Team","TM",null,null,"Captain",email,"9999999999");
        var captain=new ProvisionedTeamDto(UUID.randomUUID(),"Team","TM",userId,"Captain",email,"9999999999",path,expires,true,"NOT_ATTEMPTED");
        when(service.createTeamCaptain(cid,request)).thenReturn(captain);
        when(mail.sendProvisioned(eq(email),any(),eq(userId))).thenReturn("FAILED");
        var result=controller.createTeamCaptain(cid,request);
        assertThat(result.emailStatus()).isEqualTo("FAILED");
        assertThat(result.captainUserId()).isEqualTo(userId);
        assertThat(result.setupPath()).isEqualTo(path);
        var order=inOrder(service,mail);
        order.verify(service).createTeamCaptain(cid,request);
        order.verify(mail).sendProvisioned(email,new AccountActivationService.Invitation(path,expires),userId);
    }
    @Test void failedProvisioningNeverEmailsAnUncommittedAccount() {
        when(service.create(any())).thenThrow(new IllegalStateException("Transaction rejected"));
        assertThatThrownBy(()->controller.create(null)).isInstanceOf(IllegalStateException.class);
        verifyNoInteractions(mail);
    }
}
