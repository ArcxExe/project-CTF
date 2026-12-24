package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.AdminHistory;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.*;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.entity.*;
import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import com.arcx.ctfplatform.lottery.entity.BlackjackRound.Board;
import com.arcx.ctfplatform.lottery.repository.BlackjackConfigRepository;
import com.arcx.ctfplatform.lottery.repository.BlackjackRoundRepository;
import com.arcx.ctfplatform.lottery.repository.LotterySpinRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.users.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;

import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.*;
import static com.arcx.ctfplatform.lottery.service.BlackjackEngine.*;
import static com.arcx.ctfplatform.lottery.service.RoundScores.*;

@Service
@RequiredArgsConstructor
@Transactional
public class BlackjackService {
    private static final Duration TIMEOUT = Duration.ofMinutes(10);
    private final SecureRandom random = new SecureRandom();
    private final LotteryService lottery;
    private final BlackjackConfigRepository configs;
    private final BlackjackRoundRepository rounds;
    private final LotterySpinRepository spins;
    private final StudentRepository students;
    private final ScoreAdjustmentRepository adjustments;
    private final TimeProvider clock;

    private BlackjackConfig config() {
        return configs.findById((short) 1).orElseThrow();
    }

    @Transactional(readOnly = true)
    public AdminState admin(User actor) {
        return admin(actor, AdminHistory.Filter.ALL);
    }

    @Transactional(readOnly = true)
    public AdminState admin(User actor, AdminHistory.Filter filter) {
        BlackjackConfig c = config();
        Instant cutoff = rounds.historyCutoff(actor.getId(), true).orElse(Instant.EPOCH);
        var visible = HistorySearch.<BlackjackRound>matching(filter).and((root, query, cb) ->
                cb.or(cb.isNull(root.get("finishedAt")), cb.greaterThan(root.get("finishedAt"), cutoff)));
        var history = rounds.findAll(visible, HistorySearch.page(filter));
        var players = rounds.historyPlayers(cutoff);
        var names = players.stream().collect(Collectors.toMap(AdminHistory.Player::id, AdminHistory.Player::name));
        return new AdminState(new Settings(c.isEnabled(), c.getDealerEdge(), c.getLimits()),
                history.stream().map(r -> new Entry(names.getOrDefault(r.getStudentId(), "Студент"),
                        r.getDealerEdge(), r.getBoard().predetermined(), view(r, false), r.getStudentId())).toList(),
                new AdminHistory(history.getTotalElements(), history.getSize(), players));
    }

    public AdminState clearAdminHistory(User actor) {
        rounds.clearHistory(actor.getId(), true, clock.now());
        lottery.logAdminAudit(actor, "BLACKJACK_CLEAR_HISTORY", "USER:" + actor.getId(), "view=admin");
        return admin(actor);
    }

    public State clearHistory(Authentication auth) {
        Student student = lottery.resolveEligibleStudentWithLock(auth);
        rounds.clearHistory(student.getUserId(), false, clock.now());
        lottery.logStudentAudit(student, "BLACKJACK_CLEAR_HISTORY", "STUDENT:" + student.getId(), "view=student");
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
        BlackjackConfig c = config();
        c.setEnabled(settings.enabled());
        c.setDealerEdge(settings.dealerEdge());
        c.setLimits(normalized);
        lottery.logAdminAudit(actor, "BLACKJACK_CONFIG", "BLACKJACK:1", settings.toString());
        return admin(actor);
    }

    // A natural pays 3:2. Require an even number of the smallest score unit to avoid rounding.
    private static BigDecimal step(LotteryStakeSource source) {
        return source == CTF ? BigDecimal.TWO : new BigDecimal("0.02");
    }

    private static boolean validStep(LotteryStakeSource source, BigDecimal value) {
        return value.scale() >= -6 && value.stripTrailingZeros().scale() <= 2 && value.remainder(step(source)).signum() == 0;
    }

    private boolean pending(Student student) {
        return spins.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(
                student.getId(), LotterySpinStatus.PENDING_TARGET).isPresent();
    }

