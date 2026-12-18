/**
 * Paths the engine never requests, even when a page links to them: hidden files, admin and login
 * endpoints, and backups. Requesting them would be probing, not browsing (ESCOPO, section 2). The
 * check is on the path only and case-insensitive. `/.well-known/` is public by definition and allowed.
 */

/** Any path segment that starts with a dot (`/.env`, `/.git/config`, `/.DS_Store`). */
const HIDDEN_SEGMENT = /(^|\/)\.(?!well-known(\/|$))[^/]*/;

/** Admin, login and server-internals endpoints. */
const SENSITIVE_SEGMENTS = new Set([
  "wp-admin",
  "wp-login.php",
  "xmlrpc.php",
  "phpmyadmin",
  "server-status",
  "server-info",
  "cgi-bin",
]);

/** Backup, dump and archive files. */
const BACKUP_EXTENSION =
  /\.(bak|backup|old|orig|save|swp|sql|dump|db|sqlite|zip|tar|gz|tgz|rar|7z|env|ini|log)$|~$/;

export const forbiddenPathReason = (pathname: string): string | null => {
  let path: string;
  try {
    path = decodeURIComponent(pathname).toLowerCase();
  } catch {
    path = pathname.toLowerCase();
  }
  if (HIDDEN_SEGMENT.test(path)) {
    return `${pathname} is a hidden file or folder`;
  }
  if (path.split("/").some((segment) => SENSITIVE_SEGMENTS.has(segment))) {
    return `${pathname} is an admin or login endpoint`;
  }
  if (BACKUP_EXTENSION.test(path)) {
    return `${pathname} looks like a backup or internal file`;
  }
  return null;
};
