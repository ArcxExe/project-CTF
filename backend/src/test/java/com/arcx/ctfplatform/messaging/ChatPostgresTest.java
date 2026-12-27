package com.arcx.ctfplatform.messaging;

import com.arcx.ctfplatform.users.entity.*;
import com.arcx.ctfplatform.users.repository.UserRepository;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;
import java.util.List;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@EnabledIfEnvironmentVariable(named="CHAT_TEST_PORT", matches="[0-9]+")
@SpringBootTest(properties={
        "spring.datasource.url=jdbc:postgresql://127.0.0.1:${CHAT_TEST_PORT}/${CHAT_TEST_DB:ctf_chat_test}",
        "spring.datasource.username=${CHAT_TEST_USER:chat_test}",
        "spring.datasource.password=${CHAT_TEST_PASSWORD}",
        "app.security.jwt.secret=YmxhY2tqYWNrLXRlc3Qtb25seS1ub3QtYS1yZWFsLXNlY3JldA==",
        "CHAT_BRIDGE_SECRET=" + ChatPostgresTest.KEY, "CHAT_BOT_USERNAME=test_bot"
})
@Transactional
@AutoConfigureMockMvc
class ChatPostgresTest {
    static final String KEY = "only-for-tests-only-for-tests-12345";
    @Autowired MockMvc mvc;
    @Autowired JdbcClient db;
    @Autowired ChatService chats;
    @Autowired UserRepository users;
    @Autowired TelegramBridge bot;
    @Autowired TelegramBroadcast telegramBroadcast;
    @Autowired BroadcastService broadcasts;
    @Autowired com.arcx.ctfplatform.notifications.service.NotificationService notifications;
    @Autowired tools.jackson.databind.ObjectMapper json;
    User teacher, student, other;
    UUID id, sid, group;

    User account(Role role) {
        String name = UUID.randomUUID().toString();
        return users.saveAndFlush(User.builder().username(name).email(name+"@test.invalid").passwordHash("test")
                .role(role).status(UserStatus.ACTIVE).build());
    }

    @BeforeEach void init() {
        teacher = account(Role.INSTRUCTOR);
        other = account(Role.ADMIN);
        student = account(Role.STUDENT);
        group = db.sql("""
                INSERT INTO academic_groups(name,study_year,chat_teacher_id) VALUES (?,2,?) RETURNING id
                """).params(UUID.randomUUID().toString(),teacher.getId()).query(UUID.class).single();
        sid = db.sql("""
                INSERT INTO students(user_id,group_id,student_code,first_name,last_name)
                VALUES (?,?,?,'Иван','Петров') RETURNING id
                """).params(student.getId(),group,student.getUsername()).query(UUID.class).single();
        id = chats.open(teacher.getId(),sid,student.getId(),teacher.getId());
    }

    @Test void defaultTeacherChangesDoNotRestrictStaffAccess() throws Exception {
        db.sql("UPDATE users SET role='INSTRUCTOR' WHERE role='ADMIN' AND id<>?").param(other.getId()).update();
        UUID fresh = db.sql("INSERT INTO academic_groups(name) VALUES (?) RETURNING id")
                .param(UUID.randomUUID().toString()).query(UUID.class).single();
        account(Role.ADMIN);
        assertThat(db.sql("SELECT chat_default_teacher() IS NULL").query(Boolean.class).single()).isTrue();
        assertThat(chats.contacts(other.getId())).anyMatch(c -> c.studentId().equals(sid));
        assertThat(chats.contacts(student.getId()).getFirst().teacherId()).isEqualTo(teacher.getId());
        db.sql("UPDATE students SET group_id=? WHERE id=?").params(fresh,sid).update();
        assertThat(chats.contacts(student.getId())).singleElement().satisfies(contact -> {
            assertThat(contact.teacherId()).isEqualTo(other.getId());
            assertThat(contact.conversationId()).isNull();
        });
        assertThatThrownBy(() -> chats.history(other.getId(),id,null,null)).isInstanceOf(ResponseStatusException.class);
        UUID dialog = chats.open(student.getId(),sid,student.getId(),other.getId());
        chats.send(student.getId(),dialog,"Вопрос администратору",null,null,null);
        assertThat(chats.unread(other.getId())).isOne();
        assertThat(chats.unread(teacher.getId())).isOne();
        assertThat(chats.contacts(other.getId())).anyMatch(c -> dialog.equals(c.conversationId()));
        mvc.perform(post("/api/messages/telegram/link").with(user(other))).andExpect(status().isOk());
    }

