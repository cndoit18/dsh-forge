import { z } from 'zod'

/** The four Eisenhower quadrants, in display order. */
export const QUADRANTS = ['q1', 'q2', 'q3', 'q4']

/** One planned todo or completed work record. */
export const taskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  note: z.string(),
  quadrant: z.enum(['q1', 'q2', 'q3', 'q4']).optional(),
  status: z.enum(['open', 'done']),
  origin: z.enum(['planned', 'retro']),
  createdAt: z.number(),
  updatedAt: z.number(),
  completedAt: z.number().optional(),
  completionNote: z.string(),
}).strict()

/** Domain declaration opened through ctx.storageDomain. */
export const worklogDomain = {
  name: 'worklog',
  version: 1,
  tables: {
    tasks: { valueSchema: taskSchema },
  },
}
