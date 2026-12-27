package com.arcx.ctfplatform.wrapped.service;

import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoGameCode;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CasinoGameDetailDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.CurrencySummary;
import com.arcx.ctfplatform.wrapped.dto.WrappedCasinoDto.FavoriteGame;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.CtfStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.FastestSolveDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.PromoChangesDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.RhythmDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.ScoreSwingsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.SocialStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.StubbornSolveDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.StudyStatsDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.TeacherChangesDto;
import com.arcx.ctfplatform.wrapped.dto.WrappedReportDto.WrappedQuotesDto;
import com.arcx.ctfplatform.wrapped.service.WrappedNarrativeEngine.NarrativeResult;
import org.junit.jupiter.api.Test;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

class WrappedNarrativeEngineTest {

    private final WrappedNarrativeEngine engine = new WrappedNarrativeEngine();

    @Test
    void sameStudentAndPeriodAlwaysProducesIdenticalArchetypeAndQuotes() {
        UUID studentId = UUID.fromString("11111111-2222-3333-4444-555555555555");
        RhythmDto rhythm = rhythm(50.0, 12, 6, 40);
        CtfStatsDto ctf = ctf(7, 8, 7, 87.5, 5, 2, new FastestSolveDto("Baby Web", "Web", 180), null);
        StudyStatsDto study = study(85.0, 8, 8, 5, 1, 8, 95.0);
        ScoreSwingsDto swings = swings(3, 1, 2);
        WrappedCasinoDto casino = casino(
                10,
                Map.of(
                        WrappedCasinoAggregator.UNIT_LAB, summary(20, 25, 15, 10),
                        WrappedCasinoAggregator.UNIT_CTF, summary(50, 60, 40, 20),
                        WrappedCasinoAggregator.UNIT_KT, summary(10, 12, 8, 4)
                ),
                new FavoriteGame(CasinoGameCode.ROULETTE, "Рулетка", 10),
                null,
                List.of(gameDetail(CasinoGameCode.ROULETTE, "Рулетка", 10))
        );
        SocialStatsDto social = new SocialStatsDto(4, 6, 2);

        NarrativeResult first = engine.enrich(studentId, "Осень 2026", true, rhythm, ctf, study, swings, casino, social);
        NarrativeResult second = engine.enrich(studentId, "Осень 2026", true, rhythm, ctf, study, swings, casino, social);

        assertThat(second).isEqualTo(first);
        assertThat(first.archetype()).isNotNull();
        assertThat(first.badges()).hasSizeBetween(2, 4);
        assertAllQuotesNonBlank(first.quotes());
    }

