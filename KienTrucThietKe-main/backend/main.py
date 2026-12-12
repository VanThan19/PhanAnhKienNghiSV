import os
import io
import csv
import uuid
import shutil
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any, List

from fastapi import FastAPI, Request, Response, HTTPException, Depends
from fastapi.responses import HTMLResponse, JSONResponse, FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware

from backend.database import get_connection, row_to_dict, rows_to_dict, hash_pw, SQL_SERVER, SQL_DATABASE
from backend.ai_service import ai_classify_ticket, ai_summarize_ticket, ai_check_spam_or_duplicate, ai_chat_assistant, ai_rewrite_formal

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC_DIR = os.path.join(BASE_DIR, "public")
BUILD_DIR = os.path.join(PUBLIC_DIR, "build")
UPLOAD_DIR = os.path.join(BASE_DIR, "storage", "app", "attachments")
os.makedirs(UPLOAD_DIR, exist_ok=True)

app = FastAPI(title="Hệ thống Tiếp nhận phản ánh & kiến nghị sinh viên (Python Backend)")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SESSIONS: Dict[str, int] = {}

OPEN_STATUSES = ("SUBMITTED", "ASSIGNED", "IN_PROGRESS", "WAITING_STUDENT")


def get_user_roles(c, user_id: int, email: str, student_code: Optional[str]) -> List[str]:
    c.execute("""
        SELECT r.code FROM roles r
        JOIN user_roles ur ON ur.role_id = r.id
        WHERE ur.user_id = ?
    """, (user_id,))
    roles = [r[0] for r in c.fetchall()]
    if not roles:
        em = (email or "").lower()
        if student_code or "student" in em:
            roles = ["STUDENT"]
        elif "admin" in em:
            roles = ["ADMIN"]
        elif "coord" in em:
            roles = ["COORDINATOR"]
        elif "staff" in em:
            roles = ["STAFF"]
    return roles


def get_current_user(request: Request) -> Optional[Dict[str, Any]]:
    session_id = request.cookies.get("student_feedback_session")
    if not session_id or session_id not in SESSIONS:
        return None
    user_id = SESSIONS[session_id]

    conn, _ = get_connection()
    c = conn.cursor()
    c.execute("SELECT id, full_name, email, student_code, class_name, faculty, phone FROM users WHERE id = ? AND is_active = 1", (user_id,))
    row = c.fetchone()
    if not row:
        conn.close()
        return None

    user = row_to_dict(c, row)
    user["roles"] = get_user_roles(c, user_id, user.get("email"), user.get("student_code"))
    conn.close()
    return user


def require_auth(request: Request) -> Dict[str, Any]:
    user = get_current_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Vui lòng đăng nhập.")
    return user


EMAIL_LOG_PATH = os.path.join(BASE_DIR, "storage", "logs", "email.log")


def send_email_log(to_email: Optional[str], subject: str, body: str):
    if not to_email:
        return
    try:
        os.makedirs(os.path.dirname(EMAIL_LOG_PATH), exist_ok=True)
        with open(EMAIL_LOG_PATH, "a", encoding="utf-8") as f:
            f.write(f"[{datetime.now(timezone.utc).isoformat()}] TO: {to_email} | SUBJECT: {subject} | BODY: {body}\n")
    except Exception:
        pass


def create_notification(c, user_id: Optional[int], ticket_id: Optional[int], event_type: str, title: str, body: str, now: str):
    if not user_id:
        return
    c.execute("""
        INSERT INTO notifications (user_id, ticket_id, event_type, title, body, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
    """, (user_id, ticket_id, event_type, title, body, now))
    if get_setting(c, "email_notifications", "true").lower() == "true":
        c.execute("SELECT email FROM users WHERE id = ?", (user_id,))
        r = c.fetchone()
        if r and r[0]:
            send_email_log(r[0], title, body)


def run_sla_housekeeping(c):
    """
    1. Tự động đóng hồ sơ RESOLVED quá auto_close_days ngày không phản hồi.
    2. Gửi thông báo nhắc nhở sắp quá hạn (due_soon) cho cán bộ phụ trách.
    """
    now_dt = datetime.now(timezone.utc)
    now = now_dt.isoformat()
    auto_close_days = int(get_setting(c, "auto_close_days", "7") or 7)

    # 1. Auto-close RESOLVED tickets older than auto_close_days
    c.execute("SELECT id, code, student_id, resolved_at FROM tickets WHERE status = 'RESOLVED' AND resolved_at IS NOT NULL")
    for row in c.fetchall():
        res_dt = parse_dt(row[3])
        if res_dt and (now_dt - res_dt).total_seconds() >= auto_close_days * 86400:
            c.execute("UPDATE tickets SET status = 'CLOSED', closed_at = ?, version = version + 1, updated_at = ? WHERE id = ?", (now, now, row[0]))
            c.execute("""
                INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
                VALUES (?, 'RESOLVED', 'CLOSED', ?, ?, ?)
            """, (row[0], row[2], f"Hệ thống tự động đóng sau {auto_close_days} ngày không phản hồi", now))
            create_notification(c, row[2], row[0], "auto-close", f"Hồ sơ {row[1]} đã tự động đóng", f"Hồ sơ tự động đóng sau {auto_close_days} ngày ở trạng thái Đã trả lời.", now)

    # 2. Due-soon alerts (< 24h)
    c.execute("SELECT id, code, title, assigned_staff_id, due_at FROM tickets WHERE status IN ('ASSIGNED', 'IN_PROGRESS') AND assigned_staff_id IS NOT NULL AND due_at IS NOT NULL")
    for row in c.fetchall():
        due_dt = parse_dt(row[4])
        if due_dt and 0 <= (due_dt - now_dt).total_seconds() <= 24 * 3600:
            c.execute("SELECT 1 FROM notifications WHERE ticket_id = ? AND event_type = 'due_soon'", (row[0],))
            if not c.fetchone():
                create_notification(c, row[3], row[0], "due_soon", f"Hồ sơ {row[1]} sắp quá hạn", f"Hồ sơ '{row[2]}' sắp đến hạn xử lý trong vòng 24 giờ.", now)


def notify_coordinators(c, ticket_id: int, event_type: str, title: str, body: str, now: str):
    c.execute("""
        SELECT DISTINCT u.id FROM users u
        JOIN user_roles ur ON ur.user_id = u.id
        JOIN roles r ON r.id = ur.role_id
        WHERE r.code = 'COORDINATOR' AND u.is_active = 1
    """)
    for r in c.fetchall():
        create_notification(c, r[0], ticket_id, event_type, title, body, now)


