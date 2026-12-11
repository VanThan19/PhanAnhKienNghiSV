import React, { useState } from "react";
import { CheckCircle2, Star } from "lucide-react";
import { api } from "../api";
import { useData } from "../hooks/useData";
import { Link } from "../router";
import { Badge, date, Empty, ErrorBox, Loading, PageHead } from "../components/UI";
import type { Pagination, Ticket } from "../types";

export function Ratings() {
    const { data, error, loading, reload } = useData<Pagination<Ticket>>(
        "/tickets?view=mine&per_page=100&sort=updated_at&direction=desc",
    );
    const [scores, setScores] = useState<Record<number, number>>({});
    const [comments, setComments] = useState<Record<number, string>>({});
    const [reopens, setReopens] = useState<Record<number, boolean>>({});
    const [busyId, setBusyId] = useState<number | null>(null);
    const [submitErr, setSubmitErr] = useState<unknown>(null);
    const [success, setSuccess] = useState("");

    const tickets = data?.data || [];
    const pending = tickets.filter((t) => t.status === "RESOLVED" && !t.rating);
    const rated = tickets.filter((t) => !!t.rating);

    async function submitRating(t: Ticket) {
        const score = scores[t.id] ?? 5;
        const comment = comments[t.id] || "";
        const reopen = score <= 2 && !!reopens[t.id];
        setBusyId(t.id);
        setSubmitErr(null);
        setSuccess("");
        try {
            await api(`/tickets/${t.id}/rate`, "POST", {
                version: t.version,
                score,
                comment: comment || null,
                reopen,
            });
            setSuccess(
                reopen
                    ? `Đã gửi đánh giá ${score} sao và mở lại hồ sơ ${t.code || t.id} để xử lý lại.`
                    : `Cảm ơn bạn đã đánh giá ${score} sao cho hồ sơ ${t.code || t.id}!`,
            );
            reload();
        } catch (e) {
            setSubmitErr(e);
        } finally {
            setBusyId(null);
        }
    }

    return (
        <>
            <PageHead
                title="Đánh giá hài lòng"
                subtitle="Chấm điểm chất lượng xử lý cho các hồ sơ đã trả kết quả và xem lại lịch sử đánh giá."
            />

            {success && (
                <div className="alert success" role="status">
                    {success}
                </div>
            )}
            <ErrorBox error={error || submitErr} />

            {loading ? (
                <Loading />
            ) : (
                <div className="sv-col">
                    <section className="card">
                        <div className="section-head">
                            <h2>Chờ bạn đánh giá ({pending.length})</h2>
                        </div>
                        {!pending.length ? (
                            <Empty text="Hiện không có hồ sơ nào đang chờ đánh giá." />
                        ) : (
                            <div className="sv-ratings-grid">
                                {pending.map((t) => {
                                    const currentScore = scores[t.id] ?? 5;
                                    return (
                                        <div key={t.id} className="sv-rate-card">
                                            <div className="sv-community-meta">
                                                <span className="sv-req-code">
                                                    {t.code || `#${t.id}`}
                                                </span>
                                                <Badge status={t.status} />
                                                <span className="sv-req-meta">
                                                    {t.assigned_department?.name || "Phòng ban"} · Trả lời{" "}
                                                    {date(t.resolved_at)}
                                                </span>
                                            </div>
                                            <h3>
                                                <Link to={`/tickets/${t.id}`}>{t.title}</Link>
                                            </h3>
                                            <div className="sv-star-picker" role="group" aria-label="Chọn số sao">
                                                {[1, 2, 3, 4, 5].map((s) => (
                                                    <button
                                                        key={s}
                                                        type="button"
                                                        className={
                                                            "sv-star-btn" +
                                                            (currentScore >= s ? " active" : "")
                                                        }
                                                        onClick={() =>
                                                            setScores((prev) => ({
                                                                ...prev,
                                                                [t.id]: s,
                                                            }))
                                                        }
                                                    >
                                                        <Star
                                                            size={18}
                                                            fill={currentScore >= s ? "#eab308" : "none"}
                                                        />
                                                        <span>{s}</span>
                                                    </button>
                                                ))}
                                            </div>
                                            <textarea
                                                rows={2}
                                                placeholder="Nhận xét về thái độ và kết quả xử lý (tùy chọn)…"
                                                value={comments[t.id] || ""}
                                                onChange={(e) =>
                                                    setComments((prev) => ({
                                                        ...prev,
                                                        [t.id]: e.target.value,
                                                    }))
                                                }
                                            />
                                            {currentScore <= 2 && (
                                                <label className="check" style={{ marginTop: 8 }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={!!reopens[t.id]}
                                                        onChange={(e) =>
                                                            setReopens((prev) => ({
                                                                ...prev,
                                                                [t.id]: e.target.checked,
                                                            }))
                                                        }
                                                    />
                                                    Chưa hài lòng — yêu cầu phòng ban xử lý lại (REOPENED)
                                                </label>
                                            )}
                                            <div className="actions" style={{ marginTop: 10 }}>
                                                <button
                                                    type="button"
                                                    className="primary"
                                                    disabled={busyId === t.id}
                                                    onClick={() => submitRating(t)}
                                                >
                                                    {busyId === t.id ? "Đang gửi…" : "Gửi đánh giá"}
                                                </button>
                                                <Link className="secondary" to={`/tickets/${t.id}`}>
                                                    Xem chi tiết kết quả
                                                </Link>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    <section className="card">
                        <div className="section-head">
                            <h2>
                                <CheckCircle2
                                    size={17}
                                    style={{ display: "inline", marginRight: 6, color: "var(--sv-success)" }}
                                />
                                Lịch sử đã đánh giá ({rated.length})
                            </h2>
                        </div>
                        {!rated.length ? (
                            <Empty text="Bạn chưa có đánh giá nào." />
                        ) : (
                            <div className="sv-ratings-grid">
                                {rated.map((t) => (
                                    <div key={t.id} className="sv-rate-card">
                                        <div className="sv-community-meta">
                                            <span className="sv-req-code">
                                                {t.code || `#${t.id}`}
                                            </span>
                                            <Badge status={t.status} />
                                            <span className="sv-req-meta">
                                                {date(t.rating?.created_at)}
                                            </span>
                                        </div>
                                        <h3>
                                            <Link to={`/tickets/${t.id}`}>{t.title}</Link>
                                        </h3>
                                        <div className="stars" style={{ margin: "4px 0" }}>
                                            {"★".repeat(t.rating?.score || 0)}
                                            {"☆".repeat(5 - (t.rating?.score || 0))}
                                        </div>
                                        <p className="muted">
                                            {t.rating?.comment || "Không có nhận xét."}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                </div>
            )}
        </>
    );
}
