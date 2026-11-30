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
      localStorage.setItem(INVITE_STORAGE_KEY, fromUrl);
      sessionStorage.setItem(INVITE_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    return localStorage.getItem(INVITE_STORAGE_KEY) || sessionStorage.getItem(INVITE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setPendingInviteToken(token: string): void {
  try {
    localStorage.setItem(INVITE_STORAGE_KEY, token);
    sessionStorage.setItem(INVITE_STORAGE_KEY, token);
  } catch {
    // Ignora falha de storage em modo privado
  }
}

export function clearPendingInviteToken(): void {
  try {
    localStorage.removeItem(INVITE_STORAGE_KEY);
    sessionStorage.removeItem(INVITE_STORAGE_KEY);
  } catch {
    // Ignora falha de storage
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
  let matchedDocRef: DocumentReference<DocumentData> | null = null;

  // 1. Tenta query direta no Firestore por inviteToken
  try {
    const tokenQuery = query(usersRef, where('inviteToken', '==', pendingToken));
    const tokenSnap = await getDocs(tokenQuery);
    if (!tokenSnap.empty) {
      matchedDocRef = tokenSnap.docs[0].ref;
      matchedInviteData = tokenSnap.docs[0].data();
      appLogger.info('AUTH', 'Convite localizado por query direta no Firestore', {
        name: matchedInviteData.name,
      });
    }
  } catch (queryErr) {
    appLogger.warn(
      'AUTH',
      'Query direta por inviteToken falhou no Firestore, tentando busca ampla...',
      queryErr
    );
  }

  // 2. Busca ampla caso a query com where seja afetada por índices ou sensibilidade de caixa
  if (!matchedInviteData) {
    try {
      const allUsersSnap = await getDocs(usersRef);
      const foundDoc = allUsersSnap.docs.find((d) => {
        const data = d.data();
        const t = (data.inviteToken || '').toString().trim().toLowerCase();
        return t === pendingToken.toLowerCase();
      });
      if (foundDoc) {
        matchedDocRef = foundDoc.ref;
        matchedInviteData = foundDoc.data();
        appLogger.info('AUTH', 'Convite localizado por busca ampla no Firestore', {
          name: matchedInviteData.name,
        });
      }
    } catch (broadErr) {
      appLogger.warn('AUTH', 'Busca ampla de convites no Firestore falhou', broadErr);
    }
  }

  // 3. Fallback: verifica se o convite foi gerado em modo LocalStorage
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

  if (matchedDocRef && matchedDocRef.id !== user.uid) {
    try {
      await deleteDoc(matchedDocRef);
    } catch {
      // Ignora se não puder deletar
    }
  }

  clearPendingInviteToken();
  window.history.replaceState({}, document.title, window.location.pathname);
}
