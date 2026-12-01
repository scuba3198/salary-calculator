import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getCurrentDate, getNepaliMonthName } from "../utils/nepali-calendar";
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

const today = getCurrentDate();
const thisMonth = `${today.year}-${today.month + 1}-1`;
const otherMonth = today.month === 0 ? `${today.year - 1}-12-1` : `${today.year}-${today.month}-1`;
const hours = () =>
	screen.getByText("Total Hours").parentElement?.querySelector(".value")?.textContent;

const resetRoutes = (deleteStatus: number) => [
	route("GET", "organizations", () => ({ status: 200, body: [orgRow("org-1", "Day Job")] })),
	route("GET", "attendance", () => ({
		status: 200,
		body: [
			{ date_str: thisMonth, daily_hours: 8 },
			{ date_str: otherMonth, daily_hours: 8 },
		],
	})),
	route("GET", "user_settings", () => ({ status: 200, body: { theme: "dark" } })),
	route("DELETE", "attendance", () =>
		deleteStatus === 204 ? { status: 204 } : { status: deleteStatus, body: { message: "offline" } },
	),
];

const resetMonth = async () => {
	await screen.findByText(/Day Job/);
	await waitFor(() => expect(hours()).toBe("8"));
	fireEvent.click(screen.getByText("Reset Month"));
	fireEvent.click(await screen.findByText("Confirm"));
};

test("Reset Month clears only the month on screen", async () => {
	seedSession();
	const api = fakeSupabase(...resetRoutes(204));
	await bootApp();
	await resetMonth();
	await waitFor(() => expect(api.count("DELETE", "attendance")).toBe(1));
	const del = api.calls.find((c) => c.method === "DELETE");
	expect(del?.search.get("date_str")).toBe(`in.(${thisMonth})`);
	expect(hours()).toBe("0");
	fireEvent.click(screen.getByTitle("Previous Month"));
	await waitFor(() => expect(hours()).toBe("8"));
});

test("Reset Month puts the days back and says so when the server delete fails", async () => {
	seedSession();
	fakeSupabase(...resetRoutes(503));
	await bootApp();
	await resetMonth();
	expect(await screen.findByText(/Couldn't sync with the server/)).toBeTruthy();
	await waitFor(() => expect(hours()).toBe("8"));
});

test("going back from Baisakh never shows Chaitra of the same year", async () => {
	fakeSupabase();
	await bootApp();
	await screen.findByText(/Guest Mode/);
	for (let month = today.month - 1; month >= 0; month--) {
		fireEvent.click(screen.getByTitle("Previous Month"));
		await screen.findByRole("heading", { level: 2, name: getNepaliMonthName(month) });
	}
	const title = document.querySelector(".calendar-title") as HTMLElement;
	const seen: string[] = [];
	const observer = new MutationObserver(() => seen.push(title.textContent ?? ""));
	observer.observe(title, { subtree: true, childList: true, characterData: true });
	fireEvent.click(screen.getByTitle("Previous Month"));
	await screen.findByText(`${today.year - 1} BS`);
	observer.disconnect();
	expect(seen).not.toContain(`Chaitra${today.year} BS`);
});

test("a login error is shown once", async () => {
	fakeSupabase(
		route("POST", "token", () => ({
			status: 400,
			body: { error: "invalid_grant", error_description: "Invalid login credentials" },
		})),
	);
	await bootApp();
	fireEvent.click(await screen.findByText("Login"));
	fireEvent.change(screen.getByLabelText("Email"), { target: { value: USER.email } });
	fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-pw" } });
	fireEvent.submit(screen.getByLabelText("Email").closest("form") as HTMLFormElement);
	await screen.findAllByText("Invalid login credentials");
	await new Promise((resolve) => setTimeout(resolve, 100));
	expect(screen.getAllByText("Invalid login credentials")).toHaveLength(1);
});

test("the 'today' highlight moves when the day changes while the app is open", async () => {
	vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["setTimeout", "setInterval", "Date"] });
	try {
		vi.setSystemTime(new Date("2026-06-10T12:00:00"));
		fakeSupabase();
		const view = await bootApp();
		await act(async () => {
			await vi.advanceTimersByTimeAsync(500);
		});
		const before = view.container.querySelector(".calendar-day.today")?.textContent;
		expect(before).toBeTruthy();
		vi.setSystemTime(new Date("2026-06-11T12:00:00"));
		await act(async () => {
			await vi.advanceTimersByTimeAsync(61_000);
		});
		expect(view.container.querySelector(".calendar-day.today")?.textContent).not.toBe(before);
	} finally {
		vi.useRealTimers();
	}
});

