package com.arcx.ctfplatform.lottery.dto;

import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

public final class DropDto {
    private DropDto() {}

    public enum Theme { ICE, EMBER, VIOLET, MINT, GOLD, ROSE }
    public enum Model { CLASSIC, CHEST, VAULT }
    public enum Trim { STEEL, BRASS, GRAPHITE }
    public enum Emblem { CTF, STAR, GEM, NONE }
    public enum Placement { BADGE, COVER }
    public enum Mode { ALL, INCLUDE, EXCLUDE, PERSONAL }
    public enum Rule { ALLOW, DENY }
    public record Policy(@NotNull Mode mode, @NotNull @Size(max=500) Set<@NotNull UUID> groups,
                         @NotNull @Size(max=5000) Map<@NotNull UUID,@NotNull Rule> studentRules) {
        public boolean allows(UUID student, UUID group) {
            var rule = studentRules.get(student);
            if (rule != null) return rule == Rule.ALLOW;
            return switch (mode) {
                case ALL -> true;
                case PERSONAL -> false;
                case INCLUDE -> group != null && groups.contains(group);
                case EXCLUDE -> group == null || !groups.contains(group);
            };
        }
    }
    public record Group(UUID id,String name) {}
    public record Member(UUID id,String name,UUID groupId,String username) {}
    public record Roster(List<Group> groups,List<Member> students) {}

