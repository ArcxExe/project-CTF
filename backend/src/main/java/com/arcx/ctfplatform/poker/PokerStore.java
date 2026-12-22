package com.arcx.ctfplatform.poker;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.*;

@Repository
@RequiredArgsConstructor
class PokerStore {
    private final JdbcTemplate db;
    private final ObjectMapper json;

    enum StudentRule { ALLOW, DENY }
    record Settings(boolean enabled, @Min(1) @Max(10000) int ctf, @Min(1) @Max(10000) int lab,
                    @Min(1) @Max(10000) int kt, @Min(2) @Max(1000) int blind,
                    @Min(10) @Max(120) int seconds, @NotNull Set<@NotNull UUID> groups, boolean practiceOnly,
                    boolean onlySelected, Map<@NotNull UUID, @NotNull StudentRule> studentRules) {
        Settings {
            // Existing JSON settings predate individual permissions.
            studentRules = studentRules == null ? new HashMap<>() : new HashMap<>(studentRules);
        }
        boolean allows(UUID student, UUID group) {
            if (!enabled) return false;
            StudentRule rule = studentRules.get(student);
            if (rule != null) return rule == StudentRule.ALLOW;
            return !onlySelected && (groups.isEmpty() || group != null && groups.contains(group));
        }
    }
    record Config(long revision, Settings settings) {}
    record Rates(int ctf, int lab, int kt) {}
    record RatePoint(long at, int ctf, int lab, int kt) {}
    record ChatMessage(long id, long at, UUID author, String name, String text) {}
    record Account(PokerWallet wallet, UUID room) {}
    record Item(String student, String groupName, Instant at, String event, long delta, long balance, Object detail) {}
    record Group(UUID id, String name) {}
    record AccessStudent(UUID id, String name, UUID groupId, String username, String nickname) {}
    record HistoryPlayer(UUID id, String name, UUID groupId, String groupName) {}
    enum Journal { ALL, HANDS, EXCHANGES }
    enum Kind { HAND, PRACTICE, DEPOSIT, RETURN, PROFIT }
    record Leader(String name, String groupName, long hands, long net) {}

    private String write(Object data) {
        try { return json.writeValueAsString(data); }
        catch (JsonProcessingException e) { throw new IllegalStateException("Ошибка сохранения покера", e); }
    }
    private <T> T read(String data, Class<T> type) {
        try { return json.readValue(data, type); }
        catch (JsonProcessingException e) { throw new IllegalStateException("Ошибка загрузки покера", e); }
    }
    Config config(boolean exclusive) {
        return db.queryForObject("select revision,config from poker_settings where id=1 " +
                (exclusive ? "for update" : "for share"), (rs,i) -> new Config(rs.getLong(1), read(rs.getString(2), Settings.class)));
    }
    void configure(UUID actor, Settings settings) {
        db.update("update poker_settings set revision=revision+1, config=?::jsonb where id=1", write(settings));
        db.update("insert into poker_settings_log(actor,config) values (?,?::jsonb)", actor, write(settings));
    }
    List<RatePoint> rateHistory() {
        return db.query("""
                with rates as (
                    select id, created_at, (config->>'ctf')::int ctf, (config->>'lab')::int lab,
                           (config->>'kt')::int kt from poker_settings_log
                ), changes as (
                    select *, lag(array[ctf,lab,kt]) over (order by id) as previous_rates from rates
                )
                select created_at, ctf, lab, kt from changes
                where previous_rates is distinct from array[ctf,lab,kt] order by id
                """, (r, i) -> new RatePoint(r.getTimestamp(1).getTime(), r.getInt(2), r.getInt(3), r.getInt(4)));
    }
    List<AccessStudent> accessStudents() {
        return db.query("""
                select s.id,concat_ws(' ',s.last_name,s.first_name,s.middle_name),s.group_id,u.username,p.nickname
                from students s left join users u on u.id=s.user_id
                left join poker_profiles p on p.student_id=s.id
                order by 2,u.username,s.id
                """, (r,i) -> new AccessStudent(r.getObject(1,UUID.class),r.getString(2),
                        r.getObject(3,UUID.class),r.getString(4),r.getString(5)));
    }
    List<Group> groups() {
        return db.query("select id,name from academic_groups order by name",
                (rs,i) -> new Group(rs.getObject(1, UUID.class), rs.getString(2)));
    }
    Account account(UUID id, boolean lock) {
        if (lock) db.update("insert into poker_wallets(student_id,wallet) values (?, '{}'::jsonb) on conflict do nothing", id);
        var rows = db.query("select wallet,room from poker_wallets where student_id=?" + (lock ? " for update" : ""),
                (rs,i) -> new Account(read(rs.getString(1), PokerWallet.class), rs.getObject(2, UUID.class)), id);
        return rows.isEmpty() ? new Account(new PokerWallet(), null) : rows.getFirst();
    }
    void save(UUID student, PokerWallet wallet, UUID room) {
        wallet.version++;
        if (db.update("update poker_wallets set wallet=?::jsonb,room=? where student_id=?", write(wallet), room, student) != 1)
            throw new IllegalStateException("Кошелёк не найден");
    }
    void log(UUID id, String event, long delta, PokerWallet w, Object detail) {
        db.update("insert into poker_ledger(student_id,event,delta,balance,detail) values (?,?,?,?,?::jsonb)",
                id, event, delta, w.balance(), write(detail));
    }
    List<Item> history(UUID student, int page) {
        return db.query("""
                select concat_ws(' ',s.last_name,s.first_name,s.middle_name),g.name,l.created_at,l.event,l.delta,l.balance,l.detail
                from poker_ledger l join students s on s.id=l.student_id left join academic_groups g on g.id=s.group_id
                where l.student_id=? order by l.id desc limit 50 offset ?
                """,
                (r,i) -> new Item(r.getString(1),r.getString(2),r.getTimestamp(3).toInstant(),r.getString(4),
                        r.getLong(5),r.getLong(6),read(r.getString(7),Object.class)),
                student, page * 50L);
    }

