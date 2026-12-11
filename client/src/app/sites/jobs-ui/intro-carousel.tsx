"use client";
import { Button } from "@client/components/ui/primitives";
import { Image } from "@client/components/ui/media";
import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import styles from "./introduction.module.css";

const Slide = motion.create(Image);

const photos = [
  "/images/nicejobs-learn-together.webp",
  "/images/nicejobs-guided-practice.webp",
  "/images/nicejobs-cinematic-experience.webp",
  "/images/nicejobs-next-chapter.webp",
  "/images/nicejobs-cinematic-invitation.webp"
];

export function IntroCarousel({ cover, position }: { cover: string; position: number }) {
  const reduced = useReducedMotion();
  const slides = [cover, ...photos];
  const [offset, setOffset] = useState(0);
  const playbackSlide = reduced ? 0 : Math.floor(position / 8) % slides.length;
  const active = (playbackSlide + offset) % slides.length;
  return <div className={styles.introCarousel} role="group" aria-roledescription="carousel" aria-label="Nice Jobs introduction photos">
    {slides.map((source, index) => <Slide initial={false} animate={{ opacity: index === active ? 1 : 0 }} transition={{ duration: reduced ? 0 : 0.2, ease: "easeOut" }} key={source} src={source} alt="" fill sizes="(max-width: 660px) 92vw, 590px" unoptimized={!source.startsWith("/images/")}
      className={styles.introSlide} />)}
    <div className={styles.introSlideMarkers} role="group" aria-label="Choose a photo">
      {slides.map((source, index) => <Button key={source} isIconOnly disableRipple type="button" className={styles.introSlideDot}
        aria-label={`Show photo ${index + 1} of ${slides.length}`} aria-current={index === active ? "true" : undefined}
        onPress={() => setOffset((index - playbackSlide + slides.length) % slides.length)} />)}
    </div>
  </div>;
}
