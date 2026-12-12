import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ExerciseCard } from './ExerciseCard';
import { ExerciseRow } from './ExerciseRow';
import { WORKOUT_PLAN, isSlotComplete, countLoggedSets } from '../workoutPlan';
import { ExerciseDef, WorkoutLog } from '../types';

const NOW = new Date(2026, 7, 24, 12, 0, 0).getTime();
const at = (daysAgo: number, hour: number) =>
  new Date(2026, 7, 24 - daysAgo, hour, 0, 0).getTime();

const press: ExerciseDef = {
  id: 'custom-1784831134576', name: 'Incline Chest Dumbbells', muscleGroup: 'Chest',
  defaultWeight: 55, increment: 5, targetReps: 10, dayType: 'PUSH'
};
const pressSlot = WORKOUT_PLAN.PUSH![0];

const log = (ts: number, weight: number, reps: number, sets = 1): WorkoutLog =>
  ({ id: `l-${ts}-${weight}-${reps}`, exerciseId: press.id, timestamp: ts, weight, reps, sets });

// A previous session, so the card has a reference to progress from.
const history = [
  log(at(3, 12), 135, 10), log(at(3, 11), 135, 10), log(at(3, 10), 135, 10)
];

describe('the current lift is unmistakable', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => { vi.useRealTimers(); cleanup(); });

  it('shows its position in the day and the prescription', () => {
    render(
      <ExerciseCard
        exercise={press} exerciseLogs={history}
        onLogClick={() => {}} onMoreClick={() => {}}
        slot={pressSlot} position={1} showWarmup
      />
    );
    // The number ties the card to the same lift in the list below it.
    expect(screen.getByText('01')).toBeInTheDocument();
    // 3 sets, 8-12 reps, 2 minutes rest, straight off the plan.
    expect(screen.getByText(/3 × 8-12 reps · 2 min rest/)).toBeInTheDocument();
  });

  it('leads with what to put on the bar', () => {
    render(
      <ExerciseCard
        exercise={press} exerciseLogs={history}
        onLogClick={() => {}} onMoreClick={() => {}}
        slot={pressSlot} position={1}
      />
    );
    // Last session was 3 x 135 at 10 reps, so the plan says move up.
    expect(screen.getByText(/move up to/i)).toBeInTheDocument();
    expect(screen.getByText('140')).toBeInTheDocument();
  });

  it('offers the warm-up at roughly half the working weight, and does not log it', () => {
    render(
      <ExerciseCard
        exercise={press} exerciseLogs={history}
        onLogClick={() => {}} onMoreClick={() => {}}
        slot={pressSlot} position={1} showWarmup
      />
    );
    expect(screen.getByText(/5 min easy bike/i)).toBeInTheDocument();
    // Last session was 3x135 at 10 reps, so the target is 140 and half is 70.
    const warmup = screen.getByText(/one light set at 70 lbs/i);
    expect(warmup).toBeInTheDocument();
    // Ticking it off is a local checklist, not a logged set.
    fireEvent.click(warmup);
    expect(screen.getByText(/5 min easy bike/i)).toBeInTheDocument();
  });

  it('shows the warm-up on the first lift only', () => {
    render(
      <ExerciseCard
        exercise={press} exerciseLogs={history}
        onLogClick={() => {}} onMoreClick={() => {}}
        slot={pressSlot} position={1} showWarmup={false}
      />
    );
    expect(screen.queryByText(/5 min easy bike/i)).not.toBeInTheDocument();
  });
});

