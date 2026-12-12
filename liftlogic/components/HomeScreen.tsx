import React from 'react';
import { DayType } from '../types';
import { BookOpen, ChartNoAxesCombined, Dumbbell, ChevronRight, House, LockKeyhole, Sun, Moon, Sunrise, Check } from 'lucide-react';
import { daysAgoLabel, partOfDay } from '../utils/date';

interface HomeScreenProps {
  /** When each day was last trained, by day type. Null if never. */
  lastTrained: Partial<Record<DayType, number | null>>;
  /** Days whose whole running order is logged today. */
  finishedToday?: DayType[];
  /** Sets logged and weight moved over the last seven days. */
  week: { sets: number; volume: number; days: number };
  onPick: (day: DayType) => void;
  onJournal: () => void;
  onExercises: () => void;
  onProgress: () => void;
  onLogout: () => void;
}

const DAYS: Array<{ day: DayType; title: string; muscles: string }> = [
  { day: 'PUSH', title: 'Push', muscles: 'Chest · Shoulders · Triceps' },
  { day: 'PULL', title: 'Pull', muscles: 'Back · Biceps' },
  { day: 'LEGS', title: 'Legs', muscles: 'Quads · Hamstrings · Calves' }
];

/** Untrained this long, a day has dropped out of the rotation. */
const ROTATION_MS = 30 * 86400000;

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'long', month: 'long', day: 'numeric'
});

/**
 * The front door. It greets you, says what day it is, and asks the one
 * question it exists to ask — with enough about each answer that you can
 * decide without opening anything.
 */
export const HomeScreen: React.FC<HomeScreenProps> = ({
  lastTrained, finishedToday = [], week, onPick, onJournal, onExercises, onProgress, onLogout
}) => {
  // Home Screen apps often return from suspension without a reload.
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    const refresh = () => { if (!document.hidden) setNow(Date.now()); };
    document.addEventListener('visibilitychange', refresh);
    const hour = new Date(now);
    hour.setHours(hour.getHours() + 1, 0, 0, 0);
    const tick = window.setTimeout(refresh, Math.max(1, hour.getTime() - now));
    return () => {
      window.clearTimeout(tick);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [now]);
  // The day you have rested longest is usually the one to do, so it is the
  // one the screen leans on — among the days you are actually doing. A day
  // left alone for a month (Legs, for months on end) is not in the rotation,
  // and suggesting it every single time made the hint useless. With nothing
  // trained recently, every day is fair game again.
  const inRotation = DAYS.filter(d => {
    const last = lastTrained[d.day];
    return !!last && now - last < ROTATION_MS;
  });
  const suggested = (inRotation.length > 0 ? inRotation : DAYS).reduce((longest, d) => {
    const a = lastTrained[d.day];
    const b = lastTrained[longest.day];
    if (!a) return d; // never trained wins outright
    if (!b) return longest;
    return a < b ? d : longest;
  }).day;

  const phase = partOfDay(now);
  const Light = phase === 'morning' ? Sunrise : phase === 'afternoon' ? Sun : Moon;
  const hasHistory = Object.values(lastTrained).some(Boolean);
  const metrics = [
    { value: week.days, label: week.days === 1 ? 'day trained' : 'days trained' },
    { value: week.sets, label: week.sets === 1 ? 'set logged' : 'sets logged' },
    { value: week.volume >= 1000 ? Math.round(week.volume / 1000) + 'k' : Math.round(week.volume), label: 'lbs lifted' }
  ];
  return (
    <main className="summit">
      <header className="landscape">
        <img key={phase} src={`/${phase}.webp`} alt="" fetchPriority="high" />
        <div className="dateline">
          <Light size={17} className="text-ember" />
          <time>{dateFormatter.format(now)}</time>
          <button className="btn-quiet" aria-label="Lock" onClick={onLogout}>
            <LockKeyhole size={17} strokeWidth={1.7} />
          </button>
        </div>
        <h1 className="display">
          <span className="sr-only">Good {phase}.</span>
          <span aria-hidden="true">Good <i>{phase}</i><b>.</b></span>
        </h1>
      </header>
      <section className="week" aria-label="Last 7 days">
        <h2>Last 7 days</h2>
        {week.sets === 0 ? (
          <p>Nothing logged this week yet — pick a day and start it off.</p>
        ) : (
          <div className="metrics">
            {metrics.map(({ value, label }) => (
              <div key={label}>
                <span className="display">{value}</span>{' '}
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      <nav aria-label="Workouts" className="workouts">
        {DAYS.map(({ day, title, muscles }) => {
          const last = lastTrained[day];
          const done = finishedToday.includes(day);
          const showHint = day === suggested && !done;
          const stamp = done ? 'done today' : last ? daysAgoLabel(last, now) : 'never';
          return (
            <button
              key={day}
              onClick={() => onPick(day)}
              className={`split panel ${done ? 'done' : day === suggested ? 'next' : ''}`}
            >
              <span className="details">
                <span className="split-head">
                  <span className="display">{title}</span>
                  <span className="stamp">{done && <Check size={15} />} {stamp}</span>
                </span>
                <span className="muscles">{muscles}</span>
                {showHint && (
                  <span className="reason">
                    <span aria-hidden="true">✦</span>
                    <span>{hasHistory ? 'rested longest' : 'Suggested'}</span>
                  </span>
                )}
              </span>
              <ChevronRight size={19} strokeWidth={1.8} />
            </button>
          );
        })}
      </nav>
      <nav className="quick" aria-label="Main">
        <span aria-current="page"><House size={22} />Home</span>
        {[
          { label: 'Journal', Icon: BookOpen, run: onJournal },
          { label: 'Progress', Icon: ChartNoAxesCombined, run: onProgress },
          { label: 'Exercises', Icon: Dumbbell, run: onExercises }
        ].map(({ label, Icon, run }) => (
          <button key={label} onClick={run}>
            <Icon size={22} />{label}
          </button>
        ))}
      </nav>
    </main>
  );
};
