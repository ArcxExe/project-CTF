package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.academic.repository.StudentRepository;
import com.arcx.ctfplatform.lottery.dto.DropDto.*;
import com.arcx.ctfplatform.lottery.entity.LotteryStakeSource;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.users.entity.*;
import com.arcx.ctfplatform.users.repository.UserRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

import static com.arcx.ctfplatform.lottery.dto.DropDto.Prize.*;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@EnabledIfEnvironmentVariable(named="BLACKJACK_TEST_PORT",matches="[0-9]+")
@SpringBootTest(properties={
        "spring.datasource.url=${DROP_TEST_URL:jdbc:postgresql://127.0.0.1:${BLACKJACK_TEST_PORT}/ctf_blackjack_test}",
        "spring.datasource.username=${DROP_TEST_USER:ctf_user}",
        "spring.datasource.password=${DROP_TEST_PASSWORD:blackjack-local-test-only}",
        "app.security.jwt.secret=YmxhY2tqYWNrLXRlc3Qtb25seS1ub3QtYS1yZWFsLXNlY3JldA=="
})
@Transactional
@AutoConfigureMockMvc
class DropPostgresTest {
    @Autowired DropService drop;
    @Autowired LotteryService lottery;
    @Autowired StudentRepository students;
    @Autowired UserRepository users;
    @Autowired MockMvc mvc;
    @Autowired EntityManager em;
    Student student;
    User admin;
    Authentication auth;
    UUID id = UUID.randomUUID();
    String player = "drop" + id.toString().substring(0,8);

    User user(String name,Role role) {
        return users.saveAndFlush(User.builder().username(name).email(name+"@test.invalid").passwordHash("test")
                .role(role).status(UserStatus.ACTIVE).build());
    }
    @BeforeEach void init() {
        admin = user("admin"+player,Role.ADMIN);
        var u = user(player,Role.STUDENT);
        auth = new UsernamePasswordAuthenticationToken(u,null,u.getAuthorities());
        student = students.saveAndFlush(Student.builder().studentCode(player).userId(u.getId()).kt1(8).kt2(3).build());
        lottery.applyLabMutation(student,1,6,false);
        lottery.applyLabMutation(student,3,4,false);
    }
    Open setup(Prize prize,LotteryStakeSource source,boolean replace) {
        var box = new Box(id,"Ice",Theme.ICE,true,source,BigDecimal.ONE,replace,Map.of(prize,10000),List.of(),null);
        var c = drop.configure(admin,new Config(drop.config().revision(),true,List.of(box)));
        var rows = drop.state(auth).history();
        return new Open(id,c.revision(),source == CTF ? null : 1,rows.isEmpty() ? null : rows.getFirst().id(),1,null);
    }
    private Box illustrated(byte[] png) {
        return new Box(id,"Сундук",Theme.MINT,true,KT,BigDecimal.ONE,false,Map.of(EXAM_5,10000),List.of(),
                new Appearance(Model.CHEST,Trim.BRASS,Emblem.GEM,Placement.BADGE,150,15,-10,null,png,"#a548f1"));
    }

