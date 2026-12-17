package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.lottery.dto.AdminHistory.Filter;
import com.arcx.ctfplatform.lottery.entity.LotterySpin;
import com.arcx.ctfplatform.lottery.entity.LotterySpinStatus;
import com.arcx.ctfplatform.lottery.entity.LotteryRewardType;
import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.*;
import com.arcx.ctfplatform.lottery.entity.BlackjackRound;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
import com.arcx.ctfplatform.lottery.repository.BlackjackRoundRepository;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.users.entity.Role;
import com.arcx.ctfplatform.users.entity.User;
import com.arcx.ctfplatform.users.entity.UserStatus;
import com.arcx.ctfplatform.users.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.CTF;
import static com.arcx.ctfplatform.lottery.service.BlackjackEngine.Action.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

// Opt in with a disposable local PostgreSQL instance, never the platform's database.
@EnabledIfEnvironmentVariable(named = "BLACKJACK_TEST_PORT", matches = "[0-9]+")
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:${BLACKJACK_TEST_PORT}/ctf_blackjack_test",
        "spring.datasource.username=ctf_user", "spring.datasource.password=blackjack-local-test-only",
        "app.security.jwt.secret=YmxhY2tqYWNrLXRlc3Qtb25seS1ub3QtYS1yZWFsLXNlY3JldA=="
})
@Transactional
class BlackjackPostgresTest {
    @Autowired BlackjackService game;
    @Autowired LotteryService wheel;
    @Autowired StudentRepository students;
    @Autowired UserRepository users;
    @Autowired ScoreAdjustmentRepository adjustments;
    @Autowired BlackjackRoundRepository rounds;
    @Autowired ObjectMapper mapper;
    @Autowired EntityManager em;
    private User admin;

    @BeforeEach
    void createAdmin() {
        admin = users.save(User.builder().username("bj-admin").email("bj-admin@test.invalid")
                .passwordHash("unused").role(Role.ADMIN).status(UserStatus.ACTIVE).build());
    }

    private Student createStudent() {
        User user = users.save(User.builder().username("bj-test").email("bj@test.invalid")
                .passwordHash("unused").role(Role.STUDENT).status(UserStatus.ACTIVE).build());
        return students.save(Student.builder().studentCode("bj-test").userId(user.getId()).kt1(8).build());
    }

    private BlackjackRound settle(Student student, LotteryStakeSource source, int dealerCard) {
        BlackjackRound round = new BlackjackRound();
        round.setStudentId(student.getId());
        round.setStakeSource(source);
        round.setStakeSlot(1);
        round.setStake(BigDecimal.TWO);
        round.setStakeLimit(BigDecimal.TEN);
        round.setCreatedAt(Instant.now());
        round.setDeadline(Instant.EPOCH);
        round.setBoard(BlackjackEngine.initial(List.of(), List.of(9, dealerCard), List.of(10, 20)));
        rounds.saveAndFlush(round);
        game.expire(student.getId());
        return round;
    }

