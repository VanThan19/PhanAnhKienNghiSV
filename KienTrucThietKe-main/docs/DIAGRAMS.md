# Sơ đồ kiến trúc và nghiệp vụ

Các sơ đồ mô tả mã thực tế; lớp/endpoint chính giữ đúng tên trong project.

## Activity — một lượt xử lý

~~~mermaid
flowchart TD
    A([Sinh viên đăng nhập]) --> B[Tạo và lưu DRAFT]
    B --> C[Thêm minh chứng private]
    C --> D{Nội dung hợp lệ?}
    D -->|Không| B
    D -->|Có| E[Submit: mã, SLA, history, notify]
    E --> F{Điều phối tiếp nhận}
    F -->|Ngoài phạm vi + lý do| R[REJECTED]
    F -->|Sinh viên rút trước phân công| X[CANCELLED]
    F -->|Người nhận hợp lệ| G[ASSIGNED]
    G --> H[Cán bộ hiện tại bắt đầu]
    H --> I[IN_PROGRESS]
    I --> J{Cần bổ sung?}
    J -->|Có| K[INFO_REQUEST + WAITING_STUDENT]
    K --> L[Sinh viên: INFO_RESPONSE]
    L --> I
    J -->|Đủ thông tin| M[RESOLUTION + RESOLVED]
    M --> N{Sinh viên kiểm tra}
    N -->|Còn lỗi + lý do| I
    N -->|Xác nhận| O[CLOSED]
    O --> P[Đánh giá một lần]
    P --> Z([Kết thúc])
~~~

## State

~~~mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> SUBMITTED: submit
    SUBMITTED --> ASSIGNED: assign
    SUBMITTED --> REJECTED: reject + reason
    SUBMITTED --> CANCELLED: cancel
    ASSIGNED --> IN_PROGRESS: start
    ASSIGNED --> ASSIGNED: transfer + reason
    IN_PROGRESS --> ASSIGNED: transfer + reason
    IN_PROGRESS --> WAITING_STUDENT: request-information + body
    WAITING_STUDENT --> IN_PROGRESS: messages của chủ hồ sơ
    IN_PROGRESS --> RESOLVED: resolve + body
    RESOLVED --> IN_PROGRESS: reopen + reason
    RESOLVED --> CLOSED: close của chủ hồ sơ
    CLOSED --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
~~~

messages/internal-note/classify/rate có thể tăng version mà không đổi trạng thái. Không có API đặt status tùy ý.

## Class — trọng tâm quy trình

~~~mermaid
classDiagram
    class TicketController {
        index()
        store()
        show()
        update()
        action()
    }
    class TicketRequest {
        rules()
    }
    class TicketService {
        create()
        execute()
        assertVersion()
    }
    class Workflow {
        TRANSITIONS
        target()
    }
    class TicketPolicy {
        view()
        create()
        act()
    }
    class Access {
        scope()
        owner()
        staff()
        canSeeInternal()
    }
    class TicketResource {
        toArray()
    }
    class Ticket {
        status
        version
        submitted_version
        due_at
        messages()
        statusHistory()
        assignments()
        rating()
    }
    class AttachmentService {
        upload()
        delete()
        canDownload()
    }
    class ReportingService {
        summarize()
    }
    TicketController --> TicketRequest
    TicketController --> TicketService
    TicketController --> TicketResource
    TicketService --> TicketPolicy
    TicketPolicy --> Access
    TicketService --> Workflow
    TicketService --> Ticket
    TicketResource --> Access
    AttachmentService --> Access
    AttachmentService --> TicketService
    ReportingService --> Ticket
~~~

## Sequence — gửi hồ sơ

~~~mermaid
sequenceDiagram
    actor SV as Sinh viên
    participant UI as DraftEditor
    participant API as TicketController
    participant REQ as TicketRequest
    participant S as TicketService
    participant P as TicketPolicy
    participant DB as MySQL
    SV->>UI: Bấm gửi
    UI->>API: PUT draft + version + nội dung
    API->>REQ: validate
    API->>S: execute(update)
    S->>DB: BEGIN, SELECT FOR UPDATE
    S->>P: chủ nháp + tài khoản/role
    S->>DB: lưu nội dung, version++, audit, COMMIT
    UI->>API: POST submit chỉ version
    API->>S: execute(submit)
    S->>DB: BEGIN, SELECT FOR UPDATE
    S->>P: quyền submit hiện tại
    alt retry đúng submitted_version
        S-->>API: trả hồ sơ hiện tại, không tạo thêm
    else nháp hợp lệ
        S->>DB: mã, submitted_at, due_at, version++
        S->>DB: history + notify + audit, COMMIT
    end
    API-->>UI: TicketResource thuộc quyền
