import { Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Shell } from "./components/Shell";
import { ToastProvider } from "./components/toast";
import { Skeleton } from "./components/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import Login from "./pages/Login";

import AdminHome from "./pages/AdminHome";
import TeacherHome from "./pages/TeacherHome";
import StudentHome from "./pages/StudentHome";
import History from "./pages/History";
import Live from "./pages/Live";
import Students from "./pages/Students";
import StudentProfile from "./pages/StudentProfile";
import Enroll from "./pages/Enroll";
import Cameras from "./pages/Cameras";
import Classes from "./pages/Classes";
import Attendance from "./pages/Attendance";
import Alerts from "./pages/Alerts";
import Reports from "./pages/Reports";
import Users from "./pages/Users";
import Settings from "./pages/Settings";

function Loading() {
  return <div className="space-y-3"><Skeleton className="h-10 w-64" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-72" /></div>;
}

function Routed() {
  const { me, loading } = useAuth();
  if (loading) return <div className="grid h-full place-items-center"><div className="size-8 animate-spin rounded-full border-2 border-coral border-t-transparent" /></div>;
  if (!me) return <Login />;
  const r = me.role;
  const staff = r === "admin" || r === "teacher";
  return (
    <Shell>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={r === "admin" ? <AdminHome /> : r === "teacher" ? <TeacherHome /> : <StudentHome />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="/live" element={<Live />} />
          {!staff && <Route path="/history" element={<History />} />}
          {staff && <>
            <Route path="/students" element={<Students />} />
            <Route path="/students/:id" element={<StudentProfile />} />
            <Route path="/attendance" element={<Attendance />} />
            <Route path="/reports" element={<Reports />} />
          </>}
          {r === "admin" && <>
            <Route path="/enroll" element={<Enroll />} />
            <Route path="/cameras" element={<Cameras />} />
            <Route path="/classes" element={<Classes />} />
            <Route path="/users" element={<Users />} />
            <Route path="/settings" element={<Settings />} />
          </>}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Shell>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routed />
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
