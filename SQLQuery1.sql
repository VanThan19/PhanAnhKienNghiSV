-- 1. TẠO CƠ SỞ DỮ LIỆU
CREATE DATABASE StudentFeedback;
GO

USE StudentFeedback;
GO

-- 2. TẠO CÁC BẢNG (TABLES)

-- Bảng Vai trò
CREATE TABLE roles (
    id INT IDENTITY(1,1) PRIMARY KEY,
    code NVARCHAR(30) UNIQUE NOT NULL,
    name NVARCHAR(100) NOT NULL
);

-- Bảng Phòng ban
CREATE TABLE departments (
    id INT IDENTITY(1,1) PRIMARY KEY,
    code NVARCHAR(30) UNIQUE NOT NULL,
    name NVARCHAR(150) NOT NULL,
    is_active BIT NOT NULL DEFAULT 1
);

-- Bảng Danh mục phản ánh
CREATE TABLE categories (
    id INT IDENTITY(1,1) PRIMARY KEY,
    code NVARCHAR(40) UNIQUE NOT NULL,
    name NVARCHAR(150) NOT NULL,
    default_department_id INT NOT NULL,
    resolution_days INT NOT NULL DEFAULT 7,
    is_active BIT NOT NULL DEFAULT 1,
    CONSTRAINT FK_categories_department FOREIGN KEY (default_department_id) REFERENCES departments(id)
);

-- Bảng Người dùng
CREATE TABLE users (
    id INT IDENTITY(1,1) PRIMARY KEY,
    full_name NVARCHAR(255) NOT NULL,
    name NVARCHAR(255) NOT NULL,
    email NVARCHAR(255) UNIQUE NOT NULL,
    student_code NVARCHAR(50) UNIQUE NULL,
    password NVARCHAR(255) NOT NULL,
    is_active BIT NOT NULL DEFAULT 1,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE()
);

-- Bảng Phân quyền người dùng - vai trò
CREATE TABLE user_roles (
    user_id INT NOT NULL,
    role_id INT NOT NULL,
    PRIMARY KEY (user_id, role_id),
    CONSTRAINT FK_user_roles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT FK_user_roles_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
);

-- Bảng Cán bộ thuộc phòng ban
CREATE TABLE department_members (
    id INT IDENTITY(1,1) PRIMARY KEY,
    department_id INT NOT NULL,
    user_id INT NOT NULL,
    is_active BIT NOT NULL DEFAULT 1,
    CONSTRAINT UQ_department_user UNIQUE (department_id, user_id),
    CONSTRAINT FK_dep_members_dep FOREIGN KEY (department_id) REFERENCES departments(id),
    CONSTRAINT FK_dep_members_user FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Bảng Hồ sơ phản ánh / kiến nghị (Tickets)
CREATE TABLE tickets (
    id INT IDENTITY(1,1) PRIMARY KEY,
    code NVARCHAR(30) UNIQUE NULL,
    student_id INT NOT NULL,
    client_request_id NVARCHAR(50) UNIQUE NOT NULL,
    type NVARCHAR(20) NOT NULL DEFAULT 'FEEDBACK', -- FEEDBACK hoặc PROPOSAL
    title NVARCHAR(255) NULL,
    description NVARCHAR(MAX) NULL,
    category_id INT NULL,
    status NVARCHAR(30) NOT NULL DEFAULT 'DRAFT', -- DRAFT, SUBMITTED, ASSIGNED, IN_PROGRESS, RESOLVED, CLOSED, REJECTED, CANCELLED
    assigned_department_id INT NULL,
    assigned_staff_id INT NULL,
    submitted_at DATETIME2 NULL,
    due_at DATETIME2 NULL,
    resolved_at DATETIME2 NULL,
    closed_at DATETIME2 NULL,
    version INT NOT NULL DEFAULT 1,
    is_anonymous BIT NOT NULL DEFAULT 0,          -- Tính năng: Chế độ ẩn danh
    ai_summary NVARCHAR(MAX) NULL,                -- Tính năng: AI tóm tắt nội dung
    ai_category NVARCHAR(100) NULL,               -- Tính năng: AI phân loại tự động
    is_spam BIT NOT NULL DEFAULT 0,               -- Tính năng: AI phát hiện trùng/spam
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    updated_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_tickets_student FOREIGN KEY (student_id) REFERENCES users(id),
    CONSTRAINT FK_tickets_category FOREIGN KEY (category_id) REFERENCES categories(id),
    CONSTRAINT FK_tickets_assigned_dep FOREIGN KEY (assigned_department_id) REFERENCES departments(id),
    CONSTRAINT FK_tickets_assigned_staff FOREIGN KEY (assigned_staff_id) REFERENCES users(id)
);

-- Bảng Lịch sử phân công xử lý
CREATE TABLE ticket_assignments (
    id INT IDENTITY(1,1) PRIMARY KEY,
    ticket_id INT NOT NULL,
    from_department_id INT NULL,
    from_staff_id INT NULL,
    to_department_id INT NOT NULL,
    to_staff_id INT NOT NULL,
    assigned_by INT NOT NULL,
    reason NVARCHAR(500) NULL,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_assignments_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id),
    CONSTRAINT FK_assignments_by FOREIGN KEY (assigned_by) REFERENCES users(id)
);

