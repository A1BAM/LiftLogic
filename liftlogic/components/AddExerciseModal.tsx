import React, { useState } from 'react';
import { DayType, ExerciseDef } from '../types';
import { Modal } from './Modal';
import { Stepper } from './LogModal';

interface AddExerciseModalProps {
  dayType: DayType;
  onClose: () => void;
  onSave: (exercise: ExerciseDef) => void;
}

export const AddExerciseModal: React.FC<AddExerciseModalProps> = ({ 
  dayType, 
  onClose, 
  onSave 
}) => {

  const [name, setName] = useState('');
  const [muscleGroup, setMuscleGroup] = useState('');
  // Held as text so a half-typed "27." survives; parsed on submit.
  const [weightText, setWeightText] = useState('20');
  const [repsText, setRepsText] = useState('10');
  const [incrementText, setIncrementText] = useState('5');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !muscleGroup.trim()) return;
    const defaultWeight = Number(weightText);
    const targetReps = Number(repsText);
    const increment = Number(incrementText);
    if (weightText.trim() === '' || !Number.isFinite(defaultWeight) || defaultWeight < 0) return;
    if (!Number.isInteger(targetReps) || targetReps < 1) return;
    if (!Number.isFinite(increment) || increment <= 0) return;

    const newExercise: ExerciseDef = {
      id: `custom-${Date.now()}`,
      name,
      muscleGroup,
      defaultWeight,
      increment,
      targetReps,
      dayType,
      isCustom: true
    };

    onSave(newExercise);
  };

  // Nudged with the same − / + as the log sheet. The increment used to be a
  // range slider whose thumb was too small to drag with any accuracy.
  const nudge = (set: React.Dispatch<React.SetStateAction<string>>, min: number) =>
    (delta: number) => set(prev => String(Math.max(min, (Number(prev) || 0) + delta)));

  const labelClass = 'mb-2 block text-[13px] uppercase tracking-[0.14em] text-cream-400';
  const fieldClass =
    'w-full rounded-xl border border-ink-700 bg-ink-800 p-3.5 text-[16px] text-cream-50 placeholder-cream-600 focus:border-cream-600 focus:outline-none';

  return (
    <Modal
      onClose={onClose}
      title={`New ${dayType.toLowerCase()} exercise`}
    >
        <form onSubmit={handleSubmit} className="space-y-5 overflow-y-auto px-5 pb-6">
          <div>
            <label htmlFor="exercise-name" className={labelClass}>Exercise name</label>
            <input
              id="exercise-name"
              type="text"
              required
              autoFocus
              // The definition is stored as JSON in a 500-character column;
              // an unbounded name would save locally and then never sync.
              maxLength={80}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Incline Bench Press"
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="muscle-group" className={labelClass}>Muscle group</label>
            <input
              id="muscle-group"
              type="text"
              required
              maxLength={80}
              value={muscleGroup}
              onChange={e => setMuscleGroup(e.target.value)}
              placeholder="e.g. Upper Chest"
              className={fieldClass}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Stepper
              id="start-weight"
              label="Start weight (lbs)"
              name="weight"
              value={weightText}
              onChange={setWeightText}
              onStep={nudge(setWeightText, 0)}
              step={5}
              inputMode="decimal"
            />
            <Stepper
              id="target-reps"
              label="Target reps"
              name="reps"
              value={repsText}
              onChange={setRepsText}
              onStep={nudge(setRepsText, 1)}
              step={1}
              inputMode="numeric"
            />
          </div>

          <div>
            <Stepper
              id="progression-increment"
              label="Progression increment (lbs)"
              name="increment"
              value={incrementText}
              onChange={setIncrementText}
              onStep={nudge(setIncrementText, 2.5)}
              step={2.5}
              inputMode="decimal"
            />
            <p className="mt-2 text-[14px] text-cream-400">Weight to add when you hit your rep goal.</p>
          </div>

          <button
            type="submit"
            className="btn-primary mt-6 w-full py-4 text-[15px]"
          >
            Create exercise
          </button>
        </form>
    </Modal>
  );
};
