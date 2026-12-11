# Hệ thống Student Voice — Tổng hợp Chức năng theo Quyền & Kịch bản Thuyết trình Demo

> **Student Voice** là Cổng tiếp nhận, điều phối và xử lý phản ánh & kiến nghị sinh viên, xây dựng trên **FastAPI (Python)** + **React / TypeScript / Vite**, hỗ trợ **Microsoft SQL Server** (`StudentFeedback`) và **SQLite fallback**.

---

## 1. Các tính năng dùng chung toàn hệ thống

- **Đăng nhập & Phiên làm việc an toàn**:
  - Xác thực cookie phiên + bảo vệ **CSRF Token** (`/api/csrf-cookie`).
  - Tự động phát hiện hết phiên và cho phép đăng nhập lại mà không mất dữ liệu đang thao tác.
- **Thanh tìm nhanh `Ctrl+K` (Command Palette)**:
  - Mở nhanh từ mọi trang bằng phím tắt `Ctrl+K` (hoặc `Cmd+K` trên macOS).
  - Hỗ trợ tìm **không dấu tiếng Việt** (ví dụ gõ `hang doi`, `qua han`, `bao cao`, `nguoi dung`) để nhảy thẳng tới chức năng theo đúng quyền hoặc mở hồ sơ theo mã/tiêu đề.
- **Thông báo Realtime (Auto-polling + Toast nổi)**:
  - Tự động kiểm tra thông báo mới mỗi **15 giây**; khi có cập nhật mới sẽ tự tăng badge trên chuông và bật hộp **Toast** góc dưới bên trái (không cần nhấn F5).
- **Giao diện Sáng / Tối (Dark / Light Mode)**:
  - Chuyển đổi trực tiếp trên thanh công cụ trên cùng và lưu trạng thái theo trình duyệt.
- **Tài khoản cá nhân & Hướng dẫn sử dụng** (`/account`, `/guide`):
  - Xem thông tin tài khoản, vai trò, đổi mật khẩu và xem hướng dẫn nghiệp vụ.

---

## 2. Chức năng chi tiết theo từng Quyền (4 Vai trò)

### A. Quyền Sinh viên (`STUDENT`)
Thiết kế tối giản, thân thiện, tập trung vào việc gửi phản ánh nhanh và theo dõi minh bạch:

1. **Tổng quan Sinh viên** (`/`):
   - Thống kê nhanh hồ sơ của bản thân (Đang chờ, Đang xử lý, Chờ bổ sung, Hoàn tất).
   - Danh sách hồ sơ gần đây và lối tắt tạo mới.
2. **Tạo & Gửi phản ánh / kiến nghị** (`/tickets/new`):
   - Lưu bản nháp (`DRAFT`) hoặc gửi chính thức (`SUBMITTED`).
   - Hỗ trợ chọn loại (`Phản ánh` / `Kiến nghị`), danh mục, mức độ/đơn vị liên quan, thời gian & địa điểm sự việc, tùy chọn **ẩn danh** (`is_anonymous`), và **đính kèm tệp** (`.pdf`, `.jpg`, `.png`, `.doc`, `.docx`).
   - **AI hỗ trợ khi soạn thảo**:
     - Tự động gợi ý phân loại danh mục (`/api/ai/classify`).
     - Viết lại nội dung trang trọng, rõ ý (`/api/ai/rewrite`).
     - Kiểm tra trùng lặp / cảnh báo phản ánh tương tự (`/api/ai/check-duplicate`).
3. **Yêu cầu của tôi** (`/tickets` & `/tickets/:id`):
   - Tìm kiếm, lọc, xem chi tiết tiến độ xử lý (Timeline), trao đổi hai chiều với cán bộ, bổ sung thông tin/tệp khi trạng thái là `WAITING_STUDENT`.
   - **Xác nhận đóng** (`CLOSE`) hoặc **Yêu cầu xử lý lại** (`REOPEN`) khi đã có kết quả (`RESOLVED`), hoặc **Hủy hồ sơ** (`CANCEL`) khi chưa hoàn tất.
4. **Kiến nghị cộng đồng & Ủng hộ** (`/community`):
   - Xem các kiến nghị công khai, bấm **Ủng hộ (Vote)** để tăng độ ưu tiên chú ý cho các vấn đề chung của sinh viên.
