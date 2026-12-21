import { render, screen, userEvent } from '@testing-library/react-native';
import { Dumbbell } from 'lucide-react-native';
import { useState } from 'react';
import { ChoiceCard, Chip, SegmentedControl, StepProgress } from '@/ui';

describe('ChoiceCard', () => {
  it('is a radio with its description in the accessible name', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(
      <ChoiceCard
        title="Build muscle"
        description="Add size."
        icon={Dumbbell}
        selected={false}
        onPress={onPress}
      />,
    );
    const card = screen.getByRole('radio', { name: 'Build muscle. Add size.' });
    expect(card).not.toBeSelected();
    await user.press(card);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('exposes selection, and checkbox semantics in multiple mode', async () => {
    await render(<ChoiceCard title="A" selected onPress={() => undefined} />);
    expect(screen.getByRole('radio', { name: 'A' })).toBeSelected();
    await render(<ChoiceCard title="B" mode="multiple" selected onPress={() => undefined} />);
    expect(screen.getByRole('checkbox', { name: 'B' })).toBeChecked();
  });
});

describe('Chip', () => {
  function Toggle() {
    const [on, setOn] = useState(false);
    return <Chip label="Dairy" selected={on} onPress={() => setOn((v) => !v)} />;
  }

  it('toggles as a checkbox by default', async () => {
    const user = userEvent.setup();
    await render(<Toggle />);
    const chip = screen.getByRole('checkbox', { name: 'Dairy' });
    expect(chip).not.toBeChecked();
    await user.press(chip);
    expect(chip).toBeChecked();
  });

  it('is a radio in single mode', async () => {
    await render(
      <Chip
        label="4"
        mode="single"
        selected
        onPress={() => undefined}
        accessibilityLabel="4 days"
      />,
    );
    expect(screen.getByRole('radio', { name: '4 days' })).toBeSelected();
  });
});

describe('SegmentedControl', () => {
  it('selects one option', async () => {
    const onChange = jest.fn();
    const user = userEvent.setup();
    await render(
      <SegmentedControl
        options={[
          { value: 'metric', label: 'kg · cm' },
          { value: 'imperial', label: 'lb · ft' },
        ]}
        value="metric"
        onChange={onChange}
        accessibilityLabel="Units"
      />,
    );
    expect(screen.getByRole('radio', { name: 'kg · cm' })).toBeSelected();
    expect(screen.getByRole('radio', { name: 'lb · ft' })).not.toBeSelected();
    await user.press(screen.getByRole('radio', { name: 'lb · ft' }));
    expect(onChange).toHaveBeenCalledWith('imperial');
  });
});

describe('StepProgress', () => {
  it('announces the step and exposes a progress value', async () => {
    await render(<StepProgress step={2} total={8} label="Body" testID="p" />);
    const bar = screen.getByTestId('p');
    expect(bar).toHaveAccessibleName('Step 3 of 8: Body');
    expect(bar).toHaveAccessibilityValue({ min: 1, max: 8, now: 3 });
    expect(screen.getByText('3 / 8')).toBeOnTheScreen();
  });
});
