import React, { useState } from "react";
import { api } from "../api";
import { ErrorBox, PageHead, roleLabels } from "../components/UI";
import type { User } from "../types";

export function Guide({
    user,
    account = false,
}: {
    user: User;
    account?: boolean;
}) {
    const isStudent = user.roles.includes("STUDENT");
    const [fullName, setFullName] = useState(user.full_name || "");
    const [studentCode, setStudentCode] = useState(user.student_code || "");
    const [className, setClassName] = useState(user.class_name || "");
    const [faculty, setFaculty] = useState(user.faculty || "");
    const [phone, setPhone] = useState(user.phone || "");
    const [profileBusy, setProfileBusy] = useState(false);
    const [profileMsg, setProfileMsg] = useState("");
    const [profileErr, setProfileErr] = useState<unknown>(null);

    const [currentPw, setCurrentPw] = useState("");
    const [newPw, setNewPw] = useState("");
    const [confirmPw, setConfirmPw] = useState("");
    const [pwBusy, setPwBusy] = useState(false);
    const [pwMsg, setPwMsg] = useState("");
    const [pwErr, setPwErr] = useState<unknown>(null);

    async function saveProfile(e: React.FormEvent) {
        e.preventDefault();
        setProfileBusy(true);
        setProfileMsg("");
        setProfileErr(null);
        try {
            await api("/me", "PUT", {
                full_name: fullName,
                student_code: studentCode,
                class_name: className,
                faculty,
                phone,
            });
            setProfileMsg("Đã cập nhật thông tin cá nhân.");
        } catch (err) {
            setProfileErr(err);
        } finally {
            setProfileBusy(false);
        }
    }

    async function changePassword(e: React.FormEvent) {
        e.preventDefault();
        setPwMsg("");
        setPwErr(null);
        if (newPw !== confirmPw) {
            setPwErr(new Error("Mật khẩu xác nhận không khớp."));
            return;
        }
        setPwBusy(true);
        try {
            const r = await api<{ message: string }>("/change-password", "POST", {
                current_password: currentPw,
                new_password: newPw,
            });
            setPwMsg(r.message || "Đã đổi mật khẩu thành công.");
            setCurrentPw("");
            setNewPw("");
            setConfirmPw("");
        } catch (err) {
            setPwErr(err);
        } finally {
            setPwBusy(false);
        }
    }

    if (!account) {
        return (
            <>
                <PageHead title="Hướng dẫn sử dụng" />
                <section className="card prose">
                    <h2>Từ ý kiến đến kết quả</h2>
                    <p>
                        <strong>Sinh viên:</strong> Tạo hồ sơ → lưu nháp → thêm
                        minh chứng → gửi. Theo dõi trao đổi và bổ sung khi được
                        yêu cầu. Sau khi cán bộ trả lời, xác nhận đóng hoặc yêu
                        cầu xử lý lại kèm lý do. Hồ sơ đã đóng được đánh giá một
                        lần.
                    </p>
                    <p>
                        <strong>Điều phối:</strong> Vào hàng đợi tiếp nhận, kiểm
                        tra danh mục và phân công cho cán bộ thuộc đơn vị. Có
                        thể từ chối hồ sơ vừa gửi với lý do hoặc chuyển hồ sơ đã
                        phân công/đang xử lý sang người khác.
                    </p>
                    <p>
                        <strong>Cán bộ:</strong> Vào công việc được giao, bắt đầu
                        xử lý, yêu cầu sinh viên bổ sung hoặc gửi trả lời chính
                        thức. Ghi chú nội bộ chỉ cán bộ phụ trách và điều phối
                        xem được.
                    </p>
                    <p>
                        <strong>Quản trị:</strong> Quản lý tài khoản, vai trò,
                        đơn vị, thành viên và danh mục.
                    </p>
                    <h2>Quy định tệp đính kèm</h2>
                    <p>
                        Tệp cho phép: PDF, JPG, PNG, DOC, DOCX; tối đa 5 MB mỗi
                        tệp và 3 tệp mỗi nội dung/tin nhắn. Hồ sơ đã gửi giữ
                        nguyên nội dung gốc và hạn xử lý.
                    </p>
                </section>
            </>
        );
    }

    return (
        <>
            <PageHead
                title="Tài khoản của tôi"
                subtitle="Xem và cập nhật thông tin cá nhân, bảo mật mật khẩu."
            />
            <div className="detail-grid">
                <section className="card">
                    <h2>Thông tin cá nhân</h2>
                    <p className="muted">
                        Email: <strong>{user.email}</strong> · Vai trò:{" "}
                        <strong>
                            {user.roles.map((r) => roleLabels[r]).join(", ")}
                        </strong>
                    </p>
                    {!isStudent && (
                        <div
                            style={{
                                padding: "10px 12px",
                                borderRadius: 10,
                                background: "var(--sv-surface-subtle, #f8fafc)",
                                border: "1px solid var(--sv-border, #e2e8f0)",
                                marginBottom: 14,
                                display: "grid",
                                gap: 4,
                                fontSize: 13,
                            }}
                        >
                            <div>
                                <span className="muted">Đơn vị công tác: </span>
                                <strong>
                                    {user.departments?.length
                                        ? user.departments.join(", ")
                                        : "Quản trị / Điều phối chung"}
                                </strong>
                            </div>
                            {!!user.assigned_categories?.length && (
                                <div>
                                    <span className="muted">Lĩnh vực phụ trách: </span>
                                    <strong>
                                        {user.assigned_categories.join(", ")}
                                    </strong>
                                </div>
                            )}
                        </div>
                    )}
                    <form onSubmit={saveProfile}>
                        <label>
                            Họ và tên
                            <input
                                required
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                            />
                        </label>
                        {isStudent && (
                            <>
                                <label>
                                    Mã sinh viên
                                    <input
                                        value={studentCode}
                                        onChange={(e) =>
                                            setStudentCode(e.target.value)
                                        }
                                        placeholder="VD: SV0001"
                                    />
                                </label>
                                <label>
                                    Lớp
                                    <input
                                        value={className}
                                        onChange={(e) =>
                                            setClassName(e.target.value)
                                        }
                                        placeholder="VD: KTPM2024"
                                    />
                                </label>
                                <label>
                                    Khoa / Viện
                                    <input
                                        value={faculty}
                                        onChange={(e) =>
                                            setFaculty(e.target.value)
                                        }
                                        placeholder="VD: Công nghệ thông tin"
                                    />
                                </label>
                            </>
                        )}
                        <label>
                            Số điện thoại
                            <input
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                placeholder="VD: 0912345678"
                            />
                        </label>
                        <ErrorBox error={profileErr} />
                        {profileMsg && (
                            <div className="alert success" role="status">
                                {profileMsg}
                            </div>
                        )}
                        <div className="actions">
                            <button className="primary" disabled={profileBusy}>
                                {profileBusy ? "Đang lưu…" : "Lưu thông tin"}
                            </button>
                        </div>
                    </form>
                </section>

                <aside>
                    <section className="card">
                        <h2>Đổi mật khẩu</h2>
                        <form onSubmit={changePassword}>
                            <label>
                                Mật khẩu hiện tại
                                <input
                                    type="password"
                                    required
                                    value={currentPw}
                                    onChange={(e) =>
                                        setCurrentPw(e.target.value)
                                    }
                                />
                            </label>
                            <label>
                                Mật khẩu mới (tối thiểu 6 ký tự)
                                <input
                                    type="password"
                                    required
                                    minLength={6}
                                    value={newPw}
                                    onChange={(e) => setNewPw(e.target.value)}
                                />
                            </label>
                            <label>
                                Xác nhận mật khẩu mới
                                <input
                                    type="password"
                                    required
                                    minLength={6}
                                    value={confirmPw}
                                    onChange={(e) =>
                                        setConfirmPw(e.target.value)
                                    }
                                />
                            </label>
                            <ErrorBox error={pwErr} />
                            {pwMsg && (
                                <div className="alert success" role="status">
                                    {pwMsg}
                                </div>
                            )}
                            <div className="actions">
                                <button
                                    className="secondary"
                                    disabled={pwBusy}
                                >
                                    {pwBusy ? "Đang xử lý…" : "Đổi mật khẩu"}
                                </button>
                            </div>
                        </form>
                    </section>
                </aside>
            </div>
        </>
    );
}
