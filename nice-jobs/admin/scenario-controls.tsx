import { scenarios, defaultScenario, type ScenarioId } from "@demo/scenarios";
import { ChoiceField } from "@client/components/ui/choice-field";
import { Disclosure } from "@client/components/ui/disclosure";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { Button } from "@client/components/ui/primitives";
import { FormPendingLabel } from "@client/components/ui/pending-label";
import { demoCommandAction, enterDemoAction, exitDemoAction } from "@server/view-actions/ssr-function";
import ui from "@client/app/app/nicejobs/overview.module.css";

function ScenarioField({ selected }: { selected: ScenarioId }) {
  return <ChoiceField label="Scenario preset" name="scenario" defaultValue={selected} required
    options={scenarios.map(({ id, label }) => ({ value: id, label }))}/>;
}

export function LaunchDemo() {
  return <main className="nj-dashboard min-h-screen p-6"><div className={ui.page + " mx-auto max-w-xl pt-10"}>
    <section className={ui.card}><h1 className={ui.heading}>Rahul’s local demo</h1>
      <p className={ui.muted}>Explore the participant journey with fictional admissions and a monthly earning plan. Your browser has its own saved progress.</p>
      <Form action={enterDemoAction}><ScenarioField selected={defaultScenario}/>
        <Button type="submit" className={ui.button + " mt-4"}><FormPendingLabel>Open participant demo</FormPendingLabel></Button>
      </Form>
    </section></div></main>;
}

export function ScenarioControls({ revision, scenario, returnTo, workspace }: { workspace?: string; revision: number; scenario: ScenarioId; returnTo: string }) {
  return <div className={ui.page + " mb-4"}>
    <Disclosure className={ui.scenarios} title="Local demo · Scenario controls">
      <section className={ui.card}>{workspace && <p>Demo review workspace · <code>{workspace}</code></p>}<p className={ui.muted}>Loading a preset replaces Rahul’s progress in this browser. Start a new month from Monthly Review to keep progress.</p>
        <Form action={demoCommandAction}><HiddenField name="revision" value={String(revision)}/><HiddenField name="returnTo" value={returnTo}/>
          <ScenarioField selected={scenario}/><Button type="submit" className={ui.button + " mt-3"}><FormPendingLabel>Load scenario</FormPendingLabel></Button>
        </Form><Form action={exitDemoAction}><Button variant="light" type="submit">Exit demo</Button></Form>
      </section>
    </Disclosure>
  </div>;
}
