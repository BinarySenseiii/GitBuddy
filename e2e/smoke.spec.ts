import { expect, test } from "@playwright/test";
import { mockAuth, mockGitHubApi } from "./mocks";

test("landing page renders", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /continue with github/i }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("sign-in gate shows for signed-out visitors", async ({ page }) => {
  await mockAuth(page, "signed-out");
  await page.goto("/app");

  await expect(page.getByRole("button", { name: /continue with github/i })).toBeVisible();
  await expect(page.getByRole("navigation", { name: /primary/i })).toHaveCount(0);
});

test("analyze a profile", async ({ page }) => {
  await mockAuth(page, "signed-in");
  await mockGitHubApi(page);

  await page.goto("/analyze/octocat");
  await expect(page.getByRole("heading", { name: "The Octocat" })).toBeVisible();
  await expect(page.getByText("@octocat")).toBeVisible();
  await expect(page.getByText("Developer score", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "hello-world" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Issues & pull requests" })).toBeVisible();
  await expect(page.getByText("Merge rate")).toBeVisible();
});

test("build a team when one member can't be loaded", async ({ page }) => {
  await mockAuth(page, "signed-in");
  await mockGitHubApi(page);

  await page.goto("/team");
  await page.getByLabel("GitHub usernames to add").fill("octocat, newdev ghost-user");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page).toHaveURL(/\/team\/octocat\/newdev\/ghost-user$/);
  await expect(page.getByRole("row", { name: /ghost-user/ })).toContainText("That GitHub user doesn't exist.");
  await expect(page.getByText("Based on 2 of 3 members")).toBeVisible();
  await expect(page.getByText(/Across all 2 repositories/)).toBeVisible();

  await page.getByRole("button", { name: "Remove ghost-user" }).click();
  await expect(page).toHaveURL(/\/team\/octocat\/newdev$/);
  await expect(page.getByText(/Based on/)).toHaveCount(0);
});

test("open Repo Buddy report", async ({ page }) => {
  await mockAuth(page, "signed-in");
  await mockGitHubApi(page);

  await page.goto("/repo/acme/proj");
  await expect(page.getByRole("heading", { name: /acme\s*\/\s*proj/ })).toBeVisible();
  await expect(page.getByText("Beginner friendliness")).toBeVisible();
  await expect(page.getByText("Improve button focus ring")).toBeVisible();
});

test("open a program", async ({ page }) => {
  await mockAuth(page, "signed-in");
  await mockGitHubApi(page);

  await page.goto("/programs/gssoc");
  await expect(page.getByRole("heading", { name: "GirlScript Summer of Code" })).toBeVisible();
  await expect(page.getByText("Add dark mode toggle to docs")).toBeVisible();
  await expect(page.getByRole("link", { name: "acme/starter-kit" })).toBeVisible();
});
