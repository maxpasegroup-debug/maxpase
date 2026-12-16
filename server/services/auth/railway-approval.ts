import { createHash, createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { AccessError } from "@server/services/authorization/engine";

export const railwayOrigin = "https://backboard.railway.com";
export const approvalOrigin = "https://nicejobs.online";
export const callbackPath = "/api/jobs/admin/railway-approval/callback";
export const permissionPanel = "/admin/workspaces/admin-permissions";

export function railwaySettings(env: NodeJS.ProcessEnv = process.env) {
  const clientId = env.NICEJOBS_RAILWAY_CLIENT_ID, secret = env.NICEJOBS_RAILWAY_CLIENT_SECRET;
  const workspaceId = env.NICEJOBS_RAILWAY_WORKSPACE_ID, approverId = env.NICEJOBS_RAILWAY_APPROVER_ID;
  if (!clientId || !secret || !workspaceId || !approverId || !env.AUTH_SECRET || env.AUTH_SECRET.length < 32) return null;
  return { clientId, secret, workspaceId, approverId, signingKey: env.AUTH_SECRET };
}
export type RailwaySettings = NonNullable<ReturnType<typeof railwaySettings>>;
export const digest = (value: string) => createHash("sha256").update(value).digest("base64url");

function verifier(settings: RailwaySettings, state: string, sessionId: string) {
  return createHmac("sha256", settings.signingKey).update(JSON.stringify(["railway-approval-pkce-v1", sessionId, state])).digest("base64url");
}

export function beginRailwaySignIn(settings: RailwaySettings, sessionId: string) {
  const state = randomBytes(32).toString("base64url");
  const url = new URL("/oauth/auth", railwayOrigin);
  url.search = new URLSearchParams({ client_id: settings.clientId, redirect_uri: approvalOrigin + callbackPath,
    response_type: "code", scope: "openid email profile workspace:viewer", prompt: "consent", state,
    code_challenge: digest(verifier(settings, state, sessionId)), code_challenge_method: "S256" }).toString();
  return { url: url.href, stateHash: digest(state) };
}

async function railwayRequest(path: string, options: RequestInit, transport: typeof fetch) {
  const response = await transport(railwayOrigin + path, { ...options, method: "POST", cache: "no-store",
    redirect: "error", signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new AccessError("Railway verification failed. Start a new approval.");
  return response.json() as Promise<unknown>;
}

export async function verifyRailwayAdmin(settings: RailwaySettings, sessionId: string, state: string, code: string, transport = fetch) {
  const credentials = Buffer.from(settings.clientId + ":" + settings.secret).toString("base64");
  const tokens = z.object({ access_token: z.string().min(1), token_type: z.string().regex(/^bearer$/i) }).parse(
    await railwayRequest("/oauth/token", { headers: { Authorization: "Basic " + credentials },
      body: new URLSearchParams({ grant_type: "authorization_code", redirect_uri: approvalOrigin + callbackPath, code,
        code_verifier: verifier(settings, state, sessionId) }) }, transport));
  const result = z.object({ errors: z.never().optional(), data: z.object({ me: z.object({ id: z.string() }),
    workspace: z.object({ id: z.string(), members: z.array(z.object({ id: z.string(), role: z.string() })) }) }) }).parse(
    await railwayRequest("/graphql/v2", { headers: { Authorization: "Bearer " + tokens.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ query: "query Approval($workspaceId:String!){me{id} workspace(workspaceId:$workspaceId){id members{id role}}}",
        variables: { workspaceId: settings.workspaceId } }) }, transport));
  const { me, workspace } = result.data;
  if (me.id !== settings.approverId || workspace.id !== settings.workspaceId ||
      !workspace.members.some(member => member.id === me.id && member.role === "ADMIN")) {
    throw new AccessError("Sign in with the designated administrator of the NICEJOBS Railway workspace.");
  }
  return me.id;
}
