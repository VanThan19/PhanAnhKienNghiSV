import React, { useState } from "react";
import { Flame, Search, ThumbsUp } from "lucide-react";
import { api, queryString } from "../api";
import { useData } from "../hooks/useData";
import { Link } from "../router";
import { date, Empty, ErrorBox, Loading, PageHead, statusLabels } from "../components/UI";
import type { Directory } from "../types";

type CommunityProposal = {
    id: number;
    code: string | null;
    title: string | null;
    description: string | null;
    status: string;
    submitted_at: string | null;
    created_at: string;
    category_name: string | null;
    department_name: string | null;
    votes_count: number;
    has_voted: boolean;
};

export function Community({ directory }: { directory: Directory }) {
    const [search, setSearch] = useState("");
    const [categoryId, setCategoryId] = useState("");
    const [busyId, setBusyId] = useState<number | null>(null);
    const [voteErr, setVoteErr] = useState<unknown>(null);

    const url = "/community?" + queryString({ search, category_id: categoryId });
    const { data, error, loading, reload } = useData<{ data: CommunityProposal[] }>(url);

    async function toggleVote(id: number) {
        setBusyId(id);
        setVoteErr(null);
        try {
            await api(`/community/${id}/vote`, "POST");
            reload();
        } catch (e) {
            setVoteErr(e);
        } finally {
            setBusyId(null);
        }
    }

    const items = data?.data || [];

    return (
        <>
            <PageHead
                title="Kiến nghị cộng đồng"
                subtitle="Xem các đề xuất chung của sinh viên và bấm ủng hộ để Nhà trường ưu tiên xem xét."
            >
                <Link className="primary" to="/tickets/new">
                    ＋ Đề xuất kiến nghị mới
                </Link>
            </PageHead>

            <section className="card">
                <form
                    className="filters"
                    onSubmit={(e) => {
                        e.preventDefault();
                        reload();
                    }}
                >
                    <label className="search-field">
                        Tìm kiếm kiến nghị
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Từ khóa, mã hồ sơ…"
                        />
                    </label>
                    <label>
                        Danh mục
                        <select
                            value={categoryId}
                            onChange={(e) => setCategoryId(e.target.value)}
                        >
                            <option value="">Tất cả danh mục</option>
                            {directory.categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <button className="secondary" type="submit">
                        <Search size={14} style={{ display: "inline", marginRight: 5 }} />
                        Lọc
                    </button>
                </form>

                <ErrorBox error={error || voteErr} />

                {loading ? (
                    <Loading />
                ) : !items.length ? (
                    <Empty text="Chưa có kiến nghị cộng đồng nào phù hợp." />
                ) : (
                    <div className="sv-community-list">
                        {items.map((p) => (
                            <article key={p.id} className="sv-community-card">
                                <button
                                    type="button"
                                    disabled={busyId === p.id}
                                    onClick={() => toggleVote(p.id)}
                                    className={
                                        "sv-vote-btn" + (p.has_voted ? " voted" : "")
                                    }
                                    aria-label="Ủng hộ kiến nghị"
                                >
                                    <ThumbsUp size={16} />
                                    <strong>{p.votes_count}</strong>
                                    <span>{p.has_voted ? "Đã ủng hộ" : "Ủng hộ"}</span>
                                </button>
                                <div className="sv-community-body">
                                    <div className="sv-community-meta">
                                        <span className="sv-req-code">
                                            {p.code || `#${p.id}`}
                                        </span>
                                        <span className={"sv-badge " + p.status.toLowerCase()}>
                                            {statusLabels[p.status] || p.status}
                                        </span>
                                        {p.votes_count >= 3 && (
                                            <span className="sv-hot-pill">
                                                <Flame size={12} /> Nổi bật
                                            </span>
                                        )}
                                        <span className="sv-req-meta">
                                            {p.category_name || "Chung"} ·{" "}
                                            {p.department_name || "Đang điều phối"} ·{" "}
                                            {date(p.submitted_at || p.created_at)}
                                        </span>
                                    </div>
                                    <h3>{p.title}</h3>
                                    <p>{p.description}</p>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>
        </>
    );
}