~~~

## Sequence — phân công/chuyển

~~~mermaid
sequenceDiagram
    actor DP as Điều phối
    participant API as TicketController
    participant S as TicketService
    participant P as TicketPolicy
    participant DB as MySQL
    DP->>API: assign hoặc transfer + version
    API->>S: dữ liệu đã validate
    S->>DB: BEGIN, khóa ticket
    S->>P: COORDINATOR, không DRAFT
    S->>S: kiểm version + Workflow
    S->>DB: đọc thành viên STAFF hoạt động bằng shared lock
    S->>DB: ghi assignment, current staff/department
    S->>DB: ASSIGNED + version++, history kể cả cùng ASSIGNED
    S->>DB: notify + audit, COMMIT
    API-->>DP: Resource mới
    Note over P,DB: Cán bộ cũ không còn thỏa Access::staff/scope khi đọc/file/notification/report
~~~

## Sequence — trả lời và đóng

~~~mermaid
sequenceDiagram
    actor CB as Cán bộ hiện tại
    actor SV as Sinh viên chủ hồ sơ
    participant S as TicketService
    participant DB as MySQL
    CB->>S: resolve(body, version)
    S->>DB: BEGIN + khóa, Policy + version + trạng thái
    S->>DB: RESOLUTION, RESOLVED, resolved_at, history, notify, audit
    S->>DB: COMMIT
    SV->>S: close(version)
    S->>DB: BEGIN + khóa, kiểm chủ hồ sơ và RESOLVED
    S->>DB: CLOSED, closed_at, version++, history, notify, audit, COMMIT
    SV->>S: rate(score, comment, version)
    S->>DB: BEGIN + khóa, CLOSED + chủ + chưa đánh giá
    S->>DB: rating UNIQUE, version++, audit, COMMIT
~~~

## Sequence — xử lý lại

~~~mermaid
sequenceDiagram
    actor SV as Chủ hồ sơ
    participant API as TicketController
    participant S as TicketService
    participant DB as MySQL
    SV->>API: POST reopen(reason, version)
    API->>S: execute(reopen)
    S->>DB: BEGIN + khóa ticket
    S->>S: Policy chủ + version + RESOLVED
    S->>DB: COMMENT lý do công khai
    S->>DB: IN_PROGRESS, resolved_at=NULL, version++
    Note over S,DB: due_at và các RESOLUTION/history cũ giữ nguyên
    S->>DB: history + notify + audit, COMMIT
    API-->>SV: Resource + tiến độ mới
~~~

## C4 Context — hệ thống trong môi trường

~~~mermaid
flowchart LR
    SV[Sinh viên] -->|gửi, bổ sung, xác nhận| SYS[Student Voice / Hệ thống tiếp nhận]
    DP[Điều phối] -->|phân loại, phân công, báo cáo| SYS
    CB[Cán bộ đơn vị] -->|xử lý hồ sơ hiện được giao| SYS
    AD[Quản trị] -->|tài khoản và dữ liệu nền| SYS
    SYS -->|hồ sơ và tiến độ theo quyền| SV
~~~

## C4 Container — các phần chạy

~~~mermaid
flowchart LR
    U[Người dùng] --> SPA[React + TypeScript / trình duyệt]
    subgraph SERVER[Ứng dụng Laravel cùng origin]
        HTTP[Routes + web session + CSRF]
        ID[Identity: IdentityService]
        ORG[Organization: AdminService + Directory]
        T[Tickets: Policy + TicketService + Workflow]
        A[Attachments: AttachmentService]
        N[Notifications: controller + sự kiện trong Service]
        R[Reporting: TicketQuery + ReportingService]
    end
    SPA -->|HTTPS khi triển khai / HTTP local| HTTP
    HTTP --> ID
    HTTP --> ORG
    HTTP --> T
    HTTP --> A
    HTTP --> N
    HTTP --> R
    ORG --> DB[(MySQL 8.4)]
    T --> DB
    ID --> DB
    N --> DB
    R --> DB
    A --> DB
    A --> F[(Private filesystem)]
~~~

Đây là một Modular Monolith: một ứng dụng, một database; phân chia theo trách nhiệm bằng các Service/Policy/Request/Resource. Giữ cấu trúc thư mục Laravel có sẵn, chưa tách thành package độc lập hay microservice. Controller/Models dùng chung không đồng nghĩa mỗi bảng là một service mạng.

## Deployment local

