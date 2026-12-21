import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { useState } from "react";
import { useToast } from "../components/toast";
import { Button, Card, CardHeader, Input, PageHeader, Select } from "../components/ui";
import { download } from "../lib/api";
import { useApi } from "../lib/hooks";
import type { SchoolClass, Student } from "../lib/types";
import { shiftDay, todayISO } from "../lib/utils";

export default function Reports() {
  const { data: classes } = useApi<SchoolClass[]>("/api/classes");
  const { data: students } = useApi<Student[]>("/api/students");
  const [cls, setCls] = useState("");
  const [from, setFrom] = useState(shiftDay(todayISO(), -30));
  const [to, setTo] = useState(todayISO());
  const [sid, setSid] = useState("");
  const [busy, setBusy] = useState("");
  const toast = useToast();
  const run = async (key: string, path: string, name: string) => {
    setBusy(key);
    try { await download(path, name); toast.push({ title: "Report downloaded", body: name }); } catch (e: any) { toast.push({ title: "Couldn't create report", body: e.message, tone: "error" }); }
    setBusy("");
  };
  const c = cls || String(classes?.[0]?.id ?? "");
  return (
    <div>
      <PageHeader title="Reports" sub="Download attendance for a class or a full report for one student" />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Class attendance (CSV)" sub="Every period, with first-seen time and a per-student summary. Opens in Excel." icon={<FileSpreadsheet size={16} />} />
          <div className="space-y-3 px-5 pb-5">
            <Select label="Class" value={c} onChange={(e) => setCls(e.target.value)}>{classes?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
            <div className="grid grid-cols-2 gap-3"><Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            <Button variant="primary" icon={<Download size={16} />} loading={busy === "csv"} disabled={!c} onClick={() => run("csv", `/api/reports/attendance.csv?class_id=${c}&start=${from}&end=${to}`, `attendance_${from}_${to}.csv`)}>Download CSV</Button>
          </div>
        </Card>
        <Card>
          <CardHeader title="Student report (PDF)" sub="Attendance %, subject-wise table and recent locations." icon={<FileText size={16} />} />
          <div className="space-y-3 px-5 pb-5">
            <Select label="Student" value={sid} onChange={(e) => setSid(e.target.value)}><option value="">Choose…</option>{students?.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.reg_no}</option>)}</Select>
            <Button variant="primary" icon={<Download size={16} />} loading={busy === "pdf"} disabled={!sid} onClick={() => run("pdf", `/api/reports/student/${sid}.pdf`, `student_${sid}.pdf`)}>Download PDF</Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
