package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.academic.entity.Student;
import com.arcx.ctfplatform.common.time.TimeProvider;
import com.arcx.ctfplatform.lottery.dto.DropDto.*;
import com.arcx.ctfplatform.lottery.dto.StudentLotteryBalancesDto;
import com.arcx.ctfplatform.lottery.entity.*;
import com.arcx.ctfplatform.lottery.repository.*;
import com.arcx.ctfplatform.modifiers.entity.ScoreAdjustment;
import com.arcx.ctfplatform.modifiers.repository.ScoreAdjustmentRepository;
import com.arcx.ctfplatform.students.repository.lab.LabScoreRepository;
import com.arcx.ctfplatform.users.entity.User;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.util.*;

import static com.arcx.ctfplatform.lottery.dto.DropDto.Prize.*;
import static com.arcx.ctfplatform.lottery.entity.LotteryStakeSource.*;

@Service
@RequiredArgsConstructor
@Transactional
public class DropService {
    private final LotteryService lottery;
    private final DropArtwork artwork;
    private final ScoreAdjustmentRepository adjustments;
    private final LabScoreRepository labScores;
    private final BlackjackRoundRepository blackjack;
    private final CrashRoundRepository flights;
    private final LotterySpinRepository wheel;
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final TimeProvider clock;
    private final SecureRandom random = new SecureRandom();

    private <T> List<T> read(String data, Class<T[]> type) {
        try { return List.of(json.readValue(data,type)); }
        catch (JsonProcessingException e) { throw new IllegalStateException("Не удалось загрузить кейсы", e); }
    }

    private <T> T decode(String data, Class<T> type) {
        if (data == null) return null;
        try { return json.readValue(data,type); }
        catch (JsonProcessingException e) { throw new IllegalStateException("Не удалось загрузить настройки кейсов",e); }
    }

    private String encode(Object data) {
        if (data == null) return null;
        try { return json.writeValueAsString(data); }
        catch (JsonProcessingException e) { throw new IllegalStateException("Не удалось сохранить настройки кейсов",e); }
    }

    @Transactional(readOnly = true)
    public Roster roster() {
        return new Roster(db.query("select id,name from academic_groups order by name",
                        (r,i)-> new Group(r.getObject(1,UUID.class),r.getString(2))),
                db.query("""
                        select s.id,concat_ws(' ',s.last_name,s.first_name,s.middle_name),s.group_id,u.username
                        from students s left join users u on u.id=s.user_id order by 2,u.username,s.id
                        """,(r,i)-> new Member(r.getObject(1,UUID.class),r.getString(2),r.getObject(3,UUID.class),r.getString(4))));
    }

    private static boolean allowed(Config cfg, Student student) {
        return cfg.enabled() && cfg.policy().allows(student.getId(),student.getGroupId());
    }

    private Config readConfig(boolean lock) {
        String sql = "select revision,enabled,cases,policy from ctf_drop_config where id=1" + (lock ? " for share" : "");
        return db.queryForObject(sql,
                (r,i) -> new Config(r.getInt(1),r.getBoolean(2),read(r.getString(3),Box[].class),decode(r.getString(4),Policy.class)));
    }

    @Transactional(readOnly = true)
    public Config config() {
        return readConfig(false);
    }

    // A deleted student or group must not make every subsequent settings save fail.
    @Transactional(readOnly = true)
    public Config adminConfig() {
        var cfg = config();
        var p = cfg.policy();
        if (p.groups().isEmpty() && p.studentRules().isEmpty()) return cfg;
        var roster = roster();
        var groups = new HashSet<>(p.groups());
        var students = new HashMap<>(p.studentRules());
        groups.retainAll(roster.groups().stream().map(Group::id).toList());
        students.keySet().retainAll(new HashSet<>(roster.students().stream().map(Member::id).toList()));
        return new Config(cfg.revision(),cfg.enabled(),cfg.cases(),new Policy(p.mode(),groups,students));
    }

