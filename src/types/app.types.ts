import { Option, Schema } from "effect";
import type { Tables } from "./database.types";

// Database row types (aliases for convenience)
export type DbOrganization = Tables<"organizations">;
export type AttendancePartial = Pick<Tables<"attendance">, "date_str" | "daily_hours">;

export const OrganizationId = Schema.String.pipe(Schema.brand("@App/OrganizationId"));
export type OrganizationId = Schema.Schema.Type<typeof OrganizationId>;

export const HourlyRate = Schema.Number.pipe(Schema.greaterThanOrEqualTo(0));
export const DailyHours = Schema.Number.pipe(Schema.between(0, 24));
export const TdsPercentage = Schema.Number.pipe(Schema.between(0, 100));

export const Organization = Schema.Struct({
	id: OrganizationId,
	name: Schema.String,
	hourly_rate: HourlyRate,
	daily_hours: DailyHours,
	tds_percentage: Schema.Option(TdsPercentage),
});
export type Organization = typeof Organization.Type;

export const organizationFromDb = (row: DbOrganization): Organization => ({
	id: row.id as OrganizationId,
	name: row.name,
	hourly_rate: row.hourly_rate ?? 0,
	daily_hours: row.daily_hours ?? 8,
	tds_percentage: Option.fromNullable(row.tds_percentage),
});

// Nepali date
export interface NepaliDate {
	year: number;
	month: number; // 0-indexed (0 = Baisakh)
	day: number;
}

// Marked dates map: "YYYY-M-D" → daily_hours
export type MarkedDatesMap = Record<string, number>;

// Theme
export type Theme = "dark" | "light";
