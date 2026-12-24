package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Target;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.RouletteDto.*;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.entity.*;
import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.repository.LotterySpinRepository;
import com.arcx.ctfplatform.lottery.repository.RouletteConfigRepository;
import com.arcx.ctfplatform.lottery.repository.RouletteSpinRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;

import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.*;
import static com.arcx.ctfplatform.lottery.service.RouletteEngine.*;
import static com.arcx.ctfplatform.lottery.service.RoundScores.*;

@Service
@RequiredArgsConstructor
@Transactional
public class RouletteService {
    private Random random = new SecureRandom();
    private final LotteryService lottery;
    private final RouletteConfigRepository configs;
    private final RouletteSpinRepository spins;
    private final LotterySpinRepository wheelSpins;
    private final StudentRepository students;
    private final ScoreAdjustmentRepository adjustments;
    private final TimeProvider clock;

    void setRandom(Random random) {
        this.random = random != null ? random : new SecureRandom();
    }

    private RouletteConfig config() {
        return configs.findById((short) 1).orElseThrow();
    }

    @Transactional(readOnly = true)
    public AdminState admin(User actor) {
        return admin(actor, AdminHistory.Filter.ALL);
    }

    @Transactional(readOnly = true)
    public AdminState admin(User actor, AdminHistory.Filter filter) {
        RouletteConfig c = config();
        Instant cutoff = spins.historyCutoff(actor.getId(), true).orElse(Instant.EPOCH);
        var visible = HistorySearch.<RouletteSpin>matching(filter).and((root, query, cb) ->
                cb.greaterThan(root.get("createdAt"), cutoff));
        var history = spins.findAll(visible, HistorySearch.page(filter));
        var players = spins.historyPlayers(cutoff);
        var names = players.stream().collect(java.util.stream.Collectors.toMap(
                AdminHistory.Player::id, AdminHistory.Player::name));
        return new AdminState(new Settings(c.isEnabled(), c.getHouseEdge(), c.getLimits()),
                history.stream().map(s -> new Entry(names.getOrDefault(s.getStudentId(), "Студент"),
                        s.getHouseEdge(), s.isRigged(), view(s), s.getStudentId())).toList(),
                new AdminHistory(history.getTotalElements(), history.getSize(), players));
    }

    public AdminState clearAdminHistory(User actor) {
        spins.clearHistory(actor.getId(), true, clock.now());
        lottery.logAdminAudit(actor, "ROULETTE_CLEAR_HISTORY", "USER:" + actor.getId(), "view=admin");
        return admin(actor);
    }

    public State clearHistory(Authentication auth) {
        Student student = lottery.resolveEligibleStudentWithLock(auth);
        spins.clearHistory(student.getUserId(), false, clock.now());
        lottery.logStudentAudit(student, "ROULETTE_CLEAR_HISTORY", "STUDENT:" + student.getId(), "view=student");
        return snapshot(student);
    }

    public AdminState configure(User actor, Settings settings) {
        Map<LotteryStakeSource, Limit> normalized = new EnumMap<>(LotteryStakeSource.class);
        for (LotteryStakeSource source : LotteryStakeSource.values()) {
            Limit limit = settings.limits() != null ? settings.limits().get(source) : null;
            BigDecimal max = BigDecimal.valueOf(switch (source) {
                case CTF -> 100000;
                case LAB -> 143;
                case KT -> 100;
            });
            if (limit == null || limit.min() == null || limit.max() == null || limit.min().signum() <= 0
                    || limit.min().compareTo(limit.max()) > 0 || limit.max().compareTo(max) > 0
                    || !validStep(source, limit.min()) || !validStep(source, limit.max())) {
                throw new IllegalArgumentException("Неверные лимиты " + source + ". Шаг ставки "
                        + step(source) + ", максимум " + max);
            }
            normalized.put(source, limit);
        }
        if (settings.enabled() && normalized.values().stream().noneMatch(Limit::enabled)) {
            throw new IllegalArgumentException("Выберите хотя бы один источник баллов");
        }
        RouletteConfig c = config();
        c.setEnabled(settings.enabled());
        c.setHouseEdge(settings.houseEdge());
        c.setLimits(normalized);
        lottery.logAdminAudit(actor, "ROULETTE_CONFIG", "ROULETTE:1", settings.toString());
        return admin(actor);
    }

    @Transactional(readOnly = true)
    public Access access(Authentication auth) {
        Student student = lottery.resolveEligibleStudent(auth);
        boolean enabled = config().isEnabled();
        // The lobby needs to know about a pending payout only when the table is closed.
        boolean pending = !enabled && spins.existsByStudentIdAndRemainingGreaterThan(student.getId(), BigDecimal.ZERO);
        return new Access(enabled, pending);
    }

    public State state(Authentication auth) {
        Student student = lottery.resolveEligibleStudentWithLock(auth);
        return snapshot(student);
    }

    public State spin(Authentication auth, SpinRequest request) {
        Student student = lottery.resolveEligibleStudentWithLock(auth);
        RouletteConfig c = config();
        if (!c.isEnabled()) throw new IllegalStateException("Рулетка отключена преподавателем");
        if (!Objects.equals(c.getHouseEdge(), request.expectedHouseEdge())) {
            throw new IllegalStateException("Условия игры изменились. Обновите страницу");
        }
        if (pendingWheel(student)) throw new IllegalStateException("Сначала примените результат колеса");
        lottery.requireNoPendingDrop(student);
        if (unallocated(spins.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId())) != null) {
            throw new IllegalStateException("Сначала распределите остаток выигрыша");
        }

