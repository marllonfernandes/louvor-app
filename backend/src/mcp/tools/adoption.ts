import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { LouvorStore } from '../store.js';
import { AdoptionSong, Song } from '../types.js';
import { errorResult, genId, jsonResult, songCategoryEnum } from './helpers.js';

export function registerAdoptionTools(server: McpServer, store: LouvorStore): void {
  server.registerTool(
    'list_adoption_songs',
    {
      title: 'Listar Músicas para Adoção',
      description: 'Lista sugestões de músicas para adoção, ordenadas por número de votos.',
      inputSchema: {
        status: z.enum(['voting', 'approved', 'rejected']).optional(),
      },
    },
    async ({ status }) => {
      let items = await store.listAdoptionSongs();
      if (status) items = items.filter((i) => i.status === status);
      items.sort((a, b) => (b.votes?.length || 0) - (a.votes?.length || 0));
      return jsonResult({ total: items.length, adoptionSongs: items });
    }
  );

  server.registerTool(
    'suggest_adoption_song',
    {
      title: 'Sugerir Música para Adoção',
      description: 'Adiciona uma nova música sugerida para votação da equipe.',
      inputSchema: {
        title: z.string().min(1),
        artist: z.string().min(1),
        url: z.string().optional(),
        suggestedKey: z.string().optional(),
        suggestedCategory: songCategoryEnum.optional(),
        notes: z.string().optional(),
        suggestedByUserId: z.string().optional(),
        suggestedByMemberName: z.string().optional(),
      },
    },
    async (args) => {
      const item: AdoptionSong = {
        id: genId('adopt'),
        title: args.title,
        artist: args.artist,
        url: args.url,
        suggestedKey: args.suggestedKey,
        suggestedCategory: args.suggestedCategory ?? 'Geral',
        notes: args.notes,
        suggestedByUserId: args.suggestedByUserId,
        suggestedByMemberName: args.suggestedByMemberName,
        createdAt: Date.now(),
        votes: args.suggestedByUserId ? [args.suggestedByUserId] : [],
        status: 'voting',
      };
      return jsonResult(await store.saveDoc('adoption_songs', item));
    }
  );

  server.registerTool(
    'vote_adoption_song',
    {
      title: 'Votar em Música para Adoção',
      description: 'Adiciona ou remove o voto de um integrante em uma música sugerida.',
      inputSchema: {
        adoptionId: z.string(),
        memberId: z.string(),
        action: z.enum(['add', 'remove']).default('add'),
      },
    },
    async ({ adoptionId, memberId, action }) => {
      const item = await store.getDoc<AdoptionSong>('adoption_songs', adoptionId);
      if (!item) return errorResult(`Sugestão "${adoptionId}" não encontrada.`);
      const votes = new Set(item.votes || []);
      if (action === 'add') votes.add(memberId);
      else votes.delete(memberId);

      const updated = await store.replaceDoc('adoption_songs', {
        ...item,
        votes: Array.from(votes),
      });
      return jsonResult(updated);
    }
  );

  server.registerTool(
    'approve_adoption_song',
    {
      title: 'Aprovar Música para Adoção',
      description:
        'Homologa uma música sugerida (ação de líder) e a promove automaticamente para o Repertório Oficial.',
      inputSchema: {
        adoptionId: z.string(),
        officialKey: z.string().optional(),
        officialCategory: songCategoryEnum.optional(),
        notes: z.string().optional(),
        approvedByUserId: z.string().optional(),
        approvedByMemberName: z.string().optional(),
      },
    },
    async ({
      adoptionId,
      officialKey,
      officialCategory,
      notes,
      approvedByUserId,
      approvedByMemberName,
    }) => {
      const item = await store.getDoc<AdoptionSong>('adoption_songs', adoptionId);
      if (!item) return errorResult(`Sugestão "${adoptionId}" não encontrada.`);

      const approvedItem = await store.replaceDoc('adoption_songs', {
        ...item,
        status: 'approved',
        approvedAt: Date.now(),
        approvedByUserId,
        approvedByMemberName,
      });

      const createdSong = await store.saveDoc<Song>('songs', {
        id: genId('song'),
        title: item.title,
        artist: item.artist,
        url: item.url || '',
        key: officialKey || item.suggestedKey || 'C',
        category: officialCategory || item.suggestedCategory || 'Geral',
        notes: notes ?? item.notes,
        createdAt: Date.now(),
      });

      return jsonResult({ approvedAdoption: approvedItem, createdSong });
    }
  );

  server.registerTool(
    'reject_adoption_song',
    {
      title: 'Rejeitar Música para Adoção',
      description: 'Marca uma música sugerida como rejeitada.',
      inputSchema: { adoptionId: z.string() },
    },
    async ({ adoptionId }) => {
      const item = await store.getDoc<AdoptionSong>('adoption_songs', adoptionId);
      if (!item) return errorResult(`Sugestão "${adoptionId}" não encontrada.`);
      return jsonResult(
        await store.replaceDoc('adoption_songs', {
          ...item,
          status: 'rejected',
        })
      );
    }
  );

  server.registerTool(
    'delete_adoption_song',
    {
      title: 'Excluir Música para Adoção',
      description: 'Remove uma sugestão de música pelo ID.',
      inputSchema: { adoptionId: z.string() },
    },
    async ({ adoptionId }) => {
      const deleted = await store.deleteDoc('adoption_songs', adoptionId);
      if (!deleted) return errorResult(`Sugestão "${adoptionId}" não encontrada.`);
      return jsonResult({ deleted: true, adoptionId });
    }
  );
}
