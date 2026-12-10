# Claude in Chrome prompts: Nov 26 + Dec 10 snapshots

The report runs on alternate Thursdays: Oct 1, Oct 15, Oct 29, Nov 12 (pulled
Nov 11), **Nov 26** and **Dec 10**. The last pull ended Nov 10, so two snapshots
are owed. Each prompt below makes **two files**, one per snapshot. Drop all six
into `pipeline/pulls/` (or paste them to Claude Code) and they become the
`2026-11-26` and `2026-12-10` entries in `data.js`.

| Snapshot | Meta 28d | Meta 14d (last / prior) | Website 30d | Website 14d / 7d | LinkedIn 30d | LinkedIn 14d (last / prior) |
|---|---|---|---|---|---|---|
| Nov 26 | Oct 29 – Nov 25 | Nov 12–25 / Oct 29–Nov 11 | Oct 27 – Nov 25 | Nov 12–25 / Nov 19–25 | Oct 26 – Nov 24 | Nov 11–24 / Oct 28–Nov 10 |
| Dec 10 | Nov 12 – Dec 9 | Nov 26–Dec 9 / Nov 12–25 | Nov 10 – Dec 9 | Nov 26–Dec 9 / Dec 3–9 | Nov 9 – Dec 8 | Nov 25–Dec 8 / Nov 11–24 |

LinkedIn ends a day earlier because its data lags. Paste each prompt while
signed in to that platform.

---

## 1. Facebook + Instagram (Meta Business Suite)

```text
You are collecting verified analytics for an internal performance report. Every number must be read from the screen or an export. Never estimate, round, interpolate or fill a gap. If a number isn't available, write "NOT AVAILABLE" and why.

ACCOUNT: Sanctuary Recovery Centers. Facebook Page ID 100063738294812 (Business Suite asset 131544476868638) and its linked Instagram. Confirm in the top-left account switcher that Sanctuary Recovery Centers is selected before recording anything. Do NOT use Cholla or any other business. If you can't confirm it, stop and tell me.

WHERE: business.facebook.com → Insights (and Content for posts). Use the date picker's CUSTOM range with these exact dates.

Make TWO Markdown files:
- sanctuary-meta-2026-11-26.md: 28-day window Oct 29 – Nov 25, 2026. Two-week cuts: Nov 12–25 and Oct 29–Nov 11.
- sanctuary-meta-2026-12-10.md: 28-day window Nov 12 – Dec 9, 2026. Two-week cuts: Nov 26–Dec 9 and Nov 12–25.

For EACH file:
A. FACEBOOK, 28-day window, each with Meta's "vs. previous" %: Views; Viewers (unique); Content interactions; Link clicks; Page/Profile visits; Follows; Unfollows (if shown); Total followers as of window end (say if the UI only shows today's total); Posts published. Also Views from followers vs. non-followers, and Views by content format (Photo, Multi-photo, Reels, Video, Text, Others) if shown.
B. FACEBOOK DAILY for every day of the 28-day window: Views, Viewers, Content interactions, Page visits, Follows. Use the CSV export if available, otherwise chart tooltips; say which.
C. FACEBOOK POSTS published in the window (Content → Posts, same range): date + time, type, short title (first ~8 words), Views, Viewers, Interactions, Shares, Link clicks.
D. INSTAGRAM, same 28-day window with "vs. previous" %: Views; Reach; Content interactions; Profile visits; Follows; Total followers; native posts/reels/stories published (counted separately); and every IG post with date, type, short caption, Views, Reach, Likes, Comments, Saves, Shares. If nothing was posted natively, say so.
E. TWO-WEEK CUTS: set the picker to each 14-day range (don't derive from the 28-day numbers). Facebook: Views, Viewers, Content interactions, Link clicks, Page visits, Follows. Instagram: Views, Reach, Content interactions, Profile visits, Follows.
F. Messaging if shown: conversations started, response rate, response time.

FILE FORMAT:
# Sanctuary — Meta — Snapshot <YYYY-MM-DD>
- Pulled: <date/time> · Account confirmed: <Page name / IG handle>
- 28-day window: <start – end> · Meta's comparison window: <as shown>
## Facebook — KPIs
| Metric | Value | vs. previous | Window | Source |
## Facebook — Views by content format
## Facebook — Daily
| Date | Views | Viewers | Interactions | Visits | Follows |
## Facebook — Posts in window
| Date | Type | Post | Views | Viewers | Interactions | Shares | Link clicks |
## Instagram — KPIs
## Instagram — Posts in window
## Two-week cuts
| Channel | Metric | <last 14d> | vs. prev | <prior 14d> | vs. prev |
## Messaging
## Gaps and caveats
(NOT AVAILABLE items, estimates, any window that didn't match, spikes or missing days)

Save each file as a download if you can. Otherwise output each as its own fenced ```markdown block headed by its filename. End with a checklist of which sections are complete in each file.
```

---

## 2. Website (Duda)

```text
You are collecting verified analytics for an internal performance report. Every number must be read from the screen or an export. Never estimate, round, interpolate or fill a gap. If a number isn't available, write "NOT AVAILABLE" and why.

