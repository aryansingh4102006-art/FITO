import { render, screen, userEvent } from '@testing-library/react-native';
import { Dumbbell } from 'lucide-react-native';
import {
  Badge,
  Button,
  EmptyState,
  MacroBar,
  ProgressRing,
  StatTile,
  Text,
  clampProgress,
} from '@/ui';
import { colors, typography } from '@/theme';

describe('Text', () => {
  it('applies the typography token and colour token', async () => {
    await render(
      <Text variant="display.lg" color="primary">
        FITO
      </Text>,
    );
    expect(screen.getByText('FITO')).toHaveStyle({
      fontFamily: typography['display.lg'].fontFamily,
      fontSize: 36,
      color: colors.primary,
    });
  });

  it('caps OS font scaling', async () => {
    await render(<Text>Scaled</Text>);
    expect(screen.getByText('Scaled').props.maxFontSizeMultiplier).toBe(1.3);
  });
});

describe('Button', () => {
  it('calls onPress when pressed', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<Button label="Start workout" onPress={onPress} />);
    await user.press(screen.getByRole('button', { name: 'Start workout' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not fire while disabled or loading, and exposes that state', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<Button label="Save" onPress={onPress} loading />);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeDisabled();
    expect(button).toBeBusy();
    await user.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('ProgressRing', () => {
  it('clamps progress into 0..1', () => {
    expect(clampProgress(-1)).toBe(0);
    expect(clampProgress(0.42)).toBe(0.42);
    expect(clampProgress(3)).toBe(1);
    expect(clampProgress(Number.NaN)).toBe(0);
  });

  it('exposes progress to assistive technology', async () => {
    await render(<ProgressRing progress={1.4} accessibilityLabel="Calories" />);
    const ring = screen.getByRole('progressbar', { name: 'Calories' });
    expect(ring).toHaveAccessibilityValue({ min: 0, max: 100, now: 100 });
  });
});

describe('MacroBar', () => {
  it('describes consumed vs target with units', async () => {
    await render(
      <MacroBar label="Protein" consumed={112.4} target={160} color={colors.secondary} />,
    );
    const bar = screen.getByRole('progressbar', { name: 'Protein: 112 of 160 grams' });
    expect(bar).toHaveAccessibilityValue({ now: 70 });
  });

  it('handles a zero target without dividing by zero', async () => {
    await render(<MacroBar label="Fat" consumed={10} target={0} color={colors.warning} />);
    expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ now: 0 });
  });
});

describe('StatTile, Badge and EmptyState', () => {
  it('reads value, unit and trend as one accessible label', async () => {
    await render(
      <StatTile
        label="Body weight"
        value="82.4"
        unit="kg"
        delta={{ label: '+1.3 kg · 30d', direction: 'up' }}
        testID="tile"
      />,
    );
    expect(screen.getByLabelText('Body weight: 82.4 kg, +1.3 kg · 30d')).toBeOnTheScreen();
  });

  it('renders badge and empty state content', async () => {
    await render(
      <>
        <Badge label="AI estimate" tone="primary" />
        <EmptyState icon={Dumbbell} title="No workouts" message="Log your first session." />
      </>,
    );
    expect(screen.getByText('AI estimate')).toBeOnTheScreen();
    expect(screen.getByText('No workouts')).toBeOnTheScreen();
    expect(screen.getByText('Log your first session.')).toBeOnTheScreen();
  });
});
