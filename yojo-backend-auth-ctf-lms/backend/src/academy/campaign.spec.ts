import { CAMPAIGN_CITIES, clearanceOf, replayCampaign, type CampaignEvent } from './campaign';

const at = (n: number) => new Date(Date.UTC(2026, 10, 9, 0, n));
const ev = (kind: CampaignEvent['kind'], id: string, n: number): CampaignEvent => ({ kind, id, at: at(n) });

describe('city campaign replay', () => {
  it('starts with New Delhi open and every other city locked', () => {
    const r = replayCampaign([]);
    expect(r.cities[0]).toMatchObject({ key: 'delhi', pct: 0, open: true, current: true, saved: false });
    expect(r.cities[1]).toMatchObject({ key: 'mumbai', open: false });
    expect(r.cities.filter((c) => c.open)).toHaveLength(1);
    expect(r.current).toBe('delhi');
  });

  it('a lab adds 40%, a patch 10%, a challenge 25%, a lesson 2%; nothing carries to the next city', () => {
    const r = replayCampaign([
      ev('lab', 'INT-01', 1),
      ev('patch', 'd1', 2),
      ev('challenge', 'a1', 3),
      ev('lesson', 'l1', 4),
    ]);
    expect(r.cities[0].pct).toBe(77);
    const full = replayCampaign([
      ev('lab', 'INT-01', 1),
      ev('patch', 'd1', 2),
      ev('challenge', 'a1', 3),
      ev('lab', 'REC-01', 4),
    ]);
    expect(full.cities[0]).toMatchObject({ pct: 100, saved: true });
    expect(full.cities[1]).toMatchObject({ key: 'mumbai', pct: 0, open: true, current: true });
    expect(full.bonusBy).toEqual({ delhi: 15 }); // 75 + 40 = 115: the extra 15 is bonus XP, Mumbai starts at 0
  });

  it('replays in time order whatever order the events arrive in; a completed course adds 40%', () => {
    const a = replayCampaign([ev('course', 'c1', 3), ev('lab', 'INT-01', 1), ev('lab', 'REC-01', 2)]);
    const b = replayCampaign([ev('lab', 'REC-01', 2), ev('lab', 'INT-01', 1), ev('course', 'c1', 3)]);
    expect(a).toEqual(b);
    expect(a.cities[0].saved).toBe(true);
    expect(a.bonusBy).toEqual({ delhi: 20 });
  });

  it('six labs: New Delhi and Mumbai saved with 20 bonus each, Tokyo open at 0%', () => {
    const r = replayCampaign(
      ['INT-01', 'REC-01', 'WEB-01', 'INFO-01', 'DOM-01', 'SUB-01'].map((c, i) => ev('lab', c, i)),
    );
    expect(r.saved).toBe(2);
    expect(r.current).toBe('tokyo');
    expect(r.bonusBy).toEqual({ delhi: 20, mumbai: 20 });
  });

  it('caps each city bonus and stops after the last city', () => {
    const many = Array.from({ length: 60 }, (_, i) => ev('lab', `L${i}`, i));
    const r = replayCampaign(many);
    expect(r.saved).toBe(CAMPAIGN_CITIES.length);
    expect(Object.values(r.bonusBy).every((v) => (v ?? 0) <= 40)).toBe(true);
  });
});

describe('clearance', () => {
  it('fills toward the next clearance and resets at each promotion', () => {
    expect(clearanceOf(0)).toMatchObject({ index: 0, pct: 0 });
    expect(clearanceOf(125)).toMatchObject({ index: 0, pct: 50 });
    expect(clearanceOf(250)).toMatchObject({ index: 1, name: 'Level 1 · Restricted', pct: 0 });
    expect(clearanceOf(9000)).toMatchObject({ index: 5, pct: 100, top: true });
  });
});
