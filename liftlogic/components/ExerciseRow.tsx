import React from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { ExerciseDef } from '../types';
import { PlanSlot, formatReps } from '../workoutPlan';

interface ExerciseRowProps {
  exercise: ExerciseDef;
  slot?: PlanSlot;
  position: number;
  isComplete: boolean;
  onLogClick: (exercise: ExerciseDef) => void;
  /**
   * The weight to load next and when the lift was last done (null: never),
   * and once it is finished, what today's sets were.
   */
  preview?: { weight: number; lastDone: string | null; today?: string | null };
}

/**
 * What is still to come, under the lift you are on. Quieter than the card
 * above, but it says what each lift will ask of you — the weight and when you
 * last did it — so the rest of the day can be read without tapping. Tapping
 * still logs it, so a lift can be done out of order.
 *
 * Archiving lives in the card's "…" sheet and in Exercises, not here: a bin
 * on every row was clutter for something done once a month.
 */
export const ExerciseRow: React.FC<ExerciseRowProps> = ({
  exercise, slot, position, isComplete, onLogClick, preview
}) => (
  <button
    onClick={() => onLogClick(exercise)}
    className="flex w-full items-center gap-3 border-t border-ink-700 py-3.5 text-left first:border-t-0"
  >
    <span className="w-6 shrink-0 self-start pt-0.5">
      {isComplete ? (
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sage" aria-label="Done">
          <Check size={11} strokeWidth={3} className="text-ink-950" />
        </span>
      ) : (
        <span className="nums text-[14px] text-cream-400">{String(position).padStart(2, '0')}</span>
      )}
    </span>
    {/* Names wrap rather than truncate: "Barbell/Dumbell Lat…" told you less
        than the two lines it saved. */}
    <span className="min-w-0 flex-1">
      {/* A finished lift is marked by its sage tick and says what you did.
          It used to be struck through, which read as cancelled. */}
      <span className={`display block text-[17px] leading-snug ${isComplete ? 'text-cream-200' : ''}`}>
        {exercise.name}
      </span>
      {isComplete && preview?.today && (
        <span className="nums mt-1 block text-[14px] text-cream-400">{preview.today}</span>
      )}
      {!isComplete && (preview || slot) && (
        <span className="nums mt-1 block text-[14px] text-cream-400">
          {[
            preview && <span key="w" className="text-cream-200">{preview.weight} lbs</span>,
            slot && `${slot.sets} × ${formatReps(slot).replace(' reps', '')}`,
            preview?.lastDone && `last ${preview.lastDone}`
          ]
            .filter(Boolean)
            .flatMap((part, i) => (i === 0 ? [part] : [' · ', part]))}
        </span>
      )}
    </span>
    <ChevronRight size={18} className="shrink-0 text-cream-400" aria-hidden />
  </button>
);
