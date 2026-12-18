import {
  BookA,
  CalendarDays,
  CircleHelp,
  Code,
  FlaskConical,
  Heart,
  GraduationCap,
  Brain,
  Lightbulb,
  Link2,
  ListChecks,
  type LucideIcon,
  Quote,
  Shapes,
  Sigma,
  Star,
  Target,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  User,
} from 'lucide-react';
import type { ColorMeaning, MarkIcon, NoteColor } from '@/lib/types';
import { NOTE_COLOR_LABELS } from './noteColors';

/** How each stored icon id looks, and the name it suggests for a colour. */
export const MARKS: Record<MarkIcon, { label: string; Icon: LucideIcon }> = {
  term: { label: 'Key term', Icon: BookA },
  important: { label: 'Important', Icon: Star },
  question: { label: 'Question', Icon: CircleHelp },
  idea: { label: 'Idea', Icon: Lightbulb },
  example: { label: 'Example', Icon: Shapes },
  'follow-up': { label: 'Follow up', Icon: ListChecks },
  caution: { label: 'Caution', Icon: TriangleAlert },
  agree: { label: 'Agree', Icon: ThumbsUp },
  disagree: { label: 'Disagree', Icon: ThumbsDown },
  quote: { label: 'Quote', Icon: Quote },
  formula: { label: 'Formula', Icon: Sigma },
  code: { label: 'Code', Icon: Code },
  evidence: { label: 'Evidence', Icon: FlaskConical },
  person: { label: 'Person', Icon: User },
  date: { label: 'Date', Icon: CalendarDays },
  connection: { label: 'Connection', Icon: Link2 },
  goal: { label: 'Main point', Icon: Target },
  memorise: { label: 'Memorise', Icon: Brain },
  exam: { label: 'Exam', Icon: GraduationCap },
  favourite: { label: 'Favourite', Icon: Heart },
};

/** The reader's name for a colour's meaning, falling back to the icon's; undefined when it has none. */
export function meaningName(meaning: ColorMeaning | undefined): string | undefined {
  return meaning?.name?.trim() || (meaning?.icon ? MARKS[meaning.icon].label : undefined);
}

/** "Amber", or "Amber, Key term": how a colour is announced. */
export function colorLabel(color: NoteColor, meaning: ColorMeaning | undefined): string {
  const name = meaningName(meaning);
  return name ? `${NOTE_COLOR_LABELS[color]}, ${name}` : NOTE_COLOR_LABELS[color];
}

/** Offered first, with their names shown; the rest sit in the grid below. */
export const COMMON_MARKS: readonly MarkIcon[] = [
  'term',
  'important',
  'question',
  'idea',
  'example',
  'follow-up',
];
