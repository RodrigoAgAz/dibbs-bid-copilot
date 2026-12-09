"use client";

import { useRef } from "react";
import { PageHeader } from "@/components/common";

// Seconds into /how-it-works.mp4 where each part of the walkthrough starts.
const CHAPTERS = [
  { at: 0, label: "What DLA and DIBBS are" },
  { at: 16, label: "Where the solicitations come from" },
  { at: 22, label: "Today's lanes: closing soon, ready to bid, worth quoting" },
  { at: 31, label: "Open a line" },
  { at: 35, label: "The price story" },
  { at: 42, label: "The winning-price model and its range" },
  { at: 48, label: "Supplier quotes, emailed and read for you" },
  { at: 55, label: "Landed cost" },
  { at: 64, label: "The bid that pays best" },
  { at: 77, label: "You stay in control" },
  { at: 82, label: "Show the maths" },
];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function HowItWorksPage() {
  const video = useRef<HTMLVideoElement>(null);

  function jump(at: number) {
    const v = video.current;
    if (!v) return;
    v.currentTime = at;
    void v.play();
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="How it works"
        description="A 90-second walkthrough: what DLA and DIBBS are, then one real DIBBS line from today's list to a recommended bid. Recorded on the live demo."
      />
      <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
        <video
          ref={video}
          className="block aspect-video w-full bg-muted"
          src="/how-it-works.mp4"
          poster="/how-it-works-poster.jpg"
          controls
          playsInline
          preload="metadata"
          data-testid="how-it-works-video"
        >
          <track kind="captions" src="/how-it-works.vtt" srcLang="en" label="English" default />
          Your browser can&apos;t play this video. <a href="/how-it-works.mp4">Download it</a> instead.
        </video>
      </div>
      <div className="mt-4 rounded-lg border bg-card p-4">
        <div className="text-sm font-semibold">In the video</div>
        <ol className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
          {CHAPTERS.map((c) => (
            <li key={c.at}>
              <button
                type="button"
                onClick={() => jump(c.at)}
                className="flex w-full items-baseline gap-3 rounded-md px-2 py-1 text-left text-[13px] hover:bg-accent"
              >
                <span className="w-9 shrink-0 font-mono text-xs text-muted-foreground">{clock(c.at)}</span>
                <span>{c.label}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-muted-foreground">
          The line shown is SPE7L1-27-Q-0278 as priced on Dec 9, 2026. Live prices and quotes change as new awards post; supplier quotes in the
          demo are simulated.
        </p>
      </div>
    </div>
  );
}
