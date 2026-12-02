"use client";
import { Button } from "@client/components/ui/primitives";

export function ReportPrint() {
  return <Button size="sm" variant="bordered" onPress={() => window.print()}>Print / save PDF</Button>;
}
