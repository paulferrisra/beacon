import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUNDLED_EMOJI, emojiTheFrameCantDraw, frameCanDraw } from './frame-emoji';
import { AVATAR_CATEGORIES } from '../types/family';
import { KID_AVATARS, KID_TASK_EMOJIS } from '../components/focus/kid-model';
import { REWARD_EMOJIS } from '../rewards/model';

describe('frameCanDraw', () => {
  it('accepts Emoji 5.0 and older', () => {
    for (const e of ['👩', '🐨', '🦁', '🧙', '🧦', '👩‍🚀', '👱‍♀️', '✨', '☀️', '🦖']) {
      expect(frameCanDraw(e), e).toBe(true);
    }
  });

  it('rejects newer emoji, hair styles and 🧑 sequences', () => {
    for (const e of ['🧑‍🦰', '👩‍🦰', '🦸', '🥷', '🪐', '🧹', '🪥', '🩳', '🧁', '🧑‍🚀']) {
      expect(frameCanDraw(e), e).toBe(false);
    }
  });
});

describe('emoji Beacon offers', () => {
  it('pickers only offer emoji the frame can draw, each once', () => {
    const lists = {
      avatars: AVATAR_CATEGORIES.flatMap((c) => c.emojis),
      kidAvatars: KID_AVATARS,
      kidTasks: KID_TASK_EMOJIS,
      rewards: REWARD_EMOJIS,
    };
    for (const [name, list] of Object.entries(lists)) {
      const bundled = name === 'kidTasks' ? BUNDLED_EMOJI : [];
      expect(list.filter((e) => !frameCanDraw(e) && !bundled.includes(e)), name).toEqual([]);
      expect(new Set(list).size, name).toBe(list.length);
    }
  });

  it('the bundled font covers exactly the bundled emoji', () => {
    const css = readFileSync('src/styles/chore-emoji.css', 'utf8');
    const ranges = (css.match(/unicode-range:([^;]+);/)?.[1] ?? '').split(',').map((r) => r.trim().slice(2).split('-'));
    const covered = ranges.flatMap(([from, to = from]) => {
      const start = parseInt(from, 16);
      return Array.from({ length: parseInt(to, 16) - start + 1 }, (_, i) => String.fromCodePoint(start + i));
    });
    expect(covered.sort()).toEqual([...BUNDLED_EMOJI].sort());
  });

  it('no source file uses an emoji the frame cannot draw', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(p);
      }
    };
    walk('src');
    const bad = files.flatMap((f) => {
      const src = readFileSync(f, 'utf8').replace(/\\u\{([0-9a-fA-F]+)\}/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
      const bundled = /(kid-model|frame-emoji)\.ts$/.test(f) ? BUNDLED_EMOJI : [];
      return emojiTheFrameCantDraw(src).filter((e) => !bundled.includes(e)).map((e) => `${f}: ${e}`);
    });
    expect(files.length).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
});