    @Test
    void bothHistoriesFilterBeforePagingAndRespectPersonalClear() throws Exception {
        var group = AcademicGroup.builder().name("Test A").build();
        em.persist(group);
        var first = createStudent();
        first.setAcademicGroup(group);
        var other = students.save(Student.builder().studentCode("other").build());
        var start = Instant.now().minusSeconds(300);
        for (int i = 0; i < 102; i++) {
            var id = (i == 0 ? first : other).getId();
            var time = start.plusSeconds(i);
            em.persist(LotterySpin.builder().studentId(id).stakeSource(CTF).stakeAmount(BigDecimal.TEN)
                    .rewardLabel("bonus").rewardType(LotteryRewardType.ADD_CTF).rewardValue(BigDecimal.ONE)
                    .status(LotterySpinStatus.APPLIED).createdAt(time).build());
            var round = new BlackjackRound();
            round.setStudentId(id);
            round.setCreatedAt(time);
            round.setDeadline(time);
            round.setFinishedAt(time);
            round.setStakeSource(CTF);
            round.setStake(BigDecimal.TEN);
            round.setStakeLimit(BigDecimal.TEN);
            round.setDelta(BigDecimal.TEN);
            round.setBoard(BlackjackEngine.initial(List.of(), List.of(9, 6), List.of(0, 10)));
            em.persist(round);
        }
        em.flush();
        em.clear();
        var byGroup = new Filter(null, group.getId(), false, CTF, false, 0);
        var groupRounds = game.admin(admin, byGroup);
        var groupSpins = wheel.getAdminState(byGroup);
        for (var response : List.of(groupRounds, groupSpins)) {
            assertThat(mapper.writeValueAsString(response)).contains(group.getName())
                    .doesNotContain(first.getStudentCode(), "\"code\":", "\"studentCode\":");
        }
        assertThat(groupRounds.history()).extracting(Entry::studentId).containsExactly(first.getId());
        assertThat(groupSpins.spins()).singleElement()
                .satisfies(s -> assertThat(s.studentId()).isEqualTo(first.getId()));
        var secondPage = new Filter(other.getId(), null, true, null, true, 1);
        var bj = game.admin(admin, secondPage);
        assertThat(bj.historyInfo().total()).isEqualTo(101);
        assertThat(bj.historyInfo().players()).hasSize(2);
        assertThat(bj.history()).hasSize(1);
        var spins = wheel.getAdminState(secondPage);
        assertThat(spins.spins()).hasSize(1);
        assertThat(spins.spins().getFirst().createdAt()).isEqualTo(bj.history().getFirst().round().createdAt());
        assertThat(spins.spins().getFirst().createdAt().getEpochSecond()).isEqualTo(start.plusSeconds(101).getEpochSecond());
        var conflict = new Filter(other.getId(), group.getId(), false, null, false, 0);
        assertThat(wheel.getAdminState(conflict).spins()).isEmpty();
        assertThat(game.clearAdminHistory(admin).historyInfo().players()).isEmpty();
        assertThat(game.admin(admin, byGroup).history()).isEmpty();
        assertThat(wheel.getAdminState(byGroup).historyInfo().total()).isOne();
    }

