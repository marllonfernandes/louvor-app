import { useEffect, useState } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  DEFAULT_CHURCH_SETTINGS,
  subscribeToAdoptionSongs,
  subscribeToChurchSettings,
  subscribeToEvents,
  subscribeToMembers,
  subscribeToNotices,
  subscribeToSongs,
  subscribeToTeams,
} from '../services/firestoreService';
import { subscribeToNotifications } from '../services/notificationService';
import {
  AdoptionSong,
  AppNotification,
  ChurchSettings,
  Member,
  Song,
  Team,
  TeamNotice,
  WorshipEvent,
} from '../types';

export function useMinistryData(currentUser: FirebaseUser | null) {
  const [events, setEvents] = useState<WorshipEvent[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [adoptionSongs, setAdoptionSongs] = useState<AdoptionSong[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [notices, setNotices] = useState<TeamNotice[]>([]);
  const [churchSettings, setChurchSettings] = useState<ChurchSettings>(DEFAULT_CHURCH_SETTINGS);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  useEffect(() => {
    if (!currentUser) return;

    const unsubs = [
      subscribeToEvents(setEvents),
      subscribeToSongs(setSongs),
      subscribeToAdoptionSongs(setAdoptionSongs),
      subscribeToMembers(setMembers),
      subscribeToTeams(setTeams),
      subscribeToNotices(setNotices),
      subscribeToChurchSettings(setChurchSettings),
      subscribeToNotifications(setNotifications),
    ];

    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [currentUser]);

  return {
    events,
    songs,
    adoptionSongs,
    members,
    teams,
    notices,
    churchSettings,
    notifications,
  };
}
