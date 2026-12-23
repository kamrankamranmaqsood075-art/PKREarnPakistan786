import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { assertAdTokenSecretConfigured, createApiApp } from './server/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    assertAdTokenSecretConfigured();
  }
  const app = createApiApp();
  const port = Number(process.env.PORT || 3000);

  if (!isProd) {
    app.get('/PKR_Earn_Pakistan_COMPLETE.zip', (_req, res, next) => {
      const zipPath = path.resolve(__dirname, 'PKR_Earn_Pakistan_COMPLETE.zip');
      if (fs.existsSync(zipPath)) {
        return res.download(zipPath, 'PKR_Earn_Pakistan_COMPLETE.zip');
      }
      return next();
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        return res.sendFile(indexFile);
      }
      return res.status(404).send('Build output missing. Run npm run build.');
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`PKR EARN PAKISTAN server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
