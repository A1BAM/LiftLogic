import { describe, it, expect } from 'vitest';
import { WorkoutLog } from './types';
import { epley, groupSessions, recommendFor, recommendNext, repsAt, retention, summarise } from './progression';

const ID = 'lift';
const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();

/** "2026-10-31: 115x11 115x10 115x7" per session, as it reads in the journal. */
function history(...lines: string[]): WorkoutLog[] {
  return lines.flatMap(line => {
    const [date, sets] = line.split(': ');
    const noon = new Date(`${date}T12:00:00`).getTime();
    return sets.split(' ').map((set, i) => {
      const [weight, reps] = set.split('x').map(Number);
      return { id: `${date}-${i}`, exerciseId: ID, timestamp: noon + i * 60000, weight, reps, sets: 1 };
    });
  });
}

function next(
  today: string,
  repRange: [number, number],
  lines: string[],
  increment = 5
) {
  return recommendNext({
    sessions: groupSessions(history(...lines), ID),
    targetSets: 3,
    repRange,
    increment,
    defaultWeight: 20,
    todayStart: day(today)
  });
}

describe('the arithmetic', () => {
  it('Epley and its inverse agree', () => {
    expect(epley(100, 10)).toBeCloseTo(133.33, 2);
    expect(repsAt(epley(100, 10), 100)).toBeCloseTo(10);
  });

  it('holds strength for two weeks, then drifts 0.1% a day to a 15% floor', () => {
    expect(retention(0)).toBe(1);
    expect(retention(14)).toBe(1);
    expect(retention(44)).toBeCloseTo(0.97);
    expect(retention(1000)).toBeCloseTo(0.85);
  });
});

