import { createRentDatabase } from '../db/database.js';
import { createRentLedgerApp } from './app.js';

const PORT = Number(process.env.PORT ?? 4010);

async function main(): Promise<void> {
  const db = await createRentDatabase();
