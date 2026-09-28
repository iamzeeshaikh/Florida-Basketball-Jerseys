/*
 * The one list of claims that would tell a buyer they may order fewer than ten.
 *
 * Imported by scripts/check-build.mjs (the build output) and by
 * scripts/live-check.mjs (the live domain), because the two had drifted before:
 * live-check has carried a "no minimum" pattern since it was written, and it
 * still shipped sixty of them — the feeds are not in the sitemap, so it never
 * fetched them. One list, two callers, and each caller asserts its own surfaces.
 */
/* ── Anything that tells a buyer they may order fewer than ten ───────────────
 *
 * check-build.mjs's NO_MINIMUM is one phrase. The claim is not one phrase, and
 * on 2026-09-28 the footer of all 112 pages read
 *
 *     "Minimum 10 pieces — any qty welcome"
 *
 * which states the minimum and withdraws it in the same line. It survived the
 * 610-claim rewrite for a simple reason: scripts/moq-10.py *produced* it. The
 * footer used to say "No minimums — any qty welcome", the bare-phrase rule at
 * the bottom of that file turned "No minimums" into "Minimum 10 pieces", and
 * the leftover scan then passed because the sentence no longer contained the
 * words it was looking for.
 *
 * Four more had been shipping since the migration, none of them containing the
 * phrase "no minimum":
 *   - all 42 product pages printed a stat card reading "0 / Minimum order
 *     quantity / One replacement jersey or a full 50-player program order";
 *   - /about/'s spec table gave "Order minimum" the value "None";
 *   - prices.json's note — under the price on 42 pages — said "smaller runs are
 *     quoted individually", i.e. nine is quotable;
 *   - llms.txt said "Orders of any size are welcome, from one replacement jersey
 *     for a new player" and "below that the price is confirmed in your written
 *     quote", which is the copy an assistant reads back to a buyer.
 * And 60 more sat in nine of the twelve RSS feeds, which no check had ever read.
 *
 * So this is a family of patterns rather than a phrase, matched on the
 * flattened text of every surface that ships. It is deliberately ABSOLUTE:
 * there is no denial escape hatch, because a sentence is allowed to state the
 * minimum and is not allowed to soften it. Where a legitimately different
 * claim used one of these wordings — free shipping has no minimum order VALUE,
 * and there is no setup charge at any quantity — the copy was reworded rather
 * than the check loosened, exactly as moq-10.py did for the first of those.
 */
export const SUB_TEN = [
  [/\bno[\s-]*(?:strict\s+)?minimums?\b/i, '"no minimum"'],
  [/\bany\s+(?:qty|quantity|quantities)\b/i, '"any quantity"'],
  [/\bno\s+m\.?\s?o\.?\s?q\b/i, '"no MOQ"'],
  [/\b(?:orders?|runs?|quantities)\s+of\s+any\s+size\b/i, '"orders of any size"'],
  [/\bany\s+(?:order\s+)?size\s+(?:is\s+)?welcome\b/i, '"any size welcome"'],
  [/\b(?:1|one)\s+(?:or|to)\s+(?:100|500|a\s+hundred|five\s+hundred)\b/i, 'a "1 or 500" range'],
  [/\bas\s+few\s+as\b/i, '"as few as"'],
  [/\bas\s+little\s+as\s+(?:a|[1-9]|one|two|three|four|five|six|seven|eight|nine)\b/i, '"as little as" a sub-ten quantity'],
  [/\bsmall(?:er)?\s+(?:orders?|runs?|quantities|batches)\s+(?:are\s+|is\s+)?(?:welcome|fine|quoted|accepted|no\s+problem)/i,
    'small orders being welcomed or quoted'],
  [/\bquoted\s+individually\b/i, 'a sub-minimum run being "quoted individually"'],
  [/\b(?:fewer|less)\s+than\s+(?:ten|10)\s+(?:pieces?|jerseys?|shirts?|shorts?|uniforms?|items?|units?|tank\s*tops?|sets?)\b/i,
    'an order of fewer than ten'],
  [/\bbelow\s+(?:that|ten|10|the\s+minimum)\b[^.!?]{0,60}?\b(?:price|priced|quote|quoted|orders?)\b/i,
    'a price or quote below the minimum'],
  [/\bminimum\b[^.!?]{0,25}?\b(?:none|zero|nil)\b/i, 'a minimum stated as none'],
  [/\b(?:none|zero|nil)\b[^.!?]{0,25}?\bminimum\s+order\b/i, 'a minimum order stated as none'],
  [/\b(?:0|zero|none)\s+minimum\s+order\s+quantity\b/i, 'a minimum order quantity of zero'],
  [/\bminimum\s+order\s+quantity\b[^.!?]{0,20}?\b(?:one|1|a\s+single)\s+(?:replacement\s+)?(?:piece|jersey|shirt|item|unit)/i,
    'a minimum order quantity of one'],
  [/\bminimum\s+(?:order\s+)?(?:quantity\s+)?(?:is|of)\s+(?:[1-9]|one|two|three|four|five|six|seven|eight|nine)\s+(?:pieces?|jerseys?|shirts?|shorts?|uniforms?|items?|units?|tank\s*tops?|sets?)\b/i,
    'a minimum below ten'],
  [/\bstart(?:s|ing)?\s+(?:at|from)\s+(?:just\s+)?(?:1|one)\s+(?:piece|jersey|shirt|unit|item)\b/i,
    'an order starting at one'],
  [/\border\s+(?:just\s+)?(?:[1-9]|one|two|three|four|five|six|seven|eight|nine)\s+(?:pieces?|jerseys?|shirts?|shorts?|uniforms?|items?|units?|tank\s*tops?)\b/i,
    'an invitation to order fewer than ten'],
  [/\bsingle[\s-](?:jersey|shirt|piece|item|unit)\s+orders?\b/i, 'single-jersey orders'],
  [/\btop\s+up\s+a\s+single\s+(?:size|jersey|piece)\b/i, 'a single-piece top-up order'],
  [/\bindividual\s+orders?\s+(?:are|is)\s+(?:just\s+as\s+)?welcome\b/i, 'individual orders being welcomed'],
  [/\bno\s+(?:lower\s+)?limit\s+on\s+(?:the\s+)?(?:order|quantit|number\s+of)/i, 'no limit on order quantity'],
  [/\bany\s+number\s+of\s+(?:pieces?|jerseys?|shirts?|uniforms?|items?)\b/i, 'any number of pieces'],
];

