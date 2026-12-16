"""Builds biziq-data.js from a BizIQ portal capture folder.

Usage:  python3 -I pipeline/biziq_portal.py <capture folder> biziq-data.js

The capture folder (the unzipped BizIQ_Portal_Capture) stays out of this repo: it holds
reviewer names, billing and BizIQ contact details. Only counts, dates and public
business details are written to the data file.
"""
import csv, json, sys, datetime as dt
D, out = sys.argv[1], sys.argv[2]
def rows(n): return list(csv.DictReader(open(D + '/data/' + n)))
def num(v):
    if v == '': return None
    f = float(v); return int(f) if f == int(f) else f
k = json.load(open(D + '/data/kpis.json'))
monthly = [{kk: (v if kk in ('month', 'notes') else num(v)) for kk, v in r.items() if kk != 'notes'} for r in rows('monthly_report_history.csv')]
rank = [{'week': r['week'], 'page1': int(r['keywords_on_page_1']), 'page2': int(r['keywords_on_page_2'])} for r in rows('google_page1_page2_weekly.csv')]
# GBP daily -> full Mon-Sun weeks, Sep 14 .. Dec 6 (Dec 7-10 not yet reported by Google)
def weekly(name, cols):
    acc = {}
    for r in rows(name):
        d = dt.date.fromisoformat(r['date'])
        if d < dt.date(2026, 9, 14) or d > dt.date(2026, 12, 6): continue
        ws = d - dt.timedelta(days=d.weekday())
        a = acc.setdefault(ws.isoformat(), {c: 0 for c in cols}); a['n'] = a.get('n', 0) + 1
        for c in cols: a[c] += int(r[c])
    assert all(a['n'] == 7 for a in acc.values())
    return [dict(week=w, **{c: a[c] for c in cols}) for w, a in sorted(acc.items())]
actions = weekly('gbp_actions_daily.csv', ['website_visits', 'phone_calls', 'direction_requests'])
views = weekly('gbp_views_daily.csv', ['search_mobile', 'search_desktop', 'maps_mobile', 'maps_desktop'])
rv = rows('reviews.csv')  # counts only: no reviewer names or text leave the capture
byYear, byStar = {}, {}
for r in rv:
    byYear[r['date'][:4]] = byYear.get(r['date'][:4], 0) + 1
    byStar[r['stars']] = byStar.get(r['stars'], 0) + 1
ct = rows('content_completed.csv')
sub = rows('listings_submissions.csv'); subStatus = {}
for r in sub: subStatus[r['status']] = subStatus.get(r['status'], 0) + 1
pt = rows('project_tasks.csv'); phases = {}
for r in pt: phases[r['phase']] = phases.get(r['phase'], 0) + 1
live = rows('listings_live.csv'); liveValue = {}
for r in live: liveValue[r['listing_value']] = liveValue.get(r['listing_value'], 0) + 1
md = open(D + '/01_rankings.md').read().split('\n')
kw, notRanked, dist = [], [], []
i0 = next(i for i, l in enumerate(md) if l.startswith('keyword | Organic desktop'))
for l in md[i0 + 1:]:
    if l.startswith('Not ranking'):
        notRanked = [x.strip() for x in l.split(':', 1)[1].split(',')]; break
    c = [x.strip() for x in l.split('|')]; assert len(c) == 9, l
    kw.append({'keyword': c[0], 'cells': c[1:]})
d0 = next(i for i, l in enumerate(md) if l.startswith('date | #1'))
for l in md[d0 + 1:]:
    if not l.strip(): break
    c = [x.strip() for x in l.split('|')]
    dist.append({'date': c[0].replace(' (partial run)', ''), 'partial': 'partial' in c[0], 'counts': [int(x) for x in c[1:]]})
other = rows('listings_other_found.csv')
import re
am = open(D + '/02_website_analytics.md').read().split('\n')
def line(prefix): return next(l for l in am if l.startswith(prefix)).split(':', 1)[1].strip()
def pairs(txt):
    out = []
    for part in txt.split(','):
        m = re.match(r'^\s*(.+?)\s+(\d+)\s*$', part)
        if m: out.append([m.group(1), int(m.group(2))])
    return out
pages = []
for part in am[next(i for i, l in enumerate(am) if l.startswith('Pages and Screens')) + 1].split(' | '):
    m = re.match(r'^\s*(/\S*)(?: \(home\))?\s+(\d+)\s+(\d+)\s*$', part)
    if m: pages.append([m.group(1), int(m.group(2)), int(m.group(3))])
