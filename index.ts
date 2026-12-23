import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server/app.js';

const app = createApiApp();

export default async function handler(
  req: IncomingMessage & { url?: string; body?: unknown; _body?: boolean },
  res: ServerResponse
) {
  try {
    if (typeof req.url === 'string') {
      try {
        const parsed = new URL(req.url, 'http://localhost');
        const route = parsed.searchParams.get('__route');
        if (route !== null) {
          parsed.searchParams.delete('__route');
          const cleanRoute = route.replace(/^\/+/, '');
          const qs = parsed.searchParams.toString();
          req.url = `/api/${cleanRoute}${qs ? `?${qs}` : ''}`;
        } else if (!req.url.startsWith('/api')) {
          req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
        }
      } catch {
        // Leave req.url intact if malformed
      }
    }

    if (req.body !== undefined && typeof req.body === 'object' && req.body !== null) {
      req._body = true;
    }

    await new Promise<void>((resolve) => {
      const done = () => resolve();
      res.once('finish', done);
      res.once('close', done);
      app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
    });
  } catch (err) {
    console.error('Vercel API handler error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : 'Internal server error.',
        })
      );
    }
  }
}
