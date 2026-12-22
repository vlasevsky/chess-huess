package com.chesshuess.server.domain;

/** Чем кончился поиск соперника (таблица {@code search_log}). */
public enum SearchOutcome {
    /** Нашёлся живой соперник. */
    HUMAN,
    /** Живого не нашлось, партию начал ИИ-игрок. */
    AI,
    /** Отменил сам игрок. */
    CANCELLED,
    /** Игрок ушёл с сайта, или режим выключили. */
    LEFT,
    /** Игрок начал другую онлайн-партию. */
    OTHER_GAME
}
