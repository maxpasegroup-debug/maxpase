"use client";
import { Feedback } from "@client/components/ui/feedback";
import { useCsrf } from "@client/components/ui/csrf";
import { ChoiceField } from "@client/components/ui/choice-field";
import { MotionPanel } from "@client/components/ui/view-motion";
import { Form } from "@client/components/ui/form";
import { HiddenField } from "@client/components/ui/hidden-field";
import { IntroductionSkeleton } from "@client/components/ui/loading-skeleton";
import { Skeleton, Progress, Button } from "@client/components/ui/primitives";
import { acknowledgeWelcomeIntroduction, introductionCatalog, startIntroduction, updateIntroduction } from "@server/view-actions/ssr-function";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { IntroCarousel } from "./intro-carousel";
import { ArrowLeft, ArrowRight, FastForward, Pause, Play, Rewind, RotateCcw } from "lucide-react";
import styles from "./introduction.module.css";

type Recording = { languageCode: string; languageName: string; title: string; mediaType: "AUDIO" | "VIDEO"; durationSeconds: number; hasThumbnail: boolean };
type Introduction = Recording & { playbackId: number; mediaUrl: string; thumbnailUrl: string };
type PublicLanguage = { languageCode: string; languageName: string };
function whileOpen<T>(request: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    request.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
const sessionRequestTimeout = 15_000;
const languageChoices = [
  { code: "en", nativeName: "English", englishName: "English" },
  { code: "ml", nativeName: "മലയാളം", englishName: "Malayalam" },
  { code: "ta", nativeName: "தமிழ்", englishName: "Tamil" },
  { code: "hi", nativeName: "हिन्दी", englishName: "Hindi" },
  { code: "kn", nativeName: "ಕನ್ನಡ", englishName: "Kannada" },
];
const playbackTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

type Catalog = { items: Recording[] };
const catalogs = new Map<string, { request: Promise<Catalog>; expires: number }>();

function loadCatalog(base: string) {
  const cached = catalogs.get(base);
  if (cached && cached.expires > Date.now()) return cached.request;
  const entry = {
    expires: Infinity,
    request: introductionCatalog().then(catalog => {
      entry.expires = Date.now() + 30_000;
      return catalog;
    }).catch(error => { catalogs.delete(base); throw error; })
  };
  catalogs.set(base, entry);
  return entry.request;
}

function languageLabel(language: PublicLanguage) {
  const code = language.languageCode.toLowerCase().split("-")[0];
  const standard = languageChoices.find(item => item.code === code);
  return standard ?? { code: language.languageCode.toLowerCase(), nativeName: language.languageName, englishName: language.languageName };
}

export function Introduction({ base }: { base: string }) {
  const [saved, acknowledge, leaving] = useActionState(acknowledgeWelcomeIntroduction, {});
  const [selectedLanguage, setSelectedLanguage] = useState("");
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const video = useRef<HTMLVideoElement>(null), audio = useRef<HTMLAudioElement>(null), sessionOpen = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const [buffering, setBuffering] = useState(false);
  const [speed, setSpeed] = useState(1);
  const generation = useRef(0);
  const starting = useRef<AbortController | null>(null);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [catalogState, setCatalogState] = useState<"loading" | "ready" | "failed">("loading");
  const [items, setItems] = useState<Recording[]>([]), [active, setActive] = useState<Introduction | null>(null), [duration, setDuration] = useState(0), [position, setPosition] = useState(0), [playing, setPlaying] = useState(false), [error, setError] = useState("");
  const [ending, setEnding] = useState<"none" | "verifying" | "verified" | "partial" | "unverified">("none");
  const ended = ending !== "none";
  const [loadingPlayer, setLoadingPlayer] = useState(false);
  const panel = loadingPlayer ? "starting" : active ? (ended ? "ended" : "playing") : "languages";
  const panelHeading = useRef<HTMLHeadingElement>(null);
  const languagePicker = useRef<HTMLDivElement>(null);
  const previousPanel = useRef(panel);
  useEffect(() => {
    if (previousPanel.current !== panel) {
      if (panel === "languages") languagePicker.current?.querySelector<HTMLButtonElement>('button[aria-haspopup="listbox"]')?.focus();
      if (panel === "playing" || panel === "ended") panelHeading.current?.focus();
      previousPanel.current = panel;
    }
  }, [panel]);
  const csrf = useCsrf();
  const currentMedia = () => active?.mediaType === "VIDEO" ? video.current : audio.current;
  const displayLanguages = (catalogState !== "ready" ? languageChoices.map(language => ({
    languageCode: language.code, languageName: language.englishName
  })) : items).map(language => ({ ...languageLabel(language), languageCode: language.languageCode }))
    .sort((a, b) => {
      const order = (code: string) => { const index = languageChoices.findIndex(item => item.code === code); return index < 0 ? Number.MAX_SAFE_INTEGER : index; };
      return order(a.code) - order(b.code) || a.englishName.localeCompare(b.englishName);
    });
  const emptyCatalog = catalogState === "ready" && items.length === 0;
  const continueToRegistration = ending === "verified" || emptyCatalog;
  const selectedUnavailable = Boolean(selectedLanguage) && catalogState === "ready" && !items.some(item => item.languageCode === selectedLanguage);
  const report = useCallback((status: "PLAYING" | "PAUSED" | "ENDED" | "ABANDONED", position: number) => {
    const task = queue.current.then(async () => {
      const signal = AbortSignal.timeout(sessionRequestTimeout);
      const result = await whileOpen(updateIntroduction(csrf, status, position), signal);
      if (!result.ok) throw new Error(result.error);
      return result.data;
    });
    queue.current = task.catch(() => {});
    return task;
  }, [csrf]);
  useEffect(() => {
    let subscribed = true;
    void loadCatalog(base).then(data => {
      if (!subscribed) return;
      setItems(data.items);
      setCatalogState("ready");
    }).catch(() => { if (subscribed) setCatalogState("failed"); });
    return () => { subscribed = false; };
  }, [base, catalogAttempt]);

  useEffect(() => {
    return () => {
      generation.current++;
      starting.current?.abort();
      if (sessionOpen.current) {
        sessionOpen.current = false;
        void report("ABANDONED", 0).catch(() => {});
      }
    };
  }, [report]);
  async function continueToIntroduction() {
    if (!selectedLanguage || selectedUnavailable || starting.current || leaving) return;
    const controller = new AbortController();
    starting.current = controller;
    let timer: number | undefined;
    const visit = ++generation.current;
    setError(""); setLoadingPlayer(true);
    try {
      await whileOpen(queue.current, controller.signal);
      controller.signal.throwIfAborted();
      timer = window.setTimeout(() => controller.abort(), sessionRequestTimeout);
      const result = await whileOpen(startIntroduction(csrf, selectedLanguage), controller.signal);
      if (visit !== generation.current) return;
      if (!result.ok) throw new Error(result.error);
      const session = result.data;
      const recording = session.introduction;
      const mediaPath = `${base}/intro-media/${encodeURIComponent(recording.languageCode)}`;
      setActive({ ...recording, playbackId: visit, durationSeconds: session.durationSeconds, mediaUrl: mediaPath + "/media",
        thumbnailUrl: recording.hasThumbnail ? mediaPath + "/thumbnail" : "/images/nice-jobs-hero-v2.webp" });
      sessionOpen.current = true; setBuffering(false); setSpeed(1); setPosition(0); setDuration(session.durationSeconds); setEnding("none");
    } catch (cause) {
      if (visit === generation.current) {
        setError(controller.signal.aborted ? "The introduction took too long to start. Select Play introduction to try again."
          : cause instanceof Error ? cause.message : "Could not start the introduction. Try again.");
      }
    } finally {
      window.clearTimeout(timer);
      starting.current = null;
      if (visit === generation.current) setLoadingPlayer(false);
    }
  }
  useEffect(() => {
    if (!active || !playing || ended) return;
    const element = currentMedia();
    if (!element) return;
    let pending = false;
    const timer = window.setInterval(() => {
      if (pending || element.paused || element.ended) return;
      pending = true;
      void report("PLAYING", element.currentTime)
        .catch(() => { if (sessionOpen.current) setError("Connection interrupted. Keep this introduction open and retry playback."); })
        .finally(() => { pending = false; });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [active, ended, playing, report]);
  async function togglePlayback() {
    const element = currentMedia(); if (!element) return;
    if (element.paused) {
      try { if (element.error) element.load(); await element.play(); setError(""); }
      catch { setPlaying(false); setError("Playback could not start. Check your connection and press Play again."); }
    } else { element.pause(); setPlaying(false); void report("PAUSED", element.currentTime).catch(() => {}); }
  }
  function seek(seconds: number) {
    const media = currentMedia();
    if (!media || !Number.isFinite(media.duration)) return;
    media.currentTime = Math.max(0, Math.min(media.duration, media.currentTime + seconds));
    setPosition(media.currentTime);
  }
  function changeSpeed() {
    const media = currentMedia();
    if (!media) return;
    media.playbackRate = speed === 1 ? 2 : 1;
    setSpeed(media.playbackRate);
  }
  async function finish(position: number) {
    if (!sessionOpen.current || leaving) return;
    const visit = generation.current;
    sessionOpen.current = false;
    setPlaying(false);
    setEnding("verifying");
    try {
      const result = await report("ENDED", position);
      if (generation.current !== visit) return;
      setEnding(result.complete ? "verified" : "partial");
      setError("");
    } catch {
      if (generation.current !== visit) return;
      setEnding("unverified");
      setError("");
    }
  }
  const mediaEvents = {
    onLoadedMetadata: (event: React.SyntheticEvent<HTMLMediaElement>) => {
      const length = event.currentTarget.duration;
      if (Number.isFinite(length)) setDuration(length);
    },
    onTimeUpdate: (event: React.SyntheticEvent<HTMLMediaElement>) => setPosition(event.currentTarget.currentTime),
    onPlay: () => {
      setPlaying(true);
      void report("PLAYING", currentMedia()?.currentTime ?? 0).catch(() => setError("Could not save playback progress. Please retry playback."));
    },
    onCanPlay: () => setBuffering(false),
    onPlaying: () => setBuffering(false),
    onWaiting: () => setBuffering(true),
    onPause: () => { setPlaying(false); setBuffering(false); },
    onEnded: (event: React.SyntheticEvent<HTMLMediaElement>) => finish(event.currentTarget.currentTime),
    onError: () => { setPlaying(false); setBuffering(false); setError("The recording couldn’t load. Press Play to retry, or choose another language."); }
  };
  return <section className={styles.player} aria-label="Introduction player">
      {active && !loadingPlayer && <header className={styles.header}>
        <Button type="button" variant="light" className={styles.back} isDisabled={leaving || ending === "verifying"} onPress={() => {
          currentMedia()?.pause();
          if (sessionOpen.current) void report("ABANDONED", 0).catch(() => {});
          sessionOpen.current = false;
          setActive(null); setPlaying(false); setEnding("none"); setError("");
        }}><ArrowLeft size={16} aria-hidden="true"/> Change language</Button>
        <h3 ref={panelHeading} tabIndex={-1} lang={active.languageCode}>{active.title}</h3>
        <p>{active.languageName} · {active.mediaType === "AUDIO" ? "Audio" : "Video"} · {playbackTime(duration || active.durationSeconds)}</p>
      </header>}
      <MotionPanel view={panel}>
        {loadingPlayer && <IntroductionSkeleton player count={languageChoices.length} label="Loading introduction…" />}
        {!loadingPlayer && !active && <>
          <p className={styles.lead}>Choose a recording or skip ahead to registration.</p>
          {catalogState === "loading" && <div role="status" className={styles.catalogStatus}>
            <Skeleton aria-hidden="true" className={styles.catalogPlaceholder}/> Loading recording details…
          </div>}
          {displayLanguages.length > 0 && <div ref={languagePicker}><ChoiceField
            label="Introduction language" className={styles.languageTrigger} optionClassName={styles.languageOption}
            placeholder="Choose your language" disabled={leaving}
            open={languageMenuOpen} onOpenChange={setLanguageMenuOpen}
            value={selectedUnavailable ? "" : selectedLanguage}
            onValueChange={value => { setSelectedLanguage(value); setError(""); }}
            options={displayLanguages.map(language => {
              const item = items.find(recording => recording.languageCode === language.languageCode);
              const name = language.nativeName === language.englishName ? language.nativeName : `${language.nativeName} · ${language.englishName}`;
              const label = item ? `${name} — ${item.mediaType === "AUDIO" ? "Audio" : "Video"} · ${playbackTime(item.durationSeconds)}` : name;
              return { value: language.languageCode, label, lang: language.languageCode };
            })}
          /></div>}
          {selectedUnavailable && items.length > 0 && <Feedback>That recording is unavailable. Please choose another language.</Feedback>}
          {catalogState === "failed" && <Feedback tone="warning">
            Couldn’t load recording details. <Button type="button" className={styles.retry} variant="light" isDisabled={leaving} onPress={() => {
              setCatalogState("loading"); setCatalogAttempt(attempt => attempt + 1);
            }}>Try again</Button>
          </Feedback>}
          {emptyCatalog && <Feedback>No recordings are available. You can continue to registration.</Feedback>}
          {error && <Feedback tone="danger">{error}</Feedback>}
        </>}
        {!loadingPlayer && active && !ended && <>
          {active.mediaType === "VIDEO"
            ? <video autoPlay ref={video} key={active.playbackId} src={active.mediaUrl} playsInline preload="metadata" aria-label={active.title} {...mediaEvents} />
            : <><IntroCarousel cover={active.thumbnailUrl} position={position} /><audio autoPlay ref={audio} key={active.playbackId} src={active.mediaUrl} preload="metadata" aria-label={active.title} {...mediaEvents} /></>}
          {error && <Feedback tone="danger">{error}</Feedback>}
          <div className={styles.progress}>
            {buffering && !ended && !error ? <Skeleton className={styles.bufferingTrack} role="status" aria-label="Loading introduction…" />
              : <Progress size="sm" className={styles.playbackProgress} maxValue={duration || active.durationSeconds || 1} value={position} aria-label="Introduction playback progress" aria-valuetext={`${playbackTime(position)} of ${playbackTime(duration || active.durationSeconds)}`}/>}
            <span>{playbackTime(position)} / {playbackTime(duration || active.durationSeconds)}</span>
          </div>
          <fieldset disabled={leaving} className={styles.playbackControls} aria-label="Playback controls">
            <Button type="button" onPress={changeSpeed} aria-label="Double playback speed" aria-pressed={speed === 2} title={speed === 2 ? "Return to normal speed" : "Play at double speed"}>{speed}×</Button>
            <Button isIconOnly type="button" onPress={() => seek(-10)} aria-label="Back 10 seconds" title="Back 10 seconds"><Rewind aria-hidden="true"/></Button>
            <Button type="button" className={styles.playToggle} onPress={() => void togglePlayback()} aria-label={playing ? "Pause playback" : "Play introduction"} title={playing ? "Pause playback" : "Play introduction"}>{playing ? <Pause aria-hidden="true"/> : <Play aria-hidden="true"/>}{playing ? "Pause" : "Play"}</Button>
            <Button isIconOnly type="button" onPress={() => seek(10)} aria-label="Forward 10 seconds" title="Forward 10 seconds"><FastForward aria-hidden="true"/></Button>
          </fieldset>
        </>}
        {active && ended && !loadingPlayer && <Feedback tone={ending === "verified" ? "success" : ending === "unverified" ? "danger" : "primary"}>
          {ending === "verifying" ? "Checking playback…"
            : ending === "verified" ? "Introduction complete. You can continue to registration."
            : ending === "partial" ? "You listened to part of the introduction. Replay it or skip to registration."
            : "Playback couldn’t be verified. Replay the introduction or skip to registration."}
        </Feedback>}
        {active && ended && !loadingPlayer && error && <Feedback tone="danger">{error}</Feedback>}
      </MotionPanel>
      <Form aria-busy={leaving} action={acknowledge} onSubmit={() => {
        currentMedia()?.pause();
        if (starting.current) {
          generation.current++;
          starting.current.abort();
          setLoadingPlayer(false);
        }
      }}>
        <HiddenField name="position" value={position} />
        {saved.error && <Feedback tone="danger">{saved.error}</Feedback>}
        <div className={styles.actions}>
          {!loadingPlayer && !active && !emptyCatalog &&
            <Button color="primary" type="button" className={styles.primary} onPress={() => void continueToIntroduction()} isDisabled={leaving || !selectedLanguage || selectedUnavailable}>
              Play introduction <Play size={16} aria-hidden="true"/>
            </Button>}
          <Button type="submit" name="intent" value={ending === "verified" ? "continue" : "skip"} isDisabled={leaving}
            className={ended || emptyCatalog ? styles.primary : styles.secondary}
            endContent={<ArrowRight size={16} aria-hidden="true"/>}>
            {leaving ? "Opening registration…" : continueToRegistration ? "Continue to registration" : "Skip to registration"}
          </Button>
          {!loadingPlayer && active && ended && <Button type="button" isDisabled={leaving || ending === "verifying"} className={styles.secondary}
            onPress={() => void continueToIntroduction()} startContent={<RotateCcw size={16} aria-hidden="true"/>}>Replay</Button>}
        </div>
      </Form>
    </section>;
}
