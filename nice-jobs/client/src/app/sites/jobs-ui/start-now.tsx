"use client";
import { Feedback } from "@client/components/ui/feedback";
import { useCsrf } from "@client/components/ui/csrf";
import { ChoiceField } from "@client/components/ui/choice-field";
import { MotionPanel } from "@client/components/ui/view-motion";
import { PendingLabel } from "@client/components/ui/pending-label";
import { IntroductionSkeleton } from "@client/components/ui/loading-skeleton";
import { Skeleton, Progress, Button } from "@client/components/ui/primitives";
import { introductionCatalog, startIntroduction, updateIntroduction } from "@server/view-actions/ssr-function";
import { useCallback, useEffect, useRef, useState } from "react";
import { IntroCarousel } from "./intro-carousel";
import { IntroAnimation } from "./intro-animation";
import { ArrowLeft, ArrowRight, AudioLines, FastForward, Gauge, Pause, Play, Rewind, SkipForward, X } from "lucide-react";
import styles from "./landing.module.css";

type Introduction = { languageCode: string; languageName: string; title: string; mediaType: "AUDIO" | "VIDEO"; durationSeconds: number; hasThumbnail: boolean; mediaUrl: string; thumbnailUrl: string };
type PublicLanguage = { languageCode: string; languageName: string };
type Recording = Omit<Introduction, "mediaUrl" | "thumbnailUrl">;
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
const apiBase = (signup: string) => signup.startsWith("/sites/jobs") ? "/sites/jobs" : "";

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

export function prefetchIntroduction(signup: string) {
  void loadCatalog(apiBase(signup)).catch(() => {});
}

