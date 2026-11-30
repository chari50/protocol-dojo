/**
 * Unit 5-5 「値が来ないときの切り分け」: which of four checks a Modbus-TCP read stops at,
 * decided from what was observed (a scenario), never written by hand.
 *
 * The four stages, checked in this order:
 *   1. reach — IP traffic goes both ways (ping answers, or a TCP connection is made).
 *   2. port  — TCP port 502 accepts the connection (Modbus TCP Implementation Guide V1.0b
 *              §3.1.3: "All MODBUS/TCP ADU are sent via TCP to registered port 502").
 *   3. unit  — the device behind the connection (addressed by the unit identifier, at the
 *              end of the serial line of a Modbus-TCP to serial converter) answers. A
 *              converter may answer exception 0B when "no response was obtained from the
 *              target device", or 0A when it has no path to it (V1.1b3 §7); some converters
 *              send nothing back instead, so a connection with no reply at all also stops
 *              here (`silent`).
 *   4. reply — the device answered, but with an exception (01 ILLEGAL FUNCTION, 02 ILLEGAL
 *              DATA ADDRESS, 04 SERVER DEVICE FAILURE ... V1.1b3 §7).
 *
 * A device that ignores ping (ICMP blocked) passes stage 1 when the TCP connection is
 * accepted or refused: either answer (SYN-ACK or RST) came back over IP, so the traffic
 * goes both ways. Only a connection that times out leaves stage 1 to ping.
 *
 * The device states mirror facility-point-gateway's devicehealth.device_state: DOWN when
 * every enabled point failed on its latest read, FAILING when some did.
 */
export const DIAG_STAGES = ["reach", "port", "unit", "reply"] as const;
export type DiagStage = (typeof DIAG_STAGES)[number];

/** The stages as the learner reads them (buttons, 予想 options, sheet). */
export const DIAG_STAGE_LABELS: Readonly<Record<DiagStage, string>> = {
  reach: "IP で行き来できるか",
  port: "ポート（Modbus の受け口が開いているか）",
  unit: "変換器の先の機器（ユニットID・線）",
  reply: "返事の中身（例外）",
};

export type ConnectResult = "ok" | "refused" | "timeout";

export interface DiagScenario {
  /** ping from the gateway got an answer. */
  ping: boolean;
  /** Opening TCP to the device's Modbus port. */
  connect: ConnectResult;
  /** The Modbus exception code in the reply to the failing point; null when values came back. */
  exception: number | null;
  /** Connected and sent the request, but no reply came back before the time limit. */
  silent?: boolean;
  /** Enabled points of the device, and how many failed on their latest read. */
  points: number;
  failing: number;
}

/** Exception codes a Modbus-TCP to serial converter uses for its target (V1.1b3 §7). */
export const GATEWAY_EXCEPTIONS: readonly number[] = [0x0a, 0x0b];

/** V1.1b3 §7 names of the exception codes used here. */
export const EXCEPTION_NAMES: Readonly<Record<number, string>> = {
  1: "ILLEGAL FUNCTION",
  2: "ILLEGAL DATA ADDRESS",
  3: "ILLEGAL DATA VALUE",
  4: "SERVER DEVICE FAILURE",
  10: "GATEWAY PATH UNAVAILABLE",
  11: "GATEWAY TARGET DEVICE FAILED TO RESPOND",
};

function checkScenario(s: DiagScenario): void {
  if (!Number.isInteger(s.points) || s.points < 1) throw new RangeError(`points: ${s.points}`);
  if (!Number.isInteger(s.failing) || s.failing < 0 || s.failing > s.points)
    throw new RangeError(`failing: ${s.failing}`);
  if (s.exception !== null && !Object.hasOwn(EXCEPTION_NAMES, s.exception))
    throw new RangeError(`exception: ${s.exception}`);
  if (s.connect !== "ok" && s.exception !== null)
    throw new RangeError("no reply can come back without a connection");
  if (s.silent && (s.connect !== "ok" || s.exception !== null))
    throw new RangeError("silent means connected and no reply");
}

/** The first stage that fails, or null when the values come back. */
export function failingStage(s: DiagScenario): DiagStage | null {
  checkScenario(s);
  // A refusal is an answer from the far end, so IP works whatever ping says.
  if (s.connect === "refused") return "port";
  if (s.connect === "timeout") return s.ping ? "port" : "reach";
  if (s.silent) return "unit";
  if (s.exception === null) return null;
  return GATEWAY_EXCEPTIONS.includes(s.exception) ? "unit" : "reply";
}

/** 1-based place of a stage in the order of checks. */
export const stageNumber = (stage: DiagStage): number => DIAG_STAGES.indexOf(stage) + 1;

export type DeviceState = "down" | "failing" | "ok";

/** As facility-point-gateway shows a device: every point failing is DOWN, some is FAILING. */
export function deviceState(points: number, failing: number): DeviceState {
  if (
    !Number.isInteger(points) ||
    points < 1 ||
    !Number.isInteger(failing) ||
    failing < 0 ||
    failing > points
  )
    throw new RangeError(`points ${points}, failing ${failing}`);
  if (failing === 0) return "ok";
  return failing >= points ? "down" : "failing";
}

/** "3/3 points failing — DOWN", the words of `gateway status` (devicehealth.status_rows). */
export function deviceRow(points: number, failing: number): string {
  const word = { down: "DOWN", failing: "FAILING", ok: "OK" }[deviceState(points, failing)];
  return `${failing}/${points} point${points === 1 ? "" : "s"} failing — ${word}`;
}

/** "0B" — an exception code as two hex digits. */
export const exceptionHex = (code: number): string => code.toString(16).toUpperCase().padStart(2, "0");
