
import { useEffect, useMemo, useState } from "react";
import "./programme.css";

type Day = {
    id: string;
    label: string;
    date: string;
};

type Category = {
    label: string;
    colour: string;
};

type Session = {
    id: string;
    date: string;
    start: string;
    end: string;
    title: string;
    description: string;
    room: string;
    category: string;
};

type ProgrammeData = {
    days: Day[];
    categories: Record<string, Category>;
    sessions: Session[];
};

type Props = {
    data: ProgrammeData;
};

const STORAGE_KEY = "actypaa-programme-bookmarks";

function formatTime(time: string) {
    const [hours, minutes] = time.split(":").map(Number);

    return new Intl.DateTimeFormat("en-AU", {
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: "UTC",
    }).format(new Date(Date.UTC(2027, 0, 1, hours, minutes)));
}

function formatDate(date: string) {
    return new Intl.DateTimeFormat("en-AU", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));
}

export default function Programme({ data }: Props) {
    const [selectedDay, setSelectedDay] = useState(
        data.days[0]?.id ?? ""
    );
    const [search, setSearch] = useState("");
    const [category, setCategory] = useState("all");
    const [bookmarks, setBookmarks] = useState<string[]>([]);
    const [onlySaved, setOnlySaved] = useState(false);
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        try {
            const saved = JSON.parse(
                localStorage.getItem(STORAGE_KEY) ?? "[]"
            );

            if (Array.isArray(saved)) {
                setBookmarks(
                    saved.filter((id): id is string => typeof id === "string")
                );
            }
        } catch {
            // Ignore invalid saved data.
        }

        setLoaded(true);
    }, []);

    useEffect(() => {
        if (!loaded) return;

        localStorage.setItem(STORAGE_KEY, JSON.stringify(bookmarks));
    }, [bookmarks, loaded]);

    const activeDay = data.days.find(
        (day) => day.id === selectedDay
    );

    const filteredSessions = useMemo(() => {
        const query = search.trim().toLowerCase();

        return data.sessions
            .filter((session) => session.date === activeDay?.date)
            .filter(
                (session) =>
                    category === "all" || session.category === category
            )
            .filter(
                (session) =>
                    !onlySaved || bookmarks.includes(session.id)
            )
            .filter((session) => {
                if (!query) return true;

                return [
                    session.title,
                    session.description,
                    session.room,
                    data.categories[session.category]?.label ?? "",
                ]
                    .join(" ")
                    .toLowerCase()
                    .includes(query);
            })
            .sort(
                (a, b) =>
                    a.start.localeCompare(b.start) ||
                    a.room.localeCompare(b.room)
            );
    }, [
        data,
        activeDay,
        search,
        category,
        onlySaved,
        bookmarks,
    ]);

    const groupedSessions = useMemo(() => {
        return filteredSessions.reduce<Record<string, Session[]>>(
            (groups, session) => {
                if (!groups[session.start]) {
                    groups[session.start] = [];
                }

                groups[session.start].push(session);

                return groups;
            },
            {}
        );
    }, [filteredSessions]);

    function toggleBookmark(id: string) {
        setBookmarks((current) =>
            current.includes(id)
                ? current.filter((item) => item !== id)
                : [...current, id]
        );
    }

    return (
        <div className="programme">
            <div className="programme-heading">
                <div>
                    <p className="programme-eyebrow">ACTYPAA Convention</p>
                    <h1>Convention Programme</h1>
                    <p>
                        Explore the programme, find sessions and save your
                        favourites.
                    </p>
                </div>

                <div className="programme-saved-count">
                    {bookmarks.length} saved
                </div>
            </div>

            <div className="programme-days" role="group" aria-label="Convention day">
                {data.days.map((day) => (
                    <button
                        key={day.id}
                        type="button"
                        className={
                            selectedDay === day.id
                                ? "programme-day active"
                                : "programme-day"
                        }
                        aria-pressed={selectedDay === day.id}
                        onClick={() => {
                            setSelectedDay(day.id);
                            setCategory("all");
                        }}
                    >
                        <strong>{day.label}</strong>
                        <span>{formatDate(day.date)}</span>
                    </button>
                ))}
            </div>

            <div className="programme-controls">
                <label className="programme-search">
                    <span className="sr-only">Search the programme</span>
                    <input
                        type="search"
                        placeholder="Search sessions, topics or rooms..."
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                    />
                </label>

                <button
                    type="button"
                    className={
                        onlySaved
                            ? "programme-save-filter active"
                            : "programme-save-filter"
                    }
                    aria-pressed={onlySaved}
                    onClick={() => setOnlySaved(!onlySaved)}
                >
                    {onlySaved ? "★ Saved" : "☆ My sessions"}
                </button>
            </div>

            <div
                className="programme-filters"
                role="group"
                aria-label="Filter by session type"
            >
                <button
                    type="button"
                    className={category === "all" ? "active" : ""}
                    aria-pressed={category === "all"}
                    onClick={() => setCategory("all")}
                >
                    All sessions
                </button>

                {Object.entries(data.categories).map(([key, item]) => (
                    <button
                        key={key}
                        type="button"
                        className={category === key ? "active" : ""}
                        aria-pressed={category === key}
                        onClick={() => setCategory(key)}
                    >
                        <span
                            className="programme-dot"
                            style={{ backgroundColor: item.colour }}
                        />
                        {item.label}
                    </button>
                ))}
            </div>

            <p className="programme-count" role="status">
                {filteredSessions.length}{" "}
                {filteredSessions.length === 1 ? "session" : "sessions"}
            </p>

            <div className="programme-timeline">
                {Object.entries(groupedSessions).map(([time, sessions]) => (
                    <section className="programme-slot" key={time}>
                        <div className="programme-time">
                            <time>{formatTime(time)}</time>
                            <span />
                        </div>

                        <div className="programme-session-grid">
                            {sessions.map((session) => {
                                const item = data.categories[session.category];
                                const saved = bookmarks.includes(session.id);

                                return (
                                    <article
                                        className="programme-card"
                                        key={session.id}
                                        style={{
                                            borderLeftColor: item?.colour ?? "#1f5a5a",
                                        }}
                                    >
                                        <div className="programme-card-top">
                                            <span className="programme-category">
                                                <span
                                                    className="programme-dot"
                                                    style={{
                                                        backgroundColor:
                                                            item?.colour ?? "#1f5a5a",
                                                    }}
                                                />
                                                {item?.label ?? session.category}
                                            </span>

                                            <button
                                                type="button"
                                                className="programme-bookmark"
                                                aria-label={
                                                    saved
                                                        ? `Remove ${session.title} from saved sessions`
                                                        : `Save ${session.title}`
                                                }
                                                aria-pressed={saved}
                                                onClick={() => toggleBookmark(session.id)}
                                            >
                                                {saved ? "★" : "☆"}
                                            </button>
                                        </div>

                                        <h2>{session.title}</h2>
                                        <p>{session.description}</p>

                                        <div className="programme-card-meta">
                                            <span>◷ {formatTime(session.start)}–{formatTime(session.end)}</span>
                                            <span>⌖ {session.room}</span>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    </section>
                ))}

                {filteredSessions.length === 0 && (
                    <div className="programme-empty">
                        <h2>No sessions found</h2>
                        <p>
                            Try another search, category or day.
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                setSearch("");
                                setCategory("all");
                                setOnlySaved(false);
                            }}
                        >
                            Clear filters
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}
