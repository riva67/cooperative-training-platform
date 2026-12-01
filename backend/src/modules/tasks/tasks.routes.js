const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../../config/prisma');
const HttpError = require('../../utils/httpError');
const asyncHandler = require('../../utils/asyncHandler');
const { validate } = require('../../middleware/validate');
const { authenticate } = require('../../middleware/auth');
const { requireRole } = require('../../middleware/roles');
const { assignmentAccessWhere, getAccessibleAssignment, assertTrainingOpen } = require('../../utils/access');
const { logAction } = require('../../utils/audit');
const { notify } = require('../../utils/notify');

/**
 * TRAINING TASKS
 *   The training provider (ORG_SUPERVISOR) or the academic supervisor gives the trainee a task;
 *   the trainee moves it TODO -> IN_PROGRESS -> DONE (with an optional note); the author is notified when it is done.
 */
const ASSIGNERS = ['ORG_SUPERVISOR', 'ACADEMIC_SUPERVISOR'];
const statusEnum = z.enum(['TODO', 'IN_PROGRESS', 'DONE']);
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const toDate = (s) => (s ? new Date(`${s}T00:00:00.000Z`) : s);

const createSchema = z.object({
  assignmentId: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional(),
  dueDate: ymd.optional(),
});
const editSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(5000).nullable(),
    dueDate: ymd.nullable(),
  })
  .partial()
  .refine((d) => Object.keys(d).length > 0, { message: 'Send at least one field to change' });
const statusSchema = z.object({
  status: statusEnum,
  studentNote: z.string().trim().max(2000).optional(),
});
const listQuerySchema = z.object({
  assignmentId: z.coerce.number().int().positive().optional(),
  status: statusEnum.optional(),
});

const taskInclude = { createdBy: { select: { id: true, name: true, role: true } } };

router.param('id', (req, res, next, value) => {
  if (!/^\d+$/.test(value)) return next(new HttpError(400, 'Invalid id'));
  next();
});

async function loadTask(id) {
  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) throw new HttpError(404, 'Task not found');
  return task;
}

// POST /tasks  -> ORG_SUPERVISOR / ACADEMIC_SUPERVISOR of an ACTIVE assignment
router.post(
  '/tasks',
  authenticate,
  requireRole(...ASSIGNERS),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const { assignmentId, title, description, dueDate } = req.body;
    const assignment = await getAccessibleAssignment(req.user, assignmentId, {
      include: { student: true },
      roles: ASSIGNERS,
    });
    if (assignment.status !== 'ACTIVE') throw new HttpError(400, 'Tasks can only be added to an active training');

    const task = await prisma.task.create({
      data: { assignmentId: assignment.id, title, description, dueDate: toDate(dueDate), createdById: req.user.id },
      include: taskInclude,
    });

    await logAction(req.user.id, 'TASK_CREATED', 'Task', task.id);
    await notify(assignment.student.userId, `مهمة جديدة من ${req.user.name}: ${title}`);
    res.status(201).json(task);
  })
);

// GET /tasks?assignmentId=&status=  -> scoped like assignments (student: own; supervisors: their trainees)
router.get(
  '/tasks',
  authenticate,
  validate(listQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { assignmentId, status } = req.query;
    const items = await prisma.task.findMany({
      where: {
        assignment: assignmentAccessWhere(req.user),
        ...(assignmentId && { assignmentId }),
        ...(status && { status }),
      },
      include: taskInclude,
      orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }],
    });
    res.json({ items });
  })
);

// PATCH /tasks/:id  -> the author edits the title / description / due date
router.patch(
  '/tasks/:id',
  authenticate,
  requireRole(...ASSIGNERS),
  validate(editSchema),
  asyncHandler(async (req, res) => {
    const task = await loadTask(Number(req.params.id));
    if (req.user.role !== 'ADMIN' && task.createdById !== req.user.id) throw new HttpError(403, 'Only the author can edit this task');
    assertTrainingOpen(req.user, await prisma.trainingAssignment.findUnique({ where: { id: task.assignmentId } }));
    const { dueDate, ...rest } = req.body;
    const updated = await prisma.task.update({
      where: { id: task.id },
      data: { ...rest, ...(dueDate !== undefined && { dueDate: toDate(dueDate) }) },
      include: taskInclude,
    });
    await logAction(req.user.id, 'TASK_EDITED', 'Task', task.id);
    res.json(updated);
  })
);

// PATCH /tasks/:id/status  -> the trainee updates progress
router.patch(
  '/tasks/:id/status',
  authenticate,
  requireRole('STUDENT'),
  validate(statusSchema),
  asyncHandler(async (req, res) => {
    const task = await loadTask(Number(req.params.id));
    const assignment = await getAccessibleAssignment(req.user, task.assignmentId, { roles: ['STUDENT'] });
    assertTrainingOpen(req.user, assignment);

    const { status, studentNote } = req.body;
    const updated = await prisma.task.update({
      where: { id: task.id },
      data: {
        status,
        ...(studentNote !== undefined && { studentNote }),
        completedAt: status === 'DONE' ? task.completedAt || new Date() : null,
      },
      include: taskInclude,
    });

    await logAction(req.user.id, `TASK_${status}`, 'Task', task.id);
    if (status === 'DONE' && task.status !== 'DONE') {
      await notify(task.createdById, `أنجز ${req.user.name} المهمة: ${task.title}`);
    }
    res.json(updated);
  })
);

// DELETE /tasks/:id  -> the author (or admin)
router.delete(
  '/tasks/:id',
  authenticate,
  requireRole(...ASSIGNERS),
  asyncHandler(async (req, res) => {
    const task = await loadTask(Number(req.params.id));
    if (req.user.role !== 'ADMIN' && task.createdById !== req.user.id) throw new HttpError(403, 'Only the author can delete this task');
    assertTrainingOpen(req.user, await prisma.trainingAssignment.findUnique({ where: { id: task.assignmentId } }));
    await prisma.task.delete({ where: { id: task.id } });
    await logAction(req.user.id, 'TASK_DELETED', 'Task', task.id);
    res.status(204).end();
  })
);

module.exports = router;
