package com.chesshuess.server.ai;

import com.github.bhlangonijr.chesslib.Board;
import com.github.bhlangonijr.chesslib.Piece;
import com.github.bhlangonijr.chesslib.Side;
import com.github.bhlangonijr.chesslib.move.Move;
import java.util.Arrays;
import java.util.List;
import java.util.random.RandomGenerator;
import org.springframework.stereotype.Component;

/**
 * Тестовый движок: считает фигуры на ход вперёд и на ответ соперника. Нужен, чтобы партии с ИИ-игроками
 * доигрывались до конца, пока не подключены Maia и Stockfish (CHE-200). Обещанной якорем силы не даёт,
 * поэтому включать с ним рейтинговый режим для всех нельзя.
 */
@Component
public class MaterialEngine implements ChessEngine {

    private static final double MATE = 100;
    /** Ходы с такой разницей считаем почти равными. */
    private static final double CLOSE = 0.3;

    private final RandomGenerator random = RandomGenerator.getDefault();

    @Override
    public Thought think(Position position, int level, boolean hurried) {
        Board board = board(position);
        List<Move> legal = board.legalMoves();
        if (legal.isEmpty()) {
            throw new IllegalStateException("The game is over, there is nothing to think about");
        }
        double noise = (21 - level) / 20.0 * (hurried ? 2 : 1);
        double[] scores = new double[legal.size()];
        double best = Double.NEGATIVE_INFINITY;
        double second = Double.NEGATIVE_INFINITY;
        int bestAt = 0;
        int chosen = 0;
        double chosenScore = Double.NEGATIVE_INFINITY;
        for (int i = 0; i < scores.length; i++) {
            scores[i] = afterMove(board, legal.get(i));
            if (scores[i] > best) {
                second = best;
                best = scores[i];
                bestAt = i;
            } else {
                second = Math.max(second, scores[i]);
            }
            double felt = scores[i] + random.nextGaussian() * noise;
            if (felt > chosenScore) {
                chosenScore = felt;
                chosen = i;
            }
        }
        double top = best;
        long close = Arrays.stream(scores).filter(s -> top - s <= CLOSE).count();
        boolean recapture = !position.moves().isEmpty()
                && position.moves().getLast().substring(2, 4).equals(legal.get(bestAt).toString().substring(2, 4))
                && best - second >= 1.5;
        return new Thought(legal.get(chosen).toString(), best, 1 + 2 * Math.min(1, (close - 1) / 10.0),
                legal.size() == 1 || recapture);
    }

    @Override
    public double evaluate(Position position) {
        Board board = board(position);
        return board.legalMoves().stream().mapToDouble(m -> afterMove(board, m)).max()
                .orElse(board.isKingAttacked() ? -MATE : 0);
    }

    private static Board board(Position position) {
        Board board = new Board();
        board.loadFromFen(position.initialFen());
        position.moves().forEach(board::doMove);
        return board;
    }

    /** Оценка хода глазами сходившего: лучший ответ соперника уже сделан. */
    private static double afterMove(Board board, Move move) {
        Side me = board.getSideToMove();
        board.doMove(move);
        try {
            List<Move> replies = board.legalMoves();
            if (replies.isEmpty()) {
                return board.isKingAttacked() ? MATE : 0;
            }
            if (board.isDraw()) {
                return 0;
            }
            double now = material(board, me);
            double worst = now;
            for (Move reply : replies) {
                Piece taken = board.getPiece(reply.getTo());
                if (taken != Piece.NONE) {
                    worst = Math.min(worst, now - value(taken));
                }
            }
            return worst;
        } finally {
            board.undoMove();
        }
    }

    private static double material(Board board, Side me) {
        double sum = 0;
        for (Piece p : board.boardToArray()) {
            if (p != Piece.NONE) {
                sum += p.getPieceSide() == me ? value(p) : -value(p);
            }
        }
        return sum;
    }

    private static double value(Piece p) {
        return switch (p.getPieceType()) {
            case PAWN -> 1;
            case KNIGHT, BISHOP -> 3;
            case ROOK -> 5;
            case QUEEN -> 9;
            default -> 0;
        };
    }
}
