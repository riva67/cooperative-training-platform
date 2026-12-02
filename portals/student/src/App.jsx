import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import Login from './Login';
import MessagesTab from './components/MessagesTab';
import NotesTab from './components/NotesTab';
import ProfileTab from './components/ProfileTab';
import TasksTab from './components/TasksTab';
import ActivitiesTab from './components/ActivitiesTab';
import { api, getSavedUser, saveSession, getToken, clearSession, consumeHashSession, MAIN_PORTAL_URL, attendancePosition, attendanceErrorAr } from './api';
import { notificationText, tabForNotification } from './notificationText';
import { 
  Clock, CheckCircle2, FileText, Building2, Calendar, 
  AlertCircle, Image as ImageIcon,
  LogIn, LogOut, Send, X, AlertTriangle, FileCheck, Eye,
  Briefcase, Printer
} from 'lucide-react';

const TOTAL_TRAINING_HOURS = 280; // إجمالي ساعات التدريب المطلوبة
const REQUIRED_DAILY_HOURS = 6;   // الحد الأدنى لساعات العمل اليومية
const daysArabic = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const ATTENDANCE_STATUS_AR = { PRESENT: 'حاضر', LATE: 'متأخر', ABSENT: 'غائب', EXCUSED: 'غائب بعذر' };
const REPORT_STATUS_AR = { DRAFT: 'مسودة', SUBMITTED: 'قيد المراجعة', APPROVED: 'مقبول', REJECTED: 'مرفوض' };
const REPORT_NOTE_AR = {
  DRAFT: 'لم يتم تسليم التقرير بعد.',
  SUBMITTED: 'تم التسليم وفي انتظار مراجعة المشرف.',
  APPROVED: 'تم اعتماد التقرير من المشرف.',
  REJECTED: 'تم رفض التقرير، عدّل المحتوى من هنا وأعد إرساله للمشرف.',
};
// reports the training provider sends about the trainee
const PROVIDER_REPORT_AR = { ABSENCE_WARNING: 'إنذار غياب', APPROVAL: 'إفادة جهة التدريب' };
const OPP_TYPE_AR = { COOP: 'تدريب تعاوني', SUMMER: 'تدريب صيفي' };
const APPLICATION_STATUS = {
  PENDING: { label: 'بانتظار ترشيح المشرف الأكاديمي', cls: 'bg-amber-50 text-amber-600' },
  NOMINATED: { label: 'مرشّح — بانتظار قرار جهة التدريب', cls: 'bg-emerald-50 text-emerald-600' },
  APPROVED: { label: 'مقبول', cls: 'bg-emerald-50 text-emerald-600' },
  REJECTED: { label: 'مرفوض', cls: 'bg-rose-50 text-rose-600' },
};

const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });

function timeAgo(iso) {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'الآن';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `منذ ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `منذ ${hours} ساعة`;
  return `منذ ${Math.floor(hours / 24)} يوم`;
}

// Working days (Sunday-Thursday) from the start of the training until yesterday with NO attendance record
function missingWorkdays(startIso, endIso, recordDates, todayStr, maxDays = 14) {
  const out = [];
  const start = new Date(`${startIso.slice(0, 10)}T00:00:00Z`);
  const end = new Date(`${endIso.slice(0, 10)}T00:00:00Z`);
  const yesterday = new Date(`${todayStr}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const last = yesterday < end ? yesterday : end;
  for (let d = new Date(last); d >= start && out.length < maxDays; d.setUTCDate(d.getUTCDate() - 1)) {
    const dow = d.getUTCDay();
    if (dow === 5 || dow === 6) continue; // Friday / Saturday
    const ds = d.toISOString().slice(0, 10);
    if (!recordDates.has(ds)) out.push(ds);
  }
  return out;
}

export default function App() {
  const [user, setUser] = useState(() => {
    consumeHashSession(); // signed in from the main portal?
    return getSavedUser();
  });

  // the token expired or was rejected -> back to the login screen
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener('auth-expired', onExpired);
    return () => window.removeEventListener('auth-expired', onExpired);
  }, []);

  // like the other portals: sign out, then go back to the main portal
  const handleLogout = () => {
    clearSession();
    window.location.href = MAIN_PORTAL_URL;
  };

  // the name was changed on the profile page
  const handleNameChange = (name) => {
    const updated = { ...user, name };
    saveSession(getToken(), updated);
    setUser(updated);
  };

  if (!user) return <Login onLogin={setUser} />;
  return <Portal key={user.id} user={user} onLogout={handleLogout} onNameChange={handleNameChange} />;
}

