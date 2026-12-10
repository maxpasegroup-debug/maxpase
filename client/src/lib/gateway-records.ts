export const gatewayRecordViews = ["programs", "projects", "tasks", "goals"] as const;
export type GatewayRecordView = typeof gatewayRecordViews[number];

export const gatewayRecordLabels: Record<GatewayRecordView, string> = {
  programs: "Programs", projects: "Projects", tasks: "Tasks", goals: "Goals",
};

export function isGatewayRecordView(view: unknown): view is GatewayRecordView {
  return gatewayRecordViews.some(key => key === view);
}
