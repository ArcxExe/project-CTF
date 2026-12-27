package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoGameCode;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoGameDetailDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CurrencySummary;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.FavoriteGame;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.ArchetypeDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.CtfStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.FastestSolveDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.RhythmDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.ScoreSwingsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.SocialStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.StubbornSolveDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.StudyStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.TeacherChangesDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.WrappedBadgeDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.WrappedQuotesDto;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Deterministic narrative engine that assigns a prioritized archetype,
 * 2–4 micro-badges, slide quotes, and per-game casino quotes in a light,
 * friendly Russian humorous tone.
 */
@Service
public class WrappedNarrativeEngine {

    private static final double EPSILON = 1e-9;
    private static final double LAB_NORM = 143.0;
    private static final double KT_NORM = 100.0;
    private static final double CTF_NORM = 100.0;
    private static final int MAX_BADGES = 4;
    private static final int MIN_BADGES = 2;

    public record NarrativeResult(
            ArchetypeDto archetype,
            List<WrappedBadgeDto> badges,
            WrappedQuotesDto quotes,
            List<CasinoGameDetailDto> gamesWithQuotes
    ) {}

    private static final List<String> INTRO_ACTIVE_QUOTES = List.of(
            "Наливай чай — собрали твой семестр в одну яркую историю.",
            "Листай не спеша: здесь и твои победы, и самые весёлые повороты семестра.",
            "Заваривай что-нибудь тёплое — сейчас вспомним, как ярко прошёл этот сезон.",
            "Статистика уже всё посчитала, и нам есть чем тебя улыбнуть."
    );

    private static final List<String> INTRO_QUIET_QUOTES = List.of(
            "Каждый великий путь начинается спокойно — завари чай и взгляни на свой старт.",
            "Тишина перед большими победами тоже часть истории. Поехали смотреть!",
            "Этот семестр прошёл на лайте, зато следующий точно удивит новыми рекордами.",
            "Мы бережно собрали всё, что уже успело случиться — впереди ещё много интересного."
    );

    private static final List<String> RHYTHM_NIGHT_OWL_QUOTES = List.of(
            "Пока город спит, твоя консоль светится как маяк — настоящая ночная смена.",
            "Похоже, вдохновение приходит к тебе вместе со звёздами и тишиной.",
            "У тебя свой часовой пояс: когда другие ставят будильник, ты уже ловишь ритм.",
            "Луна, тишина и горячий чай — твой проверенный рецепт продуктивности."
    );

    private static final List<String> RHYTHM_STREAK_QUOTES = List.of(
            "Такая серия дней — мечта любого трекера привычек. Устойчивый темп!",
            "День за днём без пропусков — дисциплина, которой можно тихо позавидовать.",
            "Кажется, платформа успела стать частью твоего уютного ежедневного ритуала.",
            "Вот что значит держать ритм: спокойно, стабильно и с характером."
    );

    private static final List<String> RHYTHM_ACTIVE_QUOTES = List.of(
            "У тебя свой удобный темп — без суеты, но уверенно по графику.",
            "Календарь помнит каждый твой заход: хороший баланс между учёбой и отдыхом.",
            "По графику видно, в какие часы к тебе заглядывает муза.",
            "Ловить своё лучшее время — целое искусство, и ты его осваиваешь."
    );

    private static final List<String> RHYTHM_QUIET_QUOTES = List.of(
            "Твой график пока бережёт силы для следующего большого рывка.",
            "Режим энергосбережения включён — иногда пауза нужна даже лучшим.",
            "Чистый календарь — отличный повод выбрать свои любимые часы на следующий сезон.",
            "Похоже, ты готовишь разгон перед новым семестром."
    );

    private static final List<String> CTF_SHARP_QUOTES = List.of(
            "Флаги ещё не успевают проснуться, а ты уже сдаёшь правильный ответ.",
            "Точность на уровне хирурга: минимум лишних попыток, максимум результата.",
            "Задачи видят твой ник в списке и начинают нервно поправлять описание.",
            "Пришёл, прочитал, забрал флаг — чисто и с фирменным стилем."
    );

    private static final List<String> CTF_PERSISTENT_QUOTES = List.of(
            "Упорство — твоя суперсила: если задача не сдаётся, тем интереснее её дожать.",
            "После нескольких заходов вкус сданного флага становится только слаще.",
            "Твоё терпение заслуживает отдельного аплодисмента — ты умеешь доводить до конца.",
            "Главное не номер попытки, а победный зелёный бейдж в финале."
    );

    private static final List<String> CTF_ACTIVE_QUOTES = List.of(
            "Каждая попытка — это плюс к опыту, а каждый найденный флаг — маленькая победа.",
            "Поиски флагов шли бодро: главное, что азарт исследователя на месте.",
            "Ты уверенно чувствуешь себя в задачах — дальше будет ещё интереснее.",
            "Разведка проведена отлично, арсенал приёмов пополнен."
    );

    private static final List<String> CTF_ZERO_QUOTES = List.of(
            "В этот раз флаги спокойно отдыхали — в новом сезоне им точно не спрятаться.",
            "CTF-арена ждёт твоего первого выхода, когда будешь готов размяться.",
            "Первый флаг всегда самый запоминающийся — отличная цель на следующий старт.",
            "Даже легенды начинали с пустого списка попыток. Всё впереди!"
    );

