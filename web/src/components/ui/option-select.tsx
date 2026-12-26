'use client';

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const EMPTY = '__empty__';

export type SelectOption = { value: string; label: string };

export function OptionSelect({
  value,
  onValueChange,
  options,
  placeholder,
  className,
  id,
  disabled,
  'aria-label': ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  const items = [
    ...(placeholder ? [{ label: placeholder, value: null as string | null }] : []),
    ...options.map((option) => ({
      label: option.label,
      value: option.value === '' ? EMPTY : option.value,
    })),
  ];
  const selected = value === '' ? (placeholder ? null : EMPTY) : value;

  return (
    <Select
      items={items}
      value={selected}
      disabled={disabled}
      onValueChange={(next) => {
        if (next == null || next === EMPTY) onValueChange('');
        else onValueChange(String(next));
      }}
    >
      <SelectTrigger id={id} className={className ?? 'w-full'} aria-label={ariaLabel}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value ?? 'placeholder'} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
