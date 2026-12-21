import type { LucideIcon } from 'lucide-react-native';
import { colors, type ColorToken } from '@/theme';

export type IconComponent = LucideIcon;

export interface IconProps {
  icon: IconComponent;
  size?: 16 | 18 | 20 | 24 | 28;
  color?: ColorToken;
  /** Override for dynamic colours (e.g. tab bar tint). */
  rawColor?: string;
  strokeWidth?: number;
}

/** Single wrapper around the icon set so it can be swapped in one place. */
export function Icon({
  icon: Glyph,
  size = 20,
  color = 'textPrimary',
  rawColor,
  strokeWidth = 1.75,
}: IconProps) {
  return <Glyph size={size} color={rawColor ?? colors[color]} strokeWidth={strokeWidth} />;
}
