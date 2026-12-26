import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentSession, Roles } from '../common/decorators/auth.decorators';
import type { AppRequest } from '../common/http/request-context';
import { PrismaService } from '../prisma/prisma.service';

type Session = NonNullable<AppRequest['session']>;
const CAP = 200;

/**
 * Admin console sidebar badges (owner, 19–20 Nov): the items waiting in each section, as ids, so the console can show
 * an unread-style number per section that drops as the admin opens items and disappears once all are seen
 * (seen state is kept per admin in the browser). Notifications use the server's own read state.
 */
@ApiTags('admin: dashboard')
@Controller('admin')
@Roles('admin')
export class AdminNavCountsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('nav-counts')
  async counts(@CurrentSession() s: Session) {
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
    const take = CAP;
    const [enquiries, paidPlan, ctf, courses, blogs, finance, notifications] = await Promise.all([
      this.prisma.publicSubmission.findMany({
        where: { status: 'new' },
        select: { id: true },
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.publicSubmission.findMany({
        where: { type: 'course_enrolment', status: { in: ['new', 'reviewing', 'assigned', 'in_progress'] } },
        select: { id: true },
        take,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.ctfRegistration.findMany({ where: { status: 'registered' }, select: { id: true }, take }),
      this.prisma.courseChangeRequest.findMany({ where: { status: 'pending' }, select: { id: true }, take }),
      this.prisma.blog.findMany({ where: { status: 'in_review' }, select: { id: true }, take }),
      this.prisma.order.findMany({
        where: { approval: 'awaiting_approval', status: 'paid' },
        select: { id: true },
        take,
      }),
      this.prisma.notification.count({ where: { userId: s.userId, readAt: null } }),
    ]);
    return {
      ids: {
        enquiries: ids(enquiries),
        students: ids(paidPlan),
        ctf: ids(ctf),
        courses: ids(courses),
        blogs: ids(blogs),
        finance: ids(finance),
      },
      unread: { notifications },
    };
  }
}
