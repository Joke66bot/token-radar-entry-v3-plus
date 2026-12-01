// Launch Multiple Radar: the value model (v3-plus).
//
// The question this board answers: if a protocol that records no token issued one today, what would
// the market plausibly pay for it? The model never invents a number from a name. It prices every
// pre-token protocol off the snapshot's own evidence, after an audit, in five moves a reader can
// check:
//
//   0. The audit. Of the snapshot's protocols, the ones that already record a token are the peer
//      evidence, never the ranked. Of the ones that record none, a large share are not launch
//      candidates at all — centralized exchanges, bridges and wrapped-asset products, staking and
//      restaking products, stablecoin and BTC wrappers, staked products of ecosystems whose token
//      already trades, and earlier versions of projects the board already covers — because their
//      value accrues to a company or to a token that already trades. The board ranks what remains.
//      A handful of the remainder exist in the snapshot only under a versioned name (an "Aera V3",
//      a "BDEX V3") although their project records no token in any version: the audit ranks the
//      current deployment of each such project instead of pretending the project is absent, and
//      leaves the superseded deployment off, so no project is counted twice. The audit's own
//      counts are computed from the snapshot and printed in the dashboard's Method view. The
//      audit governs the early board below the floor; the watchlist itself is the gate's floor
//      and is covered in full even where the house's own list kept a staking or wrapper product
//      (it kept three), and the dashboard names those rows rather than hiding them.
//   1. Peer multiple. Every protocol in the snapshot whose token already trades and which records
//      both a market cap and a TVL gives one observation: mcap_usd / tvl_usd, winsorized on BOTH
//      tails — clamped at the peer set's 5th and 90th percentiles — so neither an artifact-priced
//      token (market cap hundreds of times the TVL the tracker sees) nor a near-zero ratio from a
//      mis-recorded TVL can move the evidence. Within a category, the median of those ratios is
//      what the market currently pays per dollar of TVL for that kind of protocol. A category is
//      shrunk toward the global median with weight n / (n + K), and K itself grows with the
//      category's own dispersion: a category whose peers agree is trusted sooner than one whose
//      peers are scattered, however many there are. A category with no tokenized peer uses the
//      global median outright.
//   2. Base value = tvl_usd x the protocol's category multiple.
//   3. Momentum. Seven-day TVL growth scales the base, with diminishing returns: the first 30
//      points of growth or decline count in full, points beyond count at half weight, and the
//      input is clamped to [-40, +80] percent first. A hot week is evidence; a vertical one is
//      not five times the evidence.
//   4. Tenure and reach. Age since listed_at enters on a log scale (a protocol tracked for years
//      with no token is a more credible launch candidate than one listed last month), and each
//      additional chain beyond the first adds a small reach premium, capped.
//   5. Sanity cap and evidence band. No implied value may exceed what the model's own most
//      generous reading allows — TVL x the winsorized ratio cap x the maximum momentum, tenure
//      and reach factors. And every row carries a band computed from its own evidence: the wider
//      its category's peers are dispersed, the fewer of them there are, and the more of its own
//      record is unreported, the wider the band. As a cross-check, each row also states where its
//      finished implied multiple sits inside the distribution of the peers' own ratios.
//
// implied = round(tvl x multiple x momentum x tenure x reach), capped as in move 5. Every factor
// and every audit decision is stored on the row or in the data file, so the dashboard can show
// the whole derivation and the page recomputes it live.
//
// v3-plus notes: the pricing above is v3's, untouched — every implied value on this board is
// v3's number. What the plus edition adds is around it, not inside it: each row's written
// dossier also reads the protocol's position inside its own category (its rank by TVL among
// the board's pre-token rows of that category, and its size against the median TVL of the
// category's tokenized peers), and the data file carries a board-wide summary of the move-5
// cross-check — where the finished claims sit, collectively, inside the peers' own ratio
// distribution — which the dashboard's Method view prints. No new factor, no new number.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, printed in the dashboard's methodology view. */
export const MODEL = {
  shrink_k: 10,
  momentum_weight: 0.45,
  momentum_floor: -40,
  momentum_cap: 80,
  momentum_kink: 30,
  momentum_beyond_weight: 0.5,
  tenure_floor: 0.85,
  tenure_range: 0.35,
  tenure_scale_days: 1825,
  unknown_age_days: 270,
  reach_per_chain: 0.02,
  reach_max_chains: 6,
  winsor_low_pct: 5,
  winsor_high_pct: 90,
  cap_tenure_days: 3650,
  band_base: 0.14,
  band_per_spread: 0.1,
  band_spread_cap: 3.0,
  band_thin_peers: 0.06,
  band_one_peer: 0.12,
  band_no_peers: 0.18,
  band_unknown_age: 0.04,
  band_unknown_change: 0.03,
} as const;

export const MODEL_VERSION = 'launch-multiple-4';

/** How many already-trading protocols the Live view carries, by market cap. */
export const LIVE_ROWS = 32;

/** The board's top rows carry the extended farm plan (a second-chain step and an exit drill). */
export const FEATURED_ROWS = 25;

/**
 * One category's peer evidence: how many tokenized peers, their median multiple, how widely
 * they are dispersed (the log of the ratio between the quartiles of their winsorized ratios),
 * and the multiple the model actually uses after shrinkage.
 */
export interface CategoryMultiple {
  category: string;
  peers: number;
  median: number | null;
  spread: number;
  used: number;
}

/** The full peer table: the global median, the winsor bounds, and every category's evidence. */
export interface PeerTable {
  global_median: number;
  global_spread: number;
  ratio_cap: number;
  ratio_floor: number;
  peer_count: number;
  /** Every peer's winsorized ratio, sorted: the distribution the cross-check percentile reads. */
  peer_ratios: number[];
  categories: CategoryMultiple[];
}

/**
 * Board context for one row's written dossier: facts about the protocol's position that only
 * exist relative to the rest of the board and the snapshot — never inputs to its price.
 */
export interface DetailContext {
  /** The row's rank by TVL among the board's rows in its own category, 1-based. */
  category_rank: number;
  /** How many of the board's rows share its category. */
  category_rows: number;
  /** The median TVL of its category's tokenized peers, or null when it has none. */
  peer_tvl_median: number | null;
  /** Whether the snapshot's watchlist names it (its TVL clears the floor by construction). */
  watchlist: boolean;
  /** The snapshot's watchlist floor, in dollars. */
  floor_usd: number;
}

