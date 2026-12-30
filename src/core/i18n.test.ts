import { describe, expect, it } from 'vitest';
import {
  buildClipboardShareText,
  buildShareIntentUrl,
  buildShareMessage,
  loadLanguage,
  localizeIssue,
  localizeWarningReason,
  saveLanguage,
} from './i18n';
import { STAGE_1 } from './stages';
import type { StorageLike } from './storage';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('JP/EN localization and SNS share intent builders', () => {
  it('persists language preference and falls back to browser locale', () => {
    const store = createMemoryStorage();
    expect(loadLanguage(store, 'ja-JP')).toBe('ja');
    expect(loadLanguage(store, 'en-US')).toBe('en');

    saveLanguage('en', store);
    expect(loadLanguage(store, 'ja-JP')).toBe('en');

    saveLanguage('ja', store);
    expect(loadLanguage(store, 'en-US')).toBe('ja');
  });

  it('builds valid JP and EN share messages and intent URLs for X, Bluesky, Threads, and LINE', () => {
    const url = 'https://example.com/plug-em-all/';

    const jaPayload = {
      stage: STAGE_1,
      clearTimeMs: 5930,
      rank: 'S' as const,
      moveCount: 5,
      isNewBest: true,
      lang: 'ja' as const,
      gameUrl: url,
    };
    const jaMsg = buildShareMessage(jaPayload);
    expect(jaMsg).toContain('はじまりのタップ');
    expect(jaMsg).toContain('00:05.93');
    expect(jaMsg).toContain('5手');
    expect(jaMsg).toContain('#PlugEmAll');

    const xUrl = new URL(buildShareIntentUrl('x', jaPayload));
    expect(xUrl.origin).toBe('https://twitter.com');
    expect(xUrl.searchParams.get('url')).toBe(url);
    expect(xUrl.searchParams.get('text')).toContain('00:05.93');
    expect(xUrl.searchParams.get('text')).not.toContain('@plug_em_all');

    const bskyUrl = new URL(buildShareIntentUrl('bluesky', jaPayload));
    expect(bskyUrl.origin).toBe('https://bsky.app');
    expect(bskyUrl.searchParams.get('text')).toContain(url);
    expect(bskyUrl.searchParams.get('text')).not.toContain('@plug-em-all.bsky.social');

    const threadsUrl = new URL(buildShareIntentUrl('threads', jaPayload));
    expect(threadsUrl.origin).toBe('https://www.threads.net');
    expect(threadsUrl.searchParams.get('text')).toContain(url);

    const lineUrl = new URL(buildShareIntentUrl('line', jaPayload));
    expect(lineUrl.origin).toBe('https://line.me');
    expect(lineUrl.searchParams.get('text')).toContain(url);

    const enPayload = { ...jaPayload, lang: 'en' as const, isNewBest: false };
    const enClip = buildClipboardShareText(enPayload);
    expect(enClip).toContain('Hello, Outlet!');
    expect(enClip).toContain('Rank S');
    expect(enClip).toContain('5 moves');
    expect(enClip).toContain(url);

    const randomJaMsg = buildShareMessage({
      ...jaPayload,
      stage: {
        ...STAGE_1,
        id: 'random-bvt3rd',
        number: 0,
        title: 'ランダム #bvt3rd',
        titleEn: 'Random #bvt3rd',
        difficultyLabelJa: '難易度: ★★★★☆',
        difficultyLabelEn: 'Difficulty: ★★★★☆',
      },
    });
    expect(randomJaMsg).toContain('「ランダム #bvt3rd 」を');
    expect(randomJaMsg).toContain('\n難易度: ★★★★☆\n');
  });

  it('translates Japanese warning reasons cleanly in EN mode', () => {
    expect(localizeWarningReason('USB-Aの裏表が穴と逆です！タップで回転してください', 'en')).toContain(
      'USB-A is upside down'
    );
    expect(localizeWarningReason('机の天板に干渉しています', 'en')).toContain('desk surface');
    expect(localizeWarningReason('主電源スイッチに干渉しています', 'ja')).toBe(
      '主電源スイッチに干渉しています'
    );
  });

  it('localizes only built-in switch IDs as power switches and preserves custom obstacle labels', () => {
    expect(localizeIssue('obstacle_collision', 'power-switch', 'カスタム', 'ja')).toBe(
      'スイッチに干渉しています'
    );
    expect(localizeIssue('obstacle_collision', 'center-switch', 'Custom', 'en')).toBe(
      'Colliding with the power switch!'
    );
    expect(localizeIssue('obstacle_collision', 'cube-switch', 'Custom', 'en')).toBe(
      'Colliding with the power switch!'
    );
    expect(localizeIssue('obstacle_collision', 'switch-window', '小窓', 'ja')).toBe(
      '小窓に干渉しています'
    );
    expect(localizeIssue('obstacle_collision', 'custom-zone', '干渉ゾーン', 'ja')).toBe(
      '干渉ゾーンに干渉しています'
    );
    expect(localizeIssue('obstacle_collision', 'switch-window', 'Switch Window', 'en')).toBe(
      'Colliding with an obstacle!'
    );
  });
});
