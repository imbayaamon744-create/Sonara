import { describe, expect, it } from 'vitest';
import { presignS3Url } from './s3-presign.js';

describe('presignS3Url', () => {
  it('matches the AWS SigV4 presigned-URL reference example', () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
    const url = presignS3Url({
      endpoint: 'https://s3.amazonaws.com',
      virtualHosted: true,
      region: 'us-east-1',
      bucket: 'examplebucket',
      key: 'test.txt',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      expiresInSeconds: 86_400,
      now: new Date('2013-05-24T00:00:00Z'),
    });
    expect(url).toContain('https://examplebucket.s3.amazonaws.com/test.txt?');
    expect(url).toContain(
      'X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });

  it('uses path-style URLs by default (R2/MinIO) and encodes keys safely', () => {
    const url = new URL(
      presignS3Url({
        endpoint: 'https://acct.r2.cloudflarestorage.com',
        region: 'auto',
        bucket: 'sonara-media',
        key: 'audio/My Song (1).mp3',
        accessKeyId: 'k',
        secretAccessKey: 's',
        expiresInSeconds: 600,
      }),
    );
    expect(url.host).toBe('acct.r2.cloudflarestorage.com');
    expect(url.pathname).toBe('/sonara-media/audio/My%20Song%20%281%29.mp3');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
  });
});
