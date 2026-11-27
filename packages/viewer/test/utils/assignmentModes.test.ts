import { describe, expect, it } from 'vitest';

import { assignmentModes } from '../../src/utils/assignmentModes';

describe('assignmentModes', () => {
  it('opens a practice assignment read-only, with no pens', () => {
    expect(assignmentModes({ task: 'practice' }, 'IN_PROGRESS', false)).toEqual({
      isMarkupTask: false,
      isPracticeOnly: true,
    });
  });

  it('gives a mark-up assignment the review pens only while the work is open', () => {
    expect(assignmentModes({ task: 'markup' }, 'IN_PROGRESS', false)).toEqual({
      isMarkupTask: true,
      isPracticeOnly: true,
    });
    expect(assignmentModes({ task: 'markup' }, 'SUBMITTED', false).isMarkupTask).toBe(false);
  });

  it('leaves a writing task, and an assignment without settings, editable', () => {
    expect(assignmentModes({ task: 'write' }, 'IN_PROGRESS', false)).toEqual({
      isMarkupTask: false,
      isPracticeOnly: false,
    });
    expect(assignmentModes(undefined, undefined, false).isPracticeOnly).toBe(false);
  });

  it('lets the teacher reviewing it work as a reviewer, whatever the task', () => {
    expect(assignmentModes({ task: 'markup' }, 'IN_PROGRESS', true)).toEqual({
      isMarkupTask: false,
      isPracticeOnly: false,
    });
  });
});
