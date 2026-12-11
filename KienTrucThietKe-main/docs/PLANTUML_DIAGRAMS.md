# Bộ Sơ đồ Hoạt động & Tuần tự — PlantUML (Dán trực tiếp vào Draw.io)

> **Cách dùng trong Draw.io:** Copy từng khối `@startuml ... @enduml` bên dưới → mở **draw.io** → chọn **Arrange → Insert → Advanced → PlantUML...** *(Sắp xếp → Chèn → Nâng cao → PlantUML...)* → dán vào và bấm **Insert**.

---

## PHẦN 1: 5 SƠ ĐỒ HOẠT ĐỘNG (ACTIVITY DIAGRAMS)

### 1. Activity 1 — Luồng xử lý tổng quát một hồ sơ (End-to-End)

```plantuml
@startuml
|Sinh viên|
start
:Soạn & Gửi phản ánh / kiến nghị;
|Hệ thống|
:Phát sinh mã hồ sơ (SUBMITTED);
:Gửi thông báo tới Điều phối viên;
|Điều phối viên|
:Tiếp nhận tại Hàng đợi (/queue);
if (Hồ sơ hợp lệ?) then (Không)
  :Từ chối hồ sơ (REJECTED);
  stop
else (Hợp lệ)
  :Phân công về Đơn vị / Cán bộ (ASSIGNED);
endif
|Cán bộ xử lý|
:Nhận & Bắt đầu xử lý (IN_PROGRESS);
if (Đủ thông tin xử lý?) then (Thiếu)
  :Yêu cầu SV bổ sung (WAITING_STUDENT);
  |Sinh viên|
  :Bổ sung thông tin & tệp đính kèm;
  |Cán bộ xử lý|
endif
:Xử lý & Trả kết quả chính thức (RESOLVED);
|Sinh viên|
if (Hài lòng với kết quả?) then (Chưa hài lòng)
  :Yêu cầu xử lý lại (REOPEN);
  stop
else (Hài lòng)
  :Xác nhận đóng & Đánh giá 1-5 sao (CLOSED);
  stop
endif
@enduml
```

---

### 2. Activity 2 — Sinh viên soạn & gửi phản ánh có AI hỗ trợ

```plantuml
@startuml
start
:Mở trang Tạo phản ánh (/tickets/new);
:Nhập tiêu đề, nội dung, loại & đính kèm tệp;
if (Sử dụng AI hỗ trợ?) then (Gợi ý danh mục)
  :Gọi /api/ai/classify chọn danh mục phù hợp;
elseif (Viết lại văn phong)
  :Gọi /api/ai/rewrite chuẩn hóa nội dung;
else (Không)
endif
:Hệ thống kiểm tra trùng lặp (/api/ai/check-duplicate);
if (Phát hiện hồ sơ tương tự?) then (Có)
  :Hiển thị cảnh báo gợi ý các hồ sơ liên quan;
endif
if (Chọn hành động?) then (Lưu nháp)
  :Lưu trạng thái DRAFT;
else (Gửi chính thức)
  :Phát sinh mã & Lưu SUBMITTED;
  :Gửi thông báo tới Điều phối viên;
endif
stop
@enduml
```

---

### 3. Activity 3 — Điều phối viên tiếp nhận & phân công (Thủ công / Hàng loạt / AI Cân bằng tải)

```plantuml
@startuml
start
:Mở Hàng đợi tiếp nhận (/queue);
:Lọc theo trạng thái hoặc chip VIP\n(Khẩn cấp / Chờ > 24h / Nghi trùng Spam);
if (Chọn hình thức điều phối?) then (Thủ công 1 hồ sơ)
  :Mở hộp thoại Phân công\n(Xem số việc đang mở của từng cán bộ);
  :Chọn Phòng ban, Cán bộ, Mức ưu tiên, Hạn SLA;
elseif (Phân công hàng loạt)
  :Tích chọn nhiều hồ sơ trên bảng;
  if (Cách chia?) then (Chọn thủ công)
    :Gọi /api/tickets/bulk-assign;
  else (AI tự động chia)
    :Gọi /api/tickets/bulk-auto-assign;
  endif
else (AI Phân công nhanh 1 chạm)
  :Gọi /api/tickets/{id}/auto-assign;
  :AI phân loại & chọn cán bộ ít việc nhất;
endif
:Cập nhật trạng thái ASSIGNED + Ghi lịch sử + Gửi thông báo;
stop
@enduml
```

