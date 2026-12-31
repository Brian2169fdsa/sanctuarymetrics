/* ==========================================================================
   Sanctuary Recovery Centers — shared render helpers
   Chart geometry matches the original hand-built SVGs: 560-wide viewBox,
   18px bar gap, 176 baseline, value label 7px above the bar, x-labels at 192.
   ========================================================================== */

function esc(s) {
  return String(s).replace(/&(?![a-zA-Z#][a-zA-Z0-9]{0,7};)/g, '&amp;')
                  .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function r1(n) { return (Math.round(n * 10) / 10).toFixed(1); }

/* ── chart sizing ───────────────────────────────────────────────────────
   Charts render 1:1 — the viewBox width equals the container's real pixel
   width — so label text renders at its true CSS size on every device
   instead of being scaled down with the viewBox.                         */
function chartW(inGrid2) {
  var vw = document.documentElement.clientWidth;
  /* the sheet is full-bleed, so the chart budget is the viewport itself
     (capped by --sheet-max when that dial is set to a length) */
  var cap = getComputedStyle(document.documentElement).getPropertyValue('--sheet-max').trim();
  var capPx = /^\d+px$/.test(cap) ? parseInt(cap, 10) : Infinity;
  var sheet = Math.min(capPx, vw);
  var pad = vw <= 720 ? 20 : 40;
  var avail = sheet - pad * 2;
  if (inGrid2 && vw > 720) { avail = (avail - 20) / 2; }
  avail -= 40; /* .card horizontal padding */
  return Math.max(200, Math.round(avail));
}
function isCompact(W) { return W < 420; }

/* ── vertical bar chart (weekly / monthly series) ─────────────────────── */
function vbar(series, color, W) {
  var n = series.length; if (!n) { return ''; }
  W = W || 560;
  var gap = isCompact(W) ? 8 : 18, w = (W - gap * (n - 1)) / n, base = 176, H = 140;
  var max = 0;
  series.forEach(function (d) { if (d.value > max) { max = d.value; } });
  if (!max) { max = 1; }
  var s = '<svg viewBox="0 0 ' + W + ' 200" class="chart" role="img" aria-label="bar chart">' +
          '<line x1="0" y1="176" x2="' + W + '" y2="176" stroke="#E4EBEF"/>';
  series.forEach(function (d, i) {
    var h = d.value / max * H, x = i * (w + gap), y = base - h, cx = x + w / 2;
    s += '<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="' + r1(h) +
         '" rx="3" fill="' + color + '"/>' +
         '<text x="' + r1(cx) + '" y="' + r1(y - 7) + '" text-anchor="middle" class="bval">' + fmt(d.value) + '</text>' +
         '<text x="' + r1(cx) + '" y="192.0" text-anchor="middle" class="blab">' + esc(d.label) + '</text>';
  });
  return s + '</svg>';
}

/* ── horizontal bar chart ─────────────────────────────────────────────
   Wide: label column | bar | value.  Narrow: label + value on one line
   with a full-width bar beneath, so nothing is squeezed.                */
function hbar(series, opts) {
  opts = opts || {};
  var n = series.length; if (!n) { return ''; }
  var W = opts.W || 560;
  var max = 0;
  series.forEach(function (d) { if (d.value > max) { max = d.value; } });
  if (!max) { max = 1; }
  var s, vh;

  if (isCompact(W)) {
    var rowH = 46;
    vh = n * rowH + 4;
    s = '<svg viewBox="0 0 ' + W + ' ' + vh + '" class="chart" role="img" aria-label="bar chart">';
    series.forEach(function (d, i) {
      var y = i * rowH;
      s += '<text x="0" y="' + (y + 12) + '" class="hlab">' + esc(d.label) + '</text>' +
           '<text x="' + W + '" y="' + (y + 12) + '" text-anchor="end" class="hval">' + fmt(d.value) + '</text>' +
           '<rect x="0" y="' + (y + 20) + '" width="' + r1(d.value / max * W) + '" height="14" rx="3" fill="' +
           (d.color || opts.color || '#2C5468') + '"/>';
    });
    return s + '</svg>';
  }

  var barX = opts.barX ? Math.round(opts.barX / 560 * W) : Math.min(190, Math.max(110, Math.round(W * 0.27)));
  var maxW = W - barX - 70, rowH = 34, top = 10, bh = 20;
  vh = n * rowH + 8;
  s = '<svg viewBox="0 0 ' + W + ' ' + vh + '" class="chart" role="img" aria-label="bar chart">';
  series.forEach(function (d, i) {
    var y = top + i * rowH, w = d.value / max * maxW, tb = y + 15;
    s += '<text x="0" y="' + tb + '" class="hlab">' + esc(d.label) + '</text>' +
         '<rect x="' + barX + '" y="' + y + '" width="' + r1(w) + '" height="' + bh + '" rx="3" fill="' +
         (d.color || opts.color || '#2C5468') + '"/>' +
         '<text x="' + r1(barX + w + 8) + '" y="' + tb + '" class="hval">' + fmt(d.value) + '</text>';
  });
  return s + '</svg>';
}

/* ── trend line chart (compare page) ──────────────────────────────────── */
function trend(points, color, W) {
  var n = points.length; if (n < 2) { return ''; }
  W = W || 560;
  var padX = isCompact(W) ? 26 : 46, base = 176, H = 140, top = 26;
  var max = 0;
  points.forEach(function (d) { if (d.value > max) { max = d.value; } });
  if (!max) { max = 1; }
  var xs = function (i) { return padX + i * ((W - padX * 2) / (n - 1)); };
  var ys = function (v) { return base - (v / max) * H; };
  var s = '<svg viewBox="0 0 ' + W + ' 200" class="chart" role="img" aria-label="trend chart">' +
          '<line x1="0" y1="176" x2="' + W + '" y2="176" stroke="#E4EBEF"/>';
  var d = '';
  points.forEach(function (p, i) { d += (i ? ' L' : 'M') + r1(xs(i)) + ' ' + r1(ys(p.value)); });
  s += '<path d="' + d + ' L' + r1(xs(n - 1)) + ' 176 L' + r1(xs(0)) + ' 176 Z" fill="' + color + '" opacity=".10"/>';
  s += '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
  points.forEach(function (p, i) {
    var x = xs(i), y = ys(p.value);
    s += '<circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="4.5" fill="#fff" stroke="' + color + '" stroke-width="2.5"/>' +
         '<text x="' + r1(x) + '" y="' + r1(Math.max(top - 8, y - 13)) + '" text-anchor="middle" class="bval">' + fmt(p.value) + '</text>' +
         '<text x="' + r1(x) + '" y="192.0" text-anchor="middle" class="blab">' + esc(p.label) + '</text>';
  });
  return s + '</svg>';
}

/* ── table (always emits a <thead> so the mobile stacker works) ─────────
   Column alignment is detected from the data: a column whose cells are
   overwhelmingly numeric is right-aligned, everything else stays left.  */
function autoNumeric(head, rows) {
  var num = [];
  for (var c = 0; c < head.length; c++) {
    if (c === 0) { num.push(false); continue; }
    var hits = 0, seen = 0;
    for (var r = 0; r < rows.length; r++) {
      var cell = rows[r][c];
      if (cell === undefined || cell === null) { continue; }
      if (typeof cell === 'object') { seen++; continue; }
      seen++;
      if (/^[+\-▲▼\s]*[\d,.]+\s*(%|stars?|K)?$/.test(String(cell).trim())) { hits++; }
    }
    num.push(seen > 0 && hits / seen >= 0.8);
  }
  return function (i) { return !!num[i]; };
}

function table(head, rows, opts) {
  opts = opts || {};
  var numeric = opts.numeric || autoNumeric(head, rows);
  var s = '<div class="tw"><table><thead><tr>';
  head.forEach(function (h, i) { s += '<th' + (numeric(i) ? ' class="n"' : '') + '>' + esc(h) + '</th>'; });
  s += '</tr></thead><tbody>';
  rows.forEach(function (row, ri) {
    s += '<tr' + (opts.highlight === ri ? ' style="background:#fbf3ec"' : '') + '>';
    row.forEach(function (cell, i) {
      if (cell && typeof cell === 'object' && cell.tag) {
        s += '<td><span class="tag ' + cell.tag + '">' + esc(cell.text) + '</span></td>';
      } else {
        s += '<td' + (numeric(i) ? ' class="n"' : '') + '>' + cell + '</td>';
      }
    });
    s += '</tr>';
  });
  return s + '</tbody></table></div>';
}

/* ── KPI card row ─────────────────────────────────────────────────────── */
function kpis(list, cols) {
  var style = cols ? ' style="grid-template-columns:repeat(' + cols + ',1fr)"' : '';
  var s = '<div class="kpis"' + style + '>';
  list.forEach(function (k) {
    s += '<div class="kpi"><div class="lab">' + esc(k.lab) + '</div><div class="num">' + esc(k.num) + '</div>';
    if (k.chg) {
      s += '<span class="chg" style="color:' + (k.dir === 'up' ? '#2E8B6F' : (k.dir === 'down' ? '#C0492B' : 'var(--muted)')) + '">' + esc(k.chg) + '</span> ';
    }
    if (k.note) { s += '<div class="note">' + esc(k.note) + '</div>'; }
    if (k.w) { s += '<div class="note" style="margin-top:4px;opacity:.85">' + esc(k.w) + '</div>'; }
    s += '</div>';
  });
  return s + '</div>';
}

/* ── section header with dot + source window chip ─────────────────────── */
function sechead(name, color, source, window) {
  return '<div class="sechead"><span class="dot" style="background:' + color + '"></span><h2>' + esc(name) + '</h2></div>' +
         '<p class="sub">' + source + (window ? ' &nbsp;·&nbsp; <span class="win-chip">' + esc(window) + '</span>' : '') + '</p>';
}

/* ── "no new export" muted state — never carries values forward ───────── */
function noExport(lastWindow) {
  return '<div class="noexport"><b>No new export this period</b>' +
         'Last measured <span class="win">' + esc(lastWindow) + '</span>. ' +
         'Figures from that window are intentionally not repeated here — they belong to the Aug 6 snapshot, ' +
         'not to this one. Switch the period selector to see them.</div>';
}

/* ── page chrome shared by both pages ─────────────────────────────────── */
function pageHeader(titleText, line1, line2, current) {
  return '<header>' +
    /* data.js carries the logo inline as a data URI; fall back to the file
       on disk so ui.js stands on its own on pages that skip data.js. */
    '<img src="' + (typeof LOGO !== 'undefined' && LOGO ? LOGO : 'logo.png') +
      '" alt="Sanctuary Recovery Centers">' +
    '<div class="rtitle">' +
      '<div class="k">' + esc(titleText) + '</div>' +
      '<div class="s">' + line1 + '</div>' +
      '<div class="s">' + line2 + '</div>' +
    '</div></header>' +
    '<nav class="topnav">' +
      /* data-need: account.js hides links the signed-in person can't open */
      '<a href="home.html"' + (current === 'home' ? ' aria-current="page"' : '') + '>Home</a>' +
      '<a href="index.html" data-need="reports"' + (current === 'report' ? ' aria-current="page"' : '') + '>Report</a>' +
      '<a href="compare.html" data-need="reports"' + (current === 'compare' ? ' aria-current="page"' : '') + '>Compare</a>' +
      '<a href="twoweeks.html" data-need="reports"' + (current === 'twoweeks' ? ' aria-current="page"' : '') + '>Two weeks at a glance</a>' +
      '<a href="biziq.html" data-need="reports"' + (current === 'biziq' ? ' aria-current="page"' : '') + '>BizIQ reports</a>' +
      '<a href="projects.html"' + (current === 'projects' ? ' aria-current="page"' : '') + '><span data-need="reports">Projects</span>' +
        '<span data-need="staff-only">My requests</span></a>' +
      '<a href="social.html"' + (current === 'social' ? ' aria-current="page"' : '') + '>Social media</a>' +
      '<a href="print.html"' + (current === 'print' ? ' aria-current="page"' : '') + '>Print orders</a>' +
      '<a href="photos.html"' + (current === 'photos' ? ' aria-current="page"' : '') + '>Photos</a>' +
      '<a href="website.html"' + (current === 'website' ? ' aria-current="page"' : '') + '>Website edits</a>' +
      '<a href="salesforce.html"' + (current === 'salesforce' ? ' aria-current="page"' : '') + '>Salesforce</a>' +
      '<a href="offboarding.html"' + (current === 'offboarding' ? ' aria-current="page"' : '') + '>Offboarding</a>' +
      '<a href="signature.html"' + (current === 'signature' ? ' aria-current="page"' : '') + '>Email signature</a>' +
      '<a href="sanctuaryci.html" data-need="reports"' + (current === 'sanctuaryci' ? ' aria-current="page"' : '') + '>sanctuaryci.org Metrics</a>' +
      '<a href="fundraising.html" data-need="reports"' + (current === 'fundraising' ? ' aria-current="page"' : '') + '>SCI Fundraising</a>' +
      '<a href="pal-email.html" data-need="reports"' + (current === 'pal' ? ' aria-current="page"' : '') + '>PAL Email Send</a>' +
      '<a href="cpao-admin.html"' + (current === 'cpao' ? ' aria-current="page"' : '') + '>HEAplus (CP-AO)</a>' +
      '<a class="navbtn" href="costs.html" data-need="costs">Cost cutting</a>' +
    '</nav><hr class="phoenix">';
}

function pageFooter(dataLine) {
  return '<hr class="phoenix"><footer>' +
    'Sanctuary Recovery Centers · True Healing &amp; Continued Care™ · Phoenix, AZ · (480) 999-0353<br>' +
    'Internal report. Source data windows: ' + esc(dataLine) + '. ' +
    'Channels without a new export for a period are shown blank rather than carried forward.' +
    '</footer>';
}

/* Banner for periods whose numbers are mock data, not verified exports. */
function sampleBanner() {
  return '<div class="warn" role="note"><b>Sample data — not real figures.</b> This period was filled with mock ' +
    'numbers and will be replaced with the real pull for the same windows. Don\'t quote or share it.</div>';
}

/* ── mobile stacked-table labels (re-run after every render) ──────────── */
function applyDataLabels(root) {
  (root || document).querySelectorAll('table').forEach(function (t) {
    var hs = [].map.call(t.querySelectorAll('thead th'), function (th) { return th.textContent.trim(); });
    if (!hs.length) { return; }
    t.querySelectorAll('tbody tr').forEach(function (tr) {
      [].forEach.call(tr.children, function (td, i) { if (hs[i]) { td.setAttribute('data-label', hs[i]); } });
    });
  });
}

/* ── card block ───────────────────────────────────────────────────────── */
function card(title, inner, note) {
  return '<div class="card">' + (title ? '<h3>' + esc(title) + '</h3>' : '') + inner +
         (note ? '<p class="note" style="font-size:11.5px;color:var(--muted);margin:6px 0 0">' + note + '</p>' : '') +
         '</div>';
}
function grid2(a, b) { return '<div class="grid2">' + a + b + '</div>'; }

/* ── a list of table-cards laid out two per row ─────────────────────────
   Used for the optional per-channel `extra` blocks (audience tables,
   two-week cuts, messaging, pending lists) so a snapshot can add cards
   without every renderer needing a new named slot.                      */
function cardGrid(list) {
  if (!list || !list.length) { return ''; }
  var s = '';
  for (var i = 0; i < list.length; i += 2) {
    var a = cardOf(list[i]), b = list[i + 1] ? cardOf(list[i + 1]) : '';
    s += b ? grid2(a, b) : a;
  }
  return s;
}
function cardOf(x) {
  return card(x.title, table(x.head, x.rows, x.numeric ? { numeric: x.numeric } : undefined), x.note);
}

/* ── "pending verified export" state — distinct from "no new export" ──── */
function pendingExport(plannedWindow, lastWindow) {
  return '<div class="noexport"><b>Pending verified export</b>' +
         'This channel is being re-pulled. The incoming export will cover <span class="win">' + esc(plannedWindow) + '</span>. ' +
         'The last verified figures are from <span class="win">' + esc(lastWindow) + '</span> and are deliberately NOT ' +
         'carried forward into this period — switch the period selector to see them in their own snapshot.</div>';
}

/* ── BizIQ campaign report (vendor report — not period-scoped) ───────── */
function renderBizIQ(B) {
  B = B || BIZIQ;
  return '<section>' +
  '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:20px;flex-wrap:wrap">' +
    '<div>' +
      '<div class="sechead"><span class="dot" style="background:var(--gold)"></span><h2>' + esc(B.title) + '</h2></div>' +
      '<p class="sub">' + esc(B.source) + ' &nbsp;·&nbsp; reporting period: <span class="win-chip">' + esc(B.window) + '</span></p>' +
    '</div>' +
    '<img src="logo.png" alt="BizIQ — smart local marketing" style="height:44px;width:auto;display:block;flex:0 0 auto">' +
  '</div>' +
  '<p class="lead">' + B.intro + '</p>' +
  card(B.listings.title, table(B.listings.head, B.listings.rows)) +
  '<h3 style="font-size:15px;margin:18px 0 0;font-family:Inter,sans-serif;font-weight:700;letter-spacing:0">GMB insights</h3>' +
  kpis(B.gmb, 3) +
  grid2(
    '<div class="card"><h3>' + esc(B.rankings.title) + '</h3>' +
      table(B.rankings.head, B.rankings.rows, { numeric: function () { return false; } }) +
      '<h3 style="margin-top:16px">' + esc(B.distribution.title) + '</h3>' +
      table(B.distribution.head, B.distribution.rows) +
    '</div>',
    '<div class="card"><h3>' + esc(B.reputation.title) + '</h3>' +
      table(B.reputation.head, B.reputation.rows) +
      '<div class="warn">' + B.followUp + '</div>' +
    '</div>'
  ) +
  '<div class="warn">' + B.warn + '</div>' +
  '</section>';
}
