package com.arcx.ctfplatform.messaging;

import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/messages/bridge")
@RequiredArgsConstructor
public class TelegramBroadcast {
    private final BridgeConfig config;
    private final JdbcClient db;
    private final BroadcastService broadcasts;
    private final ObjectMapper json;

    record Input(long chatId, String action, String target, UUID id, String body) {}
    record Choice(String key, String label, int count) {}
    record Draft(UUID id, String audience, String recipients, String body) {}
    record Preview(UUID id, String label, int count) {}
    record Audience(String label, List<BroadcastService.Recipient> members) {}

    private Map<String,Audience> audiences(UUID teacher) {
        Map<String,Audience> options = new LinkedHashMap<>();
        for (var row : broadcasts.roster(teacher)) {
            var person = row.recipient();
            options.computeIfAbsent("all", k -> new Audience("Студенты всех групп",new ArrayList<>())).members.add(person);
            options.computeIfAbsent("g:" + row.groupId(), k ->
                    new Audience("Группа " + row.groupName(),new ArrayList<>())).members.add(person);
            if (row.studyYear() != null) options.computeIfAbsent("y:" + row.studyYear(), k ->
                    new Audience(row.studyYear() + " курс",new ArrayList<>())).members.add(person);
            if (row.flowId() != null) options.computeIfAbsent("f:" + row.flowId(), k ->
                    new Audience("Поток " + row.flowName(),new ArrayList<>())).members.add(person);
            if (row.pairNumber() != null) options.computeIfAbsent("p:" + row.groupId() + ":" + row.pairNumber(), k ->
                    new Audience(row.groupName() + " · Пара " + row.pairNumber(),new ArrayList<>())).members.add(person);
        }
        return options;
    }

    @PostMapping("/broadcast")
    @Transactional(rollbackFor = Exception.class)
    public Object handle(@RequestHeader(value="X-Chat-Key", required=false) String key, @RequestBody Input input) {
        config.authenticate(key);
        long chat = input.chatId();
        UUID teacher = db.sql("""
                SELECT l.teacher_id FROM chat_telegram_links l JOIN users u ON u.id=l.teacher_id
                WHERE l.chat_id=? AND l.enabled AND u.status='ACTIVE' AND u.role IN ('ADMIN','INSTRUCTOR')
                FOR UPDATE OF l
                """).param(chat).query(UUID.class).optional().orElseThrow(ChatService::denied);
        if ("menu".equals(input.action())) {
            return audiences(teacher).entrySet().stream().map(e ->
                    new Choice(e.getKey(),e.getValue().label,e.getValue().members.size())).toList();
        }
        if ("select".equals(input.action())) {
            var audience = audiences(teacher).get(input.target());
            if (audience == null) throw ChatService.denied();
            UUID id = db.sql("""
                    INSERT INTO chat_broadcast_drafts(chat_id,audience,recipients) VALUES (?,?,?)
                    ON CONFLICT (chat_id) DO UPDATE SET id=excluded.id,audience=excluded.audience,
                      recipients=excluded.recipients,body=null,expires_at=excluded.expires_at RETURNING id
                    """).params(chat,audience.label,json.writeValueAsString(audience.members)).query(UUID.class).single();
            return new Preview(id,audience.label,audience.members.size());
        }
        if (input.id() == null) throw ChatService.denied();
        var draft = db.sql("""
                SELECT id,audience,recipients,body FROM chat_broadcast_drafts
                WHERE chat_id=? AND id=? AND expires_at>now() FOR UPDATE
                """).params(chat,input.id()).query(Draft.class).optional().orElseThrow(ChatService::denied);
        if ("cancel".equals(input.action())) {
            clear(chat);
            return Map.of("cancelled",true);
        }
        var people = Arrays.asList(json.readValue(draft.recipients,BroadcastService.Recipient[].class));
        if ("edit".equals(input.action())) {
            db.sql("UPDATE chat_broadcast_drafts SET body=null, expires_at=now()+interval '15 minutes' WHERE chat_id=? AND id=?")
                    .params(chat, draft.id).update();
            return new Preview(draft.id, draft.audience, people.size());
        }
        if ("preview".equals(input.action())) {
            ChatService.validateText(input.body());
            // An earlier confirmation button must never send subsequently edited text.
            if (draft.body != null && !draft.body.equals(input.body())) throw ChatService.denied();
            db.sql("UPDATE chat_broadcast_drafts SET body=? WHERE chat_id=?").params(input.body(),chat).update();
            return new Preview(draft.id,draft.audience,people.size());
        }
        if (!"send".equals(input.action()) || draft.body == null) throw ChatService.denied();
        var result = broadcasts.send(teacher,draft.id,people,draft.body,true);
        clear(chat);
        return result;
    }

    private void clear(long chat) {
        db.sql("DELETE FROM chat_broadcast_drafts WHERE chat_id=?").param(chat).update();
    }

    @Scheduled(fixedDelay = 300000)
    public void expire() {
        db.sql("DELETE FROM chat_broadcast_drafts WHERE expires_at<=now()").update();
    }
}
