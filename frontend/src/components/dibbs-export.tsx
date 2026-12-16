"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, errorMessage, unwrap } from "@/lib/api/client";
import { useMe, useReadOnly } from "@/lib/hooks";

/** Plain text, no byte-order mark: the file goes to DIBBS's batch quote upload as written. */
function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=us-ascii" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The broker's bids as a DIBBS batch quote file. No lineIds: every open line with a recorded bid.
 * The app submits nothing: the broker uploads the file on DIBBS and submits there.
 */
export function DibbsExportButton({ lineIds, label = "DIBBS quote file" }: { lineIds?: number[]; label?: string }) {
  const readOnly = useReadOnly();
  const { data: me } = useMe();
  const [notes, setNotes] = useState<string[]>([]);
  const run = useMutation({
    mutationFn: async () => unwrap(await api.POST("/api/rfq/dibbs-batch", { body: { line_ids: lineIds ?? null } })),
    onSuccess: (out) => {
      downloadText(out.filename, out.content);
      setNotes(out.warnings);
    },
    onError: () => setNotes([]),
  });
  // Hidden until we know who is signed in, so read-only visitors don't see it flash up and vanish.
  if (!me || readOnly) return null;
  const err = run.error ? errorMessage(run.error) : null;
  return (
    <div className="flex flex-col items-end gap-1" data-testid="dibbs-export">
      <Button
        variant="outline"
        size="sm"
        onClick={() => run.mutate()}
        disabled={run.isPending}
        title="Download a batch quote file to upload on DIBBS (Quote > Batch Quote Upload). Nothing is submitted from here."
      >
        <FileUp /> {run.isPending ? "Building…" : label}
      </Button>
      {err && (
        <p className="max-w-sm text-right text-[11px] text-destructive">
          {err}
          {err.includes("profile") && (
            <>
              {" "}
              <Link href="/settings" className="underline">
                Open Settings
              </Link>
            </>
          )}
        </p>
      )}
      {run.isSuccess && (
        <div className="max-w-sm text-right text-[11px] text-muted-foreground">
          {run.data.lines} line{run.data.lines === 1 ? "" : "s"} written. Upload the file on DIBBS and submit there.
          {notes.length > 0 && (
            <ul className="mt-1 list-disc pl-4 text-left text-warning">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
