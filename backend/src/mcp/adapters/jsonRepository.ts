import fs from 'node:fs';
import path from 'node:path';
import { ChurchSettings, LocalDatabaseSnapshot } from '../types.js';
import { DEFAULT_LOCAL_SEED } from '../seedData.js';
import { cleanUndefined, CollectionName, LouvorRepository } from '../repository.js';

export class JsonFileRepository implements LouvorRepository {
  constructor(private readonly filePath: string) {}

  private ensureFile(): void {
    if (!fs.existsSync(this.filePath)) {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(DEFAULT_LOCAL_SEED, null, 2), 'utf-8');
    }
  }

  private readSnapshot(): LocalDatabaseSnapshot {
    this.ensureFile();
    try {
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<LocalDatabaseSnapshot>;
      return {
        events: parsed.events ?? [],
        songs: parsed.songs ?? [],
        adoption_songs: parsed.adoption_songs ?? [],
        users: parsed.users ?? [],
        teams: parsed.teams ?? [],
        notices: parsed.notices ?? [],
        notifications: parsed.notifications ?? [],
        settings: parsed.settings ?? DEFAULT_LOCAL_SEED.settings,
      };
    } catch {
      return structuredClone(DEFAULT_LOCAL_SEED);
    }
  }

  private writeSnapshot(snapshot: LocalDatabaseSnapshot): void {
    this.ensureFile();
    fs.writeFileSync(this.filePath, JSON.stringify(snapshot, null, 2), 'utf-8');
  }

  async listCollection<T extends { id: string }>(col: CollectionName): Promise<T[]> {
    const local = this.readSnapshot();
    return local[col] as unknown as T[];
  }

  async getDoc<T extends { id: string }>(col: CollectionName, id: string): Promise<T | null> {
    const items = await this.listCollection<T>(col);
    return items.find((item) => item.id === id) ?? null;
  }

  async saveDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T> {
    const cleaned = cleanUndefined(item);
    const local = this.readSnapshot();
    const list = local[col] as unknown as T[];
    const idx = list.findIndex((x) => x.id === cleaned.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...cleaned };
    } else {
      list.push(cleaned);
    }
    this.writeSnapshot(local);
    return idx >= 0 ? list[idx] : cleaned;
  }

  async replaceDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T> {
    const cleaned = cleanUndefined(item);
    const local = this.readSnapshot();
    const list = local[col] as unknown as T[];
    const idx = list.findIndex((x) => x.id === cleaned.id);
    if (idx >= 0) {
      list[idx] = cleaned;
    } else {
      list.push(cleaned);
    }
    this.writeSnapshot(local);
    return cleaned;
  }

  async deleteDoc(col: CollectionName, id: string): Promise<boolean> {
    const local = this.readSnapshot();
    const list = local[col] as unknown as Array<{ id: string }>;
    const before = list.length;
    const filtered = list.filter((x) => x.id !== id);
    if (filtered.length === before) return false;
    (local[col] as unknown) = filtered;
    this.writeSnapshot(local);
    return true;
  }

  async getSettings(): Promise<ChurchSettings> {
    return this.readSnapshot().settings;
  }

  async updateSettings(partial: Partial<ChurchSettings>): Promise<ChurchSettings> {
    const local = this.readSnapshot();
    const next: ChurchSettings = cleanUndefined({
      ...local.settings,
      ...partial,
      updatedAt: Date.now(),
    });
    local.settings = next;
    this.writeSnapshot(local);
    return next;
  }
}