    private static final List<String> STUDY_EXCELLENT_QUOTES = List.of(
            "Ведомость смотрит на твои цифры и одобрительно кивает.",
            "Вот так выглядит спокойная уверенность: лабы, тесты и рейтинг на высоте.",
            "С такими результатами можно смело давать друзьям советы по тайм-менеджменту.",
            "Отличная работа — весь семестр шёл как по хорошо отлаженному скрипту."
    );

    private static final List<String> STUDY_SOLID_QUOTES = List.of(
            "Крепкая база собрана: шаг за шагом, без лишней паники и с понятным прогрессом.",
            "Хороший темп по учёбе — ещё пара аккуратных шагов, и ведомость засияет.",
            "Ты уверенно держишь курс: каждая сданная работа добавляет спокойствия перед финалом.",
            "Нормальный, живой, честный прогресс — именно так и растёт опыт."
    );

    private static final List<String> STUDY_ENCOURAGING_QUOTES = List.of(
            "Любой семестр — это марафон, а не спринт. Всё, что нужно для роста, уже рядом.",
            "Даже спокойный старт открывает дорогу к крутому рывку впереди.",
            "Не переживай за цифры: главное — сохранить любопытство и двигаться в своём темпе.",
            "Новый семестр всегда даёт свежую страницу и кучу классных шансов."
    );

    private static final List<String> SWINGS_HIGH_QUOTES = List.of(
            "Ведомость за семестр прожила целый сериал — скучно точно не было!",
            "Твои баллы покатались на американских горках, зато запомнились надолго.",
            "История правок у тебя богаче, чем сюжет хорошего детектива.",
            "Цифры не стояли на месте — динамика, достойная отдельного графика."
    );

    private static final List<String> SWINGS_MODERATE_QUOTES = List.of(
            "Небольшие повороты в ведомости добавили семестру приятной интриги.",
            "Всё по классике: пара правок, немного бонусов — и картина стала только ярче.",
            "Цифры аккуратно подстраивались под твои старания по ходу сезона.",
            "Спокойная и честная динамика баллов — без лишних штормов."
    );

    private static final List<String> SWINGS_CALM_QUOTES = List.of(
            "Тишь да гладь в журнале правок — стабильность тоже крутой талант.",
            "Никаких неожиданных виражей: твоя ведомость хранила олимпийское спокойствие.",
            "График баллов ровный, как идеально выглаженная рубашка.",
            "Если и были приключения в этом семестре, то точно не в журнале правок."
    );

    private static final List<String> CASINO_DISABLED_QUOTES = List.of(
            "В этом выпуске фокус целиком на учёбе, флагах и твоих личных рекордах.",
            "Без лишних ставок — только чистая статистика семестра.",
            "Азартный уголок сегодня отдыхает, чтобы сияли твои основные достижения.",
            "Сконцентрировались на главном — твоём ритме, задачах и прогрессе."
    );

    private static final List<String> CASINO_ZERO_QUOTES = List.of(
            "Ни одного спина за семестр — железная выдержка и полное спокойствие.",
            "«Додеп» махал тебе рукой издалека, но ты уверенно прошёл мимо.",
            "Хранитель ведомости: баллы лежат ровно там, где ты их заработал.",
            "Ноль ставок, сто процентов дзена — редкая суперспособность на этой платформе."
    );

    private static final List<String> CASINO_WIN_QUOTES = List.of(
            "Удача явно добавила тебя в избранное — красивый итог в «Додепе»!",
            "Поймать плюс у казино и вовремя остановиться — звучит как легенда.",
            "Интуиция отработала на славу: цифры в плюсе и настроение тоже.",
            "Фортуна улыбнулась широко — отличный повод гордиться этим семестром."
    );

    private static final List<String> CASINO_SPONSOR_QUOTES = List.of(
            "Зато сколько эмоций, интриги и ярких историй — а камбэк уже ждёт своего часа!",
            "Баллы приходят и уходят, а легенды про смелые заходы остаются навсегда.",
            "Настроение не измеряется графиком: адреналина и веселья точно хватило на всех.",
            "Считай это взносом в фонд хорошего настроения — удача любит тех, кто возвращается."
    );

    private static final List<String> CASINO_EVEN_QUOTES = List.of(
            "Идеальный баланс: испытал азарт и остался при своих — мастерство дипломатии.",
            "Ровно в ноль — будто прокатился на карусели и получил бесплатный билет.",
            "Ничья с фортуной — тоже красивый результат, особенно когда было весело.",
            "Тот редкий случай, когда графики вверх и вниз договорились о мире."
    );

    private static final List<String> SOCIAL_HIGH_QUOTES = List.of(
            "Активный диалог — главный двигатель прогресса. И преподаватель, и ИИ это оценили!",
            "Ты не стесняешься спрашивать, а значит, разбираешься в теме по-настоящему глубоко.",
            "Вопросы, сообщения и живое общение — рядом с тобой платформа точно не скучает.",
            "Настоящий исследователь знает: хороший вопрос стоит десяти случайных догадок."
    );

