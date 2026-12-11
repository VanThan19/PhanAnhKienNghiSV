import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, EyeOff, Mic, MicOff, Sparkles, Wand2 } from "lucide-react";
import { api } from "../api";
import { navigate } from "../router";
import { ErrorBox, PageHead } from "../components/UI";
import { Attachments } from "../components/Attachments";
import type { Directory, Ticket, User } from "../types";

const QUICK_TEMPLATES = [
    {
        label: "Hỏng thiết bị phòng học",
        type: "FEEDBACK",
        catCode: "CO_SO_VAT_CHAT",
        title: "Phản ánh sự cố thiết bị tại phòng học",
        description:
            "Hiện tại thiết bị (máy chiếu/điều hòa/đèn) tại phòng học đang gặp sự cố không hoạt động bình thường, gây ảnh hưởng đến buổi học. Kính đề nghị bộ phận kỹ thuật kiểm tra và khắc phục.",
    },
    {
        label: "Sự cố Ký túc xá",
        type: "FEEDBACK",
        catCode: "KY_TUC_XA",
        title: "Phản ánh sự cố điện nước tại phòng Ký túc xá",
        description:
            "Tại khu vực phòng ở Ký túc xá đang xảy ra tình trạng rò rỉ nước / mất điện ảnh hưởng đến sinh hoạt của sinh viên nội trú. Đề nghị Ban quản lý KTX hỗ trợ xử lý.",
    },
    {
        label: "Đối soát học bổng",
        type: "FEEDBACK",
        catCode: "HOC_BONG",
        title: "Đề nghị đối soát kết quả xét học bổng",
        description:
            "Em đã nộp đầy đủ hồ sơ xét học bổng đúng thời hạn nhưng chưa thấy cập nhật trạng thái trên danh sách đối soát. Kính nhờ Phòng CTSV kiểm tra lại giúp em.",
    },
    {
        label: "Mở lớp / Lịch học",
        type: "PROPOSAL",
        catCode: "LICH_HOC",
        title: "Kiến nghị điều chỉnh lịch học / mở thêm lớp học phần",
        description:
            "Hiện tại lớp học phần bị trùng lịch hoặc đã hết chỗ đăng ký. Kính đề nghị Phòng Đào tạo xem xét điều chỉnh hoặc mở thêm ca học phù hợp cho sinh viên.",
    },
];

