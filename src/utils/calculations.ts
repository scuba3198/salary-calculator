export const calculateMonthlyStats = (
	markedDates: Readonly<Record<string, number>>,
	viewYear: number,
	viewMonth: number, // 0-indexed month
	hourlyRate: number,
	tdsPercentage: number,
) => {
	const days = Object.entries(markedDates).filter(([dateStr]) => {
		const [y, m] = dateStr.split("-").map(Number);
		return y === viewYear && m === viewMonth + 1;
	});
	const totalHours = days.reduce((sum, [, hours]) => sum + hours, 0);
	const grossSalary = totalHours * hourlyRate;
	const tdsAmount = (grossSalary * tdsPercentage) / 100;

	return {
		daysWorked: days.length,
		totalHours,
		grossSalary,
		tdsAmount,
		netSalary: grossSalary - tdsAmount,
	};
};
