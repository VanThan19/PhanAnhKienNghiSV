import re

CATEGORIES_MAP = {
    "HOC_BONG": {
        "id": 1,
        "name": "Học bổng và hỗ trợ",
        "keywords": ["học bổng", "hoc bong", "hỗ trợ", "miễn giảm", "học phí", "chính sách", "hoàn cảnh", "kinh phí", "trợ cấp"]
    },
    "KY_TUC_XA": {
        "id": 2,
        "name": "Ký túc xá",
        "keywords": ["ký túc xá", "ktx", "phòng ở", "vệ sinh", "giường", "điện nước", "bảo vệ ktx", "nước rò", "mất nước", "nội trú"]
    },
    "LICH_HOC": {
        "id": 3,
        "name": "Lịch học và lớp học",
        "keywords": ["lịch học", "thời khóa biểu", "trùng lịch", "lớp học phần", "mở lớp", "ca học", "thực hành", "phòng học", "đổi lịch"]
    },
    "DIEM_THI": {
        "id": 4,
        "name": "Điểm và kết quả học tập",
        "keywords": ["điểm", "điểm thi", "phúc khảo", "điểm quá trình", "chấm điểm", "kết quả", "bảng điểm", "rèn luyện", "thi lại"]
    },
    "TAI_KHOAN": {
        "id": 5,
        "name": "Tài khoản sinh viên",
        "keywords": ["tài khoản", "mật khẩu", "quên mật khẩu", "đăng nhập", "portal", "email trường", "wifi", "lỗi đăng nhập", "khóa tài khoản"]
    },
    "CO_SO_VAT_CHAT": {
        "id": 6,
        "name": "Cơ sở vật chất",
        "keywords": ["máy chiếu", "điều hòa", "quạt", "bàn ghế", "ánh sáng", "loa", "mic", "thang máy", "nhà vệ sinh", "hỏng", "cháy bóng", "bóng đèn"]
    }
}

def ai_classify_ticket(title: str, description: str) -> dict:
    """
    AI phân loại tự động nội dung đơn vào đúng danh mục nghiệp vụ.
    """
    text = f"{title or ''} {description or ''}".lower()
    best_cat = None
    max_score = 0

    for code, info in CATEGORIES_MAP.items():
        score = sum(1 for kw in info["keywords"] if kw in text)
        if score > max_score:
            max_score = score
            best_cat = {
                "category_id": info["id"],
                "category_code": code,
                "category_name": info["name"],
                "confidence": min(0.95, 0.5 + score * 0.15)
            }

    if not best_cat:
        best_cat = {
            "category_id": 1,
            "category_code": "HOC_BONG",
            "category_name": "Học bổng và hỗ trợ",
            "confidence": 0.5
        }
    return best_cat

def ai_summarize_ticket(text: str) -> str:
    """
    AI tóm tắt nội dung đơn dài cho cán bộ xử lý đọc nhanh.
    """
    if not text:
        return "Không có nội dung mô tả."
    
    clean_text = text.strip()
    sentences = [s.strip() for s in re.split(r'[.\n!?]+', clean_text) if len(s.strip()) > 10]
    
    if len(sentences) <= 2:
        return clean_text
    
    # Chọn câu nêu vấn đề và câu đề nghị
    summary = f"• Vấn đề: {sentences[0]}.\n• Yêu cầu: {sentences[-1]}."
    return summary

def ai_check_spam_or_duplicate(title: str, description: str, existing_tickets: list) -> dict:
    """
    AI phát hiện đơn trùng lặp nội dung hoặc spam lặp lại nhiều lần.
    """
    new_text = f"{title or ''} {description or ''}".lower()
    new_words = set(re.findall(r'\w+', new_text))
    
    if len(new_words) < 3:
        return {"is_spam": True, "reason": "Nội dung quá ngắn hoặc vô nghĩa.", "similarity": 1.0}

    for t in existing_tickets:
        old_text = f"{t.get('title') or ''} {t.get('description') or ''}".lower()
        old_words = set(re.findall(r'\w+', old_text))
        if not old_words:
            continue
        intersection = new_words.intersection(old_words)
        union = new_words.union(old_words)
        sim = len(intersection) / len(union) if union else 0
        if sim > 0.7:
            return {
                "is_spam": True,
                "is_duplicate": True,
                "duplicate_code": t.get("code"),
                "similarity": round(sim * 100, 1),
                "reason": f"Nội dung trùng lặp {round(sim*100)}% với đơn {t.get('code')}."
            }

    return {"is_spam": False, "is_duplicate": False, "similarity": 0.0}

