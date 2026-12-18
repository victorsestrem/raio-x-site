/**
 * The only web-platform API the core relies on: WHATWG `URL`, available on Cloudflare Workers,
 * Node.js and browsers alike. Declared here on purpose instead of loading `lib.dom` or
 * `@types/node`, so that nothing else from a specific runtime leaks into the domain.
 */
declare class URL {
  constructor(input: string, base?: string);
  hash: string;
  readonly host: string;
  readonly hostname: string;
  href: string;
  readonly origin: string;
  password: string;
  pathname: string;
  port: string;
  protocol: string;
  search: string;
  username: string;
  toString(): string;
}
