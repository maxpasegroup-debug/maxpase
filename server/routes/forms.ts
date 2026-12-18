import { requireApprovedDashboard } from "../http/dashboard-authorization";
import { updateRegistration } from "@server/controllers/forms/registration";
import { saveParticipantAccount, saveParticipantPayoutDetails } from "@server/controllers/forms/participant-account";
import { Router, urlencoded } from "express";
import { runForm, verifyFormOrigin } from "../http/forms";
import { jobsPhoneSignupAction, jobsChangeRecoveryEmailAction, jobsPhoneLoginAction, jobsVerifyEmailAction, jobsResendVerificationAction, jobsFinishSignupAction, jobsActivatePinAction, jobsPinResetAction, jobsEmailLoginAction, jobsPasswordResetAction, portalLogoutAction } from "@server/controllers/forms/portal";
import { verifyJobsDirectorEmailAction, resendJobsDirectorMobileCodeAction, activateJobsDirectorAction } from "@server/controllers/forms/director-activation";
import { saveProgrammeVacancy, saveRegistryDetails } from "@server/controllers/forms/registry-details";
import { changeStaffAccess } from "@server/controllers/forms/staff-access";
import { changeAccountLifecycle } from "@server/controllers/forms/account-lifecycle";
import { saveMentorScenarioForm } from "@server/controllers/forms/mentor-scenario";
import { publishFutureChapters, publishNiceJobsIntroVideo } from "@server/controllers/forms/portal-setting";
import { completeInitialEarningPlanAction } from "@server/controllers/forms/initial-earning-plan";
import { manageNiceJobsIntroMedia } from "@server/controllers/forms/intro-media";
import { saveMonthlyEarningTargetAction } from "@server/controllers/forms/monthly-target";
import { saveCandidateVision } from "@server/controllers/forms/candidate-vision";
import { dashboardNotificationAction } from "@server/controllers/forms/dashboard";
import { acknowledgeWelcomeIntroduction, completeOpportunityEcosystemAction } from "@server/controllers/forms/ecosystem";
import { saveAboutYou } from "@server/controllers/forms/about-you";
import { niceJobsAction } from "@server/controllers/forms/workforce";
import { applicationAction } from "@server/controllers/forms/application";

import { advisorLessonForm } from "@server/controllers/forms/advisor-training";
import { levelLeadForm } from "@server/controllers/forms/level-leads";
import { trainingSessionForm } from "@server/controllers/forms/training-sessions";

export const forms = Router({ caseSensitive: true });
forms.use(verifyFormOrigin, urlencoded({ extended: false, limit: "1mb", parameterLimit: 2000 }));
forms.use(["/level-leads", "/dashboard", "/workforce", "/application", "/training", "/candidate-vision", "/monthly-target", "/initial-earning-plan"], requireApprovedDashboard);
// Registration and PIN setup belong to the participant portal.
forms.use("/portal", (req, res, next) => {
  if (req.baseUrl === "/api/jobs/admin/forms/portal" && !["/jobs-phone-login", "/jobs-email-login", "/portal-logout"].includes(req.path)) {
    res.sendStatus(404);
    return;
  }
  next();
});
forms.post("/portal/jobs-phone-signup", runForm(form => jobsPhoneSignupAction({}, form)));
forms.post("/portal/jobs-change-recovery-email", runForm(form => jobsChangeRecoveryEmailAction({}, form)));
forms.post("/portal/jobs-phone-login", runForm(form => jobsPhoneLoginAction({}, form)));
forms.post("/portal/jobs-verify-email", runForm(form => jobsVerifyEmailAction({}, form)));
forms.post("/portal/jobs-resend-verification", runForm(form => jobsResendVerificationAction({}, form)));
forms.post("/portal/jobs-finish-signup", runForm(form => jobsFinishSignupAction({}, form)));
forms.post("/portal/jobs-activate-pin", runForm(form => jobsActivatePinAction({}, form)));
forms.post("/portal/jobs-pin-reset", runForm(form => jobsPinResetAction({}, form)));
forms.post("/portal/jobs-email-login", runForm(form => jobsEmailLoginAction({}, form)));
forms.post("/portal/jobs-password-reset", runForm(form => jobsPasswordResetAction({}, form)));
forms.post("/portal/portal-logout", runForm(portalLogoutAction));
forms.post("/director-activation/verify-jobs-director-email", runForm(form => verifyJobsDirectorEmailAction({}, form)));
forms.post("/director-activation/resend-jobs-director-mobile-code", runForm(form => resendJobsDirectorMobileCodeAction({}, form)));
forms.post("/director-activation/activate-jobs-director", runForm(form => activateJobsDirectorAction({}, form)));
forms.post("/registry/programme-vacancies", runForm(saveProgrammeVacancy));
forms.post("/registry/update-details", runForm(saveRegistryDetails));
forms.post("/staff/access", runForm(changeStaffAccess));
forms.post("/accounts/lifecycle", runForm(changeAccountLifecycle));
forms.post("/portal-setting/mentor-scenario", runForm(saveMentorScenarioForm));
forms.post("/portal-setting/publish-future-chapters", runForm(form => publishFutureChapters({}, form)));
forms.post("/portal-setting/publish-nice-jobs-intro-video", runForm(form => publishNiceJobsIntroVideo({}, form)));
forms.post("/initial-earning-plan/complete-initial-earning-plan", runForm(completeInitialEarningPlanAction));
forms.post("/intro-media/manage-nice-jobs-intro-media", runForm(form => manageNiceJobsIntroMedia({}, form)));
forms.post("/monthly-target/save-monthly-earning-target", runForm(form => saveMonthlyEarningTargetAction({}, form)));
forms.post("/candidate-vision/save-candidate-vision", runForm(form => saveCandidateVision({}, form)));
forms.post("/dashboard/participant-account", runForm(saveParticipantAccount));
forms.post("/dashboard/participant-payout-details", runForm(saveParticipantPayoutDetails));
forms.post("/dashboard/dashboard-notification", runForm(form => dashboardNotificationAction({}, form)));
forms.post("/ecosystem/complete-opportunity-ecosystem", runForm(completeOpportunityEcosystemAction));
forms.post("/portal/acknowledge-introduction", runForm(acknowledgeWelcomeIntroduction));
forms.post("/about-you/save-about-you", runForm(form => saveAboutYou({}, form)));
forms.post("/workforce/nice-jobs", runForm(form => niceJobsAction({}, form)));
forms.post("/application/application", runForm(form => applicationAction({}, form)));

forms.post("/training/advisor-lesson", runForm(advisorLessonForm));
forms.post("/level-leads", runForm(levelLeadForm));
forms.post("/training/session", runForm(trainingSessionForm));

forms.post("/registration/update", runForm(updateRegistration));
