import React, { useMemo } from 'react';
import { WorkoutLog, ExerciseDef } from '../types';
import { Modal } from './Modal';

interface HistoryModalProps {
  exercise: ExerciseDef;
  logs: WorkoutLog[];
  onClose: () => void;
  /** Opens the set's edit sheet, which is also where it is deleted. */
  onEdit: (log: WorkoutLog) => void;
}

const historyDateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', month: 'short', day: 'numeric'
});

/**
 * One lift's sessions, a line per day. Each set is its own button: tapping
 * one opens it to change or delete. This used to be a row per set with a
 * pencil and a bin on every one, which was twenty bins to scroll past to
 * read a month.
 */
export const HistoryModal: React.FC<HistoryModalProps> = ({
  exercise,
  logs, // logs are pre-filtered and pre-sorted by the caller, newest first
  onClose,
  onEdit
}) => {
  const days = useMemo(() => {
    const byDay: { label: string; logs: WorkoutLog[] }[] = [];
    for (const log of logs) {
      const label = historyDateFormatter.format(log.timestamp);
      const last = byDay[byDay.length - 1];
      if (last && last.label === label) last.logs.push(log);
      else byDay.push({ label, logs: [log] });
    }
    // Sets read left to right in the order they were done.
    for (const day of byDay) day.logs.reverse();
    return byDay;
  }, [logs]);

  return (
    <Modal
      onClose={onClose}
      variant="sheet"
      title={exercise.name}
      subtitle={logs.length > 0 ? 'Tap a set to change or delete it' : undefined}
    >
      <div className="flex-1 overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        {days.length === 0 ? (
          <p className="py-5 text-[14px] text-cream-400">Nothing logged for this one yet.</p>
        ) : (
          <ul>
            {days.map(({ label, logs: dayLogs }) => (
              <li key={`${label}-${dayLogs[0].id}`} className="border-b border-ink-700 py-3.5 last:border-b-0">
                <p className="text-[13px] text-cream-400">{label}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {dayLogs.map(log => (
                    <button
                      key={log.id}
                      type="button"
                      onClick={() => { navigator.vibrate?.(10); onEdit(log); }}
                      className="nums min-h-[44px] rounded-xl border border-ink-700 px-3 text-[15px] text-cream-50 active:bg-ink-700"
                      aria-label={`Edit set: ${log.weight} lbs × ${log.reps}`}
                    >
                      {log.weight}
                      <span className="text-cream-400"> × </span>
                      {log.reps}
                      {(log.sets || 1) > 1 && <span className="text-cream-400"> · {log.sets} sets</span>}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
};
