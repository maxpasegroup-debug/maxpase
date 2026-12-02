import { HiddenField } from "@client/components/ui/hidden-field";
import { workspaceReturnKeys } from "@client/lib/workspace-navigation";
export function WorkspaceReturnFields({ query }: { query: Record<string, string | string[] | undefined> }) {
  return <>{workspaceReturnKeys.map(key => typeof query[key] === "string" && query[key] ? <HiddenField key={key} name={key} value={query[key]}/> : null)}</>;
}
