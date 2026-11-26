/**
 * Header and button variables for broadcast templates.
 *
 * Body placeholders are mapped under their number ("1", "2", …). The
 * extra slots live in the same `variables` record under prefixed keys so
 * the wizard state, draft save and send path stay one object:
 *   - `header_1`   → TEXT header `{{1}}`
 *   - `button_<i>` → dynamic URL button at template position i
 *
 * Per-recipient values are frozen into `broadcast_recipients.
 * template_params` (jsonb). Body-only broadcasts keep the original
 * string-array shape; once a header/button value exists the column holds
 * `{ body, headerText?, buttonParams? }`. {@link decodeFrozenParams}
 * reads both, so older rows and resumes keep working.
 */

import type { MessageTemplate } from '@/types';
import { extractVariableIndices } from '@/lib/whatsapp/template-validators';

export const HEADER_VAR_KEY = 'header_1';
export const buttonVarKey = (index: number) => `button_${index}`;

export interface ButtonSlot {
  index: number;
  text: string;
  url: string;
}

export interface TemplateExtraSlots {
  /** TEXT header contains `{{1}}`. */
  headerVar: boolean;
  /** URL buttons whose URL contains `{{1}}`. */
  buttonSlots: ButtonSlot[];
}

export function templateExtraSlots(template: MessageTemplate): TemplateExtraSlots {
  const headerVar =
    template.header_type === 'text' &&
    !!template.header_content &&
    extractVariableIndices(template.header_content).length > 0;
  const buttonSlots: ButtonSlot[] = [];
  (template.buttons ?? []).forEach((b, index) => {
    if (b.type === 'URL' && b.url && extractVariableIndices(b.url).length > 0) {
      buttonSlots.push({ index, text: b.text, url: b.url });
    }
  });
  return { headerVar, buttonSlots };
}

/** True for a body placeholder key ("1", "2", …). */
export function isBodyVarKey(key: string): boolean {
  return /^\d+$/.test(key);
}

export interface FrozenTemplateParams {
  body: string[];
  headerText?: string;
  buttonParams?: Record<number, string>;
}

/** Shape stored in template_params: array when body-only, object otherwise. */
export function encodeFrozenParams(
  params: FrozenTemplateParams
): string[] | FrozenTemplateParams {
  const hasButtons =
    !!params.buttonParams && Object.keys(params.buttonParams).length > 0;
  if (!params.headerText && !hasButtons) return params.body;
  return {
    body: params.body,
    ...(params.headerText ? { headerText: params.headerText } : {}),
    ...(hasButtons ? { buttonParams: params.buttonParams } : {}),
  };
}

export function decodeFrozenParams(raw: unknown): FrozenTemplateParams {
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string') : [];
  if (Array.isArray(raw)) return { body: strings(raw) };
  if (!raw || typeof raw !== 'object') return { body: [] };

  const obj = raw as Record<string, unknown>;
  const out: FrozenTemplateParams = { body: strings(obj.body) };
  if (typeof obj.headerText === 'string' && obj.headerText.trim()) {
    out.headerText = obj.headerText;
  }
  if (obj.buttonParams && typeof obj.buttonParams === 'object') {
    const buttons: Record<number, string> = {};
    for (const [k, v] of Object.entries(obj.buttonParams as Record<string, unknown>)) {
      if (/^\d+$/.test(k) && typeof v === 'string' && v.trim()) buttons[Number(k)] = v;
    }
    if (Object.keys(buttons).length > 0) out.buttonParams = buttons;
  }
  return out;
}