export function DraftEditor({
    user,
    ticket,
    directory,
    reload,
    refreshing = false,
}: {
    user: User;
    ticket?: Ticket;
    directory: Directory;
    reload?: () => void;
    refreshing?: boolean;
}) {
    const [type, setType] = useState(ticket?.type || "FEEDBACK");
    const [title, setTitle] = useState(ticket?.title || "");
    const [description, setDescription] = useState(ticket?.description || "");
    const [category, setCategory] = useState(String(ticket?.category_id || ""));
    const [relatedDep, setRelatedDep] = useState(
        String(ticket?.related_department_id || ""),
    );
    const [incidentTime, setIncidentTime] = useState(
        ticket?.incident_time || "",
    );
    const [incidentLocation, setIncidentLocation] = useState(
        ticket?.incident_location || "",
    );
    const [isAnonymous, setIsAnonymous] = useState(
        Boolean(ticket?.is_anonymous),
    );
    const [error, setError] = useState<unknown>(null);
    const [busy, setBusy] = useState(false);
    const [success, setSuccess] = useState("");
    const [created, setCreated] = useState<Ticket | null>(null);
    const [pendingFiles, setPendingFiles] = useState<File[]>([]);

    // AI Copilot state
    const [aiSuggestion, setAiSuggestion] = useState<{
        category_id: number;
        category_name: string;
        confidence: number;
    } | null>(null);
    const [dupWarning, setDupWarning] = useState<string | null>(null);
    const [aiBusy, setAiBusy] = useState(false);
    const [rewriteBusy, setRewriteBusy] = useState(false);

    // Voice-to-Text state
    const [listening, setListening] = useState(false);
    const [voiceError, setVoiceError] = useState("");
    const recognitionRef = useRef<any>(null);

    useEffect(() => {
        if (title.trim().length < 5 && description.trim().length < 10) {
            setAiSuggestion(null);
            setDupWarning(null);
            return;
        }
        const timer = setTimeout(async () => {
            try {
                const cls = await api<{
                    category_id: number;
                    category_name: string;
                    confidence: number;
                }>("/ai/classify", "POST", { title, description });
                setAiSuggestion(cls);

                const dup = await api<{
                    is_spam: boolean;
                    is_duplicate?: boolean;
                    reason?: string;
                }>("/ai/check-duplicate", "POST", { title, description });
                setDupWarning(
                    dup.is_duplicate && dup.reason ? dup.reason : null,
                );
            } catch {
                // silent AI background check
            }
        }, 650);
        return () => clearTimeout(timer);
    }, [title, description]);

    function applyTemplate(tpl: (typeof QUICK_TEMPLATES)[number]) {
        setType(tpl.type);
        setTitle(tpl.title);
        setDescription(tpl.description);
        const found = directory.categories.find((c) => c.code === tpl.catCode);
        if (found) {
            setCategory(String(found.id));
            setRelatedDep(String(found.default_department_id));
        }
    }

    async function runAiClassify() {
        setAiBusy(true);
        try {
            const cls = await api<{
                category_id: number;
                category_name: string;
                confidence: number;
            }>("/ai/classify", "POST", { title, description });
            setAiSuggestion(cls);
            setCategory(String(cls.category_id));
            const found = directory.categories.find(
                (c) => c.id === cls.category_id,
            );
            if (found && !relatedDep) {
                setRelatedDep(String(found.default_department_id));
            }
        } finally {
            setAiBusy(false);
        }
    }

    async function runAiRewrite() {
        if (!title.trim() && !description.trim()) return;
        setRewriteBusy(true);
        try {
            const res = await api<{ title: string; description: string }>(
                "/ai/rewrite",
                "POST",
                { title, description, type },
            );
            if (res.title) setTitle(res.title);
            if (res.description) setDescription(res.description);
        } finally {
            setRewriteBusy(false);
        }
    }

    function toggleVoice() {
        setVoiceError("");
        if (listening && recognitionRef.current) {
            recognitionRef.current.stop();
            setListening(false);
            return;
        }
        const SpeechRecognition =
            (window as any).SpeechRecognition ||
            (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setVoiceError(
                "Trình duyệt hiện tại chưa hỗ trợ nhập giọng nói (khuyên dùng Chrome hoặc Edge).",
            );
            return;
        }
        const rec = new SpeechRecognition();
        rec.lang = "vi-VN";
        rec.continuous = false;
        rec.interimResults = false;
        rec.onresult = (event: any) => {
            const transcript = event.results?.[0]?.[0]?.transcript || "";
            if (transcript) {
                setDescription((prev) =>
                    prev ? prev.trimEnd() + " " + transcript : transcript,
                );
            }
        };
        rec.onerror = () => {
            setVoiceError("Không nhận được âm thanh từ micro.");
            setListening(false);
        };
        rec.onend = () => setListening(false);
        recognitionRef.current = rec;
        setListening(true);
        rec.start();
    }

    async function refreshVersion() {
        if (ticket) {
            reload?.();
            return;
        }
        if (!created) return;
        setBusy(true);
        try {
            const current = (
                await api<{ data: Ticket }>("/tickets/" + created.id)
            ).data;
            setCreated(current);
            if (current.status !== "DRAFT") navigate("/tickets/" + current.id);
            setError(null);
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    }

    async function save(submit: boolean) {
        setBusy(true);
        setError(null);
        setSuccess("");
        try {
            let current = ticket || created;
            if (!current) {
                const key = "draft-request-" + user.id;
                let uuid = sessionStorage.getItem(key);
                if (!uuid) {
                    uuid = crypto.randomUUID();
                    sessionStorage.setItem(key, uuid);
                }
                current = (
                    await api<{ data: Ticket }>("/tickets", "POST", {
                        client_request_id: uuid,
                        type,
                        is_anonymous: isAnonymous,
                    })
                ).data;
                setCreated(current);
            }
            const saved = await api<{ data: Ticket }>(
                "/tickets/" + current.id,
                "PUT",
                {
                    version: current.version,
                    type,
                    title: title || null,
                    description: description || null,
                    category_id: category ? Number(category) : null,
                    related_department_id: relatedDep
                        ? Number(relatedDep)
                        : null,
                    incident_time: incidentTime || null,
                    incident_location: incidentLocation || null,
                    is_anonymous: isAnonymous,
                },
            );
            setCreated(saved.data);
            current = saved.data;
            if (!ticket && pendingFiles.length > 0) {
                for (const file of pendingFiles) {
                    const form = new FormData();
                    form.set("file", file);
                    form.set("version", String(current.version));
                    await api(
                        "/tickets/" + current.id + "/attachments",
                        "POST",
                        form,
                    );
                }
                setPendingFiles([]);
            }
            if (submit)
                current = (
                    await api<{ data: Ticket }>(
                        "/tickets/" + current.id + "/submit",
                        "POST",
                        { version: current.version },
                    )
                ).data;
            sessionStorage.removeItem("draft-request-" + user.id);
            if (!ticket || submit) {
                reload?.();
                navigate("/tickets/" + current.id);
            } else {
                setSuccess("Đã lưu bản nháp.");
                reload?.();
            }
        } catch (e) {
            setError(e);
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            <PageHead
                title={ticket ? "Chỉnh sửa bản nháp" : "Tạo hồ sơ mới"}
                subtitle="Hỗ trợ mẫu nhanh, AI gợi ý phân loại, nhập giọng nói và chế độ ẩn danh."
            />
            <div className="detail-grid">
                <section className="card">
                    {!ticket && (
                        <div>
                            <p className="muted" style={{ marginBottom: 8 }}>
                                Mẫu gợi ý nhanh:
                            </p>
                            <div className="sv-templates">
                                {QUICK_TEMPLATES.map((tpl) => (
                                    <button
                                        key={tpl.label}
                                        type="button"
                                        className="sv-template-btn"
                                        onClick={() => applyTemplate(tpl)}
                                    >
                                        <Wand2 size={13} />
                                        {tpl.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <form
                        onSubmit={(e: React.FormEvent) => {
                            e.preventDefault();
                            save(false);
                        }}
                    >
                        <label>
                            Loại hồ sơ
                            <select
                                value={type}
                                onChange={(e) => setType(e.target.value)}
                            >
                                <option value="FEEDBACK">Phản ánh</option>
                                <option value="PROPOSAL">Kiến nghị</option>
                            </select>
                        </label>
                        <label>
                            Tiêu đề
                            <input
                                value={title}
                                maxLength={255}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Bạn muốn nhà trường hỗ trợ điều gì?"
                            />
                        </label>

                        {aiSuggestion && (
                            <div className="sv-ai-box">
                                <span>
                                    <Sparkles
                                        size={14}
                                        style={{
                                            display: "inline",
                                            marginRight: 6,
                                            color: "var(--sv-primary)",
                                        }}
                                    />
                                    AI gợi ý danh mục:{" "}
                                    <strong>{aiSuggestion.category_name}</strong>{" "}
                                    ({Math.round(aiSuggestion.confidence * 100)}
                                    %)
                                </span>
                                <button
                                    type="button"
                                    className="secondary compact"
                                    onClick={() => {
                                        setCategory(
                                            String(aiSuggestion.category_id),
                                        );
                                    }}
                                >
                                    Áp dụng
                                </button>
                            </div>
                        )}

                        {dupWarning && (
                            <div className="sv-ai-box warn">
                                <span>
                                    <AlertTriangle
                                        size={14}
                                        style={{
                                            display: "inline",
                                            marginRight: 6,
                                        }}
                                    />
                                    Cảnh báo AI: {dupWarning}
                                </span>
                            </div>
                        )}

                        <label>
                            <span
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                }}
                            >
                                <span>Danh mục</span>
                                <button
                                    type="button"
                                    className="text-button"
                                    disabled={aiBusy || (!title && !description)}
                                    onClick={runAiClassify}
                                    style={{ fontSize: 12 }}
                                >
                                    {aiBusy
                                        ? "AI đang phân tích…"
                                        : "✨ AI tự chọn danh mục"}
                                </button>
                            </span>
                            <select
                                aria-label="Danh mục"
                                value={category}
                                onChange={(e) => setCategory(e.target.value)}
                            >
                                <option value="">Chọn danh mục…</option>
                                {directory.categories.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label>
                            Đơn vị liên quan (nếu biết)
                            <select
                                aria-label="Đơn vị liên quan"
                                value={relatedDep}
                                onChange={(e) => setRelatedDep(e.target.value)}
                            >
                                <option value="">
                                    Chưa rõ / Để điều phối phân công
                                </option>
                                {directory.departments.map((d) => (
                                    <option key={d.id} value={d.id}>
                                        {d.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Thời gian sự việc (tùy chọn)
                            <input
                                value={incidentTime}
                                maxLength={100}
                                onChange={(e) =>
                                    setIncidentTime(e.target.value)
                                }
                                placeholder="VD: 14:30 ngày 02/12/2026"
                            />
                        </label>
                        <label>
                            Địa điểm sự việc (tùy chọn)
                            <input
                                value={incidentLocation}
                                maxLength={255}
                                onChange={(e) =>
                                    setIncidentLocation(e.target.value)
                                }
                                placeholder="VD: Phòng B201 / KTX Khu B"
                            />
                        </label>

                        <div className="sv-voice-row">
                            <span style={{ fontSize: 13, fontWeight: 600 }}>
                                Nội dung gốc
                            </span>
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                <button
                                    type="button"
                                    className="sv-voice-btn"
                                    disabled={rewriteBusy || (!title.trim() && !description.trim())}
                                    onClick={runAiRewrite}
                                >
                                    <Sparkles size={14} color="var(--sv-primary)" />
                                    {rewriteBusy ? "AI đang viết…" : "AI chuẩn hóa văn bản"}
                                </button>
                                <button
                                    type="button"
                                    className={
                                        "sv-voice-btn" +
                                        (listening ? " listening" : "")
                                    }
                                    onClick={toggleVoice}
                                >
                                    {listening ? (
                                        <>
                                            <MicOff size={14} /> Đang nghe… (Dừng)
                                        </>
                                    ) : (
                                        <>
                                            <Mic size={14} /> Nhập giọng nói
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                        {voiceError && (
                            <p className="muted" style={{ color: "var(--sv-danger)", fontSize: 12 }}>
                                {voiceError}
                            </p>
                        )}
                        <textarea
                            aria-label="Nội dung gốc"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            rows={8}
                            maxLength={10000}
                            placeholder="Mô tả sự việc, thời gian, địa điểm và mong muốn của bạn…"
                        />

                        <label className="sv-toggle-card">
                            <div>
                                <strong>
                                    <EyeOff size={15} /> Gửi dưới dạng ẩn danh
                                </strong>
                                <small>
                                    Che họ tên và MSSV của bạn trước cán bộ tiếp
                                    nhận và xử lý.
                                </small>
                            </div>
                            <input
                                type="checkbox"
                                checked={isAnonymous}
                                onChange={(e) =>
                                    setIsAnonymous(e.target.checked)
                                }
                            />
                        </label>

                        <ErrorBox error={error} />
                        {success && (
                            <div className="alert success" role="status">
                                {success}
                            </div>
                        )}
                        <div className="actions">
                            <button
                                className="secondary"
                                disabled={busy || refreshing}
                            >
                                {busy ? "Đang lưu…" : "Lưu nháp"}
                            </button>
                            <button
                                type="button"
                                className="primary"
                                disabled={busy || refreshing}
                                onClick={() => save(true)}
                            >
                                Gửi hồ sơ ↗
                            </button>
                            {(ticket || created) && (
                                <button
                                    type="button"
                                    className="text-button"
                                    disabled={busy || refreshing}
                                    onClick={refreshVersion}
                                >
                                    ↻ Tải lại phiên bản
                                </button>
                            )}
                        </div>
                    </form>
                </section>
                <aside>
                    <section className="card">
                        <h2>Minh chứng</h2>
                        {ticket ? (
                            <Attachments
                                files={ticket.attachments || []}
                                ticketId={ticket.id}
                                version={ticket.version}
                                editable={!refreshing}
                                done={() => reload?.()}
                            />
                        ) : (
                            <div style={{ display: "grid", gap: 10 }}>
                                <p className="muted" style={{ margin: 0 }}>
                                    Chọn tối đa 3 tệp minh chứng (PDF, JPG, PNG,
                                    DOC, DOCX · tối đa 5MB/tệp). Hệ thống sẽ tải
                                    lên cùng lúc khi bạn lưu hoặc gửi hồ sơ.
                                </p>
                                <label
                                    style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        padding: "10px 12px",
                                        border: "1px dashed var(--sv-border, #cbd5e1)",
                                        borderRadius: 10,
                                        cursor: "pointer",
                                        fontWeight: 600,
                                        fontSize: 13,
                                    }}
                                >
                                    ＋ Chọn ảnh / tệp minh chứng
                                    <input
                                        type="file"
                                        hidden
                                        multiple
                                        accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                                        onChange={(e) => {
                                            const picked = Array.from(
                                                e.target.files || [],
                                            );
                                            if (!picked.length) return;
                                            setPendingFiles((prev) =>
                                                [...prev, ...picked].slice(
                                                    0,
                                                    3,
                                                ),
                                            );
                                            e.target.value = "";
                                        }}
                                    />
                                </label>
                                {pendingFiles.length > 0 && (
                                    <div style={{ display: "grid", gap: 6 }}>
                                        {pendingFiles.map((f, idx) => (
                                            <div
                                                key={`${f.name}-${idx}`}
                                                style={{
                                                    display: "flex",
                                                    justifyContent:
                                                        "space-between",
                                                    alignItems: "center",
                                                    gap: 8,
                                                    padding: "6px 10px",
                                                    borderRadius: 8,
                                                    background:
                                                        "var(--sv-surface-subtle, #f8fafc)",
                                                    fontSize: 12,
                                                }}
                                            >
                                                <span
                                                    style={{
                                                        overflow: "hidden",
                                                        textOverflow:
                                                            "ellipsis",
                                                        whiteSpace: "nowrap",
                                                    }}
                                                >
                                                    📎 {f.name} (
                                                    {Math.ceil(f.size / 1024)}{" "}
                                                    KB)
                                                </span>
                                                <button
                                                    type="button"
                                                    className="text-button"
                                                    onClick={() =>
                                                        setPendingFiles(
                                                            (prev) =>
                                                                prev.filter(
                                                                    (_, i) =>
                                                                        i !==
                                                                        idx,
                                                                ),
                                                        )
                                                    }
                                                >
                                                    Xóa
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </section>
                    <section className="card soft">
                        <h2>Trước khi gửi</h2>
                        <p>
                            Kiểm tra thông tin chính xác và chọn danh mục phù
                            hợp. Hạn xử lý được tính theo danh mục tại thời điểm
                            gửi.
                        </p>
                        <p>
                            Nhà trường chỉ nhận hồ sơ khi bạn bấm “Gửi hồ sơ”.
                            Bản nháp chỉ bạn có quyền xem.
                        </p>
                    </section>
                </aside>
            </div>
        </>
    );
}
