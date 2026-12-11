import os
import sys
from datetime import datetime, timezone, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from backend.database import get_connection, hash_pw


def run_seed():
    conn, db_type = get_connection()
    c = conn.cursor()
    print(f"Đang nạp dữ liệu demo vào database ({db_type})...")

    now = datetime.now(timezone.utc)

    # 1. Cập nhật thông tin sinh viên mẫu
    c.execute("""
        UPDATE users
        SET class_name = COALESCE(class_name, ?),
            faculty = COALESCE(faculty, ?),
            phone = COALESCE(phone, ?)
        WHERE email = 'student1@demo.local'
    """, ("KTPM2024", "Công nghệ thông tin", "0912345678"))

    c.execute("""
        UPDATE users
        SET class_name = COALESCE(class_name, ?),
            faculty = COALESCE(faculty, ?),
            phone = COALESCE(phone, ?)
        WHERE email = 'student2@demo.local'
    """, ("QTKD2024", "Quản trị kinh doanh", "0987654321"))

    # Lấy ID các user đại diện
    def uid(email):
        c.execute("SELECT id FROM users WHERE email = ?", (email,))
        r = c.fetchone()
        return r[0] if r else None

    st1 = uid("student1@demo.local")
    st2 = uid("student2@demo.local") or st1
    coord = uid("coordinator@demo.local") or st1
    sf1 = uid("staff1@demo.local") or coord
    sf3 = uid("staff3@demo.local") or sf1
    sf4 = uid("staff4@demo.local") or sf1

    # Lấy danh sách category id theo code
    c.execute("SELECT code, id, default_department_id FROM categories")
    cats = {r[0]: (r[1], r[2]) for r in c.fetchall()}

    # Danh sách hồ sơ demo phong phú cho mọi trạng thái
    # (req_id, code, student_id, type, title, desc, cat_code, status, dep_id, staff_id, priority, days_ago, score, comment)
    demo_tickets = [
        ("demo-seed-001", "PA-2026-0101", st1, "FEEDBACK",
         "Điều hòa phòng học B204 không mát vào buổi chiều",
         "Em phản ánh điều hòa tại phòng B204 khu giảng đường B chỉ thổi gió nhẹ và có tiếng ồn lớn từ đầu tuần. Mong bộ phận cơ sở vật chất kiểm tra bảo trì trước lịch học tuần tới.",
         "CO_SO_VAT_CHAT", "IN_PROGRESS", 1, sf1, "HIGH", 3, None, None),

        ("demo-seed-002", "PA-2026-0102", st1, "FEEDBACK",
         "Đề nghị bổ sung thông tin minh chứng xét học bổng khuyến khích",
         "Em đã nộp bảng điểm rèn luyện bản PDF nhưng hệ thống chưa cập nhật điểm cộng hoạt động tình nguyện cấp khoa. Kính nhờ Phòng CTSV đối soát giúp em.",
         "HOC_BONG", "WAITING_STUDENT", 1, sf1, "URGENT", 4, None, None),

        ("demo-seed-003", "PA-2026-0103", st1, "PROPOSAL",
         "Kiến nghị mở thêm lớp thực hành môn Kiến trúc thiết kế phần mềm",
         "Hiện tại các lớp thực hành buổi chiều đều đã hết chỗ, có khoảng 30 sinh viên K24 bị trùng lịch. Kính đề nghị Phòng Đào tạo xem xét mở thêm 1 nhóm thực hành ca tối.",
         "LICH_HOC", "ASSIGNED", 2, sf3, "NORMAL", 2, None, None),

        ("demo-seed-004", "PA-2026-0104", st1, "FEEDBACK",
         "Cổng thông tin sinh viên báo lỗi khi tải bảng điểm học kỳ",
         "Khi em đăng nhập vào mục Tra cứu điểm trên cổng thông tin thì nhận thông báo lỗi kết nối máy chủ. Mong Trung tâm CNTT kiểm tra khắc phục.",
         "TAI_KHOAN", "SUBMITTED", None, None, "HIGH", 1, None, None),

        ("demo-seed-005", "PA-2026-0105", st1, "FEEDBACK",
         "Sửa chữa đèn hành lang tầng 3 nhà B3 Ký túc xá",
         "Đèn hành lang khu vực từ phòng 302 đến 308 bị cháy bóng gây tối vào ban đêm, ảnh hưởng đi lại của sinh viên nội trú.",
         "KY_TUC_XA", "RESOLVED", 1, sf1, "NORMAL", 6, None, None),

        ("demo-seed-006", "PA-2026-0106", st1, "FEEDBACK",
         "Phúc khảo điểm quá trình môn Cơ sở dữ liệu",
         "Điểm bài kiểm tra giữa kỳ trên hệ thống nhập nhầm từ 8.5 thành 5.8. Em đã đối chiếu với giảng viên bộ môn và xin cập nhật lại điểm chính thức.",
         "DIEM_THI", "CLOSED", 2, sf3, "HIGH", 12, 5, "Phòng Đào tạo và giảng viên xử lý rất nhanh, minh bạch!"),

        ("demo-seed-007", "PA-2026-0107", st1, "FEEDBACK",
         "Đăng ký cấp lại thẻ sinh viên bị mất",
         "Em bị thất lạc thẻ sinh viên tuần trước và muốn hỏi thủ tục làm lại thẻ mới.",
         "TAI_KHOAN", "CLOSED", 3, sf4, "LOW", 15, 4, "Đã được hướng dẫn chi tiết và nhận thẻ đúng hẹn."),

        ("demo-seed-008", "PA-2026-0108", st1, "PROPOSAL",
         "Đề xuất kéo dài giờ mở cửa thư viện mùa thi",
         "Vào giai đoạn ôn thi cuối kỳ, sinh viên có nhu cầu tự học rất cao. Mong nhà trường xem xét mở cửa phòng đọc đến 21h30 các ngày trong tuần.",
         "CO_SO_VAT_CHAT", "REJECTED", None, None, "LOW", 9, None, None),

        ("demo-seed-009", None, st1, "FEEDBACK",
         "Góp ý cải thiện tốc độ Wi-Fi tại giảng đường C",
         "Em đang tổng hợp thêm kết quả đo tốc độ mạng tại các tầng nhà C để gửi kèm minh chứng.",
         "TAI_KHOAN", "DRAFT", None, None, "NORMAL", 0, None, None),

        ("demo-seed-010", "PA-2026-0109", st2, "FEEDBACK",
         "Kiểm tra vòi nước phòng vệ sinh tầng 2 KTX A1",
         "Vòi nước bị rò rỉ liên tục từ tối qua, đề nghị ban quản lý KTX kiểm tra sửa chữa.",
         "KY_TUC_XA", "IN_PROGRESS", 1, sf1, "HIGH", 2, None, None),

        ("demo-seed-011", "PA-2026-0110", st2, "PROPOSAL",
         "Đề xuất bổ sung ổ cắm điện tại khu tự học tầng 1",
         "Khu tự học mới có nhiều bàn nhưng thiếu ổ cắm cho laptop sinh viên.",
         "CO_SO_VAT_CHAT", "SUBMITTED", None, None, "NORMAL", 1, None, None),

        ("demo-seed-012", "PA-2026-0111", st2, "FEEDBACK",
         "Hỗ trợ kích hoạt lại tài khoản email sinh viên",
         "Email sinh viên bị khóa do nhập sai mật khẩu nhiều lần, kính nhờ Trung tâm CNTT mở lại.",
         "TAI_KHOAN", "CLOSED", 3, sf4, "NORMAL", 10, 5, "Mở khóa tài khoản chỉ sau 2 giờ gửi phản ánh."),
    ]

    inserted = 0
    for item in demo_tickets:
        (req_id, code, s_id, t_type, title, desc, cat_code, status,
         dep_id, staff_id, priority, days_ago, score, rating_comment) = item

        c.execute("SELECT id FROM tickets WHERE client_request_id = ?", (req_id,))
        if c.fetchone():
            continue

        cat_id, default_dep = cats.get(cat_code, (1, 1))
        created_dt = now - timedelta(days=days_ago, hours=2)
        submitted_dt = None if status == "DRAFT" else (now - timedelta(days=days_ago))
        due_dt = None if status == "DRAFT" else (submitted_dt + timedelta(days=7))
        resolved_dt = (now - timedelta(days=max(0, days_ago - 2))) if status in ("RESOLVED", "CLOSED") else None
        closed_dt = (now - timedelta(days=max(0, days_ago - 3))) if status == "CLOSED" else None
        paused_dt = (now - timedelta(hours=6)).isoformat() if status == "WAITING_STUDENT" else None

        c.execute("""
            INSERT INTO tickets (
                code, student_id, client_request_id, type, title, description,
                category_id, related_department_id, incident_time, incident_location,
                status, assigned_department_id, assigned_staff_id, priority,
                submitted_at, due_at, resolved_at, closed_at, sla_paused_at,
                version, created_at, updated_at, is_anonymous, ai_summary, ai_category, is_spam
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 0, ?, ?, 0)
        """, (
            code, s_id, req_id, t_type, title, desc,
            cat_id, dep_id or default_dep, "Trong tuần học hiện tại", "Khuôn viên trường",
            status, dep_id, staff_id, priority,
            submitted_dt.isoformat() if submitted_dt else None,
            due_dt.isoformat() if due_dt else None,
            resolved_dt.isoformat() if resolved_dt else None,
            closed_dt.isoformat() if closed_dt else None,
            paused_dt,
            created_dt.isoformat(),
            (closed_dt or resolved_dt or submitted_dt or created_dt).isoformat(),
            f"Tóm tắt AI: {title}",
            cat_code
        ))

        tid = c.lastrowid if db_type == "sqlite" else None
        if not tid:
            c.execute("SELECT @@IDENTITY")
            tid = int(c.fetchone()[0])

        inserted += 1
        if status == "DRAFT":
            continue

        # Lịch sử trạng thái
        t_time = submitted_dt
        c.execute("""
            INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
            VALUES (?, NULL, 'SUBMITTED', ?, ?, ?)
        """, (tid, s_id, "Sinh viên gửi hồ sơ trực tuyến", t_time.isoformat()))

        if status == "REJECTED":
            t_time += timedelta(hours=4)
            c.execute("""
                INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
                VALUES (?, 'SUBMITTED', 'REJECTED', ?, ?, ?)
            """, (tid, coord, "Thư viện đã có kế hoạch điều chỉnh theo thông báo chung học kỳ.", t_time.isoformat()))
            c.execute("""
                INSERT INTO notifications (user_id, ticket_id, event_type, title, body, created_at)
                VALUES (?, ?, 'reject', ?, ?, ?)
            """, (s_id, tid, f"Hồ sơ {code} đã có phản hồi từ điều phối", "Lý do: Thư viện đã có kế hoạch theo thông báo chung.", t_time.isoformat()))
            continue

        if status in ("ASSIGNED", "IN_PROGRESS", "WAITING_STUDENT", "RESOLVED", "CLOSED"):
            t_time += timedelta(hours=2)
            c.execute("""
                INSERT INTO ticket_assignments (ticket_id, to_department_id, to_staff_id, assigned_by, reason, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
            """, (tid, dep_id, staff_id, coord, "Phân công đúng đơn vị chuyên trách xử lý", t_time.isoformat()))
            c.execute("""
                INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
                VALUES (?, 'SUBMITTED', 'ASSIGNED', ?, ?, ?)
            """, (tid, coord, "Điều phối viên phân công phòng ban", t_time.isoformat()))

        if status in ("IN_PROGRESS", "WAITING_STUDENT", "RESOLVED", "CLOSED"):
            t_time += timedelta(hours=3)
            c.execute("""
                INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
                VALUES (?, 'ASSIGNED', 'IN_PROGRESS', ?, ?, ?)
            """, (tid, staff_id, "Cán bộ tiếp nhận và bắt đầu xử lý", t_time.isoformat()))

        if status == "WAITING_STUDENT":
            t_time += timedelta(hours=2)
            c.execute("""
                INSERT INTO ticket_messages (ticket_id, author_id, kind, visibility, body, created_at)
                VALUES (?, ?, 'INFO_REQUEST', 'STUDENT_VISIBLE', ?, ?)
            """, (tid, staff_id, "Vui lòng bổ sung giấy xác nhận hoạt động tình nguyện có dấu của Đoàn/Khoa để phòng đối soát.", t_time.isoformat()))
            c.execute("""
                INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
                VALUES (?, 'IN_PROGRESS', 'WAITING_STUDENT', ?, ?, ?)
            """, (tid, staff_id, "Yêu cầu sinh viên bổ sung minh chứng (tạm dừng SLA)", t_time.isoformat()))
            c.execute("""
                INSERT INTO notifications (user_id, ticket_id, event_type, title, body, created_at)
                VALUES (?, ?, 'request-information', ?, ?, ?)
            """, (s_id, tid, f"Hồ sơ {code} cần bổ sung thông tin", "Cán bộ yêu cầu bổ sung giấy xác nhận hoạt động.", t_time.isoformat()))

        if status in ("RESOLVED", "CLOSED"):
            t_time += timedelta(hours=12)
            c.execute("""
                INSERT INTO ticket_messages (ticket_id, author_id, kind, visibility, body, created_at)
                VALUES (?, ?, 'RESOLUTION', 'STUDENT_VISIBLE', ?, ?)
            """, (tid, staff_id, "Đơn vị đã kiểm tra và hoàn tất xử lý theo đúng kiến nghị của sinh viên.", t_time.isoformat()))
            c.execute("""
                INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
                VALUES (?, 'IN_PROGRESS', 'RESOLVED', ?, ?, ?)
            """, (tid, staff_id, "Đã trả lời kết quả giải quyết chính thức", t_time.isoformat()))
            c.execute("""
                INSERT INTO notifications (user_id, ticket_id, event_type, title, body, created_at)
                VALUES (?, ?, 'resolve', ?, ?, ?)
            """, (s_id, tid, f"Hồ sơ {code} đã có kết quả giải quyết", "Mời bạn xem kết quả và đánh giá mức độ hài lòng.", t_time.isoformat()))

        if status == "CLOSED" and score:
            t_time += timedelta(hours=4)
            c.execute("""
                INSERT INTO ticket_ratings (ticket_id, score, comment, created_at)
                VALUES (?, ?, ?, ?)
            """, (tid, score, rating_comment, t_time.isoformat()))
            c.execute("""
                INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
                VALUES (?, 'RESOLVED', 'CLOSED', ?, ?, ?)
            """, (tid, s_id, f"Sinh viên đánh giá {score}/5 sao và đóng hồ sơ", t_time.isoformat()))

    # Thêm thông báo chưa đọc mẫu cho student1 nếu còn ít
    c.execute("SELECT COUNT(*) FROM notifications WHERE user_id = ?", (st1,))
    if c.fetchone()[0] == 0:
        c.execute("""
            INSERT INTO notifications (user_id, ticket_id, event_type, title, body, created_at)
            VALUES (?, NULL, 'system', 'Chào mừng đến với Student Voice', 'Bạn có thể gửi phản ánh và theo dõi tiến độ xử lý trực tuyến tại đây.', ?)
        """, (st1, now.isoformat()))

    conn.commit()
    conn.close()
    print(f"Hoàn tất! Đã thêm {inserted} hồ sơ demo mới (bỏ qua các hồ sơ đã tồn tại).")


if __name__ == "__main__":
    run_seed()
