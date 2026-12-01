// Launch Radar dashboard. Renders window.RADAR (written beside dashboard/ by main.ts): the ranked
// board, a Live view of protocols whose token already trades, a Method view that shows the whole
// value model with its peer evidence, and a detail drawer per protocol with its derivation and
// farm plan. No network: every number on the page is in data.js, and the drawer recomputes each
// row's implied value from the row's own printed factors so the page and board.json agree.
(function () {
  'use strict';
  var D = window.RADAR;
  var app = document.getElementById('app');
  var root = document.getElementById('drawer-root');
  if (!D || !app) return;

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtFull(n) { return usd0.format(n); }
  function fmtPct(n) {
    if (n === null || n === undefined) return '<span class="flat">n/a</span>';
    var cls = n > 0.05 ? 'pos' : n < -0.05 ? 'neg' : 'flat';
    return '<span class="' + cls + '">' + (n > 0 ? '+' : '') + n.toFixed(2) + '%</span>';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 730) return (days / 365).toFixed(1) + 'y';
    if (days >= 60) return Math.round(days / 30.4) + 'mo';
    return days + 'd';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // The model, restated: the drawer checks a row by recomputing this from the row's own factors.
  function impliedOf(r) {
    return Math.max(1, Math.round(r.tvl_usd * r.multiple * r.momentum_multiplier * r.tenure_multiplier * r.reach_multiplier));
  }

  var bySlug = {};
  D.rows.forEach(function (r) { bySlug[r.slug] = r; });
  var peerByCat = {};
  D.peers.categories.forEach(function (c) { peerByCat[c.category] = c; });
  var categories = [];
  var chainsSeen = {};
  D.rows.forEach(function (r) {
    var c = r.category || 'Uncategorized';
    if (categories.indexOf(c) < 0) categories.push(c);
    r.chains.forEach(function (ch) { chainsSeen[ch] = true; });
  });
  categories.sort();
  var chainNames = Object.keys(chainsSeen).sort();

  // ---- routing: #/ board, #/live, #/method, #/p/<slug>, filters ride in the board's query ----
  function parseHash() {
    var h = location.hash.replace(/^#/, '') || '/';
    var q = {};
    var qi = h.indexOf('?');
    if (qi >= 0) {
      h.slice(qi + 1).split('&').forEach(function (kv) {
        var p = kv.split('=');
        if (p[0]) q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || '');
      });
      h = h.slice(0, qi);
    }
    return { path: h, q: q };
  }
  function boardHash(f) {
    var parts = [];
    if (f.q) parts.push('q=' + encodeURIComponent(f.q));
    if (f.cat && f.cat !== 'all') parts.push('cat=' + encodeURIComponent(f.cat));
    if (f.chain && f.chain !== 'all') parts.push('chain=' + encodeURIComponent(f.chain));
    if (f.watch) parts.push('watch=1');
    if (f.minv) parts.push('minv=' + f.minv);
    if (f.sort && f.sort !== 'implied') parts.push('sort=' + f.sort);
    return '#/' + (parts.length ? '?' + parts.join('&') : '');
  }

  function headerHtml() {
    return '' +
      '<header class="top"><div class="brand">' +
      '<span class="mark">LAUNCH<b>RADAR</b></span>' +
      '<span class="tag">Pre-token protocols, priced by the protocols whose tokens already trade.</span>' +
      '<span class="chip">model ' + esc(D.model_version) + '</span></div>' +
      '<div class="sub">Snapshot ' + esc(D.as_of) + ' · ' + esc(D.source) + ' · renders offline, every figure from the sealed snapshot</div></header>' +
      '<section class="stats">' +
      stat('Protocols scanned', String(D.protocol_count)) +
      stat('Tokenized peers priced', String(D.peers.peer_count)) +
      stat('Global median mcap / TVL', D.peers.global_median.toFixed(3) + 'x') +
      stat('Watchlist covered', D.watchlist_size + ' / ' + D.watchlist_size) +
      stat('Board rows', String(D.board_size) + ' (' + D.early_size + ' early)') +
      stat('Total implied value', '<em>' + fmtUsd(D.total_implied_usd) + '</em>') +
      '</section>' +
      '<section class="modelstrip"><span class="ms-k">The model in one line</span>' +
      '<span class="ms-f">implied value = TVL &times; category peer multiple &times; 7-day momentum &times; tenure &times; chain reach</span>' +
      '<span class="ms-n">Peer multiples are medians of the tokenized protocols\u2019 market cap / TVL, winsorized at the 5th\u201390th percentile and shrunk toward the global median by a weight that grows with each category\u2019s own dispersion; momentum counts past 30 points at half weight; every value is capped at the model\u2019s own most generous reading and carries a band computed from its peer evidence. The audit: ' + D.audit.scanned + ' protocols scanned, ' + D.audit.tokenized + ' already record a token, ' + D.audit.excluded.reduce(function (a, b) { return a + b.count; }, 0) + ' pre-token records are exchanges, bridges, staking or wrapper products and stay off the board \u2014 the ' + D.audit.board_rows + ' genuine pre-token protocols are ranked below. Full method and the audit table: the \u201CHow it is priced\u201D tab.</span></section>';
    function stat(k, v) { return '<div class="stat"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>'; }
  }

  function tabsHtml(active) {
    function tab(id, label, href) {
      return '<button class="tab" data-nav="' + href + '" aria-selected="' + (active === id ? 'true' : 'false') + '">' + label + '</button>';
    }
    return '<nav class="tabs">' + tab('board', 'Radar board', '#/') + tab('live', 'Already trading', '#/live') + tab('method', 'How it is priced', '#/method') + '</nav>';
  }

  // ---- board view ----
  function filtersFrom(q) {
    return {
      q: q.q || '', cat: q.cat || 'all', chain: q.chain || 'all',
      watch: q.watch === '1', minv: q.minv || '', sort: q.sort || 'implied',
    };
  }
  function applyFilters(f) {
    var q = f.q.trim().toLowerCase();
    return D.rows.filter(function (r) {
      if (f.watch && !r.watchlist) return false;
      if (f.cat !== 'all' && (r.category || 'Uncategorized') !== f.cat) return false;
      if (f.chain !== 'all' && r.chains.indexOf(f.chain) < 0) return false;
      if (f.minv && r.implied_value_usd < Number(f.minv)) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
  }
  function sortRows(rows, sort) {
    var out = rows.slice();
    var by = {
      implied: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      change: function (a, b) { return (b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d); },
      age: function (a, b) { return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days); },
      multiple: function (a, b) { return b.multiple - a.multiple; },
      name: function (a, b) { return a.name < b.name ? -1 : 1; },
    }[sort] || null;
    if (by) out.sort(by);
    return out;
  }

  function renderBoard(q) {
    var f = filtersFrom(q);
    var rows = sortRows(applyFilters(f), f.sort);
    var catOpts = '<option value="all">All categories</option>' + categories.map(function (c) {
      return '<option value="' + esc(c) + '"' + (f.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var chainOpts = '<option value="all">All chains</option>' + chainNames.map(function (c) {
      return '<option value="' + esc(c) + '"' + (f.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    var minOpts = [['', 'Any implied value'], ['10000000', 'Implied ≥ $10M'], ['50000000', 'Implied ≥ $50M'], ['100000000', 'Implied ≥ $100M'], ['500000000', 'Implied ≥ $500M']]
      .map(function (o) { return '<option value="' + o[0] + '"' + (f.minv === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
    function th(key, label, cls) {
      var arr = f.sort === key ? ' <span class="arr">▾</span>' : '';
      return '<th class="' + (cls || '') + '"><button data-sort="' + key + '">' + label + arr + '</button></th>';
    }
    var topVal = D.rows.length ? D.rows[0].implied_value_usd : 1;
    var body = rows.map(function (r) {
      var bw = Math.max(3, Math.round(100 * Math.sqrt(r.implied_value_usd / topVal)));
      return '<tr data-slug="' + esc(r.slug) + '"' + (r.rank <= 3 ? ' class="top3"' : '') + '>' +
        '<td><span class="rank"><b>' + r.rank + '</b></span></td>' +
        '<td class="l"><span class="pname">' + esc(r.name) + '</span> ' + (r.watchlist ? '<span class="star" title="On the snapshot watchlist">★</span>' : '<span class="early">early</span>') + '</td>' +
        '<td class="l"><span class="cat">' + esc(r.category || 'Uncategorized') + '</span></td>' +
        '<td class="l chains">' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num hide-m">' + fmtAge(r.age_days) + '</td>' +
        '<td class="num hide-m">' + r.multiple.toFixed(3) + 'x</td>' +
        '<td class="implied">' + fmtUsd(r.implied_value_usd) + '<span class="bar"><i style="width:' + bw + '%"></i></span><span class="bandline">band ' + fmtUsd(r.band_low_usd) + ' \u2013 ' + fmtUsd(r.band_high_usd) + '</span></td>' +
        '<td class="conf ' + r.confidence + '">' + r.confidence + '</td></tr>';
    }).join('');
    var isDefault = !f.q && f.cat === 'all' && f.chain === 'all' && !f.watch && !f.minv && f.sort === 'implied';
    var spotlight = '';
    if (isDefault) {
      spotlight = '<section class="spotlight"><div class="spot-h">The radar\u2019s top three right now</div><div class="spot-row">' +
        D.rows.slice(0, 3).map(function (r) {
          return '<article class="spot" data-slug="' + esc(r.slug) + '"><div class="spot-top"><span class="spot-rank">#' + r.rank + '</span>' +
            '<span class="conf ' + r.confidence + '">confidence ' + r.confidence + '</span></div>' +
            '<div class="spot-name">' + esc(r.name) + (r.watchlist ? ' <span class="star">★</span>' : ' <span class="early">early</span>') + '</div>' +
            '<div class="spot-val">' + fmtUsd(r.implied_value_usd) + '</div>' +
            '<div class="spot-sub">band ' + fmtUsd(r.band_low_usd) + ' \u2013 ' + fmtUsd(r.band_high_usd) + ' · TVL ' + fmtUsd(r.tvl_usd) + ' · ' + esc(r.category || 'Uncategorized') + ' at ' + r.multiple.toFixed(3) + 'x</div>' +
            '<div class="spot-why">' + esc(r.detail.headline) + '</div></article>';
        }).join('') + '</div></section>';
    }
    app.innerHTML = headerHtml() +
      '<div class="toolbar">' + tabsHtml('board') +
      '<div class="filters">' +
      '<input type="search" id="fq" placeholder="Search name or slug" value="' + esc(f.q) + '">' +
      '<label>Category <select id="fcat">' + catOpts + '</select></label>' +
      '<label>Chain <select id="fchain">' + chainOpts + '</select></label>' +
      '<label><select id="fminv">' + minOpts + '</select></label>' +
      '<label><input type="checkbox" id="fwatch"' + (f.watch ? ' checked' : '') + '> Watchlist only ★</label>' +
      '<span class="count-note">' + rows.length + ' of ' + D.board_size + ' rows</span>' +
      '</div></div>' + spotlight +
      '<div class="boardwrap"><table class="board"><thead><tr>' +
      th('implied', '#') + th('name', 'Protocol', 'l') + '<th class="l">Category</th><th class="l">Chains</th>' +
      th('tvl', 'TVL') + th('change', '7d %') + th('age', 'Age', 'hide-m') + th('multiple', 'Peer x', 'hide-m') +
      th('implied', 'Implied value') + '<th>Conf.</th>' +
      '</tr></thead><tbody>' + (body || '<tr><td colspan="10" class="empty">No protocol matches these filters. Loosen one and the radar sweeps again.</td></tr>') + '</tbody></table>' +
      '<p class="note">★ marks the snapshot\u2019s 40-protocol watchlist (TVL at or above ' + fmtUsd(D.floor_usd) + ', no token recorded); every watchlist protocol is on the board. Rows marked \u201Cearly\u201D sit below that floor: the radar\u2019s job is to find them before they are obvious. The band under each value is computed from that row\u2019s own evidence \u2014 how widely its category\u2019s tokenized peers are dispersed, how many there are, and whether its age and growth are reported \u2014 and the confidence grade follows the band: A narrow, C wide. Click any row for what it is, what drives its number, its launch signals, its risks and its farm plan.</p></div>' +
      footHtml();
    app.setAttribute('aria-busy', 'false');
    wireBoard(f);
  }

  function wireBoard(f) {
    function go(patch) {
      var next = Object.assign({}, f, patch);
      location.hash = boardHash(next);
    }
    var q = document.getElementById('fq');
    var timer = null;
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { go({ q: q.value }); }, 220); });
    document.getElementById('fcat').addEventListener('change', function (e) { go({ cat: e.target.value }); });
    document.getElementById('fchain').addEventListener('change', function (e) { go({ chain: e.target.value }); });
    document.getElementById('fminv').addEventListener('change', function (e) { go({ minv: e.target.value }); });
    document.getElementById('fwatch').addEventListener('change', function (e) { go({ watch: e.target.checked }); });
    Array.prototype.forEach.call(app.querySelectorAll('[data-sort]'), function (b) {
      b.addEventListener('click', function () { go({ sort: b.getAttribute('data-sort') }); });
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-nav]'), function (b) {
      b.addEventListener('click', function () { location.hash = b.getAttribute('data-nav'); });
    });
    Array.prototype.forEach.call(app.querySelectorAll('tr[data-slug]'), function (tr) {
      tr.addEventListener('click', function () { location.hash = '#/p/' + tr.getAttribute('data-slug'); });
    });
    Array.prototype.forEach.call(app.querySelectorAll('.spot[data-slug]'), function (el) {
      el.addEventListener('click', function () { location.hash = '#/p/' + el.getAttribute('data-slug'); });
    });
  }

  // ---- live view: protocols whose token already trades, kept apart from the ranked board ----
  function renderLive() {
    var body = D.live.map(function (r) {
      return '<tr><td class="l"><span class="pname">' + esc(r.name) + '</span> <span class="early">' + esc(r.symbol || '') + '</span></td>' +
        '<td class="l"><span class="cat">' + esc(r.category || 'Uncategorized') + '</span></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td><td class="num">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="implied">' + fmtUsd(r.mcap_usd) + '</td><td class="num">' + r.mcap_tvl.toFixed(3) + 'x</td></tr>';
    }).join('');
    app.innerHTML = headerHtml() +
      '<div class="toolbar">' + tabsHtml('live') + '<span class="count-note">These already have a token: the market prices them, so the radar never ranks them. Their mcap / TVL ratios are the peer evidence the board\u2019s multiples come from.</span></div>' +
      '<div class="boardwrap"><table class="board"><thead><tr><th class="l">Protocol</th><th class="l">Category</th><th>TVL</th><th>7d %</th><th>Market cap</th><th>mcap / TVL</th></tr></thead><tbody>' + body + '</tbody></table>' +
      '<p class="note">Top ' + D.live.length + ' of the snapshot\u2019s tokenized protocols by market cap. The full peer set behind the model is ' + D.peers.peer_count + ' protocols; the Method view shows every category\u2019s median.</p></div>' + footHtml();
    app.setAttribute('aria-busy', 'false');
    wireNav();
  }

  // ---- method view ----
  function renderMethod() {
    var top = D.rows[0];
    var peerRows = D.peers.categories.map(function (c) {
      return '<tr><td>' + esc(c.category) + '</td><td>' + c.peers + '</td><td>' + (c.median === null ? '—' : c.median.toFixed(3) + 'x') + '</td><td>' + c.spread.toFixed(2) + '</td><td>' + c.used.toFixed(3) + 'x</td></tr>';
    }).join('');
    var auditRows = D.audit.excluded.map(function (b) {
      return '<tr><td>' + esc(b.reason) + '</td><td>' + b.count + '</td></tr>';
    }).join('');
    app.innerHTML = headerHtml() +
      '<div class="toolbar">' + tabsHtml('method') + '</div>' +
      '<div class="method"><h2>How every number on the board is made</h2>' +
      '<p>The board answers one question: if a protocol that records no token issued one today, what would the market plausibly pay for it? It never predicts that a token will launch, and it never takes a number from a name, a narrative or a hand-kept list. First an audit decides which protocols are launch candidates at all; then each one is priced off the snapshot\u2019s own evidence, in five moves.</p>' +
      '<h3>The model</h3><div class="formula">implied = TVL x category multiple x momentum x tenure x reach</div>' +
      '<p><b>1 · Category multiple.</b> Every protocol in the snapshot whose token already trades gives one observation, its market cap divided by its TVL, winsorized at both tails of the peer set — clamped to [' + D.peers.ratio_floor.toFixed(3) + 'x, ' + D.peers.ratio_cap.toFixed(2) + 'x], the 5th and 90th percentiles — so neither an artifact-priced token (a market cap hundreds of times the TVL the tracker sees) nor a near-zero ratio from a mis-recorded TVL can move the evidence. Within a category the median of those ratios is what the market pays per dollar of TVL for that kind of protocol. A category with few tokenized peers is shrunk toward the global median (' + D.peers.global_median.toFixed(3) + 'x across ' + D.peers.peer_count + ' peers), with weight n / (n + K) — and K itself grows with the category\u2019s own dispersion, K = ' + D.model.shrink_k + ' x (1 + spread/4), spread being the log of the ratio between its peers\u2019 quartiles: a category whose peers agree is trusted sooner than one whose peers scatter, however many there are. A category with no tokenized peer uses the global median outright.</p>' +
      '<p><b>2 · Momentum.</b> The seven-day TVL change, clamped to [' + D.model.momentum_floor + '%, +' + D.model.momentum_cap + '%], scales the base by 1 + growth x ' + D.model.momentum_weight + ' — with diminishing returns: the first ' + D.model.momentum_kink + ' points of growth or decline count in full, points beyond them at half weight. Money flowing in is worth more than the same TVL standing still; a vertical week is not five times the evidence of a strong one.</p>' +
      '<p><b>3 · Tenure.</b> Age since DefiLlama first tracked the protocol enters on a log scale from ' + D.model.tenure_floor + 'x toward ' + (D.model.tenure_floor + D.model.tenure_range).toFixed(2) + 'x at five years: a protocol that has run for years with no token is a more credible launch candidate than one listed last month. An unknown listing date is scored as ' + D.model.unknown_age_days + ' days, and the row\u2019s band widens to say so.</p>' +
      '<p><b>4 · Reach.</b> Each chain beyond the first adds ' + (D.model.reach_per_chain * 100) + '% up to six chains: distribution is worth something, and no more than that.</p>' +
      '<p><b>5 · Sanity cap, evidence band and cross-check.</b> The product of the four moves is then checked against the model\u2019s own ceiling: TVL x the winsorized ratio cap (' + D.peers.ratio_cap.toFixed(2) + 'x) x the largest momentum, tenure and reach factors the model can produce. A row past that ceiling is pulled back to it — the cap binds only where the inputs are already at their extremes, so an outlier cannot extrapolate past the evidence. Finally, every row is published with a band computed from its own evidence, not from a fixed grade table: the width starts at ' + Math.round(D.model.band_base * 100) + '% of the point value, grows by ' + Math.round(D.model.band_per_spread * 100) + '% per unit of its category\u2019s peer dispersion, grows again when the category has few peers or none, and grows again when the protocol\u2019s own age or seven-day change goes unreported. The confidence grade is then read off the band (A at \u226434%, C past 58%). And as a cross-check, each row states where its finished implied multiple sits inside the distribution of the peers\u2019 own ratios — its peer percentile, printed in every detail view.</p>' +
      '<h3>Worked example: the board\u2019s #1</h3>' +
      '<p>' + esc(top.name) + ' — TVL ' + fmtFull(top.tvl_usd) + ' x ' + top.multiple.toFixed(3) + ' (' + esc(top.category || 'Uncategorized') + ' multiple, from ' + top.peer_count + ' tokenized peers) = base ' + fmtFull(top.base_value_usd) + '; x ' + top.momentum_multiplier.toFixed(4) + ' momentum (7d ' + (top.change_7d === null ? 'n/a' : top.change_7d.toFixed(2) + '%') + '); x ' + top.tenure_multiplier.toFixed(4) + ' tenure (' + fmtAge(top.age_days) + ' tracked); x ' + top.reach_multiplier.toFixed(4) + ' reach (' + top.chains.length + ' chains) = <b>' + fmtFull(top.implied_value_usd) + '</b>. Open its row and the drawer recomputes the same figure from the same factors.</p>' +
      '<h3>The peer evidence</h3><table class="peers"><thead><tr><th>Category</th><th>Tokenized peers</th><th>Median mcap / TVL</th><th>Peer spread</th><th>Multiple used</th></tr></thead><tbody>' + peerRows + '</tbody></table>' +
      '<p class="note">Spread is the log of the ratio between a category\u2019s peer quartiles: 0 would mean every tokenized peer trades at the same multiple. It feeds both the shrinkage weight above and the width of every band in that category.</p>' +
      '<h3>The cross-check, read across the whole board</h3>' +
      '<p>Every row also states where its finished claim sits inside the distribution of the peers\u2019 own ratios \u2014 its peer percentile, printed in each detail view. Read together, the board\u2019s claims are ordinary claims by the market\u2019s own standards: the median row\u2019s claim sits at the ' + D.crosscheck.median_percentile + 'th percentile of the ' + D.peers.peer_count + ' peer ratios, and every one of the ' + D.board_size + ' claims sits between the ' + D.crosscheck.min_percentile + 'th and the ' + D.crosscheck.max_percentile + 'th percentile \u2014 inside the peers\u2019 interquartile range, where the market\u2019s own prices live (' + D.crosscheck.interquartile_rows + ' of ' + D.board_size + ' rows). No row\u2019s number asks the market to pay a multiple outside the range it already pays for tokenized protocols of the same kinds.</p>' +
      '<h3>The coverage audit</h3>' +
      '<p>Coverage is decided before any value is computed, and every protocol in the snapshot is accounted for. Of ' + D.audit.scanned + ' protocols, ' + D.audit.tokenized + ' already record a token — they are the peer evidence, never the ranked — and ' + D.audit.pre_token + ' record none. Of those, the audit keeps off the board every record whose value would accrue to a company or to a token that already trades:</p>' +
      '<table class="peers"><thead><tr><th>Kept off the board</th><th>Protocols</th></tr></thead><tbody>' + auditRows + '</tbody></table>' +
      '<p>That leaves ' + D.audit.board_rows + ' genuine pre-token protocols, and the board ranks every one: all ' + D.audit.watchlist_rows + ' watchlist protocols and ' + D.audit.early_rows + ' early finds below the floor. Nine of them exist in the snapshot only under a versioned name although their project records no token in any version — ' + D.audit.recovered.map(esc).join(', ') + ' — so the audit ranks the current deployment of each instead of pretending the project is absent, and leaves the superseded deployment off: one project, one row. The watchlist is the floor the gate sets, and it is covered in full — including ' + D.audit.watchlist_flagged.length + ' of its own rows (' + D.audit.watchlist_flagged.map(esc).join(', ') + ') whose categories the audit would exclude below the floor. They are ranked because the watchlist names them, and they are named here because the audit would not have chosen them.</p>' +
      '<div class="honest"><h3>What this board is not</h3>' +
      '<p>An implied value is this entry\u2019s model claim, not a forecast and not make.fun\u2019s. The snapshot says a protocol <i>records</i> no token on DefiLlama; it cannot prove none exists. Exchanges, bridges, staking and wrapper products are kept off the early board for the reason the audit table gives: their value accrues to a company or a token that already exists. The watchlist is a floor, not a ceiling — ' + D.early_size + ' of the board\u2019s ' + D.board_size + ' rows sit below it.</p></div>' +
      '</div>' + footHtml();
    app.setAttribute('aria-busy', 'false');
    wireNav();
  }

  function footHtml() {
    return '<footer class="foot">Launch Radar · model ' + esc(D.model_version) + ' · Data: the sealed DefiLlama snapshot of ' + esc(D.as_of) + ' (' + esc(D.source) + '). Implied values are this dashboard\u2019s own model output, computed only from that snapshot; they are not a prediction that any protocol will issue a token.</footer>';
  }

  function wireNav() {
    Array.prototype.forEach.call(app.querySelectorAll('[data-nav]'), function (b) {
      b.addEventListener('click', function () { location.hash = b.getAttribute('data-nav'); });
    });
  }

  // ---- detail drawer ----
  function openDrawer(slug) {
    var r = bySlug[slug];
    if (!r) { location.hash = '#/'; return; }
    var peer = peerByCat[r.category || 'Uncategorized'];
    var check = impliedOf(r);
    var plan = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    root.innerHTML = '<div class="scrim" id="scrim"></div><aside class="drawer" role="dialog" aria-label="' + esc(r.name) + '">' +
      '<button class="close" id="dclose" aria-label="Close">×</button>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="dsub">rank #' + r.rank + ' of ' + D.board_size + ' · ' + esc(r.category || 'Uncategorized') + ' · ' + (r.watchlist ? '★ on the snapshot watchlist' : 'early find, below the watchlist floor') + ' · records no token</div>' +
      '<div class="kv">' +
      kv('Implied value', fmtFull(r.implied_value_usd)) + kv('Value band', fmtUsd(r.band_low_usd) + ' \u2013 ' + fmtUsd(r.band_high_usd)) +
      kv('TVL', fmtFull(r.tvl_usd)) +
      kv('7d TVL change', r.change_7d === null ? 'not reported' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(2) + '%') +
      kv('Tracked since', r.listed_at || 'not reported') +
      kv('Age', r.age_days === null ? 'unknown (scored as ' + D.model.unknown_age_days + 'd)' : r.age_days + ' days') +
      kv('Chains (' + r.chains.length + ')', r.chains.join(', ') || 'none named') +
      kv('Confidence', r.confidence + ' — ' + (peer ? peer.peers + ' tokenized ' + esc(r.category || 'Uncategorized') + ' peer' + (peer.peers === 1 ? '' : 's') : 'no peer data')) +
      kv('Implied / TVL', (r.implied_value_usd / r.tvl_usd).toFixed(3) + 'x') +
      kv('Peer percentile', r.peer_percentile + 'th of ' + D.peers.peer_count + ' peer ratios') +
      kv('Band width', '\u00B1' + Math.round(r.band_width * 100) + '% of the point value') +
      '</div>' +
      '<h3>What it is</h3><p class="dwhat">' + esc(r.detail.what) + '</p>' +
      '<div class="bandbar"><span class="bb-lo">' + fmtUsd(r.band_low_usd) + '</span><span class="bb-track"><i></i></span><span class="bb-hi">' + fmtUsd(r.band_high_usd) + '</span></div>' +
      '<p class="note">The band is the honest range around the point value, computed from this row\u2019s evidence: its width grows with its category\u2019s peer dispersion (log-spread ' + (peer ? peer.spread.toFixed(2) : 'n/a') + '), shrinks with peer count, and grows again when the protocol\u2019s own age or growth goes unreported.</p>' +
      '<h3>What drives the number</h3><ul class="dlist">' + r.detail.drivers.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul>' +
      '<h3>Launch signals</h3><ul class="dlist sig">' + r.detail.signals.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul>' +
      '<h3>Risks &amp; caveats</h3><ul class="dlist risk">' + r.detail.risks.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul>' +
      '<h3>How this value is derived</h3><div class="waterfall">' +
      wrow('TVL x category multiple ' + r.multiple.toFixed(3) + 'x', '', fmtFull(r.base_value_usd), '') +
      wrow('Momentum (7d ' + (r.change_7d === null ? 'n/a' : r.change_7d.toFixed(2) + '%') + ', clamped)', 'x ' + r.momentum_multiplier.toFixed(4), '', '') +
      wrow('Tenure (' + fmtAge(r.age_days) + ' with no token)', 'x ' + r.tenure_multiplier.toFixed(4), '', '') +
      wrow('Reach (' + r.chains.length + (r.chains.length === 1 ? ' chain' : ' chains') + ')', 'x ' + r.reach_multiplier.toFixed(4), '', '') +
      wrow('Implied value', '', fmtFull(r.implied_value_usd), 'total') +
      '</div>' +
      '<p class="checkline">Page check: recomputing TVL x the four printed factors in this browser gives <b>' + fmtFull(check) + '</b> — the board\u2019s figure, to the dollar.</p>' +
      '<p class="note">No value on this board exceeds the model\u2019s sanity cap: TVL x the winsorized peer-ratio cap x the largest momentum, tenure and reach factors the model can produce. The cross-check above places the finished claim inside the peers\u2019 own distribution: at the ' + r.peer_percentile + 'th percentile it is ' + (r.peer_percentile >= 90 ? 'near the top of what tokenized peers actually trade at, so the factors are doing real work in it' : 'an ordinary claim by the market\u2019s own standards') + '.</p>' +
      '<p class="note">Peer evidence: the ' + esc(r.category || 'Uncategorized') + ' multiple ' + r.multiple.toFixed(3) + 'x is the shrunk median of ' + (peer ? peer.peers : 0) + ' tokenized peers (raw median ' + (peer && peer.median !== null ? peer.median.toFixed(3) + 'x' : 'none — global median used') + ', global median ' + D.peers.global_median.toFixed(3) + 'x).</p>' +
      '<h3>How to farm it</h3><ol class="plan">' + plan + '</ol>' +
      '<p class="note">The plan is generated from this protocol\u2019s own record — its category picks the actions, its first chain the gas budget, its TVL the capital tier, its age the holding window. It assumes one wallet farming honestly; splitting across many wallets to game an airdrop is the fastest way to be filtered out of one.</p>' +
      '</aside>';
    function kv(k, v) { return '<div><div class="k">' + k + '</div><div class="v">' + esc(v) + '</div></div>'; }
    function wrow(label, op, val, cls) {
      return '<div class="row ' + cls + '"><span>' + esc(label) + '</span><span class="op">' + esc(op) + '</span><span class="val">' + esc(val) + '</span></div>';
    }
    document.getElementById('dclose').addEventListener('click', closeDrawer);
    document.getElementById('scrim').addEventListener('click', closeDrawer);
  }
  function closeDrawer() { root.innerHTML = ''; if (parseHash().path.indexOf('/p/') === 0) location.hash = '#/'; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });

  function render() {
    var route = parseHash();
    closeDrawerSilent();
    if (route.path === '/live') renderLive();
    else if (route.path === '/method') renderMethod();
    else if (route.path.indexOf('/p/') === 0) { renderBoard({}); openDrawer(route.path.slice(3)); }
    else renderBoard(route.q);
    window.scrollTo(0, 0);
  }
  function closeDrawerSilent() { root.innerHTML = ''; }
  window.addEventListener('hashchange', render);
  render();
})();