    private static final List<String> SOCIAL_ACTIVE_QUOTES = List.of(
            "Приятно, когда за экраном есть живой диалог, а не только сухие таблицы.",
            "Пара вовремя заданных вопросов иногда экономит целый вечер — ты это отлично знаешь.",
            "Ты на связи с платформой, и это делает путь заметно теплее и проще.",
            "Небольшой, но тёплый социальный след — именно так и складывается уютное комьюнити."
    );

    private static final List<String> SOCIAL_QUIET_QUOTES = List.of(
            "Тихий наблюдатель — иногда лучшее решение приходит в спокойной сосредоточенности.",
            "Если появятся вопросы, и преподаватель, и ИИ-помощник всегда рядом.",
            "Соло-режим тоже классный, но мы всегда рады твоим сообщениям.",
            "Даже без лишних сообщений ты остаёшься важной частью этого семестра."
    );

    private static final List<String> SUMMARY_QUOTES = List.of(
            "Спасибо за этот семестр! Сохраняй постер на память и смело иди за новыми победами.",
            "Отличная получилась история. Дальше — больше задач, спокойных дедлайнов и тёплых моментов.",
            "Ты крутой участник этого сезона — береги свой темп и не забывай радоваться прогрессу.",
            "Итоги подведены, улыбка на месте — самое время выбрать тему постера и поделиться настроением."
    );

    private static final Map<String, List<String>> ARCHETYPE_QUOTES = Map.ofEntries(
            Map.entry("HIGH_ROLLER_WINNER", List.of(
                    "Когда ты заходишь в «Додеп», фортуна сама ставит чайник.",
                    "Умение вовремя забрать плюс — редкий талант, и у тебя он явно есть.",
                    "Твой семестр пахнет удачей, красивыми заносами и спокойной улыбкой."
            )),
            Map.entry("HIGH_ROLLER_SPONSOR", List.of(
                    "Щедрая душа и море драйва: именно такие игроки делают атмосферу незабываемой!",
                    "Баллы можно вернуть, а вот весёлые истории о смелых ставках — бесценны.",
                    "Главное в игре — эмоции и стиль, а камбэк всегда любит неожиданные выходы."
            )),
            Map.entry("CRASH_PILOT", List.of(
                    "Пока ракета набирает высоту, у тебя даже пульс не ускоряется.",
                    "Полёт по приборам, стальные нервы и отличный множитель — добро пожаловать в экипаж.",
                    "В этом семестре гравитация явно работала на тебя не с первой секунды."
            )),
            Map.entry("NIGHT_OWL_HACKER", List.of(
                    "Тёмная тема редактора и ночной кофе — твоё официальное снаряжение.",
                    "Когда город затихает, у тебя только начинается самая интересная часть дня.",
                    "Совы одобряют: лучшие идеи и правда приходят после полуночи."
            )),
            Map.entry("FIRST_BLOOD_HUNTER", List.of(
                    "Пока остальные открывают условие, ты уже приносишь первый флаг на тарелочке.",
                    "Скорость реакции впечатляет: лидерборд успевает запомнить твой почерк.",
                    "Первым быть непросто, но у тебя это получается красиво и легко."
            )),
            Map.entry("SNIPER", List.of(
                    "Один взгляд на задачу, минимум попыток — и точное попадание прямо в цель.",
                    "Не любишь лишний шум: прицелился, подумал и аккуратно забрал флаг.",
                    "Такая меткость — настоящая гордость любого CTF-состава."
            )),
            Map.entry("PERSISTENT_FIGHTER", List.of(
                    "Если дверь закрыта, ты подберёшь правильный ключ, даже если понадобится десятая попытка.",
                    "Твой характер сильнее любой упрямой задачи — и именно это приносит классные победы.",
                    "Настоящий камбэк всегда начинается со слов: «Ладно, ещё разок попробую»."
            )),
            Map.entry("ACADEMIC_MONK", List.of(
                    "Никаких спинов, только чистые лабы и внутреннее спокойствие — редкий дзен!",
                    "Ты доказал, что главная удача семестра — это вовремя закрытая работа.",
                    "Спокойствие, фокус и зелёные галочки в ведомости: идеальный рецепт сезона."
            )),
            Map.entry("GRADE_SWING_LEGEND", List.of(
                    "Твоя ведомость видела больше неожиданных поворотов, чем финал сезона.",
                    "Столько правок и движений выдержит только человек с отличным чувством юмора.",
                    "Скучно в журнале не было ни минуты — настоящая звезда динамики!"
            )),
            Map.entry("QUIZ_EXCELLENT", List.of(
                    "Сто процентов на тестах — это не случайность, а отличное понимание темы.",
                    "Вопросы в квизах уже начинают уважительно приглушать звук перед твоим стартом.",
                    "Безупречная работа: спокойно, уверенно и с красивыми сотками в статистике."
            )),
            Map.entry("IRON_ATTENDANCE", List.of(
                    "Надёжность уровня швейцарских часов: тебя всегда приятно видеть на парах.",
                    "Твоя явка вдохновляет — именно на таких людях держится ритм всей группы.",
                    "Стабильное присутствие творит чудеса: почти ничего не прошло мимо тебя."
            )),
            Map.entry("CURIOUS_EXPLORER", List.of(
                    "Задавать вопросы — значит расти быстрее всех. Отличное любопытство!",
                    "Ты умеешь копать вглубь и не останавливаться на поверхностном ответе.",
                    "Твоя любознательность заряжает даже чат — продолжай в том же духе!"
            )),
            Map.entry("TOP_SCHOLAR", List.of(
                    "Красивая пятёрка в финале — заслуженная награда за ровный и сильный семестр.",
                    "Всё сложилось в гармоничную картину: знания, темп и отличное завершение.",
                    "Такой результат приятно показать и себе, и будущему себе через год."
            )),
            Map.entry("STEADY_CLIMBER", List.of(
                    "Уверенный шаг в своём темпе — именно так покоряются длинные дистанции.",
                    "Без лишнего шума, зато с характером и запасом сил на следующий рывок.",
                    "Твоя история только набирает обороты — впереди самые яркие вершины!"
            ))
    );

