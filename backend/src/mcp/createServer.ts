import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { louvorStore, LouvorStore } from './store.js';
import { registerLouvorResources } from './resources.js';
import { registerSystemAndMetricsTools } from './tools/systemAndMetrics.js';
import { registerEventTools } from './tools/events.js';
import { registerSongTools } from './tools/songs.js';
import { registerAdoptionTools } from './tools/adoption.js';
import { registerTeamTools } from './tools/team.js';
import { registerNoticeTools } from './tools/notices.js';
import { errorResult } from './tools/helpers.js';

export type McpSystemRole = 'Admin' | 'Editor' | 'Viewer';

export interface McpAuthContext {
  systemRole: McpSystemRole;
  scope: string;
  sub?: string;
  email?: string;
}

const DEFAULT_ADMIN_CONTEXT: McpAuthContext = {
  systemRole: 'Admin',
  scope: 'louvor:read louvor:write',
  sub: 'local-admin',
};

const ROLE_RANK: Record<McpSystemRole, number> = {
  Viewer: 1,
  Editor: 2,
  Admin: 3,
};

interface ToolPolicy {
  minRole: McpSystemRole;
  scope: 'louvor:read' | 'louvor:write';
}

const READ_VIEWER: ToolPolicy = { minRole: 'Viewer', scope: 'louvor:read' };
const WRITE_VIEWER: ToolPolicy = { minRole: 'Viewer', scope: 'louvor:write' };
const WRITE_EDITOR: ToolPolicy = { minRole: 'Editor', scope: 'louvor:write' };
const WRITE_ADMIN: ToolPolicy = { minRole: 'Admin', scope: 'louvor:write' };

const TOOL_POLICIES: Record<string, ToolPolicy> = {
  // System & Metrics
  get_system_status: READ_VIEWER,
  get_church_settings: READ_VIEWER,
  get_ministry_metrics: READ_VIEWER,
  update_church_settings: WRITE_EDITOR,
  // Events
  list_events: READ_VIEWER,
  get_event: READ_VIEWER,
  format_event_whatsapp: READ_VIEWER,
  update_event_presence: WRITE_VIEWER,
  create_event: WRITE_EDITOR,
  update_event: WRITE_EDITOR,
  generate_month_events: WRITE_EDITOR,
  delete_event: WRITE_ADMIN,
  // Songs
  list_songs: READ_VIEWER,
  get_song: READ_VIEWER,
  transpose_song_lyrics: READ_VIEWER,
  transpose_chord: READ_VIEWER,
  create_song: WRITE_EDITOR,
  update_song: WRITE_EDITOR,
  import_youtube_playlist: WRITE_EDITOR,
  delete_song: WRITE_ADMIN,
  // Adoption
  list_adoption_songs: READ_VIEWER,
  suggest_adoption_song: WRITE_VIEWER,
  vote_adoption_song: WRITE_VIEWER,
  approve_adoption_song: WRITE_EDITOR,
  reject_adoption_song: WRITE_EDITOR,
  // Team & Members
  list_members: READ_VIEWER,
  get_member: READ_VIEWER,
  list_teams: READ_VIEWER,
  create_member_reminder_link: READ_VIEWER,
  create_team: WRITE_EDITOR,
  update_team: WRITE_EDITOR,
  delete_team: WRITE_ADMIN,
  create_member: WRITE_ADMIN,
  update_member: WRITE_ADMIN,
  delete_member: WRITE_ADMIN,
  // Notices & Notifications
  list_notices: READ_VIEWER,
  list_notifications: READ_VIEWER,
  create_notice: WRITE_EDITOR,
  update_notice: WRITE_EDITOR,
  delete_notice: WRITE_EDITOR,
  create_notification: WRITE_EDITOR,
};

function hasToolPermission(auth: McpAuthContext, toolName: string): boolean {
  const policy = TOOL_POLICIES[toolName] ?? WRITE_ADMIN; // Fail-closed para tools não mapeadas
  const scopes = new Set(auth.scope.split(/\s+/).filter(Boolean));
  if (!scopes.has(policy.scope)) return false;
  return (ROLE_RANK[auth.systemRole] ?? 0) >= ROLE_RANK[policy.minRole];
}

export function createLouvorMcpServer(
  store: LouvorStore = louvorStore,
  authContext: McpAuthContext = DEFAULT_ADMIN_CONTEXT
): McpServer {
  const server = new McpServer({
    name: 'louvor-app-mcp',
    version: '1.0.0',
  });

  const originalRegisterTool = server.registerTool.bind(server) as (
    name: string,
    config: unknown,
    cb: (...args: unknown[]) => Promise<unknown>
  ) => unknown;

  (server as unknown as { registerTool: typeof originalRegisterTool }).registerTool = (
    name,
    config,
    cb
  ) => {
    return originalRegisterTool(name, config, async (...args: unknown[]) => {
      if (!hasToolPermission(authContext, name)) {
        console.warn(
          `[LouvorMCP] Acesso negado à tool "${name}" para sub=${authContext.sub || 'unknown'} role=${authContext.systemRole} scope="${authContext.scope}"`
        );
        return errorResult(
          `Acesso negado: seu perfil (${authContext.systemRole}) ou escopo (${authContext.scope}) não tem permissão para "${name}".`
        );
      }
      return cb(...args);
    });
  };

  registerLouvorResources(server, store);
  registerSystemAndMetricsTools(server, store);
  registerEventTools(server, store);
  registerSongTools(server, store);
  registerAdoptionTools(server, store);
  registerTeamTools(server, store);
  registerNoticeTools(server, store);

  return server;
}
