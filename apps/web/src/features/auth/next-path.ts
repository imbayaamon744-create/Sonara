/** Only same-app relative paths are valid post-login destinations (prevents open redirects). */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
  // Browsers strip tabs/newlines from URLs, so "/\t/evil.com" would become "//evil.com".
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(next)) return '/';
  if (next.startsWith('/login') || next.startsWith('/signup')) return '/';
  return next;
}
