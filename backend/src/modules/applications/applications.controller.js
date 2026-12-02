const prisma = require('../../config/prisma');
const HttpError = require('../../utils/httpError');
const asyncHandler = require('../../utils/asyncHandler');
const { getStudentProfile, getOrgSupervisorProfile, userIdsByRole } = require('../../utils/profiles');
const { logAction } = require('../../utils/audit');
const { notify } = require('../../utils/notify');
const { todayDate, dateOnly } = require('../../utils/dates');
const { seatsTaken, closeIfFull } = require('../../utils/seats');

const userSelect = { id: true, name: true, email: true };
const appInclude = {
  student: { include: { user: { select: userSelect }, academicSupervisor: { select: { userId: true } } } },
  opportunity: { include: { organization: true } },
};

// Which applications may this user see?
//  STUDENT -> own | ORG_SUPERVISOR -> to their organization
//  ACADEMIC_SUPERVISOR -> of the students the administrator assigned to them | ADMIN -> all
async function applicationScope(user) {
  switch (user.role) {
    case 'STUDENT': return { student: { userId: user.id } };
    case 'ORG_SUPERVISOR': {
      const p = await getOrgSupervisorProfile(user);
      return { opportunity: { organizationId: p.organizationId } };
    }
    case 'ACADEMIC_SUPERVISOR': return { student: { academicSupervisor: { userId: user.id } } };
    case 'ADMIN': return {};
    default: return { id: -1 };
  }
}

// Org-supervisor user ids of an organization
async function orgSupervisorUserIds(organizationId) {
  const list = await prisma.orgSupervisor.findMany({ where: { organizationId }, select: { userId: true } });
  return list.map((s) => s.userId);
}

// POST /applications  (STUDENT)
const createApplication = asyncHandler(async (req, res) => {
  if (req.user.role !== 'STUDENT') throw new HttpError(403, 'Only students can apply');
  const student = await getStudentProfile(req.user);
  const { opportunityId } = req.body;

  const opportunity = await prisma.trainingOpportunity.findUnique({
    where: { id: opportunityId },
    include: { organization: true },
  });
  if (!opportunity) throw new HttpError(404, 'Opportunity not found');
  if (opportunity.status !== 'OPEN') throw new HttpError(400, 'This opportunity is closed');
  if (opportunity.deadline && todayDate() > dateOnly(opportunity.deadline)) {
    throw new HttpError(400, 'The application deadline for this opportunity has passed');
  }

  if ((await seatsTaken(opportunityId)) >= opportunity.seats) throw new HttpError(400, 'All seats of this opportunity are taken');

  const active = await prisma.trainingAssignment.count({ where: { studentId: student.id, status: 'ACTIVE' } });
  if (active) throw new HttpError(400, 'You already have an active training assignment');
  // the training ended -> archive mode, no new applications
  const completed = await prisma.trainingAssignment.count({ where: { studentId: student.id, status: 'COMPLETED' } });
  if (completed) throw new HttpError(400, 'You have already completed your training', null, { code: 'ARCHIVED' });
  // accepted by a provider and waiting for the admin to approve the training (unless that training was cancelled)
  const accepted = await prisma.application.findMany({ where: { studentId: student.id, status: 'APPROVED' }, select: { opportunityId: true } });
  for (const a of accepted) {
    const cancelled = await prisma.trainingAssignment.count({
      where: { studentId: student.id, opportunityId: a.opportunityId, status: 'CANCELLED' },
    });
    if (!cancelled) throw new HttpError(400, 'You have already been accepted in a training opportunity');
  }

  const existing = await prisma.application.findUnique({
    where: { studentId_opportunityId: { studentId: student.id, opportunityId } },
  });
  if (existing) throw new HttpError(409, 'You have already applied to this opportunity');

  const created = await prisma.application.create({
    data: { studentId: student.id, opportunityId },
    include: appInclude,
  });

  await logAction(req.user.id, 'APPLICATION_CREATED', 'Application', created.id, { opportunityId });
  const orgUsers = await orgSupervisorUserIds(opportunity.organizationId);
  await Promise.all(orgUsers.map((uid) => notify(uid, `طلب تقديم جديد من ${req.user.name} على فرصة «${opportunity.title}»`)));
  // the student's own academic supervisor nominates; without one, the administrators are asked to assign one
  const supervisorUserId = created.student.academicSupervisor?.userId;
  if (supervisorUserId) {
    await notify(supervisorUserId, `قدّم الطالب ${req.user.name} على فرصة «${opportunity.title}» في ${opportunity.organization.name}، وطلبه بانتظار ترشيحك.`);
  } else {
    const admins = await userIdsByRole('ADMIN');
    await Promise.all(admins.map((uid) =>
      notify(uid, `قدّم الطالب ${req.user.name} على فرصة «${opportunity.title}» ولم يُسند له مشرف أكاديمي بعد. أسند له مشرفاً ليتم ترشيحه.`)
    ));
  }

  res.status(201).json(created);
});

