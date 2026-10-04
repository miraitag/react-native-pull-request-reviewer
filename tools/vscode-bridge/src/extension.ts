/**
 * Puente local entre el Revisor RN y GitHub Copilot.
 *
 * Usa la Language Model API de VS Code (vscode.lm) con la licencia de Copilot
 * de quien tiene VS Code abierto: no hay API keys ni endpoints nuevos. El
 * servidor sólo escucha en 127.0.0.1 y exige un token compartido.
 *
 *   GET  /v1/health    → { ok, models: string[] }
 *   POST /v1/complete  → body { system, user } → { text }
 */
import * as http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import * as vscode from 'vscode';

const MAX_BODY = 2 * 1024 * 1024;
let server: http.Server | null = null;
let status: vscode.StatusBarItem;
let output: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext): void {
  output = vscode.window.createOutputChannel('Revisor RN · Puente');
  status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  status.command = 'rnReviewerBridge.status';
  context.subscriptions.push(
    output,
    status,
    vscode.commands.registerCommand('rnReviewerBridge.start', () => start()),
    vscode.commands.registerCommand('rnReviewerBridge.stop', () => stop()),
    vscode.commands.registerCommand('rnReviewerBridge.status', async () => {
      const models = await listModels();
      void vscode.window.showInformationMessage(server ? `Puente activo en 127.0.0.1:${config().port} · modelos: ${models.join(', ') || 'ninguno'}` : 'Puente detenido');
    }),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('rnReviewerBridge') && server) { stop(); start(); } }),
  );
  if (config().autoStart) start();
}

export function deactivate(): void {
  stop();
}

function config() {
  const c = vscode.workspace.getConfiguration('rnReviewerBridge');
  return { autoStart: c.get<boolean>('autoStart', true), modelFamily: c.get<string>('modelFamily', ''), port: c.get<number>('port', 4318), token: c.get<string>('token', '') };
}

function start(): void {
  if (server) return;
  const { port, token } = config();
  if (!token) {
    status.text = '$(warning) Revisor RN';
    status.tooltip = 'Configura rnReviewerBridge.token para iniciar el puente';
    status.show();
    void vscode.window.showWarningMessage('Revisor RN: define "rnReviewerBridge.token" (igual a COPILOT_BRIDGE_TOKEN) para iniciar el puente.');
    return;
  }
  server = http.createServer((req, res) => void handle(req, res, token));
  server.on('error', (e) => {
    output.appendLine(`Error del servidor: ${e.message}`);
    void vscode.window.showErrorMessage(`Revisor RN: no se pudo abrir el puerto ${port} (${e.message}).`);
    server = null;
    status.hide();
  });
  server.listen(port, '127.0.0.1', () => {
    status.text = '$(copilot) Revisor RN';
    status.tooltip = `Puente Copilot en 127.0.0.1:${port}`;
    status.show();
    output.appendLine(`Puente escuchando en 127.0.0.1:${port}`);
  });
}

function stop(): void {
  server?.close();
  server = null;
  status?.hide();
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse, token: string): Promise<void> {
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (!safeEqual(String(req.headers['x-bridge-token'] ?? ''), token)) return send(401, { error: 'token inválido' });

  try {
    if (req.method === 'GET' && req.url === '/v1/health') return send(200, { models: await listModels(), ok: true });
    if (req.method === 'POST' && req.url === '/v1/complete') {
      const body = JSON.parse(await readBody(req)) as { system?: string; user?: string };
      if (!body.user) return send(400, { error: 'falta "user"' });
      const t0 = Date.now();
      const text = await complete(body.system ?? '', body.user);
      output.appendLine(`complete · ${body.user.length} chars → ${text.length} chars · ${Date.now() - t0} ms`);
      return send(200, { text });
    }
    return send(404, { error: 'ruta no encontrada' });
  } catch (e) {
    const err = e as Error;
    output.appendLine(`Error: ${err.message}`);
    const code = err instanceof vscode.LanguageModelError && err.code === vscode.LanguageModelError.NoPermissions().code ? 403 : 500;
    return send(code, { error: err.message });
  }
}

async function selectModel(): Promise<vscode.LanguageModelChat> {
  const family = config().modelFamily;
  const models = await vscode.lm.selectChatModels(family ? { family, vendor: 'copilot' } : { vendor: 'copilot' });
  const model = models[0];
  if (!model) throw new Error(family ? `No hay modelo de Copilot con familia "${family}".` : 'No hay modelos de Copilot disponibles (¿sesión de Copilot iniciada?).');
  return model;
}

async function listModels(): Promise<string[]> {
  try {
    return (await vscode.lm.selectChatModels({ vendor: 'copilot' })).map((m) => m.family);
  } catch {
    return [];
  }
}

async function complete(system: string, user: string): Promise<string> {
  const model = await selectModel();
  // La API no tiene rol "system": se antepone como primer mensaje de usuario.
  const messages = [vscode.LanguageModelChatMessage.User(system ? `${system}\n\n---\n\n${user}` : user)];
  const cts = new vscode.CancellationTokenSource();
  const timer = setTimeout(() => cts.cancel(), 170_000);
  try {
    const response = await model.sendRequest(messages, { justification: 'El Revisor RN revisa un commit contra las skills del equipo.' }, cts.token);
    let text = '';
    for await (const chunk of response.text) text += chunk;
    return text;
  } finally {
    clearTimeout(timer);
    cts.dispose();
  }
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('cuerpo demasiado grande')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
