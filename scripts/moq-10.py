#!/usr/bin/env python3
"""Replace the site's "no minimum order" claim with the owner's 10-piece minimum.

The owner confirmed on 2026-09-19 that the minimum order is 10 pieces and that
the price in src/data/prices.json is the rate at 10-11, with 5/10/15/20% off at
12/24/48/100. The site said the opposite in ~600 places: product copy, the
header strip, the quote forms, the comparison tables, the spec tables, 20 city
pages, the FAQ page and its FAQPage schema, /llms.txt and the shop listings.

A claim that contradicts the thing being sold is worse than no claim, and
"no minimum" was in the FAQPage markup as well as the prose, so search engines
were repeating it. Every occurrence is rewritten here, sentence by sentence,
rather than deleted -- the surrounding sentence has to still make sense and the
other claims in it (free design, free shipping, no setup charge) are the
owner's and stay.

Three of the occurrences are NOT about order quantity: free shipping has no
minimum order *value*. Those say so in words that do not contain the phrase, so
the build's leftover check can be absolute.

Run: python3 scripts/moq-10.py [--check]
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

FILES = [
    'src/data/pages.json',
    'src/data/locations.json',
    'src/data/catalogue.json',
    'src/data/product-content.json',
    'src/data/blog.json',
    'src/data/chrome.json',
    'src/data/category-content.json',
    'src/data/route-meta.json',
    'src/components/QuickQuote.astro',
    'src/pages/design-your-jersey.astro',
    'src/pages/locations/index.astro',
    'public/llms.txt',
    'public/assets/loops.json',
    # The WordPress RSS feeds. Static XML under public/, so no page template
    # ever touches them and check-build.mjs -- which walks dist/**/index.html --
    # could not see them either. They carried 60 "no minimum orders" claims for
    # nine days after the rest of the site was rewritten, and a feed is crawled
    # and quoted like any other page.
    'public/feed/index.xml',
    'public/comments/feed/index.xml',
    'public/product/feed/index.xml',
    'public/brand/florida-basketball-jerseys/feed/index.xml',
    'public/product-category/basketball-shirts/feed/index.xml',
    'public/product-category/basketball-shorts/feed/index.xml',
    'public/product-category/basketball-tank-tops/feed/index.xml',
    'public/product-category/colored-jerseys-uniforms/feed/index.xml',
    'public/product-category/custom-printed-jerseys/feed/index.xml',
    'public/product-category/custom-uniforms/feed/index.xml',
    'public/product-category/practice-jerseys/feed/index.xml',
    'public/product-category/uncategorized/feed/index.xml',
    'src/data/prices.json',
]

# pages.json holds JSON-escaped HTML ("—") while the other data files hold
# the character itself, so a rule containing an em dash has to exist in both
# spellings — and the REPLACEMENT has to use the same spelling its pattern
# matched, or a literal "<DASH>" ships to the live site. Each rule is expanded
# into one concrete rule per spelling rather than matched loosely.
DASHES = ['—', '\\u2014', '&mdash;', '&#8212;']


def expand(pattern, repl):
    """One (regex, replacement) pair per spelling of the characters that vary."""
    if '<DASH>' not in pattern:
        return [(re.compile(pattern), repl)]
    out = []
    for d in DASHES:
        # re.sub reads a backslash in the REPLACEMENT as an escape, and
        # pages.json's dash is the six characters \u2014, so it has to be
        # doubled going back in or Python rejects it as a bad escape.
        safe = d.replace('\\', '\\\\')
        out.append((re.compile(pattern.replace('<DASH>', re.escape(d))),
                    repl.replace('<DASH>', safe) if isinstance(repl, str) else repl))
    return out


# Ordered: the most specific sentence first, the bare phrase last.
RULES = [
    # ── the product trust bar, where the claim is split across tags ─────────
    #    "<span>No</span> Minimum Order" reads as one sentence and matches no
    #    text pattern, which is why the leftover check now strips tags first.
    (r'<span>No</span> Minimum Order', '<span>10</span> Piece Minimum'),
    (r'1 jersey or 500 <DASH> both welcome', '10 jerseys or 500 <DASH> both welcome'),
    (r'All 50 states <DASH> every order, from 10 pieces', 'All 50 states <DASH> every order, always free'),

    # ── sentences that promise a run smaller than ten, or a price that does
    #    not move with quantity. Both were true when there was no minimum and
    #    no tier table; neither is true now, and a page that still says so
    #    contradicts the price card above it. The claims they carry that ARE
    #    still true — no setup charge, no per-color cost, individually printed
    #    rather than screened — are kept, because those are the owner's.
    (r'There is no strict minimum order quantity\.', 'The minimum order is 10 pieces.'),
    (r'from a single replacement jersey for a new player to a full program order of 200 or more',
     'from a ten-player roster to a full program order of 200 or more'),
    (r'from a single replacement jersey to a full program order of 200 or more',
     'from a ten-player roster to a full program order of 200 or more'),
    (r'from a single jersey to 200 or more', 'from a ten-player roster to 200 or more'),
    (r'Small travel teams and individual orders are just as welcome as (large )?bulk school orders\.',
     lambda m: 'Small travel teams are just as welcome as ' + (m.group(1) or '') + 'bulk school orders.'),
    (r'A club side of eight pays the same per jersey as a school ordering thirty\.',
     'A club side of ten pays no setup charge, and neither does a school ordering thirty.'),
    (r'so a rec team of nine pays the same per jersey as a high school ordering thirty, with no setup charge either way\.',
     'so a rec team of ten pays no setup charge, and neither does a high school ordering thirty.'),
    (r'so a team of ten pays the same per jersey as a school ordering thirty\.',
     'so a team of ten pays no setup charge, and neither does a school ordering thirty.'),
    (r'so a club side of eight pays the same per jersey as a school ordering thirty, with no setup charge on either\.',
     'so a club side of ten pays no setup charge, and neither does a school ordering thirty.'),
    (r'so a side of eight pays the same per jersey as a school ordering thirty\.',
     'so a side of ten pays no setup charge, and neither does a school ordering thirty.'),
    (r'so a first-year league of six teams pays the same per jersey as an established one of twenty\.',
     'so a first-year league of six teams pays no setup charge, and neither does an established one of twenty.'),
    (r'A team of eight pays the same per jersey as a school ordering thirty,',
     'A team of ten pays no setup charge, and neither does a school ordering thirty,'),
    (r'a run of ten costs the same per jersey as a run of a hundred\.',
     'a run of ten carries no setup charge, and a run of a hundred earns the 20% team discount.'),
    (r'There is no minimum and no setup charge on a single jersey, so a one-off replacement costs the same per unit as one from the original order\.',
     'There is no setup charge on a reorder, so a replacement set costs the same per unit as the original run at the same quantity.'),
    (r'Yes, at the same per-unit price, with no setup charge\.',
     'Yes, at the per-unit price for the quantity reordered, with no setup charge.'),
    (r'<strong>because there is no minimum you can top up a single size later</strong> at the same per-unit price\.',
     '<strong>you can add a later top-up order</strong> at the per-unit price for its own quantity.'),
    (r'because there is no minimum you can top up a single size later at the same per-unit price\.',
     'you can add a later top-up order at the per-unit price for its own quantity.'),
    (r'There is no minimum, so you can top up a single size later at the same per-unit price\.',
     'A later top-up order is priced at the per-unit rate for its own quantity.'),
    (r'Same price whether you order 15 or 60', 'No setup charge at 15 or at 60'),
    (r'Same unit price at 15 or 60', 'No setup charge at 15 or at 60'),
    (r'team of eight is as economic as a squad of twenty', 'team of ten is as economic as a squad of twenty'),
    (r'side of nine is as economic as a college roster', 'side of ten is as economic as a college roster'),
    (r'Single-jersey reorders mid-season', 'Reorders at any point mid-season'),
    (r'a single replacement jersey mid-season\?', 'replacement jerseys mid-season?'),
    (r'small leagues of 5(?:\\u2013|\u2013|-)8 players can access',
     'small leagues ordering the 10-piece minimum can access'),
    (r'Single jerseys to full program bulk orders', 'Team sets of 10 to full program bulk orders'),
    (r'Single jersey or full program bulk order', 'Team set of 10 or full program bulk order'),
    (r'Single jersey to ', 'From 10 to '),
    (r'Individual to ', 'From 10 to '),
    (r'Any <span>Quantity</span>', '10+ <span>Pieces</span>'),
    (r'Any #', '10+'),
    (r'Any Order Size Welcome', 'Every Team Size Welcome'),
    (r'A single jersey for a new player\. A full program order of 200\.',
     'A ten-player roster. A full program order of 200.'),
    (r'everything from single jerseys to full program orders of 200\+',
     'everything from ten-player rosters to full program orders of 200+'),
    (r'adding a single jersey to match the existing set is fast and simple',
     'matching new jerseys to the existing set is fast and simple'),

    # ── free shipping: a minimum order VALUE, which is a different claim ──
    (r'There is no minimum order value required to qualify for free shipping and',
     'No order value is required to qualify for free shipping and'),
    (r'There is no minimum order value required to qualify and',
     'No order value is required to qualify and'),
    (r'No minimum order value is required and',
     'No order value is required and'),
    (r'no minimum spend, no location surcharge',
     'no order value threshold, no location surcharge'),
    (r'no minimum order value, no location surcharge',
     'no order value threshold, no location surcharge'),
    (r'with no minimum order value, and free to US territories',
     'with no order value threshold, and free to US territories'),
    (r'<DASH> no minimum order value', '<DASH> no order value threshold'),

    # ── the 42-product boilerplate tail ──
    (r'all supported by our commitment to no minimum orders,',
     'all supported by our low 10-piece minimum order,'),
    (r'all backed by our commitment to no minimum orders,',
     'all backed by our low 10-piece minimum order,'),
    (r'commitment to no minimum orders,', 'low 10-piece minimum order,'),
    (r'our no minimum order policy makes it easy', 'our low 10-piece minimum makes it easy'),
    (r'our no minimum policy makes it easy', 'our low 10-piece minimum makes it easy'),
    (r'our no minimum order policy', 'our 10-piece minimum order'),
    (r'our no minimum order commitment', 'our low 10-piece minimum'),
    (r'approach including no minimum orders,', 'approach including a 10-piece minimum,'),
    (r'service including no minimum orders,', 'service including a 10-piece minimum,'),
    (r'ordering hassles with no minimum requirements,', 'ordering hassles with a simple 10-piece minimum,'),
    (r'ordering process with no minimum requirements,', 'ordering process with a 10-piece minimum,'),
    (r'with no minimum requirements,', 'with a 10-piece minimum,'),
    (r'including no minimum orders,', 'including a 10-piece minimum,'),
    (r'no minimum orders,', 'a 10-piece minimum order,'),

    # ── product sections ──
    (r'there is no minimum order requirement</strong> <DASH> you can order exactly the number you need',
     'the minimum order is just 10 pieces</strong> <DASH> order exactly the number your roster needs'),
    (r'there is no minimum order requirement', 'the minimum order is just 10 pieces'),
    (r'Small quantities at no minimum penalty', 'Small runs from 10 with no price penalty'),
    (r'No minimum <DASH> order 1 or 100', 'Minimum 10 <DASH> order 10 or 500'),
    (r'No minimum <DASH> order exactly what you need', 'Minimum 10 <DASH> order exactly what you need'),
    (r'No minimums <DASH> 1 or 500', 'Minimum 10 <DASH> 10 or 500'),

    # ── the spec and comparison tables ──
    (r'No Minimum Required', '10 pieces'),
    (r'fbj-vs-badge--green\\?">No Minimum<', lambda m: m.group(0).replace('No Minimum', '10 pieces')),
    (r'Order size accepted <DASH> no minimums enforced', 'Order size accepted <DASH> from 10 pieces up'),

    # ── the FAQ page and its schema ──
    (r'There is no minimum order quantity\. We welcome orders of any size <DASH> from a single replacement jersey for a new player to a full program order of 200 or more\.',
     'The minimum order is 10 pieces. Above that we welcome orders of any size <DASH> from a 10-player roster to a full program order of 200 or more.'),
    (r'There is no minimum order quantity\. We welcome orders from a single jersey to 200 or more\.',
     'The minimum order is 10 pieces. Above that we welcome orders from a 10-player roster to 200 or more.'),
    (r'There is no minimum order quantity\.', 'The minimum order is 10 pieces.'),
    (r'no minimum order quantity', 'a 10-piece minimum order'),

    # ── city pages ──
    (r'No minimum and no per-unit penalty for a small order',
     'A 10-piece minimum and no per-unit penalty above it'),
    (r'No\. There is no minimum and no per-unit penalty for a small order',
     'The minimum is 10 pieces, with no per-unit penalty above it'),
    (r'No minimum and no setup charge\.', 'A 10-piece minimum and no setup charge.'),
    (r'No minimum and no penalty for a small run\.', 'A 10-piece minimum and no penalty for a small run.'),
    (r'There is no minimum and no setup charge</strong>', 'The minimum is 10 pieces and there is no setup charge</strong>'),
    (r'there is no minimum and no setup charge', 'the minimum is 10 pieces and there is no setup charge'),
    (r'No minimum, no setup charge, and blanks', 'A 10-piece minimum, no setup charge, and blanks'),
    (r'No minimum, no setup charge, and no per-color cost', 'A 10-piece minimum, no setup charge, and no per-color cost'),
    (r'because there is no minimum you can top up a single size later</strong>',
     'you can top up a single size later</strong>'),
    (r'because there is no minimum you can top up a single size later',
     'you can top up a single size later'),
    (r'There is no minimum, so you can top up a single size later',
     'You can top up a single size later'),
    (r'There is no minimum that would stop a normal team order',
     'The minimum is 10 pieces, which no normal team order runs under'),
    (r'no minimum that would stop a normal team order',
     'a 10-piece minimum, which no normal team order runs under'),
    (r'No minimum on a top-up order', 'Top-ups at the same per-unit price'),
    (r'No minimum on extras', 'Extras at the same per-unit price'),
    (r'there is no minimum order and no setup charge', 'the minimum is 10 pieces and there is no setup charge'),
    (r'with no minimum order and no setup charge', 'with a 10-piece minimum and no setup charge'),
    (r'with no minimum order\.', 'with a 10-piece minimum.'),

    # ── the header strip, the forms, the CTAs, llms.txt ──
    (r'no minimum order <DASH> we reply within 24 hours', '10-piece minimum <DASH> we reply within 24 hours'),
    (r'free USA shipping <DASH> no minimum order', 'free USA shipping <DASH> 10-piece minimum'),
    (r'No minimum order is too small\. Bulk orders welcome\.', 'Minimum order 10 pieces. Bulk orders welcome.'),
    (r'free design, free shipping, no minimums, and a focus', 'free design, free shipping, a 10-piece minimum, and a focus'),
    (r'free design, free USA shipping, no minimums, no payment until', 'free design, free USA shipping, a 10-piece minimum, no payment until'),
    (r'Free design, free shipping, no minimums\.', 'Free design, free shipping, 10-piece minimum.'),
    (r'Free design, free USA shipping, no minimums\.', 'Free design, free USA shipping, 10-piece minimum.'),
    (r'Free design, free USA shipping, no minimum orders\.', 'Free design, free USA shipping, a 10-piece minimum.'),
    (r'Free design, free USA shipping, no minimum order\.', 'Free design, free USA shipping, 10-piece minimum.'),
    (r'Free design, free USA shipping, no minimum\.', 'Free design, free USA shipping, 10-piece minimum.'),
    (r'Free design <DASH> free shipping <DASH> no minimum', 'Free design <DASH> free shipping <DASH> 10-piece minimum'),
    (r'free design, free shipping, and no minimum order\.', 'free design, free shipping, and a 10-piece minimum.'),
    (r'Free design · Free shipping · No minimums', 'Free design · Free shipping · Minimum 10'),
    (r'Free design &middot; free USA shipping &middot; no minimum order', 'Free design &middot; free USA shipping &middot; 10-piece minimum'),
    (r'on every order <DASH> no minimum</span>', 'on every order <DASH> no order value threshold</span>'),
    (r'All 50 states <DASH> every order, no minimum', 'All 50 states <DASH> every order, from 10 pieces'),
    (r'Shipping on all US orders <DASH> no minimum', 'Shipping on all US orders <DASH> no order value threshold'),
    (r'Free Shipping on all US orders <DASH> no minimum', 'Free Shipping on all US orders <DASH> no order value threshold'),
    (r'shipping is <strong>always free</strong> on every order we ship <DASH> no minimum order value',
     'shipping is <strong>always free</strong> on every order we ship <DASH> no order value threshold'),
    (r'<DASH> no minimum All 50 US states', '<DASH> no order value threshold All 50 US states'),

    # a source comment in the trust bar, not visible text, but it must not be
    # left describing the opposite of what the bar now says
    (r'<!-- Item 4: No Minimums -->', '<!-- Item 4: Minimum order -->'),

    # ── 2026-09-28: the claims this script's own word list could not see ───
    #
    # Everything above searches for the phrase "no minimum". These do not
    # contain it, so the first pass rewrote 610 claims and left these standing
    # -- and one of them was rewritten BY this script into a line that
    # contradicts itself: the footer read "No minimums <DASH> any qty welcome"
    # and the bare-phrase rule at the bottom turned it into
    # "Minimum 10 pieces <DASH> any qty welcome", which states the minimum and
    # withdraws it in the same breath, on all 112 pages.
    #
    # The lesson is that a rewrite has to read the whole sentence it lands in,
    # so each of these replaces the claim rather than a phrase inside it.

    # The footer trust strip, on every page. State the minimum and stop.
    (r'Minimum 10 pieces <DASH> any qty welcome', 'Minimum order 10 pieces'),

    # The product pages' "Why School Programs Choose Us" stat column, x42. The
    # figure was literally 0, which no phrase search would ever find.
    #
    # pages.json holds JSON-ESCAPED html: the quotes are \" and the newlines
    # are the two characters \ and n. A rule written against the pretty form
    # matches nothing and reports success -- the exact failure this file exists
    # to stop -- so these are anchored on the class name and the escaped quote.
    (r'(featured-stat-val\\">)0(</div>)', r'\g<1>10\g<2>'),
    (r'(featured-stat-note\\">)One replacement jersey or a full 50-player program order',
     r'\g<1>A ten-player roster or a full 50-player program order'),

    # /about/'s spec table: the value cell was the single word "None".
    (r'(fbj-ab-stat-val\\">)None(<span>10 jerseys or 500)', r'\g<1>10 pieces\g<2>'),

    # The home page and /faq/ answer the minimum question and then withdraw the
    # answer in the next clause. "Above that" is the whole fix.
    #
    # "orders of any size" is dropped rather than qualified. A hedge in the
    # previous sentence keeps the paragraph honest but leaves the phrase on the
    # page, and the build guard then has to reason about which side of a full
    # stop a ten-anchor sits on. Removing the phrase lets the guard be absolute,
    # which is the same trade moq-10.py already made for free shipping's
    # minimum order VALUE.
    (r'The minimum order is 10 pieces\. (?:Above that we welcome|We welcome) orders of any size <DASH> from',
     'The minimum order is 10 pieces, and above that there is no upper limit <DASH> from'),

    # prices.json's note renders under the price on all 42 product pages.
    # "smaller runs are quoted individually" invites an order of nine.
    (r'at the 10-piece minimum for this rate; smaller runs are quoted individually\.',
     'at the 10-piece minimum, which is the smallest run we make.'),

    # The city and blog FAQ answers state the minimum and then say "any
    # quantity" in the next clause. The claim they carry -- no setup charge at
    # any size of run -- is the owner's and is kept; only the wording that
    # reads as a withdrawal of the minimum changes, so the build check can be
    # absolute about the phrase.
    (r'no setup charge at any quantity', 'no setup charge whatever the quantity'),

    # ── whatever is left: the bare phrases, longest first ──
    (r'No minimum order requirement', 'Minimum order 10 pieces'),
    (r'no minimum order requirement', 'a 10-piece minimum order'),
    (r'No minimum requirements', 'Minimum order 10 pieces'),
    (r'no minimum requirements', 'a 10-piece minimum'),
    (r'No minimum orders', 'Minimum order 10 pieces'),
    (r'no minimum orders', 'a 10-piece minimum order'),
    (r'No minimum order', 'Minimum order 10 pieces'),
    (r'no minimum order', 'a 10-piece minimum order'),
    (r'No minimums', 'Minimum 10 pieces'),
    (r'no minimums', 'a 10-piece minimum'),
    (r'No minimum', 'Minimum 10 pieces'),
    (r'no minimum', 'a 10-piece minimum'),
]

LEFTOVER = re.compile(r'no[\s\\]*-?[\s\\]*(?:strict[\s\\]*)?minimum', re.I)

# The trust bar writes the claim as "<span>No</span> Minimum Order", which no
# text pattern matches. Tags are stripped before the leftover scan so a claim
# cannot hide inside its own markup — that one survived the first full pass.
TAGS = re.compile(r'<[^>]+>')


COMPILED = [pair for pattern, repl in RULES for pair in expand(pattern, repl)]


def apply(text):
    for regex, repl in COMPILED:
        text = regex.sub(repl, text)
    return text


def main():
    check = '--check' in sys.argv
    changed = 0
    leftovers = []
    for rel in FILES:
        path = ROOT / rel
        before = path.read_text(encoding='utf-8')
        after = apply(before)
        flat = re.sub(r'\s+', ' ', TAGS.sub(' ', after))
        for m in LEFTOVER.finditer(flat):
            leftovers.append(f'{rel}: ...{flat[max(0, m.start() - 90):m.end() + 90]}...')
        if after != before:
            n = len(LEFTOVER.findall(before)) - len(LEFTOVER.findall(after))
            changed += n
            if not check:
                path.write_text(after, encoding='utf-8')
            print(f'{rel}: {n} rewritten')
        # the JSON files must still parse
        if rel.endswith('.json'):
            json.loads(after)

    print(f'\n{changed} claims rewritten, {len(leftovers)} left')
    for line in leftovers[:40]:
        print('  LEFT', line)
    return 1 if leftovers else 0


if __name__ == '__main__':
    sys.exit(main())
