import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { bootApp, fakeSupabase, orgRow, route, seedSession, USER } from "./harness";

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

test("a signed-in boot loads the account once", async () => {
	seedSession();
	const api = fakeSupabase(
		route("GET", "organizations", () => ({ status: 200, body: [orgRow("org-1", "Day Job")] })),
		route("GET", "attendance", () => ({ status: 200, body: [] })),
		route("GET", "user_settings", () => ({ status: 200, body: { theme: "dark" } })),
	);
	await bootApp();
	await screen.findByText(/Day Job/);
	await new Promise((resolve) => setTimeout(resolve, 300));
	expect(api.count("GET", "organizations")).toBe(1);
	expect(api.count("GET", "attendance")).toBe(1);
});

test("signing up when email confirmation is required says to check email", async () => {
	fakeSupabase(route("POST", "signup", () => ({ status: 200, body: { ...USER, identities: [] } })));
	await bootApp();
	fireEvent.click(await screen.findByText("Login"));
	fireEvent.click(screen.getByText("Don't have an account? Sign Up"));
	fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Test Worker" } });
	fireEvent.change(screen.getByLabelText("Email"), { target: { value: USER.email } });
	fireEvent.change(screen.getByLabelText("Password"), { target: { value: "pw-123456" } });
	fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: "pw-123456" } });
	fireEvent.submit(screen.getByLabelText("Email").closest("form") as HTMLFormElement);
	expect((await screen.findAllByText(/Check your email/)).length).toBeGreaterThan(0);
	expect(screen.queryByText("Initializing Workspace...")).toBeNull();
});