const refocusTab = async () => {
	for (const state of ["hidden", "visible"] as const) {
		Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
		await act(async () => {
			// supabase-js listens on window and re-reports the session when the tab is visible again.
			window.dispatchEvent(new Event("visibilitychange"));
			await new Promise((r) => setTimeout(r, 50));
		});
	}
};

test("a failed account load is retried when the tab regains focus", async () => {
	seedSession();
	let offline = true;
	fakeSupabase(
		route("GET", "organizations", () =>
			offline
				? { status: 503, body: { message: "offline" } }
				: { status: 200, body: [orgRow("org-1", "Day Job")] },
		),
		route("GET", "attendance", () => ({ status: 200, body: [] })),
		route("GET", "user_settings", () => ({ status: 200, body: { theme: "dark" } })),
	);
	await bootApp();
	fireEvent.click(await screen.findByText("Got It"));
	offline = false;
	await refocusTab();
	expect(await screen.findByText(/Day Job/)).toBeTruthy();
});

test("a loaded account is not reloaded when the tab regains focus", async () => {
	seedSession();
	const api = fakeSupabase(
		route("GET", "organizations", () => ({ status: 200, body: [orgRow("org-1", "Day Job")] })),
		route("GET", "attendance", () => ({ status: 200, body: [] })),
		route("GET", "user_settings", () => ({ status: 200, body: { theme: "dark" } })),
	);
	await bootApp();
	await screen.findByText(/Day Job/);
	await refocusTab();
	await new Promise((r) => setTimeout(r, 200));
	expect(api.count("GET", "organizations")).toBe(1);
});

const dayJobMarked = (failing: string) => [
	route("GET", "organizations", () => ({
		status: 200,
		body: [orgRow("org-1", "Day Job"), orgRow("org-2", "Night Job")],
	})),
	route("GET", "attendance", (req) =>
		req.search.get("organization_id") === `eq.${failing}`
			? { status: 503, body: { message: "offline" } }
			: { status: 200, body: [{ date_str: thisMonth, daily_hours: 8 }] },
	),
	route("GET", "user_settings", () => ({ status: 200, body: { theme: "dark" } })),
	route("DELETE", "organizations", () => ({ status: 204 })),
];

test("a failed switch stays on the current workspace with its days", async () => {
	seedSession();
	fakeSupabase(...dayJobMarked("org-2"));
	await bootApp();
	await waitFor(() => expect(hours()).toBe("8"));
	fireEvent.click(screen.getByText(/Day Job/));
	fireEvent.click(screen.getByText("Night Job"));
	fireEvent.click(await screen.findByText("Got It"));
	expect(document.querySelector(".app-header")?.textContent).toContain("Day Job");
	expect(hours()).toBe("8");
	expect(window.localStorage.getItem("last_org_id")).not.toBe("org-2");
});

test("deleting the current workspace keeps it when the next one's days fail to load", async () => {
	seedSession();
	const api = fakeSupabase(...dayJobMarked("org-2"));
	await bootApp();
	await waitFor(() => expect(hours()).toBe("8"));
	fireEvent.click(screen.getByText(/Day Job/));
	const dayJob = screen.getAllByText("Day Job").at(-1)?.closest("div")
		?.parentElement as HTMLElement;
	fireEvent.click(within(dayJob).getByTitle("Delete Workspace"));
	fireEvent.click(await screen.findByText("Confirm"));
	fireEvent.click(await screen.findByText("Got It"));
	expect(api.count("DELETE", "organizations")).toBe(0);
	expect(document.querySelector(".app-header")?.textContent).toContain("Day Job");
	expect(hours()).toBe("8");
});

test("an account whose days fail to load shows no workspace, then loads on refocus", async () => {
	seedSession();
	let offline = true;
	fakeSupabase(
		route("GET", "organizations", () => ({ status: 200, body: [orgRow("org-1", "Day Job")] })),
		route("GET", "attendance", () =>
			offline
				? { status: 503, body: { message: "offline" } }
				: { status: 200, body: [{ date_str: thisMonth, daily_hours: 8 }] },
		),
		route("GET", "user_settings", () => ({ status: 200, body: { theme: "dark" } })),
	);
	await bootApp();
	fireEvent.click(await screen.findByText("Got It"));
	expect(document.querySelector(".app-header")?.textContent).not.toContain("Day Job");
	offline = false;
	await refocusTab();
	await waitFor(() => expect(hours()).toBe("8"));
	expect(document.querySelector(".app-header")?.textContent).toContain("Day Job");
});
