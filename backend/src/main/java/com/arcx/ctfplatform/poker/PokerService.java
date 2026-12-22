package com.arcx.ctfplatform.poker;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.service.LotteryService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.*;

import static com.arcx.ctfplatform.poker.Holdem.*;
import static com.arcx.ctfplatform.poker.PokerStore.*;

@Service
@RequiredArgsConstructor
@Transactional
public class PokerService {
    private final PokerStore store;
    private final LotteryService scores;
    private final TimeProvider time;
    private final PasswordEncoder passwords;
    private final PokerProfiles profiles;

    enum Move { CREATE, JOIN, LEAVE, KICK, REBUY, READY, FOLD, CHECK, CALL, RAISE, ALL_IN }
    record Command(@NotNull Move move, UUID id, long version, long amount, int capacity, boolean practice,
                   boolean groupOnly, Integer hand, Boolean ready, String password, UUID targetKey) {
        Command(Move move, UUID id, long version, long amount, int capacity, boolean practice, boolean groupOnly,
                Integer hand, Boolean ready, String password) {
            this(move, id, version, amount, capacity, practice, groupOnly, hand, ready, password, null);
        }
        Command(Move move, UUID id, long version, long amount, int capacity, boolean practice, boolean groupOnly) {
            this(move, id, version, amount, capacity, practice, groupOnly, null, null, null);
        }
    }
    record Change(long revision, @Valid @NotNull Settings settings) {}
    record ChatPost(@NotBlank @Size(max = 300) String text) {}
    record TablePassword(@NotBlank @Size(max = 72) String password) {}
    record Room(UUID id, String title, boolean practice, boolean groupOnly, int blind, int seconds,
                int count, int capacity, boolean live, long version, boolean locked) {
        Room(Table t) {
            this(t.id, t.title, t.practice, t.groupId != null, t.blind, t.seconds, t.seats.size(), t.capacity, t.live,
                    t.version, t.passwordHash != null);
        }
    }
    record Player(String name, long stack, long bet, long paid, long won, boolean ready, boolean folded,
                  boolean leaving, String last, int bank, List<Integer> cards, String rank, int awardIndex, int slot,
                  boolean dealt, UUID profileKey, boolean canKick, boolean kickPending, boolean host) {}
    private record HandRecord(UUID tableId, String title, int hand, List<Integer> board, List<String> log,
                              int slot, List<Integer> cards, String rank, List<String> actions, boolean folded,
                              long start, long paid, long won, long end, boolean winner) {}
    record Play(Room room, List<Player> players, int me, int dealer, int turn, long deadline, int hand,
                String street, List<Integer> board, long pot, long call, long minimum, long maximum,
                boolean mayRaise, boolean closing, List<String> log, Combination combination,
                List<Award> awards, long rebuyMax, long chatVersion) {}
    record Access(boolean enabled, boolean seated, long balance) {}
    record State(Access access, boolean practiceOnly, boolean grouped, int blind, int seconds,
                 long serverTime, long version, List<Room> rooms, Play play, Rates rates) {}
    record Admin(Config config, List<Group> groups, List<Room> rooms, List<HistoryPlayer> historyStudents,
                 List<AccessStudent> students) {}

    long now() { return time.now().toEpochMilli(); }
    public void reset(List<UUID> ids) { if (!ids.isEmpty()) store.reset(ids); }

