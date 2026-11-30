import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { createMemberReminderLink } from '../domainUtils.js';
import { LouvorStore } from '../store.js';
import { Member, Team, WorshipEvent } from '../types.js';
import { errorResult, genId, jsonResult, mergeDefined } from './helpers.js';

export function registerTeamTools(server: McpServer, store: LouvorStore): void {
  server.registerTool(
    'list_members',
    {
      title: 'Listar Integrantes',
      description: 'Lista os integrantes do ministério de louvor com filtros opcionais.',
      inputSchema: {
        role: z.string().optional(),
        activeOnly: z.boolean().optional(),
        search: z.string().optional(),
      },
    },
    async ({ role, activeOnly, search }) => {
      let members = await store.listMembers();
      if (activeOnly) members = members.filter((m) => m.active !== false);
      if (role) {
        const r = role.toLowerCase();
        members = members.filter(
          (m) =>
            m.role.toLowerCase().includes(r) ||
            (m.roles || []).some((x) => x.toLowerCase().includes(r))
        );
      }
      if (search) {
        const q = search.toLowerCase();
        members = members.filter(
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.role.toLowerCase().includes(q) ||
            (m.email || '').toLowerCase().includes(q)
        );
      }
      return jsonResult({ total: members.length, members });
    }
  );

  server.registerTool(
    'get_member',
    {
      title: 'Obter Integrante',
      description: 'Busca um integrante pelo ID.',
      inputSchema: { memberId: z.string() },
    },
    async ({ memberId }) => {
      const m = await store.getDoc<Member>('users', memberId);
      if (!m) return errorResult(`Integrante "${memberId}" não encontrado.`);
      return jsonResult(m);
    }
  );

  server.registerTool(
    'create_member',
    {
      title: 'Cadastrar Integrante',
      description: 'Adiciona um novo integrante ao ministério com funções musicais e papel de acesso.',
      inputSchema: {
        name: z.string().min(1),
        roles: z.array(z.string()).min(1),
        phone: z.string().default(''),
        email: z.string().optional(),
        systemRole: z.enum(['Admin', 'Editor', 'Viewer']).default('Viewer'),
        active: z.boolean().default(true),
      },
    },
    async (args) => {
      const member: Member = {
        id: genId('mem'),
        name: args.name,
        roles: args.roles,
        role: args.roles.join(', '),
        phone: args.phone,
        email: args.email,
        systemRole: args.systemRole,
        active: args.active,
      };
      return jsonResult(await store.saveDoc('users', member));
    }
  );

  server.registerTool(
    'update_member',
    {
      title: 'Atualizar Integrante',
      description: 'Atualiza dados, funções ou papel de acesso de um integrante.',
      inputSchema: {
        memberId: z.string(),
        name: z.string().optional(),
        roles: z.array(z.string()).optional(),
        phone: z.string().optional(),
        email: z.string().optional(),
        systemRole: z.enum(['Admin', 'Editor', 'Viewer']).optional(),
        active: z.boolean().optional(),
      },
    },
    async ({ memberId, roles, ...updates }) => {
      const existing = await store.getDoc<Member>('users', memberId);
      if (!existing) return errorResult(`Integrante "${memberId}" não encontrado.`);
      const next = mergeDefined(existing, updates);
      if (roles) {
        next.roles = roles;
        next.role = roles.join(', ');
      }
      next.id = memberId;
      return jsonResult(await store.replaceDoc('users', next));
    }
  );

  server.registerTool(
    'delete_member',
    {
      title: 'Excluir Integrante',
      description: 'Remove um integrante pelo ID.',
      inputSchema: { memberId: z.string() },
    },
    async ({ memberId }) => {
      const deleted = await store.deleteDoc('users', memberId);
      if (!deleted) return errorResult(`Integrante "${memberId}" não encontrado.`);
      return jsonResult({ deleted: true, memberId });
    }
  );

  server.registerTool(
    'create_member_whatsapp_reminder',
    {
      title: 'Gerar Link WhatsApp de Lembrete',
      description: 'Gera mensagem personalizada e link wa.me para lembrar um integrante sobre uma escala.',
      inputSchema: { memberId: z.string(), eventId: z.string() },
    },
    async ({ memberId, eventId }) => {
      const [member, event] = await Promise.all([
        store.getDoc<Member>('users', memberId),
        store.getDoc<WorshipEvent>('events', eventId),
      ]);
      if (!member) return errorResult(`Integrante "${memberId}" não encontrado.`);
      if (!event) return errorResult(`Evento "${eventId}" não encontrado.`);
      return jsonResult(createMemberReminderLink(member, event));
    }
  );

  server.registerTool(
    'list_teams',
    {
      title: 'Listar Times Fixos',
      description: 'Lista todas as equipes fixas de louvor cadastradas.',
      inputSchema: {},
    },
    async () => {
      const teams = await store.listTeams();
      return jsonResult({ total: teams.length, teams });
    }
  );

  server.registerTool(
    'create_team',
    {
      title: 'Criar Time Fixo',
      description: 'Cria uma nova equipe fixa com lista de IDs de integrantes.',
      inputSchema: {
        name: z.string().min(1),
        members: z.array(z.string()).default([]),
        color: z.string().optional(),
        description: z.string().optional(),
      },
    },
    async (args) => {
      const team: Team = {
        id: genId('team'),
        name: args.name,
        members: args.members,
        color: args.color,
        description: args.description,
      };
      return jsonResult(await store.saveDoc('teams', team));
    }
  );

  server.registerTool(
    'update_team',
    {
      title: 'Atualizar Time Fixo',
      description: 'Atualiza nome, membros, cor ou descrição de um time.',
      inputSchema: {
        teamId: z.string(),
        name: z.string().optional(),
        members: z.array(z.string()).optional(),
        color: z.string().optional(),
        description: z.string().optional(),
      },
    },
    async ({ teamId, ...updates }) => {
      const existing = await store.getDoc<Team>('teams', teamId);
      if (!existing) return errorResult(`Time "${teamId}" não encontrado.`);
      const next = mergeDefined(existing, updates);
      next.id = teamId;
      return jsonResult(await store.replaceDoc('teams', next));
    }
  );

  server.registerTool(
    'delete_team',
    {
      title: 'Excluir Time Fixo',
      description: 'Remove um time pelo ID.',
      inputSchema: { teamId: z.string() },
    },
    async ({ teamId }) => {
      const deleted = await store.deleteDoc('teams', teamId);
      if (!deleted) return errorResult(`Time "${teamId}" não encontrado.`);
      return jsonResult({ deleted: true, teamId });
    }
  );
}
