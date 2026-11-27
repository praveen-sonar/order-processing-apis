import { createApp } from './app.js';
import { seed } from './seed.js';

const port = Number(process.env.PORT) || 3000;

if (process.env.SEED !== 'false') {
  seed();
}

createApp().listen(port, () => {
  console.log(`Order Processing APIs listening on http://localhost:${port}`);
});
