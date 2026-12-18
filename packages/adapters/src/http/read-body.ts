export interface LimitedBody {
  readonly text: string;
  readonly truncated: boolean;
}

const charsetOf = (contentType: string | null): string => {
  const match = /charset\s*=\s*"?([\w-]+)"?/i.exec(contentType ?? "");
  return match?.[1]?.toLowerCase() ?? "utf-8";
};

const decoderFor = (contentType: string | null): TextDecoder => {
  try {
    return new TextDecoder(charsetOf(contentType));
  } catch {
    return new TextDecoder("utf-8");
  }
};

/**
 * Reads at most `maxBytes` of a response body and stops downloading after that: a huge or endless
 * page cannot exhaust memory. The text is decoded with the charset of the Content-Type header.
 */
export const readLimitedBody = async (
  response: Response,
  maxBytes: number,
): Promise<LimitedBody> => {
  const decoder = decoderFor(response.headers.get("content-type"));
  if (!response.body) return { text: "", truncated: false };

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = maxBytes - size;
    if (value.byteLength > room) {
      chunks.push(value.subarray(0, room));
      size += room;
      truncated = true;
      await reader.cancel();
      break;
    }
    chunks.push(value);
    size += value.byteLength;
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: decoder.decode(bytes), truncated };
};
