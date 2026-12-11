import React, { useState } from "react";
import { api, csrf } from "../api";
import { ErrorBox } from "../components/UI";
import type { User } from "../types";
export function Login({
    onLogin,
    expired,
}: {
    onLogin: (user: User) => void | Promise<void>;
    expired: boolean;
}) {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState<unknown>(null);
    const [busy, setBusy] = useState(false);
    const [forgotMode, setForgotMode] = useState(false);
    const [resetToken, setResetToken] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [infoMsg, setInfoMsg] = useState("");
    const [tokenSent, setTokenSent] = useState(false);

    async function sendForgot(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setInfoMsg("");
        try {
            const r = await api<{ message: string }>("/forgot-password", "POST", {
                email,
            });
            setInfoMsg(r.message);
            setTokenSent(true);
        } catch (err) {
            setError(err);
        } finally {
            setBusy(false);
        }
    }

    async function submitReset(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setInfoMsg("");
        try {
            const r = await api<{ message: string }>("/reset-password", "POST", {
                email,
                token: resetToken,
                new_password: newPassword,
            });
            setInfoMsg(r.message);
            setForgotMode(false);
            setTokenSent(false);
            setResetToken("");
            setNewPassword("");
        } catch (err) {
            setError(err);
        } finally {
            setBusy(false);
        }
    }
    async function submit(e: React.FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await csrf();
            const r = await api<{ data: User }>("/login", "POST", {
                email,
                password,
            });
            await onLogin(r.data);
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    }
    return (
        <div className="login-shell">
            <section className="login-story">
                <div className="brand">
                    <span className="brand-mark">sv✦</span>
                    <strong>student voice</strong>
                </div>
                <p className="eyebrow">CÙNG NHAU TẠO NÊN THAY ĐỔI</p>
                <h1>
                    Tiếng nói của bạn.
                    <br />
                    <em>
                        Một trường học
                        <br />
                        tốt hơn.
                    </em>
                </h1>
                <p>
                    Một nơi để gửi phản ánh, chia sẻ kiến nghị và theo dõi những
                    thay đổi từ ý kiến của sinh viên.
                </p>
                <div className="art-grid" aria-hidden="true">
                    <span>✦</span>
                    <span>↗</span>
                    <span>✳</span>
                    <span>◒</span>
                </div>
                <small>MINH BẠCH TRONG TỪNG BƯỚC XỬ LÝ</small>
            </section>
            <main className="login-form">
                <p className="eyebrow">CHÀO MỪNG TRỞ LẠI</p>
                <h2>{forgotMode ? "Khôi phục mật khẩu" : "Đăng nhập"}</h2>
                <p className="muted">
                    {forgotMode
                        ? "Nhập email đã đăng ký để nhận mã xác nhận khôi phục."
                        : "Sử dụng tài khoản do nhà trường cung cấp."}
                </p>
                {expired && !forgotMode && (
                    <div className="alert" role="status">
                        Phiên đã hết hạn. Đăng nhập lại để tiếp tục.
                    </div>
                )}
                {infoMsg && (
                    <div className="alert success" role="status">
                        {infoMsg}
                    </div>
                )}
                {!forgotMode ? (
                    <form onSubmit={submit}>
                        <label>
                            Email
                            <input
                                type="email"
                                autoComplete="username"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="ban@truong.edu.vn"
                            />
                        </label>
                        <label>
                            Mật khẩu
                            <input
                                type="password"
                                autoComplete="current-password"
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                            />
                        </label>
                        <ErrorBox error={error} />
                        <button className="primary wide" disabled={busy}>
                            {busy ? "Đang đăng nhập…" : "Vào không gian của tôi ↗"}
                        </button>
                        <div className="actions" style={{ marginTop: 10 }}>
                            <button
                                type="button"
                                className="text-button"
                                onClick={() => {
                                    setForgotMode(true);
                                    setError(null);
                                    setInfoMsg("");
                                }}
                            >
                                Quên mật khẩu?
                            </button>
                        </div>
                    </form>
                ) : !tokenSent ? (
                    <form onSubmit={sendForgot}>
                        <label>
                            Email
                            <input
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="ban@truong.edu.vn"
                            />
                        </label>
                        <ErrorBox error={error} />
                        <button className="primary wide" disabled={busy}>
                            {busy ? "Đang gửi…" : "Gửi mã xác nhận"}
                        </button>
                        <div className="actions" style={{ marginTop: 10 }}>
                            <button
                                type="button"
                                className="text-button"
                                onClick={() => {
                                    setForgotMode(false);
                                    setError(null);
                                }}
                            >
                                ← Quay lại đăng nhập
                            </button>
                        </div>
                    </form>
                ) : (
                    <form onSubmit={submitReset}>
                        <label>
                            Mã xác nhận (OTP)
                            <input
                                required
                                value={resetToken}
                                onChange={(e) => setResetToken(e.target.value)}
                                placeholder="VD: A1B2C3"
                            />
                        </label>
                        <label>
                            Mật khẩu mới
                            <input
                                type="password"
                                required
                                minLength={6}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                            />
                        </label>
                        <ErrorBox error={error} />
                        <button className="primary wide" disabled={busy}>
                            {busy ? "Đang lưu…" : "Đặt lại mật khẩu"}
                        </button>
                        <div className="actions" style={{ marginTop: 10 }}>
                            <button
                                type="button"
                                className="text-button"
                                onClick={() => {
                                    setForgotMode(false);
                                    setTokenSent(false);
                                    setError(null);
                                }}
                            >
                                ← Quay lại đăng nhập
                            </button>
                        </div>
                    </form>
                )}
                <p className="note">
                    Tài khoản được quản trị cấp. Liên hệ nhà trường khi cần hỗ
                    trợ truy cập.
                </p>
            </main>
        </div>
    );
}
