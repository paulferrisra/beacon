import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { FamilyMember } from '../types/family';
import { useTranslation } from '../i18n';
import { ALL_DONE_EVENT, type AllDoneDetail } from '../hooks/useChores';
import { prefersReducedMotion } from '../components/focus/kid-model';
import { playAllDone, type AllDoneSound } from './all-done-sound';

/**
 * Fork: a short surprise when someone ticks off the last of today's chores.
 * The look changes each time, and now and then it's a poo with a fart.
 */
interface Style {
  id: string;
  emoji: string[];
  motion: 'fall' | 'rise' | 'burst';
  sound: AllDoneSound;
  weight: number;
}

const STYLES: Style[] = [
  { id: 'stars', emoji: ['⭐', '🌟', '✨'], motion: 'fall', sound: 'sparkle', weight: 3 },
  { id: 'party', emoji: ['🎉', '🥳', '🎊', '🎈'], motion: 'burst', sound: 'fanfare', weight: 3 },
  { id: 'rockets', emoji: ['🚀', '💫', '🌙'], motion: 'rise', sound: 'whoosh', weight: 2 },
  { id: 'avatar', emoji: [], motion: 'fall', sound: 'fanfare', weight: 2 },
  { id: 'poo', emoji: ['💩'], motion: 'fall', sound: 'fart', weight: 1 },
];

const LAST_KEY = 'beacon_all_done_last';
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

interface Showing {
  member: FamilyMember;
  style: Style;
  key: number;
}

export function AllDoneHost({ members, sound }: { members: FamilyMember[]; sound: boolean }) {
  const { t } = useTranslation();
  const [showing, setShowing] = useState<Showing | null>(null);
  // One celebration per person per chore day, so unticking and reticking doesn't repeat it.
  const seen = useRef(new Map<string, string>());
  const membersRef = useRef(members);
  membersRef.current = members;
  const soundRef = useRef(sound);
  soundRef.current = sound;

  useEffect(() => {
    const onAllDone = (e: Event) => {
      const { memberId, day } = (e as CustomEvent<AllDoneDetail>).detail;
      if (seen.current.get(memberId) === day) return;
      const member = membersRef.current.find((m) => m.id === memberId);
      if (!member) return;
      seen.current.set(memberId, day);
      let last: string | null = null;
      try { last = localStorage.getItem(LAST_KEY); } catch { /* private mode */ }
      const style = pickStyle(last);
      try { localStorage.setItem(LAST_KEY, style.id); } catch { /* private mode */ }
      setShowing({ member, style, key: Date.now() });
      if (soundRef.current) playAllDone(style.sound);
    };
    window.addEventListener(ALL_DONE_EVENT, onAllDone);
    return () => window.removeEventListener(ALL_DONE_EVENT, onAllDone);
  }, []);

  const dismiss = useCallback(() => setShowing(null), []);
  useEffect(() => {
    if (!showing) return;
    const timer = window.setTimeout(dismiss, SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [showing, dismiss]);

  if (!showing) return null;
  const { member, style } = showing;
  const avatar = member.avatar || member.name.slice(0, 1);
  const emoji = style.id === 'avatar' ? [avatar, '💛', '✨'] : style.emoji;
  const still = prefersReducedMotion();

  return (
    <button
      key={showing.key}
      type="button"
      className={`all-done all-done--${style.motion}${still ? ' all-done--still' : ''}`}
      onClick={dismiss}
      aria-label={t('person.allDone', { name: member.name })}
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
      <span className="all-done-card" style={{ '--person-color': member.color } as CSSProperties}>
        <span className="all-done-avatar" aria-hidden="true">{style.id === 'poo' ? '💩' : avatar}</span>
        <span className="all-done-title">{t('person.allDone', { name: member.name })}</span>
        <span className="all-done-sub">{t(style.id === 'poo' ? 'person.allDonePoo' : 'person.allDoneSub')}</span>
      </span>
    </button>
  );
}