/**
 * The board-wide reading of the move-5 cross-check: where all the finished claims sit inside
 * the distribution of the peers' own ratios. Printed in the dashboard's Method view.
 */
export interface CrossCheck {
  median_percentile: number;
  min_percentile: number;
  max_percentile: number;
  /** Rows whose claim sits between the peers' quartiles (the 25th to 75th percentile). */
  interquartile_rows: number;
}

/** The per-protocol reading the detail view renders: what it is, and the model's case for the row. */
export interface RowDetail {
  /** One short line for the spotlight cards: the strongest single reason this row ranks here. */
  headline: string;
  /** What the protocol is, from its own record. */
  what: string;
  /** What drives the implied value, factor by factor, with the figures. */
  drivers: string[];
  /** The launch-likelihood signals in its record. */
  signals: string[];
  /** The honest caveats against the row. */
  risks: string[];
}

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  token_status: 'pre-token';
  implied_value_usd: number;
  band_low_usd: number;
  band_high_usd: number;
  /** The band's half-width as a fraction of the point value (0.28 reads as /1.28 to x1.28). */
  band_width: number;
  multiple: number;
  peer_count: number;
  base_value_usd: number;
  momentum_multiplier: number;
  tenure_multiplier: number;
  reach_multiplier: number;
  /** Where the row's finished implied multiple sits among the peers' own ratios, 0 to 100. */
  peer_percentile: number;
  confidence: 'A' | 'B' | 'C';
  detail: RowDetail;
  farm_steps: string[];
}

/** A protocol whose token already trades: shown with the market's own numbers, never ranked. */
export interface LiveRow {
  slug: string;
  name: string;
  symbol: string | null;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
  mcap_tvl: number;
}

/** One line of the coverage audit: why a group of pre-token protocols is not on the board. */
export interface AuditBucket {
  reason: string;
  count: number;
}

/** The coverage audit, move 0 of the model: every protocol in the snapshot accounted for. */
export interface Audit {
  scanned: number;
  tokenized: number;
  peer_set: number;
  pre_token: number;
  board_rows: number;
  watchlist_rows: number;
  early_rows: number;
  excluded: AuditBucket[];
  /** The versioned deployments the audit ranked: the current deployment of a tokenless project. */
  recovered: string[];
  /**
   * Watchlist rows whose own category the audit would exclude below the floor. The watchlist is
   * the gate's floor — every one of its slugs must be ranked — so they stay, and are named here
   * rather than quietly carried.
   */
  watchlist_flagged: string[];
}

/** Everything data.js carries for the dashboard. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model: typeof MODEL;
  peers: PeerTable;
  audit: Audit;
  crosscheck: CrossCheck;
  watchlist_size: number;
  protocol_count: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_usd: number;
  rows: BoardRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Whole days from listed_at to as_of, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A compact dollar figure for generated prose: $2.76B, $154M, $812K, $940. */
function usdShort(n: number): string {
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** A human age for generated prose: 3.1 years, 14 months, 45 days. */
function ageText(days: number | null): string {
  if (days === null) return 'an unreported span';
  if (days >= 730) return `${(days / 365).toFixed(1)} years`;
  if (days >= 60) return `${Math.round(days / 30.4)} months`;
  return `${days} days`;
}

/**
 * The log-spread of a set of ratios: ln(p75 / p25), the dispersion the shrinkage and the band
 * both read. Ratios are floored at 0.05 for this one purpose, because a peer ratio under five
 * cents on the dollar is a recording artifact (the winsor floor itself sits there), and letting
 * it into a logarithm would let one artifact declare a whole category chaotic.
 */
function logSpread(ratios: number[]): number {
  if (ratios.length < 4) return 0;
  const sorted = ratios.map((r) => Math.max(r, 0.05)).sort((x, y) => x - y);
  const q = (f: number): number => sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))]!;
  const lo = q(0.25);
  const hi = q(0.75);
  if (lo <= 0 || hi <= lo) return 0;
  return Math.log(hi / lo);
}

/**
 * The peer evidence: for every category, the tokenized protocols' mcap/TVL ratios, their median,
 * their dispersion, and the shrunk multiple the model actually uses. Categories with no tokenized
 * peer use the global median outright.
 */
export function peerTable(snapshot: Snapshot): PeerTable {
  const raw: { category: string; ratio: number }[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    raw.push({ category: p.category ?? 'Uncategorized', ratio: p.mcap_usd / p.tvl_usd });
  }
  // Winsorize at both tails of the peer set: the 90th percentile above, the 5th below. One peer
  // whose market cap is hundreds of times its recorded TVL (a token priced on other venues, a
  // TVL the tracker barely sees) is a pricing artifact, not evidence about what a dollar of TVL
  // is worth; and a ratio of almost zero usually means a mis-recorded TVL, not a protocol the
  // market values at nothing. Neither may a category median rest on.
  const sortedRatios = raw.map((r) => r.ratio).sort((x, y) => x - y);
  const ratioCap = sortedRatios.length > 0 ? sortedRatios[Math.min(sortedRatios.length - 1, Math.floor((MODEL.winsor_high_pct / 100) * sortedRatios.length))]! : 3;
  const ratioFloor = sortedRatios.length > 0 ? sortedRatios[Math.floor((MODEL.winsor_low_pct / 100) * sortedRatios.length)]! : 0.01;
  const ratiosByCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const r of raw) {
    const ratio = Math.min(Math.max(r.ratio, ratioFloor), ratioCap);
    all.push(ratio);
    const list = ratiosByCategory.get(r.category);
    if (list === undefined) ratiosByCategory.set(r.category, [ratio]);
    else list.push(ratio);
  }
  const globalMedian = all.length > 0 ? median(all) : 0.2;
  const globalSpread = logSpread(all);
  const categories: CategoryMultiple[] = [];
  const boardCategories = new Set(snapshot.protocols.map((p) => p.category ?? 'Uncategorized'));
  for (const category of boardCategories) {
    const ratios = ratiosByCategory.get(category) ?? [];
    const med = ratios.length > 0 ? median(ratios) : null;
    // A category with fewer than four peers has no measurable dispersion of its own: it borrows
    // the global spread, so a single peer — however quiet it looks — cannot earn a narrow band.
    const spread = ratios.length >= 4 ? logSpread(ratios) : globalSpread;
    // Dispersion-aware shrinkage: the pull toward the global median is K = shrink_k lifted by
    // a quarter of the category's capped log-spread. Peers who agree are believed quickly;
    // peers who scatter are believed slowly, and their category borrows the global median's
    // steadiness.
    const kEff = MODEL.shrink_k * (1 + Math.min(spread, MODEL.band_spread_cap) / 4);
    const used = med === null ? globalMedian : (ratios.length * med + kEff * globalMedian) / (ratios.length + kEff);
    categories.push({ category, peers: ratios.length, median: med === null ? null : round4(med), spread: round4(spread), used: round4(used) });
  }
  categories.sort((a, b) => b.peers - a.peers || (a.category < b.category ? -1 : 1));
  return {
    global_median: round4(globalMedian),
    global_spread: round4(globalSpread),
    ratio_cap: round4(ratioCap),
    ratio_floor: round4(ratioFloor),
    peer_count: all.length,
    peer_ratios: [...all].sort((x, y) => x - y).map(round4),
    categories,
  };
}

