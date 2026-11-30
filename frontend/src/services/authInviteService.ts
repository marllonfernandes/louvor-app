import { User as FirebaseUser } from 'firebase/auth';
import {
  CollectionReference,
  DocumentData,
  DocumentReference,
  Firestore,
  deleteDoc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { User } from '../types';
import { appLogger } from '../utils/logger';
import { cleanForFirestore } from './firestoreService';

const INVITE_STORAGE_KEY = 'louvor_pending_invite_token';

export function getPendingInviteToken(): string | null {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const fromUrl = urlParams.get('inviteToken');
    if (fromUrl) {
      sessionStorage.setItem(INVITE_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    return sessionStorage.getItem(INVITE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setPendingInviteToken(token: string): void {
  try {
    sessionStorage.setItem(INVITE_STORAGE_KEY, token);
  } catch {
    // Ignora falha de storage em modo privado
  }
}

export function clearPendingInviteToken(): void {
  try {
    sessionStorage.removeItem(INVITE_STORAGE_KEY);
    localStorage.removeItem(INVITE_STORAGE_KEY);
  } catch {
    // Ignora falha de storage
  }
}

export async function linkMemberViaBackend(
  user: FirebaseUser,
  params: { inviteToken?: string | null; phoneOrCode?: string }
): Promise<User | null> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/auth/link-member', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        inviteToken: params.inviteToken || undefined,
        phoneOrCode: params.phoneOrCode || undefined,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { linked?: boolean; profile?: User };
    return data.linked && data.profile ? data.profile : null;
  } catch {
    return null;
  }
}

export async function resolvePendingInviteForUser(
  _db: Firestore,
  user: FirebaseUser,
  userDocRef: DocumentReference<DocumentData>,
  usersRef: CollectionReference<DocumentData>
): Promise<void> {
  const rawPendingToken = getPendingInviteToken();
  const pendingToken = rawPendingToken ? rawPendingToken.trim() : null;
  appLogger.info(
    'AUTH',
    `Processando login de ${user.email || user.uid}. Token pendente: ${pendingToken || 'nenhum'}`
  );

  if (!pendingToken) return;

  let matchedInviteData: any = null;

  // 1. Tenta vincular com segurança via Backend (/api/auth/link-member)
  const linkedProfile = await linkMemberViaBackend(user, { inviteToken: pendingToken });
  if (linkedProfile) {
    clearPendingInviteToken();
    window.history.replaceState({}, document.title, window.location.pathname);
    return;
  }

  // 2. Fallback: verifica se o convite foi gerado em modo LocalStorage (sem backend)
  if (!matchedInviteData) {
    try {
      const localMembers = JSON.parse(localStorage.getItem('louvor_app_members') || '[]');
      const localFound = localMembers.find(
        (m: any) =>
          (m.inviteToken || '').toString().trim().toLowerCase() === pendingToken.toLowerCase()
      );
      if (localFound) {
        matchedInviteData = localFound;
        appLogger.info('AUTH', 'Convite localizado nos membros salvos no LocalStorage', {
          name: localFound.name,
        });
      }
    } catch (localErr) {
      appLogger.warn('AUTH', 'Erro ao checar LocalStorage para convite', localErr);
    }
  }

  if (!matchedInviteData) {
    appLogger.warn(
      'AUTH',
      `Token de convite "${pendingToken}" não encontrado em nenhuma fonte cadastrada.`
    );
    return;
  }

  const newUserProfile: User = {
    id: user.uid,
    uid: user.uid,
    name: matchedInviteData.name || user.displayName || 'Sem Nome',
    email: user.email || matchedInviteData.email || '',
    phone: matchedInviteData.phone || '',
    role: matchedInviteData.role || 'Membro',
    roles:
      matchedInviteData.roles || (matchedInviteData.role ? [matchedInviteData.role] : ['Vocal']),
    systemRole:
      matchedInviteData.systemRole === 'Member'
        ? 'Viewer'
        : matchedInviteData.systemRole || 'Viewer',
    active: true,
    avatar: user.photoURL || matchedInviteData.avatar || undefined,
  };

  const cleanedProfile = cleanForFirestore(newUserProfile);
  try {
    await setDoc(userDocRef, cleanedProfile);
    appLogger.info(
      'AUTH',
      `Perfil do membro criado com sucesso via inviteToken para ${newUserProfile.name}`
    );
  } catch (setDocErr) {
    appLogger.error('AUTH', 'Falha ao gravar perfil do membro convidado no Firestore', setDocErr);
    throw setDocErr;
  }

  clearPendingInviteToken();
  window.history.replaceState({}, document.title, window.location.pathname);
}
