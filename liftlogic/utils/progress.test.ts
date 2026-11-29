import { describe, it, expect } from 'vitest';
import { analyseExercise, buildProgressCsv, buildReport, summaryLine } from './progress';
import { ExerciseDef, WorkoutLog } from '../types';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 10, 29, 18, 0).getTime();
const curl: ExerciseDef = {
  id: 'curl', name: 'Dumbbell Bicep Curls', muscleGroup: 'Biceps',
  defaultWeight: 25, increment: 5, targetReps: 12, dayType: 'PULL'
};

/** Sessions as [daysAgo, weight, reps...] — one set per rep count. */
function log(...sessions: Array<[number, number, ...number[]]>): WorkoutLog[] {
  return sessions.flatMap(([daysAgo, weight, ...reps]) =>
    reps.map((r, i) => ({
      id: `${daysAgo}-${i}`, exerciseId: 'curl', timestamp: NOW - daysAgo * DAY + i * 60_000, weight, reps: r, sets: 1
    }))
  );
}

describe('analyseExercise', () => {
  it('calls a lift that keeps getting heavier improving', () => {
    const p = analyseExercise(curl, log([42, 25, 10, 10, 10], [35, 25, 12, 12, 11], [28, 27.5, 10, 10, 9], [21, 27.5, 12, 11, 11], [14, 30, 10, 9, 9], [7, 30, 12, 11, 10]), NOW);
    expect(p.status).toBe('improving');
    expect(p.changePct!).toBeGreaterThan(5);
    expect(p.points).toHaveLength(6);
  });

  it('calls weeks at the same weight and reps stalled, and says how many sessions', () => {
    const p = analyseExercise(curl, log([35, 30, 12, 7, 7], [28, 30, 12, 8, 7], [21, 30, 12, 7, 7], [14, 30, 12, 8, 7], [7, 30, 12, 7, 7]), NOW);
    expect(p.status).toBe('stalled');
    expect(p.sessionsAtWeight).toBe(5);
    expect(p.tip).toMatch(/5 sessions in a row at 30 lbs/);
    // The way out is a weight that can be loaded: 10% off, on the lift's step.
    expect(p.tip).toMatch(/drop to 25 lbs/);
  });

  it('calls a falling trend slipping', () => {
    const p = analyseExercise(curl, log([35, 35, 10, 10, 10], [28, 32.5, 10, 9, 9], [21, 32.5, 8, 8, 7], [14, 30, 9, 8, 7], [7, 30, 7, 7, 6]), NOW);
    expect(p.status).toBe('slipping');
    expect(p.changePct!).toBeLessThan(0);
  });

  it('calls the same weight with reps drifting down a stall, not a slide', () => {
    // Lat-pulldown shape: six sessions at one weight, a rep or so lost.
    const p = analyseExercise(curl, log([35, 30, 10, 10, 10], [28, 30, 11, 10, 7], [21, 30, 10, 10, 7], [14, 30, 8, 8, 8], [7, 30, 9, 9, 7], [2, 30, 9, 9, 9]), NOW);
    expect(p.status).toBe('stalled');
    expect(p.tip).toMatch(/6 sessions in a row at 30 lbs/);
  });

  it('does not tell you to drop a weight you have already dropped', () => {
    // Lowered from 35 to 25 on purpose; the estimate falls with it.
    const p = analyseExercise(curl, log([35, 35, 11, 11, 11], [28, 35, 11, 11, 11], [21, 30, 12, 12, 12], [14, 25, 14, 14, 13], [7, 25, 15, 15, 12]), NOW);
    expect(p.status).toBe('slipping');
    expect(p.tip).toMatch(/already down from 35 to 25 lbs/);
    expect(p.tip).not.toMatch(/drop to/);
  });

  it('offers no lighter weight when 10% off rounds back to the same one', () => {
    const fly: ExerciseDef = { ...curl, id: 'curl', name: 'Chest Fly' };
    const p = analyseExercise(fly, log([35, 20, 10, 10, 10], [28, 20, 10, 10, 10], [21, 20, 10, 10, 10], [14, 20, 10, 10, 10], [7, 20, 10, 10, 10]), NOW);
    expect(p.status).toBe('stalled');
    expect(p.tip).not.toMatch(/drop to/);
  });

  it('will not call a stall on two weeks of data', () => {
    const p = analyseExercise(curl, log([12, 30, 10, 10, 10], [7, 30, 10, 10, 10], [2, 30, 10, 10, 10]), NOW);
    expect(p.status).toBe('steady');
  });

  it('is not fooled by one great day', () => {
    // Flat, with a single outlier in the middle.
    const p = analyseExercise(curl, log([35, 30, 10, 10, 10], [28, 30, 10, 10, 10], [21, 35, 12, 12, 12], [14, 30, 10, 10, 10], [7, 30, 10, 10, 10]), NOW);
    expect(p.status).toBe('stalled');
  });

  it('says so when there is too little to go on', () => {
    expect(analyseExercise(curl, [], NOW).status).toBe('new');
    expect(analyseExercise(curl, log([3, 30, 10]), NOW).status).toBe('new');
  });

  it('recognises a break rather than calling it a slide', () => {
    const p = analyseExercise(curl, log([80, 30, 10, 10, 10], [70, 30, 10, 10, 10], [60, 30, 10, 10, 10]), NOW);
    expect(p.status).toBe('break');
    expect(p.tip).toMatch(/weeks ago/);
  });

  it('reports the best set of the last session', () => {
    const p = analyseExercise(curl, log([2, 30, 12, 8, 7]), NOW);
    expect(p.topSet).toMatchObject({ weight: 30, reps: 12 });
  });
});

describe('the shareable report', () => {
  const items = [analyseExercise(curl, log([35, 30, 12, 7, 7], [28, 30, 12, 8, 7], [21, 30, 12, 7, 7], [14, 30, 12, 8, 7], [7, 30, 12, 7, 7]), NOW)];

  it('reads as plain text with units and the method stated', () => {
    const text = buildReport(items, 'Pull day', NOW);
    expect(text).toMatch(/^LiftLogic progress — Pull day, Nov 29, 2026/);
    expect(text).toContain('Last 8 weeks: 1 stalled.');
    expect(text).toMatch(/Dumbbell Bicep Curls \(Pull\) — Stalled: estimated 1-rep max \d+ → \d+ lbs/);
    expect(text).toContain('best set last time 30 lbs × 12');
    expect(text).toMatch(/Method: .*Epley/);
  });

  it('exports one row per session, oldest first', () => {
    const csv = buildProgressCsv(items, () => log([14, 30, 12, 8, 7], [7, 30, 12, 7, 7]));
    const rows = csv.trim().split('\r\n');
    expect(rows[0]).toBe('Date,Day,Exercise,Sets,Top set weight (lbs),Top set reps,Volume (lbs),Estimated 1-rep max (lbs)');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatch(/^2026-11-15,Pull,Dumbbell Bicep Curls,3,30,12,810,\d+(\.5)?$/);
  });

  it('summarises a mix of verdicts in a fixed order', () => {
    const improving = { ...items[0], status: 'improving' as const };
    expect(summaryLine([items[0], improving, items[0]])).toBe('1 improving · 2 stalled');
  });
});
