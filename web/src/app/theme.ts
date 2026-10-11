import { Badge, Button, Card, createTheme, MantineColorsTuple, Modal, Paper } from '@mantine/core';

// Phoenix Order look: near-black surfaces, ember-orange accents, condensed uppercase headings.
const ember: MantineColorsTuple = ['#fff1e8', '#ffdfcc', '#ffbd97', '#ff985e', '#ff7a33', '#ff6826', '#f04418', '#d63a10', '#bd300b', '#a32604'];
const dark: MantineColorsTuple = ['#e4e5e8', '#c8c9ce', '#b9bbc1', '#979aa1', '#73767d', '#36383e', '#17181c', '#0b0c0f', '#08090b', '#050506'];

export const BRAND_GRADIENT = { from: '#f04418', to: '#ff912d', deg: 110 };

export const theme = createTheme({
  primaryColor: 'ember',
  primaryShade: { dark: 5, light: 6 },
  colors: { ember, dark },
  black: '#0b0c0f',
  fontFamily: 'Inter, system-ui, sans-serif',
  fontFamilyMonospace: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  headings: { fontFamily: "'Barlow Condensed', Inter, sans-serif", fontWeight: '700' },
  defaultRadius: 'sm',
  cursorType: 'pointer',
  components: {
    // Phoenix skin (phoenix.css): ember gradient primary, warm secondary, red gradient danger.
    Button: Button.extend({
      defaultProps: { fw: 700 },
      classNames: (_theme, props) => {
        const brand = !props.color || props.color === 'ember';
        if (props.variant === 'default') return { root: 'po-btn-secondary' };
        if (!props.variant || props.variant === 'filled' || props.variant === 'gradient') {
          if (brand) return { root: 'po-btn-primary' };
          if (props.color === 'red') return { root: 'po-btn-danger' };
        }
        return {};
      },
    }),
    Badge: Badge.extend({
      classNames: (_theme, props) => (!props.color || props.color === 'ember') && props.variant !== 'filled' && props.variant !== 'dot' ? { root: 'po-pill' } : {},
    }),
    Paper: Paper.extend({ defaultProps: { withBorder: true }, classNames: { root: 'po-paper' } }),
    Card: Card.extend({ defaultProps: { withBorder: true }, classNames: { root: 'po-paper' } }),
    Modal: Modal.extend({ defaultProps: { centered: true, overlayProps: { backgroundOpacity: 0.7, blur: 9 } } }),
    Tooltip: { defaultProps: { withArrow: true } },
    Table: { defaultProps: { highlightOnHover: true, verticalSpacing: 'sm' } },
  },
});
