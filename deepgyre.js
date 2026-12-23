/**
 * DeepGyre JavaScript SDK — single file, no dependencies.
 *
 *   import { DeepGyre } from './deepgyre.js';
 *
 *   const dg = new DeepGyre();                 // https://deepgyre.com
 *   console.log((await dg.health()).status);
 *
 *   // A developer API key, minted in your account on plans that have it:
 *   const api = new DeepGyre(undefined, { apiKey: '…' });
 *   await api.dataSmartMoney(20);
 *
 * Works in Node 18+ and the browser (both have fetch).
 *
 * Design notes:
 *  - A 429 is retried after Retry-After rather than hammered.
 *  - `available: false` is passed through untouched. The API deliberately
 *    separates "could not compute" from "zero"; flattening that to 0 would
 *    reintroduce the exact bug the platform avoids.
 *  - Nothing is cached here — the server already serves stale-while-revalidate
 *    and reports `data_age_seconds`.
 */

export const VERSION = '1.0.0';

export class DeepGyreError extends Error {
  constructor(status, message, body) {
    super(`HTTP ${status}: ${message}`);
    this.name = 'DeepGyreError';
    this.status = status;
    this.body = body;
  }
}

/** 402 — the route needs a plan the account does not have. */
export class PlanRequired extends DeepGyreError {
  constructor(message, body) { super(402, message, body); this.name = 'PlanRequired'; }
}

/** 429 — retry after `retryAfter` seconds. */
export class RateLimited extends DeepGyreError {
  constructor(message, body, retryAfter) {
    super(429, message, body);
    this.name = 'RateLimited';
    this.retryAfter = retryAfter;
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

export class DeepGyre {
  constructor(baseUrl = 'https://deepgyre.com', opts = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.token = opts.token || null;
    this.apiKey = opts.apiKey || null;      // developer API key (X-API-Key)
    this.timeout = opts.timeout ?? 60000;
    this.maxRetries = opts.maxRetries ?? 3;
  }

  _headers(hasBody) {
    const h = { Accept: 'application/json',
                'User-Agent': `deepgyre-js/${VERSION}` };
    if (hasBody) h['Content-Type'] = 'application/json';
    if (this.token) h.Authorization = `Bearer ${this.token}`;
    if (this.apiKey) h['X-API-Key'] = this.apiKey;
    return h;
  }

  async _request(method, path, { params, body } = {}) {
    let url = this.baseUrl + path;
    if (params) {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) q.append(k, v);
      }
      const s = q.toString();
      if (s) url += `?${s}`;
    }

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.timeout);
      let res;
      try {
        res = await fetch(url, {
          method,
          headers: this._headers(body !== undefined),
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }

      if (res.ok) return res.json();

      let parsed = null;
      const raw = await res.text();
      try { parsed = JSON.parse(raw); } catch { parsed = raw; }
      const msg = (parsed && typeof parsed === 'object')
        ? (parsed.message || JSON.stringify(parsed.detail ?? parsed)) : raw;

      if (res.status === 402) throw new PlanRequired(msg, parsed);
      if (res.status === 429) {
        const wait = Number(res.headers.get('Retry-After') || 5);
        if (attempt < this.maxRetries - 1) {
          await sleep(Math.min(wait, 65) * 1000 + 500);
          continue;
        }
        throw new RateLimited(msg, parsed, wait);
      }
      throw new DeepGyreError(res.status, msg, parsed);
    }
    throw new DeepGyreError(0, 'retries exhausted');
  }

  _get(path, params) { return this._request('GET', path, { params }); }
  _post(path, body, params) { return this._request('POST', path, { body: body || {}, params }); }

  // ── auth ──────────────────────────────────────────────────────────
  /** The live site signs in with an httpOnly cookie and returns no token,
   *  so this throws there; programs use `apiKey` and the data* methods. */
  async login(email, password) {
    const out = await this._post('/api/v1/auth/login', { email, password });
    const tok = out.token || out.access_token;
    if (!tok) throw new DeepGyreError(200, 'login returned no token', out);
    this.token = tok;
    return tok;
  }
  entitlements() { return this._get('/api/v1/auth/entitlements'); }

  // ── system ────────────────────────────────────────────────────────
  health() { return this._get('/api/v1/health'); }
  /** Admin sign-in required. `quota` means a valid key with no units left — not the same as `down`. */
  sources() { return this._get('/api/v1/sources'); }

  // ── market ────────────────────────────────────────────────────────
  protocolRevenue(limit = 100) { return this._get('/api/v1/market/defi/revenue', { limit }); }
  protocol(slug) { return this._get(`/api/v1/market/defi/revenue/${slug}`); }
  /** Check `available` per metric — some decline rather than publish a value
   *  computed from an incomplete input. */
  onchainMetrics() { return this._get('/api/v1/market/onchain/metrics'); }
  /** Needs the `regime` plan tab. */
  regime() { return this._get('/api/v1/market/regime'); }
  /** Needs the `whale` plan tab. */
  smartMoney() { return this._get('/api/v1/market/smart-money'); }
  pulse() { return this._get('/api/v1/market/pulse'); }

  // ── wallet & entity ───────────────────────────────────────────────
  walletProfile(address, chain = 'ethereum') {
    return this._get(`/api/v1/wallet/profile/${chain}/${address}`);
  }
  walletFlow(address, chain = 'ethereum', limit = 300) {
    return this._post('/api/v1/wallet/flow', { chain, address, limit });
  }
  /** `found: false` means unknown — the API does not guess. */
  label(address) { return this._get(`/api/v1/intelligence/label/${address}`); }
  entityLinks(address, limit = 50) {
    return this._get(`/api/v1/intelligence/entity/links/${address}`, { limit });
  }

  // ── alerts ────────────────────────────────────────────────────────
  alertRules() { return this._get('/api/v1/intelligence/alerts/rules'); }
  /** `symbol` is a ticker for market metrics, or an address / protocol slug
   *  for on-chain ones (wallet_balance, tvl, cohort_buyers, …). */
  createAlertRule(symbol, metric, op, threshold, note = '') {
    return this._post('/api/v1/intelligence/alerts/rules',
                      { symbol, metric, op, threshold, note });
  }

  // ── developer data API (X-API-Key) ────────────────────────────────
  // Every response carries X-API-Calls-Used / X-API-Calls-Limit; a key past
  // its monthly quota answers 429, a revoked one 401.
  /** Wallets ranked by measured earliness (not profit); limit 10..200. */
  dataSmartMoney(limit = 100) {
    return this._get('/api/v1/data/smart-money/leaderboard', { limit });
  }
  /** Largest net buyers and sellers of an Ethereum token; limit 5..60. */
  dataTokenMap(contract, limit = 30) {
    return this._get('/api/v1/data/token-map/' + encodeURIComponent(contract), { limit });
  }
  /** The curated entity book; total_usd_value null = never aggregated. */
  dataEntities() { return this._get('/api/v1/data/entities'); }
  /** One address's label; null means unknown, never a guess. */
  dataLabel(address) {
    return this._get('/api/v1/data/label/' + encodeURIComponent(address));
  }
  /** Every read-only tool and its arguments. */
  dataTools() { return this._get('/api/v1/data/tools'); }
  /** Run one tool, e.g. dataTool('top_traders', {chain: 'solana', window: '30d'}). */
  dataTool(name, args = {}) { return this._post('/api/v1/data/tools/' + encodeURIComponent(name), args); }
}

export default DeepGyre;
