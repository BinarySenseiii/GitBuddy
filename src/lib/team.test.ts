import { auditRepos } from "./analytics";
import { GitHubApiError } from "./github";
import { summarizeTeam, type MemberLoad } from "./team";
import type { GitHubProfile, GitHubRepo } from "./types";
import { repo, user } from "../test/fixtures";

const member = (login: string, repos: GitHubRepo[] = [], overrides: Partial<GitHubProfile> = {}): MemberLoad => ({
  login,
  profile: { user: user({ login }), repos, reposTruncated: false, ...overrides },
});
const documented = () =>
  repo({ description: "Docs", license: { key: "mit", name: "MIT", spdx_id: "MIT" }, homepage: "https://x.dev" });
const notFound = new GitHubApiError("not_found", "That GitHub user doesn't exist.", 404);
const rateLimited = new GitHubApiError("rate_limited", "GitHub's API rate limit was reached.", 403);

describe("summarizeTeam totals", () => {
  it("grades the team across all repositories, so bigger members count for more", () => {
    const { rows, totals } = summarizeTeam([
      member("alice", [repo(), repo(), repo()]),
      member("bob", [documented()]),
    ]);
    expect(rows.map((r) => r.status === "counted" && r.stats.health)).toEqual([25, 100]);
    // (3 × 25 + 1 × 100) / 4, not the 62.5 average of the two members
    expect(auditRepos(totals!.repos).healthScore).toBe(43.75);
  });

  it("counts a repository once when two members list it", () => {
    const shared = repo({ stargazers_count: 7, forks_count: 2 });
    const { totals } = summarizeTeam([
      member("a", [shared, repo({ stargazers_count: 1 })]),
      member("b", [{ ...shared }]),
    ]);
    expect(totals).toMatchObject({ stars: 8, forks: 2 });
    expect(totals!.repos).toHaveLength(2);
  });

  it("isn't affected by a member without repositories, who gets no grade", () => {
    const bob = [documented()];
    const { rows, totals } = summarizeTeam([member("new"), member("bob", bob)]);
    expect(rows[0]).toMatchObject({ status: "counted", stats: { stars: 0, health: null, topLanguage: null } });
    expect(totals).toMatchObject({ counted: 2, repos: bob });
  });

  it("names the members whose repositories were capped", () => {
    expect(summarizeTeam([member("a", [], { reposTruncated: true }), member("b")]).totals!.capped).toEqual(["a"]);
  });

  it("splits languages into shared and solo, ignoring forks", () => {
    const { totals } = summarizeTeam([
      member("a", [repo({ language: "Go" }), repo({ language: "Go" }), repo({ language: "CSS" })]),
      member("b", [repo({ language: "Go" }), repo({ language: "Rust", fork: true })]),
    ]);
    expect(totals!.sharedLanguages).toEqual([{ name: "Go", members: ["a", "b"] }]);
    expect(totals!.soloLanguages).toEqual([{ name: "CSS", members: ["a"] }]);
  });
});

describe("summarizeTeam members", () => {
  it("leaves out organizations and unknown users, and says why", () => {
    const { rows, totals, failure } = summarizeTeam([
      member("alice", [repo({ stargazers_count: 5 })]),
      member("vercel", [repo({ stargazers_count: 900 })], { user: user({ login: "vercel", type: "Organization" }) }),
      { login: "nobody", error: notFound },
    ]);
    expect(rows.slice(1)).toEqual([
      { login: "vercel", status: "uncounted", kind: "organization", reason: "This is an organization, so it isn't counted." },
      { login: "nobody", status: "uncounted", kind: "missing", reason: "That GitHub user doesn't exist." },
    ]);
    expect(totals).toMatchObject({ counted: 1, stars: 5 });
    expect(failure).toBeNull();
  });

  it("reports a shared problem once, with everyone to retry", () => {
    const { rows, failure, totals } = summarizeTeam([
      member("alice"),
      { login: "bob", error: rateLimited },
      { login: "nobody", error: notFound },
      { login: "carol", error: rateLimited },
    ]);
    expect(failure).toEqual({ error: rateLimited, logins: ["bob", "carol"] });
    expect(rows[1]).toMatchObject({ status: "uncounted", kind: "failed" });
    expect(totals!.counted).toBe(1);
  });

  it("keeps a loaded profile when a later refresh fails", () => {
    expect(summarizeTeam([{ ...member("alice"), error: rateLimited }])).toMatchObject({ failure: null, totals: { counted: 1 } });
  });

  it("waits for every member before adding anything up", () => {
    expect(summarizeTeam([member("alice"), { login: "bob" }])).toMatchObject({ loaded: 1, totals: null });
    expect(summarizeTeam([{ login: "nobody", error: notFound }])).toMatchObject({ loaded: 1, totals: null });
  });
});
