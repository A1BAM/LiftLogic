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

  function showPress(logs: WorkoutLog[] = history) {
    const onLogClick = vi.fn();
    render(<ExerciseCard exercise={press} exerciseLogs={logs} onLogClick={onLogClick}
      onMoreClick={() => {}} slot={pressSlot} />);
    return onLogClick;
  }

  it('shows one target without repeating the prescription', () => {
    showPress();
    expect(screen.getByRole('heading', { name: press.name })).toBeInTheDocument();
    expect(screen.getByText('Aim for')).toBeInTheDocument();
    expect(screen.getByText('140')).toBeInTheDocument();
    expect(screen.getByLabelText('0 of 3 sets done')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Lift 01|8-12 reps|2 min rest|Last time|Last set|Add a rep/i);
  });

  it('offers only logging and more actions before the first set', () => {
    const logClick = showPress();
    expect(screen.getAllByRole('button')).toHaveLength(2);
    expect(screen.getByRole('button', {name: 'More actions'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Log a set'}));
    expect(logClick).toHaveBeenCalledWith(press);
  });

  it('omits the warm-up checklist', () => {
    showPress([]);
    expect(document.body.textContent).not.toMatch(/warm up|easy bike|one light set/i);
    expect(screen.getByLabelText('0 of 3 sets done')).toBeInTheDocument();
  });

  it('keeps the logged weight and highlights the next set', () => {
    showPress([log(at(0, 9), 125, 9), ...history]);
    expect(screen.getByText('On the bar')).toBeInTheDocument();
    expect(screen.getByText('125')).toBeInTheDocument();
    expect(screen.getByText('2')).toHaveClass('current');
    expect(screen.getByRole('button', {name:'Log set 2'})).toBeInTheDocument();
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

describe('set markers replace the written cues', () => {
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

  it('shows the two set markers without previewing drop instructions', () => {
    render(<ExerciseCard exercise={fly} exerciseLogs={flyHistory}
      onLogClick={() => {}} onMoreClick={() => {}} slot={flySlot} />);
    expect(screen.getByLabelText('0 of 2 sets done')).toBeInTheDocument();
    expect(screen.getByText('1')).toHaveClass('current');
    expect(document.body.textContent).not.toMatch(/drop set|last set|90 sec rest/i);
  });

  it('marks the final set and then completion', () => {
    const today = [flyLog(at(0, 9), 20, 14)];
    const card = (logs: WorkoutLog[]) => <ExerciseCard exercise={fly} exerciseLogs={logs}
      onLogClick={() => {}} onMoreClick={() => {}} slot={flySlot} />;
    const { rerender } = render(card([...today, ...flyHistory]));
    expect(screen.getByText('2')).toHaveClass('current');
    expect(screen.getByLabelText('1 of 2 sets done')).toBeInTheDocument();
    rerender(card([flyLog(at(0, 10), 20, 13), ...today, ...flyHistory]));
    expect(screen.getByLabelText('2 of 2 sets done')).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(document.querySelector('.set-marker.current')).toBeNull();
  });

  it('keeps the compound target free of coaching text', () => {
    render(<ExerciseCard exercise={press} exerciseLogs={history}
      onLogClick={() => {}} onMoreClick={() => {}} slot={pressSlot} />);
    expect(document.body.textContent).not.toMatch(/failure|earns|last set/i);
    expect(screen.getByRole('button', {name: 'Log a set'})).toBeInTheDocument();
  });
});
