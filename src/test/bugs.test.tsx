import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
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

const day = (n: number) =>
	screen
		.getAllByRole("button")
		.find(
			(b) => b.classList.contains("calendar-day") && b.textContent === String(n),
		) as HTMLElement;

const twoOrgs = [
	route("GET", "organizations", () => ({
		status: 200,
		body: [orgRow("org-1", "Day Job"), orgRow("org-2", "Night Job")],
	})),
	route("GET", "attendance", (req) =>
		req.search.get("organization_id") === "eq.org-2"
			? { status: 503, body: { message: "offline" } }
			: { status: 200, body: [] },
	),
	route("GET", "user_settings", () => ({ status: 200, body: { theme: "dark" } })),
];

test("a failed workspace switch leaves the calendar usable", async () => {
	seedSession();
	fakeSupabase(...twoOrgs);
	await bootApp();
	fireEvent.click(await screen.findByText(/Day Job/));
	fireEvent.click(screen.getByText("Night Job"));
	expect(await screen.findByText(/Couldn't sync with the server/)).toBeTruthy();
	await waitFor(() => expect(day(1).hasAttribute("disabled")).toBe(false));
});

test("deleting a workspace asks first and only deletes on confirm", async () => {
	seedSession();
	const api = fakeSupabase(
		route("DELETE", "organizations", () => ({ status: 204 })),
		...twoOrgs,
	);
	await bootApp();
	fireEvent.click(await screen.findByText(/Day Job/));
	const nightJob = screen.getByText("Night Job").closest("div")?.parentElement as HTMLElement;
	fireEvent.click(within(nightJob).getByTitle("Delete Workspace"));
	expect(await screen.findByText(/Delete "Night Job"/)).toBeTruthy();
	expect(api.count("DELETE", "organizations")).toBe(0);
	fireEvent.click(screen.getByText("Cancel"));
	await waitFor(() => expect(screen.queryByText("Are you sure?")).toBeNull());
	expect(screen.getByText("Night Job")).toBeTruthy();
	fireEvent.click(within(nightJob).getByTitle("Delete Workspace"));
	fireEvent.click(await screen.findByText("Confirm"));
	await waitFor(() => expect(api.count("DELETE", "organizations")).toBe(1));
	await waitFor(() => expect(screen.queryByText("Night Job")).toBeNull());
	expect(screen.queryByText("Are you sure?")).toBeNull();
});
