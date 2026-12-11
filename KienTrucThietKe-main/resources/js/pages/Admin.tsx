import React, { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useData } from "../hooks/useData";
import { useDialog } from "../hooks/useDialog";
import { Link } from "../router";
import {
    Empty,
    ErrorBox,
    Loading,
    PageHead,
    Pager,
    date,
    roleLabels,
} from "../components/UI";
import type { AdminRow, Directory, Entity, Pagination } from "../types";
const auditActionLabels: Record<string, string> = {
    "ticket.create": "Tạo hồ sơ",
    "ticket.submit": "Gửi hồ sơ",
    "ticket.assign": "Phân công xử lý",
    "ticket.auto-assign": "AI phân công",
    "ticket.bulk-assign": "Phân công hàng loạt",
    "ticket.transfer": "Chuyển tiếp xử lý",
    "ticket.start": "Bắt đầu xử lý",
    "ticket.request-information": "Yêu cầu bổ sung",
    "ticket.resolve": "Trả kết quả",
    "ticket.reopen": "Mở lại hồ sơ",
    "ticket.close": "Đóng hồ sơ",
    "ticket.reject": "Từ chối hồ sơ",
    "ticket.cancel": "Hủy hồ sơ",
    "ticket.classify": "Phân loại lại",
    "ticket.internal-note": "Ghi chú nội bộ",
    "ticket.message": "Trao đổi hồ sơ",
    "admin.create": "Tạo dữ liệu nền",
    "admin.update": "Cập nhật dữ liệu nền",
    "admin.import_users": "Nhập sinh viên hàng loạt",
    "admin.update_settings": "Cập nhật cấu hình SLA",
};
const entityLabels: Record<Entity, string> = {
    users: "Tài khoản",
    roles: "Vai trò",
    departments: "Đơn vị",
    members: "Thành viên đơn vị",
    categories: "Danh mục",
    "audit-logs": "Nhật ký hoạt động",
    settings: "Cấu hình hệ thống",
};
export function Admin({
    entity,
    directory,
}: {
    entity: Entity;
    directory: Directory;
}) {
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("");
    const [roleFilter, setRoleFilter] = useState("");
    const [edit, setEdit] = useState<AdminRow | true | null>(null);
    const [success, setSuccess] = useState("");
    const [importFile, setImportFile] = useState<File | null>(null);
    const [importBusy, setImportBusy] = useState(false);
    const [importErr, setImportErr] = useState<unknown>(null);
    const [settingsValues, setSettingsValues] = useState<Record<string, string>>({});
    const [settingsLoaded, setSettingsLoaded] = useState(false);

    useEffect(() => {
        setPage(1);
        setSearch("");
        setFilter("");
        setRoleFilter("");
        setSuccess("");
        setImportErr(null);
        setEdit(null);
    }, [entity]);

    const result = useData<Pagination<AdminRow>>(
        "/admin/" +
            entity +
            "?page=" +
            page +
            "&search=" +
            encodeURIComponent(filter) +
            (entity === "users" && roleFilter
                ? "&role=" + encodeURIComponent(roleFilter)
                : ""),
    );

    useEffect(() => {
        if (entity === "settings" && result.data?.data && !settingsLoaded) {
            const m: Record<string, string> = {};
            result.data.data.forEach((s) => {
                if (s.setting_key) m[s.setting_key] = s.setting_value || "";
            });
            setSettingsValues(m);
            setSettingsLoaded(true);
        }
        if (entity !== "settings" && settingsLoaded) {
            setSettingsLoaded(false);
        }
    }, [entity, result.data, settingsLoaded]);

    async function handleImport(e: React.FormEvent) {
        e.preventDefault();
        if (!importFile) return;
        setImportBusy(true);
        setImportErr(null);
        setSuccess("");
        const form = new FormData();
        form.set("file", importFile);
        try {
            const r = await api<{ message: string }>("/admin/users/import", "POST", form);
            setSuccess(r.message);
            setImportFile(null);
            result.reload();
        } catch (err) {
            setImportErr(err);
        } finally {
            setImportBusy(false);
        }
    }

    async function saveSettings(e: React.FormEvent) {
        e.preventDefault();
        setImportBusy(true);
        setImportErr(null);
        setSuccess("");
        try {
            const r = await api<{ message: string }>("/admin/settings", "PUT", settingsValues);
            setSuccess(r.message);
            result.reload();
        } catch (err) {
            setImportErr(err);
        } finally {
            setImportBusy(false);
        }
    }

    return (
        <>
            <PageHead
                title="Quản trị hệ thống"
                subtitle="Quản lý dữ liệu nền. Ngừng hoạt động để giữ nguyên lịch sử tham chiếu."
            >
                {!["roles", "audit-logs", "settings"].includes(entity) && (
                    <button className="primary" onClick={() => setEdit(true)}>
                        ＋ Thêm {entityLabels[entity].toLowerCase()}
                    </button>
                )}
            </PageHead>
            <nav className="tabs" aria-label="Nhóm quản trị">
                {Object.entries(entityLabels).map(([e, n]) => (
                    <Link
                        className={e === entity ? "active" : ""}
                        key={e}
                        to={"/admin/" + e}
                    >
                        {n}
                    </Link>
                ))}
            </nav>
            {success && (
                <div className="alert success" role="status">
                    {success}
                </div>
            )}
            <section className="card">
                {entity === "users" && (
                    <form className="filters" onSubmit={handleImport} style={{ marginBottom: 16 }}>
                        <label>
                            Nhập hàng loạt sinh viên (.csv / .xlsx)
                            <input
                                type="file"
                                accept=".csv,.xlsx"
                                onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                            />
                        </label>
                        <button className="secondary" disabled={importBusy || !importFile}>
                            {importBusy ? "Đang nhập…" : "Nhập danh sách"}
                        </button>
                        <button
                            type="button"
                            className="secondary"
                            onClick={() => {
                                const csv =
                                    "\uFEFFemail,full_name,student_code,class_name,faculty,phone,password\n" +
                                    "sv.mau@demo.local,Nguyễn Văn Mẫu,SV9999,CNTT-K63,Công nghệ thông tin,0901234567,Password123!\n";
                                const blob = new Blob([csv], {
                                    type: "text/csv;charset=utf-8;",
                                });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement("a");
                                a.href = url;
                                a.download = "mau_nhap_sinh_vien.csv";
                                a.click();
                                URL.revokeObjectURL(url);
                            }}
                        >
                            ⬇ Tải file CSV mẫu
                        </button>
                        <ErrorBox error={importErr} />
                    </form>
                )}
                {entity === "users" && (
                    <div
                        style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 8,
                            marginBottom: 12,
                            alignItems: "center",
                        }}
                    >
                        <span className="muted" style={{ fontSize: 12 }}>
                            Lọc vai trò:
                        </span>
                        {[
                            { code: "", label: "Tất cả" },
                            { code: "STUDENT", label: "Sinh viên" },
                            { code: "COORDINATOR", label: "Điều phối" },
                            { code: "STAFF", label: "Cán bộ" },
                            { code: "ADMIN", label: "Quản trị" },
                        ].map((r) => (
                            <button
                                key={r.code || "all-roles"}
                                type="button"
                                className={roleFilter === r.code ? "primary" : "secondary"}
                                style={{
                                    padding: "4px 11px",
                                    fontSize: 12,
                                    borderRadius: 999,
                                    minHeight: "unset",
                                }}
                                onClick={() => {
                                    setRoleFilter(r.code);
                                    setPage(1);
                                }}
                            >
                                {r.label}
                            </button>
                        ))}
                    </div>
                )}
                {entity === "settings" ? (
                    <form onSubmit={saveSettings}>
                        <h2>Tham số vận hành hệ thống</h2>
                        {(result.data?.data || []).map((s) => (
                            <label key={s.setting_key}>
                                {s.description || s.setting_key}
                                <input
                                    value={settingsValues[s.setting_key || ""] ?? s.setting_value ?? ""}
                                    onChange={(e) =>
                                        setSettingsValues((v) => ({
                                            ...v,
                                            [s.setting_key || ""]: e.target.value,
                                        }))
                                    }
                                />
                            </label>
                        ))}
                        <ErrorBox error={importErr || result.error} />
                        <div className="actions">
                            <button className="primary" disabled={importBusy}>
                                {importBusy ? "Đang lưu…" : "Lưu cấu hình"}
                            </button>
                        </div>
                    </form>
                ) : (
                <>
                <form
                    className="filters"
                    onSubmit={(e: React.FormEvent) => {
                        e.preventDefault();
                        setFilter(search);
                        setPage(1);
                    }}
                >
                    <label>
                        Tìm kiếm
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={
                                entity === "members" ? "ID thành viên" : "Tên…"
                            }
                        />
                    </label>
                    <button className="secondary">Tìm kiếm</button>
                </form>
                <ErrorBox error={result.error} />
                {result.loading ? (
                    <Loading />
                ) : (
                    result.data && (
                        <>
                            {!result.data.data.length ? (
                                <Empty />
                            ) : entity === "audit-logs" ? (
                                <div className="table-wrap">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>ID</th>
                                                <th>Người thực hiện</th>
                                                <th>Hành động</th>
                                                <th>Chi tiết</th>
                                                <th>Thời gian</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {result.data.data.map((row) => (
                                                <tr key={row.id}>
                                                    <td>#{row.id}</td>
                                                    <td>{row.actor_name}</td>
                                                    <td>
                                                        <strong>
                                                            {auditActionLabels[row.action || ""] ||
                                                                row.action}
                                                        </strong>
                                                        <small>
                                                            <code>{row.action}</code>
                                                        </small>
                                                    </td>
                                                    <td><small>{row.metadata || "—"}</small></td>
                                                    <td><small>{date(row.created_at)}</small></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <div className="table-wrap">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>ID</th>
                                                <th>{entityLabels[entity]}</th>
                                                <th>Thông tin</th>
                                                <th>Trạng thái</th>
                                                <th>Thao tác</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {result.data.data.map((row) => (
                                                <tr key={row.id}>
                                                    <td>#{row.id}</td>
                                                    <td>
                                                        <strong>
                                                            {row.full_name ||
                                                                row.name}
                                                        </strong>
                                                        <small>
                                                            {row.email ||
                                                                row.code ||
                                                                row.department}
                                                        </small>
                                                    </td>
                                                    <td>
                                                        {row.roles
                                                            ?.map(
                                                                (r) =>
                                                                    roleLabels[
                                                                        r
                                                                    ],
                                                            )
                                                            .join(", ") ||
                                                            (entity === "departments" && row.head_name
                                                                ? "Trưởng phòng: " + row.head_name
                                                                : null) ||
                                                            row.department ||
                                                            (row.resolution_days
                                                                ? row.resolution_days +
                                                                  " ngày"
                                                                : row.code)}
                                                    </td>
                                                    <td>
                                                        {row.is_active ===
                                                        undefined
                                                            ? "Vai trò cố định"
                                                            : row.is_active
                                                              ? "Đang hoạt động"
                                                              : "Ngừng hoạt động"}
                                                    </td>
                                                    <td>
                                                        <button
                                                            className="secondary compact"
                                                            onClick={() =>
                                                                setEdit(row)
                                                            }
                                                        >
                                                            Chỉnh sửa
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                            {result.data.meta && (
                                <Pager meta={result.data.meta} change={setPage} />
                            )}
                        </>
                    )
                )}
                </>
                )}
            </section>
            {edit && (
                <AdminDialog
                    entity={entity}
                    row={edit === true ? null : edit}
                    directory={directory}
                    close={() => setEdit(null)}
                    done={() => {
                        setSuccess("Đã lưu dữ liệu quản trị.");
                        result.reload();
                    }}
                />
            )}
        </>
    );
}
function AdminDialog({
    entity,
    row,
    directory,
    close,
    done,
}: {
    entity: Entity;
    row: AdminRow | null;
    directory: Directory;
    close: () => void;
    done: () => void;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const [error, setError] = useState<unknown>(null);
    const [busy, setBusy] = useState(false);
    const [values, setValues] = useState<
        Record<string, string | boolean | string[]>
    >({
        full_name: row?.full_name || "",
        email: row?.email || "",
        student_code: row?.student_code || "",
        password: "",
        roles: row?.roles || ["STUDENT"],
        name: row?.name || "",
        code: row?.code || "",
        is_active: row?.is_active ?? true,
        department_id: String(
            row?.department_id || directory.departments[0]?.id || "",
        ),
        user_id: String(row?.user_id || ""),
        default_department_id: String(
            row?.default_department_id || directory.departments[0]?.id || "",
        ),
        head_user_id: String(row?.head_user_id || ""),
        resolution_days: String(row?.resolution_days || 7),
    });
    useDialog(ref);
    const text = (key: string) => String(values[key] ?? "");
    const set = (key: string, value: string | boolean | string[]) =>
        setValues((v) => ({ ...v, [key]: value }));
    function input(key: string, label: string, type = "text", required = true) {
        return (
            <label>
                {label}
                <input
                    type={type}
                    required={required}
                    value={text(key)}
                    onChange={(e) => set(key, e.target.value)}
                    autoComplete={
                        type === "password" ? "new-password" : undefined
                    }
                />
            </label>
        );
    }
    async function save(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const fields: Record<Entity, string[]> = {
            users: [
                "full_name",
                "email",
                "student_code",
                "password",
                "is_active",
                "roles",
            ],
            roles: ["name"],
            departments: ["code", "name", "head_user_id", "is_active"],
            members: ["department_id", "user_id", "is_active"],
            categories: [
                "code",
                "name",
                "default_department_id",
                "resolution_days",
                "is_active",
            ],
            "audit-logs": [],
            settings: [],
        };
        const payload: Record<string, unknown> = {};
        fields[entity].forEach((k) => {
            payload[k] = [
                "department_id",
                "user_id",
                "default_department_id",
                "resolution_days",
            ].includes(k)
                ? Number(values[k])
                : k === "head_user_id"
                  ? values[k]
                      ? Number(values[k])
                      : null
                  : values[k] === ""
                    ? null
                    : values[k];
        });
        try {
            await api(
                "/admin/" + entity + (row ? "/" + row.id : ""),
                row ? "PUT" : "POST",
                payload,
            );
            done();
            close();
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    }
    return (
        <dialog
            ref={ref}
            onCancel={(e) => {
                if (busy) e.preventDefault();
                else close();
            }}
            aria-labelledby="admin-dialog-title"
        >
            <form onSubmit={save}>
                <div className="section-head">
                    <h2 id="admin-dialog-title">
                        {row ? "Chỉnh sửa" : "Thêm"}{" "}
                        {entityLabels[entity].toLowerCase()}
                    </h2>
                    <button
                        className="icon-button"
                        type="button"
                        disabled={busy}
                        onClick={close}
                        aria-label="Đóng"
                    >
                        ×
                    </button>
                </div>
                {entity === "users" ? (
                    <>
                        {input("full_name", "Họ và tên")}
                        {input("email", "Email", "email")}
                        {input("student_code", "Mã sinh viên", "text", false)}
                        {input(
                            "password",
                            row
                                ? "Mật khẩu mới (để trống nếu giữ nguyên)"
                                : "Mật khẩu (ít nhất 12 ký tự)",
                            "password",
                            !row,
                        )}
                        <fieldset>
                            <legend>Vai trò</legend>
                            {Object.entries(roleLabels).map(([r, n]) => (
                                <label className="check" key={r}>
                                    <input
                                        type="checkbox"
                                        checked={(
                                            values.roles as string[]
                                        ).includes(r)}
                                        onChange={(e) =>
                                            set(
                                                "roles",
                                                e.target.checked
                                                    ? [
                                                          ...(values.roles as string[]),
                                                          r,
                                                      ]
                                                    : (
                                                          values.roles as string[]
                                                      ).filter((v) => v !== r),
                                            )
                                        }
                                    />
                                    {n}
                                </label>
                            ))}
                        </fieldset>
                    </>
                ) : entity === "members" ? (
                    <>
                        <label>
                            Đơn vị
                            <select
                                required
                                disabled={!!row}
                                value={text("department_id")}
                                onChange={(e) => {
                                    set("department_id", e.target.value);
                                    set("user_id", "");
                                }}
                            >
                                {directory.departments.map((d) => (
                                    <option key={d.id} value={d.id}>
                                        {d.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Cán bộ
                            <select
                                disabled={!!row}
                                value={text("user_id")}
                                onChange={(e) => set("user_id", e.target.value)}
                            >
                                <option value="">Chọn cán bộ…</option>
                                {directory.staff
                                    .filter(
                                        (s, i, a) =>
                                            a.findIndex(
                                                (u) => u.id === s.id,
                                            ) === i,
                                    )
                                    .map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.full_name} (#{s.id})
                                        </option>
                                    ))}
                                {row &&
                                    !directory.staff.some(
                                        (s) => s.id === row.user_id,
                                    ) && (
                                        <option value={row.user_id}>
                                            {row.full_name}
                                        </option>
                                    )}
                            </select>
                        </label>
                        <p className="note">
                            Tạo tài khoản với vai trò cán bộ trước khi thêm
                            thành viên. Cặp đơn vị–cán bộ đã lưu được giữ
                            nguyên.
                        </p>
                        {!row &&
                            input(
                                "user_id",
                                "ID cán bộ (có thể chọn ở trên)",
                                "number",
                                true,
                            )}
                    </>
                ) : (
                    <>
                        {entity !== "roles" && input("code", "Mã")}
                        {input("name", "Tên")}
                        {entity === "departments" && (
                            <label>
                                Trưởng phòng (tùy chọn)
                                <select
                                    value={text("head_user_id")}
                                    onChange={(e) =>
                                        set("head_user_id", e.target.value)
                                    }
                                >
                                    <option value="">— Chưa chỉ định —</option>
                                    {directory.staff
                                        .filter(
                                            (s, i, a) =>
                                                a.findIndex(
                                                    (u) => u.id === s.id,
                                                ) === i,
                                        )
                                        .map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.full_name}
                                            </option>
                                        ))}
                                </select>
                            </label>
                        )}
                        {entity === "categories" && (
                            <>
                                <label>
                                    Đơn vị mặc định
                                    <select
                                        required
                                        value={text("default_department_id")}
                                        onChange={(e) =>
                                            set(
                                                "default_department_id",
                                                e.target.value,
                                            )
                                        }
                                    >
                                        {directory.departments.map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                {input(
                                    "resolution_days",
                                    "Số ngày xử lý",
                                    "number",
                                )}
                            </>
                        )}
                    </>
                )}
                {entity !== "roles" && (
                    <label className="check">
                        <input
                            type="checkbox"
                            checked={!!values.is_active}
                            onChange={(e) => set("is_active", e.target.checked)}
                        />
                        Đang hoạt động
                    </label>
                )}
                <ErrorBox error={error} />
                <div className="dialog-actions">
                    <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={close}
                    >
                        Hủy
                    </button>
                    <button className="primary" disabled={busy}>
                        {busy ? "Đang lưu…" : "Lưu thay đổi"}
                    </button>
                </div>
            </form>
        </dialog>
    );
}
