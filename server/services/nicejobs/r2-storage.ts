import { createHash } from "node:crypto";
import { byteRange } from "../../http/byte-range";
import { AwsClient } from "aws4fetch";
import { z } from "zod";
import { MAX_CONTENT_BYTES } from "./content-limits";

export class ContentStorageUnavailable extends Error {}
export class ContentObjectExists extends Error {}

export async function checkR2Readiness(env: NodeJS.ProcessEnv = process.env) {
  const settings = ["R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "NICEJOBS_R2_LOCAL_ENDPOINT"];
  if (env.NICEJOBS_ALLOW_UNCONFIGURED_R2 === "true" && env.NICEJOBS_WELCOME_STORAGE !== "r2" && settings.every(key => env[key] === undefined)) return;
  await r2ContentStorage(env).available();
}

export function r2ContentStorage(env: NodeJS.ProcessEnv = process.env) {
  return r2Storage(env, id => ({ path: "/content/" + z.uuid().parse(id) + ".blob", mime: "application/octet-stream" }));
}

const welcomeFilename = z.string().regex(/^(?:[a-z]{2,3}-v[1-9]\d{0,5}\.mp3|en-v1\.mp4|cover-v1\.webp)$/);

export function r2WelcomeStorage(env: NodeJS.ProcessEnv = process.env) {
  return r2Storage(env, id => {
    const name = welcomeFilename.parse(id);
    return { path: "/welcome/" + name, mime: name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".mp3") ? "audio/mpeg" : "image/webp" };
  });
}

function r2Storage(env: NodeJS.ProcessEnv, objectFor: (id: string) => { path: string; mime: string }) {
  const bucket = env.R2_BUCKET;
  const validBucket = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket ?? "");
  let endpoint: string | undefined, key = env.R2_ACCESS_KEY_ID, secret = env.R2_SECRET_ACCESS_KEY;
  if (env.NICEJOBS_R2_LOCAL_ENDPOINT) {
    const local = new URL(env.NICEJOBS_R2_LOCAL_ENDPOINT);
    if (env.NODE_ENV === "production" || local.protocol !== "http:" || local.hostname !== "127.0.0.1"
        || local.username || local.password || local.pathname !== "/" || local.search || local.hash) {
      throw new ContentStorageUnavailable("The development R2 emulator must use a loopback HTTP origin");
    }
    endpoint = local.origin;
    key = secret = "nicejobs-local-test";
  } else if (/^[a-f0-9]{32}$/.test(env.R2_ACCOUNT_ID ?? "")) {
    endpoint = `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  }
  const client = validBucket && endpoint && key && secret
    ? new AwsClient({ accessKeyId: key, secretAccessKey: secret, service: "s3", region: "auto", retries: 2 })
    : null;
  async function request(method: string, id?: string, body?: Uint8Array, headers: Record<string,string> = {}) {
    if (!client) throw new ContentStorageUnavailable("Private R2 storage is not configured");
    const object = id === undefined ? undefined : objectFor(id);
    const response = await client.fetch(`${endpoint}/${bucket}${object?.path ?? ""}`, {
      method, redirect: "error", headers: body && object ? { ...headers, "Content-Type": object.mime } : headers,
      ...(body ? { body: Buffer.from(body) } : {})
    });
    if (method === "PUT" && response.status === 412) throw new ContentObjectExists("Object already exists");
    if (!response.ok) throw new ContentStorageUnavailable(`R2 ${method} failed (HTTP ${response.status})`);
    return response;
  }
  function size(response: Response) {
    const header = response.headers.get("content-length");
    const length = Number(header);
    if (!header || !Number.isSafeInteger(length) || length < 1 || length > MAX_CONTENT_BYTES) throw new ContentStorageUnavailable("Invalid stored file size");
    return length;
  }
  return {
    configured: !!client,
    async write(id: string, bytes: Uint8Array) {
      if (!bytes.byteLength || bytes.byteLength > MAX_CONTENT_BYTES) throw new ContentStorageUnavailable("Invalid upload size");
      await request("PUT", id, bytes, { "If-None-Match": "*",
        "Content-MD5": createHash("md5").update(bytes).digest("base64"),
        "x-amz-meta-sha256": createHash("sha256").update(bytes).digest("hex") });
    },
    async read(id: string) {
      const response = await request("GET", id);
      const length = size(response);
      const data = Buffer.from(await response.arrayBuffer());
      if (data.length !== length) throw new ContentStorageUnavailable("Incomplete object");
      return data;
    },
    async verify(file: { id: string; bytes: number; digest: string }) {
      const response = await request("HEAD", file.id);
      if (size(response) !== file.bytes || response.headers.get("x-amz-meta-sha256") !== file.digest) {
        throw new ContentStorageUnavailable("R2 object does not match the authorized resource");
      }
    },
    async serve(file: { id: string; bytes: number; digest: string }, headers: Headers, range: string | null) {
      const { status, start, end } = byteRange(file.bytes, headers, range);
      if (status === 416) return new Response(null, { status, headers });
      const partial = status === 206;
      const response = await request("GET", file.id, undefined, partial ? { Range: `bytes=${start}-${end}` } : {});
      if (response.status !== status || response.headers.get("x-amz-meta-sha256") !== file.digest
          || size(response) !== end - start + 1
          || (partial && response.headers.get("content-range") !== headers.get("content-range"))) {
        await response.body?.cancel();
        throw new ContentStorageUnavailable("R2 object does not match the authorized resource");
      }
      return new Response(response.body, { status, headers });
    },
    async size(id: string) { return size(await request("HEAD", id)); },
    async rollback(id: string) { await request("DELETE", id); },
    async available() { await request("HEAD"); return true; },
  };
}