    Admin admin() {
        var config = store.config(false);
        var students = store.accessStudents();
        // Don't send obsolete overrides for students removed from the roster.
        config.settings().studentRules().keySet().retainAll(
                students.stream().map(AccessStudent::id).collect(java.util.stream.Collectors.toSet()));
        return new Admin(config, store.groups(), store.rooms().stream().map(Room::new).toList(),
                store.historyPlayers(), students);
    }
    void configure(UUID actor, Change change) {
        var old = store.config(true);
        Settings next = change.settings();
        if (old.revision() != change.revision) throw new IllegalStateException("Настройки изменились. Обновите страницу");
        if (next.blind() % 2 != 0) throw new IllegalArgumentException("Большой блайнд должен быть чётным");
        if (!store.groups().stream().map(Group::id).toList().containsAll(next.groups()))
            throw new IllegalArgumentException("Группа не найдена");
        Map<UUID, UUID> roster = new HashMap<>();
        for (var student : store.accessStudents()) roster.put(student.id(), student.groupId());
        if (!roster.keySet().containsAll(next.studentRules().keySet()))
            throw new IllegalArgumentException("Список студентов изменился. Обновите страницу");
        store.configure(actor, next);
        // The exclusive config lock excludes moves. A personal ban must not force a fold or close the table.
        for (var t : store.rooms()) {
            if (!next.enabled() || (!t.practice && next.practiceOnly())) {
                t.closing = true;
                if (t.live) store.markClosing(t.id);
                else { release(t); store.store(t, now()); }
                continue;
            }
            boolean changed = t.closing;
            t.closing = false;
            for (Seat seat : List.copyOf(t.seats)) {
                boolean denied = !next.allows(seat.id, roster.get(seat.id));
                if (t.live && seat.dealt()) {
                    changed |= seat.accessRevoked != denied;
                    seat.accessRevoked = denied;
                } else if (denied) {
                    detach(t, seat);
                    changed = true;
                }
            }
            if (!changed) continue;
            if (t.live) store.saveWithoutChangingTurn(t);
            else {
                long now = now();
                boolean start = t.readyToStart();
                if (start) t.start(now);
                finish(t, start, now);
            }
        }
    }

    private boolean visible(Table t, Student s, Settings cfg) {
        return !t.closing && (t.practice || !cfg.practiceOnly()) && cfg.allows(s.getId(), s.getGroupId())
                && (t.groupId == null || t.groupId.equals(s.getGroupId()));
    }
    private String rankName(Table t, Seat seat) {
        return t.showdown && !seat.folded && !seat.cards.isEmpty() ? RANKS.get(t.value(seat) / 759375) : "";
    }
    private long rebuyMax(Table t, Seat own, long balance) {
        if (t.live && own.dealt() || t.closing || own.stack >= t.blind) return 0;
        long cap = t.blind * 100L;
        return Math.max(0, (t.practice ? cap : Math.min(cap, balance)) - own.stack);
    }
    // A seat key is only meaningful at this table. No student IDs in public responses.
    private UUID profileKey(Table t, Seat s) {
        // A rejoin gets a fresh key. Keep profile lookup stable for older tables.
        if (s.seatKey != null) return s.seatKey;
        return UUID.nameUUIDFromBytes((t.id + ":" + s.id).getBytes(StandardCharsets.UTF_8));
    }

    private boolean canKick(Table t, Seat actor, Seat target) {
        return actor.id.equals(t.creatorId) && !t.closing && !actor.leaving && !actor.accessRevoked
                && actor != target && !target.leaving && !target.kickPending;
    }

    PokerProfiles.Profile profile(Authentication auth, PokerProfiles.Edit edit) {
        var cfg = store.config(false).settings();
        var student = scores.resolveEligibleStudentWithLock(auth);
        if (!cfg.allows(student.getId(), student.getGroupId())) throw new IllegalStateException("Покер закрыт");
        var id = student.getId();
        if (edit != null) {
            if (store.account(id, true).room() != null)
                throw new IllegalStateException("Выйдите из-за стола для изменения профиля");
            profiles.save(id, edit);
        }
        return profiles.find(List.of(id)).get(id);
    }

    Map<UUID, PokerProfiles.PublicProfile> tableProfiles(Authentication auth) {
        var cfg = store.config(false).settings();
        var student = scores.resolveEligibleStudentWithLock(auth);
        if (!cfg.allows(student.getId(), student.getGroupId())) throw new IllegalStateException("Покер закрыт");
        UUID id = student.getId(), room = store.account(id,false).room();
        var table = room == null ? null : store.table(room,false);
        if (table == null || table.find(id) == null) throw new IllegalStateException("Вы не за столом");
        var rows = profiles.find(table.seats.stream().map(s -> s.id).toList());
        Map<UUID, PokerProfiles.PublicProfile> result = new HashMap<>();
        for (Seat seat : table.seats) {
            var row = rows.get(seat.id);
            if (row != null) result.put(profileKey(table, seat), new PokerProfiles.PublicProfile(row.avatar(), row.stats()));
        }
        return result;
    }

