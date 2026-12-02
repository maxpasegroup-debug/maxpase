import type { ComponentProps } from "react";

type HiddenFieldProps = Pick<ComponentProps<"input">, "name" | "value" | "defaultValue" | "disabled" | "readOnly">;

export function HiddenField(props: HiddenFieldProps) {
  return <input type="hidden" {...props} />;
}
