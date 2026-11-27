/**
 * What a student may do with their copy of an assignment, from the teacher's settings.
 *
 * A practice assignment is for playing, not editing: the copy stays as handed out, whatever
 * mode the host asks for. A mark-up assignment is read-only too, but while the work is in
 * progress the student writes on it with the review pens (text, handwritten notes,
 * highlights). The teacher reviewing either one (annotation mode) still marks it up.
 */
export function assignmentModes(
  settings: Record<string, unknown> | undefined,
  submissionStatus: string | undefined,
  isAnnotationMode: boolean,
): { isMarkupTask: boolean; isPracticeOnly: boolean } {
  const task = settings?.task;
  return {
    isMarkupTask: !isAnnotationMode && task === 'markup' && submissionStatus === 'IN_PROGRESS',
    isPracticeOnly:
      !isAnnotationMode && (task === 'practice' || task === 'markup' || task === 'sight_reading'),
  };
}
