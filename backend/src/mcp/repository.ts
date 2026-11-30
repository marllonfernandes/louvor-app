import { ChurchSettings } from './types.js';

export type CollectionName =
  | 'events'
  | 'songs'
  | 'adoption_songs'
  | 'users'
  | 'teams'
  | 'notices'
  | 'notifications';

export interface StoreStatus {
  mode: 'firestore' | 'local' | 'memory';
  projectId: string;
  databaseId: string;
  localDbPath: string;
  fallbackReason?: string;
}

export interface LouvorRepository {
  listCollection<T extends { id: string }>(col: CollectionName): Promise<T[]>;
  getDoc<T extends { id: string }>(col: CollectionName, id: string): Promise<T | null>;
  saveDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T>;
  replaceDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T>;
  deleteDoc(col: CollectionName, id: string): Promise<boolean>;
  getSettings(): Promise<ChurchSettings>;
  updateSettings(partial: Partial<ChurchSettings>): Promise<ChurchSettings>;
}

export function cleanUndefined<T>(obj: T): T {
  if (obj === null || obj === undefined || typeof obj !== 'object') {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanUndefined(item)) as unknown as T;
  }
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v !== undefined) {
      cleaned[k] = cleanUndefined(v);
    }
  }
  return cleaned as T;
}
