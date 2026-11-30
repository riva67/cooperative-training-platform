import React, { useCallback, useEffect, useState } from 'react';
import { api, errorAr, dmy } from './api';

// Tasks the training provider gives each trainee, and the activities the trainee documents with photos.
const TASK_STATUS = {
  TODO: { label: 'جديدة', cls: 'badge pending' },
  IN_PROGRESS: { label: 'قيد التنفيذ', cls: 'badge pending' },
  DONE: { label: 'مكتملة', cls: 'badge' },
};
const today = () => new Date().toLocaleDateString('en-CA');
const emptyForm = { title: '', description: '', dueDate: '' };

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
  if (!url) return <div style={{ height: 160, background: '#f3f4f6', borderRadius: 10 }} />;
  return (
    <img
      src={url}
      alt={alt}
      onClick={() => onOpen(url)}
      style={{ width: '100%', height: 160, objectFit: 'cover', borderRadius: 10, cursor: 'zoom-in' }}
    />
  );
}

export default function TraineeWork({ trainees }) {
  const [assignmentId, setAssignmentId] = useState(() => trainees.find((t) => t.assignment.status === 'ACTIVE')?.assignment.id || trainees[0]?.assignment.id || '');
  const [tasks, setTasks] = useState(null);
  const [activities, setActivities] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [zoomed, setZoomed] = useState(null);

  const current = trainees.find((t) => t.assignment.id === Number(assignmentId));
  const isActive = current?.assignment.status === 'ACTIVE';

  const load = useCallback(async () => {
    if (!assignmentId) return;
    setError('');
    try {
      const [t, a] = await Promise.all([api.tasks(assignmentId), api.activities(assignmentId)]);
      setTasks(t.items);
      setActivities(a.items);
    } catch (err) {
      setError(errorAr(err));
    }
  }, [assignmentId]);

  useEffect(() => {
    setTasks(null);
    setActivities(null);
    setForm(emptyForm);
    setEditingId(null);
    load();
  }, [load]);

  const save = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return alert('اكتب عنوان المهمة.');
    setBusy(true);
    try {
      if (editingId) {
        await api.updateTask(editingId, {
          title: form.title.trim(),
          description: form.description.trim() || null,
          dueDate: form.dueDate || null,
        });
      } else {
        await api.createTask({
          assignmentId: Number(assignmentId),
          title: form.title.trim(),
          ...(form.description.trim() && { description: form.description.trim() }),
          ...(form.dueDate && { dueDate: form.dueDate }),
        });
      }
      setForm(emptyForm);
      setEditingId(null);
      await load();
    } catch (err) {
      alert(errorAr(err));
    } finally {
      setBusy(false);
    }
  };

  const edit = (t) => {
    setEditingId(t.id);
    setForm({ title: t.title, description: t.description || '', dueDate: t.dueDate ? t.dueDate.slice(0, 10) : '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const remove = async (t) => {
    if (!confirm(`حذف المهمة «${t.title}»؟`)) return;
    try {
      await api.deleteTask(t.id);
      await load();
    } catch (err) {
      alert(errorAr(err));
    }
  };

  if (trainees.length === 0) {
    return (
      <div className="content-box">
        <h2 className="section-title">مهام المتدربين وأنشطتهم</h2>
        <p className="muted">لا يوجد متدربون في جهتك حالياً.</p>
      </div>
    );
  }

  const done = (tasks || []).filter((t) => t.status === 'DONE').length;

  return (
    <>
      <div className="content-box">
        <h2 className="section-title">مهام المتدربين وأنشطتهم</h2>
        <div className="form-group">
          <label>المتدرب</label>
          <select value={assignmentId} onChange={(e) => setAssignmentId(e.target.value)}>
            {trainees.map((t) => (
              <option key={t.assignment.id} value={t.assignment.id}>
                {t.assignment.student.user.name} — {t.assignment.opportunity.title}
                {t.assignment.status !== 'ACTIVE' ? ' (منتهي)' : ''}
              </option>
            ))}
          </select>
        </div>
        {error && <p className="form-error">{error}</p>}

        {isActive ? (
          <form className="report-form" onSubmit={save}>
            <div className="form-group">
              <label>{editingId ? 'تعديل المهمة' : 'مهمة جديدة'}</label>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثال: تصميم صفحة تسجيل الدخول" />
            </div>
            <div className="form-group">
              <label>موعد التسليم (اختياري)</label>
              <input type="date" min={today()} value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </div>
            <div className="form-group full">
              <label>الوصف والمتطلبات (اختياري)</label>
              <textarea rows="2" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="form-group full" style={{ flexDirection: 'row', gap: 10 }}>
              <button type="submit" className="submit-btn" disabled={busy}>
                {editingId ? 'حفظ التعديل' : 'إسناد المهمة للمتدرب'}
              </button>
              {editingId && (
                <button type="button" className="btn-danger-sm" onClick={() => { setEditingId(null); setForm(emptyForm); }}>
                  إلغاء
                </button>
              )}
            </div>
          </form>
        ) : (
          <p className="muted">انتهى تدريب هذا المتدرب، لا يمكن إسناد مهام جديدة.</p>
        )}
      </div>

      <div className="content-box" style={{ marginTop: 20 }}>
        <h2 className="section-title">
          المهام {tasks && tasks.length > 0 && <small className="muted">— أنجز {done} من {tasks.length}</small>}
        </h2>
        {tasks === null && !error && <p className="muted">جاري التحميل...</p>}
        {tasks && tasks.length === 0 && <p className="muted">لم تُسند أي مهمة لهذا المتدرب بعد.</p>}
        {tasks && tasks.length > 0 && (
          <table className="custom-table">
            <thead>
              <tr><th>المهمة</th><th>موعد التسليم</th><th>الحالة</th><th>ملاحظة المتدرب</th><th>أسندها</th><th>الإجراءات</th></tr>
            </thead>
            <tbody>
              {tasks.map((t) => {
                const late = t.status !== 'DONE' && t.dueDate && t.dueDate.slice(0, 10) < today();
                return (
                  <tr key={t.id}>
                    <td title={t.description || ''}>
                      <strong>{t.title}</strong>
                      {t.description && <div className="muted" style={{ fontSize: 12 }}>{t.description}</div>}
                    </td>
                    <td style={late ? { color: '#b91c1c', fontWeight: 600 } : undefined}>
                      {t.dueDate ? dmy(t.dueDate) : '—'}{late && ' (متأخرة)'}
                    </td>
                    <td>
                      <span className={TASK_STATUS[t.status].cls}>{TASK_STATUS[t.status].label}</span>
                      {t.completedAt && <div className="muted" style={{ fontSize: 11 }}>{dmy(t.completedAt)}</div>}
                    </td>
                    <td>{t.studentNote || '—'}</td>
                    <td>{t.createdBy?.name}</td>
                    <td>
                      {t.createdBy?.role === 'ORG_SUPERVISOR' ? (
                        <>
                          {isActive && <button className="action-btn save" onClick={() => edit(t)}>تعديل</button>}{' '}
                          <button className="action-btn alert" onClick={() => remove(t)}>حذف</button>
                        </>
                      ) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="content-box" style={{ marginTop: 20 }}>
        <h2 className="section-title">الأنشطة الموثقة من المتدرب ({activities ? activities.length : '…'})</h2>
        {activities && activities.length === 0 && <p className="muted">لم يوثّق المتدرب أي نشاط بعد.</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>
          {(activities || []).map((a) => (
            <div key={a.id} className="seat-card" style={{ marginTop: 0 }}>
              {a.image && <Photo id={a.image.id} alt={a.title} onOpen={setZoomed} />}
              <div className="seat-head" style={{ marginTop: a.image ? 10 : 0 }}>
                <h4>{a.title}</h4>
                <small className="muted">{dmy(a.date)}</small>
              </div>
              {a.description && <p className="desc-text" style={{ margin: '6px 0 0' }}>{a.description}</p>}
            </div>
          ))}
        </div>
      </div>

      {zoomed && (
        <div className="modal-bg" onClick={() => setZoomed(null)}>
          <img src={zoomed} alt="" style={{ maxWidth: '90vw', maxHeight: '85vh', borderRadius: 12, background: '#fff', padding: 8 }} />
        </div>
      )}
    </>
  );
}
