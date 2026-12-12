import { describe, it, expect } from 'vitest';
import {
  WORKOUT_PLAN, planExercisesForDay, warmupWeight, formatReps, formatRest,
  switchOptionsFor, slotFor, dropSetWeight, lastSetCue
} from './workoutPlan';
import { ExerciseDef, DayType } from './types';

const ex = (id: string, dayType: DayType, name = id): ExerciseDef => ({
  id, name, muscleGroup: 'x', defaultWeight: 50, increment: 5, targetReps: 10, dayType
});

// The real IDs, so a renamed or re-pointed slot fails here rather than in a gym.
const PUSH_ORDER = [
  'custom-1784831134576',  // Incline Chest Dumbbells (primary press)
  'custom-1784413338033',  // Overhead Press
  'custom-1774374972187',  // Chest Fly
  'custom-1769021252364',  // Lateral Raise
  'TRICEP_PUSHDOWN'        // Triceps Pulldown
];
const PULL_ORDER = [
  'custom-1774216069316',  // Lat Pulldown
  'custom-1774215986619',  // Seated Row
  'custom-1784413379604',  // Face Pull
  'CABLE_LATERAL_RAISE',   // Cable Lateral Raise
  'DUMBBELL_CURL',         // Bicep Curl
  'custom-1768136654079'   // Ab Crunch
];

