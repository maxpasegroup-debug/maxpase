"use client";
import { HiddenField } from "./hidden-field";

import { createContext, useContext, type ReactNode } from "react";

export const CsrfContext = createContext("");
export const useCsrf = () => useContext(CsrfContext);

export function WorkspaceCsrf({ token, children }: { token: string; children: ReactNode }) {
  return <CsrfContext.Provider value={token}>{children}</CsrfContext.Provider>;
}

export function CsrfField() {
  return <HiddenField name="_csrf" value={useCsrf()} />;
}
