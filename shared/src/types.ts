export type ConfirmationStatus = 'accepted' | 'declined' | 'pending';

export type EventType =
  | 'culto'
  | 'ensaio'
  | 'congresso'
  | 'especial'
  | 'jovens'
  | 'ceia'
  | 'batismo'
  | 'outro';

export interface SongVocalAssignment {
  name: string;
  action?: 'canta' | 'ministra';
}

export interface EventSongItem {
  songId: string;
  block?: string;
  ministerName?: string;
  ministerAction?: 'canta' | 'ministra';
  ministers?: SongVocalAssignment[];
  isHarpa?: boolean;
  harpaNumber?: string;
  harpaTitle?: string;
  harpaKey?: string;
}

export interface WorshipEvent {
  id: string;
  title: string;
  type?: EventType;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  location?: string;
  team?: string;
  confirmed: Record<string, ConfirmationStatus>;
  justifications?: Record<string, string>;
  songIds?: string[];
  songItems?: EventSongItem[];
  songBlocksOrder?: string[];
  notes?: string;
  createdAt?: number;
}

export type SongCategory =
  | 'Adoração'
  | 'Celebração'
  | 'Ministração'
  | 'Abertura'
  | 'Santa Ceia'
  | 'Geral';

export interface Song {
  id: string;
  title: string;
  artist: string;
  url: string;
  key: string;
  bpm?: number;
  category?: SongCategory;
  group?: string;
  cifraUrl?: string;
  lyrics?: string;
  notes?: string;
  createdAt?: number;
}

export interface RepertoireGroupSummary {
  name: string;
  songCount: number;
  songIds: string[];
}

export interface AdoptionSong {
  id: string;
  title: string;
  artist: string;
  url?: string;
  suggestedKey?: string;
  suggestedCategory?: SongCategory;
  notes?: string;
  suggestedByUserId?: string;
  suggestedByMemberName?: string;
  createdAt: number;
  votes: string[];
  status: 'voting' | 'approved' | 'rejected';
  approvedAt?: number;
  approvedByUserId?: string;
  approvedByMemberName?: string;
}

export type MemberRole =
  | 'Líder'
  | 'Ministro de Louvor'
  | 'Vocal'
  | 'Backing Vocal'
  | 'Teclado'
  | 'Violão'
  | 'Guitarra'
  | 'Baixo'
  | 'Bateria'
  | 'Saxofone / Metais'
  | 'Sonoplastia'
  | 'Mídia / Projeção'
  | 'Outro';

export interface PushSubscriptionItem {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
  updatedAt?: number;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  eventId?: string;
  eventTitle?: string;
  eventDate?: string;
  type: 'event_created' | 'event_updated' | 'presence_updated' | 'repertoire_updated';
  actorName?: string;
  targetMembers: string[];
  readBy: string[];
  createdAt: number;
}

export interface Member {
  id: string;
  uid?: string;
  inviteToken?: string;
  systemRole?: 'Admin' | 'Editor' | 'Viewer';
  name: string;
  role: string;
  roles?: string[];
  phone: string;
  email?: string;
  active?: boolean;
  avatar?: string;
  pushSubscriptions?: PushSubscriptionItem[];
}

export type User = Member;

export interface Team {
  id: string;
  name: string;
  members: string[];
  color?: string;
  description?: string;
}

export type TabType = 'inicio' | 'agenda' | 'playlist' | 'team' | 'metrics' | 'settings';

export type NoticeCategory = 'geral' | 'ensaio' | 'urgente' | 'evento' | 'escala';

export interface TeamNotice {
  id: string;
  title: string;
  message: string;
  category: NoticeCategory;
  authorName: string;
  authorId?: string;
  createdAt: number;
  updatedAt?: number;
  pinned?: boolean;
  highlightText?: string;
  highlightIcon?: string;
}

export interface ChurchSettings {
  churchName: string;
  ministryName?: string;
  updatedAt?: number;
  updatedBy?: string;
}

export interface SyncStatus {
  isOnline: boolean;
  isFirestoreConnected: boolean;
  lastSyncedAt?: Date;
  pendingChangesCount: number;
}

export interface LocalDatabaseSnapshot {
  events: WorshipEvent[];
  songs: Song[];
  adoption_songs: AdoptionSong[];
  users: Member[];
  teams: Team[];
  notices: TeamNotice[];
  notifications: AppNotification[];
  settings: ChurchSettings;
}
