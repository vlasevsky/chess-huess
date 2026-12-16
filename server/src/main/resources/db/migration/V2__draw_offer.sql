-- contract v0.4: Game.drawOfferBy — кто предложил ничью и ждёт ответа (только online).
ALTER TABLE games
    ADD COLUMN draw_offer_by VARCHAR(1) CHECK (draw_offer_by IN ('w', 'b'));
