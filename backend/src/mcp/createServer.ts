import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { louvorStore, LouvorStore } from './store.js';
import { registerLouvorResources } from './resources.js';
import { registerSystemAndMetricsTools } from './tools/systemAndMetrics.js';
import { registerEventTools } from './tools/events.js';
import { registerSongTools } from './tools/songs.js';
import { registerAdoptionTools } from './tools/adoption.js';
import { registerTeamTools } from './tools/team.js';
import { registerNoticeTools } from './tools/notices.js';

export function createLouvorMcpServer(store: LouvorStore = louvorStore): McpServer {
  const server = new McpServer({
    name: 'louvor-app-mcp',
    version: '1.0.0',
  });

  registerLouvorResources(server, store);
  registerSystemAndMetricsTools(server, store);
  registerEventTools(server, store);
  registerSongTools(server, store);
  registerAdoptionTools(server, store);
  registerTeamTools(server, store);
  registerNoticeTools(server, store);

  return server;
}
