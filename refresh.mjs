/**
 * Live cards: the contribution heatmap and the headline metrics.
 *
 * Public repositories are fetched without credentials, even when gh is
 * authenticated locally. Private totals require an explicit METRICS_TOKEN PAT;
 * the workflow's GITHUB_TOKEN never enables them. Only aggregate counts are
 * published, never repository or organization names.
 *
 * Organization logins come from METRICS_ORGS (comma-separated, a repository
 * secret) so they never appear in the tree. Unset means organization data is
 * skipped.
 */
import { writeFileSync } from 'fs';
import { OUT, SURFACE, RAISED, LINE, TEXT, MUTE, FAINT, MONO, DISPLAY, gql, card } from './lib.mjs';

const USER = 'egoicfacades';
const ORGANIZATIONS = (process.env.METRICS_ORGS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const metricsToken = process.env.METRICS_TOKEN?.trim();
// With the PAT, the calendar counts private contributions as the owner sees them.
if (metricsToken) process.env.GH_TOKEN = metricsToken;

/* ------------------------------------------------------------------ fetch */

async function repositories(path, { token, allowDenied = false } = {}) {
  const repos = [];
  for (let page = 1; ; page++) {
    const response = await fetch(`https://api.github.com/${path}&per_page=100&page=${page}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(30_000),
    });
    if (allowDenied && [403, 404].includes(response.status)) {
      console.warn(`Private organization access unavailable (HTTP ${response.status}); excluded.`);
      return null;
    }
    if (!response.ok) throw new Error(`GitHub repository request failed (HTTP ${response.status}): ${path.split('?')[0]}`);
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error('GitHub repository response is not an array');
    repos.push(...batch);
    if (batch.length < 100) return repos;
  }
}

const publicAccount = (await repositories(`users/${USER}/repos?type=owner`))
  .filter((repo) => repo.private === false && !repo.fork);
const accountPrivate = metricsToken
  ? (await repositories('user/repos?affiliation=owner&visibility=private', { token: metricsToken, allowDenied: true }))
    ?.filter((repo) => repo.private === true && !repo.fork && repo.owner?.login?.toLowerCase() === USER) ?? null
  : null;
const organizations = await Promise.all(ORGANIZATIONS.map(async (name) => {
  const publicRepos = (await repositories(`orgs/${name}/repos?type=public`))
    .filter((repo) => repo.private === false && !repo.fork);
  const authenticated = metricsToken
    ? await repositories(`orgs/${name}/repos?type=all`, { token: metricsToken, allowDenied: true })
    : null;
  const privateRepos = authenticated?.filter((repo) => repo.private === true && !repo.fork) ?? [];
  const privateVerified = authenticated?.some((repo) => repo.private === true) ?? false;
  if (metricsToken && authenticated && !privateVerified) {
    console.warn('No private repository access verified for an organization; its private totals are excluded.');
  }
  return { name, publicRepos, privateRepos, privateVerified };
}));
const includedRepos = [...publicAccount, ...(accountPrivate ?? []), ...organizations.flatMap((org) => [...org.publicRepos, ...org.privateRepos])];
const includesPrivate = organizations.some((org) => org.privateVerified);

const years = gql(`query { user(login: "${USER}") { contributionsCollection { contributionYears } } }`)
  .user.contributionsCollection.contributionYears;

// One aliased block per year, so all-time contributions cost a single request.
const spans = years
  .map((y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") { contributionCalendar { totalContributions } }`)
  .join('\n      ');

const data = gql(`query {
  user(login: "${USER}") {
    ${spans}
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { firstDay contributionDays { date contributionCount weekday } }
      }
    }
  }
}`).user;

const allTime = years.reduce((sum, y) => sum + data[`y${y}`].contributionCalendar.totalContributions, 0);
const cal = data.contributionsCollection.contributionCalendar;
const weeks = cal.weeks;
const days = weeks.flatMap((w) => w.contributionDays);
const activeDays = days.filter((d) => d.contributionCount > 0).length;
const busiest = Math.max(...days.map((d) => d.contributionCount));
const repos = includedRepos.length;
const stars = includedRepos.reduce((sum, repo) => sum + repo.stargazers_count, 0);
const repoLabel = includesPrivate ? 'VISIBLE REPOS' : 'PUBLIC REPOS';
const since = Math.min(...years);

/* ---------------------------------------------------------------- heatmap */

const RAMP = ['#141414', '#3A3A3A', '#6B6B6B', '#A3A3A3', '#FFFFFF'];
const level = (n) => (n === 0 ? 0 : n <= 2 ? 1 : n <= 6 ? 2 : n <= 15 ? 3 : 4);

const CELL = 16, STEP = 20, LEFT = 88, TOP = 104;
const HH = TOP + 7 * STEP + 72;

let cells = '', months = '', lastMonth = -1, lastX = -999;

weeks.forEach((wk, wi) => {
  const x = LEFT + wi * STEP;
  for (const d of wk.contributionDays) {
    const l = level(d.contributionCount);
    cells += `    <rect x="${x}" y="${TOP + d.weekday * STEP}" width="${CELL}" height="${CELL}" rx="3" fill="${RAMP[l]}"><title>${d.date}: ${d.contributionCount}</title></rect>\n`;
  }
  const m = new Date(wk.firstDay + 'T00:00:00Z').getUTCMonth();
  // Two month starts inside a few pixels of each other overprint as one blob.
  if (m !== lastMonth && wi < weeks.length - 1 && x - lastX >= 40) {
    lastMonth = m; lastX = x;
    const name = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][m];
    months += `    <text x="${x}" y="${TOP - 14}" font-family="${MONO}" font-size="14" font-weight="700" letter-spacing="1.4" fill="${FAINT}">${name}</text>\n`;
  }
});

let labels = '';
for (const [lbl, i] of [['Mon', 1], ['Wed', 3], ['Fri', 5]]) {
  labels += `    <text x="${LEFT - 14}" y="${TOP + i * STEP + 13}" text-anchor="end" font-family="${MONO}" font-size="14" font-weight="700" fill="${FAINT}">${lbl}</text>\n`;
}

const lx = LEFT + weeks.length * STEP - 196;
let legend = `    <text x="${lx}" y="${HH - 34}" font-family="${MONO}" font-size="13" font-weight="700" letter-spacing="1" fill="${FAINT}">LESS</text>\n`;
RAMP.forEach((c, i) => {
  legend += `    <rect x="${lx + 44 + i * 21}" y="${HH - 45}" width="15" height="15" rx="3" fill="${c}"/>\n`;
});
legend += `    <text x="${lx + 158}" y="${HH - 34}" font-family="${MONO}" font-size="13" font-weight="700" letter-spacing="1" fill="${FAINT}">MORE</text>\n`;

// Minute-level, not just the date: a card that says when it was drawn can be
// checked. One that only says the day hides up to twenty-four hours of drift.
const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const head = `    <text x="42" y="54" font-family="${MONO}" font-size="18" font-weight="700" letter-spacing="2.4" fill="${TEXT}">LAST 12 MONTHS</text>
    <text x="1150" y="54" text-anchor="end" font-family="${MONO}" font-size="18" font-weight="700" letter-spacing="1.6" fill="${MUTE}">${cal.totalContributions} CONTRIBUTIONS &#183; ${activeDays} ACTIVE DAYS</text>
    <text x="42" y="${HH - 34}" font-family="${MONO}" font-size="13" letter-spacing="1" fill="${FAINT}">UPDATED ${stamp} UTC &#183; EVERY 4 HOURS</text>\n`;

writeFileSync(`${OUT}/heatmap.svg`, card(1200, HH, head + months + labels + cells + legend, {
  label: `${cal.totalContributions} contributions in the last 12 months across ${activeDays} active days`,
}));

/* ------------------------------------------------------------------ stats */

// Nearly all contributions are private, so commit, PR and repository breakdowns
// read as zero from the API. The calendar itself is the reliable source.
const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const last30 = days.slice(-30).reduce((sum, d) => sum + d.contributionCount, 0);
const monthTotals = new Map();
for (const d of days) monthTotals.set(d.date.slice(0, 7), (monthTotals.get(d.date.slice(0, 7)) ?? 0) + d.contributionCount);
const [peakKey] = [...monthTotals].reduce((a, b) => (b[1] > a[1] ? b : a));
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
const busiestDay = days.reduce((a, b) => (b.contributionCount > a.contributionCount ? b : a));
const dayLabel = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`;

// Today counts as part of the streak once it has activity, but an empty today
// does not break a streak that ran through yesterday.
let current = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].contributionCount > 0) current++;
  else if (i < days.length - 1) break;
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 'S'}`;

const tiles = [
  { n: allTime.toLocaleString(), label: 'CONTRIBUTIONS', sub: `ALL TIME · ${last30} IN THE LAST 30 DAYS` },
  { n: String(activeDays), label: 'ACTIVE DAYS', sub: `LAST 12 MONTHS · PEAK ${MONTHS[+peakKey.slice(5) - 1]} ${peakKey.slice(0, 4)}` },
  { n: plural(longest, 'DAY'), label: 'LONGEST STREAK', sub: `CURRENT STREAK ${plural(current, 'DAY')}` },
  { n: String(busiest), label: 'BUSIEST DAY', sub: `${dayLabel(busiestDay.date)} ${busiestDay.date.slice(0, 4)}` },
];

// Two by two at 800 wide: GitHub scales images to the column, and four tiles in
// one 1200-wide row shrink to unreadable type on a phone.
const TW = 800, GAP = 16, TH = 132;
const CWID = (TW - GAP) / 2;
const SH = TH * 2 + GAP;
let s = '';
tiles.forEach((t, i) => {
  const x = (i % 2) * (CWID + GAP);
  const y = Math.floor(i / 2) * (TH + GAP);
  s += `  <rect x="${x + 0.5}" y="${y + 0.5}" width="${CWID - 1}" height="${TH - 1}" rx="12" fill="${SURFACE}" stroke="${LINE}"/>
  <circle cx="${x + 30}" cy="${y + 33}" r="4" fill="${TEXT}"/>
  <text x="${x + 44}" y="${y + 38}" font-family="${MONO}" font-size="14" font-weight="600" letter-spacing="2.4" fill="${MUTE}">${t.label}</text>
  <text x="${x + 26}" y="${y + 90}" font-family="${DISPLAY}" font-size="48" font-weight="700" letter-spacing="-2" fill="${TEXT}">${t.n}</text>
  <text x="${x + 26}" y="${y + 114}" font-family="${MONO}" font-size="13" letter-spacing="1.4" fill="${FAINT}">${t.sub}</text>\n`;
});

writeFileSync(`${OUT}/stats.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${SH}" viewBox="0 0 ${TW} ${SH}" fill="none" role="img" aria-label="${allTime} contributions since ${since}, ${last30} in the last 30 days, ${activeDays} active days with a longest streak of ${longest}, busiest day ${busiest}">
${s}</svg>
`);

/* --------------------------------------------------------------- activity */

/**
 * The heatmap answers "how often"; this answers "how much, and when".
 * Same twelve months, aggregated into bars, so a reader gets the shape of the
 * year without counting squares.
 */
const byMonth = new Map();
for (const d of days) {
  const key = d.date.slice(0, 7);
  byMonth.set(key, (byMonth.get(key) ?? 0) + d.contributionCount);
}
// Drop the partial month at each end so no bar is unfairly short.
const monthKeys = [...byMonth.keys()].sort().slice(-12);
const peakMonth = Math.max(...monthKeys.map((k) => byMonth.get(k)));

const AW = 1200, AH = 290, AL = 60, AR = 60, ABASE = 220, ATOP = 100;
const slot = (AW - AL - AR) / monthKeys.length;
const barW = Math.min(64, slot - 14);

let bars = '';
monthKeys.forEach((k, i) => {
  const v = byMonth.get(k);
  const h = peakMonth ? Math.round(((ABASE - ATOP) * v) / peakMonth) : 0;
  const x = Math.round(AL + i * slot + (slot - barW) / 2);
  const y = ABASE - h;
  const [yy, mm] = k.split('-');
  const label = MONTHS[+mm - 1];
  const fill = v >= peakMonth * 0.75 ? TEXT : v >= peakMonth * 0.4 ? '#A3A3A3' : '#4A4A4A';
  if (h > 3) {
    bars += `    <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="${fill}"/>\n`;
    bars += `    <text x="${x + barW / 2}" y="${y - 12}" text-anchor="middle" font-family="${MONO}" font-size="16" font-weight="600" fill="${TEXT}">${v}</text>\n`;
  } else {
    bars += `    <rect x="${x}" y="${ABASE - 3}" width="${barW}" height="3" rx="1.5" fill="${RAISED}"/>\n`;
  }
  bars += `    <text x="${x + barW / 2}" y="${ABASE + 28}" text-anchor="middle" font-family="${MONO}" font-size="14" font-weight="600" letter-spacing="1" fill="${v ? MUTE : FAINT}">${label}</text>\n`;
  if (label === 'JAN' || i === 0) {
    bars += `    <text x="${x + barW / 2}" y="${ABASE + 48}" text-anchor="middle" font-family="${MONO}" font-size="12" font-weight="600" letter-spacing="1" fill="${FAINT}">${yy}</text>\n`;
  }
});

const busiestMonth = monthKeys.reduce((a, b) => (byMonth.get(b) > byMonth.get(a) ? b : a));
const ahead = `    <text x="42" y="54" font-family="${MONO}" font-size="18" font-weight="700" letter-spacing="2.4" fill="${TEXT}">MONTHLY CONTRIBUTIONS</text>
    <text x="1150" y="54" text-anchor="end" font-family="${MONO}" font-size="18" font-weight="700" letter-spacing="1.6" fill="${MUTE}">PEAK ${MONTHS[+busiestMonth.slice(5) - 1]} ${busiestMonth.slice(0, 4)} &#183; ${peakMonth}</text>
    <line x1="34" y1="${ABASE}" x2="1166" y2="${ABASE}" stroke="${LINE}" stroke-width="1"/>\n`;

writeFileSync(`${OUT}/activity.svg`, card(AW, AH, ahead + bars, {
  label: `Monthly contributions over the last 12 months; busiest month ${busiestMonth} with ${peakMonth}`,
}));

console.log(`activity: peak ${peakMonth} in ${busiestMonth}`);
console.log(`heatmap: ${cal.totalContributions} in last year, ${activeDays} active, peak ${busiest}`);
console.log(`stats:   ${allTime} all-time since ${since}, ${last30} in 30 days, longest streak ${longest}`);

console.log(`account: public ${publicAccount.length}; private ${accountPrivate ? accountPrivate.length : metricsToken ? 'not verified' : 'not requested (no PAT)'}`);
if (!organizations.length) console.log('organizations: METRICS_ORGS not set; skipped');
organizations.forEach((org, i) => console.log(`organization ${i + 1}: public ${org.publicRepos.length}; private access ${org.privateVerified ? 'verified with explicit PAT' : metricsToken ? 'not verified' : 'not requested (no PAT)'}`));
