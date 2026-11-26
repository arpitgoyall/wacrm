import { describe, it, expect } from 'vitest';
import type { MessageTemplate } from '@/types';
import {
  decodeFrozenParams,
  encodeFrozenParams,
  isBodyVarKey,
  templateExtraSlots,
} from './broadcast-template-slots';

const base = {
  id: 't',
  name: 'demo',
  body_text: 'Hi {{1}}',
} as unknown as MessageTemplate;

describe('templateExtraSlots', () => {
  it('finds a text-header variable and dynamic URL buttons only', () => {
    const slots = templateExtraSlots({
      ...base,
      header_type: 'text',
      header_content: 'Batch for {{1}}',
      buttons: [
        { type: 'QUICK_REPLY', text: 'Yes' },
        { type: 'URL', text: 'Site', url: 'https://a.test/static' },
        { type: 'URL', text: 'Demo', url: 'https://a.test/p?wa={{1}}' },
      ],
    } as unknown as MessageTemplate);
    expect(slots).toEqual({
      headerVar: true,
      buttonSlots: [{ index: 2, text: 'Demo', url: 'https://a.test/p?wa={{1}}' }],
    });
  });

  it('reports nothing for a plain template', () => {
    expect(templateExtraSlots(base)).toEqual({ headerVar: false, buttonSlots: [] });
  });
});

describe('frozen params', () => {
  it('keeps the legacy array when there is only a body', () => {
    expect(encodeFrozenParams({ body: ['Riya'] })).toEqual(['Riya']);
    expect(decodeFrozenParams(['Riya', 5])).toEqual({ body: ['Riya'] });
  });

  it('round-trips header and button values', () => {
    const encoded = encodeFrozenParams({
      body: ['Riya'],
      headerText: 'Dec',
      buttonParams: { 2: 'k7Q2xD' },
    });
    expect(decodeFrozenParams(JSON.parse(JSON.stringify(encoded)))).toEqual({
      body: ['Riya'],
      headerText: 'Dec',
      buttonParams: { 2: 'k7Q2xD' },
    });
  });

  it('tolerates junk', () => {
    expect(decodeFrozenParams(null)).toEqual({ body: [] });
    expect(decodeFrozenParams({ buttonParams: { x: 'a', '1': '' } })).toEqual({ body: [] });
  });
});

describe('isBodyVarKey', () => {
  it('only matches numeric keys', () => {
    expect(isBodyVarKey('1')).toBe(true);
    expect(isBodyVarKey('header_1')).toBe(false);
    expect(isBodyVarKey('button_2')).toBe(false);
  });
});