    @Test void artworkIsSeparateVersionedAndVisibleOnlyWithItsCase() throws Exception {
        var out = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(8,4,java.awt.image.BufferedImage.TYPE_INT_ARGB),"png",out);
        var box = illustrated(out.toByteArray());
        var teacher = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        var request = new Config(drop.config().revision(),true,List.of(box));
        mvc.perform(put("/api/admin/lottery/drop").with(authentication(teacher)).contentType("application/json")
                        .content(tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsBytes(request)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.cases[0].appearance.upload").doesNotExist())
                .andExpect(jsonPath("$.cases[0].appearance.imageId").isString());
        var cfg = drop.config();
        var look = drop.state(auth).config().cases().getFirst().appearance();
        assertThat(look.imageId()).isNotNull();
        assertThat(look).isEqualTo(box.appearance().stored(look.imageId()));
        String path = "/api/lottery/drop/artwork/"+look.imageId();
        mvc.perform(get(path).with(authentication(auth))).andExpect(status().isOk())
                .andExpect(header().string(org.springframework.http.HttpHeaders.CACHE_CONTROL, "private, max-age=31536000, immutable"))
                .andExpect(jsonPath("$.data").isString());
        var off = drop.configure(admin,new Config(cfg.revision(),false,cfg.cases()));
        mvc.perform(get(path).with(authentication(auth))).andExpect(status().isNotFound())
                .andExpect(header().string(org.springframework.http.HttpHeaders.CACHE_CONTROL, "no-cache, no-store, max-age=0, must-revalidate"));
        mvc.perform(get(path).with(authentication(teacher))).andExpect(status().isOk())
                .andExpect(header().string(org.springframework.http.HttpHeaders.CACHE_CONTROL, "private, max-age=31536000, immutable"));
        var replaced = drop.configure(admin,new Config(off.revision(),true,List.of(box)));
        assertThat(drop.artwork(teacher,look.imageId())).isEmpty();
        var replacement = replaced.cases().getFirst().appearance().imageId();
        assertThat(drop.artwork(auth,replacement)).isPresent();
        drop.configure(admin,new Config(replaced.revision(),true,List.of(box.withAppearance(null))));
        assertThat(drop.artwork(teacher,replacement)).isEmpty();
        assertThat(drop.state(auth).config().cases().getFirst().appearance()).isNull();
    }

    @Test void rejectsInvalidArtwork() {
        var cfg = new Config(drop.config().revision(),true,List.of(illustrated(new byte[]{1,2,3})));
        assertThatThrownBy(() -> drop.configure(admin,cfg)).isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("картинку");
    }

    @Test void caseRulesUseCurrentGroupAndPersonalOverridesAndKeepPaidChoices() throws Exception {
        UUID group = UUID.randomUUID();
        em.createNativeQuery("insert into academic_groups(id,name) values (:id,:name)")
                .setParameter("id",group).setParameter("name",player).executeUpdate();
        setup(LAB_MAX,KT,false);
        var c = drop.config();
        var rule = new Policy(Mode.INCLUDE,Set.of(group),Map.of());
        var limited = drop.configure(admin,new Config(c.revision(),true,c.cases(),rule));
        assertThat(drop.access(auth).enabled()).isFalse();
        mvc.perform(get("/api/admin/lottery/drop/roster").with(authentication(auth))).andExpect(status().isForbidden());
        assertThat(drop.state(auth).config().policy()).isNull();
        assertThat(drop.state(auth).config().cases()).isEmpty();
        var open = new Open(id,limited.revision(),1,null,1,null);
        assertThatThrownBy(()->drop.open(auth,open)).hasMessageContaining("отключены");
        student.setAcademicGroup(em.getReference(com.arcx.ctfplatform.academic.entity.AcademicGroup.class,group));
        em.flush();
        assertThat(drop.access(auth).enabled()).isTrue();
        var denied = drop.configure(admin,new Config(limited.revision(),true,c.cases(),
                new Policy(Mode.INCLUDE,Set.of(group),Map.of(student.getId(),Rule.DENY))));
        assertThat(drop.access(auth).enabled()).isFalse();
        assertThat(drop.feed(auth).wins()).isEmpty();
        var allowed = drop.configure(admin,new Config(denied.revision(),true,c.cases(),
                new Policy(Mode.EXCLUDE,Set.of(group),Map.of(student.getId(),Rule.ALLOW))));
        var paid = drop.open(auth,new Open(id,allowed.revision(),1,null,1,null));
        assertThat(paid.balances().kts().getFirst().current()).isEqualTo(7);
        var closed = drop.configure(admin,new Config(allowed.revision(),true,c.cases(),new Policy(Mode.EXCLUDE,Set.of(group),Map.of())));
        assertThat(drop.access(auth).enabled()).isFalse();
        assertThat(drop.access(auth).pending()).isTrue();
        drop.choose(auth,new Choice(paid.history().getFirst().id(),1,null));
        assertThat(drop.access(auth).pending()).isFalse();
        drop.configure(admin,new Config(closed.revision(),true,c.cases()));
        assertThat(drop.access(auth).enabled()).isFalse();
        assertThat(new Policy(Mode.PERSONAL,Set.of(),Map.of()).allows(student.getId(),group)).isFalse();
        assertThat(new Policy(Mode.PERSONAL,Set.of(),Map.of(student.getId(),Rule.ALLOW)).allows(student.getId(),null)).isTrue();
    }

    @Test void snapshotIconsAndManualWeightsSurviveEditsAndCaseRemoval() throws Exception {
        var out = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(12,6,java.awt.image.BufferedImage.TYPE_INT_ARGB),"png",out);
        var png = new Icon(Symbol.IMAGE,Shape.ROUND,"#eeeaaa","#123456",100,null,null,out.toByteArray(),null);
        var star = new Icon(Symbol.STAR,Shape.DIAMOND,"#ffaa22","#222222",65,null,null,null,null);
        var mixed = new Box(id,"Mixed",Theme.MINT,true,KT,BigDecimal.ONE,false,Map.of(EXAM_5,3000),
                List.of(new Points(ADD_LAB,BigDecimal.ONE,7000,png,true)),null,Map.of(EXAM_5,star),Set.of(EXAM_5));
        var cfg = drop.configure(admin,new Config(drop.config().revision(),true,List.of(mixed)));
        var saved = cfg.cases().getFirst();
        assertThat(saved.fixedOdds()).containsExactly(EXAM_5);
        assertThat(saved.points().getFirst().fixed()).isTrue();
        assertThat(DropService.draw(saved,2999).icon()).isEqualTo(star);
        var stored = DropService.draw(saved,3000).icon();
        assertThat(stored.upload()).isNull();
        assertThat(drop.artwork(auth,stored.imageId())).isPresent();
        var one = new Box(id,"Only",Theme.ICE,true,KT,BigDecimal.ONE,false,Map.of(EXAM_4,10000),
                List.of(),null,Map.of(EXAM_4,stored),Set.of());
        var revision = drop.configure(admin,new Config(cfg.revision(),true,List.of(one))).revision();
        var win = drop.open(auth,new Open(id,revision,1,null,1,null)).history().getFirst();
        assertThat(win.icon()).isEqualTo(stored);
        drop.configure(admin,new Config(revision,true,List.of()));
        assertThat(drop.feed(auth).wins().getFirst().icon()).isEqualTo(stored);
        drop.clearFeed(admin);
        assertThat(drop.state(auth).history().getFirst().icon()).isEqualTo(stored);
        assertThat(drop.artwork(auth,stored.imageId())).isPresent();
    }