    @Test void routingAndPrivateMessages() throws Exception {
        mvc.perform(get("/api/messages/events")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/messages/events").with(user(teacher)))
                .andExpect(request().asyncStarted())
                .andExpect(content().string(org.hamcrest.Matchers.matchesPattern("event:refresh\ndata: ?1\n\n")));
        mvc.perform(get("/api/messages/routing").with(user(teacher))).andExpect(status().isForbidden());
        mvc.perform(get("/api/messages/routing").with(user(other))).andExpect(status().isOk());
        mvc.perform(get("/api/messages/"+id+"/history").with(user(other))).andExpect(status().isOk());
        mvc.perform(get("/api/messages/"+id+"/progress").with(user(teacher))).andExpect(status().isOk());
        mvc.perform(get("/api/messages/"+id+"/progress").with(user(student))).andExpect(status().isForbidden());
        mvc.perform(get("/api/messages/"+id+"/history?before=1&after=1").with(user(teacher))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/messages/bridge/claim")).andExpect(status().isForbidden());
        mvc.perform(post("/api/messages/bridge/claim").header("X-Chat-Key",KEY)).andExpect(status().isOk());
        mvc.perform(get("/api/messages/telegram").with(user(student))).andExpect(status().isOk());
        mvc.perform(post("/api/messages/"+id+"/send").with(user(student))
                .contentType("application/json").content("{\"body\":\"Добрый день\"}")).andExpect(status().isOk());
        assertThat(chats.unread(teacher.getId())).isOne();
        var first = chats.history(teacher.getId(),id,null,null).messages().getFirst();
        chats.send(student.getId(),id,"Вопрос",null,null,null);
        chats.read(teacher.getId(),id,first.id());
        assertThat(chats.unread(teacher.getId())).isOne();
        var last = chats.history(teacher.getId(),id,null,null).messages().getLast();
        chats.read(teacher.getId(),id,last.id());
        chats.read(teacher.getId(),id,first.id());
        assertThat(chats.unread(teacher.getId())).isZero();
        assertThat(chats.contacts(teacher.getId()).getFirst().waiting()).isTrue();
        chats.preferences(teacher.getId(),id,true,last.id());
        var row = chats.contacts(teacher.getId()).getFirst();
        assertThat(row.pinned()).isTrue();
        assertThat(row.waiting()).isFalse();
        assertThat(chats.contacts(other.getId()).getFirst().pinned()).isFalse();
        assertThat(chats.unread(other.getId())).isEqualTo(2);
    }

    @Test void reassignmentAndReplacementAccountDoNotInheritHistory() throws Exception {
        chats.send(teacher.getId(),id,"Сообщение только исходному аккаунту",null,null,null);
        assertThat(chats.unread(student.getId())).isOne();
        var replacement = account(Role.STUDENT);
        db.sql("UPDATE students SET user_id=? WHERE id=?").params(replacement.getId(),sid).update();
        assertThat(chats.contacts(student.getId())).isEmpty();
        assertThat(chats.unread(replacement.getId())).isZero();
        assertThat(chats.contacts(replacement.getId()).getFirst().conversationId()).isNull();
        mvc.perform(put("/api/messages/routing/"+group).with(user(teacher)).contentType("application/json")
                .content("{\"studyYear\":3}")).andExpect(status().isForbidden());
        mvc.perform(put("/api/messages/routing/"+group).with(user(other)).contentType("application/json")
                .content("{\"studyYear\":3,\"teacherId\":\""+other.getId()+"\"}")).andExpect(status().isOk());
        assertThat(chats.contacts(teacher.getId()).getFirst().studyYear()).isEqualTo(3);
        assertThat(chats.contacts(other.getId()).getFirst().studyYear()).isEqualTo(3);
        assertThatThrownBy(() -> chats.history(replacement.getId(),id,null,null)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void broadcastsArePrivateIdempotentAndKeepQuestionsOpen() throws Exception {
        var second = account(Role.STUDENT);
        db.sql("""
                INSERT INTO students(user_id,group_id,student_code,first_name,last_name)
                VALUES (?,?,?,'Ирина','Иванова')
                """).params(second.getId(),group,second.getUsername()).update();
        chats.send(student.getId(),id,"Вопрос",null,null,null);
        var people = broadcasts.roster(teacher.getId()).stream().map(BroadcastService.Row::recipient).toList();
        assertThat(people).hasSize(2);
        var request = new ChatController.Broadcast(UUID.randomUUID(),people,"Объявление");
        String payload = json.writeValueAsString(request);
        mvc.perform(post("/api/messages/broadcasts").with(user(student)).contentType("application/json").content(payload))
                .andExpect(status().isForbidden());
        for (int i=0;i<2;i++) {
            mvc.perform(post("/api/messages/broadcasts").with(user(teacher)).contentType("application/json").content(payload))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.delivered").value(2));
        }
        assertThat(chats.unread(student.getId())).isOne();
        assertThat(chats.unread(second.getId())).isOne();
        assertThat(chats.unread(teacher.getId())).isOne();
        assertThat(chats.contacts(student.getId()).getFirst().waiting()).isTrue();
        var dialog = chats.contacts(second.getId()).getFirst().conversationId();
        assertThat(chats.history(second.getId(),dialog,null,null).messages()).singleElement().satisfies(m -> {
            assertThat(m.body()).isEqualTo("Объявление");
            assertThat(m.broadcast()).isTrue();
            assertThat(m.telegram()).isFalse();
        });
        assertThatThrownBy(() -> chats.history(student.getId(),dialog,null,null)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void invalidOrStaleAudienceCannotSend() {
        var one = broadcasts.roster(teacher.getId()).getFirst().recipient();
        assertThatThrownBy(() -> broadcasts.send(student.getId(),UUID.randomUUID(),List.of(one),"Чужой",false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> broadcasts.send(teacher.getId(),UUID.randomUUID(),List.of(one,one),"Дубль",false))
                .isInstanceOf(IllegalArgumentException.class);
        db.sql("UPDATE academic_groups SET study_year=3 WHERE id=?").param(group).update();
        assertThatThrownBy(() -> broadcasts.send(teacher.getId(),UUID.randomUUID(),List.of(one),"Курс",false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(chats.unread(student.getId())).isZero();
    }

    @Test void telegramBroadcastRequiresLinkedTeacherAndImmutableConfirmation() throws Exception {
        db.sql("INSERT INTO chat_telegram_links(teacher_id,chat_id) VALUES (?,123),(?,456)")
                .params(teacher.getId(),other.getId()).update();
        var menu = new TelegramBroadcast.Input(123,"menu",null,null,null);
        assertThatThrownBy(() -> telegramBroadcast.handle("wrong",menu)).isInstanceOf(ResponseStatusException.class);
        assertThat(json.writeValueAsString(telegramBroadcast.handle(KEY,menu))).contains("y:2","g:"+group);
        var draft = (TelegramBroadcast.Preview) telegramBroadcast.handle(KEY,
                new TelegramBroadcast.Input(123,"select","g:"+group,null,null));
        assertThat(draft.count()).isOne();
        var send = new TelegramBroadcast.Input(123,"send",null,draft.id(),null);
        assertThatThrownBy(() -> telegramBroadcast.handle(KEY,send)).isInstanceOf(ResponseStatusException.class);
        telegramBroadcast.handle(KEY,new TelegramBroadcast.Input(123,"preview",null,draft.id(),"К занятию"));
        assertThatThrownBy(() -> telegramBroadcast.handle(KEY,
                new TelegramBroadcast.Input(123,"preview",null,draft.id(),"Замена"))).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> telegramBroadcast.handle(KEY,
                new TelegramBroadcast.Input(456,"send",null,draft.id(),null))).isInstanceOf(ResponseStatusException.class);
        assertThat(telegramBroadcast.handle(KEY,send)).isEqualTo(new BroadcastService.Receipt(1));
        assertThatThrownBy(() -> telegramBroadcast.handle(KEY,send)).isInstanceOf(ResponseStatusException.class);
        assertThat(chats.history(student.getId(),id,null,null).messages()).singleElement().satisfies(m -> {
            assertThat(m.telegram()).isTrue();
            assertThat(m.broadcast()).isTrue();
            assertThat(m.body()).isEqualTo("К занятию");
        });
        assertThat(bot.claim(KEY)).isEmpty();
    }

    @Test void cancelledExpiredOrDisabledDraftIsNeverDelivered() throws Exception {
        db.sql("INSERT INTO chat_telegram_links(teacher_id,chat_id) VALUES (?,123)").param(teacher.getId()).update();
        var all = new TelegramBroadcast.Input(123,"select","all",null,null);
        for (var scenario : List.of("cancel","expire","disable")) {
            var draft = (TelegramBroadcast.Preview) telegramBroadcast.handle(KEY,all);
            telegramBroadcast.handle(KEY,new TelegramBroadcast.Input(123,"preview",null,draft.id(),"Проверка"));
            switch (scenario) {
                case "cancel" -> telegramBroadcast.handle(KEY,new TelegramBroadcast.Input(123,"cancel",null,draft.id(),null));
                case "expire" -> db.sql("UPDATE chat_broadcast_drafts SET expires_at=now() WHERE chat_id=123").update();
                case "disable" -> mvc.perform(put("/api/messages/telegram").with(user(teacher)).contentType("application/json")
                        .content("{\"enabled\":false}")).andExpect(status().isOk());
            }
            assertThatThrownBy(() -> telegramBroadcast.handle(KEY,new TelegramBroadcast.Input(123,"send",null,draft.id(),null)))
                    .isInstanceOf(ResponseStatusException.class);
        }
        assertThat(chats.unread(student.getId())).isZero();
        var prefs = db.sql("SELECT include_profile, include_text FROM chat_telegram_links WHERE teacher_id=?")
                .param(teacher.getId()).query((rs, row) -> new boolean[]{rs.getBoolean(1), rs.getBoolean(2)}).single();
        assertThat(prefs).containsExactly(true, true);
    }

    @Test void bothStaffShareConversationsButOnlyAssigneeReceivesNotifications() throws Exception {
        db.sql("INSERT INTO chat_telegram_links(teacher_id,chat_id) VALUES (?,123),(?,456)")
                .params(teacher.getId(),other.getId()).update();
        db.sql("UPDATE academic_groups SET chat_teacher_id=? WHERE id=?").params(other.getId(),group).update();
        UUID shared = chats.open(teacher.getId(),sid,student.getId(),other.getId());
        chats.send(student.getId(),shared,"Вопрос",null,null,null);
        assertThat(bot.claim(KEY)).singleElement().satisfies(job -> assertThat(job.chatId()).isEqualTo(456));
        var question = chats.history(teacher.getId(),shared,null,null).messages().getFirst();
        chats.read(teacher.getId(),shared,question.id());
        assertThat(chats.unread(teacher.getId())).isZero();
        assertThat(chats.unread(other.getId())).isOne();
        chats.send(teacher.getId(),shared,"От инструктора",null,null,null);
        assertThat(chats.contacts(teacher.getId()).getFirst().ownPreview()).isTrue();
        var preview = chats.contacts(other.getId()).getFirst();
        assertThat(preview.ownPreview()).isFalse();
        assertThat(preview.previewAuthor()).isEqualTo(teacher.getUsername());
        assertThat(chats.history(student.getId(),shared,null,null).messages().getLast().authorName())
                .isEqualTo(teacher.getUsername());
        broadcasts.send(teacher.getId(),UUID.randomUUID(),
                broadcasts.roster(teacher.getId()).stream().map(BroadcastService.Row::recipient).toList(),"Общее",false);
        assertThat(chats.unread(student.getId())).isEqualTo(2);
        assertThat(chats.contacts(other.getId()).getFirst().previewAuthor()).isEqualTo(teacher.getUsername());
        assertThat(chats.history(other.getId(),shared,null,null).messages()).hasSize(3);
        assertThatThrownBy(() -> chats.history(account(Role.STUDENT).getId(),shared,null,null))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test void staffCanRenameOnlyThemselvesAcrossMessagesBroadcastsAndTelegram() throws Exception {
        String path = "/api/messages/display-name";
        mvc.perform(get(path).with(user(student))).andExpect(status().isForbidden());
        mvc.perform(put(path).with(user(student)).contentType("application/json")
                .content("{\"displayName\":\"Чужое имя\"}")).andExpect(status().isForbidden());
        for (String invalid : List.of("   ","Иван\nПетров","а".repeat(65),"\u200B")) {
            mvc.perform(put(path).with(user(teacher)).contentType("application/json")
                    .content(json.writeValueAsString(new ChatController.Rename(invalid))))
                    .andExpect(status().isBadRequest());
        }
        chats.send(teacher.getId(),id,"До смены имени",null,null,null);
        mvc.perform(put(path).with(user(teacher)).contentType("application/json")
                        .content("{\"displayName\":\"  Иван   Сергеевич  \"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.displayName").value("Иван Сергеевич"));
        mvc.perform(get(path).with(user(teacher))).andExpect(jsonPath("$.username").value(teacher.getUsername()))
                .andExpect(jsonPath("$.displayName").value("Иван Сергеевич"));
        mvc.perform(put(path).with(user(other)).contentType("application/json")
                .content("{\"displayName\":\"Анна П.\"}")).andExpect(status().isOk());
        assertThat(chats.contacts(student.getId()).getFirst().teacherName()).isEqualTo("Иван Сергеевич");
        assertThat(chats.contacts(other.getId()).getFirst().previewAuthor()).isEqualTo("Иван Сергеевич");
        broadcasts.send(other.getId(),UUID.randomUUID(),
                broadcasts.roster(other.getId()).stream().map(BroadcastService.Row::recipient).toList(),"Общее",false);
        db.sql("INSERT INTO chat_telegram_links(teacher_id,chat_id) VALUES (?,123)").param(teacher.getId()).update();
        chats.send(student.getId(),id,"Вопрос",null,null,null);
        bot.acknowledge(KEY,new TelegramBridge.Receipt(bot.claim(KEY).getFirst().messageId(),123,10));
        bot.reply(KEY,new TelegramBridge.Reply(123,11,10,"Ответ"));
        var page = chats.history(student.getId(),id,null,null);
        assertThat(page.messages()).extracting(ChatService.Message::authorName)
                .containsExactly("Иван Сергеевич","Анна П.",null,"Иван Сергеевич");
        mvc.perform(put(path).with(user(teacher)).contentType("application/json")
                .content("{\"displayName\":\"\"}")).andExpect(status().isOk());
        var update = chats.history(student.getId(),id,null,page.messages().getLast().id());
        assertThat(update.messages()).isEmpty();
        assertThat(update.authors()).containsEntry(teacher.getId(),teacher.getUsername())
                .containsEntry(other.getId(),"Анна П.");
        assertThat(chats.contacts(student.getId()).getFirst().teacherName()).isEqualTo(teacher.getUsername());
    }

    @Test void unassignedGroupIsVisibleWithoutTelegramDelivery() {
        db.sql("UPDATE academic_groups SET chat_teacher_id=null WHERE id=?").param(group).update();
        db.sql("INSERT INTO chat_telegram_links(teacher_id,chat_id) VALUES (?,123),(?,456)")
                .params(teacher.getId(),other.getId()).update();
        var entry = chats.contacts(teacher.getId()).getFirst();
        assertThat(chats.contacts(other.getId())).contains(entry);
        UUID shared = chats.open(teacher.getId(),sid,student.getId(),entry.teacherId());
        chats.send(student.getId(),shared,"Вопрос",null,null,null);
        assertThat(bot.claim(KEY)).isEmpty();
    }

    private void writing(User staff,String scope, UUID target,boolean allowed) throws Exception {
        String payload = json.writeValueAsString(new ChatPolicyController.Change(
                ChatPolicyController.Scope.valueOf(scope),target,allowed));
        mvc.perform(put("/api/messages/writing").with(user(staff)).contentType("application/json").content(payload))
                .andExpect(status().isOk());
    }

    @Test void writingRestrictionsStackAndKeepHistoryReadable() throws Exception {
        mvc.perform(get("/api/messages/writing").with(user(student))).andExpect(status().isForbidden());
        mvc.perform(put("/api/messages/writing").with(user(student)).contentType("application/json")
                .content("{\"scope\":\"ALL\",\"allowed\":true}")).andExpect(status().isForbidden());
        writing(other,"ALL",null,false);
        writing(teacher,"GROUP", group,false);
        writing(teacher,"STUDENT",sid,false);
        mvc.perform(get("/api/messages/writing").with(user(other))).andExpect(status().isOk())
                .andExpect(jsonPath("$.allowed").value(false));
        chats.send(other.getId(),id,"Объявление",null,null,null);
        assertThat(chats.history(student.getId(),id,null,null).messages()).hasSize(1);
        for (var scope : List.of("ALL","GROUP","STUDENT")) {
            assertThat(chats.contacts(student.getId()).getFirst().studentCanWrite()).isFalse();
            mvc.perform(post("/api/messages/"+id+"/send").with(user(student)).contentType("application/json")
                    .content("{\"body\":\"test\"}")).andExpect(status().isForbidden());
            writing(teacher,scope,scope.equals("ALL") ? null : scope.equals("GROUP") ? group : sid,true);
        }
        assertThat(chats.contacts(student.getId()).getFirst().studentCanWrite()).isTrue();
        chats.send(student.getId(),id,"Ответ",null,null,null);
        assertThat(chats.history(other.getId(),id,null,null).messages()).hasSize(2);
    }

    @Test void onlyAdminCanSeeOrChangeServerProxy() throws Exception {
        String path = "/api/messages/telegram/server";
        for (User denied : List.of(teacher,student)) {
            mvc.perform(get(path).with(user(denied))).andExpect(status().isForbidden());
            mvc.perform(put(path).with(user(denied)).contentType("application/json")
                    .content("{\"action\":\"test\"}")).andExpect(status().isForbidden());
        }
        mvc.perform(get(path).with(user(other))).andExpect(status().isOk())
                .andExpect(jsonPath("$.managed").value(false));
    }

    @Test void timelineIncludesFirstUnreadAndPaginatesWithoutGaps() {
        db.sql("""
                INSERT INTO chat_messages(conversation_id,from_teacher,body)
                SELECT ?,true,seq.n::text FROM generate_series(1,140) AS seq(n) ORDER BY seq.n
                """).param(id).update();
        UUID viewer = student.getId();
        var first = chats.history(viewer,id,null,null);
        assertThat(first.messages()).hasSize(60);
        assertThat(first.newer()).isTrue();
        chats.read(viewer,id,first.messages().getLast().id());
        assertThat(chats.unread(viewer)).isEqualTo(80);
        var middle = chats.history(viewer,id,null,null);
        assertThat(middle.messages().get(20).body()).isEqualTo("61");
        assertThat(middle.older()).isTrue();
        var before = chats.history(viewer,id,middle.messages().getFirst().id(),null);
        var after = chats.history(viewer,id,null,middle.messages().getLast().id());
        assertThat(before.messages().getLast().body()).isEqualTo("40");
        assertThat(after.messages().getFirst().body()).isEqualTo("101");
        assertThat(after.messages().getLast().body()).isEqualTo("140");
        assertThat(after.newer()).isFalse();
    }

    @Test void clearSelectedStudentRemovesOldAssignmentsAndTelegramReceiptsOnlyForThatAccount() throws Exception {
        db.sql("INSERT INTO chat_telegram_links(teacher_id,chat_id) VALUES (?,123)").param(teacher.getId()).update();
        chats.preferences(teacher.getId(),id,true,null);
        chats.send(student.getId(),id,"Вопрос",null,null,null);
        var job = bot.claim(KEY).getFirst();
        bot.acknowledge(KEY,new TelegramBridge.Receipt(job.messageId(),123,10));
        chats.send(student.getId(),id,"Ещё вопрос",null,null,null);
        db.sql("UPDATE academic_groups SET chat_teacher_id=? WHERE id=?").params(other.getId(),group).update();
        var old = chats.open(student.getId(),sid,student.getId(),other.getId());
        chats.send(other.getId(),old,"Другая переписка",null,null,null);
        db.sql("UPDATE academic_groups SET chat_teacher_id=? WHERE id=?").params(teacher.getId(),group).update();
        var second = account(Role.STUDENT);
        var secondSid = db.sql("""
                INSERT INTO students(user_id,group_id,student_code,first_name,last_name)
                VALUES (?,?,?,'Ирина','Иванова') RETURNING id
                """).params(second.getId(),group,second.getUsername()).query(UUID.class).single();
        var secondChat = chats.open(second.getId(),secondSid,second.getId(),teacher.getId());
        chats.send(teacher.getId(),secondChat,"Сохранить",null,null,null);
        var target = new ChatHistoryController.Target(ChatHistoryController.Scope.STUDENT,id);
        var preview = mvc.perform(post("/api/messages/history/preview-clear").with(user(teacher))
                        .contentType("application/json").content(json.writeValueAsString(target)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.students").value(1))
                .andExpect(jsonPath("$.messages").value(3)).andReturn().getResponse().getContentAsString();
        long through = json.readTree(preview).get("through").asLong();
        var clear = json.writeValueAsString(new ChatHistoryController.Clear(target,through,3,null));
        mvc.perform(post("/api/messages/history/clear").with(user(student))
                .contentType("application/json").content(clear)).andExpect(status().isForbidden());
        mvc.perform(post("/api/messages/history/clear").with(user(teacher))
                .contentType("application/json").content(clear)).andExpect(status().isOk());
        assertThat(chats.history(student.getId(),id,null,job.messageId()).firstId()).isZero();
        assertThat(chats.unread(teacher.getId())).isZero();
        assertThat(chats.unread(other.getId())).isZero();
        assertThat(chats.contacts(teacher.getId())).anyMatch(c -> c.pinned() && c.preview()==null && !c.waiting());
        assertThat(chats.unread(second.getId())).isOne();
        assertThat(bot.claim(KEY)).isEmpty();
        assertThatThrownBy(() -> bot.reply(KEY,new TelegramBridge.Reply(123,12,10,"Нет")))
                .isInstanceOf(ResponseStatusException.class);
        chats.send(student.getId(),id,"После очистки",null,null,null);
        assertThat(chats.unread(teacher.getId())).isOne();
        assertThat(bot.claim(KEY)).hasSize(1);
    }

    @Test void clearAllRequiresAdminAndExplicitConfirmationAndPreservesMessagesAfterPreview() throws Exception {
        var target = new ChatHistoryController.Target(ChatHistoryController.Scope.ALL,null);
        chats.send(student.getId(),id,"Очистить",null,null,null);
        long through = chats.history(teacher.getId(),id,null,null).firstId();
        mvc.perform(post("/api/messages/history/preview-clear").with(user(student)).contentType("application/json")
                .content(json.writeValueAsString(target))).andExpect(status().isForbidden());
        mvc.perform(post("/api/messages/history/preview-clear").with(user(teacher)).contentType("application/json")
                .content(json.writeValueAsString(target))).andExpect(status().isForbidden());
        mvc.perform(post("/api/messages/history/clear").with(user(teacher)).contentType("application/json")
                .content(json.writeValueAsString(new ChatHistoryController.Clear(target,through,1,"УДАЛИТЬ"))))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/messages/history/clear").with(user(other)).contentType("application/json")
                .content(json.writeValueAsString(new ChatHistoryController.Clear(target,through,1,null))))
                .andExpect(status().isBadRequest());
        chats.send(teacher.getId(),id,"Новое",null,null,null);
        mvc.perform(post("/api/messages/history/clear").with(user(other)).contentType("application/json")
                .content(json.writeValueAsString(new ChatHistoryController.Clear(target,through,1,"УДАЛИТЬ"))))
                .andExpect(status().isOk());
        var result = chats.history(student.getId(),id,null,through);
        assertThat(result.firstId()).isGreaterThan(through);
        assertThat(result.messages()).extracting(ChatService.Message::body).containsExactly("Новое");
    }

    @Test void confirmInvalidatesPendingLinkAfterFiveWrongAttemptsAndUnlinkedPreferencesFail() throws Exception {
        mvc.perform(put("/api/messages/telegram").with(user(teacher)).contentType("application/json")
                .content("{\"enabled\":false}")).andExpect(status().isBadRequest());
        String link = mvc.perform(post("/api/messages/telegram/link").with(user(teacher)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var token = UUID.fromString(link.split("start=")[1].substring(0,36));
        bot.start(KEY, new TelegramBridge.Start(567, token));
        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/messages/telegram/confirm").with(user(teacher)).contentType("application/json")
                    .content("{\"chatId\":999}")).andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/messages/telegram/confirm").with(user(teacher)).contentType("application/json")
                .content("{\"chatId\":567}")).andExpect(status().isBadRequest());
    }

    @Test void bridgeDropRemovesPendingQueueItemAndDeletingBroadcasterDoesNotFail() throws Exception {
        db.sql("INSERT INTO chat_telegram_links(teacher_id,chat_id) VALUES (?,123)").param(teacher.getId()).update();
        chats.send(student.getId(),id,"Вопрос",null,null,null);
        var job = bot.claim(KEY).getFirst();
        mvc.perform(post("/api/messages/bridge/drop").header("X-Chat-Key",KEY).contentType("application/json")
                .content(json.writeValueAsString(new TelegramBridge.Drop(job.messageId(),123,"blocked"))))
                .andExpect(status().isOk());
        assertThat(db.sql("SELECT count(*) FROM chat_telegram_queue WHERE message_id=?")
                .param(job.messageId()).query(Long.class).single()).isZero();

        var tempStaff = account(Role.INSTRUCTOR);
        var recipient = broadcasts.roster(tempStaff.getId()).getFirst().recipient();
        broadcasts.send(tempStaff.getId(), UUID.randomUUID(), List.of(recipient), "Рассылка", false);
        assertThatNoException().isThrownBy(() ->
                db.sql("DELETE FROM users WHERE id=?").param(tempStaff.getId()).update());
    }

    @Test void privacyPreferencesAndUnlinkApplyToPendingJobs() throws Exception {
        db.sql("INSERT INTO chat_telegram_links(teacher_id,chat_id) VALUES (?,123)").param(teacher.getId()).update();
        chats.send(student.getId(),id,"Скрыто",null,null,null);
        mvc.perform(put("/api/messages/telegram").with(user(teacher)).contentType("application/json")
                .content("{\"enabled\":true,\"includeProfile\":false,\"includeText\":false}")).andExpect(status().isOk());
        var job = bot.claim(KEY).getFirst();
        assertThat(job.body()).isNull();
        assertThat(job.fullName()).isNull();
        assertThat(job.studyYear()).isNull();
        chats.send(student.getId(),id,"Вопрос",null,null,null);
        mvc.perform(delete("/api/messages/telegram").with(user(teacher))).andExpect(status().isOk());
        assertThat(bot.claim(KEY)).isEmpty();
        assertThat(chats.unread(teacher.getId())).isEqualTo(2);
    }

    @Test void telegramReplyIsBoundToTeacherAndOriginalNotification() throws Exception {
        String link = mvc.perform(post("/api/messages/telegram/link").with(user(teacher)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var token = UUID.fromString(link.split("start=")[1].substring(0,36));
        bot.start(KEY, new TelegramBridge.Start(567,token));
        mvc.perform(post("/api/messages/telegram/confirm").with(user(teacher)).contentType("application/json")
                .content("{\"chatId\":567}")).andExpect(status().isOk());
        chats.send(student.getId(),id,"Вопрос",null,null,null);
        var job = bot.claim(KEY).getFirst();
        assertThat(job.fullName()).isEqualTo("Петров Иван");
        assertThat(job.studyYear()).isEqualTo(2);
        assertThat(bot.claim(KEY)).isEmpty();
        bot.acknowledge(KEY,new TelegramBridge.Receipt(job.messageId(),567,10));
        chats.send(student.getId(),id,"Дополнение",null,null,null);
        var reply = new TelegramBridge.Reply(567,11,10,"Ответ");
        bot.reply(KEY,reply);
        bot.reply(KEY,reply);
        assertThat(chats.unread(student.getId())).isOne();
        assertThat(chats.unread(teacher.getId())).isOne();
        assertThat(chats.history(student.getId(),id,null,null).messages().getLast().telegram()).isTrue();
        assertThatThrownBy(() -> bot.reply(KEY,new TelegramBridge.Reply(568,11,10,"Нет")))
                .isInstanceOf(ResponseStatusException.class);
        db.sql("UPDATE academic_groups SET chat_teacher_id=? WHERE id=?").params(other.getId(),group).update();
        assertThat(bot.claim(KEY)).isEmpty();
        assertThat(chats.contacts(other.getId()).getFirst().conversationId()).isNull();
        assertThatThrownBy(() -> bot.reply(KEY,reply)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void studentReceivesTeacherRepliesBroadcastsAndEventsAndCanReplyFromTelegram() throws Exception {
        // Link teacher and student Telegram accounts
        db.sql("INSERT INTO chat_telegram_links(teacher_id,chat_id) VALUES (?,123)").param(teacher.getId()).update();
        String link = mvc.perform(post("/api/messages/telegram/link").with(user(student)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        var token = UUID.fromString(link.split("start=")[1].substring(0, 36));
        bot.start(KEY, new TelegramBridge.Start(789, token));
        mvc.perform(post("/api/messages/telegram/confirm").with(user(student)).contentType("application/json")
                .content("{\"chatId\":789}")).andExpect(status().isOk());

        // Teacher reply is queued for student with fromTeacher=true
        chats.send(teacher.getId(), id, "Проверю завтра", null, null, null);
        var replyJobs = bot.claim(KEY);
        assertThat(replyJobs).singleElement().satisfies(job -> {
            assertThat(job.chatId()).isEqualTo(789);
            assertThat(job.fromTeacher()).isTrue();
            assertThat(job.broadcast()).isFalse();
            assertThat(job.body()).isEqualTo("Проверю завтра");
        });
        var teacherMsgJob = replyJobs.getFirst();
        bot.acknowledge(KEY, new TelegramBridge.Receipt(teacherMsgJob.messageId(), 789, 50));

        // Teacher broadcast is also queued for linked student
        var people = broadcasts.roster(teacher.getId()).stream().map(BroadcastService.Row::recipient).toList();
        broadcasts.send(teacher.getId(), UUID.randomUUID(), people, "Объявление для всех", false);
        assertThat(bot.claim(KEY)).singleElement().satisfies(job -> {
            assertThat(job.chatId()).isEqualTo(789);
            assertThat(job.fromTeacher()).isTrue();
            assertThat(job.broadcast()).isTrue();
            assertThat(job.body()).isEqualTo("Объявление для всех");
        });

        // Student replies in Telegram -> saved in chat, marks teacher message read, queued for teacher
        bot.reply(KEY, new TelegramBridge.Reply(789, 51, 50, "Спасибо, понял!"));
        assertThat(chats.history(teacher.getId(), id, null, null).messages().getLast().body())
                .isEqualTo("Спасибо, понял!");
        assertThat(chats.unread(student.getId())).isOne(); // only unread broadcast remains
        assertThat(bot.claim(KEY)).singleElement().satisfies(job -> {
            assertThat(job.chatId()).isEqualTo(123);
            assertThat(job.fromTeacher()).isFalse();
            assertThat(job.body()).isEqualTo("Спасибо, понял!");
        });

        // Disabling student writing rejects Telegram reply from student
        mvc.perform(put("/api/messages/writing").with(user(teacher)).contentType("application/json")
                .content(json.writeValueAsString(new ChatPolicyController.Change(
                        ChatPolicyController.Scope.STUDENT, sid, false))))
                .andExpect(status().isOk());
        assertThatThrownBy(() -> bot.reply(KEY, new TelegramBridge.Reply(789, 52, 50, "Нельзя")))
                .isInstanceOf(ResponseStatusException.class);

        // Platform notifications duplicate to student Telegram only (not to teachers)
        notifications.notifyUser(
                teacher.getId(),
                com.arcx.ctfplatform.notifications.entity.NotificationType.LAB_UPDATED,
                "ЛР 1",
                "Обновлена преподавателю",
                "/admin/progress"
        );
        notifications.notifyUser(
                student.getId(),
                com.arcx.ctfplatform.notifications.entity.NotificationType.LAB_UPDATED,
                "ЛР 1 проверена",
                "Зачтено, 15 баллов",
                "/participant/profile"
        );
        notifications.notifyUser(
                student.getId(),
                com.arcx.ctfplatform.notifications.entity.NotificationType.MATERIAL_PUBLISHED,
                "Новый материал",
                "Методичка",
                "/participant/materials"
        );

        var events = bot.claimEvents(KEY);
        assertThat(events).hasSize(2);
        assertThat(events).allMatch(e -> e.chatId() == 789L);
        bot.ackEvent(KEY, new TelegramBridge.EventAck(events.getFirst().id(), 789));
        assertThat(db.sql("SELECT sent_at IS NOT NULL FROM telegram_notification_queue WHERE id=?")
                .param(events.getFirst().id()).query(Boolean.class).single()).isTrue();

        // Disabling notifyGrades removes pending grade notifications without touching events
        notifications.notifyUser(
                student.getId(),
                com.arcx.ctfplatform.notifications.entity.NotificationType.SCORE_ADJUSTMENT,
                "Баллы изменены",
                "+5",
                "/participant/profile"
        );
        mvc.perform(put("/api/messages/telegram").with(user(student)).contentType("application/json")
                .content("{\"notifyGrades\":false}")).andExpect(status().isOk());
        assertThat(db.sql("SELECT count(*) FROM telegram_notification_queue WHERE user_id=? AND type='SCORE_ADJUSTMENT' AND sent_at IS NULL")
                .param(student.getId()).query(Long.class).single()).isZero();
    }
}
