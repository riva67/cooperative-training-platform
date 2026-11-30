const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../../config/prisma');
const HttpError = require('../../utils/httpError');
const asyncHandler = require('../../utils/asyncHandler');
const { validate } = require('../../middleware/validate');
const { authenticate } = require('../../middleware/auth');
const { requireRole } = require('../../middleware/roles');
const { assignmentAccessWhere, getAccessibleAssignment } = require('../../utils/access');
const { logAction } = require('../../utils/audit');
const { todayDate } = require('../../utils/dates');

/**
 * DOCUMENTED ACTIVITIES (توثيق الأنشطة)
 *   The trainee records work done during the training, optionally with a photo
 *   (upload it first with POST /attachments, PNG or JPG). Supervisors of the assignment can see them.
 */
const IMAGE_TYPES = ['image/png', 'image/jpeg'];

const createSchema = z.object({
  assignmentId: z.number().int().positive(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(), // default: today
  imageId: z.number().int().positive().optional(),
});
const listQuerySchema = z.object({ assignmentId: z.coerce.number().int().positive().optional() });

const activityInclude = {
  image: { select: { id: true, originalName: true, mimeType: true, size: true } },
  submittedBy: { select: { id: true, name: true } },
};

router.param('id', (req, res, next, value) => {
  if (!/^\d+$/.test(value)) return next(new HttpError(400, 'Invalid id'));
  next();
});

// POST /activities  -> STUDENT, on their own (not cancelled) assignment
router.post(
  '/activities',
  authenticate,
  requireRole('STUDENT'),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const { assignmentId, title, description, date, imageId } = req.body;
    const assignment = await getAccessibleAssignment(req.user, assignmentId, { roles: ['STUDENT'] });
    if (assignment.status === 'CANCELLED') throw new HttpError(400, 'This assignment was cancelled');

    const day = date ? new Date(`${date}T00:00:00.000Z`) : todayDate();
    if (day > todayDate()) throw new HttpError(400, 'The activity date cannot be in the future');

    if (imageId) {
      const att = await prisma.attachment.findUnique({ where: { id: imageId } });
      if (!att) throw new HttpError(404, 'Attachment not found');
      if (att.uploadedById !== req.user.id) throw new HttpError(403, 'You can only attach files you uploaded');
      if (!IMAGE_TYPES.includes(att.mimeType)) throw new HttpError(400, 'The activity photo must be PNG or JPG');
    }

    const activity = await prisma.activity.create({
      data: { assignmentId: assignment.id, title, description, date: day, imageId, submittedById: req.user.id },
      include: activityInclude,
    });
    await logAction(req.user.id, 'ACTIVITY_ADDED', 'Activity', activity.id);
    res.status(201).json(activity);
  })
);

// GET /activities?assignmentId=  -> scoped like assignments, newest first
router.get(
  '/activities',
  authenticate,
  validate(listQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { assignmentId } = req.query;
    const items = await prisma.activity.findMany({
      where: { assignment: assignmentAccessWhere(req.user), ...(assignmentId && { assignmentId }) },
      include: activityInclude,
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
    });
    res.json({ items });
  })
);

// DELETE /activities/:id  -> the trainee who added it (or admin)
router.delete(
  '/activities/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const activity = await prisma.activity.findUnique({ where: { id: Number(req.params.id) } });
    if (!activity) throw new HttpError(404, 'Activity not found');
    if (req.user.role !== 'ADMIN' && activity.submittedById !== req.user.id) {
      throw new HttpError(403, 'Only the trainee who added this activity can delete it');
    }
    await getAccessibleAssignment(req.user, activity.assignmentId);
    await prisma.activity.delete({ where: { id: activity.id } });
    await logAction(req.user.id, 'ACTIVITY_DELETED', 'Activity', activity.id);
    res.status(204).end();
  })
);

module.exports = router;
