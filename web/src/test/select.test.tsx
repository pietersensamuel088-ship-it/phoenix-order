import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { matches, Option, Select } from '../components/common/select';
import { renderWithProviders } from './render';

const members: Option[] = [
  { value: '1', label: 'Alice', hint: '@alice_po' },
  { value: '2', label: 'Bob', hint: '@bobby' },
];

function Harness({ allowCustom = false }: { allowCustom?: boolean }) {
  const [value, setValue] = useState('');
  return <><Select label="Member" options={members} value={value} onChange={setValue} allowCustom={allowCustom} /><output data-testid="value">{value}</output></>;
}

describe('matches', () => {
  it('searches labels and hints case-insensitively', () => {
    expect(matches(members[1], 'BOBBY')).toBe(true);
    expect(matches(members[1], ' bob ')).toBe(true);
    expect(matches(members[0], 'bob')).toBe(false);
  });
});

describe('Select', () => {
  it('filters by hint and picks an option', async () => {
    renderWithProviders(<Harness />);
    const input = screen.getByPlaceholderText('Select…');
    await userEvent.click(input);
    await userEvent.type(input, 'bobby');
    expect(screen.queryByRole('option', { name: /Alice/, hidden: true })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: /Bob/, hidden: true }));
    expect(screen.getByTestId('value')).toHaveTextContent('2');
  });
  it('allowCustom accepts a typed value that is not an option', async () => {
    renderWithProviders(<Harness allowCustom />);
    const input = screen.getByPlaceholderText('Select…');
    await userEvent.click(input);
    await userEvent.type(input, 'Charlie');
    await userEvent.click(screen.getByRole('option', { name: /Charlie/, hidden: true }));
    expect(screen.getByTestId('value')).toHaveTextContent('Charlie');
  });
});
