"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readCookie } from "@/lib/api/client";
import { AUTH_PAGES } from "@/lib/flags";

const PRIMARY = "rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground hover:bg-primary/90";

/** The landing header's buttons: "Open the app" when already signed in, otherwise log in (and sign up when enabled). */
export function PublicHeaderAction() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => setSignedIn(Boolean(readCookie("csrf_token"))), []);
  if (signedIn)
    return (
      <Link href="/dashboard" className={PRIMARY}>
        Open the app
      </Link>
    );
  if (!AUTH_PAGES)
    return (
      <Link href="/login" className={PRIMARY}>
        Log in
      </Link>
    );
  return (
    <>
      <Link href="/login" className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">
        Log in
      </Link>
      <Link href="/signup" className={PRIMARY}>
        Create account
      </Link>
    </>
  );
}
