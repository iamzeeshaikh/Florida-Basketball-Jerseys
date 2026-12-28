// Flood guard for every form endpoint that sends mail.
//
// Why: on 27 Dec 2026 a bot posted ~800 fake orders and quotes (example.com,
// e.com, x.co ...). Each one sent an office copy AND a confirmation to the fake
// buyer, which bounced, and the shared Gmail account hit its daily sending
// limit -- so on 28 Dec every real customer's form failed.
//
// Rules (owner's, non-negotiable):
//  - Nothing is ever blocked and the client always gets the normal reply.
//  - A test/reserved domain, or one with no MX and no A record, gets no buyer
//    copy; the office copy still goes, subject marked "[Possible spam — why] ".
//    A DNS timeout or error counts as a good address.
//  - Flood mode (this warm instance, sliding 10 min): one client IP over 4
//    submissions, or the instance over 15 in all. Then no buyer copy, and the
//    office copy is marked "[Possible spam — burst] " -- unless the address is
//    also unusable, in which case nothing is sent and the whole submission is
//    written to the function log as JSON, so it can still be recovered.
import { Resolver } from 'node:dns/promises';

const WINDOW_MS = 10 * 60 * 1000;
const PER_IP_MAX = 4;
const INSTANCE_MAX = 15;
const DNS_TIMEOUT_MS = 2500;
const SPAM_PREFIX = /^\s*\[Possible spam[^\]]*\]\s*/i;

const byIp = new Map();
let all = [];
const dnsCache = new Map();

const EMAIL_RE = /^[^\s@,;<>]+@([^\s@,;<>]+\.[^\s@,;<>]+)$/;

function header(req, name) {
  const h = req && req.headers;
  if (!h) return '';
  const v = typeof h.get === 'function' ? h.get(name) : h[name];
  return String(Array.isArray(v) ? v[0] : v || '').trim();
}

export function clientIp(req) {
  return (header(req, 'cf-connecting-ip')
    || header(req, 'x-forwarded-for').split(',')[0].trim()
    || header(req, 'x-real-ip')
    || 'unknown');
}

/** Records this submission and says whether the IP or the instance is flooding. */
function burst(ip, now = Date.now()) {
  all = all.filter((t) => now - t < WINDOW_MS);
  all.push(now);
  const list = (byIp.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  byIp.set(ip, list);
  if (byIp.size > 5000) {
    for (const [k, v] of byIp) if (!v.length || now - v[v.length - 1] >= WINDOW_MS) byIp.delete(k);
  }
  return list.length > PER_IP_MAX || all.length > INSTANCE_MAX;
}

export function domainOf(email) {
  const m = EMAIL_RE.exec(String(email || '').trim());
  return m ? m[1].toLowerCase().replace(/\.$/, '') : '';
}

export function reservedDomain(domain) {
  return /(^|\.)example\.(com|org|net)$/.test(domain)
    || /(^|\.)test\.com$/.test(domain)
    || /\.(test|invalid|localhost|example)$/.test(domain)
    || domain === 'localhost';
}

const DEFINITE = new Set(['ENOTFOUND', 'ENODATA', 'NOTFOUND', 'NODATA']);

async function lookup(fn) {
  try {
    const r = await fn();
    return Array.isArray(r) && r.some((x) => (typeof x === 'string' ? x : x && x.exchange)) ? 'yes' : 'no';
  } catch (err) {
    return err && DEFINITE.has(err.code) ? 'no' : 'unknown';
  }
}

/** true = the domain can take mail (or we could not tell); false = it cannot. */
export async function domainReceivesMail(domain) {
  if (dnsCache.has(domain)) return dnsCache.get(domain);
  const resolver = new Resolver({ timeout: DNS_TIMEOUT_MS, tries: 1 });
  // 'yes' / 'no' are definite answers and get cached; 'unknown' (SERVFAIL,
  // refused, ...) counts as a good address but is asked again next time.
  const check = (async () => {
    const mx = await lookup(() => resolver.resolveMx(domain));
    if (mx !== 'no') return mx;
    return lookup(() => resolver.resolve4(domain));
  })();
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), DNS_TIMEOUT_MS); });
  const answer = await Promise.race([check, timeout]).finally(() => clearTimeout(timer));
  if (answer === null) { try { resolver.cancel(); } catch {} return true; }
  const ok = answer !== 'no';
  if (answer !== 'unknown') {
    if (dnsCache.size > 2000) dnsCache.clear();
    dnsCache.set(domain, ok);
  }
  return ok;
}

/**
 * Call once per submission, after the form's own validation, before any mail.
 *   record: the submitted fields (logged as JSON when nothing is sent)
 * Returns { sendOffice, sendBuyer, reason, tag(subject) }.
 * tag() leaves the subject alone when the guard found nothing, so existing
 * "[Possible spam] " labels keep working; with a reason it replaces them.
 */
export async function guardSubmission(req, email, record = {}, site = '') {
  const ip = clientIp(req);
  const flooding = burst(ip);
  const domain = domainOf(email);
  let bad = '';
  if (!domain) bad = 'bad address';
  else if (reservedDomain(domain)) bad = 'test domain';
  else if (!(await domainReceivesMail(domain))) bad = 'no mail domain';

  let reason = '';
  if (flooding) reason = 'burst';
  else if (bad && bad !== 'bad address') reason = bad; // a malformed address keeps its existing label

  const sendOffice = !(flooding && bad);
  const sendBuyer = !flooding && !bad;
  if (!sendOffice) {
    console.log('[mail-guard] flood + unusable address, nothing sent:', JSON.stringify({
      site, at: new Date().toISOString(), ip, reason: `burst, ${bad}`, email, record,
    }));
  } else if (reason) {
    console.log(`[mail-guard] ${site} ${reason}: ${email} from ${ip}`);
  }
  return {
    sendOffice,
    sendBuyer,
    reason,
    tag: (subject) => (reason
      ? `[Possible spam — ${reason}] ` + String(subject).replace(SPAM_PREFIX, '')
      : subject),
  };
}

/** Files reduced to what is safe and useful in a log line. */
export function fileSummary(files) {
  return (files || []).map((f) => ({
    filename: f && (f.filename || f.name),
    size: f && (f.content ? f.content.length : f.size),
  }));
}

export function _resetForTests() { byIp.clear(); all = []; dnsCache.clear(); }
