"use client";
import { HiddenField } from "./hidden-field";

import { createContext, useContext } from "react";

export const CsrfContext = createContext("");
export const useCsrf = () => useContext(CsrfContext);

export function CsrfField() {
  return <HiddenField name="_csrf" value={useCsrf()} />;
}
