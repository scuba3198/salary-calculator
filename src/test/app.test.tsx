import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getCurrentDate, getNepaliMonthName } from "../utils/nepali-calendar";
import {
	bootApp,
	fakeSupabase,
	orgRow,
	route,
	seedSession,
	sessionResponse,
	USER,
} from "./harness";

const money = (label: string) =>
	screen.getByText(label).parentElement?.querySelector(".value")?.textContent;

const day = (n: number) =>
	screen
		.getAllByRole("button")
		.find(
			(b) => b.classList.contains("calendar-day") && b.textContent === String(n),
		) as HTMLElement;

const signedInRoutes = (orgs = [orgRow("org-1", "Day Job")], attendance: unknown[] = []) => [
	route("GET", "organizations", () => ({ status: 200, body: orgs })),
	route("GET", "attendance", () => ({ status: 200, body: attendance })),
	route("GET", "user_settings", () => ({ status: 200, body: { theme: "dark" } })),
	route("PATCH", "organizations", () => ({ status: 204 })),
	route("POST", "attendance", () => ({ status: 201 })),
	route("DELETE", "attendance", () => ({ status: 204 })),
];

const today = getCurrentDate();

beforeEach(() => {
	window.localStorage.clear();
	vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

test("toggling the theme switches the page theme and remembers it", async () => {
	fakeSupabase();
	await bootApp();
	await screen.findByText(/Guest Mode/);
	fireEvent.click(screen.getByTitle("Switch to Light Mode"));
	await waitFor(() => expect(document.documentElement.getAttribute("data-theme")).toBe("light"));
	expect(window.localStorage.getItem("theme")).toBe(JSON.stringify("light"));
});

test("a guest marks days and sees the salary for the month", async () => {
	fakeSupabase();
	await bootApp();
	await screen.findByText(/Guest Mode/);
	fireEvent.click(day(1));
	fireEvent.click(day(2));
	await waitFor(() => expect(money("Monthly Net Salary")).toBe("Rs. 7,200"));
	expect(money("Days Worked")).toBe("2");
	fireEvent.click(day(2));
	await waitFor(() => expect(money("Days Worked")).toBe("1"));
});

test("changing the hourly rate recalculates the salary", async () => {
	fakeSupabase();
	await bootApp();
	await screen.findByText(/Guest Mode/);
	fireEvent.click(day(1));
	fireEvent.change(screen.getByLabelText("Hourly Rate (Rs)"), { target: { value: "1000" } });
	fireEvent.change(screen.getByLabelText("TDS (%)"), { target: { value: "" } });
	await waitFor(() => expect(money("Monthly Net Salary")).toBe("Rs. 8,000"));
});

test("a signed-in user's rate, hours and TDS are saved to their workspace", async () => {
	seedSession();
	const api = fakeSupabase(...signedInRoutes());
	await bootApp();
	await screen.findByText(/Day Job/);
	fireEvent.change(screen.getByLabelText("Hourly Rate (Rs)"), { target: { value: "750" } });
	fireEvent.change(screen.getByLabelText("Daily Hours"), { target: { value: "6" } });
	fireEvent.change(screen.getByLabelText("TDS (%)"), { target: { value: "" } });
	await waitFor(() => expect(api.count("PATCH", "organizations")).toBe(3));
	const patches = api.calls.filter((c) => c.method === "PATCH").map((c) => c.body);
	expect(patches).toEqual([{ hourly_rate: 750 }, { daily_hours: 6 }, { tds_percentage: null }]);
	expect(api.calls.find((c) => c.method === "PATCH")?.search.get("id")).toBe("eq.org-1");
});

test("a signed-in user's marked day is saved", async () => {
	seedSession();
	const api = fakeSupabase(...signedInRoutes());
	await bootApp();
	await screen.findByText(/Day Job/);
	await waitFor(() => expect(day(3).hasAttribute("disabled")).toBe(false));
	fireEvent.click(day(3));
	await waitFor(() => expect(api.count("POST", "attendance")).toBe(1));
	expect(api.calls.find((c) => c.method === "POST")?.body).toMatchObject({
		organization_id: "org-1",
		daily_hours: 8,
		user_id: USER.id,
	});
});

test("today is highlighted on the calendar", async () => {
	fakeSupabase();
	await bootApp();
	await screen.findByText(/Guest Mode/);
	expect(day(today.day).classList.contains("today")).toBe(true);
});

test("next and previous move the calendar by one month across years", async () => {
	fakeSupabase();
	await bootApp();
	await screen.findByText(/Guest Mode/);
	for (let month = today.month + 1; month <= 12; month++) {
		fireEvent.click(screen.getByTitle("Next Month"));
		await screen.findByRole("heading", { level: 2, name: getNepaliMonthName(month) });
	}
	await waitFor(() => expect(screen.getByText(`${today.year + 1} BS`)).toBeTruthy());
	expect(screen.getByRole("heading", { level: 2, name: getNepaliMonthName(0) })).toBeTruthy();
	fireEvent.click(screen.getByTitle("Previous Month"));
	await waitFor(() => expect(screen.getByText(`${today.year} BS`)).toBeTruthy());
	expect(screen.getByRole("heading", { level: 2, name: getNepaliMonthName(11) })).toBeTruthy();
});

test("Reset Month asks first, then clears the marked days", async () => {
	fakeSupabase();
	await bootApp();
	await screen.findByText(/Guest Mode/);
	fireEvent.click(day(1));
	await waitFor(() => expect(money("Days Worked")).toBe("1"));
	fireEvent.click(screen.getByText("Reset Month"));
	fireEvent.click(await screen.findByText("Confirm"));
	await waitFor(() => expect(money("Days Worked")).toBe("0"));
});

test("a signed-in user returns to the workspace they used last", async () => {
	seedSession();
	window.localStorage.setItem("last_org_id", "org-2");
	const api = fakeSupabase(
		...signedInRoutes([orgRow("org-1", "Day Job"), orgRow("org-2", "Night Job")]),
	);
	await bootApp();
	expect(await screen.findByText(/Night Job/)).toBeTruthy();
	await waitFor(() =>
		expect(api.calls.find((c) => c.table === "attendance")?.search.get("organization_id")).toBe(
			"eq.org-2",
		),
	);
});

test("switching workspace loads that workspace's days", async () => {
	seedSession();
	const api = fakeSupabase(
		route("GET", "attendance", (req) => ({
			status: 200,
			body:
				req.search.get("organization_id") === "eq.org-2"
					? [{ date_str: `${today.year}-${today.month + 1}-5`, daily_hours: 4 }]
					: [],
		})),
		...signedInRoutes([orgRow("org-1", "Day Job"), orgRow("org-2", "Night Job")]),
	);
	await bootApp();
	fireEvent.click(await screen.findByText(/Day Job/));
	fireEvent.click(screen.getByText("Night Job"));
	await waitFor(() => expect(money("Total Hours")).toBe("4"));
	expect(window.localStorage.getItem("last_org_id")).toBe("org-2");
	expect(api.calls.filter((c) => c.search.get("organization_id") === "eq.org-2").length).toBe(1);
});

test("logging in loads the account, logging out returns to guest mode", async () => {
	fakeSupabase(
		route("POST", "token", () => sessionResponse()),
		route("POST", "logout", () => ({ status: 204 })),
		...signedInRoutes(),
	);
	await bootApp();
	fireEvent.click(await screen.findByText("Login"));
	const dialog = screen.getByText("Welcome Back").closest(".auth-container") as HTMLElement;
	fireEvent.change(within(dialog).getByLabelText("Email"), { target: { value: USER.email } });
	fireEvent.change(within(dialog).getByLabelText("Password"), { target: { value: "pw-123456" } });
	fireEvent.submit(within(dialog).getByLabelText("Email").closest("form") as HTMLFormElement);
	expect(await screen.findByText(/Day Job/)).toBeTruthy();
	fireEvent.click(screen.getByTitle("Logout"));
	expect(await screen.findByText(/Guest Mode/)).toBeTruthy();
});

test("the install banner shows on mobile and prompts on Install", async () => {
	fakeSupabase();
	vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14)");
	await bootApp();
	await screen.findByText(/Guest Mode/);
	const prompt = vi.fn(async () => {});
	const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
		prompt,
		userChoice: Promise.resolve({ outcome: "accepted" }),
	});
	await act(async () => {
		window.dispatchEvent(event);
	});
	fireEvent.click(await screen.findByText("Install App"));
	await waitFor(() => expect(prompt).toHaveBeenCalledOnce());
	await waitFor(() => expect(screen.queryByText("Install App")).toBeNull());
	expect(event.defaultPrevented).toBe(true);
});