/** A protocol records no token when all three token fields are null. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/**
 * Categories that are a claim on another asset or another protocol's token, not a launch
 * candidate of their own: bridges and wrapped-asset products, every staking flavour (a staking
 * pool's TVL is other people's staked coins, exactly as a liquid staking token's is), and the
 * wrappers of stablecoins and BTC. v2 named only the first five; the audit adds the rest, which
 * are the same products under neighbouring category names.
 */
const DERIVATIVE_CATEGORIES = new Set([
  'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'Canonical Bridge', 'Bridge',
  'Restaking', 'Staking Pool', 'Stablecoin Wrapper', 'Cross Chain Bridge', 'Anchor BTC', 'Decentralized BTC',
]);
/** Exchange names: a product that begins with one is the exchange's own, as the watchlist rule holds. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/**
 * The versioned deployments the audit ranks: each is the current (largest) deployment of a
 * project that records no token in any version and exists in the snapshot only under a
 * versioned name, so refusing it would erase a real protocol, not a duplicate. The superseded
 * deployments of the same projects (Aera V2 beside Aera V3; Bucket Protocol V2 beside the
 * already-ranked Bucket CDP) stay off: one project, one row.
 */
export const RECOVERED_VERSIONED: ReadonlyMap<string, string> = new Map([
  ['rocketswap-anubis-v2', 'the only deployment of RocketSwap Anubis in the snapshot; the DEX project records no token'],
  ['aera-v3', 'the current deployment of Aera, a tokenless onchain capital allocator; Aera V2 is its superseded deployment'],
  ['bdex-v3', 'the only deployment of BDEX in the snapshot; the DEX project records no token'],
  ['rysk-v12', 'the live vault generation of Rysk, a tokenless options protocol; no other Rysk deployment is recorded'],
  ['metric-v1', 'the only deployment of Metric in the snapshot; the DEX project records no token'],
  ['privacy-pools-v1', 'the only deployment of Privacy Pools in the snapshot; the project records no token'],
  ['bulbaswap-v3', 'the only deployment of BulbaSwap in the snapshot; the DEX project records no token'],
  ['potatoswap-v2', 'the only deployment of PotatoSwap in the snapshot; the DEX project records no token'],
  ['royco-v2', 'the only deployment of Royco in the snapshot; the yield protocol records no token'],
]);

/**
 * Why a pre-token protocol is not a launch candidate, or null when it is one. The order is the
 * audit's attribution order: the first reason that holds is the one the audit counts.
 */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (p.category === 'CEX') return 'Centralized exchanges';
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) {
    if (p.category.includes('Bridge')) return 'Bridges and wrapped-asset products';
    if (p.category === 'Stablecoin Wrapper' || p.category === 'Anchor BTC' || p.category === 'Decentralized BTC') {
      return 'Stablecoin and BTC wrappers';
    }
    return 'Staking, restaking and staking-pool products';
  }
  if (WRAPPED_WORD.test(p.name)) return 'Staked or wrapped products by name';
  if (EXCHANGE_PREFIX.test(p.name)) return 'Exchange house products';
  if (VERSIONED.test(p.name) && !RECOVERED_VERSIONED.has(p.slug)) return 'Earlier versions of a project the board already covers';
  return null;
}

/**
 * Whether a below-floor protocol may join the board as an early find: pre-token and not excluded
 * by the audit. Watchlist rows bypass this test: the gate requires every one of them, and the
 * watchlist's own rule already applied the same exclusions above the floor.
 */
export function isEarlyCandidate(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

/** The coverage audit: every protocol in the snapshot accounted for, in the model's own terms. */
export function auditSnapshot(snapshot: Snapshot): Audit {
  const watch = new Set(snapshot.watchlist);
  const buckets = new Map<string, number>();
  let tokenized = 0;
  let preToken = 0;
  let boardRows = 0;
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) {
      tokenized++;
      continue;
    }
    preToken++;
    if (watch.has(p.slug)) {
      boardRows++;
      continue;
    }
    const reason = exclusionReason(p);
    if (reason === null) boardRows++;
    else buckets.set(reason, (buckets.get(reason) ?? 0) + 1);
  }
  const excluded = [...buckets.entries()]
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count || (a.reason < b.reason ? -1 : 1));
  const recovered = snapshot.protocols.filter((p) => RECOVERED_VERSIONED.has(p.slug)).map((p) => p.name);
  const watchlistFlagged = snapshot.protocols
    .filter((p) => watch.has(p.slug) && p.category !== null && DERIVATIVE_CATEGORIES.has(p.category))
    .map((p) => p.name);
  return {
    scanned: snapshot.protocols.length,
    tokenized,
    peer_set: snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0).length,
    pre_token: preToken,
    board_rows: boardRows,
    watchlist_rows: snapshot.watchlist.length,
    early_rows: boardRows - snapshot.watchlist.length,
    excluded,
    recovered,
    watchlist_flagged: watchlistFlagged,
  };
}

