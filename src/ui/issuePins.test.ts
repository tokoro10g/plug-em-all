import { describe, expect, it } from 'vitest';
import { formatIssuePinLabel } from './issuePins';

describe('formatIssuePinLabel', () => {
  it('maps every typed IssueCode to a crisp short label in JP and EN', () => {
    expect(formatIssuePinLabel('no_ground_hole', undefined, 'ja')).toBe('アース穴なし');
    expect(formatIssuePinLabel('no_ground_hole', undefined, 'en')).toBe('No Ground');
    expect(formatIssuePinLabel('wrong_orientation_3p', undefined, 'ja')).toBe('向き違い');
    expect(formatIssuePinLabel('wrong_orientation_usb_a', undefined, 'ja')).toBe('USB裏表');
    expect(formatIssuePinLabel('wrong_orientation_plug', undefined, 'en')).toBe('Rotate');
    expect(formatIssuePinLabel('wrong_port', undefined, 'en')).toBe('Wrong Port');
    expect(formatIssuePinLabel('obstacle_collision', 'center-switch', 'ja')).toBe('スイッチ干渉');
    expect(formatIssuePinLabel('obstacle_collision', 'switch-window', 'en')).toBe('Blocked!');
    expect(formatIssuePinLabel('obstacle_collision', '__desk-surface__', 'ja')).toBe('机と干渉');
    expect(formatIssuePinLabel('obstacle_collision', '__strip-body__', 'ja')).toBe('タップ干渉');
    expect(formatIssuePinLabel('entity_overlap', undefined, 'ja')).toBe('隣と干渉');
  });
});