    private static final Map<CasinoGameCode, List<String>> GAME_QUOTES = createGameQuotes();

    private static Map<CasinoGameCode, List<String>> createGameQuotes() {
        Map<CasinoGameCode, List<String>> map = new EnumMap<>(CasinoGameCode.class);
        map.put(CasinoGameCode.ROULETTE, List.of(
                "Шарик крутится, интрига держится — классика, которая не стареет!",
                "Красное, чёрное или загадочное зеро: за таким столом всегда весело.",
                "У каждого спина свой характер, и ты смело проверял его на прочность.",
                "Атмосфера настоящего колеса фортуны — короткий миг ожидания и яркая развязка."
        ));
        map.put(CasinoGameCode.DROP, List.of(
                "Открывать кейсы — это как распаковывать подарки, только с щепоткой адреналина.",
                "Лента дропа пролетала мимо редких призов, заставляя сердце биться чуть быстрее.",
                "Каждое открытие — маленькая лотерея и повод улыбнуться сюрпризу.",
                "Любопытство и азарт распаковки — вот зачем вообще заходят за кейсами!"
        ));
        map.put(CasinoGameCode.POKER, List.of(
                "Отдельная вселенная фишек, аккуратных блефов и спокойного взгляда за столом.",
                "В покере важны не только карты, но и выдержка — твой стол точно не скучал.",
                "Каменное лицо, расчёт шансов и пара красивых раздач в копилку воспоминаний.",
                "Фишки любят хладнокровие — приятная классика карточной стратегии."
        ));
        map.put(CasinoGameCode.CRASH, List.of(
                "Самый волнительный момент семестра: забрать сейчас или подождать ещё секунду?",
                "Кривая растёт, нервы поют — и каждая секунда тянется как целая минута.",
                "Ракета учит искусству тайминга лучше любого будильника.",
                "Любимая игра всех, кто умеет держать паузу и улыбаться на взлёте."
        ));
        map.put(CasinoGameCode.BLACKJACK, List.of(
                "Вечная дуэль с дилером: иногда хочется просто ещё одну карту для полного счастья.",
                "Двадцать одно — игра, где математика дружит с интуицией.",
                "Спокойные решения, пара смелых доборов и классический шарм карточного стола.",
                "Блэкджек умеет держать в тонусе: одно решение способно изменить всю раздачу."
        ));
        map.put(CasinoGameCode.SLOTS, List.of(
                "Яркие барабаны, ритмичный спин и надежда на ту самую красивую линию.",
                "Несколько секунд лёгкого веселья — слоты всегда умеют разрядить обстановку.",
                "Мимо мелькали бонусы и множители, создавая атмосферу маленького праздника.",
                "Простая радость нажать кнопку и посмотреть, какой узор сложится на этот раз."
        ));
        map.put(CasinoGameCode.WHEEL, List.of(
                "Колесо «Додепа» — главный генератор неожиданных поворотов этого семестра.",
                "Один оборот колеса способен подарить тему для обсуждения на всю перемену.",
                "Классический спин на удачу: весело наблюдать, как стрелка замедляется на секторе.",
                "Крутанул колесо, выдохнул и посмотрел, какой сюрприз выпадет сегодня."
        ));
        return map;
    }

    public NarrativeResult enrich(
            UUID studentId,
            String periodTitle,
            boolean includeCasino,
            RhythmDto rhythm,
            CtfStatsDto ctf,
            StudyStatsDto study,
            ScoreSwingsDto swings,
            WrappedCasinoDto casino,
            SocialStatsDto social
    ) {
        boolean casinoActive = includeCasino && casino != null;
        double normalizedCasinoNet = computeNormalizedCasinoNet(casinoActive ? casino : null);

        ArchetypeDto archetype = resolveArchetype(
                casinoActive, normalizedCasinoNet, rhythm, ctf, study, swings, casino, social
        );
        List<WrappedBadgeDto> badges = resolveBadges(
                casinoActive, normalizedCasinoNet, rhythm, ctf, study, swings, casino, social
        );
        WrappedQuotesDto quotes = buildQuotes(
                studentId, periodTitle, casinoActive, normalizedCasinoNet, archetype.code(),
                rhythm, ctf, study, swings, casino, social
        );
        List<CasinoGameDetailDto> gamesWithQuotes = enrichGameQuotes(
                studentId, periodTitle, casinoActive ? casino : null
        );

        return new NarrativeResult(archetype, badges, quotes, gamesWithQuotes);
    }

