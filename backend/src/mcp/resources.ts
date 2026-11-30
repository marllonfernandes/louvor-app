import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { computeMinistryMetrics } from './domainUtils.js';
import { LouvorStore } from './store.js';

export function registerLouvorResources(server: McpServer, store: LouvorStore): void {
  const registerJsonResource = (
    name: string,
    uri: string,
    title: string,
    description: string,
    loader: () => Promise<unknown>
  ) => {
    server.registerResource(
      name,
      uri,
      { title, description, mimeType: 'application/json' },
      async () => ({
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(await loader(), null, 2),
          },
        ],
      })
    );
  };

  registerJsonResource(
    'system-status',
    'louvor://status',
    'Status do Armazenamento e Conexão',
    'Mostra se o MCP está conectado ao Cloud Firestore ou usando fallback local JSON.',
    () => store.getStatus()
  );

  registerJsonResource(
    'church-settings',
    'louvor://settings',
    'Configurações da Igreja e Ministério',
    'Nome da igreja e do ministério de louvor.',
    () => store.getSettings()
  );

  registerJsonResource(
    'events-list',
    'louvor://events',
    'Escalas e Eventos',
    'Lista completa de cultos, ensaios e eventos cadastrados.',
    () => store.listEvents()
  );

  registerJsonResource(
    'songs-list',
    'louvor://songs',
    'Repertório Oficial',
    'Todas as músicas oficiais do ministério.',
    () => store.listSongs()
  );

  registerJsonResource(
    'adoption-songs-list',
    'louvor://adoption-songs',
    'Músicas para Adoção',
    'Canções sugeridas em votação, aprovadas ou rejeitadas.',
    () => store.listAdoptionSongs()
  );

  registerJsonResource(
    'members-list',
    'louvor://members',
    'Integrantes do Ministério',
    'Lista de integrantes, funções musicais e papéis no sistema.',
    () => store.listMembers()
  );

  registerJsonResource(
    'teams-list',
    'louvor://teams',
    'Times / Equipes Fixas',
    'Equipes pré-configuradas para escalas.',
    () => store.listTeams()
  );

  registerJsonResource(
    'notices-list',
    'louvor://notices',
    'Mural de Avisos',
    'Avisos fixados e comunicados da equipe.',
    () => store.listNotices()
  );

  registerJsonResource(
    'ministry-metrics',
    'louvor://metrics',
    'Métricas do Ministério',
    'Top músicas, ranking de integrantes e distribuição de tons.',
    async () => {
      const [events, songs, members] = await Promise.all([
        store.listEvents(),
        store.listSongs(),
        store.listMembers(),
      ]);
      return computeMinistryMetrics(events, songs, members);
    }
  );
}
