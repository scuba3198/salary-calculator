import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { bootApp, fakeSupabase, route, seedSession } from "./harness";

beforeEach(() => {
	window.localStorage.clear();
	vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

test("a guest's renamed workspace survives a reload", async () => {
	fakeSupabase();
	const first = await bootApp();
	fireEvent.click(await screen.findByText(/Guest Workspace/));
	fireEvent.click(screen.getByTitle("Edit Workspace Name"));
	fireEvent.change(screen.getByDisplayValue("Guest Workspace"), { target: { value: "Side Gig" } });
	fireEvent.click(screen.getByText("Save"));
	await waitFor(() => expect(window.localStorage.getItem("organizations")).toContain("Side Gig"));
	act(() => first.unmount());
	await bootApp();
	expect(await screen.findByText(/Side Gig/)).toBeTruthy();
});

test("when the account fails to load, the user is told and not shown the guest workspace", async () => {
	seedSession();
	fakeSupabase(
		route("GET", "organizations", () => ({ status: 503, body: { message: "offline" } })),
	);
	await bootApp();
	expect(await screen.findByText(/Couldn't load your workspaces/)).toBeTruthy();
	expect(screen.queryByText(/Guest Workspace/)).toBeNull();
});
