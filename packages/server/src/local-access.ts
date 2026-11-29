import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export function singleHeader(request: IncomingMessage, key: string): string | undefined {
  const values = request.headersDistinct[key];
  return values?.length === 1 ? values[0] : undefined;
}

export function createLocalAccess(developmentHost?: string) {
  const token = randomBytes(32).toString('hex');
  const tokenBytes = Buffer.from(token);
  // The proxy may forward only an explicit loopback development host.
  if (developmentHost && !/^127\.0\.0\.1:[1-9]\d{0,4}$/.test(developmentHost)) {
    throw new Error('Expected a loopback development host and port');
  }

  return {
    token,
    allows(request: IncomingMessage): boolean {
      if (request.socket.remoteAddress !== '127.0.0.1' || request.socket.localAddress !== '127.0.0.1') return false;
      const host = singleHeader(request, 'host');
      if (!host || (host !== `127.0.0.1:${request.socket.localPort}` && host !== developmentHost)) return false;
      const origins = request.headersDistinct.origin;
      if (origins && (origins.length !== 1 || origins[0] !== 'http://' + host)) return false;
      const sites = request.headersDistinct['sec-fetch-site'];
      return !sites || (sites.length === 1 && (sites[0] === 'same-origin' || sites[0] === 'none'));
    },
    authenticates(request: IncomingMessage): boolean {
      const presented = singleHeader(request, 'x-localpulse-token');
      return !!presented && /^[0-9a-f]{64}$/.test(presented) && timingSafeEqual(tokenBytes, Buffer.from(presented));
    },
  };
}
