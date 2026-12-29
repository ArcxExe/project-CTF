package com.arcx.ctfplatform.lottery.service;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.random.RandomGenerator;

/** Runs from one player decision to the next. Only frames are sent to the browser. */
final class BasementDuel {
    static final List<String> ITEMS = List.of("scope", "magnet", "radio", "coil", "energy", "cuffs");
    private static final int[] LIVES = {2, 4, 5};
    private static final String PLAYER = "player", KEEPER = "keeper";

    record Fighter(int hp, List<String> kit) {
        Fighter { kit = List.copyOf(kit); }
    }

    // This state is private to the server. Never include it in an API response.
    static final class State {
        public int round;
        public Fighter player, keeper;
        public String turn, cuffed;
        public boolean charged;
        public List<String> drum = new ArrayList<>();
        public List<String> memory = new ArrayList<>();

        boolean finished() { return player.hp == 0 || keeper.hp == 0; }
        boolean victory() { return round == 3 && keeper.hp == 0 && player.hp > 0; }
    }

    private final State state;
    private final RandomGenerator random;
    private final List<DuelService.Frame> frames = new ArrayList<>();

    BasementDuel(State state, RandomGenerator random) {
        this.state = state;
        this.random = random;
    }

    List<DuelService.Frame> play(String action) {
        if (state.round == 0 || state.finished()) {
            if (state.round == 0 ? !"start".equals(action) :
                    !"next".equals(action) || state.player.hp == 0 || state.round >= 3) throw invalid();
            state.round++;
            state.player = state.keeper = new Fighter(LIVES[state.round - 1], List.of());
            state.charged = false;
            state.cuffed = null;
            reload(PLAYER);
        } else {
            if (!PLAYER.equals(state.turn)) throw invalid();
            move(action);
        }
        while (!state.finished() && KEEPER.equals(state.turn)) {
            frame(1650, Map.of("kind", "turn"));
            move(dealerChoice());
        }
        frame(0, Map.of("kind", state.finished() ? "end" : "turn"));
        return frames;
    }

    private void frame(int ms, Map<String, Object> phase) {
        frames.add(new DuelService.Frame(state.round, state.turn, state.player, state.keeper,
                state.charged, state.cuffed, ms, phase));
    }

    private Fighter deal(Fighter fighter) {
        var kit = new ArrayList<>(fighter.kit);
        int count = Math.min(8 - kit.size(), 2 * (state.round - 1));
        for (int i = 0; i < count; i++) kit.add(ITEMS.get(random.nextInt(ITEMS.size())));
        return new Fighter(fighter.hp, kit);
    }

    private void reload(String first) {
        state.turn = first;
        int size = 2 + random.nextInt(7);
        int live = 1 + random.nextInt(size - 1);
        state.memory = new ArrayList<>(Collections.nCopies(size, null));
        state.drum = new ArrayList<>(Collections.nCopies(size, "blank"));
        for (int i = 0; i < live; i++) state.drum.set(i, "live");
        for (int i = size - 1; i > 0; i--) Collections.swap(state.drum, i, random.nextInt(i + 1));
        if (state.round > 1) {
            int player = state.player.kit.size(), keeper = state.keeper.kit.size();
            state.player = deal(state.player);
            state.keeper = deal(state.keeper);
            frame(950, Map.of("kind", "deal", "player", player, "keeper", keeper));
        }
        frame(3500, Map.of("kind", "show", "live", live, "size", size));
    }

    private Fighter actor() { return PLAYER.equals(state.turn) ? state.player : state.keeper; }
    private String other() { return PLAYER.equals(state.turn) ? KEEPER : PLAYER; }

    private void update(String side, Fighter fighter) {
        if (PLAYER.equals(side)) state.player = fighter;
        else state.keeper = fighter;
    }

    private boolean canHeal() {
        int hp = actor().hp;
        return hp < LIVES[state.round - 1] && (state.round < 3 || hp > 2);
    }

