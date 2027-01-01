import { basename } from 'node:path';
import { fail } from './http.mjs';

export function detectUpload(buffer) {
  if (buffer.length < 12) return null;
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ['png', 'image/png'];
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return ['jpg', 'image/jpeg'];
  if (['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))) return ['gif', 'image/gif'];
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return ['webp', 'image/webp'];
  if (buffer.toString('ascii', 4, 8) === 'ftyp') return ['mp4', 'video/mp4'];
  if (buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return ['webm', 'video/webm'];
  if (buffer.toString('ascii', 0, 5) === '%PDF-') return ['pdf', 'application/pdf'];
  return null;
}

export function parseMultipartForm(rawBuffer, contentType) {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  if (!boundaryMatch) fail(400, 'Missing multipart boundary.');
  const boundary = boundaryMatch[1] || boundaryMatch[2];
  const boundaryBuf = Buffer.from(`--${boundary}`);

  const fields = {};
  const files = [];

  let start = rawBuffer.indexOf(boundaryBuf);
  if (start === -1) fail(400, 'Malformed multipart body.');

  while (start !== -1) {
    start += boundaryBuf.length;
    if (rawBuffer.subarray(start, start + 2).equals(Buffer.from('--'))) break;
    if (rawBuffer.subarray(start, start + 2).equals(Buffer.from('\r\n'))) start += 2;

    const headerEnd = rawBuffer.indexOf(Buffer.from('\r\n\r\n'), start);
    if (headerEnd === -1) break;

    const headersText = rawBuffer.subarray(start, headerEnd).toString('utf8');
    const bodyStart = headerEnd + 4;
    const nextBoundary = rawBuffer.indexOf(boundaryBuf, bodyStart);
    if (nextBoundary === -1) break;

    let bodyEnd = nextBoundary;
    if (rawBuffer.subarray(bodyEnd - 2, bodyEnd).equals(Buffer.from('\r\n'))) {
      bodyEnd -= 2;
    }

    const nameMatch = /\bname="([^"]+)"/i.exec(headersText);
    const filenameMatch = /\bfilename="([^"]*)"/i.exec(headersText);
    const partBuf = rawBuffer.subarray(bodyStart, bodyEnd);

    if (filenameMatch) {
      if (filenameMatch[1]) {
        const mimeMatch = /Content-Type:\s*([^\r\n;]+)/i.exec(headersText);
        files.push({
          fieldName: nameMatch ? nameMatch[1] : 'file',
          filename: basename(filenameMatch[1]),
          declaredMime: mimeMatch ? mimeMatch[1].trim().toLowerCase() : '',
          buffer: partBuf
        });
      }
    } else if (nameMatch) {
      fields[nameMatch[1]] = partBuf.toString('utf8');
    }

    start = nextBoundary;
  }

  return { fields, files };
}

export function parseMultipartUpload(rawBuffer, contentType) {
  const { files } = parseMultipartForm(rawBuffer, contentType);
  if (!files.length) {
    fail(400, 'No file field found in multipart upload.');
  }
  return files[0];
}
