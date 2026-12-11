import React from "react";
import { ApiError, errorText } from "../api";
import { Link } from "../router";
import type { Ticket } from "../types";
export const statusLabels: Record<string, string> = {
    DRAFT: "Bản nháp",
    SUBMITTED: "Đã gửi",
    ASSIGNED: "Đã phân công",
    IN_PROGRESS: "Đang xử lý",
    WAITING_STUDENT: "Chờ bổ sung",
    RESOLVED: "Đã trả lời",
    CLOSED: "Đã đóng",
    REJECTED: "Từ chối",
    CANCELLED: "Đã rút",
};
export const roleLabels: Record<string, string> = {
    STUDENT: "Sinh viên",
    STAFF: "Cán bộ",
    COORDINATOR: "Điều phối",
    ADMIN: "Quản trị",
};
export function date(value?: string | null): string {
    return value
        ? new Intl.DateTimeFormat("vi-VN", {
              dateStyle: "short",
              timeStyle: "short",
              timeZone: "Asia/Ho_Chi_Minh",
          }).format(new Date(value))
        : "—";
}
export function Badge({ status }: { status: string }) {
    return (
        <span className={"badge " + status.toLowerCase()}>
            {statusLabels[status] || status}
        </span>
    );
}
export function ErrorBox({ error }: { error: unknown }) {
    if (!error) return null;
    return (
        <div className="alert error" role="alert">
            <strong>
                {error instanceof ApiError && error.status
                    ? error.status + " · "
                    : ""}
                {errorText(error)}
            </strong>
            {error instanceof ApiError &&
                Object.entries(error.errors).map(([field, messages]) => (
                    <p key={field} data-field={field}>
                        {(
                            {
                                title: "Tiêu đề",
                                description: "Nội dung",
                                category_id: "Danh mục",
                                body: "Nội dung trao đổi",
                                reason: "Lý do",
                                file: "Tệp",
                                staff_id: "Cán bộ",
                                password: "Mật khẩu",
                                roles: "Vai trò",
                                email: "Email",
                                version: "Phiên bản",
                                is_active: "Trạng thái",
                            } as Record<string, string>
                        )[field] || field}
                        : {messages.join(" ")}
                    </p>
                ))}
        </div>
    );
}
export function Loading() {
    return (
        <div className="empty" role="status">
            <span className="spinner" />
            Đang tải dữ liệu…
        </div>
    );
}
export function Empty({
    text = "Chưa có dữ liệu phù hợp.",
}: {
    text?: string;
}) {
    return <div className="empty">{text}</div>;
}
export function PageHead({
    title,
    subtitle,
    children,
}: {
    title: string;
    subtitle?: string;
    children?: React.ReactNode;
}) {
    return (
        <div className="page-head">
            <div>
                <p className="eyebrow">STUDENT VOICE / KHÔNG GIAN LÀM VIỆC</p>
                <h1>{title}</h1>
                {subtitle && <p className="muted">{subtitle}</p>}
            </div>
            <div className="actions">{children}</div>
        </div>
    );
}
export function Pager({
    meta,
    change,
}: {
    meta: { current_page: number; last_page: number; total: number };
    change: (page: number) => void;
}) {
    return (
        <div className="pager">
            <span>
                {meta.total} kết quả · Trang {meta.current_page}/
                {meta.last_page}
            </span>
            <div className="actions">
                <button
                    className="secondary"
                    disabled={meta.current_page <= 1}
                    onClick={() => change(meta.current_page - 1)}
                >
                    ← Trước
                </button>
                <button
                    className="secondary"
                    disabled={meta.current_page >= meta.last_page}
                    onClick={() => change(meta.current_page + 1)}
                >
                    Sau →
                </button>
            </div>
        </div>
    );
}
export function SlaBadge({
    dueAt,
    status,
    isOverdue,
}: {
    dueAt?: string | null;
    status?: string;
    isOverdue?: boolean;
}) {
    if (!dueAt) return null;
    if (["RESOLVED", "CLOSED", "REJECTED", "CANCELLED"].includes(status || "")) {
        return <small>{date(dueAt)}</small>;
    }
    const diffMs = new Date(dueAt).getTime() - Date.now();
    const absHours = Math.floor(Math.abs(diffMs) / 3600000);
    const absDays = Math.floor(absHours / 24);
    if (diffMs < 0 || isOverdue) {
        const label = absDays >= 1 ? `Quá hạn ${absDays} ngày` : `Quá hạn ${Math.max(1, absHours)}h`;
        return (
            <span className="sv-badge rejected" style={{ marginTop: 3 }}>
                🔥 {label}
            </span>
        );
    }
    if (absHours < 12) {
        return (
            <span className="sv-badge waiting_student" style={{ marginTop: 3 }}>
                ⏱ Còn {Math.max(1, absHours)}h
            </span>
        );
    }
    const label = absDays >= 1 ? `Còn ${absDays} ngày` : `Còn ${absHours}h`;
    return (
        <small style={{ color: "var(--sv-primary, #0f766e)", fontWeight: 600 }}>
            ⏱ {label}
        </small>
    );
}
export function TicketTable({
    tickets,
    selectedIds,
    onToggleSelect,
    onToggleAll,
    onAutoAssign,
    autoAssigningId,
    onStartTicket,
    startingId,
}: {
    tickets: Ticket[];
    selectedIds?: number[];
    onToggleSelect?: (id: number) => void;
    onToggleAll?: (checked: boolean) => void;
    onAutoAssign?: (id: number) => void;
    autoAssigningId?: number | null;
    onStartTicket?: (t: Ticket) => void;
    startingId?: number | null;
}) {
    if (!tickets.length) return <Empty />;
    const selectable = Boolean(onToggleSelect);
    const allSelected =
        selectable &&
        tickets.length > 0 &&
        tickets.every((t) => selectedIds?.includes(t.id));
    return (
        <div className="table-wrap">
            <table>
                <thead>
                    <tr>
                        {selectable && (
                            <th style={{ width: 38, textAlign: "center" }}>
                                <input
                                    type="checkbox"
                                    aria-label="Chọn tất cả"
                                    checked={allSelected}
                                    onChange={(e) =>
                                        onToggleAll?.(e.target.checked)
                                    }
                                />
                            </th>
                        )}
                        <th>Hồ sơ</th>
                        <th>Trạng thái</th>
                        <th>Người phụ trách</th>
                        <th>Hạn xử lý</th>
                        {(onAutoAssign || onStartTicket) && <th>Thao tác nhanh</th>}
                    </tr>
                </thead>
                <tbody>
                    {tickets.map((t) => (
                        <tr key={t.id}>
                            {selectable && (
                                <td style={{ textAlign: "center" }}>
                                    <input
                                        type="checkbox"
                                        aria-label={`Chọn hồ sơ ${t.code || t.id}`}
                                        checked={Boolean(
                                            selectedIds?.includes(t.id),
                                        )}
                                        onChange={() => onToggleSelect?.(t.id)}
                                    />
                                </td>
                            )}
                            <td>
                                <Link
                                    className="ticket-title"
                                    to={"/tickets/" + t.id}
                                >
                                    {t.title || "Bản nháp chưa đặt tên"}
                                </Link>
                                <small>
                                    {t.code || "NHÁP #" + t.id} ·{" "}
                                    {t.type === "FEEDBACK"
                                        ? "Phản ánh"
                                        : "Kiến nghị"}{" "}
                                    · {t.category?.name || "Chưa phân loại"}
                                </small>
                                {(t.priority === "URGENT" ||
                                    t.priority === "HIGH" ||
                                    t.is_waiting_long ||
                                    !!t.is_spam) && (
                                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                                        {t.priority === "URGENT" && (
                                            <span className="sv-badge rejected">Khẩn cấp</span>
                                        )}
                                        {t.priority === "HIGH" && (
                                            <span className="sv-badge waiting_student">Ưu tiên cao</span>
                                        )}
                                        {t.is_waiting_long && (
                                            <span className="sv-badge waiting_student">Chờ &gt; 24h</span>
                                        )}
                                        {!!t.is_spam && (
                                            <span className="sv-badge rejected">Nghi trùng / Spam</span>
                                        )}
                                    </div>
                                )}
                            </td>
                            <td>
                                <Badge status={t.status} />
                            </td>
                            <td>
                                {t.assigned_staff?.full_name ||
                                    (t.assigned_department?.name
                                        ? "Chung phòng ban · Cần nhận"
                                        : "Chờ phân công")}
                                <small>{t.assigned_department?.name}</small>
                            </td>
                            <td className={t.is_overdue ? "overdue" : ""}>
                                {date(t.due_at)}
                                <div style={{ marginTop: 2 }}>
                                    <SlaBadge
                                        dueAt={t.due_at}
                                        status={t.status}
                                        isOverdue={t.is_overdue}
                                    />
                                </div>
                            </td>
                            {onAutoAssign && (
                                <td>
                                    {t.status === "SUBMITTED" ? (
                                        <button
                                            type="button"
                                            className="secondary"
                                            style={{
                                                padding: "6px 10px",
                                                fontSize: 12,
                                                whiteSpace: "nowrap",
                                            }}
                                            disabled={autoAssigningId === t.id}
                                            onClick={() => onAutoAssign(t.id)}
                                        >
                                            {autoAssigningId === t.id
                                                ? "Đang phân công…"
                                                : "✨ AI Phân công"}
                                        </button>
                                    ) : (
                                        <span className="muted" style={{ fontSize: 12 }}>
                                            Đã điều phối
                                        </span>
                                    )}
                                </td>
                            )}
                            {onStartTicket && (
                                <td>
                                    {t.status === "ASSIGNED" ? (
                                        <button
                                            type="button"
                                            className="primary"
                                            style={{
                                                padding: "6px 10px",
                                                fontSize: 12,
                                                whiteSpace: "nowrap",
                                            }}
                                            disabled={startingId === t.id}
                                            onClick={() => onStartTicket(t)}
                                        >
                                            {startingId === t.id
                                                ? "Đang nhận…"
                                                : "▶ Bắt đầu xử lý"}
                                        </button>
                                    ) : (
                                        <Link
                                            to={"/tickets/" + t.id}
                                            className="sv-btn-view"
                                        >
                                            Chi tiết
                                        </Link>
                                    )}
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
