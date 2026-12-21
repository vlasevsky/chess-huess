-- CHE-104/105: запрос отмены хода в активной онлайн-партии.
ALTER TABLE games
    ADD COLUMN takeback_offer_by VARCHAR(1) CHECK (takeback_offer_by IN ('w', 'b'));
