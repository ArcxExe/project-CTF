package com.arcx.ctfplatform.lottery.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.util.List;

@Entity
@Table(name = "blackjack_rounds")
@Getter
@Setter
public class BlackjackRound extends ScoreRound {
    private BigDecimal stakeLimit;
    private int dealerEdge;

    @JdbcTypeCode(SqlTypes.JSON)
    private Board board;

    // Only the server stores the undealt cards and the dealer's hole card.
    // Older JSON snapshots do not contain the deal mode. A loss alone cannot identify it.
    public record Board(List<Integer> deck, List<Integer> dealer, List<Hand> hands, int turn,
                        Boolean predetermined) {}
    public record Hand(List<Integer> cards, int multiplier) {}
}