~~~mermaid
flowchart TD
    B[Chrome / desktop hoặc mobile viewport] -->|127.0.0.1:8000| L[PHP artisan serve / Laravel]
    B -.->|dev.bat: HMR 5173| V[Vite]
    L -->|TCP 127.0.0.1:3307| M[MySQL 8.4.3 instance riêng]
    M --> DEV[(student_feedback)]
    M --> TEST[(student_feedback_test)]
    L --> FS[storage/app/private]
    M --> DATA[storage/app/mysql-data]
    E[Chrome Playwright E2E] -->|8001, env e2e| EL[Laravel test server]
    EL --> TEST
    EL --> EFS[storage/app/e2e-private]
~~~

Bản Compose chỉ cung cấp MySQL ở 3308, chưa được chạy trên máy này. Triển khai thực tế cần web server, HTTPS và cấu hình vận hành riêng; sơ đồ local không phải tuyên bố production.


---

## Activity — Sinh viên soạn & gửi phản ánh có AI hỗ trợ

~~~mermaid
flowchart TD
    S([Bắt đầu]) --> A["Mở trang Tạo phản ánh (/tickets/new)"]
    A --> B["Nhập tiêu đề, nội dung, loại & đính kèm tệp"]
    B --> C{"Dùng AI hỗ trợ?"}
    C -->|Gợi ý danh mục| D["Gọi /api/ai/classify"]
    C -->|Viết lại văn phong| E["Gọi /api/ai/rewrite"]
    D --> F["Kiểm tra trùng lặp (/api/ai/check-duplicate)"]
    E --> F
    C -->|Không| F
    F --> G{"Chọn hành động"}
    G -->|Lưu nháp| H["Lưu trạng thái DRAFT"]
    G -->|Gửi chính thức| I["Phát sinh mã & gửi (SUBMITTED)"]
    I --> J["Gửi thông báo tới Điều phối viên"]
    H --> K([Kết thúc])
    J --> K
~~~

## Activity — Điều phối viên phân công (Thủ công / Hàng loạt / AI Cân bằng tải)

~~~mermaid
flowchart TD
    S([Bắt đầu]) --> A["Mở Hàng đợi tiếp nhận (/queue)"]
    A --> B["Lọc theo trạng thái hoặc chip VIP (Khẩn cấp / Chờ > 24h / Spam)"]
    B --> C{"Chọn hình thức điều phối"}
    C -->|Thủ công 1 hồ sơ| D["Mở hộp thoại Phân công (xem số việc đang mở của cán bộ)"]
    C -->|Hàng loạt| E["Tích chọn nhiều hồ sơ trên bảng"]
    E --> F{"Cách chia"}
    F -->|Chọn phòng ban/cán bộ| G["Gọi /api/tickets/bulk-assign"]
    F -->|AI tự động chia| H["Gọi /api/tickets/bulk-auto-assign"]
    C -->|AI 1 chạm| I["Bấm AI Phân công nhanh (/api/tickets/{id}/auto-assign)"]
    D --> J["Cập nhật ASSIGNED + ghi lịch sử + gửi thông báo"]
    G --> J
    H --> J
    I --> J
    J --> K([Kết thúc])
~~~

## Activity — Cán bộ xử lý trên Kanban & Quản lý SLA

~~~mermaid
flowchart TD
    S([Bắt đầu]) --> A["Mở Việc được giao (/assigned) hoặc Dashboard SLA"]
    A --> B["Chuyển chế độ Bảng hoặc Kanban 4 cột"]
    B --> C["Lọc hồ sơ Sắp hết hạn (< 12h) hoặc Chung phòng ban"]
    C --> D{"Hồ sơ ở trạng thái ASSIGNED?"}
    D -->|Có| E["Bấm Bắt đầu xử lý (chuyển IN_PROGRESS)"]
    D -->|Đã nhận| F["Mở chi tiết hồ sơ (/tickets/{id})"]
    E --> F
    F --> G{"Hướng xử lý"}
    G -->|Thiếu thông tin| H["Yêu cầu SV bổ sung (WAITING_STUDENT)"]
    G -->|Đủ căn cứ| I["Dùng AI Gợi ý trả lời hoặc Mẫu nhanh 1 chạm"]
    I --> J["Đính kèm ảnh/tệp minh chứng (nếu có) & Trả kết quả (RESOLVED)"]
    H --> K([Kết thúc])
    J --> K
~~~

## Activity — Quản trị viên nhập sinh viên hàng loạt (CSV / XLSX)