    @Test
    void overflowSurvivesClearFillsLastLabAndTransfersRemainderOnce() {
        Student student = createStudent();
        User user = users.findById(student.getUserId()).orElseThrow();
        var auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
        for (int i = 1; i <= 8; i++) {
            var spec = LabScoreService.getLabSpec(i);
            em.persist(StudentLab.builder().student(student).labNumber(i)
                    .maxRawScore(spec.maxRawScore()).maxDefenseScore(spec.maxDefenseScore())
                    .score(spec.maxTotal() - (i == 2 ? 1 : 0)).build());
        }
        var win = settle(student, LotteryStakeSource.LAB, 6);
        assertThat(win.getDelta()).isZero();
        em.clear();
        var first = game.clearHistory(auth).overflow();
        assertThat(first.remaining()).isEqualByComparingTo("2");
        assertThat(first.targets()).extracting(Target::slot).containsExactly(2);
        var second = game.transfer(auth, new Transfer(first.id(), first.version(), LotteryStakeSource.LAB, 2));
        assertThat(second.overflow().remaining()).isEqualByComparingTo("1");
        assertThat(second.overflow().targets()).extracting(Target::source).contains(LotteryStakeSource.CTF);
        em.clear();
        var transfer = new Transfer(first.id(), second.overflow().version(), LotteryStakeSource.CTF, null);
        var result = game.transfer(auth, transfer);
        assertThat(result.overflow()).isNull();
        assertThat(result.balances().ctf()).isEqualTo(second.balances().ctf() + 1);
        em.clear();
        var saved = rounds.findById(first.id()).orElseThrow();
        assertThat(saved.getDelta()).isEqualByComparingTo("2");
        assertThat(saved.getTransfers()).hasSize(2);
        assertThatThrownBy(() -> game.transfer(auth, transfer)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void pushPreservesLabAndKtAndWinRespectsLabCap() {
        Student student = createStudent();
        StudentLab lab = StudentLab.builder().student(student).labNumber(1).score(9).rawScore(7)
                .defenseScore(2).maxRawScore(8).maxDefenseScore(2).isAccepted(true).build();
        em.persist(lab);
        assertThat(settle(student, LotteryStakeSource.LAB, 7).getDelta()).isZero();
        assertThat(lab.getRawScore()).isEqualTo(7);
        assertThat(lab.getDefenseScore()).isEqualTo(2);
        assertThat(lab.isAccepted()).isTrue();
        assertThat(settle(student, LotteryStakeSource.KT, 7).getDelta()).isZero();
        assertThat(student.isKt1ManualOverride()).isFalse();
        var win = settle(student, LotteryStakeSource.LAB, 6);
        assertThat(win.getDelta()).isEqualByComparingTo("1");
        assertThat(win.getRemaining()).isEqualByComparingTo("1");
        assertThat(lab.getScore()).isEqualTo(10);
        assertThat(settle(student, LotteryStakeSource.KT, 8).getDelta()).isEqualByComparingTo("-2");
        assertThat(student.getKt1()).isEqualTo(6);
        assertThat(student.isKt1ManualOverride()).isTrue();
    }

    @Test
    void clearingIsPersonalAndPreservesScoresReplayProtectionAndActiveRounds() {
        Student student = createStudent();
        User user = users.findById(student.getUserId()).orElseThrow();
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
        User instructor = users.save(User.builder().username("bj-instructor").email("bj-instructor@test.invalid")
                .passwordHash("unused").role(Role.INSTRUCTOR).status(UserStatus.ACTIVE).build());
        game.configure(admin, new Settings(true, 100, game.admin(admin).settings().limits()));
        BlackjackRound completed = settle(student, LotteryStakeSource.KT, 8);
        State cleared = game.clearHistory(auth);
        assertThat(cleared.history()).isEmpty();
        assertThat(cleared.lastRoundId()).isEqualTo(completed.getId());
        assertThat(cleared.balances().kts().getFirst().current()).isEqualTo(6);
        em.flush();
        em.clear();
        assertThat(game.state(auth).history()).isEmpty();
        assertThat(game.admin(admin).history()).hasSize(1);
        Round current = game.deal(auth, new Deal(LotteryStakeSource.KT, 1, BigDecimal.TWO,
                cleared.lastRoundId(), true)).current();
        assertThat(game.clearHistory(auth).current()).isEqualTo(current);
        assertThat(game.clearAdminHistory(admin).history()).extracting(e -> e.round().id()).containsExactly(current.id());
        assertThat(game.admin(instructor).history()).hasSize(2);
        em.flush();
        em.clear();
        State result = game.move(auth, new Move(current.id(), current.version(), STAND));
        assertThat(result.history()).extracting(Round::id).containsExactly(current.id());
        assertThat(game.admin(admin).history()).extracting(e -> e.round().id()).containsExactly(current.id());
        assertThat(game.clearAdminHistory(admin).history()).isEmpty();
        assertThat(game.state(auth).history()).hasSize(1);
        assertThat(rounds.count()).isEqualTo(2);
        assertThat(game.state(auth).balances().kts().getFirst().current()).isEqualTo(4);
    }

    @Test
    void staleTableCannotStartAHandAfterSwitchingToMaximum() {
        Student student = createStudent();
        User user = users.findById(student.getUserId()).orElseThrow();
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
        game.configure(admin, new Settings(true, 0, game.admin(admin).settings().limits()));
        State before = game.state(auth);
        game.configure(admin, new Settings(true, 100, game.admin(admin).settings().limits()));
        assertThat(game.state(auth).dealerAlwaysWins()).isTrue();
        assertThatThrownBy(() -> game.deal(auth, new Deal(LotteryStakeSource.KT, 1, BigDecimal.TWO, null, before.dealerAlwaysWins())))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("Условия");
        assertThat(rounds.existsByStudentIdAndFinishedAtIsNull(student.getId())).isFalse();
        assertThat(student.getKt1()).isEqualTo(8);
    }

    @Test
    void maximumIsLockedUntilTheHandFinishes() {
        Student student = createStudent();
        User user = users.findById(student.getUserId()).orElseThrow();
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
        game.configure(admin, new Settings(true, 100, game.admin(admin).settings().limits()));
        State table = game.state(auth);
        Round r = game.deal(auth, new Deal(LotteryStakeSource.KT, 1, BigDecimal.TWO, null, table.dealerAlwaysWins())).current();
        assertThat(r.dealer()).hasSize(1);
        game.configure(admin, new Settings(true, 0, game.admin(admin).settings().limits()));
        assertThat(game.state(auth).dealerAlwaysWins()).isTrue();
        State result = game.move(auth, new Move(r.id(), r.version(), STAND));
        assertThat(result.dealerAlwaysWins()).isFalse();
        assertThat(result.history().getFirst().delta()).isEqualByComparingTo("-2");
        em.flush();
        em.clear();
        assertThat(game.admin(admin).history().getFirst().predetermined()).isTrue();
    }

    @Test
    void oldBoardWithoutModeRemainsPlayableAndIsNotCountedAsRandom() {
        Student student = createStudent();
        User user = users.findById(student.getUserId()).orElseThrow();
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
        game.configure(admin, new Settings(true, 100, game.admin(admin).settings().limits()));
        Round r = game.deal(auth, new Deal(LotteryStakeSource.KT, 1, BigDecimal.TWO, null, true)).current();
        em.createNativeQuery("update blackjack_rounds set board = board - 'predetermined' where id = :id")
                .setParameter("id", r.id()).executeUpdate();
        em.clear();
        assertThat(game.admin(admin).history().getFirst().predetermined()).isNull();
        game.move(auth, new Move(r.id(), r.version(), STAND));
        assertThat(game.admin(admin).history().getFirst().predetermined()).isNull();
    }

    @Test
    void savesHiddenDeckResumesAndSettlesOnlyOnce() throws Exception {
        Student student = createStudent();
        User user = users.findById(student.getUserId()).orElseThrow();
        adjustments.save(ScoreAdjustment.builder().studentId(student.getId()).points(2000).reason("test").build());
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
        Settings settings = new Settings(true, 70, game.admin(admin).settings().limits());
        game.configure(admin, settings);
        em.flush();
        em.clear();
        assertThat(game.admin(admin).settings().dealerEdge()).isEqualTo(70);
        State state = game.state(auth);
        UUID previous = null;
        for (int i = 0; i < 20 && state.current() == null; i++) {
            state = game.deal(auth, new Deal(CTF, null, BigDecimal.TEN, previous, false));
            if (state.current() == null) previous = state.history().getFirst().id();
        }
        assertThat(state.current()).isNotNull();
        UUID id = state.current().id();
        BlackjackRound round = rounds.findById(id).orElseThrow();
        round.setBoard(BlackjackEngine.initial(List.of(10, 2), List.of(9, 7), List.of(5, 6)));
        em.flush();
        em.clear();
        game.configure(admin, new Settings(false, 0, settings.limits()));
        State resumed = game.state(auth);
        assertThat(resumed.current().dealer()).containsExactly(9);
        assertThat(mapper.writeValueAsString(resumed)).doesNotContain("deck", "dealerEdge", "predetermined");
        assertThat(rounds.findById(id).orElseThrow().getDealerEdge()).isEqualTo(70);
        Move hit = new Move(id, resumed.current().version(), HIT);
        State next = game.move(auth, hit);
        assertThat(next.current().hands().getFirst().total()).isEqualTo(16);
        assertThat(next.current().actions()).doesNotContain(DOUBLE);
        em.clear();
        BlackjackRound expiring = rounds.findById(id).orElseThrow();
        expiring.setDeadline(Instant.EPOCH);
        em.flush();
        game.expire(student.getId());
        game.expire(student.getId());
        State result = game.state(auth);
        assertThat(result.current()).isNull();
        assertThat(result.history().getFirst().delta()).isEqualByComparingTo("-10");
        assertThat(result.balances().ctf()).isEqualTo(resumed.balances().ctf() - 10);
        assertThatThrownBy(() -> game.move(auth, hit)).isInstanceOf(IllegalStateException.class);
    }
}
