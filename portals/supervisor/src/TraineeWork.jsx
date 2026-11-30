import React, { useEffect, useState } from "react";
import { api } from "./api";

// Read-only view, inside the follow-up card: the tasks the training provider gave the trainee
// and the activities the trainee documented with photos.
const TASK_STATUS = {
  TODO: { label: "جديدة", cls: "bg-slate-100 text-slate-700" },
  IN_PROGRESS: { label: "قيد التنفيذ", cls: "bg-amber-100 text-amber-900" },
  DONE: { label: "مكتملة", cls: "bg-emerald-100 text-emerald-900" },
};
const today = () => new Date().toLocaleDateString("en-CA");

function Photo({ id, alt, onOpen }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let objectUrl;
    let cancelled = false;
    api.attachmentObjectUrl(id).then((u) => {
      objectUrl = u;
      if (cancelled) URL.revokeObjectURL(u);
      else setUrl(u);
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  if (!url) return <div className="h-32 w-full animate-pulse rounded-lg bg-slate-100" />;
  return <img src={url} alt={alt} onClick={() => onOpen(url)} className="h-32 w-full cursor-zoom-in rounded-lg object-cover" />;
}

export default function TraineeWork({ assignmentId }) {
  const [tasks, setTasks] = useState(null);
  const [activities, setActivities] = useState(null);
  const [zoomed, setZoomed] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setTasks(null);
    setActivities(null);
    Promise.all([api.tasks(assignmentId), api.activities(assignmentId)])
      .then(([t, a]) => {
        if (cancelled) return;
        setTasks(t.items);
        setActivities(a.items);
      })
      .catch(() => {
        if (cancelled) return;
        setTasks([]);
        setActivities([]);
      });
    return () => {
      cancelled = true;
    };
  }, [assignmentId]);

  const done = (tasks || []).filter((t) => t.status === "DONE").length;

  return (
    <div className="mt-4 grid grid-cols-1 gap-4 text-xs lg:grid-cols-2">
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
        <p className="font-bold text-slate-700">
          المهام من جهة التدريب {tasks && tasks.length > 0 && <span className="font-normal text-slate-500">— أنجز {done} من {tasks.length}</span>}
        </p>
        <div className="mt-2 divide-y divide-slate-200">
          {tasks === null && <p className="py-2 text-slate-500">جاري التحميل...</p>}
          {tasks && tasks.length === 0 && <p className="py-2 text-slate-500">لم تُسند أي مهام بعد.</p>}
          {(tasks || []).map((t) => {
            const late = t.status !== "DONE" && t.dueDate && t.dueDate.slice(0, 10) < today();
            return (
              <div key={t.id} className="flex items-start justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold text-slate-800">{t.title}</p>
                  {t.studentNote && <p className="text-slate-500">ملاحظة المتدرب: {t.studentNote}</p>}
                  <p className={`text-[11px] ${late ? "font-bold text-rose-700" : "text-slate-400"}`}>
                    {t.createdBy?.name}
                    {t.dueDate && ` • التسليم ${t.dueDate.slice(0, 10)}`}
                    {late && " (متأخرة)"}
                  </p>
                </div>
                <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold ${TASK_STATUS[t.status].cls}`}>{TASK_STATUS[t.status].label}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
        <p className="font-bold text-slate-700">الأنشطة الموثقة ({activities ? activities.length : "…"})</p>
        {activities && activities.length === 0 && <p className="py-2 text-slate-500">لم يوثّق المتدرب أي نشاط بعد.</p>}
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(activities || []).map((a) => (
            <div key={a.id} className="rounded-lg border border-slate-200 bg-white p-2">
              {a.image && <Photo id={a.image.id} alt={a.title} onOpen={setZoomed} />}
              <p className="mt-1.5 font-semibold text-slate-800">{a.title}</p>
              {a.description && <p className="text-slate-500">{a.description}</p>}
              <p className="text-[11px] text-slate-400">{a.date.slice(0, 10)}</p>
            </div>
          ))}
        </div>
      </div>

      {zoomed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setZoomed(null)}>
          <img src={zoomed} alt="" className="max-h-[85vh] max-w-full rounded-xl bg-white p-2" />
        </div>
      )}
    </div>
  );
}
