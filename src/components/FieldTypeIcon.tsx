import { CalendarDays, ChevronDown, Hash, Paperclip, Type } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { FieldType } from '../types';

const ICONS: Record<FieldType, LucideIcon> = {
  text: Type,
  number: Hash,
  select: ChevronDown,
  date: CalendarDays,
  file: Paperclip,
};

interface FieldTypeIconProps {
  type: FieldType;
  size?: number;
  strokeWidth?: number;
}

export function FieldTypeIcon({ type, size = 18, strokeWidth = 2 }: FieldTypeIconProps) {
  const Icon = ICONS[type];
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}