def ai_chat_assistant(user_name: str, message: str) -> str:
    """
    Chatbot AI giải đáp và hướng dẫn sinh viên trực tiếp.
    """
    msg = message.lower().strip()
    if any(k in msg for k in ["chào", "hello", "hi", "bạn là ai"]):
        return f"Xin chào {user_name}! Tôi là Trợ lý AI của Cổng tiếp nhận phản ánh & kiến nghị sinh viên. Tôi có thể giúp bạn hướng dẫn nộp đơn, tra cứu quy trình xử lý, hoặc giải đáp các thắc mắc về học bổng, KTX, lịch học và cơ sở vật chất."
    
    if any(k in msg for k in ["học bổng", "xét học bổng"]):
        return "Để phản ánh về học bổng: Bạn hãy chọn loại hồ sơ 'Phản ánh', danh mục 'Học bổng và hỗ trợ', ghi rõ Mã số sinh viên, kỳ xét học bổng và đính kèm bảng điểm/chứng nhận rèn luyện (nếu có) nhé!"
        
    if any(k in msg for k in ["ktx", "ký túc xá", "nước", "điện"]):
        return "Đối với sự cố phòng Ký túc xá: Bạn hãy chọn danh mục 'Ký túc xá', ghi rõ Số phòng, Tòa nhà và mô tả chi tiết hư hỏng. Bộ phận quản lý KTX sẽ tiếp nhận và cử thợ kỹ thuật sửa chữa trong 24h - 48h."

    if any(k in msg for k in ["ẩn danh", "giấu tên", "bảo mật"]):
        return "Hệ thống hỗ trợ tính năng 'Chế độ ẩn danh'. Khi bạn tích chọn 'Gửi ẩn danh', thông tin cá nhân của bạn sẽ được mã hóa và không hiển thị cho cán bộ phòng ban, đảm bảo an toàn và bảo mật tuyệt đối cho sinh viên."

    if any(k in msg for k in ["mở lớp", "trùng lịch", "đăng ký môn"]):
        return "Với kiến nghị về mở thêm lớp học phần hoặc trùng lịch học: Bạn hãy chọn loại hồ sơ 'Kiến nghị' và gửi tới 'Phòng Đào tạo', kèm danh sách sinh viên có cùng nguyện vọng để được xem xét nhanh nhất."

    return "Cảm ơn câu hỏi của bạn! Bạn có thể tạo một đơn phản ánh hoặc kiến nghị trực tiếp trên hệ thống, AI sẽ tự động phân loại và chuyển ngay tới phòng ban có thẩm quyền để hỗ trợ bạn sớm nhất."



def ai_rewrite_formal(title: str, description: str, ticket_type: str = "FEEDBACK") -> dict:
    """
    AI chuẩn hóa văn phong phản ánh/kiến nghị của sinh viên thành văn bản hành chính - học đường lịch sự, rõ ràng.
    """
    raw_title = (title or "").strip()
    raw_desc = (description or "").strip()

    if not raw_desc and not raw_title:
        return {
            "title": raw_title,
            "description": raw_desc,
        }

    # Chuẩn hóa tiêu đề
    clean_title = raw_title
    if clean_title:
        clean_title = clean_title[0].upper() + clean_title[1:]
        if not any(clean_title.lower().startswith(p) for p in ("phản ánh", "kiến nghị", "đề nghị", "đề xuất")):
            prefix = "Kiến nghị về việc: " if ticket_type == "PROPOSAL" else "Phản ánh về việc: "
            clean_title = prefix + clean_title[0].lower() + clean_title[1:]
    else:
        clean_title = "Kiến nghị hỗ trợ sinh viên" if ticket_type == "PROPOSAL" else "Phản ánh vấn đề cần hỗ trợ"

    # Chuẩn hóa nội dung
    body = raw_desc or raw_title
    body = re.sub(r'\bko\b|\bk\b', 'không', body, flags=re.IGNORECASE)
    body = re.sub(r'\bdc\b', 'được', body, flags=re.IGNORECASE)
    body = re.sub(r'\bvs\b', 'với', body, flags=re.IGNORECASE)
    body = re.sub(r'\bmn\b', 'mọi người', body, flags=re.IGNORECASE)
    body = body.strip()
    if body:
        body = body[0].upper() + body[1:]
        if body[-1] not in ".!?":
            body += "."

    closing = (
        "Kính mong Quý Đơn vị xem xét, tạo điều kiện hỗ trợ để đảm bảo quyền lợi và chất lượng học tập cho sinh viên."
        if ticket_type == "PROPOSAL"
        else "Kính đề nghị Quý Đơn vị sớm kiểm tra, xử lý và phản hồi kết quả để sinh viên yên tâm học tập."
    )

    formal_desc = (
        f"Kính gửi Ban Giám hiệu và Quý Phòng/Ban chuyên môn,\n\n"
        f"Em xin phép trình bày nội dung như sau:\n"
        f"{body}\n\n"
        f"{closing}\n"
        f"Em xin trân trọng cảm ơn!"
    )
    return {
        "title": clean_title,
        "description": formal_desc,
    }
