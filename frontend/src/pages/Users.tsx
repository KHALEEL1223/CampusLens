import { Pencil, Plus, Trash2, UsersRound } from "lucide-react";
import { useState } from "react";
import { useToast } from "../components/toast";
import { Avatar, Badge, Button, Card, Empty, Input, Modal, PageHeader, Select, Skeleton, Tabs } from "../components/ui";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import type { Student } from "../lib/types";

export default function Users() {
  const [role, setRole] = useState("");
  const { data, loading, reload } = useApi<any[]>(`/api/admin/users${role ? `?role=${role}` : ""}`, [role]);
  const { data: students } = useApi<Student[]>("/api/students");
  const [edit, setEdit] = useState<any | null>(null);
  const toast = useToast();
  const save = async () => {
    try {
      await api(edit.id ? `/api/admin/users/${edit.id}` : "/api/admin/users", { method: edit.id ? "PUT" : "POST", body: { ...edit, student_id: edit.student_id ? Number(edit.student_id) : null, children: (edit.children || []).map(Number) } });
      setEdit(null); reload(); toast.push({ title: "User saved" });
    } catch (e: any) { toast.push({ title: "Couldn't save", body: e.message, tone: "error" }); }
  };
  const del = async (u: any) => {
    try { await api(`/api/admin/users/${u.id}`, { method: "DELETE" }); reload(); toast.push({ title: `${u.name} removed` }); }
    catch (e: any) { toast.push({ title: "Couldn't remove", body: e.message, tone: "error" }); }
  };
  const tone = (r: string) => (r === "admin" ? "coral" : r === "teacher" ? "teal" : "neutral") as any;
  return (
    <div>
      <PageHeader title="Users" sub="Admins, teachers, students and parents. Student and parent logins are created automatically on enrolment."
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit({ name: "", email: "", role: "teacher", password: "", children: [] })}>Add user</Button>} />
      <Tabs value={role} onChange={setRole} className="mb-3" items={[{ key: "", label: "All" }, { key: "admin", label: "Admins" }, { key: "teacher", label: "Teachers" }, { key: "student", label: "Students" }, { key: "parent", label: "Parents" }]} />
      <Card className="overflow-hidden">
        {loading && !data ? <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div> : data!.length === 0 ? <Empty icon={<UsersRound />} title="No users" /> : (
          <table className="w-full text-sm">
            <tbody>
              {data!.map((u) => (
                <tr key={u.id} className="group border-b border-line last:border-0 hover:bg-line">
                  <td className="px-4 py-2.5"><div className="flex items-center gap-3"><Avatar name={u.name} size={34} /><div className="min-w-0"><div className="truncate font-medium">{u.name}</div><div className="truncate text-xs text-muted">{u.email}{u.phone ? ` · ${u.phone}` : ""}</div></div></div></td>
                  <td className="px-3"><Badge tone={tone(u.role)}>{u.role}</Badge></td>
                  <td className="hidden px-3 text-xs text-muted md:table-cell">{u.role === "parent" ? `${u.children.length} child${u.children.length === 1 ? "" : "ren"}` : ""}</td>
                  <td className="w-24 pr-3 text-right">
                    <button onClick={() => setEdit({ ...u, password: "" })} className="mr-1 inline-grid size-8 place-items-center rounded-lg text-muted hover:bg-line" aria-label="Edit"><Pencil size={14} /></button>
                    <button onClick={() => del(u)} className="inline-grid size-8 place-items-center rounded-lg text-muted hover:bg-absent/10 hover:text-absent" aria-label="Delete"><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit user" : "Add user"} footer={<Button variant="primary" onClick={save}>Save</Button>}>
        {edit && <div className="space-y-3">
          <Input label="Name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <Input label="Login (email)" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <Select label="Role" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}><option value="admin">Admin</option><option value="teacher">Teacher</option><option value="student">Student</option><option value="parent">Parent</option></Select>
            <Input label="Phone" value={edit.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
          </div>
          <Input label={edit.id ? "New password (leave empty to keep)" : "Password"} type="password" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
          {edit.role === "student" && <Select label="Linked student" value={edit.student_id ?? ""} onChange={(e) => setEdit({ ...edit, student_id: e.target.value })}><option value="">—</option>{students?.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.reg_no}</option>)}</Select>}
          {edit.role === "parent" && (
            <div><span className="mb-1.5 block text-xs font-medium text-muted">Children</span>
              <select multiple value={(edit.children || []).map(String)} onChange={(e) => setEdit({ ...edit, children: Array.from(e.target.selectedOptions).map((o) => Number(o.value)) })} className="h-40 w-full rounded-[12px] border border-[var(--line)] bg-[var(--glass-strong)] p-2 text-sm">
                {students?.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.reg_no}</option>)}
              </select><span className="text-[11px] text-muted">Ctrl-click to pick more than one</span></div>
          )}
        </div>}
      </Modal>
    </div>
  );
}
