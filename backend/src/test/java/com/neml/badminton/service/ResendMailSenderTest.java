package com.neml.badminton.service;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class ResendMailSenderTest {
    @Test void disabledOrInvalidDeliveryFailsButAnyValidRecipientIsAllowed() {
        var disabled = new ResendMailSender(false, "", "", "");
        assertThatThrownBy(() -> disabled.checkRecipient("tester@example.com")).hasMessageContaining("not configured");
        var sender = sender(noNetworkBuilder());
        assertThatThrownBy(() -> sender.checkRecipient(" ")).hasMessageContaining("invalid");
        assertThatThrownBy(() -> sender.checkRecipient("person@example.com\r\nBcc: other@example.com")).hasMessageContaining("invalid");
        assertThatCode(() -> sender.checkRecipient("stranger@example.com")).doesNotThrowAnyException();
        assertThatCode(() -> sender.checkRecipient("TESTER@example.com")).doesNotThrowAnyException();
    }
    @Test void enabledDeliveryRequiresHttpsAndCredentials() {
        assertThatThrownBy(() -> new ResendMailSender(true, "key", "PlayArc <notify@playarc.tech>",
                "http://demo.playarc.tech", RestClient.builder())).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ResendMailSender(true, "", "PlayArc <notify@playarc.tech>",
                "https://demo.playarc.tech", RestClient.builder())).isInstanceOf(IllegalArgumentException.class);
    }
    @Test void sendsExpectedPayloadAndAcceptsProviderId() {
        var builder = RestClient.builder();
        var server = MockRestServiceServer.bindTo(builder).build();
        var sender = sender(builder);
        server.expect(requestTo("https://api.resend.com/emails"))
                .andExpect(header("Authorization", "Bearer test-key"))
                .andExpect(header("Idempotency-Key", "setup/test"))
                .andExpect(jsonPath("$.to[0]").value("tester@example.com"))
                .andExpect(jsonPath("$.text").value(org.hamcrest.Matchers.containsString("https://demo.playarc.tech/activate#token=")))
                .andRespond(withSuccess("{\"id\":\"provider-id\"}", MediaType.APPLICATION_JSON));
        assertThat(sender.sendSetup("tester@example.com", invitation(), "setup/test")).isTrue();
        server.verify();
    }
    @Test void providerFailureIsReportedWithoutLeakingResponseBody() {
        var builder = RestClient.builder();
        var server = MockRestServiceServer.bindTo(builder).build();
        var sender = sender(builder);
        server.expect(requestTo("https://api.resend.com/emails"))
                .andRespond(withStatus(org.springframework.http.HttpStatus.TOO_MANY_REQUESTS).body("private provider detail"));
        assertThat(sender.sendSetup("tester@example.com", invitation(), "setup/test")).isFalse();
        server.verify();
    }
    @Test void malformedOrExpiredSetupPathsAreNeverSent() {
        var sender = sender(noNetworkBuilder());
        assertThatThrownBy(() -> sender.sendSetup("tester@example.com",
                new AccountActivationService.Invitation("https://evil.example", Instant.now().plusSeconds(30)), "test"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> sender.sendSetup("tester@example.com",
                new AccountActivationService.Invitation(invitation().setupPath(), Instant.EPOCH), "test"))
                .isInstanceOf(IllegalArgumentException.class);
    }
    @Test void automaticSendUsesStableAccountKeyAndAllowsANewRecipient() {
        var builder=RestClient.builder();
        var server=MockRestServiceServer.bindTo(builder).build();
        var sender=sender(builder);
        var id=java.util.UUID.randomUUID();
        server.expect(requestTo("https://api.resend.com/emails"))
                .andExpect(header("Idempotency-Key","setup/initial/"+id))
                .andExpect(jsonPath("$.to[0]").value("new-admin@another-domain.example"))
                .andRespond(withSuccess("{\"id\":\"provider-id\"}",MediaType.APPLICATION_JSON));
        assertThat(sender.sendProvisioned("new-admin@another-domain.example",invitation(),id)).isEqualTo("ACCEPTED");
        server.verify();
    }
    @Test void automaticSendReportsDisabledAndProviderFailureWithoutThrowing() {
        assertThat(new ResendMailSender(false,"","","").sendProvisioned("person@example.com",invitation(),java.util.UUID.randomUUID())).isEqualTo("DISABLED");
        var builder=RestClient.builder();
        var server=MockRestServiceServer.bindTo(builder).build();
        var sender=sender(builder);
        server.expect(requestTo("https://api.resend.com/emails")).andRespond(withServerError());
        assertThat(sender.sendProvisioned("new-admin@example.com",invitation(),java.util.UUID.randomUUID())).isEqualTo("FAILED");
        server.verify();
    }
    private ResendMailSender sender(RestClient.Builder builder) {
        return new ResendMailSender(true, "test-key", "PlayArc <notify@playarc.tech>",
                "https://demo.playarc.tech", builder);
    }
    private RestClient.Builder noNetworkBuilder() {
        var builder = RestClient.builder();
        MockRestServiceServer.bindTo(builder).build();
        return builder;
    }
    private AccountActivationService.Invitation invitation() {
        return new AccountActivationService.Invitation("/activate#token=" + "a".repeat(43), Instant.now().plusSeconds(300));
    }
}