describe('recommendNext', () => {
  it('starts a never-logged lift at its default weight', () => {
    expect(next('2026-11-10', [8, 10], [])).toMatchObject({ weight: 20, reps: 8 });
  });

  it('moves up when the next weight is still worth the bottom of the range', () => {
    // 12 reps at 60 is an e1RM of 84, worth 8.8 reps at 65.
    const r = next('2026-11-03', [8, 10], ['2026-10-31: 60x12 60x12 60x12']);
    expect(r).toMatchObject({ weight: 65, reps: 9 });
    expect(r.reason).toMatch(/move up/);
  });

  it('does not move up when the step is too big for the reps, and says what would earn it', () => {
    // The real case: 30 lb curls for 12 are worth about 6 at 35, and the log
    // shows 8, 4, 1 the day that jump was tried.
    const r = next('2026-03-28', [10, 12], ['2026-03-25: 30x12 30x12 30x12']);
    expect(r.weight).toBe(30);
    expect(r.reps).toBe(13);
    expect(r.reason).toMatch(/17 at 30 earns the move to 35/);
  });

  it('prefers a weight you have actually loaded over the nominal increment', () => {
    // 32.5 appears in the history, so it is the next step after 30, not 35.
    const r = next('2026-09-15', [10, 12], [
      '2026-09-01: 32.5x10 32.5x8 32.5x7',
      '2026-09-08: 30x13 30x13 30x13',
      '2026-09-12: 30x13 30x13 30x13'
    ]);
    expect(r.weight).toBe(32.5);
  });

  it('moves up on total reps even when the last set fades', () => {
    // 28 reps across three sets of 8-10 clears the 24 the range asks for; the
    // 7 on the last set is a two-minute rest showing, not a weight too heavy.
    const r = next('2026-11-03', [8, 10], ['2026-10-31: 115x11 115x10 115x7']);
    expect(r.weight).toBe(120);
    expect(r.reason).toMatch(/28 reps over 3 sets at 115/);
  });

  it('holds while the total is short, and says what total earns the move', () => {
    // The real tricep pattern: 15, 12, 7 is 34, two short of 36.
    const r = next('2026-12-12', [12, 15], ['2026-12-09: 55x15 55x12 55x7']);
    expect(r.weight).toBe(55);
    expect(r.reason).toMatch(/34 reps over 3 sets last time — 36 earns 60 lbs/);
  });

  it('does not deload for fatigue: a strong first set means the weight is fine', () => {
    const r = next('2026-11-03', [10, 12], [
      '2026-10-28: 30x12 30x7 30x7',
      '2026-10-31: 30x12 30x7 30x7'
    ]);
    expect(r).toMatchObject({ weight: 30, reps: 10 });
  });

  it('backs off after two sessions where even the best set misses the range', () => {
    const r = next('2026-07-18', [6, 8], [
      '2026-07-10: 165x5 165x4 165x3',
      '2026-07-15: 165x3 165x3 165x3'
    ]);
    // To what 3 reps at 165 is worth at the bottom of the range: 150, not the
    // old drop to mid-range.
    expect(r.weight).toBe(150);
    expect(r.reason).toMatch(/drop to 150 lbs/);
  });

  it('holds rather than drops a quarter of the weight for a one-rep miss', () => {
    // Chest fly after the range moved to 12-20: 11s at 20, and the only
    // dumbbell below is 15.
    const r = next('2026-12-12', [12, 20], [
      '2026-11-30: 20x11 20x11 20x11',
      '2026-12-10: 20x11 20x11 20x11'
    ]);
    expect(r.weight).toBe(20);
  });

  it('resets in one go when the rep range moves up', () => {
    // Smith bench, 6-8 becoming 8-12: two sessions of 5-7 at 155.
    const r = next('2026-12-12', [8, 12], [
      '2026-11-30: 155x6 155x6 155x6',
      '2026-12-10: 155x7 155x5 155x5'
    ]);
    // 5s at 155 are worth about 9 at 140, inside the new range.
    expect(r).toMatchObject({ weight: 140, reps: 9 });
  });

  it('asks for the middle of the range before going back to a weight that beat you', () => {
    // Smith bench: 165 beat it twice. 20 reps at 160 would earn an ordinary
    // step (18), but going back to 165 takes 21.
    const lines = [
      '2026-07-10: 165x5 165x4 165x3',
      '2026-07-15: 165x3 165x3 165x3',
      '2026-07-18: 160x7 160x7 160x6'
    ];
    const r = next('2026-07-21', [6, 8], lines);
    expect(r.weight).toBe(160);
    expect(r.reason).toMatch(/20 reps over 3 sets last time — 21 earns another go at 165 lbs/);
    expect(next('2026-07-24', [6, 8], [...lines, '2026-07-21: 160x8 160x8 160x8']).weight).toBe(165);
  });

  it('forgets a failed weight once it has been completed', () => {
    const r = next('2026-07-27', [6, 8], [
      '2026-07-10: 165x5 165x4 165x3',
      '2026-07-15: 165x3 165x3 165x3',
      '2026-07-21: 165x6 165x6 165x6',
      '2026-07-24: 160x8 160x7 160x7'
    ]);
    expect(r.weight).toBe(165);
  });

  it('calls a deload after three sessions at one weight without a better total', () => {
    // 18, then 17, then 16 reps at 155: the last two never beat the first.
    const r = next('2026-12-12', [6, 8], [
      '2026-11-26: 155x6 155x6 155x6',
      '2026-11-30: 155x7 155x5 155x5',
      '2026-12-10: 155x6 155x5 155x5'
    ]);
    // 5s at 155 are worth about 9 at 140; easy is three short of that.
    expect(r).toMatchObject({ weight: 140, reps: 6, deload: true });
    expect(r.reason).toMatch(/Deload: 3 sessions stuck at 155/);
  });

  it('does not call a stall while the total is still climbing', () => {
    // The real November run: 12, then 18, then 17. Still up on where it began.
    const r = next('2026-12-12', [6, 8], [
      '2026-11-26: 155x4 155x4 155x4',
      '2026-11-30: 155x6 155x6 155x6',
      '2026-12-10: 155x7 155x5 155x5'
    ]);
    expect(r.deload).toBeUndefined();
    expect(r.weight).toBe(155);
  });

  it('goes straight back to the stalled weight after the deload', () => {
    const r = next('2026-12-16', [6, 8], [
      '2026-11-26: 155x6 155x6 155x6',
      '2026-11-30: 155x7 155x5 155x5',
      '2026-12-10: 155x6 155x5 155x5',
      '2026-12-13: 140x8 140x8 140x8'
    ]);
    expect(r).toMatchObject({ weight: 155, reps: 6 });
    expect(r.reason).toMatch(/Deload done/);
  });

  it('never deloads a lift that is reaching the total', () => {
    // Tricep, August: well past 36 reps at 50, just not moved up yet.
    const r = next('2026-08-20', [12, 15], [
      '2026-07-28: 50x17 50x17 50x14',
      '2026-07-31: 50x20 50x17 50x10',
      '2026-08-06: 50x17 50x14 50x11'
    ]);
    expect(r.deload).toBeUndefined();
  });

  it('asks once: a deload passed over is not offered again for the same stall', () => {
    const r = next('2026-12-16', [6, 8], [
      '2026-11-26: 155x6 155x6 155x6',
      '2026-11-30: 155x7 155x5 155x5',
      '2026-12-10: 155x6 155x5 155x5',
      '2026-12-13: 155x6 155x5 155x5'
    ]);
    expect(r.deload).toBeUndefined();
    expect(r.weight).toBe(155);
    // Nor the session after that: once per stall, not every other day.
    const later = next('2026-12-19', [6, 8], [
      '2026-11-26: 155x6 155x6 155x6',
      '2026-11-30: 155x7 155x5 155x5',
      '2026-12-10: 155x6 155x5 155x5',
      '2026-12-13: 155x6 155x5 155x5',
      '2026-12-16: 155x6 155x5 155x5'
    ]);
    expect(later.deload).toBeUndefined();
  });

  it('does not count sessions from before a long break toward a stall', () => {
    const r = next('2026-11-20', [6, 8], [
      '2026-09-07: 160x7 160x5 160x5',
      '2026-09-11: 160x6 160x5 160x5',
      '2026-11-17: 160x6 160x5 160x5'
    ]);
    expect(r.deload).toBeUndefined();
  });

  it('keeps a deload easy on a wide rep range', () => {
    // Curls at 12-20: 12s at 27.5 are worth about 16 at 25. The old rule asked
    // for the top of the range, 20, which is past what the weight allows.
    const r = next('2026-12-12', [12, 20], [
      '2026-11-25: 27.5x12 27.5x12 27.5x12',
      '2026-11-29: 27.5x12 27.5x11 27.5x11',
      '2026-12-09: 27.5x12 27.5x11 27.5x10'
    ], 2.5);
    expect(r.deload).toBe(true);
    expect(r.reps).toBeLessThanOrEqual(14);
  });

  it('deloads to a weight you can load', () => {
    // 90% of 30 is 27; the rack has 27.5.
    const r = next('2026-12-12', [10, 12], [
      '2026-11-01: 27.5x12 27.5x12 27.5x12',
      '2026-11-26: 30x10 30x8 30x7',
      '2026-11-30: 30x9 30x8 30x7',
      '2026-12-10: 30x10 30x8 30x7'
    ]);
    expect(r).toMatchObject({ weight: 27.5, deload: true });
  });

  it('asks for the missing sets before anything else', () => {
    const r = next('2026-11-03', [8, 10], ['2026-10-31: 60x12 60x12']);
    expect(r.weight).toBe(60);
    expect(r.reason).toMatch(/stopped at 2 sets/);
  });

  it('keeps the weight after a few weeks off but expects a rep fewer', () => {
    // 41 days away keeps 97.3%: 8 reps at 160 becomes about 7.
    const r = next('2026-10-29', [6, 8], ['2026-09-18: 160x8 160x8 160x8']);
    expect(r).toMatchObject({ weight: 160, reps: 7 });
    expect(r.reason).toMatch(/6 weeks/);
  });

  it('eases the weight back after a long layoff, by no more than a fifth', () => {
    const r = next('2026-11-10', [8, 10], ['2026-03-11: 60x8 60x8 60x8']);
    expect(r.weight).toBeLessThan(60);
    expect(r.weight).toBeGreaterThanOrEqual(48);
    expect(r.reason).toMatch(/ease back in/);
  });

  it('reads the working weight past a ramp-up set', () => {
    // One lighter opener does not make 155 the weight of the day.
    const r = next('2026-09-02', [6, 8], ['2026-08-31: 155x7 160x7 160x6']);
    expect(r.weight).toBe(160);
  });

  it('does not let today\'s sets move today\'s target', () => {
    const exercise = {
      id: ID, name: 'Row', muscleGroup: 'Back', defaultWeight: 20, increment: 5,
      targetReps: 10, dayType: 'PULL' as const
    };
    const sessions = groupSessions(
      history('2026-10-28: 60x12 60x12 60x12', '2026-10-31: 100x1 100x1 100x1'),
      ID
    );
    const r = recommendFor(exercise, sessions, { sets: 3, reps: [8, 10] }, day('2026-10-31'));
    expect(r.weight).toBe(65);
  });

  it('progresses a bodyweight movement on reps alone', () => {
    const r = next('2026-11-03', [8, 10], ['2026-10-31: 0x9 0x9 0x9']);
    expect(r).toMatchObject({ weight: 0, reps: 10 });
  });

  it('never suggests a weight at or below zero', () => {
    const r = next('2026-11-10', [15, 15], ['2026-03-01: 5x3 5x3 5x3', '2026-03-03: 5x3 5x3 5x3']);
    expect(r.weight).toBeGreaterThan(0);
  });
});

describe('drop sets', () => {
  const session = (line: string) => groupSessions(history(line), ID)[0];

  it('are left out of the strength estimate and the set count', () => {
    // Without the drop: median of 84 and 80. With it, 45 would pull it to 80.
    const s = summarise(session('2026-12-01: 60x12 60x10 30x15'))!;
    expect(s.weight).toBe(60);
    expect(s.setCount).toBe(2);
    expect(s.e1rm).toBe(82);
  });

  it('do not pass for the missing working set', () => {
    const r = recommendNext({
      sessions: groupSessions(history('2026-12-01: 20x14 10x12'), ID),
      targetSets: 2,
      repRange: [12, 15],
      increment: 5,
      defaultWeight: 20,
      todayStart: day('2026-12-04')
    });
    expect(r.weight).toBe(20);
    expect(r.reason).toMatch(/stopped at 1 set — get all 2 in/);
  });

  it('keep a near-weight back-off set as a real set', () => {
    // 50 is 83% of 60: a lighter working set, not a drop.
    expect(summarise(session('2026-12-01: 60x10 60x9 50x12'))!.setCount).toBe(3);
  });
});