    @Test void privateSourceCanBeReframedWithoutChangingPastThumbnails() throws Exception {
        var image = new java.awt.image.BufferedImage(512,256,java.awt.image.BufferedImage.TYPE_INT_ARGB);
        for (int y=0;y<256;y++) for (int x=0;x<512;x++) {
            image.setRGB(x,y,x<256?0xffff0000:y<128?0xff0000ff:0x8000ff00);
        }
        var bytes = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(image,"png",bytes);
        var crop = new Crop(200,100,100);
        var icon = new Icon(Symbol.IMAGE,Shape.ROUND,"#ffffff","#222222",100,null,null,bytes.toByteArray(),crop);
        var box = new Box(id,"Detail",Theme.MINT,true,KT,BigDecimal.ONE,false,Map.of(EXAM_4,10000),
                List.of(),null,Map.of(EXAM_4,icon),Set.of());
        var cfg = drop.configure(admin,new Config(drop.config().revision(),true,List.of(box)));
        var saved = cfg.cases().getFirst().icons().get(EXAM_4);
        assertThat(saved.crop()).isNull();
        assertThat(saved.upload()).isNull();
        var old = saved.imageId();
        var path = "/api/admin/lottery/drop/icons/"+old+"/source";
        mvc.perform(get(path).with(authentication(auth))).andExpect(status().isForbidden());
        var teacher = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        mvc.perform(get(path).with(authentication(teacher))).andExpect(status().isOk())
                .andExpect(jsonPath("$.crop.zoom").value(200));
        var source = drop.iconSource(old).orElseThrow();
        assertThat(source.crop()).isEqualTo(crop);
        assertThat(readImage(source.data()).getWidth()).isEqualTo(512);
        var thumbnail = readImage(drop.artwork(auth,old).orElseThrow().data());
        assertThat(thumbnail.getWidth()).isEqualTo(96);
        assertThat(thumbnail.getHeight()).isEqualTo(96);
        assertThat(thumbnail.getRGB(48,48)).isEqualTo(0x8000ff00);
        drop.open(auth,new Open(id,cfg.revision(),1,null,1,null));
        var left = new Icon(Symbol.IMAGE,Shape.SQUARE,"#ffffff","#222222",100,null,null,source.data(),new Crop(100,0,50));
        var replaced = new Box(id,"Detail",Theme.MINT,true,KT,BigDecimal.ONE,false,Map.of(EXAM_4,10000),
                List.of(),null,Map.of(EXAM_4,left),Set.of());
        var updated = drop.configure(admin,new Config(cfg.revision(),true,List.of(replaced)));
        var next = updated.cases().getFirst().icons().get(EXAM_4).imageId();
        assertThat(next).isNotEqualTo(old);
        assertThat(readImage(drop.artwork(auth,next).orElseThrow().data()).getRGB(48,48)).isEqualTo(0xffff0000);
        assertThat(drop.iconSource(old)).isEmpty();
        assertThat(readImage(drop.artwork(auth,old).orElseThrow().data()).getRGB(48,48)).isEqualTo(0x8000ff00);
        assertThat(drop.feed(auth).wins().getFirst().icon().imageId()).isEqualTo(old);
    }

