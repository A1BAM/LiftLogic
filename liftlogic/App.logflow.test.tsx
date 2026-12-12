import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';

/**
 * Logging a lift from start to finish: the rest shows inside the sheet, the
 * set that finishes the lift closes the sheet, and the finished lift moves
 * from "Up next" to "Done" with what was lifted.
 */

// Push day also carries the app's built-in lifts, so the shoulder press fills
// slot 2 here.
const { workoutRows } = vi.hoisted(() => {
  const INCLINE = {
    id: 'custom-1784831134576', name: 'Incline Chest Dumbbells', muscleGroup: 'Chest',
    defaultWeight: 55, increment: 5, targetReps: 10, dayType: 'PUSH'
  };
  const FLY = {
    id: 'custom-1774374972187', name: 'Chest Fly', muscleGroup: 'Chest',
    defaultWeight: 20, increment: 5, targetReps: 12, dayType: 'PUSH'
  };
  const definitionRow = (def: object, i: number) => ({
    id: `def_${i}`, exerciseId: '__DEFINITION__', timestamp: Date.now() - i,
    weight: 0, reps: 0, sets: 0, notes: JSON.stringify(def)
  });
  return { workoutRows: [definitionRow(INCLINE, 1), definitionRow(FLY, 2)] };
});

vi.mock('./services/authService', () => ({
  authService: {
    login: vi.fn().mockResolvedValue({}),
    logout: vi.fn().mockResolvedValue({}),
    checkSession: vi.fn().mockResolvedValue(false)
  }
}));
vi.mock('./services/exerciseService', () => ({
  exerciseService: { getLocalExercises: () => [], setLocalExercises: vi.fn() }
}));
vi.mock('./services/workoutService', () => ({
  workoutService: {
    fetchWorkouts: vi.fn().mockResolvedValue(workoutRows),
    saveItem: vi.fn().mockResolvedValue({}),
    saveItems: vi.fn().mockResolvedValue({}),
    deleteItem: vi.fn().mockResolvedValue({})
  }
}));

import App from './App';

const openPush = async () => {
  render(<App />);
  fireEvent.change(screen.getByPlaceholderText('Enter password to unlock'), {
    target: { value: 'pw' }
  });
  fireEvent.click(screen.getByRole('button', { name: /unlock app/i }));
  fireEvent.click(await screen.findByRole('button', { name: /^Push/ }, { timeout: 5000 }));
  await screen.findByText('Incline Chest Dumbbells', {}, { timeout: 5000 });
};

const addSet = async (n: number) => {
  fireEvent.submit(within(screen.getByRole('dialog')).getByRole('button', { name: `Add set ${n}` }).closest('form')!);
  await waitFor(() => expect(screen.queryByRole('button', { name: `Add set ${n}` })).not.toBeInTheDocument());
};

describe('logging a lift through to done', () => {
  beforeEach(() => {
    // jsdom has no SubtleCrypto; the lock screen hashes the password with it.
    vi.stubGlobal('crypto', {
      ...globalThis.crypto,
      subtle: { digest: async () => new Uint8Array(32).buffer },
      // Each logged set needs an id.
      randomUUID: () => Math.random().toString(36).slice(2)
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); cleanup(); });

  it('shows the rest in the sheet, closes on the last set, and files the lift under Done', async () => {
    await openPush();
    fireEvent.click(screen.getByRole('button', { name: 'Log a set' }));
    await screen.findByRole('dialog');

    await addSet(1);
    // The floating timer is under the sheet, so the sheet carries the rest.
    expect(within(screen.getByRole('dialog')).getByRole('timer').textContent).toMatch(/Rest 2:00|Rest 1:59/);

    await addSet(2);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.submit(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add set 3' }).closest('form')!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // The next lift in the plan takes the card; the finished one leaves "Up
    // next" for "Done", where it says what was lifted.
    await screen.findByRole('heading', { name: 'Dumbbell Shoulder Press' });
    const upNext = screen.getByText('Up next').closest('section')!;
    expect(upNext.textContent).not.toContain('Incline Chest Dumbbells');
    const done = screen.getByText('Done').closest('section')!;
    expect(done.textContent).toContain('Incline Chest Dumbbells');
    expect(done.textContent).toMatch(/lbs × \d+, \d+, \d+/);
  });

  it('keeps the sheet up after the last fly set to call the drop set, and rests after it', async () => {
    await openPush();
    // The fly is further down the day; its row opens the same sheet.
    fireEvent.click(screen.getByText('Chest Fly'));
    await screen.findByRole('dialog');

    await addSet(1);
    fireEvent.submit(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add set 2' }).closest('form')!);

    // The last set does not end the lift: the sheet says what to drop to.
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText('Drop set · go now');
    expect(dialog.textContent).toMatch(/10\s*lbs\s*×\s*to failure/);
    // No rest yet, and nothing more to log.
    expect(within(dialog).queryByRole('timer')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: /Add set/ })).toBeNull();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Done — start rest' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // Now the rest runs, for the fly's 90 s.
    expect(await screen.findByText(/^1:(30|29)$/)).toBeInTheDocument();
  });
});
