package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.lottery.dto.AdminHistory.Filter;
import com.arcx.ctfplatform.lottery.dto.BlackjackDto.Transfer;
import com.arcx.ctfplatform.lottery.dto.SlotDto.*;
import com.arcx.ctfplatform.lottery.entity.BlackjackConfig.Limit;
import com.arcx.ctfplatform.lottery.entity.SlotConfig.Rules;
import com.arcx.ctfplatform.lottery.entity.SlotConfig.Bonus;
import com.arcx.ctfplatform.lottery.entity.SlotConfig.Paytable;
import com.arcx.ctfplatform.lottery.repository.SlotRoundRepository;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.service.lab.LabScoreService;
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
import java.util.List;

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
class SlotPostgresTest {
    @Autowired SlotService game;
    @Autowired SlotRoundRepository rounds;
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
        admin = account("slotadmin", Role.ADMIN);
        var user = account("player", Role.STUDENT);
        student = students.saveAndFlush(Student.builder().studentCode("hidden-code").userId(user.getId()).kt1(8).build());
        auth = new UsernamePasswordAuthenticationToken(user,null,user.getAuthorities());
        var page = game.admin(admin, Filter.ALL, null, null);
        settings = page.settings();
        assertThat(settings.rules()).isEqualTo(page.defaults());
        configure(true, 0);
    }

    private User account(String name, Role role) {
        return users.saveAndFlush(User.builder().username(name).email(name + "@test.invalid").passwordHash("unused")
                .role(role).status(UserStatus.ACTIVE).build());
    }

    private void configure(boolean enabled, int chance) {
        var old = settings.rules();
        settings = game.configure(admin, new Settings(settings.version(),
                new Rules(enabled, chance, old.symbols(), old.lengths(), old.limits(), old.bonusRates(), old.table())));
    }

    @Test void customPathSurvivesReloadAndOldWinsKeepTheirCellsAfterReset() {
        var r = settings.rules();
        var t = r.table();
        var paths = List.of("20201");
        var table = new Paytable(t.payouts(),t.bonuses(),t.factors(),t.levels(),paths);
        var rates = new java.util.EnumMap<>(r.bonusRates());
        rates.replaceAll((k,v) -> 0);
        var custom = new Rules(true,100,r.symbols(),r.lengths(),r.limits(),rates,table);
        var oldVersion = settings.version();
        settings = game.configure(admin,new Settings(oldVersion,custom));
        em.clear();
        assertThat(game.state(auth).lines()).isEqualTo(paths);
        assertThatThrownBy(() -> game.spin(auth,new Spin(KT,1,BigDecimal.ONE,null,oldVersion)))
                .hasMessageContaining("изменились");
        game.spin(auth,new Spin(KT,1,BigDecimal.ONE,null,settings.version()));
        game.configure(admin,new Settings(settings.version(),SlotEngine.DEFAULT_RULES));
        em.flush(); em.clear();
        var state = game.state(auth);
        assertThat(state.lines()).isEqualTo(SlotEngine.LINES);
        var draw = state.history().getFirst().draw();
        assertThat(draw.highlights()).isEqualTo(List.of(2,3,8,9,13).subList(0,draw.matched()));
    }

    @Test void resetRestoresInitialRulesAndPreservesHistoryAndPoints() {
        game.spin(auth, new Spin(KT, 1, BigDecimal.TWO, null, settings.version()));
        em.flush();
        em.clear();
        var page = game.admin(admin, Filter.ALL, null, null);
        var reset = game.configure(admin, new Settings(settings.version(), page.defaults()));
        em.clear();
        var restored = game.admin(admin, Filter.ALL, null, null);
        assertThat(restored.settings().rules()).isEqualTo(page.defaults());
        assertThat(reset.rules().enabled()).isFalse();
        assertThat(restored.history()).isEqualTo(page.history());
        assertThat(students.findById(student.getId()).orElseThrow().getKt1()).isEqualTo(6);
    }

    @Test void ctfCannotSilentlyTruncateAWinAtTheBalanceLimit() {
        em.persist(ScoreAdjustment.builder().studentId(student.getId()).points(Integer.MAX_VALUE-1).reason("test").build());
        em.flush();
        configure(true,100);
        assertThat(game.state(auth).balances().ctf()).isEqualTo(Integer.MAX_VALUE-1);
        assertThatThrownBy(() -> game.spin(auth,new Spin(CTF,null,BigDecimal.TEN,null,settings.version())))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("CTF");
        assertThat(rounds.count()).isZero();
        assertThat(game.state(auth).balances().ctf()).isEqualTo(Integer.MAX_VALUE-1);
    }

    private void fillLabs() {
        for (var spec : LabScoreService.LAB_SPECS.values()) {
            em.persist(StudentLab.builder().student(student).labNumber(spec.labNumber())
                    .maxRawScore(spec.maxRawScore()).maxDefenseScore(spec.maxDefenseScore())
                    .score(spec.maxTotal()).build());
        }
        em.flush();
    }

    @Test void fractionalCreditSurvivesHistoryClearAndFitsExactlyAtCtfLimit() {
        em.persist(ScoreAdjustment.builder().studentId(student.getId()).points(Integer.MAX_VALUE-1).reason("test").build());
        fillLabs();
        var r = settings.rules();
        var limits = new java.util.EnumMap<>(r.limits());
        limits.put(LAB, new Limit(true,new BigDecimal("0.01"),BigDecimal.TEN));
        var rates = new java.util.EnumMap<>(r.bonusRates());
        rates.replaceAll((key,value) -> key == Bonus.FRUITS ? 10000 : 0);
        settings = game.configure(admin,new Settings(settings.version(),
                new Rules(true,100,r.symbols(),r.lengths(),limits,rates,r.table())));
        var first = game.spin(auth,new Spin(LAB,1,new BigDecimal("0.15"),null,settings.version()));
        var paid = game.transfer(auth,new Transfer(first.lastRoundId(),first.overflow().version(),CTF,null));
        assertThat(paid.ctfCarry()).isEqualByComparingTo("0.60");
        assertThat(paid.balances().ctf()).isEqualTo(Integer.MAX_VALUE-1);
        var cleared = game.clearHistory(auth);
        var second = game.spin(auth,new Spin(LAB,1,new BigDecimal("0.15"),cleared.lastRoundId(),settings.version()));
        var result = game.transfer(auth,new Transfer(second.lastRoundId(),second.overflow().version(),CTF,null));
        assertThat(result.ctfCarry()).isEqualByComparingTo("0.20");
        assertThat(result.balances().ctf()).isEqualTo(Integer.MAX_VALUE);
    }

    @Test void transferCannotWrapTheCtfBalanceToZero() {
        em.persist(ScoreAdjustment.builder().studentId(student.getId()).points(Integer.MAX_VALUE).reason("test").build());
        fillLabs();
        configure(true,100);
        var win = game.spin(auth,new Spin(LAB,1,BigDecimal.ONE,null,settings.version()));
        var request = new Transfer(win.lastRoundId(), win.overflow().version(), CTF, null);
        assertThatThrownBy(()->game.transfer(auth,request)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("CTF");
        assertThat(game.state(auth).overflow()).isEqualTo(win.overflow());
        assertThat(game.state(auth).balances().ctf()).isEqualTo(Integer.MAX_VALUE);
    }

    @Test void stakeAndReplay() {
        var bet = new Spin(KT,1,BigDecimal.TWO,null,settings.version());
        var state = game.spin(auth, bet);
        assertThat(state.history().getFirst().delta()).isEqualByComparingTo("-2");
        assertThat(student.getKt1()).isEqualTo(6);
        assertThatThrownBy(() -> game.spin(auth, bet)).isInstanceOf(IllegalStateException.class);
        assertThat(rounds.count()).isOne();
    }

    @Test void studentViewExcludesWeightsAndAdminRequiresPermission() throws Exception {
        game.spin(auth, new Spin(KT,1,BigDecimal.TWO,null,settings.version()));
        em.clear();
        mvc.perform(get("/api/lottery/slots").with(authentication(auth)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.history[0].draw.cells.length()").value(15))
                .andExpect(jsonPath("$.payouts.SEVEN[2]").value(50))
                .andExpect(jsonPath("$.bonuses.SEVENS").value(100))
                .andExpect(jsonPath("$..bonusRates").doesNotExist())
                .andExpect(jsonPath("$..factors").doesNotExist())
                .andExpect(jsonPath("$..winChance").doesNotExist())
                .andExpect(jsonPath("$..symbols").doesNotExist()).andExpect(jsonPath("$..lengths").doesNotExist());
        mvc.perform(get("/api/admin/lottery/slots").with(authentication(auth))).andExpect(status().isForbidden());
        for (var filter : new String[]{"ALL", "SLOTS"}) {
            mvc.perform(get("/api/lottery/rating?game=" + filter).with(authentication(auth)))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.rows[0].slotRoundsCount").value(1))
                    .andExpect(jsonPath("$.rows[0].lostKt").value(2));
        }
        var actor = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        mvc.perform(get("/api/admin/lottery/slots?outcome=LOSS&source=KT").with(authentication(actor)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.settings.rules.winChance").value(0))
                .andExpect(jsonPath("$.historyInfo.total").value(1));
    }

    @Test void onlyStaffCanSetValidOdds() throws Exception {
        var url = "/api/admin/lottery/slots";
        var actor = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        var r = settings.rules();
        assertThat(r.table()).isEqualTo(SlotEngine.DEFAULTS);
        var valid = new Settings(settings.version(),new Rules(true,40,r.symbols(),r.lengths(),r.limits(),r.bonusRates(),r.table()));
        var invalid = new Settings(settings.version(),new Rules(true,101,r.symbols(),r.lengths(),r.limits(),r.bonusRates(),r.table()));
        mvc.perform(put(url).with(authentication(auth)).contentType("application/json").content(json.writeValueAsBytes(valid)))
                .andExpect(status().isForbidden());
        mvc.perform(put(url).with(authentication(actor)).contentType("application/json").content(json.writeValueAsBytes(invalid)))
                .andExpect(status().isBadRequest());
        mvc.perform(put(url).with(authentication(actor)).contentType("application/json").content(json.writeValueAsBytes(valid)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rules.winChance").value(40));
    }

    @Test void fullBoardPaysOnceAndRemainsVisibleInHistory() {
        var r = settings.rules();
        var rates = new java.util.EnumMap<Bonus,Integer>(Bonus.class);
        for (var bonus : Bonus.values()) rates.put(bonus, bonus == Bonus.SEVENS ? 10000 : 0);
        var prizes = new java.util.EnumMap<>(r.table().bonuses());
        prizes.put(Bonus.SEVENS, 177);
        var table = new Paytable(r.table().payouts(), prizes, r.table().factors(), r.table().levels(), r.table().lines());
        settings = game.configure(admin, new Settings(settings.version(),
                new Rules(true,100,r.symbols(),r.lengths(),r.limits(),rates,table)));
        assertThat(game.state(auth).bonuses().get(Bonus.SEVENS)).isEqualTo(177);
        game.spin(auth, new Spin(KT,1,BigDecimal.ONE,null,settings.version()));
        game.configure(admin, new Settings(settings.version(),r));
        em.clear();
        var result = game.state(auth).history().getFirst();
        assertThat(result.draw().bonus()).isEqualTo(Bonus.SEVENS);
        assertThat(result.draw().highlights()).hasSize(15);
        assertThat(result.draw().multiplier()).isEqualTo(177);
        assertThat(result.delta().add(result.remaining())).isEqualByComparingTo("176");
    }

    @Test void clearingIsPersonalAndPreservesPointsRatingAndReplayGuard() throws Exception {
        var bet = new Spin(KT,1,BigDecimal.ONE,null,settings.version());
        var id = game.spin(auth,bet).lastRoundId();
        var actor = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        mvc.perform(delete("/api/admin/lottery/slots/history").with(authentication(auth)))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/lottery/slots/history").with(authentication(auth)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.history").isEmpty())
                .andExpect(jsonPath("$.lastRoundId").value(id.toString()));
        assertThat(game.admin(admin, Filter.ALL, null, null).history()).hasSize(1);
        mvc.perform(delete("/api/admin/lottery/slots/history").with(authentication(actor)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.historyInfo.total").value(0))
                .andExpect(jsonPath("$.historyInfo.players").isEmpty());
        var other = account("other_staff",Role.INSTRUCTOR);
        assertThat(game.admin(other, Filter.ALL, null, null).history()).hasSize(1);
        assertThat(rounds.findAllByFinishedAtIsNotNull()).hasSize(1);
        assertThat(student.getKt1()).isEqualTo(7);
        assertThatThrownBy(() -> game.spin(auth, bet)).isInstanceOf(IllegalStateException.class);
        var next = game.spin(auth,new Spin(KT,1,BigDecimal.ONE,id,settings.version()));
        assertThat(next.history()).hasSize(1);
        assertThat(next.lastRoundId()).isNotEqualTo(id);
        assertThat(game.admin(admin, Filter.ALL, null, null).history()).hasSize(1);
        assertThat(game.admin(other, Filter.ALL, null, null).history()).hasSize(2);
    }

    @Test void animationSpeedIsValidatedAndSharedWithThePlayer() throws Exception {
        var actor = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        var request = json.valueToTree(settings);
        var levels = (com.fasterxml.jackson.databind.node.ObjectNode) request.at("/rules/table/levels");
        for (int speed : new int[]{49,201}) {
            levels.put("speedPercent",speed);
            mvc.perform(put("/api/admin/lottery/slots").with(authentication(actor)).contentType("application/json")
                    .content(json.writeValueAsBytes(request))).andExpect(status().isBadRequest());
        }
        levels.put("speedPercent",150);
        mvc.perform(put("/api/admin/lottery/slots").with(authentication(actor)).contentType("application/json")
                .content(json.writeValueAsBytes(request))).andExpect(status().isOk());
        assertThat(game.state(auth).levels().speedPercent()).isEqualTo(150);
    }

    @Test void clearDoesNotDiscardUnallocatedWinnings() {
        em.persist(StudentLab.builder().student(student).labNumber(1).score(10).rawScore(8)
                .defenseScore(2).maxRawScore(8).maxDefenseScore(2).isAccepted(true).build());
        em.flush();
        configure(true,100);
        var win = game.spin(auth,new Spin(LAB,1,BigDecimal.ONE,null,settings.version()));
        var cleared = game.clearHistory(auth);
        assertThat(cleared.history()).isEmpty();
        assertThat(cleared.overflow()).isEqualTo(win.overflow());
        assertThat(cleared.overflow()).isNotNull();
        var paid = game.transfer(auth,new Transfer(cleared.lastRoundId(),cleared.overflow().version(),LAB,2));
        assertThat(paid.balances().labs().get(1).current()).isPositive();
        assertThat(paid.history()).isEmpty();
    }

    @Test void staleConfigCannotChargeStudent() {
        var bet = new Spin(KT,1,BigDecimal.TWO,null,settings.version());
        configure(true, 100);
        assertThatThrownBy(() -> game.spin(auth, bet)).isInstanceOf(IllegalStateException.class);
        assertThat(student.getKt1()).isEqualTo(8);
    }

    @Test void overflowSurvivesDisableAndIsPaidOnce() {
        em.persist(StudentLab.builder().student(student).labNumber(1).score(10).rawScore(8)
                .defenseScore(2).maxRawScore(8).maxDefenseScore(2).isAccepted(true).build());
        em.flush();
        configure(true, 100);
        var state = game.spin(auth, new Spin(LAB,1,BigDecimal.ONE,null,settings.version()));
        var win = state.history().getFirst();
        int net = win.draw().multiplier() - 1;
        assertThat(state.overflow().remaining()).isEqualByComparingTo(BigDecimal.valueOf(net));
        configure(false, 0);
        var transfer = new Transfer(win.id(),state.overflow().version(),LAB,2);
        var paid = game.transfer(auth, transfer);
        assertThat(paid.balances().labs().get(1).current()).isEqualTo(Math.min(12,net));
        assertThat(paid.history().getFirst().delta().add(paid.history().getFirst().remaining()))
                .isEqualByComparingTo(BigDecimal.valueOf(net));
        assertThatThrownBy(() -> game.transfer(auth, transfer)).isInstanceOf(IllegalStateException.class);
    }
}