    private ArchetypeDto resolveArchetype(
            boolean casinoActive,
            double normalizedCasinoNet,
            RhythmDto rhythm,
            CtfStatsDto ctf,
            StudyStatsDto study,
            ScoreSwingsDto swings,
            WrappedCasinoDto casino,
            SocialStatsDto social
    ) {
        int totalRounds = casinoActive ? casino.totalRounds() : 0;
        FavoriteGame favoriteGame = casinoActive ? casino.favoriteGame() : null;
        Double maxCrashMultiplier = casinoActive ? casino.maxCrashMultiplier() : null;

        double nightActivityPercent = rhythm != null ? rhythm.nightActivityPercent() : 0.0;
        int uniqueSolvedCount = ctf != null ? ctf.uniqueSolvedCount() : 0;
        double accuracyPercent = ctf != null ? ctf.accuracyPercent() : 0.0;
        int firstBloodsCount = ctf != null ? ctf.firstBloodsCount() : 0;
        StubbornSolveDto stubborn = ctf != null ? ctf.mostStubbornSolve() : null;

        int acceptedLabsCount = study != null ? study.acceptedLabsCount() : 0;
        int perfectQuizzesCount = study != null ? study.perfectQuizzesCount() : 0;
        Double attendancePercent = study != null ? study.attendancePercent() : null;
        int presentCount = study != null ? study.presentCount() : 0;
        Integer finalGrade = study != null ? study.finalGrade() : null;

        int teacherTotalChanges = teacherChanges(swings);
        int aiQuestionsCount = social != null ? social.aiQuestionsCount() : 0;
        int messagesToTeacher = social != null ? social.messagesToTeacher() : 0;

        if (casinoActive && totalRounds >= 15 && normalizedCasinoNet > EPSILON) {
            return new ArchetypeDto(
                    "HIGH_ROLLER_WINNER",
                    "Хайроллер-везунчик",
                    "Любимец фортуны в «Додепе»: солидное число раундов и уверенный итоговый плюс.",
                    "🎰"
            );
        }
        if (casinoActive && totalRounds >= 20 && normalizedCasinoNet < -EPSILON) {
            return new ArchetypeDto(
                    "HIGH_ROLLER_SPONSOR",
                    "Главный спонсор Додепа",
                    "Самые яркие эмоции семестра и неиссякаемый настрой на красивый камбэк.",
                    "🎪"
            );
        }
        if (casinoActive && favoriteGame != null && favoriteGame.code() == CasinoGameCode.CRASH
                && maxCrashMultiplier != null && maxCrashMultiplier >= 3.0) {
            return new ArchetypeDto(
                    "CRASH_PILOT",
                    "Пилот ракеты",
                    "Хладнокровный капитан Краша, умеющий ловить впечатляющие множители.",
                    "🚀"
            );
        }
        if (nightActivityPercent >= 45.0 && uniqueSolvedCount >= 5) {
            return new ArchetypeDto(
                    "NIGHT_OWL_HACKER",
                    "Ночная сова",
                    "Главная часть твоих флагов и открытий рождается в уютной ночной тишине.",
                    "🦉"
            );
        }
        if (firstBloodsCount >= 2) {
            return new ArchetypeDto(
                    "FIRST_BLOOD_HUNTER",
                    "Охотник за первой кровью",
                    "Появляешься на табло раньше всех и задаёшь темп остальным участникам.",
                    "🩸"
            );
        }
        if (uniqueSolvedCount >= 5 && accuracyPercent >= 80.0) {
            return new ArchetypeDto(
                    "SNIPER",
                    "Снайпер флагов",
                    "Высокая точность и спокойный расчёт — минимум лишних попыток.",
                    "🎯"
            );
        }
        if (stubborn != null && stubborn.attemptsCount() >= 6) {
            return new ArchetypeDto(
                    "PERSISTENT_FIGHTER",
                    "Мастер камбэков",
                    "Умеешь дожимать самые упорные задачи и превращать трудности в победу.",
                    "💪"
            );
        }
        if (casinoActive && totalRounds == 0 && acceptedLabsCount >= 5) {
            return new ArchetypeDto(
                    "ACADEMIC_MONK",
                    "Монах ведомости",
                    "Ноль раундов в казино и крепкий запас сданных лабораторных — чистое спокойствие.",
                    "🧘"
            );
        }
        if (teacherTotalChanges >= 8) {
            return new ArchetypeDto(
                    "GRADE_SWING_LEGEND",
                    "Звезда правок",
                    "Твоя история изменений в ведомости достойна отдельной главы этого семестра.",
                    "🎢"
            );
        }
        if (perfectQuizzesCount >= 2) {
            return new ArchetypeDto(
                    "QUIZ_EXCELLENT",
                    "Повелитель тестов",
                    "Несколько безупречных соток в квизах — отличное владение материалом.",
                    "👑"
            );
        }
        if (attendancePercent != null && attendancePercent >= 90.0 && presentCount >= 4) {
            return new ArchetypeDto(
                    "IRON_ATTENDANCE",
                    "Железная посещаемость",
                    "Стабильное присутствие и надёжный ритм на протяжении всего семестра.",
                    "🛡️"
            );
        }
        if (aiQuestionsCount >= 10 || messagesToTeacher >= 10) {
            return new ArchetypeDto(
                    "CURIOUS_EXPLORER",
                    "Любознательный исследователь",
                    "Не боишься спрашивать и всегда докапываешься до сути каждой темы.",
                    "🔭"
            );
        }
        if (finalGrade != null && finalGrade >= 5) {
            return new ArchetypeDto(
                    "TOP_SCHOLAR",
                    "Отличник семестра",
                    "Уверенный финальный результат и достойный ориентир для всей группы.",
                    "🌟"
            );
        }
        return new ArchetypeDto(
                "STEADY_CLIMBER",
                "Надёжный боец",
                "Спокойный ход по дистанции и отличный задел для новых побед впереди.",
                "🧗"
        );
    }

