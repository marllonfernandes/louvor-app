import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  fetchYouTubePlaylist,
  transposeChord,
  transposeKey,
  transposeLyrics,
} from '../domainUtils.js';
import { LouvorStore } from '../store.js';
import { Song } from '../types.js';
import {
  errorResult,
  genId,
  jsonResult,
  mergeDefined,
  songCategoryEnum,
} from './helpers.js';

export function registerSongTools(server: McpServer, store: LouvorStore): void {
  server.registerTool(
    'list_songs',
    {
      title: 'Listar Repertório Oficial',
      description: 'Lista músicas do repertório oficial com filtros opcionais por categoria, tom, grupo ou busca.',
      inputSchema: {
        category: songCategoryEnum.optional(),
        key: z.string().optional(),
        group: z.string().optional(),
        search: z.string().optional(),
      },
    },
    async ({ category, key, group, search }) => {
      let songs = await store.listSongs();
      if (category) songs = songs.filter((s) => s.category === category);
      if (key) songs = songs.filter((s) => s.key.toLowerCase() === key.toLowerCase());
      if (group) {
        const g = group.toLowerCase();
        songs = songs.filter((s) => (s.group || '').toLowerCase().includes(g));
      }
      if (search) {
        const q = search.toLowerCase();
        songs = songs.filter(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.artist.toLowerCase().includes(q) ||
            (s.group || '').toLowerCase().includes(q)
        );
      }
      return jsonResult({ total: songs.length, songs });
    }
  );

  server.registerTool(
    'get_song',
    {
      title: 'Obter Música',
      description: 'Busca uma música do repertório oficial pelo ID.',
      inputSchema: { songId: z.string() },
    },
    async ({ songId }) => {
      const song = await store.getDoc<Song>('songs', songId);
      if (!song) return errorResult(`Música "${songId}" não encontrada.`);
      return jsonResult(song);
    }
  );

  server.registerTool(
    'create_song',
    {
      title: 'Cadastrar Música no Repertório',
      description: 'Adiciona uma nova música ao repertório oficial.',
      inputSchema: {
        title: z.string().min(1),
        artist: z.string().min(1),
        url: z.string().default(''),
        key: z.string().default('C'),
        bpm: z.number().optional(),
        category: songCategoryEnum.optional(),
        group: z.string().optional(),
        cifraUrl: z.string().optional(),
        lyrics: z.string().optional(),
        notes: z.string().optional(),
      },
    },
    async (args) => {
      const song: Song = {
        id: genId('song'),
        title: args.title,
        artist: args.artist,
        url: args.url,
        key: args.key,
        bpm: args.bpm,
        category: args.category ?? 'Geral',
        group: args.group,
        cifraUrl: args.cifraUrl,
        lyrics: args.lyrics,
        notes: args.notes,
        createdAt: Date.now(),
      };
      return jsonResult(await store.saveDoc('songs', song));
    }
  );

  server.registerTool(
    'update_song',
    {
      title: 'Atualizar Música',
      description: 'Atualiza dados de uma música existente no repertório oficial.',
      inputSchema: {
        songId: z.string(),
        title: z.string().optional(),
        artist: z.string().optional(),
        url: z.string().optional(),
        key: z.string().optional(),
        bpm: z.number().optional(),
        category: songCategoryEnum.optional(),
        group: z.string().optional(),
        cifraUrl: z.string().optional(),
        lyrics: z.string().optional(),
        notes: z.string().optional(),
      },
    },
    async ({ songId, ...updates }) => {
      const existing = await store.getDoc<Song>('songs', songId);
      if (!existing) return errorResult(`Música "${songId}" não encontrada.`);
      const next = mergeDefined(existing, updates);
      next.id = songId;
      return jsonResult(await store.replaceDoc('songs', next));
    }
  );

  server.registerTool(
    'delete_song',
    {
      title: 'Excluir Música',
      description: 'Remove uma música do repertório oficial pelo ID.',
      inputSchema: { songId: z.string() },
    },
    async ({ songId }) => {
      const deleted = await store.deleteDoc('songs', songId);
      if (!deleted) return errorResult(`Música "${songId}" não encontrada.`);
      return jsonResult({ deleted: true, songId });
    }
  );

  server.registerTool(
    'transpose_chords',
    {
      title: 'Transpor Tom ou Cifra',
      description:
        'Transpõe um tom, acorde individual ou letra com cifras por N semitons. Pode atualizar uma música se songId + saveToSong=true.',
      inputSchema: {
        semitones: z.number().int().min(-11).max(11),
        key: z.string().optional(),
        chord: z.string().optional(),
        lyrics: z.string().optional(),
        songId: z.string().optional(),
        saveToSong: z.boolean().default(false),
      },
    },
    async ({ semitones, key, chord, lyrics, songId, saveToSong }) => {
      if (songId) {
        const song = await store.getDoc<Song>('songs', songId);
        if (!song) return errorResult(`Música "${songId}" não encontrada.`);
        const nextKey = transposeKey(song.key, semitones);
        const nextLyrics = song.lyrics ? transposeLyrics(song.lyrics, semitones) : undefined;
        if (saveToSong) {
          const updated = await store.replaceDoc('songs', {
            ...song,
            key: nextKey,
            lyrics: nextLyrics,
          });
          return jsonResult({ saved: true, song: updated });
        }
        return jsonResult({
          saved: false,
          originalKey: song.key,
          transposedKey: nextKey,
          transposedLyrics: nextLyrics,
        });
      }

      return jsonResult({
        semitones,
        key: key ? transposeKey(key, semitones) : undefined,
        chord: chord ? transposeChord(chord, semitones) : undefined,
        lyrics: lyrics ? transposeLyrics(lyrics, semitones) : undefined,
      });
    }
  );

  server.registerTool(
    'import_youtube_playlist',
    {
      title: 'Importar Playlist do YouTube',
      description:
        'Extrai faixas de uma playlist pública ou não listada do YouTube e opcionalmente salva no repertório oficial.',
      inputSchema: {
        playlistUrlOrId: z.string().min(4),
        saveToRepertoire: z.boolean().default(false),
        defaultKey: z.string().default('C'),
        defaultCategory: songCategoryEnum.default('Geral'),
        groupName: z.string().optional(),
      },
    },
    async ({ playlistUrlOrId, saveToRepertoire, defaultKey, defaultCategory, groupName }) => {
      try {
        const playlist = await fetchYouTubePlaylist(playlistUrlOrId);
        if (!saveToRepertoire) {
          return jsonResult({ saved: false, ...playlist });
        }

        const existingSongs = await store.listSongs();
        const existingUrls = new Set(existingSongs.map((s) => s.url));
        const created: Song[] = [];

        for (const item of playlist.items) {
          if (existingUrls.has(item.url)) continue;
          const saved = await store.saveDoc<Song>('songs', {
            id: genId('song'),
            title: item.title,
            artist: item.artist,
            url: item.url,
            key: defaultKey,
            category: defaultCategory,
            group: groupName || playlist.title,
            createdAt: Date.now(),
          });
          created.push(saved);
        }

        return jsonResult({
          saved: true,
          playlistId: playlist.playlistId,
          playlistTitle: playlist.title,
          totalFound: playlist.total,
          createdCount: created.length,
          created,
        });
      } catch (err) {
        return errorResult(
          err instanceof Error ? err.message : 'Erro ao importar playlist do YouTube.'
        );
      }
    }
  );
}
