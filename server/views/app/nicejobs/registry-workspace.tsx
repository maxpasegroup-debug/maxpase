import { Building2, GitBranch, Layers3, UsersRound } from "lucide-react";
import { AdminTabNav } from "@client/app/app/nicejobs/admin-tab-nav";
import { niceJobsControlHref } from "@client/lib/nicejobs-control-navigation";
import { RecipientGroupRegistry } from "@client/app/app/nicejobs/recipient-group-registry";
import { DirectoryDelete } from "@client/app/app/nicejobs/directory-delete";
import { RegistryHeading, RegistryCard, type RegistryField } from "@client/app/app/nicejobs/registry-card";
import styles from "@client/app/app/nicejobs/registry-card.module.css";
import { Link } from "@client/components/ui/navigation";
import type { niceJobsControlPanel } from "@server/services/nicejobs/control-panel";

type CompanyData = Awaited<ReturnType<typeof niceJobsControlPanel.companyRegistry>>;

function brandFields(brand?: CompanyData["brands"][number]): RegistryField[] {
  return [
    { name: "name", label: "Brand name", value: brand?.name ?? null, required: true },
    { name: "website", label: "Website", value: brand?.website ?? null, type: "url" },
    { name: "description", label: "Description", value: brand?.description ?? null, type: "textarea" },
  ];
}

function independentFields(company?: CompanyData["independentCompanies"][number]): RegistryField[] {
  return [
    { name: "name", label: "Company name", required: true, value: company?.name ?? null },
    { name: "legalName", label: "Registered name", value: company?.legalName ?? null },
    { name: "website", label: "Website", type: "url", value: company?.website ?? null },
    { name: "description", label: "Description", type: "textarea", value: company?.description ?? null },
  ];
}

export function CompanyRegistry({ data, realm, divisionId, base, selected, productsHref, postingsHref }: {
  data: CompanyData; realm: string; base: string; selected?: string; divisionId?: string; productsHref?: string; postingsHref?: string;
}) {
  const scope = { realm, companyId: data.companyId, divisionId };
  const profile = data.profile;
  const fields: RegistryField[] = profile ? [
    { name: "displayName", label: "Display name", value: profile.displayName, required: true },
    { name: "legalName", label: "Legal name", value: profile.legalName },
    { name: "shortName", label: "Short name", value: profile.shortName },
    { name: "companyType", label: "Company type", value: profile.companyType },
    { name: "country", label: "Country", value: profile.country },
    { name: "region", label: "Region", value: profile.region },
    { name: "description", label: "Description", value: profile.description, type: "textarea" },
  ] : [];
  const activeBrands = data.brands.filter(brand => brand.status !== "ARCHIVED");
  const sections = [
    { id: "companies", label: "Companies", hint: "Business profiles", icon: Building2, count: 1 + data.independentCompanies.length },
    { id: "divisions", label: "Divisions", hint: "Operating units", icon: GitBranch, count: data.divisions.length },
    { id: "brands", label: "Brands", hint: "Public identities", icon: Layers3, count: activeBrands.length },
    { id: "audiences", label: "Message groups", hint: "Saved audiences", icon: UsersRound, count: data.recipientGroups.groups.length },
  ];
  const active = sections.find(section => section.id === selected)?.id ?? "companies";
  const directoryHref = niceJobsControlHref(base, "founder-companies", scope);
  return <section className={styles.registry} id="registry-organizations">
    <header className={styles.pageHeading}><h1>Organization directory</h1></header>
    <AdminTabNav className={styles.directoryNav} aria-label="Directory sections">
      {sections.map(({ id, label, hint, icon: Icon, count }) => <Link key={id} href={directoryHref + "&registrySection=" + id}
        scroll={false} aria-current={active === id ? "page" : undefined}>
        <span className={styles.navTop}><Icon size={19} aria-hidden="true"/><span className={styles.count}>{count}</span></span>
        <strong>{label}</strong><span className={styles.navHint}>{hint}</span>
      </Link>)}
    </AdminTabNav>
    <div key={JSON.stringify([data.companyId, divisionId, active])} className={styles.directoryPanel}>
      {active === "companies" && <section aria-labelledby="registry-companies">
        <RegistryHeading kind="create-independent-company" scope={scope} canCreate={data.canManageIndependent} fields={independentFields()}
          description="An independent company needs only a name to get started."/>
        <div className={styles.records}>
          <RegistryCard kind="company" title={profile?.displayName ?? data.company} fields={fields} scope={scope}
            subtitle="Workspace company" expected={profile?.canEdit ? profile.expected : null}/>
          {data.independentCompanies.map(company => <RegistryCard key={company.id} kind="independent-company" title={company.name}
            fields={independentFields(company)} scope={{ ...scope, recordId: company.id }} subtitle="Independent company"
            expected={data.canManageIndependent ? company.expected : null}/>)}
        </div>
      </section>}
      {active === "divisions" && <section aria-labelledby="registry-divisions">
        <RegistryHeading kind="create-division" scope={scope} canCreate={data.canCreateDivision}
          fields={[{ name: "name", label: "Division name", value: null, required: true }]}
          description={`Operating units within ${data.company}.`}/>
        {data.divisions.length ? <ul className={styles.divisions}>{data.divisions.map(division => <li key={division.id}>
          <span className={styles.icon} data-entity="division"><GitBranch size={19} aria-hidden="true"/></span>
          <span>{division.name}</span>
          {division.canDelete ? <DirectoryDelete type="division" id={division.id} name={division.name} expected={division.expected} scope={scope}/> :
            data.canCreateDivision && <small className={styles.divisionOwner}>{division.required ? "Required by NICEJOBS" : "Company-managed"}</small>}
        </li>)}</ul> : <p className={styles.empty}>No divisions are visible in this scope.</p>}
      </section>}
      {active === "brands" && <section aria-labelledby="registry-brands">
        <RegistryHeading kind="create-brand" scope={scope} canCreate={data.canCreateBrand} fields={brandFields()}
          description={"Names that " + data.company + " uses for its products and services."}/>
        {activeBrands.length ? <ul className={styles.list}>{activeBrands.map(brand => <li key={brand.id}>
          <RegistryCard kind="brand" title={brand.name} status={brand.status} scope={{ ...scope, brandId: brand.id }}
            expected={brand.canEdit ? brand.expected : null} fields={brandFields(brand)} canDelete={brand.canDelete}/>
        </li>)}</ul> : <p className={styles.empty}>No brands are visible in this scope.</p>}
      </section>}
      {active === "audiences" && <RecipientGroupRegistry directory={data.recipientGroups} scope={scope}/>}
    </div>
    {realm !== "jobs" && (productsHref || postingsHref) && <nav className={styles.links} aria-label="Related workspaces">
      {productsHref && <Link href={productsHref}>View products and programmes</Link>}
      {postingsHref && <Link href={postingsHref}>Job postings</Link>}
    </nav>}
  </section>;
}