5. **Trung tâm Đánh giá hài lòng** (`/ratings`):
   - Đánh giá từ 1–5 sao và để lại nhận xét cho các hồ sơ đã được xử lý (`RESOLVED` / `CLOSED`).
6. **Trợ lý AI (Chatbot)** (nút nổi góc phải):
   - Giải đáp nhanh quy trình gửi phản ánh, cách theo dõi tiến độ và hướng dẫn sử dụng cổng Student Voice (`/api/ai/chat`).

---

### B. Quyền Điều phối viên (`COORDINATOR`)
Đóng vai trò "trung tâm điều hành", tiếp nhận, phân loại và phân bổ tải hợp lý cho các đơn vị:

1. **Dashboard Điều phối** (`/`):
   - 4 thẻ chỉ số trọng tâm: **Chờ tiếp nhận mới**, **Đang xử lý tại đơn vị** (kèm số quá hạn), **Đã hoàn tất**, **Điểm hài lòng TB**.
   - Bảng **Hồ sơ chờ tiếp nhận (cũ nhất trước)** giúp tránh bỏ sót hồ sơ gửi lâu.
   - **Biểu đồ Tải xử lý theo Phòng ban**: hiển thị số hồ sơ đang mở (`open_count`) và cảnh báo số hồ sơ quá hạn (`overdue_count`) của từng phòng ban.
2. **Hàng đợi tiếp nhận** (`/queue`):
   - **Tab trạng thái nhanh**: `Chờ tiếp nhận`, `Đã phân công`, `Đang xử lý`, `Chờ bổ sung`, `Tất cả hồ sơ`.
   - **Chip lọc nhanh VIP**: `Tất cả`, `🚨 Khẩn cấp / Quá hạn`, `⏳ Chờ > 24h`, `♻️ Nghi trùng / Spam`.
   - **✨ AI Phân công nhanh 1 chạm**:
     - Trên từng dòng ở `/queue`, trong chi tiết hồ sơ (`/tickets/:id`), hoặc nút **✨ AI Phân công tất cả chờ tiếp nhận** (`/api/tickets/bulk-auto-assign`).
     - Tự động xác định phòng ban phù hợp và chọn **cán bộ đang hoạt động có ít việc đang mở nhất** (Load Balancing).
   - **Phân công hàng loạt** (`/api/tickets/bulk-assign`):
     - Tích chọn nhiều hồ sơ trên `/queue`, chọn phòng ban & cán bộ (kèm hiển thị `(N việc đang mở)`) rồi phân công 1 lần, hoặc bấm **✨ AI Tự động chia**.
3. **Nghiệp vụ điều phối trên chi tiết hồ sơ** (`/tickets/:id`):
   - **Phân công** (`assign`): chọn phòng ban, cán bộ (có số việc đang mở), mức ưu tiên (`LOW` / `NORMAL` / `HIGH` / `URGENT`) và hạn SLA tùy chỉnh.
   - **Phân loại lại** (`classify`), **Chuyển tiếp** (`transfer`), **Từ chối** (`reject`), **Ghi chú nội bộ** (`internal-note` — chỉ nội bộ thấy, sinh viên không thấy).
4. **Báo cáo & Xuất dữ liệu** (`/reports`):
   - Lọc theo khoảng ngày, loại, trạng thái, danh mục, đơn vị; xuất **CSV** và **Excel (`.xlsx`)**.

---

### C. Quyền Cán bộ xử lý (`STAFF`)
Tập trung vào tốc độ xử lý đúng hạn SLA và chất lượng phản hồi cho sinh viên:

1. **Dashboard Cán bộ** (`/`):
   - 4 thẻ chỉ số riêng: **Việc chờ bắt đầu**, **Đang trực tiếp xử lý** (kèm số quá hạn), **Đã hoàn tất**, **Điểm hài lòng TB**.
   - Danh sách **Công việc cần xử lý (ưu tiên hạn SLA)** sắp theo hạn xử lý gần nhất lên đầu, kèm **huy hiệu đếm ngược SLA**.
   - Khối **Tiến độ công việc cá nhân** phân bổ theo từng trạng thái.
