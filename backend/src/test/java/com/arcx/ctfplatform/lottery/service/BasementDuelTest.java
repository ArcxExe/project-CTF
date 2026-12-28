package com.arcx.ctfplatform.lottery.service;

import com.arcx.ctfplatform.common.time.TimeProvider;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class BasementDuelTest {
    private final BasementDuel.State state = new BasementDuel.State();
    private final Random fixed = new Random() {
        @Override public int nextInt(int bound) { return 0; }
    };

    private List<DuelService.Frame> play(String action) {
        return new BasementDuel(state, fixed).play(action);
    }

    private void setup(String... items) {
        state.round = 3;
        state.turn = "player";
        state.player = new BasementDuel.Fighter(5, List.of(items));
        state.keeper = new BasementDuel.Fighter(5, List.of());
        load("live", "blank", "live");
    }

    private void load(String... shells) {
        state.drum = new ArrayList<>(List.of(shells));
        state.memory = new ArrayList<>(Collections.nCopies(shells.length, null));
    }

    @ParameterizedTest
    @ValueSource(ints = {1, 2, 3})
    void startsAtOneAndCannotAdvanceAfterDefeat(int lost) {
        for (int round = 1; round <= lost; round++) {
            var frames = play(round == 1 ? "start" : "next");
            int hp = new int[]{2, 4, 5}[round - 1];
            assertThat(state.player.hp()).isEqualTo(hp);
            assertThat(state.keeper).isEqualTo(state.player);
            assertThat(state.player.kit()).hasSize(2 * (round - 1));
            assertThat(frames.get(frames.size() - 2).ms()).isEqualTo(3500);
            assertThatThrownBy(() -> play("next")).isInstanceOf(ResponseStatusException.class);
            for (int i = 0; i < hp; i++) {
                assertThat(play("self").getLast().turn()).isEqualTo("player");
                play(round == lost ? "self" : "opponent");
            }
        }
        assertThat(state.player.hp()).isZero();
        assertThat(state.victory()).isFalse();
        assertThatThrownBy(() -> play("next")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> play("opponent")).isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void finishesThreeRoundsAndAwardsExactlyOnceOnRetry() throws Exception {
        var db = mock(JdbcTemplate.class);
        var json = new ObjectMapper();
        var user = UUID.randomUUID();
        var themes = mock(DodepThemeService.class);
        var service = new DuelService(db, json, new TimeProvider(Clock.systemUTC()), themes);
        var saved = new AtomicReference<String>();
        when(db.queryForList(anyString(), eq(String.class), eq(user))).thenAnswer(i -> List.of(saved.get()));
        when(db.update(contains("INSERT INTO dodep_duels"), eq(user), anyString())).thenAnswer(i -> {
            saved.set(i.getArgument(2));
            return 1;
        });
        for (int round = 1; round <= 3; round++) {
            play(round == 1 ? "start" : "next");
            while (state.keeper.hp() > 0) {
                play("self");
                if (round == 3 && state.keeper.hp() == 1) break;
                play("opponent");
                assertThat(state.victory()).isFalse();
            }
        }
        var cursor = UUID.randomUUID();
        var before = new DuelService.Session(state, 0, null, "self", new DuelService.Reply(cursor, List.of()));
        saved.set(json.writeValueAsString(before));
        var result = service.play(user, cursor, "opponent");
        assertThat(result.frames()).extracting(f -> f.phase().get("kind")).containsExactly("aim","eject","health","end");
        assertThat(result.frames().getLast().keeper().hp()).isZero();
        assertThat(service.play(user, cursor, "opponent")).isEqualTo(result);
        assertThatThrownBy(() -> service.play(user, cursor, "self")).isInstanceOf(ResponseStatusException.class);
        verify(themes).awardNight(user);
    }

    @Test
    void magnetReloadsAndLimitsInventory() {
        setup(Collections.nCopies(8, "magnet").toArray(String[]::new));
        load("live");
        var frames = play("0");
        assertThat(frames.getFirst().phase()).containsEntry("slot", 0).containsEntry("damage", 0);
        assertThat(frames.get(1).phase()).containsEntry("kind","deal");
        assertThat(state.player.kit()).hasSize(8);
        assertThat(state.drum).contains("live","blank");
    }

    @Test
    void chargeAppliesOnceAndDamageIsCappedByRemainingLives() {
        setup("coil", "coil");
        play("0");
        assertThatThrownBy(() -> play("0")).isInstanceOf(ResponseStatusException.class);
        var hit = play("opponent").get(1);
        assertThat(hit.keeper().hp()).isEqualTo(3);
        assertThat(hit.phase()).containsEntry("charged",true).containsEntry("damage",2);
        setup("coil");
        load("blank","live");
        play("0");
        play("self");
        assertThat(state.charged).isFalse();
        setup("coil");
        state.player = new BasementDuel.Fighter(1, List.of("coil"));
        play("0");
        assertThat(play("self").get(1).phase()).containsEntry("damage",1);
    }

    @Test
    void cuffsSurviveRetainedTurnAndSkipOnce() {
        setup("cuffs","cuffs");
        load("blank","blank","live");
        play("0");
        assertThatThrownBy(() -> play("0")).isInstanceOf(ResponseStatusException.class);
        play("self");
        assertThat(state.cuffed).isEqualTo("keeper");
        assertThat(play("opponent").get(2).phase()).containsEntry("kind","skip");
        assertThat(state.cuffed).isNull();
        assertThat(state.turn).isEqualTo("player");
    }

    @Test
    void dealerCuffsShowDamageBeforeSkipAndGiveDealerReload() {
        setup();
        load("blank","live");
        state.keeper = new BasementDuel.Fighter(5, List.of("cuffs","coil"));
        var frames = play("opponent");
        assertThat(frames.get(3).phase()).containsEntry("item","cuffs");
        assertThat(frames.get(8).phase()).containsEntry("actor","keeper").containsEntry("damage",2);
        assertThat(frames.get(9).phase()).containsEntry("kind","health");
        assertThat(frames.get(10).phase()).containsEntry("kind","skip");
        assertThat(frames.get(11).turn()).isEqualTo("keeper");
    }

    @Test
    void energyChecksBothHealthLimitsAndSlot() {
        setup("energy");
        assertThatThrownBy(() -> play("0")).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> play("7")).isInstanceOf(ResponseStatusException.class);
        state.player = new BasementDuel.Fighter(2, List.of("energy"));
        assertThatThrownBy(() -> play("0")).isInstanceOf(ResponseStatusException.class);
        state.round = 2;
        play("0");
        assertThat(state.player.hp()).isEqualTo(3);
        state.keeper = new BasementDuel.Fighter(3, List.of("energy"));
        load("blank","live");
        assertThat(play("opponent").get(3).keeper().hp()).isEqualTo(4);
    }

    @Test
    void readingsArePrivateAndRadioRequiresFutureShell() {
        setup("scope","radio","radio");
        assertThat(play("0").getFirst().phase()).containsEntry("position",0).containsEntry("reading","live");
        assertThat(play("0").getFirst().phase()).containsEntry("position",1).containsEntry("reading","blank");
        assertThat(state.memory).containsOnlyNulls();
        load("live");
        assertThat(play("0").getFirst().phase()).doesNotContainKeys("position","reading");
    }

    @Test
    void dealerUsesOnlyPublicCountsAndPrivateReadings() {
        setup();
        state.turn = "keeper";
        var duel = new BasementDuel(state, fixed);
        String first = duel.dealerChoice();
        load("blank","live","live");
        assertThat(duel.dealerChoice()).isEqualTo(first);
        state.memory.set(0, "blank");
        assertThat(duel.dealerChoice()).isEqualTo("self");
        setup();
        load("blank","live","blank");
        state.keeper = new BasementDuel.Fighter(5, List.of("radio"));
        var read = play("opponent").get(3);
        assertThat(read.phase()).containsEntry("item","radio").doesNotContainKeys("reading","position");
        assertThat(state.memory).containsExactly("blank");
    }

    @Test
    void corruptedSessionReturnsConflictSoPlayerCanRestart() {
        var db = mock(JdbcTemplate.class);
        var user = UUID.randomUUID();
        var service = new DuelService(db, new ObjectMapper(), new TimeProvider(Clock.systemUTC()),
                mock(DodepThemeService.class));
        when(db.queryForList(anyString(), eq(String.class), eq(user))).thenReturn(List.of("{not-valid-json"));
        assertThatThrownBy(() -> service.play(user, UUID.randomUUID(), "self"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));
    }
}
