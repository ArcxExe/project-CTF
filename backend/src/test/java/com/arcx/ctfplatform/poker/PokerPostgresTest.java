package com.arcx.ctfplatform.poker;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.entity.AcademicGroup;
import com.arcx.ctfplatform.academic.repository.AcademicGroupRepository;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.students.entity.lab.StudentLab;
import com.arcx.ctfplatform.students.entity.lab.LabScore;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.students.repository.lab.StudentLabRepository;
import com.arcx.ctfplatform.users.entity.*;
import com.arcx.ctfplatform.users.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.LAB;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.CTF;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.KT;
import static com.arcx.ctfplatform.poker.PokerService.*;
import static com.arcx.ctfplatform.poker.PokerService.Move.*;
import static com.arcx.ctfplatform.poker.PokerStore.StudentRule.*;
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
class PokerPostgresTest {
    @Autowired MockMvc mvc;
    @Autowired PokerService game;
    @Autowired PokerExchange exchange;
    @Autowired PokerStore store;
    @Autowired UserRepository users;
    @Autowired StudentRepository students;
    @Autowired AcademicGroupRepository groups;
    @Autowired StudentLabRepository labs;
    @Autowired LabScoreRepository totals;
    @Autowired ScoreAdjustmentRepository adjustments;
    @Autowired ObjectMapper json;

    void configure(boolean enabled, int lab) {
        game.configure(UUID.randomUUID(), new Change(store.config(false).revision(),
                new PokerStore.Settings(enabled,10,lab,100,10,30,Set.of(),false,false,Map.of())));
    }
    Authentication student(String name) {
        User u = users.save(User.builder().username(name).email(name+"@test.invalid").passwordHash("unused")
                .role(Role.STUDENT).status(UserStatus.ACTIVE).build());
        Student s = students.save(Student.builder().userId(u.getId()).studentCode(name).kt1(8).build());
        labs.saveAndFlush(StudentLab.builder().student(s).labNumber(1).score(8).rawScore(6).defenseScore(2)
                .maxRawScore(8).maxDefenseScore(2).isAccepted(true).build());
        return new UsernamePasswordAuthenticationToken(u, null, u.getAuthorities());
    }
    PokerExchange.Transfer deposit(boolean confirmed) {
        return new PokerExchange.Transfer(1,0,true,null,LAB,1,BigDecimal.valueOf(6),BigDecimal.valueOf(8),confirmed);
    }
    @BeforeEach
    void enable() { configure(true,100); }

    Student recordFor(Authentication auth) {
        return students.findByUserId(((User)auth.getPrincipal()).getId()).orElseThrow();
    }

    void permissions(boolean enabled, boolean onlySelected, Set<UUID> groups, Map<UUID,PokerStore.StudentRule> rules) {
        game.configure(UUID.randomUUID(), new Change(store.config(false).revision(),
                new PokerStore.Settings(enabled,10,100,100,10,30,groups,false,onlySelected,rules)));
    }

    @Test
    void personalRulesOverrideGroupsButNotTheGlobalSwitch() throws Exception {
        var a = student("included"); var b = student("excluded"); var c = student("regular");
        var group = groups.saveAndFlush(AcademicGroup.builder().name("Access group").build());
        for (var auth : List.of(b,c)) {
            var row = recordFor(auth);
            row.setAcademicGroup(group);
            students.saveAndFlush(row);
        }
        var rules = Map.of(recordFor(a).getId(), ALLOW, recordFor(b).getId(), DENY);
        var allowedGroups = Set.of(group.getId());
        permissions(true,false,allowedGroups,rules);
        assertThat(game.admin().students()).extracting(PokerStore.AccessStudent::username)
                .contains("included","excluded","regular");
        assertThat(game.admin().historyStudents()).isEmpty();
        assertThat(game.admin().config().settings().studentRules()).isEqualTo(rules);
        assertThat(game.access(a).enabled()).isTrue();
        assertThat(game.access(b).enabled()).isFalse();
        assertThat(game.access(c).enabled()).isTrue();
        game.command(a,new Command(CREATE,null,0,300,3,true,false));
        var r = game.state(c).rooms().getFirst();
        assertThat(game.state(b).rooms()).isEmpty();
        assertThat(json.writeValueAsString(game.state(c))).doesNotContain("studentRules",recordFor(a).getId().toString());
        assertThatThrownBy(() -> game.command(b,new Command(JOIN,r.id(),r.version(),300,0,false,false)))
                .hasMessageContaining("недоступен");
        assertThatThrownBy(() -> game.command(b,new Command(CREATE,null,0,300,2,true,false)))
                .hasMessageContaining("недоступен");
        permissions(true,true,allowedGroups,rules);
        assertThat(game.access(a).enabled()).isTrue();
        assertThat(game.access(c).enabled()).isFalse();
        permissions(false,true,allowedGroups,rules);
        assertThat(game.access(a)).isEqualTo(new Access(false,false,0));
        permissions(true,false,allowedGroups,Map.of());
        assertThat(game.access(a).enabled()).isFalse();
        assertThat(game.access(b).enabled()).isTrue();
        assertThatThrownBy(() -> permissions(true,false,Set.of(),Map.of(UUID.randomUUID(),ALLOW)))
                .hasMessageContaining("Список студентов");
    }