    public Config configure(User actor, Config next) {
        Set<UUID> ids = new HashSet<>();
        Set<String> names = new HashSet<>();
        for (var box : next.cases()) {
            if (!ids.add(box.id()) || !names.add(box.title().strip().toLowerCase(Locale.ROOT)))
                throw new IllegalArgumentException("У каждого кейса должно быть уникальное название");
            int cap = switch (box.source()) { case LAB -> 143; case KT -> 400; case CTF -> 100000; };
            if (box.price().signum() <= 0 || box.price().compareTo(BigDecimal.valueOf(cap)) > 0
                    || box.price().stripTrailingZeros().scale() > (box.source() == CTF ? 0 : 2))
                throw new IllegalArgumentException("Проверьте цену кейса «" + box.title() + "»");
            long total = 0;
            for (var entry : box.odds().entrySet()) {
                if (entry.getKey().points() || entry.getValue() <= 0)
                    throw new IllegalArgumentException("Проверьте тип и шанс награды");
                total += entry.getValue();
            }
            for (var reward : box.points()) {
                var amount = reward.amount().stripTrailingZeros();
                if (!reward.prize().points() || reward.weight() <= 0 || amount.signum() <= 0
                        || amount.compareTo(BigDecimal.valueOf(100000)) > 0
                        || amount.scale() > (reward.prize().category()==CTF ? 0 : 2))
                    throw new IllegalArgumentException("Проверьте количество баллов и шанс награды");
                total += reward.weight();
            }
            if (total != 10000)
                throw new IllegalArgumentException("Сумма шансов в кейсе «" + box.title() + "» должна быть 100%");
        }
        // Serialize artwork changes with the catalog, including deletions and replacements.
        int revision = db.queryForObject("select revision from ctf_drop_config where id=1 for update",Integer.class);
        if (revision != next.revision()) throw new IllegalStateException("Настройки изменились. Обновите страницу");
        // Older clients may still be editing a catalog without a policy. Never clear restrictions implicitly.
        var policy = next.policy() != null ? next.policy() : adminConfig().policy();
        if (!policy.groups().isEmpty() || !policy.studentRules().isEmpty()) {
            var roster = roster();
            var groups = new HashSet<>(roster.groups().stream().map(Group::id).toList());
            var members = new HashSet<>(roster.students().stream().map(Member::id).toList());
            if (!groups.containsAll(policy.groups()) || !members.containsAll(policy.studentRules().keySet()))
                throw new IllegalArgumentException("Список групп или студентов изменился. Обновите страницу");
        }
        String data = encode(artwork.save(next.cases()));
        String rules = encode(policy);
        db.update("update ctf_drop_config set enabled=?,cases=?::jsonb,policy=?::jsonb,revision=revision+1 where id=1",
                next.enabled(),data,rules);
        lottery.logAdminAudit(actor,"DROP_CONFIG","CTF-drop","enabled=" + next.enabled() + ", policy=" + rules + ", cases=" + data);
        return config();
    }

    @Transactional(readOnly = true)
    public Optional<IconSource> iconSource(UUID imageId) {
        if (readConfig(false).cases().stream().noneMatch(b -> b.usesIcon(imageId))) return Optional.empty();
        return artwork.iconSource(imageId);
    }

    @Transactional(readOnly = true)
    public Optional<Artwork> artwork(Authentication auth, UUID imageId) {
        if (auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_STUDENT"))) {
            var student = lottery.resolveEligibleStudent(auth);
            var cfg = readConfig(false);
            boolean access = allowed(cfg,student);
            boolean visible = access && cfg.cases().stream().anyMatch(b -> b.active() &&
                    (b.usesIcon(imageId) || b.appearance()!=null && imageId.equals(b.appearance().imageId())));
            if (!visible) {
                // A previously won image may survive deletion of its case, including pending choices.
                boolean historical = Boolean.TRUE.equals(db.queryForObject("""
                        select exists(select 1 from ctf_drop_openings where icon is not null and icon->>'imageId'=?
                        and (student_id=? and (? or pending) or ? and id>(select feed_after_id from ctf_drop_config where id=1)))
                        """,Boolean.class,imageId.toString(),student.getId(),access,access));
                return historical ? artwork.findIcon(imageId) : Optional.empty();
            }
        }
        return artwork.find(imageId).or(()->artwork.findIcon(imageId));
    }

    @Transactional(readOnly = true)
    public Access access(Authentication auth) {
        var student = lottery.resolveEligibleStudent(auth);
        return db.queryForObject("""
                select enabled, exists(select 1 from ctf_drop_openings where student_id=? and pending), revision, policy
                from ctf_drop_config where id=1
                """,(r,i) -> new Access(r.getBoolean(1) && decode(r.getString(4),Policy.class).allows(student.getId(),student.getGroupId()),r.getBoolean(2),r.getInt(3)),student.getId());
    }