test("the install banner stays hidden on desktop", async () => {
	fakeSupabase();
	await bootApp();
	await screen.findByText(/Guest Mode/);
	await act(async () => {
		window.dispatchEvent(new Event("beforeinstallprompt"));
	});
	expect(screen.queryByText("Install App")).toBeNull();
});

test("the install banner still shows when the browser offers install while the app is loading", async () => {
	seedSession();
	let release = () => {};
	const orgsLoaded = new Promise<void>((resolve) => {
		release = resolve;
	});
	fakeSupabase(
		route("GET", "organizations", async () => {
			await orgsLoaded;
			return { status: 200, body: [orgRow("org-1", "Day Job")] };
		}),
		...signedInRoutes(),
	);
	vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14)");
	await bootApp();
	await screen.findByText("Initializing Workspace...");
	await act(async () => {
		window.dispatchEvent(
			Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
				prompt: async () => {},
				userChoice: Promise.resolve({ outcome: "accepted" }),
			}),
		);
	});
	release();
	expect(await screen.findByText("Install App")).toBeTruthy();
});

test("a failed save shows an alert and the app keeps working", async () => {
	seedSession();
	fakeSupabase(
		route("PATCH", "organizations", () => ({ status: 503, body: { message: "offline" } })),
		...signedInRoutes(),
	);
	await bootApp();
	await screen.findByText(/Day Job/);
	fireEvent.change(screen.getByLabelText("Hourly Rate (Rs)"), { target: { value: "750" } });
	expect(await screen.findByText(/Couldn't sync with the server/)).toBeTruthy();
	fireEvent.click(screen.getByText("Got It"));
	fireEvent.click(screen.getByTitle("Switch to Light Mode"));
	await waitFor(() => expect(document.documentElement.getAttribute("data-theme")).toBe("light"));
});
