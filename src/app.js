import express from 'express';
import { fileURLToPath } from 'node:url';
import ordersRouter from './routes/orders.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { reset } from './repositories/orders.repository.js';
import { seed } from './seed.js';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

/** Builds the Express app without starting a server, so tests can use it directly. */
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use(express.static(publicDir));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'order-processing-apis' });
  });

  app.post('/api/admin/reset', (req, res) => {
    reset();
    seed();
    res.json({ status: 'reset' });
  });

  app.use('/api/orders', ordersRouter);
  app.use('/api', notFoundHandler);
  app.use(errorHandler);
  return app;
}
