package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.lottery.dto.AdminHistory.Filter;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.CrashDto.*;
import com.arcx.ctfplatform.lottery.entity.CrashConfig.Rules;
import com.arcx.ctfplatform.lottery.entity.CrashRound;
import com.arcx.ctfplatform.lottery.repository.CrashRoundRepository;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.users.entity.*;
import com.arcx.ctfplatform.users.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;

import static com.arcx.ctfplatform.lottery.entity.CrashRound.Outcome.*;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@EnabledIfEnvironmentVariable(named = "BLACKJACK_TEST_PORT", matches = "[0-9]+")
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:${BLACKJACK_TEST_PORT}/ctf_blackjack_test",
        "spring.datasource.username=ctf_user", "spring.datasource.password=blackjack-local-test-only",
        "app.security.jwt.secret=YmxhY2tqYWNrLXRlc3Qtb25seS1ub3QtYS1yZWFsLXNlY3JldA=="
})
@Transactional
@AutoConfigureMockMvc
class CrashPostgresTest {
    @Autowired CrashService game;
    @Autowired CrashCashoutRequests cashouts;
    @Autowired LotteryService lottery;
    @Autowired CrashRoundRepository rounds;
    @Autowired StudentRepository students;
    @Autowired UserRepository users;
    @Autowired ObjectMapper json;
    @Autowired MockMvc mvc;
    @Autowired EntityManager em;

    private User admin;
    private Student student;
    private UsernamePasswordAuthenticationToken auth;
    private Settings settings;

    @BeforeEach void setup() {
        admin = account("flightadmin", Role.ADMIN);
        var user = account("pilot", Role.STUDENT);
        student = students.saveAndFlush(Student.builder().studentCode("hidden-code").userId(user.getId()).kt1(8).build());
        auth = new UsernamePasswordAuthenticationToken(user,null,user.getAuthorities());
        settings = game.state(auth).settings();
        configure(true, 0);
    }

    private User account(String name, Role role) {
        return users.saveAndFlush(User.builder().username(name).email(name + "@test.invalid").passwordHash("unused")
                .role(role).status(UserStatus.ACTIVE).build());
    }

    private void configure(boolean enabled, int risk) {
        settings = game.configure(admin, new Settings(settings.version(),
                new Rules(enabled, risk, 100, 6, BigDecimal.TEN, settings.rules().limits(), new BigDecimal("1.30"),30)));
    }

    private Launch bet() { return new Launch(KT,1,BigDecimal.TWO,null,null,settings.version()); }

    @Test void lateAndDuplicateCashoutsCannotRecoverLostStake() {
        configure(true,100);
        var bet = bet();
        var state = game.launch(auth, bet);
        assertThat(state.current()).isNull();
        var first = state.history().getFirst();
        assertThat(first.outcome()).isEqualTo(CRASH);
        game.cashout(auth, new Cashout(first.flight().id()));
        assertThat(student.getKt1()).isEqualTo(6);
        assertThatThrownBy(() -> game.launch(auth, bet)).isInstanceOf(IllegalStateException.class);
        assertThat(rounds.count()).isOne();
    }

