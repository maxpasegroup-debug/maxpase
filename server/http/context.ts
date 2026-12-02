import { AsyncLocalStorage } from "node:async_hooks";
import { RequestCookies, ResponseCookies, type ResponseCookie } from "@edge-runtime/cookies";
import { headers as viewHeaders, cookies as viewCookies } from "next/headers";
import { redirect as viewRedirect, notFound as viewNotFound } from "next/navigation";
import { revalidatePath as revalidateView } from "next/cache";

export function createContext(requestHeaders: Headers) {
  const incoming = new RequestCookies(requestHeaders);
  const outgoing = new Headers();
  const changed = new ResponseCookies(outgoing);
  const jar = {
    get: (name: string) => incoming.get(name),
    set(name: string, value: string, options: Partial<ResponseCookie> = {}) {
      incoming.set(name, value);
      changed.set(name, value, options);
    },
    delete(name: string) {
      incoming.delete(name);
      changed.delete(name);
    }
  };
  return { requestHeaders, outgoing, jar, revalidate: new Set<string>() };
}

export const requests = new AsyncLocalStorage<ReturnType<typeof createContext>>();
export async function headers() { return requests.getStore()?.requestHeaders ?? viewHeaders(); }
export async function cookies() { return requests.getStore()?.jar ?? viewCookies(); }

export class Navigation extends Error {
  constructor(readonly status: 303 | 404, readonly location?: string) { super("Navigation"); }
}
export function redirect(path: string): never {
  if (requests.getStore()) throw new Navigation(303, path);
  return viewRedirect(path);
}
export function notFound(): never {
  if (requests.getStore()) throw new Navigation(404);
  return viewNotFound();
}
export function revalidatePath(path: string) {
  const context = requests.getStore();
  if (context) context.revalidate.add(path);
  else revalidateView(path);
}
