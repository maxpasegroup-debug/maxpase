import type { Connection, Schema } from "mongoose";

export const schemas: Record<string, Schema>;
export function registerModels(connection: Connection): Connection["models"];
