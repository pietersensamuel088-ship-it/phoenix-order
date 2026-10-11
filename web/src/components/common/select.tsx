import React, { useMemo, useState } from 'react';
import { LuCheck } from 'react-icons/lu';
import { Box, Group, MultiSelect as MantineMultiSelect, Select as MantineSelect, Text } from '@mantine/core';

// Searchable single and multi selects on top of Mantine's Combobox, with option hints and colour dots.
export type Option = { value: string; label: string; hint?: string; color?: string };

const Dot = ({ color }: { color?: string }) => color ? <Box component="span" w={10} h={10} style={{ borderRadius: '50%', background: color, flex: '0 0 auto' }} /> : null;

function renderOption(byValue: Map<string, Option>) {
  return ({ option, checked }: { option: { value: string; label: string }; checked?: boolean }) => {
    const full = byValue.get(option.value);
    return <Group gap="xs" wrap="nowrap" w="100%">
      {checked !== undefined && <Box component="span" w={14} c="ember" style={{ display: 'inline-flex' }}>{checked && <LuCheck />}</Box>}
      <Dot color={full?.color} />
      <Text size="sm" flex={1} truncate>{option.label}</Text>
      {full?.hint && <Text size="xs" c="dimmed" truncate>{full.hint}</Text>}
    </Group>;
  };
}

/** Lowercased label + hint search, so hints like "@username" are searchable too. */
export const matches = (option: Option, query: string) => `${option.label} ${option.hint || ''}`.toLowerCase().includes(query.trim().toLowerCase());

type SelectProps = {
  options: Option[]; value: string; onChange: (value: string) => void;
  label?: React.ReactNode; description?: React.ReactNode; placeholder?: string; required?: boolean; autoFocus?: boolean; disabled?: boolean;
  onOpen?: () => void; searchPlaceholder?: string; allowCustom?: boolean; className?: string; w?: number | string; 'aria-label'?: string;
};

export function Select({ options, value, onChange, label, description, placeholder = 'Select…', required, autoFocus, disabled, onOpen, searchPlaceholder, allowCustom = false, className, w, ...rest }: SelectProps) {
  const [search, setSearch] = useState('');
  const typed = search.trim();
  const data = useMemo(() => {
    const list = options.map(o => ({ value: o.value, label: o.label }));
    // allowCustom: keep a typed value that isn't an option (e.g. a member who already left).
    if (allowCustom && value && !options.some(o => o.value === value)) list.unshift({ value, label: value });
    if (allowCustom && typed && !list.some(o => o.label.toLowerCase() === typed.toLowerCase())) list.unshift({ value: typed, label: typed });
    return list;
  }, [options, allowCustom, value, typed]);
  const byValue = useMemo(() => new Map(options.map(o => [o.value, o])), [options]);
  const selected = byValue.get(value);
  return <MantineSelect
    className={className} w={w} label={label} description={description} required={required} autoFocus={autoFocus} disabled={disabled} aria-label={rest['aria-label']}
    data={data} value={value || null} onChange={next => { onChange(next ?? ''); setSearch(''); }}
    searchable searchValue={search || undefined} onSearchChange={allowCustom ? setSearch : undefined}
    filter={({ options: list, search: q }) => (list as { value: string; label: string }[]).filter(o => (allowCustom && o.value === typed) || matches(byValue.get(o.value) || o, q))}
    placeholder={placeholder} nothingFoundMessage="No matches" allowDeselect={false}
    leftSection={selected?.color ? <Dot color={selected.color} /> : undefined}
    onDropdownOpen={onOpen} renderOption={renderOption(byValue)} maxDropdownHeight={300} comboboxProps={{ shadow: 'md' }}
  />;
}

type MultiSelectProps = {
  options: Option[]; value: string[]; onChange: (value: string[]) => void; label: string; placeholder: string; searchPlaceholder?: string; className?: string; w?: number | string;
  /** Show `label` above the field (form use) instead of only naming it for screen readers (filter bars). */
  showLabel?: boolean; description?: React.ReactNode;
};

/** Filter-style multi select: empty means "all". `label` names the filter for screen readers. */
export function MultiSelect({ options, value, onChange, label, placeholder, className, w, showLabel = false, description }: MultiSelectProps) {
  const byValue = useMemo(() => new Map(options.map(o => [o.value, o])), [options]);
  return <MantineMultiSelect
    className={className} w={w} label={showLabel ? label : undefined} description={description} aria-label={showLabel ? undefined : label} data={options.map(o => ({ value: o.value, label: o.label }))} value={value} onChange={onChange}
    placeholder={value.length ? undefined : placeholder} searchable clearable maxDropdownHeight={300}
    filter={({ options: list, search }) => (list as { value: string; label: string }[]).filter(o => matches(byValue.get(o.value) || o, search))}
    renderOption={renderOption(byValue)} nothingFoundMessage="No matches" comboboxProps={{ shadow: 'md' }}
  />;
}
