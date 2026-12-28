import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fetchProfile, GitHubApiError, MAX_REPOS } from "../lib/github";
import type { GitHubProfile } from "../lib/types";
import { repo, user } from "../test/fixtures";
import Team from "./Team";

vi.mock("../lib/github", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/github")>()),
  fetchProfile: vi.fn(),
}));

type Reply = Partial<GitHubProfile> | GitHubApiError;

function show(replies: Record<string, Reply>) {
  vi.mocked(fetchProfile).mockImplementation(async (login) => {
    const reply = replies[login];
    if (reply instanceof Error) throw reply;
    return { user: user({ login }), repos: [], reposTruncated: false, ...reply };
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Team members={Object.keys(replies)} />
    </QueryClientProvider>,
  );
}

const row = (login: string) => screen.getByRole("row", { name: new RegExp(login) });

describe("Team", () => {
  it("shows the pooled health next to each member's own, and marks capped members", async () => {
    show({
      alice: { user: user({ login: "alice", public_repos: 755 }), repos: [repo(), repo(), repo()], reposTruncated: true },
      bob: { repos: [repo({ description: "Docs", homepage: "https://x.dev", license: { key: "mit", name: "MIT", spdx_id: "MIT" } })] },
      newbie: {},
    });
    expect(await screen.findByText("Health 44%")).toBeInTheDocument();
    expect(screen.getByText("3 members")).toBeInTheDocument();
    expect(screen.getByText(/Across all 4 repositories/)).toBeInTheDocument();
    expect(within(row("alice")).getByText("25%")).toBeInTheDocument();
    expect(within(row("alice")).getByText("3 of 755")).toBeInTheDocument();
    expect(within(row("bob")).getByText("100%")).toBeInTheDocument();
    expect(within(row("newbie")).queryByText("0%")).not.toBeInTheDocument();
    expect(screen.getByText(new RegExp(`Only the ${MAX_REPOS} most recently updated .* for alice, so`))).toBeInTheDocument();
  });

  it("reports a rate limit once and retries only the members that failed", async () => {
    const limited = new GitHubApiError("rate_limited", "GitHub's API rate limit was reached.", 403);
    show({ alice: {}, bob: limited, carol: limited });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getAllByText("Rate limit reached")).toHaveLength(1);
    expect(screen.getByText("1 of 3 counted")).toBeInTheDocument();

    vi.mocked(fetchProfile).mockClear();
    await userEvent.click(retry);
    expect(vi.mocked(fetchProfile).mock.calls.map(([login]) => login)).toEqual(["bob", "carol"]);
  });
});
