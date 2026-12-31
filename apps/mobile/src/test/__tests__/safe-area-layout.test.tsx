/**
 * D7: the app draws edge to edge, under a transparent status bar. The status-bar inset must sit
 * on a container that does not scroll; inside the scrolled content it would scroll away and let
 * content pass under the status bar. The first element must keep its earlier offset.
 */
import { screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { AuthScreen } from '@/features/auth/components/AuthScreen';
import { FoodFrame } from '@/features/foods/components/FoodFrame';
import { byTestId, byText, topSpacing } from '@/test/layout';
import { renderScreen } from '@/test/render';
import { space } from '@/theme';
import { Screen } from '@/ui';

const TOP = 44; // the status-bar inset renderScreen provides
const BOTTOM = 34;

beforeEach(() => {
  jest.useRealTimers();
});

describe('the status-bar inset stays out of scrolled content', () => {
  it('Screen: on the container around the scroll view; the first element is where it was', async () => {
    await renderScreen(
      <Screen testID="s">
        <Text testID="first">First</Text>
      </Screen>,
    );
    const at = topSpacing(byTestId('first'));
    expect(at.outside).toBe(TOP);
    expect(at.contentTop).toBe(space[4]);
    expect(at.outside + at.contentTop).toBe(TOP + space[4]); // as before: inset + space[4]
  });

  it('Screen without scrolling is unchanged', async () => {
    await renderScreen(
      <Screen scroll={false} testID="s">
        <Text testID="first">First</Text>
      </Screen>,
    );
    expect(screen.getByTestId('s')).toHaveStyle({ paddingTop: TOP + space[4] });
  });

  it('AuthScreen: same, and the bottom inset is still in the content', async () => {
    await renderScreen(
      <AuthScreen title="Welcome back">
        <Text>Form</Text>
      </AuthScreen>,
    );
    const at = topSpacing(byText('FITO'));
    expect(at.outside).toBe(TOP);
    expect(at.contentTop).toBe(space[10]);
    expect(at.outside + at.contentTop).toBe(TOP + space[10]);
  });

  it('FoodFrame: same, and the pinned footer keeps its bottom inset', async () => {
    await renderScreen(
      <FoodFrame footer={<Text testID="footer">Log</Text>}>
        <Text testID="first">First</Text>
      </FoodFrame>,
    );
    const at = topSpacing(byTestId('first'));
    expect(at.outside).toBe(TOP);
    expect(at.contentTop).toBe(space[4]);
    expect(at.outside + at.contentTop).toBe(TOP + space[4]);
    expect(screen.getByTestId('footer').parent).toHaveStyle({ paddingBottom: BOTTOM + space[3] });
  });
});

// Jest runs this in Node, but the app's tsconfig has no Node types (and mobile does not
// depend on @types/node), so the scan types only the few calls it makes.
declare const __dirname: string;
const { readdirSync, readFileSync, statSync } = jest.requireActual<{
  readdirSync(dir: string): string[];
  readFileSync(path: string, encoding: 'utf8'): string;
  statSync(path: string): { isDirectory(): boolean };
}>('fs');
const { join, relative } = jest.requireActual<{
  join(...parts: string[]): string;
  relative(from: string, to: string): string;
}>('path');

describe('source scan: no status-bar inset inside a ScrollView content style', () => {
  const root = join(__dirname, '..', '..');
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === '__tests__' ? [] : files(path);
      return /\.tsx?$/.test(name) ? [path] : [];
    });
  /** The text from `from` up to the bracket that closes the one just before it. */
  const balanced = (source: string, from: number, open: string, close: string): string => {
    let depth = 1;
    let i = from;
    for (; i < source.length && depth > 0; i += 1) {
      if (source[i] === open) depth += 1;
      else if (source[i] === close) depth -= 1;
    }
    return source.slice(from, i - 1);
  };
  /**
   * The expression of each `contentContainerStyle={...}` prop, braces matched. When the
   * prop is a plain name (`contentContainerStyle={contentStyle}`), the initialiser of
   * that `const` in the same file is checked instead, which is how Screen used to do it.
   */
  const contentStyles = (source: string): string[] =>
    [...source.matchAll(/contentContainerStyle=\{/g)].map((m) => {
      const style = balanced(source, (m.index ?? 0) + m[0].length, '{', '}').trim();
      if (!/^[A-Za-z_$][\w$]*$/.test(style)) return style;
      const decl = new RegExp(`const ${style}\\s*(?::[^=]+)?=\\s*`).exec(source);
      if (!decl) return style;
      const at = decl.index + decl[0].length;
      const first = source[at];
      if (first === '[') return balanced(source, at + 1, '[', ']');
      if (first === '{') return balanced(source, at + 1, '{', '}');
      return source.slice(at, source.indexOf(';', at));
    });

  it('finds none in the app', () => {
    const offenders = files(root).flatMap((path) =>
      contentStyles(readFileSync(path, 'utf8'))
        .filter((style) => /insets\.top/.test(style))
        .map(() => relative(root, path).replace(/\\/g, '/')),
    );
    expect(offenders).toEqual([]);
  });

  it('would catch the pattern (self-check)', () => {
    const bad = `<ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + space[4] }]}>`;
    expect(contentStyles(bad).some((s) => /insets\.top/.test(s))).toBe(true);
    const named = `const contentStyle = [styles.content, { paddingTop: insets.top + space[4] }];
      <ScrollView contentContainerStyle={contentStyle}>`;
    expect(contentStyles(named).some((s) => /insets\.top/.test(s))).toBe(true);
    const fine = `const contentStyle = [styles.content, { paddingTop: space[4] }];
      <ScrollView contentContainerStyle={contentStyle}>`;
    expect(contentStyles(fine).some((s) => /insets\.top/.test(s))).toBe(false);
  });
});
