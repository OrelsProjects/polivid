import "server-only";

/**
 * sync.so lip-sync, called directly: lipsync-2 and lipsync-2-pro re-time a filmed mouth to new audio.
 * Docs: https://sync.so/docs (POST /v2/generate, GET /v2/generate/{id}, x-api-key).
 * Inputs must be links sync.so can fetch without signing in, so the files go through S3 first.
 */

const API = "https://api.sync.so/v2";

export type SyncModel = "lipsync-2" | "lipsync-2-pro";

export const hasSyncKey = () => Boolean(process.env.SYNC_API_KEY?.trim());

const key = () => {
  const value = process.env.SYNC_API_KEY?.trim();
  if (!value) throw new Error("Twin Video isn't set up on this server: SYNC_API_KEY is missing.");
  return value;
};

export class SyncError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    /** sync.so said to wait and try again: it is busy or the account is at its limit of jobs at once. */
    readonly retryable = false,
  ) {
    super(message);
  }
}

const describe = async (response: Response) => {
  const body = (await response.json().catch(() => null)) as { message?: string; errorCode?: string; suggestion?: string } | null;
  const message = [body?.message, body?.suggestion].filter(Boolean).join(" ") || `sync.so answered ${response.status}.`;
  return new SyncError(message, response.status, body?.errorCode, response.status === 429 || response.status >= 500);
};

/**
 * Starts a lip-sync. `bounce` makes the output exactly as long as the audio: our base footage runs a
 * little longer than the speech, so sync.so trims it and never has to play it backward itself.
 */
export const startLipsync = async (input: { model: SyncModel; videoUrl: string; audioUrl: string; idempotencyKey: string }) => {
  const response = await fetch(`${API}/generate`, {
    method: "POST",
    headers: { "x-api-key": key(), "Content-Type": "application/json", "Idempotency-Key": input.idempotencyKey },
    body: JSON.stringify({
      model: input.model,
      input: [
        { type: "video", url: input.videoUrl },
        { type: "audio", url: input.audioUrl },
      ],
      options: { sync_mode: "bounce" },
    }),
  });
  if (!response.ok) throw await describe(response);
  const json = (await response.json()) as { id?: string };
  if (!json.id) throw new SyncError("sync.so did not return a job id.");
  return json.id;
};

export interface SyncGeneration {
  id: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "NO_OP" | "FAILED" | "REJECTED" | string;
  outputUrl: string | null;
  outputDuration: number | null;
  error: string | null;
  errorCode: string | null;
}

export const getLipsync = async (id: string): Promise<SyncGeneration> => {
  const response = await fetch(`${API}/generate/${encodeURIComponent(id)}`, { headers: { "x-api-key": key() } });
  if (!response.ok) throw await describe(response);
  const json = (await response.json()) as Partial<SyncGeneration> & { output_url?: string };
  return {
    id,
    status: json.status ?? "PENDING",
    outputUrl: json.outputUrl ?? json.output_url ?? null,
    outputDuration: typeof json.outputDuration === "number" ? json.outputDuration : null,
    error: json.error ?? null,
    errorCode: json.errorCode ?? null,
  };
};

export const isSyncFinished = (status: string) => ["COMPLETED", "NO_OP", "FAILED", "REJECTED"].includes(status);

/** The sentence a person sees when sync.so turns a job down. */
export const syncFailureMessage = (generation: SyncGeneration) => {
  if (generation.status === "NO_OP") return "The lip-sync found no speaking face to change in your clips. Use clips where you talk to the camera.";
  const detail = generation.error ? ` sync.so said: ${generation.error}` : "";
  if (generation.status === "REJECTED") return `The lip-sync was turned down.${detail}`;
  return `The lip-sync failed.${detail}`;
};