    List<ChatMessage> chat(Authentication auth, UUID tableId, ChatPost post) {
        var cfg = store.config(false).settings();
        var student = scores.resolveEligibleStudentWithLock(auth);
        // Serialize posts with departures and expiry without touching the hand version or deadline.
        var table = store.table(tableId, true);
        Seat seat = table == null ? null : table.find(student.getId());
        if (seat == null || seat.leaving || seat.accessRevoked || !visible(table, student, cfg))
            throw new IllegalStateException("Чат доступен только игрокам за столом");
        if (post != null) {
            String text = post.text().strip();
            if (text.isBlank() || text.length() > 300 || text.chars().anyMatch(Character::isISOControl))
                throw new IllegalArgumentException("Введите сообщение до 300 символов");
            store.postChat(table.id, now(), profileKey(table, seat), seat.name, text);
        }
        return store.chat(table.id);
    }

    private Play play(Table t, Seat own, long balance) {
        var players = t.seats.stream().map(s -> new Player(s.name, s.stack, s.bet, s.paid, s.won, s.ready, s.folded,
                s.leaving, s.last, s.bank, s == own || t.showdown && !s.folded ? s.cards : List.of(),
                rankName(t, s), s.awardIndex, s.slot, s.dealt(), profileKey(t,s), canKick(t, own, s),
                s.kickPending && (s == own || own.id.equals(t.creatorId)), s.id.equals(t.creatorId))).toList();
        return new Play(new Room(t), players, t.seats.indexOf(own), t.dealer, t.turn, t.deadline, t.hand,
                STREETS.get(t.street), t.board, t.seats.stream().mapToLong(s -> s.paid).sum(),
                t.call(own), t.minimum(), own.stack + own.bet, t.mayRaise(own), t.closing || own.accessRevoked, t.log,
                own.folded ? null : combination(t.board, own.cards), t.awards, rebuyMax(t, own, balance),
                store.chatVersion(t.id));
    }
    Access access(Authentication auth) {
        var cfg = store.config(false).settings();
        var s = scores.resolveEligibleStudentWithLock(auth);
        var a = store.account(s.getId(), false);
        return new Access(cfg.allows(s.getId(), s.getGroupId()), a.room() != null, a.wallet().balance());
    }
    State state(Authentication auth) {
        var cfg = store.config(false).settings();
        var s = scores.resolveEligibleStudentWithLock(auth);
        var a = store.account(s.getId(), false);
        Table t = a.room() == null ? null : store.table(a.room(), false);
        Seat seat = t == null ? null : t.find(s.getId());
        var access = new Access(cfg.allows(s.getId(), s.getGroupId()), seat != null, a.wallet().balance());
        var rooms = seat == null && access.enabled() ? store.rooms().stream().filter(r -> visible(r, s, cfg))
                .map(Room::new).toList() : List.<Room>of();
        return new State(access, cfg.practiceOnly(), s.getGroupId() != null, cfg.blind(), cfg.seconds(), now(),
                a.wallet().version, rooms, seat == null ? null : play(t, seat, access.balance()),
                access.enabled() && seat == null ? new Rates(cfg.ctf(), cfg.lab(), cfg.kt()) : null);
    }

    List<Item> history(Authentication auth, int page) {
        var s = scores.resolveEligibleStudentWithLock(auth);
        return store.history(s.getId(), Math.max(0, page));
    }
    List<RatePoint> rateHistory(Authentication auth) {
        if (!access(auth).enabled()) throw new IllegalStateException("Покер закрыт");
        return store.rateHistory();
    }

    List<Leader> leaders(Authentication auth) {
        if (!access(auth).enabled()) throw new IllegalStateException("Покер закрыт");
        return store.leaders();
    }

    private boolean validPassword(String password) {
        return password != null && !password.isBlank() && password.codePointCount(0,password.length()) >= 4
                && password.getBytes(StandardCharsets.UTF_8).length <= 72;
    }

    private void requirePrivateHost(Table table, Student student, Settings cfg) {
        Seat seat = table == null ? null : table.find(student.getId());
        if (seat == null || table.passwordHash == null || !seat.id.equals(table.creatorId)
                || seat.leaving || seat.kickPending || seat.accessRevoked || !visible(table, student, cfg))
            throw new IllegalStateException("Сменить пароль может только владелец приватного стола");
    }

