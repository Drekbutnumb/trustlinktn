"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { toApiError } from "@/lib/api";

import { openRecording, sendRecording, type CaptureSession, type RecordingDone } from "../api";
import {
  RECORDER_START,
  baseMime,
  pickRecorderMime,
  recorderStep,
  secondsLeft,
  type RecorderPhase,
} from "../rules";

/** The camera the recorder asks for: the back camera, a phone-friendly size, the sound. */
const RECORDER_CONSTRAINTS: MediaStreamConstraints = {
  video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
  audio: true,
};

export interface RecorderTarget {
  /** A key of `recording_kinds` (unboxing, packing). */
  purpose: string;
  orderId?: string | null;
  purchaseId?: string | null;
}

/** Can this browser film at all (a camera API and MediaRecorder)? */
export function canFilm(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

/**
 * The recorder: the camera, then a session the server opens (its time, a one-time nonce), the
 * MediaRecorder until "Arrêter" or the longest recording, then the upload and the server's
 * completion (its sha256 and times). Steps follow `recorderStep` (rules.ts).
 */
export function useRecorder(target: RecorderTarget, onDone?: (done: RecordingDone) => void) {
  const [state, dispatch] = useReducer(recorderStep, RECORDER_START);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [session, setSession] = useState<CaptureSession | null>(null);
  const [startedMs, setStartedMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState<RecordingDone | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const alive = useRef(true);
  const done$ = useRef(onDone);

  useEffect(() => {
    done$.current = onDone;
  }, [onDone]);

  const release = useCallback(() => {
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    setStream(null);
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (recorder.current && recorder.current.state !== "inactive") {
        recorder.current.ondataavailable = null;
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    };
  }, []);

  const fail = useCallback(
    (reason: string) => {
      if (!alive.current) return;
      dispatch({ type: "fail", reason });
      release();
    },
    [release],
  );

  /** Asks for the camera (and the microphone). */
  const ask = useCallback(async () => {
    if (!canFilm()) {
      dispatch({ type: "ask" });
      fail("no_recorder");
      return;
    }
    dispatch({ type: state.phase === "idle" ? "ask" : "again" });
    setDone(null);
    setProgress(0);
    try {
      const media = await navigator.mediaDevices.getUserMedia(RECORDER_CONSTRAINTS);
      if (!alive.current) {
        for (const track of media.getTracks()) track.stop();
        return;
      }
      streamRef.current = media;
      setStream(media);
      dispatch({ type: "camera_ok" });
    } catch {
      fail("camera_denied");
    }
  }, [fail, state.phase]);

  const finish = useCallback(
    async (opened: CaptureSession, mime: string) => {
      const type = baseMime(mime);
      const video = new Blob(chunks.current, { type });
      chunks.current = [];
      release();
      if (!video.size) {
        fail("empty_recording");
        return;
      }
      try {
        const out = await sendRecording(
          opened,
          video,
          type,
          (r) => alive.current && setProgress(r),
        );
        if (!alive.current) return;
        setDone(out);
        dispatch({ type: "sent" });
        done$.current?.(out);
      } catch (error) {
        fail(toApiError(error).code);
      }
    },
    [fail, release],
  );

  /** "Commencer": the server opens the session, the camera records at once. */
  const start = useCallback(async () => {
    const media = streamRef.current;
    if (!media || state.phase !== "ready") return;
    dispatch({ type: "start" });
    let opened: CaptureSession;
    try {
      opened = await openRecording({
        purpose: target.purpose,
        order_id: target.orderId ?? null,
        purchase_id: target.purchaseId ?? null,
      });
    } catch (error) {
      fail(toApiError(error).code);
      return;
    }
    if (!alive.current) return;
    const mime = pickRecorderMime(opened.mimes, (m) => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      fail("no_recorder");
      return;
    }
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(media, { mimeType: mime });
    } catch {
      fail("no_recorder");
      return;
    }
    chunks.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.current.push(e.data);
    };
    rec.onstop = () => void finish(opened, rec.mimeType || mime);
    recorder.current = rec;
    setSession(opened);
    rec.start(1000);
    const now = Date.now();
    setStartedMs(now);
    setNowMs(now);
    dispatch({ type: "opened" });
  }, [fail, finish, state.phase, target.orderId, target.purchaseId, target.purpose]);

  /** "Arrêter et envoyer". */
  const stop = useCallback(() => {
    const rec = recorder.current;
    if (!rec || rec.state === "inactive" || state.phase !== "recording") return;
    dispatch({ type: "stop" });
    rec.stop();
  }, [state.phase]);

  // The clock while filming; at the longest recording it stops by itself.
  const max = session?.max_seconds ?? 0;
  useEffect(() => {
    if (state.phase !== "recording" || startedMs === null) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [state.phase, startedMs]);
  const left = startedMs === null ? max : secondsLeft(startedMs, nowMs, max);
  useEffect(() => {
    if (state.phase === "recording" && startedMs !== null && left <= 0) stop();
  }, [left, startedMs, state.phase, stop]);

  return {
    phase: state.phase as RecorderPhase,
    reason: state.reason,
    stream,
    session,
    left,
    elapsed: startedMs === null ? 0 : Math.max(0, Math.floor((nowMs - startedMs) / 1000)),
    progress,
    done,
    ask,
    start,
    stop,
  };
}

export type Recorder = ReturnType<typeof useRecorder>;
