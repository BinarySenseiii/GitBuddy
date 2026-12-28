import { addMembers, MAX_TEAM_SIZE, teamMembers } from "./roster";

const names = (n: number) => Array.from({ length: n }, (_, i) => `dev${i}`);

describe("teamMembers", () => {
  it("keeps valid names in order, once each, up to the limit", () => {
    expect(teamMembers(["b", "@a", "B", "bad name", "https://github.com/c"])).toEqual(["b", "a", "c"]);
    expect(teamMembers(names(12))).toHaveLength(MAX_TEAM_SIZE);
  });
});

describe("addMembers", () => {
  it("adds one name or a pasted list", () => {
    expect(addMembers([], "octocat")).toEqual({ members: ["octocat"] });
    expect(addMembers(["a"], " @b, https://github.com/c\nd  B ")).toEqual({ members: ["a", "b", "c", "d"] });
  });

  it("explains what went wrong and changes nothing", () => {
    expect(addMembers(["a"], "b not_valid")).toEqual({ error: `"not_valid" doesn't look like a GitHub username.` });
    expect(addMembers(["a"], " , ")).toEqual({ error: "Enter a GitHub username." });
    expect(addMembers(["a"], "A")).toEqual({ error: "Already on the team." });
    expect(addMembers(["a", "b"], "a b")).toEqual({ error: "They're all on the team already." });
    expect(addMembers(names(9), "x y")).toEqual({ error: "A team can have up to 10 people. You can add 1 more." });
    expect(addMembers(names(10), "x")).toEqual({ error: "A team can have up to 10 people. Remove someone first." });
  });
});
