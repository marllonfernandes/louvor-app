import dotenv from 'dotenv';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createLouvorMcpServer } from './createServer.js';

// Silencia saída do dotenv para não corromper o canal JSON-RPC em stdout
dotenv.config({ quiet: true });

async function main() {
  const server = createLouvorMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[LouvorMCP] Servidor MCP iniciado via stdio.');
}

main().catch((err) => {
  console.error('[LouvorMCP] Erro fatal ao iniciar via stdio:', err);
  process.exit(1);
});