SITE: www.sanctuaryrecoverycenters.com ONLY (Duda site 53a051d0). In my.duda.co → Projects there are three Sanctuary sites. Do NOT use sanctuaryci.org or www.sanctuarysoberliving.com. Open the sanctuaryrecoverycenters.com project → Performance / Site stats and confirm the site name before recording anything.

DATES: use the CUSTOM date range for each window. If Duda only allows presets for a past period, say so, record the range Duda actually showed, and do not shift or estimate numbers.

Make TWO Markdown files:
- sanctuary-website-2026-11-26.md: 30-day Oct 27 – Nov 25, 2026 · 14-day Nov 12 – 25 · 7-day Nov 19 – 25 · prior 14-day Oct 29 – Nov 11.
- sanctuary-website-2026-12-10.md: 30-day Nov 10 – Dec 9, 2026 · 14-day Nov 26 – Dec 9 · 7-day Dec 3 – 9 · prior 14-day Nov 12 – 25.

For EACH file and EACH window (30d, 14d, 7d, prior 14d), with Duda's "vs. previous" %:
 - User visits; Unique users; Page views (and unique page views); Bounce rate; Avg. time on page/site.
 - Leads: Click to call; Form submissions; Click to email / Click to map if shown; Total leads; Conversion rate.
 - Traffic sources: Direct, Search, Referral, Social, Unknown, AI assistants, any others (% and visits if shown).
 - Devices: Mobile / Desktop / Tablet.
 - AI bot (LLM) visits with % change and top bots, kept SEPARATE from human visits.
30-day window only:
 - Top 10 pages: page, Views, Unique views, Avg. time (Bounce/Exit if shown).
 - Weekly visits from the chart (tooltip values; label "approximate" if eyeballed).
 - Form names with submission counts if listed. NEVER copy form contents, names, emails or phone numbers: counts only. This is a healthcare site.
Skip the AI visibility score and competitor panel (locked/sample data on this plan).

FILE FORMAT:
# Sanctuary — Website (Duda) — Snapshot <YYYY-MM-DD>
- Pulled: <date/time> · Site confirmed: www.sanctuaryrecoverycenters.com
- Windows actually shown: 30d <…> · 14d <…> · 7d <…> · prior 14d <…>
## KPIs
| Metric | 30d | vs. prev | 14d | vs. prev | 7d | vs. prev | Prior 14d |
## Lead actions
## Traffic sources
| Source | 30d | 14d | 7d |
## Devices
## Top pages (30d)
| Page | Views | Unique | Avg time | Bounce |
## Weekly visits
## AI bots (separate from visits)
## Gaps and caveats

Save each file as a download if you can. Otherwise output each as its own fenced ```markdown block headed by its filename. End with a checklist of which sections are complete in each file.
```

---

## 3. LinkedIn Page analytics

```text
You are collecting verified analytics for an internal performance report. Every number must be read from the screen or an export. Never estimate, round, interpolate or fill a gap. If a number isn't available, write "NOT AVAILABLE" and why.

PAGE: Sanctuary Recovery Centers LinkedIn Company Page, company ID 81690544. Open linkedin.com/company/81690544/admin/analytics/ and confirm the page name before recording anything.

WHERE: Analytics → Content, Followers, Visitors. Use the CUSTOM date range for each window. Use the Export (XLS) for daily rows where possible and say so.

Make TWO Markdown files:
- sanctuary-linkedin-2026-11-26.md: 30-day Oct 26 – Nov 24, 2026. Two-week cuts: Nov 11 – 24 and Oct 28 – Nov 10.
- sanctuary-linkedin-2026-12-10.md: 30-day Nov 9 – Dec 8, 2026. Two-week cuts: Nov 25 – Dec 8 and Nov 11 – 24.

For EACH file, with LinkedIn's "vs. prior period" %:
 - CONTENT (organic, 30d): Impressions; Members reached / unique impressions; Clicks; CTR; Reactions; Comments; Reposts; Engagement rate; Posts published.
 - DAILY Impressions, Clicks, Reactions and New followers for every day of the 30-day window.
 - Every post in the window: date, first ~8 words, Impressions, Clicks, CTR, Reactions, Comments, Reposts, Engagement rate. Note collaborative/partner posts whose numbers aren't in the page totals.
 - FOLLOWERS: new followers in the window; total followers (as of window end, or today's total and say so).
 - VISITORS (30d): Page views (desktop / mobile); Unique visitors; Custom button clicks; top 5 visitor job functions.
 - TWO-WEEK CUTS: set the picker to each 14-day range (don't derive): Impressions, Clicks, Reactions, Comments, Reposts, New followers, Page views, Unique visitors.

FILE FORMAT:
# Sanctuary — LinkedIn — Snapshot <YYYY-MM-DD>
- Pulled: <date/time> · Page confirmed: <name> · Company ID: 81690544
- 30-day window shown: <…> · Comparison window LinkedIn used: <…>
## KPIs
| Metric | Value | vs. prior | Window | Source |
## Content — daily
| Date | Impressions | Clicks | Reactions | New followers |
## Posts in window
## Followers
## Visitors
## Two-week cuts
| Metric | <last 14d> | vs. prior | <prior 14d> | vs. prior |
## Gaps and caveats

Save each file as a download if you can. Otherwise output each as its own fenced ```markdown block headed by its filename. End with a checklist of which sections are complete in each file.
```
