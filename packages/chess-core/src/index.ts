// Правила, движок и анализ (docs/contract.md §5). Владелец: Frontend.
export {
  START_FEN,
  countPlies,
  createGame,
  isValidFen,
  movesFromPgn,
  nextPly,
  type ChessGame,
  type GameStatusInfo,
  type LegalMove,
  type PieceInfo,
  type Promotion,
} from './rules';
export { PIECE_VALUES, materialOf, type CapturedPiece, type Material } from './material';
export {
  DEFAULT_ENGINE_URL,
  ENGINE_NAME,
  ENGINE_HASH_MB,
  ENGINE_THREADS,
  createEngine,
  createWorkerTransport,
  type Engine,
  type EngineOptions,
  type EngineTransport,
  type EvaluateOptions,
  type EvaluateResult,
} from './engine/engine';
export { AI_LEVEL_PARAMS, type AiLevelParams } from './engine/levels';
export { parseBestMove, parseInfo, toWhitePov, type UciInfo } from './engine/uci';
export * from './analysis';
