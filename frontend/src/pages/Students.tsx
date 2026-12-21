import { motion } from "motion/react";
import { Download, ScanFace, Search, Trash2, UserPlus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../components/toast";
import { Avatar, Badge, Button, Card, Empty, Input, PageHeader, Select, Skeleton, T, Tabs } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useApi, useDebounced, useHotkey } from "../lib/hooks";
import type { SchoolClass, Student } from "../lib/types";
import { ago, cx } from "../lib/utils";

export default function Students() {
  const { me } = useAuth();
  const admin = me!.role === "admin";
  const [q, setQ] = useState("");
  const [cls, setCls] = useState("");
  const [filter, setFilter] = useState<"all" | "live" | "noface">("all");
  const dq = useDebounced(q, 200);
  const { data, loading, setData, reload } = useApi<Student[]>(`/api/students?q=${encodeURIComponent(dq)}${cls ? `&class_id=${cls}` : ""}`, [dq, cls]);
  const { data: classes } = useApi<SchoolClass[]>("/api/classes");
  const nav = useNavigate();
  const toast = useToast();
  useHotkey("n", () => admin && nav("/enroll"));

  const rows = useMemo(() => (data ?? []).filter((s) => filter === "all" || (filter === "live" ? s.last_seen?.live : s.faces === 0)), [data, filter]);
  const counts = useMemo(() => ({ live: data?.filter((s) => s.last_seen?.live).length ?? 0, noface: data?.filter((s) => s.faces === 0).length ?? 0 }), [data]);

  const remove = async (s: Student) => {
    setData((d) => d && d.filter((x) => x.id !== s.id));
    await api(`/api/students/${s.id}`, { method: "DELETE" });
    toast.push({
      title: `${s.name} removed`, body: "Face data was deleted too.",
      undo: async () => {
        await api(`/api/students/${s.id}/restore`, { body: { ...s, photos: [], create_logins: true } });
        reload();
        toast.push({ title: "Restored", body: "Add face photos again from their profile.", tone: "info" });
      },
    });
  };

  const exportCsv = () => {
    const head = ["Register No", "Name", "Class", "Age", "Gender", "Blood group", "Phone", "Guardian", "Guardian phone", "Face samples"];
    const lines = rows.map((s) => [s.reg_no, s.name, s.class_name ?? "", s.age ?? "", s.gender ?? "", s.blood_group ?? "", s.phone ?? "", s.guardian_name ?? "", s.guardian_phone ?? "", s.faces]);
    const csv = [head, ...lines].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "students.csv"; a.click();
  };

  return (
    <div>
      <PageHeader title={admin ? "Students" : "My students"} sub={data ? `${data.length} students` : " "}
        actions={<>
          <Button icon={<Download size={16} />} onClick={exportCsv}>Export</Button>
          {admin && <Button variant="primary" icon={<UserPlus size={16} />} onClick={() => nav("/enroll")}>Enrol <kbd className="ml-1 rounded bg-white/20 px-1 text-[10px]">N</kbd></Button>}
        </>} />
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[220px] flex-1"><Input placeholder="Search name or register number" value={q} onChange={(e) => setQ(e.target.value)} icon={<Search size={16} />} /></div>
          <div className="w-48"><Select value={cls} onChange={(e) => setCls(e.target.value)}><option value="">All classes</option>{classes?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
          <Tabs value={filter} onChange={setFilter} items={[{ key: "all", label: "All" }, { key: "live", label: `On campus · ${counts.live}` }, { key: "noface", label: `No face data · ${counts.noface}` }]} />
        </div>
      </Card>

      <Card className="mt-3 overflow-hidden">
        {loading && !data ? <div className="space-y-2 p-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div> :
          rows.length === 0 ? <Empty icon={<Users />} title="No students match" action={admin && <Button variant="primary" icon={<ScanFace size={16} />} onClick={() => nav("/enroll")}>Enrol from ID card</Button>}>Try another search or filter.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="px-4 py-3 font-medium">Student</th><th className="px-3 font-medium">Class</th><th className="hidden px-3 font-medium md:table-cell">Face data</th>
                    <th className="px-3 font-medium">Last seen</th><th className="w-12" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s, i) => (
                    <motion.tr key={s.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ ...T.fast, delay: Math.min(i, 20) * 0.012 }}
                      onClick={() => nav(`/students/${s.id}`)} className="group cursor-pointer border-b border-line last:border-0 hover:bg-line">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <Avatar name={s.name} src={s.photo} size={36} ring={s.last_seen?.live ? "var(--color-teal)" : undefined} />
                          <div className="min-w-0"><div className="truncate font-medium">{s.name}</div><div className="text-xs text-muted tnum">{s.reg_no}{s.age ? ` · ${s.age} yrs` : ""}</div></div>
                        </div>
                      </td>
                      <td className="px-3 text-muted">{s.class_name ?? "—"}</td>
                      <td className="hidden px-3 md:table-cell">{s.faces ? <Badge tone="teal"><ScanFace size={12} /> {s.faces} sample{s.faces > 1 ? "s" : ""}</Badge> : <Badge tone="warn">Needs photo</Badge>}</td>
                      <td className="px-3">
                        {s.last_seen ? <div className={cx(s.last_seen.live && "text-teal")}><div className="truncate text-[13px]">{s.last_seen.location.split(" · ")[1]}</div><div className="text-[11px] text-muted">{s.last_seen.live ? "now" : ago(s.last_seen.ts)}</div></div> : <span className="text-muted">—</span>}
                      </td>
                      <td className="pr-3 text-right">
                        {admin && <button onClick={(e) => { e.stopPropagation(); remove(s); }} className="grid size-8 place-items-center rounded-lg text-muted opacity-0 hover:bg-absent/10 hover:text-absent group-hover:opacity-100" aria-label="Remove"><Trash2 size={15} /></button>}
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
    </div>
  );
}