---

### 4. Activity 4 — Cán bộ xử lý trên Kanban & Quản lý SLA

```plantuml
@startuml
start
:Mở Việc được giao (/assigned) hoặc Dashboard SLA;
:Chọn chế độ hiển thị (Bảng hoặc Kanban 4 cột);
:Lọc hồ sơ Sắp hết hạn (< 12h) hoặc Chung phòng ban;
if (Hồ sơ đang ở trạng thái ASSIGNED?) then (Có)
  :Bấm "Bắt đầu xử lý" (Chuyển IN_PROGRESS);
endif
:Mở chi tiết hồ sơ (/tickets/{id});
if (Hướng xử lý?) then (Thiếu thông tin)
  :Bấm Yêu cầu SV bổ sung (WAITING_STUDENT);
elseif (Không thuộc thẩm quyền)
  :Chuyển tiếp sang đơn vị / cán bộ khác;
else (Đủ căn cứ trả lời)
  :Dùng "AI Gợi ý nội dung" hoặc "Mẫu nhanh 1 chạm";
  :Chọn tệp minh chứng (tùy chọn) & Bấm Trả kết quả (RESOLVED);
endif
stop
@enduml
```

---

### 5. Activity 5 — Quản trị viên nhập sinh viên hàng loạt (CSV / XLSX)

```plantuml
@startuml
start
:Mở Quản trị Tài khoản (/admin/users);
:Bấm "Tải file CSV mẫu" (mau_nhap_sinh_vien.csv);
:Điền danh sách sinh viên & chọn tệp .csv / .xlsx;
:Gửi tệp lên /api/admin/users/import;
while (Còn dòng dữ liệu?) is (Có)
  if (Email hợp lệ & chưa tồn tại?) then (Không / Trùng)
    :Bỏ qua dòng & tăng bộ đếm skipped;
  else (Hợp lệ)
    :Tạo tài khoản & gán vai trò STUDENT;
  endif
endwhile (Hết)
:Ghi Audit Log & hiển thị số lượng tạo mới / bỏ qua;
stop
@enduml
```

---

## PHẦN 2: 6 SƠ ĐỒ TUẦN TỰ (SEQUENCE DIAGRAMS)

### 6. Sequence 1 — Đăng nhập & Khởi tạo bảo mật CSRF

```plantuml
@startuml
autonumber
actor "Người dùng" as U
participant "React SPA" as UI
participant "FastAPI Backend" as API
database "SQL Server / SQLite" as DB

U -> UI : Nhập email & mật khẩu
UI -> API : GET /api/csrf-cookie
API --> UI : 200 OK (csrf_token)
UI -> API : POST /api/login (Header X-CSRF-TOKEN)
API -> DB : Kiểm tra bảng users & user_roles
DB --> API : Thông tin tài khoản + danh sách roles
API --> UI : 200 OK (Set-Cookie session + user JSON)
UI -> API : GET /api/directory
API -> DB : Lấy danh mục, phòng ban & số việc đang mở
DB --> API : Dữ liệu directory
API --> UI : Hiển thị Dashboard đúng theo vai trò
@enduml
```

---

### 7. Sequence 2 — Gửi phản ánh / kiến nghị

```plantuml
@startuml
autonumber
actor "Sinh viên" as SV
participant "DraftEditor UI" as UI
participant "FastAPI Backend" as API
database "SQL Server / SQLite" as DB

SV -> UI : Nhập thông tin & bấm Gửi hồ sơ
UI -> API : POST /api/tickets (submit = true)
API -> DB : Kiểm tra danh mục & hạn SLA mặc định
API -> DB : INSERT tickets (status = SUBMITTED, due_at)
API -> DB : INSERT ticket_status_history & audit_logs
API -> DB : INSERT notifications cho Điều phối viên
DB --> API : Trả về hồ sơ vừa tạo
API --> UI : 201 Created (Thông tin & mã hồ sơ)
UI --> SV : Chuyển tới trang chi tiết hồ sơ
@enduml
```

