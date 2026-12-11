import React from "react";
import {
    AlertTriangle,
    ArrowUpRight,
    BarChart3,
    Bell,
    BookOpen,
    CheckCircle2,
    CheckSquare,
    Clock,
    FileText,
    FolderOpen,
    Inbox,
    ListChecks,
    PieChart,
    Settings,
    Star,
    Users,
} from "lucide-react";
import { useData } from "../hooks/useData";
import { Link } from "../router";
import { StudentDashboard } from "../components/StudentDashboard";
import { SlaBadge, date, ErrorBox, statusLabels } from "../components/UI";
import type { Directory, Notice, Pagination, Report, Ticket, User } from "../types";

export function Metrics({
    report,
    isCoord = false,
    isStaff = false,
}: {
    report: Report;
    isCoord?: boolean;
    isStaff?: boolean;
}) {
    const byStatus = report.by_status || {};
    const pendingCoord = byStatus.SUBMITTED || 0;
    const assignedWaiting = byStatus.ASSIGNED || 0;
    const staffInProgress =
        (byStatus.IN_PROGRESS || 0) + (byStatus.WAITING_STUDENT || 0);
    const inProgress = assignedWaiting + staffInProgress;
    const resolvedCount = (byStatus.RESOLVED || 0) + (byStatus.CLOSED || 0);
    const staffOnly = isStaff && !isCoord;
    return (
        <div className="sv-stats-grid">
            <article className="sv-stat-card">
                <div className="sv-stat-head">
                    <span>
                        {isCoord
                            ? "Chờ tiếp nhận mới"
                            : staffOnly
                              ? "Việc chờ bắt đầu"
                              : "Hồ sơ đã gửi"}
                    </span>
                    <span className="sv-stat-icon">
                        {isCoord ? <Inbox size={17} /> : <FileText size={17} />}
                    </span>
                </div>
                <div className="sv-stat-value">
                    {isCoord
                        ? pendingCoord
                        : staffOnly
                          ? assignedWaiting
                          : report.total_submitted}
                </div>
                <p className="sv-stat-desc">
                    {isCoord
                        ? `Tổng ${report.total_submitted} hồ sơ đã gửi`
                        : staffOnly
                          ? `Tổng ${report.total_submitted} việc được giao`
                          : "Trong phạm vi quyền hiện tại"}
                </p>
            </article>
            <article className="sv-stat-card">
                <div className="sv-stat-head">
                    <span>
                        {isCoord
                            ? "Đang xử lý tại đơn vị"
                            : staffOnly
                              ? "Đang trực tiếp xử lý"
                              : "Đang mở quá hạn"}
                    </span>
                    <span className="sv-stat-icon warn">
                        {isCoord || staffOnly ? (
                            <Clock size={17} />
                        ) : (
                            <AlertTriangle size={17} />
                        )}
                    </span>
                </div>
                <div className="sv-stat-value">
                    {isCoord
                        ? inProgress
                        : staffOnly
                          ? staffInProgress
                          : report.overdue_open}
                </div>
                <p className="sv-stat-desc">
                    {isCoord || staffOnly
                        ? `${report.overdue_open} hồ sơ đang quá hạn`
                        : "Cần ưu tiên xử lý sớm"}
                </p>
            </article>
            <article className="sv-stat-card">
                <div className="sv-stat-head">
                    <span>Đã hoàn tất</span>
                    <span className="sv-stat-icon success">
                        <CheckCircle2 size={17} />
                    </span>
                </div>
                <div className="sv-stat-value">{resolvedCount}</div>
                <p className="sv-stat-desc">Đã trả lời hoặc xác nhận đóng</p>
            </article>
            <article className="sv-stat-card">
                <div className="sv-stat-head">
                    <span>Điểm hài lòng TB</span>
                    <span className="sv-stat-icon">
                        <Star size={17} />
                    </span>
                </div>
                <div className="sv-stat-value">
                    {report.rating.average != null
                        ? report.rating.average.toLocaleString("vi-VN")
                        : "—"}
                    <em>/5</em>
                </div>
                <p className="sv-stat-desc">
                    {report.rating.total} lượt đánh giá
                    {report.avg_resolution_hours != null
                        ? ` · TB ${report.avg_resolution_hours}h`
                        : ""}
                </p>
            </article>
        </div>
    );
}