    private List<WrappedBadgeDto> resolveBadges(
            boolean casinoActive,
            double normalizedCasinoNet,
            RhythmDto rhythm,
            CtfStatsDto ctf,
            StudyStatsDto study,
            ScoreSwingsDto swings,
            WrappedCasinoDto casino,
            SocialStatsDto social
    ) {
        List<WrappedBadgeDto> badges = new ArrayList<>();

        int totalEvents = rhythm != null ? rhythm.totalEventsCount() : 0;
        double nightPercent = rhythm != null ? rhythm.nightActivityPercent() : 0.0;
        int longestStreak = rhythm != null ? rhythm.longestStreakDays() : 0;

        int firstBloods = ctf != null ? ctf.firstBloodsCount() : 0;
        int uniqueSolved = ctf != null ? ctf.uniqueSolvedCount() : 0;
        double accuracy = ctf != null ? ctf.accuracyPercent() : 0.0;
        FastestSolveDto fastest = ctf != null ? ctf.fastestSolve() : null;

        int acceptedLabs = study != null ? study.acceptedLabsCount() : 0;
        int labsTotal = study != null ? study.labsTotalCount() : 0;
        int perfectQuizzes = study != null ? study.perfectQuizzesCount() : 0;
        Double attendancePercent = study != null ? study.attendancePercent() : null;
        int presentCount = study != null ? study.presentCount() : 0;

        int teacherChanges = teacherChanges(swings);
        int promoCount = social != null ? social.promoCodesRedeemed() : 0;
        if (promoCount == 0 && swings != null && swings.promoChanges() != null) {
            promoCount = swings.promoChanges().redeemedCount();
        }
        int aiQuestions = social != null ? social.aiQuestionsCount() : 0;
        int messagesToTeacher = social != null ? social.messagesToTeacher() : 0;

        if (firstBloods >= 1) {
            badges.add(new WrappedBadgeDto("FIRST_BLOOD", "Первая кровь", "🩸"));
        }
        if (fastest != null && fastest.durationSeconds() > 0 && fastest.durationSeconds() <= 300) {
            badges.add(new WrappedBadgeDto("LIGHTNING", "Молния", "⚡"));
        }
        if (uniqueSolved >= 3 && accuracy >= 80.0) {
            badges.add(new WrappedBadgeDto("SNIPER", "Меткий глаз", "🎯"));
        }
        if (casinoActive) {
            int totalRounds = casino.totalRounds();
            int gamesPlayed = casino.gamesBreakdown() != null ? casino.gamesBreakdown().size() : 0;
            if (totalRounds >= 1 && normalizedCasinoNet > EPSILON) {
                badges.add(new WrappedBadgeDto("CASINO_WINNER", "В плюсе у Додепа", "🎰"));
            }
            if (totalRounds >= 1 && gamesPlayed >= 3) {
                badges.add(new WrappedBadgeDto("CASINO_EXPLORER", "Игрок-универсал", "🎲"));
            }
            if (casino.maxCrashMultiplier() != null && casino.maxCrashMultiplier() >= 3.0) {
                badges.add(new WrappedBadgeDto("CRASH_ACE", "Ас Краша", "🚀"));
            }
            if (casino.casesOpened() >= 3) {
                badges.add(new WrappedBadgeDto("CASE_OPENER", "Охотник за дропом", "📦"));
            }
            if (totalRounds == 0 && acceptedLabs >= 1) {
                badges.add(new WrappedBadgeDto("ACADEMIC_MONK", "Только учёба", "🧘"));
            }
        }
        if (nightPercent >= 35.0 && totalEvents >= 5) {
            badges.add(new WrappedBadgeDto("NIGHT_WATCH", "Ночной дозор", "🦉"));
        }
        if (labsTotal > 0 && acceptedLabs >= labsTotal) {
            badges.add(new WrappedBadgeDto("ALL_LABS", "Все лабы", "🧪"));
        } else if (acceptedLabs >= 5) {
            badges.add(new WrappedBadgeDto("LAB_PROGRESS", "Уверенно по лабам", "⚗️"));
        }
        if (perfectQuizzes >= 1) {
            badges.add(new WrappedBadgeDto("PERFECT_QUIZ", "100% на тесте", "💯"));
        }
        if (longestStreak >= 5) {
            badges.add(new WrappedBadgeDto("STREAK", "Серия дней", "🔥"));
        }
        if (promoCount >= 1) {
            badges.add(new WrappedBadgeDto("PROMO_HUNTER", "Охотник за промокодами", "🎟️"));
        }
        if (teacherChanges >= 5) {
            badges.add(new WrappedBadgeDto("SWING_SURVIVOR", "Знаток ведомости", "🎢"));
        }
        if (aiQuestions >= 5 || messagesToTeacher >= 5) {
            badges.add(new WrappedBadgeDto("CURIOUS", "Любопытный ум", "💬"));
        }
        if (attendancePercent != null && attendancePercent >= 90.0 && presentCount >= 4) {
            badges.add(new WrappedBadgeDto("IRON_ATTEND", "Железная явка", "🛡️"));
        }

        if (badges.isEmpty()) {
            badges.add(new WrappedBadgeDto("SEASON_MEMBER", "Участник сезона", "✨"));
        }
        if (badges.size() < MIN_BADGES) {
            badges.add(new WrappedBadgeDto("FRESH_START", "Впереди победы", "🌱"));
        }

        return List.copyOf(badges.subList(0, Math.min(badges.size(), MAX_BADGES)));
    }

