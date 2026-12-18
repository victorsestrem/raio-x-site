import { describe, expect, it } from "vitest";

import { forbiddenPathReason } from "./forbidden-paths.js";

/** The ethics list (ESCOPO, section 2): paths the engine must never request. */
const FORBIDDEN_PATHS = [
  "/.env",
  "/.env.production",
  "/.git",
  "/.git/config",
  "/.svn/entries",
  "/.htaccess",
  "/.DS_Store",
  "/app/.env",
  "/%2Eenv",
  "/wp-admin",
  "/wp-admin/admin-ajax.php",
  "/WP-ADMIN/",
  "/wp-login.php",
  "/xmlrpc.php",
  "/phpmyadmin/",
  "/server-status",
  "/cgi-bin/test",
  "/backup.zip",
  "/site.tar.gz",
  "/db.sql",
  "/dump.sql",
  "/index.php.bak",
  "/config.php.old",
  "/index.html~",
  "/database.sqlite",
  "/error.log",
];

describe("forbiddenPathReason", () => {
  it.each(FORBIDDEN_PATHS)("forbids %s", (path) => {
    expect(forbiddenPathReason(path)).not.toBeNull();
  });

  it.each([
    "/",
    "/contato",
    "/blog/post-1",
    "/robots.txt",
    "/sitemap.xml",
    "/.well-known/security.txt",
    "/admin-tips-for-owners",
    "/produtos/env-friendly",
    "/%E0%A4%A", // malformed escape: still checked, not crashing
  ])("allows %s", (path) => {
    expect(forbiddenPathReason(path)).toBeNull();
  });
});
