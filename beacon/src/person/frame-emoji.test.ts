import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emojiTheFrameCantDraw, frameCanDraw } from './frame-emoji';
import { AVATAR_CATEGORIES } from '../types/family';
import { KID_AVATARS, KID_TASK_EMOJIS } from '../components/focus/kid-model';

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
    };
    for (const [name, list] of Object.entries(lists)) {
      expect(list.filter((e) => !frameCanDraw(e)), name).toEqual([]);
      expect(new Set(list).size, name).toBe(list.length);
    }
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
      return emojiTheFrameCantDraw(src).map((e) => `${f}: ${e}`);
    });
    expect(files.length).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
});
