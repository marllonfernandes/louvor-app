import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps, cert, applicationDefault, App } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  AdoptionSong,
  AppNotification,
  ChurchSettings,
  Member,
  Song,
  Team,
  TeamNotice,
  WorshipEvent,
} from './types.js';
import { CollectionName, LouvorRepository, StoreStatus } from './repository.js';
import { FirestoreRepository } from './adapters/firestoreRepository.js';
import { JsonFileRepository } from './adapters/jsonRepository.js';

export type { CollectionName, LouvorRepository, StoreStatus };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class LouvorStore {
  private adapter: LouvorRepository | null;
  private mode: 'firestore' | 'local' | 'memory';
  private initialized: boolean;
  private fallbackReason?: string;

  private readonly projectId: string;
  private readonly databaseId: string;
  private readonly localDbPath: string;

  constructor(customAdapter?: LouvorRepository) {
    this.projectId =
      process.env.FIREBASE_PROJECT_ID ||
      process.env.PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      'lab-resources';
    this.databaseId =
      process.env.FIREBASE_DATABASE_ID ||
      process.env.VITE_FIREBASE_DATABASE_ID ||
      'app-unida';
    this.localDbPath =
      process.env.LOUVOR_LOCAL_DB_PATH ||
      (process.env.NODE_ENV === 'production'
        ? path.join(os.tmpdir(), '.louvor-mcp-data.json')
        : path.resolve(__dirname, '../../.louvor-mcp-data.json'));

    if (customAdapter) {
      this.adapter = customAdapter;
      this.mode = 'memory';
      this.initialized = true;
    } else {
      this.adapter = null;
      this.mode = 'local';
      this.initialized = false;
    }
  }

  private async getAdapter(): Promise<LouvorRepository> {
    if (this.initialized && this.adapter) {
      return this.adapter;
    }
    this.initialized = true;

    const forcedMode = (process.env.LOUVOR_DATA_MODE || '').toLowerCase();
    if (forcedMode === 'local') {
      this.mode = 'local';
      this.fallbackReason = 'LOUVOR_DATA_MODE=local';
      this.adapter = new JsonFileRepository(this.localDbPath);
      return this.adapter;
    }

    try {
      let app: App;
      if (getApps().length > 0) {
        app = getApps()[0];
      } else {
        const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
        if (serviceAccountJson) {
          app = initializeApp({
            credential: cert(JSON.parse(serviceAccountJson)),
            projectId: this.projectId,
          });
        } else {
          app = initializeApp({
            credential: applicationDefault(),
            projectId: this.projectId,
          });
        }
      }

      const db = getFirestore(app, this.databaseId);
      db.settings({ ignoreUndefinedProperties: true });

      await Promise.race([
        db.collection('settings').limit(1).get(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Firestore connection timeout (10s)')), 10000)
        ),
      ]);

      this.adapter = new FirestoreRepository(db);
      this.mode = 'firestore';
      this.fallbackReason = undefined;
    } catch (err) {
      this.mode = 'local';
      this.fallbackReason =
        err instanceof Error ? err.message : 'Credenciais Firestore indisponíveis';
      // Permite nova tentativa de conexão ao Firestore na próxima chamada caso tenha sido timeout de cold-start
      if (this.fallbackReason.includes('timeout')) {
        this.initialized = false;
      }
      this.adapter = new JsonFileRepository(this.localDbPath);
      console.error(
        `[LouvorMCP] Firestore indisponível (${this.fallbackReason}). Usando fallback local em ${this.localDbPath}`
      );
    }

    return this.adapter;
  }

  async getStatus(): Promise<StoreStatus> {
    await this.getAdapter();
    return {
      mode: this.mode,
      projectId: this.projectId,
      databaseId: this.databaseId,
      localDbPath: this.localDbPath,
      fallbackReason: this.fallbackReason,
    };
  }

  async listCollection<T extends { id: string }>(col: CollectionName): Promise<T[]> {
    const repo = await this.getAdapter();
    return repo.listCollection<T>(col);
  }

  async getDoc<T extends { id: string }>(col: CollectionName, id: string): Promise<T | null> {
    const repo = await this.getAdapter();
    return repo.getDoc<T>(col, id);
  }

  async saveDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T> {
    const repo = await this.getAdapter();
    return repo.saveDoc<T>(col, item);
  }

  async replaceDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T> {
    const repo = await this.getAdapter();
    return repo.replaceDoc<T>(col, item);
  }

  async deleteDoc(col: CollectionName, id: string): Promise<boolean> {
    const repo = await this.getAdapter();
    return repo.deleteDoc(col, id);
  }

  async getSettings(): Promise<ChurchSettings> {
    const repo = await this.getAdapter();
    return repo.getSettings();
  }

  async updateSettings(partial: Partial<ChurchSettings>): Promise<ChurchSettings> {
    const repo = await this.getAdapter();
    return repo.updateSettings(partial);
  }

  listEvents() {
    return this.listCollection<WorshipEvent>('events');
  }
  listSongs() {
    return this.listCollection<Song>('songs');
  }
  listAdoptionSongs() {
    return this.listCollection<AdoptionSong>('adoption_songs');
  }
  listMembers() {
    return this.listCollection<Member>('users');
  }
  listTeams() {
    return this.listCollection<Team>('teams');
  }
  listNotices() {
    return this.listCollection<TeamNotice>('notices');
  }
  listNotifications() {
    return this.listCollection<AppNotification>('notifications');
  }
}

export const louvorStore = new LouvorStore();
