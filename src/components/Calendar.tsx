import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { dispatch, useAppState } from "../hooks/useAppRuntime";
import { getCurrentDate, getMonthDays, getNepaliMonthName } from "../utils/nepali-calendar";

const Calendar = () => {
	const state = useAppState();
	const { viewYear, viewMonth, markedDates, isSyncing } = state;
	// "Today" depends on the clock, so re-read it each minute while the calendar is on screen.
	const [currentDate, setCurrentDate] = useState(getCurrentDate);
	useEffect(() => {
		const timer = setInterval(() => setCurrentDate(getCurrentDate()), 60_000);
		return () => clearInterval(timer);
	}, []);

	const { startWeekday, daysInMonth } = getMonthDays(viewYear, viewMonth);
	const monthName = getNepaliMonthName(viewMonth);

	const isMarked = (y: number, m: number, d: number) =>
		Object.hasOwn(markedDates, `${y}-${m + 1}-${d}`);

	// Year and month change in one intent, so no render shows one without the other.
	const moveMonth = (by: -1 | 1) => {
		const index = viewYear * 12 + viewMonth + by;
		dispatch({ _tag: "SetView", year: Math.floor(index / 12), month: index % 12 });
	};
	const handlePrev = () => moveMonth(-1);
	const handleNext = () => moveMonth(1);

	const onToggle = (day: number) => {
		dispatch({ _tag: "ToggleDate", year: viewYear, month: viewMonth, day });
	};

	const isToday = (day: number) =>
		currentDate.year === viewYear && currentDate.month === viewMonth && currentDate.day === day;

	return (
		<div className="calendar-panel">
			<div className="calendar-header">
				<button type="button" onClick={handlePrev} className="icon-btn" title="Previous Month">
					<ChevronLeft size={24} />
				</button>
				<div className="calendar-title">
					<h2>{monthName}</h2>
					<span>{viewYear} BS</span>
				</div>
				<button type="button" onClick={handleNext} className="icon-btn" title="Next Month">
					<ChevronRight size={24} />
				</button>
			</div>

			<div className="calendar-grid">
				{["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].map((d, i) => (
					<div key={d} className={`weekday-label ${i === 6 ? "is-holiday" : ""}`}>
						{d}
					</div>
				))}

				{Array.from({ length: startWeekday }).map((_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: stable for a given view month
					<div key={`empty-${viewYear}-${viewMonth}-${i}`} className="calendar-day disabled" />
				))}

				{Array.from({ length: daysInMonth }).map((_, i) => {
					const day = i + 1;
					const marked = isMarked(viewYear, viewMonth, day);
					const today = isToday(day);
					const weekday = (startWeekday + i) % 7;
					const isSat = weekday === 6;

					return (
						<button
							key={`${viewYear}-${viewMonth}-${day}`}
							type="button"
							onClick={() => onToggle(day)}
							disabled={isSyncing}
							className={`calendar-day ${marked ? "active" : ""} ${today ? "today" : ""} ${isSat ? "is-holiday" : ""}`}
							style={{ cursor: isSyncing ? "wait" : "pointer" }}
						>
							<span className="day-number">{day}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
};

export default Calendar;
