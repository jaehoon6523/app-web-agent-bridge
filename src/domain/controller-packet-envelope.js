import { parseAgentPacket } from "./agent-packets.js";

export class ControllerPacketEnvelopeError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "ControllerPacketEnvelopeError";
    this.code = code;
  }
}

function lineStart(text, offset) {
  return offset === 0 || text[offset - 1] === "\n";
}

function outsideMarkdownFence(text, offset) {
  const prefix = text.slice(0, offset);
  let activeFence = null;
  for (const line of prefix.split(/\r?\n/u)) {
    if (activeFence === null) {
      const opening = line.match(/^ {0,3}(`{3,}|~{3,})/u);
      if (opening) activeFence = { marker: opening[1][0], length: opening[1].length };
      continue;
    }
    const closing = line.match(/^ {0,3}(`{3,}|~{3,})[\t ]*$/u);
    if (
      closing
      && closing[1][0] === activeFence.marker
      && closing[1].length >= activeFence.length
    ) {
      activeFence = null;
    }
  }
  return activeFence === null;
}

export function assertPacketJsonDepth(value, maxDepth) {
  if (!Number.isSafeInteger(maxDepth) || maxDepth < 1) {
    throw new ControllerPacketEnvelopeError(
      "maxJsonDepth must be a positive safe integer.",
      "INVALID_PACKET_LIMIT",
    );
  }
  const seen = new Set();
  function visit(current, depth) {
    if (depth > maxDepth) {
      throw new ControllerPacketEnvelopeError(
        `Controller packet exceeds the maximum JSON depth of ${maxDepth}.`,
        "CONTROLLER_PACKET_TOO_DEEP",
      );
    }
    if (current === null || typeof current !== "object") return;
    if (seen.has(current)) {
      throw new ControllerPacketEnvelopeError(
        "Controller packet JSON must not be cyclic.",
        "INVALID_PACKET_JSON",
      );
    }
    seen.add(current);
    try {
      for (const item of Array.isArray(current) ? current : Object.values(current)) {
        visit(item, depth + 1);
      }
    } finally {
      seen.delete(current);
    }
  }
  visit(value, 1);
}

const DOM_SAFE_PACKET_OPEN = "CONTROLLER_PACKET_BEGIN";
const DOM_SAFE_PACKET_CLOSE = "CONTROLLER_PACKET_END";
const LEGACY_PACKET_OPEN = "<controller_packet>";
const LEGACY_PACKET_CLOSE = "</controller_packet>";

export const PREPARATION_PACKET_MARKERS = Object.freeze({ opening: "답변시작", closing: "답변끝" });

function packetFraming(trimmedEnd) {
  if (trimmedEnd.endsWith(PREPARATION_PACKET_MARKERS.closing)) return PREPARATION_PACKET_MARKERS;
  if (trimmedEnd.endsWith(DOM_SAFE_PACKET_CLOSE)) {
    return { opening: DOM_SAFE_PACKET_OPEN, closing: DOM_SAFE_PACKET_CLOSE };
  }
  if (trimmedEnd.endsWith(LEGACY_PACKET_CLOSE)) {
    return { opening: LEGACY_PACKET_OPEN, closing: LEGACY_PACKET_CLOSE };
  }
  return null;
}

function parsePacketJson(packetText) {
  try { return JSON.parse(packetText); }
  catch (cause) {
    // Models sometimes emit Windows paths as C:\Users\... inside JSON.
    // Escape only backslashes that cannot begin a valid JSON escape.
    const repairedText = packetText.replace(/\\(?!["\\/bfnrtu])/gu, "\\\\");
    if (repairedText === packetText) throw cause;
    try { return JSON.parse(repairedText); } catch { throw cause; }
  }
}

export function parseFinalControllerPacketJsonEnvelope(rawText, { maxJsonDepth = 20 } = {}) {
  if (typeof rawText !== "string" || rawText.trim() === "") {
    throw new ControllerPacketEnvelopeError(
      "Agent response must be a non-empty string.",
      "EMPTY_AGENT_RESPONSE",
    );
  }

  // Plain-text extraction can preserve one leading space and a trailing
  // escape slash on the final DOM-safe sentinel. Accept that exact shape only.
  const trimmedEnd = rawText.trimEnd().replace(/(^|\n) {1,3}CONTROLLER_PACKET_END\\$/u,
    (_, prefix) => `${prefix}CONTROLLER_PACKET_END`);
  const framing = packetFraming(trimmedEnd);
  if (!framing) {
    throw new ControllerPacketEnvelopeError(
      "Agent response does not end with a controller packet.",
      "CONTROLLER_PACKET_MISSING",
    );
  }
  const { opening, closing } = framing;
  const closeOffset = trimmedEnd.length - closing.length;
  if (!lineStart(trimmedEnd, closeOffset) || !outsideMarkdownFence(trimmedEnd, closeOffset)) {
    throw new ControllerPacketEnvelopeError(
      "The final controller packet closing marker must be an unquoted standalone line.",
      "CONTROLLER_PACKET_AMBIGUOUS",
    );
  }

  let openOffset = trimmedEnd.lastIndexOf(opening, closeOffset - 1);
  while (
    openOffset >= 0
    && (!lineStart(trimmedEnd, openOffset) || !outsideMarkdownFence(trimmedEnd, openOffset))
  ) {
    openOffset = trimmedEnd.lastIndexOf(opening, openOffset - 1);
  }
  if (openOffset < 0) {
    throw new ControllerPacketEnvelopeError(
      "The final controller packet has no unquoted standalone opening marker.",
      "CONTROLLER_PACKET_AMBIGUOUS",
    );
  }
  const openingLineEnd = openOffset + opening.length;
  const afterOpening = trimmedEnd.slice(openingLineEnd, closeOffset);
  if (!/^\r?\n/u.test(afterOpening)) {
    throw new ControllerPacketEnvelopeError(
      "The controller packet JSON must start on the line after its opening marker.",
      "CONTROLLER_PACKET_AMBIGUOUS",
    );
  }

  const packetText = afterOpening.replace(/^\r?\n/u, "").replace(/\r?\n$/u, "");
  let parsed;
  try {
    parsed = parsePacketJson(packetText);
  } catch (cause) {
    throw new ControllerPacketEnvelopeError(
      `Controller packet JSON is invalid: ${cause.message}`,
      "INVALID_PACKET_JSON",
    );
  }
  assertPacketJsonDepth(parsed, maxJsonDepth);

  const body = trimmedEnd.slice(0, openOffset).trimEnd();
  return Object.freeze({ body, parsed, packetText });
}

export function parseFinalControllerPacketEnvelope(rawText, options = undefined) {
  const { body, parsed, packetText } = parseFinalControllerPacketJsonEnvelope(rawText, options);
  let packet;
  try {
    packet = parseAgentPacket(parsed);
  } catch (cause) {
    const error = new ControllerPacketEnvelopeError(
      cause.message,
      cause.code || "INVALID_CONTROLLER_PACKET",
    );
    error.cause = cause;
    throw error;
  }
  return Object.freeze({ body, packet, packetText });
}
