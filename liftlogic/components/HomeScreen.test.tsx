import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup } from '@testing-library/react';
import { HomeScreen } from './HomeScreen';

describe('HomeScreen', () => {
  afterEach(cleanup);

  const props = {
    lastTrained: { PUSH: Date.now() - 3 * 86400000, PULL: Date.now() - 86400000 },
    week: { sets: 18, volume: 21400, days: 3 },
    onPick: vi.fn(),
    onJournal: vi.fn(),
    onExercises: vi.fn(),
    onProgress: vi.fn(),
    onLogout: vi.fn()
  };

  it('updates the artwork at noon and when the app returns in the evening', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 6, 1, 11, 59));
      const { container } = render(<HomeScreen {...props} />);
      const scene = () => container.querySelector('header img')?.getAttribute('src');
      expect(scene()).toBe('/morning.webp');
      act(() => { vi.advanceTimersByTime(60_000); });
      expect(scene()).toBe('/afternoon.webp');
      vi.setSystemTime(new Date(2026, 6, 1, 20));
      fireEvent(document, new Event('visibilitychange'));
      expect(scene()).toBe('/evening.webp');
      expect(screen.getByRole('heading', { name: 'Good evening.' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps all three shortcuts within the home navigation', () => {
    render(<HomeScreen {...props} />);
    for (const [name, open] of [
      ['Journal', props.onJournal], ['Progress', props.onProgress], ['Exercises', props.onExercises]
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(open).toHaveBeenCalledOnce();
    }
  });

  it('says when each day was last trained, and admits when one never was', () => {
    render(<HomeScreen {...props} />);
    // Which day to do is mostly a question of what has rested longest.
    expect(screen.getByText('3 days ago')).toBeInTheDocument();
    expect(screen.getByText('yesterday')).toBeInTheDocument();
    expect(screen.getByText('never')).toBeInTheDocument();
  });

  it('picks the day that was tapped', () => {
    const onPick = vi.fn();
    render(<HomeScreen {...props} onPick={onPick} />);
    fireEvent.click(screen.getByRole('button', { name: /^Pull/ }));
    expect(onPick).toHaveBeenCalledWith('PULL');
  });

  it('summarizes the last seven days', () => {
    render(<HomeScreen {...props} />);
    const text = document.body.textContent || '';
    expect(text).toContain('18 sets');
    expect(text).toContain('3 days');
    expect(text).toContain('21k lbs');
  });

  it('says plainly when the week is empty, rather than showing zeroes', () => {
    render(<HomeScreen {...props} week={{ sets: 0, volume: 0, days: 0 }} />);
    expect(
      screen.getByText(/Nothing logged this week yet — pick a day and start it off\./)
    ).toBeInTheDocument();
  });

  it('greets you and names the day that has rested longest', () => {
    render(<HomeScreen {...props} />);
    // Push was 3 days ago and Pull yesterday, so Push is the pick. Legs has
    // never been trained, which keeps it out of the rotation rather than
    // making it the suggestion every time.
    expect(screen.getByText(/^Good (morning|afternoon|evening)\.$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Push/ }).textContent).toContain('rested longest');
    // And only that one is marked.
    expect(screen.getByRole('button', { name: /^Legs/ }).textContent).not.toContain('rested longest');
    expect(screen.getByRole('button', { name: /^Pull/ }).textContent).not.toContain('rested longest');
  });

  it('leaves out a day untrained for a month, however long it has rested', () => {
    const lastTrained = {
      PUSH: Date.now() - 86400000,
      PULL: Date.now() - 2 * 86400000,
      LEGS: Date.now() - 270 * 86400000
    };
    render(<HomeScreen {...props} lastTrained={lastTrained} />);
    expect(screen.getByRole('button', { name: /^Pull/ }).textContent).toContain('rested longest');
    expect(screen.getByRole('button', { name: /^Legs/ }).textContent).not.toContain('rested longest');
  });

  it('falls back to every day when nothing has been trained lately', () => {
    render(<HomeScreen {...props} lastTrained={{ PUSH: Date.now() - 60 * 86400000 }} />);
    // With no rotation to go by, a never-trained day wins, as it always did.
    expect(screen.getByRole('button', { name: /^Legs/ }).textContent).toContain('rested longest');
    expect(screen.getByRole('button', { name: /^Push/ }).textContent).not.toContain('rested longest');
  });

  it('says a day is done once its whole running order is in', () => {
    render(<HomeScreen {...props} lastTrained={{ PUSH: Date.now() }} finishedToday={['PUSH']} />);
    expect(screen.getByRole('button', { name: /^Push/ }).textContent).toContain('done today');
  });
});