function Portal({ user, onLogout, onNameChange }) {
  const [activeTab, setActiveTab] = useState('dashboard');

  // ================= البيانات القادمة من الـ backend =================
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [assignment, setAssignment] = useState(null);
  const [attendanceItems, setAttendanceItems] = useState([]);
  const [reportsRaw, setReportsRaw] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [opportunities, setOpportunities] = useState([]);
  const [applications, setApplications] = useState([]);
  const [letter, setLetter] = useState(null);

  const todayStr = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD

  const refreshAttendance = useCallback(async (assignmentId) => {
    const { items } = await api.attendance(assignmentId);
    setAttendanceItems(items);
  }, []);
  const refreshReports = useCallback(async () => {
    const { items } = await api.reports();
    setReportsRaw(items);
  }, []);
  const refreshNotifications = useCallback(async () => {
    const data = await api.notifications();
    setNotifications(data.items);
    setUnreadCount(data.unreadCount);
  }, []);
  const [tasks, setTasks] = useState([]);
  const [activities, setActivities] = useState([]);
  const refreshTasks = useCallback(async (assignmentId) => {
    const { items } = await api.tasks(assignmentId);
    setTasks(items);
  }, []);
  const refreshActivities = useCallback(async (assignmentId) => {
    const { items } = await api.activities(assignmentId);
    setActivities(items);
  }, []);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const refreshUnreadMessages = useCallback(async () => {
    const { count } = await api.unreadMessages();
    setUnreadMessages(count);
  }, []);
  const refreshApplications = useCallback(async () => {
    const { items } = await api.myApplications();
    setApplications(items);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [assignmentsRes, oppRes] = await Promise.all([api.assignments(), api.openOpportunities()]);
      const current = assignmentsRes.items.find((a) => a.status === 'ACTIVE') || assignmentsRes.items[0] || null;
      setAssignment(current);
      setOpportunities(oppRes.items);
      await Promise.all([
        refreshReports(),
        refreshNotifications(),
        refreshApplications(),
        refreshUnreadMessages(),
        current ? refreshAttendance(current.id) : Promise.resolve(),
        current ? refreshTasks(current.id) : Promise.resolve(),
        current ? refreshActivities(current.id) : Promise.resolve(),
      ]);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setLoading(false);
    }
  }, [refreshReports, refreshNotifications, refreshApplications, refreshUnreadMessages, refreshAttendance, refreshTasks, refreshActivities]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // new notifications and messages appear automatically (checked every minute)
  useEffect(() => {
    const timer = setInterval(() => {
      refreshNotifications().catch(() => {});
      refreshUnreadMessages().catch(() => {});
    }, 60000);
    return () => clearInterval(timer);
  }, [refreshNotifications, refreshUnreadMessages]);

  const academicSupervisorUser = useMemo(() => {
    const u = assignment?.academicSupervisor?.user;
    return u ? { id: u.id, name: u.name } : null;
  }, [assignment]);
  const onMessagesRead = useCallback(() => {
    refreshUnreadMessages().catch(() => {});
  }, [refreshUnreadMessages]);

  // Requests the backend has no structured endpoint for (forgotten check-out fix, absence excuse)
  // are sent to the academic supervisor as a message. We remember which days were already sent.
  const requestsKey = `coop_requests_${user.id}`;
  const [requests, setRequests] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(requestsKey)) || { fix: [], excuse: [] };
    } catch {
      return { fix: [], excuse: [] };
    }
  });
  const addRequests = (kind, dates) => {
    setRequests((prev) => {
      const next = { ...prev, [kind]: [...new Set([...prev[kind], ...dates])] };
      localStorage.setItem(requestsKey, JSON.stringify(next));
      return next;
    });
  };

  const sendToSupervisor = async (subject, body, file) => {
    const recipientId = assignment?.academicSupervisor?.user?.id;
    if (!recipientId) throw new Error('لا يوجد مشرف أكاديمي مرتبط بتدريبك حالياً.');
    let attachmentId;
    if (file) attachmentId = (await api.uploadAttachment(file)).id;
    await api.sendMessage({ recipientId, subject, body, ...(attachmentId && { attachmentId }) });
  };

  // --- 2. سجل الحضور والغياب والانصراف (من الـ backend) ---
  const attendanceLog = useMemo(() => {
    const rows = attendanceItems.map((r) => {
      const date = r.date.slice(0, 10);
      const day = daysArabic[new Date(`${date}T00:00:00Z`).getUTCDay()];
      const checkIn = r.checkIn ? formatTime(r.checkIn) : '-';
      const worked = r.checkIn && r.checkOut ? (new Date(r.checkOut) - new Date(r.checkIn)) / 36e5 : null;

      let status;
      let checkOut;
      let hours;
      let note;

      const forgotCheckOut =
        r.checkIn && !r.checkOut && date < todayStr && (r.status === 'PRESENT' || r.status === 'LATE');

      if (forgotCheckOut) {
        status = requests.fix.includes(date) ? 'قيد مراجعة المشرف' : 'نسيان انصراف';
        note = requests.fix.includes(date) ? 'تم إرسال طلب اعتماد الانصراف للمشرف' : 'يتطلب تقديم طلب تصحيح للمشرف';
        checkOut = 'غير مسجل ⚠️';
        hours = 'معلق';
      } else if (r.checkIn && !r.checkOut && date === todayStr) {
        status = 'قيد العمل';
        note = 'لم يتم تسجيل الانصراف بعد';
        checkOut = '-';
        hours = 'جارٍ';
      } else {
        status = ATTENDANCE_STATUS_AR[r.status] || r.status;
        if (r.status === 'ABSENT' && requests.excuse.includes(date)) status = 'غائب بعذر (قيد المراجعة)';
        checkOut = r.checkOut ? formatTime(r.checkOut) : '-';
        hours = worked !== null ? `${worked.toFixed(1)} ساعة` : '-';
        if (r.status === 'LATE') note = 'تأخر عن موعد الحضور';
        else if (r.status === 'EXCUSED') note = 'اعتمد المشرف العذر';
        else if (r.status === 'ABSENT') note = 'لم يتم تسجيل حضور - متاح تقديم عذر';
        else if (worked !== null && worked < REQUIRED_DAILY_HOURS) note = `أقل من الحد الأدنى (${REQUIRED_DAILY_HOURS} ساعات)`;
        else note = 'مكتمل';
      }

      if (r.checkInDistance != null) note = `${note} — 📍 من موقع التدريب (${r.checkInDistance} م)`;
      return { id: `a${r.id}`, day, date, checkIn, checkOut, hours, status, note };
    });

    // working days with no record at all are absences
    const recordDates = new Set(attendanceItems.map((r) => r.date.slice(0, 10)));
    const absentRows = assignment
      ? missingWorkdays(assignment.startDate, assignment.endDate, recordDates, todayStr).map((date) => {
          const excused = requests.excuse.includes(date);
          return {
            id: `m${date}`,
            day: daysArabic[new Date(`${date}T00:00:00Z`).getUTCDay()],
            date,
            checkIn: '-',
            checkOut: '-',
            hours: '0 ساعات',
            status: excused ? 'غائب بعذر (قيد المراجعة)' : 'غائب',
            note: excused ? 'تم إرسال العذر للمشرف' : 'لم يتم تسجيل حضور - متاح تقديم عذر',
          };
        })
      : [];

    return [...rows, ...absentRows].sort((a, b) => b.date.localeCompare(a.date));
  }, [attendanceItems, assignment, requests, todayStr]);

  // archive mode: the training ended; the account stays for the grade, letter and employment, read only
  const archived = assignment?.status === 'COMPLETED';

  const todayRecord = attendanceItems.find((r) => r.date.slice(0, 10) === todayStr) || null;
  const todayCheckedIn = Boolean(todayRecord?.checkIn && !todayRecord?.checkOut);
  const todayDone = Boolean(todayRecord?.checkIn && todayRecord?.checkOut);
  const checkInTime = todayRecord?.checkIn ? formatTime(todayRecord.checkIn) : null;
  const checkInTimestamp = todayRecord?.checkIn ? new Date(todayRecord.checkIn).getTime() : null;
  const hasPendingForgotCheckout = attendanceLog.some((item) => item.status === 'نسيان انصراف');

  const workedHours = attendanceItems.reduce(
    (sum, r) => (r.checkIn && r.checkOut ? sum + (new Date(r.checkOut) - new Date(r.checkIn)) / 36e5 : sum),
    0
  );
  const hoursProgress = Math.min(100, Math.round((workedHours / TOTAL_TRAINING_HOURS) * 100));

  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [permissionReason, setPermissionReason] = useState('');
  
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotOutTime, setForgotOutTime] = useState('02:00 م');
  const [forgotReason, setForgotReason] = useState('');
  const [forgotProof, setForgotProof] = useState(null);

  const handleCheckIn = async () => {
    if (!assignment) {
      alert('⚠️ لا يوجد تدريب مسجل لك حالياً. قدّم على فرصة تدريبية أولاً.');
      return;
    }
    if (hasPendingForgotCheckout) {
      alert('⚠️ لديك يوم سابق غير مغلق بالانصراف! يرجى تقديم طلب تصحيح انصراف أولاً.');
      return;
    }
    setBusy(true);
    try {
      await api.checkIn(assignment.id, await attendancePosition(assignment.opportunity));
      await refreshAttendance(assignment.id);
    } catch (err) {
      alert(`⚠️ ${attendanceErrorAr(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const doCheckOut = async () => {
    await api.checkOut(assignment.id, await attendancePosition(assignment.opportunity));
    await refreshAttendance(assignment.id);
  };

  const handleCheckOut = async () => {
    if (!todayCheckedIn) return;
    const hoursPassed = (Date.now() - checkInTimestamp) / (1000 * 60 * 60);

    if (hoursPassed < REQUIRED_DAILY_HOURS) {
      setShowPermissionModal(true);
      return;
    }

    setBusy(true);
    try {
      await doCheckOut();
    } catch (err) {
      alert(`⚠️ ${attendanceErrorAr(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSendPermission = async (e) => {
    e.preventDefault();
    if (!permissionReason) return;
    setBusy(true);
    try {
      await doCheckOut();
      try {
        await sendToSupervisor(
          'طلب استئذان / انصراف مبكر',
          `الطالب: ${user.name}\nالتاريخ: ${todayStr}\nسبب الانصراف المبكر: ${permissionReason}`
        );
      } catch (err) {
        alert(`تم تسجيل الانصراف لكن تعذر إرسال الاستئذان للمشرف: ${err.message}`);
      }
      setShowPermissionModal(false);
      setPermissionReason('');
    } catch (err) {
      alert(`⚠️ ${attendanceErrorAr(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSendForgotCorrection = async (e) => {
    e.preventDefault();
    if (!forgotReason) return;
    const dates = attendanceLog.filter((item) => item.status === 'نسيان انصراف').map((item) => item.date);
    if (dates.length === 0) return;

    setBusy(true);
    try {
      await sendToSupervisor(
        'طلب اعتماد انصراف (نسيان تسجيل الانصراف)',
        `الطالب: ${user.name}\nالأيام: ${dates.join('، ')}\nوقت الانصراف الفعلي/التقديري: ${forgotOutTime}\nسبب النسيان: ${forgotReason}`,
        forgotProof
      );
      addRequests('fix', dates);
      setShowForgotModal(false);
      setForgotReason('');
      setForgotProof(null);
      alert('✅ تم إرسال طلب اعتماد الانصراف وإثبات الحضور للمشرف بنجاح!');
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExcuse = async (log) => {
    const reason = prompt('يرجى كتابة سبب/عذر الغياب للمشرف:');
    if (!reason) return;
    try {
      await sendToSupervisor('عذر غياب', `الطالب: ${user.name}\nتاريخ الغياب: ${log.date}\nالعذر: ${reason}`);
      addRequests('excuse', [log.date]);
      alert('✅ تم إرسال عذر الغياب للمشرف بنجاح!');
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    }
  };

  // --- 3. التقارير الأسبوعية (من الـ backend) ---
  // my weekly / final reports
  const reports = useMemo(
    () =>
      reportsRaw
        .filter((r) => r.type === 'WEEKLY' || r.type === 'FINAL')
        .map((r) => ({
          id: r.id,
          week: r.title,
          type: r.type,
          weekNumber: r.weekNumber,
          date: r.createdAt.slice(0, 10),
          rawStatus: r.status,
          status: REPORT_STATUS_AR[r.status] || r.status,
          notes: REPORT_NOTE_AR[r.status] || '',
          content: r.content,
          attachment: r.attachment,
        })),
    [reportsRaw]
  );
  // absence warnings / visit reports sent by the training provider
  const providerReports = useMemo(() => reportsRaw.filter((r) => PROVIDER_REPORT_AR[r.type]), [reportsRaw]);

  const [repType, setRepType] = useState('WEEKLY');
  const [repWeek, setRepWeek] = useState('');
  const [repContent, setRepContent] = useState('');
  const [repFile, setRepFile] = useState(null);
  const [selectedReport, setSelectedReport] = useState(null);
  const [editContent, setEditContent] = useState('');

  const handleAddReport = async (e) => {
    e.preventDefault();
    if ((repType === 'WEEKLY' && !repWeek) || !repContent.trim()) {
      alert('⚠️ اكتب محتوى التقرير' + (repType === 'WEEKLY' ? ' وحدد رقم الأسبوع.' : '.'));
      return;
    }
    if (!assignment) {
      alert('⚠️ لا يوجد تدريب مسجل لك حالياً لإرسال التقرير.');
      return;
    }
    setBusy(true);
    try {
      // the Word / PDF file is uploaded first, then linked to the report
      const attachmentId = repFile ? (await api.uploadAttachment(repFile)).id : undefined;
      await api.submitReport({
        assignmentId: assignment.id,
        type: repType,
        title: repType === 'WEEKLY' ? `تقرير الأسبوع ${repWeek}` : 'التقرير النهائي',
        ...(repType === 'WEEKLY' && { weekNumber: Number(repWeek) }),
        content: repContent.trim(),
        ...(attachmentId && { attachmentId }),
      });
      await refreshReports();
      setRepWeek('');
      setRepContent('');
      setRepFile(null);
      e.target.reset();
      alert('✅ تم إرسال التقرير للمشرف.');
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const openReport = (r) => {
    setSelectedReport(r);
    setEditContent(r.content || '');
  };

  // edit a pending report, or fix a rejected one and send it again
  const handleResubmit = async () => {
    if (!editContent.trim()) return;
    setBusy(true);
    try {
      await api.updateReport(selectedReport.id, { content: editContent.trim() });
      await refreshReports();
      setSelectedReport(null);
      alert('✅ تم إرسال التقرير المعدّل للمشرف.');
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const downloadFile = async (att) => {
    try {
      await api.downloadAttachment(att.id, att.originalName);
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    }
  };

  // --- بعد انتهاء التدريب: الدرجة النهائية وتسجيل التوظيف (مؤشر الأثر) ---
  const [finalGrade, setFinalGrade] = useState(null);
  const [employment, setEmployment] = useState({ employed: '', employerName: '' });
  useEffect(() => {
    if (!assignment) return;
    api.finalGrade(assignment.id).then((g) => setFinalGrade(g.grade)).catch(() => setFinalGrade(null));
  }, [assignment]);

  const handleEmployment = async (e) => {
    e.preventDefault();
    if (!employment.employed) return;
    const employed = employment.employed === 'yes';
    if (employed && !employment.employerName.trim()) {
      alert('⚠️ اكتب اسم جهة العمل.');
      return;
    }
    setBusy(true);
    try {
      const updated = await api.recordEmployment(assignment.id, {
        employed,
        ...(employed && { employerName: employment.employerName.trim() }),
      });
      setAssignment(updated);
      alert('✅ شكراً لك، تم تسجيل حالتك الوظيفية.');
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  // --- 5. فرص التدريب وطلباتي ---
  const appliedIds = new Set(applications.map((a) => a.opportunityId));
  // accepted by a provider (and that training was not cancelled) -> no more applications
  const acceptedSomewhere = applications.some((a) => a.status === 'APPROVED' && !(assignment?.status === 'CANCELLED' && assignment.opportunityId === a.opportunityId));

  const handleApply = async (opportunityId) => {
    setBusy(true);
    try {
      await api.apply(opportunityId);
      await refreshApplications();
      alert('✅ تم إرسال طلب التدريب بنجاح!');
    } catch (err) {
      const APPLY_ERRORS_AR = {
        'This opportunity is closed': 'أُغلق التقديم على هذه الفرصة.',
        'All seats of this opportunity are taken': 'اكتملت مقاعد هذه الفرصة.',
        'The application deadline for this opportunity has passed': 'انتهى آخر موعد للتقديم على هذه الفرصة.',
        'You already have an active training assignment': 'لديك تدريب جارٍ بالفعل.',
        'You have already completed your training': 'أنهيت تدريبك، وحسابك في وضع الأرشيف.',
        'You have already been accepted in a training opportunity': 'تم قبولك في فرصة تدريبية، ولا يمكنك التقديم على فرص أخرى.',
        'You have already applied to this opportunity': 'تقدّمت على هذه الفرصة مسبقاً.',
      };
      alert(`⚠️ ${APPLY_ERRORS_AR[err.message] || err.message}`);
      // the list may be out of date (e.g. the seats just filled up)
      api.openOpportunities().then((r) => setOpportunities(r.items)).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  // --- 6. الإشعارات ---
  const handleOpenNotification = (n) => {
    if (!n.isRead) {
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      api.markRead(n.id).catch(() => refreshNotifications().catch(() => {}));
    }
    const tab = tabForNotification(n.message);
    if (tab) setActiveTab(tab);
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllRead();
      await refreshNotifications();
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    }
  };

  // --- 7. خطاب التدريب ---
  const handleOpenLetter = async () => {
    try {
      setLetter(await api.letter(assignment.id));
    } catch (err) {
      alert(`⚠️ ${err.message}`);
    }
  };

  // قيم الواجهة
  const orgName = assignment?.opportunity?.organization?.name || '—';
  const opportunityTitle = assignment?.opportunity?.title || '—';
  const orgSupervisorName = assignment?.orgSupervisor?.user?.name || '—';
  const academicSupervisorName = assignment?.academicSupervisor?.user?.name || '—';
  const semesterLabel =
    [assignment?.semester, assignment?.academicYear].filter(Boolean).join(' - ') || 'التدريب التعاوني';

  // تنبيهات الرئيسية — محسوبة من البيانات الفعلية
  const dashboardAlerts = (() => {
    const alerts = []; // { tone: 'warn' | 'info', title, text, tab }
    if (!assignment) {
      if (applications.length === 0) {
        alerts.push({ tone: 'info', title: 'ابدأ بالتقديم', text: 'لم تقدم على أي فرصة تدريبية بعد.', tab: 'opportunities' });
      } else {
        const waiting = applications.filter((a) => a.status === 'PENDING' || a.status === 'NOMINATED').length;
        if (waiting) alerts.push({ tone: 'info', title: 'طلباتك قيد المعالجة', text: `لديك ${waiting} طلب بانتظار القرار.`, tab: 'opportunities' });
      }
    }
    if (hasPendingForgotCheckout) {
      alerts.push({ tone: 'warn', title: 'انصراف غير مسجل', text: 'لديك يوم سابق بدون انصراف، قدّم طلب اعتماد انصراف.', tab: 'attendance' });
    }
    const rejected = reports.filter((r) => r.rawStatus === 'REJECTED');
    if (rejected.length) {
      alerts.push({ tone: 'warn', title: 'تقرير مرفوض', text: `${rejected.map((r) => r.week).join('، ')} — عدّله وأعد إرساله.`, tab: 'reports' });
    }
    if (assignment?.status === 'ACTIVE') {
      const start = new Date(`${assignment.startDate.slice(0, 10)}T00:00:00Z`);
      const end = new Date(`${assignment.endDate.slice(0, 10)}T00:00:00Z`);
      const today = new Date(`${todayStr}T00:00:00Z`);
      const totalWeeks = Math.max(1, Math.ceil((end - start + 864e5) / (7 * 864e5)));
      const currentWeek = Math.floor((today - start) / (7 * 864e5)) + 1;
      const submittedWeeks = new Set(reports.filter((r) => r.type === 'WEEKLY').map((r) => r.weekNumber));
      if (currentWeek >= 1) {
        const missing = [];
        for (let w = 1; w <= Math.min(currentWeek - 1, totalWeeks); w++) if (!submittedWeeks.has(w)) missing.push(w);
        if (missing.length) {
          alerts.push({ tone: 'warn', title: 'تقارير أسبوعية متأخرة', text: `لم تسلّم تقرير الأسبوع: ${missing.join('، ')}.`, tab: 'reports' });
        }
        if (currentWeek <= totalWeeks && !submittedWeeks.has(currentWeek)) {
          alerts.push({ tone: 'info', title: 'تقرير هذا الأسبوع', text: `أنت في الأسبوع ${currentWeek} من ${totalWeeks}، سلّم تقريره قبل نهاية الأسبوع.`, tab: 'reports' });
        }
      }
      const daysLeft = Math.round((end - today) / 864e5);
      if (daysLeft <= 14 && !reports.some((r) => r.type === 'FINAL')) {
        alerts.push({
          tone: daysLeft < 0 ? 'warn' : 'info',
          title: 'التقرير النهائي',
          text: daysLeft < 0 ? 'انتهت فترة التدريب ولم تسلّم التقرير النهائي.' : `باقي ${daysLeft} يوم على نهاية التدريب، جهّز التقرير النهائي.`,
          tab: 'reports',
        });
      }
    }
    const openTasks = tasks.filter((x) => x.status !== 'DONE');
    const overdue = openTasks.filter((x) => x.dueDate && x.dueDate.slice(0, 10) < todayStr);
    if (overdue.length) {
      alerts.push({ tone: 'warn', title: 'مهام متأخرة', text: overdue.map((x) => x.title).join('، '), tab: 'tasks' });
    } else if (openTasks.length) {
      alerts.push({ tone: 'info', title: 'مهام مفتوحة', text: `لديك ${openTasks.length} مهمة لم تكتمل بعد.`, tab: 'tasks' });
    }
    if (unreadMessages > 0) {
      alerts.push({ tone: 'info', title: 'رسائل جديدة', text: `لديك ${unreadMessages} رسالة غير مقروءة من المشرف.`, tab: 'messages' });
    }
    if (unreadCount > 0) {
      alerts.push({ tone: 'info', title: 'إشعارات جديدة', text: `لديك ${unreadCount} إشعار غير مقروء.`, tab: 'notifications' });
    }
    return alerts;
  })();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500 text-sm">
        جاري تحميل بياناتك...
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white max-w-md w-full rounded-2xl border border-slate-100 shadow-sm p-6 text-center space-y-4">
          <AlertTriangle size={32} className="text-amber-500 mx-auto" />
          <p className="text-sm text-slate-700">{loadError}</p>
          <div className="flex justify-center gap-2">
            <button onClick={loadAll} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-5 py-2 rounded-xl transition">
              إعادة المحاولة
            </button>
            <button onClick={onLogout} className="text-slate-500 hover:bg-slate-100 text-xs font-medium px-5 py-2 rounded-xl transition">
              تسجيل الخروج
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex rtl" dir="rtl">
      {/* القائمة الجانبية */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        unreadCount={unreadCount}
        unreadMessages={unreadMessages}
        onLogout={onLogout}
      />

      {/* المحتوى الرئيسي */}
      <main className="flex-1 mr-64">

        {/* هيدر بصورة وخلفية خضراء زمردية متوافقة مع هوية المشروع */}
        <div className="relative bg-emerald-900 text-white overflow-hidden shadow-md mb-8">
          <div className="absolute inset-0 opacity-25 mix-blend-overlay">
            <img
              src="https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=1200&auto=format&fit=crop&q=80"
              alt="Header Background"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="absolute inset-0 bg-gradient-to-l from-emerald-950/90 via-emerald-900/80 to-emerald-800/70"></div>
          <div className="relative z-10 px-8 py-8 flex flex-col md:flex-row justify-between items-center gap-4">
            <div>
              <span className="bg-emerald-700/80 text-emerald-100 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider mb-2 inline-block">
                منصة التدريب التعاوني
              </span>
              <h1 className="text-2xl md:text-3xl font-extrabold text-white">مرحباً بك، {user.name} 👋</h1>
              <p className="text-emerald-100 text-xs md:text-sm mt-1">نظام بوابة التدريب التعاوني الميداني التفاعلي - لوحة متابعة المهام والحضور.</p>
            </div>
            <div className="bg-white/10 backdrop-blur-md px-4 py-2.5 rounded-xl border border-white/20 shadow-sm flex items-center gap-2 text-white text-xs md:text-sm">
              <Calendar size={18} className="text-emerald-300" />
              <span>{semesterLabel}</span>
            </div>
          </div>
        </div>

        <div className="px-8 pb-12">

        {/* وضع الأرشيف: انتهى التدريب، والحساب للاطلاع فقط */}
        {archived && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-l from-emerald-50 to-white p-5 shadow-sm">
            <span className="text-2xl">🗄️</span>
            <div className="text-sm leading-7 text-emerald-900">
              <strong className="block text-base">حسابك في وضع الأرشيف — انتهى تدريبك</strong>
              تستطيع الاطلاع على درجتك النهائية وتقييم جهة التدريب وخطاب التدريب وكل سجلاتك، وتسجيل حالة توظيفك بعد التدريب.
              لا يمكن تسجيل حضور أو إضافة تقارير أو أنشطة أو تحديث المهام.
            </div>
          </div>
        )}

        {/* 1. الرئيسية (Dashboard) */}
        {activeTab === 'dashboard' && (
          <div className="space-y-8">
            {/* بعد اكتمال التدريب: الدرجة النهائية + سؤال التوظيف (مؤشر "نسبة التوظيف بعد التدريب") */}
            {assignment?.status === 'COMPLETED' && (
              <div className="bg-white p-6 rounded-2xl border border-emerald-100 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h2 className="text-lg font-bold text-slate-800 mb-2">🎓 أكملت التدريب التعاوني</h2>
                  <p className="text-sm text-slate-500">
                    الدرجة النهائية:{' '}
                    <strong className="text-2xl text-emerald-700">{finalGrade == null ? '—' : `${finalGrade} / 100`}</strong>
                  </p>
                </div>
                {assignment.employedAfterTraining == null ? (
                  <form onSubmit={handleEmployment} className="space-y-3">
                    <p className="text-sm font-bold text-slate-700">هل حصلت على وظيفة بعد التدريب؟</p>
                    <div className="flex gap-6 text-sm">
                      {[['yes', 'نعم'], ['no', 'ليس بعد']].map(([v, l]) => (
                        <label key={v} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="employed"
                            checked={employment.employed === v}
                            onChange={() => setEmployment({ ...employment, employed: v })}
                          />
                          {l}
                        </label>
                      ))}
                    </div>
                    {employment.employed === 'yes' && (
                      <input
                        placeholder="اسم جهة العمل"
                        value={employment.employerName}
                        onChange={(e) => setEmployment({ ...employment, employerName: e.target.value })}
                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={busy || !employment.employed}
                      className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium px-5 py-2 rounded-xl transition"
                    >
                      حفظ
                    </button>
                  </form>
                ) : (
                  <div className="text-sm text-slate-600 bg-emerald-50 rounded-xl p-4">
                    {assignment.employedAfterTraining
                      ? `✅ مبارك! سجّلت أنك توظفت في: ${assignment.employerName}`
                      : 'سجّلت أنك لم تتوظف بعد — بالتوفيق! يمكنك تحديث حالتك لاحقاً.'}
                    {!assignment.employedAfterTraining && (
                      <button
                        onClick={() => setAssignment({ ...assignment, employedAfterTraining: null })}
                        className="block mt-2 text-emerald-700 underline text-xs"
                      >
                        تحديث الحالة
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-slate-500 text-sm font-medium">ساعات التدريب</span>
                  <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl"><Clock size={22} /></div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-slate-800">{Math.round(workedHours)}</span>
                  <span className="text-slate-400 text-sm">/ {TOTAL_TRAINING_HOURS} ساعة</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full mt-4 overflow-hidden">
                  <div className="bg-emerald-600 h-full rounded-full" style={{ width: `${hoursProgress}%` }}></div>
                </div>
              </div>

              <div 
                onClick={() => setActiveTab('reports')} 
                className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm cursor-pointer hover:border-emerald-300 hover:shadow-md transition duration-200"
              >
                <div className="flex items-center justify-between mb-4">
                  <span className="text-slate-500 text-sm font-medium">التقارير المرفوعة</span>
                  <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl"><FileText size={22} /></div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-slate-800">{reports.length}</span>
                  <span className="text-slate-400 text-sm">تقارير أسبوعية</span>
                </div>
                <p className="text-emerald-600 text-xs mt-4 flex items-center gap-1">
                  <CheckCircle2 size={14} /> اضغط للانتقال للتقارير ←
                </p>
              </div>

              <div 
                onClick={() => setActiveTab('activities')} 
                className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm cursor-pointer hover:border-emerald-300 hover:shadow-md transition duration-200"
              >
                <div className="flex items-center justify-between mb-4">
                  <span className="text-slate-500 text-sm font-medium">الأنشطة الموثقة بالصور</span>
                  <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl"><ImageIcon size={22} /></div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold text-slate-800">{activities.length}</span>
                  <span className="text-slate-400 text-sm">إثباتات مصورة</span>
                </div>
                <p className="text-emerald-600 text-xs mt-4 flex items-center gap-1">
                  اضغط للانتقال لصفحة الأنشطة ←
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <div className="flex justify-between items-center mb-4">
                  <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                    <Building2 className="text-emerald-600" size={20} />
                    معلومات جهة التدريب
                  </h2>
                  {assignment && (
                    <button
                      onClick={handleOpenLetter}
                      className="text-xs font-semibold text-emerald-600 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition flex items-center gap-1"
                    >
                      <FileText size={14} /> خطاب التدريب
                    </button>
                  )}
                </div>
                {!assignment && (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-xl p-3 mb-4">
                    لم يتم تعيينك في جهة تدريب بعد. قدّم على فرصة تدريبية من صفحة{' '}
                    <button onClick={() => setActiveTab('opportunities')} className="font-bold underline">فرص التدريب وطلباتي</button>.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="p-4 bg-slate-50 rounded-xl"><span className="text-slate-400 block text-xs mb-1">الجهة</span><span className="font-semibold text-slate-700">{orgName}</span></div>
                  <div className="p-4 bg-slate-50 rounded-xl"><span className="text-slate-400 block text-xs mb-1">الفرصة التدريبية</span><span className="font-semibold text-slate-700">{opportunityTitle}</span></div>
                  <div className="p-4 bg-slate-50 rounded-xl"><span className="text-slate-400 block text-xs mb-1">المشرف الميداني</span><span className="font-semibold text-slate-700">{orgSupervisorName}</span></div>
                  <div className="p-4 bg-slate-50 rounded-xl"><span className="text-slate-400 block text-xs mb-1">المشرف الأكاديمي</span><span className="font-semibold text-slate-700">{academicSupervisorName}</span></div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
                <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <AlertCircle className="text-amber-500" size={20} />
                  تنبيهات مهمة
                </h2>
                <div className="space-y-3">
                  {dashboardAlerts.length === 0 && (
                    <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl p-3">
                      لا توجد تنبيهات — كل شيء مكتمل ✅
                    </p>
                  )}
                  {dashboardAlerts.map((a) => (
                    <button
                      key={a.title}
                      onClick={() => setActiveTab(a.tab)}
                      className={`w-full text-right p-3 border rounded-xl transition ${
                        a.tone === 'warn'
                          ? 'bg-amber-50 border-amber-100 hover:bg-amber-100/70'
                          : 'bg-slate-50 border-slate-100 hover:bg-slate-100'
                      }`}
                    >
                      <p className={`text-xs font-semibold ${a.tone === 'warn' ? 'text-amber-800' : 'text-slate-700'}`}>{a.title}</p>
                      <p className={`text-xs mt-1 ${a.tone === 'warn' ? 'text-amber-600' : 'text-slate-500'}`}>{a.text}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. توثيق الأنشطة */}
        {activeTab === 'activities' && (
          <ActivitiesTab assignment={assignment} activities={activities} onChange={() => refreshActivities(assignment.id)} />
        )}

        {/* 3. الحضور والانصراف المطور مع حالة الغياب */}
        {activeTab === 'attendance' && (
          <div className="space-y-8">
            {hasPendingForgotCheckout && (
              <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl flex flex-col md:flex-row justify-between items-center gap-3">
                <div className="flex items-center gap-3 text-amber-800 text-xs">
                  <AlertTriangle size={22} className="text-amber-600 shrink-0" />
                  <div>
                    <span className="font-bold block text-sm">تنبيه: لديك تسجيل حضور يوم سابق لم يتم إغلاقه بالانصراف!</span>
                    <span>يرجى تقديم طلب اعتماد انصراف وإرفاق الإثبات للمشرف لتكملة الساعات وينفك تجميد تسجيل اليوم.</span>
                  </div>
                </div>
                <button 
                  onClick={() => setShowForgotModal(true)}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-medium px-4 py-2 rounded-xl text-xs transition shadow-md shrink-0 flex items-center gap-1"
                >
                  <FileCheck size={16} /> تقديم طلب اعتماد انصراف
                </button>
              </div>
            )}

            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm flex flex-col md:flex-row justify-between items-center gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-800">تسجيل الحضور والانصراف (M-CheckIn)</h2>
                <p className="text-xs text-slate-500 mt-1">
                  {assignment ? `في مقر التدريب: ${orgName}` : 'لا يوجد تدريب مسجل لك حالياً'} — يلزم إكمال {REQUIRED_DAILY_HOURS} ساعات عمل يومية.
                  {assignment?.opportunity?.latitude != null && (
                    <span className="block mt-1 text-emerald-700">📍 يُقبل الحضور والانصراف من موقع التدريب فقط (ضمن {assignment.opportunity.radiusMeters} متر)، وسيطلب المتصفح إذن الموقع.</span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-3">
                {archived ? (
                  <span className="text-sm text-slate-600 bg-slate-50 border border-slate-200 px-4 py-3 rounded-xl font-medium">
                    انتهى التدريب — السجل للاطلاع فقط 🗄️
                  </span>
                ) : todayDone ? (
                  <span className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 px-4 py-3 rounded-xl font-medium">
                    تم تسجيل حضورك وانصرافك لهذا اليوم ✅
                  </span>
                ) : !todayCheckedIn ? (
                  <button 
                    onClick={handleCheckIn}
                    disabled={hasPendingForgotCheckout || busy || !assignment}
                    className={`font-medium px-6 py-3 rounded-xl text-sm transition flex items-center gap-2 shadow-lg ${
                      hasPendingForgotCheckout 
                        ? 'bg-slate-300 text-slate-500 cursor-not-allowed shadow-none' 
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20'
                    }`}
                  >
                    <LogIn size={18} /> {hasPendingForgotCheckout ? "مغلق (عالج النسيان أولاً)" : "تسجيل حضور اليوم"}
                  </button>
                ) : (
                  <button 
                    onClick={handleCheckOut}
                    disabled={busy}
                    className="bg-rose-600 hover:bg-rose-700 text-white font-medium px-6 py-3 rounded-xl text-sm transition flex items-center gap-2 shadow-lg shadow-rose-600/20"
                  >
                    <LogOut size={18} /> تسجيل انصراف (تم الحضور: {checkInTime})
                  </button>
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-6 border-b border-slate-100 flex justify-between items-center">
                <h3 className="font-bold text-slate-800 text-base">سجل الحضور والغياب والانصراف المعتمد</h3>
                <span className="text-xs text-slate-400">الحد الأدنى المطلوب: 6 ساعات / يوم</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-sm text-slate-600">
                  <thead className="bg-slate-50 text-slate-400 text-xs uppercase border-b border-slate-100">
                    <tr>
                      <th className="p-4">اليوم والتاريخ</th>
                      <th className="p-4">وقت الحضور</th>
                      <th className="p-4">وقت الانصراف</th>
                      <th className="p-4">الساعات المنجزة</th>
                      <th className="p-4">الحالة والتفاصيل</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendanceLog.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="p-4 font-semibold text-slate-800">{log.day} - {log.date}</td>
                        <td className="p-4 text-emerald-600 font-medium">{log.checkIn}</td>
                        <td className={`p-4 font-medium ${log.checkOut.includes('غير') ? 'text-amber-600' : 'text-rose-500'}`}>
                          {log.checkOut}
                        </td>
                        <td className="p-4">{log.hours}</td>
                        <td className="p-4">
                          <span className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                            log.status === 'حاضر' ? 'bg-emerald-50 text-emerald-600' : 
                            log.status === 'غائب' ? 'bg-rose-50 text-rose-600 border border-rose-200' :
                            log.status.includes('عذر') ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                            log.status === 'نسيان انصراف' ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-emerald-50 text-emerald-600'
                          }`}>
                            {log.status}
                          </span>

                          {/* زر تقديم عذر غياب لو الحالة غائب */}
                          {log.status === 'غائب' && (
                            <button 
                              onClick={() => handleExcuse(log)}
                              className="block text-[11px] text-emerald-600 font-bold underline mt-1 hover:text-emerald-800"
                            >
                              + تقديم عذر غياب
                            </button>
                          )}

                          <span className="block text-[11px] text-slate-400 mt-1">{log.note}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {showForgotModal && (
              <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
                <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-100">
                  <div className="flex items-center gap-3 text-amber-600 mb-4">
                    <FileCheck size={24} />
                    <h3 className="font-bold text-slate-800 text-base">تقديم طلب اعتماد انصراف نسياني</h3>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">
                    يرجى تحديد وقت الخروج التقديري وإرفاق سبب عدم التسجيل لرفعه للمشرف للاعتماد.
                  </p>
                  <form onSubmit={handleSendForgotCorrection} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">وقت الانصراف الفعلي/التقديري</label>
                      <input 
                        type="text" 
                        value={forgotOutTime}
                        onChange={(e) => setForgotOutTime(e.target.value)}
                        placeholder="مثال: 02:00 م"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">سبب نسيان الانصراف</label>
                      <textarea 
                        rows="2"
                        required
                        placeholder="اكتب التبرير للمشرف..."
                        value={forgotReason}
                        onChange={(e) => setForgotReason(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
                      ></textarea>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">إرفاق إثبات (سجل موقع GPS / صورة مهمة)</label>
                      <input 
                        type="file" 
                        accept="image/*,.pdf"
                        onChange={(e) => setForgotProof(e.target.files[0])}
                        className="w-full text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:bg-emerald-50 file:text-emerald-600 hover:file:bg-emerald-100"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button 
                        type="button" 
                        onClick={() => setShowForgotModal(false)}
                        className="px-4 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 rounded-xl"
                      >
                        إلغاء
                      </button>
                      <button 
                        type="submit" 
                        className="px-4 py-2 text-xs font-medium bg-amber-600 hover:bg-amber-700 text-white rounded-xl shadow-md"
                      >
                        إرسال للمشرف للاعتماد
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {showPermissionModal && (
              <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
                <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-100">
                  <div className="flex items-center gap-3 text-amber-600 mb-4">
                    <AlertTriangle size={24} />
                    <h3 className="font-bold text-slate-800 text-base">استئذان / انصراف مبكر</h3>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed mb-4">
                    لم تكتمل الـ 6 ساعات المحددة لهذا اليوم. إذا أردت الخروج الآن، يرجى تقديم طلب استئذان يرسل للمشرف للاعتماد.
                  </p>
                  <form onSubmit={handleSendPermission} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">سبب الخروج المبكر / الاستئذان</label>
                      <textarea 
                        rows="3"
                        required
                        placeholder="اكتب سبب الاستئذان..."
                        value={permissionReason}
                        onChange={(e) => setPermissionReason(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
                      ></textarea>
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                      <button 
                        type="button" 
                        onClick={() => setShowPermissionModal(false)}
                        className="px-4 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 rounded-xl"
                      >
                        إلغاء
                      </button>
                      <button 
                        type="submit" 
                        className="px-4 py-2 text-xs font-medium bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow-md"
                      >
                        إرسال الاستئذان للمشرف
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

          </div>
        )}

        {/* 4. التقارير الأسبوعية */}
        {activeTab === 'reports' && (
          <div className="space-y-8">
            <div className={`bg-white p-6 rounded-2xl border border-slate-100 shadow-sm ${archived ? 'hidden' : ''}`}>
              <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                <Send size={20} className="text-emerald-600" />
                تقديم تقرير
              </h2>
              <form onSubmit={handleAddReport} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">نوع التقرير</label>
                    <select
                      value={repType}
                      onChange={(e) => setRepType(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="WEEKLY">تقرير أسبوعي</option>
                      <option value="FINAL">التقرير النهائي</option>
                    </select>
                  </div>
                  {repType === 'WEEKLY' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">رقم الأسبوع</label>
                      <input
                        type="number"
                        min="1"
                        max="52"
                        placeholder="مثال: 7"
                        value={repWeek}
                        onChange={(e) => setRepWeek(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">ملف التقرير (Word أو PDF — اختياري، حتى 10 ميجابايت)</label>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={(e) => setRepFile(e.target.files[0] || null)}
                    className="w-full text-xs text-slate-500 file:ml-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {repType === 'WEEKLY' ? 'تفاصيل المهام والإنجازات الأسبوعية' : 'ملخص التدريب والإنجازات'}
                  </label>
                  <textarea 
                    rows="3"
                    placeholder="اكتب بالتفصيل أهم المهام التي قمت بها خلال هذا الأسبوع..."
                    value={repContent}
                    onChange={(e) => setRepContent(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-500"
                  ></textarea>
                </div>
                <button type="submit" disabled={busy} className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-medium px-6 py-2.5 rounded-xl text-sm transition shadow-lg shadow-emerald-500/20">
                  إرسال التقرير للمشرف
                </button>
              </form>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
              <h3 className="font-bold text-slate-800 text-base mb-4">التقارير المرفوعة سابقاً (اضغط لقراءة التفاصيل)</h3>
              <div className="space-y-3">
                {reports.length === 0 && (
                  <p className="text-xs text-slate-400">لا توجد تقارير مرفوعة بعد.</p>
                )}
                {reports.map((r) => (
                  <div 
                    key={r.id} 
                    onClick={() => openReport(r)}
                    className="p-4 bg-slate-50 hover:bg-emerald-50/50 border border-slate-100 hover:border-emerald-200 rounded-xl flex justify-between items-center cursor-pointer transition group"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-slate-800 text-sm group-hover:text-emerald-600 transition">{r.week}</h4>
                        <span className="text-[10px] bg-white border border-slate-200 text-slate-500 px-2 py-0.5 rounded-md flex items-center gap-1">
                          <Eye size={12} /> معاينة التقرير
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">تاريخ التسليم: {r.date} — {r.notes}</p>
                    </div>
                    <span className={`px-3 py-1 rounded-lg text-xs font-semibold ${r.status === 'مقبول' ? 'bg-emerald-50 text-emerald-600' : r.status === 'مرفوض' ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'}`}>
                      {r.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {providerReports.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
                <h3 className="font-bold text-slate-800 text-base mb-4">من جهة التدريب</h3>
                <div className="space-y-3">
                  {providerReports.map((r) => (
                    <div
                      key={r.id}
                      className={`p-4 rounded-xl border ${r.type === 'ABSENCE_WARNING' ? 'bg-rose-50/60 border-rose-100' : 'bg-slate-50 border-slate-100'}`}
                    >
                      <div className="flex justify-between items-center mb-1">
                        <h4 className="font-bold text-slate-800 text-sm">{r.title}</h4>
                        <span className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${r.type === 'ABSENCE_WARNING' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
                          {PROVIDER_REPORT_AR[r.type]}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">{r.content}</p>
                      <p className="text-[11px] text-slate-400 mt-2">{r.createdAt.slice(0, 10)}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedReport && (
              <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setSelectedReport(null)}>
                <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-100 space-y-4" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">
                      <FileText className="text-emerald-600" size={20} />
                      تفاصيل {selectedReport.week}
                    </h3>
                    <button onClick={() => setSelectedReport(null)} className="text-slate-400 hover:text-slate-600 p-1">
                      <X size={20} />
                    </button>
                  </div>
                  
                  <div className="space-y-3 text-xs text-slate-600">
                    <div className="flex justify-between bg-slate-50 p-3 rounded-xl">
                      <span>تاريخ التسليم: <strong className="text-slate-800">{selectedReport.date}</strong></span>
                      <span>حالة التقرير: <strong className="text-emerald-600">{selectedReport.status}</strong></span>
                    </div>

                    <div>
                      <span className="font-bold text-slate-700 block mb-1">محتوى التقرير:</span>
                      {selectedReport.rawStatus === 'APPROVED' ? (
                        <p className="bg-slate-50 p-4 rounded-xl leading-relaxed text-slate-700 font-normal whitespace-pre-line">
                          {selectedReport.content}
                        </p>
                      ) : (
                        // not approved yet: the student can still edit it (a rejected report goes back for review)
                        <textarea
                          rows="5"
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          className="w-full bg-slate-50 p-4 rounded-xl leading-relaxed text-slate-700 border border-slate-200 focus:outline-none focus:border-emerald-500"
                        />
                      )}
                    </div>

                    {selectedReport.attachment && (
                      <button
                        onClick={() => downloadFile(selectedReport.attachment)}
                        className="w-full flex items-center justify-between bg-emerald-50 hover:bg-emerald-100 border border-emerald-100 p-3 rounded-xl transition"
                      >
                        <span className="flex items-center gap-2 text-emerald-800 font-medium">
                          <FileText size={16} /> {selectedReport.attachment.originalName}
                        </span>
                        <span className="text-emerald-700 font-semibold">تحميل</span>
                      </button>
                    )}

                    <div className="border-t border-slate-100 pt-3">
                      <span className="font-bold text-slate-700 block mb-1">ملاحظات واعتماد المشرف:</span>
                      <p className={`font-medium p-2.5 rounded-xl border ${
                        selectedReport.rawStatus === 'REJECTED'
                          ? 'text-rose-700 bg-rose-50 border-rose-100'
                          : 'text-emerald-700 bg-emerald-50 border-emerald-100'
                      }`}>
                        {selectedReport.notes}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end gap-2">
                    {selectedReport.rawStatus !== 'APPROVED' && !archived && (
                      <button
                        onClick={handleResubmit}
                        disabled={busy || !editContent.trim() || editContent.trim() === (selectedReport.content || '').trim()}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium px-5 py-2 rounded-xl transition"
                      >
                        {selectedReport.rawStatus === 'REJECTED' ? 'إعادة الإرسال للمشرف' : 'حفظ التعديل'}
                      </button>
                    )}
                    <button 
                      onClick={() => setSelectedReport(null)}
                      className="bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium px-5 py-2 rounded-xl transition"
                    >
                      إغلاق المعاينة
                    </button>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}

        {activeTab === 'tasks' && (
          <TasksTab tasks={tasks} hasAssignment={Boolean(assignment)} readOnly={archived} onChange={() => refreshTasks(assignment.id)} />
        )}

        {/* 6. فرص التدريب وطلباتي */}
        {activeTab === 'opportunities' && (
          <div className="space-y-8">
            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <Briefcase size={20} className="text-emerald-600" />
                  طلباتي ({applications.length})
                </h2>
                <button
                  onClick={loadAll}
                  className="text-xs font-semibold text-emerald-600 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition"
                >
                  تحديث
                </button>
              </div>
              {applications.length === 0 ? (
                <p className="text-xs text-slate-400">لم تقدم على أي فرصة تدريبية بعد.</p>
              ) : (
                <div className="space-y-3">
                  {applications.map((a) => {
                    const st = APPLICATION_STATUS[a.status] || { label: a.status, cls: 'bg-slate-50 text-slate-600' };
                    return (
                      <div key={a.id} className="p-4 bg-slate-50 border border-slate-100 rounded-xl flex justify-between items-center">
                        <div>
                          <h4 className="font-bold text-slate-800 text-sm">{a.opportunity?.title}</h4>
                          <p className="text-xs text-slate-400 mt-1">
                            {a.opportunity?.organization?.name} — تاريخ التقديم: {a.createdAt.slice(0, 10)}
                          </p>
                        </div>
                        <span className={`px-3 py-1 rounded-lg text-xs font-semibold ${st.cls}`}>{st.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <h2 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                <Building2 size={20} className="text-emerald-600" />
                الفرص التدريبية المتاحة ({opportunities.length})
              </h2>
              {opportunities.length === 0 && (
                <p className="text-xs text-slate-400">لا توجد فرص تدريبية مفتوحة حالياً.</p>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {opportunities.map((o) => {
                  const today = new Date().toISOString().slice(0, 10);
                  const deadlinePassed = o.deadline && o.deadline.slice(0, 10) < today;
                  const full = o.seatsAvailable === 0;
                  const applied = appliedIds.has(o.id);
                  const hasActiveTraining = assignment?.status === 'ACTIVE';
                  const blocked = applied || deadlinePassed || full || hasActiveTraining || archived || acceptedSomewhere;
                  const label = applied ? 'تم التقديم ✅'
                    : archived ? 'أنهيت تدريبك'
                    : hasActiveTraining ? 'لديك تدريب جارٍ'
                    : acceptedSomewhere ? 'تم قبولك في فرصة'
                    : deadlinePassed ? 'انتهى موعد التقديم'
                    : full ? 'اكتملت المقاعد'
                    : 'تقديم طلب';
                  return (
                    <div key={o.id} className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col justify-between">
                      <div>
                        <div className="flex justify-between items-start mb-2 gap-2">
                          <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg">
                            {o.organization?.name}
                          </span>
                          <span className="text-xs text-slate-400 whitespace-nowrap">
                            {OPP_TYPE_AR[o.type] || ''} — المقاعد الشاغرة: {o.seatsAvailable ?? o.seats} / {o.seats}
                          </span>
                        </div>
                        <h3 className="font-bold text-slate-800 text-base mb-2">{o.title}</h3>
                        <p className="text-slate-500 text-xs leading-relaxed">{o.description}</p>
                        <ul className="text-[11px] text-slate-500 mt-3 space-y-1">
                          <li>🗓️ من {o.startDate.slice(0, 10)} إلى {o.endDate.slice(0, 10)}</li>
                          {o.deadline && (
                            <li className={deadlinePassed ? 'text-rose-500' : ''}>⏰ آخر موعد للتقديم: {o.deadline.slice(0, 10)}</li>
                          )}
                          {o.location && <li>📍 {o.location}</li>}
                          {o.target && <li>👥 الفئة المستهدفة: {o.target}</li>}
                          {o.requirements && <li>📋 المتطلبات: {o.requirements}</li>}
                        </ul>
                      </div>
                      <button
                        onClick={() => handleApply(o.id)}
                        disabled={busy || blocked}
                        className={`mt-4 font-medium px-5 py-2.5 rounded-xl text-sm transition ${
                          blocked
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-500/20'
                        }`}
                      >
                        {label}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 7. مركز الإشعارات (من الـ backend) */}
        {activeTab === 'notifications' && (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-4">
            <div className="flex justify-between items-center mb-2">
              <h2 className="text-lg font-bold text-slate-800">مركز الإشعارات والتنبيهات الواردة</h2>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400">غير المقروءة: {unreadCount}</span>
                {unreadCount > 0 && (
                  <button onClick={handleMarkAllRead} className="text-xs text-emerald-600 font-semibold underline">
                    تعليم الكل كمقروء
                  </button>
                )}
              </div>
            </div>

            {notifications.length === 0 && (
              <p className="text-xs text-slate-400">لا توجد إشعارات حالياً.</p>
            )}

            {notifications.map((n) => (
              <div
                key={n.id}
                onClick={() => handleOpenNotification(n)}
                className={`p-4 border rounded-xl flex items-start gap-3 cursor-pointer transition ${
                  n.isRead
                    ? 'bg-slate-50 border-slate-100 hover:bg-slate-100'
                    : 'bg-emerald-50/50 border-emerald-100 hover:bg-emerald-100/60'
                }`}
              >
                <span className="text-lg mt-0.5">{n.isRead ? '🔔' : '📌'}</span>
                <div className="flex-1">
                  <p className={`text-sm ${n.isRead ? 'text-slate-600' : 'font-bold text-slate-800'}`}>{notificationText(n.message)}</p>
                  <span className="text-[10px] text-slate-400 mt-2 block">{timeAgo(n.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'notes' && <NotesTab assignment={assignment} />}

        {activeTab === 'messages' && <MessagesTab supervisor={academicSupervisorUser} onRead={onMessagesRead} />}

        {activeTab === 'profile' && <ProfileTab onNameChange={onNameChange} />}

        {/* خطاب التدريب */}
        {letter && (
          <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setLetter(null)}>
            <div id="letter-print" className="bg-white rounded-2xl p-8 max-w-xl w-full shadow-2xl border border-slate-100 space-y-4" onClick={(e) => e.stopPropagation()}>
              <div className="text-center border-b border-slate-100 pb-3">
                <h3 className="font-bold text-slate-800 text-lg">{letter.title}</h3>
                <p className="text-xs text-slate-500 mt-1">{letter.university}</p>
                <p className="text-xs text-slate-400">تاريخ الإصدار: {letter.issuedDate}</p>
              </div>
              <p className="text-sm text-slate-700">إلى: <strong>{letter.companyName}</strong></p>
              <p className="text-sm text-slate-700 leading-loose">{letter.content}</p>
              <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl text-xs text-slate-600">
                <div><span className="text-slate-400 block mb-0.5">الطالب</span><strong>{letter.studentName}</strong></div>
                <div><span className="text-slate-400 block mb-0.5">الرقم الجامعي</span><strong>{letter.universityId}</strong></div>
                <div><span className="text-slate-400 block mb-0.5">الفرصة التدريبية</span><strong>{letter.trainingTitle}</strong></div>
                <div><span className="text-slate-400 block mb-0.5">فترة التدريب</span><strong>{letter.startDate} → {letter.endDate}</strong></div>
              </div>
              <div className="no-print pt-2 flex justify-end gap-2">
                <button onClick={() => window.print()} className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-5 py-2 rounded-xl transition flex items-center gap-1">
                  <Printer size={14} /> طباعة
                </button>
                <button onClick={() => setLetter(null)} className="bg-slate-800 hover:bg-slate-900 text-white text-xs font-medium px-5 py-2 rounded-xl transition">
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        )}

        </div>
      </main>
    </div>
  );
}