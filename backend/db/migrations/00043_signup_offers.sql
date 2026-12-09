-- Step 15g (9 Dec 2026). Two small additions to campaign emails and the signup form.
-- 1. A campaign email can carry its campaign's 16:9 picture: Mission Control sends the picture's key on its media host
--    (a 16:9 WebP variant) and its description; the store builds the address with its own media host, so an email
--    never shows a picture from anywhere else.
-- 2. The page builder's signup section can ask for offers too. A ticked box says yes to offers through
--    commerce.signup_offers, which changes the choice and records it in one step, as update_shopper does for the
--    account page: the store's own login never changes offers_ok directly.
-- Plan: norave-workspace/08-strategy/tech/PHASE-15-CAMPAIGNS-PLAN.md, section 10.12.

-- +goose Up
ALTER TABLE commerce.campaign_emails
    ADD COLUMN image_key text NOT NULL DEFAULT ''
        CHECK (image_key = '' OR image_key ~ '^media/[a-z0-9-]{1,40}/[a-z0-9-]{1,40}/16x9/[0-9]{2,4}\.webp$'),
    ADD COLUMN image_alt text NOT NULL DEFAULT '' CHECK (char_length(image_alt) <= 300);

SET ROLE order_owner;

-- signup_offers is a signup form's ticked offers box. Only for a person who has signed up (the store calls it right
-- after the signup is kept, in the same transaction) and is not anonymised. A person who already said yes gets no
-- new record. True when the yes is new.
-- +goose StatementBegin
CREATE FUNCTION commerce.signup_offers(p_customer uuid, p_words text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    UPDATE commerce.customers c SET offers_ok = true, offers_ok_at = now()
    WHERE c.id = p_customer AND NOT c.offers_ok AND c.signup_page IS NOT NULL AND c.anonymised_at IS NULL;
    IF NOT FOUND THEN
        RETURN false;
    END IF;
    INSERT INTO commerce.consents (customer_id, channel, yes, place, words) VALUES (p_customer, 'offers', true, 'signup', p_words);
    RETURN true;
END;
$$;
-- +goose StatementEnd

-- As the owner: only the owner can take back the run right every new function gives everyone.
REVOKE ALL ON FUNCTION commerce.signup_offers(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION commerce.signup_offers(uuid, text) TO store_api;

RESET ROLE;

-- +goose Down
DROP FUNCTION commerce.signup_offers(uuid, text);
ALTER TABLE commerce.campaign_emails DROP COLUMN image_alt, DROP COLUMN image_key;
