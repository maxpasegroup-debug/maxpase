import type { Request, Response } from "express";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";
import { webController } from "@server/http/web-controller";

it("delivers a complete JSON body when Next replays only the readable side of a duplex stream", async () => {
  const body = Object.assign(new PassThrough(), {
    method: "POST",
    originalUrl: "/sites/jobs/intro-session",
    headers: { "content-type": "application/json" },
    get: () => "localhost:3000",
    params: {}
  });
  body.push(Buffer.from('{"languageCode":"en"}'));
  body.push(null);
  const payload = vi.fn();
  const handler = webController(async request => {
    payload(await request.json());
    return new globalThis.Response(null, { status: 204 });
  });
  const response = { status: vi.fn(), end: vi.fn() };
  try {
    await handler(body as unknown as Request, response as unknown as Response, vi.fn());
    expect(payload).toHaveBeenCalledWith({ languageCode: "en" });
    expect(response.end).toHaveBeenCalledOnce();
  } finally {
    body.destroy();
  }
}, 1500);
