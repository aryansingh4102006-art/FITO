import { render, screen, userEvent } from '@testing-library/react-native';
import { useState } from 'react';
import { Checkbox, TextField } from '@/ui';

describe('TextField', () => {
  it('labels the input and announces the error in place of the helper', async () => {
    await render(<TextField label="Email" helper="We never share it." value="" testID="email" />);
    expect(screen.getByLabelText('Email')).toBeOnTheScreen();
    expect(screen.getByText('We never share it.')).toBeOnTheScreen();

    await render(
      <TextField
        label="Email"
        helper="We never share it."
        error="Enter a valid email address."
        value=""
        testID="email"
      />,
    );
    expect(screen.getByText('Enter a valid email address.')).toBeOnTheScreen();
    expect(screen.queryByText('We never share it.')).toBeNull();
  });

  it('hides secure text until the reveal toggle is pressed', async () => {
    const user = userEvent.setup();
    await render(<TextField label="Password" secure value="secret" testID="password" />);
    expect(screen.getByTestId('password')).toHaveProp('secureTextEntry', true);
    await user.press(screen.getByLabelText('Show password'));
    expect(screen.getByTestId('password')).toHaveProp('secureTextEntry', false);
    expect(screen.getByLabelText('Hide password')).toBeOnTheScreen();
  });
});

describe('Checkbox', () => {
  function Controlled() {
    const [checked, setChecked] = useState(false);
    return (
      <Checkbox checked={checked} onChange={setChecked} label="I accept the terms" testID="terms" />
    );
  }

  it('toggles and exposes its checked state to assistive tech', async () => {
    const user = userEvent.setup();
    await render(<Controlled />);
    const box = screen.getByRole('checkbox', { name: 'I accept the terms' });
    expect(box).not.toBeChecked();
    await user.press(box);
    expect(box).toBeChecked();
  });

  it('shows an error message', async () => {
    await render(
      <Checkbox
        checked={false}
        onChange={() => undefined}
        label="Terms"
        error="Accept the terms."
      />,
    );
    expect(screen.getByText('Accept the terms.')).toBeOnTheScreen();
  });
});
