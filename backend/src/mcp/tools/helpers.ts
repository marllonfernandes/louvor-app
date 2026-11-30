import crypto from 'node:crypto';
import { z } from 'zod';

export function jsonResult(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function errorResult(message: string) {
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: message,
      },
    ],
  };
}

export function genId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

export function mergeDefined<T extends object>(base: T, updates: Partial<T>): T {
  const result = { ...base };
  for (const [key, value] of Object.entries(updates)) {
    if (value !== undefined) {
      (result as Record<string, unknown>)[key] = value;
    }
  }
  return result;
}

export const eventTypeEnum = z.enum([
  'culto',
  'ensaio',
  'congresso',
  'especial',
  'jovens',
  'ceia',
  'batismo',
  'outro',
]);

export const confirmationStatusEnum = z.enum(['accepted', 'declined', 'pending']);

export const songCategoryEnum = z.enum([
  'Adoração',
  'Celebração',
  'Ministração',
  'Abertura',
  'Santa Ceia',
  'Geral',
]);

export const noticeCategoryEnum = z.enum(['geral', 'ensaio', 'urgente', 'evento', 'escala']);

export const eventSongItemSchema = z.object({
  songId: z.string(),
  block: z.string().optional(),
  ministerName: z.string().optional(),
  ministerAction: z.enum(['canta', 'ministra']).optional(),
  ministers: z
    .array(
      z.object({
        name: z.string(),
        action: z.enum(['canta', 'ministra']).optional(),
      })
    )
    .optional(),
  isHarpa: z.boolean().optional(),
  harpaNumber: z.string().optional(),
  harpaTitle: z.string().optional(),
  harpaKey: z.string().optional(),
});
