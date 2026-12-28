import { normalizeUsername } from "./github";

export const MAX_TEAM_SIZE = 10;

function uniqueLogins(names: readonly string[]): string[] {
  const logins = new Map<string, string>();
  for (const name of names) {
    const login = normalizeUsername(name);
    if (login && !logins.has(login.toLowerCase())) logins.set(login.toLowerCase(), login);
  }
  return [...logins.values()];
}

export function teamMembers(names: readonly string[]): string[] {
  return uniqueLogins(names).slice(0, MAX_TEAM_SIZE);
}

export function addMembers(current: readonly string[], input: string): { members: string[] } | { error: string } {
  const names = input.split(/[\s,;]+/).filter(Boolean);
  if (names.length === 0) return { error: "Enter a GitHub username." };
  const invalid = names.find((n) => !normalizeUsername(n));
  if (invalid) return { error: `"${invalid}" doesn't look like a GitHub username.` };

  const members = uniqueLogins([...current, ...names]);
  if (members.length === current.length) {
    return { error: names.length > 1 ? "They're all on the team already." : "Already on the team." };
  }
  if (members.length > MAX_TEAM_SIZE) {
    const free = MAX_TEAM_SIZE - current.length;
    return {
      error: `A team can have up to ${MAX_TEAM_SIZE} people. ${free > 0 ? `You can add ${free} more.` : "Remove someone first."}`,
    };
  }
  return { members };
}
