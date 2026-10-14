import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleApiRequest } from './src/server/apiHandlers.ts';
import { startScheduler } from './src/server/schedulerService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

// API route middleware delegating to our unified apiHandlers with originalUrl preservation
app.use('/api', (req, res, next) => {
  // Ensure req.url preserves full pathname if stripped by express mount prefix
  const original = req.originalUrl || req.url || '';
  if (!req.url.startsWith('/api') && original.startsWith('/api')) {
    req.url = original;
  }
  const handled = handleApiRequest(req, res);
  if (!handled && !res.headersSent) {
    res.status(404).json({ error: 'Endpoint not found' });
  }
});

// Unknown API routes that somehow bypassed the middleware must always return JSON 404, never frontend HTML
app.all('/api/*', (req, res) => {
  if (!res.headersSent) {
    res.status(404).json({ error: 'Endpoint not found' });
  }
});

// Serve frontend static assets from dist
const distPath = path.resolve(__dirname, 'dist');
app.use(express.static(distPath));

// Fallback to index.html for client-side routing
app.get('*', (req, res) => {
  res.sendFile(path.join(distPath, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`CP Pulse server running on http://0.0.0.0:${PORT}`);
  startScheduler();
});
