import { computeTotals, languageStats, recentlyActiveRepos } from "./analytics";
import { compareValues } from "./compare";
import { describeError, GitHubApiError } from "./github";
import type { GitHubProfile, GitHubRepo } from "./types";

export interface MemberLoad {
  login: string;
  profile?: GitHubProfile;
  error?: unknown;
}

export interface MemberStats {
  score: number;
  followers: number;
  stars: number;
  active: number;
  health: number | null;
  topLanguage: string | null;
}

export type TeamRow = { login: string } & (
  | { status: "loading" }
  | { status: "uncounted"; kind: "organization" | "missing" | "failed"; reason: string }
  | { status: "counted"; profile: GitHubProfile; stats: MemberStats }
);

export interface TeamLanguage {
  name: string;
  members: string[];
}

export interface TeamTotals {
  counted: number;
  repos: GitHubRepo[];
  active: number;
  stars: number;
  forks: number;
  capped: string[];
  sharedLanguages: TeamLanguage[];
  soloLanguages: TeamLanguage[];
}

export interface TeamSummary {
  rows: TeamRow[];
  loaded: number;
  failure: { error: unknown; logins: string[] } | null;
  totals: TeamTotals | null;
}

const isMemberProblem = (error: unknown) =>
  error instanceof GitHubApiError && (error.kind === "not_found" || error.kind === "invalid");

function memberStats(profile: GitHubProfile): MemberStats {
  const values = compareValues(profile);
  return {
    score: values.score,
    followers: values.followers,
    stars: values.stars,
    active: values.active_90d,
    health: profile.repos.length > 0 ? values.health : null,
    topLanguage: languageStats(profile.repos)[0]?.name ?? null,
  };
}

function teamRow({ login, profile, error }: MemberLoad): TeamRow {
  if (profile?.user.type === "Organization") {
    return { login, status: "uncounted", kind: "organization", reason: "This is an organization, so it isn't counted." };
  }
  if (profile) return { login, status: "counted", profile, stats: memberStats(profile) };
  if (!error) return { login, status: "loading" };
  if (isMemberProblem(error)) return { login, status: "uncounted", kind: "missing", reason: describeError(error) };
  return { login, status: "uncounted", kind: "failed", reason: "Couldn't load this profile." };
}

function teamLanguages(profiles: readonly GitHubProfile[]): TeamLanguage[] {
  const members = new Map<string, string[]>();
  for (const { user, repos } of profiles) {
    // Forks are other people's code, so they don't show what a member knows.
    for (const { name } of languageStats(repos.filter((r) => !r.fork))) {
      members.set(name, [...(members.get(name) ?? []), user.login]);
    }
  }
  return [...members]
    .map(([name, logins]) => ({ name, members: logins }))
    .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name));
}

function teamTotals(profiles: readonly GitHubProfile[]): TeamTotals {
  const repos = [...new Map(profiles.flatMap((p) => p.repos).map((r) => [r.id, r])).values()];
  const { stars, forks } = computeTotals(repos);
  const languages = teamLanguages(profiles);
  return {
    counted: profiles.length,
    repos,
    active: recentlyActiveRepos(repos, 90),
    stars,
    forks,
    capped: profiles.filter((p) => p.reposTruncated).map((p) => p.user.login),
    sharedLanguages: languages.filter((l) => l.members.length > 1),
    soloLanguages: languages.filter((l) => l.members.length === 1),
  };
}

export function summarizeTeam(members: readonly MemberLoad[]): TeamSummary {
  const rows = members.map(teamRow);
  const loaded = rows.filter((r) => r.status !== "loading").length;
  const profiles = rows.flatMap((r) => (r.status === "counted" ? [r.profile] : []));
  const failed = members.filter((m) => !m.profile && m.error && !isMemberProblem(m.error));
  return {
    rows,
    loaded,
    failure: failed.length > 0 ? { error: failed[0].error, logins: failed.map((m) => m.login) } : null,
    totals: loaded === rows.length && profiles.length > 0 ? teamTotals(profiles) : null,
  };
}
