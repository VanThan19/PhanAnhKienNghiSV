import React, { useEffect, useRef, useState } from "react";
import {
    BarChart3,
    Bell,
    BookOpen,
    CheckSquare,
    ChevronLeft,
    ChevronRight,
    FilePlus2,
    FileText,
    Flame,
    Inbox,
    LayoutDashboard,
    LogOut,
    Menu,
    Moon,
    Search,
    Settings,
    Star,
    Sun,
} from "lucide-react";
import { api } from "../api";
import { AiChatbot } from "./AiChatbot";
import { CommandPalette } from "./CommandPalette";
import { Link } from "../router";
import { roleLabels } from "./UI";
import type { Notice, Pagination, User } from "../types";

function getPageTitle(path: string): string {
    if (path === "/") return "Tổng quan";
    if (path === "/tickets/new") return "Tạo phản ánh";
    if (path === "/tickets") return "Yêu cầu của tôi";
    if (path === "/queue") return "Hàng đợi tiếp nhận";
    if (path === "/assigned") return "Công việc được giao";
    if (path.startsWith("/tickets/")) return "Chi tiết hồ sơ";
    if (path === "/community") return "Kiến nghị cộng đồng";
    if (path === "/ratings") return "Đánh giá hài lòng";
    if (path === "/notifications") return "Thông báo";
    if (path === "/reports") return "Báo cáo & Thống kê";
    if (path.startsWith("/admin")) return "Quản trị hệ thống";
    if (path === "/guide") return "Hướng dẫn sử dụng";
    if (path === "/account") return "Tài khoản cá nhân";
    return "Không gian làm việc";
}

