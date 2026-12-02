import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { buffer } from "node:stream/consumers";
import { r2ContentStorage } from "../services/nicejobs/r2-storage";

// The PostgreSQL integration suite exercises the signed R2 client without a cloud account.
export async function openTestBucket() {
  if (process.env.NICEJOBS_R2_LOCAL_ENDPOINT) {
    return { storage: r2ContentStorage(), close: async () => {} };
  }
  const bucket = "nicejobs-test";
  const objects = new Map<string, { bytes: Buffer; digest: string }>();
  const server = createServer(async (request, response) => {
    const { method, url = "", headers } = request;
    if (!headers.authorization?.startsWith("AWS4-HMAC-SHA256 ")) return response.writeHead(403).end();
    if (method === "HEAD" && url === "/" + bucket) return response.writeHead(200).end();
    if (!url.startsWith("/" + bucket + "/content/")) return response.writeHead(404).end();
    if (method === "PUT") {
      if (headers["if-none-match"] !== "*") return response.writeHead(400).end();
      if (objects.has(url)) return response.writeHead(412).end();
      const bytes = await buffer(request);
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (headers["x-amz-meta-sha256"] !== digest || headers["content-md5"] !== createHash("md5").update(bytes).digest("base64")) {
        return response.writeHead(400).end();
      }
      objects.set(url, { bytes, digest });
      return response.writeHead(200).end();
    }
    if (method === "DELETE") {
      objects.delete(url);
      return response.writeHead(204).end();
    }
    const object = objects.get(url);
    if (!object) return response.writeHead(404).end();
    response.setHeader("x-amz-meta-sha256", object.digest);
    if (headers.range) {
      const match = /^bytes=(\d+)-(\d+)$/.exec(headers.range);
      if (!match) return response.writeHead(416).end();
      const start = Number(match[1]), end = Number(match[2]);
      response.setHeader("Content-Range", `bytes ${start}-${end}/${object.bytes.length}`);
      return response.writeHead(206, { "Content-Length": end - start + 1 }).end(object.bytes.subarray(start, end + 1));
    }
    return response.writeHead(200, { "Content-Length": object.bytes.length }).end(method === "HEAD" ? undefined : object.bytes);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const endpoint = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  return {
    storage: r2ContentStorage({ NODE_ENV: "test", R2_BUCKET: bucket, NICEJOBS_R2_LOCAL_ENDPOINT: endpoint }),
    close: async () => { await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve())); },
  };
}