    private java.awt.image.BufferedImage readImage(byte[] png) throws java.io.IOException {
        return javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(png));
    }

    @Test void accessAndRevisionGuards() throws Exception {
        drop.configure(admin,new Config(drop.config().revision(),false,List.of()));
        assertThat(drop.access(auth).enabled()).isFalse();
        mvc.perform(get("/api/admin/lottery/drop").with(authentication(auth))).andExpect(status().isForbidden());
        var old = setup(EXAM_5,KT,false);
        var cmd = setup(EXAM_5,KT,false);
        assertThatThrownBy(() -> drop.open(auth,old)).hasMessageContaining("изменились");
        assertThatThrownBy(() -> drop.open(auth,new Open(id,cmd.revision(),9,null,1,null))).isInstanceOf(IllegalArgumentException.class);
        assertThat(drop.open(auth,cmd).balances().kts().getFirst().current()).isEqualTo(7);
        assertThatThrownBy(() -> drop.open(auth,cmd)).hasMessageContaining("изменился");
        drop.configure(admin,new Config(cmd.revision(),false,List.of()));
        assertThatThrownBy(() -> drop.open(auth,cmd)).hasMessageContaining("отключены");
        assertThat(drop.state(auth).config().cases()).isEmpty();
        assertThat(drop.feed(auth).wins()).isEmpty();
    }
    @Test void chooseLabAfterReloadOnlyOnceEvenIfCaseRemoved() {
        var result = drop.open(auth,setup(LAB_ONE,KT,false)).history().getFirst();
        em.flush(); em.clear();
        assertThat(drop.state(auth).history().getFirst().pending()).isTrue();
        assertThatThrownBy(() -> drop.open(auth,setup(KT_ONE,KT,false))).hasMessageContaining("выберите");
        assertThatThrownBy(() -> drop.choose(auth,new Choice(result.id(),2,null))).hasMessageContaining("баллами");
        drop.configure(admin,new Config(drop.config().revision(),false,List.of()));
        assertThat(drop.access(auth).pending()).isTrue();
        var pick = new Choice(result.id(),3,null);
        drop.choose(auth,pick);
        assertThatThrownBy(() -> drop.choose(auth,pick)).hasMessageContaining("уже");
        assertThat(drop.access(auth).pending()).isFalse();
        setup(KT_ONE,KT,false);
        var b = drop.state(auth).balances();
        assertThat(b.labs().getFirst().current()).isEqualTo(6);
        assertThat(b.labs().get(2).current()).isZero();
    }
    @Test void chooseKtAndResetAll() {
        var state = drop.open(auth,setup(KT_ONE,LAB,false));
        assertThat(state.balances().labs().getFirst().current()).isEqualTo(5);
        var after = drop.choose(auth,new Choice(state.history().getFirst().id(),2,null));
        assertThat(after.balances().kts().get(1).current()).isZero();
        var all = drop.open(auth,setup(BOTH_ALL,KT,false));
        assertThat(all.balances().kts()).allMatch(k -> k.current()==0);
        assertThat(all.balances().labs()).allMatch(l -> l.current()==0 && !l.accepted());
        assertThat(all.history().getFirst().lost()).isEqualByComparingTo("16");
        assertThat(drop.feed(auth).wins()).anyMatch(w -> w.player().equals(player));
        assertThatThrownBy(() -> drop.open(auth,setup(EXAM_4,KT,false))).hasMessageContaining("Недостаточно");
    }
    @Test void maximumLabGrantsAcceptanceEvenWhenScoreAlreadyFull() {
        lottery.applyLabMutation(student,1,0,true);
        lottery.applyLabMutation(student,1,10,false);
        var r = drop.open(auth,setup(LAB_MAX,KT,false)).history().getFirst();
        assertThat(r.pending()).isTrue();
        assertThat(drop.feed(auth).wins()).anyMatch(w -> w.player().equals(player));
        em.flush(); em.clear();
        var after = drop.choose(auth,new Choice(r.id(),1,null));
        assertThat(after.balances().labs().getFirst().accepted()).isTrue();
        assertThat(after.history().getFirst().gained()).isZero();
        var next = drop.open(auth,setup(LAB_MAX,KT,false)).history().getFirst();
        assertThatThrownBy(() -> drop.choose(auth,new Choice(next.id(),1,null))).hasMessageContaining("максимум");
        var awarded = drop.choose(auth,new Choice(next.id(),3,null));
        var lab = awarded.balances().labs().get(2);
        assertThat(lab.accepted()).isTrue();
        assertThat(lab.current()).isEqualTo(lab.max());
        assertThat(awarded.history().getFirst().gained()).isEqualByComparingTo(BigDecimal.valueOf(lab.max()-4));
        assertThat(drop.feed(auth).wins().getFirst().prize()).isEqualTo(LAB_MAX);
    }
    @Test void maximumKtCreditsOnlySelectedSlotOnce() {
        lottery.applyKtMutation(student,2,0.5);
        var state = drop.open(auth,setup(KT_MAX,LAB,false));
        var pick = new Choice(state.history().getFirst().id(),2,null);
        var after = drop.choose(auth,pick);
        em.flush(); em.clear();
        var slots = drop.state(auth).balances().kts();
        assertThat(slots.getFirst().current()).isEqualTo(8);
        double maximum = Math.min(100,state.balances().kts().get(1).max());
        assertThat(slots.get(1).current()).isEqualTo(maximum);
        assertThat(after.history().getFirst().gained()).isEqualByComparingTo(BigDecimal.valueOf(maximum-0.5));
        assertThatThrownBy(() -> drop.choose(auth,pick)).hasMessageContaining("уже");
    }
    @Test void examPolicyAndPublicFeed() throws Exception {
        em.persist(ScoreAdjustment.builder().studentId(student.getId()).points(20).reason("test").build());
        assertThat(drop.open(auth,setup(EXAM_5,CTF,false)).balances().ctf()).isEqualTo(19);
        em.flush(); em.clear();
        assertThat(drop.open(auth,setup(EXAM_3,KT,false)).balances().examScore()).isEqualTo(5);
        assertThat(drop.open(auth,setup(EXAM_4,KT,true)).balances().examScore()).isEqualTo(4);
        assertThat(drop.feed(auth).wins()).filteredOn(w -> w.player().equals(player)).hasSize(3);
        mvc.perform(get("/api/lottery/drop/feed").with(authentication(auth))).andExpect(status().isOk())
                .andExpect(jsonPath("$.wins[0].player").value(player)).andExpect(jsonPath("$.wins[0].oldGrade").doesNotExist());
        drop.clear(List.of(student.getId()));
        assertThat(drop.state(auth).history()).isEmpty();
    }
    @Test void weightsAndConfigConflicts() {
        var b = new Box(id,"Ice",Theme.ICE,true,KT,BigDecimal.ONE,false,Map.of(EXAM_4,100,EXAM_5,9900),List.of(),null);
        assertThat(DropService.draw(b,99).prize()).isEqualTo(EXAM_4);
        assertThat(DropService.draw(b,100).prize()).isEqualTo(EXAM_5);
        assertThat(DropService.draw(b,9999).prize()).isEqualTo(EXAM_5);
        var bad = new Box(id,"Bad",Theme.ICE,true,KT,BigDecimal.ONE,false,Map.of(EXAM_5,9900),List.of(),null);
        int rev = drop.config().revision();
        assertThatThrownBy(() -> drop.configure(admin,new Config(rev,true,List.of(bad)))).hasMessageContaining("100%");
        assertThatThrownBy(() -> drop.configure(admin,new Config(rev,true,List.of(b,b)))).hasMessageContaining("уникальное");
        drop.configure(admin,new Config(rev,true,List.of(b)));
        assertThatThrownBy(() -> drop.configure(admin,new Config(rev,false,List.of()))).hasMessageContaining("изменились");
    }

    @Test void createAndOpenViaApi() throws Exception {
        int rev = drop.config().revision();
        var teacher = new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities());
        var settings = """
                {"revision":%d,"enabled":true,"cases":[{"id":"%s","title":"Fire","price":1.5,
                "source":"LAB","theme":"EMBER","active":true,"replaceGrade":false,"odds":{"LAB_MAX":10000}}]}
                """.formatted(rev,id);
        mvc.perform(put("/api/admin/lottery/drop").with(authentication(teacher))
                        .contentType("application/json").content(settings))
                .andExpect(status().isOk()).andExpect(jsonPath("$.revision").value(rev+1));
        mvc.perform(post("/api/lottery/drop/open").with(authentication(auth)).contentType("application/json")
                        .content("""
                                {"revision":%d,"id":"%s","previous":null,"slot":1}
                                """.formatted(rev+1,id)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.history[0].pending").value(true))
                .andExpect(jsonPath("$.balances.labs[0].current").value(4.5));
        var opening = drop.state(auth).history().getFirst();
        mvc.perform(post("/api/lottery/drop/choose").with(authentication(auth)).contentType("application/json")
                        .content("{\"id\":"+opening.id()+",\"slot\":1}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.history[0].gained").value(5.5))
                .andExpect(jsonPath("$.balances.labs[0].accepted").value(true));
    }

    Open pointCase(Prize prize,String amount,int count) {
        var points = new Points(prize,new BigDecimal(amount),10000);
        var box = new Box(id,"Daily",Theme.ICE,true,KT,BigDecimal.ONE,false,Map.of(),List.of(points),null);
        var c = drop.configure(admin,new Config(drop.config().revision(),true,List.of(box)));
        var rows = drop.state(auth).history();
        return new Open(id,c.revision(),1,rows.isEmpty() ? null : rows.getFirst().id(),count,null);
    }

    @Test void sixCasesOneChargeAndSixIndependentChoices() {
        var cmd = pointCase(ADD_LAB,"1.25",6);
        var state = drop.open(auth,cmd);
        assertThat(state.history()).hasSize(6).allMatch(Result::pending);
        assertThat(state.history()).extracting(Result::batchId).doesNotContainNull().containsOnly(state.history().getFirst().batchId());
        assertThat(state.balances().kts().getFirst().current()).isEqualTo(2);
        assertThat(drop.feed(auth).wins()).filteredOn(w -> w.player().equals(player)).hasSize(6);
        assertThatThrownBy(()->drop.open(auth,cmd)).hasMessageContaining("выберите");
        assertThatThrownBy(()->drop.choose(auth,new Choice(state.history().getFirst().id(),2,null))).hasMessageContaining("текущего");
        drop.configure(admin,new Config(cmd.revision(),true,List.of()));
        em.flush(); em.clear();
        for (var row : state.history().reversed()) drop.choose(auth,new Choice(row.id(),2,null));
        var after = drop.state(auth);
        assertThat(after.balances().labs().get(1).current()).isEqualTo(7.5);
        assertThat(after.history()).noneMatch(Result::pending);
        assertThat(after.history()).allMatch(r -> r.gained().compareTo(new BigDecimal("1.25"))==0);
    }

    @Test void carryAcrossWorksAndRejectDuplicate() {
        var id = drop.open(auth,pointCase(ADD_LAB,"6",1)).history().getFirst().id();
        var first = new Choice(id,1,null);
        var partial = drop.choose(auth,first).history().getFirst();
        assertThat(partial.pending()).isTrue();
        assertThat(partial.gained()).isEqualByComparingTo("4");
        assertThatThrownBy(()->drop.choose(auth,first)).hasMessageContaining("уже");
        var after = drop.choose(auth,new Choice(id,3,partial.gained()));
        assertThat(after.history().getFirst().allocations()).hasSize(2);
        assertThat(after.balances().labs().get(2).current()).isEqualTo(6);
        var loss = drop.open(auth,pointCase(SUB_LAB,"50",1)).history().getFirst();
        drop.choose(auth,new Choice(loss.id(),1,null));
        var end = drop.choose(auth,new Choice(loss.id(),3,BigDecimal.TEN)).history().getFirst();
        assertThat(end.pending()).isFalse();
        assertThat(end.lost()).isEqualByComparingTo("16");
    }

    @Test void ctfAndKtNeverBelowZero() {
        var cmd = pointCase(ADD_CTF,"5",3);
        assertThat(drop.open(auth,cmd).balances().ctf()).isEqualTo(15);
        assertThatThrownBy(()->drop.open(auth,cmd)).hasMessageContaining("изменился");
        var state = drop.open(auth,pointCase(SUB_CTF,"10",2));
        assertThat(state.balances().ctf()).isZero();
        assertThat(state.history().getFirst().lost()).isEqualByComparingTo("5");
        var kt = drop.open(auth,pointCase(SUB_KT,"2.5",1)).history().getFirst();
        assertThat(drop.choose(auth,new Choice(kt.id(),2,null)).balances().kts().get(1).current()).isEqualTo(0.5);
        var credit = drop.open(auth,pointCase(ADD_KT,"0.25",1)).history().getFirst();
        assertThat(drop.choose(auth,new Choice(credit.id(),2,null)).balances().kts().get(1).current()).isEqualTo(0.75);
    }

    @Test void multiplePointAmountsHaveIndependentWeights() {
        var box = new Box(id,"Mixed",Theme.ICE,true,KT,BigDecimal.ONE,false,Map.of(EXAM_3,1000),
                List.of(new Points(ADD_LAB,BigDecimal.ONE,3000),new Points(ADD_LAB,BigDecimal.TEN,6000)),null);
        drop.configure(admin,new Config(drop.config().revision(),true,List.of(box)));
        var saved = drop.config().cases().getFirst();
        assertThat(DropService.draw(saved,999).prize()).isEqualTo(EXAM_3);
        assertThat(DropService.draw(saved,1000).amount()).isEqualByComparingTo("1");
        assertThat(DropService.draw(saved,4000).amount()).isEqualByComparingTo("10");
    }

    @Test void validateAmountsAndBatchBeforeCharging() {
        assertThatThrownBy(()->pointCase(ADD_CTF,"1.5",1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->pointCase(SUB_KT,"0.001",1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->pointCase(SUB_LAB,"0",1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->drop.open(auth,pointCase(ADD_CTF,"1",7))).isInstanceOf(IllegalArgumentException.class);
        var cmd = pointCase(ADD_CTF,"5",6);
        assertThatThrownBy(()->drop.open(auth,new Open(id,cmd.revision(),2,null,6,null))).hasMessageContaining("Недостаточно");
        assertThat(drop.state(auth).history()).isEmpty();
        assertThat(drop.state(auth).balances().kts().get(1).current()).isEqualTo(3);
    }

    private Open purchase(LotteryStakeSource source,String price,int count,Funding... works) {
        var box = new Box(id,"Multi",Theme.ICE,true,source,new BigDecimal(price),false,Map.of(EXAM_4,10000),List.of(),null);
        var config = drop.configure(admin,new Config(drop.config().revision(),true,List.of(box)));
        return new Open(id,config.revision(),null,null,count,List.of(works));
    }

    private Funding work(int slot,double current) { return new Funding(slot,BigDecimal.valueOf(current)); }

    @Test void poolLabsInSelectedOrderAndKeepExactReceipts() {
        lottery.applyLabMutation(student,6,28,false);
        lottery.applyLabMutation(student,5,24,false);
        var request = purchase(LAB,"29.75",2,work(5,24),work(6,28),work(3,4),work(1,6));
        var state = drop.open(auth,request);
        assertThat(state.history()).hasSize(2);
        var first = state.history().getLast().charges();
        assertThat(first).extracting(Charge::slot).containsExactly(5,6);
        assertThat(first.getFirst().amount()).isEqualByComparingTo("24");
        assertThat(first.getLast().amount()).isEqualByComparingTo("5.75");
        assertThat(state.history().getFirst().charges()).extracting(Charge::slot).containsExactly(6,3,1);
        assertThat(state.balances().labs().getFirst().current()).isEqualTo(2.5);
        assertThat(state.balances().labs().get(4).accepted()).isFalse();
        assertThat(state.balances().kts().getFirst().current()).isEqualTo(8);
        assertThatThrownBy(()->drop.open(auth,request)).hasMessageContaining("изменился");
    }

    @Test void combineKtAboveSingleLimitWithoutTouchingOtherWorks() {
        lottery.applyKtMutation(student,2,90);
        lottery.applyKtMutation(student,3,40);
        var state = drop.open(auth,purchase(KT,"105.05",1,work(3,40),work(2,90),work(1,8)));
        assertThat(state.balances().kts()).extracting(k->k.current()).containsExactly(8.0,24.95,0.0,0.0);
        assertThat(state.balances().labs().getFirst().current()).isEqualTo(6);
        assertThat(state.history().getFirst().charges()).hasSize(2);
    }

    @Test void rejectInvalidFundingBeforeAnyCharge() {
        assertThatThrownBy(()->drop.open(auth,purchase(LAB,"7",1,work(1,6),work(1,6)))).hasMessageContaining("дважды");
        assertThatThrownBy(()->drop.open(auth,purchase(LAB,"7",1,work(1,6),work(3,5)))).hasMessageContaining("изменились");
        assertThatThrownBy(()->drop.open(auth,purchase(LAB,"6",2,work(1,6),work(3,4)))).hasMessageContaining("Недостаточно");
        assertThatThrownBy(()->drop.open(auth,purchase(KT,"1",1,work(5,1)))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->drop.open(auth,purchase(CTF,"1",1,work(1,6)))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(()->purchase(LAB,"143.01",1)).hasMessageContaining("цену");
        assertThatThrownBy(()->purchase(KT,"400.01",1)).hasMessageContaining("цену");
        assertThat(drop.state(auth).history()).isEmpty();
        assertThat(drop.state(auth).balances().labs().getFirst().current()).isEqualTo(6);
    }

    @Test void clearOnlyPublicFeedWithoutLosingPendingChoices() throws Exception {
        var state = drop.open(auth,setup(LAB_MAX,KT,false));
        var old = state.history().getFirst();
        String url = "/api/admin/lottery/drop/feed";
        mvc.perform(delete(url).with(authentication(auth))).andExpect(status().isForbidden());
        var instructor = user("instructor"+player,Role.INSTRUCTOR);
        mvc.perform(delete(url).with(authentication(new UsernamePasswordAuthenticationToken(instructor,null,instructor.getAuthorities()))))
                .andExpect(status().isForbidden());
        assertThat(drop.feed(auth).wins()).anyMatch(w->w.id()==old.id());
        mvc.perform(delete(url).with(authentication(new UsernamePasswordAuthenticationToken(admin,null,admin.getAuthorities()))))
                .andExpect(status().isNoContent());
        assertThat(drop.feed(auth).wins()).isEmpty();
        var after = drop.state(auth);
        assertThat(after.config()).isEqualTo(state.config());
        assertThat(after.history()).isEqualTo(state.history());
        assertThat(after.balances()).isEqualTo(state.balances());
        drop.choose(auth,new Choice(old.id(),1,null));
        var latest = drop.open(auth,new Open(id,state.config().revision(),1,old.id(),1,null));
        assertThat(latest.history()).hasSize(2);
        assertThat(drop.feed(auth).wins()).extracting(Win::id).containsExactly(latest.history().getFirst().id());
    }

    @Test void pendingDropBlocksOtherGamesAndUnallocatedBlackjackBlocksDrop() throws Exception {
        var open = drop.open(auth,setup(LAB_ONE,KT,false));
        var pendingId = open.history().getFirst().id();
        assertThat(lottery.hasPendingDrop(student.getId())).isTrue();
        assertThatThrownBy(() -> lottery.requireNoPendingDrop(student))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage(LotteryService.PENDING_DROP_MESSAGE);

        // Attempt to deposit LAB points into poker chips while drop choice is pending
        long pokerRevision = ((Number) em.createNativeQuery("select revision from poker_settings where id=1")
                .getSingleResult()).longValue();
        var pokerBody = """
                {"revision":%d,"version":0,"deposit":true,"lotId":null,"source":"LAB","slot":1,"points":6,"expected":6,"confirmed":true}
                """.formatted(pokerRevision);
        mvc.perform(post("/api/poker/wallet").with(authentication(auth))
                        .contentType("application/json").content(pokerBody))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(LotteryService.PENDING_DROP_MESSAGE));

        // Finish pending drop choice
        drop.choose(auth,new Choice(pendingId,1,null));
        assertThat(lottery.hasPendingDrop(student.getId())).isFalse();

        // Insert a finished blackjack round with unallocated winnings (remaining > 0)
        var round = new com.arcx.ctfplatform.lottery.entity.BlackjackRound();
        round.setStudentId(student.getId());
        round.setStakeSource(KT);
        round.setStakeSlot(1);
        round.setStake(BigDecimal.TWO);
        round.setStakeLimit(BigDecimal.TEN);
        round.setDealerEdge(0);
        round.setCreatedAt(java.time.Instant.now());
        round.setDeadline(java.time.Instant.now());
        round.setFinishedAt(java.time.Instant.now());
        round.setDelta(BigDecimal.TEN);
        round.setRemaining(BigDecimal.ONE);
        round.setBoard(BlackjackEngine.initial(List.of(), List.of(9, 6), List.of(0, 10)));
        em.persist(round);
        em.flush();

        assertThat(drop.state(auth).blocked()).isEqualTo("Распределите выигрыш в блэкджеке");
        assertThatThrownBy(() -> drop.open(auth,setup(EXAM_4,KT,false)))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Распределите выигрыш в блэкджеке");
    }
}