    @Test
    void highRollerWithMixedLossesAndTinyKtGain_isClassifiedAsSponsorNotWinner() {
        UUID studentId = UUID.fromString("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
        WrappedCasinoDto casino = casino(
                25,
                Map.of(
                        WrappedCasinoAggregator.UNIT_LAB, summary(30, 15, 30, -15),
                        WrappedCasinoAggregator.UNIT_CTF, summary(100, 50, 100, -50),
                        WrappedCasinoAggregator.UNIT_KT, summary(5, 5.5, 5, 0.5),
                        WrappedCasinoAggregator.UNIT_POKER_CHIPS, summary(10000, 19000, 10000, 9000)
                ),
                new FavoriteGame(CasinoGameCode.SLOTS, "Слоты", 12),
                null,
                List.of(gameDetail(CasinoGameCode.SLOTS, "Слоты", 12))
        );

        NarrativeResult result = engine.enrich(
                studentId,
                "Осень 2026",
                true,
                rhythm(10.0, 5, 2, 30),
                zeroCtf(),
                study(40.0, 2, 8, 0, 0, 2, 50.0),
                swings(0, 0, 25),
                casino,
                new SocialStatsDto(0, 0, 0)
        );

        assertThat(result.archetype().code()).isEqualTo("HIGH_ROLLER_SPONSOR");
        assertThat(result.archetype().title()).isEqualTo("Главный спонсор Додепа");
        assertAllQuotesNonBlank(result.quotes());
        assertNoToxicPhrasing(result);
    }

    @Test
    void zeroActivityStudent_getsSteadyClimberAndNonEmptyFriendlyQuotes() {
        UUID studentId = UUID.fromString("99999999-8888-7777-6666-555555555555");

        NarrativeResult result = engine.enrich(
                studentId,
                "Осень 2026",
                false,
                new RhythmDto(new int[24], null, null, null, 0.0, 0, 0, 0),
                zeroCtf(),
                study(0.0, 0, 8, 0, 0, 0, null),
                swings(0, 0, 0),
                null,
                new SocialStatsDto(0, 0, 0)
        );

        assertThat(result.archetype().code()).isEqualTo("STEADY_CLIMBER");
        assertThat(result.archetype().title()).isEqualTo("Надёжный боец");
        assertThat(result.badges()).hasSizeBetween(2, 4);
        assertThat(result.gamesWithQuotes()).isEmpty();
        assertAllQuotesNonBlank(result.quotes());
        assertNoToxicPhrasing(result);
    }

    @Test
    void zeroCasinoGamesWithIncludeCasinoTrue_getsAcademicMonkWhenAcceptedLabsGte5() {
        UUID studentId = UUID.fromString("22222222-3333-4444-5555-666666666666");
        WrappedCasinoDto emptyCasino = casino(0, Map.of(), null, null, List.of());

        NarrativeResult result = engine.enrich(
                studentId,
                "Осень 2026",
                true,
                rhythm(20.0, 10, 4, 20),
                ctf(2, 4, 2, 50.0, 1, 0, null, null),
                study(70.0, 5, 8, 2, 0, 3, 75.0),
                swings(2, 0, 0),
                emptyCasino,
                new SocialStatsDto(2, 3, 0)
        );

        assertThat(result.archetype().code()).isEqualTo("ACADEMIC_MONK");
        assertThat(result.archetype().title()).isEqualTo("Монах ведомости");
        assertThat(result.gamesWithQuotes()).isEmpty();
        assertAllQuotesNonBlank(result.quotes());

        NarrativeResult excludedCasino = engine.enrich(
                studentId,
                "Осень 2026",
                false,
                rhythm(20.0, 10, 4, 20),
                ctf(2, 4, 2, 50.0, 1, 0, null, null),
                study(70.0, 5, 8, 2, 0, 3, 75.0),
                swings(2, 0, 0),
                emptyCasino,
                new SocialStatsDto(2, 3, 0)
        );
        assertThat(excludedCasino.archetype().code()).isNotEqualTo("ACADEMIC_MONK");
    }

    @Test
    void assignsGameSpecificQuotesForAllSevenCasinoGames() {
        UUID studentId = UUID.fromString("33333333-4444-5555-6666-777777777777");
        List<CasinoGameDetailDto> allGames = Arrays.stream(CasinoGameCode.values())
                .map(code -> gameDetail(code, code.name(), 3))
                .toList();
        WrappedCasinoDto casino = casino(
                21,
                Map.of(WrappedCasinoAggregator.UNIT_CTF, summary(21, 25, 10, 15)),
                new FavoriteGame(CasinoGameCode.CRASH, "Краш", 3),
                2.5,
                allGames
        );

        NarrativeResult result = engine.enrich(
                studentId,
                "Осень 2026",
                true,
                rhythm(15.0, 8, 3, 25),
                zeroCtf(),
                study(55.0, 3, 8, 1, 0, 2, 70.0),
                swings(1, 1, 21),
                casino,
                new SocialStatsDto(1, 1, 1)
        );

        assertThat(result.gamesWithQuotes()).hasSize(7);
        assertThat(result.gamesWithQuotes())
                .extracting(CasinoGameDetailDto::code)
                .containsExactly(CasinoGameCode.values());
        assertThat(result.gamesWithQuotes())
                .extracting(CasinoGameDetailDto::quote)
                .allSatisfy(quote -> assertThat(quote).isNotBlank())
                .doesNotHaveDuplicates();
        assertNoToxicPhrasing(result);
    }

    @Test
    void prioritizesAllFourteenArchetypesInSpecOrder() {
        UUID id = UUID.fromString("44444444-5555-6666-7777-888888888888");
        WrappedCasinoDto emptyCasino = casino(0, Map.of(), null, null, List.of());
        WrappedCasinoDto highWinner = casino(
                15,
                Map.of(WrappedCasinoAggregator.UNIT_LAB, summary(10, 20, 10, 10)),
                new FavoriteGame(CasinoGameCode.CRASH, "Краш", 15),
                5.0,
                List.of(gameDetail(CasinoGameCode.CRASH, "Краш", 15))
        );
        WrappedCasinoDto crashPilot = casino(
                10,
                Map.of(WrappedCasinoAggregator.UNIT_LAB, summary(10, 10, 10, 0)),
                new FavoriteGame(CasinoGameCode.CRASH, "Краш", 10),
                3.0,
                List.of(gameDetail(CasinoGameCode.CRASH, "Краш", 10))
        );
        WrappedCasinoDto pokerOnlyHighRounds = casino(
                25,
                Map.of(WrappedCasinoAggregator.UNIT_POKER_CHIPS, summary(500, 900, 100, 800)),
                new FavoriteGame(CasinoGameCode.POKER, "Покер", 25),
                null,
                List.of(gameDetail(CasinoGameCode.POKER, "Покер", 25))
        );

        assertThat(engine.enrich(id, "P", true,
                rhythm(60, 10, 5, 30), ctf(10, 10, 10, 100, 10, 5, null, new StubbornSolveDto("X", "Pwn", 9)),
                study(100, 8, 8, 5, 3, 10, 100.0), swings(12, 2, 15), highWinner, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("HIGH_ROLLER_WINNER");

        assertThat(engine.enrich(id, "P", true,
                rhythm(60, 10, 5, 30), ctf(10, 10, 10, 100, 10, 5, null, new StubbornSolveDto("X", "Pwn", 9)),
                study(100, 8, 8, 5, 3, 10, 100.0), swings(12, 2, 10), crashPilot, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("CRASH_PILOT");

        assertThat(engine.enrich(id, "P", true,
                rhythm(45, 10, 5, 30), ctf(5, 5, 5, 100, 5, 3, null, new StubbornSolveDto("X", "Pwn", 9)),
                study(100, 8, 8, 5, 3, 10, 100.0), swings(12, 2, 0), pokerOnlyHighRounds, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("NIGHT_OWL_HACKER");

        assertThat(engine.enrich(id, "P", false,
                rhythm(10, 5, 2, 10), ctf(5, 5, 5, 100, 5, 2, null, new StubbornSolveDto("X", "Pwn", 9)),
                study(100, 8, 8, 5, 3, 10, 100.0), swings(12, 2, 0), null, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("FIRST_BLOOD_HUNTER");

        assertThat(engine.enrich(id, "P", false,
                rhythm(10, 5, 2, 10), ctf(5, 6, 5, 80.0, 4, 1, null, new StubbornSolveDto("X", "Pwn", 9)),
                study(100, 8, 8, 5, 3, 10, 100.0), swings(12, 2, 0), null, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("SNIPER");

        assertThat(engine.enrich(id, "P", false,
                rhythm(10, 5, 2, 10), ctf(2, 8, 2, 25.0, 0, 0, null, new StubbornSolveDto("X", "Pwn", 6)),
                study(100, 8, 8, 5, 3, 10, 100.0), swings(12, 2, 0), null, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("PERSISTENT_FIGHTER");

        assertThat(engine.enrich(id, "P", true,
                rhythm(10, 5, 2, 10), zeroCtf(),
                study(100, 5, 8, 5, 3, 10, 100.0), swings(12, 2, 0), emptyCasino, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("ACADEMIC_MONK");

        assertThat(engine.enrich(id, "P", false,
                rhythm(10, 5, 2, 10), zeroCtf(),
                study(100, 5, 8, 5, 3, 10, 100.0), swings(8, 2, 0), null, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("GRADE_SWING_LEGEND");

        assertThat(engine.enrich(id, "P", false,
                rhythm(10, 5, 2, 10), zeroCtf(),
                study(100, 5, 8, 5, 2, 10, 100.0), swings(2, 0, 0), null, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("QUIZ_EXCELLENT");

        assertThat(engine.enrich(id, "P", false,
                rhythm(10, 5, 2, 10), zeroCtf(),
                study(100, 5, 8, 5, 1, 4, 90.0), swings(2, 0, 0), null, new SocialStatsDto(20, 20, 2))
                .archetype().code()).isEqualTo("IRON_ATTENDANCE");

        assertThat(engine.enrich(id, "P", false,
                rhythm(10, 5, 2, 10), zeroCtf(),
                study(100, 5, 8, 5, 0, 3, 75.0), swings(2, 0, 0), null, new SocialStatsDto(0, 10, 0))
                .archetype().code()).isEqualTo("CURIOUS_EXPLORER");

        assertThat(engine.enrich(id, "P", false,
                rhythm(10, 5, 2, 10), zeroCtf(),
                study(100, 5, 8, 5, 0, 3, 75.0), swings(2, 0, 0), null, new SocialStatsDto(3, 3, 0))
                .archetype().code()).isEqualTo("TOP_SCHOLAR");

        assertThat(engine.enrich(id, "P", false,
                rhythm(10, 5, 2, 10), zeroCtf(),
                study(50, 3, 8, 4, 0, 3, 75.0), swings(2, 0, 0), null, new SocialStatsDto(3, 3, 0))
                .archetype().code()).isEqualTo("STEADY_CLIMBER");
    }

    @Test
    void handlesNullSectionsWithoutErrorsAndCapsBadgesAtFour() {
        NarrativeResult nullResult = engine.enrich(null, null, true, null, null, null, null, null, null);
        assertThat(nullResult.archetype().code()).isEqualTo("STEADY_CLIMBER");
        assertThat(nullResult.badges()).hasSizeBetween(2, 4);
        assertThat(nullResult.gamesWithQuotes()).isEmpty();
        assertAllQuotesNonBlank(nullResult.quotes());
        assertNoToxicPhrasing(nullResult);

        NarrativeResult badgeCapResult = engine.enrich(
                UUID.randomUUID(),
                "Осень 2026",
                true,
                rhythm(50.0, 15, 10, 50),
                ctf(10, 10, 10, 100.0, 10, 3, new FastestSolveDto("Fast", "Web", 120), null),
                study(95.0, 8, 8, 5, 2, 10, 100.0),
                swings(10, 3, 20),
                casino(
                        20,
                        Map.of(WrappedCasinoAggregator.UNIT_LAB, summary(20, 40, 10, 30)),
                        new FavoriteGame(CasinoGameCode.CRASH, "Краш", 10),
                        4.5,
                        List.of(
                                gameDetail(CasinoGameCode.CRASH, "Краш", 10),
                                gameDetail(CasinoGameCode.ROULETTE, "Рулетка", 5),
                                gameDetail(CasinoGameCode.DROP, "Кейсы", 5)
                        )
                ),
                new SocialStatsDto(12, 12, 3)
        );
        assertThat(badgeCapResult.badges()).hasSize(4);
    }

    @Test
    void differentPeriodsOrStudentsCanSelectFromDeterministicHashPool() {
        UUID studentId = UUID.fromString("55555555-6666-7777-8888-999999999999");
        RhythmDto rhythm = rhythm(10.0, 5, 2, 10);
        assertThat(WrappedNarrativeEngine.computeNormalizedCasinoNet(casino(
                10,
                Map.of(
                        WrappedCasinoAggregator.UNIT_LAB, summary(30, 15, 30, -15),
                        WrappedCasinoAggregator.UNIT_CTF, summary(100, 50, 100, -50),
                        WrappedCasinoAggregator.UNIT_KT, summary(5, 5.5, 5, 0.5),
                        WrappedCasinoAggregator.UNIT_POKER_CHIPS, summary(1000, 50000, 1000, 49000)
                ),
                null,
                null,
                List.of()
        ))).isLessThan(0.0);

        NarrativeResult first = engine.enrich(studentId, "Осень 2026", false, rhythm, zeroCtf(), study(50, 2, 8, 3, 0, 2, 50.0), swings(0, 0, 0), null, new SocialStatsDto(0, 0, 0));
        NarrativeResult repeated = engine.enrich(studentId, "Осень 2026", false, rhythm, zeroCtf(), study(50, 2, 8, 3, 0, 2, 50.0), swings(0, 0, 0), null, new SocialStatsDto(0, 0, 0));
        assertThat(repeated.quotes()).isEqualTo(first.quotes());
    }

    private static void assertAllQuotesNonBlank(WrappedQuotesDto quotes) {
        assertThat(quotes.intro()).isNotBlank();
        assertThat(quotes.rhythm()).isNotBlank();
        assertThat(quotes.ctf()).isNotBlank();
        assertThat(quotes.study()).isNotBlank();
        assertThat(quotes.swings()).isNotBlank();
        assertThat(quotes.casino()).isNotBlank();
        assertThat(quotes.social()).isNotBlank();
        assertThat(quotes.archetype()).isNotBlank();
        assertThat(quotes.summary()).isNotBlank();
    }

    private static void assertNoToxicPhrasing(NarrativeResult result) {
        List<String> forbidden = List.of("неудачник", "лузер", "тупой", "глупый", "дно", "позор", "стыд");
        StringBuilder allText = new StringBuilder();
        allText.append(result.archetype().title()).append(' ').append(result.archetype().description()).append(' ');
        allText.append(result.quotes().intro()).append(' ')
                .append(result.quotes().rhythm()).append(' ')
                .append(result.quotes().ctf()).append(' ')
                .append(result.quotes().study()).append(' ')
                .append(result.quotes().swings()).append(' ')
                .append(result.quotes().casino()).append(' ')
                .append(result.quotes().social()).append(' ')
                .append(result.quotes().archetype()).append(' ')
                .append(result.quotes().summary()).append(' ');
        result.gamesWithQuotes().forEach(g -> allText.append(g.quote()).append(' '));
        String lower = allText.toString().toLowerCase();
        for (String word : forbidden) {
            Pattern wholeWord = Pattern.compile("(?<!\\p{L})" + Pattern.quote(word) + "(?!\\p{L})");
            assertThat(wholeWord.matcher(lower).find())
                    .as("Unexpected toxic word '%s' in narrative text: %s", word, lower)
                    .isFalse();
        }
    }

    private static RhythmDto rhythm(double nightPercent, int activeDays, int streak, int totalEvents) {
        return new RhythmDto(new int[24], totalEvents > 0 ? 23 : null, totalEvents > 0 ? 5 : null,
                totalEvents > 0 ? "Пятница" : null, nightPercent, activeDays, streak, totalEvents);
    }

    private static CtfStatsDto zeroCtf() {
        return ctf(0, 0, 0, 0.0, 0, 0, null, null);
    }

    private static CtfStatsDto ctf(
            int uniqueSolved,
            int totalAttempts,
            int correctAttempts,
            double accuracy,
            int sniperCount,
            int firstBloods,
            FastestSolveDto fastest,
            StubbornSolveDto stubborn
    ) {
        return new CtfStatsDto(
                uniqueSolved,
                totalAttempts,
                correctAttempts,
                Math.max(0, totalAttempts - correctAttempts),
                accuracy,
                sniperCount,
                firstBloods,
                fastest,
                stubborn,
                uniqueSolved > 0 ? "Web" : null,
                List.of(),
                List.of()
        );
    }

    private static StudyStatsDto study(
            double sScore,
            int acceptedLabs,
            int labsTotal,
            Integer finalGrade,
            int perfectQuizzes,
            int presentCount,
            Double attendancePercent
    ) {
        return new StudyStatsDto(
                sScore,
                sScore / 20.0,
                null,
                finalGrade,
                acceptedLabs * 15.0,
                143.0,
                acceptedLabs,
                labsTotal,
                10.0,
                15.0,
                1,
                10,
                10.0,
                1,
                30,
                perfectQuizzes,
                perfectQuizzes > 0 ? 100.0 : 0.0,
                perfectQuizzes > 0 ? 100.0 : 0.0,
                perfectQuizzes,
                presentCount,
                0,
                0,
                attendancePercent
        );
    }

    private static ScoreSwingsDto swings(int teacherChanges, int promoCount, int casinoChanges) {
        return new ScoreSwingsDto(
                new TeacherChangesDto(teacherChanges, teacherChanges, 0, 0, 0, 0, 0, null, null),
                new PromoChangesDto(promoCount, List.of(), 0, 0, 0),
                casinoChanges,
                teacherChanges + promoCount + casinoChanges,
                List.of()
        );
    }

    private static CurrencySummary summary(double wagered, double won, double lost, double net) {
        return new CurrencySummary(wagered, won, lost, net, null, null);
    }

    private static WrappedCasinoDto casino(
            int totalRounds,
            Map<String, CurrencySummary> byCurrency,
            FavoriteGame favoriteGame,
            Double maxCrashMultiplier,
            List<CasinoGameDetailDto> breakdown
    ) {
        return new WrappedCasinoDto(
                totalRounds,
                totalRounds / 2,
                totalRounds - totalRounds / 2,
                totalRounds > 0 ? 50.0 : 0.0,
                favoriteGame,
                byCurrency,
                Map.of(),
                Map.of(),
                breakdown,
                maxCrashMultiplier,
                0,
                0,
                totalRounds,
                List.of()
        );
    }

    private static CasinoGameDetailDto gameDetail(CasinoGameCode code, String title, int rounds) {
        return new CasinoGameDetailDto(
                code,
                title,
                rounds,
                rounds / 2,
                rounds - rounds / 2,
                0,
                rounds > 0 ? 50.0 : 0.0,
                Map.of(),
                Map.of(),
                ""
        );
    }
}
