export function relativeExportPath(
  path: string,
  exportRoot: string,
): string | null {
  if (!exportRoot) return path;
  const prefix = `${exportRoot}/`;
  return path.startsWith(prefix) ? path.slice(prefix.length) : null;
}

export function normalizePath(path: string | undefined): string {
  if (!path) return "";
  let cleanedPath = path;

  if (cleanedPath.startsWith("/")) {
    cleanedPath = cleanedPath.substring(1);
  }

  const pathSegments = cleanedPath.split("/");
  if (pathSegments.length > 2 && /^[a-zA-Z0-9_-]{20,}/.test(pathSegments[1])) {
    cleanedPath = [pathSegments[0], ...pathSegments.slice(2)].join("/");
  }

  return cleanedPath;
}
