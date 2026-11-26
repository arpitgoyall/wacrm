'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Contact, CustomField, MessageTemplate } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ArrowLeft, ArrowRight, Eye, ImageIcon, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  HEADER_VAR_KEY,
  buttonVarKey,
  templateExtraSlots,
} from '@/lib/broadcast-template-slots';
import { resolveMapping } from '@/hooks/use-broadcast-sending';

type VariableType = 'static' | 'field' | 'custom_field' | 'deal' | 'csv_column';

interface VariableMapping {
  type: VariableType;
  value: string;
  fallback?: string;
}

interface Step3Props {
  template: MessageTemplate;
  audience: { type: string; stageIds?: string[]; csvColumns?: string[]; csvContacts?: { columns?: Record<string, string> }[] };
  variables: Record<string, VariableMapping>;
  onUpdate: (variables: Record<string, VariableMapping>) => void;
  /** Media URL for an IMAGE/VIDEO/DOCUMENT header, when the template has one. */
  headerMediaUrl: string;
  onHeaderMediaUrlChange: (url: string) => void;
  onNext: () => void;
  onBack: () => void;
}

const MEDIA_HEADER_TYPES = ['image', 'video', 'document'] as const;
type MediaHeaderType = (typeof MEDIA_HEADER_TYPES)[number];

function isMediaHeaderType(value: unknown): value is MediaHeaderType {
  return MEDIA_HEADER_TYPES.includes(value as MediaHeaderType);
}

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

const contactFields = [
  { value: 'name', labelKey: 'name' },
  { value: 'phone', labelKey: 'phone' },
  { value: 'email', labelKey: 'email' },
];