~~~mermaid
flowchart TD
    S([Bắt đầu]) --> A["Mở Quản trị Tài khoản (/admin/users)"]
    A --> B["Bấm Tải file CSV mẫu (mau_nhap_sinh_vien.csv)"]
    B --> C["Điền danh sách sinh viên & chọn tệp .csv / .xlsx"]
    C --> D["Gửi lên /api/admin/users/import"]
    D --> E{"Email hợp lệ & chưa tồn tại?"}
    E -->|Đã tồn tại / thiếu| F["Bỏ qua dòng & tăng bộ đếm skipped"]
    E -->|Hợp lệ| G["Tạo tài khoản & gán vai trò STUDENT"]
    F --> H{"Còn dòng tiếp theo?"}
    G --> H
    H -->|Có| E
    H -->|Hết| I["Ghi Audit Log & trả kết quả số tạo mới / bỏ qua"]
    I --> J([Kết thúc])
~~~

## Sequence — Đăng nhập & Khởi tạo CSRF

~~~mermaid
sequenceDiagram
    actor U as Người dùng
    participant UI as React SPA
    participant API as FastAPI Backend
    participant DB as SQL Server / SQLite
    U->>UI: Mở trang & nhập email/mật khẩu
    UI->>API: GET /api/csrf-cookie
    API-->>UI: 200 OK (csrf_token)
    UI->>API: POST /api/login (X-CSRF-TOKEN)
    API->>DB: Kiểm tra users & user_roles
    DB-->>API: Thông tin user + danh sách roles
    API-->>UI: 200 OK (Set-Cookie session + user JSON)
    UI->>API: GET /api/directory
    API->>DB: Lấy danh mục, phòng ban & open_count cán bộ
    DB-->>API: Dữ liệu directory
    API-->>UI: Hiển thị Dashboard đúng theo vai trò
~~~

## Sequence — AI Phân công tự động cân bằng tải

~~~mermaid
sequenceDiagram
    actor C as Điều phối viên
    participant UI as TicketList / TicketDetail
    participant API as FastAPI (/auto-assign)
    participant AI as ai_classify_ticket
    participant DB as SQL Server / SQLite
    C->>UI: Bấm "AI Phân công nhanh"
    UI->>API: POST /api/tickets/{id}/auto-assign
    API->>DB: Lấy thông tin hồ sơ SUBMITTED
    API->>AI: Phân tích tiêu đề & mô tả
    AI-->>API: Gợi ý category_id & department_id
    API->>DB: Truy vấn cán bộ active có open_cnt nhỏ nhất
    DB-->>API: Trả về staff_id tối ưu
    API->>DB: INSERT ticket_assignments + UPDATE tickets (ASSIGNED)
    API->>DB: INSERT ticket_status_history + audit_logs + notifications
    API-->>UI: 200 OK (Thông báo đã giao cho cán bộ X)
~~~

## Sequence — Trả kết quả kèm AI Gợi ý & Minh chứng

~~~mermaid
sequenceDiagram
    actor S as Cán bộ xử lý
    participant UI as ActionDialog (resolve)
    participant API as FastAPI Backend
    participant FS as Thư mục uploads/
    participant DB as SQL Server / SQLite
    S->>UI: Bấm "AI Gợi ý nội dung"
    UI->>API: POST /api/ai/draft-reply
    API-->>UI: Trả về mẫu kết quả xử lý phù hợp
    S->>UI: Chọn tệp minh chứng & bấm "Trả kết quả"
    UI->>API: POST /api/tickets/{id}/resolve (body, version)
    API->>DB: Kiểm tra version & UPDATE status = RESOLVED
    API->>DB: INSERT message (RESOLUTION) + notifications tới Sinh viên
    API-->>UI: 200 OK
    UI->>API: POST /api/tickets/{id}/attachments (FormData file)
    API->>FS: Lưu tệp vật lý với UUID
    API->>DB: INSERT attachments
    API-->>UI: 200 OK & tải lại chi tiết hồ sơ
~~~

## Sequence — Cập nhật thông báo Realtime (Polling + Toast)

~~~mermaid
sequenceDiagram
    participant L as Layout.tsx (Browser)
    participant API as FastAPI (/api/notifications)
    participant DB as SQL Server / SQLite
    loop Mỗi 15 giây
        L->>API: GET /api/notifications?per_page=1
        API->>DB: Đếm thông báo chưa đọc & lấy tin mới nhất
        DB-->>API: unread count + notice mới nhất
        API-->>L: 200 OK (meta.unread, data[0])
        alt unread mới > unread trước đó
            L->>L: Cập nhật badge chuông & bật Toast nổi (6s)
        end
    end
~~~