/** Seven-day growth after the clamp and the diminishing-returns kink: the momentum input. */
export function effectiveGrowth(change: number): number {
  const c = Math.min(MODEL.momentum_cap, Math.max(MODEL.momentum_floor, change));
  if (c > MODEL.momentum_kink) return MODEL.momentum_kink + (c - MODEL.momentum_kink) * MODEL.momentum_beyond_weight;
  if (c < -MODEL.momentum_kink) return -MODEL.momentum_kink + (c + MODEL.momentum_kink) * MODEL.momentum_beyond_weight;
  return c;
}

/** The four factors, the implied value and the evidence band for one protocol. */
export function scoreProtocol(
  p: SnapshotProtocol,
  asOf: string,
  peers: PeerTable,
): {
  implied: number; base: number; multiple: number; peerCount: number; spread: number;
  momentumMult: number; tenureMult: number; reachMult: number; age: number | null;
  bandWidth: number; percentile: number;
} {
  const cat = peers.categories.find((c) => c.category === (p.category ?? 'Uncategorized'));
  const multiple = cat?.used ?? peers.global_median;
  const peerCount = cat?.peers ?? 0;
  const spread = cat?.spread ?? peers.global_spread;
  const base = p.tvl_usd * multiple;
  const momentumMult = round4(1 + (effectiveGrowth(p.change_7d ?? 0) / 100) * MODEL.momentum_weight);
  const age = ageDays(asOf, p.listed_at);
  const ageForTenure = age ?? MODEL.unknown_age_days;
  const tenureMult = round4(MODEL.tenure_floor + MODEL.tenure_range * (Math.log(1 + Math.max(0, ageForTenure)) / Math.log(1 + MODEL.tenure_scale_days)));
  const reachMult = round4(1 + Math.min(Math.max(p.chains.length - 1, 0), MODEL.reach_max_chains) * MODEL.reach_per_chain);
  // Sanity cap: the most this model may ever claim for a dollar of this protocol's TVL is the
  // winsorized ratio cap lifted by the largest momentum, tenure (at ten years) and reach factors
  // the model can produce. A row whose arithmetic runs past that edge is pulled back to it: the
  // cap binds only where the inputs themselves are already at their extremes.
  const maxMomentum = 1 + (effectiveGrowth(MODEL.momentum_cap) / 100) * MODEL.momentum_weight;
  const maxTenure = MODEL.tenure_floor + MODEL.tenure_range * (Math.log(1 + MODEL.cap_tenure_days) / Math.log(1 + MODEL.tenure_scale_days));
  const maxReach = 1 + MODEL.reach_max_chains * MODEL.reach_per_chain;
  const cap = p.tvl_usd * peers.ratio_cap * maxMomentum * maxTenure * maxReach;
  const implied = Math.max(1, Math.min(Math.round(base * momentumMult * tenureMult * reachMult), Math.floor(cap)));
  // The evidence band: wider when the category's peers are dispersed, thinner in count, or when
  // the protocol's own age or growth goes unreported. The width is a fraction of the point
  // value, applied as /(1 + w) below and x(1 + w) above, so it reads the same both ways.
  let w = MODEL.band_base + MODEL.band_per_spread * Math.min(spread, MODEL.band_spread_cap);
  w += peerCount >= 6 ? 0 : peerCount >= 2 ? MODEL.band_thin_peers : peerCount === 1 ? MODEL.band_one_peer : MODEL.band_no_peers;
  if (age === null) w += MODEL.band_unknown_age;
  if (p.change_7d === null) w += MODEL.band_unknown_change;
  const bandWidth = round4(Math.min(0.85, Math.max(0.18, w)));
  // The cross-check: where the finished claim, as a multiple of TVL, sits among the peers' own
  // winsorized ratios. A claim at the 60th percentile is an ordinary claim by the market's own
  // standards; one at the 99th is the model leaning on its factors, and the row says so.
  const claim = implied / p.tvl_usd;
  const below = peers.peer_ratios.filter((r) => r < claim).length;
  const percentile = peers.peer_ratios.length > 0 ? Math.round((100 * below) / peers.peer_ratios.length) : 50;
  return { implied, base: Math.round(base), multiple, peerCount, spread, momentumMult, tenureMult, reachMult, age, bandWidth, percentile };
}

/** How much to trust a row's number, from the width of the band its evidence earns. */
function confidenceFor(bandWidth: number): 'A' | 'B' | 'C' {
  if (bandWidth <= 0.34) return 'A';
  if (bandWidth <= 0.58) return 'B';
  return 'C';
}

// ---------------------------------------------------------------------------
// The per-protocol reading. Every sentence is generated from the protocol's
// own snapshot record and its scored factors — its category says what it is,
// its chains and TVL say its scale, its age and growth say its momentum, and
// its category's peer evidence says how hard the number may lean. Nothing is
// written by hand per protocol, and nothing is claimed that the record does
// not carry.
// ---------------------------------------------------------------------------

/** What a protocol of this family does, in a clause the "what it is" sentence can carry. */
function familyPhrase(family: FarmFamily): string {
  switch (family) {
    case 'lending': return 'users supply assets and borrow against them, and the protocol intermediates the two sides';
    case 'dex': return 'users trade against its liquidity pools, and the protocol intermediates the swaps';
    case 'vault': return 'users deposit into its vaults, and the protocol puts the deposits to work for yield';
    case 'bridge': return 'users move assets between chains through it';
    case 'rwa': return 'it brings off-chain assets and their yield on chain for users to hold';
    case 'derivatives': return 'users trade leveraged or hedged positions against its markets';
    case 'staking': return 'users stake assets through it and it operates the staking position';
    case 'curator': return 'it curates vaults on lending markets, allocating depositors\u2019 capital across them and taking the allocation risk decisions itself';
    case 'stable': return 'users hold its yield-bearing stable asset, minted against deposited collateral';
    case 'chain': return 'it is infrastructure its users transact through directly, rather than a single market';
    default: return 'users deposit and transact through its own app, and the protocol intermediates that activity';
  }
}

