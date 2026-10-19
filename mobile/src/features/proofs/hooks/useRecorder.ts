import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { fileMime, toApiError, toUploadSource } from "@/lib/api";

import { openRecording, sendRecording, type CaptureSession, type RecordingDone } from "../api";
import { askCamera, recordVideo } from "../camera";
import { recordingMime } from "../logic";
import { RECORDER_START, busyRecording, recorderStep, type RecorderPhase } from "../web/rules";

export interface RecorderTarget {
  purpose: string;
  orderId?: string | null;
  purchaseId?: string | null;
}

export function useRecorder(target: RecorderTarget, onDone?: (done: RecordingDone) => void) {
  const [state, dispatch] = useReducer(recorderStep, RECORDER_START);
  const [session, setSession] = useState<CaptureSession | null>(null);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState<RecordingDone | null>(null);
  const alive = useRef(true);
  const running = useRef(false);
  const done$ = useRef(onDone);

  useEffect(() => {
    done$.current = onDone;
  }, [onDone]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const fail = useCallback((reason: string) => {
    if (alive.current) dispatch({ type: "fail", reason });
  }, []);

  const film = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      dispatch({ type: "ask" });
      dispatch({ type: "again" });
      setDone(null);
      setProgress(0);
      const access = await askCamera();
      if (!alive.current) return;
      if (access !== "granted") return fail(access === "denied" ? "camera_denied" : "no_recorder");
      dispatch({ type: "camera_ok" });
      dispatch({ type: "start" });
      let opened: CaptureSession;
      try {
        opened = await openRecording({
          purpose: target.purpose,
          order_id: target.orderId ?? null,
          purchase_id: target.purchaseId ?? null,
        });
      } catch (error) {
        return fail(toApiError(error).code);
      }
      if (!alive.current) return;
      setSession(opened);
      dispatch({ type: "opened" });
      const shot = await recordVideo(opened.max_seconds);
      if (!alive.current) return;
      if (shot.status === "cancelled") return fail("cancelled");
      if (shot.status === "denied") return fail("camera_denied");
      if (shot.status === "unavailable") return fail("no_recorder");
      dispatch({ type: "stop" });
      let video;
      try {
        video = await toUploadSource(shot.asset);
      } catch {
        return fail("empty_recording");
      }
      if (!video.size) return fail("empty_recording");
      const mime = recordingMime(fileMime(video), opened.mimes);
      if (!mime) return fail("invalid_file_type");
      try {
        const out = await sendRecording(opened, video, mime, (r) => {
          if (alive.current) setProgress(r);
        });
        if (!alive.current) return;
        setDone(out);
        dispatch({ type: "sent" });
        done$.current?.(out);
      } catch (error) {
        fail(toApiError(error).code);
      }
    } finally {
      running.current = false;
    }
  }, [fail, target.orderId, target.purchaseId, target.purpose]);

  return {
    phase: state.phase as RecorderPhase,
    reason: state.reason,
    busy: busyRecording(state.phase),
    session,
    progress,
    done,
    film,
  };
}

export type Recorder = ReturnType<typeof useRecorder>;
