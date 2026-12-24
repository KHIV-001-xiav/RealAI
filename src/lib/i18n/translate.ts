export type MessageTree = { [key: string]: string | MessageTree };

export function lookupMessage(tree: MessageTree, path: string): string {
  const parts = path.split(".");
  let current: string | MessageTree = tree;
  for (const part of parts) {
    if (!current || typeof current === "string") return path;
    current = current[part];
  }
  return typeof current === "string" ? current : path;
}

export function fillMessage(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = vars[key];
    return value === undefined || value === null ? "" : String(value);
  });
}

export function translate(
  tree: MessageTree,
  path: string,
  vars?: Record<string, string | number>,
): string {
  return fillMessage(lookupMessage(tree, path), vars);
}

export function collectMessageKeys(tree: MessageTree, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? prefix + "." + key : key;
    if (typeof value === "string") keys.push(path);
    else keys.push(...collectMessageKeys(value, path));
  }
  return keys.sort();
}