    List<HistoryPlayer> historyPlayers() {
        return db.query("""
                select s.id,concat_ws(' ',s.last_name,s.first_name,s.middle_name),s.group_id,g.name
                from students s left join academic_groups g on g.id=s.group_id
                where exists(select 1 from poker_ledger l where l.student_id=s.id)
                order by 2,s.id
                """, (r,i) -> new HistoryPlayer(r.getObject(1, UUID.class),r.getString(2),
                        r.getObject(3, UUID.class),r.getString(4)));
    }
    List<Item> adminHistory(int page) {
        return adminHistory(page, Journal.ALL, null, null, null, false);
    }
    List<Item> adminHistory(int page, Journal journal, UUID groupId, UUID studentId, Kind kind, boolean oldest) {
        String order = oldest ? "asc" : "desc";
        String event = kind == null ? null : kind.name();
        // All seats are settled in one transaction, so PostgreSQL now() is identical for the hand.
        // Older records only have a table title. Group before pagination, keeping exchanges separate.
        return db.query("""
                with batches as (
                    select max(e.id) as last_id, array_agg(e.id) as ids
                    from poker_ledger e join students st on st.id=e.student_id
                    where (?='ALL' or (event in ('HAND','PRACTICE')) = ?) and (?::text is null or event=?)
                    group by event, e.created_at,
                        case when event in ('HAND','PRACTICE') then coalesce(detail->>'tableId',detail->>'title')
                             else e.id::text end, detail->>'hand'
                    having bool_or((?::uuid is null or st.group_id=?) and (?::uuid is null or st.id=?))
                    order by last_id %s limit 50 offset ?
                )
                select concat_ws(' ',s.last_name,s.first_name,s.middle_name),g.name,l.created_at,l.event,l.delta,l.balance,
                    case when l.event in ('HAND','PRACTICE') then jsonb_build_object(
                        'title',l.detail->'title','hand',l.detail->'hand','board',l.detail->'board','log',l.detail->'log',
                        'players',(
                            select jsonb_agg((p.detail - '{tableId,title,hand,board,log}'::text[]) ||
                                jsonb_build_object('student',concat_ws(' ',u.last_name,u.first_name,u.middle_name),
                                                   'groupName',ag.name,'delta',p.delta) order by p.id)
                            from poker_ledger p join students u on u.id=p.student_id
                            left join academic_groups ag on ag.id=u.group_id
                            where p.id=any(b.ids)))
                    else l.detail end
                from batches b join poker_ledger l on l.id=b.last_id
                join students s on s.id=l.student_id left join academic_groups g on g.id=s.group_id
                order by b.last_id %s
                """.formatted(order,order), (r,i) -> {
                    boolean hand = Set.of("HAND", "PRACTICE").contains(r.getString(4));
                    return new Item(hand ? null : r.getString(1), hand ? null : r.getString(2), r.getTimestamp(3).toInstant(),
                            r.getString(4), hand ? 0 : r.getLong(5), hand ? 0 : r.getLong(6), read(r.getString(7),Object.class));
                }, journal.name(),journal == Journal.HANDS, event,event,groupId,groupId,studentId,studentId,page * 50L);
    }
    List<Leader> leaders() {
        return db.query("""
                select coalesce(p.nickname,u.username,concat_ws(' ',s.last_name,s.first_name)),g.name,count(*),sum(l.delta)
                from poker_ledger l join students s on s.id=l.student_id left join academic_groups g on g.id=s.group_id
                left join users u on u.id=s.user_id left join poker_profiles p on p.student_id=s.id
                where l.event='HAND' group by s.id,g.name,u.username,p.nickname order by sum(l.delta) desc, s.id limit 100
                """, (r,i) -> new Leader(r.getString(1),r.getString(2),r.getLong(3),r.getLong(4)));
    }
    long chatVersion(UUID table) {
        return db.queryForObject("select coalesce(max(id),0) from poker_chat where table_id=?", Long.class, table);
    }
    List<ChatMessage> chat(UUID table) {
        return db.query("select id,sent_at,seat_key,nickname,body from poker_chat where table_id=? order by id",
                (r,i) -> new ChatMessage(r.getLong(1), r.getLong(2), r.getObject(3, UUID.class),
                        r.getString(4), r.getString(5)), table);
    }
    void postChat(UUID table, long now, UUID author, String name, String text) {
        db.update("insert into poker_chat(table_id,sent_at,seat_key,nickname,body) values (?,?,?,?,?)",
                table, now, author, name, text);
        db.update("""
                delete from poker_chat where table_id=? and id < (
                    select id from poker_chat where table_id=? order by id desc offset 99 limit 1
                )
                """, table, table);
    }
    List<UUID> expired(long now) {
        return db.queryForList("select id from poker_tables where expires<=? order by expires limit 100", UUID.class, now);
    }
    private Holdem.Table readTable(String state) {
        var t = read(state, Holdem.Table.class);
        for (int i = 0; i < t.seats.size(); i++) {
            if (t.seats.get(i).slot < 0) t.seats.get(i).slot = i;
        }
        // Repair tables saved before host succession was supported.
        t.ensureHost();
        return t;
    }
    List<Holdem.Table> rooms() {
        return db.query("select state from poker_tables order by id", (r,i) -> readTable(r.getString(1)));
    }
    Holdem.Table table(UUID id, boolean lock) {
        return db.query("select state from poker_tables where id=?" + (lock ? " for update" : ""),
                (r,i) -> readTable(r.getString(1)), id).stream().findFirst().orElse(null);
    }
    void saveWithoutChangingTurn(Holdem.Table t) {
        t.ensureHost();
        db.update("update poker_tables set state=?::jsonb where id=?", write(t), t.id);
    }
    void markClosing(UUID id) {
        db.update("update poker_tables set state=jsonb_set(state,'{closing}','true') where id=?", id);
    }
    void store(Holdem.Table t, long now) {
        if (t.seats.isEmpty()) {
            db.update("delete from poker_tables where id=?", t.id);
            return;
        }
        t.ensureHost();
        t.version++; t.updated = now;
        db.update("""
                insert into poker_tables(id,state,expires) values (?,?::jsonb,?)
                on conflict(id) do update set state=excluded.state,expires=excluded.expires
                """, t.id, write(t), t.live ? t.deadline : now + 300000);
    }
    void reset(List<UUID> ids) {
        config(true);
        Set<UUID> reset = new HashSet<>(ids);
        for (var t : rooms()) {
            if (t.seats.stream().noneMatch(s -> reset.contains(s.id))) continue;
            if (t.live) throw new IllegalStateException("Дождитесь завершения активных покерных раздач перед сбросом");
            for (var seat : List.copyOf(t.seats)) if (reset.contains(seat.id)) {
                t.remove(seat);
                db.update("update poker_wallets set room=null where student_id=?", seat.id);
            }
            store(t, t.updated);
        }
        for (String table : List.of("poker_ledger", "poker_wallets"))
            db.batchUpdate("delete from " + table + " where student_id=?", ids, 500,
                    (ps, id) -> ps.setObject(1, id));
    }
}
