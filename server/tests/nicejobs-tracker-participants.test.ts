import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ProgrammeParticipants } from "@server/views/app/nicejobs/tracker-participants";

const read = vi.hoisted(() => vi.fn());
vi.mock("@server/services/nicejobs/tracker-participants", () => ({ trackerParticipants: { read } }));
vi.mock("@server/view-actions/ssr-function", () => ({ applicationAction: vi.fn() }));
vi.mock("next/navigation", async real => ({ ...await real<typeof import("next/navigation")>(), useRouter: () => ({}) }));

const programme = { id: "pba", name: "PBA" };
const record = { programme, id: "sample", name: "Sample learner", status: "APPLIED", phone: null,
  email: "sample@example.test", notes: "Follow up", revision: 2 };
const list = { programmes: [programme], previousProgrammes: [], rows: [record], editing: null, after: null };
const base = "/sites/jobs/gateway";
const page = async (params = {}) => renderToStaticMarkup(await ProgrammeParticipants({
  userId: "user", base, realm: "jobs", programmeId: "", after: "", editId: "", adding: false, ...params,
}));

it("lists the programme and current status and links to the participant editor", async () => {
  read.mockResolvedValue(list);
  const html = await page({ programmeId: programme.id });
  expect(html).toContain("Applied");
  expect(html).toContain('programmeId=pba&amp;editParticipant=sample');
  expect(html).toContain('participantForm=new');
  expect(html).not.toContain(record.email);
});

it("renders the selected programme and status for a saved participant", async () => {
  read.mockResolvedValue({ ...list, editing: record });
  const html = await page({ editId: record.id });
  expect(html).toContain("Save changes");
  for (const name of ["programmeId", "status", "name", "email", "phone", "notes", "revision"]) expect(html).toContain('name="' + name + '"');
  expect(html).toContain('value="APPLIED"');
  expect(html).toContain('value="sample@example.test"');
});

it("shows a historical participant read-only when its programme is no longer linked", async () => {
  read.mockResolvedValue({ ...list, programmes: [], editing: record, previousProgrammes: [programme] });
  const html = await page({ editId: record.id });
  expect(html).toContain("read-only");
  expect(html).not.toContain("Save changes");
  expect(html).toContain(record.email);
});

it("explains how staff get programme access before they can add admissions", async () => {
  read.mockResolvedValue({ ...list, programmes: [], rows: [] });
  const html = await page();
  expect(html).toContain("No programmes assigned yet");
  expect(html).toContain("Programmes appear automatically");
  expect(html).toContain("Review my profile");
  expect(html).not.toContain("participantForm=new");
});

it("offers admission entry for an assigned programme with no records", async () => {
  read.mockResolvedValue({ ...list, rows: [] });
  const html = await page({ programmeId: programme.id });
  expect(html).toContain("No admissions for this programme");
  expect(html).toContain("Add admission");
  expect(html).toContain("programmeId=pba&amp;participantForm=new");
  const form = await page({ programmeId: programme.id, adding: true });
  expect(form).toContain("Learner name");
  expect(form).toContain('value="pba"');
  expect(form).toContain('value="ENQUIRY"');
  expect(form).toContain("Contact and follow-up");
  expect(form).toContain("Save admission");
});

it("preserves the selected programme and list page when opening and leaving a record", async () => {
  read.mockResolvedValue({ ...list, after: "next" });
  const params = { programmeId: "pba", after: "current", leadParams: { opportunity: "work" } };
  const html = await page(params);
  expect(html).toContain("opportunity=work&amp;programmeId=pba&amp;participantAfter=current&amp;editParticipant=sample");
  expect(html).toContain("programmeId=pba&amp;participantAfter=next");
  read.mockResolvedValue({ ...list, editing: record });
  const form = await page({ ...params, editId: record.id });
  expect(form).toContain('opportunity=work&amp;programmeId=pba&amp;participantAfter=current"');
});