    private void move(String action) {
        if ("self".equals(action) || "opponent".equals(action)) {
            frame(1200, Map.of("kind", "aim", "target", action));
            eject("self".equals(action) ? state.turn : other(), -1);
            return;
        }
        if (action.length() != 1) throw invalid();
        int slot = action.charAt(0) - '0';
        var kit = new ArrayList<>(actor().kit);
        if (slot < 0 || slot >= kit.size()) throw invalid();
        String item = kit.remove(slot);
        if (("cuffs".equals(item) && state.cuffed != null) || ("coil".equals(item) && state.charged)
                || ("energy".equals(item) && !canHeal())) throw invalid();
        update(state.turn, new Fighter(actor().hp + ("energy".equals(item) ? 1 : 0), kit));
        int duration = 1050;
        switch (item) {
            case "magnet" -> { eject(null, slot); return; }
            case "coil" -> state.charged = true;
            case "cuffs" -> { state.cuffed = other(); duration = 1900; }
            case "scope", "radio" -> {
                boolean scope = "scope".equals(item);
                if (PLAYER.equals(state.turn)) duration = scope ? 2000 : 2500;
                if (scope || state.drum.size() > 1) {
                    int position = scope ? 0 : 1 + random.nextInt(state.drum.size() - 1);
                    String reading = state.drum.get(position);
                    if (PLAYER.equals(state.turn)) {
                        frame(duration, Map.of("kind", "use", "item", item, "slot", slot,
                                "position", position, "reading", reading));
                        return;
                    }
                    state.memory.set(position, reading);
                }
            }
        }
        frame(duration, Map.of("kind", "use", "item", item, "slot", slot));
    }

    private void eject(String target, int slot) {
        String actor = state.turn;
        String shell = state.drum.removeFirst();
        state.memory.removeFirst();
        boolean charged = state.charged;
        if (target == null) {
            frame(1500, Map.of("kind", "eject", "actor", actor, "slot", slot, "shell", shell,
                    "damage", 0, "charged", charged));
        } else {
            state.charged = false;
            var victim = PLAYER.equals(target) ? state.player : state.keeper;
            int damage = "live".equals(shell) ? Math.min(victim.hp, charged ? 2 : 1) : 0;
            update(target, new Fighter(victim.hp - damage, victim.kit));
            if (damage > 0 || !actor.equals(target)) state.turn = other();
            frame(1500, Map.of("kind", "eject", "actor", actor, "target", target, "shell", shell,
                    "damage", damage, "charged", charged));
            if (damage > 0) frame(1650, Map.of("kind", "health", "target", target, "damage", damage));
        }
        if (state.finished()) return;
        boolean empty = state.drum.isEmpty();
        if (state.turn.equals(state.cuffed) || (empty && PLAYER.equals(state.cuffed))) {
            frame(1250, Map.of("kind", "skip", "target", state.cuffed));
            state.turn = PLAYER.equals(state.cuffed) ? KEEPER : PLAYER;
            state.cuffed = null;
            if (empty) reload(state.turn);
        } else if (empty) reload(PLAYER);
    }

    // Use only the counts and the dealer's own readings, never the hidden order.
    String dealerChoice() {
        var kit = state.keeper.kit;
        String first = state.memory.getFirst();
        int live = Collections.frequency(state.drum, "live") - Collections.frequency(state.memory, "live");
        double odds = first == null ? (double) live / Collections.frequency(state.memory, null)
                : "live".equals(first) ? 1 : 0;
        if (kit.contains("energy") && canHeal()) return slot("energy");
        if (odds == 0) return "self";
        if (odds < 1 && kit.contains("scope")) return slot("scope");
        if (odds < 1 && state.drum.size() > 1) {
            if (kit.contains("radio")) return slot("radio");
            if (kit.contains("magnet")) return slot("magnet");
        }
        if (state.cuffed == null && kit.contains("cuffs")) return slot("cuffs");
        if (odds >= .65 && !state.charged && state.player.hp > 1 && kit.contains("coil")) return slot("coil");
        return odds < .5 ? "self" : "opponent";
    }

    private String slot(String item) { return Integer.toString(state.keeper.kit.indexOf(item)); }

    private static ResponseStatusException invalid() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Недоступное действие в дуэли");
    }
}