    @Transactional(readOnly = true)
    public Feed feed(Authentication auth) {
        var access = access(auth);
        if (!access.enabled()) return new Feed(false,access.revision(),List.of());
        // Show the drawn item only, independently of the eventual score change.
        var wins = db.query("""
                select d.id,d.title,d.theme,d.prize,u.username,d.amount,d.icon
                from ctf_drop_openings d join students s on s.id=d.student_id join users u on u.id=s.user_id
                where d.id > (select feed_after_id from ctf_drop_config where id=1)
                order by d.id desc limit 20
                """,(r,i) -> new Win(r.getLong(1),r.getString(2),Theme.valueOf(r.getString(3)),
                Prize.valueOf(r.getString(4)),r.getString(5),r.getBigDecimal(6),decode(r.getString(7),Icon.class)));
        return new Feed(true,access.revision(),wins);
    }

    public void clearFeed(User actor) {
        // Wait for current purchases (which hold a shared config lock) before taking the cutoff.
        db.queryForObject("select id from ctf_drop_config where id=1 for update",Integer.class);
        db.update("""
                update ctf_drop_config set feed_after_id = greatest(feed_after_id,
                    coalesce((select max(id) from ctf_drop_openings), 0)) where id=1
                """);
        lottery.logAdminAudit(actor,"DROP_CLEAR_FEED","CTF-drop","Очищена публичная лента");
    }

    private List<Result> history(UUID student) {
        return db.query("""
                select id,opened_at,title,theme,source,source_slot,price,prize,target,pending,lost,gained,old_grade,new_grade,batch_id,amount,allocations,charges,icon
                from ctf_drop_openings where student_id=? order by id desc limit 30
                """,(r,i) -> new Result(r.getLong(1),r.getTimestamp(2).toInstant(),r.getString(3),Theme.valueOf(r.getString(4)),
                LotteryStakeSource.valueOf(r.getString(5)),r.getObject(6,Integer.class),r.getBigDecimal(7),
                Prize.valueOf(r.getString(8)),r.getObject(9,Integer.class),r.getBoolean(10),r.getBigDecimal(11),
                r.getBigDecimal(12),r.getObject(13,Integer.class),r.getObject(14,Integer.class),r.getObject(15,UUID.class),
                r.getBigDecimal(16),read(r.getString(17),Allocation[].class),read(r.getString(18),Charge[].class),decode(r.getString(19),Icon.class)),student);
    }

    private String blocked(UUID id) {
        if (blackjack.existsByStudentIdAndFinishedAtIsNull(id)) return "Завершите раздачу в блэкджеке";
        if (blackjack.existsByStudentIdAndRemainingGreaterThan(id, BigDecimal.ZERO)) return "Распределите выигрыш в блэкджеке";
        if (flights.existsByStudentIdAndFinishedAtIsNull(id)) return "Завершите полёт в «Ракете»";
        if (wheel.findFirstByStudentIdAndStatusOrderByCreatedAtDesc(id,LotterySpinStatus.PENDING_TARGET).isPresent())
            return "Примените результат колеса";
        return null;
    }

    @Transactional(readOnly = true)
    public State state(Authentication auth) {
        var student = lottery.resolveEligibleStudent(auth);
        return snapshot(student, readConfig(false));
    }

    private State snapshot(Student student, Config cfg) {
        boolean access = allowed(cfg,student);
        var visible = new Config(cfg.revision(),access,
                access ? cfg.cases().stream().filter(Box::active).toList() : List.of());
        var rows = history(student.getId());
        if (!access) {
            if (rows.stream().noneMatch(Result::pending)) return new State(visible,null,List.of(),null);
            rows = rows.stream().filter(Result::pending).toList();
        }
        return new State(visible,lottery.buildBalances(student),rows,blocked(student.getId()));
    }

    record Draw(Prize prize, BigDecimal amount, Icon icon) {}

    static Draw draw(Box box,int ticket) {
        for (var prize : Prize.values()) {
            if ((ticket -= box.odds().getOrDefault(prize,0)) < 0) return new Draw(prize,null,box.icons().get(prize));
        }
        for (var reward : box.points()) {
            if ((ticket -= reward.weight()) < 0) return new Draw(reward.prize(),reward.amount(),reward.icon());
        }
        throw new IllegalStateException("Проверьте шансы кейса");
    }

