import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { HistoryModal } from './HistoryModal';
import { ExerciseDef, WorkoutLog } from '../types';

describe('HistoryModal', () => {
  const mockExercise: ExerciseDef = {
    id: 'bench-press',
    name: 'Bench Press',
    muscleGroup: 'Chest',
    defaultWeight: 135,
    increment: 5,
    targetReps: 10,
    dayType: 'PUSH'
  };

  const mockLogs: WorkoutLog[] = [
    {
      id: 'log1',
      exerciseId: 'bench-press',
      timestamp: 1672531200000, // Jan 1, 2023
      weight: 135,
      reps: 10,
      sets: 3
    },
    {
      id: 'log2',
      exerciseId: 'bench-press',
      timestamp: 1672617600000, // Jan 2, 2023
      weight: 140,
      reps: 8,
      sets: 3
    }
  ];

  const defaultProps = {
    exercise: mockExercise,
    logs: mockLogs,
    onClose: vi.fn(),
    onEdit: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders exercise name in the header', () => {
    render(<HistoryModal {...defaultProps} />);
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Bench Press');
  });

  it('says so when the exercise has no history', () => {
    render(<HistoryModal {...defaultProps} logs={[]} />);
    expect(screen.getByText('Nothing logged for this one yet.')).toBeTruthy();
  });

  it('lists each day once, with its sets beside it', () => {
    const sameDay: WorkoutLog[] = [
      { id: 'b', exerciseId: 'bench-press', timestamp: 1672534800000, weight: 135, reps: 8, sets: 1 },
      { id: 'a', exerciseId: 'bench-press', timestamp: 1672531200000, weight: 135, reps: 10, sets: 1 }
    ];
    render(<HistoryModal {...defaultProps} logs={sameDay} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    // Read left to right in the order they were done.
    const sets = screen.getAllByRole('button', { name: /^Edit set/ });
    expect(sets.map(b => b.textContent)).toEqual(['135 × 10', '135 × 8']);
  });

  it('still shows the set count on a row that stands for several', () => {
    render(<HistoryModal {...defaultProps} />);
    expect(screen.getByRole('dialog').textContent).toContain('135 × 10 · 3 sets');
  });

  it('calls onClose when close button is clicked', () => {
    render(<HistoryModal {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(defaultProps.onClose).toHaveBeenCalledTimes(1);
  });

  it('opens a set to edit when it is tapped', () => {
    render(<HistoryModal {...defaultProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit set: 135 lbs × 10' }));
    expect(defaultProps.onEdit).toHaveBeenCalledWith(mockLogs[0]);
  });

  it('has no delete on the list itself: that is in the edit sheet', () => {
    render(<HistoryModal {...defaultProps} />);
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument();
  });
});
