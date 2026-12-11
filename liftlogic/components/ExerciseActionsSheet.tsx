import React from 'react';
import { History, ArrowRightLeft, Archive } from 'lucide-react';
import { ExerciseDef } from '../types';
import { Modal } from './Modal';

interface ExerciseActionsSheetProps {
  exercise: ExerciseDef;
  onClose: () => void;
  onHistory: (exercise: ExerciseDef) => void;
  /** Absent when nothing shares the slot, so there is nothing to swap to. */
  onSwitch?: (exercise: ExerciseDef) => void;
  onArchive: (exercise: ExerciseDef) => void;
}

/**
 * What the card's "…" opens: the things you do to a lift now and then, in
 * words, the way an iOS action sheet lists them.
 */
export const ExerciseActionsSheet: React.FC<ExerciseActionsSheetProps> = ({
  exercise, onClose, onHistory, onSwitch, onArchive
}) => {
  const actions = [
    { label: 'History', icon: <History size={19} />, run: onHistory },
    ...(onSwitch ? [{ label: 'Swap for another lift', icon: <ArrowRightLeft size={19} />, run: onSwitch }] : []),
    { label: 'Archive', icon: <Archive size={19} />, run: onArchive }
  ];

  return (
    <Modal onClose={onClose} variant="sheet" title={exercise.name}>
      <div className="px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        <div className="panel px-4">
          {actions.map(({ label, icon, run }) => (
            <button
              key={label}
              onClick={() => run(exercise)}
              className="flex min-h-[52px] w-full items-center gap-3 border-t border-ink-700 text-left text-[16px] text-cream-50 first:border-t-0"
            >
              <span className="text-cream-400">{icon}</span>
              {label}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
};