---

### 8. Sequence 3 — AI Phân công tự động cân bằng tải

```plantuml
@startuml
autonumber
actor "Điều phối viên" as COORD
participant "Queue / Detail UI" as UI
participant "FastAPI (/auto-assign)" as API
participant "AI Classifier" as AI
database "SQL Server / SQLite" as DB

COORD -> UI : Bấm "AI Phân công nhanh"
UI -> API : POST /api/tickets/{id}/auto-assign
API -> DB : Lấy thông tin hồ sơ SUBMITTED
API -> AI : ai_classify_ticket(title, description)
AI --> API : Gợi ý category_id & department_id
API -> DB : Truy vấn cán bộ active có số việc mở ít nhất
DB --> API : Trả về staff_id tối ưu
API -> DB : INSERT ticket_assignments & UPDATE tickets (ASSIGNED)
API -> DB : INSERT ticket_status_history, audit_logs, notifications
API --> UI : 200 OK (Đã phân công tối ưu cho cán bộ X)
@enduml
```

---

### 9. Sequence 4 — Trả kết quả kèm AI Gợi ý & Minh chứng

```plantuml
@startuml
autonumber
actor "Cán bộ xử lý" as STAFF
participant "ActionDialog (resolve)" as UI
participant "FastAPI Backend" as API
collections "Thư mục uploads/" as FS
database "SQL Server / SQLite" as DB

STAFF -> UI : Bấm "AI Gợi ý nội dung"
UI -> API : POST /api/ai/draft-reply (mode = resolve)
API --> UI : Trả về mẫu kết quả phù hợp ngữ cảnh
STAFF -> UI : Chọn tệp minh chứng & bấm "Trả kết quả"
UI -> API : POST /api/tickets/{id}/resolve (body, version)
API -> DB : Kiểm tra version & UPDATE status = RESOLVED
API -> DB : INSERT ticket_messages (RESOLUTION) & notifications
API --> UI : 200 OK
UI -> API : POST /api/tickets/{id}/attachments (FormData file)
API -> FS : Lưu tệp vật lý với UUID
API -> DB : INSERT attachments
API --> UI : 200 OK & tải lại chi tiết hồ sơ
@enduml
```

---

### 10. Sequence 5 — Sinh viên đánh giá, đóng hoặc yêu cầu xử lý lại

```plantuml
@startuml
autonumber
actor "Sinh viên" as SV
participant "TicketDetail UI" as UI
participant "FastAPI Backend" as API
database "SQL Server / SQLite" as DB

alt Hài lòng & Đóng hồ sơ
  SV -> UI : Bấm "Xác nhận đóng" / Đánh giá sao
  UI -> API : POST /api/tickets/{id}/close (hoặc /rate)
  API -> DB : UPDATE tickets (CLOSED) / INSERT ratings
  API -> DB : Ghi lịch sử & thông báo cho Cán bộ
  API --> UI : 200 OK (Đã đóng & ghi nhận đánh giá)
else Chưa hài lòng & Mở lại
  SV -> UI : Bấm "Yêu cầu xử lý lại" + Nhập lý do
  UI -> API : POST /api/tickets/{id}/reopen (reason, version)
  API -> DB : UPDATE tickets (status = IN_PROGRESS)
  API -> DB : INSERT ticket_status_history & notification tới Cán bộ
  API --> UI : 200 OK (Hồ sơ đã mở lại)
end
@enduml
```

---

### 11. Sequence 6 — Cập nhật thông báo Realtime (Polling + Toast)

```plantuml
@startuml
participant "Layout.tsx (Browser)" as L
participant "FastAPI (/api/notifications)" as API
database "SQL Server / SQLite" as DB

loop Mỗi 15 giây
  L -> API : GET /api/notifications?per_page=1
  API -> DB : Đếm thông báo chưa đọc & lấy tin mới nhất
  DB --> API : Số lượng unread + notice mới nhất
  API --> L : 200 OK (meta.unread, data[0])
  alt unread mới > unread trước đó
    L -> L : Cập nhật badge chuông & bật Toast nổi (6s)
  end
end
@enduml
```
