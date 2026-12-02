"use client";

import { useState } from "react";
import { ApplicantPhoneSignupForm } from "../[site]/signup/phone-form";
import { useAccountDrawerControls } from "./account-drawer";
import type { JobsAuthPaths } from "./account-layout";
import { Introduction } from "./start-now";

export function SignupIntroduction({ paths, localPinSignup, completed }: { paths: JobsAuthPaths; localPinSignup: boolean; completed: boolean }) {
  const drawer = useAccountDrawerControls();
  const [showForm, setShowForm] = useState(completed);
  if (!drawer) throw new Error("The signup introduction requires the account drawer");

  function continueToSignup() {
    // Both steps live on /signup. A reload of the form checks the signed completion cookie.
    const url = new URL(window.location.href);
    url.searchParams.delete("intro");
    window.history.replaceState(null, "", url);
    setShowForm(true);
  }

  if (showForm) return <ApplicantPhoneSignupForm paths={paths} localPinSignup={localPinSignup} focusName />;
  return <Introduction signup={paths.signup} selectedLanguage={drawer.language} setSelectedLanguage={drawer.setLanguage}
    languageMenuOpen={drawer.languageMenuOpen} setLanguageMenuOpen={drawer.setLanguageMenuOpen}
    onContinue={continueToSignup} onClose={drawer.dismiss}
    saving={drawer.saving} setSaving={drawer.setSaving} />;
}
