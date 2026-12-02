"use client";

import { HeroUIProvider } from "@heroui/system";
import { ToastProvider } from "@heroui/toast";
import { CsrfContext } from "./csrf";
import type { ReactNode } from "react";

export function UIProvider({ children, csrf }: { children: ReactNode; csrf: string }) {
  return <HeroUIProvider validationBehavior="native" reducedMotion="user"><CsrfContext.Provider value={csrf}>{children}</CsrfContext.Provider><ToastProvider placement="top-right" maxVisibleToasts={3} /></HeroUIProvider>;
}