describe('workout plan', () => {
  it('runs compounds first and isolation last on both days', () => {
    expect(WORKOUT_PLAN.PUSH!.map(s => s.exerciseId)).toEqual(PUSH_ORDER);
    expect(WORKOUT_PLAN.PULL!.map(s => s.exerciseId)).toEqual(PULL_ORDER);
  });

  it('prescribes three sets on the compounds and two hard sets plus a drop on isolation', () => {
    expect(WORKOUT_PLAN.PUSH).toHaveLength(5);
    expect(WORKOUT_PLAN.PULL).toHaveLength(6);
    for (const day of ['PUSH', 'PULL'] as const) {
      const slots = WORKOUT_PLAN[day]!;
      for (const s of slots) {
        expect(s.reps[0]).toBeLessThanOrEqual(s.reps[1]);
        expect([60, 90, 120]).toContain(s.restSeconds);
        if (s.dropSet) {
          // Isolation: two sets of 12-15, never under 90 s apart.
          expect(s.sets).toBe(2);
          expect(s.reps).toEqual([12, 15]);
          expect(s.restSeconds).toBeGreaterThanOrEqual(90);
        } else {
          expect(s.sets).toBe(3);
        }
      }
      // The heavy compounds at the top get the longest rest.
      expect(slots[0].restSeconds).toBe(120);
    }
  });

  it('trains side delts on both days', () => {
    expect(slotFor('PUSH', 'custom-1769021252364')).toBeDefined();
    expect(slotFor('PULL', 'CABLE_LATERAL_RAISE')).toBeDefined();
  });

  it('orders a shuffled day into the planned sequence', () => {
    const shuffled = [...PUSH_ORDER].reverse().map(id => ex(id, 'PUSH'));
    const planned = planExercisesForDay('PUSH', shuffled);
    expect(planned.map(p => p.exercise.id)).toEqual(PUSH_ORDER);
    expect(planned.map(p => p.position)).toEqual([1, 2, 3, 4, 5]);
  });

  it('fills slot 1 with the incline press and hides the bench behind it', () => {
    // Both presses are active, as they are today.
    const active = [...PUSH_ORDER, 'custom-1768314623500'].map(id => ex(id, 'PUSH'));
    const planned = planExercisesForDay('PUSH', active);
    expect(planned).toHaveLength(5);
    expect(planned[0].exercise.id).toBe('custom-1784831134576');
    expect(planned.map(p => p.exercise.id)).not.toContain('custom-1768314623500');
  });

  it('falls back to the alternative when the primary is archived away', () => {
    const active = PUSH_ORDER.slice(1).map(id => ex(id, 'PUSH'));
    active.unshift(ex('custom-1768314623500', 'PUSH'));
    const planned = planExercisesForDay('PUSH', active);
    expect(planned[0].exercise.id).toBe('custom-1768314623500');
    expect(planned).toHaveLength(5);
  });

  it('skips a slot whose exercises are all missing rather than breaking', () => {
    const active = PULL_ORDER.slice(0, 3).map(id => ex(id, 'PULL'));
    const planned = planExercisesForDay('PULL', active);
    expect(planned.map(p => p.exercise.id)).toEqual(PULL_ORDER.slice(0, 3));
    expect(planned.map(p => p.position)).toEqual([1, 2, 3]);
  });

  it('lists an exercise added later after the plan instead of dropping it', () => {
    const active = [...PULL_ORDER.map(id => ex(id, 'PULL')), ex('custom-new', 'PULL')];
    const planned = planExercisesForDay('PULL', active);
    expect(planned).toHaveLength(PULL_ORDER.length + 1);
    expect(planned.at(-1)!.exercise.id).toBe('custom-new');
    expect(planned.at(-1)!.slot).toBeUndefined();
  });

  it('fills a slot with the variant that was swapped in, not the primary', () => {
    // Swapping marks the choice instead of archiving the other lift, so the
    // plan has to honour that mark even though the primary is still active.
    const all = [
      { ...ex('custom-1784831134576', 'PUSH') },
      { ...ex('custom-1768314623500', 'PUSH'), isSlotChoice: true }
    ];
    const planned = planExercisesForDay('PUSH', all);
    expect(planned[0].exercise.id).toBe('custom-1768314623500');
    // And the lift it replaced is not listed twice further down.
    expect(planned.filter(p => p.exercise.id === 'custom-1784831134576')).toHaveLength(0);
  });

  it('falls back to the primary when nothing has been swapped', () => {
    const all = [ex('custom-1784831134576', 'PUSH'), ex('custom-1768314623500', 'PUSH')];
    expect(planExercisesForDay('PUSH', all)[0].exercise.id).toBe('custom-1784831134576');
  });

  it('leaves unplanned days in their existing order', () => {
    const legs = [ex('a', 'LEGS'), ex('b', 'LEGS')];
    const planned = planExercisesForDay(null, legs);
    expect(planned.map(p => p.exercise.id)).toEqual(['a', 'b']);
    expect(planned.every(p => p.slot === undefined)).toBe(true);
  });

  it('runs Legs in order too, compound first', () => {
    const legs = [
      ex('custom-1768959628802', 'LEGS'),   // calf raises
      ex('custom-1768959492175', 'LEGS'),   // hack squat
      ex('custom-1768959561580', 'LEGS'),   // leg extension
      ex('custom-1768959532736', 'LEGS')    // hamstring curl
    ];
    const planned = planExercisesForDay('LEGS', legs);
    expect(planned.map(p => p.exercise.id)).toEqual([
      'custom-1768959492175', 'custom-1768959532736', 'custom-1768959561580', 'custom-1768959628802'
    ]);
    expect(planned.every(p => p.slot)).toBe(true);
  });

  it('offers swaps only for lifts that have a similar one', () => {
    const all = [
      ex('custom-1784831134576', 'PUSH'),   // incline dumbbells, slot 1
      ex('custom-1768314623500', 'PUSH'),   // smith bench, same slot
      ex('CHEST_PRESS', 'PUSH'),            // chest press machine, same slot
      ex('custom-1774374972187', 'PUSH'),   // chest fly, no alternatives
      ex('custom-1768959492175', 'LEGS')    // hack squat: a slot with no alternatives
    ];
    const press = switchOptionsFor('PUSH', 'custom-1784831134576', all).map(e => e.id);
    expect(press).toEqual(['custom-1768314623500', 'CHEST_PRESS']);
    // A lift never offers itself as its own swap.
    expect(press).not.toContain('custom-1784831134576');
    // Lifts with nothing else in their slot get nothing, so no swap is offered.
    expect(switchOptionsFor('PUSH', 'custom-1774374972187', all)).toEqual([]);
    expect(switchOptionsFor('LEGS', 'custom-1768959492175', all)).toEqual([]);
    expect(switchOptionsFor(null, 'custom-1784831134576', all)).toEqual([]);
  });

  it('never offers an archived variant', () => {
    // Archiving takes a lift out of the app entirely; the archive list in the
    // main menu is the only place it is meant to appear.
    const parked = { ...ex('custom-1768314623500', 'PUSH'), isArchived: true };
    const all = [ex('custom-1784831134576', 'PUSH'), parked, ex('CHEST_PRESS', 'PUSH')];
    const options = switchOptionsFor('PUSH', 'custom-1784831134576', all);
    expect(options.map(e => e.id)).toEqual(['CHEST_PRESS']);
  });

  it('offers no swap at all once every variant is archived', () => {
    const parked = { ...ex('custom-1768314623500', 'PUSH'), isArchived: true };
    const all = [ex('custom-1784831134576', 'PUSH'), parked];
    // With nothing to offer, the switch control is left off the card entirely.
    expect(switchOptionsFor('PUSH', 'custom-1784831134576', all)).toEqual([]);
  });

  it('finds an exercise slot whether it is the primary or an alternative', () => {
    expect(slotFor('PUSH', 'custom-1784831134576')?.reps).toEqual([8, 12]);
    expect(slotFor('PUSH', 'CHEST_PRESS')?.reps).toEqual([8, 12]);
    expect(slotFor('PULL', 'SEATED_ROW')?.restSeconds).toBe(120);
    expect(slotFor('PUSH', 'nope')).toBeUndefined();
  });

  it('groups only genuinely interchangeable lifts', () => {
    const groups = [...WORKOUT_PLAN.PUSH!, ...WORKOUT_PLAN.PULL!]
      .filter(s => s.alternatives?.length);
    // Presses swap with presses, pulldowns with pulldowns; isolation work has
    // nothing to swap with, so it is absent here.
    expect(groups.map(g => g.exerciseId)).toEqual([
      'custom-1784831134576',  // press
      'custom-1784413338033',  // overhead press
      'custom-1774216069316',  // lat pulldown
      'custom-1774215986619'   // seated row
    ]);
    for (const g of groups) {
      expect(new Set([g.exerciseId, ...g.alternatives!]).size)
        .toBe(1 + g.alternatives!.length); // no duplicates within a slot
    }
  });

  it('rounds the warm-up to a loadable weight at about half', () => {
    expect(warmupWeight(100)).toBe(50);
    expect(warmupWeight(135)).toBe(70);   // 67.5 -> nearest 5
    expect(warmupWeight(0)).toBe(0);
  });

  it('reads a rep range as a range and a single target as one number', () => {
    expect(formatReps({ ...WORKOUT_PLAN.PUSH![0] })).toBe('8-12 reps');
    expect(formatReps({ ...WORKOUT_PLAN.PULL![5] })).toBe('15 reps');
    expect(formatRest({ ...WORKOUT_PLAN.PUSH![0] })).toBe('2 min rest');
    expect(formatRest({ ...WORKOUT_PLAN.PUSH![4] })).toBe('90 sec rest');
  });
});

describe('the last set', () => {
  const fly = WORKOUT_PLAN.PUSH!.find(s => s.label === 'Chest Fly')!;
  const press = WORKOUT_PLAN.PUSH![0];

  it('drops to about half, on a weight you can load', () => {
    expect(dropSetWeight(20, 5)).toBe(10);
    expect(dropSetWeight(25, 5)).toBe(15);
    expect(dropSetWeight(25, 2.5)).toBe(12.5);
    expect(dropSetWeight(5, 5)).toBe(5);
    expect(dropSetWeight(30, 0)).toBe(15);
  });

  it('asks for failure, with the drop weight on isolation lifts', () => {
    expect(lastSetCue(press, 140, 5)).toBe('To failure.');
    expect(lastSetCue(fly, 20, 5)).toContain('straight down to 10 lbs');
  });

  it('says nothing on a light day, which is meant to stop short', () => {
    expect(lastSetCue(fly, 20, 5, true)).toBeNull();
    expect(lastSetCue(press, 140, 5, true)).toBeNull();
  });
});