/** The full per-protocol reading for one scored row. */
export function detailFor(
  p: SnapshotProtocol,
  s: ReturnType<typeof scoreProtocol>,
  cat: CategoryMultiple | undefined,
  peers: PeerTable,
  ctx: DetailContext,
): RowDetail {
  const catName = p.category ?? 'Uncategorized';
  const chainText = p.chains.length === 0 ? 'no chain named in the record' : p.chains.length === 1 ? `on ${p.chains[0]}` : `across ${p.chains.length} chains (${p.chains.slice(0, 3).join(', ')}${p.chains.length > 3 ? ', \u2026' : ''})`;
  const growthText = p.change_7d === null
    ? 'its seven-day TVL change is not reported'
    : `its TVL ${p.change_7d >= 0 ? 'grew' : 'fell'} ${Math.abs(p.change_7d).toFixed(1)}% over the last seven days`;
  const what =
    `${p.name} is a ${catName.toLowerCase()} protocol: ${familyPhrase(familyOf(p.category))}. It runs ${chainText}, ` +
    `holds ${usdShort(p.tvl_usd)} of TVL, and has been tracked for ${ageText(s.age)} with no token recorded; ${growthText}.`;

  const medText = cat !== undefined && cat.median !== null ? ` (raw median ${cat.median.toFixed(3)}x)` : '';
  const drivers: string[] = [
    `Base: ${usdShort(p.tvl_usd)} of TVL x the ${catName} multiple of ${s.multiple.toFixed(3)}x — the shrunk median of ${s.peerCount} tokenized ${catName} peer${s.peerCount === 1 ? '' : 's'}${medText} — sets the base at ${usdShort(s.base)}.`,
    p.change_7d === null
      ? `Momentum: no seven-day change is reported, so the model applies x${s.momentumMult.toFixed(4)} — no credit and no penalty for a figure it does not have.`
      : `Momentum: TVL ${p.change_7d >= 0 ? 'grew' : 'fell'} ${Math.abs(p.change_7d).toFixed(2)}% in seven days; the diminishing-returns curve turns that into x${s.momentumMult.toFixed(4)} — the first 30 points count in full, the rest at half weight.`,
    s.age === null
      ? `Tenure: DefiLlama reports no listing date, so tenure is scored at the model's ${MODEL.unknown_age_days}-day default, x${s.tenureMult.toFixed(4)}, and the row's band is widened for the gap.`
      : `Tenure: ${ageText(s.age)} tracked with no token; the log tenure curve pays x${s.tenureMult.toFixed(4)} for that runway — long pre-token operation is the profile this radar exists to find.`,
    `Reach and cross-check: live on ${p.chains.length} chain${p.chains.length === 1 ? '' : 's'} (x${s.reachMult.toFixed(4)}), and the finished claim of ${(s.implied / p.tvl_usd).toFixed(3)}x TVL sits at the ${s.percentile}th percentile of the ${peers.peer_count} tokenized peers' own mcap/TVL ratios.`,
  ];

  const signals: string[] = [];
  if (s.age !== null && s.age >= 730) signals.push(`Has operated ${ageText(s.age)} with no token — the long, funded, pre-launch runway that most often ends in a launch.`);
  else if (s.age !== null && s.age >= 365) signals.push(`A full ${ageText(s.age)} of operation with no token recorded: past the experiment stage, still pre-launch.`);
  if (p.change_7d !== null && p.change_7d >= 5) signals.push(`TVL is growing into the window — up ${p.change_7d.toFixed(1)}% in seven days — which is when protocols prefer to launch.`);
  if (p.chains.length >= 4) signals.push(`Distribution across ${p.chains.length} chains means a launch would meet an existing multi-chain user base, not a single pool.`);
  if (s.peerCount >= 6) signals.push(`The ${catName} category already has ${s.peerCount} tokenized peers: this kind of protocol demonstrably does launch tokens, at a median of ${cat?.median !== null && cat?.median !== undefined ? cat.median.toFixed(3) : '?'}x TVL.`);
  if (p.tvl_usd >= 100_000_000) signals.push(`At ${usdShort(p.tvl_usd)} of TVL it is already at a scale where a token has something real to govern and to distribute.`);
  // Position inside its own category, read off the board itself: a category's largest
  // tokenless protocol is the name its launch would be judged against, and scale that clears
  // the watchlist floor without being on the list is the radar's own kind of find.
  if (ctx.category_rank === 1 && ctx.category_rows >= 3) signals.push(`At ${usdShort(p.tvl_usd)} of TVL it is the largest tokenless ${catName} protocol ranked on this board, of the ${ctx.category_rows} ranked here — the name a ${catName} launch would be measured against.`);
  else if (ctx.category_rank <= 3 && ctx.category_rows >= 5) signals.push(`At ${usdShort(p.tvl_usd)} of TVL it stands among the three largest tokenless ${catName} protocols ranked on this board, of the ${ctx.category_rows} ranked here — category scale, not a side pool.`);
  if (!ctx.watchlist && p.tvl_usd >= ctx.floor_usd) signals.push(`Its ${usdShort(p.tvl_usd)} of TVL clears the snapshot's ${usdShort(ctx.floor_usd)} watchlist floor: watchlist scale, although the house list does not name it.`);
  if (p.chains.includes('Ethereum') && p.chains.length >= 2) signals.push(`It runs on Ethereum mainnet as well as ${p.chains.length - 1} other chain${p.chains.length === 2 ? '' : 's'} — a launch would meet users where the deepest liquidity already sits.`);
  if (p.change_7d !== null && p.change_7d > 0 && p.change_7d < 5) signals.push(`TVL is moving the right way, if modestly — up ${p.change_7d.toFixed(1)}% in seven days — rather than shrinking into a possible launch window.`);
  if (signals.length === 0) signals.push(`It records no token while holding ${usdShort(p.tvl_usd)} of TVL — the exact profile this radar is built to surface early.`);
  signals.splice(3);

  const risks: string[] = [];
  if (s.peerCount === 0) risks.push(`No tokenized ${catName} peer exists in the snapshot, so the multiple is the global median ${peers.global_median.toFixed(3)}x borrowed from every category at once — the weakest evidence on the board, and the band says so.`);
  else if (s.peerCount < 3) risks.push(`Thin peer evidence: the ${catName} multiple rests on ${s.peerCount} tokenized peer${s.peerCount === 1 ? '' : 's'}, so a single peer's repricing would move this row's base.`);
  if (s.spread >= 1.8 && s.peerCount >= 3) risks.push(`Tokenized ${catName} peers trade at widely dispersed multiples (log-spread ${s.spread.toFixed(2)}): the market has not settled what this kind of protocol is worth, and the band is widened accordingly.`);
  if (p.change_7d !== null && p.change_7d <= -10) risks.push(`Momentum is against it: TVL fell ${Math.abs(p.change_7d).toFixed(1)}% in seven days, and a shrinking protocol launches from weakness if it launches at all.`);
  if (s.age !== null && s.age < 180) risks.push(`A short record: tracked for only ${ageText(s.age)}, so neither its TVL nor its staying power is proven.`);
  if (s.age === null) risks.push(`No listing date is reported, so the tenure factor rests on a default rather than a fact.`);
  if (p.chains.length <= 1) risks.push(`All of its recorded TVL sits on a single chain${p.chains.length === 1 ? ` (${p.chains[0]})` : ''}: one ecosystem's fortunes decide the row.`);
  if (s.percentile >= 90) risks.push(`The claim leans on the model's factors: at the ${s.percentile}th percentile of peer ratios, the implied multiple is near the top of what tokenized peers actually trade at.`);
  // The same board context, read the other way: a category the audit itself distrusts, a size
  // far below the peers the market already rewards, a gentle decline, a still-short record.
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) risks.push(`Its own category is one the audit keeps off the early board, because ${catName.toLowerCase()} value usually accrues to a token or an issuer that already exists. The ${usdShort(p.tvl_usd)} of TVL recorded here is ranked only because the snapshot's watchlist names it — read its number with that discount.`);
  if (ctx.peer_tvl_median !== null && s.peerCount >= 3 && p.tvl_usd < 0.2 * ctx.peer_tvl_median) risks.push(`Scale gap: at ${usdShort(p.tvl_usd)} of TVL it stands far below the ${usdShort(ctx.peer_tvl_median)} median TVL of the ${catName} peers whose tokens already trade — it would launch from well under the size the market already rewards in its category.`);
  if (p.change_7d !== null && p.change_7d <= -2 && p.change_7d > -10) risks.push(`The recent direction is down, if gently: TVL slipped ${Math.abs(p.change_7d).toFixed(1)}% in the last seven days, and launches are rarely timed into a decline, however mild.`);
  if (s.age !== null && s.age >= 180 && s.age < 365) risks.push(`A still-short record: tracked for ${ageText(s.age)} — real operation, but its TVL has not yet been tested across a full market cycle.`);
  if (risks.length === 0) risks.push(`The standing caveat: an implied value is this model's claim from a snapshot, not a forecast — the record says no token is recorded, and cannot prove none exists off-record.`);
  risks.splice(3);

  const headline = signals[0]!;
  return { headline, what, drivers, signals, risks };
}