    @Test void manualPayoutAndOnlyFinishedFlightsAreVisible() throws Exception {
        var request = bet();
        configure(true,10);
        assertThatThrownBy(() -> game.launch(auth,request)).hasMessageContaining("Ставка не принята, баллы не списаны");
        assertThat(rounds.count()).isZero();
        assertThat(student.getKt1()).isEqualTo(8);
        configure(true,0);
        var state = game.launch(auth,bet());
        assertThat(json.writeValueAsString(state)).doesNotContain("crashAt","deadline");
        var id = state.current().id();
        assertThat(game.admin(Filter.ALL,null,null).history()).isEmpty();
        assertThatThrownBy(() -> lottery.requireNoFlight(student)).hasMessageContaining("Ракета");
        mvc.perform(get("/api/lottery/crash/pulse/" + id).with(authentication(auth)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.ended").value(false));
        configure(false,100);
        em.clear();
        var r = rounds.findById(id).orElseThrow();
        r.setCreatedAt(Instant.now().minusSeconds(6));
        r.setDeadline(CrashEngine.deadline(r));
        var result = game.cashout(auth,new Cashout(id)).history().getFirst();
        assertThat(result.outcome()).isEqualTo(MANUAL);
        assertThat(result.delta()).isGreaterThanOrEqualTo(BigDecimal.TWO);
        assertThat(game.cashout(auth,new Cashout(id)).history()).containsExactly(result);
        assertThat(game.admin(Filter.ALL,CRASH,null).history()).isEmpty();
        var actor = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        mvc.perform(get("/api/admin/lottery/crash?order=DELTA_DESC&outcome=MANUAL&source=KT&ungrouped=true")
                .with(authentication(actor))).andExpect(status().isOk()).andExpect(jsonPath("$.historyInfo.total").value(1))
                .andExpect(jsonPath("$.history[0].outcome").value("MANUAL")).andExpect(jsonPath("$..studentCode").doesNotExist());
    }

    @Test void autoPayoutAfterDisconnectCanBeDistributedOnceEvenWhenDisabled() throws Exception {
        em.persist(StudentLab.builder().student(student).labNumber(1).score(9).rawScore(7)
                .defenseScore(2).maxRawScore(8).maxDefenseScore(2).isAccepted(true).build());
        em.flush();
        var flight = game.launch(auth,new Launch(LAB,1,BigDecimal.TWO,BigDecimal.TWO,null,settings.version())).current();
        mvc.perform(get("/api/lottery/rating?game=CRASH").with(authentication(auth)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rows").isEmpty());
        configure(false,100);
        var r = rounds.findById(flight.id()).orElseThrow();
        r.setDeadline(Instant.now().minusMillis(1));
        game.expire(student.getId());
        var state = game.state(auth);
        assertThat(state.history().getFirst().outcome()).isEqualTo(AUTO);
        assertThat(state.balances().labs().getFirst().current()).isEqualTo(10);
        assertThat(state.overflow().remaining()).isEqualByComparingTo("1");
        var transfer = new Transfer(flight.id(),state.overflow().version(),LAB,2);
        var paid = game.transfer(auth,transfer);
        assertThat(paid.overflow()).isNull();
        assertThat(paid.balances().labs().get(1).current()).isEqualTo(1);
        var actor = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        mvc.perform(get("/api/admin/lottery/rating?game=crash").with(authentication(actor)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rows[0].crashRoundsCount").value(1))
                .andExpect(jsonPath("$.rows[0].wonLab").value(2)).andExpect(jsonPath("$..crashAt").doesNotExist());
        mvc.perform(get("/api/lottery/rating").with(authentication(auth)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rows[0].gamesCount").value(1))
                .andExpect(jsonPath("$.rows[0].wonLab").value(2));
        assertThatThrownBy(() -> game.transfer(auth,transfer)).isInstanceOf(IllegalStateException.class);
    }

    @Test void permissionsAndLimits() throws Exception {
        String url = "/api/admin/lottery/crash";
        mvc.perform(get(url).with(authentication(auth))).andExpect(status().isForbidden());
        mvc.perform(put(url).with(authentication(auth)).contentType("application/json").content(json.writeValueAsBytes(settings)))
                .andExpect(status().isForbidden());
        var actor = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        var bad = new Settings(settings.version(),new Rules(true,101,80,4,BigDecimal.TEN,settings.rules().limits(),BigDecimal.TWO,30));
        mvc.perform(put(url).with(authentication(actor)).contentType("application/json").content(json.writeValueAsBytes(bad)))
                .andExpect(status().isBadRequest());
        assertThatThrownBy(() -> game.launch(auth,new Launch(CTF,null,new BigDecimal("10.5"),null,null,settings.version())))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> game.launch(auth,new Launch(KT,1,BigDecimal.TEN,null,null,settings.version())))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test void ctfPayoutRoundsDownAndCannotBeCollectedTwice() throws Exception {
        em.persist(ScoreAdjustment.builder().studentId(student.getId()).points(50).reason("test").build());
        em.flush();
        var request = new Launch(CTF,null,BigDecimal.TEN,new BigDecimal("1.59"),null,settings.version());
        mvc.perform(post("/api/lottery/crash/launch").with(authentication(auth)).contentType("application/json")
                .content(json.writeValueAsBytes(request))).andExpect(status().isOk())
                .andExpect(jsonPath("$.current.stake").value(10)).andExpect(jsonPath("$..crashAt").doesNotExist());
        var r = rounds.findByStudentIdAndFinishedAtIsNull(student.getId()).orElseThrow();
        r.setDeadline(Instant.now().minusMillis(10));
        game.expire(student.getId());
        var paid = game.cashout(auth, new Cashout(r.getId()));
        assertThat(paid.balances().ctf()).isEqualTo(55);
        assertThat(paid.history().getFirst().delta()).isEqualByComparingTo("5");
    }

    @Test void survivalAppliesOnEveryDoubling() {
        var rules = new Rules(true,0,50,6,BigDecimal.TEN,settings.rules().limits(),BigDecimal.TWO,30);
        var rng = new java.util.Random(301);
        int doubles = 0, quadruples = 0;
        for (int i = 0; i < 10000; i++) {
            var crash = CrashEngine.sample(rules,rng);
            if (crash == null || crash.doubleValue() > 2) doubles++;
            if (crash == null || crash.doubleValue() > 4) quadruples++;
        }
        assertThat(doubles).isBetween(4800,5200);
        assertThat(quadruples).isBetween(2300,2700);
    }

    @Test void minimumIsEnforcedOnBothRoutesAndFrozenAtLaunch() {
        var early = new Launch(KT,1,BigDecimal.TWO,new BigDecimal("1.10"),null,settings.version());
        assertThatThrownBy(() -> game.launch(auth,early)).hasMessageContaining("Автовывод");
        var id = game.launch(auth,bet()).current().id();
        var row = rounds.findById(id).orElseThrow();
        row.setCrashAt(new BigDecimal("3.72"));
        row.setDeadline(CrashEngine.deadline(row));
        assertThatThrownBy(() -> game.cashout(auth,new Cashout(id))).hasMessageContaining("1.30");
        assertThat(row.getOutcome()).isNull();
        assertThat(game.admin(Filter.ALL,null,null).history()).isEmpty();
        row.setCreatedAt(Instant.now().minusSeconds(3));
        row.setDeadline(CrashEngine.deadline(row));
        var paid = game.cashout(auth,new Cashout(id)).history().getFirst();
        assertThat(paid.crashAt()).isNull();
        assertThat(paid.outcome()).isEqualTo(MANUAL);
        assertThat(game.admin(Filter.ALL,null,null).history().getFirst().crashAt()).isEqualByComparingTo("3.72");
    }

    @Test void rollingQuotaCountsAllSourcesAndExpiresAfter24Hours() {
        settings = game.configure(admin,new Settings(settings.version(),new Rules(true,100,50,6,
                new BigDecimal("1.75"),settings.rules().limits(),new BigDecimal("1.25"),1)));
        var state = game.launch(auth,bet());
        var id = state.history().getFirst().flight().id();
        assertThat(state.quota().availableAt()).isNotNull();
        var next = new Launch(LAB,1,BigDecimal.TWO,null,id,settings.version());
        assertThatThrownBy(() -> game.launch(auth,next)).hasMessageContaining("24 часа");
        rounds.findById(id).orElseThrow().setCreatedAt(Instant.now().minusSeconds(86401));
        assertThat(game.state(auth).quota().used()).isZero();
    }

    @Test void fractionalRocketTransfersCarryAcrossFlightsInsteadOfRoundingUp() {
        for (int i = 1; i <= 8; i++) {
            var spec = com.arcx.ctfplatform.students.service.lab.LabScoreService.getLabSpec(i);
            em.persist(StudentLab.builder().student(student).labNumber(i).score(spec.maxTotal())
                    .maxRawScore(spec.maxRawScore()).maxDefenseScore(spec.maxDefenseScore()).build());
        }
        em.flush();
        var auto = new BigDecimal("1.50");
        java.util.UUID previous = null;
        for (int i = 1; i <= 2; i++) {
            var launch = new Launch(LAB,1,BigDecimal.ONE,auto,previous,settings.version());
            var id = game.launch(auth,launch).current().id();
            var row = rounds.findById(id).orElseThrow();
            row.setDeadline(Instant.now().minusMillis(2));
            var pending = game.state(auth);
            assertThat(pending.overflow().remaining()).isEqualByComparingTo("0.50");
            var paid = game.transfer(auth,new Transfer(id,pending.overflow().version(),CTF,null));
            assertThat(paid.balances().ctf()).isEqualTo(i / 2);
            assertThat(paid.history().getFirst().ctfCarry()).isEqualByComparingTo(i == 1 ? "0.50" : "0");
            previous = id;
        }
    }

    @Test void crashWinsTiesAndPreUpgradeFlightKeepsOriginalPayout() {
        var r = new CrashRound();
        r.setRules(settings.rules());
        r.setCreatedAt(Instant.EPOCH);
        r.setAutoAt(BigDecimal.TWO);
        r.setCrashAt(BigDecimal.TWO);
        r.setDeadline(CrashEngine.deadline(r));
        assertThat(r.getDeadline()).isEqualTo(Instant.ofEpochSecond(6));
        CrashEngine.finish(r,r.getDeadline().minusMillis(1));
        assertThat(r.getMultiplier()).isEqualByComparingTo("1.99");
        CrashEngine.finish(r,r.getDeadline());
        assertThat(r.getOutcome()).isEqualTo(CRASH);
        r.setAutoAt(null);
        r.setCrashAt(null);
        r.setDeadline(CrashEngine.deadline(r));
        CrashEngine.finish(r,r.getDeadline());
        assertThat(r.getOutcome()).isEqualTo(CAP);
        assertThat(r.getMultiplier()).isEqualByComparingTo("10");
    }

    @Test void crossingCapWithoutCashoutLosesStakeExactlyOnceAfterDisconnect() {
        var flight = game.launch(auth,bet()).current();
        var r = rounds.findById(flight.id()).orElseThrow();
        assertThat(r.getCrashAt()).isEqualByComparingTo("10.01");
        r.setCreatedAt(Instant.now().minusSeconds(30));
        r.setDeadline(CrashEngine.deadline(r));
        em.flush();
        em.clear();
        game.expire(student.getId());
        var paid = game.cashout(auth,new Cashout(flight.id()));
        assertThat(paid.current()).isNull();
        assertThat(paid.balances().kts().getFirst().current()).isEqualTo(6);
        var result = paid.history().getFirst();
        assertThat(result.outcome()).isEqualTo(CRASH);
        assertThat(result.delta()).isEqualByComparingTo("-2");
        assertThat(result.multiplier()).isEqualByComparingTo("10.01");
        assertThat(game.admin(Filter.ALL,CRASH,null).history().getFirst().crashAt()).isEqualByComparingTo("10.01");
    }

    @Test void receivedBeforeCrashWinsEvenIfExpiryAndAnotherTabRunBeforeSettlement() {
        var id = game.launch(auth,bet()).current().id();
        var user = (User) auth.getPrincipal();
        var r = rounds.findById(id).orElseThrow();
        var paid = cashouts.submit(user.getId(), id, () -> {
            var received = cashouts.checkedAt(user.getId(), id, Instant.MAX);
            // Make the last valid instant deterministic without sleeping or racing the scheduler.
            r.setCrashAt(BigDecimal.TWO);
            r.setCreatedAt(received.minusSeconds(6).plusNanos(1000));
            r.setDeadline(CrashEngine.deadline(r));
            em.flush();
            assertThat(Instant.now()).isAfter(r.getDeadline());
            assertThat(cashouts.checkedAt(admin.getId(), id, Instant.MAX)).isEqualTo(Instant.MAX);
            assertThatThrownBy(() -> cashouts.submit(user.getId(), id, () -> game.cashout(auth,new Cashout(id))))
                    .hasMessageContaining("уже обрабатывается");
            game.expire(student.getId());
            assertThat(game.state(auth).current().id()).isEqualTo(id);
            return game.cashout(auth,new Cashout(id));
        });
        assertThat(paid.history().getFirst().outcome()).isEqualTo(MANUAL);
        assertThat(paid.history().getFirst().multiplier()).isEqualByComparingTo("1.99");
        assertThat(cashouts.checkedAt(user.getId(), id, Instant.MAX)).isEqualTo(Instant.MAX);
        assertThat(game.cashout(auth,new Cashout(id)).history()).isEqualTo(paid.history());
    }

    @Test void cashoutAtTheCrashInstantIsTooLate() {
        var id = game.launch(auth,bet()).current().id();
        var r = rounds.findById(id).orElseThrow();
        var paid = cashouts.submit(student.getUserId(), id, () -> {
            r.setCrashAt(BigDecimal.TWO);
            r.setCreatedAt(cashouts.checkedAt(student.getUserId(), id, Instant.MAX).minusSeconds(6));
            r.setDeadline(CrashEngine.deadline(r));
            return game.cashout(auth,new Cashout(id));
        });
        assertThat(paid.history().getFirst().outcome()).isEqualTo(CRASH);
        assertThat(paid.balances().kts().getFirst().current()).isEqualTo(6);
    }

    @Test void failedRequestDoesNotBlockAnotherCashoutOverHttp() throws Exception {
        var id = game.launch(auth,bet()).current().id();
        var request = new Cashout(id);
        assertThatThrownBy(() -> cashouts.submit(student.getUserId(), id, () -> game.cashout(auth,request)))
                .hasMessageContaining("1.30");
        var r = rounds.findById(id).orElseThrow();
        r.setCreatedAt(Instant.now().minusSeconds(4));
        r.setDeadline(CrashEngine.deadline(r));
        mvc.perform(post("/api/lottery/crash/cashout").with(authentication(auth))
                        .contentType("application/json").content(json.writeValueAsBytes(request)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.history[0].outcome").value("MANUAL"));
    }

    @Test void staleCashoutNeverReturnsAnExpiredFlightAsLive() {
        var launch = game.launch(auth,bet());
        var r = rounds.findById(launch.current().id()).orElseThrow();
        assertThat(Instant.ofEpochMilli(launch.serverTime())).isBefore(r.getDeadline());
        r.setCreatedAt(Instant.now().minusSeconds(30));
        r.setDeadline(CrashEngine.deadline(r));
        var snapshot = game.cashout(auth,new Cashout(java.util.UUID.randomUUID()));
        assertThat(snapshot.current()).isNull();
        assertThat(snapshot.history().getFirst().outcome()).isEqualTo(CRASH);
        assertThat(snapshot.history().getFirst().multiplier()).isEqualByComparingTo("10.01");
        assertThat(snapshot.balances().kts().getFirst().current()).isEqualTo(6);
        assertThat(game.state(auth).history()).isEqualTo(snapshot.history());
    }

    @Test void explicitAutoAtCapStillWinsEvenIfSettledAfterCrash() {
        var request = new Launch(KT,1,BigDecimal.TWO,BigDecimal.TEN,null,settings.version());
        var flight = game.launch(auth,request).current();
        var r = rounds.findById(flight.id()).orElseThrow();
        r.setCreatedAt(Instant.now().minusSeconds(30));
        r.setDeadline(CrashEngine.deadline(r));
        var result = game.cashout(auth,new Cashout(flight.id())).history().getFirst();
        assertThat(result.outcome()).isEqualTo(AUTO);
        assertThat(result.multiplier()).isEqualByComparingTo("10");
        assertThat(result.delta().add(result.remaining())).isEqualByComparingTo("18");
    }

    @Test void lastSafeHundredthIsCollectibleEvenAtFastestSpeed() {
        for (String value : new String[]{"1.75","100.00","1000.00"}) {
            var cap = new BigDecimal(value);
            var rules = new Rules(true,0,100,2,cap,settings.rules().limits(),new BigDecimal("1.30"),30);
            var r = new CrashRound();
            r.setRules(rules);
            r.setCreatedAt(Instant.EPOCH);
            r.setCrashAt(CrashEngine.sample(rules,new java.util.Random(101)));
            r.setDeadline(CrashEngine.deadline(r));
            CrashEngine.finish(r,r.getDeadline().minusNanos(1000));
            assertThat(r.getOutcome()).isEqualTo(MANUAL);
            assertThat(r.getMultiplier()).isEqualByComparingTo(cap);
            CrashEngine.finish(r,r.getDeadline());
            assertThat(r.getOutcome()).isEqualTo(CRASH);
            assertThat(r.getMultiplier()).isEqualByComparingTo(cap.add(new BigDecimal("0.01")));
            r.setAutoAt(cap);
            assertThat(CrashEngine.deadline(r)).isBefore(r.getDeadline());
        }
    }
}
