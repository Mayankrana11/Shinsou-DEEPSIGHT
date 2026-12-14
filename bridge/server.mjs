#!/usr/bin/env node
/**
 * Shinsou DeepSight — Local UCI Engine Bridge
 *
 * Bridges browser WebSocket requests (strictly bound to 127.0.0.1) to local native
 * UCI chess engine executables (.exe / ELF / Mach-O), such as Stockfish, Torch,
 * Shinsou native builds, or any standard UCI binary.
 *
 * Usage:
 *   npm run bridge
 *   BRIDGE_PORT=8787 node bridge/server.mjs
 *
 * Configure your local binaries in `bridge/engines.local.json`
 * (copy from `bridge/engines.example.json`), or pass a direct `.exe` path from the UI.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const PORT = Number.parseInt(process.env.BRIDGE_PORT || '8787', 10);

function loadEngineProfiles() {
  const localPath = path.join(__dirname, 'engines.local.json');
  const examplePath = path.join(__dirname, 'engines.example.json');
  const target = fs.existsSync(localPath) ? localPath : examplePath;

  try {
    const raw = fs.readFileSync(target, 'utf8');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed.engines) ? parsed.engines : [];
    return list.map((eng) => ({
      ...eng,
      available: typeof eng.path === 'string' && fs.existsSync(eng.path),
    }));
  } catch (err) {
    console.warn('[bridge] Could not parse engine config:', err.message);
    return [];
  }
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

const httpServer = http.createServer(async (req, res) => {
  setCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (reqUrl.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'shinsou-deepsight-local-uci-bridge', port: PORT }));
    return;
  }

  if (reqUrl.pathname === '/engines') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ engines: loadEngineProfiles() }));
    return;
  }

  // Optional local CORS relay for Chess.com live/daily game callback URLs
  if (reqUrl.pathname.startsWith('/api/chesscom-callback/')) {
    const suffix = reqUrl.pathname.replace('/api/chesscom-callback/', '');
    if (!/^(live|daily)\/game\/\d+$/.test(suffix)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid Chess.com callback path' }));
      return;
    }
    try {
      const upstream = await fetch(`https://www.chess.com/callback/${suffix}`, {
        headers: { 'User-Agent': 'Shinsou-DeepSight/1.0' },
      });
      const text = await upstream.text();
      res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
      res.end(text);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Failed to fetch Chess.com game: ${err.message}` }));
    }
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws) => {
  let engineProc = null;
  let detectedName = 'Local UCI Engine';

  const send = (payload) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  const killEngine = () => {
    if (!engineProc) return;
    try {
      engineProc.stdin?.write('quit\n');
    } catch {
      // ignore
    }
    const procToKill = engineProc;
    engineProc = null;
    setTimeout(() => {
      if (!procToKill.killed) procToKill.kill();
    }, 250);
  };

  ws.on('message', (rawBuf) => {
    let msg;
    try {
      msg = JSON.parse(rawBuf.toString('utf8'));
    } catch {
      send({ type: 'error', message: 'Invalid JSON payload' });
      return;
    }

    if (msg.type === 'list_engines') {
      send({ type: 'engines', engines: loadEngineProfiles() });
      return;
    }

    if (msg.type === 'stop_engine') {
      killEngine();
      return;
    }

    if (msg.type === 'start_engine') {
      killEngine();
      const profiles = loadEngineProfiles();
      let targetPath = '';
      let targetArgs = [];
      let mergedOptions = {};

      if (typeof msg.customPath === 'string' && msg.customPath.trim()) {
        targetPath = msg.customPath.trim().replace(/^"(.*)"$/, '$1');
      } else if (typeof msg.engineId === 'string' && msg.engineId.trim()) {
        const found = profiles.find((p) => p.id === msg.engineId);
        if (!found) {
          send({ type: 'error', message: `Engine profile "${msg.engineId}" not found.` });
          return;
        }
        targetPath = found.path;
        targetArgs = Array.isArray(found.args) ? found.args : [];
        mergedOptions = { ...(found.defaultOptions || {}) };
        detectedName = found.name || detectedName;
      } else {
        const firstAvailable = profiles.find((p) => p.available);
        if (!firstAvailable) {
          send({
            type: 'error',
            message:
              'No available local engine binary configured. Add an executable path in the Local Engine dialog or bridge/engines.local.json.',
          });
          return;
        }
        targetPath = firstAvailable.path;
        targetArgs = Array.isArray(firstAvailable.args) ? firstAvailable.args : [];
        mergedOptions = { ...(firstAvailable.defaultOptions || {}) };
        detectedName = firstAvailable.name || detectedName;
      }

      if (!targetPath || !fs.existsSync(targetPath)) {
        send({
          type: 'error',
          message: `Executable not found on disk: "${targetPath}". Verify the path in Local Engine Settings.`,
        });
        return;
      }

      const stat = fs.statSync(targetPath);
      if (!stat.isFile()) {
        send({ type: 'error', message: `Path is not a file: "${targetPath}"` });
        return;
      }

      if (msg.options && typeof msg.options === 'object') {
        mergedOptions = { ...mergedOptions, ...msg.options };
      }

      try {
        engineProc = spawn(targetPath, targetArgs, {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        });
      } catch (err) {
        send({ type: 'error', message: `Failed to spawn engine: ${err.message}` });
        return;
      }

      let uciInitialized = false;
      const rl = readline.createInterface({ input: engineProc.stdout });

      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;

        if (trimmed.startsWith('id name ')) {
          detectedName = trimmed.slice('id name '.length).trim();
        }

        send({ type: 'uci_line', line: trimmed });

        if (!uciInitialized && trimmed === 'uciok') {
          uciInitialized = true;
          for (const [optName, optVal] of Object.entries(mergedOptions)) {
            if (/^[A-Za-z0-9 _-]+$/.test(optName)) {
              engineProc?.stdin?.write(`setoption name ${optName} value ${optVal}\n`);
            }
          }
          engineProc?.stdin?.write('isready\n');
        } else if (uciInitialized && trimmed === 'readyok') {
          send({ type: 'engine_ready', engineName: detectedName });
        }
      });

      engineProc.stderr?.on('data', (chunk) => {
        const errText = chunk.toString('utf8').trim();
        if (errText) console.error(`[engine stderr] ${errText}`);
      });

      engineProc.on('error', (err) => {
        send({ type: 'error', message: `Engine process error: ${err.message}` });
      });

      engineProc.on('exit', (code) => {
        send({ type: 'engine_exited', code });
        engineProc = null;
      });

      engineProc.stdin?.write('uci\n');
      return;
    }

    if (msg.type === 'uci') {
      if (!engineProc || !engineProc.stdin?.writable) {
        send({ type: 'error', message: 'No local engine process is currently running.' });
        return;
      }
      const command = String(msg.command || '').replace(/[\r\n]+/g, ' ').trim();
      if (command) {
        engineProc.stdin.write(`${command}\n`);
      }
    }
  });

  ws.on('close', () => {
    killEngine();
  });
});

httpServer.listen(PORT, HOST, () => {
  console.log('');
  console.log('==============================================================');
  console.log('  深層 Shinsou DeepSight — Local UCI Engine Bridge');
  console.log(`  WebSocket / HTTP listening on http://${HOST}:${PORT}`);
  console.log('  Bound strictly to 127.0.0.1 (localhost only)');
  console.log('==============================================================');
  console.log('');
});
