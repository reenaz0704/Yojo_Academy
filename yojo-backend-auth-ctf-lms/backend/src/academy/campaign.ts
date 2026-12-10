/**
 * City campaign rules (owner, 9 Nov). The student saves cities one at a time, starting with New Delhi. Each verified
 * activity adds points to the city under attack; a city is saved at CITY_POINTS. Points never carry over to the next
 * city: whatever goes past a full bar is paid as bonus XP (once per city, capped). The client never sends points; the
 * server replays the student's verified events in the order they happened.
 *
 * The same values are shown by the Academy page (academy-cities.js POINTS); change both together.
 */
export const CAMPAIGN_CITIES = [
  'delhi',
  'mumbai',
  'tokyo',
  'paris',
  'newyork',
  'london',
  'dubai',
  'singapore',
  'sydney',
  'rio',
  'cairo',
  'berlin',
  'toronto',
  'seoul',
  'capetown',
] as const;
export type CampaignCity = (typeof CAMPAIGN_CITIES)[number];

export const CITY_POINTS = 100;
/** Points per verified event. A course counts when it is completed; each completed lesson adds a little. */
export const CAMPAIGN_POINTS = { lab: 40, challenge: 25, patch: 10, lesson: 2, course: 40 } as const;
export type CampaignKind = keyof typeof CAMPAIGN_POINTS;
/** Highest bonus one city can pay: the largest single event (40). */
export const CITY_BONUS_MAX = 40;

/** XP for learning in Cyber Arsenal, so courses count on the leaderboard like labs and challenges. */
export const LESSON_XP = 5;
export const COURSE_XP = 50;

/** The practical labs served by mission-api (route prefix → lab code), as in academy-mission1.js. */
export const MISSION_API_LABS: readonly [string, string][] = [
  ['m1', 'INT-01'],
  ['m2', 'REC-01'],
  ['m3', 'WEB-01'],
  ['m4', 'INFO-01'],
  ['m5', 'DOM-01'],
  ['m6', 'SUB-01'],
  ['m7', 'END-01'],
  ['m8', 'DIR-01'],
  ['m9', 'IMG-01'],
  ['m10', 'XSS-01'],
  ['m11', 'DXSS-01'],
  ['m12', 'SXSS-01'],
  ['m13', 'PATH-01'],
  ['m14', 'PATH-02'],
  ['m15', 'PATH-03'],
  ['m16', 'PATH-04'],
  ['m17', 'PATH-05'],
  ['m18', 'AC-01'],
  ['m19', 'AC-02'],
  ['m20', 'AC-03'],
  ['m21', 'AC-04'],
  ['m22', 'AC-05'],
  ['m23', 'BIZ-01'],
  ['m24', 'BIZ-02'],
  ['m25', 'BIZ-03'],
  ['m27', 'BIZ-05'],
  ['m34', 'AUTH-02'],
  ['m35', 'AUTH-03'],
  ['m36', 'AUTH-04'],
  ['m37', 'AUTH-05'],
  ['m38', 'BIZ-06'],
  ['m39', 'SQLI-01'],
  ['m40', 'SQLI-02'],
  ['m41', 'SQLI-03'],
  ['m42', 'SQLI-04'],
  ['m43', 'SQLI-05'],
  ['m44', 'SOC-01'],
];
/** The most XP one mission-api lab can pay (its max_xp is 50 or 100). */
export const LAB_XP_MAX = 100;

export interface CampaignEvent {
  kind: CampaignKind;
  id: string;
  at: Date;
}

export interface CityState {
  key: CampaignCity;
  points: number;
  pct: number;
  saved: boolean;
  open: boolean;
  current: boolean;
}

const KIND_ORDER: CampaignKind[] = ['lab', 'course', 'challenge', 'patch', 'lesson'];

/** Replays events (oldest first; ties in a fixed kind order) into city bars and per-city bonus points. */
export function replayCampaign(events: CampaignEvent[]) {
  const sorted = [...events].sort(
    (a, b) => a.at.getTime() - b.at.getTime() || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.id.localeCompare(b.id),
  );
  const pts = CAMPAIGN_CITIES.map(() => 0);
  const bonusBy: Partial<Record<CampaignCity, number>> = {};
  let at = 0;
  let total = 0;
  for (const e of sorted) {
    const v = CAMPAIGN_POINTS[e.kind];
    total += v;
    if (at >= CAMPAIGN_CITIES.length) continue; // every city saved: nothing more to fill or pay
    const room = CITY_POINTS - pts[at];
    if (v >= room) {
      pts[at] = CITY_POINTS;
      if (v > room) bonusBy[CAMPAIGN_CITIES[at]] = Math.min(CITY_BONUS_MAX, v - room);
      at++;
    } else pts[at] += v;
  }
  const cities: CityState[] = CAMPAIGN_CITIES.map((key, i) => ({
    key,
    points: pts[i],
    pct: Math.round((100 * pts[i]) / CITY_POINTS),
    saved: pts[i] >= CITY_POINTS,
    open: false,
    current: false,
  }));
  cities.forEach((c, i) => {
    c.open = i === 0 || cities[i - 1].saved;
    c.current = c.open && !c.saved;
  });
  const saved = cities.filter((c) => c.saved).length;
  return { cities, saved, current: cities[Math.min(saved, cities.length - 1)].key, bonusBy, points: total };
}

/** Clearance from total XP (the dashboard power level): the bar fills toward the next clearance, then starts again. */
export const CLEARANCES: readonly [string, number][] = [
  ['Sub-Level Clearance', 0],
  ['Level 1 · Restricted', 250],
  ['Level 2 · Confidential', 750],
  ['Level 3 · Secret', 1750],
  ['Level 4 · Top Secret', 3500],
  ['Level 5 · Black Ops', 7000],
];
export function clearanceOf(xp: number) {
  let i = 0;
  CLEARANCES.forEach((c, k) => {
    if (xp >= c[1]) i = k;
  });
  const next = CLEARANCES[i + 1];
  const pct = next ? Math.floor((100 * (xp - CLEARANCES[i][1])) / (next[1] - CLEARANCES[i][1])) : 100;
  return { index: i, name: CLEARANCES[i][0], pct, top: !next };
}
