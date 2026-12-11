import React, { useState } from "react";
import { Bot, Send, Sparkles, X } from "lucide-react";
import { api } from "../api";

type ChatMessage = {
    role: "user" | "assistant";
    text: string;
};

const QUICK_PROMPTS = [
    "Hỏi về xét học bổng",
    "Báo sự cố Ký túc xá",
    "Chế độ gửi ẩn danh là gì?",
    "Đề xuất mở thêm lớp học phần",
];

export function AiChatbot({ userName }: { userName: string }) {
    const [open, setOpen] = useState(false);
    const [input, setInput] = useState("");
    const [busy, setBusy] = useState(false);
    const [messages, setMessages] = useState<ChatMessage[]>([
        {
            role: "assistant",
            text: `Xin chào ${userName}! Tôi là Trợ lý AI của Student Voice. Bạn cần tôi tư vấn về thủ tục, chọn phòng ban hay cách gửi phản ánh nào?`,
        },
    ]);

    async function send(text: string) {
        const clean = text.trim();
        if (!clean || busy) return;
        setMessages((prev) => [...prev, { role: "user", text: clean }]);
        setInput("");
        setBusy(true);
        try {
            const res = await api<{ reply: string }>("/ai/chat", "POST", {
                message: clean,
            });
            setMessages((prev) => [
                ...prev,
                { role: "assistant", text: res.reply },
            ]);
        } catch {
            setMessages((prev) => [
                ...prev,
                {
                    role: "assistant",
                    text: "Xin lỗi, kết nối tới Trợ lý AI đang bị gián đoạn. Bạn vui lòng thử lại nhé.",
                },
            ]);
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            {open && (
                <section
                    className="sv-chatbot-panel"
                    aria-label="Trợ lý AI Student Voice"
                >
                    <div className="sv-chatbot-head">
                        <strong>
                            <Sparkles size={16} /> Trợ lý AI Student Voice
                        </strong>
                        <button
                            type="button"
                            aria-label="Đóng trợ lý AI"
                            onClick={() => setOpen(false)}
                        >
                            <X size={16} />
                        </button>
                    </div>
                    <div className="sv-chatbot-msgs">
                        {messages.map((m, idx) => (
                            <div key={idx} className={"sv-chat-bubble " + m.role}>
                                {m.text}
                            </div>
                        ))}
                        {busy && (
                            <div className="sv-chat-bubble assistant">
                                Đang suy nghĩ…
                            </div>
                        )}
                    </div>
                    <div className="sv-chat-chips">
                        {QUICK_PROMPTS.map((q) => (
                            <button
                                key={q}
                                type="button"
                                className="sv-chat-chip"
                                disabled={busy}
                                onClick={() => send(q)}
                            >
                                {q}
                            </button>
                        ))}
                    </div>
                    <form
                        className="sv-chatbot-form"
                        onSubmit={(e) => {
                            e.preventDefault();
                            send(input);
                        }}
                    >
                        <input
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Nhập câu hỏi cho AI…"
                            disabled={busy}
                        />
                        <button type="submit" disabled={busy || !input.trim()}>
                            <Send size={15} />
                        </button>
                    </form>
                </section>
            )}
            <button
                type="button"
                className="sv-chatbot-fab"
                onClick={() => setOpen((o) => !o)}
            >
                <Bot size={18} />
                <span>{open ? "Đóng AI" : "Trợ lý AI"}</span>
            </button>
        </>
    );
}
