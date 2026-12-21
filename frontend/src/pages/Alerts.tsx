import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { AlertRow } from "../components/domain";
import { Button, Card, Empty, PageHeader, Skeleton, Tabs } from "../components/ui";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useApi } from "../lib/hooks";
import { useLive } from "../lib/live";
import type { Alert } from "../lib/types";

const KINDS: { key: string; label: string }[] = [
  { key: "", label: "All" }, { key: "unknown_face", label: "Unknown faces" }, { key: "restricted", label: "Restricted area" },
  { key: "left_campus", label: "Left campus" }, { key: "absent", label: "Absences" }, { key: "low_attendance", label: "Low attendance" },
  { key: "spoof", label: "Spoof attempts" }, { key: "camera_offline", label: "Cameras" },
];

export default function Alerts() {
  const { me } = useAuth();
  const staff = me!.role === "admin" || me!.role === "teacher";
  const [kind, setKind] = useState("");
  const [open, setOpen] = useState<"open" | "all">("all");
  const { data, loading, setData, reload } = useApi<{ items: Alert[]; unread: number }>(`/api/alerts?limit=200${kind ? `&kind=${kind}` : ""}${open === "open" ? "&unresolved=true" : ""}`, [kind, open]);
  useLive((e) => e.type === "alert" && reload());
  const kinds = staff ? KINDS : KINDS.filter((k) => ["", "absent", "left_campus", "low_attendance"].includes(k.key));
  const resolve = async (a: Alert) => {
    setData({ ...data!, items: data!.items.map((x) => (x.id === a.id ? { ...x, resolved: !a.resolved } : x)) });
    await api(`/api/alerts/${a.id}/resolve?resolved=${!a.resolved}`, { method: "POST" });
  };
  return (
    <div>
      <PageHeader title={staff ? "Alerts" : "Notifications"} sub={data ? `${data.unread} unread` : " "}
        actions={<Button onClick={async () => { await api("/api/alerts/read-all", { method: "POST" }); reload(); }}>Mark all read</Button>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="scroll-thin max-w-full overflow-x-auto"><Tabs value={kind} onChange={setKind} items={kinds} /></div>
        {staff && <Tabs value={open} onChange={setOpen} items={[{ key: "all", label: "All" }, { key: "open", label: "Unresolved" }]} />}
      </div>
      <Card className="px-5">
        {loading && !data ? <div className="space-y-3 py-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div> :
          data!.items.length === 0 ? <Empty icon={<ShieldAlert />} title="Nothing here">No alerts match this filter.</Empty> :
            <div className="divide-y divide-[var(--line)]">{data!.items.map((a) => <AlertRow key={a.id} a={a} canResolve={staff} onResolve={() => resolve(a)} />)}</div>}
      </Card>
    </div>
  );
}