export function Layout({
    user,
    path,
    logout,
    children,
}: {
    user: User;
    path: string;
    logout: () => void;
    children: React.ReactNode;
}) {
    const [expanded, setExpanded] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const [unread, setUnread] = useState(0);
    const [toast, setToast] = useState<Notice | null>(null);
    const prevUnreadRef = useRef<number | null>(null);
    const [cmdOpen, setCmdOpen] = useState(false);
    const [dark, setDark] = useState(() => {
        try {
            return localStorage.getItem("sv-theme") === "dark";
        } catch {
            return false;
        }
    });

    useEffect(() => {
        try {
            localStorage.setItem("sv-theme", dark ? "dark" : "light");
        } catch {
            // ignore storage errors
        }
    }, [dark]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setCmdOpen((o) => !o);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    useEffect(() => {
        let active = true;
        const poll = () => {
            api<Pagination<Notice>>("/notifications?per_page=1")
                .then((r) => {
                    if (!active) return;
                    const nextUnread = r.meta?.unread || 0;
                    if (
                        prevUnreadRef.current !== null &&
                        nextUnread > prevUnreadRef.current &&
                        r.data?.[0]
                    ) {
                        setToast(r.data[0]);
                    }
                    prevUnreadRef.current = nextUnread;
                    setUnread(nextUnread);
                })
                .catch(() => {});
        };
        poll();
        const timer = setInterval(poll, 15000);
        return () => {
            active = false;
            clearInterval(timer);
        };
    }, [path]);

    useEffect(() => {
        if (!toast) return;
        const t = setTimeout(() => setToast(null), 6000);
        return () => clearTimeout(t);
    }, [toast]);

    const isStudent = user.roles.includes("STUDENT");
    const isCoord = user.roles.includes("COORDINATOR");
    const isStaff = user.roles.includes("STAFF");
    const isAdmin = user.roles.includes("ADMIN");

    const navItems: {
        to: string;
        label: string;
        icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
        badge?: number;
    }[] = [{ to: "/", label: "Tổng quan", icon: LayoutDashboard }];

    if (isStudent) {
        navItems.push(
            { to: "/tickets", label: "Yêu cầu của tôi", icon: FileText },
            { to: "/tickets/new", label: "Tạo phản ánh", icon: FilePlus2 },
            { to: "/community", label: "Kiến nghị cộng đồng", icon: Flame },
            { to: "/ratings", label: "Đánh giá hài lòng", icon: Star },
        );
    }
    if (isCoord) {
        navItems.push({ to: "/queue", label: "Hàng đợi tiếp nhận", icon: Inbox });
    }
    if (isStaff) {
        navItems.push({
            to: "/assigned",
            label: "Công việc được giao",
            icon: CheckSquare,
        });
    }
    if (isCoord || isStaff || isAdmin) {
        navItems.push({ to: "/reports", label: "Báo cáo & Thống kê", icon: BarChart3 });
    }
    if (isAdmin) {
        navItems.push({
            to: "/admin/users",
            label: "Quản trị hệ thống",
            icon: Settings,
        });
    }
    navItems.push(
        {
            to: "/notifications",
            label: "Thông báo",
            icon: Bell,
            badge: unread > 0 ? unread : undefined,
        },
        { to: "/guide", label: "Hướng dẫn sử dụng", icon: BookOpen },
    );

    const initials = user.full_name
        .trim()
        .split(/\s+/)
        .slice(-2)
        .map((w) => w[0]?.toUpperCase() || "")
        .join("");

    const roleText = user.roles.map((r) => roleLabels[r] || r).join(" · ");

    return (
        <div className={"sv-shell" + (dark ? " dark" : "")}>
            <a className="skip-link" href="#main">
                Đến nội dung chính
            </a>
            <aside
                className={
                    "sv-sidebar" +
                    (collapsed ? " collapsed" : "") +
                    (expanded ? " mobile-open" : "")
                }
            >
                <div className="sv-sidebar-head">
                    <Link to="/" className="sv-brand" onClick={() => setExpanded(false)}>
                        <span className="sv-brand-logo">SV</span>
                        <span className="sv-brand-text">
                            <strong>STUDENT VOICE</strong>
                            <small>Lắng nghe để thay đổi</small>
                        </span>
                    </Link>
                    <button
                        type="button"
                        className="sv-collapse-btn"
                        aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
                        onClick={() => setCollapsed((c) => !c)}
                    >
                        {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
                    </button>
                </div>

                <nav className="sv-nav" aria-label="Điều hướng chính">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const isActive =
                            item.to === "/"
                                ? path === "/"
                                : item.to.startsWith("/admin")
                                  ? path.startsWith("/admin")
                                  : item.to === "/tickets"
                                    ? path === "/tickets" ||
                                      (path.startsWith("/tickets/") &&
                                          path !== "/tickets/new")
                                    : path === item.to;
                        return (
                            <Link
                                key={item.to}
                                to={item.to}
                                className={"sv-nav-item" + (isActive ? " active" : "")}
                                aria-current={isActive ? "page" : undefined}
                                onClick={() => setExpanded(false)}
                            >
                                <Icon size={18} strokeWidth={1.9} />
                                <span className="sv-nav-label">{item.label}</span>
                                {item.badge !== undefined && (
                                    <span className="sv-nav-badge">{item.badge}</span>
                                )}
                            </Link>
                        );
                    })}
                </nav>

                <div className="sv-sidebar-footer">
                    <Link
                        to="/account"
                        className="sv-user-card"
                        onClick={() => setExpanded(false)}
                    >
                        <span className="sv-avatar">{initials || "SV"}</span>
                        <span className="sv-user-meta">
                            <strong>{user.full_name}</strong>
                            <small>
                                {user.student_code ? `${user.student_code} · ` : ""}
                                {roleText}
                            </small>
                        </span>
                    </Link>
                </div>
            </aside>

            <div className="sv-workspace">
                <header className="sv-topbar">
                    <div className="sv-topbar-left">
                        <button
                            type="button"
                            className="sv-mobile-menu-btn"
                            aria-label="Mở menu"
                            onClick={() => setExpanded((e) => !e)}
                        >
                            <Menu size={18} />
                        </button>
                        <div className="sv-breadcrumb">
                            <span>Student Voice</span>
                            <span>/</span>
                            <strong>{getPageTitle(path)}</strong>
                        </div>
                    </div>

                    <div className="sv-topbar-right">
                        <button
                            type="button"
                            className="sv-search-trigger"
                            onClick={() => setCmdOpen(true)}
                        >
                            <Search size={14} />
                            <span>Tìm nhanh…</span>
                            <span className="sv-kbd">Ctrl+K</span>
                        </button>
                        <button
                            type="button"
                            className="sv-icon-pill"
                            aria-label={dark ? "Chuyển giao diện sáng" : "Chuyển giao diện tối"}
                            onClick={() => setDark((d) => !d)}
                        >
                            {dark ? <Sun size={16} /> : <Moon size={16} />}
                        </button>
                        <Link
                            to="/notifications"
                            className="sv-icon-pill"
                            aria-label="Trung tâm thông báo"
                        >
                            <Bell size={17} />
                            {unread > 0 && <span className="sv-dot" />}
                        </Link>
                        <Link to="/account" className="sv-account-pill">
                            <span className="sv-avatar">{initials || "SV"}</span>
                            <span>Tài khoản</span>
                        </Link>
                        <button
                            type="button"
                            className="sv-logout-btn"
                            onClick={() => {
                                if (window.confirm("Bạn có chắc muốn đăng xuất khỏi hệ thống?")) {
                                    logout();
                                }
                            }}
                        >
                            <LogOut size={15} />
                            <span>Đăng xuất</span>
                        </button>
                    </div>
                </header>

                <main id="main" className="sv-main">
                    {children}
                </main>

                <footer className="sv-footer">
                    <span>Student Voice · Hệ thống tiếp nhận phản ánh & kiến nghị sinh viên</span>
                    <span>Giờ hiển thị: Việt Nam (UTC+7)</span>
                </footer>
            </div>
            {isStudent && <AiChatbot userName={user.full_name} />}
            {toast && (
                <div
                    role="status"
                    style={{
                        position: "fixed",
                        bottom: 20,
                        left: 20,
                        zIndex: 1200,
                        maxWidth: 360,
                        background: "var(--sv-surface, #ffffff)",
                        border: "1px solid var(--sv-primary, #0f766e)",
                        borderRadius: 12,
                        boxShadow: "0 10px 30px rgba(15, 23, 42, 0.18)",
                        padding: "12px 14px",
                        display: "flex",
                        gap: 10,
                        alignItems: "flex-start",
                    }}
                >
                    <Bell size={18} color="var(--sv-primary, #0f766e)" style={{ flexShrink: 0, marginTop: 2 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <Link
                            to="/notifications"
                            onClick={() => setToast(null)}
                            style={{
                                fontWeight: 600,
                                fontSize: 13,
                                color: "inherit",
                                textDecoration: "none",
                                display: "block",
                            }}
                        >
                            {toast.title}
                        </Link>
                        {toast.body && (
                            <p
                                style={{
                                    margin: "3px 0 0",
                                    fontSize: 12,
                                    opacity: 0.78,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                }}
                            >
                                {toast.body}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        aria-label="Đóng thông báo"
                        onClick={() => setToast(null)}
                        style={{
                            background: "transparent",
                            border: "none",
                            cursor: "pointer",
                            fontSize: 16,
                            lineHeight: 1,
                            opacity: 0.6,
                            padding: 2,
                        }}
                    >
                        ×
                    </button>
                </div>
            )}
            <CommandPalette user={user} open={cmdOpen} onClose={() => setCmdOpen(false)} />
        </div>
    );
}
