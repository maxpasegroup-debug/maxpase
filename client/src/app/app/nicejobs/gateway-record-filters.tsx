"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Form } from "@client/components/ui/form";
import { TextField } from "@client/components/ui/form-fields";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Link } from "@client/components/ui/navigation";
import { SubmitButton } from "@client/components/ui/submit-button";
import type { GatewayRecordView } from "@client/lib/gateway-records";
import styles from "./gateway-records.module.css";

type Props = {
  base: string; view: GatewayRecordView; cursor?: string; search: string; status: string;
  statuses: { value: string; label: string }[]; clearHref: string;
};

export function GatewayRecordFilters({ base, view, cursor, search, status, statuses, clearHref }: Props) {
  const router = useRouter();
  const [pending, startNavigation] = useTransition();
  return <Form action={base} method="get" aria-label={'Filter ' + view + ' on this page'} aria-busy={pending} className={styles.filters}
    onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      const fields = new FormData(event.currentTarget);
      const params = new URLSearchParams({ view });
      if (cursor) params.set("cursor", cursor);
      for (const key of ["search", "status"]) {
        const value = String(fields.get(key) ?? "").trim();
        if (value) params.set(key, value);
      }
      startNavigation(() => router.push(base + "?" + params, { scroll: false }));
    }}>
    <HiddenField name="view" value={view}/>{cursor && <HiddenField name="cursor" value={cursor}/>}
    <TextField name="search" type="search" label="Search this page" placeholder={'Search ' + view + ' by name'} defaultValue={search} maxLength={120}/>
    <ChoiceField name="status" label="Status on this page" defaultValue={status} options={[{ value: "", label: "All statuses" }, ...statuses]}/>
    <div className={styles.filterActions}>
      <SubmitButton pending={pending} pendingLabel="Applying…" color="primary">Apply filters</SubmitButton>
      {(search || status) && <Link href={clearHref} scroll={false}>Clear filters</Link>}
    </div>
  </Form>;
}
