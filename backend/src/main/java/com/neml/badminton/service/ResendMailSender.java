package com.neml.badminton.service;

import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;
import static org.springframework.http.HttpStatus.*;

/** Account invitation delivery; no credentials or message bodies are logged. */
@Service
public class ResendMailSender {
    private final boolean enabled;
    private final String from;
    private final String origin;
    private final RestClient client;

    @org.springframework.beans.factory.annotation.Autowired
    public ResendMailSender(@Value("${app.email.enabled:false}") boolean enabled,
            @Value("${app.email.api-key:}") String key,
            @Value("${app.email.from:}") String from,
            @Value("${app.email.public-origin:}") String origin) {
        this(enabled, key, from, origin, builder());
    }

    ResendMailSender(boolean enabled, String key, String from, String origin,
            RestClient.Builder builder) {
        this.enabled = enabled;
        this.from = from;
        this.origin = origin;
        if (enabled) {
            URI uri = URI.create(origin);
            if (key.isBlank() || from.isBlank() || from.contains("\r") || from.contains("\n")
                    || !"https".equals(uri.getScheme()) || uri.getHost() == null
                    || uri.getUserInfo() != null || uri.getQuery() != null || uri.getFragment() != null
                    || (uri.getPath() != null && !uri.getPath().isEmpty())) {
                throw new IllegalArgumentException("Email requires credentials, sender and HTTPS origin without a path");
            }
        }
        this.client = builder.baseUrl("https://api.resend.com")
                .defaultHeader("Authorization", "Bearer " + key).build();
    }

    private static RestClient.Builder builder() {
        var factory = new SimpleClientHttpRequestFactory() {
            @Override protected void prepareConnection(java.net.HttpURLConnection connection, String method)
                    throws java.io.IOException {
                super.prepareConnection(connection, method);
                connection.setInstanceFollowRedirects(false);
            }
        };
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(10));
        return RestClient.builder().requestFactory(factory);
    }

    public void checkRecipient(String recipient) {
        if (!enabled) throw new ResponseStatusException(SERVICE_UNAVAILABLE, "Email is not configured");
        if (recipient == null || recipient.isBlank() || recipient.contains("\r") || recipient.contains("\n"))
            throw new ResponseStatusException(BAD_REQUEST, "Email address is invalid");
    }

    /** Called by the provisioning controller only after the creation transaction commits.
     * A provider failure must not roll back the newly created account or its setup link. */
    public String sendProvisioned(String recipient, AccountActivationService.Invitation invitation, UUID userId) {
        if (!enabled) return "DISABLED";
        try {
            return sendSetup(recipient, invitation, "setup/initial/" + userId) ? "ACCEPTED" : "FAILED";
        } catch (RuntimeException exception) {
            return "FAILED";
        }
    }

    public boolean sendSetup(String recipient, AccountActivationService.Invitation invitation, String deliveryKey) {
        checkRecipient(recipient);
        if (!invitation.setupPath().matches("/activate#token=[A-Za-z0-9_-]{43}")
                || !invitation.expiresAt().isAfter(Instant.now()))
            throw new IllegalArgumentException("Invalid setup invitation");
        String text = "You have been invited to PlayArc. Set your password using this one-time link:\n\n"
                + origin + invitation.setupPath() + "\n\nExpires: " + invitation.expiresAt()
                + "\nIf you were not expecting this invitation, ignore this email.";
        try {
            var response = client.post().uri("/emails").header("Idempotency-Key", deliveryKey)
                    .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                    .body(Map.of("from", from, "to", List.of(recipient), "subject", "Set up your PlayArc account", "text", text))
                    .retrieve().body(Map.class);
            return response != null && response.get("id") instanceof String id && !id.isBlank();
        } catch (org.springframework.web.client.RestClientException exception) {
            // Never propagate provider response bodies, which can contain private values.
            return false;
        }
    }
}
