import Svg, { Path } from 'react-native-svg';
import { colors } from '@/theme';

export interface FitoMarkProps {
  width: number;
  color?: string;
}

/** The FITO "F" mark, as on the app icon and native splash. Decorative: hidden from readers. */
export function FitoMark({ width, color = colors.primary }: FitoMarkProps) {
  return (
    <Svg
      width={width}
      height={(width * 532) / 480}
      viewBox="296 246 480 532"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path
        fill={color}
        d="M425 250 L752 250 Q775 250 771 272 L757 347 Q752 372 727 372 L515 372 L495 470 L635 470 Q658 470 654 493 L641 558 Q636 581 611 581 L473 581 L440 750 Q435 773 410 773 L320 773 Q297 773 302 750 L396 275 Q401 250 425 250 Z"
      />
    </Svg>
  );
}
