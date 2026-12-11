import React, { useEffect, useRef, useState } from "react";
import {
    BarChart3,
    Bell,
    BookOpen,
    CheckSquare,
    FilePlus2,
    FileText,
    Flame,
    Inbox,
    LayoutDashboard,
    Search,
    Settings,
    Star,
    User as UserIcon,
} from "lucide-react";
import { api } from "../api";
import { navigate } from "../router";
import type { Pagination, Ticket, User } from "../types";

export function CommandPalette({
    user,
    open,
    onClose,
}: {
    user: User;
    open: boolean;
    onClose: () => void;
}) {
    const [query, setQuery] = useState("");
    const [tickets, setTickets] = useState<Ticket[]>([]);
    const [activeIdx, setActiveIdx] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);

    const isStudent = user.roles.includes("STUDENT");
    const isCoord = user.roles.includes("COORDINATOR");
    const isStaff = user.roles.includes("STAFF");
    const isAdmin = user.roles.includes("ADMIN");
    const canSearchTickets = isStudent || isCoord || isStaff;

    const staticActions = [
        { label: "Tổng quan không gian làm việc", to: "/", icon: LayoutDashboard },
        ...(isStudent
            ? [
                  { label: "Tạo phản ánh / kiến nghị mới", to: "/tickets/new", icon: FilePlus2 },
                  { label: "Danh sách yêu cầu của tôi", to: "/tickets", icon: FileText },
                  { label: "Kiến nghị cộng đồng & Ủng hộ", to: "/community", icon: Flame },
                  { label: "Trung tâm Đánh giá hài lòng", to: "/ratings", icon: Star },
              ]
            : []),
        ...(isCoord
            ? [
                  { label: "Hàng đợi tiếp nhận hồ sơ", to: "/queue", icon: Inbox },
                  {
                      label: "Hàng đợi khẩn cấp / Quá hạn",
                      to: "/queue?quick_filter=urgent&status=",
                      icon: Flame,
                  },
                  {
                      label: "Hồ sơ chờ tiếp nhận > 24h",
                      to: "/queue?quick_filter=waiting_long&status=SUBMITTED",
                      icon: Inbox,
                  },
              ]
            : []),
        ...(isStaff
            ? [{ label: "Công việc được giao", to: "/assigned", icon: CheckSquare }]
            : []),
        ...(isCoord || isStaff || isAdmin
            ? [{ label: "Báo cáo & Thống kê", to: "/reports", icon: BarChart3 }]
            : []),
        ...(isAdmin
            ? [
                  { label: "Quản trị người dùng & Vai trò", to: "/admin/users", icon: Settings },
                  { label: "Quản lý danh mục & Hạn SLA", to: "/admin/categories", icon: Settings },
                  { label: "Nhật ký kiểm toán hệ thống", to: "/admin/audit-logs", icon: Settings },
              ]
            : []),
        { label: "Trung tâm thông báo", to: "/notifications", icon: Bell },
        { label: "Hướng dẫn sử dụng", to: "/guide", icon: BookOpen },
        { label: "Tài khoản cá nhân & Đổi mật khẩu", to: "/account", icon: UserIcon },
    ];

    const ticketView = isCoord ? "queue" : isStaff ? "assigned" : "mine";

    useEffect(() => {
        if (open) {
            setQuery("");
            setActiveIdx(0);
            setTimeout(() => inputRef.current?.focus(), 20);
            if (canSearchTickets) {
                api<Pagination<Ticket>>(
                    `/tickets?view=${ticketView}&per_page=8&sort=updated_at&direction=desc`,
                )
                    .then((r) => setTickets(r.data || []))
                    .catch(() => {});
            }
        }
    }, [open, canSearchTickets, ticketView]);

    useEffect(() => {
        if (!open || !canSearchTickets) return;
        const timer = setTimeout(() => {
            const q = encodeURIComponent(query.trim());
            api<Pagination<Ticket>>(
                `/tickets?view=${ticketView}&per_page=8&search=${q}&sort=updated_at&direction=desc`,
            )
                .then((r) => setTickets(r.data || []))
                .catch(() => {});
        }, 180);
        return () => clearTimeout(timer);
    }, [query, open, canSearchTickets, ticketView]);

    if (!open) return null;

    const norm = (s: string) =>
        s
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/đ/g, "d")
            .replace(/Đ/g, "D")
            .toLowerCase();
    const qLower = norm(query.trim());
    const filteredActions = staticActions.filter((a) =>
        norm(a.label).includes(qLower),
    );
    const allItems = [
        ...filteredActions.map((a) => ({
            key: "nav-" + a.to,
            label: a.label,
            meta: "Điều hướng",
            to: a.to,
            icon: a.icon,
        })),
        ...(canSearchTickets
            ? tickets.map((t) => ({
                  key: "ticket-" + t.id,
                  label: `${t.code || "NHÁP #" + t.id} · ${t.title || "Chưa đặt tên"}`,
                  meta: t.status,
                  to: "/tickets/" + t.id,
                  icon: FileText,
              }))
            : []),
    ];

    function go(to: string) {
        onClose();
        navigate(to);
    }

    function handleKeyDown(e: React.KeyboardEvent) {
        if (e.key === "Escape") {
            onClose();
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIdx((i) => Math.min(i + 1, Math.max(0, allItems.length - 1)));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIdx((i) => Math.max(i - 1, 0));
        } else if (e.key === "Enter" && allItems[activeIdx]) {
            e.preventDefault();
            go(allItems[activeIdx].to);
        }
    }

    return (
        <div
            className="sv-cmd-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Tìm kiếm nhanh"
            onClick={onClose}
        >
            <div
                className="sv-cmd-modal"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={handleKeyDown}
            >
                <div className="sv-cmd-input-row">
                    <Search size={17} color="var(--sv-text-muted)" />
                    <input
                        ref={inputRef}
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setActiveIdx(0);
                        }}
                        placeholder="Tìm mã hồ sơ, tiêu đề hoặc chuyển trang nhanh…"
                    />
                    <span className="sv-kbd">ESC</span>
                </div>
                <div className="sv-cmd-list">
                    {filteredActions.length > 0 && (
                        <div className="sv-cmd-group">Lối tắt nhanh</div>
                    )}
                    {allItems.map((item, idx) => {
                        const Icon = item.icon;
                        const isFirstTicket =
                            canSearchTickets &&
                            idx === filteredActions.length &&
                            tickets.length > 0;
                        return (
                            <React.Fragment key={item.key}>
                                {isFirstTicket && (
                                    <div className="sv-cmd-group">
                                        Hồ sơ liên quan
                                    </div>
                                )}
                                <button
                                    type="button"
                                    className={
                                        "sv-cmd-item" +
                                        (idx === activeIdx ? " active" : "")
                                    }
                                    onClick={() => go(item.to)}
                                >
                                    <span className="sv-cmd-item-left">
                                        <Icon size={15} />
                                        <span>{item.label}</span>
                                    </span>
                                    <span className="sv-kbd">{item.meta}</span>
                                </button>
                            </React.Fragment>
                        );
                    })}
                    {!allItems.length && (
                        <div className="sv-empty" style={{ padding: 20 }}>
                            Không tìm thấy kết quả phù hợp.
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
