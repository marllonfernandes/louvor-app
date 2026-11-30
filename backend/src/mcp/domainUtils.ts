import {
  ChurchSettings,
  EventSongItem,
  Member,
  Song,
  WorshipEvent,
} from './types.js';

export {
  transposeKey,
  transposeChord,
  transposeLyrics,
  generateEventsForMonth,
  computeMinistryMetrics,
} from '@louvor/shared';

// =============================================================================
// 1. EXTRATOR DE PLAYLIST DO YOUTUBE
// =============================================================================

export interface YouTubePlaylistItem {
  videoId: string;
  title: string;
  artist: string;
  url: string;
  thumbnailUrl: string;
}

export interface YouTubePlaylistResult {
  playlistId: string;
  title: string;
  total: number;
  items: YouTubePlaylistItem[];
}

function cleanSongTitle(text: string): string {
  return text
    .replace(
      /[\(\[\{]?(vídeo oficial|video oficial|clipe oficial|official video|official music video|audio oficial|áudio oficial|ao vivo|live session|live|acústico|acoustic|lyric video|letra|legendado)[\)\]\}]?/gi,
      ''
    )
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanPlaylistTitle(rawTitle: string): string {
  if (!rawTitle) return '';
  return rawTitle
    .replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1')
    .replace(/\s*-\s*YouTube$/i, '')
    .replace(/\s*\|\s*YouTube$/i, '')
    .replace(/^YouTube\s*-\s*/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function parseSongTitleAndArtist(
  rawTitle: string,
  authorName = ''
): { title: string; artist: string } {
  const cleaned = cleanSongTitle(rawTitle);
  const separators = [' - ', ' – ', ' — ', ' | ', ' // ', ' : '];
  for (const sep of separators) {
    if (cleaned.includes(sep)) {
      const parts = cleaned
        .split(sep)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length >= 2) {
        return {
          artist: parts[0],
          title: parts.slice(1).join(' - '),
        };
      }
    }
  }

  const cleanedAuthor = authorName
    .replace(/ - Topic$/i, '')
    .replace(/ Oficial$/i, '')
    .replace(/ Canal Oficial$/i, '')
    .trim();

  return {
    title: cleaned || rawTitle,
    artist: cleanedAuthor || 'Artista',
  };
}

export function extractYouTubePlaylistId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (trimmed.includes('list=')) {
    const match = trimmed.match(/list=([a-zA-Z0-9_-]+)/);
    if (match) return match[1];
  } else if (trimmed.includes('/playlist/')) {
    const match = trimmed.match(/\/playlist\/([a-zA-Z0-9_-]+)/);
    if (match) return match[1];
  }
  return trimmed;
}

export async function fetchYouTubePlaylist(rawInput: string): Promise<YouTubePlaylistResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Parâmetro "url" ou "id" da playlist é obrigatório.');
  }
  if (trimmed.length > 500) {
    throw new Error('URL ou ID da playlist excede o limite máximo permitido.');
  }

  const playlistId = extractYouTubePlaylistId(trimmed);
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(playlistId)) {
    throw new Error('Formato de ID de playlist inválido.');
  }

  const invidiousInstances = [
    `https://inv.nadeko.net/api/v1/playlists/${encodeURIComponent(playlistId)}`,
    `https://invidious.nerdvpn.de/api/v1/playlists/${encodeURIComponent(playlistId)}`,
    `https://yt.artemislena.eu/api/v1/playlists/${encodeURIComponent(playlistId)}`,
  ];

  for (const instUrl of invidiousInstances) {
    try {
      const invRes = await fetch(instUrl, {
        signal: AbortSignal.timeout(4500),
        headers: { Accept: 'application/json' },
      });
      if (invRes.ok) {
        const invJson = (await invRes.json()) as {
          title?: string;
          videos?: Array<{
            videoId: string;
            title?: string;
            author?: string;
            videoThumbnails?: Array<{ url?: string }>;
          }>;
        };
        if (Array.isArray(invJson.videos) && invJson.videos.length > 0) {
          const items: YouTubePlaylistItem[] = invJson.videos.map((v) => {
            const { title, artist } = parseSongTitleAndArtist(v.title || '', v.author || '');
            return {
              videoId: v.videoId,
              title,
              artist,
              url: `https://www.youtube.com/watch?v=${v.videoId}`,
              thumbnailUrl:
                v.videoThumbnails?.slice(-1)[0]?.url ||
                `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`,
            };
          });
          return {
            playlistId,
            title: cleanPlaylistTitle(invJson.title || 'Playlist do YouTube'),
            total: items.length,
            items,
          };
        }
      }
    } catch {
      // Tenta próxima instância
    }
  }

  const rssUrl = `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(
    playlistId
  )}`;
  const response = await fetch(rssUrl, {
    signal: AbortSignal.timeout(5000),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    },
  });

  if (response.ok) {
    const xmlText = await response.text();
    const playlistTitleMatch = xmlText.match(/<title>([\s\S]*?)<\/title>/);
    const playlistTitle = cleanPlaylistTitle(
      playlistTitleMatch ? playlistTitleMatch[1] : 'Playlist do YouTube'
    );
    const entries = xmlText.split('<entry>');
    const items: YouTubePlaylistItem[] = [];

    for (let i = 1; i < entries.length; i++) {
      const block = entries[i];
      const idMatch = block.match(/<yt:videoId>(.*?)<\/yt:videoId>/);
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const authorMatch = block.match(/<name>([\s\S]*?)<\/name>/);

      if (idMatch && titleMatch) {
        const videoId = idMatch[1].trim();
        const rawTitle = titleMatch[1].replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1').trim();
        const authorName = authorMatch
          ? authorMatch[1].replace(/<!\[CDATA\[(.*?)\]\]>/g, '$1').trim()
          : '';
        const { title, artist } = parseSongTitleAndArtist(rawTitle, authorName);
        items.push({
          videoId,
          title,
          artist,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
        });
      }
    }

    if (items.length > 0) {
      return {
        playlistId,
        title: playlistTitle,
        total: items.length,
        items,
      };
    }
  }

  throw new Error(
    'Playlist não encontrada ou privada. Verifique se o link está como Pública ou Não Listada no YouTube.'
  );
}