    private WrappedQuotesDto buildQuotes(
            UUID studentId,
            String periodTitle,
            boolean casinoActive,
            double normalizedCasinoNet,
            String archetypeCode,
            RhythmDto rhythm,
            CtfStatsDto ctf,
            StudyStatsDto study,
            ScoreSwingsDto swings,
            WrappedCasinoDto casino,
            SocialStatsDto social
    ) {
        int totalEvents = rhythm != null ? rhythm.totalEventsCount() : 0;
        double nightPercent = rhythm != null ? rhythm.nightActivityPercent() : 0.0;
        int longestStreak = rhythm != null ? rhythm.longestStreakDays() : 0;

        int uniqueSolved = ctf != null ? ctf.uniqueSolvedCount() : 0;
        int totalAttempts = ctf != null ? ctf.totalAttempts() : 0;
        int firstBloods = ctf != null ? ctf.firstBloodsCount() : 0;
        double accuracy = ctf != null ? ctf.accuracyPercent() : 0.0;
        StubbornSolveDto stubborn = ctf != null ? ctf.mostStubbornSolve() : null;

        Integer finalGrade = study != null ? study.finalGrade() : null;
        int acceptedLabs = study != null ? study.acceptedLabsCount() : 0;
        int labsTotal = study != null ? study.labsTotalCount() : 0;
        int quizzesCompleted = study != null ? study.quizzesCompleted() : 0;

        int totalSwings = swings != null ? swings.totalScoreSwingEvents() : 0;
        int aiQuestions = social != null ? social.aiQuestionsCount() : 0;
        int messagesToTeacher = social != null ? social.messagesToTeacher() : 0;
        int promoCount = social != null ? social.promoCodesRedeemed() : 0;

        String intro = pick(studentId, periodTitle, "intro",
                totalEvents > 0 ? INTRO_ACTIVE_QUOTES : INTRO_QUIET_QUOTES);

        List<String> rhythmPool;
        if (totalEvents == 0) {
            rhythmPool = RHYTHM_QUIET_QUOTES;
        } else if (nightPercent >= 45.0) {
            rhythmPool = RHYTHM_NIGHT_OWL_QUOTES;
        } else if (longestStreak >= 5) {
            rhythmPool = RHYTHM_STREAK_QUOTES;
        } else {
            rhythmPool = RHYTHM_ACTIVE_QUOTES;
        }
        String rhythmQuote = pick(studentId, periodTitle, "rhythm", rhythmPool);

        List<String> ctfPool;
        if (totalAttempts == 0 && uniqueSolved == 0) {
            ctfPool = CTF_ZERO_QUOTES;
        } else if (firstBloods >= 1 || (uniqueSolved >= 5 && accuracy >= 80.0)) {
            ctfPool = CTF_SHARP_QUOTES;
        } else if (stubborn != null && stubborn.attemptsCount() >= 5) {
            ctfPool = CTF_PERSISTENT_QUOTES;
        } else {
            ctfPool = CTF_ACTIVE_QUOTES;
        }
        String ctfQuote = pick(studentId, periodTitle, "ctf", ctfPool);

        List<String> studyPool;
        if ((finalGrade != null && finalGrade >= 5) || (labsTotal > 0 && acceptedLabs >= labsTotal)) {
            studyPool = STUDY_EXCELLENT_QUOTES;
        } else if (acceptedLabs >= 4 || quizzesCompleted >= 2) {
            studyPool = STUDY_SOLID_QUOTES;
        } else {
            studyPool = STUDY_ENCOURAGING_QUOTES;
        }
        String studyQuote = pick(studentId, periodTitle, "study", studyPool);

        List<String> swingsPool;
        if (totalSwings >= 8) {
            swingsPool = SWINGS_HIGH_QUOTES;
        } else if (totalSwings > 0) {
            swingsPool = SWINGS_MODERATE_QUOTES;
        } else {
            swingsPool = SWINGS_CALM_QUOTES;
        }
        String swingsQuote = pick(studentId, periodTitle, "swings", swingsPool);

        List<String> casinoPool;
        if (!casinoActive) {
            casinoPool = CASINO_DISABLED_QUOTES;
        } else if (casino.totalRounds() == 0) {
            casinoPool = CASINO_ZERO_QUOTES;
        } else if (normalizedCasinoNet > EPSILON) {
            casinoPool = CASINO_WIN_QUOTES;
        } else if (normalizedCasinoNet < -EPSILON) {
            casinoPool = CASINO_SPONSOR_QUOTES;
        } else {
            casinoPool = CASINO_EVEN_QUOTES;
        }
        String casinoQuote = pick(studentId, periodTitle, "casino", casinoPool);

        List<String> socialPool;
        if (aiQuestions >= 10 || messagesToTeacher >= 10) {
            socialPool = SOCIAL_HIGH_QUOTES;
        } else if (aiQuestions > 0 || messagesToTeacher > 0 || promoCount > 0) {
            socialPool = SOCIAL_ACTIVE_QUOTES;
        } else {
            socialPool = SOCIAL_QUIET_QUOTES;
        }
        String socialQuote = pick(studentId, periodTitle, "social", socialPool);

        List<String> archetypePool = ARCHETYPE_QUOTES.getOrDefault(
                archetypeCode, ARCHETYPE_QUOTES.get("STEADY_CLIMBER")
        );
        String archetypeQuote = pick(studentId, periodTitle, "archetype", archetypePool);

        String summaryQuote = pick(studentId, periodTitle, "summary", SUMMARY_QUOTES);

        return new WrappedQuotesDto(
                intro,
                rhythmQuote,
                ctfQuote,
                studyQuote,
                swingsQuote,
                casinoQuote,
                socialQuote,
                archetypeQuote,
                summaryQuote
        );
    }

