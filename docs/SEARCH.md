# Search

The search bar finds pieces by name, and since 10 Dec 2026 it also reads a whole sentence, typed or spoken: "I want to buy black boots for a wedding and my size is 32".

## Short and long searches

- **One or two words** ("boots", "brown belt") match names, as before (`catalog.Search`).
- **Three words or more** are read into the store's own filters (`catalog.Find`, `GET /v1/search`): the collection, extra words about the piece ("chelsea", "suede"), colours, sizes, a price range, offers, ready to ship, an occasion and a price sort. Every live piece is matched in memory from the cached shop data, its words (name, description and its collections' names) and its collections.

## Who reads a long search

- **Groq** (`internal/understand`, `Reader.Read`) reads it only when the store asks with `ai=1`: a finished voice search in the search sheet, and the search page (Enter or See all). Words being typed are never sent to Groq, so a search costs at most one call.
- **The store's own rules** (`understand.Words`) read it the rest of the time and whenever Groq cannot: no key, Groq resting after a refusal (429 rests a minute, 401, 402 or 403 ten minutes), slower than 4 seconds, a reply that is not JSON, or an empty reading. They know rupees (5k, under 3000, 2000 to 4000, tak), sizes (uk9, size 32), Hinglish colours (kaala, safed, bhura, laal), occasions (shaadi, party, office) and sale, cheapest and in stock words.
- **Groq's free plan:** the whole store sends at most 8 searches a minute (`perMinute`); past it the rules read. The same sentence is remembered for 30 minutes, so closing a chip or opening See all never asks again.
- **What Groq gets:** the store's collections, colours and sizes, and the shopper's words as data in the user message. The house rules (answer shape, choose only from the lists, the search is never orders) are in the code; the words that teach it how shoppers speak and the model come from Mission Control's Shop search bot and job (`content_public.search_bot_v1`, kept 5 minutes). Every value Groq sends back is checked against the store's lists before it is used. The shopper's words never go in the server's logs; the search log below keeps them, without anything personal.

## The search log (11 Dec 2026)

Every long search sent with `ai=1` is written down once in `analytics.search_readings` (migration 00052), so Mission Control's Shop search bot page can count how often AI read a search and which searches went wrong.

- **One row per search sent:** the words, who read them (`ai` or `words`), whether Groq was asked this time (a remembered reading is not), why the rules read it when Groq was wanted (`no_key`, `resting`, `minute_full`, `failed`, `empty`), the model, how long Groq took, how many pieces came back, what was read (`understood`, with `dropped` for the wishes let go) and the chips the shopper closed. Typed suggestions (no `ai`) and short searches are never written.
- **Nothing personal:** no visit, account or address goes with a row. Words that look like a phone number or an email (`visits.LooksPersonal`: an "@", or seven digits in one number, its groups joined by spaces or dashes) are not kept, and neither is what was read from them; only who read it and what was let go stay. A price range typed as "2000-4000" reads as a number and loses its words (a `shortcut:` in the code).
- **Written in the background** (`catalog.Service.writeReading`, `logging.Go`), so the shopper never waits. At most 120 a minute for the whole store, and the same words with the same closed chips within 3 seconds (a double tap, or a page the website renders twice while developed with cache components) count once.
- **Kept six months** like raw visit events, cleared by the hourly job (`jobs.Hourly`).

## When nothing fits every wish

The search lets go of one wish at a time, in this order: the size, the price, the colour, ready to ship, then extra words (only while the kind of piece is known, so "a leather wallet" in a store with no wallets finds nothing rather than leather boots). The piece itself and offers are never let go. The answer's `understood.dropped` names what was let go and the page says it in one calm line ("None in size 32, so here is every size.").

## What the shopper sees

- **Looking for** chips under the bar (`src/v2/search/understood.tsx`), one per part: "Boots", "Black", "Size 32", "For wedding". Each closes with a 44 px button: in the sheet it searches again in place, on the search page it is a link (`drop=sizes`) that works without scripts. A wish let go stays on its chip, struck and muted, with no close.
- **Nothing found:** with no parts read, a hint ("Tell us the piece you are after, like boots or a hat"); with parts, "Nothing matches all of that. Close a part above, or say it another way."
- A long search answers `Cache-Control: no-store`. Searches are limited to 160 characters. Search pages are closed to crawlers (`/search` and `/v2/search` in `robots.ts`).

## Journal stories (R5, 26 Dec 2026)

Search also finds up to three Journal stories, under the pieces: on the results page, in the header's search and among the suggestions, in both designs. The website matches them itself (`features/search/search-all.ts`), from the title, excerpt and search description of the stories it already keeps for a minute, so the API and the database do no extra work. Every word searched for must be there; small words of a question ("how to care for a...") are ignored, and "hats" finds "hat".

- Stories never show in Deals, and an outage of the stories leaves only them out.
- Mission Control's Search screen counts pieces only, so a search that finds only a story is still listed there as finding nothing.
- The words inside a story are not searched. Ask the API to do that when there are many stories.
