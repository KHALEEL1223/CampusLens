import { motion } from "motion/react";
import { Camera, CheckCircle2, MapPin, Pencil, Plus, Plug, Trash2, Wifi, WifiOff } from "lucide-react";
import { useState } from "react";
import { kindIcon } from "../components/domain";
import { useToast } from "../components/toast";
import { Badge, Button, Card, Empty, Input, Modal, PageHeader, Select, Skeleton, T, Tabs, Toggle } from "../components/ui";
import { api, DEMO } from "../lib/api";
import { useApi, useInterval } from "../lib/hooks";
import type { Camera as Cam, Location } from "../lib/types";
import { cx, KIND_LABEL } from "../lib/utils";
import { CameraTile } from "./Live";

const PRESETS = [
  { label: "Hikvision RTSP", v: "rtsp://admin:password@192.168.1.64:554/Streaming/Channels/101" },
  { label: "Dahua / CP Plus RTSP", v: "rtsp://admin:password@192.168.1.108:554/cam/realmonitor?channel=1&subtype=0" },
  { label: "Phone (IP Webcam app)", v: "http://192.168.1.20:8080/video" },
  { label: "USB / laptop webcam", v: "0" },
  { label: "Video file (testing)", v: "C:\\videos\\classroom.mp4" },
];

function CameraForm({ cam, locations, onSaved }: { cam?: Cam; locations: Location[]; onSaved: () => void }) {
  const [f, setF] = useState<any>(cam ? { ...cam, source: cam.source_raw ?? cam.source } : { name: "", source: "", location_id: locations[0]?.id ?? "", direction: "none", enabled: true, long_range: true, scan_interval: 1, min_face_px: 12 });
  const [test, setTest] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const toast = useToast();
  const loc = locations.find((l) => l.id === Number(f.location_id));
  const save = async () => {
    setBusy(true);
    try {
      const body = { ...f, location_id: Number(f.location_id), scan_interval: Number(f.scan_interval), min_face_px: Number(f.min_face_px) };
      await api(cam ? `/api/cameras/${cam.id}` : "/api/cameras", { method: cam ? "PUT" : "POST", body });
      toast.push({ title: cam ? "Camera updated" : "Camera added", body: "Recognition starts within a few seconds." });
      onSaved();
    } catch (e: any) { toast.push({ title: "Couldn't save", body: e.message, tone: "error" }); }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label="Camera name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="CAM Class 101 front" />
        <Select label="Location (where this camera is set up)" value={f.location_id} onChange={(e) => setF({ ...f, location_id: e.target.value })}>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </Select>
      </div>
      <div>
        <Input label="Video source" value={f.source} onChange={(e) => { setF({ ...f, source: e.target.value }); setTest(null); }} placeholder="rtsp://user:pass@ip:554/…" className="font-mono text-[13px]" />
        <div className="mt-2 flex flex-wrap gap-1.5">{PRESETS.map((p) => <button key={p.label} onClick={() => setF({ ...f, source: p.v })} className="rounded-full bg-line px-2.5 py-1 text-[11px] text-muted hover:text-[var(--fg)]">{p.label}</button>)}</div>
      </div>
      <div className="flex items-center gap-3">
        <Button icon={<Plug size={15} />} loading={testing} disabled={!f.source} onClick={async () => { setTesting(true); setTest(await api("/api/cameras/test", { body: { source: f.source } }).catch((e) => ({ ok: false, message: e.message }))); setTesting(false); }}>Test connection</Button>
        {test && <span className={cx("flex items-center gap-1.5 text-sm", test.ok ? "text-present" : "text-absent")}>{test.ok ? <CheckCircle2 size={15} /> : <WifiOff size={15} />} {test.message}</span>}
      </div>
      {test?.preview && <motion.img initial={{ opacity: 0 }} animate={{ opacity: 1 }} src={test.preview} className="w-full rounded-[16px]" alt="Preview" />}
      <div className="glass space-y-4 rounded-[18px] p-4">
        <Toggle checked={f.long_range} onChange={(v) => setF({ ...f, long_range: v })} label="Long-range mode" hint="Scans the full-resolution frame in tiles so faces far from the camera (12px+) are found. Uses more CPU." />
        <Toggle checked={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} label="Enabled" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input label="Scan every (seconds)" type="number" step="0.5" min="0.2" value={f.scan_interval} onChange={(e) => setF({ ...f, scan_interval: e.target.value })} />
          <Input label="Smallest face (px)" type="number" min="8" value={f.min_face_px} onChange={(e) => setF({ ...f, min_face_px: e.target.value })} />
          <Select label="Gate direction" value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })} disabled={loc?.kind !== "gate"}>
            <option value="none">Not a gate</option><option value="in">Entry</option><option value="out">Exit</option>
          </Select>
        </div>
      </div>
      <div className="flex justify-end"><Button variant="primary" loading={busy} onClick={save} disabled={!f.name || !f.source}>{cam ? "Save camera" : "Add camera"}</Button></div>
    </div>
  );
}

