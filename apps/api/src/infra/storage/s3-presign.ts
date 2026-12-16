import { createHash, createHmac } from 'node:crypto';

export interface PresignOptions {
  endpoint: string; // e.g. https://<account>.r2.cloudflarestorage.com or https://s3.amazonaws.com
  region: string; // R2: "auto"
  bucket: string;
  key: string;
  accessKeyId: string;
  secretAccessKey: string;
  expiresInSeconds: number;
  now?: Date;
  method?: 'GET' | 'PUT';
  /** Path-style (default, required by R2/MinIO) or virtual-hosted style. */
  virtualHosted?: boolean;
}

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const hmac = (key: Buffer | string, s: string) =>
  createHmac('sha256', key).update(s, 'utf8').digest();

/** RFC 3986 encoding as required by SigV4 (keeps unreserved chars; '/' optional). */
function uriEncode(s: string, encodeSlash = true): string {
  return [...Buffer.from(s, 'utf8')]
    .map((b) => {
      const c = String.fromCharCode(b);
      if (/[A-Za-z0-9\-._~]/.test(c) || (c === '/' && !encodeSlash)) return c;
      return `%${b.toString(16).toUpperCase().padStart(2, '0')}`;
    })
    .join('');
}

/**
 * AWS Signature V4 query-string presigning (S3, Cloudflare R2, MinIO…). Lets the API hand
 * out short-lived URLs to private audio without shipping the AWS SDK.
 */
export function presignS3Url(o: PresignOptions): string {
  const now = o.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // YYYYMMDDTHHMMSSZ
  const date = amzDate.slice(0, 8);
  const base = new URL(o.endpoint);
  const host = o.virtualHosted ? `${o.bucket}.${base.host}` : base.host;
  const path = o.virtualHosted
    ? `/${uriEncode(o.key, false)}`
    : `/${uriEncode(o.bucket)}/${uriEncode(o.key, false)}`;
  const scope = `${date}/${o.region}/s3/aws4_request`;

  const params: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${o.accessKeyId}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(Math.min(Math.max(1, Math.floor(o.expiresInSeconds)), 604_800))],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  const query = params
    .map(([k, v]) => [uriEncode(k), uriEncode(v)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');

  const canonical = [
    o.method ?? 'GET',
    path,
    query,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const kDate = hmac(`AWS4${o.secretAccessKey}`, date);
  const kSigning = hmac(hmac(hmac(kDate, o.region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(toSign, 'utf8').digest('hex');
  return `${base.protocol}//${host}${path}?${query}&X-Amz-Signature=${signature}`;
}
