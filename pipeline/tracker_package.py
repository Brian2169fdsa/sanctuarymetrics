"""Tracker update package -> one import file for the Projects page.
Usage: python3 -I build.py <package folder> <hints.json or -> <out.json>"""
import csv, glob, json, re, sys
D, hintsPath, out = sys.argv[1], sys.argv[2], sys.argv[3]
hints = json.load(open(hintsPath)) if hintsPath != '-' else {}
def one(pattern): m = sorted(glob.glob(D + '/' + pattern)); assert len(m) == 1, pattern; return m[0]
startPath = one('00_START_HERE_*.md'); start = open(startPath).read()
ASOF = re.search(r'(\d{4}-\d{2}-\d{2})', startPath).group(1)
blocks = re.findall(r'```\n(.*?)```', start, re.S)
assert len(blocks) == 4
YEAR = ASOF[:4]; MON = dict(Jan=1, Feb=2, Mar=3, Apr=4, May=5, Jun=6, Jul=7, Aug=8, Sep=9, Oct=10, Nov=11, Dec=12)
def cells(l): return [c.strip() for c in l.split('|')]
def due(t):
    m = re.search(r'Due ([A-Z][a-z]{2}) (\d+)', t)
    return '%s-%02d-%02d' % (YEAR, MON[m.group(1)], int(m.group(2))) if m else ''
def waiting(t):
    m = re.search(r'(?:[Ww]aiting on|[Bb]locked on) ([A-Z][A-Za-z]+(?:\'s visit)?|approval to relaunch)', t)
    return m.group(1) if m else ''
changes, order = {}, []
def change(i):
    if i not in changes: changes[i] = {'id': i, 'hint': hints.get(i, ''), 'old': '', 'set': {}, 'updates': []}; order.append(i)
    return changes[i]
for l in blocks[0].strip().split('\n')[1:]:
    c = cells(l); assert len(c) == 5, l
    ch = change(c[0]); src = c[3]; note = c[4]
    if c[1] in ('status', 'owner'):
        old, new = [x.strip() for x in c[2].split('->')]
        ch['set'][c[1]] = new
        if c[1] == 'status': ch['old'] = old
        if note: ch['updates'].append({'text': '%s (%s)' % (note, src), 'waiting_on': waiting(note)})
    else:
        assert c[1] == 'notes' and c[2].startswith('+ '), l
        text = c[2][2:] + ('. ' + note if note else '')
        ch['updates'].append({'text': '%s (%s)' % (text, src), 'waiting_on': waiting(text)})
for l in blocks[2].strip().split('\n'):
    c = cells(l); assert len(c) == 4, l
    ch = change(c[0]); ch['hint'] = hints.get(c[0], ''); ch['label'] = c[1]; ch['set']['status'] = c[2]
    ch['updates'].append({'text': c[3], 'waiting_on': ''})
new = []
for l in blocks[1].strip().split('\n'):
    c = cells(l); assert len(c) == 7 and c[0] == 'NEW', l
    new.append({'title': c[1], 'owner': re.sub(r'^Owner ', '', c[2]).replace('unassigned', '').replace('Brian', 'Brian Reinhart', 1) if c[2] != 'Owner Brian Reinhart' else 'Brian Reinhart', 'status': c[3],
                'importance': '' if c[4] == '—' else c[4], 'due': due(c[5]), 'notes': c[6]})
# see-also links, keyed by LR number
links = {}
for part in re.split(r'\s*\|\s*|\n', blocks[3].strip()):
    if '->' not in part: continue
    left, right = [x.strip() for x in part.split('->')]
    m = re.match(r'LR(\d+)[–-](\d+)$', left)
    ids = ['LR%d' % n for n in range(int(m.group(1)), int(m.group(2)) + 1)] if m else ['LR' + x.replace('LR', '') for x in left.split('/')]
    for i in ids: links[i] = right
lr = open(one('Leadership_Requests_Section_*.md')).read().split('\n')
STAT = {'Done': 'Complete', 'In progress': 'In Progress', 'Waiting on others': 'On Hold', 'Not started': 'New'}
lead, group = [], ''
for l in lr:
    if l.startswith('## ') and re.match(r'## [A-D]\. ', l): group = l[3:].strip()
    if not l.startswith('| LR'): continue
    c = cells(l)[1:-1]; assert len(c) == 6, l
    m = re.match(r'\*\*(.+?)\*\*(?:\s*\*\((.+?)\)\*)?$', c[3]); assert m, c[3]
    req = c[1]; extra = ''
    m2 = re.search(r'\s*\*\((.+?)\)\*$', req)
    if m2: extra = m2.group(1); req = req[:m2.start()]
    notes = [] if c[5] == '—' else ['Next step: ' + c[5]]
    if m.group(2): notes.append('(' + m.group(2) + ')')
    if extra: notes.append('(' + extra + ')')
    if c[0] in links: notes.append('See also: ' + links[c[0]])
    lead.append({'title': c[0] + ' · ' + req, 'owner': c[2], 'status': STAT[m.group(1)], 'group': group, 'notes': '\n'.join(notes), 'update': c[4]})
fam = json.load(open(D + '/holiday_families.json'))
# phone numbers and emails are left out of the import: the page never stores or shows them
def no_contact(o):
    if isinstance(o, dict): return {k: no_contact(v) for k, v in o.items() if k not in ('phone', 'email')}
    return [no_contact(x) for x in o] if isinstance(o, list) else o
fam = no_contact(fam)
don = [dict(date=r['date'], campaign=r['campaign'], donor=r['donor'], amount=float(r['amount_usd']), method=r['method']) for r in csv.DictReader(open(D + '/holiday_donations.csv'))]
hm = open(D + '/Holiday_Family_Giving_Dashboard_Section.md').read()
CAMPAIGN = 'Merry Christmas Select A Family'
camp = [d for d in don if d['campaign'] == CAMPAIGN]; other = [d for d in don if d['campaign'] != CAMPAIGN]
checklist = [{'text': t, 'done': False} for t in re.findall(r'^- \[ \] (.+)$', hm, re.M)]
flags = re.findall(r'^- \*\*(.+?):\*\* (.+)$', start.split('## 6.')[1], re.M)
ops = {'format': 'tracker-update-1', 'label': 'Tracker update ' + ASOF, 'asOf': ASOF,
  'changes': [changes[i] for i in order], 'new': new, 'leadership': {'asOf': ASOF, 'title': 'Leadership Requests: what you asked for, and where it stands', 'rows': lead},
  'holiday': {'title': 'Holiday Family Giving 2026 (Sanctuary Community Initiative)', 'asOf': ASOF, 'campaign': CAMPAIGN, 'goal': 2000,
              'nominations': 'Closed Dec 15', 'status': 'Reviewing nominations: pick a family',
              'familiesNote': 'from 13 real submissions: 2 duplicates merged; 3 test entries removed', 'checklist': checklist, 'donations': don,
              'donationsNote': 'Built from the Donorbox screenshots supplied Dec 16; the list may be incomplete. Re-export from Donorbox to confirm the total.'},
  'families': fam, 'flags': [{'label': a, 'text': b} for a, b in flags]}
json.dump(ops, open(out, 'w'), indent=1, ensure_ascii=False)
print(len(ops['changes']), 'changes;', len(new), 'new;', len(lead), 'leadership;', len(fam), 'families;', len(don), 'donations')
for c in ops['changes']: print(c['id'], c['set'], [u['waiting_on'] for u in c['updates']], '|', c['updates'][0]['text'][:70] if c['updates'] else '')
