import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { PrismaClient } from "@prisma/client";
import { createAdvisorTraining } from "../services/nicejobs/advisor-training";
import { participantPractice, practiceRevision as revisionForTask } from "../services/nicejobs/advisor-practice";
import { officeDocumentTypes, pbaPracticeLesson } from "../services/nicejobs/advisor-lesson";
import { createContentFiles } from "../services/nicejobs/content-files";
import { openTestBucket } from "./test-r2-bucket";
import { MAX_CONTENT_BYTES } from "../services/nicejobs/content-limits";
import { removeExpiredPracticeFiles } from "../services/nicejobs/practice-upload-cleanup";

export async function checkAdvisorTraining(db: PrismaClient, director: string, roleId: string, division: string, otherDivision: string, advisorPerson: string, otherUser: string) {
  const account = await db.user.findFirstOrThrow({ where: { personId: advisorPerson } });
  const permissions = await db.permission.findMany({ where: { key: { in: ["nicejobs.orientation.manage", "nicejobs.onboarding.read", "nicejobs.ojt.review"] } } });
  await db.rolePermission.createMany({ data: permissions.map(p => ({ roleId, permissionId: p.id })), skipDuplicates: true });
  const { storage, close } = await openTestBucket();
  const files = createContentFiles(db, storage);
  const lessons = createAdvisorTraining(db, files);
  const usageFixture = randomUUID();
  try {
    const pdf = await files.upload(director, { organizationId: division, idempotencyKey: randomUUID(), filename: "pba-guide.pdf", mime: "application/pdf" },
      Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"));
    // Simulate an established library beyond both former limits without storing 20 GB of test blobs.
    const added = await db.$executeRaw`
      INSERT INTO "NiceJobsContentFile" ("id", "companyId", "organizationId", "uploaderUserId", "idempotencyKey",
        "fingerprint", "filename", "mime", "mediaType", "bytes", "digest")
      SELECT gen_random_uuid()::text, "companyId", "organizationId", "uploaderUserId", gen_random_uuid()::text,
        ${usageFixture}, "filename", "mime", "mediaType", 2097152, "digest"
      FROM "NiceJobsContentFile" CROSS JOIN generate_series(1, 10001) WHERE "id" = ${pdf.id}`;
    assert.equal(added, 10001);
    const imageInput = { organizationId: division, idempotencyKey: randomUUID(), filename: "campus.png", mime: "image/png" };
    const uploadImage = () => files.upload(director, imageInput,
      Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WTlFWwAAAAASUVORK5CYII=", "base64"));
    const [image, imageRetry] = await Promise.all([uploadImage(), uploadImage()]);
    assert.equal(image.id, imageRetry.id);
    const course = { ...pbaPracticeLesson, id: randomUUID(), divisionId: division,
      resources: [...pbaPracticeLesson.resources, { title: "Programme guide", kind: "file", value: pdf.id }, { title: "Campus", kind: "file", value: image.id }] };
    await assert.rejects(lessons.publish(director, { ...course, divisionId: otherDivision }));
    await assert.rejects(lessons.publish(account.id, course));
    await lessons.publish(director, course);
    assert.equal((await lessons.assigned(account.id)).lessons[0]?.title, course.title);
    assert.deepEqual((await lessons.assigned(otherUser)).lessons, []);
    assert.equal((await lessons.attachment(account.id, course.id, pdf.id, false)).filename, "pba-guide.pdf");
    await assert.rejects(lessons.attachment(otherUser, course.id, pdf.id, false));
    await assert.rejects(lessons.attachment(account.id, course.id, randomUUID(), false));
    const [task] = (await lessons.assigned(account.id)).lessons[0].practiceTasks;
    const practiceRevision = revisionForTask(task.id, task.prompt);
    const practice = { lessonId: course.id, taskId: task.id, attempt: 1, practiceRevision, response: "Which parts of the programme would you like to learn about?" };
    await assert.rejects(lessons.submit(account.id, { ...practice, practiceRevision: "0".repeat(64) }), /task changed/);
    await assert.rejects(lessons.submit(otherUser, practice));
    const saves = await Promise.allSettled([lessons.submit(account.id, practice), lessons.submit(account.id, practice)]);
    assert.equal(saves.filter(s => s.status === "fulfilled").length, 1);
    const first = (await lessons.management(director, division)).pending[0];
    assert.equal(first.advisorId, account.id);
    assert.equal(first.response, practice.response);
    assert.equal(first.instructionsSnapshot, course.instructions);
    async function editTasks(instructions: string) {
      const current = (await lessons.management(director, division)).lessons.find(row => row.id === course.id)!;
      await lessons.updateContent(director, { id: course.id, revision: current.revision, resources: course.resources, instructions });
    }
    await editTasks("Describe the admissions process.");
    const edited = await lessons.management(director, division);
    assert.equal(edited.lessons.find(row => row.id === course.id)?.instructions, "Describe the admissions process.");
    assert.deepEqual(edited.pending[0], first);
    const feedback = "Explain one programme detail using the overview, then ask about the learner’s goal.";
    await assert.rejects(lessons.decide(account.id, { id: first.id, status: "COMPLETE", feedback }));
    await lessons.decide(director, { id: first.id, status: "REVISION", feedback });
    assert.equal((await lessons.assigned(account.id)).lessons[0].attempts[0].feedback, feedback);
    await assert.rejects(lessons.decide(director, { id: first.id, status: "COMPLETE", feedback: "Late review" }));
    await editTasks("");
    const removed = (await lessons.assigned(account.id)).lessons[0];
    assert.equal(participantPractice(removed.practiceTasks, removed.attempts)[0].revision, practiceRevision);
    await lessons.submit(account.id, { ...practice, attempt: 2, response: "PBA is offered by AIRA Startup Skool. Which learning goal would you like to discuss?" });
    const second = (await lessons.management(director, division)).pending[0];
    assert.equal(second.instructionsSnapshot, course.instructions);
    await lessons.decide(director, { id: second.id, status: "COMPLETE", feedback: "Clear explanation and a useful question." });
    const completed = (await lessons.assigned(account.id)).lessons[0];
    assert.deepEqual(completed.attempts.map(a => a.status), ["COMPLETE", "REVISION"]);
    await editTasks("Start a new conversation.");
    const updated = (await lessons.assigned(account.id)).lessons[0];
    assert.equal(updated.instructions, "Start a new conversation.");
    assert.deepEqual(updated.attempts, completed.attempts);
    assert.equal(completed.resources.length, course.resources.length);
    assert.deepEqual(completed.resources.find(resource => resource.value === image.id),
      { title: "Campus", kind: "file", value: image.id, mediaType: "IMAGE" });
    await assert.rejects(lessons.attachment(otherUser, course.id, image.id, false));
    await assert.rejects(lessons.submit(account.id, { ...practice, attempt: 3 }));
    assert.equal((await lessons.management(director, division)).pending.length, 0);
    const lessonId = randomUUID();
    await lessons.publish(director, { id: lessonId, divisionId: division, title: "Call practice", resources: [],
      tasks: [{ prompt: "Introduce yourself." }, { prompt: "Ask about a goal." }, { prompt: "Close the call." }] });
    const read = async () => (await lessons.assigned(account.id)).lessons.find(row => row.id === lessonId)!;
    const [greeting, question, closing] = (await read()).practiceTasks;
    const answer = (t: typeof greeting, response: string, attempt = 1) => ({
      lessonId, taskId: t.id, response, attempt, practiceRevision: revisionForTask(t.id, t.prompt),
    });
    await assert.rejects(lessons.submit(account.id, answer(task, "Wrong lesson")), /unavailable/);
    await Promise.all([
      lessons.submit(account.id, answer(greeting, "Hi!")),
      lessons.submit(account.id, answer(question, "What are your plans?")),
      lessons.submit(account.id, answer(closing, "Goodbye.")),
    ]);
    const queue = await lessons.management(director, division);
    assert.equal(queue.pending.length, 3);
    const review = (id: string) => queue.pending.find(item => item.taskId === id)!;
    assert.equal(review(question.id).instructionsSnapshot, question.prompt);
    assert.equal(review(question.id).taskNumber, 2);
    await lessons.decide(director, { id: review(greeting.id).id, status: "COMPLETE", feedback: "Good introduction." });
    await lessons.decide(director, { id: review(question.id).id, status: "REVISION", feedback: "Be specific." });
    const mixed = await read();
    assert.equal(mixed.attempts.find(a => a.taskId === greeting.id)?.status, "COMPLETE");
    assert.equal(mixed.attempts.find(a => a.taskId === question.id)?.status, "REVISION");
    assert.equal(mixed.attempts.find(a => a.taskId === closing.id)?.status, "SUBMITTED");
    await assert.rejects(lessons.submit(account.id, answer(greeting, "Repeat", 2)), /status changed/);
    const version = queue.lessons.find(row => row.id === lessonId)!.revision;
    const change = { id: lessonId, revision: version, resources: [] };
    await assert.rejects(lessons.updateContent(director, { ...change, tasks: [greeting, greeting] }), /unavailable/);
    await assert.rejects(lessons.updateContent(director, { ...change, tasks: [task] }), /unavailable/);
    await lessons.updateContent(director, { ...change, tasks: [
      { ...question, prompt: "Ask about a budget." }, closing, { prompt: "Follow up." },
    ] });
    const reordered = await read();
    assert.equal(reordered.practiceTasks[0].id, question.id);
    assert.equal(reordered.practiceTasks[1].id, closing.id);
    assert.deepEqual(reordered.attempts, mixed.attempts);
    await lessons.submit(account.id, answer(question, "Which subject would you like to study?", 2));
    const nextQueue = (await lessons.management(director, division)).pending;
    assert.equal(nextQueue.length, 2);
    const revised = nextQueue.find(item => item.taskId === question.id)!;
    assert.equal(revised.attempt, 2);
    assert.equal(revised.instructionsSnapshot, question.prompt);
    await lessons.decide(director, { id: revised.id, status: "COMPLETE", feedback: "Clear question." });
    const final = await read();
    assert.equal(final.attempts.length, 4);
    assert.deepEqual(final.attempts.filter(a => a.taskId === question.id).map(a => a.feedback), ["Clear question.", "Be specific."]);
    assert.deepEqual(final.attempts.filter(a => a.taskId !== question.id), mixed.attempts.filter(a => a.taskId !== question.id));
    const formats = [
      { submissionType: "image", filename: "diagram.png", mime: "image/png", bytes: await storage.read(image.id) },
      { submissionType: "audio", filename: "greeting.mp3", mime: "audio/mpeg", bytes: await readFile("assets/introductions/en.mp3") },
      { submissionType: "video", filename: "pitch.mp4", mime: "video/mp4", bytes: await readFile("../seed-data/nicejobs/media/welcome.mp4") },
      { submissionType: "document", filename: "answer.pdf", mime: "application/pdf", bytes: await storage.read(pdf.id) },
    ] as const;
    const uploadLesson = randomUUID();
    await lessons.publish(director, { id: uploadLesson, title: "File practice", divisionId: division, resources: [],
      tasks: formats.map(({ submissionType }) => ({ prompt: "Share your " + submissionType, submissionType })) });
    const uploads = async () => (await lessons.assigned(account.id)).lessons.find(row => row.id === uploadLesson)!;
    const uploadTasks = (await uploads()).practiceTasks;
    const targets = uploadTasks.map((item, i) => ({ lessonId: uploadLesson, taskId: item.id, attempt: 1,
      practiceRevision: revisionForTask(item.id, item.prompt, item.submissionTypes),
      filename: formats[i].filename, mime: formats[i].mime, uploadKey: randomUUID() }));
    await assert.rejects(lessons.submit(account.id, { ...targets[0], response: "Wrong format" }), /requested file/);
    await assert.rejects(lessons.submitFile(otherUser, targets[0], async () => assert.fail("Read before authorization")), /unavailable/);
    await assert.rejects(lessons.submitFile(account.id, { ...targets[0], filename: "copy.pdf", mime: "application/pdf" },
      async () => formats[3].bytes), /requires JPG/);
    await assert.rejects(lessons.submitFile(account.id, targets[0], async () => formats[3].bytes), /do not match/);
    for (const [index, sample] of formats.entries()) {
      const send = () => lessons.submitFile(account.id, targets[index], async () => sample.bytes);
      const saved = await send();
      assert.deepEqual(await send(), saved);
      const attempt = (await uploads()).attempts.find(item => item.taskId === targets[index].taskId)!;
      assert.equal(attempt.files[0].fileId, saved.id);
      assert.deepEqual(attempt.submittedTypes, [sample.submissionType]);
      assert.equal(await db.niceJobsContentFile.count({ where: { id: saved.id } }), 0);
      const own = await lessons.practiceAttachment(account.id, attempt.id, saved.id, false);
      assert.equal(own.filename, sample.filename);
      const reviewFile = await lessons.practiceAttachment(director, attempt.id, saved.id, true);
      assert.deepEqual(Buffer.from(await storage.read(reviewFile.id)), Buffer.from(sample.bytes));
      await assert.rejects(lessons.practiceAttachment(otherUser, attempt.id, saved.id, false), /unavailable/);
      await assert.rejects(lessons.practiceAttachment(otherUser, attempt.id, saved.id, true), /unavailable/);
      await assert.rejects(lessons.practiceAttachment(director, attempt.id, randomUUID(), true), /unavailable/);
      await assert.rejects(lessons.attachment(account.id, uploadLesson, saved.id, false), /unavailable/);
    }
    const fileQueue = await lessons.management(director, division);
    const submitted = fileQueue.pending.filter(row => row.lessonId === uploadLesson);
    assert.equal(submitted.length, 4);
    const audio = submitted.find(row => row.submittedTypes.includes("audio"))!;
    await lessons.decide(director, { id: audio.id, status: "REVISION", feedback: "Please speak more slowly." });
    const current = fileQueue.lessons.find(row => row.id === uploadLesson)!;
    await lessons.updateContent(director, { id: uploadLesson, revision: current.revision, resources: [],
      tasks: uploadTasks.map(item => ({ ...item, submissionTypes: ["text"] })) });
    const retry = { ...targets[1], uploadKey: randomUUID(), attempt: 2 };
    await assert.rejects(lessons.submit(account.id, { ...retry, response: "Wrong type" }), /requested file/);
    await lessons.submitFile(account.id, retry, async () => formats[1].bytes);
    const updatedUploads = await uploads();
    const revisions = updatedUploads.attempts.filter(row => row.taskId === targets[1].taskId);
    assert.equal(revisions.length, 2);
    assert.notEqual(revisions[0].files[0].fileId, revisions[1].files[0].fileId);
    assert.equal(revisions[1].feedback, "Please speak more slowly.");
    assert.equal(revisions[0].submittedTypes[0], "audio");
    assert.deepEqual(updatedUploads.practiceTasks[1].submissionTypes, ["text"]);

    const choiceId = randomUUID();
    const choiceLesson = { id: choiceId, title: "Your choice", divisionId: division, resources: [] };
    for (const submissionTypes of [[], ["photo"], ["text", "text"]]) {
      await assert.rejects(lessons.publish(director, { ...choiceLesson, tasks: [{ prompt: "Share a pitch.", submissionTypes }] }));
    }
    await lessons.publish(director, { ...choiceLesson, tasks: [
      { prompt: "Share a pitch.", submissionTypes: ["audio", "text", "image"] },
      { prompt: "Send a sample.", submissionTypes: ["video", "document"] },
    ] });
    const choices = async () => (await lessons.assigned(account.id)).lessons.find(row => row.id === choiceId)!;
    const [pitch, sample] = (await choices()).practiceTasks;
    assert.deepEqual(pitch.submissionTypes, ["text", "image", "audio"]);
    const respond = (item: typeof pitch, attempt = 1) => ({ lessonId: choiceId, taskId: item.id, attempt,
      practiceRevision: revisionForTask(item.id, item.prompt, item.submissionTypes) });
    const sendFile = (item: typeof pitch, index: number, attempt = 1) => lessons.submitFile(account.id, {
      ...respond(item, attempt), filename: formats[index].filename, mime: formats[index].mime, uploadKey: randomUUID(),
    }, async () => formats[index].bytes);
    await assert.rejects(sendFile(pitch, 2), /requires/);
    await assert.rejects(lessons.submit(account.id, { ...respond(sample), response: "Not allowed" }), /requested file/);
    await lessons.submit(account.id, { ...respond(pitch), response: "My written pitch" });
    await sendFile(sample, 3);
    const original = (await choices()).attempts;
    assert.equal(original.find(row => row.taskId === sample.id)?.submittedTypes[0], "document");
    const written = original.find(row => row.taskId === pitch.id)!;
    assert.deepEqual(written.allowedTypesSnapshot, pitch.submissionTypes);
    await lessons.decide(director, { id: written.id, status: "REVISION", feedback: "Try speaking your pitch." });
    const published = (await lessons.management(director, division)).lessons.find(row => row.id === choiceId)!;
    await lessons.updateContent(director, { id: choiceId, revision: published.revision, resources: [],
      tasks: [{ ...pitch, submissionTypes: ["video"] }, sample] });
    await assert.rejects(sendFile(pitch, 2, 2), /requires/);
    await sendFile(pitch, 1, 2);
    const history = (await choices()).attempts.filter(row => row.taskId === pitch.id);
    assert.deepEqual(history.map(row => row.submittedTypes[0]), ["audio", "text"]);
    assert.equal(history[1].response, "My written pitch");
    assert.equal(history[1].feedback, "Try speaking your pitch.");
    assert.deepEqual(history[0].allowedTypesSnapshot, pitch.submissionTypes);
    await lessons.decide(director, { id: history[0].id, status: "REVISION", feedback: "Include your name." });
    await lessons.submit(account.id, { ...respond(pitch, 3), response: "Updated written pitch." });
    assert.deepEqual((await choices()).attempts.filter(row => row.taskId === pitch.id).map(row => row.submittedTypes[0]), ["text", "audio", "text"]);
    const mixedId = randomUUID();
    await lessons.publish(director, { id: mixedId, title: "Mixed practice", divisionId: division, resources: [], tasks: [
      { prompt: "Give a complete introduction.", submissionTypes: ["text", "image", "audio", "video", "document"] },
      { prompt: "Share supporting files.", submissionTypes: ["image", "document"] },
      { prompt: "Share photos of your work.", submissionTypes: ["image"] },
    ] });
    const readMixed = async () => (await lessons.assigned(account.id)).lessons.find(row => row.id === mixedId)!;
    const [all, pair, photos] = (await readMixed()).practiceTasks;
    const bundle = { ...respond(all), lessonId: mixedId, uploadKey: randomUUID() };
    const pairTarget = { ...respond(pair), lessonId: mixedId, uploadKey: randomUUID() };
    const full = { response: "A written introduction", files: [...formats, { ...formats[1], filename: "second.mp3" },
      { ...formats[3], filename: "notes.pdf" }, { ...formats[2], filename: "closing.mp4" }] };
    const supportingFiles = { response: "", files: [formats[0], formats[3]] };
    await assert.rejects(lessons.submitFiles(otherUser, bundle, async () => assert.fail("Read before authorization")), /unavailable/);
    await assert.rejects(lessons.submitFiles(account.id, pairTarget, async () => ({ ...supportingFiles, response: "Disallowed" })), /written/);
    await assert.rejects(lessons.submitFiles(account.id, pairTarget, async () => ({ response: "", files: [] })), /one file/);
    for (const invalid of [formats[1], { ...formats[3], bytes: formats[1].bytes }]) {
      await assert.rejects(lessons.submitFiles(account.id, pairTarget, async () => ({ response: "", files: [formats[0], invalid] })));
    }
    let firstObject = "";
    const interrupted = createAdvisorTraining(db, createContentFiles(db, { ...storage, async write(id, bytes) {
      if (firstObject) throw new Error("Interrupted upload");
      firstObject = id;
      await storage.write(id, bytes);
    } }));
    await assert.rejects(interrupted.submitFiles(account.id, pairTarget, async () => supportingFiles), /Interrupted upload/);
    assert.ok(firstObject);
    await assert.rejects(storage.read(firstObject));
    assert.equal((await readMixed()).attempts.length, 0);
    const combined = await lessons.submitFiles(account.id, bundle, async () => full);
    assert.deepEqual(await lessons.submitFiles(account.id, bundle, async () => full), combined);
    await assert.rejects(lessons.submitFiles(account.id, bundle, async () => ({ ...full, response: "Different text" })), /already submitted/);
    await assert.rejects(lessons.submitFiles(account.id, bundle, async () => ({ ...full, files: full.files.slice(1) })), /already submitted/);
    const paired = await lessons.submitFiles(account.id, pairTarget, async () => supportingFiles);
    const photosTarget = { ...respond(photos), lessonId: mixedId, uploadKey: randomUUID() };
    const different = { ...formats[0], filename: "chart.png" };
    const album = { response: "", files: [formats[0], different, formats[0], { ...formats[0], filename: "extra.png" }, formats[0]] };
    const savedPhotos = await lessons.submitFiles(account.id, photosTarget, async () => album);
    assert.equal(new Set(savedPhotos.files.map(file => file.id)).size, album.files.length);
    assert.deepEqual(await lessons.submitFiles(account.id, photosTarget, async () => album), savedPhotos);
    await assert.rejects(lessons.submitFiles(account.id, photosTarget, async () => ({ ...album,
      files: album.files.map(file => file === different ? formats[0] : file) })), /already submitted/);
    const combinedQueue = (await lessons.management(director, division)).pending.filter(row => row.lessonId === mixedId);
    assert.equal(combinedQueue.length, 3);
    const photoReview = combinedQueue.find(row => row.id === savedPhotos.id)!;
    assert.deepEqual(photoReview.submittedTypes, ["image"]);
    assert.deepEqual(photoReview.files.map(file => file.fileId), savedPhotos.files.map(file => file.id));
    assert.deepEqual(photoReview.files.map(file => file.filename), album.files.map(file => file.filename));
    await lessons.decide(director, { id: photoReview.id, status: "COMPLETE", feedback: "Thanks for the photos." });
    const combinedReview = combinedQueue.find(row => row.id === combined.id)!;
    assert.deepEqual(combinedReview.submittedTypes, all.submissionTypes);
    assert.equal(combinedReview.response, full.response);
    assert.deepEqual(combinedReview.files.map(file => file.filename), full.files.map(file => file.filename));
    for (const file of combinedReview.files) {
      assert.equal((await lessons.practiceAttachment(director, combinedReview.id, file.fileId, true)).filename, file.filename);
      assert.equal((await lessons.practiceAttachment(account.id, combinedReview.id, file.fileId, false)).filename, file.filename);
      await assert.rejects(lessons.practiceAttachment(account.id, paired.id, file.fileId, false), /unavailable/);
    }
    await lessons.decide(director, { id: combinedReview.id, status: "REVISION", feedback: "Shorten the introduction." });
    const editable = (await lessons.management(director, division)).lessons.find(row => row.id === mixedId)!;
    await lessons.updateContent(director, { id: mixedId, revision: editable.revision, resources: [], tasks: [pair] });
    await lessons.submitFiles(account.id, { ...bundle, attempt: 2, uploadKey: randomUUID() },
      async () => ({ response: "Shorter introduction", files: [formats[1], formats[2], { ...formats[1], filename: "new.mp3" }] }));
    const revisedAttempts = (await readMixed()).attempts;
    const previous = revisedAttempts.find(row => row.id === combined.id)!;
    assert.equal(previous.feedback, "Shorten the introduction.");
    assert.deepEqual(previous.files, combinedReview.files);
    assert.deepEqual(revisedAttempts.find(row => row.attempt === 2)?.submittedTypes, ["text", "audio", "video"]);
    assert.equal(revisedAttempts.find(row => row.id === paired.id)?.files.length, 2);
    assert.equal(revisedAttempts.find(row => row.attempt === 2)?.files.length, 3);
    const completedAlbum = revisedAttempts.find(row => row.id === savedPhotos.id)!;
    assert.deepEqual(completedAlbum.files, photoReview.files);
    assert.equal(completedAlbum.feedback, "Thanks for the photos.");
    const fileLesson = randomUUID();
    await lessons.publish(director, { id: fileLesson, title: "Documents", divisionId: division, resources: [],
      tasks: [{ prompt: "Share two PDFs.", submissionTypes: ["document", "text"] },
        { prompt: "A second exercise.", submissionTypes: ["document"] },
        { prompt: "Upload an image.", submissionTypes: ["image"] }] });
    const documents = async () => (await lessons.assigned(account.id)).lessons.find(row => row.id === fileLesson)!;
    const [docs, otherDocs, imagesOnly] = (await documents()).practiceTasks;
    const target = { ...respond(docs), lessonId: fileLesson };
    const separate = { ...respond(otherDocs), lessonId: fileLesson };
    const fileInput = { ...target, uploadKey: randomUUID(), filename: "first.pdf", mime: "application/pdf" };
    await assert.rejects(lessons.stageFile(otherUser, fileInput, async () => assert.fail("Read before authorization")), /unavailable/);
    await assert.rejects(lessons.stageFile(account.id, { ...fileInput, filename: "wrong.png", mime: "image/png" },
      async () => formats[0].bytes), /requires PDF/);
    const stage = () => lessons.stageFile(account.id, fileInput, async () => formats[3].bytes);
    const [trial, concurrentTrial] = await Promise.all([stage(), stage()]);
    assert.deepEqual(concurrentTrial, trial);
    assert.deepEqual(await stage(), trial);
    await assert.rejects(lessons.completeUpload(account.id, { ...separate, uploadKey: randomUUID(), fileIds: [trial.id] }), /unavailable/);
    await assert.rejects(lessons.completeUpload(account.id, { ...target, uploadKey: randomUUID(), fileIds: [trial.id, randomUUID()] }), /unavailable/);
    await assert.rejects(lessons.practiceAttachment(account.id, randomUUID(), trial.id, false), /unavailable/);
    assert.equal((await documents()).attempts.length, 0);
    assert.ok(await db.niceJobsPracticeUpload.findUnique({ where: { fileId: trial.id } }));
    await db.niceJobsPracticeUpload.update({ where: { fileId: trial.id }, data: { expiresAt: new Date(0) } });
    await assert.rejects(lessons.completeUpload(account.id, { ...target, uploadKey: randomUUID(), fileIds: [trial.id] }), /expired/);
    await removeExpiredPracticeFiles(db, storage);
    await assert.rejects(storage.read(trial.id));
    assert.equal(await db.niceJobsPracticeUpload.count({ where: { fileId: trial.id } }), 0);

    const large = process.env.NICEJOBS_TEST_LARGE_PRACTICE === "1";
    const content = large ? Buffer.alloc(MAX_CONTENT_BYTES + 1, 32) : Buffer.from(formats[3].bytes);
    if (large) {
      content.write("%PDF-1.7\n");
      content.write("%%EOF", MAX_CONTENT_BYTES - 5);
      await assert.rejects(lessons.stageFile(account.id, fileInput, async () => content), /250 MB/);
    }
    const exact = content.subarray(0, MAX_CONTENT_BYTES);
    const firstFile = await lessons.stageFile(account.id, { ...fileInput, uploadKey: randomUUID() }, async () => exact);
    const secondFile = await lessons.stageFile(account.id, { ...fileInput, uploadKey: randomUUID(), filename: "second.pdf" }, async () => exact);
    assert.equal((await documents()).attempts.length, 0);
    const finish = { ...target, uploadKey: randomUUID(), response: "Two documents", fileIds: [secondFile.id, firstFile.id] };
    const [savedDocs, concurrentFinish] = await Promise.all([
      lessons.completeUpload(account.id, finish), lessons.completeUpload(account.id, finish),
    ]);
    assert.deepEqual(concurrentFinish, savedDocs);
    assert.deepEqual(await lessons.completeUpload(account.id, finish), savedDocs);
    await assert.rejects(lessons.completeUpload(account.id, { ...finish, fileIds: [firstFile.id] }), /already submitted/);
    const documentReviews = (await lessons.management(director, division)).pending.filter(row => row.lessonId === fileLesson);
    assert.equal(documentReviews.length, 1);
    assert.deepEqual(documentReviews[0].files.map(file => file.fileId), finish.fileIds);
    assert.equal(documentReviews[0].response, finish.response);
    assert.equal(await db.niceJobsPracticeUpload.count({ where: { lessonId: fileLesson } }), 0);
    await removeExpiredPracticeFiles(db, storage, new Date(Date.now() + 48 * 60 * 60 * 1000));
    for (const id of finish.fileIds) {
      const owned = await lessons.practiceAttachment(director, savedDocs.id, id, true);
      assert.equal(owned.bytes, exact.byteLength);
      await storage.verify(owned);
    }
    const docFiles = ["reflection.doc", "reflection.docx", "leads.xls", "leads.xlsx", "introduction.ppt", "introduction.pptx"];
    const stagedDocuments: string[] = [];
    for (const filename of docFiles) {
      const readDocument = () => readFile("tests/fixtures/practice-documents/" + filename);
      const upload = { filename, mime: "application/octet-stream", uploadKey: randomUUID() };
      await assert.rejects(lessons.stageFile(account.id, { ...respond(imagesOnly), lessonId: fileLesson, ...upload }, readDocument), /requires JPG/);
      const result = await lessons.stageFile(account.id, { ...separate, ...upload }, readDocument);
      stagedDocuments.push(result.id);
    }
    const additionalPdf = await lessons.stageFile(account.id, { ...separate, uploadKey: randomUUID(),
      filename: "answer.pdf", mime: "application/pdf" }, async () => formats[3].bytes);
    const officeReview = await lessons.completeUpload(account.id, { ...separate, response: "", uploadKey: randomUUID(),
      fileIds: [...stagedDocuments, additionalPdf.id] });
    const saved = (await lessons.management(director, division)).pending.find(row => row.id === officeReview.id)!;
    assert.deepEqual(saved.submittedTypes, ["document"]);
    assert.deepEqual(saved.files.map(file => file.filename), [...docFiles, "answer.pdf"]);
    for (const [index, id] of stagedDocuments.entries()) {
      const original = docFiles[index];
      const download = await lessons.practiceAttachment(director, officeReview.id, id, true);
      assert.equal(download.mediaType, "DOCUMENT");
      assert.equal(download.mime, officeDocumentTypes[original.slice(original.lastIndexOf(".")) as keyof typeof officeDocumentTypes]);
      assert.equal(download.filename, original);
      assert.deepEqual(await storage.read(download.id), await readFile("tests/fixtures/practice-documents/" + original));
      await assert.rejects(lessons.practiceAttachment(otherUser, officeReview.id, id, false), /unavailable/);
    }
    console.log("Verified six Office files and a PDF in one private review, document permissions, MIME types and byte-for-byte downloads.");
    if (large) console.log("Verified two 250 MB PDFs in one 500 MB response and rejected a file one byte over the limit.");
    console.log("Verified library and practice uploads above 10,000 files and 10 GB, including concurrent retries.");
    console.log("Verified staged upload ownership, expiry cleanup, atomic review, order and idempotent retries.");
    console.log("Verified repeated formats, five images in one task, duplicate names, stable retries, file order and one review per response.");
    console.log("Verified mixed attachments, rollback, retries and revisions after task removal.");
    console.log("Verified allowed format choices, file validation, and switching formats across revisions.");
    console.log("Verified private image, audio, video and PDF submissions, type checks, retries, previews and original revision formats.");
    console.log("Verified independent practice, task edits and removals, separate reviews, revision history, and unchanged feedback.");
  } finally {
    try { await db.niceJobsContentFile.deleteMany({ where: { fingerprint: usageFixture, uploaderUserId: director } }); }
    finally { await close(); }
  }
}

// Run the same workflow for an advisor who has accepted an offer and is still onboarding.
export async function checkEnrolledAdvisor(db: PrismaClient, director: string, roleId: string, companyId: string, divisionId: string, productId: string) {
  const otherArea = await db.organization.findUniqueOrThrow({ where: { slug: "aira-labs" } });
  const role = await db.role.create({ data: { name: "Advisor trainee", key: "qa-training-self", organizationId: divisionId,
    permissions: { create: ["organization.read", "nicejobs.application.self", "nicejobs.onboarding.self"].map(key => ({ permission: { connect: { key } } })) } } });
  const advisor = await db.user.create({ data: { email: "advisor-training@example.invalid", person: { create: { displayName: "Advisor trainee",
    memberships: { create: { organizationId: divisionId, roles: { create: { roleId: role.id } } } } } } } });
  const outsider = await db.user.create({ data: { email: "training-outsider@example.invalid", person: { create: { displayName: "Another participant" } } } });
  const template = await db.niceJobsTemplate.create({ data: { companyId, productId, code: "JOB-001" } });
  const version = await db.niceJobsVersion.create({ data: { templateId: template.id, number: 1, title: "Academic Advisor", areas: { create: { divisionId } } } });
  const application = await db.niceJobsApplication.create({ data: { versionId: version.id, companyId, divisionId,
    candidateId: advisor.personId!, creatorUserId: advisor.id, status: "OFFER_ACCEPTED" } });
  const offer = await db.niceJobsOffer.create({ data: { applicationId: application.id, number: 1, status: "ACCEPTED", acceptedAt: new Date(), snapshot: "{}", createdByUserId: director } });
  const plan = await db.niceJobsTrainingPlan.create({ data: { versionId: version.id, configuration: "{}", fingerprint: "qa-training" } });
  const onboarding = await db.niceJobsOnboarding.create({ data: { applicationId: application.id, offerId: offer.id, planId: plan.id } });
  await checkAdvisorTraining(db, director, roleId, divisionId, otherArea.id, advisor.personId!, outsider.id);
  await db.niceJobsOnboarding.update({ where: { id: onboarding.id }, data: { status: "CANCELLED" } });
  assert.deepEqual((await createAdvisorTraining(db).assigned(advisor.id)).lessons, []);
}