const SAMPLE_CONTACT: Contact = {
  id: 'sample',
  user_id: '',
  account_id: '',
  name: 'John Doe',
  phone: '+1234567890',
  email: 'john@example.com',
  company: 'Acme Corp',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export function Step3Personalize({
  template,
  audience,
  variables,
  onUpdate,
  headerMediaUrl,
  onHeaderMediaUrlChange,
  onNext,
  onBack,
}: Step3Props) {
  const t = useTranslations('Broadcasts.wizard');
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [loadingFields, setLoadingFields] = useState(true);
  const [firstContact, setFirstContact] = useState<Contact | null>(null);
  const [firstContactCustomValues, setFirstContactCustomValues] = useState<
    Map<string, string>
  >(new Map());
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [firstDeal, setFirstDeal] = useState<Record<string, unknown> | null>(null);

  // Load user's custom fields + a representative contact for the
  // live preview. Fall back to sample data if no contacts exist yet.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const [fieldsRes, contactRes] = await Promise.all([
        supabase.from('custom_fields').select('*').order('field_name'),
        supabase
          .from('contacts')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (cancelled) return;

      setCustomFields(fieldsRes.data ?? []);
      setLoadingFields(false);

      const contact = contactRes.data ?? null;
      setFirstContact(contact);
      if (audience.type === 'stages') {
        const query = supabase.from('deals').select('*').order('created_at', { ascending: false }).limit(1);
        const { data: deal } = await (audience.stageIds?.length ? query.in('stage_id', audience.stageIds) : query).maybeSingle();
        if (!cancelled) setFirstDeal(deal);
      }

      if (contact) {
        const { data: customVals } = await supabase
          .from('contact_custom_values')
          .select('custom_field_id, value')
          .eq('contact_id', contact.id);
        if (!cancelled) {
          const map = new Map<string, string>();
          for (const row of customVals ?? []) {
            map.set(row.custom_field_id, row.value ?? '');
          }
          setFirstContactCustomValues(map);
        }
      }
      setLoadingPreview(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [audience.type, audience.stageIds]);

  const placeholders = useMemo(() => {
    const matches = template.body_text.match(/\{\{(\d+)\}\}/g);
    if (!matches) return [];
    return [...new Set(matches)].sort();
  }, [template.body_text]);

  const extraSlots = useMemo(() => templateExtraSlots(template), [template]);

  /**
   * Every value the user must map: body {{N}}, then the TEXT header's
   * {{1}}, then each dynamic URL button's {{1}} suffix. All share the
   * same mapping card and live in `variables` under their slot key.
   */
  const slots = useMemo<
    { key: string; badge: string; hint?: string }[]
  >(() => {
    const list: { key: string; badge: string; hint?: string }[] =
      placeholders.map((p) => ({
        key: p.replace(/^\{\{|\}\}$/g, ''),
        badge: p,
      }));
    if (extraSlots.headerVar) {
      list.push({
        key: HEADER_VAR_KEY,
        badge: t('personalize.headerVarBadge'),
        hint: template.header_content ?? undefined,
      });
    }
    for (const b of extraSlots.buttonSlots) {
      list.push({
        key: buttonVarKey(b.index),
        badge: t('personalize.buttonVarBadge', { text: b.text }),
        hint: b.url,
      });
    }
    return list;
  }, [placeholders, extraSlots, template.header_content, t]);

  // Templates with an IMAGE/VIDEO/DOCUMENT header need a media URL at
  // send time — Meta requires the media component on every delivery and
  // rejects the broadcast without it. The field is hidden for text-only
  // headers.
  const mediaHeaderType = isMediaHeaderType(template.header_type)
    ? template.header_type
    : null;

  // Seed the field with the template's stored sample URL the first time
  // we land on a media-header template, so the common "reuse the
  // approved media" case needs no typing. Only seeds when empty to avoid
  // clobbering a URL the user already edited.
  useEffect(() => {
    if (mediaHeaderType && !headerMediaUrl && template.header_media_url) {
      onHeaderMediaUrlChange(template.header_media_url);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaHeaderType, template.header_media_url]);

  const headerMediaError = useMemo<'missing' | 'invalid' | null>(() => {
    if (!mediaHeaderType) return null;
    const value = headerMediaUrl.trim();
    if (!value) return 'missing';
    if (!isValidHttpUrl(value)) return 'invalid';
    return null;
  }, [mediaHeaderType, headerMediaUrl]);

  /**
   * A placeholder is "unmapped" if the user hasn't picked either a
   * static value or a field/custom-field source. Blocks Next until
   * every placeholder has something — otherwise the broadcast would
   * ship with empty strings and confuse recipients.
   */
  const unmappedKeys = useMemo(() => {
    const missing: string[] = [];
    for (const { key, badge } of slots) {
      const mapping = variables[key];
      if (!mapping || !mapping.value?.trim()) {
        missing.push(badge);
      } else if ((audience.type === 'csv' && mapping.type !== 'static' && mapping.type !== 'csv_column') ||
        (audience.type !== 'csv' && mapping.type === 'csv_column') ||
        (audience.type !== 'stages' && mapping.type === 'deal') ||
        (mapping.type === 'csv_column' && !audience.csvColumns?.includes(mapping.value))) {
        missing.push(badge);
      }
    }
    return missing;
  }, [slots, variables, audience.type, audience.csvColumns]);

  function updateVariable(key: string, patch: Partial<VariableMapping>) {
    const current = variables[key] ?? { type: 'static' as VariableType, value: '' };
    onUpdate({
      ...variables,
      [key]: { ...current, ...patch },
    });
  }

  /**
   * Substitute placeholders using the first real contact where
   * possible. Placeholders keyed by "{{N}}" map to variable key "N".
   */
  const preview = useMemo(() => {
    const contact = firstContact ?? SAMPLE_CONTACT;
    const customValues = firstContact
      ? firstContactCustomValues
      : new Map<string, string>();

    const valueFor = (key: string): string => {
      const mapping = variables[key];
      if (!mapping || !mapping.value) return '';
      return resolveMapping(
        mapping,
        contact,
        customValues,
        firstDeal ?? undefined,
        audience.csvContacts?.[0]?.columns
      );
    };

    let body = template.body_text;
    for (const placeholder of placeholders) {
      const key = placeholder.replace(/^\{\{|\}\}$/g, '');
      body = body.replaceAll(placeholder, valueFor(key) || placeholder);
    }

    const header =
      template.header_type === 'text' && template.header_content
        ? extraSlots.headerVar
          ? template.header_content.replace(
              /\{\{1\}\}/g,
              valueFor(HEADER_VAR_KEY) || '{{1}}'
            )
          : template.header_content
        : null;

    const buttons = extraSlots.buttonSlots.map((b) => ({
      text: b.text,
      url: b.url.replace(/\{\{1\}\}/g, valueFor(buttonVarKey(b.index)) || '{{1}}'),
    }));

    return { header, body, buttons };
  }, [
    template.body_text,
    template.header_type,
    template.header_content,
    extraSlots,
    variables,
    placeholders,
    firstContact,
    firstContactCustomValues,
    firstDeal,
    audience.csvContacts,
  ]);

  const previewLabel = firstContact
    ? firstContact.name || firstContact.phone
    : t('personalize.previewSample');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{t('personalize.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('personalize.subtitle')}
        </p>
      </div>

      {mediaHeaderType && (
        <div className="rounded-xl border border-border bg-card/50 p-4">
          <div className="mb-3 flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-primary" />
            <p className="text-sm font-medium text-foreground">{t('personalize.headerImage')}</p>
            <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium uppercase text-primary">
              {mediaHeaderType}
            </span>
          </div>
          <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
            {t('personalize.imageUrl')}
          </label>
          <Input
            type="url"
            value={headerMediaUrl}
            onChange={(e) => onHeaderMediaUrlChange(e.target.value)}
            placeholder={t('personalize.imageUrlPlaceholder')}
            className="border-border bg-muted text-foreground placeholder:text-muted-foreground"
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t('personalize.headerImageDesc')}
          </p>
          {mediaHeaderType === 'image' &&
            headerMediaError === null &&
            headerMediaUrl.trim() && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={headerMediaUrl.trim()}
                alt="Header preview"
                className="mt-3 max-h-40 rounded-lg border border-border object-contain"
              />
            )}
          {headerMediaError && (
            <p className="mt-1.5 text-xs text-amber-300">
              {headerMediaError === 'missing'
                ? 'A media URL is required to send this template.'
                : 'Enter a valid http(s) URL.'}
            </p>
          )}
        </div>
      )}

      {slots.length === 0 && !mediaHeaderType ? (
        <div className="rounded-xl border border-border bg-card/50 p-6 text-center">
          <p className="text-sm text-muted-foreground">
            {t('personalize.noPreview')}
          </p>
        </div>
      ) : slots.length === 0 ? null : (
        <div className="space-y-4">
          {slots.map(({ key, badge, hint }) => {
            const mapping = variables[key] ?? { type: 'static', value: '' };

            return (
              <div
                key={key}
                className="rounded-xl border border-border bg-card/50 p-4"
              >
                <div className="mb-3 flex min-w-0 flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-mono font-medium text-primary">
                    {badge}
                  </span>
                  {hint && (
                    <span className="min-w-0 truncate text-xs text-muted-foreground" title={hint}>
                      {hint}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                      {t('personalize.type')}
                    </label>
                    <Select
                      value={mapping.type}
                      onValueChange={(val) =>
                        updateVariable(key, {
                          type: val as VariableType,
                          value: '',
                        })
                      }
                    >
                      <SelectTrigger className="w-full border-border bg-muted text-foreground">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-border bg-popover">
                        <SelectItem value="static">{t('personalize.typeStatic')}</SelectItem>
                        {audience.type !== 'csv' && <SelectItem value="field">{t('personalize.typeContact')}</SelectItem>}
                        {audience.type !== 'csv' && <SelectItem value="custom_field">{t('personalize.typeCustom')}</SelectItem>}
                        {audience.type === 'stages' && <SelectItem value="deal">Deal field</SelectItem>}
                        {audience.type === 'csv' && <SelectItem value="csv_column">Sheet column</SelectItem>}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                      {mapping.type === 'static' ? t('personalize.staticValue') : t('personalize.contactField')}
                    </label>
                    {mapping.type === 'static' ? (
                      <Input
                        value={mapping.value}
                        onChange={(e) =>
                          updateVariable(key, { value: e.target.value })
                        }
                        placeholder="Enter value..."
                        className="border-border bg-muted text-foreground placeholder:text-muted-foreground"
                      />
                    ) : mapping.type === 'field' ? (
                      <Select
                        value={mapping.value || undefined}
                        onValueChange={(val) =>
                          updateVariable(key, { value: val || '' })
                        }
                      >
                        <SelectTrigger className="w-full border-border bg-muted text-foreground">
                          <SelectValue placeholder={t('personalize.selectContactField')} />
                        </SelectTrigger>
                        <SelectContent className="border-border bg-popover">
                          {contactFields.map((field) => (
                            <SelectItem key={field.value} value={field.value}>
                              {t(`personalize.fieldMap.${field.labelKey}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : mapping.type === 'deal' || mapping.type === 'csv_column' ? (
                      <Select value={mapping.value || undefined} onValueChange={(val) => updateVariable(key, { value: val || '' })}>
                        <SelectTrigger className="w-full border-border bg-muted text-foreground"><SelectValue placeholder="Select field" /></SelectTrigger>
                        <SelectContent className="border-border bg-popover">
                          {(mapping.type === 'deal' ? ['title', 'value', 'currency', 'status', 'expected_close_date', 'notes'] : audience.csvColumns ?? []).map((field) => <SelectItem key={field} value={field}>{field}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Select
                        value={mapping.value || undefined}
                        onValueChange={(val) =>
                          updateVariable(key, { value: val || '' })
                        }
                      >
                        <SelectTrigger className="w-full border-border bg-muted text-foreground">
                          <SelectValue
                            placeholder={
                              loadingFields
                                ? 'Loading…'
                                : customFields.length === 0
                                  ? 'No custom fields'
                                  : 'Select custom field…'
                            }
                          />
                        </SelectTrigger>
                        <SelectContent className="border-border bg-popover">
                          {customFields.map((f) => (
                            <SelectItem key={f.id} value={f.id}>
                              {f.field_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
                {mapping.type !== 'static' && (
                  <div className="mt-3">
                    <label className="mb-1.5 block text-xs font-medium text-muted-foreground" htmlFor={`fallback-${key}`}>
                      Fallback value
                    </label>
                    <Input
                      id={`fallback-${key}`}
                      value={mapping.fallback ?? ''}
                      onChange={(e) => updateVariable(key, { fallback: e.target.value })}
                      placeholder="Used when this field is empty"
                      className="border-border bg-muted text-foreground placeholder:text-muted-foreground"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Live Preview — rendered as a WhatsApp-style bubble so the user
          sees approximately what the recipient will see. */}
      <div className="rounded-xl border border-border bg-card/50 p-4">
        <div className="mb-3 flex items-center gap-2">
          <Eye className="h-4 w-4 text-primary" />
          <p className="text-sm font-medium text-foreground">{t('personalize.preview')}</p>
          <span className="text-xs text-muted-foreground">({previewLabel})</span>
          {loadingPreview && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          )}
        </div>
        <div className="rounded-lg bg-[#0e1a12] p-3">
          <div className="ml-auto max-w-[85%] rounded-lg bg-primary/30 px-3 py-2 shadow-sm">
            {preview.header && (
              <p className="mb-1 text-sm font-semibold text-primary">
                {preview.header}
              </p>
            )}
            <p className="whitespace-pre-wrap text-sm text-primary">
              {preview.body}
            </p>
            {preview.buttons.map((b) => (
              <p
                key={b.text + b.url}
                className="mt-2 border-t border-primary/20 pt-2 text-xs break-all text-primary/80"
              >
                <span className="font-medium">{b.text}</span> → {b.url}
              </p>
            ))}
          </div>
        </div>
      </div>

      {unmappedKeys.length > 0 && (
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          Map every placeholder before continuing — still missing{' '}
          <span className="font-mono font-semibold">
            {unmappedKeys.join(', ')}
          </span>
          . Otherwise those placeholders will ship to Meta as empty strings.
        </div>
      )}

      <div className="flex items-center justify-between border-t border-border pt-4">
        <Button
          variant="outline"
          onClick={onBack}
          className="border-border text-muted-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('back')}
        </Button>
        <Button
          onClick={onNext}
          disabled={unmappedKeys.length > 0 || headerMediaError !== null}
          className="bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {t('next')}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