    private static boolean eligible(Prize prize, StudentLotteryBalancesDto b, int slot) {
        var score = RoundScores.balance(prize.category(),slot,b);
        if (!prize.maximum() && !prize.credit()) return score.current().signum() > 0;
        return score.current().compareTo(score.max()) < 0 ||
                (prize == LAB_MAX && !b.labs().get(slot - 1).accepted());
    }

    private static boolean hasTarget(Prize prize, StudentLotteryBalancesDto b) {
        int count = prize.category() == LAB ? b.labs().size() : b.kts().size();
        for (int slot = 1; slot <= count; slot++) if (eligible(prize,b,slot)) return true;
        return false;
    }

    // Resolve choices in draw order. A previous choice can fill or empty the last available work.
    private void advance(Student student) {
        var pending = db.query("select id,prize from ctf_drop_openings where student_id=? and pending order by id",
                (r,i) -> Map.entry(r.getLong(1),Prize.valueOf(r.getString(2))),student.getId());
        if (pending.isEmpty()) return;
        var balances = lottery.buildBalances(student);
        for (var item : pending) {
            if (hasTarget(item.getValue(),balances)) break;
            db.update("update ctf_drop_openings set pending=false where id=?",item.getKey());
        }
    }

    private void adjustCtf(Student student, UUID competition, int delta, String title) {
        if (delta != 0) adjustments.save(ScoreAdjustment.builder().studentId(student.getId()).competitionId(competition)
                .points(delta).reason("CTF-drop · "+title).build());
    }

    private List<List<Charge>> pay(Student student, UUID competition, Box box, Open request,
                                   StudentLotteryBalancesDto balances) {
        var cost = box.price().multiply(BigDecimal.valueOf(request.count()));
        if (box.source() == CTF) {
            if (request.slot()!=null || !request.funding().isEmpty())
                throw new IllegalArgumentException("Кейс оплачивается только баллами CTF");
            if (balances.ctf() < cost.intValueExact()) throw new IllegalArgumentException("Недостаточно баллов для открытия");
            adjustCtf(student,competition,-cost.intValueExact(),box.title());
            return Collections.nCopies(request.count(),List.of());
        }

        // The case determines the category. Clients submit only the selected order and balances they confirmed.
        Map<Integer,BigDecimal> remaining = new LinkedHashMap<>();
        if (request.slot()!=null) {
            if (!request.funding().isEmpty()) throw new IllegalArgumentException("Укажите один способ оплаты");
            remaining.put(request.slot(),RoundScores.balance(box.source(),request.slot(),balances).current());
        } else {
            for (var work : request.funding()) {
                var current = RoundScores.balance(box.source(),work.slot(),balances).current();
                if (current.signum()<=0 || current.compareTo(work.balance())!=0)
                    throw new IllegalStateException("Баллы изменились. Проверьте выбранные работы заново");
                if (remaining.put(work.slot(),current)!=null)
                    throw new IllegalArgumentException("Работа выбрана дважды");
            }
        }
        if (remaining.values().stream().reduce(BigDecimal.ZERO,BigDecimal::add).compareTo(cost)<0)
            throw new IllegalArgumentException("Недостаточно баллов для открытия");

        // Preserve each case's exact share in history, but debit each work only once for the batch.
        List<List<Charge>> receipts = new ArrayList<>();
        for (int i=0;i<request.count();i++) {
            List<Charge> charges = new ArrayList<>();
            var due = box.price();
            for (var work : remaining.entrySet()) {
                var amount = work.getValue().min(due);
                if (amount.signum()<=0) continue;
                charges.add(new Charge(work.getKey(),amount));
                work.setValue(work.getValue().subtract(amount));
                due = due.subtract(amount);
                if (due.signum()==0) break;
            }
            receipts.add(charges);
        }
        var manual = box.source()==LAB && remaining.size()>1
                ? labScores.findByStudentId(student.getId()).filter(s -> s.isManualScoreOverride()).orElse(null) : null;
        int original = manual == null ? 0 : manual.getScore();
        for (var work : remaining.entrySet()) {
            int slot = work.getKey();
            if (work.getValue().compareTo(RoundScores.balance(box.source(),slot,balances).current())==0) continue;
            double left = work.getValue().doubleValue();
            if (box.source()==LAB) lottery.applyLabMutation(student,slot,left,true,
                    com.arcx.ctfplatform.students.entity.lab.LabHistorySource.DROP,
                    "Оплата кейса «" + box.title() + "» (CTF-drop)");
            else lottery.applyKtMutation(student,slot,left);
        }
        // A manually overridden total stores integers. Round the batch once, not each fractional debit.
        if (manual!=null) manual.setScore(Math.max(0,(int)Math.round(original-cost.doubleValue())));
        return receipts;
    }

