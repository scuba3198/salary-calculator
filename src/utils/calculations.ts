export const calculateMonthlyStats = (
	markedDates: Readonly<Record<string, number | string>>,
	viewYear: number,
	viewMonth: number, // 0-indexed month
	hourlyRate: number,
	tdsPercentage: number,
) => {
	const { count, totalHours } = Object.entries(markedDates).reduce(
		(acc, [dateStr, dayHours]) => {
			const [y, m] = dateStr.split("-").map(Number);
			const isCurrentMonth = y === viewYear && m === viewMonth + 1;

			return isCurrentMonth
				? {
						count: acc.count + 1,
						totalHours: acc.totalHours + (Number(dayHours) || 0),
					}
				: acc;
		},
		{ count: 0, totalHours: 0 },
	);

	const rate = Number(hourlyRate || 0);
	const tds = Number(tdsPercentage || 0);

	const grossSalary = totalHours * rate;
	const tdsAmount = (grossSalary * tds) / 100;
	const netSalary = grossSalary - tdsAmount;

	return {
		daysWorked: count,
		totalHours,
		grossSalary,
		tdsAmount,
		netSalary,
	};
};