    @Test
    void denialFinishesOnlyTheCurrentHandAndPreservesRefunds() {
        var a = student("leaving"); var b = student("staying"); var c = student("watching");
        exchange.exchange(a,deposit(true)); exchange.exchange(b,deposit(true));
        game.command(a,new Command(CREATE,null,1,400,3,false,false));
        var r = game.state(b).rooms().getFirst();
        game.command(b,new Command(JOIN,r.id(),r.version(),400,0,false,false));
        game.command(a,move(a,READY)); game.command(b,move(b,READY));
        var fold = move(a,FOLD);
        var play = game.state(a).play();
        permissions(true,false,Set.of(),Map.of(recordFor(a).getId(),DENY));
        assertThat(game.state(a).play().closing()).isTrue();
        assertThat(game.state(b).play().closing()).isFalse();
        assertThat(game.state(b).play().deadline()).isEqualTo(play.deadline());
        assertThat(game.access(a)).isEqualTo(new Access(false,true,600));
        assertThat(game.state(c).rooms()).hasSize(1);
        game.command(a,fold);
        assertThat(game.access(a)).isEqualTo(new Access(false,false,595));
        assertThat(game.access(b)).isEqualTo(new Access(true,true,605));
        assertThat(game.state(b).play().players()).hasSize(1);
        var wallet = exchange.wallet(a);
        assertThat(wallet.canDeposit()).isFalse();
        exchange.exchange(a,new PokerExchange.Transfer(wallet.revision(),wallet.version(),false,
                wallet.lots().getFirst().id,LAB,1,BigDecimal.ONE,BigDecimal.TWO,false));
        assertThat(game.access(a).balance()).isEqualTo(495);
        var remaining = exchange.wallet(a);
        assertThatThrownBy(() -> exchange.exchange(a,new PokerExchange.Transfer(remaining.revision(),
                remaining.version(),true,null,LAB,1,BigDecimal.ONE,BigDecimal.valueOf(3),true)))
                .hasMessageContaining("Пополнение закрыто");
    }

    @Test
    void removingABlockedWaitingSeatStartsTheRemainingReadyPlayersAndCanBeReversed() {
        var a = student("first"); var b = student("second"); var c = student("third");
        game.command(a,new Command(CREATE,null,0,300,3,true,false));
        var r = game.state(b).rooms().getFirst();
        var join = new Command(JOIN,r.id(),r.version(),300,0,false,false);
        game.command(b,join); game.command(c,join);
        game.command(a,move(a,READY)); game.command(b,move(b,READY));
        permissions(true,false,Set.of(),Map.of(recordFor(c).getId(),DENY));
        assertThat(game.state(c).play()).isNull();
        assertThat(game.state(a).play().room().live()).isTrue();
        permissions(true,false,Set.of(),Map.of(recordFor(a).getId(),DENY));
        permissions(true,false,Set.of(),Map.of());
        game.command(c,join);
        var fold = move(a,FOLD);
        permissions(true,false,Set.of(),Map.of(recordFor(c).getId(),DENY));
        assertThat(game.state(c).play()).isNull();
        game.command(a,fold);
        assertThat(game.state(a).play().players()).hasSize(2);
        assertThat(game.history(c,0)).isEmpty();
    }

