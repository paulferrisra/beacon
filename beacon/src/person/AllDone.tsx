import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { FamilyMember } from '../types/family';
import { useTranslation } from '../i18n';
import type { ChorePeriod } from '../api/chore-due';
import { ALL_DONE_EVENT, type AllDoneDetail } from '../hooks/useChores';
import { inkOn, prefersReducedMotion } from '../components/focus/kid-model';
import { playAllDone, type AllDoneSound } from './all-done-sound';
import { nextJoke, type Joke } from './jokes';

/**
 * Fork: a short surprise when someone ticks off the last of the day's, week's or month's chores.
 * The look changes each time, and now and then it's a poo with a fart.
 */
interface Style {
  id: string;
  emoji: string[];
  motion: 'fall' | 'rise' | 'burst';
  sound: AllDoneSound;
  weight: number;
}

// Emoji only from Unicode 10 (2017) or older: the frame's Android 8.1 shows newer ones as boxes.
const STYLES: Style[] = [
  { id: 'stars', emoji: ['\u2B50', '\u{1F31F}', '\u2728'], motion: 'fall', sound: 'sparkle', weight: 2 },
  { id: 'party', emoji: ['\u{1F389}', '\u{1F38A}', '\u{1F388}', '\u{1F381}'], motion: 'burst', sound: 'fanfare', weight: 2 },
  { id: 'rockets', emoji: ['\u{1F680}', '\u{1F4AB}', '\u{1F319}'], motion: 'rise', sound: 'whoosh', weight: 2 },
  { id: 'avatar', emoji: [], motion: 'fall', sound: 'fanfare', weight: 2 },
  { id: 'poo', emoji: ['\u{1F4A9}', '\u{1F4A9}', '\u{1F4A8}'], motion: 'fall', sound: 'fart', weight: 3 },
  { id: 'pets', emoji: ['\u{1F436}', '\u{1F431}', '\u{1F430}', '\u{1F98A}', '\u{1F43C}'], motion: 'fall', sound: 'boing', weight: 2 },
  { id: 'sea', emoji: ['\u{1F420}', '\u{1F419}', '\u{1F42C}', '\u{1F433}', '\u{1F980}'], motion: 'rise', sound: 'bubbles', weight: 2 },
  { id: 'dinosaurs', emoji: ['\u{1F996}', '\u{1F995}', '\u{1F95A}'], motion: 'burst', sound: 'boing', weight: 2 },
  { id: 'unicorns', emoji: ['\u{1F984}', '\u{1F308}', '\u{1F496}'], motion: 'fall', sound: 'sparkle', weight: 2 },
  { id: 'sweets', emoji: ['\u{1F36D}', '\u{1F36C}', '\u{1F369}', '\u{1F366}', '\u{1F370}'], motion: 'fall', sound: 'sparkle', weight: 2 },
  { id: 'trophies', emoji: ['\u{1F3C6}', '\u{1F947}', '\u{1F3C5}', '\u26BD'], motion: 'burst', sound: 'fanfare', weight: 2 },
  { id: 'monkeys', emoji: ['\u{1F648}', '\u{1F649}', '\u{1F64A}', '\u{1F34C}'], motion: 'burst', sound: 'boing', weight: 2 },
  { id: 'giggles', emoji: ['\u{1F602}', '\u{1F923}', '\u{1F92A}', '\u{1F61C}'], motion: 'burst', sound: 'boing', weight: 2 },
  { id: 'aliens', emoji: ['\u{1F47D}', '\u{1F6F8}', '\u{1F47E}', '\u{1F30D}'], motion: 'rise', sound: 'whoosh', weight: 2 },
  { id: 'farm', emoji: ['\u{1F42E}', '\u{1F437}', '\u{1F414}', '\u{1F411}', '\u{1F434}'], motion: 'fall', sound: 'boing', weight: 2 },
  { id: 'fireworks', emoji: ['\u{1F386}', '\u{1F387}', '\u2728', '\u{1F4A5}'], motion: 'burst', sound: 'fanfare', weight: 2 },
  { id: 'pizza', emoji: ['\u{1F355}', '\u{1F354}', '\u{1F35F}', '\u{1F32D}'], motion: 'fall', sound: 'boing', weight: 2 },
  { id: 'music', emoji: ['\u{1F3B8}', '\u{1F941}', '\u{1F3BA}', '\u{1F3B5}', '\u{1F3B6}'], motion: 'burst', sound: 'fanfare', weight: 2 },
  { id: 'hearts', emoji: ['\u2764\uFE0F', '\u{1F49B}', '\u{1F49A}', '\u{1F499}', '\u{1F49C}'], motion: 'rise', sound: 'sparkle', weight: 2 },
  { id: 'bugs', emoji: ['\u{1F41E}', '\u{1F98B}', '\u{1F41D}', '\u{1F41B}', '\u{1F33C}'], motion: 'rise', sound: 'sparkle', weight: 2 },
];

const LAST_KEY = 'beacon_all_done_last';
const JOKES_SEEN_KEY = 'beacon_jokes_seen';
const PIECES = 22;
const SHOW_MS = 5000;

/** A weighted pick that never repeats the last style. */
export function pickStyle(last: string | null, random: () => number = Math.random): Style {
  const options = STYLES.filter((s) => s.id !== last);
  const total = options.reduce((sum, s) => sum + s.weight, 0);
  let roll = random() * total;
  for (const s of options) {
    roll -= s.weight;
    if (roll < 0) return s;
  }
  return options[options.length - 1];
}

