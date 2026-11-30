import { Firestore } from 'firebase-admin/firestore';
import { ChurchSettings } from '../types.js';
import { DEFAULT_LOCAL_SEED } from '../seedData.js';
import { cleanUndefined, CollectionName, LouvorRepository } from '../repository.js';

export class FirestoreRepository implements LouvorRepository {
  constructor(private readonly db: Firestore) {}

  async listCollection<T extends { id: string }>(col: CollectionName): Promise<T[]> {
    const snap = await this.db.collection(col).get();
    return snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
  }

  async getDoc<T extends { id: string }>(col: CollectionName, id: string): Promise<T | null> {
    const docSnap = await this.db.collection(col).doc(id).get();
    if (!docSnap.exists) return null;
    return { ...(docSnap.data() as T), id: docSnap.id };
  }

  async saveDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T> {
    const cleaned = cleanUndefined(item);
    await this.db.collection(col).doc(cleaned.id).set(cleaned, { merge: true });
    return cleaned;
  }

  async replaceDoc<T extends { id: string }>(col: CollectionName, item: T): Promise<T> {
    const cleaned = cleanUndefined(item);
    await this.db.collection(col).doc(cleaned.id).set(cleaned);
    return cleaned;
  }

  async deleteDoc(col: CollectionName, id: string): Promise<boolean> {
    const ref = this.db.collection(col).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    await ref.delete();
    return true;
  }

  async getSettings(): Promise<ChurchSettings> {
    const snap = await this.db.collection('settings').doc('church_config').get();
    if (snap.exists) {
      return snap.data() as ChurchSettings;
    }
    return DEFAULT_LOCAL_SEED.settings;
  }

  async updateSettings(partial: Partial<ChurchSettings>): Promise<ChurchSettings> {
    const current = await this.getSettings();
    const next: ChurchSettings = cleanUndefined({
      ...current,
      ...partial,
      updatedAt: Date.now(),
    });
    await this.db.collection('settings').doc('church_config').set(next, { merge: true });
    return next;
  }
}