    void changePassword(Authentication auth, UUID id, String password) {
        var cfg = store.config(false).settings();
        var student = scores.resolveEligibleStudentWithLock(auth);
        requirePrivateHost(store.table(id, false), student, cfg);
        if (!validPassword(password))
            throw new IllegalArgumentException("Пароль должен содержать от 4 символов и не более 72 байт");
        // Hash outside the table lock, then recheck ownership on the latest hand.
        String hash = passwords.encode(password);
        var table = store.table(id, true);
        requirePrivateHost(table, student, cfg);
        table.passwordHash = hash;
        store.saveWithoutChangingTurn(table);
    }

    // Verify before locking and reject a join if the host changed the password meanwhile.
    private Table joinTarget(UUID id, Student student, Settings cfg, String password) {
        Table preview = store.table(id, false);
        if (preview == null || !visible(preview, student, cfg) || preview.seats.size() >= preview.capacity)
            throw new IllegalStateException("Стол недоступен");
        if (preview.passwordHash != null && (!validPassword(password) || !passwords.matches(password, preview.passwordHash)))
            throw new IllegalArgumentException("Неверный пароль стола");
        var locked = store.table(id, true);
        if (locked == null || !Objects.equals(locked.passwordHash, preview.passwordHash))
            throw new IllegalStateException("Стол недоступен");
        return locked;
    }

    void command(Authentication auth, Command c) {
        var cfg = store.config(false).settings();
        Student s = scores.resolveEligibleStudentWithLock(auth);
        boolean create = c.move == Move.CREATE;
        boolean join = c.move == Move.JOIN;
        Table t = create ? new Table() : c.id == null ? null
                : join ? joinTarget(c.id, s, cfg, c.password) : store.table(c.id, true);
        // Ready clicks by different players can legitimately share the same lobby snapshot.
        boolean sameHandReady = t != null && !t.live && c.move == Move.READY && c.ready != null
                && Objects.equals(c.hand, t.hand) && c.version < t.version;
        if (t == null || (!create && !join && t.version != c.version && !sameHandReady))
            throw new IllegalStateException("Стол изменился. Проверьте состояние игры");
        long now = now();
        if (create || c.move == Move.JOIN) {
            var account = store.account(s.getId(), true);
            if (account.room() != null) throw new IllegalStateException("Вы уже за столом");
            if (create) {
                if (c.capacity < 2 || c.capacity > 6 || c.groupOnly && s.getGroupId() == null
                        || account.wallet().version != c.version)
                    throw new IllegalArgumentException("Проверьте параметры стола и баланс");
                t.capacity = c.capacity; t.practice = c.practice; t.groupId = c.groupOnly ? s.getGroupId() : null;
                t.blind = cfg.blind(); t.seconds = cfg.seconds(); t.title = "Стол " + t.id.toString().substring(0, 5).toUpperCase(Locale.ROOT);
            }
            if (!visible(t, s, cfg) || t.seats.size() >= t.capacity)
                throw new IllegalStateException("Стол недоступен");
            if (create && c.password != null) {
                if (!validPassword(c.password))
                    throw new IllegalArgumentException("Пароль должен содержать от 4 символов и не более 72 байт");
                t.passwordHash = passwords.encode(c.password);
            }
            if (c.amount < t.blind * 20L || c.amount > t.blind * 100L || !t.practice && c.amount > account.wallet().balance())
                throw new IllegalArgumentException("Проверьте баланс и сумму входа (20–100 больших блайндов)");
            String name = profiles.find(List.of(s.getId())).get(s.getId()).displayName();
            t.sit(new Seat(s.getId(), name, c.amount));
            // A waiting seat has no cards or blinds. Preserve the active player's action version.
            if (t.live) store.saveWithoutChangingTurn(t);
            else store.store(t, now);
            store.save(s.getId(), account.wallet(), t.id);
            return;
        }
        Seat own = t.find(s.getId());
        if (own == null) throw new IllegalStateException("Вы не за столом");
        boolean live = t.live;
        boolean myTurn = live && t.seats.get(t.turn) == own;
        int hand = t.hand;
        switch (c.move) {
            case REBUY -> {
                if (live && own.dealt() || !visible(t, s, cfg) || own.stack >= t.blind)
                    throw new IllegalStateException("Пополнение недоступно");
                var account = store.account(s.getId(), true);
                if (!t.id.equals(account.room()) || c.amount < t.blind - own.stack
                        || c.amount > rebuyMax(t, own, account.wallet().balance()))
                    throw new IllegalArgumentException("Проверьте сумму пополнения и остаток фишек");
                // The wallet includes the stack. Only the net result of each hand changes the wallet.
                own.stack += c.amount;
            }
            case READY -> {
                if (live || !visible(t, s, cfg)) throw new IllegalStateException("Стол недоступен");
                if (own.stack < t.blind) throw new IllegalStateException("Сначала пополните фишки за столом");
                own.ready = c.ready == null ? !own.ready : c.ready;
            }
            case KICK -> {
                Seat target = t.seats.stream().filter(seat -> profileKey(t, seat).equals(c.targetKey))
                        .findFirst().orElseThrow(() -> new IllegalStateException("Игрок уже покинул стол"));
                if (!canKick(t, own, target) || !visible(t, s, cfg))
                    throw new IllegalStateException("Нельзя выгнать этого игрока");
                // Never force a fold or invalidate the current player's pending action.
                if (live && target.dealt()) target.kickPending = true;
                else detach(t, target);
            }
            case LEAVE -> {
                if (live && own.dealt()) {
                    own.leaving = true;
                    if (myTurn) { t.deadline = now; t.timeout(now); }
                } else detach(t, own);
            }
            default -> {
                if (!live || now >= t.deadline || own.leaving) throw new IllegalStateException("Время хода истекло");
                t.act(own.id, Action.valueOf(c.move.name()), c.amount, now);
            }
        }
        if (c.move != Move.LEAVE) t.confirmHost(own);
        // Seat management must not invalidate another player's pending action.
        if (live && (c.move == Move.KICK || c.move == Move.REBUY || c.move == Move.LEAVE && !myTurn)) {
            store.saveWithoutChangingTurn(t);
            return;
        }
        if ((c.move == Move.READY || c.move == Move.LEAVE || c.move == Move.KICK) && t.readyToStart()) t.start(now);
        finish(t, live || t.hand != hand, now);
    }

