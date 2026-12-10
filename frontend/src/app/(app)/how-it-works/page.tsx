"use client";

import { useRef } from "react";
import { PageHeader } from "@/components/common";

// Seconds into /how-it-works.mp4 where each part of the walkthrough starts.
const CHAPTERS = [
  { at: 0, label: "What DLA and DIBBS are" },
  { at: 16, label: "What The Invisible Hand does" },
  { at: 25, label: "Today's lanes: closing soon, worth quoting, new parts" },
  { at: 33, label: "Open a line" },
  { at: 40, label: "The RFQ PDF, as posted on DIBBS" },
  { at: 47, label: "The price story" },
  { at: 55, label: "The winning-price model and its range" },
  { at: 61, label: "The recommended bid" },
  { at: 68, label: "No quote yet: the cost to beat" },
  { at: 76, label: "Who to ask for a quote" },
  { at: 81, label: "You stay in control" },
  { at: 86, label: "Show the maths" },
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
        description="A 95-second walkthrough: what DLA and DIBBS are, then one real DIBBS line from today's list to a recommended bid. Recorded on the live demo."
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
          The line shown is SPE7L3-27-T-3572 as priced on Dec 10, 2026. Live prices change as new awards post.
        </p>
      </div>
    </div>
  );
}
