import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { LouvorStore } from '../store.js';
import { AppNotification, TeamNotice } from '../types.js';
import {
  errorResult,
  genId,
  jsonResult,
  mergeDefined,
  noticeCategoryEnum,
} from './helpers.js';

export function registerNoticeTools(server: McpServer, store: LouvorStore): void {
  server.registerTool(
    'list_notices',
    {
      title: 'Listar Avisos do Mural',
      description: 'Lista comunicados do mural de avisos (fixados primeiro).',
      inputSchema: {
        category: noticeCategoryEnum.optional(),
      },
    },
    async ({ category }) => {
      let notices = await store.listNotices();
      if (category) notices = notices.filter((n) => n.category === category);
      notices.sort(
        (a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.createdAt - a.createdAt
      );
      return jsonResult({ total: notices.length, notices });
    }
  );

  server.registerTool(
    'create_notice',
    {
      title: 'Criar Aviso no Mural',
      description: 'Publica um novo aviso no mural da equipe.',
      inputSchema: {
        title: z.string().min(1),
        message: z.string().min(1),
        category: noticeCategoryEnum.default('geral'),
        authorName: z.string().default('Líder de Louvor'),
        authorId: z.string().optional(),
        pinned: z.boolean().default(false),
        highlightText: z.string().optional(),
      },
    },
    async (args) => {
      const notice: TeamNotice = {
        id: genId('notice'),
        title: args.title,
        message: args.message,
        category: args.category,
        authorName: args.authorName,
        authorId: args.authorId,
        pinned: args.pinned,
        highlightText: args.highlightText,
        createdAt: Date.now(),
      };
      return jsonResult(await store.saveDoc('notices', notice));
    }
  );

  server.registerTool(
    'update_notice',
    {
      title: 'Atualizar Aviso',
      description: 'Edita um aviso do mural.',
      inputSchema: {
        noticeId: z.string(),
        title: z.string().optional(),
        message: z.string().optional(),
        category: noticeCategoryEnum.optional(),
        pinned: z.boolean().optional(),
        highlightText: z.string().optional(),
      },
    },
    async ({ noticeId, ...updates }) => {
      const existing = await store.getDoc<TeamNotice>('notices', noticeId);
      if (!existing) return errorResult(`Aviso "${noticeId}" não encontrado.`);
      const next = mergeDefined(existing, updates);
      next.id = noticeId;
      next.updatedAt = Date.now();
      return jsonResult(await store.replaceDoc('notices', next));
    }
  );

  server.registerTool(
    'delete_notice',
    {
      title: 'Excluir Aviso',
      description: 'Remove um aviso do mural pelo ID.',
      inputSchema: { noticeId: z.string() },
    },
    async ({ noticeId }) => {
      const deleted = await store.deleteDoc('notices', noticeId);
      if (!deleted) return errorResult(`Aviso "${noticeId}" não encontrado.`);
      return jsonResult({ deleted: true, noticeId });
    }
  );

  server.registerTool(
    'list_notifications',
    {
      title: 'Listar Notificações',
      description: 'Lista notificações registradas na central de notificações.',
      inputSchema: {},
    },
    async () => {
      const notifications = await store.listNotifications();
      notifications.sort((a, b) => b.createdAt - a.createdAt);
      return jsonResult({ total: notifications.length, notifications });
    }
  );

  server.registerTool(
    'create_notification',
    {
      title: 'Criar Notificação',
      description: 'Registra uma notificação na central para integrantes específicos ou todos (*).',
      inputSchema: {
        title: z.string().min(1),
        body: z.string().min(1),
        type: z
          .enum(['event_created', 'event_updated', 'presence_updated', 'repertoire_updated'])
          .default('event_updated'),
        eventId: z.string().optional(),
        eventTitle: z.string().optional(),
        eventDate: z.string().optional(),
        actorName: z.string().optional(),
        targetMembers: z.array(z.string()).default(['*']),
      },
    },
    async (args) => {
      const notif: AppNotification = {
        id: genId('notif'),
        title: args.title,
        body: args.body,
        type: args.type,
        eventId: args.eventId,
        eventTitle: args.eventTitle,
        eventDate: args.eventDate,
        actorName: args.actorName,
        targetMembers: args.targetMembers,
        readBy: [],
        createdAt: Date.now(),
      };
      return jsonResult(await store.saveDoc('notifications', notif));
    }
  );
}