    public State state(Authentication auth) {
        Student student = lottery.resolveEligibleStudentWithLock(auth);
        expireLocked(student);
        return snapshot(student);
    }

    public State deal(Authentication auth, Deal request) {
        Student student = lottery.resolveEligibleStudentWithLock(auth);
        BlackjackConfig c = config();
        if (!c.isEnabled()) throw new IllegalStateException("Блэкджек отключён преподавателем");
        lottery.requireNoFlight(student);
        lottery.requireNoPendingDrop(student);
        if ((c.getDealerEdge() == 100) != request.expectedDealerAlwaysWins()) {
            throw new IllegalStateException("Условия раздачи изменились. Проверьте их перед ставкой");
        }
        if (pending(student)) throw new IllegalStateException("Сначала примените результат колеса");
        List<BlackjackRound> history = rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId());
        if (unallocated(history) != null) throw new IllegalStateException("Сначала распределите остаток выигрыша");
        if (!Objects.equals(request.previousRoundId(), history.isEmpty() ? null : history.getFirst().getId())
                || history.stream().anyMatch(r -> r.getFinishedAt() == null)) {
            throw new IllegalStateException("Раздача уже изменилась. Обновите страницу");
        }
        Limit limit = c.getLimits().get(request.source());
        if (limit == null || !limit.enabled() || request.stake().compareTo(limit.min()) < 0 || request.stake().compareTo(limit.max()) > 0
                || !validStep(request.source(), request.stake())) {
            throw new IllegalArgumentException("Недопустимая ставка. Шаг ставки " + step(request.source()));
        }
        BlackjackRound r = new BlackjackRound();
        r.setStudentId(student.getId());
        r.setStakeSource(request.source());
        r.setStakeSlot(request.slot());
        r.setStake(request.stake());
        r.setStakeLimit(limit.max());
        r.setDealerEdge(c.getDealerEdge());
        r.setCreatedAt(clock.now());
        LotteryService.CtfContext context = lottery.computeCtfContext(student);
        StudentLotteryBalancesDto balances = lottery.buildBalances(student, context);
        Balance balance = balance(r, balances);
        if (balance.current().compareTo(r.getStake()) < 0 || balance.max().signum() <= 0
                || balance.current().compareTo(balance.max()) > 0) {
            throw new IllegalArgumentException("Недостаточно баллов или источник недоступен");
        }
        if (r.getStakeSource() == CTF) r.setCompetitionId(context.activeCompId());
        r.setBoard(BlackjackEngine.deal(random, r.getDealerEdge()));
        save(student, r, balance, "DEAL");
        return snapshot(student, finished(r.getBoard()) ? lottery.buildBalances(student) : balances);
    }

    // A new deal cannot start until the previous payout is fully allocated.
    private BlackjackRound unallocated(List<BlackjackRound> rows) {
        return rows.stream().filter(r -> r.getRemaining().signum() > 0).findFirst().orElse(null);
    }

    public State transfer(Authentication auth, Transfer request) {
        Student student = lottery.resolveEligibleStudentWithLock(auth);
        BlackjackRound r = unallocated(rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId()));
        Target target = RoundScores.transfer(lottery, adjustments, student, r, request, "Блэкджек");
        rounds.saveAndFlush(r);
        lottery.logStudentAudit(student, "BLACKJACK_TRANSFER", "BLACKJACK:" + r.getId(), target.toString());
        lottery.broadcastLeaderboardUpdate();
        return snapshot(student);
    }

    public State move(Authentication auth, Move request) {
        Student student = lottery.resolveEligibleStudentWithLock(auth);
        BlackjackRound r = rounds.findByStudentIdAndFinishedAtIsNull(student.getId())
                .orElseThrow(() -> new IllegalStateException("Раздача уже завершена"));
        if (!r.getId().equals(request.id()) || r.getVersion() != request.version()) {
            throw new IllegalStateException("Ход уже обработан. Обновите страницу");
        }
        if (!r.getDeadline().isAfter(clock.now())) {
            standAll(student, r);
            return snapshot(student);
        }
        StudentLotteryBalancesDto balances = lottery.buildBalances(student);
        Balance balance = balance(r, balances);
        r.setBoard(play(r.getBoard(), request.action(), canIncrease(r, balance)));
        save(student, r, balance, request.action().name());
        return snapshot(student, finished(r.getBoard()) ? lottery.buildBalances(student) : balances);
    }

    public void expire(UUID studentId) {
        students.findByIdWithLock(studentId).ifPresent(this::expireLocked);
    }

    private void expireLocked(Student student) {
        rounds.findByStudentIdAndFinishedAtIsNull(student.getId())
                .filter(r -> !r.getDeadline().isAfter(clock.now())).ifPresent(r -> standAll(student, r));
    }

    private void standAll(Student student, BlackjackRound r) {
        while (!finished(r.getBoard())) r.setBoard(play(r.getBoard(), Action.STAND, false));
        save(student, r, balance(r, lottery.buildBalances(student)), "TIMEOUT");
    }

    private boolean canIncrease(BlackjackRound r, Balance balance) {
        BigDecimal next = r.getStake().multiply(BigDecimal.valueOf(units(r.getBoard()) + 1L));
        return next.compareTo(r.getStakeLimit().min(balance.current())) <= 0;
    }

    private void save(Student student, BlackjackRound r, Balance balance, String event) {
        Instant now = clock.now();
        r.setDeadline(now.plus(TIMEOUT));
        if (finished(r.getBoard())) {
            r.setFinishedAt(now);
            BigDecimal net = net(r.getBoard(), r.getStake());
            RoundScores.settle(lottery, adjustments, student, r, balance, net, "Блэкджек");
        }
        rounds.saveAndFlush(r);
        lottery.logStudentAudit(student, "BLACKJACK_" + event, "BLACKJACK:" + r.getId(),
                "source=" + r.getStakeSource() + ", slot=" + r.getStakeSlot() + ", stake="
                        + r.getStake() + ", units=" + units(r.getBoard()) + ", delta=" + r.getDelta());
    }

    private State snapshot(Student student) {
        return snapshot(student, lottery.buildBalances(student));
    }

    private State snapshot(Student student, StudentLotteryBalancesDto balances) {
        BlackjackConfig c = config();
        List<BlackjackRound> rows = rounds.findTop30ByStudentIdOrderByCreatedAtDesc(student.getId());
        BlackjackRound active = rows.stream().filter(r -> r.getFinishedAt() == null).findFirst().orElse(null);
        Round current = active == null ? null : view(active, canIncrease(active, balance(active, balances)));
        boolean dealerAlwaysWins = (active == null ? c.getDealerEdge() : active.getDealerEdge()) == 100;
        // The replay guard in deal() always uses the last actual round, even after clearing.
        UUID lastRoundId = rows.isEmpty() ? null : rows.getFirst().getId();
        Instant cutoff = rounds.historyCutoff(student.getUserId(), false).orElse(Instant.EPOCH);
        List<Round> history = rows.stream()
                .filter(r -> r.getFinishedAt() != null && r.getFinishedAt().isAfter(cutoff))
                .map(r -> view(r, false)).toList();
        return new State(c.isEnabled(), c.getLimits(), balances, pending(student), dealerAlwaysWins,
                current, lastRoundId, history, overflow(unallocated(rows), balances));
    }

    private Round view(BlackjackRound r, boolean canIncrease) {
        Board board = r.getBoard();
        boolean done = finished(board);
        List<Integer> visible = done ? board.dealer() : List.of(board.dealer().getFirst());
        List<PlayerHand> hands = board.hands().stream().map(hand -> new PlayerHand(hand.cards(), total(hand.cards()),
                r.getStake().multiply(BigDecimal.valueOf(hand.multiplier())), done ? outcome(board, hand) : null)).toList();
        return new Round(r.getId(), r.getVersion(), r.getStakeSource(), r.getStakeSlot(),
                r.getStake().multiply(BigDecimal.valueOf(units(board))), visible, total(visible), hands,
                board.turn(), actions(board, canIncrease), r.getCreatedAt(), r.getDeadline(), r.getDelta(),
                r.getRemaining(), r.getTransfers());
    }
}