export function Dashboard({ user }: { user: User }) {
    const isPureStudent =
        user.roles.includes("STUDENT") &&
        !user.roles.some((r) => ["COORDINATOR", "STAFF", "ADMIN"].includes(r));

    if (isPureStudent) {
        return <StudentDashboard user={user} />;
    }

    const isCoord = user.roles.includes("COORDINATOR");
    const isStaff = user.roles.includes("STAFF");
    const isAdmin = user.roles.includes("ADMIN");

    const report = useData<{ data: Report }>("/dashboard");
    const ticketView = isCoord ? "queue" : isStaff ? "assigned" : "mine";
    const canTickets = isCoord || isStaff || user.roles.includes("STUDENT");

    const list = useData<Pagination<Ticket>>(
        canTickets
            ? isCoord
                ? "/tickets?view=queue&status=SUBMITTED&per_page=6&sort=submitted_at&direction=asc"
                : isStaff
                  ? "/tickets?view=assigned&per_page=6&sort=due_at&direction=asc"
                  : `/tickets?view=${ticketView}&per_page=6&sort=updated_at&direction=desc`
            : "/tickets?per_page=1",
    );
    const notices = useData<Pagination<Notice>>("/notifications?per_page=5");
    const dir = useData<{ data: Directory }>("/directory");

    const r = report.data?.data;
    const tickets = canTickets ? list.data?.data || [] : [];

    const primaryCta = isCoord
        ? { to: "/queue", label: "Mở hàng đợi tiếp nhận", icon: Inbox }
        : isStaff
          ? { to: "/assigned", label: "Xem việc được giao", icon: CheckSquare }
          : { to: "/admin/users", label: "Mở quản trị hệ thống", icon: Settings };
    const CtaIcon = primaryCta.icon;

    const subtitle = isCoord
        ? "Tiếp nhận, phân loại và điều phối hồ sơ đúng đơn vị chuyên trách."
        : isStaff
          ? "Theo dõi hạn xử lý SLA, trao đổi minh bạch và trả kết quả đúng hạn."
          : "Giám sát dữ liệu nền, hiệu suất vận hành và nhật ký toàn hệ thống.";

    return (
        <div className="sv-dash">
            {/* Welcome Card */}
            <section className="sv-welcome-card">
                <div>
                    <h1 className="sv-welcome-title">
                        Xin chào, {user.full_name}!
                    </h1>
                    <p className="sv-welcome-sub">{subtitle}</p>
                </div>
                <Link className="sv-cta-primary" to={primaryCta.to}>
                    <CtaIcon size={17} />
                    {primaryCta.label}
                </Link>
            </section>

            <ErrorBox error={report.error} />

            {/* 4 Metrics Cards */}
            {report.loading ? (
                <div className="sv-stats-grid">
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
                    <>
                        <Metrics report={r} isCoord={isCoord} isStaff={isStaff} />

                        {/* Admin Quick Entity Overview */}
                        {isAdmin && r.administration && (
                            <section className="sv-panel">
                                <div className="sv-panel-head">
                                    <h2>
                                        <Users size={18} color="var(--sv-primary)" />
                                        Quản trị dữ liệu nền
                                    </h2>
                                    <Link className="sv-link-more" to="/admin/users">
                                        Mở quản trị <ArrowUpRight size={14} />
                                    </Link>
                                </div>
                                <div className="sv-stats-grid">
                                    {Object.entries(r.administration).map(([k, v]) => (
                                        <Link
                                            key={k}
                                            to={"/admin/" + k}
                                            className="sv-stat-card"
                                            style={{ textDecoration: "none" }}
                                        >
                                            <div className="sv-stat-head">
                                                <span>
                                                    {(
                                                        {
                                                            users: "Tài khoản",
                                                            departments: "Đơn vị / Phòng ban",
                                                            members: "Thành viên đơn vị",
                                                            categories: "Danh mục phản ánh",
                                                            roles: "Vai trò",
                                                        } as Record<string, string>
                                                    )[k] || k}
                                                </span>
                                                <ArrowUpRight size={15} color="var(--sv-primary)" />
                                            </div>
                                            <div className="sv-stat-value">{v}</div>
                                            <p className="sv-stat-desc">Bấm để quản lý</p>
                                        </Link>
                                    ))}
                                </div>
                            </section>
                        )}

                        {/* Main 2-column Grid */}
                        <div className="sv-grid-main">
                            <div className="sv-col">
                                {canTickets ? (
                                    <section className="sv-panel">
                                        <div className="sv-panel-head">
                                            <h2>
                                                <ListChecks size={18} color="var(--sv-primary)" />
                                                {isCoord
                                                    ? "Hồ sơ chờ tiếp nhận (cũ nhất trước)"
                                                    : isStaff
                                                      ? "Công việc cần xử lý (ưu tiên hạn SLA)"
                                                      : "Công việc được giao gần đây"}
                                            </h2>
                                            <Link
                                                className="sv-link-more"
                                                to={isCoord ? "/queue" : "/assigned"}
                                            >
                                                Xem tất cả <ArrowUpRight size={14} />
                                            </Link>
                                        </div>
                                        <ErrorBox error={list.error} />
                                        {list.loading ? (
                                            <div className="sv-skeleton" style={{ height: 120 }} />
                                        ) : !tickets.length ? (
                                            <div className="sv-empty">
                                                <FolderOpen size={28} strokeWidth={1.5} />
                                                <span>Chưa có hồ sơ nào trong phạm vi hiện tại.</span>
                                            </div>
                                        ) : (
                                            <div className="sv-table-wrap">
                                                <table className="sv-table">
                                                    <thead>
                                                        <tr>
                                                            <th>Mã & Tiêu đề</th>
                                                            <th>Đơn vị / Phụ trách</th>
                                                            <th>Trạng thái</th>
                                                            <th>Hạn xử lý</th>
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
                                                                        {t.title || "Bản nháp"}
                                                                    </Link>
                                                                    <span className="sv-req-meta">
                                                                        {t.category?.name || "Chưa phân loại"} ·{" "}
                                                                        {t.student?.full_name}
                                                                    </span>
                                                                </td>
                                                                <td>
                                                                    <span className="sv-req-meta">
                                                                        {t.assigned_staff?.full_name ||
                                                                            (t.assigned_department?.name
                                                                                ? "Chung phòng ban · Cần nhận"
                                                                                : "Chờ phân công")}
                                                                    </span>
                                                                    {t.assigned_department?.name && (
                                                                        <div className="sv-req-meta">
                                                                            {t.assigned_department.name}
                                                                        </div>
                                                                    )}
                                                                </td>
                                                                <td>
                                                                    <span
                                                                        className={
                                                                            "sv-badge " +
                                                                            t.status.toLowerCase()
                                                                        }
                                                                    >
                                                                        {statusLabels[t.status] || t.status}
                                                                    </span>
                                                                </td>
                                                                <td>
                                                                    <span
                                                                        className="sv-req-meta"
                                                                        style={
                                                                            t.is_overdue
                                                                                ? { color: "var(--sv-danger)", fontWeight: 600 }
                                                                                : undefined
                                                                        }
                                                                    >
                                                                        {date(t.due_at)}
                                                                    </span>
                                                                    <div>
                                                                        <SlaBadge
                                                                            dueAt={t.due_at}
                                                                            status={t.status}
                                                                            isOverdue={t.is_overdue}
                                                                        />
                                                                    </div>
                                                                </td>
                                                                <td>
                                                                    <Link
                                                                        className="sv-btn-view"
                                                                        to={"/tickets/" + t.id}
                                                                    >
                                                                        Xử lý
                                                                    </Link>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        )}
                                    </section>
                                ) : (
                                    <section className="sv-panel">
                                        <div className="sv-panel-head">
                                            <h2>
                                                <PieChart size={18} color="var(--sv-primary)" />
                                                Phân bổ trạng thái toàn hệ thống
                                            </h2>
                                            <Link className="sv-link-more" to="/reports">
                                                Báo cáo chi tiết <ArrowUpRight size={14} />
                                            </Link>
                                        </div>
                                        <div className="status-breakdown">
                                            {Object.entries(r.by_status || {}).map(([s, n]) => (
                                                <div key={s}>
                                                    <span>{statusLabels[s] || s}</span>
                                                    <strong>{n}</strong>
                                                    <progress value={n} max={r.total_submitted || 1} />
                                                </div>
                                            ))}
                                        </div>
                                    </section>
                                )}
                                {isStaff && !isCoord && (
                                    <section className="sv-panel">
                                        <div className="sv-panel-head">
                                            <h2>
                                                <PieChart size={18} color="var(--sv-primary)" />
                                                Tiến độ công việc cá nhân
                                            </h2>
                                            <Link className="sv-link-more" to="/assigned">
                                                Chi tiết <ArrowUpRight size={14} />
                                            </Link>
                                        </div>
                                        <div className="status-breakdown">
                                            {[
                                                "ASSIGNED",
                                                "IN_PROGRESS",
                                                "WAITING_STUDENT",
                                                "RESOLVED",
                                                "CLOSED",
                                            ].map((s) => {
                                                const n = r.by_status?.[s] || 0;
                                                return (
                                                    <div key={s}>
                                                        <span>{statusLabels[s] || s}</span>
                                                        <strong>{n}</strong>
                                                        <progress value={n} max={r.total_submitted || 1} />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </section>
                                )}
                                {isCoord && (dir.data?.data.departments || []).length > 0 && (
                                    <section className="sv-panel">
                                        <div className="sv-panel-head">
                                            <h2>
                                                <BarChart3 size={18} color="var(--sv-primary)" />
                                                Tải xử lý theo Phòng ban
                                            </h2>
                                            <Link className="sv-link-more" to="/queue">
                                                Điều phối ngay <ArrowUpRight size={14} />
                                            </Link>
                                        </div>
                                        <div className="status-breakdown">
                                            {(dir.data?.data.departments || []).map((d) => {
                                                const openCount = d.open_count ?? 0;
                                                const overdueCount = d.overdue_count ?? 0;
                                                const maxOpen = Math.max(
                                                    1,
                                                    ...(dir.data?.data.departments || []).map(
                                                        (x) => x.open_count ?? 0,
                                                    ),
                                                );
                                                return (
                                                    <div key={d.id}>
                                                        <span>
                                                            {d.name}
                                                            {overdueCount > 0 && (
                                                                <small
                                                                    style={{
                                                                        color: "var(--sv-danger)",
                                                                        marginLeft: 8,
                                                                        fontWeight: 600,
                                                                    }}
                                                                >
                                                                    ({overdueCount} quá hạn)
                                                                </small>
                                                            )}
                                                        </span>
                                                        <strong>{openCount} đang mở</strong>
                                                        <progress value={openCount} max={maxOpen} />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </section>
                                )}
                            </div>

                            <div className="sv-col">
                                {/* Quick Actions */}
                                <section className="sv-panel">
                                    <div className="sv-panel-head">
                                        <h2>Thao tác nhanh</h2>
                                    </div>
                                    <div className="sv-quick-grid">
                                        {isCoord && (
                                            <Link className="sv-quick-btn" to="/queue">
                                                <Inbox size={17} color="var(--sv-primary)" />
                                                Hàng đợi tiếp nhận
                                            </Link>
                                        )}
                                        {isStaff && (
                                            <Link className="sv-quick-btn" to="/assigned">
                                                <CheckSquare size={17} color="var(--sv-primary)" />
                                                Việc được giao
                                            </Link>
                                        )}
                                        {isAdmin && (
                                            <>
                                                <Link className="sv-quick-btn" to="/admin/users">
                                                    <Settings size={17} color="var(--sv-primary)" />
                                                    Quản trị hệ thống
                                                </Link>
                                                <Link className="sv-quick-btn" to="/admin/audit-logs">
                                                    <ListChecks size={17} color="var(--sv-primary)" />
                                                    Nhật ký hoạt động
                                                </Link>
                                                <Link className="sv-quick-btn" to="/admin/settings">
                                                    <Clock size={17} color="var(--sv-primary)" />
                                                    Cấu hình SLA
                                                </Link>
                                            </>
                                        )}
                                        <Link className="sv-quick-btn" to="/reports">
                                            <BarChart3 size={17} color="var(--sv-primary)" />
                                            Báo cáo & Xuất Excel
                                        </Link>
                                        <Link className="sv-quick-btn" to="/notifications">
                                            <Bell size={17} color="var(--sv-primary)" />
                                            Xem thông báo
                                        </Link>
                                        <Link className="sv-quick-btn" to="/guide">
                                            <BookOpen size={17} color="var(--sv-primary)" />
                                            Hướng dẫn nghiệp vụ
                                        </Link>
                                    </div>
                                </section>

                                {/* Notification Center */}
                                <section className="sv-panel">
                                    <div className="sv-panel-head">
                                        <h2>
                                            <Bell size={18} color="var(--sv-primary)" />
                                            Thông báo gần đây
                                        </h2>
                                        <Link className="sv-link-more" to="/notifications">
                                            Tất cả <ArrowUpRight size={14} />
                                        </Link>
                                    </div>
                                    {notices.loading ? (
                                        <div className="sv-skeleton" style={{ height: 80 }} />
                                    ) : !(notices.data?.data || []).length ? (
                                        <div className="sv-empty">
                                            <Clock size={22} strokeWidth={1.5} />
                                            <span>Chưa có thông báo mới.</span>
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
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </section>
                            </div>
                        </div>
                    </>
                )
            )}
        </div>
    );
}
