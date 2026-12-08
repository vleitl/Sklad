import "server-only";
import { asUser } from "@/lib/db";

export const getLocations = (userId: string) =>
  asUser(userId, (tx) => tx.selectFrom("locations").select(["id", "code", "name", "active"]).orderBy("code").execute());

export const getParts = (userId: string) =>
  asUser(userId, (tx) => tx.selectFrom("parts").select(["id", "code", "name", "unit", "active"]).orderBy("code").execute());
