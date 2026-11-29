import { DayType, ExerciseDef, WorkoutLog } from '../types';
import { Session, epley, groupSessions, setsOf, summarise } from '../progression';

/**
 * Am I getting stronger on this lift, or have I stalled?
 *
 * Answered with arithmetic on the log, nothing else. Each session becomes one
 * number — the estimated one-rep max of its typical set, the same Epley
 * estimate progression.ts uses — and a straight line is fitted through the
 * sessions of the last eight weeks. The slope of that line, as a percentage of
 * the lift's strength per week, decides the verdict:
 *
 *   improving   at least +0.5% a week
 *   slipping    at least -0.5% a week
 *   stalled     in between, across four or more sessions spanning three weeks
 *   steady      in between, but too short a stretch to call it a stall yet
 *
 * Two refinements keep the line from over-reading the log. A lift held at the
 * same weight for four or more sessions that is only drifting down — less than
 * 1.5% a week — is called stalled, not slipping: nothing on the bar changed, so
 * the dip is a rep or two of daily wobble and the fix is the stall's. And once
 * the weight has already come down inside the window, the slipping tip says to
 * hold it and rebuild reps rather than drop again.
 *
 * A line through every session, rather than first-against-last, is what keeps
 * one great or one tired day from deciding the answer. Half a percent a week is
 * about one plate step a month on a mid-weight lift: below it the change is
 * inside a normal day's wobble.
 */

export type ProgressStatus = 'improving' | 'steady' | 'stalled' | 'slipping' | 'break' | 'new';

const DAY_MS = 24 * 60 * 60 * 1000;
export const WINDOW_DAYS = 56;
const MIN_SESSIONS = 3;
const STALL_SESSIONS = 4;
const STALL_SPAN_DAYS = 21;
const BREAK_DAYS = 21;
const THRESHOLD_PCT_PER_WEEK = 0.5;
/** Same-weight runs only count as slipping below this rate. */
const SAME_WEIGHT_SLIP_PCT_PER_WEEK = 1.5;

export interface ProgressPoint {
  dayStart: number;
  /** Estimated one-rep max of the session's typical set, in lbs. */
  e1rm: number;
}

export interface TopSet {
  weight: number;
  reps: number;
  dayStart: number;
}

export interface ExerciseProgress {
  exercise: ExerciseDef;
  status: ProgressStatus;
  /** Sessions inside the window, oldest first. */
  points: ProgressPoint[];
  /** Fitted change across the window, in percent. Null when there is no trend to report. */
  changePct: number | null;
  /** Fitted strength at the start and end of the window, in lbs. */
  fromE1rm: number | null;
  toE1rm: number | null;
  /** Best set of the most recent session: the one with the highest estimate. */
  topSet: TopSet | null;
  daysSinceLast: number | null;
  /** Sessions in a row at the same working weight, newest backwards. */
  sessionsAtWeight: number;
  workingWeight: number | null;
  /** One sentence on what to do about it. */
  tip: string;
}

const round = (n: number, step = 1) => Math.round(n / step) * step;

/** Least-squares line through (x, y). Returns slope and intercept. */
function fitLine(xs: number[], ys: number[]): { slope: number; intercept: number } {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  return { slope, intercept: my - slope * mx };
}

function topSetOf(session: Session): TopSet | null {
  let best: TopSet | null = null;
  let bestE = -Infinity;
  for (const s of setsOf(session)) {
    const e = epley(s.weight, s.reps);
    if (e > bestE) {
      bestE = e;
      best = { weight: s.weight, reps: s.reps, dayStart: session.dayStart };
    }
  }
  return best;
}

/** A weight that can be loaded: nearest multiple of the lift's step. */
const loadable = (w: number, step: number) => Math.max(step, round(w, step > 0 ? step : 5));