2. **Công việc được giao** (`/assigned`):
   - **2 chế độ xem**: chuyển đổi linh hoạt giữa **📋 Bảng** và **🗂 Kanban 4 cột** (`Chờ bắt đầu` → `Đang xử lý` → `Chờ SV bổ sung` → `Đã trả lời`).
   - **Tab trạng thái & Lọc VIP**: lọc nhanh `⏰ Sắp hết hạn (< 12h)` và `🚨 Khẩn cấp / Quá hạn`.
   - **Phân biệt rõ việc**: hiển thị nhãn **`Chung phòng ban · Cần nhận`** đối với hồ sơ được giao chung cho phòng ban chưa chỉ định đích danh.
   - **Nút ▶ Bắt đầu xử lý 1 chạm**: nhận và chuyển ngay hồ sơ `ASSIGNED` sang `IN_PROGRESS` ngay trên bảng hoặc thẻ Kanban.
3. **Xử lý & Trả kết quả trên chi tiết hồ sơ** (`/tickets/:id`):
   - **Đếm ngược SLA trực quan**: `⏱ Còn Xh`, `⏱ Còn X ngày`, `🔥 Quá hạn Xh`.
   - **✨ AI Gợi ý phản hồi / kết quả** (`/api/ai/draft-reply`): tự động soạn thảo câu trả lời lịch sự, đúng ngữ cảnh khi trao đổi, yêu cầu bổ sung hoặc trả kết quả.
   - **Chip Mẫu câu nhanh 1 chạm**: điền nhanh các mẫu câu thường dùng (*Đang kiểm tra*, *Cần bổ sung*, *Đã khắc phục*...).
   - **Đính kèm minh chứng khi Trả kết quả**: chọn trực tiếp tệp ảnh/PDF/DOC minh chứng ngay trong hộp thoại **Trả kết quả (`resolve`)** để tải lên cùng lúc.
   - **Ghi chú nội bộ** (`internal-note`) & **Chuyển tiếp** (`transfer`) sang đơn vị/cán bộ khác (kèm số việc đang mở).
4. **Báo cáo & Thống kê** (`/reports`): xem thống kê và xuất CSV/Excel trong phạm vi được giao.

---

### D. Quyền Quản trị viên (`ADMIN`)
Đúng nguyên tắc tách quyền: **chỉ quản trị dữ liệu nền & thống kê toàn hệ thống**, không can thiệp nội dung từng hồ sơ cá nhân:

1. **Dashboard Quản trị** (`/`):
   - Tổng quan số lượng hồ sơ, tình trạng quá hạn, điểm hài lòng trung bình, phân bổ trạng thái toàn hệ thống và khối **Quản trị dữ liệu nền** (`Tài khoản`, `Đơn vị`, `Danh mục`, `Vai trò`).
   - Lối tắt nhanh tới **Quản trị hệ thống**, **Nhật ký hoạt động**, **Cấu hình SLA** và **Báo cáo**.
2. **Quản trị dữ liệu nền** (`/admin/*`):
   - **Tài khoản** (`/admin/users`): tạo/sửa/khóa tài khoản, gán vai trò, **lọc nhanh theo vai trò** (`Sinh viên`, `Điều phối`, `Cán bộ`, `Quản trị`), **nhập hàng loạt từ CSV/Excel** kèm nút **⬇ Tải file CSV mẫu**.
   - **Vai trò** (`/admin/roles`), **Đơn vị** (`/admin/departments`), **Thành viên đơn vị** (`/admin/members`), **Danh mục & Hạn SLA** (`/admin/categories`).
   - **Nhật ký hoạt động** (`/admin/audit-logs`): theo dõi toàn bộ thao tác quan trọng với nhãn hành động tiếng Việt và thời gian theo giờ Việt Nam.
   - **Cấu hình hệ thống** (`/admin/settings`): chỉnh sửa các tham số vận hành (dung lượng tệp tối đa, cấu hình SLA...).
3. **Báo cáo & Xuất Excel** (`/reports`): thống kê toàn trường và xuất CSV/Excel.

---

## 3. Hướng dẫn Thuyết trình & Demo Web (Kịch bản 5–7 phút)