        Limit limit = c.getLimits().get(request.source());
        List<BetLine> lines = parseBets(request.bets());
        BigDecimal totalStake = lines.stream().map(BetLine::stake).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (limit == null || !limit.enabled() || totalStake.compareTo(limit.min()) < 0
                || totalStake.compareTo(limit.max()) > 0) {
            throw new IllegalArgumentException("Сумма ставок вне лимитов");
        }
        for (BetLine line : lines) {
            if (line.stake().compareTo(limit.min()) < 0 || !validStep(request.source(), line.stake())) {
                throw new IllegalArgumentException("Недопустимая ставка. Минимум " + limit.min() + ", шаг " + step(request.source()));
            }
        }

        LotteryService.CtfContext context = lottery.computeCtfContext(student);
        StudentLotteryBalancesDto balances = lottery.buildBalances(student, context);
        Balance balance = balance(request.source(), request.slot(), balances);
        if (balance.current().compareTo(totalStake) < 0) {
            throw new IllegalArgumentException("Недостаточно баллов");
        }

        SpinOutcome outcome = RouletteEngine.spin(random, c.getHouseEdge(), lines);

        RouletteSpin row = new RouletteSpin();
        row.setStudentId(student.getId());
        row.setStakeSource(request.source());
        row.setStakeSlot(request.slot());
        row.setTotalStake(totalStake);
        row.setStakeLimit(limit.max());
        row.setHouseEdge(c.getHouseEdge());
        row.setPocket(outcome.pocket().code());
        row.setRigged(outcome.rigged());
        row.setCreatedAt(clock.now());
        row.setBets(outcome.lines().stream()
                .map(l -> new RouletteSpin.BetSnapshot(l.type().name(),
                        l.straight() == null ? null : l.straight().code(),
                        l.stake(), l.won(), l.delta()))
                .toList());
        if (request.source() == CTF) row.setCompetitionId(context.activeCompId());

        RoundScores.settle(lottery, adjustments, student, row, balance, outcome.totalDelta(), "Рулетка");

        spins.saveAndFlush(row);
        lottery.logStudentAudit(student, "ROULETTE_SPIN", "ROULETTE:" + row.getId(),
                "pocket=" + row.getPocket() + ", delta=" + row.getTotalDelta()
                        + ", remaining=" + row.getRemaining() + ", stake=" + totalStake);
        return snapshot(student, row.getTotalDelta().signum() != 0 ? lottery.buildBalances(student) : balances);
    }

    private RouletteSpin unallocated(List<RouletteSpin> rows) {
        return rows.stream().filter(r -> r.getRemaining() != null && r.getRemaining().signum() > 0).findFirst().orElse(null);
    }

    public State transfer(Authentication auth, Transfer request) {
        Student student = lottery.resolveEligibleStudentWithLock(auth);
        RouletteSpin row = unallocated(spins.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId()));
        Target target = RoundScores.transfer(lottery, adjustments, student, row, request, "Рулетка");
        spins.saveAndFlush(row);
        lottery.logStudentAudit(student, "ROULETTE_TRANSFER", "ROULETTE:" + row.getId(), target.toString());
        lottery.broadcastLeaderboardUpdate();
        return snapshot(student);
    }

    private List<BetLine> parseBets(List<BetRequest> bets) {
        Set<String> keys = new HashSet<>();
        List<BetLine> lines = new ArrayList<>();
        for (BetRequest bet : bets) {
            String key = bet.type() + ":" + (bet.pocket() == null ? "" : bet.pocket().trim());
            if (!keys.add(key)) throw new IllegalArgumentException("Дублирующаяся ставка");
            Pocket straight = bet.type() == BetType.STRAIGHT
                    ? Pocket.of(bet.pocket()) : null;
            lines.add(new BetLine(bet.type(), straight, bet.stake()));
        }
        return lines;
    }

    private boolean pendingWheel(Student student) {
        return wheelSpins.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(
                student.getId(), LotterySpinStatus.PENDING_TARGET).isPresent();
    }

    private static BigDecimal step(LotteryStakeSource source) {
        return source == CTF ? BigDecimal.TWO : BigDecimal.ONE;
    }

    private static boolean validStep(LotteryStakeSource source, BigDecimal value) {
        return value.stripTrailingZeros().scale() <= 0
                && value.remainder(step(source)).signum() == 0;
    }

    private State snapshot(Student student) {
        return snapshot(student, lottery.buildBalances(student));
    }

    private State snapshot(Student student, StudentLotteryBalancesDto balances) {
        RouletteConfig c = config();
        Instant cutoff = spins.historyCutoff(student.getUserId(), false).orElse(Instant.EPOCH);
        List<RouletteSpin> rows = spins.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId());
        List<SpinView> history = rows.stream()
                .filter(s -> s.getCreatedAt().isAfter(cutoff))
                .map(this::view)
                .toList();
        return new State(c.isEnabled(), c.getLimits(), balances, pendingWheel(student), c.getHouseEdge(),
                history, overflow(unallocated(rows), balances));
    }

    private SpinView view(RouletteSpin s) {
        List<BetResult> bets = s.getBets().stream()
                .map(b -> new BetResult(BetType.valueOf(b.type()), b.pocket(), b.stake(), b.won(), b.delta()))
                .toList();
        return new SpinView(s.getId(), s.getStakeSource(), s.getStakeSlot(), s.getTotalStake(),
                s.getPocket(), bets, s.getTotalDelta(), s.getCreatedAt(),
                s.getRemaining() != null ? s.getRemaining() : BigDecimal.ZERO,
                s.getTransfers() != null ? s.getTransfers() : List.of());
    }
}