// GET /applications
const listApplications = asyncHandler(async (req, res) => {
  const { status, opportunityId, page, limit } = req.query;
  const where = {
    ...(await applicationScope(req.user)),
    ...(status && { status }),
    ...(opportunityId && { opportunityId }),
  };

  const [items, total] = await Promise.all([
    prisma.application.findMany({
      where, include: appInclude, orderBy: { id: 'desc' },
      skip: (page - 1) * limit, take: limit,
    }),
    prisma.application.count({ where }),
  ]);

  res.json({ items, total, page, pages: Math.ceil(total / limit) });
});

// PATCH /applications/:id/status
//   PENDING -> NOMINATED  (ACADEMIC_SUPERVISOR)
//   NOMINATED -> APPROVED / REJECTED  (ORG_SUPERVISOR of that organization)
//   ADMIN can perform any step. APPROVED / REJECTED are final.
const updateStatus = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;

  const application = await prisma.application.findUnique({ where: { id }, include: appInclude });
  if (!application) throw new HttpError(404, 'Application not found');

  const current = application.status;
  const role = req.user.role;
  const isAdmin = role === 'ADMIN';

  if (current === 'APPROVED' || current === 'REJECTED') {
    throw new HttpError(400, `This application is already ${current} and cannot be changed`);
  }
  if (status === current) throw new HttpError(400, `Application is already ${current}`);

  if (status === 'NOMINATED') {
    if (!isAdmin && role !== 'ACADEMIC_SUPERVISOR') {
      throw new HttpError(403, 'Only an academic supervisor can nominate');
    }
    if (current !== 'PENDING') throw new HttpError(400, 'Only PENDING applications can be nominated');
    if (!isAdmin && application.student.academicSupervisor?.userId !== req.user.id) {
      throw new HttpError(403, 'You can only nominate students assigned to you');
    }
  } else {
    // APPROVED or REJECTED
    if (!isAdmin) {
      if (role !== 'ORG_SUPERVISOR') throw new HttpError(403, 'Only the training organization can approve or reject');
      const profile = await getOrgSupervisorProfile(req.user);
      if (profile.organizationId !== application.opportunity.organizationId) {
        throw new HttpError(403, 'This application belongs to another organization');
      }
      if (current !== 'NOMINATED') {
        throw new HttpError(400, 'The student must be nominated by the academic supervisor first');
      }
    }
  }

  if (status !== 'REJECTED' && application.opportunity.status !== 'OPEN') {
    throw new HttpError(400, 'This opportunity is closed');
  }
  if (status === 'APPROVED') {
    if ((await seatsTaken(application.opportunityId)) >= application.opportunity.seats) {
      throw new HttpError(409, 'All seats of this opportunity are taken. Increase the seats or reject the application');
    }
  }

  // A student is accepted at one place only: approving closes the student's other open applications,
  // so another organization cannot accept them too and keep a seat another student could use.
  const { updated, closed } = await prisma.$transaction(async (tx) => {
    const updated = await tx.application.update({ where: { id }, data: { status }, include: appInclude });
    let closed = [];
    if (status === 'APPROVED') {
      closed = await tx.application.findMany({
        where: { studentId: application.studentId, id: { not: id }, status: { in: ['PENDING', 'NOMINATED'] } },
        include: { opportunity: true },
      });
      if (closed.length) {
        await tx.application.updateMany({ where: { id: { in: closed.map((c) => c.id) } }, data: { status: 'REJECTED' } });
      }
    }
    return { updated, closed };
  });

  await logAction(req.user.id, `APPLICATION_${status}`, 'Application', id, { from: current });
  for (const c of closed) {
    await logAction(req.user.id, 'APPLICATION_REJECTED', 'Application', c.id, { from: c.status, reason: 'accepted elsewhere', acceptedApplicationId: id });
  }

  const title = application.opportunity.title;
  const orgName = application.opportunity.organization.name;
  const studentName = application.student.user.name;
  const messages = {
    NOMINATED: `رشّحك المشرف الأكاديمي لفرصة «${title}» في ${orgName}. بانتظار قرار جهة التدريب.`,
    APPROVED: `مبروك! تم قبول طلبك لفرصة «${title}» في ${orgName}.`,
    REJECTED: `تم رفض طلبك لفرصة «${title}» في ${orgName}.`,
  };
  await notify(application.student.userId, messages[status]);

  if (status === 'NOMINATED') {
    const orgUsers = await orgSupervisorUserIds(application.opportunity.organizationId);
    await Promise.all(orgUsers.map((uid) => notify(uid, `تم ترشيح الطالب ${studentName} لفرصة «${title}». الرجاء قبوله أو رفضه.`)));
  }
  if (status === 'APPROVED') {
    const admins = await userIdsByRole('ADMIN');
    await Promise.all(admins.map((uid) => notify(uid, `تم قبول الطالب ${studentName} في فرصة «${title}» لدى ${orgName}. اعتمد تدريبه.`)));
    if (closed.length) {
      await notify(
        application.student.userId,
        `أُغلقت طلباتك الأخرى (${closed.map((c) => `«${c.opportunity.title}»`).join('، ')}) لأنك قُبلت في فرصة «${title}».`
      );
      // organizations that had this student nominated are told the seat is free again
      for (const c of closed.filter((x) => x.status === 'NOMINATED')) {
        const orgUsers = await orgSupervisorUserIds(c.opportunity.organizationId);
        await Promise.all(orgUsers.map((uid) => notify(uid, `سُحب ترشيح الطالب ${studentName} لفرصة «${c.opportunity.title}» لأنه قُبل في جهة أخرى.`)));
      }
    }
  }

  // the last seat taken -> applications to this opportunity close automatically
  if (status === 'APPROVED') await closeIfFull(application.opportunityId, req.user.id);

  res.json(updated);
});