// =============================================================================
// 2. FORMATAÇÃO WHATSAPP
// =============================================================================

export function formatPhoneNumberForWhatsApp(phone: string | undefined | null): string {
  if (!phone) return '';
  const digitsOnly = phone.replace(/\D/g, '');
  if (!digitsOnly) return '';
  if (digitsOnly.length === 10 || digitsOnly.length === 11) {
    return `55${digitsOnly}`;
  }
  return digitsOnly;
}

function formatDateBR(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatEventWhatsAppMessage(
  event: WorshipEvent,
  songs: Song[],
  members: Member[],
  settings?: ChurchSettings
): string {
  const header = settings?.churchName
    ? `*${settings.churchName}*${settings.ministryName ? ` — ${settings.ministryName}` : ''}\n\n`
    : '';

  const lines: string[] = [
    `${header}📅 *${event.title}*`,
    `🗓️ Data: *${formatDateBR(event.date)}* às *${event.time}*`,
  ];

  if (event.location) lines.push(`📍 Local: ${event.location}`);
  if (event.team) lines.push(`👥 Equipe: *${event.team}*`);

  const memberMap = new Map(members.map((m) => [m.id, m]));
  const confirmedEntries = Object.entries(event.confirmed || {});
  if (confirmedEntries.length > 0) {
    lines.push('\n*Integrantes Escalados:*');
    for (const [memberId, status] of confirmedEntries) {
      const m = memberMap.get(memberId);
      const name = m ? m.name : memberId;
      const role = m?.role ? ` (${m.role})` : '';
      const emoji = status === 'accepted' ? '✅' : status === 'declined' ? '❌' : '⏳';
      const justification =
        status === 'declined' && event.justifications?.[memberId]
          ? ` — _${event.justifications[memberId]}_`
          : '';
      lines.push(`${emoji} ${name}${role}${justification}`);
    }
  }

  const songMap = new Map(songs.map((s) => [s.id, s]));
  const items: EventSongItem[] =
    event.songItems && event.songItems.length > 0
      ? event.songItems
      : (event.songIds || []).map((songId) => ({ songId }));

  if (items.length > 0) {
    lines.push('\n*Repertório:*');
    for (const it of items) {
      if (it.isHarpa || it.harpaTitle) {
        const num = it.harpaNumber ? `Nº ${it.harpaNumber} - ` : '';
        const key = it.harpaKey ? ` (Tom: *${it.harpaKey}*)` : '';
        lines.push(`- 📖 *Harpa Cristã: ${num}${it.harpaTitle || ''}*${key}`);
        continue;
      }
      const s = songMap.get(it.songId);
      if (!s) continue;
      const blockTag = it.block ? `[${it.block}] ` : '';
      const keyTag = s.key ? ` (Tom: *${s.key}*)` : '';
      const ministerTag = it.ministerName ? ` — 🎤 ${it.ministerName}` : '';
      lines.push(`- ${blockTag}*${s.title}* - ${s.artist}${keyTag}${ministerTag}`);
    }
  }

  if (event.notes) {
    lines.push(`\n📝 *Observações:* ${event.notes}`);
  }

  return lines.join('\n');
}

export function createMemberReminderLink(
  member: Member,
  event: WorshipEvent
): { phone: string; message: string; whatsappUrl: string } {
  const phone = formatPhoneNumberForWhatsApp(member.phone);
  const message = `Olá, *${member.name}*! 👋\nLembrete da escala *${event.title}* em *${formatDateBR(
    event.date
  )}* às *${event.time}*${event.location ? ` (${event.location})` : ''}.\nPor favor, confirme sua presença no Louvor App! 🎶`;
  const whatsappUrl = phone
    ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
    : '';
  return { phone, message, whatsappUrl };
}
