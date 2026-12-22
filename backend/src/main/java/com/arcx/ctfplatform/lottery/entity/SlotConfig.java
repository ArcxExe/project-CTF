package com.arcx.ctfplatform.lottery.entity;

import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import jakarta.persistence.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.List;
import java.util.Map;

@Entity
@Table(name = "slot_config")
@Getter @Setter
public class SlotConfig {
    @Id private short id;
    @Version private int version;
    @JdbcTypeCode(SqlTypes.JSON)
    private Rules rules;

    public enum Symbol {
        CHERRY(2,3,6), LEMON(2,4,8), PLUM(2,5,10), ORANGE(3,6,12),
        GRAPES(3,7,14), MELON(4,8,20), STAR(5,12,30), SEVEN(7,20,50);

        public final List<Integer> payouts;
        Symbol(int three, int four, int five) { payouts = List.of(three, four, five); }
    }

    public enum Bonus {
        FRUITS(5), BASKET(8), STARS(10), ORCHARD(40), SEVENS(100);

        public final int multiplier;
        Bonus(int multiplier) { this.multiplier = multiplier; }
    }

    public record Levels(@Min(12) @Max(999) int superWin, @Min(13) @Max(1000) int megaWin,
                         @Min(50) @Max(200) int speedPercent) {}

    public record Paytable(
            @NotNull Map<Symbol, @NotNull @Size(min=3, max=3) List<@NotNull @Min(2) @Max(1000) Integer>> payouts,
            @NotNull Map<Bonus, @NotNull @Min(2) @Max(1000) Integer> bonuses,
            @NotNull Map<Symbol, @NotNull @Size(min=3, max=3) List<@NotNull @Min(0) @Max(1000) Integer>> factors,
            @NotNull @Valid Levels levels,
            @NotNull @Size(min=1, max=243) List<@NotNull @Pattern(regexp="[012]{5}") String> lines) {}

    public record Rules(@NotNull Boolean enabled, @NotNull @Min(0) @Max(100) Integer winChance,
                        @NotNull Map<Symbol, @NotNull @Min(1) @Max(1000) Integer> symbols,
                        @NotNull @Size(min=3, max=3) List<@NotNull @Min(1) @Max(1000) Integer> lengths,
                        @NotNull Map<LotteryStakeSource, @NotNull Limit> limits,
                        @NotNull Map<Bonus, @NotNull @Min(0) @Max(10000) Integer> bonusRates,
                        @NotNull @Valid Paytable table) {}
}
