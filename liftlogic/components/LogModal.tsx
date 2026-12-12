import React, { useState } from 'react';
import { ExerciseDef, WorkoutLog } from '../types';
import { Plus, Minus } from 'lucide-react';
import { Modal } from './Modal';
import { DeleteButton } from './DeleteButton';
import { RestLeft } from './RestTimer';
import { cleanDecimal, cleanInteger } from '../utils/number';

interface LogModalProps {
  exercise: ExerciseDef;
  todaysLogs: WorkoutLog[];
  lastSessionLogs?: WorkoutLog[]; // Logs from the previous session (not today)
  /**
   * What the progression maths says to do today. Used to fill the fields
   * before the first set, so the common case is one tap; once a set is in,
   * the set you just did is the better guess for the next one.
   */
  suggestion?: { weight: number; reps: number };
  onClose: () => void;
  onSave: (data: { weight: number; reps: number; sets: number }) => void;
  onDelete: (logId: string) => void;
  /** The running rest, shown in the header because the sheet covers the timer. */
  restEndTime?: number | null;
  /**
   * Set once the last set of a drop-set lift is in: the sheet then says what
   * to drop to instead of asking for another set. Nothing is logged for it.
   */
  dropSetWeight?: number | null;
  onDropSetDone?: () => void;
}

/** A number you can either type into or nudge with a thumb. */
export const Stepper: React.FC<{
  id: string;
  /** Shown above the field, so it can carry the unit. */
  label: string;
  /** Spoken name, without the unit: "decrease weight by 5". */
  name: string;
  value: string;
  onChange: (next: string) => void;
  onStep: (delta: number) => void;
  step: number;
  inputMode: 'decimal' | 'numeric';
}> = ({ id, label, name, value, onChange, onStep, step, inputMode }) => (
  <div>
    <label htmlFor={id} className="mb-2 block text-[13px] uppercase tracking-[0.14em] text-cream-400">{label}</label>
    <div className="well flex items-center gap-1 p-1.5">
      <button
        type="button"
        onClick={() => onStep(-step)}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-ink-700
                   bg-ink-900 text-cream-50 active:bg-ink-700
                   focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream-50"
        aria-label={`Decrease ${name} by ${step}`}
      >
        <Minus size={17} />
      </button>
      <input
        id={id}
        // Deliberately not type="number": Safari validates that itself and
        // refused 27.5 with its own "Enter a valid value" bubble. A text
        // field with a numeric keypad takes exactly what utils/number allows.
        type="text"
        inputMode={inputMode}
        autoComplete="off"
        autoCorrect="off"
        enterKeyHint="done"
        aria-label={label}
        value={value}
        onChange={e =>
          onChange(inputMode === 'decimal' ? cleanDecimal(e.target.value) : cleanInteger(e.target.value))
        }
        // Typing is the fast path for a big jump; selecting on focus means the
        // first keystroke replaces the number instead of appending to it.
        onFocus={e => e.target.select()}
        className={`display nums w-full min-w-0 flex-1 rounded-xl bg-transparent py-1 text-center
                   text-[32px] focus:outline-none focus-visible:ring-2 focus-visible:ring-cream-50`}
      />
      <button
        type="button"
        onClick={() => onStep(step)}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-ink-700
                   bg-ink-900 text-cream-50 active:bg-ink-700
                   focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cream-50"
        aria-label={`Increase ${name} by ${step}`}
      >
        <Plus size={17} />
      </button>
    </div>
  </div>
);

