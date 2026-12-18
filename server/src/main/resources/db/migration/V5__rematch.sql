-- contract v0.7 §3 «Реванш»: состояние реванша законченной онлайн-партии.
-- rematch_offer_by — кто предложил и ждёт ответа; rematch_declined — соперник отказал, окончательно;
-- rematch_game_id — партия-реванш, созданная после согласия.
ALTER TABLE games
    ADD COLUMN rematch_offer_by VARCHAR(1) CHECK (rematch_offer_by IN ('w', 'b')),
    ADD COLUMN rematch_declined BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN rematch_game_id  UUID REFERENCES games (id);
