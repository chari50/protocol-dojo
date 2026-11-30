/**
 * Moving the learner log to another device without a server.
 *
 * A payload is `<version><method>.<base64url>`:
 *   "1z." + base64url(deflate-raw(JSON))   when CompressionStream is available
 *   "1j." + base64url(JSON)                fallback (no compression)
 * The JSON is the plain array of LearnerEvent. Decoding validates every event with
 * isLearnerEvent and throws ImportError (with a Japanese message) on anything else.
 * Nothing here talks to the network: the payload travels inside a #import= link or a file.
 */
import { isLearnerEvent } from "./store";
import type { LearnerEvent } from "./types";

export const PAYLOAD_VERSION = "1";
const DEFLATE = `${PAYLOAD_VERSION}z.`;
const PLAIN = `${PAYLOAD_VERSION}j.`;
/** Refuse to inflate anything bigger than this (a log of tens of thousands of events still fits). */
const MAX_JSON_BYTES = 20 * 1024 * 1024;

/** File format for the download fallback (links longer than ~2,000 characters). */
export const FILE_APP = "protocol-dojo";
export const FILE_FORMAT = 1;

export type ImportErrorCode =
  | "empty"
  | "version"
  | "encoding"
  | "json"
  | "events"
  | "unsupported"
  | "too_large";

const MESSAGES: Record<ImportErrorCode, string> = {
  empty: "リンクに学習記録が入っていません。リンクを最後までコピーできているか確かめてください。",
  version:
    "このリンクは、いまのプロトコル道場では読めない形式です。送る側の端末でリンクを作り直してください。",
  encoding:
    "リンクが途中で切れているか、文字が変わっているため読み込めませんでした。リンクをもう一度コピーして開いてください。",
  json: "学習記録の中身が読み取れませんでした。リンクやファイルを作り直してください。",
  events:
    "学習記録の形が正しくない部分があったため、取り込みをやめました。リンクやファイルを作り直してください。",
  unsupported: "このブラウザでは圧縮されたリンクを読み込めません。ファイルで取り込んでください。",
  too_large: "学習記録が大きすぎるため読み込めませんでした。",
};

export class ImportError extends Error {
  readonly code: ImportErrorCode;
  constructor(code: ImportErrorCode, options?: { cause?: unknown }) {
    super(MESSAGES[code], options);
    this.name = "ImportError";
    this.code = code;
  }
}

export interface CodecOptions {
  /** Set false to force the uncompressed form (tests, very old browsers). */
  compress?: boolean;
}

const hasStreams = () =>
  typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new ImportError("encoding");
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  try {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch (cause) {
    throw new ImportError("encoding", { cause });
  }
}

async function pipe(bytes: Uint8Array, stream: GenericTransformStream, limit = Number.POSITIVE_INFINITY) {
  const writer = stream.writable.getWriter();
  void writer.write(bytes as Uint8Array<ArrayBuffer>).catch(() => {});
  void writer.close().catch(() => {});
  const reader = (stream.readable as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      void reader.cancel().catch(() => {});
      throw new ImportError("too_large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Events → payload for a #import= link. */
export async function encodeEvents(
  events: readonly LearnerEvent[],
  opts: CodecOptions = {},
): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(events));
  if (opts.compress !== false && hasStreams()) {
    return DEFLATE + toBase64Url(await pipe(json, new CompressionStream("deflate-raw")));
  }
  return PLAIN + toBase64Url(json);
}

function parseEvents(json: string): LearnerEvent[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (cause) {
    throw new ImportError("json", { cause });
  }
  return validate(parsed);
}

function validate(parsed: unknown): LearnerEvent[] {
  if (!Array.isArray(parsed)) throw new ImportError("json");
  if (!parsed.every(isLearnerEvent)) throw new ImportError("events");
  return parsed;
}

/** Payload (or a whole link containing #import=) → validated events. Throws ImportError. */
export async function decodeEvents(input: string): Promise<LearnerEvent[]> {
  let s = input.trim();
  const at = s.indexOf("#import=");
  if (at >= 0) s = s.slice(at + "#import=".length);
  s = s.replace(/^import=/, "");
  if (s === "") throw new ImportError("empty");
  const m = /^(\d+)([a-z])\.(.*)$/s.exec(s);
  if (!m) throw new ImportError("encoding");
  const [, version, method, body = ""] = m;
  if (version !== PAYLOAD_VERSION || (method !== "z" && method !== "j")) throw new ImportError("version");
  const bytes = fromBase64Url(body);
  if (bytes.length === 0) throw new ImportError("empty");
  let raw: Uint8Array = bytes;
  if (method === "z") {
    if (!hasStreams()) throw new ImportError("unsupported");
    try {
      raw = await pipe(bytes, new DecompressionStream("deflate-raw"), MAX_JSON_BYTES);
    } catch (cause) {
      if (cause instanceof ImportError) throw cause;
      throw new ImportError("encoding", { cause });
    }
  }
  let json: string;
  try {
    json = new TextDecoder("utf-8", { fatal: true }).decode(raw);
  } catch (cause) {
    throw new ImportError("encoding", { cause });
  }
  return parseEvents(json);
}

/** Events → text of the .json file offered when the link would be too long. */
export function encodeFile(events: readonly LearnerEvent[]): string {
  return JSON.stringify({ app: FILE_APP, format: FILE_FORMAT, events });
}

/** Text of a chosen file → events. Also accepts a file that holds a link or payload. Throws ImportError. */
export async function decodeFile(text: string): Promise<LearnerEvent[]> {
  const t = text.trim();
  if (t === "") throw new ImportError("empty");
  if (!t.startsWith("{") && !t.startsWith("[")) return decodeEvents(t);
  let parsed: unknown;
  try {
    parsed = JSON.parse(t);
  } catch (cause) {
    throw new ImportError("json", { cause });
  }
  if (Array.isArray(parsed)) return validate(parsed);
  const f = parsed as { app?: unknown; format?: unknown; events?: unknown } | null;
  if (!f || typeof f !== "object" || f.app !== FILE_APP) throw new ImportError("json");
  if (f.format !== FILE_FORMAT) throw new ImportError("version");
  return validate(f.events);
}
