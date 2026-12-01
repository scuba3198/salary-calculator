import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { bootApp, fakeSupabase, orgRow, route, seedSession } from "./harness";

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

test("a guest sees the guest workspace", async () => {
	fakeSupabase();
	await bootApp();
	expect(await screen.findByText(/Guest Mode/)).toBeTruthy();
	expect(screen.getByText(/Guest Workspace/)).toBeTruthy();
});

test("a signed-in user sees their own workspace and marked days", async () => {
	seedSession();
	fakeSupabase(
		route("GET", "organizations", () => ({ status: 200, body: [orgRow("org-1", "Day Job")] })),
		route("GET", "attendance", () => ({ status: 200, body: [] })),
		route("GET", "user_settings", () => ({ status: 200, body: { theme: "dark" } })),
	);
	await bootApp();
	expect(await screen.findByText(/Day Job/)).toBeTruthy();
	expect(screen.getByText("Test Worker")).toBeTruthy();
});