daily = []
for l in am:
    m = re.match(r'^(Nov|Dec)(\d+) (\d+) (\d+) ', l)
    if m: daily.append({'day': m.group(1) + ' ' + m.group(2), 'sessions': int(m.group(3)), 'users': int(m.group(4))})
assert len(daily) == 30
ws = k['website_analytics_last_30d']
analytics = {'range': 'Nov 10 – Dec 10, 2026', 'sessions': ws['sessions'], 'users': ws['unique_users'], 'pageviews': ws['pageviews'],
  'pagesPerSession': ws['pages_per_session'], 'avgTime': ws['avg_time_on_site'], 'bounce': ws['bounce_rate_pct'],
  'sources': ws['search_source'], 'devices': ws['devices_pageviews_last_year'],
  'cities': pairs(line('Top 10 Cities')), 'referrals': pairs(line('Referral Sources').split(', then')[0])[:8],
  'pages': pages[:25], 'pagesListed': len(pages), 'daily': daily}
rm = open(D + '/06_reputation.md').read()
cum = dict(re.findall(r'(Dec\d\d) (\d+)', rm.split('Collected Reviews')[1].split('\n')[1]))
byMonth26, yearStar, low = {}, {}, []
for r in rv:
    y = r['date'][:4]; yearStar.setdefault(y, {}); yearStar[y][r['stars']] = yearStar[y].get(r['stars'], 0) + 1
    if y == '2026': byMonth26[r['date'][:7]] = byMonth26.get(r['date'][:7], 0) + 1
    if int(r['stars']) <= 2: low.append({'date': r['date'], 'stars': int(r['stars'])})
# ---- sections added Dec 16: search terms, social, onboarding tasks, new keywords, profile on file ----
def mdfile(n): return open(D + '/' + n).read().split('\n')
g4 = mdfile('04_gbp_keywords_actions.md')
t0 = next(i for i, l in enumerate(g4) if l.startswith('keyword | May'))
terms = []
for l in g4[t0 + 1:]:
    if not l.strip(): break
    c = [x.strip() for x in l.split(' | ')]; assert len(c) == 8, l
    terms.append({'term': c[0], 'values': [int(x) for x in c[1:]]})
novLine = next(l for l in g4 if l.startswith('sanctuary 842'))
termsNov = []
for part in novLine.split(' | '):
    m = re.match(r'^(.+) (\d+) ([+-]\d+|New)$', part.strip()); assert m, part
    termsNov.append({'term': m.group(1), 'impressions': int(m.group(2)), 'change': m.group(3)})
def series(l):
    return [{'date': m.group(1) + ' ' + m.group(2), 'value': int(m.group(3))} for m in re.finditer(r'([A-Z][a-z]{2})(\d+) (\d+)', l.split(':', 1)[1])]
newG = series(next(l for l in md if l.startswith('weekly Google:')))
newM = series(next(l for l in md if l.startswith('weekly Maps:')))
assert len(newG) == len(newM) == 16
impLine = next(l for l in md if l.strip().startswith('Nov 11: Google 12'))
improved = []
for part in impLine.split('(')[0].split('|'):
    m = re.match(r'^\s*([A-Z][a-z]{2} \d+): (?:Google )?(\d+), (?:Maps )?(\d+)\s*$', part); assert m, part
    improved.append({'date': m.group(1), 'google': int(m.group(2)), 'maps': int(m.group(3))})
fb = rows('social_facebook_daily.csv')
social = dict(k['social_facebook_last_30d'], range='Nov 10 – Dec 10, 2026', prior='Oct 11 – Nov 9, 2026',
  daily=[{'date': r['date'], 'likes': int(r['likes']), 'shares': int(r['shares']), 'comments': int(r['comments']), 'posts': int(r['posts']),
          'impressions': int(r['impressions']), 'followers': int(r['new_followers']), 'reach': int(r['reach'])} for r in fb],
  # post topics as listed on the portal's Posts tab (11_social_media.md)
  published=[['2026-12-08', 'Co-occurring care'], ['2026-12-02', 'Holidays and mental health (NAMI statistic)'], ['2026-11-26', 'Thanksgiving'],
             ['2026-11-23', 'Personalized treatment: counseling, EMDR, group, yoga and meditation'], ['2026-11-17', 'Gender-responsive care, ASU partnership, C.O.R.E. Team'],
             ['2026-11-12', 'Levels of care explained: Residential, PHP, IOP, Sober Living'], ['2026-11-11', 'Veterans Day']],
  scheduled=[['2026-12-16', 'Teens and winter break'], ['2026-12-25', 'Christmas message with the 988 line'], ['2026-12-28', 'Starting in January: "Day One Doesn\'t Need a Calendar"']])
