import React, { useMemo } from 'react';
import { ExerciseDef, WorkoutLog, ProgressionRecommendation } from '../types';
import { Check, MoreHorizontal, Plus } from 'lucide-react';
import { groupSessions, recommendFor } from '../progression';
import { PlanSlot, countLoggedSets } from '../workoutPlan';

interface ExerciseCardProps {
  exercise: ExerciseDef;
  exerciseLogs: WorkoutLog[]; // All logs for this exercise
  onLogClick: (exercise: ExerciseDef) => void;
  /** History, swap and archive: things done rarely, so they share one sheet. */
  onMoreClick: (exercise: ExerciseDef) => void;
  /** Prescription for this slot, when the day has a fixed plan. */
  slot?: PlanSlot;
}

export const ExerciseCard: React.FC<ExerciseCardProps> = React.memo(({
  exercise,
  exerciseLogs,
  onLogClick,
  onMoreClick,
  slot
}) => {
  // Sessions by calendar day, newest first.
  const sessions = useMemo(
    () => groupSessions(exerciseLogs, exercise.id),
    [exerciseLogs, exercise.id]
  );

  const todayStart = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  }, []);
  const todaySession = useMemo(
    () => sessions.find(s => s.dayStart === todayStart),
    [sessions, todayStart]
  );
  const targetSetsForSlot = slot?.sets ?? 3;
  const setsToday = todaySession ? countLoggedSets(todaySession.logs) : 0;
  const isCompletedToday = setsToday >= targetSetsForSlot;

  const recommendation: ProgressionRecommendation = useMemo(
    () => recommendFor(exercise, sessions, slot, todayStart),
    [exercise, sessions, slot, todayStart]
  );

  // Once a set is in, the number to show is the one already on the bar, not
  // the one the plan suggested before you started.
  const onTheBar = todaySession ? todaySession.logs[0].weight : recommendation.weight;
  const barLabel = isCompletedToday ? 'Finished at'
    : todaySession ? 'On the bar'
    : recommendation.deload ? 'Light day'
    : 'Aim for';
  const title = exercise.name === 'Chest Press Machine' ? 'Chest Press' : exercise.name;

  const setPips = Array.from({ length: targetSetsForSlot }, (_, i) => i < setsToday);

  return (
    <section className="lift panel mt-5 px-5 py-5">
      <header className="flex items-center gap-3">
        <h2 className="display min-w-0 flex-1 text-[27px] leading-tight">{title}</h2>
        {isCompletedToday && (
          <span className="flex shrink-0 items-center gap-1 rounded-full border border-sage/40 px-2.5 py-1 text-[12px] font-semibold text-sage">
            <Check size={12} strokeWidth={3} /> Done
          </span>
        )}
      </header>

      {/* What to put on the bar. The one number worth reading from across the
          gym, so it is the only thing set at this size. */}
      <div className="target mt-5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[13px] uppercase tracking-[0.14em] text-ember">{barLabel}</p>
          <p className="nums mt-1 text-cream-50">
            <span className="display nums text-[48px] leading-none">
              {onTheBar}
            </span>
            <span className="ml-1.5 text-base text-cream-400">lbs</span>
            <span className="mx-2.5 text-cream-400">×</span>
            <span className="display nums text-[38px] leading-none">{recommendation.reps}</span>
            <span className="ml-1.5 text-base text-cream-400">reps</span>
          </p>
        </div>

        {/* Sets done, as a glance rather than a sentence. */}
        <div
          className="flex items-center gap-1 pb-2"
          role="group"
          aria-label={`${setsToday} of ${targetSetsForSlot} sets done`}
        >
          {setPips.map((done, i) => (
            <span
              key={i}
              className={`set-marker ${done ? 'logged' : i === setsToday ? 'current' : ''}`}
              aria-hidden="true"
            >
              {done ? <Check size={13} /> : i + 1}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-6 flex items-center gap-1.5">
        <button
          onClick={() => onLogClick(exercise)}
          className="btn-primary flex-1 py-3.5 text-[15px]"
        >
          {!isCompletedToday && <Plus aria-hidden="true" className="inline mr-1.5" size={18} />}
          {isCompletedToday ? "Today's sets" : setsToday > 0 ? `Log set ${setsToday + 1}` : 'Log a set'}
        </button>

        {/* One button for the rare things. Three unlabelled icons beside the
            main button made you guess, and put archive a thumb's width from
            "Log a set". */}
        <button
          onClick={() => onMoreClick(exercise)}
          className="btn-quiet h-[52px] w-[52px] shrink-0 border-ink-700"
          aria-label="More actions"
        >
          <MoreHorizontal size={20} />
        </button>
      </div>
    </section>
  );
});

ExerciseCard.displayName = 'ExerciseCard';