export function analyseExercise(
  exercise: ExerciseDef,
  logs: WorkoutLog[],
  now = Date.now()
): ExerciseProgress {
  const today = new Date(now);
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  // Newest first; today's session counts, it is part of where you are now.
  const sessions = groupSessions(logs, exercise.id).filter(s => s.dayStart <= todayStart);
  const summaries = sessions.map(s => ({ session: s, summary: summarise(s) })).filter(x => x.summary);

  const base: ExerciseProgress = {
    exercise,
    status: 'new',
    points: [],
    changePct: null,
    fromE1rm: null,
    toE1rm: null,
    topSet: null,
    daysSinceLast: null,
    sessionsAtWeight: 0,
    workingWeight: null,
    tip: 'Log a few sessions and the trend shows up here.'
  };
  if (summaries.length === 0) return base;

  const last = summaries[0];
  const daysSinceLast = Math.round((todayStart - last.session.dayStart) / DAY_MS);
  const workingWeight = last.summary!.weight;
  let sessionsAtWeight = 0;
  for (const { summary } of summaries) {
    if (summary!.weight !== workingWeight) break;
    sessionsAtWeight++;
  }

  const windowStart = todayStart - WINDOW_DAYS * DAY_MS;
  const inWindow = summaries.filter(x => x.session.dayStart >= windowStart);
  const points: ProgressPoint[] = inWindow
    .map(x => ({ dayStart: x.session.dayStart, e1rm: x.summary!.e1rm }))
    .reverse();
  const peakWeight = Math.max(workingWeight, ...inWindow.map(x => x.summary!.weight));

  const result: ExerciseProgress = {
    ...base,
    points,
    topSet: topSetOf(last.session),
    daysSinceLast,
    sessionsAtWeight,
    workingWeight
  };

  const step = exercise.increment > 0 ? exercise.increment : 5;
  const easeBack = loadable(workingWeight * 0.9, step);
  // On a light lift 10% off can round back to the same weight; then there is
  // no lighter step worth suggesting, and the tip leaves it out.
  const canEase = easeBack < workingWeight;

  if (daysSinceLast > BREAK_DAYS) {
    const weeks = Math.round(daysSinceLast / 7);
    return {
      ...result,
      status: 'break',
      tip: canEase
        ? `Last done ${weeks} weeks ago. Expect a small dip; start around ${easeBack} lbs and build back.`
        : `Last done ${weeks} weeks ago. Expect a small dip; take the first session easy and build back.`
    };
  }
  if (points.length < MIN_SESSIONS) {
    return {
      ...result,
      status: 'new',
      tip: `${points.length} ${points.length === 1 ? 'session' : 'sessions'} in the last 8 weeks — a trend needs at least ${MIN_SESSIONS}.`
    };
  }

  const xs = points.map(p => (p.dayStart - points[0].dayStart) / DAY_MS);
  const ys = points.map(p => p.e1rm);
  const { slope, intercept } = fitLine(xs, ys);
  const mean = ys.reduce((a, b) => a + b, 0) / ys.length;
  const pctPerWeek = mean > 0 ? (slope * 7 * 100) / mean : 0;
  const fromE1rm = intercept;
  const toE1rm = intercept + slope * xs[xs.length - 1];
  const changePct = fromE1rm > 0 ? ((toE1rm - fromE1rm) / fromE1rm) * 100 : 0;
  const spanDays = xs[xs.length - 1];
  const withTrend = { ...result, changePct, fromE1rm, toE1rm };

  if (pctPerWeek >= THRESHOLD_PCT_PER_WEEK) {
    return {
      ...withTrend,
      status: 'improving',
      tip: `Gaining about ${pctPerWeek.toFixed(1)}% a week. Keep doing what you are doing.`
    };
  }
  const falling = pctPerWeek <= -THRESHOLD_PCT_PER_WEEK;
  const sameWeightWobble =
    falling && sessionsAtWeight >= STALL_SESSIONS && pctPerWeek > -SAME_WEIGHT_SLIP_PCT_PER_WEEK;
  if (falling && !sameWeightWobble) {
    const down = `Down about ${Math.abs(pctPerWeek).toFixed(1)}% a week.`;
    return {
      ...withTrend,
      status: 'slipping',
      tip:
        workingWeight < peakWeight
          ? `${down} The weight is already down from ${peakWeight} to ${workingWeight} lbs, so do not drop again: check sleep and rest days, and add a rep a session at ${workingWeight} lbs before going back up.`
          : canEase
            ? `${down} Check sleep and rest days, then drop to ${easeBack} lbs and rebuild.`
            : `${down} Check sleep and rest days, and add a rep a session before adding weight.`
    };
  }
  if ((points.length >= STALL_SESSIONS && spanDays >= STALL_SPAN_DAYS) || sameWeightWobble) {
    return {
      ...withTrend,
      status: 'stalled',
      tip:
        sessionsAtWeight >= 3
          ? `${sessionsAtWeight} sessions in a row at ${workingWeight} lbs. Aim for one more rep on your last set each time${canEase ? `, or drop to ${easeBack} lbs for two weeks and build back` : ''}.`
          : `Flat for ${Math.round(spanDays / 7)} weeks. Aim for one more rep on your last set each time before adding weight.`
    };
  }
  return {
    ...withTrend,
    status: 'steady',
    tip: 'Holding steady. Give it a couple more sessions before judging.'
  };
}

