export type User = {
    id: number;
    full_name: string;
    email: string;
    student_code: string | null;
    class_name?: string | null;
    faculty?: string | null;
    phone?: string | null;
    roles: string[];
    departments?: string[];
    assigned_categories?: string[];
};
export type Category = {
    id: number;
    code: string;
    name: string;
    default_department_id: number;
    resolution_days: number;
};
export type Department = {
    id: number;
    code: string;
    name: string;
    open_count?: number;
    overdue_count?: number;
};
export type Directory = {
    categories: Category[];
    departments: Department[];
    staff: {
        id: number;
        department_id: number;
        full_name: string;
        open_count?: number;
    }[];
};
export type Attachment = {
    id: number;
    original_name: string;
    mime_type: string;
    size_bytes: number;
    url: string;
};
export type Message = {
    id: number;
    kind: string;
    visibility: string;
    body: string;
    author: string;
    created_at: string;
    attachments: Attachment[];
    can_attach: boolean;
};
export type Ticket = {
    id: number;
    student_id: number;
    code: string | null;
    type: string;
    status: string;
    title: string | null;
    description: string | null;
    category_id: number | null;
    related_department_id?: number | null;
    related_department?: Department | null;
    incident_time?: string | null;
    incident_location?: string | null;
    version: number;
    created_at: string;
    updated_at: string;
    submitted_at: string | null;
    due_at: string | null;
    resolved_at: string | null;
    closed_at: string | null;
    is_overdue: boolean;
    is_due_soon?: boolean;
    is_waiting_long?: boolean;
    priority?: string;
    is_spam?: number | boolean;
    is_anonymous?: number | boolean;
    ai_summary?: string | null;
    ai_category?: string | null;
    can_internal: boolean;
    actions: string[];
    student: { id: number; full_name: string; student_code: string | null };
    category: Pick<Category, "id" | "code" | "name"> | null;
    assigned_department: Department | null;
    assigned_staff: { id: number; full_name: string } | null;
    rating: {
        score: number;
        comment: string | null;
        created_at: string;
    } | null;
    attachments?: Attachment[];
    messages?: Message[];
    history?: {
        from: string | null;
        to: string;
        reason: string | null;
        changed_at: string;
        changed_by?: string;
    }[];
    assignments?: {
        department: string;
        staff: string;
        reason: string | null;
        created_at: string;
    }[];
};
export type Report = {
    total_submitted: number;
    by_status: Record<string, number>;
    by_type: Record<string, number>;
    by_category: Record<string, number>;
    by_department: Record<string, number>;
    overdue_open: number;
    on_time_rate?: number | null;
    avg_resolution_hours?: number | null;
    rejected_count?: number;
    cancelled_count?: number;
    reopened_count?: number;
    rating: { average: number | null; total: number };
    rating_by_department?: { name: string; average: number; total: number }[];
    rating_by_staff?: { name: string; average: number; total: number }[];
    administration?: Record<string, number>;
};
export type Pagination<T> = {
    data: T[];
    meta: {
        current_page: number;
        last_page: number;
        total: number;
        unread?: number;
    };
};
export type Notice = {
    id: number;
    ticket_id: number | null;
    title: string;
    body: string;
    read_at: string | null;
    created_at: string;
};
export type Entity =
    | "users"
    | "roles"
    | "departments"
    | "members"
    | "categories"
    | "audit-logs"
    | "settings";
export type AdminRow = {
    id: number;
    full_name?: string;
    email?: string;
    student_code?: string | null;
    name?: string;
    code?: string;
    is_active?: boolean;
    roles?: string[];
    department_id?: number;
    user_id?: number;
    department?: string;
    head_user_id?: number | null;
    head_name?: string | null;
    default_department_id?: number;
    resolution_days?: number;
    actor_name?: string;
    action?: string;
    subject_type?: string;
    metadata?: string;
    created_at?: string;
    setting_key?: string;
    setting_value?: string;
    description?: string;
};