-- Bảng Trao đổi / Tin nhắn trong hồ sơ
CREATE TABLE ticket_messages (
    id INT IDENTITY(1,1) PRIMARY KEY,
    ticket_id INT NOT NULL,
    author_id INT NOT NULL,
    kind NVARCHAR(30) NOT NULL, -- COMMENT, INFO_REQUEST, INFO_RESPONSE, RESOLUTION
    visibility NVARCHAR(30) NOT NULL DEFAULT 'STUDENT_VISIBLE', -- STUDENT_VISIBLE, STAFF_ONLY
    body NVARCHAR(MAX) NOT NULL,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_messages_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id),
    CONSTRAINT FK_messages_author FOREIGN KEY (author_id) REFERENCES users(id)
);

-- Bảng Đánh giá mức độ hài lòng
CREATE TABLE ticket_ratings (
    id INT IDENTITY(1,1) PRIMARY KEY,
    ticket_id INT UNIQUE NOT NULL,
    score TINYINT NOT NULL CHECK (score BETWEEN 1 AND 5),
    comment NVARCHAR(1000) NULL,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_ratings_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id)
);

-- Bảng Lịch sử trạng thái đơn
CREATE TABLE ticket_status_history (
    id INT IDENTITY(1,1) PRIMARY KEY,
    ticket_id INT NOT NULL,
    from_status NVARCHAR(30) NULL,
    to_status NVARCHAR(30) NOT NULL,
    changed_by INT NOT NULL,
    reason NVARCHAR(500) NULL,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_history_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id),
    CONSTRAINT FK_history_changed_by FOREIGN KEY (changed_by) REFERENCES users(id)
);

-- Bảng File tài liệu đính kèm
CREATE TABLE attachments (
    id INT IDENTITY(1,1) PRIMARY KEY,
    ticket_id INT NOT NULL,
    message_id INT NULL,
    uploaded_by INT NOT NULL,
    original_name NVARCHAR(255) NOT NULL,
    storage_key NVARCHAR(255) UNIQUE NOT NULL,
    mime_type NVARCHAR(100) NOT NULL,
    size_bytes BIGINT NOT NULL,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_attachments_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id),
    CONSTRAINT FK_attachments_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

-- Bảng Thông báo
CREATE TABLE notifications (
    id INT IDENTITY(1,1) PRIMARY KEY,
    user_id INT NOT NULL,
    ticket_id INT NULL,
    event_type NVARCHAR(60) NOT NULL,
    title NVARCHAR(255) NOT NULL,
    body NVARCHAR(MAX) NOT NULL,
    read_at DATETIME2 NULL,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_notifications_user FOREIGN KEY (user_id) REFERENCES users(id),
    CONSTRAINT FK_notifications_ticket FOREIGN KEY (ticket_id) REFERENCES tickets(id)
);

-- Bảng Lịch sử chat với AI hỗ trợ
CREATE TABLE ai_chats (
    id INT IDENTITY(1,1) PRIMARY KEY,
    user_id INT NOT NULL,
    role NVARCHAR(20) NOT NULL, -- 'user' hoặc 'assistant'
    content NVARCHAR(MAX) NOT NULL,
    created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_ai_chats_user FOREIGN KEY (user_id) REFERENCES users(id)
);
GO