# onboarding tasks: task, phase and date only (BizIQ staff names stay in the capture)
tasks = sorted([{'date': r['completed'], 'task': r['task'], 'phase': r['phase']} for r in pt], key=lambda x: x['date'])
gp = mdfile('03_website_health_and_gbp.md'); lp = mdfile('12_account_and_location.md')
svc = next(l for l in lp if l.startswith('- Services listed:')).split(':', 1)[1].strip().split(', ')
profile = {'hours': 'Monday – Friday, 8:00am – 6:00pm', 'weekend': 'Saturday and Sunday not listed',
  'categories': ['Mental health service (primary)', 'Addiction treatment center'],
  'attributesSet': ['Wheelchair accessible entrance: Yes'], 'attributesNote': 'Every other attribute shows "Not Selected"',
  'links': ['Facebook', 'Instagram', 'YouTube'], 'services': svc, 'payments': ['American Express', 'Cash', 'MasterCard', 'Discover', 'Visa'],
  'languages': ['English'], 'founded': 2023, 'certifications': 'LegitScript certified', 'associations': 'Joint Commission', 'specialHours': 'None set'}
assert any('MENTAL HEALTH SERVICE' in l for l in gp) and len(svc) == 22
EXTRA_KEYS = {'searchTerms': {'months': ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'], 'top': terms, 'nov': termsNov},
  'newKeywords': {'google': newG, 'maps': newM}, 'keywordsImproved': improved, 'social': social,
  'tasks': tasks, 'staffCount': len(set(r['assignee'] for r in pt)), 'profile': profile, 'notActive': k['not_active']}
P = {
  'analytics': analytics,
  'reviewsDetail': {'cumulativeYearEnd': {('20' + kk[3:]): int(v) for kk, v in cum.items()}, 'byMonth2026': byMonth26, 'byYearStar': yearStar, 'low': sorted(low, key=lambda x: x['date'], reverse=True)},
  'keywords': kw, 'keywordsNotRanked': notRanked, 'positionHistory': dist,
  'listingsLive': [[r['directory'], r['site_type'], r['listing_value'], r['domain_authority']] for r in live],
  'listingsSubmissions': [[r['domain'], r['site_type'], r['listing_value'], r['domain_authority'], r['status']] for r in sub],
  'listingsOther': [[r['directory'], r['site_type'], r['listing_value'], r['domain_authority']] for r in other],
  'contentCompleted': [{'date': r['date'], 'type': r['type'], 'title': r['title']} for r in ct],
  'submissions': {'total': len(sub), 'byStatus': subStatus, 'problems': [{'domain': r['domain'], 'status': r['status']} for r in sub if r['status'] != 'Submitted/Published']},
  'projects': {'total': len(pt), 'complete': sum(1 for r in pt if r['status'] == 'Complete'), 'byPhase': phases, 'first': min(r['completed'] for r in pt), 'last': max(r['completed'] for r in pt)},
  'liveListings': {'total': len(live), 'byValue': liveValue},
  'snapshot': k['snapshot_date'], 'started': '2026-05-18', 'package': 'Platinum Marketing Package',
  'monthly': monthly, 'rankingsWeekly': rank, 'gbpActionsWeekly': actions, 'gbpViewsWeekly': views,
  'gbp30': k['google_business_profile_last_30d'], 'rankings': k['rankings'],
  'reputation': {'rating': k['reputation']['average_rating'], 'total': len(rv), 'byStar': byStar, 'byYear': byYear},
  'listings': k['listings'], 'health': k['website_health'], 'content': k['content'],
  'siteSessionsByMonth': k['website_analytics_last_30d']['sessions_by_month'],
}
P.update(EXTRA_KEYS)
open(out, 'w').write('/* BizIQ marketing portal capture, read from customer.biziq.com on Dec 10, 2026.\n'
  '   Every number is the portal\'s own; weekly Google Business Profile figures are the\n   portal\'s daily values summed into full Monday-Sunday weeks.\n'
  '   Reviews are carried as counts only (no reviewer names, no review text).            */\n'
  'var BIZIQ_PORTAL = ' + json.dumps(P, indent=1) + ';\n')
print('wrote', out, len(P), 'sections')