    private void detach(Table t, Seat s) {
        t.remove(s);
        var account = store.account(s.id, true);
        store.save(s.id, account.wallet(), null);
    }
    private void release(Table t) {
        for (Seat s : List.copyOf(t.seats)) detach(t, s);
    }
    // The stack is reserved by exclusive table membership. Only settle its net change, once per hand.
    private void finish(Table t, boolean started, long now) {
        while (t.live && t.deadline <= now) t.timeout(now);
        if (started && !t.live) {
            for (Seat seat : List.copyOf(t.seats)) {
                if (!seat.dealt()) {
                    if (t.closing) detach(t, seat);
                    continue;
                }
                var a = store.account(seat.id, true);
                if (!t.id.equals(a.room())) throw new IllegalStateException("Место не найдено");
                var w = a.wallet();
                long net = seat.stack - seat.start;
                if (!t.practice) w.settle(net);
                var combo = combination(t.board, seat.cards);
                store.log(seat.id, t.practice ? "PRACTICE" : "HAND", net, w,
                        new HandRecord(t.id, t.title, t.hand, t.board, t.log, seat.slot, seat.cards,
                                combo == null ? "" : combo.rank(), seat.actions, seat.folded,
                                seat.start, seat.paid, seat.won, seat.stack, seat.awardIndex >= 0));
                if (seat.leaving || seat.accessRevoked || seat.kickPending || t.closing) t.remove(seat);
                store.save(seat.id, w, t.find(seat.id) == null ? null : t.id);
            }
        }
        store.store(t, now);
    }

    void expire(UUID id) {
        store.config(false);
        var t = store.table(id, true);
        long now = now();
        if (t == null) return;
        if (t.live && t.deadline <= now) finish(t, true, now);
        else if (!t.live && t.updated + 300000 <= now) { release(t); store.store(t, now); }
    }
}
