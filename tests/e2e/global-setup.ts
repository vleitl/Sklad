import { E2E_DATABASE_URL, resetTestDatabase } from "../test-db";

export default async function globalSetup() {
  await resetTestDatabase(E2E_DATABASE_URL);
}
