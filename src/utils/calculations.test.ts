import { describe, expect, it } from "vitest";
import { calculateMonthlyStats } from "./calculations";

// Baisakh 2081 is viewMonth 0; date keys are "YYYY-M-D" with a 1-indexed month.
const stats = (dates: Record<string, number | string>, rate: number, tds: number) =>
	calculateMonthlyStats(dates, 2081, 0, rate, tds);

describe("calculateMonthlyStats", () => {
	it("returns zero for no marked days", () => {
		expect(stats({}, 500, 10)).toEqual({
			daysWorked: 0,
			totalHours: 0,
			totalSalary: 0,
			grossSalary: 0,
			tdsAmount: 0,
			netSalary: 0,
		});
	});

	it("computes the guest default: 20 days of 8h at Rs 500 with 10% TDS", () => {
		const dates = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`2081-1-${i + 1}`, 8]));
		expect(stats(dates, 500, 10)).toEqual({
			daysWorked: 20,
			totalHours: 160,
			totalSalary: 80000,
			grossSalary: 80000,
			tdsAmount: 8000,
			netSalary: 72000,
		});
	});

	it("applies TDS as one flat percentage of gross, with no slabs", () => {
		const dates = { "2081-1-1": 8 };
		expect(stats(dates, 1000, 0).netSalary).toBe(8000);
		expect(stats(dates, 1000, 1).tdsAmount).toBe(80);
		expect(stats(dates, 1000, 15).tdsAmount).toBe(1200);
		expect(stats(dates, 1000, 100).netSalary).toBe(0);
		expect(stats({ "2081-1-1": 1000 }, 1000, 25).tdsAmount).toBe(250000);
	});

	it("only counts days in the viewed year and month", () => {
		const dates = { "2081-1-1": 8, "2081-1-2": 8, "2081-2-1": 8, "2080-1-1": 8, "2081-11-1": 8 };
		expect(stats(dates, 100, 0)).toMatchObject({ daysWorked: 2, totalHours: 16 });
	});

	it("keeps fractional hours and money unrounded", () => {
		const result = stats({ "2081-1-1": 7.5, "2081-1-2": 0.5 }, 333.33, 1.5);
		expect(result.totalHours).toBe(8);
		expect(result.grossSalary).toBeCloseTo(2666.64, 10);
		expect(result.tdsAmount).toBeCloseTo(39.9996, 10);
		expect(result.netSalary).toBeCloseTo(2626.6404, 10);
	});

	it("passes negative inputs straight through (the UI boundary rejects them)", () => {
		expect(stats({ "2081-1-1": 8 }, -100, 10)).toMatchObject({
			grossSalary: -800,
			tdsAmount: -80,
			netSalary: -720,
		});
		expect(stats({ "2081-1-1": -8 }, 100, 0)).toMatchObject({ daysWorked: 1, totalHours: -8 });
	});

	it("reads numeric strings and treats unparseable values as zero", () => {
		expect(stats({ "2081-1-1": "8", "2081-1-2": 4 }, 200, 0)).toMatchObject({
			daysWorked: 2,
			totalHours: 12,
			grossSalary: 2400,
		});
		expect(stats({ "2081-1-1": "abc", "2081-1-2": "" }, 200, 0)).toMatchObject({
			daysWorked: 2,
			totalHours: 0,
		});
		expect(stats({ "2081-1-1": 8 }, Number.NaN, Number.NaN)).toMatchObject({
			grossSalary: 0,
			tdsAmount: 0,
			netSalary: 0,
		});
	});

	it("ignores malformed date keys", () => {
		expect(stats({ garbage: 8, "": 8, "2081-x-1": 8 }, 100, 0).daysWorked).toBe(0);
	});
});