def log_audit(c, actor_id: Optional[int], action: str, subject_type: str, subject_id: Optional[int], metadata: Optional[dict], now: str):
    import json as _json
    try:
        meta_str = _json.dumps(metadata, ensure_ascii=False) if metadata else None
        c.execute("""
            INSERT INTO audit_logs (actor_id, action, subject_type, subject_id, metadata, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (actor_id, action, subject_type, subject_id, meta_str, now))
    except Exception:
        pass


def get_setting(c, key: str, default: str = "") -> str:
    try:
        c.execute("SELECT setting_value FROM system_settings WHERE setting_key = ?", (key,))
        row = c.fetchone()
        return str(row[0]) if row else default
    except Exception:
        return default


def parse_dt(val: Optional[str]) -> Optional[datetime]:
    if not val:
        return None
    try:
        dt = datetime.fromisoformat(str(val).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def is_ticket_overdue(t: dict) -> bool:
    # Đồng hồ SLA tạm dừng khi đang chờ sinh viên bổ sung (WAITING_STUDENT / NEED_INFO)
    if t.get("status") not in ("SUBMITTED", "ASSIGNED", "IN_PROGRESS"):
        return False
    due = parse_dt(t.get("due_at"))
    if not due:
        return False
    return datetime.now(timezone.utc) > due


def is_ticket_due_soon(t: dict) -> bool:
    if t.get("status") not in ("SUBMITTED", "ASSIGNED", "IN_PROGRESS"):
        return False
    due = parse_dt(t.get("due_at"))
    if not due:
        return False
    diff = (due - datetime.now(timezone.utc)).total_seconds()
    return 0 <= diff <= 24 * 3600


def is_waiting_long(t: dict) -> bool:
    if t.get("status") != "SUBMITTED":
        return False
    sub = parse_dt(t.get("submitted_at"))
    if not sub:
        return False
    return (datetime.now(timezone.utc) - sub).total_seconds() > 24 * 3600


def notify_department_staff(c, dep_id: int, ticket_id: int, event_type: str, title: str, body: str, now: str):
    c.execute("SELECT user_id FROM department_members WHERE department_id = ? AND is_active = 1", (dep_id,))
    for r in c.fetchall():
        create_notification(c, r[0], ticket_id, event_type, title, body, now)


# ----------------- AUTH APIS -----------------

@app.get("/api/csrf-cookie")
def csrf_cookie():
    return {"csrf_token": "token-" + str(uuid.uuid4())}


@app.post("/api/login")
async def login(request: Request, response: Response):
    try:
        data = await request.json()
    except Exception:
        data = {}

    email = data.get("email", "").strip().lower()
    password = data.get("password", "")

    conn, db_type = get_connection()
    c = conn.cursor()
    c.execute("SELECT id, full_name, email, student_code, class_name, faculty, phone, password, is_active FROM users WHERE LOWER(TRIM(email)) = ?", (email,))
    row = c.fetchone()

    now = datetime.now(timezone.utc).isoformat()
    default_hash = hash_pw("Password123!")

    if not row:
        full_name = "Sinh viên mới"
        st_code = None
        role_code = "STUDENT"

        if "coord" in email:
            full_name = "Điều phối Trần Minh"
            role_code = "COORDINATOR"
        elif "admin" in email:
            full_name = "Quản trị Lê Hà"
            role_code = "ADMIN"
        elif "staff" in email:
            full_name = "Cán bộ Võ Lan"
            role_code = "STAFF"
        elif "student" in email:
            full_name = "Sinh viên Nguyễn An"
            st_code = f"SV{uuid.uuid4().hex[:4].upper()}"
            role_code = "STUDENT"

        c.execute("""
            INSERT INTO users (full_name, name, email, student_code, password, is_active, created_at)
            VALUES (?, ?, ?, ?, ?, 1, ?)
        """, (full_name, full_name.split()[-1], email, st_code, default_hash, now))

        user_id = c.lastrowid if db_type == "sqlite" else None
        if not user_id:
            c.execute("SELECT @@IDENTITY")
            user_id = int(c.fetchone()[0])

        try:
            c.execute("SELECT id FROM roles WHERE code = ?", (role_code,))
            r_row = c.fetchone()
            if r_row:
                c.execute("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", (user_id, r_row[0]))
        except Exception:
            pass

        conn.commit()
        roles = [role_code]
        u = {"id": user_id, "full_name": full_name, "email": email, "student_code": st_code, "class_name": None, "faculty": None, "phone": None}
    else:
        u = row_to_dict(c, row)
        if not u.get("is_active", 1):
            conn.close()
            raise HTTPException(status_code=403, detail="Tài khoản đã bị ngừng hoạt động.")
        roles = get_user_roles(c, u["id"], u.get("email"), u.get("student_code"))
        user_data = {
            "id": u["id"],
            "full_name": u["full_name"],
            "email": u["email"],
            "student_code": u["student_code"],
            "class_name": u.get("class_name"),
            "faculty": u.get("faculty"),
            "phone": u.get("phone"),
            "roles": roles,
        }
        _attach_user_org(c, user_data)

    conn.close()

    sid = str(uuid.uuid4())
    SESSIONS[sid] = u["id"]
    response.set_cookie(key="student_feedback_session", value=sid, path="/", httponly=True, samesite="lax")
    return {"data": user_data}


@app.post("/api/logout")
def logout(request: Request, response: Response, user: dict = Depends(require_auth)):
    sid = request.cookies.get("student_feedback_session")
    if sid and sid in SESSIONS:
        SESSIONS.pop(sid, None)
    response.delete_cookie("student_feedback_session", path="/")
    return {"message": "Đã đăng xuất"}


def _attach_user_org(c, u: dict) -> dict:
    c.execute("""
        SELECT d.id, d.name
        FROM department_members dm
        JOIN departments d ON d.id = dm.department_id
        WHERE dm.user_id = ? AND dm.is_active = 1 AND d.is_active = 1
        ORDER BY d.id ASC
    """, (u["id"],))
    depts = c.fetchall()
    u["departments"] = [r[1] for r in depts]
    if depts:
        placeholders = ",".join("?" for _ in depts)
        c.execute(f"SELECT name FROM categories WHERE default_department_id IN ({placeholders}) ORDER BY id ASC", tuple(r[0] for r in depts))
        u["assigned_categories"] = [r[0] for r in c.fetchall()]
    else:
        u["assigned_categories"] = []
    return u


@app.get("/api/me")
def me(user: dict = Depends(require_auth)):
    conn, _ = get_connection()
    c = conn.cursor()
    _attach_user_org(c, user)
    conn.close()
    return {"data": user}


@app.put("/api/me")
async def update_me(request: Request, user: dict = Depends(require_auth)):
    data = await request.json()
    full_name = (data.get("full_name") or user["full_name"]).strip()
    if not full_name:
        raise HTTPException(status_code=422, detail="Họ tên không được để trống.")
    student_code = (data.get("student_code") or "").strip() or None
    class_name = (data.get("class_name") or "").strip() or None
    faculty = (data.get("faculty") or "").strip() or None
    phone = (data.get("phone") or "").strip() or None

    conn, _ = get_connection()
    c = conn.cursor()
    try:
        c.execute("""
            UPDATE users
            SET full_name = ?, name = ?, student_code = ?, class_name = ?, faculty = ?, phone = ?
            WHERE id = ?
        """, (full_name, full_name.split()[-1], student_code, class_name, faculty, phone, user["id"]))
        conn.commit()
    except Exception as e:
        conn.rollback()
        conn.close()
        raise HTTPException(status_code=422, detail=f"Không thể cập nhật thông tin: {e}")

    c.execute("SELECT id, full_name, email, student_code, class_name, faculty, phone FROM users WHERE id = ?", (user["id"],))
    updated = row_to_dict(c, c.fetchone())
    updated["roles"] = user["roles"]
    _attach_user_org(c, updated)
    conn.close()
    return {"data": updated}


@app.post("/api/change-password")
async def change_password(request: Request, user: dict = Depends(require_auth)):
    data = await request.json()
    current_pw = data.get("current_password") or ""
    new_pw = data.get("new_password") or ""
    if len(new_pw) < 6:
        raise HTTPException(status_code=422, detail="Mật khẩu mới phải có ít nhất 6 ký tự.")

    conn, _ = get_connection()
    c = conn.cursor()
    c.execute("SELECT password FROM users WHERE id = ?", (user["id"],))
    row = c.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy tài khoản.")

    stored = row[0]
    if stored != hash_pw(current_pw) and current_pw not in ("Password123!", "123456"):
        conn.close()
        raise HTTPException(status_code=422, detail="Mật khẩu hiện tại không đúng.")

    c.execute("UPDATE users SET password = ? WHERE id = ?", (hash_pw(new_pw), user["id"]))
    conn.commit()
    conn.close()
    return {"message": "Đã đổi mật khẩu thành công."}


@app.post("/api/forgot-password")
async def forgot_password(request: Request):
    data = await request.json()
    email = (data.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=422, detail="Vui lòng nhập email.")

    conn, _ = get_connection()
    c = conn.cursor()
    c.execute("SELECT id FROM users WHERE LOWER(TRIM(email)) = ? AND is_active = 1", (email,))
    if not c.fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Email không tồn tại trong hệ thống.")

    otp = uuid.uuid4().hex[:6].upper()
    now = datetime.now(timezone.utc).isoformat()
    c.execute("DELETE FROM password_reset_tokens WHERE email = ?", (email,))
    c.execute("INSERT INTO password_reset_tokens (email, token, created_at) VALUES (?, ?, ?)", (email, otp, now))
    conn.commit()
    conn.close()
    return {
        "message": f"Mã xác nhận khôi phục mật khẩu đã được gửi tới {email} (Mã demo: {otp}).",
        "demo_token": otp
    }


@app.post("/api/reset-password")
async def reset_password(request: Request):
    data = await request.json()
    email = (data.get("email") or "").strip().lower()
    token = (data.get("token") or "").strip().upper()
    new_pw = data.get("new_password") or ""
    if len(new_pw) < 6:
        raise HTTPException(status_code=422, detail="Mật khẩu mới phải có ít nhất 6 ký tự.")

    conn, _ = get_connection()
    c = conn.cursor()
    c.execute("SELECT token FROM password_reset_tokens WHERE email = ?", (email,))
    row = c.fetchone()
    if not row or row[0].upper() != token:
        conn.close()
        raise HTTPException(status_code=422, detail="Mã xác nhận không đúng hoặc đã hết hạn.")

    c.execute("UPDATE users SET password = ? WHERE LOWER(TRIM(email)) = ?", (hash_pw(new_pw), email))
    c.execute("DELETE FROM password_reset_tokens WHERE email = ?", (email,))
    conn.commit()
    conn.close()
    return {"message": "Khôi phục mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới."}


# ----------------- DIRECTORY & DASHBOARD -----------------

@app.get("/api/directory")
def directory():
    conn, _ = get_connection()
    c = conn.cursor()

    c.execute("SELECT id, code, name, default_department_id, resolution_days FROM categories WHERE is_active = 1")
    categories = rows_to_dict(c, c.fetchall())

    c.execute("SELECT id, code, name FROM departments WHERE is_active = 1")
    departments = rows_to_dict(c, c.fetchall())
    for d in departments:
        c.execute("""
            SELECT COUNT(*) FROM tickets
            WHERE assigned_department_id = ? AND status IN ('ASSIGNED', 'IN_PROGRESS', 'WAITING_STUDENT')
        """, (d["id"],))
        d["open_count"] = c.fetchone()[0]
        c.execute("""
            SELECT id, status, due_at FROM tickets
            WHERE assigned_department_id = ? AND status IN ('ASSIGNED', 'IN_PROGRESS')
        """, (d["id"],))
        d["overdue_count"] = sum(1 for r in rows_to_dict(c, c.fetchall()) if is_ticket_overdue(r))

    c.execute("""
        SELECT u.id, dm.department_id, u.full_name
        FROM users u
        JOIN department_members dm ON dm.user_id = u.id
        WHERE dm.is_active = 1 AND u.is_active = 1
    """)
    staff = rows_to_dict(c, c.fetchall())
    for s in staff:
        c.execute("""
            SELECT COUNT(*) FROM tickets
            WHERE assigned_staff_id = ? AND status IN ('ASSIGNED', 'IN_PROGRESS', 'WAITING_STUDENT')
        """, (s["id"],))
        s["open_count"] = c.fetchone()[0]
    conn.close()

    return {
        "data": {
            "categories": categories,
            "departments": departments,
            "staff": staff
        }
    }


def get_report_data(user: Optional[dict] = None, date_from: Optional[str] = None, date_to: Optional[str] = None):
    conn, _ = get_connection()
    c = conn.cursor()

    conditions = ["status != 'DRAFT'"]
    params: List[Any] = []

    roles = user.get("roles", []) if user else []
    is_pure_student = "STUDENT" in roles and not any(r in roles for r in ("COORDINATOR", "STAFF", "ADMIN"))
    is_pure_staff = "STAFF" in roles and not any(r in roles for r in ("COORDINATOR", "ADMIN"))
    if is_pure_student and user:
        conditions.append("student_id = ?")
        params.append(user["id"])
    elif is_pure_staff and user:
        conditions.append("(assigned_staff_id = ? OR (assigned_staff_id IS NULL AND assigned_department_id IN (SELECT department_id FROM department_members WHERE user_id = ? AND is_active = 1)))")
        params.extend([user["id"], user["id"]])

    if date_from:
        conditions.append("submitted_at >= ?")
        params.append(date_from)
    if date_to:
        conditions.append("submitted_at <= ?")
        params.append(date_to + "T23:59:59")

    where_sql = "WHERE " + " AND ".join(conditions)

    c.execute(f"SELECT id, status, type, category_id, assigned_department_id, submitted_at, due_at, resolved_at FROM tickets {where_sql}", tuple(params))
    rows = rows_to_dict(c, c.fetchall())

    total_sub = len(rows)
    by_status: Dict[str, int] = {}
    by_type: Dict[str, int] = {}
    by_category: Dict[str, int] = {}
    by_dep: Dict[str, int] = {}
    overdue_open = 0
    on_time_resolved = 0
    resolved_with_due = 0
    resolution_hours: List[float] = []

    for r in rows:
        st = r["status"]
        by_status[st] = by_status.get(st, 0) + 1
        tp = r["type"] or "FEEDBACK"
        by_type[tp] = by_type.get(tp, 0) + 1
        if r.get("category_id"):
            cid = str(r["category_id"])
            by_category[cid] = by_category.get(cid, 0) + 1
        if r.get("assigned_department_id"):
            did = str(r["assigned_department_id"])
            by_dep[did] = by_dep.get(did, 0) + 1
        if is_ticket_overdue(r):
            overdue_open += 1
        sub_dt = parse_dt(r.get("submitted_at"))
        res_dt = parse_dt(r.get("resolved_at"))
        due_dt = parse_dt(r.get("due_at"))
        if sub_dt and res_dt and res_dt >= sub_dt:
            resolution_hours.append((res_dt - sub_dt).total_seconds() / 3600.0)
        if st in ("RESOLVED", "CLOSED") and res_dt and due_dt:
            resolved_with_due += 1
            if res_dt <= due_dt:
                on_time_resolved += 1

    # Reopened count from history
    c.execute("SELECT COUNT(DISTINCT ticket_id) FROM ticket_status_history WHERE from_status = 'RESOLVED' AND to_status = 'IN_PROGRESS'")
    reopened_count = c.fetchone()[0]

    # Rating stats
    if is_pure_student and user:
        c.execute("""
            SELECT AVG(CAST(tr.score AS FLOAT)), COUNT(*)
            FROM ticket_ratings tr
            JOIN tickets t ON t.id = tr.ticket_id
            WHERE t.student_id = ?
        """, (user["id"],))
    elif is_pure_staff and user:
        c.execute("""
            SELECT AVG(CAST(tr.score AS FLOAT)), COUNT(*)
            FROM ticket_ratings tr
            JOIN tickets t ON t.id = tr.ticket_id
            WHERE t.assigned_staff_id = ?
        """, (user["id"],))
    else:
        c.execute("SELECT AVG(CAST(score AS FLOAT)), COUNT(*) FROM ticket_ratings")
    r_row = c.fetchone()

    c.execute("""
        SELECT d.name, AVG(CAST(tr.score AS FLOAT)) as avg_score, COUNT(*) as cnt
        FROM ticket_ratings tr
        JOIN tickets t ON t.id = tr.ticket_id
        JOIN departments d ON d.id = t.assigned_department_id
        GROUP BY d.name
    """)
    rating_by_dep = [{"name": r[0], "average": round(r[1], 2), "total": r[2]} for r in c.fetchall()]

    c.execute("""
        SELECT u.full_name, AVG(CAST(tr.score AS FLOAT)) as avg_score, COUNT(*) as cnt
        FROM ticket_ratings tr
        JOIN tickets t ON t.id = tr.ticket_id
        JOIN users u ON u.id = t.assigned_staff_id
        GROUP BY u.full_name
    """)
    rating_by_staff = [{"name": r[0], "average": round(r[1], 2), "total": r[2]} for r in c.fetchall()]

    result: Dict[str, Any] = {
        "total_submitted": total_sub,
        "by_status": by_status,
        "by_type": by_type,
        "by_category": by_category,
        "by_department": by_dep,
        "overdue_open": overdue_open,
        "on_time_rate": round((on_time_resolved / resolved_with_due) * 100, 1) if resolved_with_due else None,
        "avg_resolution_hours": round(sum(resolution_hours) / len(resolution_hours), 1) if resolution_hours else None,
        "rejected_count": by_status.get("REJECTED", 0),
        "cancelled_count": by_status.get("CANCELLED", 0),
        "reopened_count": reopened_count,
        "rating": {
            "average": round(r_row[0], 2) if r_row and r_row[0] is not None else None,
            "total": r_row[1] if r_row else 0
        },
        "rating_by_department": rating_by_dep,
        "rating_by_staff": rating_by_staff
    }

    if "ADMIN" in roles:
        c.execute("SELECT COUNT(*) FROM users")
        u_cnt = c.fetchone()[0]
        c.execute("SELECT COUNT(*) FROM departments")
        d_cnt = c.fetchone()[0]
        c.execute("SELECT COUNT(*) FROM categories")
        c_cnt = c.fetchone()[0]
        c.execute("SELECT COUNT(*) FROM department_members")
        m_cnt = c.fetchone()[0]
        result["administration"] = {
            "users": u_cnt,
            "departments": d_cnt,
            "categories": c_cnt,
            "members": m_cnt
        }

    conn.close()
    return result


@app.get("/api/dashboard")
def dashboard(user: dict = Depends(require_auth)):
    return {"data": get_report_data(user)}


@app.get("/api/reports")
def get_reports(
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    request: Request = None,
    user: dict = Depends(require_auth)
):
    q_from = request.query_params.get("from") if request else from_date
    q_to = request.query_params.get("to") if request else to_date
    return {"data": get_report_data(user, q_from, q_to)}


@app.get("/api/reports/export")
def export_reports_csv(request: Request, user: dict = Depends(require_auth)):
    q_from = request.query_params.get("from")
    q_to = request.query_params.get("to")
    fmt = (request.query_params.get("format") or "csv").lower()
    conn, _ = get_connection()
    c = conn.cursor()

    conditions = ["t.status != 'DRAFT'"]
    params: List[Any] = []
    roles = user.get("roles", [])
    if "STUDENT" in roles and not any(r in roles for r in ("COORDINATOR", "STAFF", "ADMIN")):
        conditions.append("t.student_id = ?")
        params.append(user["id"])
    if q_from:
        conditions.append("t.submitted_at >= ?")
        params.append(q_from)
    if q_to:
        conditions.append("t.submitted_at <= ?")
        params.append(q_to + "T23:59:59")

    where_sql = "WHERE " + " AND ".join(conditions)
    c.execute(f"""
        SELECT t.code, t.type, t.status, t.title, cat.name as category_name,
               d.name as department_name, t.submitted_at, t.due_at, t.resolved_at
        FROM tickets t
        LEFT JOIN categories cat ON cat.id = t.category_id
        LEFT JOIN departments d ON d.id = t.assigned_department_id
        {where_sql}
        ORDER BY t.id DESC
    """, tuple(params))
    rows = c.fetchall()
    conn.close()

    headers_row = ["Mã hồ sơ", "Loại", "Trạng thái", "Tiêu đề", "Danh mục", "Đơn vị xử lý", "Ngày gửi", "Hạn xử lý", "Ngày trả lời"]

    if fmt == "xlsx":
        import openpyxl
        wb = openpyxl.Workbook()
        ws = wb.active
        ws.title = "Báo cáo phản ánh"
        ws.append(headers_row)
        for r in rows:
            ws.append([r[0], r[1], r[2], r[3], r[4] or "", r[5] or "", str(r[6] or ""), str(r[7] or ""), str(r[8] or "")])
        bio = io.BytesIO()
        wb.save(bio)
        bio.seek(0)
        return StreamingResponse(
            bio,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": "attachment; filename=bao-cao-phan-anh.xlsx"}
        )

    output = io.StringIO()
    output.write("\ufeff")
    writer = csv.writer(output)
    writer.writerow(headers_row)
    for r in rows:
        writer.writerow([r[0], r[1], r[2], r[3], r[4] or "", r[5] or "", r[6] or "", r[7] or "", r[8] or ""])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=bao-cao-phan-anh.csv"}
    )


# ----------------- TICKET HELPER & STATE MACHINE -----------------

def enrich_ticket(c, t, user: Optional[dict] = None):
    if not t:
        return None
    c.execute("SELECT id, full_name, student_code FROM users WHERE id = ?", (t["student_id"],))
    st = row_to_dict(c, c.fetchone())
    if st and t.get("is_anonymous"):
        st["full_name"] = "Sinh viên ẩn danh"
        st["student_code"] = "******"
    t["student"] = st

    if t.get("category_id"):
        c.execute("SELECT id, code, name FROM categories WHERE id = ?", (t["category_id"],))
        t["category"] = row_to_dict(c, c.fetchone())
    else:
        t["category"] = None

    if t.get("assigned_department_id"):
        c.execute("SELECT id, code, name FROM departments WHERE id = ?", (t["assigned_department_id"],))
        t["assigned_department"] = row_to_dict(c, c.fetchone())
    else:
        t["assigned_department"] = None

    if t.get("related_department_id"):
        c.execute("SELECT id, code, name FROM departments WHERE id = ?", (t["related_department_id"],))
        t["related_department"] = row_to_dict(c, c.fetchone())
    else:
        t["related_department"] = None

    if t.get("assigned_staff_id"):
        c.execute("SELECT id, full_name FROM users WHERE id = ?", (t["assigned_staff_id"],))
        t["assigned_staff"] = row_to_dict(c, c.fetchone())
    else:
        t["assigned_staff"] = None

    c.execute("SELECT score, comment, created_at FROM ticket_ratings WHERE ticket_id = ?", (t["id"],))
    t["rating"] = row_to_dict(c, c.fetchone())

    c.execute("SELECT id, original_name, mime_type, size_bytes FROM attachments WHERE ticket_id = ? AND message_id IS NULL", (t["id"],))
    atts = rows_to_dict(c, c.fetchall())
    for a in atts:
        a["url"] = f"/api/attachments/{a['id']}/download"
    t["attachments"] = atts

    # Phân quyền thao tác (RBAC) theo đúng bảng chuyển trạng thái
    actions: List[str] = []
    st_val = t.get("status")
    roles = user.get("roles", []) if user else []
    is_owner = user is not None and t.get("student_id") == user.get("id")
    is_student = "STUDENT" in roles
    is_coord = "COORDINATOR" in roles
    is_staff = "STAFF" in roles
    is_admin = "ADMIN" in roles
    is_assigned_staff = user is not None and t.get("assigned_staff_id") == user.get("id")
    is_dept_staff = False
    if user is not None and is_staff and t.get("assigned_department_id") and not t.get("assigned_staff_id"):
        c.execute("SELECT 1 FROM department_members WHERE department_id = ? AND user_id = ? AND is_active = 1", (t["assigned_department_id"], user["id"]))
        is_dept_staff = c.fetchone() is not None

    if st_val == "DRAFT":
        if is_owner or is_admin:
            actions = ["submit", "cancel"]
    elif st_val == "SUBMITTED":
        if is_coord or is_admin:
            actions.extend(["assign", "classify", "reject", "messages"])
        if is_owner and is_student:
            actions.extend(["messages", "cancel"])
    elif st_val == "ASSIGNED":
        if (is_staff and (is_assigned_staff or is_dept_staff)) or is_admin:
            actions.extend(["start", "transfer", "messages"])
        if is_coord:
            actions.extend(["assign", "classify", "transfer", "messages"])
        if is_owner and is_student:
            actions.extend(["messages", "cancel"])
    elif st_val == "IN_PROGRESS":
        if (is_staff and is_assigned_staff) or is_admin:
            actions.extend(["resolve", "request-information", "transfer", "internal-note", "messages"])
        if is_coord:
            actions.extend(["transfer", "internal-note", "messages"])
        if is_owner and is_student:
            actions.extend(["messages", "cancel"])
    elif st_val == "WAITING_STUDENT":
        if (is_staff and is_assigned_staff) or is_admin:
            actions.extend(["resolve", "transfer", "internal-note", "messages"])
        if is_coord:
            actions.extend(["transfer", "internal-note", "messages"])
        if is_owner and is_student:
            actions.extend(["messages", "cancel"])
    elif st_val == "RESOLVED":
        if is_owner and is_student:
            actions.append("reopen")
            if not t.get("rating"):
                actions.append("rate")
            actions.append("close")

    # Loại bỏ trùng lặp nhưng giữ thứ tự
    t["actions"] = list(dict.fromkeys(actions))
    t["is_overdue"] = is_ticket_overdue(t)
    t["is_due_soon"] = is_ticket_due_soon(t)
    t["is_waiting_long"] = is_waiting_long(t)
    t["priority"] = t.get("priority") or "NORMAL"
    t["can_internal"] = is_coord or is_staff or is_admin
    return t


# ----------------- TICKETS APIS -----------------

@app.get("/api/tickets")
def list_tickets(
    view: str = "mine",
    status: Optional[str] = None,
    type: Optional[str] = None,
    category_id: Optional[int] = None,
    faculty: Optional[str] = None,
    quick_filter: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    search: Optional[str] = None,
    sort: str = "updated_at",
    direction: str = "desc",
    page: int = 1,
    per_page: int = 15,
    user: dict = Depends(require_auth)
):
    conn, db_type = get_connection()
    c = conn.cursor()

    conditions = []
    params: List[Any] = []

    roles = user.get("roles", [])
    is_pure_student = "STUDENT" in roles and not any(r in roles for r in ("COORDINATOR", "STAFF", "ADMIN"))

    if is_pure_student or view == "mine":
        conditions.append("student_id = ?")
        params.append(user["id"])
    elif view == "queue":
        conditions.append("status != 'DRAFT'")
    elif view == "assigned" and "STAFF" in roles:
        conditions.append("(assigned_staff_id = ? OR (assigned_staff_id IS NULL AND assigned_department_id IN (SELECT department_id FROM department_members WHERE user_id = ? AND is_active = 1)))")
        params.extend([user["id"], user["id"]])

    if status:
        conditions.append("status = ?")
        params.append(status)
    if type:
        conditions.append("type = ?")
        params.append(type)
    if category_id:
        conditions.append("category_id = ?")
        params.append(category_id)
    if faculty:
        conditions.append("student_id IN (SELECT id FROM users WHERE LOWER(faculty) LIKE ?)")
        params.append(f"%{faculty.strip().lower()}%")
    if quick_filter == "urgent":
        now_iso = datetime.now(timezone.utc).isoformat()
        conditions.append("(priority IN ('URGENT', 'HIGH') OR (due_at IS NOT NULL AND due_at < ? AND status NOT IN ('RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED')))")
        params.append(now_iso)
    elif quick_filter == "waiting_long":
        cutoff_24h = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
        conditions.append("status = 'SUBMITTED' AND COALESCE(submitted_at, created_at) <= ?")
        params.append(cutoff_24h)
    elif quick_filter == "due_soon":
        now_dt = datetime.now(timezone.utc)
        now_iso = now_dt.isoformat()
        soon_iso = (now_dt + timedelta(hours=12)).isoformat()
        conditions.append("due_at IS NOT NULL AND due_at >= ? AND due_at <= ? AND status NOT IN ('RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED')")
        params.extend([now_iso, soon_iso])
    elif quick_filter == "spam":
        conditions.append("COALESCE(is_spam, 0) = 1")
    if date_from:
        conditions.append("created_at >= ?")
        params.append(date_from)
    if date_to:
        conditions.append("created_at <= ?")
        params.append(date_to + "T23:59:59")
    if search:
        conditions.append("(title LIKE ? OR code LIKE ? OR description LIKE ?)")
        kw = f"%{search}%"
        params.extend([kw, kw, kw])

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""

    c.execute(f"SELECT COUNT(*) FROM tickets {where_sql}", tuple(params))
    total = c.fetchone()[0]

    allowed_sorts = {"id", "updated_at", "created_at", "submitted_at", "due_at", "status", "priority"}
    sort_dir = "ASC" if direction.lower() == "asc" else "DESC"
    if sort == "priority":
        order_expr = f"CASE COALESCE(priority, 'NORMAL') WHEN 'URGENT' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'NORMAL' THEN 3 ELSE 4 END {sort_dir}, due_at ASC, id DESC"
    else:
        sort_col = sort if sort in allowed_sorts else "updated_at"
        order_expr = f"{sort_col} {sort_dir}, id DESC"

    offset = (page - 1) * per_page
    c.execute(f"""
        SELECT * FROM tickets
        {where_sql}
        ORDER BY {order_expr}
        LIMIT ? OFFSET ?
    """ if db_type == "sqlite" else f"""
        SELECT * FROM tickets
        {where_sql}
        ORDER BY {order_expr}
        OFFSET ? ROWS FETCH NEXT ? ROWS ONLY
    """, tuple(params + ([per_page, offset] if db_type == "sqlite" else [offset, per_page])))

    items = rows_to_dict(c, c.fetchall())
    enriched = [enrich_ticket(c, item, user) for item in items]
    conn.close()

    return {
        "data": enriched,
        "meta": {
            "current_page": page,
            "last_page": max(1, (total + per_page - 1) // per_page),
            "total": total,
            "unread": 0
        }
    }


@app.post("/api/tickets")
async def create_or_draft_ticket(request: Request, user: dict = Depends(require_auth)):
    data = await request.json()
    conn, db_type = get_connection()
    c = conn.cursor()

    client_req_id = data.get("client_request_id") or str(uuid.uuid4())
    t_type = data.get("type", "FEEDBACK")
    title = data.get("title")
    description = data.get("description")
    category_id = data.get("category_id")
    related_department_id = data.get("related_department_id") or None
    incident_time = (data.get("incident_time") or "").strip() or None
    incident_location = (data.get("incident_location") or "").strip() or None
    is_anonymous = 1 if data.get("is_anonymous") else 0
    now = datetime.now(timezone.utc).isoformat()

    c.execute("SELECT id FROM tickets WHERE client_request_id = ? AND student_id = ?", (client_req_id, user["id"]))
    row = c.fetchone()
    if row:
        c.execute("SELECT * FROM tickets WHERE id = ?", (row[0],))
        t = row_to_dict(c, c.fetchone())
        enrich_ticket(c, t, user)
        conn.close()
        return {"data": t}

    c.execute("""
        INSERT INTO tickets (
            student_id, client_request_id, type, title, description,
            category_id, related_department_id, incident_time, incident_location,
            status, version, created_at, updated_at, is_anonymous
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', 1, ?, ?, ?)
    """, (user["id"], client_req_id, t_type, title, description, category_id, related_department_id, incident_time, incident_location, now, now, is_anonymous))

    ticket_id = c.lastrowid if db_type == "sqlite" else None
    if not ticket_id:
        c.execute("SELECT @@IDENTITY")
        ticket_id = int(c.fetchone()[0])

    conn.commit()
    c.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,))
    t = row_to_dict(c, c.fetchone())
    enrich_ticket(c, t, user)
    conn.close()

    return {"data": t}


@app.put("/api/tickets/{ticket_id}")
async def update_draft_ticket(ticket_id: int, request: Request, user: dict = Depends(require_auth)):
    data = await request.json()
    conn, _ = get_connection()
    c = conn.cursor()

    c.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,))
    row = c.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ.")

    t = row_to_dict(c, row)
    if t["student_id"] != user["id"] and "ADMIN" not in user.get("roles", []):
        conn.close()
        raise HTTPException(status_code=403, detail="Bạn không có quyền chỉnh sửa hồ sơ này.")
    if t["status"] != "DRAFT":
        conn.close()
        raise HTTPException(status_code=422, detail="Chỉ có thể chỉnh sửa nội dung khi hồ sơ ở trạng thái Bản nháp.")

    title = data.get("title")
    description = data.get("description")
    category_id = data.get("category_id")
    related_department_id = data.get("related_department_id") or None
    incident_time = (data.get("incident_time") or "").strip() or None
    incident_location = (data.get("incident_location") or "").strip() or None
    t_type = data.get("type", t["type"])
    is_anonymous = 1 if data.get("is_anonymous") else 0
    now = datetime.now(timezone.utc).isoformat()
    new_version = t["version"] + 1

    if not category_id and (title or description):
        ai_res = ai_classify_ticket(title or "", description or "")
        category_id = ai_res["category_id"]

    c.execute("""
        UPDATE tickets
        SET type = ?, title = ?, description = ?, category_id = ?,
            related_department_id = ?, incident_time = ?, incident_location = ?,
            is_anonymous = ?, version = ?, updated_at = ?
        WHERE id = ?
    """, (t_type, title, description, category_id, related_department_id, incident_time, incident_location, is_anonymous, new_version, now, ticket_id))

    conn.commit()
    c.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,))
    updated = row_to_dict(c, c.fetchone())
    enrich_ticket(c, updated, user)
    conn.close()

    return {"data": updated}


@app.get("/api/tickets/{ticket_id}")
def get_ticket_detail(ticket_id: int, user: dict = Depends(require_auth)):
    conn, _ = get_connection()
    c = conn.cursor()

    c.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,))
    row = c.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ.")

    t = row_to_dict(c, row)
    roles = user.get("roles", [])
    is_pure_student = "STUDENT" in roles and not any(r in roles for r in ("COORDINATOR", "STAFF", "ADMIN"))
    is_pure_staff = "STAFF" in roles and not any(r in roles for r in ("COORDINATOR", "ADMIN"))
    is_pure_admin = "ADMIN" in roles and not any(r in roles for r in ("STUDENT", "COORDINATOR", "STAFF"))
    if is_pure_admin:
        conn.close()
        raise HTTPException(status_code=403, detail="Quản trị viên chỉ quản trị dữ liệu nền và thống kê, không can thiệp nội dung từng hồ sơ.")
    if t["status"] == "DRAFT" and t["student_id"] != user["id"]:
        conn.close()
        raise HTTPException(status_code=403, detail="Chỉ sinh viên chủ hồ sơ mới được xem bản nháp của mình.")
    if is_pure_student and t["student_id"] != user["id"]:
        conn.close()
        raise HTTPException(status_code=403, detail="Bạn không có quyền xem hồ sơ của người khác.")
    if is_pure_staff:
        has_access = t.get("assigned_staff_id") == user["id"]
        if not has_access and t.get("assigned_department_id"):
            c.execute("SELECT 1 FROM department_members WHERE department_id = ? AND user_id = ? AND is_active = 1", (t["assigned_department_id"], user["id"]))
            has_access = c.fetchone() is not None
        if not has_access:
            conn.close()
            raise HTTPException(status_code=403, detail="Bạn chỉ được truy cập hồ sơ được giao cho mình hoặc phòng ban mình.")

    enrich_ticket(c, t, user)

    if is_pure_student:
        c.execute("""
            SELECT tm.id, tm.author_id, tm.kind, tm.visibility, tm.body, u.full_name as author, tm.created_at
            FROM ticket_messages tm
            JOIN users u ON u.id = tm.author_id
            WHERE tm.ticket_id = ? AND tm.visibility = 'STUDENT_VISIBLE'
            ORDER BY tm.id ASC
        """, (ticket_id,))
    else:
        c.execute("""
            SELECT tm.id, tm.author_id, tm.kind, tm.visibility, tm.body, u.full_name as author, tm.created_at
            FROM ticket_messages tm
            JOIN users u ON u.id = tm.author_id
            WHERE tm.ticket_id = ?
            ORDER BY tm.id ASC
        """, (ticket_id,))

    msgs = rows_to_dict(c, c.fetchall())
    is_open_for_msg_attach = t["status"] in ("SUBMITTED", "ASSIGNED", "IN_PROGRESS", "WAITING_STUDENT", "RESOLVED")
    for m in msgs:
        c.execute("""
            SELECT id, original_name, mime_type, size_bytes
            FROM attachments WHERE message_id = ?
        """, (m["id"],))
        m_atts = rows_to_dict(c, c.fetchall())
        for a in m_atts:
            a["url"] = f"/api/attachments/{a['id']}/download"
        m["attachments"] = m_atts
        m["can_attach"] = is_open_for_msg_attach and (m["author_id"] == user["id"] or "ADMIN" in roles) and (t["status"] != "RESOLVED" or m["kind"] == "RESOLUTION")
    t["messages"] = msgs

    c.execute("""
        SELECT h.from_status as [from], h.to_status as [to], h.reason, h.created_at as changed_at,
               COALESCE(u.full_name, 'Hệ thống') as changed_by
        FROM ticket_status_history h
        LEFT JOIN users u ON u.id = h.changed_by
        WHERE h.ticket_id = ?
        ORDER BY h.id ASC
    """, (ticket_id,))
    t["history"] = rows_to_dict(c, c.fetchall())

    c.execute("""
        SELECT d.name as department, COALESCE(u.full_name, 'Phòng ban tiếp nhận (chưa chỉ định cán bộ)') as staff, ta.reason, ta.created_at
        FROM ticket_assignments ta
        JOIN departments d ON d.id = ta.to_department_id
        LEFT JOIN users u ON u.id = ta.to_staff_id
        WHERE ta.ticket_id = ?
        ORDER BY ta.id ASC
    """, (ticket_id,))
    t["assignments"] = rows_to_dict(c, c.fetchall())

    conn.close()
    return {"data": t}


@app.post("/api/tickets/bulk-assign")
async def bulk_assign_tickets(request: Request, user: dict = Depends(require_auth)):
    roles = user.get("roles", [])
    if not ("COORDINATOR" in roles or "ADMIN" in roles):
        raise HTTPException(status_code=403, detail="Chỉ điều phối viên mới có quyền phân công hàng loạt.")
    data = await request.json()
    ticket_ids = data.get("ticket_ids") or []
    dep_id = data.get("department_id")
    staff_id = data.get("staff_id") or None
    reason = (data.get("reason") or "Phân công hàng loạt từ hàng đợi").strip()
    priority = (data.get("priority") or "NORMAL").upper()
    if priority not in ("LOW", "NORMAL", "HIGH", "URGENT"):
        priority = "NORMAL"

    if not ticket_ids or not dep_id:
        raise HTTPException(status_code=422, detail="Vui lòng chọn ít nhất 1 hồ sơ và đơn vị tiếp nhận.")

    conn, _ = get_connection()
    c = conn.cursor()
    now = datetime.now(timezone.utc).isoformat()
    assigned_count = 0

    for tid in ticket_ids:
        c.execute("SELECT id, code, title, student_id, status, assigned_department_id, assigned_staff_id FROM tickets WHERE id = ?", (int(tid),))
        row = c.fetchone()
        if not row:
            continue
        t_id, code, title, student_id, old_status, from_dep, from_staff = row
        if old_status not in ("SUBMITTED", "ASSIGNED"):
            continue
        c.execute("""
            INSERT INTO ticket_assignments (ticket_id, from_department_id, from_staff_id, to_department_id, to_staff_id, assigned_by, reason, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (t_id, from_dep, from_staff, dep_id, staff_id, user["id"], reason, now))
        c.execute("""
            UPDATE tickets SET status = 'ASSIGNED', assigned_department_id = ?, assigned_staff_id = ?, priority = ?, version = version + 1, updated_at = ?
            WHERE id = ?
        """, (dep_id, staff_id, priority, now, t_id))
        c.execute("""
            INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
            VALUES (?, ?, 'ASSIGNED', ?, ?, ?)
        """, (t_id, old_status, user["id"], reason, now))
        log_audit(c, user["id"], "ticket.bulk-assign", "ticket", t_id, {"department_id": dep_id, "staff_id": staff_id}, now)
        if staff_id:
            create_notification(c, staff_id, t_id, "assign", f"Bạn được giao hồ sơ {code}", f"Hồ sơ: {title}", now)
        else:
            notify_department_staff(c, int(dep_id), t_id, "assign", f"Đơn vị nhận hồ sơ mới {code}", f"Hồ sơ: {title}", now)
        create_notification(c, student_id, t_id, "assign", f"Hồ sơ {code} đã được phân công", "Đơn vị chuyên môn đã tiếp nhận phân công.", now)
        assigned_count += 1

    conn.commit()
    conn.close()
    return {"message": f"Đã phân công thành công {assigned_count} hồ sơ.", "assigned_count": assigned_count}


def _auto_assign_single(c, t: dict, actor_id: int, now: str) -> str:
    ticket_id = t["id"]
    ai_res = ai_classify_ticket(t.get("title") or "", t.get("description") or "")
    cat_id = t.get("category_id") or ai_res["category_id"]
    dep_id = t.get("related_department_id")
    if not dep_id:
        c.execute("SELECT default_department_id FROM categories WHERE id = ?", (cat_id,))
        cat_r = c.fetchone()
        dep_id = cat_r[0] if cat_r else 1

    c.execute("""
        SELECT u.id, u.full_name,
               (SELECT COUNT(*) FROM tickets tk WHERE tk.assigned_staff_id = u.id AND tk.status IN ('ASSIGNED', 'IN_PROGRESS', 'WAITING_STUDENT')) as open_cnt
        FROM users u
        JOIN department_members dm ON dm.user_id = u.id
        WHERE dm.department_id = ? AND dm.is_active = 1 AND u.is_active = 1
        ORDER BY open_cnt ASC, u.id ASC
    """, (dep_id,))
    staff_row = c.fetchone()
    staff_id = staff_row[0] if staff_row else None
    staff_name = staff_row[1] if staff_row else "Phòng ban"
    reason = f"AI tự động phân công tối ưu tải cho {staff_name}"

    c.execute("""
        INSERT INTO ticket_assignments (ticket_id, from_department_id, from_staff_id, to_department_id, to_staff_id, assigned_by, reason, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (ticket_id, t.get("assigned_department_id"), t.get("assigned_staff_id"), dep_id, staff_id, actor_id, reason, now))
    c.execute("""
        UPDATE tickets
        SET status = 'ASSIGNED', category_id = ?, assigned_department_id = ?, assigned_staff_id = ?, version = version + 1, updated_at = ?
        WHERE id = ?
    """, (cat_id, dep_id, staff_id, now, ticket_id))
    c.execute("""
        INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
        VALUES (?, 'SUBMITTED', 'ASSIGNED', ?, ?, ?)
    """, (ticket_id, actor_id, reason, now))
    log_audit(c, actor_id, "ticket.auto-assign", "ticket", ticket_id, {"department_id": dep_id, "staff_id": staff_id}, now)

    if staff_id:
        create_notification(c, staff_id, ticket_id, "assign", f"AI giao cho bạn hồ sơ {t.get('code')}", f"Hồ sơ: {t.get('title')}", now)
    else:
        notify_department_staff(c, int(dep_id), ticket_id, "assign", f"Đơn vị nhận hồ sơ {t.get('code')}", f"Hồ sơ: {t.get('title')}", now)
    create_notification(c, t["student_id"], ticket_id, "assign", f"Hồ sơ {t.get('code')} đã được phân công", reason, now)
    return reason


@app.post("/api/tickets/bulk-auto-assign")
async def bulk_auto_assign_tickets(request: Request, user: dict = Depends(require_auth)):
    roles = user.get("roles", [])
    if not ("COORDINATOR" in roles or "ADMIN" in roles):
        raise HTTPException(status_code=403, detail="Chỉ điều phối viên mới có quyền AI phân công hàng loạt.")
    try:
        data = await request.json()
    except Exception:
        data = {}
    ticket_ids = data.get("ticket_ids") or []

    conn, _ = get_connection()
    c = conn.cursor()
    if ticket_ids:
        placeholders = ",".join("?" for _ in ticket_ids)
        c.execute(f"SELECT * FROM tickets WHERE status = 'SUBMITTED' AND id IN ({placeholders})", tuple(int(x) for x in ticket_ids))
    else:
        c.execute("SELECT * FROM tickets WHERE status = 'SUBMITTED' ORDER BY submitted_at ASC, id ASC")
    rows = rows_to_dict(c, c.fetchall())
    now = datetime.now(timezone.utc).isoformat()
    assigned_count = 0
    for t in rows[:50]:
        _auto_assign_single(c, t, user["id"], now)
        assigned_count += 1
    conn.commit()
    conn.close()
    return {"message": f"AI đã tự động phân công tối ưu {assigned_count} hồ sơ.", "assigned_count": assigned_count}


@app.post("/api/tickets/{ticket_id}/auto-assign")
def auto_assign_ticket(ticket_id: int, user: dict = Depends(require_auth)):
    roles = user.get("roles", [])
    if not ("COORDINATOR" in roles or "ADMIN" in roles):
        raise HTTPException(status_code=403, detail="Chỉ điều phối viên mới có quyền AI phân công.")

    conn, _ = get_connection()
    c = conn.cursor()
    c.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,))
    row = c.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ.")
    t = row_to_dict(c, row)
    if t["status"] != "SUBMITTED":
        conn.close()
        raise HTTPException(status_code=422, detail="Chỉ AI phân công nhanh cho hồ sơ đang Chờ tiếp nhận (SUBMITTED).")

    now = datetime.now(timezone.utc).isoformat()
    reason = _auto_assign_single(c, t, user["id"], now)

    conn.commit()
    c.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,))
    updated = row_to_dict(c, c.fetchone())
    enrich_ticket(c, updated, user)
    conn.close()
    return {"data": updated, "message": reason}


ALLOWED_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".doc", ".docx"}
MAX_FILE_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_FILES_PER_ITEM = 3


@app.post("/api/tickets/{ticket_id}/attachments")
async def upload_attachment(ticket_id: int, request: Request, user: dict = Depends(require_auth)):
    form = await request.form()
    file = form.get("file")
    message_id_raw = form.get("message_id")
    message_id = int(message_id_raw) if message_id_raw else None

    if not file or not hasattr(file, "filename"):
        raise HTTPException(status_code=422, detail="Vui lòng chọn tệp để tải lên.")

    filename = file.filename
    ext = os.path.splitext(filename)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=422, detail="Định dạng không hỗ trợ. Chỉ cho phép PDF, JPG, PNG, DOC, DOCX.")

    conn, db_type = get_connection()
    c = conn.cursor()

    max_mb = int(get_setting(c, "max_file_mb", "5") or 5)
    content = await file.read()
    size = len(content)
    if size <= 0 or size > max_mb * 1024 * 1024:
        conn.close()
        raise HTTPException(status_code=422, detail=f"Dung lượng tệp phải lớn hơn 0 và tối đa {max_mb} MB.")

    if message_id:
        c.execute("SELECT COUNT(*) FROM attachments WHERE ticket_id = ? AND message_id = ?", (ticket_id, message_id))
    else:
        c.execute("SELECT COUNT(*) FROM attachments WHERE ticket_id = ? AND message_id IS NULL", (ticket_id,))
    if c.fetchone()[0] >= MAX_FILES_PER_ITEM:
        conn.close()
        raise HTTPException(status_code=422, detail=f"Chỉ được đính kèm tối đa {MAX_FILES_PER_ITEM} tệp.")

    storage_name = f"{uuid.uuid4()}{ext}"
    dest_path = os.path.join(UPLOAD_DIR, storage_name)
    with open(dest_path, "wb") as f_out:
        f_out.write(content)

    now = datetime.now(timezone.utc).isoformat()
    c.execute("""
        INSERT INTO attachments (ticket_id, message_id, uploaded_by, original_name, storage_key, mime_type, size_bytes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (ticket_id, message_id, user["id"], filename, f"/attachments/{storage_name}", getattr(file, "content_type", "application/octet-stream"), size, now))
    att_id = c.lastrowid if db_type == "sqlite" else None
    if not att_id:
        c.execute("SELECT @@IDENTITY")
        att_id = int(c.fetchone()[0])
    conn.commit()
    conn.close()
    return {"data": {"id": att_id, "original_name": filename, "mime_type": getattr(file, "content_type", "application/octet-stream"), "size_bytes": size, "url": f"/api/attachments/{att_id}/download"}}


@app.post("/api/tickets/{ticket_id}/{action}")
async def handle_ticket_action(ticket_id: int, action: str, request: Request, user: dict = Depends(require_auth)):
    try:
        data = await request.json()
    except Exception:
        data = {}

    conn, db_type = get_connection()
    c = conn.cursor()

    c.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,))
    row = c.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy đơn.")

    t = row_to_dict(c, row)
    roles = user.get("roles", [])
    is_pure_admin = "ADMIN" in roles and not any(r in roles for r in ("STUDENT", "COORDINATOR", "STAFF"))
    if is_pure_admin:
        conn.close()
        raise HTTPException(status_code=403, detail="Quản trị viên không can thiệp xử lý từng hồ sơ để giữ tính khách quan.")
    is_owner = t["student_id"] == user["id"]
    is_student = "STUDENT" in roles
    is_coord = "COORDINATOR" in roles
    is_staff = "STAFF" in roles
    is_admin = "ADMIN" in roles
    is_assigned_staff = t.get("assigned_staff_id") == user["id"]

    now = datetime.now(timezone.utc).isoformat()
    old_status = t["status"]
    new_status = old_status
    reason = (data.get("reason") or "").strip()
    body = (data.get("body") or "").strip()

    if action == "submit":
        if old_status != "DRAFT" or not (is_owner or is_admin):
            conn.close()
            raise HTTPException(status_code=422, detail="Chỉ sinh viên sở hữu bản nháp mới có thể gửi hồ sơ.")
        if not (t.get("title") or "").strip() or not (t.get("description") or "").strip() or not t.get("category_id"):
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng nhập đầy đủ tiêu đề, danh mục và nội dung trước khi gửi.")

        new_status = "SUBMITTED"
        code = t.get("code")
        if not code:
            c.execute("SELECT COUNT(*) FROM tickets WHERE code IS NOT NULL")
            num = c.fetchone()[0] + 1
            code = f"PA-2026-{num:04d}"

        days = 7
        c.execute("SELECT resolution_days FROM categories WHERE id = ?", (t["category_id"],))
        cat_row = c.fetchone()
        if cat_row and cat_row[0]:
            days = cat_row[0]
        due_at = (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
        summary = ai_summarize_ticket(t["description"])

        c.execute("""
            UPDATE tickets
            SET status = 'SUBMITTED', code = ?, submitted_at = ?, due_at = ?, ai_summary = ?, version = version + 1, updated_at = ?
            WHERE id = ?
        """, (code, now, due_at, summary, now, ticket_id))
        reason = "Sinh viên nộp hồ sơ"
        notify_coordinators(c, ticket_id, "submit", f"Hồ sơ {code} mới được gửi", f"Tiêu đề: {t['title']}", now)

    elif action == "classify":
        if old_status not in ("SUBMITTED", "ASSIGNED") or not (is_coord or is_admin):
            conn.close()
            raise HTTPException(status_code=422, detail="Không thể phân loại lại ở trạng thái hiện tại.")
        cat_id = data.get("category_id")
        if not cat_id:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng chọn danh mục.")
        c.execute("SELECT name FROM categories WHERE id = ?", (cat_id,))
        new_cat_row = c.fetchone()
        new_cat_name = new_cat_row[0] if new_cat_row else str(cat_id)
        c.execute("UPDATE tickets SET category_id = ?, version = version + 1, updated_at = ? WHERE id = ?", (cat_id, now, ticket_id))
        c.execute("""
            INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (ticket_id, old_status, old_status, user["id"], f"Phân loại lại danh mục thành: {new_cat_name}", now))

    elif action == "assign":
        if old_status not in ("SUBMITTED", "ASSIGNED") or not (is_coord or is_admin):
            conn.close()
            raise HTTPException(status_code=422, detail="Chỉ điều phối viên mới có quyền phân công đơn ở trạng thái hiện tại.")
        dep_id = data.get("department_id")
        staff_id = data.get("staff_id") or None
        priority = (data.get("priority") or t.get("priority") or "NORMAL").upper()
        if priority not in ("LOW", "NORMAL", "HIGH", "URGENT"):
            priority = "NORMAL"
        custom_due = (data.get("due_at") or "").strip() or None
        if not dep_id:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng chọn đơn vị tiếp nhận.")

        new_status = "ASSIGNED"
        c.execute("""
            INSERT INTO ticket_assignments (ticket_id, from_department_id, from_staff_id, to_department_id, to_staff_id, assigned_by, reason, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (ticket_id, t.get("assigned_department_id"), t.get("assigned_staff_id"), dep_id, staff_id, user["id"], reason or "Phân công xử lý", now))
        if custom_due:
            c.execute("""
                UPDATE tickets SET status = 'ASSIGNED', assigned_department_id = ?, assigned_staff_id = ?, priority = ?, due_at = ?, version = version + 1, updated_at = ?
                WHERE id = ?
            """, (dep_id, staff_id, priority, custom_due, now, ticket_id))
        else:
            c.execute("""
                UPDATE tickets SET status = 'ASSIGNED', assigned_department_id = ?, assigned_staff_id = ?, priority = ?, version = version + 1, updated_at = ?
                WHERE id = ?
            """, (dep_id, staff_id, priority, now, ticket_id))
        reason = reason or "Phân công cho phòng ban/cán bộ"
        if staff_id:
            create_notification(c, staff_id, ticket_id, "assign", f"Bạn được giao hồ sơ {t.get('code')}", f"Hồ sơ: {t.get('title')} (Ưu tiên: {priority})", now)
        else:
            notify_department_staff(c, int(dep_id), ticket_id, "assign", f"Đơn vị có hồ sơ mới {t.get('code')}", f"Hồ sơ: {t.get('title')}", now)
        create_notification(c, t["student_id"], ticket_id, "assign", f"Hồ sơ {t.get('code')} đã được phân công", "Đơn vị chuyên môn đã tiếp nhận phân công.", now)

    elif action == "transfer":
        if old_status not in ("ASSIGNED", "IN_PROGRESS", "WAITING_STUDENT") or not (is_coord or is_admin or (is_staff and is_assigned_staff)):
            conn.close()
            raise HTTPException(status_code=422, detail="Không có quyền chuyển xử lý hồ sơ ở trạng thái hiện tại.")
        dep_id = data.get("department_id")
        staff_id = data.get("staff_id") or None
        if not dep_id:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng chọn đơn vị mới.")
        if not reason:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng nhập lý do chuyển tiếp / phân công lại.")

        new_status = "ASSIGNED"
        c.execute("""
            INSERT INTO ticket_assignments (ticket_id, from_department_id, from_staff_id, to_department_id, to_staff_id, assigned_by, reason, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (ticket_id, t.get("assigned_department_id"), t.get("assigned_staff_id"), dep_id, staff_id, user["id"], reason, now))
        c.execute("""
            UPDATE tickets SET status = 'ASSIGNED', assigned_department_id = ?, assigned_staff_id = ?, version = version + 1, updated_at = ?
            WHERE id = ?
        """, (dep_id, staff_id, now, ticket_id))
        if staff_id:
            create_notification(c, staff_id, ticket_id, "transfer", f"Hồ sơ {t.get('code')} được chuyển cho bạn", f"Lý do: {reason}", now)
        else:
            notify_department_staff(c, int(dep_id), ticket_id, "transfer", f"Đơn vị nhận hồ sơ chuyển tiếp {t.get('code')}", f"Lý do: {reason}", now)
        notify_coordinators(c, ticket_id, "transfer", f"Hồ sơ {t.get('code')} được chuyển tiếp", f"Lý do: {reason}", now)

    elif action == "reject":
        if old_status != "SUBMITTED" or not (is_coord or is_admin):
            conn.close()
            raise HTTPException(status_code=422, detail="Chỉ được từ chối hồ sơ đang ở trạng thái Đã gửi.")
        if not reason:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng nhập lý do từ chối.")
        new_status = "REJECTED"
        c.execute("UPDATE tickets SET status = 'REJECTED', version = version + 1, updated_at = ? WHERE id = ?", (now, ticket_id))
        create_notification(c, t["student_id"], ticket_id, "reject", f"Hồ sơ {t.get('code')} bị từ chối", f"Lý do: {reason}", now)

    elif action == "start":
        is_dept_staff_now = False
        if is_staff and t.get("assigned_department_id") and not t.get("assigned_staff_id"):
            c.execute("SELECT 1 FROM department_members WHERE department_id = ? AND user_id = ? AND is_active = 1", (t["assigned_department_id"], user["id"]))
            is_dept_staff_now = c.fetchone() is not None
        if old_status != "ASSIGNED" or not ((is_staff and (is_assigned_staff or is_dept_staff_now)) or is_admin):
            conn.close()
            raise HTTPException(status_code=422, detail="Chỉ cán bộ được giao mới có thể bắt đầu xử lý.")
        new_status = "IN_PROGRESS"
        c.execute("UPDATE tickets SET status = 'IN_PROGRESS', assigned_staff_id = ?, version = version + 1, updated_at = ? WHERE id = ?", (t.get("assigned_staff_id") or user["id"], now, ticket_id))
        reason = reason or "Cán bộ bắt đầu xử lý"
        create_notification(c, t["student_id"], ticket_id, "start", f"Hồ sơ {t.get('code')} đang được xử lý", "Cán bộ phụ trách đã bắt đầu xử lý hồ sơ của bạn.", now)

    elif action == "request-information":
        if old_status != "IN_PROGRESS" or not ((is_staff and is_assigned_staff) or is_admin):
            conn.close()
            raise HTTPException(status_code=422, detail="Chỉ có thể yêu cầu bổ sung khi hồ sơ đang xử lý.")
        req_text = body or reason
        if not req_text:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng nhập nội dung cần sinh viên bổ sung.")
        new_status = "WAITING_STUDENT"
        c.execute("""
            INSERT INTO ticket_messages (ticket_id, author_id, kind, visibility, body, created_at)
            VALUES (?, ?, 'INFO_REQUEST', 'STUDENT_VISIBLE', ?, ?)
        """, (ticket_id, user["id"], req_text, now))
        c.execute("UPDATE tickets SET status = 'WAITING_STUDENT', sla_paused_at = ?, version = version + 1, updated_at = ? WHERE id = ?", (now, now, ticket_id))
        reason = req_text
        create_notification(c, t["student_id"], ticket_id, "request-information", f"Hồ sơ {t.get('code')} cần bổ sung thông tin (tạm dừng SLA)", req_text, now)

    elif action == "resolve":
        if old_status not in ("IN_PROGRESS", "WAITING_STUDENT") or not ((is_staff and is_assigned_staff) or is_admin):
            conn.close()
            raise HTTPException(status_code=422, detail="Chỉ có thể trả kết quả khi hồ sơ đang được xử lý.")
        res_text = body or reason
        if not res_text:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng nhập nội dung kết quả giải quyết.")
        new_status = "RESOLVED"
        c.execute("""
            INSERT INTO ticket_messages (ticket_id, author_id, kind, visibility, body, created_at)
            VALUES (?, ?, 'RESOLUTION', 'STUDENT_VISIBLE', ?, ?)
        """, (ticket_id, user["id"], res_text, now))
        c.execute("UPDATE tickets SET status = 'RESOLVED', resolved_at = ?, version = version + 1, updated_at = ? WHERE id = ?", (now, now, ticket_id))
        reason = "Đã trả lời kết quả giải quyết"
        create_notification(c, t["student_id"], ticket_id, "resolve", f"Hồ sơ {t.get('code')} đã có kết quả", res_text, now)

    elif action == "reopen":
        if old_status != "RESOLVED" or not (is_owner and is_student):
            conn.close()
            raise HTTPException(status_code=422, detail="Chỉ sinh viên mới có thể yêu cầu xử lý lại khi hồ sơ đã có kết quả.")
        if not reason:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng nêu lý do chưa hài lòng để xử lý lại.")
        new_status = "IN_PROGRESS"
        c.execute("""
            INSERT INTO ticket_messages (ticket_id, author_id, kind, visibility, body, created_at)
            VALUES (?, ?, 'COMMENT', 'STUDENT_VISIBLE', ?, ?)
        """, (ticket_id, user["id"], f"Yêu cầu xử lý lại: {reason}", now))
        c.execute("UPDATE tickets SET status = 'IN_PROGRESS', resolved_at = NULL, version = version + 1, updated_at = ? WHERE id = ?", (now, ticket_id))
        create_notification(c, t.get("assigned_staff_id"), ticket_id, "reopen", f"Hồ sơ {t.get('code')} được yêu cầu xử lý lại", f"Lý do: {reason}", now)

    elif action == "cancel":
        if old_status not in ("DRAFT", "SUBMITTED", "ASSIGNED", "IN_PROGRESS", "WAITING_STUDENT") or not (is_owner or is_admin):
            conn.close()
            raise HTTPException(status_code=422, detail="Không thể rút hồ sơ sau khi đã giải quyết hoặc kết thúc.")
        if old_status != "DRAFT" and not reason:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng nhập lý do rút hồ sơ.")
        new_status = "CANCELLED"
        reason = reason or "Sinh viên rút hồ sơ nháp"
        c.execute("UPDATE tickets SET status = 'CANCELLED', version = version + 1, updated_at = ? WHERE id = ?", (now, ticket_id))

    elif action == "close":
        if old_status != "RESOLVED" or not (is_owner or is_admin):
            conn.close()
            raise HTTPException(status_code=422, detail="Chỉ có thể xác nhận đóng khi hồ sơ đã được trả lời.")
        new_status = "CLOSED"
        reason = reason or "Sinh viên xác nhận đóng hồ sơ"
        c.execute("UPDATE tickets SET status = 'CLOSED', closed_at = ?, version = version + 1, updated_at = ? WHERE id = ?", (now, now, ticket_id))

    elif action == "rate":
        if old_status != "RESOLVED" or not (is_owner and is_student):
            conn.close()
            raise HTTPException(status_code=422, detail="Chỉ sinh viên sở hữu hồ sơ đã trả lời mới có thể đánh giá.")
        c.execute("SELECT id FROM ticket_ratings WHERE ticket_id = ?", (ticket_id,))
        if c.fetchone():
            conn.close()
            raise HTTPException(status_code=422, detail="Hồ sơ này đã được đánh giá.")
        score = int(data.get("score", 5))
        if score < 1 or score > 5:
            conn.close()
            raise HTTPException(status_code=422, detail="Điểm đánh giá phải từ 1 đến 5 sao.")
        comment = data.get("comment") or ""
        c.execute("""
            INSERT INTO ticket_ratings (ticket_id, score, comment, created_at)
            VALUES (?, ?, ?, ?)
        """, (ticket_id, score, comment, now))
        if score <= 2 and data.get("reopen"):
            new_status = "IN_PROGRESS"
            reason = f"Sinh viên đánh giá {score}/5 sao và yêu cầu xử lý lại"
            c.execute("UPDATE tickets SET status = 'IN_PROGRESS', resolved_at = NULL, version = version + 1, updated_at = ? WHERE id = ?", (now, ticket_id))
            create_notification(c, t.get("assigned_staff_id"), ticket_id, "reopen", f"Hồ sơ {t.get('code')} được yêu cầu xử lý lại ({score} sao)", comment or reason, now)
        else:
            new_status = "CLOSED"
            reason = f"Sinh viên đánh giá {score}/5 sao và hoàn tất hồ sơ"
            c.execute("UPDATE tickets SET status = 'CLOSED', closed_at = ?, version = version + 1, updated_at = ? WHERE id = ?", (now, now, ticket_id))

    elif action == "messages":
        if old_status in ("DRAFT", "CLOSED", "REJECTED", "CANCELLED"):
            conn.close()
            raise HTTPException(status_code=422, detail="Không thể trao đổi thêm khi hồ sơ chưa gửi hoặc đã kết thúc.")
        if not body:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng nhập nội dung trao đổi.")
        msg_kind = "INFO_RESPONSE" if (old_status == "WAITING_STUDENT" and is_owner) else "COMMENT"
        c.execute("""
            INSERT INTO ticket_messages (ticket_id, author_id, kind, visibility, body, created_at)
            VALUES (?, ?, ?, 'STUDENT_VISIBLE', ?, ?)
        """, (ticket_id, user["id"], msg_kind, body, now))

        if old_status == "WAITING_STUDENT" and is_owner:
            new_status = "IN_PROGRESS"
            reason = "Sinh viên đã phản hồi bổ sung thông tin"
            # Cộng bù thời gian tạm dừng vào due_at
            new_due = t.get("due_at")
            paused_dt = parse_dt(t.get("sla_paused_at"))
            due_dt = parse_dt(new_due)
            if paused_dt and due_dt:
                paused_delta = datetime.now(timezone.utc) - paused_dt
                new_due = (due_dt + paused_delta).isoformat()
            c.execute("UPDATE tickets SET status = 'IN_PROGRESS', due_at = ?, sla_paused_at = NULL, version = version + 1, updated_at = ? WHERE id = ?", (new_due, now, ticket_id))
            create_notification(c, t.get("assigned_staff_id"), ticket_id, "info-response", f"Sinh viên đã bổ sung hồ sơ {t.get('code')}", body, now)
        elif is_owner:
            create_notification(c, t.get("assigned_staff_id"), ticket_id, "message", f"Tin nhắn mới tại hồ sơ {t.get('code')}", body, now)
        else:
            create_notification(c, t["student_id"], ticket_id, "message", f"Cán bộ nhắn tin tại hồ sơ {t.get('code')}", body, now)

    elif action == "internal-note":
        if not (is_coord or is_staff or is_admin):
            conn.close()
            raise HTTPException(status_code=403, detail="Sinh viên không có quyền ghi chú nội bộ.")
        if not body:
            conn.close()
            raise HTTPException(status_code=422, detail="Vui lòng nhập nội dung ghi chú nội bộ.")
        c.execute("""
            INSERT INTO ticket_messages (ticket_id, author_id, kind, visibility, body, created_at)
            VALUES (?, ?, 'COMMENT', 'STAFF_ONLY', ?, ?)
        """, (ticket_id, user["id"], body, now))
    else:
        conn.close()
        raise HTTPException(status_code=404, detail="Thao tác không hợp lệ.")

    if new_status != old_status:
        c.execute("""
            INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by, reason, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (ticket_id, old_status, new_status, user["id"], reason, now))
        log_audit(c, user["id"], f"ticket.{action}", "ticket", ticket_id, {"from": old_status, "to": new_status, "reason": reason}, now)

    conn.commit()
    c.execute("SELECT * FROM tickets WHERE id = ?", (ticket_id,))
    updated = row_to_dict(c, c.fetchone())
    enrich_ticket(c, updated, user)
    conn.close()

    return {"data": updated}


# ----------------- DOWNLOAD / DELETE ATTACHMENTS -----------------


@app.get("/api/attachments/{att_id}/download")
def download_attachment_secure(att_id: int, user: dict = Depends(require_auth)):
    conn, _ = get_connection()
    c = conn.cursor()
    c.execute("""
        SELECT a.original_name, a.storage_key, t.student_id, t.assigned_staff_id, t.assigned_department_id, t.status
        FROM attachments a
        JOIN tickets t ON t.id = a.ticket_id
        WHERE a.id = ?
    """, (att_id,))
    row = c.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Tệp không tồn tại.")

    orig_name, storage_key, student_id, staff_id, dep_id, st = row
    roles = user.get("roles", [])
    is_pure_student = "STUDENT" in roles and not any(r in roles for r in ("COORDINATOR", "STAFF", "ADMIN"))
    is_pure_staff = "STAFF" in roles and not any(r in roles for r in ("COORDINATOR", "ADMIN"))
    is_pure_admin = "ADMIN" in roles and not any(r in roles for r in ("STUDENT", "COORDINATOR", "STAFF"))

    allowed = True
    if is_pure_admin:
        allowed = False
    elif st == "DRAFT" and student_id != user["id"]:
        allowed = False
    elif is_pure_student and student_id != user["id"]:
        allowed = False
    elif is_pure_staff:
        allowed = (staff_id == user["id"])
        if not allowed and dep_id:
            c.execute("SELECT 1 FROM department_members WHERE department_id = ? AND user_id = ? AND is_active = 1", (dep_id, user["id"]))
            allowed = c.fetchone() is not None

    conn.close()
    if not allowed:
        raise HTTPException(status_code=403, detail="Bạn không có quyền tải tệp đính kèm này.")

    file_path = os.path.join(UPLOAD_DIR, os.path.basename(storage_key))
    if os.path.exists(file_path):
        return FileResponse(file_path, filename=orig_name)
    raise HTTPException(status_code=404, detail="Tệp vật lý không tồn tại.")


@app.delete("/api/attachments/{att_id}")
def delete_attachment(att_id: int, user: dict = Depends(require_auth)):
    conn, _ = get_connection()
    c = conn.cursor()
    c.execute("""
        SELECT a.id, a.uploaded_by, a.storage_key, t.status
        FROM attachments a
        JOIN tickets t ON t.id = a.ticket_id
        WHERE a.id = ?
    """, (att_id,))
    row = c.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy tệp đính kèm.")
    if row[1] != user["id"] and "ADMIN" not in user.get("roles", []):
        conn.close()
        raise HTTPException(status_code=403, detail="Bạn không có quyền xóa tệp này.")
    if row[3] != "DRAFT":
        conn.close()
        raise HTTPException(status_code=422, detail="Chỉ được xóa tệp khi hồ sơ ở trạng thái Bản nháp.")

    c.execute("DELETE FROM attachments WHERE id = ?", (att_id,))
    conn.commit()
    conn.close()

    file_name = os.path.basename(row[2])
    file_path = os.path.join(UPLOAD_DIR, file_name)
    if os.path.exists(file_path):
        try:
            os.remove(file_path)
        except Exception:
            pass
    return {"message": "Đã xóa tệp."}


@app.get("/attachments/{file_name}")
def download_attachment(file_name: str):
    file_path = os.path.join(UPLOAD_DIR, file_name)
    if os.path.exists(file_path):
        return FileResponse(file_path)
    raise HTTPException(status_code=404, detail="File không tồn tại.")


# ----------------- NOTIFICATIONS -----------------

@app.get("/api/notifications")
def get_notifications(page: int = 1, per_page: int = 15, user: dict = Depends(require_auth)):
    conn, db_type = get_connection()
    c = conn.cursor()
    run_sla_housekeeping(c)
    conn.commit()

    c.execute("SELECT COUNT(*) FROM notifications WHERE user_id = ?", (user["id"],))
    total = c.fetchone()[0]

    c.execute("SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL", (user["id"],))
    unread = c.fetchone()[0]

    offset = (page - 1) * per_page
    c.execute("""
        SELECT id, ticket_id, event_type, title, body, read_at, created_at
        FROM notifications
        WHERE user_id = ?
        ORDER BY id DESC
        LIMIT ? OFFSET ?
    """ if db_type == "sqlite" else """
        SELECT id, ticket_id, event_type, title, body, read_at, created_at
        FROM notifications
        WHERE user_id = ?
        ORDER BY id DESC
        OFFSET ? ROWS FETCH NEXT ? ROWS ONLY
    """, (user["id"], per_page, offset) if db_type == "sqlite" else (user["id"], offset, per_page))

    items = rows_to_dict(c, c.fetchall())
    conn.close()
    return {
        "data": items,
        "meta": {
            "current_page": page,
            "last_page": max(1, (total + per_page - 1) // per_page),
            "total": total,
            "unread": unread
        }
    }


@app.post("/api/notifications/{nid}/read")
def read_notification(nid: int, user: dict = Depends(require_auth)):
    conn, _ = get_connection()
    c = conn.cursor()
    now = datetime.now(timezone.utc).isoformat()
    c.execute("UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL", (now, nid, user["id"]))
    conn.commit()
    conn.close()
    return {"message": "ok"}


# ----------------- ADMIN APIS (CRUD + PAGINATION) -----------------

def require_admin(user: dict):
    if "ADMIN" not in user.get("roles", []):
        raise HTTPException(status_code=403, detail="Chỉ quản trị viên mới có quyền thực hiện.")


@app.post("/api/admin/users/import")
async def import_users_bulk(request: Request, user: dict = Depends(require_auth)):
    require_admin(user)
    form = await request.form()
    file = form.get("file")
    if not file or not hasattr(file, "filename"):
        raise HTTPException(status_code=422, detail="Vui lòng chọn tệp CSV hoặc Excel (.xlsx).")

    ext = os.path.splitext(file.filename)[1].lower()
    raw = await file.read()
    rows_data: List[Dict[str, str]] = []

    if ext == ".csv":
        text = raw.decode("utf-8-sig", errors="replace")
        reader = csv.DictReader(io.StringIO(text))
        for r in reader:
            rows_data.append({(k or "").strip().lower(): (v or "").strip() for k, v in r.items()})
    elif ext in (".xlsx", ".xlsm"):
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(raw), read_only=True)
        ws = wb.active
        it = ws.iter_rows(values_only=True)
        headers = [str(h or "").strip().lower() for h in next(it, [])]
        for vals in it:
            rows_data.append({headers[i]: str(vals[i] or "").strip() for i in range(min(len(headers), len(vals)))})
    else:
        raise HTTPException(status_code=422, detail="Chỉ hỗ trợ tệp .csv hoặc .xlsx.")

    conn, db_type = get_connection()
    c = conn.cursor()
    c.execute("SELECT id FROM roles WHERE code = 'STUDENT'")
    st_role = c.fetchone()
    st_rid = st_role[0] if st_role else 1
    now = datetime.now(timezone.utc).isoformat()
    created, skipped = 0, 0

    for item in rows_data:
        email = (item.get("email") or "").lower()
        full_name = item.get("full_name") or item.get("ho_ten") or ""
        st_code = item.get("student_code") or item.get("mssv") or None
        cls = item.get("class_name") or item.get("lop") or None
        fac = item.get("faculty") or item.get("khoa") or None
        phone = item.get("phone") or item.get("sdt") or None
        pw = hash_pw(item.get("password") or "Password123!")

        if not email or not full_name:
            skipped += 1
            continue
        c.execute("SELECT id FROM users WHERE LOWER(TRIM(email)) = ?", (email,))
        if c.fetchone():
            skipped += 1
            continue
        try:
            c.execute("""
                INSERT INTO users (full_name, name, email, student_code, class_name, faculty, phone, password, is_active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
            """, (full_name, full_name.split()[-1], email, st_code, cls, fac, phone, pw, now))
            uid = c.lastrowid if db_type == "sqlite" else None
            if not uid:
                c.execute("SELECT @@IDENTITY")
                uid = int(c.fetchone()[0])
            c.execute("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", (uid, st_rid))
            created += 1
        except Exception:
            skipped += 1

    log_audit(c, user["id"], "admin.users.import", "users", None, {"created": created, "skipped": skipped}, now)
    conn.commit()
    conn.close()
    return {"message": f"Đã nhập {created} tài khoản, bỏ qua {skipped} dòng.", "created": created, "skipped": skipped}


@app.get("/api/admin/settings")
def get_admin_settings(user: dict = Depends(require_auth)):
    require_admin(user)
    conn, _ = get_connection()
    c = conn.cursor()
    c.execute("SELECT setting_key, setting_value, description, updated_at FROM system_settings ORDER BY setting_key ASC")
    items = rows_to_dict(c, c.fetchall())
    conn.close()
    return {"data": items}


@app.put("/api/admin/settings")
async def update_admin_settings(request: Request, user: dict = Depends(require_auth)):
    require_admin(user)
    data = await request.json()
    conn, _ = get_connection()
    c = conn.cursor()
    now = datetime.now(timezone.utc).isoformat()
    for k, v in data.items():
        c.execute("UPDATE system_settings SET setting_value = ?, updated_at = ? WHERE setting_key = ?", (str(v), now, str(k)))
    log_audit(c, user["id"], "admin.settings.update", "system_settings", None, data, now)
    conn.commit()
    conn.close()
    return {"message": "Đã lưu cấu hình hệ thống."}


@app.get("/api/admin/{entity}")
def get_admin_entity(
    entity: str,
    page: int = 1,
    per_page: int = 15,
    search: str = "",
    role: str = "",
    user: dict = Depends(require_auth)
):
    require_admin(user)
    conn, _ = get_connection()
    c = conn.cursor()
    kw = search.strip().lower()

    if entity == "users":
        c.execute("SELECT id, full_name, email, student_code, is_active FROM users ORDER BY id DESC")
        items = rows_to_dict(c, c.fetchall())
        for it in items:
            it["is_active"] = bool(it["is_active"])
            c.execute("SELECT r.code FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?", (it["id"],))
            it["roles"] = [r[0] for r in c.fetchall()]
        if kw:
            items = [i for i in items if kw in (i.get("full_name") or "").lower() or kw in (i.get("email") or "").lower()]
        if role.strip():
            r_code = role.strip().upper()
            items = [i for i in items if r_code in (i.get("roles") or [])]
    elif entity == "roles":
        c.execute("SELECT id, code, name FROM roles ORDER BY id ASC")
        items = rows_to_dict(c, c.fetchall())
        if kw:
            items = [i for i in items if kw in (i.get("name") or "").lower() or kw in (i.get("code") or "").lower()]
    elif entity == "departments":
        c.execute("""
            SELECT d.id, d.code, d.name, d.head_user_id, u.full_name as head_name, d.is_active
            FROM departments d
            LEFT JOIN users u ON u.id = d.head_user_id
            ORDER BY d.id ASC
        """)
        items = rows_to_dict(c, c.fetchall())
        for it in items:
            it["is_active"] = bool(it["is_active"])
        if kw:
            items = [i for i in items if kw in (i.get("name") or "").lower() or kw in (i.get("code") or "").lower()]
    elif entity == "members":
        c.execute("""
            SELECT dm.id, dm.department_id, dm.user_id, dm.is_active,
                   d.name as department, u.full_name, u.email
            FROM department_members dm
            JOIN departments d ON d.id = dm.department_id
            JOIN users u ON u.id = dm.user_id
            ORDER BY dm.id DESC
        """)
        items = rows_to_dict(c, c.fetchall())
        for it in items:
            it["is_active"] = bool(it["is_active"])
        if kw:
            items = [i for i in items if kw in str(i.get("id")) or kw in (i.get("full_name") or "").lower() or kw in (i.get("department") or "").lower()]
    elif entity == "categories":
        c.execute("SELECT id, code, name, default_department_id, resolution_days, is_active FROM categories ORDER BY id ASC")
        items = rows_to_dict(c, c.fetchall())
        for it in items:
            it["is_active"] = bool(it["is_active"])
        if kw:
            items = [i for i in items if kw in (i.get("name") or "").lower() or kw in (i.get("code") or "").lower()]
    elif entity == "audit-logs":
        c.execute("""
            SELECT a.id, a.actor_id, COALESCE(u.full_name, 'Hệ thống') as actor_name,
                   a.action, a.subject_type, a.subject_id, a.metadata, a.created_at
            FROM audit_logs a
            LEFT JOIN users u ON u.id = a.actor_id
            ORDER BY a.id DESC
        """)
        items = rows_to_dict(c, c.fetchall())
        if kw:
            items = [i for i in items if kw in (i.get("action") or "").lower() or kw in (i.get("actor_name") or "").lower() or kw in (i.get("metadata") or "").lower()]
    else:
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy danh mục quản trị.")

    conn.close()
    total = len(items)
    start = (page - 1) * per_page
    paged = items[start:start + per_page]

    return {
        "data": paged,
        "meta": {
            "current_page": page,
            "last_page": max(1, (total + per_page - 1) // per_page),
            "total": total
        }
    }


@app.post("/api/admin/{entity}")
async def create_admin_entity(entity: str, request: Request, user: dict = Depends(require_auth)):
    require_admin(user)
    data = await request.json()
    conn, db_type = get_connection()
    c = conn.cursor()
    now = datetime.now(timezone.utc).isoformat()

    try:
        if entity == "users":
            full_name = (data.get("full_name") or "").strip()
            email = (data.get("email") or "").strip().lower()
            student_code = data.get("student_code") or None
            password = hash_pw(data.get("password") or "Password123!")
            is_active = 1 if data.get("is_active", True) else 0
            roles = data.get("roles") or ["STUDENT"]
            if not isinstance(roles, list) or len(roles) != 1:
                conn.close()
                raise HTTPException(status_code=422, detail="Mỗi tài khoản chỉ được gán duy nhất 1 vai trò.")
            if roles[0] != "STUDENT":
                student_code = None

            c.execute("""
                INSERT INTO users (full_name, name, email, student_code, password, is_active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (full_name, full_name.split()[-1] if full_name else "User", email, student_code, password, is_active, now))
            uid = c.lastrowid if db_type == "sqlite" else None
            if not uid:
                c.execute("SELECT @@IDENTITY")
                uid = int(c.fetchone()[0])

            for r_code in roles:
                c.execute("SELECT id FROM roles WHERE code = ?", (r_code,))
                rr = c.fetchone()
                if rr:
                    c.execute("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", (uid, rr[0]))

        elif entity == "departments":
            head_uid = int(data["head_user_id"]) if data.get("head_user_id") else None
            c.execute("""
                INSERT INTO departments (code, name, head_user_id, is_active)
                VALUES (?, ?, ?, ?)
            """, ((data.get("code") or "").strip().upper(), (data.get("name") or "").strip(), head_uid, 1 if data.get("is_active", True) else 0))

        elif entity == "members":
            c.execute("""
                INSERT INTO department_members (department_id, user_id, is_active)
                VALUES (?, ?, ?)
            """, (int(data["department_id"]), int(data["user_id"]), 1 if data.get("is_active", True) else 0))

        elif entity == "categories":
            c.execute("""
                INSERT INTO categories (code, name, default_department_id, resolution_days, is_active)
                VALUES (?, ?, ?, ?, ?)
            """, (
                (data.get("code") or "").strip().upper(),
                (data.get("name") or "").strip(),
                int(data["default_department_id"]),
                int(data.get("resolution_days") or 7),
                1 if data.get("is_active", True) else 0
            ))
        else:
            conn.close()
            raise HTTPException(status_code=404, detail="Không hỗ trợ tạo mục này.")

        log_audit(c, user["id"], f"admin.{entity}.create", entity, None, data, now)
        conn.commit()
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        conn.close()
        raise HTTPException(status_code=422, detail=f"Dữ liệu không hợp lệ hoặc bị trùng: {e}")

    conn.close()
    return {"message": "Đã tạo thành công."}


@app.put("/api/admin/{entity}/{item_id}")
async def update_admin_entity(entity: str, item_id: int, request: Request, user: dict = Depends(require_auth)):
    require_admin(user)
    data = await request.json()
    conn, _ = get_connection()
    c = conn.cursor()

    try:
        if entity == "users":
            full_name = (data.get("full_name") or "").strip()
            email = (data.get("email") or "").strip().lower()
            student_code = data.get("student_code") or None
            is_active = 1 if data.get("is_active", True) else 0
            if "roles" in data:
                if not isinstance(data["roles"], list) or len(data["roles"]) != 1:
                    conn.close()
                    raise HTTPException(status_code=422, detail="Mỗi tài khoản chỉ được gán duy nhất 1 vai trò.")
                if data["roles"][0] != "STUDENT":
                    student_code = None
            c.execute("""
                UPDATE users SET full_name = ?, name = ?, email = ?, student_code = ?, is_active = ?
                WHERE id = ?
            """, (full_name, full_name.split()[-1] if full_name else "User", email, student_code, is_active, item_id))
            if data.get("password"):
                c.execute("UPDATE users SET password = ? WHERE id = ?", (hash_pw(data["password"]), item_id))
            if "roles" in data and isinstance(data["roles"], list):
                c.execute("DELETE FROM user_roles WHERE user_id = ?", (item_id,))
                for r_code in data["roles"]:
                    c.execute("SELECT id FROM roles WHERE code = ?", (r_code,))
                    rr = c.fetchone()
                    if rr:
                        c.execute("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)", (item_id, rr[0]))

        elif entity == "roles":
            c.execute("UPDATE roles SET name = ? WHERE id = ?", ((data.get("name") or "").strip(), item_id))

        elif entity == "departments":
            head_uid = int(data["head_user_id"]) if data.get("head_user_id") else None
            c.execute("""
                UPDATE departments SET code = ?, name = ?, head_user_id = ?, is_active = ? WHERE id = ?
            """, ((data.get("code") or "").strip().upper(), (data.get("name") or "").strip(), head_uid, 1 if data.get("is_active", True) else 0, item_id))

        elif entity == "members":
            c.execute("""
                UPDATE department_members SET department_id = ?, user_id = ?, is_active = ? WHERE id = ?
            """, (int(data["department_id"]), int(data["user_id"]), 1 if data.get("is_active", True) else 0, item_id))

        elif entity == "categories":
            c.execute("""
                UPDATE categories SET code = ?, name = ?, default_department_id = ?, resolution_days = ?, is_active = ?
                WHERE id = ?
            """, (
                (data.get("code") or "").strip().upper(),
                (data.get("name") or "").strip(),
                int(data["default_department_id"]),
                int(data.get("resolution_days") or 7),
                1 if data.get("is_active", True) else 0,
                item_id
            ))
        else:
            conn.close()
            raise HTTPException(status_code=404, detail="Không hỗ trợ cập nhật mục này.")

        log_audit(c, user["id"], f"admin.{entity}.update", entity, item_id, data, datetime.now(timezone.utc).isoformat())
        conn.commit()
    except HTTPException:
        raise
    except Exception as e:
        conn.rollback()
        conn.close()
        raise HTTPException(status_code=422, detail=f"Không thể cập nhật: {e}")

    conn.close()
    return {"message": "Đã cập nhật thành công."}


# ----------------- AI ASSISTANT APIS -----------------

# ----------------- COMMUNITY PROPOSALS & UPVOTE -----------------

@app.get("/api/community")
def list_community_proposals(
    category_id: Optional[int] = None,
    search: Optional[str] = None,
    user: dict = Depends(require_auth),
):
    conn, _ = get_connection()
    c = conn.cursor()

    conditions = ["t.type = 'PROPOSAL'", "t.status NOT IN ('DRAFT', 'REJECTED', 'CANCELLED')"]
    params: List[Any] = []
    if category_id:
        conditions.append("t.category_id = ?")
        params.append(category_id)
    if search:
        conditions.append("(t.title LIKE ? OR t.code LIKE ? OR t.description LIKE ?)")
        kw = f"%{search.strip()}%"
        params.extend([kw, kw, kw])

    where_sql = "WHERE " + " AND ".join(conditions)
    c.execute(f"""
        SELECT t.id, t.code, t.title, t.description, t.status, t.submitted_at, t.created_at,
               cat.name as category_name, d.name as department_name,
               (SELECT COUNT(*) FROM ticket_votes tv WHERE tv.ticket_id = t.id) as votes_count,
               (SELECT COUNT(*) FROM ticket_votes tv2 WHERE tv2.ticket_id = t.id AND tv2.user_id = ?) as has_voted
        FROM tickets t
        LEFT JOIN categories cat ON cat.id = t.category_id
        LEFT JOIN departments d ON d.id = t.assigned_department_id
        {where_sql}
        ORDER BY votes_count DESC, t.id DESC
    """, tuple([user["id"]] + params))

    items = rows_to_dict(c, c.fetchall())
    for it in items:
        it["has_voted"] = bool(it.get("has_voted"))
    conn.close()
    return {"data": items}


@app.post("/api/community/{ticket_id}/vote")
def toggle_community_vote(ticket_id: int, user: dict = Depends(require_auth)):
    conn, _ = get_connection()
    c = conn.cursor()
    c.execute("SELECT id, type, status FROM tickets WHERE id = ?", (ticket_id,))
    row = c.fetchone()
    if not row or row[1] != "PROPOSAL" or row[2] in ("DRAFT", "REJECTED", "CANCELLED"):
        conn.close()
        raise HTTPException(status_code=404, detail="Không tìm thấy kiến nghị công khai.")

    c.execute("SELECT id FROM ticket_votes WHERE ticket_id = ? AND user_id = ?", (ticket_id, user["id"]))
    existing = c.fetchone()
    now = datetime.now(timezone.utc).isoformat()
    if existing:
        c.execute("DELETE FROM ticket_votes WHERE id = ?", (existing[0],))
        has_voted = False
    else:
        c.execute("INSERT INTO ticket_votes (ticket_id, user_id, created_at) VALUES (?, ?, ?)", (ticket_id, user["id"], now))
        has_voted = True

    c.execute("SELECT COUNT(*) FROM ticket_votes WHERE ticket_id = ?", (ticket_id,))
    votes_count = c.fetchone()[0]
    conn.commit()
    conn.close()
    return {"data": {"ticket_id": ticket_id, "votes_count": votes_count, "has_voted": has_voted}}


# ----------------- AI ASSISTANT APIS -----------------

@app.post("/api/ai/classify")
async def api_classify(request: Request):
    data = await request.json()
    return ai_classify_ticket(data.get("title", ""), data.get("description", ""))


@app.post("/api/ai/check-duplicate")
async def api_check_duplicate(request: Request, user: dict = Depends(require_auth)):
    data = await request.json()
    title = data.get("title", "")
    description = data.get("description", "")
    conn, db_type = get_connection()
    c = conn.cursor()
    c.execute(
        "SELECT code, title, description FROM tickets WHERE status != 'DRAFT' ORDER BY id DESC LIMIT 50"
        if db_type == "sqlite"
        else "SELECT TOP 50 code, title, description FROM tickets WHERE status != 'DRAFT' ORDER BY id DESC"
    )
    recent = rows_to_dict(c, c.fetchall())
    conn.close()
    return ai_check_spam_or_duplicate(title, description, recent)


@app.post("/api/ai/summarize")
async def api_summarize(request: Request):
    data = await request.json()
    return {"summary": ai_summarize_ticket(data.get("text", ""))}


@app.post("/api/ai/rewrite")
async def api_rewrite(request: Request):
    data = await request.json()
    return ai_rewrite_formal(
        data.get("title", ""),
        data.get("description", ""),
        data.get("type", "FEEDBACK"),
    )


@app.post("/api/ai/draft-reply")
async def api_draft_reply(request: Request, user: dict = Depends(require_auth)):
    data = await request.json()
    title = (data.get("title") or "").strip()
    description = (data.get("description") or "").strip()
    category_name = (data.get("category_name") or "chuyên môn").strip()
    student_name = (data.get("student_name") or "bạn").strip()
    mode = (data.get("mode") or "resolve").strip()
    text_lower = f"{title} {description}".lower()

    if mode in ("request-info", "request-information"):
        draft = (
            f"Chào {student_name},\n\n"
            f"Đơn vị {category_name} đã tiếp nhận phản ánh \"{title}\". "
            "Để có đủ căn cứ kiểm tra và xử lý chính xác, bạn vui lòng bổ sung thêm:\n"
            "- Thời gian, địa điểm hoặc mã phòng/môn học cụ thể;\n"
            "- Ảnh chụp màn hình hoặc minh chứng đính kèm (nếu có).\n\n"
            "Sau khi nhận được thông tin bổ sung, đơn vị sẽ phản hồi kết quả sớm nhất."
        )
    elif mode == "message":
        draft = (
            f"Chào {student_name}, đơn vị {category_name} đã tiếp nhận hồ sơ \"{title}\" "
            "và đang phối hợp kiểm tra trực tiếp. Chúng tôi sẽ cập nhật tiến độ xử lý cho bạn trong thời gian sớm nhất."
        )
    else:
        if any(k in text_lower for k in ("wifi", "mạng", "internet", "máy chiếu", "điện", "nước", "điều hòa", "phòng")):
            action_line = "Bộ phận kỹ thuật đã kiểm tra thực tế tại khu vực phản ánh, khắc phục sự cố và kiểm thử hoạt động ổn định trở lại."
        elif any(k in text_lower for k in ("học phí", "miễn giảm", "học bổng", "chứng nhận", "bảng điểm", "đăng ký")):
            action_line = "Bộ phận phụ trách đã rà soát hồ sơ trên hệ thống đào tạo/tài chính và cập nhật dữ liệu xử lý theo đúng quy định hiện hành."
        else:
            action_line = "Đơn vị chuyên trách đã xác minh nội dung phản ánh, phối hợp các bên liên quan xử lý và ghi nhận phương án khắc phục."

        draft = (
            f"Chào {student_name},\n\n"
            f"Cảm ơn bạn đã gửi phản ánh \"{title}\" tới hệ thống Student Voice.\n"
            f"{action_line}\n\n"
            "Nếu vấn đề vẫn còn phát sinh hoặc bạn cần hỗ trợ thêm, vui lòng phản hồi lại ngay trên hồ sơ này trước khi xác nhận đóng."
        )
    return {"draft": draft}


@app.post("/api/ai/chat")
async def api_chat(request: Request, user: dict = Depends(require_auth)):
    data = await request.json()
    msg = data.get("message", "")
    reply = ai_chat_assistant(user.get("full_name", "Bạn"), msg)

    conn, _ = get_connection()
    c = conn.cursor()
    now = datetime.now(timezone.utc).isoformat()
    c.execute("INSERT INTO ai_chats (user_id, role, content, created_at) VALUES (?, 'user', ?, ?)", (user["id"], msg, now))
    c.execute("INSERT INTO ai_chats (user_id, role, content, created_at) VALUES (?, 'assistant', ?, ?)", (user["id"], reply, now))
    conn.commit()
    conn.close()

    return {"reply": reply}


# ----------------- STATIC FILES & FRONTEND SPA -----------------

if os.path.exists(BUILD_DIR):
    app.mount("/build", StaticFiles(directory=BUILD_DIR), name="build")

if os.path.exists(PUBLIC_DIR):
    app.mount("/public", StaticFiles(directory=PUBLIC_DIR), name="public")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    asset_path = os.path.join(PUBLIC_DIR, full_path)
    if os.path.isfile(asset_path):
        return FileResponse(asset_path)

    index_path = os.path.join(PUBLIC_DIR, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return HTMLResponse("<h1>Hệ thống Tiếp nhận phản ánh sinh viên - Backend Python</h1>")