    @Test
    void profilesAreScopedToTheTableAndCountOnlyChipHands() throws Exception {
        var a = student("original");
        var b = student("guest");
        var id = students.findByUserId(((User)a.getPrincipal()).getId()).orElseThrow().getId();
        assertThat(game.profile(a,null).displayName()).isEqualTo("original");
        for (int delta : new int[]{90, -20, 0}) store.log(id,"HAND",delta,new PokerWallet(),Map.of());
        store.log(id,"DEPOSIT",100,new PokerWallet(),Map.of());
        var buf = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(160,160,1),"jpg",buf);
        mvc.perform(put("/api/poker/profile").with(authentication(a)).contentType("application/json")
                .content(json.writeValueAsBytes(new PokerProfiles.Edit("Мой ник",buf.toByteArray()))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.nickname").value("Мой ник"));
        game.command(a,new Command(CREATE,null,0,300,3,true,false));
        var room = game.state(a).play().room();
        assertThatThrownBy(() -> game.tableProfiles(b)).isInstanceOf(IllegalStateException.class);
        game.command(b,new Command(JOIN,room.id(),room.version(),300,0,false,false));
        var player = game.state(b).play().players().getFirst();
        assertThat(player.name()).isEqualTo("Мой ник");
        assertThat(game.leaders(b)).extracting(PokerStore.Leader::name).contains("Мой ник");
        assertThat(player.profileKey()).isNotEqualTo(id);
        var profiles = game.tableProfiles(b);
        assertThat(json.writeValueAsString(profiles)).doesNotContain("original",id.toString(),"ctfName");
        assertThat(profiles.get(player.profileKey()).avatar()).isNotEmpty();
        assertThat(profiles.get(player.profileKey()).stats()).isEqualTo(new PokerProfiles.Stats(1,1,1,90,20));
        assertThatThrownBy(() -> game.profile(a,new PokerProfiles.Edit(null,null))).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void canResetPokerNicknameAndRejectInvalidImages() {
        var a = student("defaultNick");
        game.profile(a,new PokerProfiles.Edit("Другой",null));
        assertThat(game.profile(a,new PokerProfiles.Edit("",null)).displayName()).isEqualTo("defaultNick");
        assertThatThrownBy(() -> game.profile(a,new PokerProfiles.Edit(null,new byte[]{1}))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> game.profile(a,new PokerProfiles.Edit("<invalid>",null))).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void ctfAndManualKtRoundTrip() {
        var a = student("otherpoints");
        var id = students.findByUserId(((User)a.getPrincipal()).getId()).orElseThrow().getId();
        adjustments.saveAndFlush(ScoreAdjustment.builder().studentId(id).points(60).reason("test").build());
        exchange.exchange(a,new PokerExchange.Transfer(1,0,true,null,CTF,null,BigDecimal.TEN,BigDecimal.valueOf(60),false));
        exchange.exchange(a,new PokerExchange.Transfer(1,1,true,null,KT,1,BigDecimal.TWO,BigDecimal.valueOf(8),false));
        var w = exchange.wallet(a);
        assertThat(w.balance()).isEqualTo(300);
        assertThat(w.targets().getFirst().current()).isEqualTo(50);
        exchange.exchange(a,new PokerExchange.Transfer(1,2,false,w.lots().get(1).id,KT,1,BigDecimal.TWO,BigDecimal.valueOf(6),false));
        exchange.exchange(a,new PokerExchange.Transfer(1,3,false,w.lots().getFirst().id,CTF,null,BigDecimal.TEN,BigDecimal.valueOf(50),false));
        assertThat(exchange.wallet(a).targets().getFirst().current()).isEqualTo(60);
        assertThat(exchange.wallet(a).balance()).isZero();
    }

    @Test
    void teacherEditPreventsAutomaticCreditAndManualTotalSurvives() {
        var a = student("manual");
        var s = students.findByUserId(((User)a.getPrincipal()).getId()).orElseThrow();
        totals.saveAndFlush(LabScore.builder().student(s).manualScoreOverride(true).score(24).build());
        exchange.exchange(a,deposit(true));
        var w = exchange.wallet(a);
        var lab = labs.findByStudentIdAndLabNumber(s.getId(),1).orElseThrow();
        lab.setScore(1);
        labs.saveAndFlush(lab);
        exchange.exchange(a,new PokerExchange.Transfer(1,1,false,w.lots().getFirst().id,LAB,1,BigDecimal.valueOf(6),BigDecimal.ONE,false));
        assertThat(lab.isAccepted()).isFalse();
        assertThat(totals.findByStudentId(s.getId()).orElseThrow().getScore()).isEqualTo(24);
    }

    @Test
    void disabledCannotSitEvenUsingDirectCommand() {
        var a = student("restricted");
        configure(false,100);
        assertThat(game.state(a).access().enabled()).isFalse();
        assertThatThrownBy(() -> game.command(a,new Command(CREATE,null,0,200,2,true,false)))
                .hasMessageContaining("недоступен");
    }

    @Test
    void onlyAdminCanSaveStudentRulesThroughApi() throws Exception {
        var auth = student("individual");
        var id = recordFor(auth).getId();
        var actor = users.saveAndFlush(User.builder().username("pokeradmin").email("pokeradmin@test.invalid")
                .passwordHash("unused").role(Role.ADMIN).status(UserStatus.ACTIVE).build());
        var admin = new UsernamePasswordAuthenticationToken(actor,null,actor.getAuthorities());
        var settings = new PokerStore.Settings(true,10,100,100,10,30,Set.of(),false,false,Map.of(id,DENY));
        var body = json.writeValueAsBytes(new Change(store.config(false).revision(), settings));
        mvc.perform(put("/api/admin/poker").with(authentication(auth)).contentType("application/json").content(body))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/admin/poker").with(authentication(admin)).contentType("application/json").content(body))
                .andExpect(status().isOk()).andExpect(jsonPath("$.students[*].username").value(org.hamcrest.Matchers.hasItem("individual")))
                .andExpect(jsonPath("$.config.settings.studentRules['" + id + "']").value("DENY"));
        mvc.perform(get("/api/poker/access").with(authentication(auth)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(false))
                .andExpect(jsonPath("$..studentRules").doesNotExist());
    }

    @Test
    void apiUsesStudentRoleAndNeverSendsDeckOrOpponentsCards() throws Exception {
        var a = student("first"); var b = student("second");
        var actor = users.saveAndFlush(User.builder().username("pokeradmin").email("pokeradmin@test.invalid")
                .passwordHash("unused").role(Role.ADMIN).status(UserStatus.ACTIVE).build());
        var admin = new UsernamePasswordAuthenticationToken(actor,null,actor.getAuthorities());
        mvc.perform(get("/api/admin/poker").with(authentication(a))).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/poker").with(authentication(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.config.settings.enabled").value(true));
        mvc.perform(post("/api/poker").with(authentication(a)).contentType("application/json")
                .content("{\"move\":\"CREATE\",\"capacity\":2,\"practice\":true,\"amount\":300}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.play.me").value(0));
        var r = game.state(b).rooms().getFirst();
        game.command(b,new Command(JOIN,r.id(),r.version(),300,0,false,false));
        game.command(a,move(a,READY));
        mvc.perform(post("/api/poker").with(authentication(b)).contentType("application/json")
                .content(json.writeValueAsBytes(move(b,READY)))).andExpect(status().isOk())
                .andExpect(jsonPath("$.play.room.live").value(true))
                .andExpect(jsonPath("$.play.players[0].cards").isEmpty())
                .andExpect(jsonPath("$.play.players[1].cards.length()").value(2))
                .andExpect(jsonPath("$..deck").doesNotExist());
        mvc.perform(get("/api/poker").with(authentication(a))).andExpect(status().isOk())
                .andExpect(jsonPath("$.play.players[0].cards.length()").value(2))
                .andExpect(jsonPath("$.play.players[1].cards").isEmpty());
        assertThat(game.state(a).play().players().stream().map(Player::slot).toList()).containsExactly(0,1);
        assertThat(game.state(b).play().players().stream().map(Player::slot).toList()).containsExactly(0,1);
        mvc.perform(get("/api/admin/poker/history").with(authentication(a))).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/poker/history").with(authentication(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
        var cardsA = game.state(a).play().players().getFirst().cards();
        var cardsB = game.state(b).play().players().getLast().cards();
        game.command(a, move(a,CALL)); game.command(b, move(b,CHECK)); game.command(b, move(b,FOLD));
        mvc.perform(get("/api/admin/poker/history").with(authentication(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].detail.players.length()").value(2))
                .andExpect(jsonPath("$[0].detail.board.length()").value(3))
                .andExpect(jsonPath("$[0].detail.players[0].cards").value(cardsA))
                .andExpect(jsonPath("$[0].detail.players[1].cards").value(cardsB))
                .andExpect(jsonPath("$[0].detail.players[1].folded").value(true))
                .andExpect(jsonPath("$[0].detail.players[1].rank").isNotEmpty())
                .andExpect(jsonPath("$[0].detail.players[1].actions.length()").value(3));
        mvc.perform(get("/api/poker/history").with(authentication(a)))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].detail.cards").value(cardsA))
                .andExpect(jsonPath("$[0].detail.players").doesNotExist())
                .andExpect(jsonPath("$..cards").value(org.hamcrest.Matchers.hasSize(1)));
    }

    @Test
    void legacyHandsAreGroupedBeforePagingWithoutMergingExchanges() {
        var a = student("archiveA"); var b = student("archiveB");
        var ids = List.of(a,b).stream().map(auth -> students.findByUserId(((User)auth.getPrincipal()).getId())
                .orElseThrow().getId()).toList();
        for (int hand = 1; hand <= 51; hand++) {
            for (var id : ids) store.log(id,"HAND",0,new PokerWallet(),
                    Map.of("title","Table","hand",hand,"log",List.of(),"board",List.of()));
        }
        for (var id : ids) store.log(id,"DEPOSIT",1,new PokerWallet(),Map.of("title","CTF"));
        var first = store.adminHistory(0);
        assertThat(first).hasSize(50);
        assertThat(first.getFirst().event()).isEqualTo("DEPOSIT");
        assertThat(first.get(1).event()).isEqualTo("DEPOSIT");
        assertThat(store.adminHistory(1)).hasSize(3);
        assertThat(json.valueToTree(first.get(2).detail()).get("players").size()).isEqualTo(2);
    }

    @Test
    void confirmationRequired() {
        var a = student("risk");
        assertThatThrownBy(() -> exchange.exchange(a, deposit(false))).hasMessageContaining("зачёт");
        assertThat(game.access(a).balance()).isZero();
    }
    @Test
    void originalRateAndCreditRestoredAfterDisable() {
        var a = student("returner");
        exchange.exchange(a, deposit(true));
        configure(false,50);
        var w = exchange.wallet(a);
        assertThat(w.targets().get(1).accepted()).isFalse();
        assertThat(w.canDeposit()).isFalse();
        exchange.exchange(a, new PokerExchange.Transfer(2,1,false,w.lots().getFirst().id,LAB,1,
                BigDecimal.valueOf(6),BigDecimal.TWO,false));
        var id = students.findByUserId(((User)a.getPrincipal()).getId()).orElseThrow().getId();
        assertThat(labs.findByStudentIdAndLabNumber(id,1).orElseThrow().isAccepted()).isTrue();
        assertThat(game.access(a).balance()).isZero();
    }
    Command move(Authentication a, Move m) {
        Room r = game.state(a).play().room();
        return new Command(m,r.id(),r.version(),0,0,false,false);
    }
    @Test
    void multiplayerPrivacyDrainAndSettlement() throws Exception {
        var a = student("one"); var b = student("two");
        exchange.exchange(a,deposit(true)); exchange.exchange(b,deposit(true));
        game.command(a,new Command(CREATE,null,1,400,6,false,false));
        var room = game.state(b).rooms().getFirst();
        game.command(b,new Command(JOIN,room.id(),room.version(),400,0,false,false));
        game.command(a,move(a,READY)); game.command(b,move(b,READY));
        var play = game.state(a).play();
        assertThat(play.players().get(0).cards()).hasSize(2);
        assertThat(play.players().get(1).cards()).isEmpty();
        assertThat(game.state(b).play().players().get(0).cards()).isEmpty();
        assertThat(json.writeValueAsString(game.admin())).doesNotContain("deck","cards","players");
        configure(false,200);
        assertThat(game.state(a).play().closing()).isTrue();
        var fold = move(a,FOLD);
        game.command(a,fold);
        assertThat(game.access(a)).isEqualTo(new Access(false,false,595));
        assertThat(game.access(b)).isEqualTo(new Access(false,false,605));
        assertThat(game.history(a,0)).hasSize(2);
        assertThat(store.leaders()).hasSize(2);
        assertThatThrownBy(() -> game.command(a,fold)).isInstanceOf(IllegalStateException.class);
    }
    @Test
    void bustedSeatSeesWinnerAndRebuysOnlyFromUnreservedBalance() {
        var a = student("rebuy"); var b = student("winner");
        exchange.exchange(a,deposit(true)); exchange.exchange(b,deposit(true));
        game.command(a,new Command(CREATE,null,1,400,2,false,false));
        var room = game.state(b).rooms().getFirst();
        game.command(b,new Command(JOIN,room.id(),room.version(),400,0,false,false));
        game.command(a,move(a,READY)); game.command(b,move(b,READY));
        var t = store.table(room.id(),true);
        t.seats.getFirst().cards = List.of(1, 15);
        t.seats.getLast().cards = List.of(0, 13);
        t.deck = new ArrayList<>(List.of(18, 10, 30, 6, 11, 21, 38, 27));
        store.store(t,game.now());
        game.command(a,move(a,ALL_IN)); game.command(b,move(b,CALL));
        var play = game.state(a).play();
        assertThat(play.players().getFirst().stack()).isZero();
        assertThat(play.players().getLast().cards()).containsExactly(0, 13);
        assertThat(play.awards().getFirst().amount()).isEqualTo(800);
        assertThat(play.awards().getFirst().combination().cards()).containsExactly(0,13);
        assertThat(play.rebuyMax()).isEqualTo(200);
        game.command(b,move(b,LEAVE));
        play = game.state(a).play();
        assertThat(play.awards().getFirst().cards()).containsExactly(0,13);
        var rebuy = new Command(REBUY,room.id(),play.room().version(),150,0,false,false);
        game.command(a,rebuy);
        assertThat(game.state(a).play().players().getFirst().stack()).isEqualTo(150);
        assertThat(game.access(a).balance()).isEqualTo(200);
        assertThat(game.history(a,0)).hasSize(2);
        assertThatThrownBy(() -> game.command(a,rebuy)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void lowStackCannotReserveMoreThanFreeChips() {
        var a = student("low");
        exchange.exchange(a,deposit(true));
        game.command(a,new Command(CREATE,null,1,600,2,false,false));
        var r = game.state(a).play().room();
        var t = store.table(r.id(), true);
        t.seats.getFirst().stack = 4;
        store.store(t,game.now());
        var play = game.state(a).play();
        assertThat(play.rebuyMax()).isEqualTo(596);
        var tooMuch = new Command(REBUY,r.id(),play.room().version(),597,0,false,false);
        assertThatThrownBy(() -> game.command(a,tooMuch)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void passwordIsNeverExposedAndWrongPasswordDoesNotReserveASeat() throws Exception {
        var a = student("host"); var b = student("guest");
        game.command(a,new Command(CREATE,null,0,300,3,true,false,null,null,"тест-1234"));
        var r = game.state(b).rooms().getFirst();
        assertThat(r.locked()).isTrue();
        var hash = store.table(r.id(),false).passwordHash;
        assertThat(hash).isNotBlank().isNotEqualTo("тест-1234");
        assertThat(json.writeValueAsString(List.of(game.admin(),game.state(a),game.state(b))))
                .doesNotContain("тест-1234",hash,"passwordHash");
        assertThatThrownBy(() -> game.command(b,new Command(JOIN,r.id(),r.version(),300,0,false,false,null,null,"wrong")))
                .hasMessageContaining("пароль");
        assertThat(game.access(b).seated()).isFalse();
        assertThat(store.table(r.id(),false).seats).hasSize(1);
    }

    @Test
    void joinMidHandFillsAnEarlierSeatWithoutChangingPlayOrChargingTheNewcomer() {
        var a = student("chair"); var b = student("first"); var c = student("second"); var d = student("incoming");
        game.command(a,new Command(CREATE,null,0,300,3,true,false,null,null,"guestcode"));
        var r = game.state(b).rooms().getFirst();
        var join = new Command(JOIN,r.id(),r.version(),300,0,false,false,null,null,"guestcode");
        game.command(b,join); game.command(c,join); game.command(a,move(a,LEAVE));
        game.command(b,move(b,READY)); game.command(c,move(c,READY));
        var before = game.state(b).play();
        var fold = move(b,FOLD);
        game.command(d,join);
        var after = game.state(d).play();
        assertThat(after.turn()).isEqualTo(before.turn()+1);
        assertThat(after.dealer()).isEqualTo(before.dealer()+1);
        assertThat(after.deadline()).isEqualTo(before.deadline());
        assertThat(after.room().version()).isEqualTo(before.room().version());
        assertThat(after.pot()).isEqualTo(before.pot());
        assertThat(after.players().getFirst().dealt()).isFalse();
        assertThat(after.players()).allMatch(p -> p.cards().isEmpty());
        game.command(b,fold);
        assertThat(game.history(d,0)).isEmpty();
        assertThat(game.state(d).play().players().getFirst().stack()).isEqualTo(300);
        for (var p : List.of(b,c,d)) game.command(p,move(p,READY));
        assertThat(game.state(d).play().players().getFirst().cards()).hasSize(2);
    }

    @Test
    void journalsSeparateOperationsAndKeepTheWholeTableWhenFilteringOnePlayer() {
        var a = student("alpha"); var b = student("beta");
        var group = groups.saveAndFlush(AcademicGroup.builder().name("104").build());
        var first = students.findByUserId(((User)a.getPrincipal()).getId()).orElseThrow();
        first.setAcademicGroup(group);
        students.saveAndFlush(first);
        var second = students.findByUserId(((User)b.getPrincipal()).getId()).orElseThrow();
        for (var id : List.of(first.getId(),second.getId())) {
            store.log(id,"HAND",0,new PokerWallet(),Map.of("title","Table","hand",1));
            store.log(id,"DEPOSIT",10,new PokerWallet(),Map.of("title","CTF"));
        }
        store.log(first.getId(),"RETURN",-10,new PokerWallet(),Map.of("title","CTF"));
        var hands = store.adminHistory(0,PokerStore.Journal.HANDS,group.getId(),first.getId(),null,false);
        assertThat(hands).hasSize(1);
        assertThat(json.valueToTree(hands.getFirst().detail()).get("players").size()).isEqualTo(2);
        assertThat(store.adminHistory(0,PokerStore.Journal.HANDS,group.getId(),second.getId(),null,false)).isEmpty();
        assertThat(store.adminHistory(0,PokerStore.Journal.EXCHANGES,group.getId(),null,null,true))
                .extracting(PokerStore.Item::event).containsExactly("DEPOSIT","RETURN");
        assertThat(store.adminHistory(0,PokerStore.Journal.EXCHANGES,null,null,PokerStore.Kind.RETURN,false)).hasSize(1);
        assertThat(game.admin().historyStudents()).hasSize(2);
    }

    @Test
    void shortSeatSkipsBlindsAndHistoryAndCanRebuyForNextHand() {
        var a = student("busted"); var b = student("first"); var c = student("second");
        for (var p : List.of(a,b,c)) exchange.exchange(p,deposit(true));
        game.command(a,new Command(CREATE,null,1,300,3,false,false));
        for (var p : List.of(b,c)) {
            var r = game.state(p).rooms().getFirst();
            game.command(p,new Command(JOIN,r.id(),r.version(),400,0,false,false));
        }
        for (var p : List.of(a,b,c)) game.command(p,move(p,READY));
        var id = game.state(a).play().room().id();
        var t = store.table(id,true);
        t.seats.get(0).cards = List.of(1,15);
        t.seats.get(1).cards = List.of(0,13);
        t.seats.get(2).cards = List.of(4,26);
        t.deck = new ArrayList<>(List.of(18,10,30,6,11,21,38,27));
        store.store(t,game.now());
        game.command(a,move(a,ALL_IN));
        game.command(b,move(b,CALL));
        game.command(c,move(c,FOLD));
        var first = game.state(a).play();
        assertThat(first.players().getFirst().stack()).isZero();
        var ready = new Command(READY,id,first.room().version(),0,0,false,false,first.hand(),true,null);
        game.command(b,ready);
        game.command(c,ready);
        var skipped = game.state(a).play();
        assertThat(skipped.room().live()).isTrue();
        assertThat(skipped.dealer()).isEqualTo(1);
        assertThat(skipped.turn()).isEqualTo(1);
        assertThat(skipped.players()).extracting(Player::paid).containsExactly(0L,5L,10L);
        assertThat(skipped.players().getFirst().dealt()).isFalse();
        assertThat(skipped.players().getFirst().cards()).isEmpty();
        assertThat(skipped.rebuyMax()).isEqualTo(300);
        game.command(a,new Command(REBUY,id,skipped.room().version(),200,0,false,false));
        assertThat(game.state(a).play().players().getFirst().dealt()).isFalse();
        game.command(b,move(b,FOLD));
        assertThat(game.state(a).play().room().live()).isFalse();
        assertThat(game.state(a).play().players().getFirst().stack()).isEqualTo(200);
        assertThat(game.access(a).balance()).isEqualTo(300);
        assertThat(game.history(a,0)).hasSize(2);
        assertThat(game.history(b,0)).hasSize(3);
        for (var p : List.of(b,c,a)) game.command(p,move(p,READY));
        assertThat(game.state(a).play().players().getFirst().cards()).hasSize(2);
    }

    @Test
    void leavingStartsRemainingReadyPlayersAndSkippingSeatCanExitMidHand() {
        var a = student("waiting"); var b = student("left"); var c = student("right");
        game.command(a,new Command(CREATE,null,0,300,3,true,false));
        for (var p : List.of(b,c)) {
            var r = game.state(p).rooms().getFirst();
            game.command(p,new Command(JOIN,r.id(),r.version(),300,0,false,false));
            game.command(p,move(p,READY));
        }
        game.command(a,move(a,LEAVE));
        assertThat(game.state(b).play().room().live()).isTrue();
        game.command(b,move(b,FOLD));
        var room = game.state(a).rooms().getFirst();
        game.command(a,new Command(JOIN,room.id(),room.version(),300,0,false,false));
        var t = store.table(room.id(),true);
        t.seats.getFirst().stack = 3;
        store.store(t,game.now());
        for (var p : List.of(b,c)) game.command(p,move(p,READY));
        var before = game.state(c).play();
        game.command(a,move(a,LEAVE));
        var after = game.state(c).play();
        assertThat(game.state(a).play()).isNull();
        assertThat(after.turn()).isEqualTo(before.turn()-1);
        assertThat(after.dealer()).isEqualTo(before.dealer()-1);
        assertThat(after.deadline()).isEqualTo(before.deadline());
        assertThat(after.room().version()).isEqualTo(before.room().version());
        assertThat(after.pot()).isEqualTo(before.pot());
        game.command(c,move(c,FOLD));
        assertThat(game.state(b).play().room().live()).isFalse();
    }

    @Test
    void reEnablingPokerBeforeHandEndsKeepsLiveTableOpen() {
        var a = student("keepA"); var b = student("keepB");
        game.command(a,new Command(CREATE,null,0,300,2,true,false));
        var r = game.state(b).rooms().getFirst();
        game.command(b,new Command(JOIN,r.id(),r.version(),300,0,false,false));
        game.command(a,move(a,READY)); game.command(b,move(b,READY));
        var fold = move(a,FOLD);
        configure(false,100);
        assertThat(game.state(a).play().closing()).isTrue();
        configure(true,100);
        assertThat(game.state(a).play().closing()).isFalse();
        game.command(a,fold);
        assertThat(game.access(a).seated()).isTrue();
        assertThat(game.access(b).seated()).isTrue();
    }

    @Test
    void practiceAndExpiryNeverAffectBalance() {
        var a = student("alice"); var b = student("bob");
        game.command(a,new Command(CREATE,null,0,300,2,true,false));
        var room = game.state(b).rooms().getFirst();
        game.command(b,new Command(JOIN,room.id(),room.version(),300,0,false,false));
        game.command(a,move(a,READY)); game.command(b,move(b,READY));
        var t = store.table(room.id(),true);
        t.deadline = 0;
        store.store(t,0);
        game.expire(room.id());
        var after = game.state(a).play();
        assertThat(after.room().live()).isFalse();
        assertThat(after.players().getFirst().folded()).isTrue();
        assertThat(after.players().getFirst().leaving()).isFalse();
        game.command(a,move(a,READY)); game.command(b,move(b,READY));
        assertThat(game.state(a).play().room().live()).isTrue();
        assertThat(game.access(b).balance()).isZero();
        assertThat(store.leaders()).isEmpty();
    }
}
