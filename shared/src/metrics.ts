import { Member, Song, WorshipEvent } from './types.js';

export function computeMinistryMetrics(
  events: WorshipEvent[],
  songs: Song[],
  members: Member[]
) {
  const songCounts = new Map<string, number>();
  const memberCounts = new Map<
    string,
    { accepted: number; declined: number; pending: number; total: number }
  >();
  const keyCounts = new Map<string, number>();

  for (const s of songs) {
    if (s.key) {
      keyCounts.set(s.key, (keyCounts.get(s.key) || 0) + 1);
    }
  }

  for (const evt of events) {
    const usedSongIds = new Set<string>(evt.songIds || []);
    for (const item of evt.songItems || []) {
      if (item.songId && !item.isHarpa) usedSongIds.add(item.songId);
    }
    for (const sid of usedSongIds) {
      songCounts.set(sid, (songCounts.get(sid) || 0) + 1);
    }

    for (const [memberId, status] of Object.entries(evt.confirmed || {})) {
      const curr = memberCounts.get(memberId) || {
        accepted: 0,
        declined: 0,
        pending: 0,
        total: 0,
      };
      curr.total++;
      if (status === 'accepted') curr.accepted++;
      else if (status === 'declined') curr.declined++;
      else curr.pending++;
      memberCounts.set(memberId, curr);
    }
  }

  const songMap = new Map(songs.map((s) => [s.id, s]));
  const memberMap = new Map(members.map((m) => [m.id, m]));

  const topSongs = Array.from(songCounts.entries())
    .map(([songId, count]) => ({
      songId,
      title: songMap.get(songId)?.title || songId,
      artist: songMap.get(songId)?.artist || '',
      key: songMap.get(songId)?.key || '',
      timesPlayed: count,
    }))
    .sort((a, b) => b.timesPlayed - a.timesPlayed)
    .slice(0, 10);

  const topMembers = Array.from(memberCounts.entries())
    .map(([memberId, stats]) => ({
      memberId,
      name: memberMap.get(memberId)?.name || memberId,
      role: memberMap.get(memberId)?.role || '',
      ...stats,
    }))
    .sort((a, b) => b.accepted - a.accepted || b.total - a.total)
    .slice(0, 10);

  const keysDistribution = Array.from(keyCounts.entries())
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count);

  return {
    totals: {
      events: events.length,
      songs: songs.length,
      members: members.length,
    },
    topSongs,
    topMembers,
    keysDistribution,
  };
}