describe('the upcoming exercises', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => { vi.useRealTimers(); cleanup(); });

  it('lists its position and prescription, and stays tappable', () => {
    const onLogClick = vi.fn();
    render(
      <ExerciseRow
        exercise={press} slot={pressSlot} position={3}
        isComplete={false} onLogClick={onLogClick}
      />
    );
    expect(screen.getByText('03')).toBeInTheDocument();
    // The row names the lift actually loaded, so after a swap it is obvious
    // which variant is in the slot.
    expect(screen.getByText('Incline Chest Dumbbells')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Incline Chest Dumbbells'));
    expect(onLogClick).toHaveBeenCalledWith(press);
  });

  it('says what the lift will ask for and when it was last done', () => {
    render(
      <ExerciseRow
        exercise={press} slot={pressSlot} position={3}
        isComplete={false} onLogClick={() => {}}
        preview={{ weight: 140, lastDone: 'Aug 18' }}
      />
    );
    const row = screen.getByRole('button');
    expect(row.textContent).toContain('140 lbs');
    expect(row.textContent).toContain('last Aug 18');
  });

  it('carries no archive control: that lives in the card sheet and Exercises', () => {
    render(
      <ExerciseRow
        exercise={press} slot={pressSlot} position={3}
        isComplete={false} onLogClick={() => {}}
      />
    );
    expect(screen.queryByLabelText(/^Archive /)).not.toBeInTheDocument();
  });

  it('marks a finished exercise instead of numbering it', () => {
    render(
      <ExerciseRow
        exercise={press} slot={pressSlot} position={3}
        isComplete onLogClick={() => {}}
      />
    );
    expect(screen.queryByText('03')).not.toBeInTheDocument();
  });
});

describe('advancing to the next lift', () => {
  const todayLog = (sets: number) => log(at(0, 10), 135, 8, sets);

  it('treats an exercise as done only at its prescribed set count', () => {
    expect(isSlotComplete([todayLog(1), todayLog(1)], pressSlot)).toBe(false);
    expect(isSlotComplete([todayLog(1), todayLog(1), todayLog(1)], pressSlot)).toBe(true);
  });

  it('counts a corrupt set value as one set rather than none', () => {
    const broken = { ...todayLog(1), sets: 0 } as WorkoutLog;
    expect(countLoggedSets([broken, broken, broken])).toBe(3);
    expect(isSlotComplete([broken, broken, broken], pressSlot)).toBe(true);
  });

  it('defaults to three sets when a day has no plan', () => {
    expect(isSlotComplete([todayLog(1), todayLog(1)], undefined)).toBe(false);
    expect(isSlotComplete([todayLog(3)], undefined)).toBe(true);
  });
});

describe('the card says how hard the last set goes', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
  afterEach(() => { vi.useRealTimers(); cleanup(); });

  const fly: ExerciseDef = {
    id: 'custom-1774374972187', name: 'Chest Fly', muscleGroup: 'Chest',
    defaultWeight: 20, increment: 5, targetReps: 12, dayType: 'PUSH'
  };
  const flySlot = WORKOUT_PLAN.PUSH!.find(s => s.exerciseId === fly.id)!;
  const flyLog = (ts: number, weight: number, reps: number): WorkoutLog =>
    ({ id: `f-${ts}`, exerciseId: fly.id, timestamp: ts, weight, reps, sets: 1 });
  const flyHistory = [flyLog(at(3, 11), 20, 13), flyLog(at(3, 10), 20, 14)];

  it('gives the drop-set weight on an isolation lift', () => {
    render(
      <ExerciseCard exercise={fly} exerciseLogs={flyHistory}
        onLogClick={() => {}} onMoreClick={() => {}} slot={flySlot} position={3} />
    );
    expect(screen.getByText(/2 × 12-15 reps · 90 sec rest/)).toBeInTheDocument();
    expect(screen.getByText('Last set')).toBeInTheDocument();
    expect(screen.getByText(/straight down to 10 lbs and to failure again/)).toBeInTheDocument();
  });

  it('says "This set" once you are on the last one, and goes when the lift is done', () => {
    const today = [flyLog(at(0, 9), 20, 14)];
    const { unmount } = render(
      <ExerciseCard exercise={fly} exerciseLogs={[...today, ...flyHistory]}
        onLogClick={() => {}} onMoreClick={() => {}} slot={flySlot} position={3} />
    );
    expect(screen.getByText('This set')).toBeInTheDocument();
    unmount();

    render(
      <ExerciseCard exercise={fly} exerciseLogs={[flyLog(at(0, 10), 20, 13), ...today, ...flyHistory]}
        onLogClick={() => {}} onMoreClick={() => {}} slot={flySlot} position={3} />
    );
    expect(screen.queryByText('This set')).toBeNull();
    expect(screen.queryByText('Last set')).toBeNull();
  });

  it('asks only for failure on a compound', () => {
    render(
      <ExerciseCard exercise={press} exerciseLogs={history}
        onLogClick={() => {}} onMoreClick={() => {}} slot={pressSlot} position={1} />
    );
    expect(screen.getByText('To failure.')).toBeInTheDocument();
  });
});
