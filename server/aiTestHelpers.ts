import express, { type Express } from "express";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { registerRoutes } from "./routes";
import { storage } from "./storage";
import { pool } from "./db";
import { seedRolesForCompany } from "./lib/permissions/seed";

export interface TestApp {
  baseUrl: string;
  server: Server;
  companyId: number;
  userId: number;
  close: () => Promise<void>;
}

let registered: { app: Express; server: Server; baseUrl: string } | null = null;

async function getOrCreateBaseApp(): Promise<{ app: Express; server: Server; baseUrl: string }> {
  if (registered) return registered;

  const app = express();
  app.use(express.json({ limit: "10mb" }));

  // Lightweight session shim: tests set `x-test-user-id` header and we attach session.
  app.use((req: any, _res, next) => {
    const uid = Number(req.header("x-test-user-id") || 0);
    req.session = { userId: uid || undefined };
    next();
  });

  const server = createServer(app);
  await registerRoutes(server, app);

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  registered = { app, server, baseUrl };
  return registered;
}

let counter = 0;

export async function createTestCompanyAndUser(): Promise<TestApp> {
  const base = await getOrCreateBaseApp();
  const id = ++counter;
  const stamp = `${Date.now()}-${id}-${Math.random().toString(36).slice(2, 7)}`;

  const company = await storage.createCompany({ name: `Test Co ${stamp}` });
  await seedRolesForCompany(company.id);
  const user = await storage.createUser({
    email: `test+${stamp}@example.test`,
    password: "x",
    name: `Tester ${id}`,
    role: "super_admin",
    companyId: company.id,
    verifiedAt: new Date(),
  });

  return {
    baseUrl: base.baseUrl,
    server: base.server,
    companyId: company.id,
    userId: user.id,
    close: async () => {
      // Best-effort cleanup; intentionally minimal because schema cascades are not all set.
    },
  };
}

export async function shutdownTestApp() {
  if (registered) {
    await new Promise<void>((resolve) => registered!.server.close(() => resolve()));
    registered = null;
  }
  try { await pool.end(); } catch {}
}

export function authedFetch(app: TestApp, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers || {});
  headers.set("x-test-user-id", String(app.userId));
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return fetch(`${app.baseUrl}${path}`, { ...init, headers });
}
