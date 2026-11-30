import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
  signOut as firebaseSignOut,
  User as FirebaseUser
} from 'firebase/auth';
import { doc, getDoc, collection, query, where, getDocs, setDoc, deleteDoc, onSnapshot } from 'firebase/firestore';
import { auth, googleProvider, db, isFirestoreAvailable } from '../config/firebase';
import { User } from '../types';
import { isValidAvatarUrl, isSamePersonName } from '../utils/avatar';
import { appLogger } from '../utils/logger';
import { cleanForFirestore } from '../services/firestoreService';
import {
  clearPendingInviteToken,
  getPendingInviteToken,
  linkMemberViaBackend,
  resolvePendingInviteForUser,
  setPendingInviteToken,
} from '../services/authInviteService';

export { clearPendingInviteToken, getPendingInviteToken, setPendingInviteToken };

interface AuthContextType {
  currentUser: FirebaseUser | null;
  userProfile: User | null;
  pendingLinkingUser: FirebaseUser | null;
  loading: boolean;
  error: string | null;
  linkMemberWithPhoneOrCode: (phoneOrCode: string) => Promise<boolean>;
  cancelLinking: () => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, name?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  clearError: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<User | null>(null);
  const [pendingLinkingUser, setPendingLinkingUser] = useState<FirebaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }

    // Processa retorno de login por redirecionamento caso o popup tenha usado fallback
    getRedirectResult(auth).catch((err: any) => {
      if (err && err.code !== 'auth/popup-closed-by-user') {
        appLogger.error('AUTH', 'Erro no redirect de autenticação', err);
        setError(formatAuthError(err));
      }
    });

    let unsubUserDoc: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = null;
      }

      setCurrentUser(user);
      
      if (user && isFirestoreAvailable && db) {
        try {
          const userDocRef = doc(db, 'users', user.uid);
          const usersRef = collection(db, 'users');
          const emailQuery = user.email ? query(usersRef, where('email', '==', user.email)) : null;

          await resolvePendingInviteForUser(db, user, userDocRef, usersRef);

          let userDocSnap = await getDoc(userDocRef);

          if (!userDocSnap.exists()) {
            // Tenta vinculação segura via backend (por email, inviteToken ou nome único)
            const linkedProfile = await linkMemberViaBackend(user, {
              inviteToken: getPendingInviteToken(),
            });
            if (linkedProfile) {
              clearPendingInviteToken();
              userDocSnap = await getDoc(userDocRef);
            }
          }

          if (!userDocSnap.exists()) {
            // Em vez de desconectar bruscamente, mantemos o usuário no estado de vinculação pendente
            setPendingLinkingUser(user);
            setError(
              user.email
                ? `O e-mail "${user.email}" não consta como membro cadastrado. Se seu líder te cadastrou apenas com celular, informe o número abaixo para liberar seu acesso.`
                : 'Você não tem permissão para acessar o aplicativo. Solicite ao líder que o convide.'
            );
            setLoading(false);
            return;
          } else {
            // Se o usuário já existe e ainda não tem URL de avatar válida salva no banco, aproveita a foto do Google
            const existingData = userDocSnap.data();
            if (!isValidAvatarUrl(existingData?.avatar) && user.photoURL) {
              await setDoc(userDocRef, { avatar: user.photoURL }, { merge: true });
            }
          }

          // Assinatura em tempo real às alterações no documento do usuário logado
          unsubUserDoc = onSnapshot(userDocRef, (snap) => {
            if (snap.exists()) {
              const data = snap.data();
              let systemRole = data.systemRole;
              
              // Migração em memória para usuários antigos
              if (systemRole === 'Member' || !systemRole) {
                if (data.roles?.includes('Líder') || data.role?.includes('Líder')) {
                  systemRole = 'Editor';
                } else {
                  systemRole = 'Viewer';
                }
              }
              
              setUserProfile({
                id: snap.id,
                uid: user.uid,
                ...data,
                avatar: isValidAvatarUrl(data.avatar) ? data.avatar : (user.photoURL || undefined),
                systemRole
              } as User);
            } else {
              setUserProfile(null);
            }
            setLoading(false);
          }, (err) => {
            appLogger.warn('AUTH', 'Erro no listener em tempo real do perfil', err);
            setLoading(false);
          });

        } catch (err) {
          appLogger.error('AUTH', 'Erro ao buscar perfil do usuário', err);
          setError('Erro ao carregar seu perfil.');
          setLoading(false);
        }
      } else {
        setUserProfile(null);
        setLoading(false);
      }
    });

    return () => {
      if (unsubUserDoc) unsubUserDoc();
      unsubscribe();
    };
  }, []);

  const formatAuthError = (err: any): string => {
    if (!err) return 'Erro desconhecido na autenticação.';
    switch (err.code) {
      case 'auth/unauthorized-domain':
        return 'Este domínio não está autorizado no Firebase Console. Adicione a URL atual em Firebase Console > Authentication > Settings > Authorized Domains.';
      case 'auth/popup-blocked':
        return 'O navegador bloqueou a abertura da janela de login. Por favor, permita popups para este site.';
      case 'auth/popup-closed-by-user':
        return 'A janela de autenticação foi fechada antes da conclusão.';
      case 'auth/network-request-failed':
        return 'Falha de conexão com a rede. Verifique sua internet.';
      case 'auth/cancelled-popup-request':
        return 'Operação anterior de login cancelada.';
      case 'auth/user-not-found':
        return 'Nenhum usuário encontrado com este e-mail.';
      case 'auth/wrong-password':
        return 'Senha incorreta. Verifique a senha ou redefina-a.';
      case 'auth/invalid-credential':
        return 'E-mail ou senha incorretos. Verifique suas credenciais.';
      case 'auth/email-already-in-use':
        return 'Este e-mail já está cadastrado. Faça login ou solicite a recuperação de senha.';
      case 'auth/weak-password':
        return 'A senha deve conter pelo menos 6 caracteres.';
      case 'auth/invalid-email':
        return 'O formato do e-mail inserido é inválido.';
      case 'auth/too-many-requests':
        return 'Muitas tentativas malsucedidas. Por favor, aguarde alguns instantes antes de tentar novamente.';
      default:
        return err.message || 'Falha na autenticação.';
    }
  };

  const clearError = () => setError(null);

  const loginWithGoogle = async () => {
    setError(null);
    setLoading(true);
    if (!auth) {
      setLoading(false);
      setError('Autenticação não configurada.');
      appLogger.error('AUTH', 'Tentativa de login com Google mas Firebase Auth não está inicializado');
      return;
    }
    
    // Garante que o inviteToken presente na URL seja preservado em storage antes de qualquer redirecionamento (essencial no iPhone)
    const token = getPendingInviteToken();
    appLogger.info('AUTH', 'Iniciando signInWithPopup com Google...', { inviteToken: token });

    try {
      const result = await signInWithPopup(auth, googleProvider);
      appLogger.info('AUTH', `Login com Google via Popup concluído com sucesso (${result.user.email})`);
    } catch (err: any) {
      // 1. Usuário fechou a janela ou cancelou a operação: não exibe erro alarmante
      if (err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        appLogger.info('AUTH', 'Login cancelado pelo usuário');
        setLoading(false);
        return;
      }

      // 2. Se o popup falhou ou foi bloqueado (comum no iOS Safari / Webviews / PWA), usa redirecionamento
      appLogger.warn('AUTH', `Popup bloqueado ou indisponível (${err?.code}). Tentando login por redirecionamento...`, err);
      try {
        await signInWithRedirect(auth, googleProvider);
        return;
      } catch (redirectErr: any) {
        appLogger.error('AUTH', 'Falha no redirecionamento de login', redirectErr);
        setError(formatAuthError(redirectErr));
        setLoading(false);
      }
    }
  };

  const linkMemberWithPhoneOrCode = async (phoneOrCode: string): Promise<boolean> => {
    if (!pendingLinkingUser || !db) {
      appLogger.error('AUTH', 'Tentativa de vincular sem usuário pendente ou sem Firestore disponível');
      return false;
    }
    const clean = phoneOrCode.trim();
    if (!clean) {
      setError('Por favor, informe seu celular ou o código de convite.');
      return false;
    }

    setLoading(true);
    setError(null);
    appLogger.info('AUTH', `Tentando vincular conta ${pendingLinkingUser.email} com celular/código: "${clean}"`);

    try {
      // 1. Vinculação segura no backend via /api/auth/link-member
      const linkedProfile = await linkMemberViaBackend(pendingLinkingUser, {
        phoneOrCode: clean,
      });

      if (linkedProfile) {
        clearPendingInviteToken();
        setUserProfile(linkedProfile);
        setCurrentUser(pendingLinkingUser);
        setPendingLinkingUser(null);
        setError(null);
        setLoading(false);
        return true;
      }

      // 2. Fallback: busca em membros salvos no LocalStorage (modo local/offline)
      const cleanDigits = clean.replace(/\D/g, '');
      let matchedInviteData: any = null;
      try {
        const localMembers = JSON.parse(localStorage.getItem('louvor_app_members') || '[]');
        const localMatch = localMembers.find((m: any) => {
          if (m.inviteToken && m.inviteToken.trim().toLowerCase() === clean.toLowerCase()) {
            return true;
          }
          if (cleanDigits.length >= 8 && m.phone) {
            const memberDigits = m.phone.replace(/\D/g, '');
            if (
              memberDigits &&
              (memberDigits === cleanDigits ||
                memberDigits.endsWith(cleanDigits) ||
                cleanDigits.endsWith(memberDigits))
            ) {
              return true;
            }
          }
          return false;
        });

        if (localMatch) {
          matchedInviteData = localMatch;
          appLogger.info('AUTH', 'Membro localizado no LocalStorage para vinculação', { name: localMatch.name });
        }
      } catch (localErr) {
        appLogger.warn('AUTH', 'Falha ao buscar membro no LocalStorage', localErr);
      }

      if (!matchedInviteData) {
        const errorMsg = 'Nenhum cadastro encontrado com este celular ou código. Verifique com seu líder o número exato cadastrado.';
        appLogger.warn('AUTH', 'Falha na vinculação: nenhum membro compatível encontrado');
        setError(errorMsg);
        setLoading(false);
        return false;
      }

      const userDocRef = doc(db, 'users', pendingLinkingUser.uid);

      const newUserProfile: User = {
        id: pendingLinkingUser.uid,
        uid: pendingLinkingUser.uid,
        name: matchedInviteData.name || pendingLinkingUser.displayName || 'Sem Nome',
        email: pendingLinkingUser.email || matchedInviteData.email || '',
        phone: matchedInviteData.phone || clean,
        role: matchedInviteData.role || 'Membro',
        roles: matchedInviteData.roles || (matchedInviteData.role ? [matchedInviteData.role] : ['Vocal']),
        systemRole: 'Viewer',
        active: true,
        avatar: pendingLinkingUser.photoURL || matchedInviteData.avatar || undefined
      };

      await setDoc(userDocRef, cleanForFirestore(newUserProfile));
      appLogger.info('AUTH', `Conta vinculada com sucesso! Perfil criado para ${newUserProfile.name}`);

      clearPendingInviteToken();
      setUserProfile(newUserProfile);
      setCurrentUser(pendingLinkingUser);
      setPendingLinkingUser(null);
      setError(null);
      setLoading(false);
      return true;
    } catch (err: any) {
      appLogger.error('AUTH', 'Erro ao vincular membro', err);
      setError('Erro ao vincular: ' + (err.message || 'Tente novamente.'));
      setLoading(false);
      return false;
    }
  };

  const cancelLinking = async () => {
    setPendingLinkingUser(null);
    setError(null);
    if (auth) {
      await firebaseSignOut(auth);
    }
    setCurrentUser(null);
    setUserProfile(null);
  };

  const loginWithEmail = async (email: string, password: string) => {
    setError(null);
    if (!auth) {
      setError('Autenticação não configurada.');
      throw new Error('Autenticação não configurada.');
    }
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err: any) {
      appLogger.error('AUTH', 'Erro no login com Email', err);
      const msg = formatAuthError(err);
      setError(msg);
      throw new Error(msg);
    }
  };

  const registerWithEmail = async (email: string, password: string, name?: string) => {
    setError(null);
    if (!auth) {
      setError('Autenticação não configurada.');
      throw new Error('Autenticação não configurada.');
    }
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name && userCredential.user) {
        await updateProfile(userCredential.user, { displayName: name.trim() });
      }
    } catch (err: any) {
      appLogger.error('AUTH', 'Erro no cadastro com Email', err);
      const msg = formatAuthError(err);
      setError(msg);
      throw new Error(msg);
    }
  };

  const resetPassword = async (email: string) => {
    setError(null);
    if (!auth) {
      setError('Autenticação não configurada.');
      throw new Error('Autenticação não configurada.');
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err: any) {
      appLogger.error('AUTH', 'Erro na recuperação de senha', err);
      const msg = formatAuthError(err);
      setError(msg);
      throw new Error(msg);
    }
  };

  const logout = async () => {
    if (auth) {
      await firebaseSignOut(auth);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        pendingLinkingUser,
        loading,
        error,
        linkMemberWithPhoneOrCode,
        cancelLinking,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        resetPassword,
        clearError,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  }
  return context;
};