/**
 * The dossier context for every chosen protocol: its rank by TVL inside its own category on
 * this board, and the median TVL of its category's tokenized peers. Computed from the chosen
 * set and the snapshot only; ties in TVL break on the slug so the reading is deterministic.
 */
function detailContexts(snapshot: Snapshot, chosen: SnapshotProtocol[], watch: Set<string>): Map<string, DetailContext> {
  const byCategory = new Map<string, SnapshotProtocol[]>();
  for (const p of chosen) {
    const key = p.category ?? 'Uncategorized';
    const list = byCategory.get(key);
    if (list === undefined) byCategory.set(key, [p]);
    else list.push(p);
  }
  const peerTvls = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const key = p.category ?? 'Uncategorized';
    const list = peerTvls.get(key);
    if (list === undefined) peerTvls.set(key, [p.tvl_usd]);
    else list.push(p.tvl_usd);
  }
  const contexts = new Map<string, DetailContext>();
  for (const [key, list] of byCategory) {
    const ranked = [...list].sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
    const peerList = peerTvls.get(key) ?? [];
    const peerMedian = peerList.length > 0 ? median(peerList) : null;
    ranked.forEach((p, i) => {
      contexts.set(p.slug, {
        category_rank: i + 1,
        category_rows: list.length,
        peer_tvl_median: peerMedian,
        watchlist: watch.has(p.slug),
        floor_usd: snapshot.floor_usd,
      });
    });
  }
  return contexts;
}

