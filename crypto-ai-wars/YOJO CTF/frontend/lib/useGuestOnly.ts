"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

/** Login and register are for signed-out visitors: a signed-in player goes straight to the dashboard.
 *  Returns true once we know the visitor is signed out, so the form never flashes for a signed-in player. */
export function useGuestOnly(): boolean {
  const router = useRouter();
  const [guest, setGuest] = useState(false);
  useEffect(() => {
    let live = true;
    const check = () => api.get("/auth/me").then(() => { if (live) { setGuest(false); router.replace("/dashboard"); } }, () => { if (live) setGuest(true); });
    check();
    // Coming back with the browser's Back button can restore an old copy of the page.
    const restored = (e: PageTransitionEvent) => { if (e.persisted) check(); };
    window.addEventListener("pageshow", restored);
    return () => { live = false; window.removeEventListener("pageshow", restored); };
  }, [router]);
  return guest;
}
