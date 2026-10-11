import React from 'react';
import { render } from '@testing-library/react';
import { AppProviders } from '../app/ui';

/** Render inside the same Mantine / modals / notifications providers as the app. */
export const renderWithProviders = (ui: React.ReactElement) => render(<AppProviders>{ui}</AppProviders>);
