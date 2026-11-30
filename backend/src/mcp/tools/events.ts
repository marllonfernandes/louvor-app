import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { formatEventWhatsAppMessage, generateEventsForMonth } from '../domainUtils.js';
import { LouvorStore } from '../store.js';
import { WorshipEvent } from '../types.js';
import {
  confirmationStatusEnum,
  errorResult,
  eventSongItemSchema,
  eventTypeEnum,
  genId,
  jsonResult,
  mergeDefined,
} from './helpers.js';

export function registerEventTools(server: McpServer, store: LouvorStore): void {
  server.registerTool(
    'list_events',
    {
      title: 'Listar Escalas e Eventos',
      description: 'Lista eventos/escalas com filtros opcionais por período, tipo ou equipe.',
      inputSchema: {
        fromDate: z.string().optional().describe('Data inicial YYYY-MM-DD'),
        toDate: z.string().optional().describe('Data final YYYY-MM-DD'),
        type: eventTypeEnum.optional(),
        team: z.string().optional(),
      },
    },
    async ({ fromDate, toDate, type, team }) => {
      let events = await store.listEvents();
      if (fromDate) events = events.filter((e) => e.date >= fromDate);
      if (toDate) events = events.filter((e) => e.date <= toDate);
      if (type) events = events.filter((e) => e.type === type);
      if (team) {
        const t = team.toLowerCase();
        events = events.filter((e) => (e.team || '').toLowerCase().includes(t));
      }
      events.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
      return jsonResult({ total: events.length, events });
    }
  );

  server.registerTool(
    'get_event',
    {
      title: 'Obter Detalhes do Evento',
      description: 'Busca um evento/escala específico pelo ID.',
      inputSchema: { eventId: z.string() },
    },
    async ({ eventId }) => {
      const evt = await store.getDoc<WorshipEvent>('events', eventId);
      if (!evt) return errorResult(`Evento "${eventId}" não encontrado.`);
      return jsonResult(evt);
    }
  );

  server.registerTool(
    'create_event',
    {
      title: 'Criar Evento / Escala',
      description: 'Cria um novo culto, ensaio ou evento na agenda com equipe, integrantes e setlist.',
      inputSchema: {
        title: z.string().min(1),
        type: eventTypeEnum.optional(),
        date: z.string().describe('YYYY-MM-DD'),
        time: z.string().describe('HH:mm'),
        location: z.string().optional(),
        team: z.string().optional(),
        confirmed: z.record(z.string(), confirmationStatusEnum).optional(),
        songIds: z.array(z.string()).optional(),
        songItems: z.array(eventSongItemSchema).optional(),
        songBlocksOrder: z.array(z.string()).optional(),
        notes: z.string().optional(),
      },
    },
    async (args) => {
      const event: WorshipEvent = {
        id: genId('evt'),
        title: args.title,
        type: args.type ?? 'culto',
        date: args.date,
        time: args.time,
        location: args.location ?? 'Templo Principal',
        team: args.team,
        confirmed: args.confirmed ?? {},
        songIds: args.songIds ?? args.songItems?.map((i) => i.songId) ?? [],
        songItems: args.songItems ?? [],
        songBlocksOrder: args.songBlocksOrder,
        notes: args.notes,
        createdAt: Date.now(),
      };
      return jsonResult(await store.saveDoc('events', event));
    }
  );

  server.registerTool(
    'update_event',
    {
      title: 'Atualizar Evento / Escala',
      description: 'Edita dados de um evento existente (título, data, horário, local, equipe, setlist, notas).',
      inputSchema: {
        eventId: z.string(),
        title: z.string().optional(),
        type: eventTypeEnum.optional(),
        date: z.string().optional(),
        time: z.string().optional(),
        location: z.string().optional(),
        team: z.string().optional(),
        confirmed: z.record(z.string(), confirmationStatusEnum).optional(),
        justifications: z.record(z.string(), z.string()).optional(),
        songIds: z.array(z.string()).optional(),
        songItems: z.array(eventSongItemSchema).optional(),
        songBlocksOrder: z.array(z.string()).optional(),
        notes: z.string().optional(),
      },
    },
    async ({ eventId, ...updates }) => {
      const existing = await store.getDoc<WorshipEvent>('events', eventId);
      if (!existing) return errorResult(`Evento "${eventId}" não encontrado.`);
      const next = mergeDefined(existing, updates);
      next.id = eventId;
      return jsonResult(await store.replaceDoc('events', next));
    }
  );

  server.registerTool(
    'delete_event',
    {
      title: 'Excluir Evento / Escala',
      description: 'Remove um evento da agenda pelo ID.',
      inputSchema: { eventId: z.string() },
    },
    async ({ eventId }) => {
      const deleted = await store.deleteDoc('events', eventId);
      if (!deleted) return errorResult(`Evento "${eventId}" não encontrado.`);
      return jsonResult({ deleted: true, eventId });
    }
  );

  server.registerTool(
    'update_event_presence',
    {
      title: 'Atualizar Presença na Escala',
      description:
        'Define o status de presença (accepted, declined, pending) de um integrante em um evento, com justificativa opcional.',
      inputSchema: {
        eventId: z.string(),
        memberId: z.string(),
        status: confirmationStatusEnum,
        justification: z.string().optional(),
      },
    },
    async ({ eventId, memberId, status, justification }) => {
      const existing = await store.getDoc<WorshipEvent>('events', eventId);
      if (!existing) return errorResult(`Evento "${eventId}" não encontrado.`);

      const confirmed = { ...(existing.confirmed || {}), [memberId]: status };
      const justifications = { ...(existing.justifications || {}) };
      if (status === 'declined' && justification) {
        justifications[memberId] = justification;
      } else if (status !== 'declined') {
        delete justifications[memberId];
      }

      const updated = await store.replaceDoc('events', {
        ...existing,
        confirmed,
        justifications,
      });
      return jsonResult(updated);
    }
  );

  server.registerTool(
    'generate_month_agenda',
    {
      title: 'Gerar Agenda Mensal Automática',
      description:
        'Gera os cultos e ensaios fixos de um mês/ano conforme as regras da igreja.',
      inputSchema: {
        year: z.number().int().min(2020).max(2100),
        month: z.number().int().min(1).max(12),
        saveToDatabase: z.boolean().default(false),
      },
    },
    async ({ year, month, saveToDatabase }) => {
      const existing = await store.listEvents();
      const generated = generateEventsForMonth(year, month, existing);
      if (!saveToDatabase) {
        return jsonResult({ saved: false, count: generated.length, events: generated });
      }
      const savedEvents: WorshipEvent[] = [];
      for (const item of generated) {
        const saved = await store.saveDoc('events', { ...item, id: genId('evt') });
        savedEvents.push(saved);
      }
      return jsonResult({ saved: true, count: savedEvents.length, events: savedEvents });
    }
  );

  server.registerTool(
    'format_event_whatsapp',
    {
      title: 'Formatar Escala para WhatsApp',
      description: 'Gera a mensagem formatada da escala completa pronta para enviar no grupo do WhatsApp.',
      inputSchema: { eventId: z.string() },
    },
    async ({ eventId }) => {
      const [event, songs, members, settings] = await Promise.all([
        store.getDoc<WorshipEvent>('events', eventId),
        store.listSongs(),
        store.listMembers(),
        store.getSettings(),
      ]);
      if (!event) return errorResult(`Evento "${eventId}" não encontrado.`);
      const text = formatEventWhatsAppMessage(event, songs, members, settings);
      return jsonResult({ eventId, text });
    }
  );
}
