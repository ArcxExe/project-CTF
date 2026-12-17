package com.arcx.ctfplatform.lottery.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "blackjack_rounds")
@Getter
@Setter
public class BlackjackRound {
    @Id @GeneratedValue private UUID id;
    @Version private int version;
    private UUID studentId;
    private UUID competitionId;
    @Enumerated(EnumType.STRING)
    private LotteryStakeSource stakeSource;
    private Integer stakeSlot;
    private BigDecimal stake;
    private BigDecimal stakeLimit;
    private int dealerEdge;
    private Instant createdAt;
    private Instant deadline;
    private Instant finishedAt;
    private BigDecimal delta;
    private BigDecimal remaining = BigDecimal.ZERO;
    @JdbcTypeCode(SqlTypes.JSON)
    private List<LotteryAllocation> transfers = List.of();

    @JdbcTypeCode(SqlTypes.JSON)
    private Board board;

    // Only the server stores the undealt cards and the dealer's hole card.
    // Older JSON snapshots do not contain the deal mode. A loss alone cannot identify it.
    public record Board(List<Integer> deck, List<Integer> dealer, List<Hand> hands, int turn,
                        Boolean predetermined) {}
    public record Hand(List<Integer> cards, int multiplier) {}
}
