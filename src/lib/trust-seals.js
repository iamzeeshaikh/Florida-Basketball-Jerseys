/*
 * The trust seals: four promises and the "We accept PayPal" mark, the same
 * block californiasoccerjerseys.com shows (owner, 2026-10-16: the checkout is
 * to be "in order like California Soccer Jerseys" and the seals are mandatory).
 *
 * One source, src/data/trust-seals.html, read here for the product pages and
 * the footer, and by scripts/cart-templates.py for the cart and checkout
 * panels — those are hydrated client-side from assets/cart-templates.json, so
 * the Python bake is the only way into them. Edit the HTML file, never a copy.
 *
 * The copy is this site's own: free shipping is to every US address (shipping
 * policy); the design proof is "within 24 hours", the line all 42 product
 * pages already carry. What is deliberately NOT here: card logos (no card is
 * taken on this site — the PayPal invoice is raised by hand after the proof
 * is approved), third-party seals or memberships, and any cash icon.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

const FILE = path.join(process.cwd(), 'src', 'data', 'trust-seals.html');
const LIGHT = readFileSync(FILE, 'utf8').trim();

if (!LIGHT.includes('trust-seals--light')) {
  throw new Error('trust-seals.html must be the light variant; the dark one is derived from it');
}

/** @param {'light'|'dark'} variant */
export function trustSeals(variant = 'light') {
  return variant === 'dark' ? LIGHT.replace('trust-seals--light', 'trust-seals--dark') : LIGHT;
}

/** Everything a page or template that carries the seals must contain. */
export const SEAL_MARKERS = ['Secure Checkout', 'Satisfaction', 'Free Shipping', 'Free Mockup', 'We accept', 'PayPal'];
