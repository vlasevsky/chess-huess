package com.chesshuess.server.service;

import com.github.bhlangonijr.chesslib.Board;
import com.github.bhlangonijr.chesslib.Piece;
import com.github.bhlangonijr.chesslib.PieceType;
import com.github.bhlangonijr.chesslib.Side;
import com.github.bhlangonijr.chesslib.Square;
import com.github.bhlangonijr.chesslib.move.Move;
import com.github.bhlangonijr.chesslib.move.MoveList;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Правила шахмат на сервере (chesslib). Повторяет поведение packages/chess-core:
 * те же легальные ходы, SAN, статус и порядок проверки конца партии.
 * Сверка — общие фикстуры {@code fixtures/positions.json} (RulesFixturesTest).
 */
public final class ChessRules {

    private static final Pattern UCI = Pattern.compile("^[a-h][1-8][a-h][1-8][qrbn]?$");

    public record Status(boolean over, String result, String reason, boolean inCheck) {
        public static final Status ONGOING = new Status(false, "*", null, false);
    }

    public record Applied(String uci, String san, String fenAfter, Status status) {
    }

    private final Board board = new Board();
    private final MoveList history;

    private ChessRules(String fen) {
        board.loadFromFen(fen);
        history = new MoveList(fen);
    }

    public static ChessRules fromFen(String fen) {
        return new ChessRules(fen);
    }

    /** Позиция после ходов из истории партии (нужна для троекратного повторения). */
    public static ChessRules replay(String initialFen, List<String> ucis) {
        ChessRules r = new ChessRules(initialFen);
        for (String uci : ucis) {
            if (r.apply(uci).isEmpty()) {
                throw new IllegalStateException("Stored move is illegal: " + uci);
            }
        }
        return r;
    }

    /** Вся партия разом: SAN и позиция после каждого хода, итог по правилам после последнего. */
    public record Played(List<String> sans, List<String> fens, Status status) {
    }

    /**
     * Проигрывает партию от {@code initialFen}. Пусто, если ход нелегальный или сделан после конца
     * партии. Быстрее цикла из {@link #apply}: тот пересчитывает SAN всей истории на каждом ходу.
     */
    public static Optional<Played> play(String initialFen, List<String> ucis) {
        ChessRules r = new ChessRules(initialFen);
        List<String> fens = new ArrayList<>(ucis.size());
        Status status = Status.ONGOING;
        for (String uci : ucis) {
            Optional<Move> legal = status.over() ? Optional.empty() : r.legal(uci);
            if (legal.isEmpty()) {
                return Optional.empty();
            }
            r.board.doMove(legal.get());
            r.history.add(legal.get());
            fens.add(r.fen());
            status = r.status();
        }
        return Optional.of(new Played(List.of(r.history.toSanArray()), fens, status));
    }

    private Optional<Move> legal(String uci) {
        if (uci == null || !UCI.matcher(uci).matches()) {
            return Optional.empty();
        }
        return board.legalMoves().stream().filter(m -> m.toString().equals(uci)).findFirst();
    }

    /** Делает ход в UCI. Пусто, если ход нелегальный (в т.ч. превращение без фигуры). */
    public Optional<Applied> apply(String uci) {
        Optional<Move> legal = legal(uci);
        if (legal.isEmpty()) {
            return Optional.empty();
        }
        Move move = legal.get();
        board.doMove(move);
        history.add(move);
        String[] sans = history.toSanArray();
        return Optional.of(new Applied(uci, sans[sans.length - 1], fen(), status()));
    }

    public List<String> legalMoves() {
        return board.legalMoves().stream().map(Move::toString).sorted().toList();
    }

    public String fen() {
        return board.getFen(true, true);
    }

    /** 'w' или 'b'. */
    public String turn() {
        return board.getSideToMove() == Side.WHITE ? "w" : "b";
    }

    /** Порядок как в chess-core: мат → пат → материал → повторение → 50 ходов. */
    public Status status() {
        boolean inCheck = board.isKingAttacked();
        String loserWins = board.getSideToMove() == Side.WHITE ? "0-1" : "1-0";
        if (board.isMated()) {
            return new Status(true, loserWins, "checkmate", inCheck);
        }
        if (board.isStaleMate()) {
            return new Status(true, "1/2-1/2", "stalemate", inCheck);
        }
        if (board.isInsufficientMaterial()) {
            return new Status(true, "1/2-1/2", "insufficient_material", inCheck);
        }
        if (board.isRepetition()) {
            return new Status(true, "1/2-1/2", "threefold", inCheck);
        }
        if (board.getHalfMoveCounter() >= 100) {
            return new Status(true, "1/2-1/2", "fifty_moves", inCheck);
        }
        return new Status(false, "*", null, inCheck);
    }

    /**
     * Хватает ли стороне {@code color} материала для мата (contract §4 «Флаг»): не хватает,
     * если у неё только король, король и слон или король и конь.
     */
    public static boolean canMate(String fen, String color) {
        Board b = new Board();
        b.loadFromFen(fen);
        Side side = "w".equals(color) ? Side.WHITE : Side.BLACK;
        int minors = 0;
        for (Square sq : Square.values()) {
            if (sq == Square.NONE) {
                continue;
            }
            Piece p = b.getPiece(sq);
            if (p == Piece.NONE || p.getPieceSide() != side) {
                continue;
            }
            PieceType t = p.getPieceType();
            if (t == PieceType.KNIGHT || t == PieceType.BISHOP) {
                minors++;
            } else if (t != PieceType.KING) {
                return true; // пешка, ладья или ферзь
            }
        }
        return minors >= 2;
    }

    /** Текст PGN без заголовков: "1. e4 e5 2. Nf3". Первый ход чёрных — "1... e5". */
    public static String movetext(String initialFen, List<String> sans) {
        String[] parts = initialFen.split(" ");
        int moveNo = parts.length > 5 ? Integer.parseInt(parts[5]) : 1;
        boolean white = !"b".equals(parts.length > 1 ? parts[1] : "w");
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < sans.size(); i++) {
            if (white) {
                sb.append(moveNo).append(". ");
            } else if (i == 0) {
                sb.append(moveNo).append("... ");
            }
            sb.append(sans.get(i)).append(' ');
            if (!white) {
                moveNo++;
            }
            white = !white;
        }
        return sb.toString().trim();
    }
}
