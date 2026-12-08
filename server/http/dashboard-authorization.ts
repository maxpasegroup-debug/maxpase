import type { RequestHandler } from "express";
import { requests } from "./context";
import { requestContext } from "./request";
import { getRegistrationIdentity } from "../services/portals/session";
import { requestPortal } from "../services/portals/request";
import { currentRegistrationStep, registrationApproved, registrationPath } from "../services/nicejobs/registration-access";

// Authenticated dashboard commands must pass onboarding before reaching a feature controller.
// The feature's normal role checks and anonymous sign-in handling still apply.
export const requireApprovedDashboard: RequestHandler = async (req, res, next) => {
  const context = requestContext(req);
  await requests.run(context, async () => {
    const { site, paths } = await requestPortal("jobs");
    const identity = await getRegistrationIdentity(site);
    if (identity) {
      const step = await currentRegistrationStep(identity.session.userId);
      if (!registrationApproved(step)) {
        res.status(403).set("Cache-Control", "private, no-store").json({ error: "Complete registration before accessing the dashboard.", step, resume: registrationPath(step, paths) });
        return;
      }
    }
    next();
  });
};
