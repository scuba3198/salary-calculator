import { fireEvent, render, screen } from "@testing-library/react";
import { Option } from "effect";
import { axe, toHaveNoViolations } from "jest-axe";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { dispatch } from "../hooks/useAppRuntime";
import SalaryStats from "./SalaryStats";

expect.extend(toHaveNoViolations);

const state = vi.hoisted(() => ({
	current: {} as Record<string, unknown>,
}));

vi.mock("../hooks/useAppRuntime", () => ({
	useAppState: () => state.current,
	dispatch: vi.fn(),
}));

const setState = (
	org: { hourly_rate: number; daily_hours: number; tds: number | null },
	dates = {},
) => {
	state.current = {
		markedDates: dates,
		viewYear: 2082,
		viewMonth: 0,
		organizations: [
			{
				id: "guest",
				name: "Guest Workspace",
				hourly_rate: org.hourly_rate,
				daily_hours: org.daily_hours,
				tds_percentage: Option.fromNullable(org.tds),
			},
		],
		currentOrgId: Option.some("guest"),
		isSyncing: false,
	};
};

const money = (label: string) =>
	screen.getByText(label).parentElement?.querySelector(".value")?.textContent;

beforeEach(() => {
	vi.mocked(dispatch).mockClear();
	setState({ hourly_rate: 0, daily_hours: 8, tds: null });
});

test("SalaryStats should have no accessibility violations", async () => {
	const { container } = render(<SalaryStats />);
	expect(await axe(container)).toHaveNoViolations();
});

describe("displayed totals", () => {
	test("shows net, gross and TDS for whole-rupee results", () => {
		setState({ hourly_rate: 500, daily_hours: 8, tds: 10 }, { "2082-1-1": 8, "2082-1-2": 8 });
		render(<SalaryStats />);
		expect(money("Monthly Net Salary")).toBe("Rs. 7,200");
		expect(money("Gross Salary")).toBe("Rs. 8,000");
		expect(money("TDS Amount")).toBe("Rs. 800");
		expect(money("Days Worked")).toBe("2");
		expect(money("Total Hours")).toBe("16");
	});

	test("rounds every amount to paisa so gross minus TDS equals net", () => {
		setState({ hourly_rate: 333.33, daily_hours: 8, tds: 10 }, { "2082-1-1": 8 });
		render(<SalaryStats />);
		expect(money("Gross Salary")).toBe("Rs. 2,666.64");
		expect(money("TDS Amount")).toBe("Rs. 266.66");
		expect(money("Monthly Net Salary")).toBe("Rs. 2,399.98");
	});

	test("shows zeros when nothing is marked", () => {
		render(<SalaryStats />);
		expect(money("Monthly Net Salary")).toBe("Rs. 0");
		expect(money("Gross Salary")).toBe("Rs. 0");
		expect(money("TDS Amount")).toBe("Rs. 0");
	});
});

describe("input boundary", () => {
	test.each([
		["hourlyRate", "-5"],
		["dailyHours", "25"],
		["dailyHours", "-1"],
		["tdsPercentage", "101"],
		["tdsPercentage", "-1"],
	])("rejects %s = %s", (id, value) => {
		render(<SalaryStats />);
		fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
		expect(dispatch).not.toHaveBeenCalled();
	});

	test.each([
		["hourlyRate", "750", { hourly_rate: 750 }],
		["dailyHours", "7.5", { daily_hours: 7.5 }],
		["tdsPercentage", "1.5", { tds_percentage: Option.some(1.5) }],
		["tdsPercentage", "", { tds_percentage: Option.none() }],
	])("accepts %s = %s", (id, value, updates) => {
		setState({ hourly_rate: 1, daily_hours: 1, tds: 1 });
		render(<SalaryStats />);
		fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } });
		expect(dispatch).toHaveBeenCalledWith({ _tag: "UpdateOrganization", id: "guest", updates });
	});
});
