"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useSession, signOut } from "next-auth/react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Clock, LogOut, ShieldAlert } from "lucide-react";

interface SessionGuardProps {
  idleTimeoutMinutes: number;
  warningMinutes: number;
}

const LAST_ACTIVITY_KEY = "assist_last_activity_ts";
const LOGOUT_EVENT_KEY = "assist_force_logout_ts";
const SERVER_SYNC_INTERVAL_MS = 2 * 60 * 1000; // Sync JWT activity at most every 2 minutes while active

export function SessionGuard({
  idleTimeoutMinutes,
  warningMinutes,
}: SessionGuardProps) {
  const { status, update } = useSession();
  const [showWarning, setShowWarning] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(warningMinutes * 60);
  const [extending, setExtending] = useState(false);

  const idleMs = Math.max(5, idleTimeoutMinutes) * 60 * 1000;
  const warningMs = Math.min(Math.max(1, warningMinutes) * 60 * 1000, idleMs - 30_000);

  const lastActivityRef = useRef<number>(Date.now());
  const lastServerSyncRef = useRef<number>(Date.now());
  const isLoggingOutRef = useRef<boolean>(false);

  const performLogout = useCallback(async (reason: "idle_timeout" | "session_expired") => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    try {
      localStorage.setItem(LOGOUT_EVENT_KEY, Date.now().toString());
    } catch {
      // Ignore storage failures
    }
    await signOut({ redirect: false });
    window.location.href = `/login?reason=${reason}`;
  }, []);

  const syncServerActivity = useCallback(async () => {
    try {
      await update();
      lastServerSyncRef.current = Date.now();
    } catch {
      // If update fails because session already expired, server check will redirect
    }
  }, [update]);

  const recordActivity = useCallback(() => {
    if (showWarning || isLoggingOutRef.current) return;
    const now = Date.now();
    lastActivityRef.current = now;
    try {
      localStorage.setItem(LAST_ACTIVITY_KEY, now.toString());
    } catch {
      // Ignore storage errors
    }

    if (now - lastServerSyncRef.current >= SERVER_SYNC_INTERVAL_MS) {
      lastServerSyncRef.current = now;
      void syncServerActivity();
    }
  }, [showWarning, syncServerActivity]);

  // Handle cross-tab activity & logout synchronization + DOM activity listeners
  useEffect(() => {
    if (status === "unauthenticated") {
      void performLogout("session_expired");
      return;
    }
    if (status !== "authenticated") return;

    const now = Date.now();
    lastActivityRef.current = now;
    try {
      localStorage.setItem(LAST_ACTIVITY_KEY, now.toString());
    } catch {
      // Ignore
    }

    let throttleTimer: number | null = null;
    const handleUserEvent = () => {
      if (throttleTimer !== null) return;
      throttleTimer = window.setTimeout(() => {
        throttleTimer = null;
      }, 1000);
      recordActivity();
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === LOGOUT_EVENT_KEY && e.newValue) {
        void performLogout("idle_timeout");
      } else if (e.key === LAST_ACTIVITY_KEY && e.newValue) {
        const ts = Number(e.newValue);
        if (Number.isFinite(ts) && ts > lastActivityRef.current) {
          lastActivityRef.current = ts;
          setShowWarning(false);
        }
      }
    };

    const events: (keyof WindowEventMap)[] = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
    ];
    events.forEach((evt) => window.addEventListener(evt, handleUserEvent, { passive: true }));
    window.addEventListener("storage", handleStorage);

    const interval = window.setInterval(() => {
      if (isLoggingOutRef.current) return;
      const elapsed = Date.now() - lastActivityRef.current;
      const msLeft = idleMs - elapsed;

      if (msLeft <= 0) {
        void performLogout("idle_timeout");
        return;
      }

      if (msLeft <= warningMs) {
        setShowWarning(true);
        setRemainingSeconds(Math.max(0, Math.ceil(msLeft / 1000)));
      } else {
        setShowWarning(false);
      }
    }, 1000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, handleUserEvent));
      window.removeEventListener("storage", handleStorage);
      window.clearInterval(interval);
      if (throttleTimer !== null) window.clearTimeout(throttleTimer);
    };
  }, [status, idleMs, warningMs, performLogout, recordActivity]);

  async function handleContinueSession() {
    setExtending(true);
    const now = Date.now();
    lastActivityRef.current = now;
    try {
      localStorage.setItem(LAST_ACTIVITY_KEY, now.toString());
    } catch {
      // Ignore
    }
    await syncServerActivity();
    setShowWarning(false);
    setExtending(false);
  }

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const formattedCountdown = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  return (
    <Dialog open={showWarning} onOpenChange={() => {}}>
      <DialogContent
        className="sm:max-w-md"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
            <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" />
            Sesi Akan Segera Berakhir
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-600 dark:text-slate-400 pt-1">
            Anda tidak melakukan aktivitas selama beberapa waktu. Demi keamanan akun, sesi akan otomatis ditutup dalam:
          </DialogDescription>
        </DialogHeader>

        <div className="my-2 flex flex-col items-center justify-center rounded-lg border border-amber-200 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20 py-5">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
            <Clock className="h-5 w-5" />
            <span className="font-mono text-3xl font-bold tracking-wider">
              {formattedCountdown}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1.5">
            Klik &ldquo;Lanjutkan Sesi&rdquo; untuk tetap masuk.
          </p>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void performLogout("idle_timeout")}
            disabled={extending}
            className="border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4 mr-1.5" />
            Keluar
          </Button>
          <Button
            type="button"
            onClick={handleContinueSession}
            disabled={extending}
            className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
          >
            {extending ? "Memperbarui..." : "Lanjutkan Sesi"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
