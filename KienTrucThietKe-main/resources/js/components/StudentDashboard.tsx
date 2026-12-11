import React, { useEffect, useState } from "react";
import {
    AlertCircle,
    ArrowUpRight,
    BarChart2,
    Bell,
    BookOpen,
    CheckCircle2,
    Clock,
    FileCheck2,
    FilePlus2,
    FileText,
    FolderOpen,
    Inbox,
    ListChecks,
    PieChart,
    Send,
    Star,
    UserCheck,
} from "lucide-react";
import { api } from "../api";
import { useData } from "../hooks/useData";
import { Link } from "../router";
import { date, ErrorBox, statusLabels } from "./UI";
import type { Notice, Pagination, Report, Ticket, User } from "../types";

const STUDENT_STATUS_LABELS: Record<string, string> = {
    ...statusLabels,
    RECEIVED: "Đã tiếp nhận",
    WAITING_FOR_INFO: "Chờ bổ sung",
    NEED_INFO: "Chờ bổ sung",
    WITHDRAWN: "Đã rút",
};

const TIMELINE_STEPS = [
    { key: "SUBMITTED", label: "Đã gửi", icon: Send },
    { key: "RECEIVED", label: "Đã tiếp nhận", icon: Inbox },
    { key: "ASSIGNED", label: "Đã phân công", icon: UserCheck },
    { key: "IN_PROGRESS", label: "Đang xử lý", icon: Clock },
    { key: "RESOLVED", label: "Đã giải quyết", icon: CheckCircle2 },
    { key: "CLOSED", label: "Đã đóng", icon: FileCheck2 },
];

function getStepIndex(status: string): number {
    switch (status) {
        case "DRAFT":
            return -1;
        case "SUBMITTED":
            return 0;
        case "RECEIVED":
            return 1;
        case "ASSIGNED":
            return 2;
        case "IN_PROGRESS":
        case "WAITING_STUDENT":
        case "WAITING_FOR_INFO":
        case "NEED_INFO":
            return 3;
        case "RESOLVED":
            return 4;
        case "CLOSED":
            return 5;
        default:
            return 0;
    }
}

