import { Link } from "@client/components/ui/navigation";
import { ParticipantNav } from "./participant-nav";
import { LearningOverview } from "@server/views/app/nicejobs/learning-overview";

export function ParticipantPending({ userId, base, view }: { userId: string; base: string; view: string }) {
  const title = view === "worker-wallet" ? "Wallet" : view === "worker-reports" ? "Reports" : view === "worker-resources" ? "Resources" : view === "my-work" ? "Work" : "Help";
  return <section className="nj-workspace"><header><p>Nice Jobs / Your learning workspace</p><h1>{title}</h1></header><ParticipantNav base={base} view={view} />
    {view === "worker-wallet" ? <p>A worker wallet is unavailable before authorized workforce activation. No payable balance is implied.</p> : view === "worker-resources" ? <p>Open the Marketing Kit in any unlocked level to access job materials.</p> : view === "worker-reports" ? <p>Your practice submissions and trainer feedback are recorded in your training track. Daily work reports become available after authorized activation.</p> : view === "my-work" ? <p>Start with your assigned practice activities in Training. Production tasks require authorized workforce activation.</p> : <p>Your training track shows trainer assignment, feedback and any required rework. If a trainer is not assigned, open Get Help to contact support.</p>}
    <LearningOverview userId={userId} base={base} /><Link href={`${base}?view=journey-map`}>Your Levels</Link>
  </section>;
}
