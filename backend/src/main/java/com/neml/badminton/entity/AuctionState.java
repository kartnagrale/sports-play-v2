package com.neml.badminton.entity;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

@Entity
@Table(name = "auction_state", uniqueConstraints = @UniqueConstraint(columnNames = "auction_id"))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AuctionState {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private Long version;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "championship_id", nullable = false)
    private Championship championship;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "auction_id", nullable = false, unique = true)
    private Auction auction;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private AuctionStatus status = AuctionStatus.NOT_STARTED;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "current_player_id")
    private Player currentPlayer;

    // Separate from the active lot, so there is no legal bid or timer during a result.
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "pending_result_player_id")
    private Player pendingResult;

    private Integer timerSeconds;

    private java.time.Instant bidDeadline;

    @Column(name = "last_turn_team_id")
    private UUID lastBidTeamId;

    @Column(name = "maximum_bid_pass_team_ids", columnDefinition = "uuid[]")
    @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.ARRAY)
    private UUID[] maximumBidPassTeamIds;

    @Column(name = "star_player_ids", columnDefinition = "uuid[]")
    @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.ARRAY)
    private UUID[] starPlayerIds;

    public java.util.List<UUID> starPlayers() {
        return starPlayerIds == null ? java.util.List.of() : java.util.List.of(starPlayerIds);
    }
}
