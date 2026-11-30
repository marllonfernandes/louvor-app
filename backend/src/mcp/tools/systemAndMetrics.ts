import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { computeMinistryMetrics } from '../domainUtils.js';
import { LouvorStore } from '../store.js';
import { jsonResult } from './helpers.js';

export function registerSystemAndMetricsTools(server: McpServer, store: LouvorStore): void {
  server.registerTool(
    'get_system_status',
    {
      title: 'Status do Sistema MCP',
      description:
        'Retorna o modo de operação atual (firestore, local ou memory), projectId, databaseId e caminho do fallback local.',
      inputSchema: {},
    },
    async () => jsonResult(await store.getStatus())
  );

  server.registerTool(
    'get_church_settings',
    {
      title: 'Obter Configurações da Igreja',
      description: 'Retorna o nome da igreja e do ministério de louvor.',
      inputSchema: {},
    },
    async () => jsonResult(await store.getSettings())
  );

  server.registerTool(
    'update_church_settings',
    {
      title: 'Atualizar Configurações da Igreja',
      description: 'Atualiza o nome da igreja e/ou do ministério de louvor.',
      inputSchema: {
        churchName: z.string().min(1).optional(),
        ministryName: z.string().optional(),
        updatedBy: z.string().optional(),
      },
    },
    async (args) => jsonResult(await store.updateSettings(args))
  );

  server.registerTool(
    'get_ministry_metrics',
    {
      title: 'Métricas e Estatísticas do Ministério',
      description:
        'Calcula o ranking de músicas mais tocadas, ranking de participação dos integrantes e distribuição de tons musicais.',
      inputSchema: {},
    },
    async () => {
      const [events, songs, members] = await Promise.all([
        store.listEvents(),
        store.listSongs(),
        store.listMembers(),
      ]);
      return jsonResult(computeMinistryMetrics(events, songs, members));
    }
  );
}