export const STATUS_LABEL: Record<ProgressStatus, string> = {
  improving: 'Improving',
  steady: 'Steady',
  stalled: 'Stalled',
  slipping: 'Slipping',
  break: 'On a break',
  new: 'Not enough data'
};

export function summaryLine(items: ExerciseProgress[]): string {
  const order: ProgressStatus[] = ['improving', 'steady', 'stalled', 'slipping', 'break', 'new'];
  return order
    .map(s => [s, items.filter(i => i.status === s).length] as const)
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${n} ${STATUS_LABEL[s].toLowerCase()}`)
    .join(' · ');
}

const longDate = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' });
const dayName = (d: DayType) => d.charAt(0) + d.slice(1).toLowerCase();

/**
 * The report as plain text, for the share sheet. Written to be read by a
 * person or pasted into a health or coaching app: no app-specific terms, units
 * on every number, and the method stated so a reader knows what "improving"
 * means here.
 */
export function buildReport(items: ExerciseProgress[], title: string, now = Date.now()): string {
  const lines = [
    `LiftLogic progress — ${title}, ${longDate.format(now)}`,
    `Last 8 weeks: ${summaryLine(items)}.`,
    ''
  ];
  for (const p of items) {
    const head = `${p.exercise.name} (${dayName(p.exercise.dayType)}) — ${STATUS_LABEL[p.status]}`;
    const parts: string[] = [];
    if (p.changePct !== null && p.fromE1rm !== null && p.toE1rm !== null) {
      const sign = p.changePct >= 0 ? '+' : '−';
      parts.push(
        `estimated 1-rep max ${round(p.fromE1rm)} → ${round(p.toE1rm)} lbs (${sign}${Math.abs(p.changePct).toFixed(1)}%) over ${p.points.length} sessions`
      );
    }
    if (p.topSet) {
      parts.push(`best set last time ${p.topSet.weight} lbs × ${p.topSet.reps} (${shortDate.format(p.topSet.dayStart)})`);
    }
    lines.push(`${head}${parts.length ? ': ' + parts.join('; ') : ''}.`);
    lines.push(`  ${p.tip}`);
  }
  lines.push(
    '',
    'Method: each session is reduced to an estimated 1-rep max (Epley formula, typical set); a trend line over the last 8 weeks decides the label. Improving/slipping means at least 0.5% per week up/down.'
  );
  return lines.join('\n');
}

/**
 * One row per session: what a spreadsheet, a coach or a health app can use to
 * make its own judgement. Oldest first.
 */
export function buildProgressCsv(items: ExerciseProgress[], logsFor: (id: string) => WorkoutLog[]): string {
  const rows = [['Date', 'Day', 'Exercise', 'Sets', 'Top set weight (lbs)', 'Top set reps', 'Volume (lbs)', 'Estimated 1-rep max (lbs)']];
  const pad = (n: number) => String(n).padStart(2, '0');
  const out: Array<{ t: number; row: string[] }> = [];
  for (const { exercise } of items) {
    for (const session of groupSessions(logsFor(exercise.id), exercise.id)) {
      const sets = setsOf(session);
      const summary = summarise(session);
      const top = topSetOf(session);
      if (!summary || !top) continue;
      const d = new Date(session.dayStart);
      out.push({
        t: session.dayStart,
        row: [
          `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
          dayName(exercise.dayType),
          exercise.name,
          String(sets.length),
          String(top.weight),
          String(top.reps),
          String(round(sets.reduce((a, s) => a + s.weight * s.reps, 0))),
          String(round(summary.e1rm, 0.5))
        ]
      });
    }
  }
  out.sort((a, b) => a.t - b.t);
  return [...rows, ...out.map(o => o.row)].map(r => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

function csvField(value: string): string {
  // Exercise names are typed by hand; a cell starting = + - @ would run as a
  // formula in a spreadsheet app. Numbers are written by the app and left alone.
  let v = value;
  if (/^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