// GET /opportunities/:id/applicants  -> applicants sorted by GPA (highest first, no GPA last)
const getApplicantsForOpportunity = asyncHandler(async (req, res) => {
  const opportunityId = Number(req.params.id);
  const opportunity = await prisma.trainingOpportunity.findUnique({ where: { id: opportunityId } });
  if (!opportunity) throw new HttpError(404, 'Opportunity not found');

  if (req.user.role === 'ORG_SUPERVISOR') {
    const profile = await getOrgSupervisorProfile(req.user);
    if (profile.organizationId !== opportunity.organizationId) {
      throw new HttpError(403, 'This opportunity belongs to another organization');
    }
  }

  const where = {
    opportunityId,
    ...(req.query.status && { status: req.query.status }),
    // an academic supervisor sees only the students assigned to them
    ...(req.user.role === 'ACADEMIC_SUPERVISOR' && { student: { academicSupervisor: { userId: req.user.id } } }),
  };
  const items = await prisma.application.findMany({
    where,
    include: { student: { include: { user: { select: userSelect } } } },
  });

  items.sort((a, b) => (b.student.gpa ?? -1) - (a.student.gpa ?? -1));
  res.json({ opportunityId, count: items.length, items });
});

module.exports = { createApplication, listApplications, updateStatus, getApplicantsForOpportunity };