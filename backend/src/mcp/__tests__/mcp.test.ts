import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  transposeChord,
  transposeKey,
  transposeLyrics,
  generateEventsForMonth,
} from '@louvor/shared';
import { InMemoryRepository } from '../adapters/inMemoryRepository.js';
import { LouvorStore } from '../store.js';
import { createLouvorMcpServer } from '../createServer.js';

test('shared domain: transposição de tons, acordes e cifras', () => {
  assert.equal(transposeKey('C', 2), 'D');
  assert.equal(transposeKey('Am', -2), 'Gm');
  assert.equal(transposeChord('D/F#', 2), 'E/G#');
  assert.equal(
    transposeLyrics('[Refrão]\n[G]Te amo, [C]Deus', 2),
    '[Refrão]\n[A]Te amo, [D]Deus'
  );
});

test('shared domain: geração de agenda mensal respeita domingos e evita duplicatas', () => {
  const firstPass = generateEventsForMonth(2026, 12, []);
  assert.ok(firstPass.length > 0);
  const firstSunday = firstPass.find((e) => e.date === '2026-12-06');
  assert.equal(firstSunday?.title, 'Santa Ceia');
  assert.equal(firstSunday?.type, 'ceia');

  const existing = firstPass.map((e, i) => ({ ...e, id: `evt_${i}` }));
  const secondPass = generateEventsForMonth(2026, 12, existing);
  assert.equal(secondPass.length, 0);
});

test('MCP server com InMemoryRepository: fluxo completo de escalas, músicas e adoção', async () => {
  const repo = new InMemoryRepository();
  const store = new LouvorStore(repo);
  const server = createLouvorMcpServer(store);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(clientTransport.sessionId ? serverTransport : serverTransport);
  const client = new Client({ name: 'unit-test', version: '1.0.0' });
  await client.connect(clientTransport);

  const tools = await client.listTools();
  assert.equal(tools.tools.length, 41);

  const statusRes = await client.callTool({ name: 'get_system_status', arguments: {} });
  const statusJson = JSON.parse((statusRes.content as Array<{ text: string }>)[0].text);
  assert.equal(statusJson.mode, 'memory');

  // Sugere música para adoção, vota e aprova -> deve criar no repertório oficial
  const suggestRes = await client.callTool({
    name: 'suggest_adoption_song',
    arguments: {
      title: 'Grande É o Senhor',
      artist: 'Adhemar de Campos',
      suggestedKey: 'A',
      suggestedByUserId: 'mem_lider_1',
    },
  });
  const suggested = JSON.parse((suggestRes.content as Array<{ text: string }>)[0].text);
  assert.equal(suggested.status, 'voting');

  const approveRes = await client.callTool({
    name: 'approve_adoption_song',
    arguments: {
      adoptionId: suggested.id,
      officialKey: 'G',
      approvedByMemberName: 'Líder de Louvor',
    },
  });
  const approved = JSON.parse((approveRes.content as Array<{ text: string }>)[0].text);
  assert.equal(approved.approvedAdoption.status, 'approved');
  assert.equal(approved.createdSong.key, 'G');

  // Cria evento e atualiza presença
  const evtRes = await client.callTool({
    name: 'create_event',
    arguments: {
      title: 'Culto de Celebração',
      date: '2026-12-20',
      time: '18:30',
      songIds: [approved.createdSong.id],
    },
  });
  const createdEvt = JSON.parse((evtRes.content as Array<{ text: string }>)[0].text);

  const presenceRes = await client.callTool({
    name: 'update_event_presence',
    arguments: {
      eventId: createdEvt.id,
      memberId: 'mem_lider_1',
      status: 'accepted',
    },
  });
  const updatedEvt = JSON.parse((presenceRes.content as Array<{ text: string }>)[0].text);
  assert.equal(updatedEvt.confirmed.mem_lider_1, 'accepted');

  await client.close();
  await server.close();
});

test('MCP server RBAC: bloqueia Viewer de ações Admin/Editor e respeita escopo', async () => {
  const repo = new InMemoryRepository();
  const store = new LouvorStore(repo);
  const server = createLouvorMcpServer(store, {
    systemRole: 'Viewer',
    scope: 'louvor:read',
    sub: 'viewer_1',
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  const client = new Client({ name: 'rbac-test', version: '1.0.0' });
  await client.connect(clientTransport);

  // Leitura permitida para Viewer com louvor:read
  const listRes = await client.callTool({ name: 'list_songs', arguments: {} });
  assert.equal(Boolean(listRes.isError), false);

  // Escrita bloqueada sem louvor:write e sem role Admin/Editor
  const createMemberRes = await client.callTool({
    name: 'create_member',
    arguments: { name: 'Hacker', roles: ['Vocal'], systemRole: 'Admin' },
  });
  assert.equal(createMemberRes.isError, true);

  const suggestRes = await client.callTool({
    name: 'suggest_adoption_song',
    arguments: { title: 'Teste', artist: 'Artista' },
  });
  assert.equal(suggestRes.isError, true);

  await client.close();
  await server.close();
});