    private List<CasinoGameDetailDto> enrichGameQuotes(
            UUID studentId,
            String periodTitle,
            WrappedCasinoDto casino
    ) {
        if (casino == null || casino.gamesBreakdown() == null || casino.gamesBreakdown().isEmpty()) {
            return List.of();
        }
        List<CasinoGameDetailDto> enriched = new ArrayList<>(casino.gamesBreakdown().size());
        for (CasinoGameDetailDto game : casino.gamesBreakdown()) {
            if (game == null) {
                continue;
            }
            CasinoGameCode code = game.code();
            List<String> pool = code != null
                    ? GAME_QUOTES.getOrDefault(code, CASINO_EVEN_QUOTES)
                    : CASINO_EVEN_QUOTES;
            String slot = code != null ? "casino.game." + code.name() : "casino.game.UNKNOWN";
            String quote = pick(studentId, periodTitle, slot, pool);
            enriched.add(new CasinoGameDetailDto(
                    game.code(),
                    game.title(),
                    game.roundsCount(),
                    game.winsCount(),
                    game.lossesCount(),
                    game.pushesCount(),
                    game.winRatePercent(),
                    game.byCurrency(),
                    game.highlights(),
                    quote
            ));
        }
        return List.copyOf(enriched);
    }

    /**
     * Computes normalized casino balance strictly across rating currencies (LAB, KT, CTF).
     * POKER_CHIPS is deliberately excluded.
     */
    static double computeNormalizedCasinoNet(WrappedCasinoDto casino) {
        if (casino == null || casino.byCurrency() == null || casino.byCurrency().isEmpty()) {
            return 0.0;
        }
        double netLab = currencyNet(casino.byCurrency(), WrappedCasinoAggregator.UNIT_LAB);
        double netKt = currencyNet(casino.byCurrency(), WrappedCasinoAggregator.UNIT_KT);
        double netCtf = currencyNet(casino.byCurrency(), WrappedCasinoAggregator.UNIT_CTF);
        return (netLab / LAB_NORM) + (netKt / KT_NORM) + (netCtf / CTF_NORM);
    }

    private static double currencyNet(Map<String, CurrencySummary> byCurrency, String unit) {
        CurrencySummary summary = byCurrency.get(unit);
        return summary != null ? summary.net() : 0.0;
    }

    private static int teacherChanges(ScoreSwingsDto swings) {
        if (swings == null) {
            return 0;
        }
        TeacherChangesDto teacher = swings.teacherChanges();
        return teacher != null ? teacher.totalChanges() : 0;
    }

    private static String pick(UUID studentId, String periodTitle, String slot, List<String> variants) {
        String idPart = studentId != null ? studentId.toString() : "anonymous";
        String periodPart = periodTitle != null ? periodTitle : "";
        String key = idPart + ":" + periodPart + ":" + slot;
        int index = Math.floorMod(sha256Int(key), variants.size());
        return variants.get(index);
    }

    static int sha256Int(String key) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(key.getBytes(StandardCharsets.UTF_8));
            return ((digest[0] & 0xFF) << 24)
                    | ((digest[1] & 0xFF) << 16)
                    | ((digest[2] & 0xFF) << 8)
                    | (digest[3] & 0xFF);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 algorithm is unavailable", e);
        }
    }
}