export const LogModal: React.FC<LogModalProps> = ({
  exercise,
  todaysLogs,
  lastSessionLogs,
  suggestion,
  onClose,
  onSave,
  onDelete,
  restEndTime = null,
  dropSetWeight = null,
  onDropSetDone
}) => {
  // Determine default values for the input form
  // 1. If we just logged a set today, copy that weight/reps for convenience
  // 2. If no logs today, use the LAST session's weight and Target Reps
  // 3. Fallback to defaults
  const getLastLog = () => {
    if (todaysLogs.length > 0) return todaysLogs[todaysLogs.length - 1];
    if (lastSessionLogs && lastSessionLogs.length > 0) return lastSessionLogs[0];
    return null;
  };

  const defaults =
    todaysLogs.length === 0 && suggestion ? suggestion : getLastLog();

  const [weightInput, setWeightInput] = useState((defaults ? defaults.weight : exercise.defaultWeight).toString());
  const [repsInput, setRepsInput] = useState((defaults ? defaults.reps : exercise.targetReps).toString());

  // The fields are free text under the hood, so "-5" or "8.5" can be typed.
  // The server stores reps as an integer and rejects a negative weight; both
  // are settled here rather than surfacing as a failed save.
  const weight = Math.min(2000, Math.max(0, Number(weightInput) || 0));
  const reps = Math.min(1000, Math.floor(Number(repsInput) || 0));

  const adjustWeight = (delta: number) => {
    navigator.vibrate?.(10);
    setWeightInput(prev => Math.max(0, (Number(prev) || 0) + delta).toString());
  };
  const adjustReps = (delta: number) => {
    navigator.vibrate?.(10);
    setRepsInput(prev => Math.max(1, (Number(prev) || 0) + delta).toString());
  };

  const handleAddSet = (e: React.FormEvent) => {
    e.preventDefault();
    navigator.vibrate?.(10);
    // Always save as 1 set when using this granular logger
    onSave({ weight, reps, sets: 1 });
  };

  return (
    <Modal
      onClose={onClose}
      variant="sheet"
      title={exercise.name}
      subtitle={restEndTime && restEndTime > Date.now() ? <RestLeft endTime={restEndTime} /> : undefined}
    >
      <div className="flex-1 overflow-y-auto px-5 pb-2">
        {/* No "nothing yet" line: an empty list is self-evident, and every
            line here pushed the steppers further from the thumb. */}
        {todaysLogs.length === 0 ? null : (
          <ul className="py-1">
            {todaysLogs.map((log, index) => (
              <li
                key={log.id}
                className="flex items-center gap-3 border-b border-ink-700 py-3 last:border-b-0"
              >
                <span className="nums w-5 shrink-0 text-[14px] text-cream-400">
                  {index + 1}
                </span>
                <span className="nums flex-1 text-[16px] text-cream-200">
                  {log.weight}
                  <span className="font-normal text-cream-400"> lbs × </span>
                  {log.reps}
                  <span className="font-normal text-cream-400"> reps</span>
                </span>
                <DeleteButton what={`set ${index + 1}`} onConfirm={() => onDelete(log.id)} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {dropSetWeight !== null ? (
        // The one thing to do now, read at a glance with no rest in between:
        // the weight, the effort, and a single button for when it is over.
        <div className="border-t border-ink-700 px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+1.75rem)]">
          <p className="text-[13px] uppercase tracking-[0.14em] text-ember">Drop set · go now</p>
          <p className="nums mt-2 text-cream-50">
            <span className="display nums text-[48px] leading-none">{dropSetWeight}</span>
            <span className="ml-1.5 text-base text-cream-400">lbs</span>
            <span className="mx-2.5 text-cream-400">×</span>
            <span className="display text-[28px] leading-none">to failure</span>
          </p>
          <p className="mt-3 text-[14px] leading-relaxed text-cream-400">
            No rest. Drop the weight and keep going until you can't. Nothing to log.
          </p>
          <button type="button" onClick={onDropSetDone} className="btn-primary mt-5 w-full py-4 text-[16px]">
            Done — start rest
          </button>
        </div>
      ) : (
      <form onSubmit={handleAddSet} noValidate className="border-t border-ink-700 px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+1.75rem)]">
        <div className="grid grid-cols-2 gap-3">
          <Stepper
            id="weight-input"
            label="Weight (lbs)"
            name="weight"
            value={weightInput}
            onChange={setWeightInput}
            onStep={adjustWeight}
            step={5}
            inputMode="decimal"
          />
          <Stepper
            id="reps-input"
            label="Reps"
            name="reps"
            value={repsInput}
            onChange={setRepsInput}
            onStep={adjustReps}
            step={1}
            inputMode="numeric"
          />
        </div>

        <button type="submit" disabled={reps < 1} className="btn-primary mt-5 w-full py-4 text-[16px]">
          Add set {todaysLogs.length + 1}
        </button>
      </form>
      )}
    </Modal>
  );
};