const PERIOD_LINE = {
  daily: 'person.allDoneSub',
  weekly: 'person.allDoneWeek',
  monthly: 'person.allDoneMonth',
} as const;

interface Showing {
  member: FamilyMember;
  period: ChorePeriod;
  style: Style;
  key: number;
  /** Kids get a joke, and the card stays until they close it. */
  joke: Joke | null;
}

/** A joke nobody on this screen has had yet (shared, so siblings get different ones). */
function takeJoke(poo: boolean): Joke {
  let seen: string[] = [];
  try { seen = JSON.parse(localStorage.getItem(JOKES_SEEN_KEY) || '[]'); } catch { /* fresh start */ }
  const joke = nextJoke(Array.isArray(seen) ? seen : [], poo);
  const next = [...seen.filter((q) => q !== joke.q), joke.q];
  try { localStorage.setItem(JOKES_SEEN_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  return joke;
}

export function AllDoneHost({ members, sound }: { members: FamilyMember[]; sound: boolean }) {
  const { t } = useTranslation();
  const [showing, setShowing] = useState<Showing | null>(null);
  const [revealed, setRevealed] = useState(false);
  // One celebration per person per day, week and month, so unticking and reticking doesn't repeat it.
  const seen = useRef(new Map<string, string>());
  const membersRef = useRef(members);
  membersRef.current = members;
  const soundRef = useRef(sound);
  soundRef.current = sound;

  useEffect(() => {
    const onAllDone = (e: Event) => {
      const { memberId, period, key } = (e as CustomEvent<AllDoneDetail>).detail;
      if (seen.current.get(`${memberId}:${period}`) === key) return;
      const member = membersRef.current.find((m) => m.id === memberId);
      // Fork: celebrations are for kids only, like the jokes.
      if (!member || member.role !== 'child') return;
      seen.current.set(`${memberId}:${period}`, key);
      let last: string | null = null;
      try { last = localStorage.getItem(LAST_KEY); } catch { /* private mode */ }
      const style = pickStyle(last);
      try { localStorage.setItem(LAST_KEY, style.id); } catch { /* private mode */ }
      const joke = member.role === 'child' ? takeJoke(style.id === 'poo') : null;
      setShowing({ member, period, style, key: Date.now(), joke });
      setRevealed(false);
      if (soundRef.current) playAllDone(style.sound);
    };
    window.addEventListener(ALL_DONE_EVENT, onAllDone);
    return () => window.removeEventListener(ALL_DONE_EVENT, onAllDone);
  }, []);

  const dismiss = useCallback(() => setShowing(null), []);
  useEffect(() => {
    if (!showing || showing.joke) return;
    const timer = window.setTimeout(dismiss, SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [showing, dismiss]);

  if (!showing) return null;
  const { member, period, style, joke } = showing;
  const avatar = member.avatar || member.name.slice(0, 1);
  const emoji = style.id === 'avatar' ? [avatar, '\u{1F49B}', '\u2728'] : style.emoji;
  const still = prefersReducedMotion();

  return (
    <div
      key={showing.key}
      className={`all-done all-done--${style.motion}${still ? ' all-done--still' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={t('person.allDone', { name: member.name })}
      // Grown-ups can tap anywhere; a joke stays until it's closed.
      onClick={joke ? undefined : dismiss}
    >
      {!still && (
        <span className="all-done-pieces" aria-hidden="true">
          {Array.from({ length: PIECES }, (_, i) => (
            <span
              key={i}
              className="all-done-piece"
              style={{
                left: `${(i * 37 + 7) % 96}%`,
                animationDelay: `${((i * 53) % 100) / 100 * 1.4}s`,
                animationDuration: `${2.2 + ((i * 29) % 10) / 10}s`,
                fontSize: `${28 + ((i * 17) % 4) * 10}px`,
                '--spin': `${((i % 2) ? 1 : -1) * (90 + (i * 41) % 270)}deg`,
                '--dx': `${((i * 61) % 200) - 100}px`,
              } as CSSProperties}
            >
              {emoji[i % emoji.length]}
            </span>
          ))}
        </span>
      )}
      <span className={`all-done-card${joke ? ' all-done-card--joke' : ''}`} style={{ '--person-color': member.color, '--person-ink': inkOn(member.color || '#3b82f6') } as CSSProperties}>
        <span className="all-done-avatar" aria-hidden="true">{style.id === 'poo' ? '\u{1F4A9}' : avatar}</span>
        <span className="all-done-title">{t('person.allDone', { name: member.name })}</span>
        {joke ? (
          <>
            <span className="all-done-sub">{t(PERIOD_LINE[period])}</span>
            <span className="all-done-sub">{t('person.jokeIntro')}</span>
            <span className="all-done-joke-q">{joke.q}</span>
            {revealed ? (
              <>
                <span className="all-done-joke-a">{joke.a}</span>
                <button type="button" className="all-done-btn" onClick={dismiss}>{t('common.done')}</button>
              </>
            ) : (
              <button type="button" className="all-done-btn all-done-btn--reveal" onClick={() => setRevealed(true)}>
                {t('person.jokeReveal')}
              </button>
            )}
          </>
        ) : (
          <span className="all-done-sub">{t(style.id === 'poo' ? 'person.allDonePoo' : PERIOD_LINE[period])}</span>
        )}
      </span>
    </div>
  );
}
