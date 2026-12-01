import { Option, Schema } from "effect";
import type { InputHTMLAttributes } from "react";
import { dispatch, useAppState } from "../hooks/useAppRuntime";
import { DailyHours, HourlyRate, type Organization, TdsPercentage } from "../types/app.types";
import { calculateMonthlyStats } from "../utils/calculations";

const rupees = (amount: number) =>
	`Rs. ${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

const NumberField = ({
	id,
	label,
	value,
	schema,
	onValue,
	...attrs
}: {
	readonly id: string;
	readonly label: string;
	readonly value: number | "";
	readonly schema: Schema.Schema<number>;
	readonly onValue: (value: number | "") => void;
} & Pick<InputHTMLAttributes<HTMLInputElement>, "disabled" | "placeholder" | "step" | "max">) => (
	<div className="input-group">
		<label htmlFor={id}>{label}</label>
		<input
			{...attrs}
			id={id}
			type="number"
			min="0"
			value={value}
			onChange={(e) => {
				if (e.target.value === "") {
					onValue("");
					return;
				}
				const decoded = Schema.decodeUnknownOption(schema)(Number(e.target.value));
				if (Option.isSome(decoded)) {
					onValue(decoded.value);
				} else {
					e.target.value = String(value);
				}
			}}
			onKeyDown={(e) => {
				if (["-", "e", "E", "+"].includes(e.key)) {
					e.preventDefault();
				}
			}}
		/>
	</div>
);

const SalaryStats = () => {
	const { markedDates, viewYear, viewMonth, organizations, currentOrgId, isSyncing } =
		useAppState();

	const currentOrg = Option.flatMap(currentOrgId, (id) =>
		Option.fromNullable(organizations.find((o) => o.id === id)),
	).pipe(Option.getOrUndefined);
	const hourlyRate = currentOrg?.hourly_rate ?? 0;
	const dailyHours = currentOrg?.daily_hours ?? 8;
	const tdsPercentage = currentOrg?.tds_percentage ?? Option.none<number>();

	const update = (updates: Partial<Organization>) => {
		if (currentOrg) dispatch({ _tag: "UpdateOrganization", id: currentOrg.id, updates });
	};

	const stats = calculateMonthlyStats(
		markedDates,
		viewYear,
		viewMonth,
		hourlyRate,
		Option.getOrElse(tdsPercentage, () => 0),
	);

	return (
		<div className="stats-card">
			<div className="card-header">
				<div className="main-stat">
					<span className="label">Monthly Net Salary</span>
					<div className="value">{rupees(stats.netSalary)}</div>
				</div>
				<div className="stats-meta">
					<div className="meta-item">
						<span className="label">Days Worked</span>
						<span className="value">{stats.daysWorked}</span>
					</div>
					<div className="meta-item">
						<span className="label">Total Hours</span>
						<span className="value">{stats.totalHours}</span>
					</div>
				</div>
			</div>

			<div className="stats-grid">
				<NumberField
					id="hourlyRate"
					label="Hourly Rate (Rs)"
					value={hourlyRate || ""}
					schema={HourlyRate}
					onValue={(v) => update({ hourly_rate: v === "" ? 0 : v })}
					disabled={isSyncing}
					placeholder="0"
				/>
				<NumberField
					id="dailyHours"
					label="Daily Hours"
					value={dailyHours || ""}
					schema={DailyHours}
					onValue={(v) => update({ daily_hours: v === "" ? 0 : v })}
					disabled={isSyncing}
					placeholder=""
					step="0.5"
					max="24"
				/>
				<NumberField
					id="tdsPercentage"
					label="TDS (%)"
					value={Option.getOrElse(tdsPercentage, () => "" as const)}
					schema={TdsPercentage}
					onValue={(v) => update({ tds_percentage: v === "" ? Option.none() : Option.some(v) })}
					disabled={isSyncing}
					placeholder="None"
					step="0.1"
					max="100"
				/>
			</div>

			<div className="stats-footer">
				<div className="footer-item">
					<span className="label">Gross Salary</span>
					<span className="value">{rupees(stats.grossSalary)}</span>
				</div>
				<div className="footer-item">
					<span className="label">TDS Amount</span>
					<span className="value">{rupees(stats.tdsAmount)}</span>
				</div>
				<button
					type="button"
					onClick={() => dispatch({ _tag: "RequestReset" })}
					disabled={isSyncing || stats.daysWorked === 0}
					className="reset-btn"
				>
					Reset Month
				</button>
			</div>
		</div>
	);
};

export default SalaryStats;