/** The board: every watchlist protocol plus every audited early candidate, ranked by implied value. */
export function buildBoard(snapshot: Snapshot, peers: PeerTable): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  const chosen = snapshot.protocols.filter((p) => watch.has(p.slug) || isEarlyCandidate(p));
  const contexts = detailContexts(snapshot, chosen, watch);
  const scored = chosen.map((p) => ({ p, s: scoreProtocol(p, snapshot.as_of, peers) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map(({ p, s }, i) => {
    const cat = peers.categories.find((c) => c.category === (p.category ?? 'Uncategorized'));
    return {
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: s.age,
      watchlist: watch.has(p.slug),
      token_status: 'pre-token' as const,
      implied_value_usd: s.implied,
      band_low_usd: Math.max(1, Math.round(s.implied / (1 + s.bandWidth))),
      band_high_usd: Math.round(s.implied * (1 + s.bandWidth)),
      band_width: s.bandWidth,
      multiple: s.multiple,
      peer_count: s.peerCount,
      base_value_usd: s.base,
      momentum_multiplier: s.momentumMult,
      tenure_multiplier: s.tenureMult,
      reach_multiplier: s.reachMult,
      peer_percentile: s.percentile,
      confidence: confidenceFor(s.bandWidth),
      detail: detailFor(p, s, cat, peers, contexts.get(p.slug)!),
      farm_steps: farmSteps(p, s.age, i < FEATURED_ROWS, s.implied),
    };
  });
}

/** The already-trading set, by market cap: the market's own values, and the peer evidence's source. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      symbol: p.symbol,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      change_7d: p.change_7d,
      mcap_tvl: p.tvl_usd > 0 ? round4(p.mcap_usd! / p.tvl_usd) : 0,
    }));
}

/** The cross-check read across the whole board: where the finished claims sit among the peers. */
export function crossCheckOf(board: BoardRow[]): CrossCheck {
  const pcts = board.map((r) => r.peer_percentile).sort((a, b) => a - b);
  return {
    median_percentile: pcts.length > 0 ? median(pcts) : 0,
    min_percentile: pcts.length > 0 ? pcts[0]! : 0,
    max_percentile: pcts.length > 0 ? pcts[pcts.length - 1]! : 0,
    interquartile_rows: pcts.filter((v) => v >= 25 && v <= 75).length,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const peers = peerTable(snapshot);
  const board = buildBoard(snapshot, peers);
  const live = liveRows(snapshot);
  const watch = new Set(snapshot.watchlist);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: MODEL,
    peers,
    audit: auditSnapshot(snapshot),
    crosscheck: crossCheckOf(board),
    watchlist_size: snapshot.watchlist.length,
    protocol_count: snapshot.protocols.length,
    board_size: board.length,
    early_size: board.filter((r) => !watch.has(r.slug)).length,
    live_size: live.length,
    total_implied_usd: board.reduce((sum, r) => sum + r.implied_value_usd, 0),
    rows: board,
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows, under the 100-row floor`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'every row shares one implied value';
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  for (const r of board) {
    if (!known.has(r.slug)) return `${r.slug} is not in the snapshot`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

// ---------------------------------------------------------------------------
// Farm plans. Every plan is generated from the protocol's own record: its
// category picks the actions, its first chain picks the gas budget, its TVL
// picks the capital tier, its age picks the holding window, and its implied
// value frames the exit arithmetic. Each step carries its cost and its time,
// and the whole plan is concrete enough to follow with a wallet and a
// calendar.
// ---------------------------------------------------------------------------

/** Gas for one transaction on a chain, in dollars: mainnet is dear, L2s and Solana are not. */
function gasFor(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 8;
  if (c === 'solana' || c === 'stellar' || c === 'algorand' || c === 'bitcoin') return 1;
  if (c.includes('base') || c.includes('arbitrum') || c.includes('optimism') || c.includes('ink') || c.includes('monad') || c.includes('flare') || c.includes('plasma')) return 1;
  return 2;
}

/** The capital one farm position carries, from the protocol's own TVL. */
function capitalFor(tvl: number): number {
  if (tvl >= 1_000_000_000) return 250;
  if (tvl >= 250_000_000) return 150;
  if (tvl >= 50_000_000) return 100;
  return 50;
}

/** How long a position must be held to count, from the protocol's age. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 540) return 45;
  return 30;
}

type FarmFamily = 'lending' | 'dex' | 'vault' | 'bridge' | 'rwa' | 'derivatives' | 'staking' | 'curator' | 'stable' | 'chain' | 'generic';

function familyOf(category: string | null): FarmFamily {
  const c = (category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('debt')) return 'lending';
  if (c.includes('dex') || c.includes('amm')) return 'dex';
  if (c.includes('bridge') || c.includes('cross chain')) return 'bridge';
  if (c.includes('rwa')) return 'rwa';
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('option')) return 'derivatives';
  if (c.includes('staking') || c.includes('restak')) return 'staking';
  if (c.includes('curator') || c.includes('allocator')) return 'curator';
  if (c.includes('stable') || c.includes('basis')) return 'stable';
  if (c.includes('chain') || c.includes('payment')) return 'chain';
  if (c.includes('yield') || c.includes('farm') || c.includes('vault')) return 'vault';
  return 'generic';
}

/** The family's core deposit action and its second-surface action, in a farmer's words. */
function actionsFor(family: FarmFamily, name: string, chain: string, capital: number): [string, string] {
  const quarter = Math.max(25, Math.round(capital / 4));
  const fifth = Math.max(25, Math.round(capital / 5));
  const borrow = Math.round(capital * 0.4);
  switch (family) {
    case 'lending':
      return [
        `Supply $${capital} of USDC to ${name} on ${chain} as collateral, then borrow $${borrow} (40%) in USDC against it and supply that back once, so both sides of the market see your wallet; keep the health factor above 1.6.`,
        `In week two, repay $${Math.max(10, Math.round(borrow / 4))} of the borrow and borrow it again three days later, which keeps the position active without changing its size.`,
      ];
    case 'dex':
      return [
        `Provide $${capital} of liquidity to ${name}'s deepest USDC pool on ${chain} — $${Math.round(capital / 2)} of USDC and $${Math.round(capital / 2)} of the paired asset — inside the pool's middle price range, and keep the LP position open.`,
        `Make two swaps of about $${fifth} each through ${name} on ${chain} in the same week, at least a day apart, so the wallet shows trading activity as well as liquidity.`,
      ];
    case 'bridge':
      return [
        `Bridge $${capital} of USDC from Ethereum to ${chain} through ${name}, then bridge $${quarter} back the following week so both directions are recorded.`,
        `Use $${fifth} of the bridged funds in one app on ${chain} (a swap or a deposit) instead of bridging straight back, so the trip ends in real activity.`,
      ];
    case 'rwa':
      return [
        `Subscribe $${capital} to ${name}'s yield product on ${chain} and hold the issued shares in the same wallet for the full holding window; note the product's redemption notice period before you start.`,
        `Add a second, smaller subscription of about $${quarter} two weeks later, which shows the position is deliberate, not a one-off click.`,
      ];
    case 'derivatives':
      return [
        `Deposit $${capital} of USDC as margin on ${name} and open one hedged position — long $${Math.round(capital / 2)} and short $${Math.round(capital / 2)} of the same liquid asset — so the account trades without directional risk.`,
        `Close and reopen the hedge once a week at roughly the same size, keeping total volume modest and the full margin in place the whole window.`,
      ];
    case 'staking':
      return [
        `Stake $${capital} worth of the chain's staking asset through ${name} on ${chain} and keep the staking receipt in the wallet, unstaked, for the full window; note the unbonding period before you start.`,
        `Claim and restake any rewards once, mid-window, so the wallet shows a second staking action.`,
      ];
    case 'curator':
      return [
        `Deposit $${capital} of USDC into the largest ${name} curated vault on ${chain} (the vaults are listed inside its app) and keep the vault shares untouched.`,
        `Move about $${quarter} of the position into a second ${name} vault on ${chain} after two weeks, so the wallet has history with more than one vault.`,
      ];
    case 'stable':
      return [
        `Deposit $${capital} of USDC into ${name} on ${chain} and take the protocol's yield-bearing asset in return, holding it in the same wallet.`,
        `Swap about $${fifth} of the position back to USDC and forth again once a week, on a different weekday each time, so the wallet keeps transacting in the asset.`,
      ];
    case 'chain':
      return [
        `Bridge $${capital} of USDC onto ${chain} and hold it in the wallet, then make one native transfer of about $${fifth} to a second wallet you own and one app transaction (a swap or a deposit) in the first week.`,
        `Keep at least half the balance on ${chain} for the whole window and transact at least once a week, so the wallet reads as a resident, not a passer-by.`,
      ];
    case 'vault':
      return [
        `Deposit $${capital} of USDC into ${name}'s main vault on ${chain} and keep the shares for the full holding window.`,
        `Deposit a second tranche of about $${quarter} after two weeks instead of everything on day one, so the wallet's deposits span the window.`,
      ];
    default:
      return [
        `Deposit $${capital} of USDC into ${name} on ${chain} through its own app and keep the position open for the full holding window.`,
        `Repeat the core action once more, at about $${quarter}, two weeks later, so the wallet's history spans the window.`,
      ];
  }
}

/** Clamp one finished step string into the gate's 20..600 character window. */
function finishStep(s: string): string {
  let out = s.trim();
  if (out.length > 600) out = `${out.slice(0, 596)}...`;
  if (out.length < 20) out = `${out} Keep the position open and check the protocol's own page weekly.`;
  return out;
}

/**
 * A protocol's farm plan: nine ordered steps (ten for the board's featured top rows), each an
 * action with a cost and a time, generated from the protocol's own category, chains, TVL, age
 * and implied value. The order is the order a farmer works in: set up, open, register, extend,
 * keep the weekly cadence, hold, watch for the exit, unwind. Costs are honest: capital at risk,
 * gas per chain, and the weekly minutes the cadence takes.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, featured = false, impliedUsd = 0): string[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const gas = gasFor(chain);
  const capital = capitalFor(p.tvl_usd);
  const hold = holdDaysFor(age);
  const weeks = Math.max(4, Math.round(hold / 7));
  const weeklyGas = gas * weeks;
  const totalCost = capital + gas * 4 + weeklyGas;
  const [core, second] = actionsFor(familyOf(p.category), p.name, chain, capital);
  const raw = [
    `Day 0 — set up: create a fresh wallet for this farm alone, fund it with the $${capital} you plan to farm plus about $${gas * 4} for gas on ${chain}, and write the seed phrase on paper, offline. Never farm from a wallet that holds your savings. Cost: about $${gas} of gas to fund. Time: 10 minutes.`,
    `Day 0 — open the position: ${core} Cost: $${capital} of capital and about $${gas} of gas. Time: 15 minutes.`,
    `Day 0 — register the wallet: open ${p.name}'s own app, connect this wallet and complete whatever profile, points or rewards sign-up the app itself offers (a signature in the app is free; a sign-up that asks for a deposit beyond the plan or an approval to an unknown contract is not the app — stop). Cost: $0. Time: 5 minutes.`,
    `${second} Cost: about $${gas} of gas. Time: 10 minutes.`,
  ];
  if (featured && p.chains.length > 1) {
    const chain2 = p.chains[1]!;
    const gas2 = gasFor(chain2);
    raw.push(
      `Week 2 — extend to a second chain: bridge about $${Math.max(25, Math.round(capital / 4))} to ${chain2} and repeat the core action there at that size, so the wallet is active with ${p.name} on ${chain2} as well as ${chain}. Cost: about $${gas2 + gas} of gas across both chains. Time: 15 minutes.`,
    );
  }
  const cadenceExtra = !featured && p.chains.length > 1
    ? ` In week 3, bridge about $25 to ${p.chains[1]} and repeat the core action there once, so the wallet is not a stranger on ${p.name}'s second chain.`
    : '';
  raw.push(
    `Weeks 1 to ${weeks} — keep the cadence: do one qualifying action inside ${p.name} every week from the same wallet, rotating the kind (a small top-up one week, a swap or a claim the next, a repay-and-reborrow the third) and varying the weekday, so the history reads as one farmer living in the protocol, not a script firing on schedule.${cadenceExtra} Cost: about $${gas} of gas a week, $${weeklyGas} over the window. Time: 10 minutes a week.`,
    `Hold the position for at least ${hold} days without withdrawing below half of it, so your balance is present in every weekly snapshot ${p.name} might use; if you must reduce, reduce once, by a round amount, not in drips. Cost: the $${capital} stays in the position. Time: ${hold} days.`,
    `Every Sunday — check the exits: read ${p.name}'s own announcements and its points or rewards page from the link its app publishes, and claim only there; never pay a fee or sign a permit on a third-party claim site. Compare its TVL with the ${usdShort(p.tvl_usd)} recorded when you entered: a fall of a third from that figure is your exit signal, whether or not any announcement explains it. Act within 48 hours if a snapshot or claim date is announced. Cost: nothing to check, and never pay to claim. Time: 10 minutes a week.`,
    `Unwind triggers — decide now, not later: exit the position within a week if ${p.name}'s TVL falls by a third from the day you entered, if the protocol is exploited or pauses withdrawals, or if a token launches and what you are allocated is worth less than this plan's $${totalCost} all-in cost (about $${capital} of capital plus $${gas * 4 + weeklyGas} of gas). Value any allocation against that $${totalCost}, never against this board's ${usdShort(impliedUsd)} implied value for the whole protocol — the two numbers measure different things, and only the first is yours. Otherwise hold to day ${hold} and review. Cost: one withdrawal, about $${gas} of gas. Time: 10 minutes.`,
    `Keep a farm log — wallet address, every date, transaction hash and balance — and set calendar reminders for day ${Math.max(7, Math.round(hold / 2))} (mid-window review) and day ${hold} (hold or unwind). The log is what lets you prove the activity was yours and steady if the protocol ever asks. Cost: nothing but the log. Time: 5 minutes a week.`,
  );
  return raw.map(finishStep);
}
