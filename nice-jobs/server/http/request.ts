import type { Request, Response } from "express";
import { createContext } from "./context";

export function requestContext(req: Request) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach(v => headers.append(name, v));
    else if (value !== undefined) headers.set(name, value);
  }
  return createContext(headers);
}

export function setResponseCookies(res: Response, headers: Headers) {
  for (const value of headers.getSetCookie()) res.append("Set-Cookie", value);
}
