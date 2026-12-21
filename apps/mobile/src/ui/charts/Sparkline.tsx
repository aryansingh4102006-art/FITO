import { useMemo } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors } from '@/theme';
import { monotonePath, scale, valueDomain } from './geometry';

export interface SparklineProps {
  values: readonly number[];
  width?: number;
  height?: number;
  color?: string;
}

/** A tiny trend line for list rows. Decorative: the row states the numbers in text. */
export function Sparkline({
  values,
  width = 72,
  height = 28,
  color = colors.primary,
}: SparklineProps) {
  const points = useMemo(() => {
    const d = valueDomain(values);
    return values.map((v, i) => ({
      x: values.length === 1 ? width / 2 : scale(i, 0, values.length - 1, 3, width - 3),
      y: scale(v, d.min, d.max, height - 3, 3),
    }));
  }, [values, width, height]);
  const last = points.at(-1);
  return (
    <Svg
      width={width}
      height={height}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {points.length > 1 ? (
        <Path
          d={monotonePath(points)}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
        />
      ) : null}
      {last ? <Circle cx={last.x} cy={last.y} r={2.5} fill={color} /> : null}
    </Svg>
  );
}