### Chuẩn bị trước khi demo
1. Khởi động hệ thống bằng `run.bat` (hoặc `uvicorn backend.main:app --reload`) và mở trình duyệt tới `http://127.0.0.1:8000`.
2. Mở sẵn **3 cửa sổ trình duyệt** (1 cửa sổ thường + 2 cửa sổ ẩn danh / profile khác) để đăng nhập song song:
   - **Cửa sổ 1 — Sinh viên**: `student1@demo.local` / mật khẩu `password`
   - **Cửa sổ 2 — Điều phối viên**: `coordinator@demo.local` / mật khẩu `password`
   - **Cửa sổ 3 — Cán bộ xử lý**: `staff1@demo.local` / mật khẩu `password`
   - *(Sau đó đăng nhập `admin@demo.local` / `password` ở cuối phần demo).*

### Kịch bản trình diễn theo dòng chảy thực tế

#### Bước 1: Mở đầu & Giới thiệu tổng quan (30 giây)
- Trình bày ngắn gọn bài toán: Sinh viên gửi phản ánh qua nhiều kênh rời rạc khó theo dõi hạn xử lý (SLA). **Student Voice** chuẩn hóa quy trình khép kín gồm **4 vai trò tách biệt rõ quyền hạn**.

#### Bước 2: Góc nhìn Sinh viên — Gửi phản ánh thông minh (1.5 phút)
- Trên **Cửa sổ 1 (`student1@demo.local`)**:
  1. Cho xem nhanh **Tổng quan Sinh viên**: giao diện gọn, không có bảng biểu phức tạp; giới thiệu **Kiến nghị cộng đồng** (`/community`) và **Chatbot AI**.
  2. Vào **Tạo phản ánh** (`/tickets/new`), nhập ví dụ: *"Wifi tầng 3 khu giảng đường bị mất kết nối liên tục"*.
  3. Bấm **AI Gợi ý danh mục / Viết lại chuyên nghiệp** và nhấn **Gửi hồ sơ**.

#### Bước 3: Góc nhìn Điều phối viên — Realtime & AI Cân bằng tải (1.5 phút)
- Chuyển sang **Cửa sổ 2 (`coordinator@demo.local`)**:
  1. Chỉ ra **Toast thông báo nổi** tự hiện lên (hoặc badge chuông tăng) mà **không cần F5**.
  2. Trên Dashboard, chỉ vào khối **Tải xử lý theo Phòng ban** (hiển thị số việc đang mở & quá hạn).
  3. Mở **Hàng đợi tiếp nhận** (`/queue`): giới thiệu các chip lọc VIP (`Khẩn cấp / Quá hạn`, `Chờ > 24h`, `Nghi trùng / Spam`), tích thử chọn nhiều hồ sơ để thấy thanh **Phân công hàng loạt**, sau đó bấm **✨ AI Phân công** — hệ thống tự chọn phòng ban và giao cho cán bộ ít việc đang mở nhất.

#### Bước 4: Góc nhìn Cán bộ xử lý — Kanban & AI Trả kết quả (1.5 phút)
- Chuyển sang **Cửa sổ 3 (`staff1@demo.local`)**:
  1. Trên Dashboard, chỉ ra danh sách đã tự sắp **việc sắp hết hạn SLA lên đầu** kèm huy hiệu đếm ngược (`⏱ Còn Xh`).
  2. Vào **Công việc được giao** (`/assigned`), bật chế độ **🗂 Kanban 4 cột** và bấm **▶ Bắt đầu** ngay trên thẻ hồ sơ vừa nhận.
  3. Mở chi tiết hồ sơ, bấm **Trả kết quả**, nhấn **✨ AI Gợi ý nội dung** (hoặc chip mẫu nhanh), chọn kèm 1 ảnh minh chứng và bấm gửi.

#### Bước 5: Vòng lặp khép kín & Quản trị Admin (1 phút)
- Quay lại **Cửa sổ 1 (`student1@demo.local`)**:
  - Mở hồ sơ vừa được trả lời, bấm **Xác nhận đóng & Đánh giá 5 sao**.
- Đăng nhập **`admin@demo.local`**:
  - Cho xem Dashboard tách quyền (không xem nội dung riêng tư từng hồ sơ), vào `/admin/users` (lọc vai trò, nút tải CSV mẫu), `/admin/audit-logs` (nhật ký tiếng Việt) và `/reports` (xuất Excel `.xlsx`).
  - Nhấn `Ctrl+K` gõ không dấu (VD: `nhat ky`) để chốt ấn tượng về tốc độ thao tác.
