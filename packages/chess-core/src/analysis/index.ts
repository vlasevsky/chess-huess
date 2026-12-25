// Разбор партии (контракт §5, CHE-41). Пороги и формулы — README пакета, §«Анализ».
export { analyzeGame, classifyPlayed, DEFAULT_MULTI_PV, REVIEW_DEPTH, type AnalyzeOptions, type PlayedMove } from './analyzeGame';
export {
  BRILLIANT_RULES,
  CLASS_THRESHOLDS,
  LOSS_THRESHOLDS,
  MOVE_BADGE,
  MOVE_RATES,
  classifyMove,
  moveAccuracy,
  moveLoss,
  sideAccuracy,
  type BadgeMark,
  type MoveBadge,
  type MoveContext,
  type MoveRate,
} from './classify';
export { SACRIFICE_LINE_PLIES, SACRIFICE_MIN_DROP, isSacrifice } from './sacrifice';
export {
  OPENING_LINES,
  detectOpening,
  lookupOpening,
  openingKey,
  openingTimeline,
  type OpeningStep,
  type OpeningTimeline,
} from './openings';
export {
  TITLES,
  TITLE_RULES,
  evalCurve,
  keyMoments,
  summarizeGame,
  type KeyMoment,
  type MoveHighlight,
  type SideSummary,
  type TitleId,
} from './summary';
export { CP_CAP, whiteWinPercent, winPercentFor, winPercentFromCp } from './win';
