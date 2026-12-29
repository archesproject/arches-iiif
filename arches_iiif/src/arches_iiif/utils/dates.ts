const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): number {
    return new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
    ).getTime();
}

export interface RelativeDayWords {
    today: string;
    yesterday: string;
}

// A short date for lists: "Today", "Yesterday", "Dec 19" this year, or
// "Dec 19, 2025" before it.
export function formatShortDate(
    isoDate: string,
    language: string,
    words: RelativeDayWords,
    now: Date = new Date(),
): string {
    const date = new Date(isoDate);
    const daysAgo = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
    if (daysAgo === 0) {
        return words.today;
    }
    if (daysAgo === 1) {
        return words.yesterday;
    }
    const sameYear = date.getFullYear() === now.getFullYear();
    return new Intl.DateTimeFormat(language, {
        month: "short",
        day: "numeric",
        ...(sameYear ? {} : { year: "numeric" }),
    }).format(date);
}
