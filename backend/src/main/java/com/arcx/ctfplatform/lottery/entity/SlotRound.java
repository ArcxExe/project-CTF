package com.arcx.ctfplatform.lottery.entity;

import com.arcx.ctfplatform.lottery.entity.SlotConfig.Symbol;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.util.List;

@Entity
@Table(name = "slot_rounds")
@Getter @Setter
public class SlotRound extends CarryRound {
    @JdbcTypeCode(SqlTypes.JSON)
    private Draw draw;

    // The two optional fields are absent in spins made before bonus combinations were added.
    public record Draw(List<Symbol> cells, Integer line, int matched, int multiplier,
                       SlotConfig.Bonus bonus, List<Integer> highlights) {}
}
