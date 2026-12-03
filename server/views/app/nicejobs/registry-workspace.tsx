import { BrandRegistryHeading, RegistryCard, type RegistryField } from "@client/app/app/nicejobs/registry-card";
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

export function CompanyRegistry({ data, realm, divisionId, productsHref, setupHref }: {
  data: CompanyData; realm: string; divisionId?: string; productsHref?: string; setupHref?: string;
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
  return <section className={styles.registry}>
    <h1>Companies and brands</h1>
    <section aria-labelledby="registry-company"><h2 id="registry-company">Company</h2>
      <RegistryCard kind="company" title={profile?.displayName ?? data.company} fields={fields} scope={scope}
        expected={profile?.canEdit ? profile.expected : null}/>
    </section>
    <section aria-labelledby="registry-brands">
      <BrandRegistryHeading key={JSON.stringify([data.companyId, divisionId])} scope={scope} canCreate={data.canCreateBrand}
        fields={brandFields()}/>
      {data.brands.length ? <ul className={styles.list}>{data.brands.map(brand => <li key={brand.id}>
        <RegistryCard kind="brand" title={brand.name} status={brand.status} scope={{ ...scope, brandId: brand.id }}
          expected={brand.canEdit ? brand.expected : null} fields={brandFields(brand)}/>
      </li>)}</ul> : <p>No brands are visible in this scope.</p>}
    </section>
    {(productsHref || setupHref) && <nav className={styles.links} aria-label="Related workspaces">
      {productsHref && <Link href={productsHref}>View products and programmes</Link>}
      {setupHref && <Link href={setupHref}>Review launch job requirements</Link>}
    </nav>}
  </section>;
}