export function Introduction({ signup, selectedLanguage, setSelectedLanguage, languageMenuOpen, setLanguageMenuOpen, onContinue, onClose, saving, setSaving }: {
  signup: string; selectedLanguage: string; setSelectedLanguage: (code: string) => void;
  languageMenuOpen: boolean; setLanguageMenuOpen: (open: boolean) => void;
  onContinue?: () => void; onClose: () => void; saving: boolean; setSaving: (saving: boolean) => void;
}) {
  const video = useRef<HTMLVideoElement>(null), audio = useRef<HTMLAudioElement>(null), sessionOpen = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const finishing = useRef(false);
  const [buffering, setBuffering] = useState(false);
  const [speed, setSpeed] = useState(1);
  const generation = useRef(0);
  const starting = useRef<AbortController | null>(null);
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [catalogState, setCatalogState] = useState<"loading" | "ready" | "failed">("loading");
  const [canSkip, setCanSkip] = useState(false);
  const [items, setItems] = useState<Recording[]>([]), [active, setActive] = useState<Introduction | null>(null), [duration, setDuration] = useState(0), [position, setPosition] = useState(0), [playing, setPlaying] = useState(false), [complete, setComplete] = useState(false), [error, setError] = useState("");
  const [loadingPlayer, setLoadingPlayer] = useState(false);
  const panel = loadingPlayer ? "starting" : active ? (complete ? "complete" : "playing") : "languages";
  const base = apiBase(signup);
  const csrf = useCsrf();
  const currentMedia = () => active?.mediaType === "VIDEO" ? video.current : audio.current;
  const displayLanguages = (catalogState !== "ready" ? languageChoices.map(language => ({
    languageCode: language.code, languageName: language.englishName
  })) : items).map(language => ({ ...languageLabel(language), languageCode: language.languageCode }))
    .sort((a, b) => {
      const order = (code: string) => { const index = languageChoices.findIndex(item => item.code === code); return index < 0 ? Number.MAX_SAFE_INTEGER : index; };
      return order(a.code) - order(b.code) || a.englishName.localeCompare(b.englishName);
    });
  const selectedUnavailable = Boolean(selectedLanguage) && catalogState === "ready" && !items.some(item => item.languageCode === selectedLanguage);
  const report = useCallback((status: "PLAYING" | "PAUSED" | "ENDED" | "ABANDONED" | "SKIPPED", position: number) => {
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
      if (sessionOpen.current && !finishing.current) {
        sessionOpen.current = false;
        void report("ABANDONED", 0).catch(() => {});
      }
    };
  }, [report]);
  async function continueToIntroduction() {
    if (!onContinue || !selectedLanguage || selectedUnavailable || starting.current) return;
    const controller = new AbortController();
    starting.current = controller;
    const timer = setTimeout(() => controller.abort(), sessionRequestTimeout);
    const visit = generation.current;
    setError(""); setLoadingPlayer(true);
    try {
      await queue.current;
      controller.signal.throwIfAborted();
      const result = await whileOpen(startIntroduction(csrf, selectedLanguage), controller.signal);
      if (visit !== generation.current) return;
      if (!result.ok) throw new Error(result.error);
      const session = result.data;
      const recording = session.introduction;
      const mediaPath = `${base}/intro-media/${encodeURIComponent(recording.languageCode)}`;
      setActive({ ...recording, durationSeconds: session.durationSeconds, mediaUrl: mediaPath + "/media",
        thumbnailUrl: recording.hasThumbnail ? mediaPath + "/thumbnail" : "/images/nice-jobs-hero-v2.webp" });
      sessionOpen.current = true; setCanSkip(session.canSkip); setBuffering(false); setSpeed(1); setPosition(0); setDuration(session.durationSeconds); setComplete(false);
    } catch (cause) {
      if (visit === generation.current) {
        setError(controller.signal.aborted ? "The introduction took too long to start. Press Continue to try again."
          : cause instanceof Error ? cause.message : "Could not start the introduction. Try again.");
      }
    } finally {
      clearTimeout(timer);
      starting.current = null;
      if (visit === generation.current) setLoadingPlayer(false);
    }
  }
  useEffect(() => {
    if (!active || !playing || complete) return;
    const element = currentMedia();
    if (!element) return;
    const timer = window.setInterval(() => {
      if (element && !element.paused && !element.ended) void report("PLAYING", element.currentTime).catch(() => setError("Connection interrupted. Keep this introduction open and retry playback."));
    }, 4000);
    return () => window.clearInterval(timer);
  }, [active, complete, playing, report]);
  async function togglePlayback() {
    const element = currentMedia(); if (!element) return;
    if (element.paused) {
      try { await element.play(); setError(""); }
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
  async function finish(status: "SKIPPED" | "ENDED") {
    if (finishing.current || !sessionOpen.current) return;
    finishing.current = true;
    setSaving(true);
    setError("");
    const media = currentMedia();
    media?.pause();
    try {
      const result = await report(status, media?.currentTime ?? 0);
      if (!result.complete) throw new Error("Unable to unlock signup. Replay the introduction and try again.");
      sessionOpen.current = false;
      setComplete(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to unlock signup. Replay the introduction and try again.");
    } finally {
      finishing.current = false;
      setSaving(false);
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
    onEnded: () => void finish("ENDED"),
    onError: () => { setBuffering(false); setError("This introduction could not load. Please try again."); }
  };
  return <div className={styles.introDialog}>
    <header className={styles.introDialogHeader}>
      <div>
        {active && <Button type="button" className={styles.introBack} isDisabled={saving} onClick={() => {
          currentMedia()?.pause();
          if (sessionOpen.current) void report("ABANDONED", 0).catch(() => {});
          sessionOpen.current = false;
          setActive(null); setPlaying(false); setComplete(false); setError("");
        }} aria-label="Choose another language"><ArrowLeft size={16}/> {active.languageName}</Button>}
        <h2 className={styles.modalTitle} lang={active?.languageCode}>{active ? active.title : "Choose your language"}</h2>
      </div>
      <Button isIconOnly type="button" aria-label="Close introduction" isDisabled={saving} onPress={onClose}><X size={20}/></Button>
    </header>
    <MotionPanel view={panel}>
      {loadingPlayer && <IntroductionSkeleton player count={languageChoices.length} label="Loading introduction…" />}
      {!loadingPlayer && !active && <>
        <IntroAnimation src="/images/choose-your-language.lottie" className={styles.languageAnimation} />
        <p className={styles.introLead}>Select a language for your Nice Jobs introduction.</p>
        {displayLanguages.length > 0 && <ChoiceField
          aria-label="Introduction languages" className={styles.languageTrigger} placeholder="Choose your language"
          open={languageMenuOpen} onOpenChange={setLanguageMenuOpen}
          value={selectedUnavailable ? "" : selectedLanguage}
          onValueChange={value => { setSelectedLanguage(value); setError(""); }}
          options={displayLanguages.map(language => {
            const item = items.find(recording => recording.languageCode === language.languageCode);
            const name = language.nativeName === language.englishName ? language.nativeName : `${language.nativeName} · ${language.englishName}`;
            const label = item ? `${name} — ${item.mediaType === "AUDIO" ? "Audio" : "Video"} · ${playbackTime(item.durationSeconds)}` : name;
            return { value: language.languageCode, label, lang: language.languageCode };
          })}
        />}
        {selectedUnavailable && items.length > 0 && <Feedback>That recording is unavailable. Please choose another language.</Feedback>}
        {catalogState === "failed" && <Feedback className={styles.videoError}>
          Couldn’t load the full list of recordings. <Button size="sm" variant="light" onPress={() => {
            setCatalogState("loading"); setCatalogAttempt(attempt => attempt + 1);
          }}>Try again</Button>
        </Feedback>}
        {catalogState === "ready" && !items.length && <Feedback className={styles.introUnavailableMessage}>We're preparing your NICEJOBS introduction. Please check back soon.</Feedback>}
        {error && <Feedback tone="danger" className={styles.videoError}>{error}</Feedback>}
        <div className={styles.introContinueRow}>
          <Button color="primary" type="button" className={styles.introContinue} onClick={() => void continueToIntroduction()} isDisabled={!onContinue || !selectedLanguage || selectedUnavailable}>
            {!onContinue && selectedLanguage ? "Opening signup…" : "Continue to Introduction"} <ArrowRight size={18}/>
          </Button>
        </div>
      </>}
      {!loadingPlayer && active && <>
        {active.mediaType === "VIDEO"
          ? <video ref={video} key={active.mediaUrl} src={active.mediaUrl} playsInline preload="metadata" aria-label={active.title} {...mediaEvents} />
          : <><IntroCarousel cover={active.thumbnailUrl} position={position} /><audio autoPlay ref={audio} key={active.mediaUrl} src={active.mediaUrl} preload="metadata" aria-label={active.title} {...mediaEvents} /></>}
        {error && <Feedback tone="danger" className={styles.videoError}>{error}</Feedback>}
        <div className={styles.introProgress}>
          <AudioLines size={23} className={styles.waveIcon} data-playing={playing && !buffering && !complete} aria-hidden="true"/>
          {buffering && !complete && !error ? <Skeleton className={styles.bufferingTrack} role="status" aria-label="Loading introduction…" />
            : <Progress size="sm" className={styles.playbackProgress} maxValue={duration || active.durationSeconds || 1} value={position} aria-label="Introduction playback progress" aria-valuetext={`${playbackTime(position)} of ${playbackTime(duration || active.durationSeconds)}`}/>}
          <span>{playbackTime(position)} / {playbackTime(duration || active.durationSeconds)}</span>
        </div>
        {!complete && <fieldset className={styles.playbackControls} aria-label="Playback controls" disabled={saving}>
          <Button isIconOnly type="button" onClick={changeSpeed} aria-label="Double playback speed" aria-pressed={speed === 2} title={speed === 2 ? "Return to normal speed" : "Play at double speed"}><Gauge aria-hidden="true"/></Button>
          <Button isIconOnly type="button" onClick={() => seek(-10)} aria-label="Back 10 seconds" title="Back 10 seconds"><Rewind aria-hidden="true"/></Button>
          <Button isIconOnly type="button" className={styles.playToggle} onClick={() => void togglePlayback()} aria-label={playing ? "Pause playback" : "Play introduction"} title={playing ? "Pause playback" : "Play introduction"}>{playing ? <Pause aria-hidden="true"/> : <Play aria-hidden="true"/>}</Button>
          <Button isIconOnly type="button" onClick={() => seek(10)} aria-label="Forward 10 seconds" title="Forward 10 seconds"><FastForward aria-hidden="true"/></Button>
          {canSkip && <Button isIconOnly type="button" aria-label="Skip introduction" title="Skip introduction" onClick={() => void finish("SKIPPED")}><SkipForward aria-hidden="true"/></Button>}
        </fieldset>}
        <div className={styles.playerActions}>
          {complete ? <Button type="button" color="primary" onPress={onContinue} className={styles.introContinue}>I’m Ready — Continue to Application <ArrowRight size={18}/></Button>
            : <Button type="button" className={`${styles.introContinue} ${styles.pendingContinue}`} isDisabled aria-busy={saving}>
              <span className={styles.pendingFill} style={{ width: `${Math.min(100, position / (duration || 1) * 100)}%` }} aria-hidden="true" />
              <span>{saving ? "Saving…" : "Continue"}</span>{saving ? <PendingLabel /> : <ArrowRight size={16}/>}
            </Button>}
        </div>
        <IntroAnimation src="/images/introduction-footer.lottie" className={styles.introFooterAnimation} />
      </>}
    </MotionPanel>
  </div>;
}