function LocationForm({ loc, onSaved }: { loc?: Location; onSaved: () => void }) {
  const [f, setF] = useState<any>(loc ? { ...loc, map_x: loc.map.x, map_y: loc.map.y, map_w: loc.map.w, map_h: loc.map.h } : { name: "", floor: "1st floor", building: "Main block", kind: "classroom", capacity: 60, map_x: 40, map_y: 60, map_w: 260, map_h: 200 });
  const toast = useToast();
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    const body = { ...f, capacity: Number(f.capacity), map_x: Number(f.map_x), map_y: Number(f.map_y), map_w: Number(f.map_w), map_h: Number(f.map_h) };
    try { await api(loc ? `/api/locations/${loc.id}` : "/api/locations", { method: loc ? "PUT" : "POST", body }); toast.push({ title: loc ? "Place updated" : "Place added" }); onSaved(); }
    catch (e: any) { toast.push({ title: "Couldn't save", body: e.message, tone: "error" }); }
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Input label="Name" value={f.name} onChange={set("name")} placeholder="Class 101" />
        <Input label="Floor" value={f.floor} onChange={set("floor")} placeholder="1st floor" />
        <Input label="Building" value={f.building} onChange={set("building")} />
        <Select label="Type" value={f.kind} onChange={set("kind")}>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        <Input label="Capacity" type="number" value={f.capacity} onChange={set("capacity")} />
      </div>
      <p className="pt-2 text-xs text-muted">Position on the floor map (canvas is 1000 × 600)</p>
      <div className="grid grid-cols-4 gap-2">
        {["map_x", "map_y", "map_w", "map_h"].map((k) => <Input key={k} label={k.replace("map_", "").toUpperCase()} type="number" value={f[k]} onChange={set(k)} />)}
      </div>
      {f.kind === "restricted" && <p className="rounded-xl bg-absent/10 p-2.5 text-xs text-absent">Students seen here raise a critical alert for admins and teachers.</p>}
      <div className="flex justify-end"><Button variant="primary" onClick={save} disabled={!f.name}>Save place</Button></div>
    </div>
  );
}

