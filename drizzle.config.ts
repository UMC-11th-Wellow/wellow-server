import { defineConfig } from 'drizzle-kit';
import { dbCredentials, loadEnv } from './src/config/env.js';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  casing: 'snake_case',
  dbCredentials: { ...dbCredentials(loadEnv()), ssl: false },
});
