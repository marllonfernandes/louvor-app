import { ChurchSettings, LocalDatabaseSnapshot } from '../types.js';
import { DEFAULT_LOCAL_SEED } from '../seedData.js';
import { cleanUndefined, CollectionName, LouvorRepository } from '../repository.js';

export class InMemoryRepository implements LouvorRepository {
  private data: LocalDatabaseSnapshot;

  constructor(seed: LocalDatabaseSnapshot = DEFAULT_LOCAL_SEED) {
    this.data = structuredClone(seed);
  }

  async listCollection<T extends { id: string }>(col: CollectionName): Promise<T[]> {
    return structuredClone(this.data[col] as unknown as T[]);
  }

  async getDoc<T extends { id: string }>(col: CollectionName, id: string): Promise<T | null> {
    const list = this.data[col] as unknown as T[];
    const found = list.find((item) => item.id === id);
    return found ? structuredClone(found) : null;
  }

  async saveDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T> {
    const cleaned = cleanUndefined(item);
    const list = this.data[col] as unknown as T[];
    const idx = list.findIndex((x) => x.id === cleaned.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...cleaned };
      return structuredClone(list[idx]);
    }
    list.push(cleaned);
    return structuredClone(cleaned);
  }

  async replaceDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T> {
    const cleaned = cleanUndefined(item);
    const list = this.data[col] as unknown as T[];
    const idx = list.findIndex((x) => x.id === cleaned.id);
    if (idx >= 0) {
      list[idx] = cleaned;
    } else {
      list.push(cleaned);
    }
    return structuredClone(cleaned);
  }

  async deleteDoc(col: CollectionName, id: string): Promise<boolean> {
    const list = this.data[col] as unknown as Array<{ id: string }>;
    const before = list.length;
    const filtered = list.filter((x) => x.id !== id);
    if (filtered.length === before) return false;
    (this.data[col] as unknown) = filtered;
    return true;
  }

  async getSettings(): Promise<ChurchSettings> {
    return structuredClone(this.data.settings);
  }

  async updateSettings(partial: Partial<ChurchSettings>): Promise<ChurchSettings> {
    const next: ChurchSettings = cleanUndefined({
      ...this.data.settings,
      ...partial,
      updatedAt: Date.now(),
    });
    this.data.settings = next;
    return structuredClone(next);
  }
}
