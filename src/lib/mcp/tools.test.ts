import { describe, it, expect } from 'vitest';
import { toApiMessageBody } from './tools';

describe('toApiMessageBody', () => {
  it('passes non-template sends through untouched', () => {
    expect(toApiMessageBody({ to: '+911', type: 'text', text: 'hi' })).toEqual({
      to: '+911',
      type: 'text',
      text: 'hi',
    });
  });

  it('keeps the positional array when only body params are given', () => {
    expect(
      toApiMessageBody({
        to: '+911',
        type: 'template',
        template: { name: 'demo', language: 'en', params: ['Riya'] },
      })
    ).toEqual({
      to: '+911',
      type: 'template',
      template: { name: 'demo', language: 'en', params: ['Riya'] },
    });
  });

  it('switches to structured params when buttons or headers are given', () => {
    expect(
      toApiMessageBody({
        to: '+911',
        type: 'template',
        template: {
          name: 'demo',
          language: 'en',
          params: ['Riya'],
          header_text: 'Dec batch',
          header_media_url: 'https://x.test/a.jpg',
          buttons: { '2': 'k7Q2xD' },
        },
      })
    ).toEqual({
      to: '+911',
      type: 'template',
      template: {
        name: 'demo',
        language: 'en',
        params: {
          body: ['Riya'],
          headerText: 'Dec batch',
          headerMediaUrl: 'https://x.test/a.jpg',
          buttonParams: { '2': 'k7Q2xD' },
        },
      },
    });
  });

  it('sends buttons alone without an empty body array', () => {
    const out = toApiMessageBody({
      to: '+911',
      type: 'template',
      template: { name: 'demo', language: 'en', buttons: { '0': 'abc' } },
    });
    expect(out.template?.params).toEqual({ buttonParams: { '0': 'abc' } });
  });
});