-- 3. NẠP DỮ LIỆU MẪU BAN ĐẦU (SEED DATA)

-- Thêm vai trò
INSERT INTO roles (code, name) VALUES 
('STUDENT', N'Sinh viên'),
('COORDINATOR', N'Điều phối'),
('STAFF', N'Cán bộ xử lý'),
('ADMIN', N'Quản trị viên');

-- Thêm phòng ban
INSERT INTO departments (code, name, is_active) VALUES
('PCTSV', N'Phòng Công tác sinh viên', 1),
('PDT', N'Phòng Đào tạo', 1),
('CNTT', N'Trung tâm Công nghệ thông tin', 1);

-- Thêm danh mục
INSERT INTO categories (code, name, default_department_id, resolution_days, is_active) VALUES
('HOC_BONG', N'Học bổng và hỗ trợ', 1, 7, 1),
('KY_TUC_XA', N'Ký túc xá', 1, 5, 1),
('LICH_HOC', N'Lịch học và lớp học', 2, 5, 1),
('DIEM_THI', N'Điểm và kết quả học tập', 2, 7, 1),
('TAI_KHOAN', N'Tài khoản sinh viên', 3, 3, 1),
('CO_SO_VAT_CHAT', N'Cơ sở vật chất', 1, 7, 1);

-- Mật khẩu băm SHA-256 của chuỗi "Password123!"
-- Hash: 5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8

-- Thêm tài khoản Admin & Điều phối
INSERT INTO users (full_name, name, email, student_code, password) VALUES
(N'Quản trị Lê Hà', N'Lê Hà', 'admin@demo.local', NULL, '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8'),
(N'Điều phối Trần Minh', N'Trần Minh', 'coordinator@demo.local', NULL, '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8');

INSERT INTO user_roles (user_id, role_id) VALUES (1, 4), (2, 2);

-- Thêm Cán bộ xử lý
INSERT INTO users (full_name, name, email, student_code, password) VALUES
(N'Cán bộ Võ Lan', N'Võ Lan', 'staff1@demo.local', NULL, '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8'),
(N'Cán bộ Phạm Bình', N'Phạm Bình', 'staff3@demo.local', NULL, '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8'),
(N'Cán bộ Hoàng Anh', N'Hoàng Anh', 'staff4@demo.local', NULL, '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8');

INSERT INTO user_roles (user_id, role_id) VALUES (3, 3), (4, 3), (5, 3);
INSERT INTO department_members (department_id, user_id) VALUES (1, 3), (2, 4), (3, 5);

-- Thêm Sinh viên
INSERT INTO users (full_name, name, email, student_code, password) VALUES
(N'Sinh viên Nguyễn An', N'Nguyễn An', 'student1@demo.local', 'SV0001', '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8'),
(N'Sinh viên Trần Bình', N'Trần Bình', 'student2@demo.local', 'SV0002', '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8');

INSERT INTO user_roles (user_id, role_id) VALUES (6, 1), (7, 1);

-- Thêm một số đơn mẫu
INSERT INTO tickets (code, student_id, client_request_id, type, title, description, category_id, status, assigned_department_id, assigned_staff_id, submitted_at, due_at)
VALUES
('DEMO-0001', 6, 'req-001', 'FEEDBACK', N'Đối soát học bổng khuyến khích kỳ 1', N'Em đã nộp hồ sơ xin xét học bổng khuyến khích nhưng danh sách chưa có tên em. Kính nhờ phòng CTSV hỗ trợ.', 1, 'IN_PROGRESS', 1, 3, GETDATE(), DATEADD(day, 7, GETDATE())),
('DEMO-0002', 7, 'req-002', 'PROPOSAL', N'Đề xuất mở thêm lớp Kiến trúc thiết kế', N'Số lượng sinh viên có nguyện vọng học môn Kiến trúc thiết kế rất đông, mong phòng Đào tạo xem xét mở thêm lớp.', 3, 'SUBMITTED', NULL, NULL, GETDATE(), DATEADD(day, 5, GETDATE()));
GO