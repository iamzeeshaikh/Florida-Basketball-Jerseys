// Google Merchant Center feed for floridabasketballjerseys.com → public/merchant-feed.xml
// Source of truth is src/data/catalogue.json (the same prices the product pages render).
// Each item is a 10-piece multipack because the cart's minimum is 10 and every product page
// shows "10 jerseys × $X = $Y"; the feed price is that same 10-piece total.
// Run after any price or catalogue change: node scripts/build-merchant-feed.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src/data/catalogue.json"), "utf8"));
const SITE = "https://floridabasketballjerseys.com";
const MOQ = 10;
const BRAND = "Florida Basketball Jerseys";
// Shipping mirrors /shipping-policy/: free to every US address, 1–2 weeks production, 3–7 days carrier.
const SHIPPING = { country: "US", price: "0.00 USD", minHandling: 5, maxHandling: 10, minTransit: 3, maxTransit: 7 };
// Google product taxonomy ids by category slug.
const CATEGORY_IDS = {
  "basketball-shorts": 207,            // Apparel & Accessories > Clothing > Shorts
  "basketball-shirts": 212,            // Apparel & Accessories > Clothing > Shirts & Tops
  "basketball-tank-tops": 212,
};
const DEFAULT_CATEGORY_ID = 5322;      // sports uniforms / jerseys (same id as the sister sites)

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const text = (html) => String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const money = (n) => `${n.toFixed(2)} USD`;

const items = catalogue
  .filter((p) => p.stockStatus === "instock" && Number(p.price) > 0)
  .map((p) => {
    const unit = Number(p.price);
    const primary = p.categories[0] ?? { name: "Basketball Uniforms", slug: "" };
    const name = p.name.trim();
    const isYouth = /\b(youth|kids|boys|girls)\b/i.test(name);
    const image = SITE + p.imgSrc.replace("-324x324", "-1200x1200");
    let description = text(p.shortDescription || p.excerpt || "");
    if (description.length > 4900) description = description.slice(0, 4897).replace(/\s+\S*$/, "") + "...";
    return `    <item>
      <g:id>${esc(p.sku)}</g:id>
      <g:title>${esc(name)}</g:title>
      <g:description>${esc(description)}</g:description>
      <g:link>${esc(SITE + p.url)}</g:link>
      <g:image_link>${esc(image)}</g:image_link>
      <g:availability>in_stock</g:availability>
      <g:condition>new</g:condition>
      <g:price>${money(unit * MOQ)}</g:price>
      <g:multipack>${MOQ}</g:multipack>
      <g:brand>${esc(BRAND)}</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:google_product_category>${CATEGORY_IDS[primary.slug] ?? DEFAULT_CATEGORY_ID}</g:google_product_category>
      <g:product_type>${esc(primary.name)}</g:product_type>
      <g:age_group>${isYouth ? "kids" : "adult"}</g:age_group>
      <g:gender>unisex</g:gender>
      <g:color>Custom</g:color>
      <g:size>Custom sizes</g:size>
      <g:is_bundle>no</g:is_bundle>
      <g:shipping><g:country>${SHIPPING.country}</g:country><g:price>${SHIPPING.price}</g:price><g:min_handling_time>${SHIPPING.minHandling}</g:min_handling_time><g:max_handling_time>${SHIPPING.maxHandling}</g:max_handling_time><g:min_transit_time>${SHIPPING.minTransit}</g:min_transit_time><g:max_transit_time>${SHIPPING.maxTransit}</g:max_transit_time></g:shipping>
    </item>`;
  });

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${esc(BRAND)}</title>
    <link>${SITE}/</link>
    <description>Custom basketball jerseys, uniforms, shorts and shooting shirts for Florida teams</description>
${items.join("\n")}
  </channel>
</rss>
`;
const out = path.join(root, "public/merchant-feed.xml");
fs.writeFileSync(out, xml);
console.log(`merchant feed: ${items.length} items → ${path.relative(root, out)}`);
