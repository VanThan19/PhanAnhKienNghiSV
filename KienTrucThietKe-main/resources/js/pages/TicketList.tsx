import React, { useState } from "react";
import { api, queryString } from "../api";
import { Link } from "../router";
import { useData } from "../hooks/useData";
import {
    ErrorBox,
    Loading,
    PageHead,
    Pager,
    SlaBadge,
    TicketTable,
    statusLabels,
} from "../components/UI";
import type { Directory, Pagination, Ticket, User } from "../types";
export function TicketList({
    user,
    directory,
    view,
}: {
    user: User;
    directory: Directory;
    view: "mine" | "queue" | "assigned";
}) {
    const initial = new URLSearchParams(location.search);
    const [filters, setFilters] = useState({
        search: initial.get("search") || "",
        status:
            initial.get("status") ?? (view === "queue" ? "SUBMITTED" : ""),
        type: initial.get("type") || "",
        category_id: initial.get("category_id") || "",
        faculty: initial.get("faculty") || "",
        quick_filter: initial.get("quick_filter") || "",
        date_from: initial.get("date_from") || "",
        date_to: initial.get("date_to") || "",
        sort:
            initial.get("sort") ||
            (view === "queue"
                ? "submitted_at"
                : view === "assigned"
                  ? "due_at"
                  : "updated_at"),
        direction:
            initial.get("direction") ||
            (view === "queue" || view === "assigned" ? "asc" : "desc"),
        page: Number(initial.get("page")) || 1,
    });
    const [search, setSearch] = useState(filters.search);
    const [selectedIds, setSelectedIds] = useState<number[]>([]);
    const [bulkDept, setBulkDept] = useState<string>(
        String(directory.departments[0]?.id || ""),
    );
    const [bulkStaff, setBulkStaff] = useState<string>("");
    const [bulkLoading, setBulkLoading] = useState(false);
    const [bulkMsg, setBulkMsg] = useState("");
    const [bulkErr, setBulkErr] = useState("");
    const [autoAssigningId, setAutoAssigningId] = useState<number | null>(null);
    const [startingId, setStartingId] = useState<number | null>(null);
    const [displayMode, setDisplayMode] = useState<"table" | "kanban">("table");
    const perPage = view === "assigned" && displayMode === "kanban" ? 50 : 15;
    const url = "/tickets?" + queryString({ ...filters, view, per_page: perPage });
    const { data, error, loading, reload } = useData<Pagination<Ticket>>(url);
    function change(changes: Partial<typeof filters>) {
        const next = { ...filters, page: 1, ...changes };
        setFilters(next);
        setSelectedIds([]);
        history.replaceState(
            {},
            "",
            location.pathname + "?" + queryString(next),
        );
    }
    function toggleSelect(id: number) {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
        );
    }
    function toggleAll(checked: boolean) {
        if (!checked || !data?.data) {
            setSelectedIds([]);
            return;
        }
        setSelectedIds(data.data.map((t) => t.id));
    }
    async function handleBulkAssign() {
        if (!selectedIds.length || !bulkDept) return;
        setBulkLoading(true);
        setBulkErr("");
        setBulkMsg("");
        try {
            const res = await api<{ message: string }>(
                "/tickets/bulk-assign",
                "POST",
                {
                    ticket_ids: selectedIds,
                    department_id: Number(bulkDept),
                    staff_id: bulkStaff ? Number(bulkStaff) : null,
                },
            );
            setBulkMsg(res.message);
            setSelectedIds([]);
            reload();
        } catch (e) {
            setBulkErr(
                e instanceof Error ? e.message : "Phân công hàng loạt thất bại.",
            );
        } finally {
            setBulkLoading(false);
        }
    }
    async function handleAutoAssign(ticketId: number) {
        setAutoAssigningId(ticketId);
        setBulkErr("");
        setBulkMsg("");
        try {
            const res = await api<{ message: string }>(
                `/tickets/${ticketId}/auto-assign`,
                "POST",
            );
            setBulkMsg(res.message);
            setSelectedIds((prev) => prev.filter((x) => x !== ticketId));
            reload();
        } catch (e) {
            setBulkErr(
                e instanceof Error ? e.message : "Không thể tự động phân công.",
            );
        } finally {
            setAutoAssigningId(null);
        }
    }
    async function handleStartTicket(t: Ticket) {
        setStartingId(t.id);
        setBulkErr("");
        setBulkMsg("");
        try {
            await api(`/tickets/${t.id}/start`, "POST", {
                version: t.version,
            });
            setBulkMsg(`Đã tiếp nhận xử lý hồ sơ ${t.code || "#" + t.id}.`);
            reload();
        } catch (e) {
            setBulkErr(
                e instanceof Error ? e.message : "Không thể bắt đầu xử lý.",
            );
        } finally {
            setStartingId(null);
        }
    }
    async function handleBulkAutoAssign(ids?: number[]) {
        setBulkLoading(true);
        setBulkErr("");
        setBulkMsg("");
        try {
            const res = await api<{ message: string }>(
                "/tickets/bulk-auto-assign",
                "POST",
                { ticket_ids: ids ?? [] },
            );
            setBulkMsg(res.message);
            setSelectedIds([]);
            reload();
        } catch (e) {
            setBulkErr(
                e instanceof Error
                    ? e.message
                    : "AI phân công hàng loạt thất bại.",
            );
        } finally {
            setBulkLoading(false);
        }
    }
    return (
        <>
            <PageHead
                title={
                    {
                        mine: "Yêu cầu của tôi",
                        queue: "Hàng đợi tiếp nhận",
                        assigned: "Công việc được giao",
                    }[view]
                }
                subtitle="Tìm kiếm, lọc và theo dõi hồ sơ được lưu trong hệ thống."
            >
                {user.roles.includes("STUDENT") && (
                    <Link to="/tickets/new" className="primary">
                        ＋ Tạo hồ sơ
                    </Link>
                )}
                {view === "queue" && (
                    <button
                        type="button"
                        className="primary"
                        style={{
                            background:
                                "linear-gradient(135deg, #0f766e, #0ea5e9)",
                            borderColor: "transparent",
                        }}
                        disabled={bulkLoading}
                        onClick={() => handleBulkAutoAssign()}
                    >
                        {bulkLoading
                            ? "Đang AI phân công…"
                            : "✨ AI Phân công tất cả chờ tiếp nhận"}
                    </button>
                )}
            </PageHead>
            <section className="card">
                {view === "queue" && (
                    <nav className="tabs" aria-label="Lọc nhanh hàng đợi" style={{ marginBottom: 14 }}>
                        {[
                            { code: "SUBMITTED", label: "Chờ tiếp nhận" },
                            { code: "ASSIGNED", label: "Đã phân công" },
                            { code: "IN_PROGRESS", label: "Đang xử lý" },
                            { code: "WAITING_STUDENT", label: "Chờ bổ sung" },
                            { code: "", label: "Tất cả hồ sơ" },
                        ].map((tab) => (
                            <button
                                key={tab.code || "all"}
                                type="button"
                                className={filters.status === tab.code ? "active" : ""}
                                style={{
                                    background: "transparent",
                                    border: "none",
                                    borderBottom:
                                        filters.status === tab.code
                                            ? "2px solid var(--sv-primary)"
                                            : "2px solid transparent",
                                    color:
                                        filters.status === tab.code
                                            ? "var(--sv-primary)"
                                            : "var(--sv-text-muted)",
                                    fontWeight: filters.status === tab.code ? 600 : 500,
                                    padding: "8px 12px",
                                    cursor: "pointer",
                                    minHeight: "unset",
                                }}
                                onClick={() => change({ status: tab.code })}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </nav>
                )}
                {view === "queue" && (
                    <div
                        style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 8,
                            marginBottom: 14,
                            alignItems: "center",
                        }}
                    >
                        <span className="muted" style={{ fontSize: 12 }}>
                            Lọc nhanh VIP:
                        </span>
                        {[
                            { code: "", label: "Tất cả" },
                            { code: "urgent", label: "🚨 Khẩn cấp / Quá hạn" },
                            { code: "waiting_long", label: "⏳ Chờ > 24h" },
                            { code: "spam", label: "♻️ Nghi trùng / Spam" },
                        ].map((chip) => {
                            const active = filters.quick_filter === chip.code;
                            return (
                                <button
                                    key={chip.code || "all-vip"}
                                    type="button"
                                    className={active ? "primary" : "secondary"}
                                    style={{
                                        padding: "5px 11px",
                                        fontSize: 12,
                                        borderRadius: 999,
                                    }}
                                    onClick={() =>
                                        change({
                                            quick_filter: chip.code,
                                            status:
                                                chip.code === "urgent" ||
                                                chip.code === "spam"
                                                    ? ""
                                                    : chip.code === "waiting_long"
                                                      ? "SUBMITTED"
                                                      : filters.status,
                                        })
                                    }
                                >
                                    {chip.label}
                                </button>
                            );
                        })}
                    </div>
                )}
                {view === "assigned" && (
                    <>
                        <nav className="tabs" aria-label="Trạng thái công việc" style={{ marginBottom: 10 }}>
                            {[
                                { code: "", label: "Tất cả việc" },
                                { code: "ASSIGNED", label: "Chờ bắt đầu" },
                                { code: "IN_PROGRESS", label: "Đang xử lý" },
                                { code: "WAITING_STUDENT", label: "Chờ SV bổ sung" },
                                { code: "RESOLVED", label: "Đã trả lời" },
                            ].map((tab) => (
                                <button
                                    key={tab.code || "all-staff"}
                                    type="button"
                                    className={filters.status === tab.code ? "active" : ""}
                                    style={{
                                        background: "transparent",
                                        border: "none",
                                        borderBottom:
                                            filters.status === tab.code
                                                ? "2px solid var(--sv-primary)"
                                                : "2px solid transparent",
                                        color:
                                            filters.status === tab.code
                                                ? "var(--sv-primary)"
                                                : "var(--sv-text-muted)",
                                        fontWeight: filters.status === tab.code ? 600 : 500,
                                        padding: "8px 12px",
                                        cursor: "pointer",
                                        minHeight: "unset",
                                    }}
                                    onClick={() => change({ status: tab.code })}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </nav>
                        <div
                            style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: 8,
                                marginBottom: 14,
                                alignItems: "center",
                            }}
                        >
                            <span className="muted" style={{ fontSize: 12 }}>
                                Ưu tiên:
                            </span>
                            {[
                                { code: "", label: "Tất cả" },
                                { code: "due_soon", label: "⏰ Sắp hết hạn (< 12h)" },
                                { code: "urgent", label: "🚨 Khẩn cấp / Quá hạn" },
                            ].map((chip) => {
                                const active = filters.quick_filter === chip.code;
                                return (
                                    <button
                                        key={chip.code || "all-staff-vip"}
                                        type="button"
                                        className={active ? "primary" : "secondary"}
                                        style={{
                                            padding: "5px 11px",
                                            fontSize: 12,
                                            borderRadius: 999,
                                        }}
                                        onClick={() =>
                                            change({ quick_filter: chip.code })
                                        }
                                    >
                                        {chip.label}
                                    </button>
                                );
                            })}
                        </div>
                    </>
                )}
                <form
                    className="filters"
                    onSubmit={(e: React.FormEvent) => {
                        e.preventDefault();
                        change({ search });
                    }}
                >
                    <label className="search-field">
                        Tìm hồ sơ
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Nhập mã hoặc tiêu đề…"
                        />
                    </label>
                    <button className="secondary">Tìm kiếm</button>
                    <label>
                        Trạng thái
                        <select
                            aria-label="Trạng thái"
                            value={filters.status}
                            onChange={(e) => change({ status: e.target.value })}
                        >
                            <option value="">Tất cả trạng thái</option>
                            {Object.entries(statusLabels)
                                .filter(
                                    ([s]) => view === "mine" || s !== "DRAFT",
                                )
                                .map(([s, l]) => (
                                    <option key={s} value={s}>
                                        {l}
                                    </option>
                                ))}
                        </select>
                    </label>
                    <label>
                        Loại
                        <select
                            aria-label="Loại"
                            value={filters.type}
                            onChange={(e) => change({ type: e.target.value })}
                        >
                            <option value="">Tất cả loại</option>
                            <option value="FEEDBACK">Phản ánh</option>
                            <option value="PROPOSAL">Kiến nghị</option>
                        </select>
                    </label>
                    <label>
                        Danh mục
                        <select
                            aria-label="Danh mục"
                            value={filters.category_id}
                            onChange={(e) =>
                                change({ category_id: e.target.value })
                            }
                        >
                            <option value="">Tất cả danh mục</option>
                            {directory.categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    {view === "queue" && (
                        <label>
                            Khoa / Viện
                            <input
                                value={filters.faculty}
                                onChange={(e) =>
                                    change({ faculty: e.target.value })
                                }
                                placeholder="VD: CNTT"
                            />
                        </label>
                    )}
                    <label>
                        Từ ngày
                        <input
                            type="date"
                            value={filters.date_from}
                            onChange={(e) =>
                                change({ date_from: e.target.value })
                            }
                        />
                    </label>
                    <label>
                        Đến ngày
                        <input
                            type="date"
                            value={filters.date_to}
                            onChange={(e) =>
                                change({ date_to: e.target.value })
                            }
                        />
                    </label>
                    <label>
                        Sắp xếp
                        <select
                            value={filters.sort}
                            onChange={(e) => change({ sort: e.target.value })}
                        >
                            <option value="due_at">Hạn xử lý</option>
                            <option value="priority">Mức ưu tiên</option>
                            <option value="submitted_at">Ngày gửi</option>
                            <option value="updated_at">Cập nhật</option>
                            <option value="created_at">Ngày tạo</option>
                            <option value="status">Trạng thái</option>
                        </select>
                    </label>
                    <label>
                        Chiều
                        <select
                            value={filters.direction}
                            onChange={(e) =>
                                change({ direction: e.target.value })
                            }
                        >
                            <option value="desc">Giảm dần</option>
                            <option value="asc">Tăng dần</option>
                        </select>
                    </label>
                </form>
                <ErrorBox error={error} />
                {bulkErr && (
                    <div className="alert error" role="alert">
                        <strong>{bulkErr}</strong>
                    </div>
                )}
                {bulkMsg && (
                    <div className="alert success" role="status">
                        <strong>{bulkMsg}</strong>
                    </div>
                )}
                {view === "queue" && selectedIds.length > 0 && (
                    <div
                        className="panel"
                        style={{
                            marginBottom: 14,
                            padding: "12px 16px",
                            background: "var(--sv-primary-soft, #f0fdfa)",
                            borderColor: "var(--sv-primary, #0f766e)",
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 10,
                            alignItems: "center",
                            justifyContent: "space-between",
                        }}
                    >
                        <strong>
                            Đã chọn {selectedIds.length} hồ sơ để phân công hàng loạt
                        </strong>
                        <div
                            style={{
                                display: "flex",
                                flexWrap: "wrap",
                                gap: 8,
                                alignItems: "center",
                            }}
                        >
                            <select
                                aria-label="Chọn phòng ban phân công"
                                value={bulkDept}
                                onChange={(e) => {
                                    setBulkDept(e.target.value);
                                    setBulkStaff("");
                                }}
                            >
                                {directory.departments.map((d) => (
                                    <option key={d.id} value={d.id}>
                                        {d.name}
                                    </option>
                                ))}
                            </select>
                            <select
                                aria-label="Chọn cán bộ phụ trách"
                                value={bulkStaff}
                                onChange={(e) => setBulkStaff(e.target.value)}
                            >
                                <option value="">— Giao chung phòng ban —</option>
                                {directory.staff
                                    .filter(
                                        (s) =>
                                            String(s.department_id) === bulkDept,
                                    )
                                    .map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.full_name} ({s.open_count ?? 0} việc)
                                        </option>
                                    ))}
                            </select>
                            <button
                                type="button"
                                className="primary"
                                disabled={bulkLoading || !bulkDept}
                                onClick={handleBulkAssign}
                            >
                                {bulkLoading
                                    ? "Đang xử lý…"
                                    : `Phân công ${selectedIds.length} hồ sơ`}
                            </button>
                            <button
                                type="button"
                                className="secondary"
                                disabled={bulkLoading}
                                onClick={() => handleBulkAutoAssign(selectedIds)}
                            >
                                ✨ AI Tự động chia
                            </button>
                            <button
                                type="button"
                                className="secondary"
                                onClick={() => setSelectedIds([])}
                            >
                                Bỏ chọn
                            </button>
                        </div>
                    </div>
                )}
                <div className="section-head">
                    <p className="muted">
                        {data?.meta.total ?? "…"} hồ sơ phù hợp
                    </p>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        {view === "assigned" && (
                            <div style={{ display: "flex", gap: 4 }}>
                                <button
                                    type="button"
                                    className={displayMode === "table" ? "primary" : "secondary"}
                                    style={{ padding: "5px 10px", fontSize: 12, minHeight: "unset" }}
                                    onClick={() => setDisplayMode("table")}
                                >
                                    📋 Bảng
                                </button>
                                <button
                                    type="button"
                                    className={displayMode === "kanban" ? "primary" : "secondary"}
                                    style={{ padding: "5px 10px", fontSize: 12, minHeight: "unset" }}
                                    onClick={() => {
                                        setDisplayMode("kanban");
                                        if (filters.status) change({ status: "" });
                                    }}
                                >
                                    🗂 Kanban 4 cột
                                </button>
                            </div>
                        )}
                        <button className="text-button" onClick={reload}>
                            ↻ Tải lại
                        </button>
                    </div>
                </div>
                {loading ? (
                    <Loading />
                ) : (
                    data &&
                    (view === "assigned" && displayMode === "kanban" ? (
                        <div
                            style={{
                                display: "grid",
                                gridTemplateColumns: "repeat(auto-fit, minmax(235px, 1fr))",
                                gap: 12,
                                alignItems: "start",
                            }}
                        >
                            {[
                                { code: "ASSIGNED", title: "Chờ bắt đầu" },
                                { code: "IN_PROGRESS", title: "Đang xử lý" },
                                { code: "WAITING_STUDENT", title: "Chờ SV bổ sung" },
                                { code: "RESOLVED", title: "Đã trả lời" },
                            ].map((col) => {
                                const colTickets = data.data.filter(
                                    (t) => t.status === col.code,
                                );
                                return (
                                    <div
                                        key={col.code}
                                        style={{
                                            background: "var(--sv-surface-subtle, #f8fafc)",
                                            border: "1px solid var(--sv-border, #e2e8f0)",
                                            borderRadius: 12,
                                            padding: 10,
                                            minHeight: 220,
                                        }}
                                    >
                                        <div
                                            style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center",
                                                marginBottom: 10,
                                                paddingBottom: 6,
                                                borderBottom: "1px solid var(--sv-border, #e2e8f0)",
                                            }}
                                        >
                                            <strong style={{ fontSize: 13 }}>{col.title}</strong>
                                            <span className="sv-badge assigned">{colTickets.length}</span>
                                        </div>
                                        <div style={{ display: "grid", gap: 8 }}>
                                            {!colTickets.length ? (
                                                <p className="muted" style={{ fontSize: 12, margin: "8px 0" }}>
                                                    Không có hồ sơ.
                                                </p>
                                            ) : (
                                                colTickets.map((t) => (
                                                    <article
                                                        key={t.id}
                                                        style={{
                                                            background: "var(--sv-surface, #ffffff)",
                                                            border: "1px solid var(--sv-border, #e2e8f0)",
                                                            borderRadius: 10,
                                                            padding: 10,
                                                            display: "grid",
                                                            gap: 6,
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                display: "flex",
                                                                justifyContent: "space-between",
                                                                gap: 6,
                                                                alignItems: "center",
                                                            }}
                                                        >
                                                            <small className="muted" style={{ fontWeight: 600 }}>
                                                                {t.code || `#${t.id}`}
                                                            </small>
                                                            {t.priority === "URGENT" && (
                                                                <span className="sv-badge rejected">Khẩn cấp</span>
                                                            )}
                                                            {t.priority === "HIGH" && (
                                                                <span className="sv-badge waiting_student">Cao</span>
                                                            )}
                                                        </div>
                                                        <Link
                                                            to={"/tickets/" + t.id}
                                                            style={{
                                                                fontWeight: 600,
                                                                fontSize: 13,
                                                                lineHeight: 1.35,
                                                                color: "inherit",
                                                                textDecoration: "none",
                                                            }}
                                                        >
                                                            {t.title}
                                                        </Link>
                                                        <small className="muted">
                                                            {t.student?.full_name || "Sinh viên"} ·{" "}
                                                            {t.assigned_staff?.full_name ||
                                                                "Chung phòng ban"}
                                                        </small>
                                                        <div>
                                                            <SlaBadge
                                                                dueAt={t.due_at}
                                                                status={t.status}
                                                                isOverdue={t.is_overdue}
                                                            />
                                                        </div>
                                                        <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
                                                            {t.status === "ASSIGNED" && (
                                                                <button
                                                                    type="button"
                                                                    className="primary"
                                                                    style={{
                                                                        padding: "5px 9px",
                                                                        fontSize: 12,
                                                                        minHeight: "unset",
                                                                        flex: 1,
                                                                    }}
                                                                    disabled={startingId === t.id}
                                                                    onClick={() => handleStartTicket(t)}
                                                                >
                                                                    {startingId === t.id
                                                                        ? "Đang nhận…"
                                                                        : "▶ Bắt đầu"}
                                                                </button>
                                                            )}
                                                            <Link
                                                                to={"/tickets/" + t.id}
                                                                className="sv-btn-view"
                                                                style={{ fontSize: 12 }}
                                                            >
                                                                Chi tiết
                                                            </Link>
                                                        </div>
                                                    </article>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <>
                            <TicketTable
                                tickets={data.data}
                                selectedIds={
                                    view === "queue" ? selectedIds : undefined
                                }
                                onToggleSelect={
                                    view === "queue" ? toggleSelect : undefined
                                }
                                onToggleAll={
                                    view === "queue" ? toggleAll : undefined
                                }
                                onAutoAssign={
                                    view === "queue"
                                        ? handleAutoAssign
                                        : undefined
                                }
                                autoAssigningId={autoAssigningId}
                                onStartTicket={
                                    view === "assigned"
                                        ? handleStartTicket
                                        : undefined
                                }
                                startingId={startingId}
                            />
                            <Pager
                                meta={data.meta}
                                change={(page) => change({ page })}
                            />
                        </>
                    ))
                )}
            </section>
        </>
    );
}
