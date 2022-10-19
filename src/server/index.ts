import { createRentDatabase } from '../db/database.js';
import { createRentLedgerApp } from './app.js';

const PORT = Number(process.env.PORT ?? 4010);

async function main(): Promise<void> {
  const db = await createRentDatabase();
  const app = createRentLedgerApp(db);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[RentLedger Lite] Listening on http://0.0.0.0:${PORT}`);
  });
}

void main();
