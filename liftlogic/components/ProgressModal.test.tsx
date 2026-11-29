import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ProgressModal } from './ProgressModal';
import { ExerciseDef, WorkoutLog } from '../types';

const DAY = 24 * 60 * 60 * 1000;
const curl: ExerciseDef = { id: 'curl', name: 'Dumbbell Bicep Curls', muscleGroup: 'Biceps', defaultWeight: 25, increment: 5, targetReps: 12, dayType: 'PULL' };
const row: ExerciseDef = { id: 'row', name: 'Seated Row', muscleGroup: 'Back', defaultWeight: 60, increment: 5, targetReps: 10, dayType: 'PULL' };
const now = Date.now();
const logs: Record<string, WorkoutLog[]> = {
  curl: [42, 35, 28, 21, 14, 7].map((d, i) => ({ id: `c${d}`, exerciseId: 'curl', timestamp: now - d * DAY, weight: 25 + i * 2.5, reps: 10, sets: 1 })),
  row: []
};

describe('ProgressModal', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.assign(navigator, { canShare: undefined, share: undefined });
  });

  it('shows a verdict, in words, for each lift', () => {
    render(<ProgressModal exercises={[curl, row]} title="Pull day" logsFor={id => logs[id]} onClose={vi.fn()} />);
    expect(screen.getByText('1 improving · 1 not enough data')).toBeInTheDocument();
    expect(screen.getByText('Improving')).toBeInTheDocument();
    expect(screen.getByText('Not enough data')).toBeInTheDocument();
    expect(screen.getByText(/\+\d+\.\d% in 8 weeks/)).toBeInTheDocument();
  });

  it('shares a written report with the per-session CSV attached', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { canShare: () => true, share });
    render(<ProgressModal exercises={[curl]} title="Pull day" logsFor={id => logs[id]} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Share progress' }));

    await waitFor(() => expect(share).toHaveBeenCalled());
    const { text, files } = share.mock.calls[0][0];
    expect(text).toMatch(/Dumbbell Bicep Curls \(Pull\) — Improving/);
    expect(files[0].name).toMatch(/^liftlogic-progress-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(await files[0].text()).toContain('Dumbbell Bicep Curls');
  });

  it('copies the report as text', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<ProgressModal exercises={[curl]} title="Pull day" logsFor={id => logs[id]} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy as text' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^LiftLogic progress — Pull day/)));
  });

  it('groups lifts by day when it spans several', () => {
    const push: ExerciseDef = { ...row, id: 'press', name: 'Overhead Press', dayType: 'PUSH' };
    render(<ProgressModal exercises={[curl, push]} title="All lifts" groupByDay logsFor={() => []} onClose={vi.fn()} />);
    const headings = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);
    expect(headings).toEqual(['Push', 'Pull']);
  });
});
