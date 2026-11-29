import React, { useMemo, useState } from 'react';
import { TrendingUp, TrendingDown, MoveRight, Minus, Pause, CircleDashed } from 'lucide-react';
import { Modal } from './Modal';
import { notify } from './dialogs';
import { DayType, ExerciseDef, WorkoutLog } from '../types';
import {
  ExerciseProgress,
  ProgressStatus,
  STATUS_LABEL,
  analyseExercise,
  buildProgressCsv,
  buildReport,
  summaryLine
} from '../utils/progress';
import { deliverFile } from '../utils/backup';
import { getLocalDateKey } from '../utils/date';
import { logger } from '../utils/logger';

interface ProgressModalProps {
  /** The lifts to report on, in the order to show them. */
  exercises: ExerciseDef[];
  /** "Push day", or "All active lifts". */
  title: string;
  /** Group rows under their day; used when the list spans days. */
  groupByDay?: boolean;
  logsFor: (exerciseId: string) => WorkoutLog[];
  onClose: () => void;
}

// A word and an icon for every verdict, so the state is never told by colour.
const ICON: Record<ProgressStatus, React.ElementType> = {
  improving: TrendingUp,
  steady: MoveRight,
  stalled: Minus,
  slipping: TrendingDown,
  break: Pause,
  new: CircleDashed
};

const DAY_ORDER: DayType[] = ['PUSH', 'PULL', 'LEGS'];
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/**
 * One line per session over the last eight weeks. A sparkline, not a chart:
 * no axes, because the sentence beside it carries the numbers. Single series,
 * so no legend; the latest session is marked.
 */
function Sparkline({ points }: { points: ExerciseProgress['points'] }) {
  if (points.length < 2) return <div className="h-8 w-24 shrink-0" aria-hidden="true" />;
  const W = 96;
  const H = 32;
  const PAD = 5;
  const ys = points.map(p => p.e1rm);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const t0 = points[0].dayStart;
  const span = points[points.length - 1].dayStart - t0 || 1;
  const x = (t: number) => PAD + ((t - t0) / span) * (W - PAD * 2);
  // A flat line sits in the middle rather than on the floor.
  const y = (v: number) => (hi === lo ? H / 2 : PAD + (1 - (v - lo) / (hi - lo)) * (H - PAD * 2));
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.dayStart).toFixed(1)},${y(p.e1rm).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="shrink-0" aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="text-cream-400" />
      {points.map(p => (
        <circle key={p.dayStart} cx={x(p.dayStart)} cy={y(p.e1rm)} r={6} fill="transparent">
          <title>{`${shortDate.format(p.dayStart)}: about ${Math.round(p.e1rm)} lbs 1-rep max`}</title>
        </circle>
      ))}
      <circle cx={x(last.dayStart)} cy={y(last.e1rm)} r={4} className="fill-cream-50" stroke="#171512" strokeWidth={2} />
    </svg>
  );
}

function Row({ p }: { p: ExerciseProgress }) {
  const Icon = ICON[p.status];
  const change =
    p.changePct === null ? null : `${p.changePct >= 0 ? '+' : '−'}${Math.abs(p.changePct).toFixed(1)}%`;
  return (
    <li className="border-b border-ink-700 py-4 last:border-b-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="display text-[17px] leading-snug">{p.exercise.name}</p>
          <p className="mt-1 flex items-center gap-1.5 text-[14px] text-cream-200">
            <Icon size={15} aria-hidden="true" className="shrink-0" />
            <span className="font-medium">{STATUS_LABEL[p.status]}</span>
            {change && <span className="nums text-cream-400">· {change} in 8 weeks</span>}
          </p>
        </div>
        <Sparkline points={p.points} />
      </div>
      <p className="mt-2 text-[14px] leading-relaxed text-cream-400">{p.tip}</p>
      {p.topSet && (
        <p className="nums mt-1 text-[13px] text-cream-400">
          Last best set {p.topSet.weight} lbs × {p.topSet.reps} · {shortDate.format(p.topSet.dayStart)}
        </p>
      )}
    </li>
  );
}

/**
 * How each lift is trending, worked out on the phone from the log, and a way
 * to hand that to another app: the share sheet sends a plain-language report
 * with a per-session CSV attached.
 */
export const ProgressModal: React.FC<ProgressModalProps> = ({ exercises, title, groupByDay, logsFor, onClose }) => {
  const [now] = useState(() => Date.now());
  const items = useMemo(
    () => exercises.map(e => analyseExercise(e, logsFor(e.id), now)),
    [exercises, logsFor, now]
  );

  const groups = useMemo(() => {
    if (!groupByDay) return [{ day: null as DayType | null, items }];
    return DAY_ORDER.map(day => ({ day, items: items.filter(i => i.exercise.dayType === day) })).filter(
      g => g.items.length > 0
    );
  }, [items, groupByDay]);

  const share = async () => {
    const text = buildReport(items, title, now);
    const csv = buildProgressCsv(items, logsFor);
    const name = `liftlogic-progress-${getLocalDateKey(now)}.csv`;
    const file = new File([csv], name, { type: 'text/csv' });
    // Called straight from the tap: Safari opens the share sheet only for a
    // gesture it can still see, so nothing is awaited before this.
    try {
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file], text })) {
        await navigator.share({ title: 'LiftLogic progress', text, files: [file] });
        return;
      }
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: 'LiftLogic progress', text });
        return;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      logger.error('Share failed:', err);
    }
    await copy(text);
    await deliverFile(name, 'text/csv', csv);
  };

  const copy = async (text = buildReport(items, title, now)) => {
    try {
      await navigator.clipboard.writeText(text);
      notify('Copied', 'The progress report is on your clipboard. Paste it into any app.');
    } catch (err) {
      logger.error('Copy failed:', err);
      notify('Could not copy', 'Try Share instead.');
    }
  };

  return (
    <Modal onClose={onClose} variant="sheet" title="Progress" subtitle={`${title} · last 8 weeks`}>
      <div className="flex-1 overflow-y-auto px-5">
        <p className="text-[14px] text-cream-200">{summaryLine(items) || 'No lifts to report on yet.'}</p>
        {groups.map(g => (
          <section key={g.day ?? 'all'} className="mt-4">
            {g.day && (
              <h3 className="text-[13px] uppercase tracking-[0.14em] text-cream-400">
                {g.day.charAt(0) + g.day.slice(1).toLowerCase()}
              </h3>
            )}
            <ul>
              {g.items.map(p => (
                <Row key={p.exercise.id} p={p} />
              ))}
            </ul>
          </section>
        ))}
        <p className="mb-4 mt-2 text-[13px] leading-relaxed text-cream-400">
          Worked out on your phone from your own log: each session becomes an estimated 1-rep max,
          and a trend line over 8 weeks decides the label.
        </p>
      </div>
      <div className="flex gap-2.5 border-t border-ink-700 px-5 pt-4 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
        <button onClick={() => copy()} className="btn-quiet flex-1 border-ink-700 py-3.5 text-[15px]">
          Copy as text
        </button>
        <button onClick={share} className="btn-primary flex-1 py-3.5 text-[15px]">
          Share progress
        </button>
      </div>
    </Modal>
  );
};