    public enum Symbol { STAR, TROPHY, CROWN, GEM, GIFT, MEDAL, AWARD, CHECK, PLUS, MINUS, ALERT, SKULL,
        FLASK, BOOK, CAP, FLAG, SHIELD, ROCKET, HEART, ZAP, FLAME, COINS, KEY, TARGET, TEXT, IMAGE }
    public enum Shape { SQUARE, ROUND, DIAMOND }
    public record Crop(@Min(100) @Max(400) int zoom, @Min(0) @Max(100) int x, @Min(0) @Max(100) int y) {}
    public record IconSource(byte[] data, Crop crop) {}
    public record Icon(@NotNull Symbol symbol, @NotNull Shape shape,
                       @NotNull @Pattern(regexp="#[a-fA-F0-9]{6}") String ink,
                       @NotNull @Pattern(regexp="#[a-fA-F0-9]{6}") String background,
                       @Min(40) @Max(100) int size, @Size(max=4) String text,
                       UUID imageId, @Size(max=1200000) byte[] upload, @Valid Crop crop) {
        public Icon stored(UUID id) { return new Icon(symbol,shape,ink,background,size,text,id,null,null); }
    }
    public record Artwork(byte[] data) {}
    public record Appearance(@NotNull Model model, @NotNull Trim trim, @NotNull Emblem emblem,
                             @NotNull Placement placement, @Min(50) @Max(250) int zoom,
                             @Min(-45) @Max(45) int x, @Min(-45) @Max(45) int y,
                             UUID imageId, @Size(max=1200000) byte[] upload,
                             @Pattern(regexp="#[a-fA-F0-9]{6}") String paint) {
        public Appearance stored(UUID id) {
            return new Appearance(model,trim,emblem,placement,zoom,x,y,id,null,paint);
        }
    }
    public enum Prize {
        LAB_ONE, KT_ONE, LAB_ALL, KT_ALL, BOTH_ALL, EXAM_3, EXAM_4, EXAM_5, LAB_MAX, KT_MAX,
        ADD_LAB, SUB_LAB, ADD_KT, SUB_KT, ADD_CTF, SUB_CTF;
        public LotteryStakeSource category() {
            return switch (this) {
                case LAB_ONE, LAB_MAX, ADD_LAB, SUB_LAB -> LotteryStakeSource.LAB;
                case KT_ONE, KT_MAX, ADD_KT, SUB_KT -> LotteryStakeSource.KT;
                case ADD_CTF, SUB_CTF -> LotteryStakeSource.CTF;
                default -> null;
            };
        }
        public boolean points() { return name().startsWith("ADD_") || name().startsWith("SUB_"); }
        public boolean credit() { return name().startsWith("ADD_"); }
        public boolean maximum() { return this == LAB_MAX || this == KT_MAX; }
        public boolean choice() { return category() == LotteryStakeSource.LAB || category() == LotteryStakeSource.KT; }
        public int grade() {
            return switch (this) { case EXAM_3 -> 3; case EXAM_4 -> 4; case EXAM_5 -> 5; default -> 0; };
        }
    }
    public record Points(@NotNull Prize prize, @NotNull @Positive @Digits(integer=6,fraction=2) BigDecimal amount,
                         @Min(1) @Max(10000) int weight, @Valid Icon icon, boolean fixed) {
        public Points(Prize prize, BigDecimal amount, int weight) { this(prize,amount,weight,null,false); }
    }
    public record Box(@NotNull UUID id, @NotBlank @Size(max=48) String title, @NotNull Theme theme,
                      boolean active, @NotNull LotteryStakeSource source,
                      @NotNull @Positive @Digits(integer=6,fraction=2) BigDecimal price,
                      boolean replaceGrade, @NotNull @Size(max=50) Map<Prize,@NotNull @Min(1) @Max(10000) Integer> odds,
                      @Size(max=50) List<@Valid @NotNull Points> points, @Valid Appearance appearance,
                      @Size(max=50) Map<Prize,@Valid @NotNull Icon> icons, @Size(max=50) Set<@NotNull Prize> fixedOdds) {
        public Box(UUID id,String title,Theme theme,boolean active,LotteryStakeSource source,BigDecimal price,
                   boolean replaceGrade,Map<Prize,Integer> odds,List<Points> points,Appearance appearance) {
            this(id,title,theme,active,source,price,replaceGrade,odds,points,appearance,Map.of(),Set.of());
        }
        public Box { if (points == null) points = List.of(); if (icons == null) icons = Map.of(); if (fixedOdds == null) fixedOdds = Set.of(); }
        public boolean usesIcon(UUID id) {
            return icons.values().stream().anyMatch(icon -> id.equals(icon.imageId()))
                    || points.stream().anyMatch(p -> p.icon()!=null && id.equals(p.icon().imageId()));
        }
        public Box withAppearance(Appearance value) {
            return new Box(id,title,theme,active,source,price,replaceGrade,odds,points,value,icons,fixedOdds);
        }
    }
    public record Config(@NotNull Integer revision, boolean enabled, @NotNull @Size(max=50) List<@Valid @NotNull Box> cases, @Valid Policy policy) {
        public Config(Integer revision,boolean enabled,List<Box> cases) { this(revision,enabled,cases,null); }
    }
    public record Funding(@Min(1) @Max(8) int slot, @NotNull @Positive @Digits(integer=6,fraction=2) BigDecimal balance) {}
    public record Charge(int slot, BigDecimal amount) {}
    public record Open(@NotNull UUID id, @NotNull Integer revision, Integer slot, Long previous,
                       @Min(1) @Max(6) Integer count, @Size(max=8) List<@Valid @NotNull Funding> funding) {
        public Open {
            if (count == null) count = 1;
            if (funding == null) funding = List.of();
        }
    }
    public record Choice(@NotNull Long id, @NotNull Integer slot, BigDecimal applied) {}
    public record Allocation(int slot, BigDecimal delta) {}
    public record Result(long id, Instant openedAt, String title, Theme theme, LotteryStakeSource source,
                         Integer sourceSlot, BigDecimal price, Prize prize, Integer target, boolean pending,
                         BigDecimal lost, BigDecimal gained, Integer oldGrade, Integer newGrade,
                         UUID batchId, BigDecimal amount, List<Allocation> allocations, List<Charge> charges, Icon icon) {}
    public record Win(long id, String title, Theme theme, Prize prize, String player, BigDecimal amount, Icon icon) {}
    public record Access(boolean enabled, boolean pending, int revision) {}
    public record Feed(boolean enabled, int revision, List<Win> wins) {}
    public record State(Config config, StudentLotteryBalancesDto balances, List<Result> history, String blocked) {}
}
