// Apply the same range limits for local buffers and private R2 object reads.
export function byteRange(length: number, headers: Headers, range: string | null) {
  headers.set("Accept-Ranges", "bytes");
  if (range === null) {
    headers.set("Content-Length", String(length));
    return { status: 200, start: 0, end: length - 1 };
  }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if (match && (match[1] || match[2])) {
    const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]));
    const end = match[1] && match[2] ? Math.min(Number(match[2]), length - 1) : length - 1;
    if (start <= end) {
      headers.set("Content-Range", `bytes ${start}-${end}/${length}`);
      headers.set("Content-Length", String(end - start + 1));
      return { status: 206, start, end };
    }
  }
  headers.set("Content-Range", `bytes */${length}`);
  headers.set("Content-Length", "0");
  return { status: 416, start: 0, end: -1 };
}

export function byteRangeResponse(bytes: Uint8Array, headers: Headers, range: string | null) {
  const { status, start, end } = byteRange(bytes.length, headers, range);
  return new Response(status === 416 ? null : new Uint8Array(bytes.subarray(start, end + 1)), { status, headers });
}