    public State open(Authentication auth, Open request) {
        var student = lottery.resolveEligibleStudentWithLock(auth);
        var id = student.getId();
        var cfg = readConfig(true);
        if (!allowed(cfg,student)) throw new IllegalStateException("Кейсы отключены преподавателем");
        if (!cfg.revision().equals(request.revision())) throw new IllegalStateException("Условия изменились. Баллы не списаны");
        var box = cfg.cases().stream().filter(b -> b.active() && b.id().equals(request.id())).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Кейс недоступен"));
        var rows = history(id);
        Result latest = rows.isEmpty() ? null : rows.getFirst();
        if (rows.stream().anyMatch(Result::pending)) throw new IllegalStateException("Сначала выберите работу для предыдущего кейса");
        if (!Objects.equals(request.previous(),latest == null ? null : latest.id()))
            throw new IllegalStateException("Результат изменился. Обновите страницу");
        String reason = blocked(id);
        if (reason != null) throw new IllegalStateException(reason);
        var ctx = lottery.computeCtfContext(student);
        var balances = lottery.buildBalances(student,ctx);
        if (request.count()<1 || request.count()>6) throw new IllegalArgumentException("Выберите от 1 до 6 кейсов");
        var receipts = pay(student,ctx.activeCompId(),box,request,balances);

        UUID batch = UUID.randomUUID();
        for (int i=0; i<request.count(); i++) {
            var item = draw(box,random.nextInt(10000));
            var prize = item.prize();
            Integer previous = student.getExamScore();
            BigDecimal lost = BigDecimal.ZERO;
            BigDecimal gained = BigDecimal.ZERO;
            if (prize.grade() > 0) {
                if (box.replaceGrade() || previous == null || previous < prize.grade()) student.setExamScore(prize.grade());
            } else if (prize.category() == CTF) {
                int amount = item.amount().intValueExact();
                int change = prize.credit() ? amount : -Math.min(amount,Math.max(0,lottery.computeCtfContext(student).ctfScore()));
                adjustCtf(student,ctx.activeCompId(),change,box.title());
                gained = BigDecimal.valueOf(Math.max(0,change));
                lost = BigDecimal.valueOf(Math.max(0,-change));
            } else if (!prize.choice()) {
                lost = resetScores(student,lottery.buildBalances(student),prize,null,box.title());
            }
            var charges = receipts.get(i);
            String receipt;
            try { receipt = json.writeValueAsString(charges); }
            catch (JsonProcessingException e) { throw new IllegalStateException("Не удалось записать оплату",e); }
            Long opening = db.queryForObject("""
                    insert into ctf_drop_openings(student_id,opened_at,box_id,title,theme,source,source_slot,price,
                    prize,pending,lost,old_grade,new_grade,revision,batch_id,amount,gained,charges,icon)
                    values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?::jsonb) returning id
                    """,Long.class,id,Timestamp.from(clock.now()),box.id(),box.title(),box.theme().name(),box.source().name(),
                    charges.size()==1 ? charges.getFirst().slot() : null,box.price(),prize.name(),prize.choice(),
                    lost,previous,student.getExamScore(),cfg.revision(),batch,item.amount(),gained,receipt,encode(item.icon()));
            lottery.logStudentAudit(student,"DROP_OPEN","CTF-drop:"+opening,
                    "batch="+batch+", box="+box.id()+", cost="+box.price()+" "+box.source()+", prize="+prize
                            +", amount="+item.amount()+", lost="+lost+", gained="+gained+", charges="+receipt);
        }
        advance(student);
        lottery.broadcastLeaderboardUpdate();
        return snapshot(student,cfg);
    }

