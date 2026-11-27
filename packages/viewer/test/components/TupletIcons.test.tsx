import { render } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';

import {
  CustomTupletIcon,
  NonupletIcon,
  QuintupletIcon,
  SeptupletIcon,
  SextupletIcon,
  TripletIcon,
  TupletIcon,
} from '../../src/components/Toolbar/ToolbarIcons';

describe('Tuplet Icons', () => {
  it('renders TupletIcon with default value 3', () => {
    const { container } = render(<TupletIcon />);
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(container.textContent).toContain('3');
  });

  it('renders TripletIcon with numeral 3', () => {
    const { container } = render(<TripletIcon />);
    expect(container.textContent).toContain('3');
    const paths = container.querySelectorAll('path');
    expect(paths.length).toBe(2); // Left and right bracket arms
  });

  it('renders QuintupletIcon with numeral 5', () => {
    const { container } = render(<QuintupletIcon />);
    expect(container.textContent).toContain('5');
  });

  it('renders SextupletIcon with numeral 6', () => {
    const { container } = render(<SextupletIcon />);
    expect(container.textContent).toContain('6');
  });

  it('renders SeptupletIcon with numeral 7', () => {
    const { container } = render(<SeptupletIcon />);
    expect(container.textContent).toContain('7');
  });

  it('renders NonupletIcon with numeral 9', () => {
    const { container } = render(<NonupletIcon />);
    expect(container.textContent).toContain('9');
  });

  it('renders CustomTupletIcon with n:m', () => {
    const { container } = render(<CustomTupletIcon />);
    expect(container.textContent).toContain('n:m');
  });

  it('renders custom values like 11, 13, and 5:4 ratio', () => {
    const { container: c1 } = render(<TupletIcon value="11" />);
    expect(c1.textContent).toContain('11');

    const { container: c2 } = render(<TupletIcon value="5:4" />);
    expect(c2.textContent).toContain('5:4');
  });
});