export default function Cameras() {
  const [tab, setTab] = useState<"cams" | "places">("cams");
  const { data: cams, loading, reload } = useApi<Cam[]>("/api/cameras");
  const { data: locs, reload: reloadLocs } = useApi<Location[]>("/api/locations");
  const [edit, setEdit] = useState<{ cam?: Cam } | null>(null);
  const [editLoc, setEditLoc] = useState<{ loc?: Location } | null>(null);
  const toast = useToast();
  useInterval(reload, 5000);
  const online = cams?.filter((c) => c.status.online || c.source.startsWith("demo://")).length ?? 0;
  const del = async (c: Cam) => {
    await api(`/api/cameras/${c.id}`, { method: "DELETE" });
    reload();
    toast.push({ title: `${c.name} removed`, undo: async () => { await api("/api/cameras", { body: { ...c, source: c.source_raw ?? c.source } }); reload(); } });
  };
  return (
    <div>
      <PageHeader title="Cameras & places" sub={cams ? `${online} of ${cams.length} cameras streaming · ${locs?.length ?? 0} places` : " "}
        actions={tab === "cams" ? <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEdit({})}>Add camera</Button> : <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditLoc({})}>Add place</Button>} />
      <Tabs value={tab} onChange={setTab} className="mb-3" items={[{ key: "cams", label: "Cameras" }, { key: "places", label: "Places" }]} />
      {DEMO && <p className="mb-3 rounded-[14px] bg-teal/10 px-3 py-2 text-sm text-teal">Demo mode: cameras show a simulated feed. On the school PC, real RTSP / webcam feeds appear here with live recognition boxes.</p>}
      {tab === "cams" ? (
        loading && !cams ? <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-72" />)}</div> :
          cams!.length === 0 ? <Card><Empty icon={<Camera />} title="No cameras yet" action={<Button variant="primary" onClick={() => setEdit({})}>Add your first camera</Button>}>Add each CCTV camera and pick the room it watches. Every recognition is saved with that location.</Empty></Card> : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {cams!.map((c, i) => (
                <motion.div key={c.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...T.base, delay: Math.min(i, 9) * 0.03 }}>
                  <Card className="overflow-hidden p-2">
                    <CameraTile cam={c} />
                    <div className="flex items-start justify-between gap-2 px-2 pb-1 pt-3">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{c.name}</div>
                        <div className="flex items-center gap-1 truncate text-xs text-muted"><MapPin size={11} /> {c.location}{c.direction !== "none" && ` · ${c.direction === "in" ? "entry" : "exit"}`}</div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button onClick={() => setEdit({ cam: c })} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-line" aria-label="Edit"><Pencil size={14} /></button>
                        <button onClick={() => del(c)} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-absent/10 hover:text-absent" aria-label="Delete"><Trash2 size={14} /></button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 px-2 pb-2">
                      {c.source.startsWith("demo://") ? <Badge tone="teal">Demo feed</Badge> : c.status.online ? <Badge tone="teal"><Wifi size={11} /> {c.status.fps} fps</Badge> : <Badge tone="danger"><WifiOff size={11} /> {c.status.error || "Offline"}</Badge>}
                      {c.long_range && <Badge>Long-range</Badge>}
                      {c.status.resolution && <Badge>{c.status.resolution}</Badge>}
                      {!!c.status.proc_ms && <Badge>{c.status.proc_ms} ms/scan</Badge>}
                      {!c.enabled && <Badge tone="warn">Disabled</Badge>}
                    </div>
                  </Card>
                </motion.div>
              ))}
            </div>
          )
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-4 py-3 font-medium">Place</th><th className="px-3 font-medium">Floor</th><th className="px-3 font-medium">Type</th><th className="px-3 font-medium">Cameras</th><th /></tr></thead>
            <tbody>
              {locs?.map((l) => (
                <tr key={l.id} className="border-b border-line last:border-0 hover:bg-line">
                  <td className="px-4 py-2.5"><span className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-lg bg-line text-muted">{kindIcon(l.kind)}</span><b className="font-medium">{l.name}</b></span></td>
                  <td className="px-3 text-muted">{l.floor}</td>
                  <td className="px-3"><Badge tone={l.kind === "restricted" ? "danger" : "neutral"}>{KIND_LABEL[l.kind]}</Badge></td>
                  <td className="px-3 tnum">{cams?.filter((c) => c.location_id === l.id).length ?? 0}</td>
                  <td className="pr-3 text-right"><Button size="sm" variant="ghost" onClick={() => setEditLoc({ loc: l })}>Edit</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.cam ? `Edit ${edit.cam.name}` : "Add camera"} wide>
        {edit && locs && <CameraForm cam={edit.cam} locations={locs} onSaved={() => { setEdit(null); reload(); }} />}
      </Modal>
      <Modal open={!!editLoc} onClose={() => setEditLoc(null)} title={editLoc?.loc ? `Edit ${editLoc.loc.name}` : "Add place"}>
        {editLoc && <LocationForm loc={editLoc.loc} onSaved={() => { setEditLoc(null); reloadLocs(); }} />}
      </Modal>
    </div>
  );
}
