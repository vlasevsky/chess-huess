package com.chesshuess.server.domain;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalInt;

/** Цены и награды прогресса. Те же числа, что в {@code packages/contract/src/progress.ts}. */
public final class ProgressCatalog {

    public static final int START_BRAINS = 50;
    public static final int MONSTER_PRICE = 100;

    /** Рожок: есть у всех с начала. */
    public static final int FIRST_MONSTER = 1;
    /** Ушастик: законченная нерейтинговая онлайн-партия. */
    public static final int FRIEND_MONSTER = 10;
    /** Огонёк: победа над ИИ с «Блестящим» ходом. */
    public static final int BRILLIANT_MONSTER = 18;
    public static final int LAST_MONSTER = 20;
    /** Победа над уровнем ИИ открывает этого монстра. */
    public static final Map<Integer, Integer> AI_LEVEL_MONSTERS = Map.of(1, 4, 2, 5, 3, 6, 4, 7, 5, 8);
    public static final List<Integer> SECRET_MONSTERS = List.of(2, 3, 9, 11, 12, 13, 14, 15, 16, 17, 19, 20);

    public static final SkinRef FREE_BOARD = new SkinRef("board", "cyan");
    public static final SkinRef FREE_PIECES = new SkinRef("pieces", "fluffy");
    public static final SkinRef FREE_BACKGROUND = new SkinRef("background", "light");

    public static final String WIN = "win";
    public static final String FRIEND = "friend";
    public static final Map<String, Integer> QUEST_REWARDS = Map.of(WIN, 5, FRIEND, 5);

    public static final Map<String, Integer> PUZZLE_REWARDS = Map.of("easy", 5, "medium", 10, "hard", 20);

    /** Награда ступени альбома: мозги или скин. */
    public record StepReward(int brains, SkinRef skin) {
    }

    public static final Map<Integer, StepReward> ALBUM_REWARDS = Map.of(
            5, new StepReward(50, null),
            10, new StepReward(0, new SkinRef("board", "stickers")),
            15, new StepReward(0, new SkinRef("background", "album")),
            20, new StepReward(0, new SkinRef("pieces", "album")));

    public static final int BONUS_DAYS = 7;
    private static final int[] BONUS_REWARDS = {5, 5, 10, 10, 15, 20, 40};
    private static final int[] MOVE_CHECK_PRICES = {0, 1, 3, 5, 7, 10};

    /** Цена скина; пусто — не продаётся, это награда альбома. */
    private static final Map<SkinRef, OptionalInt> SKINS = new LinkedHashMap<>();

    static {
        skin(FREE_BOARD, 0);
        skin(new SkinRef("board", "classic"), 50);
        skin(new SkinRef("board", "magic"), 100);
        skin(new SkinRef("board", "factory"), 200);
        skin(FREE_PIECES, 0);
        skin(new SkinRef("pieces", "workers"), 100);
        skin(new SkinRef("pieces", "aliens"), 200);
        skin(new SkinRef("pieces", "dragons"), 300);
        skin(FREE_BACKGROUND, 0);
        skin(new SkinRef("background", "lab"), 75);
        skin(new SkinRef("background", "space"), 150);
        skin(new SkinRef("background", "castle"), 350);
        ALBUM_REWARDS.values().stream().filter(r -> r.skin() != null)
                .forEach(r -> SKINS.put(r.skin(), OptionalInt.empty()));
    }

    private static void skin(SkinRef ref, int price) {
        SKINS.put(ref, OptionalInt.of(price));
    }

    private ProgressCatalog() {
    }

    /** Пусто — такого скина нет; внутри пусто — он не продаётся. */
    public static Optional<OptionalInt> skinPrice(SkinRef skin) {
        return Optional.ofNullable(SKINS.get(skin));
    }

    public static List<SkinRef> freeSkins() {
        return List.of(FREE_BOARD, FREE_PIECES, FREE_BACKGROUND);
    }

    /** Мозги за подарок дня серии 1–7. */
    public static int bonusReward(int day) {
        return BONUS_REWARDS[day - 1];
    }

    /** Цена следующей проверки хода, если в партии их уже {@code done}. */
    public static int moveCheckPrice(int done) {
        return MOVE_CHECK_PRICES[Math.min(done, MOVE_CHECK_PRICES.length - 1)];
    }
}