    private BigDecimal resetScores(Student student, StudentLotteryBalancesDto b, Prize prize, Integer slot, String boxTitle) {
        BigDecimal lost = BigDecimal.ZERO;
        if (prize == LAB_ALL || prize == BOTH_ALL || prize == LAB_ONE) {
            for (var lab : b.labs()) {
                if (slot != null && slot != lab.slot() || lab.current() <= 0 && !lab.accepted()) continue;
                lottery.applyLabMutation(student,lab.slot(),0,true,
                        com.arcx.ctfplatform.students.entity.lab.LabHistorySource.DROP,
                        "Обнуление ЛР из кейса «" + boxTitle + "» (CTF-drop)");
                lost = lost.add(BigDecimal.valueOf(lab.current()));
            }
            if (slot == null) labScores.findByStudentId(student.getId()).filter(s -> s.isManualScoreOverride())
                    .ifPresent(s -> s.setScore(0));
        }
        if (prize == KT_ALL || prize == BOTH_ALL || prize == KT_ONE) {
            for (var kt : b.kts()) {
                if (slot != null && slot != kt.slot() || kt.current() <= 0) continue;
                lottery.applyKtMutation(student,kt.slot(),0);
                lost = lost.add(BigDecimal.valueOf(kt.current()));
            }
        }
        return lost;
    }

    public State choose(Authentication auth, Choice request) {
        var student = lottery.resolveEligibleStudentWithLock(auth);
        var pending = history(student.getId()).stream().filter(Result::pending).min(Comparator.comparingLong(Result::id))
                .orElseThrow(() -> new IllegalStateException("Выбор уже сделан или недоступен"));
        if (pending.id() != request.id()) throw new IllegalStateException("Выберите работу для текущего предмета");
        var prize = pending.prize();
        var applied = pending.lost().add(pending.gained());
        if (applied.compareTo(Objects.requireNonNullElse(request.applied(),BigDecimal.ZERO)) != 0)
            throw new IllegalStateException("Баллы уже распределены. Обновите результат");
        String reason = blocked(student.getId());
        if (reason != null) throw new IllegalStateException(reason);
        var b = lottery.buildBalances(student);
        Integer target = null;
        BigDecimal lost = pending.lost();
        BigDecimal gained = pending.gained();
        BigDecimal delta = BigDecimal.ZERO;
        if (hasTarget(prize,b)) {
            target = request.slot();
            if (!eligible(prize,b,target))
                throw new IllegalArgumentException((prize.maximum() || prize.credit()) ? "Уже выставлен максимум" : "Выберите работу с баллами");
            var score = RoundScores.balance(prize.category(),target,b);
            if (prize.points()) {
                var left = pending.amount().subtract(applied);
                delta = prize.credit() ? left.min(score.max().subtract(score.current())) : left.min(score.current()).negate();
                double next = score.current().add(delta).doubleValue();
                if (prize.category()==LAB) lottery.applyLabMutation(student,target,next,!prize.credit(),
                        com.arcx.ctfplatform.students.entity.lab.LabHistorySource.DROP,
                        "Приз кейса «" + pending.title() + "» (CTF-drop)");
                else lottery.applyKtMutation(student,target,next);
                if (prize.credit()) gained = gained.add(delta);
                else lost = lost.subtract(delta);
            } else if (prize.maximum()) {
                gained = score.max().subtract(score.current());
                if (prize == LAB_MAX) lottery.awardFullLabCredit(student,target,
                        com.arcx.ctfplatform.students.entity.lab.LabHistorySource.DROP,
                        "Полный зачёт из кейса «" + pending.title() + "» (CTF-drop)");
                else lottery.applyKtMutation(student,target,score.max().doubleValue());
            } else {
                lost = resetScores(student,b,prize,target,pending.title());
            }
        }
        boolean more = target != null && prize.points() && gained.add(lost).compareTo(pending.amount()) < 0;
        db.update("""
                update ctf_drop_openings set pending=?,target=?,lost=?,gained=?,
                allocations=allocations || case when ? then jsonb_build_array(jsonb_build_object('slot',?::integer,'delta',?::numeric))
                    else '[]'::jsonb end where id=? and student_id=?
                """,more,target,lost,gained,delta.signum()!=0,target,delta,request.id(),student.getId());
        advance(student);
        lottery.logStudentAudit(student,"DROP_CHOOSE","CTF-drop:"+request.id(),"slot="+target+", lost="+lost+", gained="+gained);
        lottery.broadcastLeaderboardUpdate();
        return snapshot(student,readConfig(true));
    }

    public void clear(List<UUID> ids) {
        if (!ids.isEmpty()) new NamedParameterJdbcTemplate(db).update(
                "delete from ctf_drop_openings where student_id in (:ids)", Map.of("ids",ids));
    }
}