export function StudentDashboard({ user }: { user: User }) {
    const report = useData<{ data: Report }>("/dashboard");
    const list = useData<Pagination<Ticket>>(
        "/tickets?per_page=100&sort=updated_at&direction=desc",
    );
    const notices = useData<Pagination<Notice>>("/notifications?per_page=5");

    const allTickets = list.data?.data || [];
    const tickets = allTickets.slice(0, 5);
    const [selectedTicketId, setSelectedTicketId] = useState<number | null>(
        null,
    );
    const [ticketDetail, setTicketDetail] = useState<Ticket | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);

    useEffect(() => {
        if (!selectedTicketId && tickets.length > 0) {
            setSelectedTicketId(tickets[0].id);
        }
    }, [tickets, selectedTicketId]);

    useEffect(() => {
        if (!selectedTicketId) {
            setTicketDetail(null);
            return;
        }
        let active = true;
        setDetailLoading(true);
        api<{ data: Ticket }>("/tickets/" + selectedTicketId)
            .then((r) => {
                if (active) setTicketDetail(r.data);
            })
            .catch(() => {
                if (active) setTicketDetail(null);
            })
            .finally(() => {
                if (active) setDetailLoading(false);
            });
        return () => {
            active = false;
        };
    }, [selectedTicketId]);

    async function markRead(id: number) {
        try {
            await api("/notifications/" + id + "/read", "POST");
            notices.reload();
        } catch {
            // ignore silent read errors
        }
    }

    const r = report.data?.data;
    const byStatus = r?.by_status || {};
    const processingCount =
        (byStatus.SUBMITTED || 0) +
        (byStatus.RECEIVED || 0) +
        (byStatus.ASSIGNED || 0) +
        (byStatus.IN_PROGRESS || 0) +
        (byStatus.WAITING_STUDENT || 0) +
        (byStatus.WAITING_FOR_INFO || 0) +
        (byStatus.NEED_INFO || 0);
    const resolvedCount =
        (byStatus.RESOLVED || 0) + (byStatus.CLOSED || 0);

    const activeStep = ticketDetail ? getStepIndex(ticketDetail.status) : -1;

    return (
        <div className="sv-dash">
            {/* C. Welcome Section */}
            <section className="sv-welcome-card">
                <div>
                    <h1 className="sv-welcome-title">
                        Xin chào, {user.full_name}!
                    </h1>
                    <p className="sv-welcome-sub">
                        Cùng xây dựng môi trường học tập tốt đẹp hơn.
                    </p>
                </div>
                <Link className="sv-cta-primary" to="/tickets/new">
                    <FilePlus2 size={17} />
                    Tạo phản ánh mới
                </Link>
            </section>

            <ErrorBox error={report.error} />

            {/* D. 4 Statistics Cards */}
            {report.loading ? (
                <div className="sv-stats-grid" aria-label="Đang tải thống kê">
                    {[1, 2, 3, 4].map((i) => (
                        <div className="sv-stat-card" key={i}>
                            <div className="sv-skeleton" style={{ width: "60%" }} />
                            <div className="sv-skeleton" style={{ height: 32, width: "40%" }} />
                            <div className="sv-skeleton" style={{ width: "80%" }} />
                        </div>
                    ))}
                </div>
            ) : (
                r && (
                    <div className="sv-stats-grid">
                        <article className="sv-stat-card">
                            <div className="sv-stat-head">
                                <span>Tổng hồ sơ đã gửi</span>
                                <span className="sv-stat-icon">
                                    <FileText size={17} />
                                </span>
                            </div>
                            <div className="sv-stat-value">
                                {r.total_submitted}
                            </div>
                            <p className="sv-stat-desc">
                                Phản ánh và kiến nghị đã nộp
                            </p>
                        </article>

                        <article className="sv-stat-card">
                            <div className="sv-stat-head">
                                <span>Hồ sơ đang xử lý</span>
                                <span className="sv-stat-icon warn">
                                    <Clock size={17} />
                                </span>
                            </div>
                            <div className="sv-stat-value">
                                {processingCount}
                            </div>
                            <p className="sv-stat-desc">
                                {r.overdue_open > 0
                                    ? `${r.overdue_open} hồ sơ đang quá hạn`
                                    : "Đang được đơn vị tiếp nhận"}
                            </p>
                        </article>

                        <article className="sv-stat-card">
                            <div className="sv-stat-head">
                                <span>Hồ sơ đã giải quyết</span>
                                <span className="sv-stat-icon success">
                                    <CheckCircle2 size={17} />
                                </span>
                            </div>
                            <div className="sv-stat-value">
                                {resolvedCount}
                            </div>
                            <p className="sv-stat-desc">
                                Đã trả lời hoặc đã xác nhận đóng
                            </p>
                        </article>

                        <article className="sv-stat-card">
                            <div className="sv-stat-head">
                                <span>Điểm hài lòng trung bình</span>
                                <span className="sv-stat-icon">
                                    <Star size={17} />
                                </span>
                            </div>
                            <div className="sv-stat-value">
                                {r.rating.average != null
                                    ? r.rating.average.toLocaleString("vi-VN")
                                    : "—"}
                                <em>/5</em>
                            </div>
                            <p className="sv-stat-desc">
                                Dựa trên {r.rating.total} lượt đánh giá
                            </p>
                        </article>
                    </div>
                )
            )}

            {/* Main 2-column SaaS Grid */}
            <div className="sv-grid-main">
                {/* Left Column: Recent Requests + Progress Timeline */}
                <div className="sv-col">
                    {/* E. Recent Requests */}
                    <section className="sv-panel">
                        <div className="sv-panel-head">
                            <h2>
                                <ListChecks size={18} color="var(--sv-primary)" />
                                Hồ sơ gần đây
                            </h2>
                            <Link className="sv-link-more" to="/tickets">
                                Xem tất cả <ArrowUpRight size={14} />
                            </Link>
                        </div>
                        <ErrorBox error={list.error} />
                        {list.loading ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                {[1, 2, 3].map((i) => (
                                    <div key={i} className="sv-skeleton" style={{ height: 42 }} />
                                ))}
                            </div>
                        ) : !tickets.length ? (
                            <div className="sv-empty">
                                <FolderOpen size={28} strokeWidth={1.5} />
                                <span>Bạn chưa có phản ánh hoặc kiến nghị nào.</span>
                                <Link className="sv-cta-primary" to="/tickets/new">
                                    <FilePlus2 size={15} /> Gửi phản ánh đầu tiên
                                </Link>
                            </div>
                        ) : (
                            <div className="sv-table-wrap">
                                <table className="sv-table">
                                    <thead>
                                        <tr>
                                            <th>Mã & Tiêu đề</th>
                                            <th>Đơn vị phụ trách</th>
                                            <th>Trạng thái</th>
                                            <th>Cập nhật</th>
                                            <th></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {tickets.map((t) => (
                                            <tr key={t.id}>
                                                <td>
                                                    <span className="sv-req-code">
                                                        {t.code || `NHÁP #${t.id}`}
                                                    </span>
                                                    <Link
                                                        className="sv-req-title"
                                                        to={"/tickets/" + t.id}
                                                    >
                                                        {t.title || "Bản nháp chưa đặt tên"}
                                                    </Link>
                                                    <span className="sv-req-meta">
                                                        {t.category?.name || "Chưa phân loại"} · Gửi{" "}
                                                        {date(t.submitted_at || t.created_at)}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className="sv-req-meta">
                                                        {t.assigned_department?.name ||
                                                            "Chờ điều phối"}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span
                                                        className={
                                                            "sv-badge " +
                                                            t.status.toLowerCase()
                                                        }
                                                    >
                                                        {STUDENT_STATUS_LABELS[t.status] ||
                                                            t.status}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className="sv-req-meta">
                                                        {date(t.updated_at)}
                                                    </span>
                                                </td>
                                                <td>
                                                    <Link
                                                        className="sv-btn-view"
                                                        to={"/tickets/" + t.id}
                                                    >
                                                        Xem chi tiết
                                                    </Link>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>

                    {/* F. Progress Timeline */}
                    <section className="sv-panel">
                        <div className="sv-panel-head">
                            <h2>
                                <Clock size={18} color="var(--sv-primary)" />
                                Tiến độ xử lý hồ sơ
                            </h2>
                            {tickets.length > 0 && (
                                <select
                                    aria-label="Chọn hồ sơ theo dõi tiến độ"
                                    value={selectedTicketId ?? ""}
                                    onChange={(e) =>
                                        setSelectedTicketId(Number(e.target.value))
                                    }
                                    style={{
                                        width: "auto",
                                        padding: "5px 10px",
                                        fontSize: 12.5,
                                        borderRadius: 8,
                                    }}
                                >
                                    {tickets.map((t) => (
                                        <option key={t.id} value={t.id}>
                                            {t.code || `NHÁP #${t.id}`} —{" "}
                                            {(t.title || "Chưa đặt tên").slice(0, 32)}
                                        </option>
                                    ))}
                                </select>
                            )}
                        </div>

                        {detailLoading ? (
                            <div className="sv-skeleton" style={{ height: 86 }} />
                        ) : !ticketDetail ? (
                            <div className="sv-empty">
                                <AlertCircle size={24} strokeWidth={1.5} />
                                <span>Chọn hoặc gửi hồ sơ để theo dõi tiến độ từng bước.</span>
                            </div>
                        ) : (
                            <>
                                <div className="sv-stepper">
                                    {TIMELINE_STEPS.map((step, idx) => {
                                        const Icon = step.icon;
                                        const isDone = activeStep > idx;
                                        const isActive = activeStep === idx;
                                        return (
                                            <div
                                                key={step.key}
                                                className={
                                                    "sv-step" +
                                                    (isDone ? " done" : "") +
                                                    (isActive ? " active" : "")
                                                }
                                            >
                                                <span className="sv-step-dot">
                                                    <Icon size={14} />
                                                </span>
                                                <strong>{step.label}</strong>
                                            </div>
                                        );
                                    })}
                                </div>
                                {ticketDetail.history && ticketDetail.history.length > 0 ? (
                                    <ul className="sv-timeline-list">
                                        {ticketDetail.history
                                            .slice()
                                            .reverse()
                                            .slice(0, 4)
                                            .map((h, i) => (
                                                <li
                                                    key={i}
                                                    className="sv-timeline-item"
                                                >
                                                    <div>
                                                        <strong>
                                                            {STUDENT_STATUS_LABELS[h.to] ||
                                                                h.to}
                                                        </strong>
                                                        <time>
                                                            {date(h.changed_at)}
                                                        </time>
                                                        {h.reason && <p>{h.reason}</p>}
                                                    </div>
                                                </li>
                                            ))}
                                    </ul>
                                ) : (
                                    <p className="sv-stat-desc">
                                        Hồ sơ đang ở trạng thái bản nháp, chưa gửi xử lý.
                                    </p>
                                )}
                            </>
                        )}
                    </section>
                </div>

                {/* Right Column: Quick Actions + Notification Center */}
                <div className="sv-col">
                    {/* G. Quick Actions */}
                    <section className="sv-panel">
                        <div className="sv-panel-head">
                            <h2>Thao tác nhanh</h2>
                        </div>
                        <div className="sv-quick-grid">
                            <Link className="sv-quick-btn" to="/tickets/new">
                                <FilePlus2 size={17} color="var(--sv-primary)" />
                                Tạo phản ánh
                            </Link>
                            <Link className="sv-quick-btn" to="/tickets">
                                <FileText size={17} color="var(--sv-primary)" />
                                Theo dõi hồ sơ
                            </Link>
                            <Link className="sv-quick-btn" to="/notifications">
                                <Bell size={17} color="var(--sv-primary)" />
                                Xem thông báo
                            </Link>
                            <Link className="sv-quick-btn" to="/guide">
                                <BookOpen size={17} color="var(--sv-primary)" />
                                Hướng dẫn gửi
                            </Link>
                        </div>
                    </section>

                    {/* 7-Day Activity Trend Bar Chart */}
                    <section className="sv-panel">
                        <div className="sv-panel-head">
                            <h2>
                                <BarChart2 size={18} color="var(--sv-primary)" />
                                Xu hướng gửi hồ sơ (7 ngày qua)
                            </h2>
                        </div>
                        {(() => {
                            const days: { key: string; label: string; count: number }[] = [];
                            for (let i = 6; i >= 0; i--) {
                                const d = new Date();
                                d.setDate(d.getDate() - i);
                                const key = d.toISOString().slice(0, 10);
                                const label = `${d.getDate()}/${d.getMonth() + 1}`;
                                days.push({ key, label, count: 0 });
                            }
                            allTickets.forEach((t) => {
                                const dt = (t.submitted_at || t.created_at || "").slice(0, 10);
                                const found = days.find((d) => d.key === dt);
                                if (found) found.count += 1;
                            });
                            const maxVal = Math.max(1, ...days.map((d) => d.count));
                            return (
                                <div className="sv-barchart" aria-label="Biểu đồ xu hướng 7 ngày">
                                    {days.map((d) => {
                                        const pct = Math.round((d.count / maxVal) * 78);
                                        return (
                                            <div key={d.key} className="sv-bar-col">
                                                <span className="sv-bar-count">{d.count}</span>
                                                <div
                                                    className={"sv-bar-fill" + (d.count === 0 ? " zero" : "")}
                                                    style={{ height: `${Math.max(4, pct)}px` }}
                                                    title={`${d.label}: ${d.count} hồ sơ`}
                                                />
                                                <span className="sv-bar-label">{d.label}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })()}
                    </section>

                    {/* Donut Chart: Phân bổ trạng thái hồ sơ */}
                    {r && r.total_submitted > 0 && (
                        <section className="sv-panel">
                            <div className="sv-panel-head">
                                <h2>
                                    <PieChart size={18} color="var(--sv-primary)" />
                                    Biểu đồ phân bổ hồ sơ
                                </h2>
                            </div>
                            {(() => {
                                const segments = [
                                    {
                                        label: "Chờ tiếp nhận / Phân công",
                                        value:
                                            (byStatus.SUBMITTED || 0) +
                                            (byStatus.RECEIVED || 0) +
                                            (byStatus.ASSIGNED || 0),
                                        color: "#0369a1",
                                    },
                                    {
                                        label: "Đang xử lý / Bổ sung",
                                        value:
                                            (byStatus.IN_PROGRESS || 0) +
                                            (byStatus.WAITING_STUDENT || 0),
                                        color: "#d69e2e",
                                    },
                                    {
                                        label: "Đã giải quyết / Đóng",
                                        value:
                                            (byStatus.RESOLVED || 0) +
                                            (byStatus.CLOSED || 0),
                                        color: "#006b50",
                                    },
                                    {
                                        label: "Từ chối / Rút",
                                        value:
                                            (byStatus.REJECTED || 0) +
                                            (byStatus.CANCELLED || 0),
                                        color: "#dc5555",
                                    },
                                ].filter((s) => s.value > 0);
                                const total =
                                    segments.reduce((a, b) => a + b.value, 0) ||
                                    1;
                                const radius = 44;
                                const circumference = 2 * Math.PI * radius;
                                let offset = 0;
                                return (
                                    <div className="sv-donut-wrap">
                                        <svg
                                            width="116"
                                            height="116"
                                            viewBox="0 0 116 116"
                                            aria-label="Biểu đồ trạng thái hồ sơ"
                                        >
                                            <circle
                                                cx="58"
                                                cy="58"
                                                r={radius}
                                                fill="none"
                                                stroke="#eef2f0"
                                                strokeWidth="14"
                                            />
                                            {segments.map((seg) => {
                                                const dash =
                                                    (seg.value / total) *
                                                    circumference;
                                                const el = (
                                                    <circle
                                                        key={seg.label}
                                                        cx="58"
                                                        cy="58"
                                                        r={radius}
                                                        fill="none"
                                                        stroke={seg.color}
                                                        strokeWidth="14"
                                                        strokeDasharray={`${dash} ${circumference}`}
                                                        strokeDashoffset={-offset}
                                                        transform="rotate(-90 58 58)"
                                                    />
                                                );
                                                offset += dash;
                                                return el;
                                            })}
                                            <text
                                                x="58"
                                                y="56"
                                                textAnchor="middle"
                                                fontSize="18"
                                                fontWeight="700"
                                                fill="#172f29"
                                            >
                                                {total}
                                            </text>
                                            <text
                                                x="58"
                                                y="72"
                                                textAnchor="middle"
                                                fontSize="10"
                                                fill="#718078"
                                            >
                                                hồ sơ
                                            </text>
                                        </svg>
                                        <div className="sv-donut-legend">
                                            {segments.map((seg) => (
                                                <div
                                                    key={seg.label}
                                                    className="sv-donut-row"
                                                >
                                                    <span className="sv-donut-label">
                                                        <span
                                                            className="sv-donut-swatch"
                                                            style={{
                                                                background:
                                                                    seg.color,
                                                            }}
                                                        />
                                                        {seg.label}
                                                    </span>
                                                    <strong>{seg.value}</strong>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })()}
                        </section>
                    )}

                    {/* H. Notification Center */}
                    <section className="sv-panel">
                        <div className="sv-panel-head">
                            <h2>
                                <Bell size={18} color="var(--sv-primary)" />
                                Trung tâm thông báo
                            </h2>
                            <Link className="sv-link-more" to="/notifications">
                                Tất cả <ArrowUpRight size={14} />
                            </Link>
                        </div>
                        <ErrorBox error={notices.error} />
                        {notices.loading ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                {[1, 2, 3].map((i) => (
                                    <div key={i} className="sv-skeleton" style={{ height: 50 }} />
                                ))}
                            </div>
                        ) : !(notices.data?.data || []).length ? (
                            <div className="sv-empty">
                                <Bell size={24} strokeWidth={1.5} />
                                <span>Chưa có thông báo nào.</span>
                            </div>
                        ) : (
                            <div className="sv-notif-list">
                                {(notices.data?.data || []).map((n) => (
                                    <div
                                        key={n.id}
                                        className={
                                            "sv-notif-item" +
                                            (!n.read_at ? " unread" : "")
                                        }
                                    >
                                        <div className="sv-notif-body">
                                            <strong>{n.title}</strong>
                                            <p>{n.body}</p>
                                            <small>{date(n.created_at)}</small>
                                        </div>
                                        {!n.read_at && (
                                            <button
                                                type="button"
                                                className="sv-notif-read-btn"
                                                onClick={() => markRead(n.id)}
                                            >
                                                Đã đọc
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}
